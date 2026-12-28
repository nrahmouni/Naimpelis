/**
 * @module server/routes/deepLinkResolver
 * @description Universal semantic deep-link resolver & dynamic OpenGraph SSR injector.
 * Handles /pelicula/:slug, /serie/:slug(/tN/eM), /canal/:slug, /dazn, /la-1,
 * /futbol/:scope, /partido/:idOrSlug, /juegos/:game, and world views.
 */
import { encodeInitialPlayback } from '../../src/shared/initialPlayback.ts';
import type express from 'express';
import { LruTtlCache } from '../utils/lruCache.ts';
import { fetchTmdbJson } from '../services/tmdbService.ts';
import {
  mapTmdbGenreLabels,
  rankTmdbSearchResultsForQuery,
} from '../services/tmdbCatalogHelpers.ts';
import {
  indexedCatalogCache,
  searchIndexedCatalog,
  type IndexedCatalogEntry,
} from '../services/catalogRefreshHelpers/catalogIndexAndScoring.ts';
import { isPostgresReady, pgQuery } from '../db/postgresClient.ts';
import { fetchTvSeriesDetailsPayload } from './catalog/tvDetailsHandler.ts';
import { resolveSeriesDetailsWithoutTmdb } from './catalog/indexedSeriesDetails.ts';
import { fetchMovidyPageMetadata, findMovidyUrlByTitle } from '../extractors/bingetrixMovidy.ts';
import { findGnulaHdUrlByTitle } from '../extractors/gnulaHdExtractor.ts';
import { fetchGnulaPageMetadata } from '../extractors/gnulaHelpers/gnulaMirrorsAndParser.ts';
import { getAllIptvChannels } from './iptvHelpers/iptvChannelRegistry.ts';
import {
  orderBoardChannels,
  getCachedFootballBoardSnapshot,
  getCachedSportsMatches,
  getFootballBoardMatches,
  getPermanent247SportsMatches,
} from './sports.ts';
import { getAutoGoalClipsIndex } from '../services/teamAutoGoalDvrService.ts';
import { getSharedGoalRecord } from '../services/sharedGoalsStore.ts';
import { resolveOfficialChannelLogoUrl } from '../../src/shared/channelLogos.ts';
import {
  fetchRbtvLiveCatalog,
  fetchRbtvMatchStreams,
} from '../services/rbtv/rbtvLiveFeedService.ts';
import {
  detectRbtvChannelLang,
  parseRbtvTrackId,
  prioritizeRbtvChannels,
} from '../../shared/rbtvChannelPriority.ts';
import { inferEspnLeagueSlugFromRbtv } from '../../shared/rbtvCompetitionFilters.ts';
import {
  buildCanonicalRoute,
  GAME_TITLES,
  isDedicatedAppPath,
  isExternalReservedPath,
  parseAppRoute,
  PUBLIC_PRODUCTION_ORIGIN,
  slugify,
  type DedicatedWorldId,
  type FootballScopeConfig,
  type TvPackMapping,
} from '../../src/shared/dedicatedRoutes.ts';

export interface OpenGraphMeta {
  initialPlayback?: string;
  title: string;
  description: string;
  image?: string;
  video?: string;
  url: string;
  type?: 'website' | 'video.movie' | 'video.episode' | 'video.other';
}

export interface ResolvedDeepLinkResult {
  found: boolean;
  kind:
    | 'home'
    | 'room'
    | 'system'
    | 'world'
    | 'movie'
    | 'series'
    | 'channel'
    | 'pack'
    | 'footballScope'
    | 'match'
    | 'game'
    | 'goalClip';
  route: string;
  movie?: any;
  series?: any;
  requestedSeason?: number;
  requestedEpisode?: number;
  channel?: any;
  pack?: TvPackMapping;
  footballScope?: { scope: string; config: FootballScopeConfig };
  match?: any;
  game?: { gameId: string; gameSlug: string; title: string };
  goalClip?: any;
  world?: {
    world: DedicatedWorldId;
    cineTab?: 'movies' | 'series';
    cineCategory?: string;
    futbolTab?: 'matches' | 'standings' | 'uefa' | 'news' | 'channels' | 'rbtv' | 'globe';
  };
  og: OpenGraphMeta;
}

const DEFAULT_OG_META: OpenGraphMeta = {
  title: 'RiffanTV — Cine, Directos y Sala Privada',
  description:
    'RiffanTV (RTV): tu plataforma multiplataforma en directo para ver películas, series, anime, fútbol y TV en solitario o con amigos en tiempo real.',
  url: `${PUBLIC_PRODUCTION_ORIGIN}/`,
  type: 'website',
};

const deepLinkResolveCache = new LruTtlCache<string, ResolvedDeepLinkResult>(320, 4 * 60 * 1000);

function escapeHtmlAttr(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function truncateDesc(raw: string, maxLen = 195): string {
  const clean = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return DEFAULT_OG_META.description;
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trim()}…`;
}

function safeDecodeSlug(idOrSlug: string): string {
  try {
    return decodeURIComponent(String(idOrSlug || ''));
  } catch {
    return String(idOrSlug || '');
  }
}

function rawQueryFromSlug(idOrSlug: string): string {
  return safeDecodeSlug(idOrSlug).replace(/[-_]+/g, ' ').trim();
}

function queryFromSlug(idOrSlug: string): string {
  return safeDecodeSlug(idOrSlug)
    .replace(/^\d{1,10}-/, '')
    .replace(/[-_]+/g, ' ')
    .trim();
}

function candidateSlugQueries(idOrSlug: string): string[] {
  const decoded = safeDecodeSlug(idOrSlug).trim();
  const rawQ = rawQueryFromSlug(decoded);
  const strippedQ = queryFromSlug(decoded);
  const leadingNumMatch = /^(\d{1,10})-(.+)$/.exec(decoded);
  const suffixStartsWithDigit = Boolean(leadingNumMatch && /^\d/.test(leadingNumMatch[2]));
  const ordered = suffixStartsWithDigit ? [rawQ, strippedQ] : [strippedQ, rawQ];
  const out: string[] = [];
  for (const q of ordered) {
    if (q.length >= 2 && !out.includes(q)) out.push(q);
  }
  return out;
}

function doesTitleMatchSlugSuffix(idOrSlug: string, ...titles: Array<string | undefined>): boolean {
  const decoded = safeDecodeSlug(idOrSlug).trim();
  const match = /^\d{1,10}-(.+)$/.exec(decoded);
  if (!match) return true;
  const suffixSlug = slugify(match[1]);
  if (!suffixSlug) return true;
  const suffixTokens = suffixSlug.split('-').filter((t) => t.length >= 2);
  for (const rawTitle of titles) {
    const tSlug = slugify(String(rawTitle || ''));
    if (!tSlug) continue;
    if (tSlug === suffixSlug || tSlug.includes(suffixSlug) || suffixSlug.includes(tSlug)) {
      return true;
    }
    if (suffixTokens.length > 0 && suffixTokens.some((tok) => tSlug.includes(tok))) {
      return true;
    }
  }
  return false;
}

function buildMoviePayloadFromIndexed(entry: IndexedCatalogEntry) {
  return {
    id: entry.id || `es-all-movie-${entry.tmdbId || slugify(entry.title)}`,
    tmdbId: entry.tmdbId && entry.tmdbId > 0 ? entry.tmdbId : undefined,
    mediaType: 'movie' as const,
    quality: 'HD',
    title: entry.title || entry.originalTitle || 'Película',
    originalTitle: entry.originalTitle || entry.title || '',
    year: entry.year || 'HD',
    rating: entry.rating || '',
    overview:
      entry.overview ||
      'Disponible en reproducción directa HD sin anuncios (Castellano, Latino y VO Inglés 1080p) en RiffanTV.',
    poster: entry.poster || '',
    backdrop: entry.backdrop || entry.poster || '',
    ...(entry.tmdbId && entry.tmdbId > 0 ? { bingetrixUrl: `https://bingetrix.sc/watch/${entry.tmdbId}` } : {}),
    ...(entry.movidyUrl ? { movidyUrl: entry.movidyUrl } : {}),
    ...(entry.gnulaUrl ? { gnulaUrl: entry.gnulaUrl } : {}),
    languages: entry.languages?.length ? entry.languages : ['Castellano', 'Latino', 'VOSE', 'EN'],
    genres: entry.genres || [],
  };
}

