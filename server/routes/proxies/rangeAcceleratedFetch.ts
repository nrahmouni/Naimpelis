/**
 * @module server/routes/proxies/rangeAcceleratedFetch
 * @description IDM-style multi-range parallel segment accelerator with hedged tail retries
 * and progressive ordered streaming.
 *
 * When a VOD CDN throttles individual TCP connections (e.g. 130-280 KB/s per socket on
 * congested edge workers) while supporting HTTP 206 Partial Content, splitting a single
 * 1-6 MB HLS segment into parallel byte ranges with a hedged retry on a fresh socket
 * boosts single-segment throughput by 4x-5x AND streams chunk 0 immediately to the client
 * so seek TTFF drops from 10-14s to ~1s.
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
  chunk0Bytes?: number;
  chunk0ElapsedMs?: number;
}

export interface RangeAcceleratedOptions {
  maxBytes?: number;
  firstChunkBytes?: number;
  additionalParts?: number;
  hedgeDelayMs?: number;
  chunkTimeoutMs?: number;
  headerTimeoutMs?: number;
  signal?: AbortSignal;
}

export interface StreamRangeHeadersInfo {
  status: number;
  contentType: string;
  totalBytes: number;
  firstChunk: Buffer;
  chunk0ElapsedMs: number;
  isComplete: boolean;
}

export interface StreamRangeAcceleratedOutcome {
  started: boolean;
  completed: boolean;
  contentType: string;
  fullBuffer: Buffer | null;
  partsUsed: number;
  elapsedMs: number;
  chunk0Bytes: number;
  chunk0ElapsedMs: number;
}

const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;
const DEFAULT_FIRST_CHUNK_BYTES = 192 * 1024;
const DEFAULT_ADDITIONAL_PARTS = 4;
const DEFAULT_HEDGE_DELAY_MS = 2_000;
const DEFAULT_CHUNK_TIMEOUT_MS = 12_000;
const DEFAULT_HEADER_TIMEOUT_MS = 5_500;

const rangeUnsupportedHosts = new LruTtlCache<string, true>(200, 30 * 60 * 1000);
const rangeVerifiedHosts = new LruTtlCache<string, true>(200, 30 * 60 * 1000);

class RangeUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RangeUnsupportedError';
  }
}

// Keep-alive pooled agents eliminate cold TCP+TLS handshakes across sequential segments
// and parallel chunks, while hedged retries opt into `forceFreshSocket: true` to land on
// a different edge worker when a socket stalls.
const rangeHttpAgent = new http.Agent({
  keepAlive: true,
  keepAliveMsecs: 15_000,
  maxSockets: 24,
  maxFreeSockets: 12,
});

const rangeHttpsAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 15_000,
  maxSockets: 24,
  maxFreeSockets: 12,
  rejectUnauthorized: false,
});

function getHostKey(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return '';
  }
}

const KNOWN_RANGE_UNSAFE_HOST_RE = /(?:^|\.)97bf1\.com$|(?:^|\.)vidaraa?\.[a-z]+$/i;

export function isHostMarkedRangeUnsupported(rawUrl: string): boolean {
  const host = getHostKey(rawUrl);
  if (!host) return false;
  if (KNOWN_RANGE_UNSAFE_HOST_RE.test(host)) return true;
  return Boolean(rangeUnsupportedHosts.get(host));
}

export function clearRangeUnsupportedHostsForTest(): void {
  rangeUnsupportedHosts.clear();
  rangeVerifiedHosts.clear();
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
  headerTimeoutMs: number,
  maxBytes: number,
  forceFreshSocket: boolean,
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
    let hdrTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (wallTimer) {
        clearTimeout(wallTimer);
        wallTimer = null;
      }
      if (hdrTimer) {
        clearTimeout(hdrTimer);
        hdrTimer = null;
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

    const effectiveHdrTimeout = Math.max(800, Math.min(timeoutMs, headerTimeoutMs));
    hdrTimer = setTimeout(() => {
      fail(new DOMException(`Range header timeout after ${effectiveHdrTimeout}ms`, 'TimeoutError'));
    }, effectiveHdrTimeout);
    hdrTimer.unref?.();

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
        agent: forceFreshSocket ? false : isHttps ? rangeHttpsAgent : rangeHttpAgent,
        family: 4,
        ...(isHttps ? { rejectUnauthorized: false } : {}),
      },
      (res) => {
        if (hdrTimer) {
          clearTimeout(hdrTimer);
          hdrTimer = null;
        }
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
        res.once('close', () => {
          if (!settled && res.complete === false) {
            fail(new Error('Range response closed prematurely'));
          }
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
    headerTimeoutMs: number;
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

    const hostKey = targetUrl.hostname.toLowerCase();
    const launchAttempt = (forceFreshSocket: boolean) => {
      const ctrl = new AbortController();
      attemptControllers.push(ctrl);
      fetchSingleByteRange(
        targetUrl,
        headers,
        start,
        end,
        options.chunkTimeoutMs,
        options.headerTimeoutMs,
        options.maxBytes,
        forceFreshSocket,
        ctrl.signal
      )
        .then((res) => {
          if (settled) return;
          if (res.statusCode !== 206) {
            if (hostKey) rangeUnsupportedHosts.set(hostKey, true);
            throw new RangeUnsupportedError(`Expected HTTP 206, got ${res.statusCode}`);
          }
          const cr = res.contentRange.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
          const gotStart = cr ? parseInt(cr[1], 10) : -1;
          const gotEnd = cr ? parseInt(cr[2], 10) : -1;
          if (!cr || gotStart !== start || gotEnd !== end) {
            // Broken CDN cache ignoring Range header (e.g. serving cached bytes 0-196607 for later ranges)
            if (hostKey) rangeUnsupportedHosts.set(hostKey, true);
            throw new RangeUnsupportedError(
              `Mismatched Content-Range: got "${res.contentRange}" expected bytes ${start}-${end}`
            );
          }
          if (res.buffer.byteLength !== expectedLen) {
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
          if (err instanceof RangeUnsupportedError) {
            settled = true;
            cleanup();
            abortAllAttempts();
            reject(err);
            return;
          }
          attemptsFailed += 1;
          if (attemptsFailed >= totalAttempts) {
            settled = true;
            cleanup();
            abortAllAttempts();
            reject(err);
          }
        });
    };

    // Primary attempt reuses pooled keep-alive connection; hedged retry forces a fresh socket
    // to escape a congested/throttled edge worker.
    launchAttempt(false);

    if (options.hedgeDelayMs > 0) {
      hedgeTimer = setTimeout(() => {
        hedgeTimer = null;
        if (settled || options.signal?.aborted) return;
        totalAttempts += 1;
        launchAttempt(true);
      }, options.hedgeDelayMs);
      hedgeTimer.unref?.();
    }
  });
}

function buildRemainingRanges(
  remainingStart: number,
  totalBytes: number,
  additionalParts: number
): Array<{ start: number; end: number; len: number }> {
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
  return ranges;
}

/**
 * Progressive ordered multi-range streamer:
 * 1. Fetches chunk 0 (192 KB) to obtain total length and immediately deliver the initial keyframes.
 * 2. Calls `onHeaders` immediately with chunk 0 so the HTTP proxy can begin streaming bytes to the
 *    browser in <1s (enabling instant decode with `hls.js` progressive FetchLoader).
 * 3. Downloads remaining byte ranges in parallel with hedged fresh-socket retries and invokes
 *    `onPart` strictly in ascending byte order as each consecutive part finishes.
 * 4. Returns `null` if aborted or if chunk 0 fails BEFORE `onHeaders` was called, so the caller
 *    can fall back cleanly to standard `streamingFetch`.
 */
