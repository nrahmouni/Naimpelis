/**
 * @module server/routes/proxies/liveManifestWarmCache
 * @description Short-lived in-memory warm cache shared between stream-extract probing,
 * HLS proxy manifest rewriting, and TS segment proxying so live channels start without
 * duplicate upstream manifest/segment roundtrips.
 */
import { LruTtlCache } from '../../utils/lruCache.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import { curlGetBufferWithStatus } from '../../extractors/httpHelpers.ts';
import {
  enforceRangePolicy,
  resolveDomainHeaderProfile,
  stripProxyAndInternalHeaders,
} from './domainHeaderProfiles.ts';
import {
  acquireHostTrafficSlot,
  hasActiveInteractiveHostTraffic,
} from '../../services/hostTrafficController.ts';

export interface WarmManifestEntry {
  text: string;
  baseUrl: string;
  referer: string;
}

export interface WarmSegmentEntry {
  status: number;
  contentType: string;
  buffer: Buffer;
}

export interface WarmSegmentCacheStats {
  entries: number;
  totalBytes: number;
  maxBytes: number;
  maxEntries: number;
  maxSegmentBytes: number;
  ttlMs: number;
  hits: number;
  misses: number;
}

interface InternalWarmSegmentRecord {
  entry: WarmSegmentEntry;
  bytes: number;
  expiresAt: number;
}

export const MAX_PREFETCH_SEGMENT_BYTES = 3 * 1024 * 1024;
export const MAX_WARM_SEGMENT_CACHE_TOTAL_BYTES = 24 * 1024 * 1024;
export const MAX_WARM_SEGMENT_CACHE_ENTRIES = 12;
export const WARM_SEGMENT_CACHE_TTL_MS = 5_000;

const warmRawManifestCache = new LruTtlCache<string, WarmManifestEntry>(64, 4_500);
const warmSegmentEntries = new Map<string, InternalWarmSegmentRecord>();
let warmSegmentTotalBytes = 0;
let warmSegmentHits = 0;
let warmSegmentMisses = 0;
let lastWarmPruneAt = 0;
const inFlightSegmentPrefetch = new Map<string, Promise<void>>();

function deleteWarmSegmentEntry(targetUrl: string): boolean {
  const existing = warmSegmentEntries.get(targetUrl);
  if (!existing) return false;
  warmSegmentEntries.delete(targetUrl);
  warmSegmentTotalBytes = Math.max(0, warmSegmentTotalBytes - existing.bytes);
  return true;
}

function pruneExpiredWarmSegments(now: number): void {
  for (const [key, record] of warmSegmentEntries.entries()) {
    if (now >= record.expiresAt) {
      warmSegmentEntries.delete(key);
      warmSegmentTotalBytes = Math.max(0, warmSegmentTotalBytes - record.bytes);
    }
  }
}

function hasFreshWarmSegment(targetUrl: string): boolean {
  const record = warmSegmentEntries.get(targetUrl);
  if (!record) return false;
  if (Date.now() >= record.expiresAt) {
    deleteWarmSegmentEntry(targetUrl);
    return false;
  }
  return true;
}

export function storeWarmSegmentEntry(targetUrl: string, entry: WarmSegmentEntry): void {
  const bytes = entry.buffer.byteLength;
  if (!targetUrl || bytes <= 0 || bytes > MAX_PREFETCH_SEGMENT_BYTES) return;

  const now = Date.now();
  if (
    warmSegmentEntries.size >= MAX_WARM_SEGMENT_CACHE_ENTRIES - 1 ||
    now - lastWarmPruneAt >= 2_000
  ) {
    lastWarmPruneAt = now;
    pruneExpiredWarmSegments(now);
  }
  deleteWarmSegmentEntry(targetUrl);

  while (
    warmSegmentEntries.size > 0 &&
    (warmSegmentEntries.size >= MAX_WARM_SEGMENT_CACHE_ENTRIES ||
      warmSegmentTotalBytes + bytes > MAX_WARM_SEGMENT_CACHE_TOTAL_BYTES)
  ) {
    const oldestKey = warmSegmentEntries.keys().next().value;
    if (oldestKey === undefined) break;
    deleteWarmSegmentEntry(oldestKey);
  }

  if (warmSegmentTotalBytes + bytes > MAX_WARM_SEGMENT_CACHE_TOTAL_BYTES) {
    return;
  }

  warmSegmentEntries.set(targetUrl, {
    entry,
    bytes,
    expiresAt: now + WARM_SEGMENT_CACHE_TTL_MS,
  });
  warmSegmentTotalBytes += bytes;
}

export function setWarmRawManifest(targetUrl: string, entry: WarmManifestEntry): void {
  if (!targetUrl || !entry.text) return;
  warmRawManifestCache.set(targetUrl, entry);
}

export function consumeWarmRawManifest(targetUrl: string): WarmManifestEntry | null {
  if (!targetUrl) return null;
  const hit = warmRawManifestCache.get(targetUrl) || null;
  if (hit) {
    warmRawManifestCache.delete(targetUrl);
  }
  return hit;
}

export function getWarmPrefetchedSegment(targetUrl: string): WarmSegmentEntry | null {
  if (!targetUrl) return null;
  const record = warmSegmentEntries.get(targetUrl);
  if (!record) {
    warmSegmentMisses += 1;
    return null;
  }
  deleteWarmSegmentEntry(targetUrl);
  if (Date.now() >= record.expiresAt) {
    warmSegmentMisses += 1;
    return null;
  }
  warmSegmentHits += 1;
  return record.entry;
}

