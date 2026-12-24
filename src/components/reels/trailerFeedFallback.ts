import type { CatalogMovie } from '../../types';
import { safeFetchJson } from '../../utils/safeFetchJson';

export type TrailerFeedCategory =
  | 'trending'
  | 'upcoming'
  | 'action'
  | 'thriller'
  | 'scifi'
  | 'comedy'
  | 'animation';

export type TrailerFeedMediaFilter = 'all' | 'movie' | 'tv';

export interface YoutubeSearchCandidate {
  videoId?: string;
  title?: string;
  channel?: string;
  duration?: string;
}

interface YoutubeSearchResponse {
  success?: boolean;
  videos?: YoutubeSearchCandidate[];
}

interface CatalogListResponse {
  success?: boolean;
  movies?: CatalogMovie[];
  series?: CatalogMovie[];
  items?: CatalogMovie[];
}

export interface ResolvedTrailerFallbackItem {
  movie: CatalogMovie;
  videoId: string;
  backupVideoIds: string[];
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const trailerKeyCache = new Map<string, string[]>();

const CATEGORY_GENRE_TOKENS: Record<TrailerFeedCategory, readonly string[]> = {
  trending: [],
  upcoming: [],
  action: ['accion', 'acción', 'action', 'aventura', 'adventure', 'belica', 'war'],
  thriller: ['suspense', 'thriller', 'crimen', 'crime', 'misterio', 'mystery', 'terror', 'horror'],
  scifi: ['ciencia ficcion', 'ciencia ficción', 'sci-fi', 'science fiction', 'fantasia', 'fantasía', 'fantasy'],
  comedy: ['comedia', 'comedy', 'romance', 'familiar', 'family'],
  animation: ['animacion', 'animación', 'animation', 'anime'],
};

function normalizeText(raw: string | undefined | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function scoreYoutubeTrailerCandidate(
  candidate: YoutubeSearchCandidate,
  itemTitle: string,
  year: string
): number {
  const vid = String(candidate.videoId || '').trim();
  if (!YOUTUBE_ID_RE.test(vid)) return -999;

  const titleNorm = normalizeText(candidate.title);
  const channelNorm = normalizeText(candidate.channel);
  const targetNorm = normalizeText(itemTitle);
  let score = 0;

  if (/\b(official\s*trailer|trailer\s*oficial|final\s*trailer|teaser\s*trailer|avance\s*oficial)\b/.test(titleNorm)) {
    score += 45;
  } else if (/\b(trailer|teaser|avance|adelanto)\b/.test(titleNorm)) {
    score += 25;
  } else {
    score -= 20;
  }

  if (targetNorm) {
    const words = targetNorm.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    let matched = 0;
    for (const w of words) {
      if (titleNorm.includes(w)) matched += 1;
    }
    if (words.length > 0) {
      score += Math.round((matched / words.length) * 35);
    }
  }

  if (year && titleNorm.includes(year)) {
    score += 8;
  }

  if (/\b(espanol|castellano|latino|subtitulado|doblado)\b/.test(titleNorm)) {
    score += 6;
  }

  if (
    /\b(marvel|warner|universal|sony|netflix|disney|pixar|paramount|apple tv|hbo|max|prime video|lionsgate|a24|20th century|focus features|searchlight|mgm|columbia|dreamworks|sensacine|rottentomatoes|rotten tomatoes|ign|one media|kino)\b/.test(
      channelNorm
    )
  ) {
    score += 14;
  }

  if (
    /\b(reaction|reaccion|review|resena|analisis|ending explained|final explicado|full movie|pelicula completa|parody|parodia|fan made|concept trailer|gameplay|soundtrack|ost|edit|shorts|clip \d)\b/.test(
      titleNorm
    )
  ) {
    score -= 60;
  }

  // Penalize overly long videos (e.g. > 8 minutes) likely to be reviews/full videos
  const dur = String(candidate.duration || '').trim();
  const durParts = dur.split(':').map((p) => Number(p));
  if (durParts.length === 3) {
    score -= 50;
  } else if (durParts.length === 2 && Number.isFinite(durParts[0])) {
    if (durParts[0] >= 1 && durParts[0] <= 5) score += 8;
    else if (durParts[0] >= 8) score -= 40;
  }

  return score;
}

export function selectFallbackCatalogPool(
  movies: readonly CatalogMovie[],
  series: readonly CatalogMovie[],
  category: TrailerFeedCategory,
  mediaFilter: TrailerFeedMediaFilter
): CatalogMovie[] {
  const combined: CatalogMovie[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: CatalogMovie, forcedMediaType?: 'movie' | 'tv') => {
    const mediaType: 'movie' | 'tv' =
      forcedMediaType ?? (item.mediaType === 'tv' ? 'tv' : 'movie');
    if (mediaFilter !== 'all' && mediaType !== mediaFilter) return;
    if (!item.title || (!item.poster && !item.backdrop)) return;
    const key = `${mediaType}:${item.tmdbId || normalizeText(item.title)}`;
    if (seen.has(key)) return;
    seen.add(key);
    combined.push({ ...item, mediaType });
  };

  if (mediaFilter === 'tv') {
    for (const s of series) pushUnique(s, 'tv');
    for (const m of movies) {
      if (m.mediaType === 'tv') pushUnique(m, 'tv');
    }
  } else if (mediaFilter === 'movie') {
    for (const m of movies) {
      if (m.mediaType !== 'tv') pushUnique(m, 'movie');
    }
  } else {
    const maxLen = Math.max(movies.length, series.length);
    for (let i = 0; i < maxLen; i += 1) {
      if (movies[i]) pushUnique(movies[i]);
      if (series[i]) pushUnique(series[i], 'tv');
    }
  }

  const tokens = CATEGORY_GENRE_TOKENS[category] || [];
  let filtered = combined;

  if (category === 'upcoming') {
    const minYear = new Date().getFullYear();
    const upcoming = combined.filter((item) => {
      const y = Number.parseInt(String(item.year || ''), 10);
      return Number.isFinite(y) && y >= minYear;
    });
    if (upcoming.length >= 4) {
      filtered = upcoming;
    }
  } else if (tokens.length > 0) {
    const byGenre = combined.filter((item) => {
      const hay = normalizeText(
        `${(item.genres || []).join(' ')} ${item.overview || ''} ${item.title || ''}`
      );
      return tokens.some((tok) => hay.includes(tok));
    });
    if (byGenre.length >= 3) {
      filtered = byGenre;
    }
  }

  return filtered;
}

async function resolveYoutubeKeysForMovie(
  movie: CatalogMovie,
  lang: string,
  signal: AbortSignal
): Promise<string[]> {
  const year = String(movie.year || '').match(/\d{4}/)?.[0] || '';
  const cacheKey = `${normalizeText(movie.title)}|${year}|${movie.mediaType || 'movie'}`;
  const cached = trailerKeyCache.get(cacheKey);
  if (cached) return cached;

  const isSpanish = lang === 'es' || lang === 'ca';
  const queries = [
    `${movie.title} ${year} ${isSpanish ? 'trailer oficial' : 'official trailer'}`.trim(),
    `${movie.originalTitle || movie.title} ${year} official trailer`.trim(),
  ];

  const scored: Array<{ videoId: string; score: number }> = [];
  const seenIds = new Set<string>();

  for (const q of queries) {
    if (signal.aborted) break;
    const { ok, data } = await safeFetchJson<YoutubeSearchResponse>(
      `/api/catalog/youtube?q=${encodeURIComponent(q)}`,
      { signal, timeoutMs: 8000, retries: 0 }
    );
    if (!ok || !data?.success || !Array.isArray(data.videos)) continue;
    for (const candidate of data.videos.slice(0, 8)) {
      const vid = String(candidate.videoId || '').trim();
      if (!YOUTUBE_ID_RE.test(vid) || seenIds.has(vid)) continue;
      const score = scoreYoutubeTrailerCandidate(candidate, movie.title, year);
      if (score >= 10) {
        seenIds.add(vid);
        scored.push({ videoId: vid, score });
      }
    }
    if (scored.some((item) => item.score >= 55)) break;
  }

  scored.sort((a, b) => b.score - a.score);
  const keys = scored.slice(0, 3).map((s) => s.videoId);
  if (keys.length > 0) {
    trailerKeyCache.set(cacheKey, keys);
  }
  return keys;
}

export async function fetchClientFallbackTrailersPage(opts: {
  movies: readonly CatalogMovie[];
  series: readonly CatalogMovie[];
  category: TrailerFeedCategory;
  mediaFilter: TrailerFeedMediaFilter;
  page: number;
  lang: string;
  signal: AbortSignal;
}): Promise<{ items: ResolvedTrailerFallbackItem[]; hasMore: boolean }> {
  let moviePool = opts.movies;
  let seriesPool = opts.series;

  // If the client quickPool has not populated yet, fetch directly from catalog endpoints.
  if (moviePool.length === 0 && opts.mediaFilter !== 'tv') {
    const { ok, data } = await safeFetchJson<CatalogListResponse>(
      '/api/catalog/movies?page=1&sort=trending',
      { signal: opts.signal, timeoutMs: 8000, retries: 0 }
    );
    if (ok && data) {
      moviePool = Array.isArray(data.movies)
        ? data.movies
        : Array.isArray(data.items)
          ? data.items
          : [];
    }
  }
  if (seriesPool.length === 0 && opts.mediaFilter !== 'movie') {
    const { ok, data } = await safeFetchJson<CatalogListResponse>(
      '/api/catalog/series?page=1&sort=trending',
      { signal: opts.signal, timeoutMs: 8000, retries: 0 }
    );
    if (ok && data) {
      seriesPool = Array.isArray(data.series)
        ? data.series
        : Array.isArray(data.items)
          ? data.items
          : [];
    }
  }
  if (opts.signal.aborted) return { items: [], hasMore: false };

  const pool = selectFallbackCatalogPool(moviePool, seriesPool, opts.category, opts.mediaFilter);
  if (pool.length === 0) return { items: [], hasMore: false };

  const pageSize = 6;
  const start = Math.max(0, (opts.page - 1) * pageSize);
  const slice = pool.slice(start, start + pageSize);
  if (slice.length === 0) return { items: [], hasMore: false };

  const resolved = await Promise.all(
    slice.map(async (movie): Promise<ResolvedTrailerFallbackItem | null> => {
      const keys = await resolveYoutubeKeysForMovie(movie, opts.lang, opts.signal);
      if (keys.length === 0) return null;
      return {
        movie,
        videoId: keys[0],
        backupVideoIds: keys.slice(1),
      };
    })
  );

  const items = resolved.filter((r): r is ResolvedTrailerFallbackItem => r !== null);
  return {
    items,
    hasMore: start + pageSize < pool.length,
  };
}
