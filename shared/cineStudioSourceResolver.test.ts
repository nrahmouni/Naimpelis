import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  buildCinemaExtractQueryParams,
  extractSafeTmdbId,
  formatCineStudioSourceFailureReason,
  getCompatibleFallbackLanguages,
  isStrictTitleYearMatch,
} from './cineStudioSourceResolver';

test('extractSafeTmdbId accepts numeric TMDB IDs and tagged catalog IDs, rejects Xtream provider IDs', () => {
  assert.equal(extractSafeTmdbId(1368337), 1368337);
  assert.equal(extractSafeTmdbId('1368337'), 1368337);
  assert.equal(extractSafeTmdbId(undefined, 'es-all-movie-1368337'), 1368337);
  assert.equal(extractSafeTmdbId('es-all-tv-94605'), 94605);
  assert.equal(extractSafeTmdbId(undefined, 'prov-mov-shark-pro-99123'), undefined);
  assert.equal(extractSafeTmdbId('prov-mov-belix-5541'), undefined);
  assert.equal(extractSafeTmdbId('xtream-vod-421'), undefined);
  assert.equal(extractSafeTmdbId(0), undefined);
});

test('isStrictTitleYearMatch prevents La Odisea (2026) from matching 1997 or 2016 titles', () => {
  assert.equal(
    isStrictTitleYearMatch({
      candidateTitle: 'La Odisea',
      candidateOriginalTitle: 'The Odyssey',
      candidateReleaseDate: '2026-07-17',
      expectedTitle: 'La Odisea',
      expectedOrigTitle: 'The Odyssey',
      expectedYear: '2026',
    }),
    true
  );

  // Older miniseries / films with identical title MUST be rejected
  assert.equal(
    isStrictTitleYearMatch({
      candidateTitle: 'La Odisea',
      candidateOriginalTitle: 'The Odyssey',
      candidateReleaseDate: '1997-05-18',
      expectedTitle: 'La Odisea',
      expectedOrigTitle: 'The Odyssey',
      expectedYear: '2026',
    }),
    false
  );

  assert.equal(
    isStrictTitleYearMatch({
      candidateTitle: "L'Odyssée",
      candidateOriginalTitle: "L'Odyssée",
      candidateReleaseDate: '2016-10-12',
      expectedTitle: 'La Odisea',
      expectedOrigTitle: 'The Odyssey',
      expectedYear: '2026',
    }),
    false
  );

  // Missing release date when expectedYear is known MUST be rejected
  assert.equal(
    isStrictTitleYearMatch({
      candidateTitle: 'La Odisea',
      candidateReleaseDate: '',
      expectedTitle: 'La Odisea',
      expectedYear: '2026',
    }),
    false
  );

  // Unrelated 2026 title MUST be rejected
  assert.equal(
    isStrictTitleYearMatch({
      candidateTitle: 'Dune: Messiah',
      candidateOriginalTitle: 'Dune: Messiah',
      candidateReleaseDate: '2026-12-18',
      expectedTitle: 'La Odisea',
      expectedOrigTitle: 'The Odyssey',
      expectedYear: '2026',
    }),
    false
  );
});

test('buildCinemaExtractQueryParams mirrors Cinema movieRequest parameters faithfully', () => {
  const qs = buildCinemaExtractQueryParams({
    title: 'La Odisea',
    origTitle: 'The Odyssey',
    year: '2026',
    catalogId: 'es-all-movie-1368337',
    preferLang: 'ES',
    movidyUrl: 'https://movidy.example/la-odisea',
    gnulaUrl: 'https://gnula.example/la-odisea',
    directUrl: '/api/providers/vod/shark/991.mp4',
  });

  assert.equal(qs.get('mediaType'), 'movie');
  assert.equal(qs.get('tmdbId'), '1368337');
  assert.equal(qs.get('title'), 'La Odisea');
  assert.equal(qs.get('origTitle'), 'The Odyssey');
  assert.equal(qs.get('year'), '2026');
  assert.equal(qs.get('preferLang'), 'ES');
  assert.equal(qs.get('url'), 'https://movidy.example/la-odisea');
  assert.equal(qs.get('movidyUrl'), 'https://movidy.example/la-odisea');
  assert.equal(qs.get('gnulaUrl'), 'https://gnula.example/la-odisea');
  assert.equal(qs.get('directUrl'), '/api/providers/vod/shark/991.mp4');
});

test('getCompatibleFallbackLanguages preserves primary language first and covers all compatible languages', () => {
  assert.deepEqual(getCompatibleFallbackLanguages('ES'), ['ES', 'LAT', 'VOSE', 'EN']);
  assert.deepEqual(getCompatibleFallbackLanguages('LAT'), ['LAT', 'ES', 'VOSE', 'EN']);
  assert.deepEqual(getCompatibleFallbackLanguages('VOSE'), ['VOSE', 'ES', 'LAT', 'EN']);
  assert.deepEqual(getCompatibleFallbackLanguages('EN'), ['EN', 'VOSE', 'ES', 'LAT']);
});

test('formatCineStudioSourceFailureReason surfaces exact unreleased date and tested servers/languages', () => {
  const unreleasedMsg = formatCineStudioSourceFailureReason({
    failureCode: 'unreleased',
    unreleased: true,
    releaseDate: '17/07/2026',
    title: 'La Odisea',
    year: '2026',
    upstreamError: 'Esta película aún no se ha estrenado (estreno previsto: 17/07/2026).',
  });
  assert.match(unreleasedMsg, /17\/07\/2026/);
  assert.match(unreleasedMsg, /no se ha estrenado/i);

  const unhealthyMsg = formatCineStudioSourceFailureReason({
    failureCode: 'all_servers_unhealthy',
    title: 'La Odisea',
    year: '2026',
    triedLanguages: ['ES', 'LAT', 'VOSE'],
    triedServersCount: 4,
  });
  assert.match(unhealthyMsg, /4 servidores/);
  assert.match(unhealthyMsg, /ES, LAT, VOSE/);
});
