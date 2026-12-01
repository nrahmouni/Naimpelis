import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseLiveStreamProtocol,
  decideVodPlaybackStrategy,
  getProviderReliabilityScore,
  matchPrioritySpanishChannelKey,
  parseVodLanguageAndQuality,
  rankProviderAccounts,
  scorePriorityLiveTrack,
  type AccountRuntimeMeta,
} from './xtreamSignalSelector.ts';

test('chooseLiveStreamProtocol defaults to fast m3u8-first and honors learned protocol fallback', () => {
  assert.equal(chooseLiveStreamProtocol('shark-pro'), 'm3u8');
  assert.equal(chooseLiveStreamProtocol('octopus-tv'), 'm3u8');
  assert.equal(chooseLiveStreamProtocol('vod-4k'), 'm3u8');
  assert.equal(chooseLiveStreamProtocol('crystal-pro'), 'm3u8');
  assert.equal(chooseLiveStreamProtocol('shark-pro', 'ts'), 'ts');
  assert.equal(chooseLiveStreamProtocol('shark-pro', 'm3u8'), 'm3u8');
});

test('rankProviderAccounts prioritizes non-cooling accounts with free slots', () => {
  const accounts = [
    { username: 'busy', password: '1' },
    { username: 'dead', password: '2' },
    { username: 'free', password: '3' },
  ];
  const now = 1_700_000_000_000;
  const meta = new Map<string, AccountRuntimeMeta>([
    ['shark-pro:busy', { activeCons: 1, maxConnections: 1 }],
    ['shark-pro:dead', { activeCons: 0, maxConnections: 2, cooldownUntil: now + 60_000 }],
    ['shark-pro:free', { activeCons: 0, maxConnections: 2, lastSuccessAt: now - 5_000 }],
  ]);

  const ranked = rankProviderAccounts('shark-pro', accounts, meta, 0, now);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].account.username, 'free');
  assert.equal(ranked[1].account.username, 'busy');
});

test('rankProviderAccounts falls back to pool when every account is in cooldown', () => {
  const accounts = [
    { username: 'u1', password: '1' },
    { username: 'u2', password: '2' },
  ];
  const now = 1_700_000_000_000;
  const meta = new Map<string, AccountRuntimeMeta>([
    ['octopus-tv:u1', { cooldownUntil: now + 30_000 }],
    ['octopus-tv:u2', { cooldownUntil: now + 30_000 }],
  ]);

  const ranked = rankProviderAccounts('octopus-tv', accounts, meta, 1, now);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].account.username, 'u2');
});

test('decideVodPlaybackStrategy routes incompatible codecs or mkv through FFmpeg', () => {
  assert.equal(
    decideVodPlaybackStrategy('mp4', { videoCodec: 'h264', audioCodec: 'aac', compatibleDirect: true }),
    'direct_range'
  );
  assert.equal(
    decideVodPlaybackStrategy('mp4', { videoCodec: 'h264', audioCodec: 'eac3', compatibleDirect: false }),
    'ffmpeg_audio_aac'
  );
  assert.equal(
    decideVodPlaybackStrategy('mp4', { videoCodec: 'hevc', audioCodec: 'aac', compatibleDirect: false }),
    'ffmpeg_transcode_h264'
  );
  assert.equal(
    decideVodPlaybackStrategy('mkv', { videoCodec: 'h264', audioCodec: 'ac3', compatibleDirect: false }),
    'ffmpeg_audio_aac'
  );
  assert.equal(decideVodPlaybackStrategy('mp4', null), 'direct_range');
});

test('matchPrioritySpanishChannelKey maps Antena 3, laSexta, La 1, DAZN and Movistar accurately', () => {
  assert.equal(matchPrioritySpanishChannelKey('ES | ANTENA 3 FHD', 'ESPAÑA TDT'), 'tdt-antena3');
  assert.equal(matchPrioritySpanishChannelKey('ES: LA SEXTA HD', 'TDT ESP'), 'tdt-lasexta');
  assert.equal(matchPrioritySpanishChannelKey('ES - LA 1 FHD', 'GENERALISTAS'), 'tdt-la1');
  assert.equal(matchPrioritySpanishChannelKey('ES| DAZN LALIGA FHD', 'DEPORTES'), 'dazn-laliga');
  assert.equal(matchPrioritySpanishChannelKey('ES| M. LIGA DE CAMPEONES FHD', 'FUTBOL'), 'mplus-champions');
  assert.equal(matchPrioritySpanishChannelKey('ES| M+ LALIGA HD', 'FUTBOL'), 'mplus-laliga');
  assert.equal(matchPrioritySpanishChannelKey('DE: DAZN 1 HD', 'GERMANY'), null);
});

test('scorePriorityLiveTrack prefers low-latency ES H.264 FHD on reliable portals over ultra-vip or HEVC', () => {
  const octopusFhd = scorePriorityLiveTrack({
    name: 'ES| ANTENA 3 FHD',
    categoryName: 'ESPAÑA',
    langTag: 'ES',
    qualityLabel: '1080p FHD',
    providerScore: getProviderReliabilityScore('octopus-tv'),
    freeSlots: 1,
    latencyMs: 90,
  });
  const sharkFhd = scorePriorityLiveTrack({
    name: 'ES| ANTENA 3 FHD',
    categoryName: 'ESPAÑA',
    langTag: 'ES',
    qualityLabel: '1080p FHD',
    providerScore: getProviderReliabilityScore('shark-pro'),
    freeSlots: 1,
    latencyMs: 120,
  });
  const ultraVip4k = scorePriorityLiveTrack({
    name: 'ES| ANTENA 3 4K',
    categoryName: 'ESPAÑA',
    langTag: 'ES',
    qualityLabel: '4K UHD',
    providerScore: getProviderReliabilityScore('ultra-vip'),
    freeSlots: 1,
    latencyMs: 120,
  });
  const slowHevc = scorePriorityLiveTrack({
    name: 'ES| ANTENA 3 4K HEVC RAW',
    categoryName: 'ESPAÑA',
    langTag: 'ES',
    qualityLabel: '4K UHD',
    providerScore: 100,
    freeSlots: 0,
    latencyMs: 1200,
  });
  assert.ok(octopusFhd > sharkFhd);
  assert.ok(sharkFhd > ultraVip4k);
  assert.ok(ultraVip4k > slowHevc);
});

test('parseVodLanguageAndQuality extracts clean badges for VOD cards', () => {
  assert.deepEqual(parseVodLanguageAndQuality('|VO-4K| Un hipster en la España vacía (2024)', 'VOD 4K Castellano'), {
    langCode: 'ES',
    langBadge: 'Castellano',
    qualityLabel: '4K UHD',
  });
  assert.deepEqual(parseVodLanguageAndQuality('Predator Badlands (2025) VOSE 1080p', 'Estrenos VOSE'), {
    langCode: 'VOSE',
    langBadge: 'VOSE',
    qualityLabel: '1080p',
  });
  assert.deepEqual(parseVodLanguageAndQuality('[LAT] Avengers BluRay', 'Latino 1080p'), {
    langCode: 'LAT',
    langBadge: 'Latino',
    qualityLabel: '1080p',
  });
});
