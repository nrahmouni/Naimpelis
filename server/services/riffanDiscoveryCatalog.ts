import { isPostgresReady, pgQuery } from '../db/postgresClient.ts';
import {
  audioMatchesVariant,
  normalizeDiscoveryText,
  type DiscoveryIntent,
} from '../../shared/riffanDiscovery.ts';

export interface DiscoveryCatalogItem {
  id: string;
  tmdbId: number | null;
  mediaType: 'movie' | 'tv';
  title: string;
  originalTitle: string | null;
  year: number | null;
  overview: string;
  poster: string;
  backdrop: string;
  rating: number;
  popularity: number;
  runtimeMin: number | null;
  genres: string[];
  languages: string[];
  audioTracks: string[];
}

export interface DiscoveryWatchSignal {
  itemId: string;
  tmdbId: number | null;
  title: string;
  mediaType: string;
  progressPct: number;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((entry) => String(entry)) : [];
}

function mapMovie(row: Record<string, unknown>): DiscoveryCatalogItem {
  return {
    id: String(row.id),
    tmdbId: row.tmdb_id !== null && row.tmdb_id !== undefined ? Number(row.tmdb_id) : null,
    mediaType: 'movie',
    title: String(row.title || ''),
    originalTitle: row.original_title ? String(row.original_title) : null,
    year: row.year !== null && row.year !== undefined ? Number(row.year) : null,
    overview: String(row.overview || ''),
    poster: String(row.poster_url || ''),
    backdrop: String(row.backdrop_url || ''),
    rating: Number(row.rating) || 0,
    popularity: Number(row.popularity) || 0,
    runtimeMin: row.runtime_min !== null && row.runtime_min !== undefined ? Number(row.runtime_min) : null,
    genres: asStringArray(row.genres),
    languages: asStringArray(row.languages),
    audioTracks: asStringArray(row.audio_tracks),
  };
}

function mapSeries(row: Record<string, unknown>): DiscoveryCatalogItem {
  return {
    id: String(row.id),
    tmdbId: row.tmdb_id !== null && row.tmdb_id !== undefined ? Number(row.tmdb_id) : null,
    mediaType: 'tv',
    title: String(row.title || ''),
    originalTitle: row.original_title ? String(row.original_title) : null,
    year: row.year !== null && row.year !== undefined ? Number(row.year) : null,
    overview: String(row.overview || ''),
    poster: String(row.poster_url || ''),
    backdrop: String(row.backdrop_url || ''),
    rating: Number(row.rating) || 0,
    popularity: Number(row.popularity) || 0,
    runtimeMin: null,
    genres: asStringArray(row.genres),
    languages: asStringArray(row.languages),
    audioTracks: [],
  };
}

export function itemMatchesIntent(item: DiscoveryCatalogItem, intent: DiscoveryIntent): boolean {
  if (intent.mediaType !== 'all' && item.mediaType !== intent.mediaType) return false;
  if (intent.yearFrom && (item.year == null || item.year < intent.yearFrom)) return false;
  if (intent.yearTo && (item.year == null || item.year > intent.yearTo)) return false;
  if (intent.maxRuntimeMin && item.runtimeMin != null && item.runtimeMin > intent.maxRuntimeMin) return false;
  if (intent.minRuntimeMin && item.runtimeMin != null && item.runtimeMin < intent.minRuntimeMin) return false;
  if (intent.genres.length) {
    const genres = item.genres.map((g) => normalizeDiscoveryText(g));
    const wanted = intent.genres.map((g) => normalizeDiscoveryText(g));
    const aliases: Record<string, string[]> = {
      horror: ['horror', 'terror'],
      thriller: ['thriller', 'suspense'],
      action: ['action', 'accion'],
      comedy: ['comedy', 'comedia'],
      'science fiction': ['science fiction', 'sci fi', 'ciencia ficcion'],
    };
    const hit = wanted.some((genre) => {
      const group = aliases[genre] || [genre];
      return genres.some((value) => group.some((alias) => value.includes(alias)));
    });
    if (!hit) return false;
  }
  if (intent.moods.includes('psychological') || intent.moods.includes('twist')) {
    const text = normalizeDiscoveryText(item.title + ' ' + item.overview + ' ' + item.genres.join(' '));
    if (intent.moods.includes('psychological') && !/(psicolog|psychological|mente|mind)/.test(text) && !item.genres.some((g) => /thriller|mystery/i.test(g))) {
      return false;
    }
  }
  const audio = audioMatchesVariant(intent.audio, item.languages, item.audioTracks);
  if (!audio.match) return false;
  if (intent.keywords.length && !intent.genres.length) {
    const hay = normalizeDiscoveryText([item.title, item.originalTitle || '', item.overview].join(' '));
    if (!intent.keywords.some((keyword) => hay.includes(keyword))) return false;
  }
  return true;
}

