import { afterEach, describe, expect, it } from 'vitest';
import { ENV } from '../server/config/env.ts';
import { observability } from '../server/services/observabilityService.ts';
import {
  OLLAMA_KEEP_ALIVE_PAYLOAD,
  OLLAMA_NUM_CTX,
  ollamaService,
} from '../server/services/ollamaService.ts';
import {
  clearStreamStabilityTrackerForTest,
  getStreamStabilitySnapshot,
  isPromoTrapStream,
  markStreamCleanClose,
  markStreamHealthy,
  quarantinePromoTrapStream,
  reportStreamInterruption,
} from '../server/services/streamStabilityTracker.ts';
import { analyzeVisualFramePair } from '../server/services/visualStreamVerifier.ts';
import { ChannelHealthMonitor } from '../server/services/channelHealthMonitor.ts';
import {
  correctCommonSearchTypos,
  scoreTitleRelevance,
} from '../server/services/catalogRefreshHelpers/catalogIndexAndScoring.ts';

function buildSyntheticRgbPair(
  painter: (x: number, y: number, frameIndex: 0 | 1) => [number, number, number]
): Buffer {
  const width = 160;
  const height = 90;
  const singleBytes = width * height * 3;
  const buf = Buffer.alloc(singleBytes * 2);
  for (let frameIdx = 0; frameIdx < 2; frameIdx++) {
    const f = frameIdx as 0 | 1;
    const baseOffset = f * singleBytes;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const [r, g, b] = painter(x, y, f);
        const offset = baseOffset + (y * width + x) * 3;
        buf[offset] = r;
        buf[offset + 1] = g;
        buf[offset + 2] = b;
      }
    }
  }
  return buf;
}

