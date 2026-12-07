import crypto from 'crypto';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { Type } from '@google/genai';
import { Communicate } from 'edge-tts-universal';
import JSZip from 'jszip';
import { logger } from '../utils/logger.ts';
import { createGeminiClientSafe, markGeminiKeyUnavailableIfAuthError } from './geminiKeyState.ts';
import {
  buildDrawtextFilter,
  detectAudioPeakEnvelope,
  detectHorizontalActionPanRatio,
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
import type {
  CineStudioAspectRatio,
  CineStudioColorGrade,
  CineStudioMusicMood,
  CineStudioNarrativeStyle,
  CineStudioProject,
  CineStudioResolution,
  CineStudioSceneCandidate,
  CineStudioSceneClip,
  CineStudioSubtitlePreset,
  CineStudioVoiceProvider,
  CineStudioWordTimestamp,
} from '../../shared/cineStudioTypes.ts';
import {
  fetchBinarySafe,
  getLocalOrigin,
  type HlsMovieTimeline,
  type ResolvedRecapStreamCandidate,
} from './movieRecapService.ts';

export interface ProbedMediaStreamInfo {
  durationSec: number;
  width: number;
  height: number;
  videoCodec: string;
  audioStreams: Array<{ index: number; lang: string; codec: string }>;
  subtitleStreams: Array<{ index: number; lang: string; codec: string }>;
}

export function inspectMediaSourceWithFfprobe(
  inputPathOrUrl: string,
  headersArgs: string[] = [],
  isLocal = false
): Promise<ProbedMediaStreamInfo | null> {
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
        resolve(null);
        return;
      }
      try {
        const parsed = JSON.parse(String(stdout || '{}')) as {
          format?: { duration?: string };
          streams?: Array<{
            index?: number;
            codec_type?: string;
            codec_name?: string;
            width?: number;
            height?: number;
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
          }));
        const subtitleStreams = streams
          .filter((s) => s.codec_type === 'subtitle')
          .map((s) => ({
            index: Number(s.index ?? 0),
            lang: String(s.tags?.language || s.tags?.title || 'und').toLowerCase(),
            codec: String(s.codec_name || 'subrip').toLowerCase(),
          }));

        const dur = Number.parseFloat(String(parsed.format?.duration || '0'));
        resolve({
          durationSec: Number.isFinite(dur) && dur > 0 ? dur : 0,
          width: Number(v?.width || 0),
          height: Number(v?.height || 0),
          videoCodec: String(v?.codec_name || '').toLowerCase(),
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

function estimateWordTimestampsProportional(
  text: string,
  totalDurationSec: number
): CineStudioWordTimestamp[] {
  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];
  const safeDur = Math.max(0.6, totalDurationSec);
  const totalWeight = words.reduce((acc, w) => acc + Math.max(2, w.length), 0);
  const out: CineStudioWordTimestamp[] = [];
  let cursor = 0.05;
  const usableDur = Math.max(0.4, safeDur - 0.12);
  for (const w of words) {
    const frac = Math.max(2, w.length) / Math.max(1, totalWeight);
    const dur = Math.max(0.12, usableDur * frac);
    const end = Math.min(safeDur, cursor + dur);
    out.push({
      text: w,
      startSec: Number(cursor.toFixed(3)),
      endSec: Number(end.toFixed(3)),
    });
    cursor = end;
  }
  return out;
}

let edgeTtsCircuitBrokenUntil = 0;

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

function splitTextForShortTts(text: string, maxLen = 175): string[] {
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
  return chunks.slice(0, 6);
}

export interface SynthesizedSpeechResult {
  ok: boolean;
  audioPath?: string;
  durationSec: number;
  wordTimestamps: CineStudioWordTimestamp[];
  providerUsed: 'edge' | 'gemini';
  error?: string;
}

export async function synthesizeNarrationWithTimestamps(opts: {
  text: string;
  voiceId: string;
  voiceProvider: CineStudioVoiceProvider;
  voiceRate?: number;
  preferLang?: string;
  outputDir: string;
  fileStem: string;
  signal?: AbortSignal;
}): Promise<SynthesizedSpeechResult> {
  const cleanText = String(opts.text || '').replace(/\s+/g, ' ').trim();
  if (!cleanText) {
    return { ok: false, durationSec: 0, wordTimestamps: [], providerUsed: 'edge', error: 'Texto vacío' };
  }
  if (opts.signal?.aborted) {
    return { ok: false, durationSec: 0, wordTimestamps: [], providerUsed: 'edge', error: 'Cancelado' };
  }

  const rateNum = Number.isFinite(opts.voiceRate) ? Math.max(0.8, Math.min(1.35, Number(opts.voiceRate))) : 1.04;
  const ratePct = Math.round((rateNum - 1) * 100);
  const rateStr = `${ratePct >= 0 ? '+' : ''}${ratePct}%`;

  const resolvedVoiceId =
    opts.voiceId && !opts.voiceId.startsWith('gemini:')
      ? opts.voiceId
      : opts.preferLang === 'LAT'
        ? 'es-MX-JorgeNeural'
        : opts.preferLang === 'EN'
          ? 'en-US-AndrewNeural'
          : 'es-ES-AlvaroNeural';

  const useGeminiFirst =
    opts.voiceProvider === 'gemini' || opts.voiceId.startsWith('gemini:');

  const tryEdgeTts = async (): Promise<SynthesizedSpeechResult | null> => {
    if (Date.now() < edgeTtsCircuitBrokenUntil || opts.signal?.aborted) {
      return null;
    }
    const runStream = async (): Promise<SynthesizedSpeechResult | null> => {
      try {
        const mp3Path = path.join(opts.outputDir, `${opts.fileStem}.mp3`);
        const comm = new Communicate(cleanText, {
          voice: resolvedVoiceId,
          rate: rateStr,
          connectionTimeout: 3_500,
        });
        const audioChunks: Buffer[] = [];
        const wordTimestamps: CineStudioWordTimestamp[] = [];
        for await (const chunk of comm.stream()) {
          if (opts.signal?.aborted) return null;
          if (chunk.type === 'audio' && chunk.data) {
            audioChunks.push(chunk.data);
          } else if (
            chunk.type === 'WordBoundary' &&
            typeof chunk.offset === 'number' &&
            typeof chunk.duration === 'number' &&
            chunk.text
          ) {
            const startSec = chunk.offset / 10_000_000;
            const durSec = Math.max(0.08, chunk.duration / 10_000_000);
            wordTimestamps.push({
              text: chunk.text.trim(),
              startSec: Number(startSec.toFixed(3)),
              endSec: Number((startSec + durSec).toFixed(3)),
            });
          }
        }
        if (audioChunks.length === 0) return null;
        await fs.promises.writeFile(mp3Path, Buffer.concat(audioChunks));
        const probed =
          (await probeClipDurationSec(mp3Path)) ||
          (wordTimestamps.length > 0 ? wordTimestamps[wordTimestamps.length - 1].endSec + 0.25 : 4);
        return {
          ok: true,
          audioPath: mp3Path,
          durationSec: Number(probed.toFixed(2)),
          wordTimestamps:
            wordTimestamps.length > 0
              ? wordTimestamps
              : estimateWordTimestampsProportional(cleanText, probed),
          providerUsed: 'edge',
        };
      } catch (err) {
        logger.info({ reason: (err as Error)?.message?.slice(0, 120) }, 'cinestudio_edge_tts_fallback');
        return null;
      }
    };

    const timed = await withHardTimeout(runStream(), 3_800, null);
    if (!timed) {
      edgeTtsCircuitBrokenUntil = Date.now() + 10 * 60_000;
      logger.info('cinestudio_edge_tts_circuit_opened_http_fallback');
    }
    return timed;
  };

  const tryGeminiTts = async (): Promise<SynthesizedSpeechResult | null> => {
    if (opts.signal?.aborted) return null;
    const ttsAi = createGeminiClientSafe({ apiVersion: 'v1beta' });
    if (!ttsAi) return null;
    const runGemini = async (): Promise<SynthesizedSpeechResult | null> => {
      try {
        const voiceName = opts.voiceId.startsWith('gemini:')
          ? opts.voiceId.slice('gemini:'.length)
          : 'Charon';
        const resp = await ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [{ text: cleanText }],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'].includes(voiceName)
                    ? voiceName
                    : 'Charon',
                },
              },
            },
          },
        });
        if (opts.signal?.aborted) return null;
        const b64 = resp.candidates?.[0]?.content?.parts?.find((p) => Boolean(p?.inlineData?.data))?.inlineData?.data;
        if (!b64) return null;
        const wavPath = path.join(opts.outputDir, `${opts.fileStem}.wav`);
        await fs.promises.writeFile(wavPath, Buffer.from(b64, 'base64'));
        const probed = (await probeClipDurationSec(wavPath)) || Math.max(2, cleanText.split(/\s+/).length * 0.36);
        return {
          ok: true,
          audioPath: wavPath,
          durationSec: Number(probed.toFixed(2)),
          wordTimestamps: estimateWordTimestampsProportional(cleanText, probed),
          providerUsed: 'gemini',
        };
      } catch (err) {
        if (!markGeminiKeyUnavailableIfAuthError(err, 'cinestudio_tts')) {
          logger.info({ reason: (err as Error)?.message?.slice(0, 120) }, 'cinestudio_gemini_tts_fallback');
        }
        return null;
      }
    };
    return withHardTimeout(runGemini(), 7_500, null);
  };

  const tryGoogleHttpTts = async (): Promise<SynthesizedSpeechResult | null> => {
    if (opts.signal?.aborted) return null;
    try {
      const clauses = splitTextForShortTts(cleanText, 175);
      if (clauses.length === 0) return null;
      const tl =
        opts.preferLang === 'EN' || resolvedVoiceId.startsWith('en-')
          ? 'en'
          : opts.preferLang === 'LAT' || resolvedVoiceId.startsWith('es-MX') || resolvedVoiceId.startsWith('es-AR')
            ? 'es-419'
            : 'es-ES';
      const segBuffers = await Promise.all(
        clauses.map(async (clause) => {
          const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(clause)}&tl=${encodeURIComponent(tl)}&client=tw-ob`;
          const res = await fetch(url, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            },
            signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(4_000)]) : AbortSignal.timeout(4_000),
          });
          if (!res.ok) return null;
          const buf = Buffer.from(await res.arrayBuffer());
          return buf.length > 512 ? buf : null;
        })
      );
      const valid = segBuffers.filter((b): b is NonNullable<typeof b> => Boolean(b));
      if (valid.length === 0) return null;
      const mp3Path = path.join(opts.outputDir, `${opts.fileStem}.mp3`);
      await fs.promises.writeFile(mp3Path, Buffer.concat(valid));
      const probed = (await probeClipDurationSec(mp3Path)) || Math.max(2, cleanText.split(/\s+/).length * 0.36);
      return {
        ok: true,
        audioPath: mp3Path,
        durationSec: Number(probed.toFixed(2)),
        wordTimestamps: estimateWordTimestampsProportional(cleanText, probed),
        providerUsed: 'edge',
      };
    } catch {
      return null;
    }
  };

  if (useGeminiFirst) {
    const g = await tryGeminiTts();
    if (g) return g;
    const e = await tryEdgeTts();
    if (e) return e;
  } else {
    const e = await tryEdgeTts();
    if (e) return e;
    const g = await tryGeminiTts();
    if (g) return g;
  }

  const httpTts = await tryGoogleHttpTts();
  if (httpTts) return httpTts;

  return {
    ok: false,
    durationSec: 0,
    wordTimestamps: estimateWordTimestampsProportional(cleanText, Math.max(3, cleanText.split(/\s+/).length * 0.36)),
    providerUsed: useGeminiFirst ? 'gemini' : 'edge',
    error: 'No se pudo sintetizar la voz neural.',
  };
}

export interface AssCueInput {
  startSec: number;
  endSec: number;
  text: string;
  words?: CineStudioWordTimestamp[];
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

export function chunkWordsForDynamicCaptions(
  words: CineStudioWordTimestamp[],
  offsetBaseSec: number,
  maxWordsPerChunk = 4
): AssCueInput[] {
  if (!words.length) return [];
  const chunks: AssCueInput[] = [];
  for (let i = 0; i < words.length; i += maxWordsPerChunk) {
    const slice = words.slice(i, i + maxWordsPerChunk);
    const startSec = offsetBaseSec + slice[0].startSec;
    const endSec = offsetBaseSec + Math.max(slice[slice.length - 1].endSec, slice[0].startSec + 0.45);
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

export function buildAssSubtitleDocument(opts: {
  cues: AssCueInput[];
  preset: CineStudioSubtitlePreset;
  width: number;
  height: number;
}): string {
  const { cues, preset, width, height } = opts;
  if (preset === 'none' || cues.length === 0) return '';

  const isVertical = height > width;
  const baseFontSize = Math.round(
    preset === 'viral_karaoke' || preset === 'neon_pop'
      ? Math.max(30, height * (isVertical ? 0.044 : 0.052))
      : Math.max(24, height * (isVertical ? 0.036 : 0.042))
  );
  const marginV = Math.round(height * (isVertical ? 0.14 : 0.075));
  const marginLR = Math.round(width * 0.07);

  // ASS colors are &HAABBGGRR
  const styleConfig =
    preset === 'viral_karaoke'
      ? {
          primary: '&H0000EAFF', // vibrant gold/yellow active highlight
          secondary: '&H00FFFFFF', // white unhighlighted before sweep
          outline: '&H00000000',
          back: '&H80000000',
          borderStyle: 1,
          outlineW: 3.5,
          shadow: 1.5,
        }
      : preset === 'neon_pop'
        ? {
            primary: '&H00F8BD38', // cyan #38BDF8 -> BGR
            secondary: '&H00FFFFFF',
            outline: '&H00180B24',
            back: '&H90080812',
            borderStyle: 1,
            outlineW: 3.5,
            shadow: 2,
          }
        : preset === 'bold_yellow'
          ? {
              primary: '&H0000D9FF',
              secondary: '&H0000D9FF',
              outline: '&H00000000',
              back: '&H99000000',
              borderStyle: 1,
              outlineW: 3,
              shadow: 1.5,
            }
          : {
              // cinema_minimal
              primary: '&H00F8F8FA',
              secondary: '&H00F8F8FA',
              outline: '&H0005060A',
              back: '&HB005060A',
              borderStyle: 3,
              outlineW: 2,
              shadow: 0,
            };

  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Main,DejaVu Sans,${baseFontSize},${styleConfig.primary},${styleConfig.secondary},${styleConfig.outline},${styleConfig.back},-1,0,0,0,100,100,0,0,${styleConfig.borderStyle},${styleConfig.outlineW},${styleConfig.shadow},2,${marginLR},${marginLR},${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const events: string[] = [];
  for (const cue of cues) {
    if (cue.endSec <= cue.startSec) continue;
    const start = formatAssTime(cue.startSec);
    const end = formatAssTime(cue.endSec);
    let bodyText = '';

    if (
      (preset === 'viral_karaoke' || preset === 'neon_pop') &&
      cue.words &&
      cue.words.length > 0
    ) {
      const kParts = cue.words.map((w) => {
        const cs = Math.max(10, Math.round((w.endSec - w.startSec) * 100));
        return `{\\kf${cs}}${escapeAssText(w.text)}`;
      });
      bodyText = `{\\fscx96\\fscy96\\t(0,90,\\fscx103\\fscy103)}${kParts.join(' ')}`;
    } else {
      bodyText = escapeAssText(cue.text);
    }

    events.push(`Dialogue: 0,${start},${end},Main,,0,0,0,,${bodyText}`);
  }

  return [...header, ...events, ''].join('\n');
}

export function buildSrtDocument(cues: AssCueInput[]): string {
  return cues
    .filter((c) => c.endSec > c.startSec && c.text.trim())
    .map((c, idx) => `${idx + 1}\n${formatSrtTime(c.startSec)} --> ${formatSrtTime(c.endSec)}\n${c.text.trim()}\n`)
    .join('\n');
}

export function buildVideoColorGradeFilter(grade: CineStudioColorGrade): string {
  switch (grade) {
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

  // Subtle ambient harmonic chords tuned per mood (zero clipping, cinema-friendly low frequencies)
  const exprMap: Record<Exclude<CineStudioMusicMood, 'none'>, string> = {
    epic_orchestral:
      '0.14*sin(2*PI*110*t)+0.10*sin(2*PI*164.81*t)+0.08*sin(2*PI*220*t)+0.05*sin(2*PI*277.18*t)*(0.5+0.5*sin(2*PI*0.25*t))',
    dark_tension:
      '0.16*sin(2*PI*73.42*t)+0.11*sin(2*PI*110*t)+0.06*sin(2*PI*116.54*t)*(0.5+0.5*sin(2*PI*0.35*t))',
    action_synth:
      '0.14*sin(2*PI*98*t)*(0.55+0.45*sin(2*PI*2.2*t))+0.10*sin(2*PI*196*t)+0.06*sin(2*PI*293.66*t)',
    emotional_piano:
      '0.13*sin(2*PI*261.63*t)*exp(-mod(t,4)*0.6)+0.11*sin(2*PI*329.63*t)*exp(-mod(t,4)*0.55)+0.09*sin(2*PI*392*t)',
  };

  const expr = exprMap[opts.mood];
  try {
    await runFfmpegClipRender(
      [
        '-y',
        '-threads',
        '1',
        '-f',
        'lavfi',
        '-i',
        `aevalsrc=${expr}:s=44100:d=${dur.toFixed(2)}`,
        '-af',
        `aformat=channel_layouts=stereo,lowpass=f=1800,afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=2.0,volume=0.32`,
        '-c:a',
        'aac',
        '-b:a',
        '96k',
        opts.outputPath,
      ],
      25_000,
      { signal: opts.signal }
    );
    return fs.existsSync(opts.outputPath) && fs.statSync(opts.outputPath).size > 1024;
  } catch {
    return false;
  }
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
  const totalSamples = Math.max(4, Math.min(8, opts.maxSamples || opts.partCount * 2));
  const candidates: CineStudioSceneCandidate[] = [];
  const detectedSceneCutsSec: number[] = [];
  const peakMomentsSec: number[] = [];

  const minSec = Math.max(8, Math.round(opts.sourceDurationSec * minFrac));
  const maxSec = Math.max(minSec + 20, Math.round(opts.sourceDurationSec * maxFrac));
  const span = Math.max(10, maxSec - minSec);
  const budgetDeadline = Date.now() + 24_000;

  const sampleWindow = async (idx: number): Promise<CineStudioSceneCandidate | null> => {
    if (opts.signal?.aborted || Date.now() > budgetDeadline) return null;
    const frac = totalSamples > 1 ? idx / (totalSamples - 1) : 0.5;
    const probeStart = Math.round(minSec + span * frac);
    const probeDur = Math.min(8, Math.max(4, opts.sourceDurationSec - probeStart));
    if (probeDur < 4) return null;

    const samplePath = path.join(opts.workDir, `probe_win_${idx}.mp4`);
    const thumbPath = path.join(opts.workDir, `probe_thumb_${idx}.jpg`);
    let extractedLocal = false;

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
        const bufs = [...(initB ? [initB] : []), ...segBufs.filter((b): b is Buffer => Boolean(b && b.length > 512))];
        if (bufs.length > 0) {
          const rawTs = path.join(opts.workDir, `probe_raw_${idx}.bin`);
          await fs.promises.writeFile(rawTs, Buffer.concat(bufs));
          await runFfmpegClipRender(
            ['-y', '-threads', '1', '-i', rawTs, '-t', '5', '-c', 'copy', samplePath],
            10_000,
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
        FFPROBE_BIN.replace(/ffprobe$/, 'ffmpeg'),
        ['-v', 'info', '-i', samplePath, '-vf', "select='gt(scene,0.28)',showinfo", '-f', 'null', '-'],
        { timeout: 3500 },
        (_err, _stdout, stderr) => {
          const m = String(stderr || '').match(/pts_time:([0-9.]+)/);
          const sec = m ? Number.parseFloat(m[1]) : 0;
          resolve(Number.isFinite(sec) && sec > 0.2 && sec < probeDur - 1 ? sec : 0);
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
      runFfmpegClipRender(
        ['-y', '-ss', '1.0', '-i', samplePath, '-vframes', '1', '-vf', 'scale=320:-2:flags=fast_bilinear', '-q:v', '6', thumbPath],
        4500,
        { signal: opts.signal }
      ).catch(() => undefined),
    ]);

    const finalStart = Math.round(probeStart + cutSec);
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
      peakMomentsSec.push(finalStart + (audioEnv.peakSec || 1));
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

  // Run 4-way parallel sampling for 4x faster real scene discovery
  const CONCURRENCY = 4;
  for (let start = 0; start < totalSamples; start += CONCURRENCY) {
    if (opts.signal?.aborted || Date.now() > budgetDeadline) break;
    const batch = Array.from(
      { length: Math.min(CONCURRENCY, totalSamples - start) },
      (_, offset) => sampleWindow(start + offset)
    );
    const settled = await Promise.all(batch);
    for (const item of settled) {
      if (item) candidates.push(item);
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

export async function analyzeMovieWithGeminiVisionAndScript(opts: {
  title: string;
  origTitle?: string;
  year?: string;
  tmdbOverview?: string;
  tmdbTagline?: string;
  genres?: string[];
  partCount: 2 | 3 | 4 | 5;
  targetDurationMin: number;
  narrativeStyle: CineStudioNarrativeStyle;
  spoilerFree: boolean;
  preferLang: string;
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
  }>;
  socialCopy: { hookTitle: string; description: string; hashtags: string[] };
}> {
  const scenesPerPart = opts.targetDurationMin <= 2 ? 1 : opts.targetDurationMin <= 4 ? 2 : 3;
  const totalSlots = opts.partCount * scenesPerPart;

  const usableCandidates = opts.candidates.filter((c) => !c.isDarkOrStatic);
  const pool = usableCandidates.length >= 2 ? usableCandidates : opts.candidates;

  const buildDeterministicPlan = () => {
    const stylePrefix =
      opts.narrativeStyle === 'viral_fast'
        ? 'Atención a este giro clave: '
        : opts.narrativeStyle === 'trailer'
          ? 'Cuando todo está en juego, '
          : '';
    const actNames =
      opts.partCount === 2
        ? ['Inicio y Detonante', opts.spoilerFree ? 'Conflicto Central' : 'Clímax Final']
        : opts.partCount === 3
          ? ['Planteamiento', 'Nudo y Tensión', opts.spoilerFree ? 'Punto de Giro' : 'Clímax y Desenlace']
          : opts.partCount === 5
            ? ['Inicio', 'Detonante', 'Nudo', 'Giro Decisivo', opts.spoilerFree ? 'Alta Tensión' : 'Desenlace']
            : ['Planteamiento', 'Detonante y Nudo', 'Giro Argumental', opts.spoilerFree ? 'Tensión (Sin Spoilers)' : 'Clímax'];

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

    const acts = [];
    for (let s = 0; s < totalSlots; s += 1) {
      const partIndex = Math.min(opts.partCount - 1, Math.floor(s / scenesPerPart));
      const cand = pool[Math.min(pool.length - 1, Math.floor((s / Math.max(1, totalSlots)) * pool.length))];
      const matchedDialogue = opts.dialogueCues.find(
        (d) => d.startSec >= cand.startSec - 4 && d.startSec <= cand.startSec + 18
      );
      const plotSentence =
        safeOverviewSentences.length > 0
          ? safeOverviewSentences[s % safeOverviewSentences.length]
          : '';
      let narration = '';
      let sceneSummary = actNames[partIndex];

      if (matchedDialogue) {
        narration = `${stylePrefix}En esta escena de ${opts.title}, un momento decisivo marca el rumbo: "${sanitizeClipText(matchedDialogue.text, 64)}".`;
        sceneSummary = sanitizeClipText(matchedDialogue.text, 72) || actNames[partIndex];
      } else if (s === 0 && taglineClean) {
        narration = `${stylePrefix}${opts.title}${genreTag ? `, un relato de ${genreTag}` : ''}: ${taglineClean}${plotSentence ? ` ${plotSentence}` : ''}`;
        sceneSummary = sanitizeClipText(taglineClean, 72) || actNames[partIndex];
      } else if (plotSentence && s < safeOverviewSentences.length + 1) {
        narration = s === 0 ? `${stylePrefix}${opts.title}: ${plotSentence}` : `${stylePrefix}${plotSentence}`;
        sceneSummary = sanitizeClipText(plotSentence, 72) || actNames[partIndex];
      } else if (cand.audioPeakScore >= 0.7 || cand.sceneTag === 'climax_action') {
        narration = `${stylePrefix}La presión aumenta en ${actNames[partIndex].toLowerCase()} de ${opts.title}, llevando el conflicto a un punto sin retorno.`;
        sceneSummary = `Pico dramático · ${actNames[partIndex]}`;
      } else {
        narration = `${stylePrefix}La historia de ${opts.title} profundiza en ${actNames[partIndex].toLowerCase()}, revelando nuevas motivaciones entre sus protagonistas.`;
      }

      acts.push({
        partIndex,
        actTitle: actNames[partIndex],
        selectedCandidateId: cand.id,
        narrationText: narration,
        subtitleText: narration,
        sceneSummary,
        keepOriginalDialogue: cand.audioPeakScore >= 0.78 && s % 3 === 1,
      });
    }
    const cleanDesc = rawOverview
      ? rawOverview.slice(0, 220)
      : `Resumen cinematográfico por actos de ${opts.title}${opts.year ? ` (${opts.year})` : ''}${opts.spoilerFree ? ' sin spoilers del final' : ''}.`;
    const genreTags = (opts.genres || [])
      .slice(0, 2)
      .map((g) => `#${g.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ]/g, '')}`)
      .filter((t) => t.length > 2);
    return {
      usedVision: false,
      acts,
      socialCopy: {
        hookTitle: `${opts.title} resumida en ${opts.targetDurationMin} minutos`,
        description: cleanDesc,
        hashtags: Array.from(
          new Set([
            '#Cine',
            '#ResumenDePeliculas',
            `#${opts.title.replace(/[^a-zA-Z0-9]/g, '').slice(0, 22) || 'Pelicula'}`,
            ...genreTags,
          ])
        ).slice(0, 5),
      },
    };
  };

  if (opts.signal?.aborted || pool.length === 0) {
    return buildDeterministicPlan();
  }
  const ai = createGeminiClientSafe();
  if (!ai) {
    return buildDeterministicPlan();
  }

  try {

    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [];

    // Attach up to 10 real extracted filmstrip keyframes so Gemini Vision actually sees the movie!
    const visualSubset = pool.slice(0, 10);
    const catalogLines: string[] = [];
    for (const cand of pool) {
      const nearSub = opts.dialogueCues
        .filter((d) => d.startSec >= cand.startSec - 5 && d.startSec <= cand.startSec + 20)
        .slice(0, 2)
        .map((d) => d.text)
        .join(' / ');
      catalogLines.push(
        `- ${cand.id} @ ${cand.startSec}s (audioPeak=${cand.audioPeakScore}, tag=${cand.sceneTag})${nearSub ? ` · diálogo real: "${nearSub.slice(0, 120)}"` : ''}`
      );
    }

    for (const c of visualSubset) {
      if (c.thumbnailDataUrl?.startsWith('data:image/jpeg;base64,')) {
        parts.push({
          text: `Fotograma de ${c.id} (${c.startSec}s):`,
        });
        parts.push({
          inlineData: {
            mimeType: 'image/jpeg',
            data: c.thumbnailDataUrl.slice('data:image/jpeg;base64,'.length),
          },
        });
      }
    }

    const styleDesc: Record<CineStudioNarrativeStyle, string> = {
      epic: 'Narrador épico de cine, elegante, inmersivo, frases con fuerza dramática.',
      viral_fast: 'Ritmo ágil estilo YouTube/TikTok viral, gancho potente en la escena 1 y frases directas.',
      critic_ending: 'Análisis narrativo profundo destacando motivaciones y claves de la trama.',
      trailer: 'Tono de tráiler oficial cinematográfico, suspense creciente y frases breves impactantes.',
      no_narrator: 'Solo tarjetas breves de contexto para subtítulos; sin locución larga.',
    };

    const langInstruction =
      opts.preferLang === 'EN'
        ? 'English'
        : opts.preferLang === 'LAT'
          ? 'Español Latino neutro'
          : 'Español de España / neutro';

    parts.push({
      text:
        `Película: "${opts.title}"${opts.origTitle ? ` (${opts.origTitle})` : ''}${opts.year ? ` [${opts.year}]` : ''}.\n` +
        `${opts.tmdbOverview ? `Sinopsis oficial: ${opts.tmdbOverview.slice(0, 420)}\n` : ''}` +
        `${opts.genres && opts.genres.length > 0 ? `Géneros: ${opts.genres.join(', ')}\n` : ''}` +
        `Idioma salida: ${langInstruction}. Estilo: ${styleDesc[opts.narrativeStyle]}.\n` +
        `${opts.spoilerFree ? 'REGLA ESTRICTA ANTI-SPOILER: No menciones el final ni revelaciones tardías.' : 'Cubre el arco completo de principio a fin cronológicamente.'}\n` +
        `Debes devolver exactamente ${totalSlots} escenas ordenadas cronológicamente repartidas en ${opts.partCount} actos (${scenesPerPart} por acto).\n` +
        `Candidatas reales extraídas del vídeo:\n${catalogLines.join('\n')}\n` +
        `Para cada escena elige un selectedCandidateId de la lista superior, redacta narrationText (18-36 palabras fluidas para locución), subtitleText (resumen conciso) y marca keepOriginalDialogue=true en máximo 1 o 2 momentos de alto pico emocional/acción.`,
    });

    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        systemInstruction:
          'Eres un director de montaje y guionista profesional de resúmenes de cine. Usa los fotogramas reales y diálogos adjuntos para seleccionar las mejores escenas en orden cronológico.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            hookTitle: { type: Type.STRING },
            description: { type: Type.STRING },
            hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
            scenes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  partIndex: { type: Type.INTEGER },
                  actTitle: { type: Type.STRING },
                  selectedCandidateId: { type: Type.STRING },
                  narrationText: { type: Type.STRING },
                  subtitleText: { type: Type.STRING },
                  sceneSummary: { type: Type.STRING },
                  keepOriginalDialogue: { type: Type.BOOLEAN },
                },
                required: [
                  'partIndex',
                  'actTitle',
                  'selectedCandidateId',
                  'narrationText',
                  'subtitleText',
                  'sceneSummary',
                  'keepOriginalDialogue',
                ],
              },
            },
          },
          required: ['hookTitle', 'description', 'hashtags', 'scenes'],
        },
      },
    });

    const parsed = JSON.parse(String(resp.text || '{}')) as {
      hookTitle?: string;
      description?: string;
      hashtags?: string[];
      scenes?: Array<{
        partIndex?: number;
        actTitle?: string;
        selectedCandidateId?: string;
        narrationText?: string;
        subtitleText?: string;
        sceneSummary?: string;
        keepOriginalDialogue?: boolean;
      }>;
    };

    if (!Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
      return buildDeterministicPlan();
    }

    const validIds = new Set(pool.map((p) => p.id));
    const normalizedActs = parsed.scenes.slice(0, totalSlots).map((sc, idx) => {
      const fallbackCand = pool[Math.min(pool.length - 1, Math.floor((idx / totalSlots) * pool.length))];
      const candId =
        sc.selectedCandidateId && validIds.has(sc.selectedCandidateId)
          ? sc.selectedCandidateId
          : fallbackCand.id;
      return {
        partIndex: Math.max(0, Math.min(opts.partCount - 1, Math.floor(idx / scenesPerPart))),
        actTitle: sanitizeClipText(sc.actTitle || `Acto ${Math.floor(idx / scenesPerPart) + 1}`, 40) || `Acto ${Math.floor(idx / scenesPerPart) + 1}`,
        selectedCandidateId: candId,
        narrationText: String(sc.narrationText || '').trim() || `Escena clave ${idx + 1} de ${opts.title}.`,
        subtitleText: String(sc.subtitleText || sc.narrationText || '').trim(),
        sceneSummary: String(sc.sceneSummary || sc.actTitle || '').trim(),
        keepOriginalDialogue: Boolean(sc.keepOriginalDialogue),
      };
    });

    while (normalizedActs.length < totalSlots) {
      const idx = normalizedActs.length;
      const cand = pool[Math.min(pool.length - 1, idx)];
      normalizedActs.push({
        partIndex: Math.min(opts.partCount - 1, Math.floor(idx / scenesPerPart)),
        actTitle: `Acto ${Math.min(opts.partCount, Math.floor(idx / scenesPerPart) + 1)}`,
        selectedCandidateId: cand.id,
        narrationText: `La historia de ${opts.title} continúa avanzando hacia un nuevo punto decisivo.`,
        subtitleText: `La historia avanza hacia un punto decisivo.`,
        sceneSummary: `Momento ${idx + 1}`,
        keepOriginalDialogue: false,
      });
    }

    return {
      usedVision: visualSubset.some((v) => Boolean(v.thumbnailDataUrl)),
      acts: normalizedActs,
      socialCopy: {
        hookTitle: String(parsed.hookTitle || `${opts.title} en ${opts.targetDurationMin} min`).slice(0, 100),
        description: String(parsed.description || `Resumen completo de ${opts.title}`).slice(0, 400),
        hashtags: (Array.isArray(parsed.hashtags) ? parsed.hashtags : ['#Cine', '#Resumen']).slice(0, 6),
      },
    };
  } catch (err) {
    if (!markGeminiKeyUnavailableIfAuthError(err, 'cinestudio_vision')) {
      logger.info({ reason: (err as Error)?.message?.slice(0, 160) }, 'cinestudio_vision_fallback_local');
    }
    return buildDeterministicPlan();
  }
}

