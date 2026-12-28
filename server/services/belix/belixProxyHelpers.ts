/**
 * @module server/services/belix/belixProxyHelpers
 * @description Opaque token HLS playlist rewriter & segment fetcher for Belix TV.
 * Upstream Xtream credentials never leave the server process or appear in client playlists.
 */
import crypto from 'crypto';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import { inspectHlsPlaylistStructure } from '../../routes/proxies/hlsPlaylistValidation.ts';
import { curlGetBufferWithStatus, curlGetText } from '../../extractors/httpHelpers.ts';
import {
  ensureLiveDvbCleanHlsSession,
  readLiveDvbPlaylistForIptv,
} from '../../routes/proxies/dvbTranscoder.ts';
import { getActiveDvbSessionPath } from '../dvbLiveSessionStore.ts';
import {
  isPromoTrapStream,
  quarantinePromoTrapStream,
} from '../streamStabilityTracker.ts';
import { sanitizeLiveSegmentPayload } from '../../routes/proxies/proxyUtils.ts';
import {
  enforceRangePolicy,
  injectAdaptiveLiveHlsStart,
  stripProxyAndInternalHeaders,
} from '../../routes/proxies/domainHeaderProfiles.ts';
import {
  normalizeLiveSegmentKey,
  stabilizeLivePlaylistSequence,
} from '../providers/livePlaylistSequence.ts';

const PROMO_TRAP_MANIFEST_RE =
  /(?:1001tv|canal_?1001|promo[_-]?1001|channel[_-]?1001|app[_-]?1001|1001[_-]?app|\/1001\/|\/1001\.(?:ts|m3u8)\b)/i;

export interface BelixSessionCredentials {
  origin: string;
  username: string;
  password: string;
}

interface OpaqueProxyEntry {
  rawUrl: string;
  referer: string;
  ts: number;
}

const BELIX_SEG_MAX_ENTRIES = 12;
const BELIX_SEG_MAX_SINGLE_BYTES = 4 * 1024 * 1024;
const BELIX_SEG_MAX_TOTAL_BYTES = 24 * 1024 * 1024;

interface BelixSegmentCacheEntry {
  status: number;
  contentType: string;
  buffer: Buffer;
}

const opaqueSubPlaylistCache = new LruTtlCache<string, OpaqueProxyEntry>(800, 10 * 60 * 1000);
const opaqueSegmentCache = new LruTtlCache<string, OpaqueProxyEntry>(2500, 5 * 60 * 1000);
const belixLiveManifestCache = new LruTtlCache<string, string>(160, 4_500);
const belixFailedStreamCooldown = new LruTtlCache<string, { status: number; reason: string }>(250, 30_000);
const belixLiveSegmentBufferCache = new LruTtlCache<string, BelixSegmentCacheEntry>(
  BELIX_SEG_MAX_ENTRIES,
  20_000
);
const belixSegmentBufferOrder: Array<{ key: string; bytes: number }> = [];
let belixSegmentBufferTotalBytes = 0;

function setBoundedBelixSegmentBuffer(token: string, entry: BelixSegmentCacheEntry): void {
  const bytes = entry.buffer.length;
  if (bytes <= 0 || bytes > BELIX_SEG_MAX_SINGLE_BYTES) return;
  const existingIdx = belixSegmentBufferOrder.findIndex((item) => item.key === token);
  if (existingIdx >= 0) {
    belixSegmentBufferTotalBytes = Math.max(
      0,
      belixSegmentBufferTotalBytes - belixSegmentBufferOrder[existingIdx].bytes
    );
    belixSegmentBufferOrder.splice(existingIdx, 1);
  }
  while (
    belixSegmentBufferOrder.length >= BELIX_SEG_MAX_ENTRIES ||
    (belixSegmentBufferOrder.length > 0 &&
      belixSegmentBufferTotalBytes + bytes > BELIX_SEG_MAX_TOTAL_BYTES)
  ) {
    const oldest = belixSegmentBufferOrder.shift();
    if (!oldest) break;
    belixLiveSegmentBufferCache.delete(oldest.key);
    belixSegmentBufferTotalBytes = Math.max(0, belixSegmentBufferTotalBytes - oldest.bytes);
  }
  belixLiveSegmentBufferCache.set(token, entry);
  belixSegmentBufferOrder.push({ key: token, bytes });
  belixSegmentBufferTotalBytes += bytes;
}