export function clearWarmSegmentCache(): void {
  warmSegmentEntries.clear();
  warmSegmentTotalBytes = 0;
  warmSegmentHits = 0;
  warmSegmentMisses = 0;
  lastWarmPruneAt = 0;
}

export function getWarmSegmentCacheStats(): WarmSegmentCacheStats {
  pruneExpiredWarmSegments(Date.now());
  return {
    entries: warmSegmentEntries.size,
    totalBytes: warmSegmentTotalBytes,
    maxBytes: MAX_WARM_SEGMENT_CACHE_TOTAL_BYTES,
    maxEntries: MAX_WARM_SEGMENT_CACHE_ENTRIES,
    maxSegmentBytes: MAX_PREFETCH_SEGMENT_BYTES,
    ttlMs: WARM_SEGMENT_CACHE_TTL_MS,
    hits: warmSegmentHits,
    misses: warmSegmentMisses,
  };
}

export async function prefetchSegmentToWarmCache(
  targetUrl: string,
  referer: string,
  options?: { signal?: AbortSignal }
): Promise<void> {
  if (!targetUrl || options?.signal?.aborted || hasFreshWarmSegment(targetUrl)) return;
  const existing = inFlightSegmentPrefetch.get(targetUrl);
  if (existing) return existing;

  const task = (async () => {
    let releaseSlot: (() => void) | null = null;
    try {
      await assertSafeProxyUrl(targetUrl);
      if (options?.signal?.aborted) return;

      // Avoid contending with an active interactive request to a strict single-slot origin
      if (hasActiveInteractiveHostTraffic(targetUrl)) {
        return;
      }

      releaseSlot = await acquireHostTrafficSlot(targetUrl, {
        priority: 'prefetch',
        signal: options?.signal,
      });
      if (options?.signal?.aborted) return;

      const profile = resolveDomainHeaderProfile(
        targetUrl,
        referer ? { Referer: referer } : undefined
      );
      const headers = enforceRangePolicy(
        targetUrl,
        stripProxyAndInternalHeaders(profile.headers)
      );

      const prefetchCtrl = new AbortController();
      const timeoutTimer = setTimeout(() => prefetchCtrl.abort(), 3_500);
      timeoutTimer.unref?.();
      const onParentAbort = () => prefetchCtrl.abort();
      options?.signal?.addEventListener('abort', onParentAbort, { once: true });

      let exceededSizeCap = false;
      try {
        const res = await streamingFetch(targetUrl, {
          headers,
          timeoutMs: 3_500,
          signal: prefetchCtrl.signal,
          stageHint: 'segment_http',
        }).catch(() => null);

        if (res && res.ok) {
          const cl = Number(res.headers.get('content-length') || 0);
          if (cl > MAX_PREFETCH_SEGMENT_BYTES) {
            exceededSizeCap = true;
            void res.body?.cancel().catch(() => {});
            return;
          }
          if (!res.body) {
            return;
          }
          const reader = res.body.getReader();
          const chunks: Buffer[] = [];
          let totalBytes = 0;
          try {
            while (true) {
              if (options?.signal?.aborted || prefetchCtrl.signal.aborted) {
                await reader.cancel().catch(() => {});
                return;
              }
              const { done, value } = await reader.read();
              if (done) break;
              if (!value || value.byteLength === 0) continue;
              totalBytes += value.byteLength;
              if (totalBytes > MAX_PREFETCH_SEGMENT_BYTES) {
                exceededSizeCap = true;
                await reader.cancel().catch(() => {});
                return;
              }
              chunks.push(Buffer.from(value));
            }
          } catch {
            await reader.cancel().catch(() => {});
            chunks.length = 0;
            totalBytes = 0;
          }
          if (
            !options?.signal?.aborted &&
            !prefetchCtrl.signal.aborted &&
            totalBytes > 0 &&
            totalBytes <= MAX_PREFETCH_SEGMENT_BYTES
          ) {
            storeWarmSegmentEntry(targetUrl, {
              status: res.status,
              contentType: res.headers.get('content-type') || 'video/mp2t',
              buffer: Buffer.concat(chunks, totalBytes),
            });
            return;
          }
        } else if (res) {
          void res.body?.cancel().catch(() => {});
        }
      } finally {
        clearTimeout(timeoutTimer);
        options?.signal?.removeEventListener('abort', onParentAbort);
      }

      if (exceededSizeCap || options?.signal?.aborted || prefetchCtrl.signal.aborted) return;

      const curlRes = await curlGetBufferWithStatus(targetUrl, headers, 4).catch(() => ({
        buf: Buffer.alloc(0),
        status: 502,
      }));
      if (
        !options?.signal?.aborted &&
        curlRes.buf.byteLength > 0 &&
        curlRes.buf.byteLength <= MAX_PREFETCH_SEGMENT_BYTES &&
        curlRes.status >= 200 &&
        curlRes.status < 400
      ) {
        storeWarmSegmentEntry(targetUrl, {
          status: curlRes.status,
          contentType: 'video/mp2t',
          buffer: curlRes.buf,
        });
      }
    } catch {
      // Non-fatal background warm-up
    } finally {
      releaseSlot?.();
      inFlightSegmentPrefetch.delete(targetUrl);
    }
  })();

  inFlightSegmentPrefetch.set(targetUrl, task);
  return task;
}
