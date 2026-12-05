import crypto from 'crypto';
import { spawn, type ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ENV } from '../config/env.ts';
import { CHROME_UA, getPreferredUpstreamUa, resolveKnownUpstreamReferer } from '../extractors/httpHelpers.ts';
import { logger } from '../utils/logger.ts';
import { validateSafeOutboundUrl } from '../utils/ssrfGuard.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import { ensureRuntimeFfmpegBinaries, FFMPEG_BIN } from '../routes/proxies/proxyUtils.ts';
import {
  buildClipFfmpegArgs,
  buildDrawtextFilter,
  type ClipCropMode,
  type ClipInputFormat,
  detectAudioPeakEnvelope,
  detectHorizontalActionPanRatio,
  extractClipFilmstripAndPeaks,
  extractClipPosterBuffer,
  type HighlightsResolution,
  isBrowserSafeMp4Spec,
  LOGO_MARK_PATH,
  probeClipDurationSec,
  probeClipVideoSpec,
  runFfmpegClipRender,
  runFfmpegClipRenderWithTextFallback,
  runWithClipRenderQueue,
  sanitizeClipText,
} from './clipFfmpegRenderer.ts';
import { getMovieRecapFile } from './movieRecapService.ts';
import {
  enqueueServerDriveUpload,
  mirrorFileToTelegramFreeArchive,
  type ServerDriveFolderKind,
} from './serverGoogleDriveSync.ts';
import {
  buildBlurFillFilterChain,
  buildScorebugDrawtextChain,
  detectZeroAiHighlightsForFile,
  renderOptimizedGifFromFile,
  renderSmartCopyLossless,
  resolveAudioCleanFilter,
  resolveExtendedColorGradeFilter,
  resolveXfadeName,
  splitMp4IntoShortParts,
  type ExtendedStudioColorGrade,
  type ExtendedStudioTransition,
  type StudioAudioCleanPreset,
  type StudioScorebugOverlay,
  type ZeroAiHighlightCandidate,
} from './studioZeroAiEngine.ts';
import { getSharedGoalVideoFile, normalizeSafeClipId, publishSharedGoalClip } from './sharedGoalsStore.ts';
import {
  getMatchRecapVideoFile,
  getServerAutoGoalClipFile,
} from './teamAutoGoalDvrService.ts';

function resolveStudioDriveFolderKind(
  asset: Pick<StudioAssetRecord, 'kind' | 'category'>
): ServerDriveFolderKind {
  if (asset.kind === 'goal_capture') return 'goals';
  if (asset.kind === 'export') return 'studio_exports';
  const cat = String(asset.category || '').toLowerCase();
  if (cat.includes('cine') || cat.includes('serie') || cat.includes('peli')) {
    return 'movie_recaps';
  }
  return 'match_recaps';
}

const STORAGE_ROOT = process.env.CREATOR_STUDIO_DIR
  ? path.resolve(process.env.CREATOR_STUDIO_DIR)
  : path.join(os.tmpdir(), 'riffantv-creator-studio');
const ASSETS_DIR = path.resolve(STORAGE_ROOT, 'assets');
const RECORDINGS_DIR = path.resolve(STORAGE_ROOT, 'recordings');
const INDEX_FILE = path.resolve(STORAGE_ROOT, 'studio-index.json');

const STUDIO_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const MAX_STORED_ASSETS = 60;
const MAX_RECORDING_SEC = 3 * 60 * 60; // 3 hours safety cap
const INTERNAL_LIVE_PREFIXES = [
  '/api/hls-proxy',
  '/api/vod-manifest',
  '/api/dvb-live/',
  '/api/iptv/',
  '/api/providers/',
  '/api/belix/',
  '/api/ts-proxy',
  '/api/clips/',
];

export type StudioAspectRatio = '16:9' | '9:16' | '1:1';
export type StudioColorGrade = ExtendedStudioColorGrade;
export type StudioTransition = ExtendedStudioTransition;
export type StudioCropMode = 'letterbox' | 'smart_pan' | 'fill' | 'blur_fill';
export type StudioAssetKind = 'recording' | 'goal_capture' | 'export' | 'upload' | 'audio';
export type StudioClipSourceKind = 'studio' | 'shared_goal' | 'auto_goal' | 'match_recap' | 'movie_recap';
export type { StudioAudioCleanPreset, StudioScorebugOverlay, ZeroAiHighlightCandidate };

export interface StudioAssetRecord {
  id: string;
  kind: StudioAssetKind;
  title: string;
  category: string;
  aspectRatio: StudioAspectRatio;
  resolutionLabel: string;
  durationSec: number;
  sizeBytes: number;
  fileName: string;
  mimeType: string;
  hasPoster: boolean;
  createdAt: number;
  sourceMeta?: {
    channelName?: string;
    matchTitle?: string;
    clipsCount?: number;
  };
}

export interface StudioActiveRecording {
  id: string;
  title: string;
  category: string;
  channelName: string;
  status: 'recording' | 'finalizing' | 'ready' | 'error';
  startedAt: number;
  maxDurationSec: number;
  elapsedSec: number;
  bytesWritten: number;
  error?: string;
  resultAssetId?: string;
}

export interface StudioTimelineClipInput {
  sourceKind: StudioClipSourceKind;
  sourceId: string;
  partKey?: string;
  label?: string;
  inSec?: number;
  outSec?: number;
  speed?: number;
  colorGrade?: StudioColorGrade;
  overlayTitle?: string;
  subtitleText?: string;
  volume?: number;
  kenBurns?: boolean;
  fadeInSec?: number;
  fadeOutSec?: number;
}

export interface StudioProjectRenderInput {
  title: string;
  aspectRatio?: StudioAspectRatio;
  resolution?: HighlightsResolution;
  cropMode?: StudioCropMode;
  transition?: StudioTransition;
  watermark?: boolean;
  loudnorm?: boolean;
  introTitleCard?: string;
  audioTrackAssetId?: string;
  audioMixVolume?: number;
  smartCopy?: boolean;
  audioDucking?: boolean;
  audioPreset?: StudioAudioCleanPreset;
  scorebug?: StudioScorebugOverlay;
  splitPartSec?: number;
  clips: StudioTimelineClipInput[];
}

interface ActiveRecordingHandle {
  record: StudioActiveRecording;
  child: ChildProcess | null;
  tempPath: string;
  aspectRatio: StudioAspectRatio;
  stopRequested: boolean;
  maxTimer: ReturnType<typeof setTimeout> | null;
  finalizePromise: Promise<StudioAssetRecord | null> | null;
}

let assetsCache: StudioAssetRecord[] = [];
let storageReady = false;
const activeRecordings = new Map<string, ActiveRecordingHandle>();

export function isValidStudioAssetId(raw: string): boolean {
  return STUDIO_ID_RE.test(String(raw || '').trim());
}

function getLocalOrigin(): string {
  return `http://127.0.0.1:${Number(ENV.port) || 3000}`;
}

function resolveSafeAssetPath(fileName: string): string | null {
  const clean = path.basename(String(fileName || '').trim());
  if (!clean || !/^[a-zA-Z0-9._-]{3,120}$/.test(clean)) return null;
  const resolved = path.resolve(ASSETS_DIR, clean);
  if (!resolved.startsWith(ASSETS_DIR + path.sep)) return null;
  return resolved;
}

function resolveSafePosterPath(assetId: string): string | null {
  if (!isValidStudioAssetId(assetId)) return null;
  const resolved = path.resolve(ASSETS_DIR, `${assetId}.jpg`);
  if (!resolved.startsWith(ASSETS_DIR + path.sep)) return null;
  return resolved;
}

async function ensureStorage(): Promise<void> {
  if (storageReady) return;
  storageReady = true;
  try {
    await fs.promises.mkdir(ASSETS_DIR, { recursive: true });
    await fs.promises.mkdir(RECORDINGS_DIR, { recursive: true });
    if (fs.existsSync(INDEX_FILE)) {
      const raw = await fs.promises.readFile(INDEX_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        assetsCache = parsed
          .filter((item): item is StudioAssetRecord => Boolean(item && isValidStudioAssetId(item.id)))
          .slice(0, MAX_STORED_ASSETS);
      }
    }
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, 'creator_studio_storage_init_failed');
  }
}

async function persistAssetsIndex(): Promise<void> {
  await fs.promises.mkdir(ASSETS_DIR, { recursive: true });
  const sorted = [...assetsCache].sort((a, b) => b.createdAt - a.createdAt);
  const kept = sorted.slice(0, MAX_STORED_ASSETS);
  const evicted = sorted.slice(MAX_STORED_ASSETS);
  assetsCache = kept;

  for (const old of evicted) {
    const fileP = resolveSafeAssetPath(old.fileName);
    const posterP = resolveSafePosterPath(old.id);
    if (fileP) await fs.promises.rm(fileP, { force: true }).catch(() => {});
    if (posterP) await fs.promises.rm(posterP, { force: true }).catch(() => {});
  }

  const tmp = `${INDEX_FILE}.tmp`;
  await fs.promises.writeFile(tmp, JSON.stringify(kept, null, 2), 'utf8');
  await fs.promises.rename(tmp, INDEX_FILE);
}

