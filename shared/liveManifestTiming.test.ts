import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  liveBudgetsMs,
  liveManifestMaxRetries,
  liveProviderClientHeadroomMs,
  liveServerHardDeadlineGraceMs,
  manifestStartupWatchdogMs,
  manifestTimeoutMs,
  remainingManifestBudgetMs,
} from './liveManifestTiming.ts';

test('remainingManifestBudgetMs never inflates past deadline and stops below minUsableMs', () => {
  const deadline = 10_000;
  assert.equal(remainingManifestBudgetMs(deadline, 10_500, 1_200, 4_500), 0);
  assert.equal(remainingManifestBudgetMs(deadline, 9_000, 1_200, 4_500), 0);
  assert.equal(remainingManifestBudgetMs(deadline, 8_500, 1_200, 4_500), 1_500);
  assert.equal(remainingManifestBudgetMs(deadline, 2_000, 1_200, 4_500), 4_500);
});

test('server hard deadline always stays strictly below client manifestTimeoutMs', () => {
  const autoClientTimeout = manifestTimeoutMs('/api/providers/live/24tv/182817.m3u8', true, false);
  const belixClientTimeout = manifestTimeoutMs('/api/belix/stream/743023.m3u8', true, true);
  const manualClientTimeout = manifestTimeoutMs('/api/providers/live/24tv/182817.m3u8?manual=1', true, false);

  assert.equal(autoClientTimeout, liveBudgetsMs.automatic + liveProviderClientHeadroomMs);
  assert.equal(belixClientTimeout, liveBudgetsMs.automatic + liveProviderClientHeadroomMs);
  assert.equal(manualClientTimeout, liveBudgetsMs.manual + liveProviderClientHeadroomMs);

  assert.ok(
    liveBudgetsMs.automatic + liveServerHardDeadlineGraceMs < autoClientTimeout,
    'automatic server ceiling must finish before client timeout'
  );
  assert.ok(
    liveBudgetsMs.manual + liveServerHardDeadlineGraceMs < manualClientTimeout,
    'manual server ceiling must finish before client timeout'
  );
});

test('manifestTimeoutMs grants proxied live endpoints mobile headroom while keeping direct CDNs fast', () => {
  assert.equal(manifestTimeoutMs('/api/hls-proxy/stream.m3u8?url=https://a.test/live.m3u8', true, false), 7500);
  assert.equal(manifestTimeoutMs('/api/turbostream/media/abc123', true, false), 7500);
  assert.equal(manifestTimeoutMs('https://cdn.example.com/live/index.m3u8', true, false), 4800);
  assert.equal(manifestTimeoutMs('/api/providers/live/24tv/1.m3u8', false, false), 6500);
});

test('liveManifestMaxRetries avoids double-waiting on server-resolved live streams when backups exist', () => {
  assert.equal(liveManifestMaxRetries('/api/providers/live/24tv/182817.m3u8', true, true), 0);
  assert.equal(liveManifestMaxRetries('/api/belix/stream/743023.m3u8', true, true), 0);
  assert.equal(liveManifestMaxRetries('/api/providers/live/24tv/182817.m3u8', true, false), 1);
  assert.equal(liveManifestMaxRetries('https://cdn.example.com/live.m3u8', true, true), 1);
  assert.equal(liveManifestMaxRetries('/api/providers/live/24tv/182817.m3u8', false, true), 2);

  const watchdogWithBackups = manifestStartupWatchdogMs(10_000, 0, 200, true);
  assert.equal(watchdogWithBackups, 11_000);
});
