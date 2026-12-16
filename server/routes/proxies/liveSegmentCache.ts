import { LruTtlCache } from '../../utils/lruCache.ts';
import { isCompleteTsSegment } from './tsCacheIntegrity.ts';

export interface CachedLiveManifestEntry {
  text: string;
  baseUrl: string;
  ts: number;
}

export interface CachedLiveSegmentEntry {
  buf: Buffer;
  contentType: string;
  ts: number;
}

export interface LiveSegmentCacheStats {
  entries: number;
  totalBytes: number;
  maxBytes: number;
  maxEntries: number;
  maxSegmentBytes: number;
  ttlMs: number;
  hits: number;
  misses: number;
  coalesced: number;
  hitRate: number;
}

interface InternalLiveSegmentRecord {
  entry: CachedLiveSegmentEntry;
  bytes: number;
  expiresAt: number;
}

export const MAX_LIVE_TS_SEGMENT_BYTES = 3 * 1024 * 1024;
export const MAX_LIVE_TS_CACHE_TOTAL_BYTES = 48 * 1024 * 1024;
export const MAX_LIVE_TS_CACHE_ENTRIES = 32;
export const LIVE_TS_CACHE_TTL_MS = 20_000;

const liveManifestCache = new LruTtlCache<string, CachedLiveManifestEntry>(400, 10_000);
const inFlightManifestMap = new Map<string, Promise<CachedLiveManifestEntry | null>>();
const inFlightSegmentMap = new Map<string, Promise<CachedLiveSegmentEntry | null>>();

const liveTsEntries = new Map<string, InternalLiveSegmentRecord>();
let liveTsTotalBytes = 0;
let liveTsHits = 0;
let liveTsMisses = 0;
let liveTsCoalesced = 0;

function deleteLiveTsEntry(key: string): boolean {
  const existing = liveTsEntries.get(key);
  if (!existing) return false;
  liveTsEntries.delete(key);
  liveTsTotalBytes = Math.max(0, liveTsTotalBytes - existing.bytes);
  return true;
}

function pruneExpiredLiveTsEntries(now: number): void {
  for (const [key, record] of liveTsEntries.entries()) {
    if (now >= record.expiresAt) {
      liveTsEntries.delete(key);
      liveTsTotalBytes = Math.max(0, liveTsTotalBytes - record.bytes);
    }
  }
}

function evictLiveTsForIncoming(incomingBytes: number): void {
  while (
    liveTsEntries.size > 0 &&
    (liveTsEntries.size >= MAX_LIVE_TS_CACHE_ENTRIES ||
      liveTsTotalBytes + incomingBytes > MAX_LIVE_TS_CACHE_TOTAL_BYTES)
  ) {
    const oldestKey = liveTsEntries.keys().next().value;
    if (oldestKey === undefined) break;
    deleteLiveTsEntry(oldestKey);
  }
}

export function getCachedLiveManifest(url: string): CachedLiveManifestEntry | null {
  return liveManifestCache.get(url) ?? null;
}

export function setCachedLiveManifest(
  url: string,
  entry: { text: string; baseUrl: string; ts?: number }
): void {
  liveManifestCache.set(url, {
    text: entry.text,
    baseUrl: entry.baseUrl,
    ts: entry.ts ?? Date.now(),
  });
}

export async function coalesceLiveManifestFetch<
  T extends { text: string; baseUrl: string; ts?: number },
>(url: string, fetcher: () => Promise<T | null>): Promise<CachedLiveManifestEntry | null> {
  const existing = inFlightManifestMap.get(url);
  if (existing) return existing;

  const flight = (async () => {
    try {
      const res = await fetcher();
      if (!res || !res.text) return null;
      const stored: CachedLiveManifestEntry = {
        text: res.text,
        baseUrl: res.baseUrl,
        ts: res.ts ?? Date.now(),
      };
      liveManifestCache.set(url, stored);
      return stored;
    } finally {
      inFlightManifestMap.delete(url);
    }
  })();

  inFlightManifestMap.set(url, flight);
  return flight;
}

