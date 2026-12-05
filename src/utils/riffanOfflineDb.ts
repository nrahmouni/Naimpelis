/**
 * @module src/utils/riffanOfflineDb
 * @description Offline-first IndexedDB persistence layer powered by Dexie.js + dexie-react-hooks.
 * Eliminates the 5 MB localStorage ceiling for large IPTV/VOD catalogs, EPG guides,
 * watch history, favorite channels, React Lab snapshots, and Creator Studio drafts.
 */
import Dexie, { type EntityTable } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';

export interface OfflineCatalogSnapshot {
  key: string;
  updatedAt: number;
  expiresAt: number;
  payload: unknown;
}

export interface OfflineEpgProgramRow {
  id: string;
  channelId: string;
  title: string;
  startUtc: number;
  endUtc: number;
  category?: string;
}

export interface OfflineWatchHistoryRow {
  id: string;
  title: string;
  mediaType?: string;
  poster?: string;
  watchedAt: number;
  progressSec?: number;
  durationSec?: number;
  raw: Record<string, unknown>;
}

export interface OfflineFavoriteRow {
  id: string;
  kind: 'channel' | 'movie' | 'series';
  title: string;
  addedAt: number;
  raw: Record<string, unknown>;
}

export interface OfflineStudioDraftRow {
  id: string;
  title: string;
  updatedAt: number;
  timelineJson: string;
}

export interface OfflineReactLabSnapshotRow {
  id: string;
  updatedAt: number;
  payloadJson: string;
}

class RiffanTvOfflineDatabase extends Dexie {
  catalogSnapshots!: EntityTable<OfflineCatalogSnapshot, 'key'>;
  epgPrograms!: EntityTable<OfflineEpgProgramRow, 'id'>;
  watchHistory!: EntityTable<OfflineWatchHistoryRow, 'id'>;
  favorites!: EntityTable<OfflineFavoriteRow, 'id'>;
  studioDrafts!: EntityTable<OfflineStudioDraftRow, 'id'>;
  reactLabSnapshots!: EntityTable<OfflineReactLabSnapshotRow, 'id'>;

  constructor() {
    super('RiffanTvOfflineDB_v1');
    this.version(1).stores({
      catalogSnapshots: 'key, updatedAt, expiresAt',
      epgPrograms: 'id, channelId, startUtc, endUtc',
      watchHistory: 'id, watchedAt, mediaType',
      favorites: 'id, kind, addedAt',
      studioDrafts: 'id, updatedAt',
      reactLabSnapshots: 'id, updatedAt',
    });
  }
}

let dbInstance: RiffanTvOfflineDatabase | null = null;

export function isIndexedDbAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
  } catch {
    return false;
  }
}

export function getRiffanOfflineDb(): RiffanTvOfflineDatabase | null {
  if (!isIndexedDbAvailable()) return null;
  if (!dbInstance) {
    try {
      dbInstance = new RiffanTvOfflineDatabase();
    } catch {
      return null;
    }
  }
  return dbInstance;
}

export async function saveOfflineCatalogSnapshot<T>(
  key: string,
  payload: T,
  ttlMs = 30 * 60 * 1000
): Promise<void> {
  const db = getRiffanOfflineDb();
  if (!db) return;
  try {
    const now = Date.now();
    await db.catalogSnapshots.put({
      key,
      updatedAt: now,
      expiresAt: now + ttlMs,
      payload,
    });
  } catch {
    // Graceful fallback when storage quota or private mode blocks IDB
  }
}

export async function loadOfflineCatalogSnapshot<T>(
  key: string,
  allowStale = true
): Promise<{ payload: T; stale: boolean; updatedAt: number } | null> {
  const db = getRiffanOfflineDb();
  if (!db) return null;
  try {
    const row = await db.catalogSnapshots.get(key);
    if (!row) return null;
    const stale = Date.now() > row.expiresAt;
    if (stale && !allowStale) return null;
    return { payload: row.payload as T, stale, updatedAt: row.updatedAt };
  } catch {
    return null;
  }
}

