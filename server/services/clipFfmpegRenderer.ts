import { execFile, spawn, type ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  ensureRuntimeFfmpegBinaries,
  FFMPEG_BIN,
  FFPROBE_BIN,
} from '../routes/proxies/proxyUtils.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

export const LOGO_MARK_PATH = path.resolve(ROOT_DIR, 'public', 'logo-mark.png');
export { FFMPEG_BIN, FFPROBE_BIN };

const BUNDLED_FONT_DIR = path.resolve(ROOT_DIR, 'server', 'assets', 'fonts');
const BUNDLED_FONTCONFIG_PATH = path.resolve(BUNDLED_FONT_DIR, 'fonts.conf');

const FONT_CANDIDATES_REGULAR = [
  path.resolve(BUNDLED_FONT_DIR, 'DejaVuSans.ttf'),
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
  '/usr/share/fonts/TTF/DejaVuSans.ttf',
];

const FONT_CANDIDATES_BOLD = [
  path.resolve(BUNDLED_FONT_DIR, 'DejaVuSans-Bold.ttf'),
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
  '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf',
  ...FONT_CANDIDATES_REGULAR,
];

let cachedRuntimeFontconfigPath: string | null = null;

export type ClipInputFormat = 'ts' | 'fmp4' | 'mp4' | 'webm';
export type ClipCropMode = 'letterbox' | 'smart_pan';
export type ClipRenderPriority = 'interactive' | 'normal' | 'background';

const MAX_CONCURRENT_RENDERS = 1;
let activeRenderJobs = 0;

interface RenderQueueEntry {
  priority: ClipRenderPriority;
  resolve: () => void;
  reject: (err: Error) => void;
  cleanup: () => void;
}

const renderWaitLanes: Record<ClipRenderPriority, RenderQueueEntry[]> = {
  interactive: [],
  normal: [],
  background: [],
};

const activeFfmpegChildren = new Set<ChildProcess>();

export function getActiveFfmpegProcessCount(): number {
  return activeFfmpegChildren.size;
}

export function killAllActiveFfmpegProcesses(): number {
  let killed = 0;
  for (const child of Array.from(activeFfmpegChildren)) {
    try {
      child.kill('SIGKILL');
      killed += 1;
    } catch {
      // ignore already exited child
    }
    activeFfmpegChildren.delete(child);
  }
  return killed;
}

function dequeueNextRenderWaiter(): RenderQueueEntry | undefined {
  return (
    renderWaitLanes.interactive.shift() ||
    renderWaitLanes.normal.shift() ||
    renderWaitLanes.background.shift()
  );
}

function applyLowCpuPriority(pid: number | undefined, priority = 15): void {
  if (!pid || !Number.isFinite(pid)) return;
  try {
    os.setPriority(pid, priority);
  } catch {
    // ignore if runtime disallows process priority adjustment
  }
}

export async function runWithClipRenderQueue<T>(
  task: () => Promise<T>,
  opts?: { priority?: ClipRenderPriority; signal?: AbortSignal }
): Promise<T> {
  if (opts?.signal?.aborted) {
    throw new Error('FFmpeg render cancelled while queued');
  }
  const priority: ClipRenderPriority = opts?.priority || 'normal';
  if (activeRenderJobs >= MAX_CONCURRENT_RENDERS) {
    await new Promise<void>((resolve, reject) => {
      const entry: RenderQueueEntry = {
        priority,
        resolve,
        reject,
        cleanup: () => {
          opts?.signal?.removeEventListener('abort', onAbort);
        },
      };
      const onAbort = () => {
        const lane = renderWaitLanes[priority];
        const idx = lane.indexOf(entry);
        if (idx !== -1) {
          lane.splice(idx, 1);
          entry.cleanup();
          reject(new Error('FFmpeg render cancelled while queued'));
        }
      };
      opts?.signal?.addEventListener('abort', onAbort, { once: true });
      renderWaitLanes[priority].push(entry);
    });
  }
  if (opts?.signal?.aborted) {
    const next = dequeueNextRenderWaiter();
    if (next) {
      next.cleanup();
      next.resolve();
    }
    throw new Error('FFmpeg render cancelled');
  }
  activeRenderJobs += 1;
  try {
    return await task();
  } finally {
    activeRenderJobs = Math.max(0, activeRenderJobs - 1);
    const next = dequeueNextRenderWaiter();
    if (next) {
      next.cleanup();
      next.resolve();
    }
  }
}

export function getClipRenderQueueStats() {
  return {
    active: activeRenderJobs,
    queued:
      renderWaitLanes.interactive.length +
      renderWaitLanes.normal.length +
      renderWaitLanes.background.length,
    queuedByPriority: {
      interactive: renderWaitLanes.interactive.length,
      normal: renderWaitLanes.normal.length,
      background: renderWaitLanes.background.length,
    },
    activeFfmpegProcesses: activeFfmpegChildren.size,
    maxConcurrent: MAX_CONCURRENT_RENDERS,
  };
}

export function resolveClipFontFile(bold = false): string | null {
  const candidates = bold ? FONT_CANDIDATES_BOLD : FONT_CANDIDATES_REGULAR;
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // continue scanning candidates
    }
  }
  return null;
}

