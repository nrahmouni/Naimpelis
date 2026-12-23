/**
 * @module server/services/cineStudioLightweightService
 * @description Fast, zero-full-download workflow engine for CineStudio Pro 3.0:
 * 1. Header-only FFprobe metadata inspection (duration, FPS, resolution) without downloading the movie.
 * 2. Instant Lightweight Script Pack (.ZIP) containing metadata, SRT, Master Prompt V3, JSON Schema V3, and example.
 * 3. Optional selective segment preview extraction (fast FFmpeg input-seek for chosen segments only).
 * ZERO internal generative AI.
 */

import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import {
  buildCineStudioV3MasterPrompt,
  buildCineStudioV3MinimalExample,
  formatMsToTimestamp,
  resolveExternalSourceVideoUrl,
} from '../../shared/cineStudioV3';
import type {
  CineStudioSourceFailureCode,
  CineStudioSourceOption,
} from '../../shared/cineStudioSourceResolver';
import { ENV, ROOT_DIR } from '../config/env';
import { FFMPEG_BIN, FFPROBE_BIN } from '../routes/proxies/proxyUtils';
import { validateSafeOutboundUrl } from '../utils/ssrfGuard';
import {
  isHlsMediaUrl,
  isLocalFilesystemPath,
  sanitizeMediaUrlForLog,
} from './cineStudioMediaCacheService';
import { applySrtOffsetAndDrift, parseSrtToCuesMs } from './cineStudioReferencePackService';

const MAX_SELECTIVE_SEGMENTS_PER_CALL = 24;
const DEFAULT_PROBE_TIMEOUT_MS = 10_000;
const DEFAULT_PREVIEW_TIMEOUT_MS = 14_000;

export interface LightweightMovieMetadata {
  title: string;
  year?: string;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  durationMs?: number;
  durationFormatted?: string;
  fps?: number;
  width?: number;
  height?: number;
  videoCodec?: string;
  audioCodec?: string;
  probedFromVideo: boolean;
  sourceKind: 'local_file' | 'remote_http' | 'remote_hls' | 'metadata_only';
  probeNotice?: string;
  activeSource?: {
    label: string;
    providerName?: string;
    lang: string;
    quality?: string;
    streamUrl: string;
    sourceUrl?: string;
    pageUrl?: string;
  };
  availableSources?: CineStudioSourceOption[];
  failureCode?: CineStudioSourceFailureCode;
  unreleased?: boolean;
  releaseDate?: string;
  triedLanguages?: string[];
  triedServersCount?: number;
}

export interface ProbeLightweightMovieOptions {
  title: string;
  year?: string;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  sourcePathOrUrl?: string;
  headersArgs?: string[];
  fallbackDurationMs?: number;
  probedDurationAlreadyVerified?: boolean;
  activeSource?: LightweightMovieMetadata['activeSource'];
  availableSources?: CineStudioSourceOption[];
  failureCode?: CineStudioSourceFailureCode;
  failureReason?: string;
  unreleased?: boolean;
  releaseDate?: string;
  triedLanguages?: string[];
  triedServersCount?: number;
  timeoutMs?: number;
}

export interface BuildLightweightPackOptions {
  title: string;
  year?: string;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  lang: 'ES' | 'LAT' | 'VOSE' | 'EN';
  partCount: number;
  targetPartDurationSec?: number;
  resolution?: '720x1280' | '1080x1920';
  spoilerFree?: boolean;
  durationMs?: number;
  fps?: number;
  width?: number;
  height?: number;
  srtText?: string;
  srtFileName?: string | null;
  srtOffsetMs?: number;
  srtDriftRatio?: number;
  videoId?: string;
  provider?: string;
  sourceVideoUrl?: string | null;
  pageUrl?: string | null;
  sourcePageUrl?: string | null;
  movidyUrl?: string | null;
  gnulaUrl?: string | null;
  vestUrl?: string | null;
  publicBaseUrl?: string | null;
}

export interface LightweightPackManifest {
  packType: 'lightweight_research';
  schemaVersion: '3.0';
  generatedAt: string;
  movie: {
    title: string;
    year?: string;
    mediaType: 'movie' | 'tv';
    season?: number;
    episode?: number;
    durationMs?: number;
    durationFormatted?: string;
    fps?: number;
    width?: number;
    height?: number;
    language: 'ES' | 'LAT' | 'VOSE' | 'EN';
    videoId?: string;
  };
  subtitles: {
    included: boolean;
    fileName?: string;
    alignedFileName?: string;
    cueCount: number;
    lastCueEndMs?: number;
    srtOffsetMs: number;
    srtDriftRatio: number;
  };
  workflow: {
    partCount: number;
    targetPartDurationSec: number;
    resolution: '720x1280' | '1080x1920';
    requiresVisualPack: false;
    selectiveVerificationSupported: true;
  };
  files: string[];
  totalSizeBytes: number;
}

