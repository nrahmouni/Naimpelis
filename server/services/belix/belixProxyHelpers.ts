/**
 * @module server/services/belix/belixProxyHelpers
 * @description Opaque token HLS playlist rewriter & segment fetcher for Belix TV.
 * Upstream Xtream credentials never leave the server process or appear in client playlists.
 */
import crypto from 'crypto';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import { curlGetBufferWithStatus, curlGetText } from '../../extractors/httpHelpers.ts';
import {
  ensureLiveDvbCleanHlsSession,
  getActiveDvbSessionPath,
  readLiveDvbPlaylistForIptv,
} from '../../routes/proxies/dvbTranscoder.ts';
import {
  isPromoTrapStream,
  quarantinePromoTrapStream,
} from '../streamStabilityTracker.ts';
import { sanitizeLiveSegmentPayload } from '../../routes/proxies/proxyUtils.ts';

const PROMO_TRAP_MANIFEST_RE = /(?:1001tv|canal_?1001|promo[_-]?1001|channel[_-]?1001|\/1001\/|\/1001\.ts\b)/i;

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

const opaqueSubPlaylistCache = new LruTtlCache<string, OpaqueProxyEntry>(2000, 15 * 60 * 1000);
const opaqueSegmentCache = new LruTtlCache<string, OpaqueProxyEntry>(6000, 8 * 60 * 1000);
const belixLiveManifestCache = new LruTtlCache<string, string>(160, 4_500);
const belixLiveSegmentBufferCache = new LruTtlCache<
  string,
  { status: number; contentType: string; buffer: Buffer }
>(24, 20_000);
const inFlightBelixSegmentMap = new Map<
  string,
  Promise<{ status: number; contentType: string; buffer: Buffer } | null>
>();

function createOpaqueToken(rawUrl: string): string {
  return crypto.createHash('sha1').update(rawUrl).digest('hex').slice(0, 20);
}

export function clearBelixOpaqueCaches(): void {
  opaqueSubPlaylistCache.clear();
  opaqueSegmentCache.clear();
  belixLiveManifestCache.clear();
  belixLiveSegmentBufferCache.clear();
  inFlightBelixSegmentMap.clear();
}

export function rewritePlaylistWithOpaqueTokens(
  manifestText: string,
  baseUrl: string,
  referer: string,
  originPrefix = ''
): string {
  const lines = manifestText.split(/\r?\n/);
  let nextIsPlaylist = false;
  const now = Date.now();
  const out: string[] = [];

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
      }
    } catch {
      nextIsPlaylist = false;
      out.push(rawLine);
    }
  }

  return out.join('\n') + '\n';
}

