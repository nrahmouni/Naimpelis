import crypto from 'crypto';
import { editorialCandidates, selectEditorialCandidates } from './cineStudioEditorialPlan.ts';
import { execFile, execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { ENV, ROOT_DIR } from '../config/env.ts';
import { logger } from '../utils/logger.ts';
import { emotionToProsody, synthesizeEdgeNeuralMp3 } from './neuralEdgeTts.ts';
import { normalizeTextForTts } from './ttsPronunciation.ts';
import {
  alignTrimmedWordTimestamps,
  captionGroupSize,
  computeWhisperClipSpeechTrim,
  formatTokensWrapped as wrapCaptionTokens,
  normalizeCaptionWords,
  normalizeSceneKaraokeWordTimings,
} from '../../shared/studioCaptionMotion.ts';
import { buildMotionLayerAss } from '../../shared/studioMotionLayers.ts';
import { buildViralRetentionHudAss, isPurpleCowHudStyle } from '../../shared/studioViralHud.ts';
import type { MoviePlotContext } from './studioMovieContext.ts';
import {
  resolveClipDialogueCaptionCues,
  transcribeNarrationAudioWithWhisper,
  type CineStudioCaptionSource,
} from './cineStudioWhisperService.ts';
import { isMeaningfulSubtitleText } from './whisperHttpService.ts';
import {
  DEFAULT_HOOK_SOUND_ID,
  normalizeHookSoundId,
  type CineStudioHookSoundId,
} from '../../shared/cineStudioHookSounds.ts';
import { ensureHookSoundWavFile } from './cineStudioHookSfxService.ts';
import { snapClipBoundaryToSilenceValley } from './srtAutoCalibrationService.ts';
import {
  buildDrawtextFilter,
  detectAudioPeakEnvelope,
  detectHorizontalActionPanRatio,
  escapeFfmpegFilterPath,
  FFPROBE_BIN,
  LOGO_MARK_PATH,
  probeClipDurationSec,
  probeClipVideoSpec,
  resolveHighlightsDimensions,
  runFfmpegClipRender,
  runFfmpegClipRenderWithTextFallback,
  sanitizeClipText,
  type ClipVideoSpec,
} from './clipFfmpegRenderer.ts';
import {
  FFMPEG_BIN,
  findDisguisedTsOffset,
  HAS_FFPROBE_BIN,
  probeMediaViaFfmpeg,
} from '../routes/proxies/proxyUtils.ts';
import {
  defaultVoiceForLang,
  type CineStudioAiEngineMeta,
  type CineStudioAspectRatio,
  type CineStudioCameraMode,
  type CineStudioColorGrade,
  type CineStudioEmotion,
  type CineStudioEndingMode,
  type CineStudioMusicMood,
  type CineStudioNarrativeStyle,
  type CineStudioPartSocialCopy,
  type CineStudioPostRenderPartQc,
  type CineStudioProject,
  type CineStudioReframeMode,
  type CineStudioResolution,
  type CineStudioSceneCandidate,
  type CineStudioSceneClip,
  type CineStudioSceneFocus,
  type CineStudioSceneVisualShot,
  type CineStudioSubtitlePreset,
  type CineStudioViralAudioMode,
  type CineStudioViralClip,
  type CineStudioVoiceProvider,
  type CineStudioWordTimestamp,
} from '../../shared/cineStudioTypes.ts';
import {
  CINESTUDIO_V2_JSON_SCHEMA,
  buildCineStudioV2ExampleJson,
  formatSecondsToMsTimestamp,
  normalizeCameraModeV2,
} from '../../shared/cineStudioV2.ts';
import { CINESTUDIO_V3_EXPORT_PROFILES, resolveFocusCenterX } from '../../shared/cineStudioV3.ts';
import {
  CAPTION_STUDIO_PRESETS,
  DEFAULT_CINESTUDIO_CONTENT_PLAN,
} from '../../shared/cineStudioViralStudio.ts';
import { cleanDialogueSubtitleText } from './cineStudioReferencePackService.ts';
import { buildMovieRecapChatPrompt } from '../../shared/studioChatPrompt.ts';
import {
  buildDeterministicShotPrompt,
  enrichDeterministicCineStudioPlan,
} from './cineStudioDeterministicHelpers.ts';
import {
  fetchBinarySafe,
  getLocalOrigin,
  type HlsMovieTimeline,
  type ResolvedRecapStreamCandidate,
} from './movieRecapService.ts';

function isHtmlOrErrorPayload(buf: Buffer): boolean {
  const head = buf.subarray(0, Math.min(buf.length, 320)).toString('utf8').trimStart().toLowerCase();
  return (
    head.startsWith('<!doctype') ||
    head.startsWith('<html') ||
    head.startsWith('<head') ||
    head.startsWith('<xml') ||
    head.startsWith('{"error') ||
    /502 bad gateway|503 service|404 not found|403 forbidden|error code:/i.test(head)
  );
}

export function sanitizeFetchedMediaSegment(buf: Buffer | null, isInitSegment = false): Buffer | null {
  if (!buf || buf.length < 256) return null;
  if (isHtmlOrErrorPayload(buf)) return null;
  if (!isInitSegment) {
    const disguisedOffset = findDisguisedTsOffset(buf);
    if (disguisedOffset > 0) {
      const sliced = buf.subarray(disguisedOffset);
      return sliced.length >= 376 ? sliced : null;
    }
  }
  return buf.length > 512 ? buf : null;
}

export async function moveFileCrossDeviceSafe(src: string, dest: string): Promise<void> {
  try {
    await fs.promises.rename(src, dest);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'EXDEV') {
      await fs.promises.copyFile(src, dest);
      await fs.promises.rm(src, { force: true });
      return;
    }
    throw err;
  }
}

export type HlsSegmentCache = Map<string, Promise<Buffer | null>>;

interface HlsFetchLimiter {
  active: number;
  maxConcurrent: number;
  queue: Array<() => void>;
}

const hlsCacheLimiters = new WeakMap<HlsSegmentCache, HlsFetchLimiter>();

function getHlsLimiter(cache: HlsSegmentCache, maxConcurrent = 4): HlsFetchLimiter {
  let limiter = hlsCacheLimiters.get(cache);
  if (!limiter) {
    limiter = { active: 0, maxConcurrent: Math.max(1, maxConcurrent), queue: [] };
    hlsCacheLimiters.set(cache, limiter);
  }
  return limiter;
}

async function runWithHlsLimiter<T>(cache: HlsSegmentCache | undefined, task: () => Promise<T>): Promise<T> {
  if (!cache) return task();
  const limiter = getHlsLimiter(cache, 4);
  if (limiter.active >= limiter.maxConcurrent) {
    await new Promise<void>((resolve) => {
      limiter.queue.push(resolve);
    });
  }
  limiter.active += 1;
  try {
    return await task();
  } finally {
    limiter.active = Math.max(0, limiter.active - 1);
    const next = limiter.queue.shift();
    if (next) next();
  }
}

export async function fetchCachedHlsBinary(
  url: string,
  headers: Record<string, string>,
  cache?: HlsSegmentCache,
  maxEntries = 96
): Promise<Buffer | null> {
  const fetchWithRetry = async (): Promise<Buffer | null> => {
    const isLocal = url.startsWith(getLocalOrigin());
    const first = await fetchBinarySafe(url, headers, isLocal).catch(() => null);
    if (first && first.length >= 256) return first;
    await new Promise((r) => setTimeout(r, 450));
    return fetchBinarySafe(url, headers, isLocal).catch(() => null);
  };

  if (!cache) {
    return fetchWithRetry();
  }
  const existing = cache.get(url);
  if (existing) return existing;

  while (cache.size >= Math.max(1, maxEntries)) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }

  const reqPromise = runWithHlsLimiter(cache, fetchWithRetry).then((buf) => {
    if (!buf) {
      cache.delete(url);
    }
    return buf;
  });
  cache.set(url, reqPromise);
  return reqPromise;
}

export function prefetchHlsSegmentsForScene(opts: {
  hlsTimeline: HlsMovieTimeline | null;
  startSec: number;
  durationSec: number;
  cache: HlsSegmentCache;
  maxSegments?: number;
}): void {
  const tl = opts.hlsTimeline;
  if (!tl || tl.segments.length === 0) return;
  if (tl.initUrl) {
    void fetchCachedHlsBinary(tl.initUrl, tl.headers, opts.cache).catch(() => {});
  }
  const endTarget = opts.startSec + Math.max(2, opts.durationSec) + 2;
  const matching = tl.segments
    .filter((s) => s.startSec + s.durationSec > opts.startSec && s.startSec < endTarget)
    .slice(0, Math.max(1, opts.maxSegments ?? 3));
  for (const seg of matching) {
    void fetchCachedHlsBinary(seg.url, tl.headers, opts.cache).catch(() => {});
  }
}

export interface ProbedMediaStreamInfo {
  durationSec: number;
  startTimeSec: number;
  fps: number;
  width: number;
  height: number;
  videoCodec: string;
  colorTransfer?: string;
  isHdr?: boolean;
  audioStreams: Array<{ index: number; lang: string; codec: string; title?: string }>;
  subtitleStreams: Array<{ index: number; lang: string; codec: string }>;
}

function parseFrameRateExpr(raw?: string): number {
  const s = String(raw || '').trim();
  if (!s) return 0;
  if (s.includes('/')) {
    const [numStr, denStr] = s.split('/');
    const num = Number(numStr);
    const den = Number(denStr);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return Number((num / den).toFixed(3));
    }
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Number(n.toFixed(3)) : 0;
}

export async function inspectMediaSourceWithFfprobe(
  inputPathOrUrl: string,
  headersArgs: string[] = [],
  isLocal = false
): Promise<ProbedMediaStreamInfo | null> {
  const probeWithFfmpeg = async (): Promise<ProbedMediaStreamInfo | null> => {
    const info = await probeMediaViaFfmpeg(inputPathOrUrl, {
      headersArgs: isLocal ? [] : headersArgs,
      timeoutMs: 14_000,
    });
    if (!info.probed) return null;
    return {
      durationSec: info.durationSec,
      startTimeSec: 0,
      fps: 24,
      width: info.video?.width || 0,
      height: info.video?.height || 0,
      videoCodec: info.video?.codec || '',
      audioStreams: info.audioStreams.map((s) => ({
        index: s.index,
        lang: s.lang,
        codec: s.codec,
      })),
      subtitleStreams: info.subtitleStreams.map((s) => ({
        index: s.index,
        lang: s.lang,
        codec: s.codec,
      })),
    };
  };

  if (!HAS_FFPROBE_BIN) {
    return probeWithFfmpeg();
  }

  return new Promise((resolve) => {
    const args = [
      '-v',
      'error',
      ...(isLocal ? [] : headersArgs),
      '-show_streams',
      '-show_format',
      '-of',
      'json',
      inputPathOrUrl,
    ];
    execFile(FFPROBE_BIN, args, { timeout: 14_000 }, (err, stdout) => {
      if (err) {
        probeWithFfmpeg().then(resolve).catch(() => resolve(null));
        return;
      }
      try {
        const parsed = JSON.parse(String(stdout || '{}')) as {
          format?: { duration?: string; start_time?: string };
          streams?: Array<{
            index?: number;
            codec_type?: string;
            codec_name?: string;
            width?: number;
            height?: number;
            start_time?: string;
            avg_frame_rate?: string;
            r_frame_rate?: string;
            color_transfer?: string;
            tags?: { language?: string; title?: string };
          }>;
        };
        const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
        const v = streams.find((s) => s.codec_type === 'video');
        const audioStreams = streams
          .filter((s) => s.codec_type === 'audio')
          .map((s) => ({
            index: Number(s.index ?? 0),
            lang: String(s.tags?.language || s.tags?.title || 'und').toLowerCase(),
            codec: String(s.codec_name || 'aac').toLowerCase(),
            ...(s.tags?.title ? { title: String(s.tags.title) } : {}),
          }));
        const subtitleStreams = streams
          .filter((s) => s.codec_type === 'subtitle')
          .map((s) => ({
            index: Number(s.index ?? 0),
            lang: String(s.tags?.language || s.tags?.title || 'und').toLowerCase(),
            codec: String(s.codec_name || 'subrip').toLowerCase(),
          }));

        const dur = Number.parseFloat(String(parsed.format?.duration || '0'));
        const fmtStart = Number.parseFloat(String(parsed.format?.start_time || v?.start_time || '0'));
        const startTimeSec = Number.isFinite(fmtStart) && fmtStart > 0 && fmtStart < 3600 ? Number(fmtStart.toFixed(3)) : 0;
        const fps = parseFrameRateExpr(v?.avg_frame_rate) || parseFrameRateExpr(v?.r_frame_rate) || 24;
        const transfer = String(v?.color_transfer || '').toLowerCase();
        const isHdr = transfer === 'smpte2084' || transfer === 'arib-std-b67';
        resolve({
          durationSec: Number.isFinite(dur) && dur > 0 ? dur : 0,
          startTimeSec,
          fps,
          width: Number(v?.width || 0),
          height: Number(v?.height || 0),
          videoCodec: String(v?.codec_name || '').toLowerCase(),
          ...(transfer ? { colorTransfer: transfer } : {}),
          ...(isHdr ? { isHdr } : {}),
          audioStreams,
          subtitleStreams,
        });
      } catch {
        resolve(null);
      }
    });
  });
}

export interface ParsedSubtitleLine {
  startSec: number;
  endSec: number;
  text: string;
}

function parseTimestampSec(raw: string): number {
  const m = raw.trim().match(/(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?/);
  if (!m) return 0;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const s = Number(m[3] || 0);
  const ms = Number((m[4] || '0').padEnd(3, '0'));
  return h * 3600 + min * 60 + s + ms / 1000;
}

export function parseSrtOrVttText(raw: string): ParsedSubtitleLine[] {
  const clean = String(raw || '')
    .replace(/\r/g, '')
    .replace(/^WEBVTT[^\n]*\n+/i, '')
    .trim();
  if (!clean) return [];
  const blocks = clean.split(/\n{2,}/);
  const cues: ParsedSubtitleLine[] = [];
  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx < 0) continue;
    const [left, right] = lines[arrowIdx].split('-->');
    const startSec = parseTimestampSec(left);
    const endSec = parseTimestampSec((right || '').trim().split(/\s+/)[0] || '');
    const text = lines
      .slice(arrowIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\{[^}]+\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (text && endSec > startSec) {
      cues.push({ startSec, endSec, text });
    }
  }
  return cues;
}

export async function extractEmbeddedSubtitlesFromSource(opts: {
  inputPathOrUrl: string;
  headersArgs?: string[];
  isLocal?: boolean;
  subtitleStreamIndex: number;
  workDir: string;
  signal?: AbortSignal;
}): Promise<ParsedSubtitleLine[]> {
  const srtPath = path.join(opts.workDir, `extracted_sub_${opts.subtitleStreamIndex}.srt`);
  try {
    await runFfmpegClipRender(
      [
        '-y',
        '-loglevel',
        'error',
        ...(opts.isLocal ? [] : opts.headersArgs || []),
        '-i',
        opts.inputPathOrUrl,
        '-map',
        `0:${opts.subtitleStreamIndex}`,
        '-f',
        'srt',
        srtPath,
      ],
      18_000,
      { signal: opts.signal }
    );
    if (!fs.existsSync(srtPath)) return [];
    const content = await fs.promises.readFile(srtPath, 'utf8');
    return parseSrtOrVttText(content);
  } catch {
    return [];
  } finally {
    await fs.promises.rm(srtPath, { force: true }).catch(() => {});
  }
}

export function estimateWordTimestampsProportional(
  text: string,
  totalDurationSec: number
): CineStudioWordTimestamp[] {
  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];
  const safeDur = Math.max(0.6, totalDurationSec);
  const weights = words.map((w) => {
    let wt = Math.max(2, w.replace(/[.,;:!?¡¿"'()]/g, '').length);
    if (/[,;:]$/.test(w)) wt += 2.2;
    else if (/[.!?…]$/.test(w)) wt += 3.6;
    return wt;
  });
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  const out: CineStudioWordTimestamp[] = [];
  let cursor = 0.04;
  const usableDur = Math.max(0.4, safeDur - 0.1);
  for (let i = 0; i < words.length; i += 1) {
    const frac = weights[i] / Math.max(1, totalWeight);
    const dur = Math.max(0.09, usableDur * frac);
    const end = Math.min(safeDur, cursor + dur);
    out.push({
      text: words[i],
      startSec: Number(cursor.toFixed(3)),
      endSec: Number(end.toFixed(3)),
    });
    cursor = end;
  }
  return out;
}

const edgeTtsVoiceCircuits = new Map<string, { failures: number; brokenUntil: number }>();

function getEdgeTtsVoiceCircuit(voiceId: string): { failures: number; brokenUntil: number } {
  const key = voiceId || 'default';
  let entry = edgeTtsVoiceCircuits.get(key);
  if (!entry) {
    entry = { failures: 0, brokenUntil: 0 };
    edgeTtsVoiceCircuits.set(key, entry);
  }
  return entry;
}

export function getSecondaryNeuralVoice(primaryVoiceId: string, preferLang?: string): string {
  const lang = String(preferLang || '').toUpperCase();
  if (lang === 'EN' || (primaryVoiceId.startsWith('en-') && !primaryVoiceId.includes('Multilingual'))) {
    return primaryVoiceId === 'en-US-ChristopherNeural'
      ? 'en-GB-RyanNeural'
      : 'en-US-ChristopherNeural';
  }
  if (
    lang === 'LAT' ||
    primaryVoiceId.startsWith('es-MX') ||
    primaryVoiceId.startsWith('es-US') ||
    primaryVoiceId.startsWith('es-CO') ||
    primaryVoiceId.startsWith('es-AR')
  ) {
    return primaryVoiceId === 'es-US-AlonsoNeural'
      ? 'es-MX-JorgeNeural'
      : 'es-US-AlonsoNeural';
  }
  // Keep Castilian Spanish fallback strictly within es-ES (never cross-accent into en-US Multilingual)
  return primaryVoiceId === 'es-ES-AlvaroNeural'
    ? 'es-ES-ElviraNeural'
    : 'es-ES-AlvaroNeural';
}

function withHardTimeout<T>(promise: Promise<T>, timeoutMs: number, fallbackValue: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallbackValue);
      }
    }, timeoutMs);
    promise.then(
      (val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      },
      () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(fallbackValue);
        }
      }
    );
  });
}

