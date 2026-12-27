import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildViralRetentionHudAss,
  extractViralCalloutChip,
  isPurpleCowHudStyle,
  resolveSceneBeatLabel,
} from '../shared/studioViralHud.ts';
import {
  buildCineStudioV3MasterPrompt,
  validateCineStudioV3Script,
} from '../shared/cineStudioV3.ts';
import { parseExternalRecapScriptJson } from '../shared/studioChatPrompt.ts';
import { buildTokenLabStudioPrompt } from '../shared/cineStudioTokenLabPrompt.ts';

test('isPurpleCowHudStyle activates on floating_pill and purple_cow_dots only', () => {
  assert.equal(isPurpleCowHudStyle('floating_pill'), true);
  assert.equal(isPurpleCowHudStyle('purple_cow_dots'), true);
  assert.equal(isPurpleCowHudStyle('top_bar_part_badge'), false);
  assert.equal(isPurpleCowHudStyle('white_pov_header'), false);
  assert.equal(isPurpleCowHudStyle('center_bio_cta'), false);
  assert.equal(isPurpleCowHudStyle('none'), false);
  assert.equal(isPurpleCowHudStyle(undefined), false);
});

test('resolveSceneBeatLabel prefers explicit beatLabel, ignores generic act titles, and adapts to emotion/arc', () => {
  assert.equal(
    resolveSceneBeatLabel({
      beatLabel: 'La cámara oculta',
      actTitle: 'Narración',
      emotion: 'tension',
      sceneIndexInPart: 1,
      totalScenesInPart: 5,
      isEnglish: false,
    }),
    'La cámara oculta'
  );

  assert.equal(
    resolveSceneBeatLabel({
      actTitle: 'La trampa del sótano',
      emotion: 'intrigue',
      sceneIndexInPart: 2,
      totalScenesInPart: 5,
      isEnglish: false,
    }),
    'La trampa del sótano'
  );

  assert.equal(
    resolveSceneBeatLabel({
      actTitle: 'Narración',
      emotion: 'twist',
      sceneIndexInPart: 3,
      totalScenesInPart: 5,
      isEnglish: false,
    }),
    'El giro'
  );

  assert.equal(
    resolveSceneBeatLabel({
      actTitle: 'Original Scene',
      emotion: 'climax',
      sceneIndexInPart: 4,
      totalScenesInPart: 5,
      isEnglish: true,
    }),
    'The Climax'
  );
});

test('extractViralCalloutChip syncs numeric stakes to wordTimestamps and detects explicit & twist chips', () => {
  const numericChip = extractViralCalloutChip({
    spokenText: 'Solo tenían 48 horas para escapar del edificio cerrado.',
    emotion: 'tension',
    durationSec: 5.5,
    wordTimestamps: [
      { text: 'Solo', startSec: 0.2, endSec: 0.5 },
      { text: 'tenían', startSec: 0.5, endSec: 0.9 },
      { text: '48', startSec: 1.4, endSec: 1.8 },
      { text: 'horas', startSec: 1.8, endSec: 2.2 },
    ],
  });
  assert.ok(numericChip, 'expected a stat chip for 48 horas');
  assert.equal(numericChip.kind, 'stat');
  assert.equal(numericChip.text, '48 HORAS');
  assert.ok(Math.abs(numericChip.startSec - 1.4) <= 0.05, `expected onset near 1.4s, got ${numericChip.startSec}`);

  const explicitChip = extractViralCalloutChip({
    explicitCalloutText: '$10 millones',
    spokenText: 'El trato vale diez millones.',
    emotion: 'twist',
    durationSec: 4.5,
  });
  assert.ok(explicitChip);
  assert.equal(explicitChip.text, '$10 MILLONES');
  assert.equal(explicitChip.kind, 'twist');

  const twistChip = extractViralCalloutChip({
    spokenText: 'Nadie esperaba quién estaba detrás de la puerta.',
    emotion: 'twist',
    durationSec: 4.2,
    isOpeningScene: false,
    isEnglish: false,
  });
  assert.ok(twistChip);
  assert.equal(twistChip.kind, 'twist');
  assert.equal(twistChip.text, 'EL GIRO');

  const tooShort = extractViralCalloutChip({
    spokenText: '48 horas.',
    durationSec: 1.4,
  });
  assert.equal(tooShort, null);
});