export async function fetchBelixPlaylistText(
  targetUrl: string,
  referer: string,
  timeoutMs = 2400,
  skipCurlRetry = false
): Promise<{ text: string; baseUrl: string } | null> {
  await assertSafeProxyUrl(targetUrl);
  const baseHeaders: Record<string, string> = {
    Accept: '*/*',
    Referer: referer,
  };
  let timedOut = false;
  const startedAt = Date.now();
  try {
    let res = await streamingFetch(targetUrl, {
      headers: { ...baseHeaders, 'User-Agent': 'IPTVSmartersPlayer' },
      timeoutMs,
    });
    if (res.status === 403 && Date.now() - startedAt < timeoutMs - 900) {
      void res.body?.cancel().catch(() => {});
      res = await streamingFetch(targetUrl, {
        headers: { Accept: '*/*', 'User-Agent': 'Lavf/60.16.100' },
        timeoutMs: Math.max(900, timeoutMs - (Date.now() - startedAt)),
      });
    }
    if (res.ok) {
      const text = await res.text();
      if (text.includes('#EXTM3U') && !/nosignal|<!doctype|<html/i.test(text)) {
        const finalUrl = res.url || targetUrl;
        await assertSafeProxyUrl(finalUrl);
        return { text, baseUrl: finalUrl };
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    timedOut = /timeout|aborted/i.test(msg);
  }

  // Avoid compounding multi-second waits after a hard upstream timeout
  if (timedOut || skipCurlRetry) {
    return null;
  }

  const fb = await curlGetText(
    targetUrl,
    { ...baseHeaders, 'User-Agent': 'IPTVSmartersPlayer' },
    4,
    false,
    true
  ).catch(() => ({
    text: '',
    effectiveUrl: targetUrl,
  }));
  if (fb.text && fb.text.includes('#EXTM3U') && !/nosignal|<!doctype|<html/i.test(fb.text)) {
    const finalUrl = fb.effectiveUrl || targetUrl;
    await assertSafeProxyUrl(finalUrl);
    return { text: fb.text, baseUrl: finalUrl };
  }
  return null;
}

export async function resolveBelixManifestForSession(
  session: BelixSessionCredentials | null,
  streamId: string,
  originPrefix = '',
  options?: { allowDvbTranscode?: boolean; maxBudgetMs?: number }
): Promise<string | null> {
  if (!session) return null;
  const allowDvbTranscode = options?.allowDvbTranscode !== false;
  const cleanId = String(streamId || '').replace(/\.m3u8$/i, '').trim();
  if (!/^[a-zA-Z0-9_-]{1,24}$/.test(cleanId)) return null;
  const belixKey = `belix:${cleanId}`;
  if (isPromoTrapStream(belixKey)) return null;

  const manifestCacheKey = `${session.origin}|${cleanId}|${originPrefix}`;
  const cachedManifest = belixLiveManifestCache.get(manifestCacheKey);
  if (cachedManifest) {
    return cachedManifest;
  }

  const deadline =
    Date.now() + Math.max(2_500, Math.min(10_500, options?.maxBudgetMs ?? 8_500));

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
    if (warmManifest) return warmManifest;
  }

  // Prefer direct upstream HLS .m3u8 first (0.3-2.5s startup, zero VPS CPU burn).
  // Fall back to FFmpeg .ts relay only when .m3u8 fails and enough budget remains.
  const targetUrl = `${session.origin}/live/${u}/${p}/${idEnc}.m3u8`;
  const fetchBudgetMs = Math.max(1_200, Math.min(3_400, deadline - Date.now()));
  const skipCurlRetry = deadline - Date.now() < 4_800;
  const loaded = await fetchBelixPlaylistText(targetUrl, referer, fetchBudgetMs, skipCurlRetry).catch(
    () => null
  );
  if (loaded) {
    if (PROMO_TRAP_MANIFEST_RE.test(`${loaded.baseUrl}\n${loaded.text}`)) {
      quarantinePromoTrapStream(belixKey, 'manifest_1001_promo_trap', {
        providerId: 'belix',
        streamId: cleanId,
        sourceUrl: `/api/belix/stream/${encodeURIComponent(cleanId)}.m3u8`,
      });
      return null;
    }
    const rewritten = rewritePlaylistWithOpaqueTokens(
      loaded.text,
      loaded.baseUrl,
      referer,
      originPrefix
    );
    belixLiveManifestCache.set(manifestCacheKey, rewritten);
    return rewritten;
  }

  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  const remainingForDvbMs = deadline - Date.now();
  if (!isTestEnv && allowDvbTranscode && remainingForDvbMs >= 3_800) {
    const dvbPath = await ensureLiveDvbCleanHlsSession(
      tsUrl,
      'hd',
      referer,
      0,
      remainingForDvbMs
    ).catch(() => null);
    if (dvbPath) {
      return readLiveDvbPlaylistForIptv(dvbPath, originPrefix);
    }
  }
  return null;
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
  return rewritePlaylistWithOpaqueTokens(loaded.text, loaded.baseUrl, entry.referer, originPrefix);
}

export async function fetchBelixOpaqueSegment(
  tokenWithExt: string,
  rangeHeader?: string
): Promise<{ status: number; contentType: string; buffer: Buffer } | null> {
  const token = String(tokenWithExt || '').replace(/\.[a-z0-9]+$/i, '').trim();
  const entry = opaqueSegmentCache.get(token);
  if (!entry) return null;

  if (!rangeHeader) {
    const cachedBuf = belixLiveSegmentBufferCache.get(token);
    if (cachedBuf) return cachedBuf;
  }

  const flightKey = `${token}|${rangeHeader || ''}`;
  const inFlight = inFlightBelixSegmentMap.get(flightKey);
  if (inFlight) return inFlight;

  const task = (async (): Promise<{ status: number; contentType: string; buffer: Buffer } | null> => {
    await assertSafeProxyUrl(entry.rawUrl);
    const isRawIpHost = (() => {
      try {
        return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(new URL(entry.rawUrl).hostname);
      } catch {
        return false;
      }
    })();

    const primaryHeaders: Record<string, string> = {
      'User-Agent': 'IPTVSmartersPlayer',
      Accept: '*/*',
    };
    if (!isRawIpHost && entry.referer) {
      primaryHeaders['Referer'] = entry.referer;
    }
    if (rangeHeader) {
      primaryHeaders['Range'] = rangeHeader;
    }

    try {
      let res = await streamingFetch(entry.rawUrl, { headers: primaryHeaders, timeoutMs: 8000 });
      if (res.status === 403 || res.status === 401 || res.status === 416) {
        void res.body?.cancel().catch(() => {});
        const altHeaders: Record<string, string> = {
          'User-Agent': 'IPTVSmartersPlayer',
          Accept: '*/*',
        };
        if (isRawIpHost && entry.referer) {
          altHeaders['Referer'] = entry.referer;
        }
        res = await streamingFetch(entry.rawUrl, { headers: altHeaders, timeoutMs: 5500 });
      }
      if (res.status === 403 || res.status === 401) {
        void res.body?.cancel().catch(() => {});
        res = await streamingFetch(entry.rawUrl, {
          headers: { 'User-Agent': 'Lavf/60.16.100', Accept: '*/*' },
          timeoutMs: 5000,
        });
      }
      if (res.ok || res.status === 206) {
        const buf = Buffer.from(await res.arrayBuffer());
        const sanitized = sanitizeLiveSegmentPayload(buf, { isRangeRequest: Boolean(rangeHeader) });
        if (sanitized.ok) {
          const cleanBuf = sanitized.offset > 0 ? buf.subarray(sanitized.offset) : buf;
          const result = {
            status: res.status,
            contentType: res.headers.get('content-type') || 'video/mp2t',
            buffer: cleanBuf,
          };
          if (!rangeHeader && cleanBuf.length <= 12 * 1024 * 1024) {
            belixLiveSegmentBufferCache.set(token, result);
          }
          return result;
        }
        return null;
      }
    } catch {
      // fallback to curl
    }

    const curlRes = await curlGetBufferWithStatus(entry.rawUrl, primaryHeaders, 8).catch(() => ({
      buf: Buffer.alloc(0),
      status: 502,
    }));
    if (curlRes.buf.length > 0 && curlRes.status >= 200 && curlRes.status < 400) {
      const sanitized = sanitizeLiveSegmentPayload(curlRes.buf, { isRangeRequest: Boolean(rangeHeader) });
      if (!sanitized.ok) {
        return null;
      }
      const cleanBuf = sanitized.offset > 0 ? curlRes.buf.subarray(sanitized.offset) : curlRes.buf;
      const result = {
        status: curlRes.status,
        contentType: 'video/mp2t',
        buffer: cleanBuf,
      };
      if (!rangeHeader && cleanBuf.length <= 12 * 1024 * 1024) {
        belixLiveSegmentBufferCache.set(token, result);
      }
      return result;
    }
    return null;
  })().finally(() => {
    if (inFlightBelixSegmentMap.get(flightKey) === task) {
      inFlightBelixSegmentMap.delete(flightKey);
    }
  });

  inFlightBelixSegmentMap.set(flightKey, task);
  return task;
}
