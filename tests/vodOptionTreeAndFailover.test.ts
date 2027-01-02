import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  clearVodSourceMapCachesForTests,
  inferSourceProviderName,
  isVodSourceUrlQuarantined,
  loadPersistedVodOptionTree,
  normalizeVodLanguageCode,
  persistVodSourceMap,
  pickNextHealthyVodOption,
  quarantineVodSourceUrl,
  rankVodOptionsByPreference,
} from '../server/services/vodSourceMapService.ts';
import { readSeriesSeason, rememberSeriesSeason } from '../src/utils/seriesSeasonCache.ts';

test('strict ES vs LAT language normalization never conflates Castellano with Latino', () => {
  assert.equal(normalizeVodLanguageCode('ES', 'Castellano 1080p'), 'ES');
  assert.equal(normalizeVodLanguageCode('ES-ES', 'Español de España'), 'ES');
  assert.equal(normalizeVodLanguageCode('LAT', 'Latino HD'), 'LAT');
  assert.equal(normalizeVodLanguageCode('ES', 'Español Latino'), 'LAT');
  assert.equal(normalizeVodLanguageCode('VOSE', 'Subtitulado'), 'VOSE');
  assert.equal(normalizeVodLanguageCode('EN', 'English Original'), 'EN');
});

test('option tree persists Movidy/SeriesMetro/GNULA/Bingetrix options and immediately fails over on quarantine', async () => {
  clearVodSourceMapCachesForTests();

  const saved = await persistVodSourceMap({
    mediaType: 'tv',
    tmdbId: 292741,
    title: 'Nocturno',
    season: 1,
    episode: 2,
    tracks: [
      {
        id: 'seriesmetro-es-1',
        label: 'SeriesMetro · Castellano',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://www3.seriesmetro.net/?trembed=0&trid=11&trtype=2',
        resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.seriesmetro.net%2Fes1.m3u8',
        resolverType: 'direct_hls',
      },
      {
        id: 'movidy-es-2',
        label: 'Movidy · Castellano',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://movidy.work/ver/nocturno/',
        resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.movidy.ws%2Fes2.m3u8',
        resolverType: 'direct_hls',
      },
      {
        id: 'gnula-lat-1',
        label: 'GNULA · Latino',
        lang: 'LAT',
        quality: '1080p',
        sourceUrl: 'https://gnulahd.nu/ver/nocturno/',
        resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.gnula.nu%2Flat1.m3u8',
        resolverType: 'direct_hls',
      },
      {
        id: 'bingetrix-vose-1',
        label: 'Bingetrix · VOSE',
        lang: 'VOSE',
        quality: '1080p',
        sourceUrl: 'https://bingetrix.to/watch/tv/292741/1/2',
        resolvedStreamUrl: '/api/hls-proxy?url=https%3A%2F%2Fcdn.bingetrix.to%2Fvose1.m3u8',
        resolverType: 'direct_hls',
      },
    ],
  });

  assert.equal(saved, 4);

  const tree = await loadPersistedVodOptionTree({
    mediaType: 'tv',
    tmdbId: 292741,
    season: 1,
    episode: 2,
    preferLang: 'ES',
  });

  assert.equal(tree.cached, true);
  assert.equal(tree.sourceLayer, 'l1');
  assert.deepEqual(tree.availableLanguages, ['ES', 'LAT', 'VOSE']);
  assert.equal(tree.options[0].providerName, 'SeriesMetro');
  assert.equal(tree.options[1].providerName, 'Movidy');
  assert.equal(inferSourceProviderName('gnula-lat-1', 'GNULA', 'https://gnulahd.nu/'), 'GNULA');
  assert.equal(inferSourceProviderName('bingetrix-1', 'Bingetrix', 'https://bingetrix.to/'), 'Bingetrix');

  // Fail primary SeriesMetro ES stream -> failover picks Movidy ES mirror first (same language)
  const failedPrimary = tree.options[0].resolvedStreamUrl || tree.options[0].sourceUrl;
  quarantineVodSourceUrl(failedPrimary, 'MEDIA_ERR_SRC_NOT_SUPPORTED');

  const nextSameLang = pickNextHealthyVodOption(tree.options, [failedPrimary], 'ES');
  assert.ok(nextSameLang);
  assert.equal(nextSameLang.id, 'movidy-es-2');
  assert.equal(nextSameLang.lang, 'ES');

  // Fail second ES mirror too -> failover advances cleanly to LAT backup
  const failedSecond = nextSameLang.resolvedStreamUrl || nextSameLang.sourceUrl;
  quarantineVodSourceUrl(failedSecond, 'http_403');
  const nextCrossLang = pickNextHealthyVodOption(tree.options, [failedPrimary, failedSecond], 'ES');
  assert.ok(nextCrossLang);
  assert.equal(nextCrossLang.id, 'gnula-lat-1');
  assert.equal(nextCrossLang.lang, 'LAT');

  // Quarantined tracks sink to bottom of ranked tree
  const rankedAfter = rankVodOptionsByPreference(tree.options, 'ES');
  assert.equal(rankedAfter[0].id, 'gnula-lat-1');
  assert.equal(rankedAfter[rankedAfter.length - 1].quarantined, true);
});

test('seriesSeasonCache returns cached season instantly and expires cleanly after TTL', () => {
  const now = 1_700_000_000_000;
  rememberSeriesSeason(
    {
      tmdbId: 292741,
      title: 'Nocturno',
      originalTitle: 'Nocturno',
      year: '2026',
      rating: '8.1',
      overview: 'Serie de prueba.',
      poster: '',
      backdrop: '',
      seasons: [{ seasonNumber: 1, name: 'Temporada 1', episodeCount: 1 }],
      activeSeason: 1,
      availableLanguages: ['ES', 'VOSE'],
      episodes: [
        {
          id: 'ep-292741-1-1',
          episodeNumber: 1,
          seasonNumber: 1,
          title: 'Piloto',
          overview: '',
          still: '',
        },
      ],
    },
    'es',
    now
  );

  const hit = readSeriesSeason(292741, 1, 'es', now + 10_000);
  assert.ok(hit);
  assert.deepEqual(hit.availableLanguages, ['ES', 'VOSE']);
  assert.equal(readSeriesSeason(292741, 1, 'es', now + 6 * 60_000), null);
});

test('forced retries ignore soft track_probe_failed quarantines but still respect real playback_error quarantines', () => {
  clearVodSourceMapCachesForTests();
  const softUrl = 'https://morencius.com/e/retry-test-soft';
  const hardUrl = 'https://morencius.com/e/retry-test-hard';

  quarantineVodSourceUrl(softUrl, 'track_probe_failed');
  quarantineVodSourceUrl(hardUrl, 'MEDIA_ERR_SRC_NOT_SUPPORTED');

  assert.equal(isVodSourceUrlQuarantined(softUrl), true);
  assert.equal(isVodSourceUrlQuarantined(softUrl, { ignoreSoftProbe: true }), false);
  assert.equal(isVodSourceUrlQuarantined(hardUrl), true);
  assert.equal(isVodSourceUrlQuarantined(hardUrl, { ignoreSoftProbe: true }), true);
});

