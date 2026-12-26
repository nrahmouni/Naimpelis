/**
 * @module server/routes/proxies/liveManifestWarmCache
 * @description Short-lived in-memory warm cache shared between stream-extract probing,
 * HLS proxy manifest rewriting, and TS segment proxying so live channels start without
 * duplicate upstream manifest/segment roundtrips.
 */
import { LruTtlCache } from '../../utils/lruCache.ts';
import { manifestCacheKey, manifestCacheTtlMs } from './hlsManifestCachePolicy.ts';
import { canReuseTsResponse } from './tsCacheIntegrity.ts';
import { findDisguisedTsOffset } from './proxyUtils.ts';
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
import {
  isVodHostThrottled,
  recordVodHostThroughput,
} from '../../services/vodHostCircuitBreaker.ts';
import {
  fetchRangeAcceleratedBuffer,
  isHostMarkedRangeUnsupported,
} from './rangeAcceleratedFetch.ts';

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

export const MAX_PREFETCH_SEGMENT_BYTES = 8 * 1024 * 1024;
export const MAX_WARM_SEGMENT_CACHE_TOTAL_BYTES = 128 * 1024 * 1024;
export const MAX_WARM_SEGMENT_CACHE_ENTRIES = 48;
export const WARM_SEGMENT_CACHE_TTL_MS = 5_000;
export const VOD_WARM_SEGMENT_CACHE_TTL_MS = 150_000;
const MAX_CONCURRENT_VOD_LOOKAHEAD = 6;
const MAX_LOOKAHEAD_PER_HOST = 2;
const MAX_VOD_SEQUENCE_INDEX_ENTRIES = 15_000;
const VOD_SEQUENCE_INDEX_TTL_MS = 30 * 60 * 1000;

const warmRawManifestCache = new LruTtlCache<string, WarmManifestEntry>(64, 4_500);
const warmVodRawManifestCache = new LruTtlCache<string, WarmManifestEntry>(96, 60_000);
const warmSegmentEntries = new Map<string, InternalWarmSegmentRecord>();
let warmSegmentTotalBytes = 0;
let warmSegmentHits = 0;
let warmSegmentMisses = 0;
let lastWarmPruneAt = 0;
let activeVodLookaheadCount = 0;
let vodPlaylistSeq = 0;
const activeLookaheadByHost = new Map<string, number>();
const activeAccelPrefetchByHost = new Map<string, number>();
const inFlightSegmentPrefetch = new Map<string, Promise<void>>();
const inFlightVodPrefetchControllers = new Map<
  string,
  { playlistId: number; index: number; host: string; controller: AbortController }
>();
const inFlightVodPipelinePrewarm = new Map<string, Promise<void>>();
const vodSegmentNextMap = new Map<
  string,
  { playlistId: number; index: number; next: string[]; referer: string; expiresAt: number }
>();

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

export function storeWarmSegmentEntry(
  targetUrl: string,
  entry: WarmSegmentEntry,
  ttlMs = WARM_SEGMENT_CACHE_TTL_MS
): void {
  const rawBuf = entry.buffer;
  const stripOffset = rawBuf && rawBuf.byteLength > 0 ? findDisguisedTsOffset(rawBuf) : 0;
  const cleanBuf = stripOffset > 0 ? rawBuf.subarray(stripOffset) : rawBuf;
  const bytes = cleanBuf.byteLength;
  if (!targetUrl || bytes > MAX_PREFETCH_SEGMENT_BYTES || !canReuseTsResponse(entry.status, false, null, cleanBuf)) return;
  const normalizedEntry: WarmSegmentEntry =
    stripOffset > 0 ? { ...entry, buffer: cleanBuf } : entry;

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
    entry: normalizedEntry,
    bytes,
    expiresAt: now + Math.max(1_000, ttlMs),
  });
  warmSegmentTotalBytes += bytes;
}

export function setWarmRawManifest(
  targetUrl: string,
  entry: WarmManifestEntry,
  options?: { isVod?: boolean }
): void {
  if (!targetUrl || !entry.text) return;
  const ttl=manifestCacheTtlMs(targetUrl,entry.baseUrl||targetUrl,entry.text);
  // Only retain playlists eligible for short shared reuse. Rolling media
  // and opaque access-bearing URLs are fetched fresh by the player.
  if(!ttl)return;
  const key=manifestCacheKey(targetUrl,entry.referer,'');
  if (options?.isVod) {
    warmVodRawManifestCache.set(key, entry, Math.min(ttl,12_000));
  } else {
    warmRawManifestCache.set(key, entry, Math.min(ttl,1500));
  }
}

