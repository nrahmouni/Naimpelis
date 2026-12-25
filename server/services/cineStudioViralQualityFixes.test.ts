import { describe, expect, it } from 'vitest';
import {
  buildAssSubtitleDocument,
  buildFramingVideoFilter,
} from './cineStudioEngine.ts';
import { extractSrtDialoguePeaks } from './srtAutoCalibrationService.ts';
import { isCinemaRelevantTrendKeyword } from './viralTrendRadarService.ts';
import { detectSrtDialectMismatch } from './cineStudioLightweightService.ts';
import {
  buildCineStudioV3MasterPrompt,
  buildCineStudioV3MinimalExample,
} from '../../shared/cineStudioV3.ts';

describe('CineStudio viral quality root-cause fixes', () => {
  it('uses multiplicative colorlevels dimming instead of additive eq=brightness black-crush in blurred backdrops', () => {
    const blurVf = buildFramingVideoFilter({
      aspectRatio: '9:16',
      reframeMode: 'letterbox_blur',
      targetW: 720,
      targetH: 1280,
      vPrep: 'setpts=PTS-STARTPTS',
      pan: 0.5,
      dynamicZoom: false,
      camera: 'static',
      durationSec: 5,
      applyCamera: false,
    });
    expect(blurVf).toContain('colorlevels=romax=0.52:gomax=0.52:bomax=0.52');
    expect(blurVf).not.toContain('eq=brightness=-0.16');

    const hybridVf = buildFramingVideoFilter({
      aspectRatio: '9:16',
      reframeMode: 'cinematic_hybrid',
      targetW: 720,
      targetH: 1280,
      vPrep: 'setpts=PTS-STARTPTS',
      pan: 0.5,
      dynamicZoom: false,
      camera: 'static',
      durationSec: 5,
      applyCamera: false,
    });
    expect(hybridVf).toContain('colorlevels=romax=0.46:gomax=0.46:bomax=0.46');
    expect(hybridVf).not.toContain('eq=brightness=-0.20');
  });

  it('styles ClipDialogue captions as bold upright TikTok typography (not thin italic)', () => {
    const ass = buildAssSubtitleDocument({
      cues: [{ startSec: 0, endSec: 2, text: 'Esta es la parte en la que corres', isClipDialogue: true }],
      preset: 'viral_karaoke',
      width: 720,
      height: 1280,
      isClipDialogue: true,
    });
    const styleLine = ass.split('\n').find((l) => l.startsWith('Style: ClipDialogue,')) || '';
    const fields = styleLine.split(',');
    // ASS V4+ Style indices: Bold=7, Italic=8, Outline=16, Fontsize=2
    expect(Number(fields[2])).toBeGreaterThanOrEqual(44);
    expect(fields[7]).toBe('-1');
    expect(fields[8]).toBe('0');
    expect(Number(fields[16])).toBeGreaterThanOrEqual(4.0);
  });

  it('ranks dramatic/tension SRT peaks above flat office greetings and strips credit footers', () => {
    const cues = [
      // Flat exposition cluster (Act I)
      { index: 1, startSec: 30, endSec: 33, text: 'Hola, buenos días, cómo estás.' },
      { index: 2, startSec: 33.4, endSec: 36, text: 'Soy Gil, gracias por la reunión.' },
      { index: 3, startSec: 36.5, endSec: 39, text: 'Vamos a revisar el informe del departamento.' },
      { index: 4, startSec: 39.4, endSec: 42, text: 'De nada, te envío el correo.' },
      { index: 5, startSec: 42.3, endSec: 45, text: 'El presupuesto de la oficina está listo.' },
      // Dramatic peak (Act II)
      { index: 6, startSec: 1800, endSec: 1803, text: '¡Corre! ¡Esta es la parte en la que corres!' },
      { index: 7, startSec: 1803.3, endSec: 1806, text: '¡No puedes dejar que te mate!' },
      { index: 8, startSec: 1806.4, endSec: 1809, text: '¡Ayuda! ¡Cierra la puerta ahora!' },
      // Credit noise (Act III)
      { index: 9, startSec: 3200, endSec: 3204, text: 'Subtitulaje realizado en: Central Enter México' },
      { index: 10, startSec: 3205, endSec: 3208, text: 'Latin American Spanish' },
      // Climax (Act III)
      { index: 11, startSec: 3400, endSec: 3403, text: '¡Basta! ¡Suéltame, es una trampa!' },
      { index: 12, startSec: 3403.5, endSec: 3406, text: '¡Nunca me dijiste la verdad!' },
      { index: 13, startSec: 3406.5, endSec: 3409, text: '¡Dispara ahora!' },
    ];
    const peaks = extractSrtDialoguePeaks(cues, { durationSec: 4000, maxPeaks: 3 });
    expect(peaks.length).toBeGreaterThanOrEqual(2);
    const joinedSamples = peaks.flatMap((p) => p.sampleLines).join(' ');
    expect(joinedSamples).not.toMatch(/Central Enter|Latin American Spanish/i);
    const dramaticPeak = peaks.find((p) => p.startSec >= 1790 && p.startSec <= 1820);
    const flatPeak = peaks.find((p) => p.startSec <= 50);
    expect(dramaticPeak).toBeDefined();
    if (flatPeak && dramaticPeak) {
      expect(dramaticPeak.score).toBeGreaterThan(flatPeak.score);
    }
  });

  it('rejects non-cinema daily trends and accepts genuine movie/series spikes', () => {
    expect(isCinemaRelevantTrendKeyword('Ada Colau', 'La exalcaldesa habla en una serie de entrevistas')).toBe(false);
    expect(isCinemaRelevantTrendKeyword('abeto navidad', 'Oferta en Lidl para diciembre')).toBe(false);
    expect(isCinemaRelevantTrendKeyword('roblox', 'Nuevo evento de temporada en el juego')).toBe(false);
    expect(isCinemaRelevantTrendKeyword('Carlos Areces', 'Entrevista al actor en un podcast')).toBe(false);
    expect(isCinemaRelevantTrendKeyword('Dune Parte 3', 'Nuevo tráiler oficial de la película en cines')).toBe(true);
    expect(isCinemaRelevantTrendKeyword('Strangers Things', 'Estreno de la nueva temporada en Netflix')).toBe(true);
  });

  it('detects SRT dialect mismatch against target dubbing variant', () => {
    const latSrt = '1\n00:00:01,000 --> 00:00:03,000\nCarajo, dame la chamarra.\n\n2\n01:30:00,000 --> 01:30:04,000\nSubtitulaje realizado en: Central Enter México\nLatin American Spanish';
    const mismatchEs = detectSrtDialectMismatch(latSrt, 'ES', 'es-ES');
    expect(mismatchEs.detectedVariant).toBe('es-LAT');
    expect(mismatchEs.mismatch).toBe(true);
    expect(mismatchEs.warning).toContain('es-LAT');

    const okLat = detectSrtDialectMismatch(latSrt, 'LAT', 'es-LAT');
    expect(okLat.mismatch).toBe(false);
  });

  it('numbers master prompt rules sequentially and keeps clips-only example_v3.json consistent', () => {
    const ex = buildCineStudioV3MinimalExample({
      title: 'M3GAN',
      lang: 'ES',
      includeRecapParts: false,
      includeViralClips: true,
      captionPreset: 'viral_karaoke',
    });
    expect(ex.parts).toEqual([]);
    expect(ex.captions?.style).toBe('viral_karaoke');
    expect(ex.viralClips?.length).toBeGreaterThanOrEqual(1);

    const prompt = buildCineStudioV3MasterPrompt({
      title: 'M3GAN',
      year: '2022',
      lang: 'ES',
      partCount: 0,
      includeRecapParts: false,
      includeViralClips: true,
      viralClipCount: 3,
      captionPreset: 'viral_karaoke',
      transcriberReady: false,
      srtDialectWarning: 'El SRT adjunto parece es-LAT pero el objetivo es es-ES.',
    });
    expect(prompt).toContain('ALERTA DE SUBTÍTULOS / SINCRONIZACIÓN');
    expect(prompt).toContain('"parts": []');
    expect(prompt).toContain('"style": "viral_karaoke"');
    const ruleLines = prompt
      .split('## REGLAS VIRALES DE PRODUCCIÓN')[1]
      .split('## ESTRUCTURA DE REFERENCIA')[0]
      .split('\n')
      .map((l) => l.match(/^(\d+)\.\s/))
      .filter((m): m is RegExpMatchArray => Boolean(m))
      .map((m) => Number(m[1]));
    expect(ruleLines).toEqual(ruleLines.map((_, idx) => idx + 1));
  });
});