export async function streamRangeAccelerated(
  rawUrl: string,
  headers: Record<string, string>,
  callbacks: {
    onHeaders: (info: StreamRangeHeadersInfo) => boolean | Promise<boolean>;
    onPart: (chunk: Buffer) => boolean | Promise<boolean>;
  },
  options: RangeAcceleratedOptions = {}
): Promise<StreamRangeAcceleratedOutcome | null> {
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
  const headerTimeoutMs = options.headerTimeoutMs ?? DEFAULT_HEADER_TIMEOUT_MS;
  const startedAt = Date.now();

  let firstRes: RawRangeResponse;
  try {
    firstRes = await fetchSingleByteRange(
      targetUrl,
      headers,
      0,
      firstChunkBytes - 1,
      Math.min(9_000, chunkTimeoutMs),
      headerTimeoutMs,
      maxBytes,
      false,
      options.signal
    );
  } catch {
    return null;
  }

  const chunk0ElapsedMs = Math.max(1, Date.now() - startedAt);
  if (options.signal?.aborted) return null;

  // Host ignored Range and sent full 200 response
  if (firstRes.statusCode === 200) {
    rangeUnsupportedHosts.set(host, true);
    if (
      firstRes.buffer.byteLength > 0 &&
      firstRes.buffer.byteLength <= maxBytes &&
      (firstRes.contentLength === 0 || firstRes.buffer.byteLength === firstRes.contentLength)
    ) {
      const accepted = await callbacks.onHeaders({
        status: 200,
        contentType: firstRes.contentType,
        totalBytes: firstRes.buffer.byteLength,
        firstChunk: firstRes.buffer,
        chunk0ElapsedMs,
        isComplete: true,
      });
      return {
        started: accepted,
        completed: accepted,
        contentType: firstRes.contentType,
        fullBuffer: accepted ? firstRes.buffer : null,
        partsUsed: 1,
        elapsedMs: chunk0ElapsedMs,
        chunk0Bytes: firstRes.buffer.byteLength,
        chunk0ElapsedMs,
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

  // Small segment already completed in chunk 0
  if (gotEnd + 1 >= totalBytes) {
    const accepted = await callbacks.onHeaders({
      status: 200,
      contentType: firstRes.contentType,
      totalBytes,
      firstChunk: firstRes.buffer,
      chunk0ElapsedMs,
      isComplete: true,
    });
    return {
      started: accepted,
      completed: accepted,
      contentType: firstRes.contentType,
      fullBuffer: accepted ? firstRes.buffer : null,
      partsUsed: 1,
      elapsedMs: chunk0ElapsedMs,
      chunk0Bytes: firstRes.buffer.byteLength,
      chunk0ElapsedMs,
    };
  }

  const ranges = buildRemainingRanges(gotEnd + 1, totalBytes, additionalParts);

  // Launch remaining parallel parts BEFORE yielding to onHeaders so their requests are on the wire immediately
  const partCtrl = new AbortController();
  const onParentAbort = () => partCtrl.abort();
  options.signal?.addEventListener('abort', onParentAbort, { once: true });

  const partPromises = ranges.map((r) =>
    fetchHedgedChunk(targetUrl, headers, r.start, r.end, r.len, {
      hedgeDelayMs,
      chunkTimeoutMs,
      headerTimeoutMs,
      maxBytes,
      signal: partCtrl.signal,
    })
  );

  // Attach error handlers immediately so Node never sees an unhandled rejection if we abort early
  for (const p of partPromises) {
    p.catch(() => {});
  }

  let headersAccepted = false;
  try {
    // For hosts not yet proven to honor non-zero byte ranges, verify part 1 BEFORE committing
    // onHeaders so broken CDNs (which serve cached bytes 0-N for every Range) fall back cleanly
    // to single-GET streaming instead of truncating an already-started HTTP 200 response.
    let preVerifiedPart0: Buffer | null = null;
    if (!rangeVerifiedHosts.get(host) && partPromises.length > 0) {
      try {
        preVerifiedPart0 = await partPromises[0];
        rangeVerifiedHosts.set(host, true);
      } catch {
        partCtrl.abort();
        return null;
      }
      if (options.signal?.aborted) {
        partCtrl.abort();
        return null;
      }
    }

    headersAccepted = await callbacks.onHeaders({
      status: 200,
      contentType: firstRes.contentType,
      totalBytes,
      firstChunk: firstRes.buffer,
      chunk0ElapsedMs,
      isComplete: false,
    });
    if (!headersAccepted || options.signal?.aborted) {
      partCtrl.abort();
      return {
        started: headersAccepted,
        completed: false,
        contentType: firstRes.contentType,
        fullBuffer: null,
        partsUsed: 1,
        elapsedMs: Math.max(1, Date.now() - startedAt),
        chunk0Bytes: firstRes.buffer.byteLength,
        chunk0ElapsedMs,
      };
    }

    const orderedParts: Buffer[] = [firstRes.buffer];
    for (let i = 0; i < partPromises.length; i++) {
      const partBuf = i === 0 && preVerifiedPart0 ? preVerifiedPart0 : await partPromises[i];
      if (options.signal?.aborted) {
        partCtrl.abort();
        return {
          started: true,
          completed: false,
          contentType: firstRes.contentType,
          fullBuffer: null,
          partsUsed: 1 + i,
          elapsedMs: Math.max(1, Date.now() - startedAt),
          chunk0Bytes: firstRes.buffer.byteLength,
          chunk0ElapsedMs,
        };
      }
      const keepGoing = await callbacks.onPart(partBuf);
      if (!keepGoing) {
        partCtrl.abort();
        return {
          started: true,
          completed: false,
          contentType: firstRes.contentType,
          fullBuffer: null,
          partsUsed: 1 + i + 1,
          elapsedMs: Math.max(1, Date.now() - startedAt),
          chunk0Bytes: firstRes.buffer.byteLength,
          chunk0ElapsedMs,
        };
      }
      orderedParts.push(partBuf);
    }

    const fullBuffer = Buffer.concat(orderedParts, totalBytes);
    const completed = fullBuffer.byteLength === totalBytes;
    return {
      started: true,
      completed,
      contentType: firstRes.contentType,
      fullBuffer: completed ? fullBuffer : null,
      partsUsed: 1 + ranges.length,
      elapsedMs: Math.max(1, Date.now() - startedAt),
      chunk0Bytes: firstRes.buffer.byteLength,
      chunk0ElapsedMs,
    };
  } catch {
    partCtrl.abort();
    return {
      started: headersAccepted,
      completed: false,
      contentType: firstRes.contentType,
      fullBuffer: null,
      partsUsed: 1,
      elapsedMs: Math.max(1, Date.now() - startedAt),
      chunk0Bytes: firstRes.buffer.byteLength,
      chunk0ElapsedMs,
    };
  } finally {
    options.signal?.removeEventListener('abort', onParentAbort);
  }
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
  const outcome = await streamRangeAccelerated(
    rawUrl,
    headers,
    {
      onHeaders: () => true,
      onPart: () => true,
    },
    options
  );
  if (!outcome || !outcome.completed || !outcome.fullBuffer) {
    return null;
  }
  return {
    status: 200,
    contentType: outcome.contentType,
    buffer: outcome.fullBuffer,
    partsUsed: outcome.partsUsed,
    elapsedMs: outcome.elapsedMs,
    chunk0Bytes: outcome.chunk0Bytes,
    chunk0ElapsedMs: outcome.chunk0ElapsedMs,
  };
}
