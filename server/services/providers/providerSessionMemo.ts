import { LruTtlCache } from '../../utils/lruCache.ts';

export function createProviderSingleFlight<T>() {
  const flights = new Map<string, Promise<T>>();
  return {
    run(key: string, load: () => Promise<T>): Promise<T> {
      const existing = flights.get(key);
      if (existing) return existing;
      const flight = Promise.resolve().then(load).finally(() => {
        if (flights.get(key) === flight) flights.delete(key);
      });
      flights.set(key, flight);
      return flight;
    },
    clear() { flights.clear(); },
  };
}

/** Bounded, process-local account metadata. Invalidation prevents stale
 * in-flight responses from repopulating a rejected account. */
export function createProviderSessionMemo<T>(capacity: number, ttlMs: number) {
  const cache = new LruTtlCache<string, T>(capacity, ttlMs);
  const flights = new Map<string, Promise<T>>();
  return {
    get(key: string, load: () => Promise<T>, cacheable: (value: T) => boolean): Promise<T> {
      const hit = cache.get(key);
      if (hit !== undefined) return Promise.resolve(hit);
      const existing = flights.get(key);
      if (existing) return existing;
      const flight = Promise.resolve().then(load).then(value => {
        if (flights.get(key) === flight && cacheable(value)) cache.set(key, value);
        return value;
      }).finally(() => {
        if (flights.get(key) === flight) flights.delete(key);
      });
      flights.set(key, flight);
      return flight;
    },
    invalidate(key: string) { cache.delete(key); flights.delete(key); },
    clear() { cache.clear(); flights.clear(); },
  };
}
