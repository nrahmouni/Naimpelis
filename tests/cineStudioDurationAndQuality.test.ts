import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCineStudioV3MasterPrompt,
  buildCineStudioV3MinimalExample,
  CINESTUDIO_V3_EXPORT_PROFILES,
  computeCineStudioPartDurationBudget,
  parseV3TimestampToSec,
  validateCineStudioV3Script,
  type CineStudioV3Script,
} from '../shared/cineStudioV3.ts';
import {
  estimateSceneRenderedDurationSec,
  reconcilePartDurationsToMinimum,
} from '../shared/cineStudioDurationReconciler.ts';
import { buildTokenLabStudioPrompt } from '../shared/cineStudioTokenLabPrompt.ts';
import { buildFramingVideoFilter } from '../server/services/cineStudioEngine.ts';
import type { CineStudioPartMeta, CineStudioSceneClip } from '../shared/cineStudioTypes.ts';

function loadHopeFixture(): CineStudioV3Script {
  const fixturePath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/CineStudio_Hope_V3_Final_2bb0fb64.json'
  );
  return JSON.parse(fs.readFileSync(fixturePath, 'utf8')) as CineStudioV3Script;
}

function hopePartToScenes(script: CineStudioV3Script): {
  scenes: CineStudioSceneClip[];
  partMeta: CineStudioPartMeta[];
} {
  const scenes: CineStudioSceneClip[] = [];
  const partMeta: CineStudioPartMeta[] = [];

  for (const part of script.parts) {
    partMeta.push({
      partNumber: part.part,
      hookTitle: part.hookTitle,
      targetDurationSec: part.targetDuration,
    });
    const partIndex = part.part - 1;
    for (const seg of part.segments) {
      if (seg.type === 'clip') {
        const s = parseV3TimestampToSec(seg.start) ?? 0;
        const e = parseV3TimestampToSec(seg.end) ?? s + 3.5;
        scenes.push({
          id: seg.id,
          partIndex,
          actTitle: part.hookTitle,
          sourceStartSec: s,
          sourceDurationSec: Math.max(2.2, e - s),
          trimInSec: 0,
          trimOutSec: 0,
          speed: 1.0,
          transition: 'cut',
          narrationText: '',
          subtitleText: seg.dialogue || '',
          wordTimestamps: [],
          keepOriginalDialogue: true,
          originalVolume: 1.0,
          focalPanRatio: 0.5,
          audioPeakScore: 0.8,
        });
      } else {
        const visuals = seg.visuals.map((v) => {
          const vs = parseV3TimestampToSec(v.start) ?? 0;
          const ve = parseV3TimestampToSec(v.end) ?? vs + 2.2;
          return {
            startSec: vs,
            endSec: Math.max(vs + 0.5, ve),
            camera: v.camera || 'static',
            playbackRate: v.playbackRate ?? 1.0,
          };
        });
        const visTotal = visuals.reduce((acc, v) => acc + (v.endSec - v.startSec), 0);
        const words = seg.text.trim().split(/\s+/).filter(Boolean).length;
        // Simulate real Edge Neural TTS duration at voice.speed=1.1 (~3.35 words/sec)
        const simulatedTtsDur = Number((words / 3.35).toFixed(3));
        scenes.push({
          id: seg.id,
          partIndex,
          actTitle: part.hookTitle,
          sourceStartSec: visuals[0]?.startSec ?? 0,
          sourceDurationSec: Number(Math.max(2.2, visTotal).toFixed(3)),
          trimInSec: 0,
          trimOutSec: 0,
          speed: 1.0,
          transition: 'cut',
          narrationText: seg.text,
          subtitleText: seg.text,
          wordTimestamps: [],
          narrationDurationSec: simulatedTtsDur,
          narrationDelaySec: 0,
          keepOriginalDialogue: false,
          originalVolume: 0.06,
          focalPanRatio: 0.5,
          audioPeakScore: 0.6,
          visuals,
        });
      }
    }
  }

  return { scenes, partMeta };
}

test('computeCineStudioPartDurationBudget guarantees >= targetDuration across all presets', () => {
  for (const targetSec of [45, 55, 65, 75, 90]) {
    for (const lang of ['es-ES', 'en-US']) {
      const budget = computeCineStudioPartDurationBudget({
        targetDurationSec: targetSec,
        targetNarrationRatio: 0.8,
        language: lang,
        exportProfile: targetSec <= 55 ? 'viral_growth_55s' : targetSec <= 75 ? 'viral_standard_75s' : 'classic',
      });
      const expectedSecAtMinWords = budget.minWords / budget.wordsPerSec + budget.clipTargetSec;
      assert.ok(
        expectedSecAtMinWords >= targetSec + 1.5,
        `Expected minWords (${budget.minWords}) + clips (${budget.clipTargetSec}s) at ${budget.wordsPerSec} wps to yield >= ${targetSec + 1.5}s, got ${expectedSecAtMinWords.toFixed(1)}s`
      );
      assert.ok(budget.idealMinSec >= targetSec + 2);
      assert.ok(budget.maxWords > budget.minWords);
      assert.equal(budget.minVisualCoverageSec, targetSec);
    }
  }
});

