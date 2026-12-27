import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import https from 'https';
import type { IncomingMessage } from 'http';
import { ENV } from '../config/env.ts';
import { FFMPEG_BIN } from '../routes/proxies/proxyUtils.ts';
import { logger } from '../utils/logger.ts';
import type { CineStudioWhisperMode, CineStudioWordTimestamp } from '../../shared/cineStudioTypes.ts';
import {
  extractWavPcm16kMonoForWhisper,
  getWhisperHttpConfig,
  getWhisperQueueSnapshot,
  isMeaningfulSubtitleText,
  markWhisperJobFallbackSrt,
  normalizeWhisperLanguageCode,
  probeWhisperHttpAvailability,
  selectBestVoiceAudioStreamIndex,
  transcribeWavViaWhisperHttp,
  type WhisperHttpHealthStatus,
  type WhisperQueueSnapshot,
} from './whisperHttpService.ts';

export type CineStudioCaptionSource =
  | 'whisper_http'
  | 'whisper_cpp'
  | 'ffmpeg_whisper'
  | 'srt_aligned'
  | 'audio_onset_fallback'
  | 'tts_word_boundary'
  | 'cloud_stt';

export interface AudioSpeechWindow {
  startSec: number;
  endSec: number;
}

export interface ClipDialogueAssCue {
  startSec: number;
  endSec: number;
  text: string;
  words?: CineStudioWordTimestamp[];
  isClipDialogue?: boolean;
}

export interface WhisperModelOption {
  id: 'base-q5_1' | 'small-q5_1' | 'large-v3-turbo-q5_0';
  fileName: string;
  label: string;
  approxSizeMb: number;
  recommended: boolean;
  url: string;
}

export const WHISPER_MODELS_ALLOWLIST: readonly WhisperModelOption[] = [
  {
    id: 'base-q5_1',
    fileName: 'ggml-base-q5_1.bin',
    label: 'Whisper Base (q5_1) · Rápido en CPU',
    approxSizeMb: 60,
    recommended: true,
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin',
  },
  {
    id: 'small-q5_1',
    fileName: 'ggml-small-q5_1.bin',
    label: 'Whisper Small (q5_1) · Mayor precisión ES/EN',
    approxSizeMb: 190,
    recommended: false,
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin',
  },
  {
    id: 'large-v3-turbo-q5_0',
    fileName: 'ggml-large-v3-turbo-q5_0.bin',
    label: 'Whisper Large v3 Turbo (q5_0) · Máxima calidad (CPU/RAM alta)',
    approxSizeMb: 574,
    recommended: false,
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin',
  },
] as const;

const SAFE_PRIORITY_ORDER = [
  'ggml-small-q5_1.bin',
  'ggml-small-q5_0.bin',
  'ggml-small.bin',
  'ggml-base-q5_1.bin',
  'ggml-base-q5_0.bin',
  'ggml-base.bin',
  'ggml-tiny-q5_1.bin',
  'ggml-tiny.bin',
  'ggml-medium-q5_0.bin',
  'ggml-medium.bin',
  'ggml-large-v3-turbo-q5_0.bin',
  'ggml-large-v3-turbo.bin',
  'ggml-large-v3-q5_0.bin',
];

const HIGH_MEM_PRIORITY_ORDER = [
  'ggml-large-v3-turbo-q5_0.bin',
  'ggml-large-v3-turbo.bin',
  'ggml-large-v3-q5_0.bin',
  'ggml-medium-q5_0.bin',
  'ggml-medium.bin',
  ...SAFE_PRIORITY_ORDER,
];

const ALLOWED_HF_REDIRECT_HOSTS = [
  'huggingface.co',
  '.huggingface.co',
  '.hf.co',
];

const MIN_DISK_HEADROOM_BYTES = 250 * 1024 * 1024;
const HIGH_RAM_MODEL_THRESHOLD_BYTES = 3.5 * 1024 * 1024 * 1024;
const MAX_SINGLE_WORD_DURATION_SEC = 1.6;
const FFMPEG_FILTER_PROBE_NEGATIVE_TTL_MS = 60_000;

const WHISPER_HALLUCINATION_PATTERNS = [
  /^\[.*\]$/,
  /^\(.*\)$/,
  /^♪+$/,
  /subt[ií]tulos?\s+(realizados|creados|hechos)\s+por/i,
  /amara\.org/i,
  /gracias\s+por\s+ver/i,
  /suscr[ií]bete/i,
  /blank[_\s]?audio/i,
  /^music$/i,
  /^m[uú]sica$/i,
  /^applause$/i,
  /^aplausos$/i,
  /^silence$/i,
  /^silencio$/i,
];

export interface WhisperCppJsonToken {
  text?: string;
  timestamps?: { from?: string; to?: string };
  offsets?: { from?: number; to?: number };
  p?: number;
}

export interface WhisperCppJsonSegment {
  text?: string;
  timestamps?: { from?: string; to?: string };
  offsets?: { from?: number; to?: number };
  tokens?: WhisperCppJsonToken[];
}

export interface WhisperCppJsonOutput {
  transcription?: WhisperCppJsonSegment[];
}

export class WhisperDownloadConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WhisperDownloadConflictError';
  }
}

export class WhisperDiskSpaceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WhisperDiskSpaceError';
  }
}

const inFlightModelDownloads = new Map<string, Promise<{ ok: boolean; modelName: string; modelPath: string; sizeBytes: number }>>();

export function getWhisperModelsDir(): string {
  return path.join(ENV.dataDir, 'whisper');
}

export function isAllowedHuggingFaceRedirectHost(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_HF_REDIRECT_HOSTS.some((entry) =>
      entry.startsWith('.') ? host.endsWith(entry) : host === entry
    );
  } catch {
    return false;
  }
}

export function escapeFfmpegFilterGraphValue(rawPath: string): string {
  return rawPath
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/\s/g, '\\ ');
}

export function selectBestWhisperModelFile(
  fileNames: readonly string[],
  opts?: { allowLargeModels?: boolean }
): string | null {
  const candidates = fileNames.filter(
    (name) => /^ggml-[a-zA-Z0-9._-]+\.bin$/i.test(name) && !name.endsWith('.tmp')
  );
  if (candidates.length === 0) return null;
  const allowLarge =
    opts?.allowLargeModels ??
    (process.env.WHISPER_ALLOW_LARGE === '1' || os.freemem() >= HIGH_RAM_MODEL_THRESHOLD_BYTES);
  const priority = allowLarge ? HIGH_MEM_PRIORITY_ORDER : SAFE_PRIORITY_ORDER;
  for (const preferred of priority) {
    const match = candidates.find((c) => c.toLowerCase() === preferred);
    if (match) return match;
  }
  return [...candidates].sort()[0] ?? null;
}

