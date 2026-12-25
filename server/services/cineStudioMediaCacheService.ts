/**
 * @module server/services/cineStudioMediaCacheService
 * @description Local media materialization, singleflight deduplication, disk/size/SSRF guards,
 * FFprobe inspection on the actual materialized asset, and persistent LRU/TTL caches separating
 * raw video assets & extracted visual frames from SRT-dependent project metadata.
 */

import { execFile, spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import https from 'https';
import os from 'os';
import path from 'path';
import { ENV } from '../config/env';
import { FFMPEG_BIN, FFPROBE_BIN } from '../routes/proxies/proxyUtils';
import { validateSafeOutboundUrl } from '../utils/ssrfGuard';

export const CINESTUDIO_EXTRACTION_ALGO_VERSION = 'v3.2-singlepass-pts';

export interface ProbedAssetMeta {
  durationMs: number;
  startTimeSec: number;
  width: number;
  height: number;
  fps: number;
  rFps: number;
  avgFps: number;
  isVfr: boolean;
  timeBase: string;
  videoCodec: string;
  audioCodec?: string;
  hasAudio: boolean;
  containerFormat: string;
  fileSizeBytes: number;
  partialHash: string;
}

export interface MaterializedSourceResult {
  localFilePath: string;
  assetKey: string;
  sourceKind: 'local_file' | 'http_cached' | 'hls_cached';
  cacheHit: boolean;
  sanitizedSourceLabel: string;
  downloadedBytes: number;
  downloadMs: number;
  probeMs: number;
  meta: ProbedAssetMeta;
  releaseLock: () => void;
}

export interface MaterializeMediaOptions {
  sourceUrl: string;
  headersArgs?: string[];
  cacheRootDir?: string;
  expectedMinDurationSec?: number;
  maxBytes?: number;
  minFreeDiskBytes?: number;
  downloadTimeoutMs?: number;
  idleTimeoutMs?: number;
  maxRetries?: number;
  signal?: AbortSignal;
  onProgress?: (info: {
    phase: 'ingestion' | 'validation';
    downloadedBytes: number;
    totalBytes: number | null;
    speedBytesPerSec: number | null;
    message: string;
  }) => void;
}

export interface MediaCacheConfig {
  rootDir: string;
  ttlMs: number;
  maxBytes: number;
  minFreeDiskBytes: number;
  maxSingleAssetBytes: number;
}

interface CacheIndexEntry {
  key: string;
  kind: 'media' | 'frames';
  relPath: string;
  sizeBytes: number;
  createdAt: number;
  lastAccessedAt: number;
  algoVersion?: string;
  meta?: ProbedAssetMeta;
}

interface SingleflightEntry {
  promise: Promise<MaterializedSourceResult>;
  internalController: AbortController;
  activeCallers: number;
}

const activeSingleflight = new Map<string, SingleflightEntry>();
const activeAssetPins = new Map<string, number>();

export function getDefaultCineStudioCacheConfig(overrideRoot?: string): MediaCacheConfig {
  const rootDir = path.resolve(
    overrideRoot ||
      process.env.CINE_CACHE_DIR ||
      path.join(ENV.dataDir, 'cinestudio-cache')
  );
  const ttlHours = Math.max(1, Math.min(720, Number(process.env.CINE_CACHE_TTL_HOURS) || 72));
  const maxGb = Math.max(0.25, Math.min(200, Number(process.env.CINE_CACHE_MAX_GB) || 12));
  const minFreeMb = Math.max(64, Math.min(50_000, Number(process.env.CINE_MIN_FREE_DISK_MB) || 1024));
  const maxAssetGb = Math.max(0.05, Math.min(50, Number(process.env.CINE_MEDIA_MAX_GB) || 8));
  return {
    rootDir,
    ttlMs: ttlHours * 3600 * 1000,
    maxBytes: Math.round(maxGb * 1024 * 1024 * 1024),
    minFreeDiskBytes: Math.round(minFreeMb * 1024 * 1024),
    maxSingleAssetBytes: Math.round(maxAssetGb * 1024 * 1024 * 1024),
  };
}

/**
 * Strip credentials, tokens, and sensitive query parameters from URLs before logging or UI display.
 */
export function sanitizeMediaUrlForLog(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '[empty]';
  if (!/^https?:\/\//i.test(trimmed)) {
    return path.basename(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    const safePath = parsed.pathname.replace(/\/[^/]{16,}(?=\/|$)/g, '/***');
    return `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}${safePath}`;
  } catch {
    return '[invalid-url]';
  }
}

function getAllowedLocalMediaRoots(): string[] {
  const roots: string[] = [
    path.resolve(ENV.dataDir),
    path.resolve(os.tmpdir(), 'cinestudio'),
    path.resolve(os.tmpdir(), 'riffantv-cinestudio'),
  ];
  if (process.env.CINE_CACHE_DIR) {
    roots.push(path.resolve(process.env.CINE_CACHE_DIR));
  }
  if (process.env.CINE_LOCAL_MEDIA_ALLOWED_DIRS) {
    for (const dir of process.env.CINE_LOCAL_MEDIA_ALLOWED_DIRS.split(',')) {
      const cleaned = dir.trim();
      if (cleaned) roots.push(path.resolve(cleaned));
    }
  }
  return Array.from(new Set(roots));
}

function isPathInsideAllowedRoots(candidatePath: string, allowedRoots: string[]): boolean {
  const normalizedTarget = path.resolve(candidatePath);
  for (const root of allowedRoots) {
    const resolvedRoot = fs.existsSync(root)
      ? (() => {
          try {
            return fs.realpathSync(root);
          } catch {
            return path.resolve(root);
          }
        })()
      : path.resolve(root);
    if (
      normalizedTarget === resolvedRoot ||
      normalizedTarget.startsWith(resolvedRoot + path.sep)
    ) {
      return true;
    }
  }
  return false;
}

export function isLocalFilesystemPath(source: string): boolean {
  const trimmed = String(source || '').trim();
  if (!trimmed) return false;
  if (/^https?:\/\//i.test(trimmed)) return false;
  if (trimmed.startsWith('/api/')) return false;
  if (!path.isAbsolute(trimmed)) return false;
  try {
    if (!fs.existsSync(trimmed)) return false;
    const realTarget = fs.realpathSync(trimmed);
    const stat = fs.statSync(realTarget);
    if (!stat.isFile()) return false;
    const allowedRoots = getAllowedLocalMediaRoots();
    return isPathInsideAllowedRoots(realTarget, allowedRoots);
  } catch {
    return false;
  }
}

export function isHlsMediaUrl(url: string): boolean {
  const clean = String(url || '').trim().toLowerCase();
  return /\.m3u8(\?|$)/i.test(clean) || clean.includes('/hls/') || clean.includes('format=m3u8');
}

function isLoopbackUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return (
      u.hostname === '127.0.0.1' ||
      u.hostname === 'localhost' ||
      u.hostname === '::1'
    );
  } catch {
    return false;
  }
}

function resolveCachePathSafe(rootDir: string, ...segments: string[]): string {
  const resolvedRoot = path.resolve(rootDir);
  const target = path.resolve(resolvedRoot, ...segments);
  if (target !== resolvedRoot && !target.startsWith(resolvedRoot + path.sep)) {
    throw new Error('Cache path traversal blocked');
  }
  return target;
}

function pinAsset(key: string): () => void {
  activeAssetPins.set(key, (activeAssetPins.get(key) || 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const prev = activeAssetPins.get(key) || 0;
    if (prev <= 1) activeAssetPins.delete(key);
    else activeAssetPins.set(key, prev - 1);
  };
}

function parseFrameRateFraction(raw: unknown): number {
  const s = String(raw || '').trim();
  if (!s || s === '0/0') return 0;
  if (s.includes('/')) {
    const [numStr, denStr] = s.split('/');
    const num = Number(numStr);
    const den = Number(denStr);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return num / den;
    }
    return 0;
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export async function computePartialFileHash(filePath: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  const stat = await fs.promises.stat(filePath);
  hash.update(`size:${stat.size}:`);
  const chunkSize = 131_072; // 128 KB samples from start, middle, end
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const offsets =
      stat.size <= chunkSize * 3
        ? [0]
        : [0, Math.floor(stat.size / 2), Math.max(0, stat.size - chunkSize)];
    const buf = Buffer.alloc(Math.min(stat.size || 1, chunkSize));
    for (const off of offsets) {
      const readLen = Math.min(buf.length, Math.max(0, stat.size - off));
      if (readLen <= 0) continue;
      const { bytesRead } = await fh.read(buf, 0, readLen, off);
      if (bytesRead > 0) hash.update(buf.subarray(0, bytesRead));
    }
  } finally {
    await fh.close();
  }
  return hash.digest('hex').slice(0, 20);
}

/**
 * Inspect the actual local media file via FFprobe, capturing real duration, start_time,
 * fractional FPS (r_frame_rate vs avg_frame_rate), VFR detection, streams, and partial hash.
 */
export async function probeLocalAssetMeta(
  localFilePath: string,
  timeoutMs = 20_000
): Promise<ProbedAssetMeta> {
  if (!fs.existsSync(localFilePath)) {
    throw new Error(`El archivo multimedia local no existe: ${path.basename(localFilePath)}`);
  }
  const stat = await fs.promises.stat(localFilePath);
  if (stat.size < 1024) {
    throw new Error(`Archivo multimedia demasiado pequeño o truncado (${stat.size} bytes).`);
  }

  const rawJson = await new Promise<string>((resolve, reject) => {
    execFile(
      FFPROBE_BIN,
      [
        '-v',
        'error',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        localFilePath,
      ],
      { timeout: timeoutMs, maxBuffer: 6 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          reject(
            new Error(
              `FFprobe falló inspeccionando el vídeo local: ${err.message} ${String(stderr || '').slice(-220)}`
            )
          );
          return;
        }
        resolve(String(stdout || '{}'));
      }
    );
  });

  const parsed = JSON.parse(rawJson) as {
    format?: {
      duration?: string;
      start_time?: string;
      format_name?: string;
      size?: string;
    };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
      avg_frame_rate?: string;
      time_base?: string;
      duration?: string;
      start_time?: string;
    }>;
  };

  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const vStream = streams.find((s) => s.codec_type === 'video');
  const aStream = streams.find((s) => s.codec_type === 'audio');

  if (!vStream || !vStream.width || !vStream.height) {
    throw new Error('El archivo multimedia no contiene una pista de vídeo válida legible por FFprobe.');
  }

  const rawStart = Number(vStream.start_time ?? parsed.format?.start_time ?? 0);
  const startTimeSec = Number.isFinite(rawStart) ? Number(rawStart.toFixed(6)) : 0;

  const fmtDuration = Number(parsed.format?.duration);
  const vDuration = Number(vStream.duration);
  let durationSec = 0;
  if (Number.isFinite(vDuration) && vDuration > 0.1) {
    durationSec = vDuration;
  } else if (Number.isFinite(fmtDuration) && fmtDuration > 0.1) {
    durationSec =
      startTimeSec > 0.5 && fmtDuration > startTimeSec + 0.5
        ? fmtDuration - startTimeSec
        : fmtDuration;
  }
  if (durationSec <= 0.1) {
    throw new Error('FFprobe no pudo determinar una duración válida del vídeo.');
  }

  const rFps = parseFrameRateFraction(vStream.r_frame_rate);
  const avgFps = parseFrameRateFraction(vStream.avg_frame_rate);
  const effectiveFps =
    avgFps >= 5 && avgFps <= 120
      ? avgFps
      : rFps >= 5 && rFps <= 120
        ? rFps
        : 24;
  const isVfr =
    rFps > 0 &&
    avgFps > 0 &&
    Math.abs(rFps - avgFps) / Math.max(rFps, avgFps) > 0.03;

  const partialHash = await computePartialFileHash(localFilePath);

  return {
    durationMs: Math.round(durationSec * 1000),
    startTimeSec,
    width: Math.round(vStream.width),
    height: Math.round(vStream.height),
    fps: Number(effectiveFps.toFixed(3)),
    rFps: Number((rFps || effectiveFps).toFixed(3)),
    avgFps: Number((avgFps || effectiveFps).toFixed(3)),
    isVfr,
    timeBase: String(vStream.time_base || '1/1000'),
    videoCodec: String(vStream.codec_name || 'unknown'),
    audioCodec: aStream?.codec_name ? String(aStream.codec_name) : undefined,
    hasAudio: Boolean(aStream),
    containerFormat: String(parsed.format?.format_name || 'unknown'),
    fileSizeBytes: stat.size,
    partialHash,
  };
}