function buildMoviePayload(m: any) {
  return {
    id: `es-all-movie-${m.id}`,
    tmdbId: m.id,
    mediaType: 'movie' as const,
    quality: 'HD',
    title: m.title || m.original_title || 'Película',
    originalTitle: m.original_title || m.title || '',
    year: m.release_date ? String(m.release_date).split('-')[0] : 'HD',
    rating: m.vote_average ? Number(m.vote_average).toFixed(1) : '',
    overview:
      m.overview ||
      'Disponible en reproducción directa HD sin anuncios (Castellano, Latino y VO Inglés 1080p) en RiffanTV.',
    poster: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : '',
    backdrop: m.backdrop_path ? `https://image.tmdb.org/t/p/w1280${m.backdrop_path}` : '',
    bingetrixUrl: `https://bingetrix.sc/watch/${m.id}`,
    languages: ['Castellano', 'Latino', 'VOSE', 'EN'],
    genres: mapTmdbGenreLabels(m, 'es-ES'),
  };
}

async function resolveMovieTarget(
  idOrSlug: string,
  explicitTmdbId: number | undefined,
  origin: string
): Promise<ResolvedDeepLinkResult> {
  let movie: ReturnType<typeof buildMoviePayloadFromIndexed> | null = null;

  if (explicitTmdbId && explicitTmdbId > 0) {
    const tmdbMovie = await fetchTmdbJson<any>(
      `/movie/${explicitTmdbId}`,
      { language: 'es-ES' },
      15 * 60 * 1000
    ).catch(() => null);
    if (tmdbMovie?.id && doesTitleMatchSlugSuffix(idOrSlug, tmdbMovie.title, tmdbMovie.original_title)) {
      movie = buildMoviePayload(tmdbMovie);
    }
    if (!movie) {
      const idxHit = indexedCatalogCache.get(`movie:${explicitTmdbId}`);
      if (idxHit && doesTitleMatchSlugSuffix(idOrSlug, idxHit.title, idxHit.originalTitle)) {
        movie = buildMoviePayloadFromIndexed(idxHit);
      }
    }
    if (!movie && isPostgresReady()) {
      const pgRes = await pgQuery<{
        tmdb_id: number | null;
        title: string;
        original_title: string | null;
        year: number | null;
        overview: string | null;
        poster_url: string | null;
        backdrop_url: string | null;
        movidy_url: string | null;
        gnula_url: string | null;
      }>(
        `SELECT tmdb_id, title, original_title, year, overview, poster_url, backdrop_url,
                metadata->>'movidyUrl' AS movidy_url, metadata->>'gnulaUrl' AS gnula_url
           FROM movies WHERE tmdb_id = $1 AND is_active AND merged_into_id IS NULL
           ORDER BY updated_at DESC LIMIT 1`,
        [explicitTmdbId],
        'deeplink_movie_by_tmdb'
      ).catch(() => null);
      const row = pgRes?.rows[0];
      if (row && doesTitleMatchSlugSuffix(idOrSlug, row.title, row.original_title || undefined)) {
        movie = {
          id: `es-all-movie-${row.tmdb_id || slugify(row.title)}`,
          tmdbId: row.tmdb_id && row.tmdb_id > 0 ? row.tmdb_id : undefined,
          mediaType: 'movie',
          quality: 'HD',
          title: row.title,
          originalTitle: row.original_title || row.title,
          year: row.year ? String(row.year) : 'HD',
          rating: '',
          overview:
            row.overview ||
            'Disponible en reproducción directa HD sin anuncios (Castellano, Latino y VO Inglés 1080p) en RiffanTV.',
          poster: row.poster_url || '',
          backdrop: row.backdrop_url || row.poster_url || '',
          ...(row.tmdb_id && row.tmdb_id > 0 ? { bingetrixUrl: `https://bingetrix.sc/watch/${row.tmdb_id}` } : {}),
          ...(row.movidy_url ? { movidyUrl: row.movidy_url } : {}),
          ...(row.gnula_url ? { gnulaUrl: row.gnula_url } : {}),
          languages: ['Castellano', 'Latino', 'VOSE', 'EN'],
          genres: [],
        };
      }
    }
  }

  const queries = candidateSlugQueries(idOrSlug);
  if (!movie) {
    for (const q of queries) {
      const searchRes = await fetchTmdbJson<any>(
        '/search/movie',
        { language: 'es-ES', query: q, page: 1, include_adult: false },
        10 * 60 * 1000
      ).catch(() => null);
      let results: any[] = Array.isArray(searchRes?.results) ? searchRes.results : [];
      if (results.length === 0) {
        const enSearch = await fetchTmdbJson<any>(
          '/search/movie',
          { language: 'en-US', query: q, page: 1, include_adult: false },
          10 * 60 * 1000
        ).catch(() => null);
        results = Array.isArray(enSearch?.results) ? enSearch.results : [];
      }
      if (results.length > 0) {
        const ranked = rankTmdbSearchResultsForQuery(results, q, false);
        const top = ranked[0];
        if (top?.id) {
          const full =
            (await fetchTmdbJson<any>(
              `/movie/${top.id}`,
              { language: 'es-ES' },
              15 * 60 * 1000
            ).catch(() => null)) || top;
          movie = buildMoviePayload(full);
          break;
        }
      }
    }
  }

  // TMDB-less fallback #1: in-memory indexed catalog
  if (!movie) {
    for (const q of queries) {
      const idxHits = searchIndexedCatalog(q, { mediaType: 'movie', limit: 6 });
      if (idxHits.length > 0) {
        movie = buildMoviePayloadFromIndexed(idxHits[0]);
        break;
      }
    }
  }

  // TMDB-less fallback #2: Postgres master movies catalog
  if (!movie && isPostgresReady()) {
    for (const q of queries) {
      const pgRes = await pgQuery<{
        tmdb_id: number | null;
        title: string;
        original_title: string | null;
        year: number | null;
        overview: string | null;
        poster_url: string | null;
        backdrop_url: string | null;
        movidy_url: string | null;
        gnula_url: string | null;
      }>(
        `SELECT tmdb_id, title, original_title, year, overview, poster_url, backdrop_url,
                metadata->>'movidyUrl' AS movidy_url, metadata->>'gnulaUrl' AS gnula_url
           FROM movies
          WHERE is_active AND merged_into_id IS NULL
            AND (LOWER(title) = LOWER($1) OR LOWER(original_title) = LOWER($1)
                 OR title ILIKE $2 OR original_title ILIKE $2)
          ORDER BY (LOWER(title) = LOWER($1) OR LOWER(original_title) = LOWER($1)) DESC,
                   updated_at DESC
          LIMIT 1`,
        [q, `%${q}%`],
        'deeplink_movie_by_title'
      ).catch(() => null);
      const row = pgRes?.rows[0];
      if (row) {
        movie = {
          id: `es-all-movie-${row.tmdb_id || slugify(row.title)}`,
          tmdbId: row.tmdb_id && row.tmdb_id > 0 ? row.tmdb_id : undefined,
          mediaType: 'movie',
          quality: 'HD',
          title: row.title,
          originalTitle: row.original_title || row.title,
          year: row.year ? String(row.year) : 'HD',
          rating: '',
          overview:
            row.overview ||
            'Disponible en reproducción directa HD sin anuncios (Castellano, Latino y VO Inglés 1080p) en RiffanTV.',
          poster: row.poster_url || '',
          backdrop: row.backdrop_url || row.poster_url || '',
          ...(row.tmdb_id && row.tmdb_id > 0 ? { bingetrixUrl: `https://bingetrix.sc/watch/${row.tmdb_id}` } : {}),
          ...(row.movidy_url ? { movidyUrl: row.movidy_url } : {}),
          ...(row.gnula_url ? { gnulaUrl: row.gnula_url } : {}),
          languages: ['Castellano', 'Latino', 'VOSE', 'EN'],
          genres: [],
        };
        break;
      }
    }
  }

  // TMDB-less fallback #3: live Movidy / GnulaHD metadata discovery
  if (!movie && queries.length > 0) {
    const primaryQ = queries[0];
    const [mvUrl, gnUrl] = await Promise.all([
      findMovidyUrlByTitle(primaryQ, undefined, { titleHints: queries, expectedMediaType: 'movie' }).catch(() => ''),
      findGnulaHdUrlByTitle(queries, undefined, { titleHints: queries, expectedMediaType: 'movie' }).catch(() => ''),
    ]);
    const [mvMeta, gnMeta] = await Promise.all([
      mvUrl ? fetchMovidyPageMetadata(mvUrl).catch(() => null) : Promise.resolve(null),
      gnUrl ? fetchGnulaPageMetadata(gnUrl).catch(() => null) : Promise.resolve(null),
    ]);
    if (mvMeta || gnMeta) {
      const proxyImg = (raw?: string) => {
        const u = String(raw || '').trim();
        if (!u) return '';
        return u.startsWith('/api/img-proxy') ? u : `/api/img-proxy?url=${encodeURIComponent(u)}`;
      };
      const resolvedTitle = mvMeta?.cleanTitle || gnMeta?.cleanTitle || primaryQ;
      movie = {
        id: `es-all-movie-${slugify(resolvedTitle) || 'pelicula'}`,
        tmdbId: undefined,
        mediaType: 'movie',
        quality: 'HD',
        title: resolvedTitle,
        originalTitle: gnMeta?.origTitle || resolvedTitle,
        year: mvMeta?.year || gnMeta?.year || 'HD',
        rating: gnMeta?.rating || '',
        overview:
          mvMeta?.overview ||
          gnMeta?.overview ||
          'Disponible en reproducción directa HD sin anuncios (Castellano, Latino y VO Inglés 1080p) en RiffanTV.',
        poster: proxyImg(gnMeta?.poster),
        backdrop: proxyImg(gnMeta?.backdrop || gnMeta?.poster),
        ...(mvUrl ? { movidyUrl: mvUrl } : {}),
        ...(gnUrl ? { gnulaUrl: gnUrl } : {}),
        languages: ['Castellano', 'Latino', 'VOSE', 'EN'],
        genres: [],
      };
    }
  }

  if (!movie) {
    const fallbackRoute = buildCanonicalRoute({
      kind: 'movie',
      id: idOrSlug,
      title: queries[0] || rawQueryFromSlug(idOrSlug),
    });
    return {
      found: false,
      kind: 'movie',
      route: fallbackRoute,
      og: {
        ...DEFAULT_OG_META,
        title: `Película en RiffanTV`,
        url: `${origin}${fallbackRoute}`,
      },
    };
  }

  const route = buildCanonicalRoute({
    kind: 'movie',
    tmdbId: movie.tmdbId,
    title: movie.title,
  });

  return {
    found: true,
    kind: 'movie',
    route,
    movie,
    og: {
      title: `${movie.title}${movie.year ? ` (${movie.year})` : ''} — Ver en RiffanTV`,
      description: truncateDesc(movie.overview),
      image: movie.backdrop || movie.poster || undefined,
      url: `${origin}${route}`,
      type: 'video.movie',
    },
  };
}

