import { describe, expect, it } from 'vitest';
import {
  alignWordsToSpeechWindows,
  buildDialogueCuesFromWords,
  escapeFfmpegFilterGraphValue,
  fillWhisperSpeechGapsWithSrtCues,
  filterRepetitiveWhisperHallucinations,
  isAllowedHuggingFaceRedirectHost,
  mergePunctuationIntoWords,
  parseFfmpegWhisperSrt,
  parseSilenceDetectWindows,
  parseWhisperCppJsonTokens,
  resolveWhisperAudioLanguageCode,
  sanitizeCaptionTokenText,
  selectBestWhisperModelFile,
} from './cineStudioWhisperService.ts';

describe('cineStudioWhisperService pure helpers', () => {
  it('merges whisper.cpp BPE tokens into clean word timestamps and strips hallucinations', () => {
    const raw = {
      transcription: [
        {
          text: '[MÚSICA]',
          offsets: { from: 0, to: 1200 },
          tokens: [{ text: '[MÚSICA]', offsets: { from: 0, to: 1200 } }],
        },
        {
          text: ' No puedes escapar',
          offsets: { from: 1500, to: 3200 },
          tokens: [
            { text: '[_BEG_]', offsets: { from: 1500, to: 1500 } },
            { text: ' No', offsets: { from: 1500, to: 1700 } },
            { text: ' pue', offsets: { from: 1750, to: 2050 } },
            { text: 'des', offsets: { from: 2050, to: 2350 } },
            { text: ' esca', offsets: { from: 2450, to: 2800 } },
            { text: 'par', offsets: { from: 2800, to: 3200 } },
          ],
        },
      ],
    };

    const words = parseWhisperCppJsonTokens(raw, { clipDurSec: 5.0, playbackRate: 1.0 });
    expect(words.map((w) => w.text)).toEqual(['No', 'puedes', 'escapar']);
    expect(words[0].startSec).toBeCloseTo(1.5, 2);
    expect(words[1].startSec).toBeCloseTo(1.75, 2);
    expect(words[1].endSec).toBeCloseTo(2.35, 2);
    expect(words[2].endSec).toBeCloseTo(3.2, 2);
  });

  it('scales whisper.cpp timestamps when clip playbackRate > 1', () => {
    const raw = {
      transcription: [
        {
          text: ' Corre',
          offsets: { from: 2000, to: 3000 },
          tokens: [{ text: ' Corre', offsets: { from: 2000, to: 3000 } }],
        },
      ],
    };
    const words = parseWhisperCppJsonTokens(raw, { clipDurSec: 4.0, playbackRate: 1.25 });
    expect(words).toHaveLength(1);
    expect(words[0].startSec).toBeCloseTo(1.6, 2);
    expect(words[0].endSec).toBeCloseTo(2.4, 2);
  });

  it('parses FFmpeg whisper SRT output into word timestamps', () => {
    const srt = [
      '1',
      '00:00:00,500 --> 00:00:02,000',
      'Esto apenas comienza',
      '',
      '2',
      '00:00:02,200 --> 00:00:03,000',
      '[MUSIC]',
    ].join('\n');
    const words = parseFfmpegWhisperSrt(srt, { clipDurSec: 5.0, playbackRate: 1.0 });
    expect(words.map((w) => w.text)).toEqual(['Esto', 'apenas', 'comienza']);
    expect(words[0].startSec).toBeCloseTo(0.5, 2);
    expect(words[words.length - 1].endSec).toBeCloseTo(2.0, 2);
  });

  it('extracts active speech windows from ffmpeg silencedetect stderr', () => {
    const stderr = [
      '[silencedetect @ 0x1] silence_start: 0',
      '[silencedetect @ 0x1] silence_end: 0.85 | silence_duration: 0.85',
      '[silencedetect @ 0x1] silence_start: 2.10',
      '[silencedetect @ 0x1] silence_end: 3.40 | silence_duration: 1.30',
      '[silencedetect @ 0x1] silence_start: 4.80',
    ].join('\n');

    const windows = parseSilenceDetectWindows(stderr, 5.5);
    expect(windows).toEqual([
      { startSec: 0.85, endSec: 2.1 },
      { startSec: 3.4, endSec: 4.8 },
    ]);
  });

  it('handles consecutive silence_start, negative/NaN timestamps, and full-silence scenes', () => {
    const edgeStderr = [
      '[silencedetect @ 0x1] silence_start: -0.25',
      '[silencedetect @ 0x1] silence_start: NaN',
      '[silencedetect @ 0x1] silence_start: 0.0',
      '[silencedetect @ 0x1] silence_end: 5.0 | silence_duration: 5.0',
    ].join('\n');
    expect(parseSilenceDetectWindows(edgeStderr, 5.0)).toEqual([]);
  });

  it('aligns fallback dialogue words strictly inside active speech windows', () => {
    const words = alignWordsToSpeechWindows(
      'Nadie saldrá de aquí hoy',
      [
        { startSec: 1.0, endSec: 2.0 },
        { startSec: 3.5, endSec: 4.8 },
      ],
      6.0
    );
    expect(words.length).toBe(5);
    expect(words[0].startSec).toBeGreaterThanOrEqual(1.0);
    const hasWordInsideSilence = words.some((w) => w.startSec >= 2.05 && w.startSec <= 3.4);
    expect(hasWordInsideSilence).toBe(false);
  });

  it('builds punchy viral dialogue chunks splitting on pauses and punctuation', () => {
    const cues = buildDialogueCuesFromWords(
      [
        { text: 'Mira', startSec: 0.2, endSec: 0.45 },
        { text: 'esto.', startSec: 0.46, endSec: 0.8 },
        { text: 'Ahora', startSec: 1.6, endSec: 1.9 },
        { text: 'mismo', startSec: 1.92, endSec: 2.2 },
        { text: 'corre', startSec: 2.22, endSec: 2.6 },
      ],
      { maxWordsPerChunk: 3, maxCharsPerChunk: 26 }
    );
    expect(cues).toHaveLength(2);
    expect(cues[0].text).toBe('Mira esto.');
    expect(cues[1].text).toBe('Ahora mismo corre');
    expect(cues[1].isClipDialogue).toBe(true);
    expect(cues[1].words).toHaveLength(3);
  });

  it('selects best available whisper ggml model safely without OOM unless large allowed', () => {
    const models = [
      'ggml-base-q5_1.bin',
      'ggml-small-q5_1.bin',
      'ggml-large-v3-turbo-q5_0.bin',
      'ggml-tiny.bin',
    ];
    expect(selectBestWhisperModelFile(models, { allowLargeModels: false })).toBe(
      'ggml-small-q5_1.bin'
    );
    expect(selectBestWhisperModelFile(models, { allowLargeModels: true })).toBe(
      'ggml-large-v3-turbo-q5_0.bin'
    );
    expect(selectBestWhisperModelFile(['ggml-base-q5_1.bin.tmp'])).toBeNull();
  });

  it('defaults audio language to auto for VOSE/empty/unknown so original clips are not mistranscribed', () => {
    expect(resolveWhisperAudioLanguageCode('VOSE')).toBe('auto');
    expect(resolveWhisperAudioLanguageCode('')).toBe('auto');
    expect(resolveWhisperAudioLanguageCode(undefined)).toBe('auto');
    expect(resolveWhisperAudioLanguageCode('auto')).toBe('auto');
    expect(resolveWhisperAudioLanguageCode('ES')).toBe('es');
    expect(resolveWhisperAudioLanguageCode('es-LAT')).toBe('es');
    expect(resolveWhisperAudioLanguageCode('EN')).toBe('en');
    expect(resolveWhisperAudioLanguageCode('en-US')).toBe('en');
  });

  it('enforces https HuggingFace host allowlist on redirects', () => {
    expect(isAllowedHuggingFaceRedirectHost('https://huggingface.co/ggerganov/whisper.cpp')).toBe(
      true
    );
    expect(isAllowedHuggingFaceRedirectHost('https://cdn-lfs.hf.co/repos/model.bin')).toBe(true);
    expect(isAllowedHuggingFaceRedirectHost('https://us.aws.huggingface.co/file.bin')).toBe(true);
    expect(isAllowedHuggingFaceRedirectHost('http://huggingface.co/file.bin')).toBe(false);
    expect(isAllowedHuggingFaceRedirectHost('https://evil-huggingface.co/file.bin')).toBe(false);
    expect(isAllowedHuggingFaceRedirectHost('https://169.254.169.254/latest/meta-data')).toBe(false);
  });

  it('escapes special characters in FFmpeg filtergraph values', () => {
    const raw = "C:\\models\\it's [v1],a;b 2.bin";
    const escaped = escapeFfmpegFilterGraphValue(raw);
    expect(escaped).toContain('C\\:/models/');
    expect(escaped).toContain('\\:');
    expect(escaped).toContain("\\'");
    expect(escaped).toContain('\\[');
    expect(escaped).toContain('\\]');
    expect(escaped).toContain('\\,');
    expect(escaped).toContain('\\;');
    expect(escaped).toContain('\\ ');
  });

  it('merges standalone leading and trailing punctuation into adjacent words', () => {
    const merged = mergePunctuationIntoWords([
      { text: '¿', startSec: 0.1, endSec: 0.15 },
      { text: 'Qué', startSec: 0.15, endSec: 0.4 },
      { text: 'pasó', startSec: 0.42, endSec: 0.7 },
      { text: '?', startSec: 0.7, endSec: 0.75 },
      { text: '¡', startSec: 0.9, endSec: 0.95 },
      { text: 'Corre', startSec: 0.95, endSec: 1.3 },
      { text: '!', startSec: 1.3, endSec: 1.35 },
    ]);
    expect(merged.map((w) => w.text)).toEqual(['¿Qué', 'pasó?', '¡Corre!']);
    expect(merged[0].startSec).toBeCloseTo(0.1, 2);
    expect(merged[1].endSec).toBeCloseTo(0.75, 2);
  });

  it('filters repetitive 4+ word whisper hallucination loops and strips markup tags', () => {
    expect(sanitizeCaptionTokenText('<i>Hola</i> {\\an8}[MÚSICA] mundo')).toBe('Hola mundo');
    const looped = [
      { text: 'gracias', startSec: 0.1, endSec: 0.3 },
      { text: 'gracias', startSec: 0.35, endSec: 0.55 },
      { text: 'gracias', startSec: 0.6, endSec: 0.8 },
      { text: 'gracias', startSec: 0.85, endSec: 1.05 },
      { text: 'gracias', startSec: 1.1, endSec: 1.3 },
      { text: 'ahora', startSec: 1.5, endSec: 1.8 },
    ];
    const filtered = filterRepetitiveWhisperHallucinations(looped);
    expect(filtered.map((w) => w.text)).toEqual(['gracias', 'gracias', 'gracias', 'ahora']);
  });

  it('drops ultra-low-probability tokens and caps runaway single-word durations', () => {
    const raw = {
      transcription: [
        {
          text: ' silencio hola',
          offsets: { from: 0, to: 4200 },
          tokens: [
            { text: ' silencio', offsets: { from: 0, to: 500 }, p: 0.01 },
            { text: ' hola', offsets: { from: 600, to: 4200 }, p: 0.88 },
          ],
        },
      ],
    };
    const words = parseWhisperCppJsonTokens(raw, { clipDurSec: 5.0, playbackRate: 1.0 });
    expect(words).toHaveLength(1);
    expect(words[0].text).toBe('hola');
    expect(words[0].endSec - words[0].startSec).toBeLessThanOrEqual(1.61);
  });

  it('recovers missing multi-second Whisper spans over active speech using overlapping SRT cues', () => {
    const res = fillWhisperSpeechGapsWithSrtCues({
      whisperWords: [
        { text: 'informe', startSec: 2.0, endSec: 2.4 },
        { text: 'especial.', startSec: 2.45, endSec: 2.95 },
        { text: 'casos', startSec: 7.4, endSec: 7.8 },
        { text: 'reconocidos,', startSec: 7.85, endSec: 8.5 },
      ],
      srtCues: [
        { startSec: 3.3, endSec: 7.0, text: 'Desde 1973 una red secreta' },
      ],
      speechWindows: [
        { startSec: 1.9, endSec: 3.0 },
        { startSec: 3.4, endSec: 7.1 },
        { startSec: 7.35, endSec: 8.6 },
      ],
      clipDurSec: 9.0,
    });
    expect(res.recoveredCount).toBe(5);
    expect(res.words.map((w) => w.text)).toEqual([
      'informe',
      'especial.',
      'Desde',
      '1973',
      'una',
      'red',
      'secreta',
      'casos',
      'reconocidos,',
    ]);
    for (let i = 1; i < res.words.length; i += 1) {
      expect(res.words[i].startSec).toBeGreaterThanOrEqual(res.words[i - 1].endSec - 0.01);
    }
  });
});
