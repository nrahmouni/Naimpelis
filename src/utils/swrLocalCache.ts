/**
 * @module swrLocalCache
 * @description Ultra-lightweight Stale-While-Revalidate cache (RAM L1 + localStorage L2)
 * so Home and Cine views paint in 0 ms on boot/return visits and refresh silently in background.
 */

interface CacheEnvelope<T> {
  v: 1;
  ts: number;
  data: T;
}

const PREFIX = 'rtv:swr:';
const memoryCache = new Map<string, CacheEnvelope<unknown>>();

export function readSwrCache<T>(key: string, maxAgeMs: number): T | null {
  const now = Date.now();
  const mem = memoryCache.get(key) as CacheEnvelope<T> | undefined;
  if (mem && now - mem.ts <= maxAgeMs) {
    return mem.data;
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || parsed.v !== 1 || typeof parsed.ts !== 'number') return null;
    if (now - parsed.ts > maxAgeMs) return null;
    memoryCache.set(key, parsed as CacheEnvelope<unknown>);
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeSwrCache<T>(key: string, data: T): void {
  const env: CacheEnvelope<T> = { v: 1, ts: Date.now(), data };
  memoryCache.set(key, env as CacheEnvelope<unknown>);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${PREFIX}${key}`, JSON.stringify(env));
  } catch {
    // Ignore private mode / quota limits gracefully
  }
}
