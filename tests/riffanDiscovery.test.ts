import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  audioMatchesVariant,
  inferGenresFromText,
  looksLikeDiscoveryQuery,
  parseDiscoveryQuery,
} from '../shared/riffanDiscovery.ts';
import { loadFallbackDiscoveryCatalog, searchDiscoveryCatalog } from '../server/services/riffanDiscoveryCatalog.ts';
import {
  allowDiscoveryProviderRequest,
  discoveryAiMaxAttempts,
  enrichDiscoveryIntentWithAi,
  listDiscoveryAiAttempts,
  resetDiscoveryRateLimitForTests,
  setDiscoveryFetchForTests,
} from '../server/services/riffanDiscoveryAi.ts';
import {
  clearDiscoveryMemoryCache,
  discoveryCacheGet,
  discoveryCacheSet,
  setDiscoveryCacheBackendForTests,
} from '../server/services/riffanDiscoveryCache.ts';
import {
  executeDiscoveryRecommendations,
  executeDiscoverySearch,
  setDiscoveryDependenciesForTests,
} from '../server/services/riffanDiscoveryService.ts';
import type { DiscoveryCatalogItem } from '../server/services/riffanDiscoveryCatalog.ts';

const catalog: DiscoveryCatalogItem[] = [
  {
    id: 'm-horror-90-es',
    tmdbId: 11,
    mediaType: 'movie',
    title: 'Sombras del 98',
    originalTitle: null,
    year: 1998,
    overview: 'Terror corto en un pueblo.',
    poster: '',
    backdrop: '',
    rating: 7.2,
    popularity: 40,
    runtimeMin: 92,
    genres: ['Horror'],
    languages: ['Castellano'],
    audioTracks: ['es-ES'],
  },
  {
    id: 'm-horror-90-lat',
    tmdbId: 12,
    mediaType: 'movie',
    title: 'La Casa Latina',
    originalTitle: null,
    year: 1996,
    overview: 'Terror latino.',
    poster: '',
    backdrop: '',
    rating: 6.8,
    popularity: 38,
    runtimeMin: 95,
    genres: ['Horror'],
    languages: ['Latino'],
    audioTracks: ['es-419'],
  },
  {
    id: 'm-action-long',
    tmdbId: 13,
    mediaType: 'movie',
    title: 'Golpe Largo',
    originalTitle: null,
    year: 2018,
    overview: 'Acción de más de dos horas.',
    poster: '',
    backdrop: '',
    rating: 7.0,
    popularity: 50,
    runtimeMin: 142,
    genres: ['Action'],
    languages: ['Latino'],
    audioTracks: ['latino'],
  },
  {
    id: 'm-action-short-lat',
    tmdbId: 14,
    mediaType: 'movie',
    title: 'Carrera Corta',
    originalTitle: null,
    year: 2011,
    overview: 'Acción compacta.',
    poster: '',
    backdrop: '',
    rating: 6.5,
    popularity: 33,
    runtimeMin: 96,
    genres: ['Action'],
    languages: ['Latino'],
    audioTracks: ['es-MX'],
  },
  {
    id: 'm-thriller',
    tmdbId: 15,
    mediaType: 'movie',
    title: 'Mente Final',
    originalTitle: null,
    year: 2004,
    overview: 'Thriller psicológico con giro final inesperado.',
    poster: '',
    backdrop: '',
    rating: 8.1,
    popularity: 44,
    runtimeMin: 110,
    genres: ['Thriller'],
    languages: ['Castellano'],
    audioTracks: ['castellano'],
  },
  {
    id: 'm-watched',
    tmdbId: 16,
    mediaType: 'movie',
    title: 'Ya Vista',
    originalTitle: null,
    year: 1994,
    overview: 'Terror de los 90.',
    poster: '',
    backdrop: '',
    rating: 7.7,
    popularity: 60,
    runtimeMin: 88,
    genres: ['Horror'],
    languages: ['Castellano'],
    audioTracks: ['castellano'],
  },
];

