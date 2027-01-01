/**
 * DNS cache with happy-eyeballs support (improvement 12, wave 2).
 *
 * - TTL cache over `dns.promises.lookup` (family 0, all:true), configurable
 *   TTL (default 60s), single-flight per hostname so concurrent misses share
 *   one upstream lookup.
 * - stale-while-error: when a refresh fails but a (possibly expired) entry
 *   exists, the stale entry is returned and a background refresh is scheduled.
 * - LRU eviction with a capacity cap (default 500 hostnames).
 * - happy-eyeballs ordering helper + `buildPinnedLookup()` producing a
 *   `lookup` function compatible with `http.Agent` / undici dispatcher options.
 */

import dns from 'dns';
import type { LookupAddress } from 'dns';

export interface ResolveCachedOptions {
  /** Max hostnames kept in the LRU (default 500). */
  maxHosts?: number;
  /** Cache TTL in ms (default 60_000). */
  ttlMs?: number;
  /** happy-eyeballs ordering strategy (default 'ipv4-first'). */
  preference?: DnsAddressPreference;
}

export type DnsAddressPreference = 'ipv4-first' | 'ipv6-first' | 'interleave';

interface CacheEntry {
  addresses: LookupAddress[];
  /** Epoch ms when the entry was stored. */
  storedAt: number;
  /** TTL that was in effect when the entry was stored. */
  ttlMs: number;
}

const DEFAULT_TTL_MS = 60_000;
const DEFAULT_MAX_HOSTS = 500;

export class DnsTtlCache {
  private readonly entries = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<LookupAddress[]>>();
  private readonly maxHosts: number;
  private readonly defaultTtlMs: number;
  private readonly preference: DnsAddressPreference;
  private staleRefreshInflight = new Set<string>();

  constructor(options: ResolveCachedOptions = {}) {
    const maxHosts = Number(options.maxHosts);
    this.maxHosts = Number.isFinite(maxHosts) && maxHosts > 0 ? maxHosts : DEFAULT_MAX_HOSTS;
    const ttl = Number(options.ttlMs);
    this.defaultTtlMs = Number.isFinite(ttl) && ttl > 0 ? ttl : DEFAULT_TTL_MS;
    this.preference = options.preference || 'ipv4-first';
  }

  private isExpired(entry: CacheEntry, now: number): boolean {
    return now - entry.storedAt > entry.ttlMs;
  }

  private touchLru(key: string): void {
    // Re-insert to move to the "most recently used" end of the Map.
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    this.entries.set(key, entry);
  }

  private evictIfNeeded(): void {
    while (this.entries.size >= this.maxHosts) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.entries.delete(oldestKey);
    }
  }

  private scheduleBackgroundRefresh(hostname: string): void {
    if (this.staleRefreshInflight.has(hostname)) return;
    this.staleRefreshInflight.add(hostname);
    // Fire-and-forget: attach a terminal catch so the background refresh can
    // never surface as an unhandledRejection (a failed refresh simply keeps
    // serving the stale entry until the next resolveCached() call retries).
    void this.lookupFresh(hostname)
      .catch(() => {})
      .finally(() => {
        this.staleRefreshInflight.delete(hostname);
      });
  }

  /** Perform the actual dns lookup (single-flight guarded). */
  private async lookupFresh(hostname: string): Promise<LookupAddress[]> {
    const existing = this.inflight.get(hostname);
    if (existing) return existing;

    const promise = this.performLookup(hostname);
    this.inflight.set(hostname, promise);
    return promise;
  }

  private async performLookup(hostname: string): Promise<LookupAddress[]> {
    try {
      const addresses = await dns.promises.lookup(hostname, { all: true, verbatim: true });
      const list = Array.isArray(addresses) ? addresses : [];
      if (list.length > 0) {
        this.evictIfNeeded();
        this.entries.set(hostname, {
          addresses: list,
          storedAt: Date.now(),
          ttlMs: this.defaultTtlMs,
        });
        this.touchLru(hostname);
      }
      return list;
    } finally {
      this.inflight.delete(hostname);
    }
  }

  /**
   * Resolve a hostname through the cache.
   * - Fresh cache hit -> cached (happy-eyeballs ordered) addresses.
   * - Expired/missing -> re-resolve (deduplicated via single-flight).
   * - Resolve failure with a stale entry -> return stale + background refresh.
   */
  async resolveCached(hostname: string): Promise<LookupAddress[]> {
    const key = String(hostname || '').trim().toLowerCase();
    if (!key) throw new Error('dnsCache: hostname is required');

    const now = Date.now();
    const entry = this.entries.get(key);

    if (entry && !this.isExpired(entry, now)) {
      this.touchLru(key);
      return sortAddresses(entry.addresses, this.preference);
    }

    try {
      const fresh = await this.lookupFresh(key);
      return sortAddresses(fresh, this.preference);
    } catch (err) {
      if (entry && entry.addresses.length > 0) {
        // stale-while-error: hand back the stale answers, refresh in background.
        this.touchLru(key);
        this.scheduleBackgroundRefresh(key);
        return sortAddresses(entry.addresses, this.preference);
      }
      throw err;
    }
  }

  /** Peek the raw cached entry without triggering resolution (for tests). */
  peekCached(hostname: string): LookupAddress[] | null {
    const key = String(hostname || '').trim().toLowerCase();
    const entry = this.entries.get(key);
    if (!entry) return null;
    return entry.addresses.map((a) => ({ ...a }));
  }

  /** Cache size (hostnames held, including expired-but-stale ones). */
  get size(): number {
    return this.entries.size;
  }

  /** Drop a single hostname (or everything when omitted). */
  clear(hostname?: string): void {
    if (hostname) {
      this.entries.delete(String(hostname).trim().toLowerCase());
      return;
    }
    this.entries.clear();
    this.inflight.clear();
    this.staleRefreshInflight.clear();
  }
}

