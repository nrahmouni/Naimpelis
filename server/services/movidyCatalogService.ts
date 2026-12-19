/**
 * @module server/services/movidyCatalogService
 * @description Scraper and parser for Movidy Spanish cinema catalog feeds.
 */
import { logger } from '../utils/logger.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import {
  MOVIDY_ORIGIN,
  fetchMovidyPageMetadata,
  fetchMovidyWithMirrorFailover,
  parseMovidyCardsFromHtml,
} from '../extractors/bingetrixMovidy.ts';
import { MOVIDY_GENRE_SLUGS } from '../data/vodConstants.ts';

export interface MovidyCatalogItem {
  id: string;
  mediaType: 'movie' | 'tv';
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

function normMovidySearchText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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

    if (cleanQ && movies.length > 0) {
      const normQ = normMovidySearchText(cleanQ);
      const qTokens = normQ.split(' ').filter((t) => t.length >= 2);
      const closeMatches = movies
        .filter((item) => {
          const tNorm = normMovidySearchText(`${item.title} ${item.originalTitle} ${item.altTitle || ''}`);
          if (!tNorm) return false;
          if (normQ && (tNorm.includes(normQ) || normQ.includes(tNorm))) return true;
          return qTokens.length > 0 && qTokens.every((tk) => tNorm.includes(tk));
        })
        .slice(0, 3);
      if (closeMatches.length > 0) {
        let metaTimer: ReturnType<typeof setTimeout> | null = null;
        await Promise.race([
          Promise.all(
            closeMatches.map(async (item) => {
              const meta = await fetchMovidyPageMetadata(item.movidyUrl).catch(() => null);
              if (meta?.isTvShow) {
                item.mediaType = 'tv';
              }
              if (meta?.year && /^\d{4}$/.test(meta.year) && (!item.year || item.year === 'HD')) {
                item.year = meta.year;
              }
            })
          ),
          new Promise<void>((resolve) => {
            metaTimer = setTimeout(resolve, 1400);
            metaTimer.unref?.();
          }),
        ]).finally(() => {
          if (metaTimer) clearTimeout(metaTimer);
        });
      }
    }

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
