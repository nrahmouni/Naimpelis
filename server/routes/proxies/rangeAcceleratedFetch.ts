/**
 * @module server/routes/proxies/rangeAcceleratedFetch
 * @description IDM-style multi-range parallel segment accelerator with hedged tail retries.
 *
 * When a VOD CDN throttles individual TCP connections (e.g. 130-280 KB/s per socket on
 * congested edge workers) while supporting HTTP 206 Partial Content, splitting a single
 * 1-6 MB HLS segment into parallel byte ranges with a 2s hedged retry for slow workers
 * boosts single-segment throughput by 4x-6x (e.g. 25s -> 3.5-4.8s for a 3.3 MB 1080p TS).
 */
import http from 'http';
import https from 'https';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { stripProxyAndInternalHeaders } from './domainHeaderProfiles.ts';

export interface RangeAcceleratedResult {
  status: number;
  contentType: string;
  buffer: Buffer;
  partsUsed: number;
  elapsedMs: number;
}

export interface RangeAcceleratedOptions {
  maxBytes?: number;
  firstChunkBytes?: number;
  additionalParts?: number;
  hedgeDelayMs?: number;
  chunkTimeoutMs?: number;
  signal?: AbortSignal;
}

const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;
const DEFAULT_FIRST_CHUNK_BYTES = 512 * 1024;
const DEFAULT_ADDITIONAL_PARTS = 5;
const DEFAULT_HEDGE_DELAY_MS = 2_000;
const DEFAULT_CHUNK_TIMEOUT_MS = 14_000;

const rangeUnsupportedHosts = new LruTtlCache<string, true>(200, 30 * 60 * 1000);

function getHostKey(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function isHostMarkedRangeUnsupported(rawUrl: string): boolean {
  const host = getHostKey(rawUrl);
  return Boolean(host && rangeUnsupportedHosts.get(host));
}

export function clearRangeUnsupportedHostsForTest(): void {
  rangeUnsupportedHosts.clear();
}

interface RawRangeResponse {
  statusCode: number;
  contentType: string;
  contentRange: string;
  contentLength: number;
  buffer: Buffer;
}

function fetchSingleByteRange(
  targetUrl: URL,
  headers: Record<string, string>,
  start: number,
  end: number,
  timeoutMs: number,
  maxBytes: number,
  signal?: AbortSignal
): Promise<RawRangeResponse> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const isHttps = targetUrl.protocol === 'https:';
    const mod = isHttps ? https : http;
    let settled = false;
    let req: http.ClientRequest | null = null;
    let activeRes: http.IncomingMessage | null = null;
    let wallTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (wallTimer) {
        clearTimeout(wallTimer);
        wallTimer = null;
      }
      signal?.removeEventListener('abort', onAbort);
    };

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (activeRes && !activeRes.destroyed) activeRes.destroy();
      if (req && !req.destroyed) req.destroy();
      reject(err);
    };

    const onAbort = () => fail(new DOMException('Aborted', 'AbortError'));
    signal?.addEventListener('abort', onAbort, { once: true });

    wallTimer = setTimeout(() => {
      fail(new DOMException(`Range chunk timeout after ${timeoutMs}ms`, 'TimeoutError'));
    }, timeoutMs);
    wallTimer.unref?.();

    const cleanHeaders: Record<string, string> = {
      ...stripProxyAndInternalHeaders(headers),
      Range: `bytes=${start}-${end}`,
      'Accept-Encoding': 'identity',
    };

    req = mod.request(
      targetUrl,
      {
        method: 'GET',
        headers: cleanHeaders,
        agent: false,
        family: 4,
        ...(isHttps ? { rejectUnauthorized: false } : {}),
      },
      (res) => {
        activeRes = res;
        const statusCode = res.statusCode || 502;
        const contentType = String(res.headers['content-type'] || 'video/mp2t');
        const contentRange = String(res.headers['content-range'] || '');
        const contentLength = Number(res.headers['content-length'] || 0);

        if (statusCode !== 206 && statusCode !== 200) {
          res.resume();
          fail(new Error(`Range HTTP ${statusCode}`));
          return;
        }
        if (contentLength > maxBytes) {
          res.resume();
          fail(new Error(`Range body exceeds maxBytes (${contentLength} > ${maxBytes})`));
          return;
        }

        const chunks: Buffer[] = [];
        let received = 0;
        res.on('data', (chunk: Buffer) => {
          const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          received += b.byteLength;
          if (received > maxBytes) {
            fail(new Error('Range stream exceeded maxBytes'));
            return;
          }
          chunks.push(b);
        });
        res.once('end', () => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve({
            statusCode,
            contentType,
            contentRange,
            contentLength,
            buffer: Buffer.concat(chunks, received),
          });
        });
        res.once('error', fail);
      }
    );

    req.once('error', fail);
    req.end();
  });
}