export function resolveFontconfigEnv(): Record<string, string> {
  if (cachedRuntimeFontconfigPath && fs.existsSync(cachedRuntimeFontconfigPath)) {
    return {
      FONTCONFIG_FILE: cachedRuntimeFontconfigPath,
      FONTCONFIG_PATH: path.dirname(cachedRuntimeFontconfigPath),
    };
  }

  try {
    const tmpConf = path.join(os.tmpdir(), 'riffan-runtime-fonts.conf');
    const dirs = [BUNDLED_FONT_DIR, '/usr/share/fonts']
      .filter((d) => fs.existsSync(d))
      .map((d) => `  <dir>${d}</dir>`)
      .join('\n');
    const cacheDir = path.join(os.tmpdir(), 'riffan-fontconfig-cache');
    fs.mkdirSync(cacheDir, { recursive: true });
    const xml = [
      '<?xml version="1.0"?>',
      '<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">',
      '<fontconfig>',
      dirs,
      `  <cachedir>${cacheDir}</cachedir>`,
      '  <alias><family>sans-serif</family><prefer><family>DejaVu Sans</family></prefer></alias>',
      '  <alias><family>Sans</family><prefer><family>DejaVu Sans</family></prefer></alias>',
      '</fontconfig>',
      '',
    ].join('\n');
    fs.writeFileSync(tmpConf, xml, 'utf8');
    cachedRuntimeFontconfigPath = tmpConf;
    return {
      FONTCONFIG_FILE: tmpConf,
      FONTCONFIG_PATH: BUNDLED_FONT_DIR,
    };
  } catch {
    if (fs.existsSync(BUNDLED_FONTCONFIG_PATH)) {
      cachedRuntimeFontconfigPath = BUNDLED_FONTCONFIG_PATH;
      return {
        FONTCONFIG_FILE: BUNDLED_FONTCONFIG_PATH,
        FONTCONFIG_PATH: BUNDLED_FONT_DIR,
      };
    }
  }
  return {};
}

export function escapeFfmpegFilterPath(filePath: string): string {
  return String(filePath || '')
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");
}

export function sanitizeClipText(raw: string, maxLen = 46): string {
  return String(raw || '')
    .replace(/['"`]/g, '’')
    .replace(/[^\p{L}\p{N}\s._:’\-/·()+]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function escapeClipDrawtext(text: string): string {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/['"`]/g, '’')
    .replace(/%/g, '\\%')
    .replace(/;/g, '\\;');
}

export function buildDrawtextFilter(opts: {
  text: string;
  x: string | number;
  y: string | number;
  fontsize: number;
  fontcolor?: string;
  bold?: boolean;
  box?: boolean;
  boxcolor?: string;
  boxborderw?: number;
  shadowcolor?: string;
  shadowx?: number;
  shadowy?: number;
  enableExpr?: string;
}): string {
  const fontFile = resolveClipFontFile(Boolean(opts.bold));
  const parts: string[] = [];
  if (fontFile) {
    parts.push(`fontfile='${escapeFfmpegFilterPath(fontFile)}'`);
  }
  parts.push(`text='${escapeClipDrawtext(opts.text)}'`);
  parts.push(`x=${opts.x}`);
  parts.push(`y=${opts.y}`);
  parts.push(`fontsize=${Math.max(10, Math.round(opts.fontsize))}`);
  parts.push(`fontcolor=${opts.fontcolor || 'white@0.95'}`);
  if (opts.box) {
    parts.push('box=1');
    parts.push(`boxcolor=${opts.boxcolor || 'black@0.72'}`);
    parts.push(`boxborderw=${opts.boxborderw ?? 7}`);
  }
  if (opts.shadowcolor) {
    parts.push(`shadowcolor=${opts.shadowcolor}`);
    parts.push(`shadowx=${opts.shadowx ?? 1}`);
    parts.push(`shadowy=${opts.shadowy ?? 1}`);
  }
  if (opts.enableExpr) {
    parts.push(`enable='${opts.enableExpr}'`);
  }
  return `drawtext=${parts.join(':')}`;
}

export function isDrawtextOrFontError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /fontconfig|cannot find a valid font|parsed_drawtext|error initializing filter ['"]?drawtext/i.test(
    msg
  );
}

/**
 * Strips all drawtext filters from a filter_complex / -vf string while keeping graph pads valid.
 */
export function stripDrawtextFromFilterGraph(graph: string): string {
  let out = '';
  let i = 0;
  while (i < graph.length) {
    if (graph.startsWith('drawtext=', i)) {
      let j = i + 'drawtext='.length;
      let inSingle = false;
      while (j < graph.length) {
        const ch = graph[j];
        if (ch === '\\' && j + 1 < graph.length) {
          j += 2;
          continue;
        }
        if (ch === "'") {
          inSingle = !inSingle;
          j += 1;
          continue;
        }
        if (!inSingle && (ch === ',' || ch === ';' || ch === '[')) {
          break;
        }
        j += 1;
      }
      out += 'null';
      i = j;
      continue;
    }
    out += graph[i];
    i += 1;
  }
  return out
    .replace(/,null,null/g, ',null')
    .replace(/,null(\[[^\]]+\])/g, '$1')
    .replace(/(\[[^\]]+\])null(\[[^\]]+\])/g, '$1null$2');
}

export function stripDrawtextFromArgs(args: string[]): string[] {
  const next = [...args];
  for (let i = 0; i < next.length - 1; i += 1) {
    if (next[i] === '-filter_complex' || next[i] === '-vf') {
      next[i + 1] = stripDrawtextFromFilterGraph(next[i + 1]);
    }
  }
  return next;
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

export async function probeClipDurationSec(filePath: string): Promise<number | null> {
  if (!FFPROBE_BIN.includes('/')) await ensureRuntimeFfmpegBinaries();
  return new Promise((resolve) => {
    const child = execFile(
      FFPROBE_BIN,
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', filePath],
      { timeout: 8000 },
      (err, stdout) => {
        if (err) {
          resolve(null);
          return;
        }
        const parsed = Number.parseFloat(String(stdout || '').trim());
        resolve(Number.isFinite(parsed) && parsed > 0 ? parsed : null);
      }
    );
    applyLowCpuPriority(child.pid, 15);
  });
}

export interface ClipVideoSpec {
  codec: string;
  width: number;
  height: number;
  pixFmt: string;
  sar: string;
  hasRotation: boolean;
  audioCodec: string;
  hasAudio: boolean;
}

export function isBrowserSafeMp4Spec(
  spec: ClipVideoSpec | null,
  opts?: { requireSquareSar?: boolean }
): boolean {
  if (!spec || spec.codec !== 'h264') return false;
  if (spec.pixFmt !== 'yuv420p') return false;
  if (spec.hasRotation) return false;
  if (spec.hasAudio && spec.audioCodec !== 'aac') return false;
  if (opts?.requireSquareSar) {
    const sar = spec.sar || '1:1';
    if (sar !== '1:1' && sar !== 'N/A' && sar !== '0:1') return false;
  }
  return true;
}

export async function probeClipVideoSpec(filePath: string): Promise<ClipVideoSpec | null> {
  if (!FFPROBE_BIN.includes('/')) await ensureRuntimeFfmpegBinaries();
  return new Promise((resolve) => {
    const child = execFile(
      FFPROBE_BIN,
      ['-v', 'error', '-show_streams', '-of', 'json', filePath],
      { timeout: 8000, maxBuffer: 2 * 1024 * 1024 },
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
              pix_fmt?: string;
              sample_aspect_ratio?: string;
              tags?: { rotate?: string };
              side_data_list?: Array<{ rotation?: number }>;
            }>;
          };
          const v = parsed.streams?.find((s) => s.codec_type === 'video');
          const a = parsed.streams?.find((s) => s.codec_type === 'audio');
          if (!v || !v.codec_name || !v.width || !v.height) {
            resolve(null);
            return;
          }
          const rotTag = Number(v.tags?.rotate || 0);
          const rotSide = Array.isArray(v.side_data_list)
            ? v.side_data_list.some(
                (sd) => typeof sd?.rotation === 'number' && Math.abs(sd.rotation) > 1
              )
            : false;
          const hasRotation = (Number.isFinite(rotTag) && Math.abs(rotTag) > 1) || rotSide;
          resolve({
            codec: String(v.codec_name).toLowerCase(),
            width: Number(v.width),
            height: Number(v.height),
            pixFmt: String(v.pix_fmt || '').toLowerCase(),
            sar: String(v.sample_aspect_ratio || '1:1'),
            hasRotation,
            audioCodec: String(a?.codec_name || '').toLowerCase(),
            hasAudio: Boolean(a?.codec_name),
          });
        } catch {
          resolve(null);
        }
      }
    );
    applyLowCpuPriority(child.pid, 15);
  });
}