async function resolveSeriesTarget(
  idOrSlug: string,
  explicitTmdbId: number | undefined,
  season: number | undefined,
  episode: number | undefined,
  origin: string
): Promise<ResolvedDeepLinkResult> {
  const targetSeason = season && season > 0 ? season : 1;
  const queries = candidateSlugQueries(idOrSlug);
  let details: any = null;

  // 1. Try explicit TMDB ID when present, verifying title compatibility for hyphenated slugs
  if (explicitTmdbId && explicitTmdbId > 0) {
    const candidate = await fetchTvSeriesDetailsPayload({
      cleanId: String(explicitTmdbId),
      season: targetSeason,
      lang: 'es',
    }).catch(() => null);
    if (candidate && doesTitleMatchSlugSuffix(idOrSlug, candidate.title, candidate.originalTitle)) {
      details = candidate;
    }
  }

  // 2. Try TMDB search (when TMDB_API_KEY is configured)
  if (!details) {
    for (const q of queries) {
      const searchEs = await fetchTmdbJson<any>(
        '/search/tv',
        { language: 'es-ES', query: q, page: 1, include_adult: false },
        10 * 60 * 1000
      ).catch(() => null);
      let results: any[] = Array.isArray(searchEs?.results) ? searchEs.results : [];
      if (results.length === 0) {
        const searchEn = await fetchTmdbJson<any>(
          '/search/tv',
          { language: 'en-US', query: q, page: 1, include_adult: false },
          10 * 60 * 1000
        ).catch(() => null);
        results = Array.isArray(searchEn?.results) ? searchEn.results : [];
      }
      if (results.length > 0) {
        const ranked = rankTmdbSearchResultsForQuery(results, q, true);
        if (ranked[0]?.id) {
          details = await fetchTvSeriesDetailsPayload({
            cleanId: String(ranked[0].id),
            season: targetSeason,
            lang: 'es',
          }).catch(() => null);
          if (details) break;
        }
      }
    }
  }

  // 3. TMDB-less fallback #1: in-memory indexed catalog -> details / Movidy+Gnula
  if (!details) {
    for (const q of queries) {
      const idxHits = searchIndexedCatalog(q, { mediaType: 'tv', limit: 6 });
      const top = idxHits[0];
      if (!top) continue;
      if (top.tmdbId && top.tmdbId > 0) {
        details = await fetchTvSeriesDetailsPayload({
          cleanId: String(top.tmdbId),
          season: targetSeason,
          lang: 'es',
        }).catch(() => null);
      }
      if (!details) {
        details = await resolveSeriesDetailsWithoutTmdb({
          tmdbId: top.tmdbId,
          title: top.title,
          originalTitle: top.originalTitle,
          year: top.year,
          gnulaUrl: top.gnulaUrl,
          movidyUrl: top.movidyUrl,
          season: targetSeason,
          en: false,
        }).catch(() => null);
      }
      if (details) break;
    }
  }

  // 4. TMDB-less fallback #2: Postgres master series catalog
  if (!details && isPostgresReady()) {
    for (const q of queries) {
      const pgRes = await pgQuery<{
        tmdb_id: number | null;
        title: string;
        original_title: string | null;
        year: number | null;
        gnula_url: string | null;
        movidy_url: string | null;
      }>(
        `SELECT tmdb_id, title, original_title, year,
                metadata->>'gnulaUrl' AS gnula_url, metadata->>'movidyUrl' AS movidy_url
           FROM series
          WHERE is_active AND merged_into_id IS NULL
            AND (LOWER(title) = LOWER($1) OR LOWER(original_title) = LOWER($1)
                 OR title ILIKE $2 OR original_title ILIKE $2)
          ORDER BY (LOWER(title) = LOWER($1) OR LOWER(original_title) = LOWER($1)) DESC,
                   updated_at DESC
          LIMIT 1`,
        [q, `%${q}%`],
        'deeplink_series_by_title'
      ).catch(() => null);
      const row = pgRes?.rows[0];
      if (!row) continue;
      if (row.tmdb_id && row.tmdb_id > 0) {
        details = await fetchTvSeriesDetailsPayload({
          cleanId: String(row.tmdb_id),
          season: targetSeason,
          lang: 'es',
        }).catch(() => null);
      }
      if (!details) {
        details = await resolveSeriesDetailsWithoutTmdb({
          tmdbId: row.tmdb_id || undefined,
          title: row.title,
          originalTitle: row.original_title || undefined,
          year: row.year ? String(row.year) : undefined,
          gnulaUrl: row.gnula_url || undefined,
          movidyUrl: row.movidy_url || undefined,
          season: targetSeason,
          en: false,
        }).catch(() => null);
      }
      if (details) break;
    }
  }

  // 5. TMDB-less fallback #3: direct Movidy / GnulaHD series discovery by slug title (e.g. "12 12 12")
  if (!details) {
    for (const q of queries) {
      const candidate = await resolveSeriesDetailsWithoutTmdb({
        title: q,
        season: targetSeason,
        en: false,
      }).catch(() => null);
      if (
        candidate &&
        (candidate.gnulaUrl ||
          candidate.movidyUrl ||
          (Number(candidate.tmdbId) > 0) ||
          candidate.poster)
      ) {
        details = candidate;
        break;
      }
    }
  }

  if (!details) {
    const fallbackRoute = buildCanonicalRoute({
      kind: 'series',
      id: idOrSlug,
      title: queries[0] || rawQueryFromSlug(idOrSlug),
      season,
      episode,
    });
    return {
      found: false,
      kind: 'series',
      route: fallbackRoute,
      og: {
        ...DEFAULT_OG_META,
        title: 'Serie en RiffanTV',
        url: `${origin}${fallbackRoute}`,
      },
    };
  }

  const epItem =
    episode && Array.isArray(details.episodes)
      ? details.episodes.find((ep: any) => Number(ep.episodeNumber) === Number(episode))
      : undefined;

  const resolvedTmdbId = Number(details.tmdbId) > 0 ? Number(details.tmdbId) : undefined;
  const route = buildCanonicalRoute({
    kind: 'series',
    tmdbId: resolvedTmdbId,
    title: details.title,
    season,
    episode,
  });

  const epCode =
    season && episode ? `${season}x${String(episode).padStart(2, '0')}` : season ? `Temporada ${season}` : '';
  const ogTitle = epCode
    ? `${details.title} · ${epCode}${epItem?.title ? ` — ${epItem.title}` : ''} | RiffanTV`
    : `${details.title}${details.year ? ` (${details.year})` : ''} — Serie completa en RiffanTV`;
  const ogDesc = truncateDesc(
    epItem?.overview ||
      details.overview ||
      `Ver ${details.title} por temporadas y episodios en Castellano, Latino y VOSE en RiffanTV.`
  );

  return {
    found: true,
    kind: 'series',
    route,
    series: details,
    requestedSeason: season,
    requestedEpisode: episode,
    og: {
      title: ogTitle,
      description: ogDesc,
      image: epItem?.still || details.backdrop || details.poster || undefined,
      url: `${origin}${route}`,
      type: 'video.episode',
    },
  };
}

