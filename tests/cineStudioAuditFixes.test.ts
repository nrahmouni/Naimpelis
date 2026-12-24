import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  CineStudioProject,
  CineStudioSceneCandidate,
  CineStudioSceneClip,
  CineStudioViralClip,
} from '../shared/cineStudioTypes.ts';
import {
  buildCameraMotionFilter,
  buildFramingVideoFilter,
  computePartProgressBarSpan,
  computeTechnicalQcVerdict,
  splitTextForShortTts,
} from '../server/services/cineStudioEngine.ts';
import { pickWeightedSilenceValleyFrame } from '../server/services/srtAutoCalibrationService.ts';
import { parseHeaderArgsToRecord } from '../server/services/cineStudioLightweightService.ts';
import {
  buildMediaAssetCacheKey,
  isLocalFilesystemPath,
} from '../server/services/cineStudioMediaCacheService.ts';
import {
  canonicalJsonStringify,
  computeRefPackIdempotencyKey,
} from '../server/services/cineStudioJobQueueService.ts';
import { isAllowedCineStudioFileKey } from '../server/services/cineStudioProjectService.ts';
import {
  buildInitialViralClipRenderProgress,
  updateViralClipProgressEntry,
  validateProjectForRender,
} from '../shared/cineStudioExportGuard.ts';
import {
  applyDuplicateScene,
  applySplitScene,
  applySwapSceneCandidate,
  extractEditorialUndoPatch,
  mergeProjectWithEditorialSnapshot,
  mergeSsePayloadIntoProject,
} from '../src/store/cineStudioStoreHelpers.ts';
import {
  computeEffectiveSceneDuration,
  computeTimelineLayout,
} from '../src/components/cinestudio/timelineLayout.ts';

function makeScene(overrides: Partial<CineStudioSceneClip> = {}): CineStudioSceneClip {
  return {
    id: 'sc_1',
    partIndex: 0,
    actTitle: 'Hook',
    sourceStartSec: 100,
    sourceDurationSec: 12,
    trimInSec: 0,
    trimOutSec: 0,
    speed: 1,
    focalPanRatio: 0.5,
    camera: 'static',
    transition: 'cut',
    narrationText: 'Uno dos tres cuatro',
    subtitleText: 'Uno dos tres cuatro',
    narrationVolume: 1,
    originalAudioVolume: 0.2,
    keepOriginalDialogue: false,
    ...overrides,
  };
}

function makeProject(overrides: Partial<CineStudioProject> = {}): CineStudioProject {
  return {
    id: 'proj_test_1',
    createdAt: 1000,
    updatedAt: 1000,
    status: 'ready',
    progressPct: 0,
    statusMessage: 'Listo',
    title: 'Test Movie',
    sourceTitle: 'Test Movie',
    sourceKind: 'movie',
    sourceMediaUrl: 'https://example.com/movie.mp4',
    sourceDurationSec: 5400,
    aspectRatio: '9:16',
    resolution: '1080p',
    reframeMode: 'letterbox_blur',
    colorGrade: 'cinema_teal',
    subtitlePreset: 'hormozi_pop',
    musicMood: 'suspense',
    musicVolume: 0.14,
    duckingEnabled: true,
    narrationEnabled: true,
    voiceId: 'es-ES-AlvaroNeural',
    voiceRate: '+4%',
    watermarkEnabled: false,
    watermarkText: '',
    partCount: 1,
    targetPartDurationSec: 90,
    combinedVideo: false,
    introCardEnabled: false,
    partMeta: [
      {
        partIndex: 0,
        hookTitle: 'Parte 1',
        caption: 'Caption',
        hashtags: ['#cine'],
        endingText: 'Parte 2',
      },
    ],
    scenes: [makeScene()],
    candidatePool: [],
    outputs: { parts: [] },
    ...overrides,
  };
}

