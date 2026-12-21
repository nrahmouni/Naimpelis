import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { verifyM3u8AudioAndVideo } from '../server/extractors/h264FrameValidator.ts';
import { ChannelHealthMonitor, type FetchLike } from '../server/services/channelHealthMonitor.ts';
import { DEFAULT_PROVIDER_SUMMARIES } from '../src/config/publicProviderSummaries.ts';
import { DEFAULT_PROVIDERS } from '../server/config/defaultProviders.ts';

describe('Pre-Playback Signal Engine, Audio Guard & Zero Credential Leak', () => {
  it('rejects video-only HLS manifests lacking an audio codec or audio media group', async () => {
    const videoOnlyManifest = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-STREAM-INF:BANDWIDTH=3500000,RESOLUTION=1920x1080,FRAME-RATE=50,CODECS="avc1.64002a"',
      'https://cdn.example.com/live/1080p.m3u8',
    ].join('\n');

    const res = await verifyM3u8AudioAndVideo(
      videoOnlyManifest,
      'https://cdn.example.com/live/master.m3u8',
      'https://cdn.example.com/'
    );

    expect(res.ok).toBe(false);
    expect(res.hasAudio).toBe(false);
    expect(res.reason).toBe('silent_no_audio_track');
  });

  it('prewarms flagship channels while excluding the DVB headend and notifying health listeners', async () => {
    const monitor = new ChannelHealthMonitor();
    const probedUrls: string[] = [];
    const notifications: Array<{ up: number; down: number }> = [];

    const unsubscribe = monitor.onHealthChange(() => {
      const s = monitor.getSummary();
      notifications.push({ up: s.counts.up, down: s.counts.down });
    });

    const mockFetch: FetchLike = async (input) => {
      probedUrls.push(String(input));
      return {
        ok: true,
        status: 200,
        text: async () => '#EXTM3U\n#EXT-X-VERSION:3\n',
      };
    };

    await monitor.prewarmFlagshipSignals(
      [
        {
          id: 'tdt-antena3',
          channels: [
            {
              id: 'a3-dvb',
              label: 'DVB',
              lang: 'ES',
              sourceUrl: 'http://90.163.85.113:8093/stream/20/index.m3u8',
              resolverType: 'tdt_hls',
            },
            {
              id: 'a3-cdn',
              label: 'CDN FHD',
              lang: 'ES',
              sourceUrl: 'https://cdn-es.example.com/a3/index.m3u8',
              resolverType: 'tdt_hls',
            },
          ],
        },
      ],
      8,
      { fetchImpl: mockFetch }
    );

    unsubscribe();

    expect(probedUrls).toEqual(['https://cdn-es.example.com/a3/index.m3u8']);
    expect(probedUrls.some((u) => u.includes('90.163.85.113:8093'))).toBe(false);
    expect(monitor.getSummary().counts.up).toBe(1);
    expect(notifications.length).toBeGreaterThanOrEqual(1);
  });

  it('keeps publicProviderSummaries and client UI free of Xtream credentials or panel URLs', () => {
    const publicJson = JSON.stringify(DEFAULT_PROVIDER_SUMMARIES);
    for (const provider of DEFAULT_PROVIDERS) {
      expect(publicJson).not.toContain(provider.baseUrl);
      for (const acc of provider.accounts) {
        expect(publicJson).not.toContain(acc.username);
        expect(publicJson).not.toContain(acc.password);
      }
    }

    const bentoPath = path.resolve(process.cwd(), 'src/components/home/EntryHomeBentoGrid.tsx');
    const bentoSource = fs.readFileSync(bentoPath, 'utf8');
    expect(bentoSource).toContain('publicProviderSummaries');
    expect(bentoSource).not.toContain('config/defaultProviders');
  });

  it('keeps audio track telemetry, backup stream switch & ABR persistence wired in useHlsPlaybackEngine', () => {
    const enginePath = path.resolve(
      process.cwd(),
      'src/components/player/useHlsPlaybackEngine.ts'
    );
    const source = fs.readFileSync(enginePath, 'utf8');
    expect(source).toContain('riffan_abr_bw_bps');
    expect(source).toContain('videoState.backupStreamUrl');
    expect(source).toContain('frameStats.audioCount');
    expect(source).toContain('manifestHasAudioCodec');
    expect(source).not.toContain("triggerBackupSwitch('live_no_audio_decoded'");
    expect(source).toContain('/api/metrics/qoe');
  });
});
