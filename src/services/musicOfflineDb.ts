import type { MusicTrack } from '../types/music';

const DB_NAME = 'riffan_music_offline_db_v1';
const STORE_NAME = 'tracks';

export interface OfflineTrackMeta {
  trackId: string;
  title: string;
  artist: string;
  sizeBytes: number;
  mimeType: string;
  savedAt: number;
  track?: MusicTrack;
}

interface StoredOfflineTrackRecord extends OfflineTrackMeta {
  blob: Blob;
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'trackId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveOfflineTrackAudio(
  trackOrId: MusicTrack | string,
  blob: Blob,
  meta?: Partial<OfflineTrackMeta>
): Promise<boolean> {
  const db = await openOfflineDb();
  if (!db) return false;
  const track = typeof trackOrId === 'string' ? meta?.track : trackOrId;
  const trackId = typeof trackOrId === 'string' ? trackOrId : trackOrId.id;
  const record: StoredOfflineTrackRecord = {
    trackId,
    title: meta?.title || track?.title || 'Pista',
    artist: meta?.artist || track?.artist?.name || 'Artista',
    sizeBytes: blob.size,
    mimeType: blob.type || 'audio/mpeg',
    savedAt: Date.now(),
    track,
    blob,
  };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function getOfflineTrackBlob(trackId: string): Promise<Blob | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(trackId);
      req.onsuccess = () => {
        const row = req.result as StoredOfflineTrackRecord | undefined;
        resolve(row?.blob ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listOfflineTrackMeta(): Promise<OfflineTrackMeta[]> {
  const db = await openOfflineDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (req.result || []) as StoredOfflineTrackRecord[];
        resolve(
          rows.map((r) => ({
            trackId: r.trackId,
            title: r.title,
            artist: r.artist,
            sizeBytes: r.sizeBytes,
            mimeType: r.mimeType,
            savedAt: r.savedAt,
            track: r.track,
          }))
        );
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function deleteOfflineTrackAudio(trackId: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(trackId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearAllOfflineTracks(): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
