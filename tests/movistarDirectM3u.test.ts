import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ENV } from '../server/config/env.ts';
import {
  buildDirectMovistarM3uTrack,
  isDirectMovistarM3uTrack,
  matchMovistarDirectChannelId,
} from '../server/services/movistarDirectM3uService.ts';
import { matchPrioritySpanishChannelKey } from '../server/services/providers/xtreamSignalSelector.ts';
import {
  loadExtraIptvSourcesFromDataDir,
  parseExtendedM3uPlaylist,
} from '../server/services/iptvSourceDiscoveryService.ts';
import {
  applySyncedStreamsToChannels,
  clearSyncedDirectMovistarForTest,
  ingestDirectMovistarM3uText,
  onDirectMovistarChanged,
} from '../server/services/iptvPlaylistService.ts';
import {
  normalizeOnlineM3uBridgeUrl,
  rewriteMulticastM3uForUdpxy,
  summarizeBridgedM3u,
  validateUdpxyBaseUrl,
} from '../server/services/movistarM3uBridgeService.ts';
import { sortTdtTracksForProfile } from '../server/routes/iptv.ts';
import { SPANISH_TDT_CHANNELS } from '../server/data/tdtChannels.ts';

afterEach(() => {
  clearSyncedDirectMovistarForTest();
});

describe('Direct Movistar Plus+ M3U matching & channel separation', () => {
  it('separates Movistar Plus+ (#0) from cine, series, and sports dials without cross-contamination', () => {
    assert.equal(matchMovistarDirectChannelId('ES: M+ #0 FHD'), 'mplus-canal');
    assert.equal(matchMovistarDirectChannelId('ES| M+ 2 PLUS FHD'), 'mplus-canal');
    assert.equal(matchMovistarDirectChannelId('Movistar Plus+ HD'), 'mplus-canal');

    assert.equal(matchMovistarDirectChannelId('ES: M+ Estrenos FHD'), 'mplus-estrenos');
    assert.equal(matchMovistarDirectChannelId('ES: M+ Cine HD'), 'mplus-cine');
    assert.equal(matchMovistarDirectChannelId('ES: M+ Cine N HD'), 'mplus-cine-espanol');
    assert.equal(matchMovistarDirectChannelId('ES: M. CINE ESPANOL HD'), 'mplus-cine-espanol');
    assert.equal(matchMovistarDirectChannelId('ES: M+ Series HD'), 'mplus-series');
    assert.equal(matchMovistarDirectChannelId('ES: M+ Series 2 HD'), 'mplus-series2');
    assert.equal(matchMovistarDirectChannelId('ES: M+ Accion HD'), 'mplus-accion');
    assert.equal(matchMovistarDirectChannelId('ES: M+ Comedia FHD'), 'mplus-comedia');
    assert.equal(matchMovistarDirectChannelId('ES: M+ Drama HD'), 'mplus-drama');
    assert.equal(matchMovistarDirectChannelId('ES: M. Clasicos HD'), 'mplus-clasicos');
    assert.equal(matchMovistarDirectChannelId('ES: M. Ellas #V HD'), 'mplus-ellas');
  });

  it('matches singular and plural Movistar sports feeds and rejects beIN or foreign leaks', () => {
    assert.equal(matchMovistarDirectChannelId('ES: M+ Deporte 1 HD'), 'mplus-deportes');
    assert.equal(matchMovistarDirectChannelId('ES: M+ Deporte 2 HD'), 'mplus-deportes2');
    assert.equal(matchMovistarDirectChannelId('ES: M+ Deporte 3 HD'), 'mplus-deportes3');
    assert.equal(matchMovistarDirectChannelId('ES: M+ La Liga FHD'), 'mplus-laliga');
    assert.equal(matchMovistarDirectChannelId('ES: M+ La Liga 2 HD'), 'mplus-laliga2');
    assert.equal(matchMovistarDirectChannelId('ES: M+ LCampeons HD'), 'mplus-champions');
    assert.equal(matchMovistarDirectChannelId('ES: M+ LCampeons 2'), 'mplus-champions2');
    assert.equal(matchMovistarDirectChannelId('ES: VAMOS HD'), 'mplus-vamos');

    assert.equal(matchMovistarDirectChannelId('beIN SPORTS LaLiga HD'), null);
    assert.equal(matchMovistarDirectChannelId('Movistar Plus Argentina'), null);
    assert.equal(matchMovistarDirectChannelId('DAZN 01 PPV'), null);

    // Verify Xtream priority selector delegates cleanly to the same matcher
    assert.equal(matchPrioritySpanishChannelKey('ES: M+ Deporte 2 HD', 'ESPAÑA DEPORTES'), 'mplus-deportes2');
    assert.equal(matchPrioritySpanishChannelKey('ES: M+ Estrenos FHD', 'ESPAÑA CINE'), 'mplus-estrenos');
    assert.equal(matchPrioritySpanishChannelKey('ES: M+ #0 FHD', 'ESPAÑA MOVISTAR'), 'mplus-canal');
  });

  it('exposes the extended Movistar Plus+ linear lineup in the base Spanish TDT catalog', () => {
    const ids = new Set(SPANISH_TDT_CHANNELS.map((c) => c.id));
    for (const expectedId of [
      'mplus-canal',
      'mplus-vamos',
      'mplus-laliga',
      'mplus-laliga2',
      'mplus-hypermotion',
      'mplus-champions',
      'mplus-champions2',
      'mplus-deportes',
      'mplus-deportes2',
      'mplus-deportes3',
      'mplus-ellas',
      'mplus-golf',
      'mplus-estrenos',
      'mplus-cine',
      'mplus-series',
      'mplus-series2',
      'mplus-accion',
      'mplus-comedia',
      'mplus-drama',
      'mplus-clasicos',
      'mplus-cine-espanol',
    ]) {
      assert.equal(ids.has(expectedId), true, `Missing channel ${expectedId}`);
    }
  });
});