export function getCachedLiveTsSegment(url: string): CachedLiveSegmentEntry | null {
  if (!url) return null;
  const record = liveTsEntries.get(url);
  if (!record) {
    liveTsMisses += 1;
    return null;
  }
  const now = Date.now();
  if (now >= record.expiresAt) {
    deleteLiveTsEntry(url);
    liveTsMisses += 1;
    return null;
  }
  liveTsHits += 1;
  liveTsEntries.delete(url);
  liveTsEntries.set(url, record);
  return record.entry;
}

export async function coalesceLiveTsSegmentFetch(
  url: string,
  fetcher: () => Promise<{ buf: Buffer; contentType?: string } | null>
): Promise<CachedLiveSegmentEntry | null> {
  const cached = getCachedLiveTsSegment(url);
  if (cached) return cached;

  const existing = inFlightSegmentMap.get(url);
  if (existing) {
    liveTsCoalesced += 1;
    return existing;
  }

  const flight = (async () => {
    try {
      const res = await fetcher();
      if (!res || !res.buf || !isCompleteTsSegment(res.buf) || res.buf.byteLength > MAX_LIVE_TS_SEGMENT_BYTES) return null;
      const contentType = res.contentType || 'video/mp2t';
      setCachedLiveTsSegment(url, res.buf, contentType);
      return { buf: res.buf, contentType, ts: Date.now() };
    } finally {
      inFlightSegmentMap.delete(url);
    }
  })();

  inFlightSegmentMap.set(url, flight);
  return flight;
}

export function setCachedLiveTsSegment(
  url: string,
  buf: Buffer,
  contentType = 'video/mp2t'
): void {
  if (!url || !buf) return;
  const bytes = buf.byteLength;
  if (bytes > MAX_LIVE_TS_SEGMENT_BYTES || !isCompleteTsSegment(buf)) return;

  const now = Date.now();
  pruneExpiredLiveTsEntries(now);
  deleteLiveTsEntry(url);
  evictLiveTsForIncoming(bytes);

  if (liveTsTotalBytes + bytes > MAX_LIVE_TS_CACHE_TOTAL_BYTES) {
    return;
  }

  liveTsEntries.set(url, {
    entry: {
      buf,
      contentType,
      ts: now,
    },
    bytes,
    expiresAt: now + LIVE_TS_CACHE_TTL_MS,
  });
  liveTsTotalBytes += bytes;
}

export function clearLiveTsSegmentCache(): void {
  liveTsEntries.clear();
  liveTsTotalBytes = 0;
  liveTsHits = 0;
  liveTsMisses = 0;
  liveTsCoalesced = 0;
}

export function getLiveSegmentCacheStats(): LiveSegmentCacheStats {
  pruneExpiredLiveTsEntries(Date.now());
  const totalLookups = liveTsHits + liveTsMisses;
  return {
    entries: liveTsEntries.size,
    totalBytes: liveTsTotalBytes,
    maxBytes: MAX_LIVE_TS_CACHE_TOTAL_BYTES,
    maxEntries: MAX_LIVE_TS_CACHE_ENTRIES,
    maxSegmentBytes: MAX_LIVE_TS_SEGMENT_BYTES,
    ttlMs: LIVE_TS_CACHE_TTL_MS,
    hits: liveTsHits,
    misses: liveTsMisses,
    coalesced: liveTsCoalesced,
    hitRate: totalLookups > 0 ? Number((liveTsHits / totalLookups).toFixed(3)) : 0,
  };
}

export function deriveNextPredictedSegmentUrl(segmentUrl: string): string | null {
  try {
    const parsed = new URL(segmentUrl);
    const match = parsed.pathname.match(/^(.*?)(\d+)(\.[a-z0-9]{1,5})$/i);
    if (!match) return null;
    const [, prefix, digits, ext] = match;
    const nextNum = Number(digits) + 1;
    const padded =
      digits.startsWith('0') && String(nextNum).length < digits.length
        ? String(nextNum).padStart(digits.length, '0')
        : String(nextNum);
    parsed.pathname = `${prefix}${padded}${ext}`;
    return parsed.href;
  } catch {
    return null;
  }
}