export async function checkAvailableDiskBytes(targetDir: string): Promise<number | null> {
  try {
    await fs.promises.mkdir(targetDir, { recursive: true });
    const statfsFn = (fs.promises as unknown as {
      statfs?: (p: string) => Promise<{ bavail: number; bsize: number }>;
    }).statfs;
    if (typeof statfsFn !== 'function') return null;
    const info = await statfsFn(targetDir);
    if (
      info &&
      typeof info.bavail === 'number' &&
      typeof info.bsize === 'number' &&
      Number.isFinite(info.bavail) &&
      Number.isFinite(info.bsize)
    ) {
      return info.bavail * info.bsize;
    }
    return null;
  } catch {
    return null;
  }
}

export async function enforceDiskSpaceGuard(
  targetDir: string,
  minFreeBytes: number,
  extraNeededBytes = 0
): Promise<void> {
  const avail = await checkAvailableDiskBytes(targetDir);
  if (avail === null) return;
  const required = minFreeBytes + extraNeededBytes;
  if (avail < required) {
    throw new Error(
      `Espacio en disco insuficiente para cachear vídeo: disponibles ${(avail / (1024 * 1024)).toFixed(0)} MB, requeridos al menos ${(required / (1024 * 1024)).toFixed(0)} MB.`
    );
  }
}