export interface LightweightPackResult {
  zipBuffer: Buffer;
  fileName: string;
  manifest: LightweightPackManifest;
}

export interface LightweightPackMarkdownResult {
  markdown: string;
  fileName: string;
  manifest: LightweightPackManifest;
}

export interface SelectivePreviewSegmentRequest {
  sceneId: string;
  startSec: number;
  durationSec: number;
}

export interface SelectivePreviewSegmentResult {
  sceneId: string;
  ok: boolean;
  timestampSec: number;
  fileName?: string;
  filePath?: string;
  byteSize?: number;
  error?: string;
}

export interface ExtractSelectivePreviewsOptions {
  sourcePathOrUrl: string;
  headersArgs?: string[];
  isLocal?: boolean;
  segments: SelectivePreviewSegmentRequest[];
  outputDir: string;
  maxConcurrency?: number;
  ffmpegThreads?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface ExtractSelectivePreviewsResult {
  results: SelectivePreviewSegmentResult[];
  elapsedMs: number;
  succeededCount: number;
  failedCount: number;
}

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  avg_frame_rate?: string;
}

interface FfprobeOutput {
  format?: {
    duration?: string;
  };
  streams?: FfprobeStream[];
}

function isLoopbackHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '::1'
    );
  } catch {
    return false;
  }
}

function parseFrameRateFraction(raw?: string): number | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '0/0' || trimmed === 'N/A') return undefined;
  if (trimmed.includes('/')) {
    const [numStr, denStr] = trimmed.split('/');
    const num = Number(numStr);
    const den = Number(denStr);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0 && num > 0) {
      const val = num / den;
      if (val >= 10 && val <= 120) return Number(val.toFixed(3));
    }
    return undefined;
  }
  const direct = Number(trimmed);
  if (Number.isFinite(direct) && direct >= 10 && direct <= 120) {
    return Number(direct.toFixed(3));
  }
  return undefined;
}

function slugifySafeFileBase(raw: string): string {
  const cleaned = String(raw || 'pelicula')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || 'pelicula';
}

function isValidJpegFile(filePath: string): { ok: boolean; byteSize: number } {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size < 256) return { ok: false, byteSize: stat.size };
    const fd = fs.openSync(filePath, 'r');
    try {
      const head = Buffer.alloc(3);
      const read = fs.readSync(fd, head, 0, 3, 0);
      const validHeader = read >= 2 && head[0] === 0xff && head[1] === 0xd8;
      return { ok: validHeader, byteSize: stat.size };
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return { ok: false, byteSize: 0 };
  }
}

function runExecFileAsync(
  bin: string,
  args: string[],
  timeoutMs: number,
  signal?: AbortSignal
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Operation aborted'));
      return;
    }
    const child = execFile(
      bin,
      args,
      {
        timeout: timeoutMs,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        if (signal) {
          signal.removeEventListener('abort', onAbort);
        }
        if (err) {
          const msg = stderr?.trim() || err.message || 'Process failed';
          reject(new Error(msg));
          return;
        }
        resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
      }
    );

    const onAbort = () => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore kill race
      }
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

function loadSchemaJsonText(): string {
  const candidates = [
    path.join(ROOT_DIR, 'schema', 'cinestudio-v3.schema.json'),
    path.resolve(process.cwd(), 'schema', 'cinestudio-v3.schema.json'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const raw = fs.readFileSync(p, 'utf-8');
        if (raw.trim().startsWith('{')) return raw;
      }
    } catch {
      // Try next candidate
    }
  }
  return JSON.stringify(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: 'CineStudio Pro V3 Script',
      type: 'object',
      required: ['schemaVersion', 'movie', 'parts'],
    },
    null,
    2
  );
}

/**
 * Fast header-only FFprobe inspection (duration, FPS, resolution).
 * Never downloads the full video; fails gracefully to metadata_only when remote source rejects probing.
 */
