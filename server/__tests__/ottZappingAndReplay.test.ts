import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach } from 'vitest';
import { WebSocket } from 'ws';
import type { SpanishTdtChannelDef } from '../data/tdtTypes.ts';
import type { TrackHealthInfo } from '../services/channelHealthMonitor.ts';
import {
  buildWarmupPlan,
  executeStreamWarmup,
  MOVISTAR_LALIGA_CHANNEL_ID,
  MOVISTAR_LALIGA_DIAL,
  MOVISTAR_LALIGA_PRIMARY_TRACK_ID,
  MOVISTAR_LALIGA_PRIMARY_TRACK_URL,
  resolveNeighborChannelIds,
  selectBestHealthyTrack,
} from '../services/streamWarmupService.ts';
import {
  buildReplayPlaylist,
  clearReplayBuffer,
  getReplayGlobalStats,
  getReplaySegment,
  getReplayStatus,
  ingestReplaySegment,
} from '../services/liveReplayRingBuffer.ts';
import {
  loadUserRecentChannels,
  loadUserVodResume,
  recordUserRecentChannel,
  upsertUserVodResume,
} from '../db/repositories.ts';
import { cleanupCastPeer, handleCastMessage } from '../ws/handlers/castHandlers.ts';
import type { RoomHubContext } from '../ws/handlers/types.ts';
import { parseSubtitleCues, resolveDualSubtitleFrame } from '../../src/utils/dualSubtitles.ts';

function makeChannel(id: string, dial: number, name: string, urls: string[]): SpanishTdtChannelDef {
  return {
    id,
    dial,
    name,
    shortMark: id.slice(0, 5).toUpperCase(),
    brandTone: '#00a8e8',
    network: 'TestNet',
    category: 'movistar',
    quality: '1080p FHD',
    description: name,
    channels: urls.map((u, idx) => ({
      id: id === MOVISTAR_LALIGA_CHANNEL_ID && idx === 0 ? MOVISTAR_LALIGA_PRIMARY_TRACK_ID : `${id}-${idx}`,
      label: `${name} Signal ${idx + 1}`,
      lang: 'ES',
      sourceUrl: u,
      quality: '1080p',
      resolverType: 'tdt_hls' as const,
    })),
  };
}

const SAMPLE_CHANNELS: SpanishTdtChannelDef[] = [
  makeChannel('la1', 1, 'La 1', ['https://cdn.example/la1/index.m3u8']),
  makeChannel('antena3', 3, 'Antena 3', ['https://cdn.example/a3/index.m3u8']),
  makeChannel(MOVISTAR_LALIGA_CHANNEL_ID, MOVISTAR_LALIGA_DIAL, 'Movistar LaLiga TV', [
    MOVISTAR_LALIGA_PRIMARY_TRACK_URL,
    'https://backup.example/laliga-backup-1.m3u8',
    'https://backup.example/laliga-backup-2.m3u8',
  ]),
  makeChannel('dazn-laliga', 55, 'DAZN LaLiga', ['https://cdn.example/dazn/index.m3u8']),
  makeChannel('mplus-champions', 60, 'M+ Liga de Campeones', ['https://cdn.example/ucl/index.m3u8']),
];

