// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALL_SEED_PROVIDERS,
  BELIX_SEED_PROVIDER,
  XTREAM_SEED_PROVIDERS,
  buildXtreamPlayerApiUrl,
  getActiveProviderAccounts,
  getAllActiveProviders,
  getAllProviders,
  getBelixProviderConfig,
  maskProviderUsername,
  setProvidersRegistry,
} from '../server/config/defaultProviders.ts';
import { DEFAULT_PROVIDER_SUMMARIES } from '../src/config/publicProviderSummaries.ts';
import {
  listProvidersForAdmin,
  upsertProviderFromAdmin,
} from '../server/services/providers/xtreamProvidersRepository.ts';
import {
  rankProviderAccounts,
  type AccountRuntimeMeta,
} from '../server/services/providers/xtreamSignalSelector.ts';

const providerTestMocks = vi.hoisted(() => ({
  streamingFetch: vi.fn(),
  curlGetText: vi.fn(),
  assertSafeProxyUrl: vi.fn(async (raw: string) => new URL(raw)),
}));

vi.mock('../server/utils/tlsFetch.ts', () => ({
  streamingFetch: providerTestMocks.streamingFetch,
}));

vi.mock('../server/extractors/httpHelpers.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../server/extractors/httpHelpers.ts')>();
  return {
    ...actual,
    curlGetText: providerTestMocks.curlGetText,
  };
});

vi.mock('../server/utils/ssrfGuard.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../server/utils/ssrfGuard.ts')>();
  return {
    ...actual,
    assertSafeProxyUrl: providerTestMocks.assertSafeProxyUrl,
  };
});

import {
  clearProviderRuntimeStateForTest,
  getProvidersCatalogSummary,
  purgeProviderFromCache,
  resolveProviderLiveManifest,
  syncProviderCatalog,
} from '../server/services/providers/xtreamMultiProviderService.ts';
import { parseExtendedM3uPlaylist } from '../server/services/iptvSourceDiscoveryService.ts';
import { injectHlsStartDirective } from '../server/routes/proxies/domainHeaderProfiles.ts';

function makeResponse(body: string, status = 200, contentType = 'application/json') {
  return {
    ok: status >= 200 && status < 300,
    status,
    url: '',
    headers: { get: () => contentType },
    text: async () => body,
    json: async () => JSON.parse(body),
    arrayBuffer: async () => Buffer.from(body, 'utf8').buffer,
  };
}

