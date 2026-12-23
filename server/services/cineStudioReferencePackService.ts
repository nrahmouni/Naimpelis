import crypto from 'crypto';
import { execFile, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { ROOT_DIR } from '../config/env.ts';
import { FFMPEG_BIN, FFPROBE_BIN } from '../routes/proxies/proxyUtils.ts';
import {
  buildCineStudioV3MasterPrompt,
  buildCineStudioV3MinimalExample,
  CINESTUDIO_V3_REFPACK_PROFILES,
  formatMsToTimestamp,
  normalizeRefPackProfile,
  type CineStudioV3CoverageGap,
  type CineStudioV3CoverageReport,
  type CineStudioV3FrameIndexEntry,
  type CineStudioV3RefPackManifest,
  type CineStudioV3RefPackProfile,
  type CineStudioV3RefPackVolume,
  type CineStudioV3SceneIndexDialogue,
  type CineStudioV3SceneIndexEntry,
  type CineStudioV3SceneIndexFrame,
} from '../../shared/cineStudioV3.ts';
import {
  escapeFfmpegFilterPath,
  resolveClipFontFile,
  resolveFontconfigEnv,
  runFfmpegClipRender,
} from './clipFfmpegRenderer.ts';

export interface ParsedSrtCueMs {
  index: number;
  startMs: number;
  endMs: number;
  text: string;
}

export interface VideoStreamTechnicalMeta {
  ok: boolean;
  error?: string;
  durationMs: number;
  width: number;
  height: number;
  fps: number;
  timebase: string;
  videoCodec: string;
  audioCodec: string;
}

export interface GenerateReferencePackV3Options {
  projectId: string;
  movieTitle: string;
  movieYear?: string;
  language?: 'ES' | 'LAT' | 'VOSE' | 'EN';
  partCount?: number;
  resolution?: '720x1280' | '1080x1920';
  sourceUrl: string;
  headersArgs?: string[];
  workDir: string;
  outputDir: string;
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
  /** Optional explicit override. Default has NO artificial 48-frame cap. */
  maxFramesCap?: number;
  onProgress?: (pct: number, message: string) => void;
  signal?: AbortSignal;
}

export interface GeneratedReferencePackV3Result {
  manifest: CineStudioV3RefPackManifest;
  scenes: CineStudioV3SceneIndexEntry[];
  frameIndex: CineStudioV3FrameIndexEntry[];
  coverageReport: CineStudioV3CoverageReport;
  primaryZipPath: string;
  volumeZipPaths: string[];
  outputDir: string;
  promptMarkdown: string;
}

interface RawFrameSample {
  timestampMs: number;
  filePath: string;
  role: CineStudioV3SceneIndexFrame['role'];
  sceneId: string;
  lumaMean: number;
  lumaMax: number;
  graySig: Uint8Array | null;
  byteSize: number;
  isBlack: boolean;
  isDuplicate: boolean;
  isCreditCandidate: boolean;
}

const MAX_SAFE_FRAMES_CEILING = 4000;
const MIN_SCHEMA_BYTES = 1000;
const STAT_W = 16;
const STAT_H = 9;
const STAT_FRAME_BYTES = STAT_W * STAT_H;
const SHEET_MARGIN_PX = 4;
const SHEET_PADDING_PX = 4;

const SRT_TS_RE =
  /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/;

function parseTsPartsToMs(h: string | undefined, m: string, s: string, ms: string): number {
  return (
    (h ? Number.parseInt(h, 10) : 0) * 3_600_000 +
    Number.parseInt(m, 10) * 60_000 +
    Number.parseInt(s, 10) * 1_000 +
    Number.parseInt(ms.padEnd(3, '0'), 10)
  );
}

function formatSrtMs(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(safe / 1000);
  const remMs = safe % 1000;
  const hh = Math.floor(totalSec / 3600);
  const mm = Math.floor((totalSec % 3600) / 60);
  const ss = totalSec % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')},${String(remMs).padStart(3, '0')}`;
}

/**
 * Strips fragmented remux=1 mode on local loopback VOD proxy URLs so FFprobe/FFmpeg
 * see the true full duration instead of an empty_moov chunked header (~4.7s).
 */
export function normalizeReferenceSourceUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const isLoopback =
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '::1';
    if (isLoopback && /^\/api\/(?:providers\/(?:vod|series-stream)|belix\/vod)\//.test(parsed.pathname)) {
      if (parsed.searchParams.has('remux')) {
        parsed.searchParams.delete('remux');
      }
      if (!parsed.searchParams.has('raw')) {
        parsed.searchParams.set('raw', '1');
      }
      return parsed.toString();
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

export function computeSha256Hex(content: string | Buffer): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

export function cleanDialogueSubtitleText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, '')
    .replace(/\{\\[^}]+\}/g, '')
    .replace(/\[[^\]]{1,40}\]/g, '')
    .replace(/^\s*[-–—]\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseSrtToCuesMs(srtText: string): ParsedSrtCueMs[] {
  const normalized = String(srtText || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const cues: ParsedSrtCueMs[] = [];
  let idxCounter = 0;

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (/^(?:WEBVTT(?:\s|$)|NOTE(?:\s|$)|STYLE$|REGION$)/i.test(lines[0])) {
      continue;
    }
    if (lines.length < 2) continue;
    const tsIdx = lines.findIndex((l) => SRT_TS_RE.test(l));
    if (tsIdx < 0) continue;
    const m = lines[tsIdx].match(SRT_TS_RE);
    if (!m) continue;
    const startMs = parseTsPartsToMs(m[1], m[2], m[3], m[4]);
    const endMs = parseTsPartsToMs(m[5], m[6], m[7], m[8]);
    if (endMs <= startMs) continue;
    const text = lines
      .slice(tsIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\{\\[^}]+\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    idxCounter += 1;
    cues.push({ index: idxCounter, startMs, endMs, text });
  }
  return cues;
}

export function applySrtOffsetAndDrift(
  cues: ParsedSrtCueMs[],
  offsetMs: number,
  driftRatio = 1.0
): { alignedCues: ParsedSrtCueMs[]; alignedSrtText: string } {
  const safeOffset = Number.isFinite(offsetMs)
    ? Math.max(-600_000, Math.min(600_000, Math.round(offsetMs)))
    : 0;
  const safeDrift =
    Number.isFinite(driftRatio) && driftRatio >= 0.9 && driftRatio <= 1.1 ? driftRatio : 1.0;

  const alignedCues: ParsedSrtCueMs[] = [];
  for (const cue of cues) {
    const newStart = Math.max(0, Math.round(cue.startMs * safeDrift + safeOffset));
    const newEnd = Math.max(newStart + 200, Math.round(cue.endMs * safeDrift + safeOffset));
    alignedCues.push({
      index: alignedCues.length + 1,
      startMs: newStart,
      endMs: newEnd,
      text: cue.text,
    });
  }

  const alignedSrtText = alignedCues
    .map((c) => `${c.index}\n${formatSrtMs(c.startMs)} --> ${formatSrtMs(c.endMs)}\n${c.text}\n`)
    .join('\n');

  return { alignedCues, alignedSrtText };
}

export function detectVideoSrtDurationMismatch(
  videoDurationMs: number,
  cues: ParsedSrtCueMs[]
): { severe: boolean; reason?: string; srtLastEndMs: number } {
  const srtLastEndMs = cues.length > 0 ? cues[cues.length - 1].endMs : 0;
  if (videoDurationMs <= 0 || cues.length === 0) {
    return { severe: false, srtLastEndMs };
  }
  // Case 1: Truncated/fragmented stream (e.g., Pack 1 incident: 4.8s vs 23:47 SRT)
  if (cues.length >= 5 && videoDurationMs < 15_000 && srtLastEndMs > Math.max(videoDurationMs * 2 + 10_000, 30_000)) {
    return {
      severe: true,
      srtLastEndMs,
      reason: `El vídeo reporta solo ${formatMsToTimestamp(videoDurationMs)} pero el .SRT alcanza ${formatMsToTimestamp(srtLastEndMs)} (${cues.length} líneas). El stream o archivo parece truncado o fragmentado.`,
    };
  }
  // Case 2: Severe edition mismatch (SRT runs far beyond video duration)
  if (cues.length >= 20 && srtLastEndMs > videoDurationMs * 1.15 + 15_000) {
    return {
      severe: true,
      srtLastEndMs,
      reason: `El .SRT (${formatMsToTimestamp(srtLastEndMs)}) supera ampliamente la duración real del vídeo (${formatMsToTimestamp(videoDurationMs)}). Verifica que película y subtítulos correspondan a la misma edición.`,
    };
  }
  return { severe: false, srtLastEndMs };
}

export function previewSrtAlignmentCheckpoints(
  srtText: string,
  offsetMs: number,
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
  const { alignedCues } = applySrtOffsetAndDrift(original, offsetMs, driftRatio);
  const syncDiscrepancies: string[] = [];

  if (original.length === 0) {
    return {
      totalCues: 0,
      offsetMs,
      driftRatio,
      syncDiscrepancies: ['No se encontraron líneas de subtítulo válidas en el archivo .SRT.'],
      checkpoints: [],
    };
  }

  const lastAligned = alignedCues[alignedCues.length - 1];
  if (videoDurationMs && videoDurationMs > 0) {
    const mismatch = detectVideoSrtDurationMismatch(videoDurationMs, alignedCues);
    if (mismatch.severe && mismatch.reason) {
      syncDiscrepancies.push(mismatch.reason);
    } else if (lastAligned.endMs > videoDurationMs + 2500) {
      syncDiscrepancies.push(
        `El último subtítulo alineado (${formatMsToTimestamp(lastAligned.endMs)}) supera la duración real del vídeo (${formatMsToTimestamp(videoDurationMs)}).`
      );
    }
  }
  if (offsetMs < 0 && original[0].startMs + offsetMs < 0) {
    syncDiscrepancies.push(
      'El offset negativo desplaza los primeros subtítulos antes de 00:00:00.000 (se limitaron a 0).'
    );
  }

  const ratios = [
    { label: 'Inicio', r: 0 },
    { label: '25%', r: 0.25 },
    { label: '50%', r: 0.5 },
    { label: '75%', r: 0.75 },
    { label: 'Final', r: 1 },
  ];
  const seenIdx = new Set<number>();
  const checkpoints: Array<{
    label: string;
    originalStart: string;
    alignedStart: string;
    alignedEnd: string;
    text: string;
  }> = [];

  for (const item of ratios) {
    const idx = Math.min(original.length - 1, Math.floor(item.r * (original.length - 1)));
    if (seenIdx.has(idx)) continue;
    seenIdx.add(idx);
    const orig = original[idx];
    const al = alignedCues[idx];
    checkpoints.push({
      label: item.label,
      originalStart: formatMsToTimestamp(orig.startMs),
      alignedStart: formatMsToTimestamp(al.startMs),
      alignedEnd: formatMsToTimestamp(al.endMs),
      text: orig.text.slice(0, 140),
    });
  }

  return {
    totalCues: original.length,
    offsetMs,
    driftRatio,
    syncDiscrepancies,
    checkpoints,
  };
}

export async function probeVideoTechnicalMeta(
  sourceUrl: string,
  headersArgs: string[] = []
): Promise<VideoStreamTechnicalMeta> {
  const normalizedUrl = normalizeReferenceSourceUrl(sourceUrl);
  const isLocal = !normalizedUrl.startsWith('http://') && !normalizedUrl.startsWith('https://');
  return new Promise<VideoStreamTechnicalMeta>((resolve) => {
    execFile(
      FFPROBE_BIN,
      [
        '-v',
        'error',
        ...(isLocal ? [] : headersArgs),
        '-show_entries',
        'format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,time_base',
        '-of',
        'json',
        normalizedUrl,
      ],
      { timeout: 20_000 },
      (err, stdout, stderr) => {
        if (err || !stdout) {
          resolve({
            ok: false,
            error: String(stderr || err?.message || 'FFprobe no devolvió datos del vídeo').trim().slice(0, 300),
            durationMs: 0,
            width: 0,
            height: 0,
            fps: 24,
            timebase: '1/24000',
            videoCodec: 'unknown',
            audioCodec: 'unknown',
          });
          return;
        }
        try {
          const data = JSON.parse(String(stdout)) as {
            format?: { duration?: string };
            streams?: Array<{
              codec_type?: string;
              codec_name?: string;
              width?: number;
              height?: number;
              r_frame_rate?: string;
              avg_frame_rate?: string;
              time_base?: string;
            }>;
          };
          const vStream = data.streams?.find((s) => s.codec_type === 'video');
          const aStream = data.streams?.find((s) => s.codec_type === 'audio');
          const durationSec = Number.parseFloat(String(data.format?.duration || '0'));
          const parseFrameRateStr = (rawRate?: string): number | null => {
            if (!rawRate || typeof rawRate !== 'string') return null;
            const trimmed = rawRate.trim();
            if (!trimmed || trimmed === '0/0') return null;
            const parts = trimmed.split('/');
            let val = 0;
            if (parts.length === 2) {
              const num = Number.parseFloat(parts[0]);
              const den = Number.parseFloat(parts[1]);
              if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return null;
              val = num / den;
            } else {
              val = Number.parseFloat(trimmed);
            }
            return Number.isFinite(val) && val >= 10 && val <= 120 ? Number(val.toFixed(3)) : null;
          };
          const safeFps =
            parseFrameRateStr(vStream?.avg_frame_rate) ??
            parseFrameRateStr(vStream?.r_frame_rate) ??
            24;
          const durationMs =
            Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec * 1000) : 0;

          if (!vStream || durationMs <= 0) {
            resolve({
              ok: false,
              error: !vStream
                ? 'El archivo o stream no contiene pista de vídeo legible.'
                : 'FFprobe no pudo determinar la duración real del vídeo.',
              durationMs,
              width: vStream?.width || 0,
              height: vStream?.height || 0,
              fps: safeFps,
              timebase: vStream?.time_base || '1/24000',
              videoCodec: vStream?.codec_name || 'unknown',
              audioCodec: aStream?.codec_name || 'none',
            });
            return;
          }

          resolve({
            ok: true,
            durationMs,
            width: vStream.width && vStream.width > 0 ? vStream.width : 1280,
            height: vStream.height && vStream.height > 0 ? vStream.height : 720,
            fps: safeFps,
            timebase: vStream.time_base || '1/24000',
            videoCodec: vStream.codec_name || 'unknown',
            audioCodec: aStream?.codec_name || 'none',
          });
        } catch (parseErr) {
          resolve({
            ok: false,
            error: `Respuesta JSON inválida de FFprobe: ${(parseErr as Error)?.message || 'error'}`,
            durationMs: 0,
            width: 0,
            height: 0,
            fps: 24,
            timebase: '1/24000',
            videoCodec: 'unknown',
            audioCodec: 'unknown',
          });
        }
      }
    );
  });
}

async function computeVideoFingerprint(
  sourceUrl: string,
  meta: VideoStreamTechnicalMeta
): Promise<string> {
  const hash = crypto.createHash('sha256');
  const isLocal = !sourceUrl.startsWith('http://') && !sourceUrl.startsWith('https://');
  if (isLocal && fs.existsSync(sourceUrl)) {
    const stat = await fs.promises.stat(sourceUrl).catch(() => null);
    if (stat) {
      hash.update(`size:${stat.size}:dur:${meta.durationMs}:${meta.width}x${meta.height}`);
      const fh = await fs.promises.open(sourceUrl, 'r').catch(() => null);
      if (fh) {
        try {
          const buf = Buffer.alloc(Math.min(65_536, stat.size));
          await fh.read(buf, 0, buf.length, 0);
          hash.update(buf);
        } finally {
          await fh.close().catch(() => {});
        }
      }
      return `sha256:${hash.digest('hex').slice(0, 24)}`;
    }
  }
  hash.update(`url:${sourceUrl}|dur:${meta.durationMs}|${meta.width}x${meta.height}|${meta.fps}`);
  return `sha256:${hash.digest('hex').slice(0, 24)}`;
}

async function detectShotCutsLocal(opts: {
  sourceUrl: string;
  rangeStartSec: number;
  rangeEndSec: number;
  cutThreshold: number;
  signal?: AbortSignal;
}): Promise<Array<{ timeMs: number; score: number }>> {
  const isLocal = !opts.sourceUrl.startsWith('http://') && !opts.sourceUrl.startsWith('https://');
  if (!isLocal) return [];

  const spanSec = Math.max(1, opts.rangeEndSec - opts.rangeStartSec);
  const vf = `fps=2,scale=160:-2:flags=fast_bilinear,select='gt(scene,${opts.cutThreshold.toFixed(2)})',showinfo`;

  return new Promise<Array<{ timeMs: number; score: number }>>((resolve) => {
    if (opts.signal?.aborted) {
      resolve([]);
      return;
    }
    const child = execFile(
      FFMPEG_BIN,
      [
        '-v',
        'info',
        ...(opts.rangeStartSec > 0 ? ['-ss', opts.rangeStartSec.toFixed(3)] : []),
        '-i',
        opts.sourceUrl,
        '-t',
        spanSec.toFixed(3),
        '-vf',
        vf,
        '-an',
        '-f',
        'null',
        '-',
      ],
      { timeout: Math.min(180_000, Math.max(15_000, spanSec * 600)), maxBuffer: 8 * 1024 * 1024 },
      (_err, _stdout, stderr) => {
        const cuts: Array<{ timeMs: number; score: number }> = [];
        const text = String(stderr || '');
        const re = /pts_time:([0-9.]+)/g;
        let match: RegExpExecArray | null;
        while ((match = re.exec(text)) !== null) {
          const relSec = Number.parseFloat(match[1]);
          if (Number.isFinite(relSec) && relSec > 0.25) {
            const absMs = Math.round((opts.rangeStartSec + relSec) * 1000);
            if (cuts.length === 0 || absMs - cuts[cuts.length - 1].timeMs >= 800) {
              cuts.push({ timeMs: absMs, score: opts.cutThreshold });
            }
          }
        }
        resolve(cuts);
      }
    );

    const onAbort = () => {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
      resolve([]);
    };
    if (opts.signal) {
      opts.signal.addEventListener('abort', onAbort, { once: true });
      child.on('exit', () => opts.signal?.removeEventListener('abort', onAbort));
    }
  });
}

function escapeDrawtextValue(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%');
}

export function loadCanonicalSchemaV3Text(): string {
  const candidates = [
    path.resolve(ROOT_DIR, 'schema', 'cinestudio-v3.schema.json'),
    path.resolve(process.cwd(), 'schema', 'cinestudio-v3.schema.json'),
  ];
  for (const schemaPath of candidates) {
    if (!fs.existsSync(schemaPath)) continue;
    const text = fs.readFileSync(schemaPath, 'utf8');
    const bytes = Buffer.byteLength(text, 'utf8');
    if (bytes < MIN_SCHEMA_BYTES) {
      throw new Error(
        `El esquema canónico JSON V3 en ${schemaPath} está incompleto (${bytes} bytes < ${MIN_SCHEMA_BYTES} bytes).`
      );
    }
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || (!parsed.properties && !parsed.$defs)) {
      throw new Error(`El esquema canónico JSON V3 en ${schemaPath} no contiene properties/$defs válidos.`);
    }
    return text;
  }
  throw new Error(
    `No se encontró el esquema canónico cinestudio-v3.schema.json. Rutas comprobadas: ${candidates.join(', ')}`
  );
}