function isWhisperHallucinationText(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (/^[\s♪♫★☆\-–—.,!?;:¡¿"'()]+$/.test(trimmed)) return true;
  for (const pat of WHISPER_HALLUCINATION_PATTERNS) {
    if (pat.test(trimmed)) return true;
  }
  return false;
}

export function sanitizeCaptionTokenText(raw: string): string {
  return raw
    .replace(/<[^>]{1,64}>/g, '')
    .replace(/\{\\[^}]{1,48}\}/g, '')
    .replace(/\[_?(?:TT|BEG|EOT|BLANK_AUDIO|MUSIC|SILENCE|APPLAUSE|M[UÚ]SICA|RISAS|LAUGHTER)[^\]]*\]/gi, '')
    .replace(/[♪♫]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function mergePunctuationIntoWords(
  words: readonly CineStudioWordTimestamp[]
): CineStudioWordTimestamp[] {
  const merged: CineStudioWordTimestamp[] = [];
  let pendingLeading = '';
  let pendingLeadingStartSec: number | null = null;

  for (const w of words) {
    const text = w.text.trim();
    if (!text) continue;
    // Opening punctuation (¿, ¡) attaches forward to the next spoken word
    if (/^[¿¡"'(\[]+$/.test(text)) {
      if (pendingLeadingStartSec === null) pendingLeadingStartSec = w.startSec;
      pendingLeading += text;
      continue;
    }
    // Closing punctuation (.,!?;:) attaches backward to the previous word
    if (/^[.,!?;:…)"'\]]+$/.test(text)) {
      const prev = merged[merged.length - 1];
      if (prev) {
        prev.text = `${prev.text}${text}`;
        prev.endSec = Math.max(prev.endSec, w.endSec);
      }
      continue;
    }
    const startSec =
      pendingLeadingStartSec !== null &&
      w.startSec - pendingLeadingStartSec >= 0 &&
      w.startSec - pendingLeadingStartSec <= 0.25
        ? pendingLeadingStartSec
        : w.startSec;
    merged.push({
      text: `${pendingLeading}${text}`,
      startSec,
      endSec: w.endSec,
    });
    pendingLeading = '';
    pendingLeadingStartSec = null;
  }

  return merged;
}

export function filterRepetitiveWhisperHallucinations(
  words: readonly CineStudioWordTimestamp[]
): CineStudioWordTimestamp[] {
  if (words.length < 4) return [...words];
  const out: CineStudioWordTimestamp[] = [];
  let streakText = '';
  let streakCount = 0;
  for (const w of words) {
    const norm = w.text.toLowerCase().replace(/[^a-z0-9áéíóúüñ]/g, '');
    if (norm && norm === streakText) {
      streakCount += 1;
      if (streakCount >= 4) continue;
    } else {
      streakText = norm;
      streakCount = 1;
    }
    out.push(w);
  }
  return out;
}

function parseSrtTimeToSec(ts: string): number | null {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/.exec(ts.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const s = Number(m[3]);
  const msRaw = m[4];
  const ms = Number(msRaw.padEnd(3, '0').slice(0, 3));
  if (!Number.isFinite(h) || !Number.isFinite(min) || !Number.isFinite(s) || !Number.isFinite(ms)) {
    return null;
  }
  return h * 3600 + min * 60 + s + ms / 1000;
}

function enforceMonotonicWordTimes(
  words: readonly CineStudioWordTimestamp[],
  maxDur: number
): CineStudioWordTimestamp[] {
  const out: CineStudioWordTimestamp[] = [];
  let prevEnd = 0;
  for (const w of words) {
    const text = w.text.trim();
    if (!text) continue;
    const rawStart = Number.isFinite(w.startSec) ? w.startSec : prevEnd;
    const startSec = Number(Math.max(prevEnd, Math.min(maxDur - 0.08, rawStart)).toFixed(3));
    if (startSec >= maxDur - 0.05) break;
    const rawEnd = Number.isFinite(w.endSec) ? w.endSec : startSec + 0.14;
    const cappedEnd = Math.min(rawEnd, startSec + MAX_SINGLE_WORD_DURATION_SEC);
    const endSec = Number(
      Math.max(startSec + 0.05, Math.min(maxDur - 0.02, Math.max(cappedEnd, startSec + 0.06))).toFixed(3)
    );
    out.push({ text, startSec, endSec });
    prevEnd = Math.min(maxDur - 0.05, endSec);
  }
  return out;
}

/**
 * Merges whisper.cpp `-ojf` BPE tokens into clean, monotonic word-level timestamps
 * scaled to the rendered clip timeline (accounting for playbackRate and clip duration).
 */
export function parseWhisperCppJsonTokens(
  rawJson: unknown,
  opts: { clipDurSec: number; playbackRate?: number }
): CineStudioWordTimestamp[] {
  const rate =
    typeof opts.playbackRate === 'number' && Number.isFinite(opts.playbackRate) && opts.playbackRate > 0.25
      ? opts.playbackRate
      : 1.0;
  const maxDur = Math.max(0.5, opts.clipDurSec);
  const data = (rawJson ?? {}) as WhisperCppJsonOutput;
  const segments = Array.isArray(data.transcription) ? data.transcription : [];
  const words: CineStudioWordTimestamp[] = [];

  for (const seg of segments) {
    if (!seg || typeof seg !== 'object') continue;
    const segText = sanitizeCaptionTokenText(String(seg.text || ''));
    if (isWhisperHallucinationText(segText)) continue;

    const tokens = Array.isArray(seg.tokens) ? seg.tokens : [];
    const usableTokens = tokens.filter((t) => {
      if (!t || typeof t !== 'object') return false;
      const txt = String(t.text || '');
      if (!txt || /^\[_[^\]]+\]$/.test(txt.trim())) return false;
      if (typeof t.p === 'number' && Number.isFinite(t.p) && t.p < 0.04) return false;
      return true;
    });

    if (usableTokens.length > 0) {
      let currentWord = '';
      let wordStartMs: number | null = null;
      let wordEndMs = 0;

      const flushWord = (): void => {
        const cleaned = sanitizeCaptionTokenText(currentWord);
        if (!cleaned || wordStartMs === null) {
          currentWord = '';
          wordStartMs = null;
          return;
        }
        const rawStart = Math.max(0, wordStartMs / 1000 / rate);
        const rawEnd = Math.max(rawStart + 0.08, wordEndMs / 1000 / rate);
        if (rawStart >= maxDur - 0.04) {
          currentWord = '';
          wordStartMs = null;
          return;
        }
        const startSec = Number(Math.max(0, Math.min(maxDur - 0.08, rawStart)).toFixed(3));
        const endSec = Number(Math.max(startSec + 0.06, Math.min(maxDur - 0.02, rawEnd)).toFixed(3));
        words.push({ text: cleaned, startSec, endSec });
        currentWord = '';
        wordStartMs = null;
      };

      for (const tok of usableTokens) {
        const rawTok = String(tok.text || '');
        const cleanedTok = rawTok.replace(/[♪♫]+/g, '');
        if (!cleanedTok) continue;
        const startsNewWord = /^\s/.test(cleanedTok) && currentWord.length > 0;
        const piece = cleanedTok.replace(/^\s+/, '');
        if (!piece) {
          flushWord();
          continue;
        }
        const fromMs =
          typeof tok.offsets?.from === 'number' && Number.isFinite(tok.offsets.from)
            ? tok.offsets.from
            : typeof tok.timestamps?.from === 'string'
              ? (parseSrtTimeToSec(tok.timestamps.from) ?? 0) * 1000
              : null;
        const toMs =
          typeof tok.offsets?.to === 'number' && Number.isFinite(tok.offsets.to)
            ? tok.offsets.to
            : typeof tok.timestamps?.to === 'string'
              ? (parseSrtTimeToSec(tok.timestamps.to) ?? 0) * 1000
              : fromMs !== null
                ? fromMs + 140
                : null;

        if (startsNewWord) {
          flushWord();
        }
        if (wordStartMs === null && fromMs !== null) {
          wordStartMs = fromMs;
        }
        if (toMs !== null) {
          wordEndMs = Math.max(wordEndMs, toMs);
        } else if (wordStartMs !== null) {
          wordEndMs = Math.max(wordEndMs, wordStartMs + 120);
        }
        currentWord += piece;
      }
      flushWord();
      continue;
    }

    const segFromSec =
      typeof seg.offsets?.from === 'number' && Number.isFinite(seg.offsets.from)
        ? seg.offsets.from / 1000 / rate
        : typeof seg.timestamps?.from === 'string'
          ? (parseSrtTimeToSec(seg.timestamps.from) ?? 0) / rate
          : 0;
    const segToSec =
      typeof seg.offsets?.to === 'number' && Number.isFinite(seg.offsets.to)
        ? seg.offsets.to / 1000 / rate
        : typeof seg.timestamps?.to === 'string'
          ? (parseSrtTimeToSec(seg.timestamps.to) ?? segFromSec + 1.5) / rate
          : segFromSec + 1.5;
    const segTokens = segText.split(/\s+/).filter(Boolean);
    const clampedStart = Math.max(0, Math.min(maxDur - 0.12, segFromSec));
    const clampedEnd = Math.max(clampedStart + 0.25, Math.min(maxDur - 0.04, segToSec));
    words.push(...distributeWordsAcrossWindow(segTokens, clampedStart, clampedEnd));
  }

  const merged = mergePunctuationIntoWords(words).filter((w) => !isWhisperHallucinationText(w.text));
  const filtered = filterRepetitiveWhisperHallucinations(merged);
  return enforceMonotonicWordTimes(filtered, maxDur);
}

/**
 * Parses SRT output produced by FFmpeg >= 8.0 `whisper` filter into word-level timestamps.
 */
export function parseFfmpegWhisperSrt(
  srtText: string,
  opts: { clipDurSec: number; playbackRate?: number }
): CineStudioWordTimestamp[] {
  const rate =
    typeof opts.playbackRate === 'number' && Number.isFinite(opts.playbackRate) && opts.playbackRate > 0.25
      ? opts.playbackRate
      : 1.0;
  const maxDur = Math.max(0.5, opts.clipDurSec);
  const blocks = srtText.replace(/\r\n/g, '\n').split(/\n{2,}/);
  const words: CineStudioWordTimestamp[] = [];

  for (const block of blocks) {
    const lines = block.trim().split('\n').map((l) => l.trim()).filter(Boolean);
    const tsIdx = lines.findIndex((l) => l.includes('-->'));
    if (tsIdx === -1) continue;
    const parts = lines[tsIdx].split('-->');
    if (parts.length < 2) continue;
    const startRaw = parseSrtTimeToSec(parts[0]);
    const endRaw = parseSrtTimeToSec(parts[1]);
    if (startRaw === null || endRaw === null || endRaw <= startRaw) continue;
    const text = sanitizeCaptionTokenText(lines.slice(tsIdx + 1).join(' '));
    if (!text || isWhisperHallucinationText(text)) continue;
    const startSec = Math.max(0, Math.min(maxDur - 0.12, startRaw / rate));
    const endSec = Math.max(startSec + 0.2, Math.min(maxDur - 0.04, endRaw / rate));
    const tokens = text.split(/\s+/).filter(Boolean);
    words.push(...distributeWordsAcrossWindow(tokens, startSec, endSec));
  }

  const merged = mergePunctuationIntoWords(words);
  const filtered = filterRepetitiveWhisperHallucinations(merged);
  return enforceMonotonicWordTimes(filtered, maxDur);
}

/**
 * Parses `ffmpeg -af silencedetect` stderr logs into active spoken speech intervals.
 */
export function parseSilenceDetectWindows(
  stderrText: string,
  totalDurSec: number,
  opts?: { minSpeechSec?: number; mergeGapSec?: number }
): AudioSpeechWindow[] {
  const dur = Math.max(0.2, totalDurSec);
  const minSpeechSec = opts?.minSpeechSec ?? 0.1;
  const mergeGapSec = opts?.mergeGapSec ?? 0.16;

  interface SilenceRange {
    start: number;
    end: number;
  }

  const silences: SilenceRange[] = [];
  let openStart: number | null = null;
  const re = /silence_(start|end):\s*([0-9]+(?:\.[0-9]+)?)/g;
  let match = re.exec(stderrText);
  while (match !== null) {
    const kind = match[1];
    const sec = Number.parseFloat(match[2]);
    if (Number.isFinite(sec) && sec >= 0) {
      if (kind === 'start') {
        if (openStart !== null && sec > openStart + 0.05) {
          silences.push({ start: openStart, end: Math.min(dur, sec) });
        }
        openStart = Math.max(0, Math.min(dur, sec));
      } else if (kind === 'end') {
        const start = openStart ?? 0;
        const end = Math.max(start, Math.min(dur, sec));
        if (end - start > 0.02) silences.push({ start, end });
        openStart = null;
      }
    }
    match = re.exec(stderrText);
  }
  if (openStart !== null && openStart < dur) {
    silences.push({ start: openStart, end: dur });
  }

  if (silences.length === 0) {
    return [{ startSec: 0, endSec: Number(dur.toFixed(3)) }];
  }

  silences.sort((a, b) => a.start - b.start);

  const rawSpeech: AudioSpeechWindow[] = [];
  let cursor = 0;
  for (const s of silences) {
    if (s.start > cursor + 0.02) {
      rawSpeech.push({ startSec: cursor, endSec: s.start });
    }
    cursor = Math.max(cursor, s.end);
  }
  if (cursor < dur - 0.02) {
    rawSpeech.push({ startSec: cursor, endSec: dur });
  }

  const merged: AudioSpeechWindow[] = [];
  for (const win of rawSpeech) {
    const prev = merged[merged.length - 1];
    if (prev && win.startSec - prev.endSec <= mergeGapSec) {
      prev.endSec = win.endSec;
    } else {
      merged.push({ ...win });
    }
  }

  const filtered = merged
    .filter((w) => w.endSec - w.startSec >= minSpeechSec)
    .map((w) => ({
      startSec: Number(Math.max(0, w.startSec).toFixed(3)),
      endSec: Number(Math.min(dur, w.endSec).toFixed(3)),
    }));

  return filtered.length > 0 ? filtered : [];
}

function distributeWordsAcrossWindow(
  tokens: readonly string[],
  startSec: number,
  endSec: number
): CineStudioWordTimestamp[] {
  if (tokens.length === 0) return [];
  const span = Math.max(0.18, endSec - startSec);
  const weights = tokens.map((t) => Math.max(2, t.replace(/[^a-zA-Z0-9áéíóúüñÁÉÍÓÚÜÑ]/g, '').length));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || tokens.length;
  const out: CineStudioWordTimestamp[] = [];
  let cur = startSec;
  for (let i = 0; i < tokens.length; i += 1) {
    const wDur = (weights[i] / totalWeight) * span;
    const next = i === tokens.length - 1 ? endSec : Math.min(endSec, cur + wDur);
    out.push({
      text: tokens[i],
      startSec: Number(cur.toFixed(3)),
      endSec: Number(Math.max(cur + 0.05, next).toFixed(3)),
    });
    cur = next;
  }
  return out;
}

/**
 * Aligns words proportionally strictly onto active speech intervals detected from the audio track,
 * preventing captions from lingering across intro silence or long dramatic pauses.
 */
export function alignWordsToSpeechWindows(
  text: string,
  speechWindows: readonly AudioSpeechWindow[],
  clipDurSec: number
): CineStudioWordTimestamp[] {
  const cleaned = sanitizeCaptionTokenText(text);
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const maxDur = Math.max(0.5, clipDurSec);
  const windows =
    speechWindows.length > 0
      ? speechWindows.filter((w) => w.endSec > w.startSec + 0.04)
      : [{ startSec: 0.05, endSec: Math.max(0.5, maxDur - 0.08) }];
  if (windows.length === 0) {
    return distributeWordsAcrossWindow(tokens, 0.05, Math.max(0.5, maxDur - 0.08));
  }

  const totalSpeech = windows.reduce((sum, w) => sum + (w.endSec - w.startSec), 0);
  if (totalSpeech < 0.2) {
    return distributeWordsAcrossWindow(tokens, windows[0].startSec, Math.max(windows[0].startSec + 0.4, maxDur - 0.08));
  }

  const mapSpeechPosToSec = (speechOffset: number): number => {
    let rem = Math.max(0, Math.min(totalSpeech, speechOffset));
    for (const w of windows) {
      const span = w.endSec - w.startSec;
      if (rem <= span) return w.startSec + rem;
      rem -= span;
    }
    return windows[windows.length - 1].endSec;
  };

  const weights = tokens.map((t) => Math.max(2, t.replace(/[^a-zA-Z0-9áéíóúüñÁÉÍÓÚÜÑ]/g, '').length));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || tokens.length;
  const words: CineStudioWordTimestamp[] = [];
  let accumWeight = 0;

  for (let i = 0; i < tokens.length; i += 1) {
    const startSpeech = (accumWeight / totalWeight) * totalSpeech;
    accumWeight += weights[i];
    const endSpeech = (accumWeight / totalWeight) * totalSpeech;
    const startSec = mapSpeechPosToSec(startSpeech);
    const endSec = Math.max(startSec + 0.06, mapSpeechPosToSec(endSpeech));
    words.push({
      text: tokens[i],
      startSec: Number(Math.max(0, Math.min(maxDur - 0.08, startSec)).toFixed(3)),
      endSec: Number(Math.max(startSec + 0.06, Math.min(maxDur - 0.02, endSec)).toFixed(3)),
    });
  }

  return enforceMonotonicWordTimes(mergePunctuationIntoWords(words), maxDur);
}

/**
 * Groups word-level timestamps into punchy viral dialogue chunks (2-4 words) for ASS karaoke rendering.
 */
export function buildDialogueCuesFromWords(
  words: readonly CineStudioWordTimestamp[],
  opts?: { maxWordsPerChunk?: number; maxCharsPerChunk?: number }
): ClipDialogueAssCue[] {
  const maxWords = Math.max(1, Math.min(5, Math.floor(opts?.maxWordsPerChunk ?? 3)));
  const maxChars = Math.max(12, Math.min(38, Math.floor(opts?.maxCharsPerChunk ?? 26)));
  if (words.length === 0) return [];

  const cues: ClipDialogueAssCue[] = [];
  let i = 0;
  while (i < words.length) {
    const slice: CineStudioWordTimestamp[] = [words[i]];
    let curChars = words[i].text.length;
    let j = i + 1;

    while (j < words.length && slice.length < maxWords) {
      const prev = slice[slice.length - 1];
      const candidate = words[j];
      const gap = candidate.startSec - prev.endSec;
      const endsSentence = /[.!?…]$/.test(prev.text);
      const nextChars = curChars + 1 + candidate.text.length;
      if (gap > 0.55 || endsSentence || nextChars > maxChars) break;
      slice.push(candidate);
      curChars = nextChars;
      j += 1;
    }

    const startSec = slice[0].startSec;
    const nextStart = words[j]?.startSec ?? Infinity;
    const naturalEnd = Math.max(slice[slice.length - 1].endSec, startSec + 0.16);
    const endSec = Number(Math.min(nextStart, naturalEnd).toFixed(3));
    if (endSec > startSec + 0.04) {
      cues.push({
        startSec: Number(startSec.toFixed(3)),
        endSec,
        text: slice.map((w) => w.text).join(' '),
        words: slice,
        isClipDialogue: true,
      });
    }
    i = j;
  }

  return cues;
}

/**
 * Recovers multi-second uncovered spans where real `silencedetect` speech is active
 * but Whisper returned zero words (e.g. overlapping SFX/music or decoder skip).
 * Strictly splices only SRT words whose window falls inside the missing active-speech gap.
 */
export function fillWhisperSpeechGapsWithSrtCues(opts: {
  whisperWords: readonly CineStudioWordTimestamp[];
  srtCues: readonly ClipDialogueAssCue[];
  speechWindows: readonly AudioSpeechWindow[];
  clipDurSec: number;
  minGapSec?: number;
  minActiveSpeechInGapSec?: number;
  censorFn?: (text: string) => string;
}): { words: CineStudioWordTimestamp[]; recoveredCount: number } {
  const minGapSec = opts.minGapSec ?? 1.8;
  const minActiveSpeechSec = opts.minActiveSpeechInGapSec ?? 1.0;
  const censor = opts.censorFn ?? ((t: string) => t);
  const safeDur = Math.max(0.5, opts.clipDurSec);
  const meaningfulSrt = opts.srtCues.filter((c) => isMeaningfulSubtitleText(c.text));

  if (meaningfulSrt.length === 0 || opts.speechWindows.length === 0) {
    return { words: [...opts.whisperWords], recoveredCount: 0 };
  }

  // Build uncovered gaps inside [0, safeDur]
  const gaps: Array<{ startSec: number; endSec: number }> = [];
  let cursor = 0;
  for (const w of opts.whisperWords) {
    if (w.startSec - cursor >= minGapSec) {
      gaps.push({ startSec: cursor, endSec: w.startSec });
    }
    cursor = Math.max(cursor, w.endSec);
  }
  if (safeDur - cursor >= minGapSec) {
    gaps.push({ startSec: cursor, endSec: safeDur });
  }
  if (gaps.length === 0) {
    return { words: [...opts.whisperWords], recoveredCount: 0 };
  }

  const recovered: CineStudioWordTimestamp[] = [];
  for (const gap of gaps) {
    const padStart = gap.startSec + 0.08;
    const padEnd = gap.endSec - 0.08;
    if (padEnd <= padStart + 0.4) continue;

    const activeInside = opts.speechWindows
      .map((sw) => ({
        startSec: Math.max(padStart, sw.startSec),
        endSec: Math.min(padEnd, sw.endSec),
      }))
      .filter((sw) => sw.endSec - sw.startSec >= 0.08);
    const activeDur = activeInside.reduce((sum, sw) => sum + (sw.endSec - sw.startSec), 0);
    if (activeDur < minActiveSpeechSec) continue;

    const gapCues = meaningfulSrt.filter(
      (c) => c.endSec > padStart + 0.12 && c.startSec < padEnd - 0.12
    );
    if (gapCues.length === 0) continue;

    const combinedText = sanitizeCaptionTokenText(
      gapCues.map((c) => censor(c.text)).join(' ')
    );
    if (!isMeaningfulSubtitleText(combinedText)) continue;

    const aligned = alignWordsToSpeechWindows(combinedText, activeInside, safeDur)
      .filter((w) => w.startSec >= padStart - 0.02 && w.endSec <= padEnd + 0.02 && isMeaningfulSubtitleText(w.text));
    if (aligned.length > 0) {
      recovered.push(...aligned);
    }
  }

  if (recovered.length === 0) {
    return { words: [...opts.whisperWords], recoveredCount: 0 };
  }

  const merged = [...opts.whisperWords, ...recovered].sort((a, b) => a.startSec - b.startSec);
  const monotonic = enforceMonotonicWordTimes(mergePunctuationIntoWords(merged), safeDur);
  return { words: monotonic, recoveredCount: recovered.length };
}

let cachedFfmpegWhisperSupport: boolean | null = null;
let cachedFfmpegWhisperCheckedAt = 0;

export function clearWhisperProbeCacheForTest(): void {
  cachedFfmpegWhisperSupport = null;
  cachedFfmpegWhisperCheckedAt = 0;
}

async function checkFfmpegWhisperFilterSupport(): Promise<boolean> {
  if (cachedFfmpegWhisperSupport === true) return true;
  if (
    cachedFfmpegWhisperSupport === false &&
    Date.now() - cachedFfmpegWhisperCheckedAt < FFMPEG_FILTER_PROBE_NEGATIVE_TTL_MS
  ) {
    return false;
  }
  return new Promise((resolve) => {
    execFile(FFMPEG_BIN, ['-hide_banner', '-filters'], { timeout: 3500 }, (err, stdout, stderr) => {
      if (err) {
        cachedFfmpegWhisperSupport = false;
        cachedFfmpegWhisperCheckedAt = Date.now() - FFMPEG_FILTER_PROBE_NEGATIVE_TTL_MS + 10_000;
        resolve(false);
        return;
      }
      const combined = `${String(stdout || '')}\n${String(stderr || '')}`;
      const supported = /\bwhisper\b/.test(combined);
      cachedFfmpegWhisperSupport = supported;
      cachedFfmpegWhisperCheckedAt = Date.now();
      resolve(supported);
    });
  });
}

function findWhisperCppBinary(): string | null {
  const envBin = String(process.env.WHISPER_CPP_BIN || '').trim();
  const candidates = [
    envBin,
    '/usr/local/bin/whisper-cli',
    '/usr/bin/whisper-cli',
    '/app/bin/whisper-cli',
    '/usr/local/bin/whisper',
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      }
    } catch {
      // continue checking other candidates
    }
  }
  return null;
}

function findInstalledWhisperModel(): { modelPath: string; modelName: string } | null {
  const envModel = String(process.env.WHISPER_MODEL_PATH || '').trim();
  if (envModel) {
    try {
      if (fs.existsSync(envModel) && fs.statSync(envModel).size > 10_000_000) {
        return { modelPath: envModel, modelName: path.basename(envModel) };
      }
    } catch {
      // fallback to models dir scan
    }
  }
  const dir = getWhisperModelsDir();
  try {
    if (!fs.existsSync(dir)) return null;
    const files = fs.readdirSync(dir);
    const best = selectBestWhisperModelFile(files);
    if (!best) return null;
    const fullPath = path.join(dir, best);
    if (fs.statSync(fullPath).size > 10_000_000) {
      return { modelPath: fullPath, modelName: best };
    }
  } catch {
    return null;
  }
  return null;
}

export interface TranscriberStatus {
  available: boolean;
  engine: 'whisper_http' | 'whisper_cpp' | 'ffmpeg_whisper' | 'audio_aligner_only';
  binaryFound: boolean;
  binaryPath: string | null;
  modelFound: boolean;
  modelPath: string | null;
  modelName: string | null;
  ffmpegWhisperSupported: boolean;
  modelsDir: string;
  allowlistedModels: readonly WhisperModelOption[];
  installHint: string | null;
  provider?: 'http' | 'local' | 'auto';
  configuredLanguage?: string;
  fallbackPolicy?: 'srt' | 'none';
  httpStatus?: WhisperHttpHealthStatus;
  queue?: WhisperQueueSnapshot;
}

export async function getTranscriberStatus(opts?: {
  forceRefresh?: boolean;
}): Promise<TranscriberStatus> {
  const httpCfg = getWhisperHttpConfig();
  const queue = getWhisperQueueSnapshot();
  const modelsDir = getWhisperModelsDir();

  let httpStatus: WhisperHttpHealthStatus | undefined;
  if (httpCfg.enabled && httpCfg.provider !== 'local') {
    httpStatus = await probeWhisperHttpAvailability({ forceRefresh: opts?.forceRefresh });
    if (httpStatus.reachable) {
      return {
        available: true,
        engine: 'whisper_http',
        binaryFound: false,
        binaryPath: null,
        modelFound: true,
        modelPath: null,
        modelName: httpStatus.model,
        ffmpegWhisperSupported: false,
        modelsDir,
        allowlistedModels: WHISPER_MODELS_ALLOWLIST,
        installHint: null,
        provider: httpCfg.provider,
        configuredLanguage: httpCfg.language,
        fallbackPolicy: httpCfg.fallback,
        httpStatus,
        queue,
      };
    }
  } else {
    httpStatus = await probeWhisperHttpAvailability({ forceRefresh: false });
  }

  const binaryPath = findWhisperCppBinary();
  const model = findInstalledWhisperModel();
  const ffmpegWhisperSupported = await checkFfmpegWhisperFilterSupport();

  if (binaryPath && model && httpCfg.provider !== 'http') {
    return {
      available: true,
      engine: 'whisper_cpp',
      binaryFound: true,
      binaryPath,
      modelFound: true,
      modelPath: model.modelPath,
      modelName: model.modelName,
      ffmpegWhisperSupported,
      modelsDir,
      allowlistedModels: WHISPER_MODELS_ALLOWLIST,
      installHint: null,
      provider: httpCfg.provider,
      configuredLanguage: httpCfg.language,
      fallbackPolicy: httpCfg.fallback,
      httpStatus,
      queue,
    };
  }

  if (ffmpegWhisperSupported && model && httpCfg.provider !== 'http') {
    return {
      available: true,
      engine: 'ffmpeg_whisper',
      binaryFound: Boolean(binaryPath),
      binaryPath,
      modelFound: true,
      modelPath: model.modelPath,
      modelName: model.modelName,
      ffmpegWhisperSupported: true,
      modelsDir,
      allowlistedModels: WHISPER_MODELS_ALLOWLIST,
      installHint: null,
      provider: httpCfg.provider,
      configuredLanguage: httpCfg.language,
      fallbackPolicy: httpCfg.fallback,
      httpStatus,
      queue,
    };
  }

  const installHint =
    httpCfg.enabled && httpStatus && !httpStatus.reachable
      ? `Servicio Whisper HTTP no accesible (${httpStatus.errorReason || 'sin conexión'}). Se usa fallback automático a ${httpCfg.fallback === 'srt' ? 'SRT calibrado' : 'sin fallback'}.`
      : !binaryPath && !ffmpegWhisperSupported
        ? 'Whisper HTTP no está activado o no responde en este entorno. Define WHISPER_ENABLED=true y WHISPER_BASE_URL=http://cinestudio-whisper:8080 en Dokploy.'
        : 'Motor local detectado pero falta un modelo ggml.';

  return {
    available: false,
    engine: 'audio_aligner_only',
    binaryFound: Boolean(binaryPath),
    binaryPath,
    modelFound: Boolean(model),
    modelPath: model?.modelPath ?? null,
    modelName: httpCfg.enabled ? httpCfg.model : (model?.modelName ?? null),
    ffmpegWhisperSupported,
    modelsDir,
    allowlistedModels: WHISPER_MODELS_ALLOWLIST,
    installHint,
    provider: httpCfg.provider,
    configuredLanguage: httpCfg.language,
    fallbackPolicy: httpCfg.fallback,
    httpStatus,
    queue,
  };
}

function downloadHttpsToFile(
  url: string,
  destPath: string,
  maxBytes: number,
  redirectsLeft: number,
  signal?: AbortSignal
): Promise<number> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Descarga cancelada'));
      return;
    }
    if (!isAllowedHuggingFaceRedirectHost(url)) {
      reject(new Error('Destino de descarga no permitido'));
      return;
    }

    const req = https.get(
      url,
      { headers: { 'User-Agent': 'RiffanTV-CineStudio/3.2' }, timeout: 180_000 },
      (res: IncomingMessage) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) {
            reject(new Error('Demasiadas redirecciones descargando modelo'));
            return;
          }
          let nextUrl: string;
          try {
            nextUrl = new URL(res.headers.location, url).toString();
          } catch {
            reject(new Error('URL de redirección inválida'));
            return;
          }
          if (!isAllowedHuggingFaceRedirectHost(nextUrl)) {
            reject(new Error('Redirección hacia un dominio no permitido'));
            return;
          }
          downloadHttpsToFile(nextUrl, destPath, maxBytes, redirectsLeft - 1, signal)
            .then(resolve)
            .catch(reject);
          return;
        }
        if (status !== 200) {
          res.resume();
          reject(new Error(`Error HTTP ${status} al descargar el modelo`));
          return;
        }
        const out = fs.createWriteStream(destPath);
        let received = 0;
        let settled = false;

        const fail = (err: Error): void => {
          if (settled) return;
          settled = true;
          out.once('close', () => reject(err));
          out.destroy();
          req.destroy();
        };

        res.on('data', (chunk: Buffer) => {
          received += chunk.length;
          if (received > maxBytes) {
            fail(new Error('El archivo descargado supera el límite permitido'));
          }
        });
        res.on('error', (err) => fail(err));
        out.on('error', (err) => fail(err));
        out.on('finish', () => {
          if (!settled) {
            settled = true;
            resolve(received);
          }
        });
        res.pipe(out);
      }
    );

    const onAbort = (): void => {
      req.destroy(new Error('Descarga cancelada'));
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
      req.on('close', () => signal.removeEventListener('abort', onAbort));
    }
    req.on('error', (err) => reject(err));
    req.on('timeout', () => req.destroy(new Error('Tiempo de espera agotado')));
  });
}

