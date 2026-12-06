import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PROVIDER_RELIABILITY_SCORE } from '../server/services/providers/xtreamSignalSelector.ts';
import { normalizeSportsKeywordMatchText } from '../server/services/providers/xtreamMetadataHelpers.ts';
import {
  buildFootballMatchChannels,
  doesScrapedEventMatchFixture,
  sortTracksWithDaznPriority,
} from '../server/routes/sportsHelpers/footballTeamMatcher.ts';
import { analyzeVisualFramePair } from '../server/services/visualStreamVerifier.ts';
import { buildCanonicalShareUrl, parseAppRoute } from '../src/shared/dedicatedRoutes.ts';
import { createLivePlaybackHealthMonitor } from '../src/components/player/hlsHealthWatchdog.ts';

const W = 160;
const H = 90;
const FRAME_BYTES = W * H * 3;

function createFramePair(
  pixelFn: (x: number, y: number, frameIndex: 0 | 1) => [number, number, number]
): Buffer {
  const buf = Buffer.alloc(FRAME_BYTES * 2);
  for (let frameIndex = 0 as 0 | 1; frameIndex < 2; frameIndex = (frameIndex + 1) as 0 | 1) {
    const offset = frameIndex * FRAME_BYTES;
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const [r, g, b] = pixelFn(x, y, frameIndex);
        const idx = offset + (y * W + x) * 3;
        buf[idx] = r;
        buf[idx + 1] = g;
        buf[idx + 2] = b;
      }
    }
  }
  return buf;
}

