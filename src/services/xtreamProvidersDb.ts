import type { ProviderCatalogData } from '../types/providers';

const DB_NAME = 'riffantv_xtream_providers_v1';
const DB_VERSION = 1;
const STORE_NAME = 'catalogs';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

interface CachedCatalogRecord {
  providerId: string;
  cachedAt: number;
  catalog: ProviderCatalogData;
}

const memoryFallback = new Map<string, CachedCatalogRecord>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openProvidersDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'providerId' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => resolve(null);
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function isFreshRecord(record: CachedCatalogRecord | undefined): record is CachedCatalogRecord {
  if (!record || !record.catalog) return false;
  return Date.now() - record.cachedAt < CACHE_TTL_MS;
}

export async function readCachedProviderCatalog(
  providerId: string
): Promise<ProviderCatalogData | null> {
  const key = String(providerId || '').trim();
  if (!key) return null;

  const memRecord = memoryFallback.get(key);
  if (isFreshRecord(memRecord)) {
    return memRecord.catalog;
  }

  const db = await openProvidersDb();
  if (!db) return null;

  return new Promise<ProviderCatalogData | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const record = req.result as CachedCatalogRecord | undefined;
        if (isFreshRecord(record)) {
          memoryFallback.set(key, record);
          resolve(record.catalog);
          return;
        }
        resolve(null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeCachedProviderCatalog(
  catalog: ProviderCatalogData
): Promise<void> {
  const key = String(catalog?.providerId || '').trim();
  if (!key) return;

  const record: CachedCatalogRecord = {
    providerId: key,
    cachedAt: Date.now(),
    catalog,
  };
  memoryFallback.set(key, record);

  const db = await openProvidersDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearCachedProviderCatalogs(): Promise<void> {
  memoryFallback.clear();

  const db = await openProvidersDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
