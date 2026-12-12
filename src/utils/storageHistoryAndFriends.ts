import type { SavedFriend, WatchHistoryItem } from '../types';

const WATCH_HISTORY_KEY = 'naimcine_watch_history_v1';
const SAVED_FRIENDS_KEY = 'naimcine_saved_friends_v1';
const MAX_HISTORY_ITEMS = 80;
const MAX_FRIENDS = 100;

export function sanitizeItemKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 96);
}

export function stripMediaPrefix(id: string): string {
  return String(id || '')
    .trim()
    .replace(/^(?:movie|series|tv|show|film)-/i, '');
}

export function normalizeCatalogTitle(title: string): string {
  return String(title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function canonicalizeHistoryItemId(item: Pick<WatchHistoryItem, 'id' | 'mediaType' | 'tmdbId' | 'title'>): string {
  const prefix = item.mediaType === 'tv' ? 'series' : 'movie';
  if (item.tmdbId && Number.isFinite(Number(item.tmdbId)) && Number(item.tmdbId) > 0) {
    return sanitizeItemKey(`${prefix}-${Number(item.tmdbId)}`);
  }
  const stripped = stripMediaPrefix(item.id || '');
  if (stripped) return sanitizeItemKey(`${prefix}-${stripped}`);
  const norm = normalizeCatalogTitle(item.title || 'item').replace(/\s+/g, '-');
  return sanitizeItemKey(`${prefix}-${norm || 'item'}`);
}

export function isSameHistoryItem(a: WatchHistoryItem, b: WatchHistoryItem): boolean {
  if (!a || !b) return false;
  if (a.mediaType !== b.mediaType) return false;
  if (a.tmdbId && b.tmdbId && Number(a.tmdbId) > 0 && Number(a.tmdbId) === Number(b.tmdbId)) {
    return true;
  }
  if (canonicalizeHistoryItemId(a) === canonicalizeHistoryItemId(b)) return true;
  const tA = normalizeCatalogTitle(a.title);
  const tB = normalizeCatalogTitle(b.title);
  return Boolean(tA && tB && tA === tB);
}

export function deduplicateWatchHistory(items: WatchHistoryItem[]): WatchHistoryItem[] {
  if (!Array.isArray(items)) return [];
  const sorted = [...items]
    .filter((i): i is WatchHistoryItem => Boolean(i && typeof i === 'object' && i.title))
    .sort((a, b) => (b.watchedAt || 0) - (a.watchedAt || 0));

  const result: WatchHistoryItem[] = [];
  for (const item of sorted) {
    const canonical: WatchHistoryItem = {
      ...item,
      id: canonicalizeHistoryItemId(item),
    };
    const idx = result.findIndex((existing) => isSameHistoryItem(existing, canonical));
    if (idx === -1) {
      result.push(canonical);
    } else {
      const prev = result[idx];
      result[idx] = {
        ...canonical,
        ...prev,
        resumeTimeSec: prev.resumeTimeSec ?? canonical.resumeTimeSec,
        durationSec: prev.durationSec ?? canonical.durationSec,
        watchedAt: Math.max(prev.watchedAt || 0, canonical.watchedAt || 0),
      };
    }
  }
  return result.slice(0, MAX_HISTORY_ITEMS);
}

export function getWatchHistory(): WatchHistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(WATCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return deduplicateWatchHistory(parsed as WatchHistoryItem[]);
  } catch {
    return [];
  }
}

export function saveWatchHistory(items: WatchHistoryItem[]): WatchHistoryItem[] {
  const clean = deduplicateWatchHistory(items);
  if (typeof window === 'undefined') return clean;
  try {
    localStorage.setItem(WATCH_HISTORY_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors
  }
  return clean;
}

export function addWatchHistoryItem(
  item: Omit<WatchHistoryItem, 'watchedAt'> & { watchedAt?: number }
): WatchHistoryItem[] {
  const entry: WatchHistoryItem = {
    ...item,
    id: canonicalizeHistoryItemId(item),
    watchedAt: item.watchedAt ?? Date.now(),
  };
  const current = getWatchHistory().filter((existing) => !isSameHistoryItem(existing, entry));
  return saveWatchHistory([entry, ...current]);
}

export function updateWatchHistoryProgress(
  idOrItem: string | Pick<WatchHistoryItem, 'id' | 'mediaType' | 'tmdbId' | 'title'>,
  resumeTimeSec: number,
  durationSec?: number
): WatchHistoryItem[] {
  const current = getWatchHistory();
  const targetId = typeof idOrItem === 'string' ? sanitizeItemKey(idOrItem) : canonicalizeHistoryItemId(idOrItem);
  const next = current.map((item) => {
    const matches =
      item.id === targetId ||
      sanitizeItemKey(item.id) === targetId ||
      (typeof idOrItem !== 'string' && isSameHistoryItem(item, { ...item, ...idOrItem }));
    if (!matches) return item;
    return {
      ...item,
      resumeTimeSec: Math.max(0, Math.floor(resumeTimeSec)),
      durationSec: durationSec && durationSec > 0 ? Math.floor(durationSec) : item.durationSec,
      watchedAt: Date.now(),
    };
  });
  return saveWatchHistory(next);
}

export function removeWatchHistoryItem(id: string): WatchHistoryItem[] {
  const cleanTarget = sanitizeItemKey(id);
  const current = getWatchHistory().filter(
    (item) => item.id !== id && sanitizeItemKey(item.id) !== cleanTarget
  );
  return saveWatchHistory(current);
}

export function clearWatchHistory(): WatchHistoryItem[] {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(WATCH_HISTORY_KEY);
    } catch {
      // ignore
    }
  }
  return [];
}

export function deriveFriendCode(userId: string): string {
  const seed = String(userId || 'riffan').trim();
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  let n = hash;
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[n % alphabet.length];
    n = Math.floor(n / alphabet.length) + ((i + 7) * 13);
  }
  return `RF-${code}`;
}

export function getSavedFriends(): SavedFriend[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SAVED_FRIENDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as SavedFriend[])
      .filter((f) => f && typeof f.friendId === 'string' && typeof f.name === 'string')
      .slice(0, MAX_FRIENDS);
  } catch {
    return [];
  }
}

export function saveFriendsList(friends: SavedFriend[]): SavedFriend[] {
  const seen = new Set<string>();
  const clean: SavedFriend[] = [];
  for (const f of friends) {
    if (!f || !f.friendId || seen.has(f.friendId)) continue;
    seen.add(f.friendId);
    clean.push(f);
    if (clean.length >= MAX_FRIENDS) break;
  }
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(SAVED_FRIENDS_KEY, JSON.stringify(clean));
    } catch {
      // ignore
    }
  }
  return clean;
}

export function upsertLocalFriend(
  friend: Omit<SavedFriend, 'addedAt'> & { addedAt?: number }
): SavedFriend[] {
  const entry: SavedFriend = {
    ...friend,
    friendCode: friend.friendCode || deriveFriendCode(friend.friendId),
    addedAt: friend.addedAt ?? Date.now(),
  };
  const rest = getSavedFriends().filter((f) => f.friendId !== entry.friendId);
  return saveFriendsList([entry, ...rest]);
}

export function removeLocalFriend(friendId: string): SavedFriend[] {
  const rest = getSavedFriends().filter((f) => f.friendId !== friendId);
  return saveFriendsList(rest);
}
