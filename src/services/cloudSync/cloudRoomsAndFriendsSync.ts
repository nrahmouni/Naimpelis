import { auth, buildAuthHeaders } from '../../firebase';
import type {
  CatalogMovie,
  CloudSavedRoom,
  FavoriteChannelItem,
  SavedFriend,
  WatchHistoryItem,
} from '../../types';
import { buildSavedRoomDocId } from './cloudSyncSanitizers';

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

export async function upsertCloudSavedRoom(room: CloudSavedRoom): Promise<void> {
  await postSync('/api/sync/rooms/upsert', {
    docId: buildSavedRoomDocId(room.roomCode),
    room,
  });
}

export async function deleteCloudSavedRoom(roomCode: string): Promise<void> {
  await postSync('/api/sync/rooms/delete', {
    docId: buildSavedRoomDocId(roomCode),
    roomCode,
  });
}

export async function upsertCloudFriend(friend: SavedFriend): Promise<void> {
  await postSync('/api/sync/friends/upsert', { friend });
}

export async function deleteCloudFriend(friendId: string): Promise<void> {
  await postSync('/api/sync/friends/delete', { friendId });
}

export interface UserCloudCollectionCallbacks {
  onWatchHistory?: (items: WatchHistoryItem[]) => void;
  onWatchlist?: (items: CatalogMovie[]) => void;
  onFavoriteChannels?: (items: FavoriteChannelItem[]) => void;
  onSavedRooms?: (rooms: CloudSavedRoom[]) => void;
  onFriends?: (friends: SavedFriend[]) => void;
}

export function subscribeUserCloudCollections(
  uid: string,
  callbacks: UserCloudCollectionCallbacks
): () => void {
  if (!uid || typeof fetch === 'undefined') return () => {};
  let active = true;

  void fetch(`/api/sync/collections?uid=${encodeURIComponent(uid)}`, {
    headers: buildAuthHeaders(),
  })
    .then(async (res) => {
      if (!active || !res.ok) return;
      const data = (await res.json()) as {
        watchHistory?: WatchHistoryItem[];
        watchlist?: CatalogMovie[];
        favoriteChannels?: FavoriteChannelItem[];
        savedRooms?: CloudSavedRoom[];
        friends?: SavedFriend[];
      };
      if (!active) return;
      if (Array.isArray(data.watchHistory)) callbacks.onWatchHistory?.(data.watchHistory);
      if (Array.isArray(data.watchlist)) callbacks.onWatchlist?.(data.watchlist);
      if (Array.isArray(data.favoriteChannels))
        callbacks.onFavoriteChannels?.(data.favoriteChannels);
      if (Array.isArray(data.savedRooms)) callbacks.onSavedRooms?.(data.savedRooms);
      if (Array.isArray(data.friends)) callbacks.onFriends?.(data.friends);
    })
    .catch(() => {});

  return () => {
    active = false;
  };
}

export async function migrateLocalStateToCloud(payload: {
  localHistory: WatchHistoryItem[];
  localWatchlist: CatalogMovie[];
  localChannels: FavoriteChannelItem[];
  localFriends: SavedFriend[];
}): Promise<void> {
  await postSync('/api/sync/migrate', payload);
}
