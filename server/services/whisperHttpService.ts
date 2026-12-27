import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { ENV } from '../config/env.ts';
import { FFMPEG_BIN, FFPROBE_BIN } from '../routes/proxies/proxyUtils.ts';
import { logger } from '../utils/logger.ts';
import type { CineStudioWordTimestamp } from '../../shared/cineStudioTypes.ts';

export type WhisperHttpJobStatus =
  | 'queued'
  | 'extracting_audio'
  | 'transcribing'
  | 'completed'
  | 'fallback_srt'
  | 'failed'
  | 'cancelled';

export interface WhisperHttpConfig {
  enabled: boolean;
  provider: 'http' | 'local' | 'auto';
  baseUrl: string;
  endpoint: string;
  model: string;
  language: string;
  timeoutMs: number;
  maxConcurrent: number;
  responseFormat: string;
  fallback: 'srt' | 'none';
  configError: string | null;
}

export interface WhisperHttpWordRaw {
  word?: string;
  text?: string;
  start?: number;
  end?: number;
  t_dtw?: number;
  probability?: number;
}

export interface WhisperHttpSegmentRaw {
  id?: number;
  start?: number;
  end?: number;
  text?: string;
  no_speech_prob?: number;
  words?: WhisperHttpWordRaw[];
}

export interface WhisperHttpVerboseResponse {
  task?: string;
  language?: string;
  duration?: number;
  text?: string;
  segments?: WhisperHttpSegmentRaw[];
  detected_language?: string;
  detected_language_probability?: number;
}

export interface WhisperHttpHealthStatus {
  configured: boolean;
  enabled: boolean;
  reachable: boolean;
  provider: 'http' | 'local' | 'auto';
  model: string;
  language: string;
  endpoint: string;
  timeoutMs: number;
  maxConcurrent: number;
  fallback: 'srt' | 'none';
  baseUrlHost: string | null;
  checkedAt: number;
  latencyMs: number | null;
  errorReason: string | null;
}

export interface WhisperHttpJobRecord {
  id: string;
  label: string;
  status: WhisperHttpJobStatus;
  language: string;
  model: string;
  cacheHit: boolean;
  fallbackUsed: boolean;
  fallbackReason?: string;
  detectedLanguage?: string;
  detectedLanguageProbability?: number;
  wordCount?: number;
  lowConfidenceCount?: number;
  durationSec?: number;
  warnings?: string[];
  error?: string;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
}

export interface WhisperQueueSnapshot {
  maxConcurrent: number;
  activeCount: number;
  queuedCount: number;
  cacheHits: number;
  cacheMisses: number;
  jobs: WhisperHttpJobRecord[];
}

export interface ParsedWhisperHttpResult {
  text: string;
  words: CineStudioWordTimestamp[];
  detectedLanguage?: string;
  detectedLanguageProbability?: number;
  durationSec?: number;
  lowConfidenceCount: number;
  anomalyCount: number;
  warnings: string[];
}

export interface WhisperHttpTranscriptionResult extends ParsedWhisperHttpResult {
  ok: boolean;
  cacheHit: boolean;
  jobId: string;
  audioSha256: string;
  model: string;
  languageRequested: string;
  latencyMs: number;
  errorReason?: string;
}

const MAX_SINGLE_WORD_DURATION_SEC = 1.6;
const LOW_PROBABILITY_THRESHOLD = 0.25;
const DROP_PROBABILITY_THRESHOLD = 0.025;
const HEALTH_OK_TTL_MS = 15_000;
const HEALTH_FAIL_TTL_MS = 5_000;
const MAX_STORED_JOBS = 30;
const MAX_CACHE_ENTRIES = 120;

const WHISPER_HTTP_HALLUCINATION_PATTERNS = [
  /^\[.*\]$/,
  /^\(.*\)$/,
  /^♪+$/,
  /subt[ií]tulos?\s+(realizados|creados|hechos)\s+por/i,
  /amara\.org/i,
  /central\s+enter\s+m[eé]xico/i,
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

const NON_MEANINGFUL_TEXT_RE = /^[\s.,…!?;:¡¿\-–—_"'\(\)\[\]♪♫★☆*]+$/;

function parseBooleanEnv(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(raw.trim().toLowerCase());
}

const DEFAULT_INTERNAL_WHISPER_URL = 'http://cinestudio-whisper:8080';

/**
 * Reads Whisper HTTP configuration strictly from server-side environment variables.
 * Never accepts arbitrary user-supplied URLs to prevent outbound request abuse.
 * In non-test runtimes, if neither WHISPER_ENABLED nor WHISPER_BASE_URL is explicitly set,
 * auto-probes the private Docker network default (http://cinestudio-whisper:8080).
 */
export function getWhisperHttpConfig(): WhisperHttpConfig {
  const isTestRuntime = Boolean(process.env.VITEST) || process.env.NODE_ENV === 'test';
  const explicitEnabledRaw = process.env.WHISPER_ENABLED;
  const rawBaseUrlEnv = String(process.env.WHISPER_BASE_URL ?? ENV.whisperBaseUrl ?? '')
    .trim()
    .replace(/\/+$/, '');
  const autoDiscoverDefault =
    !isTestRuntime &&
    (explicitEnabledRaw === undefined || explicitEnabledRaw.trim() === '') &&
    !rawBaseUrlEnv;
  const enabled = autoDiscoverDefault
    ? true
    : parseBooleanEnv(explicitEnabledRaw, ENV.whisperEnabled);
  const rawProvider = String(process.env.WHISPER_PROVIDER || ENV.whisperProvider || 'http')
    .trim()
    .toLowerCase();
  const provider: 'http' | 'local' | 'auto' =
    rawProvider === 'local' || rawProvider === 'auto' ? rawProvider : 'http';
  const rawBaseUrl = rawBaseUrlEnv || (autoDiscoverDefault ? DEFAULT_INTERNAL_WHISPER_URL : '');
  const rawEndpoint = String(process.env.WHISPER_ENDPOINT || ENV.whisperEndpoint || '/inference').trim();
  const endpoint = rawEndpoint.startsWith('/') ? rawEndpoint : `/${rawEndpoint}`;
  const rawModelEnv = String(process.env.WHISPER_MODEL || ENV.whisperModel || '').trim();
  const model = rawModelEnv || (autoDiscoverDefault ? 'base-q5_1' : 'small');
  const language =
    String(process.env.WHISPER_LANGUAGE || ENV.whisperLanguage || 'es').trim().toLowerCase() || 'es';
  const timeoutMs = Math.max(
    5_000,
    Math.min(600_000, Number(process.env.WHISPER_TIMEOUT_MS) || ENV.whisperTimeoutMs || 300_000)
  );
  const maxConcurrent = Math.max(
    1,
    Math.min(4, Number(process.env.WHISPER_MAX_CONCURRENT) || ENV.whisperMaxConcurrent || 1)
  );
  const responseFormat =
    String(process.env.WHISPER_RESPONSE_FORMAT || ENV.whisperResponseFormat || 'verbose_json').trim() ||
    'verbose_json';
  const fallbackRaw = String(process.env.WHISPER_FALLBACK || ENV.whisperFallback || 'srt')
    .trim()
    .toLowerCase();
  const fallback: 'srt' | 'none' = fallbackRaw === 'none' ? 'none' : 'srt';

  let baseUrl = '';
  let configError: string | null = null;
  if (rawBaseUrl) {
    try {
      const parsed = new URL(rawBaseUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        configError = 'WHISPER_BASE_URL debe usar http:// o https://.';
      } else {
        baseUrl = parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, ''));
      }
    } catch {
      configError = 'WHISPER_BASE_URL no es una URL válida.';
    }
  } else if (enabled && provider !== 'local') {
    configError = 'WHISPER_BASE_URL no está configurada.';
  }

  return {
    enabled,
    provider,
    baseUrl,
    endpoint,
    model,
    language,
    timeoutMs,
    maxConcurrent,
    responseFormat,
    fallback,
    configError,
  };
}