export function splitTextForShortTts(text: string, maxLen = 175): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];
  const clauses = clean.split(/(?<=[.!?¡¿,;:])\s+/);
  const chunks: string[] = [];
  let cur = '';
  for (const clause of clauses) {
    if (!clause) continue;
    if (cur && cur.length + 1 + clause.length <= maxLen) {
      cur = `${cur} ${clause}`;
    } else if (clause.length <= maxLen) {
      if (cur) chunks.push(cur);
      cur = clause;
    } else {
      if (cur) chunks.push(cur);
      const words = clause.split(/\s+/);
      cur = '';
      for (const w of words) {
        if (cur && cur.length + 1 + w.length <= maxLen) {
          cur = `${cur} ${w}`;
        } else {
          if (cur) chunks.push(cur);
          cur = w.slice(0, maxLen);
        }
      }
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

export interface SynthesizedSpeechResult {
  ok: boolean;
  audioPath?: string;
  durationSec: number;
  wordTimestamps: CineStudioWordTimestamp[];
  providerUsed: 'edge' | 'gemini';
  voiceUsed?: string;
  error?: string;
}

function alignWordTimestampsToDisplayText(
  ttsWords: CineStudioWordTimestamp[],
  displayText: string
): CineStudioWordTimestamp[] {
  const displayTokens = displayText.trim().split(/\s+/).filter(Boolean);
  if (ttsWords.length === 0 || displayTokens.length === 0) return ttsWords;
  if (ttsWords.length === displayTokens.length) {
    return ttsWords.map((w, idx) => ({
      ...w,
      text: displayTokens[idx],
    }));
  }
  // If phonetic normalization changed word count (e.g. "CIA" -> "C I A"), map timing evenly across display tokens
  const totalStart = ttsWords[0].startSec;
  const totalEnd = ttsWords[ttsWords.length - 1].endSec;
  const totalDur = Math.max(0.4, totalEnd - totalStart);
  const weights = displayTokens.map((t) => Math.max(2, t.length));
  const sumW = weights.reduce((a, b) => a + b, 0) || 1;
  let cursor = totalStart;
  return displayTokens.map((tok, idx) => {
    const sliceDur = (weights[idx] / sumW) * totalDur;
    const end = idx === displayTokens.length - 1 ? totalEnd : Math.min(totalEnd, cursor + sliceDur);
    const out: CineStudioWordTimestamp = {
      text: tok,
      startSec: Number(cursor.toFixed(3)),
      endSec: Number(Math.max(cursor + 0.04, end).toFixed(3)),
    };
    cursor = out.endSec;
    return out;
  });
}

export async function synthesizeNarrationWithTimestamps(opts: {
  text: string;
  voiceId: string;
  voiceProvider: CineStudioVoiceProvider;
  voiceRate?: number;
  emotion?: CineStudioEmotion;
  preferLang?: string;
  customPronunciationDict?: Record<string, string>;
  outputDir: string;
  fileStem: string;
  strictVoiceLock?: boolean;
  signal?: AbortSignal;
}): Promise<SynthesizedSpeechResult> {
  const cleanText = String(opts.text || '').replace(/\s+/g, ' ').trim();
  if (!cleanText) {
    return { ok: false, durationSec: 0, wordTimestamps: [], providerUsed: 'edge', error: 'Texto vacío' };
  }
  if (opts.signal?.aborted) {
    return { ok: false, durationSec: 0, wordTimestamps: [], providerUsed: 'edge', error: 'Cancelado' };
  }

  const rateNum = Number.isFinite(opts.voiceRate) ? Math.max(0.8, Math.min(1.35, Number(opts.voiceRate))) : 1.0;
  const { rateStr, pitchStr } = emotionToProsody(opts.emotion, rateNum);

  const resolvedVoiceId =
    opts.voiceId && !opts.voiceId.startsWith('gemini:')
      ? opts.voiceId
      : defaultVoiceForLang(opts.preferLang || 'ES');
  const secondaryVoiceId = getSecondaryNeuralVoice(resolvedVoiceId, opts.preferLang);
  // Apply phonetic normalization ONLY to the text fed to TTS; ASS subtitles always display cleanText spelling
  const ttsText =
    normalizeTextForTts(cleanText, {
      language: opts.preferLang,
      voiceId: resolvedVoiceId,
      customDict: opts.customPronunciationDict,
    }) || cleanText;

  const runEdgeWithVoice = async (
    targetVoice: string,
    maxRetries: number
  ): Promise<SynthesizedSpeechResult | null> => {
    try {
      const mp3Path = path.join(opts.outputDir, `${opts.fileStem}.mp3`);
      const synth = await synthesizeEdgeNeuralMp3({
        text: ttsText,
        voiceId: targetVoice,
        rateStr,
        pitchStr,
        timeoutMs: 11_000,
        maxRetries,
        signal: opts.signal,
      });
      if (!synth.audioBuffer.length) return null;
      await fs.promises.writeFile(mp3Path, synth.audioBuffer);
      const rawProbedDur =
        (await probeClipDurationSec(mp3Path)) ||
        (synth.wordTimestamps.length > 0
          ? synth.wordTimestamps[synth.wordTimestamps.length - 1].endSec + 0.2
          : 4);

      // When exact WordBoundary timestamps exist, only trim leading silence (preserving internal cadence & exact karaoke sync).
      // Only trim mid-audio silences when no word timestamps are available.
      const hasExactWordBoundaries = synth.wordTimestamps.length > 0;
      const trimmedMp3Path = `${mp3Path}.trim.mp3`;
      let finalDur = rawProbedDur;
      try {
        const silenceFilter = hasExactWordBoundaries
          ? 'silenceremove=start_periods=1:start_duration=0.04:start_threshold=-42dB'
          : 'silenceremove=start_periods=1:start_duration=0.04:start_threshold=-42dB:stop_periods=-1:stop_duration=0.26:stop_threshold=-42dB';
        await runFfmpegClipRender(
          [
            '-y',
            '-threads',
            '1',
            '-i',
            mp3Path,
            '-af',
            silenceFilter,
            '-c:a',
            'libmp3lame',
            '-b:a',
            '128k',
            trimmedMp3Path,
          ],
          10_000,
          { signal: opts.signal }
        );
        if (fs.existsSync(trimmedMp3Path) && fs.statSync(trimmedMp3Path).size > 512) {
          const trimmedDur = await probeClipDurationSec(trimmedMp3Path);
          if (trimmedDur && trimmedDur > 0.35 && trimmedDur <= rawProbedDur + 0.15) {
            await moveFileCrossDeviceSafe(trimmedMp3Path, mp3Path);
            finalDur = trimmedDur;
          } else {
            await fs.promises.rm(trimmedMp3Path, { force: true }).catch(() => {});
          }
        }
      } catch {
        await fs.promises.rm(trimmedMp3Path, { force: true }).catch(() => {});
      }

      const voiceCircuit = getEdgeTtsVoiceCircuit(targetVoice);
      voiceCircuit.failures = 0;
      voiceCircuit.brokenUntil = 0;
      let alignedWords = hasExactWordBoundaries
        ? alignTrimmedWordTimestamps(
            alignWordTimestampsToDisplayText(synth.wordTimestamps, cleanText),
            rawProbedDur,
            finalDur
          )
        : estimateWordTimestampsProportional(cleanText, finalDur);
      if (!hasExactWordBoundaries && !opts.signal?.aborted) {
        const whisperLang = String(opts.preferLang || targetVoice).toLowerCase().startsWith('en') ? 'en' : 'es';
        const whisperNar = await withHardTimeout(
          transcribeNarrationAudioWithWhisper({
            audioPath: mp3Path,
            referenceText: cleanText,
            language: whisperLang,
            playbackRate: 1.0,
            workDir: opts.outputDir,
            fileStem: `${opts.fileStem}_wfb`,
            signal: opts.signal,
          }).catch(() => null),
          8_000,
          null
        );
        if (whisperNar?.ok && whisperNar.words.length > 0) {
          alignedWords = alignTrimmedWordTimestamps(whisperNar.words, finalDur, finalDur);
        }
      }
      return {
        ok: true,
        audioPath: mp3Path,
        durationSec: Number(finalDur.toFixed(2)),
        wordTimestamps: alignedWords,
        providerUsed: 'edge',
        voiceUsed: targetVoice,
      };
    } catch (err) {
      logger.info(
        { voiceId: targetVoice, reason: (err as Error)?.message?.slice(0, 120) },
        'cinestudio_edge_tts_attempt_failed'
      );
      return null;
    }
  };

  const strictVoiceLock = opts.strictVoiceLock !== false;
  const primaryCircuit = getEdgeTtsVoiceCircuit(resolvedVoiceId);

  const tryEdgeTts = async (): Promise<SynthesizedSpeechResult | null> => {
    if (opts.signal?.aborted) return null;
    if (Date.now() < primaryCircuit.brokenUntil) {
      if (!strictVoiceLock && secondaryVoiceId !== resolvedVoiceId) {
        const secCircuit = getEdgeTtsVoiceCircuit(secondaryVoiceId);
        if (Date.now() >= secCircuit.brokenUntil) {
          return withHardTimeout(runEdgeWithVoice(secondaryVoiceId, 1), 16_000, null);
        }
      }
      return null;
    }
    const primary = await withHardTimeout(runEdgeWithVoice(resolvedVoiceId, 3), 28_000, null);
    if (primary) return primary;

    if (strictVoiceLock) {
      if (!opts.signal?.aborted) {
        await new Promise((r) => setTimeout(r, 900));
        const primaryRetry = await withHardTimeout(runEdgeWithVoice(resolvedVoiceId, 2), 22_000, null);
        if (primaryRetry) return primaryRetry;
      }
    } else if (!opts.signal?.aborted && secondaryVoiceId !== resolvedVoiceId) {
      const secondary = await withHardTimeout(runEdgeWithVoice(secondaryVoiceId, 1), 16_000, null);
      if (secondary) return secondary;
    }

    primaryCircuit.failures += 1;
    if (primaryCircuit.failures >= 5) {
      const backoffMs = Math.min(30_000, 10_000 * Math.pow(2, Math.min(2, primaryCircuit.failures - 5)));
      primaryCircuit.brokenUntil = Date.now() + backoffMs;
      logger.info(
        { voiceId: resolvedVoiceId, backoffMs },
        'cinestudio_edge_tts_voice_circuit_opened'
      );
    }
    return null;
  };

  const tryGoogleHttpTts = async (): Promise<SynthesizedSpeechResult | null> => {
    if (opts.signal?.aborted) return null;
    const tempChunkFiles: string[] = [];
    const listPath = path.join(opts.outputDir, `${opts.fileStem}_httptts_list.txt`);
    try {
      const clauses = splitTextForShortTts(ttsText, 175);
      if (clauses.length === 0) return null;
      const prefLang = String(opts.preferLang || '').toUpperCase();
      const isNativeEnglishVoice =
        resolvedVoiceId.startsWith('en-') && !resolvedVoiceId.includes('Multilingual');
      const tl =
        prefLang === 'EN' || (!prefLang && isNativeEnglishVoice)
          ? 'en'
          : prefLang === 'LAT' || resolvedVoiceId.startsWith('es-MX') || resolvedVoiceId.startsWith('es-AR') || resolvedVoiceId.startsWith('es-US') || resolvedVoiceId.startsWith('es-CO')
            ? 'es-419'
            : 'es-ES';
      const segBuffers: Array<Buffer | null> = [];
      for (const clause of clauses) {
        if (opts.signal?.aborted) return null;
        const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(clause)}&tl=${encodeURIComponent(tl)}&client=tw-ob`;
        const res = await fetch(url, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          },
          signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(4_500)]) : AbortSignal.timeout(4_500),
        });
        if (!res.ok) {
          segBuffers.push(null);
          continue;
        }
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html') || ct.includes('application/json')) {
          segBuffers.push(null);
          continue;
        }
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length <= 512 || isHtmlOrErrorPayload(buf)) {
          segBuffers.push(null);
          continue;
        }
        segBuffers.push(buf);
      }
      const valid = segBuffers.filter((b): b is NonNullable<typeof b> => Boolean(b));
      if (valid.length === 0) return null;
      const mp3Path = path.join(opts.outputDir, `${opts.fileStem}.mp3`);
      if (valid.length === 1) {
        await fs.promises.writeFile(mp3Path, valid[0]);
      } else {
        for (let idx = 0; idx < valid.length; idx += 1) {
          const chunkFile = path.join(opts.outputDir, `${opts.fileStem}_chunk_${idx}.mp3`);
          await fs.promises.writeFile(chunkFile, valid[idx]);
          tempChunkFiles.push(chunkFile);
        }
        const concatList = tempChunkFiles
          .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
          .join('\n');
        await fs.promises.writeFile(listPath, concatList, 'utf8');
        await runFfmpegClipRender(
          [
            '-y',
            '-threads',
            '1',
            '-f',
            'concat',
            '-safe',
            '0',
            '-i',
            listPath,
            '-c:a',
            'libmp3lame',
            '-b:a',
            '128k',
            '-ar',
            '48000',
            '-ac',
            '2',
            mp3Path,
          ],
          15_000,
          { signal: opts.signal }
        );
      }
      const probed = await probeClipDurationSec(mp3Path);
      if (!probed || probed <= 0.1) {
        await fs.promises.rm(mp3Path, { force: true }).catch(() => {});
        return null;
      }
      let httpWords = estimateWordTimestampsProportional(cleanText, probed);
      if (!opts.signal?.aborted) {
        const whisperNar = await withHardTimeout(
          transcribeNarrationAudioWithWhisper({
            audioPath: mp3Path,
            referenceText: cleanText,
            language: tl.startsWith('en') ? 'en' : 'es',
            playbackRate: 1.0,
            workDir: opts.outputDir,
            fileStem: `${opts.fileStem}_http_wfb`,
            signal: opts.signal,
          }).catch(() => null),
          8_000,
          null
        );
        if (whisperNar?.ok && whisperNar.words.length > 0) {
          httpWords = alignTrimmedWordTimestamps(whisperNar.words, probed, probed);
        }
      }
      return {
        ok: true,
        audioPath: mp3Path,
        durationSec: Number(probed.toFixed(2)),
        wordTimestamps: httpWords,
        providerUsed: 'edge',
        voiceUsed: `http-fallback:${tl}`,
      };
    } catch {
      return null;
    } finally {
      await fs.promises.rm(listPath, { force: true }).catch(() => {});
      await Promise.all(tempChunkFiles.map((f) => fs.promises.rm(f, { force: true }).catch(() => {})));
    }
  };

  const edge = await tryEdgeTts();
  if (edge) return edge;

  const tryConfiguredFreeTts = async (): Promise<SynthesizedSpeechResult | null> => {
    if (opts.signal?.aborted) return null;
    try {
      const { synthesizeFreeFallbackTts } = await import('./cineStudioFreeTts.ts');
      const free = await synthesizeFreeFallbackTts({
        text: ttsText,
        voiceId: resolvedVoiceId,
        speed: rateNum,
        signal: opts.signal,
      });
      if (!free?.audioBuffer.length) return null;
      const mp3Path = path.join(opts.outputDir, `${opts.fileStem}.mp3`);
      await fs.promises.writeFile(mp3Path, free.audioBuffer);
      const probed = await probeClipDurationSec(mp3Path);
      if (!probed || probed <= 0.1) {
        await fs.promises.rm(mp3Path, { force: true }).catch(() => {});
        return null;
      }
      return {
        ok: true,
        audioPath: mp3Path,
        durationSec: Number(probed.toFixed(2)),
        wordTimestamps: estimateWordTimestampsProportional(cleanText, probed),
        providerUsed: 'edge',
        voiceUsed: `${free.provider}:${resolvedVoiceId}`,
      };
    } catch {
      return null;
    }
  };
  const freeTts = await tryConfiguredFreeTts();
  if (freeTts) return freeTts;

  if (!strictVoiceLock || Date.now() < primaryCircuit.brokenUntil) {
    const httpTts = await tryGoogleHttpTts();
    if (httpTts) return httpTts;
  }

  return {
    ok: false,
    durationSec: 0,
    wordTimestamps: estimateWordTimestampsProportional(cleanText, Math.max(3, cleanText.split(/\s+/).length * 0.36)),
    providerUsed: 'edge',
    error: 'No se pudo sintetizar la locución de voz.',
  };
}

export interface AssCueInput {
  startSec: number;
  endSec: number;
  text: string;
  words?: CineStudioWordTimestamp[];
  isClipDialogue?: boolean;
}

function formatAssTime(sec: number): string {
  const clean = Math.max(0, sec);
  const h = Math.floor(clean / 3600);
  const m = Math.floor((clean % 3600) / 60);
  const s = Math.floor(clean % 60);
  const cs = Math.min(99, Math.round((clean - Math.floor(clean)) * 100));
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function formatSrtTime(sec: number): string {
  const clean = Math.max(0, sec);
  const h = Math.floor(clean / 3600);
  const m = Math.floor((clean % 3600) / 60);
  const s = Math.floor(clean % 60);
  const ms = Math.min(999, Math.round((clean - Math.floor(clean)) * 1000));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function escapeAssText(text: string): string {
  return String(text || '')
    .replace(/\\/g, '')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .replace(/\r?\n+/g, '\\N')
    .trim();
}

function normalizeEmphasisToken(token: string): string {
  return token
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function chunkWordsForDynamicCaptions(
  words: CineStudioWordTimestamp[],
  offsetBaseSec: number,
  maxWordsPerChunk = 3,
  maxCharsPerChunk = 28
): AssCueInput[] {
  const sorted = normalizeCaptionWords(words);
  const size = Math.max(1, Math.floor(maxWordsPerChunk) || 1);
  const charCap = Math.max(12, Math.floor(maxCharsPerChunk) || 28);
  if (!sorted.length) return [];
  const minGroupDur = size === 1 ? 0.08 : 0.3;
  const chunks: AssCueInput[] = [];
  let i = 0;
  while (i < sorted.length) {
    const slice: CineStudioWordTimestamp[] = [sorted[i]];
    let curChars = sorted[i].text.length;
    let nextIdx = i + 1;
    while (nextIdx < sorted.length && slice.length < size) {
      const prev = slice[slice.length - 1];
      const candidate = sorted[nextIdx];
      // Respect natural speech pauses and sentence endings so karaoke blocks lock cleanly to cadence
      if (candidate.startSec - prev.endSec >= 0.30) break;
      if (/[.?!…]$/.test(prev.text)) break;
      const nextChars = curChars + 1 + candidate.text.length;
      if (size > 1 && nextChars > charCap) break;
      slice.push(candidate);
      curChars = nextChars;
      nextIdx += 1;
    }
    // Pull trailing short (<=3 char) orphan word or avoid leaving a dangling connector/article at end of chunk
    const DANGLING_CONNECTORS = new Set([
      'de', 'del', 'el', 'la', 'los', 'las', 'un', 'una', 'que', 'y', 'o', 'en', 'a', 'al', 'por', 'con', 'su', 'sus', 'no', 'si',
      'the', 'a', 'an', 'to', 'of', 'in', 'on', 'at', 'for', 'and', 'or', 'is', 'my',
    ]);
    if (size >= 2 && nextIdx < sorted.length && slice.length < 4) {
      const prev = slice[slice.length - 1];
      const nextWord = sorted[nextIdx];
      const prevNorm = prev.text.toLowerCase().replace(/[^a-záéíóúüñ]/g, '');
      const isLastOrphan =
        nextIdx === sorted.length - 1 &&
        nextWord.text.replace(/[^a-zA-Z0-9áéíóúüñÁÉÍÓÚÜÑ]/g, '').length <= 3;
      const isDanglingConnector =
        DANGLING_CONNECTORS.has(prevNorm) &&
        curChars + 1 + nextWord.text.length <= charCap + 6;
      if (
        (isLastOrphan || isDanglingConnector) &&
        nextWord.startSec - prev.endSec < 0.30 &&
        !/[.?!…]$/.test(prev.text)
      ) {
        slice.push(nextWord);
        nextIdx += 1;
      }
    }
    const startSec = offsetBaseSec + slice[0].startSec;
    const nextStart = sorted[nextIdx]?.startSec ?? Infinity;
    const lastWordEnd = slice[slice.length - 1].endSec;
    const naturalEnd = Math.max(lastWordEnd, slice[0].startSec + minGroupDur);
    // Hide caption cleanly during long pauses (>0.75s) instead of lingering on screen
    const cappedPauseEnd =
      nextStart - lastWordEnd >= 0.75 ? Math.min(naturalEnd, lastWordEnd + 0.22) : naturalEnd;
    const endSec = offsetBaseSec + Math.min(nextStart, cappedPauseEnd);
    i = nextIdx;
    if (endSec <= startSec) continue;
    chunks.push({
      startSec,
      endSec,
      text: slice.map((w) => w.text).join(' '),
      words: slice.map((w) => ({
        ...w,
        startSec: offsetBaseSec + w.startSec,
        endSec: offsetBaseSec + w.endSec,
      })),
    });
  }
  return chunks;
}

function hexColorToAss(hex: string | undefined, fallbackAss: string): string {
  const s = String(hex || '').trim();
  const m = /^#([0-9a-fA-F]{6})$/.exec(s);
  if (!m) return fallbackAss;
  const rr = m[1].slice(0, 2).toUpperCase();
  const gg = m[1].slice(2, 4).toUpperCase();
  const bb = m[1].slice(4, 6).toUpperCase();
  return `&H00${bb}${gg}${rr}`;
}

let cachedInstalledFontsLower: Map<string, string> | null = null;

export function resolveAvailableAssFont(requestedFont: string): {
  fontName: string;
  charWidthFactor: number;
} {
  if (!cachedInstalledFontsLower) {
    cachedInstalledFontsLower = new Map<string, string>();
    try {
      const out = execFileSync('fc-list', [':', 'family'], {
        timeout: 2_500,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      for (const rawLine of String(out || '').split(/\r?\n/)) {
        for (const fam of rawLine.split(',')) {
          const clean = fam.trim();
          if (clean) {
            const key = clean.toLowerCase();
            if (!cachedInstalledFontsLower.has(key)) {
              cachedInstalledFontsLower.set(key, clean);
            }
          }
        }
      }
    } catch {
      // fontconfig unavailable; fall back conservatively to DejaVu Sans metrics
    }
  }
  const cleanReq = String(requestedFont || 'Montserrat').replace(/[,\r\n]/g, '').trim() || 'Montserrat';
  const reqMatch = cachedInstalledFontsLower.get(cleanReq.toLowerCase());
  if (reqMatch) {
    const isWide = /dejavu|ubuntu|verdana/i.test(reqMatch);
    return { fontName: reqMatch, charWidthFactor: isWide ? 0.68 : 0.61 };
  }
  for (const fallback of [
    'Montserrat',
    'Roboto',
    'Lato',
    'Open Sans',
    'Inter',
    'Noto Sans',
    'Liberation Sans',
    'DejaVu Sans',
  ]) {
    const found = cachedInstalledFontsLower.get(fallback.toLowerCase());
    if (found) {
      const isWide = /dejavu|ubuntu|verdana/i.test(found);
      return { fontName: found, charWidthFactor: isWide ? 0.68 : 0.61 };
    }
  }
  return { fontName: 'DejaVu Sans', charWidthFactor: 0.68 };
}

const VIRAL_KARAOKE_CAPTIONS = CAPTION_STUDIO_PRESETS.find((preset) => preset.id === 'viral_karaoke')!;

export function buildAssSubtitleDocument(opts: {
  cues: AssCueInput[];
  preset: CineStudioSubtitlePreset;
  width: number;
  height: number;
  emphasisWords?: string[];
  captionsConfig?: CineStudioProject['captionsConfig'];
  isClipDialogue?: boolean;
}): string {
  const { cues, preset, width, height, captionsConfig } = opts;
  if (preset === 'none' || cues.length === 0) return '';

  const emphasisSet = new Set(
    (opts.emphasisWords || [])
      .map((w) => normalizeEmphasisToken(w))
      .filter((w) => w.length >= 2)
  );

  const isVertical = height > width;
  const maxWordsPerBlock =
    typeof captionsConfig?.maxWordsPerBlock === 'number' && captionsConfig.maxWordsPerBlock >= 1
      ? Math.min(8, Math.floor(captionsConfig.maxWordsPerBlock))
      : null;
  const defaultFontSize = Math.round(
    preset === 'mrbeast_style'
      ? Math.max(38, height * (isVertical ? 0.045 : 0.055))
      : preset === 'single_word_flash' || preset === 'word_pop'
        ? Math.max(36, height * (isVertical ? 0.043 : 0.052))
        : preset === 'impact'
          ? Math.max(36, height * (isVertical ? 0.042 : 0.051))
          : preset === 'cinematic_bold'
            ? Math.max(34, height * (isVertical ? 0.041 : 0.05))
            : preset === 'kinetic_glow_center'
              ? Math.max(32, height * (isVertical ? 0.04 : 0.048))
              : preset === 'viral_karaoke'
                ? Math.max(
                    34,
                    height *
                      (isVertical
                        ? VIRAL_KARAOKE_CAPTIONS.fontSizePx / 1280
                        : (0.048 * VIRAL_KARAOKE_CAPTIONS.fontSizePx) / 50)
                  )
              : preset === 'neon_pop' || preset === 'bounce' || preset === 'progressive_highlight'
                ? Math.max(34, height * (isVertical ? 0.039 : 0.048))
                : preset === 'clean_white' || preset === 'cinematic_storytelling'
                  ? Math.max(30, height * (isVertical ? 0.035 : 0.043))
                  : Math.max(26, height * (isVertical ? 0.033 : 0.04))
  );
  const baseFontSize =
    typeof captionsConfig?.fontSize === 'number' && Number.isFinite(captionsConfig.fontSize)
      ? Math.max(
          22,
          Math.min(
            120,
            Math.round(captionsConfig.fontSize * (isVertical ? height / 1280 : height / 720))
          )
        )
      : defaultFontSize;
  const clipFontSize = Math.max(28, Math.round(54 * (isVertical ? height / 1280 : height / 720)));
  const rawFont = String(captionsConfig?.fontFamily || '').replace(/[,\r\n]/g, '').trim();
  const { fontName, charWidthFactor } = resolveAvailableAssFont(rawFont ? rawFont.slice(0, 48) : 'Montserrat');
  // TikTok / Reels / Shorts Safe Zone (~73.5% height on 9:16 -> MarginV=0.265*H, MarginL=0.088*W, MarginR=0.152*W)
  const safeZone = captionsConfig?.safeZone || 'tiktok';
  const respectSafeZone = captionsConfig?.respectSafeZone !== false;
  const pos = captionsConfig?.position || 'lower_middle';
  const minSafeMarginV = isVertical
    ? Math.round(height * (safeZone === 'tiktok' ? 0.265 : safeZone === 'reels' ? 0.24 : 0.22))
    : Math.round(height * 0.08);
  const rawMarginV =
    preset === 'kinetic_glow_center' || pos === 'center'
      ? Math.round(height * (isVertical ? 0.38 : 0.24))
      : pos === 'upper_middle'
        ? Math.round(height * (isVertical ? 0.62 : 0.65))
        : pos === 'bottom_safe'
          ? Math.round(height * (isVertical ? 0.24 : 0.08))
          : Math.round(height * (isVertical ? 0.265 : 0.08));
  const marginV = respectSafeZone ? Math.max(minSafeMarginV, rawMarginV) : rawMarginV;
  // Keep horizontal margins symmetric so subtitles stay centered directly under speakers on 9:16
  const marginL = isVertical && respectSafeZone ? Math.round(width * 0.09) : Math.round(width * 0.075);
  const marginR = isVertical && respectSafeZone ? Math.round(width * 0.09) : Math.round(width * 0.075);
  const italicFlag = 0; // Clean modern cinema typography for narrator
  const spacingVal = preset === 'kinetic_glow_center' ? 2.0 : 0.5;

  // ASS colors are &HAABBGGRR
  const baseStyleConfig =
    preset === 'mrbeast_style'
      ? {
          primary: '&H00FFFFFF',
          secondary: '&H005EC522', // #22C55E green pop
          outline: '&H00000000',
          back: '&H95000000',
          borderStyle: 1,
          outlineW: 6.0,
          shadow: 3.2,
        }
      : preset === 'word_pop'
        ? {
            primary: '&H00FFFFFF',
            secondary: '&H00F8BD38', // #38BDF8 electric sky
            outline: '&H00000000',
            back: '&H88000000',
            borderStyle: 1,
            outlineW: 5.0,
            shadow: 2.6,
          }
        : preset === 'progressive_highlight'
          ? {
              primary: '&H00FFFFFF',
              secondary: '&H0047E0FD', // #FDE047 bright yellow
              outline: '&H00000000',
              back: '&H85000000',
              borderStyle: 1,
              outlineW: 4.0,
              shadow: 2.2,
            }
          : preset === 'bounce'
            ? {
                primary: '&H00FFFFFF',
                secondary: '&H008571FB', // #FB7185 coral rose
                outline: '&H00000000',
                back: '&H88000000',
                borderStyle: 1,
                outlineW: 4.6,
                shadow: 2.5,
              }
            : preset === 'impact'
              ? {
                  primary: '&H00FFFFFF',
                  secondary: '&H004444EF', // #EF4444 crisp crimson
                  outline: '&H00000000',
                  back: '&H98000000',
                  borderStyle: 1,
                  outlineW: 5.5,
                  shadow: 3.0,
                }
              : preset === 'cinematic_storytelling'
                ? {
                    primary: '&H00EEF5F8',
                    secondary: '&H0024BFFB', // #FBBF24 warm amber
                    outline: '&H000B0909',
                    back: '&H8509090B',
                    borderStyle: 1,
                    outlineW: 3.4,
                    shadow: 2.4,
                  }
                : preset === 'clean_white'
                  ? {
                      primary: '&H00FFFFFF',
                      secondary: '&H00FFFFFF',
                      outline: '&H00000000',
                      back: '&H80000000',
                      borderStyle: 1,
                      outlineW: 3.6,
                      shadow: 2.0,
                    }
                  : preset === 'minimal_premium'
                    ? {
                        primary: '&H00FAF8F8',
                        secondary: '&H00F8BD38',
                        outline: '&H000A0605',
                        back: '&HC40A0805',
                        borderStyle: 3,
                        outlineW: 2.6,
                        shadow: 0,
                      }
                    : preset === 'kinetic_glow_center'
      ? {
          primary: '&H00FFFFFF',
          secondary: '&H0000D6FF',
          outline: '&H00000000',
          back: '&H80000000',
          borderStyle: 1,
          outlineW: 4.2,
          shadow: 2.4,
        }
      : preset === 'cinematic_bold'
        ? {
            primary: '&H00FFFFFF',
            secondary: '&H0000D6FF',
            outline: '&H00000000',
            back: '&H90000000',
            borderStyle: 1,
            outlineW: 4.6,
            shadow: 2.6,
          }
        : preset === 'single_word_flash'
          ? {
              primary: '&H00FFFFFF',
              secondary: '&H0000D6FF',
              outline: '&H00000000',
              back: '&H85000000',
              borderStyle: 1,
              outlineW: 4.6,
              shadow: 2.4,
            }
          : preset === 'viral_karaoke'
            ? {
                primary: '&H00FFFFFF', // crisp white base; active word highlighted discretely via inline override
                secondary: '&H0000D6FF',
                outline: '&H00000000',
                back: '&H85000000',
                borderStyle: 1,
                outlineW: VIRAL_KARAOKE_CAPTIONS.strokeWidth,
                shadow: 2.4,
              }
            : preset === 'neon_pop'
              ? {
                  primary: '&H00FFFFFF',
                  secondary: '&H0000D6FF',
                  outline: '&H000A0A14',
                  back: '&H90080812',
                  borderStyle: 1,
                  outlineW: 4.2,
                  shadow: 2.2,
                }
              : preset === 'bold_yellow'
                ? {
                    primary: '&H0000D6FF',
                    secondary: '&H0000D6FF',
                    outline: '&H00000000',
                    back: '&H90000000',
                    borderStyle: 1,
                    outlineW: 4.2,
                    shadow: 2.2,
                  }
                : {
                    // cinema_minimal
                    primary: '&H00F8F8FA',
                    secondary: '&H00F8F8FA',
                    outline: '&H0005060A',
                    back: '&HB505060A',
                    borderStyle: 3,
                    outlineW: 2.4,
                    shadow: 0,
                  };

  const usesDiscreteWordHighlight =
    preset === 'viral_karaoke' ||
    preset === 'mrbeast_style' ||
    preset === 'word_pop' ||
    preset === 'progressive_highlight' ||
    preset === 'bounce' ||
    preset === 'impact' ||
    preset === 'neon_pop' ||
    captionsConfig?.animation === 'word_pop';
  const styleConfig = {
    ...baseStyleConfig,
    primary: hexColorToAss(captionsConfig?.primaryColor, baseStyleConfig.primary),
    secondary: hexColorToAss(captionsConfig?.activeColor, baseStyleConfig.secondary),
    outline: hexColorToAss(captionsConfig?.strokeColor, baseStyleConfig.outline),
    outlineW:
      typeof captionsConfig?.strokeWidth === 'number' && Number.isFinite(captionsConfig.strokeWidth)
        ? Math.max(1, Math.min(10, Number(captionsConfig.strokeWidth.toFixed(1))))
        : baseStyleConfig.outlineW,
  };
  const emphasisAssHex = hexColorToAss(captionsConfig?.activeColor, baseStyleConfig.secondary);
  const resetPrimaryAssHex = hexColorToAss(captionsConfig?.primaryColor, baseStyleConfig.primary);
  const clipPrimaryAssHex = hexColorToAss(captionsConfig?.primaryColor, '&H00F2F2F2');
  const dimmedAssHex = '&H00B8A394'; // muted slate for upcoming words in progressive_highlight
  const forceUppercasePreset =
    preset === 'mrbeast_style' || preset === 'word_pop' || preset === 'impact';

  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Main,${fontName},${baseFontSize},${styleConfig.primary},${styleConfig.secondary},${styleConfig.outline},${styleConfig.back},-1,${italicFlag},0,0,100,100,${spacingVal},0,${styleConfig.borderStyle},${styleConfig.outlineW},${styleConfig.shadow},2,${marginL},${marginR},${marginV},1`,
    `Style: ClipDialogue,${fontName},${clipFontSize},${clipPrimaryAssHex},${emphasisAssHex},&H00000000,&H88000000,-1,0,0,0,100,100,0.4,0,1,5.2,2.8,2,${marginL},${marginR},${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  // Safe character budget per line inside (width - marginL - marginR), calibrated to the resolved font's real width
  const usableWidthPx = Math.max(220, width - marginL - marginR);
  const maxCharsPerLine = Math.max(11, Math.floor(usableWidthPx / (baseFontSize * charWidthFactor)));
  const maxAllowedLines = captionsConfig?.maxLines === 1 ? 1 : 2;

  const isEmphasized = (wordText: string): boolean => {
    if (emphasisSet.size === 0) return false;
    const norm = normalizeEmphasisToken(wordText);
    return norm.length >= 2 && emphasisSet.has(norm);
  };

  // Width-aware line wrapping preventing 1-3 char orphans on line 2
  const wrapTextLines = (rawText: string, charLimit = maxCharsPerLine): string[] => {
    const cleaned = cleanDialogueSubtitleText(rawText);
    if (!cleaned) return [];
    const toks = cleaned.split(/\s+/).filter(Boolean);
    if (toks.length === 0) return [];
    if (maxAllowedLines === 1) return [toks.join(' ')];
    if (toks.length === 2 && toks.join(' ').length > charLimit) {
      return [toks[0], toks[1]];
    }
    if (toks.length <= 4 && toks.join(' ').length <= charLimit * 1.45) {
      return wrapCaptionTokens(toks, 2).split('\\N');
    }
    const lines: string[] = [];
    let currentWords: string[] = [];
    let currentChars = 0;
    for (const tok of toks) {
      const nextChars = currentWords.length > 0 ? currentChars + 1 + tok.length : tok.length;
      const exceedsWords = Boolean(maxWordsPerBlock && currentWords.length >= maxWordsPerBlock);
      const exceedsChars = currentWords.length > 0 && nextChars > charLimit;
      if ((exceedsWords || exceedsChars) && lines.length < maxAllowedLines - 1) {
        lines.push(currentWords.join(' '));
        currentWords = [tok];
        currentChars = tok.length;
      } else {
        currentWords.push(tok);
        currentChars = nextChars;
      }
    }
    if (currentWords.length > 0) lines.push(currentWords.join(' '));
    // Re-balance if line 2 ended with a 1-3 char single-word orphan
    if (lines.length === 2) {
      const w1 = lines[0].split(/\s+/);
      const w2 = lines[1].split(/\s+/);
      if (w2.length === 1 && w2[0].replace(/[^a-zA-Z0-9áéíóúüñÁÉÍÓÚÜÑ]/g, '').length <= 3 && w1.length >= 2) {
        w2.unshift(w1.pop()!);
        return [w1.join(' '), w2.join(' ')];
      }
    }
    return lines;
  };

  const events: string[] = [];
  for (const cue of cues) {
    if (cue.endSec <= cue.startSec) continue;

    // Secondary style for original movie dialogue inside "clip" segments:
    // Use crisp wrapped word-level karaoke highlighting with subtle TikTok spring pop.
    if (cue.isClipDialogue || opts.isClipDialogue) {
      const clipCharLimit = Math.max(15, Math.floor(usableWidthPx / (clipFontSize * charWidthFactor)));
      if (cue.words && cue.words.length > 0 && usesDiscreteWordHighlight) {
        const cleanClipWords = cue.words
          .map((w) => {
            const rawToken =
              typeof w.text === 'string'
                ? w.text
                : String((w as { word?: unknown }).word ?? '');
            return { ...w, text: cleanDialogueSubtitleText(rawToken) };
          })
          .filter((w) => w.text.length > 0 && Number.isFinite(w.startSec) && Number.isFinite(w.endSec));
        if (cleanClipWords.length > 0) {
          const clipWrappedLines = wrapTextLines(
            cleanClipWords.map((w) => w.text).join(' '),
            clipCharLimit
          );
          const clipLineBreaks = new Set<number>();
          if (clipWrappedLines.length > 1) {
            let wordCursor = 0;
            for (let li = 0; li < clipWrappedLines.length - 1; li += 1) {
              const count = clipWrappedLines[li].split(/\s+/).filter(Boolean).length;
              wordCursor += count;
              if (wordCursor > 0) clipLineBreaks.add(wordCursor - 1);
            }
          }
          for (let wi = 0; wi < cleanClipWords.length; wi += 1) {
            const activeWord = cleanClipWords[wi];
            const wStart = Math.max(cue.startSec, activeWord.startSec);
            const hasNext = wi + 1 < cleanClipWords.length;
            const nextWStart = hasNext ? cleanClipWords[wi + 1].startSec : cue.endSec;
            const wEnd = hasNext
              ? Math.min(cue.endSec, nextWStart)
              : Math.min(cue.endSec, Math.max(activeWord.endSec, nextWStart));
            if (wEnd <= wStart + 0.02) continue;
            const renderedWords = cleanClipWords
              .map((w, idx) => {
                const displayTok = forceUppercasePreset ? w.text.toUpperCase() : w.text;
                const safeTok = escapeAssText(displayTok);
                const sep = idx === 0 ? '' : clipLineBreaks.has(idx - 1) ? '\\N' : ' ';
                if (idx === wi) {
                  return `${sep}{\\c${emphasisAssHex}&\\fscx116\\fscy116\\t(0,80,\\fscx100\\fscy100)}${safeTok}{\\c${clipPrimaryAssHex}&}`;
                }
                return `${sep}{\\c${clipPrimaryAssHex}&}${safeTok}`;
              })
              .join('');
            const start = formatAssTime(wStart);
            const end = formatAssTime(wEnd);
            events.push(`Dialogue: 0,${start},${end},ClipDialogue,,0,0,0,,${renderedWords}`);
          }
          continue;
        }
      }
      const clipLines = wrapTextLines(
        forceUppercasePreset ? cue.text.toUpperCase() : cue.text,
        clipCharLimit
      );
      if (clipLines.length === 0) continue;
      const start = formatAssTime(cue.startSec);
      const end = formatAssTime(cue.endSec);
      const body = `{\\fad(45,45)}${clipLines.map(escapeAssText).join('\\N')}`;
      events.push(`Dialogue: 0,${start},${end},ClipDialogue,,0,0,0,,${body}`);
      continue;
    }

    const wrappedLines = wrapTextLines(cue.text);
    const sanitizedCueText = wrappedLines.join(' ');
    if (!sanitizedCueText) continue;

    // Discrete full-word highlight + word_pop driven by Edge-TTS WordBoundary (NO \kf character sweep!)
    if (usesDiscreteWordHighlight && cue.words && cue.words.length > 0) {
      const cleanedWords = normalizeCaptionWords(
        cue.words
          .map((w) => {
            const rawToken =
              typeof w.text === 'string'
                ? w.text
                : String((w as { word?: unknown }).word ?? '');
            return { ...w, text: cleanDialogueSubtitleText(rawToken) };
          })
          .filter((w) => Boolean(w.text))
      );
      if (cleanedWords.length > 0) {
        const mainWrappedLines =
          maxAllowedLines === 1
            ? [cleanedWords.map((w) => w.text).join(' ')]
            : wrapTextLines(
                cleanedWords.map((w) => w.text).join(' '),
                maxCharsPerLine
              );
        const wordLineBreakAfter = new Set<number>();
        if (mainWrappedLines.length > 1) {
          let wordCursor = 0;
          for (let li = 0; li < mainWrappedLines.length - 1; li += 1) {
            wordCursor += mainWrappedLines[li].split(/\s+/).filter(Boolean).length;
            if (wordCursor > 0) wordLineBreakAfter.add(wordCursor - 1);
          }
        }

        for (let activeIdx = 0; activeIdx < cleanedWords.length; activeIdx += 1) {
          const wStart =
            activeIdx === 0
              ? Math.min(cue.startSec, cleanedWords[0].startSec)
              : cleanedWords[activeIdx].startSec;
          const hasNext = activeIdx + 1 < cleanedWords.length;
          const wEnd = hasNext
            ? cleanedWords[activeIdx + 1].startSec
            : Math.max(cue.endSec, cleanedWords[activeIdx].endSec);
          if (wEnd <= wStart + 0.01) continue;

          const parts = cleanedWords.map((w, idx) => {
            const rawW = forceUppercasePreset ? w.text.toUpperCase() : w.text;
            const safeW = escapeAssText(rawW);
            const sep = idx === 0 ? '' : wordLineBreakAfter.has(idx - 1) ? '\\N' : ' ';
            if (idx === activeIdx) {
              if (preset === 'mrbeast_style' || preset === 'bounce') {
                return `${sep}{\\c${emphasisAssHex}&\\fscx116\\fscy116\\t(0,85,\\fscx100\\fscy100)}${safeW}{\\c${resetPrimaryAssHex}&}`;
              }
              if (preset === 'impact') {
                return `${sep}{\\c${emphasisAssHex}&\\fscx112\\fscy112\\t(0,65,\\fscx102\\fscy102)}${safeW}{\\c${resetPrimaryAssHex}&}`;
              }
              return `${sep}{\\c${emphasisAssHex}&\\fscx108\\fscy108\\t(0,60,\\fscx100\\fscy100)}${safeW}{\\c${resetPrimaryAssHex}&}`;
            }
            if (preset === 'progressive_highlight' && idx > activeIdx) {
              return `${sep}{\\c${dimmedAssHex}&}${safeW}{\\c${resetPrimaryAssHex}&}`;
            }
            if (isEmphasized(w.text)) {
              return `${sep}{\\c${emphasisAssHex}&}${safeW}{\\c${resetPrimaryAssHex}&}`;
            }
            return `${sep}{\\c${resetPrimaryAssHex}&}${safeW}`;
          });
          events.push(
            `Dialogue: 0,${formatAssTime(wStart)},${formatAssTime(wEnd)},Main,,0,0,0,,${parts.join('')}`
          );
        }
        continue;
      }
    }

    const start = formatAssTime(cue.startSec);
    const end = formatAssTime(cue.endSec);
    let bodyText = '';

    if (preset === 'single_word_flash' || preset === 'word_pop') {
      const baseWord = forceUppercasePreset ? sanitizedCueText.toUpperCase() : sanitizedCueText;
      const cleanWord = escapeAssText(baseWord).replace(/[.,;:!?¡¿]+$/g, '') || escapeAssText(baseWord);
      const colorOverride = isEmphasized(cleanWord) || preset === 'word_pop' ? `\\c${emphasisAssHex}&` : '';
      bodyText = `{${colorOverride}\\fscx94\\fscy94\\t(0,55,\\fscx105\\fscy105)}${cleanWord}`;
    } else if (preset === 'cinematic_bold' || preset === 'cinematic_storytelling') {
      const formattedLines = wrappedLines.map((ln) =>
        escapeAssText(ln)
          .split(/\s+/)
          .filter(Boolean)
          .map((tok) =>
            isEmphasized(tok)
              ? `{\\c${emphasisAssHex}&\\fscx106\\fscy106}${tok}{\\c${resetPrimaryAssHex}&\\fscx100\\fscy100}`
              : tok
          )
          .join(' ')
      );
      bodyText = `{\\fad(35,35)}${formattedLines.join('\\N')}`;
    } else if (preset === 'kinetic_glow_center') {
      const tokens = escapeAssText(sanitizedCueText.toUpperCase()).split(/\s+/).filter(Boolean);
      if (tokens.length >= 2) {
        const head = tokens.slice(0, -1).join(' ');
        const tail = tokens[tokens.length - 1];
        bodyText = `{\\blur1.2\\fad(40,40)}{\\c${resetPrimaryAssHex}&}${head}\\N{\\c${emphasisAssHex}&}${tail}`;
      } else {
        bodyText = `{\\blur1.2\\fad(40,40)}{\\c${emphasisAssHex}&}${tokens.join(' ')}`;
      }
    } else {
      const finalLines = forceUppercasePreset
        ? wrappedLines.map((ln) => escapeAssText(ln.toUpperCase()))
        : wrappedLines.map(escapeAssText);
      bodyText = finalLines.join('\\N');
    }

    events.push(`Dialogue: 0,${start},${end},Main,,0,0,0,,${bodyText}`);
  }

  // Bridge micro-gaps (<= 0.25s) and clamp negative overlaps between consecutive same-style events
  const toCs = (ts: string): number | null => {
    const m = ts.match(/^(\d+):(\d{2}):(\d{2})\.(\d{2})$/);
    if (!m) return null;
    return Number(m[1]) * 360000 + Number(m[2]) * 6000 + Number(m[3]) * 100 + Number(m[4]);
  };
  const maxBridgeCs = 25;
  const keepEvents: string[] = [];
  for (let i = 0; i < events.length; i += 1) {
    let curLine = events[i];
    if (i < events.length - 1) {
      const curParts = curLine.split(',');
      const nextParts = events[i + 1].split(',');
      if (curParts.length >= 10 && nextParts.length >= 10 && curParts[3] === nextParts[3]) {
        const curStartCs = toCs(curParts[1]);
        const curEndCs = toCs(curParts[2]);
        const nextStartCs = toCs(nextParts[1]);
        if (curStartCs !== null && curEndCs !== null && nextStartCs !== null) {
          const gapCs = nextStartCs - curEndCs;
          if (gapCs > 0 && gapCs <= maxBridgeCs) {
            curParts[2] = nextParts[1];
            curLine = curParts.join(',');
          } else if (gapCs < 0) {
            if (nextStartCs <= curStartCs) {
              continue;
            }
            curParts[2] = nextParts[1];
            curLine = curParts.join(',');
          }
        }
      }
    }
    keepEvents.push(curLine);
  }

  return [...header, ...keepEvents, ''].join('\n');
}

export function buildSrtDocument(cues: AssCueInput[]): string {
  return cues
    .filter((c) => c.endSec > c.startSec && c.text.trim())
    .map((c, idx) => `${idx + 1}\n${formatSrtTime(c.startSec)} --> ${formatSrtTime(c.endSec)}\n${c.text.trim()}\n`)
    .join('\n');
}

export function buildVideoColorGradeFilter(grade: CineStudioColorGrade): string {
  switch (grade) {
    case 'topaz_4k_crisp':
      return 'unsharp=5:5:0.55:3:3:0.0,eq=contrast=1.08:saturation=1.14:gamma_r=1.02:gamma_b=0.98';
    case 'teal_orange':
      return 'eq=contrast=1.08:saturation=1.18:gamma_r=1.03:gamma_b=0.98';
    case 'dark_thriller':
      return 'eq=contrast=1.14:brightness=-0.03:saturation=0.80:gamma_b=1.04';
    case 'vibrant_hdr':
      return 'eq=contrast=1.10:saturation=1.24:gamma=1.04';
    case 'retro_vhs':
      return 'eq=contrast=1.04:saturation=0.86:gamma_r=1.04:gamma_b=0.95';
    default:
      return '';
  }
}

export async function generateAdaptiveMusicBed(opts: {
  mood: CineStudioMusicMood;
  durationSec: number;
  outputPath: string;
  signal?: AbortSignal;
}): Promise<boolean> {
  if (opts.mood === 'none' || opts.durationSec < 2) return false;
  const dur = Math.max(2, Math.min(900, opts.durationSec));
  const fadeOutStart = Math.max(0.5, dur - 2.2);

  // Prefer curated local instrumental loops under /assets/music/
  const staticAssetName =
    opts.mood === 'dark_thriller' || opts.mood === 'dark_tension'
      ? 'dark_thriller.mp3'
      : opts.mood === 'emotional_drama' || opts.mood === 'emotional_piano'
        ? 'emotional_drama.mp3'
        : 'epic_tension.mp3';
  const staticAssetPath = path.join(ROOT_DIR, 'assets', 'music', staticAssetName);

  if (fs.existsSync(staticAssetPath)) {
    try {
      await runFfmpegClipRender(
        [
          '-y',
          '-threads',
          '1',
          '-stream_loop',
          '-1',
          '-i',
          staticAssetPath,
          '-t',
          dur.toFixed(2),
          '-af',
          `aformat=sample_rates=48000:channel_layouts=stereo,afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=2.0`,
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          opts.outputPath,
        ],
        25_000,
        { signal: opts.signal }
      );
      if (fs.existsSync(opts.outputPath) && fs.statSync(opts.outputPath).size > 1024) {
        return true;
      }
    } catch (err) {
      logger.warn(
        { mood: opts.mood, asset: staticAssetName, err: (err as Error)?.message },
        'cinestudio_music_bed_asset_failed'
      );
      return false;
    }
  }

  // Do not synthesize artificial sine-wave beeps when curated MP3 assets are absent.
  logger.warn(
    { mood: opts.mood, expectedPath: staticAssetPath },
    'cinestudio_music_bed_asset_missing'
  );
  return false;
}

export interface CineStudioSfxAssets {
  hookBoomPath: string;
  whooshPath: string;
  riserPath: string;
}

let sfxGenerationPromise: Promise<CineStudioSfxAssets> | null = null;

/**
 * Generates WAV SFX assets under `/assets/sfx/` on first use (idempotent).
 * Optional Freesound downloads are used only when FREESOUND_API_KEY is set; otherwise local synthesis.
 */
export async function ensureCineStudioSfxAssets(): Promise<CineStudioSfxAssets> {
  const sfxDir = path.join(ROOT_DIR, 'assets', 'sfx');
  const hookBoomPath = path.join(sfxDir, 'hook_boom.wav');
  const whooshPath = path.join(sfxDir, 'whoosh.wav');
  const riserPath = path.join(sfxDir, 'riser.wav');

  const isValidWav = (p: string): boolean => {
    try {
      return fs.existsSync(p) && fs.statSync(p).size > 4096;
    } catch {
      return false;
    }
  };

  if (isValidWav(hookBoomPath) && isValidWav(whooshPath) && isValidWav(riserPath)) {
    return { hookBoomPath, whooshPath, riserPath };
  }

  if (process.env.FREESOUND_API_KEY?.trim()) {
    try {
      const { downloadFreesoundEffect } = await import('./cineStudioFreeMedia.ts');
      await fs.promises.mkdir(sfxDir, { recursive: true });
      const fetchSfx = async (query: string, wavPath: string) => {
        if (isValidWav(wavPath)) return;
        const mp3Path = wavPath.replace(/\.wav$/i, '.freesound.mp3');
        if (!(await downloadFreesoundEffect({ query, outputPath: mp3Path }))) return;
        try {
          await runFfmpegClipRender(
            ['-y', '-i', mp3Path, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', wavPath],
            8_000
          );
        } finally {
          await fs.promises.rm(mp3Path, { force: true }).catch(() => {});
        }
      };
      await fetchSfx('cinematic boom hit', hookBoomPath);
      await fetchSfx('whoosh transition', whooshPath);
      await fetchSfx('riser tension', riserPath);
      if (isValidWav(hookBoomPath) && isValidWav(whooshPath) && isValidWav(riserPath)) {
        return { hookBoomPath, whooshPath, riserPath };
      }
    } catch {
      // Fall through to deterministic local SFX generation.
    }
  }

  if (sfxGenerationPromise) return sfxGenerationPromise;

  sfxGenerationPromise = (async (): Promise<CineStudioSfxAssets> => {
    await fs.promises.mkdir(sfxDir, { recursive: true });
    const specs: Array<{ outPath: string; filter: string }> = [
      {
        outPath: hookBoomPath,
        filter:
          'aevalsrc=0.65*sin(2*PI*(95*exp(-3.2*t)+34)*t)*exp(-3.4*t):s=48000:d=0.90,aformat=sample_rates=48000:channel_layouts=stereo',
      },
      {
        outPath: whooshPath,
        filter:
          'anoisesrc=d=0.45:c=pink:r=48000,bandpass=f=850:width_type=h:w=900,afade=t=in:st=0:d=0.14,afade=t=out:st=0.20:d=0.25,volume=0.80,aformat=sample_rates=48000:channel_layouts=stereo',
      },
      {
        outPath: riserPath,
        filter:
          'aevalsrc=(0.24*sin(2*PI*(110+340*pow(t/1.2\\,1.6))*t)+0.12*sin(2*PI*(220+680*pow(t/1.2\\,1.6))*t))*(t/1.2):s=48000:d=1.20,aformat=sample_rates=48000:channel_layouts=stereo,afade=t=out:st=1.06:d=0.14',
      },
    ];
    for (const spec of specs) {
      if (isValidWav(spec.outPath)) continue;
      await runFfmpegClipRender(
        [
          '-y',
          '-threads',
          '1',
          '-f',
          'lavfi',
          '-i',
          spec.filter,
          '-c:a',
          'pcm_s16le',
          '-ar',
          '48000',
          '-ac',
          '2',
          spec.outPath,
        ],
        8_000
      ).catch(() => {});
    }
    return { hookBoomPath, whooshPath, riserPath };
  })().finally(() => {
    sfxGenerationPromise = null;
  });

  return sfxGenerationPromise;
}

export async function detectSceneBoundariesAndSampleFrames(opts: {
  cand: ResolvedRecapStreamCandidate;
  hlsTimeline: HlsMovieTimeline | null;
  sourceDurationSec: number;
  spoilerFree: boolean;
  partCount: number;
  workDir: string;
  maxSamples?: number;
  signal?: AbortSignal;
}): Promise<{
  candidates: CineStudioSceneCandidate[];
  detectedSceneCutsSec: number[];
  peakMomentsSec: number[];
  isLocalFile: boolean;
}> {
  const isLocalFile =
    !opts.cand.streamUrl.startsWith('http://') && !opts.cand.streamUrl.startsWith('https://');
  const minFrac = 0.035;
  const maxFrac = opts.spoilerFree ? 0.68 : 0.93;
  const totalSamples = Math.max(4, Math.min(18, opts.maxSamples || opts.partCount * 2));
  const candidates: CineStudioSceneCandidate[] = [];
  const detectedSceneCutsSec: number[] = [];
  const peakMomentsSec: number[] = [];

  const minSec = Math.max(8, Math.round(opts.sourceDurationSec * minFrac));
  const maxSec = Math.max(minSec + 1, Math.min(Math.round(opts.sourceDurationSec * maxFrac) - (totalSamples > 8 ? 35 : 4), opts.sourceDurationSec - 5));
  const span = Math.max(10, maxSec - minSec);
  const budgetDeadline = Date.now() + (totalSamples > 8 ? 65_000 : 45_000);

  const sampleWindow = async (idx: number): Promise<CineStudioSceneCandidate | null> => {
    if (opts.signal?.aborted || Date.now() > budgetDeadline) return null;
    const frac = totalSamples > 1 ? idx / (totalSamples - 1) : 0.5;
    const probeStart = Math.round(minSec + span * frac);
    const probeDur = Math.min(8, Math.max(4, opts.sourceDurationSec - probeStart));
    if (probeDur < 4) return null;

    const samplePath = path.join(opts.workDir, `probe_win_${idx}.mp4`);
    const thumbPath = path.join(opts.workDir, `probe_thumb_${idx}.jpg`);
    let extractedLocal = false;
    let sampleBaseSec = probeStart;

    if (opts.hlsTimeline && opts.hlsTimeline.segments.length > 0) {
      const segs = opts.hlsTimeline.segments.filter(
        (s) => s.startSec + s.durationSec > probeStart && s.startSec < probeStart + probeDur + 1
      );
      if (segs.length > 0) {
        const chosenSegs = segs.slice(0, segs[0].durationSec >= 4 ? 1 : 2);
        const [initB, ...segBufs] = await Promise.all([
          opts.hlsTimeline.initUrl
            ? fetchBinarySafe(
                opts.hlsTimeline.initUrl,
                opts.hlsTimeline.headers,
                opts.hlsTimeline.initUrl.startsWith(getLocalOrigin())
              ).catch(() => null)
            : Promise.resolve(null),
          ...chosenSegs.map((s) =>
            fetchBinarySafe(
              s.url,
              opts.hlsTimeline!.headers,
              s.url.startsWith(getLocalOrigin())
            ).catch(() => null)
          ),
        ]);
        const cleanInit = sanitizeFetchedMediaSegment(initB, true);
        const cleanSegs = segBufs
          .map((b) => sanitizeFetchedMediaSegment(b, Boolean(cleanInit)))
          .filter((b): b is Buffer => Boolean(b));
        const bufs = [...(cleanInit ? [cleanInit] : []), ...cleanSegs];
        if (cleanSegs.length > 0 && bufs.length > 0) {
          const rawTs = path.join(
            opts.workDir,
            cleanInit ? `probe_raw_${idx}.mp4` : `probe_raw_${idx}.ts`
          );
          await fs.promises.writeFile(rawTs, Buffer.concat(bufs));
          await runFfmpegClipRender(
            ['-y', '-threads', '1', '-i', rawTs, '-t', '5', '-c', 'copy', samplePath],
            7_000,
            { signal: opts.signal }
          ).catch(() => {});
          if (!fs.existsSync(samplePath) || fs.statSync(samplePath).size <= 4096) {
            // Re-encode slice quickly if stream copy into mp4 failed (e.g. ADTS/PES quirk)
            await runFfmpegClipRender(
              [
                '-y',
                '-threads',
                '1',
                '-i',
                rawTs,
                '-t',
                '5',
                '-vf',
                'scale=320:-2:flags=fast_bilinear',
                '-c:v',
                'libx264',
                '-preset',
                'ultrafast',
                '-crf',
                '28',
                '-an',
                samplePath,
              ],
              12_000,
              { signal: opts.signal }
            ).catch(() => {});
          }
          await fs.promises.rm(rawTs, { force: true }).catch(() => {});
          extractedLocal = fs.existsSync(samplePath) && fs.statSync(samplePath).size > 2048;
          if(extractedLocal) sampleBaseSec=chosenSegs[0].startSec;
        }
      }
    }

    if (!extractedLocal) {
      await runFfmpegClipRender(
        [
          '-y',
          '-threads',
          '1',
          ...(isLocalFile ? [] : opts.cand.headersArgs),
          '-ss',
          String(probeStart),
          '-i',
          opts.cand.streamUrl,
          '-t',
          String(Math.min(5, probeDur)),
          '-vf',
          'scale=320:-2:flags=fast_bilinear',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-crf',
          '28',
          '-c:a',
          'aac',
          '-b:a',
          '64k',
          samplePath,
        ],
        12_000,
        { signal: opts.signal }
      ).catch(() => {});
      extractedLocal = fs.existsSync(samplePath) && fs.statSync(samplePath).size > 2048;
      if (!extractedLocal) {
        // Retry video-only sample so unusual/missing audio track still produces visual thumbnails
        await runFfmpegClipRender(
          [
            '-y',
            '-threads',
            '1',
            ...(isLocalFile ? [] : opts.cand.headersArgs),
            '-ss',
            String(probeStart),
            '-i',
            opts.cand.streamUrl,
            '-t',
            String(Math.min(5, probeDur)),
            '-vf',
            'scale=320:-2:flags=fast_bilinear',
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-crf',
            '28',
            '-an',
            samplePath,
          ],
          12_000,
          { signal: opts.signal }
        ).catch(() => {});
        extractedLocal = fs.existsSync(samplePath) && fs.statSync(samplePath).size > 2048;
      }
    }

    if (!extractedLocal) return null;

    const detectSceneCut = new Promise<number>((resolve) => {
      execFile(
        FFMPEG_BIN,
        ['-v', 'info', '-i', samplePath, '-vf', "select='gt(scene,0.28)',showinfo", '-f', 'null', '-'],
        { timeout: 2500 },
        (_err, _stdout, stderr) => {
          const m = String(stderr || '').match(/pts_time:([0-9.]+)/);
          const sec = m ? Number.parseFloat(m[1]) : 0;
          resolve(Number.isFinite(sec) && sec > 0.2 && sec < Math.min(5,probeDur) - 0.5 ? sec : 0);
        }
      );
    });

    const [cutSec, audioEnv, panRatio] = await Promise.all([
      detectSceneCut.catch(() => 0),
      detectAudioPeakEnvelope(samplePath, 'mp4').catch(() => ({
        peakSec: null,
        peaks: [] as number[],
        durationSec: probeDur,
      })),
      detectHorizontalActionPanRatio(samplePath, 'mp4').catch(() => 0.5),
    ]);
    // Use the same timestamp for the visual evidence and the selected source cut.
    const frameOffset=cutSec>0.2?cutSec+0.12:0.25;
    await runFfmpegClipRender(['-y','-ss',String(frameOffset),'-i',samplePath,'-vframes','1','-vf','scale=320:-2:flags=fast_bilinear','-q:v','6',thumbPath],3500,{signal:opts.signal}).catch(()=>undefined);
    const finalStart = Math.round((sampleBaseSec+frameOffset)*1000)/1000;
    if (cutSec > 0.2) {
      detectedSceneCutsSec.push(finalStart);
    }

    const avgAudio =
      audioEnv.peaks.length > 0
        ? audioEnv.peaks.reduce((a, b) => a + b, 0) / audioEnv.peaks.length
        : 0.3;
    const maxAudio = audioEnv.peaks.length > 0 ? Math.max(...audioEnv.peaks) : 0.4;
    const audioPeakScore = Number((maxAudio * 0.65 + avgAudio * 0.35).toFixed(2));
    if (audioPeakScore >= 0.72) {
      peakMomentsSec.push(sampleBaseSec + (audioEnv.peakSec || 1));
    }

    let thumbnailDataUrl: string | undefined;
    let isDarkOrStatic = false;
    if (fs.existsSync(thumbPath)) {
      const thumbBytes = await fs.promises.readFile(thumbPath).catch(() => null);
      if (thumbBytes && thumbBytes.length > 128) {
        if (thumbBytes.length < 1800) {
          isDarkOrStatic = true;
        }
        thumbnailDataUrl = `data:image/jpeg;base64,${thumbBytes.toString('base64')}`;
      }
    }

    await fs.promises.rm(samplePath, { force: true }).catch(() => {});
    await fs.promises.rm(thumbPath, { force: true }).catch(() => {});

    const partHint = Math.min(opts.partCount - 1, Math.floor(frac * opts.partCount));
    return {
      id: `cand_${idx + 1}`,
      startSec: finalStart,
      durationSec: 16,
      partHint,
      thumbnailDataUrl,
      audioPeakScore,
      motionScore: Number(Math.min(1, Math.abs(panRatio - 0.5) * 2.1 + audioPeakScore * 0.5).toFixed(2)),
      focalPanRatio: panRatio,
      sceneTag: audioPeakScore >= 0.7 ? 'climax_action' : cutSec > 0 ? 'clean_cut' : 'story_beat',
      isDarkOrStatic,
    };
  };

  // 3-way parallel sampling balances network throughput without saturating FFmpeg CPU cores
  const CONCURRENCY = 3;
  for (let start = 0; start < totalSamples; start += CONCURRENCY) {
    if (opts.signal?.aborted || Date.now() > budgetDeadline) break;
    const batch = Array.from(
      { length: Math.min(CONCURRENCY, totalSamples - start) },
      (_, offset) => sampleWindow(start + offset)
    );
    const settled = await Promise.allSettled(batch);
    for (const item of settled) {
      if (item.status==='fulfilled'&&item.value) candidates.push(item.value);
    }
  }

  candidates.sort((a, b) => a.startSec - b.startSec);
  return {
    candidates: candidates.filter((c) => !c.isDarkOrStatic || candidates.length <= opts.partCount * 2),
    detectedSceneCutsSec: detectedSceneCutsSec.sort((a, b) => a - b),
    peakMomentsSec: peakMomentsSec.sort((a, b) => a - b),
    isLocalFile,
  };
}

export const GLOBAL_GEO_VIRAL_HASHTAGS: string[] = [
  '#USA',
  '#UnitedStates',
  '#UK',
  '#London',
  '#Germany',
  '#Deutschland',
  '#Romania',
  '#Africa',
  '#SouthAfrica',
  '#Europe',
  '#America',
  '#WorldWide',
  '#fyp',
  '#foryou',
  '#foryoupage',
  '#Viral',
  '#trending',
  '#explore',
  '#HollywoodClips',
  '#FilmLegend',
];

export function censorSubtitleForTikTok(rawText: string): string {
  if (!rawText) return '';
  return rawText.replace(
    /\b(idiota|idiotas|imbecil|imbécil|retrasado|retrasada|estupido|estúpido|mierda|puta|puto|cabron|cabrón|joder|carajo|matar|mato|mató|muerto|muerta|muerte|sangre|droga|drogas|suicidio|arma|armas|fuck|fucking|shit|bitch|bastard|kill|killed|dead|murder)\b/gi,
    (match) => {
      if (match.length <= 2) return match;
      return `${match[0]}${'*'.repeat(Math.min(3, match.length - 1))}`;
    }
  );
}

export async function analyzeMovieWithGeminiVisionAndScript(opts: {
  title: string;
  origTitle?: string;
  year?: string;
  tmdbOverview?: string;
  plotContext?: MoviePlotContext;
  screenplayText?: string;
  tmdbTagline?: string;
  genres?: string[];
  partCount: 1 | 2 | 3 | 4 | 5 | 6;
  targetDurationMin: number;
  narrativeStyle: CineStudioNarrativeStyle;
  spoilerFree: boolean;
  preferLang: string;
  viralFactoryMode?: boolean;
  editorialEvidence?: boolean;
  viralAudioMode?: CineStudioViralAudioMode;
  aspectRatio?: CineStudioAspectRatio;
  colorGrade?: CineStudioColorGrade;
  candidates: CineStudioSceneCandidate[];
  dialogueCues: ParsedSubtitleLine[];
  signal?: AbortSignal;
}): Promise<{
  usedVision: boolean;
  acts: Array<{
    partIndex: number;
    actTitle: string;
    selectedCandidateId: string;
    narrationText: string;
    subtitleText: string;
    sceneSummary: string;
    keepOriginalDialogue: boolean;
    shotPrompt?: string;
    cameraCue?: string;
    lightingNote?: string;
    tags?: string[];
  }>;
  socialCopy: { hookTitle: string; description: string; hashtags: string[] };
  partSocialCopy: CineStudioPartSocialCopy[];
  synopsis?: string;
  sceneIdeas?: string[];
  aiEngineMeta?: CineStudioAiEngineMeta;
}> {
  const evidencePool = opts.editorialEvidence ? editorialCandidates(opts.candidates) : [];
  const scenesPerPart = opts.editorialEvidence
    ? Math.min(3, Math.floor(evidencePool.length / opts.partCount))
    : opts.viralFactoryMode
    ? 3
    : opts.targetDurationMin <= 2
      ? 1
      : opts.targetDurationMin <= 4
        ? 2
        : 3;
  if (opts.editorialEvidence && scenesPerPart < 2) throw new Error('No se han encontrado suficientes tomas verificadas. Elige menos partes o una fuente de vídeo más larga.');
  const totalSlots = opts.partCount * scenesPerPart;
  const effectiveAudioMode: CineStudioViralAudioMode =
    opts.viralAudioMode ||
    (opts.narrativeStyle === 'no_narrator' ? 'original_only' : 'interleaved_hybrid');
  const isOriginalAudioOnly = effectiveAudioMode === 'original_only';
  const isInterleavedHybrid = effectiveAudioMode === 'interleaved_hybrid';

  const usableCandidates = opts.candidates.filter((c) => !c.isDarkOrStatic);
  const pool = opts.editorialEvidence ? evidencePool : usableCandidates.length >= 2 ? usableCandidates : opts.candidates;

  const MYSTERY_HOOKS = [
    'Una pequeña acción puede cambiar muchas cosas 👀',
    'Tan contento... casi como ir de vacaciones, ¿no? 😐💥',
    'Pero sí, también hay momentos como este en la vida 🌞',
    'Nadie le creyó hasta que fue demasiado tarde 👀🔥',
    'El detalle que todos pasaron por alto en esta escena 🤯',
    'Cuando te das cuenta de la verdad ya no hay vuelta atrás ⚡',
  ];

  const buildPartSocialCopyList = (
    actItems: Array<{ partIndex: number; actTitle: string; sceneSummary: string; subtitleText: string }>,
    baseHashtags: string[]
  ): CineStudioPartSocialCopy[] => {
    const cleanMovieTag = `#${opts.title.replace(/[^a-zA-Z0-9]/g, '').slice(0, 22) || 'Pelicula'}`;
    const result: CineStudioPartSocialCopy[] = [];
    for (let p = 0; p < opts.partCount; p += 1) {
      const partActs = actItems.filter((a) => a.partIndex === p);
      const leadSummary = partActs[0]?.sceneSummary || partActs[0]?.subtitleText || `Momento clave de ${opts.title}`;
      const isLast = p === opts.partCount - 1;
      const hookTitle = opts.editorialEvidence ? `${opts.title} · Parte ${p + 1}/${opts.partCount}` : isLast
        ? `PARTE ${p + 1}/${opts.partCount} (FINAL) · ${opts.title}: El desenlace que nadie vio venir`
        : `PARTE ${p + 1}/${opts.partCount} · ${opts.title}: Nadie esperaba lo que pasa en esta escena...`;
      const caption = opts.editorialEvidence ? `${opts.title} · Parte ${p + 1}/${opts.partCount}. ${leadSummary}` : isLast
        ? `${opts.title} (Parte ${p + 1}/${opts.partCount} FINAL). ${leadSummary}. ¿Qué otra película quieres que suba? Déjala en comentarios.`
        : `${opts.title} (Parte ${p + 1}/${opts.partCount}). ${leadSummary}. 👉 Entra a mi perfil y dale a seguir para ver la Parte ${p + 2} ahora mismo.`;
      const mysteryLine = MYSTERY_HOOKS[p % MYSTERY_HOOKS.length];
      const mysteryCaption = `${mysteryLine} | Películas completas en el enlace de nuestra BIO 🔥 | #cinematography #cine #peliculas #cineenespañol #momentos #clips #scene`;
      const pinnedSearchComment = `🔍 Película: ${opts.title.toUpperCase()}${opts.year ? ` (${opts.year})` : ''} · Parte ${p + 1}/${opts.partCount} completa en el enlace de la BIO`;
      const tags = Array.from(
        new Set([
          cleanMovieTag,
          `#Parte${p + 1}`,
          '#TikTokCine',
          '#ClipsDePeliculas',
          '#PeliculasRecomendadas',
          '#ParaTi',
          ...baseHashtags,
        ])
      ).slice(0, 7);
      result.push({
        partIndex: p,
        tiktokHook: hookTitle,
        tiktokCaption: caption,
        mysteryCaption: opts.editorialEvidence ? caption : mysteryCaption,
        pinnedSearchComment: opts.editorialEvidence ? `${opts.title} · Parte ${p + 1}/${opts.partCount}` : pinnedSearchComment,
        tiktokHashtags: tags,
        globalGeoHashtags: opts.editorialEvidence ? [] : GLOBAL_GEO_VIRAL_HASHTAGS,
      });
    }
    return result;
  };

  const buildDeterministicPlan = () => {
    if (opts.editorialEvidence) {
      const isEnglish = opts.preferLang === 'EN';
      const rawOverview = String(opts.plotContext?.text || opts.tmdbOverview || '').replace(/\s+/g, ' ').trim();
      const rawSentences = rawOverview
        ? (rawOverview.match(/[^.!?]+[.!?]?/g) || [])
            .map((s) => s.trim())
            .filter((s) => s.length >= 16)
        : [];
      const safeSentences =
        opts.spoilerFree && rawSentences.length >= 3
          ? rawSentences.slice(0, Math.max(2, Math.ceil(rawSentences.length * 0.68)))
          : rawSentences;
      const acts = selectEditorialCandidates(pool, totalSlots).map((cand, idx) => {
        const partIndex = Math.floor(idx / scenesPerPart);
        const slotIndex = idx % scenesPerPart;
        const partLabel = isEnglish
          ? `Part ${partIndex + 1} · Shot ${slotIndex + 1}`
          : `Parte ${partIndex + 1} · Toma ${slotIndex + 1}`;
        if (isOriginalAudioOnly) {
          return {
            partIndex,
            actTitle: `Parte ${partIndex + 1}`,
            selectedCandidateId: cand.id,
            narrationText: '',
            subtitleText: '',
            sceneSummary: isEnglish
              ? 'Verified shot; review before exporting.'
              : 'Toma verificada; revisa el contenido antes de exportar.',
            keepOriginalDialogue: true,
          };
        }
        const matchedDialogue = opts.dialogueCues.find(
          (d) => d.startSec >= cand.startSec - 4 && d.startSec <= cand.startSec + 18
        );
        const keepOrig = isInterleavedHybrid && slotIndex === 1;
        if (keepOrig) {
          const cleanDial = matchedDialogue ? sanitizeClipText(matchedDialogue.text, 74) : '';
          return {
            partIndex,
            actTitle: partLabel,
            selectedCandidateId: cand.id,
            narrationText: '',
            subtitleText: cleanDial,
            sceneSummary: cleanDial || (isEnglish ? 'Original dialogue moment.' : 'Momento con diálogo original.'),
            keepOriginalDialogue: true,
          };
        }
        const plotLine = safeSentences.length > 0 ? sanitizeClipText(safeSentences[idx % safeSentences.length], 140) : '';
        const dialLine = matchedDialogue ? sanitizeClipText(matchedDialogue.text, 78) : '';
        let narration = '';
        if (dialLine && !isInterleavedHybrid) {
          narration = isEnglish
            ? `In this moment of ${opts.title}, the dialogue marks the shift: "${dialLine}".`
            : `En este momento de ${opts.title}, la escena gira con esta frase: "${dialLine}".`;
        } else if (plotLine) {
          narration = idx === 0 ? `${opts.title}: ${plotLine}` : plotLine;
        } else if (cand.audioPeakScore >= 0.7 || cand.sceneTag === 'climax_action') {
          narration = isEnglish
            ? `Tension peaks in ${partLabel.toLowerCase()} of ${opts.title}.`
            : `La tensión sube al máximo en esta toma de ${opts.title}.`;
        } else {
          narration = isEnglish
            ? `Watch how the sequence unfolds in ${partLabel.toLowerCase()} of ${opts.title}.`
            : `Observa cómo avanza la acción en la ${partLabel.toLowerCase()} de ${opts.title}.`;
        }
        return {
          partIndex,
          actTitle: partLabel,
          selectedCandidateId: cand.id,
          narrationText: narration,
          subtitleText: narration,
          sceneSummary: sanitizeClipText(narration, 96),
          keepOriginalDialogue: false,
        };
      });
      const hashtags = ['#Cine', '#Montaje'];
      return {
        usedVision: false,
        acts,
        socialCopy: {
          hookTitle: opts.title,
          description: `Montaje de ${opts.title} en ${opts.partCount} partes.`,
          hashtags,
        },
        partSocialCopy: buildPartSocialCopyList(acts, hashtags),
        aiEngineMeta: {
          engine: 'deterministic' as const,
          model: 'deterministic-nle',
          fallbackUsed: false,
          lastAction: 'analyze_plan' as const,
          durationMs: 0,
          updatedAt: Date.now(),
        },
      };
    }
    const stylePrefix =
      opts.narrativeStyle === 'viral_fast'
        ? 'Atención a este giro clave: '
        : opts.narrativeStyle === 'trailer'
          ? 'Cuando todo está en juego, '
          : '';
    const actNames =
      opts.partCount === 2
        ? ['Parte 1 · Inicio', opts.spoilerFree ? 'Parte 2 · Conflicto' : 'Parte 2 · Clímax']
        : opts.partCount === 3
          ? ['Parte 1 · Inicio', 'Parte 2 · Tensión', opts.spoilerFree ? 'Parte 3 · Giro' : 'Parte 3 · Clímax']
          : opts.partCount === 5
            ? ['Parte 1 · El Comienzo', 'Parte 2 · La Sospecha', 'Parte 3 · El Peligro', 'Parte 4 · Sin Salida', opts.spoilerFree ? 'Parte 5 · Cliffhanger' : 'Parte 5 · El Desenlace']
            : opts.partCount === 6
              ? ['Parte 1 · El Hallazgo', 'Parte 2 · La Trampa', 'Parte 3 · La Persecución', 'Parte 4 · El Secreto', 'Parte 5 · Límite Total', opts.spoilerFree ? 'Parte 6 · Giro Final' : 'Parte 6 · Clímax']
              : ['Parte 1 · Planteamiento', 'Parte 2 · Detonante', 'Parte 3 · Giro Clave', opts.spoilerFree ? 'Parte 4 · Cliffhanger' : 'Parte 4 · Clímax'];

    const rawOverview = String(opts.tmdbOverview || '').replace(/\s+/g, ' ').trim();
    const rawSentences = rawOverview
      ? (rawOverview.match(/[^.!?]+[.!?]?/g) || [])
          .map((s) => s.trim())
          .filter((s) => s.length >= 16)
      : [];
    const safeOverviewSentences =
      opts.spoilerFree && rawSentences.length >= 3
        ? rawSentences.slice(0, Math.max(2, Math.ceil(rawSentences.length * 0.68)))
        : rawSentences;
    const genreTag = opts.genres && opts.genres.length > 0 ? opts.genres.slice(0, 2).join(' y ').toLowerCase() : '';
    const taglineClean = String(opts.tmdbTagline || '').trim();

    const acts: Array<{
      partIndex: number;
      actTitle: string;
      selectedCandidateId: string;
      narrationText: string;
      subtitleText: string;
      sceneSummary: string;
      keepOriginalDialogue: boolean;
    }> = [];
    for (let s = 0; s < totalSlots; s += 1) {
      const partIndex = Math.min(opts.partCount - 1, Math.floor(s / scenesPerPart));
      // Pick the highest viral intensity candidate within this chronological window
      const winStart = Math.floor((s / Math.max(1, totalSlots)) * pool.length);
      const winEnd = Math.max(winStart + 1, Math.ceil(((s + 1) / Math.max(1, totalSlots)) * pool.length));
      const windowCands = pool.slice(winStart, winEnd);
      const cand =
        windowCands.sort((a, b) => b.audioPeakScore + b.motionScore - (a.audioPeakScore + a.motionScore))[0] ||
        pool[Math.min(pool.length - 1, winStart)];
      const matchedDialogue = opts.dialogueCues.find(
        (d) => d.startSec >= cand.startSec - 4 && d.startSec <= cand.startSec + 18
      );
      const plotSentence =
        safeOverviewSentences.length > 0
          ? safeOverviewSentences[s % safeOverviewSentences.length]
          : '';
      let narration = '';
      let subtitleLine = '';
      let sceneSummary = actNames[partIndex];

      if (matchedDialogue) {
        const cleanDial = sanitizeClipText(matchedDialogue.text, 74);
        narration = isOriginalAudioOnly
          ? cleanDial
          : isInterleavedHybrid
            ? `Fíjate en lo que ocurre justo después de esta frase en ${opts.title}.`
            : `${stylePrefix}En esta escena de ${opts.title}, un momento decisivo marca el rumbo: "${cleanDial}".`;
        subtitleLine = cleanDial;
        sceneSummary = cleanDial || actNames[partIndex];
      } else if (s === 0 && taglineClean) {
        narration = isInterleavedHybrid
          ? `${opts.title}: ${sanitizeClipText(taglineClean, 68) || 'todo cambia en cuestión de segundos'}.`
          : `${stylePrefix}${opts.title}${genreTag ? `, un relato de ${genreTag}` : ''}: ${taglineClean}${plotSentence ? ` ${plotSentence}` : ''}`;
        subtitleLine = sanitizeClipText(taglineClean, 74) || `${opts.title} · Parte ${partIndex + 1}`;
        sceneSummary = sanitizeClipText(taglineClean, 72) || actNames[partIndex];
      } else if (plotSentence && s < safeOverviewSentences.length + 1) {
        const concisePlot = isInterleavedHybrid ? sanitizeClipText(plotSentence, 84) : plotSentence;
        narration = s === 0 ? `${stylePrefix}${opts.title}: ${concisePlot}` : `${stylePrefix}${concisePlot}`;
        subtitleLine = sanitizeClipText(plotSentence, 78);
        sceneSummary = sanitizeClipText(plotSentence, 72) || actNames[partIndex];
      } else if (cand.audioPeakScore >= 0.7 || cand.sceneTag === 'climax_action') {
        narration = isInterleavedHybrid
          ? `Aquí la tensión estalla por completo y nadie puede detener lo que viene.`
          : `${stylePrefix}La tensión estalla en ${actNames[partIndex].toLowerCase()} de ${opts.title}, llevando todo al límite.`;
        subtitleLine = `¡Nadie esperaba que esto pasara en ${opts.title}!`;
        sceneSummary = `Pico de máxima tensión · ${actNames[partIndex]}`;
      } else {
        narration = isInterleavedHybrid
          ? `Pero lo que parecía bajo control da un giro inesperado en esta escena.`
          : `${stylePrefix}La historia de ${opts.title} avanza en ${actNames[partIndex].toLowerCase()} hacia un giro inesperado.`;
        subtitleLine = `${opts.title} · Mira lo que ocurre en este momento clave`;
      }

      const sceneKeepOriginal = isOriginalAudioOnly
        ? true
        : isInterleavedHybrid
          ? s % 3 === 1
          : cand.audioPeakScore >= 0.78 && s % 3 === 1;

      acts.push({
        partIndex,
        actTitle: actNames[partIndex],
        selectedCandidateId: cand.id,
        narrationText: narration,
        subtitleText: sceneKeepOriginal ? subtitleLine || narration : narration,
        sceneSummary,
        keepOriginalDialogue: sceneKeepOriginal,
      });
    }
    const cleanDesc = rawOverview
      ? rawOverview.slice(0, 220)
      : `Clips virales por partes de ${opts.title}${opts.year ? ` (${opts.year})` : ''} con audio 100% original.`;
    const genreTags = (opts.genres || [])
      .slice(0, 2)
      .map((g) => `#${g.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ]/g, '')}`)
      .filter((t) => t.length > 2);
    const hashtags = Array.from(
      new Set([
        '#TikTokCine',
        '#ClipsDePeliculas',
        `#${opts.title.replace(/[^a-zA-Z0-9]/g, '').slice(0, 22) || 'Pelicula'}`,
        '#ParaTi',
        ...genreTags,
      ])
    ).slice(0, 6);
    return {
      usedVision: false,
      acts,
      socialCopy: {
        hookTitle: `${opts.title} · Serie Viral en ${opts.partCount} Partes (Audio Original)`,
        description: cleanDesc,
        hashtags,
      },
      partSocialCopy: buildPartSocialCopyList(acts, hashtags),
    };
  };

  const buildDeterministicFallback = async () => {
    const det = buildDeterministicPlan();
    if (opts.editorialEvidence || opts.signal?.aborted || pool.length === 0) {
      return det;
    }
    const enriched = enrichDeterministicCineStudioPlan({
      title: opts.title,
      spoilerFree: opts.spoilerFree,
      aspectRatio: opts.aspectRatio,
      colorGrade: opts.colorGrade,
      deterministicActs: det.acts,
      deterministicSocialCopy: det.socialCopy,
    });
    return {
      usedVision: false,
      acts: enriched.acts,
      socialCopy: enriched.socialCopy,
      partSocialCopy: buildPartSocialCopyList(enriched.acts, enriched.socialCopy.hashtags),
      aiEngineMeta: enriched.aiEngineMeta,
    };
  };

  if (opts.signal?.aborted || pool.length === 0) {
    return buildDeterministicPlan();
  }
  return buildDeterministicFallback();
}

function detectSpeechOnsetSec(filePath: string, maxOnsetSec = 2.4): Promise<number> {
  return new Promise((resolve) => {
    execFile(
      FFMPEG_BIN,
      [
        '-v',
        'info',
        '-i',
        filePath,
        '-t',
        String(Math.min(5, maxOnsetSec + 1.5)),
        '-af',
        'silencedetect=n=-36dB:d=0.16',
        '-f',
        'null',
        '-',
      ],
      { timeout: 3500 },
      (_err, _stdout, stderr) => {
        const log = String(stderr || '');
        const startM = log.match(/silence_start:\s*([0-9.]+)/);
        const endM = log.match(/silence_end:\s*([0-9.]+)/);
        const startSec = startM ? Number.parseFloat(startM[1]) : -1;
        const endSec = endM ? Number.parseFloat(endM[1]) : 0;
        if (Number.isFinite(startSec) && startSec >= 0 && startSec <= 0.18 && Number.isFinite(endSec) && endSec > 0.15 && endSec <= maxOnsetSec) {
          resolve(Number(endSec.toFixed(2)));
          return;
        }
        resolve(0);
      }
    );
  });
}

export function buildCameraMotionFilter(opts: {
  camera?: CineStudioCameraMode;
  targetW: number;
  targetH: number;
  durationSec: number;
  targetFps?: number;
  fastMode?: boolean;
}): string {
  const cam = opts.camera || 'static';
  const safeDur = Math.max(1.5, opts.durationSec);
  const safeDurStr = safeDur.toFixed(2);
  const fps = opts.targetFps === 25 || opts.targetFps === 30 ? opts.targetFps : 24;
  const totalFrames = Math.max(24, Math.round(safeDur * fps));
  const w = Math.max(64, Math.round(opts.targetW / 2) * 2);
  const h = Math.max(64, Math.round(opts.targetH / 2) * 2);
  const panW = Math.round((w * 1.08) / 2) * 2;
  const panH = Math.round((h * 1.08) / 2) * 2;
  const zoomStep = Number((0.08 / totalFrames).toFixed(6));
  const detailStep = Number((0.11 / totalFrames).toFixed(6));

  switch (cam) {
    case 'slow_zoom':
    case 'slow_zoom_in':
      if (opts.fastMode && safeDur > 6.5) {
        return `scale=${panW}:${panH}:flags=bicubic,crop=${w}:${h}:x='(iw-ow)/2':y='max(0,min(ih-oh,(ih-oh)*(0.52-0.14*min(1,t/${safeDurStr}))))'`;
      }
      return `zoompan=z='min(1.09,1+${zoomStep}*in)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${w}x${h}:fps=${fps}`;
    case 'slow_zoom_out':
      if (opts.fastMode && safeDur > 6.5) {
        return `scale=${panW}:${panH}:flags=bicubic,crop=${w}:${h}:x='(iw-ow)/2':y='max(0,min(ih-oh,(ih-oh)*(0.38+0.14*min(1,t/${safeDurStr}))))'`;
      }
      return `zoompan=z='max(1.0,1.09-${zoomStep}*in)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${w}x${h}:fps=${fps}`;
    case 'detail_focus':
      return `zoompan=z='min(1.14,1.03+${detailStep}*in)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${w}x${h}:fps=${fps}`;
    case 'pan_left':
      return `scale=${panW}:${panH}:flags=bicubic,crop=${w}:${h}:x='max(0,min(iw-ow,(iw-ow)*(1-min(1,t/${safeDurStr}))))':y='(ih-oh)/2'`;
    case 'pan_right':
      return `scale=${panW}:${panH}:flags=bicubic,crop=${w}:${h}:x='max(0,min(iw-ow,(iw-ow)*min(1,t/${safeDurStr})))':y='(ih-oh)/2'`;
    case 'pan_center':
    case 'smart_follow':
      return `scale=${panW}:${panH}:flags=bicubic,crop=${w}:${h}:x='max(0,min(iw-ow,(iw-ow)*(0.34+0.32*min(1,t/${safeDurStr}))))':y='(ih-oh)/2'`;
    case 'static':
    case 'auto':
    default:
      return '';
  }
}

async function sampleSingleBlackBarCrop(opts: {
  inputPath: string;
  seekSec: number;
  sampleDurSec: number;
  srcWidth: number;
  srcHeight: number;
  headersArgs?: string[];
  signal?: AbortSignal;
}): Promise<{ w: number; h: number; x: number; y: number } | null> {
  if (opts.signal?.aborted) return null;
  const isRemote = opts.inputPath.startsWith('http://') || opts.inputPath.startsWith('https://');
  return new Promise((resolve) => {
    const args: string[] = [
      '-v',
      'info',
      ...(isRemote && opts.headersArgs ? opts.headersArgs : []),
      ...(opts.seekSec > 0.05 ? ['-ss', opts.seekSec.toFixed(2)] : []),
      '-i',
      opts.inputPath,
      '-t',
      opts.sampleDurSec.toFixed(2),
      '-vf',
      'cropdetect=24:16:0',
      '-an',
      '-f',
      'null',
      '-',
    ];
    execFile(FFMPEG_BIN, args, { timeout: 6_500, maxBuffer: 2 * 1024 * 1024 }, (_err, _stdout, stderr) => {
      const log = String(stderr || '');
      const matches = Array.from(log.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g));
      if (matches.length === 0) {
        resolve(null);
        return;
      }
      const pick = matches[Math.floor(matches.length / 2)];
      const w = Math.floor(Number.parseInt(pick[1], 10) / 2) * 2;
      const h = Math.floor(Number.parseInt(pick[2], 10) / 2) * 2;
      const x = Math.max(0, Math.floor(Number.parseInt(pick[3], 10) / 2) * 2);
      const y = Math.max(0, Math.floor(Number.parseInt(pick[4], 10) / 2) * 2);
      if (!Number.isFinite(w) || !Number.isFinite(h) || w < 160 || h < 120) {
        resolve(null);
        return;
      }
      resolve({ w, h, x, y });
    });
  });
}

export async function detectSafeBlackBarCrop(opts: {
  inputPath: string;
  seekSec?: number;
  sampleDurSec?: number;
  sourceDurationSec?: number;
  srcWidth: number;
  srcHeight: number;
  headersArgs?: string[];
  signal?: AbortSignal;
}): Promise<string | null> {
  if (!opts.inputPath || opts.srcWidth < 160 || opts.srcHeight < 120) return null;
  if (opts.signal?.aborted) return null;
  const baseSeek = Math.max(0, opts.seekSec ?? 0);
  const sampleDur = Math.max(0.5, Math.min(3.5, opts.sampleDurSec ?? 1.5));

  // Sample 3 distributed timestamps across the movie when full duration is known so a single dark opening scene never over-crops the entire movie
  const seekPoints: number[] =
    typeof opts.sourceDurationSec === 'number' && opts.sourceDurationSec > 60
      ? [
          Math.max(10, Math.round(opts.sourceDurationSec * 0.2)),
          Math.round(opts.sourceDurationSec * 0.5),
          Math.round(opts.sourceDurationSec * 0.78),
        ]
      : [baseSeek];

  const samples: Array<{ w: number; h: number; x: number; y: number }> = [];
  for (const s of seekPoints) {
    if (opts.signal?.aborted) break;
    const res = await sampleSingleBlackBarCrop({
      inputPath: opts.inputPath,
      seekSec: s,
      sampleDurSec: sampleDur,
      srcWidth: opts.srcWidth,
      srcHeight: opts.srcHeight,
      headersArgs: opts.headersArgs,
      signal: opts.signal,
    });
    if (res) samples.push(res);
  }
  if (samples.length === 0) return null;

  // Use the widest/tallest conservative median across sampled scenes so dark scenes never shrink bright scenes
  const median = (vals: number[]): number => {
    const sorted = [...vals].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  const evenW = Math.floor(median(samples.map((s) => s.w)) / 2) * 2;
  const evenH = Math.floor(median(samples.map((s) => s.h)) / 2) * 2;
  const evenX = Math.max(0, Math.floor(median(samples.map((s) => s.x)) / 2) * 2);
  const evenY = Math.max(0, Math.floor(median(samples.map((s) => s.y)) / 2) * 2);
  const areaRatio = (evenW * evenH) / (opts.srcWidth * opts.srcHeight);
  const removedW = opts.srcWidth - evenW;
  const removedH = opts.srcHeight - evenH;
  // Require meaningful black bars (>= 24px), retain >= 68% area, and if multi-sampled require >= 2 samples agreeing within 32px
  if (samples.length >= 2) {
    const agreeing = samples.filter(
      (s) => Math.abs(s.w - evenW) <= 32 && Math.abs(s.h - evenH) <= 32
    ).length;
    if (agreeing < 2) return null;
  }
  if ((removedW >= 24 || removedH >= 24) && areaRatio >= 0.68 && evenW >= 160 && evenH >= 120) {
    return `crop=${evenW}:${evenH}:${evenX}:${evenY}`;
  }
  return null;
}

export function buildFocusPanExpression(opts: {
  focus?: CineStudioSceneFocus;
  fallbackPan: number;
  durationSec: number;
}): {
  xFracExpr: string;
  yFracExpr: string;
  explicitFocus: boolean;
  lowConfidence: boolean;
} {
  const safeFallback = Math.max(0.08, Math.min(0.92, Number.isFinite(opts.fallbackPan) ? opts.fallbackPan : 0.5));
  const focus = opts.focus;
  if (!focus) {
    return {
      xFracExpr: safeFallback.toFixed(3),
      yFracExpr: '0.500',
      explicitFocus: false,
      lowConfidence: false,
    };
  }

  // Temporal keyframes with clamped horizontal velocity (<= 0.35 normalized width/sec)
  if (Array.isArray(focus.keyframes) && focus.keyframes.length >= 2) {
    const sorted = [...focus.keyframes]
      .filter((k) => Number.isFinite(k.timeOffsetSec) && Number.isFinite(k.x))
      .sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
    if (sorted.length >= 2) {
      const clampedKfs: Array<{ t: number; x: number }> = [
        {
          t: Math.max(0, sorted[0].timeOffsetSec),
          x: Math.max(0.05, Math.min(0.95, sorted[0].x)),
        },
      ];
      for (let i = 1; i < sorted.length; i += 1) {
        const prev = clampedKfs[clampedKfs.length - 1];
        const t = Math.max(prev.t + 0.1, sorted[i].timeOffsetSec);
        const dt = t - prev.t;
        const maxDelta = 0.35 * dt;
        const rawX = Math.max(0.05, Math.min(0.95, sorted[i].x));
        const dx = Math.max(-maxDelta, Math.min(maxDelta, rawX - prev.x));
        clampedKfs.push({ t, x: Number((prev.x + dx).toFixed(4)) });
      }

      let expr = clampedKfs[clampedKfs.length - 1].x.toFixed(3);
      for (let i = clampedKfs.length - 2; i >= 0; i -= 1) {
        const a = clampedKfs[i];
        const b = clampedKfs[i + 1];
        const dt = Math.max(0.1, b.t - a.t);
        const segExpr =
          Math.abs(b.x - a.x) < 0.002
            ? a.x.toFixed(3)
            : `(${a.x.toFixed(3)}+(${(b.x - a.x).toFixed(3)})*max(0\\,min(1\\,(t-${a.t.toFixed(2)})/${dt.toFixed(2)})))`;
        expr = `if(lt(t\\,${b.t.toFixed(2)})\\,${segExpr}\\,${expr})`;
      }
      const firstY = typeof focus.y === 'number' && Number.isFinite(focus.y) ? focus.y : 0.5;
      return {
        xFracExpr: expr,
        yFracExpr: Math.max(0.1, Math.min(0.9, firstY)).toFixed(3),
        explicitFocus: true,
        lowConfidence: false,
      };
    }
  }

  const resolved = resolveFocusCenterX(focus);
  if (resolved.explicit) {
    return {
      xFracExpr: resolved.x.toFixed(3),
      yFracExpr: resolved.y.toFixed(3),
      explicitFocus: true,
      lowConfidence: false,
    };
  }

  // Textual focus.target without explicit x/keyframes -> center fallback with lowConfidence flag
  const hasTargetOnly = Boolean(focus.target && focus.target.trim().length > 0);
  return {
    xFracExpr: safeFallback.toFixed(3),
    yFracExpr: '0.500',
    explicitFocus: false,
    lowConfidence: hasTargetOnly,
  };
}

/**
 * Snaps an original-dialogue clip window to full SRT cue boundaries with breathing room
 * so actors are never cut mid-word or mid-sentence.
 */
export function snapClipWindowToSrtCues(opts: {
  startSec: number;
  endSec: number;
  cues: ParsedSubtitleLine[];
  preRollSec?: number;
  postRollSec?: number;
  maxExtendSec?: number;
  sourceDurationSec?: number;
}): { startSec: number; endSec: number; snapped: boolean } {
  const preRoll = Math.max(0, Number.isFinite(opts.preRollSec) ? (opts.preRollSec ?? 0.14) : 0.14);
  const postRoll = Math.max(0, Number.isFinite(opts.postRollSec) ? (opts.postRollSec ?? 0.2) : 0.2);
  const maxExtend = Math.max(0.2, Number.isFinite(opts.maxExtendSec) ? (opts.maxExtendSec ?? 1.8) : 1.8);
  const sourceDurationBound =
    typeof opts.sourceDurationSec === 'number' &&
    Number.isFinite(opts.sourceDurationSec) &&
    opts.sourceDurationSec > 1
      ? opts.sourceDurationSec
      : undefined;
  const maxAllowedEnd = sourceDurationBound ?? Number.POSITIVE_INFINITY;
  const safeInputStart = Number.isFinite(opts.startSec) ? Math.max(0, opts.startSec) : 0;
  const rawStart =
    sourceDurationBound !== undefined
      ? Math.min(safeInputStart, Math.max(0, maxAllowedEnd - 0.6))
      : safeInputStart;
  const safeInputEnd = Number.isFinite(opts.endSec) ? opts.endSec : rawStart + 0.6;
  const rawEnd = Math.min(maxAllowedEnd, Math.max(rawStart + 0.5, safeInputEnd));
  if (!opts.cues || opts.cues.length === 0) {
    return {
      startSec: Number(rawStart.toFixed(3)),
      endSec: Number(rawEnd.toFixed(3)),
      snapped: false,
    };
  }
  const sortedCues = opts.cues
    .filter((c) => Number.isFinite(c.startSec) && Number.isFinite(c.endSec) && c.endSec > c.startSec)
    .slice()
    .sort((a, b) => a.startSec - b.startSec);
  const overlappingIndices: number[] = [];
  for (let i = 0; i < sortedCues.length; i += 1) {
    const c = sortedCues[i];
    if (c.endSec > rawStart + 0.05 && c.startSec < rawEnd - 0.05) {
      overlappingIndices.push(i);
    }
  }
  if (overlappingIndices.length === 0) {
    return {
      startSec: Number(rawStart.toFixed(3)),
      endSec: Number(rawEnd.toFixed(3)),
      snapped: false,
    };
  }
  const firstIdx = overlappingIndices[0];
  const lastIdx = overlappingIndices[overlappingIndices.length - 1];
  const first = sortedCues[firstIdx];
  const last = sortedCues[lastIdx];
  const prevCue = firstIdx > 0 ? sortedCues[firstIdx - 1] : null;
  const nextCue = lastIdx < sortedCues.length - 1 ? sortedCues[lastIdx + 1] : null;
  let nextStart = rawStart;
  let nextEnd = rawEnd;
  let snapped = false;

  if (first.startSec < rawStart && rawStart - first.startSec <= maxExtend) {
    // Clamp pre-roll strictly after previous cue ends (+0.04s) so we never steal the tail of the preceding line
    const prevBound = prevCue && prevCue.endSec <= first.startSec ? prevCue.endSec + 0.04 : 0;
    const candidateStart = Math.max(0, first.startSec - preRoll);
    nextStart = Math.min(rawStart, Math.max(prevBound, candidateStart));
    snapped = true;
  }
  if (last.endSec > rawEnd && last.endSec - rawEnd <= maxExtend) {
    // Clamp post-roll strictly before next cue begins (-0.04s) to avoid bleeding into the next line
    const nextBound =
      nextCue && nextCue.startSec >= last.endSec ? nextCue.startSec - 0.04 : maxAllowedEnd;
    const candidateEnd = Math.min(maxAllowedEnd, last.endSec + postRoll);
    nextEnd = Math.max(rawEnd, Math.min(nextBound, candidateEnd));
    snapped = true;
  }
  return {
    startSec: Number(nextStart.toFixed(3)),
    endSec: Number(Math.min(maxAllowedEnd, Math.max(nextStart + 0.6, nextEnd)).toFixed(3)),
    snapped,
  };
}

/**
 * Prevents abrupt 16:9 blurred letterbox <-> 9:16 full-bleed ping-pong between consecutive clips.
 * Never silently overrides full vertical framing into blurred horizontal bars.
 */
export function resolveConsistentFramingMode(opts: {
  requested: CineStudioReframeMode;
  projectDefault: CineStudioReframeMode;
  focusType?: CineStudioSceneFocus['type'];
  aspectRatio: CineStudioAspectRatio;
}): CineStudioReframeMode {
  if (opts.aspectRatio !== '9:16') return opts.requested;
  // Keep vertical layout consistent unless user explicitly picked letterbox_black
  if (opts.requested === 'letterbox_black') return 'letterbox_black';
  if (
    (opts.projectDefault === 'smart_pan' || opts.projectDefault === 'full_vertical') &&
    (opts.requested === 'letterbox_blur' || opts.requested === 'cinematic_hybrid')
  ) {
    return opts.projectDefault;
  }
  if (
    opts.projectDefault === 'cinematic_hybrid' &&
    opts.requested === 'full_vertical'
  ) {
    return 'cinematic_hybrid';
  }
  return opts.requested;
}

export function buildFramingVideoFilter(opts: {
  aspectRatio: CineStudioAspectRatio;
  reframeMode: CineStudioReframeMode;
  targetW: number;
  targetH: number;
  vPrep: string;
  pan: number;
  dynamicZoom: boolean;
  camera?: CineStudioCameraMode;
  durationSec: number;
  targetFps?: number;
  applyCamera: boolean;
  fgColorFilter?: string;
  fastCamera?: boolean;
  focus?: CineStudioSceneFocus;
  blackBarCrop?: string | null;
  avoidHardsubs?: boolean;
  isHdr?: boolean;
  sourceWidth?: number;
  sourceHeight?: number;
}): string {
  const { aspectRatio, targetW, targetH, pan, dynamicZoom } = opts;
  const hdrPrefix = opts.isHdr
    ? ',zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p'
    : '';
  const hardsubPreCrop = opts.avoidHardsubs ? ',crop=iw:trunc(ih*0.88/2)*2:0:0' : '';
  const vPrep = `${opts.vPrep}${hdrPrefix}${opts.blackBarCrop ? `,${opts.blackBarCrop}` : ''}${hardsubPreCrop}`;
  const zoomFactor = dynamicZoom ? 1.05 : 1.0;
  const zoomW = Math.round((targetW * zoomFactor) / 2) * 2;
  const zoomH = Math.round((targetH * zoomFactor) / 2) * 2;
  const fgColorSuffix = opts.fgColorFilter ? `,${opts.fgColorFilter}` : '';
  const srcIsPortrait = Boolean(
    opts.sourceWidth &&
      opts.sourceHeight &&
      opts.sourceWidth > 0 &&
      opts.sourceHeight > opts.sourceWidth * 1.05
  );

  const reframeMode: CineStudioReframeMode = opts.reframeMode;
  const focusPan = buildFocusPanExpression({
    focus: opts.focus,
    fallbackPan: pan,
    durationSec: opts.durationSec,
  });

  const buildCam = (): string =>
    opts.applyCamera
      ? buildCameraMotionFilter({
          camera: opts.camera,
          targetW,
          targetH,
          durationSec: opts.durationSec,
          targetFps: opts.targetFps,
          fastMode: opts.fastCamera,
        })
      : '';

  // 1) full_vertical: clean centered 9:16 full-bleed vertical crop (no auto-pan drift)
  if (aspectRatio === '9:16' && (reframeMode === 'full_vertical' || (srcIsPortrait && reframeMode === 'cinematic_hybrid'))) {
    const camFilter = buildCam();
    return `[0:v]${vPrep},scale=${zoomW}:${zoomH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${targetW}:${targetH}:(iw-${targetW})/2:(ih-${targetH})/2${fgColorSuffix},setsar=1${camFilter ? `,${camFilter}` : ''}[vbase]`;
  }

  // 2) smart_pan: dynamic subject-tracking 9:16 crop following focusPan / keyframes
  if (aspectRatio === '9:16' && reframeMode === 'smart_pan') {
    const camFilter = buildCam();
    return `[0:v]${vPrep},scale=${zoomW}:${zoomH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${targetW}:${targetH}:max(0\\,min(iw-${targetW}\\,(iw-${targetW})*${focusPan.xFracExpr})):(ih-${targetH})/2${fgColorSuffix},setsar=1${camFilter ? `,${camFilter}` : ''}[vbase]`;
  }

  // 3) cinematic_hybrid: immersive cinema window over blurred framing; adapt height & zoom on unverified ultra-wide sources (>= 2.05:1) so speakers stay in frame
  if (aspectRatio === '9:16' && reframeMode === 'cinematic_hybrid') {
    const camFilter =
      opts.applyCamera && opts.camera && opts.camera !== 'static' && opts.camera !== 'auto'
        ? buildCam()
        : '';
    const srcAspect =
      opts.sourceWidth && opts.sourceHeight && opts.sourceWidth > 0 && opts.sourceHeight > 0
        ? opts.sourceWidth / opts.sourceHeight
        : 16 / 9;
    const hasVerifiedFocus = Boolean(
      opts.focus &&
        typeof opts.focus.confidence === 'number' &&
        opts.focus.confidence >= 0.65
    );
    const isUnverifiedUltraWide = srcAspect >= 2.05 && !hasVerifiedFocus;
    const hybridH = Math.round((targetH * (isUnverifiedUltraWide ? 0.42 : 0.65)) / 2) * 2;
    const hybridZoom = isUnverifiedUltraWide ? 1.02 : 1.24;
    const fgPipeline =
      `[fg]scale=${Math.round((targetW * hybridZoom) / 2) * 2}:${hybridH}:force_original_aspect_ratio=increase:flags=lanczos,` +
      `crop=${targetW}:min(ih\\,${hybridH}):max(0\\,min(iw-${targetW}\\,(iw-${targetW})*${focusPan.xFracExpr})):(ih-min(ih\\,${hybridH}))/2${fgColorSuffix},setsar=1[fgsc];`;
    return (
      `[0:v]${vPrep},split=2[bg][fg];` +
      `[bg]scale=270:480:force_original_aspect_ratio=increase:flags=bilinear,crop=270:480,gblur=sigma=22,colorlevels=romax=0.46:gomax=0.46:bomax=0.46,eq=saturation=0.72,scale=${targetW}:${targetH}:flags=bilinear,setsar=1[bgblur];` +
      fgPipeline +
      `[bgblur][fgsc]overlay=(W-w)/2:(H-h)/2,setsar=1${camFilter ? `,${camFilter}` : ''}[vbase]`
    );
  }

  // 4) letterbox_black: full widescreen frame with color grading applied BEFORE pure #000000 black bars
  if (aspectRatio === '9:16' && reframeMode === 'letterbox_black') {
    const camFilter = buildCam();
    return `[0:v]${vPrep},scale=${zoomW}:${zoomH}:force_original_aspect_ratio=decrease:flags=lanczos,crop=min(iw\\,${targetW}):min(ih\\,${targetH}):(iw-min(iw\\,${targetW}))/2:(ih-min(ih\\,${targetH}))/2${fgColorSuffix},pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1${camFilter ? `,${camFilter}` : ''}[vbase]`;
  }

  // 5) letterbox_blur (and fallback for 9:16): full uncropped widescreen frame over smooth 270x480 blurred cinema backdrop
  if (aspectRatio === '9:16') {
    const camFilter = buildCam();
    return (
      `[0:v]${vPrep},split=2[bg][fg];` +
      `[bg]scale=270:480:force_original_aspect_ratio=increase:flags=bilinear,crop=270:480,gblur=sigma=18,colorlevels=romax=0.52:gomax=0.52:bomax=0.52,eq=saturation=0.80,scale=${targetW}:${targetH}:flags=bilinear,setsar=1[bgblur];` +
      `[fg]scale=${zoomW}:${zoomH}:force_original_aspect_ratio=decrease:flags=lanczos,crop=min(iw\\,${targetW}):min(ih\\,${targetH}):(iw-min(iw\\,${targetW}))/2:(ih-min(ih\\,${targetH}))/2${fgColorSuffix},setsar=1[fgsc];` +
      `[bgblur][fgsc]overlay=(W-w)/2:(H-h)/2,setsar=1${camFilter ? `,${camFilter}` : ''}[vbase]`
    );
  }

  if (aspectRatio === '1:1') {
    return `[0:v]${vPrep},scale=${zoomW}:${zoomH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${targetW}:${targetH}:(iw-${targetW})/2:(ih-${targetH})/2${fgColorSuffix},setsar=1[vbase]`;
  }

  return `[0:v]${vPrep},scale=${zoomW}:${zoomH}:flags=lanczos:force_original_aspect_ratio=decrease,crop=min(iw\\,${targetW}):min(ih\\,${targetH}):(iw-min(iw\\,${targetW}))/2:(ih-min(ih\\,${targetH}))/2${fgColorSuffix},pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,setsar=1[vbase]`;
}

async function renderMultiVisualTrackIfPresent(opts: {
  sourceUrl: string;
  headersArgs: string[];
  hlsTimeline: HlsMovieTimeline | null;
  visuals: CineStudioSceneVisualShot[];
  sceneId: string;
  project: CineStudioProject;
  targetW: number;
  targetH: number;
  finalTargetDur: number;
  blackBarCrop?: string | null;
  workDir: string;
  ffmpegThreads?: number;
  hlsSegmentCache?: HlsSegmentCache;
  sourceSpecCache?: { value: ClipVideoSpec | null };
  signal?: AbortSignal;
}): Promise<string | null> {
  if (!opts.visuals || opts.visuals.length < 2) return null;
  const effectiveThreads =
    typeof opts.ffmpegThreads === 'number' && opts.ffmpegThreads > 0
      ? Math.min(8, Math.floor(opts.ffmpegThreads))
      : ENV.cineFfmpegThreads;
  const targetFps =
    opts.project.targetFps === 24 || opts.project.targetFps === 25 || opts.project.targetFps === 30
      ? opts.project.targetFps
      : 30;
  const isLocal = !opts.sourceUrl.startsWith('http://') && !opts.sourceUrl.startsWith('https://');
  const subClips: string[] = [];
  const tempFiles: string[] = [];
  const totalRawVisualDur = opts.visuals.reduce((acc, v) => {
    const rate =
      typeof v.playbackRate === 'number' && Number.isFinite(v.playbackRate)
        ? Math.max(0.75, Math.min(1.35, v.playbackRate))
        : 1;
    return acc + Math.max(0.8, (v.endSec - v.startSec) / rate);
  }, 0);
  const scaleFactor =
    totalRawVisualDur > 0 ? Math.max(0.65, Math.min(1.85, opts.finalTargetDur / totalRawVisualDur)) : 1;

  try {
    for (let i = 0; i < opts.visuals.length; i += 1) {
      if (opts.signal?.aborted) break;
      const v = opts.visuals[i];
      const shotRate =
        typeof v.playbackRate === 'number' && Number.isFinite(v.playbackRate)
          ? Math.max(0.75, Math.min(1.35, v.playbackRate))
          : 1;
      const shotDur = Math.max(
        0.8,
        Math.min(20, ((v.endSec - v.startSec) / shotRate) * scaleFactor)
      );
      const sourceReadDur = Math.max(0.9, shotDur * shotRate);
      const shotOut = path.join(opts.workDir, `mv_${opts.sceneId}_${i}.mp4`);
      tempFiles.push(shotOut);

      let shotInput = opts.sourceUrl;
      let shotIsLocal = isLocal;
      let shotSeek = Math.max(0, v.startSec);
      let shotFilterTrim = 0;
      let usedPreparedSlice = false;
      let shotAvailableDurSec = opts.project.analysis?.sourceDurationSec || 0;
      const rawSubPath = path.join(
        opts.workDir,
        opts.hlsTimeline?.initUrl ? `mv_raw_${opts.sceneId}_${i}.mp4` : `mv_raw_${opts.sceneId}_${i}.ts`
      );

      if (opts.hlsTimeline && opts.hlsTimeline.segments.length > 0) {
        const endT = v.startSec + sourceReadDur + 4;
        const matchingSegs = opts.hlsTimeline.segments.filter(
          (s) => s.startSec + s.durationSec > v.startSec && s.startSec < endT
        );
        if (matchingSegs.length > 0) {
          const rawInitBuf = opts.hlsTimeline.initUrl
            ? await fetchCachedHlsBinary(
                opts.hlsTimeline.initUrl,
                opts.hlsTimeline.headers,
                opts.hlsSegmentCache
              )
            : null;
          const initBuf = sanitizeFetchedMediaSegment(rawInitBuf, true);
          const segCap = Math.max(10, Math.ceil((sourceReadDur + 4) / 1.5) + 3);
          const hlsHeaders = opts.hlsTimeline.headers;
          const downloaded = await Promise.all(
            matchingSegs.slice(0, segCap).map((s) =>
              fetchCachedHlsBinary(s.url, hlsHeaders, opts.hlsSegmentCache)
            )
          );
          const sanitizedSegs = downloaded.map((b) => sanitizeFetchedMediaSegment(b, Boolean(initBuf)));
          const firstValidIdx = sanitizedSegs.findIndex((b) => Boolean(b));
          if (firstValidIdx >= 0 && (!opts.hlsTimeline.initUrl || initBuf)) {
            const contiguousSegs: Buffer[] = [];
            let coveredDur = 0;
            for (let k = firstValidIdx; k < sanitizedSegs.length; k += 1) {
              const segBuf = sanitizedSegs[k];
              if (!segBuf) break;
              contiguousSegs.push(segBuf);
              coveredDur += matchingSegs[k].durationSec;
            }
            const rawSeek = Math.max(0, v.startSec - matchingSegs[firstValidIdx].startSec);
            if (contiguousSegs.length > 0 && coveredDur - rawSeek >= sourceReadDur - 0.15) {
              await fs.promises.writeFile(
                rawSubPath,
                Buffer.concat([...(initBuf ? [initBuf] : []), ...contiguousSegs])
              );
              tempFiles.push(rawSubPath);
              shotInput = rawSubPath;
              shotIsLocal = true;
              shotSeek = 0;
              shotFilterTrim = rawSeek;
              usedPreparedSlice = true;
              shotAvailableDurSec = coveredDur;
            }
          }
        }
      }

      let shotSpec = opts.sourceSpecCache?.value ?? null;
      if (!shotSpec && shotIsLocal) {
        shotSpec = await probeClipVideoSpec(shotInput).catch(() => null);
        if (shotSpec && opts.sourceSpecCache && !opts.sourceSpecCache.value) {
          opts.sourceSpecCache.value = shotSpec;
        }
      }
      const shotHasAudio = shotSpec ? Boolean(shotSpec.hasAudio) : true;

      // Guard each local sub-shot against leading black/dead or frozen frames before encoding
      if (shotIsLocal && !opts.signal?.aborted) {
        const probeBase = shotFilterTrim > 0 ? shotFilterTrim : shotSeek;
        const isDeadOrStatic = (h: { yavg: number | null; ydif: number | null }): boolean =>
          (h.yavg !== null && h.yavg < 26) || (h.ydif !== null && h.ydif < 0.8);
        const health = await probeSceneFrameHealth(shotInput, probeBase).catch(() => ({
          yavg: null,
          ydif: null,
        }));
        if (isDeadOrStatic(health)) {
          const maxSafeShift =
            shotAvailableDurSec > 0
              ? Math.max(0, shotAvailableDurSec - probeBase - sourceReadDur - 0.15)
              : 1.35;
          for (const nudge of [0.45, 0.9, 1.35]) {
            if (opts.signal?.aborted || nudge > maxSafeShift) break;
            const nudged = await probeSceneFrameHealth(shotInput, probeBase + nudge).catch(() => ({
              yavg: null,
              ydif: null,
            }));
            if (nudged.yavg !== null && !isDeadOrStatic(nudged)) {
              if (shotFilterTrim > 0) {
                shotFilterTrim += nudge;
              } else {
                shotSeek += nudge;
              }
              break;
            }
          }
        }
      }

      // 2-phase hybrid seek on remote files to guarantee IDR frame accuracy
      let preInputSeek = shotSeek;
      let extraRemoteTrim = 0;
      if (!shotIsLocal && shotSeek > 4.5) {
        preInputSeek = Math.max(0, shotSeek - 4);
        extraRemoteTrim = shotSeek - preInputSeek;
      }
      const totalFilterTrim = shotFilterTrim + extraRemoteTrim;

      const vRateSuffix = Math.abs(shotRate - 1) > 0.02 ? `,setpts=${(1 / shotRate).toFixed(3)}*PTS` : '';
      const aRateSuffix = Math.abs(shotRate - 1) > 0.02 ? `,atempo=${shotRate.toFixed(3)}` : '';
      const vPrep =
        totalFilterTrim > 0.2
          ? `setpts=PTS-STARTPTS,trim=start=${totalFilterTrim.toFixed(2)},setpts=PTS-STARTPTS${vRateSuffix}`
          : `setpts=PTS-STARTPTS${vRateSuffix}`;
      const aPrep =
        totalFilterTrim > 0.2
          ? `asetpts=PTS-STARTPTS,atrim=start=${totalFilterTrim.toFixed(2)},asetpts=PTS-STARTPTS${aRateSuffix}`
          : `asetpts=PTS-STARTPTS${aRateSuffix}`;
      const vGraph = buildFramingVideoFilter({
        aspectRatio: opts.project.aspectRatio,
        reframeMode: v.framing || opts.project.reframeMode,
        targetW: opts.targetW,
        targetH: opts.targetH,
        vPrep,
        pan: 0.5,
        dynamicZoom: Boolean(opts.project.antiCopyrightConfig?.dynamicZoom),
        camera: v.camera || 'static',
        durationSec: shotDur,
        applyCamera: true,
        focus: v.focus,
        blackBarCrop: opts.blackBarCrop,
        avoidHardsubs: Boolean(opts.project.avoidHardsubs),
        isHdr: Boolean(opts.project.analysis?.isHdr),
        sourceWidth: shotSpec?.width,
        sourceHeight: shotSpec?.height,
      });

      const shotAudioTag =
        !usedPreparedSlice &&
        typeof opts.project.selectedAudioStreamIndex === 'number' &&
        opts.project.selectedAudioStreamIndex >= 0
          ? `0:${opts.project.selectedAudioStreamIndex}`
          : '0:a';

      const shotDurStr = shotDur.toFixed(3);
      const audioBranch = shotHasAudio
        ? `[${shotAudioTag}]${aPrep},aformat=sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${shotDurStr},atrim=0:${shotDurStr},asetpts=PTS-STARTPTS[aout]`
        : `[1:a]atrim=duration=${shotDurStr},aformat=sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS[aout]`;

      const subArgs: string[] = [
        '-y',
        '-threads',
        String(effectiveThreads),
        ...(shotIsLocal ? [] : [...opts.headersArgs, '-rw_timeout', '12000000']),
        ...(preInputSeek > 0.1 ? ['-ss', preInputSeek.toFixed(2)] : []),
        '-i',
        shotInput,
        ...(shotHasAudio ? [] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']),
        '-t',
        shotDurStr,
        '-filter_complex',
        `${vGraph};[vbase]fps=${targetFps},trim=duration=${shotDurStr},setpts=PTS-STARTPTS[vout];${audioBranch}`,
        '-map',
        '[vout]',
        '-map',
        '[aout]',
        '-c:v',
        'libx264',
        '-preset',
        'superfast',
        '-crf',
        '18',
        '-pix_fmt',
        'yuv420p',
        '-vsync',
        'cfr',
        '-r',
        String(targetFps),
        '-g',
        String(targetFps * 2),
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ar',
        '48000',
        '-ac',
        '2',
        shotOut,
      ];

      await runFfmpegClipRender(subArgs, 38_000, { signal: opts.signal }).catch(() => {});
      if (fs.existsSync(shotOut) && fs.statSync(shotOut).size > 4096) {
        subClips.push(shotOut);
      }
    }

    if (subClips.length < 2) {
      for (const f of tempFiles) await fs.promises.rm(f, { force: true }).catch(() => {});
      return null;
    }

    const listPath = path.join(opts.workDir, `mv_list_${opts.sceneId}.txt`);
    const mergedPath = path.join(opts.workDir, `mv_merged_${opts.sceneId}.mp4`);
    tempFiles.push(listPath);
    await fs.promises.writeFile(
      listPath,
      subClips.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
      'utf8'
    );
    await runFfmpegClipRender(
      ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', mergedPath],
      20_000,
      { signal: opts.signal }
    );

    for (const f of tempFiles) {
      if (f !== mergedPath) await fs.promises.rm(f, { force: true }).catch(() => {});
    }
    if (fs.existsSync(mergedPath) && fs.statSync(mergedPath).size > 8192) {
      const mergedDur = await probeClipDurationSec(mergedPath).catch(() => null);
      if (mergedDur && mergedDur >= opts.finalTargetDur - 0.35) {
        return mergedPath;
      }
    }
    await fs.promises.rm(mergedPath, { force: true }).catch(() => {});
    return null;
  } catch {
    for (const f of tempFiles) await fs.promises.rm(f, { force: true }).catch(() => {});
    return null;
  }
}

export interface SceneAudioFilterGraphOptions {
  useSrcAudio: boolean;
  hasNarAudio: boolean;
  duckingEnabled: boolean;
  isInterleavedScene: boolean;
  isPureOriginalMode: boolean;
  aPrep: string;
  atempoChain: string;
  origVol: number;
  narPresenceChain: string;
  duckAttackMs: number;
  duckReleaseMs: number;
  finalTargetDur: number;
  narDelaySec?: number;
  nextSegmentIsNarrator?: boolean;
  audioInputTag?: string;
  skipEndFade?: boolean;
}

export function buildSceneAudioFilterGraph(opts: SceneAudioFilterGraphOptions): string {
  const durStr = Math.max(0.5, opts.finalTargetDur).toFixed(3);
  const fadeOutSt = Math.max(0.15, opts.finalTargetDur - 0.10).toFixed(3);
  const cleanFadeChain = opts.skipEndFade
    ? 'afade=t=in:st=0:d=0.04'
    : `afade=t=in:st=0:d=0.08,afade=t=out:st=${fadeOutSt}:d=0.09`;
  const boundedAudioOut = `apad=whole_dur=${durStr},atrim=0:${durStr},asetpts=PTS-STARTPTS[aout]`;
  const srcTag = opts.audioInputTag || '0:a';

  if (opts.useSrcAudio && opts.hasNarAudio) {
    // Allow full mute (0.0) when requested; otherwise keep movie audio whisper-quiet & broadly carve human vocal band (500Hz–2.8kHz)
    const effectiveOrigVol = Math.max(0, Math.min(0.12, opts.origVol));
    const narDelay = Math.max(0, opts.narDelaySec || 0);
    const hasLeadInEnvelope = opts.isInterleavedScene && narDelay > 0.25;
    if (effectiveOrigVol <= 0.005 && !hasLeadInEnvelope) {
      return `[1:a]${opts.narPresenceChain},acompressor=threshold=-16dB:ratio=2.6:attack=16:release=220:makeup=1.5dB,${cleanFadeChain},${boundedAudioOut}`;
    }
    const rampEnd = narDelay.toFixed(3);
    const rampStart = Math.max(0.02, narDelay - 0.18).toFixed(3);
    const rampSpan = Math.max(0.05, narDelay - Math.max(0.02, narDelay - 0.18)).toFixed(3);
    const volFilter = hasLeadInEnvelope
      ? `volume='if(lt(t,${rampStart}),0.88,if(lt(t,${rampEnd}),0.88-((0.88-${effectiveOrigVol.toFixed(3)})*(t-${rampStart})/${rampSpan}),${effectiveOrigVol.toFixed(3)}))':eval=frame`
      : `volume=${effectiveOrigVol.toFixed(3)}`;
    const freqDuckChain =
      'highpass=f=80,lowpass=f=4200,equalizer=f=500:t=q:w=0.9:g=-10,equalizer=f=1400:t=q:w=0.8:g=-16,equalizer=f=2800:t=q:w=1.0:g=-12';
    const paddedOrig = `[${srcTag}]${opts.aPrep},aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo${opts.atempoChain},${freqDuckChain},${volFilter},apad=whole_dur=${durStr},atrim=0:${durStr},asetpts=PTS-STARTPTS[orig]`;
    const effectiveReleaseMs = opts.nextSegmentIsNarrator
      ? Math.max(opts.duckReleaseMs, 750)
      : opts.duckReleaseMs;

    if (opts.duckingEnabled) {
      return (
        `${paddedOrig};` +
        `[1:a]${opts.narPresenceChain},apad=whole_dur=${durStr},atrim=0:${durStr},asetpts=PTS-STARTPTS,asplit=2[nar][narsc];` +
        `[orig][narsc]sidechaincompress=threshold=0.008:ratio=12.0:attack=${opts.duckAttackMs}:release=${effectiveReleaseMs}[ducked];` +
        `[ducked][nar]amix=inputs=2:duration=longest:dropout_transition=2:normalize=0,acompressor=threshold=-16dB:ratio=2.8:attack=14:release=220:makeup=1.6dB,${cleanFadeChain},${boundedAudioOut}`
      );
    }
    return (
      `${paddedOrig};` +
      `[1:a]${opts.narPresenceChain},apad=whole_dur=${durStr},atrim=0:${durStr},asetpts=PTS-STARTPTS[nar];` +
      `[orig][nar]amix=inputs=2:duration=longest:dropout_transition=2:normalize=0,acompressor=threshold=-16dB:ratio=2.8:attack=14:release=220:makeup=1.6dB,${cleanFadeChain},${boundedAudioOut}`
    );
  }

  if (opts.hasNarAudio) {
    return `[1:a]${opts.narPresenceChain},acompressor=threshold=-16dB:ratio=2.6:attack=16:release=220:makeup=1.5dB,${cleanFadeChain},${boundedAudioOut}`;
  }

  if (opts.useSrcAudio) {
    const dialogueEq = opts.isPureOriginalMode
      ? ',highpass=f=75,equalizer=f=2800:t=q:w=1.2:g=2.2'
      : '';
    // Normalize original dialogue clips cleanly to -16 LUFS so clips never drop below narrator level
    return `[${srcTag}]${opts.aPrep},aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo${opts.atempoChain}${dialogueEq},volume=${opts.origVol.toFixed(2)},acompressor=threshold=-18dB:ratio=3.2:attack=12:release=200:makeup=2.2dB,loudnorm=I=-16:TP=-2.0:LRA=9,${cleanFadeChain},${boundedAudioOut}`;
  }

  return `anullsrc=r=48000:cl=stereo,atrim=duration=${durStr},asetpts=PTS-STARTPTS[aout]`;
}

export async function probeSceneFrameHealth(
  inputPath: string,
  seekSec: number
): Promise<{ yavg: number | null; ydif: number | null }> {
  return new Promise((resolve) => {
    const args = [
      '-v',
      'info',
      ...(seekSec > 0.1 ? ['-ss', seekSec.toFixed(2)] : []),
      '-i',
      inputPath,
      '-vframes',
      '6',
      '-vf',
      'scale=160:-2:flags=fast_bilinear,signalstats,metadata=mode=print',
      '-an',
      '-f',
      'null',
      '-',
    ];
    execFile(FFMPEG_BIN, args, { timeout: 3_500, maxBuffer: 512 * 1024 }, (_err, _stdout, stderr) => {
      const log = String(stderr || '');
      const yavgMatches = [...log.matchAll(/lavfi\.signalstats\.YAVG=([0-9.]+)/g)];
      const ydifMatches = [...log.matchAll(/lavfi\.signalstats\.YDIF=([0-9.]+)/g)];
      const avg =
        yavgMatches.length > 0
          ? yavgMatches.reduce((acc, m) => acc + Number(m[1] || 0), 0) / yavgMatches.length
          : null;
      const dif =
        ydifMatches.length > 0
          ? ydifMatches.reduce((acc, m) => acc + Number(m[1] || 0), 0) / ydifMatches.length
          : null;
      resolve({
        yavg: avg !== null && Number.isFinite(avg) ? avg : null,
        ydif: dif !== null && Number.isFinite(dif) ? dif : null,
      });
    });
  });
}

async function probeAverageLumaAtScene(
  inputPath: string,
  seekSec: number
): Promise<number | null> {
  const health = await probeSceneFrameHealth(inputPath, seekSec);
  return health.yavg;
}

async function detectLeadingBlackDurationSec(
  inputPath: string,
  seekSec: number,
  signal?: AbortSignal
): Promise<number> {
  if (!inputPath || /^https?:\/\//i.test(inputPath) || !fs.existsSync(inputPath)) return 0;
  return new Promise((resolve) => {
    const args = [
      '-v',
      'info',
      '-ss',
      Math.max(0, seekSec).toFixed(3),
      '-t',
      '1.4',
      '-i',
      inputPath,
      '-an',
      '-vf',
      'blackdetect=d=0.20:pix_th=0.10',
      '-f',
      'null',
      '-',
    ];
    const child = execFile(
      FFMPEG_BIN,
      args,
      { timeout: 4500, maxBuffer: 512 * 1024 },
      (_err, _stdout, stderr) => {
        const text = String(stderr || '');
        const m = /black_start:([0-9.]+)\s+black_end:([0-9.]+)/.exec(text);
        if (!m) {
          resolve(0);
          return;
        }
        const bStart = Number.parseFloat(m[1]);
        const bEnd = Number.parseFloat(m[2]);
        if (Number.isFinite(bStart) && Number.isFinite(bEnd) && bStart <= 0.08 && bEnd > 0.18) {
          resolve(Math.min(1.2, bEnd + 0.08));
          return;
        }
        resolve(0);
      }
    );
    if (signal) {
      const onAbort = () => child.kill('SIGKILL');
      signal.addEventListener('abort', onAbort, { once: true });
      child.on('close', () => signal.removeEventListener('abort', onAbort));
    }
  });
}

export async function renderCineStudioSceneClip(opts: {
  sourceUrl: string;
  headersArgs: string[];
  hlsTimeline: HlsMovieTimeline | null;
  scene: CineStudioSceneClip;
  project: CineStudioProject;
  workDir: string;
  outputPath: string;
  ffmpegThreads?: number;
  nextSegmentIsNarrator?: boolean;
  dialogueCues?: ParsedSubtitleLine[];
  hookTitleOverride?: string;
  skipHookCard?: boolean;
  hlsSegmentCache?: HlsSegmentCache;
  sourceSpecCache?: { value: ClipVideoSpec | null };
  sourceCropCache?: { checked: boolean; value: string | null };
  signal?: AbortSignal;
  onStage?: (detail: string) => void;
}): Promise<{
  ok: boolean;
  spec: ClipVideoSpec | null;
  durationSec: number;
  cropApplied?: boolean;
  degradedFallback?: boolean;
  fallbackStage?: string;
  captionSource?: CineStudioCaptionSource;
  errorReason?: string;
}> {
  const effectiveThreads =
    typeof opts.ffmpegThreads === 'number' && opts.ffmpegThreads > 0
      ? Math.min(8, Math.floor(opts.ffmpegThreads))
      : ENV.cineFfmpegThreads;
  const { width: outW, height: outH } = resolveHighlightsDimensions(
    opts.project.aspectRatio === '1:1' ? '16:9' : opts.project.aspectRatio,
    opts.project.resolution
  );
  const targetW = opts.project.aspectRatio === '1:1' ? outH : outW;
  const targetH = outH;
  const targetFps =
    opts.project.targetFps === 24 || opts.project.targetFps === 25 || opts.project.targetFps === 30
      ? opts.project.targetFps
      : 30;

  let effectiveStart = Math.max(0, opts.scene.sourceStartSec + opts.scene.trimInSec);
  const isFirstInPart =
    opts.project.scenes.findIndex((s) => s.partIndex === opts.scene.partIndex) ===
    opts.project.scenes.findIndex((s) => s.id === opts.scene.id);
  if (isFirstInPart && !opts.scene.keepOriginalDialogue && !opts.signal?.aborted) {
    const blackSkip = await detectLeadingBlackDurationSec(opts.sourceUrl, effectiveStart, opts.signal);
    if (blackSkip > 0) {
      effectiveStart = Number((effectiveStart + blackSkip).toFixed(3));
    }
  }
  const rawClipDur = Math.max(2.2, opts.scene.sourceDurationSec - opts.scene.trimInSec - opts.scene.trimOutSec);
  const baseSpeed = Math.max(0.5, Math.min(2.0, opts.scene.speed || 1));
  const configuredExportProfile = opts.project.exportProfile || 'viral_growth_55s';
  const configuredClipRate =
    typeof opts.project.clipPlaybackRate === 'number' && Number.isFinite(opts.project.clipPlaybackRate)
      ? Math.max(0.9, Math.min(1.25, opts.project.clipPlaybackRate))
      : 1.0;
  const speed =
    Math.abs(baseSpeed - 1) >= 0.02
      ? baseSpeed
      : opts.scene.keepOriginalDialogue && configuredClipRate > 1.005
        ? configuredClipRate
        : opts.project.antiCopyrightConfig?.subtleSpeedBoost
          ? 1.03
          : baseSpeed;
  const scaledVideoDur = rawClipDur / speed;
  const effectiveAudioMode: CineStudioViralAudioMode =
    opts.project.viralAudioMode ||
    (opts.project.viralFactoryMode && !opts.project.narrationEnabled
      ? 'original_only'
      : 'interleaved_hybrid');
  const requestedNarDelaySec =
    typeof opts.scene.narrationDelaySec === 'number' && Number.isFinite(opts.scene.narrationDelaySec)
      ? Math.max(0, Math.min(8, opts.scene.narrationDelaySec))
      : effectiveAudioMode === 'interleaved_hybrid'
        ? Math.max(0, Math.min(8, opts.project.interleaveLeadInSec ?? 2.4))
        : 0;
  const ttsPadSec = requestedNarDelaySec > 0.2 ? 0.18 : 0.15;

  let narAudioPath: string | null = null;
  let narProbedDurSec = 0;
  if (
    opts.project.narrationEnabled &&
    effectiveAudioMode !== 'original_only' &&
    !opts.scene.keepOriginalDialogue &&
    opts.scene.narrationAudioFile &&
    fs.existsSync(opts.scene.narrationAudioFile)
  ) {
    let narDur: number | null = null;
    if (
      typeof opts.scene.narrationDurationSec === 'number' &&
      opts.scene.narrationDurationSec > 0.1
    ) {
      try {
        if (fs.statSync(opts.scene.narrationAudioFile).size > 512) {
          narDur = opts.scene.narrationDurationSec;
        }
      } catch {
        narDur = null;
      }
    }
    if (!narDur) {
      narDur = await probeClipDurationSec(opts.scene.narrationAudioFile).catch(() => null);
    }
    if (narDur && narDur > 0.1) {
      narAudioPath = opts.scene.narrationAudioFile;
      narProbedDurSec = narDur;
    }
  }

  // Bounded voice tempo adaptation: respect explicit reconciled pacing override (down to 0.88x)
  // and avoid compressing narration when a scene carries a reconciled minimum duration floor.
  const voiceFitMode = opts.project.voiceFitConfig?.fitMode || 'adaptive';
  const voiceMaxAdaptRatio = Math.max(
    1.0,
    Math.min(1.25, opts.project.voiceFitConfig?.maxAdaptRatio ?? 1.12)
  );
  let narAtempoRatio = 1.0;
  const rawNarDurForFit =
    narProbedDurSec > 0 ? narProbedDurSec : opts.scene.narrationDurationSec || 0;
  if (
    typeof opts.scene.voiceAtempoOverride === 'number' &&
    Number.isFinite(opts.scene.voiceAtempoOverride)
  ) {
    narAtempoRatio = Number(
      Math.max(0.88, Math.min(1.15, opts.scene.voiceAtempoOverride)).toFixed(3)
    );
  } else if (
    narAudioPath &&
    rawNarDurForFit > 0.2 &&
    voiceFitMode === 'adaptive' &&
    voiceMaxAdaptRatio > 1.005 &&
    opts.scene.minRenderedDurationSec === undefined
  ) {
    const availVoiceWindowSec = Math.max(1.2, scaledVideoDur - requestedNarDelaySec - ttsPadSec);
    if (rawNarDurForFit > availVoiceWindowSec + 0.08) {
      const neededRatio = rawNarDurForFit / availVoiceWindowSec;
      narAtempoRatio = Number(Math.min(voiceMaxAdaptRatio, Math.max(1.0, neededRatio)).toFixed(3));
    }
  }

  const adaptedNarDurSec = rawNarDurForFit > 0 ? rawNarDurForFit / narAtempoRatio : 0;
  const ttsDur =
    narAudioPath && adaptedNarDurSec > 0 ? adaptedNarDurSec + requestedNarDelaySec + ttsPadSec : 0;
  const hasExplicitMultiVisuals = Array.isArray(opts.scene.visuals) && opts.scene.visuals.length >= 2;
  // Give single-shot narration enough headroom so spoken words are never chopped mid-sentence while capping extreme overhangs
  const maxSafeSingleShotDur = Math.max(scaledVideoDur, Math.min(90, scaledVideoDur * 1.45 + 1.5));
  const boundedTtsDur = hasExplicitMultiVisuals
    ? ttsDur
    : Math.min(ttsDur, maxSafeSingleShotDur);
  const reconciledFloorDur =
    typeof opts.scene.minRenderedDurationSec === 'number' &&
    Number.isFinite(opts.scene.minRenderedDurationSec)
      ? Math.max(0, Math.min(90, opts.scene.minRenderedDurationSec))
      : 0;
  // Allow punchy standalone viral-clip narrator intros (e.g. 1.2s-1.8s) to end cleanly with zero dead tail
  const minSceneFloor =
    opts.hookTitleOverride && !opts.scene.keepOriginalDialogue && narAudioPath ? 1.1 : 2.2;
  // When narration is active, match speech + tiny breath pad unless duration reconciliation requires breathing room
  let finalTargetDur =
    narAudioPath && boundedTtsDur > 0 && !opts.scene.keepOriginalDialogue
      ? Math.max(minSceneFloor, Math.min(90, Math.max(boundedTtsDur, reconciledFloorDur)))
      : Math.max(2.2, Math.min(90, Math.max(scaledVideoDur, boundedTtsDur, reconciledFloorDur)));
  const sourceExtractDur = Math.max(3, Math.ceil(finalTargetDur * speed) + 2);
  if (
    opts.hlsTimeline &&
    opts.hlsTimeline.totalDurationSec > 4 &&
    effectiveStart > opts.hlsTimeline.totalDurationSec - 2.5
  ) {
    effectiveStart = Math.max(
      0,
      opts.hlsTimeline.totalDurationSec - Math.min(opts.hlsTimeline.totalDurationSec * 0.75, Math.max(sourceExtractDur, 5))
    );
  }

  const partSceneIndices = opts.project.scenes
    .map((s, idx) => (s.partIndex === opts.scene.partIndex ? idx : -1))
    .filter((idx) => idx >= 0);
  const currentSceneIdx = opts.project.scenes.findIndex((s) => s.id === opts.scene.id);
  const partLocalIdx = Math.max(0, partSceneIndices.indexOf(currentSceneIdx));
  const isOpeningSceneOfPart =
    partSceneIndices.length > 0 ? partSceneIndices[0] === currentSceneIdx : opts.scene.id.endsWith('_s1');
  const isClosingSceneOfPart =
    partSceneIndices.length === 0 || partSceneIndices[partSceneIndices.length - 1] === currentSceneIdx;

  // Double Hook Motion: strictly opt-in (`doubleHookMotionEnabled === true`) and clamped within the chosen clip window
  let effectiveVisuals: CineStudioSceneVisualShot[] | undefined =
    hasExplicitMultiVisuals ? opts.scene.visuals : undefined;
  if (
    !effectiveVisuals &&
    opts.project.doubleHookMotionEnabled === true &&
    isOpeningSceneOfPart &&
    !opts.scene.keepOriginalDialogue &&
    configuredExportProfile !== 'classic' &&
    finalTargetDur >= 2.6 &&
    rawClipDur >= 2.6
  ) {
    const clipEndLimit = effectiveStart + rawClipDur;
    const halfDur = Math.max(1.1, Number((Math.min(finalTargetDur, rawClipDur) * 0.5).toFixed(2)));
    const secondStart = Math.min(clipEndLimit - 1.0, effectiveStart + halfDur + 0.25);
    const secondEnd = Math.min(clipEndLimit, secondStart + halfDur);
    if (secondEnd - secondStart >= 0.9) {
      const baseFocus = opts.scene.focus;
      const altX = Math.min(0.88, Math.max(0.12, (baseFocus?.x ?? 0.5) + 0.05));
      effectiveVisuals = [
        {
          startSec: effectiveStart,
          endSec: Number((effectiveStart + halfDur).toFixed(2)),
          camera: opts.scene.cameraCue && opts.scene.cameraCue !== 'static' ? normalizeCameraModeV2(opts.scene.cameraCue) : 'slow_zoom_in',
          focus: baseFocus,
          framing: opts.scene.framingOverride || opts.project.reframeMode,
        },
        {
          startSec: Number(secondStart.toFixed(2)),
          endSec: Number(secondEnd.toFixed(2)),
          camera: 'detail_focus',
          focus: {
            type: baseFocus?.type || 'person',
            target: baseFocus?.target || 'subject',
            x: altX,
            y: baseFocus?.y ?? 0.45,
          },
          framing: opts.scene.framingOverride || opts.project.reframeMode,
        },
      ];
    }
  }

  // 0) Multi-visual shots support (V2/V3 JSON `visuals[]` or Double Hook Motion): pre-assemble 2+ short visual shots under one narration
  let multiVisualMergedPath: string | null = null;
  if (!opts.scene.keepOriginalDialogue && effectiveVisuals && effectiveVisuals.length >= 2) {
    multiVisualMergedPath = await renderMultiVisualTrackIfPresent({
      sourceUrl: opts.sourceUrl,
      headersArgs: opts.headersArgs,
      hlsTimeline: opts.hlsTimeline,
      visuals: effectiveVisuals,
      sceneId: opts.scene.id,
      project: opts.project,
      targetW,
      targetH,
      finalTargetDur,
      blackBarCrop: opts.sourceCropCache?.checked ? opts.sourceCropCache.value : undefined,
      workDir: opts.workDir,
      ffmpegThreads: effectiveThreads,
      hlsSegmentCache: opts.hlsSegmentCache,
      sourceSpecCache: opts.sourceSpecCache,
      signal: opts.signal,
    });
  }

  // 1) Local HLS slice (parallel segment fetches) directly into decode-ready raw file (no lossy -c copy seek)
  const rawInputPath = path.join(
    opts.workDir,
    opts.hlsTimeline?.initUrl ? `scene_src_${opts.scene.id}.mp4` : `scene_src_${opts.scene.id}.ts`
  );
  const isLocal = !opts.sourceUrl.startsWith('http://') && !opts.sourceUrl.startsWith('https://');
  let preparedLocal = Boolean(multiVisualMergedPath);
  let localSeekOffsetSec = 0;

  if (!multiVisualMergedPath && opts.hlsTimeline && opts.hlsTimeline.segments.length > 0) {
    const endTarget = effectiveStart + sourceExtractDur + 4;
    const matchingSegs = opts.hlsTimeline.segments.filter(
      (s) => s.startSec + s.durationSec > effectiveStart && s.startSec < endTarget
    );
    if (matchingSegs.length > 0) {
      const rawInitBuf = opts.hlsTimeline.initUrl
        ? await fetchCachedHlsBinary(
            opts.hlsTimeline.initUrl,
            opts.hlsTimeline.headers,
            opts.hlsSegmentCache
          )
        : null;
      const initBuf = sanitizeFetchedMediaSegment(rawInitBuf, true);

      const segBuffers: Array<Buffer | null> = new Array(matchingSegs.length).fill(null);
      const DL_BATCH = 4;
      let consecutiveFailedBatches = 0;
      for (let i = 0; i < matchingSegs.length; i += DL_BATCH) {
        if (opts.signal?.aborted) break;
        const batch = matchingSegs.slice(i, i + DL_BATCH);
        const downloaded = await Promise.all(
          batch.map((s) =>
            fetchCachedHlsBinary(s.url, opts.hlsTimeline!.headers, opts.hlsSegmentCache)
          )
        );
        let batchOk = 0;
        for (let j = 0; j < downloaded.length; j += 1) {
          const clean = sanitizeFetchedMediaSegment(downloaded[j], Boolean(initBuf));
          segBuffers[i + j] = clean;
          if (clean) batchOk += 1;
        }
        if (batchOk === 0) {
          consecutiveFailedBatches += 1;
          if (consecutiveFailedBatches >= 1 && i === 0) break;
        } else {
          consecutiveFailedBatches = 0;
        }
      }

      const firstValidIdx = segBuffers.findIndex((b) => Boolean(b));
      if (firstValidIdx >= 0 && (!opts.hlsTimeline.initUrl || initBuf)) {
        const contiguousSegs: Buffer[] = [];
        let localAvailableDur = 0;
        for (let k = firstValidIdx; k < segBuffers.length; k += 1) {
          const b = segBuffers[k];
          if (!b) break;
          contiguousSegs.push(b);
          localAvailableDur += matchingSegs[k].durationSec;
        }
        const bufs = [...(initBuf ? [initBuf] : []), ...contiguousSegs];
        const neededLocalDur = Math.max(finalTargetDur * speed + 0.85, 3.0);
        if (contiguousSegs.length > 0 && bufs.length > 0 && localAvailableDur >= neededLocalDur) {
          await fs.promises.writeFile(rawInputPath, Buffer.concat(bufs));
          const rawSeek = Math.max(0, effectiveStart - matchingSegs[firstValidIdx].startSec);
          const maxSafeSeek = Math.max(0, localAvailableDur - neededLocalDur);
          localSeekOffsetSec = Math.max(0, Math.min(rawSeek, maxSafeSeek));
          preparedLocal = fs.existsSync(rawInputPath) && fs.statSync(rawInputPath).size > 4096;
        }
      }
    }
  }

  let inputForFilter = multiVisualMergedPath || (preparedLocal ? rawInputPath : opts.sourceUrl);
  let inputIsLocal = Boolean(multiVisualMergedPath) || preparedLocal || isLocal;

  const canReuseHlsSpec = Boolean(!multiVisualMergedPath && preparedLocal && opts.hlsTimeline);
  let srcSpec: ClipVideoSpec | null =
    canReuseHlsSpec && opts.sourceSpecCache?.value ? opts.sourceSpecCache.value : null;
  if (!srcSpec) {
    srcSpec = await probeClipVideoSpec(inputForFilter).catch(() => null);
    if (canReuseHlsSpec && srcSpec && opts.sourceSpecCache) {
      opts.sourceSpecCache.value = srcSpec;
    }
  }
  let remoteProbedDurSec: number | null = null;
  if (!srcSpec && !inputIsLocal) {
    const remoteProbe = await inspectMediaSourceWithFfprobe(
      inputForFilter,
      opts.headersArgs,
      false
    ).catch(() => null);
    if (remoteProbe && remoteProbe.videoCodec && remoteProbe.width > 0 && remoteProbe.height > 0) {
      srcSpec = {
        codec: remoteProbe.videoCodec,
        width: remoteProbe.width,
        height: remoteProbe.height,
        audioCodec: remoteProbe.audioStreams[0]?.codec || '',
        hasAudio: remoteProbe.audioStreams.length > 0,
      };
      if (remoteProbe.durationSec > 0) remoteProbedDurSec = remoteProbe.durationSec;
    }
  }
  if (!multiVisualMergedPath && preparedLocal && !srcSpec) {
    await fs.promises.rm(rawInputPath, { force: true }).catch(() => {});
    preparedLocal = false;
    localSeekOffsetSec = 0;
    inputForFilter = opts.sourceUrl;
    inputIsLocal = isLocal;
    const remoteProbe = await inspectMediaSourceWithFfprobe(
      inputForFilter,
      opts.headersArgs,
      isLocal
    ).catch(() => null);
    if (remoteProbe && remoteProbe.videoCodec && remoteProbe.width > 0 && remoteProbe.height > 0) {
      srcSpec = {
        codec: remoteProbe.videoCodec,
        width: remoteProbe.width,
        height: remoteProbe.height,
        audioCodec: remoteProbe.audioStreams[0]?.codec || '',
        hasAudio: remoteProbe.audioStreams.length > 0,
      };
      if (remoteProbe.durationSec > 0) remoteProbedDurSec = remoteProbe.durationSec;
    }
  }

  const srcHasAudio = srcSpec ? Boolean(srcSpec.hasAudio) : Boolean(opts.hlsTimeline || !isLocal);

  let detectedBlackBarCrop: string | null = null;
  if (!multiVisualMergedPath && srcSpec) {
    if (opts.sourceCropCache?.checked) {
      detectedBlackBarCrop = opts.sourceCropCache.value;
    } else {
      const cropProbeSource = isLocal && !preparedLocal ? opts.sourceUrl : inputForFilter;
      detectedBlackBarCrop = await detectSafeBlackBarCrop({
        inputPath: cropProbeSource,
        seekSec: preparedLocal ? localSeekOffsetSec : effectiveStart,
        sampleDurSec: inputIsLocal ? 1.5 : 1.1,
        sourceDurationSec:
          !preparedLocal && (opts.project.analysis?.sourceDurationSec || remoteProbedDurSec)
            ? opts.project.analysis?.sourceDurationSec || remoteProbedDurSec || undefined
            : undefined,
        srcWidth: srcSpec.width,
        srcHeight: srcSpec.height,
        headersArgs: opts.headersArgs,
        signal: opts.signal,
      }).catch(() => null);
      if (opts.sourceCropCache) {
        opts.sourceCropCache.checked = true;
        opts.sourceCropCache.value = detectedBlackBarCrop;
      }
    }
  } else if (multiVisualMergedPath && opts.sourceCropCache?.checked) {
    detectedBlackBarCrop = opts.sourceCropCache.value;
  }

  const configuredColdOpen =
    typeof opts.project.coldOpenNoSubsSec === 'number'
      ? opts.project.coldOpenNoSubsSec
      : opts.project.viralTemplate === 'dreamfilm_cold_open'
        ? 7
        : 0;
  const coldOpenOffsetSec =
    isOpeningSceneOfPart && configuredColdOpen > 0 && finalTargetDur > configuredColdOpen + 3
      ? Math.min(configuredColdOpen, finalTargetDur * 0.48)
      : 0;

  const narDelaySec =
    narAudioPath && (requestedNarDelaySec > 0 || coldOpenOffsetSec > 0)
      ? Math.max(
          0,
          Math.min(
            Math.max(requestedNarDelaySec, coldOpenOffsetSec),
            Math.max(0, finalTargetDur - Math.min(adaptedNarDurSec || narProbedDurSec, finalTargetDur * 0.65) - 0.35)
          )
        )
      : 0;

  // Frame 0 Dead/Black Detector: skip on pre-assembled multiVisualMergedPath (exact duration) and sync effectiveStart on local seek shift.
  // Opening scenes also guard static/frozen frames (ydif < 1.8); mid-video narrator scenes guard genuine black fade-ins (yavg < 22).
  if (
    inputIsLocal &&
    !multiVisualMergedPath &&
    !opts.scene.keepOriginalDialogue
  ) {
    const maxDeadProbeSteps = isOpeningSceneOfPart ? 4 : 3;
    const baseSeekCheck = preparedLocal ? localSeekOffsetSec : effectiveStart;
    for (let step = 0; step <= maxDeadProbeSteps; step += 1) {
      const deltaSec = Number((step * 0.35).toFixed(2));
      const candidateSeek = baseSeekCheck + deltaSec;
      const health = await probeSceneFrameHealth(inputForFilter, candidateSeek).catch(() => ({
        yavg: null,
        ydif: null,
      }));
      const isDead = isOpeningSceneOfPart
        ? (health.yavg !== null && health.yavg < 28) || (health.ydif !== null && health.ydif < 1.8)
        : (health.yavg !== null && health.yavg < 26) || (health.ydif !== null && health.ydif < 0.8);
      if (!isDead || health.yavg === null) {
        if (step > 0) {
          if (preparedLocal) {
            localSeekOffsetSec = candidateSeek;
            effectiveStart = Number((effectiveStart + deltaSec).toFixed(2));
          } else {
            effectiveStart = candidateSeek;
          }
        }
        break;
      }
      if (step === maxDeadProbeSteps) {
        if (preparedLocal) {
          localSeekOffsetSec = candidateSeek;
          effectiveStart = Number((effectiveStart + deltaSec).toFixed(2));
        } else {
          effectiveStart = candidateSeek;
        }
      }
    }
  }

  // Probe average scene luminance on local input so dark night scenes receive a subtle shadow lift
  const avgSceneLuma = inputIsLocal
    ? await probeAverageLumaAtScene(inputForFilter, preparedLocal ? localSeekOffsetSec : effectiveStart).catch(
        () => null
      )
    : null;
  const needsNightShadowLift = avgSceneLuma !== null && avgSceneLuma < 55;

  // Build ASS subtitle file for BOTH narrator scenes (TTS word boundaries) and original movie dialogue clips
  // (3-tier direct audio subtitling: whisper.cpp / FFmpeg whisper -> silencedetect-refined SRT -> audio-onset alignment).
  const assPath = path.join(opts.workDir, `sub_${opts.scene.id}.ass`);
  let hasAss = false;
  let clipSpeechOnsetSec = 0;
  let hudWordTimestamps: CineStudioWordTimestamp[] = Array.isArray(opts.scene.wordTimestamps)
    ? opts.scene.wordTimestamps
    : [];
  let resolvedCaptionSource: CineStudioCaptionSource | undefined = narAudioPath
    ? 'tts_word_boundary'
    : undefined;

  if (opts.project.subtitlePreset !== 'none') {
    const isClipDlg = Boolean(opts.scene.keepOriginalDialogue);
    const shouldCensor = Boolean(
      opts.project.tiktokCensorSubtitles || opts.project.viralTemplate === 'sigma_bio_funnel'
    );

    if (isClipDlg) {
      // Match calibrated SRT cues directly inside original-dialogue clips when available
      const clipEndSourceSec = effectiveStart + finalTargetDur * speed;
      const matchedSrtCues =
        Array.isArray(opts.dialogueCues) && opts.dialogueCues.length > 0
          ? opts.dialogueCues
              .filter((c) => c.endSec > effectiveStart + 0.08 && c.startSec < clipEndSourceSec - 0.08)
              .map((c): AssCueInput => {
                const relStart = Math.max(0.05, (c.startSec - effectiveStart) / speed);
                const relEnd = Math.min(finalTargetDur - 0.08, (c.endSec - effectiveStart) / speed);
                const text = shouldCensor ? censorSubtitleForTikTok(c.text) : c.text;
                return {
                  startSec: Number(relStart.toFixed(3)),
                  endSec: Number(Math.max(relStart + 0.35, relEnd).toFixed(3)),
                  text,
                  isClipDialogue: true,
                };
              })
              .filter((c) => c.endSec > c.startSec && c.text.trim().length > 0)
          : [];

      const rawFallbackClipText = String(opts.scene.subtitleText || opts.scene.dialogueLine || '').trim();
      const fallbackClipText = isMeaningfulSubtitleText(rawFallbackClipText) ? rawFallbackClipText : '';
      const maxDlgWords = Math.max(
        2,
        Math.min(4, opts.project.captionsConfig?.maxWordsPerBlock || 2)
      );
      const cleanHintText = (raw: string): string =>
        String(raw || '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\{[^}]+\}/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      const cleanTitle = cleanHintText(opts.project.title || '');
      const cleanContextSample = cleanHintText(
        fallbackClipText || matchedSrtCues.map((c) => c.text).join(' ')
      );
      // Prioritize proper nouns, acronyms, and model codes (e.g. Margaret Fairchild, DEXNOR, KCXE-4) FIRST
      // so dialect-mismatched SRT wording never pushes them past Whisper's 220-char prompt budget.
      const glossarySource = [
        cleanTitle,
        cleanContextSample,
        cleanHintText(opts.scene.sceneSummary || ''),
        cleanHintText(opts.scene.actTitle || ''),
      ].join(' ');
      const properTerms = Array.from(
        new Set(
          (glossarySource.match(/\b(?:[A-ZÁÉÍÓÚÜÑ]{2,}(?:-\d+)?|[A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]{2,}(?:\s+[A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]{2,}){0,2})\b/g) || [])
            .map((t) => t.trim())
            .filter((t) => t.length >= 3 && !/^(The|Las|Los|Una|Uno|Por|Con|Sin|Del|Que|Pero|Como)$/.test(t))
        )
      )
        .slice(0, 14)
        .join(', ');
      // Pass strictly as decoder `initialPrompt`, NEVER as `referenceText` (which would overwrite Whisper's real words!)
      const whisperInitialPrompt = [
        properTerms,
        cleanTitle && !properTerms.includes(cleanTitle) ? cleanTitle : '',
      ]
        .filter(Boolean)
        .join('. ')
        .slice(0, 220);
      const resolvedDlg = await resolveClipDialogueCaptionCues({
        inputPath: inputForFilter,
        isLocalInput: inputIsLocal,
        srcHasAudio,
        seekSec: preparedLocal ? localSeekOffsetSec : effectiveStart,
        accurateSeek: preparedLocal,
        sourceDurSec: finalTargetDur * speed,
        finalTargetDurSec: finalTargetDur,
        playbackRate: speed,
        audioLang: opts.project.whisperLanguage || opts.project.preferLang || 'auto',
        whisperMode: opts.project.whisperMode || 'hybrid',
        audioStreamIndex:
          typeof opts.project.selectedAudioStreamIndex === 'number'
            ? opts.project.selectedAudioStreamIndex
            : null,
        workDir: opts.workDir,
        fileStem: String(opts.scene.id),
        matchedSrtCues,
        fallbackText: fallbackClipText,
        ...(whisperInitialPrompt ? { initialPrompt: whisperInitialPrompt } : {}),
        maxWordsPerChunk: maxDlgWords,
        censorFn: shouldCensor ? censorSubtitleForTikTok : undefined,
        threads: effectiveThreads,
        signal: opts.signal,
      });

      clipSpeechOnsetSec = resolvedDlg.onsetSec;
      resolvedCaptionSource = resolvedDlg.captionSource;

      // When Whisper detected real speech boundaries inside a local clip, trim awkward leading/trailing dead air
      // while respecting any reconciled minimum duration floor and shifting cues to stay millimeter-locked.
      let finalClipCues = resolvedDlg.cues;
      const isWhisperDirectSource =
        resolvedDlg.captionSource === 'whisper_http' ||
        resolvedDlg.captionSource === 'whisper_cpp' ||
        resolvedDlg.captionSource === 'ffmpeg_whisper';
      if (isWhisperDirectSource && resolvedDlg.words.length > 0 && inputIsLocal && !multiVisualMergedPath) {
        const speechTrim = computeWhisperClipSpeechTrim({
          words: resolvedDlg.words,
          clipDurationSec: finalTargetDur,
          minClipDurationSec: Math.max(2.0, reconciledFloorDur),
        });
        if (speechTrim.shouldTrim) {
          const sourceLeadDelta = Number((speechTrim.trimLeadSec * speed).toFixed(3));
          if (sourceLeadDelta > 0) {
            if (preparedLocal) {
              localSeekOffsetSec = Number((localSeekOffsetSec + sourceLeadDelta).toFixed(3));
            }
            effectiveStart = Number((effectiveStart + sourceLeadDelta).toFixed(3));
          }
          finalTargetDur = speechTrim.trimmedDurationSec;
          const maxCueEnd = Math.max(0.2, finalTargetDur - 0.03);
          finalClipCues = resolvedDlg.cues
            .map((cue) => {
              const s = Math.max(0.02, cue.startSec - speechTrim.trimLeadSec);
              const e = Math.min(maxCueEnd, Math.max(s + 0.08, cue.endSec - speechTrim.trimLeadSec));
              const shiftedWords = cue.words
                ? cue.words
                    .map((w) => {
                      const ws = Math.max(0.02, w.startSec - speechTrim.trimLeadSec);
                      const we = Math.min(maxCueEnd, Math.max(ws + 0.03, w.endSec - speechTrim.trimLeadSec));
                      return {
                        ...w,
                        startSec: Number(ws.toFixed(3)),
                        endSec: Number(we.toFixed(3)),
                      };
                    })
                    .filter((w) => w.endSec > w.startSec)
                : undefined;
              return {
                ...cue,
                startSec: Number(s.toFixed(3)),
                endSec: Number(e.toFixed(3)),
                ...(shiftedWords && shiftedWords.length > 0 ? { words: shiftedWords } : {}),
              };
            })
            .filter((cue) => cue.endSec > cue.startSec && cue.startSec < maxCueEnd);
          clipSpeechOnsetSec = Math.max(0, Number((clipSpeechOnsetSec - speechTrim.trimLeadSec).toFixed(3)));
        }
      }

      if (finalClipCues.length > 0) {
        const clipWordsFlat: CineStudioWordTimestamp[] = [];
        for (const cue of finalClipCues) {
          if (Array.isArray(cue.words) && cue.words.length > 0) {
            for (const w of cue.words) {
              clipWordsFlat.push(w);
            }
          }
        }
        if (clipWordsFlat.length > 0) {
          hudWordTimestamps = clipWordsFlat;
        }
        const assDoc = buildAssSubtitleDocument({
          cues: finalClipCues,
          preset: opts.project.subtitlePreset,
          width: targetW,
          height: targetH,
          captionsConfig: opts.project.captionsConfig,
          isClipDialogue: true,
        });
        if (assDoc) {
          await fs.promises.writeFile(assPath, assDoc, 'utf8');
          hasAss = fs.existsSync(assPath);
        }
      }
    } else {
      const rawUncensoredText = (
        opts.scene.subtitleText ||
        opts.scene.narrationText ||
        (opts.project.editorialEvidence ? '' : opts.scene.actTitle) ||
        ''
      ).trim();

      if (rawUncensoredText) {
        const rawCaptionText = shouldCensor
          ? censorSubtitleForTikTok(rawUncensoredText)
          : rawUncensoredText;

        if (!narAudioPath && inputIsLocal && srcHasAudio) {
          clipSpeechOnsetSec = await detectSpeechOnsetSec(
            inputForFilter,
            Math.min(2.2, finalTargetDur * 0.4)
          ).catch(() => 0);
        }

        const subLeadOffsetSec = narAudioPath
          ? Math.max(coldOpenOffsetSec, narDelaySec)
          : Math.max(coldOpenOffsetSec, clipSpeechOnsetSec);

        let sceneWordTimestamps = opts.scene.wordTimestamps;
        if (
          narAudioPath &&
          (!sceneWordTimestamps || sceneWordTimestamps.length === 0) &&
          opts.project.whisperMode !== 'srt' &&
          !opts.signal?.aborted
        ) {
          const narLang = String(opts.project.whisperLanguage || opts.project.preferLang || 'es')
            .toLowerCase()
            .startsWith('en')
            ? 'en'
            : 'es';
          const whisperNarRes = await withHardTimeout(
            transcribeNarrationAudioWithWhisper({
              audioPath: narAudioPath,
              referenceText: rawUncensoredText,
              language: narLang,
              playbackRate: 1.0,
              workDir: opts.workDir,
              fileStem: `nar_${opts.scene.id}`,
              signal: opts.signal,
            }).catch(() => null),
            8_000,
            null
          );
          if (whisperNarRes?.ok && whisperNarRes.words.length > 0) {
            sceneWordTimestamps = whisperNarRes.words;
            resolvedCaptionSource = whisperNarRes.captionSource;
          }
        }

        const hasRealWordTimestamps = Boolean(
          sceneWordTimestamps && sceneWordTimestamps.length > 0 && narAudioPath
        );
        const rawWordsForKaraoke = hasRealWordTimestamps
          ? sceneWordTimestamps!.map((w) => ({
              ...w,
              text: shouldCensor ? censorSubtitleForTikTok(w.text) : w.text,
            }))
          : rawCaptionText
            ? estimateWordTimestampsProportional(
                rawCaptionText,
                Math.max(1.2, finalTargetDur - subLeadOffsetSec - 0.12)
              )
            : [];

        const activeWords = normalizeSceneKaraokeWordTimings({
          words: rawWordsForKaraoke,
          finalTargetDur,
          leadOffsetSec: subLeadOffsetSec,
          atempoRatio: hasRealWordTimestamps ? narAtempoRatio : 1.0,
          scaleToWindow: !narAudioPath && subLeadOffsetSec > 0,
        });
        if (activeWords.length > 0) {
          hudWordTimestamps = activeWords;
        }

        const chunkSize =
          opts.project.subtitlePreset === 'single_word_flash'
            ? 1
            : opts.project.captionsConfig?.maxWordsPerBlock ||
              (configuredExportProfile !== 'classic' ? 2 : captionGroupSize(opts.project.subtitlePreset));
        const baseOffsetSec = hasRealWordTimestamps ? 0.0 : 0.02;
        const cues: AssCueInput[] =
          activeWords.length > 0
            ? chunkWordsForDynamicCaptions(activeWords, baseOffsetSec, chunkSize)
            : [
                {
                  startSec: Math.max(0.1, subLeadOffsetSec),
                  endSec: Math.max(subLeadOffsetSec + 1.2, finalTargetDur - 0.15),
                  text: rawCaptionText,
                },
              ];
        const assDoc = buildAssSubtitleDocument({
          cues,
          preset: opts.project.subtitlePreset,
          width: targetW,
          height: targetH,
          emphasisWords: opts.scene.emphasisWords,
          captionsConfig: opts.project.captionsConfig,
          isClipDialogue: false,
        });
        if (assDoc) {
          await fs.promises.writeFile(assPath, assDoc, 'utf8');
          hasAss = fs.existsSync(assPath);
        }
      }
    }
  }

  const safeSceneFileTag = String(opts.scene.id).replace(/[^a-zA-Z0-9_-]/g, '_');
  const layerAssPath = path.join(opts.workDir, `layers_${safeSceneFileTag}.ass`);
  const layerAss = buildMotionLayerAss(opts.scene.motionLayers, targetW, targetH, finalTargetDur);
  if (layerAss) await fs.promises.writeFile(layerAssPath, layerAss, 'utf8');

  const hudAssPath = path.join(opts.workDir, `hud_${safeSceneFileTag}.ass`);
  const configuredBannerStyle = opts.project.partBannerStyle || 'none';
  let hudAss = '';
  if (isPurpleCowHudStyle(configuredBannerStyle)) {
    const hudPartMeta = (opts.project.partMeta || []).find(
      (m) => m.partNumber - 1 === opts.scene.partIndex
    );
    const hudHookTitle =
      !opts.skipHookCard
        ? opts.hookTitleOverride ||
          hudPartMeta?.hookTitle ||
          (opts.scene.partIndex === 0 ? opts.project.povHeaderText : '') ||
          ''
        : '';
    const resolvedHudFont = resolveAvailableAssFont(
      String(opts.project.captionsConfig?.fontFamily || 'Montserrat')
        .replace(/[,\r\n]/g, '')
        .trim()
        .slice(0, 48) || 'Montserrat'
    ).fontName;
    hudAss = buildViralRetentionHudAss({
      width: targetW,
      height: targetH,
      durationSec: finalTargetDur,
      isVertical: opts.project.aspectRatio === '9:16',
      isEnglish: String(opts.project.preferLang || '').toUpperCase() === 'EN',
      partNumber: (opts.scene.partIndex || 0) + 1,
      totalParts: opts.project.partCount || DEFAULT_CINESTUDIO_CONTENT_PLAN.partCount,
      sceneIndexInPart: Math.max(0, partLocalIdx),
      totalScenesInPart: Math.max(1, partSceneIndices.length),
      isOpeningScene: isOpeningSceneOfPart && !opts.skipHookCard,
      isClosingScene: isClosingSceneOfPart,
      showPartNumber: opts.project.showPartNumber !== false,
      showMovieTitle: opts.project.showMovieTitle === true,
      movieTitle: opts.project.title,
      hookTitle: hudHookTitle,
      beatLabel: opts.scene.beatLabel,
      actTitle: opts.scene.actTitle,
      emotion: opts.scene.emotion,
      spokenText: opts.scene.narrationText || opts.scene.subtitleText || opts.scene.dialogueLine,
      explicitCalloutText: opts.scene.calloutText,
      wordTimestamps: hudWordTimestamps,
      watermarkText: opts.project.watermarkText,
      watermarkEnabled: opts.project.watermarkEnabled,
      fontName: resolvedHudFont,
      isStandaloneClip: Boolean(
        opts.hookTitleOverride ||
          (opts.project.showPartNumber === false && (opts.project.partMeta || []).length === 0)
      ),
    });
    if (hudAss) {
      await fs.promises.writeFile(hudAssPath, hudAss, 'utf8');
    }
  }

  const envPresetCandidate = String(
    process.env.CINESTUDIO_ENCODE_PRESET ||
      (opts.project.resolution === '1080p' ? process.env.CINESTUDIO_1080P_PRESET || '' : '')
  )
    .trim()
    .toLowerCase();
  const allowedEncodePresets = new Set(['ultrafast', 'superfast', 'veryfast', 'faster', 'fast']);
  const preset = allowedEncodePresets.has(envPresetCandidate) ? envPresetCandidate : 'superfast';

  interface RenderAttemptConfig {
    mode: 'full' | 'safe';
    skipDrawtextOverlays?: boolean;
    disableCameraMotion?: boolean;
    presetOverride?: string;
    inputPath: string;
    isLocalInput: boolean;
    seekSec: number;
    filterTrimStartSec?: number;
    includeSrcAudio: boolean;
    includeNarAudio: boolean;
    isPreFramedMultiVisual?: boolean;
  }

  const buildRenderArgs = (attempt: RenderAttemptConfig): string[] => {
    const pan = Math.max(0.14, Math.min(0.86, opts.scene.focalPanRatio || 0.5));
    // 2-phase hybrid seek on direct remote streams: pre-seek -4s before -i, then exact filter trim
    const rawSeek = Math.max(0, attempt.seekSec);
    const useHybridRemoteSeek = !attempt.isLocalInput && rawSeek > 4.5;
    const preInputSeekSec = useHybridRemoteSeek ? Math.max(0, rawSeek - 4) : rawSeek;
    const remoteDeltaTrim = useHybridRemoteSeek ? rawSeek - preInputSeekSec : 0;
    const filterTrim = Math.max(0, (attempt.filterTrimStartSec || 0) + remoteDeltaTrim);
    const vPrep =
      filterTrim > 0.025
        ? `setpts=PTS-STARTPTS,trim=start=${filterTrim.toFixed(3)},setpts=PTS-STARTPTS`
        : 'setpts=PTS-STARTPTS';
    const aPrep =
      filterTrim > 0.025
        ? `asetpts=PTS-STARTPTS,atrim=start=${filterTrim.toFixed(3)},asetpts=PTS-STARTPTS`
        : 'asetpts=PTS-STARTPTS';

    const rawEffectiveReframe: CineStudioReframeMode =
      opts.scene.framingOverride || opts.project.reframeMode || 'cinematic_hybrid';
    const effectiveReframe: CineStudioReframeMode = resolveConsistentFramingMode({
      requested: rawEffectiveReframe,
      projectDefault: opts.project.reframeMode || 'cinematic_hybrid',
      focusType: opts.scene.focus?.type,
      aspectRatio: opts.project.aspectRatio,
    });
    const effectiveCamera: CineStudioCameraMode = normalizeCameraModeV2(opts.scene.cameraCue);
    const colorFilter =
      attempt.mode === 'full' ? buildVideoColorGradeFilter(opts.project.colorGrade) : '';
    const nightLiftFilter =
      attempt.mode === 'full' && needsNightShadowLift
        ? 'eq=gamma=1.18:brightness=0.03:contrast=1.05'
        : '';
    const combinedFgColor = [nightLiftFilter, colorFilter].filter(Boolean).join(',');
    // Apply color grade & night lift strictly on foreground video BEFORE blurred backdrop or pure black letterbox padding
    const applyColorOnFg = Boolean(combinedFgColor) && !attempt.isPreFramedMultiVisual;

    const vFilters: string[] = [];
    if (attempt.isPreFramedMultiVisual) {
      vFilters.push(`[0:v]${vPrep},scale=${targetW}:${targetH}:flags=bicubic,setsar=1[vbase]`);
    } else {
      vFilters.push(
        buildFramingVideoFilter({
          aspectRatio: opts.project.aspectRatio,
          reframeMode: effectiveReframe,
          targetW,
          targetH,
          vPrep,
          pan,
          dynamicZoom: Boolean(opts.project.antiCopyrightConfig?.dynamicZoom),
          camera: effectiveCamera,
          durationSec: finalTargetDur,
          targetFps,
          applyCamera: attempt.mode === 'full' && !attempt.disableCameraMotion,
          fgColorFilter: applyColorOnFg ? combinedFgColor : undefined,
          focus: opts.scene.focus,
          blackBarCrop: detectedBlackBarCrop,
          avoidHardsubs: Boolean(opts.project.avoidHardsubs),
          isHdr: Boolean(opts.project.analysis?.isHdr),
          sourceWidth: srcSpec?.width,
          sourceHeight: srcSpec?.height,
        })
      );
    }

    const extraChain: string[] = [];
    if (Math.abs(speed - 1) > 0.02) {
      extraChain.push(`setpts=${(1 / speed).toFixed(3)}*PTS`);
    }
    extraChain.push(
      `fps=${targetFps}`,
      'tpad=stop_mode=clone:stop_duration=2.5',
      `trim=duration=${finalTargetDur.toFixed(3)}`,
      'setpts=PTS-STARTPTS'
    );
    if (opts.project.antiCopyrightConfig?.horizontalFlip) {
      extraChain.push('hflip');
    }

    if (attempt.mode === 'full') {
      const isVerticalOut = opts.project.aspectRatio === '9:16';
      if (combinedFgColor && !applyColorOnFg) extraChain.push(combinedFgColor);
      if (hasAss) {
        const escapedAss = escapeFfmpegFilterPath(assPath);
        extraChain.push(`ass='${escapedAss}'`);
      }

      const isEnglishProject = String(opts.project.preferLang || '').toUpperCase() === 'EN';
      const partNum = (opts.scene.partIndex || 0) + 1;
      const totalParts = opts.project.partCount || DEFAULT_CINESTUDIO_CONTENT_PLAN.partCount;
      const cleanMovieTitle = sanitizeClipText(opts.project.title.toUpperCase(), 26) || (isEnglishProject ? 'CINEMA' : 'CINE');

      const showPartNumber = opts.project.showPartNumber !== false;
      const showMovieTitle = opts.project.showMovieTitle === true;
      const showProgressBar =
        typeof opts.project.showProgressBar === 'boolean'
          ? opts.project.showProgressBar
          : configuredExportProfile !== 'classic';
      const bannerStyle = opts.project.partBannerStyle || 'none';

      // Progress bar positioned in safe zone (top strip on 9:16 so TikTok/Reels bottom UI never hides it), proportional to real seconds
      if (showProgressBar && partSceneIndices.length > 0 && !attempt.skipDrawtextOverlays) {
        const partScenes = partSceneIndices.map((idx) => opts.project.scenes[idx]).filter(Boolean);
        const { startFrac: barStartFrac, endFrac: barEndFrac } = computePartProgressBarSpan(
          partScenes,
          partLocalIdx,
          finalTargetDur
        );
        const safeDurExpr = Math.max(1, finalTargetDur).toFixed(2);
        const barWExpr = `max(8,iw*(${barStartFrac.toFixed(4)}+${(barEndFrac - barStartFrac).toFixed(4)}*min(1,t/${safeDurExpr})))`;
        const barY = isVerticalOut ? Math.round(targetH * 0.074) : targetH - 3;
        const barH = targetH >= 1080 ? 3 : 2;
        extraChain.push(
          `drawbox=x=0:y=${barY}:w=iw:h=${barH}:color=white@0.18:t=fill`,
          `drawbox=x=0:y=${barY}:w='${barWExpr}':h=${barH}:color=#FFD600@0.90:t=fill`
        );
      }

      if (!attempt.skipDrawtextOverlays) {
        if (hudAss) {
          extraChain.push(`ass='${escapeFfmpegFilterPath(hudAssPath)}'`);
        }

        const topHeaderBottomY =
          bannerStyle === 'white_pov_header'
            ? (targetH >= 1080 ? 156 : 112)
            : Math.round(targetH * (isVerticalOut ? 0.145 : 0.11));

        // Hook Card on opening scene (skipped when Purple Cow ASS HUD already renders the white rounded-pill hook card)
        if (isOpeningSceneOfPart && !opts.skipHookCard && finalTargetDur >= 1.8 && !hudAss) {
          const partMetaRow = (opts.project.partMeta || []).find(
            (m) => m.partNumber - 1 === opts.scene.partIndex
          );
          const rawHookTitle =
            opts.hookTitleOverride ||
            partMetaRow?.hookTitle ||
            (opts.scene.partIndex === 0 && bannerStyle !== 'white_pov_header' ? opts.project.povHeaderText : '') ||
            '';
          const cleanHook = sanitizeClipText(rawHookTitle.toUpperCase(), 54);
          if (cleanHook) {
            const words = cleanHook.split(/\s+/).filter(Boolean);
            const line1Words: string[] = [];
            const line2Words: string[] = [];
            for (const w of words) {
              const cur1 = line1Words.join(' ');
              if (line2Words.length === 0 && (!cur1 || cur1.length + 1 + w.length <= 24)) {
                line1Words.push(w);
              } else if (line2Words.join(' ').length + 1 + w.length <= 26) {
                line2Words.push(w);
              }
            }
            const hookLines = [line1Words.join(' '), line2Words.join(' ')].filter(Boolean);
            const hookDurStr = Math.min(2.3, Math.max(1.4, finalTargetDur - 0.15)).toFixed(2);
            const hookFontPx = targetH >= 1080 ? 31 : 21;
            const hookBaseY = Math.max(Math.round(targetH * 0.21), topHeaderBottomY + 24);
            hookLines.forEach((hLine, lIdx) => {
              extraChain.push(
                buildDrawtextFilter({
                  text: hLine,
                  x: '(w-text_w)/2',
                  y: hookBaseY + lIdx * Math.round(hookFontPx * 1.48),
                  fontsize: hookFontPx,
                  fontcolor: 'white@0.98',
                  bold: true,
                  box: true,
                  boxcolor: 'black@0.82',
                  boxborderw: targetH >= 1080 ? 12 : 8,
                  shadowcolor: 'black@0.9',
                  shadowx: 1,
                  shadowy: 1,
                  enableExpr: `lte(t,${hookDurStr})`,
                })
              );
            });
          }
        }

        if (bannerStyle === 'center_bio_cta') {
          const brandCta =
            sanitizeClipText(opts.project.watermarkText || (isEnglishProject ? 'Link in BIO' : 'Enlace en la BIO'), 26) ||
            (isEnglishProject ? 'Link in BIO' : 'Enlace en la BIO');
          const subLabelY = isVerticalOut ? 'h*0.56' : 'h*0.64';
          const brandY = isVerticalOut ? 'h*0.59' : 'h*0.70';
          extraChain.push(
            buildDrawtextFilter({
              text: isEnglishProject ? 'FULL MOVIES:' : 'PELÍCULAS COMPLETAS:',
              x: '(w-text_w)/2',
              y: subLabelY,
              fontsize: targetH >= 1080 ? 19 : 14,
              fontcolor: 'white@0.84',
              bold: true,
              shadowcolor: 'black@0.9',
              shadowx: 2,
              shadowy: 2,
            }),
            buildDrawtextFilter({
              text: brandCta,
              x: '(w-text_w)/2',
              y: brandY,
              fontsize: targetH >= 1080 ? 24 : 17,
              fontcolor: 'white@0.96',
              bold: true,
              shadowcolor: 'black@0.92',
              shadowx: 2,
              shadowy: 2,
            })
          );
        } else if (bannerStyle === 'white_pov_header') {
          const customPovText =
            sanitizeClipText(
              (
                opts.project.povHeaderText ||
                (isEnglishProject
                  ? `POV: NOBODY EXPECTED THIS SCENE IN ${opts.project.title}`
                  : `POV: NADIE ESPERABA ESTA ESCENA DE ${opts.project.title}`)
              ).toUpperCase(),
              34
            ) || `POV: ${cleanMovieTitle}`;
          const topBarY = isVerticalOut ? Math.round(targetH * 0.088) : 0;
          const topBarH = targetH >= 1080 ? 128 : 92;
          extraChain.push(
            `drawbox=x=0:y=${topBarY}:w=iw:h=${topBarH}:color=white@0.97:t=fill`,
            buildDrawtextFilter({
              text: customPovText,
              x: '(w-text_w)/2',
              y: topBarY + (targetH >= 1080 ? 22 : 14),
              fontsize: targetH >= 1080 ? 25 : 17,
              fontcolor: 'black@1.0',
              bold: true,
            }),
            buildDrawtextFilter({
              text: isEnglishProject
                ? `${cleanMovieTitle} · PART ${partNum} / ${totalParts}`
                : `${cleanMovieTitle} · PARTE ${partNum} / ${totalParts}`,
              x: '(w-text_w)/2',
              y: topBarY + (targetH >= 1080 ? 72 : 50),
              fontsize: targetH >= 1080 ? 21 : 15,
              fontcolor: '#111827@0.92',
              bold: true,
            })
          );
        } else if (!hudAss) {
          // Sleek cinema-grade minimal header placed safely below top TikTok/Reels HUD (10% H on 9:16)
          const pillParts: string[] = [];
          if (showMovieTitle) pillParts.push(cleanMovieTitle);
          if (showPartNumber) {
            pillParts.push(
              isEnglishProject ? `PART ${partNum} / ${totalParts}` : `PARTE ${partNum} / ${totalParts}`
            );
          }
          if (pillParts.length > 0) {
            extraChain.push(
              buildDrawtextFilter({
                text: pillParts.join(' · '),
                x: '(w-text_w)/2',
                y: Math.round(targetH * (isVerticalOut ? 0.10 : 0.06)),
                fontsize: targetH >= 1080 ? 25 : 18,
                fontcolor: 'white@0.96',
                bold: true,
                box: true,
                boxcolor: 'black@0.68',
                boxborderw: targetH >= 1080 ? 12 : 8,
                shadowcolor: 'black@0.85',
                shadowx: 1,
                shadowy: 1,
              })
            );
          }
        }

        // Watermark positioned inside TikTok/Reels safe zone (above bottom 22% UI chrome)
        if (opts.project.watermarkEnabled && opts.project.watermarkText.trim()) {
          const watermarkY = isVerticalOut ? Math.round(targetH * 0.77) : 24;
          extraChain.push(
            buildDrawtextFilter({
              text: sanitizeClipText(opts.project.watermarkText, 24) || 'RIFFAN TV',
              x: '(w-text_w)/2',
              y: watermarkY,
              fontsize: targetH >= 1080 ? 21 : 15,
              fontcolor: 'white@0.78',
              bold: true,
              shadowcolor: 'black@0.85',
              shadowx: 2,
              shadowy: 2,
            })
          );
        }

        // Cliffhanger overlay positioned safely above bottom 26% UI chrome and never colliding with watermark
        const currentPartMeta = (opts.project.partMeta || []).find(
          (m) => m.partNumber - 1 === opts.scene.partIndex
        );
        if (
          !hudAss &&
          isClosingSceneOfPart &&
          (currentPartMeta?.cliffhangerMode === 'overlay' ||
            currentPartMeta?.cliffhangerMode === 'on_screen') &&
          currentPartMeta.cliffhangerText &&
          finalTargetDur >= 3.2
        ) {
          const outroStart = Math.max(0.6, finalTargetDur - 2.8).toFixed(1);
          const cliffText = sanitizeClipText(currentPartMeta.cliffhangerText, 56);
          if (cliffText) {
            extraChain.push(
              buildDrawtextFilter({
                text: cliffText,
                x: '(w-text_w)/2',
                y: isVerticalOut ? Math.round(targetH * 0.71) : 'h-110',
                fontsize: targetH >= 1080 ? 24 : 18,
                fontcolor: '#FFEA00@0.98',
                bold: true,
                box: true,
                boxcolor: 'black@0.82',
                boxborderw: 10,
                enableExpr: `gte(t,${outroStart})`,
              })
            );
          }
        }
      }
    }

    const effectiveEndingMode: CineStudioEndingMode =
      opts.project.endingMode || (configuredExportProfile === 'classic' ? 'fade_black' : 'cliffhanger_cut');
    if (layerAss) extraChain.push(`ass='${escapeFfmpegFilterPath(layerAssPath)}'`);
    // ZERO black fade-in on frame 0 in viral modes (instant hook impact!)
    if (
      attempt.mode === 'full' &&
      configuredExportProfile === 'classic' &&
      (opts.scene.transition === 'fade_black' || isOpeningSceneOfPart)
    ) {
      extraChain.push('fade=t=in:st=0:d=0.35');
    }
    if (
      attempt.mode === 'full' &&
      effectiveEndingMode === 'fade_black' &&
      isClosingSceneOfPart &&
      finalTargetDur > 1.8
    ) {
      extraChain.push(`fade=t=out:st=${Math.max(0.2, finalTargetDur - 0.45).toFixed(2)}:d=0.45`);
    }
    let vfGraph = `${vFilters.join(';')};[vbase]${extraChain.join(',')}[vout]`;

    const args: string[] = [
      '-y',
      '-threads',
      String(effectiveThreads),
      '-fflags',
      '+discardcorrupt+genpts',
      ...(attempt.isLocalInput
        ? []
        : [
            ...opts.headersArgs,
            '-rw_timeout',
            '15000000',
            '-reconnect',
            '1',
            '-reconnect_streamed',
            '1',
            '-reconnect_delay_max',
            '3',
          ]),
      ...(preInputSeekSec > 0.1 ? ['-ss', String(preInputSeekSec.toFixed(2))] : []),
      '-i',
      attempt.inputPath,
    ];
    const activeNarPath = attempt.includeNarAudio ? narAudioPath : null;
    if (activeNarPath) {
      args.push('-i', activeNarPath);
    }

    const isPureOriginalMode =
      !activeNarPath || effectiveAudioMode === 'original_only' || !opts.project.narrationEnabled;
    const isInterleavedScene = Boolean(activeNarPath && effectiveAudioMode === 'interleaved_hybrid');
    const configuredNarBedVol = Math.max(
      0,
      Math.min(0.08, opts.project.audioMixConfig?.originalDuringNarration ?? 0.04)
    );
    const rawUserVol =
      typeof opts.scene.originalVolume === 'number' && Number.isFinite(opts.scene.originalVolume)
        ? opts.scene.originalVolume
        : isPureOriginalMode
          ? 1.0
          : opts.scene.keepOriginalDialogue
            ? 0.94
            : configuredNarBedVol;
    const origVol = isPureOriginalMode
      ? Math.max(0.85, Math.min(1.25, rawUserVol >= 0.8 ? rawUserVol : 1.0))
      : opts.scene.keepOriginalDialogue
        ? Math.max(0.75, Math.min(1.2, rawUserVol))
        : configuredNarBedVol;

    const audioInputTag =
      !preparedLocal &&
      !attempt.isPreFramedMultiVisual &&
      attempt.mode === 'full' &&
      typeof opts.project.selectedAudioStreamIndex === 'number' &&
      opts.project.selectedAudioStreamIndex >= 0
        ? `0:${opts.project.selectedAudioStreamIndex}`
        : '0:a';

    const atempoChain =
      Math.abs(speed - 1) > 0.02 ? `,atempo=${Math.max(0.5, Math.min(2.0, speed)).toFixed(2)}` : '';
    const narDelayMs = Math.round(narDelaySec * 1000);
    const narDelayFilter = narDelayMs > 40 ? `,adelay=${narDelayMs}|${narDelayMs}` : '';
    const narAtempoChain =
      Math.abs(narAtempoRatio - 1) > 0.005
        ? `,atempo=${Math.max(0.8, Math.min(1.3, narAtempoRatio)).toFixed(3)}`
        : '';
    const narVolGain = Math.max(
      0.5,
      Math.min(1.85, 1.22 * (opts.project.audioMixConfig?.narratorVolume ?? 1.0))
    );
    const duckAttackMs = Math.max(
      5,
      Math.min(200, Math.round(opts.project.audioMixConfig?.duckingAttackMs ?? 25))
    );
    const duckReleaseMs = Math.max(
      50,
      Math.min(1000, Math.round(opts.project.audioMixConfig?.duckingReleaseMs ?? 280))
    );
    // Avoid duplicate silenceremove here (leading silence is already trimmed once in TTS synthesis) so karaoke timestamps stay synced and initial consonants are preserved
    const narPresenceChain = `${narAtempoChain ? `${narAtempoChain.replace(/^,/, '')},` : ''}highpass=f=85,equalizer=f=180:t=q:w=1.2:g=1.4,equalizer=f=3200:t=q:w=1.2:g=2.6,equalizer=f=6500:t=q:w=1.8:g=-2.0,aresample=48000,aformat=channel_layouts=stereo,volume=${narVolGain.toFixed(2)}${narDelayFilter}`;

    const useSrcAudio = attempt.includeSrcAudio;
    const effectiveEndingForAudio: CineStudioEndingMode =
      opts.project.endingMode || (configuredExportProfile === 'classic' ? 'fade_black' : 'cliffhanger_cut');
    const audioFilterGraph = buildSceneAudioFilterGraph({
      useSrcAudio,
      hasNarAudio: Boolean(activeNarPath),
      duckingEnabled: opts.project.duckingEnabled,
      isInterleavedScene,
      isPureOriginalMode,
      aPrep,
      atempoChain,
      origVol,
      narPresenceChain,
      duckAttackMs,
      duckReleaseMs,
      finalTargetDur,
      narDelaySec,
      nextSegmentIsNarrator: opts.nextSegmentIsNarrator,
      audioInputTag,
      skipEndFade: isClosingSceneOfPart && effectiveEndingForAudio === 'cliffhanger_cut',
    });
    vfGraph += `;${audioFilterGraph}`;

    const qProf = CINESTUDIO_V3_EXPORT_PROFILES[opts.project.exportQualityProfile || 'balanced'];
    const is1080 = opts.project.resolution === '1080p';
    const effectiveCrf = String(is1080 ? qProf.crf1080 : qProf.crf720);
    let maxRateKbps = is1080 ? qProf.maxRateKbps1080 : qProf.maxRateKbps720;
    if (typeof opts.project.maxPartSizeMb === 'number' && opts.project.maxPartSizeMb > 0) {
      const partTotalSec = Math.max(
        finalTargetDur,
        opts.project.scenes
          .filter((s) => s.partIndex === opts.scene.partIndex)
          .reduce((acc, s) => acc + Math.max(2, s.sourceDurationSec - s.trimInSec - s.trimOutSec), 0)
      );
      const budgetVideoKbps = Math.max(
        320,
        Math.floor((opts.project.maxPartSizeMb * 8192 * 0.88) / partTotalSec) - qProf.audioBitrateKbps
      );
      maxRateKbps = Math.min(maxRateKbps, budgetVideoKbps);
    }
    const maxRate = `${maxRateKbps}k`;
    const bufSize = `${maxRateKbps * 2}k`;
    const audioBitrateStr = `${qProf.audioBitrateKbps}k`;

    args.push(
      '-t',
      finalTargetDur.toFixed(3),
      '-filter_complex',
      vfGraph,
      '-map',
      '[vout]',
      '-map',
      '[aout]',
      '-c:v',
      'libx264',
      '-profile:v',
      'high',
      '-level',
      '4.1',
      '-bf',
      '0',
      '-preset',
      attempt.presetOverride || preset,
      '-crf',
      effectiveCrf,
      '-maxrate',
      maxRate,
      '-bufsize',
      bufSize,
      '-pix_fmt',
      'yuv420p',
      '-vsync',
      'cfr',
      '-r',
      String(targetFps),
      '-g',
      String(targetFps * 2),
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-video_track_timescale',
      '12288',
      '-c:a',
      'aac',
      '-b:a',
      audioBitrateStr,
      '-ar',
      '48000',
      '-ac',
      '2',
      '-max_muxing_queue_size',
      '1024',
      '-movflags',
      '+faststart',
      opts.outputPath
    );
    return args;
  };

  let lastErrorReason = '';
  let lastIntegrity: Awaited<ReturnType<typeof verifyRenderedMp4Integrity>> | null = null;
  const sceneDeadline = Date.now() + Math.max(115_000, Math.round(finalTargetDur * 11_000));
  const isRemoteSourceDeadError = (msg: string): boolean =>
    /403|404|410|424|429|4xx|failed dependency|50[0-4]|timeout|timed out|connection refused|connection reset|broken pipe|end of file|server returned|tls|invalid data found when processing input/i.test(
      msg
    );
  const isFfmpegTimeoutError = (msg: string): boolean => /timeout|timed out/i.test(msg);

  const tryAttempt = async (label: string, attempt: RenderAttemptConfig): Promise<boolean> => {
    if (opts.signal?.aborted) return false;
    const remainingBudgetMs = sceneDeadline - Date.now();
    if (remainingBudgetMs < 5_000) {
      if (!lastErrorReason) lastErrorReason = 'Tiempo máximo agotado en esta escena';
      return false;
    }
    const perAttemptCapMs = attempt.isLocalInput
      ? attempt.mode === 'full'
        ? Math.max(58_000, Math.round(finalTargetDur * 6_500))
        : Math.max(38_000, Math.round(finalTargetDur * 4_500))
      : Math.max(45_000, Math.round(finalTargetDur * 5_500));
    const effectiveTimeoutMs = Math.max(8_000, Math.min(perAttemptCapMs, remainingBudgetMs));
    if (label !== 'primary_full') {
      opts.onStage?.(
        attempt.isLocalInput
          ? 'reintentando en modo seguro local'
          : 'probando enlace directo del servidor'
      );
    }
    await fs.promises.rm(opts.outputPath, { force: true }).catch(() => {});
    try {
      await runFfmpegClipRenderWithTextFallback(buildRenderArgs(attempt), effectiveTimeoutMs, {
        signal: opts.signal,
      });
    } catch (err) {
      lastErrorReason = (err as Error)?.message || `ffmpeg_${label}_failed`;
      logger.warn(
        {
          sceneId: opts.scene.id,
          stage: label,
          inputIsLocal: attempt.isLocalInput,
          seekSec: attempt.seekSec,
          err: lastErrorReason.slice(-260),
        },
        'cinestudio_scene_attempt_ffmpeg_error'
      );
      return false;
    }

    const minRequiredDur =
      attempt.includeNarAudio && narAudioPath && adaptedNarDurSec > 0
        ? Math.max(1.5, Math.min(finalTargetDur - 0.35, adaptedNarDurSec + narDelaySec - 0.15))
        : 1.5;
    const integrity = await verifyRenderedMp4Integrity(opts.outputPath, minRequiredDur);
    lastIntegrity = integrity;
    if (integrity.ok) {
      return true;
    }
    lastErrorReason = integrity.reason || 'invalid_streams';
    logger.warn(
      {
        sceneId: opts.scene.id,
        stage: label,
        reason: integrity.reason,
        sizeBytes: integrity.sizeBytes,
        durationSec: integrity.durationSec,
        spec: integrity.spec,
      },
      'cinestudio_scene_attempt_integrity_rejected'
    );
    return false;
  };

  let succeededStageLabel = '';
  let succeededDegraded = false;
  const tryAttemptTracked = async (label: string, attempt: RenderAttemptConfig): Promise<boolean> => {
    const res = await tryAttempt(label, attempt);
    if (res) {
      succeededStageLabel = label;
      succeededDegraded = attempt.mode === 'safe' || Boolean(attempt.skipDrawtextOverlays);
    }
    return res;
  };

  try {
    // Stage 1: Primary full render (on sanitized local HLS slice, trim in filtergraph from t=0 so IDR keyframes are never skipped)
    let ok = await tryAttemptTracked('primary_full', {
      mode: 'full',
      inputPath: inputForFilter,
      isLocalInput: inputIsLocal,
      seekSec: preparedLocal ? 0 : effectiveStart,
      filterTrimStartSec: preparedLocal ? localSeekOffsetSec : 0,
      includeSrcAudio: srcHasAudio,
      includeNarAudio: Boolean(narAudioPath),
      isPreFramedMultiVisual: Boolean(multiVisualMergedPath),
    });

    // Stage 1a: If primary timed out on CPU (e.g. heavy zoompan + superfast), retry fast keeping ALL ASS subtitles & overlays
    if (!ok && inputIsLocal && isFfmpegTimeoutError(lastErrorReason) && !opts.signal?.aborted && Date.now() < sceneDeadline - 12_000) {
      ok = await tryAttemptTracked('full_fast_retry', {
        mode: 'full',
        disableCameraMotion: true,
        presetOverride: 'ultrafast',
        inputPath: inputForFilter,
        isLocalInput: inputIsLocal,
        seekSec: preparedLocal ? 0 : effectiveStart,
        filterTrimStartSec: preparedLocal ? localSeekOffsetSec : 0,
        includeSrcAudio: srcHasAudio,
        includeNarAudio: Boolean(narAudioPath),
        isPreFramedMultiVisual: Boolean(multiVisualMergedPath),
      });
    }

    // Stage 1b: If full mode failed (e.g. drawtext quoting/font error), retry keeping ASS subtitles + color grade while omitting drawtext overlays
    if (!ok && inputIsLocal && !opts.signal?.aborted && Date.now() < sceneDeadline - 12_000) {
      ok = await tryAttemptTracked('full_no_drawtext', {
        mode: 'full',
        skipDrawtextOverlays: true,
        disableCameraMotion: isFfmpegTimeoutError(lastErrorReason),
        presetOverride: 'ultrafast',
        inputPath: inputForFilter,
        isLocalInput: inputIsLocal,
        seekSec: preparedLocal ? 0 : effectiveStart,
        filterTrimStartSec: preparedLocal ? localSeekOffsetSec : 0,
        includeSrcAudio: srcHasAudio,
        includeNarAudio: Boolean(narAudioPath),
        isPreFramedMultiVisual: Boolean(multiVisualMergedPath),
      });
    }

    // Fast exit: if direct remote primary attempt already failed with an HTTP/timeout error,
    // immediately hand back control so executeRenderPipeline refreshes the signed stream or switches mirrors.
    let remoteStreamAppearsDead = !ok && !inputIsLocal && isRemoteSourceDeadError(lastErrorReason);

    // Stage 2: If local sanitized HLS slice or pre-framed multi-visual file failed in full mode, retry safe mode WITH source audio first
    const localFallbackPath = multiVisualMergedPath || rawInputPath;
    if (!ok && preparedLocal && fs.existsSync(localFallbackPath) && !opts.signal?.aborted) {
      ok = await tryAttemptTracked('safe_local', {
        mode: 'safe',
        presetOverride: 'ultrafast',
        inputPath: localFallbackPath,
        isLocalInput: true,
        seekSec: 0,
        filterTrimStartSec: localSeekOffsetSec,
        includeSrcAudio: srcHasAudio,
        includeNarAudio: Boolean(narAudioPath),
        isPreFramedMultiVisual: Boolean(multiVisualMergedPath),
      });
      if (!ok && srcHasAudio && !opts.signal?.aborted) {
        ok = await tryAttemptTracked('safe_local_no_src_audio', {
          mode: 'safe',
          presetOverride: 'ultrafast',
          inputPath: localFallbackPath,
          isLocalInput: true,
          seekSec: 0,
          filterTrimStartSec: localSeekOffsetSec,
          includeSrcAudio: false,
          includeNarAudio: Boolean(narAudioPath),
          isPreFramedMultiVisual: Boolean(multiVisualMergedPath),
        });
      }
    }

    // Stage 3: If local HLS slice still failed, discard slice and try remote sourceUrl directly (preserving source audio)
    if (!ok && preparedLocal && !isLocal && !opts.signal?.aborted && Date.now() < sceneDeadline - 6_000) {
      ok = await tryAttemptTracked('remote_full', {
        mode: 'full',
        disableCameraMotion: true,
        presetOverride: 'ultrafast',
        inputPath: opts.sourceUrl,
        isLocalInput: false,
        seekSec: effectiveStart,
        includeSrcAudio: srcHasAudio,
        includeNarAudio: Boolean(narAudioPath),
      });
      if (!ok && isRemoteSourceDeadError(lastErrorReason)) {
        remoteStreamAppearsDead = true;
      }
    }

    // Stage 4: Safe graph on direct/remote source (skip hammering the same dead remote URL if HTTP/timeout already failed)
    if (!ok && !remoteStreamAppearsDead && !opts.signal?.aborted && Date.now() < sceneDeadline - 6_000) {
      const safeInput =
        isLocal
          ? preparedLocal && fs.existsSync(localFallbackPath)
            ? localFallbackPath
            : opts.sourceUrl
          : opts.sourceUrl;
      const safeIsLocal = isLocal;
      if (!isLocal || !preparedLocal) {
        ok = await tryAttemptTracked('safe_direct', {
          mode: 'safe',
          presetOverride: 'ultrafast',
          inputPath: safeInput,
          isLocalInput: safeIsLocal,
          seekSec: effectiveStart,
          includeSrcAudio: srcHasAudio,
          includeNarAudio: Boolean(narAudioPath),
        });
        if (!ok && !safeIsLocal && isRemoteSourceDeadError(lastErrorReason)) {
          remoteStreamAppearsDead = true;
        }
        if (!ok && !remoteStreamAppearsDead && srcHasAudio && !opts.signal?.aborted) {
          ok = await tryAttemptTracked('safe_direct_no_src_audio', {
            mode: 'safe',
            inputPath: safeInput,
            isLocalInput: safeIsLocal,
            seekSec: effectiveStart,
            includeSrcAudio: false,
            includeNarAudio: Boolean(narAudioPath),
          });
        }
      }

      // Stage 5: Probe real stream duration & clamp seek (never silently seek to t=0 without narration)
      if (!ok && !remoteStreamAppearsDead && !opts.signal?.aborted && Date.now() < sceneDeadline - 6_000) {
        if (!remoteProbedDurSec) {
          const probed = await inspectMediaSourceWithFfprobe(
            safeInput,
            safeIsLocal ? [] : opts.headersArgs,
            safeIsLocal
          ).catch(() => null);
          if (probed && probed.durationSec > 0) {
            remoteProbedDurSec = probed.durationSec;
          }
        }
        const clampedSeek =
          remoteProbedDurSec && remoteProbedDurSec > 4
            ? Math.max(
                0,
                Math.min(
                  effectiveStart,
                  remoteProbedDurSec - Math.min(remoteProbedDurSec * 0.8, Math.max(finalTargetDur, 5))
                )
              )
            : Math.max(0, effectiveStart - 6);

        if (Math.abs(clampedSeek - effectiveStart) > 0.5 || !safeIsLocal) {
          ok = await tryAttemptTracked('safe_clamped_seek', {
            mode: 'safe',
            inputPath: safeInput,
            isLocalInput: safeIsLocal,
            seekSec: clampedSeek,
            includeSrcAudio: srcHasAudio,
            includeNarAudio: Boolean(narAudioPath),
          });
          if (!ok && !safeIsLocal && isRemoteSourceDeadError(lastErrorReason)) {
            remoteStreamAppearsDead = true;
          }
          if (!ok && !remoteStreamAppearsDead && srcHasAudio && !opts.signal?.aborted) {
            ok = await tryAttemptTracked('safe_clamped_seek_no_src_audio', {
              mode: 'safe',
              inputPath: safeInput,
              isLocalInput: safeIsLocal,
              seekSec: clampedSeek,
              includeSrcAudio: false,
              includeNarAudio: Boolean(narAudioPath),
            });
          }
        }
      }
    }

    if (ok && lastIntegrity && (lastIntegrity as { ok: boolean }).ok) {
      const valid = lastIntegrity as Awaited<ReturnType<typeof verifyRenderedMp4Integrity>>;
      if (succeededDegraded) {
        logger.warn(
          { sceneId: opts.scene.id, fallbackStage: succeededStageLabel },
          'cinestudio_scene_rendered_with_degraded_fallback'
        );
      }
      return {
        ok: true,
        spec: valid.spec,
        durationSec: valid.durationSec,
        cropApplied: Boolean(detectedBlackBarCrop),
        degradedFallback: succeededDegraded,
        fallbackStage: succeededDegraded ? succeededStageLabel : undefined,
        captionSource: resolvedCaptionSource,
      };
    }
  } finally {
    await fs.promises.rm(rawInputPath, { force: true }).catch(() => {});
    await fs.promises.rm(assPath, { force: true }).catch(() => {});
    await fs.promises.rm(layerAssPath, { force: true }).catch(() => {});
    await fs.promises.rm(hudAssPath, { force: true }).catch(() => {});
    if (multiVisualMergedPath) {
      await fs.promises.rm(multiVisualMergedPath, { force: true }).catch(() => {});
    }
  }

  const finalIntegrity = await verifyRenderedMp4Integrity(opts.outputPath, 1.5);
  return {
    ok: finalIntegrity.ok,
    spec: finalIntegrity.spec,
    durationSec: finalIntegrity.durationSec,
    cropApplied: Boolean(detectedBlackBarCrop),
    degradedFallback: succeededDegraded,
    fallbackStage: succeededDegraded ? succeededStageLabel : undefined,
    captionSource: resolvedCaptionSource,
    errorReason: finalIntegrity.ok ? undefined : lastErrorReason || finalIntegrity.reason,
  };
}

async function probeRawFfprobeStreams(filePath: string): Promise<{
  probed: boolean;
  video?: { codec: string; width: number; height: number };
  audio?: { codec: string };
  durationSec?: number;
}> {
  const probeWithFfmpeg = async () => {
    const info = await probeMediaViaFfmpeg(filePath, { timeoutMs: 10_000 });
    if (!info.probed) return { probed: false };
    const a0 = info.audioStreams[0];
    return {
      probed: true,
      video:
        info.video && info.video.codec && info.video.width > 0 && info.video.height > 0
          ? {
              codec: info.video.codec,
              width: info.video.width,
              height: info.video.height,
            }
          : undefined,
      audio: a0?.codec ? { codec: a0.codec } : undefined,
      durationSec: info.durationSec > 0 ? info.durationSec : undefined,
    };
  };

  if (!HAS_FFPROBE_BIN) {
    return probeWithFfmpeg();
  }

  return new Promise((resolve) => {
    execFile(
      FFPROBE_BIN,
      [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type,codec_name,width,height:format=duration',
        '-of',
        'json',
        filePath,
      ],
      { timeout: 10_000, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          probeWithFfmpeg().then(resolve).catch(() => resolve({ probed: false }));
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
            format?: {
              duration?: string | number;
            };
          };
          const v = parsed.streams?.find((s) => s.codec_type === 'video');
          const a = parsed.streams?.find((s) => s.codec_type === 'audio');
          const parsedDur = Number(parsed.format?.duration);
          resolve({
            probed: true,
            video:
              v && v.codec_name && Number(v.width) > 0 && Number(v.height) > 0
                ? {
                    codec: String(v.codec_name).toLowerCase(),
                    width: Number(v.width),
                    height: Number(v.height),
                  }
                : undefined,
            audio: a && a.codec_name ? { codec: String(a.codec_name).toLowerCase() } : undefined,
            durationSec: Number.isFinite(parsedDur) && parsedDur > 0 ? parsedDur : undefined,
          });
        } catch {
          resolve({ probed: false });
        }
      }
    );
  });
}

export async function verifyRenderedMp4Integrity(
  filePath: string,
  expectedMinDurSec = 1.5
): Promise<{
  ok: boolean;
  spec: ClipVideoSpec | null;
  durationSec: number;
  hasFastStart: boolean;
  sizeBytes: number;
  reason?: string;
}> {
  if (!fs.existsSync(filePath)) {
    return { ok: false, spec: null, durationSec: 0, hasFastStart: false, sizeBytes: 0, reason: 'missing_file' };
  }
  const stat = await fs.promises.stat(filePath);
  if (stat.size < 4096) {
    return {
      ok: false,
      spec: null,
      durationSec: 0,
      hasFastStart: false,
      sizeBytes: stat.size,
      reason: 'file_too_small',
    };
  }
  const rawProbe = await probeRawFfprobeStreams(filePath);
  const dur =
    rawProbe.durationSec && rawProbe.durationSec > 0
      ? rawProbe.durationSec
      : await probeClipDurationSec(filePath);
  const spec: ClipVideoSpec | null = rawProbe.video
    ? {
        codec: rawProbe.video.codec,
        width: rawProbe.video.width,
        height: rawProbe.video.height,
        audioCodec: rawProbe.audio?.codec || '',
        hasAudio: Boolean(rawProbe.audio),
      }
    : null;
  if (!rawProbe.probed) {
    return {
      ok: false,
      spec: null,
      durationSec: dur || 0,
      hasFastStart: false,
      sizeBytes: stat.size,
      reason: 'ffprobe_failed',
    };
  }
  if (!rawProbe.video) {
    return {
      ok: false,
      spec: null,
      durationSec: dur || 0,
      hasFastStart: false,
      sizeBytes: stat.size,
      reason: 'missing_video_stream',
    };
  }
  if (rawProbe.video.codec !== 'h264') {
    return {
      ok: false,
      spec,
      durationSec: dur || 0,
      hasFastStart: false,
      sizeBytes: stat.size,
      reason: 'unsupported_video_codec',
    };
  }
  if (!rawProbe.audio) {
    return {
      ok: false,
      spec,
      durationSec: dur || 0,
      hasFastStart: false,
      sizeBytes: stat.size,
      reason: 'missing_audio_stream',
    };
  }
  const durationSec = dur || 0;
  if (durationSec < expectedMinDurSec) {
    return {
      ok: false,
      spec,
      durationSec,
      hasFastStart: false,
      sizeBytes: stat.size,
      reason: 'duration_too_short',
    };
  }
  // Check moov atom before mdat in first 512KB to guarantee web/mobile instant start
  const fh = await fs.promises.open(filePath, 'r');
  let hasFastStart = false;
  try {
    const headBuf = Buffer.alloc(Math.min(stat.size, 512 * 1024));
    await fh.read(headBuf, 0, headBuf.length, 0);
    const moovIdx = headBuf.indexOf('moov');
    const mdatIdx = headBuf.indexOf('mdat');
    hasFastStart = moovIdx >= 0 && (mdatIdx < 0 || moovIdx < mdatIdx);
  } finally {
    await fh.close();
  }
  return {
    ok: true,
    spec,
    durationSec: Number(durationSec.toFixed(2)),
    hasFastStart,
    sizeBytes: stat.size,
  };
}

export async function renderIntroCardMp4(opts: {
  title: string;
  year?: string;
  targetDurationMin: number;
  aspectRatio: CineStudioAspectRatio;
  resolution: CineStudioResolution;
  outputPath: string;
  signal?: AbortSignal;
}): Promise<boolean> {
  const { width: baseW, height: baseH } = resolveHighlightsDimensions(
    opts.aspectRatio === '1:1' ? '16:9' : opts.aspectRatio,
    opts.resolution
  );
  const w = opts.aspectRatio === '1:1' ? baseH : baseW;
  const h = baseH;
  const titleText = sanitizeClipText(opts.title, 38) || 'CineStudio Pro';
  const subText = sanitizeClipText(
    `${opts.year ? `${opts.year} · ` : ''}Resumen Cinematográfico (${opts.targetDurationMin} min)`,
    48
  );
  const drawTitle = buildDrawtextFilter({
    text: titleText,
    x: '(w-text_w)/2',
    y: '(h/2)-36',
    fontsize: Math.round(h * 0.056),
    fontcolor: 'white@0.98',
    bold: true,
    shadowcolor: 'black@0.9',
    shadowx: 2,
    shadowy: 2,
  });
  const drawSub = buildDrawtextFilter({
    text: subText,
    x: '(w-text_w)/2',
    y: '(h/2)+28',
    fontsize: Math.round(h * 0.028),
    fontcolor: '#A78BFA@0.95',
    bold: false,
  });

  const vf = `[0:v]fade=t=in:st=0:d=0.4,fade=t=out:st=1.9:d=0.4,${drawTitle},${drawSub}[vout]`;
  const maxRate = opts.resolution === '1080p' ? '2600k' : '1800k';
  const bufSize = opts.resolution === '1080p' ? '5200k' : '3600k';
  const args = [
    '-y',
    '-threads',
    '1',
    '-f',
    'lavfi',
    '-i',
    `color=c=#06070B:s=${w}x${h}:r=24:d=2.4`,
    '-f',
    'lavfi',
    '-i',
    'anullsrc=r=48000:cl=stereo',
    '-t',
    '2.4',
    '-filter_complex',
    vf,
    '-map',
    '[vout]',
    '-map',
    '1:a',
    '-c:v',
    'libx264',
    '-profile:v',
    'high',
    '-level',
    '4.1',
    '-bf',
    '0',
    '-preset',
    'ultrafast',
    '-crf',
    '24',
    '-maxrate',
    maxRate,
    '-bufsize',
    bufSize,
    '-pix_fmt',
    'yuv420p',
    '-r',
    '24',
    '-g',
    '48',
    '-video_track_timescale',
    '12288',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-shortest',
    '-movflags',
    '+faststart',
    opts.outputPath,
  ];
  try {
    await runFfmpegClipRenderWithTextFallback(args, 20_000, { signal: opts.signal });
    return fs.existsSync(opts.outputPath) && fs.statSync(opts.outputPath).size > 4096;
  } catch {
    return false;
  }
}

export interface CineStudioConcatSfxEvent {
  kind: 'hook_boom' | 'whoosh' | 'riser' | 'hook_sound';
  hookSoundId?: CineStudioHookSoundId;
  atSec: number;
  volume?: number;
}

export async function concatNormalizedClipsWithMusicAndChapters(opts: {
  clipPaths: string[];
  outputPath: string;
  workDir: string;
  musicBedPath?: string | null;
  musicVolume?: number;
  chapters?: Array<{ title: string; startSec: number; endSec: number }>;
  normalizeLoudness?: { targetLufs: number; truePeakDb: number } | false;
  audioBitrateKbps?: number;
  endingMode?: CineStudioEndingMode;
  sfxEvents?: CineStudioConcatSfxEvent[];
  sfxVolume?: number;
  clipRangesSec?: Array<{ startSec: number; endSec: number; isClipDialogue: boolean }>;
  signal?: AbortSignal;
}): Promise<{ degradedFallback: boolean; fallbackReason?: string }> {
  const validClips = opts.clipPaths.filter((p) => fs.existsSync(p));
  if (validClips.length === 0) throw new Error('No hay escenas válidas para unir');

  const runTag = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const hasMusic = Boolean(opts.musicBedPath && fs.existsSync(opts.musicBedPath));
  const hasChapters = Boolean(opts.chapters && opts.chapters.length > 0);
  const hasLoudnorm = opts.normalizeLoudness !== false;
  const targetLufs =
    typeof opts.normalizeLoudness === 'object' && Number.isFinite(opts.normalizeLoudness.targetLufs)
      ? Math.max(-24, Math.min(-9, opts.normalizeLoudness.targetLufs))
      : -14;
  const truePeakDb =
    typeof opts.normalizeLoudness === 'object' && Number.isFinite(opts.normalizeLoudness.truePeakDb)
      ? Math.max(-3, Math.min(0, opts.normalizeLoudness.truePeakDb))
      : -1;
  const mv = Math.max(0.08, Math.min(0.65, opts.musicVolume ?? 0.22));
  const audioBitrateStr = `${Math.max(96, Math.min(256, opts.audioBitrateKbps || 128))}k`;
  const effectiveEndingMode: CineStudioEndingMode = opts.endingMode || 'cliffhanger_cut';

  const listFile = validClips.length > 1 ? path.join(opts.workDir, `concat_${runTag}.txt`) : null;
  const metaPath = hasChapters ? path.join(opts.workDir, `chapters_${runTag}.txt`) : null;
  const assembledPath = path.join(opts.workDir, `assembled_${runTag}.mp4`);
  const fallbackPath = path.join(opts.workDir, `fallback_${runTag}.mp4`);
  let finalTempFile: string | null = null;

  try {
    if (listFile) {
      const listBody = validClips.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
      await fs.promises.writeFile(listFile, listBody, 'utf8');
    }
    if (metaPath && opts.chapters) {
      const lines = [';FFMETADATA1'];
      for (const ch of opts.chapters) {
        lines.push(
          '[CHAPTER]',
          'TIMEBASE=1/1000',
          `START=${Math.max(0, Math.round(ch.startSec * 1000))}`,
          `END=${Math.max(100, Math.round(ch.endSec * 1000))}`,
          `title=${sanitizeClipText(ch.title, 48)}`
        );
      }
      await fs.promises.writeFile(metaPath, lines.join('\n') + '\n', 'utf8');
    }

    // Measure combined clip duration so ending fades & SFX offsets align accurately
    let totalPartDurSec = 0;
    for (const clipPath of validClips) {
      const dur = await probeClipDurationSec(clipPath).catch(() => null);
      if (dur && Number.isFinite(dur)) {
        totalPartDurSec += dur;
      }
    }

    // Resolve optional SFX files (intro hook sound + up to 4 deterministic transitions)
    const activeSfx: Array<{ path: string; delayMs: number; vol: number }> = [];
    if (Array.isArray(opts.sfxEvents) && opts.sfxEvents.length > 0 && !opts.signal?.aborted) {
      const needsLegacyAssets = opts.sfxEvents.some((ev) => ev.kind !== 'hook_sound');
      const sfxAssets = needsLegacyAssets
        ? await ensureCineStudioSfxAssets().catch(() => null)
        : null;
      const defaultSfxVol = Math.max(0.05, Math.min(0.85, opts.sfxVolume ?? 0.42));
      for (const ev of opts.sfxEvents.slice(0, 4)) {
        let p: string | null = null;
        if (ev.kind === 'hook_sound') {
          const resolvedId = normalizeHookSoundId(ev.hookSoundId, DEFAULT_HOOK_SOUND_ID);
          if (resolvedId !== 'none') {
            p = await ensureHookSoundWavFile(resolvedId).catch(() => null);
          }
        } else if (sfxAssets) {
          p =
            ev.kind === 'hook_boom'
              ? sfxAssets.hookBoomPath
              : ev.kind === 'riser'
                ? sfxAssets.riserPath
                : sfxAssets.whooshPath;
        }
        if (!p || !fs.existsSync(p)) continue;
        const clampedAt = Math.max(0, Math.min(Math.max(0.1, totalPartDurSec - 0.3), ev.atSec));
        activeSfx.push({
          path: p,
          delayMs: Math.round(clampedAt * 1000),
          vol: Math.max(0.05, Math.min(0.85, ev.volume ?? defaultSfxVol)),
        });
      }
    }

    const baseInputArgs = listFile
      ? ['-f', 'concat', '-safe', '0', '-i', listFile]
      : ['-i', validClips[0]];
    const musicInputIdx = hasMusic ? 1 : -1;
    const sfxStartIdx = hasMusic ? 2 : 1;
    const metaInputIdx = sfxStartIdx + activeSfx.length;
    const concatThreads = Math.max(1, Math.min(4, ENV.cineFfmpegThreads));
    const args: string[] = [
      '-y',
      ...(hasMusic || hasLoudnorm || activeSfx.length > 0 ? ['-threads', String(concatThreads)] : []),
      ...baseInputArgs,
      ...(hasMusic ? ['-i', opts.musicBedPath!] : []),
      ...activeSfx.flatMap((s) => ['-i', s.path]),
      ...(metaPath ? ['-i', metaPath] : []),
    ];

    // Keep music bed ~-23 LUFS under narration and ~-31 LUFS (-8 dB) under original movie dialogue clips
    const bedGain = Math.max(0.06, Math.min(0.42, mv * 0.65));
    const clipRanges = (opts.clipRangesSec || []).filter(
      (r) => r.isClipDialogue && r.endSec > r.startSec
    );
    const clipDuckExpr =
      clipRanges.length > 0
        ? `,volume='if(${clipRanges
            .map((r) => `between(t\\,${r.startSec.toFixed(2)}\\,${r.endSec.toFixed(2)})`)
            .join('+')},0.40,1.0)':eval=frame`
        : '';

    const sfxBranches: string[] = [];
    const sfxTags: string[] = [];
    activeSfx.forEach((s, idx) => {
      const tag = `sfx_${idx}`;
      const inIdx = sfxStartIdx + idx;
      const delayFilter = s.delayMs > 10 ? `,adelay=${s.delayMs}|${s.delayMs}` : '';
      sfxBranches.push(
        `[${inIdx}:a]aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,volume=${s.vol.toFixed(2)}${delayFilter}[${tag}]`
      );
      sfxTags.push(`[${tag}]`);
    });

    const fgPreFilter =
      activeSfx.length > 0
        ? `[0:a]aformat=sample_rates=48000:channel_layouts=stereo[fgbase];${sfxBranches.join(';')};[fgbase]${sfxTags.join('')}amix=inputs=${1 + activeSfx.length}:duration=first:dropout_transition=0:normalize=0`
        : `[0:a]aformat=sample_rates=48000:channel_layouts=stereo`;

    const hasComplexAudioMix = hasMusic || activeSfx.length > 0;
    const musicMixFilter = hasMusic
      ? `${fgPreFilter},asplit=2[fg][fgsc];[${musicInputIdx}:a]aloop=loop=-1:size=2e9,aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-23:TP=-2.0:LRA=8,volume=${bedGain.toFixed(3)}${clipDuckExpr}[bed];[bed][fgsc]sidechaincompress=threshold=0.015:ratio=4.5:attack=35:release=320[duckedbed];[fg][duckedbed]amix=inputs=2:duration=first:dropout_transition=2:normalize=0,acompressor=threshold=-15dB:ratio=2.8:attack=20:release=250:makeup=1.8dB`
      : `${fgPreFilter}`;

    const effectiveLoudnormTp = Number(Math.max(-3.0, Math.min(-2.0, truePeakDb - 1.0)).toFixed(2));
    // Only apply trailing audio fade-out in fade_black mode (cliffhanger_cut ends razor-sharp after last speech)
    const endFadeChain =
      effectiveEndingMode === 'fade_black' && totalPartDurSec >= 2.0
        ? `,afade=t=out:st=${Math.max(0.5, totalPartDurSec - 0.60).toFixed(3)}:d=0.60`
        : '';

    // Two-pass EBU R128 loudness measurement with AAC headroom (-2.0 dBTP + alimiter) so final AAC stays <= -1.0 dBTP
    let loudnormFilter = `loudnorm=I=${targetLufs}:TP=${effectiveLoudnormTp}:LRA=7.5`;
    if (hasLoudnorm && !opts.signal?.aborted) {
      const pass1Args: string[] = [
        '-v',
        'info',
        '-threads',
        String(concatThreads),
        ...baseInputArgs,
        ...(hasMusic ? ['-i', opts.musicBedPath!] : []),
        ...activeSfx.flatMap((s) => ['-i', s.path]),
        ...(hasComplexAudioMix
          ? [
              '-filter_complex',
              `${musicMixFilter},${loudnormFilter}:print_format=json[a1]`,
              '-map',
              '[a1]',
            ]
          : ['-vn', '-af', `${loudnormFilter}:print_format=json`]),
        '-f',
        'null',
        '-',
      ];
      const measured = await new Promise<{
        input_i: number;
        input_tp: number;
        input_lra: number;
        input_thresh: number;
        target_offset: number;
      } | null>((resolve) => {
        execFile(FFMPEG_BIN, pass1Args, { timeout: 25_000, maxBuffer: 2 * 1024 * 1024 }, (_err, _stdout, stderr) => {
          const log = String(stderr || '');
          const m = log.match(/\{[\s\S]*"input_i"\s*:[\s\S]*?\}/);
          if (!m) {
            resolve(null);
            return;
          }
          try {
            const p = JSON.parse(m[0]) as Record<string, unknown>;
            const ii = Number.parseFloat(String(p.input_i ?? ''));
            const itp = Number.parseFloat(String(p.input_tp ?? ''));
            const ilra = Number.parseFloat(String(p.input_lra ?? ''));
            const ith = Number.parseFloat(String(p.input_thresh ?? ''));
            const off = Number.parseFloat(String(p.target_offset ?? ''));
            if (
              Number.isFinite(ii) &&
              ii > -65 &&
              ii < 0 &&
              Number.isFinite(itp) &&
              Number.isFinite(ilra) &&
              Number.isFinite(ith) &&
              Number.isFinite(off)
            ) {
              resolve({ input_i: ii, input_tp: itp, input_lra: ilra, input_thresh: ith, target_offset: off });
            } else {
              resolve(null);
            }
          } catch {
            resolve(null);
          }
        });
      });
      if (measured) {
        loudnormFilter = `loudnorm=I=${targetLufs}:TP=${effectiveLoudnormTp}:LRA=7.5:measured_I=${measured.input_i.toFixed(2)}:measured_TP=${measured.input_tp.toFixed(2)}:measured_LRA=${measured.input_lra.toFixed(2)}:measured_thresh=${measured.input_thresh.toFixed(2)}:offset=${measured.target_offset.toFixed(2)}:linear=true`;
      }
    }

    const masterAudioTail = `${loudnormFilter},alimiter=limit=0.794:level=false${endFadeChain}`;

    if (hasComplexAudioMix) {
      const loudnormSuffix = hasLoudnorm ? `,${masterAudioTail}` : endFadeChain;
      args.push(
        '-filter_complex',
        `${musicMixFilter}${loudnormSuffix}[aout]`,
        '-map',
        '0:v:0',
        '-map',
        '[aout]',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        audioBitrateStr,
        '-ar',
        '48000',
        '-ac',
        '2'
      );
    } else if (hasLoudnorm) {
      args.push(
        '-map',
        '0:v:0',
        '-map',
        '0:a:0',
        '-c:v',
        'copy',
        '-af',
        masterAudioTail,
        '-c:a',
        'aac',
        '-b:a',
        audioBitrateStr,
        '-ar',
        '48000',
        '-ac',
        '2'
      );
    } else {
      args.push('-map', '0:v:0', '-map', '0:a:0', '-c', 'copy');
    }

    if (metaPath) {
      args.push('-map_metadata', String(metaInputIdx), '-map_chapters', String(metaInputIdx));
    }
    args.push('-dn', '-sn', '-movflags', '+faststart', assembledPath);

    let degradedFallback = false;
    let fallbackReason: string | undefined;

    try {
      await runFfmpegClipRender(args, 75_000, { signal: opts.signal });
      if (fs.existsSync(assembledPath) && fs.statSync(assembledPath).size > 8192) {
        finalTempFile = assembledPath;
      }
    } catch (err) {
      fallbackReason = (err as Error)?.message?.slice(0, 180) || 'complex_audio_mix_failed';
      await fs.promises.rm(assembledPath, { force: true }).catch(() => {});
    }

    // Intermediate retry: try simplified single-pass loudnorm (preserving target -14 LUFS) before falling back to raw -c copy
    if (!finalTempFile && hasLoudnorm && !opts.signal?.aborted) {
      const simpleLoudArgs: string[] = [
        '-y',
        '-threads',
        String(concatThreads),
        ...baseInputArgs,
        ...(metaPath ? ['-i', metaPath] : []),
        '-map',
        '0:v:0',
        '-map',
        '0:a:0',
        ...(metaPath ? ['-map_metadata', '1', '-map_chapters', '1'] : []),
        '-c:v',
        'copy',
        '-af',
        `loudnorm=I=${targetLufs}:TP=${effectiveLoudnormTp}:LRA=11,alimiter=limit=0.794:level=false`,
        '-c:a',
        'aac',
        '-b:a',
        audioBitrateStr,
        '-ar',
        '48000',
        '-ac',
        '2',
        '-dn',
        '-sn',
        '-movflags',
        '+faststart',
        assembledPath,
      ];
      try {
        await runFfmpegClipRender(simpleLoudArgs, 60_000, { signal: opts.signal });
        if (fs.existsSync(assembledPath) && fs.statSync(assembledPath).size > 8192) {
          finalTempFile = assembledPath;
          degradedFallback = Boolean(hasMusic);
          if (hasMusic) {
            fallbackReason = 'music_mix_omitted_loudnorm_preserved';
          }
        }
      } catch {
        await fs.promises.rm(assembledPath, { force: true }).catch(() => {});
      }
    }

    if (!finalTempFile) {
      degradedFallback = Boolean(hasMusic || hasLoudnorm);
      if (!fallbackReason) {
        fallbackReason = 'concat_fell_back_to_stream_copy';
      }
      logger.warn(
        { outputPath: opts.outputPath, hasMusic, hasLoudnorm, fallbackReason },
        'cinestudio_concat_degraded_to_copy'
      );
      const fbArgs: string[] = [
        '-y',
        ...baseInputArgs,
        ...(metaPath ? ['-i', metaPath] : []),
        '-map',
        '0:v:0',
        '-map',
        '0:a:0',
        ...(metaPath ? ['-map_metadata', '1', '-map_chapters', '1'] : []),
        '-dn',
        '-sn',
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        fallbackPath,
      ];
      await runFfmpegClipRender(fbArgs, 45_000, { signal: opts.signal });
      finalTempFile = fallbackPath;
    }

    await moveFileCrossDeviceSafe(finalTempFile, opts.outputPath);
    finalTempFile = null;
    return { degradedFallback, fallbackReason };
  } finally {
    if (listFile) await fs.promises.rm(listFile, { force: true }).catch(() => {});
    if (metaPath) await fs.promises.rm(metaPath, { force: true }).catch(() => {});
    if (finalTempFile) await fs.promises.rm(finalTempFile, { force: true }).catch(() => {});
    await fs.promises.rm(assembledPath, { force: true }).catch(() => {});
    await fs.promises.rm(fallbackPath, { force: true }).catch(() => {});
  }
}

async function measureAudioLoudnessEbuR128(
  filePath: string,
  targetLufs: number,
  truePeakLimitDb: number
): Promise<{ measuredLufs?: number; measuredTruePeakDb?: number }> {
  return new Promise((resolve) => {
    execFile(
      FFMPEG_BIN,
      [
        '-v',
        'info',
        '-i',
        filePath,
        '-vn',
        '-af',
        `loudnorm=I=${targetLufs}:TP=${truePeakLimitDb}:LRA=11:print_format=json`,
        '-f',
        'null',
        '-',
      ],
      { timeout: 14_000, maxBuffer: 2 * 1024 * 1024 },
      (_err, _stdout, stderr) => {
        const log = String(stderr || '');
        const jsonMatch = log.match(/\{[\s\S]*"input_i"\s*:[\s\S]*?\}/);
        if (!jsonMatch) {
          resolve({});
          return;
        }
        try {
          const parsed = JSON.parse(jsonMatch[0]) as { input_i?: string; input_tp?: string };
          const lufs = Number.parseFloat(String(parsed.input_i ?? ''));
          const tp = Number.parseFloat(String(parsed.input_tp ?? ''));
          resolve({
            ...(Number.isFinite(lufs) && lufs > -80 && lufs < 5 ? { measuredLufs: Number(lufs.toFixed(2)) } : {}),
            ...(Number.isFinite(tp) && tp > -80 && tp < 10 ? { measuredTruePeakDb: Number(tp.toFixed(2)) } : {}),
          });
        } catch {
          resolve({});
        }
      }
    );
  });
}

export function computePartProgressBarSpan(
  partScenes: Array<{ sourceDurationSec: number; trimInSec?: number; trimOutSec?: number; narrationDurationSec?: number; speed?: number }>,
  sceneLocalIdx: number,
  currentSceneDurationSec: number
): { startFrac: number; endFrac: number } {
  const durations = partScenes.map((s, idx) => {
    if (idx === sceneLocalIdx && Number.isFinite(currentSceneDurationSec) && currentSceneDurationSec > 0) {
      return currentSceneDurationSec;
    }
    const rawClip = Math.max(0.5, (s.sourceDurationSec || 0) - (s.trimInSec || 0) - (s.trimOutSec || 0));
    const sp = typeof s.speed === 'number' && Number.isFinite(s.speed) && s.speed > 0.2 ? s.speed : 1;
    const nar = typeof s.narrationDurationSec === 'number' && s.narrationDurationSec > 0 ? s.narrationDurationSec + 0.15 : 0;
    return Math.max(1.5, rawClip / sp, nar);
  });
  const totalSec = durations.reduce((a, b) => a + b, 0);
  if (totalSec <= 0) {
    const count = Math.max(1, partScenes.length);
    return {
      startFrac: Math.max(0, Math.min(1, sceneLocalIdx / count)),
      endFrac: Math.max(0, Math.min(1, (sceneLocalIdx + 1) / count)),
    };
  }
  let before = 0;
  for (let i = 0; i < Math.min(sceneLocalIdx, durations.length); i += 1) {
    before += durations[i];
  }
  const cur = durations[sceneLocalIdx] ?? Math.max(1, currentSceneDurationSec || 1);
  return {
    startFrac: Math.max(0, Math.min(1, before / totalSec)),
    endFrac: Math.max(0, Math.min(1, (before + cur) / totalSec)),
  };
}

export function computeTechnicalQcVerdict(input: {
  integrityOk: boolean;
  hasAudio: boolean;
  dimOk: boolean;
  blackFrameDetected: boolean;
  freezeDetected: boolean;
  silenceDetected: boolean;
  sizeExceeded: boolean;
  lufsWithinTolerance?: boolean;
  truePeakWithinLimit?: boolean;
  fallbackDegraded?: boolean;
}): { passed: boolean; qcStatus: 'passed' | 'passed_with_warnings' | 'failed' } {
  const hardOk =
    input.integrityOk &&
    input.hasAudio &&
    input.dimOk &&
    !input.blackFrameDetected &&
    !input.freezeDetected &&
    !input.silenceDetected &&
    !input.sizeExceeded;
  const audioLoudnessOk =
    input.lufsWithinTolerance !== false && input.truePeakWithinLimit !== false;
  if (!hardOk || !audioLoudnessOk) {
    return { passed: false, qcStatus: 'failed' };
  }
  if (input.fallbackDegraded) {
    return { passed: true, qcStatus: 'passed_with_warnings' };
  }
  return { passed: true, qcStatus: 'passed' };
}

export async function runTechnicalPartQc(opts: {
  partNumber: number;
  fileName?: string;
  filePath: string;
  expectedWidth?: number;
  expectedHeight?: number;
  targetLufs?: number;
  truePeakLimitDb?: number;
  maxTruePeakDb?: number;
  lufsTolerance?: number;
  maxPartSizeMb?: number;
  maxBlackFrameSec?: number;
  maxFreezeSec?: number;
  maxSilenceSec?: number;
  precomputedIntegrity?: Awaited<ReturnType<typeof verifyRenderedMp4Integrity>>;
  deepScan?: boolean;
  concatDegradedFallback?: boolean;
  concatFallbackReason?: string;
  sceneDegradedCount?: number;
}): Promise<CineStudioPostRenderPartQc> {
  const notes: string[] = [];
  const fileName = opts.fileName || path.basename(opts.filePath);
  const targetLufs = typeof opts.targetLufs === 'number' ? opts.targetLufs : -14;
  const tpLimit =
    typeof opts.truePeakLimitDb === 'number'
      ? opts.truePeakLimitDb
      : typeof opts.maxTruePeakDb === 'number'
        ? opts.maxTruePeakDb
        : -1.0;
  const lufsTol = typeof opts.lufsTolerance === 'number' ? opts.lufsTolerance : 2.0;

  if (!fs.existsSync(opts.filePath)) {
    return {
      partNumber: opts.partNumber,
      fileName,
      durationSec: 0,
      sizeBytes: 0,
      fileSizeBytes: 0,
      width: 0,
      height: 0,
      hasAudio: false,
      blackFrameDetected: false,
      freezeDetected: false,
      silenceDetected: false,
      targetLufs,
      passed: false,
      notes: ['MISSING_PART_FILE'],
    };
  }

  const stat = await fs.promises.stat(opts.filePath);
  const integrity = opts.precomputedIntegrity ?? (await verifyRenderedMp4Integrity(opts.filePath, 1.5));
  const width = integrity.spec?.width || 0;
  const height = integrity.spec?.height || 0;
  const videoCodec = integrity.spec?.codec || undefined;
  const audioCodec = integrity.spec?.audioCodec || undefined;
  const hasAudio = Boolean(integrity.spec?.hasAudio);
  const durationSec = integrity.durationSec || 0;
  const fileSizeBytes = integrity.sizeBytes || stat.size;

  if (!integrity.ok) {
    notes.push(integrity.reason || 'INTEGRITY_CHECK_FAILED');
  }
  if (!hasAudio) {
    notes.push('AUDIO_MISSING');
  }
  if (width < 480 || height < 480) {
    notes.push('RESOLUTION_TOO_LOW');
  }
  if (opts.expectedWidth && width && width !== opts.expectedWidth) {
    notes.push(`WIDTH_MISMATCH_${width}_EXPECTED_${opts.expectedWidth}`);
  }
  if (opts.expectedHeight && height && height !== opts.expectedHeight) {
    notes.push(`HEIGHT_MISMATCH_${height}_EXPECTED_${opts.expectedHeight}`);
  }
  const sizeExceeded = Boolean(
    opts.maxPartSizeMb && opts.maxPartSizeMb > 0 && fileSizeBytes > opts.maxPartSizeMb * 1024 * 1024
  );
  if (sizeExceeded) {
    notes.push('PART_SIZE_EXCEEDS_BUDGET');
  }

  const isRealMediaFile = stat.size >= 4096;
  const shouldDeepScan =
    typeof opts.deepScan === 'boolean' ? opts.deepScan : isRealMediaFile || ENV.cineDeepQc;
  const shouldMeasureLoudness = hasAudio && (isRealMediaFile || shouldDeepScan);
  const maxBlackSec =
    typeof opts.maxBlackFrameSec === 'number' && opts.maxBlackFrameSec > 0
      ? opts.maxBlackFrameSec
      : 1.2;
  const maxFreezeSec =
    typeof opts.maxFreezeSec === 'number' && opts.maxFreezeSec > 0 ? opts.maxFreezeSec : 1.8;
  const maxSilenceSec =
    typeof opts.maxSilenceSec === 'number' && opts.maxSilenceSec > 0 ? opts.maxSilenceSec : 2.8;

  const [videoScanRes, silenceRes, loudRes] = await Promise.all([
    shouldDeepScan && isRealMediaFile
      ? new Promise<{ black: boolean; freeze: boolean }>((resolve) => {
          execFile(
            FFMPEG_BIN,
            [
              '-v',
              'info',
              '-i',
              opts.filePath,
              '-vf',
              `blackdetect=d=${maxBlackSec.toFixed(2)}:pix_th=0.08,freezedetect=n=-60dB:d=${maxFreezeSec.toFixed(2)}`,
              '-an',
              '-f',
              'null',
              '-',
            ],
            { timeout: 14_000, maxBuffer: 2 * 1024 * 1024 },
            (_err, _stdout, stderr) => {
              const log = String(stderr || '');
              resolve({
                black: /black_duration:\s*[0-9.]+/.test(log),
                freeze: /freeze_duration:\s*[0-9.]+/.test(log),
              });
            }
          );
        })
      : Promise.resolve({ black: false, freeze: false }),
    shouldDeepScan && isRealMediaFile && hasAudio
      ? new Promise<boolean>((resolve) => {
          execFile(
            FFMPEG_BIN,
            [
              '-v',
              'info',
              '-i',
              opts.filePath,
              '-vn',
              '-af',
              `silencedetect=n=-45dB:d=${maxSilenceSec.toFixed(2)}`,
              '-f',
              'null',
              '-',
            ],
            { timeout: 12_000, maxBuffer: 2 * 1024 * 1024 },
            (_err, _stdout, stderr) => {
              resolve(/silence_duration:\s*[0-9.]+/.test(String(stderr || '')));
            }
          );
        })
      : Promise.resolve(false),
    shouldMeasureLoudness
      ? measureAudioLoudnessEbuR128(opts.filePath, targetLufs, tpLimit)
      : Promise.resolve<{ measuredLufs?: number; measuredTruePeakDb?: number }>({}),
  ]);

  const blackFrameDetected = videoScanRes.black;
  const freezeDetected = videoScanRes.freeze;
  const silenceDetected = silenceRes;
  const measuredLufs = loudRes.measuredLufs;
  const measuredTruePeakDb = loudRes.measuredTruePeakDb;

  const lufsWithinTolerance =
    typeof measuredLufs === 'number' ? Math.abs(measuredLufs - targetLufs) <= lufsTol : undefined;
  const truePeakWithinLimit =
    typeof measuredTruePeakDb === 'number' ? measuredTruePeakDb <= tpLimit + 0.5 : undefined;

  if (blackFrameDetected) notes.push('BLACK_FRAMES_DETECTED');
  if (freezeDetected) notes.push('FREEZE_FRAMES_DETECTED');
  if (silenceDetected) notes.push('ACCIDENTAL_SILENCE_DETECTED');
  if (lufsWithinTolerance === false) notes.push('LOUDNESS_OUT_OF_TOLERANCE');
  if (truePeakWithinLimit === false) notes.push('TRUE_PEAK_EXCEEDED');
  const fallbackDegraded = Boolean(
    opts.concatDegradedFallback || (opts.sceneDegradedCount && opts.sceneDegradedCount > 0)
  );
  if (opts.concatDegradedFallback) {
    notes.push(`AUDIO_CONCAT_FALLBACK:${opts.concatFallbackReason || 'stream_copy'}`);
  }
  if (opts.sceneDegradedCount && opts.sceneDegradedCount > 0) {
    notes.push(`DEGRADED_SAFE_SCENES:${opts.sceneDegradedCount}`);
  }

  const dimOk =
    (!opts.expectedWidth || width === opts.expectedWidth) &&
    (!opts.expectedHeight || height === opts.expectedHeight);

  const verdict = computeTechnicalQcVerdict({
    integrityOk: integrity.ok,
    hasAudio,
    dimOk,
    blackFrameDetected,
    freezeDetected,
    silenceDetected,
    sizeExceeded,
    lufsWithinTolerance,
    truePeakWithinLimit,
    fallbackDegraded,
  });

  return {
    partNumber: opts.partNumber,
    fileName,
    durationSec: Number(durationSec.toFixed(2)),
    sizeBytes: fileSizeBytes,
    fileSizeBytes,
    width,
    height,
    videoCodec,
    audioCodec,
    hasAudio,
    blackFrameDetected,
    freezeDetected,
    silenceDetected,
    targetLufs,
    ...(typeof measuredLufs === 'number' ? { measuredLufs } : {}),
    ...(typeof measuredTruePeakDb === 'number' ? { measuredTruePeakDb } : {}),
    ...(typeof lufsWithinTolerance === 'boolean' ? { lufsWithinTolerance } : {}),
    ...(typeof truePeakWithinLimit === 'boolean' ? { truePeakWithinLimit } : {}),
    passed: verdict.passed,
    qcStatus: verdict.qcStatus,
    fallbackDegraded,
    notes,
  };
}

export async function generateReferencePackZip(opts: {
  project: CineStudioProject;
  sourceUrl: string;
  headersArgs: string[];
  isLocal: boolean;
  srtContent?: string | null;
  intervalSec?: number;
  workDir: string;
  signal?: AbortSignal;
}): Promise<{ buffer: Buffer; fileName: string; framesExtracted: number }> {
  const zip = new JSZip();
  const safeBase =
    opts.project.title.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 32) || 'pelicula';
  const rootFolder = zip.folder(`CineStudio_ReferencePack_${safeBase}`) || zip;
  const framesFolder = rootFolder.folder('frames') || rootFolder;

  const totalDurSec = Math.max(
    120,
    opts.project.analysis?.sourceDurationSec || 5400
  );
  const requestedInterval = [2, 5, 10].includes(Number(opts.intervalSec))
    ? Number(opts.intervalSec)
    : 5;
  // Cap representative frames to 24 evenly distributed samples so reference pack builds fast over HTTP/HLS
  const maxFrames = 24;
  const effectiveStepSec = Math.max(requestedInterval, Math.floor((totalDurSec * 0.9) / maxFrames));
  const startOffsetSec = Math.max(15, Math.round(totalDurSec * 0.04));
  const timestamps: number[] = [];
  for (let i = 0; i < maxFrames; i += 1) {
    const t = startOffsetSec + i * effectiveStepSec;
    if (t >= totalDurSec - 15) break;
    timestamps.push(Math.round(t));
  }

  const tempDir = path.join(opts.workDir, `refpack_${Date.now()}`);
  await fs.promises.mkdir(tempDir, { recursive: true });
  const extractedFramePaths: Array<{ sec: number; ts: string; filePath: string; fileName: string }> = [];

  try {
    const BATCH = 3;
    for (let i = 0; i < timestamps.length; i += BATCH) {
      if (opts.signal?.aborted) break;
      const chunk = timestamps.slice(i, i + BATCH);
      await Promise.all(
        chunk.map(async (sec, j) => {
          const idx = i + j + 1;
          const tsLabel = formatSecondsToMsTimestamp(sec).slice(0, 8);
          const safeTs = tsLabel.replace(/:/g, '-');
          const fileName = `frame_${String(idx).padStart(2, '0')}_${safeTs}.jpg`;
          const outPath = path.join(tempDir, fileName);
          const drawTs = buildDrawtextFilter({
            text: tsLabel,
            x: 10,
            y: 'h-28',
            fontsize: 18,
            fontcolor: 'white@0.98',
            bold: true,
            box: true,
            boxcolor: 'black@0.75',
            boxborderw: 4,
          });
          await runFfmpegClipRenderWithTextFallback(
            [
              '-y',
              '-threads',
              '1',
              ...(opts.isLocal ? [] : [...opts.headersArgs, '-rw_timeout', '8000000']),
              '-ss',
              String(sec),
              '-i',
              opts.sourceUrl,
              '-vframes',
              '1',
              '-vf',
              `scale=320:-2:flags=fast_bilinear,${drawTs}`,
              '-q:v',
              '5',
              outPath,
            ],
            8_000,
            { signal: opts.signal }
          ).catch(() => {});
          if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1024) {
            extractedFramePaths.push({ sec, ts: tsLabel, filePath: outPath, fileName });
          }
        })
      );
    }

    extractedFramePaths.sort((a, b) => a.sec - b.sec);
    for (const item of extractedFramePaths) {
      const data = await fs.promises.readFile(item.filePath).catch(() => null);
      if (data) framesFolder.file(item.fileName, data);
    }

    // Build tiled contact sheet JPG if at least 4 frames were extracted
    if (extractedFramePaths.length >= 4) {
      const sheetInputDir = path.join(tempDir, 'seq');
      await fs.promises.mkdir(sheetInputDir, { recursive: true });
      for (let k = 0; k < extractedFramePaths.length; k += 1) {
        await fs.promises.copyFile(
          extractedFramePaths[k].filePath,
          path.join(sheetInputDir, `f_${String(k + 1).padStart(3, '0')}.jpg`)
        );
      }
      const cols = 4;
      const rows = Math.ceil(extractedFramePaths.length / cols);
      const contactSheetPath = path.join(tempDir, 'contact_sheet.jpg');
      await runFfmpegClipRender(
        [
          '-y',
          '-framerate',
          '1',
          '-i',
          path.join(sheetInputDir, 'f_%03d.jpg'),
          '-vf',
          `scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2:color=black,tile=${cols}x${rows}:margin=4:padding=4`,
          '-frames:v',
          '1',
          '-q:v',
          '4',
          contactSheetPath,
        ],
        10_000,
        { signal: opts.signal }
      ).catch(() => {});
      if (fs.existsSync(contactSheetPath) && fs.statSync(contactSheetPath).size > 2048) {
        rootFolder.file('contact_sheet.jpg', await fs.promises.readFile(contactSheetPath));
      }
    }

    if (opts.srtContent && opts.srtContent.trim()) {
      rootFolder.file(`${safeBase}.srt`, opts.srtContent);
    }

    const technicalIndex = {
      movie: opts.project.title,
      year: opts.project.year || '',
      totalDurationSec: Number(totalDurSec.toFixed(2)),
      totalDurationFormatted: formatSecondsToMsTimestamp(totalDurSec),
      requestedIntervalSec: requestedInterval,
      effectiveStepSec,
      detectedSceneCutsSec: opts.project.analysis?.detectedSceneCutsSec || [],
      audioPeakMomentsSec: opts.project.analysis?.peakMomentsSec || [],
      extractedFrames: extractedFramePaths.map((f) => ({
        file: `frames/${f.fileName}`,
        timestampSec: f.sec,
        timestamp: f.ts,
      })),
    };
    rootFolder.file('technical_index.json', JSON.stringify(technicalIndex, null, 2));
    rootFolder.file('schema_v2.json', JSON.stringify(CINESTUDIO_V2_JSON_SCHEMA, null, 2));
    rootFolder.file(
      'example_v2.json',
      JSON.stringify(
        buildCineStudioV2ExampleJson({
          title: opts.project.title,
          year: opts.project.year,
          lang: opts.project.preferLang === 'EN' ? 'EN' : 'ES',
        }),
        null,
        2
      )
    );
    rootFolder.file(
      'external_ai_prompt.txt',
      buildMovieRecapChatPrompt({
        title: opts.project.title,
        year: opts.project.year,
        partCount: opts.project.partCount || DEFAULT_CINESTUDIO_CONTENT_PLAN.partCount,
        targetDurationMin: opts.project.targetDurationMin || 5,
        lang: opts.project.preferLang === 'EN' ? 'EN' : 'ES',
        spoilerFree: opts.project.spoilerFree,
        srtFileName: opts.srtContent && opts.srtContent.trim() ? `${safeBase}.srt` : null,
      })
    );

    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    return {
      buffer,
      fileName: `CineStudio_ReferencePack_${safeBase}.zip`,
      framesExtracted: extractedFramePaths.length,
    };
  } finally {
    await fs.promises.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function computeFileSha256(filePath: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  const stream = fs.createReadStream(filePath);
  for await (const chunk of stream) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}

export function createCineStudioZipStream(opts: {
  project: CineStudioProject;
  projectDir: string;
}): { stream: NodeJS.ReadableStream; fileName: string } | null {
  const zip = new JSZip();
  const safeBase =
    opts.project.title.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 32) || 'pelicula';
  const folder = zip.folder(`RiffanCineStudio_${safeBase}`) || zip;
  const resumenFolder = folder.folder('resumen') || folder;
  const viralClipsFolder = folder.folder('clips_virales') || folder;
  let hasAnyFile = false;

  const masterPath = path.join(opts.projectDir, 'master.mp4');
  if (fs.existsSync(masterPath)) {
    hasAnyFile = true;
    folder.file(
      opts.project.outputs.masterFileName || `${safeBase}_master.mp4`,
      fs.createReadStream(masterPath)
    );
  }
  const verticalPath = path.join(opts.projectDir, 'vertical_9_16.mp4');
  if (fs.existsSync(verticalPath)) {
    hasAnyFile = true;
    folder.file(
      opts.project.outputs.verticalFileName || `${safeBase}_9_16.mp4`,
      fs.createReadStream(verticalPath)
    );
  }
  for (const part of opts.project.outputs.parts) {
    const pFile = path.join(opts.projectDir, `${part.partKey}.mp4`);
    if (fs.existsSync(pFile)) {
      hasAnyFile = true;
      resumenFolder.file(part.fileName, fs.createReadStream(pFile));
    }
    const partNum = part.partIndex + 1;
    const hookBFile = path.join(opts.projectDir, `${part.partKey}-hookb.mp4`);
    if (fs.existsSync(hookBFile)) {
      hasAnyFile = true;
      const hookBName =
        part.hookBFileName ||
        `${safeBase}_Parte_${String(partNum).padStart(2, '0')}_HookB.mp4`;
      resumenFolder.file(hookBName, fs.createReadStream(hookBFile));
    }
    const coverPngFile = path.join(opts.projectDir, `cover-part-${partNum}.png`);
    if (fs.existsSync(coverPngFile)) {
      hasAnyFile = true;
      const coverName =
        part.coverPngFileName ||
        `${safeBase}_Portada_${String(partNum).padStart(2, '0')}.png`;
      resumenFolder.file(coverName, fs.createReadStream(coverPngFile));
    }
  }
  for (const vc of opts.project.outputs.viralClips || []) {
    const vcKey = vc.fileKey || `viral-clip-${vc.rank}.mp4`;
    const vcPath = path.join(opts.projectDir, vcKey);
    if (fs.existsSync(vcPath)) {
      hasAnyFile = true;
      viralClipsFolder.file(vc.fileName, fs.createReadStream(vcPath));
    }
  }
  for (const extra of [
    'subtitles.srt',
    'subtitles.ass',
    'thumbnail.jpg',
    'qa_report.json',
    'error_report.json',
    'original_script.json',
    'optimized_script_v2.json',
    'optimized_script_v3.json',
  ]) {
    const ePath = path.join(opts.projectDir, extra);
    if (fs.existsSync(ePath)) {
      hasAnyFile = true;
      folder.file(extra, fs.createReadStream(ePath));
    }
  }
  const hasPartCopy = Array.isArray(opts.project.outputs.partSocialCopy) && opts.project.outputs.partSocialCopy.length > 0;
  const hasViralClipsCopy = Array.isArray(opts.project.viralClips) && opts.project.viralClips.length > 0;
  if (hasPartCopy || hasViralClipsCopy) {
    folder.file(
      'tiktok_seo.json',
      JSON.stringify(
        {
          movie: opts.project.title,
          year: opts.project.year || '',
          hideMovieTitleInSeo: opts.project.hideMovieTitleInSeo ?? DEFAULT_CINESTUDIO_CONTENT_PLAN.hideMovieTitleInSeo,
          parts: opts.project.outputs.partSocialCopy || [],
          viralClips: (opts.project.viralClips || []).map((vc) => ({
            id: vc.id,
            title: vc.title,
            hookTitle: vc.hookTitle,
            tiktok: vc.tiktok || null,
          })),
        },
        null,
        2
      )
    );
  }

  const partCopySection = hasPartCopy
    ? '\n\n=== COPY VIRAL TIKTOK POR PARTE ===\n' +
      (opts.project.outputs.partSocialCopy || [])
        .map(
          (pc) =>
            `--- PARTE ${pc.partIndex + 1} ---\nHook A: ${pc.tiktokHook}${
              pc.hookBText ? `\nHook B: ${pc.hookBText}` : ''
            }\nCaption: ${pc.tiktokCaption}${
              pc.mysteryCaption ? `\nModo Misterio: ${pc.mysteryCaption}` : ''
            }${pc.pinnedSearchComment ? `\nComentario fijado: ${pc.pinnedSearchComment}` : ''}${
              pc.revealComment ? `\nComentario revelación: ${pc.revealComment}` : ''
            }\nHashtags: ${pc.tiktokHashtags.join(' ')}\n`
        )
        .join('\n')
    : '';

  const viralClipsCopySection = hasViralClipsCopy
    ? '\n\n=== TOP CLIPS VIRALES INDEPENDIENTES ===\n' +
      (opts.project.viralClips || [])
        .map(
          (vc, i) =>
            `--- VIRAL #${i + 1}: ${vc.title} ---\nHook: ${vc.hookTitle}\nDescripción: ${
              vc.tiktok?.description || ''
            }\nComentario fijado: ${vc.tiktok?.pinnedComment || ''}${
              vc.tiktok?.revealComment ? `\nComentario revelación: ${vc.tiktok.revealComment}` : ''
            }\nHashtags: ${(vc.tiktok?.hashtags || []).join(' ')}\n`
        )
        .join('\n')
    : '';

  const scriptTxt =
    opts.project.scenes
      .map(
        (s, i) =>
          `[${i + 1}] PARTE ${s.partIndex + 1} · ${s.actTitle} (${s.sourceStartSec}s)\nSubtítulo: ${s.subtitleText}\nNarración: ${s.narrationText}\n`
      )
      .join('\n') +
    partCopySection +
    viralClipsCopySection;
  folder.file('guion_y_copy.txt', scriptTxt);

  if (!hasAnyFile) return null;

  return {
    stream: zip.generateNodeStream({ type: 'nodebuffer', streamFiles: true, compression: 'STORE' }),
    fileName: `RiffanCineStudio_${safeBase}.zip`,
  };
}

export function hasCineStudioZipOutputs(project: CineStudioProject, projectDir: string): boolean {
  if (fs.existsSync(path.join(projectDir, 'master.mp4'))) return true;
  if (fs.existsSync(path.join(projectDir, 'vertical_9_16.mp4'))) return true;
  for (const part of project.outputs.parts || []) {
    if (fs.existsSync(path.join(projectDir, `${part.partKey}.mp4`))) return true;
    if (fs.existsSync(path.join(projectDir, `${part.partKey}-hookb.mp4`))) return true;
  }
  for (const vc of project.outputs.viralClips || []) {
    const vcKey = vc.fileKey || `viral-clip-${vc.rank}.mp4`;
    if (fs.existsSync(path.join(projectDir, vcKey))) return true;
  }
  return false;
}

export async function buildCineStudioZipBuffer(opts: {
  project: CineStudioProject;
  projectDir: string;
  maxBytes?: number;
}): Promise<Buffer> {
  const zipObj = createCineStudioZipStream(opts);
  if (!zipObj) {
    throw new Error('No hay archivos de vídeo renderizados para empaquetar en ZIP');
  }
  const maxBytes = typeof opts.maxBytes === 'number' && opts.maxBytes > 0 ? opts.maxBytes : 512 * 1024 * 1024;
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    const stream = zipObj.stream as NodeJS.ReadableStream & { destroy?: (err?: Error) => void };
    stream.on('data', (chunk: Buffer | Uint8Array) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        const err = new Error('El paquete ZIP excede el límite en memoria; usa descarga en streaming.');
        stream.destroy?.(err);
        reject(err);
        return;
      }
      chunks.push(buf);
    });
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });
}

