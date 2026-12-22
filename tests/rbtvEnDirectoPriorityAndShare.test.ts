import { describe, expect, it } from 'vitest';
import {
  detectRbtvChannelLang,
  getRbtvChannelPriorityTier,
  parseRbtvTrackId,
  prioritizeRbtvChannels,
  selectRbtvChannelsToResolve,
  selectSharedMatchTrackIndex,
} from '../shared/rbtvChannelPriority';
import { buildSportsMatchFromRbtv } from '../src/components/rbtv/rbtvFixtureSignals';
import { buildCanonicalRoute, parseAppRoute } from '../src/shared/dedicatedRoutes';
import { useAppStore } from '../src/store/useAppStore';
import type { RbtvLiveMatchItem, RbtvMatchStreamsResponse } from '../src/components/rbtv/rbtvTypes';

const sampleMatch: RbtvLiveMatchItem = {
  matchId: 4539511,
  sportType: 1,
  sportSlug: 'football',
  kickoffMs: Date.parse('2026-12-22T19:45:00.000Z'),
  statusCode: 2,
  phase: 'live',
  statusLabel: 'En directo',
  minuteText: "52'",
  title: 'Inter de Milán vs S.S. Lazio',
  competitionId: 33,
  competitionName: 'Serie A',
  competitionLogoUrl: '',
  countryName: 'Italia',
  countryFlagUrl: '',
  homeTeam: { id: 10, name: 'Inter de Milán', logoUrl: '' },
  awayTeam: { id: 20, name: 'S.S. Lazio', logoUrl: '' },
  homeScore: 1,
  awayScore: 0,
  hasStream: true,
  streamCount: 8,
  relativePath: '/football/inter-lazio.html',
};

describe('RBTV+ En directo channel priority (Movistar2 > Movistar > Spanish > rest)', () => {
  it('ranks Movistar2 first, then Movistar, then Spain Spanish, then LATAM Spanish, then English/other', () => {
    expect(getRbtvChannelPriorityTier('Movistar2')).toBe(0);
    expect(getRbtvChannelPriorityTier('RBTV+ · Movistar2 (Mirror 1)')).toBe(0);
    expect(getRbtvChannelPriorityTier('Movistar LaLiga')).toBe(1);
    expect(getRbtvChannelPriorityTier('Movistar')).toBe(1);
    expect(getRbtvChannelPriorityTier('M+ Liga de Campeones')).toBe(1);
    expect(getRbtvChannelPriorityTier('DAZN ES')).toBe(2);
    expect(getRbtvChannelPriorityTier('LaLiga TV Bar')).toBe(2);
    expect(getRbtvChannelPriorityTier('Canal Español')).toBe(2);
    expect(getRbtvChannelPriorityTier('ESPN Deportes')).toBe(3);
    expect(getRbtvChannelPriorityTier('DSports')).toBe(3);
    expect(getRbtvChannelPriorityTier('1X EN')).toBe(4);
    expect(getRbtvChannelPriorityTier('Fubo US')).toBe(4);
    expect(getRbtvChannelPriorityTier('beIN Sports AR')).toBe(4);
    expect(getRbtvChannelPriorityTier('LaLiga TV UK')).toBe(4);
  });

  it('infers ES / LAT / EN languages accurately so Movistar2 is tagged ES instead of UND/OTRO', () => {
    expect(detectRbtvChannelLang('Movistar2')).toBe('ES');
    expect(detectRbtvChannelLang('Movistar LaLiga')).toBe('ES');
    expect(detectRbtvChannelLang('DAZN ES')).toBe('ES');
    expect(detectRbtvChannelLang('ESPN Deportes')).toBe('LAT');
    expect(detectRbtvChannelLang('1X EN')).toBe('EN');
    expect(detectRbtvChannelLang('Fubo US')).toBe('EN');
    expect(detectRbtvChannelLang('Feed 99')).toBe('UND');
  });

  it('promotes Movistar2 from signal #7 to signal #0 (Principal) in buildSportsMatchFromRbtv', () => {
    const resolved: RbtvMatchStreamsResponse = {
      success: true,
      matchId: sampleMatch.matchId,
      sportType: 1,
      embedFallbacks: [],
      channels: [
        {
          streamId: 1001,
          siteType: 2001,
          status: 1,
          label: '1X EN',
          signedPrimaryUrl: 'https://cdn.example/1x-p.m3u8',
          signedBackupUrls: ['https://cdn.example/1x-b0.m3u8'],
          referer: 'https://zac21.superabbit77hd.xyz/',
        },
        {
          streamId: 1002,
          siteType: 2001,
          status: 1,
          label: 'Fubo US',
          signedPrimaryUrl: 'https://cdn.example/fubo-p.m3u8',
          signedBackupUrls: ['https://cdn.example/fubo-b0.m3u8'],
          referer: 'https://zac21.superabbit77hd.xyz/',
        },
        {
          streamId: 1003,
          siteType: 2001,
          status: 1,
          label: 'ESPN Deportes',
          signedPrimaryUrl: 'https://cdn.example/espnd-p.m3u8',
          signedBackupUrls: [],
          referer: 'https://zac21.superabbit77hd.xyz/',
        },
        {
          streamId: 1004,
          siteType: 2001,
          status: 1,
          label: 'Movistar',
          signedPrimaryUrl: 'https://cdn.example/m1-p.m3u8',
          signedBackupUrls: [],
          referer: 'https://zac21.superabbit77hd.xyz/',
        },
        {
          streamId: 1045588,
          siteType: 2001,
          status: 1,
          label: 'Movistar2',
          signedPrimaryUrl: 'https://cdn.example/m2-p.m3u8',
          signedBackupUrls: ['https://cdn.example/m2-b0.m3u8'],
          referer: 'https://zac21.superabbit77hd.xyz/',
        },
      ],
    };

    const built = buildSportsMatchFromRbtv(sampleMatch, resolved);
    expect(built.channels[0].id).toBe('rbtv-live-4539511-1045588-p');
    expect(built.channels[0].label).toBe('RBTV+ · Movistar2');
    expect(built.channels[0].lang).toBe('ES');
    expect(built.channels[1].id).toBe('rbtv-live-4539511-1045588-b0');
    expect(built.channels[2].label).toBe('RBTV+ · Movistar');
    expect(built.channels[3].label).toBe('RBTV+ · ESPN Deportes');
    expect(built.channels[3].lang).toBe('LAT');
    expect(built.channels[4].label).toBe('RBTV+ · 1X EN');
    expect(built.channels[4].lang).toBe('EN');
  });

  it('selects Movistar2 before slicing top 6 on server and always retains shared requiredStreamId', () => {
    const upstream = [
      { streamId: 1, label: '1X EN' },
      { streamId: 2, label: 'Fubo US' },
      { streamId: 3, label: 'Sky Sports UK' },
      { streamId: 4, label: 'beIN FR' },
      { streamId: 5, label: 'DAZN DE' },
      { streamId: 6, label: 'SportTV PT' },
      { streamId: 7, label: 'BT Sport UK' },
      { streamId: 8, label: 'Movistar2' },
      { streamId: 9, label: 'Optus AU' },
    ];

    const prioritized = prioritizeRbtvChannels(upstream);
    expect(prioritized[0].label).toBe('Movistar2');

    const selected = selectRbtvChannelsToResolve(upstream, 6, 9);
    expect(selected[0].label).toBe('Movistar2');
    expect(selected.some((ch) => ch.streamId === 8)).toBe(true);
    expect(selected.some((ch) => ch.streamId === 9)).toBe(true);
  });
});