export async function listStudioAssets(): Promise<StudioAssetRecord[]> {
  await ensureStorage();
  const valid: StudioAssetRecord[] = [];
  let changed = false;
  for (const item of assetsCache) {
    const p = resolveSafeAssetPath(item.fileName);
    if (p && fs.existsSync(p)) {
      valid.push(item);
    } else {
      changed = true;
    }
  }
  if (changed) {
    assetsCache = valid;
    await persistAssetsIndex().catch(() => {});
  }
  return valid.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getStudioAssetRecord(assetId: string): Promise<StudioAssetRecord | null> {
  if (!isValidStudioAssetId(assetId)) return null;
  const list = await listStudioAssets();
  return list.find((a) => a.id === assetId) || null;
}

export async function getStudioAssetFile(
  assetId: string
): Promise<{ record: StudioAssetRecord; filePath: string } | null> {
  const rec = await getStudioAssetRecord(assetId);
  if (!rec) return null;
  const filePath = resolveSafeAssetPath(rec.fileName);
  if (!filePath || !fs.existsSync(filePath)) return null;
  return { record: rec, filePath };
}

export async function getStudioAssetPosterFile(assetId: string): Promise<string | null> {
  const rec = await getStudioAssetRecord(assetId);
  if (!rec || !rec.hasPoster) return null;
  const posterPath = resolveSafePosterPath(rec.id);
  if (!posterPath || !fs.existsSync(posterPath)) return null;
  return posterPath;
}

export async function deleteStudioAsset(assetId: string): Promise<boolean> {
  await ensureStorage();
  const idx = assetsCache.findIndex((a) => a.id === assetId);
  if (idx < 0) return false;
  const [removed] = assetsCache.splice(idx, 1);
  const fp = resolveSafeAssetPath(removed.fileName);
  const pp = resolveSafePosterPath(removed.id);
  if (fp) await fs.promises.rm(fp, { force: true }).catch(() => {});
  if (pp) await fs.promises.rm(pp, { force: true }).catch(() => {});
  await persistAssetsIndex().catch(() => {});
  return true;
}

export async function resolveStudioStreamSource(
  rawStreamUrl: string,
  opts?: { allowLoopbackForTest?: boolean }
): Promise<{
  ffmpegUrl: string;
  headersArgs: string[];
  fetchHeaders: Record<string, string>;
  isLocal: boolean;
}> {
  const clean = String(rawStreamUrl || '').trim();
  if (!clean) {
    throw new Error('URL de transmisión requerida.');
  }

  if (clean.startsWith('/api/')) {
    const allowedInternal = INTERNAL_LIVE_PREFIXES.some((prefix) => clean.startsWith(prefix));
    if (!allowedInternal) {
      throw new Error('Ruta interna no válida para captura de vídeo.');
    }
    let targetPath = clean;
    if (
      (targetPath.includes('/api/providers/vod/') || targetPath.includes('/api/providers/series-stream/')) &&
      !targetPath.includes('raw=1')
    ) {
      targetPath += targetPath.includes('?') ? '&raw=1' : '?raw=1';
    }
    return {
      ffmpegUrl: `${getLocalOrigin()}${targetPath}`,
      headersArgs: ['-user_agent', CHROME_UA],
      fetchHeaders: { 'User-Agent': CHROME_UA, Accept: '*/*' },
      isLocal: true,
    };
  }

  if (opts?.allowLoopbackForTest && (process.env.VITEST || process.env.NODE_ENV === 'test')) {
    const parsed = new URL(clean);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    ) {
      return {
        ffmpegUrl: parsed.href,
        headersArgs: ['-user_agent', CHROME_UA],
        fetchHeaders: { 'User-Agent': CHROME_UA, Accept: '*/*' },
        isLocal: true,
      };
    }
  }

  const ssrf = await validateSafeOutboundUrl(clean);
  if (!ssrf.safe) {
    throw new Error(`URL bloqueada por seguridad: ${ssrf.reason}`);
  }
  const ref = resolveKnownUpstreamReferer(ssrf.url.href) || `${ssrf.url.origin}/`;
  const ua = getPreferredUpstreamUa(ssrf.url.href);
  return {
    ffmpegUrl: ssrf.url.href,
    headersArgs: ['-user_agent', ua, '-headers', `Referer: ${ref}\r\n`],
    fetchHeaders: { 'User-Agent': ua, Referer: ref, Accept: '*/*' },
    isLocal: false,
  };
}

export function listActiveStudioRecordings(): StudioActiveRecording[] {
  const now = Date.now();
  const list: StudioActiveRecording[] = [];
  for (const handle of activeRecordings.values()) {
    let bytesWritten = handle.record.bytesWritten;
    try {
      if (fs.existsSync(handle.tempPath)) {
        bytesWritten = fs.statSync(handle.tempPath).size;
      }
    } catch {
      // ignore stat race
    }
    const elapsedSec =
      handle.record.status === 'recording'
        ? Math.max(0, Math.round((now - handle.record.startedAt) / 1000))
        : handle.record.elapsedSec;
    list.push({
      ...handle.record,
      elapsedSec,
      bytesWritten,
    });
  }
  return list.sort((a, b) => b.startedAt - a.startedAt);
}

async function finalizeRecordingToAsset(handle: ActiveRecordingHandle): Promise<StudioAssetRecord | null> {
  if (handle.finalizePromise) return handle.finalizePromise;
  handle.finalizePromise = (async () => {
    handle.record.status = 'finalizing';
    if (handle.maxTimer) {
      clearTimeout(handle.maxTimer);
      handle.maxTimer = null;
    }

    const assetId = `rec_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    const outFileName = `${assetId}.mp4`;
    const outPath = resolveSafeAssetPath(outFileName)!;
    const posterPath = resolveSafePosterPath(assetId)!;

    try {
      await ensureStorage();
      if (!fs.existsSync(handle.tempPath) || fs.statSync(handle.tempPath).size < 8192) {
        throw new Error('La grabación no capturó suficientes datos de vídeo.');
      }

      const spec = await probeClipVideoSpec(handle.tempPath);
      const targetDims = resolveStudioExportDimensions(
        handle.aspectRatio,
        handle.aspectRatio === '9:16' ? '576p' : handle.aspectRatio === '1:1' ? '720p' : '576p'
      );
      const canCopy =
        handle.aspectRatio === '16:9' &&
        isBrowserSafeMp4Spec(spec, { requireSquareSar: true }) &&
        Boolean(spec && spec.width >= spec.height);

      if (canCopy) {
        try {
          await runFfmpegClipRender(
            [
              '-y',
              '-i',
              handle.tempPath,
              '-map',
              '0:v:0',
              '-map',
              '0:a:0?',
              '-c',
              'copy',
              '-movflags',
              '+faststart',
              outPath,
            ],
            60_000
          );
          const copiedSpec = await probeClipVideoSpec(outPath);
          const copiedDur = await probeClipDurationSec(outPath);
          if (
            !isBrowserSafeMp4Spec(copiedSpec, { requireSquareSar: true }) ||
            !copiedDur ||
            copiedDur < 0.5
          ) {
            await fs.promises.rm(outPath, { force: true }).catch(() => {});
          }
        } catch {
          await fs.promises.rm(outPath, { force: true }).catch(() => {});
        }
      }

      if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 8192) {
        const vfNorm = `scale=${targetDims.width}:${targetDims.height}:flags=fast_bilinear:force_original_aspect_ratio=decrease,pad=${targetDims.width}:${targetDims.height}:(ow-iw)/2:(oh-ih)/2:color=#06080F,fps=30,format=yuv420p,setsar=1`;
        const args = [
          '-y',
          '-threads',
          '2',
          '-i',
          handle.tempPath,
          '-map',
          '0:v:0',
          '-vf',
          vfNorm,
          ...(spec?.hasAudio
            ? ['-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0,aformat=sample_rates=44100:channel_layouts=stereo', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2']
            : ['-an']),
          '-c:v',
          'libx264',
          '-profile:v',
          'high',
          '-level:v',
          '4.1',
          '-preset',
          'ultrafast',
          '-crf',
          '22',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          outPath,
        ];
        await runWithClipRenderQueue(() => runFfmpegClipRender(args, 180_000));
      }

      const [finalSpec, dur] = await Promise.all([
        probeClipVideoSpec(outPath),
        probeClipDurationSec(outPath),
      ]);
      if (!isBrowserSafeMp4Spec(finalSpec) || !dur || dur < 0.5) {
        throw new Error('El vídeo grabado no generó un MP4 compatible.');
      }
      const posterBuf = await extractClipPosterBuffer(outPath, posterPath, dur);
      const stat = fs.statSync(outPath);

      const newAsset: StudioAssetRecord = {
        id: assetId,
        kind: 'recording',
        title: handle.record.title,
        category: handle.record.category,
        aspectRatio: handle.aspectRatio,
        resolutionLabel:
          handle.aspectRatio === '9:16'
            ? `${targetDims.width}x${targetDims.height}`
            : finalSpec?.height
              ? `${finalSpec.height}p`
              : 'HD',
        durationSec: Math.max(1, Math.round(dur)),
        sizeBytes: stat.size,
        fileName: outFileName,
        mimeType: 'video/mp4',
        hasPoster: Boolean(posterBuf),
        createdAt: Date.now(),
        sourceMeta: {
          channelName: handle.record.channelName,
        },
      };

      assetsCache.unshift(newAsset);
      await persistAssetsIndex();
      handle.record.status = 'ready';
      handle.record.resultAssetId = assetId;
      handle.record.bytesWritten = stat.size;
      void enqueueServerDriveUpload({
        riffanRefId: `studio_${newAsset.id}`,
        filePath: outPath,
        fileName: newAsset.fileName,
        title: newAsset.title,
        folderKind: resolveStudioDriveFolderKind(newAsset),
        mimeType: newAsset.mimeType,
      });
      return newAsset;
    } catch (err) {
      handle.record.status = 'error';
      handle.record.error = (err as Error)?.message || 'Error al finalizar la grabación.';
      logger.warn({ err: handle.record.error, recordingId: handle.record.id }, 'studio_recording_finalize_failed');
      return null;
    } finally {
      await fs.promises.rm(handle.tempPath, { force: true }).catch(() => {});
      setTimeout(() => {
        activeRecordings.delete(handle.record.id);
      }, 25_000).unref?.();
    }
  })();
  return handle.finalizePromise;
}

