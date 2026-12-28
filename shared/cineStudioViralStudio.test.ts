import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUDITED_REFERENCE_REPOS,
  CAPTION_STUDIO_PRESETS,
  DEFAULT_CINESTUDIO_CONTENT_PLAN,
  VIRAL_EDITING_PROFILES,
  buildCaptionPresetsPayload,
  buildRetentionGuidelinesPayload,
  buildSeoStudioPackage,
  computeAutoEditorJumpCutRanges,
  computePerformanceInsights,
  deriveEditingProfileFromMetrics,
  estimateBpmAndBeatMarkersFromPcm,
  evaluateHookWindow,
  evaluateRetentionMetrics,
  evaluateSafeZoneAndQualityReport,
  getCaptionStudioPresetSpec,
  getViralEditingProfile,
  mapPlanToLegacyExportProfile,
  normalizeContentPlan,
  summarizeContentPlan,
  type PublishedVideoMetricEntry,
} from './cineStudioViralStudio';
import type { CineStudioSceneClip } from './cineStudioTypes';
import {
  buildCineStudioV3MasterPrompt,
  validateCineStudioV3Script,
} from './cineStudioV3';
import { parseExternalRecapScriptJson } from './studioChatPrompt';
import { buildAssSubtitleDocument } from '../server/services/cineStudioEngine';
import { parseGoogleTrendsRssXml } from '../server/services/viralTrendRadarService';
import { parseFfmpegAnalysisLogs } from '../server/services/viralVideoAnalyzerService';

function makeScene(overrides: Partial<CineStudioSceneClip> = {}): CineStudioSceneClip {
  return {
    id: overrides.id || 'sc_1',
    partIndex: overrides.partIndex ?? 0,
    actTitle: overrides.actTitle || 'Gancho',
    sourceStartSec: overrides.sourceStartSec ?? 12,
    sourceDurationSec: overrides.sourceDurationSec ?? 2.4,
    trimInSec: overrides.trimInSec ?? 0,
    trimOutSec: overrides.trimOutSec ?? 0,
    speed: overrides.speed ?? 1,
    transition: overrides.transition || 'cut',
    narrationText: overrides.narrationText ?? 'Nadie imaginaba lo que estaba a punto de pasar.',
    subtitleText: overrides.subtitleText ?? 'Nadie imaginaba lo que estaba a punto de pasar.',
    wordTimestamps: overrides.wordTimestamps || [
      { text: 'Nadie', startSec: 0, endSec: 0.32 },
      { text: 'imaginaba', startSec: 0.32, endSec: 0.76 },
      { text: 'esto', startSec: 0.76, endSec: 1.1 },
    ],
    narrationDurationSec: overrides.narrationDurationSec ?? 2.1,
    narrationDelaySec: overrides.narrationDelaySec ?? 0,
    keepOriginalDialogue: overrides.keepOriginalDialogue ?? false,
    originalVolume: overrides.originalVolume ?? 0.25,
    focalPanRatio: overrides.focalPanRatio ?? 0.5,
    audioPeakScore: overrides.audioPeakScore ?? 0.8,
    cameraCue: overrides.cameraCue ?? 'zoom_in',
    ...overrides,
  };
}

test('normalizeContentPlan enforces bounds and clips-only fallback', () => {
  const plan = normalizeContentPlan({
    contentMode: 'clips_only',
    includeRecapParts: false,
    includeViralClips: true,
    partCount: 6,
    viralClipCount: 5,
    viralClipDurationSec: 60,
    editingProfileId: 'suspense',
  });
  assert.equal(plan.includeRecapParts, false);
  assert.equal(plan.includeViralClips, true);
  assert.equal(plan.partCount, 6);
  assert.equal(plan.viralClipCount, 5);
  assert.equal(plan.viralClipDurationSec, 60);
  assert.equal(mapPlanToLegacyExportProfile(plan), 'viral_growth_55s');
  assert.equal(
    mapPlanToLegacyExportProfile({ ...plan, targetPartDurationSec: 75 }),
    'viral_standard_75s'
  );

  const summary = summarizeContentPlan(plan);
  assert.equal(summary.totalVideos, 5);
  assert.match(summary.headline, /5 clips/i);

  const emptyGuard = normalizeContentPlan({
    includeRecapParts: false,
    includeViralClips: false,
  });
  assert.equal(emptyGuard.includeRecapParts || emptyGuard.includeViralClips, true);
});