export async function generateThumbnailFromMp4(opts: {
  mp4Path: string;
  outputJpgPath: string;
  titleText: string;
  signal?: AbortSignal;
}): Promise<boolean> {
  const dur = (await probeClipDurationSec(opts.mp4Path)) || 12;
  const defaultSeekAt = Math.max(1.5, Math.min(18, dur * 0.28));
  const candidates = Array.from(
    new Set([defaultSeekAt, Math.max(0.5, dur * 0.45), Math.min(dur * 0.65, 25), 1.2, 0.25])
  ).map((t) => Number(Math.max(0.2, Math.min(Math.max(0.3, dur - 0.3), t)).toFixed(2)));

  let seekAt = defaultSeekAt;
  for (const cand of candidates) {
    const yavg = await probeAverageLumaAtScene(opts.mp4Path, cand).catch(() => null);
    if (yavg !== null && yavg >= 12) {
      seekAt = cand;
      break;
    }
  }

  const titleDraw = buildDrawtextFilter({
    text: sanitizeClipText(opts.titleText, 34) || 'Resumen Pro',
    x: 28,
    y: 'h-78',
    fontsize: 36,
    fontcolor: 'white@0.98',
    bold: true,
    box: true,
    boxcolor: 'black@0.72',
    boxborderw: 12,
    shadowcolor: 'black@0.9',
    shadowx: 2,
    shadowy: 2,
  });
  try {
    await runFfmpegClipRenderWithTextFallback(
      [
        '-y',
        '-ss',
        seekAt.toFixed(2),
        '-i',
        opts.mp4Path,
        '-vframes',
        '1',
        '-vf',
        `scale=1280:-2:flags=lanczos,${titleDraw}`,
        '-q:v',
        '3',
        opts.outputJpgPath,
      ],
      12_000,
      { signal: opts.signal }
    );
    return fs.existsSync(opts.outputJpgPath) && fs.statSync(opts.outputJpgPath).size > 2048;
  } catch {
    return false;
  }
}

