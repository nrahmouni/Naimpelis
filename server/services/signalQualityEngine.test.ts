import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMeasuredQualityScore,
  rankVerifiedSignals,
  sanitizeSignalErrorReason,
} from './signalQualityEngine';

test('computeMeasuredQualityScore ranks clean 1080p/4K above 720p and penalizes macroblocks heavily', () => {
  const clean4k = computeMeasuredQualityScore({
    width: 3840,
    height: 2160,
    bitrateKbps: 8000,
    fps: 50,
    macroblockErrors: 0,
    hasVideo: true,
    hasAudio: true,
    audible: true,
  });
  const clean1080 = computeMeasuredQualityScore({
    width: 1920,
    height: 1080,
    bitrateKbps: 4800,
    fps: 25,
    macroblockErrors: 0,
    hasVideo: true,
    hasAudio: true,
    audible: true,
  });
  const clean720 = computeMeasuredQualityScore({
    width: 1280,
    height: 720,
    bitrateKbps: 2000,
    fps: 25,
    macroblockErrors: 0,
    hasVideo: true,
    hasAudio: true,
    audible: true,
  });
  const macroblocked720 = computeMeasuredQualityScore({
    width: 1280,
    height: 720,
    bitrateKbps: 1500,
    fps: 25,
    macroblockErrors: 3,
    hasVideo: true,
    hasAudio: true,
    audible: true,
  });

  assert.equal(clean4k.tier, '4k');
  assert.equal(clean1080.tier, '1080p');
  assert.equal(clean1080.isCleanHighDef, true);
  assert.equal(clean720.tier, '720p');
  assert.equal(macroblocked720.tier, 'corrupt');
  assert.ok(clean4k.qualityScore > clean1080.qualityScore);
  assert.ok(clean1080.qualityScore > clean720.qualityScore);
  assert.ok(clean720.qualityScore > macroblocked720.qualityScore);
});

test('rankVerifiedSignals prefers clean 1080p over faster 720p or macroblocked feeds', () => {
  const ranked = rankVerifiedSignals([
    {
      id: 'fast-macroblocked-720',
      langVerified: true,
      signalLatencyMs: 220,
      qualityScore: 15,
      height: 720,
      macroblockErrors: 3,
    },
    {
      id: 'fast-clean-720',
      langVerified: true,
      signalLatencyMs: 260,
      qualityScore: 64,
      height: 720,
      macroblockErrors: 0,
    },
    {
      id: 'clean-1080',
      langVerified: true,
      signalLatencyMs: 850,
      qualityScore: 92,
      height: 1080,
      macroblockErrors: 0,
    },
    {
      id: 'unrequested-lang-4k',
      langVerified: false,
      signalLatencyMs: 300,
      qualityScore: 108,
      height: 2160,
      macroblockErrors: 0,
    },
  ]);

  assert.deepEqual(
    ranked.map((r) => r.id),
    ['clean-1080', 'fast-clean-720', 'fast-macroblocked-720', 'unrequested-lang-4k']
  );
});

test('sanitizeSignalErrorReason never leaks snake_case internal codes', () => {
  const s1 = sanitizeSignalErrorReason('segment_http_403');
  const s2 = sanitizeSignalErrorReason('segment_transport_error');
  const s3 = sanitizeSignalErrorReason('provider_live_unreachable');
  const s4 = sanitizeSignalErrorReason('macroblock_corruption');
  const s5 = sanitizeSignalErrorReason('some_unexpected_internal_code');

  for (const out of [s1, s2, s3, s4, s5]) {
    assert.equal(out.includes('_'), false, `Sanitized message must not contain underscore: ${out}`);
    assert.ok(out.length > 10);
  }
});