export function isMeaningfulSubtitleText(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (NON_MEANINGFUL_TEXT_RE.test(trimmed)) return false;
  for (const pat of WHISPER_HTTP_HALLUCINATION_PATTERNS) {
    if (pat.test(trimmed)) return false;
  }
  return /[a-zA-Z0-9áéíóúüñÁÉÍÓÚÜÑ]/.test(trimmed);
}

function sanitizeWhisperTokenText(raw: string): string {
  return raw
    .replace(/<[^>]{1,64}>/g, '')
    .replace(/\{\\[^}]{1,48}\}/g, '')
    .replace(/[\[(]_?(?:TT|BEG|EOT|BLANK_AUDIO|MUSIC|SILENCE|APPLAUSE|M[UÚ]SICA|RISAS|APLAUSOS|SILENCIO|LAUGHTER|SOUND|SFX)[^\]\)]*[\])]/gi, '')
    .replace(/[♪♫]+/g, '')
    .replace(/\r?\n+/g, ' ')
    .trim();
}

export function secToMs(sec: number): number {
  return Math.max(0, Math.round(sec * 1000));
}

function withMsFields(word: CineStudioWordTimestamp): CineStudioWordTimestamp {
  return {
    ...word,
    startMs: secToMs(word.startSec),
    endMs: secToMs(word.endSec),
  };
}

export function normalizeWhisperLanguageCode(raw?: string): string {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean || clean === 'auto' || clean === 'vose') return 'auto';
  if (clean.startsWith('es') || clean.startsWith('lat')) return 'es';
  if (clean.startsWith('en')) return 'en';
  if (clean.startsWith('fr')) return 'fr';
  if (clean.startsWith('pt')) return 'pt';
  if (clean.startsWith('it')) return 'it';
  if (clean.startsWith('de')) return 'de';
  if (/^[a-z]{2}$/.test(clean)) return clean;
  return 'auto';
}

