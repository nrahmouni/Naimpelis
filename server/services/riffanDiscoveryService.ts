import {
  parseDiscoveryQuery,
  type DiscoveryIntent,
} from '../../shared/riffanDiscovery.ts';
import {
  enrichDiscoveryIntentWithAi,
  isDiscoveryAiEnabled,
  rerankWithNvidiaEmbeddings,
} from './riffanDiscoveryAi.ts';
import {
  DISCOVERY_RESULT_TTL_MS,
  discoveryCacheGet,
  discoveryCacheSet,
} from './riffanDiscoveryCache.ts';
import {
  itemMatchesIntent,
  loadDiscoveryWatchHistory,
  loadFallbackDiscoveryCatalog,
  recommendDiscoveryCatalog,
  scoreDiscoveryItem,
  searchDiscoveryCatalog,
  type DiscoveryCatalogItem,
  type DiscoveryWatchSignal,
} from './riffanDiscoveryCatalog.ts';

export interface DiscoverySearchHit {
  id: string;
  tmdbId?: number;
  mediaType: 'movie' | 'tv';
  title: string;
  originalTitle?: string;
  year: string;
  rating: string;
  overview: string;
  poster: string;
  backdrop: string;
  languages: string[];
  genres: string[];
  runtimeMin?: number | null;
  score: number;
}

export interface DiscoverySearchResult {
  query: string;
  intent: DiscoveryIntent;
  path: 'postgres' | 'postgres+ai';
  aiEnabled: boolean;
  aiProvider: string | null;
  excludeWatched: boolean;
  movies: DiscoverySearchHit[];
  series: DiscoverySearchHit[];
  total: number;
  cache: 'hit' | 'miss';
}

export interface DiscoveryDependencies {
  searchCatalog: (intent: DiscoveryIntent, limit: number) => Promise<DiscoveryCatalogItem[]>;
  recommendCatalog: (
    preferredGenres: string[],
    excludeIds: Set<string>,
    limit: number,
  ) => Promise<DiscoveryCatalogItem[]>;
  loadHistory: (uid: string) => Promise<DiscoveryWatchSignal[]>;
}

const defaultDeps: DiscoveryDependencies = {
  searchCatalog: searchDiscoveryCatalog,
  recommendCatalog: recommendDiscoveryCatalog,
  loadHistory: loadDiscoveryWatchHistory,
};

let deps: DiscoveryDependencies = defaultDeps;
let memoryCatalog: DiscoveryCatalogItem[] | null = null;

export function setDiscoveryDependenciesForTests(
  next: Partial<DiscoveryDependencies> | null,
  catalog: DiscoveryCatalogItem[] | null = null,
): void {
  deps = next ? { ...defaultDeps, ...next } : defaultDeps;
  memoryCatalog = catalog;
}

function toHit(item: DiscoveryCatalogItem, score: number): DiscoverySearchHit {
  return {
    id: item.id,
    tmdbId: item.tmdbId ?? undefined,
    mediaType: item.mediaType,
    title: item.title,
    originalTitle: item.originalTitle ?? undefined,
    year: item.year ? String(item.year) : '',
    rating: item.rating ? item.rating.toFixed(1) : '',
    overview: item.overview,
    poster: item.poster,
    backdrop: item.backdrop,
    languages: item.languages,
    genres: item.genres,
    runtimeMin: item.runtimeMin,
    score,
  };
}

function watchedSet(history: DiscoveryWatchSignal[], extraIds: string[]): Set<string> {
  const set = new Set(extraIds);
  for (const row of history) {
    if (row.progressPct >= 80) {
      set.add(row.itemId);
      if (row.tmdbId) set.add('tmdb:' + row.tmdbId);
    }
  }
  return set;
}

function isWatched(item: DiscoveryCatalogItem, watched: Set<string>): boolean {
  if (watched.has(item.id)) return true;
  if (item.tmdbId && watched.has('tmdb:' + item.tmdbId)) return true;
  return false;
}

