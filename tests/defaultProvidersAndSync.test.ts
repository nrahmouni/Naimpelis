// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as clientDefaultProviders from '../src/config/defaultProviders';
import { DEFAULT_PROVIDER_SUMMARIES } from '../src/config/defaultProviders';
import {
  buildXtreamPlayerApiUrl,
  DEFAULT_PROVIDERS,
} from '../server/config/defaultProviders';
import {
  clearCachedProviderCatalogs,
  isCachedProviderFresh,
  readCachedProviderCatalog,
  writeCachedProviderCatalog,
  XTREAM_CACHE_TTL_MS,
} from '../src/services/xtreamProvidersDb';
import { syncAllDefaultProvidersProgressively } from '../src/services/xtreamProvidersService';
import type { ProviderCatalogData } from '../src/types/providers';

const serverMocks = vi.hoisted(() => ({
  streamingFetch: vi.fn(),
  curlGetText: vi.fn(),
  assertSafeProxyUrl: vi.fn(async (raw: string) => new URL(raw)),
}));

vi.mock('../server/utils/tlsFetch.ts', () => ({
  streamingFetch: serverMocks.streamingFetch,
}));

vi.mock('../server/extractors/httpHelpers.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../server/extractors/httpHelpers.ts')>();
  return {
    ...actual,
    curlGetText: serverMocks.curlGetText,
  };
});

vi.mock('../server/utils/ssrfGuard.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../server/utils/ssrfGuard.ts')>();
  return {
    ...actual,
    assertSafeProxyUrl: serverMocks.assertSafeProxyUrl,
  };
});

import {
  clearProviderRuntimeStateForTest,
  decryptOpaqueArtworkToken,
  sanitizeProviderArtworkUrl,
  syncProviderCatalog,
} from '../server/services/providers/xtreamMultiProviderService.ts';

function makeJsonResponse(payload: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    url: '',
    headers: { get: () => 'application/json' },
    text: async () => JSON.stringify(payload),
    json: async () => payload,
    arrayBuffer: async () => new ArrayBuffer(0),
  };
}