describe('OTT Warmup Priority #1 (DIAL 54), Neighbor Prefetch & Health Failover', () => {
  it('always pins Movistar LaLiga TV (DIAL 54 / mplus-laliga) at Priority #1 regardless of input order', () => {
    const plan = buildWarmupPlan({
      channels: SAMPLE_CHANNELS,
      currentChannelId: 'dazn-laliga',
      recentChannelIds: ['la1', 'antena3'],
      requestedIds: ['mplus-champions'],
    });

    expect(plan.priorityOne.channelId).toBe(MOVISTAR_LALIGA_CHANNEL_ID);
    expect(plan.priorityOne.dial).toBe(MOVISTAR_LALIGA_DIAL);
    expect(plan.priorityOne.priority).toBe(1);
    expect(plan.priorityOne.reason).toBe('priority_1_dial54');
    expect(plan.priorityOne.primarySourceUrl).toBe(MOVISTAR_LALIGA_PRIMARY_TRACK_URL);
    expect(plan.targets[0].channelId).toBe(MOVISTAR_LALIGA_CHANNEL_ID);
  });

  it('resolves N-1 and N+1 zapping neighbors accurately including wrap-around', () => {
    const mid = resolveNeighborChannelIds(SAMPLE_CHANNELS, 'dazn-laliga');
    expect(mid.prevChannelId).toBe(MOVISTAR_LALIGA_CHANNEL_ID);
    expect(mid.nextChannelId).toBe('mplus-champions');

    const firstWrap = resolveNeighborChannelIds(SAMPLE_CHANNELS, 'la1');
    expect(firstWrap.prevChannelId).toBe('mplus-champions');
    expect(firstWrap.nextChannelId).toBe('antena3');
  });

  it('performs transparent health-score failover when primary track is down', () => {
    const healthMap = new Map<string, TrackHealthInfo>([
      [MOVISTAR_LALIGA_PRIMARY_TRACK_URL, { status: 'down', failCount: 3, checkedAt: Date.now() }],
      ['https://backup.example/laliga-backup-1.m3u8', { status: 'degraded', latencyMs: 1800, failCount: 1, checkedAt: Date.now() }],
      ['https://backup.example/laliga-backup-2.m3u8', { status: 'up', latencyMs: 220, failCount: 0, checkedAt: Date.now() }],
    ]);

    const laLiga = SAMPLE_CHANNELS.find((c) => c.id === MOVISTAR_LALIGA_CHANNEL_ID);
    expect(laLiga).toBeDefined();

    const selected = selectBestHealthyTrack(
      MOVISTAR_LALIGA_CHANNEL_ID,
      laLiga ? laLiga.channels : [],
      (url) => healthMap.get(url)
    );

    expect(selected.primary?.sourceUrl).toBe('https://backup.example/laliga-backup-2.m3u8');
    expect(selected.primaryStatus).toBe('up');
    expect(selected.ordered[selected.ordered.length - 1]?.sourceUrl).toBe(MOVISTAR_LALIGA_PRIMARY_TRACK_URL);
  });

  it('preheats only neighbors that do not compete for the playing account', async () => {
    const calls: string[] = [];
    const result = await executeStreamWarmup({
      reason: 'zapping_neighbor',
      currentChannelId: 'active',
      channels: [
        makeChannel('before', 1, 'Before', ['/api/providers/live/test/1.m3u8']),
        makeChannel('active', 2, 'Active', ['/api/providers/live/test/2.m3u8']),
        makeChannel('after', 3, 'After', ['https://example.test/other.m3u8']),
      ],
      fetchImpl: async url => { calls.push(url); return new Response(null, {status:503}); },
      awaitNetwork: true,
    });
    expect(result.targets.map(t => t.channelId)).toEqual(['after']);
    expect(calls).toEqual(['https://example.test/other.m3u8']);
  });

  it('warms Priority #1 manifest and initial TS segment first during executeStreamWarmup', async () => {
    const fetchedUrls: string[] = [];
    const mockFetch = async (url: string): Promise<Response> => {
      fetchedUrls.push(url);
      if (url.endsWith('.m3u8')) {
        return new Response(
          '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.000,\nseg0.ts\n',
          { status: 200, headers: { 'content-type': 'application/vnd.apple.mpegurl' } }
        );
      }
      return new Response(new Uint8Array([0x47, 0x40, 0x11, 0x10]), {
        status: 200,
        headers: { 'content-type': 'video/mp2t' },
      });
    };

    const warm = () => executeStreamWarmup({
      channels: SAMPLE_CHANNELS,
      currentChannelId: 'la1',
      localOrigin: 'http://127.0.0.1:3000',
      fetchImpl: mockFetch,
      awaitNetwork: true,
      maxTargets: 3,
    });

    const [result, joined] = await Promise.all([warm(), warm()]);
    expect(joined.warmedChannelIds).toEqual(result.warmedChannelIds);
    expect(fetchedUrls.filter(url => url.includes(MOVISTAR_LALIGA_PRIMARY_TRACK_URL))).toHaveLength(1);
    expect(result.ok).toBe(true);
    expect(result.priorityOne.channelId).toBe(MOVISTAR_LALIGA_CHANNEL_ID);
    expect(fetchedUrls[0]).toContain(MOVISTAR_LALIGA_PRIMARY_TRACK_URL);
    expect(result.warmedChannelIds[0]).toBe(MOVISTAR_LALIGA_CHANNEL_ID);
    expect(result.segmentsPrefetched).toBeGreaterThanOrEqual(1);
  });
});