const inFlightBelixSegmentMap = new Map<string, Promise<BelixSegmentCacheEntry | null>>();

function createOpaqueToken(rawUrl: string): string {
  return crypto.createHash('sha1').update(rawUrl).digest('hex').slice(0, 20);
}

export function clearBelixOpaqueCaches(): void {
  opaqueSubPlaylistCache.clear();
  opaqueSegmentCache.clear();
  belixLiveManifestCache.clear();
  belixFailedStreamCooldown.clear();
  belixLiveSegmentBufferCache.clear();
  belixSegmentBufferOrder.length = 0;
  belixSegmentBufferTotalBytes = 0;
  inFlightBelixSegmentMap.clear();
}

export function rewritePlaylistWithOpaqueTokens(
  manifestText: string,
  baseUrl: string,
  referer: string,
  originPrefix = '',
  sequenceKey?: string
): string {
  const lines = manifestText.split(/\r?\n/);
  let nextIsPlaylist = false;
  const now = Date.now();
  const out: string[] = [];
  const segmentKeys: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('#')) {
      if (trimmed.startsWith('#EXT-X-STREAM-INF')) nextIsPlaylist = true;
      const absSuffix = originPrefix ? '?abs=1' : '';
      if (trimmed.includes('URI="')) {
        const replaced = rawLine.replace(/URI="([^"]+)"/g, (_m, uriVal) => {
          try {
            const absUri = new URL(uriVal, baseUrl).href;
            const token = createOpaqueToken(absUri);
            if (trimmed.startsWith('#EXT-X-MEDIA') || /\.m3u8(\?|$)/i.test(absUri)) {
              opaqueSubPlaylistCache.set(token, { rawUrl: absUri, referer, ts: now });
              return `URI="${originPrefix}/api/belix/sub/${token}.m3u8${absSuffix}"`;
            }
            opaqueSegmentCache.set(token, { rawUrl: absUri, referer, ts: now });
            return `URI="${originPrefix}/api/belix/seg/${token}.bin"`;
          } catch {
            return _m;
          }
        });
        out.push(replaced);
        continue;
      }
      out.push(rawLine);
      continue;
    }

    try {
      const absUrl = new URL(trimmed, baseUrl).href;
      const isPlaylist = nextIsPlaylist || /\.m3u8(\?|$)/i.test(absUrl);
      nextIsPlaylist = false;
      const token = createOpaqueToken(absUrl);
      const absSuffix = originPrefix ? '?abs=1' : '';
      if (isPlaylist) {
        opaqueSubPlaylistCache.set(token, { rawUrl: absUrl, referer, ts: now });
        out.push(`${originPrefix}/api/belix/sub/${token}.m3u8${absSuffix}`);
      } else {
        const extMatch = absUrl.match(/\.(m4s|mp4|aac|ts)(\?|$)/i);
        const ext = extMatch ? extMatch[1].toLowerCase() : 'ts';
        opaqueSegmentCache.set(token, { rawUrl: absUrl, referer, ts: now });
        out.push(`${originPrefix}/api/belix/seg/${token}.${ext}`);
        segmentKeys.push(normalizeLiveSegmentKey(absUrl, token));
      }
    } catch {
      nextIsPlaylist = false;
      out.push(rawLine);
    }
  }

  const stabilizedLines = sequenceKey
    ? stabilizeLivePlaylistSequence(sequenceKey, out, segmentKeys, now)
    : out;
  return injectAdaptiveLiveHlsStart(stabilizedLines.join('\n') + '\n', 120);
}

export interface BelixPlaylistFetchResult {
  ok: boolean;
  status: number;
  text: string;
  baseUrl: string;
  timedOut?: boolean;
}

