import type { GoalReplayItem } from '../components/player/GoalReplaysGallery';

const DB_NAME = 'riffan_goal_replays_db_v1';
const STORE_NAME = 'replays';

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
  blob: Blob;
  fileName: string;
  mimeType: string;
  durationSec: number;
  aspectRatio: GoalReplayItem['clip']['aspectRatio'];
  serverClipUrl?: string;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('matchKey', 'matchKey', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadGoalReplaysFromDb(matchKey: string): Promise<GoalReplayItem[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const idx = tx.objectStore(STORE_NAME).index('matchKey');
      const req = idx.getAll(IDBKeyRange.only(matchKey));
      req.onsuccess = () => {
        const rows = (req.result || []) as StoredGoalReplayRecord[];
        const items: GoalReplayItem[] = rows
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((row) => ({
            id: row.id,
            title: row.title,
            minuteLabel: row.minuteLabel,
            scoreLabel: row.scoreLabel,
            createdAt: row.createdAt,
            source: row.source,
            isDisallowedVar: row.isDisallowedVar,
            captureCenterMs: row.captureCenterMs,
            clip: {
              blob: row.blob,
              url: URL.createObjectURL(row.blob),
              fileName: row.fileName,
              mimeType: row.mimeType,
              durationSec: row.durationSec,
              aspectRatio: row.aspectRatio,
              serverClipUrl: row.serverClipUrl,
            },
          }));
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveGoalReplayToDb(matchKey: string, item: GoalReplayItem): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const record: StoredGoalReplayRecord = {
        id: item.id,
        matchKey,
        title: item.title,
        minuteLabel: item.minuteLabel,
        scoreLabel: item.scoreLabel,
        createdAt: item.createdAt,
        source: item.source,
        isDisallowedVar: item.isDisallowedVar,
        captureCenterMs: item.captureCenterMs,
        blob: item.clip.blob,
        fileName: item.clip.fileName,
        mimeType: item.clip.mimeType,
        durationSec: item.clip.durationSec,
        aspectRatio: item.clip.aspectRatio,
        serverClipUrl: item.clip.serverClipUrl,
      };
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function updateGoalReplayInDb(
  id: string,
  patch: Partial<Pick<GoalReplayItem, 'isDisallowedVar' | 'title' | 'minuteLabel' | 'scoreLabel'>>
): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as StoredGoalReplayRecord | undefined;
        if (existing) {
          store.put({ ...existing, ...patch });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteGoalReplayFromDb(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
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