export function mergeWhisperPunctuationWords(
  words: readonly CineStudioWordTimestamp[]
): CineStudioWordTimestamp[] {
  const out: CineStudioWordTimestamp[] = [];
  let pendingLeading = '';
  let pendingLeadingStartSec: number | null = null;

  for (const w of words) {
    const text = w.text.trim();
    if (!text) continue;

    // Leading punctuation (¿, ¡, opening quotes/parens) attaches to the next word.
    if (/^[¿¡"'(\[]+$/.test(text)) {
      if (pendingLeadingStartSec === null) pendingLeadingStartSec = w.startSec;
      pendingLeading += text;
      continue;
    }
    // Closing punctuation (.,!?;:…) attaches to the previous word — never standalone.
    if (/^[.,!?;:…)"'\]]+$/.test(text)) {
      const prev = out[out.length - 1];
      if (prev) {
        prev.text = `${prev.text}${text}`;
        prev.endSec = Math.max(prev.endSec, w.endSec);
        prev.endMs = secToMs(prev.endSec);
      }
      continue;
    }
    // Drop pure symbols/dashes left over without spoken letters/digits.
    if (NON_MEANINGFUL_TEXT_RE.test(text)) {
      continue;
    }

    const startSec =
      pendingLeadingStartSec !== null &&
      w.startSec - pendingLeadingStartSec >= 0 &&
      w.startSec - pendingLeadingStartSec <= 0.3
        ? pendingLeadingStartSec
        : w.startSec;

    out.push(
      withMsFields({
        text: `${pendingLeading}${text}`,
        startSec,
        endSec: w.endSec,
        ...(typeof w.probability === 'number' ? { probability: w.probability } : {}),
        ...(w.lowConfidence ? { lowConfidence: true } : {}),
      })
    );
    pendingLeading = '';
    pendingLeadingStartSec = null;
  }

  return out;
}

/**
 * Parses the real `verbose_json` contract returned by `cinestudio-whisper` (`POST /inference`).
 * - Timestamps `start` / `end` are in seconds and converted cleanly to both seconds and ms.
 * - `t_dtw === -1` is normal (means DTW alignment unavailable) and is NEVER treated as an error.
 * - Sub-word tokens without a leading space are merged into the active word.
 * - Punctuation is glued onto adjacent words and never emitted as standalone cues.
 * - Detects anomalous timestamps and low-probability words without inventing text or timings.
 */
export function parseWhisperHttpVerboseJson(
  payload: unknown,
  opts: {
    clipDurSec?: number;
    playbackRate?: number;
    timelineOffsetSec?: number;
  } = {}
): ParsedWhisperHttpResult {
  const rate =
    typeof opts.playbackRate === 'number' && Number.isFinite(opts.playbackRate) && opts.playbackRate > 0.25
      ? opts.playbackRate
      : 1.0;
  const offsetSec =
    typeof opts.timelineOffsetSec === 'number' && Number.isFinite(opts.timelineOffsetSec)
      ? opts.timelineOffsetSec
      : 0;
  const maxDur =
    typeof opts.clipDurSec === 'number' && Number.isFinite(opts.clipDurSec) && opts.clipDurSec > 0.2
      ? opts.clipDurSec
      : Infinity;

  const warnings: string[] = [];
  let anomalyCount = 0;
  let lowConfidenceCount = 0;

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {
      text: '',
      words: [],
      lowConfidenceCount: 0,
      anomalyCount: 1,
      warnings: ['Respuesta verbose_json vacía o inválida.'],
    };
  }

  const data = payload as WhisperHttpVerboseResponse;
  const detectedLanguage =
    typeof data.detected_language === 'string' && data.detected_language.trim()
      ? data.detected_language.trim()
      : typeof data.language === 'string' && data.language.trim()
        ? data.language.trim()
        : undefined;
  const detectedLanguageProbability =
    typeof data.detected_language_probability === 'number' && Number.isFinite(data.detected_language_probability)
      ? Number(data.detected_language_probability.toFixed(4))
      : undefined;
  const durationSec =
    typeof data.duration === 'number' && Number.isFinite(data.duration) && data.duration > 0
      ? Number(data.duration.toFixed(3))
      : undefined;

  const segments = Array.isArray(data.segments) ? data.segments : [];
  const rawWords: CineStudioWordTimestamp[] = [];

  for (const seg of segments) {
    if (!seg || typeof seg !== 'object') continue;
    const noSpeechProb =
      typeof seg.no_speech_prob === 'number' && Number.isFinite(seg.no_speech_prob)
        ? seg.no_speech_prob
        : 0;
    const segTextClean = sanitizeWhisperTokenText(String(seg.text || ''));
    if (noSpeechProb >= 0.82 && (!segTextClean || segTextClean.split(/\s+/).length <= 3)) continue;
    if (!segTextClean || !isMeaningfulSubtitleText(segTextClean)) continue;

    const segWords = Array.isArray(seg.words) ? seg.words : [];
    if (segWords.length > 0) {
      let currentWord = '';
      let wordStartSec: number | null = null;
      let wordEndSec = 0;
      let minProb: number | null = null;
      let sawLowProb = false;

      const flush = (): void => {
        const cleaned = sanitizeWhisperTokenText(currentWord);
        if (!cleaned || wordStartSec === null) {
          currentWord = '';
          wordStartSec = null;
          wordEndSec = 0;
          minProb = null;
          sawLowProb = false;
          return;
        }
        const rawStart = Math.max(0, wordStartSec / rate + offsetSec);
        let rawEnd = wordEndSec / rate + offsetSec;
        if (!Number.isFinite(rawEnd) || rawEnd <= rawStart) {
          anomalyCount += 1;
          rawEnd = rawStart + 0.08;
        }
        if (rawEnd - rawStart > MAX_SINGLE_WORD_DURATION_SEC) {
          anomalyCount += 1;
          rawEnd = rawStart + MAX_SINGLE_WORD_DURATION_SEC;
        }
        if (rawStart < maxDur - 0.02) {
          const clampedStart = Number(Math.max(0, Math.min(maxDur - 0.04, rawStart)).toFixed(3));
          const clampedEnd = Number(
            Math.max(clampedStart + 0.05, Math.min(Number.isFinite(maxDur) ? maxDur - 0.01 : rawEnd, rawEnd)).toFixed(3)
          );
          if (sawLowProb) lowConfidenceCount += 1;
          rawWords.push(
            withMsFields({
              text: cleaned,
              startSec: clampedStart,
              endSec: clampedEnd,
              ...(minProb !== null ? { probability: Number(minProb.toFixed(4)) } : {}),
              ...(sawLowProb ? { lowConfidence: true } : {}),
            })
          );
        }
        currentWord = '';
        wordStartSec = null;
        wordEndSec = 0;
        minProb = null;
        sawLowProb = false;
      };

      for (const tok of segWords) {
        if (!tok || typeof tok !== 'object') continue;
        // Note: `t_dtw === -1` simply indicates DTW alignment is unavailable and is NOT an error.
        const rawTok = String(tok.word ?? tok.text ?? '');
        if (!rawTok) continue;
        const cleanedNoLeadSpace = rawTok.replace(/[♪♫]+/g, '').replace(/\r?\n+/g, ' ');
        const trimmedTok = cleanedNoLeadSpace.trim();
        if (!trimmedTok || /^(?:\.{2,}|…+)$/.test(trimmedTok)) continue;

        const prob =
          typeof tok.probability === 'number' && Number.isFinite(tok.probability)
            ? Math.max(0, Math.min(1, tok.probability))
            : null;
        if (prob !== null && prob < DROP_PROBABILITY_THRESHOLD && !/^[.,!?;:…]$/.test(trimmedTok)) {
          lowConfidenceCount += 1;
          continue;
        }

        const tokStart = typeof tok.start === 'number' && Number.isFinite(tok.start) ? tok.start : null;
        const tokEnd = typeof tok.end === 'number' && Number.isFinite(tok.end) ? tok.end : null;
        if (tokStart === null || tokStart < 0) {
          anomalyCount += 1;
          continue;
        }
        const safeTokEnd = tokEnd !== null && tokEnd > tokStart ? tokEnd : tokStart + 0.08;
        if (tokEnd === null || tokEnd < tokStart) {
          anomalyCount += 1;
        }

        const piece = cleanedNoLeadSpace.replace(/^\s+/, '');
        const isPureClosingPunct = /^[.,!?;:…)"'\]]+$/.test(piece);
        const startsNewWord = currentWord.length > 0 && /^\s/.test(cleanedNoLeadSpace);

        if (startsNewWord && !isPureClosingPunct) {
          flush();
        }
        if (wordStartSec === null) {
          wordStartSec = tokStart;
        }
        wordEndSec = Math.max(wordEndSec, safeTokEnd);
        if (prob !== null) {
          minProb = minProb === null ? prob : Math.min(minProb, prob);
          if (prob < LOW_PROBABILITY_THRESHOLD) sawLowProb = true;
        }
        currentWord += piece;
      }
      flush();
      continue;
    }

    // Segment without words[]: distribute ONLY across Whisper's real segment [start, end]
    const segStart = typeof seg.start === 'number' && Number.isFinite(seg.start) ? seg.start : null;
    const segEnd = typeof seg.end === 'number' && Number.isFinite(seg.end) ? seg.end : null;
    if (segStart === null || segEnd === null || segEnd <= segStart) {
      anomalyCount += 1;
      continue;
    }
    const tokens = segTextClean.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const mappedStart = Math.max(0, segStart / rate + offsetSec);
    const mappedEnd = Math.min(Number.isFinite(maxDur) ? maxDur - 0.01 : Infinity, segEnd / rate + offsetSec);
    if (mappedEnd <= mappedStart + 0.05) continue;
    const weights = tokens.map((t) => Math.max(2, t.replace(/[^a-zA-Z0-9áéíóúüñÁÉÍÓÚÜÑ]/g, '').length));
    const totalW = weights.reduce((a, b) => a + b, 0) || tokens.length;
    let cur = mappedStart;
    for (let i = 0; i < tokens.length; i += 1) {
      const span = ((mappedEnd - mappedStart) * weights[i]) / totalW;
      const next = i === tokens.length - 1 ? mappedEnd : Math.min(mappedEnd, cur + span);
      rawWords.push(
        withMsFields({
          text: tokens[i],
          startSec: Number(cur.toFixed(3)),
          endSec: Number(Math.max(cur + 0.05, next).toFixed(3)),
        })
      );
      cur = next;
    }
  }

  // Merge punctuation & reject non-meaningful tokens / hallucinations
  const merged = mergeWhisperPunctuationWords(rawWords).filter((w) => isMeaningfulSubtitleText(w.text));

  // Enforce monotonic ordering without inventing timestamps
  const ordered: CineStudioWordTimestamp[] = [];
  let prevEnd = 0;
  for (const w of merged) {
    let startSec = w.startSec;
    let endSec = w.endSec;
    if (startSec < prevEnd - 0.01) {
      anomalyCount += 1;
      startSec = prevEnd;
    }
    if (endSec <= startSec) {
      anomalyCount += 1;
      endSec = startSec + 0.05;
    }
    if (Number.isFinite(maxDur) && startSec >= maxDur - 0.02) break;
    if (Number.isFinite(maxDur)) {
      endSec = Math.min(maxDur - 0.01, endSec);
    }
    if (endSec <= startSec) continue;
    ordered.push(
      withMsFields({
        ...w,
        startSec: Number(startSec.toFixed(3)),
        endSec: Number(endSec.toFixed(3)),
      })
    );
    prevEnd = endSec;
  }

  if (lowConfidenceCount > 0) {
    warnings.push(`${lowConfidenceCount} palabra(s) con probabilidad baja (<0.25) marcadas para revisión.`);
  }
  if (anomalyCount > 0) {
    warnings.push(`${anomalyCount} timestamp(s) anómalo(s) normalizado(s).`);
  }

  const rebuiltText = ordered.map((w) => w.text).join(' ').trim();
  const topText =
    typeof data.text === 'string' && isMeaningfulSubtitleText(sanitizeWhisperTokenText(data.text))
      ? sanitizeWhisperTokenText(data.text)
      : rebuiltText;

  return {
    text: rebuiltText || topText,
    words: ordered,
    ...(detectedLanguage ? { detectedLanguage } : {}),
    ...(detectedLanguageProbability !== undefined ? { detectedLanguageProbability } : {}),
    ...(durationSec !== undefined ? { durationSec } : {}),
    lowConfidenceCount,
    anomalyCount,
    warnings,
  };
}