async function computeGrayStatsFromJpeg(
  imagePath: string,
  signal?: AbortSignal
): Promise<{ lumaMean: number; lumaMax: number; graySig: Uint8Array | null }> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({ lumaMean: 128, lumaMax: 255, graySig: null });
      return;
    }
    const chunks: Buffer[] = [];
    const child = spawn(
      FFMPEG_BIN,
      [
        '-v',
        'error',
        '-i',
        imagePath,
        '-vf',
        `scale=${STAT_W}:${STAT_H}:flags=fast_bilinear,format=gray`,
        '-f',
        'rawvideo',
        '-',
      ],
      { stdio: ['ignore', 'pipe', 'ignore'] }
    );
    const timer = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }, 6000);
    const onAbort = () => {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    child.stdout.on('data', (d: Buffer) => chunks.push(d));
    child.on('error', () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve({ lumaMean: 128, lumaMax: 255, graySig: null });
    });
    child.on('close', () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      const raw = Buffer.concat(chunks);
      if (raw.length < STAT_FRAME_BYTES) {
        resolve({ lumaMean: 128, lumaMax: 255, graySig: null });
        return;
      }
      const sig = new Uint8Array(STAT_FRAME_BYTES);
      let sum = 0;
      let maxVal = 0;
      for (let i = 0; i < STAT_FRAME_BYTES; i += 1) {
        const v = raw[i];
        sig[i] = v;
        sum += v;
        if (v > maxVal) maxVal = v;
      }
      resolve({
        lumaMean: Number((sum / STAT_FRAME_BYTES).toFixed(1)),
        lumaMax: maxVal,
        graySig: sig,
      });
    });
  });
}