export async function startLiveStudioRecording(params: {
  streamUrl: string;
  title: string;
  channelName?: string;
  category?: string;
  maxDurationSec?: number;
  aspectRatio?: StudioAspectRatio;
}): Promise<StudioActiveRecording> {
  await ensureStorage();
  const activeCount = Array.from(activeRecordings.values()).filter(
    (h) => h.record.status === 'recording'
  ).length;
  if (activeCount >= 2) {
    throw new Error('Ya tienes 2 grabaciones simultáneas activas. Detén una antes de iniciar otra.');
  }

  const resolved = await resolveStudioStreamSource(params.streamUrl);
  const recId = `dvr_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const tempPath = path.resolve(RECORDINGS_DIR, `${recId}.mkv`);
  const maxDurationSec = Math.max(
    15,
    Math.min(MAX_RECORDING_SEC, Math.round(Number(params.maxDurationSec) || 5400))
  );

  const record: StudioActiveRecording = {
    id: recId,
    title: sanitizeClipText(params.title || 'Grabación en Directo', 64) || 'Grabación en Directo',
    category: sanitizeClipText(params.category || 'directo', 32) || 'directo',
    channelName: sanitizeClipText(params.channelName || params.title || 'Señal TV', 48),
    status: 'recording',
    startedAt: Date.now(),
    maxDurationSec,
    elapsedSec: 0,
    bytesWritten: 0,
  };

  const ffArgs = [
    '-y',
    '-loglevel',
    'warning',
    '-err_detect',
    'ignore_err',
    ...(resolved.isLocal
      ? []
      : [...resolved.headersArgs, '-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '4']),
    '-i',
    resolved.ffmpegUrl,
    '-t',
    String(maxDurationSec),
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-ignore_unknown',
    '-dn',
    '-sn',
    '-avoid_negative_ts',
    'make_zero',
    '-c',
    'copy',
    '-f',
    'matroska',
    tempPath,
  ];

  if (!FFMPEG_BIN.includes('/')) {
    await ensureRuntimeFfmpegBinaries();
  }
  const child = spawn(FFMPEG_BIN, ffArgs, {
    stdio: ['pipe', 'ignore', 'pipe'],
  });

  let stderrTail = '';
  child.stderr?.on('data', (chunk: Buffer) => {
    stderrTail += chunk.toString('utf8');
    if (stderrTail.length > 1500) stderrTail = stderrTail.slice(-1500);
  });

  const handle: ActiveRecordingHandle = {
    record,
    child,
    tempPath,
    aspectRatio: params.aspectRatio === '9:16' || params.aspectRatio === '1:1' ? params.aspectRatio : '16:9',
    stopRequested: false,
    maxTimer: null,
    finalizePromise: null,
  };
  activeRecordings.set(recId, handle);

  handle.maxTimer = setTimeout(() => {
    void stopLiveStudioRecording(recId);
  }, (maxDurationSec + 10) * 1000);
  handle.maxTimer.unref?.();

  child.on('close', (code) => {
    handle.child = null;
    handle.record.elapsedSec = Math.max(1, Math.round((Date.now() - handle.record.startedAt) / 1000));
    if (!handle.stopRequested && code !== 0 && (!fs.existsSync(tempPath) || fs.statSync(tempPath).size < 8192)) {
      handle.record.status = 'error';
      handle.record.error = stderrTail.trim().slice(-200) || 'La señal se desconectó al iniciar la grabación.';
      void fs.promises.rm(tempPath, { force: true }).catch(() => {});
      setTimeout(() => activeRecordings.delete(recId), 20_000).unref?.();
      return;
    }
    void finalizeRecordingToAsset(handle);
  });

  child.on('error', (err) => {
    handle.record.status = 'error';
    handle.record.error = err.message || 'No se pudo arrancar FFmpeg para grabar.';
    void fs.promises.rm(tempPath, { force: true }).catch(() => {});
  });

  return { ...record };
}

export async function stopLiveStudioRecording(recordingId: string): Promise<{
  recording: StudioActiveRecording;
  asset: StudioAssetRecord | null;
} | null> {
  const handle = activeRecordings.get(recordingId);
  if (!handle) return null;
  handle.stopRequested = true;
  handle.record.elapsedSec = Math.max(1, Math.round((Date.now() - handle.record.startedAt) / 1000));

  if (handle.child) {
    const waitClose = new Promise<void>((resolve) => {
      const done = () => resolve();
      handle.child?.once('close', done);
      setTimeout(() => {
        try {
          handle.child?.kill('SIGKILL');
        } catch {
          // ignore
        }
        resolve();
      }, 6500);
    });
    try {
      handle.child.stdin?.write('q\n');
    } catch {
      // ignore stdin write failure
    }
    try {
      handle.child.kill('SIGINT');
    } catch {
      // ignore
    }
    await waitClose;
  }

  const asset = await finalizeRecordingToAsset(handle);
  return {
    recording: { ...handle.record },
    asset,
  };
}

export function shutdownAllStudioRecordings(): void {
  for (const handle of activeRecordings.values()) {
    handle.stopRequested = true;
    if (handle.maxTimer) clearTimeout(handle.maxTimer);
    try {
      handle.child?.kill('SIGKILL');
    } catch {
      // ignore
    }
  }
  activeRecordings.clear();
}

async function fetchTextSafe(url: string, headers: Record<string, string>, isLocal: boolean) {
  if (!isLocal) {
    const check = await validateSafeOutboundUrl(url).catch(() => ({ safe: false as const }));
    if (check.safe) {
      const r = await streamingFetch(check.url.href, { headers, timeoutMs: 4500 });
      if (!r.ok) return null;
      return { text: await r.text(), finalUrl: r.url || check.url.href };
    }
  }
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(4500) });
  if (!r.ok) return null;
  return { text: await r.text(), finalUrl: r.url || url };
}

async function fetchBinarySafe(url: string, headers: Record<string, string>, isLocal: boolean) {
  if (!isLocal) {
    const check = await validateSafeOutboundUrl(url).catch(() => ({ safe: false as const }));
    if (check.safe) {
      const r = await streamingFetch(check.url.href, { headers, timeoutMs: 6500 });
      if (!r.ok) return null;
      const ab = await r.arrayBuffer();
      if (ab.byteLength === 0 || ab.byteLength > 14 * 1024 * 1024) return null;
      return Buffer.from(ab);
    }
  }
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(6500) });
  if (!r.ok) return null;
  const ab = await r.arrayBuffer();
  if (ab.byteLength === 0 || ab.byteLength > 14 * 1024 * 1024) return null;
  return Buffer.from(ab);
}

async function downloadHlsTailForStudio(
  streamUrl: string,
  targetDurationSec: number
): Promise<{ buffer: Buffer; inputFormat: ClipInputFormat } | null> {
  const resolved = await resolveStudioStreamSource(streamUrl);
  let curUrl = resolved.ffmpegUrl;
  let playlistRes = await fetchTextSafe(curUrl, resolved.fetchHeaders, resolved.isLocal);
  if (!playlistRes || !playlistRes.text.includes('#EXTM3U')) return null;

  if (playlistRes.text.includes('#EXT-X-STREAM-INF')) {
    const lines = playlistRes.text.split(/\r?\n/).map((l) => l.trim());
    let bestUrl: string | null = null;
    let bestBw = -1;
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].startsWith('#EXT-X-STREAM-INF:')) {
        const bwMatch = lines[i].match(/BANDWIDTH=(\d+)/i);
        const bw = bwMatch ? Number(bwMatch[1]) : 1_000_000;
        const nextLine = lines[i + 1];
        if (nextLine && !nextLine.startsWith('#')) {
          const cand = new URL(nextLine, playlistRes.finalUrl).href;
          if ((bw > bestBw && bw <= 6_500_000) || !bestUrl) {
            bestBw = bw;
            bestUrl = cand;
          }
        }
      }
    }
    if (!bestUrl) return null;
    curUrl = bestUrl;
    playlistRes = await fetchTextSafe(
      curUrl,
      resolved.fetchHeaders,
      curUrl.startsWith(getLocalOrigin())
    );
    if (!playlistRes || !playlistRes.text.includes('#EXTM3U')) return null;
  }

  if (/#EXT-X-KEY:/i.test(playlistRes.text)) return null;

  const lines = playlistRes.text.split(/\r?\n/).map((l) => l.trim());
  let initUrl: string | null = null;
  const segs: Array<{ url: string; dur: number }> = [];
  let pendingDur = 4;
  for (const line of lines) {
    if (!line) continue;
    if (line.startsWith('#EXT-X-MAP:')) {
      const m = line.match(/URI="([^"]+)"/i);
      if (m?.[1]) initUrl = new URL(m[1], playlistRes.finalUrl).href;
    } else if (line.startsWith('#EXTINF:')) {
      const m = line.match(/#EXTINF:([0-9.]+)/i);
      pendingDur = m ? Math.max(0.5, Number(m[1])) : 4;
    } else if (!line.startsWith('#')) {
      segs.push({ url: new URL(line, playlistRes.finalUrl).href, dur: pendingDur });
      pendingDur = 4;
    }
  }
  if (segs.length === 0) return null;

  const chosenSegs: Array<{ url: string; dur: number }> = [];
  let accDur = 0;
  for (let i = segs.length - 1; i >= 0; i -= 1) {
    chosenSegs.unshift(segs[i]);
    accDur += segs[i].dur;
    if (accDur >= targetDurationSec) break;
  }

  const initBuf = initUrl
    ? await fetchBinarySafe(initUrl, resolved.fetchHeaders, initUrl.startsWith(getLocalOrigin()))
    : null;
  const segBuffers = await Promise.all(
    chosenSegs.map((s) =>
      fetchBinarySafe(s.url, resolved.fetchHeaders, s.url.startsWith(getLocalOrigin()))
    )
  );
  const parts: Buffer[] = [];
  if (initBuf && initBuf.length > 0) parts.push(initBuf);
  let valid = 0;
  for (const b of segBuffers) {
    if (b && b.length > 512) {
      parts.push(b);
      valid += 1;
    }
  }
  if (valid === 0) return null;
  const combined = Buffer.concat(parts);
  const isTs = !initBuf && combined.length > 4 && combined[0] === 0x47;
  return { buffer: combined, inputFormat: isTs ? 'ts' : 'fmp4' };
}

async function captureDirectStreamTailToFile(params: {
  streamUrl: string;
  fetchWindowSec: number;
  outPath: string;
  allowLoopbackForTest?: boolean;
}): Promise<boolean> {
  const resolved = await resolveStudioStreamSource(params.streamUrl, {
    allowLoopbackForTest: params.allowLoopbackForTest,
  });
  const captureSec = Math.max(8, Math.min(96, Math.round(params.fetchWindowSec)));
  const args: string[] = [
    '-y',
    '-loglevel',
    'error',
    '-err_detect',
    'ignore_err',
    ...(resolved.isLocal
      ? []
      : [
          ...resolved.headersArgs,
          '-reconnect',
          '1',
          '-reconnect_streamed',
          '1',
          '-reconnect_delay_max',
          '3',
        ]),
    '-i',
    resolved.ffmpegUrl,
    '-t',
    String(captureSec),
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-ignore_unknown',
    '-dn',
    '-sn',
    '-avoid_negative_ts',
    'make_zero',
    '-c',
    'copy',
    '-f',
    'matroska',
    params.outPath,
  ];
  try {
    await runFfmpegClipRender(args, 32_000);
    return fs.existsSync(params.outPath) && fs.statSync(params.outPath).size >= 4096;
  } catch {
    return false;
  }
}

export async function captureLiveMomentToStudio(params: {
  streamUrl: string;
  durationSec?: number;
  aspectRatio?: '16:9' | '9:16';
  cropMode?: ClipCropMode;
  title?: string;
  scoreLabel?: string;
  channelName?: string;
  autoCenterAudio?: boolean;
  allowLoopbackForTest?: boolean;
}): Promise<StudioAssetRecord> {
  await ensureStorage();
  const targetDuration = Math.max(10, Math.min(90, Math.round(Number(params.durationSec) || 28)));
  const aspect = params.aspectRatio === '9:16' ? '9:16' : '16:9';
  const cropMode: ClipCropMode = params.cropMode === 'smart_pan' ? 'smart_pan' : 'letterbox';
  const title = sanitizeClipText(params.title || 'Captura en Vivo · Studio', 52);
  const scoreLabel = sanitizeClipText(params.scoreLabel || '', 24);
  const hasLogoMark = fs.existsSync(LOGO_MARK_PATH);

  const fetchWindow = params.autoCenterAudio !== false ? Math.min(96, targetDuration + 24) : targetDuration;
  const assetId = `cap_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const jobDir = path.join(os.tmpdir(), `riffan-studio-cap-${crypto.randomUUID()}`);
  const outFileName = `${assetId}.mp4`;
  const outputPath = resolveSafeAssetPath(outFileName)!;
  const posterPath = resolveSafePosterPath(assetId)!;

  try {
    await fs.promises.mkdir(jobDir, { recursive: true });

    let inputFormat: ClipInputFormat = 'ts';
    let inputPath = path.join(jobDir, 'input.ts');
    const tail = await downloadHlsTailForStudio(params.streamUrl, fetchWindow).catch(() => null);
    if (tail && tail.buffer.length >= 2048) {
      inputFormat = tail.inputFormat;
      inputPath = path.join(jobDir, `input.${tail.inputFormat === 'ts' ? 'ts' : 'mp4'}`);
      await fs.promises.writeFile(inputPath, tail.buffer);
    } else {
      inputFormat = 'mp4';
      inputPath = path.join(jobDir, 'input.mkv');
      const okDirect = await captureDirectStreamTailToFile({
        streamUrl: params.streamUrl,
        fetchWindowSec: fetchWindow,
        outPath: inputPath,
        allowLoopbackForTest: params.allowLoopbackForTest,
      });
      if (!okDirect) {
        throw new Error(
          'No se pudo capturar vídeo de esta señal (HLS cifrado o flujo directo no accesible).'
        );
      }
    }

    let startOffsetSec: number | null = null;
    if (params.autoCenterAudio !== false) {
      const peakInfo = await detectAudioPeakEnvelope(inputPath, inputFormat).catch(() => ({
        peakSec: null,
        peaks: [],
        durationSec: 0,
      }));
      if (peakInfo.peakSec !== null && peakInfo.durationSec > targetDuration + 3) {
        startOffsetSec = Math.max(
          0,
          Math.min(
            peakInfo.durationSec - targetDuration,
            Math.round(peakInfo.peakSec - targetDuration * 0.65)
          )
        );
      }
    }

    const panRatio =
      aspect === '9:16' && cropMode === 'smart_pan'
        ? await detectHorizontalActionPanRatio(inputPath, inputFormat).catch(() => 0.5)
        : 0.5;

    await runWithClipRenderQueue(async () => {
      const args = buildClipFfmpegArgs({
        inputPath,
        inputFormat,
        outputPath,
        aspect,
        cropMode,
        panRatio,
        alreadyWatermarked: false,
        hasLogoMark,
        clipTitle: title,
        scoreLabel,
        sseofSec: startOffsetSec === null ? targetDuration : null,
        startOffsetSec,
        durationSec: targetDuration,
        loudnorm: true,
      });
      await runFfmpegClipRenderWithTextFallback(args);
    }, { priority: 'interactive' });

    const [outSpec, dur] = await Promise.all([
      probeClipVideoSpec(outputPath),
      probeClipDurationSec(outputPath),
    ]);
    if (!isBrowserSafeMp4Spec(outSpec) || !dur || dur < 1) {
      await fs.promises.rm(outputPath, { force: true }).catch(() => {});
      throw new Error('La captura no generó un MP4 compatible (H.264 + AAC).');
    }
    const posterBuf = await extractClipPosterBuffer(outputPath, posterPath, dur, 14);
    const stat = fs.statSync(outputPath);

    const record: StudioAssetRecord = {
      id: assetId,
      kind: 'goal_capture',
      title,
      category: 'captura',
      aspectRatio: aspect,
      resolutionLabel: aspect === '9:16' ? '576x1024' : '576p',
      durationSec: Math.max(1, Math.round(dur)),
      sizeBytes: stat.size,
      fileName: outFileName,
      mimeType: 'video/mp4',
      hasPoster: Boolean(posterBuf),
      createdAt: Date.now(),
      sourceMeta: {
        channelName: params.channelName,
      },
    };
    assetsCache.unshift(record);
    await persistAssetsIndex();
    void enqueueServerDriveUpload({
      riffanRefId: `studio_${record.id}`,
      filePath: outputPath,
      fileName: record.fileName,
      title: record.title,
      folderKind: resolveStudioDriveFolderKind(record),
      mimeType: record.mimeType,
    });
    return record;
  } finally {
    await fs.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function importVodClipToStudio(params: {
  streamUrl: string;
  title: string;
  startSec?: number;
  durationSec?: number;
  aspectRatio?: '16:9' | '9:16';
  cropMode?: ClipCropMode;
  category?: string;
  allowLoopbackForTest?: boolean;
}): Promise<StudioAssetRecord> {
  await ensureStorage();
  const resolved = await resolveStudioStreamSource(params.streamUrl, {
    allowLoopbackForTest: params.allowLoopbackForTest,
  });
  const startSec = Math.max(0, Math.round(Number(params.startSec) || 60));
  const durationSec = Math.max(10, Math.min(90, Math.round(Number(params.durationSec) || 35)));
  const aspect: '16:9' | '9:16' = params.aspectRatio === '9:16' ? '9:16' : '16:9';
  const cropMode: ClipCropMode = params.cropMode === 'smart_pan' ? 'smart_pan' : 'letterbox';
  const title = sanitizeClipText(params.title || 'Escena Cine/Series · Studio', 56);
  const category = sanitizeClipText(params.category || 'cine', 32) || 'cine';
  const hasLogoMark = fs.existsSync(LOGO_MARK_PATH);

  const assetId = `vod_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const outFileName = `${assetId}.mp4`;
  const outputPath = resolveSafeAssetPath(outFileName)!;
  const posterPath = resolveSafePosterPath(assetId)!;
  const jobDir = path.join(os.tmpdir(), `riffan-studio-vod-${crypto.randomUUID()}`);

  try {
    await fs.promises.mkdir(jobDir, { recursive: true });
    const rawTrimmedPath = path.join(jobDir, 'vod_raw.mkv');

    const pullArgs = [
      '-y',
      '-loglevel',
      'error',
      '-err_detect',
      'ignore_err',
      ...(resolved.isLocal
        ? []
        : [
            ...resolved.headersArgs,
            '-reconnect',
            '1',
            '-reconnect_streamed',
            '1',
            '-reconnect_delay_max',
            '3',
          ]),
      '-ss',
      String(startSec),
      '-i',
      resolved.ffmpegUrl,
      '-t',
      String(durationSec),
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-ignore_unknown',
      '-dn',
      '-sn',
      '-c',
      'copy',
      '-f',
      'matroska',
      rawTrimmedPath,
    ];
    await runFfmpegClipRender(pullArgs, 75_000).catch(async () => {
      if (startSec > 0) {
        const retryArgs = [
          '-y',
          '-loglevel',
          'error',
          ...(resolved.isLocal ? [] : [...resolved.headersArgs, '-reconnect', '1', '-reconnect_streamed', '1']),
          '-i',
          resolved.ffmpegUrl,
          '-t',
          String(durationSec),
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          '-dn',
          '-sn',
          '-c',
          'copy',
          '-f',
          'matroska',
          rawTrimmedPath,
        ];
        await runFfmpegClipRender(retryArgs, 75_000);
      } else {
        throw new Error('No se pudo extraer la escena desde el servidor VOD.');
      }
    });

    if (!fs.existsSync(rawTrimmedPath) || fs.statSync(rawTrimmedPath).size < 8192) {
      throw new Error('No se pudieron descargar datos de vídeo desde esta película/serie.');
    }

    const panRatio =
      aspect === '9:16' && cropMode === 'smart_pan'
        ? await detectHorizontalActionPanRatio(rawTrimmedPath, 'mp4').catch(() => 0.5)
        : 0.5;

    await runWithClipRenderQueue(async () => {
      const renderArgs = buildClipFfmpegArgs({
        inputPath: rawTrimmedPath,
        inputFormat: 'mp4',
        outputPath,
        aspect,
        cropMode,
        panRatio,
        alreadyWatermarked: false,
        hasLogoMark,
        clipTitle: title,
        scoreLabel: '',
        sseofSec: null,
        startOffsetSec: 0,
        durationSec,
        loudnorm: true,
      });
      await runFfmpegClipRenderWithTextFallback(renderArgs, 90_000);
    }, { priority: 'interactive' });

    const [outSpec, dur] = await Promise.all([
      probeClipVideoSpec(outputPath),
      probeClipDurationSec(outputPath),
    ]);
    if (!isBrowserSafeMp4Spec(outSpec) || !dur || dur < 1) {
      await fs.promises.rm(outputPath, { force: true }).catch(() => {});
      throw new Error('La escena importada no generó un MP4 compatible.');
    }

    const posterBuf = await extractClipPosterBuffer(outputPath, posterPath, dur, Math.min(8, dur * 0.4));
    const stat = fs.statSync(outputPath);

    const record: StudioAssetRecord = {
      id: assetId,
      kind: 'upload',
      title,
      category,
      aspectRatio: aspect,
      resolutionLabel: aspect === '9:16' ? '576x1024' : '576p',
      durationSec: Math.max(1, Math.round(dur)),
      sizeBytes: stat.size,
      fileName: outFileName,
      mimeType: 'video/mp4',
      hasPoster: Boolean(posterBuf),
      createdAt: Date.now(),
      sourceMeta: { channelName: 'Cine / Series' },
    };
    assetsCache.unshift(record);
    await persistAssetsIndex();
    return record;
  } finally {
    await fs.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function saveUploadedStudioAsset(params: {
  buffer: Buffer;
  title: string;
  mimeType: string;
  originalExt?: string;
}): Promise<StudioAssetRecord> {
  await ensureStorage();
  if (!params.buffer || params.buffer.length < 512) {
    throw new Error('Archivo vacío o demasiado pequeño.');
  }
  const isAudio = params.mimeType.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg)$/i.test(params.originalExt || '');
  const assetId = `${isAudio ? 'aud' : 'upl'}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;

  if (isAudio) {
    const extMatch = (params.originalExt || '').match(/^\.?([a-z0-9]{2,5})$/i);
    const safeExt = extMatch ? extMatch[1].toLowerCase() : 'mp3';
    const fileName = `${assetId}.${safeExt}`;
    const outPath = resolveSafeAssetPath(fileName)!;
    await fs.promises.writeFile(outPath, params.buffer);
    const dur = (await probeClipDurationSec(outPath)) || 30;
    const record: StudioAssetRecord = {
      id: assetId,
      kind: 'audio',
      title: sanitizeClipText(params.title || 'Pista de Audio', 56),
      category: 'audio',
      aspectRatio: '16:9',
      resolutionLabel: 'AUDIO',
      durationSec: Math.max(1, Math.round(dur)),
      sizeBytes: params.buffer.length,
      fileName,
      mimeType: params.mimeType || 'audio/mpeg',
      hasPoster: false,
      createdAt: Date.now(),
    };
    assetsCache.unshift(record);
    await persistAssetsIndex();
    return record;
  }

  const jobDir = path.join(os.tmpdir(), `riffan-studio-upl-${crypto.randomUUID()}`);
  const tempIn = path.join(jobDir, 'upload_input');
  const fileName = `${assetId}.mp4`;
  const outPath = resolveSafeAssetPath(fileName)!;
  const posterPath = resolveSafePosterPath(assetId)!;

  try {
    await fs.promises.mkdir(jobDir, { recursive: true });
    await fs.promises.writeFile(tempIn, params.buffer);
    const spec = await probeClipVideoSpec(tempIn);
    const isDirectSafeMp4 =
      params.mimeType.includes('mp4') &&
      isBrowserSafeMp4Spec(spec, { requireSquareSar: true });

    if (isDirectSafeMp4) {
      try {
        await runFfmpegClipRender(
          [
            '-y',
            '-i',
            tempIn,
            '-map',
            '0:v:0',
            '-map',
            '0:a:0?',
            '-c',
            'copy',
            '-movflags',
            '+faststart',
            outPath,
          ],
          45_000
        );
        const copiedSpec = await probeClipVideoSpec(outPath);
        if (!isBrowserSafeMp4Spec(copiedSpec, { requireSquareSar: true })) {
          await fs.promises.rm(outPath, { force: true }).catch(() => {});
        }
      } catch {
        await fs.promises.rm(outPath, { force: true }).catch(() => {});
      }
    }

    if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 512) {
      await runWithClipRenderQueue(() =>
        runFfmpegClipRender(
          [
            '-y',
            '-threads',
            '2',
            '-i',
            tempIn,
            '-map',
            '0:v:0',
            '-vf',
            'scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=30,format=yuv420p,setsar=1',
            ...(spec?.hasAudio
              ? ['-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0,aformat=sample_rates=44100:channel_layouts=stereo', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2']
              : ['-an']),
            '-c:v',
            'libx264',
            '-profile:v',
            'high',
            '-level:v',
            '4.1',
            '-preset',
            'ultrafast',
            '-crf',
            '22',
            '-pix_fmt',
            'yuv420p',
            '-movflags',
            '+faststart',
            outPath,
          ],
          150_000
        )
      );
    }

    const [finalSpec, dur] = await Promise.all([
      probeClipVideoSpec(outPath),
      probeClipDurationSec(outPath),
    ]);
    if (!isBrowserSafeMp4Spec(finalSpec) || !dur || dur < 0.3) {
      await fs.promises.rm(outPath, { force: true }).catch(() => {});
      throw new Error('El vídeo subido no pudo convertirse a formato MP4 compatible (H.264/AAC).');
    }
    const posterBuf = await extractClipPosterBuffer(outPath, posterPath, dur);
    const stat = fs.statSync(outPath);
    const aspectRatio: StudioAspectRatio =
      finalSpec && finalSpec.height > finalSpec.width
        ? '9:16'
        : finalSpec && Math.abs(finalSpec.width - finalSpec.height) < 16
        ? '1:1'
        : '16:9';

    const record: StudioAssetRecord = {
      id: assetId,
      kind: 'upload',
      title: sanitizeClipText(params.title || 'Archivo Subido', 56),
      category: 'subido',
      aspectRatio,
      resolutionLabel: finalSpec?.height ? `${finalSpec.height}p` : 'HD',
      durationSec: Math.max(1, Math.round(dur)),
      sizeBytes: stat.size,
      fileName,
      mimeType: 'video/mp4',
      hasPoster: Boolean(posterBuf),
      createdAt: Date.now(),
    };
    assetsCache.unshift(record);
    await persistAssetsIndex();
    return record;
  } finally {
    await fs.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function resolveClipSourceFilePath(input: {
  sourceKind: StudioClipSourceKind;
  sourceId: string;
  partKey?: string;
}): Promise<string | null> {
  if (input.sourceKind === 'studio') {
    const found = await getStudioAssetFile(input.sourceId);
    return found && found.record.kind !== 'audio' ? found.filePath : null;
  }
  if (input.sourceKind === 'shared_goal') {
    const safe = normalizeSafeClipId(input.sourceId);
    return safe ? getSharedGoalVideoFile(safe) : null;
  }
  if (input.sourceKind === 'auto_goal') {
    const safe = normalizeSafeClipId(input.sourceId);
    return safe ? getServerAutoGoalClipFile(safe) : null;
  }
  if (input.sourceKind === 'match_recap') {
    const safe = normalizeSafeClipId(input.sourceId);
    return safe ? getMatchRecapVideoFile(safe) : null;
  }
  if (input.sourceKind === 'movie_recap') {
    const partKey = input.partKey || 'master';
    const found = await getMovieRecapFile(input.sourceId, partKey);
    return found ? found.filePath : null;
  }
  return null;
}

export function mapThumbnailsWithTimestamps(
  urls: string[],
  durationSec: number
): Array<{ timeSec: number; dataUrl: string }> {
  const safeUrls = Array.isArray(urls) ? urls.filter(Boolean) : [];
  if (safeUrls.length === 0) return [];
  const safeDur = Math.max(1, Number(durationSec) || 1);
  const step = safeDur / safeUrls.length;
  return safeUrls.map((dataUrl, i) => ({
    timeSec: Number(((i + 0.5) * step).toFixed(1)),
    dataUrl,
  }));
}

export async function analyzeStudioClipSource(input: {
  sourceKind: StudioClipSourceKind;
  sourceId: string;
  partKey?: string;
}): Promise<{
  thumbnails: Array<{ timeSec: number; dataUrl: string }>;
  audioPeaks: number[];
  peakSec: number | null;
  durationSec: number;
}> {
  const filePath = await resolveClipSourceFilePath(input);
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('Clip de origen no encontrado.');
  }
  const jobDir = path.join(os.tmpdir(), `riffan-studio-an-${crypto.randomUUID()}`);
  try {
    await fs.promises.mkdir(jobDir, { recursive: true });
    const raw = await extractClipFilmstripAndPeaks(filePath, jobDir, 8);
    return {
      thumbnails: mapThumbnailsWithTimestamps(raw.thumbnails, raw.durationSec),
      audioPeaks: raw.audioPeaks,
      peakSec: raw.peakSec,
      durationSec: raw.durationSec,
    };
  } finally {
    await fs.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {});
  }
}

export function resolveStudioExportDimensions(
  aspectRatio: StudioAspectRatio,
  resolution: HighlightsResolution = '720p'
): { width: number; height: number } {
  if (aspectRatio === '1:1') {
    return resolution === '1080p'
      ? { width: 1080, height: 1080 }
      : resolution === '720p'
      ? { width: 720, height: 720 }
      : { width: 576, height: 576 };
  }
  if (aspectRatio === '9:16') {
    return resolution === '1080p'
      ? { width: 1080, height: 1920 }
      : resolution === '720p'
      ? { width: 720, height: 1280 }
      : { width: 576, height: 1024 };
  }
  return resolution === '1080p'
    ? { width: 1920, height: 1080 }
    : resolution === '720p'
    ? { width: 1280, height: 720 }
    : { width: 1024, height: 576 };
}

export function resolveColorGradeFilter(grade?: StudioColorGrade): string {
  return resolveExtendedColorGradeFilter(grade);
}

function buildAtempoChain(speed: number): string {
  const clamped = Math.max(0.5, Math.min(2.0, speed));
  if (Math.abs(clamped - 1) < 0.02) return '';
  return `,atempo=${clamped.toFixed(2)}`;
}

function wrapSubtitleTwoLines(rawText: string, maxCharsPerLine = 42): string[] {
  const clean = sanitizeClipText(rawText, maxCharsPerLine * 2 + 12);
  if (!clean) return [];
  if (clean.length <= maxCharsPerLine) return [clean];
  const words = clean.split(/\s+/);
  let line1 = '';
  let line2 = '';
  for (const w of words) {
    if (!line2 && (line1 ? `${line1} ${w}` : w).length <= maxCharsPerLine) {
      line1 = line1 ? `${line1} ${w}` : w;
    } else {
      const cand = line2 ? `${line2} ${w}` : w;
      if (cand.length <= maxCharsPerLine + 8) {
        line2 = cand;
      } else {
        break;
      }
    }
  }
  return line2 ? [line1, line2] : [line1];
}

export async function renderStudioTimelineProject(
  input: StudioProjectRenderInput,
  onProgress?: (pct: number, message: string) => void
): Promise<StudioAssetRecord> {
  await ensureStorage();
  if (!Array.isArray(input.clips) || input.clips.length === 0) {
    throw new Error('Añade al menos 1 clip a la línea de tiempo para exportar.');
  }

  const safeClips = input.clips.slice(0, 16);
  const aspectRatio: StudioAspectRatio =
    input.aspectRatio === '9:16' || input.aspectRatio === '1:1' ? input.aspectRatio : '16:9';
  const resolution: HighlightsResolution =
    input.resolution === '1080p' || input.resolution === '576p' ? input.resolution : '720p';
  const cropMode: StudioCropMode =
    input.cropMode === 'fill' ||
    input.cropMode === 'smart_pan' ||
    input.cropMode === 'blur_fill'
      ? input.cropMode
      : 'letterbox';
  const { width: outW, height: outH } = resolveStudioExportDimensions(aspectRatio, resolution);
  const projectTitle = sanitizeClipText(input.title || 'Proyecto Studio · RiffanTV', 56);
  const xfadeName = resolveXfadeName(input.transition);
  const watermark = input.watermark !== false;
  const loudnorm = input.loudnorm !== false;
  const introTitleCard = sanitizeClipText(input.introTitleCard || '', 48);
  const audioDucking = Boolean(input.audioDucking);
  const audioPreset: StudioAudioCleanPreset =
    input.audioPreset === 'voice_clarity' ||
    input.audioPreset === 'stadium_epic' ||
    input.audioPreset === 'denoise'
      ? input.audioPreset
      : 'none';
  const scorebug = input.scorebug?.enabled ? input.scorebug : undefined;
  const splitPartSec =
    Number(input.splitPartSec) >= 15 && Number(input.splitPartSec) <= 180
      ? Math.round(Number(input.splitPartSec))
      : 0;

  onProgress?.(6, 'Verificando archivos de la línea de tiempo...');

  const audioTrackFound = input.audioTrackAssetId
    ? await getStudioAssetFile(input.audioTrackAssetId)
    : null;
  const audioTrackPath =
    audioTrackFound && audioTrackFound.record.kind === 'audio' ? audioTrackFound.filePath : null;
  const audioMixVol = Math.max(0.05, Math.min(1.0, Number(input.audioMixVolume ?? 0.25)));

  const assetId = `exp_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const outFileName = `${assetId}.mp4`;
  const outputPath = resolveSafeAssetPath(outFileName)!;
  const posterPath = resolveSafePosterPath(assetId)!;
  const jobDir = path.join(os.tmpdir(), `riffan-studio-render-${crypto.randomUUID()}`);

  const resolvedClipPaths: string[] = [];
  const missingClipLabels: string[] = [];
  for (let idx = 0; idx < safeClips.length; idx += 1) {
    const clip = safeClips[idx];
    const srcPath = await resolveClipSourceFilePath({
      sourceKind: clip.sourceKind,
      sourceId: clip.sourceId,
      partKey: clip.partKey,
    });
    if (!srcPath || !fs.existsSync(srcPath)) {
      missingClipLabels.push(clip.label || `#${idx + 1} (${clip.sourceId})`);
    } else {
      resolvedClipPaths.push(srcPath);
    }
  }
  if (missingClipLabels.length > 0) {
    throw new Error(
      `Faltan archivos en Biblioteca (posible reinicio del servidor): ${missingClipLabels.join(', ')}`
    );
  }

  try {
    await fs.promises.mkdir(jobDir, { recursive: true });

    // Optional Ultra-Fast Lossless Smart-Copy path (0% re-encoding when no visual filters are active)
    const canTrySmartCopy =
      Boolean(input.smartCopy) &&
      aspectRatio === '16:9' &&
      !introTitleCard &&
      !watermark &&
      !audioTrackPath &&
      !xfadeName &&
      !scorebug?.enabled &&
      audioPreset === 'none' &&
      safeClips.every(
        (c) =>
          (!c.colorGrade || c.colorGrade === 'natural') &&
          !c.overlayTitle &&
          !c.subtitleText &&
          !c.kenBurns &&
          Math.abs(Number(c.speed ?? 1) - 1) < 0.02 &&
          Math.abs(Number(c.volume ?? 1) - 1) < 0.02 &&
          !c.fadeInSec &&
          !c.fadeOutSec
      );

    let smartCopySucceeded = false;
    if (canTrySmartCopy) {
      try {
        onProgress?.(35, 'Exportación Smart Copy sin recompresión (10x)...');
        const smartSegments: Array<{ path: string; inSec: number; outSec: number }> = [];
        for (let idx = 0; idx < safeClips.length; idx += 1) {
          const srcPath = resolvedClipPaths[idx];
          const fullDur = Math.max(2, (await probeClipDurationSec(srcPath)) || 30);
          const inSec = Math.max(0, Math.min(fullDur - 1, Number(safeClips[idx].inSec ?? 0)));
          const rawOut = Number(safeClips[idx].outSec ?? fullDur);
          const outSec = Math.max(
            inSec + 1,
            Math.min(fullDur, Number.isFinite(rawOut) && rawOut > inSec ? rawOut : fullDur)
          );
          smartSegments.push({ path: srcPath, inSec, outSec });
        }
        await renderSmartCopyLossless({ segments: smartSegments, outputPath });
        const scSpec = await probeClipVideoSpec(outputPath);
        const scDur = await probeClipDurationSec(outputPath);
        if (isBrowserSafeMp4Spec(scSpec) && scDur && scDur >= 0.8) {
          smartCopySucceeded = true;
        } else {
          await fs.promises.rm(outputPath, { force: true }).catch(() => {});
        }
      } catch {
        await fs.promises.rm(outputPath, { force: true }).catch(() => {});
      }
    }

    if (!smartCopySucceeded) {
      const segmentFiles: Array<{ path: string; durSec: number }> = [];

      // Optional 2.2s Intro Title Slate
      if (introTitleCard) {
        onProgress?.(12, 'Generando cartela introductoria...');
        const introPath = path.join(jobDir, 'seg_intro.mp4');
        const cardFs = outH >= 1080 ? 44 : outH >= 720 ? 32 : 24;
        const drawIntro = buildDrawtextFilter({
          text: introTitleCard,
          x: '(w-text_w)/2',
          y: '(h-text_h)/2',
          fontsize: cardFs,
          fontcolor: 'white@0.98',
          bold: true,
          shadowcolor: 'black@0.85',
          shadowx: 2,
          shadowy: 2,
        });
        await runWithClipRenderQueue(() =>
          runFfmpegClipRenderWithTextFallback([
            '-y',
            '-f',
            'lavfi',
            '-i',
            `color=c=#070910:s=${outW}x${outH}:r=30:d=2.20`,
            '-f',
            'lavfi',
            '-i',
            'anullsrc=r=44100:cl=stereo:d=2.20',
            '-vf',
            `fps=30,settb=1/30,format=yuv420p,setsar=1,setpts=PTS-STARTPTS,${drawIntro}`,
            '-af',
            'aformat=sample_rates=44100:channel_layouts=stereo,asetpts=PTS-STARTPTS',
            '-c:v',
            'libx264',
            '-profile:v',
            'high',
            '-level:v',
            '4.1',
            '-preset',
            'ultrafast',
            '-crf',
            '21',
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-ar',
            '44100',
            '-ac',
            '2',
            '-shortest',
            introPath,
          ])
        );
        segmentFiles.push({ path: introPath, durSec: 2.2 });
      }

      // Prepare normalized segment MP4 for each timeline clip
      for (let idx = 0; idx < safeClips.length; idx += 1) {
        const pct = Math.min(72, 16 + Math.round((idx / Math.max(1, safeClips.length)) * 56));
        onProgress?.(pct, `Procesando clip ${idx + 1}/${safeClips.length}...`);

        const clip = safeClips[idx];
        const srcPath = resolvedClipPaths[idx];

        const [spec, fullDur] = await Promise.all([
          probeClipVideoSpec(srcPath),
          probeClipDurationSec(srcPath),
        ]);
        const sourceDur = Math.max(2, fullDur || 30);
        const inSec = Math.max(0, Math.min(sourceDur - 1, Number(clip.inSec ?? 0)));
        const rawOut = Number(clip.outSec ?? sourceDur);
        const outSec = Math.max(
          inSec + 1,
          Math.min(sourceDur, Number.isFinite(rawOut) && rawOut > inSec ? rawOut : sourceDur)
        );
        const sliceDur = Math.min(300, Math.max(1, outSec - inSec));

        const speed = Math.max(0.5, Math.min(2.0, Number(clip.speed ?? 1)));
        const vol = Math.max(0, Math.min(2.0, Number(clip.volume ?? 1)));
        const segOut = path.join(jobDir, `seg_${idx}.mp4`);

        let vFilter = '';
        if (cropMode === 'blur_fill') {
          vFilter = `[0:v]${buildBlurFillFilterChain(outW, outH)}`;
        } else if (cropMode === 'fill' || cropMode === 'smart_pan') {
          const pan =
            cropMode === 'smart_pan'
              ? await detectHorizontalActionPanRatio(srcPath, 'mp4').catch(() => 0.5)
              : 0.5;
          vFilter = `[0:v]scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH}:max(0\\,min(iw-${outW}\\,(iw-${outW})*${pan.toFixed(3)})):max(0\\,(ih-${outH})/2),fps=30,settb=1/30,format=yuv420p,setsar=1,setpts=PTS-STARTPTS`;
        } else {
          vFilter = `[0:v]scale=${outW}:${outH}:flags=fast_bilinear:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#06080F,fps=30,settb=1/30,format=yuv420p,setsar=1,setpts=PTS-STARTPTS`;
        }

        const effectiveDur = Math.max(0.8, sliceDur / speed);

        // Smooth Ken Burns drift without expensive zoompan
        if (clip.kenBurns) {
          const kbW = Math.round(outW * 1.08);
          const kbH = Math.round(outH * 1.08);
          vFilter += `,scale=${kbW}:${kbH}:flags=fast_bilinear,crop=${outW}:${outH}:(iw-ow)*min(1\\,t/${Math.max(2, effectiveDur).toFixed(2)}):(ih-oh)/2`;
        }

        const speedFactor = 1 / speed;
        vFilter += `${Math.abs(speed - 1) >= 0.02 ? `,setpts=${speedFactor.toFixed(3)}*PTS` : ''}${resolveExtendedColorGradeFilter(clip.colorGrade)}`;

        if (scorebug?.enabled) {
          vFilter += buildScorebugDrawtextChain(scorebug, outH);
        }

        const safeTitle = sanitizeClipText(clip.overlayTitle || '', 42);
        if (safeTitle) {
          vFilter += `,${buildDrawtextFilter({
            text: safeTitle,
            x: 20,
            y: scorebug?.enabled ? 68 : 22,
            fontsize: outH >= 1080 ? 26 : outH >= 720 ? 20 : 16,
            fontcolor: 'white@0.97',
            bold: true,
            box: true,
            boxcolor: 'black@0.72',
            boxborderw: 7,
          })}`;
        }

        const subLines = wrapSubtitleTwoLines(clip.subtitleText || '', aspectRatio === '9:16' ? 28 : 42);
        if (subLines.length === 1) {
          vFilter += `,${buildDrawtextFilter({
            text: subLines[0],
            x: '(w-text_w)/2',
            y: aspectRatio === '9:16' ? 'h-120' : 'h-78',
            fontsize: outH >= 1080 ? 28 : outH >= 720 ? 22 : 18,
            fontcolor: 'white@0.98',
            bold: true,
            box: true,
            boxcolor: 'black@0.78',
            boxborderw: 8,
          })}`;
        } else if (subLines.length === 2) {
          vFilter += `,${buildDrawtextFilter({
            text: subLines[0],
            x: '(w-text_w)/2',
            y: aspectRatio === '9:16' ? 'h-152' : 'h-108',
            fontsize: outH >= 1080 ? 26 : outH >= 720 ? 20 : 17,
            fontcolor: 'white@0.98',
            bold: true,
            box: true,
            boxcolor: 'black@0.78',
            boxborderw: 7,
          })},${buildDrawtextFilter({
            text: subLines[1],
            x: '(w-text_w)/2',
            y: aspectRatio === '9:16' ? 'h-116' : 'h-74',
            fontsize: outH >= 1080 ? 26 : outH >= 720 ? 20 : 17,
            fontcolor: 'white@0.98',
            bold: true,
            box: true,
            boxcolor: 'black@0.78',
            boxborderw: 7,
          })}`;
        }

        vFilter += ',format=yuv420p,settb=1/30[vseg]';

        const segArgs: string[] = [
          '-y',
          '-threads',
          '1',
          '-ss',
          inSec.toFixed(2),
          '-t',
          sliceDur.toFixed(2),
          '-i',
          srcPath,
        ];

        let filterComplex = vFilter;
        if (spec?.hasAudio && vol > 0.01) {
          const loud = loudnorm ? ',loudnorm=I=-16:TP=-1.5:LRA=11' : '';
          const volStr = Math.abs(vol - 1) >= 0.02 ? `,volume=${vol.toFixed(2)}` : '';
          const cleanAudio = resolveAudioCleanFilter(audioPreset);
          const fadeIn = Math.max(0, Math.min(3, Number(clip.fadeInSec || 0)));
          const fadeOut = Math.max(0, Math.min(3, Number(clip.fadeOutSec || 0)));
          const fadeInStr = fadeIn >= 0.1 ? `,afade=t=in:st=0:d=${fadeIn.toFixed(2)}` : '';
          const fadeOutStart = Math.max(0.1, effectiveDur - fadeOut);
          const fadeOutStr =
            fadeOut >= 0.1 && effectiveDur > fadeOut + 0.2
              ? `,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=${fadeOut.toFixed(2)}`
              : '';
          filterComplex += `;[0:a]aresample=async=1:first_pts=0,aformat=sample_rates=44100:channel_layouts=stereo${buildAtempoChain(speed)}${cleanAudio}${volStr}${fadeInStr}${fadeOutStr}${loud},asetpts=PTS-STARTPTS[aseg]`;
        } else {
          segArgs.push('-f', 'lavfi', '-t', effectiveDur.toFixed(2), '-i', 'anullsrc=r=44100:cl=stereo');
          filterComplex += ';[1:a]aformat=sample_rates=44100:channel_layouts=stereo,asetpts=PTS-STARTPTS[aseg]';
        }

        segArgs.push(
          '-filter_complex',
          filterComplex,
          '-map',
          '[vseg]',
          '-map',
          '[aseg]',
          '-c:v',
          'libx264',
          '-profile:v',
          'high',
          '-level:v',
          '4.1',
          '-preset',
          'ultrafast',
          '-crf',
          resolution === '1080p' ? '20' : '22',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-ar',
          '44100',
          '-ac',
          '2',
          '-shortest',
          segOut
        );

        const clipBasePct = 16 + (idx / Math.max(1, safeClips.length)) * 56;
        const clipNextPct = 16 + ((idx + 1) / Math.max(1, safeClips.length)) * 56;
        await runWithClipRenderQueue(() =>
          runFfmpegClipRenderWithTextFallback(segArgs, 120_000, {
            expectedDurationSec: effectiveDur,
            onProgress: (p) => {
              const frac = p.pct !== null ? Math.min(0.96, p.pct / 100) : 0.2;
              const livePct = Math.round(clipBasePct + (clipNextPct - clipBasePct) * frac);
              const speedTag = p.speed ? ` · ${p.speed}` : '';
              onProgress?.(livePct, `Procesando clip ${idx + 1}/${safeClips.length}${speedTag}...`);
            },
          })
        );
        const realSegDur = (await probeClipDurationSec(segOut)) || effectiveDur;
        segmentFiles.push({ path: segOut, durSec: realSegDur });
      }

      const totalAsmDurSec = Math.max(
        1,
        segmentFiles.reduce((acc, s) => acc + s.durSec, 0)
      );
      onProgress?.(74, 'Ensamblando vídeo final MP4 H.264/AAC...');

      const buildAssembleArgs = (tryXfade: boolean, tryDucking: boolean): string[] => {
        const assembleArgs: string[] = ['-y', '-threads', '2'];
        for (const seg of segmentFiles) {
          assembleArgs.push('-i', seg.path);
        }
        const audioInputIdx = audioTrackPath ? segmentFiles.length : -1;
        if (audioTrackPath) {
          assembleArgs.push('-stream_loop', '-1', '-i', audioTrackPath);
        }
        const hasLogo = watermark && fs.existsSync(LOGO_MARK_PATH);
        const logoInputIdx = hasLogo ? segmentFiles.length + (audioTrackPath ? 1 : 0) : -1;
        if (hasLogo) {
          assembleArgs.push('-i', LOGO_MARK_PATH);
        }

        const normParts = segmentFiles.map(
          (_, i) =>
            `[${i}:v]fps=30,settb=1/30,format=yuv420p,setsar=1,setpts=PTS-STARTPTS[nv${i}];` +
            `[${i}:a]aresample=async=1:first_pts=0,aformat=sample_rates=44100:channel_layouts=stereo,asetpts=PTS-STARTPTS[na${i}]`
        );
        let masterGraph = normParts.join(';');

        const useXfade =
          tryXfade &&
          Boolean(xfadeName) &&
          segmentFiles.length >= 2 &&
          segmentFiles.every((s) => s.durSec >= 1.4);
        const fadeDur = 0.4;

        if (segmentFiles.length === 1) {
          masterGraph += ';[nv0]null[vc];[na0]anull[ac]';
        } else if (useXfade && xfadeName) {
          let curV = 'nv0';
          let curA = 'na0';
          let acc = segmentFiles[0].durSec;
          const parts: string[] = [];
          for (let i = 1; i < segmentFiles.length; i += 1) {
            const offset = Math.max(0.2, Number((acc - fadeDur).toFixed(3)));
            const nextV = i === segmentFiles.length - 1 ? 'vc' : `xv${i}`;
            const nextA = i === segmentFiles.length - 1 ? 'ac' : `xa${i}`;
            parts.push(
              `[${curV}][nv${i}]xfade=transition=${xfadeName}:duration=${fadeDur}:offset=${offset}[${nextV}]`
            );
            parts.push(`[${curA}][na${i}]acrossfade=d=${fadeDur}[${nextA}]`);
            curV = nextV;
            curA = nextA;
            acc = offset + segmentFiles[i].durSec;
          }
          masterGraph += `;${parts.join(';')}`;
        } else {
          const concatIn = segmentFiles.map((_, i) => `[nv${i}][na${i}]`).join('');
          masterGraph += `;${concatIn}concat=n=${segmentFiles.length}:v=1:a=1[vc][ac]`;
        }

        if (watermark) {
          const wmText = buildDrawtextFilter({
            text: 'RIFFAN STUDIO',
            x: hasLogo ? outW - 166 : outW - 148,
            y: 26,
            fontsize: outH >= 1080 ? 18 : 15,
            fontcolor: 'white@0.88',
            bold: true,
            shadowcolor: 'black@0.8',
            shadowx: 1,
            shadowy: 1,
          });
          if (hasLogo && logoInputIdx >= 0) {
            masterGraph +=
              `;[${logoInputIdx}:v]scale=24:24,format=rgba[lg];` +
              `[vc][lg]overlay=W-198:20[vlg];[vlg]${wmText},format=yuv420p[vout]`;
          } else {
            masterGraph += `;[vc]${wmText},format=yuv420p[vout]`;
          }
        } else {
          masterGraph += ';[vc]format=yuv420p[vout]';
        }

        if (audioTrackPath && audioInputIdx >= 0) {
          if (tryDucking && audioDucking) {
            masterGraph +=
              `;[ac]asplit=2[ac_main][ac_sc];` +
              `[${audioInputIdx}:a]aresample=async=1:first_pts=0,aformat=sample_rates=44100:channel_layouts=stereo,volume=${audioMixVol.toFixed(2)}[bgm_raw];` +
              `[bgm_raw][ac_sc]sidechaincompress=threshold=0.05:ratio=6:attack=40:release=450[bgm_duck];` +
              `[ac_main][bgm_duck]amix=inputs=2:duration=first:dropout_transition=2,volume=1.8,alimiter=limit=0.95[aout]`;
          } else {
            masterGraph += `;[${audioInputIdx}:a]aresample=async=1:first_pts=0,aformat=sample_rates=44100:channel_layouts=stereo,volume=${audioMixVol.toFixed(2)}[bgm];[ac][bgm]amix=inputs=2:duration=first:dropout_transition=2,volume=2.0,alimiter=limit=0.95[aout]`;
          }
        } else {
          masterGraph += ';[ac]anull[aout]';
        }

        assembleArgs.push(
          '-filter_complex',
          masterGraph,
          '-map',
          '[vout]',
          '-map',
          '[aout]',
          '-c:v',
          'libx264',
          '-profile:v',
          'high',
          '-level:v',
          '4.1',
          '-preset',
          'ultrafast',
          '-crf',
          resolution === '1080p' ? '20' : '22',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-ar',
          '44100',
          '-ac',
          '2',
          '-movflags',
          '+faststart',
          outputPath
        );
        return assembleArgs;
      };

      const handleAsmProgress = (p: { pct: number | null; speed?: string }) => {
        const frac = p.pct !== null ? Math.min(0.96, p.pct / 100) : 0.25;
        const livePct = Math.round(74 + frac * 17);
        const speedTag = p.speed ? ` · ${p.speed}` : '';
        onProgress?.(livePct, `Ensamblando Master MP4 H.264/AAC${speedTag}...`);
      };

      try {
        await runWithClipRenderQueue(() =>
          runFfmpegClipRenderWithTextFallback(buildAssembleArgs(true, true), 240_000, {
            expectedDurationSec: totalAsmDurSec,
            onProgress: handleAsmProgress,
          })
        );
      } catch (firstErr) {
        if ((xfadeName && segmentFiles.length >= 2) || (audioDucking && audioTrackPath)) {
          await fs.promises.rm(outputPath, { force: true }).catch(() => {});
          onProgress?.(75, 'Reintentando ensamblado seguro sin transiciones complejas...');
          await runWithClipRenderQueue(() =>
            runFfmpegClipRenderWithTextFallback(buildAssembleArgs(false, false), 240_000, {
              expectedDurationSec: totalAsmDurSec,
              onProgress: handleAsmProgress,
            })
          );
        } else {
          throw firstErr;
        }
      }
    }

    onProgress?.(92, 'Verificando formato compatible y copia en Google Drive...');
    const [outSpec, dur] = await Promise.all([
      probeClipVideoSpec(outputPath),
      probeClipDurationSec(outputPath),
    ]);
    if (!isBrowserSafeMp4Spec(outSpec) || !dur || dur < 0.8) {
      await fs.promises.rm(outputPath, { force: true }).catch(() => {});
      throw new Error('La exportación final no superó la verificación de formato MP4 H.264/AAC.');
    }
    const posterBuf = await extractClipPosterBuffer(outputPath, posterPath, dur);
    const stat = fs.statSync(outputPath);

    const record: StudioAssetRecord = {
      id: assetId,
      kind: 'export',
      title: projectTitle,
      category: 'montaje',
      aspectRatio,
      resolutionLabel: smartCopySucceeded ? `${resolution} · Copy` : resolution,
      durationSec: Math.max(1, Math.round(dur)),
      sizeBytes: stat.size,
      fileName: outFileName,
      mimeType: 'video/mp4',
      hasPoster: Boolean(posterBuf),
      createdAt: Date.now(),
      sourceMeta: {
        clipsCount: safeClips.length,
      },
    };
    assetsCache.unshift(record);
    await persistAssetsIndex();
    void enqueueServerDriveUpload({
      riffanRefId: `studio_${record.id}`,
      filePath: outputPath,
      fileName: record.fileName,
      title: record.title,
      folderKind: resolveStudioDriveFolderKind(record),
      mimeType: record.mimeType,
    });
    void mirrorFileToTelegramFreeArchive(outputPath, record.fileName, `🎬 ${record.title}`);

    // Optional Auto-Split into TikTok/Reels/Shorts parts -> all auto-backed up to Google Drive!
    if (splitPartSec >= 15 && dur > splitPartSec + 3) {
      onProgress?.(96, `Dividiendo en partes de ${splitPartSec}s para TikTok/Reels + Drive...`);
      try {
        const partFiles = await splitMp4IntoShortParts({
          sourcePath: outputPath,
          partSec: splitPartSec,
          outDir: ASSETS_DIR,
          baseName: `${assetId}_s`,
        });
        for (let p = 0; p < partFiles.length; p += 1) {
          const pPath = partFiles[p];
          const pFileName = path.basename(pPath);
          const pStat = fs.statSync(pPath);
          const pId = `${assetId}_p${p + 1}`;
          const pRecord: StudioAssetRecord = {
            id: pId,
            kind: 'export',
            title: `${projectTitle} (Parte ${p + 1}/${partFiles.length})`,
            category: 'shorts',
            aspectRatio,
            resolutionLabel: resolution,
            durationSec: Math.max(1, Math.round((await probeClipDurationSec(pPath)) || splitPartSec)),
            sizeBytes: pStat.size,
            fileName: pFileName,
            mimeType: 'video/mp4',
            hasPoster: false,
            createdAt: Date.now() - (partFiles.length - p),
          };
          assetsCache.unshift(pRecord);
          void enqueueServerDriveUpload({
            riffanRefId: `studio_${pId}`,
            filePath: pPath,
            fileName: pFileName,
            title: pRecord.title,
            folderKind: 'studio_exports',
            subfolderName: `${projectTitle.slice(0, 44)} · Partes`,
            mimeType: 'video/mp4',
          });
        }
        if (partFiles.length > 0) {
          await persistAssetsIndex();
        }
      } catch (splitErr) {
        logger.warn({ err: (splitErr as Error)?.message }, 'studio_auto_split_failed');
      }
    }

    onProgress?.(100, 'MP4 listo y enviado automáticamente a Google Drive.');
    return record;
  } finally {
    await fs.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {});
  }
}

