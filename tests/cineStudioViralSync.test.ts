import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCineStudioV3MasterPrompt,
  buildCineStudioV3RepairPrompt,
} from '../shared/cineStudioV3.ts';
import { buildTokenLabStudioPrompt } from '../shared/cineStudioTokenLabPrompt.ts';
import {
  alignTrimmedWordTimestamps,
  computeWhisperClipSpeechTrim,
  normalizeSceneKaraokeWordTimings,
} from '../shared/studioCaptionMotion.ts';
import { snapClipWindowToSrtCues } from '../server/services/cineStudioEngine.ts';
import type { CineStudioWordTimestamp } from '../shared/cineStudioTypes.ts';

test('buildCineStudioV3MasterPrompt (ES) enforces Phase 1 internet viral research and Phase 2 millimeter SRT anchoring', () => {
  const promptOptions = {
    title: 'Inception',
    year: '2010',
    lang: 'ES' as const,
    partCount: 3,
    targetPartDurationSec: 55,
    exportProfile: 'viral_growth_55s' as const,
    includeRecapParts: true,
    includeViralClips: true,
    viralClipCount: 3,
    viralClipDurationSec: 40,
  };
  const prompt = buildCineStudioV3MasterPrompt(promptOptions);

  assert.match(prompt, /FASE 1 — INVESTIGACIÓN OBLIGATORIA EN INTERNET/i);
  assert.match(prompt, /FASE 2 — CUADRE MILIMÉTRICO CON EL \.SRT/i);
  assert.match(prompt, /escena viral TikTok/i);
  assert.match(prompt, /IMDb quotes/i);
  assert.match(prompt, /\+0\.25 s/i);
  assert.match(prompt, /\+0\.35 s/i);
  assert.match(prompt, /keyScenesMap\[\]/);
  // Preserve legacy contract phrases checked across test suite
  assert.match(prompt, /80% narración \/ 20% clips explosivos/);
  assert.match(prompt, /viralClips\[\]/);
  assert.match(prompt, /alternateHook/);
  assert.match(prompt, /2–4 por parte/);
  assert.doesNotMatch(prompt, /revealComment/);
  assert.match(buildCineStudioV3MasterPrompt({ ...promptOptions, hideMovieTitleInSeo: true }), /revealComment/);
});

test('buildCineStudioV3MasterPrompt (EN) enforces internet viral scene research and SRT cross-anchoring', () => {
  const prompt = buildCineStudioV3MasterPrompt({
    title: 'Parasite',
    year: '2019',
    lang: 'EN',
    dubbingVariant: 'en-US',
    partCount: 3,
    targetPartDurationSec: 55,
    exportProfile: 'viral_growth_55s',
    includeRecapParts: true,
    includeViralClips: true,
    viralClipCount: 2,
    viralClipDurationSec: 40,
  });

  assert.match(prompt, /PHASE 1 — MANDATORY INTERNET RESEARCH/i);
  assert.match(prompt, /PHASE 2 — MILLIMETER \.SRT CROSS-ANCHORING/i);
  assert.match(prompt, /best scene TikTok/i);
  assert.match(prompt, /IMDb quotes/i);
  assert.match(prompt, /\+0\.25s pre-roll/i);
  assert.match(prompt, /\+0\.35s post-roll/i);
});

test('buildCineStudioV3RepairPrompt explicitly guides PART_DURATION_UNDER_TARGET and SRT boundary repair', () => {
  const esRepair = buildCineStudioV3RepairPrompt({
    movieTitle: 'Hope',
    previousJson: '{}',
    qaReportJson: '{"issues":["PART_DURATION_UNDER_TARGET"]}',
    lang: 'ES',
  });
  assert.match(esRepair, /PART_DURATION_UNDER_TARGET/);
  assert.match(esRepair, /\+0\.25 s antes y \+0\.35 s después/);

  const enRepair = buildCineStudioV3RepairPrompt({
    movieTitle: 'Hope',
    previousJson: '{}',
    qaReportJson: '{"issues":["PART_DURATION_UNDER_TARGET"]}',
    lang: 'EN',
  });
  assert.match(enRepair, /PART_DURATION_UNDER_TARGET/);
  assert.match(enRepair, /\+0\.25s pre-roll \/ \+0\.35s post-roll/);
});

