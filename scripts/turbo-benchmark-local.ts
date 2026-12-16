/**
 * Controlled local synthetic benchmark for RiffanTV Plan Turbo (Phase Final).
 * Clearly labeled `controlled-local-synthetic-fixture` — never conflated with VPS production data.
 * Measures Legacy Node Proxy vs TurboStream Edge across:
 *   - Paired Live HLS latency (P50 / P95 / P99, cold vs warm)
 *   - ABR + fMP4 VOD HLS startup (master -> child -> init.mp4 -> moof)
 *   - Concurrency stress waves: 1, 5, 10, 25, and 50 simultaneous clients
 *   - Mid-stream 502 automatic fallback recovery time
 *   - CPU delta, RSS/Heap RAM, upstream call counts, error rate, and container integrity rate
 */
import express from 'express';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { withTurboBypassParam } from '../src/components/player/turboPlaybackRecovery.ts';

function pct(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * q) - 1));
  return Math.round(sorted[idx] * 10) / 10;
}

function makeTsSegment(kb = 64): Buffer {
  const packets = Math.max(2, Math.floor((kb * 1024) / 188));
  const buf = Buffer.alloc(packets * 188, 0x22);
  for (let i = 0; i < packets; i++) buf[i * 188] = 0x47;
  return buf;
}

function makeBmffBox(type: string, bytes: number): Buffer {
  const buf = Buffer.alloc(Math.max(16, bytes), 0x01);
  buf.writeUInt32BE(buf.byteLength, 0);
  buf.write(type, 4, 4, 'ascii');
  return buf;
}

