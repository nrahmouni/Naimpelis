/**
 * @module server/services/universalSearchService
 * @description Single authoritative progressive universal search engine across PostgreSQL,
 * indexed catalog, warm Xtream/IPTV providers, Vest mirrors, Authorized VOD catalog,
 * TMDB (multi-language, year-aware, IMDb/TMDB ID-aware, alias/typo-aware), Movidy,
 * Gnula, and live on-demand fallback.
 *
 * Design guarantees:
 * 1. Fast local sources NEVER short-circuit external catalog discovery.
 * 2. Slow external providers are never dropped just because PostgreSQL responded first.
 * 3. Incomplete/degraded searches (where any external source timed out or failed) are
 *    NEVER cached as definitive in L1 or Redis.
 * 4. Exact title, title+year, TMDB ID, and IMDb ID matches always rank first.
 * 5. Cross-source deduplication preserves every playback URL, language, quality, and
 *    clearly differentiates `playable` vs `resolvable` vs `catalog_only`.
 */

import { ENV } from '../config/env.ts';
import {
  searchMasterCatalog,
  upsertMasterMovie,
  upsertMasterSeries,
  type MasterChannelRecord,
  type MasterMovieRecord,
  type MasterSeriesRecord,
} from '../db/masterCatalogRepository.ts';
import { redisDel, redisGetJson, redisSetJson } from '../db/redisClient.ts';
import { scrapeGnulaCatalog } from '../extractors/gnulaHdExtractor.ts';
import { scrapeMovidyCatalog } from './movidyCatalogService.ts';
import {
  liveOnDemandFallbackSearch,
  searchIndexedCatalog,
  type IndexedCatalogEntry,
} from './catalogRefreshService.ts';
import {
  authorizedCatalogConfigKey,
  getAuthorizedVodCatalog,
  type VodCatalogItem,
} from './providers/authorizedVodCatalog.ts';
import {
  inferProviderQualityMeta,
  inferProviderTrackLang,
  searchWarmProviderCatalog,
} from './providers/xtreamMultiProviderService.ts';
import { REDIS_V1_KEYS } from './redisCatalogCache.ts';
import {
  buildSmartConcatQueryVariants,
  mapTmdbGenreLabels,
} from './tmdbCatalogHelpers.ts';
import { fetchTmdbJson } from './tmdbService.ts';
import { listVestCatalogEntries } from './vestMirrorService.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import { logger } from '../utils/logger.ts';
import {
  classifyCatalogAvailability,
  mergeAndRankUniversalItems,
  normalizeSearchText,
  parseUniversalSearchQuery,
  scoreUniversalCatalogItem,
  stripSearchTitleDecorations,
  type ParsedUniversalQuery,
  type UniversalSearchableItem,
} from '../../src/shared/universalSearch.ts';

export type UniversalSearchMediaScope = 'all' | 'movie' | 'tv' | 'live';
export type UniversalSearchPhase = 'fast' | 'full';

export type UniversalSourceName =
  | 'postgres'
  | 'indexed_catalog'
  | 'warm_providers'
  | 'vest'
  | 'tmdb'
  | 'authorized_vod'
  | 'movidy'
  | 'gnula'
  | 'live_fallback';

export type UniversalSourceOutcome = 'ok' | 'timeout' | 'error' | 'skipped';

export interface UniversalSourceStatusEntry {
  status: UniversalSourceOutcome;
  itemsFound: number;
  durationMs: number;
}

export interface UniversalSearchLiveHit {
  id: string;
  name: string;
  dial?: number;
  network?: string;
  category?: string;
  logoUrl?: string;
  playbackUrl?: string;
  providerId?: string;
  providerName?: string;
}

export interface UniversalSearchResult {
  query: string;
  parsed: ParsedUniversalQuery;
  phase: UniversalSearchPhase;
  complete: boolean;
  cacheable: boolean;
  degradedSources: UniversalSourceName[];
  pendingSources: UniversalSourceName[];
  sourceStatus: Partial<Record<UniversalSourceName, UniversalSourceStatusEntry>>;
  movies: UniversalSearchableItem[];
  series: UniversalSearchableItem[];
  live: UniversalSearchLiveHit[];
  total: number;
  elapsedMs: number;
  cached?: boolean;
}

export interface UniversalSearchBatchEvent {
  phase: UniversalSearchPhase;
  source: UniversalSourceName | 'local_fast' | 'merged_final';
  complete: boolean;
  degradedSources: UniversalSourceName[];
  pendingSources: UniversalSourceName[];
  movies: UniversalSearchableItem[];
  series: UniversalSearchableItem[];
  live: UniversalSearchLiveHit[];
  elapsedMs: number;
}

export interface UniversalSearchOptions {
  query: string;
  type?: UniversalSearchMediaScope;
  lang?: 'es' | 'en';
  phase?: UniversalSearchPhase;
  limit?: number;
  prefer4k?: boolean;
  bypassCache?: boolean;
  onBatch?: (batch: UniversalSearchBatchEvent) => void;
  deps?: Partial<UniversalSearchDependencies>;
}

export interface SourceFetchOutcome {
  movies: UniversalSearchableItem[];
  series: UniversalSearchableItem[];
  live?: UniversalSearchLiveHit[];
  status: UniversalSourceOutcome;
}

export interface UniversalSearchDependencies {
  searchLocalPg: (parsed: ParsedUniversalQuery, limit: number) => Promise<SourceFetchOutcome>;
  searchLocalIndex: (parsed: ParsedUniversalQuery, type: UniversalSearchMediaScope, limit: number) => Promise<SourceFetchOutcome>;
  searchWarmProviders: (parsed: ParsedUniversalQuery, type: UniversalSearchMediaScope, limit: number) => Promise<SourceFetchOutcome>;
  searchVest: (parsed: ParsedUniversalQuery, type: UniversalSearchMediaScope) => Promise<SourceFetchOutcome>;
  searchTmdb: (parsed: ParsedUniversalQuery, type: UniversalSearchMediaScope, lang: 'es-ES' | 'en-US') => Promise<SourceFetchOutcome>;
  searchAuthorizedVod: (parsed: ParsedUniversalQuery, type: UniversalSearchMediaScope, lang: 'es-ES' | 'en-US') => Promise<SourceFetchOutcome>;
  searchMovidy: (parsed: ParsedUniversalQuery, type: UniversalSearchMediaScope) => Promise<SourceFetchOutcome>;
  searchGnula: (parsed: ParsedUniversalQuery, type: UniversalSearchMediaScope) => Promise<SourceFetchOutcome>;
  searchLiveFallback: (parsed: ParsedUniversalQuery, type: UniversalSearchMediaScope) => Promise<SourceFetchOutcome>;
  persistDiscovered?: (movies: UniversalSearchableItem[], series: UniversalSearchableItem[], query: string) => void;
}

const COMPLETE_CACHE_TTL_MS = 5 * 60 * 1000;
const COMPLETE_REDIS_TTL_SEC = 10 * 60;
const MAX_CONCURRENT_EXTERNAL_FANOUTS = 16;

