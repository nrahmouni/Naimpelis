import { parseSrtCuesRobust } from '../srtAutoCalibrationService.ts';
import { ffmpeg } from './renderProcess.ts';

export interface TimeWindow {
  startMs: number;
  endMs: number;
}

export interface TimeMapEntry {
  origStartMs: number;
  origEndMs: number;
  localStartMs: number;
}

export interface SeekProbeResult {
  seekable: boolean;
  httpRange: boolean;
  rangeSupported: boolean;
  method: 'http-range' | 'ffmpeg-seek' | 'sequential';
}

export const DEFAULT_WINDOW_PAD_MS = 2500;
export const DEFAULT_WINDOW_GAP_MS = 8000;
export const SELECTIVE_COVERAGE_MAX = 0.82;

export function windowsFromSrt(
  srt: string,
  durationMs: number,
  padMs = DEFAULT_WINDOW_PAD_MS,
): TimeWindow[] {
  const cues = parseSrtCuesRobust(srt);
  return cues
    .map((cue) => ({
      startMs: Math.max(0, Math.round(cue.startSec * 1000) - padMs),
      endMs: Math.min(durationMs, Math.round(cue.endSec * 1000) + padMs),
    }))
    .filter((window) => window.endMs > window.startMs);
}

export function mergeNearbyWindows(windows: TimeWindow[], gapMs = DEFAULT_WINDOW_GAP_MS): TimeWindow[] {
  const sorted = windows
    .slice()
    .sort((a, b) => a.startMs - b.startMs)
    .map((window) => ({ ...window }));
  if (!sorted.length) return [];
  const merged: TimeWindow[] = [sorted[0]];
  for (const window of sorted.slice(1)) {
    const last = merged[merged.length - 1];
    if (window.startMs <= last.endMs + gapMs) {
      last.endMs = Math.max(last.endMs, window.endMs);
    } else {
      merged.push(window);
    }
  }
  return merged;
}

export function windowsCoverage(windows: TimeWindow[], durationMs: number): number {
  if (durationMs <= 0) return 1;
  const covered = windows.reduce((sum, window) => sum + Math.max(0, window.endMs - window.startMs), 0);
  return Math.min(1, covered / durationMs);
}

export function shouldUseSelectiveFetch(windows: TimeWindow[], durationMs: number): boolean {
  if (!windows.length || durationMs < 60_000) return false;
  const coverage = windowsCoverage(windows, durationMs);
  return coverage > 0.04 && coverage <= SELECTIVE_COVERAGE_MAX;
}

export function sourceWindowBudgetMs(
  plan: { partCount: number; partDurationSec: number; clipCount: number; clipDurationSec: number },
  durationMs: number,
): number {
  const outputMs = (plan.partCount * plan.partDurationSec + plan.clipCount * plan.clipDurationSec) * 1000;
  return Math.min(Math.round(durationMs * 0.28), Math.max(outputMs * 3, 8 * 60_000));
}

export function budgetWindowsFromSrt(srt: string, durationMs: number, budgetMs: number): TimeWindow[] {
  const merged = mergeNearbyWindows(windowsFromSrt(srt, durationMs, 400), 800);
  if (!merged.length) return [];
  const covered = merged.reduce((sum, window) => sum + (window.endMs - window.startMs), 0);
  if (covered <= budgetMs) return merged;
  const slots = 16;
  const picked: TimeWindow[] = [];
  for (let slot = 0; slot < slots; slot++) {
    const slotStart = Math.round((durationMs * slot) / slots);
    const slotEnd = Math.round((durationMs * (slot + 1)) / slots);
    const candidates = merged.filter((window) => window.endMs > slotStart && window.startMs < slotEnd);
    if (!candidates.length) continue;
    const best = candidates.sort((a, b) => b.endMs - b.startMs - (a.endMs - a.startMs))[0];
    const span = Math.min(best.endMs - best.startMs, Math.max(12_000, Math.round(budgetMs / slots)));
    const startMs = Math.max(best.startMs, Math.min(best.endMs - span, Math.round((best.startMs + best.endMs - span) / 2)));
    picked.push({ startMs, endMs: Math.min(durationMs, startMs + span) });
  }
  return mergeNearbyWindows(picked, 1500);
}

export function buildTimeMap(windows: TimeWindow[]): TimeMapEntry[] {
  let local = 0;
  return windows.map((window) => {
    const entry = { origStartMs: window.startMs, origEndMs: window.endMs, localStartMs: local };
    local += window.endMs - window.startMs;
    return entry;
  });
}