export function mergeContiguousViralCuts<
  T extends {
    startSec: number;
    endSec: number;
    dialogue?: string;
    playbackRate?: number;
    focus?: CineStudioProject['scenes'][number]['focus'];
    camera?: CineStudioProject['scenes'][number]['cameraCue'];
  }
>(cuts: readonly T[], opts?: { maxGapSec?: number; maxMergedDurSec?: number }): T[] {
  const maxGapSec = opts?.maxGapSec ?? 1.5;
  const maxMergedDurSec = opts?.maxMergedDurSec ?? 45;
  if (cuts.length <= 1) return [...cuts];

  const merged: T[] = [];
  for (const rawCut of cuts) {
    const startSec = Number.isFinite(rawCut.startSec) ? Math.max(0, rawCut.startSec) : 0;
    const endSec =
      Number.isFinite(rawCut.endSec) && rawCut.endSec > startSec + 0.3
        ? rawCut.endSec
        : startSec + 4;
    const cleanDlg =
      rawCut.dialogue && isMeaningfulSubtitleText(rawCut.dialogue) ? rawCut.dialogue.trim() : '';
    const prev = merged[merged.length - 1];
    if (
      prev &&
      startSec >= prev.startSec &&
      startSec - prev.endSec <= maxGapSec &&
      endSec - prev.startSec <= maxMergedDurSec
    ) {
      prev.endSec = Math.max(prev.endSec, endSec);
      const prevDlg =
        prev.dialogue && isMeaningfulSubtitleText(prev.dialogue) ? prev.dialogue.trim() : '';
      if (cleanDlg && prevDlg && !prevDlg.includes(cleanDlg)) {
        prev.dialogue = `${prevDlg} ${cleanDlg}`;
      } else if (cleanDlg && !prevDlg) {
        prev.dialogue = cleanDlg;
      }
      continue;
    }
    merged.push({
      ...rawCut,
      startSec,
      endSec,
      dialogue: cleanDlg,
    });
  }
  return merged;
}

