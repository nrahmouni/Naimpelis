import type express from 'express';
import { ENV } from '../../config/env.ts';
import { logger } from '../../utils/logger.ts';
import {
  ANIME_PROVIDER_IDS,
  STREAMING_PROVIDER_MAP,
  resolveEffectiveProviderAndQuery,
} from '../../data/vodConstants.ts';
import {
  areTitlesStrictlyEqual,
  normalizeTitleForMatch,
} from '../../extractors/httpHelpers.ts';
import { probeAvailableLanguages } from '../../extractors/bingetrixMovidy.ts';
import { sendCatalogJson } from '../catalogCacheHeaders.ts';
import { scrapeGnulaCatalog } from '../../extractors/gnulaHdExtractor.ts';
import { scrapeMovidyCatalog } from '../../services/movidyCatalogService.ts';
import {
  fetchVestDetailPage,
  isVestMirrorUrl,
  listVestCatalogEntries,
} from '../../services/vestMirrorService.ts';
import {
  correctCommonSearchTypos,
  getCatalogRefreshStatus,
  getIndexedCatalogEntriesSnapshot,
  liveOnDemandFallbackSearch,
  runRefreshCycle,
  scoreTitleRelevance,
  searchIndexedCatalog,
  upsertIndexedEntry,
} from '../../services/catalogRefreshService.ts';
import { yieldToEventLoop } from '../../services/catalogRefreshHelpers/catalogIndexAndScoring.ts';
import {
  type PrioritizableCatalogItem,
  prioritizeAndReduceCatalogFeed,
  selectWarmPrimaryEntriesForPage,
} from '../../services/catalogSourcePrioritization.ts';
import { loadPersistedVodOptionTree } from '../../services/vodSourceMapService.ts';
import {
  extractLocalizedTmdbTitleHints,
  fetchTmdbMovieCatalog,
  movieCatalogCache,
} from '../../services/tmdbCatalogHelpers.ts';
import {
  getCuratedWarmProviderMovies,
  inferProviderQualityMeta,
  inferProviderTrackLang,
  normalizeProviderSearchText,
  searchWarmProviderCatalog,
} from '../../services/providers/xtreamMultiProviderService.ts';
import { tvLangProbeCache } from './tvDetailsHandler.ts';
import { redisDel, redisGetJson, redisSetJson } from '../../db/redisClient.ts';
import { REDIS_V1_KEYS } from '../../services/redisCatalogCache.ts';
import { searchMasterCatalog, upsertMasterMovie } from '../../db/masterCatalogRepository.ts';
import { executeUniversalSearch } from '../../services/universalSearchService.ts';
import { authorizedCatalogConfigKey, getAuthorizedVodCatalog, mergeAuthorizedVodCatalog } from '../../services/providers/authorizedVodCatalog.ts';

const TMDB_API_KEY = ENV.tmdbApiKey;
const MOVIES_FRESH_TTL_MS = 5 * 60 * 1000;
const MOVIES_STALE_TTL_MS = 60 * 60 * 1000;
const MOVIES_REDIS_TTL_SEC = 15 * 60;
const MIN_LOCAL_PG_MOVIE_SEARCH_RESULTS = 5;

interface CachedMoviesPayload {
  movies: unknown[];
  hasMore: boolean;
  ts: number;
}

const inFlightMovieRefreshes = new Map<string, Promise<void>>();
const inFlightMovieBuilds = new Map<string, Promise<{ movies: any[]; hasMore: boolean }>>();