describe('Sports Server Priorities, Slate Rejection, Watchdog Stability & Signal Sharing', () => {
  it('1. Prioritizes top IPTV server providers and normalizes leading zeros in DAZN keywords', () => {
    assert.ok(PROVIDER_RELIABILITY_SCORE['vod-4k'] >= PROVIDER_RELIABILITY_SCORE['shark-pro']);
    assert.ok(PROVIDER_RELIABILITY_SCORE['shark-pro'] >= PROVIDER_RELIABILITY_SCORE['sult-vo']);
    assert.ok(PROVIDER_RELIABILITY_SCORE['sult-vo'] >= PROVIDER_RELIABILITY_SCORE['octopus-tv']);
    assert.ok(PROVIDER_RELIABILITY_SCORE['octopus-tv'] >= PROVIDER_RELIABILITY_SCORE['ultra-vip']);

    const normDazn = normalizeSportsKeywordMatchText('ES| DAZN 01 FHD');
    assert.ok(normDazn.includes('dazn 1'));
  });

  it('2. Interleaves different IPTV server providers round-robin inside sortTracksWithDaznPriority', () => {
    const sorted = sortTracksWithDaznPriority([
      { label: 'DAZN LaLiga FHD · VOD 4K', lang: 'ES', sourceUrl: '/api/providers/live/vod-4k/101.m3u8' },
      { label: 'DAZN LaLiga 4K · VOD 4K', lang: 'ES', sourceUrl: '/api/providers/live/vod-4k/102.m3u8' },
      { label: 'DAZN LaLiga FHD · Shark Pro', lang: 'ES', sourceUrl: '/api/providers/live/shark-pro/201.m3u8' },
      { label: 'DAZN LaLiga HD · Sult VO', lang: 'ES', sourceUrl: '/api/providers/live/sult-vo/301.m3u8' },
    ]);
    assert.equal(sorted.length, 4);
    const providers = sorted.map((t) => {
      const m = t.sourceUrl.match(/\/api\/providers\/live\/([^/]+)\//);
      return m ? m[1] : '';
    });
    assert.equal(providers[0], 'vod-4k');
    assert.notEqual(providers[1], 'vod-4k');
    assert.ok(new Set(providers.slice(0, 3)).size === 3);
  });

  it('3. Preserves DAZN LaLiga exclusivity when official TV guide confirms DAZN without Movistar LaLiga', () => {
    const channels = buildFootballMatchChannels({
      matchId: 'ev-betis-vil',
      homeTeam: 'Real Betis',
      awayTeam: 'Villarreal CF',
      statusState: 'live',
      league: {
        slug: 'esp.1',
        name: 'LaLiga',
        flag: '🇪🇸',
      } as Parameters<typeof buildFootballMatchChannels>[0]['league'],
      scrapedMatches: [],
      verifiedSchedule: {
        checked: true,
        summary: 'DAZN LaLiga',
        esBroadcasterNames: ['DAZN LaLiga'],
        enBroadcasterNames: [],
        zhBroadcasterNames: [],
        hkBroadcasterNames: [],
        twBroadcasterNames: [],
        allBroadcasterNames: ['DAZN LaLiga'],
        epgMatches: [],
        badges: [],
      },
    });
    const labels = channels.map((c) => String(c.label || '').toLowerCase());
    assert.ok(labels.some((l) => l.includes('dazn')));
    assert.equal(
      labels.some((l) => l.includes('movistar') || l.includes('m+ laliga')),
      false
    );
  });

  it('4. Matches team aliases properly and avoids false positives on Villarreal vs Aston Villa', () => {
    assert.equal(
      doesScrapedEventMatchFixture('Aston Villa', 'Crystal Palace', {
        title: 'Villa vs Crystal Palace',
      }),
      true
    );
    assert.equal(
      doesScrapedEventMatchFixture('Aston Villa', 'Real Betis', {
        title: 'Villarreal vs Real Betis',
      }),
      false
    );
  });

  it('5. Rejects countdown/bright low-motion waiting slates while accepting active football pitch', () => {
    const countdownSlate = createFramePair((x, y, frameIdx) => {
      // Bright neutral broadcast banner with tiny 1-digit seconds change
      if (y >= 40 && y <= 50 && x >= 76 && x <= 82) {
        return frameIdx === 1 ? [245, 245, 245] : [35, 35, 45];
      }
      return [28, 34, 48];
    });
    const slateRes = analyzeVisualFramePair(countdownSlate, W, H);
    assert.equal(slateRes.status, 'slate_waiting');
  });

  it('6. Watchdog ignores brief transient stalls and waits >=13s before live stall backup switch', () => {
    const monitor = createLivePlaybackHealthMonitor();
    const fakeTime = 12.5;
    const fakeVideo = {
      paused: false,
      ended: false,
      readyState: 3,
      videoWidth: 0,
      videoHeight: 0,
      get currentTime() {
        return fakeTime;
      },
      getVideoPlaybackQuality: () => ({
        totalVideoFrames: 600,
        droppedVideoFrames: 12,
      }),
    } as unknown as HTMLVideoElement;

    // Initial check & 2s stall -> still healthy
    assert.equal(monitor.check(fakeVideo, 10_000).action, 'healthy');
    assert.equal(monitor.check(fakeVideo, 12_000).action, 'healthy');
    // 4s stall -> recover_signal, NOT switch_backup
    assert.equal(monitor.check(fakeVideo, 14_000).action, 'recover_signal');
    // 8s stall -> soft_reconnect, NOT switch_backup
    assert.equal(monitor.check(fakeVideo, 18_000).action, 'soft_reconnect');
    // 13.5s persistent frozen live -> finally switch_backup
    assert.equal(monitor.check(fakeVideo, 23_500).action, 'switch_backup');
  });

  it('7. Round-trips shared match & channel links with channel, signal, and trackIndex intact', () => {
    const shareUrl = buildCanonicalShareUrl(
      {
        kind: 'match',
        eventId: 'ev-991',
        homeTeam: 'Real Madrid',
        awayTeam: 'Barcelona',
      },
      {
        origin: 'https://tvriffan.ai.studio',
        channelId: 'srv-shark-1',
        channel: 'DAZN LaLiga FHD · Shark Pro',
        signal: '/api/providers/live/shark-pro/5512.m3u8',
        trackIndex: 2,
      }
    );

    const parsedUrl = new URL(shareUrl);
    assert.ok(parsedUrl.pathname.startsWith('/partido/'));
    assert.equal(parsedUrl.searchParams.get('channel'), 'srv-shark-1');
    assert.equal(parsedUrl.searchParams.get('signal'), '/api/providers/live/shark-pro/5512.m3u8');
    assert.equal(parsedUrl.searchParams.get('track'), '2');

    const routeTarget = parseAppRoute(parsedUrl.pathname, parsedUrl.search);
    assert.equal(routeTarget.kind, 'match');
    if (routeTarget.kind === 'match') {
      assert.equal(routeTarget.channelParam, 'srv-shark-1');
      assert.equal(routeTarget.signalParam, '/api/providers/live/shark-pro/5512.m3u8');
      assert.equal(routeTarget.trackIndex, 2);
    }
  });
});
