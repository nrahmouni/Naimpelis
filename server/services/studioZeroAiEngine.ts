import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { FFMPEG_BIN, ensureRuntimeFfmpegBinaries } from '../routes/proxies/proxyUtils.ts';
import {
  buildDrawtextFilter,
  detectAudioPeakEnvelope,
  probeClipDurationSec,
  runFfmpegClipRender,
  runWithClipRenderQueue,
  sanitizeClipText,
} from './clipFfmpegRenderer.ts';

export type ExtendedStudioColorGrade =
  | 'natural'
  | 'cinema'
  | 'vivid_sport'
  | 'noir'
  | 'teal_orange'
  | 'vhs_retro'
  | 'warm_sunset'
  | 'cold_thriller';

export type ExtendedStudioTransition =
  | 'cut'
  | 'fade'
  | 'fadeblack'
  | 'fadewhite'
  | 'wipeleft'
  | 'wiperight'
  | 'slideup'
  | 'smoothleft'
  | 'circleopen';

export type StudioAudioCleanPreset = 'none' | 'voice_clarity' | 'stadium_epic' | 'denoise';

export interface StudioScorebugOverlay {
  enabled?: boolean;
  homeTeam: string;
  awayTeam: string;
  score: string;
  minute?: string;
}

export interface ZeroAiHighlightCandidate {
  id: string;
  label: string;
  inSec: number;
  outSec: number;
  durationSec: number;
  score: number;
  reason: 'audio_peak' | 'scene_burst' | 'combined_action';
  suggestedGrade: ExtendedStudioColorGrade;
}

const VALID_XFADE_MAP: Record<Exclude<ExtendedStudioTransition, 'cut'>, string> = {
  fade: 'fade',
  fadeblack: 'fadeblack',
  fadewhite: 'fadewhite',
  wipeleft: 'wipeleft',
  wiperight: 'wiperight',
  slideup: 'slideup',
  smoothleft: 'smoothleft',
  circleopen: 'circleopen',
};

export function resolveXfadeName(transition: string | undefined): string | null {
  if (!transition || transition === 'cut') return null;
  return VALID_XFADE_MAP[transition as Exclude<ExtendedStudioTransition, 'cut'>] || 'fade';
}

export function resolveExtendedColorGradeFilter(grade: string | undefined): string {
  switch (grade) {
    case 'cinema':
      return ',eq=contrast=1.12:saturation=1.16:brightness=-0.02,curves=preset=medium_contrast';
    case 'vivid_sport':
      return ',eq=contrast=1.08:saturation=1.28:brightness=0.02,unsharp=3:3:0.45:3:3:0.0';
    case 'noir':
      return ',hue=s=0,eq=contrast=1.24:brightness=-0.03,vignette=PI/5';
    case 'teal_orange':
      return ',colorbalance=rs=0.08:gs=-0.02:bs=-0.10:rh=0.10:gh=0.02:bh=-0.08,eq=contrast=1.12:saturation=1.20';
    case 'vhs_retro':
      return ',eq=contrast=1.06:saturation=0.82:gamma=1.08,colorbalance=rs=0.06:bs=0.05,vignette=PI/4';
    case 'warm_sunset':
      return ',colorbalance=rs=0.12:gs=0.04:bs=-0.08:rh=0.12:bh=-0.06,eq=contrast=1.08:saturation=1.18';
    case 'cold_thriller':
      return ',colorbalance=rs=-0.08:gs=0.02:bs=0.12:rh=-0.06:bh=0.10,eq=contrast=1.16:saturation=0.92';
    default:
      return '';
  }
}

export function resolveAudioCleanFilter(preset: string | undefined): string {
  switch (preset) {
    case 'voice_clarity':
      return ',highpass=f=85,lowpass=f=12000,acompressor=threshold=-18dB:ratio=3:attack=15:release=180';
    case 'stadium_epic':
      return ',equalizer=f=85:width_type=h:width=65:g=3.5,equalizer=f=3200:width_type=h:width=800:g=2.0,acompressor=threshold=-16dB:ratio=2.5';
    case 'denoise':
      return ',highpass=f=90,afftdn=nf=-25';
    default:
      return '';
  }
}

export function buildBlurFillFilterChain(outW: number, outH: number): string {
  return (
    `split=2[bg_src][fg_src];` +
    `[bg_src]scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH},boxblur=22:2,eq=brightness=-0.18[bg_blur];` +
    `[fg_src]scale=${outW}:${outH}:flags=fast_bilinear:force_original_aspect_ratio=decrease[fg_fit];` +
    `[bg_blur][fg_fit]overlay=(W-w)/2:(H-h)/2,fps=30,settb=1/30,format=yuv420p,setsar=1,setpts=PTS-STARTPTS`
  );
}