function fetchHedgedChunk(
  targetUrl: URL,
  headers: Record<string, string>,
  start: number,
  end: number,
  expectedLen: number,
  options: {
    hedgeDelayMs: number;
    chunkTimeoutMs: number;
    maxBytes: number;
    signal?: AbortSignal;
  }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    let settled = false;
    let attemptsFailed = 0;
    let totalAttempts = 1;
    let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
    const attemptControllers: AbortController[] = [];

    const abortAllAttempts = () => {
      for (const ctrl of attemptControllers) {
        if (!ctrl.signal.aborted) ctrl.abort();
      }
    };

    const cleanup = () => {
      if (hedgeTimer) {
        clearTimeout(hedgeTimer);
        hedgeTimer = null;
      }
      options.signal?.removeEventListener('abort', onParentAbort);
    };

    const onParentAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      abortAllAttempts();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    options.signal?.addEventListener('abort', onParentAbort, { once: true });

    const launchAttempt = () => {
      const ctrl = new AbortController();
      attemptControllers.push(ctrl);
      fetchSingleByteRange(
        targetUrl,
        headers,
        start,
        end,
        options.chunkTimeoutMs,
        options.maxBytes,
        ctrl.signal
      )
        .then((res) => {
          if (settled) return;
          if (res.statusCode !== 206 || res.buffer.byteLength !== expectedLen) {
            throw new Error(
              `Incomplete chunk: status=${res.statusCode} got=${res.buffer.byteLength} expected=${expectedLen}`
            );
          }
          settled = true;
          cleanup();
          abortAllAttempts();
          resolve(res.buffer);
        })
        .catch((err) => {
          if (settled) return;
          attemptsFailed += 1;
          if (attemptsFailed >= totalAttempts) {
            settled = true;
            cleanup();
            abortAllAttempts();
            reject(err);
          }
        });
    };

    launchAttempt();

    if (options.hedgeDelayMs > 0) {
      hedgeTimer = setTimeout(() => {
        hedgeTimer = null;
        if (settled || options.signal?.aborted) return;
        totalAttempts += 1;
        launchAttempt();
      }, options.hedgeDelayMs);
      hedgeTimer.unref?.();
    }
  });
}

/**
 * Downloads a complete segment using parallel HTTP 206 byte ranges + hedged tail retries.
 * Returns `null` if the host does not support Range requests, the segment is too large,
 * or any range fails — allowing the caller to fall back seamlessly to standard streamingFetch.
 */
