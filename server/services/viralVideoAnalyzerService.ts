/**
 * @module server/services/viralVideoAnalyzerService
 * @description Native TypeScript + FFmpeg technical video reverse-engineering engine
 * (inspired by Pranav-Conova/video-reverse-engineer, MIT license, zero Python dependencies).
 * Extracts strictly technical editing patterns (cut frequency, shot lengths, first-3s structure,
 * silence distribution, LUFS/True Peak loudness, black frames) into a reusable CineStudio JSON profile.
 * Never retains third-party video files; temporary uploads are deleted immediately after analysis.
 */

import crypto from 'crypto';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { ROOT_DIR } from '../config/env.ts';
import { FFMPEG_BIN, FFPROBE_BIN } from '../routes/proxies/proxyUtils.ts';
import {
  computeAutoEditorJumpCutRanges,
  deriveEditingProfileFromMetrics,
  estimateBpmAndBeatMarkersFromPcm,
  type AnalyzedReferenceVideoMetrics,
  type CineStudioReferenceProfile,
} from '../../shared/cineStudioViralStudio.ts';

const ANALYZER_TMP_DIR = path.resolve(ROOT_DIR, 'data', 'cinestudio', 'viral_studio', 'tmp_analyze');
const MAX_ANALYZE_DURATION_SEC = 180; // Analyze up to first 3 minutes cleanly on VPS
const FFMPEG_ANALYZE_TIMEOUT_MS = 45_000;
export const MAX_ANALYZER_UPLOAD_BYTES = 80 * 1024 * 1024;

interface FfprobeBasicMeta {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
}

function execFileAsync(
  bin: string,
  args: string[],
  timeoutMs = FFMPEG_ANALYZE_TIMEOUT_MS
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err && !stderr && !stdout) {
          reject(err);
          return;
        }
        resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
      }
    );
  });
}

function execFileBufferAsync(
  bin: string,
  args: string[],
  timeoutMs = FFMPEG_ANALYZE_TIMEOUT_MS
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      { timeout: timeoutMs, maxBuffer: 12 * 1024 * 1024, encoding: 'buffer' },
      (err, stdout) => {
        if (err && (!stdout || stdout.byteLength === 0)) {
          reject(err);
          return;
        }
        resolve(Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout));
      }
    );
  });
}

function parseFrameRate(raw: unknown): number {
  if (typeof raw !== 'string') return 30;
  const parts = raw.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return Number((num / den).toFixed(2));
    }
  }
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Number(n.toFixed(2)) : 30;
}

export async function probeReferenceVideoMetadata(filePath: string): Promise<FfprobeBasicMeta> {
  const { stdout } = await execFileAsync(
    FFPROBE_BIN,
    [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      filePath,
    ],
    12_000
  );
  const parsed = JSON.parse(stdout || '{}') as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
      r_frame_rate?: string;
      duration?: string;
    }>;
  };
  const vStream = (parsed.streams || []).find((s) => s.codec_type === 'video');
  const durationSec = Math.max(
    0.5,
    Number(parsed.format?.duration || vStream?.duration || 0) || 0.5
  );
  const width = Number(vStream?.width || 720) || 720;
  const height = Number(vStream?.height || 1280) || 1280;
  const fps = parseFrameRate(vStream?.avg_frame_rate || vStream?.r_frame_rate || '30/1');
  return { durationSec, width, height, fps };
}

