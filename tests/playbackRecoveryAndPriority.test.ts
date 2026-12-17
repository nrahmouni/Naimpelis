import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StreamTrack } from '../src/types';
import {
  chooseLiveBackup,
  noteLiveResult,
  preferRecentLive,
  rankLiveBackups,
} from '../src/hooks/playback/liveBackup';
import { sortTdtTracksForProfile } from '../server/routes/iptv';
import { channelHealthMonitor } from '../server/services/channelHealthMonitor';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  channelHealthMonitor.clear();
});

describe('playback recovery, failover deduplication, and TDT track priority', () => {
  it('never prefers a track with recent failures even when marked priority or behind a proxy wrapper', () => {
    const degradedPriority = [
      {
        sig: {
          sourceUrl: '/api/providers/live/vod-4k/397609.m3u8',
          health: { status: 'degraded' as const, failCount: 1, qoeFailures: 1, checkedAt: 5000 },
        },
      },
      {
        sig: {
          sourceUrl: 'https://lge-lgla1.otteravision.com/lge/lgla1/lgla1.m3u8',
          health: { status: 'up' as const, latencyMs: 60, checkedAt: 5000 },
        },
      },
    ];
    expect(preferRecentLive('tdt-la1', degradedPriority, true, 6000, true)[0]).toBe(
      degradedPriority[1]
    );

    const upWithRecentFailCount = [
      {
        sig: {
          sourceUrl: '/api/providers/live/vod-4k/397519.m3u8',
          health: { status: 'up' as const, failCount: 0, qoeFailures: 1, checkedAt: 5000 },
        },
      },
      {
        sig: {
          sourceUrl: '/api/providers/live/24tv/182848.m3u8',
          health: { status: 'up' as const, failCount: 0, qoeFailures: 0, latencyMs: 220, checkedAt: 5000 },
        },
      },
    ];
    expect(preferRecentLive('mplus-laliga', upWithRecentFailCount, true, 6000, true)[0]).toBe(
      upWithRecentFailCount[1]
    );

    const proxyWrappedList = [
      { sig: { sourceUrl: '/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Fcdn.example%2Flive.m3u8' } },
      { sig: { sourceUrl: 'https://backup.example/clean.m3u8' } },
    ];
    noteLiveResult('tdt-test-wrap', 'https://cdn.example/live.m3u8?remux=1', false, 1000);
    expect(preferRecentLive('tdt-test-wrap', proxyWrappedList, true, 2000, false)[0]).toBe(
      proxyWrappedList[1]
    );
  });

  it('never retries the same underlying URL under a different label, wrapper, or resolvedStreamUrl', () => {
    const sharedCdn = 'https://cdn.example/shared/live.m3u8';
    const tracks: StreamTrack[] = [
      {
        id: 'primary-a',
        label: 'Señal Principal A',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/vod-4k/1001.m3u8',
        resolvedStreamUrl: sharedCdn,
        resolverType: 'tdt_hls',
      },
      {
        id: 'alias-b',
        label: 'Respaldo Otro Nombre (misma URL resuelta)',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/shark-pro/2002.m3u8',
        resolvedStreamUrl: `${sharedCdn}?remux=1`,
        resolverType: 'tdt_hls',
      },
      {
        id: 'alias-c',
        label: 'Respaldo Proxy (misma URL envuelta)',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: `/api/hls-proxy/stream.m3u8?url=${encodeURIComponent(sharedCdn)}`,
        resolverType: 'direct_hls',
      },
      {
        id: 'alias-d',
        label: 'Respaldo Directo (misma URL base)',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: sharedCdn,
        resolverType: 'direct_hls',
      },
      {
        id: 'real-alt',
        label: 'Señal Alternativa Real',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://distinct-cdn.example/alt/stream.m3u8',
        resolverType: 'direct_hls',
      },
    ];

    const failed = new Map<string, number>([
      ['/api/providers/live/vod-4k/1001.m3u8?remux=1', 1000],
    ]);
    const ranked = rankLiveBackups(tracks, 0, failed);
    expect(ranked).toEqual([4]);
  });

  it('switches immediately to a direct backup instead of waiting 2 seconds on a blocked proxy', async () => {
    vi.useFakeTimers();
    const request = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })
    );
    vi.stubGlobal('fetch', request);

    const urls = new Map<number, string>([
      [0, '/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Fblocked-proxy.example%2Fa.m3u8'],
      [1, 'https://lge-lgla1.otteravision.com/lge/lgla1/lgla1.m3u8'],
    ]);
    const picked = await chooseLiveBackup([0, 1], (i) => urls.get(i) || '', () => true);
    expect(picked).toBe(1);
    expect(request).not.toHaveBeenCalled();

    const multiBatchUrls = new Map<number, string>([
      [0, '/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Fblocked-1.example%2Fa.m3u8'],
      [1, '/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Fblocked-2.example%2Fb.m3u8'],
      [2, '/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Fblocked-3.example%2Fc.m3u8'],
      [3, '/api/providers/live/vod-4k/397609.m3u8'],
    ]);
    const multiBatchPromise = chooseLiveBackup(
      [0, 1, 2, 3],
      (i) => multiBatchUrls.get(i) || '',
      () => true
    );
    await vi.advanceTimersByTimeAsync(550);
    expect(await multiBatchPromise).toBe(3);
  });

  it('ranks verified up official TDT CDNs ahead of unverified/degraded Xtream feeds and DVR playlists', () => {
    const la1Tracks = [
      {
        id: 'la1-vod4k-fhd',
        label: 'VOD 4K · 1080p FHD (La 1)',
        lang: 'ES',
        quality: '1080p FHD',
        sourceUrl: '/api/providers/live/vod-4k/397609.m3u8',
        resolverType: 'tdt_hls' as const,
        health: { status: 'up' as const, latencyMs: 120, checkedAt: 100 },
      },
      {
        id: 'tdt-la1-sync-0',
        label: 'RTVE La 1 DVR',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://rtvelivestream.rtve.es/rtvesec/la1/la1_main_dvr.m3u8',
        resolverType: 'tdt_hls' as const,
        health: { status: 'up' as const, latencyMs: 110, checkedAt: 100 },
      },
      {
        id: 'la1-ottera',
        label: 'Señal Oficial FHD 1080p (La 1)',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://lge-lgla1.otteravision.com/lge/lgla1/lgla1.m3u8',
        resolverType: 'tdt_hls' as const,
        health: { status: 'up' as const, latencyMs: 54, checkedAt: 100 },
      },
    ];

    // Before live failure, explicit verified vod-4k stays prioritized.
    expect(sortTdtTracksForProfile(la1Tracks, 'tdt-la1', { isTvClient: false })[0].id).toBe(
      'la1-vod4k-fhd'
    );

    // After channelHealthMonitor records a 424 playback failure, fresher monitor state overrides stale tr.health.
    channelHealthMonitor.recordPlaybackFeedback('/api/providers/live/vod-4k/397609.m3u8', {
      failed: true,
    });
    const afterFailure = sortTdtTracksForProfile(la1Tracks, 'tdt-la1', { isTvClient: false });
    expect(afterFailure[0].id).toBe('la1-ottera');
    expect(afterFailure[1].id).toBe('tdt-la1-sync-0');
    expect(afterFailure[2].id).toBe('la1-vod4k-fhd');
  });
});