export async function fetchBelixPlaylistResult(
  targetUrl: string,
  referer: string,
  timeoutMs = 2400,
  skipCurlRetry = false
): Promise<BelixPlaylistFetchResult> {
  await assertSafeProxyUrl(targetUrl);
  const baseHeaders = enforceRangePolicy(
    targetUrl,
    stripProxyAndInternalHeaders({
      Accept: '*/*',
      Referer: referer,
    }),
    { isManifest: true }
  );
  let timedOut = false;
  let lastStatus = 0;
  const startedAt = Date.now();
  const controller = new AbortController();
  const hardTimeoutMs = Math.max(600, timeoutMs);
  const abortTimer = setTimeout(() => {
    controller.abort(new DOMException(`Belix playlist timeout (${hardTimeoutMs}ms)`, 'TimeoutError'));
  }, hardTimeoutMs);

  try {
    try {
      let res = await streamingFetch(targetUrl, {
        headers: { ...baseHeaders, 'User-Agent': 'IPTVSmartersPlayer' },
        timeoutMs: hardTimeoutMs,
        signal: controller.signal,
      });
      lastStatus = res.status;
      if (res.status === 403 && Date.now() - startedAt < hardTimeoutMs - 900) {
        void res.body?.cancel().catch(() => {});
        const retryRemaining = Math.max(700, hardTimeoutMs - (Date.now() - startedAt));
        res = await streamingFetch(targetUrl, {
          headers: { Accept: '*/*', 'User-Agent': 'Lavf/60.16.100' },
          timeoutMs: retryRemaining,
          signal: controller.signal,
        });
        lastStatus = res.status;
      }
      if (res.ok) {
        const text = await res.text();
        if (inspectHlsPlaylistStructure(text).valid && !/nosignal|<!doctype|<html/i.test(text)) {
          const finalUrl = res.url || targetUrl;
          await assertSafeProxyUrl(finalUrl);
          return { ok: true, status: res.status, text, baseUrl: finalUrl };
        }
        return { ok: false, status: 424, text: '', baseUrl: targetUrl };
      }
      void res.body?.cancel().catch(() => {});
      if (res.status === 404 || res.status === 410 || res.status === 401) {
        return { ok: false, status: res.status, text: '', baseUrl: targetUrl };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      timedOut = controller.signal.aborted || /timeout|aborted/i.test(msg);
    }

    // Avoid compounding multi-second waits after a hard upstream timeout
    const remainingForCurlMs = hardTimeoutMs - (Date.now() - startedAt);
    if (controller.signal.aborted || timedOut || skipCurlRetry || remainingForCurlMs < 1_200) {
      return { ok: false, status: lastStatus, text: '', baseUrl: targetUrl, timedOut };
    }

    const curlTimeoutSec = Math.max(1, Math.min(3, Math.floor(remainingForCurlMs / 1000)));
    const fb = await curlGetText(
      targetUrl,
      { ...baseHeaders, 'User-Agent': 'IPTVSmartersPlayer' },
      curlTimeoutSec,
      false,
      true,
      controller.signal
    ).catch(() => ({
      text: '',
      effectiveUrl: targetUrl,
    }));
    if (fb.text && inspectHlsPlaylistStructure(fb.text).valid && !/nosignal|<!doctype|<html/i.test(fb.text)) {
      const finalUrl = fb.effectiveUrl || targetUrl;
      await assertSafeProxyUrl(finalUrl);
      return { ok: true, status: 200, text: fb.text, baseUrl: finalUrl };
    }
    return {
      ok: false,
      status: lastStatus,
      text: '',
      baseUrl: targetUrl,
      timedOut: timedOut || controller.signal.aborted,
    };
  } finally {
    clearTimeout(abortTimer);
  }
}

export async function fetchBelixPlaylistText(
  targetUrl: string,
  referer: string,
  timeoutMs = 2400,
  skipCurlRetry = false
): Promise<{ text: string; baseUrl: string } | null> {
  const res = await fetchBelixPlaylistResult(targetUrl, referer, timeoutMs, skipCurlRetry);
  return res.ok ? { text: res.text, baseUrl: res.baseUrl } : null;
}

export async function resolveBelixManifestDetailedForSession(
  session: BelixSessionCredentials | null,
  streamId: string,
  originPrefix = '',
  options?: { allowDvbTranscode?: boolean; maxBudgetMs?: number; isBackgroundProbe?: boolean }
): Promise<{ manifest: string | null; status: number; timedOut?: boolean }> {
  if (!session) return { manifest: null, status: 0 };
  const allowDvbTranscode = options?.allowDvbTranscode !== false;
  const isBackgroundProbe = options?.isBackgroundProbe === true;
  const cleanId = String(streamId || '').replace(/\.m3u8$/i, '').trim();
  if (!/^[a-zA-Z0-9_-]{1,24}$/.test(cleanId)) return { manifest: null, status: 400 };
  const belixKey = `belix:${cleanId}`;
  if (isPromoTrapStream(belixKey)) return { manifest: null, status: 410 };
  const cooldownKey = `${session.origin}|${cleanId}`;
  const cooled = belixFailedStreamCooldown.get(cooldownKey);
  if (cooled) {
    return { manifest: null, status: cooled.status };
  }

  const manifestCacheKey = `${session.origin}|${cleanId}|${originPrefix}`;
  const cachedManifest = belixLiveManifestCache.get(manifestCacheKey);
  if (cachedManifest) {
    return { manifest: cachedManifest, status: 200 };
  }

  const deadline =
    Date.now() + Math.max(1_000, Math.min(9_500, options?.maxBudgetMs ?? 6_500));

  const u = encodeURIComponent(session.username);
  const p = encodeURIComponent(session.password);
  const idEnc = encodeURIComponent(cleanId);
  const referer = `${session.origin}/`;

  // Fast path: reuse an active FFmpeg HLS relay for the .ts stream if already warm (0.2ms, 0 new upstream sockets)
  const tsUrl = `${session.origin}/live/${u}/${p}/${idEnc}.ts`;
  await assertSafeProxyUrl(tsUrl);
  const warmPath = getActiveDvbSessionPath(tsUrl, 'hd', allowDvbTranscode);
  if (warmPath) {
    const warmManifest = readLiveDvbPlaylistForIptv(warmPath, originPrefix, {
      touchSession: allowDvbTranscode,
    });
    if (warmManifest) return { manifest: warmManifest, status: 200 };
  }

  // Prefer direct upstream HLS .m3u8 first (0.3-2.5s startup, zero VPS CPU burn).
  // Fall back to FFmpeg .ts relay only when .m3u8 fails and enough budget remains.
  const targetUrl = `${session.origin}/live/${u}/${p}/${idEnc}.m3u8`;
  const remainingFetchMs = deadline - Date.now();
  if (remainingFetchMs < 600) {
    return { manifest: null, status: 0, timedOut: true };
  }
  const fetchBudgetMs = Math.min(3_600, remainingFetchMs);
  const skipCurlRetry = remainingFetchMs < 2_200;
  const loaded = await fetchBelixPlaylistResult(
    targetUrl,
    referer,
    fetchBudgetMs,
    skipCurlRetry
  ).catch(() => ({ ok: false, status: 0, text: '', baseUrl: targetUrl, timedOut: false }));
  if (loaded.ok) {
    if (PROMO_TRAP_MANIFEST_RE.test(`${loaded.baseUrl}\n${loaded.text}`)) {
      quarantinePromoTrapStream(belixKey, 'manifest_1001_promo_trap', {
        providerId: 'belix',
        streamId: cleanId,
        sourceUrl: `/api/belix/stream/${encodeURIComponent(cleanId)}.m3u8`,
      });
      return { manifest: null, status: 410 };
    }
    const rewritten = rewritePlaylistWithOpaqueTokens(
      loaded.text,
      loaded.baseUrl,
      referer,
      originPrefix,
      belixKey
    );
    belixLiveManifestCache.set(manifestCacheKey, rewritten);
    return { manifest: rewritten, status: 200 };
  }

  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  const remainingForDvbMs = deadline - Date.now() - 200;
  if (
    !isTestEnv &&
    allowDvbTranscode &&
    loaded.status !== 404 &&
    loaded.status !== 410 &&
    loaded.status !== 401 &&
    remainingForDvbMs >= 3_400
  ) {
    const dvbPath = await ensureLiveDvbCleanHlsSession(
      tsUrl,
      'hd',
      referer,
      0,
      remainingForDvbMs
    ).catch(() => null);
    if (dvbPath) {
      return { manifest: readLiveDvbPlaylistForIptv(dvbPath, originPrefix), status: 200 };
    }
  }
  const failedStatus = loaded.status || 0;
  const wasTimedOut = Boolean(loaded.timedOut);
  // Only poison the shared 30s playback cooldown on real HTTP rejections from non-probe traffic.
  // Background probes and transient status-0 timeouts must never block real viewer playback.
  if (
    !isBackgroundProbe &&
    !wasTimedOut &&
    (failedStatus === 400 ||
      failedStatus === 403 ||
      failedStatus === 404 ||
      failedStatus === 410 ||
      failedStatus === 424 ||
      failedStatus === 503)
  ) {
    belixFailedStreamCooldown.set(cooldownKey, {
      status: failedStatus,
      reason: `http_${failedStatus}`,
    });
  }
  return { manifest: null, status: failedStatus, timedOut: wasTimedOut };
}

export async function resolveBelixManifestForSession(
  session: BelixSessionCredentials | null,
  streamId: string,
  originPrefix = '',
  options?: { allowDvbTranscode?: boolean; maxBudgetMs?: number }
): Promise<string | null> {
  const res = await resolveBelixManifestDetailedForSession(session, streamId, originPrefix, options);
  return res.manifest;
}

export async function resolveBelixSubPlaylist(
  tokenWithExt: string,
  originPrefix = ''
): Promise<string | null> {
  const token = String(tokenWithExt || '').replace(/\.m3u8$/i, '').trim();
  const entry = opaqueSubPlaylistCache.get(token);
  if (!entry) return null;
  const loaded = await fetchBelixPlaylistText(entry.rawUrl, entry.referer).catch(() => null);
  if (!loaded) return null;
  if (PROMO_TRAP_MANIFEST_RE.test(`${loaded.baseUrl}\n${loaded.text}`)) {
    return null;
  }
  return rewritePlaylistWithOpaqueTokens(
    loaded.text,
    loaded.baseUrl,
    entry.referer,
    originPrefix,
    `belix:sub:${token}`
  );
}

export async function fetchBelixOpaqueSegment(
  tokenWithExt: string,
  rangeHeader?: string,
  signal?: AbortSignal
): Promise<{ status: number; contentType: string; buffer: Buffer } | null> {
  if (signal?.aborted) return null;
  const token = String(tokenWithExt || '').replace(/\.[a-z0-9]+$/i, '').trim();
  const entry = opaqueSegmentCache.get(token);
  if (!entry) return null;
  if (belixFailedStreamCooldown.get(`seg:${token}`)) return null;

  if (!rangeHeader) {
    const cachedBuf = belixLiveSegmentBufferCache.get(token);
    if (cachedBuf) return cachedBuf;
  }

  const flightKey = `${token}|${rangeHeader || ''}`;
  const inFlight = inFlightBelixSegmentMap.get(flightKey);
  if (inFlight) return inFlight;

  const task = (async (): Promise<BelixSegmentCacheEntry | null> => {
    await assertSafeProxyUrl(entry.rawUrl);
    if (signal?.aborted) return null;
    const isRawIpHost = (() => {
      try {
        return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(new URL(entry.rawUrl).hostname);
      } catch {
        return false;
      }
    })();

    const primaryHeaders = stripProxyAndInternalHeaders({
      'User-Agent': 'IPTVSmartersPlayer',
      Accept: '*/*',
      Referer: !isRawIpHost && entry.referer ? entry.referer : undefined,
      Range: rangeHeader || undefined,
    });

    let definitiveFailureStatus = 0;
    try {
      let res = await streamingFetch(entry.rawUrl, { headers: primaryHeaders, timeoutMs: 7_000, signal });
      if ((res.status === 403 || res.status === 401 || res.status === 416) && !signal?.aborted) {
        void res.body?.cancel().catch(() => {});
        const altHeaders: Record<string, string> = {
          'User-Agent': 'IPTVSmartersPlayer',
          Accept: '*/*',
        };
        if (isRawIpHost && entry.referer) {
          altHeaders['Referer'] = entry.referer;
        }
        res = await streamingFetch(entry.rawUrl, { headers: altHeaders, timeoutMs: 4_800, signal });
      }
      if ((res.status === 403 || res.status === 401) && !signal?.aborted) {
        void res.body?.cancel().catch(() => {});
        res = await streamingFetch(entry.rawUrl, {
          headers: { 'User-Agent': 'Lavf/60.16.100', Accept: '*/*' },
          timeoutMs: 4_500,
          signal,
        });
      }
      if (res.ok || res.status === 206) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length === 0) {
          belixFailedStreamCooldown.set(`seg:${token}`, { status: 424, reason: 'bytes_zero' });
          return null;
        }
        const sanitized = sanitizeLiveSegmentPayload(buf, { isRangeRequest: Boolean(rangeHeader) });
        if (sanitized.ok) {
          const cleanBuf = sanitized.offset > 0 ? buf.subarray(sanitized.offset) : buf;
          const result: BelixSegmentCacheEntry = {
            status: res.status,
            contentType: res.headers.get('content-type') || 'video/mp2t',
            buffer: cleanBuf,
          };
          if (!rangeHeader && cleanBuf.length <= BELIX_SEG_MAX_SINGLE_BYTES) {
            setBoundedBelixSegmentBuffer(token, result);
          }
          return result;
        }
        return null;
      }
      void res.body?.cancel().catch(() => {});
      definitiveFailureStatus = res.status;
      if (
        res.status === 400 ||
        res.status === 403 ||
        res.status === 404 ||
        res.status === 410 ||
        res.status === 424 ||
        res.status === 503
      ) {
        belixFailedStreamCooldown.set(`seg:${token}`, {
          status: res.status,
          reason: `http_${res.status}`,
        });
        if (res.status === 400 || res.status === 404 || res.status === 410) {
          return null;
        }
      }
    } catch {
      if (signal?.aborted) return null;
    }

    if (signal?.aborted) return null;
    const curlRes = await curlGetBufferWithStatus(entry.rawUrl, primaryHeaders, 6).catch(() => ({
      buf: Buffer.alloc(0),
      status: 502,
    }));
    if (curlRes.buf.length > 0 && curlRes.status >= 200 && curlRes.status < 400) {
      const sanitized = sanitizeLiveSegmentPayload(curlRes.buf, { isRangeRequest: Boolean(rangeHeader) });
      if (!sanitized.ok) {
        return null;
      }
      const cleanBuf = sanitized.offset > 0 ? curlRes.buf.subarray(sanitized.offset) : curlRes.buf;
      const result: BelixSegmentCacheEntry = {
        status: curlRes.status,
        contentType: 'video/mp2t',
        buffer: cleanBuf,
      };
      if (!rangeHeader && cleanBuf.length <= BELIX_SEG_MAX_SINGLE_BYTES) {
        setBoundedBelixSegmentBuffer(token, result);
      }
      return result;
    }
    belixFailedStreamCooldown.set(`seg:${token}`, {
      status: definitiveFailureStatus || curlRes.status || 424,
      reason: curlRes.buf.length === 0 ? 'bytes_zero' : `http_${curlRes.status}`,
    });
    return null;
  })().finally(() => {
    if (inFlightBelixSegmentMap.get(flightKey) === task) {
      inFlightBelixSegmentMap.delete(flightKey);
    }
  });

  inFlightBelixSegmentMap.set(flightKey, task);
  return task;
}