describe('Direct Movistar M3U ingestion, SSRF confinement, and track prioritization', () => {
  it('parses extended M3U with .m3u8 and .ts entries plus VLC/pipe headers and ranks HLS H.264 > TS H.264 > HEVC', () => {
    const sampleM3u = [
      '#EXTM3U',
      '#EXTINF:-1 group-title="Movistar+",M+ LaLiga HEVC 4K',
      'https://cdn-direct.example.org/live/laliga_hevc.m3u8',
      '#EXTINF:-1 group-title="Movistar+",M+ LaLiga FHD',
      '#EXTVLCOPT:http-referrer=https://player.example.org/',
      'https://cdn-direct.example.org/live/laliga_1080.ts',
      '#EXTINF:-1 group-title="Movistar+",M+ LaLiga HD HLS',
      'https://cdn-direct.example.org/live/laliga_hd.m3u8|Referer=https://hls.example.org/',
      '#EXTINF:-1 group-title="Movistar+",M+ Estrenos FHD',
      'https://cdn-direct.example.org/live/estrenos.m3u8',
    ].join('\n');

    const parsed = parseExtendedM3uPlaylist(sampleM3u, 'local-m3u-movistar');
    assert.equal(parsed.length, 4);
    assert.equal(parsed[1]?.headers?.referer, 'https://player.example.org/');
    assert.equal(parsed[2]?.headers?.referer, 'https://hls.example.org/');

    const ingested = ingestDirectMovistarM3uText(sampleM3u, 'local-m3u-movistar');
    assert.equal(ingested.matchedEntries, 4);
    assert.equal(ingested.matchedChannels, 2);

    const baseChannels = SPANISH_TDT_CHANNELS.filter(
      (c) => c.id === 'mplus-laliga' || c.id === 'mplus-estrenos'
    );
    const merged = applySyncedStreamsToChannels(baseChannels, false, { includeAddons: false });
    assert.equal(merged.length, 2, 'includeAddons: false must not append regional TDT channels');

    const laliga = merged.find((c) => c.id === 'mplus-laliga');
    assert.ok(laliga);
    assert.equal(isDirectMovistarM3uTrack(laliga.channels[0]), true);
    assert.equal(laliga.channels[0]?.sourceUrl, 'https://cdn-direct.example.org/live/laliga_hd.m3u8');
    assert.equal(laliga.channels[1]?.sourceUrl, 'https://cdn-direct.example.org/live/laliga_1080.ts');
    assert.equal(laliga.channels[2]?.sourceUrl, 'https://cdn-direct.example.org/live/laliga_hevc.m3u8');

    const sortedDesktop = sortTdtTracksForProfile(laliga.channels, 'mplus-laliga', {
      isTvClient: false,
      belixActive: false,
    });
    assert.equal(sortedDesktop[0]?.sourceUrl, 'https://cdn-direct.example.org/live/laliga_hd.m3u8');
    assert.equal(sortedDesktop[1]?.sourceUrl, 'https://cdn-direct.example.org/live/laliga_1080.ts');
    // Clean H.264 provider track must outrank HEVC even when HEVC came from direct M3U
    const hevcIdx = sortedDesktop.findIndex((t) => t.sourceUrl.includes('laliga_hevc'));
    const h264Vod4kIdx = sortedDesktop.findIndex((t) => t.sourceUrl.includes('vod-4k/397519'));
    assert.ok(h264Vod4kIdx >= 0 && hevcIdx > h264Vod4kIdx);
  });

  it('demotes an unhealthy direct Movistar M3U track below healthy Xtream fallback', () => {
    const directDown = {
      ...buildDirectMovistarM3uTrack(
        'mplus-laliga',
        'Movistar LaLiga TV',
        {
          name: 'M+ LaLiga FHD',
          url: 'https://cdn-direct.example.org/live/laliga_down.m3u8',
          sourceId: 'local-m3u-movistar',
        },
        0
      ),
      health: { status: 'down' as const, failCount: 2, checkedAt: Date.now() },
    };
    const healthyVod4k = {
      id: 'mlaliga-vod4k',
      label: 'Señal Principal M+ LaLiga FHD · VOD 4K',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: '/api/providers/live/vod-4k/397519.m3u8',
      resolverType: 'tdt_hls' as const,
      health: { status: 'up' as const, failCount: 0, latencyMs: 320, checkedAt: Date.now() },
    };
    const sorted = sortTdtTracksForProfile([directDown, healthyVod4k], 'mplus-laliga', {
      isTvClient: false,
      belixActive: false,
    });
    assert.equal(sorted[0]?.id, 'mlaliga-vod4k');
  });

  it('loads a local raw M3U file from ENV.dataDir and rejects path traversal or private SSRF URLs', async () => {
    const prevExtraFile = process.env.EXTRA_IPTV_SOURCES_FILE;
    const prevMovistarUrl = process.env.MOVISTAR_M3U_URL;
    const prevExtraUrls = process.env.EXTRA_IPTV_M3U_URLS;
    const tmpM3uPath = path.join(ENV.dataDir, '__test_movistar_direct.m3u');
    fs.mkdirSync(ENV.dataDir, { recursive: true });
    fs.writeFileSync(
      tmpM3uPath,
      '#EXTM3U\n#EXTINF:-1,M+ LaLiga FHD\nhttps://cdn-direct.example.org/live/1.m3u8\n',
      'utf8'
    );
    try {
      process.env.EXTRA_IPTV_SOURCES_FILE = '__test_movistar_direct.m3u';
      process.env.MOVISTAR_M3U_URL = 'https://1.1.1.1/movistar.m3u';
      process.env.EXTRA_IPTV_M3U_URLS = 'http://127.0.0.1/evil.m3u';
      const sources = await loadExtraIptvSourcesFromDataDir();
      const localMatch = sources.find((s) => s.localPath === path.resolve(tmpM3uPath));
      assert.ok(localMatch, 'Expected local raw M3U inside ENV.dataDir to be discovered');
      assert.equal(localMatch.isDirectMovistar, true);

      const publicUrlMatch = sources.find((s) => s.url === 'https://1.1.1.1/movistar.m3u');
      assert.ok(publicUrlMatch, 'Expected public MOVISTAR_M3U_URL to be accepted');
      assert.equal(publicUrlMatch.isDirectMovistar, true);

      const blockedPrivate = sources.find((s) => s.url.includes('127.0.0.1'));
      assert.equal(blockedPrivate, undefined, 'Loopback EXTRA_IPTV_M3U_URLS must be rejected');

      // Traversal outside ENV.dataDir must be ignored
      process.env.EXTRA_IPTV_SOURCES_FILE = '../../../etc/passwd';
      delete process.env.MOVISTAR_M3U_URL;
      delete process.env.EXTRA_IPTV_M3U_URLS;
      const traversalSources = await loadExtraIptvSourcesFromDataDir();
      const leakedEtc = traversalSources.find((s) => String(s.localPath || '').includes('passwd'));
      assert.equal(leakedEtc, undefined);
    } finally {
      fs.rmSync(tmpM3uPath, { force: true });
      if (prevExtraFile === undefined) delete process.env.EXTRA_IPTV_SOURCES_FILE;
      else process.env.EXTRA_IPTV_SOURCES_FILE = prevExtraFile;
      if (prevMovistarUrl === undefined) delete process.env.MOVISTAR_M3U_URL;
      else process.env.MOVISTAR_M3U_URL = prevMovistarUrl;
      if (prevExtraUrls === undefined) delete process.env.EXTRA_IPTV_M3U_URLS;
      else process.env.EXTRA_IPTV_M3U_URLS = prevExtraUrls;
    }
  });
});