describe('-25s Instant Live Replay Ring-Buffer', () => {
  beforeEach(() => {
    clearReplayBuffer();
  });

  it('buffers rolling MPEG-TS segments, builds valid #EXTM3U playlist, and serves segments', () => {
    for (let i = 1; i <= 7; i += 1) {
      const payload = Buffer.alloc(188 * 2, 0x47);
      ingestReplaySegment('mplus-laliga', {
        seq: i,
        durationSec: 4,
        buffer: payload,
      });
    }

    const status = getReplayStatus('mplus-laliga');
    expect(status.available).toBe(true);
    expect(status.segmentCount).toBe(7);
    expect(status.bufferedSeconds).toBe(28);
    expect(status.oldestSeq).toBe(1);
    expect(status.newestSeq).toBe(7);

    const playlist = buildReplayPlaylist('mplus-laliga');
    expect(playlist).toContain('#EXTM3U');
    expect(playlist).toContain('#EXT-X-MEDIA-SEQUENCE:1');
    expect(playlist).toContain('/api/live-replay/mplus-laliga/seg/7.ts');

    const seg = getReplaySegment('mplus-laliga', 5);
    expect(seg).not.toBeNull();
    expect(seg?.buffer.length).toBe(376);
  });

  it('caps segment window per channel so heap usage stays bounded', () => {
    for (let i = 1; i <= 25; i += 1) {
      ingestReplaySegment('dazn-laliga', {
        seq: i,
        durationSec: 4,
        buffer: Buffer.alloc(1024, 0x47),
      });
    }

    const status = getReplayStatus('dazn-laliga');
    expect(status.segmentCount).toBeLessThanOrEqual(12);
    expect(status.newestSeq).toBe(25);
    expect(getReplaySegment('dazn-laliga', 1)).toBeNull();
    expect(getReplayGlobalStats().totalBytes).toBeLessThanOrEqual(
      getReplayGlobalStats().maxGlobalBytes
    );
  });
});

describe('User Recent Channels & VOD Resume Persistence (LRU/DB Repository)', () => {
  it('stores and retrieves recent channels ordered by most recently watched', async () => {
    const uid = `test-user-recent-${Date.now()}`;
    await recordUserRecentChannel(uid, {
      channelId: 'la1',
      channelName: 'La 1',
      sourceUrl: '/api/hls-proxy?url=la1',
      dial: 1,
      logoUrl: null,
      watchedAt: 1000,
    });
    await recordUserRecentChannel(uid, {
      channelId: MOVISTAR_LALIGA_CHANNEL_ID,
      channelName: 'Movistar LaLiga TV',
      sourceUrl: MOVISTAR_LALIGA_PRIMARY_TRACK_URL,
      dial: MOVISTAR_LALIGA_DIAL,
      logoUrl: null,
      watchedAt: 2000,
    });

    const list = await loadUserRecentChannels(uid, 5);
    expect(list.length).toBeGreaterThanOrEqual(2);
    expect(list[0].channelId).toBe(MOVISTAR_LALIGA_CHANNEL_ID);
    expect(list[0].dial).toBe(MOVISTAR_LALIGA_DIAL);
  });

  it('upserts and loads VOD resume progress cleanly', async () => {
    const uid = `test-user-vod-${Date.now()}`;
    await upsertUserVodResume(uid, {
      itemId: 'movie-999',
      mediaType: 'movie',
      tmdbId: 999,
      title: 'Interstellar',
      poster: '/poster.jpg',
      backdrop: '/backdrop.jpg',
      season: null,
      episode: null,
      resumeTimeSec: 1840,
      durationSec: 10140,
      deviceKind: 'web',
    });

    const items = await loadUserVodResume(uid, 10);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].itemId).toBe('movie-999');
    expect(items[0].resumeTimeSec).toBe(1840);
  });
});