export async function fetchRangeAcceleratedBuffer(
  rawUrl: string,
  headers: Record<string, string>,
  options: RangeAcceleratedOptions = {}
): Promise<RangeAcceleratedResult | null> {
  const host = getHostKey(rawUrl);
  if (!host || rangeUnsupportedHosts.get(host) || options.signal?.aborted) {
    return null;
  }

  let targetUrl: URL;
  try {
    targetUrl = new URL(rawUrl);
    if (targetUrl.protocol !== 'http:' && targetUrl.protocol !== 'https:') return null;
  } catch {
    return null;
  }

  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const firstChunkBytes = Math.max(64 * 1024, options.firstChunkBytes ?? DEFAULT_FIRST_CHUNK_BYTES);
  const additionalParts = Math.max(1, Math.min(8, options.additionalParts ?? DEFAULT_ADDITIONAL_PARTS));
  const hedgeDelayMs = options.hedgeDelayMs ?? DEFAULT_HEDGE_DELAY_MS;
  const chunkTimeoutMs = options.chunkTimeoutMs ?? DEFAULT_CHUNK_TIMEOUT_MS;
  const startedAt = Date.now();

  try {
    // Request chunk 0 immediately: fetches the first 512 KB AND reveals total size via Content-Range
    const firstEnd = firstChunkBytes - 1;
    const firstRes = await fetchSingleByteRange(
      targetUrl,
      headers,
      0,
      firstEnd,
      Math.min(10_000, chunkTimeoutMs),
      maxBytes,
      options.signal
    );

    if (options.signal?.aborted) return null;

    // Host ignored Range and sent full 200 response
    if (firstRes.statusCode === 200) {
      rangeUnsupportedHosts.set(host, true);
      if (
        firstRes.buffer.byteLength > 0 &&
        firstRes.buffer.byteLength <= maxBytes &&
        (firstRes.contentLength === 0 || firstRes.buffer.byteLength === firstRes.contentLength)
      ) {
        return {
          status: 200,
          contentType: firstRes.contentType,
          buffer: firstRes.buffer,
          partsUsed: 1,
          elapsedMs: Math.max(1, Date.now() - startedAt),
        };
      }
      return null;
    }

    const crMatch = firstRes.contentRange.match(/^bytes\s+(\d+)-(\d+)\/(\d+)$/i);
    if (!crMatch) {
      rangeUnsupportedHosts.set(host, true);
      return null;
    }

    const gotStart = parseInt(crMatch[1], 10);
    const gotEnd = parseInt(crMatch[2], 10);
    const totalBytes = parseInt(crMatch[3], 10);

    if (gotStart !== 0 || !Number.isFinite(totalBytes) || totalBytes <= 0 || totalBytes > maxBytes) {
      return null;
    }
    if (firstRes.buffer.byteLength !== gotEnd - gotStart + 1) {
      return null;
    }

    // Small segment already completed in chunk 0!
    if (gotEnd + 1 >= totalBytes) {
      return {
        status: 200,
        contentType: firstRes.contentType,
        buffer: firstRes.buffer,
        partsUsed: 1,
        elapsedMs: Math.max(1, Date.now() - startedAt),
      };
    }

    const remainingStart = gotEnd + 1;
    const remainingBytes = totalBytes - remainingStart;
    const effectiveParts = Math.max(
      1,
      Math.min(additionalParts, Math.ceil(remainingBytes / (256 * 1024)))
    );
    const partSize = Math.ceil(remainingBytes / effectiveParts);

    const ranges: Array<{ start: number; end: number; len: number }> = [];
    for (let i = 0; i < effectiveParts; i++) {
      const s = remainingStart + i * partSize;
      const e = Math.min(totalBytes - 1, s + partSize - 1);
      if (s <= e) {
        ranges.push({ start: s, end: e, len: e - s + 1 });
      }
    }

    const restBuffers = await Promise.all(
      ranges.map((r) =>
        fetchHedgedChunk(targetUrl, headers, r.start, r.end, r.len, {
          hedgeDelayMs,
          chunkTimeoutMs,
          maxBytes,
          signal: options.signal,
        })
      )
    );

    if (options.signal?.aborted) return null;

    const fullBuffer = Buffer.concat([firstRes.buffer, ...restBuffers], totalBytes);
    if (fullBuffer.byteLength !== totalBytes) {
      return null;
    }

    return {
      status: 200,
      contentType: firstRes.contentType,
      buffer: fullBuffer,
      partsUsed: 1 + ranges.length,
      elapsedMs: Math.max(1, Date.now() - startedAt),
    };
  } catch {
    return null;
  }
}
