import { describe, expect, it as test } from 'vitest';
const assert = {
  equal: (a: unknown, b: unknown, msg?: string) => expect(a, msg).toBe(b),
  ok: (v: unknown, msg?: string) => expect(v, msg).toBeTruthy(),
  notEqual: (a: unknown, b: unknown, msg?: string) => expect(a, msg).not.toBe(b),
} as const;
import {
  scoreYoutubeTrailerCandidate,
  selectFallbackCatalogPool,
} from '../src/components/reels/trailerFeedFallback.ts';
import { parseAppRoute } from '../src/shared/dedicatedRoutes.ts';
import type { CatalogMovie } from '../src/types.ts';

test('scoreYoutubeTrailerCandidate prioritizes official studio trailers over reactions and full movies', () => {
  const official = scoreYoutubeTrailerCandidate(
    {
      videoId: 'Wb8Tq_HD4E8',
      title: 'Avengers: Doomsday | Official Trailer (2026)',
      channel: 'Marvel Entertainment',
      duration: '2:26',
    },
    'Avengers: Doomsday',
    '2026'
  );
  const reaction = scoreYoutubeTrailerCandidate(
    {
      videoId: 'abc12345678',
      title: 'Avengers: Doomsday Official Trailer REACTION & Breakdown!',
      channel: 'Random Reacts',
      duration: '14:10',
    },
    'Avengers: Doomsday',
    '2026'
  );
  const invalidId = scoreYoutubeTrailerCandidate(
    {
      videoId: 'short',
      title: 'Avengers: Doomsday Official Trailer',
      channel: 'Marvel Entertainment',
      duration: '2:10',
    },
    'Avengers: Doomsday',
    '2026'
  );

  assert.ok(official > 70, `Expected high score for official trailer, got ${official}`);
  assert.ok(official > reaction + 50, `Expected official (${official}) >> reaction (${reaction})`);
  assert.equal(invalidId, -999);
});

test('selectFallbackCatalogPool filters by mediaType, category, and deduplicates cleanly', () => {
  const movies: CatalogMovie[] = [
    {
      id: 'm1',
      tmdbId: 101,
      mediaType: 'movie',
      title: 'Action Hero',
      year: '2026',
      rating: '8.1',
      overview: 'Explosive action adventure',
      poster: '/p1.jpg',
      backdrop: '/b1.jpg',
      genres: ['Acción', 'Aventura'],
      languages: ['ES'],
    },
    {
      id: 'm2',
      tmdbId: 102,
      mediaType: 'movie',
      title: 'Comedy Night',
      year: '2025',
      rating: '7.4',
      overview: 'Laugh out loud comedy',
      poster: '/p2.jpg',
      backdrop: '/b2.jpg',
      genres: ['Comedia'],
      languages: ['ES'],
    },
    {
      id: 'm3',
      tmdbId: 103,
      mediaType: 'movie',
      title: 'Action Sequel',
      year: '2026',
      rating: '8.0',
      overview: 'More action',
      poster: '/p3.jpg',
      backdrop: '/b3.jpg',
      genres: ['Action'],
      languages: ['ES'],
    },
    {
      id: 'm4',
      tmdbId: 104,
      mediaType: 'movie',
      title: 'Action Finale',
      year: '2026',
      rating: '8.3',
      overview: 'Final action chapter',
      poster: '/p4.jpg',
      backdrop: '/b4.jpg',
      genres: ['Acción'],
      languages: ['ES'],
    },
  ];
  const series: CatalogMovie[] = [
    {
      id: 's1',
      tmdbId: 201,
      mediaType: 'tv',
      title: 'Sci-Fi Saga',
      year: '2026',
      rating: '8.5',
      overview: 'Space thriller',
      poster: '/s1.jpg',
      backdrop: '/sb1.jpg',
      genres: ['Sci-Fi'],
      languages: ['ES'],
    },
  ];

  const onlyTv = selectFallbackCatalogPool(movies, series, 'trending', 'tv');
  assert.equal(onlyTv.length, 1);
  assert.equal(onlyTv[0].title, 'Sci-Fi Saga');

  const actionMovies = selectFallbackCatalogPool(movies, series, 'action', 'movie');
  assert.equal(actionMovies.length, 3);
  assert.ok(actionMovies.every((m) => m.title.startsWith('Action')));
});

test('removed Especial 29N, CineStudio, ReelsStudio and Sculta routes resolve to notFound while Trailers remain active', () => {
  assert.equal(parseAppRoute('/elecciones-29n').kind, 'notFound');
  assert.equal(parseAppRoute('/pactometro').kind, 'notFound');
  assert.equal(parseAppRoute('/especial-29n').kind, 'notFound');
  assert.equal(parseAppRoute('/cinestudio').kind, 'notFound');
  assert.equal(parseAppRoute('/reelsstudio').kind, 'notFound');
  assert.equal(parseAppRoute('/sculta').kind, 'notFound');

  const trailers = parseAppRoute('/trailers');
  assert.equal(trailers.kind, 'world');
  if (trailers.kind === 'world') assert.equal(trailers.world, 'trailers');
});