function resolveChannelTarget(
  channelSlug: string,
  channelIdAlias: string | undefined,
  origin: string
): ResolvedDeepLinkResult {
  const all = getAllIptvChannels();
  const normSlug = slugify(channelSlug);

  let foundChannel: any = null;
  if (channelIdAlias) {
    foundChannel = all.find((ch) => String(ch.id || '').toLowerCase() === channelIdAlias.toLowerCase());
  }
  if (!foundChannel) {
    foundChannel =
      all.find(
        (ch) =>
          String(ch.id || '').toLowerCase() === normSlug ||
          slugify(String(ch.id || '')) === normSlug
      ) ||
      all.find((ch) => slugify(String(ch.name || '')) === normSlug) ||
      all.find((ch) => {
        const sName = slugify(String(ch.name || ''));
        return sName && normSlug && (sName.includes(normSlug) || normSlug.includes(sName));
      });
  }

  if (!foundChannel) {
    const route = buildCanonicalRoute({ kind: 'channel', id: normSlug, name: channelSlug });
    return {
      found: false,
      kind: 'channel',
      route,
      og: {
        ...DEFAULT_OG_META,
        title: `TV en Directo — RiffanTV`,
        url: `${origin}${route}`,
      },
    };
  }

  const resolvedLogo = resolveOfficialChannelLogoUrl(foundChannel) || foundChannel.logoUrl;
  const enrichedChannel = {
    ...foundChannel,
    ...(resolvedLogo ? { logoUrl: resolvedLogo } : {}),
  };
  const route = buildCanonicalRoute({
    kind: 'channel',
    id: foundChannel.id,
    name: foundChannel.name,
  });

  return {
    found: true,
    kind: 'channel',
    route,
    channel: enrichedChannel,
    og: {
      title: `${foundChannel.name} en Directo — TV Online | RiffanTV`,
      description: truncateDesc(
        foundChannel.description ||
          `Ver ${foundChannel.name} (${foundChannel.network || 'TV en directo HD'}) sin cortes en RiffanTV.`
      ),
      image: resolvedLogo || undefined,
      url: `${origin}${route}`,
      type: 'video.other',
    },
  };
}

function buildServerRbtvProxyUrl(rawUrl: string, referer: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.startsWith('/')) return trimmed;
  const refParam =
    referer && /^https?:\/\//i.test(referer)
      ? `&referer=${encodeURIComponent(referer)}`
      : '';
  return `/api/hls-proxy/stream.m3u8?url=${encodeURIComponent(trimmed)}${refParam}`;
}

function mapRbtvSportId(sportType: number): 'soccer' | 'basketball' | 'tennis' | 'motor' | 'other' {
  if (sportType === 1) return 'soccer';
  if (sportType === 2) return 'basketball';
  if (sportType === 3) return 'tennis';
  if (sportType === 7) return 'motor';
  return 'other';
}

