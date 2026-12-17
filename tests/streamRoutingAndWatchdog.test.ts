import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { classifyHttpOrMediaFailure } from '../src/utils/videoPlaybackStateMachine.ts';
import { createLivePlaybackHealthMonitor } from '../src/components/player/hlsHealthWatchdog';

describe('Stream routing, Nginx 424 bypass & player startup watchdog regressions', () => {
  it('gives a previously playing live stream time to recover before escalating', () => {
    const monitor = createLivePlaybackHealthMonitor({ continuityFirst: true });
    const video = { paused: false, seeking: false, currentTime: 50, videoWidth: 1280, readyState: 2 } as HTMLVideoElement;
    expect(monitor.check(video, 1000).action).toBe('healthy');
    expect(monitor.check(video, 8000).action).toBe('recover_signal');
    expect(monitor.check(video, 16000).action).toBe('healthy');
    expect(monitor.check(video, 26000).action).toBe('soft_reconnect');
    expect(monitor.check(video, 45000).action).toBe('healthy');
    expect(monitor.check(video, 46000).action).toBe('switch_backup');
    video.currentTime = 51;
    expect(monitor.check(video, 47000).action).toBe('healthy');
  });
  it('does not apply startup black-screen failover to an established live session', () => {
    const monitor = createLivePlaybackHealthMonitor({ continuityFirst: true });
    const video = { paused: false, seeking: false, currentTime: 0, videoWidth: 0, readyState: 0 } as HTMLVideoElement;
    expect(monitor.check(video, 1000).action).toBe('healthy');
    expect(monitor.check(video, 8000).action).toBe('recover_signal');
    expect(monitor.check(video, 16000).action).toBe('healthy');
    expect(monitor.check(video, 26000).action).toBe('soft_reconnect');
    expect(monitor.check(video, 46000).action).toBe('switch_backup');
  });

  it('keeps UI presentation and startup checks from interrupting active live playback', () => {
    const read = (file: string) => fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
    const player = read('src/components/NativeCinemaPlayer.tsx');
    const engine = read('src/components/player/useHlsPlaybackEngine.ts');
    const viewport = read('src/components/player/PlayerViewportContent.tsx');
    expect(player).toContain('if (videoState.isLive && !isExtracting) return;');
    expect(engine).toContain('decodedLive || visualRecoveryRequested');
    expect(engine).toContain('frozenElapsed >= 25_000');
    expect(engine).not.toContain('triggerBackgroundZappingWarmup');
    expect(viewport).toContain('!recoveringPresentedLive');
    expect(read('src/components/player/PlayerStageOverlays.tsx')).toContain('Recuperando emisión');
  });

  it('prioritizes recent signal health over static catalog ordering and remembers sustained live playback', () => {
    const read = (file: string) => fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
    const selector = read('src/components/player/LiveSignalSwitcher.tsx');
    expect(selector.indexOf('const healthDiff = aHealth - bHealth')).toBeLessThan(
      selector.indexOf('const prioDiff = sourcePriority(a.tr) - sourcePriority(b.tr)')
    );
    const engine = read('src/components/player/useHlsPlaybackEngine.ts');
    expect(engine).toContain('nowFrameMs - healthyClockSince >= 30_000');
    expect(engine).toContain('noteLiveResult(videoState.channelId || videoState.title, raw, true, nowFrameMs)');
    expect(engine).toContain('lastStableLiveRecordedAt = nowFrameMs');
  });

  it('classifies HTTP 424 as retryable network error requiring re-resolution', () => {
    const res = classifyHttpOrMediaFailure({ httpStatus: 424 });
    expect(res.kind).toBe('network');
    expect(res.retryable).toBe(true);
    expect(res.requiresReResolution).toBe(true);
  });

  it('keeps /api/iptv/live relative unless abs=1 and appends ?abs=1 on /riffantv.m3u', () => {
    const iptvSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/routes/iptv.ts'), 'utf8');
    expect(iptvSrc).toContain("const publicOrigin = req.query.abs === '1' ? getPublicOrigin(req) : '';");
    expect(iptvSrc).toContain('/api/iptv/live/${encodeURIComponent(ch.id)}.m3u8?abs=1');
    expect(iptvSrc).toContain("res.status(424).send('Canal temporalmente sin señal disponible')");
  });

  it('uses HTTP 424 instead of 502 on live/proxy failure endpoints so Nginx never serves warmup HTML', () => {
    const providerRoutes = fs.readFileSync(
      path.resolve(process.cwd(), 'server/routes/providersRoutes.ts'),
      'utf8'
    );
    const hlsProxy = fs.readFileSync(
      path.resolve(process.cwd(), 'server/routes/proxies/hlsProxyHandler.ts'),
      'utf8'
    );
    const tsProxy = fs.readFileSync(
      path.resolve(process.cwd(), 'server/routes/proxies/tsProxyHandler.ts'),
      'utf8'
    );
    expect(providerRoutes).toContain('res.status(424).json');
    expect(hlsProxy).toContain('status: 424');
    expect(tsProxy).toContain('res.status(424)');
  });

  it('protects 1-slot Xtream viewers from background warmup contention', () => {
    const warmupSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/services/streamWarmupService.ts'),
      'utf8'
    );
    expect(warmupSrc).toContain('providerId && isProviderViewerActive(providerId)');
    expect(warmupSrc.indexOf('providerId && isProviderViewerActive(providerId)')).toBeLessThan(
      warmupSrc.indexOf('const res = await readWarmupResource(resolvedUrl')
    );
  });

  it('protects 1-slot Xtream viewers from probe contention and marks interlaced feeds mseIncompatible', () => {
    const xtreamSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/services/providers/xtreamMultiProviderService.ts'),
      'utf8'
    );
    const probeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/services/channelHealthProbe.ts'),
      'utf8'
    );
    expect(xtreamSrc).toContain('hasActiveDvbSessionForAccount(tsUrl)');
    expect(xtreamSrc).toContain('isProviderViewerActive(provider.id)');
    expect(xtreamSrc).toContain('mseIncompatible = Boolean(isHevcOr10Bit || !isBrowserAudio || isInterlaced)');
    expect(probeSrc).toContain('isProviderViewerActive(targetProviderId)');
  });

  it('keeps stable live-edge distance, pre-manifest timer, and live black-screen failover', () => {
    const engineSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/player/useHlsPlaybackEngine.ts'),
      'utf8'
    );
    expect(engineSrc).toContain('liveSyncDurationCount: isDvbLiveUrl');
    expect(engineSrc).toContain('? (useLowLatency ? 2 : 3)');
    expect(engineSrc).toContain('? (useLowLatency ? 2 : 4)');
    expect(engineSrc).toContain('hls.config.liveSyncDurationCount = useLowLatency ? 2 : isDvbLiveUrl ? 3 : 4');
    expect(engineSrc).toContain('Date.now() - healthyClockSince >= 30_000');
    expect(engineSrc).toContain('Math.min(Math.floor((isTvClient ? 60 : 120) / td), count - 2)');
    expect(engineSrc).toContain('isTvClient ? 60 : 120');
    expect(engineSrc).toContain('createLivePlaybackHealthMonitor({ continuityFirst: true })');
    expect(engineSrc).toContain('hls.startLoad(video.currentTime > 0 ? video.currentTime : -1)');
    expect(engineSrc).toContain('manifest_startup_timeout');
    expect(engineSrc).toContain('live_startup_black_screen');
    expect(engineSrc).toContain('errResponseCode === 424');
  });

  it('exempts 502/503/504 external proxy routes from opening serviceMesh circuits and avoids brokenLiveStreamCache poisoning on active viewer skips', () => {
    const meshSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/gateway/serviceMesh.ts'),
      'utf8'
    );
    const xtreamSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/services/providers/xtreamMultiProviderService.ts'),
      'utf8'
    );
    const webglSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/player/WebGlVideoEnhancerCanvas.tsx'),
      'utf8'
    );
    expect(meshSrc).toContain('res.statusCode === 502 || res.statusCode === 503 || res.statusCode === 504');
    expect(xtreamSrc).toContain('probeSkippedActiveViewerSet');
    expect(xtreamSrc).toContain('probeInlinePlaylistFirstSegmentCodec');
    expect(webglSrc).toContain('gl.readPixels');
  });
});