async function raceWithTimerCleanup<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), Math.max(1, timeoutMs));
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function handleMoviesCatalogRequest(req: express.Request, res: express.Response) {
  try {
    const rawQuery = String(req.query.query || '').trim();
    const rawProvider = String(req.query.provider || 'all').toLowerCase().trim();
    const { provider, query } = resolveEffectiveProviderAndQuery(rawProvider, rawQuery);
    const category = String(req.query.category || 'trending').toLowerCase();
    const sort = String(req.query.sort || '').toLowerCase();
    const page = Math.max(1, Math.min(100, parseInt(String(req.query.page || '1'), 10) || 1));

    // Unified progressive search engine for all general movie searches (no PG cutoff, no incomplete cache)
    if (query && page === 1 && provider === 'all') {
      const searchRes = await executeUniversalSearch({
        query,
        type: 'movie',
        lang: 'es',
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
        movies: searchRes.movies,
        hasMore: false,
        page,
        complete: searchRes.complete,
        degradedSources: searchRes.degradedSources,
      });
    }

    const normalizedSearchKey = query ? normalizeTitleForMatch(query) || query.toLowerCase() : '';
    const mergedCacheKey = query
      ? `merged-es-search-v17|${provider}|${page}|${normalizedSearchKey}`
      : `merged-es-v17|${authorizedCatalogConfigKey()}|${provider}|${category}|${sort}|${page}|`;
    const redisCacheKey = `catalog:movies:${mergedCacheKey}`;
    const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
    const loadAuthorizedPage = () => !isTestEnv && provider === 'all' ? getAuthorizedVodCatalog({mediaType:'movie', query, category, sort, page, language:'es-ES'}) : Promise.resolve({items:[],hasMore:false});

    const cachedMerged = movieCatalogCache.get(mergedCacheKey);
    if (cachedMerged && cachedMerged.movies.length > 0 && Date.now() - cachedMerged.ts < MOVIES_FRESH_TTL_MS) {
      return res.json({
        success: true,
        movies: cachedMerged.movies,
        hasMore: cachedMerged.hasMore,
        page,
      });
    }

    if (!isTestEnv && page <= 3) {
      const redisCached = await redisGetJson<CachedMoviesPayload>(redisCacheKey).catch(() => null);
      if (redisCached && Array.isArray(redisCached.movies) && redisCached.movies.length > 0) {
        movieCatalogCache.set(mergedCacheKey, {
          movies: redisCached.movies as typeof cachedMerged extends { movies: infer M } ? M : never[],
          hasMore: Boolean(redisCached.hasMore),
          ts: redisCached.ts || Date.now(),
        });
        return res.json({
          success: true,
          movies: redisCached.movies,
          hasMore: Boolean(redisCached.hasMore),
          page,
        });
      }
    }

    // Cache-First PG Fast-Check: if PostgreSQL already holds >= 5 movies for this query,
    // return immediately (<100ms) and refresh/enrich via TMDB + providers in background (SWR).
    // If PG returns < 5 (including 0), execute mandatory external TMDB + providers fallback.
    let preloadedPgMovies: Awaited<ReturnType<typeof searchMasterCatalog>>['movies'] = [];
    if (query && page === 1 && provider === 'all' && !isTestEnv) {
      const searchQ = correctCommonSearchTypos(query) || query;
      preloadedPgMovies = await raceWithTimerCleanup(
        searchMasterCatalog(searchQ, 24)
          .then((r) => r.movies || [])
          .catch(() => []),
        350,
        []
      );
    }

    if (cachedMerged && Date.now() - cachedMerged.ts < MOVIES_STALE_TTL_MS && cachedMerged.movies.length > 0) {
      if (!inFlightMovieRefreshes.has(mergedCacheKey) && (STREAMING_PROVIDER_MAP[provider] || ANIME_PROVIDER_IDS.has(provider))) {
        const bgRefresh = Promise.all([fetchTmdbMovieCatalog({
          lang: 'es-ES',
          category,
          sort,
          page,
          query,
          provider,
        }),loadAuthorizedPage()])
          .then(([fresh,authorized]) => {
            if (fresh.movies.length > 0 || authorized.items.length > 0) {
              const entry = { movies: mergeAuthorizedVodCatalog(fresh.movies,authorized.items), hasMore: fresh.hasMore || authorized.hasMore, ts: Date.now() };
              movieCatalogCache.set(mergedCacheKey, entry);
              if (!isTestEnv && !query && page <= 3) {
                void redisSetJson(redisCacheKey, entry, MOVIES_REDIS_TTL_SEC).catch(() => {});
              }
            }
          })
          .catch(() => {})
          .finally(() => {
            inFlightMovieRefreshes.delete(mergedCacheKey);
          });
        inFlightMovieRefreshes.set(mergedCacheKey, bgRefresh);
      }
      return res.json({
        success: true,
        movies: cachedMerged.movies,
        hasMore: cachedMerged.hasMore,
        page,
      });
    }

    if ((STREAMING_PROVIDER_MAP[provider] && !query) || ANIME_PROVIDER_IDS.has(provider)) {
      const tmdbData = await fetchTmdbMovieCatalog({
        lang: 'es-ES',
        category,
        sort,
        page,
        query: '',
        provider,
      });
      const entry = {
        movies: tmdbData.movies,
        hasMore: tmdbData.hasMore,
        ts: Date.now(),
      };
      movieCatalogCache.set(mergedCacheKey, entry);
      if (!isTestEnv && page <= 3 && tmdbData.movies.length > 0) {
        void redisSetJson(redisCacheKey, entry, MOVIES_REDIS_TTL_SEC).catch(() => {});
      }
      return res.json({
        success: true,
        movies: tmdbData.movies,
        hasMore: tmdbData.hasMore,
        page,
      });
    }

    const existingColdBuild = inFlightMovieBuilds.get(mergedCacheKey);
    if (existingColdBuild) {
      const coalesced = await existingColdBuild;
      return sendCatalogJson(req, res, { success: true, movies: coalesced.movies, hasMore: coalesced.hasMore, page });
    }

    const coldBuildTask = (async (): Promise<{ movies: any[]; hasMore: boolean }> => {
    type GnulaCatalogResult = Awaited<ReturnType<typeof scrapeGnulaCatalog>>;
    type MovidyMovieResult = Awaited<ReturnType<typeof scrapeMovidyCatalog>>;

    const isSpecialMovieBrowse = category === '4k' || sort === '4k' || category === 'kids' || category === 'anime';
    const shouldPrioritizePrimaryMovies = !query && provider === 'all' && !isSpecialMovieBrowse;

    const warmPrimaryMovies = shouldPrioritizePrimaryMovies
      ? selectWarmPrimaryEntriesForPage(getIndexedCatalogEntriesSnapshot(12_000), {
          mediaType: 'movie',
          page,
          perPage: 28,
          category,
          sort,
        })
      : { buckets: {}, hasMore: false, totalPrimaryAvailable: 0 };

    const warmPrimaryCount =
      (warmPrimaryMovies.buckets.movidy?.length || 0) +
      (warmPrimaryMovies.buckets.gnula?.length || 0);
    const useWarmStoredPageOnly = shouldPrioritizePrimaryMovies && warmPrimaryCount >= 24;

    const scrapeGnulaMoviesFast = (): Promise<GnulaCatalogResult> => {
      if (STREAMING_PROVIDER_MAP[provider] || useWarmStoredPageOnly) {
        return Promise.resolve({ items: [], hasMore: false });
      }
      return raceWithTimerCleanup(
        scrapeGnulaCatalog({ category, page, query, mediaType: 'movie' }).catch(
          (): GnulaCatalogResult => ({
            items: [],
            hasMore: false,
          })
        ),
        query ? 3000 : 2800,
        { items: [], hasMore: false }
      );
    };

    const searchQueryForScrapers = query ? correctCommonSearchTypos(query) || query : '';
    const scrapeMovidyMoviesFast = (): Promise<MovidyMovieResult> => {
      if (useWarmStoredPageOnly) {
        return Promise.resolve({ movies: [], hasMore: false });
      }
      return raceWithTimerCleanup(
        scrapeMovidyCatalog({ category, page, query: searchQueryForScrapers }).catch(
          (): MovidyMovieResult => ({
            movies: [],
            hasMore: false,
          })
        ),
        query ? 3000 : 2800,
        { movies: [], hasMore: false }
      );
    };

    const movidyPromise = scrapeMovidyMoviesFast();
    const gnulaPromise = scrapeGnulaMoviesFast();

    const pgSearchPromise =
      preloadedPgMovies.length > 0
        ? Promise.resolve(preloadedPgMovies)
        : query && !isTestEnv
        ? raceWithTimerCleanup(
            searchMasterCatalog(searchQueryForScrapers, 20)
              .then((r) => r.movies || [])
              .catch(() => []),
            350,
            []
          )
        : Promise.resolve([]);

    const [tmdbDataPrimary, authorizedPage, pgMovies] = await Promise.all([
      raceWithTimerCleanup(
        fetchTmdbMovieCatalog({ lang: 'es-ES', category, sort, page, query: searchQueryForScrapers, provider }).catch(
          () => ({ movies: [], hasMore: false })
        ),
        query ? 3800 : 3400,
        { movies: [], hasMore: false }
      ),
      raceWithTimerCleanup(loadAuthorizedPage(), query ? 450 : 1200, { items: [], hasMore: false }),
      pgSearchPromise,
    ]);

    let tmdbData: { movies: typeof tmdbDataPrimary.movies; hasMore: boolean } = {
      movies: tmdbDataPrimary.movies,
      hasMore: tmdbDataPrimary.hasMore,
    };
    if (query && page === 1 && tmdbDataPrimary.movies.length < 3) {
      const tmdbEnFallback = await raceWithTimerCleanup(
        fetchTmdbMovieCatalog({
          lang: 'en-US',
          category,
          sort,
          page: 1,
          query: searchQueryForScrapers,
          provider,
        }).catch(() => ({ movies: [] as typeof tmdbDataPrimary.movies, hasMore: false })),
        2200,
        { movies: [] as typeof tmdbDataPrimary.movies, hasMore: false }
      );
      if (tmdbEnFallback.movies.length > 0) {
        const existingIds = new Set(
          tmdbDataPrimary.movies.map((m) => Number(m.tmdbId || 0)).filter((n) => n > 0)
        );
        const extraMovies = tmdbEnFallback.movies.filter(
          (m) => !m.tmdbId || !existingIds.has(Number(m.tmdbId))
        );
        tmdbData = {
          movies: [...tmdbDataPrimary.movies, ...extraMovies],
          hasMore: tmdbDataPrimary.hasMore || tmdbEnFallback.hasMore,
        };
      }
    }

    const mappedPgMovies = pgMovies.map((m) => ({
      id: m.tmdbId ? `es-${provider}-movie-${m.tmdbId}` : m.id,
      tmdbId: m.tmdbId ?? undefined,
      mediaType: 'movie' as const,
      title: m.title,
      originalTitle: m.originalTitle || m.title,
      year: m.year ? String(m.year) : '',
      rating: m.rating ? String(m.rating) : '',
      overview: m.overview || '',
      poster: m.posterUrl || '',
      backdrop: m.backdropUrl || m.posterUrl || '',
      languages: Array.isArray(m.languages) && m.languages.length ? m.languages : ['ES'],
      popularity: m.popularity || 0,
    }));

    const hasPrimaryCatalog =
      tmdbData.movies.length >= 3 ||
      authorizedPage.items.length >= 3 ||
      mappedPgMovies.length >= MIN_LOCAL_PG_MOVIE_SEARCH_RESULTS;
    const scraperGraceMs = useWarmStoredPageOnly
      ? 50
      : shouldPrioritizePrimaryMovies
      ? warmPrimaryCount >= 12
        ? 500
        : 1800
      : hasPrimaryCatalog
      ? query
        ? 220
        : 280
      : query
      ? 2200
      : 1500;
    const [movidyData, gnulaData] = await raceWithTimerCleanup(
      Promise.all([movidyPromise, gnulaPromise]),
      scraperGraceMs,
      [
        { movies: [], hasMore: false } as MovidyMovieResult,
        { items: [], hasMore: false } as GnulaCatalogResult,
      ]
    );

    if (!isTestEnv && shouldPrioritizePrimaryMovies && !useWarmStoredPageOnly) {
      const nowTs = Date.now();
      for (const mv of movidyData.movies) {
        if (!mv?.title || !mv?.movidyUrl) continue;
        upsertIndexedEntry({
          id: String(mv.id || `movidy-${normalizeTitleForMatch(mv.title)}`),
          mediaType: 'movie',
          title: String(mv.title),
          originalTitle: String(mv.originalTitle || mv.title),
          year: String(mv.year || 'HD'),
          rating: String(mv.rating || ''),
          overview: String(mv.overview || ''),
          poster: String(mv.poster || ''),
          backdrop: String(mv.backdrop || mv.poster || ''),
          movidyUrl: String(mv.movidyUrl),
          languages: Array.isArray(mv.languages) && mv.languages.length > 0 ? mv.languages : ['Castellano', 'Latino', 'VOSE'],
          sources: ['movidy'],
          popularity: 60,
          indexedAt: nowTs,
        });
      }
      for (const gn of gnulaData.items) {
        if (!gn?.title || !gn?.gnulaUrl) continue;
        upsertIndexedEntry({
          id: String(gn.id || `gnula-${normalizeTitleForMatch(gn.title)}`),
          mediaType: 'movie',
          title: String(gn.title),
          originalTitle: String(gn.originalTitle || gn.title),
          year: String(gn.year || 'HD'),
          rating: String(gn.rating || ''),
          overview: String(gn.overview || ''),
          poster: String(gn.poster || ''),
          backdrop: String(gn.backdrop || gn.poster || ''),
          gnulaUrl: String(gn.gnulaUrl),
          genres: Array.isArray(gn.genres) ? gn.genres : undefined,
          languages: Array.isArray(gn.languages) && gn.languages.length > 0 ? gn.languages : ['Castellano', 'Latino', 'VOSE'],
          sources: ['gnula'],
          popularity: 56,
          indexedAt: nowTs,
        });
      }
    }

    const seenNormTitles = new Set<string>();
    const seenTmdbIds = new Set<number>();
    let combinedMovies: PrioritizableCatalogItem[] = [];

    if (shouldPrioritizePrimaryMovies) {
      const vestEntries =
        page === 1 ? listVestCatalogEntries({ mediaType: 'movie', query: '' }) : [];
      const warmMovies = page === 1 ? getCuratedWarmProviderMovies(8) : [];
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
      const mappedWarmProviderMovies: PrioritizableCatalogItem[] = warmMovies.map((pm) => {
        const cleanPmTitle =
          pm.name
            .replace(/^\[[^\]]+\]\s*/g, '')
            .replace(/\s*\((?:19|20)\d{2}\)\s*$/g, '')
            .trim() || pm.name;
        const pLang = inferProviderTrackLang(pm.categoryName, pm.name);
        const pQual = inferProviderQualityMeta(pm.name, pm.categoryName);
        const langLabel = langDisplayMap[pLang] || pLang;
        return {
          id: `prov-mov-${pm.providerId}-${pm.streamId}`,
          mediaType: 'movie',
          title: cleanPmTitle,
          originalTitle: cleanPmTitle,
          year: pm.year || 'HD',
          rating: pm.rating || '',
          overview: `Disponible en ${pQual.qualityLabel} (${langLabel}) · ${pm.categoryName}`,
          poster: pm.poster,
          backdrop: pm.poster,
          directPlaybackUrl: pm.playbackUrl,
          languages: [langLabel],
          platform: pm.providerName,
          is4k: pQual.tier === '4k',
          quality: pQual.qualityLabel,
        };
      });

      const primaryBuckets = useWarmStoredPageOnly
        ? {
            movidy: warmPrimaryMovies.buckets.movidy || [],
            gnula: warmPrimaryMovies.buckets.gnula || [],
          }
        : {
            movidy: [
              ...(warmPrimaryMovies.buckets.movidy || []),
              ...movidyData.movies,
            ],
            gnula: [
              ...(warmPrimaryMovies.buckets.gnula || []),
              ...gnulaData.items,
            ],
          };

      const prioritized = prioritizeAndReduceCatalogFeed<PrioritizableCatalogItem>({
        mediaType: 'movie',
        primaryBuckets,
        enrichmentPool: [
          ...tmdbData.movies,
          ...mappedPgMovies,
        ],
        secondaryItems: [
          ...vestEntries,
          ...mappedWarmProviderMovies,
        ],
        maxPrimaryItems: 28,
        maxSecondaryWhenPrimaryRich: 4,
      });
      combinedMovies = prioritized.items;
    } else {
      for (const tm of [...tmdbData.movies, ...mappedPgMovies]) {
        const numTmdb = Number(tm.tmdbId || 0);
        if (numTmdb > 0) {
          if (seenTmdbIds.has(numTmdb)) continue;
          seenTmdbIds.add(numTmdb);
        }
        const kTitle = normalizeTitleForMatch(tm.title);
        const kOrig = normalizeTitleForMatch(tm.originalTitle || '');
        if (kTitle) seenNormTitles.add(kTitle);
        if (kOrig) seenNormTitles.add(kOrig);
        combinedMovies.push(tm as PrioritizableCatalogItem);
      }

      const filteredMovidyMovies = searchQueryForScrapers
        ? movidyData.movies.filter(
            (mv) => scoreTitleRelevance(mv.title, mv.originalTitle, searchQueryForScrapers) >= 70
          )
        : movidyData.movies;

      for (const mv of filteredMovidyMovies) {
        const kFull = normalizeTitleForMatch(mv.title);
        const kOutside = normalizeTitleForMatch(String(mv.title || '').replace(/\s*\([^)]*\)/g, ''));
        const kInside = normalizeTitleForMatch(String(mv.title || '').match(/\(([^)]+)\)/)?.[1] || '');

        const matchedExisting = combinedMovies.find((m) =>
          areTitlesStrictlyEqual(mv.title, [m.title, m.originalTitle || '', m.altTitle || ''].filter(Boolean))
        );

        if (matchedExisting) {
          if (!matchedExisting.movidyUrl && mv.movidyUrl) {
            matchedExisting.movidyUrl = mv.movidyUrl;
          }
          matchedExisting.languages = ['Castellano', 'Latino', 'VOSE', 'EN'];
          continue;
        }

        if (
          (kFull && seenNormTitles.has(kFull)) ||
          (kOutside && seenNormTitles.has(kOutside))
        ) {
          continue;
        }
        if (kFull) seenNormTitles.add(kFull);
        if (kOutside) seenNormTitles.add(kOutside);
        if (kInside && !/^(?:19|20)\d{2}$/.test(kInside)) seenNormTitles.add(kInside);
        combinedMovies.push(mv as PrioritizableCatalogItem);
      }

      const filteredGnulaMovies = searchQueryForScrapers
        ? gnulaData.items.filter(
            (gn) => scoreTitleRelevance(gn.title, gn.originalTitle, searchQueryForScrapers) >= 70
          )
        : gnulaData.items;

      for (const gn of filteredGnulaMovies) {
        const gnYear = /^\d{4}$/.test(String(gn.year || '')) ? Number(gn.year) : 0;
        const existingMatch = combinedMovies.find((m) => {
          if (!areTitlesStrictlyEqual(gn.title, [m.title, m.originalTitle || ''].filter(Boolean))) {
            return false;
          }
          const mYear = /^\d{4}$/.test(String(m.year || '')) ? Number(m.year) : 0;
          return !gnYear || !mYear || Math.abs(gnYear - mYear) <= 1;
        });
        if (existingMatch) {
          if (!existingMatch.gnulaUrl && gn.gnulaUrl) {
            existingMatch.gnulaUrl = gn.gnulaUrl;
          }
          continue;
        }
        const kGn = normalizeTitleForMatch(gn.title);
        if (kGn && seenNormTitles.has(kGn)) continue;
        if (kGn) seenNormTitles.add(kGn);
        combinedMovies.push(gn);
      }

      if (query) {
        const indexedHits = searchIndexedCatalog(searchQueryForScrapers, { mediaType: 'movie', limit: 16 });
        const topExistingScore = combinedMovies.reduce(
          (mx, m) => Math.max(mx, scoreTitleRelevance(m.title, m.originalTitle, searchQueryForScrapers)),
          0
        );
        const topMovieHasMovidy = Boolean(combinedMovies[0]?.movidyUrl);
        const shouldBlockOnLiveFallback = combinedMovies.length < 3 && indexedHits.length === 0;
        if (!shouldBlockOnLiveFallback && (topExistingScore < 240 || !topMovieHasMovidy)) {
          void liveOnDemandFallbackSearch(searchQueryForScrapers, 'movie').catch(() => []);
        }
        const fallbackHits = shouldBlockOnLiveFallback
          ? await raceWithTimerCleanup(
              liveOnDemandFallbackSearch(searchQueryForScrapers, 'movie').catch(() => []),
              2200,
              []
            )
          : [];

        for (const extra of [...indexedHits, ...fallbackHits]) {
          if (extra.tmdbId) {
            const existingById = combinedMovies.find((m) => Number(m.tmdbId) === Number(extra.tmdbId));
            if (existingById) {
              if (!existingById.movidyUrl && extra.movidyUrl) existingById.movidyUrl = extra.movidyUrl;
              if (!existingById.gnulaUrl && extra.gnulaUrl) existingById.gnulaUrl = extra.gnulaUrl;
              if (!existingById.altTitle && extra.altTitle) existingById.altTitle = extra.altTitle;
              if (existingById.movidyUrl) {
                existingById.languages = ['Castellano', 'Latino', 'VOSE', 'EN'];
              }
              continue;
            }
          }
          if (!extra.tmdbId) {
            const existingByTitle = combinedMovies.find((m) =>
              areTitlesStrictlyEqual(extra.title, [m.title, m.originalTitle || '', m.altTitle || ''].filter(Boolean))
            );
            if (existingByTitle) {
              if (!existingByTitle.movidyUrl && extra.movidyUrl) existingByTitle.movidyUrl = extra.movidyUrl;
              if (!existingByTitle.gnulaUrl && extra.gnulaUrl) existingByTitle.gnulaUrl = extra.gnulaUrl;
              if (existingByTitle.movidyUrl) {
                existingByTitle.languages = ['Castellano', 'Latino', 'VOSE', 'EN'];
              }
              continue;
            }
          }
          if (extra.movidyUrl && combinedMovies.some((m) => m.movidyUrl === extra.movidyUrl)) {
            continue;
          }
          const kEx = normalizeTitleForMatch(extra.title);
          const kExOrig = normalizeTitleForMatch(extra.originalTitle || '');
          if ((kEx && seenNormTitles.has(kEx)) || (kExOrig && seenNormTitles.has(kExOrig))) {
            continue;
          }
          if (kEx) seenNormTitles.add(kEx);
          if (kExOrig) seenNormTitles.add(kExOrig);
          combinedMovies.push(extra);
        }

        combinedMovies.sort((a, b) => {
          const sA = scoreTitleRelevance(a.title, a.originalTitle, searchQueryForScrapers, {
            altTitle: a.altTitle,
            popularity: a.popularity,
            voteCount: a.voteCount,
          });
          const sB = scoreTitleRelevance(b.title, b.originalTitle, searchQueryForScrapers, {
            altTitle: b.altTitle,
            popularity: b.popularity,
            voteCount: b.voteCount,
          });
          const diff = sB - sA;
          if (Math.abs(diff) <= 35) {
            const aMov = a.movidyUrl ? 1 : 0;
            const bMov = b.movidyUrl ? 1 : 0;
            if (aMov !== bMov) return bMov - aMov;
          }
          return diff;
        });
      }

      if (page === 1 || query) {
        const vestEntries = listVestCatalogEntries({ mediaType: 'movie', query: searchQueryForScrapers || query });
        for (const ve of vestEntries) {
          const kVe = normalizeTitleForMatch(ve.title);
          if (ve.tmdbId) {
            const existing = combinedMovies.find((m) => Number(m.tmdbId) === Number(ve.tmdbId));
            if (existing) {
              if (!existing.vestUrl) existing.vestUrl = ve.vestUrl;
              continue;
            }
          }
          if (kVe && seenNormTitles.has(kVe)) continue;
          if (kVe) seenNormTitles.add(kVe);
          combinedMovies.push(ve as PrioritizableCatalogItem);
        }

        const warmMovies = searchQueryForScrapers
          ? searchWarmProviderCatalog(searchQueryForScrapers, 'movie', 40).movies
          : !query && provider === 'all'
          ? getCuratedWarmProviderMovies(8)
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

        for (const pm of warmMovies) {
          const cleanPmTitle = pm.name.replace(/^\[[^\]]+\]\s*/g, '').replace(/\s*\((?:19|20)\d{2}\)\s*$/g, '').trim() || pm.name;
          const pLang = inferProviderTrackLang(pm.categoryName, pm.name);
          const pQual = inferProviderQualityMeta(pm.name, pm.categoryName);
          const langLabel = langDisplayMap[pLang] || pLang;

          const existingMatch = combinedMovies.find((m) =>
            areTitlesStrictlyEqual(cleanPmTitle, [m.title, m.originalTitle || '', m.altTitle || ''].filter(Boolean))
          );
          if (existingMatch) {
            if (!existingMatch.directPlaybackUrl) {
              existingMatch.directPlaybackUrl = pm.playbackUrl;
            }
            if (pQual.tier === '4k') {
              existingMatch.is4k = true;
              existingMatch.quality = '4K UHD';
            } else if (!existingMatch.quality && pQual.tier === 'fhd') {
              existingMatch.quality = '1080p FHD';
            }
            const prevLangs: string[] = Array.isArray(existingMatch.languages) ? existingMatch.languages : [];
            if (!prevLangs.includes(langLabel)) {
              existingMatch.languages = pLang === 'ES' ? [langLabel, ...prevLangs] : [...prevLangs, langLabel];
            }
            continue;
          }

          const kPm = normalizeProviderSearchText(cleanPmTitle);
          if (kPm && seenNormTitles.has(kPm)) continue;
          if (kPm) seenNormTitles.add(kPm);

          combinedMovies.push({
            id: `prov-mov-${pm.providerId}-${pm.streamId}`,
            mediaType: 'movie',
            title: cleanPmTitle,
            originalTitle: cleanPmTitle,
            year: pm.year || 'HD',
            rating: pm.rating || '',
            overview: `Disponible en ${pQual.qualityLabel} (${langLabel}) · ${pm.categoryName}`,
            poster: pm.poster,
            backdrop: pm.poster,
            directPlaybackUrl: pm.playbackUrl,
            languages: [langLabel],
            platform: pm.providerName,
            is4k: pQual.tier === '4k',
            quality: pQual.qualityLabel,
          });
        }
      }
    }

    const mergedMovies = mergeAuthorizedVodCatalog(combinedMovies,authorizedPage.items);
    const hasMore = Boolean(
      warmPrimaryMovies.hasMore ||
        movidyData.hasMore ||
        gnulaData.hasMore ||
        tmdbData.hasMore ||
        authorizedPage.hasMore
    );
    const entry = {
      movies: mergedMovies,
      hasMore,
      ts: Date.now(),
    };
    if (mergedMovies.length > 0) {
      movieCatalogCache.set(mergedCacheKey, entry);
    }
    if (!isTestEnv && page <= 3 && mergedMovies.length > 0) {
      const ttlSec = query ? 15 * 60 : MOVIES_REDIS_TTL_SEC;
      void redisSetJson(redisCacheKey, entry, ttlSec).catch(() => {});
      // Async write-through into PostgreSQL master catalog so future searches hit PG directly
      if (query && page === 1) {
        const seenUpsertKeys = new Set<string>();
        const toPersist = mergedMovies
          .filter((m: any) => {
            const title = String(m?.title || '').trim();
            if (!title) return false;
            const k = m?.tmdbId ? `tmdb:${m.tmdbId}` : `title:${normalizeTitleForMatch(title)}`;
            if (seenUpsertKeys.has(k)) return false;
            seenUpsertKeys.add(k);
            return true;
          })
          .slice(0, 15);
        void (async () => {
          for (let idx = 0; idx < toPersist.length; idx += 1) {
            const m = toPersist[idx];
            await upsertMasterMovie({
              tmdbId: Number(m.tmdbId || 0) || null,
              title: String(m.title || '').trim(),
              originalTitle: String(m.originalTitle || m.title || '').trim(),
              year: parseInt(String(m.year || ''), 10) || null,
              rating: parseFloat(String(m.rating || '')) || undefined,
              overview: String(m.overview || ''),
              posterUrl: String(m.poster || '') || null,
              backdropUrl: String(m.backdrop || '') || null,
              languages: Array.isArray(m.languages) ? m.languages : ['ES'],
              popularity: 'popularity' in m ? Number(m.popularity || 0) || 0 : 0,
            }).catch(() => {});
            if ((idx + 1) % 5 === 0) {
              await yieldToEventLoop();
            }
          }
          await redisDel(REDIS_V1_KEYS.search(query)).catch(() => undefined);
        })();
      }
    }

    return { movies: mergedMovies, hasMore };
    })().finally(() => {
      if (inFlightMovieBuilds.get(mergedCacheKey) === coldBuildTask) {
        inFlightMovieBuilds.delete(mergedCacheKey);
      }
    });

    inFlightMovieBuilds.set(mergedCacheKey, coldBuildTask);

    const built = await coldBuildTask;
    sendCatalogJson(req, res, { success: true, movies: built.movies, hasMore: built.hasMore, page });
  } catch (err) {
    logger.error({ err }, 'Spanish movies catalog error');
    res.status(500).json({ success: false, movies: [], hasMore: false });
  }
}

