import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getGoalVaultMatchStatus,
  isValidGoalVaultClipId,
  listGoalVaultClips,
  unwrapStreamUrlForGoalVault,
} from './matchGoalVaultService.ts';

test('unwrapStreamUrlForGoalVault unwraps hls-proxy and ts-proxy URLs with referer', () => {
  const proxied =
    '/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Fcdn.example.com%2Flive%2Findex.m3u8&referer=https%3A%2F%2Fplayer.example.com%2F';
  const res = unwrapStreamUrlForGoalVault(proxied);
  assert.deepEqual(res, {
    url: 'https://cdn.example.com/live/index.m3u8',
    referer: 'https://player.example.com/',
  });

  const direct = unwrapStreamUrlForGoalVault('https://stream.example.com/live.m3u8', 'https://ref.example.com');
  assert.deepEqual(direct, {
    url: 'https://stream.example.com/live.m3u8',
    referer: 'https://ref.example.com',
  });

  assert.equal(unwrapStreamUrlForGoalVault(''), null);
  assert.equal(unwrapStreamUrlForGoalVault('javascript:alert(1)'), null);
});

test('isValidGoalVaultClipId rejects path traversal and accepts valid clip IDs', () => {
  assert.equal(isValidGoalVaultClipId('gv_m5abc123_9f8e7d6c'), true);
  assert.equal(isValidGoalVaultClipId('../etc/passwd'), false);
  assert.equal(isValidGoalVaultClipId('a/b/c'), false);
  assert.equal(isValidGoalVaultClipId('short'), false);
});

test('getGoalVaultMatchStatus and listGoalVaultClips return clean defaults for unarmed match', async () => {
  const status = getGoalVaultMatchStatus('teams:test_a__test_b');
  assert.equal(status.armed, false);
  assert.equal(status.recording, false);
  assert.equal(status.bufferedSeconds, 0);

  const clips = await listGoalVaultClips({ matchKey: 'teams:test_a__test_b' });
  assert.deepEqual(clips, []);
});
