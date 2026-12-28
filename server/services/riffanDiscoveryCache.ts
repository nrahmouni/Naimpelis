import { redisGetJson, redisSetJson } from '../db/redisClient.ts';
import { LruTtlCache } from '../utils/lruCache.ts';

export const DISCOVERY_INTENT_TTL_MS = 24 * 60 * 60 * 1000;
export const DISCOVERY_RESULT_TTL_MS = 10 * 60 * 1000;

type CacheBackend = {
  getJson: <T>(key: string) => Promise<T | null>;
  setJson: (key: string, value: unknown, ttlSeconds: number) => Promise<boolean>;
};

const memory = new LruTtlCache<string, unknown>(400, DISCOVERY_RESULT_TTL_MS);

let backend: CacheBackend = {
  getJson: redisGetJson,
  setJson: redisSetJson,
};

let forceMemory = false;

export function setDiscoveryCacheBackendForTests(next: CacheBackend | null, memoryOnly = false): void {
  forceMemory = memoryOnly;
  backend = next ?? { getJson: redisGetJson, setJson: redisSetJson };
}

export function clearDiscoveryMemoryCache(): void {
  memory.clear();
}

export async function discoveryCacheGet<T>(key: string): Promise<T | null> {
  const local = memory.get(key) as T | undefined;
  if (local !== undefined) return local;
  if (forceMemory) return null;
  try {
    const remote = await backend.getJson<T>(key);
    if (remote != null) {
      memory.set(key, remote, DISCOVERY_RESULT_TTL_MS);
      return remote;
    }
  } catch {
    // Redis unavailable: keep serving from the in-memory LRU.
  }
  return (memory.get(key) as T | undefined) ?? null;
}

export async function discoveryCacheSet(key: string, value: unknown, ttlMs: number): Promise<void> {
  memory.set(key, value, ttlMs);
  if (forceMemory) return;
  try {
    await backend.setJson(key, value, Math.max(5, Math.round(ttlMs / 1000)));
  } catch {
    // Redis write failed; memory fallback already stored the value.
  }
}