test('master prompt and TokenLab prompt enforce minimum duration and calibrated word count', () => {
  const esPrompt = buildCineStudioV3MasterPrompt({
    title: 'Hope',
    year: 2026,
    lang: 'ES',
    partCount: 1,
    targetPartDurationSec: 55,
    exportProfile: 'viral_growth_55s',
    includeRecapParts: true,
    includeViralClips: true,
  });
  assert.match(esPrompt, /DURACIÓN MÍNIMA OBLIGATORIA \(>= 55s\/parte/);
  assert.match(esPrompt, /MÍNIMO 55s c\/u/);
  assert.match(esPrompt, /COBERTURA VISUAL OBLIGATORIA/);
  assert.match(esPrompt, /80% narración \/ 20% clips explosivos/);

  const enPrompt = buildCineStudioV3MasterPrompt({
    title: 'Hope',
    year: 2026,
    lang: 'EN',
    partCount: 1,
    targetPartDurationSec: 55,
    exportProfile: 'viral_growth_55s',
    includeRecapParts: true,
    includeViralClips: false,
  });
  assert.match(enPrompt, /STRICT MINIMUM DURATION \(>= 55s\/part/);
  assert.match(enPrompt, /VISUAL COVERAGE RULE/);

  const tokenLabPrompt = buildTokenLabStudioPrompt(
    {
      title: 'Hope',
      year: 2026,
      lang: 'ES',
      partCount: 1,
      targetPartDurationSec: 55,
      viralClipCount: 1,
      viralClipDurationSec: 35,
      spoilerFree: false,
      exportProfile: 'viral_growth_55s',
    },
    ''
  );
  assert.match(tokenLabPrompt, /MÍNIMO 55 s/);
  assert.doesNotMatch(tokenLabPrompt, /máximo dos segmentos de narración/i);
});

test('V3 validation flags PART_DURATION_UNDER_TARGET on the real Hope Part 1 fixture', () => {
  const hopeScript = loadHopeFixture();
  const validation = validateCineStudioV3Script(hopeScript, {
    sourceDurationSec: 9405,
  });
  const durationIssue = validation.issues.find(
    (issue) => issue.code === 'PART_DURATION_UNDER_TARGET' && issue.part === 1
  );
  assert.ok(durationIssue, 'Expected PART_DURATION_UNDER_TARGET warning on Hope Part 1');
  assert.equal(durationIssue.severity, 'warning');
});

test('reconcilePartDurationsToMinimum brings real Hope Part 1 (~46.6s) cleanly to >= 55.0s inside movie bounds', () => {
  const hopeScript = loadHopeFixture();
  const { scenes, partMeta } = hopePartToScenes(hopeScript);
  const sourceDurationSec = 9405;

  const part1BeforeEst = scenes
    .filter((s) => s.partIndex === 0)
    .reduce(
      (acc, sc) =>
        acc +
        estimateSceneRenderedDurationSec(sc, {
          voiceRate: 1.1,
          clipPlaybackRate: 1.04,
          language: 'es-ES',
          narrationEnabled: true,
        }),
      0
    );
  assert.ok(
    part1BeforeEst < 50,
    `Expected broken Hope Part 1 to estimate < 50s before fix, got ${part1BeforeEst.toFixed(1)}s`
  );

  const reconciled = reconcilePartDurationsToMinimum({
    scenes,
    partMeta,
    sourceDurationSec,
    voiceRate: 1.1,
    clipPlaybackRate: 1.04,
    language: 'es-ES',
    narrationEnabled: true,
  });

  const part1Adj = reconciled.adjustments.find((a) => a.partNumber === 1);
  assert.ok(part1Adj, 'Expected Part 1 to be reconciled');
  assert.ok(
    part1Adj.afterSec >= 55.0,
    `Expected reconciled Part 1 >= 55.0s, got ${part1Adj.afterSec}s`
  );
  assert.equal(part1Adj.stillShortSec, 0);
  for (const adj of reconciled.adjustments) {
    assert.ok(
      adj.afterSec >= adj.targetDurationSec,
      `Expected Part ${adj.partNumber} >= ${adj.targetDurationSec}s, got ${adj.afterSec}s`
    );
  }

  // Opening cold hook remains instant (0s lead-in delay)
  assert.equal(reconciled.scenes[0].narrationDelaySec ?? 0, 0);

  // Clips relaxed to natural 1.0x speed, TikTok narrator voice NEVER slowed down (< 1.0), all shots inside movie bounds
  for (const sc of reconciled.scenes) {
    if (sc.keepOriginalDialogue) {
      assert.equal(sc.speed, 1.0);
    } else if (sc.voiceAtempoOverride !== undefined) {
      assert.ok(sc.voiceAtempoOverride >= 1.0, `Voice should never be slowed down, got ${sc.voiceAtempoOverride}`);
    }
    assert.ok(sc.sourceStartSec + sc.sourceDurationSec <= sourceDurationSec);
    for (const v of sc.visuals || []) {
      assert.ok(v.endSec > v.startSec);
      assert.ok(v.endSec <= sourceDurationSec);
    }
  }
});

test('reconcilePartDurationsToMinimum caps expansion and warns on drastically short scripts', () => {
  const tinyScenes: CineStudioSceneClip[] = [
    {
      id: 'p1_s1',
      partIndex: 0,
      actTitle: 'Tiny',
      sourceStartSec: 100,
      sourceDurationSec: 5,
      trimInSec: 0,
      trimOutSec: 0,
      speed: 1,
      transition: 'cut',
      narrationText: 'Esto es demasiado corto para un resumen completo.',
      subtitleText: 'Esto es demasiado corto para un resumen completo.',
      wordTimestamps: [],
      narrationDurationSec: 4.0,
      keepOriginalDialogue: false,
      originalVolume: 0.06,
      focalPanRatio: 0.5,
      audioPeakScore: 0.5,
    },
    {
      id: 'p1_s2',
      partIndex: 0,
      actTitle: 'Tiny',
      sourceStartSec: 200,
      sourceDurationSec: 4,
      trimInSec: 0,
      trimOutSec: 0,
      speed: 1,
      transition: 'cut',
      narrationText: '',
      subtitleText: 'Corre.',
      wordTimestamps: [],
      keepOriginalDialogue: true,
      originalVolume: 1,
      focalPanRatio: 0.5,
      audioPeakScore: 0.8,
    },
  ];
  const res = reconcilePartDurationsToMinimum({
    scenes: tinyScenes,
    partMeta: [{ partNumber: 1, hookTitle: 'Tiny', targetDurationSec: 55 }],
    sourceDurationSec: 3600,
    voiceRate: 1.1,
    clipPlaybackRate: 1.0,
    language: 'es-ES',
  });
  assert.ok(res.warnings.length >= 1, 'Expected warning for drastically short 8s script vs 55s target');
  assert.ok(res.adjustments[0].afterSec < 20, 'Should NOT absurdly stretch an 8s script to 55s');
});

test('global CineStudio export and rendering quality defaults are upgraded', () => {
  assert.ok(CINESTUDIO_V3_EXPORT_PROFILES.balanced.crf720 <= 21);
  assert.ok(CINESTUDIO_V3_EXPORT_PROFILES.balanced.crf1080 <= 19);
  assert.ok(CINESTUDIO_V3_EXPORT_PROFILES.balanced.audioBitrateKbps >= 160);
  assert.ok(CINESTUDIO_V3_EXPORT_PROFILES.high.audioBitrateKbps >= 192);

  const example = buildCineStudioV3MinimalExample({
    title: 'Hope',
    lang: 'ES',
    exportProfile: 'viral_growth_55s',
  });
  assert.equal(example.export?.qualityProfile, 'balanced');
  assert.equal(example.export?.fps, 30);
  assert.equal(example.style?.colorGrade, 'topaz_4k_crisp');
  assert.equal(example.audio?.clipPlaybackRate, 1.0);
  assert.equal(example.voice?.speed, 1.1);

  for (const mode of ['cinematic_hybrid', 'full_vertical', 'letterbox_blur', 'letterbox_black'] as const) {
    const filter = buildFramingVideoFilter({
      aspectRatio: '9:16',
      reframeMode: mode,
      targetW: 720,
      targetH: 1280,
      vPrep: 'setpts=PTS-STARTPTS',
      pan: 0.5,
      dynamicZoom: false,
      camera: 'static',
      durationSec: 4,
      applyCamera: false,
    });
    assert.ok(
      filter.includes('flags=lanczos'),
      `Expected flags=lanczos in buildFramingVideoFilter for ${mode}, got: ${filter}`
    );
  }
});