export interface StudioProjectRenderJobStatus {
  id: string;
  status: 'running' | 'completed' | 'failed';
  progressPct: number;
  statusMessage: string;
  createdAt: number;
  asset?: StudioAssetRecord;
  error?: string;
}

const projectRenderJobs = new Map<string, StudioProjectRenderJobStatus>();

export function startStudioProjectRenderJob(
  input: StudioProjectRenderInput
): StudioProjectRenderJobStatus {
  const cutoff = Date.now() - 30 * 60_000;
  for (const [id, j] of projectRenderJobs.entries()) {
    if (j.createdAt < cutoff) projectRenderJobs.delete(id);
  }
  const jobId = `sjob_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const job: StudioProjectRenderJobStatus = {
    id: jobId,
    status: 'running',
    progressPct: 3,
    statusMessage: 'Iniciando renderizado del proyecto...',
    createdAt: Date.now(),
  };
  projectRenderJobs.set(jobId, job);

  void renderStudioTimelineProject(input, (pct, message) => {
    job.progressPct = Math.max(job.progressPct, Math.min(99, pct));
    job.statusMessage = message;
  })
    .then((asset) => {
      job.status = 'completed';
      job.progressPct = 100;
      job.statusMessage = 'Proyecto exportado en MP4 compatible.';
      job.asset = asset;
    })
    .catch((err) => {
      job.status = 'failed';
      job.error = (err as Error)?.message || 'No se pudo renderizar el proyecto en MP4.';
      job.statusMessage = job.error;
    });

  return { ...job };
}

export function getStudioProjectRenderJob(jobId: string): StudioProjectRenderJobStatus | null {
  const job = projectRenderJobs.get(jobId);
  return job ? { ...job } : null;
}

export async function publishStudioAssetToSharedLink(
  assetId: string,
  titleOverride?: string
): Promise<{
  clipId: string;
  sharePath: string;
}> {
  const found = await getStudioAssetFile(assetId);
  if (!found || found.record.kind === 'audio') {
    throw new Error('Exportación no encontrada para publicar.');
  }
  const mp4Buffer = await fs.promises.readFile(found.filePath);
  const posterPath = await getStudioAssetPosterFile(assetId);
  const posterBuffer = posterPath ? await fs.promises.readFile(posterPath).catch(() => null) : null;

  const published = await publishSharedGoalClip({
    mp4Buffer,
    posterBuffer,
    title: sanitizeClipText(titleOverride || found.record.title, 64),
    matchTitle: 'Riffan Studio Pro',
    minuteLabel: found.record.resolutionLabel || 'HD',
    scoreLabel: 'STUDIO',
    aspectRatio: found.record.aspectRatio === '9:16' ? '9:16' : '16:9',
    cropMode: 'letterbox',
    durationSec: found.record.durationSec,
    fileName: found.record.fileName,
  });

  return {
    clipId: published.id,
    sharePath: `/gol/${encodeURIComponent(published.id)}`,
  };
}

export async function detectZeroAiClipHighlights(opts: {
  sourceKind: StudioClipSourceKind;
  sourceId: string;
  partKey?: string;
  mode: 'football' | 'movie' | 'viral';
  maxHighlights?: number;
  clipDurationSec?: number;
}): Promise<{
  durationSec: number;
  sceneCutsCount: number;
  highlights: ZeroAiHighlightCandidate[];
}> {
  await ensureStorage();
  const srcPath = await resolveClipSourceFilePath({
    sourceKind: opts.sourceKind,
    sourceId: opts.sourceId,
    partKey: opts.partKey,
  });
  if (!srcPath || !fs.existsSync(srcPath)) {
    throw new Error('Archivo de vídeo no encontrado para analizar.');
  }
  return detectZeroAiHighlightsForFile({
    filePath: srcPath,
    mode: opts.mode,
    maxHighlights: opts.maxHighlights,
    clipDurationSec: opts.clipDurationSec,
  });
}

export async function exportStudioClipToGif(opts: {
  sourceKind: StudioClipSourceKind;
  sourceId: string;
  partKey?: string;
  inSec: number;
  outSec: number;
  title?: string;
  width?: number;
  fps?: number;
}): Promise<{
  id: string;
  fileName: string;
  gifUrl: string;
  sizeBytes: number;
  queuedToDrive: boolean;
}> {
  await ensureStorage();
  const srcPath = await resolveClipSourceFilePath({
    sourceKind: opts.sourceKind,
    sourceId: opts.sourceId,
    partKey: opts.partKey,
  });
  if (!srcPath || !fs.existsSync(srcPath)) {
    throw new Error('Clip fuente no disponible para exportar GIF.');
  }
  const gifId = `gif_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const fileName = `${gifId}.gif`;
  const outputPath = resolveSafeAssetPath(fileName);
  if (!outputPath) {
    throw new Error('Nombre de archivo GIF inválido.');
  }

  await renderOptimizedGifFromFile({
    sourcePath: srcPath,
    inSec: Math.max(0, Number(opts.inSec || 0)),
    outSec: Math.max(Number(opts.inSec || 0) + 1, Number(opts.outSec || 6)),
    outputPath,
    width: opts.width,
    fps: opts.fps,
  });

  const stat = fs.statSync(outputPath);
  const title = sanitizeClipText(opts.title || 'GIF Studio', 48);
  void enqueueServerDriveUpload({
    riffanRefId: `studio_${gifId}`,
    filePath: outputPath,
    fileName,
    title: `${title} (GIF)`,
    folderKind: 'studio_exports',
    subfolderName: 'GIFs',
    mimeType: 'image/gif',
  });
  void mirrorFileToTelegramFreeArchive(outputPath, fileName, `🎞️ ${title}`);

  return {
    id: gifId,
    fileName,
    gifUrl: `/api/studio/media/${encodeURIComponent(gifId)}/clip.gif`,
    sizeBytes: stat.size,
    queuedToDrive: true,
  };
}

