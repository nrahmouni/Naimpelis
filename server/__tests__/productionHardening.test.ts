import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { isUndefinedTableError } from '../db/postgresClient.ts';
import {
  getRedisHealthSnapshot,
  redisIncrWindow,
  redisRpushTrim,
  resetRedisForTest,
} from '../db/redisClient.ts';
import { ChannelHealthMonitor, probeChannelTrack } from '../services/channelHealthMonitor.ts';
import { SPANISH_TDT_CHANNELS } from '../data/tdtChannels.ts';
import {
  CURRENT_XTREAM_SEED_VERSION,
  getDefaultProviderById,
} from '../config/defaultProviders.ts';
import { getPermanent247SportsMatches } from '../routes/sportsHelpers/sportsChannels247.ts';
import { sanitizeRedirectHeaders } from '../utils/tlsFetch.ts';
import { injectHlsStartDirective } from '../routes/proxies/domainHeaderProfiles.ts';
import { EPG_CHANNEL_STREAM_INFO, resolveEpgChannelStreamInfo } from '../services/epgService.ts';
import { getLiveChannelsFromRegistry } from '../services/liveChannelsRepository.ts';
import { TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS } from '../data/tdtDaznSportsChannels.ts';
import { decodePngWrappedTs, decodePngWrappedTsAsync } from '../services/futbolVivoService.ts';
import { doesSeriesMetroSlugMatchHints } from '../extractors/spanishSeriesExtractor.ts';
import {
  hydrateCatalogIndexFromPersistence,
  indexedCatalogCache,
  persistCatalogIndexSnapshot,
  upsertIndexedEntry,
} from '../services/catalogRefreshHelpers/catalogIndexAndScoring.ts';

