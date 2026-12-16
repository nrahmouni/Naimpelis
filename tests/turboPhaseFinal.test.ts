import { describe, expect, it, vi, afterEach } from 'vitest';
import express from 'express';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  inspectMediaContainerHeader,
  parseSingleByteRange,
  parseContentRangeHeader,
  parseStrictContentLength,
  validateRangeAndLengthResponse,
} from '../server/services/turboSegmentValidator.ts';
import { TurboCacheEngine } from '../server/services/turboCacheEngine.ts';
import { TurboRecoveryPolicy, shouldPenalizeTurboFailure } from '../server/services/turboRecoveryPolicy.ts';
import { IntelligentStreamingRouter } from '../server/services/turboTransportRouter.ts';
import {
  computeTurboRecoveryStartSec,
  extractTurboErrorDetails,
  hasTurboBypassParam,
  isTurboEdgeMediaUrl,
  shouldTriggerTurboMidstreamFallback,
  withTurboBypassParam,
} from '../src/components/player/turboPlaybackRecovery.ts';

function makeTsBuffer(packets = 8): Buffer {
  const buf = Buffer.alloc(packets * 188, 0x11);
  for (let i = 0; i < packets; i++) buf[i * 188] = 0x47;
  return buf;
}

function makeBmff(type: string, totalBytes = 1024): Buffer {
  const buf = Buffer.alloc(Math.max(16, totalBytes), 0x02);
  buf.writeUInt32BE(buf.byteLength, 0);
  buf.write(type, 4, 4, 'ascii');
  return buf;
}

