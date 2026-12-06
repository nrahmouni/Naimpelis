/**
 * @module server/routes/proxies/liveManifestWarmCache
 * @description Short-lived in-memory warm cache shared between stream-extract probing,
 * HLS proxy manifest rewriting, and TS segment proxying so live channels start without
 * duplicate upstream manifest/segment roundtrips.
 */
import { LruTtlCache } from '../../utils/lruCache.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import { getPreferredUpstreamUa, curlGetBufferWithStatus } from '../../extractors/httpHelpers.ts';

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

const MAX_PREFETCH_SEGMENT_BYTES = 4 * 1024 * 1024;
const warmRawManifestCache = new LruTtlCache<string, WarmManifestEntry>(80, 4_500);
const warmSegmentBufferCache = new LruTtlCache<string, WarmSegmentEntry>(32, 6_000);
const inFlightSegmentPrefetch = new Map<string, Promise<void>>();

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
  const hit = warmSegmentBufferCache.get(targetUrl) || null;
  if (hit) {
    warmSegmentBufferCache.delete(targetUrl);
  }
  return hit;
}

export async function prefetchSegmentToWarmCache(targetUrl: string, referer: string): Promise<void> {
  if (!targetUrl || warmSegmentBufferCache.get(targetUrl)) return;
  const existing = inFlightSegmentPrefetch.get(targetUrl);
  if (existing) return existing;

  const task = (async () => {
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

      const res = await streamingFetch(targetUrl, {
        headers,
        timeoutMs: 3_500,
      }).catch(() => null);

      if (res && res.ok) {
        const cl = Number(res.headers.get('content-length') || 0);
        if (cl > MAX_PREFETCH_SEGMENT_BYTES) {
          void res.body?.cancel().catch(() => {});
          return;
        }
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 0 && buf.length <= MAX_PREFETCH_SEGMENT_BYTES) {
          warmSegmentBufferCache.set(targetUrl, {
            status: res.status,
            contentType: res.headers.get('content-type') || 'video/mp2t',
            buffer: buf,
          });
          return;
        }
      }

      const curlRes = await curlGetBufferWithStatus(targetUrl, headers, 4).catch(() => ({
        buf: Buffer.alloc(0),
        status: 502,
      }));
      if (
        curlRes.buf.length > 0 &&
        curlRes.buf.length <= MAX_PREFETCH_SEGMENT_BYTES &&
        curlRes.status >= 200 &&
        curlRes.status < 400
      ) {
        warmSegmentBufferCache.set(targetUrl, {
          status: curlRes.status,
          contentType: 'video/mp2t',
          buffer: curlRes.buf,
        });
      }
    } catch {
      // Non-fatal background warm-up
    } finally {
      inFlightSegmentPrefetch.delete(targetUrl);
    }
  })();

  inFlightSegmentPrefetch.set(targetUrl, task);
  return task;
}
