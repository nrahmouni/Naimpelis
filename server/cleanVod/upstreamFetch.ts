/**
 * @module server/cleanVod/upstreamFetch
 * @description Hardened multi-transport upstream engine for Cine Puro (Clean VOD).
 * Combines the project's full anti-blocking & acceleration stack:
 *  - Domain header profiles + Range policy + leak stripping (`domainHeaderProfiles`)
 *  - Stealth browser TLS/HTTP2 (`stealthHttpClient` / `got-scraping`)
 *  - Hardened IPv4 keep-alive + zombie-socket retry + Spain VPN / Egress proxy (`tlsFetch` + `spainVpnGatewayService`)
 *  - Native `curl` HTTP/2 fallback (`curlAndH2Client`)
 *  - Unified host traffic controller & rate-limit cooldown (`hostTrafficController`)
 *  - Dynamic throughput & circuit-breaker telemetry (`vodHostCircuitBreaker`)
 */
import { type Response as UndiciResponse } from 'undici';
import {
  normalizeProxyUrlForGot,
  shouldEscalateToStealthTls,
  stealthHttpFetch,
} from '../utils/stealthHttpClient.ts';
import {
  shouldRelaxStreamingTls,
  streamingFetch,
} from '../utils/tlsFetch.ts';
import {
  enforceRangePolicy,
  resolveDomainHeaderProfile,
  stripProxyAndInternalHeaders,
} from '../routes/proxies/domainHeaderProfiles.ts';
import {
  getFallbackEgressProxyUrlForTarget,
  getSpainProxyUrlForTarget,
  markHostNeedsProxyFallback,
  shouldRouteThroughSpainProxy,
} from '../services/spainVpnGatewayService.ts';
import {
  clearHostCurlFallbackFailure,
  curlGetBufferWithStatus,
  markHostNeedsCurlFallback,
  resolveKnownUpstreamReferer,
  shouldBypassNodeFetch,
} from '../extractors/httpHelperParts/curlAndH2Client.ts';
import {
  acquireHostTrafficSlot,
  classifyTransportStageFromError,
  markHostRateLimitCooldown,
  recordStreamStageEvent,
} from '../services/hostTrafficController.ts';
import {
  recordVodHostOutcome,
  recordVodHostThroughput,
} from '../services/vodHostCircuitBreaker.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import {
  assertSafeCleanVodUrl,
  buildUpstreamHeaders,
  type CleanVodUpstreamHeaders,
} from './urlSafety.ts';

const CLEAN_VOD_STEALTH_PREFER_HOST_RE =
  /(?:^|\.)(?:97bf1\.com|vidaraa?\.[a-z]+|fastream\.[a-z]+|vidhide[a-z0-9]*\.[a-z]+|streamwish\.[a-z]+|filelions\.[a-z]+|hglink\.[a-z]+)$/i;

const stealthEscalatedHosts = new LruTtlCache<string, true>(200, 30 * 60 * 1000);