function normMatchToken(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ]/g, '');
}

/**
 * Uses the original narration script as reference text to fix Whisper spelling/homophone slips
 * while keeping Whisper's REAL audio timestamps intact (never invents timestamps).
 */
export function reconcileWhisperWordsWithReferenceText(
  whisperWords: readonly CineStudioWordTimestamp[],
  referenceText: string
): CineStudioWordTimestamp[] {
  const refTokens = sanitizeWhisperTokenText(referenceText)
    .split(/\s+/)
    .filter((t) => t.length > 0 && !NON_MEANINGFUL_TEXT_RE.test(t) && !/^[|—–]+$/.test(t));
  if (whisperWords.length === 0 || refTokens.length === 0) return [...whisperWords];

  const m = whisperWords.length;
  const n = refTokens.length;
  // Direct 1:1 replacement when word counts match closely
  if (m === n) {
    return whisperWords.map((w, idx) =>
      withMsFields({
        ...w,
        text: refTokens[idx],
      })
    );
  }

  // Only align proportionally when lengths are within a sensible ratio to avoid scrambling clips
  if (Math.abs(m - n) > Math.max(4, Math.round(n * 0.45))) {
    return [...whisperWords];
  }

  const out: CineStudioWordTimestamp[] = [];
  let j = 0;
  for (let i = 0; i < m; i += 1) {
    const w = whisperWords[i];
    const wNorm = normMatchToken(w.text);
    let matchedIdx = -1;
    const searchEnd = Math.min(n, j + 4);
    for (let k = j; k < searchEnd; k += 1) {
      if (wNorm && normMatchToken(refTokens[k]) === wNorm) {
        matchedIdx = k;
        break;
      }
    }
    if (matchedIdx !== -1) {
      out.push(withMsFields({ ...w, text: refTokens[matchedIdx] }));
      j = matchedIdx + 1;
    } else if (j < n && (w.lowConfidence || (typeof w.probability === 'number' && w.probability < 0.65))) {
      out.push(withMsFields({ ...w, text: refTokens[j] }));
      j += 1;
    } else {
      out.push(withMsFields(w));
      if (j < n) j += 1;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Health Check (cached with short TTL; never fakes availability)
// ---------------------------------------------------------------------------

let cachedHealth: WhisperHttpHealthStatus | null = null;

export function clearWhisperHttpCacheForTest(): void {
  cachedHealth = null;
  memoryTranscriptionCache.clear();
  cacheHits = 0;
  cacheMisses = 0;
  jobHistory.length = 0;
}

function getSafeBaseUrlHost(baseUrl: string): string | null {
  if (!baseUrl) return null;
  try {
    return new URL(baseUrl).host;
  } catch {
    return null;
  }
}

export async function probeWhisperHttpAvailability(opts?: {
  forceRefresh?: boolean;
}): Promise<WhisperHttpHealthStatus> {
  const cfg = getWhisperHttpConfig();
  const baseStatus: WhisperHttpHealthStatus = {
    configured: Boolean(cfg.baseUrl && !cfg.configError),
    enabled: cfg.enabled,
    reachable: false,
    provider: cfg.provider,
    model: cfg.model,
    language: cfg.language,
    endpoint: cfg.endpoint,
    timeoutMs: cfg.timeoutMs,
    maxConcurrent: cfg.maxConcurrent,
    fallback: cfg.fallback,
    baseUrlHost: getSafeBaseUrlHost(cfg.baseUrl),
    checkedAt: Date.now(),
    latencyMs: null,
    errorReason: null,
  };

  if (!cfg.enabled) {
    return { ...baseStatus, errorReason: 'WHISPER_ENABLED=false' };
  }
  if (cfg.configError || !cfg.baseUrl) {
    return { ...baseStatus, errorReason: cfg.configError || 'WHISPER_BASE_URL no configurada' };
  }

  if (!opts?.forceRefresh && cachedHealth && cachedHealth.baseUrlHost === baseStatus.baseUrlHost) {
    const ttl = cachedHealth.reachable ? HEALTH_OK_TTL_MS : HEALTH_FAIL_TTL_MS;
    if (Date.now() - cachedHealth.checkedAt < ttl) {
      return cachedHealth;
    }
  }

  const startMs = Date.now();
  const candidatePaths = ['/health', '/'];
  let lastError = 'Sin respuesta del servicio Whisper HTTP';

  for (const probePath of candidatePaths) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 2500);
    try {
      const targetUrl = new URL(probePath, `${cfg.baseUrl}/`).toString();
      const res = await fetch(targetUrl, {
        method: 'GET',
        signal: ac.signal,
        headers: { Accept: 'application/json, text/plain, */*' },
      });
      // Drain body cleanly to free socket
      await res.text().catch(() => '');
      if (res.ok || res.status === 204) {
        const result: WhisperHttpHealthStatus = {
          ...baseStatus,
          reachable: true,
          checkedAt: Date.now(),
          latencyMs: Date.now() - startMs,
          errorReason: null,
        };
        cachedHealth = result;
        return result;
      }
      lastError = `HTTP ${res.status} en ${probePath}`;
    } catch (err) {
      const msg = (err as Error)?.name === 'AbortError'
        ? 'Tiempo de espera agotado (2.5s)'
        : ((err as { cause?: { code?: string }; message?: string })?.cause?.code ||
            (err as Error)?.message ||
            'Error de conexión');
      lastError = msg;
    } finally {
      clearTimeout(timer);
    }
  }

  const failed: WhisperHttpHealthStatus = {
    ...baseStatus,
    reachable: false,
    checkedAt: Date.now(),
    latencyMs: Date.now() - startMs,
    errorReason: lastError,
  };
  cachedHealth = failed;
  return failed;
}

// ---------------------------------------------------------------------------
// SHA-256 Cache (memory + disk confined inside DATA_DIR/whisper-cache)
// ---------------------------------------------------------------------------

interface CachedTranscriptFile {
  audioSha256: string;
  language: string;
  model: string;
  responseFormat: string;
  createdAt: number;
  parsed: ParsedWhisperHttpResult;
}

const memoryTranscriptionCache = new Map<string, CachedTranscriptFile>();
let cacheHits = 0;
let cacheMisses = 0;

export function buildWhisperCacheKey(audioSha256: string, language: string, model: string): string {
  return crypto
    .createHash('sha256')
    .update(`${audioSha256}|${language.toLowerCase()}|${model.toLowerCase()}`)
    .digest('hex');
}

function getCacheDir(): string {
  const custom = String(process.env.WHISPER_CACHE_DIR || '').trim();
  return custom ? path.resolve(custom) : path.join(ENV.dataDir, 'whisper-cache');
}

function resolveSafeCachePath(cacheKey: string): string | null {
  if (!/^[a-f0-9]{64}$/.test(cacheKey)) return null;
  const dir = path.resolve(getCacheDir());
  const filePath = path.resolve(dir, `${cacheKey}.json`);
  if (!filePath.startsWith(dir + path.sep)) return null;
  return filePath;
}

async function readWhisperCache(cacheKey: string): Promise<ParsedWhisperHttpResult | null> {
  const mem = memoryTranscriptionCache.get(cacheKey);
  if (mem) {
    cacheHits += 1;
    return mem.parsed;
  }
  const filePath = resolveSafeCachePath(cacheKey);
  if (!filePath) return null;
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = await fs.promises.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as CachedTranscriptFile;
    if (parsed && parsed.parsed && Array.isArray(parsed.parsed.words)) {
      memoryTranscriptionCache.set(cacheKey, parsed);
      cacheHits += 1;
      return parsed.parsed;
    }
  } catch {
    // ignore corrupt cache entry
  }
  return null;
}