describe('Second-Screen Real-Time WebSocket Remote Control', () => {
  function createMockSocket() {
    const sent: Array<{ type: string; payload: Record<string, unknown> }> = [];
    const ws = {
      readyState: WebSocket.OPEN,
      send(raw: string) {
        sent.push(JSON.parse(raw));
      },
    } as unknown as WebSocket;
    return { ws, sent };
  }

  const dummyCtx = {} as unknown as RoomHubContext;

  it('pairs TV receiver + mobile controller and forwards SECOND_SCREEN_COMMAND with ACK', () => {
    const tv = createMockSocket();
    const mobile = createMockSocket();
    const stranger = createMockSocket();

    try {
      handleCastMessage(
        'CAST_REGISTER_RECEIVER',
        { code: '5454', deviceName: 'OLED Living Room', platform: 'webos', enabled: true },
        tv.ws,
        dummyCtx
      );

      handleCastMessage(
        'CAST_SENDER_JOIN',
        { code: '5454', senderId: 'mob-1', senderName: 'iPhone Pro' },
        mobile.ws,
        dummyCtx
      );

      // Unpaired client must be rejected
      handleCastMessage(
        'SECOND_SCREEN_COMMAND',
        { code: '5454', command: 'replay_25s' },
        stranger.ws,
        dummyCtx
      );
      expect(stranger.sent.some((m) => m.type === 'CAST_ERROR')).toBe(true);

      // Paired mobile sends channel_switch & replay_25s
      handleCastMessage(
        'SECOND_SCREEN_COMMAND',
        {
          code: '5454',
          command: 'channel_switch',
          channelId: MOVISTAR_LALIGA_CHANNEL_ID,
          channelName: 'Movistar LaLiga TV',
          sourceUrl: MOVISTAR_LALIGA_PRIMARY_TRACK_URL,
        },
        mobile.ws,
        dummyCtx
      );
      handleCastMessage(
        'SECOND_SCREEN_COMMAND',
        { code: '5454', command: 'replay_25s' },
        mobile.ws,
        dummyCtx
      );

      const forwarded = tv.sent.filter((m) => m.type === 'SECOND_SCREEN_COMMAND');
      expect(forwarded.length).toBe(2);
      expect(forwarded[0].payload.command).toBe('channel_switch');
      expect(forwarded[0].payload.channelId).toBe(MOVISTAR_LALIGA_CHANNEL_ID);
      expect(forwarded[1].payload.command).toBe('replay_25s');

      const acks = mobile.sent.filter((m) => m.type === 'SECOND_SCREEN_ACK');
      expect(acks.length).toBe(2);
      expect(acks[1].payload.ok).toBe(true);
    } finally {
      cleanupCastPeer(mobile.ws);
      cleanupCastPeer(tv.ws);
    }
  });
});

describe('Dual Subtitles Pure Synchronizer', () => {
  it('parses WebVTT/SRT cues and synchronizes primary + secondary lines with offset', () => {
    const esVtt = `WEBVTT\n\n00:00:02.000 --> 00:00:05.000\nGolazo por la escuadra\n\n00:00:08.000 --> 00:00:11.000\nFin de la primera parte`;
    const enSrt = `1\n00:00:02,000 --> 00:00:05,000\n<i>Top corner screamer</i>\n`;

    const primary = parseSubtitleCues(esVtt);
    const secondary = parseSubtitleCues(enSrt);

    const frame = resolveDualSubtitleFrame({
      primaryCues: primary,
      secondaryCues: secondary,
      currentTimeSec: 3.5,
    });

    expect(frame.primaryText).toBe('Golazo por la escuadra');
    expect(frame.secondaryText).toBe('Top corner screamer');

    const shifted = resolveDualSubtitleFrame({
      primaryCues: primary,
      secondaryCues: secondary,
      currentTimeSec: 7.5,
      primaryOffsetSec: 1.0,
    });
    expect(shifted.primaryText).toBe('Fin de la primera parte');
    expect(shifted.secondaryText).toBeNull();
  });
});

describe('Smart TV (/tv) Non-Game Scripts Strict ES5 Compliance', () => {
  const tvDir = path.resolve(process.cwd(), 'public', 'tv');
  const tvFiles = fs
    .readdirSync(tvDir)
    .filter((f) => f.endsWith('.js') && !f.startsWith('tv-games'));

  it('verifies all non-game public/tv/*.js files avoid ES6+ syntax', () => {
    expect(tvFiles.length).toBeGreaterThan(0);

    for (const file of tvFiles) {
      const fullPath = path.join(tvDir, file);
      const source = fs.readFileSync(fullPath, 'utf8');
      // Strip single-line and block comments before syntax audit
      const stripped = source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');

      expect(() => new Function(source)).not.toThrow();
      expect(stripped, `${file} contains const/let`).not.toMatch(/\b(?:const|let)\s+[A-Za-z_$]/);
      expect(stripped, `${file} contains arrow function`).not.toMatch(/=>/);
      expect(stripped, `${file} contains template literal`).not.toMatch(/`/);
      expect(stripped, `${file} contains optional chaining`).not.toMatch(/\?\./);
      expect(stripped, `${file} contains nullish coalescing`).not.toMatch(/\?\?/);
      expect(stripped, `${file} contains async function`).not.toMatch(/\basync\s+function\b/);
    }
  });
});