test('buildTokenLabStudioPrompt enforces peak-moment selection and clean SRT margins', () => {
  const prompt = buildTokenLabStudioPrompt(
    {
      title: 'Hope',
      year: '2026',
      lang: 'ES',
      partCount: 1,
      viralClipCount: 1,
      viralClipDurationSec: 40,
      targetPartDurationSec: 55,
      exportProfile: 'viral_growth_55s',
      spoilerFree: false,
      captionPreset: 'viral_karaoke',
    },
    '1\n00:01:02,000 --> 00:01:05,200\nNo dispares, no es un tigre.\n'
  );
  assert.match(prompt, /ARQUITECTURA VIRAL Y CUADRE AL MILÍMETRO/);
  assert.match(prompt, /\+0\.25 s antes/);
  assert.match(prompt, /\+0\.35 s después/);
  assert.match(prompt, /MÁS de 55 s/);
  assert.match(prompt, /al menos 40 s/);
});

test('alignTrimmedWordTimestamps preserves real opening onset without collapsing words on framing mismatch', () => {
  const words: CineStudioWordTimestamp[] = [
    { text: 'Nadie', startSec: 0.04, endSec: 0.28 },
    { text: 'sabía', startSec: 0.30, endSec: 0.62 },
    { text: 'lo', startSec: 0.64, endSec: 0.78 },
    { text: 'peor.', startSec: 0.80, endSec: 1.15 },
  ];
  // Container framing difference makes rawDuration - trimmedDuration = 0.22s even though word 0 starts at 0.04s
  const aligned = alignTrimmedWordTimestamps(words, 1.40, 1.18);
  assert.equal(aligned.length, 4);
  assert.ok(aligned[0].startSec >= 0.01 && aligned[0].startSec <= 0.04, 'word 0 should keep safe onset headroom');
  assert.ok(aligned[1].startSec > aligned[0].startSec + 0.2, 'word 1 should NOT collapse toward 0.000s');
  for (let i = 0; i < aligned.length; i += 1) {
    assert.ok(aligned[i].endSec > aligned[i].startSec, `word ${i} must have positive duration`);
    assert.ok(aligned[i].endSec <= 1.18, `word ${i} must stay within trimmed audio`);
    if (i > 0) {
      assert.ok(aligned[i].startSec > aligned[i - 1].startSec, `word ${i} must be strictly monotonic`);
    }
  }
});

test('alignTrimmedWordTimestamps accurately removes genuine leading silence before first word', () => {
  const words: CineStudioWordTimestamp[] = [
    { text: 'Creyeron', startSec: 0.32, endSec: 0.68 },
    { text: 'que', startSec: 0.70, endSec: 0.85 },
    { text: 'escapó.', startSec: 0.87, endSec: 1.32 },
  ];
  const aligned = alignTrimmedWordTimestamps(words, 1.60, 1.32);
  // 0.28s real leading silence removed -> word 0 shifts from 0.32s to ~0.04s
  assert.ok(Math.abs(aligned[0].startSec - 0.04) <= 0.015, `expected ~0.04s, got ${aligned[0].startSec}`);
  assert.ok(Math.abs(aligned[1].startSec - 0.42) <= 0.02, `expected ~0.42s, got ${aligned[1].startSec}`);
});

test('normalizeSceneKaraokeWordTimings applies TikTok atempo speed, lead offset, and strict scene bounds', () => {
  const words: CineStudioWordTimestamp[] = [
    { text: 'El', startSec: 0.05, endSec: 0.20 },
    { text: 'bosque', startSec: 0.22, endSec: 0.70 },
    { text: 'esconde', startSec: 0.72, endSec: 1.30 },
    { text: 'algo', startSec: 1.32, endSec: 1.85 },
    { text: 'peor.', startSec: 1.88, endSec: 2.50 },
  ];

  // Fast TikTok atempo 1.10x + 0.25s lead offset inside a 2.60s scene
  const normalized = normalizeSceneKaraokeWordTimings({
    words,
    finalTargetDur: 2.6,
    leadOffsetSec: 0.25,
    atempoRatio: 1.1,
  });

  assert.equal(normalized.length, words.length);
  assert.ok(normalized[0].startSec >= 0.25, 'respects leadOffsetSec');
  assert.ok(normalized[normalized.length - 1].endSec <= 2.57, 'never overflows finalTargetDur - 0.03');
  for (let i = 0; i < normalized.length; i += 1) {
    assert.ok(normalized[i].endSec > normalized[i].startSec, `word ${i} must never invert`);
    if (i > 0) {
      assert.ok(normalized[i].startSec >= normalized[i - 1].endSec - 0.001, `word ${i} must not overlap previous`);
      assert.ok(normalized[i].startSec > normalized[i - 1].startSec, `word ${i} strictly increasing`);
    }
  }
});