/**
 * Renders one standalone Top 3 viral clip (`18-45 s`) with continuous-scene cut merging,
 * Hook Card, optional micro-intro TTS, Whisper HTTP / SRT karaoke subtitles, music/SFX, and -14 LUFS loudness.
 */
export async function renderViralClipStandalone(opts: {
  clip: CineStudioViralClip;
  project: CineStudioProject;
  sourceUrl: string;
  headersArgs: string[];
  hlsTimeline: HlsMovieTimeline | null;
  dialogueCues: ParsedSubtitleLine[];
  workDir: string;
  outputPath: string;
  ffmpegThreads?: number;
  hlsSegmentCache?: HlsSegmentCache;
  sourceSpecCache?: { value: ClipVideoSpec | null };
  sourceCropCache?: { checked: boolean; value: string | null };
  signal?: AbortSignal;
}): Promise<{
  ok: boolean;
  durationSec: number;
  sizeBytes: number;
  width: number;
  height: number;
  captionSources?: CineStudioCaptionSource[];
  skippedCutsCount?: number;
  warnings?: string[];
  errorReason?: string;
}> {
  const safeId = String(opts.clip.id || 'vc1').replace(/[^a-zA-Z0-9_-]/g, '_');
  const clipWorkDir = path.join(opts.workDir, `vc_work_${safeId}`);
  await fs.promises.mkdir(clipWorkDir, { recursive: true });

  const hasIntroNarratorText = Boolean(opts.clip.introNarrator?.text?.trim());
  const virtualProject: CineStudioProject = {
    ...opts.project,
    aspectRatio: '9:16',
    reframeMode: opts.project.reframeMode || 'cinematic_hybrid',
    exportProfile: opts.project.exportProfile || 'viral_growth_55s',
    viralAudioMode: hasIntroNarratorText ? 'interleaved_hybrid' : opts.project.viralAudioMode,
    narrationEnabled: hasIntroNarratorText ? true : opts.project.narrationEnabled,
    endingMode: 'cliffhanger_cut',
    showMovieTitle: false,
    showPartNumber: false,
    showProgressBar: false,
    partBannerStyle: isPurpleCowHudStyle(opts.project.partBannerStyle) ? opts.project.partBannerStyle : 'none',
    partMeta: [],
    scenes: [],
  };

  const renderedSegments: string[] = [];
  const clipRangesSec: Array<{ startSec: number; endSec: number; isClipDialogue: boolean }> = [];
  const captionSources = new Set<CineStudioCaptionSource>();
  let timelineCursorSec = 0;

  try {
    const mergedCuts = mergeContiguousViralCuts(opts.clip.cuts, {
      maxGapSec: 1.5,
      maxMergedDurSec: 45,
    });
    const firstCut = mergedCuts[0];
    if (!firstCut) {
      return { ok: false, durationSec: 0, sizeBytes: 0, width: 0, height: 0, errorReason: 'missing_cuts' };
    }

    // Optional <=2.6s narrator micro-intro before the first dialogue cut
    let hasRenderedIntro = false;
    const rawIntroText = opts.clip.introNarrator?.text?.trim() || '';
    const introWillTry = Boolean(rawIntroText && opts.project.narrationEnabled !== false);
    const introSceneId = `${safeId}_s1`;
    const cutSceneIds = mergedCuts.map((_, idx) => `${safeId}_cut_${idx + 2}`);
    const buildViralSceneSkeleton = (includeIntro: boolean): CineStudioSceneClip[] => {
      const stubBase = {
        partIndex: 0,
        actTitle: '',
        sourceStartSec: 0,
        sourceDurationSec: 3,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1.0,
        transition: 'cut' as const,
        narrationText: '',
        subtitleText: '',
        wordTimestamps: [] as CineStudioSceneClip['wordTimestamps'],
        keepOriginalDialogue: true,
        originalVolume: 1.0,
        focalPanRatio: 0.5,
        audioPeakScore: 0.8,
      };
      return [
        ...(includeIntro
          ? [{ ...stubBase, id: introSceneId, keepOriginalDialogue: false }]
          : []),
        ...cutSceneIds.map((id, idx) => ({
          ...stubBase,
          id,
          sourceStartSec: Number.isFinite(mergedCuts[idx]?.startSec) ? Math.max(0, mergedCuts[idx].startSec) : 0,
          sourceDurationSec: Math.max(
            2.2,
            (mergedCuts[idx]?.endSec || 0) - (mergedCuts[idx]?.startSec || 0)
          ),
        })),
      ];
    };

    if (introWillTry) {
      const rawIntroEmotion = opts.clip.introNarrator?.emotion;
      const introEmotion: CineStudioEmotion =
        rawIntroEmotion === 'action' || rawIntroEmotion === 'twist' || rawIntroEmotion === 'climax'
          ? 'urgency'
          : rawIntroEmotion || 'intrigue';
      const tts = await synthesizeNarrationWithTimestamps({
        text: rawIntroText,
        voiceId: opts.project.voiceId,
        voiceProvider: opts.project.voiceProvider,
        voiceRate: opts.project.voiceRate || 1.1,
        emotion: introEmotion,
        preferLang: opts.project.preferLang,
        customPronunciationDict: opts.project.customPronunciationDict,
        outputDir: clipWorkDir,
        fileStem: `${safeId}_intro_tts`,
        signal: opts.signal,
      }).catch(() => null);

      if (tts?.ok && tts.audioPath) {
        // Keep narrator micro-intro tight (no 1.8s floor causing dead silence before cut 1)
        const introDur = Math.max(1.0, Math.min(3.5, tts.durationSec + 0.05));
        const introScene: CineStudioSceneClip = {
          id: introSceneId,
          partIndex: 0,
          actTitle: '',
          beatLabel: opts.clip.hookTitle ? undefined : opts.project.preferLang === 'EN' ? 'The Hook' : 'El gancho',
          sourceStartSec: Math.max(0, firstCut.startSec),
          sourceDurationSec: introDur,
          trimInSec: 0,
          trimOutSec: 0,
          speed: 1.0,
          transition: 'cut',
          narrationText: rawIntroText,
          narrationAudioFile: tts.audioPath,
          narrationDurationSec: tts.durationSec,
          narrationDelaySec: 0,
          minRenderedDurationSec: introDur,
          wordTimestamps: tts.wordTimestamps,
          subtitleText: rawIntroText,
          keepOriginalDialogue: false,
          originalVolume: 0.05,
          focalPanRatio: 0.5,
          audioPeakScore: 0.8,
          sceneSummary: opts.clip.hookTitle || opts.clip.title,
          cameraCue: 'slow_zoom_in',
          focus: firstCut.focus,
        };
        const introOut = path.join(clipWorkDir, `${safeId}_intro.mp4`);
        const introRes = await renderCineStudioSceneClip({
          sourceUrl: opts.sourceUrl,
          headersArgs: opts.headersArgs,
          hlsTimeline: opts.hlsTimeline,
          scene: introScene,
          project: { ...virtualProject, scenes: buildViralSceneSkeleton(true) },
          workDir: clipWorkDir,
          outputPath: introOut,
          ffmpegThreads: opts.ffmpegThreads,
          hookTitleOverride: opts.clip.hookTitle,
          hlsSegmentCache: opts.hlsSegmentCache,
          sourceSpecCache: opts.sourceSpecCache,
          sourceCropCache: opts.sourceCropCache,
          signal: opts.signal,
        });
        if (introRes.ok && fs.existsSync(introOut)) {
          renderedSegments.push(introOut);
          clipRangesSec.push({
            startSec: timelineCursorSec,
            endSec: timelineCursorSec + introRes.durationSec,
            isClipDialogue: false,
          });
          timelineCursorSec += introRes.durationSec;
          hasRenderedIntro = true;
        }
      }
    }

    // Render merged continuous cuts with Whisper HTTP / SRT karaoke alignment and persistent advancing HUD dots
    let hookCardRendered = hasRenderedIntro;
    let skippedCutsCount = 0;
    const warnings: string[] = [];
    const cutsProjectScenes = buildViralSceneSkeleton(hasRenderedIntro);
    for (let idx = 0; idx < mergedCuts.length; idx += 1) {
      if (opts.signal?.aborted) break;
      const cut = mergedCuts[idx];
      const safeRawStart = Number.isFinite(cut.startSec) ? Math.max(0, cut.startSec) : 0;
      const safeRawEnd =
        Number.isFinite(cut.endSec) && cut.endSec > safeRawStart + 1.0
          ? cut.endSec
          : safeRawStart + 8.0;
      const snapped = snapClipWindowToSrtCues({
        startSec: safeRawStart,
        endSec: safeRawEnd,
        cues: opts.dialogueCues,
        sourceDurationSec: opts.project.analysis?.sourceDurationSec,
      });
      let cutStartSec = snapped.startSec;
      let cutEndSec = snapped.endSec;
      const isLocalSourceFile =
        Boolean(opts.sourceUrl) &&
        !/^https?:\/\//i.test(opts.sourceUrl) &&
        fs.existsSync(opts.sourceUrl);
      if (isLocalSourceFile && !opts.signal?.aborted) {
        const [startValley, endValley] = await Promise.all([
          snapClipBoundaryToSilenceValley({
            videoUrl: opts.sourceUrl,
            targetSec: cutStartSec,
            searchRadiusSec: 0.28,
            signal: opts.signal,
          }),
          snapClipBoundaryToSilenceValley({
            videoUrl: opts.sourceUrl,
            targetSec: cutEndSec,
            searchRadiusSec: 0.28,
            signal: opts.signal,
          }),
        ]);
        // Never let silence-valley snapping shrink inward into spoken syllables when SRT already snapped outward
        const safeStart = snapped.snapped
          ? Math.min(snapped.startSec + 0.04, startValley.snappedSec)
          : startValley.snappedSec;
        const safeEnd = snapped.snapped
          ? Math.max(snapped.endSec - 0.04, endValley.snappedSec)
          : endValley.snappedSec;
        if (safeEnd > safeStart + 1.8) {
          cutStartSec = Number(Math.max(0, safeStart).toFixed(3));
          cutEndSec = Number(safeEnd.toFixed(3));
        }
      }
      const cutDur = Math.max(2.2, Math.min(45, cutEndSec - cutStartSec));
      const cutSceneId = cutSceneIds[idx];
      const rawDlg = cut.dialogue || '';
      const cutDialogue = isMeaningfulSubtitleText(rawDlg) ? rawDlg.trim() : '';
      const rawRate = cut.playbackRate ?? opts.project.clipPlaybackRate ?? 1.04;
      const safeCutSpeed = Number.isFinite(rawRate) ? Math.max(0.75, Math.min(1.5, rawRate)) : 1.04;
      const wantsHookCard = !hookCardRendered;
      const effectiveCameraCue =
        cut.camera && cut.camera !== 'static'
          ? cut.camera
          : cutDur >= 4.0
            ? 'slow_zoom_in'
            : 'static';
      const cutScene: CineStudioSceneClip = {
        id: cutSceneId,
        partIndex: 0,
        actTitle: opts.clip.title || '',
        sourceStartSec: cutStartSec,
        sourceDurationSec: cutDur,
        trimInSec: 0,
        trimOutSec: 0,
        speed: safeCutSpeed,
        transition: 'cut',
        narrationText: '',
        subtitleText: cutDialogue,
        dialogueLine: cutDialogue,
        wordTimestamps: [],
        keepOriginalDialogue: true,
        originalVolume: 1.0,
        focalPanRatio: cut.focus?.x ?? 0.5,
        audioPeakScore: 0.85,
        sceneSummary: cutDialogue || opts.clip.title,
        cameraCue: effectiveCameraCue,
        focus: cut.focus,
      };
      const cutOut = path.join(clipWorkDir, `${safeId}_cut_${idx}.mp4`);
      try {
        const res = await renderCineStudioSceneClip({
          sourceUrl: opts.sourceUrl,
          headersArgs: opts.headersArgs,
          hlsTimeline: opts.hlsTimeline,
          scene: cutScene,
          project: { ...virtualProject, scenes: cutsProjectScenes },
          workDir: clipWorkDir,
          outputPath: cutOut,
          ffmpegThreads: opts.ffmpegThreads,
          dialogueCues: opts.dialogueCues,
          hookTitleOverride: wantsHookCard ? opts.clip.hookTitle : undefined,
          skipHookCard: !wantsHookCard,
          hlsSegmentCache: opts.hlsSegmentCache,
          sourceSpecCache: opts.sourceSpecCache,
          sourceCropCache: opts.sourceCropCache,
          signal: opts.signal,
        });
        if (res.ok && fs.existsSync(cutOut)) {
          renderedSegments.push(cutOut);
          if (wantsHookCard) hookCardRendered = true;
          if (res.captionSource) captionSources.add(res.captionSource);
          clipRangesSec.push({
            startSec: timelineCursorSec,
            endSec: timelineCursorSec + res.durationSec,
            isClipDialogue: true,
          });
          timelineCursorSec += res.durationSec;
        } else {
          skippedCutsCount += 1;
          const reason = res.errorReason || 'cut_render_failed';
          warnings.push(`Cut #${idx + 1} skipped (${reason})`);
          logger.warn(
            { clipId: safeId, cutIdx: idx, reason },
            'cinestudio_viral_clip_cut_skipped'
          );
        }
      } catch (cutErr) {
        skippedCutsCount += 1;
        const reason = (cutErr as Error)?.message || 'cut_render_error';
        warnings.push(`Cut #${idx + 1} failed (${reason})`);
        logger.warn(
          { clipId: safeId, cutIdx: idx, err: reason },
          'cinestudio_viral_clip_cut_failed'
        );
      }
    }

    if (renderedSegments.length === 0) {
      return {
        ok: false,
        durationSec: 0,
        sizeBytes: 0,
        width: 0,
        height: 0,
        ...(skippedCutsCount > 0 ? { skippedCutsCount } : {}),
        ...(warnings.length > 0 ? { warnings } : {}),
        errorReason: 'no_rendered_cuts',
      };
    }

    // Generate adaptive music bed & mix with SFX and -14 LUFS loudness normalization
    let musicBedPath: string | null = null;
    if (opts.project.musicMood && opts.project.musicMood !== 'none' && timelineCursorSec >= 2) {
      const candidateMusic = path.join(clipWorkDir, `${safeId}_music.m4a`);
      const musicOk = await generateAdaptiveMusicBed({
        mood: opts.project.musicMood,
        durationSec: Math.max(4, timelineCursorSec + 2),
        outputPath: candidateMusic,
        signal: opts.signal,
      }).catch(() => false);
      if (musicOk) musicBedPath = candidateMusic;
    }

    // Inject curated intro hook SFX at t=0 when enabled and a hook sound is selected
    const sfxEvents: CineStudioConcatSfxEvent[] = [];
    if (opts.project.sfxEnabled === true) {
      const resolvedHookId = normalizeHookSoundId(opts.project.hookSoundId, DEFAULT_HOOK_SOUND_ID);
      if (resolvedHookId !== 'none') {
        sfxEvents.push({
          kind: 'hook_sound',
          hookSoundId: resolvedHookId,
          atSec: 0,
          volume: opts.project.sfxVolume ?? 0.42,
        });
      }
    }

    const qProf = CINESTUDIO_V3_EXPORT_PROFILES[opts.project.exportQualityProfile || 'balanced'];
    await concatNormalizedClipsWithMusicAndChapters({
      clipPaths: renderedSegments,
      outputPath: opts.outputPath,
      workDir: clipWorkDir,
      musicBedPath,
      musicVolume: opts.project.musicVolume ?? 0.22,
      normalizeLoudness: { targetLufs: -14, truePeakDb: -1.0 },
      audioBitrateKbps: qProf.audioBitrateKbps,
      endingMode: 'cliffhanger_cut',
      sfxEvents,
      sfxVolume: opts.project.sfxVolume ?? 0.42,
      clipRangesSec,
      signal: opts.signal,
    });

    const integrity = await verifyRenderedMp4Integrity(opts.outputPath, 1.5);
    return {
      ok: integrity.ok,
      durationSec: integrity.durationSec,
      sizeBytes: integrity.sizeBytes,
      width: integrity.spec?.width || 720,
      height: integrity.spec?.height || 1280,
      ...(captionSources.size > 0 ? { captionSources: Array.from(captionSources) } : {}),
      ...(skippedCutsCount > 0 ? { skippedCutsCount } : {}),
      ...(warnings.length > 0 ? { warnings } : {}),
      ...(integrity.reason ? { errorReason: integrity.reason } : {}),
    };
  } finally {
    await fs.promises.rm(clipWorkDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Extracts the sharpest bright frame from a rendered part MP4 and burns a crisp 9:16 TikTok cover PNG
 * with the part Hook Title + PARTE X / N badge.
 */
export async function extractCoverFrameWithBannerPng(opts: {
  mp4Path: string;
  outputPngPath: string;
  hookTitle: string;
  partNumber: number;
  totalParts: number;
  preferLang?: string;
  signal?: AbortSignal;
}): Promise<boolean> {
  if (!fs.existsSync(opts.mp4Path)) {
    if (!process.env.PIXABAY_API_KEY?.trim()) return false;
    try {
      const { searchPixabayMedia } = await import('./cineStudioFreeMedia.ts');
      const hits = await searchPixabayMedia({ query: opts.hookTitle || 'cinematic movie still', kind: 'image', signal: opts.signal });
      const imageUrl = hits[0]?.url;
      if (!imageUrl) return false;
      const imageRes = await fetch(imageUrl, {
        signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(8_000)]) : AbortSignal.timeout(8_000),
      });
      if (!imageRes.ok) return false;
      const imagePath = opts.outputPngPath + '.pixabay.jpg';
      await fs.promises.writeFile(imagePath, Buffer.from(await imageRes.arrayBuffer()));
      await runFfmpegClipRender(
        ['-y', '-i', imagePath, '-vf', 'scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280', opts.outputPngPath],
        8_000,
        { signal: opts.signal }
      );
      await fs.promises.rm(imagePath, { force: true }).catch(() => {});
      return fs.existsSync(opts.outputPngPath) && fs.statSync(opts.outputPngPath).size > 2048;
    } catch {
      return false;
    }
  }
  const dur = (await probeClipDurationSec(opts.mp4Path).catch(() => null)) || 12;
  const spec = await probeClipVideoSpec(opts.mp4Path).catch(() => null);
  const w = spec?.width || 720;
  const h = spec?.height || 1280;

  const candidates = [0.45, 1.1, 1.9, Math.min(dur * 0.25, 6), Math.min(dur * 0.45, 12)]
    .map((t) => Number(Math.max(0.15, Math.min(Math.max(0.3, dur - 0.3), t)).toFixed(2)));
  let bestSeek = candidates[0];
  let bestScore = -1;
  for (const cand of candidates) {
    const health = await probeSceneFrameHealth(opts.mp4Path, cand).catch(() => ({
      yavg: null,
      ydif: null,
    }));
    const yavg = health.yavg ?? 0;
    if (yavg >= 42) {
      bestSeek = cand;
      break;
    }
    if (yavg > bestScore) {
      bestScore = yavg;
      bestSeek = cand;
    }
  }

  const isEn = String(opts.preferLang || '').toUpperCase() === 'EN';
  const badgeText = isEn
    ? `PART ${opts.partNumber} / ${opts.totalParts}`
    : `PARTE ${opts.partNumber} / ${opts.totalParts}`;
  const cleanHook = sanitizeClipText((opts.hookTitle || badgeText).toUpperCase(), 54);
  const words = cleanHook.split(/\s+/).filter(Boolean);
  const line1: string[] = [];
  const line2: string[] = [];
  for (const word of words) {
    if (line2.length === 0 && (line1.length === 0 || line1.join(' ').length + 1 + word.length <= 22)) {
      line1.push(word);
    } else if (line2.join(' ').length + 1 + word.length <= 24) {
      line2.push(word);
    }
  }
  const hookLines = [line1.join(' '), line2.join(' ')].filter(Boolean);

  const fontPx = h >= 1080 ? 38 : 26;
  const badgeFontPx = h >= 1080 ? 28 : 20;
  const drawFilters: string[] = [
    `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1`,
    buildDrawtextFilter({
      text: badgeText,
      x: '(w-text_w)/2',
      y: Math.round(h * 0.08),
      fontsize: badgeFontPx,
      fontcolor: '#FFD600@0.98',
      bold: true,
      box: true,
      boxcolor: 'black@0.82',
      boxborderw: h >= 1080 ? 14 : 9,
      shadowcolor: 'black@0.9',
      shadowx: 1,
      shadowy: 1,
    }),
  ];
  const baseHookY = Math.round(h * 0.22);
  hookLines.forEach((ln, idx) => {
    drawFilters.push(
      buildDrawtextFilter({
        text: ln,
        x: '(w-text_w)/2',
        y: baseHookY + idx * Math.round(fontPx * 1.48),
        fontsize: fontPx,
        fontcolor: 'white@0.99',
        bold: true,
        box: true,
        boxcolor: 'black@0.84',
        boxborderw: h >= 1080 ? 16 : 10,
        shadowcolor: 'black@0.92',
        shadowx: 2,
        shadowy: 2,
      })
    );
  });

  try {
    await runFfmpegClipRenderWithTextFallback(
      [
        '-y',
        '-ss',
        bestSeek.toFixed(2),
        '-i',
        opts.mp4Path,
        '-vframes',
        '1',
        '-vf',
        drawFilters.join(','),
        '-f',
        'image2',
        opts.outputPngPath,
      ],
      10_000,
      { signal: opts.signal }
    );
    return fs.existsSync(opts.outputPngPath) && fs.statSync(opts.outputPngPath).size > 2048;
  } catch {
    return false;
  }
}

export async function applyAiCopilotEditToProject(opts: {
  project: CineStudioProject;
  instruction: string;
}): Promise<{
  updatedProject: CineStudioProject;
  summary: string;
}> {
  const instr = String(opts.instruction || '').trim();
  const low = instr.toLowerCase();
  let next: CineStudioProject = structuredClone(opts.project);
  const changes: string[] = [];

  // Local editing commands
  if (/tiktok|reels|shorts|vertical|9:16|9\/16|90\s*s|f[aá]brica|viral/i.test(low)) {
    next.aspectRatio = '9:16';
    next.reframeMode = 'cinematic_hybrid';
    next.subtitlePreset = 'viral_karaoke';
    next.viralFactoryMode = true;
    next.partBannerStyle = 'top_bar_part_badge';
    next.cliffhangerOutroBadge = true;
    next.introCardEnabled = false;
    if (!next.viralAudioMode) {
      next.viralAudioMode = next.narrationEnabled ? 'interleaved_hybrid' : 'original_only';
    }
    changes.push('Fábrica TikTok Viral 9:16 activada (Banner PARTE X + Subtítulos Dinámicos + Cliffhanger)');
  }
  if (/16:9|youtube|horizontal|tv|1080p|full\s*hd/i.test(low)) {
    next.aspectRatio = '16:9';
    next.resolution = '1080p';
    changes.push('Formato ajustado a 16:9 Full HD 1080p');
  }
  if (/sin\s*spoiler|anti.?spoiler|quita.*final/i.test(low)) {
    next.spoilerFree = true;
    const maxSec = Math.round((next.analysis?.sourceDurationSec || 5400) * 0.68);
    const safePool = next.candidatePool.filter((c) => c.startSec <= maxSec);
    next.scenes = next.scenes.filter((s) => s.sourceStartSec <= maxSec);
    if (next.scenes.length === 0 && safePool.length > 0) {
      const c = safePool[0];
      next.scenes.push({
        id: `sc_${Date.now()}`,
        partIndex: 0,
        actTitle: 'PARTE 1 · Inicio',
        sourceStartSec: c.startSec,
        sourceDurationSec: c.durationSec,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        transition: 'crossfade',
        narrationText: `Arranque de ${next.title} sin desvelar el desenlace.`,
        wordTimestamps: estimateWordTimestampsProportional(`Arranque de ${next.title} (sin spoilers)`, c.durationSec),
        subtitleText: `Arranque de ${next.title} (sin spoilers)`,
        keepOriginalDialogue: true,
        originalVolume: 1,
        focalPanRatio: c.focalPanRatio,
        thumbnailDataUrl: c.thumbnailDataUrl,
        audioPeakScore: c.audioPeakScore,
        sceneSummary: 'Inicio seguro',
      });
    }
    changes.push('Escenas filtradas estrictamente al 68% sin spoilers');
  }
  if (/tenso|oscuro|thriller|suspense|miedo/i.test(low)) {
    next.colorGrade = 'dark_thriller';
    next.musicMood = 'dark_tension';
    changes.push('Etalonaje Thriller Oscuro + Tensión activados');
  }
  if (/épico|epico|accion|acción|rápido|rapido|dinámico/i.test(low)) {
    next.colorGrade = 'vibrant_hdr';
    next.scenes = next.scenes.map((s) => ({ ...s, speed: 1.05 }));
    changes.push('Ritmo acelerado + Color HDR');
  }
  if (/anti.?copyright|espejo|zoom/i.test(low)) {
    next.antiCopyrightConfig = {
      dynamicZoom: true,
      subtleSpeedBoost: true,
      horizontalFlip: /espejo|flip/i.test(low),
    };
    changes.push('Escudo Anti-Copyright TikTok activado');
  }
  if (/sin\s*narrador|solo\s*escenas|original|sin\s*voz/i.test(low)) {
    next.narrationEnabled = false;
    next.narrativeStyle = 'no_narrator';
    next.scenes = next.scenes.map((s) => ({ ...s, keepOriginalDialogue: true, originalVolume: 1 }));
    changes.push('Narrador desactivado · Diálogo original al 100%');
  }

  if (next.scenes.length > 0) {
    next.aiEngineMeta = {
      engine: 'deterministic',
      model: 'deterministic-nle',
      fallbackUsed: false,
      lastAction: 'copilot',
      durationMs: 0,
      updatedAt: Date.now(),
    };
  }

  next.updatedAt = Date.now();
  return {
    updatedProject: next,
    summary: changes.length > 0 ? changes.join(' · ') : 'Edición aplicada al proyecto',
  };
}
