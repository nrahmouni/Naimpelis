import crypto from 'crypto';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { ROOT_DIR } from '../config/env.ts';
import { FFMPEG_BIN, FFPROBE_BIN } from '../routes/proxies/proxyUtils.ts';
import {
  buildCineStudioV3MasterPrompt,
  buildCineStudioV3MinimalExample,
  formatMsToTimestamp,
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
  budgetMb?: number;
  maxFramesCap?: number;
  onProgress?: (pct: number, message: string) => void;
  signal?: AbortSignal;
}

export interface GeneratedReferencePackV3Result {
  manifest: CineStudioV3RefPackManifest;
  scenes: CineStudioV3SceneIndexEntry[];
  primaryZipPath: string;
  volumeZipPaths: string[];
  outputDir: string;
  promptMarkdown: string;
}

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
  const safeOffset = Number.isFinite(offsetMs) ? Math.max(-600_000, Math.min(600_000, Math.round(offsetMs))) : 0;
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
  if (videoDurationMs && videoDurationMs > 0 && lastAligned.endMs > videoDurationMs + 2500) {
    syncDiscrepancies.push(
      `El último subtítulo alineado (${formatMsToTimestamp(lastAligned.endMs)}) supera la duración real del vídeo (${formatMsToTimestamp(videoDurationMs)}).`
    );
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
  const isLocal = !sourceUrl.startsWith('http://') && !sourceUrl.startsWith('https://');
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
        sourceUrl,
      ],
      { timeout: 15_000 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve({
            durationMs: 0,
            width: 1280,
            height: 720,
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

          resolve({
            durationMs: Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec * 1000) : 0,
            width: vStream?.width && vStream.width > 0 ? vStream.width : 1280,
            height: vStream?.height && vStream.height > 0 ? vStream.height : 720,
            fps: safeFps,
            timebase: vStream?.time_base || '1/24000',
            videoCodec: vStream?.codec_name || 'unknown',
            audioCodec: aStream?.codec_name || 'none',
          });
        } catch {
          resolve({
            durationMs: 0,
            width: 1280,
            height: 720,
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
  // Only run full shot-cut scan synchronously on clips up to 45 min; for huge files sample at 2fps scale 160px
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
      { timeout: Math.min(90_000, Math.max(12_000, spanSec * 600)), maxBuffer: 8 * 1024 * 1024 },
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

function loadCanonicalSchemaV3Text(): string {
  const schemaPath = path.resolve(ROOT_DIR, 'schema', 'cinestudio-v3.schema.json');
  if (fs.existsSync(schemaPath)) {
    return fs.readFileSync(schemaPath, 'utf8');
  }
  return JSON.stringify({ $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'CineStudio Pro 3.0' }, null, 2);
}

/**
 * Generates the CineStudio Pro 3.0 Visual Reference Package (ZIP + persistent individual artifacts)
 * with zero internal generative AI and strict chronological budget splitting.
 */
export async function generateReferencePackV3(
  opts: GenerateReferencePackV3Options
): Promise<GeneratedReferencePackV3Result> {
  if (opts.signal?.aborted) {
    throw new Error('Generación de paquete de referencia cancelada.');
  }

  const profile: CineStudioV3RefPackProfile = opts.profile === 'detailed' ? 'detailed' : 'light';
  const budgetMb = Math.max(0.25, Math.min(200, opts.budgetMb ?? 30));
  const srtOffsetMs = Number.isFinite(opts.srtOffsetMs) ? Math.round(opts.srtOffsetMs ?? 0) : 0;
  const srtDriftRatio =
    typeof opts.srtDriftRatio === 'number' &&
    Number.isFinite(opts.srtDriftRatio) &&
    opts.srtDriftRatio >= 0.9 &&
    opts.srtDriftRatio <= 1.1
      ? opts.srtDriftRatio
      : 1.0;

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

  const isLocal = !opts.sourceUrl.startsWith('http://') && !opts.sourceUrl.startsWith('https://');
  const headersArgs = opts.headersArgs || [];

  try {
    opts.onProgress?.(5, 'Inspeccionando metadatos técnicos del vídeo con FFprobe…');
    const meta = await probeVideoTechnicalMeta(opts.sourceUrl, headersArgs);
    if (opts.signal?.aborted) throw new Error('Cancelado por el usuario.');

    const durationMs = Math.max(1000, meta.durationMs || 60_000);
    const durationSec = durationMs / 1000;
    const videoHash = await computeVideoFingerprint(opts.sourceUrl, meta);

    const rangeStartSec = Math.max(0, Math.min(durationSec - 1, opts.rangeStartSec ?? 0));
    const rangeEndSec = Math.max(
      rangeStartSec + 1,
      Math.min(durationSec, opts.rangeEndSec ?? durationSec)
    );
    const rangeSpanSec = rangeEndSec - rangeStartSec;

    // Parse & align SRT
    const rawSrtText = String(opts.srtText || '').trim();
    const originalCues = parseSrtToCuesMs(rawSrtText);
    const hasOffsetOrDrift = srtOffsetMs !== 0 || Math.abs(srtDriftRatio - 1.0) > 0.0001;
    const { alignedCues, alignedSrtText } = applySrtOffsetAndDrift(
      originalCues,
      srtOffsetMs,
      srtDriftRatio
    );
    const activeCues = hasOffsetOrDrift ? alignedCues : originalCues;

    // Adaptive sampling parameters
    const thumbWidthPx = 320;
    const thumbHeightPx = 180;
    const jpegQuality = profile === 'detailed' ? 4 : 6;
    const gridCols = 4;
    const gridRows = 4;
    const cellsPerSheet = gridCols * gridRows;
    const cutThreshold = profile === 'detailed' ? 0.24 : 0.28;

    // Default 2-3s when budget allows; adaptively relax on feature-length movies to stay near budget
    const defaultMaxFrames =
      opts.maxFramesCap ??
      (isLocal
        ? profile === 'detailed'
          ? 240
          : 128
        : profile === 'detailed'
        ? 80
        : 48);
    const idealInterval = profile === 'detailed' ? 2.0 : 3.0;
    const adaptiveInterval = Math.max(
      idealInterval,
      Number((rangeSpanSec / Math.max(12, defaultMaxFrames * 0.72)).toFixed(2))
    );

    opts.onProgress?.(14, 'Detectando cortes de plano por diferencias visuales…');
    const detectedCuts = await detectShotCutsLocal({
      sourceUrl: opts.sourceUrl,
      rangeStartSec,
      rangeEndSec,
      cutThreshold,
      signal: opts.signal,
    });
    if (opts.signal?.aborted) throw new Error('Cancelado por el usuario.');

    // Build chronological shot intervals from cuts + adaptive splits on long shots
    const rangeStartMs = Math.round(rangeStartSec * 1000);
    const rangeEndMs = Math.round(rangeEndSec * 1000);
    const cutBoundariesMs: number[] = [rangeStartMs];
    for (const c of detectedCuts) {
      if (c.timeMs > rangeStartMs + 500 && c.timeMs < rangeEndMs - 500) {
        cutBoundariesMs.push(c.timeMs);
      }
    }
    cutBoundariesMs.push(rangeEndMs);

    const cutScoreMap = new Map<number, number>(detectedCuts.map((c) => [c.timeMs, c.score]));

    interface PlannedSample {
      sceneIdx: number;
      sceneId: string;
      timestampMs: number;
      role: CineStudioV3SceneIndexFrame['role'];
    }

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
      // Subdivide very long continuous shots (> 30s) into manageable indexable segments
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

    if (rawShots.length === 0 && rangeEndMs > rangeStartMs) {
      rawShots.push({
        sceneId: 'scene_001',
        shotIndex: 1,
        startMs: rangeStartMs,
        endMs: rangeEndMs,
        cutDetected: false,
      });
    }

    // Plan frame extraction timestamps: cut start/mid/end + periodic + optional refined interval
    const plannedSamples: PlannedSample[] = [];
    const pushUniqueSample = (sample: PlannedSample, minGapMs = 600): void => {
      if (sample.timestampMs < rangeStartMs || sample.timestampMs >= rangeEndMs) return;
      const tooClose = plannedSamples.some(
        (existing) => Math.abs(existing.timestampMs - sample.timestampMs) < minGapMs
      );
      if (!tooClose) plannedSamples.push(sample);
    };

    for (let sIdx = 0; sIdx < rawShots.length; sIdx += 1) {
      const shot = rawShots[sIdx];
      const dur = shot.endMs - shot.startMs;
      const startSample = Math.min(shot.endMs - 100, shot.startMs + Math.min(250, Math.round(dur * 0.12)));
      pushUniqueSample({
        sceneIdx: sIdx,
        sceneId: shot.sceneId,
        timestampMs: startSample,
        role: shot.cutDetected ? 'cut_start' : 'periodic',
      });
      if (profile === 'detailed' && dur >= 2200) {
        pushUniqueSample({
          sceneIdx: sIdx,
          sceneId: shot.sceneId,
          timestampMs: shot.startMs + Math.round(dur * 0.5),
          role: 'shot_mid',
        });
        pushUniqueSample({
          sceneIdx: sIdx,
          sceneId: shot.sceneId,
          timestampMs: Math.max(shot.startMs + 400, shot.endMs - Math.min(300, Math.round(dur * 0.12))),
          role: 'shot_end',
        });
      }
      // Periodic sampling inside long shots
      const stepMs = Math.max(1500, Math.round(adaptiveInterval * 1000));
      for (let t = shot.startMs + stepMs; t < shot.endMs - 400; t += stepMs) {
        pushUniqueSample({
          sceneIdx: sIdx,
          sceneId: shot.sceneId,
          timestampMs: t,
          role: 'periodic',
        });
      }
    }

    // Optional high-precision interval refinement
    const refineStartMs =
      typeof opts.refineStartSec === 'number' && Number.isFinite(opts.refineStartSec)
        ? Math.max(rangeStartMs, Math.round(opts.refineStartSec * 1000))
        : undefined;
    const refineEndMs =
      typeof opts.refineEndSec === 'number' && Number.isFinite(opts.refineEndSec)
        ? Math.min(rangeEndMs, Math.round(opts.refineEndSec * 1000))
        : undefined;
    if (refineStartMs !== undefined && refineEndMs !== undefined && refineEndMs > refineStartMs) {
      for (let t = refineStartMs; t < refineEndMs; t += 1000) {
        const ownerIdx = Math.max(
          0,
          rawShots.findIndex((s) => t >= s.startMs && t < s.endMs)
        );
        pushUniqueSample(
          {
            sceneIdx: ownerIdx,
            sceneId: rawShots[ownerIdx]?.sceneId || 'scene_001',
            timestampMs: t,
            role: 'refined',
          },
          450
        );
      }
    }

    plannedSamples.sort((a, b) => a.timestampMs - b.timestampMs);

    // Thin uniformly if above maxFramesCap WITHOUT ever dropping the ending
    let finalSamples = plannedSamples;
    if (plannedSamples.length > defaultMaxFrames) {
      const kept: PlannedSample[] = [];
      const stride = (plannedSamples.length - 1) / Math.max(1, defaultMaxFrames - 1);
      for (let i = 0; i < defaultMaxFrames; i += 1) {
        const idx = Math.min(plannedSamples.length - 1, Math.round(i * stride));
        const cand = plannedSamples[idx];
        if (!kept.includes(cand)) kept.push(cand);
      }
      finalSamples = kept;
    }

    const fontFile = resolveClipFontFile(true);
    const fontOpt = fontFile ? `fontfile='${escapeFfmpegFilterPath(fontFile)}':` : '';
    const fontEnv = resolveFontconfigEnv();

    // Extract labeled thumbnails in batches and build 4x4 contact sheets
    const totalSheets = Math.max(1, Math.ceil(finalSamples.length / cellsPerSheet));
    const extractedFramesByScene = new Map<string, CineStudioV3SceneIndexFrame[]>();
    const sheetMetaList: Array<{
      sheetFile: string;
      sheetPath: string;
      startMs: number;
      endMs: number;
      sizeBytes: number;
    }> = [];

    let globalFrameNum = 0;
    const totalPlannedFrames = Math.max(1, finalSamples.length);
    for (let sheetIdx = 0; sheetIdx < totalSheets; sheetIdx += 1) {
      if (opts.signal?.aborted) throw new Error('Cancelado por el usuario.');
      const slice = finalSamples.slice(sheetIdx * cellsPerSheet, (sheetIdx + 1) * cellsPerSheet);
      if (slice.length === 0) continue;

      const sheetNum = sheetIdx + 1;
      const sheetFile = `contact_sheets/sheet_${String(sheetNum).padStart(3, '0')}.jpg`;
      const sheetAbsPath = path.join(opts.outputDir, sheetFile);
      const sheetFramePaths: string[] = [];

      const pctBase = 20 + Math.round((globalFrameNum / totalPlannedFrames) * 63);
      opts.onProgress?.(
        pctBase,
        `Extrayendo mosaico ${sheetNum}/${totalSheets} (${slice.length} fotogramas)…`
      );

      for (let cellIdx = 0; cellIdx < slice.length; cellIdx += 1) {
        if (opts.signal?.aborted) throw new Error('Cancelado por el usuario.');
        const sample = slice[cellIdx];
        globalFrameNum += 1;
        const framePct = Math.min(84, 20 + Math.round((globalFrameNum / totalPlannedFrames) * 64));
        opts.onProgress?.(
          framePct,
          `Extrayendo mosaico ${sheetNum}/${totalSheets} · fotograma ${cellIdx + 1}/${slice.length} (${globalFrameNum}/${totalPlannedFrames})…`
        );
        const frameId = `frame_${String(globalFrameNum).padStart(4, '0')}`;
        const tsLabel = formatMsToTimestamp(sample.timestampMs);
        const frameOutPath = path.join(tempFramesDir, `${frameId}.jpg`);

        const overlayLabel = escapeDrawtextValue(`${frameId} | ${sample.sceneId} | ${tsLabel}`);
        const baseScalePad = `scale=${thumbWidthPx}:${thumbHeightPx}:force_original_aspect_ratio=decrease,pad=${thumbWidthPx}:${thumbHeightPx}:(ow-iw)/2:(oh-ih)/2:color=black`;
        const vfWithText = `${baseScalePad},drawbox=x=0:y=ih-22:w=iw:h=22:color=black@0.72:t=fill,drawtext=${fontOpt}text='${overlayLabel}':fontcolor=white:fontsize=11:x=6:y=h-17`;

        const seekSec = (sample.timestampMs / 1000).toFixed(3);
        const commonIn = [
          '-y',
          '-threads',
          '1',
          ...(isLocal
            ? []
            : [
                ...headersArgs,
                '-probesize',
                '1000000',
                '-analyzeduration',
                '1000000',
                '-noaccurate_seek',
              ]),
          '-ss',
          seekSec,
          '-i',
          opts.sourceUrl,
          '-vframes',
          '1',
        ];

        let ok = false;
        try {
          await runFfmpegClipRender(
            [...commonIn, '-vf', vfWithText, '-q:v', String(jpegQuality), frameOutPath],
            14_000,
            { signal: opts.signal, extraEnv: fontEnv }
          );
          ok = fs.existsSync(frameOutPath) && fs.statSync(frameOutPath).size > 200;
        } catch {
          ok = false;
        }

        if (!ok) {
          // Fallback without drawtext if font rendering unavailable
          await runFfmpegClipRender(
            [...commonIn, '-vf', baseScalePad, '-q:v', String(jpegQuality), frameOutPath],
            12_000,
            { signal: opts.signal }
          ).catch(() => {});
          ok = fs.existsSync(frameOutPath) && fs.statSync(frameOutPath).size > 200;
        }

        if (ok) {
          sheetFramePaths.push(frameOutPath);
          const list = extractedFramesByScene.get(sample.sceneId) || [];
          list.push({
            frameId,
            timestampMs: sample.timestampMs,
            timestampLabel: tsLabel,
            sheetFile,
            cellIndex: sheetFramePaths.length - 1,
            role: sample.role,
          });
          extractedFramesByScene.set(sample.sceneId, list);
        }
      }

      if (sheetFramePaths.length > 0) {
        // Build contact sheet mosaic (4 columns x needed rows) without distorting thumbnails
        const rowsNeeded = Math.max(1, Math.min(gridRows, Math.ceil(sheetFramePaths.length / gridCols)));
        const colsNeeded = Math.min(gridCols, sheetFramePaths.length);
        const inputArgs: string[] = [];
        for (const fp of sheetFramePaths) {
          inputArgs.push('-i', fp);
        }
        const concatIn = sheetFramePaths.map((_, idx) => `[${idx}:v]`).join('');
        const tileFilter = `${concatIn}concat=n=${sheetFramePaths.length}:v=1:a=0,tile=${colsNeeded}x${rowsNeeded}:margin=4:padding=4:color=0x0b0c13[out]`;

        await runFfmpegClipRender(
          [
            '-y',
            '-threads',
            '1',
            ...inputArgs,
            '-filter_complex',
            tileFilter,
            '-map',
            '[out]',
            '-frames:v',
            '1',
            '-q:v',
            String(jpegQuality),
            sheetAbsPath,
          ],
          15_000,
          { signal: opts.signal }
        );

        // Immediately release individual frame temp JPEGs for this sheet
        await Promise.all(
          sheetFramePaths.map((fp) => fs.promises.rm(fp, { force: true }).catch(() => {}))
        );

        if (fs.existsSync(sheetAbsPath)) {
          const st = await fs.promises.stat(sheetAbsPath);
          sheetMetaList.push({
            sheetFile,
            sheetPath: sheetAbsPath,
            startMs: slice[0].timestampMs,
            endMs: slice[slice.length - 1].timestampMs,
            sizeBytes: st.size,
          });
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

    const totalFrames = scenes.reduce((acc, s) => acc + s.referenceFrames.length, 0);
    const silentScenes = scenes.filter((s) => !s.hasDialogue).length;
    const insufficientReferenceScenes = scenes.filter((s) => s.insufficientReferences).length;

    const notices: string[] = [
      'scene_index.json contiene únicamente cortes visuales detectados mecánicamente y diálogos del .SRT; NO incluye reconocimiento semántico de personajes ni acciones.',
      'Un fotograma en un contact sheet evidencia ese instante exacto, no la totalidad del intervalo.',
    ];
    if (!rawSrtText) {
      notices.push('No se adjuntó archivo .SRT; subtitles.srt está vacío.');
    }
    if (hasOffsetOrDrift) {
      notices.push(
        `Se aplicó alineación SRT documentada (offset=${srtOffsetMs}ms, drift=${srtDriftRatio}) en subtitles_aligned.srt conservando subtitles.srt original.`
      );
    }
    if (
      activeCues.length > 0 &&
      activeCues[activeCues.length - 1].endMs > durationMs + 2500
    ) {
      notices.push(
        `Discrepancia de sincronización: el .SRT termina en ${formatMsToTimestamp(activeCues[activeCues.length - 1].endMs)}, después del final real del vídeo (${formatMsToTimestamp(durationMs)}).`
      );
    }

    const schemaV3Text = loadCanonicalSchemaV3Text();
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
    const movieMetadataText = JSON.stringify(movieMetadataObj, null, 2);

    // Estimate metadata overhead + split contact sheets by chronological range if exceeding budgetMb
    const budgetBytes = Math.round(budgetMb * 1024 * 1024);
    const metaOverheadBytes =
      Buffer.byteLength(promptMarkdown, 'utf8') +
      Buffer.byteLength(rawSrtText, 'utf8') +
      Buffer.byteLength(hasOffsetOrDrift ? alignedSrtText : '', 'utf8') +
      Buffer.byteLength(movieMetadataText, 'utf8') +
      Buffer.byteLength(sceneIndexText, 'utf8') * 2 +
      Buffer.byteLength(schemaV3Text, 'utf8') +
      Buffer.byteLength(exampleV3Text, 'utf8') +
      16_384;

    // Partition sheets chronologically so each volume stays within budget (at least 1 sheet per volume)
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
      profile,
      sampling: {
        baseIntervalSec: adaptiveInterval,
        cutThreshold,
        thumbWidthPx,
        jpegQuality,
        gridCols,
        gridRows,
        rangeStartMs,
        rangeEndMs,
        ...(refineStartMs !== undefined ? { refinedRangeStartMs: refineStartMs } : {}),
        ...(refineEndMs !== undefined ? { refinedRangeEndMs: refineEndMs } : {}),
      },
      budgetMb,
      totalSizeBytes: 0,
      splitVolumes,
      canonicalSceneIndexFile: 'scene_index.json',
      sceneIndexAliasFile: 'scenes.json',
      files: baseFilesList,
      counts: {
        scenes: scenes.length,
        frames: totalFrames,
        sheets: sheetMetaList.length,
        dialogueLines: activeCues.length,
        silentScenes,
        insufficientReferenceScenes,
      },
      notices,
    };

    opts.onProgress?.(85, `Empaquetando ${totalVolumes} archivo(s) ZIP y artefactos individuales…`);

    // Write individual persistent artifacts for separate downloads
    await fs.promises.writeFile(path.join(opts.outputDir, 'PROMPT_MAESTRO.md'), promptMarkdown, 'utf8');
    await fs.promises.writeFile(path.join(opts.outputDir, 'subtitles.srt'), rawSrtText, 'utf8');
    if (hasOffsetOrDrift) {
      await fs.promises.writeFile(
        path.join(opts.outputDir, 'subtitles_aligned.srt'),
        alignedSrtText,
        'utf8'
      );
    }
    await fs.promises.writeFile(
      path.join(opts.outputDir, 'movie_metadata.json'),
      movieMetadataText,
      'utf8'
    );
    await fs.promises.writeFile(
      path.join(opts.outputDir, 'scene_index.json'),
      sceneIndexText,
      'utf8'
    );
    await fs.promises.writeFile(path.join(opts.outputDir, 'scenes.json'), sceneIndexText, 'utf8');
    await fs.promises.writeFile(
      path.join(opts.outputDir, 'JSON_V3_SCHEMA.json'),
      schemaV3Text,
      'utf8'
    );
    await fs.promises.writeFile(path.join(opts.outputDir, 'example_v3.json'), exampleV3Text, 'utf8');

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
      zip.file('JSON_V3_SCHEMA.json', schemaV3Text);
      zip.file('example_v3.json', exampleV3Text);

      const volManifest: CineStudioV3RefPackManifest = {
        ...manifest,
        notices: [
          ...manifest.notices,
          ...(totalVolumes > 1
            ? [
                `Volumen ${vol.volumeNumber} de ${totalVolumes}: cubre ${formatMsToTimestamp(vol.startMs)} a ${formatMsToTimestamp(vol.endMs)}. Incluye índice común completo (scene_index.json y manifest.json).`,
              ]
            : []),
        ],
      };
      zip.file('manifest.json', JSON.stringify(volManifest, null, 2));

      for (const sh of grp) {
        if (fs.existsSync(sh.sheetPath)) {
          const buf = await fs.promises.readFile(sh.sheetPath);
          zip.file(sh.sheetFile, buf);
        }
      }

      const zipBuf = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });
      const volPath = path.join(opts.outputDir, vol.fileName);
      await fs.promises.writeFile(volPath, zipBuf);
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

    // If single volume, update manifest inside zip? Wait: sizeBytes is already reflected on disk manifest.json;
    // keep primaryZipPath pointing to volume 1 cleanly.
    opts.onProgress?.(100, `Paquete de referencia V3 listo (${totalVolumes} ZIP · ${sheetMetaList.length} mosaicos).`);

    return {
      manifest,
      scenes,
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
