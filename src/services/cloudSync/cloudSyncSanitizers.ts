import { sanitizeItemKey } from '../../utils/storageHistoryAndFriends';

const recentWrites = new Map<string, number>();

export function shouldSkipStaleCloudWrite(docKey: string, minIntervalMs = 250): boolean {
  const now = Date.now();
  const prev = recentWrites.get(docKey) || 0;
  if (now - prev < minIntervalMs) return true;
  recentWrites.set(docKey, now);
  return false;
}

export function buildHistoryDocId(itemId: string): string {
  return sanitizeItemKey(`hist-${itemId || 'item'}`);
}

export function buildFavoriteDocId(itemId: string): string {
  return sanitizeItemKey(`fav-${itemId || 'item'}`);
}

export function buildSavedRoomDocId(roomCode: string): string {
  return sanitizeItemKey(`room-${roomCode || 'default'}`);
}