test('buildFramingVideoFilter differentiates all 5 framing modes and orders color grade before letterbox pad', () => {
  const base = {
    aspectRatio: '9:16' as const,
    targetW: 1080,
    targetH: 1920,
    vPrep: 'setpts=PTS-STARTPTS',
    pan: 0.5,
    dynamicZoom: false,
    durationSec: 8,
    targetFps: 24,
    applyCamera: false,
    fgColorFilter: 'eq=contrast=1.1',
  };

  const letterbox = buildFramingVideoFilter({ ...base, reframeMode: 'letterbox_black' });
  const blur = buildFramingVideoFilter({ ...base, reframeMode: 'letterbox_blur' });
  const hybrid = buildFramingVideoFilter({ ...base, reframeMode: 'cinematic_hybrid' });
  const smartPan = buildFramingVideoFilter({ ...base, reframeMode: 'smart_pan' });
  const fullVertical = buildFramingVideoFilter({ ...base, reframeMode: 'full_vertical' });

  // All 5 modes produce distinct filter graphs
  const uniqueFilters = new Set([letterbox, blur, hybrid, smartPan, fullVertical]);
  assert.equal(uniqueFilters.size, 5);

  // Foreground uses bicubic scaling and backdrop uses fast 270:480 + gblur=sigma=18
  assert.ok(blur.includes('flags=bicubic'));
  assert.ok(blur.includes('scale=270:480'));
  assert.ok(blur.includes('gblur=sigma=18'));

  // Color grade is applied BEFORE black letterbox pad so bars remain pure black
  const colorIdx = letterbox.indexOf('eq=contrast=1.1');
  const padIdx = letterbox.indexOf('pad=1080:1920');
  assert.ok(colorIdx > 0 && padIdx > colorIdx);
});

test('buildCameraMotionFilter respects targetFps 24/25/30 and uses zoompan or bicubic pan', () => {
  const zoom30 = buildCameraMotionFilter({
    camera: 'slow_zoom_in',
    targetW: 1080,
    targetH: 1920,
    durationSec: 10,
    targetFps: 30,
  });
  assert.ok(zoom30.includes('zoompan='));
  assert.ok(zoom30.includes(':fps=30'));

  const zoom25 = buildCameraMotionFilter({
    camera: 'slow_zoom_out',
    targetW: 1080,
    targetH: 1920,
    durationSec: 10,
    targetFps: 25,
  });
  assert.ok(zoom25.includes(':fps=25'));

  const pan = buildCameraMotionFilter({
    camera: 'pan_left',
    targetW: 1080,
    targetH: 1920,
    durationSec: 8,
    targetFps: 24,
  });
  assert.ok(pan.includes('flags=bicubic'));
  assert.ok(pan.includes('crop=1080:1920'));
});

test('computePartProgressBarSpan computes spans proportional to real duration instead of scene index', () => {
  const scenes = [
    { sourceDurationSec: 5 },
    { sourceDurationSec: 15 },
    { sourceDurationSec: 20 },
  ];
  const s0 = computePartProgressBarSpan(scenes, 0, 5);
  const s1 = computePartProgressBarSpan(scenes, 1, 15);
  const s2 = computePartProgressBarSpan(scenes, 2, 20);

  assert.equal(Number(s0.startFrac.toFixed(3)), 0);
  assert.equal(Number(s0.endFrac.toFixed(3)), 0.125);
  assert.equal(Number(s1.startFrac.toFixed(3)), 0.125);
  assert.equal(Number(s1.endFrac.toFixed(3)), 0.5);
  assert.equal(Number(s2.startFrac.toFixed(3)), 0.5);
  assert.equal(Number(s2.endFrac.toFixed(3)), 1);
});