export interface FfmpegRenderProgress {
  outTimeSec: number;
  pct: number | null;
  speed?: string;
}

function parseFfmpegTimeToSeconds(hh: string, mm: string, ss: string): number {
  const hours = Number(hh) || 0;
  const mins = Number(mm) || 0;
  const secs = Number(ss) || 0;
  return hours * 3600 + mins * 60 + secs;
}

export async function runFfmpegClipRender(
  args: string[],
  timeoutMs = 75_000,
  opts?: {
    signal?: AbortSignal;
    stallTimeoutMs?: number;
    expectedDurationSec?: number;
    onProgress?: (progress: FfmpegRenderProgress) => void;
  }
): Promise<void> {
  if (opts?.signal?.aborted) {
    throw new Error('FFmpeg render cancelled');
  }
  if (!FFMPEG_BIN.includes('/')) await ensureRuntimeFfmpegBinaries();

  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG_BIN, args, {
      stdio: ['ignore', 'ignore', 'pipe'],
      env: {
        ...process.env,
        ...resolveFontconfigEnv(),
      },
    });
    activeFfmpegChildren.add(child);
    applyLowCpuPriority(child.pid, 15);
    let stderr = '';
    let settled = false;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    let lastProgressEmitAt = 0;
    const effectiveStallMs =
      opts?.stallTimeoutMs === undefined
        ? Math.min(Math.max(30_000, Math.floor(timeoutMs * 0.75)), 90_000)
        : opts.stallTimeoutMs;

    const cleanup = () => {
      clearTimeout(timer);
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
      opts?.signal?.removeEventListener('abort', onAbort);
      activeFfmpegChildren.delete(child);
    };

    const killChild = () => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    };

    const resetStallTimer = () => {
      if (effectiveStallMs <= 0 || effectiveStallMs >= timeoutMs) return;
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        killChild();
        reject(new Error(`FFmpeg render stalled (no progress for ${Math.round(effectiveStallMs / 1000)}s)`));
      }, effectiveStallMs);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      killChild();
      reject(new Error('FFmpeg render cancelled'));
    };

    opts?.signal?.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      killChild();
      reject(new Error('FFmpeg render timeout'));
    }, timeoutMs);

    resetStallTimer();

    child.stderr?.on('data', (chunk: Buffer) => {
      resetStallTimer();
      const text = chunk.toString('utf8');
      stderr += text;
      if (stderr.length > 4000) stderr = stderr.slice(-4000);

      if (opts?.onProgress) {
        const now = Date.now();
        if (now - lastProgressEmitAt >= 750) {
          const timeMatches = [...text.matchAll(/time=(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/g)];
          const lastMatch = timeMatches.length > 0 ? timeMatches[timeMatches.length - 1] : null;
          if (lastMatch) {
            const outTimeSec = parseFfmpegTimeToSeconds(lastMatch[1], lastMatch[2], lastMatch[3]);
            const speedMatch = text.match(/speed=\s*([0-9.]+x)/);
            const expected = Number(opts.expectedDurationSec || 0);
            const pct =
              expected > 0.2
                ? Math.max(0, Math.min(99, Math.round((outTimeSec / expected) * 100)))
                : null;
            lastProgressEmitAt = now;
            try {
              opts.onProgress({
                outTimeSec,
                pct,
                speed: speedMatch ? speedMatch[1] : undefined,
              });
            } catch {
              // ignore callback error
            }
          }
        }
      }
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited ${code}: ${stderr.slice(-500)}`));
      }
    });
  });
}

export async function runFfmpegClipRenderWithTextFallback(
  args: string[],
  timeoutMs = 75_000,
  opts?: {
    signal?: AbortSignal;
    fallbackArgs?: string[];
    runFn?: typeof runFfmpegClipRender;
    stallTimeoutMs?: number;
    expectedDurationSec?: number;
    onProgress?: (progress: FfmpegRenderProgress) => void;
  }
): Promise<{ usedFallback: boolean }> {
  const runner = opts?.runFn || runFfmpegClipRender;
  try {
    await runner(args, timeoutMs, {
      signal: opts?.signal,
      stallTimeoutMs: opts?.stallTimeoutMs,
      expectedDurationSec: opts?.expectedDurationSec,
      onProgress: opts?.onProgress,
    });
    return { usedFallback: false };
  } catch (err) {
    if (opts?.signal?.aborted || !isDrawtextOrFontError(err)) {
      throw err;
    }
    const cleanArgs = opts?.fallbackArgs || stripDrawtextFromArgs(args);
    await runner(cleanArgs, timeoutMs, {
      signal: opts?.signal,
      stallTimeoutMs: opts?.stallTimeoutMs,
      expectedDurationSec: opts?.expectedDurationSec,
      onProgress: opts?.onProgress,
    });
    return { usedFallback: true };
  }
}

function runFfmpegPipeOutput(args: string[], timeoutMs = 8_000): Promise<Buffer> {
  return new Promise((resolve) => {
    const child = spawn(FFMPEG_BIN, args, {
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, ...resolveFontconfigEnv() },
    });
    applyLowCpuPriority(child.pid, 15);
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
 * Computes per-second normalized audio excitement envelope (0..1) and contrast-weighted goal climax second.
 */
export async function detectAudioPeakEnvelope(
  audioSourcePath: string,
  inputFormat: ClipInputFormat = 'mp4'
): Promise<{ peakSec: number | null; peaks: number[]; durationSec: number }> {
  const args: string[] = ['-y', '-loglevel', 'error', '-threads', '1'];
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
    for (let i = startSample; i < endSample; i += 4) {
      const sample = pcm.readInt16LE(i * 2) / 32768;
      sqSum += sample * sample;
      count += 1;
    }
    rawRms.push(count > 0 ? Math.sqrt(sqSum / count) : 0);
  }

  const maxRms = Math.max(0.001, ...rawRms);
  const peaks = rawRms.map((v) => Number((v / maxRms).toFixed(3)));

  // Score each sustained 2-second roar by energy * local 12s baseline contrast
  let bestSec: number | null = null;
  let bestScore = 0;
  const minSearchSec = totalSec > 10 ? 3 : 0;
  for (let s = minSearchSec; s < rawRms.length; s += 1) {
    const nextRms = rawRms[s + 1] ?? rawRms[s];
    const sustained = rawRms[s] * 0.6 + nextRms * 0.4;

    const baseStart = Math.max(0, s - 12);
    const baseSlice = rawRms.slice(baseStart, Math.max(baseStart + 1, s - 1));
    const localBase =
      baseSlice.length > 0
        ? baseSlice.reduce((a, b) => a + b, 0) / baseSlice.length
        : sustained;
    const contrast = sustained / Math.max(0.005, localBase);
    const weightedScore = sustained * Math.min(2.4, Math.max(0.85, contrast));

    if (weightedScore > bestScore && sustained > 0.01) {
      bestScore = weightedScore;
      bestSec = s;
    }
  }

  return {
    peakSec: bestSec,
    peaks,
    durationSec: totalSec,
  };
}

export function smoothSmartPanPositions(
  rawRatios: number[],
  maxDeltaPerStep = 0.12
): number[] {
  if (rawRatios.length === 0) return [];
  const smoothed: number[] = [];
  for (let i = 0; i < rawRatios.length; i += 1) {
    const clamped = Math.max(0.14, Math.min(0.86, rawRatios[i]));
    if (i === 0) {
      smoothed.push(Number(clamped.toFixed(3)));
      continue;
    }
    const prev = smoothed[i - 1];
    const diff = clamped - prev;
    const step =
      Math.abs(diff) > maxDeltaPerStep
        ? prev + Math.sign(diff) * maxDeltaPerStep
        : prev + diff * 0.65;
    smoothed.push(Number(Math.max(0.14, Math.min(0.86, step)).toFixed(3)));
  }
  return smoothed;
}

/**
 * Computes temporally smoothed horizontal action center (0.14 left .. 0.86 right) from 1fps motion
 * so 9:16 smart_pan vertical mode tracks the active side of the pitch smoothly without jarring jumps.
 */
export async function detectHorizontalActionPanRatio(
  inputPath: string,
  inputFormat: ClipInputFormat = 'mp4'
): Promise<number> {
  const W = 96;
  const H = 54;
  const frameBytes = W * H * 3;
  const args: string[] = ['-y', '-loglevel', 'error', '-threads', '1'];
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

  const perFrameCentroids: number[] = [];
  const perFrameWeights: number[] = [];

  for (let f = 1; f < numFrames; f += 1) {
    const prevOff = (f - 1) * frameBytes;
    const currOff = f * frameBytes;
    let frameWeightedX = 0;
    let frameWeight = 0;

    for (let y = Math.floor(H * 0.16); y < Math.floor(H * 0.88); y += 2) {
      for (let x = 0; x < W; x += 2) {
        const idx = (y * W + x) * 3;
        const delta =
          Math.abs(raw[currOff + idx] - raw[prevOff + idx]) +
          Math.abs(raw[currOff + idx + 1] - raw[prevOff + idx + 1]) +
          Math.abs(raw[currOff + idx + 2] - raw[prevOff + idx + 2]);
        if (delta > 36) {
          frameWeightedX += (x / W) * delta;
          frameWeight += delta;
        }
      }
    }
    if (frameWeight > 0) {
      perFrameCentroids.push(frameWeightedX / frameWeight);
      perFrameWeights.push(frameWeight);
    }
  }

  if (perFrameCentroids.length === 0) return 0.5;
  const smoothed = smoothSmartPanPositions(perFrameCentroids, 0.12);
  let weightedSum = 0;
  let totalW = 0;
  for (let i = 0; i < smoothed.length; i += 1) {
    weightedSum += smoothed[i] * perFrameWeights[i];
    totalW += perFrameWeights[i];
  }
  const finalCentroid = totalW > 0 ? weightedSum / totalW : 0.5;
  return Number(Math.max(0.14, Math.min(0.86, finalCentroid)).toFixed(3));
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
        '-threads',
        '1',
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

export type HighlightsResolution = '576p' | '720p' | '1080p';

export interface CompileHighlightsOptions {
  aspectRatio?: '16:9' | '9:16';
  resolution?: HighlightsResolution;
  chapterLabels?: string[];
  insertTitleCards?: boolean;
  titleCardDurationSec?: number;
  loudnorm?: boolean;
  transitionSec?: number;
  threads?: number;
  signal?: AbortSignal;
}

export function resolveHighlightsDimensions(
  aspect: '16:9' | '9:16',
  resolution?: HighlightsResolution
): { width: number; height: number } {
  if (resolution === '1080p') {
    return aspect === '9:16' ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
  }
  if (resolution === '720p') {
    return aspect === '9:16' ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
  }
  return aspect === '9:16' ? { width: 576, height: 1024 } : { width: 1024, height: 576 };
}

export async function compileHighlightsConcat(
  inputPaths: string[],
  outputPath: string,
  clipTitle: string,
  options?: CompileHighlightsOptions
): Promise<void> {
  if (inputPaths.length < 2) {
    throw new Error('Se necesitan al menos 2 clips para compilar resumen');
  }
  const safeList = inputPaths.slice(0, 12);
  const aspect = options?.aspectRatio === '9:16' ? '9:16' : '16:9';
  const { width: outW, height: outH } = resolveHighlightsDimensions(aspect, options?.resolution);
  const threads = options?.threads ?? 1;
  const specs = await Promise.all(safeList.map((p) => probeClipVideoSpec(p)));
  const durations = await Promise.all(safeList.map((p) => probeClipDurationSec(p)));
  const anyHasAudio = specs.some((s) => s !== null && s.hasAudio);
  const useLoudnorm = (options?.loudnorm ?? true) && anyHasAudio;
  const useTitleCards = Boolean(options?.insertTitleCards && options?.chapterLabels?.some(Boolean));
  const titleCardDur = Math.max(1.0, Math.min(2.5, Number(options?.titleCardDurationSec ?? 1.5)));
  const transitionSec =
    options?.transitionSec && options.transitionSec > 0 && durations.every((d) => (d ?? 0) >= 4)
      ? Math.min(0.6, options.transitionSec)
      : 0;

  const buildArgsForGraph = (withLoudnorm: boolean, withXfade: boolean, withCards: boolean): string[] => {
    const ffArgs: string[] = ['-y', '-threads', String(threads)];
    for (const p of safeList) {
      ffArgs.push('-i', p);
    }

    const segFilters: string[] = [];
    const sequenceItems: Array<{ vNode: string; aNode: string | null; durSec: number }> = [];

    for (let i = 0; i < safeList.length; i += 1) {
      const chapRaw = options?.chapterLabels?.[i]
        ? sanitizeClipText(options.chapterLabels[i], 44)
        : '';

      if (withCards && chapRaw) {
        const cardFs = outH >= 1080 ? 38 : outH >= 720 ? 28 : 22;
        const cardDraw = buildDrawtextFilter({
          text: chapRaw,
          x: '(w-text_w)/2',
          y: '(h-text_h)/2',
          fontsize: cardFs,
          fontcolor: 'white@0.98',
          bold: true,
          shadowcolor: 'black@0.85',
          shadowx: 2,
          shadowy: 2,
        });
        segFilters.push(
          `color=c=#05060C:s=${outW}x${outH}:r=30:d=${titleCardDur.toFixed(2)},settb=1/30,format=yuv420p,setsar=1,${cardDraw}[tcv${i}]`
        );
        if (anyHasAudio) {
          segFilters.push(
            `anullsrc=r=44100:cl=stereo:d=${titleCardDur.toFixed(2)},asetpts=PTS-STARTPTS[tca${i}]`
          );
          sequenceItems.push({ vNode: `tcv${i}`, aNode: `tca${i}`, durSec: titleCardDur });
        } else {
          sequenceItems.push({ vNode: `tcv${i}`, aNode: null, durSec: titleCardDur });
        }
      }

      const chapDraw = chapRaw
        ? `,${buildDrawtextFilter({
            text: chapRaw,
            x: 18,
            y: 20,
            fontsize: outH >= 1080 ? 22 : outH >= 720 ? 18 : 15,
            fontcolor: 'white@0.96',
            bold: true,
            box: true,
            boxcolor: 'black@0.72',
            boxborderw: 6,
            enableExpr: 'lt(t\\,5)',
          })}`
        : '';

      const clipDur = Math.max(2, durations[i] || 20);
      segFilters.push(
        `[${i}:v]scale=${outW}:${outH}:flags=fast_bilinear:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,fps=30,settb=1/30,format=yuv420p,setsar=1,setpts=PTS-STARTPTS${chapDraw}[v${i}]`
      );

      if (anyHasAudio) {
        if (specs[i]?.hasAudio) {
          const loudChain = withLoudnorm ? ',loudnorm=I=-16:TP=-1.5:LRA=11' : '';
          segFilters.push(
            `[${i}:a]aresample=async=1:first_pts=0,aformat=sample_rates=44100:channel_layouts=stereo${loudChain},asetpts=PTS-STARTPTS[a${i}]`
          );
        } else {
          segFilters.push(
            `anullsrc=r=44100:cl=stereo:d=${clipDur.toFixed(2)},asetpts=PTS-STARTPTS[a${i}]`
          );
        }
        sequenceItems.push({
          vNode: `v${i}`,
          aNode: `a${i}`,
          durSec: clipDur,
        });
      } else {
        sequenceItems.push({
          vNode: `v${i}`,
          aNode: null,
          durSec: clipDur,
        });
      }
    }

    let filterComplex = `${segFilters.join(';')};`;

    if (withXfade && anyHasAudio && sequenceItems.length >= 2) {
      let curV = sequenceItems[0].vNode;
      let curA = sequenceItems[0].aNode!;
      let accDur = sequenceItems[0].durSec;
      for (let i = 1; i < sequenceItems.length; i += 1) {
        const offset = Math.max(0.4, Number(Math.max(0.4, accDur - transitionSec).toFixed(3)));
        const nextV = i === sequenceItems.length - 1 ? 'vc' : `xv${i}`;
        const nextA = i === sequenceItems.length - 1 ? 'ac' : `xa${i}`;
        filterComplex += `[${curV}][${sequenceItems[i].vNode}]xfade=transition=fade:duration=${transitionSec.toFixed(2)}:offset=${offset},format=yuv420p[${nextV}];`;
        filterComplex += `[${curA}][${sequenceItems[i].aNode}]acrossfade=d=${transitionSec.toFixed(2)}[${nextA}];`;
        curV = nextV;
        curA = nextA;
        accDur = offset + sequenceItems[i].durSec;
      }
    } else if (anyHasAudio) {
      const concatInputs = sequenceItems.map((it) => `[${it.vNode}][${it.aNode}]`).join('');
      filterComplex += `${concatInputs}concat=n=${sequenceItems.length}:v=1:a=1[vc][ac];`;
    } else {
      const concatInputs = sequenceItems.map((it) => `[${it.vNode}]`).join('');
      filterComplex += `${concatInputs}concat=n=${sequenceItems.length}:v=1:a=0[vc];`;
    }

    const safeBanner = sanitizeClipText(clipTitle || 'Resumen de Goles · RiffanTV', 48);
    const bannerDraw = buildDrawtextFilter({
      text: safeBanner,
      x: 18,
      y: aspect === '9:16' ? 'h-92' : 'h-40',
      fontsize: outH >= 1080 ? 22 : outH >= 720 ? 18 : 15,
      fontcolor: 'white@0.92',
      bold: true,
      box: true,
      boxcolor: 'black@0.65',
      boxborderw: 7,
    });
    filterComplex += `[vc]${bannerDraw},format=yuv420p[vout]`;

    ffArgs.push('-filter_complex', filterComplex, '-map', '[vout]');
    if (anyHasAudio) {
      ffArgs.push('-map', '[ac]');
    }
    ffArgs.push(
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-tune',
      'zerolatency',
      '-crf',
      options?.resolution === '1080p' ? '21' : '23',
      '-pix_fmt',
      'yuv420p'
    );
    if (anyHasAudio) {
      ffArgs.push('-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2');
    } else {
      ffArgs.push('-an');
    }
    ffArgs.push('-movflags', '+faststart', outputPath);
    return ffArgs;
  };

  const totalDurSec = durations.reduce<number>((sum, d) => sum + (d || 20), 0);
  const renderTimeoutMs = Math.max(120_000, Math.min(360_000, Math.round(totalDurSec * 650)));

  try {
    await runFfmpegClipRenderWithTextFallback(
      buildArgsForGraph(useLoudnorm, transitionSec > 0, useTitleCards),
      renderTimeoutMs,
      { signal: options?.signal }
    );
  } catch (firstErr) {
    if (options?.signal?.aborted) throw firstErr;
    // Retry clean concat without xfade / loudnorm / cards if stream timestamps/audio filters conflict
    await runFfmpegClipRenderWithTextFallback(buildArgsForGraph(false, false, false), renderTimeoutMs, {
      signal: options?.signal,
    });
  }
}