export function scoreDiscoveryItem(
  item: DiscoveryCatalogItem,
  intent: DiscoveryIntent,
  preferredGenres: string[],
): number {
  let score = item.popularity + item.rating * 4;
  const audio = audioMatchesVariant(intent.audio, item.languages, item.audioTracks);
  if (audio.exact) score += 40;
  else if (intent.audio && audio.match) score += 12;
  if (intent.genres.some((genre) => item.genres.some((value) => normalizeDiscoveryText(value).includes(normalizeDiscoveryText(genre))))) {
    score += 25;
  }
  if (preferredGenres.some((genre) => item.genres.includes(genre))) score += 18;
  if (intent.moods.includes('twist') && /giro|twist|inesperad/i.test(item.overview)) score += 10;
  if (intent.maxRuntimeMin && item.runtimeMin != null && item.runtimeMin <= intent.maxRuntimeMin) score += 8;
  return score;
}

export async function searchDiscoveryCatalog(intent: DiscoveryIntent, limit = 48): Promise<DiscoveryCatalogItem[]> {
  if (!isPostgresReady()) return [];
  const items = await searchDiscoveryCatalogStrict(intent, limit);
  // MEJORA: fallback por keywords cuando el filtro estricto (que exige genero en PG)
  // devuelve 0. Causa: la mayoria de filas de movies/series tienen genres = '[]'
  // (sin enriquecer), asi que el EXISTS(...) sobre jsonb nunca matchea y las
  // busquedas naturales ("ciencia ficcion tipo interstellar") terminaban en 0
  // resultados. El fallback relaja el genero y busca por titulo/overview/keywords.
  if (!items.length && intent.genres.length) {
    const relaxed = await searchDiscoveryCatalogStrict(
      { ...intent, genres: [] },
      limit,
    );
    if (relaxed.length) return relaxed;
  }
  return items;
}