describe('DEFAULT_PROVIDERS & Multi-Provider Xtream Sync', () => {
  const realFetch = globalThis.fetch;

  beforeEach(async () => {
    vi.clearAllMocks();
    clearProviderRuntimeStateForTest();
    await clearCachedProviderCatalogs();
  });

  afterEach(() => {
    window.fetch = realFetch;
    globalThis.fetch = realFetch;
  });

  it('exports all 7 active Xtream servers on server and 8 public summaries without exposing credentials to client', () => {
    expect((clientDefaultProviders as Record<string, unknown>).DEFAULT_PROVIDERS).toBeUndefined();
    expect(DEFAULT_PROVIDERS).toHaveLength(7);
    expect(DEFAULT_PROVIDER_SUMMARIES).toHaveLength(8);

    const names = DEFAULT_PROVIDERS.map((p) => p.name);
    expect(names).toEqual([
      'Shark Pro',
      'VOD 4K',
      '24TV',
      '2M2H',
      'Dana 4K Pro',
      'Active CDNS',
      'Octopus TV',
    ]);

    const shark = DEFAULT_PROVIDERS.find((p) => p.id === 'shark-pro')!;
    expect(shark.accounts.map((a) => a.username)).toEqual([
      '17518770',
      '2C6B3523',
      '8996754342',
      '7561512170',
    ]);

    const p2m2h = DEFAULT_PROVIDERS.find((p) => p.id === '2m2h')!;
    expect(p2m2h.accounts[0].username).toBe('rA591kp61 W');
    expect(p2m2h.accounts[0].password).toBe('R50oaYrEk C');

    const urlSpecial = buildXtreamPlayerApiUrl(
      shark.baseUrl,
      shark.accounts[0],
      'get_live_streams'
    );
    expect(urlSpecial).toContain('username=17518770');
    expect(urlSpecial).toContain('action=get_live_streams');
  });

  it('rotates automatically to fallback account when primary fails and hides all sensitive data', async () => {
    serverMocks.streamingFetch.mockImplementation(async (url: string) => {
      if (url.includes('username=17518770')) {
        return makeJsonResponse({ user_info: { auth: 0, status: 'Expired' } }, 200);
      }
      if (url.includes('action=get_live_categories')) {
        return makeJsonResponse([{ category_id: '10', category_name: 'España HD' }]);
      }
      if (url.includes('action=get_live_streams')) {
        return makeJsonResponse([
          {
            stream_id: 901,
            name: 'La 1 HD',
            category_id: '10',
            stream_icon: 'http://1.sharkpro.ink:80/logos/la1.png',
          },
        ]);
      }
      if (url.includes('action=get_vod_categories')) {
        return makeJsonResponse([{ category_id: '20', category_name: 'Estrenos' }]);
      }
      if (url.includes('action=get_vod_streams')) {
        return makeJsonResponse([
          {
            stream_id: 505,
            name: 'Película Demo',
            category_id: '20',
            stream_icon: 'https://image.tmdb.org/t/p/w500/demo.jpg',
            container_extension: 'mp4',
            releasedate: '2025-02-01',
          },
        ]);
      }
      if (url.includes('action=get_series_categories')) {
        return makeJsonResponse([{ category_id: '30', category_name: 'Drama' }]);
      }
      if (url.includes('action=get_series')) {
        return makeJsonResponse([
          {
            series_id: 77,
            name: 'Serie Demo',
            category_id: '30',
            cover: 'http://1.sharkpro.ink:80/series/77.jpg',
          },
        ]);
      }
      return makeJsonResponse([], 200);
    });
    serverMocks.curlGetText.mockResolvedValue({ text: '', effectiveUrl: '' });

    const catalog = await syncProviderCatalog('shark-pro', true);
    expect(catalog).not.toBeNull();
    expect(catalog!.status).toBe('ready');
    expect(catalog!.counts).toEqual({ live: 1, movies: 1, series: 1 });
    expect(catalog!.liveStreams[0].playbackUrl).toBe('/api/providers/live/shark-pro/901.m3u8');
    expect(catalog!.vodStreams[0].playbackUrl).toBe('/api/providers/vod/shark-pro/505.mp4');

    // HTTP artwork must be sealed via opaque proxy token; HTTPS TMDB URL stays clean
    expect(catalog!.liveStreams[0].logo.startsWith('/api/providers/artwork?k=')).toBe(true);
    expect(catalog!.vodStreams[0].poster).toBe('https://image.tmdb.org/t/p/w500/demo.jpg');

    const serialized = JSON.stringify(catalog);
    for (const p of DEFAULT_PROVIDERS) {
      expect(serialized).not.toContain(p.baseUrl);
      for (const acc of p.accounts) {
        expect(serialized).not.toContain(acc.username);
        expect(serialized).not.toContain(acc.password);
      }
    }
  });

  it('seals and decrypts http artwork URLs cleanly without leaking upstream hostnames', () => {
    const sealed = sanitizeProviderArtworkUrl('http://vod4k.cc:80/images/cover.jpg');
    expect(sealed.startsWith('/api/providers/artwork?k=')).toBe(true);
    expect(sealed).not.toContain('vod4k');
    const token = new URL(sealed, 'https://localhost').searchParams.get('k') || '';
    expect(decryptOpaqueArtworkToken(token)).toBe('http://vod4k.cc/images/cover.jpg');

    const sealedPort = sanitizeProviderArtworkUrl('http://dana4kpro.com:8080/images/cover.jpg');
    const tokenPort = new URL(sealedPort, 'https://localhost').searchParams.get('k') || '';
    expect(decryptOpaqueArtworkToken(tokenPort)).toBe('http://dana4kpro.com:8080/images/cover.jpg');
  });

  it('respects 6-hour cache TTL and resolves all 6 active providers progressively with Promise.allSettled', async () => {
    const now = Date.now();
    expect(isCachedProviderFresh(now - 60_000, now)).toBe(true);
    expect(isCachedProviderFresh(now - XTREAM_CACHE_TTL_MS - 1000, now)).toBe(false);

    const cachedSample: ProviderCatalogData = {
      providerId: 'shark-pro',
      providerName: 'Shark Pro',
      syncedAt: now,
      status: 'ready',
      counts: { live: 2, movies: 0, series: 0 },
      liveCategories: [{ id: '1', name: 'General' }],
      vodCategories: [],
      seriesCategories: [],
      liveStreams: [
        {
          id: 'shark-pro-live-1',
          streamId: '1',
          providerId: 'shark-pro',
          providerName: 'Shark Pro',
          name: 'Canal Cacheado',
          categoryId: '1',
          categoryName: 'General',
          logo: '',
          playbackUrl: '/api/providers/live/shark-pro/1.m3u8',
        },
      ],
      vodStreams: [],
      seriesList: [],
    };
    await writeCachedProviderCatalog(cachedSample);
    const readBack = await readCachedProviderCatalog('shark-pro', now);
    expect(readBack?.liveStreams[0].name).toBe('Canal Cacheado');

    const syncIds: string[] = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = String(input);
      if (urlStr.includes('/api/catalog/providers-summary')) {
        return new Response(
          JSON.stringify({
            success: true,
            providers: DEFAULT_PROVIDER_SUMMARIES.map((s) => ({
              id: s.id,
              kind: s.kind || 'xtream',
              name: s.name,
              accentColor: s.accentColor,
              enabled: true,
              status: 'syncing',
              syncedAt: null,
              counts: { live: 0, movies: 0, series: 0, total: 0 },
            })),
            totals: {
              live: 0,
              movies: 0,
              series: 0,
              total: 0,
              readyCount: 0,
              totalProviders: DEFAULT_PROVIDER_SUMMARIES.length,
            },
            updatedAt: now,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.includes('/api/providers/warm-summary')) {
        return new Response(JSON.stringify({ success: true, servers: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const pid = String(body.providerId || 'unknown');
      syncIds.push(pid);
      const summary = DEFAULT_PROVIDER_SUMMARIES.find((s) => s.id === pid)!;
      return new Response(
        JSON.stringify({
          success: true,
          catalog: {
            providerId: pid,
            providerName: summary.name,
            syncedAt: now,
            status: 'ready',
            counts: { live: 1, movies: 1, series: 0 },
            liveCategories: [],
            vodCategories: [],
            seriesCategories: [],
            liveStreams: [],
            vodStreams: [],
            seriesList: [],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    window.fetch = mockFetch as unknown as typeof fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const resolvedIds: string[] = [];
    const results = await syncAllDefaultProvidersProgressively({
      onProviderResolved: (cat) => resolvedIds.push(cat.providerId),
    });

    expect(results).toHaveLength(8);
    expect(resolvedIds).toHaveLength(8);
    // shark-pro came from 6h cache, so only 7 network sync calls (+ summary + warm-summary calls) were needed
    expect(syncIds).toHaveLength(7);
    expect(syncIds).not.toContain('shark-pro');
    expect(mockFetch).toHaveBeenCalledTimes(9);
  });
});