function humanizeMatchSlug(rawSlug: string): { title: string; homeTeam?: string; awayTeam?: string } {
  const clean = String(rawSlug || '')
    .replace(/^rbtv-match-\d+$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return { title: 'Partido en Directo' };
  const toTitleCase = (s: string) =>
    s.replace(/\b([a-z0-9])/gi, (m) => m.toUpperCase());
  const parts = clean.split(/\s+vs\s+/i);
  if (parts.length === 2 && parts[0].trim() && parts[1].trim()) {
    const homeTeam = toTitleCase(parts[0].trim());
    const awayTeam = toTitleCase(parts[1].trim());
    return { title: `${homeTeam} vs ${awayTeam}`, homeTeam, awayTeam };
  }
  return { title: toTitleCase(clean) };
}

async function resolveRbtvMatchTarget(params: {
  matchId: number;
  streamId?: number;
  matchIdOrSlug: string;
  origin: string;
}): Promise<ResolvedDeepLinkResult | null> {
  const { matchId, streamId, matchIdOrSlug, origin } = params;

  let item = await fetchRbtvLiveCatalog(0, 'es')
    .then((cat) => cat.matches.find((m) => m.matchId === matchId) || null)
    .catch(() => null);
  if (!item) {
    item = await fetchRbtvLiveCatalog(1, 'es')
      .then((cat) => cat.matches.find((m) => m.matchId === matchId) || null)
      .catch(() => null);
  }

  const sportType = item?.sportType ?? 1;
  const streamsRes = await fetchRbtvMatchStreams({
    matchId,
    sportType,
    lang: 'es',
    relativePath: item?.relativePath || '',
    requiredStreamId: streamId,
  }).catch(() => null);

  const orderedChannels = prioritizeRbtvChannels(streamsRes?.channels || []);
  const tracks: Array<{
    id: string;
    label: string;
    lang: string;
    quality: string;
    sourceUrl: string;
    referer: string;
    resolverType: 'direct_hls';
  }> = [];

  for (const ch of orderedChannels) {
    const detectedLang = detectRbtvChannelLang(ch.label);
    if (ch.signedPrimaryUrl) {
      tracks.push({
        id: `rbtv-live-${matchId}-${ch.streamId}-p`,
        label: `RBTV+ · ${ch.label}`,
        lang: detectedLang,
        quality: 'HD',
        sourceUrl: buildServerRbtvProxyUrl(ch.signedPrimaryUrl, ch.referer),
        referer: ch.referer,
        resolverType: 'direct_hls',
      });
    }
    ch.signedBackupUrls.forEach((backupUrl, bIdx) => {
      tracks.push({
        id: `rbtv-live-${matchId}-${ch.streamId}-b${bIdx}`,
        label: `RBTV+ · ${ch.label} (Mirror ${bIdx + 1})`,
        lang: detectedLang,
        quality: 'HD',
        sourceUrl: buildServerRbtvProxyUrl(backupUrl, ch.referer),
        referer: ch.referer,
        resolverType: 'direct_hls',
      });
    });
  }

  if (!item && tracks.length === 0) {
    return null;
  }

  const fallbackParsed = humanizeMatchSlug(matchIdOrSlug);
  const homeTeam = item?.homeTeam?.name || fallbackParsed.homeTeam;
  const awayTeam = item?.awayTeam?.name || fallbackParsed.awayTeam;
  const titleLabel =
    item?.title ||
    (homeTeam && awayTeam ? `${homeTeam} vs ${awayTeam}` : fallbackParsed.title);
  const compLabel = item
    ? item.countryName
      ? `${item.countryName}: ${item.competitionName}`
      : item.competitionName || 'En directo'
    : 'En directo';

  const route =
    homeTeam && awayTeam
      ? buildCanonicalRoute({ kind: 'match', homeTeam, awayTeam })
      : `/partido/${slugify(matchIdOrSlug) || `rbtv-match-${matchId}`}`;

  return {
    found: true,
    kind: 'match',
    route,
    match: {
      id: `rbtv-match-${matchId}`,
      title: titleLabel,
      competition: compLabel,
      sport: mapRbtvSportId(sportType),
      time: item?.minuteText || 'EN VIVO',
      isLive: item ? item.phase === 'live' || tracks.length > 0 : tracks.length > 0,
      channels: tracks,
      matchMeta:
        homeTeam && awayTeam
          ? {
              homeTeam,
              awayTeam,
              homeLogo: item?.homeTeam?.logoUrl || undefined,
              awayLogo: item?.awayTeam?.logoUrl || undefined,
              homeScore:
                item && item.homeScore !== null ? String(item.homeScore) : undefined,
              awayScore:
                item && item.awayScore !== null ? String(item.awayScore) : undefined,
              leagueName: compLabel,
              leagueSlug:
                sportType === 1
                  ? inferEspnLeagueSlugFromRbtv(item?.countryName, item?.competitionName)
                  : undefined,
              statusState: item?.phase || 'live',
              kickoffMs: item?.kickoffMs,
            }
          : undefined,
    },
    og: {
      title: `${titleLabel} en Directo — ${compLabel} | RiffanTV`,
      description: truncateDesc(
        `${compLabel} · Emisión en directo HD en RiffanTV.`
      ),
      image: item?.competitionLogoUrl || item?.homeTeam?.logoUrl || undefined,
      url: `${origin}${route}`,
      type: 'video.other',
    },
  };
}

async function resolveMatchTarget(
  matchIdOrSlug: string,
  origin: string,
  channelParam?: string
): Promise<ResolvedDeepLinkResult> {
  const cleanParam = decodeURIComponent(String(matchIdOrSlug || '')).trim();
  const cleanSlug = slugify(cleanParam);
  const leadingId = cleanParam.match(/^((?:fb-)?[a-z0-9]+)-/i)?.[1] || cleanParam;

  const parsedRbtvTrack = parseRbtvTrackId(channelParam);
  const rbtvSlugMatch = /^rbtv-match-(\d+)$/i.exec(cleanParam);
  const rbtvMatchId = parsedRbtvTrack?.matchId ?? (rbtvSlugMatch ? Number.parseInt(rbtvSlugMatch[1], 10) : 0);
  if (rbtvMatchId > 0) {
    const rbtvResolved = await resolveRbtvMatchTarget({
      matchId: rbtvMatchId,
      streamId: parsedRbtvTrack?.streamId,
      matchIdOrSlug: cleanParam,
      origin,
    });
    if (rbtvResolved) {
      return rbtvResolved;
    }
  }

  const snap = getCachedFootballBoardSnapshot();
  let boardMatches = Array.isArray(snap?.matches) && snap.matches.length > 0 ? snap.matches : [];
  if (boardMatches.length === 0) {
    const fetched = await getFootballBoardMatches({}).catch(() => ({ matches: [] as any[] }));
    boardMatches = fetched.matches || [];
  }

  const extraMatches = [...getPermanent247SportsMatches(), ...getCachedSportsMatches()];
  const allCandidates = [...boardMatches, ...extraMatches];

  const foundMatch = allCandidates.find((m) => {
    const mId = String(m.id || '').toLowerCase();
    const mEvId = String(m.eventId || '').toLowerCase();
    const mFmId = String(m.fotmobMatchId || '').toLowerCase();
    const rawLow = cleanParam.toLowerCase();
    const leadLow = leadingId.toLowerCase();

    if (
      mId === rawLow ||
      mEvId === rawLow ||
      mFmId === rawLow ||
      mId === `fb-${rawLow}` ||
      mId === leadLow ||
      mEvId === leadLow ||
      mId === `fb-${leadLow}`
    ) {
      return true;
    }

    if (m.homeTeam && m.awayTeam) {
      const vsSlug = slugify(`${m.homeTeam}-vs-${m.awayTeam}`);
      if (vsSlug && (cleanSlug === vsSlug || cleanSlug.endsWith(vsSlug))) {
        return true;
      }
    }
    if (m.title && slugify(String(m.title)) === cleanSlug) {
      return true;
    }
    return false;
  });

  if (!foundMatch) {
    const route = `/partido/${slugify(cleanParam) || 'directo'}`;
    return {
      found: false,
      kind: 'match',
      route,
      og: {
        ...DEFAULT_OG_META,
        title: `Fútbol en Directo — RiffanTV`,
        url: `${origin}${route}`,
      },
    };
  }

  const route = buildCanonicalRoute({
    kind: 'match',
    id: foundMatch.id,
    eventId: foundMatch.eventId,
    homeTeam: foundMatch.homeTeam,
    awayTeam: foundMatch.awayTeam,
  });

  const titleLabel =
    foundMatch.homeTeam && foundMatch.awayTeam
      ? `${foundMatch.homeTeam} vs ${foundMatch.awayTeam}`
      : foundMatch.title || 'Partido en Directo';
  const compLabel = foundMatch.leagueName || foundMatch.competition || 'Fútbol';

  return {
    found: true,
    kind: 'match',
    route,
    match: {
      ...foundMatch,
      channels: orderBoardChannels(foundMatch.channels || [], foundMatch.leagueSlug),
      title: titleLabel,
      competition: compLabel,
      sport: foundMatch.sport || 'soccer',
      isLive: foundMatch.statusState ? foundMatch.statusState === 'live' : Boolean(foundMatch.isLive),
    },
    og: {
      title: `${titleLabel} en Directo — ${compLabel} | RiffanTV`,
      description: truncateDesc(
        `${compLabel} · ${foundMatch.kickoffTime || 'EN VIVO'}${
          foundMatch.spanishBroadcaster ? ` · ${foundMatch.spanishBroadcaster}` : ''
        }. Sigue marcador, estadísticas y señal HD en RiffanTV.`
      ),
      image: foundMatch.leagueLogoUrl || foundMatch.homeLogo || undefined,
      url: `${origin}${route}`,
      type: 'video.other',
    },
  };
}

export async function resolveDeepLinkTarget(
  pathOrUrl: string,
  origin = PUBLIC_PRODUCTION_ORIGIN
): Promise<ResolvedDeepLinkResult> {
  let pathname = '/';
  let search = '';
  try {
    const parsedUrl = new URL(pathOrUrl, PUBLIC_PRODUCTION_ORIGIN);
    pathname = parsedUrl.pathname;
    search = parsedUrl.search;
  } catch {
    const parts = String(pathOrUrl || '/').split('?');
    pathname = parts[0] || '/';
    search = parts[1] ? `?${parts[1]}` : '';
  }

  const cleanOrigin = origin.replace(/\/+$/, '');
  const cacheKey = `${cleanOrigin}|${pathname.toLowerCase()}|${search}`;
  const cached = deepLinkResolveCache.get(cacheKey);
  if (cached) return cached;

  const target = parseAppRoute(pathname, search);
  let result: ResolvedDeepLinkResult;

  switch (target.kind) {
    case 'movie':
      result = await resolveMovieTarget(target.idOrSlug, target.tmdbId, cleanOrigin);
      break;
    case 'series':
      result = await resolveSeriesTarget(
        target.idOrSlug,
        target.tmdbId,
        target.season,
        target.episode,
        cleanOrigin
      );
      break;
    case 'channel':
      result = resolveChannelTarget(target.channelSlug, target.channelIdAlias, cleanOrigin);
      break;
    case 'pack': {
      const route = buildCanonicalRoute({ kind: 'pack', packSlug: target.pack.slug });
      result = {
        found: true,
        kind: 'pack',
        route,
        pack: target.pack,
        og: {
          title: `${target.pack.labelEs} — TV en Directo | RiffanTV`,
          description: truncateDesc(
            `Mira ${target.pack.labelEs} gratis y en directo HD en RiffanTV, solo o en sala sincronizada con amigos.`
          ),
          url: `${cleanOrigin}${route}`,
          type: 'website',
        },
      };
      break;
    }
    case 'footballScope': {
      const route = buildCanonicalRoute({ kind: 'footballScope', scope: target.scope });
      result = {
        found: true,
        kind: 'footballScope',
        route,
        footballScope: { scope: target.scope, config: target.config },
        og: {
          title: `${target.config.labelEs} — Fútbol en Directo | RiffanTV`,
          description: truncateDesc(
            `Consulta horarios, marcadores y emisiones en directo de ${target.config.labelEs} en RiffanTV.`
          ),
          url: `${cleanOrigin}${route}`,
          type: 'website',
        },
      };
      break;
    }
    case 'match':
      result = await resolveMatchTarget(target.matchIdOrSlug, cleanOrigin, target.channelParam);
      break;
    case 'game': {
      const route = buildCanonicalRoute({ kind: 'game', gameId: target.gameId });
      const title = GAME_TITLES[target.gameId]?.es || target.gameId;
      result = {
        found: true,
        kind: 'game',
        route,
        game: { gameId: target.gameId, gameSlug: target.gameSlug, title },
        og: {
          title: `${title} Online — Riffan Play | RiffanTV`,
          description: truncateDesc(
            `Juega a ${title} gratis en RiffanTV: modo individual contra IA o sala privada multijugador con amigos.`
          ),
          url: `${cleanOrigin}${route}`,
          type: 'website',
        },
      };
      break;
    }
    case 'world': {
      const route = buildCanonicalRoute({
        kind: 'world',
        world: target.world,
        cineTab: target.cineTab,
        cineCategory: target.cineCategory,
        futbolTab: target.futbolTab,
      });
      const isEnRoute =
        /^\/en(\/|$)/i.test(pathname) ||
        /(?:^|&)lang=en(?:&|$)/i.test(search.replace(/^\?/, ''));
      const worldLabels: Record<string, string> = {
        cine: target.cineTab === 'series' ? 'Catálogo de Series HD' : 'Catálogo de Cine y Estrenos 4K',
        futbol: 'Fútbol en Directo y Marcadores',
        champions: 'UEFA Champions League · MultiChampions & Multi-Partido HD',
        tv: 'Canales de TV y TDT en Directo',
        juegos: 'Riffan Play — Salón de Juegos Multijugador',
        youtube: 'YouTube en Sala Sincronizada',
        clipbox: 'ClipBox Vault — Motores, Búsqueda y Descifrado',
        rbtv: 'RBTV+ — Cluster Deportivo, DoH y Arquitectura P2P',
        belix: 'Belix TV — Motor Xtream Codes y Rutas com.ibopro.ultra',
        hktw: 'Hong Kong y Taiwán — ELTA Sports, beIN HK, TVB y TV en Directo',
        china: 'China TV & Deportes — CCTV-5, Guangdong Sports, Migu y TV China en Directo',
        atresplayer: 'Atresmedia — Directos 1080p, Pasapalabra, Programas y Series',
        movistardazn: 'DAZN & Movistar+ — Fútbol, F1, MotoGP, Deportes HD y Series Originales',
        music: 'Riffan Music — Canciones, Letras Sincronizadas, Videoclips HD y Radios 24/7',
        server: 'Servidores y Catálogo Total — Xtream Multi-Proveedor HD/4K',
        mas: 'Más Mundos, Salas, Música y Servidores',
        drive: isEnRoute
          ? 'My Google Drive — Goals, Match Recaps & Movie Recaps'
          : 'Mi Google Drive — Goles, Resúmenes de Partidos y Películas 10 min',
        cinestudio: isEnRoute
          ? 'CineStudio Pro NLE — Multi-Track Movie Recap Editor'
          : 'CineStudio Pro NLE — Editor Multipista de Resúmenes de Películas',
        aichat: isEnRoute
          ? 'AICHAT — Free AI playground for every configured model'
          : 'AICHAT — Laboratorio de chat con todas las IAs gratuitas',
        world2code: isEnRoute
          ? 'World2Code — Playable 3D worlds and AI world studio'
          : 'World2Code — Mundos 3D jugables y estudio de mundos con IA',
        reelsstudio: 'ReelsStudio — Estudio 9:16 gratuito',
        moneyprinter: 'MoneyPrinter Turbo — Generador cortos 100% gratis',
        cinetic: 'Cinetic Studio — Animación IA, música y código editable',
        especial: 'Especial Champions League — Directo y Señales Verificadas',
        mi_lista: 'Mi lista — Películas, Series y Canales Guardados',
      };
      const title = `${worldLabels[target.world] || 'RiffanTV'} — RiffanTV`;
      result = {
        found: true,
        kind: 'world',
        route,
        world: {
          world: target.world,
          cineTab: target.cineTab,
          cineCategory: target.cineCategory,
          futbolTab: target.futbolTab,
        },
        og: {
          title,
          description: DEFAULT_OG_META.description,
          url: `${cleanOrigin}${route}`,
          type: 'website',
        },
      };
      break;
    }
    case 'room': {
      const route = buildCanonicalRoute({
        kind: 'room',
        roomId: target.roomId,
        tvMode: target.isTvMode,
        gameType: target.gameType,
      });
      result = {
        found: true,
        kind: 'room',
        route,
        og: {
          title: `Sala Privada ${target.roomId.toUpperCase()} — RiffanTV`,
          description:
            'Únete a esta sala privada en RiffanTV para ver películas, series, fútbol en directo o jugar con amigos en tiempo real.',
          url: `${cleanOrigin}${route}`,
          type: 'website',
        },
      };
      break;
    }
    case 'goalClip': {
      const route = `/gol/${encodeURIComponent(target.clipId)}`;
      let clipItem: any = null;
      let sharedItem: Awaited<ReturnType<typeof getSharedGoalRecord>> = null;
      try {
        const index = getAutoGoalClipsIndex();
        clipItem = index.find(
          (c: any) => c.id === target.clipId || c.clipFileName.includes(target.clipId)
        );
      } catch {
        // Fallback if index is empty
      }

      if (!clipItem) {
        sharedItem = await getSharedGoalRecord(target.clipId).catch(() => null);
      }

      if (clipItem) {
        const videoUrl = `${cleanOrigin}/api/clips/auto-goals/${encodeURIComponent(clipItem.id)}/video.mp4`;
        const posterUrl = clipItem.hasPoster
          ? `${cleanOrigin}/api/clips/auto-goals/${encodeURIComponent(clipItem.id)}/poster.jpg`
          : `${cleanOrigin}/assets/games/penalty/stadium_backdrop.webp`;
        result = {
          found: true,
          kind: 'goalClip',
          route,
          goalClip: { ...clipItem, videoUrl, posterUrl },
          og: {
            title: `⚽ ¡GOL! ${clipItem.goalScorer || clipItem.team} (${clipItem.matchMinute}') — ${clipItem.matchTeams || 'RiffanTV'}`,
            description: `Revive el gol de ${clipItem.team} en el minuto ${clipItem.matchMinute}' (${clipItem.scoreLine}). Clip DVR sincronizado automáticamente en RiffanTV.`,
            image: posterUrl,
            video: videoUrl,
            url: `${cleanOrigin}${route}`,
            type: 'video.other',
          },
        };
      } else if (sharedItem) {
        const videoUrl = `${cleanOrigin}/api/clips/shared/${encodeURIComponent(sharedItem.id)}/video.mp4`;
        const posterUrl = sharedItem.hasPoster
          ? `${cleanOrigin}/api/clips/shared/${encodeURIComponent(sharedItem.id)}/poster.jpg`
          : `${cleanOrigin}/assets/games/penalty/stadium_backdrop.webp`;
        result = {
          found: true,
          kind: 'goalClip',
          route,
          goalClip: { ...sharedItem, videoUrl, posterUrl },
          og: {
            title: `⚽ ${sharedItem.title} (${sharedItem.minuteLabel}) — ${sharedItem.matchTitle}`,
            description: `Revive este gol de ${sharedItem.matchTitle} (${sharedItem.scoreLabel || sharedItem.minuteLabel}) en RiffanTV.`,
            image: posterUrl,
            video: videoUrl,
            url: `${cleanOrigin}${route}`,
            type: 'video.other',
          },
        };
      } else {
        result = {
          found: true,
          kind: 'goalClip',
          route,
          og: {
            title: '⚽ Gol en Directo — RiffanTV Auto-DVR',
            description: 'Revive los goles sincronizados al instante en RiffanTV.',
            image: `${cleanOrigin}/assets/games/penalty/stadium_backdrop.webp`,
            url: `${cleanOrigin}${route}`,
            type: 'video.other',
          },
        };
      }
      break;
    }
    case 'system':
      result = {
        found: true,
        kind: 'system',
        route: pathname,
        og: {
          ...DEFAULT_OG_META,
          url: `${cleanOrigin}${pathname}`,
        },
      };
      break;
    case 'notFound':
      result = {
        found: false,
        kind: 'home',
        route: '/',
        og: {
          ...DEFAULT_OG_META,
          url: `${cleanOrigin}/`,
        },
      };
      break;
    default:
      result = {
        found: true,
        kind: 'home',
        route: '/',
        og: {
          ...DEFAULT_OG_META,
          url: `${cleanOrigin}/`,
        },
      };
      break;
  }

  const ttl = !result.found ? 2000 : result.kind === 'match' || result.kind === 'channel' ? 12_000 : undefined;
  deepLinkResolveCache.set(cacheKey, result, ttl);
  return result;
}

export function shouldInjectDeepLinkOg(pathname: string): boolean {
  const cleanPath = String(pathname || '/').split('?')[0];
  if (
    isExternalReservedPath(cleanPath) ||
    cleanPath.startsWith('/api/') ||
    cleanPath.startsWith('/assets/') ||
    cleanPath.startsWith('/src/') ||
    cleanPath.startsWith('/vendor/') ||
    cleanPath.startsWith('/@') ||
    cleanPath.startsWith('/node_modules/') ||
    /^\/(?:tv|tvlg|lgtv)(?:\/|$)/i.test(cleanPath)
  ) {
    return false;
  }
  if (/\.[a-z0-9]{1,8}$/i.test(cleanPath)) return false;
  return isDedicatedAppPath(cleanPath);
}

export async function resolveOpenGraphMetaForRequest(
  reqUrl: string,
  origin: string
): Promise<OpenGraphMeta | null> {
  try {
    const resolved = await Promise.race<ResolvedDeepLinkResult | null>([
      resolveDeepLinkTarget(reqUrl, origin),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 900)),
    ]);
    return resolved ? { ...resolved.og, initialPlayback: encodeInitialPlayback(reqUrl, resolved) } : null;
  } catch {
    return null;
  }
}