async function checkSufficientDiskSpace(dir: string, requiredBytes: number): Promise<void> {
  if (typeof fs.promises.statfs !== 'function') return;
  try {
    const stat = await fs.promises.statfs(dir);
    const freeBytes = Number(stat.bavail) * Number(stat.bsize);
    if (Number.isFinite(freeBytes) && freeBytes < requiredBytes) {
      const freeMb = Math.round(freeBytes / (1024 * 1024));
      const reqMb = Math.round(requiredBytes / (1024 * 1024));
      throw new WhisperDiskSpaceError(
        `Espacio insuficiente en disco (${freeMb} MB libres; se requieren al menos ${reqMb} MB).`
      );
    }
  } catch (err) {
    if (err instanceof WhisperDiskSpaceError) throw err;
  }
}

export async function downloadAllowlistedWhisperModel(
  modelId: string,
  signal?: AbortSignal
): Promise<{ ok: boolean; modelName: string; modelPath: string; sizeBytes: number }> {
  const option = WHISPER_MODELS_ALLOWLIST.find((m) => m.id === modelId);
  if (!option) {
    throw new Error('Modelo Whisper no permitido');
  }
  if (inFlightModelDownloads.has(option.id)) {
    throw new WhisperDownloadConflictError('Ya hay una descarga en curso para este modelo.');
  }

  const run = async (): Promise<{ ok: boolean; modelName: string; modelPath: string; sizeBytes: number }> => {
    const dir = getWhisperModelsDir();
    await fs.promises.mkdir(dir, { recursive: true });
    const resolvedDir = path.resolve(dir);
    const finalPath = path.resolve(resolvedDir, option.fileName);
    if (!finalPath.startsWith(resolvedDir + path.sep)) {
      throw new Error('Ruta de destino inválida');
    }

    const requiredBytes = option.approxSizeMb * 1024 * 1024 + MIN_DISK_HEADROOM_BYTES;
    await checkSufficientDiskSpace(resolvedDir, requiredBytes);

    const tmpPath = `${finalPath}.tmp_${Date.now()}`;
    const maxBytes = (option.approxSizeMb + 160) * 1024 * 1024;

    try {
      const sizeBytes = await downloadHttpsToFile(option.url, tmpPath, maxBytes, 5, signal);
      if (sizeBytes < 20 * 1024 * 1024) {
        throw new Error('El modelo descargado está incompleto o es demasiado pequeño');
      }
      await fs.promises.rename(tmpPath, finalPath);
      logger.info({ model: option.fileName, sizeBytes }, 'cinestudio_whisper_model_downloaded');
      return { ok: true, modelName: option.fileName, modelPath: finalPath, sizeBytes };
    } catch (err) {
      await fs.promises.rm(tmpPath, { force: true }).catch(() => {});
      throw err;
    }
  };

  const promise = run().finally(() => {
    inFlightModelDownloads.delete(option.id);
  });
  inFlightModelDownloads.set(option.id, promise);
  return promise;
}

