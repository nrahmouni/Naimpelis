import os from 'os';
import { spawn } from 'child_process';
import {
  curlGetBuffer,
  getPreferredUpstreamUa,
} from '../../extractors/httpHelpers.ts';
import { runtimeMetrics } from '../../services/runtimeMetricsCollector.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import { FFMPEG_BIN } from './proxyUtils.ts';
import { probeDvbStreamFromBuffer } from './dvbCodecProbe.ts';
import { processBudgetGuard } from '../../services/processBudgetGuard.ts';

export interface DvbCachedSegmentEntry {
  promise: Promise<Buffer>;
  ts: number;
}

export interface DvbSegmentCacheStats {
  entries: number;
  totalBytes: number;
  maxBytes: number;
  maxEntries: number;
  maxSegmentBytes: number;
  ttlMs: number;
}

interface InternalDvbSegmentRecord {
  entry: DvbCachedSegmentEntry;
  bytes: number;
  expiresAt: number;
}

export const MAX_DVB_SEGMENT_BYTES = 3 * 1024 * 1024;
export const MAX_DVB_RAW_INPUT_BYTES = 8 * 1024 * 1024;
export const MAX_DVB_CACHE_TOTAL_BYTES = 32 * 1024 * 1024;
export const MAX_DVB_CACHE_ENTRIES = 20;
export const DVB_CACHE_TTL_MS = 45_000;
const ESTIMATED_INFLIGHT_DVB_BYTES = 1_536 * 1024;
const DVB_FRESHNESS_WINDOW_MS = 40_000;

class DvbByteBoundedSegmentCache {
  private readonly store = new Map<string, InternalDvbSegmentRecord>();
  private totalBytes = 0;
  private readonly maxEntries: number;
  private readonly maxBytes: number;
  private readonly maxSegmentBytes: number;
  private readonly ttlMs: number;

  constructor(
    maxEntries: number,
    maxBytes: number,
    maxSegmentBytes: number,
    ttlMs: number
  ) {
    this.maxEntries = maxEntries;
    this.maxBytes = maxBytes;
    this.maxSegmentBytes = maxSegmentBytes;
    this.ttlMs = ttlMs;
  }

  private removeKey(key: string): boolean {
    const existing = this.store.get(key);
    if (!existing) return false;
    this.store.delete(key);
    this.totalBytes = Math.max(0, this.totalBytes - existing.bytes);
    return true;
  }

  private pruneExpired(now: number): void {
    for (const [key, record] of this.store.entries()) {
      if (now >= record.expiresAt) {
        this.store.delete(key);
        this.totalBytes = Math.max(0, this.totalBytes - record.bytes);
      }
    }
  }

  private evictToBudget(reservedBytes: number, protectedKey?: string): void {
    for (const key of Array.from(this.store.keys())) {
      if (this.store.size <= this.maxEntries && this.totalBytes + reservedBytes <= this.maxBytes) {
        break;
      }
      if (protectedKey !== undefined && key === protectedKey) {
        continue;
      }
      this.removeKey(key);
    }
  }

  get(key: string): DvbCachedSegmentEntry | undefined {
    const record = this.store.get(key);
    if (!record) return undefined;
    const now = Date.now();
    if (now >= record.expiresAt) {
      this.removeKey(key);
      return undefined;
    }
    this.store.delete(key);
    this.store.set(key, record);
    return record.entry;
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  set(key: string, entry: DvbCachedSegmentEntry, initialBytes = ESTIMATED_INFLIGHT_DVB_BYTES): void {
    if (!key) return;
    const normalizedBytes = Math.max(0, Math.min(initialBytes, this.maxSegmentBytes));
    const now = Date.now();
    this.pruneExpired(now);
    this.removeKey(key);

    while (
      this.store.size > 0 &&
      (this.store.size >= this.maxEntries || this.totalBytes + normalizedBytes > this.maxBytes)
    ) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.removeKey(oldestKey);
    }

    if (this.totalBytes + normalizedBytes > this.maxBytes) {
      return;
    }

    this.store.set(key, {
      entry,
      bytes: normalizedBytes,
      expiresAt: now + this.ttlMs,
    });
    this.totalBytes += normalizedBytes;
  }

  recordResolvedBytes(key: string, promiseRef: Promise<Buffer>, actualBytes: number): void {
    const record = this.store.get(key);
    if (!record || record.entry.promise !== promiseRef) return;

    if (actualBytes <= 0 || actualBytes > this.maxSegmentBytes) {
      this.removeKey(key);
      return;
    }

    this.totalBytes = Math.max(0, this.totalBytes - record.bytes) + actualBytes;
    record.bytes = actualBytes;
    this.pruneExpired(Date.now());
    this.evictToBudget(0, key);

    if (this.totalBytes > this.maxBytes) {
      this.removeKey(key);
    }
  }

  delete(key: string): boolean {
    return this.removeKey(key);
  }

  clear(): void {
    this.store.clear();
    this.totalBytes = 0;
  }