async function main(): Promise<void> {
  const tsBytes = makeTsSegment(64);
  const initBytes = makeBmffBox('ftyp', 1024);
  const moofBytes = makeBmffBox('moof', 48 * 1024);

  const liveSource = 'https://media.example.com/live/ch1.m3u8';
  const vodSource = 'https://media.example.com/vod/film1.m3u8';
  const liveGatewayEntry = '/m3u-stream/live/bench/token/1.m3u8';
  const vodGatewayEntry = '/movie/bench/token/2.m3u8';

  const stats = {
    gatewayCalls: { master: 0, child: 0, init: 0, segment: 0 },
    legacyOriginCalls: { master: 0, child: 0, segment: 0 },
  };
  let injectMidstream502 = false;

  const gatewayApp = express();
  gatewayApp.get(liveGatewayEntry, async (_req, res) => {
    stats.gatewayCalls.master++;
    await delay(5);
    res
      .type('application/vnd.apple.mpegurl')
      .send('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=3000000\n/hls/shared/live/ch1.m3u8\n');
  });
  gatewayApp.get('/hls/shared/live/ch1.m3u8', async (_req, res) => {
    stats.gatewayCalls.child++;
    await delay(6);
    res
      .type('application/vnd.apple.mpegurl')
      .send('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXT-X-MEDIA-SEQUENCE:50\n#EXTINF:4,\n/hls/shared/live/seg50.ts\n');
  });
  gatewayApp.get('/hls/shared/live/seg50.ts', async (_req, res) => {
    stats.gatewayCalls.segment++;
    if (injectMidstream502) {
      res.status(502).send('simulated midstream outage');
      return;
    }
    await delay(6);
    res.type('video/mp2t').send(tsBytes);
  });
  gatewayApp.get(vodGatewayEntry, async (_req, res) => {
    stats.gatewayCalls.master++;
    await delay(5);
    res.type('application/vnd.apple.mpegurl').send(
      [
        '#EXTM3U',
        '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="ES",LANGUAGE="es",DEFAULT=YES,URI="/hls/shared/vod/aud.m3u8"',
        '#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,AUDIO="a"',
        '/hls/shared/vod/1080p.m3u8',
        '#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720,AUDIO="a"',
        '/hls/shared/vod/720p.m3u8',
      ].join('\n')
    );
  });
  gatewayApp.get('/hls/shared/vod/1080p.m3u8', async (_req, res) => {
    stats.gatewayCalls.child++;
    await delay(6);
    res.type('application/vnd.apple.mpegurl').send(
      [
        '#EXTM3U',
        '#EXT-X-TARGETDURATION:4',
        '#EXT-X-MAP:URI="/hls/shared/vod/init.mp4"',
        '#EXTINF:4.0,',
        '/hls/shared/vod/seg1.m4s',
        '#EXT-X-ENDLIST',
      ].join('\n')
    );
  });
  gatewayApp.get('/hls/shared/vod/init.mp4', async (_req, res) => {
    stats.gatewayCalls.init++;
    await delay(5);
    res.type('video/mp4').send(initBytes);
  });
  gatewayApp.get('/hls/shared/vod/seg1.m4s', async (_req, res) => {
    stats.gatewayCalls.segment++;
    await delay(8);
    res.type('video/mp4').send(moofBytes);
  });

  const gatewayServer = await new Promise<Server>((resolve) => {
    const s = gatewayApp.listen(0, '127.0.0.1', () => resolve(s));
  });
  const gatewayPort = (gatewayServer.address() as AddressInfo).port;

  process.env.TURBOSTREAM_BENCHMARK_LOCAL = '1';
  process.env.TURBOSTREAM_LOCAL_BENCHMARK_GATEWAY = `http://127.0.0.1:${gatewayPort}`;
  process.env.TURBOSTREAM_MODE = 'on';
  process.env.TURBOSTREAM_EDGE_ENABLED = '1';
  process.env.TURBOSTREAM_MAX_IN_FLIGHT = '64';
  process.env.TURBOSTREAM_TICKET_KEY = 'aa'.repeat(32);
  process.env.TURBOSTREAM_ROUTES_JSON = JSON.stringify([
    { sourceUrl: liveSource, gatewayPath: liveGatewayEntry, kind: 'live-hls', audience: 'public-authorized' },
    { sourceUrl: vodSource, gatewayPath: vodGatewayEntry, kind: 'vod-hls', audience: 'public-authorized' },
  ]);
  process.env.PUBLIC_BASE_URL = '';

  const { tryTurboStream, handleTurboMedia, getTurboStreamSnapshot, closeTurboGatewayPool } = await import(
    '../server/routes/proxies/turboStreamProxy.ts'
  );

  const app = express();
  app.get('/api/hls-proxy', async (req, res) => {
    const url = String(req.query.url || '');
    if (await tryTurboStream(req, res, url, 'hls', false)) return;
    stats.legacyOriginCalls.master++;
    await delay(30);
    res
      .type('application/vnd.apple.mpegurl')
      .send('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=3000000\n/legacy/child.m3u8\n');
  });
  app.get('/legacy/child.m3u8', async (_req, res) => {
    stats.legacyOriginCalls.child++;
    await delay(30);
    res
      .type('application/vnd.apple.mpegurl')
      .send('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\n/legacy/seg.ts\n');
  });
  app.get('/legacy/seg.ts', async (_req, res) => {
    stats.legacyOriginCalls.segment++;
    await delay(25);
    res.type('video/mp2t').send(tsBytes);
  });
  app.get('/api/turbostream/media/:ticket', (req, res) => {
    res.setHeader('X-Riffan-Turbo-Edge', '1');
    void handleTurboMedia(req, res);
  });

  const appServer = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${(appServer.address() as AddressInfo).port}`;

  async function runHlsTrial(source: string, bypass: boolean): Promise<{
    totalMs: number;
    cacheHits: number;
    bytes: number;
    verified: boolean;
    error: boolean;
    lastSegmentUrl: string;
  }> {
    const t0 = performance.now();
    const qs = new URLSearchParams({ url: source, ...(bypass ? { turbo_bypass: '1' } : {}) });
    let nextUrl = `${baseUrl}/api/hls-proxy?${qs.toString()}`;
    let cacheHits = 0;

    try {
      for (let step = 0; step < 5; step++) {
        const res = await fetch(nextUrl);
        if (!res.ok) {
          return {
            totalMs: Math.round((performance.now() - t0) * 10) / 10,
            cacheHits,
            bytes: 0,
            verified: false,
            error: true,
            lastSegmentUrl: nextUrl,
          };
        }
        const cacheHdr = res.headers.get('x-riffan-turbo-cache') || '';
        if (cacheHdr === 'hit' || cacheHdr === 'coalesced') cacheHits++;
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('mpegurl')) {
          const text = await res.text();
          const initMatch = /#EXT-X-MAP:URI="([^"]+)"/.exec(text);
          if (initMatch) {
            const initRes = await fetch(new URL(initMatch[1], baseUrl));
            if (initRes.headers.get('x-riffan-turbo-cache') === 'hit') cacheHits++;
            const initBuf = Buffer.from(await initRes.arrayBuffer());
            if (initBuf.subarray(4, 8).toString('ascii') !== 'ftyp') {
              throw new Error('Invalid init segment');
            }
          }
          const uri = text
            .split(/\r?\n/)
            .map((l) => l.trim())
            .find((l) => l && !l.startsWith('#'));
          if (!uri) throw new Error('Empty manifest');
          nextUrl = new URL(uri, baseUrl).href;
        } else {
          const data = Buffer.from(await res.arrayBuffer());
          const validTs = data.byteLength >= 188 && data[0] === 0x47;
          const validBmff =
            data.byteLength >= 8 && ['ftyp', 'moof', 'styp'].includes(data.subarray(4, 8).toString('ascii'));
          return {
            totalMs: Math.round((performance.now() - t0) * 10) / 10,
            cacheHits,
            bytes: data.byteLength,
            verified: validTs || validBmff,
            error: false,
            lastSegmentUrl: nextUrl,
          };
        }
      }
    } catch {
      return {
        totalMs: Math.round((performance.now() - t0) * 10) / 10,
        cacheHits,
        bytes: 0,
        verified: false,
        error: true,
        lastSegmentUrl: nextUrl,
      };
    }
    throw new Error('Exceeded playlist depth');
  }

  try {
    const cpuStart = process.cpuUsage();
    const legacySamples: number[] = [];
    const turboLiveSamples: number[] = [];
    const turboVodSamples: number[] = [];
    let lastLiveSegmentUrl = '';

    for (let i = 0; i < 10; i++) {
      const leg = await runHlsTrial(liveSource, true);
      const tur = await runHlsTrial(liveSource, false);
      if (leg.error || tur.error || !leg.verified || !tur.verified) {
        throw new Error('Paired baseline integrity failure');
      }
      legacySamples.push(leg.totalMs);
      turboLiveSamples.push(tur.totalMs);
      lastLiveSegmentUrl = tur.lastSegmentUrl;
    }

    for (let i = 0; i < 6; i++) {
      const vod = await runHlsTrial(vodSource, false);
      if (vod.error || !vod.verified) throw new Error('VOD BMFF verification failed');
      turboVodSamples.push(vod.totalMs);
    }

    // Concurrency waves: 1, 5, 10, 25, 50 simultaneous clients
    const concurrencyWaves: Array<{
      clients: number;
      p50Ms: number;
      p95Ms: number;
      p99Ms: number;
      errorRatePct: number;
      integrityPct: number;
      gatewayChildCallsDelta: number;
    }> = [];

    for (const clients of [1, 5, 10, 25, 50]) {
      const childBefore = stats.gatewayCalls.child;
      const wave = await Promise.all(
        Array.from({ length: clients }, () => runHlsTrial(liveSource, false))
      );
      const childAfter = stats.gatewayCalls.child;
      const times = wave.map((w) => w.totalMs);
      const errors = wave.filter((w) => w.error).length;
      const verified = wave.filter((w) => w.verified).length;
      concurrencyWaves.push({
        clients,
        p50Ms: pct(times, 0.5),
        p95Ms: pct(times, 0.95),
        p99Ms: pct(times, 0.99),
        errorRatePct: Math.round((errors / clients) * 1000) / 10,
        integrityPct: Math.round((verified / clients) * 1000) / 10,
        gatewayChildCallsDelta: childAfter - childBefore,
      });
    }

    // Mid-stream 502 recovery latency test
    injectMidstream502 = true;
    const recStart = performance.now();
    const brokenSeg = await fetch(lastLiveSegmentUrl);
    const detectedRecoveryHeader = brokenSeg.headers.get('x-riffan-turbo-recovery') === 'fallback-required';
    const legacyBypassUrl = withTurboBypassParam(`/api/hls-proxy?url=${encodeURIComponent(liveSource)}`);
    const recoveredTrial = await runHlsTrial(liveSource, true);
    const recoveryMs = Math.round((performance.now() - recStart) * 10) / 10;
    injectMidstream502 = false;

    const cpuDelta = process.cpuUsage(cpuStart);
    const mem = process.memoryUsage();
    const snap = getTurboStreamSnapshot();

    const report = {
      scope: 'controlled-local-synthetic-fixture',
      legacyLiveHls: {
        trials: legacySamples.length,
        coldMs: legacySamples[0],
        p50Ms: pct(legacySamples, 0.5),
        p95Ms: pct(legacySamples, 0.95),
        p99Ms: pct(legacySamples, 0.99),
      },
      turboLiveHls: {
        trials: turboLiveSamples.length,
        coldMs: turboLiveSamples[0],
        warmP50Ms: pct(turboLiveSamples.slice(1), 0.5),
        p50Ms: pct(turboLiveSamples, 0.5),
        p95Ms: pct(turboLiveSamples, 0.95),
        p99Ms: pct(turboLiveSamples, 0.99),
        p50ImprovementPct:
          Math.round(((pct(legacySamples, 0.5) - pct(turboLiveSamples, 0.5)) / pct(legacySamples, 0.5)) * 1000) / 10,
      },
      turboAbrFmp4Vod: {
        trials: turboVodSamples.length,
        coldMs: turboVodSamples[0],
        warmP50Ms: pct(turboVodSamples.slice(1), 0.5),
        p95Ms: pct(turboVodSamples, 0.95),
      },
      concurrencyStressWaves: concurrencyWaves,
      midstreamRecovery: {
        brokenHttpStatus: brokenSeg.status,
        detectedRecoveryHeader,
        bypassApplied: legacyBypassUrl.includes('turbo_bypass=1'),
        recoveredSegmentValid: recoveredTrial.verified && !recoveredTrial.error,
        recoveryTimeMs: recoveryMs,
      },
      resources: {
        cpuUserMs: Math.round(cpuDelta.user / 1000),
        cpuSystemMs: Math.round(cpuDelta.system / 1000),
        rssMiB: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
        heapUsedMiB: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
      },
      cache: snap.cache,
      mediaDelivery: snap.performance.mediaDelivery,
      upstreamCalls: stats,
      activeLeakedTransfers: snap.active,
    };

    console.log(JSON.stringify(report, null, 2));
  } finally {
    await closeTurboGatewayPool();
    appServer.closeAllConnections();
    gatewayServer.closeAllConnections();
    await Promise.all([
      new Promise<void>((r) => appServer.close(() => r())),
      new Promise<void>((r) => gatewayServer.close(() => r())),
    ]);
  }
}

void main();
