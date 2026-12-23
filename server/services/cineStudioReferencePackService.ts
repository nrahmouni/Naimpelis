/**
 * @module server/services/cineStudioReferencePackService
 * @description High-performance local-cache, single-pass FFmpeg reference pack generator
 * for CineStudio Pro 3.0. Materializes remote sources once to local disk, extracts frames
 * with real video PTS + in-stream grayscale stats + conventional shot-cut detection,
 * enforces a mandatory fail-closed Quality Gate, builds budget-aware labeled mosaics,
 * and packages verified ZIP volumes for external AI workflows. ZERO internal generative AI.
 */

import { execFile, spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import {
  buildCineStudioV3MasterPrompt,
  buildCineStudioV3MinimalExample,
  CINESTUDIO_V3_REFPACK_PROFILES,
  normalizeRefPackProfile,
  validateCineStudioV3Script,
  type CineStudioV3RefPackManifest,
  type CineStudioV3RefPackProfile,
  type CineStudioV3RefPackVolume,
} from '../../shared/cineStudioV3';
import { ENV, ROOT_DIR } from '../config/env';
import { FFMPEG_BIN, FFPROBE_BIN } from '../routes/proxies/proxyUtils';
import {
  buildFrameCacheKey,
  CINESTUDIO_EXTRACTION_ALGO_VERSION,
  loadCachedFrameSet,
  materializeMediaAssetForCineStudio,
  probeLocalAssetMeta,
  saveCachedFrameSet,
  type ProbedAssetMeta,
} from './cineStudioMediaCacheService';
import {
  computeGrayStatsFromRawBuffer,
  evaluateReferencePackQualityGate,
  parseShowinfoPtsLines,
  type QualityGateFrameSample,
  type ReferencePackQualityGateResult,
} from './cineStudioQualityGate';

const MIN_SCHEMA_BYTES = 1000;
const CHUNK_DURATION_SEC = 900; // 15-minute sequential local chunks for resumable checkpoints
const CHUNK_OVERLAP_SEC = 1.0;

export interface SrtCueMs {
  index: number;
  startMs: number;
  endMs: number;
  text: string;
  cleanText: string;
}

export interface VideoTechnicalMeta {
  durationMs: number;
  startTimeSec?: number;
  width: number;
  height: number;
  fps: number;
  rFps?: number;
  avgFps?: number;
  isVfr?: boolean;
  timeBase?: string;
  videoCodec: string;
  audioCodec?: string;
  hasAudio: boolean;
  containerFormat?: string;
  fileSizeBytes?: number;
  videoHash: string;
  srtOffsetMs: number;
  srtDriftRatio: number;
}

export interface ReferencePackFrameEntry {
  frameId: string;
  sceneId: string;
  timestampMs: number;
  timestamp: string;
  ptsTimeSec: number;
  sheetFile: string;
  col: number;
  row: number;
  gridCol: number;
  gridRow: number;
  x: number;
  y: number;
  width: number;
  height: number;
  lumaMean: number;
  lumaStd: number;
  role: 'regular' | 'shot_cut' | 'refined' | 'recovery';
  isBlack: boolean;
  isDuplicate: boolean;
  isBlackCandidate: boolean;
  isFadeCandidate: boolean;
  isDuplicateCandidate: boolean;
  isCreditCandidate: boolean;
  discardReason?: string;
  replacementFrameId?: string;
  source: 'sequential' | 'shot_cut' | 'refinement' | 'recovery';
}

export interface ReferencePackSceneEntry {
  sceneId: string;
  sceneIndex: number;
  startMs: number;
  endMs: number;
  start: string;
  end: string;
  durationSec: number;
  cutDetected: boolean;
  sceneDetectionMode: 'shot_cut_detected' | 'uniform_segmentation';
  frameIds: string[];
  referenceFrames: Array<{
    frameId: string;
    timestamp: string;
    timestampMs: number;
    sheetFile: string;
    role: 'regular' | 'shot_cut' | 'refined' | 'recovery';
  }>;
  representativeFrameId: string;
  subtitleCues: Array<{ start: string; end: string; text: string }>;
  insufficientReferences: boolean;
}

export interface ReferencePackCoverageReport {
  reportVersion: '3.0';
  generatedAt: string;
  algoVersion: string;
  profile: CineStudioV3RefPackProfile;
  extractionMode: 'sequential_single_pass' | 'sequential_chunked' | 'local_range_recovery' | 'cache_hit';
  sceneDetectionMode: 'shot_cut_detected' | 'uniform_segmentation';
  movieDurationMs: number;
  rangeStartMs: number;
  rangeEndMs: number;
  targetIntervalSec: number;
  toleranceSec: number;
  coverageFormula: string;
  totalScenes: number;
  totalFrames: number;
  uniqueFramesCount: number;
  totalSheets: number;
  processedUpToMs: number;
  coveragePct: number;
  startGapSec: number;
  endGapSec: number;
  maxGapSec: number;
  maxUnexcusedGapSec: number;
  insufficientReferenceScenes: number;
  blackFramesFlagged: number;
  fadeFramesFlagged: number;
  duplicateFramesFlagged: number;
  creditFramesFlagged: number;
  failedChunksCount: number;
  durationMismatchSevere: boolean;
  srtOriginalSha256?: string;
  srtDurationMismatch?: string;
  gapsOver5s: Array<{ startMs: number; endMs: number; gapSec: number; reason: string }>;
  documentedExceptions: Array<{ startMs: number; endMs: number; gapSec: number; reason: string }>;
  quarters: ReferencePackQualityGateResult['metrics']['quarters'];
  buckets: ReferencePackQualityGateResult['metrics']['buckets'];
  discardReasonsCount: Record<string, number>;
  qualityGatePassed: boolean;
  qualityGateStatus: 'ready' | 'incomplete' | 'failed';
  qualityGateReasons: string[];
  phaseTimingsMs: ReferencePackPhaseTimings;
  cacheStatus: {
    mediaCacheHit: boolean;
    frameCacheHit: boolean;
    sourceKind: 'local_file' | 'http_cached' | 'hls_cached';
    downloadedBytes: number;
  };
  warnings: string[];
}

export interface ReferencePackPhaseTimings {
  validationMs: number;
  ingestionMs: number;
  probeMs: number;
  extractionMs: number;
  selectionMs: number;
  mosaicsMs: number;
  packagingMs: number;
  qaMs: number;
  totalMs: number;
}

export interface ReferencePackProgressDetails {
  phase: 'validation' | 'ingestion' | 'extraction' | 'mosaics' | 'qa' | 'packaging';
  progressPct: number;
  message: string;
  elapsedMs: number;
  processedUpToMs: number;
  totalDurationMs: number;
  validFramesCount: number;
  provisionalCoveragePct: number;
  failedBlocksCount: number;
  speedX: number | null;
  etaSec: number | null;
  cacheStatus: 'cold' | 'warm' | 'unknown';
  phaseTimingsMs: Partial<ReferencePackPhaseTimings>;
}

export interface GenerateReferencePackV3Options {
  projectId: string;
  movieTitle: string;
  movieYear?: string;
  language: 'ES' | 'LAT' | 'VOSE' | 'EN';
  partCount?: number;
  resolution?: '720x1280' | '1080x1920';
  sourceUrl: string;
  headersArgs?: string[];
  workDir: string;
  outputDir: string;
  checkpointDir?: string;
  cacheRootDir?: string;
  resumeFromCheckpoint?: boolean;
  srtText?: string;
  srtOffsetMs?: number;
  srtDriftRatio?: number;
  profile?: CineStudioV3RefPackProfile;
  rangeStartSec?: number;
  rangeEndSec?: number;
  refineStartSec?: number;
  refineEndSec?: number;
  refineStepSec?: number;
  budgetMb?: number;
  maxFramesCap?: number;
  ffmpegThreads?: number;
  minFreeDiskBytes?: number;
  expectedMinDurationSec?: number;
  signal?: AbortSignal;
  onProgress?: (pct: number, message: string) => void;
  onDetailedProgress?: (details: ReferencePackProgressDetails) => void;
}

export interface GeneratedReferencePackV3Result {
  manifest: CineStudioV3RefPackManifest & {
    algoVersion: string;
    qualityGatePassed: boolean;
    qualityGateStatus: 'ready' | 'incomplete' | 'failed';
    qualityGateReasons: string[];
    sceneDetectionMode: 'shot_cut_detected' | 'uniform_segmentation';
    extractionMode: ReferencePackCoverageReport['extractionMode'];
    sampling: {
      baseIntervalSec: number;
      refineStepSec?: number;
      extractionMode: 'sequential_batch' | 'cache_hit' | 'local_range_recovery';
      detailedExtractionMode: ReferencePackCoverageReport['extractionMode'];
    };
    phaseTimingsMs: ReferencePackPhaseTimings;
    cacheStatus: ReferencePackCoverageReport['cacheStatus'];
  };
  coverageReport: ReferencePackCoverageReport;
  qualityGate: ReferencePackQualityGateResult;
  scenes: ReferencePackSceneEntry[];
  frames: ReferencePackFrameEntry[];
  frameIndex: ReferencePackFrameEntry[];
  primaryZipPath: string;
  diagnosticZipPath?: string;
  volumeZipPaths: string[];
}

interface RawExtractedFrame {
  fileName: string;
  absPath: string;
  timestampMs: number;
  ptsTimeSec: number;
  lumaMean: number;
  lumaStd: number;
  signature: number[];
  source: 'sequential' | 'shot_cut' | 'refinement' | 'recovery';
  isShotCut: boolean;
}

interface ExtractionCheckpointFile {
  version: string;
  algoVersion: string;
  assetKey: string;
  partialHash: string;
  profile: CineStudioV3RefPackProfile;
  stepSec: number;
  rangeStartMs: number;
  rangeEndMs: number;
  chunks: Record<
    string,
    {
      chunkIndex: number;
      startSec: number;
      durationSec: number;
      completed: boolean;
      frames: Array<{
        fileName: string;
        timestampMs: number;
        ptsTimeSec: number;
        lumaMean: number;
        lumaStd: number;
        signature: number[];
        source: 'sequential' | 'shot_cut' | 'refinement' | 'recovery';
        isShotCut: boolean;
      }>;
    }
  >;
  updatedAt: number;
}

export function formatMsToTimestamp(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(safe / 1000);
  const remMs = safe % 1000;
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(remMs).padStart(3, '0')}`;
}

export function formatMsToShortLabel(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(safe / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function computeSha256Hex(content: string | Buffer): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

export function normalizeReferenceSourceUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  const expanded = trimmed.startsWith('/api/')
    ? `http://127.0.0.1:${ENV.port}${trimmed}`
    : trimmed;
  if (!/^https?:\/\//i.test(expanded)) {
    return expanded;
  }
  try {
    const parsed = new URL(expanded);
    const isLoopback =
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '::1';
    if (isLoopback && parsed.pathname.includes('/api/providers/vod/')) {
      parsed.searchParams.delete('remux');
      if (!parsed.searchParams.has('raw')) {
        parsed.searchParams.set('raw', '1');
      }
      return parsed.toString();
    }
    return expanded;
  } catch {
    return expanded;
  }
}

export function resolveSafeRefPackArtifactPath(refPackDir: string, relativeFile: string): string | null {
  const clean = String(relativeFile || '').trim().replace(/^\/+/, '');
  if (!clean || clean.includes('..') || clean.includes('\\') || clean.includes('\0')) {
    return null;
  }
  const baseDir = path.resolve(refPackDir);
  const resolved = path.resolve(baseDir, clean);
  if (resolved !== baseDir && !resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) return null;
  try {
    if (!fs.statSync(resolved).isFile()) return null;
  } catch {
    return null;
  }
  return resolved;
}

export function loadCanonicalSchemaV3Text(): string {
  const candidates = [
    path.join(ROOT_DIR, 'schema', 'cinestudio-v3.schema.json'),
    path.resolve(process.cwd(), 'schema', 'cinestudio-v3.schema.json'),
  ];
  for (const cand of candidates) {
    if (!fs.existsSync(cand)) continue;
    const raw = fs.readFileSync(cand, 'utf8');
    if (raw.length < MIN_SCHEMA_BYTES) {
      throw new Error(
        `El esquema canónico ${cand} está corrupto o incompleto (${raw.length} bytes < ${MIN_SCHEMA_BYTES}).`
      );
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.properties ||
      !Array.isArray(parsed.required)
    ) {
      throw new Error(`El esquema canónico ${cand} no contiene estructura JSON Schema V3 válida.`);
    }
    return raw;
  }
  throw new Error(
    'No se encontró schema/cinestudio-v3.schema.json. El esquema canónico completo es obligatorio para generar el paquete V3.'
  );
}

export function cleanDialogueSubtitleText(raw: string): string {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{\\[^}]+\}/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[♪♫]+/g, ' ')
    .replace(/^\s*[-—–]+\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseSrtToCuesMs(srtText: string): SrtCueMs[] {
  const normalized = String(srtText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: SrtCueMs[] = [];
  const timeRe =
    /(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{1,3})/;

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) continue;
    const tsIdx = lines.findIndex((l) => timeRe.test(l));
    if (tsIdx < 0) continue;
    const m = lines[tsIdx].match(timeRe);
    if (!m) continue;
    const startMs =
      Number(m[1] || 0) * 3_600_000 +
      Number(m[2]) * 60_000 +
      Number(m[3]) * 1_000 +
      Number(m[4].padEnd(3, '0'));
    const endMs =
      Number(m[5] || 0) * 3_600_000 +
      Number(m[6]) * 60_000 +
      Number(m[7]) * 1_000 +
      Number(m[8].padEnd(3, '0'));
    if (endMs <= startMs) continue;
    const text = lines
      .slice(tsIdx + 1)
      .join(' ')
      .trim();
    if (!text) continue;
    cues.push({
      index: cues.length + 1,
      startMs,
      endMs,
      text,
      cleanText: cleanDialogueSubtitleText(text) || text,
    });
  }
  return cues;
}