function parseHeadersFromFfmpegArgs(headersArgs?: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(headersArgs)) return out;
  for (let i = 0; i < headersArgs.length; i += 1) {
    const arg = headersArgs[i];
    const next = headersArgs[i + 1];
    if ((arg === '-user_agent' || arg === '-user-agent') && next) {
      out['User-Agent'] = next;
      i += 1;
    } else if (arg === '-headers' && next) {
      const lines = next.split(/\r?\n/);
      for (const line of lines) {
        const idx = line.indexOf(':');
        if (idx > 0) {
          const k = line.slice(0, idx).trim();
          const v = line.slice(idx + 1).trim();
          if (k && v) out[k] = v;
        }
      }
      i += 1;
    }
  }
  return out;
}

const VOLATILE_SIGNED_QUERY_PARAMS = new Set([
  'token',
  'sig',
  'signature',
  'exp',
  'expires',
  'expire',
  'hdnts',
  'hdnea',
  'auth',
  'key',
  'hash',
  't',
  'ts',
  'e',
  'st',
  'md5',
  'policy',
  'key-pair-id',
  'verify',
  'nonce',
  'hmac',
  's',
  'h',
]);

function normalizeUrlForMediaCacheKey(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!/^https?:\/\//i.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const stableParams: Array<[string, string]> = [];
    for (const [k, v] of parsed.searchParams.entries()) {
      const lower = k.toLowerCase();
      if (
        VOLATILE_SIGNED_QUERY_PARAMS.has(lower) ||
        lower.startsWith('x-amz-') ||
        lower.startsWith('x-goog-') ||
        lower.startsWith('cf-') ||
        lower.endsWith('_token') ||
        lower.endsWith('_sig') ||
        lower.endsWith('_exp')
      ) {
        continue;
      }
      stableParams.push([k, v]);
    }
    stableParams.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));
    const canonicalSearch = stableParams.length
      ? `?${stableParams.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
      : '';
    const portPart = parsed.port ? `:${parsed.port}` : '';
    return `${parsed.protocol.toLowerCase()}//${parsed.hostname.toLowerCase()}${portPart}${parsed.pathname}${canonicalSearch}`;
  } catch {
    return trimmed;
  }
}

export function buildMediaAssetCacheKey(sourceUrl: string): string {
  const normalized = normalizeUrlForMediaCacheKey(sourceUrl);
  const digest = crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 24);
  return `asset_${digest}`;
}

export function buildFrameCacheKey(opts: {
  assetKey: string;
  partialHash: string;
  profile: string;
  stepSec: number;
  rangeStartMs: number;
  rangeEndMs: number;
  refineStartMs?: number;
  refineEndMs?: number;
  refineStepSec?: number;
}): string {
  const raw = JSON.stringify({
    algo: CINESTUDIO_EXTRACTION_ALGO_VERSION,
    assetKey: opts.assetKey,
    partialHash: opts.partialHash,
    profile: opts.profile,
    stepSec: Number(opts.stepSec.toFixed(3)),
    rangeStartMs: Math.round(opts.rangeStartMs),
    rangeEndMs: Math.round(opts.rangeEndMs),
    refineStartMs: opts.refineStartMs ?? null,
    refineEndMs: opts.refineEndMs ?? null,
    refineStepSec: opts.refineStepSec ?? null,
  });
  const digest = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24);
  return `frames_${opts.assetKey}_${digest}`;
}

async function computeDirSizeBytes(dirPath: string): Promise<number> {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  const entries = await fs.promises.readdir(dirPath, { withFileTypes: true }).catch(() => []);
  for (const ent of entries) {
    const full = path.join(dirPath, ent.name);
    if (ent.isDirectory()) {
      total += await computeDirSizeBytes(full);
    } else if (ent.isFile()) {
      const st = await fs.promises.stat(full).catch(() => null);
      if (st) total += st.size;
    }
  }
  return total;
}

/**
 * Run TTL + byte-quota LRU cleanup across `media/` and `frames/` without evicting pinned assets.
 */