/**
 * happy-eyeballs ordering for a list of resolved addresses.
 * - 'ipv4-first': all IPv4 entries before IPv6 (stable within each group).
 * - 'ipv6-first': mirror of the above.
 * - 'interleave': alternate v4/v6 so the first connection attempt can pick
 *   either family (RFC 8305 style ordering).
 */
export function sortAddresses(
  addresses: LookupAddress[],
  preference: DnsAddressPreference = 'ipv4-first'
): LookupAddress[] {
  if (!Array.isArray(addresses) || addresses.length <= 1) return Array.isArray(addresses) ? [...addresses] : [];

  const isV4 = (addr: LookupAddress): boolean => addr.family === 4 || !String(addr.address).includes(':');
  const v4 = addresses.filter(isV4);
  const v6 = addresses.filter((a) => !isV4(a));

  if (preference === 'interleave') {
    const out: LookupAddress[] = [];
    const max = Math.max(v4.length, v6.length);
    for (let i = 0; i < max; i += 1) {
      if (i < v4.length) out.push(v4[i]);
      if (i < v6.length) out.push(v6[i]);
    }
    return out;
  }

  const primary = preference === 'ipv6-first' ? v6 : v4;
  const secondary = preference === 'ipv6-first' ? v4 : v6;
  return [...primary, ...secondary];
}

/** Shared default instance (500 hosts, 60s TTL, ipv4-first). */
export const sharedDnsCache = new DnsTtlCache();

/** Clear the shared DNS cache (mainly for tests). */
export function clearDnsCache(): void {
  sharedDnsCache.clear();
}

/**
 * Resolve through the shared cache with happy-eyeballs ordering.
 */
export function resolveCached(
  hostname: string,
  preference: DnsAddressPreference = 'ipv4-first'
): Promise<LookupAddress[]> {
  return sharedDnsCache.resolveCached(hostname).then((list) => sortAddresses(list, preference));
}

export type PinnedLookupCallback = (
  hostname: string,
  options: { all: true; verbatim?: boolean },
  callback: (err: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void
) => void;

/**
 * Build a `lookup` function backed by the shared DNS cache. The returned
 * function matches the signature accepted by `http.Agent({ lookup })` and
 * undici's `connect.lookup`, so sockets pin to cached (happy-eyeballs ordered)
 * addresses and skip per-connection DNS entirely on cache hits.
 *
 * On total resolution failure it delegates to the real dns.lookup so the
 * caller keeps standard error semantics.
 */
export function buildPinnedLookup(
  preference: DnsAddressPreference = 'ipv4-first'
): PinnedLookupCallback {
  return (hostname, _options, callback) => {
    try {
      void resolveCached(hostname, preference)
        .then((addresses) => {
          if (addresses.length === 0) {
            dns.lookup(String(hostname), { all: true } as never, callback as never);
            return;
          }
          callback(null, addresses);
        })
        .catch(() => {
          // Last resort: real lookup so errors surface with Node semantics.
          dns.lookup(String(hostname), { all: true } as never, callback as never);
        });
    } catch {
      dns.lookup(String(hostname), { all: true } as never, callback as never);
    }
  };
}