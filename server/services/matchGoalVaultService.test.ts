import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  buildFfmpegHeadersArg,
  detectBarcaOrMadridMenFirstTeam,
  getGoalVaultLibrary,
  getGoalVaultMatchStatus,
  isValidGoalVaultClipId,
  listGoalVaultClips,
  scoreRbtvChannelLabel,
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

test('detectBarcaOrMadridMenFirstTeam matches only Spain men first teams', () => {
  assert.equal(detectBarcaOrMadridMenFirstTeam({ homeTeam: 'FC Barcelona', awayTeam: 'Sevilla', leagueName: 'LaLiga' }), 'barca');
  assert.equal(detectBarcaOrMadridMenFirstTeam({ homeTeam: 'Arsenal', awayTeam: 'Real Madrid', leagueName: 'UEFA Champions League' }), 'madrid');
  assert.equal(detectBarcaOrMadridMenFirstTeam({ homeTeam: 'Barcelona Femenino', awayTeam: 'Levante' }), null);
  assert.equal(detectBarcaOrMadridMenFirstTeam({ homeTeam: 'Real Madrid Castilla', awayTeam: 'Ibiza' }), null);
  assert.equal(detectBarcaOrMadridMenFirstTeam({ homeTeam: 'Barcelona SC', awayTeam: 'Emelec', leagueName: 'LigaPro Ecuador' }), null);
  assert.equal(detectBarcaOrMadridMenFirstTeam({ homeTeam: 'Barça Atlètic', awayTeam: 'Nàstic' }), null);
  assert.equal(detectBarcaOrMadridMenFirstTeam({ homeTeam: 'Real Madrid Baloncesto', awayTeam: 'Baskonia' }), null);
});

test('getGoalVaultMatchStatus, listGoalVaultClips, and getGoalVaultLibrary return clean defaults and >=48h retention', async () => {
  const status = getGoalVaultMatchStatus('teams:test_a__test_b');
  assert.equal(status.armed, false);
  assert.equal(status.recording, false);
  assert.equal(status.bufferedSeconds, 0);

  const clips = await listGoalVaultClips({ matchKey: 'teams:test_a__test_b' });
  assert.deepEqual(clips, []);

  const lib = await getGoalVaultLibrary({ club: 'all' });
  assert.ok(lib.retentionHours >= 48, `Expected >=48h retention, got ${lib.retentionHours}h`);
  assert.equal(lib.autoTeams.length, 2);
});

test('buildFfmpegHeadersArg emits both Referer and Origin headers', () => {
  const headers = buildFfmpegHeadersArg('https://zac21.superabbit77hd.xyz/embed/123');
  assert.equal(
    headers,
    'Referer: https://zac21.superabbit77hd.xyz/embed/123\r\nOrigin: https://zac21.superabbit77hd.xyz\r\n'
  );
  assert.equal(buildFfmpegHeadersArg(''), null);
  assert.equal(buildFfmpegHeadersArg('ftp://invalid.host'), null);
});

test('scoreRbtvChannelLabel ranks Movistar/DAZN Spanish feeds above generic feeds', () => {
  const movistar2 = scoreRbtvChannelLabel('Movistar LaLiga 2 FHD');
  const daznEs = scoreRbtvChannelLabel('DAZN LaLiga ES');
  const generic = scoreRbtvChannelLabel('Stream 4 SD');
  assert.ok(movistar2 > daznEs);
  assert.ok(daznEs > generic);
});