describe('Online / GitHub M3U Bridge & udpxy multicast rewriting', () => {
  it('normalizes GitHub blob/raw URLs and Gist URLs to direct raw endpoints', () => {
    assert.equal(
      normalizeOnlineM3uBridgeUrl('https://github.com/owner/repo/blob/main/lists/movistar.m3u'),
      'https://raw.githubusercontent.com/owner/repo/main/lists/movistar.m3u'
    );
    assert.equal(
      normalizeOnlineM3uBridgeUrl('https://github.com/owner/repo/raw/master/spain.m3u8'),
      'https://raw.githubusercontent.com/owner/repo/master/spain.m3u8'
    );
    assert.equal(
      normalizeOnlineM3uBridgeUrl('https://gist.github.com/alice/0123456789abcdef'),
      'https://gist.githubusercontent.com/alice/0123456789abcdef/raw'
    );
    assert.throws(() => normalizeOnlineM3uBridgeUrl('ftp://example.org/list.m3u'));
    assert.throws(() => normalizeOnlineM3uBridgeUrl('https://user:pass@example.org/list.m3u'));
  });

  it('rewrites multicast rtp:// and udp:// entries to udpxy HTTP URLs and reports multicast counts', () => {
    const multicastM3u = [
      '#EXTM3U',
      '#EXTINF:-1 group-title="Movistar+",M+ LaLiga HD',
      'rtp://@239.0.0.181:8208',
      '#EXTINF:-1 group-title="Movistar+",M+ Estrenos FHD',
      'udp://@239.0.0.77:8200',
      '#EXTINF:-1 group-title="Movistar+",M+ Cine HD',
      'https://cdn.example.org/live/cine.m3u8',
    ].join('\n');

    const unbridged = rewriteMulticastM3uForUdpxy(multicastM3u);
    assert.equal(unbridged.multicastCount, 2);
    assert.equal(unbridged.rewrittenCount, 0);

    const bridged = summarizeBridgedM3u(
      multicastM3u,
      'm3u-bridge-test',
      'http://1.1.1.1:4022',
      'udp'
    );
    assert.equal(bridged.multicastCount, 2);
    assert.equal(bridged.rewrittenMulticastCount, 2);
    assert.equal(bridged.entryCount, 3);
    assert.equal(bridged.matchedEntries, 3);
    assert.deepEqual(bridged.matchedChannels, ['mplus-cine', 'mplus-estrenos', 'mplus-laliga']);
    assert.equal(bridged.rewrittenText.includes('http://1.1.1.1:4022/udp/239.0.0.181:8208'), true);

    // Ensure bridged udpxy URLs are accepted and trigger cache invalidation subscribers
    let notifications = 0;
    const unsubscribe = onDirectMovistarChanged(() => {
      notifications += 1;
    });
    try {
      const ing = ingestDirectMovistarM3uText(bridged.rewrittenText, 'm3u-bridge-test');
      assert.equal(ing.matchedEntries, 3);
      assert.equal(notifications, 1);

      const merged = applySyncedStreamsToChannels(
        SPANISH_TDT_CHANNELS.filter((c) => c.id === 'mplus-laliga'),
        false,
        { includeAddons: false }
      );
      assert.equal(
        merged[0]?.channels[0]?.sourceUrl,
        'http://1.1.1.1:4022/udp/239.0.0.181:8208'
      );
    } finally {
      unsubscribe();
    }
  });

  it('enforces SSRF checks on udpxyBaseUrl unless ALLOW_LOCAL_UDPXY=1 is set', async () => {
    const prevAllow = process.env.ALLOW_LOCAL_UDPXY;
    try {
      delete process.env.ALLOW_LOCAL_UDPXY;
      await assert.rejects(() => validateUdpxyBaseUrl('http://192.168.1.1:4022'));

      process.env.ALLOW_LOCAL_UDPXY = '1';
      assert.equal(
        await validateUdpxyBaseUrl('http://192.168.1.1:4022/'),
        'http://192.168.1.1:4022'
      );
    } finally {
      if (prevAllow === undefined) delete process.env.ALLOW_LOCAL_UDPXY;
      else process.env.ALLOW_LOCAL_UDPXY = prevAllow;
    }
  });

  it('discovers persisted online bridges from movistar-m3u-bridges.json while blocking private URLs', async () => {
    const bridgesFile = path.join(ENV.dataDir, 'movistar-m3u-bridges.json');
    let previousContent: string | null = null;
    try {
      previousContent = fs.readFileSync(bridgesFile, 'utf8');
    } catch {
      previousContent = null;
    }
    fs.mkdirSync(ENV.dataDir, { recursive: true });
    fs.writeFileSync(
      bridgesFile,
      JSON.stringify([
        {
          id: 'm3u-bridge-pub',
          label: 'GitHub Public Bridge',
          rawUrl: 'https://1.1.1.1/movistar.m3u',
          udpxyBaseUrl: 'http://1.1.1.1:4022',
          multicastMode: 'udp',
          enabled: true,
        },
        {
          id: 'm3u-bridge-evil',
          label: 'Blocked Loopback',
          rawUrl: 'http://127.0.0.1/secret.m3u',
          enabled: true,
        },
        {
          id: 'm3u-bridge-off',
          label: 'Disabled Bridge',
          rawUrl: 'https://8.8.8.8/off.m3u',
          enabled: false,
        },
      ]),
      'utf8'
    );
    try {
      const sources = await loadExtraIptvSourcesFromDataDir();
      const pub = sources.find((s) => s.id === 'm3u-bridge-pub');
      assert.ok(pub);
      assert.equal(pub.isDirectMovistar, true);
      assert.equal(pub.udpxyBaseUrl, 'http://1.1.1.1:4022');
      assert.equal(sources.find((s) => s.id === 'm3u-bridge-evil'), undefined);
      assert.equal(sources.find((s) => s.id === 'm3u-bridge-off'), undefined);
    } finally {
      if (previousContent === null) fs.rmSync(bridgesFile, { force: true });
      else fs.writeFileSync(bridgesFile, previousContent, 'utf8');
    }
  });
});
