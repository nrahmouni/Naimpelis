import { channelHealthMonitor } from '../server/services/channelHealthMonitor.ts';
import express from 'express';
import http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  curateSportsTracks,
  getCuratedRbtvChannels,
  getCuratedRbtvOverviewData,
  isDisallowedRbtvTrack,
} from '../server/services/rbtv/rbtvLiveCurator.ts';
import { getPermanent247SportsMatches } from '../server/routes/sportsHelpers/sportsChannels247.ts';
import { registerPrePlaybackRoutes } from '../server/services/prePlaybackVerifier.ts';

afterEach(() => vi.restoreAllMocks());

async function postPreplay(body: Record<string, unknown>) {
  const app = express();
  app.use(express.json());
  registerPrePlaybackRoutes(app);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  try {
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/verify/preplay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as Record<string, any> };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('RBTV+ curator, 24/7 ordering & fastMode extraction guard', () => {
  it('excludes broken hosts and prevents cross-mixing unrelated curated channel streams', () => {
    const channels = getCuratedRbtvChannels();
    expect(channels.length).toBeGreaterThanOrEqual(15);

    for (const ch of channels) {
      expect(ch.channels.length).toBeGreaterThan(0);
      for (const sig of ch.channels) {
        expect(isDisallowedRbtvTrack(sig)).toBe(false);
        expect(sig.sourceUrl).not.toMatch(/streamxhd\.click|r2\.amml\.in|nellaiiptv\.com/i);
      }
    }

    const ucl = channels.find((c) => c.id === 'rbtv-mplus-champions');
    expect(ucl).toBeDefined();
    expect(ucl!.channels.some((s) => /beIN_Sports_Xtra/i.test(s.sourceUrl))).toBe(false);

    const mplusLaliga = channels.find((c) => c.id === 'rbtv-mplus-laliga');
    expect(mplusLaliga).toBeDefined();
    expect(mplusLaliga!.channels.some((s) => /397519\.m3u8/.test(s.sourceUrl))).toBe(true);
    expect(mplusLaliga!.channels.some((s) => /daznf1|742674/i.test(s.sourceUrl))).toBe(false);
  });

  it('keeps permanent 24/7 feeds clean of dead upstream hosts', () => {
    const muxes = getPermanent247SportsMatches();
    expect(muxes.length).toBeGreaterThanOrEqual(4);
    for (const m of muxes) {
      expect(m.channels.length).toBeGreaterThan(0);
      for (const ch of m.channels) {
        expect(ch.sourceUrl).not.toMatch(/r2\.amml\.in|nellaiiptv\.com|shark-pro\/742789/i);
      }
    }
    const f1 = muxes.find((m) => m.id === 'mux-f1-motor');
    expect(f1?.channels[0]?.sourceUrl).toContain('/shark-pro/742674.m3u8');
  });

  it('accepts hydrated board matches override cleanly in getCuratedRbtvOverviewData', () => {
    const cleaned = curateSportsTracks([
      {
        id: 'bad-click',
        label: 'Bad',
        sourceUrl: 'https://streamxhd.click/channel/?id=dsports',
        resolverType: 'sports_channel',
      },
      {
        id: 'good-dsports',
        label: 'DSports HD',
        sourceUrl: 'https://streamxhd1.com/live1.php?stream=dsports',
        resolverType: 'sports_channel',
      },
    ]);
    expect(cleaned).toHaveLength(1);
    expect(cleaned[0].id).toBe('good-dsports');

    const overview = getCuratedRbtvOverviewData([], [
      {
        id: 'board-1',
        title: 'Real Madrid vs Barcelona',
        competition: 'LaLiga EA Sports',
        sport: 'soccer',
        time: "52'",
        isLive: true,
        is247Channel: false,
        channels: [
          {
            id: 'rm-1',
            label: 'M+ LaLiga HD',
            lang: 'ES',
            quality: '1080p',
            sourceUrl: '/api/providers/live/vod-4k/397519.m3u8',
            resolverType: 'tdt_hls',
          },
        ],
      },
    ]);
    expect(overview.liveMatches.length).toBe(1);
    expect(overview.liveMatches[0].title).toBe('Real Madrid vs Barcelona');
  });

  it('never returns unextracted sports_channel HTML URLs as resolvedStreamUrl or backupStreamUrl in fastMode', async () => {
    const { status, json } = await postPreplay({
      channelName: 'RBTV+ · DSports',
      preferLang: 'ES',
      preferSelectedSignal: true,
      fastMode: true,
      tracks: [
        {
          id: 'rbtv-dsports',
          label: 'RBTV+ · DSports',
          lang: 'ES',
          sourceUrl: 'https://streamxhd1.com/live1.php?stream=dsports',
          resolverType: 'sports_channel',
        },
        {
          id: 'rbtv-espn',
          label: 'RBTV+ · ESPN',
          lang: 'ES',
          sourceUrl: 'https://streamxhd1.com/live1.php?stream=espn',
          resolverType: 'sports_channel',
        },
      ],
    });

    expect(status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.fastMode).toBe(true);
    expect(json.verification.signalVerified).toBe(false);
    expect(json.resolvedStreamUrl).toBeUndefined();
    expect(json.backupStreamUrl).toBeNull();
    expect(json.healthyBackupUrls).toEqual([]);
  });

  it('uses a fresh same-language backup ahead of an unchecked primary, without switching languages', async () => {
    const urls = ['unchecked', 'english', 'spanish'].map(name => 'https://example.test/' + name + '.m3u8');
    const health = vi.spyOn(channelHealthMonitor, 'getTrackHealth').mockImplementation(url =>
      url === urls[0] ? undefined : { status: 'up', checkedAt: Date.now(), hasVideo: true });
    try {
      const { json } = await postPreplay({
        channelName: 'Canal', preferLang: 'ES', fastMode: true,
        tracks: urls.map((sourceUrl, i) => ({
          sourceUrl, id: String(i), label: 'Canal', resolverType: 'direct_hls', lang: i === 1 ? 'EN' : 'ES',
        })),
      });
      expect(json.fastMode).toBe(true);
      expect(json.selectedTrackIndex).toBe(2);
      expect(json.resolvedStreamUrl).toBe(urls[2]);
      expect(json.healthyBackupUrls).toEqual([]);
    } finally { health.mockRestore(); }
  });

  it('still returns direct proxy URLs instantaneously in fastMode when available', async () => {
    vi.spyOn(channelHealthMonitor, 'getTrackHealth').mockReturnValue({
      status: 'up', hasVideo: true, checkedAt: Date.now(),
    });
    const { status, json } = await postPreplay({
      channelName: 'M+ LaLiga',
      preferLang: 'ES',
      fastMode: true,
      tracks: [
        {
          id: 't-1',
          label: 'M+ LaLiga 1080p',
          lang: 'ES',
          sourceUrl: '/api/providers/live/vod-4k/397519.m3u8',
          resolverType: 'tdt_hls',
        },
        {
          id: 't-2',
          label: 'Backup HLS',
          lang: 'ES',
          sourceUrl: '/api/providers/live/shark-pro/729724.m3u8',
          resolverType: 'tdt_hls',
        },
      ],
    });

    expect(status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.fastMode).toBe(true);
    expect(json.resolvedStreamUrl).toBe('/api/providers/live/vod-4k/397519.m3u8');
    expect(json.backupStreamUrl).toBe('/api/providers/live/shark-pro/729724.m3u8');
  });
});