export async function handleVestCatalogRequest(req: express.Request, res: express.Response) {
  try {
    const rawUrl = String(req.query.url || '').trim();
    const query = String(req.query.query || '').trim();
    const mediaType =
      req.query.mediaType === 'movie'
        ? 'movie'
        : req.query.mediaType === 'tv'
        ? 'tv'
        : 'all';

    if (rawUrl && isVestMirrorUrl(rawUrl)) {
      const detail = await fetchVestDetailPage(rawUrl);
      return res.json({
        success: Boolean(detail),
        detail,
        items: listVestCatalogEntries({ mediaType, query }),
      });
    }

    return res.json({
      success: true,
      items: listVestCatalogEntries({ mediaType, query }),
    });
  } catch {
    return res.status(500).json({ success: false, items: [] });
  }
}

export async function handleBingetrixCatalogRequest(req: express.Request, res: express.Response) {
  try {
    const query = String(req.query.query || '').trim();
    const provider = String(req.query.provider || 'all').toLowerCase().trim();
    const category = String(req.query.category || 'trending').toLowerCase();
    const sort = String(req.query.sort || '').toLowerCase();
    const page = Math.max(1, Math.min(100, parseInt(String(req.query.page || '1'), 10) || 1));

    if (query && page === 1 && provider === 'all') {
      const searchRes = await executeUniversalSearch({
        query,
        type: 'movie',
        lang: 'en',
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
        movies: searchRes.movies,
        hasMore: false,
        page,
        complete: searchRes.complete,
        degradedSources: searchRes.degradedSources,
      });
    }

    const data = await fetchTmdbMovieCatalog({
      lang: 'en-US',
      category,
      sort,
      page,
      query,
      provider,
    });

    const movies = [...data.movies];
    let hasMore = data.hasMore;

    if (movies.length === 0 && !query && (provider === 'all' || !STREAMING_PROVIDER_MAP[provider])) {
      const [mvFallback, gnFallback] = await Promise.all([
        raceWithTimerCleanup(
          scrapeMovidyCatalog({ category, page, query: '' }).catch(() => ({
            movies: [],
            hasMore: false,
          })),
          3200,
          { movies: [], hasMore: false }
        ),
        raceWithTimerCleanup(
          scrapeGnulaCatalog({ category, page, mediaType: 'movie' }).catch(() => ({
            items: [],
            hasMore: false,
          })),
          3200,
          { items: [], hasMore: false }
        ),
      ]);
      const seenFallback = new Set<string>();
      for (const mv of mvFallback.movies) {
        const key = (mv.movidyUrl || mv.title || '').toLowerCase();
        if (!key || seenFallback.has(key)) continue;
        seenFallback.add(key);
        movies.push(mv);
      }
      for (const gn of gnFallback.items) {
        const key = (gn.gnulaUrl || gn.title || '').toLowerCase();
        if (!key || seenFallback.has(key)) continue;
        seenFallback.add(key);
        movies.push({
          ...gn,
          poster: gn.poster
            ? gn.poster.startsWith('/api/img-proxy')
              ? gn.poster
              : `/api/img-proxy?url=${encodeURIComponent(gn.poster)}`
            : '',
          backdrop: gn.backdrop
            ? gn.backdrop.startsWith('/api/img-proxy')
              ? gn.backdrop
              : `/api/img-proxy?url=${encodeURIComponent(gn.backdrop)}`
            : '',
        });
      }
      hasMore = Boolean(mvFallback.hasMore || gnFallback.hasMore);
    }

    if (query) {
      const cleanBingQuery = correctCommonSearchTypos(query) || query;
      const indexedHits = searchIndexedCatalog(cleanBingQuery, { mediaType: 'all', limit: 16 });
      const topScore = movies.reduce(
        (mx, m) => Math.max(mx, scoreTitleRelevance(m.title, m.originalTitle, cleanBingQuery)),
        0
      );
      const topHasMovidy = Boolean(movies[0]?.movidyUrl);
      const shouldBlockBingetrixFallback = movies.length === 0 && indexedHits.length === 0;
      if (!shouldBlockBingetrixFallback && (topScore < 240 || !topHasMovidy)) {
        void liveOnDemandFallbackSearch(cleanBingQuery, 'all').catch(() => []);
      }
      const fallbackHits = shouldBlockBingetrixFallback
        ? await raceWithTimerCleanup(
            liveOnDemandFallbackSearch(cleanBingQuery, 'all').catch(() => []),
            2600,
            []
          )
        : [];

      const seenIds = new Set<string>(
        movies.map((m) => `${m.mediaType || 'movie'}:${m.tmdbId || m.id}`)
      );
      for (const extra of [...indexedHits, ...fallbackHits]) {
        const k = `${extra.mediaType}:${extra.tmdbId || extra.id}`;
        if (seenIds.has(k)) {
          const existing = movies.find((m) => `${m.mediaType || 'movie'}:${m.tmdbId || m.id}` === k);
          if (existing) {
            if (!existing.movidyUrl && extra.movidyUrl) existing.movidyUrl = extra.movidyUrl;
            if (!existing.gnulaUrl && extra.gnulaUrl) existing.gnulaUrl = extra.gnulaUrl;
            if (!existing.altTitle && extra.altTitle) existing.altTitle = extra.altTitle;
          }
          continue;
        }
        if (extra.movidyUrl && movies.some((m) => m.movidyUrl === extra.movidyUrl)) {
          continue;
        }
        seenIds.add(k);
        movies.push(extra);
      }

      movies.sort((a, b) => {
        const sA = scoreTitleRelevance(a.title, a.originalTitle, cleanBingQuery, { altTitle: a.altTitle });
        const sB = scoreTitleRelevance(b.title, b.originalTitle, cleanBingQuery, { altTitle: b.altTitle });
        const diff = sB - sA;
        if (Math.abs(diff) <= 35) {
          const aMov = a.movidyUrl ? 1 : 0;
          const bMov = b.movidyUrl ? 1 : 0;
          if (aMov !== bMov) return bMov - aMov;
        }
        return diff;
      });
    }

    sendCatalogJson(req, res, { success: true, movies, hasMore, page });
  } catch (err) {
    logger.error({ err }, 'Bingetrix catalog error');
    res.status(500).json({ success: false, movies: [], hasMore: false });
  }
}