export function buildScorebugDrawtextChain(
  scorebug: StudioScorebugOverlay | undefined,
  outH: number
): string {
  if (!scorebug?.enabled) return '';
  const home = sanitizeClipText(scorebug.homeTeam || '', 16).toUpperCase();
  const away = sanitizeClipText(scorebug.awayTeam || '', 16).toUpperCase();
  const score = sanitizeClipText(scorebug.score || '0-0', 10);
  const minute = sanitizeClipText(scorebug.minute || '', 8);
  if (!home && !away) return '';
  const line = `${home || 'LOC'}  ${score}  ${away || 'VIS'}${minute ? `  ·  ${minute}` : ''}`;
  return `,${buildDrawtextFilter({
    text: line,
    x: 24,
    y: 22,
    fontsize: outH >= 1080 ? 24 : outH >= 720 ? 18 : 14,
    fontcolor: 'white@0.98',
    bold: true,
    box: true,
    boxcolor: '0x0B0E18@0.86',
    boxborderw: 10,
  })}`;
}

/**
 * Zero-AI Scene Change Timestamp Detector using FFmpeg `select='gt(scene,threshold)'` + `showinfo`.
 */
export async function detectFfmpegSceneChanges(
  filePath: string,
  threshold = 0.32,
  maxDurationSec = 900
): Promise<number[]> {
  if (!FFMPEG_BIN.includes('/')) await ensureRuntimeFfmpegBinaries();
  return new Promise((resolve) => {
    const args = [
      '-hide_banner',
      '-nostats',
      '-t',
      String(Math.min(900, Math.max(10, Math.round(maxDurationSec)))),
      '-i',
      filePath,
      '-vf',
      `fps=2,scale=320:-2,select='gt(scene,${threshold.toFixed(2)})',showinfo`,
      '-an',
      '-f',
      'null',
      '-',
    ];
    execFile(
      FFMPEG_BIN,
      args,
      { timeout: 35_000, maxBuffer: 4 * 1024 * 1024 },
      (_err, _stdout, stderr) => {
        const times: number[] = [];
        const re = /pts_time:([0-9]+(?:\.[0-9]+)?)/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(String(stderr || ''))) !== null) {
          const t = Number(m[1]);
          if (Number.isFinite(t) && t > 0.5) {
            times.push(Number(t.toFixed(2)));
          }
        }
        resolve(times);
      }
    );
  });
}

/**
 * 100% Zero-AI Highlight Detector:
 * Combines FFmpeg audio RMS peak bursts + scene-cut density to find the highest-energy
 * goals, action sequences, or dramatic peaks in any match recording or movie clip.
 */