function runSilenceDetectPass(opts: {
  inputPath: string;
  seekSec: number;
  durationSec: number;
  thresholdDb: number;
  accurateSeek: boolean;
  signal?: AbortSignal;
}): Promise<AudioSpeechWindow[]> {
  const args = ['-v', 'info'];
  if (!opts.accurateSeek && opts.seekSec > 0.05) args.push('-ss', opts.seekSec.toFixed(3));
  args.push('-i', opts.inputPath);
  if (opts.accurateSeek && opts.seekSec > 0.05) args.push('-ss', opts.seekSec.toFixed(3));
  args.push(
    '-t',
    opts.durationSec.toFixed(3),
    '-vn',
    '-af',
    `silencedetect=n=${opts.thresholdDb}dB:d=0.20`,
    '-f',
    'null',
    '-'
  );

  return new Promise((resolve) => {
    const child = execFile(
      FFMPEG_BIN,
      args,
      { timeout: 6_000, maxBuffer: 2 * 1024 * 1024 },
      (_err, _stdout, stderr) => {
        resolve(parseSilenceDetectWindows(String(stderr || ''), opts.durationSec));
      }
    );
    if (opts.signal) {
      const onAbort = (): void => {
        child.kill('SIGKILL');
      };
      opts.signal.addEventListener('abort', onAbort, { once: true });
      child.on('close', () => opts.signal?.removeEventListener('abort', onAbort));
    }
  });
}

