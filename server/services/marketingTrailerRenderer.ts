import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ROOT_DIR } from '../config/env.ts';
import { FFMPEG_BIN } from '../routes/proxies/proxyUtils.ts';
import {
  buildDrawtextFilter,
  resolveFontconfigEnv,
  runWithClipRenderQueue,
  sanitizeClipText,
} from './clipFfmpegRenderer.ts';
import { logger } from '../utils/logger.ts';
import {
  buildMarketingTrailerPlan,
  resolveTrailerDimensions,
  type MarketingShotRecipe,
  type MarketingTrailerPlan,
  type TrailerAspectRatio,
  type TrailerTemplateId,
} from '../../shared/marketingShotcraftEngine.ts';
import { compileFfmpegXfadeChain } from '../../shared/motionGraphicsEngine.ts';

export interface RenderedMarketingTrailerJob {
  jobId: string;
  templateId: TrailerTemplateId;
  title: string;
  aspectRatio: TrailerAspectRatio;
  width: number;
  height: number;
  durationSec: number;
  bpm: number;
  shotsCount: number;
  usedRealCapturesCount: number;
  sizeBytes: number;
  videoUrl: string;
  fileName: string;
  createdAt: number;
}

const MARKETING_OUT_DIR = path.resolve(ROOT_DIR, 'data', 'marketing-trailers');
const MAX_CAPTURE_BYTES = 2.5 * 1024 * 1024;
const MAX_RETAINED_JOBS = 16;

const renderedJobs = new Map<string, RenderedMarketingTrailerJob>();

function ensureOutputDir(): void {
  fs.mkdirSync(MARKETING_OUT_DIR, { recursive: true });
}

export function isValidMarketingJobId(id: string): boolean {
  return /^mkt_[a-f0-9]{16}$/.test(id);
}

export function resolveSafeMarketingVideoPath(jobId: string): string | null {
  if (!isValidMarketingJobId(jobId)) return null;
  const resolved = path.resolve(MARKETING_OUT_DIR, `${jobId}.mp4`);
  if (!resolved.startsWith(MARKETING_OUT_DIR + path.sep)) return null;
  return fs.existsSync(resolved) ? resolved : null;
}

export function listMarketingTrailerJobs(): RenderedMarketingTrailerJob[] {
  return Array.from(renderedJobs.values()).sort((a, b) => b.createdAt - a.createdAt);
}

function decodeValidatedImageDataUrl(
  rawDataUrl: string | undefined
): { ext: 'png' | 'jpg' | 'webp'; buf: Buffer } | null {
  if (!rawDataUrl || typeof rawDataUrl !== 'string') return null;
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(
    rawDataUrl.trim()
  );
  if (!match) return null;
  const declared = match[1].toLowerCase();
  const base64Body = match[2];
  if (base64Body.length > Math.ceil((MAX_CAPTURE_BYTES * 4) / 3) + 16) return null;

  const buf = Buffer.from(base64Body, 'base64');
  if (buf.length < 32 || buf.length > MAX_CAPTURE_BYTES) return null;

  // Verify real image magic bytes (prevents non-image payload smuggling)
  const isPng =
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp =
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP';

  if (declared === 'png' && isPng) return { ext: 'png', buf };
  if ((declared === 'jpeg' || declared === 'jpg') && isJpg) return { ext: 'jpg', buf };
  if (declared === 'webp' && isWebp) return { ext: 'webp', buf };
  return null;
}

function sanitizeHexColorForFfmpeg(hex: string): string {
  const clean = String(hex || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return `0x${clean.slice(1)}`;
  return '0x9146FF';
}

function runFfmpegArgs(args: string[], timeoutMs = 45_000): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      FFMPEG_BIN,
      args,
      {
        timeout: timeoutMs,
        maxBuffer: 8 * 1024 * 1024,
        env: { ...process.env, ...resolveFontconfigEnv() },
      },
      (err, _stdout, stderr) => {
        if (err) {
          reject(new Error(`FFmpeg trailer render failed: ${String(stderr || err.message).slice(-320)}`));
          return;
        }
        resolve();
      }
    );
  });
}

