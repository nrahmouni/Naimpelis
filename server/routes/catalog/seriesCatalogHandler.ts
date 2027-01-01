import { authorizedCatalogConfigKey, getAuthorizedVodCatalog, mergeAuthorizedVodCatalog } from '../../services/providers/authorizedVodCatalog.ts';
import type express from 'express';
import { ENV } from '../../config/env.ts';
import { logger } from '../../utils/logger.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { sendCatalogJson } from '../catalogCacheHeaders.ts';
import {
  ANIME_PROVIDER_IDS,
  ANIMEBOX_CURATED_TV_IDS,
  CURATED_4K_SERIES_IDS,
  CURATED_4K_SERIES_SET,
  CURATED_SPANISH_KIDS_TV_IDS,
  STREAMING_PROVIDER_MAP,
  USER_MASTERPIECE_ANIME_TV_IDS,
  matchMasterpieceAnimeIds,
  resolveEffectiveProviderAndQuery,
} from '../../data/vodConstants.ts';
import {
  areTitlesStrictlyEqual,
  normalizeTitleForMatch,
} from '../../extractors/httpHelpers.ts';
import {
  MOVIDY_ORIGIN,
  fetchMovidyWithMirrorFailover,
  normalizeMovidyUrl,
} from '../../extractors/bingetrixMovidy.ts';
import { parseMovidyCardsFromHtml } from '../../extractors/bingetrixHelpers/movidyScraper.ts';
import {
  normalizeGnulaUrl,
  scrapeGnulaCatalog,
} from '../../extractors/gnulaHdExtractor.ts';
import {
  fetchTmdbJson,
  fetchTmdbUrlJson,
} from '../../services/tmdbService.ts';
import {
  listVestCatalogEntries,
} from '../../services/vestMirrorService.ts';
import {
  correctCommonSearchTypos,
  getIndexedCatalogEntriesSnapshot,
  liveOnDemandFallbackSearch,
  scoreTitleRelevance,
  searchIndexedCatalog,
  upsertIndexedEntry,
} from '../../services/catalogRefreshService.ts';
import { refreshSeriesMetroSource } from '../../services/catalogRefreshHelpers/catalogSourceScrapers.ts';
import {
  type PrioritizableCatalogItem,
  prioritizeAndReduceCatalogFeed,
  selectWarmPrimaryEntriesForPage,
} from '../../services/catalogSourcePrioritization.ts';
import {
  SERIES_GENRE_MAP,
  buildSmartConcatQueryVariants,
  fetchTmdbItemsByIds,
  mapTmdbGenreLabels,
  normalizeNoSpaceForSearch,
  rankTmdbSearchResultsForQuery,
} from '../../services/tmdbCatalogHelpers.ts';
import {
  getCuratedWarmProviderSeries,
  inferProviderQualityMeta,
  inferProviderTrackLang,
  normalizeProviderSearchText,
  searchWarmProviderCatalog,
} from '../../services/providers/xtreamMultiProviderService.ts';

import { redisDel, redisGetJson, redisSetJson } from '../../db/redisClient.ts';
import { REDIS_V1_KEYS } from '../../services/redisCatalogCache.ts';
import { searchMasterCatalog, upsertMasterSeries } from '../../db/masterCatalogRepository.ts';
import { executeUniversalSearch } from '../../services/universalSearchService.ts';

const TMDB_API_KEY = ENV.tmdbApiKey;
const SERIES_REDIS_TTL_SEC = 15 * 60;
const MIN_LOCAL_PG_SEARCH_RESULTS = 5;

interface CachedSeriesPayload {
  series: unknown[];
  hasMore: boolean;
  ts: number;
}

export const seriesCatalogCache = new LruTtlCache<string, { series: any[]; hasMore: boolean; ts: number }>(
  450,
  10 * 60 * 1000
);
export const seriesCatalogStaleCache = new LruTtlCache<string, { series: any[]; hasMore: boolean; ts: number }>(
  450,
  24 * 60 * 60 * 1000
);
export const movidyTvTmdbCache = new LruTtlCache<string, any | null>(350, 60 * 60 * 1000);
const inFlightSeriesBuilds = new Map<string, Promise<{ series: any[]; hasMore: boolean }>>();
const SERIES_STALE_SERVE_MS = 4 * 60 * 60 * 1000;

async function resolveMovidyShowToTmdbSeries(rawItem: {
  title: string;
  movidyUrl: string;
  poster: string;
  verifyShowOnMovidy?: boolean;
}): Promise<any | null> {
  const cacheKey = rawItem.movidyUrl || normalizeTitleForMatch(rawItem.title);
  if (movidyTvTmdbCache.has(cacheKey)) {
    return movidyTvTmdbCache.get(cacheKey) || null;
  }

  try {
    if (rawItem.verifyShowOnMovidy && rawItem.movidyUrl) {
      const checkUrl = normalizeMovidyUrl(rawItem.movidyUrl);
      const pageHtml = await fetchMovidyWithMirrorFailover(checkUrl, '/', 3500);
      if (!pageHtml || !pageHtml.includes('id="eps"')) {
        movidyTvTmdbCache.set(cacheKey, null);
        return null;
      }
    }

    const cleanTitle = String(rawItem.title || '').replace(/\s*\([^)]*\)/g, '').trim();
    const parenTitle = (String(rawItem.title || '').match(/\(([^)]+)\)/)?.[1] || '').trim();
    const candidates = [cleanTitle, parenTitle].filter((c) => c.length >= 2);

    let bestMatch: any = null;
    for (const q of candidates) {
      for (const searchLang of ['es-ES', 'en-US'] as const) {
        const tJson = await fetchTmdbJson<any>(
          '/search/tv',
          { language: searchLang, query: q, page: 1, include_adult: false },
          15 * 60 * 1000
        ).catch(() => null);
        const results: any[] = Array.isArray(tJson?.results) ? tJson.results : [];
        if (results.length === 0) continue;

        bestMatch =
          results.find(
            (r) =>
              areTitlesStrictlyEqual(String(r.name || ''), [q]) ||
              areTitlesStrictlyEqual(String(r.original_name || ''), [q])
          ) || null;
        if (bestMatch) break;
      }
      if (bestMatch) break;
    }

    if (!bestMatch?.id) {
      const slug =
        rawItem.movidyUrl
          .split('/ver/')[1]
          ?.replace(/\//g, '')
          .replace(/[^a-zA-Z0-9_-]/g, '') || normalizeTitleForMatch(rawItem.title) || 'serie';
      const nativeShow = {
        id: `movidy-${slug}`,
        mediaType: 'tv' as const,
        title: cleanTitle || rawItem.title || 'Serie',
        originalTitle: parenTitle || cleanTitle || rawItem.title || '',
        year: 'HD',
        rating: '',
        overview: 'Disponible en streaming directo Castellano, Latino y VOSE vía Movidy.',
        poster: rawItem.poster,
        backdrop: rawItem.poster,
        movidyUrl: rawItem.movidyUrl,
        languages: ['Castellano', 'Latino', 'VOSE'],
      };
      movidyTvTmdbCache.set(cacheKey, nativeShow);
      return nativeShow;
    }

    const resolved = {
      id: `tv-es-ES-${bestMatch.id}`,
      tmdbId: bestMatch.id,
      mediaType: 'tv',
      title: bestMatch.name || rawItem.title || bestMatch.original_name || 'Serie',
      originalTitle: bestMatch.original_name || bestMatch.name || rawItem.title || '',
      year: bestMatch.first_air_date
        ? String(bestMatch.first_air_date).split('-')[0]
        : 'TV',
      rating: bestMatch.vote_average ? Number(bestMatch.vote_average).toFixed(1) : '',
      overview:
        bestMatch.overview ||
        'Serie disponible en Castellano, Español Latino y VOSE por temporadas y episodios en HD.',
      poster: bestMatch.poster_path
        ? `https://image.tmdb.org/t/p/w500${bestMatch.poster_path}`
        : rawItem.poster,
      backdrop: bestMatch.backdrop_path
        ? `https://image.tmdb.org/t/p/w1280${bestMatch.backdrop_path}`
        : rawItem.poster,
      movidyUrl: rawItem.movidyUrl,
      languages: ['Castellano', 'Latino', 'VOSE', 'EN'],
    };

    movidyTvTmdbCache.set(cacheKey, resolved);
    return resolved;
  } catch {
    movidyTvTmdbCache.set(cacheKey, null);
    return null;
  }
}