/**
 * Ultra-fast sub-second highlight compiler using FFmpeg `-c copy` concat when all clips share browser-safe H.264/yuv420p/AAC geometry,
 * transparently falling back to unified re-encode when aspect ratios, codecs, pixel formats, transitions, resolution, cards, or chapter labels require it.
 */
export async function compileHighlightsConcatTurbo(
  inputPaths: string[],
  outputPath: string,
  clipTitle: string,
  workDir: string,
  options?: CompileHighlightsOptions
): Promise<void> {
  if (inputPaths.length < 2) {
    throw new Error('Se necesitan al menos 2 clips para compilar resumen');
  }
  const safeList = inputPaths.slice(0, 12);
  const needsFilterPass =
    Boolean(options?.insertTitleCards) ||
    Boolean(options?.loudnorm) ||
    Boolean(options?.resolution && options.resolution !== '576p') ||
    Boolean(options?.chapterLabels?.some(Boolean)) ||
    Boolean(options?.transitionSec && options.transitionSec > 0) ||
    Boolean(options?.aspectRatio === '9:16');

  if (!needsFilterPass) {
    const specs = await Promise.all(safeList.map((p) => probeClipVideoSpec(p)));
    const first = specs[0];
    const canStreamCopy =
      Boolean(first && isBrowserSafeMp4Spec(first, { requireSquareSar: true })) &&
      specs.every(
        (s) =>
          s !== null &&
          isBrowserSafeMp4Spec(s, { requireSquareSar: true }) &&
          s.width === first!.width &&
          s.height === first!.height &&
          s.audioCodec === first!.audioCodec &&
          (s.sar || '1:1') === (first!.sar || '1:1')
      );

    if (canStreamCopy) {
      const listFile = path.join(workDir, `turbo_concat_${Date.now()}.txt`);
      const content = safeList.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
      await fs.promises.writeFile(listFile, content, 'utf8');
      try {
        await runFfmpegClipRender(
          ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', '-movflags', '+faststart', outputPath],
          45_000,
          { signal: options?.signal }
        );
        const [outSpec, outDur] = await Promise.all([
          probeClipVideoSpec(outputPath),
          probeClipDurationSec(outputPath),
        ]);
        const anyInputHasAudio = specs.some((s) => Boolean(s?.hasAudio));
        if (
          fs.existsSync(outputPath) &&
          fs.statSync(outputPath).size > 16_384 &&
          isBrowserSafeMp4Spec(outSpec) &&
          (!anyInputHasAudio || Boolean(outSpec?.hasAudio)) &&
          outDur !== null &&
          outDur >= 1.5
        ) {
          return;
        }
        await fs.promises.rm(outputPath, { force: true }).catch(() => {});
      } catch (copyErr) {
        if (options?.signal?.aborted) throw copyErr;
        await fs.promises.rm(outputPath, { force: true }).catch(() => {});
        // Fall back to unified transcode below if container timestamps are incompatible
      } finally {
        await fs.promises.rm(listFile, { force: true }).catch(() => {});
      }
    }
  }

  await compileHighlightsConcat(safeList, outputPath, clipTitle, {
    ...options,
    threads: options?.threads ?? 1,
  });
}

