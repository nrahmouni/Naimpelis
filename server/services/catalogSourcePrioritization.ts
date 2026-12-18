import {
  areTitlesStrictlyEqual,
  normalizeTitleForMatch,
} from '../extractors/httpHelpers.ts';
import type {
  CatalogSourceTag,
  IndexedCatalogEntry,
} from './catalogRefreshHelpers/catalogIndexAndScoring.ts';

export type PrimaryCatalogSource = 'seriesmetro' | 'movidy' | 'gnula';

export const PRIMARY_MOVIE_SOURCES: readonly PrimaryCatalogSource[] = ['movidy', 'gnula'];
export const PRIMARY_SERIES_SOURCES: readonly PrimaryCatalogSource[] = [
  'seriesmetro',
  'movidy',
  'gnula',
];

export interface PrioritizableCatalogItem {
  id: string;
  tmdbId?: number;
  mediaType?: 'movie' | 'tv' | string;
  title: string;
  originalTitle?: string;
  altTitle?: string;
  year?: string;
  rating?: string;
  overview?: string;
  poster?: string;
  backdrop?: string;
  movidyUrl?: string;
  gnulaUrl?: string;
  seriesMetroUrl?: string;
  seriesKaoUrl?: string;
  vestUrl?: string;
  bingetrixUrl?: string;
  directPlaybackUrl?: string;
  xtreamProviderId?: string;
  xtreamSeriesId?: string;
  languages?: string[];
  sources?: CatalogSourceTag[];
  platform?: string;
  providerId?: string;
  genres?: string[];
  seasonsCount?: number;
  popularity?: number;
  voteCount?: number;
  is4k?: boolean;
  quality?: string;
  sourceTag?: string;
}

export interface PrioritizeCatalogFeedOptions<T extends PrioritizableCatalogItem> {
  mediaType: 'movie' | 'tv';
  primaryBuckets: Partial<Record<PrimaryCatalogSource, T[]>>;
  enrichmentPool: T[];
  secondaryItems?: T[];
  maxPrimaryItems?: number;
  maxSecondaryWhenPrimaryRich?: number;
  minTotalWithSecondary?: number;
  maxFallbackSecondary?: number;
  maxOtherSecondaryWhenFallback?: number;
}

export interface PrioritizeCatalogFeedResult<T extends PrioritizableCatalogItem> {
  items: T[];
  stats: {
    primaryCount: number;
    secondaryCount: number;
    bySource: Record<PrimaryCatalogSource, number>;
  };
}

export function classifyPrimarySource(
  item: Pick<
    PrioritizableCatalogItem,
    'id' | 'movidyUrl' | 'gnulaUrl' | 'seriesMetroUrl' | 'sources'
  >
): PrimaryCatalogSource | null {
  const id = String(item.id || '').toLowerCase();
  const sources = Array.isArray(item.sources) ? item.sources : [];
  if (item.seriesMetroUrl || id.startsWith('seriesmetro-') || sources.includes('seriesmetro')) {
    return 'seriesmetro';
  }
  if (item.movidyUrl || id.startsWith('movidy-') || sources.includes('movidy')) {
    return 'movidy';
  }
  if (item.gnulaUrl || id.startsWith('gnula-') || sources.includes('gnula')) {
    return 'gnula';
  }
  return null;
}

export function getPrimarySourcesForItem(
  item: Pick<
    PrioritizableCatalogItem,
    'id' | 'movidyUrl' | 'gnulaUrl' | 'seriesMetroUrl' | 'sources'
  >,
  mediaType: 'movie' | 'tv'
): PrimaryCatalogSource[] {
  const allowed = mediaType === 'tv' ? PRIMARY_SERIES_SOURCES : PRIMARY_MOVIE_SOURCES;
  const id = String(item.id || '').toLowerCase();
  const sources = Array.isArray(item.sources) ? item.sources : [];
  const found: PrimaryCatalogSource[] = [];

  if (
    allowed.includes('seriesmetro') &&
    (item.seriesMetroUrl || id.startsWith('seriesmetro-') || sources.includes('seriesmetro'))
  ) {
    found.push('seriesmetro');
  }
  if (
    allowed.includes('movidy') &&
    (item.movidyUrl || id.startsWith('movidy-') || sources.includes('movidy'))
  ) {
    found.push('movidy');
  }
  if (
    allowed.includes('gnula') &&
    (item.gnulaUrl || id.startsWith('gnula-') || sources.includes('gnula'))
  ) {
    found.push('gnula');
  }
  return found;
}