describe('Riffan Discovery parser', () => {
  it('parses short 90s horror in Spanish', () => {
    const intent = parseDiscoveryQuery('terror cortas de los 90 en español');
    expect(intent.genres).toContain('Horror');
    expect(intent.decade).toBe(1990);
    expect(intent.yearFrom).toBe(1990);
    expect(intent.yearTo).toBe(1999);
    expect(intent.maxRuntimeMin).toBe(100);
    expect(intent.audio).toBe('spanish');
    expect(intent.structured).toBe(true);
    expect(looksLikeDiscoveryQuery(intent.raw)).toBe(true);
  });

  it('distinguishes Castellano vs Latino and psychological twist thrillers', () => {
    const castellano = parseDiscoveryQuery('thrillers psicológicos con giro final en castellano');
    expect(castellano.genres).toContain('Thriller');
    expect(castellano.moods).toEqual(expect.arrayContaining(['psychological', 'twist']));
    expect(castellano.audio).toBe('castellano');

    const latino = parseDiscoveryQuery('acción menos de 100 minutos en latino');
    expect(latino.genres).toContain('Action');
    expect(latino.maxRuntimeMin).toBe(100);
    expect(latino.audio).toBe('latino');
  });

  it('matches audio variants without mixing exclusive tracks', () => {
    expect(audioMatchesVariant('castellano', ['Castellano'], ['es-ES']).exact).toBe(true);
    expect(audioMatchesVariant('castellano', ['Latino'], ['es-419']).match).toBe(false);
    expect(audioMatchesVariant('latino', ['Latino'], ['es-MX']).exact).toBe(true);
    expect(audioMatchesVariant('latino', ['Castellano'], ['es-ES']).match).toBe(false);
  });

  it('infers genres from Spanish and English catalog text', () => {
    expect(inferGenresFromText('Una noche de terror en el pueblo')).toContain('Horror');
    expect(inferGenresFromText('Fast action chase across the city')).toContain('Action');
  });
});

describe('Riffan Discovery search path', () => {
  beforeEach(() => {
    clearDiscoveryMemoryCache();
    setDiscoveryCacheBackendForTests(null, true);
    setDiscoveryDependenciesForTests({}, catalog);
    process.env.RIFFAN_DISCOVERY_AI_ENABLED = 'false';
  });

  afterEach(() => {
    setDiscoveryDependenciesForTests(null);
    setDiscoveryCacheBackendForTests(null, false);
    setDiscoveryFetchForTests(null);
    resetDiscoveryRateLimitForTests();
    clearDiscoveryMemoryCache();
  });

  it('resolves structured Spanish queries on the PostgreSQL-first fast path', async () => {
    const result = await executeDiscoverySearch({
      query: 'terror cortas de los 90 en español',
      excludeWatched: false,
    });
    expect(result.path).toBe('postgres');
    expect(result.aiEnabled).toBe(false);
    expect(result.movies.map((movie) => movie.id)).toEqual(
      expect.arrayContaining(['m-horror-90-es', 'm-horror-90-lat', 'm-watched']),
    );
    expect(result.movies.every((movie) => Number(movie.year) >= 1990 && Number(movie.year) <= 1999)).toBe(true);
  });

  it('keeps Castellano and Latino apart and excludes watched titles by default', async () => {
    const latino = await executeDiscoverySearch({
      query: 'acción menos de 100 minutos en latino',
      excludeWatched: false,
    });
    expect(latino.movies.map((movie) => movie.id)).toEqual(['m-action-short-lat']);

    const hidden = await executeDiscoverySearch({
      query: 'terror cortas de los 90 en castellano',
      history: [{ itemId: 'm-watched', tmdbId: 16, title: 'Ya Vista', mediaType: 'movie', progressPct: 100 }],
    });
    expect(hidden.movies.map((movie) => movie.id)).not.toContain('m-watched');
    expect(hidden.movies.map((movie) => movie.id)).toContain('m-horror-90-es');
    expect(hidden.movies.map((movie) => movie.id)).not.toContain('m-horror-90-lat');
  });

  it('falls back to the on-disk catalog when PostgreSQL is unavailable', async () => {
    const fallback = await loadFallbackDiscoveryCatalog();
    expect(fallback.length).toBeGreaterThan(10);
    const nineties = await searchDiscoveryCatalog(parseDiscoveryQuery('peliculas de los 90'), 12);
    expect(nineties.length).toBeGreaterThan(0);
    expect(nineties.every((item) => item.year == null || (item.year >= 1990 && item.year <= 1999))).toBe(true);
  });

  it('boosts recommendations from watch-history genres', async () => {
    const recs = await executeDiscoveryRecommendations({
      history: [{ itemId: 'm-thriller', tmdbId: 15, title: 'Mente Final', mediaType: 'movie', progressPct: 100 }],
      seedCatalog: catalog,
      excludeWatched: true,
    });
    expect(recs.preferredGenres).toContain('Thriller');
    expect(recs.items.map((item) => item.id)).not.toContain('m-thriller');
  });
});