const completeSearchCache = new LruTtlCache<string, { result: UniversalSearchResult; ts: number }>(
  300,
  COMPLETE_CACHE_TTL_MS
);
const inFlightFullSearches = new Map<string, Promise<UniversalSearchResult>>();
let activeExternalFanouts = 0;

export function clearUniversalSearchCache(): void {
  completeSearchCache.clear();
  inFlightFullSearches.clear();
}

const LANG_DISPLAY_MAP: Record<string, string> = {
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

function withTimedOutcome(
  promise: Promise<SourceFetchOutcome>,
  timeoutMs: number
): Promise<SourceFetchOutcome & { durationMs: number }> {
  const startedAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | null = null;
  return Promise.race([
    promise
      .then((res) => ({ ...res, durationMs: Date.now() - startedAt }))
      .catch((): SourceFetchOutcome & { durationMs: number } => ({
        movies: [],
        series: [],
        live: [],
        status: 'error',
        durationMs: Date.now() - startedAt,
      })),
    new Promise<SourceFetchOutcome & { durationMs: number }>((resolve) => {
      timer = setTimeout(() => {
        resolve({
          movies: [],
          series: [],
          live: [],
          status: 'timeout',
          durationMs: Date.now() - startedAt,
        });
      }, timeoutMs);
      timer.unref?.();
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function mapPgMovieToUniversal(m: MasterMovieRecord): UniversalSearchableItem {
  const meta = m.metadata || {};
  const movidyUrl = typeof meta.movidyUrl === 'string' ? meta.movidyUrl : undefined;
  const gnulaUrl = typeof meta.gnulaUrl === 'string' ? meta.gnulaUrl : undefined;
  const vestUrl = typeof meta.vestUrl === 'string' ? meta.vestUrl : undefined;
  const directPlaybackUrl = typeof meta.directPlaybackUrl === 'string' ? meta.directPlaybackUrl : undefined;
  const altTitle = typeof meta.altTitle === 'string' ? meta.altTitle : undefined;
  const imdbId = typeof meta.imdbId === 'string' ? meta.imdbId : undefined;
  const item: UniversalSearchableItem = {
    id: m.tmdbId ? `es-all-movie-${m.tmdbId}` : m.id,
    tmdbId: m.tmdbId ?? undefined,
    imdbId,
    mediaType: 'movie',
    title: m.title,
    originalTitle: m.originalTitle || m.title,
    altTitle,
    year: m.year ? String(m.year) : '',
    rating: m.rating > 0 ? m.rating.toFixed(1) : '',
    overview: m.overview || '',
    poster: m.posterUrl || '',
    backdrop: m.backdropUrl || m.posterUrl || '',
    movidyUrl,
    gnulaUrl,
    seriesMetroUrl: typeof meta.seriesMetroUrl === 'string' ? meta.seriesMetroUrl : undefined,
    bingetrixUrl: typeof meta.bingetrixUrl === 'string' ? meta.bingetrixUrl : undefined,
    vestUrl,
    directPlaybackUrl,
    genres: m.genres,
    languages: m.languages.length > 0 ? m.languages : [],
    popularity: m.popularity || 0,
    catalogSources: ['postgres'],
  };
  return { ...item, ...classifyCatalogAvailability(item) };
}

function mapPgSeriesToUniversal(s: MasterSeriesRecord): UniversalSearchableItem {
  const meta = s.metadata || {};
  const movidyUrl = typeof meta.movidyUrl === 'string' ? meta.movidyUrl : undefined;
  const gnulaUrl = typeof meta.gnulaUrl === 'string' ? meta.gnulaUrl : undefined;
  const vestUrl = typeof meta.vestUrl === 'string' ? meta.vestUrl : undefined;
  const altTitle = typeof meta.altTitle === 'string' ? meta.altTitle : undefined;
  const imdbId = typeof meta.imdbId === 'string' ? meta.imdbId : undefined;
  const item: UniversalSearchableItem = {
    id: s.tmdbId ? `tv-es-ES-all-${s.tmdbId}` : s.id,
    tmdbId: s.tmdbId ?? undefined,
    imdbId,
    mediaType: 'tv',
    title: s.title,
    originalTitle: s.originalTitle || s.title,
    altTitle,
    year: s.year ? String(s.year) : 'TV',
    rating: s.rating > 0 ? s.rating.toFixed(1) : '',
    overview: s.overview || '',
    poster: s.posterUrl || '',
    backdrop: s.backdropUrl || s.posterUrl || '',
    movidyUrl,
    gnulaUrl,
    seriesMetroUrl: typeof meta.seriesMetroUrl === 'string' ? meta.seriesMetroUrl : undefined,
    bingetrixUrl: typeof meta.bingetrixUrl === 'string' ? meta.bingetrixUrl : undefined,
    vestUrl,
    genres: s.genres,
    languages: s.languages.length > 0 ? s.languages : [],
    popularity: s.popularity || 0,
    catalogSources: ['postgres'],
  };
  return { ...item, ...classifyCatalogAvailability(item) };
}

function mapPgChannelToLive(c: MasterChannelRecord): UniversalSearchLiveHit {
  return {
    id: c.id,
    name: c.name,
    dial: c.dial,
    network: c.network,
    category: c.category,
    logoUrl: c.logoUrl || undefined,
  };
}

function mapIndexedEntryToUniversal(e: IndexedCatalogEntry): UniversalSearchableItem {
  const item: UniversalSearchableItem = {
    id: e.id,
    tmdbId: e.tmdbId,
    mediaType: e.mediaType,
    title: e.title,
    originalTitle: e.originalTitle || e.title,
    altTitle: e.altTitle,
    year: e.year || (e.mediaType === 'tv' ? 'TV' : ''),
    releaseDate: e.releaseDate,
    rating: e.rating || '',
    overview: e.overview || '',
    poster: e.poster || '',
    backdrop: e.backdrop || e.poster || '',
    movidyUrl: e.movidyUrl,
    gnulaUrl: e.gnulaUrl,
    seriesMetroUrl: e.seriesMetroUrl,
    vestUrl: e.vestUrl,
    bingetrixUrl: e.bingetrixUrl,
    languages: Array.isArray(e.languages) && e.languages.length > 0 ? e.languages : [],
    popularity: e.popularity,
    voteCount: e.voteCount,
    catalogSources: ['indexed_catalog', ...(Array.isArray(e.sources) ? e.sources : [])],
  };
  return { ...item, ...classifyCatalogAvailability(item) };
}

function mapAuthorizedVodToUniversal(v: VodCatalogItem): UniversalSearchableItem {
  const item: UniversalSearchableItem = {
    id: v.id,
    tmdbId: v.tmdbId,
    mediaType: v.mediaType,
    title: v.title,
    originalTitle: v.originalTitle || v.title,
    year: v.year || (v.mediaType === 'tv' ? 'TV' : ''),
    rating: v.rating || '',
    overview: v.overview || '',
    poster: v.poster || '',
    backdrop: v.backdrop || v.poster || '',
    languages: v.languages.length > 0 ? v.languages : [],
    platform: v.platform || 'Proveedor VOD autorizado',
    catalogSources: ['authorized-vod'],
  };
  return { ...item, ...classifyCatalogAvailability(item) };
}

interface TmdbRawSearchRow {
  id?: number;
  media_type?: string;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  genre_ids?: number[];
  genres?: Array<{ id?: number; name?: string }>;
  original_language?: string;
  imdb_id?: string | null;
  external_ids?: { imdb_id?: string | null };
  alternative_titles?: {
    titles?: Array<{ title?: string; iso_3166_1?: string }>;
    results?: Array<{ title?: string; iso_3166_1?: string }>;
  };
  number_of_seasons?: number;
}

function mapTmdbRowToUniversal(
  row: TmdbRawSearchRow,
  mediaType: 'movie' | 'tv',
  lang: 'es-ES' | 'en-US'
): UniversalSearchableItem | null {
  const tmdbId = Number(row.id || 0);
  if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) return null;
  const title = String(
    (mediaType === 'tv' ? row.name : row.title) ||
      row.title ||
      row.name ||
      row.original_title ||
      row.original_name ||
      ''
  ).trim();
  if (!title) return null;
  const originalTitle = String(
    (mediaType === 'tv' ? row.original_name : row.original_title) ||
      row.original_title ||
      row.original_name ||
      title
  ).trim();
  const releaseDate = String(
    (mediaType === 'tv' ? row.first_air_date : row.release_date) || ''
  ).trim();
  const year = releaseDate ? releaseDate.split('-')[0] : mediaType === 'tv' ? 'TV' : '';
  const imdbId =
    (typeof row.imdb_id === 'string' && row.imdb_id.trim()) ||
    (typeof row.external_ids?.imdb_id === 'string' && row.external_ids.imdb_id.trim()) ||
    undefined;

  const altRows =
    row.alternative_titles?.titles || row.alternative_titles?.results || [];
  const alternativeTitles = Array.from(
    new Set(
      altRows
        .map((a) => String(a?.title || '').trim())
        .filter((t) => t.length >= 2 && t.length <= 160)
    )
  ).slice(0, 10);

  const poster = row.poster_path ? `https://image.tmdb.org/t/p/w500${row.poster_path}` : '';
  const backdrop = row.backdrop_path ? `https://image.tmdb.org/t/p/w1280${row.backdrop_path}` : '';

  const item: UniversalSearchableItem = {
    id: mediaType === 'tv' ? `tv-${lang}-all-${tmdbId}` : `es-all-movie-${tmdbId}`,
    tmdbId,
    imdbId,
    mediaType,
    title,
    originalTitle,
    alternativeTitles: alternativeTitles.length > 0 ? alternativeTitles : undefined,
    year,
    releaseDate: releaseDate || undefined,
    rating: row.vote_average ? Number(row.vote_average).toFixed(1) : '',
    overview: row.overview || '',
    poster,
    backdrop: backdrop || poster,
    genres: mapTmdbGenreLabels(row, lang),
    languages: [],
    seasonsCount: typeof row.number_of_seasons === 'number' ? row.number_of_seasons : undefined,
    popularity: Number(row.popularity || 0),
    voteCount: Number(row.vote_count || 0),
    catalogSources: ['tmdb'],
  };

  return { ...item, ...classifyCatalogAvailability(item) };
}

function createDefaultDependencies(): UniversalSearchDependencies {
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

  return {
    async searchLocalPg(parsed, limit) {
      if (isTestEnv) {
        return { movies: [], series: [], live: [], status: 'skipped' };
      }
      try {
        const queriesToTry = Array.from(
          new Set(
            [
              parsed.cleanQuery,
              parsed.correctedQuery !== parsed.cleanQuery ? parsed.correctedQuery : '',
              ...parsed.aliases.slice(0, 2),
              parsed.tmdbId ? String(parsed.tmdbId) : '',
              parsed.imdbId || '',
            ].filter((q) => q.length >= 2)
          )
        ).slice(0, 3);

        const responses = await Promise.all(
          queriesToTry.map((q) => searchMasterCatalog(q, limit).catch(() => null))
        );
        const movies: UniversalSearchableItem[] = [];
        const series: UniversalSearchableItem[] = [];
        const live: UniversalSearchLiveHit[] = [];
        let anyOk = false;
        for (const r of responses) {
          if (!r) continue;
          anyOk = true;
          movies.push(...r.movies.map(mapPgMovieToUniversal));
          series.push(...r.series.map(mapPgSeriesToUniversal));
          live.push(...r.channels.map(mapPgChannelToLive));
        }
        return { movies, series, live, status: anyOk ? 'ok' : 'error' };
      } catch {
        return { movies: [], series: [], live: [], status: 'error' };
      }
    },

    async searchLocalIndex(parsed, type, limit) {
      if (type === 'live') {
        return { movies: [], series: [], status: 'skipped' };
      }
      try {
        const mediaScope = type === 'movie' ? 'movie' : type === 'tv' ? 'tv' : 'all';
        const queriesToTry = Array.from(
          new Set(
            [
              parsed.cleanQuery,
              parsed.correctedQuery !== parsed.cleanQuery ? parsed.correctedQuery : '',
              ...parsed.aliases.slice(0, 2),
            ].filter((q) => q.length >= 2)
          )
        );
        const movies: UniversalSearchableItem[] = [];
        const series: UniversalSearchableItem[] = [];
        for (const q of queriesToTry) {
          const hits = searchIndexedCatalog(q, { mediaType: mediaScope, limit });
          for (const h of hits) {
            const mapped = mapIndexedEntryToUniversal(h);
            if (mapped.mediaType === 'tv') series.push(mapped);
            else movies.push(mapped);
          }
        }
        return { movies, series, status: 'ok' };
      } catch {
        return { movies: [], series: [], status: 'error' };
      }
    },

    async searchWarmProviders(parsed, type, limit) {
      try {
        const kind =
          type === 'movie'
            ? 'movie'
            : type === 'tv'
            ? 'series'
            : type === 'live'
            ? 'live'
            : 'all';
        const queriesToTry = Array.from(
          new Set(
            [
              parsed.cleanQuery,
              parsed.correctedQuery !== parsed.cleanQuery ? parsed.correctedQuery : '',
              ...parsed.aliases.slice(0, 2),
            ].filter((q) => q.length >= 2)
          )
        );

        const movies: UniversalSearchableItem[] = [];
        const series: UniversalSearchableItem[] = [];
        const live: UniversalSearchLiveHit[] = [];

        for (const q of queriesToTry) {
          const warm = searchWarmProviderCatalog(q, kind, Math.max(limit, 36));
          for (const pm of warm.movies) {
            const cleanTitle = stripSearchTitleDecorations(pm.name) || pm.name;
            const extractedYear =
              (pm.year && /^(?:19|20)\d{2}$/.test(String(pm.year).trim())
                ? String(pm.year).trim()
                : '') ||
              (pm.name.match(/(?:^|[\s.((\[-])((?:19|20)\d{2})(?:$|[\s.)\]-])/)?.[1] ?? '');
            const pLang = inferProviderTrackLang(pm.categoryName, pm.name);
            const pQual = inferProviderQualityMeta(pm.name, pm.categoryName);
            const langLabel = LANG_DISPLAY_MAP[pLang] || pLang;
            const item: UniversalSearchableItem = {
              id: `prov-vod-${pm.providerId}-${pm.streamId}`,
              mediaType: 'movie',
              title: cleanTitle,
              originalTitle: cleanTitle,
              year: extractedYear || pm.year || 'HD',
              rating: pm.rating || '',
              overview: `${pm.providerName} · ${pm.categoryName}`,
              poster: pm.poster || '',
              backdrop: pm.poster || '',
              directPlaybackUrl: pm.playbackUrl,
              languages: [langLabel],
              platform: pm.providerName,
              sourceTag: pm.providerName,
              is4k: pQual.tier === '4k',
              quality: pQual.qualityLabel,
              catalogSources: ['warm_providers', pm.providerId],
              playableSources: [`provider:${pm.providerId}`],
              availabilityStatus: 'playable',
            };
            movies.push(item);
          }

          for (const ps of warm.series) {
            const cleanTitle = stripSearchTitleDecorations(ps.name) || ps.name;
            const extractedYear =
              (ps.year && /^(?:19|20)\d{2}$/.test(String(ps.year).trim())
                ? String(ps.year).trim()
                : '') ||
              (ps.name.match(/(?:^|[\s.((\[-])((?:19|20)\d{2})(?:$|[\s.)\]-])/)?.[1] ?? '');
            const pLang = inferProviderTrackLang(ps.categoryName, ps.name);
            const pQual = inferProviderQualityMeta(ps.name, ps.categoryName);
            const langLabel = LANG_DISPLAY_MAP[pLang] || pLang;
            const item: UniversalSearchableItem = {
              id: `prov-tv-${ps.providerId}-${ps.seriesId}`,
              mediaType: 'tv',
              title: cleanTitle,
              originalTitle: cleanTitle,
              year: extractedYear || ps.year || 'TV',
              rating: ps.rating || '',
              overview: ps.plot || `${ps.providerName} · ${ps.categoryName}`,
              poster: ps.poster || '',
              backdrop: ps.poster || '',
              xtreamProviderId: ps.providerId,
              xtreamSeriesId: ps.seriesId,
              languages: [langLabel],
              platform: ps.providerName,
              sourceTag: ps.providerName,
              is4k: pQual.tier === '4k',
              quality: pQual.qualityLabel,
              catalogSources: ['warm_providers', ps.providerId],
              availabilityStatus: 'resolvable',
            };
            series.push(item);
          }

          for (const pl of warm.live) {
            live.push({
              id: pl.id,
              name: pl.name,
              category: pl.categoryName,
              logoUrl: pl.logo || undefined,
              playbackUrl: pl.playbackUrl,
              providerId: pl.providerId,
              providerName: pl.providerName,
            });
          }
        }

        return { movies, series, live, status: 'ok' };
      } catch {
        return { movies: [], series: [], live: [], status: 'error' };
      }
    },

    async searchVest(parsed, type) {
      if (type === 'live') return { movies: [], series: [], status: 'skipped' };
      try {
        const mediaType = type === 'movie' ? 'movie' : type === 'tv' ? 'tv' : 'all';
        const entries = listVestCatalogEntries({ mediaType, query: parsed.cleanQuery });
        const movies: UniversalSearchableItem[] = [];
        const series: UniversalSearchableItem[] = [];
        for (const e of entries) {
          const mapped: UniversalSearchableItem = {
            id: e.id,
            tmdbId: e.tmdbId,
            mediaType: e.mediaType,
            title: e.title,
            originalTitle: e.originalTitle || e.title,
            year: e.year || (e.mediaType === 'tv' ? 'TV' : ''),
            rating: e.rating || '',
            overview: e.overview || '',
            poster: e.poster || '',
            backdrop: e.backdrop || e.poster || '',
            vestUrl: e.vestUrl,
            languages: Array.isArray(e.languages) && e.languages.length > 0 ? e.languages : [],
            catalogSources: ['vest'],
          };
          const classified = { ...mapped, ...classifyCatalogAvailability(mapped) };
          if (classified.mediaType === 'tv') series.push(classified);
          else movies.push(classified);
        }
        return { movies, series, status: 'ok' };
      } catch {
        return { movies: [], series: [], status: 'error' };
      }
    },

    async searchTmdb(parsed, type, lang) {
      if (type === 'live') return { movies: [], series: [], status: 'skipped' };
      if (!ENV.tmdbApiKey) {
        return { movies: [], series: [], status: 'skipped' };
      }

      const wantMovies = type === 'all' || type === 'movie';
      const wantSeries = type === 'all' || type === 'tv';
      const movies: UniversalSearchableItem[] = [];
      const series: UniversalSearchableItem[] = [];
      let anySuccess = false;

      const secondaryLang: 'es-ES' | 'en-US' = lang === 'es-ES' ? 'en-US' : 'es-ES';

      // 1. Direct IMDb ID lookup (/find/tt1637688?external_source=imdb_id)
      if (parsed.imdbId) {
        const findResponses = await Promise.all(
          [lang, secondaryLang].map((l) =>
            fetchTmdbJson<{
              movie_results?: TmdbRawSearchRow[];
              tv_results?: TmdbRawSearchRow[];
            }>(`/find/${encodeURIComponent(parsed.imdbId || '')}`, {
              external_source: 'imdb_id',
              language: l,
            })
              .then((json) => ({ json, l }))
              .catch(() => null)
          )
        );
        for (const res of findResponses) {
          if (!res?.json) continue;
          anySuccess = true;
          if (wantMovies && Array.isArray(res.json.movie_results)) {
            for (const row of res.json.movie_results) {
              const mapped = mapTmdbRowToUniversal({ ...row, imdb_id: parsed.imdbId }, 'movie', res.l);
              if (mapped) movies.push(mapped);
            }
          }
          if (wantSeries && Array.isArray(res.json.tv_results)) {
            for (const row of res.json.tv_results) {
              const mapped = mapTmdbRowToUniversal({ ...row, imdb_id: parsed.imdbId }, 'tv', res.l);
              if (mapped) series.push(mapped);
            }
          }
        }
      }

      // 2. Direct TMDB ID lookup (/movie/{id}, /tv/{id}) with alternative_titles + external_ids
      if (parsed.tmdbId) {
        const tasks: Array<Promise<void>> = [];
        if (wantMovies) {
          for (const l of [lang, secondaryLang] as const) {
            tasks.push(
              fetchTmdbJson<TmdbRawSearchRow>(`/movie/${parsed.tmdbId}`, {
                language: l,
                append_to_response: 'alternative_titles,external_ids',
              })
                .then((row) => {
                  if (!row?.id) return;
                  anySuccess = true;
                  const mapped = mapTmdbRowToUniversal(row, 'movie', l);
                  if (mapped) movies.push(mapped);
                })
                .catch(() => undefined)
            );
          }
        }
        if (wantSeries) {
          for (const l of [lang, secondaryLang] as const) {
            tasks.push(
              fetchTmdbJson<TmdbRawSearchRow>(`/tv/${parsed.tmdbId}`, {
                language: l,
                append_to_response: 'alternative_titles,external_ids',
              })
                .then((row) => {
                  if (!row?.id) return;
                  anySuccess = true;
                  const mapped = mapTmdbRowToUniversal(row, 'tv', l);
                  if (mapped) series.push(mapped);
                })
                .catch(() => undefined)
            );
          }
        }
        await Promise.all(tasks);
      }

      // 3. Text search (clean query + explicit year param + no-year fallback + typo/alias variants)
      const primaryQuery = parsed.correctedQuery || parsed.cleanQuery;
      if (primaryQuery.length >= 2) {
        const tmdbTasks: Array<Promise<void>> = [];

        const runTmdbQuery = (
          endpoint: '/search/movie' | '/search/tv',
          mediaType: 'movie' | 'tv',
          searchLang: 'es-ES' | 'en-US',
          qText: string,
          yearFilter?: number | null
        ) => {
          const params: Record<string, string | number | boolean> = {
            language: searchLang,
            query: qText,
            page: 1,
            include_adult: false,
          };
          if (yearFilter) {
            if (mediaType === 'movie') params.year = yearFilter;
            else params.first_air_date_year = yearFilter;
          }
          tmdbTasks.push(
            fetchTmdbJson<{ results?: TmdbRawSearchRow[] }>(endpoint, params, 5 * 60 * 1000)
              .then((json) => {
                if (!json) return;
                anySuccess = true;
                const rows = Array.isArray(json.results) ? json.results : [];
                for (const row of rows) {
                  const mapped = mapTmdbRowToUniversal(row, mediaType, searchLang);
                  if (!mapped) continue;
                  if (mediaType === 'tv') series.push(mapped);
                  else movies.push(mapped);
                }
              })
              .catch(() => undefined)
          );
        };

        if (wantMovies) {
          runTmdbQuery('/search/movie', 'movie', lang, primaryQuery, parsed.explicitYear);
          runTmdbQuery('/search/movie', 'movie', secondaryLang, primaryQuery, parsed.explicitYear);
          if (parsed.explicitYear) {
            // Also search without strict year filter in case regional release year differs by ±1
            runTmdbQuery('/search/movie', 'movie', lang, primaryQuery, null);
          }
        }
        if (wantSeries) {
          runTmdbQuery('/search/tv', 'tv', lang, primaryQuery, parsed.explicitYear);
          runTmdbQuery('/search/tv', 'tv', secondaryLang, primaryQuery, parsed.explicitYear);
          if (parsed.explicitYear) {
            runTmdbQuery('/search/tv', 'tv', lang, primaryQuery, null);
          }
        }

        // Include top alias or concat-split variant (e.g. "Intime" -> "In Time", "El precio del mañana" -> "In Time")
        const secondaryTerms = Array.from(
          new Set([
            ...parsed.aliases.slice(0, 2),
            ...buildSmartConcatQueryVariants(parsed.cleanQuery).slice(0, 1),
          ])
        ).filter((t) => normalizeSearchText(t) !== normalizeSearchText(primaryQuery));

        for (const altQ of secondaryTerms.slice(0, 2)) {
          if (wantMovies) runTmdbQuery('/search/movie', 'movie', lang, altQ, parsed.explicitYear);
          if (wantSeries) runTmdbQuery('/search/tv', 'tv', lang, altQ, parsed.explicitYear);
        }

        await Promise.all(tmdbTasks);
      }

      return {
        movies,
        series,
        status: anySuccess ? 'ok' : 'error',
      };
    },

    async searchAuthorizedVod(parsed, type, lang) {
      if (type === 'live') return { movies: [], series: [], status: 'skipped' };
      if (authorizedCatalogConfigKey() === 'off' || isTestEnv) {
        return { movies: [], series: [], status: 'skipped' };
      }
      const q = parsed.correctedQuery || parsed.cleanQuery;
      if (q.length < 2) return { movies: [], series: [], status: 'skipped' };

      const movies: UniversalSearchableItem[] = [];
      const series: UniversalSearchableItem[] = [];
      try {
        const tasks: Array<Promise<void>> = [];
        if (type === 'all' || type === 'movie') {
          tasks.push(
            getAuthorizedVodCatalog({
              mediaType: 'movie',
              query: q,
              category: 'trending',
              sort: '',
              page: 1,
              language: lang,
            }).then((res) => {
              movies.push(...res.items.map(mapAuthorizedVodToUniversal));
            })
          );
        }
        if (type === 'all' || type === 'tv') {
          tasks.push(
            getAuthorizedVodCatalog({
              mediaType: 'tv',
              query: q,
              category: 'trending',
              sort: '',
              page: 1,
              language: lang,
            }).then((res) => {
              series.push(...res.items.map(mapAuthorizedVodToUniversal));
            })
          );
        }
        await Promise.all(tasks);
        return { movies, series, status: 'ok' };
      } catch {
        return { movies: [], series: [], status: 'error' };
      }
    },

    async searchMovidy(parsed, type) {
      if (type === 'live' || isTestEnv) return { movies: [], series: [], status: 'skipped' };
      const q = parsed.correctedQuery || parsed.cleanQuery;
      if (q.length < 2) return { movies: [], series: [], status: 'skipped' };

      try {
        const queryCandidates = Array.from(
          new Set([q, ...parsed.aliases.slice(0, 1)].filter((s) => s.length >= 2))
        );
        const pages = await Promise.all(
          queryCandidates.map((cand) =>
            scrapeMovidyCatalog({ category: 'all', page: 1, query: cand }).catch(() => null)
          )
        );
        const movies: UniversalSearchableItem[] = [];
        const series: UniversalSearchableItem[] = [];
        let anyOk = false;
        for (const p of pages) {
          if (!p) continue;
          anyOk = true;
          for (const item of p.movies) {
            const mapped: UniversalSearchableItem = {
              id: item.id,
              mediaType: String(item.mediaType || '') === 'tv' ? 'tv' : 'movie',
              title: item.title,
              originalTitle: item.originalTitle || item.title,
              altTitle: item.altTitle,
              year: item.year || '',
              rating: item.rating || '',
              overview: item.overview || '',
              poster: item.poster || '',
              backdrop: item.backdrop || item.poster || '',
              movidyUrl: item.movidyUrl,
              languages: item.languages.length > 0 ? item.languages : [],
              catalogSources: ['movidy'],
            };
            if (mapped.mediaType === 'tv') {
              if (type === 'all' || type === 'tv') series.push(mapped);
            } else if (type === 'all' || type === 'movie') {
              movies.push(mapped);
            }
          }
        }
        return { movies, series, status: anyOk ? 'ok' : 'error' };
      } catch {
        return { movies: [], series: [], status: 'error' };
      }
    },

    async searchGnula(parsed, type) {
      if (type === 'live' || isTestEnv) return { movies: [], series: [], status: 'skipped' };
      const q = parsed.correctedQuery || parsed.cleanQuery;
      if (q.length < 2) return { movies: [], series: [], status: 'skipped' };

      try {
        const mediaType = type === 'movie' ? 'movie' : type === 'tv' ? 'tv' : 'all';
        const res = await scrapeGnulaCatalog({ query: q, mediaType });
        const movies: UniversalSearchableItem[] = [];
        const series: UniversalSearchableItem[] = [];
        for (const item of res.items) {
          const mapped: UniversalSearchableItem = {
            id: item.id,
            mediaType: item.mediaType,
            title: item.title,
            originalTitle: item.originalTitle || item.title,
            year: item.year || '',
            rating: item.rating || '',
            overview: item.overview || '',
            poster: item.poster || '',
            backdrop: item.backdrop || item.poster || '',
            gnulaUrl: item.gnulaUrl,
            languages: Array.isArray(item.languages) && item.languages.length > 0 ? item.languages : [],
            catalogSources: ['gnula'],
          };
          if (mapped.mediaType === 'tv') series.push(mapped);
          else movies.push(mapped);
        }
        return { movies, series, status: 'ok' };
      } catch {
        return { movies: [], series: [], status: 'error' };
      }
    },

    async searchLiveFallback(parsed, type) {
      if (type === 'live' || isTestEnv) return { movies: [], series: [], status: 'skipped' };
      const q = parsed.correctedQuery || parsed.cleanQuery;
      if (q.length < 2) return { movies: [], series: [], status: 'skipped' };
      try {
        const wantMedia = type === 'movie' ? 'movie' : type === 'tv' ? 'tv' : 'all';
        const entries = await liveOnDemandFallbackSearch(q, wantMedia);
        const movies: UniversalSearchableItem[] = [];
        const series: UniversalSearchableItem[] = [];
        for (const e of entries) {
          const mapped = mapIndexedEntryToUniversal(e);
          if (mapped.mediaType === 'tv') series.push(mapped);
          else movies.push(mapped);
        }
        return { movies, series, status: 'ok' };
      } catch {
        return { movies: [], series: [], status: 'error' };
      }
    },

    persistDiscovered(movies, series, query) {
      if (isTestEnv) return;
      void (async () => {
        for (const m of movies.slice(0, 12)) {
          if (!m.title || (!m.tmdbId && !m.movidyUrl && !m.gnulaUrl)) continue;
          const yr = Number.parseInt(m.year || '', 10);
          await upsertMasterMovie({
            tmdbId: m.tmdbId ?? null,
            title: m.title,
            originalTitle: m.originalTitle || m.title,
            year: Number.isFinite(yr) && yr > 1900 ? yr : null,
            rating: Number.parseFloat(m.rating || '') || undefined,
            overview: m.overview || '',
            posterUrl: m.poster || null,
            backdropUrl: m.backdrop || null,
            languages: m.languages.length > 0 ? m.languages : [],
            popularity: m.popularity || 0,
            metadata: {
              ...(m.movidyUrl ? { movidyUrl: m.movidyUrl } : {}),
              ...(m.gnulaUrl ? { gnulaUrl: m.gnulaUrl } : {}),
              ...(m.vestUrl ? { vestUrl: m.vestUrl } : {}),
              ...(m.altTitle ? { altTitle: m.altTitle } : {}),
              ...(m.imdbId ? { imdbId: m.imdbId } : {}),
            },
          }).catch(() => undefined);
        }
        for (const s of series.slice(0, 12)) {
          if (!s.title || (!s.tmdbId && !s.movidyUrl && !s.gnulaUrl)) continue;
          const yr = Number.parseInt(s.year || '', 10);
          await upsertMasterSeries({
            tmdbId: s.tmdbId ?? null,
            title: s.title,
            originalTitle: s.originalTitle || s.title,
            year: Number.isFinite(yr) && yr > 1900 ? yr : null,
            rating: Number.parseFloat(s.rating || '') || undefined,
            overview: s.overview || '',
            posterUrl: s.poster || null,
            backdropUrl: s.backdrop || null,
            languages: s.languages.length > 0 ? s.languages : [],
            popularity: s.popularity || 0,
            metadata: {
              ...(s.movidyUrl ? { movidyUrl: s.movidyUrl } : {}),
              ...(s.gnulaUrl ? { gnulaUrl: s.gnulaUrl } : {}),
              ...(s.vestUrl ? { vestUrl: s.vestUrl } : {}),
              ...(s.altTitle ? { altTitle: s.altTitle } : {}),
              ...(s.imdbId ? { imdbId: s.imdbId } : {}),
            },
          }).catch(() => undefined);
        }
        await redisDel(REDIS_V1_KEYS.search(query)).catch(() => undefined);
      })();
    },
  };
}

function dedupeLiveHits(items: UniversalSearchLiveHit[], limit: number): UniversalSearchLiveHit[] {
  const seen = new Set<string>();
  const out: UniversalSearchLiveHit[] = [];
  for (const item of items) {
    const k = normalizeSearchText(item.name) || item.id;
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

function buildUniversalCacheKey(
  parsed: ParsedUniversalQuery,
  type: UniversalSearchMediaScope,
  lang: 'es-ES' | 'en-US',
  limit: number,
  prefer4k: boolean
): string {
  const idPart = [parsed.imdbId || '', parsed.tmdbId ? `tmdb:${parsed.tmdbId}` : '']
    .filter(Boolean)
    .join(',');
  const yearPart = parsed.explicitYear ? String(parsed.explicitYear) : '';
  return `v2|${authorizedCatalogConfigKey()}|${type}|${lang}|${limit}|${prefer4k ? '4k' : 'std'}|${parsed.normalizedQuery}|${yearPart}|${idPart}`;
}

export async function executeUniversalSearch(
  options: UniversalSearchOptions
): Promise<UniversalSearchResult> {
  const startedAt = Date.now();
  const rawQuery = String(options.query || '').trim();
  const parsed = parseUniversalSearchQuery(rawQuery);
  const type: UniversalSearchMediaScope = options.type || 'all';
  const langParam: 'es-ES' | 'en-US' = options.lang === 'en' ? 'en-US' : 'es-ES';
  const phase: UniversalSearchPhase = options.phase || 'full';
  const limit = Math.max(4, Math.min(60, options.limit ?? 24));
  const prefer4k = Boolean(options.prefer4k);
  const hasCustomDeps = Boolean(options.deps);
  const deps: UniversalSearchDependencies = {
    ...createDefaultDependencies(),
    ...options.deps,
  };

  if (rawQuery.length < 2 && !parsed.imdbId && !parsed.tmdbId) {
    return {
      query: rawQuery,
      parsed,
      phase,
      complete: true,
      cacheable: false,
      degradedSources: [],
      pendingSources: [],
      sourceStatus: {},
      movies: [],
      series: [],
      live: [],
      total: 0,
      elapsedMs: Date.now() - startedAt,
    };
  }

  const cacheKey = buildUniversalCacheKey(parsed, type, langParam, limit, prefer4k);
  const redisKey = `universal:search:${cacheKey}`;
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

  // Only serve cached COMPLETE results (never partial/degraded results!)
  if (phase === 'full' && !options.bypassCache) {
    const emitCachedBatch = (res: UniversalSearchResult, elapsedMs: number) => {
      options.onBatch?.({
        phase: 'full',
        source: 'merged_final',
        complete: res.complete,
        degradedSources: res.degradedSources,
        pendingSources: [],
        movies: res.movies,
        series: res.series,
        live: res.live,
        elapsedMs,
      });
    };
    const l1 = completeSearchCache.get(cacheKey);
    if (l1 && l1.result.complete && Date.now() - l1.ts < COMPLETE_CACHE_TTL_MS) {
      const elapsedMs = Date.now() - startedAt;
      const hit = { ...l1.result, cached: true, elapsedMs };
      emitCachedBatch(hit, elapsedMs);
      return hit;
    }
    if (!isTestEnv && !hasCustomDeps) {
      const redisHit = await redisGetJson<UniversalSearchResult>(redisKey).catch(() => null);
      if (redisHit && redisHit.complete && (redisHit.movies.length > 0 || redisHit.series.length > 0)) {
        completeSearchCache.set(cacheKey, { result: redisHit, ts: Date.now() });
        const elapsedMs = Date.now() - startedAt;
        const hit = { ...redisHit, cached: true, elapsedMs };
        emitCachedBatch(hit, elapsedMs);
        return hit;
      }
    }

    const inFlight = inFlightFullSearches.get(cacheKey);
    if (inFlight) {
      return inFlight.then((res) => {
        const elapsedMs = Date.now() - startedAt;
        emitCachedBatch(res, elapsedMs);
        return { ...res, elapsedMs };
      });
    }
  }

  const runSearch = async (): Promise<UniversalSearchResult> => {
    const sourceStatus: Partial<Record<UniversalSourceName, UniversalSourceStatusEntry>> = {};
    const degradedSources = new Set<UniversalSourceName>();

    const allMoviesPool: UniversalSearchableItem[] = [];
    const allSeriesPool: UniversalSearchableItem[] = [];
    const allLivePool: UniversalSearchLiveHit[] = [];

    const rankCurrent = () => {
      const wantMovies = type === 'all' || type === 'movie';
      const wantSeries = type === 'all' || type === 'tv';
      const wantLive = type === 'all' || type === 'live';

      const movies = wantMovies
        ? mergeAndRankUniversalItems(allMoviesPool, [], rawQuery, {
            limit,
            prefer4k,
            minRemoteScore: 40,
            expectedMediaType: 'movie',
          })
        : [];
      const series = wantSeries
        ? mergeAndRankUniversalItems(allSeriesPool, [], rawQuery, {
            limit,
            prefer4k,
            minRemoteScore: 40,
            expectedMediaType: 'tv',
          })
        : [];
      const live = wantLive ? dedupeLiveHits(allLivePool, Math.min(20, limit)) : [];
      return { movies, series, live };
    };

    const recordOutcome = (
      name: UniversalSourceName,
      outcome: SourceFetchOutcome & { durationMs: number },
      countsTowardCompleteness: boolean
    ) => {
      const found =
        outcome.movies.length + outcome.series.length + (outcome.live?.length || 0);
      sourceStatus[name] = {
        status: outcome.status,
        itemsFound: found,
        durationMs: outcome.durationMs,
      };
      if (countsTowardCompleteness && (outcome.status === 'timeout' || outcome.status === 'error')) {
        degradedSources.add(name);
      }
      if (outcome.movies.length > 0) allMoviesPool.push(...outcome.movies);
      if (outcome.series.length > 0) allSeriesPool.push(...outcome.series);
      if (outcome.live && outcome.live.length > 0) allLivePool.push(...outcome.live);
    };

    const externalPending: UniversalSourceName[] =
      type === 'live'
        ? []
        : ['tmdb', 'authorized_vod', 'movidy', 'gnula'];
    const canRunExternalFanout =
      phase !== 'fast' &&
      type !== 'live' &&
      activeExternalFanouts < MAX_CONCURRENT_EXTERNAL_FANOUTS;

    // Kick off external sources at t=0ms during full searches so Phase 1 DB/RAM latency
    // never stalls TMDB/Movidy/Gnula/Authorized VOD discovery.
    let acquiredExternalSlot = false;
    let prefetchedExternal:
      | Array<{
          name: UniversalSourceName;
          promise: Promise<SourceFetchOutcome & { durationMs: number }>;
        }>
      | null = null;
    if (canRunExternalFanout) {
      activeExternalFanouts += 1;
      acquiredExternalSlot = true;
      prefetchedExternal = [
        { name: 'tmdb', promise: withTimedOutcome(deps.searchTmdb(parsed, type, langParam), 2800) },
        { name: 'authorized_vod', promise: withTimedOutcome(deps.searchAuthorizedVod(parsed, type, langParam), 1800) },
        { name: 'movidy', promise: withTimedOutcome(deps.searchMovidy(parsed, type), 2600) },
        { name: 'gnula', promise: withTimedOutcome(deps.searchGnula(parsed, type), 2600) },
      ];
    }

    try {
      // ── PHASE 1: INSTANT LOCAL SOURCES (PostgreSQL + Indexed Catalog + Warm Providers + Vest)
      const pgPromise = withTimedOutcome(deps.searchLocalPg(parsed, limit), 420);
      const [idxRes, warmRes, vestRes] = await Promise.all([
        withTimedOutcome(deps.searchLocalIndex(parsed, type, limit), 220),
        withTimedOutcome(deps.searchWarmProviders(parsed, type, limit), 260),
        withTimedOutcome(deps.searchVest(parsed, type), 220),
      ]);

      recordOutcome('indexed_catalog', idxRes, false);
      recordOutcome('warm_providers', warmRes, false);
      recordOutcome('vest', vestRes, false);

      if (phase === 'fast' || type === 'live') {
        const pgRes = await pgPromise;
        recordOutcome('postgres', pgRes, false);
        const rankedFast = rankCurrent();
        const isComplete = type === 'live';
        return {
          query: rawQuery,
          parsed,
          phase,
          complete: isComplete,
          cacheable: false,
          degradedSources: Array.from(degradedSources),
          pendingSources: isComplete ? [] : externalPending,
          sourceStatus,
          movies: rankedFast.movies,
          series: rankedFast.series,
          live: rankedFast.live,
          total: rankedFast.movies.length + rankedFast.series.length + rankedFast.live.length,
          elapsedMs: Date.now() - startedAt,
        };
      }

      // Emit immediate RAM fast batch (<30ms) without blocking SSE consumers on Postgres
      if (options.onBatch) {
        const rankedFast = rankCurrent();
        options.onBatch({
          phase: 'fast',
          source: 'local_fast',
          complete: false,
          degradedSources: Array.from(degradedSources),
          pendingSources: [...externalPending],
          movies: rankedFast.movies,
          series: rankedFast.series,
          live: rankedFast.live,
          elapsedMs: Date.now() - startedAt,
        });
      }

      const pendingSet = new Set<UniversalSourceName>(externalPending);

      const pgConsumePromise = pgPromise.then((pgRes) => {
        recordOutcome('postgres', pgRes, false);
        if (options.onBatch && (pgRes.movies.length > 0 || pgRes.series.length > 0)) {
          const rankedPg = rankCurrent();
          options.onBatch({
            phase: 'fast',
            source: 'postgres',
            complete: false,
            degradedSources: Array.from(degradedSources),
            pendingSources: Array.from(pendingSet),
            movies: rankedPg.movies,
            series: rankedPg.series,
            live: rankedPg.live,
            elapsedMs: Date.now() - startedAt,
          });
        }
      });

      // ── PHASE 2: PROGRESSIVE EXTERNAL CATALOGS (ALWAYS RUN — NEVER SHORT-CIRCUITED BY PG!)

      // Backpressure guard so burst traffic never saturates upstream providers
      if (!prefetchedExternal) {
        await pgConsumePromise;
        const ranked = rankCurrent();
        return {
          query: rawQuery,
          parsed,
          phase: 'full',
          complete: false,
          cacheable: false,
          degradedSources: ['tmdb', 'authorized_vod', 'movidy', 'gnula'],
          pendingSources: [],
          sourceStatus,
          movies: ranked.movies,
          series: ranked.series,
          live: ranked.live,
          total: ranked.movies.length + ranked.series.length + ranked.live.length,
          elapsedMs: Date.now() - startedAt,
        };
      }

      const consumeExternalSource = async (
        name: UniversalSourceName,
        taskPromise: Promise<SourceFetchOutcome & { durationMs: number }>
      ) => {
        const res = await taskPromise;
        pendingSet.delete(name);
        recordOutcome(name, res, true);
        if (options.onBatch && (res.movies.length > 0 || res.series.length > 0)) {
          const rankedNow = rankCurrent();
          options.onBatch({
            phase: 'full',
            source: name,
            complete: false,
            degradedSources: Array.from(degradedSources),
            pendingSources: Array.from(pendingSet),
            movies: rankedNow.movies,
            series: rankedNow.series,
            live: rankedNow.live,
            elapsedMs: Date.now() - startedAt,
          });
        }
      };

      await Promise.all([
        pgConsumePromise,
        ...prefetchedExternal.map((entry) => consumeExternalSource(entry.name, entry.promise)),
      ]);

      // Optional live fallback only when top match still lacks playable/resolvable identity or results are scarce
      const midRanked = rankCurrent();
      const topMovie = midRanked.movies[0];
      const topSeries = midRanked.series[0];
      const topMovieScore = topMovie ? scoreUniversalCatalogItem(topMovie, parsed, { prefer4k }) : 0;
      const topSeriesScore = topSeries ? scoreUniversalCatalogItem(topSeries, parsed, { prefer4k }) : 0;
      const hasStrongMovie =
        Boolean(topMovie) &&
        topMovieScore >= 450 &&
        (topMovie.availabilityStatus === 'playable' || topMovie.availabilityStatus === 'resolvable') &&
        midRanked.movies.length >= 2;
      const hasStrongSeries =
        Boolean(topSeries) &&
        topSeriesScore >= 450 &&
        (topSeries.availabilityStatus === 'playable' || topSeries.availabilityStatus === 'resolvable') &&
        midRanked.series.length >= 2;
      const needsFallback =
        (type !== 'tv' && !hasStrongMovie) ||
        (type !== 'movie' && !hasStrongSeries);

      if (needsFallback) {
        const fbRes = await withTimedOutcome(deps.searchLiveFallback(parsed, type), 1800);
        // Live fallback is supplementary enrichment; only mark degraded if primary external sources yielded nothing
        const countFbTowardComplete =
          midRanked.movies.length === 0 && midRanked.series.length === 0;
        recordOutcome('live_fallback', fbRes, countFbTowardComplete);
      } else {
        sourceStatus.live_fallback = { status: 'skipped', itemsFound: 0, durationMs: 0 };
      }
    } finally {
      if (acquiredExternalSlot) {
        activeExternalFanouts = Math.max(0, activeExternalFanouts - 1);
      }
    }

    const finalRanked = rankCurrent();
    const complete = degradedSources.size === 0;
    const cacheable =
      complete &&
      (finalRanked.movies.length > 0 || finalRanked.series.length > 0);

    const finalResult: UniversalSearchResult = {
      query: rawQuery,
      parsed,
      phase: 'full',
      complete,
      cacheable,
      degradedSources: Array.from(degradedSources),
      pendingSources: [],
      sourceStatus,
      movies: finalRanked.movies,
      series: finalRanked.series,
      live: finalRanked.live,
      total: finalRanked.movies.length + finalRanked.series.length + finalRanked.live.length,
      elapsedMs: Date.now() - startedAt,
    };

    if (options.onBatch) {
      options.onBatch({
        phase: 'full',
        source: 'merged_final',
        complete,
        degradedSources: finalResult.degradedSources,
        pendingSources: [],
        movies: finalResult.movies,
        series: finalResult.series,
        live: finalResult.live,
        elapsedMs: finalResult.elapsedMs,
      });
    }

    // STRICT RULE: Cache ONLY complete, non-degraded search results!
    if (cacheable && !options.bypassCache) {
      completeSearchCache.set(cacheKey, { result: finalResult, ts: Date.now() });
      if (!isTestEnv && !hasCustomDeps) {
        void redisSetJson(redisKey, finalResult, COMPLETE_REDIS_TTL_SEC).catch(() => undefined);
      }
    }

    // Background persistence into PG for faster future local phase-1 hits
    if ((finalResult.movies.length > 0 || finalResult.series.length > 0) && deps.persistDiscovered) {
      try {
        deps.persistDiscovered(finalResult.movies, finalResult.series, rawQuery);
      } catch (err) {
        logger.warn({ err }, 'universal_search_persist_error');
      }
    }

    return finalResult;
  };

  if (phase === 'full' && !options.bypassCache) {
    const flight = runSearch().finally(() => {
      if (inFlightFullSearches.get(cacheKey) === flight) {
        inFlightFullSearches.delete(cacheKey);
      }
    });
    inFlightFullSearches.set(cacheKey, flight);
    return flight;
  }

  return runSearch();
}