async function searchDiscoveryCatalogStrict(intent: DiscoveryIntent, limit = 48): Promise<DiscoveryCatalogItem[]> {
  const movieWanted = intent.mediaType !== 'tv';
  const seriesWanted = intent.mediaType !== 'movie';
  const items: DiscoveryCatalogItem[] = [];

  if (movieWanted) {
    const params: unknown[] = [];
    const conds = ['is_active = TRUE', 'merged_into_id IS NULL'];
    let idx = 1;
    if (intent.yearFrom) {
      conds.push(`year >= $${idx++}`);
      params.push(intent.yearFrom);
    }
    if (intent.yearTo) {
      conds.push(`year <= $${idx++}`);
      params.push(intent.yearTo);
    }
    if (intent.maxRuntimeMin) {
      conds.push(`(runtime_min IS NULL OR runtime_min <= $${idx++})`);
      params.push(intent.maxRuntimeMin);
    }
    if (intent.minRuntimeMin) {
      conds.push(`(runtime_min IS NULL OR runtime_min >= $${idx++})`);
      params.push(intent.minRuntimeMin);
    }
    if (intent.genres.length) {
      conds.push(`EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(genres) AS g(val)
        WHERE LOWER(g.val) LIKE ANY($${idx++}::text[])
      )`);
      params.push(intent.genres.map((genre) => '%' + genre.toLowerCase() + '%'));
    }
    if (intent.leftoverQuery && !intent.genres.length) {
      conds.push(`(normalized_title LIKE $${idx} OR LOWER(title) LIKE $${idx} OR LOWER(overview) LIKE $${idx})`);
      params.push('%' + intent.leftoverQuery + '%');
      idx += 1;
    }
    params.push(Math.max(limit, 24));
    const res = await pgQuery<Record<string, unknown>>(
      `SELECT id, tmdb_id, title, original_title, year, overview, poster_url, backdrop_url,
              rating, popularity, runtime_min, genres, languages, audio_tracks
         FROM movies
        WHERE ${conds.join(' AND ')}
        ORDER BY popularity DESC, rating DESC
        LIMIT $${idx}`,
      params,
      'riffan_discovery_movies',
    );
    items.push(...(res?.rows || []).map(mapMovie));
  }

  if (seriesWanted) {
    const params: unknown[] = [];
    const conds = ['is_active = TRUE', 'merged_into_id IS NULL'];
    let idx = 1;
    if (intent.yearFrom) {
      conds.push(`year >= $${idx++}`);
      params.push(intent.yearFrom);
    }
    if (intent.yearTo) {
      conds.push(`year <= $${idx++}`);
      params.push(intent.yearTo);
    }
    if (intent.genres.length) {
      conds.push(`EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(genres) AS g(val)
        WHERE LOWER(g.val) LIKE ANY($${idx++}::text[])
      )`);
      params.push(intent.genres.map((genre) => '%' + genre.toLowerCase() + '%'));
    }
    params.push(Math.max(12, Math.floor(limit / 2)));
    const res = await pgQuery<Record<string, unknown>>(
      `SELECT id, tmdb_id, title, original_title, year, overview, poster_url, backdrop_url,
              rating, popularity, genres, languages
         FROM series
        WHERE ${conds.join(' AND ')}
        ORDER BY popularity DESC, rating DESC
        LIMIT $${idx}`,
      params,
      'riffan_discovery_series',
    );
    items.push(...(res?.rows || []).map(mapSeries));
  }

  return items.filter((item) => itemMatchesIntent(item, intent)).slice(0, limit * 2);
}

export async function loadDiscoveryWatchHistory(uid: string): Promise<DiscoveryWatchSignal[]> {
  if (!uid || !isPostgresReady()) return [];
  const res = await pgQuery<Record<string, unknown>>(
    `SELECT item_id, tmdb_id, title, media_type, progress_pct
       FROM playback_history
      WHERE uid = $1
      ORDER BY watched_at DESC
      LIMIT 80`,
    [uid.slice(0, 80)],
    'riffan_discovery_history',
  );
  return (res?.rows || []).map((row) => ({
    itemId: String(row.item_id),
    tmdbId: row.tmdb_id !== null && row.tmdb_id !== undefined ? Number(row.tmdb_id) : null,
    title: String(row.title || ''),
    mediaType: String(row.media_type || 'movie'),
    progressPct: Number(row.progress_pct) || 0,
  }));
}

export async function recommendDiscoveryCatalog(
  preferredGenres: string[],
  excludeIds: Set<string>,
  limit = 24,
): Promise<DiscoveryCatalogItem[]> {
  if (!isPostgresReady()) return [];
  const params: unknown[] = [];
  const conds = ['is_active = TRUE', 'merged_into_id IS NULL'];
  let idx = 1;
  if (preferredGenres.length) {
    conds.push(`EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(genres) AS g(val)
      WHERE g.val = ANY($${idx++}::text[])
    )`);
    params.push(preferredGenres);
  }
  params.push(limit + excludeIds.size);
  const res = await pgQuery<Record<string, unknown>>(
    `SELECT id, tmdb_id, title, original_title, year, overview, poster_url, backdrop_url,
            rating, popularity, runtime_min, genres, languages, audio_tracks
       FROM movies
      WHERE ${conds.join(' AND ')}
      ORDER BY popularity DESC, rating DESC
      LIMIT $${idx}`,
    params,
    'riffan_discovery_recommend',
  );
  return (res?.rows || []).map(mapMovie).filter((item) => !excludeIds.has(item.id)).slice(0, limit);
}
