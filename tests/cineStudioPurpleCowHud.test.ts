import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildViralRetentionHudAss,
  extractViralCalloutChip,
  isPurpleCowHudStyle,
  resolveSceneBeatLabel,
  validateViralHudAssBounds,
} from '../shared/studioViralHud.ts';
import {
  buildCineStudioV3MasterPrompt,
  validateCineStudioV3Script,
} from '../shared/cineStudioV3.ts';
import { parseExternalRecapScriptJson } from '../shared/studioChatPrompt.ts';
import { buildTokenLabStudioPrompt } from '../shared/cineStudioTokenLabPrompt.ts';
import {
  buildAssSubtitleDocument,
  buildFramingVideoFilter,
  buildSceneAudioFilterGraph,
  snapClipWindowToSrtCues,
} from '../server/services/cineStudioEngine.ts';
import { reconcilePartDurationsToMinimum } from '../shared/cineStudioDurationReconciler.ts';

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

test('ASS vector pills and dots use strictly non-negative coordinates with \\an7\\pos top-left placement and no \\fscx drift', () => {
  const ass = buildViralRetentionHudAss({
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
    isClosingScene: true,
    showPartNumber: true,
    showMovieTitle: false,
    hookTitle: 'LO QUE DESCUBRIERON CAMBIÓ TODO',
    spokenText: 'Solo tenían 48 horas antes del colapso.',
    emotion: 'twist',
    watermarkEnabled: true,
    watermarkText: '@riffantv',
  });

  const vectorLines = ass.split('\n').filter((line) => line.includes('\\p1}'));
  assert.ok(vectorLines.length >= 7, `expected at least 7 vector events, got ${vectorLines.length}`);
  for (const line of vectorLines) {
    assert.match(line, /\\an7\\pos\(\d+,\d+\)/, `expected \\an7\\pos in vector line: ${line}`);
    assert.doesNotMatch(line, /\\fscx|\\fscy/, `scale tag would drift \\an7 vs \\an5 in: ${line}`);
    const drawingMatch = line.match(/\\p1\}([^\{]+)\{\\p0\}/);
    assert.ok(drawingMatch, `missing drawing body in: ${line}`);
    const nums = (drawingMatch[1].match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    assert.ok(nums.length > 0);
    for (const n of nums) {
      assert.ok(n >= 0, `expected non-negative vector coord, got ${n} in: ${line}`);
    }
  }
});

test('resolveSceneBeatLabel rejects long seg.reason sentences and short opening scenes suppress stacked callout chips', () => {
  assert.equal(
    resolveSceneBeatLabel({
      actTitle: 'Frase cumbre que desata la cadena de eventos',
      emotion: 'twist',
      sceneIndexInPart: 2,
      totalScenesInPart: 5,
      isEnglish: false,
    }),
    'El giro'
  );

  assert.equal(
    resolveSceneBeatLabel({
      actTitle: 'Confirma el secuestro y rescate inmediato',
      emotion: 'intrigue',
      sceneIndexInPart: 1,
      totalScenesInPart: 5,
      isEnglish: false,
    }),
    'Crece la tensión'
  );

  // Short opening scene (< 4.2s) must not stack a second white callout pill on top of hook card
  assert.equal(
    extractViralCalloutChip({
      explicitCalloutText: '48 HORAS',
      spokenText: 'Solo tenían 48 horas.',
      durationSec: 3.6,
      isOpeningScene: true,
    }),
    null
  );
});

test('buildFramingVideoFilter protects faces on unverified ultra-wide sources in cinematic_hybrid mode', () => {
  const ultraWideUnverified = buildFramingVideoFilter({
    aspectRatio: '9:16',
    reframeMode: 'cinematic_hybrid',
    targetW: 720,
    targetH: 1280,
    vPrep: 'setpts=PTS-STARTPTS',
    pan: 0.5,
    dynamicZoom: false,
    camera: 'static',
    durationSec: 4,
    applyCamera: false,
    sourceWidth: 1720,
    sourceHeight: 720,
  });
  assert.match(ultraWideUnverified, /scale=734:538:force_original_aspect_ratio=increase:flags=lanczos/);

  const standard16x9 = buildFramingVideoFilter({
    aspectRatio: '9:16',
    reframeMode: 'cinematic_hybrid',
    targetW: 720,
    targetH: 1280,
    vPrep: 'setpts=PTS-STARTPTS',
    pan: 0.5,
    dynamicZoom: false,
    camera: 'static',
    durationSec: 4,
    applyCamera: false,
    sourceWidth: 1280,
    sourceHeight: 720,
  });
  assert.match(standard16x9, /scale=892:832:force_original_aspect_ratio=increase:flags=lanczos/);
});

test('reconcilePartDurationsToMinimum caps narrationDelaySec at 0.15s to prevent dead-silence gaps', () => {
  const res = reconcilePartDurationsToMinimum({
    scenes: [
      {
        id: 's1',
        partIndex: 0,
        actTitle: '',
        sourceStartSec: 100,
        sourceDurationSec: 5,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        transition: 'cut',
        narrationText: 'Un hombre descubre una verdad oculta en medio del desierto durante la noche.',
        subtitleText: 'Un hombre descubre una verdad oculta.',
        wordTimestamps: [],
        narrationDurationSec: 4.5,
        keepOriginalDialogue: false,
        originalVolume: 0.06,
        focalPanRatio: 0.5,
        audioPeakScore: 0.6,
      },
      {
        id: 's2',
        partIndex: 0,
        actTitle: '',
        sourceStartSec: 140,
        sourceDurationSec: 5,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        transition: 'cut',
        narrationText: 'La persecución empieza justo antes del amanecer sin una sola salida segura.',
        subtitleText: 'La persecución empieza.',
        wordTimestamps: [],
        narrationDurationSec: 4.5,
        keepOriginalDialogue: false,
        originalVolume: 0.06,
        focalPanRatio: 0.5,
        audioPeakScore: 0.6,
      },
      {
        id: 's3',
        partIndex: 0,
        actTitle: '',
        sourceStartSec: 180,
        sourceDurationSec: 5,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        transition: 'cut',
        narrationText: '',
        subtitleText: 'Corre antes de que cierren.',
        wordTimestamps: [],
        keepOriginalDialogue: true,
        originalVolume: 1,
        focalPanRatio: 0.5,
        audioPeakScore: 0.85,
      },
    ],
    partMeta: [{ partNumber: 1, hookTitle: 'TEST', targetDurationSec: 25 }],
    sourceDurationSec: 3600,
    voiceRate: 1.1,
    clipPlaybackRate: 1.0,
    language: 'es-ES',
  });

  for (const sc of res.scenes) {
    assert.ok(
      (sc.narrationDelaySec ?? 0) <= 0.15,
      `expected narrationDelaySec <= 0.15s on ${sc.id}, got ${sc.narrationDelaySec}`
    );
  }
});

test('HUD hides PARTE 1 / 1 on single-part videos, propagates fontName, and passes validateViralHudAssBounds', () => {
  const singlePartAss = buildViralRetentionHudAss({
    width: 720,
    height: 1280,
    durationSec: 5.2,
    isVertical: true,
    isEnglish: false,
    partNumber: 1,
    totalParts: 1,
    sceneIndexInPart: 1,
    totalScenesInPart: 4,
    isOpeningScene: false,
    isClosingScene: false,
    showPartNumber: true,
    showMovieTitle: false,
    beatLabel: 'El giro',
    emotion: 'twist',
    fontName: 'Noto Sans',
  });
  assert.doesNotMatch(singlePartAss, /PARTE 1 \/ 1/);
  assert.match(singlePartAss, /Style: HookDark,Noto Sans,/);
  assert.match(singlePartAss, /Style: BeatTitle,Noto Sans,/);
  assert.deepEqual(validateViralHudAssBounds(singlePartAss, 720, 1280), { ok: true, issues: [] });

  const broken =
    '[Events]\nDialogue: 10,0:00:00.00,0:00:02.00,HudVec,,0,0,0,,{\\an7\\pos(10,10)\\p1}m -20 0 l 40 0 l 40 40 l -20 40{\\p0}';
  const badReport = validateViralHudAssBounds(broken, 720, 1280);
  assert.equal(badReport.ok, false);
  assert.ok(badReport.issues.length >= 1);
});

test('snapClipWindowToSrtCues clamps pre-roll and post-roll against adjacent SRT cues', () => {
  const cues = [
    { startSec: 428.0, endSec: 430.347, text: 'Daniel, estoy orgulloso de ti.' },
    { startSec: 430.40, endSec: 433.867, text: 'Secuestraron a Jane para agarrarme.' },
    { startSec: 433.92, endSec: 436.10, text: 'No mires atrás.' },
  ];
  const res = snapClipWindowToSrtCues({
    startSec: 430.65,
    endSec: 433.60,
    cues,
    preRollSec: 0.25,
    postRollSec: 0.25,
  });
  // Must stay strictly after Cue 1 ends (430.347 + 0.04 = 430.387) and before Cue 3 starts (433.92 - 0.04 = 433.88)
  assert.ok(res.startSec >= 430.387, `expected startSec >= 430.387, got ${res.startSec}`);
  assert.ok(res.endSec <= 433.88, `expected endSec <= 433.88, got ${res.endSec}`);
});

test('buildAssSubtitleDocument centers 9:16 margins symmetrically and bridges tiny cue gaps (< 0.25s)', () => {
  const ass = buildAssSubtitleDocument({
    width: 720,
    height: 1280,
    preset: 'clean_white',
    cues: [
      { startSec: 0.05, endSec: 0.42, text: '¿Y si una' },
      { startSec: 0.49, endSec: 1.20, text: 'sola filtración' },
    ],
  });

  const mainStyle = ass.split('\n').find((l) => l.startsWith('Style: Main,')) || '';
  const styleCols = mainStyle.split(',');
  // MarginL = col 19, MarginR = col 20
  assert.equal(styleCols[19], styleCols[20], `expected symmetric MarginL === MarginR in: ${mainStyle}`);

  const dlgLines = ass.split('\n').filter((l) => l.startsWith('Dialogue:'));
  assert.equal(dlgLines.length, 2);
  const firstEnd = dlgLines[0].split(',')[2];
  const secondStart = dlgLines[1].split(',')[1];
  assert.equal(firstEnd, secondStart, `expected micro-gap bridged (${firstEnd} vs ${secondStart})`);
});

test('buildSceneAudioFilterGraph fully omits movie audio when origVol=0 and carves vocal band when ducked', () => {
  const mutedGraph = buildSceneAudioFilterGraph({
    useSrcAudio: true,
    hasNarAudio: true,
    duckingEnabled: true,
    isInterleavedScene: false,
    isPureOriginalMode: false,
    aPrep: 'asetpts=PTS-STARTPTS',
    atempoChain: '',
    origVol: 0,
    narPresenceChain: 'aresample=48000,aformat=channel_layouts=stereo',
    duckAttackMs: 25,
    duckReleaseMs: 280,
    finalTargetDur: 4.0,
  });
  assert.doesNotMatch(mutedGraph, /\[orig\]/);
  assert.doesNotMatch(mutedGraph, /sidechaincompress/);

  const duckedGraph = buildSceneAudioFilterGraph({
    useSrcAudio: true,
    hasNarAudio: true,
    duckingEnabled: true,
    isInterleavedScene: false,
    isPureOriginalMode: false,
    aPrep: 'asetpts=PTS-STARTPTS',
    atempoChain: '',
    origVol: 0.04,
    narPresenceChain: 'aresample=48000,aformat=channel_layouts=stereo',
    duckAttackMs: 25,
    duckReleaseMs: 280,
    finalTargetDur: 4.0,
  });
  assert.match(duckedGraph, /equalizer=f=1400:t=q:w=0\.8:g=-16/);
  assert.match(duckedGraph, /equalizer=f=2800:t=q:w=1\.0:g=-12/);
  assert.match(duckedGraph, /sidechaincompress=threshold=0\.008:ratio=12\.0/);
});

test('reconcilePartDurationsToMinimum caps narrator trailing silence breath to <=0.55s on short scripts', () => {
  const res = reconcilePartDurationsToMinimum({
    scenes: [
      {
        id: 'p1_s1',
        partIndex: 0,
        actTitle: 'Hook',
        sourceStartSec: 10,
        sourceDurationSec: 3.0,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        transition: 'cut',
        narrationText: 'Todo empezó con una filtración imposible de frenar.',
        narrationDurationSec: 2.5,
        subtitleText: 'Todo empezó con una filtración imposible de frenar.',
        wordTimestamps: [],
        keepOriginalDialogue: false,
        originalVolume: 0.04,
        focalPanRatio: 0.5,
        audioPeakScore: 0.8,
      },
      {
        id: 'p1_s2',
        partIndex: 0,
        actTitle: 'Contexto',
        sourceStartSec: 40,
        sourceDurationSec: 4.0,
        trimInSec: 0,
        trimOutSec: 0,
        speed: 1,
        transition: 'cut',
        narrationText: 'Al día siguiente nadie sabía quién filtró el archivo.',
        narrationDurationSec: 3.2,
        subtitleText: 'Al día siguiente nadie sabía quién filtró el archivo.',
        wordTimestamps: [],
        keepOriginalDialogue: false,
        originalVolume: 0.04,
        focalPanRatio: 0.5,
        audioPeakScore: 0.7,
      },
    ],
    partMeta: [{ partNumber: 1, hookTitle: 'TEST', targetDurationSec: 45 }],
    sourceDurationSec: 3600,
    voiceRate: 1.1,
    clipPlaybackRate: 1.0,
    language: 'es-ES',
  });
  const s2 = res.scenes.find((s) => s.id === 'p1_s2');
  assert.ok(s2);
  // Base est ~3.45s; with <=0.55s cap must stay well under 4.2s instead of stretching +3.2s into dead silence
  assert.ok(
    (s2.minRenderedDurationSec ?? 0) <= 4.3,
    `expected narrator minRenderedDurationSec <= 4.3s, got ${s2.minRenderedDurationSec}`
  );
  assert.ok(res.warnings.length >= 1, 'expected honest short-script warning');
});

test('ClipDialogue strips HTML/ASS tags and prevents overlapping word-level karaoke events', () => {
  const ass = buildAssSubtitleDocument({
    width: 720,
    height: 1280,
    preset: 'viral_karaoke',
    isClipDialogue: true,
    cues: [
      {
        startSec: 0,
        endSec: 2.0,
        isClipDialogue: true,
        text: '<i>{\\an8}Corre</i> ahora',
        words: [
          { text: '<i>{\\an8}Corre</i>', startSec: 0.1, endSec: 0.9 },
          { text: 'ahora', startSec: 0.45, endSec: 1.0 },
          { text: 'mismo', startSec: 0.95, endSec: 1.6 },
        ],
      },
    ],
  });

  assert.doesNotMatch(ass, /<i>|<\/i>|\\an8/i);
  const dlgLines = ass.split('\n').filter((l) => l.startsWith('Dialogue:'));
  assert.ok(dlgLines.length >= 2);
  const toCs = (ts: string): number => {
    const m = ts.match(/^(\d+):(\d{2}):(\d{2})\.(\d{2})$/);
    return m ? Number(m[1]) * 360000 + Number(m[2]) * 6000 + Number(m[3]) * 100 + Number(m[4]) : 0;
  };
  for (let i = 0; i < dlgLines.length - 1; i += 1) {
    const curEnd = toCs(dlgLines[i].split(',')[2]);
    const nextStart = toCs(dlgLines[i + 1].split(',')[1]);
    assert.ok(curEnd <= nextStart, `expected non-overlapping ClipDialogue events: ${dlgLines[i]} vs ${dlgLines[i + 1]}`);
  }
});

test('Main karaoke wraps two long words across two lines and clamps negative event overlaps', () => {
  const ass = buildAssSubtitleDocument({
    width: 720,
    height: 1280,
    preset: 'viral_karaoke',
    cues: [
      {
        startSec: 0.0,
        endSec: 1.8,
        text: 'Extraordinariamente desafortunadamente',
        words: [
          { text: 'Extraordinariamente', startSec: 0.1, endSec: 0.9 },
          { text: 'desafortunadamente', startSec: 0.95, endSec: 1.7 },
        ],
      },
      {
        startSec: 1.6,
        endSec: 2.5,
        text: 'llegaron tarde',
      },
    ],
  });
  const dlgLines = ass.split('\n').filter((l) => l.startsWith('Dialogue:'));
  assert.ok(dlgLines.length >= 2);
  assert.match(dlgLines[0], /\\N/, 'expected two overly long words wrapped onto 2 lines');

  const toCs = (ts: string): number => {
    const m = ts.match(/^(\d+):(\d{2}):(\d{2})\.(\d{2})$/);
    return m ? Number(m[1]) * 360000 + Number(m[2]) * 6000 + Number(m[3]) * 100 + Number(m[4]) : 0;
  };
  for (let i = 0; i < dlgLines.length - 1; i += 1) {
    const curEnd = toCs(dlgLines[i].split(',')[2]);
    const nextStart = toCs(dlgLines[i + 1].split(',')[1]);
    assert.ok(curEnd <= nextStart, `expected clamped non-overlapping Main events: ${dlgLines[i]} vs ${dlgLines[i + 1]}`);
  }
});

test('extractViralCalloutChip suppresses callout chips on short closing scenes so CTA pill never collides', () => {
  const chip = extractViralCalloutChip({
    explicitCalloutText: '48 HORAS',
    spokenText: 'Solo tenían 48 horas.',
    emotion: 'twist',
    durationSec: 2.5,
    isClosingScene: true,
  });
  assert.equal(chip, null);

  const longClosingChip = extractViralCalloutChip({
    explicitCalloutText: '48 HORAS',
    spokenText: 'Solo tenían 48 horas.',
    emotion: 'twist',
    durationSec: 4.5,
    isClosingScene: true,
  });
  assert.ok(longClosingChip);
  assert.ok(
    longClosingChip.endSec <= 4.5 - 1.65,
    `expected chip to finish before closing CTA pill (<= 2.85s), got ${longClosingChip.endSec}`
  );
});