export async function mirrorFavoritesToOfflineDb(
  kind: 'channel' | 'movie' | 'series',
  items: Array<Record<string, unknown>>
): Promise<void> {
  const db = getRiffanOfflineDb();
  if (!db) return;
  try {
    const now = Date.now();
    const rows: OfflineFavoriteRow[] = items
      .filter((item) => item && (item.id || item.title || item.name))
      .slice(0, 500)
      .map((item, idx) => ({
        id: `${kind}:${String(item.id || item.tmdbId || item.name || item.title || idx)}`,
        kind,
        title: String(item.title || item.name || 'Item'),
        addedAt: Number(item.addedAt || now - idx),
        raw: item,
      }));
    await db.transaction('rw', db.favorites, async () => {
      await db.favorites.where('kind').equals(kind).delete();
      if (rows.length > 0) {
        await db.favorites.bulkPut(rows);
      }
    });
  } catch {
    // Non-blocking mirror
  }
}

export async function mirrorWatchHistoryToOfflineDb(
  items: Array<Record<string, unknown>>
): Promise<void> {
  const db = getRiffanOfflineDb();
  if (!db) return;
  try {
    const rows: OfflineWatchHistoryRow[] = items
      .filter((item) => item && item.id)
      .slice(0, 300)
      .map((item) => ({
        id: String(item.id),
        title: String(item.title || 'Sin título'),
        mediaType: typeof item.mediaType === 'string' ? item.mediaType : undefined,
        poster: typeof item.poster === 'string' ? item.poster : undefined,
        watchedAt: Number(item.watchedAt || Date.now()),
        progressSec: typeof item.progressSec === 'number' ? item.progressSec : undefined,
        durationSec: typeof item.durationSec === 'number' ? item.durationSec : undefined,
        raw: item,
      }));
    await db.transaction('rw', db.watchHistory, async () => {
      await db.watchHistory.clear();
      if (rows.length > 0) {
        await db.watchHistory.bulkPut(rows);
      }
    });
  } catch {
    // Non-blocking mirror
  }
}

export async function saveStudioDraftToOfflineDb(
  id: string,
  title: string,
  timeline: unknown
): Promise<void> {
  const db = getRiffanOfflineDb();
  if (!db) return;
  try {
    await db.studioDrafts.put({
      id,
      title,
      updatedAt: Date.now(),
      timelineJson: JSON.stringify(timeline),
    });
  } catch {
    // Non-blocking draft persistence
  }
}

export async function pruneExpiredOfflineCache(): Promise<number> {
  const db = getRiffanOfflineDb();
  if (!db) return 0;
  try {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    return await db.catalogSnapshots.where('expiresAt').below(cutoff).delete();
  } catch {
    return 0;
  }
}

/**
 * Reactive Dexie hook for offline catalog snapshots.
 */
export function useOfflineCatalogSnapshot<T>(key: string): T | null {
  const row = useLiveQuery(async () => {
    const db = getRiffanOfflineDb();
    if (!db || !key) return null;
    return (await db.catalogSnapshots.get(key)) ?? null;
  }, [key]);
  return row ? (row.payload as T) : null;
}

/**
 * Reactive Dexie hook reporting live offline cache counts (useful in diagnostics / PWA panel).
 */
export function useOfflineDbStats(): {
  catalogSnapshots: number;
  favorites: number;
  watchHistory: number;
  studioDrafts: number;
} {
  const stats = useLiveQuery(async () => {
    const db = getRiffanOfflineDb();
    if (!db) return { catalogSnapshots: 0, favorites: 0, watchHistory: 0, studioDrafts: 0 };
    const [catalogSnapshots, favorites, watchHistory, studioDrafts] = await Promise.all([
      db.catalogSnapshots.count(),
      db.favorites.count(),
      db.watchHistory.count(),
      db.studioDrafts.count(),
    ]);
    return { catalogSnapshots, favorites, watchHistory, studioDrafts };
  }, []);
  return stats ?? { catalogSnapshots: 0, favorites: 0, watchHistory: 0, studioDrafts: 0 };
}