export async function detectSpeechWindowsFromAudio(opts: {
  inputPath: string;
  seekSec?: number;
  durationSec: number;
  accurateSeek?: boolean;
  signal?: AbortSignal;
}): Promise<AudioSpeechWindow[]> {
  const dur = Math.max(0.5, Math.min(65, opts.durationSec));
  const seek = Math.max(0, opts.seekSec ?? 0);
  const accurateSeek = Boolean(opts.accurateSeek);

  let windows = await runSilenceDetectPass({
    inputPath: opts.inputPath,
    seekSec: seek,
    durationSec: dur,
    thresholdDb: -35,
    accurateSeek,
    signal: opts.signal,
  });

  const speechRatio = (list: readonly AudioSpeechWindow[]): number =>
    list.reduce((sum, w) => sum + (w.endSec - w.startSec), 0) / dur;

  const ratio = speechRatio(windows);
  // Adaptive retry: loud action/music tracks leave zero pauses at -35dB; whispered scenes dip below -35dB.
  if (!opts.signal?.aborted) {
    if (windows.length === 1 && ratio > 0.96) {
      const loudRetry = await runSilenceDetectPass({
        inputPath: opts.inputPath,
        seekSec: seek,
        durationSec: dur,
        thresholdDb: -26,
        accurateSeek,
        signal: opts.signal,
      });
      if (loudRetry.length > 0 && speechRatio(loudRetry) >= 0.15) {
        windows = loudRetry;
      }
    } else if (ratio < 0.18) {
      const quietRetry = await runSilenceDetectPass({
        inputPath: opts.inputPath,
        seekSec: seek,
        durationSec: dur,
        thresholdDb: -45,
        accurateSeek,
        signal: opts.signal,
      });
      if (quietRetry.length > 0 && speechRatio(quietRetry) > ratio) {
        windows = quietRetry;
      }
    }
  }

  return windows.length > 0 ? windows : [{ startSec: 0, endSec: Number(dur.toFixed(3)) }];
}

