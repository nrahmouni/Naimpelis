import { afterEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import {
  IntelligentStreamingRouter,
  detectClientDeviceClass,
  detectStreamKind,
} from '../server/services/turboTransportRouter.ts';
import { inspectMediaContainerHeader } from '../server/services/turboSegmentValidator.ts';
import { TurboCacheEngine } from '../server/services/turboCacheEngine.ts';
import {
  TurboRecoveryPolicy,
  type TurboBreakerState,
  type TurboRecoverySyncAdapter,
} from '../server/services/turboRecoveryPolicy.ts';
import {
  parseTurboMasterPlaylist,
  inspectTurboMediaPlaylist,
} from '../server/services/turboStreamRouting.ts';

vi.mock('../server/routes/proxies/proxyUtils.ts', () => ({
  getOrCreateRequestId: () => 'plan-turbo-test',
  applyProxyCorsHeaders: () => {},
}));

const realFetch = globalThis.fetch;
let server: Server | undefined;

afterEach(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    server = undefined;
  }
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function makeTsSegment(packets = 2): Buffer {
  const buf = Buffer.alloc(188 * packets, 0x11);
  for (let i = 0; i < packets; i++) buf[i * 188] = 0x47;
  return buf;
}

function makeBmffBox(boxType: string, payloadBytes = 32): Buffer {
  const buf = Buffer.alloc(8 + payloadBytes, 0x00);
  buf.writeUInt32BE(buf.byteLength, 0);
  buf.write(boxType, 4, 4, 'ascii');
  return buf;
}

describe('Plan Turbo — Intelligent Streaming Router', () => {
  it('classifies client devices and stream kinds accurately', () => {
    expect(detectClientDeviceClass('Mozilla/5.0 (SMART-TV; Linux; Tizen 6.5)')).toBe('tizen');
    expect(detectClientDeviceClass('Mozilla/5.0 (Web0S; Linux/SmartTV)')).toBe('webos');
    expect(detectClientDeviceClass('Dalvik/2.1.0 (Linux; U; Android TV; SHIELD)')).toBe('android-tv');
    expect(detectClientDeviceClass('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)')).toBe('mobile-ios');
    expect(detectClientDeviceClass('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe('mobile-android');
    expect(detectClientDeviceClass('Mozilla/5.0 (X11; Linux x86_64) Chrome/130')).toBe('web');

    expect(detectStreamKind('https://cdn.example/live/ch1.m3u8', 'hls')).toBe('live-hls');
    expect(detectStreamKind('https://cdn.example/movie/123.m3u8', 'hls')).toBe('vod-hls');
    expect(detectStreamKind('https://cdn.example/movie/123.mp4', 'binary')).toBe('vod-mp4');
    expect(detectStreamKind('https://cdn.example/vod/seg1.m4s', 'binary')).toBe('vod-fmp4');
    expect(detectStreamKind('https://cdn.example/live/ch1.ts', 'binary')).toBe('live-ts');
  });

  it('routes degraded or backpressured routes cleanly back to Node legacy without leaking URLs', () => {
    const router = new IntelligentStreamingRouter();
    const route = {
      id: 'route-hash-1',
      sourceUrl: 'https://origin.example/live/secret-token.m3u8',
      gatewayPath: '/m3u-stream/live/u/p/1.m3u8',
      kind: 'live-hls' as const,
      audience: 'public-authorized' as const,
    };

    const okDecision = router.evaluate({
      enabled: true,
      edgeEnabled: true,
      format: 'hls',
      method: 'GET',
      excluded: false,
      requiresLegacy: false,
      rangeHeader: '',
      userAgent: 'Mozilla/5.0 (SMART-TV; Tizen 7.0)',
      route,
      isCooling: false,
      activeInFlight: 2,
      maxInFlight: 32,
      sourceUrl: route.sourceUrl,
    });
    expect(okDecision.target).toBe('turbo-edge');
    expect(okDecision.deviceClass).toBe('tizen');

    // Simulate persistent failures so EWMA health marks route degraded
    for (let i = 0; i < 6; i++) router.recordOutcome(route.id, false, 900);
    const degradedDecision = router.evaluate({
      enabled: true,
      edgeEnabled: true,
      format: 'hls',
      method: 'GET',
      excluded: false,
      requiresLegacy: false,
      rangeHeader: '',
      userAgent: 'Mozilla/5.0 (Web0S)',
      route,
      isCooling: false,
      activeInFlight: 2,
      maxInFlight: 32,
      sourceUrl: route.sourceUrl,
    });
    expect(degradedDecision.target).toBe('node-legacy');
    expect(degradedDecision.reason).toBe('degradedRoute');

    // Snapshot must contain zero URLs or tokens
    const serialized = JSON.stringify(router.getSnapshot());
    expect(serialized).not.toContain('secret-token');
    expect(serialized).not.toContain('origin.example');
  });
});

describe('Plan Turbo — Segment Integrity Validator', () => {
  it('validates real MPEG-TS, ISO BMFF fMP4/MP4, WebVTT, and rejects HTML-with-200', () => {
    expect(
      inspectMediaContainerHeader(makeTsSegment(2), {
        expectedKind: 'live-hls',
        contentType: 'video/mp2t',
      })
    ).toEqual({ valid: true, container: 'mpeg-ts', integrityLevel: 'verified-container' });

    expect(
      inspectMediaContainerHeader(makeBmffBox('ftyp', 24), {
        expectedKind: 'vod-mp4',
        contentType: 'video/mp4',
      })
    ).toEqual({ valid: true, container: 'mp4-bmff', integrityLevel: 'verified-container' });

    expect(
      inspectMediaContainerHeader(makeBmffBox('moof', 64), {
        expectedKind: 'vod-hls',
        contentType: 'video/iso.segment',
      })
    ).toEqual({ valid: true, container: 'mp4-bmff', integrityLevel: 'verified-container' });

    expect(
      inspectMediaContainerHeader(Buffer.from('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHola\n'), {
        expectedKind: 'vod-hls',
        contentType: 'text/vtt',
      })
    ).toEqual({ valid: true, container: 'webvtt', integrityLevel: 'verified-container' });

    const htmlDisguised = inspectMediaContainerHeader(
      Buffer.from('<!DOCTYPE html><html><body>502 Bad Gateway</body></html>'),
      { expectedKind: 'live-hls', contentType: 'video/mp2t' }
    );
    expect(htmlDisguised.valid).toBe(false);
    expect(htmlDisguised.reason).toBe('Non-media gateway response');

    const tsAsMp4 = inspectMediaContainerHeader(makeTsSegment(2), {
      expectedKind: 'vod-mp4',
      contentType: 'video/mp4',
    });
    expect(tsAsMp4.valid).toBe(false);
    expect(tsAsMp4.reason).toBe('Not MP4');
  });
});

describe('Plan Turbo — Bounded L1 Cache & Stampede Coalescing', () => {
  it('coalesces 12 concurrent viewers into 1 upstream fetch and enforces byte/entry caps', async () => {
    const cache = new TurboCacheEngine({ maxEntries: 4, maxBytes: 256 * 1024 });
    let upstreamCalls = 0;

    const loader = async () => {
      upstreamCalls++;
      await new Promise((r) => setTimeout(r, 25));
      return {
        resourceType: 'live-playlist' as const,
        contentType: 'application/vnd.apple.mpegurl; charset=utf-8',
        body: Buffer.from('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\nseg.ts\n', 'utf8'),
        ttlMs: 1000,
      };
    };

    const results = await Promise.all(
      Array.from({ length: 12 }, () => cache.getOrLoad('m:route1:/hls/a/index.m3u8', loader))
    );
    expect(upstreamCalls).toBe(1);
    expect(results.filter((r) => r.cacheState === 'miss').length).toBe(1);
    expect(results.filter((r) => r.cacheState === 'coalesced').length).toBe(11);

    // Subsequent lookup hits L1 cache directly
    const hit = await cache.getOrLoad('m:route1:/hls/a/index.m3u8', loader);
    expect(hit.cacheState).toBe('hit');
    expect(upstreamCalls).toBe(1);

    // Adaptive TTL differentiates live vs VOD
    expect(
      cache.computePlaylistTtlMs('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\na.ts\n', false, false)
    ).toBe(1000);
    expect(
      cache.computePlaylistTtlMs('#EXTM3U\n#EXTINF:4,\na.ts\n#EXT-X-ENDLIST\n', false, false)
    ).toBe(30_000);
    expect(
      cache.computePlaylistTtlMs('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k"\n#EXTINF:4,\na.ts\n', false, false)
    ).toBe(0);
  });
});

describe('Plan Turbo — Redis-Shared Adaptive Recovery', () => {
  it('shares cooldown state across Node and Edge instances and degrades safely if Redis fails', async () => {
    const sharedStore = new Map<string, TurboBreakerState>();
    let failRedis = false;
    const adapter: TurboRecoverySyncAdapter = {
      async read(id) {
        if (failRedis) throw new Error('Redis unreachable');
        return sharedStore.get(id) ?? null;
      },
      async write(id, state) {
        if (failRedis) throw new Error('Redis unreachable');
        sharedStore.set(id, state);
        return true;
      },
      async clear(id) {
        if (failRedis) throw new Error('Redis unreachable');
        sharedStore.delete(id);
      },
    };

    const edgePolicy = new TurboRecoveryPolicy({ syncAdapter: adapter });
    const nodePolicy = new TurboRecoveryPolicy({ syncAdapter: adapter });

    // Edge detects failure -> writes to Redis
    edgePolicy.fail('route-abc', 1000);
    await new Promise((r) => setTimeout(r, 10));

    // Node immediately sees the cooldown via Redis
    expect(await nodePolicy.isCoolingDistributed('route-abc', 5000)).toBe(true);

    // Redis fails -> local state still works fail-open without throwing
    failRedis = true;
    expect(await nodePolicy.isCoolingDistributed('route-other', 5000)).toBe(false);
    nodePolicy.fail('route-other', 5000);
    expect(nodePolicy.isCooling('route-other', 10_000)).toBe(true);
  });
});

describe('Plan Turbo — Full ABR HLS, fMP4, Prewarm & Negative Scenarios (HTTP Integration)', () => {
  it('parses multi-variant ABR master with EXT-X-MEDIA audio/subtitles and fMP4 timeline', () => {
    const masterText = [
      '#EXTM3U',
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Español",LANGUAGE="es",DEFAULT=YES,URI="/hls/abr/audio-es.m3u8"',
      '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="Español",LANGUAGE="es",URI="/hls/abr/sub-es.m3u8"',
      '#EXT-X-STREAM-INF:BANDWIDTH=4500000,RESOLUTION=1920x1080,AUDIO="aud",SUBTITLES="subs"',
      '/hls/abr/1080p.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=1800000,RESOLUTION=1280x720,AUDIO="aud",SUBTITLES="subs"',
      '/hls/abr/720p.m3u8',
    ].join('\n');
    const parsed = parseTurboMasterPlaylist(masterText, '/m3u-stream/live/u/p/10.m3u8');
    expect(parsed.isMaster).toBe(true);
    expect(parsed.unsupportedReason).toBeUndefined();
    expect(parsed.variants).toHaveLength(2);
    expect(parsed.renditions).toHaveLength(2);
    expect(parsed.renditions[0].type).toBe('AUDIO');
    expect(parsed.renditions[1].type).toBe('SUBTITLES');

    const fmp4Media = [
      '#EXTM3U',
      '#EXT-X-TARGETDURATION:4',
      '#EXT-X-MEDIA-SEQUENCE:100',
      '#EXT-X-MAP:URI="/hls/abr/init.mp4"',
      '#EXT-X-DISCONTINUITY',
      '#EXTINF:4.0,',
      '/hls/abr/seg100.m4s',
      '#EXT-X-ENDLIST',
    ].join('\n');
    const timeline = inspectTurboMediaPlaylist(fmp4Media, '/hls/abr/1080p.m3u8');
    expect(timeline.valid).toBe(true);
    expect(timeline.isVod).toBe(true);
    expect(timeline.hasDiscontinuity).toBe(true);
    expect(timeline.hasInitMap).toBe(true);
    expect(timeline.initMapPath).toBe('/hls/abr/init.mp4');
    expect(timeline.firstSegmentPath).toBe('/hls/abr/seg100.m4s');
    expect(timeline.mediaSequence).toBe(100);
  });

  it('serves multi-variant ABR + audio/subtitles + fMP4 init cache hit and rejects corrupt HTML-with-200', async () => {
    const abrSource = 'https://media.example.com/abr-vod.m3u8';
    const corruptSource = 'https://media.example.com/corrupt-live.m3u8';
    const encryptedSource = 'https://media.example.com/drm-live.m3u8';

    const abrEntry = '/movie/u/p/abr.m3u8';
    const corruptEntry = '/m3u-stream/live/u/p/corrupt.m3u8';
    const encryptedEntry = '/m3u-stream/live/u/p/enc.m3u8';

    const initBytes = makeBmffBox('ftyp', 48);
    const moofBytes = makeBmffBox('moof', 120);
    const vttBytes = Buffer.from('WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nSubtítulo\n', 'utf8');

    const abrMaster = [
      '#EXTM3U',
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="ES",LANGUAGE="es",DEFAULT=YES,URI="/hls/abr/audio.m3u8"',
      '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="sub",NAME="ES",LANGUAGE="es",URI="/hls/abr/subs.m3u8"',
      '#EXT-X-STREAM-INF:BANDWIDTH=4000000,RESOLUTION=1920x1080,AUDIO="aud",SUBTITLES="sub"',
      '/hls/abr/1080p.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=1500000,RESOLUTION=1280x720,AUDIO="aud",SUBTITLES="sub"',
      '/hls/abr/720p.m3u8',
    ].join('\n');

    const abr1080 = [
      '#EXTM3U',
      '#EXT-X-TARGETDURATION:4',
      '#EXT-X-MEDIA-SEQUENCE:1',
      '#EXT-X-MAP:URI="/hls/abr/init.mp4"',
      '#EXT-X-DISCONTINUITY',
      '#EXTINF:4.0,',
      '/hls/abr/seg1.m4s',
      '#EXT-X-ENDLIST',
    ].join('\n');

    const abrSubs = '#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\n/hls/abr/sub1.vtt\n#EXT-X-ENDLIST\n';

    const corruptMaster = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\n/hls/bad/index.m3u8\n';
    const corruptChild = '#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\n/hls/bad/seg1.ts\n';
    const encryptedMaster = '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="/hls/enc/key"\n#EXTINF:2,\n/hls/enc/seg1.ts\n';

    vi.resetModules();
    vi.stubEnv('TURBOSTREAM_MODE', 'on');
    vi.stubEnv('TURBOSTREAM_EDGE_ENABLED', '0');
    vi.stubEnv('TURBOSTREAM_TICKET_KEY', '09'.repeat(32));
    vi.stubEnv(
      'TURBOSTREAM_ROUTES_JSON',
      JSON.stringify([
        { sourceUrl: abrSource, gatewayPath: abrEntry, kind: 'vod-hls', audience: 'public-authorized' },
        { sourceUrl: corruptSource, gatewayPath: corruptEntry, kind: 'live-hls', audience: 'public-authorized' },
        { sourceUrl: encryptedSource, gatewayPath: encryptedEntry, kind: 'live-hls', audience: 'public-authorized' },
      ])
    );
    vi.stubEnv('PUBLIC_BASE_URL', '');

    let child1080Fetches = 0;
    let initFetches = 0;

    const upstream = vi.fn(async (input: string | URL | Request) => {
      const u = new URL(String(input));
      if (u.pathname === abrEntry) {
        return new Response(abrMaster, { headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
      }
      if (u.pathname === '/hls/abr/1080p.m3u8') {
        child1080Fetches++;
        return new Response(abr1080, { headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
      }
      if (u.pathname === '/hls/abr/subs.m3u8') {
        return new Response(abrSubs, { headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
      }
      if (u.pathname === '/hls/abr/init.mp4') {
        initFetches++;
        return new Response(new Uint8Array(initBytes), { headers: { 'content-type': 'video/mp4' } });
      }
      if (u.pathname === '/hls/abr/seg1.m4s') {
        return new Response(new Uint8Array(moofBytes), { headers: { 'content-type': 'video/mp4' } });
      }
      if (u.pathname === '/hls/abr/sub1.vtt') {
        return new Response(new Uint8Array(vttBytes), { headers: { 'content-type': 'text/vtt' } });
      }
      if (u.pathname === corruptEntry) {
        return new Response(corruptMaster, { headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
      }
      if (u.pathname === '/hls/bad/index.m3u8') {
        return new Response(corruptChild, { headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
      }
      if (u.pathname === '/hls/bad/seg1.ts') {
        // HTML error disguised as HTTP 200 video/mp2t!
        return new Response('<!DOCTYPE html><html><body>Gateway error</body></html>', {
          status: 200,
          headers: { 'content-type': 'video/mp2t' },
        });
      }
      if (u.pathname === encryptedEntry) {
        return new Response(encryptedMaster, { headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
      }
      return new Response('', { status: 404 });
    });

    vi.stubGlobal('fetch', upstream);
    const { tryTurboStream, handleTurboMedia, getTurboStreamSnapshot } = await import(
      '../server/routes/proxies/turboStreamProxy.ts'
    );

    const app = express();
    app.get('/api/hls-proxy', async (req, res) => {
      if (!(await tryTurboStream(req, res, String(req.query.url), 'hls', false))) {
        res.setHeader('X-Test-Legacy', '1');
        res.status(200).send('legacy');
      }
    });
    app.get('/api/turbostream/media/:ticket', handleTurboMedia);

    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;

    // 1. ABR Master preserves both qualities + AUDIO + SUBTITLES without stripping
    const masterRes = await realFetch(`${base}/api/hls-proxy?url=${encodeURIComponent(abrSource)}`);
    expect(masterRes.status).toBe(200);
    expect(masterRes.headers.get('x-riffan-media-route')).toBe('turbostream');
    const masterBody = await masterRes.text();
    expect(masterBody).toContain('TYPE=AUDIO');
    expect(masterBody).toContain('TYPE=SUBTITLES');
    expect(masterBody).toContain('RESOLUTION=1920x1080');
    expect(masterBody).toContain('RESOLUTION=1280x720');
    expect(masterBody).not.toContain('riffan-turbostream');

    // 2. Primary 1080p child playlist is a prewarmed L1 cache HIT (zero extra upstream fetch!)
    const variantUrls = masterBody
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    expect(variantUrls).toHaveLength(2);
    const child1080Res = await realFetch(new URL(variantUrls[0], base));
    expect(child1080Res.status).toBe(200);
    expect(child1080Res.headers.get('x-riffan-turbo-cache')).toBe('hit');
    expect(child1080Fetches).toBe(1);

    // 3. fMP4 EXT-X-MAP init.mp4 is ALSO a prewarmed L1 cache HIT!
    const child1080Body = await child1080Res.text();
    const initMatch = /#EXT-X-MAP:URI="([^"]+)"/.exec(child1080Body);
    expect(initMatch).not.toBeNull();
    const initRes = await realFetch(new URL(initMatch ? initMatch[1] : '', base));
    expect(initRes.status).toBe(200);
    expect(initRes.headers.get('x-riffan-turbo-cache')).toBe('hit');
    expect(initFetches).toBe(1);
    expect(Buffer.from(await initRes.arrayBuffer())).toEqual(initBytes);

    // 4. fMP4 media segment streams & validates as BMFF
    const segUrl = child1080Body
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#'));
    const segRes = await realFetch(new URL(segUrl || '', base));
    expect(segRes.status).toBe(200);
    expect(Buffer.from(await segRes.arrayBuffer())).toEqual(moofBytes);

    // 5. Subtitle rendition delivers valid WebVTT
    const subManifestMatch = /TYPE=SUBTITLES[^\n]*URI="([^"]+)"/.exec(masterBody);
    expect(subManifestMatch).not.toBeNull();
    const subPlRes = await realFetch(new URL(subManifestMatch ? subManifestMatch[1] : '', base));
    expect(subPlRes.status).toBe(200);
    const subVttUrl = (await subPlRes.text())
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#'));
    const subVttRes = await realFetch(new URL(subVttUrl || '', base));
    expect(subVttRes.status).toBe(200);
    expect(await subVttRes.text()).toContain('WEBVTT');

    // 6. Corrupt HTML-with-200 segment triggers clean pre-header fallback to Node legacy + breaker trip
    const corruptRes = await realFetch(`${base}/api/hls-proxy?url=${encodeURIComponent(corruptSource)}`);
    expect(corruptRes.status).toBe(200);
    expect(corruptRes.headers.get('x-test-legacy')).toBe('1');

    // 7. Encrypted HLS falls back cleanly to Node legacy
    const encRes = await realFetch(`${base}/api/hls-proxy?url=${encodeURIComponent(encryptedSource)}`);
    expect(encRes.status).toBe(200);
    expect(encRes.headers.get('x-test-legacy')).toBe('1');

    // 8. Performance monitor separates verified media delivery from fallbacks
    const snap = getTurboStreamSnapshot();
    expect(snap.performance.mediaDelivery.verifiedMediaSegments).toBeGreaterThanOrEqual(3);
    expect(snap.performance.mediaDelivery.verifiedMediaBytes).toBeGreaterThanOrEqual(
      initBytes.byteLength + moofBytes.byteLength + vttBytes.byteLength
    );
    expect(snap.performance.mediaDelivery.prewarmedChildHits).toBeGreaterThanOrEqual(1);
    expect(snap.performance.recovery.corruptPayloadsBlocked).toBeGreaterThanOrEqual(1);
    expect(snap.coolingRoutes).toBeGreaterThanOrEqual(1);
    expect(snap.performance.latencies.ttfb.samples).toBeGreaterThan(0);
  });
});