export async function probeLightweightMovieMetadata(
  opts: ProbeLightweightMovieOptions
): Promise<LightweightMovieMetadata> {
  const sourceMetaFields: Partial<LightweightMovieMetadata> = {
    ...(opts.activeSource ? { activeSource: opts.activeSource } : {}),
    ...(opts.availableSources ? { availableSources: opts.availableSources } : {}),
    ...(opts.failureCode ? { failureCode: opts.failureCode } : {}),
    ...(opts.unreleased !== undefined ? { unreleased: opts.unreleased } : {}),
    ...(opts.releaseDate ? { releaseDate: opts.releaseDate } : {}),
    ...(opts.triedLanguages ? { triedLanguages: opts.triedLanguages } : {}),
    ...(typeof opts.triedServersCount === 'number'
      ? { triedServersCount: opts.triedServersCount }
      : {}),
  };

  const base: LightweightMovieMetadata = {
    title: String(opts.title || 'Película').trim() || 'Película',
    ...(opts.year ? { year: String(opts.year).trim() } : {}),
    mediaType: opts.mediaType === 'tv' ? 'tv' : 'movie',
    ...(opts.season ? { season: opts.season } : {}),
    ...(opts.episode ? { episode: opts.episode } : {}),
    ...(typeof opts.fallbackDurationMs === 'number' && opts.fallbackDurationMs > 0
      ? {
          durationMs: Math.round(opts.fallbackDurationMs),
          durationFormatted: formatMsToTimestamp(Math.round(opts.fallbackDurationMs)),
        }
      : {}),
    probedFromVideo: Boolean(
      opts.probedDurationAlreadyVerified &&
        typeof opts.fallbackDurationMs === 'number' &&
        opts.fallbackDurationMs > 0
    ),
    sourceKind: 'metadata_only',
    ...sourceMetaFields,
  };

  const src = String(opts.sourcePathOrUrl || '').trim();
  if (!src) {
    return {
      ...base,
      probeNotice:
        opts.failureReason ||
        'Sin fuente de vídeo conectada; se utilizan metadatos y SRT.',
    };
  }

  const local = isLocalFilesystemPath(src);
  const isRemoteHttp = /^https?:\/\//i.test(src);
  if (!local && !isRemoteHttp) {
    return {
      ...base,
      probeNotice:
        opts.failureReason ||
        'Ruta de vídeo no accesible localmente; se utilizan metadatos y SRT.',
    };
  }

  if (isRemoteHttp && !isLoopbackHttpUrl(src)) {
    try {
      await validateSafeOutboundUrl(src);
    } catch (err) {
      return {
        ...base,
        probeNotice: `Fuente remota bloqueada por seguridad: ${err instanceof Error ? err.message : 'URL no permitida'}`,
      };
    }
  }

  const sourceKind: LightweightMovieMetadata['sourceKind'] = local
    ? 'local_file'
    : isHlsMediaUrl(src)
      ? 'remote_hls'
      : 'remote_http';

  const args: string[] = ['-v', 'error', '-hide_banner'];
  if (!local) {
    args.push('-analyzeduration', '3000000', '-probesize', '2000000');
    if (opts.headersArgs?.length) {
      args.push(...opts.headersArgs);
    }
  }
  args.push(
    '-show_entries',
    'format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate',
    '-of',
    'json',
    src
  );

  const timeoutMs = Math.max(3_000, Math.min(20_000, opts.timeoutMs || DEFAULT_PROBE_TIMEOUT_MS));

  try {
    const { stdout } = await runExecFileAsync(FFPROBE_BIN, args, timeoutMs);
    const parsed = JSON.parse(stdout) as FfprobeOutput;
    const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
    const videoStream = streams.find((s) => s.codec_type === 'video');
    const audioStream = streams.find((s) => s.codec_type === 'audio');
    const rawDurationSec = Number(parsed.format?.duration);
    const probedDurationMs =
      Number.isFinite(rawDurationSec) && rawDurationSec > 1
        ? Math.round(rawDurationSec * 1000)
        : base.durationMs;
    const fps =
      parseFrameRateFraction(videoStream?.avg_frame_rate) ||
      parseFrameRateFraction(videoStream?.r_frame_rate);
    const width =
      typeof videoStream?.width === 'number' && videoStream.width > 0
        ? videoStream.width
        : undefined;
    const height =
      typeof videoStream?.height === 'number' && videoStream.height > 0
        ? videoStream.height
        : undefined;

    return {
      ...base,
      ...(probedDurationMs
        ? {
            durationMs: probedDurationMs,
            durationFormatted: formatMsToTimestamp(probedDurationMs),
          }
        : {}),
      ...(fps ? { fps } : {}),
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
      ...(videoStream?.codec_name ? { videoCodec: videoStream.codec_name } : {}),
      ...(audioStream?.codec_name ? { audioCodec: audioStream.codec_name } : {}),
      probedFromVideo: Boolean(probedDurationMs || fps || width),
      sourceKind,
      ...(opts.failureCode ? { failureCode: undefined } : {}),
    };
  } catch (err) {
    const safeLabel = sanitizeMediaUrlForLog(src);
    const reason = err instanceof Error ? err.message.slice(0, 140) : 'timeout';
    const hasVerifiedDuration = Boolean(opts.probedDurationAlreadyVerified && base.durationMs);
    return {
      ...base,
      probedFromVideo: hasVerifiedDuration,
      sourceKind,
      ...(hasVerifiedDuration
        ? {
            probeNotice: `Duración real detectada desde el stream (${base.durationFormatted}); FPS estimado por timeout en cabecera (${safeLabel}).`,
          }
        : {
            failureCode: opts.failureCode || 'duration_unreadable',
            probeNotice: `No se pudo leer duración/cabecera de ${safeLabel} (${reason}). Puedes cambiar de servidor o idioma.`,
          }),
    };
  }
}