function buildShotFilterChain(
  inputIdx: number,
  shot: MarketingShotRecipe,
  width: number,
  height: number,
  fps: number,
  hasCapture: boolean
): string {
  const totalFrames = Math.max(fps, Math.round(shot.durationSec * fps));
  const accent = sanitizeHexColorForFfmpeg(shot.accentHex);
  const kickerText = sanitizeClipText(shot.kicker || 'RIFFANTV').slice(0, 42);
  const headlineText = sanitizeClipText(shot.headline || 'RIFFANTV APEX').slice(0, 62);
  const subText = sanitizeClipText(shot.subheadline || '').slice(0, 74);

  const filters: string[] = [];

  if (hasCapture) {
    // Scale + crop real RiffanTV UI screenshot with smooth Ken Burns zoompan
    const progress = `min(1,on/${Math.max(1,totalFrames-1)})`;
    const zoomExpr = shot.cameraMotion === 'steady_punch'
      ? '1+0.055*min(1,on/10)'
      : shot.cameraMotion === 'slide_reveal' || shot.cameraMotion === 'ken_burns_pan'
        ? '1.12'
        : `1+0.12*(${progress})`;
    const xExpr = shot.cameraMotion === 'slide_reveal'
      ? `(iw-iw/zoom)*(${progress})`
      : shot.cameraMotion === 'ken_burns_pan'
        ? `(iw-iw/zoom)*(0.5-0.5*cos(PI*(${progress})))`
        : 'iw/2-iw/zoom/2';
    filters.push(
      `scale=${width}:${height}:force_original_aspect_ratio=increase`,
      `crop=${width}:${height}`,
      `zoompan=z='${zoomExpr}':x='${xExpr}':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${width}x${height}:fps=${fps}`
    );
  } else {
    // Clean OLED broadcast slate when no UI capture is attached
    filters.push(`format=yuv420p`);
  }

  // Dark bottom editorial gradient band + accent rule bar for crisp typography readability
  const bandH = Math.round(height * 0.3);
  const bandY = height - bandH;
  const barW = Math.max(6, Math.round(width * 0.008));
  const padX = Math.round(width * 0.055);
  filters.push(
    `drawbox=x=0:y=${bandY}:w=${width}:h=${bandH}:color=0x05060B@0.82:t=fill`,
    `drawbox=x=${padX}:y=${bandY + Math.round(bandH * 0.18)}:w=${barW}:h=${Math.round(bandH * 0.62)}:color=${accent}@0.96:t=fill`
  );

  const textX = padX + barW + Math.round(width * 0.022);
  const availableWidth=width-textX-padX;
  // Conservative glyph-width estimate prevents long editorial text from leaving the frame.
  const fit=(text:string,desired:number)=>Math.max(10,Math.min(desired,Math.floor(availableWidth/Math.max(1,Array.from(text).length)*1.05)));
  const kickerSize=fit(kickerText,Math.round(height*0.026));
  const headlineSize=fit(headlineText,Math.round(height*0.045));
  const subSize=fit(subText,Math.round(height*0.024));

  const kickerFilter = buildDrawtextFilter({
    text: kickerText,
    fontsize: kickerSize,
    fontcolor: accent,
    x: textX,
    y: bandY + Math.round(bandH * 0.16),
    bold: true,
  });
  const headlineFilter = buildDrawtextFilter({
    text: headlineText,
    fontsize: headlineSize,
    fontcolor: '0xF8FAFC',
    x: textX,
    y: bandY + Math.round(bandH * 0.38),
    bold: true,
  });
  if (kickerFilter) filters.push(kickerFilter);
  if (headlineFilter) filters.push(headlineFilter);

  if (subText) {
    const subFilter = buildDrawtextFilter({
      text: subText,
      fontsize: subSize,
      fontcolor: '0xCBD5E1',
      x: textX,
      y: bandY + Math.round(bandH * 0.68),
      bold: false,
    });
    if (subFilter) filters.push(subFilter);
  }

  filters.push(`fps=${fps}`, 'setsar=1', `trim=end_frame=${totalFrames}`, 'setpts=PTS-STARTPTS', 'format=yuv420p');
  return `[${inputIdx}:v]${filters.join(',')}[v${inputIdx}]`;
}

function buildBeatSyncedAudioExpr(
  style: MarketingTrailerPlan['audioBedStyle'],
  bpm: number
): string {
  const beatHz = Math.max(1, bpm / 60);
  if (style === 'sports_percussion') {
    return `0.18*sin(2*PI*55*t)*exp(-6*mod(t,${(1 / beatHz).toFixed(3)}))+0.09*sin(2*PI*220*t)*exp(-10*mod(t,${(0.5 / beatHz).toFixed(3)}))`;
  }
  if (style === 'arcade_synth') {
    return `0.14*sin(2*PI*110*t)*exp(-5*mod(t,${(1 / beatHz).toFixed(3)}))+0.08*sin(2*PI*330*t*(1+0.25*floor(mod(t*${beatHz.toFixed(2)},4))))`;
  }
  // cinematic_pulse
  return `0.16*sin(2*PI*65.41*t)*exp(-4.5*mod(t,${(1 / beatHz).toFixed(3)}))+0.07*sin(2*PI*130.81*t)+0.05*sin(2*PI*196.00*t)`;
}