test('all 10 Caption Studio presets exist and render valid ASS subtitle output', () => {
  assert.equal(CAPTION_STUDIO_PRESETS.length, 10);
  const payload = buildCaptionPresetsPayload();
  assert.equal(payload.presetsCount, 10);

  for (const preset of CAPTION_STUDIO_PRESETS) {
    const spec = getCaptionStudioPresetSpec(preset.id);
    assert.equal(spec.id, preset.id);
    const ass = buildAssSubtitleDocument({
      cues: [
        {
          startSec: 0,
          endSec: 2.2,
          text: 'Una decisión cambia toda la historia',
          words: [
            { text: 'Una', startSec: 0, endSec: 0.3 },
            { text: 'decisión', startSec: 0.3, endSec: 0.75 },
            { text: 'cambia', startSec: 0.75, endSec: 1.2 },
            { text: 'toda', startSec: 1.2, endSec: 1.65 },
            { text: 'la', startSec: 1.65, endSec: 1.85 },
            { text: 'historia', startSec: 1.85, endSec: 2.2 },
          ],
        },
      ],
      preset: preset.id,
      width: 1080,
      height: 1920,
      emphasisWords: ['decisión'],
      captionsConfig: {
        position: 'lower_middle',
        safeZone: 'tiktok',
        respectSafeZone: true,
      },
    });
    assert.ok(ass.includes('[Script Info]'), `ASS header missing for ${preset.id}`);
    assert.ok(ass.includes('Dialogue:'), `ASS dialogue line missing for ${preset.id}`);
  }
});

test('all 7 Viral Editing Profiles are registered and metrics derive custom profile', () => {
  assert.equal(VIRAL_EDITING_PROFILES.length, 7);
  const fast = getViralEditingProfile('viral_fast');
  assert.ok(fast.cutsPerMinuteTarget >= 18);

  const guidelines = buildRetentionGuidelinesPayload('mystery');
  assert.equal(guidelines.activeProfileId, 'mystery');
  assert.equal(guidelines.allProfiles.length, 7);

  const derived = deriveEditingProfileFromMetrics({
    durationSec: 42,
    width: 1080,
    height: 1920,
    fps: 30,
    aspectRatio: '9:16',
    cutCount: 21,
    cutsPerMinute: 30,
    avgShotDurationSec: 2.0,
    minShotDurationSec: 0.9,
    maxShotDurationSec: 3.4,
    shotDurationStdDevSec: 0.6,
    first3SecCutCount: 2,
    firstShotDurationSec: 1.2,
    silenceCount: 2,
    totalSilenceSec: 1.3,
    silenceRatioPct: 3.2,
    initialSilenceSec: 0,
    blackFrameCount: 0,
    startsWithBlackFrame: false,
    integratedLufs: -14.1,
    truePeakDb: -1.1,
    loudnessRangeLu: 5.5,
    estimatedMotionLevel: 'high',
    cutTimestampsSec: [1.2, 2.5, 4.1],
  });
  assert.equal(derived.recommendedProfileId, 'action');
  assert.ok(derived.recommendedSettings.cutsPerMinuteTarget >= 20);
  assert.ok(derived.notes.length > 0);
});

