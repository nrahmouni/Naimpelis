/**
 * @module server/services/xtreamVodMatcher
 * @description Fast in-memory indexing, search candidates, and token cache for Xtream VOD movies and live streams.
 */

export interface IndexedVodMovie {
  streamId: number | string;
  name: string;
  normalizedTitle: string;
  year?: number;
  containerExtension: string;
  streamIcon?: string;
  rating?: number;
  addedAt?: number;
  categoryId?: string;
}

export interface SearchCandidateQueryOpts {
  limit?: number;
  categoryId?: string;
  year?: number;
  minRating?: number;
}

const indexedVodMoviesCache: IndexedVodMovie[] = [];
let lastIndexedAt = 0;

/**
 * In-memory token cache for live stream authentication tokens and stream URLs
 */
export const cachedLiveTokenMap = new Map<string, { token: string; expiresAt: number; streamUrl?: string }>();

/**
 * Retrieve the current set of pre-indexed VOD movies
 */
export function getIndexedVodMovies(): readonly IndexedVodMovie[] {
  return indexedVodMoviesCache;
}

/**
 * Update or seed the indexed VOD movie catalog
 */
export function setIndexedVodMovies(movies: IndexedVodMovie[]): void {
  indexedVodMoviesCache.length = 0;
  indexedVodMoviesCache.push(...movies);
  lastIndexedAt = Date.now();
}

/**
 * Normalize title strings for fuzzy/prefix candidate matching
 */
function normalizeIndexTitle(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .trim();
}

/**
 * Fast search index lookup over indexed VOD movie candidates
 */
export function querySearchIndexCandidates(
  query: string,
  opts?: SearchCandidateQueryOpts
): IndexedVodMovie[] {
  const normQuery = normalizeIndexTitle(query);
  if (!normQuery) return [];

  const limit = opts?.limit ?? 40;
  const targetYear = opts?.year;
  const targetCat = opts?.categoryId;

  const results: IndexedVodMovie[] = [];
  for (let i = 0; i < indexedVodMoviesCache.length; i++) {
    const item = indexedVodMoviesCache[i];
    if (targetCat && item.categoryId !== targetCat) continue;
    if (targetYear && item.year && Math.abs(item.year - targetYear) > 1) continue;

    if (item.normalizedTitle.includes(normQuery)) {
      results.push(item);
      if (results.length >= limit) break;
    }
  }

  return results;
}

/**
 * Cache an authenticated live stream token or URL with expiration
 */
export function cacheLiveToken(channelId: string, token: string, ttlMs: number = 300_000, streamUrl?: string): void {
  cachedLiveTokenMap.set(channelId, {
    token,
    expiresAt: Date.now() + ttlMs,
    streamUrl,
  });
}

/**
 * Retrieve cached live stream token if still valid
 */
export function getCachedLiveToken(channelId: string): { token: string; streamUrl?: string } | null {
  const entry = cachedLiveTokenMap.get(channelId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cachedLiveTokenMap.delete(channelId);
    return null;
  }
  return { token: entry.token, streamUrl: entry.streamUrl };
}