test('normalizeSceneKaraokeWordTimings compresses overflowing tail cleanly without dropping or inverting words', () => {
  const words: CineStudioWordTimestamp[] = [
    { text: 'Uno', startSec: 0.0, endSec: 1.0 },
    { text: 'Dos', startSec: 1.0, endSec: 2.0 },
    { text: 'Tres', startSec: 2.0, endSec: 3.0 },
    { text: 'Cuatro', startSec: 3.0, endSec: 4.0 },
  ];
  const normalized = normalizeSceneKaraokeWordTimings({
    words,
    finalTargetDur: 2.2,
    leadOffsetSec: 0.2,
    atempoRatio: 1.0,
  });
  assert.equal(normalized.length, 4);
  assert.ok(normalized[0].startSec >= 0.2);
  assert.ok(normalized[3].endSec <= 2.17);
  for (let i = 0; i < normalized.length; i += 1) {
    assert.ok(normalized[i].endSec > normalized[i].startSec);
    if (i > 0) assert.ok(normalized[i].startSec > normalized[i - 1].startSec);
  }
});

test('snapClipWindowToSrtCues expands mid-word recap clip boundaries to complete SRT lines with clean pre/post-roll', () => {
  const cues = [
    { startSec: 100.0, endSec: 102.4, text: 'Tu pistolita no lo va a matar.' },
    { startSec: 102.6, endSec: 104.8, text: 'Tienes que correr ahora mismo.' },
  ];
  // AI cut started 0.4s late into first sentence and ended 0.3s early before second sentence finished
  const snapped = snapClipWindowToSrtCues({
    startSec: 100.4,
    endSec: 104.5,
    cues,
    preRollSec: 0.16,
    postRollSec: 0.24,
    maxExtendSec: 1.6,
    sourceDurationSec: 5400,
  });
  assert.equal(snapped.snapped, true);
  assert.ok(snapped.startSec <= 100.0, `should capture full start + pre-roll (got ${snapped.startSec})`);
  assert.ok(snapped.endSec >= 104.8, `should capture full end + post-roll (got ${snapped.endSec})`);
});

test('computeWhisperClipSpeechTrim trims dead leading and trailing silence while preserving breathing pads', () => {
  const words: CineStudioWordTimestamp[] = [
    { text: 'Corre', startSec: 1.15, endSec: 1.55 },
    { text: 'ahora', startSec: 1.60, endSec: 2.05 },
    { text: 'mismo.', startSec: 2.10, endSec: 2.65 },
  ];
  // 5.2s clip with 1.15s dead silence at start and 2.55s dead air at tail
  const trim = computeWhisperClipSpeechTrim({
    words,
    clipDurationSec: 5.2,
    minClipDurationSec: 2.0,
  });
  assert.equal(trim.shouldTrim, true);
  assert.ok(Math.abs(trim.trimLeadSec - 0.97) <= 0.02, `expected ~0.97s lead trim, got ${trim.trimLeadSec}`);
  assert.ok(trim.trimTailSec >= 1.0 && trim.trimTailSec <= 1.2, `expected capped tail trim <= 1.2s, got ${trim.trimTailSec}`);
  assert.ok(trim.trimmedDurationSec >= 2.0 && trim.trimmedDurationSec < 5.2);
});

test('computeWhisperClipSpeechTrim strictly honors reconciled minClipDurationSec floor', () => {
  const words: CineStudioWordTimestamp[] = [
    { text: 'No', startSec: 1.2, endSec: 1.4 },
    { text: 'dispares.', startSec: 1.45, endSec: 2.1 },
  ];
  // Reconciler requires this clip to stay >= 4.2s to hit the 55s part minimum
  const trim = computeWhisperClipSpeechTrim({
    words,
    clipDurationSec: 4.5,
    minClipDurationSec: 4.2,
  });
  assert.ok(trim.trimmedDurationSec >= 4.2, `must never shrink below floor (got ${trim.trimmedDurationSec})`);
  assert.ok(trim.trimLeadSec + trim.trimTailSec <= 0.31);
});

test('computeWhisperClipSpeechTrim skips trimming when clip already starts and ends tightly on speech', () => {
  const words: CineStudioWordTimestamp[] = [
    { text: 'Escucha', startSec: 0.22, endSec: 0.8 },
    { text: 'esto.', startSec: 0.85, endSec: 2.7 },
  ];
  const trim = computeWhisperClipSpeechTrim({
    words,
    clipDurationSec: 3.1,
    minClipDurationSec: 2.0,
  });
  assert.equal(trim.shouldTrim, false);
  assert.equal(trim.trimLeadSec, 0);
  assert.equal(trim.trimmedDurationSec, 3.1);
});