test('computeTechnicalQcVerdict fails on LUFS/True Peak violations and warns on degraded fallbacks', () => {
  const clean = computeTechnicalQcVerdict({
    integrityOk: true,
    hasAudio: true,
    dimOk: true,
    blackFrameDetected: false,
    freezeDetected: false,
    silenceDetected: false,
    sizeExceeded: false,
    lufsWithinTolerance: true,
    truePeakWithinLimit: true,
    fallbackDegraded: false,
  });
  assert.deepEqual(clean, { passed: true, qcStatus: 'passed' });

  const degraded = computeTechnicalQcVerdict({
    integrityOk: true,
    hasAudio: true,
    dimOk: true,
    blackFrameDetected: false,
    freezeDetected: false,
    silenceDetected: false,
    sizeExceeded: false,
    lufsWithinTolerance: true,
    truePeakWithinLimit: true,
    fallbackDegraded: true,
  });
  assert.deepEqual(degraded, { passed: true, qcStatus: 'passed_with_warnings' });

  const badLufs = computeTechnicalQcVerdict({
    integrityOk: true,
    hasAudio: true,
    dimOk: true,
    blackFrameDetected: false,
    freezeDetected: false,
    silenceDetected: false,
    sizeExceeded: false,
    lufsWithinTolerance: false,
    truePeakWithinLimit: true,
  });
  assert.deepEqual(badLufs, { passed: false, qcStatus: 'failed' });

  const clippingPeak = computeTechnicalQcVerdict({
    integrityOk: true,
    hasAudio: true,
    dimOk: true,
    blackFrameDetected: false,
    freezeDetected: false,
    silenceDetected: false,
    sizeExceeded: false,
    lufsWithinTolerance: true,
    truePeakWithinLimit: false,
  });
  assert.deepEqual(clippingPeak, { passed: false, qcStatus: 'failed' });
});

test('splitTextForShortTts preserves full long narration without truncating at 6 chunks', () => {
  const sentences = Array.from({ length: 16 }, (_, i) => `Esta es la frase numero ${i + 1} con detalles suficientes para superar el limite.`);
  const fullText = sentences.join(' ');
  const chunks = splitTextForShortTts(fullText, 120);
  assert.ok(chunks.length > 6, `Expected >6 chunks, got ${chunks.length}`);
  assert.ok(chunks.every((c) => c.length <= 120));
  assert.ok(chunks.join(' ').includes('numero 16'));
});

test('pickWeightedSilenceValleyFrame prefers a nearby silence valley over a distant marginally quieter frame', () => {
  // Index 10 is center; index 11 is very quiet (0.012); index 0 is far away and only slightly quieter (0.010)
  const rms = [0.01, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.15, 0.12, 0.012, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2];
  const picked = pickWeightedSilenceValleyFrame(rms, 10, 0.65);
  assert.equal(picked.index, 11);
});

test('parseHeaderArgsToRecord preserves -user_agent alongside -headers', () => {
  const rec = parseHeaderArgsToRecord([
    '-user_agent',
    'CustomPlayer/2.0',
    '-headers',
    'Referer: https://cdn.example.com/\r\nX-Test: ok\r\n',
  ]);
  assert.ok(rec);
  assert.equal(rec['User-Agent'], 'CustomPlayer/2.0');
  assert.equal(rec['Referer'], 'https://cdn.example.com/');
  assert.equal(rec['X-Test'], 'ok');
});

test('buildMediaAssetCacheKey normalizes volatile signed params and isLocalFilesystemPath confines roots', () => {
  const k1 = buildMediaAssetCacheKey(
    'https://cdn.example.com/videos/movie.mp4?quality=1080&token=abc123&exp=1700000000&X-Amz-Signature=deadbeef'
  );
  const k2 = buildMediaAssetCacheKey(
    'https://cdn.example.com/videos/movie.mp4?token=zzz999&quality=1080&exp=1800000000&X-Amz-Signature=cafebabe'
  );
  assert.equal(k1, k2);

  const kDiff = buildMediaAssetCacheKey(
    'https://cdn.example.com/videos/movie.mp4?quality=720&token=abc123'
  );
  assert.notEqual(k1, kDiff);

  assert.equal(isLocalFilesystemPath('/etc/passwd'), false);
  assert.equal(isLocalFilesystemPath('../../etc/passwd'), false);
  assert.equal(isLocalFilesystemPath('https://cdn.example.com/movie.mp4'), false);
});

test('canonicalJsonStringify and computeRefPackIdempotencyKey are invariant to object key order', () => {
  const a = { b: 2, a: { y: true, x: [1, { d: 4, c: 3 }] } };
  const b = { a: { x: [1, { c: 3, d: 4 }], y: true }, b: 2 };
  assert.equal(canonicalJsonStringify(a), canonicalJsonStringify(b));

  const key1 = computeRefPackIdempotencyKey('proj_1', a);
  const key2 = computeRefPackIdempotencyKey('proj_1', b);
  assert.equal(key1, key2);
});