export function isMusicAppPath(pathname: string): boolean {
  const clean = String(pathname || '/').split('?')[0].toLowerCase().replace(/\/+$/, '') || '/';
  return clean === '/musica' || clean === '/music';
}

export function injectMusicPwaMeta(html: string, origin = PUBLIC_PRODUCTION_ORIGIN): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const musicIconAbs = `${cleanOrigin}/music-pwa-512x512.png`;
  let out = html;

  out = out.replace(
    /<title>[\s\S]*?<\/title>/i,
    '<title>Riffan Music — Audio 8D, Ecualizador, Letras y Radios 24/7</title>'
  );
  out = out.replace(
    /<meta\b[^>]*\bname=["']description["'][^>]*>/i,
    '<meta name="description" content="Riffan Music: plataforma musical Hi-Fi con Audio 8D binaural, ecualizador de 10 bandas, letras sincronizadas, videoclips y +70 radios 24/7." />'
  );
  out = out.replace(
    /<meta\b[^>]*\bproperty=["']og:title["'][^>]*>/i,
    '<meta property="og:title" content="Riffan Music — Audio 8D, Letras y Radios 24/7" />'
  );
  out = out.replace(
    /<meta\b[^>]*\bproperty=["']og:description["'][^>]*>/i,
    '<meta property="og:description" content="Música global Hi-Fi con Audio 8D HRTF, ecualizador de 10 bandas, letras en vivo y +70 radios mundiales." />'
  );
  out = out.replace(
    /<meta\b[^>]*\bname=["']theme-color["'][^>]*>/i,
    '<meta name="theme-color" content="#05080D" />'
  );
  out = out.replace(
    /<meta\b[^>]*\bname=["']apple-mobile-web-app-title["'][^>]*>/i,
    '<meta name="apple-mobile-web-app-title" content="Riffan Music" />'
  );
  out = out.replace(
    /<link\b[^>]*\brel=["']apple-touch-icon["'][^>]*>/i,
    '<link rel="apple-touch-icon" href="/music-apple-touch-icon.png" />'
  );
  out = out.replace(
    /<link\b[^>]*\btype=["']image\/svg\+xml["'][^>]*>/i,
    '<link rel="icon" type="image/svg+xml" href="/music-icon.svg" />'
  );
  out = out.replace(
    /<link\b[^>]*\bhref=["'][^"']*\/favicon-(?:16x16|32x32)\.png["'][^>]*>/gi,
    '<link rel="icon" type="image/png" sizes="192x192" href="/music-pwa-192x192.png" />'
  );
  if (/<link\b[^>]*\brel=["']manifest["'][^>]*>/i.test(out)) {
    out = out.replace(
      /<link\b[^>]*\brel=["']manifest["'][^>]*>/i,
      '<link rel="manifest" href="/music-manifest.webmanifest" />'
    );
  } else {
    out = out.replace(
      /<\/head>/i,
      '    <link rel="manifest" href="/music-manifest.webmanifest" />\n  </head>'
    );
  }
  if (!/property=["']og:image["']/i.test(out)) {
    out = out.replace(
      /<\/head>/i,
      `    <meta property="og:image" content="${escapeHtmlAttr(musicIconAbs)}" />\n  </head>`
    );
  }
  return out;
}

export function injectDynamicOgMeta(html: string, meta: OpenGraphMeta): string {
  const safeTitle = escapeHtmlAttr(meta.title || DEFAULT_OG_META.title);
  const safeDesc = escapeHtmlAttr(meta.description || DEFAULT_OG_META.description);
  const safeUrl = escapeHtmlAttr(meta.url || DEFAULT_OG_META.url);
  const safeImage = meta.image ? escapeHtmlAttr(meta.image) : '';
  const safeVideo = meta.video ? escapeHtmlAttr(meta.video) : '';
  const safeType = escapeHtmlAttr(meta.type || 'website');

  let out = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);

  out = out.replace(
    /<meta\b[^>]*\bname=["']description["'][^>]*>/i,
    `<meta name="description" content="${safeDesc}" />`
  );
  out = out.replace(
    /<meta\b[^>]*\bproperty=["']og:title["'][^>]*>/i,
    `<meta property="og:title" content="${safeTitle}" />`
  );
  out = out.replace(
    /<meta\b[^>]*\bproperty=["']og:description["'][^>]*>/i,
    `<meta property="og:description" content="${safeDesc}" />`
  );

  const hasOgUrl = /<meta\b[^>]*\bproperty=["']og:url["'][^>]*>/i.test(out);
  if (hasOgUrl) {
    out = out.replace(
      /<meta\b[^>]*\bproperty=["']og:url["'][^>]*>/i,
      `<meta property="og:url" content="${safeUrl}" />`
    );
  }
  const hasCanonical = /<link\b[^>]*\brel=["']canonical["'][^>]*>/i.test(out);
  if (hasCanonical) {
    out = out.replace(
      /<link\b[^>]*\brel=["']canonical["'][^>]*>/i,
      `<link rel="canonical" href="${safeUrl}" />`
    );
  }

  const extraTags: string[] = [
    `<meta property="og:type" content="${safeType}" />`,
    ...(hasOgUrl ? [] : [`<meta property="og:url" content="${safeUrl}" />`]),
    ...(hasCanonical ? [] : [`<link rel="canonical" href="${safeUrl}" />`]),
    `<meta property="og:site_name" content="RiffanTV" />`,
    `<meta name="twitter:card" content="${safeImage ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
  ];
  if (safeImage) {
    extraTags.push(`<meta property="og:image" content="${safeImage}" />`);
    extraTags.push(`<meta name="twitter:image" content="${safeImage}" />`);
  }
  if (safeVideo) {
    extraTags.push(`<meta property="og:video" content="${safeVideo}" />`);
    extraTags.push(`<meta property="og:video:type" content="video/mp4" />`);
  }

  if (meta.initialPlayback) {
    extraTags.push(`<script type="application/json" id="riffan-initial-playback">${meta.initialPlayback}</script>`);
  }
  out = out.replace(/<\/head>/i, () => `    ${extraTags.join('\n    ')}\n  </head>`);
  return out;
}

export function registerDeepLinkRoutes(
  app: express.Express,
  deps: { getPublicOrigin: (req: express.Request) => string }
): void {
  app.get('/api/resolve-link', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawPath = String(req.query.path || req.query.url || '/').trim() || '/';
    const origin = deps.getPublicOrigin(req);
    try {
      const resolved = await resolveDeepLinkTarget(rawPath, origin);
      return res.json({ success: true, ...resolved });
    } catch {
      return res.status(500).json({ success: false, found: false, route: '/' });
    }
  });
}