export function mapOriginalToLocal(origMs: number, timeMap: TimeMapEntry[]): number | null {
  for (const entry of timeMap) {
    if (origMs >= entry.origStartMs && origMs <= entry.origEndMs) {
      return entry.localStartMs + (origMs - entry.origStartMs);
    }
  }
  return null;
}

function formatSrtTime(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3_600_000);
  const minutes = Math.floor((clamped % 3_600_000) / 60_000);
  const seconds = Math.floor((clamped % 60_000) / 1000);
  const millis = clamped % 1000;
  return (
    String(hours).padStart(2, '0') +
    ':' +
    String(minutes).padStart(2, '0') +
    ':' +
    String(seconds).padStart(2, '0') +
    ',' +
    String(millis).padStart(3, '0')
  );
}

export function remapSrtToLocalTimeline(srt: string, timeMap: TimeMapEntry[]): string {
  const cues = parseSrtCuesRobust(srt);
  const lines: string[] = [];
  let index = 1;
  for (const cue of cues) {
    const start = mapOriginalToLocal(Math.round(cue.startSec * 1000), timeMap);
    const end = mapOriginalToLocal(Math.round(cue.endSec * 1000), timeMap);
    if (start == null || end == null || end <= start) continue;
    lines.push(String(index++), formatSrtTime(start) + ' --> ' + formatSrtTime(end), cue.text, '');
  }
  return lines.join('\n');
}

export function parseAcceptRanges(headers: Headers | Record<string, string | undefined>, status: number): boolean {
  const get = (name: string) => {
    if (typeof (headers as Headers).get === 'function') return (headers as Headers).get(name) || '';
    const record = headers as Record<string, string | undefined>;
    return record[name] || record[name.toLowerCase()] || '';
  };
  if (status === 206) return true;
  return /bytes/i.test(get('accept-ranges')) || /bytes/i.test(get('content-range'));
}

export async function probeHttpRangeSupport(
  url: string,
  headers: Record<string, string> = {},
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { ...headers, Range: 'bytes=0-1' },
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });
    const ok = parseAcceptRanges(response.headers, response.status);
    await response.body?.cancel().catch(() => {});
    return ok;
  } catch {
    return false;
  }
}

export async function probeFfmpegSeek(
  inputArgs: string[],
  durationSec: number,
  signal: AbortSignal,
): Promise<boolean> {
  const seekAt = Math.max(1, Math.min(durationSec * 0.35, Math.max(1, durationSec - 2)));
  try {
    await ffmpeg(
      ['-v', 'error', '-ss', String(seekAt), ...inputArgs, '-t', '0.35', '-an', '-f', 'null', '-'],
      signal,
    );
    return true;
  } catch {
    signal.throwIfAborted();
    return false;
  }
}

export async function probeSeekCapability(options: {
  url: string;
  inputArgs: string[];
  durationSec: number;
  signal: AbortSignal;
  fetchImpl?: typeof fetch;
  headerMap?: Record<string, string>;
}): Promise<SeekProbeResult> {
  const httpRange = /^https?:/i.test(options.url)
    ? await probeHttpRangeSupport(options.url, options.headerMap, options.fetchImpl)
    : false;
  if (httpRange) return { seekable: true, httpRange: true, rangeSupported: true, method: 'http-range' };
  // HLS playlists seek by segment. A progressive HTTP file without Range would
  // re-download from the start for every window, so those mirrors stay sequential.
  if (/^https?:/i.test(options.url) && !isHlsPlaylistUrl(options.url)) {
    return { seekable: false, httpRange: false, rangeSupported: false, method: 'sequential' };
  }
  const ffmpegSeek = await probeFfmpegSeek(options.inputArgs, options.durationSec, options.signal);
  if (ffmpegSeek) return { seekable: true, httpRange: false, rangeSupported: false, method: 'ffmpeg-seek' };
  return { seekable: false, httpRange: false, rangeSupported: false, method: 'sequential' };
}

export function mirrorAllowsSelectiveFetch(probe: {
  seekable?: boolean;
  httpRange?: boolean;
  rangeSupported?: boolean;
  url?: string;
}): boolean {
  if (probe.rangeSupported || probe.httpRange) return true;
  if (probe.url && /^https?:/i.test(probe.url) && !isHlsPlaylistUrl(probe.url)) return false;
  return Boolean(probe.seekable);
}

