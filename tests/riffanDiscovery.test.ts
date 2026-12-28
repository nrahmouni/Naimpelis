import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  audioMatchesVariant,
  looksLikeDiscoveryQuery,
  parseDiscoveryQuery,
} from '../shared/riffanDiscovery.ts';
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

  it('maps pelis/peliculas to movies and drops filler tokens from leftoverQuery', () => {
    const pelis = parseDiscoveryQuery('pelis de terror cortas');
    expect(pelis.mediaType).toBe('movie');
    expect(pelis.genres).toContain('Horror');
    expect(pelis.leftoverQuery).not.toMatch(/\b(pelis|peliculas|tipo)\b/);

    const tipo = parseDiscoveryQuery('tipo peliculas de accion');
    expect(tipo.mediaType).toBe('movie');
    expect(tipo.leftoverQuery).not.toMatch(/\b(pelis|peliculas|tipo)\b/);
  });

  it('matches audio variants without mixing exclusive tracks', () => {
    expect(audioMatchesVariant('castellano', ['Castellano'], ['es-ES']).exact).toBe(true);
    expect(audioMatchesVariant('castellano', ['Latino'], ['es-419']).match).toBe(false);
    expect(audioMatchesVariant('latino', ['Latino'], ['es-MX']).exact).toBe(true);
    expect(audioMatchesVariant('latino', ['Castellano'], ['es-ES']).match).toBe(false);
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
    process.env.GROQ_API_KEY = 'test-groq';
    process.env.CLOUDFLARE_API_TOKEN = 'test-cf';
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acct-test';
    process.env.NVIDIA_NIM_API_KEY = 'test-nvidia';
    process.env.SAMBANOVA_API_KEY = 'test-samba';
  });

  afterEach(() => {
    setDiscoveryCacheBackendForTests(null, false);
    setDiscoveryFetchForTests(null);
    resetDiscoveryRateLimitForTests();
    process.env.RIFFAN_DISCOVERY_AI_ENABLED = 'false';
    delete process.env.GROQ_API_KEY;
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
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

  it('uses at most 2 AI attempts, tries Groq before Cloudflare/NVIDIA, and skips SambaNova', async () => {
    expect(discoveryAiMaxAttempts()).toBe(2);
    expect(listDiscoveryAiAttempts().map((attempt) => attempt.provider)).toEqual(['groq', 'cloudflare', 'nvidia']);
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('groq.com')) {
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
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('groq.com');
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('cloudflare.com');
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes('sambanova'))).toBe(false);
    expect(enriched.provider).toBe('cloudflare');
    expect(enriched.intent.genres).toContain('Horror');
    expect(enriched.intent.audio).toBe('castellano');
  });

  it('asks NVIDIA for 1200 max_tokens and can parse JSON from reasoning text', async () => {
    delete process.env.GROQ_API_KEY;
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}')) as { max_tokens?: number };
      expect(body.max_tokens).toBe(1200);
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '',
                reasoning_content: 'Need JSON. {"genres":["Horror"],"mediaType":"movie"}',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    setDiscoveryFetchForTests(fetchMock as unknown as typeof fetch);
    clearDiscoveryMemoryCache();
    const base = parseDiscoveryQuery('consulta nvidia reasoning');
    const enriched = await enrichDiscoveryIntentWithAi('consulta nvidia reasoning de noche', base);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('nvidia.com');
    expect(enriched.provider).toBe('nvidia');
    expect(enriched.intent.genres).toContain('Horror');
    expect(enriched.intent.mediaType).toBe('movie');
  });

  it('does not cache failed AI enrichment for 24h or reuse a failed search result', async () => {
    setDiscoveryCacheBackendForTests(null, true);
    setDiscoveryDependenciesForTests({}, catalog);
    const fetchMock = vi.fn(async () => new Response('unavailable', { status: 503 }));
    setDiscoveryFetchForTests(fetchMock as unknown as typeof fetch);

    const first = await executeDiscoverySearch({
      query: 'terror cortas de los 90 en español',
      excludeWatched: false,
    });
    expect(first.aiProvider).toBeNull();
    expect(first.cache).toBe('miss');
    await expect(discoveryCacheGet('riffan:discovery:intent:' + first.intent.normalized)).resolves.toBeNull();

    const callsAfterFirst = fetchMock.mock.calls.length;
    expect(callsAfterFirst).toBeGreaterThan(0);
    const second = await executeDiscoverySearch({
      query: 'terror cortas de los 90 en español',
      excludeWatched: false,
    });
    expect(second.cache).toBe('miss');
    expect(second.aiProvider).toBeNull();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsAfterFirst);
    setDiscoveryDependenciesForTests(null);
  });
});
