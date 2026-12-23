import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInitialPartRenderProgress,
  classifyNarrationOverflow,
  updatePartProgressEntry,
  validateProjectForRender,
} from './cineStudioExportGuard.ts';
import type { CineStudioProject, CineStudioSceneClip } from './cineStudioTypes.ts';

function makeScene(overrides: Partial<CineStudioSceneClip>): CineStudioSceneClip {
  return {
    id: 'p1_s1',
    partIndex: 0,
    actTitle: 'Parte 1',
    sourceStartSec: 10,
    sourceDurationSec: 5,
    trimInSec: 0,
    trimOutSec: 0,
    speed: 1,
    transition: 'cut',
    narrationText: 'Texto narrado de prueba.',
    subtitleText: 'Texto narrado de prueba.',
    wordTimestamps: [],
    keepOriginalDialogue: false,
    originalVolume: 0.2,
    focalPanRatio: 0.5,
    audioPeakScore: 0.5,
    ...overrides,
  };
}

function makeProject(overrides: Partial<CineStudioProject> = {}): CineStudioProject {
  return {
    id: 'csp_test_export',
    title: 'Test Movie',
    preferLang: 'ES',
    partCount: 3,
    targetDurationMin: 3,
    aspectRatio: '9:16',
    resolution: '720p',
    narrativeStyle: 'viral_fast',
    spoilerFree: false,
    colorGrade: 'none',
    subtitlePreset: 'viral_karaoke',
    reframeMode: 'smart_pan',
    introCardEnabled: false,
    watermarkEnabled: false,
    watermarkText: '',
    musicMood: 'none',
    musicVolume: 0.12,
    duckingEnabled: true,
    narrationEnabled: true,
    voiceProvider: 'edge',
    voiceId: 'es-ES-AlvaroNeural',
    voiceRate: 1.05,
    exportDualVertical: false,
    editorialEvidence: true,
    schemaVersion: '3.0',
    originalScriptJson: '{"schemaVersion":"3.0"}',
    status: 'ready',
    progressPct: 100,
    statusMessage: 'Listo',
    analysis: {
      streamResolved: true,
      sourceKind: 'mp4',
      sourceDurationSec: 120,
      detectedAudioStreams: [],
      detectedSubtitleTracks: [],
      extractedSubtitleCuesCount: 0,
      detectedSceneCutsSec: [],
      peakMomentsSec: [],
      visualSamplesAnalyzed: 3,
      antiSpoilerMaxSec: null,
      strategyUsed: 'multimodal_vision_subtitles',
      analyzedAt: Date.now(),
    },
    candidatePool: [],
    scenes: [
      makeScene({
        id: 'p1_s1',
        partIndex: 0,
        sourceStartSec: 10,
        sourceDurationSec: 8,
        visuals: [
          { startSec: 10, endSec: 14, camera: 'static' },
          { startSec: 18, endSec: 22, camera: 'slow_zoom_in' },
        ],
      }),
      makeScene({
        id: 'p1_s2',
        partIndex: 0,
        sourceStartSec: 13, // overlaps previous multi-visual & previous sourceStartSec+sourceDurationSec
        sourceDurationSec: 4,
        keepOriginalDialogue: true,
      }),
      makeScene({ id: 'p2_s1', partIndex: 1, sourceStartSec: 40, sourceDurationSec: 6 }),
      makeScene({ id: 'p3_s1', partIndex: 2, sourceStartSec: 80, sourceDurationSec: 6 }),
    ],
    outputs: { parts: [] },
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

test('allows external V3 script with overlapping source shots, multi-visuals, and unverified lightweight shots', () => {
  const project = makeProject({
    errorReport: {
      movie: 'Test Movie',
      status: 'warnings',
      generatedAt: new Date().toISOString(),
      schemaVersion: '3.0',
      reportVersion: '3.0',
      summary: {
        totalParts: 3,
        totalSegments: 4,
        warningsCount: 2,
        errorsCount: 1,
      },
      issues: [
        {
          part: 1,
          segmentId: 'p1_s2',
          severity: 'warning',
          code: 'FOOTAGE_REUSE_DETECTED',
          message: 'Metraje reutilizado con p1_s1',
          suggestedAction: 'Revisar rango',
        },
        {
          part: 1,
          segmentId: 'p1_s1',
          severity: 'error',
          code: 'UNVERIFIED_SHOT_BLOCKED',
          message: 'Plano no verificado sin paquete visual',
          suggestedAction: 'Verificar opcionalmente',
        },
      ],
    },
  });

  const result = validateProjectForRender(project);
  assert.equal(result.ok, true);
  assert.equal(result.blockingIssues.length, 0);
});

test('still blocks fabricated verification claims and out-of-range timestamps', () => {
  const fabricated = makeProject({
    errorReport: {
      movie: 'Test Movie',
      status: 'needs_correction',
      generatedAt: new Date().toISOString(),
      schemaVersion: '3.0',
      reportVersion: '3.0',
      summary: {
        totalParts: 3,
        totalSegments: 4,
        warningsCount: 0,
        errorsCount: 1,
      },
      issues: [
        {
          part: 1,
          segmentId: 'p1_s1',
          severity: 'error',
          code: 'FABRICATED_VERIFICATION_CLAIM',
          message: 'frame_verified sin paquete visual real',
          suggestedAction: 'Cambiar verification.status a unverified',
        },
      ],
    },
  });

  const fabRes = validateProjectForRender(fabricated);
  assert.equal(fabRes.ok, false);
  assert.equal(fabRes.code, 'QUALITY_GATE_BLOCKED');
  assert.equal(fabRes.canOverride, false);
  assert.equal(fabRes.blockingIssues.length, 1);

  const outOfRange = makeProject({
    scenes: [
      makeScene({ id: 'p1_s1', partIndex: 0, sourceStartSec: 118, sourceDurationSec: 10 }),
      makeScene({ id: 'p2_s1', partIndex: 1, sourceStartSec: 40, sourceDurationSec: 6 }),
      makeScene({ id: 'p3_s1', partIndex: 2, sourceStartSec: 80, sourceDurationSec: 6 }),
    ],
  });
  const rangeRes = validateProjectForRender(outOfRange);
  assert.equal(rangeRes.ok, false);
  assert.equal(rangeRes.code, 'TIMELINE_INVALID');

  // Re-render P2 should ignore an invalid timestamp in P1
  const p2Only = validateProjectForRender(outOfRange, { partNumber: 2 });
  assert.equal(p2Only.ok, true);
});

test('legacy non-external editorialEvidence still rejects overlapping scenes', () => {
  const legacy = makeProject({
    schemaVersion: '1.0',
    originalScriptJson: undefined,
    editorialEvidence: true,
    scenes: [
      makeScene({ id: 's1', partIndex: 0, sourceStartSec: 10, sourceDurationSec: 6 }),
      makeScene({ id: 's2', partIndex: 1, sourceStartSec: 13, sourceDurationSec: 6 }),
      makeScene({ id: 's3', partIndex: 2, sourceStartSec: 40, sourceDurationSec: 6 }),
    ],
  });
  const res = validateProjectForRender(legacy);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'TIMELINE_INVALID');
});

test('classifies narration overflow accurately without bricking normal TTS drift', () => {
  assert.equal(
    classifyNarrationOverflow({
      availableDurationSec: 4.0,
      generatedVoiceDurationSec: 3.9,
      fitMode: 'adaptive',
      maxAdaptRatio: 1.12,
    }),
    'ok'
  );
  assert.equal(
    classifyNarrationOverflow({
      availableDurationSec: 4.0,
      generatedVoiceDurationSec: 4.4,
      fitMode: 'adaptive',
      maxAdaptRatio: 1.12,
    }),
    'tempo_adapted'
  );
  assert.equal(
    classifyNarrationOverflow({
      availableDurationSec: 4.0,
      generatedVoiceDurationSec: 5.8,
      fitMode: 'adaptive',
      maxAdaptRatio: 1.12,
    }),
    'warning'
  );
  assert.equal(
    classifyNarrationOverflow({
      availableDurationSec: 4.0,
      generatedVoiceDurationSec: 19.0,
      fitMode: 'adaptive',
      maxAdaptRatio: 1.12,
    }),
    'error'
  );
});

test('tracks per-part render progress for full export and single-part Re-render P1', () => {
  const project = makeProject({
    outputs: {
      parts: [
        {
          partIndex: 1,
          partKey: 'part-2',
          actTitle: 'Parte 2',
          durationSec: 60,
          sizeBytes: 1_500_000,
          fileName: 'Test_Parte_02.mp4',
          videoUrl: '/api/cinestudio/projects/csp_test_export/files/part-2.mp4',
        },
        {
          partIndex: 2,
          partKey: 'part-3',
          actTitle: 'Parte 3',
          durationSec: 62,
          sizeBytes: 1_600_000,
          fileName: 'Test_Parte_03.mp4',
          videoUrl: '/api/cinestudio/projects/csp_test_export/files/part-3.mp4',
        },
      ],
    },
  });

  const fullInit = buildInitialPartRenderProgress(project);
  assert.equal(fullInit.length, 3);
  assert.equal(fullInit[0].status, 'queued');
  assert.equal(fullInit[1].status, 'queued');
  assert.equal(fullInit[2].status, 'queued');

  const p1Only = buildInitialPartRenderProgress(project, 1);
  assert.equal(p1Only[0].status, 'queued');
  assert.equal(p1Only[1].status, 'completed');
  assert.equal(p1Only[2].status, 'completed');

  const updated = updatePartProgressEntry(p1Only, 0, {
    status: 'rendering_scenes',
    progressPct: 45,
    scenesCompleted: 1,
  });
  assert.equal(updated[0].progressPct, 45);
  assert.equal(updated[1].status, 'completed');
});