async function writeWhisperCache(entry: CachedTranscriptFile, cacheKey: string): Promise<void> {
  memoryTranscriptionCache.set(cacheKey, entry);
  if (memoryTranscriptionCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = memoryTranscriptionCache.keys().next().value;
    if (oldestKey) memoryTranscriptionCache.delete(oldestKey);
  }
  const filePath = resolveSafeCachePath(cacheKey);
  if (!filePath) return;
  try {
    await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
    await fs.promises.writeFile(filePath, JSON.stringify(entry), 'utf8');
  } catch {
    // non-fatal disk cache write failure
  }
}

// ---------------------------------------------------------------------------
// Centralized Concurrency-Limited Job Queue (default 1 concurrent)
// ---------------------------------------------------------------------------

const jobHistory: WhisperHttpJobRecord[] = [];
let activeJobsCount = 0;
const pendingQueue: Array<() => void> = [];

function recordJob(job: WhisperHttpJobRecord): void {
  jobHistory.unshift(job);
  if (jobHistory.length > MAX_STORED_JOBS) {
    jobHistory.length = MAX_STORED_JOBS;
  }
}

export function getWhisperQueueSnapshot(): WhisperQueueSnapshot {
  const cfg = getWhisperHttpConfig();
  return {
    maxConcurrent: cfg.maxConcurrent,
    activeCount: activeJobsCount,
    queuedCount: pendingQueue.length,
    cacheHits,
    cacheMisses,
    jobs: jobHistory.map((j) => ({ ...j })),
  };
}

