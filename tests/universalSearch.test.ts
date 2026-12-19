import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  classifyCatalogAvailability,
  damerauLevenshteinDistance,
  mergeAndRankUniversalItems,
  parseUniversalSearchQuery,
  scoreUniversalCatalogItem,
  type UniversalSearchableItem,
} from '../src/shared/universalSearch.ts';
import {
  clearUniversalSearchCache,
  executeUniversalSearch,
  type SourceFetchOutcome,
  type UniversalSearchBatchEvent,
  type UniversalSearchDependencies,
} from '../server/services/universalSearchService.ts';
import { searchProviderCatalogsByQuery } from '../server/services/providers/xtreamMultiProviderService.ts';
import type { ProviderCatalogData } from '../src/types/providers.ts';

function emptyOutcome(status: SourceFetchOutcome['status'] = 'ok'): SourceFetchOutcome {
  return { movies: [], series: [], live: [], status };
}

function makeDeps(overrides: Partial<UniversalSearchDependencies> = {}): Partial<UniversalSearchDependencies> {
  return {
    searchLocalPg: async () => emptyOutcome(),
    searchLocalIndex: async () => emptyOutcome(),
    searchWarmProviders: async () => emptyOutcome(),
    searchVest: async () => emptyOutcome(),
    searchTmdb: async () => emptyOutcome(),
    searchAuthorizedVod: async () => emptyOutcome(),
    searchMovidy: async () => emptyOutcome(),
    searchGnula: async () => emptyOutcome(),
    searchLiveFallback: async () => emptyOutcome(),
    persistDiscovered: () => undefined,
    ...overrides,
  };
}