export function parseFfmpegAnalysisLogs(opts: {
  videoLog: string;
  audioLog: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
}): AnalyzedReferenceVideoMetrics {
  const analyzedDur = Math.max(0.5, Math.min(opts.durationSec, MAX_ANALYZE_DURATION_SEC));

  // Parse scene cuts from showinfo pts_time
  const rawCuts: number[] = [];
  for (const m of opts.videoLog.matchAll(/pts_time:([0-9]+(?:\.[0-9]+)?)/g)) {
    const t = Number(m[1]);
    if (Number.isFinite(t) && t > 0.2 && t < analyzedDur - 0.15) {
      if (rawCuts.length === 0 || t - rawCuts[rawCuts.length - 1] >= 0.35) {
        rawCuts.push(Number(t.toFixed(2)));
      }
    }
  }

  // Compute shot durations from cut boundaries
  const boundaries = [0, ...rawCuts, analyzedDur];
  const shotDurations: number[] = [];
  for (let i = 0; i < boundaries.length - 1; i += 1) {
    const dur = boundaries[i + 1] - boundaries[i];
    if (dur >= 0.15) shotDurations.push(dur);
  }
  const avgShot =
    shotDurations.length > 0
      ? shotDurations.reduce((a, b) => a + b, 0) / shotDurations.length
      : analyzedDur;
  const minShot = shotDurations.length > 0 ? Math.min(...shotDurations) : analyzedDur;
  const maxShot = shotDurations.length > 0 ? Math.max(...shotDurations) : analyzedDur;
  const variance =
    shotDurations.length > 1
      ? shotDurations.reduce((acc, d) => acc + (d - avgShot) ** 2, 0) / shotDurations.length
      : 0;
  const stdDev = Math.sqrt(variance);

  const first3SecCutCount = rawCuts.filter((t) => t <= 3.0).length;
  const firstShotDurationSec = rawCuts.length > 0 ? rawCuts[0] : analyzedDur;
  const cutsPerMinute = (rawCuts.length / Math.max(1, analyzedDur)) * 60;

  // Parse blackdetect
  const blackIntervals: Array<{ start: number; dur: number }> = [];
  for (const m of opts.videoLog.matchAll(
    /black_start:([0-9.]+)\s+black_end:([0-9.]+)\s+black_duration:([0-9.]+)/g
  )) {
    blackIntervals.push({ start: Number(m[1]), dur: Number(m[3]) });
  }
  const startsWithBlackFrame = blackIntervals.some((b) => b.start <= 0.35 && b.dur >= 0.12);

  // Parse silencedetect
  const silenceStarts: number[] = [];
  const silenceDurs: number[] = [];
  const silenceIntervals: Array<{ startSec: number; endSec: number }> = [];
  let initialSilenceSec = 0;
  for (const m of opts.audioLog.matchAll(/silence_start:\s*([0-9.]+)/g)) {
    silenceStarts.push(Number(m[1]));
  }
  for (const m of opts.audioLog.matchAll(/silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)/g)) {
    const endT = Number(m[1]);
    const durT = Number(m[2]);
    if (Number.isFinite(durT) && durT > 0) {
      silenceDurs.push(durT);
      const startT = Math.max(0, endT - durT);
      silenceIntervals.push({ startSec: startT, endSec: endT });
      if (startT <= 0.15) {
        initialSilenceSec = Math.max(initialSilenceSec, durT);
      }
    }
  }
  const silenceTrimPlan = computeAutoEditorJumpCutRanges({
    durationSec: analyzedDur,
    silenceIntervals,
    marginSec: 0.15,
    minRemovedSilenceSec: 0.35,
  });
  const totalSilenceSec = silenceDurs.reduce((a, b) => a + b, 0);
  const silenceRatioPct = Number(
    Math.min(100, (totalSilenceSec / Math.max(0.5, analyzedDur)) * 100).toFixed(1)
  );

  // Parse ebur128 integrated loudness, LRA, and True Peak
  const lufsMatch = opts.audioLog.match(/Integrated loudness:[\s\S]*?I:\s*(-?[0-9.]+)\s*LUFS/i);
  const lraMatch = opts.audioLog.match(/Loudness range:[\s\S]*?LRA:\s*([0-9.]+)\s*LU/i);
  const peakMatch = opts.audioLog.match(/True peak:[\s\S]*?Peak:\s*(-?[0-9.]+)\s*dBFS/i);
  const integratedLufs = lufsMatch ? Number(lufsMatch[1]) : null;
  const loudnessRangeLu = lraMatch ? Number(lraMatch[1]) : null;
  const truePeakDb = peakMatch ? Number(peakMatch[1]) : null;

  const estimatedMotionLevel: 'low' | 'medium' | 'high' =
    cutsPerMinute >= 24 ? 'high' : cutsPerMinute >= 12 ? 'medium' : 'low';

  const ratioNum = opts.width / Math.max(1, opts.height);
  const aspectRatio =
    Math.abs(ratioNum - 9 / 16) < 0.08
      ? '9:16'
      : Math.abs(ratioNum - 16 / 9) < 0.08
        ? '16:9'
        : Math.abs(ratioNum - 1) < 0.08
          ? '1:1'
          : `${opts.width}:${opts.height}`;

  return {
    durationSec: Number(opts.durationSec.toFixed(2)),
    width: opts.width,
    height: opts.height,
    fps: opts.fps,
    aspectRatio,
    cutCount: rawCuts.length,
    cutsPerMinute: Number(cutsPerMinute.toFixed(1)),
    avgShotDurationSec: Number(avgShot.toFixed(2)),
    minShotDurationSec: Number(minShot.toFixed(2)),
    maxShotDurationSec: Number(maxShot.toFixed(2)),
    shotDurationStdDevSec: Number(stdDev.toFixed(2)),
    first3SecCutCount,
    firstShotDurationSec: Number(firstShotDurationSec.toFixed(2)),
    silenceCount: Math.max(silenceStarts.length, silenceDurs.length),
    totalSilenceSec: Number(totalSilenceSec.toFixed(2)),
    silenceRatioPct,
    initialSilenceSec: Number(initialSilenceSec.toFixed(2)),
    blackFrameCount: blackIntervals.length,
    startsWithBlackFrame,
    integratedLufs: integratedLufs !== null && Number.isFinite(integratedLufs) ? integratedLufs : null,
    truePeakDb: truePeakDb !== null && Number.isFinite(truePeakDb) ? truePeakDb : null,
    loudnessRangeLu: loudnessRangeLu !== null && Number.isFinite(loudnessRangeLu) ? loudnessRangeLu : null,
    estimatedMotionLevel,
    cutTimestampsSec: rawCuts.slice(0, 120),
    silenceTrimPlan,
  };
}

