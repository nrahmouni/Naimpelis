import { auth, buildAuthHeaders } from '../../firebase';
import type { RoomQueueItem, SavedFriend } from '../../types';
import { deriveFriendCode, sanitizeItemKey } from '../../utils/storage';
import {
  clampOptionalPositiveInt,
  clampString,
  enqueueDocWrite,
  knownFriendDocIds,
  knownSavedRoomDocIds,
  normalizePreferLang,
  optionalClampedString,
  sanitizeHexColor,
} from './cloudSyncSanitizers';

function sanitizePersistedQueue(items: RoomQueueItem[]): Record<string, unknown>[] {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 12).map((q, idx) => {
    const validKind =
      q.kind === 'tv' || q.kind === 'youtube' || q.kind === 'direct' ? q.kind : 'movie';
    const entry: Record<string, unknown> = {
      id: clampString(q.id, 64, `q-${idx + 1}`),
      kind: validKind,
      title: clampString(q.title, 200, 'Título en cola'),
      subtitle: clampString(q.subtitle, 200, 'HD'),
      addedBy: clampString(q.addedBy, 40, 'Anfitrión'),
    };
    const poster = optionalClampedString(q.poster, 600);
    if (poster) entry.poster = poster;
    const tmdbId = clampOptionalPositiveInt(q.tmdbId, 1, 999999999);
    if (tmdbId !== undefined) entry.tmdbId = tmdbId;
    const season = clampOptionalPositiveInt(q.season, 1, 200);
    if (season !== undefined) entry.season = season;
    const episode = clampOptionalPositiveInt(q.episode, 1, 5000);
    if (episode !== undefined) entry.episode = episode;
    const youtubeId = optionalClampedString(q.youtubeId, 32);
    if (youtubeId) entry.youtubeId = youtubeId;
    const url = optionalClampedString(q.url, 600);
    if (url) entry.url = url;
    const normalizedLang = normalizePreferLang(q.preferLang);
    if (q.preferLang) entry.preferLang = normalizedLang;
    return entry;
  });
}

export async function upsertCloudSavedRoom(params: {
  roomCode: string;
  roomName: string;
  hasPin: boolean;
  pinCode?: string;
  hostOnlyControl: boolean;
  lastActiveTitle?: string;
  queueItems: RoomQueueItem[];
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const cleanCode = params.roomCode
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
  if (cleanCode.length < 2) return;

  const validPin =
    params.hasPin && typeof params.pinCode === 'string' && /^[0-9]{4}$/.test(params.pinCode)
      ? params.pinCode
      : undefined;

  const docId = `${user.uid}_${cleanCode}`;
  const payload = {
    roomCode: cleanCode,
    roomName: clampString(params.roomName, 60, `Sala ${cleanCode.toUpperCase()}`),
    hasPin: Boolean(validPin),
    pinCode: validPin,
    hostOnlyControl: Boolean(params.hostOnlyControl),
    lastActiveTitle: optionalClampedString(params.lastActiveTitle, 200),
    queueItems: sanitizePersistedQueue(params.queueItems),
  };

  return enqueueDocWrite(`savedRooms/${docId}`, async () => {
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
    try {
      const res = await fetch('/api/user/saved-rooms', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        knownSavedRoomDocIds.add(docId);
      }
    } catch {
      // non-fatal
    }
  });
}

export async function deleteCloudSavedRoom(rawRoomCode: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const cleanCode = rawRoomCode
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
  if (cleanCode.length < 2) return;

  const docId = `${user.uid}_${cleanCode}`;

  return enqueueDocWrite(`savedRooms/${docId}`, async () => {
    try {
      await fetch(`/api/user/saved-rooms/${encodeURIComponent(cleanCode)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: buildAuthHeaders(),
      });
      knownSavedRoomDocIds.delete(docId);
    } catch {
      // non-fatal
    }
  });
}

export async function upsertCloudFriend(friend: SavedFriend): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const cleanFriendId = sanitizeItemKey(friend.friendId);
  if (!cleanFriendId || cleanFriendId === user.uid) return;

  const docId = `${user.uid}_${cleanFriendId}`;
  const payload = {
    friendId: cleanFriendId,
    name: clampString(friend.name, 40, 'Amigo'),
    avatar: clampString(friend.avatar || '🍿', 16, '🍿'),
    color: sanitizeHexColor(friend.color),
    friendCode: clampString(
      (friend.friendCode || deriveFriendCode(cleanFriendId)).replace(/[^a-zA-Z0-9_-]/g, ''),
      24,
      deriveFriendCode(cleanFriendId)
    ),
  };

  return enqueueDocWrite(`friends/${docId}`, async () => {
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
    try {
      const res = await fetch('/api/user/friends', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        knownFriendDocIds.add(docId);
      }
    } catch {
      // non-fatal
    }
  });
}

export async function deleteCloudFriend(rawFriendId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const cleanFriendId = sanitizeItemKey(rawFriendId);
  if (!cleanFriendId) return;

  const docId = `${user.uid}_${cleanFriendId}`;

  return enqueueDocWrite(`friends/${docId}`, async () => {
    try {
      await fetch(`/api/user/friends/${encodeURIComponent(cleanFriendId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: buildAuthHeaders(),
      });
      knownFriendDocIds.delete(docId);
    } catch {
      // non-fatal
    }
  });
}