test('buildViralRetentionHudAss renders white opening hook pill, live progress dots, callout chip, and closing next-part pill', () => {
  const openingAss = buildViralRetentionHudAss({
    width: 720,
    height: 1280,
    durationSec: 6.2,
    isVertical: true,
    isEnglish: false,
    partNumber: 1,
    totalParts: 3,
    sceneIndexInPart: 0,
    totalScenesInPart: 5,
    isOpeningScene: true,
    isClosingScene: false,
    showPartNumber: true,
    showMovieTitle: false,
    hookTitle: 'UN ERROR LE COSTÓ TODO EN 48 HORAS',
    beatLabel: 'La apuesta',
    spokenText: 'Tenía solo 48 horas antes de perderlo todo.',
    emotion: 'intrigue',
  });

  assert.match(openingAss, /\[Script Info\]/);
  assert.match(openingAss, /Style: HookDark/);
  assert.match(openingAss, /\\1c&HFFFFFF&\\1a&H0A&/);
  assert.match(openingAss, /UN ERROR LE COSTÓ TODO/);
  assert.match(openingAss, /PARTE 1 \/ 3/);
  assert.match(openingAss, /La apuesta/);
  assert.match(openingAss, /48 HORAS/);
  assert.doesNotMatch(openingAss, /▶ PARTE 2/);

  const closingAss = buildViralRetentionHudAss({
    width: 720,
    height: 1280,
    durationSec: 4.8,
    isVertical: true,
    isEnglish: false,
    partNumber: 1,
    totalParts: 3,
    sceneIndexInPart: 4,
    totalScenesInPart: 5,
    isOpeningScene: false,
    isClosingScene: true,
    showPartNumber: true,
    showMovieTitle: false,
    beatLabel: 'El giro final',
    emotion: 'twist',
    watermarkEnabled: true,
    watermarkText: '@riffantv',
  });

  assert.doesNotMatch(closingAss, /Style: HookDark,.*UN ERROR/);
  assert.match(closingAss, /▶ PARTE 2 · @riffantv/);
  assert.match(closingAss, /El giro final/);

  // Final part (Part 3 / 3) must NOT show "PARTE 4" closing CTA
  const finalPartClosingAss = buildViralRetentionHudAss({
    width: 720,
    height: 1280,
    durationSec: 4.5,
    isVertical: true,
    isEnglish: false,
    partNumber: 3,
    totalParts: 3,
    sceneIndexInPart: 4,
    totalScenesInPart: 5,
    isOpeningScene: false,
    isClosingScene: true,
    showPartNumber: true,
    showMovieTitle: false,
    beatLabel: 'El desenlace',
    emotion: 'climax',
  });
  assert.doesNotMatch(finalPartClosingAss, /▶ PARTE 4/);
});