export async function extractClipPosterBuffer(
  outputPath: string,
  posterPath: string,
  durationHintSec: number | null,
  preferredSeekSec?: number
): Promise<Buffer | null> {
  let seekAt = 0.6;
  if (typeof preferredSeekSec === 'number' && Number.isFinite(preferredSeekSec) && preferredSeekSec > 0) {
    if (durationHintSec && durationHintSec >= preferredSeekSec + 1.5) {
      seekAt = Number(preferredSeekSec.toFixed(2));
    } else if (durationHintSec && durationHintSec > 2) {
      seekAt = Math.min(preferredSeekSec, Math.max(0.5, Number((durationHintSec * 0.65).toFixed(2))));
    } else {
      seekAt = Math.min(preferredSeekSec, 4);
    }
  } else if (durationHintSec && durationHintSec > 2) {
    seekAt = Math.min(8, Math.max(0.5, Number((durationHintSec * 0.45).toFixed(2))));
  }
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
  durationHintSec: number | null,
  preferredSeekSec?: number
): Promise<string | null> {
  const jpg = await extractClipPosterBuffer(outputPath, posterPath, durationHintSec, preferredSeekSec);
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
  scoreLabel?: string;
  sseofSec: number | null;
  startOffsetSec?: number | null;
  durationSec?: number | null;
  loudnorm?: boolean;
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
    scoreLabel = '',
    sseofSec,
    startOffsetSec,
    durationSec,
    loudnorm = false,
  } = opts;

  const outW = aspect === '9:16' ? 576 : 1024;
  const outH = aspect === '9:16' ? 1024 : 576;
  const hasSeparateAudio = Boolean(audioInputPath);
  const logoInputIdx = hasSeparateAudio ? 2 : 1;
  const audioMap = hasSeparateAudio ? '1:a?' : '0:a?';

  const ffArgs: string[] = ['-y', '-threads', '1'];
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
    const aspectFilter = `scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,fps=30,format=yuv420p,setsar=1`;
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
      '-ac',
      '2',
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

  const subText = clipTitle ? sanitizeClipText(clipTitle, 46) : '';
  const safeScore = scoreLabel ? sanitizeClipText(scoreLabel, 32) : '';
  const clampedPan = Math.max(0.12, Math.min(0.88, Number.isFinite(panRatio) ? panRatio : 0.5));
  let filterComplex = '';

  if (aspect === '9:16' && cropMode === 'smart_pan') {
    filterComplex = `[0:v]scale=576:1024:flags=bilinear:force_original_aspect_ratio=increase,crop=576:1024:max(0\\,min(iw-576\\,(iw-576)*${clampedPan.toFixed(3)})):(ih-1024)/2,fps=30,format=yuv420p,setsar=1[base]`;
  } else if (aspect === '9:16') {
    filterComplex =
      '[0:v]split=2[bg][fg];' +
      '[bg]scale=144:256:force_original_aspect_ratio=increase,crop=144:256,boxblur=6:1,eq=brightness=-0.24,scale=576:1024:flags=bilinear,format=yuv420p,setsar=1[bgblur];' +
      '[fg]scale=576:-2:force_original_aspect_ratio=decrease,format=yuv420p,setsar=1[fgscaled];' +
      '[bgblur][fgscaled]overlay=(W-w)/2:(H-h)/2,fps=30,format=yuv420p,setsar=1[base]';
  } else {
    filterComplex = `[0:v]scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,fps=30,format=yuv420p,setsar=1[base]`;
  }

  if (hasLogoMark) {
    const wmDraw = buildDrawtextFilter({
      text: 'RIFFAN TV',
      x: 64,
      y: 30,
      fontsize: 18,
      fontcolor: 'white@0.97',
      bold: true,
      shadowcolor: 'black@0.85',
      shadowx: 1,
      shadowy: 1,
    });
    filterComplex +=
      `;[base]drawbox=x=16:y=16:w=186:h=46:color=black@0.72:t=fill[boxed];` +
      `[${logoInputIdx}:v]scale=32:32,format=rgba,colorchannelmixer=aa=0.96[wm];` +
      `[boxed][wm]overlay=24:23[withlogo];` +
      `[withlogo]${wmDraw}`;
  } else {
    const wmDraw = buildDrawtextFilter({
      text: 'RIFFAN TV',
      x: 28,
      y: 28,
      fontsize: 20,
      fontcolor: 'white@0.95',
      bold: true,
      shadowcolor: 'black@0.8',
      shadowx: 1,
      shadowy: 1,
    });
    filterComplex += `;[base]drawbox=x=16:y=16:w=148:h=42:color=black@0.72:t=fill,${wmDraw}`;
  }

  if (safeScore) {
    const estBoxW = Math.min(320, Math.max(134, safeScore.length * 10 + 32));
    const scoreDraw = buildDrawtextFilter({
      text: safeScore,
      x: `w-${estBoxW}`,
      y: 29,
      fontsize: 16,
      fontcolor: 'white@0.98',
      bold: true,
      shadowcolor: 'black@0.75',
      shadowx: 1,
      shadowy: 1,
    });
    filterComplex +=
      `,drawbox=x=w-${estBoxW}-16:y=16:w=${estBoxW}:h=42:color=0x05060C@0.88:t=fill` +
      `,drawbox=x=w-${estBoxW}-16:y=16:w=4:h=42:color=0x10B981@0.95:t=fill` +
      `,${scoreDraw}`;
  }

  if (subText) {
    const subDraw = buildDrawtextFilter({
      text: subText,
      x: 18,
      y: aspect === '9:16' ? 'h-92' : 'h-42',
      fontsize: 15,
      fontcolor: 'white@0.94',
      bold: true,
      box: true,
      boxcolor: 'black@0.72',
      boxborderw: 8,
    });
    filterComplex += `,${subDraw}`;
  }
  filterComplex += ',format=yuv420p[vout]';

  ffArgs.push('-filter_complex', filterComplex, '-map', '[vout]', '-map', audioMap);
  if (loudnorm) {
    ffArgs.push('-af', 'loudnorm=I=-16:TP=-1.5:LRA=11');
  }
  ffArgs.push(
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
    '-ac',
    '2',
    '-movflags',
    '+faststart',
    '-shortest',
    outputPath
  );
  return ffArgs;
}