test('evaluateHookWindow flags black start, long first shot and missing captions', () => {
  const report = evaluateHookWindow({
    scenes: [
      makeScene({
        id: 'h1',
        sourceDurationSec: 5.2,
        narrationDelaySec: 2.1,
        keepOriginalDialogue: false,
      }),
    ],
    partIndex: 0,
    subtitlePreset: 'none',
    analyzedMetrics: {
      durationSec: 20,
      width: 1080,
      height: 1920,
      fps: 30,
      aspectRatio: '9:16',
      cutCount: 6,
      cutsPerMinute: 18,
      avgShotDurationSec: 3.1,
      minShotDurationSec: 1.2,
      maxShotDurationSec: 5.2,
      shotDurationStdDevSec: 1.0,
      first3SecCutCount: 0,
      firstShotDurationSec: 5.2,
      silenceCount: 2,
      totalSilenceSec: 2.4,
      silenceRatioPct: 12,
      initialSilenceSec: 0.8,
      blackFrameCount: 1,
      startsWithBlackFrame: true,
      integratedLufs: -18,
      truePeakDb: -0.2,
      loudnessRangeLu: 9,
      estimatedMotionLevel: 'medium',
      cutTimestampsSec: [5.2],
    },
  });
  assert.ok(report.failCount >= 1);
  assert.match(report.semanticNote, /IA externa/i);
});

test('evaluateRetentionMetrics detects long shots, repeats and consecutive narrator segments without fake virality', () => {
  const scenes: CineStudioSceneClip[] = [
    makeScene({ id: 'r1', sourceStartSec: 10, sourceDurationSec: 8.5, cameraCue: 'static' }),
    makeScene({ id: 'r2', sourceStartSec: 10, sourceDurationSec: 8.5, cameraCue: 'static' }),
    makeScene({ id: 'r3', sourceStartSec: 30, sourceDurationSec: 3.0, cameraCue: 'zoom_in' }),
    makeScene({ id: 'r4', sourceStartSec: 40, sourceDurationSec: 3.0, cameraCue: 'zoom_in' }),
    makeScene({ id: 'r5', sourceStartSec: 50, sourceDurationSec: 3.0, cameraCue: 'zoom_in' }),
    makeScene({ id: 'r6', sourceStartSec: 60, sourceDurationSec: 3.0, cameraCue: 'zoom_in' }),
  ];
  const report = evaluateRetentionMetrics({
    scenes,
    profileId: 'viral_fast',
    syncConfidence: 0.9,
  });
  assert.ok(report.issues.some((i) => i.code === 'SHOT_TOO_LONG'));
  assert.ok(report.issues.some((i) => i.code === 'REPEATED_SOURCE_FRAGMENT'));
  assert.ok(report.issues.some((i) => i.code === 'MONOTONOUS_NARRATION_STREAK'));
  assert.match(report.disclaimer, /predicción ni probabilidad de viralización/i);
});

test('evaluateSafeZoneAndQualityReport catches TikTok overlap when safe zone disabled', () => {
  const failReport = evaluateSafeZoneAndQualityReport({
    platform: 'tiktok',
    resolution: '1080p',
    reframeMode: 'smart_pan',
    subtitlePreset: 'mrbeast_style',
    respectSafeZone: false,
    captionPosition: 'bottom_safe',
    targetPartDurationSec: 60,
    actualPartDurationSec: 59,
  });
  assert.ok(failReport.failCount >= 1);

  const okReport = evaluateSafeZoneAndQualityReport({
    platform: 'tiktok',
    resolution: '1080p',
    reframeMode: 'smart_pan',
    subtitlePreset: 'mrbeast_style',
    respectSafeZone: true,
    captionPosition: 'lower_middle',
    targetPartDurationSec: 60,
    actualPartDurationSec: 59,
  });
  assert.equal(okReport.failCount, 0);
});

test('buildSeoStudioPackage merges real trend tags and supports hidden movie title mode', () => {
  const pkg = buildSeoStudioPackage({
    movieTitle: 'Origen',
    year: '2010',
    partNumber: 2,
    totalParts: 4,
    hideMovieTitleInSeo: true,
    hashtags: ['sci_fi'],
    trends: {
      region: 'ES',
      language: 'es',
      fetchedAt: new Date().toISOString(),
      fromCache: false,
      sources: [],
      moviesAndSeries: [],
      keywords: [],
      hashtags: [{ tag: '#estrenos2026', source: 'TMDB ES' }],
      audios: [],
      cinemaThemes: [],
    },
  });
  assert.equal(pkg.partNumberLabel, 'Parte 2 / 4');
  assert.ok(!pkg.title.includes('Origen'));
  assert.ok(pkg.hashtags.includes('#estrenos2026'));
  assert.ok(pkg.hashtags.includes('#sci_fi'));
});