export async function pruneCineStudioMediaCache(
  config: MediaCacheConfig
): Promise<{ evictedCount: number; freedBytes: number; remainingBytes: number }> {
  const mediaDir = resolveCachePathSafe(config.rootDir, 'media');
  const framesDir = resolveCachePathSafe(config.rootDir, 'frames');
  await fs.promises.mkdir(mediaDir, { recursive: true });
  await fs.promises.mkdir(framesDir, { recursive: true });

  const entries: CacheIndexEntry[] = [];
  const now = Date.now();

  // Scan media entries
  const mediaFiles = await fs.promises.readdir(mediaDir, { withFileTypes: true }).catch(() => []);
  for (const ent of mediaFiles) {
    if (!ent.isFile() || !ent.name.endsWith('.meta.json')) continue;
    const metaPath = path.join(mediaDir, ent.name);
    try {
      const parsed = JSON.parse(await fs.promises.readFile(metaPath, 'utf8')) as CacheIndexEntry;
      const dataPath = resolveCachePathSafe(config.rootDir, parsed.relPath);
      const st = await fs.promises.stat(dataPath).catch(() => null);
      if (!st) {
        await fs.promises.rm(metaPath, { force: true }).catch(() => {});
        continue;
      }
      entries.push({
        ...parsed,
        sizeBytes: st.size,
      });
    } catch {
      await fs.promises.rm(metaPath, { force: true }).catch(() => {});
    }
  }

  // Scan frame cache directories
  const frameDirs = await fs.promises.readdir(framesDir, { withFileTypes: true }).catch(() => []);
  for (const ent of frameDirs) {
    if (!ent.isDirectory()) continue;
    const dirAbs = path.join(framesDir, ent.name);
    const metaPath = path.join(dirAbs, 'cache_meta.json');
    let lastAccessedAt = 0;
    let createdAt = 0;
    try {
      const parsed = JSON.parse(await fs.promises.readFile(metaPath, 'utf8')) as {
        lastAccessedAt?: number;
        createdAt?: number;
      };
      lastAccessedAt = Number(parsed.lastAccessedAt || 0);
      createdAt = Number(parsed.createdAt || 0);
    } catch {
      const st = await fs.promises.stat(dirAbs).catch(() => null);
      lastAccessedAt = st?.mtimeMs || 0;
      createdAt = st?.ctimeMs || lastAccessedAt;
    }
    const sizeBytes = await computeDirSizeBytes(dirAbs);
    entries.push({
      key: ent.name,
      kind: 'frames',
      relPath: path.join('frames', ent.name),
      sizeBytes,
      createdAt,
      lastAccessedAt,
    });
  }

  let evictedCount = 0;
  let freedBytes = 0;
  const remaining: CacheIndexEntry[] = [];

  const evictEntry = async (entry: CacheIndexEntry) => {
    const abs = resolveCachePathSafe(config.rootDir, entry.relPath);
    if (entry.kind === 'media') {
      await fs.promises.rm(abs, { force: true }).catch(() => {});
      await fs.promises.rm(path.join(mediaDir, `${entry.key}.meta.json`), { force: true }).catch(() => {});
    } else {
      await fs.promises.rm(abs, { recursive: true, force: true }).catch(() => {});
    }
    evictedCount += 1;
    freedBytes += entry.sizeBytes;
  };

  // Phase 1: TTL eviction
  for (const entry of entries) {
    const isPinned = (activeAssetPins.get(entry.key) || 0) > 0;
    if (!isPinned && now - entry.lastAccessedAt > config.ttlMs) {
      await evictEntry(entry);
    } else {
      remaining.push(entry);
    }
  }

  // Phase 2: LRU byte-quota eviction
  let totalBytes = remaining.reduce((sum, e) => sum + e.sizeBytes, 0);
  if (totalBytes > config.maxBytes) {
    remaining.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
    for (const entry of remaining) {
      if (totalBytes <= config.maxBytes) break;
      if ((activeAssetPins.get(entry.key) || 0) > 0) continue;
      await evictEntry(entry);
      totalBytes -= entry.sizeBytes;
    }
  }

  return { evictedCount, freedBytes, remainingBytes: Math.max(0, totalBytes) };
}

async function streamHttpDownloadToFile(opts: {
  url: string;
  headers: Record<string, string>;
  destTmpPath: string;
  maxBytes: number;
  downloadTimeoutMs: number;
  idleTimeoutMs: number;
  signal?: AbortSignal;
  onProgress?: (downloaded: number, total: number | null, speedBps: number | null) => void;
  redirectDepth?: number;
}): Promise<{ bytes: number; expectedBytes: number | null; contentType: string }> {
  const depth = opts.redirectDepth ?? 0;
  if (depth > 5) {
    throw new Error('Demasiadas redirecciones HTTP al materializar el vídeo.');
  }

  // Enforce SSRF protection on every external hop (loopback internal proxy routes allowed)
  if (!isLoopbackUrl(opts.url)) {
    const ssrfCheck = await validateSafeOutboundUrl(opts.url);
    if (!ssrfCheck.safe) {
      throw new Error(`Origen multimedia bloqueado por seguridad SSRF (${ssrfCheck.reason}).`);
    }
  }

  return new Promise((resolve, reject) => {
    const parsed = new URL(opts.url);
    const transport = parsed.protocol === 'https:' ? https : http;
    let settled = false;
    let totalTimer: NodeJS.Timeout | null = null;
    let idleTimer: NodeJS.Timeout | null = null;
    let fileStream: fs.WriteStream | null = null;
    let req: http.ClientRequest | null = null;

    const cleanup = () => {
      if (totalTimer) clearTimeout(totalTimer);
      if (idleTimer) clearTimeout(idleTimer);
      if (opts.signal) {
        opts.signal.removeEventListener('abort', onAbort);
      }
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        req?.destroy();
      } catch {
        // ignore
      }
      try {
        fileStream?.destroy();
      } catch {
        // ignore
      }
      reject(err);
    };

    const onAbort = () => fail(new Error('Descarga multimedia cancelada por el usuario.'));
    if (opts.signal?.aborted) {
      fail(new Error('Descarga multimedia cancelada por el usuario.'));
      return;
    }
    opts.signal?.addEventListener('abort', onAbort, { once: true });

    totalTimer = setTimeout(() => {
      fail(new Error(`Tiempo máximo de descarga agotado (${Math.round(opts.downloadTimeoutMs / 1000)}s).`));
    }, opts.downloadTimeoutMs);

    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        fail(new Error(`El servidor remoto dejó de enviar datos durante ${Math.round(opts.idleTimeoutMs / 1000)}s.`));
      }, opts.idleTimeoutMs);
    };
    resetIdleTimer();

    req = transport.request(
      parsed,
      {
        method: 'GET',
        headers: {
          Accept: '*/*',
          ...opts.headers,
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
          res.resume();
          cleanup();
          settled = true;
          const nextUrl = new URL(res.headers.location, parsed).toString();
          void streamHttpDownloadToFile({
            ...opts,
            url: nextUrl,
            redirectDepth: depth + 1,
          }).then(resolve, reject);
          return;
        }

        if (status < 200 || status >= 300) {
          res.resume();
          fail(new Error(`Error HTTP ${status} al descargar el vídeo de origen (${sanitizeMediaUrlForLog(opts.url)}).`));
          return;
        }

        const contentType = String(res.headers['content-type'] || '').toLowerCase();
        if (contentType.includes('text/html') || contentType.includes('application/json')) {
          res.resume();
          fail(new Error(`La fuente devolvió ${contentType} en lugar de un flujo multimedia válido.`));
          return;
        }

        const rawLen = Number(res.headers['content-length']);
        const expectedBytes = Number.isFinite(rawLen) && rawLen > 0 ? rawLen : null;
        if (expectedBytes !== null && expectedBytes > opts.maxBytes) {
          res.resume();
          fail(
            new Error(
              `El archivo multimedia (${(expectedBytes / (1024 * 1024 * 1024)).toFixed(2)} GB) supera el límite permitido (${(opts.maxBytes / (1024 * 1024 * 1024)).toFixed(2)} GB).`
            )
          );
          return;
        }

        fileStream = fs.createWriteStream(opts.destTmpPath);
        let downloaded = 0;
        const startedAt = Date.now();
        let lastProgressAt = 0;

        fileStream.on('error', (err) => fail(new Error(`Error escribiendo caché local: ${err.message}`)));
        res.on('error', (err) => fail(new Error(`Error de red leyendo el vídeo remoto: ${err.message}`)));

        res.on('data', (chunk: Buffer) => {
          resetIdleTimer();
          downloaded += chunk.length;
          if (downloaded > opts.maxBytes) {
            res.destroy();
            fail(
              new Error(
                `La descarga excedió el límite de seguridad (${(opts.maxBytes / (1024 * 1024 * 1024)).toFixed(2)} GB).`
              )
            );
            return;
          }
          const now = Date.now();
          if (opts.onProgress && now - lastProgressAt >= 400) {
            lastProgressAt = now;
            const elapsedSec = Math.max(0.1, (now - startedAt) / 1000);
            opts.onProgress(downloaded, expectedBytes, downloaded / elapsedSec);
          }
        });

        res.pipe(fileStream);

        fileStream.on('finish', () => {
          if (settled) return;
          if (expectedBytes !== null && downloaded < expectedBytes * 0.98) {
            fail(
              new Error(
                `Descarga truncada: recibidos ${downloaded} de ${expectedBytes} bytes esperados.`
              )
            );
            return;
          }
          settled = true;
          cleanup();
          resolve({ bytes: downloaded, expectedBytes, contentType });
        });
      }
    );

    req.on('error', (err) => fail(new Error(`No se pudo conectar al origen multimedia: ${err.message}`)));
    req.end();
  });
}