async function computeGrayStatsBatch(
  imagePaths: string[],
  signal?: AbortSignal
): Promise<Array<{ lumaMean: number; lumaMax: number; graySig: Uint8Array | null }>> {
  // Single sequential FFmpeg pass per batch of temp JPEGs via concat demuxer or parallel lightweight reads
  const results: Array<{ lumaMean: number; lumaMax: number; graySig: Uint8Array | null }> = [];
  const batchSize = 8;
  for (let i = 0; i < imagePaths.length; i += batchSize) {
    if (signal?.aborted) break;
    const slice = imagePaths.slice(i, i + batchSize);
    const stats = await Promise.all(slice.map((p) => computeGrayStatsFromJpeg(p, signal)));
    results.push(...stats);
  }
  return results;
}

function meanAbsoluteDiff(a: Uint8Array | null, b: Uint8Array | null): number {
  if (!a || !b || a.length !== b.length) return 999;
  let total = 0;
  for (let i = 0; i < a.length; i += 1) {
    total += Math.abs(a[i] - b[i]);
  }
  return total / a.length;
}

async function extractSequentialBatchFrames(opts: {
  sourceUrl: string;
  isLocal: boolean;
  headersArgs: string[];
  chunkStartSec: number;
  chunkDurationSec: number;
  stepSec: number;
  thumbWidthPx: number;
  thumbHeightPx: number;
  jpegQuality: number;
  outDir: string;
  prefix: string;
  role: CineStudioV3SceneIndexFrame['role'];
  signal?: AbortSignal;
}): Promise<Array<{ timestampMs: number; filePath: string; role: CineStudioV3SceneIndexFrame['role'] }>> {
  await fs.promises.mkdir(opts.outDir, { recursive: true });
  const pattern = path.join(opts.outDir, `${opts.prefix}_%05d.jpg`);
  const fpsVal = (1 / Math.max(0.25, opts.stepSec)).toFixed(6);
  const vf = `fps=${fpsVal}:start_time=0,scale=${opts.thumbWidthPx}:${opts.thumbHeightPx}:force_original_aspect_ratio=decrease,pad=${opts.thumbWidthPx}:${opts.thumbHeightPx}:(ow-iw)/2:(oh-ih)/2:color=black`;
  const timeoutMs = Math.min(180_000, Math.max(25_000, Math.round(opts.chunkDurationSec * 1200)));

  const args = [
    '-y',
    '-threads',
    '1',
    ...(opts.isLocal
      ? []
      : [...opts.headersArgs, '-probesize', '2000000', '-analyzeduration', '2000000']),
    ...(opts.chunkStartSec > 0 ? ['-ss', opts.chunkStartSec.toFixed(3)] : []),
    '-i',
    opts.sourceUrl,
    '-t',
    opts.chunkDurationSec.toFixed(3),
    '-an',
    '-sn',
    '-dn',
    '-vf',
    vf,
    '-q:v',
    String(opts.jpegQuality),
    '-start_number',
    '1',
    pattern,
  ];

  await runFfmpegClipRender(args, timeoutMs, { signal: opts.signal });

  const entries = (await fs.promises.readdir(opts.outDir))
    .filter((f) => f.startsWith(`${opts.prefix}_`) && f.endsWith('.jpg'))
    .sort();

  const out: Array<{ timestampMs: number; filePath: string; role: CineStudioV3SceneIndexFrame['role'] }> = [];
  for (let i = 0; i < entries.length; i += 1) {
    const fp = path.join(opts.outDir, entries[i]);
    const st = await fs.promises.stat(fp).catch(() => null);
    if (!st || st.size <= 200) continue;
    const tsMs = Math.min(
      Math.round((opts.chunkStartSec + opts.chunkDurationSec) * 1000) - 1,
      Math.round((opts.chunkStartSec + i * opts.stepSec) * 1000)
    );
    out.push({
      timestampMs: Math.max(0, tsMs),
      filePath: fp,
      role: opts.role,
    });
  }
  return out;
}

async function extractSeekFallbackFrames(opts: {
  sourceUrl: string;
  isLocal: boolean;
  headersArgs: string[];
  timestampsMs: number[];
  thumbWidthPx: number;
  thumbHeightPx: number;
  jpegQuality: number;
  outDir: string;
  prefix: string;
  role: CineStudioV3SceneIndexFrame['role'];
  signal?: AbortSignal;
}): Promise<Array<{ timestampMs: number; filePath: string; role: CineStudioV3SceneIndexFrame['role'] }>> {
  const out: Array<{ timestampMs: number; filePath: string; role: CineStudioV3SceneIndexFrame['role'] }> = [];
  const vf = `scale=${opts.thumbWidthPx}:${opts.thumbHeightPx}:force_original_aspect_ratio=decrease,pad=${opts.thumbWidthPx}:${opts.thumbHeightPx}:(ow-iw)/2:(oh-ih)/2:color=black`;
  for (let i = 0; i < opts.timestampsMs.length; i += 1) {
    if (opts.signal?.aborted) break;
    const tsMs = opts.timestampsMs[i];
    const fp = path.join(opts.outDir, `${opts.prefix}_fb_${String(i + 1).padStart(5, '0')}.jpg`);
    const args = [
      '-y',
      '-threads',
      '1',
      ...(opts.isLocal
        ? []
        : [...opts.headersArgs, '-probesize', '1000000', '-analyzeduration', '1000000', '-noaccurate_seek']),
      '-ss',
      (tsMs / 1000).toFixed(3),
      '-i',
      opts.sourceUrl,
      '-vframes',
      '1',
      '-an',
      '-vf',
      vf,
      '-q:v',
      String(opts.jpegQuality),
      fp,
    ];
    try {
      await runFfmpegClipRender(args, 15_000, { signal: opts.signal });
      const st = await fs.promises.stat(fp).catch(() => null);
      if (st && st.size > 200) {
        out.push({ timestampMs: tsMs, filePath: fp, role: opts.role });
      }
    } catch {
      // skip individual failed frame
    }
  }
  return out;
}

