import { auth, buildAuthHeaders } from '../../firebase';
import {
  CatalogMovie,
  CloudSavedRoom,
  FavoriteChannelItem,
  RoomQueueItem,
  SavedFriend,
  WatchHistoryItem,
} from '../../types';
import {
  canonicalizeHistoryItemId,
  deriveFriendCode,
  getCatalogFavoriteKey,
  mergeCatalogItemMetadata,
  normalizeCatalogTitle,
  sanitizeItemKey,
} from '../../utils/storage';
import {
  favoriteTitleToRawFavIds,
  knownFavoriteDocIds,
  knownFavoriteTitleKeys,
  knownFriendDocIds,
  knownHistoryDocIds,
  knownSavedRoomDocIds,
  normalizePreferLang,
  sanitizeHexColor,
  toMillis,
} from './cloudSyncSanitizers';
import {
  upsertCloudCatalogFavorite,
  upsertCloudChannelFavorite,
  upsertCloudWatchHistory,
} from './cloudMediaSync';
import {
  deleteCloudFriend,
  deleteCloudSavedRoom,
  upsertCloudFriend,
  upsertCloudSavedRoom,
} from './cloudRoomsAndFriendsMutations';

export { deleteCloudFriend, deleteCloudSavedRoom, upsertCloudFriend, upsertCloudSavedRoom };

interface UserSyncApiPayload {
  ok?: boolean;
  data?: {
    watchHistory?: Array<Record<string, unknown>>;
    watchlist?: Array<Record<string, unknown>>;
    favoriteChannels?: Array<Record<string, unknown>>;
    savedRooms?: Array<Record<string, unknown>>;
    friends?: Array<Record<string, unknown>>;
  };
}