/**
 * Resolves the Whisper language code honestly:
 * Only locks `es` / `en` when `audioLang` explicitly matches; defaults to `auto`
 * so VOSE / original-audio clips are never mistranscribed into the narrator's language.
 */
export function resolveWhisperAudioLanguageCode(audioLang?: string): string {
  const upper = String(audioLang || '').trim().toUpperCase();
  if (!upper || upper === 'AUTO' || upper === 'VOSE') return 'auto';
  if (upper.startsWith('EN')) return 'en';
  if (upper.startsWith('ES') || upper.startsWith('LAT')) return 'es';
  return 'auto';
}

async function extractMonoWavForWhisper(opts: {
  inputPath: string;
  seekSec: number;
  sourceDurSec: number;
  accurateSeek: boolean;
  wavOutPath: string;
  signal?: AbortSignal;
}): Promise<boolean> {
  const args = ['-y', '-v', 'error'];
  if (!opts.accurateSeek && opts.seekSec > 0.05) args.push('-ss', opts.seekSec.toFixed(3));
  args.push('-i', opts.inputPath);
  if (opts.accurateSeek && opts.seekSec > 0.05) args.push('-ss', opts.seekSec.toFixed(3));
  args.push(
    '-t',
    Math.max(0.8, Math.min(90, opts.sourceDurSec)).toFixed(3),
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-c:a',
    'pcm_s16le',
    opts.wavOutPath
  );

  return new Promise((resolve) => {
    const child = execFile(FFMPEG_BIN, args, { timeout: 15_000, maxBuffer: 1024 * 1024 }, (err) => {
      if (err) {
        resolve(false);
        return;
      }
      try {
        resolve(fs.existsSync(opts.wavOutPath) && fs.statSync(opts.wavOutPath).size > 2048);
      } catch {
        resolve(false);
      }
    });
    if (opts.signal) {
      const onAbort = (): void => {
        child.kill('SIGKILL');
      };
      opts.signal.addEventListener('abort', onAbort, { once: true });
      child.on('close', () => opts.signal?.removeEventListener('abort', onAbort));
    }
  });
}

async function runWhisperCppOnWav(opts: {
  binaryPath: string;
  modelPath: string;
  wavPath: string;
  outPrefix: string;
  langCode: string;
  threads: number;
  clipDurSec: number;
  playbackRate: number;
  signal?: AbortSignal;
}): Promise<CineStudioWordTimestamp[] | null> {
  const args = [
    '-m',
    opts.modelPath,
    '-f',
    opts.wavPath,
    '-l',
    opts.langCode,
    '-ojf',
    '-of',
    opts.outPrefix,
    '-nt',
    '-t',
    String(Math.max(1, Math.min(4, opts.threads))),
  ];

  const jsonPath = `${opts.outPrefix}.json`;
  const timeoutMs = Math.min(180_000, Math.max(45_000, Math.round(opts.clipDurSec * 4_500)));
  const ok = await new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (result: boolean): void => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const child = execFile(
      opts.binaryPath,
      args,
      { timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 4 * 1024 * 1024 },
      (err) => {
        finish(!err && fs.existsSync(jsonPath));
      }
    );
    if (opts.signal) {
      const onAbort = (): void => {
        child.kill('SIGKILL');
      };
      opts.signal.addEventListener('abort', onAbort, { once: true });
      child.on('close', () => opts.signal?.removeEventListener('abort', onAbort));
    }
  });

  if (!ok) return null;
  try {
    const raw = await fs.promises.readFile(jsonPath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    const words = parseWhisperCppJsonTokens(parsed, {
      clipDurSec: opts.clipDurSec,
      playbackRate: opts.playbackRate,
    });
    return words.length > 0 ? words : null;
  } catch {
    return null;
  }
}

async function runFfmpegWhisperFilter(opts: {
  wavPath: string;
  modelPath: string;
  srtOutPath: string;
  langCode: string;
  clipDurSec: number;
  playbackRate: number;
  signal?: AbortSignal;
}): Promise<CineStudioWordTimestamp[] | null> {
  const escapedModel = escapeFfmpegFilterGraphValue(opts.modelPath);
  const escapedOut = escapeFfmpegFilterGraphValue(opts.srtOutPath);
  const filter = `whisper=model=${escapedModel}:language=${opts.langCode}:destination=${escapedOut}:format=srt`;
  const args = ['-y', '-v', 'error', '-i', opts.wavPath, '-af', filter, '-f', 'null', '-'];
  const timeoutMs = Math.min(180_000, Math.max(45_000, Math.round(opts.clipDurSec * 4_500)));

  const ok = await new Promise<boolean>((resolve) => {
    const child = execFile(
      FFMPEG_BIN,
      args,
      { timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 2 * 1024 * 1024 },
      (err) => resolve(!err && fs.existsSync(opts.srtOutPath))
    );
    if (opts.signal) {
      const onAbort = (): void => {
        child.kill('SIGKILL');
      };
      opts.signal.addEventListener('abort', onAbort, { once: true });
      child.on('close', () => opts.signal?.removeEventListener('abort', onAbort));
    }
  });

  if (!ok) return null;
  try {
    const srtText = await fs.promises.readFile(opts.srtOutPath, 'utf8');
    const words = parseFfmpegWhisperSrt(srtText, {
      clipDurSec: opts.clipDurSec,
      playbackRate: opts.playbackRate,
    });
    return words.length > 0 ? words : null;
  } catch {
    return null;
  }
}

/**
 * Transcribes a narration audio file via Whisper HTTP (reconciling wording with original narration text
 * while preserving Whisper's exact word timestamps).
 */