export function mapIndexedEntryToCatalogItem(
  entry: IndexedCatalogEntry
): PrioritizableCatalogItem {
  return {
    id: entry.id,
    tmdbId: entry.tmdbId,
    mediaType: entry.mediaType,
    title: entry.title,
    originalTitle: entry.originalTitle || entry.title,
    ...(entry.altTitle ? { altTitle: entry.altTitle } : {}),
    year: entry.year || (entry.mediaType === 'tv' ? 'TV' : 'HD'),
    rating: entry.rating || '',
    overview: entry.overview || '',
    poster: entry.poster || '',
    backdrop: entry.backdrop || entry.poster || '',
    ...(entry.movidyUrl ? { movidyUrl: entry.movidyUrl } : {}),
    ...(entry.gnulaUrl ? { gnulaUrl: entry.gnulaUrl } : {}),
    ...(entry.seriesMetroUrl ? { seriesMetroUrl: entry.seriesMetroUrl } : {}),
    ...(entry.seriesKaoUrl ? { seriesKaoUrl: entry.seriesKaoUrl } : {}),
    ...(entry.bingetrixUrl ? { bingetrixUrl: entry.bingetrixUrl } : {}),
    ...(entry.vestUrl ? { vestUrl: entry.vestUrl } : {}),
    ...(Array.isArray(entry.genres) && entry.genres.length > 0
      ? { genres: [...entry.genres] }
      : {}),
    languages:
      Array.isArray(entry.languages) && entry.languages.length > 0
        ? entry.languages
        : ['Castellano', 'Latino', 'VOSE'],
    sources: Array.isArray(entry.sources) ? [...entry.sources] : [],
    popularity: Number(entry.popularity || 0),
    voteCount: Number(entry.voteCount || 0),
  };
}

function parseYearNumber(raw: unknown): number {
  const s = String(raw || '').trim();
  return /^(?:19|20)\d{2}$/.test(s) ? Number(s) : 0;
}

function areYearsCompatible(yearA: unknown, yearB: unknown): boolean {
  const a = parseYearNumber(yearA);
  const b = parseYearNumber(yearB);
  return !a || !b || Math.abs(a - b) <= 1;
}

function cleanUrlKey(raw: unknown): string {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  return s.replace(/\/+$/, '');
}

function isPlaceholderOverview(overview: string | undefined): boolean {
  const text = String(overview || '').trim();
  if (!text) return true;
  return /^disponible en |^series en castellano|^serie disponible en |^pel[ií]cula disponible/i.test(
    text
  );
}

function isGenericYear(year: string | undefined): boolean {
  const s = String(year || '').trim().toUpperCase();
  return !s || s === 'HD' || s === 'TV' || s === '4K';
}

function collectTitleKeys(item: PrioritizableCatalogItem): string[] {
  const keys: string[] = [];
  for (const raw of [item.title, item.originalTitle, item.altTitle]) {
    if (!raw) continue;
    const norm = normalizeTitleForMatch(String(raw));
    if (norm) keys.push(norm);
    const outside = normalizeTitleForMatch(String(raw).replace(/\s*\([^)]*\)/g, ''));
    if (outside && outside !== norm) keys.push(outside);
  }
  return Array.from(new Set(keys));
}

function mergeLanguages(base: string[] | undefined, incoming: string[] | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const list of [base, incoming]) {
    if (!Array.isArray(list)) continue;
    for (const lang of list) {
      const clean = String(lang || '').trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
    }
  }
  return out.length > 0 ? out : ['Castellano', 'Latino', 'VOSE'];
}

function mergeSources(
  base: CatalogSourceTag[] | undefined,
  incoming: CatalogSourceTag[] | undefined,
  extra?: PrimaryCatalogSource
): CatalogSourceTag[] {
  const out = new Set<CatalogSourceTag>();
  if (Array.isArray(base)) {
    for (const s of base) out.add(s);
  }
  if (Array.isArray(incoming)) {
    for (const s of incoming) out.add(s);
  }
  if (extra) out.add(extra);
  return Array.from(out);
}