function preferredGenresFromHistory(history: DiscoveryWatchSignal[], catalog: DiscoveryCatalogItem[]): string[] {
  const counts = new Map<string, number>();
  const byId = new Map(catalog.map((item) => [item.id, item]));
  const byTmdb = new Map(catalog.filter((item) => item.tmdbId).map((item) => [item.tmdbId as number, item]));
  for (const row of history) {
    const item = byId.get(row.itemId) || (row.tmdbId ? byTmdb.get(row.tmdbId) : undefined);
    const genres = item?.genres?.length ? item.genres : [];
    for (const genre of genres) counts.set(genre, (counts.get(genre) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([genre]) => genre);
}

async function resolveCatalog(intent: DiscoveryIntent, limit: number): Promise<DiscoveryCatalogItem[]> {
  if (memoryCatalog) return memoryCatalog.filter((item) => itemMatchesIntent(item, intent));
  return deps.searchCatalog(intent, limit);
}

export async function executeDiscoverySearch(options: {
  query: string;
  uid?: string | null;
  excludeWatched?: boolean;
  watchedIds?: string[];
  limit?: number;
  history?: DiscoveryWatchSignal[];
}): Promise<DiscoverySearchResult> {
  const query = String(options.query || '').trim();
  const limit = Math.max(4, Math.min(40, options.limit ?? 20));
  const excludeWatched = options.excludeWatched !== false;
  let intent = parseDiscoveryQuery(query);
  const cacheKey = [
    'riffan:discovery:result',
    intent.normalized,
    options.uid || 'anon',
    excludeWatched ? 'hide' : 'show',
    limit,
  ].join(':');
  const cached = await discoveryCacheGet<DiscoverySearchResult>(cacheKey);
  if (cached) return { ...cached, cache: 'hit' };

  let aiProvider: string | null = null;
  let path: DiscoverySearchResult['path'] = 'postgres';
  if (isDiscoveryAiEnabled() && (intent.structured || intent.keywords.length >= 3)) {
    const enriched = await enrichDiscoveryIntentWithAi(query, intent);
    intent = enriched.intent;
    aiProvider = enriched.provider;
    if (enriched.provider) path = 'postgres+ai';
  }

  const history = options.history ?? (options.uid ? await deps.loadHistory(options.uid) : []);
  const catalog = await resolveCatalog(intent, limit * 2);
  const historyCatalog = catalog.length ? catalog : memoryCatalog ?? (await loadFallbackDiscoveryCatalog().catch(() => []));
  const preferred = preferredGenresFromHistory(history, historyCatalog);
  const watched = watchedSet(history, options.watchedIds || []);

  let ranked = catalog
    .filter((item) => (excludeWatched ? !isWatched(item, watched) : true))
    .map((item) => ({ item, score: scoreDiscoveryItem(item, intent, preferred) }))
    .sort((a, b) => b.score - a.score);

  if (isDiscoveryAiEnabled()) {
    const semantic = await rerankWithNvidiaEmbeddings(
      query,
      ranked.slice(0, 16).map((row) => ({ id: row.item.id, text: row.item.title + '. ' + row.item.overview })),
    );
    if (semantic) {
      ranked = ranked
        .map((row) => ({ ...row, score: row.score + (semantic.get(row.item.id) || 0) * 30 }))
        .sort((a, b) => b.score - a.score);
    }
  }

  const hits = ranked.slice(0, limit).map((row) => toHit(row.item, row.score));
  const result: DiscoverySearchResult = {
    query,
    intent,
    path,
    aiEnabled: isDiscoveryAiEnabled(),
    aiProvider,
    excludeWatched,
    movies: hits.filter((hit) => hit.mediaType === 'movie'),
    series: hits.filter((hit) => hit.mediaType === 'tv'),
    total: hits.length,
    cache: 'miss',
  };
  await discoveryCacheSet(cacheKey, result, DISCOVERY_RESULT_TTL_MS);
  return result;
}

export async function executeDiscoveryRecommendations(options: {
  uid?: string | null;
  excludeWatched?: boolean;
  watchedIds?: string[];
  limit?: number;
  history?: DiscoveryWatchSignal[];
  seedCatalog?: DiscoveryCatalogItem[];
}): Promise<{ items: DiscoverySearchHit[]; excludeWatched: boolean; preferredGenres: string[] }> {
  const limit = Math.max(4, Math.min(40, options.limit ?? 16));
  const excludeWatched = options.excludeWatched !== false;
  const history = options.history ?? (options.uid ? await deps.loadHistory(options.uid) : []);
  const seed = options.seedCatalog ?? memoryCatalog ?? (await loadFallbackDiscoveryCatalog().catch(() => []));
  const preferred = preferredGenresFromHistory(history, seed);
  const watched = watchedSet(history, options.watchedIds || []);
  const excludeIds = excludeWatched ? new Set([...watched].filter((id) => !id.startsWith('tmdb:'))) : new Set<string>();
  const catalog = memoryCatalog
    ? memoryCatalog.filter((item) => !preferred.length || item.genres.some((genre) => preferred.includes(genre)))
    : await deps.recommendCatalog(preferred, excludeIds, limit * 2);
  const items = catalog
    .filter((item) => (excludeWatched ? !isWatched(item, watched) : true))
    .slice(0, limit)
    .map((item, index) => toHit(item, 100 - index));
  return { items, excludeWatched, preferredGenres: preferred };
}