export function applySrtOffsetAndDrift(
  cues: SrtCueMs[],
  offsetMs = 0,
  driftRatio = 1.0,
  maxDurationMs?: number
): { alignedCues: SrtCueMs[]; alignedSrtText: string } {
  const safeOffset = Number.isFinite(offsetMs) ? Math.max(-600_000, Math.min(600_000, offsetMs)) : 0;
  const safeDrift =
    Number.isFinite(driftRatio) && driftRatio >= 0.9 && driftRatio <= 1.1 ? driftRatio : 1.0;

  const alignedCues = cues
    .map((c, idx) => {
      const startMs = Math.max(0, Math.round(c.startMs * safeDrift + safeOffset));
      let endMs = Math.max(startMs + 100, Math.round(c.endMs * safeDrift + safeOffset));
      if (typeof maxDurationMs === 'number' && maxDurationMs > 0) {
        if (startMs >= maxDurationMs) return null;
        endMs = Math.min(maxDurationMs, endMs);
      }
      return {
        ...c,
        index: idx + 1,
        startMs,
        endMs,
      };
    })
    .filter((c): c is SrtCueMs => Boolean(c));

  return {
    alignedCues,
    alignedSrtText: serializeCuesToSrt(alignedCues),
  };
}

function formatMsToSrtTimestamp(ms: number): string {
  return formatMsToTimestamp(ms).replace('.', ',');
}

export function serializeCuesToSrt(cues: SrtCueMs[]): string {
  return cues
    .map(
      (c, i) =>
        `${i + 1}\n${formatMsToSrtTimestamp(c.startMs)} --> ${formatMsToSrtTimestamp(c.endMs)}\n${c.text}\n`
    )
    .join('\n');
}

export function detectVideoSrtDurationMismatch(
  videoDurationMs: number,
  cues: SrtCueMs[]
): {
  mismatch: boolean;
  severe: boolean;
  severity: 'none' | 'warning' | 'severe';
  reason?: string;
  message?: string;
} {
  if (!cues.length || videoDurationMs <= 0) {
    return { mismatch: false, severe: false, severity: 'none' };
  }
  const lastCueEnd = cues[cues.length - 1].endMs;
  const diffSec = Math.round((lastCueEnd - videoDurationMs) / 1000);
  const ratio = lastCueEnd / videoDurationMs;
  if (lastCueEnd > videoDurationMs + 180_000 || ratio > 1.35) {
    const msg = `Desajuste grave vídeo/SRT (posible vídeo truncado o tráiler): el SRT termina en ${formatMsToTimestamp(lastCueEnd)} pero el vídeo dura ${formatMsToTimestamp(videoDurationMs)} (${diffSec > 0 ? '+' : ''}${diffSec}s). Comprueba que el SRT y la fuente correspondan a la misma edición.`;
    return {
      mismatch: true,
      severe: true,
      severity: 'severe',
      reason: msg,
      message: msg,
    };
  }
  if (videoDurationMs > 1_200_000 && lastCueEnd < videoDurationMs * 0.45) {
    const msg = `SRT posiblemente incompleto o de otra obra: el último subtítulo es en ${formatMsToTimestamp(lastCueEnd)} frente a ${formatMsToTimestamp(videoDurationMs)} del vídeo.`;
    return {
      mismatch: true,
      severe: true,
      severity: 'severe',
      reason: msg,
      message: msg,
    };
  }
  if (lastCueEnd > videoDurationMs + 30_000 || (videoDurationMs > 300_000 && ratio < 0.7)) {
    const msg = `Posible desajuste de duración vídeo/SRT (${formatMsToTimestamp(videoDurationMs)} vs ${formatMsToTimestamp(lastCueEnd)}). Revisa offset/deriva.`;
    return {
      mismatch: true,
      severe: false,
      severity: 'warning',
      reason: msg,
      message: msg,
    };
  }
  return { mismatch: false, severe: false, severity: 'none' };
}

export function previewSrtAlignmentCheckpoints(
  srtText: string,
  offsetMs = 0,
  driftRatio = 1.0,
  videoDurationMs?: number
): {
  totalCues: number;
  offsetMs: number;
  driftRatio: number;
  syncDiscrepancies: string[];
  checkpoints: Array<{
    label: string;
    originalStart: string;
    alignedStart: string;
    alignedEnd: string;
    text: string;
  }>;
} {
  const original = parseSrtToCuesMs(srtText);
  const { alignedCues: aligned } = applySrtOffsetAndDrift(original, offsetMs, driftRatio, videoDurationMs);
  const syncDiscrepancies: string[] = [];

  if (original.length === 0) {
    syncDiscrepancies.push('El archivo SRT no contiene bloques de subtítulos válidos.');
  } else if (typeof videoDurationMs === 'number' && videoDurationMs > 0) {
    const mismatch = detectVideoSrtDurationMismatch(videoDurationMs, aligned);
    if (mismatch.mismatch && mismatch.message) {
      syncDiscrepancies.push(mismatch.message);
    }
  }

  const pickIndices =
    original.length <= 3
      ? original.map((_, i) => i)
      : [0, Math.floor(original.length / 2), original.length - 1];
  const labels = ['Inicio', 'Mitad', 'Final'];

  const checkpoints = pickIndices.map((origIdx, i) => {
    const o = original[origIdx];
    const a = aligned[Math.min(aligned.length - 1, origIdx)] || o;
    return {
      label: labels[i] || `Punto ${i + 1}`,
      originalStart: formatMsToTimestamp(o.startMs),
      alignedStart: formatMsToTimestamp(a.startMs),
      alignedEnd: formatMsToTimestamp(a.endMs),
      text: o.cleanText.slice(0, 120),
    };
  });

  return {
    totalCues: original.length,
    offsetMs,
    driftRatio,
    syncDiscrepancies,
    checkpoints,
  };
}

/**
 * Backward-compatible probe helper inspecting a local or remote source cleanly.
 */
export async function probeVideoTechnicalMeta(
  input:
    | string
    | {
        sourceUrl: string;
        headersArgs?: string[];
        srtOffsetMs?: number;
        srtDriftRatio?: number;
      },
  headersArgsLegacy?: string[]
): Promise<VideoTechnicalMeta> {
  const opts =
    typeof input === 'string'
      ? { sourceUrl: input, headersArgs: headersArgsLegacy }
      : input;
  const cleanSource = normalizeReferenceSourceUrl(opts.sourceUrl);
  if (fs.existsSync(cleanSource)) {
    const m = await probeLocalAssetMeta(cleanSource);
    return {
      durationMs: m.durationMs,
      startTimeSec: m.startTimeSec,
      width: m.width,
      height: m.height,
      fps: m.fps,
      rFps: m.rFps,
      avgFps: m.avgFps,
      isVfr: m.isVfr,
      timeBase: m.timeBase,
      videoCodec: m.videoCodec,
      audioCodec: m.audioCodec,
      hasAudio: m.hasAudio,
      containerFormat: m.containerFormat,
      fileSizeBytes: m.fileSizeBytes,
      videoHash: m.partialHash,
      srtOffsetMs: opts.srtOffsetMs ?? 0,
      srtDriftRatio: opts.srtDriftRatio ?? 1.0,
    };
  }

  const args: string[] = [
    '-v',
    'error',
    ...(opts.headersArgs || []),
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    cleanSource,
  ];
  const raw = await new Promise<string>((resolve, reject) => {
    execFile(FFPROBE_BIN, args, { timeout: 25_000, maxBuffer: 6 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(`FFprobe falló: ${err.message} ${String(stderr || '').slice(-200)}`));
        return;
      }
      resolve(String(stdout || '{}'));
    });
  });

  const parsed = JSON.parse(raw) as {
    format?: { duration?: string; start_time?: string; format_name?: string; size?: string };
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
  const v = streams.find((s) => s.codec_type === 'video');
  const a = streams.find((s) => s.codec_type === 'audio');
  if (!v) throw new Error('No se encontró pista de vídeo válida en la fuente.');

  const parseFrac = (s?: string) => {
    const str = String(s || '');
    if (str.includes('/')) {
      const [n, d] = str.split('/').map(Number);
      return Number.isFinite(n) && Number.isFinite(d) && d > 0 ? n / d : 0;
    }
    const n = Number(str);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const rFps = parseFrac(v.r_frame_rate);
  const avgFps = parseFrac(v.avg_frame_rate);
  const fps = avgFps >= 5 && avgFps <= 120 ? avgFps : rFps >= 5 && rFps <= 120 ? rFps : 24;
  const startTimeSec = Number(v.start_time ?? parsed.format?.start_time ?? 0) || 0;
  const durSec = Number(v.duration ?? parsed.format?.duration ?? 0) || 0;
  const durationMs = Math.round(durSec * 1000);
  const videoHash = computeSha256Hex(`${cleanSource}|${durationMs}|${v.width}x${v.height}|${fps}`).slice(0, 20);

  return {
    durationMs,
    startTimeSec,
    width: v.width || 1280,
    height: v.height || 720,
    fps: Number(fps.toFixed(3)),
    rFps: Number((rFps || fps).toFixed(3)),
    avgFps: Number((avgFps || fps).toFixed(3)),
    isVfr: rFps > 0 && avgFps > 0 && Math.abs(rFps - avgFps) / Math.max(rFps, avgFps) > 0.03,
    timeBase: v.time_base || '1/1000',
    videoCodec: v.codec_name || 'unknown',
    audioCodec: a?.codec_name,
    hasAudio: Boolean(a),
    containerFormat: parsed.format?.format_name || 'unknown',
    fileSizeBytes: Number(parsed.format?.size || 0) || undefined,
    videoHash,
    srtOffsetMs: opts.srtOffsetMs ?? 0,
    srtDriftRatio: opts.srtDriftRatio ?? 1.0,
  };
}

function signatureDistance(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 255;
  let sum = 0;
  for (let i = 0; i < len; i += 1) {
    sum += Math.abs(a[i] - b[i]);
  }
  return sum / len;
}

/**
 * Single-pass native FFmpeg local chunk extractor:
 * Scales to 320px width BEFORE select+scene detection (10x faster on 1080p!),
 * preserves real video PTS via `showinfo`, writes JPEGs with unique chunk prefix,
 * and emits 16x9 raw grayscale bytes to stdout for zero-spawn luma/signature stats.
 */
async function extractLocalSequentialChunkSinglePass(opts: {
  localFilePath: string;
  chunkIndex: number;
  chunkStartSec: number;
  chunkDurationSec: number;
  stepSec: number;
  tileWidth: number;
  jpegQuality: number;
  enableShotCutDetection: boolean;
  shotCutThreshold: number;
  ffmpegThreads: number;
  outDir: string;
  sourceTag: 'sequential' | 'refinement' | 'recovery';
  signal?: AbortSignal;
}): Promise<RawExtractedFrame[]> {
  const prefix = `${opts.sourceTag === 'refinement' ? 'ref' : opts.sourceTag === 'recovery' ? 'rec' : 'c'}${String(opts.chunkIndex).padStart(3, '0')}_f`;
  const outPattern = path.join(opts.outDir, `${prefix}%06d.jpg`);

  const minShotGapSec = Math.max(1.2, Math.min(opts.stepSec * 0.5, 2.0));
  const selectExpr = opts.enableShotCutDetection
    ? `isnan(prev_selected_t)+gte(t-prev_selected_t,${opts.stepSec.toFixed(3)})+gt(scene,${opts.shotCutThreshold.toFixed(2)})*gte(t-prev_selected_t,${minShotGapSec.toFixed(2)})`
    : `isnan(prev_selected_t)+gte(t-prev_selected_t,${opts.stepSec.toFixed(3)})`;

  const filterComplex = [
    `scale=${opts.tileWidth}:-2:flags=fast_bilinear`,
    `select='${selectExpr}'`,
    `showinfo`,
    `split=2[jpg][gray]`,
  ].join(',') + ';[gray]scale=16:9:flags=fast_bilinear,format=gray[grayout]';

  const args: string[] = [
    '-hide_banner',
    '-loglevel',
    'info',
    '-y',
    '-threads',
    String(Math.max(1, Math.min(4, opts.ffmpegThreads))),
    '-flags2',
    'fast',
    ...(opts.chunkStartSec > 0.05 ? ['-ss', opts.chunkStartSec.toFixed(3)] : []),
    '-t',
    Math.max(1, opts.chunkDurationSec).toFixed(3),
    '-i',
    opts.localFilePath,
    '-an',
    '-sn',
    '-dn',
    '-filter_complex',
    filterComplex,
    '-map',
    '[jpg]',
    '-vsync',
    'vfr',
    '-q:v',
    String(Math.max(2, Math.min(18, opts.jpegQuality))),
    outPattern,
    '-map',
    '[grayout]',
    '-vsync',
    'vfr',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'gray',
    'pipe:1',
  ];

  // Generous bounded timeout proportional to chunk duration (at least 90s, up to 10 min for 15m 4K)
  const timeoutMs = Math.max(90_000, Math.min(600_000, Math.round(opts.chunkDurationSec * 600)));

  const { stderr, stdoutBuf } = await new Promise<{ stderr: string; stdoutBuf: Buffer }>(
    (resolve, reject) => {
      const child = spawn(FFMPEG_BIN, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      const stdoutChunks: Buffer[] = [];
      let stderrAcc = '';
      let settled = false;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill('SIGKILL');
        reject(new Error(`Timeout extrayendo bloque local #${opts.chunkIndex} (${Math.round(timeoutMs / 1000)}s).`));
      }, timeoutMs);

      const onAbort = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        child.kill('SIGKILL');
        reject(new Error('Extracción cancelada por el usuario.'));
      };
      if (opts.signal?.aborted) {
        onAbort();
        return;
      }
      opts.signal?.addEventListener('abort', onAbort, { once: true });

      let stderrRemainder = '';
      child.stdout.on('data', (chunk: Buffer) => {
        stdoutChunks.push(chunk);
      });
      child.stderr.on('data', (chunk: Buffer) => {
        const text = stderrRemainder + chunk.toString('utf8');
        const parts = text.split(/[\r\n]+/);
        stderrRemainder = parts.pop() || '';
        // Retain only showinfo lines and error tail to keep RAM tiny on 2000+ frames!
        for (const l of parts) {
          if (l.includes('Parsed_showinfo') || /error|invalid|corrupt|failed/i.test(l)) {
            stderrAcc += `${l}\n`;
          }
        }
        if (stderrAcc.length > 4 * 1024 * 1024) {
          stderrAcc = stderrAcc.slice(-3 * 1024 * 1024);
        }
      });

      child.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        opts.signal?.removeEventListener('abort', onAbort);
        reject(new Error(`Error iniciando FFmpeg en bloque #${opts.chunkIndex}: ${err.message}`));
      });

      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        opts.signal?.removeEventListener('abort', onAbort);
        if (stderrRemainder) {
          if (
            stderrRemainder.includes('Parsed_showinfo') ||
            /error|invalid|corrupt|failed/i.test(stderrRemainder)
          ) {
            stderrAcc += `${stderrRemainder}\n`;
          }
          stderrRemainder = '';
        }
        if (code !== 0) {
          reject(
            new Error(
              `FFmpeg devolvió código ${code} en bloque #${opts.chunkIndex}: ${stderrAcc.slice(-300)}`
            )
          );
          return;
        }
        resolve({ stderr: stderrAcc, stdoutBuf: Buffer.concat(stdoutChunks) });
      });
    }
  );

  const files = (await fs.promises.readdir(opts.outDir))
    .filter((f) => f.startsWith(prefix) && f.endsWith('.jpg'))
    .sort();

  const ptsEntries = parseShowinfoPtsLines(stderr, opts.chunkStartSec);
  const grayStats = computeGrayStatsFromRawBuffer(stdoutBuf, 16, 9);

  const frames: RawExtractedFrame[] = [];
  let prevPtsSec = -999;

  for (let i = 0; i < files.length; i += 1) {
    const fileName = files[i];
    const absPath = path.join(opts.outDir, fileName);
    const st = await fs.promises.stat(absPath).catch(() => null);
    if (!st || st.size < 200) continue;

    const ptsRec = ptsEntries[i];
    const ptsTimeSec = ptsRec
      ? ptsRec.ptsTimeSec
      : Number((opts.chunkStartSec + i * opts.stepSec).toFixed(4));
    const timestampMs = ptsRec ? ptsRec.absMs : Math.round(ptsTimeSec * 1000);

    const isShotCut =
      opts.enableShotCutDetection &&
      i > 0 &&
      ptsTimeSec - prevPtsSec < opts.stepSec - 0.2;
    prevPtsSec = ptsTimeSec;

    const gray = grayStats[i] || {
      lumaMean: 90,
      lumaStd: 28,
      signature: [90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90],
    };

    frames.push({
      fileName,
      absPath,
      timestampMs,
      ptsTimeSec,
      lumaMean: gray.lumaMean,
      lumaStd: gray.lumaStd,
      signature: gray.signature,
      source: isShotCut ? 'shot_cut' : opts.sourceTag,
      isShotCut,
    });
  }

  return frames;
}

