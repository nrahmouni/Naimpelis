/**
 * @module server/services/cineStudioLightweightService
 * @description Fast, zero-full-download workflow engine for CineStudio Pro 3.0:
 * 1. Header-only FFprobe metadata inspection (duration, FPS, resolution) without downloading the movie.
 * 2. Instant Lightweight Script Pack (.ZIP) containing metadata, SRT, Master Prompt V3, JSON Schema V3, and example.
 * 3. Optional selective segment preview extraction (fast FFmpeg input-seek for chosen segments only).
 * ZERO internal generative AI.
 */

import { execFile } from 'child_process';
import { DEFAULT_CINESTUDIO_CONTENT_PLAN } from '../../shared/cineStudioViralStudio.ts';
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
import type {
  CineStudioDialoguePeak,
  CineStudioDubbingVariant,
  CineStudioExportProfile,
  CineStudioReframeMode,
  CineStudioSubtitlePreset,
} from '../../shared/cineStudioTypes';
import type { CineStudioV2Framing } from '../../shared/cineStudioV2';
import {
  buildCaptionPresetsPayload,
  buildRetentionGuidelinesPayload,
  getViralEditingProfile,
  VIRAL_EDITING_PROFILES,
  type CineStudioReferenceProfile,
  type PerformanceInsightsReport,
  type ViralEditingProfileId,
  type ViralTrendRegion,
  type ViralTrendSnapshot,
} from '../../shared/cineStudioViralStudio';
import type { CineStudioEndingMode } from '../../shared/cineStudioTypes';
import { ENV, ROOT_DIR } from '../config/env';
import { FFMPEG_BIN, FFPROBE_BIN } from '../routes/proxies/proxyUtils';
import { validateSafeOutboundUrl } from '../utils/ssrfGuard';
import {
  isHlsMediaUrl,
  isLocalFilesystemPath,
  sanitizeMediaUrlForLog,
} from './cineStudioMediaCacheService';
import { applySrtOffsetAndDrift, parseSrtToCuesMs } from './cineStudioReferencePackService';
import {
  calibrateSrtAgainstVideoAudio,
  extractSrtDialoguePeaks,
  parseSrtCuesRobust,
} from './srtAutoCalibrationService';
import {
  estimateTextTokens,
  type ScreenplayContextMode,
  type ScreenplayLightPackBundle,
} from '../../shared/screenplayTypes';
import { buildCompactScreenplayMarkdownForSingleFile } from './screenplay/screenplayAligner';
import { buildScreenplayLightPackBundle } from './screenplay/screenplayService';
import { getPerformanceReport, listSavedEditingProfiles } from './viralPerformanceStore';
import { getViralTrendSnapshot } from './viralTrendRadarService';
import { getTranscriberStatus } from './cineStudioWhisperService';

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
  includeScreenplay?: boolean;
  includeVisualRefs?: boolean;
  screenplayDocId?: string | null;
  screenplayMovieKey?: string;
  bridgeSrtText?: string;
  screenplayBundle?: ScreenplayLightPackBundle | null;
  visualRefNote?: string;
  originalTitle?: string;
  tmdbId?: string;
  imdbId?: string;
  director?: string;
  writer?: string;
  voiceId?: string;
  dubbingVariant?: CineStudioDubbingVariant;
  reframeMode?: CineStudioReframeMode;
  targetNarrationRatio?: number;
  targetClipRatio?: number;
  exportProfile?: CineStudioExportProfile;
  includeRecapParts?: boolean;
  includeViralClips?: boolean;
  viralClipCount?: number;
  viralClipDurationSec?: 25 | 35 | 45 | 60;
  editingProfileId?: ViralEditingProfileId;
  endingMode?: CineStudioEndingMode;
  captionPreset?: CineStudioSubtitlePreset;
  includeViralContext?: boolean;
  viralRegion?: ViralTrendRegion;
  viralBundle?: {
    trends?: ViralTrendSnapshot | null;
    savedProfiles?: CineStudioReferenceProfile[];
    performanceInsights?: PerformanceInsightsReport | null;
  };
  includeHookB?: boolean;
  hideMovieTitleInSeo?: boolean;
  syncConfidence?: number;
  sourceHeadersArgs?: string[];
  audioStreamIndex?: number;
  autoPreCalibrate?: boolean;
  transcriberReady?: boolean;
  transcriberEngine?: 'whisper_http' | 'whisper_cpp' | 'ffmpeg_whisper' | 'audio_aligner_only';
  transcriberModel?: string | null;
}

function mapReframeModeToV2Framing(mode?: CineStudioReframeMode): CineStudioV2Framing {
  if (mode === 'full_vertical') return 'full_vertical';
  if (mode === 'cinematic_hybrid') return 'cinematic_hybrid';
  if (mode === 'letterbox_blur') return 'blurred_background';
  if (mode === 'letterbox_black') return 'original_cinema';
  if (mode === 'smart_pan') return 'blurred_background';
  return 'blurred_background';
}