async function composeLabeledContactSheet(opts: {
  frames: Array<{
    filePath: string;
    frameId: string;
    sceneId: string;
    timestampLabel: string;
    flagsTag: string;
  }>;
  gridCols: number;
  gridRows: number;
  thumbWidthPx: number;
  thumbHeightPx: number;
  jpegQuality: number;
  outputPath: string;
  fontFile: string | null;
  fontEnv: Record<string, string>;
  signal?: AbortSignal;
}): Promise<boolean> {
  const n = opts.frames.length;
  if (n === 0) return false;
  const colsNeeded = Math.min(opts.gridCols, n);
  const rowsNeeded = Math.max(1, Math.min(opts.gridRows, Math.ceil(n / opts.gridCols)));

  const inputArgs: string[] = [];
  for (const f of opts.frames) {
    inputArgs.push('-i', f.filePath);
  }

  const fontOpt = opts.fontFile ? `fontfile='${escapeFfmpegFilterPath(opts.fontFile)}':` : '';
  const labeledChains = opts.frames.map((f, idx) => {
    const rawLabel = `${f.frameId} | ${f.timestampLabel}${f.flagsTag ? ` ${f.flagsTag}` : ''}`;
    const safeLabel = escapeDrawtextValue(rawLabel);
    return `[${idx}:v]drawbox=x=0:y=ih-22:w=iw:h=22:color=black@0.76:t=fill,drawtext=${fontOpt}text='${safeLabel}':fontcolor=white:fontsize=11:x=6:y=h-17[v${idx}]`;
  });
  const concatLabels = opts.frames.map((_, idx) => `[v${idx}]`).join('');
  const filterWithText = `${labeledChains.join(';')};${concatLabels}concat=n=${n}:v=1:a=0,tile=${colsNeeded}x${rowsNeeded}:margin=${SHEET_MARGIN_PX}:padding=${SHEET_PADDING_PX}:color=0x0b0c13[out]`;

  try {
    await runFfmpegClipRender(
      [
        '-y',
        '-threads',
        '1',
        ...inputArgs,
        '-filter_complex',
        filterWithText,
        '-map',
        '[out]',
        '-frames:v',
        '1',
        '-q:v',
        String(opts.jpegQuality),
        opts.outputPath,
      ],
      30_000,
      { signal: opts.signal, extraEnv: opts.fontEnv }
    );
    if (fs.existsSync(opts.outputPath) && fs.statSync(opts.outputPath).size > 200) {
      return true;
    }
  } catch {
    // Fallback below without drawtext
  }

  const concatPlain = opts.frames.map((_, idx) => `[${idx}:v]`).join('');
  const filterPlain = `${concatPlain}concat=n=${n}:v=1:a=0,tile=${colsNeeded}x${rowsNeeded}:margin=${SHEET_MARGIN_PX}:padding=${SHEET_PADDING_PX}:color=0x0b0c13[out]`;
  await runFfmpegClipRender(
    [
      '-y',
      '-threads',
      '1',
      ...inputArgs,
      '-filter_complex',
      filterPlain,
      '-map',
      '[out]',
      '-frames:v',
      '1',
      '-q:v',
      String(opts.jpegQuality),
      opts.outputPath,
    ],
    25_000,
    { signal: opts.signal }
  );
  return fs.existsSync(opts.outputPath) && fs.statSync(opts.outputPath).size > 200;
}

async function verifyZipVolumeIntegrity(opts: {
  zipPath: string;
  requiredFiles: string[];
  minSchemaBytes: number;
}): Promise<void> {
  const buf = await fs.promises.readFile(opts.zipPath);
  if (buf.length < 256) {
    throw new Error(`El archivo ZIP ${path.basename(opts.zipPath)} está vacío o truncado (${buf.length} bytes).`);
  }
  const loaded = await JSZip.loadAsync(buf);
  for (const reqFile of opts.requiredFiles) {
    const entry = loaded.file(reqFile);
    if (!entry) {
      throw new Error(`Integridad ZIP fallida en ${path.basename(opts.zipPath)}: falta "${reqFile}".`);
    }
    const content = await entry.async('nodebuffer');
    if (reqFile === 'JSON_V3_SCHEMA.json' && content.length < opts.minSchemaBytes) {
      throw new Error(
        `Integridad ZIP fallida en ${path.basename(opts.zipPath)}: JSON_V3_SCHEMA.json demasiado pequeño (${content.length} bytes).`
      );
    }
    if (reqFile !== 'subtitles.srt' && content.length === 0) {
      throw new Error(`Integridad ZIP fallida en ${path.basename(opts.zipPath)}: "${reqFile}" está vacío.`);
    }
  }
}

/**
 * Generates the CineStudio Pro 3.0 Visual Reference Package (ZIP + persistent individual artifacts)
 * with zero internal generative AI, sequential batched FFmpeg extraction, no 48-frame cap,
 * full frame_index.json + coverage_report.json, and post-pack ZIP integrity verification.
 */
