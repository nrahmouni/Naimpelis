import { auth, buildAuthHeaders } from '../../firebase';
import type { CatalogMovie, FavoriteChannelItem, WatchHistoryItem } from '../../types';
import { buildFavoriteDocId, buildHistoryDocId, shouldSkipStaleCloudWrite } from './cloudSyncSanitizers';

let pendingProgress: {
  itemId: string;
  resumeTimeSec: number;
  durationSec?: number;
} | null = null;

async function postSync(path: string, payload: Record<string, unknown>): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await fetch(path, {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
  } catch {
    // offline-resilient best effort
  }
}

export async function upsertCloudWatchHistory(item: WatchHistoryItem): Promise<void> {
  const docId = buildHistoryDocId(item.id);
  if (shouldSkipStaleCloudWrite(`hist:${docId}`, 250)) return;
  await postSync('/api/sync/history/upsert', { docId, item });
}

export async function updateCloudWatchProgressOnly(
  itemId: string,
  resumeTimeSec: number,
  durationSec?: number
): Promise<void> {
  pendingProgress = { itemId, resumeTimeSec, durationSec };
  const docId = buildHistoryDocId(itemId);
  if (shouldSkipStaleCloudWrite(`prog:${docId}`, 4000)) return;
  await postSync('/api/sync/history/progress', { docId, itemId, resumeTimeSec, durationSec });
}

export async function flushPendingCloudWatchProgress(): Promise<void> {
  if (!pendingProgress) return;
  const snap = pendingProgress;
  pendingProgress = null;
  await postSync('/api/sync/history/progress', {
    docId: buildHistoryDocId(snap.itemId),
    ...snap,
  });
}

export async function deleteCloudWatchHistoryItem(itemId: string): Promise<void> {
  await postSync('/api/sync/history/delete', { docId: buildHistoryDocId(itemId), itemId });
}

export async function clearCloudWatchHistoryItems(): Promise<void> {
  await postSync('/api/sync/history/clear', {});
}

export async function upsertCloudCatalogFavorite(item: CatalogMovie): Promise<void> {
  const docId = buildFavoriteDocId(item.id || item.title);
  await postSync('/api/sync/favorites/catalog/upsert', { docId, item });
}

export async function upsertCloudChannelFavorite(item: FavoriteChannelItem): Promise<void> {
  const docId = buildFavoriteDocId(item.favId);
  await postSync('/api/sync/favorites/channel/upsert', { docId, item });
}

export async function deleteCloudFavoriteById(favId: string): Promise<void> {
  await postSync('/api/sync/favorites/delete', { docId: buildFavoriteDocId(favId), favId });
}

export async function deleteCloudCatalogFavoriteAndDuplicates(keys: string[]): Promise<void> {
  await postSync('/api/sync/favorites/delete-batch', {
    keys: keys.map((k) => buildFavoriteDocId(k)),
  });
}
