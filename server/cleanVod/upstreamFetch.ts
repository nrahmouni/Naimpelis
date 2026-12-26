import { Agent, fetch as undiciFetch, type Response as UndiciResponse } from 'undici';
import {
  shouldEscalateToStealthTls,
  stealthHttpFetch,
} from '../utils/stealthHttpClient.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import {
  assertSafeCleanVodUrl,
  buildUpstreamHeaders,
  isStrictSocketHost,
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

const cleanVodDispatcher = new Agent({
  connections: 12,
  pipelining: 1,
  allowH2: true,
  keepAliveTimeout: 25_000,
  keepAliveMaxTimeout: 60_000,
  connectTimeout: 8_000,
  headersTimeout: 14_000,
  bodyTimeout: 30_000,
  connect: {
    family: 4,
    rejectUnauthorized: true,
  },
});

interface HostSemaphore {
  active: number;
  queue: Array<() => void>;
}

const hostSemaphores = new Map<string, HostSemaphore>();

function getMaxConcurrencyForHost(url: string): number {
  return isStrictSocketHost(url) ? 2 : 6;
}

export async function acquireCleanHostSlot(
  url: string,
  signal?: AbortSignal
): Promise<() => void> {
  let host = 'unknown';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    host = 'unknown';
  }
  const limit = getMaxConcurrencyForHost(url);
  let sem = hostSemaphores.get(host);
  if (!sem) {
    sem = { active: 0, queue: [] };
    hostSemaphores.set(host, sem);
  }

  if (sem.active < limit) {
    sem.active += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      sem.active = Math.max(0, sem.active - 1);
      const next = sem.queue.shift();
      if (next) next();
      else if (sem.active === 0) hostSemaphores.delete(host);
    };
  }

  return new Promise<() => void>((resolve, reject) => {
    const onAbort = () => {
      const idx = sem.queue.indexOf(grant);
      if (idx >= 0) sem.queue.splice(idx, 1);
      reject(signal?.reason || new Error('Aborted while waiting for host slot'));
    };

    const grant = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
      if (signal?.aborted) {
        const next = sem.queue.shift();
        if (next) next();
        reject(signal.reason || new Error('Aborted while waiting for host slot'));
        return;
      }
      sem.active += 1;
      let released = false;
      resolve(() => {
        if (released) return;
        released = true;
        sem.active = Math.max(0, sem.active - 1);
        const next = sem.queue.shift();
        if (next) next();
        else if (sem.active === 0) hostSemaphores.delete(host);
      });
    };

    if (signal?.aborted) {
      reject(signal.reason || new Error('Aborted while waiting for host slot'));
      return;
    }
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    sem.queue.push(grant);
  });
}

function stripCrossOriginHeaders(
  headers: Record<string, string>,
  prevUrl: URL,
  nextUrl: URL
): Record<string, string> {
  if (prevUrl.origin === nextUrl.origin) return headers;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    if (lower === 'authorization' || lower === 'cookie' || lower === 'origin') {
      continue;
    }
    out[k] = v;
  }
  return out;
}

export interface SafeUpstreamResponse {
  response: UndiciResponse | Response;
  finalUrl: string;
  transport: 'stealth' | 'undici';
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
  const maxRedirects = opts.maxRedirects ?? 5;
  const timeoutMs = opts.timeoutMs ?? (opts.isManifest ? 12_000 : 28_000);
  const allowStealth = opts.allowStealth ?? !opts.rangeHeader;
  let currentUrl = opts.url;
  let currentHeaders = buildUpstreamHeaders(currentUrl, opts.headerHint, {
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

  const startedAt = Date.now();
  const tryStealthRequest = async (safeUrl: URL, headers: Record<string, string>): Promise<SafeUpstreamResponse | null> => {
    if (!allowStealth || safeUrl.protocol !== 'https:' || controller.signal.aborted) {
      return null;
    }
    const remainingMs = Math.max(3_000, timeoutMs - (Date.now() - startedAt));
    try {
      const stealthRes = await stealthHttpFetch(safeUrl.toString(), {
        method: 'GET',
        headers,
        http2: true,
        useHeaderGenerator: false,
        timeoutMs: remainingMs,
        connectTimeoutMs: Math.min(8_000, remainingMs),
        readTimeoutMs: remainingMs,
        signal: controller.signal,
        rejectUnauthorized: false,
        stageHint: opts.isManifest ? 'manifest_http' : 'segment_http',
      });
      const effectiveUrl = stealthRes.url || safeUrl.toString();
      return { response: stealthRes, finalUrl: effectiveUrl, transport: 'stealth' };
    } catch {
      return null;
    }
  };

  try {
    // Primary stealth path for HTTPS hosts that benefit from browser TLS/HTTP2 fingerprint
    if (allowStealth && (opts.preferStealth || shouldUseCleanVodStealth(currentUrl))) {
      const safeInitial = await assertSafeCleanVodUrl(currentUrl);
      const stealthPrimary = await tryStealthRequest(safeInitial, currentHeaders);
      if (stealthPrimary && (stealthPrimary.response.ok || stealthPrimary.response.status === 404)) {
        return stealthPrimary;
      }
      if (stealthPrimary) {
        await stealthPrimary.response.body?.cancel().catch(() => {});
      }
    }

    for (let hop = 0; hop <= maxRedirects; hop++) {
      const safeUrl = await assertSafeCleanVodUrl(currentUrl);
      let response: UndiciResponse;
      try {
        response = await undiciFetch(safeUrl.toString(), {
          method: 'GET',
          headers: currentHeaders,
          redirect: 'manual',
          signal: controller.signal,
          dispatcher: cleanVodDispatcher,
        });
      } catch (undiciErr) {
        if (!controller.signal.aborted && allowStealth && safeUrl.protocol === 'https:') {
          const stealthFallback = await tryStealthRequest(safeUrl, currentHeaders);
          if (stealthFallback && stealthFallback.response.ok) {
            markCleanVodHostNeedsStealth(safeUrl.toString());
            return stealthFallback;
          }
          if (stealthFallback) {
            await stealthFallback.response.body?.cancel().catch(() => {});
          }
        }
        throw undiciErr;
      }

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        await response.body?.cancel().catch(() => {});
        if (!location) {
          return { response, finalUrl: safeUrl.toString(), transport: 'undici' };
        }
        const nextUrl = new URL(location, safeUrl);
        currentHeaders = stripCrossOriginHeaders(currentHeaders, safeUrl, nextUrl);
        currentUrl = nextUrl.toString();
        continue;
      }

      // Auto-escalate to stealthHttpClient on WAF/fingerprint rejections (403/406/429/503)
      if (
        allowStealth &&
        safeUrl.protocol === 'https:' &&
        (response.status === 403 ||
          response.status === 406 ||
          response.status === 429 ||
          response.status === 503)
      ) {
        const stealthEscalated = await tryStealthRequest(safeUrl, currentHeaders);
        if (stealthEscalated && stealthEscalated.response.ok) {
          await response.body?.cancel().catch(() => {});
          markCleanVodHostNeedsStealth(safeUrl.toString());
          return stealthEscalated;
        }
        if (stealthEscalated) {
          await stealthEscalated.response.body?.cancel().catch(() => {});
        }
      }

      return { response, finalUrl: safeUrl.toString(), transport: 'undici' };
    }
    const err = new Error('Too many redirects') as Error & { statusCode?: number };
    err.statusCode = 502;
    throw err;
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

const MAX_CACHE_BYTES = 64 * 1024 * 1024;
const MAX_SINGLE_SEGMENT_BYTES = 6 * 1024 * 1024;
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
