import { execFile, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { FFMPEG_BIN } from '../routes/proxies/proxyUtils.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

export const LOGO_MARK_PATH = path.resolve(ROOT_DIR, 'public', 'logo-mark.png');
export const FFPROBE_BIN = FFMPEG_BIN.endsWith('ffmpeg')
  ? `${FFMPEG_BIN.slice(0, -'ffmpeg'.length)}ffprobe`
  : 'ffprobe';

export type ClipInputFormat = 'ts' | 'fmp4' | 'mp4' | 'webm';
export type ClipCropMode = 'letterbox' | 'smart_pan';

const MAX_CONCURRENT_RENDERS = 2;
let activeRenderJobs = 0;
const renderWaitQueue: Array<() => void> = [];

export async function runWithClipRenderQueue<T>(task: () => Promise<T>): Promise<T> {
  if (activeRenderJobs >= MAX_CONCURRENT_RENDERS) {
    await new Promise<void>((resolve) => {
      renderWaitQueue.push(resolve);
    });
  }
  activeRenderJobs += 1;
  try {
    return await task();
  } finally {
    activeRenderJobs = Math.max(0, activeRenderJobs - 1);
    const next = renderWaitQueue.shift();
    if (next) next();
  }
}

export function getClipRenderQueueStats() {
  return {
    active: activeRenderJobs,
    queued: renderWaitQueue.length,
    maxConcurrent: MAX_CONCURRENT_RENDERS,
  };
}

export function sanitizeClipText(raw: string, maxLen = 46): string {
  return String(raw || '')
    .replace(/['"`]/g, '’')
    .replace(/[^\p{L}\p{N}\s._:’\-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function escapeClipDrawtext(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/['"`]/g, '’')
    .replace(/%/g, '\\%');
}

export function parseDemuxedAvPacket(rawBuffer: Buffer): {
  videoBuffer: Buffer;
  audioBuffer: Buffer | null;
} {
  if (rawBuffer.length >= 16 && rawBuffer.subarray(0, 4).toString('ascii') === 'RFAV') {
    const videoLen = rawBuffer.readUInt32BE(4);
    const audioLen = rawBuffer.readUInt32BE(8);
    if (16 + videoLen + audioLen <= rawBuffer.length && videoLen > 0) {
      const videoBuffer = rawBuffer.subarray(16, 16 + videoLen);
      const audioBuffer =
        audioLen > 0 ? rawBuffer.subarray(16 + videoLen, 16 + videoLen + audioLen) : null;
      return { videoBuffer, audioBuffer };
    }
  }
  return { videoBuffer: rawBuffer, audioBuffer: null };
}

export function probeClipDurationSec(filePath: string): Promise<number | null> {
  return new Promise((resolve) => {
    execFile(
      FFPROBE_BIN,
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', filePath],
      { timeout: 3500 },
      (err, stdout) => {
        if (err) {
          resolve(null);
          return;
        }
        const parsed = Number.parseFloat(String(stdout || '').trim());
        resolve(Number.isFinite(parsed) && parsed > 0 ? parsed : null);
      }
    );
  });
}

export interface ClipVideoSpec {
  codec: string;
  width: number;
  height: number;
  audioCodec: string;
}

export function probeClipVideoSpec(filePath: string): Promise<ClipVideoSpec | null> {
  return new Promise((resolve) => {
    execFile(
      FFPROBE_BIN,
      [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type,codec_name,width,height',
        '-of',
        'json',
        filePath,
      ],
      { timeout: 3500 },
      (err, stdout) => {
        if (err) {
          resolve(null);
          return;
        }
        try {
          const parsed = JSON.parse(String(stdout || '{}')) as {
            streams?: Array<{
              codec_type?: string;
              codec_name?: string;
              width?: number;
              height?: number;
            }>;
          };
          const v = parsed.streams?.find((s) => s.codec_type === 'video');
          const a = parsed.streams?.find((s) => s.codec_type === 'audio');
          if (!v || !v.codec_name || !v.width || !v.height) {
            resolve(null);
            return;
          }
          resolve({
            codec: String(v.codec_name).toLowerCase(),
            width: Number(v.width),
            height: Number(v.height),
            audioCodec: String(a?.codec_name || '').toLowerCase(),
          });
        } catch {
          resolve(null);
        }
      }
    );
  });
}

export function runFfmpegClipRender(args: string[], timeoutMs = 75_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG_BIN, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      reject(new Error('FFmpeg render timeout'));
    }, timeoutMs);

    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 4000) stderr = stderr.slice(-4000);
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited ${code}: ${stderr.slice(-500)}`));
      }
    });
  });
}

function runFfmpegPipeOutput(args: string[], timeoutMs = 8_000): Promise<Buffer> {
  return new Promise((resolve) => {
    const child = spawn(FFMPEG_BIN, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks: Buffer[] = [];
    let settled = false;
    const finish = (buf: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(buf);
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      finish(Buffer.concat(chunks));
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    child.on('error', () => finish(Buffer.alloc(0)));
    child.on('close', () => finish(Buffer.concat(chunks)));
  });
}

/**
 * Computes per-second normalized audio excitement envelope (0..1) and peak goal climax second.
 */
export async function detectAudioPeakEnvelope(
  audioSourcePath: string,
  inputFormat: ClipInputFormat = 'mp4'
): Promise<{ peakSec: number | null; peaks: number[]; durationSec: number }> {
  const args: string[] = ['-y', '-loglevel', 'error'];
  if (inputFormat === 'ts') args.push('-f', 'mpegts');
  args.push('-i', audioSourcePath, '-vn', '-ar', '8000', '-ac', '1', '-f', 's16le', 'pipe:1');

  const pcm = await runFfmpegPipeOutput(args, 6_500);
  const sampleCount = Math.floor(pcm.length / 2);
  const samplesPerSec = 8000;
  if (sampleCount < samplesPerSec * 2) {
    return { peakSec: null, peaks: [], durationSec: 0 };
  }

  const totalSec = Math.max(1, Math.floor(sampleCount / samplesPerSec));
  const rawRms: number[] = [];

  for (let sec = 0; sec < totalSec; sec += 1) {
    const startSample = sec * samplesPerSec;
    const endSample = Math.min(sampleCount, startSample + samplesPerSec);
    let sqSum = 0;
    let count = 0;
    // Stride by 4 for 4x speed (2000 samples/sec is plenty accurate for energy envelope)
    for (let i = startSample; i < endSample; i += 4) {
      const sample = pcm.readInt16LE(i * 2) / 32768;
      sqSum += sample * sample;
      count += 1;
    }
    rawRms.push(count > 0 ? Math.sqrt(sqSum / count) : 0);
  }

  const maxRms = Math.max(0.001, ...rawRms);
  const peaks = rawRms.map((v) => Number((v / maxRms).toFixed(3)));

  // Find strongest sustained 2-second roar climax (preferring after t=3s so buildup exists)
  let bestSec: number | null = null;
  let bestScore = 0;
  const minSearchSec = totalSec > 10 ? 3 : 0;
  for (let s = minSearchSec; s < rawRms.length; s += 1) {
    const nextRms = rawRms[s + 1] ?? rawRms[s];
    const sustained = rawRms[s] * 0.6 + nextRms * 0.4;
    if (sustained > bestScore) {
      bestScore = sustained;
      bestSec = s;
    }
  }

  return {
    peakSec: bestScore > 0.01 ? bestSec : null,
    peaks,
    durationSec: totalSec,
  };
}

/**
 * Computes normalized horizontal action center (0.15 left .. 0.85 right) from 1fps frame motion
 * so 9:16 smart_pan vertical mode tracks the active side of the pitch/penalty box.
 */
export async function detectHorizontalActionPanRatio(
  inputPath: string,
  inputFormat: ClipInputFormat = 'mp4'
): Promise<number> {
  const W = 96;
  const H = 54;
  const frameBytes = W * H * 3;
  const args: string[] = ['-y', '-loglevel', 'error'];
  if (inputFormat === 'ts') args.push('-f', 'mpegts');
  args.push(
    '-i',
    inputPath,
    '-vf',
    `fps=1,scale=${W}:${H}:flags=fast_bilinear`,
    '-vframes',
    '12',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
    'pipe:1'
  );

  const raw = await runFfmpegPipeOutput(args, 5_500);
  const numFrames = Math.floor(raw.length / frameBytes);
  if (numFrames < 2) return 0.5;

  let weightedX = 0;
  let totalWeight = 0;

  for (let f = 1; f < numFrames; f += 1) {
    const prevOff = (f - 1) * frameBytes;
    const currOff = f * frameBytes;
    for (let y = Math.floor(H * 0.16); y < Math.floor(H * 0.88); y += 2) {
      for (let x = 0; x < W; x += 2) {
        const idx = (y * W + x) * 3;
        const delta =
          Math.abs(raw[currOff + idx] - raw[prevOff + idx]) +
          Math.abs(raw[currOff + idx + 1] - raw[prevOff + idx + 1]) +
          Math.abs(raw[currOff + idx + 2] - raw[prevOff + idx + 2]);
        if (delta > 36) {
          weightedX += (x / W) * delta;
          totalWeight += delta;
        }
      }
    }
  }

  if (totalWeight <= 0) return 0.5;
  const centroid = weightedX / totalWeight;
  return Number(Math.max(0.14, Math.min(0.86, centroid)).toFixed(3));
}

export async function extractClipFilmstripAndPeaks(
  inputPath: string,
  workDir: string,
  thumbCount = 7
): Promise<{ thumbnails: string[]; audioPeaks: number[]; peakSec: number | null; durationSec: number }> {
  const probedDur = (await probeClipDurationSec(inputPath)) || 28;
  const safeDur = Math.max(2, probedDur);
  const count = Math.max(3, Math.min(10, thumbCount));
  const fpsVal = Math.max(0.08, count / safeDur).toFixed(4);
  const thumbPattern = path.join(workDir, 'thumb_%02d.jpg');

  const [, audioAnalysis] = await Promise.all([
    runFfmpegClipRender(
      [
        '-y',
        '-loglevel',
        'error',
        '-i',
        inputPath,
        '-vf',
        `fps=${fpsVal},scale=144:-2:flags=fast_bilinear`,
        '-vframes',
        String(count),
        '-q:v',
        '7',
        thumbPattern,
      ],
      12_000
    ).catch(() => undefined),
    detectAudioPeakEnvelope(inputPath, 'mp4').catch(() => ({
      peakSec: null,
      peaks: [] as number[],
      durationSec: Math.round(safeDur),
    })),
  ]);

  const files = await fs.promises.readdir(workDir).catch(() => []);
  const thumbFiles = files
    .filter((f) => /^thumb_\d+\.jpg$/i.test(f))
    .sort();
  const thumbnails: string[] = [];
  for (const fname of thumbFiles) {
    const bytes = await fs.promises.readFile(path.join(workDir, fname)).catch(() => null);
    if (bytes && bytes.length > 64) {
      thumbnails.push(`data:image/jpeg;base64,${bytes.toString('base64')}`);
    }
  }

  return {
    thumbnails,
    audioPeaks: audioAnalysis.peaks,
    peakSec: audioAnalysis.peakSec,
    durationSec: Math.round(safeDur),
  };
}

export async function compileHighlightsConcat(
  inputPaths: string[],
  outputPath: string,
  clipTitle: string
): Promise<void> {
  if (inputPaths.length < 2) {
    throw new Error('Se necesitan al menos 2 clips para compilar resumen');
  }
  const safeList = inputPaths.slice(0, 12);
  const ffArgs: string[] = ['-y', '-threads', '0'];
  for (const p of safeList) {
    ffArgs.push('-i', p);
  }

  const segFilters: string[] = [];
  const concatInputs: string[] = [];
  for (let i = 0; i < safeList.length; i += 1) {
    segFilters.push(
      `[${i}:v]scale=1024:576:flags=fast_bilinear:force_original_aspect_ratio=decrease,pad=1024:576:(ow-iw)/2:(oh-ih)/2:color=#05060A,fps=30,setsar=1[v${i}];` +
        `[${i}:a]aformat=sample_rates=44100:channel_layouts=stereo[a${i}]`
    );
    concatInputs.push(`[v${i}][a${i}]`);
  }

  const safeBanner = escapeClipDrawtext(sanitizeClipText(clipTitle || 'Resumen de Goles · RiffanTV', 48));
  const filterComplex =
    `${segFilters.join(';')};` +
    `${concatInputs.join('')}concat=n=${safeList.length}:v=1:a=1[vc][ac];` +
    `[vc]drawtext=text='${safeBanner}':x=18:y=h-40:fontsize=15:fontcolor=white@0.92:box=1:boxcolor=black@0.65:boxborderw=7[vout]`;

  ffArgs.push(
    '-filter_complex',
    filterComplex,
    '-map',
    '[vout]',
    '-map',
    '[ac]',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-tune',
    'zerolatency',
    '-crf',
    '23',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-ar',
    '44100',
    '-movflags',
    '+faststart',
    outputPath
  );

  await runFfmpegClipRender(ffArgs, 90_000);
}

/**
 * Ultra-fast sub-second highlight compiler using FFmpeg `-c copy` concat when all clips share H.264/AAC geometry,
 * transparently falling back to unified re-encode when aspect ratios or codecs differ.
 */
export async function compileHighlightsConcatTurbo(
  inputPaths: string[],
  outputPath: string,
  clipTitle: string,
  workDir: string
): Promise<void> {
  if (inputPaths.length < 2) {
    throw new Error('Se necesitan al menos 2 clips para compilar resumen');
  }
  const safeList = inputPaths.slice(0, 12);
  const specs = await Promise.all(safeList.map((p) => probeClipVideoSpec(p)));
  const first = specs[0];
  const canStreamCopy =
    Boolean(first && first.codec === 'h264') &&
    specs.every(
      (s) =>
        s !== null &&
        s.codec === first!.codec &&
        s.width === first!.width &&
        s.height === first!.height &&
        s.audioCodec === first!.audioCodec
    );

  if (canStreamCopy) {
    const listFile = path.join(workDir, `turbo_concat_${Date.now()}.txt`);
    const content = safeList.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
    await fs.promises.writeFile(listFile, content, 'utf8');
    try {
      await runFfmpegClipRender(
        ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', '-movflags', '+faststart', outputPath],
        20_000
      );
      if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 16_384) {
        return;
      }
    } catch {
      // Fall back to unified transcode below if container timestamps are incompatible
    } finally {
      await fs.promises.rm(listFile, { force: true }).catch(() => {});
    }
  }

  await compileHighlightsConcat(safeList, outputPath, clipTitle);
}

export async function extractClipPosterBuffer(
  outputPath: string,
  posterPath: string,
  durationHintSec: number | null
): Promise<Buffer | null> {
  const seekAt =
    durationHintSec && durationHintSec > 2
      ? Math.min(8, Math.max(0.5, Number((durationHintSec * 0.45).toFixed(2))))
      : 0.6;
  try {
    await runFfmpegClipRender(
      [
        '-y',
        '-ss',
        String(seekAt),
        '-i',
        outputPath,
        '-vframes',
        '1',
        '-vf',
        'scale=240:-2',
        '-q:v',
        '6',
        posterPath,
      ],
      10_000
    );
    const jpg = await fs.promises.readFile(posterPath);
    if (!jpg || jpg.length < 256) return null;
    return jpg;
  } catch {
    return null;
  }
}

export async function extractClipPosterBase64(
  outputPath: string,
  posterPath: string,
  durationHintSec: number | null
): Promise<string | null> {
  const jpg = await extractClipPosterBuffer(outputPath, posterPath, durationHintSec);
  if (!jpg) return null;
  const b64 = jpg.toString('base64');
  return b64.length <= 12_000 ? b64 : null;
}

export function buildClipFfmpegArgs(opts: {
  inputPath: string;
  audioInputPath?: string | null;
  inputFormat: ClipInputFormat;
  outputPath: string;
  aspect: '16:9' | '9:16';
  cropMode?: ClipCropMode;
  panRatio?: number;
  alreadyWatermarked: boolean;
  hasLogoMark: boolean;
  clipTitle: string;
  scoreLabel: string;
  sseofSec: number | null;
  startOffsetSec?: number | null;
  durationSec?: number | null;
}): string[] {
  const {
    inputPath,
    audioInputPath,
    inputFormat,
    outputPath,
    aspect,
    cropMode = 'letterbox',
    panRatio = 0.5,
    alreadyWatermarked,
    hasLogoMark,
    clipTitle,
    scoreLabel,
    sseofSec,
    startOffsetSec,
    durationSec,
  } = opts;

  const outW = aspect === '9:16' ? 576 : 1024;
  const outH = aspect === '9:16' ? 1024 : 576;
  const hasSeparateAudio = Boolean(audioInputPath);
  const logoInputIdx = hasSeparateAudio ? 2 : 1;
  const audioMap = hasSeparateAudio ? '1:a?' : '0:a?';

  const ffArgs: string[] = ['-y', '-threads', '0'];
  const hasStartOffset =
    typeof startOffsetSec === 'number' && Number.isFinite(startOffsetSec) && startOffsetSec > 0.1;

  if (sseofSec && sseofSec > 0) {
    ffArgs.push('-sseof', `-${sseofSec}`);
  } else if (hasStartOffset) {
    ffArgs.push('-ss', startOffsetSec!.toFixed(2));
  }

  if (inputFormat === 'ts') {
    ffArgs.push('-f', 'mpegts');
  }
  ffArgs.push('-i', inputPath);

  if (hasSeparateAudio && audioInputPath) {
    if (sseofSec && sseofSec > 0) {
      ffArgs.push('-sseof', `-${sseofSec}`);
    } else if (hasStartOffset) {
      ffArgs.push('-ss', startOffsetSec!.toFixed(2));
    }
    if (inputFormat === 'ts') {
      ffArgs.push('-f', 'mpegts');
    }
    ffArgs.push('-i', audioInputPath);
  }

  if (typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec >= 3) {
    ffArgs.push('-t', String(Math.min(300, Math.round(durationSec))));
  }

  if (alreadyWatermarked) {
    const aspectFilter = `scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,setsar=1`;
    ffArgs.push(
      '-vf',
      aspectFilter,
      '-map',
      '0:v:0',
      '-map',
      audioMap,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-tune',
      'zerolatency',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ar',
      '44100',
      '-movflags',
      '+faststart',
      '-shortest',
      outputPath
    );
    return ffArgs;
  }

  if (hasLogoMark) {
    ffArgs.push('-i', LOGO_MARK_PATH);
  }

  const wmText = escapeClipDrawtext('RIFFAN TV');
  const subText = clipTitle ? escapeClipDrawtext(clipTitle) : '';
  const safeScore = scoreLabel ? escapeClipDrawtext(scoreLabel) : '';
  const clampedPan = Math.max(0.12, Math.min(0.88, Number.isFinite(panRatio) ? panRatio : 0.5));
  let filterComplex = '';

  if (aspect === '9:16' && cropMode === 'smart_pan') {
    // Full vertical broadcast crop centered smoothly around active pitch motion centroid
    filterComplex =
      `[0:v]scale=-2:1024:flags=bilinear,crop=576:1024:max(0\\,min(iw-576\\,(iw-576)*${clampedPan.toFixed(3)})):0,setsar=1[base]`;
  } else if (aspect === '9:16') {
    filterComplex =
      '[0:v]split=2[bg][fg];' +
      '[bg]scale=144:256:force_original_aspect_ratio=increase,crop=144:256,boxblur=6:1,eq=brightness=-0.24,scale=576:1024:flags=bilinear,setsar=1[bgblur];' +
      '[fg]scale=576:-2:force_original_aspect_ratio=decrease,setsar=1[fgscaled];' +
      '[bgblur][fgscaled]overlay=(W-w)/2:(H-h)/2,setsar=1[base]';
  } else {
    filterComplex = `[0:v]scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,setsar=1[base]`;
  }

  if (hasLogoMark) {
    filterComplex +=
      `;[base]drawbox=x=16:y=16:w=186:h=46:color=black@0.72:t=fill[boxed];` +
      `[${logoInputIdx}:v]scale=32:32,format=rgba,colorchannelmixer=aa=0.96[wm];` +
      `[boxed][wm]overlay=24:23[withlogo];` +
      `[withlogo]drawtext=text='${wmText}':x=64:y=30:fontsize=18:fontcolor=white@0.97:shadowcolor=black@0.85:shadowx=1:shadowy=1`;
  } else {
    filterComplex +=
      `;[base]drawbox=x=16:y=16:w=148:h=42:color=black@0.72:t=fill,` +
      `drawtext=text='${wmText}':x=28:y=28:fontsize=20:fontcolor=white@0.95:shadowcolor=black@0.8:shadowx=1:shadowy=1`;
  }

  if (safeScore) {
    const estBoxW = Math.min(320, Math.max(134, scoreLabel.length * 10 + 32));
    filterComplex +=
      `,drawbox=x=w-${estBoxW}-16:y=16:w=${estBoxW}:h=42:color=0x05060C@0.88:t=fill` +
      `,drawbox=x=w-${estBoxW}-16:y=16:w=4:h=42:color=0x10B981@0.95:t=fill` +
      `,drawtext=text='${safeScore}':x=w-${estBoxW}:y=29:fontsize=16:fontcolor=white@0.98:shadowcolor=black@0.75:shadowx=1:shadowy=1`;
  }

  if (subText) {
    filterComplex += `,drawtext=text='${subText}':x=18:y=h-42:fontsize=15:fontcolor=white@0.94:box=1:boxcolor=black@0.72:boxborderw=8`;
  }
  filterComplex += ',null[vout]';

  ffArgs.push(
    '-filter_complex',
    filterComplex,
    '-map',
    '[vout]',
    '-map',
    audioMap,
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-tune',
    'zerolatency',
    '-crf',
    '23',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-ar',
    '44100',
    '-movflags',
    '+faststart',
    '-shortest',
    outputPath
  );
  return ffArgs;
}
