import {
  clearWatchHistory,
  getFavoriteChannels,
  getRecentRooms,
  getSavedFriends,
  getStoredProfile,
  getWatchHistory,
  getWatchlist,
  saveFavoriteChannels,
  saveFriendsList,
  saveRecentRooms,
  saveStoredProfile,
  saveWatchHistory,
  saveWatchlist,
  type RecentRoomEntry,
  type StoredProfile,
} from './storage';
import type {
  CatalogMovie,
  FavoriteChannelItem,
  SavedFriend,
  WatchHistoryItem,
} from '../types';

export interface GdprExportBundle {
  version: 1;
  exportedAt: string;
  profile: StoredProfile;
  watchlist: CatalogMovie[];
  watchHistory: WatchHistoryItem[];
  favoriteChannels: FavoriteChannelItem[];
  friends: SavedFriend[];
  recentRooms: RecentRoomEntry[];
}

export function exportUserDataAsJson(): GdprExportBundle {
  const bundle: GdprExportBundle = {
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: getStoredProfile(),
    watchlist: getWatchlist(),
    watchHistory: getWatchHistory(),
    favoriteChannels: getFavoriteChannels(),
    friends: getSavedFriends(),
    recentRooms: getRecentRooms(),
  };

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `riffantv-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    try {
      a.click();
    } finally {
      a.remove();
      URL.revokeObjectURL(url);
    }
  }
  return bundle;
}

export interface ImportUserDataResult {
  ok: boolean;
  error?: string;
  restored: {
    watchlistCount: number;
    historyCount: number;
    friendsCount: number;
    channelsCount: number;
  };
}

export function importUserDataFromJson(jsonText: string): ImportUserDataResult {
  const empty = { watchlistCount: 0, historyCount: 0, friendsCount: 0, channelsCount: 0 };
  try {
    const parsed = JSON.parse(jsonText) as Partial<GdprExportBundle>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Formato JSON inválido.', restored: empty };
    }

    if (parsed.profile && typeof parsed.profile.name === 'string') {
      saveStoredProfile(parsed.profile, true);
    }
    const watchlist = Array.isArray(parsed.watchlist) ? saveWatchlist(parsed.watchlist) : [];
    const history = Array.isArray(parsed.watchHistory) ? saveWatchHistory(parsed.watchHistory) : [];
    const friends = Array.isArray(parsed.friends) ? saveFriendsList(parsed.friends) : [];
    const channels = Array.isArray(parsed.favoriteChannels)
      ? saveFavoriteChannels(parsed.favoriteChannels)
      : [];
    if (Array.isArray(parsed.recentRooms)) {
      saveRecentRooms(parsed.recentRooms);
    }

    return {
      ok: true,
      restored: {
        watchlistCount: watchlist.length,
        historyCount: history.length,
        friendsCount: friends.length,
        channelsCount: channels.length,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo leer el archivo JSON.',
      restored: empty,
    };
  }
}

export async function purgeLocalAndCloudHistory(): Promise<void> {
  clearWatchHistory();
  saveWatchlist([]);
  saveFavoriteChannels([]);
  saveFriendsList([]);
  saveRecentRooms([]);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('naim-storage-restored'));
  }
}