export function subscribeUserCloudCollections(
  uid: string,
  callbacks: {
    onWatchHistory: (items: WatchHistoryItem[]) => void;
    onFavorites: (
      watchlist: CatalogMovie[],
      channels: FavoriteChannelItem[]
    ) => void;
    onSavedRooms?: (rooms: CloudSavedRoom[]) => void;
    onFriends?: (friends: SavedFriend[]) => void;
  }
): () => void {
  let cancelled = false;

  const hydrateFromServer = async () => {
    try {
      const res = await fetch('/api/user/sync', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: buildAuthHeaders(),
      });
      if (cancelled || !res.ok || auth.currentUser?.uid !== uid) return;
      const json = (await res.json()) as UserSyncApiPayload;
      const data = json?.data;
      if (!data) return;

      knownHistoryDocIds.clear();
      const historyItems: WatchHistoryItem[] = (data.watchHistory || []).map((d) => {
        const rawId = String(d.id || '');
        knownHistoryDocIds.add(`${uid}_${sanitizeItemKey(rawId)}`);
        return {
          id: rawId,
          mediaType: d.mediaType === 'tv' ? 'tv' : 'movie',
          tmdbId: typeof d.tmdbId === 'number' ? d.tmdbId : undefined,
          title: String(d.title || ''),
          subtitle: d.subtitle ? String(d.subtitle) : undefined,
          poster: String(d.poster || ''),
          backdrop: d.backdrop ? String(d.backdrop) : undefined,
          year: d.year ? String(d.year) : undefined,
          season: typeof d.season === 'number' ? d.season : undefined,
          episode: typeof d.episode === 'number' ? d.episode : undefined,
          episodeTitle: d.episodeTitle ? String(d.episodeTitle) : undefined,
          preferLang: normalizePreferLang(d.preferLang),
          bingetrixUrl: d.bingetrixUrl ? String(d.bingetrixUrl) : undefined,
          movidyUrl: d.movidyUrl ? String(d.movidyUrl) : undefined,
          resumeTimeSec: typeof d.resumeTimeSec === 'number' ? d.resumeTimeSec : 0,
          durationSec: typeof d.durationSec === 'number' ? d.durationSec : 0,
          watchedAt: toMillis(d.watchedAt),
        };
      });
      callbacks.onWatchHistory(historyItems);

      knownFavoriteDocIds.clear();
      knownFavoriteTitleKeys.clear();
      favoriteTitleToRawFavIds.clear();

      const watchlist: CatalogMovie[] = (data.watchlist || []).map((d) => {
        const isSeries = d.mediaType === 'tv';
        const favId = String(d.favId || d.id || '');
        knownFavoriteDocIds.add(`${uid}_${sanitizeItemKey(favId)}`);
        const item: CatalogMovie = mergeCatalogItemMetadata({
          id: String(d.id || favId),
          tmdbId: typeof d.tmdbId === 'number' ? d.tmdbId : undefined,
          mediaType: isSeries ? 'tv' : 'movie',
          title: String(d.title || ''),
          year: String(d.year || (isSeries ? 'TV' : 'HD')),
          rating: String(d.rating || ''),
          overview: String(d.overview || ''),
          poster: String(d.poster || ''),
          backdrop: String(d.backdrop || d.poster || ''),
          movidyUrl: d.movidyUrl ? String(d.movidyUrl) : undefined,
          bingetrixUrl: d.bingetrixUrl ? String(d.bingetrixUrl) : undefined,
          languages: Array.isArray(d.languages)
            ? d.languages.filter((x): x is string => typeof x === 'string')
            : ['Castellano', 'Latino', 'EN'],
        });
        const titleKey = `${item.mediaType === 'tv' ? 'tv' : 'movie'}:${normalizeCatalogTitle(item.title)}`;
        knownFavoriteTitleKeys.add(titleKey);
        const set = favoriteTitleToRawFavIds.get(titleKey) || new Set<string>();
        set.add(favId);
        favoriteTitleToRawFavIds.set(titleKey, set);
        return item;
      });

      const channels: FavoriteChannelItem[] = (data.favoriteChannels || []).map((d) => {
        const favId = String(d.favId || '');
        knownFavoriteDocIds.add(`${uid}_${sanitizeItemKey(favId)}`);
        const rawSport = String(d.sport || 'soccer');
        const sport: FavoriteChannelItem['sport'] =
          rawSport === 'motor' || rawSport === 'basketball' || rawSport === 'tennis' || rawSport === 'other'
            ? rawSport
            : 'soccer';
        return {
          favId,
          title: String(d.title || ''),
          channelLabel: String(d.channelLabel || d.title || 'Canal HD'),
          channelUrl: String(d.channelUrl || ''),
          competition: String(d.competition || 'Directo'),
          sport,
          poster: d.poster ? String(d.poster) : undefined,
          addedAt: toMillis(d.addedAt),
        };
      });
      callbacks.onFavorites(watchlist, channels);

      knownSavedRoomDocIds.clear();
      const savedRooms: CloudSavedRoom[] = (data.savedRooms || []).map((d) => {
        const roomCode = String(d.roomCode || '');
        knownSavedRoomDocIds.add(`${uid}_${roomCode}`);
        const rawQueue = Array.isArray(d.queueItems) ? d.queueItems : [];
        const queueItems: RoomQueueItem[] = rawQueue
          .filter(
            (q): q is Record<string, unknown> =>
              Boolean(q && typeof q === 'object' && typeof (q as { title?: unknown }).title === 'string')
          )
          .map((q, idx) => ({
            id: String(q.id || `q-${idx}`),
            kind:
              q.kind === 'tv' || q.kind === 'youtube' || q.kind === 'direct' ? q.kind : 'movie',
            title: String(q.title || ''),
            subtitle: String(q.subtitle || 'HD'),
            poster: q.poster ? String(q.poster) : undefined,
            tmdbId: typeof q.tmdbId === 'number' ? q.tmdbId : undefined,
            season: typeof q.season === 'number' ? q.season : undefined,
            episode: typeof q.episode === 'number' ? q.episode : undefined,
            youtubeId: q.youtubeId ? String(q.youtubeId) : undefined,
            url: q.url ? String(q.url) : undefined,
            preferLang: normalizePreferLang(q.preferLang),
            addedBy: String(q.addedBy || 'Anfitrión'),
          }));

        return {
          roomCode,
          roomName: String(d.roomName || `Sala ${roomCode.toUpperCase()}`),
          hasPin: Boolean(d.hasPin && d.pinCode),
          pinCode: d.hasPin && typeof d.pinCode === 'string' ? d.pinCode : undefined,
          hostOnlyControl: Boolean(d.hostOnlyControl),
          lastActiveTitle: d.lastActiveTitle ? String(d.lastActiveTitle) : undefined,
          queueItems,
          updatedAt: toMillis(d.updatedAt),
        };
      });
      callbacks.onSavedRooms?.(savedRooms);

      knownFriendDocIds.clear();
      const friends: SavedFriend[] = (data.friends || []).map((d) => {
        const friendId = String(d.friendId || '');
        knownFriendDocIds.add(`${uid}_${sanitizeItemKey(friendId)}`);
        return {
          friendId,
          name: String(d.name || 'Amigo'),
          avatar: String(d.avatar || '🍿'),
          color: sanitizeHexColor(d.color),
          friendCode: d.friendCode ? String(d.friendCode) : deriveFriendCode(friendId),
          addedAt: toMillis(d.addedAt),
        };
      });
      callbacks.onFriends?.(friends);
    } catch {
      // non-fatal when offline
    }
  };

  void hydrateFromServer();

  // Cross-device continuity (Mobile <-> Smart TV <-> PC): re-hydrate cloud watch history,
  // watchlist, and favorite channels whenever the app returns to foreground (throttled 15s).
  let lastVisibilitySyncAt = Date.now();
  const handleForegroundSync = () => {
    if (cancelled) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const now = Date.now();
    if (now - lastVisibilitySyncAt < 15_000) return;
    lastVisibilitySyncAt = now;
    void hydrateFromServer();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('focus', handleForegroundSync);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleForegroundSync);
  }

  return () => {
    cancelled = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', handleForegroundSync);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleForegroundSync);
    }
  };
}