export async function transcribeNarrationAudioWithWhisper(opts: {
  audioPath: string;
  /** The caller already extracted speech-filtered PCM 16 kHz mono WAV and owns this file. */
  audioAlreadyPreparedForWhisper?: boolean;
  referenceText?: string;
  language?: string;
  playbackRate?: number;
  workDir: string;
  fileStem: string;
  signal?: AbortSignal;
}): Promise<{
  ok: boolean;
  words: CineStudioWordTimestamp[];
  text: string;
  captionSource: CineStudioCaptionSource;
  detectedLanguage?: string;
  detectedLanguageProbability?: number;
  warnings: string[];
  fallbackUsed: boolean;
  fallbackReason?: string;
}> {
  const httpCfg = getWhisperHttpConfig();
  const safeStem = opts.fileStem.replace(/[^a-zA-Z0-9_-]/g, '_');
  const wavPath = opts.audioAlreadyPreparedForWhisper
    ? opts.audioPath
    : path.join(opts.workDir, `${safeStem}_nar_16k.wav`);
  try {
    const wavOk = opts.audioAlreadyPreparedForWhisper
      ? await fs.promises.stat(wavPath).then(
          (st) => !opts.signal?.aborted && st.isFile() && st.size > 2048,
          () => false,
        )
      : await extractWavPcm16kMonoForWhisper({
          inputPath: opts.audioPath,
          wavOutPath: wavPath,
          signal: opts.signal,
        });
    if (!wavOk) {
      return {
        ok: false,
        words: [],
        text: opts.referenceText || '',
        captionSource: 'tts_word_boundary',
        warnings: ['No se pudo convertir la narración a WAV 16kHz mono.'],
        fallbackUsed: true,
        fallbackReason: 'wav_extract_failed',
      };
    }
    const { transcribeWithFreeCloudStt } = await import('./cineStudioFreeStt.ts');
    const cloud = await transcribeWithFreeCloudStt({
      wavPath,
      language: opts.language || httpCfg.language,
      signal: opts.signal,
    }).catch(() => null);
    if (cloud?.ok && cloud.words.length > 0) {
      return {
        ok: true,
        words: cloud.words,
        text: cloud.text,
        captionSource: 'cloud_stt',
        warnings: [],
        fallbackUsed: false,
      };
    }
    if (!httpCfg.enabled) {
      return {
        ok: false,
        words: [],
        text: opts.referenceText || '',
        captionSource: 'tts_word_boundary',
        warnings: [],
        fallbackUsed: false,
      };
    }
    const res = await transcribeWavViaWhisperHttp({
      wavPath,
      label: `Narración ${opts.fileStem}`,
      language: normalizeWhisperLanguageCode(opts.language || httpCfg.language),
      playbackRate: opts.playbackRate ?? 1.0,
      referenceText: opts.referenceText,
      signal: opts.signal,
    });
    if (!res.ok || res.words.length === 0) {
      markWhisperJobFallbackSrt(res.jobId, res.errorReason || 'Sin palabras detectadas');
      return {
        ok: false,
        words: [],
        text: opts.referenceText || '',
        captionSource: 'tts_word_boundary',
        warnings: res.warnings,
        fallbackUsed: true,
        fallbackReason: res.errorReason || 'whisper_empty_result',
      };
    }
    return {
      ok: true,
      words: res.words,
      text: res.text,
      captionSource: 'whisper_http',
      detectedLanguage: res.detectedLanguage,
      detectedLanguageProbability: res.detectedLanguageProbability,
      warnings: res.warnings,
      fallbackUsed: false,
    };
  } finally {
    if (!opts.audioAlreadyPreparedForWhisper) {
      await fs.promises.rm(wavPath, { force: true }).catch(() => {});
    }
  }
}

/**
 * 4-tier clip dialogue caption resolver:
 * 0. External Whisper.cpp HTTP microservice (`cinestudio-whisper`) with queue + SHA-256 cache.
 * 1. Local whisper.cpp (`-ojf`) or FFmpeg `whisper` filter (when configured).
 * 2. Calibrated SRT cues refined against real `silencedetect` speech windows + word-level karaoke chunks.
 * 3. Fallback dialogue text aligned strictly onto real active speech windows from the audio track.
 */