function mergeIntoExisting<T extends PrioritizableCatalogItem>(
  target: T,
  incoming: T,
  preferIncomingMetadata: boolean,
  incomingSource?: PrimaryCatalogSource
): void {
  const next = target as PrioritizableCatalogItem;

  if (!next.movidyUrl && incoming.movidyUrl) next.movidyUrl = incoming.movidyUrl;
  if (!next.gnulaUrl && incoming.gnulaUrl) next.gnulaUrl = incoming.gnulaUrl;
  if (!next.seriesMetroUrl && incoming.seriesMetroUrl) {
    next.seriesMetroUrl = incoming.seriesMetroUrl;
  }
  if (!next.vestUrl && incoming.vestUrl) next.vestUrl = incoming.vestUrl;
  if (!next.directPlaybackUrl && incoming.directPlaybackUrl) {
    next.directPlaybackUrl = incoming.directPlaybackUrl;
  }
  if (!next.xtreamProviderId && incoming.xtreamProviderId) {
    next.xtreamProviderId = incoming.xtreamProviderId;
    next.xtreamSeriesId = incoming.xtreamSeriesId;
  }

  if (!next.tmdbId && incoming.tmdbId && Number(incoming.tmdbId) > 0) {
    next.tmdbId = Number(incoming.tmdbId);
  }

  const incomingHasTmdbPoster =
    typeof incoming.poster === 'string' && incoming.poster.includes('image.tmdb.org');
  const targetHasTmdbPoster =
    typeof next.poster === 'string' && next.poster.includes('image.tmdb.org');
  if (!next.poster || (preferIncomingMetadata && incomingHasTmdbPoster && !targetHasTmdbPoster)) {
    if (incoming.poster) next.poster = incoming.poster;
  }

  const incomingHasTmdbBackdrop =
    typeof incoming.backdrop === 'string' && incoming.backdrop.includes('image.tmdb.org');
  const targetHasTmdbBackdrop =
    typeof next.backdrop === 'string' && next.backdrop.includes('image.tmdb.org');
  if (
    !next.backdrop ||
    (preferIncomingMetadata && incomingHasTmdbBackdrop && !targetHasTmdbBackdrop)
  ) {
    if (incoming.backdrop) next.backdrop = incoming.backdrop;
  }

  if (
    incoming.overview &&
    (isPlaceholderOverview(next.overview) ||
      (preferIncomingMetadata && incoming.overview.length > String(next.overview || '').length))
  ) {
    next.overview = incoming.overview;
  }

  if (incoming.rating && (!next.rating || preferIncomingMetadata)) {
    next.rating = incoming.rating;
  }

  if (incoming.year && isGenericYear(next.year) && !isGenericYear(incoming.year)) {
    next.year = incoming.year;
  }

  if (incoming.originalTitle && (!next.originalTitle || next.originalTitle === next.title)) {
    next.originalTitle = incoming.originalTitle;
  }

  if (!next.altTitle && incoming.title && incoming.title !== next.title) {
    next.altTitle = incoming.title;
  }

  if ((!next.genres || next.genres.length === 0) && Array.isArray(incoming.genres) && incoming.genres.length > 0) {
    next.genres = incoming.genres;
  }

  if (typeof next.seasonsCount !== 'number' && typeof incoming.seasonsCount === 'number') {
    next.seasonsCount = incoming.seasonsCount;
  }

  if (incoming.is4k) {
    next.is4k = true;
    next.quality = '4K UHD';
  } else if (!next.quality && incoming.quality) {
    next.quality = incoming.quality;
  }

  if (typeof incoming.popularity === 'number' && incoming.popularity > Number(next.popularity || 0)) {
    next.popularity = incoming.popularity;
  }
  if (typeof incoming.voteCount === 'number' && incoming.voteCount > Number(next.voteCount || 0)) {
    next.voteCount = incoming.voteCount;
  }

  next.languages = mergeLanguages(next.languages, incoming.languages);
  next.sources = mergeSources(next.sources, incoming.sources, incomingSource);
}