export async function migrateLocalStateToCloud(params: {
  localHistory: WatchHistoryItem[];
  localWatchlist: CatalogMovie[];
  localChannels: FavoriteChannelItem[];
  localFriends?: SavedFriend[];
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  for (const h of params.localHistory.slice(0, 15)) {
    const canonicalId = canonicalizeHistoryItemId(h);
    const docId = `${user.uid}_${canonicalId}`;
    if (!knownHistoryDocIds.has(docId)) {
      await upsertCloudWatchHistory({ ...h, id: canonicalId });
    }
  }

  for (const m of params.localWatchlist.slice(0, 25)) {
    const canonical = mergeCatalogItemMetadata(m);
    const docId = `${user.uid}_${getCatalogFavoriteKey(canonical)}`;
    const titleKey = `${canonical.mediaType === 'tv' ? 'tv' : 'movie'}:${normalizeCatalogTitle(canonical.title)}`;
    if (!knownFavoriteDocIds.has(docId) && !knownFavoriteTitleKeys.has(titleKey)) {
      await upsertCloudCatalogFavorite(canonical);
    }
  }

  for (const ch of params.localChannels.slice(0, 20)) {
    const docId = `${user.uid}_${sanitizeItemKey(ch.favId)}`;
    if (!knownFavoriteDocIds.has(docId)) {
      await upsertCloudChannelFavorite(ch);
    }
  }

  for (const fr of (params.localFriends || []).slice(0, 40)) {
    const docId = `${user.uid}_${sanitizeItemKey(fr.friendId)}`;
    if (!knownFriendDocIds.has(docId)) {
      await upsertCloudFriend(fr);
    }
  }
}
