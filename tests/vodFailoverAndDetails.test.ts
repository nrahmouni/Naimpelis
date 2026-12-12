import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  buildProviderVodFailoverTracks,
  extractCleanTitleAndYear,
} from '../server/routes/streamExtractHelpers/directCasesHandler.ts';
import {
  buildSmartConcatQueryVariants,
  extractLocalizedTmdbTitleHints,
  rankTmdbSearchResultsForQuery,
} from '../server/services/tmdbCatalogHelpers.ts';

test('extractCleanTitleAndYear cleans year and episode suffixes cleanly', () => {
  assert.deepEqual(extractCleanTitleAndYear('Nocturne (2026)'), {
    cleanTitle: 'Nocturne',
    year: '2026',
  });
  assert.deepEqual(extractCleanTitleAndYear('Nocturne (2026) - S01E01 Lazarus'), {
    cleanTitle: 'Nocturne',
    year: '2026',
  });
  assert.deepEqual(extractCleanTitleAndYear('La Que Se Avecina 14x03'), {
    cleanTitle: 'La Que Se Avecina',
    year: '',
  });
});

test('buildProviderVodFailoverTracks puts alive mirror first when primary is dead and appends H.264 transcode backup', () => {
  const res = buildProviderVodFailoverTracks({
    rawInput: '/api/providers/series-stream/adtupac/acc1/ep-1.mkv',
    preferLang: 'ES',
    primaryAlive: false,
    aliveMirrorUrls: new Set(['/api/providers/series-stream/server2/acc1/nocturne-s01e01.mp4']),
    warmMirrors: [
      {
        id: 'dead-mirror',
        label: 'SERVER3 · HD',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/series-stream/server3/acc1/dead.mkv',
        resolverType: 'direct_mp4',
      },
      {
        id: 'alive-mirror',
        label: 'SERVER2 · Castellano',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/series-stream/server2/acc1/nocturne-s01e01.mp4',
        resolverType: 'direct_mp4',
      },
    ],
  });

  assert.ok(res.chosenTrack);
  assert.equal(
    res.chosenTrack.resolvedStreamUrl,
    '/api/providers/series-stream/server2/acc1/nocturne-s01e01.mp4'
  );
  // Dead primary is omitted when dead
  assert.ok(
    !res.tracks.some((t) => t.sourceUrl === '/api/providers/series-stream/adtupac/acc1/ep-1.mkv')
  );
  // Alive mirror has ?transcode=1 compatibility backup
  assert.ok(
    res.tracks.some(
      (t) =>
        t.sourceUrl ===
        '/api/providers/series-stream/server2/acc1/nocturne-s01e01.mp4?transcode=1'
    )
  );
});

test('rankTmdbSearchResultsForQuery prioritizes exact title matches over popularity noise', () => {
  const ranked = rankTmdbSearchResultsForQuery(
    [
      { id: 1, name: 'Nocturnal Animals', popularity: 250, vote_count: 5000 },
      { id: 2, name: 'Nocturne', original_name: 'Nocturne', popularity: 12, vote_count: 80 },
    ],
    'Nocturne',
    true
  );
  assert.equal(ranked[0].id, 2);
});

test('extractLocalizedTmdbTitleHints & buildSmartConcatQueryVariants produce clean variants', () => {
  const hints = extractLocalizedTmdbTitleHints({
    title: 'Nocturno',
    original_title: 'Nocturne',
    alternative_titles: { titles: [{ title: 'Nocturne 2026' }] },
  });
  assert.ok(hints.includes('Nocturno'));
  assert.ok(hints.includes('Nocturne'));

  const variants = buildSmartConcatQueryVariants('LaCasaDePapel');
  assert.ok(variants.length > 0);
  assert.ok(variants.some((v) => v.includes(' ')));
});