async function materializeHlsToLocalFile(opts: {
  sourceUrl: string;
  headersArgs: string[];
  destTmpPath: string;
  maxBytes: number;
  timeoutMs: number;
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
}): Promise<number> {
  if (!isLoopbackUrl(opts.sourceUrl)) {
    const ssrfCheck = await validateSafeOutboundUrl(opts.sourceUrl);
    if (!ssrfCheck.safe) {
      throw new Error(`Origen HLS bloqueado por seguridad SSRF (${ssrfCheck.reason}).`);
    }
  }

  return new Promise((resolve, reject) => {
    const args: string[] = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      ...opts.headersArgs,
      '-rw_timeout',
      '20000000',
      '-i',
      opts.sourceUrl,
      '-c',
      'copy',
      '-bsf:a',
      'aac_adtstoasc',
      '-movflags',
      '+faststart',
      opts.destTmpPath,
    ];

    const child = spawn(FFMPEG_BIN, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    let settled = false;
    let statInFlight = false;

    const cleanup = () => {
      clearTimeout(timer);
      clearInterval(sizePollTimer);
      opts.signal?.removeEventListener('abort', onAbort);
    };

    const fail = (err: Error, killChild = false) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (killChild) {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
      reject(err);
    };

    const timer = setTimeout(() => {
      fail(new Error(`Timeout remuxeando stream HLS (${Math.round(opts.timeoutMs / 1000)}s).`), true);
    }, opts.timeoutMs);

    const sizePollTimer = setInterval(() => {
      if (settled || statInFlight) return;
      statInFlight = true;
      void fs.promises
        .stat(opts.destTmpPath)
        .then((st) => {
          if (settled) return;
          if (st.size > opts.maxBytes) {
            fail(
              new Error(
                `El stream HLS excedió el límite de seguridad (${(opts.maxBytes / (1024 * 1024 * 1024)).toFixed(2)} GB).`
              ),
              true
            );
          }
        })
        .catch(() => {
          // File may not exist yet during initial HLS probe
        })
        .finally(() => {
          statInFlight = false;
        });
    }, 2000);

    const onAbort = () => {
      fail(new Error('Materialización HLS cancelada por el usuario.'), true);
    };
    if (opts.signal?.aborted) {
      onAbort();
      return;
    }
    opts.signal?.addEventListener('abort', onAbort, { once: true });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString('utf8')).slice(-2000);
    });

    child.on('error', (err) => {
      fail(new Error(`No se pudo iniciar FFmpeg para HLS: ${err.message}`));
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (code !== 0 || !fs.existsSync(opts.destTmpPath)) {
        reject(new Error(`FFmpeg HLS falló (code=${code}): ${stderr.slice(-260)}`));
        return;
      }
      const size = fs.statSync(opts.destTmpPath).size;
      if (size > opts.maxBytes) {
        reject(
          new Error(
            `El stream HLS materializado (${(size / (1024 * 1024 * 1024)).toFixed(2)} GB) excedió el límite de seguridad (${(opts.maxBytes / (1024 * 1024 * 1024)).toFixed(2)} GB).`
          )
        );
        return;
      }
      if (size < 4096) {
        reject(new Error(`Archivo HLS materializado demasiado pequeño (${size} bytes).`));
        return;
      }
      opts.onProgress?.(`Stream HLS materializado (${(size / (1024 * 1024)).toFixed(1)} MB).`);
      resolve(size);
    });
  });
}

/**
 * Resolve and materialize ONE stable local video asset per job with singleflight deduplication,
 * streaming disk write, atomic rename, disk/size/SSRF limits, and real FFprobe inspection.
 */