export async function detectZeroAiHighlightsForFile(opts: {
  filePath: string;
  mode: 'football' | 'movie' | 'viral';
  maxHighlights?: number;
  clipDurationSec?: number;
}): Promise<{
  durationSec: number;
  sceneCutsCount: number;
  highlights: ZeroAiHighlightCandidate[];
}> {
  const durationSec = Math.max(4, (await probeClipDurationSec(opts.filePath)) || 30);
  const clipSpan = Math.max(
    6,
    Math.min(35, Math.round(opts.clipDurationSec || (opts.mode === 'football' ? 18 : opts.mode === 'viral' ? 12 : 16)))
  );
  const maxHighlights = Math.max(1, Math.min(8, Math.round(opts.maxHighlights || 5)));

  const [audioResult, sceneCuts] = await Promise.all([
    detectAudioPeakEnvelope(opts.filePath, 'mp4').catch(() => ({
      peakSec: null as number | null,
      peaks: [] as number[],
      durationSec: 0,
    })),
    detectFfmpegSceneChanges(opts.filePath, opts.mode === 'movie' ? 0.34 : 0.28, Math.min(durationSec, 720)).catch(
      () => [] as number[]
    ),
  ]);
  const audioPeaks: number[] = Array.isArray(audioResult.peaks) ? audioResult.peaks : [];

  // Score sliding windows every 2 seconds across the asset
  const stepSec = Math.max(2, Math.floor(durationSec / 90));
  const halfSpan = clipSpan / 2;
  const scored: Array<{
    centerSec: number;
    score: number;
    audioScore: number;
    sceneScore: number;
  }> = [];

  for (let t = Math.min(halfSpan, durationSec * 0.12); t <= Math.max(halfSpan, durationSec - 2); t += stepSec) {
    const startT = Math.max(0, t - halfSpan);
    const endT = Math.min(durationSec, t + halfSpan);
    const span = Math.max(1, endT - startT);

    // Audio energy in window
    let audioEnergy = 0.25;
    if (audioPeaks.length > 0) {
      const i0 = Math.max(0, Math.floor((startT / durationSec) * audioPeaks.length));
      const i1 = Math.min(audioPeaks.length - 1, Math.ceil((endT / durationSec) * audioPeaks.length));
      let peakMax = 0;
      let sum = 0;
      let cnt = 0;
      for (let i = i0; i <= i1; i += 1) {
        const v = audioPeaks[i] || 0;
        if (v > peakMax) peakMax = v;
        sum += v;
        cnt += 1;
      }
      const avg = cnt > 0 ? sum / cnt : 0;
      audioEnergy = peakMax * 0.65 + avg * 0.35;
    }

    // Scene cut density in window (fast cuts = action / replays / drama)
    const cutsInWindow = sceneCuts.filter((c) => c >= startT && c <= endT).length;
    const sceneScore = Math.min(1, cutsInWindow / Math.max(2, span * 0.35));

    const combined =
      opts.mode === 'football'
        ? audioEnergy * 0.72 + sceneScore * 0.28
        : opts.mode === 'movie'
          ? audioEnergy * 0.45 + sceneScore * 0.55
          : audioEnergy * 0.55 + sceneScore * 0.45;

    scored.push({
      centerSec: t,
      score: Number(combined.toFixed(3)),
      audioScore: audioEnergy,
      sceneScore,
    });
  }

  scored.sort((a, b) => b.score - a.score);

  const selected: ZeroAiHighlightCandidate[] = [];
  const minGapSec = Math.max(clipSpan * 0.85, 8);

  for (const cand of scored) {
    if (selected.length >= maxHighlights) break;
    if (selected.some((s) => Math.abs((s.inSec + s.outSec) / 2 - cand.centerSec) < minGapSec)) {
      continue;
    }
    // Snap start slightly before peak for football (catch build-up before crowd roar)
    const leadBias = opts.mode === 'football' ? clipSpan * 0.62 : clipSpan * 0.48;
    const inSec = Number(Math.max(0, Math.min(durationSec - 3, cand.centerSec - leadBias)).toFixed(1));
    const outSec = Number(Math.min(durationSec, inSec + clipSpan).toFixed(1));
    const reason: ZeroAiHighlightCandidate['reason'] =
      cand.audioScore >= 0.62 && cand.sceneScore >= 0.45
        ? 'combined_action'
        : cand.audioScore >= cand.sceneScore
          ? 'audio_peak'
          : 'scene_burst';

    const labelPrefix =
      opts.mode === 'football'
        ? reason === 'audio_peak'
          ? 'Jugada / Rugido Grada'
          : 'Momento Clave Partido'
        : opts.mode === 'movie'
          ? reason === 'scene_burst'
            ? 'Escena de Acción'
            : 'Clímax Escena'
          : 'Momento Viral';

    selected.push({
      id: `hl_${crypto.randomBytes(3).toString('hex')}`,
      label: `${labelPrefix} #${selected.length + 1}`,
      inSec,
      outSec,
      durationSec: Number((outSec - inSec).toFixed(1)),
      score: Math.round(Math.min(99, Math.max(35, cand.score * 100))),
      reason,
      suggestedGrade: opts.mode === 'football' ? 'vivid_sport' : opts.mode === 'movie' ? 'cinema' : 'teal_orange',
    });
  }

  // Chronological order for natural storytelling
  selected.sort((a, b) => a.inSec - b.inSec);
  return {
    durationSec: Number(durationSec.toFixed(1)),
    sceneCutsCount: sceneCuts.length,
    highlights: selected,
  };
}

/**
 * 2-Pass Optimized Animated GIF Exporter (palettegen + paletteuse) — 0% AI.
 */
