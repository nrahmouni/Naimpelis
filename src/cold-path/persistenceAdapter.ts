import type { ConvergenceCheckpoint, WatchProgressEntry } from '../core';

const DB_NAME = 'riffantv_cold_store_v1';
const DB_VERSION = 1;
const STORE_NAME = 'durable_kv';
const CHECKPOINT_STORAGE_KEY = 'rtv_convergence_checkpoint_v1';
const PROGRESS_STORAGE_KEY = 'rtv_watch_progress_v1';
const FAVORITES_STORAGE_KEY = 'rtv_favorite_channels_v1';

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        resolve((req.result as T | undefined) ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut<T>(key: string, value: T): Promise<boolean> {
  const db = await openDatabase();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function readLocalJson<T>(key: string): T | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota limits
  }
}

export interface DurableHydrationSnapshot {
  readonly checkpoint: ConvergenceCheckpoint | null;
  readonly progressEntries: readonly WatchProgressEntry[];
  readonly favoriteChannelIds: readonly string[];
}

class PersistenceAdapter {
  private memoryCheckpoint: ConvergenceCheckpoint | null = null;
  private memoryProgress: WatchProgressEntry[] = [];
  private memoryFavorites: string[] = [];

  public async saveCheckpoint(
    checkpoint: ConvergenceCheckpoint,
    progressEntries: readonly WatchProgressEntry[]
  ): Promise<void> {
    this.memoryCheckpoint = checkpoint;
    this.memoryProgress = [...progressEntries];
    this.memoryFavorites = [...checkpoint.favoriteChannelIds];

    writeLocalJson(CHECKPOINT_STORAGE_KEY, checkpoint);
    writeLocalJson(PROGRESS_STORAGE_KEY, this.memoryProgress);
    writeLocalJson(FAVORITES_STORAGE_KEY, this.memoryFavorites);

    await Promise.all([
      idbPut(CHECKPOINT_STORAGE_KEY, checkpoint),
      idbPut(PROGRESS_STORAGE_KEY, this.memoryProgress),
      idbPut(FAVORITES_STORAGE_KEY, this.memoryFavorites),
    ]);
  }

  public async loadHydrationSnapshot(): Promise<DurableHydrationSnapshot> {
    const [idbCheckpoint, idbProgress, idbFavorites] = await Promise.all([
      idbGet<ConvergenceCheckpoint>(CHECKPOINT_STORAGE_KEY),
      idbGet<WatchProgressEntry[]>(PROGRESS_STORAGE_KEY),
      idbGet<string[]>(FAVORITES_STORAGE_KEY),
    ]);

    const checkpoint =
      idbCheckpoint ??
      readLocalJson<ConvergenceCheckpoint>(CHECKPOINT_STORAGE_KEY) ??
      this.memoryCheckpoint;

    const progressEntries =
      idbProgress ??
      readLocalJson<WatchProgressEntry[]>(PROGRESS_STORAGE_KEY) ??
      this.memoryProgress;

    const favoriteChannelIds =
      idbFavorites ??
      readLocalJson<string[]>(FAVORITES_STORAGE_KEY) ??
      checkpoint?.favoriteChannelIds ??
      this.memoryFavorites;

    if (checkpoint) this.memoryCheckpoint = checkpoint;
    if (progressEntries.length > 0) this.memoryProgress = [...progressEntries];
    if (favoriteChannelIds.length > 0) this.memoryFavorites = [...favoriteChannelIds];

    return {
      checkpoint,
      progressEntries,
      favoriteChannelIds,
    };
  }

  public async resetForTests(): Promise<void> {
    this.memoryCheckpoint = null;
    this.memoryProgress = [];
    this.memoryFavorites = [];
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(CHECKPOINT_STORAGE_KEY);
        localStorage.removeItem(PROGRESS_STORAGE_KEY);
        localStorage.removeItem(FAVORITES_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
  }
}

export const persistenceAdapter = new PersistenceAdapter();