describe('Universal Search Core (P1): In Time (2011) + 30+ Titles Regression', () => {
  beforeEach(() => {
    clearUniversalSearchCache();
  });

  it('parses In Time (2011), typos, accents, year-in-title, TMDB ID, and IMDb ID accurately', () => {
    const withParens = parseUniversalSearchQuery('In Time (2011)');
    expect(withParens.cleanQuery).toBe('In Time');
    expect(withParens.explicitYear).toBe(2011);
    expect(withParens.meaningfulTokens).toEqual(['in', 'time']);
    expect(withParens.aliases).toContain('el precio del manana');

    const withBareYear = parseUniversalSearchQuery('In Time 2011');
    expect(withBareYear.cleanQuery).toBe('In Time');
    expect(withBareYear.explicitYear).toBe(2011);

    const esTitle = parseUniversalSearchQuery('El precio del mañana');
    expect(esTitle.normalizedQuery).toBe('el precio del manana');
    expect(esTitle.aliases).toContain('in time');

    const imdbQ = parseUniversalSearchQuery('tt1637688');
    expect(imdbQ.imdbId).toBe('tt1637688');

    const tmdbQ = parseUniversalSearchQuery('tmdb:49530');
    expect(tmdbQ.tmdbId).toBe(49530);

    // Titles that legitimately include a year keep fullNormalizedQuery intact
    const ww1984 = parseUniversalSearchQuery('Wonder Woman 1984');
    expect(ww1984.fullNormalizedQuery).toBe('wonder woman 1984');
    expect(ww1984.explicitYear).toBe(1984);

    // Transposition typo distance = 1 via Damerau-Levenshtein
    expect(damerauLevenshteinDistance('in tiem', 'in time')).toBe(1);
    expect(damerauLevenshteinDistance('oppenhiemer', 'oppenheimer')).toBe(1);
  });

  it('ranks In Time (2011) #1 across all query forms even against 12 unrelated PG "time" movies', () => {
    const distractors: UniversalSearchableItem[] = [
      { id: 'pg-1', tmdbId: 122906, mediaType: 'movie', title: 'About Time', year: '2013', popularity: 95 },
      { id: 'pg-2', tmdbId: 466272, mediaType: 'movie', title: 'Once Upon a Time in Hollywood', year: '2019', popularity: 120 },
      { id: 'pg-3', tmdbId: 370172, mediaType: 'movie', title: 'No Time to Die', year: '2021', popularity: 140 },
      { id: 'pg-4', tmdbId: 105, mediaType: 'movie', title: 'Timecop', year: '1994', popularity: 60 },
      { id: 'pg-5', tmdbId: 2135, mediaType: 'movie', title: 'The Time Machine', year: '2002', popularity: 55 },
      { id: 'pg-6', tmdbId: 1381, mediaType: 'movie', title: 'The Time Traveler\'s Wife', year: '2009', popularity: 64 },
      { id: 'pg-7', tmdbId: 50001, mediaType: 'movie', title: 'Time Bandits', year: '1981', popularity: 50 },
      { id: 'pg-8', tmdbId: 50002, mediaType: 'movie', title: 'A Wrinkle in Time', year: '2018', popularity: 72 },
      { id: 'pg-9', tmdbId: 50003, mediaType: 'movie', title: 'Out of Time', year: '2003', popularity: 48 },
      { id: 'pg-10', tmdbId: 50004, mediaType: 'movie', title: 'Killing Time', year: '1998', popularity: 35 },
      { id: 'pg-11', tmdbId: 50005, mediaType: 'movie', title: 'One More Time', year: '2023', popularity: 75 },
      { id: 'pg-12', tmdbId: 50006, mediaType: 'movie', title: 'Just in Time', year: '2024', popularity: 80 },
    ];

    const inTime: UniversalSearchableItem = {
      id: 'tmdb-movie-49530',
      tmdbId: 49530,
      imdbId: 'tt1637688',
      mediaType: 'movie',
      title: 'In Time',
      originalTitle: 'In Time',
      altTitle: 'El precio del mañana',
      alternativeTitles: ['El precio del mañana', 'In Time'],
      year: '2011',
      releaseDate: '2011-10-27',
      popularity: 62,
      movidyUrl: 'https://movidy.example/movies/in-time-2011',
      availabilityStatus: 'playable',
      playableSources: ['movidy'],
      catalogSources: ['tmdb', 'movidy'],
    };

    const queries = [
      'In Time',
      'In Time (2011)',
      'In Time 2011',
      'El precio del mañana',
      'El precio del manana',
      'In Tiem',
      'Intime',
      'tt1637688',
      'tmdb:49530',
    ];

    for (const q of queries) {
      const ranked = mergeAndRankUniversalItems([inTime], distractors, q, { limit: 15, expectedMediaType: 'movie' });
      expect(ranked.length, `query=${q}`).toBeGreaterThan(0);
      expect(ranked[0]?.tmdbId, `query=${q} ranked[0]=${ranked[0]?.title}`).toBe(49530);
    }
  });

  it('never lets PG short-circuit slow external catalogs, streams progressively, and never loses exact matches', async () => {
    const pgDistractors: UniversalSearchableItem[] = Array.from({ length: 12 }, (_, idx) => ({
      id: `pg-time-${idx + 1}`,
      tmdbId: 9000 + idx,
      mediaType: 'movie',
      title: `Time Chronicles ${idx + 1}`,
      year: String(2015 + (idx % 8)),
      popularity: 80 - idx,
    }));

    const batches: UniversalSearchBatchEvent[] = [];

    const deps = makeDeps({
      searchLocalPg: async () => ({
        movies: pgDistractors,
        series: [],
        live: [],
        status: 'ok',
      }),
      searchTmdb: async () => {
        await new Promise((r) => setTimeout(r, 85));
        return {
          movies: [
            {
              id: 'tmdb-49530',
              tmdbId: 49530,
              imdbId: 'tt1637688',
              mediaType: 'movie',
              title: 'In Time',
              originalTitle: 'In Time',
              altTitle: 'El precio del mañana',
              year: '2011',
              releaseDate: '2011-10-27',
              popularity: 65,
              catalogSources: ['tmdb'],
              availabilityStatus: 'resolvable',
            },
          ],
          series: [],
          live: [],
          status: 'ok',
        };
      },
      searchMovidy: async () => {
        await new Promise((r) => setTimeout(r, 140));
        return {
          movies: [
            {
              id: 'movidy-in-time',
              mediaType: 'movie',
              title: 'El precio del mañana',
              originalTitle: 'In Time',
              year: '2011',
              movidyUrl: 'https://movidy.example/in-time',
              languages: ['Castellano', 'Latino'],
              availabilityStatus: 'playable',
              playableSources: ['movidy'],
            },
          ],
          series: [],
          live: [],
          status: 'ok',
        };
      },
    });

    // 1) Fast phase returns local hits immediately and marks incomplete/non-cacheable
    const fast = await executeUniversalSearch({
      query: 'In Time (2011)',
      type: 'movie',
      phase: 'fast',
      deps,
    });
    expect(fast.phase).toBe('fast');
    expect(fast.complete).toBe(false);
    expect(fast.cacheable).toBe(false);
    expect(fast.pendingSources).toContain('tmdb');

    // 2) Full phase streams local_fast first, then progressively merges TMDB & Movidy without losing In Time
    const full = await executeUniversalSearch({
      query: 'In Time (2011)',
      type: 'movie',
      phase: 'full',
      onBatch: (b) => batches.push(b),
      deps,
    });

    expect(full.complete).toBe(true);
    expect(full.cacheable).toBe(true);
    expect(full.degradedSources).toEqual([]);
    expect(batches.some((b) => b.source === 'local_fast')).toBe(true);
    expect(batches.some((b) => b.source === 'tmdb')).toBe(true);
    expect(batches.some((b) => b.source === 'movidy')).toBe(true);

    // Exact match ranks #1 AND merged TMDB + Movidy without losing playback URL or IDs
    expect(full.movies[0]?.tmdbId).toBe(49530);
    expect(full.movies[0]?.imdbId).toBe('tt1637688');
    expect(full.movies[0]?.movidyUrl).toBe('https://movidy.example/in-time');
    expect(full.movies[0]?.availabilityStatus).toBe('playable');
    expect(full.movies[0]?.playableSources).toContain('movidy');
    expect(full.movies[0]?.catalogSources).toContain('tmdb');

    // No duplicate entries for In Time / El precio del mañana
    const inTimeCopies = full.movies.filter(
      (m) => m.tmdbId === 49530 || /in time|precio del ma/i.test(m.title)
    );
    expect(inTimeCopies).toHaveLength(1);
  });

  it('never caches partial or degraded searches when an external provider fails or times out', async () => {
    let tmdbAttempts = 0;

    const degradedDeps = makeDeps({
      searchLocalPg: async () => ({
        movies: [
          { id: 'pg-only-1', tmdbId: 9991, mediaType: 'movie', title: 'About Time', year: '2013' },
        ],
        series: [],
        live: [],
        status: 'ok',
      }),
      searchTmdb: async () => {
        tmdbAttempts += 1;
        if (tmdbAttempts === 1) {
          return emptyOutcome('timeout');
        }
        return {
          movies: [
            {
              id: 'tmdb-49530',
              tmdbId: 49530,
              mediaType: 'movie',
              title: 'In Time',
              year: '2011',
              releaseDate: '2011-10-27',
            },
          ],
          series: [],
          live: [],
          status: 'ok',
        };
      },
    });

    const first = await executeUniversalSearch({
      query: 'In Time',
      type: 'movie',
      phase: 'full',
      deps: degradedDeps,
    });
    expect(first.complete).toBe(false);
    expect(first.cacheable).toBe(false);
    expect(first.degradedSources).toContain('tmdb');
    expect(first.movies.some((m) => m.tmdbId === 49530)).toBe(false);

    // Second search MUST NOT receive the stale incomplete result from cache
    const second = await executeUniversalSearch({
      query: 'In Time',
      type: 'movie',
      phase: 'full',
      deps: degradedDeps,
    });
    expect(tmdbAttempts).toBe(2);
    expect(second.complete).toBe(true);
    expect(second.cacheable).toBe(true);
    expect(second.movies[0]?.tmdbId).toBe(49530);

    // Third search (now complete) MAY be served from cache without calling TMDB again
    const third = await executeUniversalSearch({
      query: 'In Time',
      type: 'movie',
      phase: 'full',
      deps: degradedDeps,
    });
    expect(third.cached).toBe(true);
    expect(tmdbAttempts).toBe(2);
    expect(third.movies[0]?.tmdbId).toBe(49530);
  });

  it('distinguishes real playability vs resolvable TMDB vs catalog_only and ignores synthetic bingetrix placeholder', () => {
    const playableDirect = classifyCatalogAvailability({
      tmdbId: 49530,
      movidyUrl: 'https://movidy.example/watch/in-time',
      releaseDate: '2011-10-27',
    });
    expect(playableDirect.availabilityStatus).toBe('resolvable');
    expect(playableDirect.playableSources).toEqual([]);
    expect(playableDirect.catalogSources).toContain('movidy');

    const tmdbWithSyntheticPlaceholder = classifyCatalogAvailability({
      tmdbId: 49530,
      bingetrixUrl: 'https://bingetrix.sc/watch/49530',
      releaseDate: '2011-10-27',
    });
    expect(tmdbWithSyntheticPlaceholder.availabilityStatus).toBe('resolvable');
    expect(tmdbWithSyntheticPlaceholder.playableSources).toEqual([]);
    expect(tmdbWithSyntheticPlaceholder.catalogSources).toContain('tmdb');

    const unreleasedFuture = classifyCatalogAvailability({
      tmdbId: 999999,
      releaseDate: '2099-12-20',
    });
    expect(unreleasedFuture.availabilityStatus).toBe('catalog_only');
    expect(unreleasedFuture.playableSources).toEqual([]);

    const metadataOnly = classifyCatalogAvailability({
      id: 'local-meta',
    });
    expect(metadataOnly.availabilityStatus).toBe('catalog_only');
  });

  it('deduplicates losslessly without merging distinct remakes (different years) or movie vs series', () => {
    const dune1984: UniversalSearchableItem = {
      id: 'tmdb-841',
      tmdbId: 841,
      mediaType: 'movie',
      title: 'Dune',
      year: '1984',
      popularity: 40,
    };
    const dune2021Tmdb: UniversalSearchableItem = {
      id: 'tmdb-438631',
      tmdbId: 438631,
      imdbId: 'tt1160419',
      mediaType: 'movie',
      title: 'Dune',
      year: '2021',
      poster: 'https://image.tmdb.org/t/p/w500/dune2021.jpg',
      popularity: 110,
      catalogSources: ['tmdb'],
    };
    const dune2021Gnula: UniversalSearchableItem = {
      id: 'gnula-dune-2021',
      mediaType: 'movie',
      title: 'Dune',
      year: '2021',
      gnulaUrl: 'https://gnula.example/dune-2021',
      is4k: true,
      languages: ['Castellano', 'VOSE'],
      availabilityStatus: 'playable',
      playableSources: ['gnula'],
    };
    const duneSeries: UniversalSearchableItem = {
      id: 'tmdb-tv-90228',
      tmdbId: 90228,
      mediaType: 'tv',
      title: 'Dune',
      year: '2000',
      popularity: 30,
    };

    const merged = mergeAndRankUniversalItems(
      [dune1984, dune2021Tmdb, duneSeries],
      [dune2021Gnula],
      'Dune (2021)',
      { limit: 10 }
    );

    // 2021 movie merged TMDB + Gnula into 1 playable 4K record and ranked #1
    expect(merged[0]?.tmdbId).toBe(438631);
    expect(merged[0]?.gnulaUrl).toBe('https://gnula.example/dune-2021');
    expect(merged[0]?.is4k).toBe(true);
    expect(merged[0]?.availabilityStatus).toBe('playable');
    expect(merged[0]?.languages).toContain('Castellano');

    // 1984 remake and 2000 TV series remained separate items
    expect(merged.some((x) => x.tmdbId === 841 && x.year === '1984')).toBe(true);
    expect(merged.some((x) => x.tmdbId === 90228 && x.mediaType === 'tv')).toBe(true);
    expect(merged).toHaveLength(3);

    // Pipe-prefixed regional provider copies merge losslessly into ONE clean title card
    const regionalCopies: UniversalSearchableItem[] = [
      { id: 'p1', mediaType: 'movie', title: 'In Time', year: 'HD', languages: ['Castellano'], directPlaybackUrl: 'https://a.invalid/1.mp4', playableSources: ['provider:belix'], availabilityStatus: 'playable' },
      { id: 'p2', mediaType: 'movie', title: '|VO| In Time', year: 'HD', languages: ['VOSE'], directPlaybackUrl: 'https://b.invalid/2.mp4', playableSources: ['provider:vod-4k'], availabilityStatus: 'playable' },
      { id: 'p3', mediaType: 'movie', title: '|IT| In Time', year: 'HD', languages: ['Italiano'], directPlaybackUrl: 'https://c.invalid/3.mp4', playableSources: ['provider:shark'], availabilityStatus: 'playable' },
    ];
    const dedupedRegional = mergeAndRankUniversalItems(regionalCopies, [], 'In Time (2011)', { limit: 10 });
    expect(dedupedRegional).toHaveLength(1);
    expect(dedupedRegional[0]?.title).toBe('In Time');
    expect(dedupedRegional[0]?.languages).toEqual(expect.arrayContaining(['Castellano', 'VOSE', 'Italiano']));
    expect(dedupedRegional[0]?.playableSources).toEqual(expect.arrayContaining(['provider:belix', 'provider:vod-4k', 'provider:shark']));
  });

  it('accurately finds and ranks 34 representative movies & series across translations, classics, recent hits, years, IDs, typos, accents, and acronyms', () => {
    const catalog: UniversalSearchableItem[] = [
      { id: 'm1', tmdbId: 49530, imdbId: 'tt1637688', mediaType: 'movie', title: 'In Time', originalTitle: 'In Time', altTitle: 'El precio del mañana', year: '2011', popularity: 62 },
      { id: 'm2', tmdbId: 238, imdbId: 'tt0068646', mediaType: 'movie', title: 'El padrino', originalTitle: 'The Godfather', year: '1972', popularity: 98 },
      { id: 'm3', tmdbId: 278, imdbId: 'tt0111161', mediaType: 'movie', title: 'Cadena perpetua', originalTitle: 'The Shawshank Redemption', year: '1994', popularity: 96 },
      { id: 'm4', tmdbId: 562, imdbId: 'tt0095016', mediaType: 'movie', title: 'La jungla de cristal', originalTitle: 'Die Hard', year: '1988', popularity: 80 },
      { id: 'm5', tmdbId: 105, imdbId: 'tt0088763', mediaType: 'movie', title: 'Regreso al futuro', originalTitle: 'Back to the Future', year: '1985', popularity: 92 },
      { id: 'm6', tmdbId: 155, imdbId: 'tt0468569', mediaType: 'movie', title: 'El caballero oscuro', originalTitle: 'The Dark Knight', year: '2008', popularity: 110 },
      { id: 'm7', tmdbId: 27205, imdbId: 'tt1375666', mediaType: 'movie', title: 'Origen', originalTitle: 'Inception', year: '2010', popularity: 105 },
      { id: 'm8', tmdbId: 157336, imdbId: 'tt0816692', mediaType: 'movie', title: 'Interstellar', originalTitle: 'Interstellar', altTitle: 'Interstelar', year: '2014', popularity: 115 },
      { id: 'm9', tmdbId: 680, imdbId: 'tt0110912', mediaType: 'movie', title: 'Pulp Fiction', originalTitle: 'Pulp Fiction', year: '1994', popularity: 91 },
      { id: 'm10', tmdbId: 129, imdbId: 'tt0245429', mediaType: 'movie', title: 'El viaje de Chihiro', originalTitle: 'Spirited Away', year: '2001', popularity: 88 },
      { id: 'm11', tmdbId: 496243, imdbId: 'tt6751668', mediaType: 'movie', title: 'Parásitos', originalTitle: 'Parasite', year: '2019', popularity: 89 },
      { id: 'm12', tmdbId: 120, imdbId: 'tt0120737', mediaType: 'movie', title: 'El Señor de los Anillos: La Comunidad del Anillo', originalTitle: 'The Lord of the Rings: The Fellowship of the Ring', year: '2001', popularity: 108 },
      { id: 'm13', tmdbId: 603, imdbId: 'tt0133093', mediaType: 'movie', title: 'Matrix', originalTitle: 'The Matrix', year: '1999', popularity: 94 },
      { id: 'm14', tmdbId: 98, imdbId: 'tt0172495', mediaType: 'movie', title: 'Gladiator', originalTitle: 'Gladiator', altTitle: 'Gladiador', year: '2000', popularity: 90 },
      { id: 'm15', tmdbId: 693134, imdbId: 'tt15239678', mediaType: 'movie', title: 'Dune: Parte Dos', originalTitle: 'Dune: Part Two', year: '2024', popularity: 130 },
      { id: 'm16', tmdbId: 872585, imdbId: 'tt15398776', mediaType: 'movie', title: 'Oppenheimer', originalTitle: 'Oppenheimer', year: '2023', popularity: 125 },
      { id: 'm17', tmdbId: 533535, imdbId: 'tt6263850', mediaType: 'movie', title: 'Deadpool y Lobezno', originalTitle: 'Deadpool & Wolverine', year: '2024', popularity: 135 },
      { id: 'm18', tmdbId: 1022789, imdbId: 'tt22022452', mediaType: 'movie', title: 'Del revés 2', originalTitle: 'Inside Out 2', year: '2024', popularity: 128 },
      { id: 'm19', tmdbId: 389, imdbId: 'tt0050083', mediaType: 'movie', title: '12 hombres sin piedad', originalTitle: '12 Angry Men', year: '1957', popularity: 70 },
      { id: 'm20', tmdbId: 289, imdbId: 'tt0034583', mediaType: 'movie', title: 'Casablanca', originalTitle: 'Casablanca', year: '1942', popularity: 68 },
      { id: 'm21', tmdbId: 348, imdbId: 'tt0078748', mediaType: 'movie', title: 'Alien, el octavo pasajero', originalTitle: 'Alien', year: '1979', popularity: 85 },
      { id: 'm22', tmdbId: 464052, imdbId: 'tt7126948', mediaType: 'movie', title: 'Wonder Woman 1984', originalTitle: 'Wonder Woman 1984', year: '2020', popularity: 74 },
      { id: 'm23', tmdbId: 335984, imdbId: 'tt1856101', mediaType: 'movie', title: 'Blade Runner 2049', originalTitle: 'Blade Runner 2049', year: '2017', popularity: 93 },
      { id: 's1', tmdbId: 71446, imdbId: 'tt6468322', mediaType: 'tv', title: 'La casa de papel', originalTitle: 'La casa de papel', altTitle: 'Money Heist', year: '2017', popularity: 112 },
      { id: 's2', tmdbId: 1399, imdbId: 'tt0944947', mediaType: 'tv', title: 'Juego de tronos', originalTitle: 'Game of Thrones', year: '2011', popularity: 122 },
      { id: 's3', tmdbId: 1396, imdbId: 'tt0903747', mediaType: 'tv', title: 'Breaking Bad', originalTitle: 'Breaking Bad', year: '2008', popularity: 120 },
      { id: 's4', tmdbId: 60059, imdbId: 'tt3032476', mediaType: 'tv', title: 'Better Call Saul', originalTitle: 'Better Call Saul', year: '2015', popularity: 99 },
      { id: 's5', tmdbId: 1398, imdbId: 'tt0141842', mediaType: 'tv', title: 'Los Soprano', originalTitle: 'The Sopranos', year: '1999', popularity: 95 },
      { id: 's6', tmdbId: 100088, imdbId: 'tt3581920', mediaType: 'tv', title: 'The Last of Us', originalTitle: 'The Last of Us', year: '2023', popularity: 126 },
      { id: 's7', tmdbId: 66732, imdbId: 'tt4574334', mediaType: 'tv', title: 'Stranger Things', originalTitle: 'Stranger Things', year: '2016', popularity: 124 },
      { id: 's8', tmdbId: 95396, imdbId: 'tt11280740', mediaType: 'tv', title: 'Separación', originalTitle: 'Severance', year: '2022', popularity: 104 },
      { id: 's9', tmdbId: 126308, imdbId: 'tt2788316', mediaType: 'tv', title: 'Shōgun', originalTitle: 'Shōgun', year: '2024', popularity: 111 },
      { id: 's10', tmdbId: 4050, imdbId: 'tt0381733', mediaType: 'tv', title: 'Aquí no hay quien viva', originalTitle: 'Aquí no hay quien viva', year: '2003', popularity: 82 },
      { id: 's11', tmdbId: 5835, imdbId: 'tt0990935', mediaType: 'tv', title: 'La que se avecina', originalTitle: 'La que se avecina', year: '2007', popularity: 86 },
      { id: 's12', tmdbId: 10847, imdbId: 'tt0206506', mediaType: 'tv', title: 'Plats Bruts', originalTitle: 'Plats Bruts', year: '1999', popularity: 54 },
    ];

    const cases: Array<{ query: string; expectedTmdbId: number; mediaType?: 'movie' | 'tv' }> = [
      { query: 'In Time (2011)', expectedTmdbId: 49530, mediaType: 'movie' },
      { query: 'The Godfather', expectedTmdbId: 238, mediaType: 'movie' },
      { query: 'Cadena perpetua', expectedTmdbId: 278, mediaType: 'movie' },
      { query: 'Die Hard 1988', expectedTmdbId: 562, mediaType: 'movie' },
      { query: 'Back to the Future', expectedTmdbId: 105, mediaType: 'movie' },
      { query: 'The Dark Knight (2008)', expectedTmdbId: 155, mediaType: 'movie' },
      { query: 'Inception', expectedTmdbId: 27205, mediaType: 'movie' },
      { query: 'Interstelar', expectedTmdbId: 157336, mediaType: 'movie' },
      { query: 'Pulp Fiction', expectedTmdbId: 680, mediaType: 'movie' },
      { query: 'Spirited Away', expectedTmdbId: 129, mediaType: 'movie' },
      { query: 'Parasitos', expectedTmdbId: 496243, mediaType: 'movie' },
      { query: 'Senor de los Anilos', expectedTmdbId: 120, mediaType: 'movie' },
      { query: 'lotr', expectedTmdbId: 120, mediaType: 'movie' },
      { query: 'The Matrix 1999', expectedTmdbId: 603, mediaType: 'movie' },
      { query: 'Gladiador', expectedTmdbId: 98, mediaType: 'movie' },
      { query: 'Dune Parte Dos', expectedTmdbId: 693134, mediaType: 'movie' },
      { query: 'Oppenhiemer', expectedTmdbId: 872585, mediaType: 'movie' },
      { query: 'Deadpool & Wolverine', expectedTmdbId: 533535, mediaType: 'movie' },
      { query: 'Inside Out 2', expectedTmdbId: 1022789, mediaType: 'movie' },
      { query: '12 Angry Men (1957)', expectedTmdbId: 389, mediaType: 'movie' },
      { query: 'Casablanca 1942', expectedTmdbId: 289, mediaType: 'movie' },
      { query: 'Alien (1979)', expectedTmdbId: 348, mediaType: 'movie' },
      { query: 'Wonder Woman 1984', expectedTmdbId: 464052, mediaType: 'movie' },
      { query: 'Blade Runner 2049', expectedTmdbId: 335984, mediaType: 'movie' },
      { query: 'Money Heist', expectedTmdbId: 71446, mediaType: 'tv' },
      { query: 'got', expectedTmdbId: 1399, mediaType: 'tv' },
      { query: 'Breakng Bad', expectedTmdbId: 1396, mediaType: 'tv' },
      { query: 'bcs', expectedTmdbId: 60059, mediaType: 'tv' },
      { query: 'The Sopranos', expectedTmdbId: 1398, mediaType: 'tv' },
      { query: 'tlou', expectedTmdbId: 100088, mediaType: 'tv' },
      { query: 'Stranger Things', expectedTmdbId: 66732, mediaType: 'tv' },
      { query: 'Severance', expectedTmdbId: 95396, mediaType: 'tv' },
      { query: 'Shogun', expectedTmdbId: 126308, mediaType: 'tv' },
      { query: 'anhqv', expectedTmdbId: 4050, mediaType: 'tv' },
      { query: 'lqsa', expectedTmdbId: 5835, mediaType: 'tv' },
      { query: 'Plats Bruts', expectedTmdbId: 10847, mediaType: 'tv' },
      { query: 'tt0903747', expectedTmdbId: 1396, mediaType: 'tv' },
      { query: 'tmdb:27205', expectedTmdbId: 27205, mediaType: 'movie' },
    ];

    expect(cases.length).toBeGreaterThanOrEqual(35);

    for (const testCase of cases) {
      const results = mergeAndRankUniversalItems(catalog, [], testCase.query, {
        limit: 10,
        expectedMediaType: testCase.mediaType,
      });
      expect(results.length, `query=${testCase.query}`).toBeGreaterThan(0);
      expect(
        results[0]?.tmdbId,
        `query=${testCase.query} got=${results[0]?.title} (${results[0]?.tmdbId})`
      ).toBe(testCase.expectedTmdbId);
      const topScore = scoreUniversalCatalogItem(results[0], parseUniversalSearchQuery(testCase.query));
      expect(topScore, `score for ${testCase.query}`).toBeGreaterThan(0);
    }
  });

  it('coalesces concurrent identical full searches so upstream providers are not saturated', async () => {
    const tmdbSpy = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 60));
      return {
        movies: [{ id: 'tmdb-49530', tmdbId: 49530, mediaType: 'movie' as const, title: 'In Time', year: '2011' }],
        series: [],
        live: [],
        status: 'ok' as const,
      };
    });

    const deps = makeDeps({ searchTmdb: tmdbSpy });

    const [r1, r2, r3] = await Promise.all([
      executeUniversalSearch({ query: 'In Time (2011)', type: 'movie', phase: 'full', deps }),
      executeUniversalSearch({ query: 'In Time (2011)', type: 'movie', phase: 'full', deps }),
      executeUniversalSearch({ query: 'In Time (2011)', type: 'movie', phase: 'full', deps }),
    ]);

    expect(tmdbSpy).toHaveBeenCalledTimes(1);
    expect(r1.movies[0]?.tmdbId).toBe(49530);
    expect(r2.movies[0]?.tmdbId).toBe(49530);
    expect(r3.movies[0]?.tmdbId).toBe(49530);
  });

  it('finds exact In Time (2011) in warm provider catalogs despite 250 partial distractors and thousands of live channels, plus typo fallback', () => {
    const liveStreams = Array.from({ length: 4000 }, (_, idx) => ({
      id: `live-${idx}`,
      streamId: idx + 1,
      providerId: 'test-prov',
      providerName: 'Test Prov',
      name: `ES | Sports Channel ${idx}`,
      categoryId: '1',
      categoryName: 'Sports',
      logo: '',
      playbackUrl: `https://example.invalid/live/${idx}.m3u8`,
    }));

    const vodDistractors = Array.from({ length: 250 }, (_, idx) => ({
      id: `vod-dist-${idx}`,
      streamId: idx + 1,
      providerId: 'test-prov',
      providerName: 'Test Prov',
      name: `ES | A Twist In Time Episode ${idx} (2020)`,
      categoryId: '2',
      categoryName: 'Cine',
      poster: '',
      ext: 'mp4',
      playbackUrl: `https://example.invalid/movie/dist-${idx}.mp4`,
    }));

    const exactMovie = {
      id: 'vod-exact-intime',
      streamId: 99999,
      providerId: 'test-prov',
      providerName: 'Test Prov',
      name: '[ES] In Time (2011)',
      categoryId: '2',
      categoryName: 'Cine Ciencia Ficcion',
      poster: '',
      ext: 'mp4',
      year: '2011',
      playbackUrl: 'https://example.invalid/movie/99999.mp4',
    };

    const catalog: ProviderCatalogData = {
      providerId: 'test-prov',
      providerName: 'Test Prov',
      status: 'ready',
      syncedAt: Date.now(),
      counts: { live: liveStreams.length, movies: vodDistractors.length + 1, series: 0 },
      liveCategories: [],
      vodCategories: [],
      seriesCategories: [],
      liveStreams,
      vodStreams: [...vodDistractors, exactMovie],
      seriesList: [],
    };

    const allResult = searchProviderCatalogsByQuery([catalog], 'In Time (2011)', 'all', 20);
    expect(allResult.movies.length).toBeGreaterThan(0);
    expect(allResult.movies[0]?.streamId).toBe(99999);
    expect(allResult.truncated).toBe(false);

    const typoResult = searchProviderCatalogsByQuery([catalog], 'In Timw', 'all', 20);
    expect(typoResult.movies.some((m) => m.streamId === 99999)).toBe(true);
  });

  it('reuses full cache for streaming onBatch callers and skips live_fallback when strong playable VOD hits exist', async () => {
    const movidySpy = vi.fn(async () => ({
      movies: [],
      series: [
        {
          id: 'movidy-nocturno',
          mediaType: 'tv' as const,
          title: 'Nocturno',
          year: '2024',
          movidyUrl: 'https://movidy.example/ver/nocturno',
          availabilityStatus: 'playable' as const,
          playableSources: ['movidy'],
        },
        {
          id: 'movidy-nocturno-2',
          mediaType: 'tv' as const,
          title: 'Nocturno: Crónicas',
          year: '2023',
          movidyUrl: 'https://movidy.example/ver/nocturno-2',
          availabilityStatus: 'playable' as const,
          playableSources: ['movidy'],
        },
      ],
      live: [],
      status: 'ok' as const,
    }));
    const liveFallbackSpy = vi.fn(async () => emptyOutcome('ok'));

    const deps = makeDeps({
      searchMovidy: movidySpy,
      searchLiveFallback: liveFallbackSpy,
    });

    const firstBatches: UniversalSearchBatchEvent[] = [];
    const first = await executeUniversalSearch({
      query: 'Nocturno',
      type: 'tv',
      phase: 'full',
      onBatch: (b) => firstBatches.push(b),
      deps,
    });
    expect(first.complete).toBe(true);
    expect(liveFallbackSpy).not.toHaveBeenCalled();

    const cachedBatches: UniversalSearchBatchEvent[] = [];
    const second = await executeUniversalSearch({
      query: 'Nocturno',
      type: 'tv',
      phase: 'full',
      onBatch: (b) => cachedBatches.push(b),
      deps,
    });
    expect(second.cached).toBe(true);
    expect(movidySpy).toHaveBeenCalledTimes(1);
    expect(cachedBatches.some((b) => b.source === 'merged_final')).toBe(true);
  });
});
