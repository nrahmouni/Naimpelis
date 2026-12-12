import { auth, buildAuthHeaders } from '../../firebase';
import type { MusicPersistedSnapshot } from '../../store/useMusicStore';

export function buildCloudMusicPayload(
  snapshot: MusicPersistedSnapshot
): MusicPersistedSnapshot {
  return {
    likedTracks: (snapshot.likedTracks || []).slice(0, 500),
    recentTracks: (snapshot.recentTracks || []).slice(0, 80),
    userPlaylists: (snapshot.userPlaylists || []).slice(0, 50),
    savedAlbums: (snapshot.savedAlbums || []).slice(0, 100),
    savedPlaylists: (snapshot.savedPlaylists || []).slice(0, 100),
    searchHistory: (snapshot.searchHistory || []).slice(0, 30),
    tasteProfile: snapshot.tasteProfile,
    listeningStats: snapshot.listeningStats,
    updatedAt: Date.now(),
  };
}

export async function pushCloudMusicLibrary(
  payload: MusicPersistedSnapshot
): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await fetch('/api/sync/music', {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
  } catch {
    // offline-resilient best effort
  }
}

export function subscribeCloudMusicLibrary(
  uid: string,
  onPayload: (payload: Partial<MusicPersistedSnapshot>) => void,
  onEmpty?: () => void
): () => void {
  if (!uid || typeof fetch === 'undefined') return () => {};
  let active = true;

  void fetch(`/api/sync/music?uid=${encodeURIComponent(uid)}`, {
    headers: buildAuthHeaders(),
  })
    .then(async (res) => {
      if (!active) return;
      if (!res.ok) {
        onEmpty?.();
        return;
      }
      const data = (await res.json()) as { library?: Partial<MusicPersistedSnapshot> | null };
      if (!active) return;
      if (data.library) {
        onPayload(data.library);
      } else {
        onEmpty?.();
      }
    })
    .catch(() => {});

  return () => {
    active = false;
  };
}