async function scrapeMovidySeriesCatalog(opts: {
  category: string;
  page: number;
  query: string;
}): Promise<{ series: any[]; hasMore: boolean }> {
  const { category, page, query } = opts;
  const ALLOWED_CATS = new Set(['trending', 'popular', 'all', 'now_playing', 'top_rated']);
  if (!query && !ALLOWED_CATS.has(category)) {
    return { series: [], hasMore: false };
  }

  try {
    const relPath = query
      ? page > 1
        ? `/page/${page}/?s=${encodeURIComponent(query)}`
        : `/?s=${encodeURIComponent(query)}`
      : page > 1
      ? `/shows/page/${page}`
      : '/shows/';

    const html = await fetchMovidyWithMirrorFailover(relPath, '/', 4800);

    if (!html) return { series: [], hasMore: false };

    const parsedCards = parseMovidyCardsFromHtml(html, MOVIDY_ORIGIN);
    const maxItems = query ? 6 : 24;
    const rawItems: {
      title: string;
      movidyUrl: string;
      poster: string;
      verifyShowOnMovidy: boolean;
    }[] = parsedCards.slice(0, maxItems).map((card) => ({
      title: card.title,
      movidyUrl: normalizeMovidyUrl(card.movidyUrl),
      poster: card.posterUrl ? `/api/img-proxy?url=${encodeURIComponent(card.posterUrl)}` : '',
      verifyShowOnMovidy: false,
    }));

    const resolvedList: Array<Awaited<ReturnType<typeof resolveMovidyShowToTmdbSeries>>> = new Array(
      rawItems.length
    );
    let cursor = 0;
    const workerCount = Math.min(4, rawItems.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (cursor < rawItems.length) {
          const idx = cursor++;
          resolvedList[idx] = await resolveMovidyShowToTmdbSeries(rawItems[idx]);
        }
      })
    );
    const series = resolvedList.filter(Boolean);
    const hasNextPage = html.includes(`/page/${page + 1}`);
    return { series, hasMore: hasNextPage && series.length > 0 };
  } catch (err) {
    logger.warn({ err }, 'scrapeMovidySeriesCatalog error');
    return { series: [], hasMore: false };
  }
}