export async function handleTvLanguagesRequest(req: express.Request, res: express.Response) {
  try {
    const cleanId = String(req.params.tmdbId || '').replace(/\D/g, '');
    const titleHint = String(req.query.title || '').trim();
    const origTitleHint = String(req.query.origTitle || '').trim();
    const gnulaUrlHint = String(req.query.gnulaUrl || '').trim();
    const movidyUrlHint = String(req.query.movidyUrl || '').trim();
    const rawYearHint = String(req.query.year || '').trim();
    const hasNumericTmdb = /^[1-9]\d{0,9}$/.test(cleanId);

    if (!hasNumericTmdb && !titleHint && !gnulaUrlHint && !movidyUrlHint) {
      return res.status(400).json({ success: false, availableLanguages: [] });
    }

    const seasonNum = Math.max(1, parseInt(String(req.query.season || '1'), 10) || 1);
    const episodeNum = Math.max(1, parseInt(String(req.query.episode || '1'), 10) || 1);
    const force = String(req.query.force || req.query.forceSpanish || '') === '1';
    const identityKey = hasNumericTmdb
      ? cleanId
      : (gnulaUrlHint || movidyUrlHint || titleHint || origTitleHint).toLowerCase().slice(0, 140);
    const cacheKey = `v2|${identityKey}:${seasonNum}:${episodeNum}`;

    const cached = !force ? tvLangProbeCache.get(cacheKey) : undefined;
    if (cached && cached.availableLanguages.length > 0 && Date.now() - cached.ts < 15 * 60 * 1000) {
      return res.json({ success: true, availableLanguages: cached.availableLanguages, cached: true });
    }

    if (!force && hasNumericTmdb) {
      const persistedTree = await loadPersistedVodOptionTree({
        mediaType: 'tv',
        tmdbId: cleanId,
        title: titleHint || origTitleHint || undefined,
        season: seasonNum,
        episode: episodeNum,
      }).catch(() => null);
      if (persistedTree && persistedTree.availableLanguages.length > 0) {
        tvLangProbeCache.set(cacheKey, {
          availableLanguages: persistedTree.availableLanguages,
          ts: Date.now(),
        });
        return res.json({
          success: true,
          availableLanguages: persistedTree.availableLanguages,
          sourceLayer: persistedTree.sourceLayer,
          optionCount: persistedTree.options.filter((o) => o.healthy && !o.quarantined).length,
          cached: true,
        });
      }
    }
    let hints = [titleHint, origTitleHint].filter(Boolean);
    let imdbId: string | null = null;
    let yearHint = /^(?:19|20)\d{2}$/.test(rawYearHint) ? rawYearHint : '';

    if (hasNumericTmdb && TMDB_API_KEY) {
      const showRes = await fetch(
        `https://api.themoviedb.org/3/tv/${cleanId}?api_key=${TMDB_API_KEY}&language=es-ES&append_to_response=external_ids,translations,alternative_titles`,
        { signal: AbortSignal.timeout(3500) }
      ).catch(() => null);
      if (showRes?.ok) {
        const showJson: any = await showRes.json();
        imdbId = showJson?.external_ids?.imdb_id || null;
        const firstAirDate = String(showJson?.first_air_date || '').trim();
        if (!yearHint) yearHint = firstAirDate.split('-')[0] || '';
        hints = Array.from(
          new Set([...hints, ...extractLocalizedTmdbTitleHints(showJson)].filter(Boolean))
        );
      }
    }

    const probedLanguages = await probeAvailableLanguages({
      tmdbId: hasNumericTmdb ? cleanId : '',
      imdbId,
      mediaType: 'tv',
      season: seasonNum,
      episode: episodeNum,
      titleHints: hints,
      movidyUrl: movidyUrlHint || undefined,
      gnulaUrl: gnulaUrlHint || undefined,
      yearHint: yearHint || undefined,
      force,
    });

    const availableLanguages: ('ES' | 'LAT' | 'VOSE' | 'EN')[] = probedLanguages;

    if (availableLanguages.length > 0) {
      tvLangProbeCache.set(cacheKey, { availableLanguages, ts: Date.now() });
    }
    res.json({ success: true, availableLanguages });
  } catch {
    res.json({ success: false, availableLanguages: [] });
  }
}

export { getCatalogRefreshStatus, runRefreshCycle };
