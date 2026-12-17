import { describe, expect, it } from 'vitest';
import {
  isAuthorizedDirectHostname,
  readTurboFeatureFlags,
  serializeTurboFeatureFlags,
} from '../server/services/turboFeatureFlags.ts';
import {
  BoundedPrewarmController,
  inspectDirectHlsPlaylist,
  isValidDirectTargetUrl,
  openDirectTurboTicket,
  rewriteDirectHlsManifest,
  sanitizeDirectReferer,
  sealDirectTurboTicket,
  selectPrewarmVariants,
  shouldRenewDirectTicket,
} from '../server/services/turboDirectEngine.ts';
import { IntelligentStreamingRouter } from '../server/services/turboTransportRouter.ts';
import {
  computeFastAdaptiveAbrConfig,
  createPlaybackQoeTracker,
  isDecodeFatalOrRepeatedError,
  shouldTriggerFrozenFrameRecovery,
  shouldTriggerStartupStallRecovery,
  withTurboBypassParam,
} from '../src/components/player/turboPlaybackRecovery.ts';

const TEST_KEY = Buffer.from('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', 'hex');

describe('Turbo Universal Playback & Security (P0 & P2)', () => {
  it('records first observed startup milestones separately from actual presented frame', () => {
    const tracker = createPlaybackQoeTracker(1000);
    tracker.recordStartupStage('manifestRequest', 1100);
    tracker.recordStartupStage('manifestLoaded', 2200);
    tracker.recordStartupStage('manifestLoaded', 4000);
    tracker.recordStartupStage('firstFragmentLoaded', 3000);
    expect(tracker.snapshot().startupStagesMs).toEqual({
      manifestRequest: 100,
      manifestLoaded: 1200,
      firstFragmentLoaded: 2000,
    });
    tracker.recordFirstFrame(3500, 960, 540, 2);
    expect(tracker.snapshot().startupStagesMs.firstPresentedFrame).toBeUndefined();
    tracker.recordStartupStage('firstPresentedFrame', 3700);
    expect(tracker.snapshot().startupStagesMs.firstPresentedFrame).toBe(2700);
    const snapshot = tracker.snapshot();
    snapshot.startupStagesMs.manifestLoaded = 99999;
    expect(tracker.snapshot().startupStagesMs.manifestLoaded).toBe(1200);
  });

  it('evaluates independent feature flags and strict authorized direct host allowlist', () => {
    const off = readTurboFeatureFlags({});
    expect(off.modeEnabled).toBe(false);
    expect(off.edgeHandoffEnabled).toBe(false);
    expect(off.tuliproxEnabled).toBe(false);
    expect(off.directEdgeEnabled).toBe(false);

    const hybrid = readTurboFeatureFlags({
      TURBOSTREAM_MODE: 'on',
      TURBOSTREAM_EDGE_ENABLED: '1',
      TURBOSTREAM_TULIPROX_ENABLED: '1',
      TURBOSTREAM_DIRECT_ENABLED: '1',
      TURBOSTREAM_DIRECT_LIVE_ENABLED: '1',
      TURBOSTREAM_DIRECT_VOD_ENABLED: '0',
      TURBOSTREAM_PREWARM_ENABLED: '1',
      TURBOSTREAM_DIRECT_ALLOWED_HOSTS: 'cdn.rtve.es, media.atresmedia.com',
    });

    expect(hybrid.modeEnabled).toBe(true);
    expect(hybrid.edgeHandoffEnabled).toBe(true);
    expect(hybrid.directDynamicLiveEnabled).toBe(true);
    expect(hybrid.directDynamicVodEnabled).toBe(false);
    expect(isAuthorizedDirectHostname('cdn.rtve.es', hybrid.authorizedDirectHosts)).toBe(true);
    expect(isAuthorizedDirectHostname('live.cdn.rtve.es', hybrid.authorizedDirectHosts)).toBe(true);
    expect(isAuthorizedDirectHostname('evilrtve.es', hybrid.authorizedDirectHosts)).toBe(false);
    expect(isAuthorizedDirectHostname('127.0.0.1', hybrid.authorizedDirectHosts)).toBe(false);
    expect(serializeTurboFeatureFlags(hybrid).authorizedDirectHostCount).toBe(2);
  });

  it('seals, verifies, and detects renewal window for direct tickets while blocking tampering & SSRF targets', () => {
    expect(isValidDirectTargetUrl('https://cdn.example.com/live/master.m3u8')).toBe(true);
    expect(isValidDirectTargetUrl('http://127.0.0.1:8901/admin')).toBe(false);
    expect(isValidDirectTargetUrl('http://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isValidDirectTargetUrl('http://10.0.0.5/internal.m3u8')).toBe(false);
    expect(isValidDirectTargetUrl('file:///etc/passwd')).toBe(false);

    expect(sanitizeDirectReferer('https://player.example.com/watch\r\nX-Injected: 1')).toBeUndefined();
    expect(sanitizeDirectReferer('http://127.0.0.1/secret')).toBeUndefined();
    expect(sanitizeDirectReferer('https://player.example.com/watch')).toBe('https://player.example.com/watch');

    const now = 1_700_000_000_000;
    const token = sealDirectTurboTicket(
      TEST_KEY,
      {
        url: 'https://cdn.example.com/live/master.m3u8',
        kind: 'live-hls',
      },
      now,
      3 * 60 * 60_000
    );
    expect(token).toBeTruthy();

    const opened = openDirectTurboTicket(TEST_KEY, token, now + 1000);
    expect(opened).not.toBeNull();
    if (!opened) throw new Error('Expected opened ticket');
    expect(opened.url).toBe('https://cdn.example.com/live/master.m3u8');
    expect(opened.kind).toBe('live-hls');
    expect(shouldRenewDirectTicket(opened, now + 1000)).toBe(false);
    expect(shouldRenewDirectTicket(opened, now + 2 * 60 * 60_000)).toBe(true);

    // Tampered token rejected
    const tampered = `${token.slice(0, -2)}AA`;
    expect(openDirectTurboTicket(TEST_KEY, tampered, now + 1000)).toBeNull();
    // Expired token rejected
    expect(openDirectTurboTicket(TEST_KEY, token, now + 5 * 60 * 60_000)).toBeNull();
  });

  it('inspects and rewrites multi-variant HLS manifests cleanly while preserving adaptive ABR and rejecting promo traps', () => {
    const master = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-STREAM-INF:BANDWIDTH=950000,RESOLUTION=640x360',
      'low/index.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=2600000,RESOLUTION=1280x720',
      'mid/index.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=5400000,RESOLUTION=1920x1080',
      'high/index.m3u8',
    ].join('\n');

    const info = inspectDirectHlsPlaylist(master, 'https://cdn.example.com/live/master.m3u8');
    expect(info.valid).toBe(true);
    expect(info.isMaster).toBe(true);
    expect(info.variants).toHaveLength(3);

    // Prewarm selects at most 2 bounded variants (fast startup rung + top rung)
    const prewarmSet = selectPrewarmVariants(info.variants);
    expect(prewarmSet.length).toBeGreaterThanOrEqual(1);
    expect(prewarmSet.length).toBeLessThanOrEqual(2);

    const rewritten = rewriteDirectHlsManifest(
      master,
      'https://cdn.example.com/live/master.m3u8',
      false,
      (targetUrl, kind) => {
        const tok = sealDirectTurboTicket(TEST_KEY, { url: targetUrl, kind });
        return `/api/turbostream/media/direct/${tok}`;
      }
    );
    expect(rewritten).toContain('#EXT-X-STREAM-INF:BANDWIDTH=950000');
    expect(rewritten).toContain('#EXT-X-STREAM-INF:BANDWIDTH=5400000');
    expect(rewritten).toContain('/api/turbostream/media/direct/');
    expect(rewritten).not.toContain('cdn.example.com');

    // Promo trap detection
    const trap = '#EXTM3U\n#EXTINF:6.0,\nhttps://cdn.example.com/1001/promo_1001.ts\n';
    expect(inspectDirectHlsPlaylist(trap, 'https://cdn.example.com/live/index.m3u8').valid).toBe(false);
  });

  it('enforces strict concurrency and cancellation limits in BoundedPrewarmController', async () => {
    const ctrl = new BoundedPrewarmController(2);
    let peak = 0;
    let active = 0;
    let completed = 0;

    const scheduled: boolean[] = [];
    for (let i = 0; i < 5; i++) {
      scheduled.push(
        ctrl.schedule(async () => {
          active += 1;
          peak = Math.max(peak, active);
          await new Promise((r) => setTimeout(r, 25));
          active -= 1;
          completed += 1;
        }, false)
      );
    }
    expect(scheduled.filter(Boolean).length).toBe(2);
    expect(ctrl.schedule(async () => undefined, true)).toBe(false);

    await new Promise((r) => setTimeout(r, 60));
    expect(peak).toBeLessThanOrEqual(2);
    expect(completed).toBe(2);
    expect(ctrl.getStats().active).toBe(0);
    expect(ctrl.getStats().skippedBackpressure).toBe(4);
  });

  it('routes excluded/bypassed requests to legacy, promotes Tuliprox-incompatible routes to turbo-direct-edge, and degrades unhealthy routes safely', () => {
    const router = new IntelligentStreamingRouter();
    const approvedRoute = {
      id: 'route-la1-master',
      sourceUrl: 'https://cdn.example.com/la1/master.m3u8',
      gatewayPath: '/m3u-stream/live/u/p/1.m3u8',
      kind: 'live-hls' as const,
      audience: 'public-authorized' as const,
    };

    // 1) Explicit bypass / excluded always stays on node-legacy
    const bypassed = router.evaluate({
      method: 'GET',
      format: 'hls',
      sourceUrl: approvedRoute.sourceUrl,
      userAgent: 'Mozilla/5.0',
      enabled: true,
      edgeEnabled: true,
      excluded: true,
      requiresLegacy: false,
      isCooling: false,
      activeInFlight: 0,
      maxInFlight: 20,
      route: approvedRoute,
      directEdgeEnabled: true,
    });
    expect(bypassed.target).toBe('node-legacy');
    expect(bypassed.reason).toBe('excluded');

    // 2) Route flagged preferDirectForRoute (e.g. after /cvs/ placeholder rejection) promotes to turbo-direct-edge
    const promoted = router.evaluate({
      method: 'GET',
      format: 'hls',
      sourceUrl: approvedRoute.sourceUrl,
      userAgent: 'Mozilla/5.0',
      enabled: true,
      edgeEnabled: true,
      excluded: false,
      requiresLegacy: false,
      isCooling: false,
      activeInFlight: 0,
      maxInFlight: 20,
      route: approvedRoute,
      preferDirectForRoute: true,
      directEdgeEnabled: true,
      tuliproxEnabled: true,
    });
    expect(promoted.target).toBe('turbo-direct-edge');
    expect(promoted.reason).toBe('directPreferred');

    // 3) Repeated failures automatically degrade the route back to node-legacy
    for (let i = 0; i < 6; i++) {
      router.recordOutcome(approvedRoute.id, false, 4500);
    }
    const degraded = router.evaluate({
      method: 'GET',
      format: 'hls',
      sourceUrl: approvedRoute.sourceUrl,
      userAgent: 'Mozilla/5.0',
      enabled: true,
      edgeEnabled: true,
      excluded: false,
      requiresLegacy: false,
      isCooling: false,
      activeInFlight: 0,
      maxInFlight: 20,
      route: approvedRoute,
      directEdgeEnabled: true,
    });
    expect(degraded.target).toBe('node-legacy');
    expect(degraded.reason).toBe('degradedRoute');
  });

  it('keeps adaptive ABR fast without forcing 1080p, detects real stalls/decode/frozen frames, and tracks real QoE', () => {
    const saverAbr = computeFastAdaptiveAbrConfig({
      savedBandwidthBps: 8_000_000,
      netDefaultAbrEstimate: 6_000_000,
      netTier: 'saver',
      isTvClient: false,
      isLive: true,
      capLevelToPlayerSize: true,
    });
    expect(saverAbr.testBandwidth).toBe(false);
    expect(saverAbr.abrEwmaDefaultEstimate).toBeLessThanOrEqual(1_800_000);
    expect(saverAbr.capLevelToPlayerSize).toBe(true);

    expect(
      shouldTriggerStartupStallRecovery({
        elapsedSinceLoadMs: 7000,
        readyState: 1,
        videoWidth: 0,
        currentTime: 0,
        isLive: true,
        alreadyRecovered: false,
      })
    ).toBe(true);

    expect(
      isDecodeFatalOrRepeatedError({
        errorType: 'mediaError',
        errorDetail: 'fragParsingError',
        fatal: false,
        consecutiveDecodeErrors: 2,
      })
    ).toBe(true);

    expect(
      shouldTriggerFrozenFrameRecovery({
        isPlaying: true,
        paused: false,
        seeking: false,
        readyState: 3,
        videoWidth: 1280,
        decodedFrames: 120,
        lastDecodedFrames: 120,
        frozenElapsedMs: 7000,
        alreadyRecovered: false,
      })
    ).toBe(true);

    // Paused user must NEVER trigger frozen-frame recovery
    expect(
      shouldTriggerFrozenFrameRecovery({
        isPlaying: true,
        paused: true,
        seeking: false,
        readyState: 3,
        videoWidth: 1280,
        decodedFrames: 120,
        lastDecodedFrames: 120,
        frozenElapsedMs: 12000,
        alreadyRecovered: false,
      })
    ).toBe(false);

    const qoe = createPlaybackQoeTracker(1000);
    qoe.markRouteMode('turbostream-direct');
    expect(qoe.snapshot().hasRealFirstFrame).toBe(false);
    expect(qoe.recordFirstFrame(1850, 1280, 720, 1)).toBe(true);
    qoe.recordStallStart(5000);
    qoe.recordStallEnd(5600);
    qoe.recordEffectiveHeight(1080);

    const snap = qoe.snapshot(6000);
    expect(snap.hasRealFirstFrame).toBe(true);
    expect(snap.firstFrameMs).toBe(850);
    expect(snap.hasAudioContinuity).toBe(true);
    expect(snap.stallCount).toBe(1);
    expect(snap.totalStallMs).toBe(600);
    expect(snap.effectiveHeight).toBe(1080);
    expect(snap.routeMode).toBe('turbostream-direct');
    expect(withTurboBypassParam('/api/proxy-hls?url=abc')).toBe('/api/proxy-hls?url=abc&turbo_bypass=1');
  });
});
