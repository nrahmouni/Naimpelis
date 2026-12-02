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
  let filterComplex = '';

  if (aspect === '9:16') {
    filterComplex =
      '[0:v]split=2[bg][fg];' +
      '[bg]scale=144:256:force_original_aspect_ratio=increase,crop=144:256,boxblur=6:1,eq=brightness=-0.22,scale=576:1024:flags=bilinear,setsar=1[bgblur];' +
      '[fg]scale=576:-2:force_original_aspect_ratio=decrease,setsar=1[fgscaled];' +
      '[bgblur][fgscaled]overlay=(W-w)/2:(H-h)/2,setsar=1[base]';
  } else {
    filterComplex = `[0:v]scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,setsar=1[base]`;
  }

  if (hasLogoMark) {
    filterComplex +=
      `;[base]drawbox=x=16:y=16:w=186:h=50:color=black@0.62:t=fill[boxed];` +
      `[${logoInputIdx}:v]scale=36:36,format=rgba,colorchannelmixer=aa=0.95[wm];` +
      `[boxed][wm]overlay=24:23[withlogo];` +
      `[withlogo]drawtext=text='${wmText}':x=68:y=32:fontsize=19:fontcolor=white@0.96:shadowcolor=black@0.8:shadowx=1:shadowy=1`;
  } else {
    filterComplex +=
      `;[base]drawbox=x=16:y=16:w=148:h=42:color=black@0.62:t=fill,` +
      `drawtext=text='${wmText}':x=28:y=28:fontsize=20:fontcolor=white@0.95:shadowcolor=black@0.8:shadowx=1:shadowy=1`;
  }

  if (safeScore) {
    const estBoxW = Math.min(310, Math.max(128, scoreLabel.length * 10 + 28));
    filterComplex +=
      `,drawbox=x=w-${estBoxW}-16:y=16:w=${estBoxW}:h=40:color=0x05060C@0.82:t=fill` +
      `,drawbox=x=w-${estBoxW}-16:y=16:w=4:h=40:color=0x9146FF@0.95:t=fill` +
      `,drawtext=text='${safeScore}':x=w-${estBoxW}-2:y=28:fontsize=16:fontcolor=white@0.98:shadowcolor=black@0.75:shadowx=1:shadowy=1`;
  }

  if (subText) {
    filterComplex += `,drawtext=text='${subText}':x=18:y=h-42:fontsize=15:fontcolor=white@0.92:box=1:boxcolor=black@0.62:boxborderw=8`;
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