describe('Plan Turbo Fase Final — Strict HTTP Range, Integrity & Truncation', () => {
  it('parses closed, open, and suffix single byte ranges and rejects malformed/multi ranges', () => {
    expect(parseSingleByteRange('bytes=0-15')).toEqual({ valid: true, kind: 'closed', start: 0, end: 15 });
    expect(parseSingleByteRange('bytes=1024-')).toEqual({ valid: true, kind: 'open', start: 1024 });
    expect(parseSingleByteRange('bytes=-512')).toEqual({ valid: true, kind: 'suffix', suffixLength: 512 });
    expect(parseSingleByteRange('bytes=20-10').valid).toBe(false);
    expect(parseSingleByteRange('bytes=-0').valid).toBe(false);
    expect(parseSingleByteRange('bytes=0-10,20-30').valid).toBe(false);
    expect(parseSingleByteRange('items=0-10').valid).toBe(false);
  });

  it('validates Content-Range & Content-Length matching on 206 and handles 416 cleanly', () => {
    const reqClosed = parseSingleByteRange('bytes=100-199');
    expect(reqClosed.valid).toBe(true);

    expect(
      validateRangeAndLengthResponse({
        status: 206,
        requestedRange: reqClosed,
        contentRangeHeader: 'bytes 100-199/1000',
        contentLengthHeader: '100',
      })
    ).toEqual({
      valid: true,
      expectedLength: 100,
      parsedContentRange: {
        start: 100,
        end: 199,
        total: 1000,
        expectedLength: 100,
      },
    });

    // Mismatched Content-Range start/end
    const mismatch = validateRangeAndLengthResponse({
      status: 206,
      requestedRange: reqClosed,
      contentRangeHeader: 'bytes 0-99/1000',
      contentLengthHeader: '100',
    });
    expect(mismatch.valid).toBe(false);

    // Mismatched Content-Length
    const wrongLen = validateRangeAndLengthResponse({
      status: 206,
      requestedRange: reqClosed,
      contentRangeHeader: 'bytes 100-199/1000',
      contentLengthHeader: '50',
    });
    expect(wrongLen.valid).toBe(false);

    // Open range bytes=900- against total 1000 -> must be 900-999/1000 (100 bytes)
    const reqOpen = parseSingleByteRange('bytes=900-');
    expect(
      validateRangeAndLengthResponse({
        status: 206,
        requestedRange: reqOpen,
        contentRangeHeader: 'bytes 900-999/1000',
        contentLengthHeader: '100',
      }).valid
    ).toBe(true);

    // Suffix range bytes=-250 against total 1000 -> must be 750-999/1000
    const reqSuffix = parseSingleByteRange('bytes=-250');
    expect(
      validateRangeAndLengthResponse({
        status: 206,
        requestedRange: reqSuffix,
        contentRangeHeader: 'bytes 750-999/1000',
        contentLengthHeader: '250',
      }).valid
    ).toBe(true);

    // 416 Range Not Satisfiable
    const r416 = validateRangeAndLengthResponse({
      status: 416,
      requestedRange: reqClosed,
      contentRangeHeader: 'bytes */1000',
      contentLengthHeader: '0',
    });
    expect(r416.valid).toBe(true);
    expect(r416.expectedLength).toBe(0);
    expect(parseContentRangeHeader('bytes 0-99/1000')).toEqual({
      start: 0,
      end: 99,
      total: 1000,
      expectedLength: 100,
    });
    expect(parseStrictContentLength('1024')).toBe(1024);
    expect(parseStrictContentLength('1024abc')).toBeNull();
  });

  it('distinguishes verified-container from unverified-partial-range and never accepts 1-byte full TS', () => {
    const fullTs = inspectMediaContainerHeader(makeTsBuffer(4), {
      expectedKind: 'live-hls',
      contentType: 'video/mp2t',
    });
    expect(fullTs.valid).toBe(true);
    expect(fullTs.integrityLevel).toBe('verified-container');

    const oneByteTs = inspectMediaContainerHeader(Buffer.from([0x47]), {
      expectedKind: 'live-hls',
      contentType: 'video/mp2t',
    });
    expect(oneByteTs.valid).toBe(false);
    expect(oneByteTs.integrityLevel).toBe('invalid');

    const byte0BmffRange = inspectMediaContainerHeader(makeBmff('ftyp', 16), {
      expectedKind: 'vod-mp4',
      contentType: 'video/mp4',
      isPartialRange: true,
      rangeStart: 0,
    });
    expect(byte0BmffRange.valid).toBe(true);
    expect(byte0BmffRange.integrityLevel).toBe('verified-container');

    // Mid-file seek range (e.g. bytes=4096-8191): valid binary slice, explicitly unverified-partial-range
    const midFileSlice = inspectMediaContainerHeader(Buffer.from([0xde, 0xad, 0xbe, 0xef, 0x01, 0x02]), {
      expectedKind: 'vod-mp4',
      contentType: 'video/mp4',
      isPartialRange: true,
      rangeStart: 4096,
    });
    expect(midFileSlice.valid).toBe(true);
    expect(midFileSlice.integrityLevel).toBe('unverified-partial-range');

    // HTML error masquerading as 206 partial slice is still blocked
    const htmlPartial = inspectMediaContainerHeader(Buffer.from('<!doctype html><html>502</html>'), {
      expectedKind: 'vod-mp4',
      contentType: 'video/mp4',
      isPartialRange: true,
      rangeStart: 4096,
    });
    expect(htmlPartial.valid).toBe(false);
    expect(htmlPartial.integrityLevel).toBe('invalid');
  });
});

