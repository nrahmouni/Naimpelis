import { describe, expect, it, vi, afterEach } from 'vitest';
import dns from 'dns';
import type { LookupAddress } from 'dns';
import {
  DnsTtlCache,
  buildPinnedLookup,
  clearDnsCache,
  resolveCached,
  sortAddresses,
} from './dnsCache.ts';

const FOUR: LookupAddress[] = [
  { address: '93.184.216.34', family: 4 },
  { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 },
];

afterEach(() => {
  vi.restoreAllMocks();
  clearDnsCache();
});

describe('sortAddresses (happy eyeballs)', () => {
  it('puts IPv4 first by default and is stable within families', () => {
    const sorted = sortAddresses(
      [
        { address: '2606:2800::1', family: 6 },
        { address: '1.2.3.4', family: 4 },
        { address: '2001:4860::1', family: 6 },
        { address: '5.6.7.8', family: 4 },
      ],
      'ipv4-first'
    );
    expect(sorted.map((a) => a.address)).toEqual(['1.2.3.4', '5.6.7.8', '2606:2800::1', '2001:4860::1']);
  });

  it('supports ipv6-first', () => {
    const sorted = sortAddresses([...FOUR], 'ipv6-first');
    expect(sorted[0].family).toBe(6);
    expect(sorted[1].family).toBe(4);
  });

  it('interleaves families for interleave mode', () => {
    const sorted = sortAddresses(
      [
        { address: '2606:2800::1', family: 6 },
        { address: '1.2.3.4', family: 4 },
        { address: '2001:4860::1', family: 6 },
        { address: '5.6.7.8', family: 4 },
      ],
      'interleave'
    );
    expect(sorted.map((a) => a.address)).toEqual(['1.2.3.4', '2606:2800::1', '5.6.7.8', '2001:4860::1']);
  });

  it('handles empty and single-element lists without throwing', () => {
    expect(sortAddresses([])).toEqual([]);
    expect(sortAddresses([{ address: '1.2.3.4', family: 4 }])).toEqual([
      { address: '1.2.3.4', family: 4 },
    ]);
  });
});

describe('DnsTtlCache', () => {
  it('caches lookups and deduplicates concurrent misses (single flight)', async () => {
    const lookupSpy = vi
      .spyOn(dns.promises, 'lookup')
      .mockResolvedValue([...FOUR] as never);
    const cache = new DnsTtlCache({ ttlMs: 60_000, maxHosts: 10 });

    const [a, b] = await Promise.all([
      cache.resolveCached('example.com'),
      cache.resolveCached('example.com'),
    ]);

    expect(lookupSpy).toHaveBeenCalledTimes(1);
    expect(a[0].family).toBe(4); // ipv4-first ordering
    expect(b[0].family).toBe(4);
    expect(cache.size).toBe(1);
  });

  it('serves fresh hits without re-resolving and expires after TTL', async () => {
    const lookupSpy = vi
      .spyOn(dns.promises, 'lookup')
      .mockResolvedValue([...FOUR] as never);
    const cache = new DnsTtlCache({ ttlMs: 20 });

    await cache.resolveCached('ttl.example');
    await cache.resolveCached('ttl.example');
    expect(lookupSpy).toHaveBeenCalledTimes(1);

    await new Promise((r) => setTimeout(r, 40));
    await cache.resolveCached('ttl.example');
    expect(lookupSpy).toHaveBeenCalledTimes(2);
  });

  it('returns stale entries on resolve failure and refreshes in background', async () => {
    const lookupSpy = vi
      .spyOn(dns.promises, 'lookup')
      .mockResolvedValue([...FOUR] as never);
    const cache = new DnsTtlCache({ ttlMs: 20 });

    await cache.resolveCached('stale.example');
    expect(lookupSpy).toHaveBeenCalledTimes(1);

    await new Promise((r) => setTimeout(r, 40)); // entry now expired
    // Fail with a synchronous throw (mirrors dns.promises.lookup behavior on
    // ENOTFOUND) so every consuming chain observes the rejection deterministically.
    lookupSpy.mockImplementation(() => {
      throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' });
    });

    const stale = await cache.resolveCached('stale.example');
    expect(stale.length).toBeGreaterThan(0); // stale-while-error: no throw
    expect(stale[0].family).toBe(4);

    // Background refresh was scheduled and also failed (still no throw).
    await new Promise((r) => setTimeout(r, 20));
    // 1 initial resolve + at least 1 background refresh (may re-check once).
    expect(lookupSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('throws when there is neither a fresh nor a stale entry', async () => {
    vi.spyOn(dns.promises, 'lookup').mockImplementation(() =>
      Promise.reject(Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }))
    );
    const cache = new DnsTtlCache();
    await expect(cache.resolveCached('doomed.example')).rejects.toThrow('ENOTFOUND');
  });

  it('evicts LRU entries beyond the capacity cap', async () => {
    const lookupSpy = vi
      .spyOn(dns.promises, 'lookup')
      .mockResolvedValue([...FOUR] as never);
    const cache = new DnsTtlCache({ maxHosts: 2, ttlMs: 60_000 });

    await cache.resolveCached('a.example');
    await cache.resolveCached('b.example');
    await cache.resolveCached('a.example'); // touch a -> b is LRU
    await cache.resolveCached('c.example'); // evicts b

    expect(cache.size).toBe(2);
    expect(cache.peekCached('b.example')).toBeNull();
    expect(cache.peekCached('a.example')).not.toBeNull();
    expect(cache.peekCached('c.example')).not.toBeNull();
    expect(lookupSpy).toHaveBeenCalledTimes(3);
  });

  it('normalizes hostnames case-insensitively and rejects empty ones', async () => {
    const lookupSpy = vi
      .spyOn(dns.promises, 'lookup')
      .mockResolvedValue([...FOUR] as never);
    const cache = new DnsTtlCache();
    await cache.resolveCached('MiXeD.Example.COM');
    await cache.resolveCached('mixed.example.com');
    expect(lookupSpy).toHaveBeenCalledTimes(1);
    await expect(cache.resolveCached('   ')).rejects.toThrow();
  });
});

describe('shared cache helpers', () => {
  it('resolveCached + clearDnsCache work against the shared instance', async () => {
    const lookupSpy = vi
      .spyOn(dns.promises, 'lookup')
      .mockResolvedValue([...FOUR] as never);
    await resolveCached('shared.example');
    await resolveCached('shared.example');
    expect(lookupSpy).toHaveBeenCalledTimes(1);
    clearDnsCache();
    await resolveCached('shared.example');
    expect(lookupSpy).toHaveBeenCalledTimes(2);
  });

  it('buildPinnedLookup returns cached happy-eyeballs ordered addresses', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([...FOUR] as never);
    await resolveCached('pinned.example');
    const pinned = buildPinnedLookup('ipv4-first');

    const addresses = await new Promise<LookupAddress[]>((resolve, reject) => {
      pinned('pinned.example', { all: true }, (err, addrs) => {
        if (err) reject(err);
        else resolve(addrs);
      });
    });

    expect(addresses[0].family).toBe(4);
    expect(addresses.length).toBe(2);
  });
});