describe('PG Persistence, Belix + 7 Xtream Auto-Seed, Rotation, 404 Re-resolution & Security', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setProvidersRegistry(ALL_SEED_PROVIDERS);
    clearProviderRuntimeStateForTest();
  });

  it('auto-seeds Belix + 7 Xtream providers and preserves literal spaces via encodeURIComponent', () => {
    expect(BELIX_SEED_PROVIDER.id).toBe('belix');
    expect(BELIX_SEED_PROVIDER.kind).toBe('belix');
    expect(XTREAM_SEED_PROVIDERS).toHaveLength(7);
    expect(ALL_SEED_PROVIDERS).toHaveLength(8);
    expect(DEFAULT_PROVIDER_SUMMARIES).toHaveLength(8);

    // `active-cdns` está disabled en el seed actual: solo 7 activos + Belix.
    const activeAll = getAllActiveProviders({ includeBelix: true });
    expect(activeAll.map((p) => p.id)).toEqual([
      'belix',
      'shark-pro',
      'vod-4k',
      '24tv',
      '2m2h',
      'dana-4k-pro',
      'octopus-tv',
    ]);

    const p2m2h = ALL_SEED_PROVIDERS.find((p) => p.id === '2m2h')!;
    expect(p2m2h.accounts[0].username).toBe('rA591kp61 W');
    expect(p2m2h.accounts[0].password).toBe('R50oaYrEk C');
    const apiUrl = buildXtreamPlayerApiUrl(p2m2h.baseUrl, p2m2h.accounts[0], 'get_live_streams');
    expect(apiUrl).toContain('username=rA591kp61%20W');
    expect(apiUrl).toContain('password=R50oaYrEk%20C');

    const dana = ALL_SEED_PROVIDERS.find((p) => p.id === 'dana-4k-pro')!;
    expect(dana.accounts[0].username).toBe('heshamxyo ussefx1');
    const danaUrl = buildXtreamPlayerApiUrl(dana.baseUrl, dana.accounts[0], 'get_live_categories');
    expect(danaUrl).toContain('username=heshamxyo%20ussefx1');

    // Client public summaries contain zero URLs or passwords
    const clientSummaryJson = JSON.stringify(DEFAULT_PROVIDER_SUMMARIES);
    for (const srv of ALL_SEED_PROVIDERS) {
      expect(clientSummaryJson).not.toContain(srv.baseUrl);
      for (const acc of srv.accounts) {
        expect(clientSummaryJson).not.toContain(acc.username);
        expect(clientSummaryJson).not.toContain(acc.password);
      }
    }
  });

  it('skips inactive accounts, prioritizes free slots over saturated 1-slot accounts, and masks admin views', async () => {
    const provider = getAllProviders({ includeDisabled: true }).find((p) => p.id === 'shark-pro')!;
    const mutatedAccounts = provider.accounts.map((acc, idx) => ({
      ...acc,
      active: idx !== 0, // disable first account
    }));
    setProvidersRegistry(
      ALL_SEED_PROVIDERS.map((p) => (p.id === 'shark-pro' ? { ...p, accounts: mutatedAccounts } : p))
    );

    const activeAccounts = getActiveProviderAccounts(
      getAllProviders({ includeDisabled: true }).find((p) => p.id === 'shark-pro')!
    );
    // El seed actual de shark-pro tiene 4 cuentas; al desactivar la primera quedan 3.
    expect(activeAccounts).toHaveLength(3);
    expect(activeAccounts.some((a) => a.username === '8996754342')).toBe(false);

    const now = Date.now();
    const meta = new Map<string, AccountRuntimeMeta>([
      ['shark-pro:2C6B3523', { activeCons: 1, maxConnections: 1 }],
      ['shark-pro:8996754342', { activeCons: 0, maxConnections: 2, lastSuccessAt: now - 1000 }],
    ]);
    const ranked = rankProviderAccounts('shark-pro', mutatedAccounts, meta, 0, now);
    expect(ranked.some((r) => r.account.username === '8996754342')).toBe(false);
    expect(ranked[0].account.username).toBe('7561512170');

    // Admin list & public catalog summary never leak plaintext credentials or raw baseUrl
    const adminList = await listProvidersForAdmin();
    const sharkAdmin = adminList.find((p) => p.id === 'shark-pro')!;
    expect(sharkAdmin.hasBaseUrl).toBe(true);
    expect(sharkAdmin.activeAccountCount).toBe(3);
    expect(maskProviderUsername('rA591kp61 W')).toBe('rA*** W');

    const adminSerialized = JSON.stringify(adminList);
    const catalogSummary = JSON.stringify(getProvidersCatalogSummary());
    for (const srv of ALL_SEED_PROVIDERS) {
      expect(adminSerialized).not.toContain(srv.baseUrl);
      expect(catalogSummary).not.toContain(srv.baseUrl);
      for (const acc of srv.accounts) {
        expect(adminSerialized).not.toContain(acc.password);
        expect(catalogSummary).not.toContain(acc.username);
        expect(catalogSummary).not.toContain(acc.password);
      }
    }
  });

  it('allows admin upsert with manualOverride and cache purge on disable', async () => {
    const updated = await upsertProviderFromAdmin({
      id: 'vod-4k',
      enabled: false,
    });
    expect(updated.enabled).toBe(false);
    expect(updated.manualOverride).toBe(true);
    purgeProviderFromCache('vod-4k');
    const summary = getProvidersCatalogSummary();
    expect(summary.providers.some((p) => p.id === 'vod-4k')).toBe(false);
    expect(getBelixProviderConfig()?.id).toBe('belix');
  });

  it('rotates on 401/503 during sync and recovers 404 live stream via stream_id re-resolution', async () => {
    let liveListFetchCount = 0;
    providerTestMocks.curlGetText.mockResolvedValue({ text: '', effectiveUrl: '' });
    providerTestMocks.streamingFetch.mockImplementation(async (url: string) => {
      // Simulate first account on dana-4k-pro failing auth (401)
      if (url.includes('heshamxyo%20ussefx1') && url.includes('player_api.php')) {
        return makeResponse(JSON.stringify({ user_info: { auth: 0, status: 'Expired' } }), 401);
      }
      if (url.includes('action=get_live_categories')) {
        return makeResponse(JSON.stringify([{ category_id: '1', category_name: 'España' }]), 200);
      }
      if (url.includes('action=get_live_streams')) {
        liveListFetchCount += 1;
        const nextStreamId = liveListFetchCount === 1 ? 111222 : 999888;
        return makeResponse(
          JSON.stringify([
            {
              stream_id: nextStreamId,
              name: 'ES| ANTENA 3 FHD',
              category_id: '1',
              stream_icon: '',
            },
          ]),
          200
        );
      }
      if (
        url.includes('action=get_vod_categories') ||
        url.includes('action=get_vod_streams') ||
        url.includes('action=get_series_categories') ||
        url.includes('action=get_series')
      ) {
        return makeResponse('[]', 200);
      }
      if (url.includes('player_api.php') && !url.includes('action=')) {
        return makeResponse(
          JSON.stringify({
            user_info: { auth: 1, status: 'Active', max_connections: '2', active_cons: '0' },
          }),
          200
        );
      }
      // Old stream ID 111222 returns HTTP 404, re-resolved ID 999888 returns valid HLS playlist
      if (url.includes('/live/') && url.includes('/111222.m3u8')) {
        return makeResponse('Not Found', 404, 'text/plain');
      }
      if (url.includes('/live/') && url.includes('/999888.m3u8')) {
        return makeResponse(
          '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\nseg0.ts\n',
          200,
          'application/vnd.apple.mpegurl'
        );
      }
      return makeResponse('', 404, 'text/plain');
    });

    const catalog = await syncProviderCatalog('dana-4k-pro', true);
    expect(catalog).not.toBeNull();
    expect(catalog!.status).toBe('ready');
    expect(catalog!.liveStreams).toHaveLength(1);
    expect(catalog!.liveStreams[0].streamId).toBe('111222');

    const manifest = await resolveProviderLiveManifest('dana-4k-pro', '111222', '', {
      allowDvbTranscode: false,
      maxBudgetMs: 6_000,
    });
    expect(liveListFetchCount).toBeGreaterThanOrEqual(2);
    expect(manifest).toContain('#EXTM3U');
    expect(catalog!.liveStreams[0].streamId).toBe('999888');
  });

  it('parses extended M3U playlists and injects #EXT-X-START for smooth HLS startup', () => {
    const m3u = [
      '#EXTM3U',
      '#EXTINF:-1 tvg-id="Antena3.es" group-title="TDT España",Antena 3 HD',
      'https://cdn.example.com/antena3/index.m3u8',
    ].join('\n');
    const parsed = parseExtendedM3uPlaylist(m3u, 'es');
    expect(parsed).toHaveLength(1);
    expect(parsed[0].name).toBe('Antena 3 HD');

    const hls = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-TARGETDURATION:4',
      '#EXTINF:4.0,',
      'seg1.ts',
      '#EXTINF:4.0,',
      'seg2.ts',
      '#EXTINF:4.0,',
      'seg3.ts',
    ].join('\n');
    const withStart = injectHlsStartDirective(hls, -12);
    expect(withStart).toContain('#EXT-X-START:TIME-OFFSET=-12');
  });
});
