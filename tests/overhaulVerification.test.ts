import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StreamSource } from '../src/core/contracts';
import {
  alignEpgSlot,
  calibrateClock,
  computeMatchClock,
  nowUtcMs,
  resetMasterClock,
} from '../src/core/masterClock';
import { clientCircuitBreaker } from '../src/hot-path/circuitBreaker';
import {
  classifyChannelHealthStatus,
  ewmaStreamScorer,
} from '../src/hot-path/ewmaScorer';
import {
  buildBuiltInIptvHlsConfig,
  HlsEngineController,
  pickBestAudioTrackId,
} from '../src/hot-path/hlsEngineController';
import { hotMemoryStore } from '../src/hot-path/hotMemoryStore';
import {
  channelStabilityProber,
  probeServerMirrorsParallel,
  selectNextHealthySourceIndex,
  toBrowserPlayableUrl,
} from '../src/hot-path/latencyProber';
import {
  computeStateDrift,
  driftReconciler,
  RECONCILER_TICK_INTERVAL_MS,
} from '../src/reconciler/driftReconciler';
import { raceFastLiveTracks } from '../server/services/liveFastResolver';

function makeSources(): StreamSource[] {
  return [
    {
      id: 'dead-mirror',
      label: 'Dead Mirror',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: 'https://dead.example.test/live/stream.m3u8',
      protocol: 'iptv_direct',
      health: 'up',
    },
    {
      id: 'slow-mirror',
      label: 'Slow Mirror',
      lang: 'ES',
      quality: '720p',
      sourceUrl: 'https://slow.example.test/live/stream.m3u8',
      protocol: 'iptv_direct',
      health: 'up',
    },
    {
      id: 'fast-mirror',
      label: 'RTVE Fast CDN',
      lang: 'ES',
      quality: '1080p',
      sourceUrl: 'https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8',
      protocol: 'iptv_direct',
      health: 'up',
    },
  ];
}