async function acquireQueueSlot(maxConcurrent: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw new Error('Trabajo cancelado antes de iniciar.');
  }
  if (activeJobsCount < maxConcurrent) {
    activeJobsCount += 1;
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const onGrant = (): void => {
      if (signal) signal.removeEventListener('abort', onAbort);
      if (signal?.aborted) {
        releaseQueueSlot();
        reject(new Error('Trabajo cancelado en cola.'));
        return;
      }
      resolve();
    };
    const onAbort = (): void => {
      const idx = pendingQueue.indexOf(onGrant);
      if (idx !== -1) pendingQueue.splice(idx, 1);
      reject(new Error('Trabajo cancelado en cola.'));
    };
    pendingQueue.push(onGrant);
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

function releaseQueueSlot(): void {
  activeJobsCount = Math.max(0, activeJobsCount - 1);
  const next = pendingQueue.shift();
  if (next) {
    activeJobsCount += 1;
    next();
  }
}

// ---------------------------------------------------------------------------
// FFmpeg Voice Stream Selection + 16kHz Mono PCM WAV Extraction
// ---------------------------------------------------------------------------

interface AudioStreamProbe {
  index: number;
  codec_type?: string;
  channels?: number;
  tags?: { language?: string; title?: string };
  disposition?: { comment?: number; visual_impaired?: number; default?: number };
}

export async function selectBestVoiceAudioStreamIndex(
  inputPath: string,
  preferredLang?: string
): Promise<number | null> {
  return new Promise((resolve) => {
    execFile(
      FFPROBE_BIN,
      ['-v', 'error', '-select_streams', 'a', '-show_streams', '-of', 'json', inputPath],
      { timeout: 6_000, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve(null);
          return;
        }
        try {
          const parsed = JSON.parse(stdout) as { streams?: AudioStreamProbe[] };
          const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
          if (streams.length <= 1) {
            resolve(null);
            return;
          }
          const wantLang = normalizeWhisperLanguageCode(preferredLang);
          let bestIdx: number | null = null;
          let bestScore = -999;

          for (let i = 0; i < streams.length; i += 1) {
            const s = streams[i];
            const title = String(s.tags?.title || '').toLowerCase();
            const lang = String(s.tags?.language || '').toLowerCase();
            let score = 0;
            if (/(dialogue|dialog|voice|vocals|voz|speech|clean)/i.test(title)) score += 30;
            if (/(music|score|sfx|effects|efectos|instrumental|m&e|karaoke)/i.test(title)) score -= 40;
            if (s.disposition?.visual_impaired === 1) score -= 25;
            if (s.disposition?.comment === 1) score -= 20;
            if (s.disposition?.default === 1) score += 8;
            if (wantLang === 'es' && /(spa|es|castellano|lat)/i.test(`${lang} ${title}`)) score += 20;
            if (wantLang === 'en' && /(eng|en|english)/i.test(`${lang} ${title}`)) score += 20;
            if (s.channels === 1) score += 4;
            if (score > bestScore) {
              bestScore = score;
              bestIdx = i;
            }
          }
          resolve(bestIdx);
        } catch {
          resolve(null);
        }
      }
    );
  });
}

