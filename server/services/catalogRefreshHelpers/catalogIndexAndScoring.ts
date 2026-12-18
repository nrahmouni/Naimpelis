import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ENV, ROOT_DIR } from '../../config/env.ts';
import { isPostgresReady, pgQuery } from '../../db/postgresClient.ts';
import { upsertMasterMovie, upsertMasterSeries } from '../../db/masterCatalogRepository.ts';
import { redisGetJson, redisSetJson } from '../../db/redisClient.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { CHROME_UA, curlGetText } from '../../extractors/httpHelpers.ts';

export type CatalogSourceTag =
  | 'bingetrix'
  | 'tmdb'
  | 'movidy'
  | 'gnula'
  | 'serieskao'
  | 'seriesmetro'
  | 'vest';

export interface IndexedCatalogEntry {
  id: string;
  tmdbId?: number;
  mediaType: 'movie' | 'tv';
  title: string;
  originalTitle: string;
  altTitle?: string;
  year: string;
  rating: string;
  overview: string;
  poster: string;
  backdrop: string;
  bingetrixUrl?: string;
  movidyUrl?: string;
  gnulaUrl?: string;
  seriesKaoUrl?: string;
  seriesMetroUrl?: string;
  vestUrl?: string;
  releaseDate?: string;
  genres?: string[];
  languages: string[];
  sources: CatalogSourceTag[];
  popularity: number;
  voteCount?: number;
  indexedAt: number;
}

export interface SourceRefreshMetric {
  source: CatalogSourceTag;
  lastRunAt: number;
  itemsIndexed: number;
  ok: boolean;
  error?: string;
}

export interface RefreshCycleSummary {
  startedAt: number;
  finishedAt: number;
  durationMs: number;
  totalIndexed: number;
  sources: SourceRefreshMetric[];
}

const INDEX_TTL_MS = 24 * 60 * 60 * 1000;
const ONDEMAND_CACHE_TTL_MS = 20 * 60 * 1000;

export const indexedCatalogCache = new LruTtlCache<string, IndexedCatalogEntry>(
  20_000,
  INDEX_TTL_MS
);
export const onDemandQueryCache = new LruTtlCache<string, IndexedCatalogEntry[]>(
  250,
  ONDEMAND_CACHE_TTL_MS
);

const indexedKeySet = new Set<string>();
const titleSlugToKey = new Map<string, string>();
export const sourceMetrics = new Map<CatalogSourceTag, SourceRefreshMetric>();

export function correctCommonSearchTypos(input: string): string {
  return String(input || '')
    .replace(/\bsipidr?e?r?\b/gi, 'spider')
    .replace(/\bspyderman\b/gi, 'spider man')
    .replace(/\bspidermon\b/gi, 'spider man')
    .replace(/\binterstelar\b/gi, 'interstellar')
    .replace(/\bavater\b/gi, 'avatar')
    .replace(/\bavangers?\b/gi, 'avengers')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCatalogQuery(input: string): string {
  const cleaned = String(input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return correctCommonSearchTypos(cleaned).toLowerCase();
}

export function normalizeCompactCatalogQuery(input: string): string {
  return normalizeCatalogQuery(input).replace(/\s+/g, '');
}

function levenshteinDistance(a: string, b: string): number {
  const an = a.length;
  const bn = b.length;
  if (an === 0) return bn;
  if (bn === 0) return an;
  const matrix: number[][] = [];
  for (let i = 0; i <= bn; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= an; j++) {
    matrix[0][j] = j;
  }
  for (let i = 1; i <= bn; i++) {
    for (let j = 1; j <= an; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          Math.min(matrix[i - 1][j] + 1, matrix[i][j - 1] + 1)
        );
      }
    }
  }
  return matrix[bn][an];
}