export function isHlsPlaylistUrl(url: string): boolean {
  return /(?:\.m3u8(?:$|[?#])|\/hls-proxy\/|\/api\/hls-proxy\/)/i.test(url);
}

export function rankMirrorsBySeekability<
  T extends { seekable: boolean; priority: number; rangeSupported?: boolean; httpRange?: boolean },
>(mirrors: T[]): T[] {
  const rangeScore = (mirror: T) => {
    if (mirror.rangeSupported || mirror.httpRange) return 2;
    if (mirror.seekable) return 1;
    return 0;
  };
  return mirrors.slice().sort((a, b) => rangeScore(b) - rangeScore(a) || a.priority - b.priority);
}

export function discardNonSeekableMirrors<T extends { seekable: boolean; rangeSupported?: boolean; httpRange?: boolean }>(
  mirrors: T[],
): T[] {
  const seekable = mirrors.filter((mirror) => mirror.rangeSupported || mirror.httpRange || mirror.seekable);
  return seekable.length ? seekable : mirrors;
}

function withHttpReconnect(args: string[]): string[] {
  if (!args.some((arg) => /^https?:\/\//i.test(arg)) || args.includes('-reconnect')) return args;
  const inputAt = args.lastIndexOf('-i');
  if (inputAt < 0) return args;
  return [
    ...args.slice(0, inputAt),
    '-reconnect',
    '1',
    '-reconnect_streamed',
    '1',
    '-reconnect_delay_max',
    '4',
    ...args.slice(inputAt),
  ];
}

export async function downloadSelectiveWindows(options: {
  inputArgs: string[];
  windows: TimeWindow[];
  videoIndex: number;
  audioIndex: number;
  workDir: string;
  outputPath: string;
  signal: AbortSignal;
  report?: (message: string, progress: number) => void;
  provider?: string;
  refreshInputArgs?: () => Promise<string[]>;
}): Promise<{ durationMs: number; timeMap: TimeMapEntry[] }> {
  const { mkdir, writeFile, rm } = await import('node:fs/promises');
  const { join } = await import('node:path');
  await mkdir(options.workDir, { recursive: true });
  const parts: string[] = [];
  let inputArgs = withHttpReconnect(options.inputArgs);
  try {
    for (const [index, window] of options.windows.entries()) {
      options.signal.throwIfAborted();
      const part = join(options.workDir, `win-${index}.mkv`);
      options.report?.(
        (options.provider || 'Fuente') +
          ' · Descarga selectiva ' +
          (index + 1) +
          '/' +
          options.windows.length,
        4 + Math.floor((4 * index) / Math.max(1, options.windows.length)),
      );
      let lastError: unknown;
      for (let attempt = 1; attempt <= 3; attempt++) {
        options.signal.throwIfAborted();
        try {
          await ffmpeg(
            [
              '-v',
              'error',
              '-ss',
              String(window.startMs / 1000),
              ...inputArgs,
              '-t',
              String((window.endMs - window.startMs) / 1000),
              '-map',
              '0:' + options.videoIndex,
              '-map',
              '0:' + options.audioIndex,
              '-c:v',
              'libx264',
              '-preset',
              'ultrafast',
              '-c:a',
              'aac',
              '-avoid_negative_ts',
              'make_zero',
              part,
            ],
            options.signal,
          );
          lastError = undefined;
          break;
        } catch (error) {
          options.signal.throwIfAborted();
          lastError = error;
          await rm(part, { force: true }).catch(() => {});
          if (attempt === 3) break;
          if (options.refreshInputArgs) {
            inputArgs = withHttpReconnect(await options.refreshInputArgs());
          }
        }
      }
      if (lastError) throw lastError;
      parts.push(part);
    }
    const listPath = join(options.workDir, 'concat.txt');
    await writeFile(listPath, parts.map((part) => "file '" + part.replace(/'/g, "'\\''") + "'").join('\n'));
    await ffmpeg(
      ['-v', 'error', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', options.outputPath],
      options.signal,
    );
    const durationMs = options.windows.reduce((sum, window) => sum + (window.endMs - window.startMs), 0);
    return { durationMs, timeMap: buildTimeMap(options.windows) };
  } finally {
    await Promise.all(parts.map((part) => rm(part, { force: true }).catch(() => {})));
  }
}