describe('Fútbol default En directo tab & routing', () => {
  it('defaults futbolTab in app store to rbtv (En directo)', () => {
    expect(useAppStore.getInitialState().futbolTab).toBe('rbtv');
  });

  it('routes /deportes and /futbol to En directo (rbtv) and /deportes/partidos to Partidos (matches)', () => {
    expect(parseAppRoute('/deportes', '')).toMatchObject({
      kind: 'world',
      world: 'futbol',
      futbolTab: 'rbtv',
    });
    expect(parseAppRoute('/futbol', '')).toMatchObject({
      kind: 'world',
      world: 'futbol',
      futbolTab: 'rbtv',
    });
    expect(parseAppRoute('/deportes/en-directo', '')).toMatchObject({
      kind: 'world',
      world: 'futbol',
      futbolTab: 'rbtv',
    });
    expect(parseAppRoute('/deportes/partidos', '')).toMatchObject({
      kind: 'world',
      world: 'futbol',
      futbolTab: 'matches',
    });
    expect(buildCanonicalRoute({ kind: 'world', world: 'futbol', futbolTab: 'matches' })).toBe(
      '/deportes/partidos'
    );
  });
});

describe('Shared RBTV match & signal deep-link resolution', () => {
  it('parses shared RBTV track IDs and matches the exact signal even when signalParam has an expired token', () => {
    const sharedUrl =
      '/partido/inter-de-milan-vs-s-s-lazio?channel=rbtv-live-4539511-1045588-b0&signal=%2Fapi%2Fhls-proxy%2Fstream.m3u8%3Furl%3Dhttps%253A%252F%252Fexpired-token.example%252Findex.m3u8&track=7';
    const parsed = parseAppRoute(
      sharedUrl.split('?')[0],
      '?' + sharedUrl.split('?')[1]
    );
    expect(parsed.kind).toBe('match');
    if (parsed.kind !== 'match') return;

    expect(parseRbtvTrackId(parsed.channelParam)).toEqual({
      matchId: 4539511,
      streamId: 1045588,
      variant: 'b0',
    });

    const freshTracks = [
      {
        id: 'rbtv-live-4539511-1045588-p',
        label: 'RBTV+ · Movistar2',
        sourceUrl: '/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Ffresh-token.example%2Fp.m3u8',
      },
      {
        id: 'rbtv-live-4539511-1045588-b0',
        label: 'RBTV+ · Movistar2 (Mirror 1)',
        sourceUrl: '/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Ffresh-token.example%2Fb0.m3u8',
      },
      {
        id: 'rbtv-live-4539511-1001-p',
        label: 'RBTV+ · 1X EN',
        sourceUrl: '/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Ffresh-token.example%2F1x.m3u8',
      },
    ];

    const picked = selectSharedMatchTrackIndex(freshTracks, {
      channelParam: parsed.channelParam,
      signalParam: parsed.signalParam,
      trackIndex: parsed.trackIndex,
    });
    expect(picked).toEqual({ index: 1, explicit: true });

    // If mirror b0 disappeared on refresh, falls back to same streamId primary (-p)
    const withoutMirror = freshTracks.filter((t) => !t.id.endsWith('-b0'));
    const fallbackSameStream = selectSharedMatchTrackIndex(withoutMirror, {
      channelParam: parsed.channelParam,
      signalParam: parsed.signalParam,
      trackIndex: parsed.trackIndex,
    });
    expect(fallbackSameStream).toEqual({ index: 0, explicit: true });
  });
});