const CATEGORY_GENRE_TOKENS: Record<string, readonly string[]> = {
  action: ['accion', 'action', 'action & adventure', 'accion y aventura'],
  adventure: ['aventura', 'adventure', 'action & adventure', 'accion y aventura'],
  animation: ['animacion', 'animation', 'anime'],
  anime: ['anime', 'animacion', 'animation'],
  comedy: ['comedia', 'comedy'],
  crime: ['crimen', 'crime', 'policiaco', 'policiaca'],
  documentary: ['documental', 'documentary'],
  drama: ['drama'],
  family: ['familia', 'familiar', 'family'],
  fantasy: ['fantasia', 'fantasy', 'sci-fi & fantasy', 'ciencia ficcion y fantasia'],
  history: ['historia', 'history', 'historico', 'historica'],
  horror: ['terror', 'horror'],
  kids: ['infantil', 'kids', 'familia', 'animacion'],
  music: ['musica', 'musical', 'music'],
  mystery: ['misterio', 'mystery', 'intriga'],
  romance: ['romance', 'romantica', 'romantico'],
  scifi: ['ciencia ficcion', 'sci-fi', 'scifi', 'sci-fi & fantasy', 'ciencia ficcion y fantasia', 'fantasia'],
  'scifi-tv': ['ciencia ficcion', 'sci-fi', 'scifi', 'sci-fi & fantasy', 'ciencia ficcion y fantasia', 'fantasia'],
  thriller: ['suspense', 'suspenso', 'thriller', 'intriga'],
  war: ['belica', 'guerra', 'war', 'war & politics', 'guerra y politica'],
  western: ['western', 'oeste'],
};

const GENERAL_BROWSE_CATEGORIES = new Set([
  '',
  'trending',
  'popular',
  'now_playing',
  'top_rated',
  'all',
  '4k',
]);