/**
 * Verify a generated JPEG file has valid SOI/EOI markers and real SOF dimensions natively
 * (zero per-sheet ffprobe subprocess overhead across 100+ contact sheets!).
 */
async function verifyGeneratedJpegSheet(
  filePath: string
): Promise<{ validJpeg: boolean; width: number; height: number; sizeBytes: number }> {
  try {
    const buf = await fs.promises.readFile(filePath);
    if (buf.length < 512) {
      return { validJpeg: false, width: 0, height: 0, sizeBytes: buf.length };
    }
    if (
      buf[0] !== 0xff ||
      buf[1] !== 0xd8 ||
      buf[buf.length - 2] !== 0xff ||
      buf[buf.length - 1] !== 0xd9
    ) {
      return { validJpeg: false, width: 0, height: 0, sizeBytes: buf.length };
    }

    // Parse JPEG markers to read real SOF frame height & width
    let offset = 2;
    let width = 0;
    let height = 0;
    while (offset + 4 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      while (offset < buf.length && buf[offset] === 0xff) offset += 1;
      if (offset >= buf.length) break;
      const marker = buf[offset];
      offset += 1;
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
      if (offset + 2 > buf.length) break;
      const segLen = buf.readUInt16BE(offset);
      if (segLen < 2 || offset + segLen > buf.length) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && segLen >= 7 && offset + 7 <= buf.length) {
        height = buf.readUInt16BE(offset + 3);
        width = buf.readUInt16BE(offset + 5);
        break;
      }
      offset += segLen;
    }

    return {
      validJpeg: width > 0 && height > 0,
      width,
      height,
      sizeBytes: buf.length,
    };
  } catch {
    return { validJpeg: false, width: 0, height: 0, sizeBytes: 0 };
  }
}

function escapeDrawtext(text: string): string {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%');
}

async function renderContactSheetBatch(opts: {
  items: Array<{ frameId: string; timestampMs: number; absPath: string }>;
  cols: number;
  rows: number;
  tileW: number;
  tileH: number;
  jpegQuality: number;
  outPath: string;
  ffmpegThreads: number;
  signal?: AbortSignal;
}): Promise<{ width: number; height: number; sizeBytes: number; validJpeg: boolean }> {
  const { items, cols, rows, tileW, tileH, jpegQuality, outPath, ffmpegThreads, signal } = opts;
  const sheetW = cols * tileW;
  const sheetH = rows * tileH;

  const buildArgs = (withDrawtext: boolean): string[] => {
    const args: string[] = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-threads',
      String(Math.max(1, Math.min(4, ffmpegThreads))),
    ];
    for (const item of items) {
      args.push('-i', item.absPath);
    }

    const filterParts: string[] = [];
    const layoutCoords: string[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      layoutCoords.push(`${col * tileW}_${row * tileH}`);
      const label = escapeDrawtext(`${items[i].frameId} | ${formatMsToShortLabel(items[i].timestampMs)}`);
      const drawFilter = withDrawtext
        ? `,drawbox=x=0:y=ih-22:w=iw:h=22:color=black@0.72:t=fill,drawtext=text='${label}':fontcolor=white:fontsize=13:x=6:y=h-18`
        : '';
      filterParts.push(
        `[${i}:v]scale=${tileW}:${tileH}:force_original_aspect_ratio=decrease:flags=fast_bilinear,pad=${tileW}:${tileH}:(ow-iw)/2:(oh-ih)/2:color=#0B0C13,setsar=1${drawFilter}[t${i}]`
      );
    }

    if (items.length === 1) {
      filterParts.push(`[t0]pad=${sheetW}:${sheetH}:0:0:color=#0B0C13[out]`);
    } else {
      const inputs = items.map((_, i) => `[t${i}]`).join('');
      filterParts.push(
        `${inputs}xstack=inputs=${items.length}:layout=${layoutCoords.join('|')}:fill=#0B0C13[stacked]`
      );
      filterParts.push(`[stacked]pad=${sheetW}:${sheetH}:0:0:color=#0B0C13[out]`);
    }

    args.push(
      '-filter_complex',
      filterParts.join(';'),
      '-map',
      '[out]',
      '-frames:v',
      '1',
      '-q:v',
      String(Math.max(2, Math.min(28, jpegQuality))),
      outPath
    );
    return args;
  };

  const runOnce = (args: string[]) =>
    new Promise<void>((resolve, reject) => {
      const child = spawn(FFMPEG_BIN, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill('SIGKILL');
        reject(new Error('Timeout generando contact sheet JPEG.'));
      }, 30_000);

      const onAbort = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        child.kill('SIGKILL');
        reject(new Error('Generación de mosaicos cancelada.'));
      };
      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener('abort', onAbort, { once: true });

      child.stderr.on('data', (c: Buffer) => {
        stderr = (stderr + c.toString('utf8')).slice(-800);
      });
      child.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      });
      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        if (code !== 0) reject(new Error(stderr || `FFmpeg exit ${code}`));
        else resolve();
      });
    });

  try {
    await runOnce(buildArgs(true));
  } catch {
    if (signal?.aborted) throw new Error('Generación de mosaicos cancelada.');
    await runOnce(buildArgs(false));
  }

  return verifyGeneratedJpegSheet(outPath);
}

async function verifyZipIntegrity(opts: {
  zipPath: string;
  requiredFiles: string[];
  minSchemaBytes: number;
}): Promise<{ ok: boolean; reason?: string; sizeBytes: number }> {
  try {
    if (!fs.existsSync(opts.zipPath)) {
      return { ok: false, reason: 'ZIP inexistente en disco.', sizeBytes: 0 };
    }
    const buf = await fs.promises.readFile(opts.zipPath);
    if (buf.length < 128) {
      return { ok: false, reason: `ZIP truncado (${buf.length} bytes).`, sizeBytes: buf.length };
    }
    const zip = await JSZip.loadAsync(buf);
    for (const reqFile of opts.requiredFiles) {
      const entry = zip.file(reqFile);
      if (!entry) {
        return {
          ok: false,
          reason: `Falta archivo obligatorio "${reqFile}" dentro de ${path.basename(opts.zipPath)}.`,
          sizeBytes: buf.length,
        };
      }
      const data = await entry.async('nodebuffer');
      if (data.length === 0) {
        return {
          ok: false,
          reason: `Archivo vacío "${reqFile}" dentro de ${path.basename(opts.zipPath)}.`,
          sizeBytes: buf.length,
        };
      }
      if (reqFile === 'JSON_V3_SCHEMA.json' && data.length < opts.minSchemaBytes) {
        return {
          ok: false,
          reason: `JSON_V3_SCHEMA.json incompleto (${data.length} bytes).`,
          sizeBytes: buf.length,
        };
      }
    }
    return { ok: true, sizeBytes: buf.length };
  } catch (err) {
    return {
      ok: false,
      reason: `ZIP corrupto (${path.basename(opts.zipPath)}): ${(err as Error)?.message || 'error de lectura'}`,
      sizeBytes: 0,
    };
  }
}

function buildReferencePackReadme(opts: {
  movieTitle: string;
  movieYear?: string;
  profile: CineStudioV3RefPackProfile;
  durationMs: number;
  framesCount: number;
  scenesCount: number;
  sheetsCount: number;
  coveragePct: number;
  maxGapSec: number;
  sceneDetectionMode: 'shot_cut_detected' | 'uniform_segmentation';
  volumesCount: number;
  qualityGatePassed: boolean;
}): string {
  return [
    `# CineStudio Pro 3.0 — Paquete Visual de Referencia`,
    ``,
    `- **Obra**: ${opts.movieTitle}${opts.movieYear ? ` (${opts.movieYear})` : ''}`,
    `- **Perfil**: \`${opts.profile}\``,
    `- **Duración real verificada**: ${formatMsToTimestamp(opts.durationMs)} (${opts.durationMs} ms)`,
    `- **Cobertura temporal verificada**: ${opts.coveragePct.toFixed(1)}% (brecha máx. ${opts.maxGapSec.toFixed(1)} s)`,
    `- **Contenido visual**: ${opts.framesCount} fotogramas en ${opts.sheetsCount} mosaico(s), ${opts.scenesCount} escenas (${opts.sceneDetectionMode})`,
    `- **Volúmenes ZIP**: ${opts.volumesCount}`,
    `- **Control de calidad (Quality Gate)**: ${opts.qualityGatePassed ? 'APROBADO (READY)' : 'INCOMPLETO / DIAGNÓSTICO'}`,
    ``,
    `## Cómo usar este paquete con tu IA externa (CERO IA interna)`,
    `1. Sube este archivo ZIP (o todos los volúmenes si fue dividido) junto con \`PROMPT_MAESTRO.md\` a tu IA externa (ChatGPT, Claude, Gemini, etc.).`,
    `2. La IA externa investigará la obra online, contrastará \`subtitles.srt\` con los mosaicos de \`contact_sheets/\` y \`frame_index.json\` / \`scene_index.json\`.`,
    `3. Cada plano verificado debe citar únicamente \`frameId\` reales existentes en \`frame_index.json\`.`,
    `4. Pega o sube el JSON V3 devuelto en el Paso 3 de CineStudio Pro 3.0 para validarlo contra \`JSON_V3_SCHEMA.json\` y renderizar las 3 partes 720×1280.`,
    ``,
    `## Índice de archivos incluidos`,
    `- \`PROMPT_MAESTRO.md\`: instrucciones exactas para la IA externa.`,
    `- \`JSON_V3_SCHEMA.json\`: esquema JSON Schema Draft 2020-12 completo.`,
    `- \`example_v3.json\`: ejemplo mínimo válido con los metadatos reales de este proyecto.`,
    `- \`movie_metadata.json\`: metadatos reales de FFprobe (duración, FPS, codec, resolución, hash).`,
    `- \`manifest.json\`: índice global de archivos, mosaicos y volúmenes.`,
    `- \`frame_index.json\`: mapa exacto de cada \`frameId\` -> timestamp real -> mosaico y coordenadas (x, y, w, h).`,
    `- \`scene_index.json\`: segmentación cronológica de escenas con subtítulos y \`frameIds\` asociados.`,
    `- \`coverage_report.json\`: informe verificable de cobertura por cuartos narrativos, cubos temporales y Quality Gate.`,
    `- \`subtitles.srt\`: subtítulos originales intactos (+ \`subtitles_aligned.srt\` si se aplicó offset/deriva).`,
    `- \`contact_sheets/sheet_XXX.jpg\`: mosaicos JPEG etiquetados con \`frameId | HH:MM:SS\`.`,
    ``,
  ].join('\n');
}

