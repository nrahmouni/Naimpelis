import { describe, expect, it } from 'vitest';
import {
  buildMovieRecapChatPrompt,
  convertSubtitleToSrt,
  formatSubtitleSourceLabel,
  parseExternalRecapScriptJson,
  parseTimestampToSeconds,
  suggestSrtFileName,
} from '../shared/studioChatPrompt';
import {
  defaultVoiceForLang,
  isVoiceCompatibleWithLang,
} from '../shared/cineStudioTypes';
import { generateSecMsGec } from '../server/services/neuralEdgeTts';

describe('studioChatPrompt helpers', () => {
  it('converts WebVTT content into clean numbered SRT', () => {
    const vtt = [
      'WEBVTT',
      'Kind: captions',
      'Language: es',
      '',
      'NOTE header note',
      '',
      '00:01.500 --> 00:04.250 align:start position:10%',
      'Hola mundo',
      '',
      'cue-2',
      '01:02:03.000 --> 01:02:06.400',
      'Segunda línea',
      'continuada',
      '',
    ].join('\n');

    expect(convertSubtitleToSrt(vtt)).toBe(
      [
        '1',
        '00:00:01,500 --> 00:00:04,250',
        'Hola mundo',
        '',
        '2',
        '01:02:03,000 --> 01:02:06,400',
        'Segunda línea',
        'continuada',
        '',
      ].join('\n')
    );
  });

  it('preserves valid SRT blocks cleanly and strips BOM', () => {
    const srt = '\uFEFF1\r\n00:00:10,000 --> 00:00:12,500\r\nTexto de prueba\r\n';
    expect(convertSubtitleToSrt(srt)).toBe('1\n00:00:10,000 --> 00:00:12,500\nTexto de prueba\n');
  });

  it('returns empty string for non-subtitle HTML/text', () => {
    expect(convertSubtitleToSrt('<html><body>404</body></html>')).toBe('');
  });

  it('builds safe SRT filenames for movies and series episodes', () => {
    expect(suggestSrtFileName('El Señor de los Anillos: La Comunidad', '2001', 'es')).toBe(
      'El_Senor_de_los_Anillos_La_Comunidad_2001_ES.srt'
    );
    expect(suggestSrtFileName('Breaking Bad', '2008', 'es', { season: 2, episode: 5 })).toBe(
      'Breaking_Bad_S02E05_ES.srt'
    );
  });

  it('formats subtitle source labels clearly', () => {
    expect(formatSubtitleSourceLabel('opensubtitles-v3')).toBe('OpenSubtitles');
    expect(formatSubtitleSourceLabel('clipbox')).toBe('ClipBox');
    expect(formatSubtitleSourceLabel('subdl')).toBe('SubDL');
  });

  it('builds pre-filled movie and series recap prompts with JSON rules and spoiler setting', () => {
    const moviePrompt = buildMovieRecapChatPrompt({
      title: 'Matrix',
      year: '1999',
      partCount: 3,
      targetDurationMin: 5,
      lang: 'ES',
      spoilerFree: true,
      srtFileName: 'Matrix_1999_ES.srt',
    });

    expect(moviePrompt).toContain('"Matrix" (1999)');
    expect(moviePrompt).toContain('Matrix_1999_ES.srt');
    expect(moviePrompt).toContain('CineStudio Pro');
    expect(moviePrompt).toContain('exactamente 3 partes');
    expect(moviePrompt).toContain('60 segundos');
    expect(moviePrompt).toContain('SIN SPOILERS DEL FINAL');
    expect(moviePrompt).toContain('JSON.parse()');
    expect(moviePrompt).toContain('"schemaVersion": "2.0"');
    expect(moviePrompt).toContain('"type": "clip"');
    expect(moviePrompt).toContain('"type": "narrator"');
    expect(moviePrompt).toContain('"dynamic_karaoke"');
    expect(moviePrompt).toContain('"cinematic_hybrid"');

    const seriesPrompt = buildMovieRecapChatPrompt({
      title: 'Breaking Bad',
      year: '2008',
      mediaType: 'tv',
      season: 1,
      episode: 1,
      partCount: 2,
      targetDurationMin: 3,
      lang: 'ES',
      spoilerFree: false,
    });

    expect(seriesPrompt).toContain('Serie: "Breaking Bad" (2008) — Temporada 1, Episodio 1 (S01E01).');
    expect(seriesPrompt).toContain('HISTORIA COMPLETA');
  });

  it('builds native English recap prompt when lang is EN', () => {
    const enPrompt = buildMovieRecapChatPrompt({
      title: 'In Time',
      year: '2011',
      partCount: 3,
      targetDurationMin: 5,
      lang: 'EN',
      spoilerFree: false,
      srtFileName: 'In_Time_2011_EN.srt',
    });

    expect(enPrompt).toContain('Movie: "In Time" (2011).');
    expect(enPrompt).toContain('In_Time_2011_EN.srt');
    expect(enPrompt).toContain('CineStudio Pro 2.0');
    expect(enPrompt).toContain('"schemaVersion": "2.0"');
    expect(enPrompt).toContain('natural English');
    expect(enPrompt).toContain('FULL STORY');
    expect(enPrompt).toContain('JSON.parse()');
  });

  it('selects and validates bilingual voices cleanly', () => {
    expect(defaultVoiceForLang('EN')).toBe('en-US-ChristopherNeural');
    expect(defaultVoiceForLang('ES')).toBe('es-ES-AlvaroNeural');
    expect(defaultVoiceForLang('LAT')).toBe('es-US-AlonsoNeural');
    expect(isVoiceCompatibleWithLang('en-US-AndrewMultilingualNeural', 'EN')).toBe(true);
    expect(isVoiceCompatibleWithLang('en-US-AndrewMultilingualNeural', 'ES')).toBe(true);
    expect(isVoiceCompatibleWithLang('en-US-ChristopherNeural', 'EN')).toBe(true);
    expect(isVoiceCompatibleWithLang('en-US-ChristopherNeural', 'ES')).toBe(false);
    expect(isVoiceCompatibleWithLang('es-ES-AlvaroNeural', 'ES')).toBe(true);
    expect(isVoiceCompatibleWithLang('es-ES-AlvaroNeural', 'EN')).toBe(false);
  });

  it('parses timestamps in HH:MM:SS, MM:SS, SRT comma, and numeric formats', () => {
    expect(parseTimestampToSeconds('00:05:12')).toBe(312);
    expect(parseTimestampToSeconds('00:05:12,500')).toBe(312.5);
    expect(parseTimestampToSeconds('04:30')).toBe(270);
    expect(parseTimestampToSeconds('125.4')).toBe(125.4);
    expect(parseTimestampToSeconds('invalid')).toBeNull();
  });

  it('parses ChatGPT/Gemini JSON wrapped in markdown fences and splits multi-cut narrations', () => {
    const raw = [
      'Aquí tienes el guion listo para subir:',
      '```json',
      JSON.stringify({
        title: 'Inception',
        language: 'ES',
        aspectLayout: '9:16_centered_black_bars',
        captionStyle: 'single_word_flash',
        parts: [
          {
            partNumber: 1,
            hookTitle: 'Todo empieza en un sueño imposible',
            cliffhanger: 'En la parte 2 despierta el caos',
            segments: [
              {
                type: 'narrator',
                text: 'Cobb se despierta en una playa desconocida. Unos guardias lo llevan ante un anciano misterioso.',
                cuts: [
                  { start: '00:00:25', end: '00:00:29', camera: 'center' },
                  { start: '00:00:40', end: '00:00:45', camera: 'zoom_in' },
                ],
                reason: 'Gancho inicial',
              },
              {
                type: 'clip',
                start: '00:02:10',
                end: '00:02:16',
                dialogue: '¿Vienes a matarme?',
                reason: 'Diálogo clave',
              },
            ],
          },
        ],
      }),
      '```',
    ].join('\n');

    const parsed = parseExternalRecapScriptJson(raw);
    expect(parsed.parts).toHaveLength(1);
    expect(parsed.narratorCount).toBe(2);
    expect(parsed.clipCount).toBe(1);
    expect(parsed.flatSegments[0].type).toBe('narrator');
    expect(parsed.flatSegments[0].startSec).toBe(25);
    expect(parsed.flatSegments[0].durationSec).toBe(4);
    expect(parsed.flatSegments[1].startSec).toBe(40);
    expect(parsed.flatSegments[2].type).toBe('clip');
    expect(parsed.flatSegments[2].dialogue).toBe('¿Vienes a matarme?');
  });

  it('parses full 38-segment 3-part movie recap scripts without truncation', () => {
    const makeSegments = (offsetMin: number, count: number) =>
      Array.from({ length: count }, (_, idx) => {
        const startTotalSec = (offsetMin + idx * 2) * 60 + 10;
        const endTotalSec = startTotalSec + 5;
        const fmt = (sec: number) => {
          const h = Math.floor(sec / 3600);
          const m = Math.floor((sec % 3600) / 60);
          const s = sec % 60;
          return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        };
        if (idx % 3 === 2) {
          return {
            type: 'clip',
            start: fmt(startTotalSec),
            end: fmt(endTotalSec),
            dialogue: `Dialogue line ${idx + 1}`,
            reason: 'Key scene',
          };
        }
        return {
          type: 'narrator',
          start: fmt(startTotalSec),
          end: fmt(endTotalSec),
          text: `Narration sentence number ${idx + 1} for the recap.`,
          camera: 'slow_zoom',
        };
      });

    const script = {
      movie: 'In Time',
      year: '2011',
      style: {
        aspectLayout: '9:16_centered_black_bars',
        captionStyle: 'single_word_flash',
      },
      parts: [
        { part: 1, hookTitle: 'Part 1 hook', segments: makeSegments(1, 12), cliffhanger: 'Next...' },
        { part: 2, hookTitle: 'Part 2 hook', segments: makeSegments(26, 12), cliffhanger: 'Next...' },
        { part: 3, hookTitle: 'Part 3 hook', segments: makeSegments(52, 14), cliffhanger: 'End?' },
      ],
    };

    const parsed = parseExternalRecapScriptJson(JSON.stringify(script));
    expect(parsed.parts).toHaveLength(3);
    expect(parsed.flatSegments).toHaveLength(38);
    expect(parsed.flatSegments[34].partIndex).toBe(2);
    expect(parsed.flatSegments[37].startSec).toBeGreaterThan(4500);
  });

  it('throws clear Spanish error on malformed JSON scripts', () => {
    expect(() => parseExternalRecapScriptJson('sin json aqui')).toThrow(/JSON no válido/i);
    expect(() => parseExternalRecapScriptJson('{"parts": []}')).toThrow(/Falta el array "parts"/i);
  });

  it('generates deterministic 64-char uppercase SHA-256 Sec-MS-GEC token', () => {
    const tokenA = generateSecMsGec(1_735_000_000_000);
    const tokenB = generateSecMsGec(1_735_000_000_000);
    expect(tokenA).toBe(tokenB);
    expect(tokenA).toMatch(/^[A-F0-9]{64}$/);
  });

  it('includes TikTok SEO fields in generated prompts and parses per-part tiktok metadata cleanly', () => {
    const promptEs = buildMovieRecapChatPrompt({
      title: 'In Time',
      year: 2011,
      partCount: 4,
      targetDurationMin: 5,
      lang: 'ES',
      spoilerFree: true,
    });
    expect(promptEs).toContain('"tiktok"');
    expect(promptEs).toContain('"description"');
    expect(promptEs).toContain('"hashtags"');
    expect(promptEs).toContain('"pinnedComment"');

    const parsed = parseExternalRecapScriptJson(
      JSON.stringify({
        schemaVersion: '2.0',
        movie: 'In Time',
        year: '2011',
        parts: [
          {
            part: 1,
            hookTitle: 'Tu vida tiene un precio',
            tiktok: {
              description: 'En In Time (2011) cada segundo cuenta. ¿Qué harías tú? Parte 2 en el perfil 👇',
              hashtags: ['InTime', '#resumendepeliculas', '#InTime', '#cienciaficcion', '#parte1'],
              pinnedComment: 'Película: In Time (2011) — Parte 2 ya en el perfil 🎬',
            },
            segments: [
              {
                id: 'p1_s1',
                type: 'narrator',
                start: '00:01:00.000',
                end: '00:01:05.000',
                text: 'En este mundo el tiempo es la única moneda.',
              },
            ],
          },
        ],
      })
    );
    expect(parsed.parts[0].tiktok?.description).toContain('In Time (2011)');
    expect(parsed.parts[0].tiktok?.hashtags).toEqual([
      '#InTime',
      '#resumendepeliculas',
      '#cienciaficcion',
      '#parte1',
    ]);
    expect(parsed.parts[0].tiktok?.pinnedComment).toContain('In Time (2011)');
  });

  it('strips UTF-8 BOM, deduplicates colliding segment IDs, reindexes skipped empty parts, and preserves allowReuse', () => {
    const rawWithBom =
      '\uFEFF' +
      JSON.stringify({
        schemaVersion: '3.0',
        movie: 'BOM Film',
        year: 2024,
        parts: [
          {
            part: 1,
            hookTitle: 'Parte 1',
            segments: [
              {
                id: 'dup_id',
                type: 'clip',
                start: '00:00:02.000',
                end: '00:00:05.000',
                allowReuse: true,
                dialogue: 'Primera línea',
              },
              {
                id: 'dup_id',
                type: 'narrator',
                text: 'Narración con ID colisionado',
                visuals: [{ start: '00:00:06.000', end: '00:00:09.000' }],
              },
            ],
          },
          {
            part: 2,
            hookTitle: 'Parte vacía omitida',
            segments: [],
          },
          {
            part: 3,
            hookTitle: 'Parte 3 reindexada',
            segments: [
              {
                id: 'p3_s1',
                type: 'clip',
                start: '00:00:12.000',
                end: '00:00:15.000',
                dialogue: 'Tercera parte',
              },
            ],
          },
        ],
      });

    const parsed = parseExternalRecapScriptJson(rawWithBom);
    expect(parsed.parts).toHaveLength(2);
    expect(parsed.parts[0].segments[0].id).toBe('dup_id');
    expect(parsed.parts[0].segments[1].id).not.toBe('dup_id');
    expect(parsed.parts[0].segments[0].allowReuse).toBe(true);
    expect(parsed.parts[1].partNumber).toBe(2);
    expect(parsed.parts[1].segments[0].partIndex).toBe(1);
  });
});