function pruneOldTrailerFiles(): void {
  const all = listMarketingTrailerJobs();
  if (all.length <= MAX_RETAINED_JOBS) return;
  const toDrop = all.slice(MAX_RETAINED_JOBS);
  for (const job of toDrop) {
    renderedJobs.delete(job.jobId);
    const filePath = resolveSafeMarketingVideoPath(job.jobId);
    if (filePath) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // ignore cleanup errors
      }
    }
  }
}

export async function renderMarketingTrailerMp4(input: {
  templateId: TrailerTemplateId;
  title?: string;
  aspectRatio?: TrailerAspectRatio;
  bpm?: number;
  audioBedStyle?: MarketingTrailerPlan['audioBedStyle'];
  shots?: MarketingShotRecipe[];
}): Promise<RenderedMarketingTrailerJob> {
  const plan = buildMarketingTrailerPlan(input.templateId, {
    title: input.title,
    aspectRatio: input.aspectRatio,
    bpm: input.bpm,
    audioBedStyle: input.audioBedStyle,
    shots: input.shots,
  });

  const { width, height } = resolveTrailerDimensions(plan.aspectRatio);
  const jobId = `mkt_${crypto.randomBytes(8).toString('hex')}`;
  ensureOutputDir();
  const outputPath = path.resolve(MARKETING_OUT_DIR, `${jobId}.mp4`);
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'riffan-mkt-'));

  return runWithClipRenderQueue(async () => {
    try {
      const ffmpegInputArgs: string[] = [];
      const filterSegments: string[] = [];
      let usedRealCapturesCount = 0;

      plan.shots.forEach((shot, idx) => {
        const decoded = decodeValidatedImageDataUrl(shot.captureDataUrl);
        if (decoded) {
          usedRealCapturesCount += 1;
          const imgPath = path.join(tempDir, `shot_${idx}.${decoded.ext}`);
          fs.writeFileSync(imgPath, decoded.buf);
          ffmpegInputArgs.push('-i', imgPath);
          filterSegments.push(buildShotFilterChain(idx, shot, width, height, plan.fps, true));
        } else {
          ffmpegInputArgs.push(
            '-f',
            'lavfi',
            '-i',
            `color=c=0x070911:s=${width}x${height}:r=${plan.fps}:d=${shot.durationSec.toFixed(2)}`
          );
          filterSegments.push(buildShotFilterChain(idx, shot, width, height, plan.fps, false));
        }
      });

      const xfadeGraph = compileFfmpegXfadeChain(
        plan.shots.map((s) => ({
          id: s.id,
          durationSec: s.durationSec,
          transitionOut: s.transitionOut,
          transitionDurationSec: 0.4,
        }))
      );

      const audioIdx = plan.shots.length;
      const totalDur = Math.max(2, xfadeGraph.totalDurationSec);
      const isSilent = plan.audioBedStyle === 'silent';

      if (isSilent) {
        ffmpegInputArgs.push('-f', 'lavfi', '-i', `anullsrc=r=44100:cl=stereo:d=${totalDur.toFixed(2)}`);
      } else {
        const expr = buildBeatSyncedAudioExpr(plan.audioBedStyle, plan.bpm);
        ffmpegInputArgs.push(
          '-f',
          'lavfi',
          '-i',
          `aevalsrc='${expr}':s=44100:d=${totalDur.toFixed(2)}`
        );
      }

      const fullFilterComplex = [...filterSegments, ...xfadeGraph.filters].join(';');
      const args = [
        '-y',
        '-v',
        'error',
        ...ffmpegInputArgs,
        '-filter_complex',
        fullFilterComplex,
        '-map',
        `[${xfadeGraph.finalLabel}]`,
        '-map',
        `${audioIdx}:a`,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '21',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart',
        '-t',
        totalDur.toFixed(2),
        outputPath,
      ];

      await runFfmpegArgs(args, 55_000);
      const stat = fs.statSync(outputPath);
      const safeTitle = plan.title.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 32) || 'trailer';
      const job: RenderedMarketingTrailerJob = {
        jobId,
        templateId: plan.templateId,
        title: plan.title,
        aspectRatio: plan.aspectRatio,
        width,
        height,
        durationSec: totalDur,
        bpm: plan.bpm,
        shotsCount: plan.shots.length,
        usedRealCapturesCount,
        sizeBytes: stat.size,
        videoUrl: `/api/marketing/trailers/${jobId}/video.mp4`,
        fileName: `RiffanTV_${safeTitle}_${plan.aspectRatio.replace(':', 'x')}.mp4`,
        createdAt: Date.now(),
      };
      renderedJobs.set(jobId, job);
      pruneOldTrailerFiles();
      return job;
    } catch (err) {
      try { fs.rmSync(outputPath,{force:true}); } catch { /* ignore cleanup error */ }
      logger.warn({ err: (err as Error)?.message, jobId }, 'marketing_trailer_render_failed');
      throw err;
    } finally {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // ignore temp cleanup error
      }
    }
  });
}