export async function analyzeVideoFileToProfile(opts: {
  filePath: string;
  profileName: string;
  sourceKind: 'uploaded_reference' | 'project_output';
  sourceFileName?: string;
}): Promise<CineStudioReferenceProfile> {
  const meta = await probeReferenceVideoMetadata(opts.filePath);
  const analysisCapSec = String(Math.min(MAX_ANALYZE_DURATION_SEC, Math.ceil(meta.durationSec)));

  // Run lightweight video cut/blackframe pass and audio silence/ebur128 pass in parallel
  const [videoPass, audioPass] = await Promise.all([
    execFileAsync(FFMPEG_BIN, [
      '-hide_banner',
      '-t',
      analysisCapSec,
      '-i',
      opts.filePath,
      '-vf',
      'scale=320:-2:flags=fast_bilinear,blackdetect=d=0.12:pix_th=0.10,select=gt(scene\\,0.28),showinfo',
      '-an',
      '-f',
      'null',
      '-',
    ]),
    execFileAsync(FFMPEG_BIN, [
      '-hide_banner',
      '-t',
      analysisCapSec,
      '-i',
      opts.filePath,
      '-vn',
      '-af',
      'silencedetect=n=-35dB:d=0.35,ebur128=peak=true',
      '-f',
      'null',
      '-',
    ]),
  ]);

  const metrics = parseFfmpegAnalysisLogs({
    videoLog: videoPass.stderr,
    audioLog: audioPass.stderr,
    durationSec: meta.durationSec,
    width: meta.width,
    height: meta.height,
    fps: meta.fps,
  });

  // Optional lightweight Librosa-style onset/BPM estimation via FFmpeg mono PCM (11025 Hz)
  try {
    const buf = await execFileBufferAsync(FFMPEG_BIN, [
      '-hide_banner',
      '-loglevel',
      'error',
      '-t',
      analysisCapSec,
      '-i',
      opts.filePath,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '11025',
      '-f',
      'f32le',
      'pipe:1',
    ]);
    if (buf.byteLength >= 4096) {
      const sampleCount = Math.floor(buf.byteLength / 4);
      const alignedBytes =
        buf.byteOffset % 4 === 0
          ? buf
          : Buffer.from(buf);
      const samples = new Float32Array(
        alignedBytes.buffer,
        alignedBytes.byteOffset,
        sampleCount
      );
      const beatInfo = estimateBpmAndBeatMarkersFromPcm({
        samples,
        sampleRate: 11025,
      });
      metrics.estimatedBpm = beatInfo.estimatedBpm;
      metrics.beatTimestampsSec = beatInfo.beatTimestampsSec;
    }
  } catch {
    // Silent or audio-less reference clips simply omit BPM data.
  }

  const derived = deriveEditingProfileFromMetrics(metrics);

  return {
    id: `ref_${crypto.randomBytes(6).toString('hex')}`,
    name: opts.profileName.trim().slice(0, 80) || 'Perfil analizado',
    createdAt: new Date().toISOString(),
    sourceKind: opts.sourceKind,
    sourceFileName: opts.sourceFileName,
    metrics,
    recommendedProfileId: derived.recommendedProfileId,
    recommendedSettings: derived.recommendedSettings,
    notes: derived.notes,
  };
}

export async function analyzeUploadedBufferToProfile(opts: {
  buffer: Buffer;
  originalFileName: string;
  profileName?: string;
}): Promise<CineStudioReferenceProfile> {
  fs.mkdirSync(ANALYZER_TMP_DIR, { recursive: true });
  const ext = path.extname(opts.originalFileName || '.mp4').toLowerCase();
  const safeExt = ext === '.mp4' || ext === '.mov' || ext === '.webm' || ext === '.mkv' ? ext : '.mp4';
  const tmpFile = path.resolve(
    ANALYZER_TMP_DIR,
    `ref_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`
  );
  if (!tmpFile.startsWith(ANALYZER_TMP_DIR + path.sep)) {
    throw new Error('Invalid temporary analyzer path');
  }
  await fs.promises.writeFile(tmpFile, opts.buffer);
  try {
    return await analyzeVideoFileToProfile({
      filePath: tmpFile,
      profileName:
        opts.profileName?.trim() ||
        opts.originalFileName.replace(/\.[^.]+$/, '').slice(0, 60) ||
        'Referencia analizada',
      sourceKind: 'uploaded_reference',
      sourceFileName: opts.originalFileName.slice(0, 120),
    });
  } finally {
    await fs.promises.unlink(tmpFile).catch(() => {});
  }
}