describe('Plan Turbo Fase Final — Cache Engine (Expiry, Orphan Abort, Memory Cap)', () => {
  it('aligns cached playlist TTL with sealed ticket expiration', () => {
    const cache = new TurboCacheEngine();
    const now = 1_700_000_000_000;
    // Ticket expires in 70s; safety margin is 60s -> max TTL must be <= 10s
    const ttl = cache.computePlaylistTtlMs('#EXTM3U\n#EXT-X-ENDLIST\n', false, true, now + 70_000, now);
    expect(ttl).toBeLessThanOrEqual(10_000);
    expect(ttl).toBeGreaterThan(0);

    // Ticket expires inside safety margin -> TTL 0 (never cache)
    const zeroTtl = cache.computePlaylistTtlMs('#EXTM3U\n#EXT-X-ENDLIST\n', false, true, now + 30_000, now);
    expect(zeroTtl).toBe(0);
  });

  it('aborts orphan upstream loader when all coalesced waiters cancel, and preserves it when 1 waiter remains', async () => {
    const cache = new TurboCacheEngine();
    let leaderAborted = false;
    const c1 = new AbortController();
    const c2 = new AbortController();

    const p1 = cache.getOrLoad(
      'orphan-key',
      async (leaderSignal) => {
        leaderSignal.addEventListener('abort', () => {
          leaderAborted = true;
        });
        await delay(80);
        return { resourceType: 'live-playlist', contentType: 'application/vnd.apple.mpegurl', body: Buffer.from('#EXTM3U\n') };
      },
      { signal: c1.signal }
    );
    const p2 = cache.getOrLoad(
      'orphan-key',
      async () => ({ resourceType: 'live-playlist', contentType: 'application/vnd.apple.mpegurl', body: Buffer.from('#EXTM3U\n') }),
      { signal: c2.signal }
    );

    c1.abort();
    await expect(p1).rejects.toThrow('Closed');
    // Leader must stay alive for waiter 2
    expect(leaderAborted).toBe(false);
    const res2 = await p2;
    expect(res2.cacheState).toBe('coalesced');
    expect(res2.entry.body.toString('utf8')).toBe('#EXTM3U\n');

    // Now abort ALL waiters on a fresh key -> leader must abort immediately
    const c3 = new AbortController();
    const c4 = new AbortController();
    let allAborted = false;
    const p3 = cache.getOrLoad(
      'orphan-key-2',
      async (leaderSignal) => {
        await new Promise<void>((_resolve, reject) => {
          leaderSignal.addEventListener('abort', () => {
            allAborted = true;
            reject(new Error('Aborted'));
          });
        });
        return { resourceType: 'live-playlist', contentType: 'application/vnd.apple.mpegurl', body: Buffer.from('#EXTM3U\n') };
      },
      { signal: c3.signal }
    );
    const p4 = cache.getOrLoad(
      'orphan-key-2',
      async () => ({ resourceType: 'live-playlist', contentType: 'application/vnd.apple.mpegurl', body: Buffer.from('#EXTM3U\n') }),
      { signal: c4.signal }
    );
    c3.abort();
    c4.abort();
    await expect(p3).rejects.toThrow('Closed');
    await expect(p4).rejects.toThrow('Closed');
    expect(allAborted).toBe(true);
    expect(cache.getStats().abortedOrphanLoads).toBe(1);
  });

  it('enforces strict memory ceiling across heavy writes', () => {
    const cache = new TurboCacheEngine({ maxBytes: 256 * 1024, maxEntries: 32, maxSingleEntryBytes: 64 * 1024 });
    for (let i = 0; i < 40; i++) {
      cache.set(`k-${i}`, {
        resourceType: 'init-segment',
        contentType: 'video/mp4',
        body: Buffer.alloc(32 * 1024, i),
        ttlMs: 30_000,
      });
      expect(cache.getStats().bytesUsed).toBeLessThanOrEqual(256 * 1024);
    }
    expect(cache.getStats().evictions).toBeGreaterThan(0);
  });
});