describe('Riffan Discovery cache, rate limit and free cascade', () => {
  beforeEach(() => {
    clearDiscoveryMemoryCache();
    resetDiscoveryRateLimitForTests();
    process.env.RIFFAN_DISCOVERY_AI_ENABLED = 'true';
    process.env.RIFFAN_DISCOVERY_AI_RPM = '4';
    process.env.NVIDIA_NIM_API_KEY = 'test-nvidia';
    process.env.SAMBANOVA_API_KEY = 'test-samba';
    delete process.env.GROQ_API_KEY;
    delete process.env.CLOUDFLARE_API_TOKEN;
  });

  afterEach(() => {
    setDiscoveryCacheBackendForTests(null, false);
    setDiscoveryFetchForTests(null);
    resetDiscoveryRateLimitForTests();
    process.env.RIFFAN_DISCOVERY_AI_ENABLED = 'false';
    delete process.env.NVIDIA_NIM_API_KEY;
    delete process.env.SAMBANOVA_API_KEY;
  });

  it('falls back to in-memory LRU when Redis is down', async () => {
    setDiscoveryCacheBackendForTests(
      {
        getJson: async () => {
          throw new Error('redis down');
        },
        setJson: async () => {
          throw new Error('redis down');
        },
      },
      false,
    );
    await discoveryCacheSet('riffan:discovery:intent:demo', { ok: true }, 60_000);
    await expect(discoveryCacheGet<{ ok: boolean }>('riffan:discovery:intent:demo')).resolves.toEqual({ ok: true });
  });

  it('enforces the 4 RPM provider limiter', () => {
    expect(allowDiscoveryProviderRequest('nvidia')).toBe(true);
    expect(allowDiscoveryProviderRequest('nvidia')).toBe(true);
    expect(allowDiscoveryProviderRequest('nvidia')).toBe(true);
    expect(allowDiscoveryProviderRequest('nvidia')).toBe(true);
    expect(allowDiscoveryProviderRequest('nvidia')).toBe(false);
  });

  it('uses at most 2 AI attempts and falls from NVIDIA to SambaNova', async () => {
    expect(discoveryAiMaxAttempts()).toBe(2);
    expect(listDiscoveryAiAttempts().map((attempt) => attempt.provider).slice(0, 2)).toEqual(['nvidia', 'sambanova']);
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('nvidia.com')) {
        return new Response('rate', { status: 429 });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ genres: ['Horror'], audio: 'castellano' }) } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    setDiscoveryFetchForTests(fetchMock as unknown as typeof fetch);
    const base = parseDiscoveryQuery('algo inquietante');
    const enriched = await enrichDiscoveryIntentWithAi('algo inquietante de noche', base);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(enriched.provider).toBe('sambanova');
    expect(enriched.intent.genres).toContain('Horror');
    expect(enriched.intent.audio).toBe('castellano');
  });
});
