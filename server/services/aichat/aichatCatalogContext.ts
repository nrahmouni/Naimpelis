import { pgQuery } from '../../db/postgresClient.ts';
import type { AiChatCatalogHit } from '../../../shared/aichat.ts';

export type AiChatCatalogSearch = (query: string, limit?: number) => Promise<AiChatCatalogHit[]>;

let searchImpl: AiChatCatalogSearch | null = null;

export function setAiChatCatalogSearchForTests(next: AiChatCatalogSearch | null): void {
  searchImpl = next;
}

function likeQuery(query: string): string {
  return `%${query.replace(/[%_]/g, '').slice(0, 80)}%`;
}

export function extractCatalogQuery(text: string): string {
  return text
    .replace(/[¿?¡!.,;:()[\]{}"']/g, ' ')
    .replace(/\b(qué|que|cuál|cual|cómo|como|dónde|donde|película|pelicula|serie|film|movie|recomienda|recomiéndame|catalogo|catálogo|riffantv|biblioteca|ver|mira)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

async function searchPostgresCatalog(query: string, limit = 8): Promise<AiChatCatalogHit[]> {
  const needle = extractCatalogQuery(query);
  if (needle.length < 2) return [];
  const like = likeQuery(needle);
  const hits: AiChatCatalogHit[] = [];

  const movies = await pgQuery<{
    id: string;
    tmdb_id: number | null;
    title: string;
    year: number | null;
    overview: string | null;
    rating: number | null;
  }>(
    `SELECT id, tmdb_id, title, year, overview, rating
       FROM movies
      WHERE is_active = TRUE
        AND merged_into_id IS NULL
        AND (LOWER(title) LIKE LOWER($1) OR LOWER(COALESCE(original_title, '')) LIKE LOWER($1) OR LOWER(COALESCE(overview, '')) LIKE LOWER($1))
      ORDER BY popularity DESC NULLS LAST, rating DESC NULLS LAST
      LIMIT $2`,
    [like, limit],
    'aichat_catalog_movies',
  );

  for (const row of movies?.rows || []) {
    hits.push({
      id: String(row.id),
      tmdbId: row.tmdb_id ?? null,
      mediaType: 'movie',
      title: String(row.title || ''),
      year: row.year ?? null,
      overview: String(row.overview || '').slice(0, 280),
      rating: row.rating ?? null,
    });
  }

  const series = await pgQuery<{
    id: string;
    tmdb_id: number | null;
    title: string;
    year: number | null;
    overview: string | null;
    rating: number | null;
  }>(
    `SELECT id, tmdb_id, title, year, overview, rating
       FROM series
      WHERE is_active = TRUE
        AND merged_into_id IS NULL
        AND (LOWER(title) LIKE LOWER($1) OR LOWER(COALESCE(original_title, '')) LIKE LOWER($1) OR LOWER(COALESCE(overview, '')) LIKE LOWER($1))
      ORDER BY popularity DESC NULLS LAST, rating DESC NULLS LAST
      LIMIT $2`,
    [like, Math.max(4, Math.floor(limit / 2))],
    'aichat_catalog_series',
  );

  for (const row of series?.rows || []) {
    hits.push({
      id: String(row.id),
      tmdbId: row.tmdb_id ?? null,
      mediaType: 'series',
      title: String(row.title || ''),
      year: row.year ?? null,
      overview: String(row.overview || '').slice(0, 280),
      rating: row.rating ?? null,
    });
  }

  return hits.slice(0, limit);
}

export async function searchAiChatCatalog(query: string, limit = 8): Promise<AiChatCatalogHit[]> {
  if (searchImpl) return searchImpl(query, limit);
  try {
    return await searchPostgresCatalog(query, limit);
  } catch {
    return [];
  }
}

export function formatCatalogContext(hits: AiChatCatalogHit[]): string {
  if (!hits.length) return '';
  const lines = hits.map((hit, index) => {
    const year = hit.year ? ` (${hit.year})` : '';
    const rating = hit.rating != null ? ` · ${hit.rating}` : '';
    const kind = hit.mediaType === 'series' ? 'Serie' : 'Película';
    return `${index + 1}. [${kind}] ${hit.title}${year}${rating}\n${hit.overview || 'Sin sinopsis.'}`;
  });
  return [
    'Contexto del catálogo PostgreSQL de RiffanTV. Usa solo estos títulos si el usuario pregunta por la biblioteca:',
    ...lines,
  ].join('\n');
}