function doTokensMatchFuzzy(queryToken: string, candToken: string): boolean {
  if (queryToken === candToken) return true;
  if (candToken.includes(queryToken) || queryToken.includes(candToken)) return true;
  if (queryToken.length >= 3 && candToken.length >= 3) {
    if (Math.abs(queryToken.length - candToken.length) <= 2) {
      const dist = levenshteinDistance(queryToken, candToken);
      if (dist <= 2 && dist <= Math.floor(queryToken.length / 2)) return true;
    }
  }
  return false;
}

export function scoreTitleRelevance(
  title: string,
  originalTitle: string | undefined,
  query: string,
  opts?: { altTitle?: string; popularity?: number; voteCount?: number }
): number {
  const normQ = normalizeCatalogQuery(query);
  const compactQ = normalizeCompactCatalogQuery(query);
  if (!normQ || !compactQ) return 0;

  const qTokens = normQ.split(' ').filter((w) => w.length >= 2);
  const candidates = [title, originalTitle || '', opts?.altTitle || '']
    .map((s) => s.trim())
    .filter(Boolean);

  let bestTier = 0;

  for (const cand of candidates) {
    const nSpace = normalizeCatalogQuery(cand);
    const nCompact = normalizeCompactCatalogQuery(cand);
    if (!nSpace) continue;

    if (nSpace === normQ) {
      bestTier = Math.max(bestTier, 650);
      continue;
    }
    if (nCompact === compactQ) {
      bestTier = Math.max(bestTier, 580);
      continue;
    }
    if (nSpace.startsWith(normQ) || nCompact.startsWith(compactQ)) {
      bestTier = Math.max(bestTier, 420);
      continue;
    }

    const candTokens = nSpace.split(' ').filter(Boolean);
    if (
      qTokens.length > 0 &&
      qTokens.length <= candTokens.length &&
      qTokens.every((qt) => candTokens.some((ct) => doTokensMatchFuzzy(qt, ct)))
    ) {
      const closeness = Math.round((qTokens.length / Math.max(1, candTokens.length)) * 80);
      const phraseBonus = nSpace.includes(normQ) ? 60 : 0;
      bestTier = Math.max(bestTier, 320 + closeness + phraseBonus);
      continue;
    }

    if (nSpace.includes(normQ) || nCompact.includes(compactQ)) {
      bestTier = Math.max(bestTier, 240);
      continue;
    }

    if (qTokens.length > 0) {
      const hits = qTokens.filter((qt) => candTokens.some((ct) => doTokensMatchFuzzy(qt, ct))).length;
      if (hits > 0) {
        const ratio = hits / qTokens.length;
        if (qTokens.length === 1 || ratio >= 0.5) {
          bestTier = Math.max(bestTier, Math.round(ratio * 140));
        }
      }
    }
  }

  if (bestTier === 0) return 0;

  const votes = Number(opts?.voteCount || 0);
  const pop = Number(opts?.popularity || 0);
  const popBoost = Math.min(48, Math.log10(Math.max(1, votes + pop + 1)) * 14);
  return bestTier + popBoost;
}

function isPlaceholderCatalogOverview(text: string | undefined): boolean {
  const s = String(text || '').trim();
  if (!s) return true;
  return /^disponible en |^series en castellano|^serie disponible en |^pel[ií]cula disponible/i.test(s);
}

function isGenericCatalogYear(year: string | undefined): boolean {
  const s = String(year || '').trim().toUpperCase();
  return !s || s === 'HD' || s === 'TV' || s === '4K';
}

function parseCatalogYearNum(raw: string | undefined): number {
  const s = String(raw || '').trim();
  return /^(?:19|20)\d{2}$/.test(s) ? Number(s) : 0;
}

function extractTrailingYearFromTitle(title: string): string {
  const m = String(title || '').match(/\(((?:19|20)\d{2})\)\s*$/);
  return m?.[1] || '';
}