export function consumeWarmRawManifest(targetUrl: string, referer = ''): WarmManifestEntry | null {
  if (!targetUrl) return null;
  const key=manifestCacheKey(targetUrl,referer,'');
  const vodHit = warmVodRawManifestCache.get(key) || null;
  if (vodHit) { warmVodRawManifestCache.delete(key); return vodHit; }
  const hit = warmRawManifestCache.get(key) || null;
  if (hit) {
    warmRawManifestCache.delete(key);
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
  for (const active of inFlightVodPrefetchControllers.values()) {
    if (!active.controller.signal.aborted) {
      active.controller.abort();
    }
  }
  inFlightVodPrefetchControllers.clear();
  vodSegmentNextMap.clear();
  warmSegmentEntries.clear();
  warmVodRawManifestCache.clear();
  warmRawManifestCache.clear();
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

export function trimWarmSegmentCacheForMemoryRelief(targetMaxBytes = 32 * 1024 * 1024): number {
  const before = warmSegmentTotalBytes;
  pruneExpiredWarmSegments(Date.now());
  while (warmSegmentEntries.size > 0 && warmSegmentTotalBytes > targetMaxBytes) {
    const oldestKey = warmSegmentEntries.keys().next().value;
    if (oldestKey === undefined) break;
    deleteWarmSegmentEntry(oldestKey);
  }
  return Math.max(0, before - warmSegmentTotalBytes);
}

export function registerVodPlaylistSegments(segmentUrls: string[], referer: string): void {
  if (!Array.isArray(segmentUrls) || segmentUrls.length < 2) return;
  const now = Date.now();
  const expiresAt = now + VOD_SEQUENCE_INDEX_TTL_MS;
  const playlistId = ++vodPlaylistSeq;
  if (vodSegmentNextMap.size + segmentUrls.length > MAX_VOD_SEQUENCE_INDEX_ENTRIES) {
    for (const [k, v] of vodSegmentNextMap.entries()) {
      if (now >= v.expiresAt || vodSegmentNextMap.size > MAX_VOD_SEQUENCE_INDEX_ENTRIES * 0.7) {
        vodSegmentNextMap.delete(k);
        if (vodSegmentNextMap.size <= MAX_VOD_SEQUENCE_INDEX_ENTRIES * 0.7) break;
      }
    }
  }
  for (let i = 0; i < segmentUrls.length; i++) {
    const cur = segmentUrls[i];
    if (!cur) continue;
    const next: string[] = [];
    for (let j = 1; j <= 6 && i + j < segmentUrls.length; j++) {
      if (segmentUrls[i + j]) next.push(segmentUrls[i + j]);
    }
    vodSegmentNextMap.set(cur, { playlistId, index: i, next, referer, expiresAt });
  }
}

export function trackInFlightVodPrefetch(
  segmentUrl: string,
  controller: AbortController,
  host = ''
): () => void {
  const seqMeta = vodSegmentNextMap.get(segmentUrl);
  if (!seqMeta) return () => {};
  inFlightVodPrefetchControllers.set(segmentUrl, {
    playlistId: seqMeta.playlistId,
    index: seqMeta.index,
    host,
    controller,
  });
  return () => {
    const cur = inFlightVodPrefetchControllers.get(segmentUrl);
    if (cur && cur.controller === controller) {
      inFlightVodPrefetchControllers.delete(segmentUrl);
    }
  };
}

/**
 * Called whenever the player requests a VOD segment. If the user seeked to a different
 * timeline position, immediately aborts all stale in-flight lookahead prefetches belonging
 * to the same playlist so freed sockets and per-host slots serve the new seek position.
 */
export function notifyVodPlaybackPosition(currentSegmentUrl: string): number {
  if (!currentSegmentUrl) return 0;
  const rec = vodSegmentNextMap.get(currentSegmentUrl);
  if (!rec) return 0;
  if (Date.now() >= rec.expiresAt) {
    vodSegmentNextMap.delete(currentSegmentUrl);
    return 0;
  }
  let cancelled = 0;
  for (const [segUrl, active] of inFlightVodPrefetchControllers.entries()) {
    if (segUrl === currentSegmentUrl) continue;
    if (active.playlistId !== rec.playlistId) continue;
    // Keep only segments immediately ahead of the current playback position [index, index + 6]
    if (active.index < rec.index || active.index > rec.index + 6) {
      if (!active.controller.signal.aborted) {
        active.controller.abort();
        cancelled += 1;
      }
    }
  }
  return cancelled;
}

export function prewarmVodInitialSegments(
  segmentUrls: string[],
  referer: string,
  count = 2
): void {
  if (!Array.isArray(segmentUrls) || segmentUrls.length === 0) return;
  const targets = segmentUrls.slice(0, Math.max(1, Math.min(4, count)));
  for (const segUrl of targets) {
    if (!segUrl || hasFreshWarmSegment(segUrl) || inFlightSegmentPrefetch.has(segUrl)) {
      continue;
    }
    if (activeVodLookaheadCount >= MAX_CONCURRENT_VOD_LOOKAHEAD) {
      break;
    }
    void prefetchSegmentToWarmCache(segUrl, referer, {
      ttlMs: VOD_WARM_SEGMENT_CACHE_TTL_MS,
      timeoutMs: 22_000,
      allowConcurrentVodPrefetch: true,
    }).catch(() => {});
  }
}

export function scheduleVodLookaheadPrefetch(
  currentSegmentUrl: string,
  fallbackReferer = '',
  lookaheadCount = 2
): void {
  if (!currentSegmentUrl) return;
  const rec = vodSegmentNextMap.get(currentSegmentUrl);
  if (!rec) return;
  if (Date.now() >= rec.expiresAt) {
    vodSegmentNextMap.delete(currentSegmentUrl);
    return;
  }
  notifyVodPlaybackPosition(currentSegmentUrl);
  const ref = rec.referer || fallbackReferer;
  const targets = rec.next.slice(0, Math.max(1, Math.min(4, lookaheadCount)));
  for (const nextUrl of targets) {
    if (!nextUrl || hasFreshWarmSegment(nextUrl) || inFlightSegmentPrefetch.has(nextUrl)) {
      continue;
    }
    if (activeVodLookaheadCount >= MAX_CONCURRENT_VOD_LOOKAHEAD) {
      break;
    }
    void prefetchSegmentToWarmCache(nextUrl, ref, {
      ttlMs: VOD_WARM_SEGMENT_CACHE_TTL_MS,
      timeoutMs: 22_000,
      allowConcurrentVodPrefetch: true,
    }).catch(() => {});
  }
}

export async function waitForInFlightWarmSegment(
  targetUrl: string,
  signal?: AbortSignal
): Promise<WarmSegmentEntry | null> {
  if (!targetUrl) return null;
  const immediate = getWarmPrefetchedSegment(targetUrl);
  if (immediate) return immediate;
  const inFlight = inFlightSegmentPrefetch.get(targetUrl);
  if (!inFlight) return null;
  if (signal?.aborted) return null;
  try {
    if (signal) {
      await Promise.race([
        inFlight,
        new Promise<void>((resolve) => {
          if (signal.aborted) {
            resolve();
            return;
          }
          signal.addEventListener('abort', () => resolve(), { once: true });
        }),
      ]);
    } else {
      await inFlight;
    }
  } catch {
    return null;
  }
  if (signal?.aborted) return null;
  return getWarmPrefetchedSegment(targetUrl);
}

export async function prefetchSegmentToWarmCache(
  targetUrl: string,
  referer: string,
  options?: {
    signal?: AbortSignal;
    ttlMs?: number;
    timeoutMs?: number;
    allowConcurrentVodPrefetch?: boolean;
  }
): Promise<void> {
  if (!targetUrl || options?.signal?.aborted || hasFreshWarmSegment(targetUrl)) return;
  const existing = inFlightSegmentPrefetch.get(targetUrl);
  if (existing) return existing;
  const entryTtlMs = options?.ttlMs ?? WARM_SEGMENT_CACHE_TTL_MS;
  const segTimeoutMs = options?.timeoutMs ?? 3_500;
  const isConcurrentVod = Boolean(options?.allowConcurrentVodPrefetch);
  let targetHost = '';
  try {
    targetHost = new URL(targetUrl).hostname.toLowerCase();
  } catch {
    targetHost = '';
  }
  const isStrictVodEdgeHost =
    Boolean(targetHost) &&
    /(?:^|\.)97bf1\.com$|(?:^|\.)vidaraa?\.[a-z]+$|(?:^|\.)ibra\.lat$|(?:^|\.)vimeos\.net$/i.test(
      targetHost
    );
  const hostMaxLookahead = isStrictVodEdgeHost ? 1 : MAX_LOOKAHEAD_PER_HOST;
  if (isConcurrentVod) {
    const hostCount = targetHost ? activeLookaheadByHost.get(targetHost) ?? 0 : 0;
    if (
      activeVodLookaheadCount >= MAX_CONCURRENT_VOD_LOOKAHEAD ||
      (targetHost && hostCount >= hostMaxLookahead)
    ) {
      return;
    }
  }

  const task = (async () => {
    let releaseSlot: (() => void) | null = null;
    if (isConcurrentVod) {
      activeVodLookaheadCount += 1;
      if (targetHost) {
        activeLookaheadByHost.set(targetHost, (activeLookaheadByHost.get(targetHost) ?? 0) + 1);
      }
    }
    try {
      await assertSafeProxyUrl(targetUrl);
      if (options?.signal?.aborted) return;

      // Non-VOD prefetches yield completely to interactive traffic.
      // VOD lookahead keeps at most 1 prefetch per strict edge host (enforced by hostMaxLookahead
      // and acquireHostTrafficSlot's maxConcurrent=2 cap) so seg N+1 overlaps seg N without
      // bursting connections or starving high-bitrate 1080p/960p streams on per-connection limits.
      if (!isConcurrentVod && hasActiveInteractiveHostTraffic(targetUrl)) {
        return;
      }

      // Always acquire a per-host prefetch slot so lookahead + interactive requests NEVER burst
      // past the host concurrency cap and trigger upstream SYN/conn-rate firewall bans.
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
      const timeoutTimer = setTimeout(() => prefetchCtrl.abort(), segTimeoutMs);
      timeoutTimer.unref?.();
      const onParentAbort = () => prefetchCtrl.abort();
      options?.signal?.addEventListener('abort', onParentAbort, { once: true });

      const seqMeta = isConcurrentVod ? vodSegmentNextMap.get(targetUrl) : undefined;
      if (isConcurrentVod && seqMeta) {
        inFlightVodPrefetchControllers.set(targetUrl, {
          playlistId: seqMeta.playlistId,
          index: seqMeta.index,
          host: targetHost,
          controller: prefetchCtrl,
        });
      }

      let exceededSizeCap = false;
      const dlStartedAt = Date.now();
      let acquiredAccelPrefetch = false;
      try {
        const activeAccelOnHost = targetHost ? activeAccelPrefetchByHost.get(targetHost) ?? 0 : 0;
        const canUseAccelPrefetch =
          isConcurrentVod &&
          Boolean(targetHost) &&
          activeAccelOnHost < 1 &&
          !hasActiveInteractiveHostTraffic(targetUrl) &&
          isVodHostThrottled(targetUrl) &&
          !isHostMarkedRangeUnsupported(targetUrl);

        if (canUseAccelPrefetch) {
          acquiredAccelPrefetch = true;
          activeAccelPrefetchByHost.set(targetHost, activeAccelOnHost + 1);
          const accel = await fetchRangeAcceleratedBuffer(targetUrl, headers, {
            maxBytes: MAX_PREFETCH_SEGMENT_BYTES,
            additionalParts: 2,
            hedgeDelayMs: 2_500,
            chunkTimeoutMs: 12_000,
            signal: prefetchCtrl.signal,
          }).catch(() => null);
          if (accel && accel.buffer.byteLength > 0 && !prefetchCtrl.signal.aborted) {
            if (accel.chunk0Bytes && accel.chunk0ElapsedMs) {
              recordVodHostThroughput(targetUrl, accel.chunk0Bytes, accel.chunk0ElapsedMs);
            }
            storeWarmSegmentEntry(
              targetUrl,
              {
                status: accel.status,
                contentType: accel.contentType || 'video/mp2t',
                buffer: accel.buffer,
              },
              entryTtlMs
            );
            return;
          }
        }

        if (prefetchCtrl.signal.aborted) return;

        const res = await streamingFetch(targetUrl, {
          headers,
          timeoutMs: Math.min(12_000, segTimeoutMs),
          signal: prefetchCtrl.signal,
          stageHint: 'segment_http',
          forceFreshSocket: false,
        }).catch(() => null);

        if (res && res.status === 200 && !res.headers.get('content-range')) {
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
          const chunkIdleLimitMs = Math.min(10_000, segTimeoutMs);
          let chunkStallTimer: ReturnType<typeof setTimeout> | null = null;
          const clearChunkStallTimer = () => {
            if (chunkStallTimer) {
              clearTimeout(chunkStallTimer);
              chunkStallTimer = null;
            }
          };
          const armChunkStallTimer = () => {
            clearChunkStallTimer();
            chunkStallTimer = setTimeout(() => {
              chunkStallTimer = null;
              prefetchCtrl.abort();
            }, chunkIdleLimitMs);
            chunkStallTimer.unref?.();
          };
          try {
            armChunkStallTimer();
            while (true) {
              if (options?.signal?.aborted || prefetchCtrl.signal.aborted) {
                await reader.cancel().catch(() => {});
                return;
              }
              const { done, value } = await reader.read();
              if (done) break;
              armChunkStallTimer();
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
          } finally {
            clearChunkStallTimer();
          }
          if (
            !options?.signal?.aborted &&
            !prefetchCtrl.signal.aborted &&
            totalBytes > 0 &&
            totalBytes <= MAX_PREFETCH_SEGMENT_BYTES &&
            (cl === 0 || cl === totalBytes)
          ) {
            recordVodHostThroughput(targetUrl, totalBytes, Math.max(1, Date.now() - dlStartedAt));
            storeWarmSegmentEntry(
              targetUrl,
              {
                status: res.status,
                contentType: res.headers.get('content-type') || 'video/mp2t',
                buffer: Buffer.concat(chunks, totalBytes),
              },
              entryTtlMs
            );
            return;
          }
        } else if (res) {
          void res.body?.cancel().catch(() => {});
        }
      } finally {
        clearTimeout(timeoutTimer);
        options?.signal?.removeEventListener('abort', onParentAbort);
        if (acquiredAccelPrefetch && targetHost) {
          const prevAccel = activeAccelPrefetchByHost.get(targetHost) ?? 0;
          if (prevAccel <= 1) {
            activeAccelPrefetchByHost.delete(targetHost);
          } else {
            activeAccelPrefetchByHost.set(targetHost, prevAccel - 1);
          }
        }
        inFlightVodPrefetchControllers.delete(targetUrl);
      }

      if (
        isConcurrentVod ||
        exceededSizeCap ||
        options?.signal?.aborted ||
        prefetchCtrl.signal.aborted ||
        /fastream\./i.test(targetUrl)
      ) {
        return;
      }

      const curlRes = await curlGetBufferWithStatus(targetUrl, headers, 4).catch(() => ({
        buf: Buffer.alloc(0),
        status: 502,
      }));
      if (
        !options?.signal?.aborted &&
        curlRes.buf.byteLength > 0 &&
        curlRes.buf.byteLength <= MAX_PREFETCH_SEGMENT_BYTES &&
        curlRes.status === 200 &&
        !Object.keys(headers).some(k => k.toLowerCase() === 'range')
      ) {
        storeWarmSegmentEntry(
          targetUrl,
          {
            status: curlRes.status,
            contentType: 'video/mp2t',
            buffer: curlRes.buf,
          },
          entryTtlMs
        );
      }
    } catch {
      // Non-fatal background warm-up
    } finally {
      if (isConcurrentVod) {
        activeVodLookaheadCount = Math.max(0, activeVodLookaheadCount - 1);
        if (targetHost) {
          const prevHostCount = activeLookaheadByHost.get(targetHost) ?? 0;
          if (prevHostCount <= 1) {
            activeLookaheadByHost.delete(targetHost);
          } else {
            activeLookaheadByHost.set(targetHost, prevHostCount - 1);
          }
        }
      }
      releaseSlot?.();
      inFlightSegmentPrefetch.delete(targetUrl);
    }
  })();

  inFlightSegmentPrefetch.set(targetUrl, task);
  return task;
}

const MAX_WARM_MANIFEST_BYTES=64*1024;
const MAX_CONCURRENT_VOD_PREWARM=3;

// A header deadline alone cannot bound the response body. Cancel oversized
// or stalled speculative downloads before they compete with playback.
async function readWarmManifest(response:Response):Promise<string>{
  const reader=response.body?.getReader();
  if(!reader)return '';
  const chunks:Buffer[]=[];
  let bytes=0;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=new Promise<never>((_,reject)=>{
    timer=setTimeout(()=>reject(new Error('Warm manifest deadline')),3000);
    timer.unref?.();
  });
  try{
    if(Number(response.headers.get('content-length')||0)>MAX_WARM_MANIFEST_BYTES)return '';
    while(true){
      const {done,value}=await Promise.race([reader.read(),deadline]);
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>MAX_WARM_MANIFEST_BYTES)return '';
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks,bytes).toString('utf8');
  }catch{return '';}
  finally{
    if(timer)clearTimeout(timer);
    void reader.cancel().catch(()=>{});
  }
}

function pickBestVodVariantFromMaster(masterText: string, masterBaseUrl: string): string | null {
  const lines = masterText.split(/\r?\n/);
  let bestUrl: string | null = null;
  let bestBandwidth = -1;
  let pendingBandwidth = -1;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const bwMatch = line.match(/BANDWIDTH=(\d+)/i);
      pendingBandwidth = bwMatch ? Number(bwMatch[1]) : 0;
      continue;
    }
    if (line.startsWith('#')) continue;
    if (pendingBandwidth >= 0) {
      try {
        const absUrl = new URL(line, masterBaseUrl).toString();
        if (pendingBandwidth > bestBandwidth || !bestUrl) {
          bestBandwidth = pendingBandwidth;
          bestUrl = absUrl;
        }
      } catch {
        // ignore malformed relative URI
      }
      pendingBandwidth = -1;
    }
  }
  return bestUrl;
}