describe('Ollama Hardening, Sudden-Stop Stability, 1001 Trap & Sweeps', () => {
  const originalFetch = globalThis.fetch;
  const mutableEnv = ENV as { ollamaBaseUrl: string; ollamaTimeoutMs: number; ollamaKeepAlive: number };
  const originalBaseUrl = mutableEnv.ollamaBaseUrl;
  const originalTimeout = mutableEnv.ollamaTimeoutMs;
  const originalKeepAlive = mutableEnv.ollamaKeepAlive;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    mutableEnv.ollamaBaseUrl = originalBaseUrl;
    mutableEnv.ollamaTimeoutMs = originalTimeout;
    mutableEnv.ollamaKeepAlive = originalKeepAlive;
    clearStreamStabilityTrackerForTest();
  });

  it('sends keep_alive: -1 and num_ctx: 2048 on Ollama calls, emits observability logs, and exposes capability manifest', async () => {
    expect(OLLAMA_KEEP_ALIVE_PAYLOAD).toBe(-1);
    expect(OLLAMA_NUM_CTX).toBe(2048);

    const capturedBodies: Array<Record<string, unknown>> = [];
    mutableEnv.ollamaBaseUrl = 'http://127.0.0.1:11434';
    mutableEnv.ollamaTimeoutMs = 20_000;
    mutableEnv.ollamaKeepAlive = -1;

    globalThis.fetch = (async (_input, init) => {
      const parsed = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      capturedBodies.push(parsed);
      return new Response(
        JSON.stringify({
          response: JSON.stringify({ intent: 'movies', cleanQuery: 'Interstellar' }),
          message: { content: 'Capacidad verificada para cine, series y fútbol.' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const genRes = await ollamaService.generateJson<{ intent: string; cleanQuery: string }>({
      purpose: 'unit_test_generate',
      prompt: 'interstelar',
      maxTokens: 120,
    });
    expect(genRes.ok).toBe(true);

    const chatRes = await ollamaService.chatText({
      purpose: 'unit_test_chat',
      messages: [{ role: 'user', content: 'capacidades' }],
      maxTokens: 120,
    });
    expect(chatRes.ok).toBe(true);

    expect(capturedBodies).toHaveLength(2);
    for (const payload of capturedBodies) {
      expect(payload.keep_alive).toBe(-1);
      const opts = payload.options as { num_ctx?: number; num_predict?: number };
      expect(opts.num_ctx).toBe(2048);
      expect(opts.num_predict).toBeLessThanOrEqual(220);
    }

    const snap = ollamaService.getStatusSnapshot();
    expect(snap.keepAlive).toBe(-1);
    expect(snap.numCtx).toBe(2048);
    expect(snap.capabilities.some((c) => c.scope === 'movies')).toBe(true);
    expect(snap.capabilities.some((c) => c.scope === 'sports')).toBe(true);
    expect(snap.fallbackResponsibilities.length).toBeGreaterThanOrEqual(2);
    expect(snap.excludedHotPaths.length).toBeGreaterThanOrEqual(3);

    const logs = await observability.queryLogs({ component: 'ollama', limit: 20 });
    expect(logs.some((l) => l.message === 'ollama_generate_ok' && l.context?.purpose === 'unit_test_generate')).toBe(true);
    expect(logs.some((l) => l.message === 'ollama_chat_ok' && l.context?.purpose === 'unit_test_chat')).toBe(true);
  });

  it('tracks healthy streams, logs sudden midstream drops without spam, and quarantines 1001 traps', async () => {
    const sessKey = 'ts-proxy:channel-test-1';
    markStreamHealthy(sessKey, {
      component: 'stream',
      providerId: 'vod-4k',
      streamId: '397468',
      channelName: 'LaLiga HyperMotion',
      bytes: 262_144,
    });
    expect(getStreamStabilitySnapshot(sessKey)?.bytesDelivered).toBe(262_144);

    const alerted = reportStreamInterruption(sessKey, {
      component: 'stream',
      cutReason: 'ts_curl_midstream_abort',
      bytesDelivered: 524_288,
      requirePreviousHealthy: true,
    });
    expect(alerted).toBe(true);

    // Duplicate immediate interruption is throttled and never spams logs
    const duplicate = reportStreamInterruption(sessKey, {
      component: 'stream',
      cutReason: 'ts_curl_midstream_abort',
    });
    expect(duplicate).toBe(false);

    // Clean close clears healthy state so no interruption alert fires
    const cleanKey = 'ts-proxy:channel-clean-close';
    markStreamHealthy(cleanKey, { component: 'stream', bytes: 1024 });
    markStreamCleanClose(cleanKey);
    expect(getStreamStabilitySnapshot(cleanKey)).toBeUndefined();
    expect(
      reportStreamInterruption(cleanKey, {
        cutReason: 'client_abort',
        requirePreviousHealthy: true,
      })
    ).toBe(false);

    const streamLogs = await observability.queryLogs({ component: 'stream', limit: 25 });
    const cutLog = streamLogs.find((l) => l.message === 'stream_sudden_stop_after_healthy');
    expect(cutLog).toBeDefined();
    expect(cutLog?.context?.cutReason).toBe('ts_curl_midstream_abort');
    expect(cutLog?.context?.bytesDelivered).toBe(524_288);
    expect(typeof cutLog?.context?.stableDurationMs).toBe('number');

    quarantinePromoTrapStream('/api/providers/live/shark-pro/729721.m3u8', 'visual_promo_trap', {
      providerId: 'shark-pro',
      streamId: '729721',
    });
    expect(isPromoTrapStream('shark-pro:729721')).toBe(true);
    expect(isPromoTrapStream('/api/providers/live/shark-pro/729721.m3u8')).toBe(true);
  });

  it('tracks provider circuit breaker exponential quarantine and recovery in unified observability logs', async () => {
    const {
      canAttemptProvider,
      clearProviderCircuits,
      isProviderCircuitOpen,
      recordProviderOutcome,
    } = await import('../server/services/providerCircuitBreaker.ts');

    clearProviderCircuits();
    const bucket = 'test-provider-backoff:live';
    const t0 = 5_000_000;
    recordProviderOutcome(bucket, false, 4500, 'timeout', t0);
    recordProviderOutcome(bucket, false, 4500, 'timeout', t0 + 10);
    const openSnap = recordProviderOutcome(bucket, false, 4500, 'http_503', t0 + 20);
    expect(openSnap.state).toBe('open');
    expect(openSnap.openUntil - (t0 + 20)).toBe(5 * 60 * 1000);
    expect(isProviderCircuitOpen(bucket, t0 + 100)).toBe(true);

    const afterFirstWindow = t0 + 20 + 5 * 60 * 1000 + 1;
    expect(canAttemptProvider(bucket, afterFirstWindow)).toBe(true);
    const secondTrip = recordProviderOutcome(bucket, false, 4500, 'http_512', afterFirstWindow + 10);
    expect(secondTrip.state).toBe('open');
    expect(secondTrip.openUntil - (afterFirstWindow + 10)).toBe(10 * 60 * 1000);

    const afterSecondWindow = afterFirstWindow + 10 + 10 * 60 * 1000 + 1;
    expect(canAttemptProvider(bucket, afterSecondWindow)).toBe(true);
    const recovered = recordProviderOutcome(bucket, true, 120, undefined, afterSecondWindow + 10);
    expect(recovered.state).toBe('closed');

    const logs = await observability.queryLogs({ component: 'stream', limit: 30 });
    expect(logs.some((l) => l.message === 'provider_circuit_quarantined' && l.context?.bucket === bucket)).toBe(true);
    expect(logs.some((l) => l.message === 'provider_circuit_released' && l.context?.bucket === bucket)).toBe(true);
  });

  it('distinguishes 1001 promo_trap frames from slate_waiting and live_match frames', () => {
    const promo1001Buf = buildSyntheticRgbPair((x, y) => {
      // Dark navy card + glowing emerald "1001" badge center
      if (x >= 60 && x <= 100 && y >= 32 && y <= 56) {
        return [16, 152, 92];
      }
      return [10, 15, 28];
    });
    const promoRes = analyzeVisualFramePair(promo1001Buf);
    expect(promoRes.status).toBe('promo_trap');
    expect(promoRes.metrics.promoGreenRatio).toBeGreaterThan(0.01);

    const waitingSlateBuf = buildSyntheticRgbPair((x, y) => {
      // Dark background + vivid cobalt banner
      if (x >= 35 && x <= 125 && y >= 35 && y <= 55) {
        return [20, 95, 220];
      }
      return [8, 12, 22];
    });
    const slateRes = analyzeVisualFramePair(waitingSlateBuf);
    expect(slateRes.status).toBe('slate_waiting');

    const liveMatchBuf = buildSyntheticRgbPair((x, y, frame) => {
      // Top-left scoreboard HUD + lively turf pitch in middle + camera pan motion between frames
      if (y < 14 && x < 70) {
        return (x + y) % 4 === 0 ? [245, 245, 245] : [185, 24, 24];
      }
      if (y >= 20 && y <= 82) {
        const playerShift = frame === 1 ? 18 : 0;
        if (x >= 40 + playerShift && x <= 68 + playerShift && y >= 42 && y <= 62) {
          return [225, 165, 130]; // moving players/jerseys
        }
        const stripe = ((x + frame * 10) >> 3) % 2 === 0 ? 12 : 0;
        return [48 + stripe, 132 + stripe, 46]; // natural mowed football turf green
      }
      return frame === 1 ? [115, 125, 140] : [95, 105, 120];
    });
    const liveRes = analyzeVisualFramePair(liveMatchBuf);
    expect(liveRes.status).toBe('live_match');
  });

  it('queues mirror providers safely and detects healthy-to-down transitions in ChannelHealthMonitor', async () => {
    const monitor = new ChannelHealthMonitor();
    const urlA = 'https://cdn.example.com/a.m3u8';
    const urlB = 'https://cdn.example.com/b.m3u8';

    monitor.setTrackHealth(urlA, { status: 'up', latencyMs: 120, checkedAt: Date.now() - 200_000, failCount: 0 });

    const mockFetch = async (input: string | URL) => {
      const target = String(input);
      if (target === urlA) {
        return {
          ok: false,
          status: 503,
          text: async () => 'service unavailable',
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => '#EXTM3U\n#EXTINF:4,\nseg.ts',
      };
    };

    await monitor.runSweep(
      [
        {
          id: 'ch-test',
          channels: [
            { id: 't1', label: 'Feed A', lang: 'ES', resolverType: 'tdt_hls', sourceUrl: urlA },
            { id: 't2', label: 'Feed B', lang: 'ES', resolverType: 'tdt_hls', sourceUrl: urlB },
          ],
        },
      ],
      { force: true, fetchImpl: mockFetch, timeoutMs: 1500 }
    );

    expect(monitor.getTrackHealth(urlA)?.status).toBe('down');
    expect(monitor.getTrackHealth(urlB)?.status).toBe('up');

    quarantinePromoTrapStream('/api/providers/live/shark-pro/729721.m3u8', 'promo_trap', {
      providerId: 'shark-pro',
      streamId: '729721',
    });
    const ordered = monitor.prioritizeTracks([
      {
        id: 'trap',
        label: 'Trap',
        lang: 'ES',
        resolverType: 'xtream_hls',
        sourceUrl: '/api/providers/live/shark-pro/729721.m3u8',
      },
      {
        id: 'good',
        label: 'Good',
        lang: 'ES',
        resolverType: 'tdt_hls',
        sourceUrl: urlB,
      },
    ]);
    expect(ordered[0].id).toBe('good');
    expect(ordered[1].health?.failureReason).toBe('promo_trap_1001');
  });

  it('normalizes search typos and scores title relevance accurately', () => {
    expect(correctCommonSearchTypos('sipidr')).toBe('spider');
    expect(correctCommonSearchTypos('interstelar')).toBe('interstellar');
    const scoreExact = scoreTitleRelevance('Interstellar', 'Interstellar', 'interstelar');
    const scoreOther = scoreTitleRelevance('Inception', 'Inception', 'interstelar');
    expect(scoreExact).toBeGreaterThan(300);
    expect(scoreOther).toBe(0);
  });

  it('sanitizes live MPEG-TS/fMP4 segments to prevent HLS.js fragParsingError on HTML, JSON, or disguised wrappers', async () => {
    const { sanitizeLiveSegmentPayload } = await import('../server/routes/proxies/proxyUtils.ts');

    // Reject HTML/JSON/M3U8/garbage HTTP 200 error payloads
    expect(sanitizeLiveSegmentPayload(Buffer.from('<html><body>502 Bad Gateway</body></html>'))).toEqual({
      ok: false,
      reason: 'invalid_segment_html',
    });
    expect(sanitizeLiveSegmentPayload(Buffer.from('{"error":"token expired"}'))).toEqual({
      ok: false,
      reason: 'invalid_segment_text_payload',
    });
    expect(sanitizeLiveSegmentPayload(Buffer.from('#EXTM3U\n#EXT-X-VERSION:3\n'))).toEqual({
      ok: false,
      reason: 'invalid_segment_text_payload',
    });
    expect(sanitizeLiveSegmentPayload(Buffer.alloc(1024, 0xaa))).toEqual({
      ok: false,
      reason: 'invalid_segment_no_ts_sync',
    });

    // Accept clean MPEG-TS aligned at byte 0
    const cleanTs = Buffer.alloc(188 * 3, 0x11);
    cleanTs[0] = 0x47;
    cleanTs[188] = 0x47;
    cleanTs[376] = 0x47;
    expect(sanitizeLiveSegmentPayload(cleanTs)).toEqual({ ok: true, offset: 0, kind: 'ts' });

    // Strip PNG-disguised header before MPEG-TS payload
    const pngPrefix = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const disguisedTs = Buffer.concat([pngPrefix, cleanTs]);
    expect(sanitizeLiveSegmentPayload(disguisedTs)).toEqual({
      ok: true,
      offset: pngPrefix.length,
      kind: 'ts',
    });

    // Recover misaligned MPEG-TS cut (arbitrary leading junk)
    const junkPrefix = Buffer.alloc(37, 0x22);
    const misalignedTs = Buffer.concat([junkPrefix, cleanTs]);
    expect(sanitizeLiveSegmentPayload(misalignedTs)).toEqual({
      ok: true,
      offset: junkPrefix.length,
      kind: 'ts',
    });

    // Accept CMAF / fMP4 box
    const fmp4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    expect(sanitizeLiveSegmentPayload(fmp4)).toEqual({ ok: true, offset: 0, kind: 'fmp4' });
  });

  it('isolates multi-tenant CDN circuit buckets per channel so one blocked channel never trips siblings', async () => {
    const { resolveProbeCircuitBucket } = await import('../server/services/channelHealthProbe.ts');

    const rtveTdp = resolveProbeCircuitBucket('https://rtvelivestream.rtve.es/rtvesec/tdp/tdp_main.m3u8');
    const rtveLa1 = resolveProbeCircuitBucket('https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8');
    expect(rtveTdp).toBe('probe:rtvelivestream.rtve.es:rtvesec/tdp');
    expect(rtveLa1).toBe('probe:rtvelivestream.rtve.es:rtvesec/la1');
    expect(rtveTdp).not.toBe(rtveLa1);

    const easyArrabia = resolveProbeCircuitBucket(
      'https://cdn.live.easybroadcast.io/abr_corp/73_arrabia_hthcj4p/playlist.m3u8'
    );
    const easyLaayoune = resolveProbeCircuitBucket(
      'https://cdn.live.easybroadcast.io/abr_corp/73_laayoune_pgagr52/playlist.m3u8'
    );
    expect(easyArrabia).toBe('probe:cdn.live.easybroadcast.io:abr_corp/73_arrabia_hthcj4p');
    expect(easyLaayoune).toBe('probe:cdn.live.easybroadcast.io:abr_corp/73_laayoune_pgagr52');
    expect(easyArrabia).not.toBe(easyLaayoune);
  });
});
