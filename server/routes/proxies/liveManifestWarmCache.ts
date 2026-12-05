/**
 * @module server/routes/proxies/liveManifestWarmCache
 * @description Shared multi-viewer LRU cache + Single-Flight request coalescing
 * for HLS live manifests and TS/CMAF segments.
 *
 * Eliminates one-shot `.delete()` cache eviction so 1,000+ concurrent viewers on
 * the same live match share a single upstream manifest/segment fetch, and removes
 * OS `curl` subprocess spawning in favor of persistent keep-alive HTTP fetches.
 */
import { LruTtlCache } from '../../utils/lruCache.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import { getPreferredUpstreamUa } from '../../extractors/httpHelpers.ts';

export interface WarmManifestEntry {
  text: string;
  baseUrl: string;
  referer: string;
  fetchedAt?: number;
}

export interface WarmSegmentEntry {
  status: number;
  contentType: string;
  buffer: Buffer;
}

const MAX_PREFETCH_SEGMENT_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_SEGMENT_CACHE_BYTES = 64 * 1024 * 1024;

// Shared micro-cache for raw live manifests (1.5s TTL collapses concurrent playlist polls)
const warmRawManifestCache = new LruTtlCache<string, WarmManifestEntry>(200, 1_500);

// Shared LRU cache for immutable live segments (25s TTL, bounded by entries + total bytes)
const warmSegmentBufferCache = new LruTtlCache<string, WarmSegmentEntry>(160, 25_000);
const segmentByteSizes = new Map<string, number>();
let totalSegmentCacheBytes = 0;

// Single-flight registries so N concurrent viewers generate exactly 1 upstream fetch
const inFlightSegmentFetches = new Map<string, Promise<WarmSegmentEntry | null>>();

function trackSegmentCacheInsert(targetUrl: string, entry: WarmSegmentEntry): void {
  const newSize = entry.buffer.byteLength;
  if (newSize <= 0 || newSize > MAX_PREFETCH_SEGMENT_BYTES) return;

  const prevSize = segmentByteSizes.get(targetUrl) || 0;
  totalSegmentCacheBytes = Math.max(0, totalSegmentCacheBytes - prevSize);

  // Evict oldest keys if byte budget would be exceeded
  if (totalSegmentCacheBytes + newSize > MAX_TOTAL_SEGMENT_CACHE_BYTES) {
    for (const [k, sz] of segmentByteSizes.entries()) {
      segmentByteSizes.delete(k);
      warmSegmentBufferCache.delete(k);
      totalSegmentCacheBytes = Math.max(0, totalSegmentCacheBytes - sz);
      if (totalSegmentCacheBytes + newSize <= MAX_TOTAL_SEGMENT_CACHE_BYTES * 0.8) {
        break;
      }
    }
  }

  warmSegmentBufferCache.set(targetUrl, entry);
  segmentByteSizes.set(targetUrl, newSize);
  totalSegmentCacheBytes += newSize;
}

export function setWarmRawManifest(targetUrl: string, entry: WarmManifestEntry): void {
  if (!targetUrl || !entry.text) return;
  warmRawManifestCache.set(targetUrl, { ...entry, fetchedAt: Date.now() });
}

/**
 * Shared read (non-destructive): multiple viewers within the micro-TTL share
 * the same warm manifest without triggering duplicate upstream fetches.
 */
export function consumeWarmRawManifest(targetUrl: string): WarmManifestEntry | null {
  if (!targetUrl) return null;
  return warmRawManifestCache.get(targetUrl) || null;
}

/**
 * Shared read (non-destructive): multiple viewers requesting the same .ts/.m4s
 * segment hit RAM cache directly without deleting it for subsequent viewers.
 */
export function getWarmPrefetchedSegment(targetUrl: string): WarmSegmentEntry | null {
  if (!targetUrl) return null;
  const hit = warmSegmentBufferCache.get(targetUrl) || null;
  if (!hit && segmentByteSizes.has(targetUrl)) {
    const sz = segmentByteSizes.get(targetUrl) || 0;
    segmentByteSizes.delete(targetUrl);
    totalSegmentCacheBytes = Math.max(0, totalSegmentCacheBytes - sz);
  }
  return hit;
}

export function setWarmPrefetchedSegment(targetUrl: string, entry: WarmSegmentEntry): void {
  if (!targetUrl || !entry?.buffer?.length) return;
  trackSegmentCacheInsert(targetUrl, entry);
}

/**
 * Single-flight shared segment fetch: collapses concurrent requests for the same
 * live segment URL into 1 persistent HTTP keep-alive upstream fetch and stores
 * the result in the bounded shared LRU cache.
 */
export async function getOrFetchSharedSegment(
  targetUrl: string,
  referer: string,
  timeoutMs = 3_500
): Promise<WarmSegmentEntry | null> {
  if (!targetUrl) return null;

  const cached = getWarmPrefetchedSegment(targetUrl);
  if (cached) return cached;

  const existing = inFlightSegmentFetches.get(targetUrl);
  if (existing) return existing;

  const task = (async (): Promise<WarmSegmentEntry | null> => {
    try {
      await assertSafeProxyUrl(targetUrl);
      const headers: Record<string, string> = {
        'User-Agent': getPreferredUpstreamUa(targetUrl),
        Accept: '*/*',
      };
      if (referer) {
        headers['Referer'] = referer;
        try {
          headers['Origin'] = new URL(referer).origin;
        } catch {
          // ignore invalid referer origin
        }
      }

      let res = await streamingFetch(targetUrl, {
        headers,
        timeoutMs,
      }).catch(() => null);

      if (
        res &&
        (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 406) &&
        headers['Origin']
      ) {
        void res.body?.cancel?.().catch(() => {});
        const noOriginHeaders: Record<string, string> = { ...headers };
        delete noOriginHeaders['Origin'];
        res = await streamingFetch(targetUrl, {
          headers: noOriginHeaders,
          timeoutMs,
        }).catch(() => null);
      }

      if (!res || !res.ok) {
        void res?.body?.cancel?.().catch(() => {});
        return null;
      }

      const cl = Number(res.headers.get('content-length') || 0);
      if (cl > MAX_PREFETCH_SEGMENT_BYTES) {
        void res.body?.cancel?.().catch(() => {});
        return null;
      }

      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > MAX_PREFETCH_SEGMENT_BYTES) {
        return null;
      }

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      const headProbe = buf.subarray(0, Math.min(buf.length, 64)).toString('utf8').trimStart();
      if (/^(<!doctype|<html\b|<head\b|<body\b)/i.test(headProbe)) {
        return null;
      }

      const entry: WarmSegmentEntry = {
        status: res.status,
        contentType: ct || 'video/mp2t',
        buffer: buf,
      };
      trackSegmentCacheInsert(targetUrl, entry);
      return entry;
    } catch {
      return null;
    } finally {
      inFlightSegmentFetches.delete(targetUrl);
    }
  })();

  inFlightSegmentFetches.set(targetUrl, task);
  return task;
}

export async function prefetchSegmentToWarmCache(targetUrl: string, referer: string): Promise<void> {
  if (!targetUrl || getWarmPrefetchedSegment(targetUrl)) return;
  await getOrFetchSharedSegment(targetUrl, referer, 2_800).catch(() => null);
}
