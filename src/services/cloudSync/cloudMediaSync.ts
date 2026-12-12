import { auth, buildAuthHeaders } from '../../firebase';
import {
  CatalogMovie,
  FavoriteChannelItem,
  WatchHistoryItem,
} from '../../types';
import {
  canonicalizeHistoryItemId,
  getCatalogFavoriteKey,
  mergeCatalogItemMetadata,
  normalizeCatalogTitle,
  sanitizeItemKey,
} from '../../utils/storage';
import {
  clampNumber,
  clampOptionalPositiveInt,
  clampString,
  enqueueDocWrite,
  favoriteTitleToRawFavIds,
  knownFavoriteDocIds,
  knownFavoriteTitleKeys,
  knownHistoryDocIds,
  normalizePreferLang,
  optionalClampedString,
} from './cloudSyncSanitizers';

function buildWatchHistoryPayload(item: WatchHistoryItem) {
  const itemId = canonicalizeHistoryItemId(item);
  const mediaType = item.mediaType === 'tv' ? 'tv' : 'movie';
  const preferLang = normalizePreferLang(item.preferLang);
  const safePoster = clampString(item.poster, 600, '/icon.svg');
  const safeBackdrop = clampString(
    item.backdrop || item.poster,
    600,
    safePoster || '/icon.svg'
  );

  const payload: Record<string, unknown> = {
    id: itemId,
    itemId,
    mediaType,
    title: clampString(item.title, 200, 'RiffanTV'),
    subtitle: clampString(item.subtitle, 240, 'HD'),
    poster: safePoster,
    backdrop: safeBackdrop,
    preferLang,
    resumeTimeSec: Math.floor(clampNumber(item.resumeTimeSec ?? 0, 0, 86400, 0)),
    durationSec: Math.floor(clampNumber(item.durationSec ?? 0, 0, 86400, 0)),
  };

  const tmdbId = clampOptionalPositiveInt(item.tmdbId, 1, 999999999);
  if (tmdbId !== undefined) payload.tmdbId = tmdbId;

  const year = optionalClampedString(item.year, 16);
  if (year) payload.year = year;

  const season = clampOptionalPositiveInt(item.season, 1, 200);
  if (season !== undefined) payload.season = season;

  const episode = clampOptionalPositiveInt(item.episode, 1, 5000);
  if (episode !== undefined) payload.episode = episode;

  const episodeTitle = optionalClampedString(item.episodeTitle, 200);
  if (episodeTitle) payload.episodeTitle = episodeTitle;

  const bingetrixUrl = optionalClampedString(item.bingetrixUrl, 600);
  if (bingetrixUrl) payload.bingetrixUrl = bingetrixUrl;

  const movidyUrl = optionalClampedString(item.movidyUrl, 600);
  if (movidyUrl) payload.movidyUrl = movidyUrl;

  return { itemId, payload };
}

export async function upsertCloudWatchHistory(item: WatchHistoryItem): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const { itemId, payload } = buildWatchHistoryPayload(item);
  const docId = `${user.uid}_${itemId}`;
  const queueKey = `watchHistory/${docId}`;

  return enqueueDocWrite(queueKey, async () => {
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
    try {
      const res = await fetch('/api/user/watch-history', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        knownHistoryDocIds.add(docId);
      }
    } catch {
      // non-fatal offline sync
    }
  });
}

const PROGRESS_THROTTLE_MS = 15_000;
const lastProgressWriteAt = new Map<string, number>();
const pendingProgressWrites = new Map<string, { itemId: string; resume: number; duration: number }>();

export async function updateCloudWatchProgressOnly(
  rawItemId: string,
  resumeTimeSec: number,
  durationSec: number,
  forceFlush = false
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const itemId = sanitizeItemKey(rawItemId);
  const docId = `${user.uid}_${itemId}`;
  if (!knownHistoryDocIds.has(docId)) return;

  const safeResume = Math.floor(clampNumber(resumeTimeSec, 0, 86400, 0));
  const safeDuration = Math.floor(clampNumber(durationSec, 0, 86400, 0));
  const finalResume =
    safeDuration > 120 && safeResume / safeDuration >= 0.96 ? 0 : safeResume;

  const now = Date.now();
  const lastWrite = lastProgressWriteAt.get(docId) ?? 0;
  if (!forceFlush && now - lastWrite < PROGRESS_THROTTLE_MS) {
    pendingProgressWrites.set(docId, { itemId, resume: finalResume, duration: safeDuration });
    return;
  }

  pendingProgressWrites.delete(docId);
  lastProgressWriteAt.set(docId, now);

  return enqueueDocWrite(`watchHistory/${docId}`, async () => {
    if (!knownHistoryDocIds.has(docId)) return;
    try {
      const res = await fetch(`/api/user/watch-history/${encodeURIComponent(itemId)}/progress`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ resumeTimeSec: finalResume, durationSec: safeDuration }),
      });
      if (res.status === 404) {
        knownHistoryDocIds.delete(docId);
      }
    } catch {
      // non-fatal offline progress update
    }
  });
}

export async function flushPendingCloudWatchProgress(): Promise<void> {
  const user = auth.currentUser;
  if (!user || pendingProgressWrites.size === 0) return;
  const entries = Array.from(pendingProgressWrites.entries());
  pendingProgressWrites.clear();

  await Promise.all(
    entries.map(([docId, data]) => {
      lastProgressWriteAt.set(docId, Date.now());
      return enqueueDocWrite(`watchHistory/${docId}`, async () => {
        if (!knownHistoryDocIds.has(docId)) return;
        try {
          await fetch(`/api/user/watch-history/${encodeURIComponent(data.itemId)}/progress`, {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ resumeTimeSec: data.resume, durationSec: data.duration }),
          });
        } catch {
          // non-blocking flush
        }
      });
    })
  );
}

