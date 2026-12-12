import { auth, buildAuthHeaders } from '../../firebase';
import type { CloudSavedRoom, SavedFriend } from '../../types';
import { deriveFriendCode, sanitizeItemKey } from '../../utils/storage';
import {
  buildSavedRoomDocId,
  clampOptionalPositiveInt,
  clampString,
  enqueueDocWrite,
  knownFriendDocIds,
  knownSavedRoomDocIds,
  normalizePreferLang,
  optionalClampedString,
  sanitizeHexColor,
} from './cloudSyncSanitizers';

function sanitizeRoomCode(rawCode: string): string {
  return String(rawCode || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
}

export async function upsertCloudSavedRoom(
  room: Omit<CloudSavedRoom, 'updatedAt'> & { updatedAt?: number }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const roomCode = sanitizeRoomCode(room.roomCode);
  if (roomCode.length < 2) return;

  const docId = buildSavedRoomDocId(user.uid, roomCode);
  const validPin =
    room.hasPin && typeof room.pinCode === 'string' && /^[0-9]{4}$/.test(room.pinCode)
      ? room.pinCode
      : undefined;

  const queueItems = (Array.isArray(room.queueItems) ? room.queueItems : [])
    .slice(0, 12)
    .map((q, idx) => {
      const entry: Record<string, unknown> = {
        id: clampString(q.id, 64, `q-${idx}`),
        kind:
          q.kind === 'tv' || q.kind === 'youtube' || q.kind === 'direct' ? q.kind : 'movie',
        title: clampString(q.title, 180, 'Contenido'),
        subtitle: clampString(q.subtitle, 160, 'HD'),
        preferLang: normalizePreferLang(q.preferLang),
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
      return entry;
    });

  const payload: Record<string, unknown> = {
    roomCode,
    roomName: clampString(room.roomName, 60, `Sala ${roomCode.toUpperCase()}`),
    hasPin: Boolean(validPin),
    hostOnlyControl: Boolean(room.hostOnlyControl),
    queueItems,
  };
  if (validPin) payload.pinCode = validPin;
  const lastActiveTitle = optionalClampedString(room.lastActiveTitle, 200);
  if (lastActiveTitle) payload.lastActiveTitle = lastActiveTitle;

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
      // non-fatal offline sync
    }
  });
}

export async function deleteCloudSavedRoom(rawRoomCode: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const roomCode = sanitizeRoomCode(rawRoomCode);
  if (!roomCode) return;

  const docId = buildSavedRoomDocId(user.uid, roomCode);
  return enqueueDocWrite(`savedRooms/${docId}`, async () => {
    try {
      await fetch(`/api/user/saved-rooms/${encodeURIComponent(roomCode)}`, {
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

  const friendId = sanitizeItemKey(friend.friendId);
  if (!friendId || friendId === user.uid) return;

  const docId = `${user.uid}_${friendId}`;
  const payload = {
    friendId,
    name: clampString(friend.name, 40, 'Amigo'),
    avatar: clampString(friend.avatar, 16, '🍿'),
    color: sanitizeHexColor(friend.color),
    friendCode: clampString(friend.friendCode, 24, deriveFriendCode(friendId)),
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
      // non-fatal offline sync
    }
  });
}

export async function deleteCloudFriend(rawFriendId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const friendId = sanitizeItemKey(rawFriendId);
  if (!friendId) return;

  const docId = `${user.uid}_${friendId}`;
  return enqueueDocWrite(`friends/${docId}`, async () => {
    try {
      await fetch(`/api/user/friends/${encodeURIComponent(friendId)}`, {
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