describe('Plan Turbo Fase Final — Atomic Redis Breaker, Router HEAD & Player Recovery', () => {
  it('uses tripAtomic when available, times out slow Redis fail-open, and does not penalize 416', async () => {
    const tripAtomic = vi.fn(async () => ({ count: 2, until: Date.now() + 60_000, lastFailure: Date.now() }));
    const slowRead = vi.fn(async () => {
      await delay(300);
      return { count: 1, until: Date.now() + 30_000, lastFailure: Date.now() };
    });

    const policy = new TurboRecoveryPolicy({
      syncAdapter: {
        read: slowRead,
        write: vi.fn(async () => true),
        clear: vi.fn(async () => {}),
        tripAtomic,
      },
    });

    const t0 = performance.now();
    const cooling = await policy.isCoolingDistributed('route-slow');
    const elapsed = performance.now() - t0;
    expect(cooling).toBe(false); // fail-open when Redis stalls past 120ms budget
    expect(elapsed).toBeLessThan(260);

    policy.fail('route-atomic');
    await delay(20);
    expect(tripAtomic).toHaveBeenCalledTimes(1);
    expect(policy.isCooling('route-atomic')).toBe(true);

    expect(shouldPenalizeTurboFailure(new Error('Range not satisfiable'), false)).toBe(false);
    expect(shouldPenalizeTurboFailure(new Error('Gateway HTTP 502'), false)).toBe(true);
  });

  it('allows HEAD on binary vod-mp4/live-ts routes and excludes HEAD on hls', () => {
    const router = new IntelligentStreamingRouter();
    const mp4Head = router.evaluate({
      enabled: true,
      edgeEnabled: true,
      format: 'binary',
      method: 'HEAD',
      excluded: false,
      requiresLegacy: false,
      rangeHeader: '',
      userAgent: 'Mozilla/5.0',
      route: {
        id: 'r-mp4',
        sourceUrl: 'https://media.example.com/film.mp4',
        gatewayPath: '/movie/u/p/film.mp4',
        kind: 'vod-mp4',
        audience: 'public-authorized',
      },
      isCooling: false,
      activeInFlight: 0,
      maxInFlight: 48,
      sourceUrl: 'https://media.example.com/film.mp4',
    });
    expect(mp4Head.target).toBe('turbo-edge');

    const hlsHead = router.evaluate({
      enabled: true,
      edgeEnabled: true,
      format: 'hls',
      method: 'HEAD',
      excluded: false,
      requiresLegacy: false,
      rangeHeader: '',
      userAgent: 'Mozilla/5.0',
      route: {
        id: 'r-hls',
        sourceUrl: 'https://media.example.com/live.m3u8',
        gatewayPath: '/m3u-stream/live/u/p/1.m3u8',
        kind: 'live-hls',
        audience: 'public-authorized',
      },
      isCooling: false,
      activeInFlight: 0,
      maxInFlight: 48,
      sourceUrl: 'https://media.example.com/live.m3u8',
    });
    expect(hlsHead.target).toBe('node-legacy');
  });

  it('triggers single-shot mid-stream Turbo Edge recovery preserving VOD minute and live edge without loops', () => {
    expect(isTurboEdgeMediaUrl('https://riffantv.duckdns.org/api/turbostream/media/abc')).toBe(true);
    expect(isTurboEdgeMediaUrl('/api/hls-proxy?url=https://x.test/a.m3u8')).toBe(false);

    const bypassed = withTurboBypassParam('/api/hls-proxy?url=https%3A%2F%2Fx.test%2Fa.m3u8#sec');
    expect(bypassed).toBe('/api/hls-proxy?url=https%3A%2F%2Fx.test%2Fa.m3u8&turbo_bypass=1#sec');
    expect(withTurboBypassParam(bypassed)).toBe(bypassed);
    expect(hasTurboBypassParam(bypassed)).toBe(true);

    const details = extractTurboErrorDetails({
      response: { code: 502, url: 'https://riffantv.duckdns.org/api/turbostream/media/ticket123' },
      networkDetails: {
        getResponseHeader: (h: string) => (h === 'X-Riffan-Turbo-Recovery' ? 'fallback-required' : null),
      },
    });
    expect(details.isTurboUrl).toBe(true);
    expect(details.recoveryHeader).toBe('fallback-required');

    expect(
      shouldTriggerTurboMidstreamFallback({
        errorUrl: details.errorUrl,
        responseCode: 502,
        recoveryHeader: details.recoveryHeader,
        fatal: false,
        errorType: 'networkError',
        errorDetail: 'fragLoadError',
        alreadyBypassed: false,
        activeSourceUrl: '/api/hls-proxy?url=https%3A%2F%2Fx.test%2Fa.m3u8',
      })
    ).toBe(true);

    // Loop prevention when already bypassed
    expect(
      shouldTriggerTurboMidstreamFallback({
        errorUrl: details.errorUrl,
        responseCode: 502,
        recoveryHeader: details.recoveryHeader,
        fatal: true,
        errorType: 'networkError',
        errorDetail: 'fragLoadError',
        alreadyBypassed: true,
        activeSourceUrl: '/api/hls-proxy?url=https%3A%2F%2Fx.test%2Fa.m3u8',
      })
    ).toBe(false);

    // VOD preserves playback minute; Live reconnects to live edge (-1)
    expect(computeTurboRecoveryStartSec(false, 1234.7, 900)).toBe(1234);
    expect(computeTurboRecoveryStartSec(false, 0, 455.9)).toBe(455);
    expect(computeTurboRecoveryStartSec(true, 1234.7, 900)).toBe(-1);
  });

  it('keeps Smart TV player core ES5-compatible and removes active hardcoded secrets from server config/data', () => {
    const tvCore = fs.readFileSync(path.resolve('public/tv/tv-player-core.js'), 'utf8');
    expect(tvCore).toContain('function tvIsTurboEdgeFailure');
    expect(tvCore).toContain('function tvAppendTurboBypass');
    expect(tvCore).toContain('function clearTvHlsRetryTimer');
    expect(tvCore).toContain("videoEl.removeAttribute('src')");
    expect(() => new Function(tvCore)).not.toThrow();

    const envFile = fs.readFileSync(path.resolve('server/config/env.ts'), 'utf8');
    expect(envFile).not.toContain('90b2cae8d7161e8ba0f3836240d7d352');

    const menaFile = fs.readFileSync(path.resolve('server/data/internationalMenaChannels.ts'), 'utf8');
    const docFile = fs.readFileSync(path.resolve('server/data/internationalDocAndUsChannels.ts'), 'utf8');
    expect(menaFile).not.toContain('xurvani.cfd');
    expect(docFile).not.toContain('xurvani.cfd');
  });
});

