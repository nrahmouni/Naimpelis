import { describe, expect, it } from 'vitest';
import {
  buildMovieRecapChatPrompt,
  convertSubtitleToSrt,
  formatSubtitleSourceLabel,
  parseExternalRecapScriptJson,
  parseTimestampToSeconds,
  suggestSrtFileName,
} from '../shared/studioChatPrompt';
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
    expect(moviePrompt).toContain('INFÓRMATE ONLINE DE LA OBRA');
    expect(moviePrompt).toContain('CineStudio Pro');
    expect(moviePrompt).toContain('exactamente 3 partes');
    expect(moviePrompt).toContain('60 segundos');
    expect(moviePrompt).toContain('SIN SPOILERS DEL FINAL');
    expect(moviePrompt).toContain('archivo .json');
    expect(moviePrompt).toContain('JSON.parse()');
    expect(moviePrompt).toContain('"type": "clip"');
    expect(moviePrompt).toContain('"type": "narrator"');
    expect(moviePrompt).toContain('"single_word_flash"');
    expect(moviePrompt).toContain('"9:16_centered_black_bars"');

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
});