test('computePerformanceInsights handles empty and populated datasets honestly', () => {
  const empty = computePerformanceInsights([]);
  assert.equal(empty.status, 'insufficient_data');
  assert.equal(empty.totalVideos, 0);

  const sample: PublishedVideoMetricEntry[] = [
    {
      id: 'p1',
      platform: 'tiktok',
      movieTitle: 'Shutter Island',
      formatType: 'recap_part',
      partNumber: 1,
      editingProfileId: 'suspense',
      captionPreset: 'cinematic_bold',
      hookText: 'Parte 1 Thriller',
      durationSec: 58,
      views: 15000,
      likes: 1200,
      comments: 95,
      shares: 210,
      saves: 430,
      avgWatchTimeSec: 39,
      completionRatePct: 62,
      followersGained: 140,
      hashtags: ['#cine', '#thriller'],
      publishedAt: '2026-12-20T18:00:00Z',
    },
    {
      id: 'p2',
      platform: 'tiktok',
      movieTitle: 'Shutter Island',
      formatType: 'viral_clip',
      editingProfileId: 'viral_fast',
      captionPreset: 'mrbeast_style',
      hookText: 'Clip giro final',
      durationSec: 32,
      views: 42000,
      likes: 4100,
      comments: 280,
      shares: 900,
      saves: 1500,
      avgWatchTimeSec: 27,
      completionRatePct: 81,
      followersGained: 410,
      hashtags: ['#cine', '#plottwist'],
      publishedAt: '2026-12-21T19:00:00Z',
    },
  ];
  const insights = computePerformanceInsights(sample);
  assert.equal(insights.status, 'ready');
  assert.equal(insights.totals.views, 57000);
  assert.equal(insights.byProfile[0]?.key, 'viral_fast');
  assert.equal(insights.byCaptionPreset[0]?.key, 'mrbeast_style');
});

test('parseGoogleTrendsRssXml extracts trends cleanly', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <rss><channel>
    <item>
      <title><![CDATA[Gladiator 2 estreno]]></title>
      <ht:approx_traffic>50,000+</ht:approx_traffic>
    </item>
    <item>
      <title>La sociedad de la nieve &amp; Oscars</title>
      <ht:approx_traffic>20,000+</ht:approx_traffic>
    </item>
  </channel></rss>`;
  const items = parseGoogleTrendsRssXml(xml);
  assert.equal(items.length, 2);
  assert.equal(items[0]?.keyword, 'Gladiator 2 estreno');
  assert.equal(items[1]?.keyword, 'La sociedad de la nieve & Oscars');
});

test('parseFfmpegAnalysisLogs parses cuts, blackdetect, silencedetect and ebur128', () => {
  const videoLog = `
    [Parsed_showinfo_1] n:0 pts_time:1.10 pos:100
    [Parsed_showinfo_1] n:1 pts_time:2.45 pos:200
    [Parsed_showinfo_1] n:2 pts_time:5.80 pos:300
    [blackdetect @ 0x1] black_start:0.0 black_end:0.45 black_duration:0.45
  `;
  const audioLog = `
    [silencedetect @ 0x2] silence_start: 3.1
    [silencedetect @ 0x2] silence_end: 3.8 | silence_duration: 0.7
    Integrated loudness:
      I:         -15.4 LUFS
    Loudness range:
      LRA:         6.2 LU
    True peak:
      Peak:       -0.9 dBFS
  `;
  const parsed = parseFfmpegAnalysisLogs({
    videoLog,
    audioLog,
    durationSec: 12,
    width: 1080,
    height: 1920,
    fps: 30,
  });
  assert.equal(parsed.cutCount, 3);
  assert.equal(parsed.first3SecCutCount, 2);
  assert.equal(parsed.startsWithBlackFrame, true);
  assert.ok(parsed.totalSilenceSec >= 0.7);
  assert.equal(parsed.integratedLufs, -15.4);
  assert.equal(parsed.truePeakDb, -0.9);
  assert.equal(parsed.aspectRatio, '9:16');
});

test('V3 schema validator and external parser accept clips-only mode with up to 5 viralClips', () => {
  const clips = Array.from({ length: 5 }, (_, idx) => ({
    id: `viral_${idx + 1}`,
    rank: idx + 1,
    title: `Clip ${idx + 1}`,
    viralAngle: 'Pico dramático directo con cierre tenso.',
    hookTitle: `MIRA EL SEGUNDO #${idx + 1}`,
    cuts: [
      {
        start: `00:0${idx}:00.000`,
        end: `00:0${idx + 1}:05.000`,
        camera: 'slow_zoom_in',
        framing: 'blurred_background',
        transition: 'cut',
      },
    ],
    endingMode: 'peak_cut',
  }));

  const script = {
    schemaVersion: '3.0',
    movie: 'Origen',
    year: '2010',
    language: 'es-ES',
    captions: {
      style: 'mrbeast_style',
    },
    parts: [],
    viralClips: clips,
  };

  const validation = validateCineStudioV3Script(script);
  assert.equal(validation.valid, true, validation.issues.map((i) => i.message).join('; '));
  assert.equal(validation.script?.viralClips?.length, 5);

  const parsed = parseExternalRecapScriptJson(JSON.stringify(script));
  assert.equal(parsed.parts.length, 0);
  assert.equal(parsed.viralClips?.length, 5);
  assert.equal(parsed.viralClips?.[4]?.rank, 5);
});