function normalizeGenreToken(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function matchesCatalogCategoryGenre(
  genres: string[] | undefined,
  category: string | undefined
): boolean {
  const cleanCat = normalizeGenreToken(String(category || ''));
  if (GENERAL_BROWSE_CATEGORIES.has(cleanCat)) return true;
  if (!Array.isArray(genres) || genres.length === 0) return false;
  const targets = CATEGORY_GENRE_TOKENS[cleanCat] || [cleanCat];
  const normalizedGenres = genres.map(normalizeGenreToken).filter(Boolean);
  for (const g of normalizedGenres) {
    for (const token of targets) {
      if (g === token || g.includes(token) || token.includes(g)) {
        return true;
      }
    }
  }
  return false;
}

function parseRatingNumber(raw: unknown): number {
  const n = Number.parseFloat(String(raw || '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 && n <= 10 ? n : 0;
}

export function selectWarmPrimaryEntriesForPage(
  entries: IndexedCatalogEntry[],
  opts: {
    mediaType: 'movie' | 'tv';
    page: number;
    perPage?: number;
    category?: string;
    sort?: string;
  }
): {
  buckets: Partial<Record<PrimaryCatalogSource, PrioritizableCatalogItem[]>>;
  hasMore: boolean;
  totalPrimaryAvailable: number;
} {
  const page = Math.max(1, Math.trunc(opts.page || 1));
  const perPage = Math.max(6, Math.trunc(opts.perPage || 24));
  const allowedOrder = opts.mediaType === 'tv' ? PRIMARY_SERIES_SOURCES : PRIMARY_MOVIE_SOURCES;
  const category = String(opts.category || '').toLowerCase().trim();
  const sort = String(opts.sort || '').toLowerCase().trim();
  const effectiveSort =
    sort || (category === 'top_rated' || category === 'now_playing' ? category : '');

  const rawBySource: Record<PrimaryCatalogSource, IndexedCatalogEntry[]> = {
    seriesmetro: [],
    movidy: [],
    gnula: [],
  };

  for (const entry of entries) {
    if (!entry || entry.mediaType !== opts.mediaType) continue;
    if (!entry.title || (!entry.poster && !entry.backdrop)) continue;
    if (!matchesCatalogCategoryGenre(entry.genres, category)) continue;
    const primaryTags = getPrimarySourcesForItem(entry, opts.mediaType);
    if (primaryTags.length === 0) continue;
    const leadSource = primaryTags[0];
    rawBySource[leadSource].push(entry);
  }

  for (const src of allowedOrder) {
    rawBySource[src].sort((a, b) => {
      if (effectiveSort === 'top_rated') {
        return (
          parseRatingNumber(b.rating) - parseRatingNumber(a.rating) ||
          (b.tmdbId ? 1 : 0) - (a.tmdbId ? 1 : 0) ||
          (b.popularity || 0) - (a.popularity || 0) ||
          (b.indexedAt || 0) - (a.indexedAt || 0)
        );
      }
      if (effectiveSort === 'now_playing') {
        return (
          parseYearNumber(b.year) - parseYearNumber(a.year) ||
          getPrimarySourcesForItem(b, opts.mediaType).length -
            getPrimarySourcesForItem(a, opts.mediaType).length ||
          (b.indexedAt || 0) - (a.indexedAt || 0) ||
          (b.popularity || 0) - (a.popularity || 0)
        );
      }
      return (
        getPrimarySourcesForItem(b, opts.mediaType).length -
          getPrimarySourcesForItem(a, opts.mediaType).length ||
        (b.tmdbId ? 1 : 0) - (a.tmdbId ? 1 : 0) ||
        parseYearNumber(b.year) - parseYearNumber(a.year) ||
        (b.popularity || 0) - (a.popularity || 0) ||
        (b.indexedAt || 0) - (a.indexedAt || 0)
      );
    });
  }

  // Round-robin interleave across primary sources so every page shows a balanced mix.
  const interleaved: Array<{ source: PrimaryCatalogSource; item: PrioritizableCatalogItem }> = [];
  const cursors: Record<PrimaryCatalogSource, number> = {
    seriesmetro: 0,
    movidy: 0,
    gnula: 0,
  };
  const seenKeys = new Set<string>();

  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const src of allowedOrder) {
      const list = rawBySource[src];
      while (cursors[src] < list.length) {
        const candidate = list[cursors[src]++];
        const dedupeKey = candidate.tmdbId
          ? `tmdb:${candidate.tmdbId}`
          : `title:${normalizeTitleForMatch(candidate.title)}`;
        if (dedupeKey && seenKeys.has(dedupeKey)) continue;
        if (dedupeKey) seenKeys.add(dedupeKey);
        interleaved.push({ source: src, item: mapIndexedEntryToCatalogItem(candidate) });
        progressed = true;
        break;
      }
    }
  }

  const startIdx = (page - 1) * perPage;
  const pageSlice = interleaved.slice(startIdx, startIdx + perPage);
  const buckets: Partial<Record<PrimaryCatalogSource, PrioritizableCatalogItem[]>> = {};
  for (const src of allowedOrder) {
    buckets[src] = [];
  }
  for (const row of pageSlice) {
    buckets[row.source]?.push(row.item);
  }

  return {
    buckets,
    hasMore: interleaved.length > startIdx + perPage,
    totalPrimaryAvailable: interleaved.length,
  };
}

export function prioritizeAndReduceCatalogFeed<T extends PrioritizableCatalogItem>(
  opts: PrioritizeCatalogFeedOptions<T>
): PrioritizeCatalogFeedResult<T> {
  const sourceOrder = opts.mediaType === 'tv' ? PRIMARY_SERIES_SOURCES : PRIMARY_MOVIE_SOURCES;
  const maxSecondaryRich = opts.maxSecondaryWhenPrimaryRich ?? 6;
  const minTotalWithSecondary = opts.minTotalWithSecondary ?? 18;
  const maxFallbackSecondary = opts.maxFallbackSecondary ?? 24;
  const maxOtherSecondaryWhenFallback = opts.maxOtherSecondaryWhenFallback ?? 6;

  const primaryMerged: T[] = [];
  const byTmdbId = new Map<number, T>();
  const byTitleKey = new Map<string, T>();
  const byUrlKey = new Map<string, T>();
  const bySourceCounts: Record<PrimaryCatalogSource, number> = {
    seriesmetro: 0,
    movidy: 0,
    gnula: 0,
  };

  const indexItem = (item: T) => {
    const numId = Number(item.tmdbId || 0);
    if (numId > 0 && !byTmdbId.has(numId)) {
      byTmdbId.set(numId, item);
    }
    for (const url of [item.movidyUrl, item.gnulaUrl, item.seriesMetroUrl]) {
      const k = cleanUrlKey(url);
      if (k && !byUrlKey.has(k)) byUrlKey.set(k, item);
    }
    for (const tk of collectTitleKeys(item)) {
      if (!byTitleKey.has(tk)) byTitleKey.set(tk, item);
    }
  };

  const findExistingMatch = (candidate: T): T | undefined => {
    const numId = Number(candidate.tmdbId || 0);
    if (numId > 0) {
      const hit = byTmdbId.get(numId);
      if (hit) return hit;
    }
    for (const url of [candidate.movidyUrl, candidate.gnulaUrl, candidate.seriesMetroUrl]) {
      const k = cleanUrlKey(url);
      if (k) {
        const hit = byUrlKey.get(k);
        if (hit) return hit;
      }
    }
    for (const tk of collectTitleKeys(candidate)) {
      const hit = byTitleKey.get(tk);
      if (
        hit &&
        areTitlesStrictlyEqual(
          candidate.title,
          [hit.title, hit.originalTitle || '', hit.altTitle || ''].filter(Boolean)
        ) &&
        areYearsCompatible(candidate.year, hit.year)
      ) {
        return hit;
      }
    }
    return undefined;
  };

  // Round-robin interleave across primary buckets so SeriesMetro, Movidy, and Gnula share top slots.
  const bucketQueues: Record<PrimaryCatalogSource, T[]> = {
    seriesmetro: Array.isArray(opts.primaryBuckets.seriesmetro)
      ? opts.primaryBuckets.seriesmetro
      : [],
    movidy: Array.isArray(opts.primaryBuckets.movidy) ? opts.primaryBuckets.movidy : [],
    gnula: Array.isArray(opts.primaryBuckets.gnula) ? opts.primaryBuckets.gnula : [],
  };
  const bucketIdx: Record<PrimaryCatalogSource, number> = {
    seriesmetro: 0,
    movidy: 0,
    gnula: 0,
  };

  let addedInPass = true;
  while (addedInPass) {
    addedInPass = false;
    for (const src of sourceOrder) {
      const list = bucketQueues[src];
      while (bucketIdx[src] < list.length) {
        const rawCandidate = list[bucketIdx[src]++];
        if (!rawCandidate || !String(rawCandidate.title || '').trim()) continue;
        const existing = findExistingMatch(rawCandidate);
        if (existing) {
          mergeIntoExisting(existing, rawCandidate, false, src);
          indexItem(existing);
          continue;
        }
        const cloned = {
          ...rawCandidate,
          sources: mergeSources(rawCandidate.sources, undefined, src),
        } as T;
        primaryMerged.push(cloned);
        bySourceCounts[src] += 1;
        indexItem(cloned);
        addedInPass = true;
        break;
      }
    }
  }

  // Enrich primary items with TMDB/PG metadata first; collect unmatched TMDB items as secondary tail.
  const unmatchedTmdbSecondary: T[] = [];
  const seenSecondaryTmdb = new Set<number>();
  const seenSecondaryTitle = new Set<string>();

  for (const enrichCandidate of opts.enrichmentPool) {
    if (!enrichCandidate || !String(enrichCandidate.title || '').trim()) continue;
    const existing = findExistingMatch(enrichCandidate);
    if (existing) {
      mergeIntoExisting(existing, enrichCandidate, true);
      indexItem(existing);
      continue;
    }

    // If an enrichment item already carries a primary source URL, promote it into primaryMerged.
    const carriedPrimary = getPrimarySourcesForItem(enrichCandidate, opts.mediaType);
    if (carriedPrimary.length > 0) {
      const promoted = { ...enrichCandidate };
      primaryMerged.push(promoted);
      bySourceCounts[carriedPrimary[0]] += 1;
      indexItem(promoted);
      continue;
    }

    const numId = Number(enrichCandidate.tmdbId || 0);
    if (numId > 0 && seenSecondaryTmdb.has(numId)) continue;
    const normT = normalizeTitleForMatch(enrichCandidate.title);
    if (normT && seenSecondaryTitle.has(normT)) continue;
    if (numId > 0) seenSecondaryTmdb.add(numId);
    if (normT) seenSecondaryTitle.add(normT);
    unmatchedTmdbSecondary.push({ ...enrichCandidate });
  }

  // Enrich with secondary items (Vest, Xtream, SeriesKao, Bingetrix); strictly cap unmatched ones.
  const unmatchedOtherSecondary: T[] = [];
  for (const secCandidate of opts.secondaryItems || []) {
    if (!secCandidate || !String(secCandidate.title || '').trim()) continue;
    const existingPrimary = findExistingMatch(secCandidate);
    if (existingPrimary) {
      mergeIntoExisting(existingPrimary, secCandidate, false);
      indexItem(existingPrimary);
      continue;
    }

    const matchingTmdbSec = unmatchedTmdbSecondary.find((t) => {
      if (secCandidate.tmdbId && Number(t.tmdbId) === Number(secCandidate.tmdbId)) return true;
      return (
        areTitlesStrictlyEqual(
          secCandidate.title,
          [t.title, t.originalTitle || '', t.altTitle || ''].filter(Boolean)
        ) && areYearsCompatible(secCandidate.year, t.year)
      );
    });
    if (matchingTmdbSec) {
      mergeIntoExisting(matchingTmdbSec, secCandidate, false);
      continue;
    }

    const normT = normalizeTitleForMatch(secCandidate.title);
    if (normT && seenSecondaryTitle.has(normT)) continue;
    if (normT) seenSecondaryTitle.add(normT);
    unmatchedOtherSecondary.push({ ...secCandidate });
  }

  // Optional cap on primary items to keep paginated feeds crisp and consistent.
  const maxPrimaryItems =
    typeof opts.maxPrimaryItems === 'number' && opts.maxPrimaryItems > 0
      ? Math.trunc(opts.maxPrimaryItems)
      : 0;
  const finalPrimary =
    maxPrimaryItems > 0 && primaryMerged.length > maxPrimaryItems
      ? primaryMerged.slice(0, maxPrimaryItems)
      : primaryMerged;
  const finalBySourceCounts: Record<PrimaryCatalogSource, number> =
    finalPrimary.length === primaryMerged.length
      ? bySourceCounts
      : finalPrimary.reduce<Record<PrimaryCatalogSource, number>>(
          (acc, item) => {
            const lead = getPrimarySourcesForItem(item, opts.mediaType)[0];
            if (lead) acc[lead] += 1;
            return acc;
          },
          { seriesmetro: 0, movidy: 0, gnula: 0 }
        );

  // Apply strict reduction to secondary sources when primary sources are populated.
  const primaryCount = finalPrimary.length;
  let cappedSecondary: T[] = [];

  if (primaryCount >= 12) {
    const tmdbSlice = unmatchedTmdbSecondary.slice(0, Math.max(0, maxSecondaryRich - 2));
    const remainingSlots = Math.max(0, maxSecondaryRich - tmdbSlice.length);
    const otherSlice = unmatchedOtherSecondary.slice(0, Math.min(2, remainingSlots));
    cappedSecondary = [...tmdbSlice, ...otherSlice];
  } else if (primaryCount > 0) {
    const totalSecondaryBudget = Math.max(maxSecondaryRich, minTotalWithSecondary - primaryCount);
    const tmdbSlice = unmatchedTmdbSecondary.slice(0, totalSecondaryBudget);
    const remainingSlots = Math.max(0, totalSecondaryBudget - tmdbSlice.length);
    const otherSlice = unmatchedOtherSecondary.slice(0, Math.min(4, remainingSlots));
    cappedSecondary = [...tmdbSlice, ...otherSlice];
  } else {
    const tmdbSlice = unmatchedTmdbSecondary.slice(0, maxFallbackSecondary);
    const otherSlice = unmatchedOtherSecondary.slice(0, maxOtherSecondaryWhenFallback);
    cappedSecondary = [...tmdbSlice, ...otherSlice];
  }

  return {
    items: [...finalPrimary, ...cappedSecondary],
    stats: {
      primaryCount,
      secondaryCount: cappedSecondary.length,
      bySource: finalBySourceCounts,
    },
  };
}