test('Purple Cow 6 Viral Growth Laws appear in ES/EN master prompts and Token Lab prompt', () => {
  const esPrompt = buildCineStudioV3MasterPrompt({
    title: 'Inception',
    year: 2010,
    lang: 'ES',
    partCount: 3,
    targetPartDurationSec: 55,
    viralClipCount: 2,
    durationMs: 8_880_000,
    includeHookB: true,
  });
  assert.match(esPrompt, /1\.7 segundos/i);
  assert.match(esPrompt, /MUESTRA, NO EXPLIQUES/i);
  assert.match(esPrompt, /Vaca Púrpura/i);
  assert.match(esPrompt, /WATCH TIME \/ BUCLE ABIERTO/i);
  assert.match(esPrompt, /beatLabel/);
  assert.match(esPrompt, /calloutText/);

  const enPrompt = buildCineStudioV3MasterPrompt({
    title: 'Inception',
    year: 2010,
    lang: 'EN',
    partCount: 3,
    targetPartDurationSec: 55,
    viralClipCount: 2,
    durationMs: 8_880_000,
    includeHookB: true,
  });
  assert.match(enPrompt, /1\.7-SECOND SCROLL RULE/i);
  assert.match(enPrompt, /SHOW, DON'T TELL/i);
  assert.match(enPrompt, /Purple-Cow/i);
  assert.match(enPrompt, /WATCH-TIME OPEN LOOP/i);
  assert.match(enPrompt, /IDENTIFY & INNOVATE/i);
  assert.match(enPrompt, /beatLabel/);
  assert.match(enPrompt, /calloutText/);

  const tokenPrompt = buildTokenLabStudioPrompt(
    {
      title: 'Inception',
      year: 2010,
      lang: 'ES',
      partCount: 3,
      targetPartDurationSec: 55,
      viralClipCount: 2,
      viralClipDurationSec: 30,
      spoilerFree: false,
      captionPreset: 'viral_karaoke',
      exportProfile: 'viral_growth_55s',
    },
    ''
  );
  assert.match(tokenPrompt, /REGLA 1\.7 s/);
  assert.match(tokenPrompt, /VACA PÚRPURA/);
  assert.match(tokenPrompt, /BUCLE ABIERTO/);
});

test('validateCineStudioV3Script and parseExternalRecapScriptJson preserve beatLabel and calloutText', () => {
  const sampleV3 = {
    schemaVersion: '3.0',
    movie: 'Inception',
    year: 2010,
    language: 'es-ES',
    sourceReference: { mode: 'lightweight_research', durationMs: 600_000 },
    style: { framing: 'cinematic_hybrid', colorGrade: 'dark_thriller', subtitlePreset: 'viral_karaoke' },
    parts: [
      {
        part: 1,
        hookTitle: 'NUNCA DUERMAS AQUÍ',
        targetDuration: 55,
        segments: [
          {
            id: 'p1_s1',
            type: 'narrator',
            text: 'Solo tiene 48 horas para plantar una idea imposible.',
            emotion: 'intrigue',
            beatLabel: 'La apuesta imposible',
            calloutText: '48 HORAS',
            visuals: [{ start: '00:00:10.000', end: '00:00:15.000', verification: { status: 'research_inferred', referenceIds: [] } }],
          },
          {
            id: 'p1_s2',
            type: 'clip',
            start: '00:00:16.000',
            end: '00:00:20.000',
            dialogue: 'No es un sueño cualquiera.',
            beatLabel: 'El aviso',
            calloutText: 'NIVEL 3',
            verification: { status: 'srt_inferred', referenceIds: [] },
          },
        ],
        cliffhanger: 'Y la peonza nunca cayó.',
      },
    ],
  };

  const validated = validateCineStudioV3Script(sampleV3, { durationMs: 600_000 });
  assert.ok(validated.script);
  assert.equal(validated.script.parts[0].segments[0].beatLabel, 'La apuesta imposible');
  assert.equal(validated.script.parts[0].segments[0].calloutText, '48 HORAS');
  assert.equal(validated.script.parts[0].segments[1].beatLabel, 'El aviso');
  assert.equal(validated.script.parts[0].segments[1].calloutText, 'NIVEL 3');

  const parsed = parseExternalRecapScriptJson(JSON.stringify(sampleV3));
  assert.equal(parsed.parts[0].segments[0].beatLabel, 'La apuesta imposible');
  assert.equal(parsed.parts[0].segments[0].calloutText, '48 HORAS');
  assert.equal(parsed.parts[0].segments[1].beatLabel, 'El aviso');
  assert.equal(parsed.parts[0].segments[1].calloutText, 'NIVEL 3');
});