function buildLightweightReadme(opts: {
  title: string;
  year?: string;
  partCount: number;
  targetPartDurationSec: number;
  hasSrt: boolean;
  srtFileName: string;
  hasAlignedSrt: boolean;
  durationFormatted?: string;
  fps?: number;
}): string {
  const lines = [
    `# CineStudio Pro 3.0 — Paquete Ligero de Guion (${opts.title}${opts.year ? ` (${opts.year})` : ''})`,
    '',
    'Este paquete NO descarga la película completa ni incluye mosaicos de fotogramas.',
    'Está diseñado para que una IA externa investigue exhaustivamente la película online, analice el archivo SRT y genere el guion técnico JSON V3.',
    '',
    '## Archivos incluidos',
    '- `PROMPT_MAESTRO.md`: instrucciones exactas para la IA externa.',
    '- `movie_metadata.json`: título, año, duración, FPS y parámetros de exportación.',
    ...(opts.hasSrt ? [`- \`${opts.srtFileName}\`: subtítulos completos con timestamps.`] : []),
    ...(opts.hasAlignedSrt
      ? ['- `subtitles_aligned.srt`: subtítulos ajustados con offset/drift técnico.']
      : []),
    '- `JSON_V3_SCHEMA.json`: esquema oficial JSON V3.',
    '- `example_v3.json`: ejemplo válido en modo `lightweight_research`.',
    '',
    '## Resumen técnico',
    `- Película: ${opts.title}${opts.year ? ` (${opts.year})` : ''}`,
    `- Duración conocida: ${opts.durationFormatted || 'no detectada (usar último cue SRT o datos oficiales)'}`,
    `- FPS conocidos: ${opts.fps ? String(opts.fps) : '24 (referencia por defecto)'}`,
    `- Formato objetivo: ${opts.partCount} partes de ~${opts.targetPartDurationSec}s (60–90s) · 720×1280 vertical · -14 LUFS`,
    '',
    '## Regla estricta de honestidad visual',
    '- NO incluyas `verification.status = "frame_verified"` porque este paquete no contiene fotogramas extraídos.',
    '- Usa `research_inferred`, `srt_inferred` o `unverified` con `referenceIds: []`.',
    '- Una vez importado el JSON en CineStudio Pro, podrás hacer previsualización y verificación selectiva opcional solo de los segmentos que elijas.',
  ];
  return lines.join('\n') + '\n';
}