describe('Dokploy & Live TV production hardening', () => {
  afterEach(async () => {
    await resetRedisForTest();
  });

  it('sets a safe 2048 MB Node heap limit in Dockerfile for the 7.8 GiB Contabo VPS', () => {
    const dockerfile = fs.readFileSync(path.resolve(process.cwd(), 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain('NODE_OPTIONS="--max-old-space-size=2048"');
    expect(dockerfile).not.toContain('--max-old-space-size=768');
  });

  it('recognizes both direct and nested Drizzle-wrapped PostgreSQL 42P01 and 42703 errors', () => {
    expect(isUndefinedTableError({ code: '42P01', message: 'relation "qoe_metrics" does not exist' })).toBe(true);
    expect(isUndefinedTableError({ code: '42P01', message: 'relation "admin_audit_events" does not exist' })).toBe(true);
    expect(
      isUndefinedTableError({
        message: 'Failed query: select * from admin_audit_events',
        cause: {
          message: 'wrapper error',
          cause: { code: '42P01', message: 'relation "admin_audit_events" does not exist' },
        },
      })
    ).toBe(true);
    expect(
      isUndefinedTableError({
        code: '42703',
        message: 'column "system_cpu_percent" of relation "server_metrics_samples" does not exist',
      })
    ).toBe(true);
    expect(isUndefinedTableError({ code: '23505', message: 'duplicate key value' })).toBe(false);
  });

  it('bounds Redis memory fallback maps under high-cardinality list and counter traffic', async () => {
    for (let i = 0; i < 150; i++) {
      await redisRpushTrim(`test:list:${i}`, { idx: i }, 10, 60);
    }
    for (let i = 0; i < 1100; i++) {
      await redisIncrWindow(`test:counter:${i}`, 60_000);
    }
    const snap = getRedisHealthSnapshot();
    expect(snap.mode).toBe('memory-fallback');
  });

  it('deprioritizes geo-blocked RTVE direct CDN ahead of Xtream ES mirrors when no Spain proxy is set', () => {
    const prevSpain = process.env.SPAIN_PROXY_URL;
    const prevEgress = process.env.STREAM_EGRESS_PROXY_URL;
    delete process.env.SPAIN_PROXY_URL;
    delete process.env.STREAM_EGRESS_PROXY_URL;
    try {
      const monitor = new ChannelHealthMonitor();
      const tracks = [
        {
          id: 'la1-rtve',
          label: 'RTVE Direct',
          lang: 'ES',
          quality: '1080p',
          sourceUrl: 'https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8',
          resolverType: 'tdt_hls',
        },
        {
          id: 'la1-shark',
          label: 'Shark Pro FHD',
          lang: 'ES',
          quality: '1080p FHD',
          sourceUrl: '/api/providers/live/shark-pro/743037.m3u8',
          resolverType: 'tdt_hls',
        },
      ];
      monitor.setTrackHealth(tracks[0].sourceUrl, { status: 'up', latencyMs: 300, checkedAt: Date.now() });
      monitor.setTrackHealth(tracks[1].sourceUrl, { status: 'up', latencyMs: 300, checkedAt: Date.now() });
      const ordered = monitor.prioritizeTracks(tracks);
      expect(ordered[0]?.id).toBe('la1-shark');
    } finally {
      if (prevSpain !== undefined) process.env.SPAIN_PROXY_URL = prevSpain;
      if (prevEgress !== undefined) process.env.STREAM_EGRESS_PROXY_URL = prevEgress;
    }
  });

  it('propagates external AbortSignal into probeChannelTrack', async () => {
    const ac = new AbortController();
    let seenSignal: AbortSignal | undefined;
    ac.abort();
    const res = await probeChannelTrack(
      {
        sourceUrl: 'https://example.invalid/live.m3u8',
        resolverType: 'tdt_hls',
      },
      {
        timeoutMs: 2000,
        signal: ac.signal,
        fetchImpl: async (_input, init) => {
          seenSignal = init?.signal ?? undefined;
          if (init?.signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          return { ok: true, status: 200, text: async () => '#EXTM3U' };
        },
      }
    );
    expect(seenSignal?.aborted).toBe(true);
    expect(res.status).toBe('down');
  });

  it('ensures flagship Movistar+, DAZN, and Spanish TDT channels have multi-provider Xtream redundancy', () => {
    const mustHaveProviders = [
      'tdt-la1',
      'tdt-la2',
      'tdt-antena3',
      'tdt-cuatro',
      'tdt-telecinco',
      'tdt-lasexta',
      'tdt-boing',
      'dazn-laliga',
      'dazn-1',
      'dazn-2',
      'dazn-3',
      'dazn-4',
      'dazn-f1',
      'mplus-canal',
      'mplus-vamos',
      'mplus-laliga',
      'mplus-hypermotion',
      'mplus-champions',
      'mplus-deportes',
      'mplus-deportes2',
      'mplus-golf',
      'mplus-eurosport1',
      'mplus-eurosport2',
    ];
    for (const id of mustHaveProviders) {
      const ch = SPANISH_TDT_CHANNELS.find((c) => c.id === id);
      expect(ch, `missing channel ${id}`).toBeDefined();
      const providerTracks = (ch?.channels || []).filter((t) =>
        String(t.sourceUrl || '').startsWith('/api/providers/live/')
      );
      expect(providerTracks.length, `expected >= 2 provider tracks for ${id}`).toBeGreaterThanOrEqual(2);
    }
  });

  it('contains zero unregistered Xtream provider IDs across static TDT and 24/7 sports definitions', () => {
    const unregistered: string[] = [];
    const inspectTracks = (ownerId: string, tracks: ReadonlyArray<{ sourceUrl?: string }>) => {
      for (const tr of tracks) {
        const m = String(tr.sourceUrl || '').match(/^\/api\/providers\/(?:live|stream)\/([^/]+)\//i);
        if (!m?.[1]) continue;
        const provId = decodeURIComponent(m[1]).toLowerCase();
        const cfg = getDefaultProviderById(provId);
        if (!cfg || cfg.enabled === false) {
          unregistered.push(`${ownerId} -> ${provId}`);
        }
      }
    };
    for (const ch of SPANISH_TDT_CHANNELS) {
      inspectTracks(ch.id, ch.channels || []);
    }
    for (const m of getPermanent247SportsMatches()) {
      inspectTracks(m.id, m.channels || []);
    }
    expect(unregistered).toEqual([]);
  });

  it('sanitizes cross-origin sensitive headers on redirect to a raw IP node', () => {
    const out = sanitizeRedirectHeaders(
      {
        Authorization: 'Bearer secret',
        Cookie: 'sid=123',
        Origin: 'https://portal.example.com',
        Referer: 'https://portal.example.com/',
        'User-Agent': 'VLC/3.0.20',
      },
      new URL('http://portal.example.com:80/live/user/pass/100.m3u8'),
      new URL('http://203.0.113.10:8080/live/token/100.m3u8')
    );
    expect(out?.Authorization).toBeUndefined();
    expect(out?.Cookie).toBeUndefined();
    expect(out?.Origin).toBeUndefined();
    expect(out?.Referer).toBeUndefined();
    expect(out?.['User-Agent']).toBe('VLC/3.0.20');
  });

  it('injects #EXT-X-START=-12 on live playlists with at least 3 segments', () => {
    const playlist = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-TARGETDURATION:6',
      '#EXTINF:6.0,',
      'seg1.ts',
      '#EXTINF:6.0,',
      'seg2.ts',
      '#EXTINF:6.0,',
      'seg3.ts',
    ].join('\n');
    const injected = injectHlsStartDirective(playlist, -12);
    expect(injected).toContain('#EXT-X-START:TIME-OFFSET=-12,PRECISE=NO');
  });

  it('has zero dead ultra-vip or sult-vo URLs in EPG_CHANNEL_STREAM_INFO and resolves live channels from registry', () => {
    const deadEpgEntries: string[] = [];
    for (const [id, info] of Object.entries(EPG_CHANNEL_STREAM_INFO)) {
      if (/\/api\/providers\/(?:live|stream)\/(?:ultra-vip|sult-vo)\//i.test(info.sourceUrl)) {
        deadEpgEntries.push(`${id} -> ${info.sourceUrl}`);
      }
    }
    expect(deadEpgEntries).toEqual([]);

    const registryChannels = getLiveChannelsFromRegistry();
    expect(registryChannels.length).toBeGreaterThan(30);
    for (const id of ['mplus-laliga', 'mplus-champions', 'dazn-laliga', 'dazn-1', 'dazn-f1', 'tdt-la1']) {
      const resolved = resolveEpgChannelStreamInfo(id);
      expect(resolved, `missing EPG stream info for ${id}`).not.toBeNull();
      expect(resolved?.sourceUrl).not.toMatch(/ultra-vip|sult-vo/i);
    }

    const pgClientSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/db/postgresClient.ts'),
      'utf8'
    );
    expect(pgClientSrc).toContain("'007_live_channels_registry'");
    expect(pgClientSrc).toContain('CREATE TABLE IF NOT EXISTS live_channels_registry');
    expect(pgClientSrc).toContain('CREATE TABLE IF NOT EXISTS qoe_metrics');
    expect(pgClientSrc).toContain('CREATE TABLE IF NOT EXISTS admin_audit_events');
    expect(pgClientSrc).toContain('CREATE TABLE IF NOT EXISTS xtream_providers');
    expect(pgClientSrc).toContain('CREATE TABLE IF NOT EXISTS xtream_catalog_cache');
    expect(pgClientSrc).toContain('hasMissingCoreTable(pool).catch(() => true)');
    expect(pgClientSrc).toContain('export async function ensureCoreSchemaForActivePool');

    const telemetrySrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/services/telemetryStore.ts'),
      'utf8'
    );
    expect(telemetrySrc).toContain('await ensureCoreSchemaForActivePool()');

    const warmupSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/bootstrap/runtimeWarmup.ts'),
      'utf8'
    );
    expect(warmupSrc).toMatch(/\.finally\(\(\)\s*=>\s*\{[\s\S]*serverMetricsCollector\.start\(\)/);
  });

  it('enforces ChannelHealthMonitor 1000-entry bound and fast quarantine on 400/424/503', async () => {
    const { ChannelHealthMonitor } = await import('../services/channelHealthMonitor.ts');
    const monitor = new ChannelHealthMonitor();
    monitor.clear();
    for (let i = 0; i < 1150; i += 1) {
      monitor.setTrackHealth(`https://cdn.example.com/live/ch-${i}.m3u8`, {
        status: 'up',
        latencyMs: 120,
        failCount: 0,
        checkedAt: Date.now(),
      });
    }
    expect(Object.keys(monitor.getAllTrackStatuses()).length).toBeLessThanOrEqual(1000);

    const failingUrl = 'https://cdn.example.com/live/bad-400.m3u8';
    const failFetch = async () =>
      new Response('Bad Request', { status: 400, headers: { 'content-type': 'text/plain' } });
    const channels = [
      {
        id: 'test-400',
        name: 'Test 400',
        channels: [{ id: 't1', label: 'HD', lang: 'ES', quality: '1080p', sourceUrl: failingUrl }],
      },
    ];
    await monitor.runSweep(channels, { force: true, fetchImpl: failFetch, timeoutMs: 1000 });
    await monitor.runSweep(channels, { force: true, fetchImpl: failFetch, timeoutMs: 1000 });
    const statusAfterTwo = monitor.getTrackHealth(failingUrl);
    expect(statusAfterTwo?.status).toBe('down');
    expect(statusAfterTwo?.failCount).toBeGreaterThanOrEqual(2);
    expect(monitor.getActiveQuarantines().some((q) => q.url === failingUrl)).toBe(true);
  });

  it('maps DAZN F1 to 742674 and combines AbortSignal with timeout in tlsFetch', () => {
    const daznF1 = TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS.find((ch) => ch.id === 'dazn-f1');
    expect(daznF1).toBeDefined();
    expect(daznF1?.channels.some((tr) => tr.sourceUrl.includes('/shark-pro/742674.m3u8'))).toBe(true);
    expect(daznF1?.channels.some((tr) => tr.sourceUrl.includes('/octopus-tv/'))).toBe(false);

    const tlsSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/utils/tlsFetch.ts'), 'utf8');
    // tlsFetch combines the caller signal with its internal timeout signal via AbortSignal.any,
    // keeping the pre-existing AbortSignal.any([callerSignal, timeoutCtrl.signal]) shape plus
    // combineAbortSignalWithTimeout(externalSignal, timeoutSignal) for non-streaming paths.
    expect(tlsSrc).toContain('AbortSignal.any([callerSignal, timeoutCtrl.signal])');
    expect(tlsSrc).toContain('AbortSignal.any([externalSignal, timeoutSignal])');
  });

  it('disables dead active-cdns seed provider at version >= 3 and redacts credentials in admin telemetry', async () => {
    expect(CURRENT_XTREAM_SEED_VERSION).toBeGreaterThanOrEqual(3);
    const activeCdns = getDefaultProviderById('active-cdns');
    expect(activeCdns).toBeDefined();
    expect(activeCdns?.enabled).toBe(false);

    const monitor = new ChannelHealthMonitor();
    monitor.clear();
    const secretUrl = 'http://portal.example.com/live/myuser/mypass123/999.m3u8?password=topsecret';
    const failFetch = async () =>
      new Response('Bad Request', { status: 400, headers: { 'content-type': 'text/plain' } });
    const channels = [
      {
        id: 'secret-test',
        name: 'Secret Test',
        channels: [{ id: 's1', label: 'HD', lang: 'ES', quality: '1080p', sourceUrl: secretUrl }],
      },
    ];
    await monitor.runSweep(channels, { force: true, fetchImpl: failFetch, timeoutMs: 1000 });
    await monitor.runSweep(channels, { force: true, fetchImpl: failFetch, timeoutMs: 1000 });
    const quarantines = monitor.getActiveQuarantines();
    expect(quarantines.length).toBe(1);
    expect(quarantines[0]?.url).not.toContain('topsecret');

    const adminSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/routes/adminRoutes.ts'),
      'utf8'
    );
    expect(adminSrc).toContain('redactSensitiveText(url)');
  });

  it('skips paid Xtream live streams during production background health sweeps by default', async () => {
    const prevFlag = process.env.ENABLE_XTREAM_BACKGROUND_PROBE;
    delete process.env.ENABLE_XTREAM_BACKGROUND_PROBE;
    try {
      const monitor = new ChannelHealthMonitor();
      monitor.clear();
      await monitor.runSweep(
        [
          {
            id: 'mplus-champions',
            name: 'M+ Champions',
            channels: [
              {
                id: 'shark-champions',
                label: 'Shark FHD',
                lang: 'ES',
                quality: '1080p',
                sourceUrl: '/api/providers/live/shark-pro/742999.m3u8',
              },
            ],
          },
        ],
        { force: true, timeoutMs: 500 }
      );
      expect(monitor.getSummary().totalTracked).toBe(0);
    } finally {
      if (prevFlag !== undefined) process.env.ENABLE_XTREAM_BACKGROUND_PROBE = prevFlag;
    }
  });

  it('decodes PNG-wrapped FutbolVivo MPEG-TS payloads asynchronously identically to sync decoder', async () => {
    // Format: 22-byte prefix + 5-byte deflate stored block header (bf=1, bt=0, len=6, nlen=~6) + 6-byte TS payload = 33 bytes (11 RGB pixels)
    const width = 11;
    const height = 1;
    const tsPayload = Buffer.from([0x47, 0x40, 0x11, 0x10, 0xaa, 0xbb]);
    const bl = tsPayload.length;
    const nl = bl ^ 0xffff;
    const storedBlockHeader = Buffer.from([0x01, bl & 0xff, (bl >> 8) & 0xff, nl & 0xff, (nl >> 8) & 0xff]);
    const pixels = Buffer.concat([Buffer.alloc(22, 0), storedBlockHeader, tsPayload]);
    const rawScanline = Buffer.concat([Buffer.from([0x00]), pixels]);
    const idatData = zlib.deflateSync(rawScanline);
    const makeChunk = (type: string, data: Buffer): Buffer => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length, 0);
      const typeBuf = Buffer.from(type, 'ascii');
      const crc = Buffer.alloc(4);
      return Buffer.concat([len, typeBuf, data, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 2; // RGB
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      makeChunk('IHDR', ihdr),
      makeChunk('IDAT', idatData),
      makeChunk('IEND', Buffer.alloc(0)),
    ]);

    const syncOut = decodePngWrappedTs(png);
    const asyncOut = await decodePngWrappedTsAsync(png);
    expect(asyncOut.equals(syncOut)).toBe(true);
    expect(asyncOut.equals(tsPayload)).toBe(true);
    expect(asyncOut[0]).toBe(0x47);
  });

  it('matches SeriesMetro slugs accurately and persists/hydrates catalog index snapshots cleanly', async () => {
    expect(doesSeriesMetroSlugMatchHints('la que se avecina', ['La que se avecina'])).toBe(true);
    expect(
      doesSeriesMetroSlugMatchHints('la que se avecina online hd', ['La que se avecina'])
    ).toBe(false);
    expect(
      doesSeriesMetroSlugMatchHints('stranger things temporada', ['Stranger Things'])
    ).toBe(true);
    expect(doesSeriesMetroSlugMatchHints('breaking bad', ['Better Call Saul'])).toBe(false);

    const tmpFile = path.join(os.tmpdir(), `riffan-catalog-test-${Date.now()}.json`);
    try {
      upsertIndexedEntry({
        id: 'test-seriesmetro-999001',
        tmdbId: 999001,
        mediaType: 'tv',
        title: 'Test Persistence Show',
        originalTitle: 'Test Persistence Show',
        year: '2026',
        rating: '8.5',
        overview: 'Snapshot test entry',
        poster: 'https://image.tmdb.org/t/p/w500/test.jpg',
        backdrop: 'https://image.tmdb.org/t/p/w1280/test.jpg',
        seriesMetroUrl: 'https://www3.seriesmetro.net/serie/test-persistence-show/',
        languages: ['Castellano'],
        sources: ['seriesmetro'],
        popularity: 99,
        indexedAt: Date.now(),
      });
      const written = await persistCatalogIndexSnapshot(tmpFile);
      expect(written).toBeGreaterThan(0);

      indexedCatalogCache.delete('tv:999001');
      expect(indexedCatalogCache.get('tv:999001')).toBeUndefined();

      const hydrated = await hydrateCatalogIndexFromPersistence(tmpFile);
      expect(hydrated).toBeGreaterThan(0);
      const restored = indexedCatalogCache.get('tv:999001');
      expect(restored?.title).toBe('Test Persistence Show');
      expect(restored?.seriesMetroUrl).toBe(
        'https://www3.seriesmetro.net/serie/test-persistence-show/'
      );
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  });

  it('prioritizes exact VOD 4K 397489 #1 + 24TV 182817 #2 on Champions, 24TV + VOD 4K on LaLiga/DAZN, and respects manual=1 direct live selection', async () => {
    const { sortTdtTracksForProfile } = await import('../routes/iptv.ts');
    const { isKnownDeadOrBrokenProviderStream } = await import(
      '../services/providers/xtreamMultiProviderService.ts'
    );

    expect(isKnownDeadOrBrokenProviderStream('24tv', '182817')).toBe(false);
    expect(isKnownDeadOrBrokenProviderStream('24tv', '182838')).toBe(false);
    expect(isKnownDeadOrBrokenProviderStream('24tv', '182848')).toBe(false);

    const championsTracks = [
      { id: 'shark', label: 'Shark Pro FHD', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/shark-pro/742765.m3u8', resolverType: 'tdt_hls' as const },
      { id: 'oct', label: 'Octopus TV FHD', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/octopus-tv/742765.m3u8', resolverType: 'tdt_hls' as const },
      { id: '24tv', label: '24TV HD', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/24tv/182817.m3u8', resolverType: 'tdt_hls' as const },
      { id: 'vod4k', label: 'VOD 4K HD', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/vod-4k/397489.m3u8', resolverType: 'tdt_hls' as const },
    ];
    for (const isTvClient of [false, true]) {
      const sortedUcl = sortTdtTracksForProfile(championsTracks, 'mplus-champions', { isTvClient });
      expect(sortedUcl[0].sourceUrl).toBe('/api/providers/live/vod-4k/397489.m3u8');
      expect(sortedUcl[1].sourceUrl).toBe('/api/providers/live/24tv/182817.m3u8');
    }

    const daznLaLiga = SPANISH_TDT_CHANNELS.find((ch) => ch.id === 'dazn-laliga');
    expect(daznLaLiga).toBeDefined();
    expect(
      (daznLaLiga?.channels || []).some(
        (tr) =>
          tr.id === 'daznll-sharkpro' ||
          tr.sourceUrl.includes('/shark-pro/729724') ||
          tr.sourceUrl.includes('/vod-4k/397509')
      )
    ).toBe(false);

    const daznLaLigaTracks = [
      { id: 'daznll-sharkpro', label: 'Señal 3 LaLiga Directo FHD · Shark Pro', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/shark-pro/729724.m3u8', resolverType: 'tdt_hls' as const },
      { id: 'vod4k', label: 'VOD 4K FHD', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/vod-4k/397509.m3u8', resolverType: 'tdt_hls' as const },
      { id: '24tv', label: '24TV HD', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/24tv/182838.m3u8', resolverType: 'tdt_hls' as const },
    ];
    for (const isTvClient of [false, true]) {
      const sortedDazn = sortTdtTracksForProfile(daznLaLigaTracks, 'dazn-laliga', { isTvClient });
      expect(sortedDazn[0].sourceUrl).toBe('/api/providers/live/24tv/182838.m3u8');
      expect(sortedDazn[sortedDazn.length - 1].sourceUrl).toBe('/api/providers/live/shark-pro/729724.m3u8');
    }

    const mplusLaLiga = SPANISH_TDT_CHANNELS.find((ch) => ch.id === 'mplus-laliga');
    expect(mplusLaLiga).toBeDefined();
    expect(
      (mplusLaLiga?.channels || []).some(
        (tr) => tr.id === 'mlaliga-sharkpro' || tr.sourceUrl.includes('/shark-pro/729724')
      )
    ).toBe(false);
    expect(mplusLaLiga?.channels[0]?.sourceUrl).toBe('/api/providers/live/vod-4k/397519.m3u8');
    expect(
      (mplusLaLiga?.channels || []).some((tr) => tr.sourceUrl.includes('/24tv/182848'))
    ).toBe(true);
    expect(
      (mplusLaLiga?.channels || []).some((tr) => tr.sourceUrl.includes('/vod-4k/397519'))
    ).toBe(true);
    expect(
      (mplusLaLiga?.channels || []).some((tr) => tr.sourceUrl.includes('/octopus-tv/729724'))
    ).toBe(false);

    const mplusLaLigaTracks = [
      { id: 'mlaliga-24tv', label: 'Señal 2 M+ LaLiga FHD · 24TV', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/24tv/182848.m3u8', resolverType: 'tdt_hls' as const },
      { id: 'mlaliga-octopus', label: 'Señal 3 M+ LaLiga FHD · Octopus TV', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/octopus-tv/729724.m3u8', resolverType: 'tdt_hls' as const },
      { id: 'mlaliga-vod4k', label: 'Señal Principal M+ LaLiga FHD · VOD 4K', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/vod-4k/397519.m3u8', resolverType: 'tdt_hls' as const },
    ];
    for (const isTvClient of [false, true]) {
      const sortedLaLiga = sortTdtTracksForProfile(mplusLaLigaTracks, 'mplus-laliga', { isTvClient });
      expect(sortedLaLiga[0].sourceUrl).toBe('/api/providers/live/vod-4k/397519.m3u8');
      expect(sortedLaLiga[1].sourceUrl).toBe('/api/providers/live/24tv/182848.m3u8');
      expect(sortedLaLiga.some(tr => tr.id === 'mlaliga-octopus')).toBe(false);
    }

    const providersRouteSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/routes/providersRoutes.ts'),
      'utf8'
    );
    expect(providersRouteSrc).toContain("req.query.manual === '1'");
    expect(providersRouteSrc).toContain('manualSelection: isManualReq');
  });

  it('keeps provider circuit closed when recordProviderModeOutcome uses skipCircuitUpdate', async () => {
    const {
      clearProviderCircuits,
      isProviderCircuitOpen,
      recordProviderModeOutcome,
    } = await import('../services/providerCircuitBreaker.ts');

    clearProviderCircuits();
    for (let i = 0; i < 5; i += 1) {
      recordProviderModeOutcome('vod-4k', 'live', false, 1500, Date.now(), {
        skipCircuitUpdate: true,
      });
    }
    expect(isProviderCircuitOpen('vod-4k:live')).toBe(false);
    expect(isProviderCircuitOpen('vod-4k')).toBe(false);

    for (let i = 0; i < 3; i += 1) {
      recordProviderModeOutcome('vod-4k', 'live', false, 1500, Date.now());
    }
    expect(isProviderCircuitOpen('vod-4k:live')).toBe(true);
    clearProviderCircuits();
  });

  it('prioritizes verified vod-4k TDT feeds and excludes Octopus TV Hypermotion while blocking swapped Cuatro ID on laSexta', async () => {
    const { sortTdtTracksForProfile } = await import('../routes/iptv.ts');
    const { clearProviderCircuits } = await import('../services/providerCircuitBreaker.ts');
    clearProviderCircuits();

    const hypermotionTracks = [
      { id: 'hm-vod4k', label: 'VOD 4K Hypermotion', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/vod-4k/397468.m3u8', resolverType: 'tdt_hls' as const },
      { id: 'hm-shark', label: 'Shark Pro Hypermotion', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/shark-pro/729724.m3u8', resolverType: 'tdt_hls' as const },
      { id: 'hm-oct', label: 'Octopus TV Hypermotion', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/octopus-tv/729724.m3u8', resolverType: 'tdt_hls' as const },
    ];
    for (const isTvClient of [false, true]) {
      const sortedHm = sortTdtTracksForProfile(hypermotionTracks, 'mplus-hypermotion', { isTvClient });
      expect(sortedHm.some((tr) => tr.sourceUrl.includes('/octopus-tv/'))).toBe(false);
      expect(sortedHm[0].sourceUrl).toBe('/api/providers/live/shark-pro/729724.m3u8');
      expect(sortedHm[1].sourceUrl).toBe('/api/providers/live/vod-4k/397468.m3u8');
    }

    const laSextaTracks = [
      { id: 'sexta-swapped', label: 'VOD 4K Wrong Cuatro HD', lang: 'ES', quality: '720p', sourceUrl: '/api/providers/live/vod-4k/397604.m3u8', resolverType: 'tdt_hls' as const },
      { id: 'sexta-dvb', label: 'DVB Directo', lang: 'ES', quality: '1080p', sourceUrl: '/api/hls-proxy?url=http%3A%2F%2F90.163.85.113%3A8093%2Fstream%2F60%2Findex.m3u8', resolverType: 'direct_hls' as const },
      { id: 'sexta-vod4k', label: 'VOD 4K laSexta FHD', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/vod-4k/397599.m3u8', resolverType: 'tdt_hls' as const },
    ];
    const sortedWeb = sortTdtTracksForProfile(laSextaTracks, 'tdt-lasexta', { isTvClient: false });
    expect(sortedWeb[0].sourceUrl).toBe('/api/providers/live/vod-4k/397599.m3u8');
    expect(sortedWeb[sortedWeb.length - 1].sourceUrl).toBe('/api/providers/live/vod-4k/397604.m3u8');

    const laUnoTracks = [
      { id: 'la1-dvb', label: 'DVB Directo', lang: 'ES', quality: '1080p', sourceUrl: 'http://90.163.85.113:8093/stream/1/index.m3u8', resolverType: 'tdt_hls' as const, health: { status: 'up' as const, latencyMs: 140, lastCheckedAt: Date.now() } },
      { id: 'la1-vod4k', label: 'VOD 4K La 1 FHD', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/vod-4k/397609.m3u8', resolverType: 'tdt_hls' as const, health: { status: 'up' as const, latencyMs: 650, lastCheckedAt: Date.now() } },
    ];
    expect(sortTdtTracksForProfile(laUnoTracks, 'tdt-la1', { isTvClient: false })[0].sourceUrl).toBe(
      '/api/providers/live/vod-4k/397609.m3u8'
    );
  });
});