export async function renderCineStudioSceneClip(opts: {
  sourceUrl: string;
  headersArgs: string[];
  hlsTimeline: HlsMovieTimeline | null;
  scene: CineStudioSceneClip;
  project: CineStudioProject;
  workDir: string;
  outputPath: string;
  signal?: AbortSignal;
}): Promise<{ ok: boolean; spec: ClipVideoSpec | null; durationSec: number; errorReason?: string }> {
  const { width: outW, height: outH } = resolveHighlightsDimensions(
    opts.project.aspectRatio === '1:1' ? '16:9' : opts.project.aspectRatio,
    opts.project.resolution
  );
  const targetW = opts.project.aspectRatio === '1:1' ? outH : outW;
  const targetH = outH;

  const effectiveStart = Math.max(0, opts.scene.sourceStartSec + opts.scene.trimInSec);
  const rawClipDur = Math.max(3, opts.scene.sourceDurationSec - opts.scene.trimInSec - opts.scene.trimOutSec);
  const speed = Math.max(0.5, Math.min(2.0, opts.scene.speed || 1));
  const scaledVideoDur = rawClipDur / speed;
  const ttsDur =
    opts.project.narrationEnabled &&
    opts.project.narrativeStyle !== 'no_narrator' &&
    !opts.scene.keepOriginalDialogue &&
    opts.scene.narrationDurationSec
      ? opts.scene.narrationDurationSec + 0.65
      : 0;
  const finalTargetDur = Math.max(3, Math.min(90, Math.max(scaledVideoDur, ttsDur)));
  const sourceExtractDur = Math.max(3, Math.ceil(finalTargetDur * speed) + 1);

  // 1) Local HLS slice (parallel segment fetches) into raw file for rock-solid local filtering
  const rawInputPath = path.join(
    opts.workDir,
    opts.hlsTimeline?.initUrl ? `scene_src_${opts.scene.id}.mp4` : `scene_src_${opts.scene.id}.ts`
  );
  const tmpRawJoined = path.join(opts.workDir, `hls_join_${opts.scene.id}.bin`);
  const isLocal = !opts.sourceUrl.startsWith('http://') && !opts.sourceUrl.startsWith('https://');
  let preparedLocal = false;
  let localSeekOffsetSec = 0;

  if (opts.hlsTimeline && opts.hlsTimeline.segments.length > 0) {
    const endTarget = effectiveStart + sourceExtractDur;
    const matchingSegs = opts.hlsTimeline.segments.filter(
      (s) => s.startSec + s.durationSec > effectiveStart && s.startSec < endTarget + 2
    );
    if (matchingSegs.length > 0) {
      const initBuf = opts.hlsTimeline.initUrl
        ? await fetchBinarySafe(
            opts.hlsTimeline.initUrl,
            opts.hlsTimeline.headers,
            opts.hlsTimeline.initUrl.startsWith(getLocalOrigin())
          ).catch(() => null)
        : null;

      const segBuffers: Array<Buffer | null> = new Array(matchingSegs.length).fill(null);
      const DL_BATCH = 4;
      for (let i = 0; i < matchingSegs.length; i += DL_BATCH) {
        if (opts.signal?.aborted) break;
        const batch = matchingSegs.slice(i, i + DL_BATCH);
        const downloaded = await Promise.all(
          batch.map((s) =>
            fetchBinarySafe(
              s.url,
              opts.hlsTimeline!.headers,
              s.url.startsWith(getLocalOrigin())
            ).catch(() => null)
          )
        );
        for (let j = 0; j < downloaded.length; j += 1) {
          segBuffers[i + j] = downloaded[j];
        }
      }

      const validSegs = segBuffers.filter((b): b is Buffer => Boolean(b && b.length > 512));
      const bufs = [...(initBuf ? [initBuf] : []), ...validSegs];
      if (validSegs.length > 0 && bufs.length > 0) {
        const joined = Buffer.concat(bufs);
        await fs.promises.writeFile(tmpRawJoined, joined);
        localSeekOffsetSec = Math.max(0, effectiveStart - matchingSegs[0].startSec);
        await runFfmpegClipRender(
          [
            '-y',
            '-threads',
            '2',
            '-fflags',
            '+discardcorrupt+genpts',
            '-ss',
            String(localSeekOffsetSec.toFixed(2)),
            '-i',
            tmpRawJoined,
            '-t',
            String(sourceExtractDur),
            '-c',
            'copy',
            rawInputPath,
          ],
          30_000,
          { signal: opts.signal }
        ).catch(() => {});

        if (fs.existsSync(rawInputPath) && fs.statSync(rawInputPath).size > 4096) {
          await fs.promises.rm(tmpRawJoined, { force: true }).catch(() => {});
          preparedLocal = true;
          localSeekOffsetSec = 0;
        } else if (fs.existsSync(tmpRawJoined) && fs.statSync(tmpRawJoined).size > 4096) {
          // If stream-copy failed (e.g. non-standard PTS/fMP4), decode directly from joined local buffer
          await fs.promises.rename(tmpRawJoined, rawInputPath).catch(() => {});
          preparedLocal = fs.existsSync(rawInputPath) && fs.statSync(rawInputPath).size > 4096;
        }
      }
    }
  }

  let inputForFilter = preparedLocal ? rawInputPath : opts.sourceUrl;
  let inputIsLocal = preparedLocal || isLocal;

  let srcSpec = await probeClipVideoSpec(inputForFilter).catch(() => null);
  if (!srcSpec && !inputIsLocal) {
    const remoteProbe = await inspectMediaSourceWithFfprobe(
      inputForFilter,
      opts.headersArgs,
      false
    ).catch(() => null);
    if (remoteProbe && remoteProbe.videoCodec) {
      srcSpec = {
        codec: remoteProbe.videoCodec,
        width: remoteProbe.width,
        height: remoteProbe.height,
        audioCodec: remoteProbe.audioStreams[0]?.codec || '',
        hasAudio: remoteProbe.audioStreams.length > 0,
      };
    }
  }
  if (preparedLocal && !srcSpec) {
    // Discard unreadable local slice and fall back to remote stream directly
    await fs.promises.rm(rawInputPath, { force: true }).catch(() => {});
    preparedLocal = false;
    localSeekOffsetSec = 0;
    inputForFilter = opts.sourceUrl;
    inputIsLocal = isLocal;
  }

  const srcHasAudio = Boolean(srcSpec?.hasAudio);

  // Build ASS subtitle file for this scene
  const assPath = path.join(opts.workDir, `sub_${opts.scene.id}.ass`);
  let hasAss = false;
  if (opts.project.subtitlePreset !== 'none') {
    const cues: AssCueInput[] =
      opts.scene.wordTimestamps && opts.scene.wordTimestamps.length > 0 && !opts.scene.keepOriginalDialogue
        ? chunkWordsForDynamicCaptions(opts.scene.wordTimestamps, 0.08, 4)
        : [
            {
              startSec: 0.25,
              endSec: Math.max(1.8, finalTargetDur - 0.25),
              text: opts.scene.subtitleText || opts.scene.narrationText || opts.scene.actTitle,
            },
          ];
    const assDoc = buildAssSubtitleDocument({
      cues,
      preset: opts.project.subtitlePreset,
      width: targetW,
      height: targetH,
    });
    if (assDoc) {
      await fs.promises.writeFile(assPath, assDoc, 'utf8');
      hasAss = fs.existsSync(assPath);
    }
  }

  const narAudioPath =
    opts.project.narrationEnabled &&
    !opts.scene.keepOriginalDialogue &&
    opts.scene.narrationAudioFile &&
    fs.existsSync(opts.scene.narrationAudioFile)
      ? opts.scene.narrationAudioFile
      : null;

  const preset = opts.project.resolution === '1080p' ? 'superfast' : 'ultrafast';
  const crf = opts.project.resolution === '1080p' ? '20' : '21';

  const buildRenderArgs = (mode: 'full' | 'safe'): string[] => {
    const pan = Math.max(0.14, Math.min(0.86, opts.scene.focalPanRatio || 0.5));
    const vFilters: string[] = [];
    if (opts.project.aspectRatio === '9:16' && opts.project.reframeMode === 'smart_pan') {
      vFilters.push(
        `[0:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=${targetW}:${targetH}:max(0\\,min(iw-${targetW}\\,(iw-${targetW})*${pan.toFixed(3)})):(ih-${targetH})/2,setsar=1[vbase]`
      );
    } else if (opts.project.aspectRatio === '9:16') {
      vFilters.push(
        `[0:v]split=2[bg][fg];` +
          `[bg]scale=144:256:force_original_aspect_ratio=increase,crop=144:256,boxblur=6:1,eq=brightness=-0.22,scale=${targetW}:${targetH}:flags=fast_bilinear,setsar=1[bgblur];` +
          `[fg]scale=${targetW}:-2:force_original_aspect_ratio=decrease:flags=fast_bilinear,setsar=1[fgsc];` +
          `[bgblur][fgsc]overlay=(W-w)/2:(H-h)/2,setsar=1[vbase]`
      );
    } else if (opts.project.aspectRatio === '1:1') {
      vFilters.push(
        `[0:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=${targetW}:${targetH}:(iw-${targetW})/2:(ih-${targetH})/2,setsar=1[vbase]`
      );
    } else {
      vFilters.push(
        `[0:v]scale=${targetW}:${targetH}:flags=fast_bilinear:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,setsar=1[vbase]`
      );
    }

    const extraChain: string[] = ['fps=24'];
    if (Math.abs(speed - 1) > 0.03) {
      extraChain.push(`setpts=${(1 / speed).toFixed(3)}*PTS`);
    }
    if (mode === 'full') {
      const colorFilter = buildVideoColorGradeFilter(opts.project.colorGrade);
      if (colorFilter) extraChain.push(colorFilter);
      if (hasAss) {
        const escapedAss = assPath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
        extraChain.push(`ass='${escapedAss}'`);
      }
      if (opts.project.watermarkEnabled && opts.project.watermarkText.trim()) {
        extraChain.push(
          buildDrawtextFilter({
            text: sanitizeClipText(opts.project.watermarkText, 24) || 'RIFFAN TV',
            x: 20,
            y: 22,
            fontsize: targetH >= 1080 ? 22 : 16,
            fontcolor: 'white@0.85',
            bold: true,
            box: true,
            boxcolor: 'black@0.55',
            boxborderw: 6,
          })
        );
      }
    }

    let vfGraph = `${vFilters.join(';')};[vbase]${extraChain.join(',')}[vout]`;

    const args: string[] = [
      '-y',
      '-threads',
      '0',
      '-fflags',
      '+discardcorrupt+genpts',
      ...(inputIsLocal ? [] : [...opts.headersArgs, '-reconnect', '1', '-reconnect_streamed', '1']),
      ...(preparedLocal
        ? localSeekOffsetSec > 0.1
          ? ['-ss', String(localSeekOffsetSec.toFixed(2))]
          : []
        : ['-ss', String(effectiveStart.toFixed(2))]),
      '-i',
      inputForFilter,
    ];
    if (narAudioPath) {
      args.push('-i', narAudioPath);
    }

    const origVol = opts.scene.keepOriginalDialogue
      ? Math.max(0.75, opts.scene.originalVolume || 0.95)
      : narAudioPath
        ? Math.max(0.18, Math.min(0.45, opts.scene.originalVolume || 0.3))
        : Math.max(0.45, opts.scene.originalVolume || 0.85);

    const atempoChain =
      Math.abs(speed - 1) > 0.03 ? `,atempo=${Math.max(0.5, Math.min(2.0, speed)).toFixed(2)}` : '';

    const useSrcAudio = mode === 'full' ? srcHasAudio : false;
    if (useSrcAudio && narAudioPath) {
      const aChain = opts.project.duckingEnabled
        ? `[0:a]aformat=sample_rates=44100:channel_layouts=stereo${atempoChain},volume=${origVol.toFixed(2)}[orig];` +
          `[1:a]aresample=44100,aformat=channel_layouts=stereo,volume=1.18,asplit=2[nar][narsc];` +
          `[orig][narsc]sidechaincompress=threshold=0.02:ratio=6:attack=40:release=320[ducked];` +
          `[ducked][nar]amix=inputs=2:duration=longest:dropout_transition=2,acompressor=threshold=-16dB:ratio=3:attack=20:release=250,apad[aout]`
        : `[0:a]aformat=sample_rates=44100:channel_layouts=stereo${atempoChain},volume=${origVol.toFixed(2)}[orig];` +
          `[1:a]aresample=44100,aformat=channel_layouts=stereo,volume=1.15[nar];` +
          `[orig][nar]amix=inputs=2:duration=longest:dropout_transition=2,acompressor=threshold=-16dB:ratio=3:attack=20:release=250,apad[aout]`;
      vfGraph += `;${aChain}`;
    } else if (narAudioPath) {
      vfGraph += `;[1:a]aresample=44100,aformat=channel_layouts=stereo,volume=1.12,acompressor=threshold=-16dB:ratio=3:attack=20:release=250,apad[aout]`;
    } else if (useSrcAudio) {
      vfGraph += `;[0:a]aformat=sample_rates=44100:channel_layouts=stereo${atempoChain},volume=${origVol.toFixed(2)},acompressor=threshold=-16dB:ratio=3:attack=20:release=250,apad[aout]`;
    } else {
      vfGraph += `;anullsrc=r=44100:cl=stereo:d=${finalTargetDur.toFixed(2)}[aout]`;
    }

    args.push(
      '-t',
      finalTargetDur.toFixed(2),
      '-filter_complex',
      vfGraph,
      '-map',
      '[vout]',
      '-map',
      '[aout]',
      '-c:v',
      'libx264',
      '-preset',
      preset,
      '-crf',
      crf,
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-ar',
      '44100',
      '-ac',
      '2',
      '-max_muxing_queue_size',
      '1024',
      '-movflags',
      '+faststart',
      '-shortest',
      opts.outputPath
    );
    return args;
  };

  let lastErrorReason = '';
  try {
    try {
      await runFfmpegClipRenderWithTextFallback(buildRenderArgs('full'), 120_000, { signal: opts.signal });
    } catch (primaryErr) {
      lastErrorReason = (primaryErr as Error)?.message || 'ffmpeg_primary_failed';
      logger.warn(
        {
          sceneId: opts.scene.id,
          preparedLocal,
          srcHasAudio,
          err: lastErrorReason.slice(-260),
        },
        'cinestudio_scene_primary_render_retry_safe'
      );
      if (!opts.signal?.aborted) {
        if (preparedLocal && !isLocal) {
          // Retry directly against remote stream URL if sliced TS buffer was malformed
          preparedLocal = false;
          localSeekOffsetSec = 0;
          inputForFilter = opts.sourceUrl;
          inputIsLocal = false;
        }
        await runFfmpegClipRenderWithTextFallback(buildRenderArgs('safe'), 120_000, { signal: opts.signal }).catch(
          (safeErr) => {
            lastErrorReason = (safeErr as Error)?.message || lastErrorReason;
          }
        );
      }
    }
  } finally {
    await fs.promises.rm(tmpRawJoined, { force: true }).catch(() => {});
    await fs.promises.rm(rawInputPath, { force: true }).catch(() => {});
    await fs.promises.rm(assPath, { force: true }).catch(() => {});
  }

  const integrity = await verifyRenderedMp4Integrity(opts.outputPath, 1.5);
  return {
    ok: integrity.ok,
    spec: integrity.spec,
    durationSec: integrity.durationSec,
    errorReason: integrity.ok ? undefined : lastErrorReason || integrity.reason,
  };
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
  const [spec, dur] = await Promise.all([
    probeClipVideoSpec(filePath),
    probeClipDurationSec(filePath),
  ]);
  if (!spec || spec.codec !== 'h264' || !spec.hasAudio) {
    return {
      ok: false,
      spec,
      durationSec: dur || 0,
      hasFastStart: false,
      sizeBytes: stat.size,
      reason: 'invalid_streams',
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

  const hasLogo = fs.existsSync(LOGO_MARK_PATH);
  const vf = `[0:v]fade=t=in:st=0:d=0.4,fade=t=out:st=1.9:d=0.4,${drawTitle},${drawSub}[vout]`;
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
    'anullsrc=r=44100:cl=stereo:d=2.4',
    ...(hasLogo ? ['-i', LOGO_MARK_PATH] : []),
    '-filter_complex',
    vf,
    '-map',
    '[vout]',
    '-map',
    '1:a',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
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

export async function concatNormalizedClipsWithMusicAndChapters(opts: {
  clipPaths: string[];
  outputPath: string;
  workDir: string;
  musicBedPath?: string | null;
  musicVolume?: number;
  chapters?: Array<{ title: string; startSec: number; endSec: number }>;
  signal?: AbortSignal;
}): Promise<void> {
  const validClips = opts.clipPaths.filter((p) => fs.existsSync(p));
  if (validClips.length === 0) throw new Error('No hay escenas válidas para unir');

  const rawJoined = path.join(opts.workDir, `joined_${Date.now()}.mp4`);
  if (validClips.length === 1) {
    await fs.promises.copyFile(validClips[0], rawJoined);
  } else {
    const listFile = path.join(opts.workDir, `concat_${Date.now()}.txt`);
    const listBody = validClips.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
    await fs.promises.writeFile(listFile, listBody, 'utf8');
    try {
      await runFfmpegClipRender(
        ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', '-movflags', '+faststart', rawJoined],
        45_000,
        { signal: opts.signal }
      );
    } finally {
      await fs.promises.rm(listFile, { force: true }).catch(() => {});
    }
  }

  let currentFile = rawJoined;

  // Mix adaptive background music bed with sidechain compression if provided
  if (opts.musicBedPath && fs.existsSync(opts.musicBedPath)) {
    const withMusic = path.join(opts.workDir, `music_${Date.now()}.mp4`);
    const mv = Math.max(0.08, Math.min(0.65, opts.musicVolume ?? 0.22));
    try {
      await runFfmpegClipRender(
        [
          '-y',
          '-threads',
          '2',
          '-i',
          currentFile,
          '-i',
          opts.musicBedPath,
          '-filter_complex',
          `[0:a]asplit=2[fg][fgsc];[1:a]aloop=loop=-1:size=2e9,aresample=44100,volume=${mv.toFixed(2)}[bed];[bed][fgsc]sidechaincompress=threshold=0.015:ratio=5:attack=40:release=350[duckedbed];[fg][duckedbed]amix=inputs=2:duration=first:dropout_transition=2,acompressor=threshold=-15dB:ratio=3:attack=20:release=250[aout]`,
          '-map',
          '0:v:0',
          '-map',
          '[aout]',
          '-c:v',
          'copy',
          '-c:a',
          'aac',
          '-b:a',
          '160k',
          '-movflags',
          '+faststart',
          withMusic,
        ],
        60_000,
        { signal: opts.signal }
      );
      if (fs.existsSync(withMusic) && fs.statSync(withMusic).size > 8192) {
        await fs.promises.rm(currentFile, { force: true }).catch(() => {});
        currentFile = withMusic;
      }
    } catch {
      await fs.promises.rm(withMusic, { force: true }).catch(() => {});
    }
  }

  // Embed real FFMETADATA1 chapter markers cleanly with zero re-encode
  if (opts.chapters && opts.chapters.length > 0) {
    const metaPath = path.join(opts.workDir, `chapters_${Date.now()}.txt`);
    const withMeta = path.join(opts.workDir, `meta_${Date.now()}.mp4`);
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
    try {
      await runFfmpegClipRender(
        [
          '-y',
          '-i',
          currentFile,
          '-i',
          metaPath,
          '-map',
          '0',
          '-map_metadata',
          '1',
          '-c',
          'copy',
          '-movflags',
          '+faststart',
          withMeta,
        ],
        25_000,
        { signal: opts.signal }
      );
      if (fs.existsSync(withMeta) && fs.statSync(withMeta).size > 8192) {
        await fs.promises.rm(currentFile, { force: true }).catch(() => {});
        currentFile = withMeta;
      }
    } catch {
      await fs.promises.rm(withMeta, { force: true }).catch(() => {});
    } finally {
      await fs.promises.rm(metaPath, { force: true }).catch(() => {});
    }
  }

  await fs.promises.rename(currentFile, opts.outputPath);
}

export async function computeFileSha256(filePath: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  const stream = fs.createReadStream(filePath);
  for await (const chunk of stream) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}

export async function buildCineStudioZipBuffer(opts: {
  project: CineStudioProject;
  projectDir: string;
}): Promise<Buffer> {
  const zip = new JSZip();
  const safeBase = opts.project.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'pelicula';
  const folder = zip.folder(`RiffanCineStudio_${safeBase}`) || zip;

  const masterPath = path.join(opts.projectDir, 'master.mp4');
  if (fs.existsSync(masterPath)) {
    folder.file(
      opts.project.outputs.masterFileName || `${safeBase}_master.mp4`,
      await fs.promises.readFile(masterPath)
    );
  }
  const verticalPath = path.join(opts.projectDir, 'vertical_9_16.mp4');
  if (fs.existsSync(verticalPath)) {
    folder.file(
      opts.project.outputs.verticalFileName || `${safeBase}_9_16.mp4`,
      await fs.promises.readFile(verticalPath)
    );
  }
  for (const part of opts.project.outputs.parts) {
    const pFile = path.join(opts.projectDir, `${part.partKey}.mp4`);
    if (fs.existsSync(pFile)) {
      folder.file(part.fileName, await fs.promises.readFile(pFile));
    }
  }
  for (const extra of ['subtitles.srt', 'subtitles.ass', 'thumbnail.jpg']) {
    const ePath = path.join(opts.projectDir, extra);
    if (fs.existsSync(ePath)) {
      folder.file(extra, await fs.promises.readFile(ePath));
    }
  }

  const scriptTxt = opts.project.scenes
    .map(
      (s, i) =>
        `[${i + 1}] ${s.actTitle} (${s.sourceStartSec}s)\nNarración: ${s.narrationText}\nSubtítulo: ${s.subtitleText}\n`
    )
    .join('\n');
  folder.file('guion_y_copy.txt', scriptTxt);

  return zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
}

export async function generateThumbnailFromMp4(opts: {
  mp4Path: string;
  outputJpgPath: string;
  titleText: string;
  signal?: AbortSignal;
}): Promise<boolean> {
  const dur = (await probeClipDurationSec(opts.mp4Path)) || 12;
  const seekAt = Math.max(1.5, Math.min(18, dur * 0.28));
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
        seekAt.toFixed(1),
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

  // Deterministic instant edits + Gemini semantic refinement
  if (/tiktok|reels|shorts|vertical|9:16|9\/16|90\s*s/i.test(low)) {
    next.aspectRatio = '9:16';
    next.reframeMode = 'smart_pan';
    next.subtitlePreset = 'viral_karaoke';
    if (/90\s*s|corto|tiktok|reels/i.test(low)) {
      next.scenes = next.scenes.slice(0, Math.min(5, next.scenes.length)).map((sc) => ({
        ...sc,
        trimOutSec: Math.max(sc.trimOutSec, Math.max(0, sc.sourceDurationSec - 16)),
      }));
      next.targetDurationMin = 2;
    }
    changes.push('Formato cambiado a 9:16 Smart Auto-Reframe con subtítulos Karaoke Virales');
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
        actTitle: 'Inicio (Sin Spoilers)',
        sourceStartSec: c.startSec,
        sourceDurationSec: c.durationSec,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        transition: 'crossfade',
        narrationText: `Arranque de ${next.title} sin desvelar el desenlace.`,
        wordTimestamps: [],
        subtitleText: `Arranque de ${next.title} (sin spoilers)`,
        keepOriginalDialogue: false,
        originalVolume: 0.3,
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
    next.narrativeStyle = 'trailer';
    changes.push('Etalonaje Thriller Oscuro + Música de Tensión activados');
  }
  if (/épico|epico|accion|acción|rápido|rapido|dinámico/i.test(low)) {
    next.colorGrade = 'vibrant_hdr';
    next.musicMood = 'epic_orchestral';
    next.narrativeStyle = 'viral_fast';
    next.scenes = next.scenes.map((s) => ({ ...s, speed: 1.08 }));
    changes.push('Ritmo acelerado + Música Épica + Color HDR');
  }
  if (/sin\s*narrador|solo\s*escenas|original/i.test(low)) {
    next.narrationEnabled = false;
    next.narrativeStyle = 'no_narrator';
    next.scenes = next.scenes.map((s) => ({ ...s, keepOriginalDialogue: true, originalVolume: 0.95 }));
    changes.push('Narrador desactivado · Diálogo original al 100%');
  }

  const ai = next.scenes.length > 0 ? createGeminiClientSafe() : null;
  if (ai) {
    try {
      const resp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents:
          `Orden del editor usuario: "${instr}".\n` +
          `Escenas actuales (${next.title}):\n` +
          next.scenes.map((s, i) => `${i}. [${s.id}] ${s.actTitle}: "${s.narrationText}"`).join('\n') +
          `\nReescribe narrationText y subtitleText de las escenas adaptando el tono/longitud exactamente a la petición del usuario, manteniendo los IDs exactos.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              edits: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    narrationText: { type: Type.STRING },
                    subtitleText: { type: Type.STRING },
                  },
                  required: ['id', 'narrationText', 'subtitleText'],
                },
              },
            },
            required: ['summary', 'edits'],
          },
        },
      });
      const parsed = JSON.parse(String(resp.text || '{}')) as {
        summary?: string;
        edits?: Array<{ id: string; narrationText: string; subtitleText: string }>;
      };
      if (Array.isArray(parsed.edits)) {
        const editMap = new Map(parsed.edits.map((e) => [e.id, e]));
        next.scenes = next.scenes.map((sc) => {
          const e = editMap.get(sc.id);
          if (!e) return sc;
          return {
            ...sc,
            narrationText: e.narrationText || sc.narrationText,
            subtitleText: e.subtitleText || sc.subtitleText,
          };
        });
      }
      if (parsed.summary) changes.push(parsed.summary);
    } catch (err) {
      markGeminiKeyUnavailableIfAuthError(err, 'cinestudio_copilot');
      // keep deterministic edits
    }
  }

  next.updatedAt = Date.now();
  return {
    updatedProject: next,
    summary: changes.length > 0 ? changes.join(' · ') : 'Edición aplicada al proyecto',
  };
}
