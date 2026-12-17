import type { CatalogMovie } from '../types';
import {
  SEARCH_ALIASES,
  classifyCatalogAvailability,
  compactSearchText,
  correctUniversalSearchTypos,
  damerauLevenshteinDistance,
  expandSearchQueryAliases,
  levenshteinDistance,
  mergeAndRankUniversalItems,
  normalizeSearchText,
  parseUniversalSearchQuery,
  scoreUniversalCatalogItem,
  type ParsedUniversalQuery,
} from '../shared/universalSearch';

export {
  SEARCH_ALIASES,
  classifyCatalogAvailability,
  compactSearchText,
  correctUniversalSearchTypos,
  damerauLevenshteinDistance,
  expandSearchQueryAliases,
  levenshteinDistance,
  normalizeSearchText,
  parseUniversalSearchQuery,
  type ParsedUniversalQuery,
};

export function scoreCatalogItemForQuery(
  item: Pick<
    CatalogMovie,
    | 'title'
    | 'originalTitle'
    | 'altTitle'
    | 'alternativeTitles'
    | 'overview'
    | 'rating'
    | 'is4k'
    | 'tmdbId'
    | 'imdbId'
    | 'year'
    | 'releaseDate'
    | 'availabilityStatus'
    | 'directPlaybackUrl'
    | 'movidyUrl'
    | 'gnulaUrl'
    | 'vestUrl'
    | 'xtreamProviderId'
    | 'xtreamSeriesId'
    | 'platform'
    | 'playableSources'
    | 'catalogSources'
  > & { poster?: string; popularity?: number; voteCount?: number },
  rawQuery: string,
  options?: { prefer4k?: boolean }
): number {
  return scoreUniversalCatalogItem(item, rawQuery, options);
}

export function mergeAndRankCatalogResults(
  remoteItems: CatalogMovie[],
  localItems: CatalogMovie[],
  rawQuery: string,
  options?: {
    limit?: number;
    prefer4k?: boolean;
    minLocalScore?: number;
    minRemoteScore?: number;
    expectedMediaType?: 'movie' | 'tv';
  }
): CatalogMovie[] {
  return mergeAndRankUniversalItems(remoteItems, localItems, rawQuery, options);
}