describe('Plan Turbo Fase Final — Integration & 1/5/10/25/50 Concurrent Clients Stress Test', () => {
  let appServer: Server | null = null;
  let gatewayServer: Server | null = null;
  let closePoolFn: (() => Promise<void>) | null = null;

  afterEach(async () => {
    if (closePoolFn) {
      await closePoolFn();
      closePoolFn = null;
    }
    if (appServer) {
      appServer.closeAllConnections();
      await new Promise<void>((r) => appServer?.close(() => r()));
      appServer = null;
    }
    if (gatewayServer) {
      gatewayServer.closeAllConnections();
      await new Promise<void>((r) => gatewayServer?.close(() => r()));
      gatewayServer = null;
    }
  });

  it('passes commit e5ec7aea truncated init guard, strict 206/416, mid-stream 502 recovery, and 1..50 concurrent clients', async () => {
    vi.resetModules();

    const tsBytes = makeTsBuffer(16);
    const validInit = makeBmff('ftyp', 1024);
    const oversizedInit = makeBmff('ftyp', 600 * 1024); // > 512 KiB probe sample ceiling -> never partially cached
    const moofBytes = makeBmff('moof', 8192);
    const mp4Full = Buffer.concat([makeBmff('ftyp', 512), makeBmff('moov', 512), Buffer.alloc(4096, 0x33)]);

    let gatewayChildCalls = 0;
    let initCalls = 0;
    let serveOversizedInit = true;
    let forceMidstream502 = false;

    const gwApp = express();
    gwApp.get('/m3u-stream/live/u/p/1.m3u8', (_req, res) => {
      res.type('application/vnd.apple.mpegurl').send('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=3000000\n/hls/live/ch1.m3u8\n');
    });
    gwApp.get('/hls/live/ch1.m3u8', async (_req, res) => {
      gatewayChildCalls++;
      await delay(5);
      res.type('application/vnd.apple.mpegurl').send('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXT-X-MEDIA-SEQUENCE:10\n#EXTINF:4,\n/hls/live/seg10.ts\n');
    });
    gwApp.get('/hls/live/seg10.ts', (_req, res) => {
      if (forceMidstream502) {
        res.status(502).send('upstream down');
        return;
      }
      res.type('video/mp2t').send(tsBytes);
    });

    // VOD with oversized init.mp4 (>512 KiB sample) -> commit e5ec7aea guarantees partial sample is NEVER cached!
    gwApp.get('/movie/u/p/vod.m3u8', (_req, res) => {
      res.type('application/vnd.apple.mpegurl').send(
        '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="ES",LANGUAGE="es",DEFAULT=YES,URI="/hls/vod/aud.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=5000000,AUDIO="a"\n/hls/vod/1080p.m3u8\n'
      );
    });
    gwApp.get('/hls/vod/1080p.m3u8', (_req, res) => {
      res.type('application/vnd.apple.mpegurl').send(
        '#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXT-X-MAP:URI="/hls/vod/init.mp4"\n#EXTINF:4,\n/hls/vod/seg1.m4s\n#EXT-X-ENDLIST\n'
      );
    });
    gwApp.get('/hls/vod/init.mp4', (_req, res) => {
      initCalls++;
      res.type('video/mp4').send(serveOversizedInit ? oversizedInit : validInit);
    });
    gwApp.get('/hls/vod/seg1.m4s', (_req, res) => {
      res.type('video/mp4').send(moofBytes);
    });

    // MP4 binary with Range 206 + 416 + HEAD support
    gwApp.head('/movie/u/p/film.mp4', (_req, res) => {
      res.status(200);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(mp4Full.byteLength));
      res.setHeader('Accept-Ranges', 'bytes');
      res.end();
    });
    gwApp.get('/movie/u/p/film.mp4', (req, res) => {
      const range = req.headers.range;
      if (!range) {
        res.type('video/mp4').send(mp4Full);
        return;
      }
      const parsed = parseSingleByteRange(String(range));
      if (!parsed.valid) {
        res.status(416).setHeader('Content-Range', `bytes */${mp4Full.byteLength}`).end();
        return;
      }
      let start = 0;
      let end = mp4Full.byteLength - 1;
      if (parsed.kind === 'closed') {
        start = parsed.start;
        end = Math.min(parsed.end, mp4Full.byteLength - 1);
      } else if (parsed.kind === 'open') {
        start = parsed.start;
      } else {
        start = Math.max(0, mp4Full.byteLength - parsed.suffixLength);
      }
      if (start >= mp4Full.byteLength || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${mp4Full.byteLength}`).end();
        return;
      }
      const slice = mp4Full.subarray(start, end + 1);
      res.status(206);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Range', `bytes ${start}-${end}/${mp4Full.byteLength}`);
      res.setHeader('Content-Length', String(slice.byteLength));
      res.end(slice);
    });

    gatewayServer = await new Promise<Server>((resolve) => {
      const s = gwApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    const gwPort = (gatewayServer.address() as AddressInfo).port;

    const liveSource = 'https://media.example.com/live/ch1.m3u8';
    const vodSource = 'https://media.example.com/vod/abr.m3u8';
    const mp4Source = 'https://media.example.com/vod/film.mp4';

    process.env.TURBOSTREAM_BENCHMARK_LOCAL = '1';
    process.env.TURBOSTREAM_LOCAL_BENCHMARK_GATEWAY = `http://127.0.0.1:${gwPort}`;
    process.env.TURBOSTREAM_MODE = 'on';
    process.env.TURBOSTREAM_EDGE_ENABLED = '1';
    process.env.TURBOSTREAM_MAX_IN_FLIGHT = '64';
    process.env.TURBOSTREAM_TICKET_KEY = 'cc'.repeat(32);
    process.env.TURBOSTREAM_ROUTES_JSON = JSON.stringify([
      { sourceUrl: liveSource, gatewayPath: '/m3u-stream/live/u/p/1.m3u8', kind: 'live-hls', audience: 'public-authorized' },
      { sourceUrl: vodSource, gatewayPath: '/movie/u/p/vod.m3u8', kind: 'vod-hls', audience: 'public-authorized' },
      { sourceUrl: mp4Source, gatewayPath: '/movie/u/p/film.mp4', kind: 'vod-mp4', audience: 'public-authorized' },
    ]);
    process.env.PUBLIC_BASE_URL = '';

    const { tryTurboStream, handleTurboMedia, getTurboStreamSnapshot, closeTurboGatewayPool } = await import(
      '../server/routes/proxies/turboStreamProxy.ts'
    );
    closePoolFn = closeTurboGatewayPool;

    const app = express();
    app.get('/api/hls-proxy', async (req, res) => {
      const url = String(req.query.url || '');
      if (await tryTurboStream(req, res, url, 'hls', false)) return;
      res.setHeader('X-Legacy-Fallback', '1');
      res.type('application/vnd.apple.mpegurl').send('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\n/legacy/seg.ts\n');
    });
    app.get('/legacy/seg.ts', (_req, res) => {
      res.setHeader('X-Legacy-Fallback', '1');
      res.type('video/mp2t').send(tsBytes);
    });
    app.all('/api/ts-proxy', async (req, res) => {
      const url = String(req.query.url || '');
      if (await tryTurboStream(req, res, url, 'binary', false)) return;
      res.setHeader('X-Legacy-Fallback', '1');
      res.type('video/mp4').send(mp4Full);
    });
    app.all('/api/turbostream/media/:ticket', (req, res) => {
      res.setHeader('X-Riffan-Turbo-Edge', '1');
      void handleTurboMedia(req, res);
    });

    appServer = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${(appServer.address() as AddressInfo).port}`;

    // 1. Commit e5ec7aea regression: oversized init segment (>512 KiB sample) is NEVER cached in truncated form!
    const vodMasterRes = await fetch(`${baseUrl}/api/hls-proxy?url=${encodeURIComponent(vodSource)}`);
    expect(vodMasterRes.status).toBe(200);
    const vodMasterText = await vodMasterRes.text();
    const vodChildUri = vodMasterText.split('\n').find((l) => l.startsWith('/api/turbostream/media/')) || '';
    const vodChildRes = await fetch(`${baseUrl}${vodChildUri}`);
    const vodChildText = await vodChildRes.text();
    const initMatch = /#EXT-X-MAP:URI="([^"]+)"/.exec(vodChildText);
    expect(initMatch).not.toBeNull();
    const initCallsAfterQualify = initCalls;
    const initRes = await fetch(`${baseUrl}${initMatch ? initMatch[1] : ''}`);
    expect(initRes.status).toBe(200);
    // Must stream full 600 KiB from gateway (not a truncated 64/512 KiB cached probe!)
    expect(initCalls).toBeGreaterThan(initCallsAfterQualify);
    expect((await initRes.arrayBuffer()).byteLength).toBe(oversizedInit.byteLength);
    serveOversizedInit = false;

    // 2. MP4 HEAD + strict Range 206 (byte 0 verified vs mid-file unverified-partial-range) + 416
    const headRes = await fetch(`${baseUrl}/api/ts-proxy?url=${encodeURIComponent(mp4Source)}`, { method: 'HEAD' });
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get('x-riffan-media-route')).toBe('turbostream');

    const r0 = await fetch(`${baseUrl}/api/ts-proxy?url=${encodeURIComponent(mp4Source)}`, {
      headers: { Range: 'bytes=0-63' },
    });
    expect(r0.status).toBe(206);
    expect(r0.headers.get('x-riffan-turbo-integrity')).toBe('verified-container');
    expect((await r0.arrayBuffer()).byteLength).toBe(64);

    const rMid = await fetch(`${baseUrl}/api/ts-proxy?url=${encodeURIComponent(mp4Source)}`, {
      headers: { Range: 'bytes=1024-2047' },
    });
    expect(rMid.status).toBe(206);
    expect(rMid.headers.get('x-riffan-turbo-integrity')).toBe('unverified-partial-range');
    expect((await rMid.arrayBuffer()).byteLength).toBe(1024);

    const r416 = await fetch(`${baseUrl}/api/ts-proxy?url=${encodeURIComponent(mp4Source)}`, {
      headers: { Range: 'bytes=99999-100000' },
    });
    expect(r416.status).toBe(416);

    // 3. Invalid/expired ticket -> 404
    const badTicket = await fetch(`${baseUrl}/api/turbostream/media/not-a-valid-ticket`);
    expect(badTicket.status).toBe(404);

    // 4. Stress waves: 1, 5, 10, 25, 50 simultaneous clients
    const waves = [1, 5, 10, 25, 50];
    const beforeStressChildCalls = gatewayChildCalls;
    let totalSegmentsVerified = 0;

    for (const concurrency of waves) {
      const results = await Promise.all(
        Array.from({ length: concurrency }, async () => {
          const master = await fetch(`${baseUrl}/api/hls-proxy?url=${encodeURIComponent(liveSource)}`);
          if (!master.ok) throw new Error(`Master ${master.status}`);
          const masterTxt = await master.text();
          const childUri = masterTxt.split('\n').find((l) => l.startsWith('/api/turbostream/media/')) || '';
          const child = await fetch(`${baseUrl}${childUri}`);
          if (!child.ok) throw new Error(`Child ${child.status}`);
          const childTxt = await child.text();
          const segUri = childTxt.split('\n').find((l) => l.startsWith('/api/turbostream/media/')) || '';
          const seg = await fetch(`${baseUrl}${segUri}`);
          if (!seg.ok) throw new Error(`Seg ${seg.status}`);
          const integrity = seg.headers.get('x-riffan-turbo-integrity');
          const buf = Buffer.from(await seg.arrayBuffer());
          return { valid: buf.byteLength === tsBytes.byteLength && buf[0] === 0x47, integrity, segUri };
        })
      );
      expect(results.every((r) => r.valid && r.integrity === 'verified-container')).toBe(true);
      totalSegmentsVerified += results.length;
    }

    expect(totalSegmentsVerified).toBe(1 + 5 + 10 + 25 + 50);
    // Stampede coalescing + L1 cache kept child playlist upstream fetches far below 91 clients
    expect(gatewayChildCalls - beforeStressChildCalls).toBeLessThan(15);

    // 5. Mid-stream 502 failure emits X-Riffan-Turbo-Recovery and client cleanly recovers via turbo_bypass=1
    const liveMaster = await fetch(`${baseUrl}/api/hls-proxy?url=${encodeURIComponent(liveSource)}`);
    const liveMasterTxt = await liveMaster.text();
    const liveChildUri = liveMasterTxt.split('\n').find((l) => l.startsWith('/api/turbostream/media/')) || '';
    const liveChildRes = await fetch(`${baseUrl}${liveChildUri}`);
    const liveChildTxt = await liveChildRes.text();
    const liveSegUri = liveChildTxt.split('\n').find((l) => l.startsWith('/api/turbostream/media/')) || '';

    forceMidstream502 = true;
    const failedSeg = await fetch(`${baseUrl}${liveSegUri}`);
    expect(failedSeg.status).toBe(502);
    expect(failedSeg.headers.get('x-riffan-turbo-recovery')).toBe('fallback-required');

    // Player executes controlled bypass restart onto original Node proxy
    const legacyRecovered = await fetch(`${baseUrl}${withTurboBypassParam(`/api/hls-proxy?url=${encodeURIComponent(liveSource)}`)}`);
    expect(legacyRecovered.status).toBe(200);
    expect(legacyRecovered.headers.get('x-legacy-fallback')).toBe('1');

    // Zero leaked active transfers & bounded cache ceiling
    const snap = getTurboStreamSnapshot();
    expect(snap.active).toBe(0);
    expect(snap.cache.bytesUsed).toBeLessThanOrEqual(snap.cache.maxBytes);
    expect(snap.performance.mediaDelivery.partialRangeSegments).toBeGreaterThanOrEqual(1);
    expect(snap.performance.mediaDelivery.verifiedMediaSegments).toBeGreaterThanOrEqual(totalSegmentsVerified);
  }, 20_000);
});