export function getStudioGifFile(gifId: string): { filePath: string; fileName: string } | null {
  if (!isValidStudioAssetId(gifId) || !gifId.startsWith('gif_')) return null;
  const fileName = `${gifId}.gif`;
  const filePath = resolveSafeAssetPath(fileName);
  if (!filePath || !fs.existsSync(filePath)) return null;
  return { filePath, fileName };
}

export async function batchExportClipsAsShorts(opts: {
  title: string;
  aspectRatio?: StudioAspectRatio;
  resolution?: HighlightsResolution;
  cropMode?: StudioCropMode;
  watermark?: boolean;
  audioPreset?: StudioAudioCleanPreset;
  scorebug?: StudioScorebugOverlay;
  clips: StudioTimelineClipInput[];
}): Promise<StudioAssetRecord[]> {
  const safeClips = (Array.isArray(opts.clips) ? opts.clips : []).slice(0, 6);
  if (safeClips.length === 0) {
    throw new Error('Añade al menos 1 clip en la línea de tiempo para exportar Shorts en lote.');
  }
  const results: StudioAssetRecord[] = [];
  const baseTitle = sanitizeClipText(opts.title || 'Short Studio', 36);
  for (let i = 0; i < safeClips.length; i += 1) {
    const clip = safeClips[i];
    const shortTitle = `${baseTitle} · Short #${i + 1}`;
    const asset = await renderStudioTimelineProject({
      title: shortTitle,
      aspectRatio: opts.aspectRatio || '9:16',
      resolution: opts.resolution || '720p',
      cropMode: opts.cropMode || 'blur_fill',
      transition: 'cut',
      watermark: opts.watermark !== false,
      loudnorm: true,
      audioPreset: opts.audioPreset,
      scorebug: opts.scorebug,
      clips: [clip],
    });
    results.push(asset);
  }
  return results;
}