export async function deleteCloudWatchHistoryItem(rawItemId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const itemId = sanitizeItemKey(rawItemId);
  const docId = `${user.uid}_${itemId}`;

  return enqueueDocWrite(`watchHistory/${docId}`, async () => {
    try {
      await fetch(`/api/user/watch-history/${encodeURIComponent(itemId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: buildAuthHeaders(),
      });
      knownHistoryDocIds.delete(docId);
    } catch {
      // non-fatal
    }
  });
}

export async function clearCloudWatchHistoryItems(
  _items: WatchHistoryItem[]
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  try {
    await fetch('/api/user/watch-history', {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: buildAuthHeaders(),
    });
    knownHistoryDocIds.clear();
  } catch {
    // non-fatal
  }
}

export async function upsertCloudCatalogFavorite(item: CatalogMovie): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const canonical = mergeCatalogItemMetadata(item);
  const favId = getCatalogFavoriteKey(canonical);
  const docId = `${user.uid}_${favId}`;

  const payload: Record<string, unknown> = {
    favId,
    id: canonical.id || favId,
    mediaType: canonical.mediaType === 'tv' ? 'tv' : 'movie',
    title: clampString(canonical.title, 200, 'Favorito'),
    year: clampString(canonical.year, 16, canonical.mediaType === 'tv' ? 'TV' : 'HD'),
    rating: clampString(canonical.rating, 16, ''),
    overview: clampString(canonical.overview, 400, ''),
    poster: clampString(canonical.poster, 600, '/icon.svg'),
    backdrop: clampString(canonical.backdrop || canonical.poster, 600, '/icon.svg'),
    languages: canonical.languages || ['Castellano', 'Latino', 'EN'],
  };

  const tmdbId = clampOptionalPositiveInt(canonical.tmdbId, 1, 999999999);
  if (tmdbId !== undefined) payload.tmdbId = tmdbId;
  const movidyUrl = optionalClampedString(canonical.movidyUrl, 600);
  if (movidyUrl) payload.movidyUrl = movidyUrl;
  const bingetrixUrl = optionalClampedString(canonical.bingetrixUrl, 600);
  if (bingetrixUrl) payload.bingetrixUrl = bingetrixUrl;

  return enqueueDocWrite(`favorites/${docId}`, async () => {
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
    try {
      const res = await fetch('/api/user/favorites/catalog', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        knownFavoriteDocIds.add(docId);
      }
    } catch {
      // non-fatal
    }
  });
}

export async function upsertCloudChannelFavorite(ch: FavoriteChannelItem): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const favId = sanitizeItemKey(ch.favId);
  const docId = `${user.uid}_${favId}`;

  const validSport =
    ch.sport === 'soccer' ||
    ch.sport === 'motor' ||
    ch.sport === 'basketball' ||
    ch.sport === 'tennis' ||
    ch.sport === 'other'
      ? ch.sport
      : 'soccer';

  const payload = {
    favId,
    title: clampString(ch.title, 200, ch.channelLabel || 'Canal en Directo'),
    channelLabel: clampString(ch.channelLabel, 120, 'Señal HD'),
    channelUrl: clampString(ch.channelUrl, 600, ''),
    competition: clampString(ch.competition, 120, 'Deportes'),
    sport: validSport,
    poster: optionalClampedString(ch.poster, 600),
  };

  return enqueueDocWrite(`favorites/${docId}`, async () => {
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
    try {
      const res = await fetch('/api/user/favorites/channel', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        knownFavoriteDocIds.add(docId);
      }
    } catch {
      // non-fatal
    }
  });
}

export async function deleteCloudFavoriteById(rawFavId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const favId = sanitizeItemKey(rawFavId);
  const docId = `${user.uid}_${favId}`;

  return enqueueDocWrite(`favorites/${docId}`, async () => {
    try {
      await fetch(`/api/user/favorites/${encodeURIComponent(favId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: buildAuthHeaders(),
      });
      knownFavoriteDocIds.delete(docId);
    } catch {
      // non-fatal
    }
  });
}

export async function deleteCloudCatalogFavoriteAndDuplicates(
  item: CatalogMovie,
  extraRawKeys: string[] = []
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const keysToDelete = new Set<string>();
  keysToDelete.add(getCatalogFavoriteKey(item));
  if (item.id) {
    keysToDelete.add(sanitizeItemKey(item.id));
    keysToDelete.add(sanitizeItemKey(`movie-${item.id}`));
    keysToDelete.add(sanitizeItemKey(`series-${item.id}`));
  }
  for (const k of extraRawKeys) {
    if (k) keysToDelete.add(sanitizeItemKey(k));
  }

  const titleKey = `${item.mediaType === 'tv' ? 'tv' : 'movie'}:${normalizeCatalogTitle(item.title)}`;
  const knownRawIdsForTitle = favoriteTitleToRawFavIds.get(titleKey);
  if (knownRawIdsForTitle) {
    for (const rawId of knownRawIdsForTitle) {
      keysToDelete.add(sanitizeItemKey(rawId));
    }
    favoriteTitleToRawFavIds.delete(titleKey);
  }
  knownFavoriteTitleKeys.delete(titleKey);

  await Promise.all(
    Array.from(keysToDelete).map((favKey) =>
      deleteCloudFavoriteById(favKey).catch(() => {})
    )
  );
}