export async function materializeMediaAssetForCineStudio(
  opts: MaterializeMediaOptions
): Promise<MaterializedSourceResult> {
  const config = getDefaultCineStudioCacheConfig(opts.cacheRootDir);
  const rawSource = String(opts.sourceUrl || '').trim();
  if (!rawSource) {
    throw new Error('No se proporcionó ninguna fuente multimedia.');
  }

  // Fast path: already a local filesystem file — reuse in place without copying!
  if (isLocalFilesystemPath(rawSource)) {
    const absLocal = path.resolve(rawSource);
    const probeStart = Date.now();
    opts.onProgress?.({
      phase: 'validation',
      downloadedBytes: 0,
      totalBytes: null,
      speedBytesPerSec: null,
      message: 'Inspeccionando archivo multimedia local con FFprobe…',
    });
    const meta = await probeLocalAssetMeta(absLocal);
    const probeMs = Date.now() - probeStart;
    if (
      typeof opts.expectedMinDurationSec === 'number' &&
      opts.expectedMinDurationSec > 60 &&
      meta.durationMs / 1000 < opts.expectedMinDurationSec * 0.5
    ) {
      throw new Error(
        `Fuente local sospechosamente corta (${Math.round(meta.durationMs / 1000)}s) frente a la duración esperada (${Math.round(opts.expectedMinDurationSec)}s). Posible tráiler, vídeo truncado o fragmento parcial.`
      );
    }
    const assetKey = `local_${meta.partialHash}`;
    const releaseLock = pinAsset(assetKey);
    return {
      localFilePath: absLocal,
      assetKey,
      sourceKind: 'local_file',
      cacheHit: true,
      sanitizedSourceLabel: path.basename(absLocal),
      downloadedBytes: 0,
      downloadMs: 0,
      probeMs,
      meta,
      releaseLock,
    };
  }

  // Normalize relative local /api/ URLs to internal web origin or loopback
  const internalOrigin = String(process.env.CINESTUDIO_INTERNAL_WEB_ORIGIN || '')
    .trim()
    .replace(/\/+$/, '');
  const resolvedBaseOrigin =
    internalOrigin && /^https?:\/\//i.test(internalOrigin)
      ? internalOrigin
      : `http://127.0.0.1:${ENV.port}`;
  const resolvedUrl = rawSource.startsWith('/api/')
    ? `${resolvedBaseOrigin}${rawSource}`
    : rawSource;
  if (!/^https?:\/\//i.test(resolvedUrl)) {
    throw new Error(`Esquema de origen no soportado: ${sanitizeMediaUrlForLog(rawSource)}`);
  }

  const assetKey = buildMediaAssetCacheKey(resolvedUrl);
  const singleflightKey = `${config.rootDir}::${assetKey}`;

  const attachCallerToFlight = (
    entry: SingleflightEntry,
    isJoiner: boolean
  ): Promise<MaterializedSourceResult> => {
    if (opts.signal?.aborted) {
      return Promise.reject(new Error('Ingesta multimedia cancelada por el usuario.'));
    }
    entry.activeCallers += 1;
    let releasedCaller = false;
    const detachCaller = (triggerAbortIfEmpty: boolean) => {
      if (releasedCaller) return;
      releasedCaller = true;
      entry.activeCallers = Math.max(0, entry.activeCallers - 1);
      if (triggerAbortIfEmpty && entry.activeCallers === 0) {
        entry.internalController.abort();
      }
    };

    return new Promise<MaterializedSourceResult>((resolve, reject) => {
      const onCallerAbort = () => {
        detachCaller(true);
        reject(new Error('Ingesta multimedia cancelada por el usuario.'));
      };
      opts.signal?.addEventListener('abort', onCallerAbort, { once: true });

      entry.promise.then(
        (shared) => {
          opts.signal?.removeEventListener('abort', onCallerAbort);
          if (releasedCaller) return;
          detachCaller(false);
          const releaseLock = pinAsset(assetKey);
          resolve({
            ...shared,
            cacheHit: isJoiner ? true : shared.cacheHit,
            releaseLock,
          });
        },
        (err) => {
          opts.signal?.removeEventListener('abort', onCallerAbort);
          if (releasedCaller) return;
          detachCaller(false);
          reject(err);
        }
      );
    });
  };

  // Singleflight deduplication with ref-counted cancellation: one caller aborting does not cancel peers!
  const existingFlight = activeSingleflight.get(singleflightKey);
  if (existingFlight) {
    return attachCallerToFlight(existingFlight, true);
  }

  const internalController = new AbortController();
  const sharedSignal = internalController.signal;

  const runMaterialize = async (): Promise<MaterializedSourceResult> => {
    const releaseInternal = pinAsset(assetKey);
    const mediaDir = resolveCachePathSafe(config.rootDir, 'media');
    await fs.promises.mkdir(mediaDir, { recursive: true });
    const cachedFilePath = resolveCachePathSafe(config.rootDir, 'media', `${assetKey}.mp4`);
    const metaPath = resolveCachePathSafe(config.rootDir, 'media', `${assetKey}.meta.json`);
    const sanitizedLabel = sanitizeMediaUrlForLog(resolvedUrl);

    try {
      // Check persistent warm cache
      if (fs.existsSync(cachedFilePath) && fs.existsSync(metaPath)) {
        try {
          const cachedMetaRaw = JSON.parse(await fs.promises.readFile(metaPath, 'utf8')) as CacheIndexEntry;
          const st = await fs.promises.stat(cachedFilePath);
          if (
            cachedMetaRaw.meta &&
            st.size >= 4096 &&
            Date.now() - cachedMetaRaw.createdAt <= config.ttlMs
          ) {
            cachedMetaRaw.lastAccessedAt = Date.now();
            await fs.promises.writeFile(metaPath, JSON.stringify(cachedMetaRaw, null, 2), 'utf8').catch(() => {});
            const probeStart = Date.now();
            const verifiedMeta = await probeLocalAssetMeta(cachedFilePath);
            return {
              localFilePath: cachedFilePath,
              assetKey,
              sourceKind: isHlsMediaUrl(resolvedUrl) ? 'hls_cached' : 'http_cached',
              cacheHit: true,
              sanitizedSourceLabel: sanitizedLabel,
              downloadedBytes: 0,
              downloadMs: 0,
              probeMs: Date.now() - probeStart,
              meta: verifiedMeta,
              releaseLock: () => {},
            };
          }
        } catch {
          // Corrupted cache entry; re-materialize cleanly below
        }
      }

      // Prune stale cache entries before checking free space
      await pruneCineStudioMediaCache(config);
      await enforceDiskSpaceGuard(
        mediaDir,
        opts.minFreeDiskBytes ?? config.minFreeDiskBytes
      );

      const isHls = isHlsMediaUrl(resolvedUrl);
      const maxRetries = Math.max(0, Math.min(3, opts.maxRetries ?? 2));
      const downloadTimeoutMs = opts.downloadTimeoutMs ?? 20 * 60 * 1000;
      const idleTimeoutMs = opts.idleTimeoutMs ?? 30_000;
      const maxBytes = opts.maxBytes ?? config.maxSingleAssetBytes;

      const tmpPath = resolveCachePathSafe(
        config.rootDir,
        'media',
        `${assetKey}.tmp.${process.pid}.${crypto.randomBytes(4).toString('hex')}.mp4`
      );

      let downloadedBytes = 0;
      let lastErr: Error | null = null;
      const dlStart = Date.now();

      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        if (sharedSignal.aborted) {
          throw new Error('Ingesta multimedia cancelada por el usuario.');
        }
        await fs.promises.rm(tmpPath, { force: true }).catch(() => {});
        try {
          if (isHls) {
            opts.onProgress?.({
              phase: 'ingestion',
              downloadedBytes: 0,
              totalBytes: null,
              speedBytesPerSec: null,
              message: `Materializando stream HLS local (intento ${attempt + 1}/${maxRetries + 1})…`,
            });
            downloadedBytes = await materializeHlsToLocalFile({
              sourceUrl: resolvedUrl,
              headersArgs: opts.headersArgs || [],
              destTmpPath: tmpPath,
              maxBytes,
              timeoutMs: downloadTimeoutMs,
              signal: sharedSignal,
              onProgress: (message) =>
                opts.onProgress?.({
                  phase: 'ingestion',
                  downloadedBytes,
                  totalBytes: null,
                  speedBytesPerSec: null,
                  message,
                }),
            });
          } else {
            const headers = parseHeadersFromFfmpegArgs(opts.headersArgs);
            opts.onProgress?.({
              phase: 'ingestion',
              downloadedBytes: 0,
              totalBytes: null,
              speedBytesPerSec: null,
              message: `Descargando copia local única en caché (intento ${attempt + 1}/${maxRetries + 1})…`,
            });
            const res = await streamHttpDownloadToFile({
              url: resolvedUrl,
              headers,
              destTmpPath: tmpPath,
              maxBytes,
              downloadTimeoutMs,
              idleTimeoutMs,
              signal: sharedSignal,
              onProgress: (dl, tot, bps) => {
                const mb = (dl / (1024 * 1024)).toFixed(1);
                const totMb = tot ? ` / ${(tot / (1024 * 1024)).toFixed(1)} MB` : ' MB';
                const speedLabel = bps ? ` · ${(bps / (1024 * 1024)).toFixed(1)} MB/s` : '';
                opts.onProgress?.({
                  phase: 'ingestion',
                  downloadedBytes: dl,
                  totalBytes: tot,
                  speedBytesPerSec: bps,
                  message: `Descargando copia local: ${mb}${totMb}${speedLabel}`,
                });
              },
            });
            downloadedBytes = res.bytes;
          }
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error(String(err));
          await fs.promises.rm(tmpPath, { force: true }).catch(() => {});
          if (sharedSignal.aborted || /SSRF|límite|espacio en disco|cancelad/i.test(lastErr.message)) {
            throw lastErr;
          }
          if (attempt < maxRetries) {
            const backoffMs = 800 * (attempt + 1);
            await new Promise((r) => setTimeout(r, backoffMs));
          }
        }
      }

      if (lastErr) {
        throw new Error(
          `No se pudo materializar localmente la fuente multimedia (${sanitizedLabel}): ${lastErr.message}`
        );
      }

      const downloadMs = Date.now() - dlStart;

      // Probe the downloaded temp file BEFORE atomic promotion to persistent cache
      opts.onProgress?.({
        phase: 'validation',
        downloadedBytes,
        totalBytes: downloadedBytes,
        speedBytesPerSec: null,
        message: 'Validando integridad y metadatos reales del archivo local (FFprobe)…',
      });
      const probeStart = Date.now();
      const meta = await probeLocalAssetMeta(tmpPath);
      const probeMs = Date.now() - probeStart;

      if (
        typeof opts.expectedMinDurationSec === 'number' &&
        opts.expectedMinDurationSec > 60 &&
        meta.durationMs / 1000 < opts.expectedMinDurationSec * 0.5
      ) {
        await fs.promises.rm(tmpPath, { force: true }).catch(() => {});
        throw new Error(
          `El vídeo descargado dura solo ${Math.round(meta.durationMs / 1000)}s frente a ${Math.round(opts.expectedMinDurationSec)}s esperados (posible tráiler, preview o archivo incompleto). Selecciona otra fuente autorizada.`
        );
      }

      // Atomic promotion (.tmp -> final cache path)
      await fs.promises.rename(tmpPath, cachedFilePath);
      const indexEntry: CacheIndexEntry = {
        key: assetKey,
        kind: 'media',
        relPath: path.join('media', `${assetKey}.mp4`),
        sizeBytes: meta.fileSizeBytes,
        createdAt: Date.now(),
        lastAccessedAt: Date.now(),
        algoVersion: CINESTUDIO_EXTRACTION_ALGO_VERSION,
        meta,
      };
      const tmpMetaPath = `${metaPath}.tmp.${process.pid}`;
      await fs.promises.writeFile(tmpMetaPath, JSON.stringify(indexEntry, null, 2), 'utf8');
      await fs.promises.rename(tmpMetaPath, metaPath);

      // Post-write LRU prune (will not evict this asset because it is pinned)
      void pruneCineStudioMediaCache(config).catch(() => {});

      return {
        localFilePath: cachedFilePath,
        assetKey,
        sourceKind: isHls ? 'hls_cached' : 'http_cached',
        cacheHit: false,
        sanitizedSourceLabel: sanitizedLabel,
        downloadedBytes,
        downloadMs,
        probeMs,
        meta,
        releaseLock: () => {},
      };
    } finally {
      // Release internal flight pin after microtasks let awaiting callers acquire their own pins
      setImmediate(releaseInternal);
    }
  };

  const flightPromise = runMaterialize();
  const entry: SingleflightEntry = {
    promise: flightPromise,
    internalController,
    activeCallers: 0,
  };
  activeSingleflight.set(singleflightKey, entry);

  flightPromise
    .catch(() => {
      // Handled by attached callers
    })
    .finally(() => {
      if (activeSingleflight.get(singleflightKey) === entry) {
        activeSingleflight.delete(singleflightKey);
      }
    });

  return attachCallerToFlight(entry, false);
}

