/**
 * @module server/services/movidyCatalogService
 * @description Scraper and parser for Movidy Spanish cinema catalog feeds.
 */
import { logger } from '../utils/logger.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import {
  MOVIDY_ORIGIN,
  fetchMovidyWithMirrorFailover,
  parseMovidyCardsFromHtml,
} from '../extractors/bingetrixMovidy.ts';
import { MOVIDY_GENRE_SLUGS } from '../data/vodConstants.ts';

export interface MovidyCatalogItem {
  id: string;
  mediaType: 'movie';
  title: string;
  originalTitle: string;
  altTitle?: string;
  year: string;
  rating: string;
  overview: string;
  poster: string;
  backdrop: string;
  movidyUrl: string;
  languages: string[];
}

const movidyCatalogCache = new LruTtlCache<string, { movies: MovidyCatalogItem[]; hasMore: boolean }>(
  150,
  10 * 60 * 1000
);

export function resetMovidyCatalogCache(): void {
  movidyCatalogCache.clear();
}

export async function scrapeMovidyCatalog(opts: {
  category: string;
  page: number;
  query: string;
  bypassCache?: boolean;
}): Promise<{ movies: MovidyCatalogItem[]; hasMore: boolean }> {
  try {
    const { category, page, query, bypassCache } = opts;
    const cleanQ = String(query || '').trim();
    const cacheKey = `${category || 'all'}:${page}:${cleanQ.toLowerCase()}`;
    if (!bypassCache) {
      const cached = movidyCatalogCache.get(cacheKey);
      if (cached) return cached;
    }

    let relPath = '/pelis/';

    if (cleanQ) {
      relPath =
        page > 1
          ? `/page/${page}/?s=${encodeURIComponent(cleanQ)}`
          : `/?s=${encodeURIComponent(cleanQ)}`;
    } else if (MOVIDY_GENRE_SLUGS[category]) {
      const slug = MOVIDY_GENRE_SLUGS[category];
      relPath = page > 1 ? `/genero/${slug}/page/${page}` : `/genero/${slug}/`;
    } else {
      relPath = page > 1 ? `/pelis/page/${page}` : '/pelis/';
    }

    const html = await fetchMovidyWithMirrorFailover(relPath, '/', 4500);
    if (!html) return { movies: [], hasMore: false };

    const parsedCards = parseMovidyCardsFromHtml(html, MOVIDY_ORIGIN);
    const movies: MovidyCatalogItem[] = parsedCards.map((card) => {
      const proxiedPoster = card.posterUrl
        ? `/api/img-proxy?url=${encodeURIComponent(card.posterUrl)}`
        : '';
      return {
        id: `movidy-${card.slug}`,
        mediaType: 'movie',
        title: card.title,
        originalTitle: card.originalTitle,
        altTitle: card.altTitle,
        year: card.year || 'HD',
        rating: '',
        overview:
          'Disponible en reproducción directa HLS sin anuncios en Español (Castellano, Latino y VOSE vía Movidy + Embed69).',
        poster: proxiedPoster,
        backdrop: proxiedPoster,
        movidyUrl: card.movidyUrl,
        languages: ['Castellano', 'Latino', 'VOSE'],
      };
    });

    const hasNextPage = html.includes(`/page/${page + 1}`);
    const result = { movies, hasMore: hasNextPage && movies.length > 0 };
    if (movies.length > 0) {
      movidyCatalogCache.set(cacheKey, result);
    }
    return result;
  } catch (err) {
    logger.warn({ err }, 'scrapeMovidyCatalog error');
    return { movies: [], hasMore: false };
  }
}