  get size(): number {
    this.pruneExpired(Date.now());
    return this.store.size;
  }

  getStats(): DvbSegmentCacheStats {
    this.pruneExpired(Date.now());
    return {
      entries: this.store.size,
      totalBytes: this.totalBytes,
      maxBytes: this.maxBytes,
      maxEntries: this.maxEntries,
      maxSegmentBytes: this.maxSegmentBytes,
      ttlMs: this.ttlMs,
    };
  }
}

const segmentAudioIndexCache = new LruTtlCache<string, number>(120, 10 * 60 * 1000);

function getSegmentStreamGroupKey(segmentUrl: string): string {
  try {
    const u = new URL(segmentUrl);
    const dir = u.pathname.replace(/\/[^/]+$/, '');
    return `${u.origin}${dir}`;
  } catch {
    return segmentUrl.replace(/[^/]+$/, '');
  }
}

export const dvbAacSegmentCache = new DvbByteBoundedSegmentCache(
  MAX_DVB_CACHE_ENTRIES,
  MAX_DVB_CACHE_TOTAL_BYTES,
  MAX_DVB_SEGMENT_BYTES,
  DVB_CACHE_TTL_MS
);

export function getDvbSegmentCacheStats(): DvbSegmentCacheStats {
  return dvbAacSegmentCache.getStats();
}

interface DvbTranscodeTask {
  run: () => void;
  highPriority: boolean;
}
let activeDvbTranscodes = 0;
const MAX_CONCURRENT_DVB_TRANSCODES = 2;
const dvbTranscodeQueue: DvbTranscodeTask[] = [];

export function scheduleDvbTranscode<T>(fn: () => Promise<T>, highPriority: boolean): Promise<T> {
  return processBudgetGuard.runWithSlot(
    'ffmpeg',
    {
      label: 'dvb-segment-remux',
      priority: highPriority ? 'live' : 'background',
      timeoutMs: 12_000,
    },
    () =>
      new Promise<T>((resolve, reject) => {
        const execTask = () => {
          activeDvbTranscodes++;
      fn()
        .then(resolve, reject)
        .finally(() => {
          activeDvbTranscodes = Math.max(0, activeDvbTranscodes - 1);
          const next = dvbTranscodeQueue.shift();
          if (next) next.run();
        });
    };
    if (activeDvbTranscodes < MAX_CONCURRENT_DVB_TRANSCODES) {
      execTask();
    } else if (highPriority) {
      let insertIdx = 0;
      while (insertIdx < dvbTranscodeQueue.length && dvbTranscodeQueue[insertIdx].highPriority) {
        insertIdx++;
      }
      dvbTranscodeQueue.splice(insertIdx, 0, { run: execTask, highPriority: true });
    } else {
      dvbTranscodeQueue.push({ run: execTask, highPriority: false });
    }
  })
  );
}

async function readBoundedResponseBuffer(resp: Response, maxBytes: number): Promise<Buffer> {
  if (!resp.body) return Buffer.alloc(0);
  const reader = resp.body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(`DVB upstream segment exceeds raw byte limit (>${maxBytes} bytes)`);
      }
      chunks.push(Buffer.from(value));
    }
  } catch (err) {
    await reader.cancel().catch(() => {});
    throw err;
  }
  return Buffer.concat(chunks, totalBytes);
}