function getCleanHostKey(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

export function markCleanVodHostNeedsStealth(rawUrl: string): void {
  const host = getCleanHostKey(rawUrl);
  if (host) {
    stealthEscalatedHosts.set(host, true);
  }
}

export function shouldUseCleanVodStealth(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return false;
  if (stealthEscalatedHosts.get(host)) return true;
  if (CLEAN_VOD_STEALTH_PREFER_HOST_RE.test(host)) return true;
  return shouldEscalateToStealthTls(rawUrl);
}

export function clearCleanVodStealthHostsForTest(): void {
  stealthEscalatedHosts.clear();
}

export async function acquireCleanHostSlot(
  url: string,
  signal?: AbortSignal,
  priority: 'interactive' | 'prefetch' = 'interactive'
): Promise<() => void> {
  return acquireHostTrafficSlot(url, { priority, signal });
}

export type CleanVodTransportKind = 'stealth' | 'streaming' | 'curl' | 'range_accel';

export interface SafeUpstreamResponse {
  response: UndiciResponse | Response;
  finalUrl: string;
  transport: CleanVodTransportKind;
}

function buildHardenedCleanHeaders(
  targetUrl: string,
  headerHint: CleanVodUpstreamHeaders,
  opts: { isManifest?: boolean; rangeHeader?: string }
): { headers: Record<string, string>; preferStealthTls: boolean } {
  const baseHeaders = buildUpstreamHeaders(targetUrl, headerHint, opts);
  const knownReferer = resolveKnownUpstreamReferer(targetUrl, headerHint.referer);
  const explicit: Record<string, string | undefined> = {
    ...baseHeaders,
    ...(knownReferer && !baseHeaders['Referer'] ? { Referer: knownReferer } : {}),
  };
  const profile = resolveDomainHeaderProfile(targetUrl, explicit);
  const stripped = stripProxyAndInternalHeaders({
    ...profile.headers,
    ...(opts.rangeHeader && !opts.isManifest ? { Range: opts.rangeHeader } : {}),
  });
  const enforced = enforceRangePolicy(targetUrl, stripped, {
    stripRangeOnRetry: Boolean(opts.isManifest),
  });
  return {
    headers: enforced,
    preferStealthTls: profile.preferStealthTls,
  };
}

function resolveBestProxyUrlForTarget(targetUrl: string): string | undefined {
  if (shouldRouteThroughSpainProxy(targetUrl)) {
    const spain = getSpainProxyUrlForTarget(targetUrl);
    if (spain) return normalizeProxyUrlForGot(spain);
  }
  const fallback = getFallbackEgressProxyUrlForTarget(targetUrl);
  return fallback ? normalizeProxyUrlForGot(fallback) : undefined;
}

function wrapBufferAsResponse(
  status: number,
  buf: Buffer,
  targetUrl: string,
  contentType = 'application/octet-stream'
): Response {
  const headers = new Headers({
    'Content-Type': contentType,
    'Content-Length': String(buf.byteLength),
  });
  const res = new Response(buf.byteLength > 0 ? new Uint8Array(buf) : null, {
    status,
    headers,
  });
  try {
    Object.defineProperty(res, 'url', { value: targetUrl });
  } catch {
    // ignore readonly
  }
  return res;
}

export async function fetchCleanUpstream(opts: {
  url: string;
  headerHint: CleanVodUpstreamHeaders;
  isManifest?: boolean;
  rangeHeader?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxRedirects?: number;
  allowStealth?: boolean;
  preferStealth?: boolean;
}): Promise<SafeUpstreamResponse> {
  const timeoutMs = opts.timeoutMs ?? (opts.isManifest ? 12_000 : 28_000);
  const allowStealth = opts.allowStealth ?? !opts.rangeHeader;
  const stageHint = opts.isManifest ? 'manifest_http' : 'segment_http';
  const startedAt = Date.now();

  const safeInitial = await assertSafeCleanVodUrl(opts.url);
  const targetUrl = safeInitial.toString();
  const { headers, preferStealthTls } = buildHardenedCleanHeaders(targetUrl, opts.headerHint, {
    isManifest: opts.isManifest,
    rangeHeader: opts.rangeHeader,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error('Upstream timeout')), timeoutMs);
  timeout.unref?.();

  const onCallerAbort = () => controller.abort(opts.signal?.reason || new Error('Client aborted'));
  if (opts.signal) {
    if (opts.signal.aborted) {
      clearTimeout(timeout);
      throw opts.signal.reason || new Error('Client aborted');
    }
    opts.signal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const tryStealthRequest = async (
    urlStr: string,
    reqHeaders: Record<string, string>,
    overrideProxy?: string | null
  ): Promise<SafeUpstreamResponse | null> => {
    if (!allowStealth || !urlStr.startsWith('https://') || controller.signal.aborted) {
      return null;
    }
    const remainingMs = Math.max(3_000, timeoutMs - (Date.now() - startedAt));
    const proxyUrl = overrideProxy !== undefined ? overrideProxy : resolveBestProxyUrlForTarget(urlStr);
    try {
      const stealthRes = await stealthHttpFetch(urlStr, {
        method: 'GET',
        headers: reqHeaders,
        http2: true,
        proxyUrl,
        useHeaderGenerator: false,
        timeoutMs: remainingMs,
        connectTimeoutMs: Math.min(8_000, remainingMs),
        readTimeoutMs: remainingMs,
        signal: controller.signal,
        rejectUnauthorized: !shouldRelaxStreamingTls(new URL(urlStr).hostname),
        stageHint,
      });
      const effectiveUrl = stealthRes.url || urlStr;
      return { response: stealthRes, finalUrl: effectiveUrl, transport: 'stealth' };
    } catch {
      return null;
    }
  };

  const tryCurlFallback = async (
    urlStr: string,
    reqHeaders: Record<string, string>
  ): Promise<SafeUpstreamResponse | null> => {
    if (opts.rangeHeader || controller.signal.aborted) return null;
    const remainingSec = Math.max(4, Math.min(18, Math.ceil((timeoutMs - (Date.now() - startedAt)) / 1000)));
    try {
      const { buf, status } = await curlGetBufferWithStatus(urlStr, reqHeaders, remainingSec);
      if (status >= 200 && status < 400 && buf.byteLength > 0) {
        markHostNeedsCurlFallback(urlStr);
        if (!opts.isManifest && buf.byteLength >= 128 * 1024) {
          recordVodHostThroughput(urlStr, buf.byteLength, Math.max(1, Date.now() - startedAt));
        }
        recordVodHostOutcome(urlStr, true, Date.now() - startedAt);
        recordStreamStageEvent({
          stage: stageHint,
          ok: true,
          targetOrHost: getCleanHostKey(urlStr),
          statusCode: status,
          latencyMs: Date.now() - startedAt,
        });
        const ct = opts.isManifest
          ? 'application/vnd.apple.mpegurl; charset=utf-8'
          : 'application/octet-stream';
        return {
          response: wrapBufferAsResponse(status, buf, urlStr, ct),
          finalUrl: urlStr,
          transport: 'curl',
        };
      }
      return null;
    } catch {
      return null;
    }
  };

  try {
    // Tier 0: Hosts previously learned to require native curl/HTTP2
    if (!opts.rangeHeader && shouldBypassNodeFetch(targetUrl)) {
      const curlDirect = await tryCurlFallback(targetUrl, headers);
      if (curlDirect) return curlDirect;
    }

    // Tier 1: Primary browser TLS/HTTP2 stealth path for strict/WAF HTTPS CDNs
    if (allowStealth && (opts.preferStealth || preferStealthTls || shouldUseCleanVodStealth(targetUrl))) {
      const stealthPrimary = await tryStealthRequest(targetUrl, headers);
      if (stealthPrimary && (stealthPrimary.response.ok || stealthPrimary.response.status === 404)) {
        clearHostCurlFallbackFailure(targetUrl);
        recordVodHostOutcome(targetUrl, stealthPrimary.response.ok, Date.now() - startedAt);
        return stealthPrimary;
      }
      if (stealthPrimary) {
        if (stealthPrimary.response.status === 429 || stealthPrimary.response.status === 503) {
          markHostRateLimitCooldown(targetUrl, 3_000);
        }
        await stealthPrimary.response.body?.cancel().catch(() => {});
      }
    }

    // Tier 2: Hardened streamingFetch (cached IPv4 DNS, keep-alive, Spain VPN, egress proxy fallback, stealth escalation)
    let response: Response;
    try {
      response = await streamingFetch(targetUrl, {
        method: 'GET',
        headers,
        signal: controller.signal,
        timeoutMs: Math.max(4_000, timeoutMs - (Date.now() - startedAt)),
        connectTimeoutMs: Math.min(8_000, timeoutMs),
        stageHint,
        allowStealthFallback: allowStealth,
      });
    } catch (streamErr) {
      recordStreamStageEvent({
        stage: classifyTransportStageFromError(stageHint, streamErr),
        ok: false,
        targetOrHost: getCleanHostKey(targetUrl),
        error: streamErr instanceof Error ? streamErr.message : String(streamErr),
        latencyMs: Date.now() - startedAt,
      });
      if (!controller.signal.aborted) {
        const stealthRescue = await tryStealthRequest(targetUrl, headers);
        if (stealthRescue && stealthRescue.response.ok) {
          markCleanVodHostNeedsStealth(targetUrl);
          recordVodHostOutcome(targetUrl, true, Date.now() - startedAt);
          return stealthRescue;
        }
        if (stealthRescue) {
          await stealthRescue.response.body?.cancel().catch(() => {});
        }
        const curlRescue = await tryCurlFallback(targetUrl, headers);
        if (curlRescue) return curlRescue;
      }
      recordVodHostOutcome(targetUrl, false, Date.now() - startedAt);
      throw streamErr;
    }

    if (response.status === 429 || response.status === 503) {
      markHostRateLimitCooldown(targetUrl, 3_000);
    }

    // Tier 3: On WAF/rate-limit rejections (403/406/429/503), escalate through stealth + egress proxy + curl
    if (
      response.status === 403 ||
      response.status === 406 ||
      response.status === 429 ||
      response.status === 503
    ) {
      const egressFallbackProxy = getFallbackEgressProxyUrlForTarget(targetUrl);
      const stealthEscalated = await tryStealthRequest(
        targetUrl,
        headers,
        egressFallbackProxy ? normalizeProxyUrlForGot(egressFallbackProxy) : undefined
      );
      if (stealthEscalated && stealthEscalated.response.ok) {
        await response.body?.cancel().catch(() => {});
        markCleanVodHostNeedsStealth(targetUrl);
        if (egressFallbackProxy) markHostNeedsProxyFallback(targetUrl);
        recordVodHostOutcome(targetUrl, true, Date.now() - startedAt);
        return stealthEscalated;
      }
      if (stealthEscalated) {
        await stealthEscalated.response.body?.cancel().catch(() => {});
      }

      const curlEscalated = await tryCurlFallback(targetUrl, headers);
      if (curlEscalated) {
        await response.body?.cancel().catch(() => {});
        return curlEscalated;
      }
    }

    const finalUrl = response.url || targetUrl;
    if (response.ok) {
      clearHostCurlFallbackFailure(targetUrl);
    }
    recordVodHostOutcome(targetUrl, response.ok, Date.now() - startedAt);
    return { response, finalUrl, transport: 'streaming' };
  } finally {
    clearTimeout(timeout);
    if (opts.signal) {
      opts.signal.removeEventListener('abort', onCallerAbort);
    }
  }
}

export interface CachedSegmentEntry {
  data: Buffer;
  contentType: string;
  cachedAt: number;
}

const MAX_CACHE_BYTES = 96 * 1024 * 1024;
const MAX_SINGLE_SEGMENT_BYTES = 8 * 1024 * 1024;
const SEGMENT_CACHE_TTL_MS = 10 * 60 * 1000;

export class CleanSegmentCache {
  private entries = new Map<string, CachedSegmentEntry>();
  private totalBytes = 0;

  get(key: string): CachedSegmentEntry | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (Date.now() - entry.cachedAt > SEGMENT_CACHE_TTL_MS) {
      this.totalBytes -= entry.data.byteLength;
      this.entries.delete(key);
      return null;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry;
  }

  set(key: string, data: Buffer, contentType: string): void {
    if (data.byteLength === 0 || data.byteLength > MAX_SINGLE_SEGMENT_BYTES) return;
    const prev = this.entries.get(key);
    if (prev) {
      this.totalBytes -= prev.data.byteLength;
      this.entries.delete(key);
    }
    while (this.totalBytes + data.byteLength > MAX_CACHE_BYTES && this.entries.size > 0) {
      const oldestKey = this.entries.keys().next().value;
      if (!oldestKey) break;
      const old = this.entries.get(oldestKey);
      this.entries.delete(oldestKey);
      if (old) this.totalBytes -= old.data.byteLength;
    }
    this.entries.set(key, { data, contentType, cachedAt: Date.now() });
    this.totalBytes += data.byteLength;
  }

  getStats(): { entries: number; bytes: number; maxBytes: number } {
    return { entries: this.entries.size, bytes: this.totalBytes, maxBytes: MAX_CACHE_BYTES };
  }
}

export const cleanSegmentCache = new CleanSegmentCache();