function extractFirstMediaSegments(mediaText: string, mediaBaseUrl: string, limit = 2): string[] {
  const segs: string[] = [];
  const lines = mediaText.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    try {
      const absUrl = new URL(line, mediaBaseUrl).toString();
      if (/^https?:\/\//i.test(absUrl)) {
        segs.push(absUrl);
        if (segs.length >= limit) break;
      }
    } catch {
      // ignore malformed segment URI
    }
  }
  return segs;
}

/**
 * Non-blocking VOD HLS pipeline pre-warmer: caches master -> best variant -> first 2 segments
 * in RAM so the browser's hls.js hits warm cache in <30ms right after /api/extract/stream returns.
 */
export function prewarmVodHlsPipeline(
  masterTargetUrl: string,
  masterText: string,
  masterBaseUrl: string,
  referer: string
): Promise<void> {
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) return Promise.resolve();
  if (!masterTargetUrl || !masterText || !masterText.includes('#EXTM3U')) return Promise.resolve();

  const flightKey=manifestCacheKey(masterTargetUrl,referer,'');
  const existing = inFlightVodPipelinePrewarm.get(flightKey);
  if (existing) return existing;
  if(inFlightVodPipelinePrewarm.size>=MAX_CONCURRENT_VOD_PREWARM || !manifestCacheTtlMs(masterTargetUrl,masterBaseUrl||masterTargetUrl,masterText))return Promise.resolve();

  setWarmRawManifest(
    masterTargetUrl,
    { text: masterText, baseUrl: masterBaseUrl || masterTargetUrl, referer },
    { isVod: true }
  );

  const task = (async () => {
    try {
      let mediaText = masterText;
      let mediaBaseUrl = masterBaseUrl || masterTargetUrl;

      if (masterText.includes('#EXT-X-STREAM-INF')) {
        const variantUrl = pickBestVodVariantFromMaster(masterText, mediaBaseUrl);
        if (!variantUrl) return;
        const cachedVariant = warmVodRawManifestCache.get(manifestCacheKey(variantUrl,referer,''));
        if (cachedVariant) {
          mediaText = cachedVariant.text;
          mediaBaseUrl = cachedVariant.baseUrl || variantUrl;
        } else {
          await assertSafeProxyUrl(variantUrl);
          const profile = resolveDomainHeaderProfile(
            variantUrl,
            referer ? { Referer: referer } : undefined
          );
          const headers = enforceRangePolicy(variantUrl, stripProxyAndInternalHeaders(profile.headers), {
            isManifest: true,
          });
          const variantRes = await streamingFetch(variantUrl, {
            headers,
            timeoutMs: 4_500,
            stageHint: 'manifest_http',
          }).catch(() => null);
          if (!variantRes || !variantRes.ok) {
            void variantRes?.body?.cancel().catch(() => {});
            return;
          }
          const txt = await readWarmManifest(variantRes);
          if (!txt.includes('#EXTM3U')) return;
          mediaText = txt;
          mediaBaseUrl = variantRes.url || variantUrl;
          setWarmRawManifest(
            variantUrl,
            { text: mediaText, baseUrl: mediaBaseUrl, referer },
            { isVod: true }
          );
        }
      }

      if(!manifestCacheTtlMs(mediaBaseUrl,mediaBaseUrl,mediaText))return;
      const isLiveRolling =
        !mediaText.includes('#EXT-X-ENDLIST') && /#EXT-X-MEDIA-SEQUENCE:/i.test(mediaText);
      const allSegments = extractFirstMediaSegments(mediaText, mediaBaseUrl, isLiveRolling ? 64 : 1);
      const targetSegments = isLiveRolling ? allSegments.slice(-2) : allSegments.slice(0, 1);
      if (targetSegments.length === 0) return;

      // Warm only segment #0 for VOD (single connection, zero SYN burst against strict edge firewalls)
      await Promise.allSettled(
        targetSegments.map((segUrl) =>
          prefetchSegmentToWarmCache(segUrl, referer, {
            ttlMs: isLiveRolling ? WARM_SEGMENT_CACHE_TTL_MS : VOD_WARM_SEGMENT_CACHE_TTL_MS,
            timeoutMs: 6_000,
          })
        )
      );
    } catch {
      // Non-fatal background VOD prewarm
    } finally {
      inFlightVodPipelinePrewarm.delete(flightKey);
    }
  })();

  inFlightVodPipelinePrewarm.set(flightKey, task);
  return task;
}

