import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  buildCleanHlsConfig,
  formatTimeSec,
  selectNextFailoverTrackIndex,
  shouldFailoverOnStallBurst,
  shouldFailoverOnTimeoutBurst,
} from './hlsPlayerConfig';
import type { CleanVodTrack } from './types';

test('splits TTFB timeout strictly below total load timeout for VOD requests', () => {
  const cfg = buildCleanHlsConfig();
  assert.ok(cfg.fragLoadPolicy?.default);
  assert.ok(cfg.manifestLoadPolicy?.default);
  assert.ok(
    cfg.fragLoadPolicy.default.maxTimeToFirstByteMs < cfg.fragLoadPolicy.default.maxLoadTimeMs
  );
  assert.ok(
    cfg.manifestLoadPolicy.default.maxTimeToFirstByteMs < cfg.manifestLoadPolicy.default.maxLoadTimeMs
  );
  assert.equal(cfg.lowLatencyMode, false);
});

test('selectNextFailoverTrackIndex prefers distinct CDN hosts and skips failed tracks', () => {
  const tracks: CleanVodTrack[] = [
    { id: '0', label: 'A1', lang: 'ES', host: 's1.bad.com', kind: 'hls', proxyUrl: '/1', isPrimary: true },
    { id: '1', label: 'A2', lang: 'ES', host: 's1.bad.com', kind: 'hls', proxyUrl: '/2', isPrimary: false },
    { id: '2', label: 'B1', lang: 'ES', host: 'edge.good.com', kind: 'hls', proxyUrl: '/3', isPrimary: false },
  ];

  assert.equal(selectNextFailoverTrackIndex(tracks, 0, new Set([0])), 2);
  assert.equal(selectNextFailoverTrackIndex(tracks, 0, new Set([0, 2])), 1);
  assert.equal(selectNextFailoverTrackIndex(tracks, 0, new Set([0, 1, 2])), null);
});

test('shouldFailoverOnStallBurst triggers only when 3 stalls occur within 45 seconds', () => {
  assert.deepEqual(shouldFailoverOnStallBurst([10_000, 20_000], 30_000), {
    shouldFailover: false,
    pruned: [10_000, 20_000],
  });
  assert.deepEqual(shouldFailoverOnStallBurst([10_000, 20_000, 35_000], 40_000), {
    shouldFailover: true,
    pruned: [10_000, 20_000, 35_000],
  });
  // Old stall outside the 45s window is pruned.
  assert.deepEqual(shouldFailoverOnStallBurst([1_000, 50_000, 60_000], 65_000), {
    shouldFailover: false,
    pruned: [50_000, 60_000],
  });
});

test('shouldFailoverOnTimeoutBurst triggers after 2 timeouts within 60 seconds', () => {
  assert.deepEqual(shouldFailoverOnTimeoutBurst([10_000], 20_000), {
    shouldFailover: false,
    pruned: [10_000],
  });
  assert.deepEqual(shouldFailoverOnTimeoutBurst([10_000, 30_000], 45_000), {
    shouldFailover: true,
    pruned: [10_000, 30_000],
  });
  assert.deepEqual(shouldFailoverOnTimeoutBurst([1_000, 80_000], 85_000), {
    shouldFailover: false,
    pruned: [80_000],
  });
});

test('formatTimeSec formats mm:ss and hh:mm:ss cleanly', () => {
  assert.equal(formatTimeSec(0), '0:00');
  assert.equal(formatTimeSec(65.9), '1:05');
  assert.equal(formatTimeSec(3661), '1:01:01');
  assert.equal(formatTimeSec(Number.NaN), '0:00');
});