async function loadExtractionCheckpoint(
  checkpointPath: string,
  expected: {
    assetKey: string;
    partialHash: string;
    profile: CineStudioV3RefPackProfile;
    stepSec: number;
    rangeStartMs: number;
    rangeEndMs: number;
  }
): Promise<ExtractionCheckpointFile | null> {
  if (!fs.existsSync(checkpointPath)) return null;
  try {
    const parsed = JSON.parse(await fs.promises.readFile(checkpointPath, 'utf8')) as ExtractionCheckpointFile;
    if (
      parsed.algoVersion !== CINESTUDIO_EXTRACTION_ALGO_VERSION ||
      parsed.assetKey !== expected.assetKey ||
      parsed.partialHash !== expected.partialHash ||
      parsed.profile !== expected.profile ||
      Math.abs(parsed.stepSec - expected.stepSec) > 0.01 ||
      Math.abs(parsed.rangeStartMs - expected.rangeStartMs) > 1000 ||
      Math.abs(parsed.rangeEndMs - expected.rangeEndMs) > 1000
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function saveExtractionCheckpointAtomic(
  checkpointPath: string,
  checkpoint: ExtractionCheckpointFile
): Promise<void> {
  const dir = path.dirname(checkpointPath);
  await fs.promises.mkdir(dir, { recursive: true });
  const tmpPath = `${checkpointPath}.tmp.${process.pid}`;
  await fs.promises.writeFile(tmpPath, JSON.stringify(checkpoint, null, 2), 'utf8');
  await fs.promises.rename(tmpPath, checkpointPath);
}

/**
 * Generates a verified CineStudio Pro 3.0 Visual Reference Pack with local materialization,
 * separated persistent frame cache, single-pass FFmpeg extraction with real PTS + shot cuts,
 * dynamic budget mosaics, and mandatory fail-closed Quality Gate.
 */
export async function generateReferencePackV3(
  opts: GenerateReferencePackV3Options
): Promise<GeneratedReferencePackV3Result> {
  const jobStartedAt = Date.now();
  const phaseTimings: ReferencePackPhaseTimings = {
    validationMs: 0,
    ingestionMs: 0,
    probeMs: 0,
    extractionMs: 0,
    selectionMs: 0,
    mosaicsMs: 0,
    packagingMs: 0,
    qaMs: 0,
    totalMs: 0,
  };

  const emitProgress = (
    phase: ReferencePackProgressDetails['phase'],
    pct: number,
    message: string,
    extra?: Partial<
      Pick<
        ReferencePackProgressDetails,
        | 'processedUpToMs'
        | 'totalDurationMs'
        | 'validFramesCount'
        | 'provisionalCoveragePct'
        | 'failedBlocksCount'
        | 'speedX'
        | 'etaSec'
        | 'cacheStatus'
      >
    >
  ) => {
    const safePct = Math.max(0, Math.min(100, Math.round(pct)));
    opts.onProgress?.(safePct, message);
    opts.onDetailedProgress?.({
      phase,
      progressPct: safePct,
      message,
      elapsedMs: Date.now() - jobStartedAt,
      processedUpToMs: extra?.processedUpToMs ?? 0,
      totalDurationMs: extra?.totalDurationMs ?? 0,
      validFramesCount: extra?.validFramesCount ?? 0,
      provisionalCoveragePct: extra?.provisionalCoveragePct ?? 0,
      failedBlocksCount: extra?.failedBlocksCount ?? 0,
      speedX: extra?.speedX ?? null,
      etaSec: extra?.etaSec ?? null,
      cacheStatus: extra?.cacheStatus ?? 'unknown',
      phaseTimingsMs: { ...phaseTimings },
    });
  };

  if (opts.signal?.aborted) {
    throw new Error('Generación de paquete visual cancelada por el usuario.');
  }

  // Phase 1: Pre-validation (canonical schema + SRT parsing)
  const valStart = Date.now();
  emitProgress('validation', 2, 'Validando esquema V3, configuración y subtítulos SRT…');
  const schemaV3Text = loadCanonicalSchemaV3Text();

  const profile = normalizeRefPackProfile(opts.profile);
  const profileCfg = CINESTUDIO_V3_REFPACK_PROFILES[profile];
  const stepSec = profileCfg.baseIntervalSec;
  const budgetMb = Math.max(2, Math.min(200, Number(opts.budgetMb) || profileCfg.defaultBudgetMb));
  const budgetBytes = Math.round(budgetMb * 1024 * 1024);
  const ffmpegThreads = Math.max(
    1,
    Math.min(4, Number(opts.ffmpegThreads || process.env.CINE_FFMPEG_THREADS) || 2)
  );

  const srtOriginalText = typeof opts.srtText === 'string' && opts.srtText.trim() ? opts.srtText : undefined;
  const srtOriginalSha256 = srtOriginalText ? computeSha256Hex(srtOriginalText) : undefined;
  const rawSrtCues = srtOriginalText ? parseSrtToCuesMs(srtOriginalText) : [];
  const srtMaxSec = rawSrtCues.length > 0 ? rawSrtCues[rawSrtCues.length - 1].endMs / 1000 : 0;
  phaseTimings.validationMs = Date.now() - valStart;

  // Phase 2: Local Materialization & Persistent Media Cache (ONE stable local copy!)
  const ingStart = Date.now();
  const normalizedSource = normalizeReferenceSourceUrl(opts.sourceUrl);
  const expectedMinDurationSec =
    opts.expectedMinDurationSec ?? (srtMaxSec >= 600 ? srtMaxSec * 0.7 : undefined);

  const materialized = await materializeMediaAssetForCineStudio({
    sourceUrl: normalizedSource,
    headersArgs: opts.headersArgs,
    cacheRootDir: opts.cacheRootDir,
    expectedMinDurationSec,
    minFreeDiskBytes: opts.minFreeDiskBytes,
    signal: opts.signal,
    onProgress: (info) => {
      const dlPct =
        info.totalBytes && info.totalBytes > 0
          ? 4 + Math.round((info.downloadedBytes / info.totalBytes) * 14)
          : 8;
      emitProgress(info.phase, dlPct, info.message, {
        cacheStatus: 'cold',
      });
    },
  });

  phaseTimings.ingestionMs = materialized.downloadMs || Date.now() - ingStart - materialized.probeMs;
  phaseTimings.probeMs = materialized.probeMs;

  let releaseFrameCacheLock: (() => void) | null = null;
  try {
    const assetMeta: ProbedAssetMeta = materialized.meta;
    const durationMs = assetMeta.durationMs;
    const durationSec = durationMs / 1000;

    // Validate SRT against actual probed duration
    const effectiveOffsetMs = Number.isFinite(opts.srtOffsetMs) ? Math.round(opts.srtOffsetMs as number) : 0;
    const effectiveDriftRatio =
      typeof opts.srtDriftRatio === 'number' &&
      Number.isFinite(opts.srtDriftRatio) &&
      opts.srtDriftRatio >= 0.9 &&
      opts.srtDriftRatio <= 1.1
        ? opts.srtDriftRatio
        : 1.0;

    const { alignedCues } = applySrtOffsetAndDrift(
      rawSrtCues,
      effectiveOffsetMs,
      effectiveDriftRatio,
      durationMs
    );
    const srtMismatch = detectVideoSrtDurationMismatch(durationMs, alignedCues);
    if (srtMismatch.severity === 'severe') {
      throw new Error(srtMismatch.message || 'Desajuste grave entre vídeo y subtítulos SRT.');
    }

    if (
      typeof opts.rangeStartSec === 'number' &&
      typeof opts.rangeEndSec === 'number' &&
      Number.isFinite(opts.rangeStartSec) &&
      Number.isFinite(opts.rangeEndSec) &&
      opts.rangeEndSec <= opts.rangeStartSec
    ) {
      throw new Error(
        `Rango inválido: el fin (${opts.rangeEndSec}s) debe ser mayor que el inicio (${opts.rangeStartSec}s).`
      );
    }
    if (
      typeof opts.refineStartSec === 'number' &&
      typeof opts.refineEndSec === 'number' &&
      Number.isFinite(opts.refineStartSec) &&
      Number.isFinite(opts.refineEndSec) &&
      opts.refineEndSec <= opts.refineStartSec
    ) {
      throw new Error(
        `Rango de refinamiento inválido: el fin (${opts.refineEndSec}s) debe ser mayor que el inicio (${opts.refineStartSec}s).`
      );
    }

    const rangeStartSec =
      typeof opts.rangeStartSec === 'number' && Number.isFinite(opts.rangeStartSec) && opts.rangeStartSec >= 0
        ? Math.min(durationSec - 1, opts.rangeStartSec)
        : 0;
    const rangeEndSec =
      typeof opts.rangeEndSec === 'number' && Number.isFinite(opts.rangeEndSec) && opts.rangeEndSec > rangeStartSec
        ? Math.min(durationSec, opts.rangeEndSec)
        : durationSec;
    const isPartialUserRange =
      rangeStartSec > 1 || (typeof opts.rangeEndSec === 'number' && opts.rangeEndSec < durationSec - 2);

    const rangeStartMs = Math.round(rangeStartSec * 1000);
    const rangeEndMs = Math.round(rangeEndSec * 1000);
    const rangeDurSec = Math.max(1, rangeEndSec - rangeStartSec);

    const hasRefine =
      typeof opts.refineStartSec === 'number' &&
      typeof opts.refineEndSec === 'number' &&
      Number.isFinite(opts.refineStartSec) &&
      Number.isFinite(opts.refineEndSec) &&
      opts.refineEndSec > opts.refineStartSec;
    const refineStartMs = hasRefine
      ? Math.max(rangeStartMs, Math.round((opts.refineStartSec as number) * 1000))
      : undefined;
    const refineEndMs = hasRefine
      ? Math.min(rangeEndMs, Math.round((opts.refineEndSec as number) * 1000))
      : undefined;
    const refineStepSec = hasRefine
      ? Math.max(0.5, Math.min(1.0, Number(opts.refineStepSec) || 0.75))
      : undefined;

    await fs.promises.mkdir(opts.workDir, { recursive: true });
    await fs.promises.mkdir(opts.outputDir, { recursive: true });
    const rawFramesDir = opts.checkpointDir
      ? path.join(opts.checkpointDir, 'frames_work')
      : path.join(opts.workDir, 'raw_frames');
    await fs.promises.mkdir(rawFramesDir, { recursive: true });
    const checkpointPath = opts.checkpointDir
      ? path.join(opts.checkpointDir, 'refpack_checkpoint.json')
      : path.join(opts.workDir, 'refpack_checkpoint.json');

    // Phase 3: Separated Frame Cache lookup OR Single-Pass Local Extraction with Checkpoints
    const extStart = Date.now();
    const frameCacheKey = buildFrameCacheKey({
      assetKey: materialized.assetKey,
      partialHash: assetMeta.partialHash,
      profile,
      stepSec,
      rangeStartMs,
      rangeEndMs,
      refineStartMs,
      refineEndMs,
      refineStepSec,
    });

    let extractedFrames: RawExtractedFrame[] = [];
    let frameCacheHit = false;
    let extractionMode: ReferencePackCoverageReport['extractionMode'] = 'sequential_single_pass';
    let sceneDetectionMode: 'shot_cut_detected' | 'uniform_segmentation' = 'uniform_segmentation';
    let failedChunksCount = 0;
    let framesBaseDir = rawFramesDir;

    const cachedFrames = await loadCachedFrameSet({
      cacheRootDir: opts.cacheRootDir,
      frameCacheKey,
    });

    if (cachedFrames) {
      releaseFrameCacheLock = cachedFrames.releaseLock;
      frameCacheHit = true;
      extractionMode = 'cache_hit';
      sceneDetectionMode = cachedFrames.entry.sceneDetectionMode;
      framesBaseDir = cachedFrames.dirPath;
      extractedFrames = cachedFrames.entry.frames.map((f) => ({
        fileName: f.fileName,
        absPath: path.join(cachedFrames.dirPath, f.fileName),
        timestampMs: f.timestampMs,
        ptsTimeSec: f.ptsTimeSec,
        lumaMean: f.lumaMean,
        lumaStd: f.lumaStd,
        signature: f.signature,
        source: f.source,
        isShotCut: f.source === 'shot_cut',
      }));
      emitProgress(
        'extraction',
        66,
        `Caché de fotogramas reutilizada (${extractedFrames.length} frames verificados, 0 decodificación extra).`,
        {
          processedUpToMs:
            extractedFrames.length > 0 ? extractedFrames[extractedFrames.length - 1].timestampMs : rangeStartMs,
          totalDurationMs: durationMs,
          validFramesCount: extractedFrames.length,
          provisionalCoveragePct: 99,
          failedBlocksCount: 0,
          cacheStatus: 'warm',
        }
      );
    } else {
      const totalChunks = Math.max(1, Math.ceil(rangeDurSec / CHUNK_DURATION_SEC));
      extractionMode = totalChunks === 1 ? 'sequential_single_pass' : 'sequential_chunked';

      let checkpoint: ExtractionCheckpointFile =
        (opts.resumeFromCheckpoint
          ? await loadExtractionCheckpoint(checkpointPath, {
              assetKey: materialized.assetKey,
              partialHash: assetMeta.partialHash,
              profile,
              stepSec,
              rangeStartMs,
              rangeEndMs,
            })
          : null) || {
          version: '3.0',
          algoVersion: CINESTUDIO_EXTRACTION_ALGO_VERSION,
          assetKey: materialized.assetKey,
          partialHash: assetMeta.partialHash,
          profile,
          stepSec,
          rangeStartMs,
          rangeEndMs,
          chunks: {},
          updatedAt: Date.now(),
        };

      const extractionWallStart = Date.now();
      let shotCutFramesFound = 0;

      for (let cIdx = 0; cIdx < totalChunks; cIdx += 1) {
        if (opts.signal?.aborted) {
          throw new Error('Extracción cancelada por el usuario.');
        }

        const cStart = Math.max(
          rangeStartSec,
          rangeStartSec + cIdx * CHUNK_DURATION_SEC - (cIdx > 0 ? CHUNK_OVERLAP_SEC : 0)
        );
        const cNominalEnd = Math.min(rangeEndSec, rangeStartSec + (cIdx + 1) * CHUNK_DURATION_SEC);
        const cDur = Math.max(1, cNominalEnd - cStart);
        const chunkKey = `chunk_${cIdx}`;

        // Skip already-verified chunk when resuming from checkpoint
        const existingChunk = checkpoint.chunks[chunkKey];
        if (existingChunk?.completed && existingChunk.frames.length > 0) {
          let allExist = true;
          for (const ef of existingChunk.frames) {
            const p = path.join(rawFramesDir, ef.fileName);
            if (!fs.existsSync(p)) {
              allExist = false;
              break;
            }
          }
          if (allExist) {
            for (const ef of existingChunk.frames) {
              if (ef.isShotCut) shotCutFramesFound += 1;
              extractedFrames.push({
                ...ef,
                absPath: path.join(rawFramesDir, ef.fileName),
              });
            }
            const realUpToMs =
              extractedFrames.length > 0 ? extractedFrames[extractedFrames.length - 1].timestampMs : rangeStartMs;
            const provCov = Math.min(
              100,
              Number((((realUpToMs - rangeStartMs) / Math.max(1, rangeEndMs - rangeStartMs)) * 100).toFixed(1))
            );
            emitProgress(
              'extraction',
              20 + Math.round(((cIdx + 1) / totalChunks) * 44),
              `Bloque ${cIdx + 1}/${totalChunks} recuperado desde checkpoint (${extractedFrames.length} frames válidos hasta ${formatMsToShortLabel(realUpToMs)})`,
              {
                processedUpToMs: realUpToMs,
                totalDurationMs: durationMs,
                validFramesCount: extractedFrames.length,
                provisionalCoveragePct: provCov,
                failedBlocksCount: failedChunksCount,
                cacheStatus: materialized.cacheHit ? 'warm' : 'cold',
              }
            );
            continue;
          }
        }

        const currentUpToMs =
          extractedFrames.length > 0 ? extractedFrames[extractedFrames.length - 1].timestampMs : rangeStartMs;
        emitProgress(
          'extraction',
          20 + Math.round((cIdx / totalChunks) * 44),
          totalChunks === 1
            ? `Decodificando en una sola pasada secuencial (${formatMsToShortLabel(rangeStartMs)}–${formatMsToShortLabel(rangeEndMs)})…`
            : `Decodificando bloque local ${cIdx + 1}/${totalChunks} (${formatMsToShortLabel(cStart * 1000)}–${formatMsToShortLabel(cNominalEnd * 1000)})…`,
          {
            processedUpToMs: currentUpToMs,
            totalDurationMs: durationMs,
            validFramesCount: extractedFrames.length,
            provisionalCoveragePct: Number(
              Math.max(
                0,
                Math.min(100, ((currentUpToMs - rangeStartMs) / Math.max(1, rangeEndMs - rangeStartMs)) * 100)
              ).toFixed(1)
            ),
            failedBlocksCount: failedChunksCount,
            cacheStatus: materialized.cacheHit ? 'warm' : 'cold',
          }
        );

        let chunkFrames: RawExtractedFrame[] = [];
        try {
          chunkFrames = await extractLocalSequentialChunkSinglePass({
            localFilePath: materialized.localFilePath,
            chunkIndex: cIdx,
            chunkStartSec: cStart,
            chunkDurationSec: cDur,
            stepSec,
            tileWidth: profileCfg.thumbWidthPx,
            jpegQuality: 5,
            enableShotCutDetection: true,
            shotCutThreshold: 0.38,
            ffmpegThreads,
            outDir: rawFramesDir,
            sourceTag: 'sequential',
            signal: opts.signal,
          });
        } catch (primaryErr) {
          if (opts.signal?.aborted) throw primaryErr;
          failedChunksCount += 1;
          extractionMode = 'local_range_recovery';
          // Bounded local recovery: single retry WITHOUT scene-change filter on the same local chunk
          try {
            chunkFrames = await extractLocalSequentialChunkSinglePass({
              localFilePath: materialized.localFilePath,
              chunkIndex: cIdx,
              chunkStartSec: cStart,
              chunkDurationSec: cDur,
              stepSec,
              tileWidth: profileCfg.thumbWidthPx,
              jpegQuality: 6,
              enableShotCutDetection: false,
              shotCutThreshold: 0.38,
              ffmpegThreads,
              outDir: rawFramesDir,
              sourceTag: 'recovery',
              signal: opts.signal,
            });
          } catch {
            // Chunk genuinely failed; leave empty so Quality Gate catches and blocks READY!
            chunkFrames = [];
          }
        }

        if (chunkFrames.length > 0) {
          for (const f of chunkFrames) {
            if (f.isShotCut) shotCutFramesFound += 1;
            extractedFrames.push(f);
          }
          checkpoint.chunks[chunkKey] = {
            chunkIndex: cIdx,
            startSec: cStart,
            durationSec: cDur,
            completed: true,
            frames: chunkFrames.map((f) => ({
              fileName: f.fileName,
              timestampMs: f.timestampMs,
              ptsTimeSec: f.ptsTimeSec,
              lumaMean: f.lumaMean,
              lumaStd: f.lumaStd,
              signature: f.signature,
              source: f.source,
              isShotCut: f.isShotCut,
            })),
          };
          checkpoint.updatedAt = Date.now();
          await saveExtractionCheckpointAtomic(checkpointPath, checkpoint).catch(() => {});
        }

        // Report REAL processed timestamp strictly from actual extracted frames!
        const realUpToMs =
          extractedFrames.length > 0 ? extractedFrames[extractedFrames.length - 1].timestampMs : rangeStartMs;
        const elapsedExtractSec = Math.max(0.2, (Date.now() - extractionWallStart) / 1000);
        const processedMediaSec = Math.max(0, (realUpToMs - rangeStartMs) / 1000);
        const speedX = processedMediaSec > 2 ? Number((processedMediaSec / elapsedExtractSec).toFixed(1)) : null;
        const remainingMediaSec = Math.max(0, (rangeEndMs - realUpToMs) / 1000);
        const etaSec = speedX && speedX > 0.1 ? Math.round(remainingMediaSec / speedX) : null;
        const provCov = Number(
          Math.max(
            0,
            Math.min(100, ((realUpToMs - rangeStartMs) / Math.max(1, rangeEndMs - rangeStartMs)) * 100)
          ).toFixed(1)
        );

        emitProgress(
          'extraction',
          20 + Math.round(((cIdx + 1) / totalChunks) * 44),
          `Extraídos ${extractedFrames.length} frames reales hasta ${formatMsToShortLabel(realUpToMs)}${speedX ? ` (${speedX}×)` : ''}${failedChunksCount > 0 ? ` · ${failedChunksCount} bloque(s) con recuperación` : ''}`,
          {
            processedUpToMs: realUpToMs,
            totalDurationMs: durationMs,
            validFramesCount: extractedFrames.length,
            provisionalCoveragePct: provCov,
            failedBlocksCount: failedChunksCount,
            speedX,
            etaSec,
            cacheStatus: materialized.cacheHit ? 'warm' : 'cold',
          }
        );
      }

      // Optional dense interval refinement pass (0.5–1.0s)
      if (hasRefine && refineStartMs !== undefined && refineEndMs !== undefined && refineStepSec) {
        const refFrames = await extractLocalSequentialChunkSinglePass({
          localFilePath: materialized.localFilePath,
          chunkIndex: 999,
          chunkStartSec: refineStartMs / 1000,
          chunkDurationSec: Math.max(1, (refineEndMs - refineStartMs) / 1000),
          stepSec: refineStepSec,
          tileWidth: profileCfg.thumbWidthPx,
          jpegQuality: 5,
          enableShotCutDetection: false,
          shotCutThreshold: 0.38,
          ffmpegThreads,
          outDir: rawFramesDir,
          sourceTag: 'refinement',
          signal: opts.signal,
        }).catch(() => []);
        extractedFrames.push(...refFrames);
      }

      sceneDetectionMode = shotCutFramesFound > 0 ? 'shot_cut_detected' : 'uniform_segmentation';

      // Deduplicate overlap frames (< 350 ms apart, keeping sharper frame) & sort chronologically
      extractedFrames.sort((a, b) => a.timestampMs - b.timestampMs);
      const deduped: RawExtractedFrame[] = [];
      for (const f of extractedFrames) {
        if (f.timestampMs < rangeStartMs - 500 || f.timestampMs > rangeEndMs + 1500) continue;
        const clampedTs = Math.max(rangeStartMs, Math.min(rangeEndMs, f.timestampMs));
        const normalizedFrame: RawExtractedFrame = { ...f, timestampMs: clampedTs };
        const prev = deduped[deduped.length - 1];
        if (prev && Math.abs(normalizedFrame.timestampMs - prev.timestampMs) < 350) {
          if (normalizedFrame.lumaStd > prev.lumaStd) {
            deduped[deduped.length - 1] = normalizedFrame;
          }
          continue;
        }
        deduped.push(normalizedFrame);
      }
      extractedFrames = deduped;

      // Save extracted frames to persistent separated frame cache ONLY if extraction actually covered the timeline cleanly
      if (extractedFrames.length > 0 && failedChunksCount === 0) {
        const quickSorted = extractedFrames.map((f) => f.timestampMs);
        const endGap = (rangeEndMs - quickSorted[quickSorted.length - 1]) / 1000;
        if (endGap <= 8) {
          await saveCachedFrameSet({
            cacheRootDir: opts.cacheRootDir,
            frameCacheKey,
            sourceFramesDir: rawFramesDir,
            entry: {
              assetKey: materialized.assetKey,
              partialHash: assetMeta.partialHash,
              sceneDetectionMode,
              extractionMode,
              detectedShotCutsMs: extractedFrames.filter((f) => f.isShotCut).map((f) => f.timestampMs),
              frames: extractedFrames.map((f) => ({
                fileName: f.fileName,
                timestampMs: f.timestampMs,
                ptsTimeSec: f.ptsTimeSec,
                lumaMean: f.lumaMean,
                lumaStd: f.lumaStd,
                signature: f.signature,
                source: f.source,
              })),
            },
          }).catch(() => {});
        }
      }
    }
    phaseTimings.extractionMs = Date.now() - extStart;

    // Phase 4: Selection, black/fade/duplicate/credit flagging + scene index building (NEVER delete ending!)
    const selStart = Date.now();
    const maxFramesCap =
      typeof opts.maxFramesCap === 'number' && opts.maxFramesCap >= 20
        ? Math.min(8000, Math.round(opts.maxFramesCap))
        : 4500;

    // If excess frames beyond maxFramesCap (e.g. hyper-active shot cuts), thin shot-cut extras while preserving regular interval coverage!
    if (extractedFrames.length > maxFramesCap) {
      const kept: RawExtractedFrame[] = [];
      let lastKeptMs = -999999;
      const minKeepStepMs = Math.max(500, Math.round(((rangeEndMs - rangeStartMs) / maxFramesCap) * 0.92));
      for (const f of extractedFrames) {
        if (f.source === 'refinement' || f.timestampMs - lastKeptMs >= minKeepStepMs) {
          kept.push(f);
          lastKeptMs = f.timestampMs;
        }
      }
      // Always guarantee last frame is kept so ending is never truncated
      const lastOrig = extractedFrames[extractedFrames.length - 1];
      if (lastOrig && kept[kept.length - 1]?.timestampMs !== lastOrig.timestampMs) {
        kept.push(lastOrig);
      }
      extractedFrames = kept;
    }

    const totalFrames = extractedFrames.length;
    const isBlackFlag: boolean[] = new Array(totalFrames).fill(false);
    const isFadeFlag: boolean[] = new Array(totalFrames).fill(false);
    const isDupFlag: boolean[] = new Array(totalFrames).fill(false);
    const isCreditFlag: boolean[] = new Array(totalFrames).fill(false);
    const discardReasons: Array<string | undefined> = new Array(totalFrames).fill(undefined);
    const replacementIndices: Array<number | undefined> = new Array(totalFrames).fill(undefined);

    for (let i = 0; i < totalFrames; i += 1) {
      const f = extractedFrames[i];
      // Preserve dark scenes! Only flag near-pure-black flat frames (luma < 9 AND std < 4.5)
      if (f.lumaMean < 9 && f.lumaStd < 4.5) {
        isBlackFlag[i] = true;
        discardReasons[i] = 'pure_black_frame';
      } else if (f.lumaMean < 14 && f.lumaStd < 7) {
        isFadeFlag[i] = true;
        discardReasons[i] = 'fade_transition';
      }

      if (i > 0) {
        const dist = signatureDistance(f.signature, extractedFrames[i - 1].signature);
        if (dist < 2.2 && f.lumaStd < 12) {
          isDupFlag[i] = true;
          if (!discardReasons[i]) discardReasons[i] = 'near_duplicate_static';
        }
      }

      // Flag probable credits only in final 4% if very dark/high-contrast text, NEVER deleting them!
      if (
        durationMs > 300_000 &&
        f.timestampMs > durationMs * 0.96 &&
        f.lumaMean < 24 &&
        f.lumaStd < 22
      ) {
        isCreditFlag[i] = true;
        if (!discardReasons[i]) discardReasons[i] = 'possible_end_credits';
      }
    }

    // Lookup nearby clean replacement frame for flagged blacks/fades
    for (let i = 0; i < totalFrames; i += 1) {
      if (!isBlackFlag[i] && !isFadeFlag[i]) continue;
      for (let delta = 1; delta <= 3; delta += 1) {
        const right = i + delta;
        const left = i - delta;
        if (right < totalFrames && !isBlackFlag[right] && !isFadeFlag[right]) {
          replacementIndices[i] = right;
          break;
        }
        if (left >= 0 && !isBlackFlag[left] && !isFadeFlag[left]) {
          replacementIndices[i] = left;
          break;
        }
      }
    }

    // Identify documented continuous black/fade windows (only where frames were genuinely extracted!)
    const documentedBlackFadeWindows: Array<{ startMs: number; endMs: number; reason: string }> = [];
    let runStartIdx = -1;
    for (let i = 0; i <= totalFrames; i += 1) {
      const isBf = i < totalFrames && (isBlackFlag[i] || isFadeFlag[i]);
      if (isBf && runStartIdx < 0) {
        runStartIdx = i;
      } else if (!isBf && runStartIdx >= 0) {
        const runEndIdx = i - 1;
        if (runEndIdx - runStartIdx >= 2) {
          const wStart = extractedFrames[runStartIdx].timestampMs;
          const wEnd = extractedFrames[runEndIdx].timestampMs;
          if (wEnd - wStart >= 4000) {
            documentedBlackFadeWindows.push({
              startMs: wStart,
              endMs: wEnd,
              reason: 'Fundido a negro continuo verificado en decodificación local.',
            });
          }
        }
        runStartIdx = -1;
      }
    }

    // Build scenes from real shot cuts (if detected) or clean ~30s uniform intervals
    const sceneBoundariesMs: Array<{ startMs: number; endMs: number; cutDetected: boolean }> = [];
    if (sceneDetectionMode === 'shot_cut_detected') {
      const cutTs = extractedFrames
        .filter((f) => f.isShotCut)
        .map((f) => f.timestampMs)
        .filter((t) => t > rangeStartMs + 2000 && t < rangeEndMs - 2000);
      const pts = [rangeStartMs, ...cutTs, rangeEndMs];
      // Merge ultra-short (<4s) and subdivide overly long (>45s) scenes cleanly
      let curStart = pts[0];
      for (let i = 1; i < pts.length; i += 1) {
        const targetEnd = pts[i];
        if (targetEnd - curStart < 4000 && i < pts.length - 1) continue;
        while (targetEnd - curStart > 45_000) {
          const mid = curStart + 30_000;
          sceneBoundariesMs.push({ startMs: curStart, endMs: mid, cutDetected: false });
          curStart = mid;
        }
        sceneBoundariesMs.push({
          startMs: curStart,
          endMs: targetEnd,
          cutDetected: i < pts.length - 1,
        });
        curStart = targetEnd;
      }
    } else {
      const bucketMs = rangeDurSec <= 120 ? 10_000 : 30_000;
      for (let t = rangeStartMs; t < rangeEndMs; t += bucketMs) {
        sceneBoundariesMs.push({
          startMs: t,
          endMs: Math.min(rangeEndMs, t + bucketMs),
          cutDetected: false,
        });
      }
    }
    if (sceneBoundariesMs.length === 0) {
      sceneBoundariesMs.push({ startMs: rangeStartMs, endMs: rangeEndMs, cutDetected: false });
    }

    const frameIdForIndex = (idx: number) => `F${String(idx + 1).padStart(4, '0')}`;
    const assignSceneIdForTimestamp = (tsMs: number): string => {
      for (let s = 0; s < sceneBoundariesMs.length; s += 1) {
        const sb = sceneBoundariesMs[s];
        if (tsMs >= sb.startMs && (tsMs < sb.endMs || s === sceneBoundariesMs.length - 1)) {
          return `scene_${String(s + 1).padStart(3, '0')}`;
        }
      }
      return `scene_${String(sceneBoundariesMs.length).padStart(3, '0')}`;
    };
    phaseTimings.selectionMs = Date.now() - selStart;

    // Phase 5: Dynamic-budget Contact Sheet Mosaics + JPEG Verification
    const mosStart = Date.now();
    const cols = profileCfg.gridCols;
    const rows = profileCfg.gridRows;
    const perSheet = cols * rows;
    const aspectRatio = assetMeta.width > 0 && assetMeta.height > 0 ? assetMeta.width / assetMeta.height : 16 / 9;

    let tileW = profileCfg.thumbWidthPx;
    let tileH = Math.max(80, Math.round(tileW / Math.max(1.0, Math.min(2.6, aspectRatio)) / 2) * 2);
    let sheetJpegQuality = profile === 'compact' ? 11 : profile === 'detailed' ? 5 : 8;

    const totalSheetsPlanned = Math.max(0, Math.ceil(totalFrames / perSheet));
    const contactSheetsDir = path.join(opts.outputDir, 'contact_sheets');
    await fs.promises.rm(contactSheetsDir, { recursive: true, force: true }).catch(() => {});
    await fs.promises.mkdir(contactSheetsDir, { recursive: true });

    const verifiedSheets: Record<string, { width: number; height: number; validJpeg: boolean; sizeBytes: number }> = {};
    const frameEntries: ReferencePackFrameEntry[] = [];
    const sheetRelativeFiles: string[] = [];

    // Reserve ~1.5 MB for JSON/SRT/prompt/schema overhead when sizing sheet target bytes
    const targetMediaBudgetBytes = Math.max(512 * 1024, budgetBytes - 1_500_000);
    const targetBytesPerSheet =
      totalSheetsPlanned > 0 ? Math.floor(targetMediaBudgetBytes / totalSheetsPlanned) : 250_000;

    type SheetBuildJob = {
      sIdx: number;
      startF: number;
      endF: number;
      sheetRel: string;
      sheetAbs: string;
      batch: Array<{ frameId: string; timestampMs: number; absPath: string }>;
    };

    const sheetJobs: SheetBuildJob[] = [];
    for (let sIdx = 0; sIdx < totalSheetsPlanned; sIdx += 1) {
      const startF = sIdx * perSheet;
      const endF = Math.min(totalFrames, startF + perSheet);
      const batch = extractedFrames.slice(startF, endF).map((f, offset) => ({
        frameId: frameIdForIndex(startF + offset),
        timestampMs: f.timestampMs,
        absPath: f.absPath,
      }));
      const sheetFileName = `sheet_${String(sIdx + 1).padStart(3, '0')}.jpg`;
      sheetJobs.push({
        sIdx,
        startF,
        endF,
        sheetRel: `contact_sheets/${sheetFileName}`,
        sheetAbs: path.join(contactSheetsDir, sheetFileName),
        batch,
      });
    }

    const sheetMetas: Array<{ width: number; height: number; validJpeg: boolean; sizeBytes: number } | null> =
      new Array(totalSheetsPlanned).fill(null);

    if (sheetJobs.length > 0) {
      if (opts.signal?.aborted) {
        throw new Error('Generación de mosaicos cancelada por el usuario.');
      }
      // Step 5a: Render Sheet #0 first to calibrate JPEG quality & dimensions against real measured bytes
      const firstJob = sheetJobs[0];
      let firstMeta = await renderContactSheetBatch({
        items: firstJob.batch,
        cols,
        rows,
        tileW,
        tileH,
        jpegQuality: sheetJpegQuality,
        outPath: firstJob.sheetAbs,
        ffmpegThreads,
        signal: opts.signal,
      });
      if (totalSheetsPlanned > 1 && firstMeta.sizeBytes > targetBytesPerSheet * 1.15) {
        const ratio = firstMeta.sizeBytes / Math.max(16_384, targetBytesPerSheet);
        if (ratio > 2.2) {
          tileW = Math.max(200, Math.round((tileW * 0.78) / 2) * 2);
          tileH = Math.max(80, Math.round(tileW / Math.max(1.0, Math.min(2.6, aspectRatio)) / 2) * 2);
          sheetJpegQuality = Math.min(20, sheetJpegQuality + 6);
        } else {
          sheetJpegQuality = Math.min(18, sheetJpegQuality + 4);
        }
        firstMeta = await renderContactSheetBatch({
          items: firstJob.batch,
          cols,
          rows,
          tileW,
          tileH,
          jpegQuality: sheetJpegQuality,
          outPath: firstJob.sheetAbs,
          ffmpegThreads,
          signal: opts.signal,
        });
      }
      sheetMetas[0] = firstMeta;

      // Step 5b: Render remaining sheets in bounded parallel pool (total CPU <= ffmpegThreads)
      if (sheetJobs.length > 1) {
        const sheetConcurrency = Math.max(1, Math.min(2, ffmpegThreads));
        const perWorkerThreads = Math.max(1, Math.floor(ffmpegThreads / sheetConcurrency));
        let nextJobPtr = 1;
        let completedSheets = 1;

        const runSheetWorker = async () => {
          while (true) {
            if (opts.signal?.aborted) {
              throw new Error('Generación de mosaicos cancelada por el usuario.');
            }
            const idx = nextJobPtr;
            nextJobPtr += 1;
            if (idx >= sheetJobs.length) return;
            const job = sheetJobs[idx];
            sheetMetas[idx] = await renderContactSheetBatch({
              items: job.batch,
              cols,
              rows,
              tileW,
              tileH,
              jpegQuality: sheetJpegQuality,
              outPath: job.sheetAbs,
              ffmpegThreads: perWorkerThreads,
              signal: opts.signal,
            });
            completedSheets += 1;
            if (completedSheets % 8 === 0 || completedSheets === totalSheetsPlanned) {
              const approxFrames = Math.min(totalFrames, completedSheets * perSheet);
              const realUpToMs =
                extractedFrames[Math.max(0, approxFrames - 1)]?.timestampMs ?? rangeStartMs;
              emitProgress(
                'mosaics',
                68 + Math.round((completedSheets / Math.max(1, totalSheetsPlanned)) * 18),
                `Generando mosaicos verificados ${completedSheets}/${totalSheetsPlanned} (${approxFrames} frames)…`,
                {
                  processedUpToMs: realUpToMs,
                  totalDurationMs: durationMs,
                  validFramesCount: approxFrames,
                  provisionalCoveragePct: Number(
                    Math.min(100, ((realUpToMs - rangeStartMs) / Math.max(1, rangeEndMs - rangeStartMs)) * 100).toFixed(1)
                  ),
                  failedBlocksCount: failedChunksCount,
                  cacheStatus: frameCacheHit || materialized.cacheHit ? 'warm' : 'cold',
                }
              );
            }
          }
        };

        await Promise.all(Array.from({ length: sheetConcurrency }, () => runSheetWorker()));
      }
    }

    // Assemble deterministic chronological frame_index and verifiedSheets map
    for (let sIdx = 0; sIdx < sheetJobs.length; sIdx += 1) {
      const job = sheetJobs[sIdx];
      const sheetMeta = sheetMetas[sIdx] || { width: 0, height: 0, validJpeg: false, sizeBytes: 0 };
      verifiedSheets[job.sheetRel] = sheetMeta;
      sheetRelativeFiles.push(job.sheetRel);

      for (let offset = 0; offset < job.batch.length; offset += 1) {
        const globalIdx = job.startF + offset;
        const rawF = extractedFrames[globalIdx];
        const col = offset % cols;
        const row = Math.floor(offset / cols);
        const repIdx = replacementIndices[globalIdx];
        const role: ReferencePackFrameEntry['role'] =
          rawF.source === 'refinement'
            ? 'refined'
            : rawF.source === 'shot_cut'
              ? 'shot_cut'
              : rawF.source === 'recovery'
                ? 'recovery'
                : 'regular';
        frameEntries.push({
          frameId: job.batch[offset].frameId,
          sceneId: assignSceneIdForTimestamp(rawF.timestampMs),
          timestampMs: rawF.timestampMs,
          timestamp: formatMsToTimestamp(rawF.timestampMs),
          ptsTimeSec: rawF.ptsTimeSec,
          sheetFile: job.sheetRel,
          col,
          row,
          gridCol: col,
          gridRow: row,
          x: col * tileW,
          y: row * tileH,
          width: tileW,
          height: tileH,
          lumaMean: rawF.lumaMean,
          lumaStd: rawF.lumaStd,
          role,
          isBlack: isBlackFlag[globalIdx],
          isDuplicate: isDupFlag[globalIdx],
          isBlackCandidate: isBlackFlag[globalIdx],
          isFadeCandidate: isFadeFlag[globalIdx],
          isDuplicateCandidate: isDupFlag[globalIdx],
          isCreditCandidate: isCreditFlag[globalIdx],
          ...(discardReasons[globalIdx] ? { discardReason: discardReasons[globalIdx] } : {}),
          ...(repIdx !== undefined ? { replacementFrameId: frameIdForIndex(repIdx) } : {}),
          source: rawF.source,
        });
      }
    }
    phaseTimings.mosaicsMs = Date.now() - mosStart;

    // Build scene_index.json entries
    const scenes: ReferencePackSceneEntry[] = sceneBoundariesMs.map((sb, idx) => {
      const sceneId = `scene_${String(idx + 1).padStart(3, '0')}`;
      const sceneFrames = frameEntries.filter((f) => f.sceneId === sceneId);
      const repFrame =
        sceneFrames.find((f) => !f.isBlackCandidate && !f.isFadeCandidate) || sceneFrames[0];
      const sceneCues = alignedCues
        .filter((c) => c.endMs > sb.startMs && c.startMs < sb.endMs)
        .slice(0, 12)
        .map((c) => ({
          start: formatMsToTimestamp(c.startMs),
          end: formatMsToTimestamp(c.endMs),
          text: c.cleanText.slice(0, 180),
        }));
      return {
        sceneId,
        sceneIndex: idx + 1,
        startMs: sb.startMs,
        endMs: sb.endMs,
        start: formatMsToTimestamp(sb.startMs),
        end: formatMsToTimestamp(sb.endMs),
        durationSec: Number(((sb.endMs - sb.startMs) / 1000).toFixed(2)),
        cutDetected: sb.cutDetected,
        sceneDetectionMode,
        frameIds: sceneFrames.map((f) => f.frameId),
        referenceFrames: sceneFrames.map((f) => ({
          frameId: f.frameId,
          timestamp: f.timestamp,
          timestampMs: f.timestampMs,
          sheetFile: f.sheetFile,
          role: f.role,
        })),
        representativeFrameId: repFrame?.frameId || '',
        subtitleCues: sceneCues,
        insufficientReferences: sceneFrames.length === 0,
      };
    });

    // Build real project example_v3.json & Master Prompt (NO sample_video_001 or fake FPS!)
    const exampleV3 = buildCineStudioV3MinimalExample({
      title: opts.movieTitle,
      year: opts.movieYear,
      lang: opts.language,
      durationMs,
      fps: assetMeta.fps,
      videoId: opts.projectId,
      videoHash: assetMeta.partialHash,
      srtOffsetMs: effectiveOffsetMs,
      sampleStartMs: frameEntries[0]?.timestampMs ?? 0,
      sampleSceneId: scenes[0]?.sceneId ?? 'scene_001',
      sampleFrameId: frameEntries[0]?.frameId,
    });
    const exampleValidation = validateCineStudioV3Script(exampleV3, {
      sourceDurationSec: durationSec,
      validFrameIds: new Set(frameEntries.map((f) => f.frameId)),
      validSceneIds: new Set(scenes.map((s) => s.sceneId)),
    });
    const exampleV3Text = JSON.stringify(exampleV3, null, 2);

    const movieMetadataObj: VideoTechnicalMeta & {
      movieTitle: string;
      movieYear?: string;
      projectId: string;
      algoVersion: string;
    } = {
      projectId: opts.projectId,
      movieTitle: opts.movieTitle,
      ...(opts.movieYear ? { movieYear: opts.movieYear } : {}),
      algoVersion: CINESTUDIO_EXTRACTION_ALGO_VERSION,
      durationMs,
      startTimeSec: assetMeta.startTimeSec,
      width: assetMeta.width,
      height: assetMeta.height,
      fps: assetMeta.fps,
      rFps: assetMeta.rFps,
      avgFps: assetMeta.avgFps,
      isVfr: assetMeta.isVfr,
      timeBase: assetMeta.timeBase,
      videoCodec: assetMeta.videoCodec,
      audioCodec: assetMeta.audioCodec,
      hasAudio: assetMeta.hasAudio,
      containerFormat: assetMeta.containerFormat,
      fileSizeBytes: assetMeta.fileSizeBytes,
      videoHash: assetMeta.partialHash,
      srtOffsetMs: effectiveOffsetMs,
      srtDriftRatio: effectiveDriftRatio,
    };

    // Preliminary Quality Gate evaluation (before ZIP verification; re-evaluated with ZIP integrity right after!)
    const qaStart = Date.now();
    emitProgress('qa', 88, 'Ejecutando Quality Gate obligatorio y verificando cobertura real…', {
      processedUpToMs:
        frameEntries.length > 0 ? frameEntries[frameEntries.length - 1].timestampMs : rangeStartMs,
      totalDurationMs: durationMs,
      validFramesCount: frameEntries.length,
      failedBlocksCount: failedChunksCount,
      cacheStatus: frameCacheHit || materialized.cacheHit ? 'warm' : 'cold',
    });

    const gateSamples: QualityGateFrameSample[] = frameEntries.map((f) => ({
      frameId: f.frameId,
      timestampMs: f.timestampMs,
      sheetFile: f.sheetFile,
      x: f.x,
      y: f.y,
      width: f.width,
      height: f.height,
      sheetWidth: verifiedSheets[f.sheetFile]?.width,
      sheetHeight: verifiedSheets[f.sheetFile]?.height,
      isBlackCandidate: f.isBlackCandidate,
      isFadeCandidate: f.isFadeCandidate,
      isDuplicateCandidate: f.isDuplicateCandidate,
      isCreditCandidate: f.isCreditCandidate,
      discardReason: f.discardReason,
      replacementFrameId: f.replacementFrameId,
      verifiedOnDisk: verifiedSheets[f.sheetFile]?.validJpeg ?? false,
    }));

    const preZipGate = evaluateReferencePackQualityGate({
      profile,
      targetIntervalSec: stepSec,
      movieDurationMs: durationMs,
      rangeStartMs,
      rangeEndMs,
      frames: gateSamples,
      verifiedSheets,
      verifiedZipVolumesCount: 1,
      zipIntegrityPassed: true,
      schemaValid: schemaV3Text.length >= MIN_SCHEMA_BYTES,
      exampleValid: exampleValidation.valid,
      failedChunksCount,
      documentedBlackFadeWindows,
      isPartialUserRange,
    });

    // Phase 6: Write files & build budget-aware ZIP volume(s) (diagnostic ZIP if gate failed!)
    const packStart = Date.now();
    emitProgress('packaging', 92, 'Empaquetando índices, prompt maestro y volúmenes ZIP…', {
      processedUpToMs: preZipGate.metrics.processedUpToMs,
      totalDurationMs: durationMs,
      validFramesCount: preZipGate.metrics.validFramesCount,
      provisionalCoveragePct: preZipGate.metrics.coveragePct,
      failedBlocksCount: failedChunksCount,
      cacheStatus: frameCacheHit || materialized.cacheHit ? 'warm' : 'cold',
    });

    const coreFileNames = [
      'README.md',
      'PROMPT_MAESTRO.md',
      'JSON_V3_SCHEMA.json',
      'example_v3.json',
      'movie_metadata.json',
      'manifest.json',
      'scene_index.json',
      'scenes.json',
      'frame_index.json',
      'coverage_report.json',
      ...(srtOriginalText ? ['subtitles.srt'] : []),
      ...(srtOriginalText && (effectiveOffsetMs !== 0 || effectiveDriftRatio !== 1.0)
        ? ['subtitles_aligned.srt']
        : []),
    ];
    const allRelativeFiles = [...coreFileNames, ...sheetRelativeFiles];

    const promptMarkdown = buildCineStudioV3MasterPrompt({
      title: opts.movieTitle,
      year: opts.movieYear,
      partCount: opts.partCount || 3,
      targetPartDurationSec: 75,
      lang: opts.language,
      resolution: opts.resolution || '720x1280',
      durationMs,
      fps: assetMeta.fps,
      srtOffsetMs: effectiveOffsetMs,
      videoId: opts.projectId,
      videoHash: assetMeta.partialHash,
      srtFileName: srtOriginalText ? 'subtitles.srt' : null,
      hasVisualRefPack: true,
      manifestSummary: {
        scenesCount: scenes.length,
        framesCount: frameEntries.length,
        sheetsCount: sheetRelativeFiles.length,
        files: allRelativeFiles,
      },
    });

    // Partition contact sheets across ZIP volumes honoring budgetBytes without ever truncating!
    const coreTextBytes =
      Buffer.byteLength(promptMarkdown, 'utf8') +
      Buffer.byteLength(schemaV3Text, 'utf8') +
      Buffer.byteLength(exampleV3Text, 'utf8') +
      Buffer.byteLength(JSON.stringify(frameEntries), 'utf8') +
      Buffer.byteLength(JSON.stringify(scenes), 'utf8') +
      (srtOriginalText ? Buffer.byteLength(srtOriginalText, 'utf8') : 0) +
      16_384;

    const sheetPartitions: string[][] = [];
    let currentPartSheets: string[] = [];
    let currentPartBytes = coreTextBytes;
    const budgetWarnings: string[] = [];

    for (const sheetRel of sheetRelativeFiles) {
      const sz = verifiedSheets[sheetRel]?.sizeBytes || 120_000;
      if (currentPartSheets.length > 0 && currentPartBytes + sz > budgetBytes) {
        sheetPartitions.push(currentPartSheets);
        currentPartSheets = [sheetRel];
        currentPartBytes = coreTextBytes + sz;
      } else {
        currentPartSheets.push(sheetRel);
        currentPartBytes += sz;
      }
    }
    if (currentPartSheets.length > 0 || sheetPartitions.length === 0) {
      sheetPartitions.push(currentPartSheets);
    }

    if (sheetPartitions.length > 1) {
      budgetWarnings.push(
        `El paquete completo superó el presupuesto de ${budgetMb} MB y se dividió en ${sheetPartitions.length} volúmenes ZIP con índice global completo (sin truncar la película).`
      );
    }

    const totalVolumes = sheetPartitions.length;
    const zipBasePrefix = preZipGate.passed ? 'reference_pack_v3' : 'diagnostic_incomplete_pack_v3';

    // Build initial non-circular manifest + coverageReport (ZIP sizes filled cleanly into metadata on disk, never self-referenced inside same ZIP!)
    const readmeText = buildReferencePackReadme({
      movieTitle: opts.movieTitle,
      movieYear: opts.movieYear,
      profile,
      durationMs,
      framesCount: frameEntries.length,
      scenesCount: scenes.length,
      sheetsCount: sheetRelativeFiles.length,
      coveragePct: preZipGate.metrics.coveragePct,
      maxGapSec: preZipGate.metrics.maxGapSec,
      sceneDetectionMode,
      volumesCount: totalVolumes,
      qualityGatePassed: preZipGate.passed,
    });

    const alignedSrtText =
      srtOriginalText && (effectiveOffsetMs !== 0 || effectiveDriftRatio !== 1.0)
        ? serializeCuesToSrt(alignedCues)
        : undefined;

    const buildCoverageReportObj = (
      gate: ReferencePackQualityGateResult
    ): ReferencePackCoverageReport => ({
      reportVersion: '3.0',
      generatedAt: new Date().toISOString(),
      algoVersion: CINESTUDIO_EXTRACTION_ALGO_VERSION,
      profile,
      extractionMode,
      sceneDetectionMode,
      movieDurationMs: durationMs,
      rangeStartMs,
      rangeEndMs,
      targetIntervalSec: stepSec,
      toleranceSec: gate.policy.toleranceSec,
      coverageFormula: gate.metrics.coverageFormula,
      totalScenes: scenes.length,
      totalFrames: frameEntries.length,
      uniqueFramesCount: gate.metrics.uniqueTimestampsCount,
      totalSheets: sheetRelativeFiles.length,
      processedUpToMs: gate.metrics.processedUpToMs,
      coveragePct: gate.metrics.coveragePct,
      startGapSec: gate.metrics.startGapSec,
      endGapSec: gate.metrics.endGapSec,
      maxGapSec: gate.metrics.maxGapSec,
      maxUnexcusedGapSec: gate.metrics.maxUnexcusedGapSec,
      insufficientReferenceScenes: scenes.filter((s) => s.insufficientReferences).length,
      blackFramesFlagged: frameEntries.filter((f) => f.isBlackCandidate).length,
      fadeFramesFlagged: frameEntries.filter((f) => f.isFadeCandidate).length,
      duplicateFramesFlagged: frameEntries.filter((f) => f.isDuplicateCandidate).length,
      creditFramesFlagged: frameEntries.filter((f) => f.isCreditCandidate).length,
      failedChunksCount,
      durationMismatchSevere: srtMismatch.severe,
      ...(srtOriginalSha256 ? { srtOriginalSha256 } : {}),
      ...(srtMismatch.message ? { srtDurationMismatch: srtMismatch.message } : {}),
      gapsOver5s: gate.metrics.gapsOverThreshold,
      documentedExceptions: gate.metrics.documentedExceptions,
      quarters: gate.metrics.quarters,
      buckets: gate.metrics.buckets,
      discardReasonsCount: gate.metrics.discardReasonsCount,
      qualityGatePassed: gate.passed,
      qualityGateStatus: gate.status,
      qualityGateReasons: gate.reasons,
      phaseTimingsMs: { ...phaseTimings, totalMs: Date.now() - jobStartedAt },
      cacheStatus: {
        mediaCacheHit: materialized.cacheHit,
        frameCacheHit,
        sourceKind: materialized.sourceKind,
        downloadedBytes: materialized.downloadedBytes,
      },
      warnings: [...gate.warnings, ...budgetWarnings, ...(srtMismatch.message ? [srtMismatch.message] : [])],
    });

    const preCoverageReport = buildCoverageReportObj(preZipGate);
    const frameIndexJson = JSON.stringify(
      {
        version: '3.0',
        algoVersion: CINESTUDIO_EXTRACTION_ALGO_VERSION,
        movieDurationMs: durationMs,
        fps: assetMeta.fps,
        totalFrames: frameEntries.length,
        frames: frameEntries,
      },
      null,
      2
    );
    const sceneIndexJson = JSON.stringify(
      {
        version: '3.0',
        sceneDetectionMode,
        totalScenes: scenes.length,
        scenes,
      },
      null,
      2
    );
    const movieMetadataJson = JSON.stringify(movieMetadataObj, null, 2);

    const compatSamplingMode: 'sequential_batch' | 'local_range_recovery' =
      extractionMode === 'local_range_recovery' ? 'local_range_recovery' : 'sequential_batch';

    // Build non-circular manifest embedded inside ZIPs (omits self-referential compressed ZIP byte size!)
    const embeddedVolumesMeta = sheetPartitions.map((partSheets, idx) => {
      const partFrames = frameEntries.filter((f) => partSheets.includes(f.sheetFile));
      const vStart = partFrames[0]?.timestampMs ?? rangeStartMs;
      const vEnd = partFrames[partFrames.length - 1]?.timestampMs ?? rangeEndMs;
      const fileName =
        totalVolumes === 1 ? `${zipBasePrefix}.zip` : `${zipBasePrefix}_part${idx + 1}of${totalVolumes}.zip`;
      return {
        volumeNumber: idx + 1,
        totalVolumes,
        fileName,
        startMs: vStart,
        endMs: vEnd,
        sheetFiles: partSheets,
        sheets: partSheets,
      };
    });

    const uncompressedContentBytes =
      coreTextBytes +
      sheetRelativeFiles.reduce((acc, s) => acc + (verifiedSheets[s]?.sizeBytes || 0), 0);

    const samplingObj = {
      baseIntervalSec: stepSec,
      cutThreshold: 0.38,
      thumbWidthPx: tileW,
      thumbHeightPx: tileH,
      jpegQuality: sheetJpegQuality,
      gridCols: cols,
      gridRows: rows,
      rangeStartMs,
      rangeEndMs,
      ...(typeof refineStepSec === 'number' ? { refineStepSec } : {}),
      extractionMode: compatSamplingMode,
      detailedExtractionMode: extractionMode,
    };

    const silentScenesCount = scenes.filter((s) => s.subtitleCues.length === 0).length;
    const insufficientRefScenesCount = scenes.filter((s) => s.insufficientReferences).length;
    const blackFramesCount = frameEntries.filter((f) => f.isBlackCandidate).length;
    const duplicateFramesCount = frameEntries.filter((f) => f.isDuplicateCandidate).length;
    const creditCandidatesCount = frameEntries.filter((f) => f.isCreditCandidate).length;

    const embeddedManifestBase = {
      packVersion: '3.0' as const,
      algoVersion: CINESTUDIO_EXTRACTION_ALGO_VERSION,
      generatedAt: new Date().toISOString(),
      projectId: opts.projectId,
      videoId: opts.projectId,
      movieTitle: opts.movieTitle,
      ...(opts.movieYear ? { movieYear: opts.movieYear } : {}),
      language: opts.language,
      profile,
      budgetMb,
      videoHash: assetMeta.partialHash,
      durationMs,
      fps: assetMeta.fps,
      timebase: assetMeta.timeBase || `1/${Math.max(1, Math.round(assetMeta.fps * 1000))}`,
      width: assetMeta.width,
      height: assetMeta.height,
      srtOffsetMs: effectiveOffsetMs,
      srtDriftRatio: effectiveDriftRatio,
      ...(srtOriginalSha256 ? { srtOriginalSha256 } : {}),
      sceneDetectionMode,
      extractionMode,
      sampling: samplingObj,
      canonicalSceneIndexFile: 'scene_index.json' as const,
      sceneIndexAliasFile: 'scenes.json' as const,
      frameIndexFile: 'frame_index.json' as const,
      coverageReportFile: 'coverage_report.json' as const,
      qualityGatePassed: preZipGate.passed,
      qualityGateStatus: preZipGate.status,
      qualityGateReasons: preZipGate.reasons,
      counts: {
        scenes: scenes.length,
        frames: frameEntries.length,
        sheets: sheetRelativeFiles.length,
        dialogueLines: alignedCues.length,
        silentScenes: silentScenesCount,
        insufficientReferenceScenes: insufficientRefScenesCount,
        subtitleCues: alignedCues.length,
        blackFrames: blackFramesCount,
        duplicateFrames: duplicateFramesCount,
        creditCandidates: creditCandidatesCount,
      },
      coveragePct: preZipGate.metrics.coveragePct,
      maxGapSec: preZipGate.metrics.maxGapSec,
      notices: preCoverageReport.warnings,
      uncompressedContentBytes,
      files: allRelativeFiles,
      splitVolumes: embeddedVolumesMeta,
      phaseTimingsMs: { ...phaseTimings },
      cacheStatus: preCoverageReport.cacheStatus,
    };

    const embeddedManifestJson = JSON.stringify(embeddedManifestBase, null, 2);
    const coverageReportJson = JSON.stringify(preCoverageReport, null, 2);

    // Clean stale ZIP volumes before writing new ones
    const existingOutFiles = await fs.promises.readdir(opts.outputDir).catch(() => []);
    for (const f of existingOutFiles) {
      if (f.endsWith('.zip')) {
        await fs.promises.rm(path.join(opts.outputDir, f), { force: true }).catch(() => {});
      }
    }

    // Write individual artifacts to outputDir
    await Promise.all([
      fs.promises.writeFile(path.join(opts.outputDir, 'README.md'), readmeText, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'PROMPT_MAESTRO.md'), promptMarkdown, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'JSON_V3_SCHEMA.json'), schemaV3Text, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'example_v3.json'), exampleV3Text, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'movie_metadata.json'), movieMetadataJson, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'scene_index.json'), sceneIndexJson, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'scenes.json'), sceneIndexJson, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'frame_index.json'), frameIndexJson, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'coverage_report.json'), coverageReportJson, 'utf8'),
      ...(srtOriginalText
        ? [fs.promises.writeFile(path.join(opts.outputDir, 'subtitles.srt'), srtOriginalText, 'utf8')]
        : []),
      ...(alignedSrtText
        ? [fs.promises.writeFile(path.join(opts.outputDir, 'subtitles_aligned.srt'), alignedSrtText, 'utf8')]
        : []),
    ]);

    // Build and verify each ZIP volume atomically
    const volumeZipPaths: string[] = [];
    const finalVolumes: CineStudioV3RefPackVolume[] = [];
    let allZipsValid = true;
    const zipErrors: string[] = [];

    for (let vIdx = 0; vIdx < totalVolumes; vIdx += 1) {
      const partSheets = sheetPartitions[vIdx];
      const volInfo = embeddedVolumesMeta[vIdx];
      const zipAbs = path.join(opts.outputDir, volInfo.fileName);
      const tmpZipAbs = `${zipAbs}.tmp.${process.pid}`;

      const zip = new JSZip();
      zip.file('README.md', readmeText);
      zip.file('PROMPT_MAESTRO.md', promptMarkdown);
      zip.file('JSON_V3_SCHEMA.json', schemaV3Text);
      zip.file('example_v3.json', exampleV3Text);
      zip.file('movie_metadata.json', movieMetadataJson);
      zip.file('manifest.json', embeddedManifestJson);
      zip.file('scene_index.json', sceneIndexJson);
      zip.file('scenes.json', sceneIndexJson);
      zip.file('frame_index.json', frameIndexJson);
      zip.file('coverage_report.json', coverageReportJson);
      if (srtOriginalText) zip.file('subtitles.srt', srtOriginalText);
      if (alignedSrtText) zip.file('subtitles_aligned.srt', alignedSrtText);

      for (const sheetRel of partSheets) {
        const buf = await fs.promises.readFile(path.join(opts.outputDir, sheetRel));
        zip.file(sheetRel, buf, { compression: 'STORE' }); // JPEGs are already compressed -> faster + lower CPU!
      }

      const zipBuffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });
      await fs.promises.writeFile(tmpZipAbs, zipBuffer);
      await fs.promises.rename(tmpZipAbs, zipAbs);

      const check = await verifyZipIntegrity({
        zipPath: zipAbs,
        requiredFiles: [
          'README.md',
          'PROMPT_MAESTRO.md',
          'JSON_V3_SCHEMA.json',
          'example_v3.json',
          'manifest.json',
          'frame_index.json',
          'scene_index.json',
          'coverage_report.json',
        ],
        minSchemaBytes: MIN_SCHEMA_BYTES,
      });

      if (!check.ok) {
        allZipsValid = false;
        if (check.reason) zipErrors.push(check.reason);
      }

      volumeZipPaths.push(zipAbs);
      finalVolumes.push({
        ...volInfo,
        sizeBytes: check.sizeBytes || zipBuffer.length,
      });
    }

    phaseTimings.packagingMs = Date.now() - packStart;

    // Final authoritative Fail-Closed Quality Gate (incorporating real ZIP verification!)
    const finalGate = evaluateReferencePackQualityGate({
      profile,
      targetIntervalSec: stepSec,
      movieDurationMs: durationMs,
      rangeStartMs,
      rangeEndMs,
      frames: gateSamples,
      verifiedSheets,
      verifiedZipVolumesCount: allZipsValid ? volumeZipPaths.length : 0,
      zipIntegrityPassed: allZipsValid,
      schemaValid: schemaV3Text.length >= MIN_SCHEMA_BYTES,
      exampleValid: exampleValidation.valid,
      failedChunksCount,
      documentedBlackFadeWindows,
      isPartialUserRange,
    });
    if (zipErrors.length > 0) {
      finalGate.reasons.push(...zipErrors);
    }

    phaseTimings.qaMs = Date.now() - qaStart - phaseTimings.packagingMs;
    phaseTimings.totalMs = Date.now() - jobStartedAt;

    const finalCoverageReport = buildCoverageReportObj(finalGate);
    const totalZipBytes = finalVolumes.reduce((sum, v) => sum + v.sizeBytes, 0);

    const finalManifest: GeneratedReferencePackV3Result['manifest'] = {
      ...embeddedManifestBase,
      qualityGatePassed: finalGate.passed,
      qualityGateStatus: finalGate.status,
      qualityGateReasons: finalGate.reasons,
      totalSizeBytes: totalZipBytes,
      splitVolumes: finalVolumes,
      phaseTimingsMs: { ...phaseTimings },
      cacheStatus: finalCoverageReport.cacheStatus,
    };

    // Persist authoritative manifest.json and coverage_report.json atomically on disk
    const writeAtomic = async (fileName: string, content: string) => {
      const target = path.join(opts.outputDir, fileName);
      const tmp = `${target}.tmp.${process.pid}`;
      await fs.promises.writeFile(tmp, content, 'utf8');
      await fs.promises.rename(tmp, target);
    };
    await Promise.all([
      writeAtomic('manifest.json', JSON.stringify(finalManifest, null, 2)),
      writeAtomic('coverage_report.json', JSON.stringify(finalCoverageReport, null, 2)),
    ]);

    // If passed cleanly, remove temporary extraction checkpoint so future regenerations start fresh if needed
    if (finalGate.passed && opts.checkpointDir) {
      await fs.promises.rm(opts.checkpointDir, { recursive: true, force: true }).catch(() => {});
    }

    emitProgress(
      'packaging',
      finalGate.passed ? 100 : Math.min(95, Math.max(5, Math.round(finalGate.metrics.coveragePct))),
      finalGate.passed
        ? `Paquete V3 verificado (${frameEntries.length} frames · ${sheetRelativeFiles.length} mosaicos · cobertura ${finalGate.metrics.coveragePct}% · ${(totalZipBytes / (1024 * 1024)).toFixed(1)} MB)`
        : `Quality Gate BLOQUEADO (${finalGate.status}): ${finalGate.reasons[0] || 'Cobertura insuficiente'}`,
      {
        processedUpToMs: finalGate.metrics.processedUpToMs,
        totalDurationMs: durationMs,
        validFramesCount: finalGate.metrics.validFramesCount,
        provisionalCoveragePct: finalGate.metrics.coveragePct,
        failedBlocksCount: failedChunksCount,
        cacheStatus: frameCacheHit || materialized.cacheHit ? 'warm' : 'cold',
      }
    );

    return {
      manifest: finalManifest,
      coverageReport: finalCoverageReport,
      qualityGate: finalGate,
      scenes,
      frames: frameEntries,
      frameIndex: frameEntries,
      primaryZipPath: volumeZipPaths[0],
      ...(finalGate.passed ? {} : { diagnosticZipPath: volumeZipPaths[0] }),
      volumeZipPaths,
    };
  } finally {
    materialized.releaseLock();
    releaseFrameCacheLock?.();
  }
}
