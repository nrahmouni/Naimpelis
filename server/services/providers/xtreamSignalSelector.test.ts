import { test } from 'vitest';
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
import { inferProviderTrackLang } from './xtreamMetadataHelpers.ts';

test('chooseLiveStreamProtocol defaults to m3u8-first and honors learned fallback', () => {
  assert.equal(chooseLiveStreamProtocol('shark-pro'), 'm3u8');
  assert.equal(chooseLiveStreamProtocol('octopus-tv'), 'm3u8');
  assert.equal(chooseLiveStreamProtocol('vod-4k'), 'm3u8');
  assert.equal(chooseLiveStreamProtocol('crystal-pro'), 'm3u8');
  assert.equal(chooseLiveStreamProtocol('shark-pro', 'ts'), 'ts');
  assert.equal(chooseLiveStreamProtocol('octopus-tv', 'ts'), 'ts');
  assert.equal(chooseLiveStreamProtocol('octopus-tv', 'm3u8'), 'm3u8');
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

test('matchPrioritySpanishChannelKey & inferProviderTrackLang reject foreign leaks and keep real Spanish TDT feeds', () => {
  const foreignLeaks: Array<[string, string]> = [
    ['CH| RSI LA 2 (I)', 'CH| SUNRISE ITALIANO'],
    ['SW: RSI LA 1 FHD', 'SWITZERLAND'],
    ['VE| ANTENA 3 HD', 'AM| 360NET'],
    ['|ARG| Antena 3', 'ARGENTINE | OTT'],
    ['[US] Antena 3 Spain HD [SP]', 'US| LATINO'],
    ['|AT| TELE 5', 'AT| AUSTRIA'],
    ['CH| Tele 5 FHD (D)', 'CH| SUNRISE DEUTSCH'],
    ['CAR: NBC Miami LA 6', 'CARIBBEAN'],
    ['BG: NOVA NEWS FHD', 'BULGARIA'],
    ['CZ| Nova Sport 2 HD', 'CZECH'],
    ['|BR| Mega Pix HD', 'BRAZIL'],
    ['SP| Go3 Sport 1 FHD', 'BALTIC'],
    ['AU| LaLiga TV FHD', 'AU| AUSTRALIA'],
    ['AU| LaLiga TV FHD', 'ESPAÑA | LALIGA'],
    ['Af | DSTV: ESPN 2', 'AFRICA SPORTS'],
    ['DAZN JP 24|  Spain U17 v Republic of Ireland U17', 'PPV EVENTS'],
    ['DAZN CA 06|  Brazil U17 vs. Morocco U17', 'PPV EVENTS'],
    ['ME| Elta 1', 'EX-YU | MONTENEGRO'],
    ['ME| Elta 2', 'BALKAN'],
  ];

  for (const [name, cat] of foreignLeaks) {
    assert.equal(
      matchPrioritySpanishChannelKey(name, cat),
      null,
      `Expected foreign leak "${cat} || ${name}" NOT to match any Spanish TDT key`
    );
    const lang = inferProviderTrackLang(cat, name);
    assert.notEqual(
      lang,
      'ES',
      `Expected foreign leak "${cat} || ${name}" NOT to infer ES (got ${lang})`
    );
    assert.notEqual(
      lang,
      'TW',
      `Expected foreign leak "${cat} || ${name}" NOT to infer TW (got ${lang})`
    );
    assert.notEqual(
      lang,
      'HK',
      `Expected foreign leak "${cat} || ${name}" NOT to infer HK (got ${lang})`
    );
  }

  const validSpanishTdt: Array<[string, string, string]> = [
    ['ES: LA 1 HD', '|ES| ESPAGNE', 'tdt-la1'],
    ['P-ES| La2 FHD', 'SPAIN - أسبانيا', 'tdt-la2'],
    ['ES-Z| Antena 3 FHD', 'ES| GENERAL', 'tdt-antena3'],
    ['|4K| ES| LA 1 UHD', 'TV 4K UHD | OTT', 'tdt-la1'],
    ['ES| LA SEXTA FHD', 'ESPANA | OTT', 'tdt-lasexta'],
    ['ES: NOVA HD', 'ESPANA | OTT', 'tdt-nova'],
    ['ES: mega', '|ES| ESPAGNE', 'tdt-mega'],
    ['ES: Telecinco FHD', 'SPAIN - أسبانيا', 'tdt-telecinco'],
  ];

  for (const [name, cat, expectedKey] of validSpanishTdt) {
    assert.equal(
      matchPrioritySpanishChannelKey(name, cat),
      expectedKey,
      `Expected "${cat} || ${name}" to match ${expectedKey}`
    );
    assert.equal(
      inferProviderTrackLang(cat, name),
      'ES',
      `Expected "${cat} || ${name}" to infer ES`
    );
  }
});

test('scorePriorityLiveTrack prefers low-latency ES H.264 FHD on reliable portals over HEVC or lower-tier portals', () => {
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
  const activeCdns4k = scorePriorityLiveTrack({
    name: 'ES| ANTENA 3 4K',
    categoryName: 'ESPAÑA',
    langTag: 'ES',
    qualityLabel: '4K UHD',
    providerScore: getProviderReliabilityScore('active-cdns'),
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
  assert.ok(sharkFhd > octopusFhd);
  assert.ok(octopusFhd > activeCdns4k);
  assert.ok(activeCdns4k > slowHevc);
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
  assert.deepEqual(parseVodLanguageAndQuality('Nocturno (2025)', 'NETFLIX SERIES'), {
    langCode: 'MULTI',
    langBadge: 'VO / Multi',
    qualityLabel: 'HD',
  });
  assert.deepEqual(parseVodLanguageAndQuality('Nocturno SUB AR', 'ARABIC SERIES'), {
    langCode: 'MULTI',
    langBadge: 'VO / Sub AR',
    qualityLabel: 'HD',
  });
});

test('matchPrioritySpanishChannelKey blocks Antena 3 Romania and prevents beIN from hijacking linear Movistar/DAZN channels', () => {
  assert.equal(matchPrioritySpanishChannelKey('RO | ANTENA 3 CNN HD', 'ROMANIA'), null);
  assert.equal(matchPrioritySpanishChannelKey('ES | ANTENA 3 CNN', 'ESPAÑA TDT'), null);
  assert.equal(matchPrioritySpanishChannelKey('ANTENA 3.RO', 'ESPAÑA'), null);
  assert.equal(matchPrioritySpanishChannelKey('ES | beIN Sports LaLiga HD', 'ESPAÑA DEPORTES'), null);
  assert.equal(matchPrioritySpanishChannelKey('ES | beIN Sports Champions', 'ESPAÑA FUTBOL'), null);
});

test('inferProviderTrackLang strictSpanish prevents Arabic-subbed and untagged series from defaulting to Castellano', () => {
  assert.equal(inferProviderTrackLang('NETFLIX SERIES', 'Nocturno', { strictSpanish: true }), 'OTHER');
  assert.equal(inferProviderTrackLang('SERIES SUB AR', 'Nocturno', { strictSpanish: true }), 'AR');
  assert.equal(inferProviderTrackLang('مسلسلات اجنبية', 'Nocturno', { strictSpanish: true }), 'AR');
  assert.equal(inferProviderTrackLang('SERIES ESPAÑA CASTELLANO', 'Nocturno', { strictSpanish: true }), 'ES');
  assert.equal(inferProviderTrackLang('SERIES', 'ES | Nocturno', { strictSpanish: true }), 'ES');
});