export function prewarmVodHlsProxyUrl(proxyUrl: string): Promise<void> {
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) return Promise.resolve();
  if (!proxyUrl || !/^\/api\/hls-proxy\//i.test(proxyUrl)) return Promise.resolve();
  try {
    const parsed = new URL(proxyUrl, 'http://localhost');
    const targetUrl = String(parsed.searchParams.get('url') || '').trim();
    const referer = String(parsed.searchParams.get('referer') || '').trim();
    if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) return Promise.resolve();

    const cachedMaster = warmVodRawManifestCache.get(manifestCacheKey(targetUrl,referer,''));
    if (cachedMaster) {
      return prewarmVodHlsPipeline(targetUrl, cachedMaster.text, cachedMaster.baseUrl, referer || cachedMaster.referer);
    }
    const flightKey=manifestCacheKey(targetUrl,referer,'');
    if (inFlightVodPipelinePrewarm.has(flightKey)) {
      return inFlightVodPipelinePrewarm.get(flightKey)!;
    }

    if(inFlightVodPipelinePrewarm.size>=MAX_CONCURRENT_VOD_PREWARM)return Promise.resolve();
    try{const u=new URL(targetUrl);if(u.protocol!=='https:'||u.search||u.username||u.password||u.hash)return Promise.resolve();}catch{return Promise.resolve();}
    const task = Promise.resolve().then(async () => {
      try {
        await assertSafeProxyUrl(targetUrl);
        const profile = resolveDomainHeaderProfile(
          targetUrl,
          referer ? { Referer: referer } : undefined
        );
        const headers = enforceRangePolicy(targetUrl, stripProxyAndInternalHeaders(profile.headers), {
          isManifest: true,
        });
        const res = await streamingFetch(targetUrl, {
          headers,
          timeoutMs: 4_500,
          stageHint: 'manifest_http',
        }).catch(() => null);
        if (!res || !res.ok) {
          void res?.body?.cancel().catch(() => {});
          return;
        }
        const text = await readWarmManifest(res);
        if (!text.includes('#EXTM3U')) return;
        inFlightVodPipelinePrewarm.delete(flightKey);
        await prewarmVodHlsPipeline(targetUrl, text, res.url || targetUrl, referer);
      } catch {
        // non-fatal
      } finally {
        if (inFlightVodPipelinePrewarm.get(flightKey) === task) {
          inFlightVodPipelinePrewarm.delete(flightKey);
        }
      }
    });

    inFlightVodPipelinePrewarm.set(flightKey, task);
    return task;
  } catch {
    return Promise.resolve();
  }
}
