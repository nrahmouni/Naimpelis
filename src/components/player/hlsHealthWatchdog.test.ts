import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createLivePlaybackHealthMonitor,
  pickBestCleanSatelliteTrackIndex,
} from './hlsHealthWatchdog.ts';

function createMockVideo(overrides?: Partial<{ currentTime: number; paused: boolean; readyState: number; videoWidth: number }>): HTMLVideoElement {
  return {
    currentTime: overrides?.currentTime ?? 10,
    paused: overrides?.paused ?? false,
    readyState: overrides?.readyState ?? 1,
    videoWidth: overrides?.videoWidth ?? 1280,
    videoHeight: 720,
    getVideoPlaybackQuality: () => ({ totalVideoFrames: 500, droppedVideoFrames: 0 }),
  } as unknown as HTMLVideoElement;
}

describe('hlsHealthWatchdog sub-second recovery & strict track failover', () => {
  it('escalates stalls sub-second: 350ms recover_signal -> 1200ms soft_reconnect -> 2800ms switch_backup', () => {
    const monitor = createLivePlaybackHealthMonitor();
    const video = createMockVideo({ currentTime: 12.5, readyState: 1 });

    // Initial tick establishes baseline currentTime at t=1000
    const r0 = monitor.check(video, 1_000);
    assert.equal(r0.action, 'healthy');

    // +350ms frozen -> recover_signal
    const r350 = monitor.check(video, 1_360);
    assert.equal(r350.action, 'recover_signal');
    assert.equal(r350.isStalled, true);

    // +1200ms frozen -> soft_reconnect
    const r1200 = monitor.check(video, 2_210);
    assert.equal(r1200.action, 'soft_reconnect');
    assert.equal(r1200.isStalled, true);

    // +2800ms frozen -> switch_backup
    const r2800 = monitor.check(video, 3_820);
    assert.equal(r2800.action, 'switch_backup');
    assert.equal(r2800.isStalled, true);

    // Advancing frame resets stall counter cleanly
    const movingVideo = createMockVideo({ currentTime: 13.0, readyState: 3 });
    const rNext = monitor.check(movingVideo, 4_000);
    assert.equal(rNext.action, 'healthy');
    assert.equal(rNext.isStalled, false);
  });

  it('rejects wrong multiplex / foreign tracks during automatic backup failover', () => {
    const tracks = [
      { id: 'cur', label: 'M+ LaLiga Main', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/provA/1', resolverType: 'tdt_hls' as const },
      { id: 'wrong-mux', label: 'M+ LaLiga 2 FHD', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/ultra-vip/2', resolverType: 'tdt_hls' as const },
      { id: 'foreign', label: 'M+ LaLiga LATAM', lang: 'LAT', quality: '1080p', sourceUrl: '/api/providers/live/vod-4k/3', resolverType: 'tdt_hls' as const },
      { id: 'clean-backup', label: 'M+ LaLiga Backup', lang: 'ES', quality: '1080p', sourceUrl: '/api/providers/live/shark-pro/4.m3u8', resolverType: 'tdt_hls' as const },
    ];

    const picked = pickBestCleanSatelliteTrackIndex(
      tracks,
      0,
      new Set<string>(),
      { title: 'M+ LaLiga' }
    );
    assert.equal(picked, 3);
  });
});