describe('Phase 5 E2E Stream Reliability, Rapid Zapping, Prober & Dual-Speed Verification', () => {
  beforeEach(() => {
    hotMemoryStore.resetForTests();
    channelStabilityProber.resetForTests();
    driftReconciler.resetForTests();
    resetMasterClock();
  });

  afterEach(() => {
    channelStabilityProber.resetForTests();
    driftReconciler.resetForTests();
    vi.restoreAllMocks();
  });

  it('Scenario 1: fails over from dead/slow mirrors under 1.5s and trips Circuit Breaker', async () => {
    const sources = makeSources();
    const fetchMock: typeof fetch = vi.fn(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('dead.example.test')) {
        return new Response('Not Found', { status: 404 });
      }
      if (url.includes('slow.example.test')) {
        await new Promise((resolve, reject) => {
          const t = setTimeout(resolve, 2500);
          init?.signal?.addEventListener('abort', () => {
            clearTimeout(t);
            reject(new DOMException('Probe timeout', 'TimeoutError'));
          });
        });
        return new Response('#EXTM3U\n', { status: 200 });
      }
      return new Response('#EXTM3U\n#EXT-X-VERSION:3\n', {
        status: 200,
        headers: { 'content-type': 'application/vnd.apple.mpegurl' },
      });
    });

    const t0 = Date.now();
    const results = await probeServerMirrorsParallel(sources, {
      timeoutMs: 900,
      fetchImpl: fetchMock,
    });
    const elapsedMs = Date.now() - t0;

    expect(elapsedMs).toBeLessThan(1500);
    expect(results[0]?.ok).toBe(true);
    expect(results[0]?.sourceId).toBe('fast-mirror');

    // Second failure on dead mirror trips Circuit Breaker OPEN (threshold = 2)
    await probeServerMirrorsParallel([sources[0]], {
      timeoutMs: 900,
      fetchImpl: fetchMock,
    });
    expect(clientCircuitBreaker.getStatus(toBrowserPlayableUrl(sources[0].sourceUrl))).toBe('OPEN');
    expect(clientCircuitBreaker.canAttempt(toBrowserPlayableUrl(sources[0].sourceUrl))).toBe(false);

    const failed = new Set<number>([0]);
    const nextIdx = selectNextHealthySourceIndex(sources, 0, failed);
    expect(nextIdx).toBe(2);

    // Verify backend Wave 1 fast-fail still resolves Wave 2 backup cleanly
    const race = await raceFastLiveTracks(
      [
        { id: 'w1', label: 'Wave 1 Dead', lang: 'ES', quality: '1080p', sourceUrl: 'https://w1.test/a.m3u8' },
        { id: 'w2', label: 'Wave 2 Alive', lang: 'ES', quality: '720p', sourceUrl: 'https://w2.test/b.m3u8' },
      ],
      {
        channelId: 'tdt-test',
        timeoutMs: 1200,
        hedgeDelayMs: 600,
        hedgeSecondaryDelayMs: 900,
        probeImpl: async (track) => {
          if (track.id === 'w1') {
            return { ok: false, latencyMs: 15 };
          }
          return { ok: true, streamUrl: track.sourceUrl, mode: 'hls', latencyMs: 25 };
        },
      }
    );
    expect(race.ok).toBe(true);
    expect(race.winningTrack?.id).toBe('w2');
  });

  it('Scenario 2: rapid 10-channel zapping cleanly aborts prior probes and destroys Hls/video state without leaks', () => {
    const controller = new HlsEngineController();
    const abortedSignals: AbortSignal[] = [];
    const activeVideos: Array<{
      pause: ReturnType<typeof vi.fn>;
      load: ReturnType<typeof vi.fn>;
      removeAttribute: ReturnType<typeof vi.fn>;
      addEventListener: ReturnType<typeof vi.fn>;
      removeEventListener: ReturnType<typeof vi.fn>;
      canPlayType: ReturnType<typeof vi.fn>;
      src: string;
      muted: boolean;
      volume: number;
      currentTime: number;
    }> = [];

    for (let i = 0; i < 10; i++) {
      const fakeVideo = {
        pause: vi.fn(),
        load: vi.fn(),
        removeAttribute: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        canPlayType: vi.fn(() => 'maybe'),
        src: '',
        muted: false,
        volume: 1,
        currentTime: 0,
      };
      activeVideos.push(fakeVideo);

      const { abortController } = controller.attach(
        fakeVideo as unknown as HTMLVideoElement,
        `https://cdn.example.test/channel-${i}.mp4`,
        { isLive: true }
      );
      abortedSignals.push(abortController.signal);
    }

    // All 9 earlier zaps must be deterministically aborted; only channel 9 remains active
    for (let i = 0; i < 9; i++) {
      expect(abortedSignals[i].aborted).toBe(true);
      expect(activeVideos[i].pause).toHaveBeenCalledTimes(1);
      expect(activeVideos[i].removeAttribute).toHaveBeenCalledWith('src');
      expect(activeVideos[i].load).toHaveBeenCalledTimes(1);
    }
    expect(abortedSignals[9].aborted).toBe(false);

    controller.destroy();
    expect(abortedSignals[9].aborted).toBe(true);
    expect(activeVideos[9].pause).toHaveBeenCalledTimes(1);
    expect(controller.getInstance()).toBeNull();

    const cfg = buildBuiltInIptvHlsConfig({ protocol: 'iptv_direct', isLive: true });
    expect(cfg.manifestLoadingTimeOut).toBe(4000);
    expect(cfg.fragLoadingTimeOut).toBe(5000);
    expect(cfg.maxBufferLength).toBe(15);
    expect(cfg.maxMaxBufferLength).toBe(30);
    expect(cfg.backBufferLength).toBe(10);
    expect(cfg.enableWorker).toBe(true);

    expect(
      pickBestAudioTrackId([
        { id: 0, name: 'Audio Description', lang: 'es', default: true },
        { id: 1, name: 'Castellano', lang: 'es' },
      ])
    ).toBe(1);
  });

  it('Scenario 3: background prober enforces <=6 concurrency, EWMA scoring, HTTP-on-HTTPS proxy rewriting & status accuracy', async () => {
    expect(toBrowserPlayableUrl('http://90.163.85.113:8093/live.m3u8')).toBe(
      '/api/hls-proxy?url=http%3A%2F%2F90.163.85.113%3A8093%2Flive.m3u8'
    );
    expect(toBrowserPlayableUrl('https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8')).toBe(
      'https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8'
    );
    expect(toBrowserPlayableUrl('https://blocked-cors.example.net/stream.m3u8')).toBe(
      '/api/hls-proxy?url=https%3A%2F%2Fblocked-cors.example.net%2Fstream.m3u8'
    );

    let activeFetches = 0;
    let maxObservedConcurrency = 0;

    const batchFetch: typeof fetch = vi.fn(async (input) => {
      activeFetches += 1;
      maxObservedConcurrency = Math.max(maxObservedConcurrency, activeFetches);
      const url = typeof input === 'string' ? input : input.toString();
      await new Promise((r) => setTimeout(r, url.includes('unstable') ? 45 : 10));
      activeFetches -= 1;

      if (url.includes('offline')) {
        return new Response('<html>502 Bad Gateway</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      }
      return new Response('#EXTM3U\n#EXT-X-TARGETDURATION:4\n', {
        status: 200,
        headers: { 'content-type': 'application/vnd.apple.mpegurl' },
      });
    });

    const candidates = Array.from({ length: 12 }, (_, idx) => ({
      itemId: `ch-${idx}`,
      sources: [
        {
          id: `src-${idx}`,
          label: `Server ${idx}`,
          lang: 'ES',
          quality: '1080p',
          sourceUrl:
            idx === 0
              ? 'https://rtvelivestream.rtve.es/offline.m3u8'
              : `https://rtvelivestream.rtve.es/live-${idx}.m3u8`,
          protocol: 'iptv_direct' as const,
          health: 'up' as const,
        },
      ],
    }));

    channelStabilityProber.scheduleBackgroundBatch(candidates, {
      maxConcurrent: 5,
      fetchImpl: batchFetch,
    });

    await vi.waitFor(() => {
      const snap = channelStabilityProber.getSnapshot();
      expect(Object.keys(snap).length).toBe(12);
    }, { timeout: 3000 });

    expect(maxObservedConcurrency).toBeLessThanOrEqual(5);
    expect(channelStabilityProber.getStatus('ch-0')?.status).toBe('OFFLINE');
    expect(channelStabilityProber.getStatus('ch-1')?.status).toBe('STABLE');

    ewmaStreamScorer.recordProbe('https://unstable.test/s.m3u8', {
      ttfbMs: 3200,
      rebuffered: true,
      ok: true,
    });
    const unstableScore = ewmaStreamScorer.getScore(
      'https://unstable.test/s.m3u8',
      clientCircuitBreaker.getStatus('https://unstable.test/s.m3u8')
    );
    expect(classifyChannelHealthStatus(unstableScore, 3200, clientCircuitBreaker.getStatus('https://unstable.test/s.m3u8'))).toBe(
      'UNSTABLE'
    );
  });

  it('Scenario 4: Dual-Speed DAG, masterClock & driftReconciler 10s convergence + telemetry purge', async () => {
    expect(RECONCILER_TICK_INTERVAL_MS).toBe(10_000);

    calibrateClock(1_700_000_002_000, 1_700_000_000_000, 1_700_000_000_100);
    expect(nowUtcMs(1_700_000_000_000)).toBe(1_700_000_001_950);
    expect(alignEpgSlot(1000, 2000, 1500).progressPct).toBe(50);
    expect(computeMatchClock(1000, 'live', 61_000).elapsedSinceKickoffMin).toBe(1);

    hotMemoryStore.startPlaybackSession({
      itemId: 'tdt-la1',
      kind: 'live_channel',
      title: 'La 1 HD',
      streamUrl: 'https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8',
      activeSourceIndex: 0,
      protocol: 'iptv_direct',
      isLive: true,
    });
    hotMemoryStore.pushTelemetry({ kind: 'manifest_ready', itemId: 'tdt-la1', detail: 'ok' });
    expect(hotMemoryStore.peekTelemetry().length).toBe(1);

    const checkpoint = await driftReconciler.sealCheckpoint('onServerFailover');
    expect(checkpoint).not.toBeNull();
    expect(hotMemoryStore.peekTelemetry().length).toBe(0);

    const postDrift = computeStateDrift(
      hotMemoryStore.getPlaybackSnapshot(),
      hotMemoryStore.getFavoriteChannelIds(),
      checkpoint
    );
    expect(postDrift.isZeroDrift).toBe(true);

    // Strict 4-layer DAG verification
    const root = process.cwd();
    const layerOrder: Record<string, number> = {
      core: 0,
      'hot-path': 1,
      'cold-path': 1,
      reconciler: 2,
    };
    for (const layer of Object.keys(layerOrder)) {
      const dir = path.join(root, 'src', layer);
      for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.ts'))) {
        const content = fs.readFileSync(path.join(dir, file), 'utf8');
        const regex = /from\s+['"](\.\.\/[^'"]+)['"]/g;
        let m: RegExpExecArray | null;
        while ((m = regex.exec(content)) !== null) {
          const target = m[1].replace(/^\.\.\//, '').split('/')[0];
          if (target in layerOrder) {
            expect(layerOrder[target]).toBeLessThan(layerOrder[layer]);
          }
        }
      }
    }
  });
});
