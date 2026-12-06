import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { auth, db, isTransientFirestoreError } from '../../firebase';
import type { CloudMusicPayload, MusicPersistedSnapshot } from '../../types/music';

export function buildCloudMusicPayload(snap: MusicPersistedSnapshot): CloudMusicPayload {
  return {
    likedTracks: Array.isArray(snap.likedTracks) ? snap.likedTracks.slice(0, 300) : [],
    userPlaylists: Array.isArray(snap.userPlaylists) ? snap.userPlaylists.slice(0, 50) : [],
    tasteProfile: {
      favoriteArtists: Array.isArray(snap.tasteProfile?.favoriteArtists)
        ? snap.tasteProfile.favoriteArtists.slice(0, 80)
        : [],
      favoriteGenres: Array.isArray(snap.tasteProfile?.favoriteGenres)
        ? snap.tasteProfile.favoriteGenres.slice(0, 40)
        : [],
    },
    listeningStats: {
      totalPlays: Math.max(0, Number(snap.listeningStats?.totalPlays) || 0),
      totalMinutes: Math.max(0, Number(snap.listeningStats?.totalMinutes) || 0),
    },
    autoplaySimilar: snap.autoplaySimilar !== false,
    updatedAt: Date.now(),
  };
}

export async function pushCloudMusicLibrary(payload: CloudMusicPayload): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || !db) return;
  try {
    await setDoc(
      doc(db, 'musicLibraries', uid),
      {
        uid,
        ...payload,
        serverUpdatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    if (!isTransientFirestoreError(err)) {
      console.warn('[cloudMusicSync] Failed to push music library:', err);
    }
  }
}

export function subscribeCloudMusicLibrary(
  uid: string,
  onData: (payload: CloudMusicPayload) => void,
  onMissingLocalSync?: () => void
): () => void {
  if (!uid || !db) return () => undefined;
  let notifiedMissing = false;
  return onSnapshot(
    doc(db, 'musicLibraries', uid),
    (snapshot) => {
      if (!snapshot.exists()) {
        if (!notifiedMissing) {
          notifiedMissing = true;
          onMissingLocalSync?.();
        }
        return;
      }
      const data = snapshot.data() as Partial<CloudMusicPayload> | undefined;
      if (!data) return;
      onData(
        buildCloudMusicPayload({
          likedTracks: Array.isArray(data.likedTracks) ? data.likedTracks : [],
          userPlaylists: Array.isArray(data.userPlaylists) ? data.userPlaylists : [],
          tasteProfile: {
            favoriteArtists: Array.isArray(data.tasteProfile?.favoriteArtists)
              ? data.tasteProfile.favoriteArtists
              : [],
            favoriteGenres: Array.isArray(data.tasteProfile?.favoriteGenres)
              ? data.tasteProfile.favoriteGenres
              : [],
          },
          listeningStats: {
            totalPlays: Number(data.listeningStats?.totalPlays) || 0,
            totalMinutes: Number(data.listeningStats?.totalMinutes) || 0,
          },
          autoplaySimilar: data.autoplaySimilar !== false,
        })
      );
    },
    () => {
      // Permission or offline transient error: fail silently without crashing playback
    }
  );
}