export async function saveStudioSnapshotThumbnail(opts: {
  dataUrl: string;
  title?: string;
}): Promise<{
  id: string;
  fileName: string;
  sizeBytes: number;
  queuedToDrive: boolean;
}> {
  await ensureStorage();
  const raw = String(opts.dataUrl || '').trim();
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(raw);
  if (!match) {
    throw new Error('Imagen de miniatura no válida (usa PNG/JPEG).');
  }
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const mimeType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length < 512 || buf.length > 4 * 1024 * 1024) {
    throw new Error('Tamaño de miniatura fuera de rango (máx. 4 MB).');
  }

  const snapId = `snap_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const fileName = `${snapId}.${ext}`;
  const outPath = resolveSafeAssetPath(fileName);
  if (!outPath) {
    throw new Error('Ruta de miniatura inválida.');
  }
  await fs.promises.writeFile(outPath, buf);

  const title = sanitizeClipText(opts.title || 'Miniatura Studio', 52);
  void enqueueServerDriveUpload({
    riffanRefId: `studio_${snapId}`,
    filePath: outPath,
    fileName,
    title,
    folderKind: 'thumbnails',
    mimeType,
  });
  void mirrorFileToTelegramFreeArchive(outPath, fileName, `🖼️ ${title}`);

  return {
    id: snapId,
    fileName,
    sizeBytes: buf.length,
    queuedToDrive: true,
  };
}