function normalizeEntryGenres(genres: string[] | undefined): string[] {
  if (!Array.isArray(genres) || genres.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const g of genres) {
    const clean = String(g || '').trim();
    if (!clean) continue;
    const key = normalizeCatalogQuery(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function collectSlugLookupKeys(entry: Pick<IndexedCatalogEntry, 'mediaType' | 'title' | 'originalTitle' | 'altTitle'>): string[] {
  const keys: string[] = [];
  for (const raw of [entry.title, entry.originalTitle, entry.altTitle]) {
    if (!raw) continue;
    const compact = normalizeCompactCatalogQuery(String(raw));
    if (compact.length >= 2) keys.push(`${entry.mediaType}:${compact}`);
  }
  return Array.from(new Set(keys));
}

function areCatalogYearsCompatible(yearA: string | undefined, yearB: string | undefined): boolean {
  const a = parseCatalogYearNum(yearA);
  const b = parseCatalogYearNum(yearB);
  return !a || !b || Math.abs(a - b) <= 1;
}

export function buildEntryKey(entry: Pick<IndexedCatalogEntry, 'mediaType' | 'tmdbId' | 'title'>): string {
  if (entry.tmdbId && entry.tmdbId > 0) {
    return `${entry.mediaType}:${entry.tmdbId}`;
  }
  return `${entry.mediaType}:slug:${normalizeCompactCatalogQuery(entry.title)}`;
}

export function upsertIndexedEntry(incoming: IndexedCatalogEntry): void {
  if (!incoming.title || (!incoming.poster && !incoming.backdrop)) return;
  const extractedYear = isGenericCatalogYear(incoming.year)
    ? extractTrailingYearFromTitle(incoming.title)
    : '';
  const normalizedIncoming: IndexedCatalogEntry = {
    ...incoming,
    year: extractedYear || incoming.year || (incoming.mediaType === 'tv' ? 'TV' : 'HD'),
    genres: normalizeEntryGenres(incoming.genres),
  };

  let key = buildEntryKey(normalizedIncoming);
  let existing = indexedCatalogCache.get(key);
  const slugKeys = collectSlugLookupKeys(normalizedIncoming);

  // Cross-source merge: unify slug-keyed scraper entries (Movidy/Gnula/SeriesMetro/SeriesKao)
  // with TMDB-keyed entries when title and year match, keeping the canonical TMDB key when available.
  if (!existing) {
    for (const sk of slugKeys) {
      const mappedKey = titleSlugToKey.get(sk);
      if (!mappedKey) continue;
      const mappedEntry = indexedCatalogCache.get(mappedKey);
      if (!mappedEntry) {
        titleSlugToKey.delete(sk);
        continue;
      }
      if (
        mappedEntry.mediaType === normalizedIncoming.mediaType &&
        areCatalogYearsCompatible(mappedEntry.year, normalizedIncoming.year)
      ) {
        existing = mappedEntry;
        if (normalizedIncoming.tmdbId && normalizedIncoming.tmdbId > 0 && !mappedEntry.tmdbId) {
          // Promote slug entry to canonical TMDB key
          indexedCatalogCache.delete(mappedKey);
          indexedKeySet.delete(mappedKey);
          key = buildEntryKey(normalizedIncoming);
        } else {
          key = mappedKey;
        }
        break;
      }
    }
  }

  let saved: IndexedCatalogEntry;
  if (existing) {
    const mergedSources = Array.from(new Set([...existing.sources, ...normalizedIncoming.sources]));
    const mergedLangs = Array.from(new Set([...existing.languages, ...normalizedIncoming.languages]));
    const mergedGenres = normalizeEntryGenres([...(existing.genres || []), ...(normalizedIncoming.genres || [])]);
    const existingHasTmdbPoster = existing.poster.includes('image.tmdb.org');
    const incomingHasTmdbPoster = normalizedIncoming.poster.includes('image.tmdb.org');
    const bestPoster =
      incomingHasTmdbPoster && !existingHasTmdbPoster
        ? normalizedIncoming.poster
        : existing.poster || normalizedIncoming.poster;
    const existingHasTmdbBackdrop = existing.backdrop.includes('image.tmdb.org');
    const incomingHasTmdbBackdrop = normalizedIncoming.backdrop.includes('image.tmdb.org');
    const bestBackdrop =
      incomingHasTmdbBackdrop && !existingHasTmdbBackdrop
        ? normalizedIncoming.backdrop
        : existing.backdrop || normalizedIncoming.backdrop || bestPoster;
    const bestYear =
      !isGenericCatalogYear(existing.year)
        ? existing.year
        : !isGenericCatalogYear(normalizedIncoming.year)
          ? normalizedIncoming.year
          : existing.year || normalizedIncoming.year;
    const bestRating =
      existing.rating && Number.parseFloat(existing.rating) > 0
        ? existing.rating
        : normalizedIncoming.rating || existing.rating;
    const bestOverview =
      !isPlaceholderCatalogOverview(normalizedIncoming.overview) &&
      (isPlaceholderCatalogOverview(existing.overview) ||
        normalizedIncoming.overview.length > existing.overview.length)
        ? normalizedIncoming.overview
        : existing.overview || normalizedIncoming.overview;

    saved = {
      ...existing,
      ...normalizedIncoming,
      id: existing.tmdbId ? existing.id : normalizedIncoming.tmdbId ? normalizedIncoming.id : existing.id,
      tmdbId: existing.tmdbId || normalizedIncoming.tmdbId,
      title: existing.tmdbId ? existing.title : normalizedIncoming.tmdbId ? normalizedIncoming.title : existing.title || normalizedIncoming.title,
      originalTitle: normalizedIncoming.originalTitle || existing.originalTitle,
      altTitle:
        normalizedIncoming.altTitle && normalizedIncoming.altTitle !== existing.title
          ? normalizedIncoming.altTitle
          : existing.altTitle || (normalizedIncoming.title !== existing.title ? normalizedIncoming.title : undefined),
      year: bestYear,
      rating: bestRating,
      poster: bestPoster,
      backdrop: bestBackdrop,
      overview: bestOverview,
      bingetrixUrl: normalizedIncoming.bingetrixUrl || existing.bingetrixUrl,
      movidyUrl: normalizedIncoming.movidyUrl || existing.movidyUrl,
      gnulaUrl: normalizedIncoming.gnulaUrl || existing.gnulaUrl,
      seriesKaoUrl: normalizedIncoming.seriesKaoUrl || existing.seriesKaoUrl,
      seriesMetroUrl: normalizedIncoming.seriesMetroUrl || existing.seriesMetroUrl,
      vestUrl: normalizedIncoming.vestUrl || existing.vestUrl,
      ...(mergedGenres.length > 0 ? { genres: mergedGenres } : {}),
      languages: mergedLangs,
      sources: mergedSources,
      popularity: Math.max(existing.popularity || 0, normalizedIncoming.popularity || 0),
      voteCount: Math.max(existing.voteCount || 0, normalizedIncoming.voteCount || 0),
      indexedAt: Date.now(),
    };
  } else {
    saved = { ...normalizedIncoming, indexedAt: Date.now() };
  }

  indexedCatalogCache.set(key, saved);
  indexedKeySet.add(key);
  for (const sk of collectSlugLookupKeys(saved)) {
    titleSlugToKey.set(sk, key);
  }
}

export function getIndexedCatalogSize(): number {
  return indexedCatalogCache.size;
}

export function countIndexedEntriesBySource(source: CatalogSourceTag): number {
  let count = 0;
  for (const key of indexedKeySet) {
    const entry = indexedCatalogCache.get(key);
    if (!entry) {
      indexedKeySet.delete(key);
      continue;
    }
    if (entry.sources.includes(source)) {
      count += 1;
    }
  }
  return count;
}

interface CatalogSnapshotPayload {
  version: 1;
  savedAt: number;
  entries: IndexedCatalogEntry[];
}

const CATALOG_SNAPSHOT_REDIS_KEY = 'catalog:index:snapshot:v1';
const CATALOG_SNAPSHOT_TTL_SEC = 24 * 60 * 60;
const CATALOG_SNAPSHOT_MAX_ENTRIES = 12_000;
const CATALOG_SNAPSHOT_MAX_BYTES = 16_000_000;

function resolveCatalogSnapshotDiskPath(customDiskPath?: string): string {
  if (customDiskPath && customDiskPath.trim()) {
    return customDiskPath.trim();
  }
  const baseDir = ENV.dataDir && ENV.dataDir.trim() ? ENV.dataDir.trim() : os.tmpdir();
  return path.join(baseDir, 'riffan-catalog-index-v1.json');
}

function getPersistPriorityScore(entry: IndexedCatalogEntry): number {
  let score = Number(entry.popularity || 0);
  if (entry.seriesMetroUrl || entry.sources.includes('seriesmetro')) score += 120;
  if (entry.movidyUrl || entry.sources.includes('movidy')) score += 110;
  if (entry.gnulaUrl || entry.sources.includes('gnula')) score += 105;
  if (entry.seriesKaoUrl || entry.sources.includes('serieskao')) score += 45;
  if (entry.tmdbId && entry.tmdbId > 0) score += 25;
  if (Array.isArray(entry.genres) && entry.genres.length > 0) score += 10;
  return score;
}

function collectPersistableEntries(maxEntries = CATALOG_SNAPSHOT_MAX_ENTRIES): IndexedCatalogEntry[] {
  const rows: IndexedCatalogEntry[] = [];
  for (const key of indexedKeySet) {
    const entry = indexedCatalogCache.get(key);
    if (!entry) {
      indexedKeySet.delete(key);
      continue;
    }
    rows.push(entry);
  }
  rows.sort(
    (a, b) =>
      getPersistPriorityScore(b) - getPersistPriorityScore(a) ||
      (b.indexedAt || 0) - (a.indexedAt || 0)
  );
  return rows.slice(0, maxEntries);
}

export function getIndexedCatalogEntriesSnapshot(limit = 300): IndexedCatalogEntry[] {
  const safeLimit = Math.max(1, Math.min(CATALOG_SNAPSHOT_MAX_ENTRIES, limit));
  return collectPersistableEntries(safeLimit);
}

export async function persistCatalogIndexToPostgres(maxRows = 5000): Promise<number> {
  if (!isPostgresReady()) return 0;
  const safeMax = Math.max(20, Math.min(CATALOG_SNAPSHOT_MAX_ENTRIES, maxRows));
  const entries = collectPersistableEntries(safeMax);
  if (entries.length === 0) return 0;

  let written = 0;
  for (let idx = 0; idx < entries.length; idx += 1) {
    const entry = entries[idx];
    const entryKey = buildEntryKey(entry);
    const tmdbId = entry.tmdbId && entry.tmdbId > 0 ? Math.trunc(entry.tmdbId) : null;
    const sourcesJson = JSON.stringify(Array.isArray(entry.sources) ? entry.sources : []);
    const res = await pgQuery(
      `INSERT INTO catalog_index_entries (entry_key, media_type, title, tmdb_id, year, sources, indexed_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
       ON CONFLICT (entry_key) DO UPDATE SET
         media_type = EXCLUDED.media_type,
         title = EXCLUDED.title,
         tmdb_id = COALESCE(EXCLUDED.tmdb_id, catalog_index_entries.tmdb_id),
         year = COALESCE(NULLIF(EXCLUDED.year, ''), catalog_index_entries.year),
         sources = EXCLUDED.sources,
         indexed_at = NOW()`,
      [entryKey, entry.mediaType, entry.title.slice(0, 220), tmdbId, entry.year || null, sourcesJson],
      'upsert_catalog_index_entry'
    );
    if (res) {
      written += 1;
    }

    // Also persist Movidy, Gnula, SeriesMetro & TMDB indexed entries into master movies/series tables
    // so /api/v1/catalog/search and PostgreSQL queries find the entire mapped catalog instantly.
    const yearNum = parseInt(String(entry.year || ''), 10);
    const ratingNum = parseFloat(String(entry.rating || ''));
    const entryMeta: Record<string, unknown> = {
      sources: entry.sources,
      ...(entry.movidyUrl ? { movidyUrl: entry.movidyUrl } : {}),
      ...(entry.gnulaUrl ? { gnulaUrl: entry.gnulaUrl } : {}),
      ...(entry.seriesMetroUrl ? { seriesMetroUrl: entry.seriesMetroUrl } : {}),
      ...(entry.seriesKaoUrl ? { seriesKaoUrl: entry.seriesKaoUrl } : {}),
      ...(entry.vestUrl ? { vestUrl: entry.vestUrl } : {}),
      ...(entry.altTitle ? { altTitle: entry.altTitle } : {}),
    };
    if (entry.mediaType === 'tv') {
      await upsertMasterSeries({
        externalId: entry.id,
        tmdbId,
        title: entry.title.slice(0, 220),
        originalTitle: (entry.originalTitle || entry.title).slice(0, 220),
        year: Number.isFinite(yearNum) && yearNum > 1900 ? yearNum : null,
        rating: Number.isFinite(ratingNum) ? ratingNum : 0,
        overview: entry.overview || '',
        posterUrl: entry.poster || null,
        backdropUrl: entry.backdrop || entry.poster || null,
        languages: Array.isArray(entry.languages) && entry.languages.length > 0 ? entry.languages : [],
        popularity: Number(entry.popularity || 0),
        metadata: entryMeta,
      }).catch(() => null);
    } else {
      await upsertMasterMovie({
        externalId: entry.id,
        tmdbId,
        title: entry.title.slice(0, 220),
        originalTitle: (entry.originalTitle || entry.title).slice(0, 220),
        year: Number.isFinite(yearNum) && yearNum > 1900 ? yearNum : null,
        rating: Number.isFinite(ratingNum) ? ratingNum : 0,
        overview: entry.overview || '',
        posterUrl: entry.poster || null,
        backdropUrl: entry.backdrop || entry.poster || null,
        languages: Array.isArray(entry.languages) && entry.languages.length > 0 ? entry.languages : [],
        popularity: Number(entry.popularity || 0),
        metadata: entryMeta,
      }).catch(() => null);
    }

    if ((idx + 1) % 15 === 0) {
      await yieldToEventLoop();
    }
  }
  return written;
}

export async function persistCatalogIndexSnapshot(customDiskPath?: string): Promise<number> {
  let entries = collectPersistableEntries();
  if (entries.length === 0) return 0;

  let payload: CatalogSnapshotPayload = {
    version: 1,
    savedAt: Date.now(),
    entries,
  };
  let serialized = JSON.stringify(payload);
  while (Buffer.byteLength(serialized, 'utf8') > CATALOG_SNAPSHOT_MAX_BYTES && entries.length > 50) {
    entries = entries.slice(0, Math.floor(entries.length * 0.75));
    payload = { version: 1, savedAt: Date.now(), entries };
    serialized = JSON.stringify(payload);
  }

  if (!customDiskPath) {
    await redisSetJson(CATALOG_SNAPSHOT_REDIS_KEY, payload, CATALOG_SNAPSHOT_TTL_SEC).catch(() => false);
  }

  const diskPath = resolveCatalogSnapshotDiskPath(customDiskPath);
  try {
    await fs.mkdir(path.dirname(diskPath), { recursive: true });
    const tmpPath = `${diskPath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, serialized, 'utf8');
    await fs.rename(tmpPath, diskPath);
  } catch {
    // Non-fatal: Redis or in-memory index remains active
  }
  return entries.length;
}

async function readSnapshotPayloadFromDisk(diskPath: string): Promise<CatalogSnapshotPayload | null> {
  try {
    const raw = await fs.readFile(diskPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<CatalogSnapshotPayload>;
    if (parsed && parsed.version === 1 && Array.isArray(parsed.entries)) {
      return {
        version: 1,
        savedAt: Number(parsed.savedAt || 0),
        entries: parsed.entries,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export async function hydrateCatalogIndexFromPersistence(customDiskPath?: string): Promise<number> {
  // Retain persistent snapshots up to 30 days (stale-while-revalidate) so deep scraped catalogs
  // and Cloudflare-sensitive sources (e.g. SeriesMetro) survive restarts until refreshed.
  const maxAgeMs = 30 * 24 * 60 * 60 * 1000;
  const payloadsToHydrate: CatalogSnapshotPayload[] = [];
  const primaryDiskPath = resolveCatalogSnapshotDiskPath(customDiskPath);

  if (!customDiskPath) {
    const bundledSeedPath = path.resolve(ROOT_DIR, 'data', 'riffan-catalog-index-v1.json');
    if (path.resolve(bundledSeedPath) !== path.resolve(primaryDiskPath)) {
      const seedPayload = await readSnapshotPayloadFromDisk(bundledSeedPath);
      if (seedPayload && seedPayload.entries.length > 0) {
        payloadsToHydrate.push(seedPayload);
      }
    }
  }

  let primaryPayload: CatalogSnapshotPayload | null = null;
  if (!customDiskPath) {
    primaryPayload = await redisGetJson<CatalogSnapshotPayload>(CATALOG_SNAPSHOT_REDIS_KEY).catch(() => null);
  }
  if (!primaryPayload || !Array.isArray(primaryPayload.entries) || primaryPayload.entries.length === 0) {
    primaryPayload = await readSnapshotPayloadFromDisk(primaryDiskPath);
  }
  if (
    primaryPayload &&
    Array.isArray(primaryPayload.entries) &&
    primaryPayload.entries.length > 0 &&
    !(primaryPayload.savedAt > 0 && Date.now() - primaryPayload.savedAt > maxAgeMs)
  ) {
    payloadsToHydrate.push(primaryPayload);
  }

  if (payloadsToHydrate.length === 0) {
    return 0;
  }

  let hydrated = 0;
  for (const payload of payloadsToHydrate) {
    for (const rawEntry of payload.entries) {
      if (!rawEntry || typeof rawEntry.title !== 'string' || !rawEntry.title.trim()) continue;
      if (rawEntry.mediaType !== 'movie' && rawEntry.mediaType !== 'tv') continue;
      upsertIndexedEntry({
        ...rawEntry,
        ...(Array.isArray(rawEntry.genres) && rawEntry.genres.length > 0 ? { genres: rawEntry.genres } : {}),
        languages: Array.isArray(rawEntry.languages) ? rawEntry.languages : ['Castellano'],
        sources: Array.isArray(rawEntry.sources) && rawEntry.sources.length > 0 ? rawEntry.sources : ['tmdb'],
        popularity: Number(rawEntry.popularity || 10),
      });
      hydrated += 1;
      if (hydrated % 100 === 0) {
        await yieldToEventLoop();
      }
    }
  }
  return hydrated;
}

export function searchIndexedCatalog(
  query: string,
  opts?: { mediaType?: 'movie' | 'tv' | 'all'; limit?: number }
): IndexedCatalogEntry[] {
  const cleanQ = String(query || '').trim();
  const wantType = opts?.mediaType || 'all';
  const limit = opts?.limit ?? 30;
  const results: Array<{ entry: IndexedCatalogEntry; score: number }> = [];

  for (const key of indexedKeySet) {
    const entry = indexedCatalogCache.get(key);
    if (!entry) {
      indexedKeySet.delete(key);
      continue;
    }
    if (wantType !== 'all' && entry.mediaType !== wantType) continue;

    if (!cleanQ) {
      results.push({ entry, score: entry.popularity || 1 });
      continue;
    }

    const score = scoreTitleRelevance(entry.title, entry.originalTitle, cleanQ, {
      altTitle: entry.altTitle,
      popularity: entry.popularity,
    });
    if (score >= 70) {
      results.push({ entry, score });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit).map((r) => r.entry);
}

export async function yieldToEventLoop(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

export async function politeDelay(ms: number): Promise<void> {
  if (ENV.nodeEnv === 'test' || process.env.VITEST) return;
  await new Promise((r) => setTimeout(r, ms));
}

export async function fetchHtmlSafe(url: string, referer: string): Promise<string> {
  let origin = '';
  try {
    origin = new URL(url).origin;
  } catch {
    origin = '';
  }
  const headers: Record<string, string> = {
    'User-Agent': CHROME_UA,
    Referer: referer,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
    ...(origin ? { Origin: origin } : {}),
  };
  try {
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(4_500),
    });
    if (res.ok) return await res.text();
  } catch {
    // fallback to curl with browser TLS
  }
  const fb = await curlGetText(url, headers, 5).catch(
    () => ({ text: '' })
  );
  return fb.text || '';
}

export interface TmdbRawRecord {
  id?: number | string;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  popularity?: number;
  vote_count?: number;
  genre_ids?: number[];
  genres?: Array<{ id?: number; name?: string }>;
  media_type?: unknown;
}

const TMDB_GENRE_ID_LABELS_ES: Record<number, string> = {
  28: 'Acción',
  12: 'Aventura',
  16: 'Animación',
  35: 'Comedia',
  80: 'Crimen',
  99: 'Documental',
  18: 'Drama',
  10751: 'Familia',
  14: 'Fantasía',
  36: 'Historia',
  27: 'Terror',
  10402: 'Música',
  9648: 'Misterio',
  10749: 'Romance',
  878: 'Ciencia ficción',
  10770: 'Película de TV',
  53: 'Suspense',
  10752: 'Bélica',
  37: 'Western',
  10759: 'Acción y Aventura',
  10762: 'Infantil',
  10765: 'Ciencia ficción y Fantasía',
  10768: 'Guerra y Política',
};

function extractTmdbGenres(raw: TmdbRawRecord): string[] {
  const out: string[] = [];
  if (Array.isArray(raw.genres)) {
    for (const g of raw.genres) {
      const name = String(g?.name || '').trim();
      if (name) out.push(name);
    }
  }
  if (Array.isArray(raw.genre_ids)) {
    for (const gid of raw.genre_ids) {
      const label = TMDB_GENRE_ID_LABELS_ES[Number(gid)];
      if (label && !out.includes(label)) out.push(label);
    }
  }
  return out;
}

export function mapTmdbRawToIndexed(
  raw: TmdbRawRecord | null | undefined,
  mediaType: 'movie' | 'tv',
  sources: CatalogSourceTag[],
  langs: string[]
): IndexedCatalogEntry | null {
  if (!raw?.id || (!raw.poster_path && !raw.backdrop_path)) return null;
  const title = raw.title || raw.name || raw.original_title || raw.original_name || 'Título';
  const originalTitle = raw.original_title || raw.original_name || title;
  const genres = extractTmdbGenres(raw);
  return {
    id: `${sources[0] || 'tmdb'}-${mediaType}-${raw.id}`,
    tmdbId: Number(raw.id),
    mediaType,
    title,
    originalTitle,
    year: String(raw.release_date || raw.first_air_date || '').split('-')[0] || 'HD',
    releaseDate: String(raw.release_date || raw.first_air_date || '').trim() || undefined,
    rating: raw.vote_average ? Number(raw.vote_average).toFixed(1) : '',
    overview: raw.overview || '',
    poster: raw.poster_path ? `https://image.tmdb.org/t/p/w500${raw.poster_path}` : '',
    backdrop: raw.backdrop_path ? `https://image.tmdb.org/t/p/w1280${raw.backdrop_path}` : '',
    bingetrixUrl:
      mediaType === 'movie'
        ? `https://bingetrix.sc/watch/${raw.id}`
        : `https://bingetrix.sc/watch/tv/${raw.id}/1/1`,
    ...(genres.length > 0 ? { genres } : {}),
    languages: langs,
    sources,
    popularity: Number(raw.popularity || raw.vote_count || 10),
    voteCount: Number(raw.vote_count || 0),
    indexedAt: Date.now(),
  };
}