export async function renderOptimizedGifFromFile(opts: {
  sourcePath: string;
  inSec: number;
  outSec: number;
  outputPath: string;
  width?: number;
  fps?: number;
}): Promise<void> {
  const width = Math.max(240, Math.min(640, Math.round(opts.width || 480)));
  const fps = Math.max(8, Math.min(18, Math.round(opts.fps || 12)));
  const dur = Math.max(1, Math.min(15, Number((opts.outSec - opts.inSec).toFixed(2))));
  const palettePath = path.join(os.tmpdir(), `riffan-gif-pal-${crypto.randomUUID()}.png`);

  try {
    await runWithClipRenderQueue(async () => {
      await runFfmpegClipRender(
        [
          '-y',
          '-ss',
          Math.max(0, opts.inSec).toFixed(2),
          '-t',
          dur.toFixed(2),
          '-i',
          opts.sourcePath,
          '-vf',
          `fps=${fps},scale=${width}:-1:flags=lanczos,palettegen=stats_mode=diff`,
          palettePath,
        ],
        45_000
      );
      await runFfmpegClipRender(
        [
          '-y',
          '-ss',
          Math.max(0, opts.inSec).toFixed(2),
          '-t',
          dur.toFixed(2),
          '-i',
          opts.sourcePath,
          '-i',
          palettePath,
          '-lavfi',
          `fps=${fps},scale=${width}:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=3`,
          opts.outputPath,
        ],
        60_000
      );
    });
  } finally {
    await fs.promises.rm(palettePath, { force: true }).catch(() => {});
  }
}

/**
 * Fast Lossless Smart-Copy Trim/Concat when no video/audio re-encoding filters are required.
 */
export async function renderSmartCopyLossless(opts: {
  segments: Array<{ path: string; inSec: number; outSec: number }>;
  outputPath: string;
}): Promise<void> {
  const jobDir = path.join(os.tmpdir(), `riffan-smartcopy-${crypto.randomUUID()}`);
  try {
    await fs.promises.mkdir(jobDir, { recursive: true });
    if (opts.segments.length === 1) {
      const seg = opts.segments[0];
      const dur = Math.max(0.8, seg.outSec - seg.inSec);
      await runWithClipRenderQueue(() =>
        runFfmpegClipRender(
          [
            '-y',
            '-ss',
            Math.max(0, seg.inSec).toFixed(2),
            '-t',
            dur.toFixed(2),
            '-i',
            seg.path,
            '-c',
            'copy',
            '-avoid_negative_ts',
            'make_zero',
            '-movflags',
            '+faststart',
            opts.outputPath,
          ],
          45_000
        )
      );
      return;
    }

    const partPaths: string[] = [];
    for (let i = 0; i < opts.segments.length; i += 1) {
      const seg = opts.segments[i];
      const partPath = path.join(jobDir, `part_${i}.mp4`);
      const dur = Math.max(0.8, seg.outSec - seg.inSec);
      await runWithClipRenderQueue(() =>
        runFfmpegClipRender(
          [
            '-y',
            '-ss',
            Math.max(0, seg.inSec).toFixed(2),
            '-t',
            dur.toFixed(2),
            '-i',
            seg.path,
            '-c',
            'copy',
            '-avoid_negative_ts',
            'make_zero',
            partPath,
          ],
          45_000
        )
      );
      partPaths.push(partPath);
    }

    const listFile = path.join(jobDir, 'concat.txt');
    await fs.promises.writeFile(
      listFile,
      partPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
      'utf8'
    );
    await runWithClipRenderQueue(() =>
      runFfmpegClipRender(
        [
          '-y',
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          listFile,
          '-c',
          'copy',
          '-movflags',
          '+faststart',
          opts.outputPath,
        ],
        60_000
      )
    );
  } finally {
    await fs.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Splits a rendered MP4 master into clean TikTok / Reels / Shorts segments (e.g., 60s parts).
 */
export async function splitMp4IntoShortParts(opts: {
  sourcePath: string;
  partSec: number;
  outDir: string;
  baseName: string;
}): Promise<string[]> {
  const totalDur = (await probeClipDurationSec(opts.sourcePath)) || 0;
  const partSec = Math.max(15, Math.min(180, Math.round(opts.partSec)));
  if (totalDur <= partSec + 3) return [];

  const created: string[] = [];
  let start = 0;
  let partIdx = 1;
  while (start < totalDur - 2 && partIdx <= 8) {
    const outFile = path.join(opts.outDir, `${opts.baseName}_parte${partIdx}.mp4`);
    await runWithClipRenderQueue(() =>
      runFfmpegClipRender(
        [
          '-y',
          '-ss',
          start.toFixed(2),
          '-t',
          partSec.toFixed(2),
          '-i',
          opts.sourcePath,
          '-c',
          'copy',
          '-avoid_negative_ts',
          'make_zero',
          '-movflags',
          '+faststart',
          outFile,
        ],
        45_000
      )
    );
    if (fs.existsSync(outFile) && fs.statSync(outFile).size > 2048) {
      created.push(outFile);
    }
    start += partSec;
    partIdx += 1;
  }
  return created;
}
