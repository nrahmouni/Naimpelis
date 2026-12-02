import type { ClipAspectRatio, ClipCropMode, GeneratedClipResult } from './instantClipRecorder';
import type { GoalReplayItem } from '../components/player/GoalReplaysGallery';

const DB_NAME = 'riffan_goal_replays_v1';
const STORE_NAME = 'replays';
const MAX_AGE_MS = 48 * 60 * 60 * 1000; // 48 hours
const MAX_GLOBAL_CLIPS = 25;

interface StoredGoalReplayRecord {
  id: string;
  matchKey: string;
  title: string;
  minuteLabel: string;
  scoreLabel: string;
  createdAt: number;
  source: GoalReplayItem['source'];
  isDisallowedVar?: boolean;
  captureCenterMs?: number;
  durationSec: number;
  aspectRatio: ClipAspectRatio;
  cropMode?: ClipCropMode;
  sharedId?: string;
  fileName: string;
  isMp4: boolean;
  mp4Blob: Blob;
  posterBlob?: Blob;
}

function openGoalReplaysDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('matchKey', 'matchKey', { unique: false });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function recordToGoalReplayItem(rec: StoredGoalReplayRecord): GoalReplayItem {
  const blobUrl = URL.createObjectURL(rec.mp4Blob);
  const posterUrl = rec.posterBlob ? URL.createObjectURL(rec.posterBlob) : undefined;
  const clip: GeneratedClipResult = {
    blob: rec.mp4Blob,
    blobUrl,
    fileName: rec.fileName,
    durationSec: rec.durationSec,
    aspectRatio: rec.aspectRatio,
    cropMode: rec.cropMode,
    sharedId: rec.sharedId,
    isMp4: rec.isMp4,
    posterBlob: rec.posterBlob,
    posterUrl,
  };
  return {
    id: rec.id,
    title: rec.title,
    minuteLabel: rec.minuteLabel,
    scoreLabel: rec.scoreLabel,
    createdAt: rec.createdAt,
    source: rec.source,
    isDisallowedVar: rec.isDisallowedVar,
    captureCenterMs: rec.captureCenterMs,
    clip,
  };
}

export async function pruneGoalReplaysDb(): Promise<void> {
  const db = await openGoalReplaysDb();
  if (!db) return;
  const cutoff = Date.now() - MAX_AGE_MS;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const idx = store.index('createdAt');
      const req = idx.openCursor(undefined, 'prev');
      let count = 0;
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve();
          return;
        }
        const row = cursor.value as StoredGoalReplayRecord;
        count += 1;
        if (row.createdAt < cutoff || count > MAX_GLOBAL_CLIPS) {
          cursor.delete();
        }
        cursor.continue();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveGoalReplayToDb(matchKey: string, item: GoalReplayItem): Promise<void> {
  const db = await openGoalReplaysDb();
  if (!db || !item.clip?.blob) return;

  const rec: StoredGoalReplayRecord = {
    id: item.id,
    matchKey,
    title: item.title,
    minuteLabel: item.minuteLabel,
    scoreLabel: item.scoreLabel,
    createdAt: item.createdAt,
    source: item.source,
    isDisallowedVar: item.isDisallowedVar,
    captureCenterMs: item.captureCenterMs,
    durationSec: item.clip.durationSec,
    aspectRatio: item.clip.aspectRatio,
    cropMode: item.clip.cropMode,
    sharedId: item.clip.sharedId,
    fileName: item.clip.fileName,
    isMp4: item.clip.isMp4,
    mp4Blob: item.clip.blob,
    posterBlob: item.clip.posterBlob,
  };

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  void pruneGoalReplaysDb();
}

export async function loadGoalReplaysFromDb(matchKey: string): Promise<GoalReplayItem[]> {
  const db = await openGoalReplaysDb();
  if (!db) return [];
  const cutoff = Date.now() - MAX_AGE_MS;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const idx = tx.objectStore(STORE_NAME).index('matchKey');
      const req = idx.getAll(matchKey);
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as StoredGoalReplayRecord[]) : [];
        const valid = rows
          .filter((r) => r.createdAt >= cutoff && r.mp4Blob && r.mp4Blob.size > 1024)
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, 14)
          .map(recordToGoalReplayItem);
        resolve(valid);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function updateGoalReplayInDb(
  id: string,
  patch: Partial<
    Pick<
      GoalReplayItem,
      'title' | 'minuteLabel' | 'scoreLabel' | 'isDisallowedVar' | 'captureCenterMs'
    >
  > & { clip?: GeneratedClipResult }
): Promise<void> {
  const db = await openGoalReplaysDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as StoredGoalReplayRecord | undefined;
        if (!existing) {
          resolve();
          return;
        }
        const next: StoredGoalReplayRecord = {
          ...existing,
          title: patch.title ?? existing.title,
          minuteLabel: patch.minuteLabel ?? existing.minuteLabel,
          scoreLabel: patch.scoreLabel ?? existing.scoreLabel,
          isDisallowedVar:
            patch.isDisallowedVar !== undefined
              ? patch.isDisallowedVar
              : existing.isDisallowedVar,
          captureCenterMs:
            patch.captureCenterMs !== undefined
              ? patch.captureCenterMs
              : existing.captureCenterMs,
          ...(patch.clip
            ? {
                durationSec: patch.clip.durationSec,
                aspectRatio: patch.clip.aspectRatio,
                cropMode: patch.clip.cropMode ?? existing.cropMode,
                sharedId: patch.clip.sharedId ?? existing.sharedId,
                fileName: patch.clip.fileName,
                isMp4: patch.clip.isMp4,
                mp4Blob: patch.clip.blob,
                posterBlob: patch.clip.posterBlob ?? existing.posterBlob,
              }
            : {}),
        };
        store.put(next);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteGoalReplayFromDb(id: string): Promise<void> {
  const db = await openGoalReplaysDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