test('buildCineStudioV3MasterPrompt v3.2 embeds Viral Studio context and clips-only plan', () => {
  const prompt = buildCineStudioV3MasterPrompt({
    title: 'Origen',
    year: '2010',
    lang: 'ES',
    partCount: 0,
    includeRecapParts: false,
    includeViralClips: true,
    viralClipCount: 5,
    viralClipDurationSec: 55,
    editingProfileId: 'suspense',
    endingMode: 'cliffhanger_cut',
    captionPreset: 'mrbeast_style',
    viralContextFiles: ['viral/viral_trends.json', 'viral/editing_profiles.json'],
    viralTrendsSummary: '#cine, #thriller',
    performanceInsightsSummary: 'viral_fast lidera retención en cuenta',
  });
  assert.match(prompt, /viral\/viral_trends\.json/);
  assert.match(prompt, /5\s*clips?\s*virales/i);
  assert.match(prompt, /mrbeast_style/);
});

test('computeAutoEditorJumpCutRanges preserves safety margins and computes time saved', () => {
  const plan = computeAutoEditorJumpCutRanges({
    durationSec: 12,
    silenceIntervals: [
      { startSec: 2.0, endSec: 3.4 },
      { startSec: 7.0, endSec: 7.45 }, // too short after 0.15s margins -> kept
      { startSec: 9.0, endSec: 11.0 },
    ],
    marginSec: 0.15,
    minRemovedSilenceSec: 0.35,
  });
  assert.equal(plan.cutCount, 2);
  assert.ok(plan.removedSilenceSec > 2.5);
  assert.ok(plan.savedPct > 20);
  assert.ok(plan.keptRanges.length >= 2);
});

test('estimateBpmAndBeatMarkersFromPcm detects periodic ~120 BPM drum-like impulses', () => {
  const sampleRate = 11025;
  const durationSec = 6;
  const samples = new Float32Array(sampleRate * durationSec);
  // Synthesize transient bursts every 0.5 s (= 120 BPM)
  for (let beat = 0; beat < 12; beat += 1) {
    const startIdx = Math.floor(beat * 0.5 * sampleRate);
    for (let i = 0; i < Math.floor(0.06 * sampleRate) && startIdx + i < samples.length; i += 1) {
      const env = 1 - i / (0.06 * sampleRate);
      samples[startIdx + i] = Math.sin((2 * Math.PI * 110 * i) / sampleRate) * env * 0.9;
    }
  }
  const result = estimateBpmAndBeatMarkersFromPcm({ samples, sampleRate });
  assert.ok(result.estimatedBpm !== null);
  assert.ok(Math.abs((result.estimatedBpm ?? 0) - 120) <= 4, `Expected ~120 BPM, got ${result.estimatedBpm}`);
  assert.ok(result.beatTimestampsSec.length >= 8);
});

