/**
 * @module indexedDbAdapter
 * @description Non-blocking async IndexedDB key-value persistence for Cine showcase data
 * and playback progress with automatic localStorage fallback and debounced slice writes.
 */

const DB_NAME = 'riffan-cine-db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const DEFAULT_DEBOUNCE_MS = 450;

interface PendingWrite {
  timer: ReturnType<typeof setTimeout>;
  value: unknown;
  resolvers: Array<() => void>;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
const pendingWrites = new Map<string, PendingWrite>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openCineDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function readLocalFallback<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeLocalFallback(key: string, value: unknown): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors gracefully
  }
}

export async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openCineDb();
  if (!db) {
    return readLocalFallback<T>(key);
  }

  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const result = req.result as T | undefined;
        if (result !== undefined) {
          resolve(result);
        } else {
          // One-way migration fallback from existing localStorage key
          resolve(readLocalFallback<T>(key));
        }
      };
      req.onerror = () => resolve(readLocalFallback<T>(key));
    } catch {
      resolve(readLocalFallback<T>(key));
    }
  });
}

export async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openCineDb();
  if (!db) {
    writeLocalFallback(key, value);
    return;
  }

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        writeLocalFallback(key, value);
        resolve();
      };
    } catch {
      writeLocalFallback(key, value);
      resolve();
    }
  });
}

export function idbSetDebounced(
  key: string,
  value: unknown,
  delayMs: number = DEFAULT_DEBOUNCE_MS
): Promise<void> {
  const safeDelay = Math.max(0, delayMs);
  const existing = pendingWrites.get(key);
  if (existing) {
    clearTimeout(existing.timer);
    existing.value = value;
    return new Promise<void>((resolve) => {
      existing.resolvers.push(resolve);
      existing.timer = setTimeout(() => {
        void flushPendingWrite(key);
      }, safeDelay);
    });
  }

  return new Promise<void>((resolve) => {
    const entry: PendingWrite = {
      value,
      resolvers: [resolve],
      timer: setTimeout(() => {
        void flushPendingWrite(key);
      }, safeDelay),
    };
    pendingWrites.set(key, entry);
  });
}

async function flushPendingWrite(key: string): Promise<void> {
  const entry = pendingWrites.get(key);
  if (!entry) return;
  pendingWrites.delete(key);
  await idbSet(key, entry.value);
  for (const r of entry.resolvers) {
    r();
  }
}

export async function idbRemove(key: string): Promise<void> {
  const existing = pendingWrites.get(key);
  if (existing) {
    clearTimeout(existing.timer);
    pendingWrites.delete(key);
    for (const r of existing.resolvers) r();
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
  const db = await openCineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export interface DebounceController<T> {
  schedule: (value: T) => void;
  flush: () => void;
  cancel: () => void;
}

/**
 * Pure debouncer for persisting slices without blocking the main thread.
 */
export function createSliceDebouncer<T>(
  writer: (value: T) => void,
  delayMs: number = DEFAULT_DEBOUNCE_MS
): DebounceController<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let hasPending = false;
  let latestValue!: T;

  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    hasPending = false;
  };

  const flush = () => {
    if (!hasPending) return;
    const val = latestValue;
    cancel();
    writer(val);
  };

  const schedule = (value: T) => {
    latestValue = value;
    hasPending = true;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(flush, Math.max(0, delayMs));
  };

  return { schedule, flush, cancel };
}