export interface CachedFrameSetEntry {
  cacheKey: string;
  algoVersion: string;
  assetKey: string;
  partialHash: string;
  createdAt: number;
  lastAccessedAt: number;
  sceneDetectionMode: 'shot_cut_detected' | 'uniform_segmentation';
  extractionMode: 'sequential_single_pass' | 'sequential_chunked' | 'local_range_recovery';
  detectedShotCutsMs: number[];
  frames: Array<{
    fileName: string;
    timestampMs: number;
    ptsTimeSec: number;
    lumaMean: number;
    lumaStd: number;
    signature: number[];
    source: 'sequential' | 'shot_cut' | 'refinement' | 'recovery';
    sceneScore?: number;
  }>;
}

/**
 * Look up an already-materialized local cached video file (zero network I/O) so downstream
 * scene rendering can read directly from fast local disk instead of remote HTTP seeking.
 */
export function lookupCachedLocalMediaAsset(
  sourceUrl: string,
  cacheRootDir?: string
): { localFilePath: string; assetKey: string; releaseLock: () => void } | null {
  const rawSource = String(sourceUrl || '').trim();
  if (!rawSource || isLocalFilesystemPath(rawSource)) return null;
  const resolvedUrl = rawSource.startsWith('/api/')
    ? `http://127.0.0.1:${ENV.port}${rawSource}`
    : rawSource;
  if (!/^https?:\/\//i.test(resolvedUrl)) return null;

  const config = getDefaultCineStudioCacheConfig(cacheRootDir);
  const assetKey = buildMediaAssetCacheKey(resolvedUrl);
  const cachedFilePath = resolveCachePathSafe(config.rootDir, 'media', `${assetKey}.mp4`);
  const metaPath = resolveCachePathSafe(config.rootDir, 'media', `${assetKey}.meta.json`);
  if (!fs.existsSync(cachedFilePath) || !fs.existsSync(metaPath)) return null;

  const releaseLock = pinAsset(assetKey);
  try {
    const stat = fs.statSync(cachedFilePath);
    const metaRaw = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as CacheIndexEntry;
    const now = Date.now();
    const ageMs = now - (metaRaw.createdAt || stat.mtimeMs);
    if (stat.size < 4096 || ageMs > config.ttlMs) {
      releaseLock();
      return null;
    }
    try {
      const updatedMeta: CacheIndexEntry = {
        ...metaRaw,
        lastAccessedAt: now,
      };
      const tmpMetaPath = `${metaPath}.touch.${process.pid}.${crypto.randomBytes(3).toString('hex')}`;
      fs.writeFileSync(tmpMetaPath, JSON.stringify(updatedMeta, null, 2), 'utf8');
      fs.renameSync(tmpMetaPath, metaPath);
    } catch {
      // Non-fatal: cache hit remains valid even if metadata touch fails
    }
    return { localFilePath: cachedFilePath, assetKey, releaseLock };
  } catch {
    releaseLock();
    return null;
  }
}

export async function loadCachedFrameSet(opts: {
  cacheRootDir?: string;
  frameCacheKey: string;
}): Promise<{ dirPath: string; entry: CachedFrameSetEntry; releaseLock: () => void } | null> {
  const config = getDefaultCineStudioCacheConfig(opts.cacheRootDir);
  const dirPath = resolveCachePathSafe(config.rootDir, 'frames', opts.frameCacheKey);
  const metaPath = path.join(dirPath, 'cache_meta.json');
  if (!fs.existsSync(metaPath)) return null;

  const releaseLock = pinAsset(opts.frameCacheKey);
  try {
    const parsed = JSON.parse(await fs.promises.readFile(metaPath, 'utf8')) as CachedFrameSetEntry;
    if (
      parsed.algoVersion !== CINESTUDIO_EXTRACTION_ALGO_VERSION ||
      !Array.isArray(parsed.frames) ||
      parsed.frames.length === 0 ||
      Date.now() - parsed.createdAt > config.ttlMs
    ) {
      releaseLock();
      return null;
    }

    // Verify all referenced frame files actually exist and are non-empty JPEGs
    for (const f of parsed.frames) {
      const fPath = resolveCachePathSafe(dirPath, f.fileName);
      const st = await fs.promises.stat(fPath).catch(() => null);
      if (!st || st.size < 256) {
        releaseLock();
        return null;
      }
    }

    parsed.lastAccessedAt = Date.now();
    await fs.promises.writeFile(metaPath, JSON.stringify(parsed, null, 2), 'utf8').catch(() => {});
    return { dirPath, entry: parsed, releaseLock };
  } catch {
    releaseLock();
    return null;
  }
}

export async function saveCachedFrameSet(opts: {
  cacheRootDir?: string;
  frameCacheKey: string;
  sourceFramesDir: string;
  entry: Omit<CachedFrameSetEntry, 'cacheKey' | 'algoVersion' | 'createdAt' | 'lastAccessedAt'>;
}): Promise<string> {
  const config = getDefaultCineStudioCacheConfig(opts.cacheRootDir);
  const framesRoot = resolveCachePathSafe(config.rootDir, 'frames');
  await fs.promises.mkdir(framesRoot, { recursive: true });

  const finalDir = resolveCachePathSafe(config.rootDir, 'frames', opts.frameCacheKey);
  const tmpDir = resolveCachePathSafe(
    config.rootDir,
    'frames',
    `${opts.frameCacheKey}.tmp.${process.pid}.${crypto.randomBytes(4).toString('hex')}`
  );

  const releaseLock = pinAsset(opts.frameCacheKey);
  try {
    await fs.promises.mkdir(tmpDir, { recursive: true });
    for (const f of opts.entry.frames) {
      const src = path.join(opts.sourceFramesDir, f.fileName);
      const dst = resolveCachePathSafe(tmpDir, f.fileName);
      await fs.promises.copyFile(src, dst);
    }
    const fullEntry: CachedFrameSetEntry = {
      ...opts.entry,
      cacheKey: opts.frameCacheKey,
      algoVersion: CINESTUDIO_EXTRACTION_ALGO_VERSION,
      createdAt: Date.now(),
      lastAccessedAt: Date.now(),
    };
    await fs.promises.writeFile(
      path.join(tmpDir, 'cache_meta.json'),
      JSON.stringify(fullEntry, null, 2),
      'utf8'
    );
    await fs.promises.rm(finalDir, { recursive: true, force: true }).catch(() => {});
    await fs.promises.rename(tmpDir, finalDir);
    void pruneCineStudioMediaCache(config).catch(() => {});
    return finalDir;
  } catch (err) {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  } finally {
    releaseLock();
  }
}