export const WHISPER_SPEECH_FILTER = 'highpass=f=100,lowpass=f=3800,dynaudnorm=f=150:g=15';

export async function extractWavPcm16kMonoForWhisper(opts: {
  inputPath: string;
  seekSec?: number;
  sourceDurSec?: number;
  accurateSeek?: boolean;
  wavOutPath: string;
  audioStreamIndex?: number | null;
  preferSpeechBandpass?: boolean;
  signal?: AbortSignal;
}): Promise<boolean> {
  const seek = Math.max(0, opts.seekSec ?? 0);
  const args = ['-y', '-v', 'error'];
  if (!opts.accurateSeek && seek > 0.05) args.push('-ss', seek.toFixed(3));
  args.push('-i', opts.inputPath);
  if (opts.accurateSeek && seek > 0.05) args.push('-ss', seek.toFixed(3));
  if (typeof opts.sourceDurSec === 'number' && opts.sourceDurSec > 0.2) {
    args.push('-t', Math.min(180, opts.sourceDurSec).toFixed(3));
  }
  if (typeof opts.audioStreamIndex === 'number' && opts.audioStreamIndex >= 0) {
    args.push('-map', `0:a:${opts.audioStreamIndex}`);
  }
  args.push('-vn');
  if (opts.preferSpeechBandpass !== false) {
    args.push('-af', WHISPER_SPEECH_FILTER);
  }
  args.push('-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-f', 'wav', opts.wavOutPath);

  return new Promise((resolve) => {
    const child = execFile(FFMPEG_BIN, args, { timeout: 25_000, maxBuffer: 1024 * 1024 }, (err) => {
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

// ---------------------------------------------------------------------------
// Main HTTP Transcription Client
// ---------------------------------------------------------------------------

export async function transcribeWavViaWhisperHttp(opts: {
  wavPath: string;
  label?: string;
  language?: string;
  playbackRate?: number;
  timelineOffsetSec?: number;
  clipDurSec?: number;
  referenceText?: string;
  initialPrompt?: string;
  skipCache?: boolean;
  signal?: AbortSignal;
}): Promise<WhisperHttpTranscriptionResult> {
  const cfg = getWhisperHttpConfig();
  const jobId = `wh_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const reqLang = normalizeWhisperLanguageCode(opts.language || cfg.language);

  const job: WhisperHttpJobRecord = {
    id: jobId,
    label: opts.label || path.basename(opts.wavPath),
    status: 'queued',
    language: reqLang,
    model: cfg.model,
    cacheHit: false,
    fallbackUsed: false,
    createdAt: Date.now(),
  };
  recordJob(job);

  const fail = (errorReason: string, audioSha256 = '', latencyMs = 0): WhisperHttpTranscriptionResult => {
    job.status = opts.signal?.aborted ? 'cancelled' : 'failed';
    job.error = errorReason;
    job.finishedAt = Date.now();
    return {
      ok: false,
      text: '',
      words: [],
      lowConfidenceCount: 0,
      anomalyCount: 0,
      warnings: [errorReason],
      cacheHit: false,
      jobId,
      audioSha256,
      model: cfg.model,
      languageRequested: reqLang,
      latencyMs,
      errorReason,
    };
  };

  if (!cfg.enabled) {
    return fail('Whisper HTTP está desactivado (WHISPER_ENABLED=false).');
  }
  if (cfg.configError || !cfg.baseUrl) {
    return fail(cfg.configError || 'WHISPER_BASE_URL no configurada.');
  }
  if (!fs.existsSync(opts.wavPath)) {
    return fail('Archivo WAV no encontrado para transcribir.');
  }

  let wavBuffer: Buffer;
  try {
    wavBuffer = await fs.promises.readFile(opts.wavPath);
  } catch (err) {
    return fail(`No se pudo leer el WAV: ${(err as Error)?.message || 'error'}`);
  }
  if (wavBuffer.length < 1024) {
    return fail('Archivo WAV demasiado corto o vacío.');
  }

  const audioSha256 = crypto.createHash('sha256').update(wavBuffer).digest('hex');
  const cacheKey = buildWhisperCacheKey(audioSha256, reqLang, cfg.model);

  if (!opts.skipCache) {
    const cached = await readWhisperCache(cacheKey);
    if (cached) {
      const scaledWords = scaleParsedWordsForRequest(cached.words, opts);
      const finalWords = opts.referenceText
        ? reconcileWhisperWordsWithReferenceText(scaledWords, opts.referenceText)
        : scaledWords;
      job.status = 'completed';
      job.cacheHit = true;
      job.detectedLanguage = cached.detectedLanguage;
      job.detectedLanguageProbability = cached.detectedLanguageProbability;
      job.wordCount = finalWords.length;
      job.lowConfidenceCount = finalWords.filter((w) => w.lowConfidence).length;
      job.durationSec = cached.durationSec;
      job.warnings = cached.warnings;
      job.startedAt = Date.now();
      job.finishedAt = Date.now();
      return {
        ...cached,
        words: finalWords,
        text: finalWords.map((w) => w.text).join(' ') || cached.text,
        ok: finalWords.length > 0,
        cacheHit: true,
        jobId,
        audioSha256,
        model: cfg.model,
        languageRequested: reqLang,
        latencyMs: 0,
      };
    }
  }

  cacheMisses += 1;
  const startedWait = Date.now();
  try {
    await acquireQueueSlot(cfg.maxConcurrent, opts.signal);
  } catch (err) {
    return fail((err as Error)?.message || 'Cancelado en cola', audioSha256, Date.now() - startedWait);
  }

  const reqStart = Date.now();
  job.status = 'transcribing';
  job.startedAt = reqStart;

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), cfg.timeoutMs);
  const onParentAbort = (): void => ac.abort();
  if (opts.signal) {
    if (opts.signal.aborted) {
      clearTimeout(timer);
      releaseQueueSlot();
      return fail('Transcripción cancelada', audioSha256, 0);
    }
    opts.signal.addEventListener('abort', onParentAbort, { once: true });
  }

  try {
    const targetUrl = new URL(cfg.endpoint, `${cfg.baseUrl}/`).toString();
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(wavBuffer)], { type: 'audio/wav' }), 'clip_16k_mono.wav');
    if (reqLang && reqLang !== 'auto') {
      form.append('language', reqLang);
    } else {
      form.append('language', 'auto');
    }
    form.append('response_format', cfg.responseFormat);
    form.append('temperature', '0.0');
    form.append('temperature_inc', '0.2');
    form.append('split_on_word', 'true');
    const cleanPrompt = String(opts.initialPrompt || opts.referenceText || '')
      .replace(/[|—–]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 220);
    if (cleanPrompt) {
      form.append('prompt', cleanPrompt);
    }

    const res = await fetch(targetUrl, {
      method: 'POST',
      body: form,
      signal: ac.signal,
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      logger.warn(
        { status: res.status, endpoint: cfg.endpoint, body: errBody.slice(0, 240) },
        'cinestudio_whisper_http_error'
      );
      return fail(
        `Whisper HTTP respondió ${res.status}${errBody ? `: ${errBody.slice(0, 120)}` : ''}`,
        audioSha256,
        Date.now() - reqStart
      );
    }

    const rawJson = (await res.json()) as unknown;
    // Cache raw normalized timings (rate=1, offset=0) so different speeds reuse the same transcription
    const parsedBase = parseWhisperHttpVerboseJson(rawJson, {
      playbackRate: 1,
      timelineOffsetSec: 0,
    });

    if (parsedBase.words.length > 0) {
      await writeWhisperCache(
        {
          audioSha256,
          language: reqLang,
          model: cfg.model,
          responseFormat: cfg.responseFormat,
          createdAt: Date.now(),
          parsed: parsedBase,
        },
        cacheKey
      );
    }

    const scaledWords = scaleParsedWordsForRequest(parsedBase.words, opts);
    const finalWords = opts.referenceText
      ? reconcileWhisperWordsWithReferenceText(scaledWords, opts.referenceText)
      : scaledWords;

    const latencyMs = Date.now() - reqStart;
    job.status = 'completed';
    job.detectedLanguage = parsedBase.detectedLanguage;
    job.detectedLanguageProbability = parsedBase.detectedLanguageProbability;
    job.wordCount = finalWords.length;
    job.lowConfidenceCount = finalWords.filter((w) => w.lowConfidence).length;
    job.durationSec = parsedBase.durationSec;
    job.warnings = parsedBase.warnings;
    job.finishedAt = Date.now();

    return {
      ...parsedBase,
      words: finalWords,
      text: finalWords.map((w) => w.text).join(' ') || parsedBase.text,
      ok: finalWords.length > 0,
      cacheHit: false,
      jobId,
      audioSha256,
      model: cfg.model,
      languageRequested: reqLang,
      latencyMs,
      ...(finalWords.length === 0 ? { errorReason: 'Whisper no detectó voz legible en el fragmento.' } : {}),
    };
  } catch (err) {
    const isTimeout = ac.signal.aborted && !opts.signal?.aborted;
    const reason = isTimeout
      ? `Timeout tras ${Math.round(cfg.timeoutMs / 1000)}s esperando a Whisper HTTP.`
      : (err as { cause?: { code?: string }; message?: string })?.cause?.code ||
        (err as Error)?.message ||
        'Error conectando con Whisper HTTP';
    logger.warn({ err: reason, endpoint: cfg.endpoint }, 'cinestudio_whisper_http_request_failed');
    return fail(reason, audioSha256, Date.now() - reqStart);
  } finally {
    clearTimeout(timer);
    if (opts.signal) opts.signal.removeEventListener('abort', onParentAbort);
    releaseQueueSlot();
  }
}

export function markWhisperJobFallbackSrt(jobId: string, reason: string): void {
  const job = jobHistory.find((j) => j.id === jobId);
  if (!job) return;
  job.status = 'fallback_srt';
  job.fallbackUsed = true;
  job.fallbackReason = reason;
  job.finishedAt = job.finishedAt || Date.now();
}

function scaleParsedWordsForRequest(
  baseWords: readonly CineStudioWordTimestamp[],
  opts: { playbackRate?: number; timelineOffsetSec?: number; clipDurSec?: number }
): CineStudioWordTimestamp[] {
  const rate =
    typeof opts.playbackRate === 'number' && Number.isFinite(opts.playbackRate) && opts.playbackRate > 0.25
      ? opts.playbackRate
      : 1.0;
  const offsetSec =
    typeof opts.timelineOffsetSec === 'number' && Number.isFinite(opts.timelineOffsetSec)
      ? opts.timelineOffsetSec
      : 0;
  const maxDur =
    typeof opts.clipDurSec === 'number' && Number.isFinite(opts.clipDurSec) && opts.clipDurSec > 0.2
      ? opts.clipDurSec
      : Infinity;

  if (Math.abs(rate - 1.0) < 0.005 && Math.abs(offsetSec) < 0.005 && !Number.isFinite(maxDur)) {
    return baseWords.map(withMsFields);
  }

  const out: CineStudioWordTimestamp[] = [];
  for (const w of baseWords) {
    const startSec = Number(Math.max(0, w.startSec / rate + offsetSec).toFixed(3));
    if (Number.isFinite(maxDur) && startSec >= maxDur - 0.02) break;
    const rawEnd = w.endSec / rate + offsetSec;
    const endSec = Number(
      Math.max(startSec + 0.05, Math.min(Number.isFinite(maxDur) ? maxDur - 0.01 : rawEnd, rawEnd)).toFixed(3)
    );
    out.push(withMsFields({ ...w, startSec, endSec }));
  }
  return out;
}