export async function generateReferencePackV3(
  opts: GenerateReferencePackV3Options
): Promise<GeneratedReferencePackV3Result> {
  if (opts.signal?.aborted) {
    throw new Error('Generación de paquete de referencia cancelada.');
  }

  const canonicalProfile = normalizeRefPackProfile(opts.profile);
  const preset = CINESTUDIO_V3_REFPACK_PROFILES[canonicalProfile];
  const budgetMb = Math.max(0.25, Math.min(200, opts.budgetMb ?? preset.defaultBudgetMb));
  const srtOffsetMs = Number.isFinite(opts.srtOffsetMs) ? Math.round(opts.srtOffsetMs ?? 0) : 0;
  const srtDriftRatio =
    typeof opts.srtDriftRatio === 'number' &&
    Number.isFinite(opts.srtDriftRatio) &&
    opts.srtDriftRatio >= 0.9 &&
    opts.srtDriftRatio <= 1.1
      ? opts.srtDriftRatio
      : 1.0;
  const refineStepSec =
    typeof opts.refineStepSec === 'number' && Number.isFinite(opts.refineStepSec)
      ? Math.max(0.5, Math.min(1.0, Number(opts.refineStepSec.toFixed(2))))
      : 0.75;

  if (
    typeof opts.rangeStartSec === 'number' &&
    typeof opts.rangeEndSec === 'number' &&
    Number.isFinite(opts.rangeStartSec) &&
    Number.isFinite(opts.rangeEndSec) &&
    opts.rangeEndSec <= opts.rangeStartSec
  ) {
    throw new Error('El rango del paquete visual es inválido: el segundo final debe ser mayor que el inicial.');
  }
  if (
    typeof opts.refineStartSec === 'number' &&
    typeof opts.refineEndSec === 'number' &&
    Number.isFinite(opts.refineStartSec) &&
    Number.isFinite(opts.refineEndSec) &&
    opts.refineEndSec <= opts.refineStartSec
  ) {
    throw new Error('El rango de refinamiento puntual es inválido: el fin debe ser mayor que el inicio.');
  }

  // Validate canonical schema BEFORE doing expensive video work
  const schemaV3Text = loadCanonicalSchemaV3Text();

  await fs.promises.mkdir(opts.outputDir, { recursive: true });
  const sheetsDir = path.join(opts.outputDir, 'contact_sheets');
  await fs.promises.rm(sheetsDir, { recursive: true, force: true }).catch(() => {});
  await fs.promises.mkdir(sheetsDir, { recursive: true });
  const existingOutEntries = await fs.promises.readdir(opts.outputDir).catch(() => []);
  await Promise.all(
    existingOutEntries
      .filter((name) => /^reference_pack_v3.*\.zip$/i.test(name) || name === 'subtitles_aligned.srt')
      .map((name) => fs.promises.rm(path.join(opts.outputDir, name), { force: true }).catch(() => {}))
  );
  const tempFramesDir = path.join(opts.workDir, `refpack_tmp_${Date.now()}`);
  await fs.promises.mkdir(tempFramesDir, { recursive: true });

  const normalizedSourceUrl = normalizeReferenceSourceUrl(opts.sourceUrl);
  const isLocal = !normalizedSourceUrl.startsWith('http://') && !normalizedSourceUrl.startsWith('https://');
  const headersArgs = opts.headersArgs || [];

  try {
    opts.onProgress?.(5, 'Inspeccionando metadatos técnicos reales del vídeo con FFprobe…');
    const meta = await probeVideoTechnicalMeta(normalizedSourceUrl, headersArgs);
    if (opts.signal?.aborted) throw new Error('Cancelado por el usuario.');

    if (!meta.ok || meta.durationMs <= 0) {
      throw new Error(
        `No se pudo leer la duración real del vídeo (${meta.error || 'sin duración'}). Verifica la fuente antes de generar el paquete.`
      );
    }

    const durationMs = meta.durationMs;
    const durationSec = durationMs / 1000;
    const videoHash = await computeVideoFingerprint(normalizedSourceUrl, meta);

    // Parse, hash & align SRT
    const rawSrtText = String(opts.srtText || '').trim();
    const srtOriginalSha256 = computeSha256Hex(rawSrtText);
    const originalCues = parseSrtToCuesMs(rawSrtText);
    const hasOffsetOrDrift = srtOffsetMs !== 0 || Math.abs(srtDriftRatio - 1.0) > 0.0001;
    const { alignedCues, alignedSrtText } = applySrtOffsetAndDrift(
      originalCues,
      srtOffsetMs,
      srtDriftRatio
    );
    const activeCues = hasOffsetOrDrift ? alignedCues : originalCues;

    // Hard check: block severe video-vs-SRT duration mismatch (fixes Pack 1 4.8s vs 23:47!)
    const durationCheck = detectVideoSrtDurationMismatch(durationMs, activeCues);
    if (durationCheck.severe && durationCheck.reason) {
      throw new Error(durationCheck.reason);
    }

    const rangeStartSec = Math.max(0, Math.min(durationSec - 0.5, opts.rangeStartSec ?? 0));
    const rangeEndSec = Math.max(
      rangeStartSec + 0.5,
      Math.min(durationSec, opts.rangeEndSec ?? durationSec)
    );
    const rangeStartMs = Math.round(rangeStartSec * 1000);
    const rangeEndMs = Math.round(rangeEndSec * 1000);
    const rangeSpanSec = Math.max(0.5, rangeEndSec - rangeStartSec);

    const { thumbWidthPx, thumbHeightPx, jpegQuality, gridCols, gridRows, cutThreshold } = preset;
    const cellsPerSheet = gridCols * gridRows;

    // Adaptive interval: NO artificial 48-frame cap!
    // Only relaxes above MAX_SAFE_FRAMES_CEILING (4000) or explicit caller maxFramesCap.
    const effectiveCap =
      typeof opts.maxFramesCap === 'number' && opts.maxFramesCap > 0
        ? Math.max(4, Math.floor(opts.maxFramesCap))
        : MAX_SAFE_FRAMES_CEILING;
    const baseIntervalSec = Math.max(
      preset.baseIntervalSec,
      Number((rangeSpanSec / effectiveCap).toFixed(2))
    );

    opts.onProgress?.(12, 'Detectando cortes de plano locales…');
    const detectedCuts = await detectShotCutsLocal({
      sourceUrl: normalizedSourceUrl,
      rangeStartSec,
      rangeEndSec,
      cutThreshold,
      signal: opts.signal,
    });
    if (opts.signal?.aborted) throw new Error('Cancelado por el usuario.');

    // Build chronological shot intervals from mechanical scene cuts (no semantic labels)
    const cutBoundariesMs: number[] = [rangeStartMs];
    for (const c of detectedCuts) {
      if (c.timeMs > rangeStartMs + 500 && c.timeMs < rangeEndMs - 500) {
        cutBoundariesMs.push(c.timeMs);
      }
    }
    cutBoundariesMs.push(rangeEndMs);
    const cutScoreMap = new Map<number, number>(detectedCuts.map((c) => [c.timeMs, c.score]));

    const rawShots: Array<{
      sceneId: string;
      shotIndex: number;
      startMs: number;
      endMs: number;
      cutDetected: boolean;
      cutScore?: number;
    }> = [];

    for (let i = 0; i < cutBoundariesMs.length - 1; i += 1) {
      const sMs = cutBoundariesMs[i];
      const eMs = cutBoundariesMs[i + 1];
      if (eMs - sMs < 300) continue;
      const maxShotSpanMs = 30_000;
      if (eMs - sMs > maxShotSpanMs) {
        const subCount = Math.ceil((eMs - sMs) / maxShotSpanMs);
        const step = Math.floor((eMs - sMs) / subCount);
        for (let k = 0; k < subCount; k += 1) {
          const subS = sMs + k * step;
          const subE = k === subCount - 1 ? eMs : subS + step;
          const shotNumber = rawShots.length + 1;
          rawShots.push({
            sceneId: `scene_${String(shotNumber).padStart(3, '0')}`,
            shotIndex: shotNumber,
            startMs: subS,
            endMs: subE,
            cutDetected: k === 0 && i > 0,
            ...(k === 0 && cutScoreMap.has(sMs) ? { cutScore: cutScoreMap.get(sMs) } : {}),
          });
        }
      } else {
        const shotNumber = rawShots.length + 1;
        rawShots.push({
          sceneId: `scene_${String(shotNumber).padStart(3, '0')}`,
          shotIndex: shotNumber,
          startMs: sMs,
          endMs: eMs,
          cutDetected: i > 0,
          ...(cutScoreMap.has(sMs) ? { cutScore: cutScoreMap.get(sMs) } : {}),
        });
      }
    }
    if (rawShots.length === 0) {
      rawShots.push({
        sceneId: 'scene_001',
        shotIndex: 1,
        startMs: rangeStartMs,
        endMs: rangeEndMs,
        cutDetected: false,
      });
    }

    const findSceneIdAt = (tsMs: number): string => {
      const hit = rawShots.find((s) => tsMs >= s.startMs && tsMs < s.endMs);
      return hit ? hit.sceneId : rawShots[rawShots.length - 1].sceneId;
    };

    // Sequential chunked frame extraction (no per-frame -ss spawns!)
    const chunkDurationSec = Math.max(30, Math.min(300, Math.round(baseIntervalSec * 80)));
    const rawExtracted: Array<{ timestampMs: number; filePath: string; role: CineStudioV3SceneIndexFrame['role'] }> = [];
    let extractionMode: 'sequential_batch' | 'seek_fallback' = 'sequential_batch';

    const totalChunks = Math.max(1, Math.ceil(rangeSpanSec / chunkDurationSec));
    for (let cIdx = 0; cIdx < totalChunks; cIdx += 1) {
      if (opts.signal?.aborted) throw new Error('Cancelado por el usuario.');
      const cStart = rangeStartSec + cIdx * chunkDurationSec;
      const cDur = Math.min(chunkDurationSec, rangeEndSec - cStart);
      if (cDur < 0.25) continue;

      const pct = 18 + Math.round((cIdx / totalChunks) * 44);
      opts.onProgress?.(
        pct,
        `Extrayendo bloque secuencial ${cIdx + 1}/${totalChunks} (${formatMsToTimestamp(cStart * 1000)}–${formatMsToTimestamp((cStart + cDur) * 1000)})…`
      );

      let chunkFrames: Array<{ timestampMs: number; filePath: string; role: CineStudioV3SceneIndexFrame['role'] }> = [];
      try {
        chunkFrames = await extractSequentialBatchFrames({
          sourceUrl: normalizedSourceUrl,
          isLocal,
          headersArgs,
          chunkStartSec: cStart,
          chunkDurationSec: cDur,
          stepSec: baseIntervalSec,
          thumbWidthPx,
          thumbHeightPx,
          jpegQuality,
          outDir: tempFramesDir,
          prefix: `c${String(cIdx).padStart(3, '0')}`,
          role: 'periodic',
          signal: opts.signal,
        });
      } catch {
        chunkFrames = [];
      }

      if (chunkFrames.length === 0) {
        extractionMode = 'seek_fallback';
        const fallbackTs: number[] = [];
        for (let t = cStart; t < cStart + cDur; t += baseIntervalSec) {
          fallbackTs.push(Math.round(t * 1000));
        }
        if (fallbackTs.length === 0) fallbackTs.push(Math.round(cStart * 1000));
        chunkFrames = await extractSeekFallbackFrames({
          sourceUrl: normalizedSourceUrl,
          isLocal,
          headersArgs,
          timestampsMs: fallbackTs,
          thumbWidthPx,
          thumbHeightPx,
          jpegQuality,
          outDir: tempFramesDir,
          prefix: `c${String(cIdx).padStart(3, '0')}`,
          role: 'periodic',
          signal: opts.signal,
        });
      }
      rawExtracted.push(...chunkFrames);
    }

    // Optional high-precision interval refinement (0.5–1.0s step)
    const refineStartMs =
      typeof opts.refineStartSec === 'number' && Number.isFinite(opts.refineStartSec)
        ? Math.max(rangeStartMs, Math.round(opts.refineStartSec * 1000))
        : undefined;
    const refineEndMs =
      typeof opts.refineEndSec === 'number' && Number.isFinite(opts.refineEndSec)
        ? Math.min(rangeEndMs, Math.round(opts.refineEndSec * 1000))
        : undefined;

    if (refineStartMs !== undefined && refineEndMs !== undefined && refineEndMs > refineStartMs) {
      opts.onProgress?.(64, `Refinando intervalo ${formatMsToTimestamp(refineStartMs)}–${formatMsToTimestamp(refineEndMs)} (paso ${refineStepSec}s)…`);
      const refStartSec = refineStartMs / 1000;
      const refDurSec = (refineEndMs - refineStartMs) / 1000;
      let refFrames: Array<{ timestampMs: number; filePath: string; role: CineStudioV3SceneIndexFrame['role'] }> = [];
      try {
        refFrames = await extractSequentialBatchFrames({
          sourceUrl: normalizedSourceUrl,
          isLocal,
          headersArgs,
          chunkStartSec: refStartSec,
          chunkDurationSec: refDurSec,
          stepSec: refineStepSec,
          thumbWidthPx,
          thumbHeightPx,
          jpegQuality,
          outDir: tempFramesDir,
          prefix: 'ref',
          role: 'refined',
          signal: opts.signal,
        });
      } catch {
        const tsList: number[] = [];
        for (let t = refineStartMs; t < refineEndMs; t += Math.round(refineStepSec * 1000)) {
          tsList.push(t);
        }
        refFrames = await extractSeekFallbackFrames({
          sourceUrl: normalizedSourceUrl,
          isLocal,
          headersArgs,
          timestampsMs: tsList,
          thumbWidthPx,
          thumbHeightPx,
          jpegQuality,
          outDir: tempFramesDir,
          prefix: 'ref',
          role: 'refined',
          signal: opts.signal,
        });
      }
      rawExtracted.push(...refFrames);
    }

    if (opts.signal?.aborted) throw new Error('Cancelado por el usuario.');

    // Sort chronologically & dedupe overlapping timestamps (< 250ms apart, preferring 'refined')
    rawExtracted.sort((a, b) => {
      if (a.timestampMs !== b.timestampMs) return a.timestampMs - b.timestampMs;
      return a.role === 'refined' ? -1 : 1;
    });
    const dedupedExtracted: typeof rawExtracted = [];
    for (const item of rawExtracted) {
      const prev = dedupedExtracted[dedupedExtracted.length - 1];
      if (prev && Math.abs(item.timestampMs - prev.timestampMs) < 250) {
        if (item.role === 'refined' && prev.role !== 'refined') {
          dedupedExtracted[dedupedExtracted.length - 1] = item;
        }
        continue;
      }
      dedupedExtracted.push(item);
    }

    // Apply explicit caller maxFramesCap ONLY if provided, always keeping first & last
    let selectedFrames = dedupedExtracted;
    if (opts.maxFramesCap && opts.maxFramesCap > 0 && dedupedExtracted.length > opts.maxFramesCap) {
      const cap = Math.max(2, Math.floor(opts.maxFramesCap));
      const kept: typeof dedupedExtracted = [];
      const stride = (dedupedExtracted.length - 1) / (cap - 1);
      for (let i = 0; i < cap; i += 1) {
        const idx = Math.min(dedupedExtracted.length - 1, Math.round(i * stride));
        const cand = dedupedExtracted[idx];
        if (!kept.includes(cand)) kept.push(cand);
      }
      selectedFrames = kept;
    }

    // Zero-AI luminance/duplicate/credit-candidate analysis (flags only; never deletes!)
    opts.onProgress?.(68, `Analizando luminancia y duplicados en ${selectedFrames.length} fotogramas…`);
    const statsList = await computeGrayStatsBatch(
      selectedFrames.map((f) => f.filePath),
      opts.signal
    );
    const creditStartThresholdMs = Math.round(durationMs * 0.9);
    const samples: RawFrameSample[] = [];
    let prevSig: Uint8Array | null = null;

    for (let i = 0; i < selectedFrames.length; i += 1) {
      const f = selectedFrames[i];
      const st = await fs.promises.stat(f.filePath).catch(() => null);
      const stat = statsList[i] || { lumaMean: 128, lumaMax: 255, graySig: null };
      const isBlack = stat.lumaMean < 12 && stat.lumaMax < 35;
      const isDuplicate = !isBlack && prevSig !== null && meanAbsoluteDiff(stat.graySig, prevSig) < 2.2;
      const nearDialogue = activeCues.some(
        (c) => c.endMs >= f.timestampMs - 2500 && c.startMs <= f.timestampMs + 2500
      );
      const isCreditCandidate =
        f.timestampMs >= creditStartThresholdMs &&
        (isBlack || (stat.lumaMean < 30 && !nearDialogue));

      prevSig = stat.graySig;
      samples.push({
        timestampMs: f.timestampMs,
        filePath: f.filePath,
        role: f.role,
        sceneId: findSceneIdAt(f.timestampMs),
        lumaMean: stat.lumaMean,
        lumaMax: stat.lumaMax,
        graySig: stat.graySig,
        byteSize: st?.size || 0,
        isBlack,
        isDuplicate,
        isCreditCandidate,
      });
    }

    // Build labeled contact sheets & exact frame_index.json entries
    const fontFile = resolveClipFontFile(true);
    const fontEnv = resolveFontconfigEnv();
    const totalSheets = Math.max(1, Math.ceil(samples.length / cellsPerSheet));
    const frameIndex: CineStudioV3FrameIndexEntry[] = [];
    const extractedFramesByScene = new Map<string, CineStudioV3SceneIndexFrame[]>();
    const sheetMetaList: Array<{
      sheetFile: string;
      sheetPath: string;
      startMs: number;
      endMs: number;
      sizeBytes: number;
    }> = [];

    let globalFrameNum = 0;
    for (let sheetIdx = 0; sheetIdx < totalSheets; sheetIdx += 1) {
      if (opts.signal?.aborted) throw new Error('Cancelado por el usuario.');
      const slice = samples.slice(sheetIdx * cellsPerSheet, (sheetIdx + 1) * cellsPerSheet);
      if (slice.length === 0) continue;

      const sheetNum = sheetIdx + 1;
      const sheetFile = `contact_sheets/sheet_${String(sheetNum).padStart(3, '0')}.jpg`;
      const sheetAbsPath = path.join(opts.outputDir, sheetFile);

      const pct = 72 + Math.round((sheetIdx / totalSheets) * 14);
      opts.onProgress?.(pct, `Generando mosaico ${sheetNum}/${totalSheets} (${slice.length} fotogramas)…`);

      const sheetFrameInputs = slice.map((sample, cellIdx) => {
        globalFrameNum += 1;
        const frameId = `frame_${String(globalFrameNum).padStart(4, '0')}`;
        const timestampLabel = formatMsToTimestamp(sample.timestampMs);
        const row = Math.floor(cellIdx / gridCols);
        const col = cellIdx % gridCols;
        const x = SHEET_MARGIN_PX + col * (thumbWidthPx + SHEET_PADDING_PX);
        const y = SHEET_MARGIN_PX + row * (thumbHeightPx + SHEET_PADDING_PX);
        const tags: string[] = [];
        if (sample.isBlack) tags.push('BLK');
        if (sample.isDuplicate) tags.push('DUP');
        if (sample.isCreditCandidate) tags.push('CRED?');

        return {
          sample,
          cellIdx,
          row,
          col,
          x,
          y,
          frameId,
          timestampLabel,
          flagsTag: tags.length ? `[${tags.join(',')}]` : '',
        };
      });

      const sheetOk = await composeLabeledContactSheet({
        frames: sheetFrameInputs.map((item) => ({
          filePath: item.sample.filePath,
          frameId: item.frameId,
          sceneId: item.sample.sceneId,
          timestampLabel: item.timestampLabel,
          flagsTag: item.flagsTag,
        })),
        gridCols,
        gridRows,
        thumbWidthPx,
        thumbHeightPx,
        jpegQuality,
        outputPath: sheetAbsPath,
        fontFile,
        fontEnv,
        signal: opts.signal,
      });

      if (sheetOk) {
        const st = await fs.promises.stat(sheetAbsPath);
        sheetMetaList.push({
          sheetFile,
          sheetPath: sheetAbsPath,
          startMs: slice[0].timestampMs,
          endMs: slice[slice.length - 1].timestampMs,
          sizeBytes: st.size,
        });

        for (const item of sheetFrameInputs) {
          frameIndex.push({
            frameId: item.frameId,
            sheetFile,
            cellIndex: item.cellIdx,
            row: item.row,
            col: item.col,
            x: item.x,
            y: item.y,
            width: thumbWidthPx,
            height: thumbHeightPx,
            timestampMs: item.sample.timestampMs,
            timestampLabel: item.timestampLabel,
            sceneId: item.sample.sceneId,
            role: item.sample.role,
            isBlack: item.sample.isBlack,
            isDuplicate: item.sample.isDuplicate,
            isCreditCandidate: item.sample.isCreditCandidate,
            lumaMean: item.sample.lumaMean,
            byteSize: item.sample.byteSize,
          });
          const list = extractedFramesByScene.get(item.sample.sceneId) || [];
          list.push({
            frameId: item.frameId,
            timestampMs: item.sample.timestampMs,
            timestampLabel: item.timestampLabel,
            sheetFile,
            cellIndex: item.cellIdx,
            role: item.sample.role,
          });
          extractedFramesByScene.set(item.sample.sceneId, list);
        }
      }
    }

    if (opts.signal?.aborted) throw new Error('Cancelado por el usuario.');

    // Assemble canonical scene_index.json (zero invented semantic labels!)
    const scenes: CineStudioV3SceneIndexEntry[] = rawShots.map((shot) => {
      const refFrames = extractedFramesByScene.get(shot.sceneId) || [];
      const matchingDialogues: CineStudioV3SceneIndexDialogue[] = activeCues
        .filter((c) => c.endMs > shot.startMs && c.startMs < shot.endMs)
        .map((c) => ({
          index: c.index,
          startMs: c.startMs,
          endMs: c.endMs,
          text: c.text,
        }));
      return {
        sceneId: shot.sceneId,
        shotIndex: shot.shotIndex,
        startMs: shot.startMs,
        endMs: shot.endMs,
        durationMs: Math.max(0, shot.endMs - shot.startMs),
        cutDetected: shot.cutDetected,
        ...(shot.cutScore !== undefined ? { cutScore: shot.cutScore } : {}),
        referenceFrames: refFrames,
        dialogues: matchingDialogues,
        hasDialogue: matchingDialogues.length > 0,
        insufficientReferences: refFrames.length === 0,
      };
    });

    // Compute coverage report (gaps > 5s, black/dup/credits flags, SRT hash)
    const gapsOver5s: CineStudioV3CoverageGap[] = [];
    let maxGapSec = 0;
    let totalGapSumSec = 0;
    const timelinePoints = frameIndex.map((f) => f.timestampMs);
    const checkPoints = [rangeStartMs, ...timelinePoints, rangeEndMs];
    for (let i = 1; i < checkPoints.length; i += 1) {
      const a = checkPoints[i - 1];
      const b = checkPoints[i];
      const gapSec = Math.max(0, (b - a) / 1000);
      if (i > 1 && i < checkPoints.length - 1) totalGapSumSec += gapSec;
      if (gapSec > maxGapSec) maxGapSec = gapSec;
      if (gapSec > 5.0) {
        gapsOver5s.push({
          startMs: a,
          endMs: b,
          gapSec: Number(gapSec.toFixed(2)),
          reason:
            canonicalProfile === 'detailed'
              ? 'Brecha > 5 s en perfil detallado: revisar o refinar este tramo.'
              : 'Brecha > 5 s respecto al muestreo objetivo.',
        });
      }
    }
    const coveredMs = Math.max(
      0,
      rangeEndMs - rangeStartMs - gapsOver5s.reduce((acc, g) => acc + Math.max(0, (g.gapSec - 5) * 1000), 0)
    );
    const coveragePct =
      rangeEndMs > rangeStartMs
        ? Number(Math.max(0, Math.min(100, (coveredMs / (rangeEndMs - rangeStartMs)) * 100)).toFixed(1))
        : 0;
    const effectiveAvgGapSec =
      timelinePoints.length > 1 ? Number((totalGapSumSec / (timelinePoints.length - 1)).toFixed(2)) : 0;

    const blackFramesCount = frameIndex.filter((f) => f.isBlack).length;
    const duplicateFramesCount = frameIndex.filter((f) => f.isDuplicate).length;
    const creditEntries = frameIndex.filter((f) => f.isCreditCandidate);
    const creditCandidateRanges: Array<{ startMs: number; endMs: number; frames: number }> = [];
    if (creditEntries.length > 0) {
      let curStart = creditEntries[0].timestampMs;
      let curEnd = creditEntries[0].timestampMs;
      let curCount = 1;
      for (let i = 1; i < creditEntries.length; i += 1) {
        if (creditEntries[i].timestampMs - curEnd <= 15_000) {
          curEnd = creditEntries[i].timestampMs;
          curCount += 1;
        } else {
          creditCandidateRanges.push({ startMs: curStart, endMs: curEnd, frames: curCount });
          curStart = creditEntries[i].timestampMs;
          curEnd = creditEntries[i].timestampMs;
          curCount = 1;
        }
      }
      creditCandidateRanges.push({ startMs: curStart, endMs: curEnd, frames: curCount });
    }

    const warnings: string[] = [];
    if (!rawSrtText) {
      warnings.push('No se adjuntó archivo .SRT; subtitles.srt está vacío.');
    }
    if (canonicalProfile === 'detailed' && gapsOver5s.length > 0) {
      warnings.push(`Perfil detallado: ${gapsOver5s.length} intervalo(s) superan los 5 s (máx. ${maxGapSec.toFixed(1)} s).`);
    } else if (gapsOver5s.length > 0) {
      warnings.push(`${gapsOver5s.length} intervalo(s) con separación > 5 s (máx. ${maxGapSec.toFixed(1)} s).`);
    }
    if (creditEntries.length > 0) {
      warnings.push(`Se marcaron ${creditEntries.length} posible(s) fotograma(s) de créditos al final (sin borrarlos).`);
    }
    if (
      activeCues.length > 0 &&
      activeCues[activeCues.length - 1].endMs > durationMs + 2500
    ) {
      warnings.push(
        `Discrepancia leve de sincronización: el .SRT termina en ${formatMsToTimestamp(activeCues[activeCues.length - 1].endMs)}, después del final real del vídeo (${formatMsToTimestamp(durationMs)}).`
      );
    }
    if (extractionMode === 'seek_fallback') {
      warnings.push('Se usó extracción por seek puntual como respaldo en al menos un bloque.');
    }
    if (baseIntervalSec > preset.baseIntervalSec) {
      warnings.push(
        `Intervalo ajustado automáticamente a ${baseIntervalSec}s para respetar el límite de seguridad (${MAX_SAFE_FRAMES_CEILING} frames).`
      );
    }

    const coverageReport: CineStudioV3CoverageReport = {
      packVersion: '3.0',
      videoId: opts.projectId,
      videoDurationMs: durationMs,
      rangeStartMs,
      rangeEndMs,
      sampledFramesCount: frameIndex.length,
      targetIntervalSec: preset.baseIntervalSec,
      effectiveAvgGapSec,
      maxGapSec: Number(maxGapSec.toFixed(2)),
      coveragePct,
      gapsOver5s,
      blackFramesCount,
      duplicateFramesCount,
      creditCandidateCount: creditEntries.length,
      creditCandidateRanges,
      srtOriginalSha256,
      srtCuesCount: originalCues.length,
      srtLastEndMs: durationCheck.srtLastEndMs,
      durationMismatchSevere: durationCheck.severe,
      warnings,
    };

    const totalFrames = frameIndex.length;
    const silentScenes = scenes.filter((s) => !s.hasDialogue).length;
    const insufficientReferenceScenes = scenes.filter((s) => s.insufficientReferences).length;

    const notices: string[] = [
      'scene_index.json contiene únicamente cortes visuales detectados mecánicamente y diálogos del .SRT; NO incluye reconocimiento semántico de personajes ni acciones.',
      'frame_index.json mapea cada frameId a su contact sheet, fila, columna y coordenadas exactas (x, y, width, height) con banderas isBlack/isDuplicate/isCreditCandidate.',
      'Ningún fotograma oscuro legítimo se elimina; solo se etiqueta como informativo.',
      ...warnings,
    ];
    if (hasOffsetOrDrift) {
      notices.push(
        `Se aplicó alineación SRT documentada (offset=${srtOffsetMs}ms, drift=${srtDriftRatio}) en subtitles_aligned.srt conservando subtitles.srt original (sha256:${srtOriginalSha256.slice(0, 16)}…).`
      );
    }

    const exampleV3Text = JSON.stringify(
      buildCineStudioV3MinimalExample({
        title: opts.movieTitle,
        year: opts.movieYear,
        lang: opts.language || 'ES',
        durationMs,
      }),
      null,
      2
    );

    const movieMetadataObj = {
      videoId: opts.projectId,
      videoHash,
      movieTitle: opts.movieTitle,
      ...(opts.movieYear ? { movieYear: opts.movieYear } : {}),
      language: opts.language || 'ES',
      durationMs,
      durationFormatted: formatMsToTimestamp(durationMs),
      width: meta.width,
      height: meta.height,
      fps: meta.fps,
      timebase: meta.timebase,
      videoCodec: meta.videoCodec,
      audioCodec: meta.audioCodec,
      srtOffsetMs,
      srtDriftRatio,
      srtOriginalSha256,
      originalSubtitlesCues: originalCues.length,
    };

    const baseFilesList = [
      'PROMPT_MAESTRO.md',
      'subtitles.srt',
      ...(hasOffsetOrDrift ? ['subtitles_aligned.srt'] : []),
      'movie_metadata.json',
      'manifest.json',
      'scene_index.json',
      'scenes.json',
      'frame_index.json',
      'coverage_report.json',
      'JSON_V3_SCHEMA.json',
      'example_v3.json',
      ...sheetMetaList.map((s) => s.sheetFile),
    ];

    const promptMarkdown = buildCineStudioV3MasterPrompt({
      title: opts.movieTitle,
      year: opts.movieYear,
      partCount: opts.partCount || 3,
      lang: opts.language || 'ES',
      resolution: opts.resolution || '720x1280',
      durationMs,
      fps: Math.round(meta.fps),
      srtOffsetMs,
      videoId: opts.projectId,
      videoHash,
      hasVisualRefPack: sheetMetaList.length > 0,
      manifestSummary: {
        scenesCount: scenes.length,
        framesCount: totalFrames,
        sheetsCount: sheetMetaList.length,
        files: baseFilesList,
      },
    });

    const sceneIndexText = JSON.stringify(
      {
        canonical: true,
        alias: 'scenes.json',
        videoId: opts.projectId,
        videoHash,
        durationMs,
        srtOffsetMs,
        srtDriftRatio,
        semanticLabelsIncluded: false,
        scenes,
      },
      null,
      2
    );
    const frameIndexText = JSON.stringify(
      {
        packVersion: '3.0',
        videoId: opts.projectId,
        videoHash,
        sheetLayout: {
          gridCols,
          gridRows,
          thumbWidthPx,
          thumbHeightPx,
          marginPx: SHEET_MARGIN_PX,
          paddingPx: SHEET_PADDING_PX,
        },
        frames: frameIndex,
      },
      null,
      2
    );
    const coverageReportText = JSON.stringify(coverageReport, null, 2);
    const movieMetadataText = JSON.stringify(movieMetadataObj, null, 2);

    const sheetBytesTotal = sheetMetaList.reduce((acc, s) => acc + s.sizeBytes, 0);
    const metaOverheadBytes =
      Buffer.byteLength(promptMarkdown, 'utf8') +
      Buffer.byteLength(rawSrtText, 'utf8') +
      Buffer.byteLength(hasOffsetOrDrift ? alignedSrtText : '', 'utf8') +
      Buffer.byteLength(movieMetadataText, 'utf8') +
      Buffer.byteLength(sceneIndexText, 'utf8') * 2 +
      Buffer.byteLength(frameIndexText, 'utf8') +
      Buffer.byteLength(coverageReportText, 'utf8') +
      Buffer.byteLength(schemaV3Text, 'utf8') +
      Buffer.byteLength(exampleV3Text, 'utf8') +
      16_384;
    const uncompressedContentBytes = metaOverheadBytes + sheetBytesTotal;

    // Partition sheets chronologically so each volume stays within budgetMb
    const budgetBytes = Math.round(budgetMb * 1024 * 1024);
    const sheetGroups: Array<typeof sheetMetaList> = [];
    let currentGroup: typeof sheetMetaList = [];
    let currentBytes = metaOverheadBytes;

    for (const sh of sheetMetaList) {
      if (currentGroup.length > 0 && currentBytes + sh.sizeBytes > budgetBytes) {
        sheetGroups.push(currentGroup);
        currentGroup = [];
        currentBytes = metaOverheadBytes;
      }
      currentGroup.push(sh);
      currentBytes += sh.sizeBytes;
    }
    if (currentGroup.length > 0 || sheetGroups.length === 0) {
      sheetGroups.push(currentGroup);
    }

    const totalVolumes = sheetGroups.length;
    const splitVolumes: CineStudioV3RefPackVolume[] = sheetGroups.map((grp, idx) => ({
      volumeNumber: idx + 1,
      totalVolumes,
      fileName:
        totalVolumes === 1
          ? 'reference_pack_v3.zip'
          : `reference_pack_v3_part${idx + 1}_of_${totalVolumes}.zip`,
      startMs: grp[0]?.startMs ?? rangeStartMs,
      endMs: grp[grp.length - 1]?.endMs ?? rangeEndMs,
      sheetFiles: grp.map((s) => s.sheetFile),
      sizeBytes: 0,
    }));

    const zipSizeNote =
      'El tamaño exacto en bytes de cada ZIP comprimido se registra en el archivo externo manifest.json para evitar autorreferencia.';

    const manifest: CineStudioV3RefPackManifest = {
      packVersion: '3.0',
      generatedAt: new Date().toISOString(),
      videoId: opts.projectId,
      videoHash,
      movieTitle: opts.movieTitle,
      ...(opts.movieYear ? { movieYear: opts.movieYear } : {}),
      language: opts.language || 'ES',
      durationMs,
      width: meta.width,
      height: meta.height,
      fps: meta.fps,
      timebase: meta.timebase,
      srtOffsetMs,
      srtDriftRatio,
      srtOriginalSha256,
      profile: canonicalProfile,
      sampling: {
        baseIntervalSec,
        cutThreshold,
        thumbWidthPx,
        thumbHeightPx,
        jpegQuality,
        gridCols,
        gridRows,
        rangeStartMs,
        rangeEndMs,
        ...(refineStartMs !== undefined ? { refinedRangeStartMs: refineStartMs } : {}),
        ...(refineEndMs !== undefined ? { refinedRangeEndMs: refineEndMs } : {}),
        refineStepSec,
        extractionMode,
      },
      budgetMb,
      totalSizeBytes: 0,
      uncompressedContentBytes,
      sheetBytesTotal,
      zipSizeNote,
      splitVolumes,
      canonicalSceneIndexFile: 'scene_index.json',
      sceneIndexAliasFile: 'scenes.json',
      frameIndexFile: 'frame_index.json',
      coverageReportFile: 'coverage_report.json',
      files: baseFilesList,
      counts: {
        scenes: scenes.length,
        frames: totalFrames,
        sheets: sheetMetaList.length,
        dialogueLines: activeCues.length,
        silentScenes,
        insufficientReferenceScenes,
        blackFrames: blackFramesCount,
        duplicateFrames: duplicateFramesCount,
        creditCandidates: creditEntries.length,
      },
      coveragePct,
      maxGapSec: Number(maxGapSec.toFixed(2)),
      notices,
    };

    opts.onProgress?.(88, `Empaquetando y verificando ${totalVolumes} archivo(s) ZIP…`);

    // Write individual persistent artifacts for separate downloads
    await Promise.all([
      fs.promises.writeFile(path.join(opts.outputDir, 'PROMPT_MAESTRO.md'), promptMarkdown, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'subtitles.srt'), rawSrtText, 'utf8'),
      ...(hasOffsetOrDrift
        ? [fs.promises.writeFile(path.join(opts.outputDir, 'subtitles_aligned.srt'), alignedSrtText, 'utf8')]
        : []),
      fs.promises.writeFile(path.join(opts.outputDir, 'movie_metadata.json'), movieMetadataText, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'scene_index.json'), sceneIndexText, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'scenes.json'), sceneIndexText, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'frame_index.json'), frameIndexText, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'coverage_report.json'), coverageReportText, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'JSON_V3_SCHEMA.json'), schemaV3Text, 'utf8'),
      fs.promises.writeFile(path.join(opts.outputDir, 'example_v3.json'), exampleV3Text, 'utf8'),
    ]);

    const volumeZipPaths: string[] = [];
    let totalZipBytes = 0;

    for (let vIdx = 0; vIdx < totalVolumes; vIdx += 1) {
      if (opts.signal?.aborted) throw new Error('Cancelado por el usuario.');
      const vol = splitVolumes[vIdx];
      const grp = sheetGroups[vIdx];
      const zip = new JSZip();

      zip.file('PROMPT_MAESTRO.md', promptMarkdown);
      zip.file('subtitles.srt', rawSrtText);
      if (hasOffsetOrDrift) {
        zip.file('subtitles_aligned.srt', alignedSrtText);
      }
      zip.file('movie_metadata.json', movieMetadataText);
      zip.file('scene_index.json', sceneIndexText);
      zip.file('scenes.json', sceneIndexText);
      zip.file('frame_index.json', frameIndexText);
      zip.file('coverage_report.json', coverageReportText);
      zip.file('JSON_V3_SCHEMA.json', schemaV3Text);
      zip.file('example_v3.json', exampleV3Text);

      // Omit self-referential compressed ZIP sizes inside the ZIP manifest.json (no misleading 0!)
      const { totalSizeBytes: _omittedTotal, splitVolumes: _omittedVols, ...insideManifestBase } = manifest;
      const insideVolumes = splitVolumes.map(({ sizeBytes: _omittedVolSize, ...rest }) => rest);
      const insideManifest = {
        ...insideManifestBase,
        splitVolumes: insideVolumes,
        notices: [
          ...manifest.notices,
          ...(totalVolumes > 1
            ? [
                `Volumen ${vol.volumeNumber} de ${totalVolumes}: cubre ${formatMsToTimestamp(vol.startMs)} a ${formatMsToTimestamp(vol.endMs)}. Incluye índice común completo (scene_index.json, frame_index.json, coverage_report.json y manifest.json).`,
              ]
            : []),
        ],
      };
      zip.file('manifest.json', JSON.stringify(insideManifest, null, 2));

      const includedSheets: string[] = [];
      for (const sh of grp) {
        if (fs.existsSync(sh.sheetPath)) {
          const buf = await fs.promises.readFile(sh.sheetPath);
          zip.file(sh.sheetFile, buf);
          includedSheets.push(sh.sheetFile);
        }
      }

      const zipBuf = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });
      const volPath = path.join(opts.outputDir, vol.fileName);
      await fs.promises.writeFile(volPath, zipBuf);

      // Post-pack integrity verification via JSZip.loadAsync
      await verifyZipVolumeIntegrity({
        zipPath: volPath,
        requiredFiles: [
          'PROMPT_MAESTRO.md',
          'subtitles.srt',
          ...(hasOffsetOrDrift ? ['subtitles_aligned.srt'] : []),
          'movie_metadata.json',
          'manifest.json',
          'scene_index.json',
          'scenes.json',
          'frame_index.json',
          'coverage_report.json',
          'JSON_V3_SCHEMA.json',
          'example_v3.json',
          ...includedSheets,
        ],
        minSchemaBytes: MIN_SCHEMA_BYTES,
      });

      vol.sizeBytes = zipBuf.length;
      totalZipBytes += zipBuf.length;
      volumeZipPaths.push(volPath);
    }

    manifest.totalSizeBytes = totalZipBytes;
    await fs.promises.writeFile(
      path.join(opts.outputDir, 'manifest.json'),
      JSON.stringify(manifest, null, 2),
      'utf8'
    );

    opts.onProgress?.(
      100,
      `Paquete de referencia V3 verificado (${totalVolumes} ZIP · ${totalFrames} frames · ${sheetMetaList.length} mosaicos · cobertura ${coveragePct}%).`
    );

    return {
      manifest,
      scenes,
      frameIndex,
      coverageReport,
      primaryZipPath: volumeZipPaths[0],
      volumeZipPaths,
      outputDir: opts.outputDir,
      promptMarkdown,
    };
  } finally {
    await fs.promises.rm(tempFramesDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Safely resolves a relative file inside a project's refpack directory, preventing path traversal.
 */
export function resolveSafeRefPackArtifactPath(refPackDir: string, relativeFile: string): string | null {
  const raw = String(relativeFile || '').trim();
  if (!raw || raw.includes('\0')) return null;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const normalizedRel = decoded.replace(/\\/g, '/');
  if (
    !normalizedRel ||
    normalizedRel.startsWith('/') ||
    /^[A-Za-z]:/.test(normalizedRel) ||
    normalizedRel.includes('..') ||
    normalizedRel.includes('\0')
  ) {
    return null;
  }
  const baseDir = path.resolve(refPackDir);
  const resolved = path.resolve(baseDir, normalizedRel);
  if (resolved !== baseDir && !resolved.startsWith(`${baseDir}${path.sep}`)) {
    return null;
  }
  return resolved;
}