test('isAllowedCineStudioFileKey supports parts/covers/viral-clips up to 20 and rejects traversal', () => {
  assert.equal(isAllowedCineStudioFileKey('part-7.mp4'), true);
  assert.equal(isAllowedCineStudioFileKey('part-12-hookb.mp4'), true);
  assert.equal(isAllowedCineStudioFileKey('vertical_9_16.mp4'), true);
  assert.equal(isAllowedCineStudioFileKey('cover-part-15.png'), true);
  assert.equal(isAllowedCineStudioFileKey('viral-clip-5.mp4'), true);
  assert.equal(isAllowedCineStudioFileKey('viral-clip-20.mp4'), true);

  assert.equal(isAllowedCineStudioFileKey('part-21.mp4'), false);
  assert.equal(isAllowedCineStudioFileKey('part-0.mp4'), false);
  assert.equal(isAllowedCineStudioFileKey('../secret.mp4'), false);
  assert.equal(isAllowedCineStudioFileKey('part-1.mp4/../../etc/passwd'), false);
});

test('validateProjectForRender enforces trim/speed bounds and validates viral clips even on viral_clips scope', () => {
  const badSpeedProject = makeProject({
    scenes: [makeScene({ speed: 3.5 })],
  });
  const speedRes = validateProjectForRender(badSpeedProject);
  assert.equal(speedRes.ok, false);
  assert.equal(speedRes.code, 'TIMELINE_INVALID');

  const badTrimProject = makeProject({
    scenes: [makeScene({ sourceDurationSec: 5, trimInSec: 3, trimOutSec: 2.5 })],
  });
  const trimRes = validateProjectForRender(badTrimProject);
  assert.equal(trimRes.ok, false);
  assert.equal(trimRes.code, 'TIMELINE_INVALID');

  const badViralClip: CineStudioViralClip = {
    id: 'vc_bad',
    rank: 1,
    title: 'Clip Roto',
    hookText: 'Hook',
    description: 'Desc',
    hashtags: ['#viral'],
    score: 90,
    estimatedDurationSec: 20,
    cuts: [{ startSec: 200, endSec: 190 }],
  };
  const viralOnlyProject = makeProject({
    scenes: [],
    viralClips: [badViralClip],
  });
  const viralRes = validateProjectForRender(viralOnlyProject, { renderScope: 'viral_clips' });
  assert.equal(viralRes.ok, false);
  assert.equal(viralRes.code, 'TIMELINE_INVALID');

  const goodViralClip: CineStudioViralClip = {
    id: 'vc_good',
    rank: 1,
    title: 'Clip Bueno',
    hookText: 'Hook',
    description: 'Desc',
    hashtags: ['#viral'],
    score: 95,
    estimatedDurationSec: 25,
    cuts: [{ startSec: 120, endSec: 145 }],
  };
  const goodViralProject = makeProject({
    scenes: [],
    viralClips: [goodViralClip],
  });
  const goodViralRes = validateProjectForRender(goodViralProject, { renderScope: 'viral_clips' });
  assert.equal(goodViralRes.ok, true);

  const initialProg = buildInitialViralClipRenderProgress(goodViralProject);
  assert.equal(initialProg.length, 1);
  assert.equal(initialProg[0].kind, 'viral_clip');
  assert.equal(initialProg[0].clipId, 'vc_good');
  const updatedProg = updateViralClipProgressEntry(initialProg, 'vc_good', {
    status: 'rendering',
    progressPct: 55,
  });
  assert.equal(updatedProg[0].progressPct, 55);
  assert.equal(updatedProg[0].status, 'rendering');
});