export function remuxDvbTsToAacWithHealth(options: {
  segmentUrl: string;
  referer: string;
  highPriority?: boolean;
  isCoolingDown: (url: string) => boolean;
  markDown: (url: string, reason: string, ttlMs?: number) => void;
}): Promise<Buffer> {
  const { segmentUrl, referer, highPriority = false, isCoolingDown, markDown } = options;
  if (isCoolingDown(segmentUrl)) {
    return Promise.reject(new Error('DVB upstream headend cooling down'));
  }
  const now = Date.now();
  const cached = dvbAacSegmentCache.get(segmentUrl);
  if (cached && now - cached.ts < DVB_FRESHNESS_WINDOW_MS) {
    return cached.promise;
  }

  const jobPromise = (async (): Promise<Buffer> => {
    const segHeaders: Record<string, string> = {
      'User-Agent': getPreferredUpstreamUa(segmentUrl),
      Accept: '*/*',
    };
    if (referer) {
      segHeaders['Referer'] = referer;
    }

    let rawBuf: Buffer | null = null;
    try {
      const resp = await streamingFetch(segmentUrl, {
        headers: segHeaders,
        timeoutMs: 4500,
      });
      if (resp.ok) {
        const cl = Number(resp.headers.get('content-length') || 0);
        if (cl > MAX_DVB_RAW_INPUT_BYTES) {
          void resp.body?.cancel().catch(() => {});
          throw new Error(`DVB upstream segment exceeds raw byte limit (${cl} bytes)`);
        }
        rawBuf = await readBoundedResponseBuffer(resp, MAX_DVB_RAW_INPUT_BYTES);
      } else {
        void resp.body?.cancel().catch(() => {});
      }
    } catch (fetchErr) {
      if (fetchErr instanceof Error && fetchErr.message.includes('exceeds raw byte limit')) {
        throw fetchErr;
      }
      // fallback to curl
    }

    if (!rawBuf || rawBuf.length === 0) {
      rawBuf = await curlGetBuffer(segmentUrl, segHeaders, 5);
    }
    if (!rawBuf || rawBuf.length < 376) {
      markDown(segmentUrl, 'Empty or unreachable DVB segment', 25_000);
      throw new Error('Empty or truncated DVB TS segment');
    }
    if (rawBuf.byteLength > MAX_DVB_RAW_INPUT_BYTES) {
      throw new Error(`DVB upstream segment exceeds raw byte limit (${rawBuf.byteLength} bytes)`);
    }

    const groupKey = getSegmentStreamGroupKey(segmentUrl);
    let selectedAudioIdx = segmentAudioIndexCache.get(groupKey);
    if (selectedAudioIdx === undefined) {
      const probedSeg = await probeDvbStreamFromBuffer(
        rawBuf.subarray(0, Math.min(393_216, rawBuf.length))
      ).catch(() => null);
      if (probedSeg && probedSeg.hasAudio && typeof probedSeg.audioStreamIndex === 'number') {
        selectedAudioIdx = probedSeg.audioStreamIndex;
        segmentAudioIndexCache.set(groupKey, selectedAudioIdx);
      } else {
        selectedAudioIdx = 0;
      }
    }
    const audioMapArg = `0:a:${Math.max(0, selectedAudioIdx)}?`;

    return await scheduleDvbTranscode(
      () =>
        new Promise<Buffer>((resolve, reject) => {
          const ff = spawn(
            FFMPEG_BIN,
            [
              '-hide_banner',
              '-loglevel',
              'error',
              '-threads',
              '1',
              '-fflags',
              '+genpts+discardcorrupt',
              '-f',
              'mpegts',
              '-i',
              'pipe:0',
              '-map',
              '0:v:0',
              '-map',
              audioMapArg,
              '-c:v',
              'copy',
              '-bsf:v',
              'dump_extra',
              '-c:a',
              'aac',
              '-ac',
              '2',
              '-ar',
              '48000',
              '-b:a',
              '160k',
              '-sn',
              '-dn',
              '-copyts',
              '-mpegts_copyts',
              '1',
              '-muxdelay',
              '0',
              '-muxpreload',
              '0',
              '-f',
              'mpegts',
              'pipe:1',
            ],
            { stdio: ['pipe', 'pipe', 'ignore'] }
          );
          try {
            if (ff.pid) os.setPriority(ff.pid, 10);
          } catch {
            // ignore
          }

          let settled = false;
          let outBytes = 0;
          let exceededOutputCap = false;
          const outChunks: Buffer[] = [];
          const safetyTimer = setTimeout(() => {
            try {
              ff.kill('SIGKILL');
            } catch {
              // ignore
            }
          }, 12_000);
          safetyTimer.unref?.();

          ff.stdout.on('data', (chunk: Buffer) => {
            if (exceededOutputCap) return;
            outBytes += chunk.length;
            if (outBytes > MAX_DVB_SEGMENT_BYTES) {
              exceededOutputCap = true;
              outChunks.length = 0;
              try {
                ff.kill('SIGKILL');
              } catch {
                // ignore
              }
              return;
            }
            outChunks.push(chunk);
          });
          ff.on('error', (err) => {
            clearTimeout(safetyTimer);
            if (settled) return;
            settled = true;
            runtimeMetrics.recordDvbTranscodeResult(false);
            reject(err);
          });
          ff.on('close', (code) => {
            clearTimeout(safetyTimer);
            if (settled) return;
            settled = true;
            if (exceededOutputCap) {
              runtimeMetrics.recordDvbTranscodeResult(false);
              reject(new Error(`DVB remuxed segment exceeds byte limit (${MAX_DVB_SEGMENT_BYTES})`));
              return;
            }
            const remuxed = Buffer.concat(outChunks, outBytes);
            if (code === 0 && remuxed.length >= 564 && remuxed[0] === 0x47) {
              runtimeMetrics.recordDvbTranscodeResult(true);
              resolve(remuxed);
            } else {
              runtimeMetrics.recordDvbTranscodeResult(false);
              reject(new Error(`DVB segment remux failed (code=${code}, len=${remuxed.length})`));
            }
          });

          ff.stdin.on('error', () => {});
          ff.stdin.end(rawBuf);
        }),
      highPriority
    );
  })();

  dvbAacSegmentCache.set(segmentUrl, { promise: jobPromise, ts: now });

  jobPromise.then(
    (resolvedBuf) => {
      dvbAacSegmentCache.recordResolvedBytes(segmentUrl, jobPromise, resolvedBuf.byteLength);
    },
    () => {
      dvbAacSegmentCache.delete(segmentUrl);
    }
  );

  return jobPromise;
}