export interface LightweightPackManifest {
  packType: 'lightweight_research';
  schemaVersion: '3.0';
  contextMode: ScreenplayContextMode;
  contextModeLabel: string;
  estimatedTokens: number;
  generatedAt: string;
  movie: {
    title: string;
    originalTitle?: string;
    year?: string;
    tmdbId?: string;
    imdbId?: string;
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
  screenplay: {
    included: boolean;
    docId?: string;
    documentType?: string;
    language?: string;
    relevanceScore?: number;
    sceneCount: number;
    alignmentPercent?: number;
    referenceOnly?: boolean;
  };
  workflow: {
    partCount: number;
    targetPartDurationSec: number;
    resolution: '720x1280' | '1080x1920';
    requiresVisualPack: false;
    includeVisualRefs: boolean;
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

const LIGHTWEIGHT_PROBE_CACHE_TTL_MS = 5 * 60_000;
const LIGHTWEIGHT_PROBE_CACHE_MAX_ENTRIES = 200;
const lightweightProbeCache = new Map<string, { expiresAt: number; stdout: string }>();
const lightweightProbeInFlight = new Map<string, Promise<string>>();

async function runCachedLightweightProbe(
  src: string,
  local: boolean,
  args: string[],
  timeoutMs: number
): Promise<string> {
  let key: string;
  try {
    let fileVersion: Array<number | string> | undefined;
    if (local) {
      const st = await fs.promises.stat(src);
      fileVersion = [fs.realpathSync(src), st.size, st.mtimeMs, st.ctimeMs, st.ino];
    }
    // Hash the request so signed URLs and request headers are not retained as cache keys.
    key = crypto.createHash('sha256').update(JSON.stringify([args, fileVersion])).digest('hex');
  } catch {
    return (await runExecFileAsync(FFPROBE_BIN, args, timeoutMs)).stdout;
  }

  const cached = lightweightProbeCache.get(key);
  if (cached) {
    if (cached.expiresAt > Date.now()) {
      lightweightProbeCache.delete(key);
      lightweightProbeCache.set(key, cached);
      return cached.stdout;
    }
    lightweightProbeCache.delete(key);
  }

  // Keep different timeout budgets independent.
  const flightKey = `${key}:${timeoutMs}`;
  const existing = lightweightProbeInFlight.get(flightKey);
  if (existing) return existing;

  const pending = (async () => {
    const { stdout } = await runExecFileAsync(FFPROBE_BIN, args, timeoutMs);
    try {
      const parsed = JSON.parse(stdout) as FfprobeOutput;
      const duration = Number(parsed.format?.duration);
      const hasVideo = Array.isArray(parsed.streams) && parsed.streams.some((s) => s.codec_type === 'video');
      if (hasVideo && Number.isFinite(duration) && duration > 1) {
        lightweightProbeCache.delete(key);
        lightweightProbeCache.set(key, {
          expiresAt: Date.now() + LIGHTWEIGHT_PROBE_CACHE_TTL_MS,
          stdout,
        });
        while (lightweightProbeCache.size > LIGHTWEIGHT_PROBE_CACHE_MAX_ENTRIES) {
          const oldest = lightweightProbeCache.keys().next().value;
          if (oldest === undefined) break;
          lightweightProbeCache.delete(oldest);
        }
      }
    } catch {
      // Let the caller handle invalid probe output.
    }
    return stdout;
  })();
  lightweightProbeInFlight.set(flightKey, pending);
  try {
    return await pending;
  } finally {
    if (lightweightProbeInFlight.get(flightKey) === pending) lightweightProbeInFlight.delete(flightKey);
  }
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
      const safetyCheck = await validateSafeOutboundUrl(src);
      if (!safetyCheck.safe) {
        return {
          ...base,
          probeNotice: `Fuente remota bloqueada por seguridad: ${safetyCheck.reason || 'URL no permitida'}`,
        };
      }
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
    const stdout = await runCachedLightweightProbe(src, local, args, timeoutMs);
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

export interface SrtDialectReport {
  detectedVariant: 'es-ES' | 'es-LAT' | 'en' | 'unknown';
  expectedVariant: 'es-ES' | 'es-LAT' | 'en-US' | 'en-GB';
  mismatch: boolean;
  evidence: string[];
  warning?: string;
}

const SRT_LAT_HEADER_RE = /\b(latin\s*american\s*spanish|espa[ñn]ol\s*latino|central\s*enter\s*m[eé]xico|doblaje\s*latino)\b/i;
const SRT_ES_HEADER_RE = /\b(castilian\s*spanish|espa[ñn]ol\s*de\s*espa[ñn]a|castellano\s*de\s*espa[ñn]a)\b/i;
const SRT_LAT_LEXEME_RE = /\b(carajo|chamarra|computadora|celular|platicar|ahorita|nom[aá]s|chingar|pendej[oa]|pinche|hotdog|departamento|estacionamiento|carro)\b/gi;
const SRT_ES_LEXEME_RE = /\b(vosotros|vosotras|m[oó]vil|ordenador|coche|conducir|chaval|t[ií]o|t[ií]a|hostia|joder|gilipollas|mogoll[oó]n|guay|currar|vale)\b/gi;

export function detectSrtDialectMismatch(
  srtText: string,
  expectedLang: 'ES' | 'LAT' | 'VOSE' | 'EN',
  dubbingVariant?: string
): SrtDialectReport {
  const expectedVariant: SrtDialectReport['expectedVariant'] =
    dubbingVariant === 'es-ES' || dubbingVariant === 'es-LAT' || dubbingVariant === 'en-US' || dubbingVariant === 'en-GB'
      ? dubbingVariant
      : expectedLang === 'LAT'
        ? 'es-LAT'
        : expectedLang === 'EN'
          ? 'en-US'
          : 'es-ES';

  const text = String(srtText || '').trim();
  if (!text) {
    return { detectedVariant: 'unknown', expectedVariant, mismatch: false, evidence: [] };
  }

  const evidence: string[] = [];
  let detectedVariant: SrtDialectReport['detectedVariant'] = 'unknown';

  const latHeaderMatch = text.match(SRT_LAT_HEADER_RE);
  const esHeaderMatch = text.match(SRT_ES_HEADER_RE);
  const latLexMatches = text.match(SRT_LAT_LEXEME_RE) || [];
  const esLexMatches = text.match(SRT_ES_LEXEME_RE) || [];

  if (latHeaderMatch) {
    detectedVariant = 'es-LAT';
    evidence.push(`marca "${latHeaderMatch[0]}"`);
  } else if (esHeaderMatch) {
    detectedVariant = 'es-ES';
    evidence.push(`marca "${esHeaderMatch[0]}"`);
  } else if (latLexMatches.length >= 3 && latLexMatches.length >= esLexMatches.length * 2) {
    detectedVariant = 'es-LAT';
    evidence.push(`${latLexMatches.length} modismos LAT`);
  } else if (esLexMatches.length >= 3 && esLexMatches.length >= latLexMatches.length * 2) {
    detectedVariant = 'es-ES';
    evidence.push(`${esLexMatches.length} modismos es-ES`);
  }

  const mismatch =
    (expectedVariant === 'es-ES' && detectedVariant === 'es-LAT') ||
    (expectedVariant === 'es-LAT' && detectedVariant === 'es-ES');

  const warning = mismatch
    ? `El SRT adjunto parece ${detectedVariant} (${evidence.join(', ')}), pero el idioma/doblaje objetivo es ${expectedVariant}. Verifica que coincida con el audio real del vídeo antes de quemar subtítulos.`
    : undefined;

  return { detectedVariant, expectedVariant, mismatch, evidence, warning };
}

function buildLightweightReadme(opts: {
  title: string;
  year?: string;
  partCount: number;
  targetPartDurationSec: number;
  includeRecapParts: boolean;
  includeViralClips: boolean;
  viralClipCount: number;
  viralClipDurationSec: number;
  hasSrt: boolean;
  srtFileName: string;
  hasAlignedSrt: boolean;
  durationFormatted?: string;
  fps?: number;
  srtWarning?: string;
}): string {
  const formatLine = opts.includeRecapParts && opts.includeViralClips
    ? `${opts.partCount} partes de ~${opts.targetPartDurationSec}s + ${opts.viralClipCount} clips virales (~${opts.viralClipDurationSec}s c/u) · 720×1280 vertical · -14 LUFS`
    : opts.includeRecapParts
      ? `${opts.partCount} partes de ~${opts.targetPartDurationSec}s · 720×1280 vertical · -14 LUFS`
      : `${opts.viralClipCount} clips virales independientes (~${opts.viralClipDurationSec}s c/u) · 720×1280 vertical · -14 LUFS`;
  const lines = [
    `# CineStudio Pro 3.3 — Paquete Viral Ligero de Guion (${opts.title}${opts.year ? ` (${opts.year})` : ''})`,
    '',
    'Este paquete NO descarga la película completa ni incluye mosaicos de fotogramas.',
    'Está diseñado para un flujo viral en 2 fases con tu IA externa (ChatGPT, Gemini, Claude o Perplexity con búsqueda web activa):',
    '1. **Fase 1 (Investigación en Internet)**: la IA busca la trama real, los giros, las frases icónicas (IMDb Quotes) y las escenas más virales de la película en TikTok/YouTube/Reddit.',
    '2. **Fase 2 (Cuadre milimétrico con el SRT)**: la IA cruza cada escena viral con su línea exacta del `.srt` (+0.25 s de entrada / +0.35 s de salida) y entrega un `.json` V3 descargable listo para importar en CineStudio Pro.',
    '',
    '## Archivos incluidos',
    '- `PROMPT_MAESTRO.md`: instrucciones exactas (Fase 1 investigación viral + Fase 2 cuadre milimétrico SRT).',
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
    `- Formato objetivo: ${formatLine}`,
    ...(opts.srtWarning ? [`- **Alerta SRT:** ${opts.srtWarning}`] : []),
    '',
    '## Regla estricta de honestidad visual y sincronización',
    '- NO incluyas `verification.status = "frame_verified"` porque este paquete no contiene fotogramas extraídos.',
    '- Usa `research_inferred`, `srt_inferred` o `unverified` con `referenceIds: []`.',
    '- Al importar el `.json` en CineStudio Pro, el motor ajusta automáticamente cortes de clips al `.srt`, sincroniza subtítulos karaoke al milisegundo y garantiza la duración mínima objetivo.',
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
  const exportProfile: CineStudioExportProfile =
    opts.exportProfile ||
    (typeof opts.targetPartDurationSec === 'number' && opts.targetPartDurationSec >= 65
      ? 'classic'
      : 'viral_growth_55s');
  const includeRecapParts = opts.includeRecapParts !== false;
  const includeViralClips =
    opts.includeViralClips !== undefined ? Boolean(opts.includeViralClips) : true;
  const effectiveIncludeRecap = includeRecapParts || !includeViralClips;
  const effectiveIncludeViral = includeViralClips || !effectiveIncludeRecap;
  const viralClipCount = effectiveIncludeViral
    ? Math.max(1, Math.min(5, Math.round(opts.viralClipCount ?? 3)))
    : 0;
  const viralClipDurationSec: 25 | 35 | 45 | 60 =
    opts.viralClipDurationSec === 25 ||
    opts.viralClipDurationSec === 35 ||
    opts.viralClipDurationSec === 45 ||
    opts.viralClipDurationSec === 60
      ? opts.viralClipDurationSec
      : DEFAULT_CINESTUDIO_CONTENT_PLAN.viralClipDurationSec;
  const editingProfileId: ViralEditingProfileId = opts.editingProfileId || 'viral_fast';
  const endingMode: CineStudioEndingMode = opts.endingMode || 'cliffhanger_cut';
  const captionPreset: CineStudioSubtitlePreset = opts.captionPreset || 'viral_karaoke';
  const includeViralContext = opts.includeViralContext !== false;
  const includeHookB = opts.includeHookB !== false;
  const hideMovieTitleInSeo = opts.hideMovieTitleInSeo ?? DEFAULT_CINESTUDIO_CONTENT_PLAN.hideMovieTitleInSeo;
  const partCount = effectiveIncludeRecap
    ? Math.max(
        1,
        Math.min(6, Math.round(opts.partCount || DEFAULT_CINESTUDIO_CONTENT_PLAN.partCount))
      )
    : 0;
  const defaultPartDur =
    exportProfile === 'viral_growth_55s' ? 55 : exportProfile === 'viral_standard_75s' ? 75 : 75;
  const targetPartDurationSec = Math.max(
    40,
    Math.min(120, Math.round(opts.targetPartDurationSec || defaultPartDur))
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
  const robustCues = rawSrt ? parseSrtCuesRobust(rawSrt) : [];
  const lastCueEndMs = parsedCues.length ? parsedCues[parsedCues.length - 1].endMs : undefined;
  const effectiveDurationMs =
    typeof opts.durationMs === 'number' && Number.isFinite(opts.durationMs) && opts.durationMs > 1000
      ? Math.round(opts.durationMs)
      : lastCueEndMs;
  const durationFormatted = effectiveDurationMs
    ? formatMsToTimestamp(effectiveDurationMs)
    : undefined;
  const dialoguePeaks: CineStudioDialoguePeak[] =
    robustCues.length >= 4
      ? extractSrtDialoguePeaks(robustCues, {
          durationSec: effectiveDurationMs ? effectiveDurationMs / 1000 : undefined,
          maxPeaks: 12,
        })
      : [];

  const needsAlignedSrt =
    parsedCues.length > 0 && (srtOffsetMs !== 0 || Math.abs(srtDriftRatio - 1.0) > 0.0001);
  const alignedSrt = needsAlignedSrt
    ? applySrtOffsetAndDrift(parsedCues, srtOffsetMs, srtDriftRatio, effectiveDurationMs)
        .alignedSrtText
    : '';

  const includeScreenplay = opts.includeScreenplay !== false;
  const includeVisualRefs = Boolean(opts.includeVisualRefs);
  const screenplayBundle =
    opts.screenplayBundle !== undefined
      ? opts.screenplayBundle
      : buildScreenplayLightPackBundle({
          docId: opts.screenplayDocId,
          includeScreenplay,
          srtText: rawSrt,
          bridgeSrtText: opts.bridgeSrtText,
          hasVisualRefs: includeVisualRefs,
          hasResearchMetadata: true,
          movieKey: opts.screenplayMovieKey,
        });

  const spDoc = includeScreenplay ? screenplayBundle?.doc || null : null;
  const spAlign = includeScreenplay ? screenplayBundle?.alignment || null : null;
  const hasScreenplayDoc = Boolean(spDoc);
  const includeOriginalScreenplayText = Boolean(
    spDoc && !spDoc.referenceOnly && spDoc.rawText && spDoc.downloadAllowed && (spDoc.redistributionAllowed || spDoc.providerId === 'manual')
  );
  const includeCleanScreenplay = Boolean(spDoc && !spDoc.referenceOnly && spDoc.cleanMarkdown);

  const srtZipFileName = 'subtitles.srt';
  const files: string[] = [
    'README.md',
    'PROMPT_MAESTRO.md',
    'manifest.json',
    'movie_metadata.json',
    'JSON_V3_SCHEMA.json',
    'example_v3.json',
  ];
  if (rawSrt) files.push(srtZipFileName);
  if (needsAlignedSrt && alignedSrt) files.push('subtitles_aligned.srt');

  if (includeOriginalScreenplayText) files.push('screenplay/screenplay_original.txt');
  if (includeCleanScreenplay) files.push('screenplay/screenplay_clean.md');
  if (hasScreenplayDoc) files.push('screenplay/screenplay_metadata.json');
  if (screenplayBundle && (screenplayBundle.sourceReferences.length > 0 || hasScreenplayDoc)) {
    files.push('screenplay/screenplay_sources.json');
  }
  if (spAlign) files.push('screenplay/screenplay_alignment.json');
  if (screenplayBundle && screenplayBundle.sceneContext.length > 0) {
    files.push('screenplay/scene_context.json');
  }
  if (screenplayBundle && screenplayBundle.characterIndex.length > 0) {
    files.push('research/character_index.json');
  }
  if (screenplayBundle && screenplayBundle.sourceReferences.length > 0) {
    files.push('research/source_references.json');
  }
  if (screenplayBundle && screenplayBundle.narrativeTimeline.length > 0) {
    files.push('research/narrative_timeline.json');
  }
  if (spAlign) files.push('qa/alignment_report.json');
  if (screenplayBundle) files.push('qa/source_quality_report.json');

  const publicSourceVideoUrl = resolveExternalSourceVideoUrl(opts.sourceVideoUrl, {
    pageUrl: opts.pageUrl,
    sourceUrl: opts.sourcePageUrl,
    movidyUrl: opts.movidyUrl,
    gnulaUrl: opts.gnulaUrl,
    vestUrl: opts.vestUrl,
    publicOrigin: opts.publicBaseUrl || ENV.publicBaseUrl,
  });

  const effectiveContextMode = screenplayBundle?.qualityReport.contextMode || (rawSrt ? 'C' : 'D');
  const effectiveContextModeLabel =
    screenplayBundle?.qualityReport.contextModeLabel ||
    (rawSrt ? 'Modo C — Contexto ligero (SRT + investigación)' : 'Modo D — Contexto limitado (únicamente SRT)');

  const effectiveFraming = mapReframeModeToV2Framing(opts.reframeMode);
  const defaultNarRatio = exportProfile === 'viral_growth_55s' ? 0.8 : 0.7;
  const targetNarRatio =
    typeof opts.targetNarrationRatio === 'number' && Number.isFinite(opts.targetNarrationRatio)
      ? Math.max(0.2, Math.min(0.95, Number(opts.targetNarrationRatio.toFixed(2))))
      : defaultNarRatio;
  const targetClipRatio =
    typeof opts.targetClipRatio === 'number' && Number.isFinite(opts.targetClipRatio)
      ? Math.max(0.05, Math.min(0.8, Number(opts.targetClipRatio.toFixed(2))))
      : Number((1 - targetNarRatio).toFixed(2));

  const selectedProfile = getViralEditingProfile(editingProfileId);
  const viralTrends = opts.viralBundle?.trends || null;
  const savedProfiles = opts.viralBundle?.savedProfiles || [];
  const performanceInsights = opts.viralBundle?.performanceInsights || null;

  if (includeViralContext) {
    files.push(
      'viral/editing_profiles.json',
      'viral/retention_guidelines.json',
      'viral/caption_presets.json'
    );
    if (viralTrends) files.push('viral/viral_trends.json');
    if (performanceInsights) files.push('viral/performance_insights.json');
  }

  const srtDialectReport = detectSrtDialectMismatch(rawSrt, opts.lang, opts.dubbingVariant);
  const uncalibratedSyncWarning =
    rawSrt && (typeof opts.syncConfidence !== 'number' || opts.syncConfidence < 0.2) && srtOffsetMs === 0
      ? 'Subtítulos sin calibración de audio confirmada (syncConfidence no disponible o <0.2): podrían tener desfase frente al montaje real.'
      : undefined;
  const combinedSrtWarning = [srtDialectReport.warning, uncalibratedSyncWarning]
    .filter((w): w is string => Boolean(w))
    .join(' ');
  const cinemaTrendKeywords = viralTrends
    ? viralTrends.keywords.filter((k) => k.category === 'cinema').slice(0, 5)
    : [];

  const masterPrompt = buildCineStudioV3MasterPrompt({
    title,
    year,
    mediaType,
    season: opts.season,
    episode: opts.episode,
    partCount,
    includeRecapParts: effectiveIncludeRecap,
    exportProfile,
    includeViralClips: effectiveIncludeViral,
    viralClipCount,
    viralClipDurationSec,
    editingProfileId,
    endingMode,
    captionPreset,
    includeHookB,
    hideMovieTitleInSeo,
    dialoguePeaks,
    targetPartDurationSec,
    lang: opts.lang,
    dubbingVariant: opts.dubbingVariant,
    voiceId: opts.voiceId,
    framing: effectiveFraming,
    targetNarrationRatio: targetNarRatio,
    targetClipRatio,
    spoilerFree: opts.spoilerFree,
    resolution,
    durationMs: effectiveDurationMs,
    fps: opts.fps,
    srtOffsetMs,
    srtDriftRatio,
    syncConfidence: opts.syncConfidence,
    videoId: opts.videoId,
    sourceVideoUrl: publicSourceVideoUrl,
    srtFileName: rawSrt ? srtZipFileName : null,
    hasVisualRefPack: includeVisualRefs,
    transcriberReady: opts.transcriberReady,
    transcriberEngine: opts.transcriberEngine,
    transcriberModel: opts.transcriberModel,
    ...(combinedSrtWarning ? { srtDialectWarning: combinedSrtWarning } : {}),
    ...(includeViralContext
      ? {
          viralContextFiles: files.filter((f) => f.startsWith('viral/')),
          viralTrendsSummary: viralTrends
            ? [
                `Región ${viralTrends.region}`,
                viralTrends.hashtags.length > 0
                  ? `Hashtags: ${viralTrends.hashtags.slice(0, 6).map((h) => h.tag).join(' ')}`
                  : '',
                cinemaTrendKeywords.length > 0
                  ? `Keywords cine: ${cinemaTrendKeywords.map((k) => k.keyword).join(', ')}`
                  : '',
                viralTrends.moviesAndSeries.length > 0
                  ? `Títulos en auge: ${viralTrends.moviesAndSeries.slice(0, 4).map((m) => m.title).join(', ')}`
                  : '',
              ]
                .filter(Boolean)
                .join(' · ')
            : undefined,
          performanceInsightsSummary:
            performanceInsights && performanceInsights.status === 'ready'
              ? performanceInsights.topWinningPatterns.join(' ')
              : undefined,
          customProfileSummary:
            savedProfiles.length > 0
              ? `${savedProfiles[0].name} (${savedProfiles[0].metrics.cutsPerMinute} cortes/min, plano medio ${savedProfiles[0].metrics.avgShotDurationSec}s, ${savedProfiles[0].metrics.first3SecCutCount} cortes en 0-3s)`
              : `Perfil ${selectedProfile.name}: ${selectedProfile.cutsPerMinuteTarget} cortes/min, plano medio ${selectedProfile.avgShotDurationSec}s`,
        }
      : {}),
    screenplayContext: {
      mode: effectiveContextMode,
      hasScreenplay: hasScreenplayDoc,
      documentTypeLabel: spDoc?.documentTypeLabel,
      language: spDoc?.language,
      sceneCount: spDoc?.scenes.length ?? 0,
      alignmentPercent: spAlign?.alignmentPercent ?? 0,
      deletedScenesCount: spAlign?.deletedScenesCount ?? 0,
      modifiedDialoguesCount: spAlign?.modifiedDialoguesCount ?? 0,
      reorderedScenesCount: spAlign?.reorderedScenesCount ?? 0,
      addedSequencesCount: spAlign?.addedSequencesCount ?? 0,
      relevanceScore: spDoc?.relevanceScore,
      sourceUrl: spDoc?.sourceUrl,
      referenceOnly: spDoc?.referenceOnly,
    },
  });

  const exampleJson = buildCineStudioV3MinimalExample({
    title,
    year,
    lang: opts.lang,
    dubbingVariant: opts.dubbingVariant,
    voiceId: opts.voiceId,
    framing: effectiveFraming,
    resolution,
    exportProfile,
    includeRecapParts: effectiveIncludeRecap,
    includeViralClips: effectiveIncludeViral,
    captionPreset,
    includeHookB,
    hideMovieTitleInSeo,
    targetPartDurationSec,
    targetNarrationRatio: targetNarRatio,
    targetClipRatio,
    durationMs: effectiveDurationMs,
    fps: opts.fps,
    videoId: opts.videoId,
    srtOffsetMs,
    srtDriftRatio,
    mode: includeVisualRefs ? 'visual_pack' : 'lightweight_research',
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
      ...(typeof opts.syncConfidence === 'number' ? { syncConfidence: opts.syncConfidence } : {}),
      ...(rawSrt
        ? {
            dialectDetected: srtDialectReport.detectedVariant,
            dialectMismatch: srtDialectReport.mismatch,
            ...(combinedSrtWarning ? { warning: combinedSrtWarning } : {}),
          }
        : {}),
    },
    ...(subtitleTimelineSummary.length > 0 ? { subtitleTimelineSummary } : {}),
    ...(dialoguePeaks.length > 0 ? { dialoguePeaks } : {}),
    exportDefaults: {
      exportProfile,
      includeRecapParts: effectiveIncludeRecap,
      includeViralClips: effectiveIncludeViral,
      viralClipCount,
      viralClipDurationSec,
      editingProfileId,
      endingMode,
      captionPreset,
      includeHookB,
      hideMovieTitleInSeo,
      partCount,
      targetPartDurationSec,
      minPartDurationSec: targetPartDurationSec,
      idealPartDurationRangeSec: [targetPartDurationSec + 2, targetPartDurationSec + 8],
      qualityProfile: 'balanced',
      fps: 30,
      resolution,
      aspectRatio: '9:16',
      framing: effectiveFraming,
      ...(opts.dubbingVariant ? { dubbingVariant: opts.dubbingVariant } : {}),
      ...(opts.voiceId ? { voiceId: opts.voiceId } : {}),
      normalizeLUFS: -14,
      targetNarrationRatio: targetNarRatio,
      targetClipRatio,
      hookStyle: 'cold_open_montage',
      audioProfile: 'neural_tts_and_dynamic_captions',
    },
  };

  const readmeText = buildLightweightReadme({
    title,
    year,
    partCount,
    targetPartDurationSec,
    includeRecapParts: effectiveIncludeRecap,
    includeViralClips: effectiveIncludeViral,
    viralClipCount,
    viralClipDurationSec,
    hasSrt: Boolean(rawSrt),
    srtFileName: srtZipFileName,
    hasAlignedSrt: Boolean(needsAlignedSrt && alignedSrt),
    durationFormatted,
    fps: opts.fps,
    ...(combinedSrtWarning ? { srtWarning: combinedSrtWarning } : {}),
  });

  const safeBase = slugifySafeFileBase(year ? `${title}_${year}` : title);

  const screenplayMetadataJson = spDoc
    ? JSON.stringify(
        {
          docId: spDoc.docId,
          title: spDoc.title,
          year: spDoc.year,
          author: spDoc.author,
          language: spDoc.language,
          providerId: spDoc.providerId,
          providerName: spDoc.providerName,
          sourceUrl: spDoc.sourceUrl,
          format: spDoc.format,
          documentType: spDoc.documentType,
          documentTypeLabel: spDoc.documentTypeLabel,
          relevanceScore: spDoc.relevanceScore,
          downloadAllowed: spDoc.downloadAllowed,
          redistributionAllowed: spDoc.redistributionAllowed,
          licenseNote: spDoc.licenseNote,
          referenceOnly: Boolean(spDoc.referenceOnly),
          sceneCount: spDoc.scenes.length,
          dialogueCount: spDoc.quality.dialogueCount,
          characterCount: spDoc.characters.length,
          wordCount: spDoc.quality.wordCount,
          quality: spDoc.quality,
        },
        null,
        2
      )
    : null;

  const extraZipFiles: Record<string, string> = {};
  if (includeOriginalScreenplayText && spDoc) {
    extraZipFiles['screenplay/screenplay_original.txt'] = spDoc.rawText;
  }
  if (includeCleanScreenplay && spDoc) {
    extraZipFiles['screenplay/screenplay_clean.md'] = spDoc.cleanMarkdown;
  }
  if (screenplayMetadataJson) {
    extraZipFiles['screenplay/screenplay_metadata.json'] = screenplayMetadataJson;
  }
  if (screenplayBundle && (screenplayBundle.sourceReferences.length > 0 || hasScreenplayDoc)) {
    extraZipFiles['screenplay/screenplay_sources.json'] = JSON.stringify(
      {
        providersConsulted: screenplayBundle.providersConsulted || [],
        sources: screenplayBundle.sourceReferences,
      },
      null,
      2
    );
  }
  if (spAlign) {
    extraZipFiles['screenplay/screenplay_alignment.json'] = JSON.stringify(spAlign, null, 2);
    extraZipFiles['qa/alignment_report.json'] = JSON.stringify(
      {
        docId: spAlign.docId,
        alignedAt: spAlign.alignedAt,
        scriptLanguage: spAlign.scriptLanguage,
        srtLanguage: spAlign.srtLanguage,
        usedBridgeSrt: spAlign.usedBridgeSrt,
        totalScenes: spAlign.totalScenes,
        alignedScenes: spAlign.alignedScenes,
        alignmentPercent: spAlign.alignmentPercent,
        averageConfidence: spAlign.averageConfidence,
        matchedDialogues: spAlign.matchedDialogues,
        totalScriptDialogues: spAlign.totalScriptDialogues,
        deletedScenesCount: spAlign.deletedScenesCount,
        modifiedDialoguesCount: spAlign.modifiedDialoguesCount,
        reorderedScenesCount: spAlign.reorderedScenesCount,
        addedSequencesCount: spAlign.addedSequencesCount,
        diffs: spAlign.diffs,
        warnings: spAlign.warnings,
      },
      null,
      2
    );
  }
  if (screenplayBundle && screenplayBundle.sceneContext.length > 0) {
    extraZipFiles['screenplay/scene_context.json'] = JSON.stringify(
      screenplayBundle.sceneContext,
      null,
      2
    );
  }
  if (screenplayBundle && screenplayBundle.characterIndex.length > 0) {
    extraZipFiles['research/character_index.json'] = JSON.stringify(
      screenplayBundle.characterIndex,
      null,
      2
    );
  }
  if (screenplayBundle && screenplayBundle.sourceReferences.length > 0) {
    extraZipFiles['research/source_references.json'] = JSON.stringify(
      screenplayBundle.sourceReferences,
      null,
      2
    );
  }
  if (screenplayBundle && screenplayBundle.narrativeTimeline.length > 0) {
    extraZipFiles['research/narrative_timeline.json'] = JSON.stringify(
      screenplayBundle.narrativeTimeline,
      null,
      2
    );
  }
  if (screenplayBundle) {
    extraZipFiles['qa/source_quality_report.json'] = JSON.stringify(
      screenplayBundle.qualityReport,
      null,
      2
    );
  }
  if (includeViralContext) {
    extraZipFiles['viral/editing_profiles.json'] = JSON.stringify(
      {
        selectedProfileId: editingProfileId,
        builtInProfiles: VIRAL_EDITING_PROFILES,
        reverseEngineeredProfiles: savedProfiles,
      },
      null,
      2
    );
    extraZipFiles['viral/retention_guidelines.json'] = JSON.stringify(
      buildRetentionGuidelinesPayload(editingProfileId),
      null,
      2
    );
    extraZipFiles['viral/caption_presets.json'] = JSON.stringify(
      buildCaptionPresetsPayload(),
      null,
      2
    );
    if (viralTrends) {
      extraZipFiles['viral/viral_trends.json'] = JSON.stringify(viralTrends, null, 2);
    }
    if (performanceInsights) {
      extraZipFiles['viral/performance_insights.json'] = JSON.stringify(
        performanceInsights,
        null,
        2
      );
    }
  }

  const totalTextForTokens = [
    masterPrompt,
    JSON.stringify(movieMetadata),
    rawSrt,
    includeCleanScreenplay && spDoc
      ? buildCompactScreenplayMarkdownForSingleFile(spDoc.scenes)
      : '',
  ].join('\n');
  const estimatedTokens = estimateTextTokens(totalTextForTokens);

  const buildManifest = (totalSizeBytes: number): LightweightPackManifest => ({
    packType: 'lightweight_research',
    schemaVersion: '3.0',
    contextMode: effectiveContextMode,
    contextModeLabel: effectiveContextModeLabel,
    estimatedTokens,
    generatedAt,
    movie: {
      title,
      ...(opts.originalTitle ? { originalTitle: opts.originalTitle } : {}),
      year,
      ...(opts.tmdbId ? { tmdbId: opts.tmdbId } : {}),
      ...(opts.imdbId ? { imdbId: opts.imdbId } : {}),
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
    screenplay: {
      included: hasScreenplayDoc,
      ...(spDoc
        ? {
            docId: spDoc.docId,
            documentType: spDoc.documentType,
            language: spDoc.language,
            relevanceScore: spDoc.relevanceScore,
            referenceOnly: Boolean(spDoc.referenceOnly),
          }
        : {}),
      sceneCount: spDoc?.scenes.length ?? 0,
      ...(spAlign ? { alignmentPercent: spAlign.alignmentPercent } : {}),
    },
    workflow: {
      partCount,
      targetPartDurationSec,
      resolution,
      requiresVisualPack: false,
      includeVisualRefs,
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
    extraZipFiles,
    screenplayBundle,
    spDoc,
    spAlign,
    includeCleanScreenplay,
    effectiveContextMode,
    effectiveContextModeLabel,
    estimatedTokens,
    files,
    buildManifest,
  };
}

export function parseHeaderArgsToRecord(headerArgs?: string[]): Record<string, string> | undefined {
  if (!headerArgs?.length) return undefined;
  const out: Record<string, string> = {};
  for (let i = 0; i < headerArgs.length - 1; i += 1) {
    if (headerArgs[i] === '-headers') {
      const lines = headerArgs[i + 1].split(/\r?\n/);
      for (const line of lines) {
        const idx = line.indexOf(':');
        if (idx > 0) {
          out[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
        }
      }
    } else if (headerArgs[i] === '-user_agent' && headerArgs[i + 1]?.trim()) {
      out['User-Agent'] = headerArgs[i + 1].trim();
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Runs a bounded (<9.5s) header FFprobe + 2-point VAD SRT cross-correlation when
 * the caller didn't supply calibration metadata yet. Fails silently on timeout/error.
 */
export async function preCalibrateOptionsIfNeeded(
  opts: BuildLightweightPackOptions
): Promise<BuildLightweightPackOptions> {
  if (opts.autoPreCalibrate === false) return opts;
  const src = String(opts.sourceVideoUrl || '').trim();
  const hasCalibration =
    (typeof opts.srtOffsetMs === 'number' && opts.srtOffsetMs !== 0) ||
    (typeof opts.syncConfidence === 'number' && opts.syncConfidence > 0);
  if (!src || hasCalibration) return opts;

  const isLocal = isLocalFilesystemPath(src);
  const isHttp = /^https?:\/\//i.test(src);
  if (!isLocal && !isHttp) return opts;
  if (isHttp && !isLoopbackHttpUrl(src)) {
    try {
      const safetyCheck = await validateSafeOutboundUrl(src);
      if (!safetyCheck.safe) return opts;
    } catch {
      return opts;
    }
  }

  let nextOpts: BuildLightweightPackOptions = { ...opts };
  const deadlineMs = 9_200;
  const startedAt = Date.now();

  try {
    if (!nextOpts.durationMs || !nextOpts.fps) {
      const probed = await probeLightweightMovieMetadata({
        title: opts.title,
        year: opts.year,
        sourcePathOrUrl: src,
        headersArgs: opts.sourceHeadersArgs,
        timeoutMs: 4_000,
      });
      if (probed.durationMs && !nextOpts.durationMs) nextOpts.durationMs = probed.durationMs;
      if (probed.fps && !nextOpts.fps) nextOpts.fps = probed.fps;
      if (probed.width && !nextOpts.width) nextOpts.width = probed.width;
      if (probed.height && !nextOpts.height) nextOpts.height = probed.height;
    }

    const rawSrt = String(opts.srtText || '').trim();
    const cues = rawSrt ? parseSrtCuesRobust(rawSrt) : [];
    const durSec = (nextOpts.durationMs || 0) / 1000;
    const remainingMs = deadlineMs - (Date.now() - startedAt);
    if (cues.length >= 12 && durSec >= 180 && remainingMs >= 2_500) {
      const calAbort = new AbortController();
      const timeoutHandle = setTimeout(() => calAbort.abort(), remainingMs);
      try {
        const cal = await calibrateSrtAgainstVideoAudio({
          videoUrl: src,
          cues,
          videoDurationSec: durSec,
          audioStreamIndex: opts.audioStreamIndex,
          headers: parseHeaderArgsToRecord(opts.sourceHeadersArgs),
          signal: calAbort.signal,
        });
        if (cal && cal.syncConfidence >= 0.2) {
          nextOpts = {
            ...nextOpts,
            srtOffsetMs: cal.srtOffsetMs,
            srtDriftRatio: cal.srtDriftRatio,
            syncConfidence: cal.syncConfidence,
          };
        }
      } finally {
        clearTimeout(timeoutHandle);
      }
    }
  } catch {
    // Never block LightPack export on remote stream probing failures
  }
  return nextOpts;
}

async function enrichOptionsWithViralStudioBundle(
  opts: BuildLightweightPackOptions
): Promise<BuildLightweightPackOptions> {
  if (opts.includeViralContext === false || opts.viralBundle) {
    return opts;
  }
  const region: ViralTrendRegion = opts.viralRegion || 'ES';
  try {
    const [trends, savedProfiles, perfReport] = await Promise.all([
      getViralTrendSnapshot({ region, forceRefresh: false }).catch(() => null),
      Promise.resolve().then(() => listSavedEditingProfiles()),
      Promise.resolve().then(() => getPerformanceReport()),
    ]);
    return {
      ...opts,
      viralBundle: {
        trends,
        savedProfiles,
        performanceInsights: perfReport.insights,
      },
    };
  } catch {
    return opts;
  }
}

/**
 * Instantly packages a Lightweight Script Pack (.ZIP) with zero video downloads and zero frame extraction.
 */
export async function buildLightweightScriptPackZip(
  opts: BuildLightweightPackOptions
): Promise<LightweightPackResult> {
  const [calibratedOpts, viralEnriched, transcriberStatus] = await Promise.all([
    preCalibrateOptionsIfNeeded(opts),
    enrichOptionsWithViralStudioBundle(opts),
    opts.transcriberReady !== undefined ? Promise.resolve(null) : getTranscriberStatus().catch(() => null),
  ]);
  const mergedOpts: BuildLightweightPackOptions = {
    ...calibratedOpts,
    viralBundle: viralEnriched.viralBundle ?? calibratedOpts.viralBundle,
    transcriberReady: opts.transcriberReady ?? (transcriberStatus ? transcriberStatus.available : undefined),
    transcriberEngine: opts.transcriberEngine ?? transcriberStatus?.engine,
    transcriberModel: opts.transcriberModel ?? transcriberStatus?.modelName ?? null,
  };
  const contents = buildLightweightPackContents(mergedOpts);

  const zip = new JSZip();
  const draftManifest = contents.buildManifest(0);
  zip.file('README.md', contents.readmeText);
  zip.file('PROMPT_MAESTRO.md', contents.masterPrompt);
  zip.file('manifest.json', JSON.stringify(draftManifest, null, 2));
  zip.file('movie_metadata.json', contents.movieMetadataText);
  zip.file('JSON_V3_SCHEMA.json', contents.schemaText);
  zip.file('example_v3.json', contents.exampleJsonText);
  if (contents.rawSrt) {
    zip.file(contents.srtZipFileName, contents.rawSrt);
  }
  if (contents.needsAlignedSrt && contents.alignedSrt) {
    zip.file('subtitles_aligned.srt', contents.alignedSrt);
  }
  for (const [relPath, fileText] of Object.entries(contents.extraZipFiles)) {
    zip.file(relPath, fileText);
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
 * Async Markdown LightPack builder that pre-calibrates SRT offset/drift (<9.5s) before generating PROMPT_MAESTRO.md.
 */
export async function buildLightweightScriptPackMarkdownAsync(
  opts: BuildLightweightPackOptions
): Promise<LightweightPackMarkdownResult> {
  const [calibratedOpts, viralEnriched, transcriberStatus] = await Promise.all([
    preCalibrateOptionsIfNeeded(opts),
    enrichOptionsWithViralStudioBundle(opts),
    opts.transcriberReady !== undefined ? Promise.resolve(null) : getTranscriberStatus().catch(() => null),
  ]);
  return buildLightweightScriptPackMarkdown({
    ...calibratedOpts,
    viralBundle: viralEnriched.viralBundle ?? calibratedOpts.viralBundle,
    transcriberReady: opts.transcriberReady ?? (transcriberStatus ? transcriberStatus.available : undefined),
    transcriberEngine: opts.transcriberEngine ?? transcriberStatus?.engine,
    transcriberModel: opts.transcriberModel ?? transcriberStatus?.modelName ?? null,
  });
}

/**
 * Generates a single token-optimized Markdown file (.MD) with every essential file from the
 * enriched Lightweight Pack, avoiding duplicate verbatim content to reduce token usage.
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
        `> **Context Mode:** ${contents.effectiveContextModeLabel} | **Estimated tokens:** ~${contents.estimatedTokens.toLocaleString('en-US')}`,
        '> Attach this single `.md` file directly to your external AI chat (no `.zip` needed).',
        '> Read every section below (`PROMPT_MAESTRO.md`, `movie_metadata.json`, `JSON_V3_SCHEMA.json`, `example_v3.json`, screenplay context if present, and subtitles), follow every rule below, and respond with **only** the final valid JSON V3.',
        '',
        `**Included sections:** ${contents.files.map((f) => `\`${f}\``).join(' · ')}`,
        '',
      ]
    : [
        `# CineStudio Pro 3.0 — Paquete Ligero Todo-en-Uno (${displayTitle})`,
        '',
        `> **Modo de contexto:** ${contents.effectiveContextModeLabel} | **Tokens estimados:** ~${contents.estimatedTokens.toLocaleString('es-ES')}`,
        '> Este único archivo `.md` sustituye al `.zip` para subirlo directamente al chat de tu IA externa.',
        '> Lee todas las secciones (`PROMPT_MAESTRO.md`, `movie_metadata.json`, `JSON_V3_SCHEMA.json`, `example_v3.json`, guion/contexto si está disponible y los subtítulos), cumple todas las reglas de `PROMPT_MAESTRO.md` y **genera y entrega SIEMPRE el resultado como un archivo `.json` descargable** (NO pegues el JSON gigante en el chat salvo que tu plataforma no soporte archivos descargables).',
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

  // Token-efficient screenplay & scene context sections (no verbatim duplication)
  if (contents.spDoc && contents.includeCleanScreenplay) {
    sections.push(
      formatMarkdownSection(
        'screenplay/screenplay_clean.md (compacto)',
        'markdown',
        buildCompactScreenplayMarkdownForSingleFile(contents.spDoc.scenes, 42_000)
      )
    );
  } else if (contents.extraZipFiles['screenplay/screenplay_metadata.json']) {
    sections.push(
      formatMarkdownSection(
        'screenplay/screenplay_metadata.json',
        'json',
        contents.extraZipFiles['screenplay/screenplay_metadata.json']
      )
    );
  }
  if (contents.extraZipFiles['qa/alignment_report.json']) {
    sections.push(
      formatMarkdownSection(
        'qa/alignment_report.json',
        'json',
        contents.extraZipFiles['qa/alignment_report.json']
      )
    );
  }
  if (contents.extraZipFiles['research/character_index.json']) {
    sections.push(
      formatMarkdownSection(
        'research/character_index.json',
        'json',
        contents.extraZipFiles['research/character_index.json']
      )
    );
  }
  if (contents.extraZipFiles['qa/source_quality_report.json']) {
    sections.push(
      formatMarkdownSection(
        'qa/source_quality_report.json',
        'json',
        contents.extraZipFiles['qa/source_quality_report.json']
      )
    );
  }

  for (const viralFile of [
    'viral/viral_trends.json',
    'viral/retention_guidelines.json',
    'viral/editing_profiles.json',
    'viral/caption_presets.json',
    'viral/performance_insights.json',
  ]) {
    if (contents.extraZipFiles[viralFile]) {
      sections.push(formatMarkdownSection(viralFile, 'json', contents.extraZipFiles[viralFile]));
    }
  }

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