test('store helpers preserve server outputs on undo, merge SSE deltas, clear visuals on swap, and split/duplicate cleanly', () => {
  const olderSnapshot = makeProject({
    title: 'Old Title',
    status: 'ready',
    outputs: { parts: [] },
  });
  const liveProject = makeProject({
    title: 'New Title',
    status: 'completed',
    progressPct: 100,
    outputs: {
      parts: [
        {
          partIndex: 0,
          partNumber: 1,
          fileName: 'part-1.mp4',
          downloadUrl: '/api/cinestudio/projects/proj_test_1/files/part-1.mp4',
          durationSec: 60,
          sizeBytes: 123456,
        },
      ],
    },
  });

  const patch = extractEditorialUndoPatch(olderSnapshot);
  assert.equal('outputs' in patch, false);
  const restored = mergeProjectWithEditorialSnapshot(liveProject, olderSnapshot);
  assert.equal(restored.title, 'Old Title');
  assert.equal(restored.status, 'completed');
  assert.equal(restored.outputs.parts.length, 1);

  const sseMerged = mergeSsePayloadIntoProject(liveProject, {
    delta: true,
    id: liveProject.id,
    status: 'rendering',
    progressPct: 42,
    statusMessage: 'Renderizando parte 1',
  });
  assert.ok(sseMerged);
  assert.equal(sseMerged.progressPct, 42);
  assert.equal(sseMerged.scenes.length, 1);

  const multiVisualScene = makeScene({
    id: 'sc_multi',
    visuals: [
      { startSec: 10, endSec: 14 },
      { startSec: 20, endSec: 26 },
    ],
    narrationText: 'Primera mitad segunda mitad',
    subtitleText: 'Sub uno sub dos',
  });
  const cand: CineStudioSceneCandidate = {
    id: 'cand_1',
    startSec: 500,
    durationSec: 9,
    focalPanRatio: 0.75,
    audioPeakScore: 0.8,
  };
  const swapped = applySwapSceneCandidate([multiVisualScene], 'sc_multi', cand);
  assert.equal(swapped[0].sourceStartSec, 500);
  assert.equal(swapped[0].visuals, undefined);

  const split = applySplitScene([multiVisualScene], 'sc_multi', 'sc_split_2');
  assert.ok(split);
  assert.equal(split.length, 2);
  assert.equal(split[0].visuals?.length, 1);
  assert.equal(split[1].visuals?.length, 1);
  assert.equal(split[0].subtitleText, 'Sub uno');
  assert.equal(split[1].subtitleText, 'sub dos');

  const shortScene = makeScene({ id: 'sc_short', sourceDurationSec: 4, trimInSec: 0, trimOutSec: 0 });
  const splitShort = applySplitScene([shortScene], 'sc_short', 'sc_short_2');
  assert.ok(splitShort);
  assert.equal(splitShort[0].sourceDurationSec, 2);
  assert.equal(splitShort[1].sourceDurationSec, 2);
  assert.equal(splitShort[1].sourceStartSec, 102);

  const dup = applyDuplicateScene(
    [makeScene({ id: 'a', partIndex: 0 }), makeScene({ id: 'b', partIndex: 1 })],
    'a',
    'a_copy',
    [],
    false
  );
  assert.ok(dup);
  assert.deepEqual(
    dup.scenes.map((s) => `${s.id}:p${s.partIndex}`),
    ['a:p0', 'a_copy:p0', 'b:p1']
  );
});

test('computeEffectiveSceneDuration and computeTimelineLayout keep playhead coordinates proportional and group parts', () => {
  const s1 = makeScene({
    id: 's1',
    partIndex: 0,
    sourceDurationSec: 5,
    visuals: [
      { startSec: 10, endSec: 12 },
      { startSec: 30, endSec: 34 },
    ],
  });
  const s2 = makeScene({
    id: 's2',
    partIndex: 1,
    sourceDurationSec: 10,
    speed: 2,
  });
  const proj = makeProject({
    introCardEnabled: false,
    narrationEnabled: false,
    scenes: [s1, s2],
  });

  assert.equal(computeEffectiveSceneDuration(s1, proj), 6);
  assert.equal(computeEffectiveSceneDuration(s2, proj), 5);

  const layout = computeTimelineLayout(proj, 10);
  assert.equal(layout.rows[0].leftPx, 0);
  assert.equal(layout.rows[0].widthPx, 60);
  assert.equal(layout.rows[1].leftPx, 60);
  assert.equal(layout.rows[1].widthPx, 50);
  assert.equal(layout.parts.length, 2);
  assert.equal(layout.parts[0].durationSec, 6);
  assert.equal(layout.parts[1].durationSec, 5);
});
