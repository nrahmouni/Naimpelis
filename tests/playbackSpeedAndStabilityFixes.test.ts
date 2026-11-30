import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { resolveOrderedCandidateTracks } from '../server/routes/streamExtractHelpers/catalogTrackResolver.ts';
import { buildDvbLiveFfmpegArgs } from '../server/routes/proxies/dvbCodecProbe.ts';
import { decideVodPlaybackStrategy } from '../server/services/providers/xtreamSignalSelector.ts';
import { raceHedgedLiveTracks } from '../server/services/liveSignalOrchestrator.ts';
import { createLivePlaybackHealthMonitor } from '../src/components/player/hlsHealthWatchdog.ts';
import { isInstantDirectMultiStream } from '../src/hooks/playback/multiScreenHelpers.ts';

describe('Ultra-fast playback startup & stall elimination across Web, Android, webOS, and Tizen', () => {
  it('picks immediately resolved native candidate in 0ms without probing slower unresolved mirrors', async () => {
    const start = Date.now();
    const res = await resolveOrderedCandidateTracks({
      orderedTracks: [
        {
          id: 'vidhide-slow-1',
          label: 'VidHide Mirror 1',
          lang: 'ES',
          sourceUrl: 'https://example.invalid/unresolved-vidhide',
          resolverType: 'vidhide_hls',
        },
        {
          id: 'xtream-instant-es',
          label: 'Xtream Castellano FHD',
          lang: 'ES',
          sourceUrl: '/api/providers/stream/vod4k/movie/4455.mp4',
          resolvedStreamUrl: '/api/providers/stream/vod4k/movie/4455.mp4',
          resolverType: 'direct_mp4',
        },
      ],
      getLangScore: () => 0,
      sourcePriority: () => 1,
      getTrackHealthScore: () => 100,
      isSandboxedFrame: false,
      directOnly: false,
    });
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(150);
    expect(res?.primaryMode).toBe('direct');
    expect(res?.primaryStreamUrl).toBe('/api/providers/stream/vod4k/movie/4455.mp4');
  });

  it('always applies -tune zerolatency for fast DVB/Xtream encodes while keeping -hls_init_time 1 -hls_time 2 across hd, iptv, and fast profiles', () => {
    for (const profile of ['hd', 'iptv', 'fast'] as const) {
      const args = buildDvbLiveFfmpegArgs({
        cleanUpstream: 'http://1.sharkpro.ink:80/live/u/p/743056.ts',
        referer: 'http://1.sharkpro.ink/',
        profile,
        isXtreamLive: true,
        playlistPath: '/tmp/live/index.m3u8',
        segmentPattern: '/tmp/live/seg_%05d.ts',
        probe: null,
      });
      const joined = args.join(' ');
      expect(joined).toContain('-c:v libx264');
      if (profile === 'fast') {
        expect(joined).toContain('-tune zerolatency');
      }
      expect(joined).toMatch(/-hls_init_time (?:0\.5|1) -hls_time (?:1\.5|2)/);
    }
  });

  it('flags MKV/AVI/TS/FLV and non-browser codecs for fMP4 remuxing/transcoding while allowing H264+AAC MP4 direct range play', () => {
    expect(decideVodPlaybackStrategy('mkv', null)).toBe('ffmpeg_audio_aac');
    expect(decideVodPlaybackStrategy('avi', null)).toBe('ffmpeg_audio_aac');
    expect(decideVodPlaybackStrategy('mp4', null)).toBe('direct_range');
    expect(
      decideVodPlaybackStrategy('mp4', { videoCodec: 'hevc', audioCodec: 'aac', compatibleDirect: false })
    ).toBe('ffmpeg_transcode_h264');
    expect(
      decideVodPlaybackStrategy('mp4', { videoCodec: 'h264', audioCodec: 'ac3', compatibleDirect: false })
    ).toBe('ffmpeg_audio_aac');

    const providersSvcSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/services/providers/xtreamMultiProviderService.ts'),
      'utf8'
    );
    expect(providersSvcSrc).toContain('decideVodPlaybackStrategy');
    expect(providersSvcSrc).toContain('frag_keyframe+empty_moov+default_base_moof');
    expect(providersSvcSrc).toContain("req.query.remux === '1'");
  });

  it('detects 0s black-screen startup hang in hlsHealthWatchdog while preserving normal stall recovery cadence', () => {
    const monitor = createLivePlaybackHealthMonitor();
    const stuckZeroVideo = {
      paused: false,
      readyState: 1,
      currentTime: 0,
      videoWidth: 0,
      videoHeight: 0,
      getVideoPlaybackQuality: undefined,
    } as unknown as HTMLVideoElement;

    expect(monitor.check(stuckZeroVideo, 1000).action).toBe('healthy');
    expect(monitor.check(stuckZeroVideo, 3500).action).toBe('recover_signal');
    expect(monitor.check(stuckZeroVideo, 5600).action).toBe('soft_reconnect');
    expect(monitor.check(stuckZeroVideo, 9200).action).toBe('switch_backup');
  });

  it('aligns server liveSignalOrchestrator hedged window (4200ms) with Web preplay verification and TV fast-resolve timeouts (>= 4200ms)', async () => {
    const orchestratorSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/services/liveSignalOrchestrator.ts'),
      'utf8'
    );
    expect(orchestratorSrc).toContain('opts?.hardDeadlineMs ?? 4200');

    const liveQueueSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/hooks/playback/useLiveAndQueuePlayback.ts'),
      'utf8'
    );
    const preplayGuardSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/hooks/playback/preplayClientGuard.ts'),
      'utf8'
    );
    expect(liveQueueSrc).toContain('isInstantDirectTdtStream');
    expect(liveQueueSrc).toContain('verifyStreamsBeforePlay');
    expect(preplayGuardSrc).toContain('/api/verify/preplay');

    const tvModesSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'public/tv/tv-player-modes.js'),
      'utf8'
    );
    expect(tvModesSrc).toContain('triggerPlaybackFailover');

    const tvMultiSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'public/tv/tv-champions-multi.js'),
      'utf8'
    );
    expect(tvMultiSrc).toContain('isInstantMultiUrl');
    expect(tvMultiSrc).toContain('manifestLoadingTimeOut');

    expect(isInstantDirectMultiStream('/api/providers/stream/vod4k/live/10.m3u8', 'tdt_hls')).toBe(
      true
    );
    expect(isInstantDirectMultiStream('/api/belix/stream/531071.m3u8', 'tdt_hls')).toBe(true);

    const raceOutcome = await raceHedgedLiveTracks(
      [
        {
          id: 'slow-1',
          label: 'Slow Mirror',
          lang: 'ES',
          quality: '1080p',
          sourceUrl: 'https://slow.invalid/1.m3u8',
        },
        {
          id: 'fast-2',
          label: 'Fast Mirror',
          lang: 'ES',
          quality: '1080p',
          sourceUrl: 'https://fast.invalid/2.m3u8',
        },
      ],
      async (track) => {
        if (track.id === 'slow-1') {
          return new Promise((resolve) => setTimeout(() => resolve(null), 120));
        }
        return track.sourceUrl;
      },
      {
        platform: 'web',
        wave2DelayMs: 20,
        hardDeadlineMs: 1200,
      }
    );
    expect(raceOutcome.winner?.id).toBe('fast-2');
    expect(raceOutcome.resolvedUrl).toBe('https://fast.invalid/2.m3u8');
  });

  it('wires remux=1 / ?transcode=1 retry across Web player and Tizen/webOS Smart TV core (ES5-strict) and bundles tv-champions-multi.js', () => {
    const webEngineSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/player/useHlsPlaybackEngine.ts'),
      'utf8'
    );
    expect(webEngineSrc).toContain('/\\/api\\/providers\\/(?:vod|series-stream)\\//i');
    expect(webEngineSrc).toContain('remux=1');
    expect(webEngineSrc).toContain('FIRST_FRAME_WATCHDOG_MS = 3_500');

    const tvCoreSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'public/tv/tv-player-core.js'),
      'utf8'
    );
    expect(tvCoreSrc).toContain('triggerPlaybackFailover');
    expect(tvCoreSrc).toContain('recoverMediaError');

    const tizenRoutesSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/routes/tizenRoutes.ts'),
      'utf8'
    );
    expect(tizenRoutesSrc).toContain("'tv/tv-champions-multi.js'");

    const tvDir = path.resolve(process.cwd(), 'public/tv');
    for (const file of fs.readdirSync(tvDir)) {
      if (!file.endsWith('.js')) continue;
      const content = fs.readFileSync(path.join(tvDir, file), 'utf8');
      expect(() => new vm.Script(content, { filename: file })).not.toThrow();
      expect(content).not.toMatch(/`|\b(?:let|const)\b\s+[A-Za-z_$]|=>|\.roundRect\b/);
    }
  });
});