export async function handleSeriesCatalogRequest(
  req: express.Request,
  res: express.Response,
  deps?: {
    fetchTmdbUrlJsonFn?: typeof fetchTmdbUrlJson;
    staleCache?: typeof seriesCatalogStaleCache;
  }
) {
  const tmdbUrlJson = deps?.fetchTmdbUrlJsonFn || fetchTmdbUrlJson;
  const staleCache = deps?.staleCache || seriesCatalogStaleCache;
  try {
    const rawQuery = String(req.query.query || '').trim();
    const rawProvider = String(req.query.provider || 'all').toLowerCase().trim();
    const { provider, query } = resolveEffectiveProviderAndQuery(rawProvider, rawQuery);
    const provCfg = STREAMING_PROVIDER_MAP[provider];
    const isAnime = ANIME_PROVIDER_IDS.has(provider);
    const category = String(req.query.category || 'trending').toLowerCase();
    const sort = String(req.query.sort || '').toLowerCase();
    const langParam = String(req.query.lang || 'es').toLowerCase() === 'en' ? 'en-US' : 'es-ES';
    const isSpanishCatalog = langParam === 'es-ES';
    const page = Math.max(1, Math.min(100, parseInt(String(req.query.page || '1'), 10) || 1));

    // Unified progressive search engine for general series searches (preserves custom test fetchTmdbUrlJsonFn injection)
    const isCustomTestTmdbMock = Boolean(deps?.fetchTmdbUrlJsonFn && deps.fetchTmdbUrlJsonFn !== fetchTmdbUrlJson);
    if (query && page === 1 && provider === 'all' && !isCustomTestTmdbMock) {
      const searchRes = await executeUniversalSearch({
        query,
        type: 'tv',
        lang: langParam === 'en-US' ? 'en' : 'es',
        phase: String(req.query.phase || 'full').toLowerCase() === 'fast' ? 'fast' : 'full',
        limit: 32,
        prefer4k: sort === '4k' || category === '4k',
      });
      res.setHeader('X-Search-Complete', searchRes.complete ? 'complete' : 'partial');
      res.setHeader(
        'Cache-Control',
        searchRes.cacheable ? 'public, max-age=60, stale-while-revalidate=120' : 'no-store'
      );
      return res.json({
        success: true,
        series: searchRes.series,
        hasMore: false,
        page,
        complete: searchRes.complete,
        degradedSources: searchRes.degradedSources,
      });
    }

    const normalizedSearchKey = query ? normalizeTitleForMatch(query) || query.toLowerCase() : '';
    const cacheKey = query
      ? `v13-search|${langParam}|${provider}|${page}|${normalizedSearchKey}`
      : `v13|${authorizedCatalogConfigKey()}|${langParam}|${provider}|${category}|${sort}|${page}|`;
    const redisCacheKey = `catalog:series:${cacheKey}`;
    const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

    const cached = seriesCatalogCache.get(cacheKey);
    if (cached && cached.series.length > 0 && Date.now() - cached.ts < 5 * 60 * 1000) {
      return res.json({ success: true, series: cached.series, hasMore: cached.hasMore, page });
    }

    if (!isTestEnv && !deps?.fetchTmdbUrlJsonFn && page <= 3) {
      const redisCached = await redisGetJson<CachedSeriesPayload>(redisCacheKey).catch(() => null);
      if (redisCached && Array.isArray(redisCached.series) && redisCached.series.length > 0) {
        const entry = {
          series: redisCached.series,
          hasMore: Boolean(redisCached.hasMore),
          ts: redisCached.ts || Date.now(),
        };
        seriesCatalogCache.set(cacheKey, entry);
        staleCache.set(cacheKey, entry);
        return res.json({ success: true, series: entry.series, hasMore: entry.hasMore, page });
      }
    }

    // Cache-First PG Fast-Check: if PostgreSQL already has >= 5 relevant series for this query,
    // serve them immediately (<100ms) and refresh/enrich via TMDB+providers in background (SWR).
    // If PG returns < 5 (including 0), fall through to mandatory external TMDB + VOD providers.
    let preloadedPgSeriesHits: Awaited<ReturnType<typeof searchMasterCatalog>>['series'] = [];
    if (query && page === 1 && provider === 'all' && !isTestEnv && !deps?.fetchTmdbUrlJsonFn) {
      preloadedPgSeriesHits = await Promise.race([
        searchMasterCatalog(query, 24)
          .then((r) => r.series || [])
          .catch(() => []),
        new Promise<Awaited<ReturnType<typeof searchMasterCatalog>>['series']>((resolve) =>
          setTimeout(() => resolve([]), 350)
        ),
      ]);
    }

    const runFreshSeriesBuild = (): Promise<{ series: any[]; hasMore: boolean }> => {
      const existingFlight = !deps?.fetchTmdbUrlJsonFn ? inFlightSeriesBuilds.get(cacheKey) : undefined;
      if (existingFlight) return existingFlight;

      const buildTask = (async (): Promise<{ series: any[]; hasMore: boolean }> => {
      const authorizedPagePromise = !isTestEnv && !deps?.fetchTmdbUrlJsonFn && provider === 'all' ? getAuthorizedVodCatalog({mediaType:'tv',query,category,sort,page,language:langParam}) : Promise.resolve({items:[],hasMore:false});

    const todayIso = new Date().toISOString().slice(0, 10);
    const recentSimulcastIso = new Date(Date.now() - 75 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    let endpoint = '';
    let originalsBoostEndpoint = '';
    let curatedAnimeSeedPromise: Promise<any[]> = Promise.resolve([]);

    const ANIME_SERIES_GENRES: Record<string, string> = {
      shonen: '16,10759',
      action: '16,10759',
      fantasy: '16,10765',
      scifi: '16,10765',
      comedy: '16,35',
      drama: '16,18',
      mystery: '16,9648',
    };

    if (query) {
      const matchedMasterpieceIds = matchMasterpieceAnimeIds(query);
      if (matchedMasterpieceIds.length > 0) {
        curatedAnimeSeedPromise = fetchTmdbItemsByIds(matchedMasterpieceIds, 'tv', langParam);
      }
      endpoint = `https://api.themoviedb.org/3/search/tv?api_key=${TMDB_API_KEY}&language=${langParam}&query=${encodeURIComponent(query)}&page=${page}&include_adult=false`;
    } else if (isAnime) {
      if (page === 1 && (category === 'trending' || category === 'popular' || category === 'shonen')) {
        curatedAnimeSeedPromise = fetchTmdbItemsByIds(
          provider === 'animebox'
            ? [...USER_MASTERPIECE_ANIME_TV_IDS, ...ANIMEBOX_CURATED_TV_IDS]
            : USER_MASTERPIECE_ANIME_TV_IDS,
          'tv',
          langParam
        );
      }
      const animeGenreStr = ANIME_SERIES_GENRES[category] || '16';
      const isSimulcastMode =
        category === 'simulcast' || (provider === 'jkanime' && category === 'trending');
      const sortBy =
        category === 'top_rated'
          ? 'vote_average.desc'
          : provider === 'animeflv' && category === 'trending'
          ? 'vote_count.desc'
          : 'popularity.desc';
      const minVotes = category === 'top_rated' ? 200 : isSimulcastMode ? 8 : 30;
      const simulcastFilter = isSimulcastMode
        ? `&air_date.gte=${recentSimulcastIso}&air_date.lte=${todayIso}`
        : `&first_air_date.lte=${todayIso}`;

      if (provider === 'crunchyroll') {
        endpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&watch_region=US&with_watch_providers=${encodeURIComponent(
          '283|1968'
        )}&with_watch_monetization_types=${encodeURIComponent(
          'flatrate|ads|free'
        )}&with_genres=${animeGenreStr}&with_origin_country=JP&sort_by=${sortBy}&vote_count.gte=${minVotes}${simulcastFilter}&page=${page}&include_adult=false`;

        if (page === 1 && category === 'trending') {
          originalsBoostEndpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&watch_region=ES&with_watch_providers=${encodeURIComponent(
            '283|1968'
          )}&with_watch_monetization_types=${encodeURIComponent(
            'flatrate|ads|free'
          )}&with_genres=16&with_origin_country=JP&sort_by=popularity.desc&vote_count.gte=25&page=1&include_adult=false`;
        }
      } else if (provider === 'animebox') {
        if (page === 1) {
          originalsBoostEndpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&watch_region=ES&with_watch_providers=2735&with_watch_monetization_types=${encodeURIComponent(
            'flatrate|ads|free'
          )}&sort_by=popularity.desc&page=1&include_adult=false`;
        }
        endpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&watch_region=ES&with_genres=${animeGenreStr}&with_origin_country=JP&sort_by=${sortBy}&vote_count.gte=${minVotes}${simulcastFilter}&page=${page}&include_adult=false`;
      } else if (provider === 'jkanime') {
        if (page === 1 && category === 'trending') {
          originalsBoostEndpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&with_genres=16&with_origin_country=JP&air_date.gte=${recentSimulcastIso}&air_date.lte=${todayIso}&sort_by=popularity.desc&vote_count.gte=10&page=1&include_adult=false`;
        }
        endpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&with_genres=${animeGenreStr}&with_origin_country=JP&sort_by=${sortBy}&vote_count.gte=${minVotes}${simulcastFilter}&page=${page}&include_adult=false`;
      } else if (provider === 'animeflv') {
        if (page === 1 && category === 'trending') {
          originalsBoostEndpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&with_genres=16&with_origin_country=JP&air_date.gte=${recentSimulcastIso}&air_date.lte=${todayIso}&sort_by=vote_count.desc&vote_count.gte=15&page=1&include_adult=false`;
        }
        endpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&with_genres=${animeGenreStr}&with_origin_country=JP&sort_by=${sortBy}&vote_count.gte=${minVotes}${simulcastFilter}&page=${page}&include_adult=false`;
      } else {
        endpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&with_genres=${animeGenreStr}&with_origin_country=JP&sort_by=${sortBy}&vote_count.gte=${minVotes}${simulcastFilter}&page=${page}&include_adult=false`;
      }
    } else if (provCfg) {
      const sortBy = category === 'top_rated' ? 'vote_average.desc' : 'popularity.desc';
      const minVotes = category === 'top_rated' ? 250 : 80;
      const genreParam = SERIES_GENRE_MAP[category] ? `&with_genres=${SERIES_GENRE_MAP[category]}` : '';

      if (category === 'originals') {
        endpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&with_networks=${encodeURIComponent(
          provCfg.tvNetworks
        )}&sort_by=${sortBy}&vote_count.gte=${minVotes}&first_air_date.lte=${todayIso}&without_genres=10767,10763,10764${genreParam}&page=${page}&include_adult=false`;
      } else {
        endpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&watch_region=ES&with_watch_providers=${encodeURIComponent(
          provCfg.watchProviders
        )}&with_watch_monetization_types=${encodeURIComponent(
          'flatrate|ads|free'
        )}&sort_by=${sortBy}&vote_count.gte=${minVotes}&first_air_date.lte=${todayIso}&without_genres=10767,10763,10764${genreParam}&page=${page}&include_adult=false`;

        if (page === 1 && category === 'trending') {
          originalsBoostEndpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&with_networks=${encodeURIComponent(
            provCfg.tvNetworks
          )}&sort_by=vote_count.desc&vote_count.gte=400&first_air_date.lte=${todayIso}&without_genres=10767,10763,10764&page=1&include_adult=false`;
        }
      }
    } else if (category === 'anime') {
      const discoverSort =
        sort === 'top_rated'
          ? 'vote_average.desc'
          : sort === 'now_playing'
          ? 'first_air_date.desc'
          : 'popularity.desc';
      const minVotes = sort === 'top_rated' ? 140 : 30;
      endpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&sort_by=${discoverSort}&vote_count.gte=${minVotes}&first_air_date.lte=${todayIso}&with_genres=16&with_origin_country=JP&page=${page}&include_adult=false`;
    } else if (category === 'kids') {
      if (page === 1) {
        curatedAnimeSeedPromise = fetchTmdbItemsByIds(CURATED_SPANISH_KIDS_TV_IDS, 'tv', 'es-ES');
      }
      endpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=es-ES&sort_by=popularity.desc&vote_count.gte=25&first_air_date.lte=${todayIso}&with_genres=10762&without_genres=27,80,99,10763,10767&page=${page}&include_adult=false`;
    } else if (SERIES_GENRE_MAP[category]) {
      const discoverSort =
        sort === 'top_rated'
          ? 'vote_average.desc'
          : sort === 'now_playing'
          ? 'first_air_date.desc'
          : 'popularity.desc';
      const minVotes = sort === 'top_rated' ? 180 : 40;
      endpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&sort_by=${discoverSort}&vote_count.gte=${minVotes}&without_genres=10767,10763&with_genres=${SERIES_GENRE_MAP[category]}&page=${page}`;
    } else if (category === '4k' || sort === '4k') {
      if (page === 1) {
        curatedAnimeSeedPromise = fetchTmdbItemsByIds(CURATED_4K_SERIES_IDS, 'tv', langParam);
      }
      endpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=${langParam}&sort_by=vote_count.desc&vote_count.gte=800&vote_average.gte=7.5&first_air_date.gte=2008-01-01&page=${page}&include_adult=false`;
    } else if (category === 'popular' || (!category && sort === 'popular')) {
      endpoint = `https://api.themoviedb.org/3/tv/popular?api_key=${TMDB_API_KEY}&language=${langParam}&page=${page}`;
    } else if (category === 'top_rated' || (!category && sort === 'top_rated')) {
      endpoint = `https://api.themoviedb.org/3/tv/top_rated?api_key=${TMDB_API_KEY}&language=${langParam}&page=${page}`;
    } else if (category === 'now_playing' || (!category && sort === 'now_playing')) {
      endpoint = `https://api.themoviedb.org/3/tv/on_the_air?api_key=${TMDB_API_KEY}&language=${langParam}&page=${page}`;
    } else {
      endpoint = `https://api.themoviedb.org/3/trending/tv/week?api_key=${TMDB_API_KEY}&language=${langParam}&page=${page}`;
    }

    const mapTmdbSeriesItem = (s: any) => {
      const is4k = category === '4k' || sort === '4k' || CURATED_4K_SERIES_SET.has(Number(s.id));
      return {
        id: `tv-${langParam}-${provider}-${s.id}`,
        tmdbId: s.id,
        mediaType: 'tv' as const,
        is4k,
        quality: is4k ? '4K UHD' : 'HD',
        title: s.name || s.original_name || 'Serie',
        originalTitle: s.original_name || s.name || '',
        year: s.first_air_date ? String(s.first_air_date).split('-')[0] : 'TV',
        rating: s.vote_average ? Number(s.vote_average).toFixed(1) : '',
        overview:
          s.overview ||
          (isAnime
            ? 'Anime disponible por temporadas y capítulos en Español, Latino y VOSE (Sub Español) 1080p.'
            : isSpanishCatalog
            ? 'Serie disponible en Español (Castellano / Latino) y VO Inglés 1080p.'
            : 'Full TV series available in Original English 1080p & Spanish.'),
        poster: s.poster_path ? `https://image.tmdb.org/t/p/w500${s.poster_path}` : '',
        backdrop: s.backdrop_path ? `https://image.tmdb.org/t/p/w1280${s.backdrop_path}` : '',
        languages: isAnime
          ? ['Español', 'VOSE · Sub', 'EN']
          : isSpanishCatalog
          ? ['Español', 'VOSE · EN']
          : ['English 1080p', 'Español'],
        platform: provCfg?.label,
        providerId: provCfg ? provider : undefined,
        genres: mapTmdbGenreLabels(s, langParam),
        seasonsCount: typeof s.number_of_seasons === 'number' ? s.number_of_seasons : undefined,
        popularity: Number(s.popularity || 0),
        voteCount: Number(s.vote_count || 0),
      };
    };

    type MovidySeriesResult = Awaited<ReturnType<typeof scrapeMovidySeriesCatalog>>;
    type GnulaSeriesResult = Awaited<ReturnType<typeof scrapeGnulaCatalog>>;

    const isSpecialSeriesCategory =
      category === 'anime' || category === 'kids' || category === '4k' || sort === '4k';
    const shouldPrioritizePrimarySeries =
      !query && isSpanishCatalog && !provCfg && !isAnime && !isSpecialSeriesCategory;

    let warmPrimarySeries = shouldPrioritizePrimarySeries
      ? selectWarmPrimaryEntriesForPage(getIndexedCatalogEntriesSnapshot(12_000), {
          mediaType: 'tv',
          page,
          perPage: 28,
          category,
          sort,
        })
      : { buckets: {}, hasMore: false, totalPrimaryAvailable: 0 };

    let warmPrimarySeriesCount =
      (warmPrimarySeries.buckets.seriesmetro?.length || 0) +
      (warmPrimarySeries.buckets.movidy?.length || 0) +
      (warmPrimarySeries.buckets.gnula?.length || 0);
    const useWarmStoredSeriesPageOnly = shouldPrioritizePrimarySeries && warmPrimarySeriesCount >= 24;

    const scrapeMovidySeriesFast = (): Promise<MovidySeriesResult> => {
      if (!isSpanishCatalog || provCfg || isAnime || useWarmStoredSeriesPageOnly) {
        return Promise.resolve({ series: [], hasMore: false });
      }
      const p = scrapeMovidySeriesCatalog({ category, page, query }).catch(
        (): MovidySeriesResult => ({
          series: [],
          hasMore: false,
        })
      );
      return Promise.race([
        p,
        new Promise<MovidySeriesResult>((resolve) =>
          setTimeout(() => resolve({ series: [], hasMore: false }), query ? 3000 : 2400)
        ),
      ]);
    };

    const scrapeGnulaSeriesFast = (): Promise<GnulaSeriesResult> => {
      if (!isSpanishCatalog || provCfg || isAnime || useWarmStoredSeriesPageOnly) {
        return Promise.resolve({ items: [], hasMore: false });
      }
      const p = scrapeGnulaCatalog({ category, page, query, mediaType: 'tv' }).catch(
        (): GnulaSeriesResult => ({
          items: [],
          hasMore: false,
        })
      );
      return Promise.race([
        p,
        new Promise<GnulaSeriesResult>((resolve) =>
          setTimeout(() => resolve({ items: [], hasMore: false }), query ? 3000 : 2400)
        ),
      ]);
    };

    const movidySeriesPromise = scrapeMovidySeriesFast();
    const gnulaSeriesPromise = scrapeGnulaSeriesFast();
    const boundedAuthorizedPromise = Promise.race([
      authorizedPagePromise,
      new Promise<{ items: any[]; hasMore: boolean }>((resolve) =>
        setTimeout(() => resolve({ items: [], hasMore: false }), query ? 450 : 1200)
      ),
    ]);

    const pgSeriesSearchPromise =
      preloadedPgSeriesHits.length > 0
        ? Promise.resolve(preloadedPgSeriesHits)
        : query && !isTestEnv && !deps?.fetchTmdbUrlJsonFn
        ? Promise.race([
            searchMasterCatalog(query, 20)
              .then((r) => r.series || [])
              .catch(() => []),
            new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 350)),
          ])
        : Promise.resolve([]);

    const [curatedAnimeRaw, oJson, json, pgSeriesHits] = await Promise.all([
      Promise.race([
        curatedAnimeSeedPromise.catch(() => []),
        new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 1800)),
      ]),
      originalsBoostEndpoint
        ? Promise.race([
            tmdbUrlJson<any>(originalsBoostEndpoint, 5 * 60 * 1000).catch(() => null),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 2600)),
          ])
        : Promise.resolve(null),
      Promise.race([
        tmdbUrlJson<any>(endpoint, 5 * 60 * 1000).catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), query ? 2800 : 3200)),
      ]),
      pgSeriesSearchPromise,
    ]);

    // On a true cold boot before the background scheduler populates primary series, kick off a bounded SeriesMetro refresh.
    if (
      shouldPrioritizePrimarySeries &&
      warmPrimarySeriesCount < 12 &&
      !isTestEnv &&
      !deps?.fetchTmdbUrlJsonFn &&
      (warmPrimarySeries.buckets.seriesmetro?.length || 0) === 0
    ) {
      let smTimer: ReturnType<typeof setTimeout> | null = null;
      await Promise.race([
        refreshSeriesMetroSource().catch(() => null),
        new Promise<null>((resolve) => {
          smTimer = setTimeout(() => resolve(null), 1600);
          smTimer.unref?.();
        }),
      ]).finally(() => {
        if (smTimer) clearTimeout(smTimer);
      });
      warmPrimarySeries = selectWarmPrimaryEntriesForPage(getIndexedCatalogEntriesSnapshot(12_000), {
        mediaType: 'tv',
        page,
        perPage: 28,
        category,
        sort,
      });
      warmPrimarySeriesCount =
        (warmPrimarySeries.buckets.seriesmetro?.length || 0) +
        (warmPrimarySeries.buckets.movidy?.length || 0) +
        (warmPrimarySeries.buckets.gnula?.length || 0);
    }

    const primaryTmdbCount = Array.isArray(json?.results) ? json.results.length : 0;
    const hasPrimarySeries =
      curatedAnimeRaw.length > 0 ||
      pgSeriesHits.length >= MIN_LOCAL_PG_SEARCH_RESULTS ||
      (Array.isArray(oJson?.results) && oJson.results.length > 0) ||
      primaryTmdbCount >= 2;
    const seriesScraperGraceMs = useWarmStoredSeriesPageOnly
      ? 50
      : shouldPrioritizePrimarySeries
      ? warmPrimarySeriesCount >= 12
        ? 500
        : 1800
      : hasPrimarySeries
      ? query
        ? 180
        : 250
      : query
      ? 1300
      : 1400;
    let scraperGraceTimer: ReturnType<typeof setTimeout> | null = null;
    const [movidySeriesData, gnulaSeriesData] = await Promise.race([
      Promise.all([movidySeriesPromise, gnulaSeriesPromise]),
      new Promise<[MovidySeriesResult, GnulaSeriesResult]>((resolve) => {
        scraperGraceTimer = setTimeout(
          () => resolve([{ series: [], hasMore: false }, { items: [], hasMore: false }]),
          seriesScraperGraceMs
        );
        scraperGraceTimer.unref?.();
      }),
    ]).finally(() => {
      if (scraperGraceTimer) clearTimeout(scraperGraceTimer);
    });

    if (!isTestEnv && shouldPrioritizePrimarySeries && !useWarmStoredSeriesPageOnly) {
      const nowTs = Date.now();
      for (const ms of movidySeriesData.series) {
        if (!ms?.title || !ms?.movidyUrl) continue;
        upsertIndexedEntry({
          id: String(ms.id || `movidy-${normalizeTitleForMatch(ms.title)}`),
          tmdbId: Number(ms.tmdbId || 0) || undefined,
          mediaType: 'tv',
          title: String(ms.title),
          originalTitle: String(ms.originalTitle || ms.title),
          year: String(ms.year || 'TV'),
          rating: String(ms.rating || ''),
          overview: String(ms.overview || ''),
          poster: String(ms.poster || ''),
          backdrop: String(ms.backdrop || ms.poster || ''),
          movidyUrl: String(ms.movidyUrl),
          genres: Array.isArray(ms.genres) ? ms.genres : undefined,
          languages: Array.isArray(ms.languages) && ms.languages.length > 0 ? ms.languages : ['Castellano', 'Latino', 'VOSE'],
          sources: ['movidy'],
          popularity: Number(ms.popularity || 60),
          indexedAt: nowTs,
        });
      }
      for (const gs of gnulaSeriesData.items) {
        if (!gs?.title || !gs?.gnulaUrl || (gs.mediaType && gs.mediaType !== 'tv')) continue;
        upsertIndexedEntry({
          id: String(gs.id || `gnula-${normalizeTitleForMatch(gs.title)}`),
          mediaType: 'tv',
          title: String(gs.title),
          originalTitle: String(gs.originalTitle || gs.title),
          year: String(gs.year || 'TV'),
          rating: String(gs.rating || ''),
          overview: String(gs.overview || ''),
          poster: String(gs.poster || ''),
          backdrop: String(gs.backdrop || gs.poster || ''),
          gnulaUrl: String(gs.gnulaUrl),
          genres: Array.isArray(gs.genres) ? gs.genres : undefined,
          languages: Array.isArray(gs.languages) && gs.languages.length > 0 ? gs.languages : ['Castellano', 'Latino', 'VOSE'],
          sources: ['gnula'],
          popularity: 56,
          indexedAt: nowTs,
        });
      }
    }

    const curatedLead = curatedAnimeRaw.map(mapTmdbSeriesItem);

    let originalsLead: any[] = [];
    if (oJson) {
      const oResults: any[] = Array.isArray(oJson?.results) ? oJson.results : [];
      originalsLead = oResults
        .filter((s) => s && s.id && (s.poster_path || s.backdrop_path))
        .slice(0, 12)
        .map(mapTmdbSeriesItem);
    }

    let tmdbSeries: any[] = [];
    let totalPages = 1;

    if (json) {
      let results: any[] = Array.isArray(json?.results) ? json.results : [];
      totalPages = Number(json?.total_pages || 1);

      if (query && page === 1) {
        const compactQ = normalizeNoSpaceForSearch(query);
        const hasStrongExactMatch = results.some(
          (s) =>
            (normalizeNoSpaceForSearch(s?.name || '') === compactQ ||
              normalizeNoSpaceForSearch(s?.original_name || '') === compactQ) &&
            Number(s?.vote_count || 0) >= 60
        );
        if (!hasStrongExactMatch && results.length < 2) {
          const variants = buildSmartConcatQueryVariants(query);
          const extraQueries: Array<Promise<any[]>> = [];
          if (langParam !== 'en-US') {
            extraQueries.push(
              fetchTmdbJson<any>(
                '/search/tv',
                { language: 'en-US', query, page: 1, include_adult: false },
                5 * 60 * 1000
              )
                .then((ej) => (Array.isArray(ej?.results) ? ej.results : []))
                .catch(() => [])
            );
          }
          for (const vq of variants.slice(0, 2)) {
            extraQueries.push(
              fetchTmdbJson<any>(
                '/search/tv',
                { language: langParam, query: vq, page: 1, include_adult: false },
                5 * 60 * 1000
              )
                .then((ej) => (Array.isArray(ej?.results) ? ej.results : []))
                .catch(() => [])
            );
          }
          if (extraQueries.length > 0) {
            let extraTimer: ReturnType<typeof setTimeout> | null = null;
            const extraLists = await Promise.race([
              Promise.all(extraQueries),
              new Promise<any[][]>((resolve) => {
                extraTimer = setTimeout(() => resolve([]), 1100);
                extraTimer.unref?.();
              }),
            ]).finally(() => {
              if (extraTimer) clearTimeout(extraTimer);
            });
            const flatExtra = extraLists.flat();
            if (flatExtra.length > 0) {
              const seenExtra = new Set<number>();
              const deduped: any[] = [];
              for (const item of [...results, ...flatExtra]) {
                if (item?.id && !seenExtra.has(item.id)) {
                  seenExtra.add(item.id);
                  deduped.push(item);
                }
              }
              results = rankTmdbSearchResultsForQuery(deduped, query, true);
            } else {
              results = rankTmdbSearchResultsForQuery(results, query, true);
            }
          } else {
            results = rankTmdbSearchResultsForQuery(results, query, true);
          }
        } else if (results.length > 0) {
          results = rankTmdbSearchResultsForQuery(results, query, true);
        }
      }

      const withArtworkCount = results.filter((s) => s && s.id && (s.poster_path || s.backdrop_path)).length;
      const allowMissingArtworkForQuery = Boolean(query) && withArtworkCount < 5;

      tmdbSeries = results
        .filter((s) => {
          if (!s || !s.id) return false;
          if (!s.poster_path && !s.backdrop_path && !allowMissingArtworkForQuery) return false;
          if (isAnime && query) {
            const gIds: number[] = Array.isArray(s.genre_ids) ? s.genre_ids : [];
            const origCountries: string[] = Array.isArray(s.origin_country)
              ? s.origin_country
              : [];
            const isJa =
              String(s.original_language || '').toLowerCase() === 'ja' ||
              origCountries.includes('JP');
            if (!gIds.includes(16) && !isJa) return false;
          }
          if (isSpanishCatalog && !query && !isAnime && Array.isArray(s.genre_ids)) {
            if (s.genre_ids.includes(10767) || s.genre_ids.includes(10763)) {
              return false;
            }
          }
          return true;
        })
        .map(mapTmdbSeriesItem);
    }

    const seenTmdbIds = new Set<number>();
    let combinedSeries: PrioritizableCatalogItem[] = [];
    const seriesByTmdbId = new Map<number, PrioritizableCatalogItem>();
    const seriesByNormTitle = new Map<string, PrioritizableCatalogItem>();
    const seriesByProviderNormTitle = new Map<string, PrioritizableCatalogItem>();
    const seenMovidyUrls = new Set<string>();

    const indexSeriesEntry = (entry: PrioritizableCatalogItem) => {
      if (entry?.tmdbId) {
        const numId = Number(entry.tmdbId);
        if (numId > 0) {
          seenTmdbIds.add(numId);
          if (!seriesByTmdbId.has(numId)) seriesByTmdbId.set(numId, entry);
        }
      }
      if (entry?.movidyUrl) seenMovidyUrls.add(entry.movidyUrl);
      for (const candidateTitle of [entry?.title, entry?.originalTitle, entry?.altTitle]) {
        if (!candidateTitle) continue;
        const nKey = normalizeTitleForMatch(String(candidateTitle));
        if (nKey && !seriesByNormTitle.has(nKey)) seriesByNormTitle.set(nKey, entry);
        const pKey = normalizeProviderSearchText(String(candidateTitle));
        if (pKey && !seriesByProviderNormTitle.has(pKey)) seriesByProviderNormTitle.set(pKey, entry);
      }
    };

    const pushSeriesEntry = (entry: PrioritizableCatalogItem) => {
      combinedSeries.push(entry);
      indexSeriesEntry(entry);
    };

    if (shouldPrioritizePrimarySeries) {
      const mappedPgSeries: PrioritizableCatalogItem[] = pgSeriesHits.map((pgS) => ({
        id: String(pgS.id),
        tmdbId: Number(pgS?.tmdbId || 0) || undefined,
        mediaType: 'tv',
        title: pgS.title,
        originalTitle: pgS.originalTitle || pgS.title,
        year: pgS.year ? String(pgS.year) : 'TV',
        rating: pgS.rating ? String(pgS.rating) : '',
        overview: pgS.overview || '',
        poster: pgS.posterUrl || '',
        backdrop: pgS.backdropUrl || pgS.posterUrl || '',
        languages: Array.isArray(pgS.languages) && pgS.languages.length ? pgS.languages : ['ES'],
        popularity: pgS.popularity || 0,
      }));

      const vestSeries = page === 1 ? listVestCatalogEntries({ mediaType: 'tv', query: '' }) : [];
      const warmSeries = page === 1 ? getCuratedWarmProviderSeries(8) : [];
      const langDisplayMap: Record<string, string> = {
        ES: 'Castellano',
        LAT: 'Latino',
        VOSE: 'VOSE',
        EN: 'EN',
        CAT: 'Català',
        FR: 'FR',
        PT: 'PT',
        AR: 'AR',
        IT: 'IT',
        DE: 'DE',
      };
      const mappedWarmProviderSeries: PrioritizableCatalogItem[] = warmSeries.map((ps) => {
        const cleanTitle =
          ps.name
            .replace(/^\[[^\]]+\]\s*/g, '')
            .replace(/\s*\((?:19|20)\d{2}\)\s*$/g, '')
            .trim() || ps.name;
        const pLang = inferProviderTrackLang(ps.categoryName, ps.name);
        const pQual = inferProviderQualityMeta(ps.name, ps.categoryName);
        const langLabel = langDisplayMap[pLang] || pLang;
        return {
          id: `prov-tv-${ps.providerId}-${ps.seriesId}`,
          mediaType: 'tv',
          title: cleanTitle,
          originalTitle: cleanTitle,
          year: ps.year || 'TV',
          rating: ps.rating || '',
          overview: ps.plot || `Serie disponible en ${pQual.qualityLabel} (${langLabel}) · ${ps.categoryName}`,
          poster: ps.poster,
          backdrop: ps.poster,
          xtreamProviderId: ps.providerId,
          xtreamSeriesId: ps.seriesId,
          languages: [langLabel],
          platform: ps.providerName,
          is4k: pQual.tier === '4k',
          quality: pQual.qualityLabel,
        };
      });

      const liveGnulaTvItems = (gnulaSeriesData.items || []).filter(
        (gs) => !gs?.mediaType || gs.mediaType === 'tv'
      );

      const primaryBuckets = useWarmStoredSeriesPageOnly
        ? {
            seriesmetro: warmPrimarySeries.buckets.seriesmetro || [],
            movidy: warmPrimarySeries.buckets.movidy || [],
            gnula: warmPrimarySeries.buckets.gnula || [],
          }
        : {
            seriesmetro: warmPrimarySeries.buckets.seriesmetro || [],
            movidy: [
              ...(warmPrimarySeries.buckets.movidy || []),
              ...movidySeriesData.series,
            ],
            gnula: [
              ...(warmPrimarySeries.buckets.gnula || []),
              ...liveGnulaTvItems,
            ],
          };

      const prioritized = prioritizeAndReduceCatalogFeed<PrioritizableCatalogItem>({
        mediaType: 'tv',
        primaryBuckets,
        enrichmentPool: [
          ...curatedLead,
          ...mappedPgSeries,
          ...originalsLead,
          ...tmdbSeries,
        ],
        secondaryItems: [
          ...vestSeries,
          ...mappedWarmProviderSeries,
        ],
        maxPrimaryItems: 28,
        maxSecondaryWhenPrimaryRich: 4,
      });
      combinedSeries = prioritized.items;
    } else {
      for (const cs of curatedLead) {
        if (cs?.tmdbId && !seenTmdbIds.has(cs.tmdbId)) {
          pushSeriesEntry(cs);
        }
      }

      for (const pgS of pgSeriesHits) {
        const numId = Number(pgS?.tmdbId || 0);
        if (numId > 0 && seenTmdbIds.has(numId)) continue;
        pushSeriesEntry({
          id: String(pgS.id),
          tmdbId: numId || undefined,
          mediaType: 'tv',
          title: pgS.title,
          originalTitle: pgS.originalTitle || pgS.title,
          year: pgS.year ? String(pgS.year) : 'TV',
          rating: pgS.rating ? String(pgS.rating) : '',
          overview: pgS.overview || '',
          poster: pgS.posterUrl || '',
          backdrop: pgS.backdropUrl || pgS.posterUrl || '',
          languages: Array.isArray(pgS.languages) && pgS.languages.length ? pgS.languages : ['ES'],
          popularity: pgS.popularity || 0,
        });
      }

      const filteredMovidySeries = query
        ? movidySeriesData.series.filter(
            (ms) => scoreTitleRelevance(ms.title, ms.originalTitle, query) >= 70
          )
        : movidySeriesData.series;

      for (const ms of filteredMovidySeries) {
        if (ms?.tmdbId) {
          const existing = seriesByTmdbId.get(Number(ms.tmdbId));
          if (existing) {
            if (!existing.movidyUrl && ms.movidyUrl) {
              existing.movidyUrl = ms.movidyUrl;
              seenMovidyUrls.add(ms.movidyUrl);
              existing.languages = ['Castellano', 'Latino', 'VOSE', 'EN'];
            }
            continue;
          }
        } else {
          const normKey = normalizeTitleForMatch(String(ms.title || ''));
          const existingByTitle = normKey ? seriesByNormTitle.get(normKey) : undefined;
          if (
            existingByTitle &&
            areTitlesStrictlyEqual(ms.title, [existingByTitle.title, existingByTitle.originalTitle || ''].filter(Boolean))
          ) {
            if (!existingByTitle.movidyUrl && ms.movidyUrl) {
              existingByTitle.movidyUrl = ms.movidyUrl;
              seenMovidyUrls.add(ms.movidyUrl);
              existingByTitle.languages = ['Castellano', 'Latino', 'VOSE', 'EN'];
            }
            continue;
          }
        }
        pushSeriesEntry(ms);
      }

      for (const orig of originalsLead) {
        if (orig?.tmdbId && !seenTmdbIds.has(orig.tmdbId)) {
          pushSeriesEntry(orig);
        }
      }

      for (const ts of tmdbSeries) {
        if (ts?.tmdbId && !seenTmdbIds.has(ts.tmdbId)) {
          pushSeriesEntry(ts);
        }
      }

      const filteredGnulaSeries = query
        ? gnulaSeriesData.items.filter(
            (gs) => scoreTitleRelevance(gs.title, gs.originalTitle, query) >= 70
          )
        : gnulaSeriesData.items;

      const seenGnulaSeriesUrls = new Set<string>();
      for (const gs of filteredGnulaSeries) {
        if (gs?.mediaType && gs.mediaType !== 'tv') continue;
        const normUrl = gs?.gnulaUrl ? normalizeGnulaUrl(gs.gnulaUrl) : '';
        if (normUrl && seenGnulaSeriesUrls.has(normUrl)) continue;
        if (normUrl) seenGnulaSeriesUrls.add(normUrl);
        const existing = seriesByNormTitle.get(normalizeTitleForMatch(gs.title));
        if (existing && areTitlesStrictlyEqual(gs.title, [existing.title, existing.originalTitle || ''].filter(Boolean))) {
          if (!existing.gnulaUrl && gs.gnulaUrl) {
            existing.gnulaUrl = gs.gnulaUrl;
          }
          continue;
        }
        pushSeriesEntry(gs);
      }

      if (query) {
        const cleanSeriesQ = correctCommonSearchTypos(query) || query;
        const indexedTv = searchIndexedCatalog(cleanSeriesQ, { mediaType: 'tv', limit: 16 });
        const topScore = combinedSeries.reduce(
          (mx, s) => Math.max(mx, scoreTitleRelevance(s.title, s.originalTitle, cleanSeriesQ)),
          0
        );
        const topSeriesHasMovidy = Boolean(combinedSeries[0]?.movidyUrl);
        const shouldBlockOnLiveFallback = combinedSeries.length < 3 && indexedTv.length === 0;
        if (!shouldBlockOnLiveFallback && (topScore < 240 || !topSeriesHasMovidy)) {
          void liveOnDemandFallbackSearch(cleanSeriesQ, 'tv').catch(() => []);
        }
        const fallbackTv = shouldBlockOnLiveFallback
          ? await Promise.race([
              liveOnDemandFallbackSearch(cleanSeriesQ, 'tv').catch(() => []),
              new Promise<PrioritizableCatalogItem[]>((resolve) => setTimeout(() => resolve([]), 1200)),
            ])
          : [];

        for (const extra of [...indexedTv, ...fallbackTv]) {
          if (extra.tmdbId) {
            const existingById = seriesByTmdbId.get(Number(extra.tmdbId));
            if (existingById) {
              if (!existingById.movidyUrl && extra.movidyUrl) {
                existingById.movidyUrl = extra.movidyUrl;
                seenMovidyUrls.add(extra.movidyUrl);
              }
              if (!existingById.gnulaUrl && extra.gnulaUrl) existingById.gnulaUrl = extra.gnulaUrl;
              if (!existingById.seriesMetroUrl && extra.seriesMetroUrl) existingById.seriesMetroUrl = extra.seriesMetroUrl;
              if (!existingById.altTitle && extra.altTitle) {
                existingById.altTitle = extra.altTitle;
                indexSeriesEntry(existingById);
              }
              continue;
            }
          }
          if (extra.movidyUrl && seenMovidyUrls.has(extra.movidyUrl)) {
            continue;
          }
          pushSeriesEntry(extra as PrioritizableCatalogItem);
        }

        combinedSeries.sort((a, b) => {
          const sA = scoreTitleRelevance(a.title, a.originalTitle, cleanSeriesQ, {
            altTitle: a.altTitle,
            popularity: a.popularity,
            voteCount: a.voteCount,
          });
          const sB = scoreTitleRelevance(b.title, b.originalTitle, cleanSeriesQ, {
            altTitle: b.altTitle,
            popularity: b.popularity,
            voteCount: b.voteCount,
          });
          const diff = sB - sA;
          if (Math.abs(diff) <= 35) {
            const aPrimary = a.seriesMetroUrl || a.movidyUrl || a.gnulaUrl ? 1 : 0;
            const bPrimary = b.seriesMetroUrl || b.movidyUrl || b.gnulaUrl ? 1 : 0;
            if (aPrimary !== bPrimary) return bPrimary - aPrimary;
          }
          return diff;
        });
      }

      if (page === 1 || query) {
        const vestSeries = listVestCatalogEntries({ mediaType: 'tv', query });
        for (const vs of vestSeries) {
          if (vs.tmdbId) {
            const existing = seriesByTmdbId.get(Number(vs.tmdbId));
            if (existing) {
              if (!existing.vestUrl) existing.vestUrl = vs.vestUrl;
              continue;
            }
          } else {
            const kVs = normalizeTitleForMatch(vs.title);
            if (kVs && seriesByNormTitle.has(kVs)) continue;
          }
          pushSeriesEntry(vs as PrioritizableCatalogItem);
        }

        const warmSeries = query
          ? searchWarmProviderCatalog(query, 'series', 40).series
          : !provCfg && !isAnime
          ? getCuratedWarmProviderSeries(8)
          : [];

        const langDisplayMap: Record<string, string> = {
          ES: 'Castellano',
          LAT: 'Latino',
          VOSE: 'VOSE',
          EN: 'EN',
          CAT: 'Català',
          FR: 'FR',
          PT: 'PT',
          AR: 'AR',
          IT: 'IT',
          DE: 'DE',
        };

        for (const ps of warmSeries) {
          const cleanTitle = ps.name.replace(/^\[[^\]]+\]\s*/g, '').replace(/\s*\((?:19|20)\d{2}\)\s*$/g, '').trim() || ps.name;
          const pLang = inferProviderTrackLang(ps.categoryName, ps.name);
          const pQual = inferProviderQualityMeta(ps.name, ps.categoryName);
          const langLabel = langDisplayMap[pLang] || pLang;

          const normClean = normalizeTitleForMatch(cleanTitle);
          const existingMatch = normClean ? seriesByNormTitle.get(normClean) : undefined;
          if (
            existingMatch &&
            areTitlesStrictlyEqual(
              cleanTitle,
              [existingMatch.title, existingMatch.originalTitle || '', existingMatch.altTitle || ''].filter(Boolean)
            )
          ) {
            if (!existingMatch.xtreamProviderId) {
              existingMatch.xtreamProviderId = ps.providerId;
              existingMatch.xtreamSeriesId = ps.seriesId;
            }
            if (pQual.tier === '4k') {
              existingMatch.is4k = true;
              existingMatch.quality = '4K UHD';
            }
            const prevLangs: string[] = Array.isArray(existingMatch.languages) ? existingMatch.languages : [];
            if (!prevLangs.includes(langLabel)) {
              existingMatch.languages = pLang === 'ES' ? [langLabel, ...prevLangs] : [...prevLangs, langLabel];
            }
            continue;
          }

          const kPs = normalizeProviderSearchText(cleanTitle);
          if (kPs && seriesByProviderNormTitle.has(kPs)) {
            continue;
          }

          pushSeriesEntry({
            id: `prov-tv-${ps.providerId}-${ps.seriesId}`,
            mediaType: 'tv',
            title: cleanTitle,
            originalTitle: cleanTitle,
            year: ps.year || 'TV',
            rating: ps.rating || '',
            overview: ps.plot || `Serie disponible en ${pQual.qualityLabel} (${langLabel}) · ${ps.categoryName}`,
            poster: ps.poster,
            backdrop: ps.poster,
            xtreamProviderId: ps.providerId,
            xtreamSeriesId: ps.seriesId,
            languages: [langLabel],
            platform: ps.providerName,
            is4k: pQual.tier === '4k',
            quality: pQual.qualityLabel,
          });
        }
      }
    }

    const authorizedPage = await boundedAuthorizedPromise;
    const mergedSeries = mergeAuthorizedVodCatalog(combinedSeries,authorizedPage.items);
    if (mergedSeries.length === 0) {
      const stale = staleCache.get(cacheKey);
      if (stale && stale.series.length > 0) {
        return { series: stale.series, hasMore: stale.hasMore };
      }
      const indexedFallback = searchIndexedCatalog(query || 'serie', { mediaType: 'tv', limit: 24 });
      if (indexedFallback.length > 0) {
        return { series: indexedFallback, hasMore: false };
      }
    }

    const hasMore =
      Boolean(warmPrimarySeries.hasMore || movidySeriesData.hasMore || gnulaSeriesData.hasMore) ||
      (page < totalPages && tmdbSeries.length > 0) || authorizedPage.hasMore;
    if (mergedSeries.length > 0) {
      const entry = { series: mergedSeries, hasMore, ts: Date.now() };
      seriesCatalogCache.set(cacheKey, entry);
      staleCache.set(cacheKey, entry);
      if (!isTestEnv && !deps?.fetchTmdbUrlJsonFn && page <= 3) {
        const ttlSec = query ? 15 * 60 : SERIES_REDIS_TTL_SEC;
        void redisSetJson(redisCacheKey, entry, ttlSec).catch(() => {});
        // Async write-through into PostgreSQL master catalog so repeat searches hit PG directly
        if (query && page === 1) {
          const seenUpsertKeys = new Set<string>();
          const toPersist = mergedSeries
            .filter((s: any) => {
              const title = String(s?.title || '').trim();
              if (!title) return false;
              const k = s?.tmdbId ? `tmdb:${s.tmdbId}` : `title:${normalizeTitleForMatch(title)}`;
              if (seenUpsertKeys.has(k)) return false;
              seenUpsertKeys.add(k);
              return true;
            })
            .slice(0, 15);
          void (async () => {
            for (const s of toPersist) {
              await upsertMasterSeries({
                tmdbId: Number(s.tmdbId || 0) || null,
                title: String(s.title || '').trim(),
                originalTitle: String(s.originalTitle || s.title || '').trim(),
                year: parseInt(String(s.year || ''), 10) || null,
                rating: parseFloat(String(s.rating || '')) || undefined,
                overview: String(s.overview || ''),
                posterUrl: String(s.poster || '') || null,
                backdropUrl: String(s.backdrop || '') || null,
                languages: Array.isArray(s.languages) ? s.languages : ['ES'],
                popularity: 'popularity' in s ? Number(s.popularity || 0) || 0 : 0,
              }).catch(() => {});
            }
            await redisDel(REDIS_V1_KEYS.search(query)).catch(() => undefined);
          })();
        }
      }
    }
    return { series: mergedSeries, hasMore };
      })().finally(() => {
        if (!deps?.fetchTmdbUrlJsonFn && inFlightSeriesBuilds.get(cacheKey) === buildTask) {
          inFlightSeriesBuilds.delete(cacheKey);
        }
      });

      if (!deps?.fetchTmdbUrlJsonFn) {
        inFlightSeriesBuilds.set(cacheKey, buildTask);
      }
      return buildTask;
    };

    const staleHit = !deps?.fetchTmdbUrlJsonFn ? staleCache.get(cacheKey) : undefined;
    if (staleHit && staleHit.series.length > 0 && Date.now() - staleHit.ts < SERIES_STALE_SERVE_MS) {
      void runFreshSeriesBuild().catch(() => undefined);
      res.setHeader('Cache-Control', 'public, max-age=60');
      return sendCatalogJson(req, res, { success: true, series: staleHit.series, hasMore: staleHit.hasMore, page });
    }

    const built = await runFreshSeriesBuild();
    sendCatalogJson(req, res, { success: true, series: built.series, hasMore: built.hasMore, page });
  } catch (err) {
    logger.warn({ err }, 'series_catalog_error_degraded');
    const rawQuery = String(req.query.query || '').trim();
    const vestFallback = listVestCatalogEntries({ mediaType: 'tv', query: rawQuery });
    res.json({ success: true, series: vestFallback, hasMore: false, page: 1 });
  }
}