function safeMarkdownFence(content: string): string {
  const matches = content.match(/`+/g);
  const longest = matches ? Math.max(...matches.map((m) => m.length)) : 0;
  return '`'.repeat(Math.max(4, longest + 1));
}

function formatMarkdownSection(heading: string, lang: string, body: string): string {
  const normalized = body.replace(/\r\n/g, '\n').trimEnd();
  const fence = safeMarkdownFence(normalized);
  return [`## ${heading}`, '', `${fence}${lang}`, normalized, fence, ''].join('\n');
}

function buildLightweightPackContents(opts: BuildLightweightPackOptions) {
  const title = String(opts.title || 'Película').trim() || 'Película';
  const year = opts.year ? String(opts.year).trim() : undefined;
  const mediaType: 'movie' | 'tv' = opts.mediaType === 'tv' ? 'tv' : 'movie';
  const partCount = Math.max(1, Math.min(6, Math.round(opts.partCount || 3)));
  const targetPartDurationSec = Math.max(
    60,
    Math.min(90, Math.round(opts.targetPartDurationSec || 75))
  );
  const resolution: '720x1280' | '1080x1920' =
    opts.resolution === '1080x1920' ? '1080x1920' : '720x1280';
  const srtOffsetMs =
    typeof opts.srtOffsetMs === 'number' && Number.isFinite(opts.srtOffsetMs)
      ? Math.round(opts.srtOffsetMs)
      : 0;
  const srtDriftRatio =
    typeof opts.srtDriftRatio === 'number' &&
    Number.isFinite(opts.srtDriftRatio) &&
    opts.srtDriftRatio >= 0.9 &&
    opts.srtDriftRatio <= 1.1
      ? opts.srtDriftRatio
      : 1.0;

  const rawSrt = String(opts.srtText || '').trim();
  const parsedCues = rawSrt ? parseSrtToCuesMs(rawSrt) : [];
  const lastCueEndMs = parsedCues.length ? parsedCues[parsedCues.length - 1].endMs : undefined;
  const effectiveDurationMs =
    typeof opts.durationMs === 'number' && Number.isFinite(opts.durationMs) && opts.durationMs > 1000
      ? Math.round(opts.durationMs)
      : lastCueEndMs;
  const durationFormatted = effectiveDurationMs
    ? formatMsToTimestamp(effectiveDurationMs)
    : undefined;

  const needsAlignedSrt =
    parsedCues.length > 0 && (srtOffsetMs !== 0 || Math.abs(srtDriftRatio - 1.0) > 0.0001);
  const alignedSrt = needsAlignedSrt
    ? applySrtOffsetAndDrift(parsedCues, srtOffsetMs, srtDriftRatio, effectiveDurationMs)
        .alignedSrtText
    : '';

  const srtZipFileName = 'subtitles.srt';
  const files: string[] = [
    'README.md',
    'PROMPT_MAESTRO.md',
    'movie_metadata.json',
    'JSON_V3_SCHEMA.json',
    'example_v3.json',
  ];
  if (rawSrt) files.push(srtZipFileName);
  if (needsAlignedSrt && alignedSrt) files.push('subtitles_aligned.srt');

  const publicSourceVideoUrl = resolveExternalSourceVideoUrl(opts.sourceVideoUrl, {
    pageUrl: opts.pageUrl,
    sourceUrl: opts.sourcePageUrl,
    movidyUrl: opts.movidyUrl,
    gnulaUrl: opts.gnulaUrl,
    vestUrl: opts.vestUrl,
    publicOrigin: opts.publicBaseUrl || ENV.publicBaseUrl,
  });

  const masterPrompt = buildCineStudioV3MasterPrompt({
    title,
    year,
    mediaType,
    season: opts.season,
    episode: opts.episode,
    partCount,
    targetPartDurationSec,
    lang: opts.lang,
    spoilerFree: opts.spoilerFree,
    resolution,
    durationMs: effectiveDurationMs,
    fps: opts.fps,
    srtOffsetMs,
    videoId: opts.videoId,
    sourceVideoUrl: publicSourceVideoUrl,
    srtFileName: rawSrt ? srtZipFileName : null,
    hasVisualRefPack: false,
  });

  const exampleJson = buildCineStudioV3MinimalExample({
    title,
    year,
    lang: opts.lang,
    durationMs: effectiveDurationMs,
    fps: opts.fps,
    videoId: opts.videoId,
    srtOffsetMs,
    mode: 'lightweight_research',
  });

  const schemaText = loadSchemaJsonText();
  const generatedAt = new Date().toISOString();

  const subtitleTimelineSummary = (() => {
    if (parsedCues.length < 4 || !effectiveDurationMs || effectiveDurationMs <= 0) return [];
    const windowCount = Math.min(12, Math.max(4, Math.floor(parsedCues.length / 8)));
    const spanMs = effectiveDurationMs / windowCount;
    const windows: Array<{
      windowIndex: number;
      start: string;
      end: string;
      cueCount: number;
      intensity: 'high' | 'medium' | 'low';
      sampleLines: string[];
    }> = [];
    const counts: number[] = [];
    for (let w = 0; w < windowCount; w += 1) {
      const wStart = w * spanMs;
      const wEnd = w === windowCount - 1 ? effectiveDurationMs : (w + 1) * spanMs;
      const hits = parsedCues.filter((c) => c.startMs >= wStart && c.startMs < wEnd);
      counts.push(hits.length);
      const sampleLines = hits
        .filter((h) => h.text && h.text.trim().length >= 8)
        .filter((_, idx, arr) => idx === 0 || idx === Math.floor(arr.length / 2))
        .slice(0, 2)
        .map((h) => h.text.replace(/\s+/g, ' ').trim().slice(0, 90));
      windows.push({
        windowIndex: w + 1,
        start: formatMsToTimestamp(wStart),
        end: formatMsToTimestamp(wEnd),
        cueCount: hits.length,
        intensity: 'medium',
        sampleLines,
      });
    }
    const maxCount = Math.max(1, ...counts);
    return windows.map((win) => ({
      ...win,
      intensity:
        win.cueCount >= maxCount * 0.72
          ? ('high' as const)
          : win.cueCount >= maxCount * 0.36
            ? ('medium' as const)
            : ('low' as const),
    }));
  })();

  const movieMetadata = {
    packType: 'lightweight_research',
    schemaVersion: '3.0',
    generatedAt,
    title,
    ...(year ? { year } : {}),
    mediaType,
    ...(opts.season ? { season: opts.season } : {}),
    ...(opts.episode ? { episode: opts.episode } : {}),
    language: opts.lang,
    ...(effectiveDurationMs ? { durationMs: effectiveDurationMs, durationFormatted } : {}),
    ...(opts.fps ? { fps: opts.fps } : {}),
    ...(opts.width && opts.height ? { width: opts.width, height: opts.height } : {}),
    ...(opts.videoId ? { videoId: opts.videoId } : {}),
    ...(opts.provider ? { provider: opts.provider } : {}),
    ...(publicSourceVideoUrl ? { sourceVideoUrl: publicSourceVideoUrl } : {}),
    subtitles: {
      included: Boolean(rawSrt),
      originalFileName: opts.srtFileName || (rawSrt ? srtZipFileName : undefined),
      cueCount: parsedCues.length,
      ...(lastCueEndMs ? { lastCueEndMs, lastCueEndFormatted: formatMsToTimestamp(lastCueEndMs) } : {}),
      srtOffsetMs,
      srtDriftRatio,
    },
    ...(subtitleTimelineSummary.length > 0 ? { subtitleTimelineSummary } : {}),
    exportDefaults: {
      partCount,
      targetPartDurationSec,
      resolution,
      aspectRatio: '9:16',
      normalizeLUFS: -14,
      targetNarrationRatio: 0.7,
      targetClipRatio: 0.3,
      hookStyle: 'cold_open_montage',
      audioProfile: 'neural_tts_and_dynamic_captions',
    },
  };

  const readmeText = buildLightweightReadme({
    title,
    year,
    partCount,
    targetPartDurationSec,
    hasSrt: Boolean(rawSrt),
    srtFileName: srtZipFileName,
    hasAlignedSrt: Boolean(needsAlignedSrt && alignedSrt),
    durationFormatted,
    fps: opts.fps,
  });

  const safeBase = slugifySafeFileBase(year ? `${title}_${year}` : title);

  const buildManifest = (totalSizeBytes: number): LightweightPackManifest => ({
    packType: 'lightweight_research',
    schemaVersion: '3.0',
    generatedAt,
    movie: {
      title,
      year,
      mediaType,
      season: opts.season,
      episode: opts.episode,
      durationMs: effectiveDurationMs,
      durationFormatted,
      fps: opts.fps,
      width: opts.width,
      height: opts.height,
      language: opts.lang,
      videoId: opts.videoId,
    },
    subtitles: {
      included: Boolean(rawSrt),
      fileName: rawSrt ? srtZipFileName : undefined,
      alignedFileName: needsAlignedSrt && alignedSrt ? 'subtitles_aligned.srt' : undefined,
      cueCount: parsedCues.length,
      lastCueEndMs,
      srtOffsetMs,
      srtDriftRatio,
    },
    workflow: {
      partCount,
      targetPartDurationSec,
      resolution,
      requiresVisualPack: false,
      selectiveVerificationSupported: true,
    },
    files,
    totalSizeBytes,
  });

  return {
    title,
    year,
    lang: opts.lang,
    safeBase,
    readmeText,
    masterPrompt,
    movieMetadataText: JSON.stringify(movieMetadata, null, 2),
    schemaText,
    exampleJsonText: JSON.stringify(exampleJson, null, 2),
    rawSrt,
    alignedSrt,
    needsAlignedSrt,
    srtZipFileName,
    files,
    buildManifest,
  };
}

/**
 * Instantly packages a Lightweight Script Pack (.ZIP) with zero video downloads and zero frame extraction.
 */
export async function buildLightweightScriptPackZip(
  opts: BuildLightweightPackOptions
): Promise<LightweightPackResult> {
  const contents = buildLightweightPackContents(opts);

  const zip = new JSZip();
  zip.file('README.md', contents.readmeText);
  zip.file('PROMPT_MAESTRO.md', contents.masterPrompt);
  zip.file('movie_metadata.json', contents.movieMetadataText);
  zip.file('JSON_V3_SCHEMA.json', contents.schemaText);
  zip.file('example_v3.json', contents.exampleJsonText);
  if (contents.rawSrt) {
    zip.file(contents.srtZipFileName, contents.rawSrt);
  }
  if (contents.needsAlignedSrt && contents.alignedSrt) {
    zip.file('subtitles_aligned.srt', contents.alignedSrt);
  }

  const zipBuffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const fileName = `CineStudio_LightPack_${contents.safeBase}.zip`;
  return { zipBuffer, fileName, manifest: contents.buildManifest(zipBuffer.length) };
}

/**
 * Generates a single self-contained Markdown file (.MD) with every file from the Lightweight Pack,
 * ready to attach directly to external AI chats without uploading or unzipping a .ZIP.
 */
export function buildLightweightScriptPackMarkdown(
  opts: BuildLightweightPackOptions
): LightweightPackMarkdownResult {
  const contents = buildLightweightPackContents(opts);
  const displayTitle = contents.year ? `${contents.title} (${contents.year})` : contents.title;
  const isEn = contents.lang === 'EN';

  const headerLines = isEn
    ? [
        `# CineStudio Pro 3.0 — All-in-One Lightweight Pack (${displayTitle})`,
        '',
        '> Attach this single `.md` file directly to your external AI chat (no `.zip` needed).',
        '> Read every section below (`PROMPT_MAESTRO.md`, `movie_metadata.json`, `JSON_V3_SCHEMA.json`, `example_v3.json`, and subtitles), follow every strict rule, and respond with **only** the final valid JSON V3.',
        '',
        `**Included sections:** ${contents.files.map((f) => `\`${f}\``).join(' · ')}`,
        '',
      ]
    : [
        `# CineStudio Pro 3.0 — Paquete Ligero Todo-en-Uno (${displayTitle})`,
        '',
        '> Este único archivo `.md` sustituye al `.zip` para subirlo directamente al chat de tu IA externa.',
        '> Lee todas las secciones (`PROMPT_MAESTRO.md`, `movie_metadata.json`, `JSON_V3_SCHEMA.json`, `example_v3.json` y los subtítulos), cumple todas las reglas estrictas y responde **únicamente** con el JSON V3 final válido.',
        '',
        `**Secciones incluidas:** ${contents.files.map((f) => `\`${f}\``).join(' · ')}`,
        '',
      ];

  const sections = [
    headerLines.join('\n'),
    formatMarkdownSection('README.md', 'markdown', contents.readmeText),
    formatMarkdownSection('PROMPT_MAESTRO.md', 'markdown', contents.masterPrompt),
    formatMarkdownSection('movie_metadata.json', 'json', contents.movieMetadataText),
    formatMarkdownSection('JSON_V3_SCHEMA.json', 'json', contents.schemaText),
    formatMarkdownSection('example_v3.json', 'json', contents.exampleJsonText),
  ];

  if (contents.rawSrt) {
    sections.push(formatMarkdownSection(contents.srtZipFileName, 'srt', contents.rawSrt));
  }
  if (contents.needsAlignedSrt && contents.alignedSrt) {
    sections.push(formatMarkdownSection('subtitles_aligned.srt', 'srt', contents.alignedSrt));
  }

  const markdown = sections.join('\n');
  const fileName = `CineStudio_LightPack_${contents.safeBase}.md`;
  return {
    markdown,
    fileName,
    manifest: contents.buildManifest(Buffer.byteLength(markdown, 'utf8')),
  };
}

/**
 * Extracts keyframe JPEG previews ONLY for the specifically requested segments
 * via fast FFmpeg input-seek (`-ss`), without downloading or scanning the entire movie.
 */
export async function extractSelectiveSegmentPreviews(
  opts: ExtractSelectivePreviewsOptions
): Promise<ExtractSelectivePreviewsResult> {
  const startedAt = Date.now();
  const src = String(opts.sourcePathOrUrl || '').trim();
  if (!src) {
    throw new Error('No video source available for selective preview');
  }

  const local = opts.isLocal ?? isLocalFilesystemPath(src);
  const isRemoteHttp = /^https?:\/\//i.test(src);
  if (!local && !isRemoteHttp) {
    throw new Error('Selective preview requires a valid local file or HTTP(S) video source');
  }

  if (isRemoteHttp && !isLoopbackHttpUrl(src)) {
    await validateSafeOutboundUrl(src);
  }

  const clampedSegments = (opts.segments || []).slice(0, MAX_SELECTIVE_SEGMENTS_PER_CALL);
  if (clampedSegments.length === 0) {
    return { results: [], elapsedMs: 0, succeededCount: 0, failedCount: 0 };
  }

  const resolvedOutDir = path.resolve(opts.outputDir);
  fs.mkdirSync(resolvedOutDir, { recursive: true });

  const maxConcurrency = Math.max(1, Math.min(3, Math.round(opts.maxConcurrency || 2)));
  const ffmpegThreads = Math.max(1, Math.min(4, Math.round(opts.ffmpegThreads || 2)));
  const timeoutMs = Math.max(4_000, Math.min(30_000, opts.timeoutMs || DEFAULT_PREVIEW_TIMEOUT_MS));

  const results: SelectivePreviewSegmentResult[] = new Array(clampedSegments.length);
  let cursor = 0;

  const extractOne = async (
    seg: SelectivePreviewSegmentRequest
  ): Promise<SelectivePreviewSegmentResult> => {
    const safeStart = Math.max(0, Number.isFinite(seg.startSec) ? seg.startSec : 0);
    const safeDur = Math.max(0.4, Number.isFinite(seg.durationSec) ? seg.durationSec : 3);
    const offsetInside = Math.min(safeDur * 0.4, Math.max(0.15, safeDur - 0.15));
    const timestampSec = Number((safeStart + offsetInside).toFixed(2));
    const safeSceneSlug = seg.sceneId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'seg';
    const hash = crypto
      .createHash('sha1')
      .update(`${seg.sceneId}:${timestampSec}`)
      .digest('hex')
      .slice(0, 8);
    const fileName = `sel_${safeSceneSlug}_${hash}.jpg`;
    const filePath = path.resolve(resolvedOutDir, fileName);
    if (!filePath.startsWith(resolvedOutDir + path.sep)) {
      return {
        sceneId: seg.sceneId,
        ok: false,
        timestampSec,
        error: 'Invalid preview output path',
      };
    }

    const args: string[] = [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-threads',
      String(ffmpegThreads),
    ];
    if (!local) {
      args.push('-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '2');
      if (opts.headersArgs?.length) {
        args.push(...opts.headersArgs);
      }
    }
    args.push(
      '-ss',
      timestampSec.toFixed(2),
      '-i',
      src,
      '-frames:v',
      '1',
      '-vf',
      'scale=480:-2:flags=fast_bilinear',
      '-q:v',
      '4',
      filePath
    );

    try {
      await runExecFileAsync(FFMPEG_BIN, args, timeoutMs, opts.signal);
      const check = isValidJpegFile(filePath);
      if (!check.ok) {
        try {
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        } catch {
          // Ignore cleanup error
        }
        return {
          sceneId: seg.sceneId,
          ok: false,
          timestampSec,
          error: 'No se pudo extraer un fotograma JPEG válido en ese timestamp.',
        };
      }
      return {
        sceneId: seg.sceneId,
        ok: true,
        timestampSec,
        fileName,
        filePath,
        byteSize: check.byteSize,
      };
    } catch (err) {
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch {
        // Ignore cleanup error
      }
      return {
        sceneId: seg.sceneId,
        ok: false,
        timestampSec,
        error: err instanceof Error ? err.message.slice(0, 180) : 'FFmpeg preview failed',
      };
    }
  };

  const workers = Array.from(
    { length: Math.min(maxConcurrency, clampedSegments.length) },
    async () => {
      while (cursor < clampedSegments.length) {
        if (opts.signal?.aborted) break;
        const idx = cursor++;
        results[idx] = await extractOne(clampedSegments[idx]);
      }
    }
  );

  await Promise.all(workers);

  const filledResults = results.map((r, idx) =>
    r || {
      sceneId: clampedSegments[idx].sceneId,
      ok: false,
      timestampSec: clampedSegments[idx].startSec,
      error: 'Cancelled',
    }
  );
  const succeededCount = filledResults.filter((r) => r.ok).length;
  const failedCount = filledResults.length - succeededCount;

  return {
    results: filledResults,
    elapsedMs: Date.now() - startedAt,
    succeededCount,
    failedCount,
  };
}
