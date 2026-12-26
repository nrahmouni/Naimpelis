import { Agent, fetch as undiciFetch, type Response as UndiciResponse } from 'undici';
import {
  assertSafeCleanVodUrl,
  buildUpstreamHeaders,
  isStrictSocketHost,
  type CleanVodUpstreamHeaders,
} from './urlSafety.ts';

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
  response: UndiciResponse;
  finalUrl: string;
}

export async function fetchCleanUpstream(opts: {
  url: string;
  headerHint: CleanVodUpstreamHeaders;
  isManifest?: boolean;
  rangeHeader?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxRedirects?: number;
}): Promise<SafeUpstreamResponse> {
  const maxRedirects = opts.maxRedirects ?? 5;
  const timeoutMs = opts.timeoutMs ?? (opts.isManifest ? 12_000 : 28_000);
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

  try {
    for (let hop = 0; hop <= maxRedirects; hop++) {
      const safeUrl = await assertSafeCleanVodUrl(currentUrl);
      const response = await undiciFetch(safeUrl.toString(), {
        method: 'GET',
        headers: currentHeaders,
        redirect: 'manual',
        signal: controller.signal,
        dispatcher: cleanVodDispatcher,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        await response.body?.cancel().catch(() => {});
        if (!location) {
          return { response, finalUrl: safeUrl.toString() };
        }
        const nextUrl = new URL(location, safeUrl);
        currentHeaders = stripCrossOriginHeaders(currentHeaders, safeUrl, nextUrl);
        currentUrl = nextUrl.toString();
        continue;
      }

      return { response, finalUrl: safeUrl.toString() };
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
