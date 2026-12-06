import fs from 'fs';
import http from 'http';
import path from 'path';
import vm from 'vm';
import zlib from 'zlib';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerIptvAndTdtRoutes, sortTdtTracksForProfile } from '../server/routes/iptv.ts';
import { getAllIptvChannels, getIptvChannelById } from '../server/routes/iptvHelpers/iptvChannelRegistry.ts';
import { setCachedVisualStatus } from '../server/services/visualStreamVerifier.ts';

function listenServer(appOrHandler: http.RequestListener): Promise<{ server: http.Server; origin: string }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(appOrHandler);
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind test server'));
        return;
      }
      resolve({ server, origin: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function closeServer(server: http.Server | null): Promise<void> {
  if (!server) return Promise.resolve();
  return new Promise((resolve) => server.close(() => resolve()));
}

function httpGetRaw(
  targetUrl: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = http.get(targetUrl, { headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        resolve({
          status: res.statusCode || 0,
          headers: res.headers,
          body: Buffer.concat(chunks),
        });
      });
    });
    req.on('error', reject);
  });
}

describe('IPTV M3U speed, slate_waiting filtering, and Tizen / Google TV IPTV routing', () => {
  let mockUpstreamServer: http.Server | null = null;
  let mockUpstreamOrigin = '';
  let iptvServer: http.Server | null = null;
  let iptvOrigin = '';

  beforeAll(async () => {
    const mockApp = express();
    mockApp.get('/slate/playlist.m3u8', (_req, res) => {
      res.type('application/vnd.apple.mpegurl').send('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\n/slate/seg1.ts\n');
    });
    mockApp.get('/slate/seg1.ts', (_req, res) => {
      res.type('video/mp2t').send(Buffer.alloc(2048, 0x47));
    });
    mockApp.get('/live/playlist.m3u8', (_req, res) => {
      res.type('application/vnd.apple.mpegurl').send('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\n/live/seg1.ts\n');
    });
    mockApp.get('/live/seg1.ts', (_req, res) => {
      res.type('video/mp2t').send(Buffer.alloc(2048, 0x47));
    });

    const mockStarted = await listenServer(mockApp);
    mockUpstreamServer = mockStarted.server;
    mockUpstreamOrigin = mockStarted.origin;

    const app = express();
    app.use(express.json());
    registerIptvAndTdtRoutes(app, {
      getPublicOrigin: (req) => {
        const host = req.get('host') || '127.0.0.1';
        return `${req.protocol}://${host}`;
      },
    });
    const started = await listenServer(app);
    iptvServer = started.server;
    iptvOrigin = started.origin;
  });

  afterAll(async () => {
    await closeServer(iptvServer);
    await closeServer(mockUpstreamServer);
  });

  it('1. /riffantv.m3u serves complete playlist with ETag, 304 Not Modified, gzip, and sub-150ms cached response', async () => {
    const first = await httpGetRaw(`${iptvOrigin}/riffantv.m3u`, { 'accept-encoding': 'identity' });
    expect(first.status).toBe(200);
    const bodyText = first.body.toString('utf8');
    expect(bodyText.startsWith('#EXTM3U')).toBe(true);
    expect(bodyText).toContain('/api/iptv/live/dazn-laliga.m3u8');
    expect(bodyText).toContain('/api/iptv/live/mplus-laliga.m3u8');
    expect(bodyText).toContain('/api/iptv/live/tdt-antena3.m3u8');
    expect(bodyText).toContain('/api/iptv/live/tdt-lasexta.m3u8');
    expect(bodyText).toContain('/api/iptv/live/tdt-boing.m3u8');

    const etag = String(first.headers.etag || '');
    expect(etag.length).toBeGreaterThan(4);

    const t0 = Date.now();
    const notModified = await httpGetRaw(`${iptvOrigin}/riffantv.m3u`, { 'if-none-match': etag });
    expect(notModified.status).toBe(304);
    expect(Date.now() - t0).toBeLessThan(150);

    const gzRes = await httpGetRaw(`${iptvOrigin}/riffantv.m3u`, { 'accept-encoding': 'gzip' });
    expect(gzRes.status).toBe(200);
    expect(gzRes.headers['content-encoding']).toBe('gzip');
    const inflated = zlib.gunzipSync(gzRes.body).toString('utf8');
    expect(inflated).toBe(bodyText);
  });

  it('2. sortTdtTracksForProfile sinks slate_waiting tracks below live tracks even if they are high priority', () => {
    const slateTrackUrl = `${mockUpstreamOrigin}/slate/playlist.m3u8?case=sort`;
    const cleanTrackUrl = `${mockUpstreamOrigin}/live/playlist.m3u8?case=sort`;

    setCachedVisualStatus(slateTrackUrl, {
      status: 'slate_waiting',
      confidence: 0.98,
      reason: 'Cartel de espera',
      checkedAt: Date.now(),
      latencyMs: 120,
    });

    const sorted = sortTdtTracksForProfile(
      [
        {
          id: 'slate-fhd',
          label: 'VOD 4K · FHD',
          lang: 'ES',
          quality: '1080p',
          sourceUrl: slateTrackUrl,
          resolverType: 'tdt_hls',
        },
        {
          id: 'clean-hd',
          label: 'Shark Pro · HD',
          lang: 'ES',
          quality: '720p',
          sourceUrl: cleanTrackUrl,
          resolverType: 'tdt_hls',
        },
      ],
      'dazn-laliga',
      { isTvClient: true }
    );

    expect(sorted[0].id).toBe('clean-hd');
    expect(sorted[1].id).toBe('slate-fhd');
  });

  it('3. /api/iptv/live/:channelId skips slate_waiting tracks on DAZN/LaLiga and unwraps /api/hls-proxy cleanly', async () => {
    const channels = getAllIptvChannels();
    expect(channels.length).toBeGreaterThan(20);

    const slateSrc = `${mockUpstreamOrigin}/slate/playlist.m3u8`;
    const cleanSrc = `/api/hls-proxy?url=${encodeURIComponent(`${mockUpstreamOrigin}/live/playlist.m3u8`)}`;

    setCachedVisualStatus(slateSrc, {
      status: 'slate_waiting',
      confidence: 0.97,
      reason: 'ESPERE POR FAVOR — LA TRANSMISION COMENZARA PRONTO',
      checkedAt: Date.now(),
      latencyMs: 90,
    });

    const dazn = getIptvChannelById('dazn-laliga');
    expect(dazn).toBeTruthy();
    const origTracks = [...dazn.channels];
    try {
      dazn.channels = [
        {
          id: 'test-slate-1',
          label: 'DAZN Slate Test',
          lang: 'ES',
          quality: '1080p',
          sourceUrl: slateSrc,
          resolverType: 'tdt_hls',
        },
        {
          id: 'test-clean-2',
          label: 'DAZN Clean Test',
          lang: 'ES',
          quality: '1080p',
          sourceUrl: cleanSrc,
          resolverType: 'tdt_hls',
        },
      ];

      const liveRes = await httpGetRaw(`${iptvOrigin}/api/iptv/live/dazn-laliga.m3u8?platform=tizen`);
      expect(liveRes.status).toBe(200);
      const m3u8 = liveRes.body.toString('utf8');
      const decodedM3u8 = decodeURIComponent(m3u8);
      expect(m3u8).toContain('#EXTM3U');
      expect(decodedM3u8).toContain('/live/seg1.ts');
      expect(decodedM3u8).not.toContain('/slate/seg1.ts');

      // When ALL tracks on a sports channel are slate_waiting, IPTV returns 503 instead of showing a waiting slate
      setCachedVisualStatus(cleanSrc, {
        status: 'slate_waiting',
        confidence: 0.99,
        reason: 'All slates',
        checkedAt: Date.now(),
        latencyMs: 80,
      });
      const allSlateRes = await httpGetRaw(`${iptvOrigin}/api/iptv/live/dazn-laliga.m3u8?platform=googletv`);
      expect(allSlateRes.status).toBe(503);
    } finally {
      dazn.channels = origTracks;
    }
  });

  it('4. Smart TV ES5 runtime scripts compile cleanly and route both Tizen and Google TV via /api/iptv/live/:channelId', () => {
    const tvFiles = ['tv-i18n.js', 'tv-player-modes.js', 'tv-player-core.js', 'tv-hub.js', 'tv-state.js', 'tv-aircast.js'];
    for (const file of tvFiles) {
      const src = fs.readFileSync(path.join(process.cwd(), 'public/tv', file), 'utf8');
      expect(() => new vm.Script(src, { filename: file })).not.toThrow();
      // Keep strict ES5 syntax compatibility for legacy Samsung Tizen Chromium
      expect(src).not.toMatch(/^\s*(?:const|let)\s+/m);
      expect(src).not.toMatch(/=>/);
    }

    const i18nSrc = fs.readFileSync(path.join(process.cwd(), 'public/tv/tv-i18n.js'), 'utf8');
    const modesSrc = fs.readFileSync(path.join(process.cwd(), 'public/tv/tv-player-modes.js'), 'utf8');

    function runTvHarness(userAgent: string, search: string) {
      const appliedStates: any[] = [];
      const storage = new Map<string, string>();
      const noop = () => {};
      const dummyEl = () => ({
        style: {},
        textContent: '',
        innerHTML: '',
        className: '',
        src: '',
        paused: true,
        readyState: 0,
        videoWidth: 0,
        pause: noop,
        removeAttribute: noop,
        load: noop,
        appendChild: noop,
        querySelector: () => null,
      });

      const sandbox: Record<string, any> = {
        window: {},
        navigator: { userAgent },
        document: {
          documentElement: { className: '' },
          getElementById: dummyEl,
          createElement: dummyEl,
          createDocumentFragment: () => ({ appendChild: noop }),
          querySelectorAll: () => [],
        },
        localStorage: {
          getItem: (k: string) => storage.get(k) ?? null,
          setItem: (k: string, v: string) => storage.set(k, String(v)),
          removeItem: (k: string) => storage.delete(k),
        },
        sessionStorage: {
          getItem: () => null,
          setItem: noop,
          removeItem: noop,
        },
        setTimeout: () => 0,
        clearTimeout: noop,
        setInterval: () => 0,
        clearInterval: noop,
        encodeURIComponent,
        decodeURIComponent,
        URL,
        liveExtractCache: {},
        tvPrewarmInFlight: {},
        activeLiveFailedTrackIdxs: {},
        activeLiveFailedHostKeys: {},
        activeLiveFilter: 'all',
        zapOsdTimer: 0,
        catalogData: { epg: {}, tdt: [] },
        videoEl: dummyEl(),
        standbyOverlay: dummyEl(),
        standbyRoomPill: dummyEl(),
        standbyTitleText: dummyEl(),
        standbySubText: dummyEl(),
        standbySpinner: dummyEl(),
        standbyChannelBadge: dummyEl(),
        standbyLogoImg: dummyEl(),
        btnStandbyRetry: dummyEl(),
        btnDockAudio: dummyEl(),
        tvZapOsd: dummyEl(),
        tvDialOsd: dummyEl(),
        tvDialOsdNum: dummyEl(),
        miniGuideDrawer: dummyEl(),
        mgChannelList: dummyEl(),
        hudTitle: dummyEl(),
        hudSub: dummyEl(),
        seriesModal: dummyEl(),
        tvT: (k: string) => k,
        escapeHtml: (s: string) => String(s || ''),
        showToast: noop,
        clearVideoWatchdog: noop,
        stopLiveStallMonitor: noop,
        destroyHls: noop,
        clearEmbedFrame: noop,
        saveLastWatchedChannel: noop,
        switchTvScreen: noop,
        hideHudImmediately: noop,
        syncPlayerDockMode: noop,
        xhrJson: noop,
        applyVideoState: (st: any) => {
          appliedStates.push(st);
        },
      };
      sandbox.window = {
        location: { search, pathname: '/tv', protocol: 'https:', host: 'tvriffan.ai.studio' },
        history: { replaceState: noop },
      };

      vm.runInNewContext(i18nSrc, sandbox);
      vm.runInNewContext(modesSrc, sandbox);

      const sampleChannel = {
        id: 'tdt-antena3',
        dial: 3,
        name: 'Antena 3',
        network: 'Atresmedia',
        quality: '1080p',
        channels: [
          { id: 'tr-1', label: 'VOD 4K', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/vod-4k/1.m3u8' },
          { id: 'tr-2', label: 'Backup', lang: 'ES', quality: '720p', sourceUrl: '/api/providers/live/shark-pro/2.m3u8' },
        ],
      };

      sandbox.playTdtChannelOnTv(sampleChannel, 0);
      const firstPlayed = appliedStates[0];
      const firstTrackIdx = sandbox.activeLiveTrackIdx;

      sandbox.playTdtChannelOnTv(sampleChannel, 1, false);
      const manualBackupTrigger = appliedStates.length;

      return {
        isTizenDevice: sandbox.isTizenDevice,
        isGoogleTvDevice: sandbox.isGoogleTvDevice,
        platformParam: sandbox.getTvChannelPlatformParam(),
        firstPlayed,
        firstTrackIdx,
        manualBackupTrigger,
      };
    }

    const tizenRes = runTvHarness(
      'Mozilla/5.0 (SMART-TV; LINUX; Tizen 7.0) AppleWebKit/537.36 (KHTML, like Gecko) Version/7.0 TV Safari/537.36',
      '?platform=tizen'
    );
    expect(tizenRes.isTizenDevice).toBe(true);
    expect(tizenRes.isGoogleTvDevice).toBe(false);
    expect(tizenRes.platformParam).toBe('tizen');
    expect(tizenRes.firstTrackIdx).toBe(-1);
    expect(tizenRes.firstPlayed.url).toBe('/api/iptv/live/tdt-antena3.m3u8?platform=tizen&abs=1');

    const googleTvRes = runTvHarness(
      'Mozilla/5.0 (Linux; Android 12; Google TV Streamer) AppleWebKit/537.36 Chrome/110.0.0.0 Safari/537.36',
      '?platform=googletv'
    );
    expect(googleTvRes.isGoogleTvDevice).toBe(true);
    expect(googleTvRes.isTizenDevice).toBe(false);
    expect(googleTvRes.platformParam).toBe('googletv');
    expect(googleTvRes.firstTrackIdx).toBe(-1);
    expect(googleTvRes.firstPlayed.url).toBe('/api/iptv/live/tdt-antena3.m3u8?platform=googletv&abs=1');
  });
});