test('AUDITED_REFERENCE_REPOS includes all 12 requested GitHub repos with license status', () => {
  assert.equal(AUDITED_REFERENCE_REPOS.length, 12);
  for (const repo of AUDITED_REFERENCE_REPOS) {
    assert.ok(repo.url.startsWith('https://github.com/'));
    assert.ok(repo.license.length > 0);
    assert.ok(repo.summary.length > 0);
  }
});

test('TikTok defaults align with strict viral_fast montage rules', () => {
  const plan = normalizeContentPlan({});
  assert.deepEqual(plan, DEFAULT_CINESTUDIO_CONTENT_PLAN);
  assert.equal(plan.partCount, 3);
  assert.equal(plan.targetPartDurationSec, 55);
  assert.equal(plan.viralClipCount, 3);
  assert.equal(plan.viralClipDurationSec, 55);
  assert.equal(plan.editingProfileId, 'viral_fast');
  assert.equal(plan.endingMode, 'cliffhanger_cut');
  assert.equal(plan.includeHookB, true);
  assert.equal(plan.hideMovieTitleInSeo, false);

  const fast = getViralEditingProfile('viral_fast');
  assert.equal(fast.recommendedPartCount, 3);
  assert.equal(fast.hookWindowSec, 1.7);
  assert.equal(fast.avgShotDurationSec, 2.0);
  assert.equal(fast.maxShotDurationSec, 2.2);
  assert.equal(fast.cutsPerMinuteTarget, 30);
  assert.equal(fast.targetNarrationRatio, 0.78);
  assert.equal(fast.targetClipRatio, 0.22);
  assert.equal(fast.maxConsecutiveNarratorSegments, 2);
  assert.equal(fast.maxSilenceGapSec, 0.3);

  for (const profile of VIRAL_EDITING_PROFILES) {
    assert.ok(
      profile.minShotDurationSec < profile.avgShotDurationSec &&
        profile.avgShotDurationSec < profile.maxShotDurationSec,
      profile.id
    );
    const expectedHook = profile.id === 'action' ? 1.5 : profile.id === 'documentary' ? 2.0 : 1.7;
    assert.equal(profile.hookWindowSec, expectedHook, profile.id);
  }
  assert.equal(getViralEditingProfile('mystery').recommendedCaptionPreset, 'viral_karaoke');

  const karaoke = getCaptionStudioPresetSpec('viral_karaoke');
  assert.equal(karaoke.fontSizePx, 58);
  assert.equal(karaoke.strokeWidth, 5.5);
  assert.equal(karaoke.safeZonePosition, 'lower_middle');
});

test('TikTok quality gates enforce hook, voice start and duration boundaries', () => {
  const hookStatus = (id: string, sourceDurationSec: number, narrationDelaySec: number) =>
    evaluateHookWindow({
      scenes: [makeScene({ sourceDurationSec, narrationDelaySec })],
      subtitlePreset: 'viral_karaoke',
    }).checks.find((c) => c.id === id)?.status;

  assert.equal(hookStatus('first_shot_duration', 1.7, 0), 'pass');
  assert.equal(hookStatus('first_shot_duration', 1.71, 0), 'warn');
  assert.equal(hookStatus('narration_start', 1.7, 0.2), 'pass');
  assert.equal(hookStatus('narration_start', 1.7, 0.21), 'warn');

  const durationStatus = (actualPartDurationSec: number) =>
    evaluateSafeZoneAndQualityReport({
      platform: 'tiktok',
      resolution: '1080p',
      reframeMode: 'smart_pan',
      subtitlePreset: 'viral_karaoke',
      targetPartDurationSec: 55,
      actualPartDurationSec,
    }).checks.find((c) => c.id === 'duration_compliance')?.status;

  assert.equal(durationStatus(47), 'pass');
  assert.equal(durationStatus(63), 'pass');
  assert.equal(durationStatus(46.9), 'warn');
  assert.equal(durationStatus(63.1), 'warn');
});