export async function resolveClipDialogueCaptionCues(opts: {
  inputPath: string;
  isLocalInput: boolean;
  srcHasAudio: boolean;
  seekSec: number;
  accurateSeek?: boolean;
  sourceDurSec: number;
  finalTargetDurSec: number;
  playbackRate: number;
  audioLang?: string;
  whisperMode?: CineStudioWhisperMode;
  audioStreamIndex?: number | null;
  referenceText?: string;
  initialPrompt?: string;
  skipCache?: boolean;
  workDir: string;
  fileStem: string;
  matchedSrtCues: readonly ClipDialogueAssCue[];
  fallbackText: string;
  maxWordsPerChunk?: number;
  censorFn?: (text: string) => string;
  threads?: number;
  signal?: AbortSignal;
}): Promise<{
  cues: ClipDialogueAssCue[];
  words: CineStudioWordTimestamp[];
  captionSource: CineStudioCaptionSource;
  speechWindows: AudioSpeechWindow[];
  onsetSec: number;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  detectedLanguage?: string;
  detectedLanguageProbability?: number;
  warnings?: string[];
}> {
  const censor = opts.censorFn ?? ((t: string) => t);
  const safeDur = Math.max(0.8, opts.finalTargetDurSec);
  const maxWords = opts.maxWordsPerChunk ?? 2;
  const accurateSeek = Boolean(opts.accurateSeek);
  const rate = opts.playbackRate > 0.25 ? opts.playbackRate : 1.0;
  const whisperMode: CineStudioWhisperMode = opts.whisperMode || 'hybrid';
  const httpCfg = getWhisperHttpConfig();
  let fallbackUsed = false;
  let fallbackReason: string | undefined;
  const warnings: string[] = [];

  let speechWindows: AudioSpeechWindow[] = [{ startSec: 0, endSec: safeDur }];
  if (opts.isLocalInput && opts.srcHasAudio) {
    speechWindows = await detectSpeechWindowsFromAudio({
      inputPath: opts.inputPath,
      seekSec: opts.seekSec,
      accurateSeek,
      durationSec: Math.min(safeDur * rate, Math.max(0.8, opts.sourceDurSec || safeDur)),
      signal: opts.signal,
    }).catch(() => [{ startSec: 0, endSec: safeDur }]);

    if (Math.abs(rate - 1.0) > 0.01) {
      speechWindows = speechWindows.map((w) => ({
        startSec: Number(Math.max(0, w.startSec / rate).toFixed(3)),
        endSec: Number(Math.min(safeDur, w.endSec / rate).toFixed(3)),
      }));
    }
  }
  const totalDetectedSpeechSec = speechWindows.reduce((sum, w) => sum + (w.endSec - w.startSec), 0);
  const onsetSec =
    speechWindows.length > 0 && speechWindows[0].startSec > 0.12 && speechWindows[0].startSec < Math.min(2.4, safeDur * 0.45)
      ? speechWindows[0].startSec
      : 0;

  // Tier 0/1: Whisper HTTP microservice first, then local whisper.cpp / FFmpeg whisper filter
  if (
    whisperMode !== 'srt' &&
    opts.isLocalInput &&
    opts.srcHasAudio &&
    totalDetectedSpeechSec >= 0.2 &&
    !opts.signal?.aborted
  ) {
    const status = await getTranscriberStatus().catch(() => null);
    const safeStem = opts.fileStem.replace(/[^a-zA-Z0-9_-]/g, '_');
    const wavPath = path.join(opts.workDir, `${safeStem}_whisper.wav`);
    const outPrefix = path.join(opts.workDir, `${safeStem}_whisper_out`);
    const srtOutPath = `${outPrefix}.srt`;

    if (status?.engine === 'whisper_http' && status.available) {
      try {
        const chosenStreamIdx =
          typeof opts.audioStreamIndex === 'number' && opts.audioStreamIndex >= 0
            ? opts.audioStreamIndex
            : await selectBestVoiceAudioStreamIndex(opts.inputPath, opts.audioLang).catch(() => null);
        const wavOk = await extractWavPcm16kMonoForWhisper({
          inputPath: opts.inputPath,
          seekSec: opts.seekSec,
          sourceDurSec: opts.sourceDurSec,
          accurateSeek,
          wavOutPath: wavPath,
          audioStreamIndex: chosenStreamIdx,
          preferSpeechBandpass: true,
          signal: opts.signal,
        });
        if (wavOk) {
          const langCode = normalizeWhisperLanguageCode(opts.audioLang || httpCfg.language);
          const httpRes = await transcribeWavViaWhisperHttp({
            wavPath,
            label: opts.fileStem,
            language: langCode,
            playbackRate: rate,
            clipDurSec: safeDur,
            ...(opts.referenceText ? { referenceText: opts.referenceText } : {}),
            ...(opts.initialPrompt ? { initialPrompt: opts.initialPrompt } : {}),
            skipCache: opts.skipCache,
            signal: opts.signal,
          });
          if (httpRes.warnings.length > 0) warnings.push(...httpRes.warnings);

          if (httpRes.ok && httpRes.words.length > 0) {
            const censoredBase = httpRes.words.map((w) => ({
              ...w,
              text: censor(w.text),
            }));
            const gapFill = fillWhisperSpeechGapsWithSrtCues({
              whisperWords: censoredBase,
              srtCues: opts.matchedSrtCues,
              speechWindows,
              clipDurSec: safeDur,
              censorFn: censor,
            });
            if (gapFill.recoveredCount > 0) {
              warnings.push(
                `${gapFill.recoveredCount} palabra(s) recuperada(s) desde SRT en hueco de voz activa sin salida de Whisper.`
              );
            }
            const censoredWords = gapFill.words;
            const cues = buildDialogueCuesFromWords(censoredWords, {
              maxWordsPerChunk: maxWords,
              maxCharsPerChunk: 24,
            });
            if (cues.length > 0) {
              return {
                cues,
                words: censoredWords,
                captionSource: 'whisper_http',
                speechWindows,
                onsetSec,
                fallbackUsed: false,
                detectedLanguage: httpRes.detectedLanguage,
                detectedLanguageProbability: httpRes.detectedLanguageProbability,
                ...(warnings.length > 0 ? { warnings } : {}),
              };
            }
          }
          fallbackUsed = true;
          fallbackReason = httpRes.errorReason || 'Whisper HTTP no devolvió palabras utilizables';
          markWhisperJobFallbackSrt(httpRes.jobId, fallbackReason);
        } else {
          fallbackUsed = true;
          fallbackReason = 'No se pudo extraer pista WAV PCM mono 16kHz';
        }
      } catch (err) {
        fallbackUsed = true;
        fallbackReason = (err as Error)?.message || 'Error en Whisper HTTP';
        logger.warn({ err: fallbackReason, fileStem: opts.fileStem }, 'cinestudio_whisper_http_fallback');
      } finally {
        await fs.promises.rm(wavPath, { force: true }).catch(() => {});
      }
    } else if (status?.available && status.modelPath) {
      try {
        const wavOk = await extractMonoWavForWhisper({
          inputPath: opts.inputPath,
          seekSec: opts.seekSec,
          sourceDurSec: opts.sourceDurSec,
          accurateSeek,
          wavOutPath: wavPath,
          signal: opts.signal,
        });
        if (wavOk) {
          const langCode = resolveWhisperAudioLanguageCode(opts.audioLang);
          let transcribedWords: CineStudioWordTimestamp[] | null = null;
          let usedEngine: CineStudioCaptionSource = 'whisper_cpp';

          if (status.engine === 'whisper_cpp' && status.binaryPath) {
            transcribedWords = await runWhisperCppOnWav({
              binaryPath: status.binaryPath,
              modelPath: status.modelPath,
              wavPath,
              outPrefix,
              langCode,
              threads: opts.threads ?? ENV.cineFfmpegThreads,
              clipDurSec: safeDur,
              playbackRate: rate,
              signal: opts.signal,
            });
            usedEngine = 'whisper_cpp';
          } else if (status.engine === 'ffmpeg_whisper') {
            transcribedWords = await runFfmpegWhisperFilter({
              wavPath,
              modelPath: status.modelPath,
              srtOutPath,
              langCode,
              clipDurSec: safeDur,
              playbackRate: rate,
              signal: opts.signal,
            });
            usedEngine = 'ffmpeg_whisper';
          }

          if (transcribedWords && transcribedWords.length > 0) {
            const censoredWords = transcribedWords.map((w) => ({
              ...w,
              text: censor(w.text),
            }));
            const cues = buildDialogueCuesFromWords(censoredWords, {
              maxWordsPerChunk: maxWords,
              maxCharsPerChunk: 24,
            });
            if (cues.length > 0) {
              return {
                cues,
                words: censoredWords,
                captionSource: usedEngine,
                speechWindows,
                onsetSec,
                fallbackUsed: false,
              };
            }
          }
        }
      } catch (err) {
        fallbackUsed = true;
        fallbackReason = (err as Error)?.message || 'Error en Whisper local';
        logger.warn({ err: fallbackReason, fileStem: opts.fileStem }, 'cinestudio_whisper_tier1_fallback');
      } finally {
        await fs.promises.rm(wavPath, { force: true }).catch(() => {});
        await fs.promises.rm(`${outPrefix}.json`, { force: true }).catch(() => {});
        await fs.promises.rm(srtOutPath, { force: true }).catch(() => {});
      }
    } else if (httpCfg.enabled) {
      fallbackUsed = true;
      fallbackReason = status?.httpStatus?.errorReason || 'Whisper HTTP no disponible';
      warnings.push(`Fallback SRT aplicado: ${fallbackReason}`);
    }
  }

  // Strict whisper-only mode with fallback disabled never invents or burns SRT cues
  if (whisperMode === 'whisper' && httpCfg.fallback === 'none') {
    return {
      cues: [],
      words: [],
      captionSource: 'whisper_http',
      speechWindows,
      onsetSec,
      fallbackUsed: false,
      fallbackReason: fallbackReason || 'Whisper no disponible y WHISPER_FALLBACK=none',
      warnings,
    };
  }

  // Tier 2: Calibrated SRT cues refined against real audio speech windows -> dynamic karaoke words
  const meaningfulSrtCues = opts.matchedSrtCues.filter((c) => isMeaningfulSubtitleText(c.text));
  if (meaningfulSrtCues.length > 0) {
    const allWords: CineStudioWordTimestamp[] = [];
    for (const cue of meaningfulSrtCues) {
      const cleanedText = sanitizeCaptionTokenText(censor(cue.text));
      if (!isMeaningfulSubtitleText(cleanedText)) continue;
      const cueWords = cleanedText.split(/\s+/).filter(Boolean);
      if (cueWords.length === 0) continue;

      const cueSpan = Math.max(0.15, cue.endSec - cue.startSec);
      const overlapping = speechWindows
        .map((w) => ({
          startSec: Math.max(cue.startSec, w.startSec),
          endSec: Math.min(cue.endSec, w.endSec),
        }))
        .filter((w) => w.endSec - w.startSec >= 0.08);
      const overlapDur = overlapping.reduce((s, w) => s + (w.endSec - w.startSec), 0);

      if (overlapping.length > 0 && overlapDur >= cueSpan * 0.35) {
        const mapped = alignWordsToSpeechWindows(cleanedText, overlapping, safeDur);
        allWords.push(...mapped);
      } else {
        allWords.push(...distributeWordsAcrossWindow(cueWords, cue.startSec, cue.endSec));
      }
    }

    const monotonic = enforceMonotonicWordTimes(
      mergePunctuationIntoWords(allWords).filter((w) => isMeaningfulSubtitleText(w.text)),
      safeDur
    );
    if (monotonic.length > 0) {
      const cues = buildDialogueCuesFromWords(monotonic, {
        maxWordsPerChunk: maxWords,
        maxCharsPerChunk: 24,
      });
      if (cues.length > 0) {
        return {
          cues,
          words: monotonic,
          captionSource: 'srt_aligned',
          speechWindows,
          onsetSec,
          fallbackUsed: fallbackUsed || whisperMode === 'hybrid',
          ...(fallbackReason ? { fallbackReason } : {}),
          ...(warnings.length > 0 ? { warnings } : {}),
        };
      }
    }

    return {
      cues: meaningfulSrtCues.map((c) => ({ ...c, isClipDialogue: true })),
      words: [],
      captionSource: 'srt_aligned',
      speechWindows,
      onsetSec,
      fallbackUsed: fallbackUsed || whisperMode === 'hybrid',
      ...(fallbackReason ? { fallbackReason } : {}),
      ...(warnings.length > 0 ? { warnings } : {}),
    };
  }

  // Tier 3: Fallback dialogue line aligned strictly across detected active speech intervals
  const cleanFallback = sanitizeCaptionTokenText(censor(opts.fallbackText.trim()));
  if (!cleanFallback || !isMeaningfulSubtitleText(cleanFallback)) {
    return {
      cues: [],
      words: [],
      captionSource: 'audio_onset_fallback',
      speechWindows,
      onsetSec,
      fallbackUsed,
      ...(fallbackReason ? { fallbackReason } : {}),
      ...(warnings.length > 0 ? { warnings } : {}),
    };
  }
  const fallbackWords = alignWordsToSpeechWindows(cleanFallback, speechWindows, safeDur).filter((w) =>
    isMeaningfulSubtitleText(w.text)
  );
  const cues = buildDialogueCuesFromWords(fallbackWords, {
    maxWordsPerChunk: maxWords,
    maxCharsPerChunk: 24,
  });

  return {
    cues:
      cues.length > 0
        ? cues
        : [
            {
              startSec: Math.max(0.05, onsetSec),
              endSec: Math.max(onsetSec + 0.8, safeDur - 0.08),
              text: cleanFallback,
              isClipDialogue: true,
            },
          ],
    words: fallbackWords,
    captionSource: 'audio_onset_fallback',
    speechWindows,
    onsetSec,
    fallbackUsed,
    ...(fallbackReason ? { fallbackReason } : {}),
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}
