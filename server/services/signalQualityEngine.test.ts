import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rankVerifiedSignals,
  sanitizeSignalErrorReason,
} from './signalQualityEngine.ts';

test('rankVerifiedSignals prefers clean 1080p over faster 720p, macroblocked feeds, or unverified language', () => {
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
    ['clean-1080', 'fast-clean-720', 'unrequested-lang-4k', 'fast-macroblocked-720']
  );
});

test('sanitizeSignalErrorReason maps internal codes cleanly and scrubs IPs/URLs/credentials', () => {
  const s1 = sanitizeSignalErrorReason('segment_http_403');
  const s2 = sanitizeSignalErrorReason('timeout while reading stream');
  const s3 = sanitizeSignalErrorReason('macroblock_corruption');
  const s4 = sanitizeSignalErrorReason('http://192.168.1.5:8080/live.ts?token=secret123 failed');

  for (const out of [s1, s2, s3, s4]) {
    assert.equal(out.includes('_'), false, `Sanitized message must not contain underscore: ${out}`);
    assert.equal(out.includes('192.168.1.5'), false, 'IP must be scrubbed');
    assert.equal(out.includes('secret123'), false, 'Token must be scrubbed');
    assert.ok(out.length > 10);
  }
});
