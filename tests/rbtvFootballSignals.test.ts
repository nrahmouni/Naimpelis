import { describe, expect, it } from 'vitest';
import type { FootballMatchboardItem, StreamTrack } from '../src/types';
import type { RbtvLiveMatchItem, RbtvMatchStreamsResponse } from '../src/components/rbtv/rbtvTypes';
import { buildSportsMatchFromRbtv, findUniqueRbtvFootballFixture, mergeRbtvFootballSignals } from '../src/components/rbtv/rbtvFixtureSignals';

const kickoffMs = 1800000000000;
const fixture = { id: 'fb-123', eventId: '123', statusState: 'live', leagueSlug: 'esp.1',
  leagueName: 'LaLiga', groupTitle: 'España: LaLiga', homeTeam: 'Athletic Club', awayTeam: 'Real Betis',
  kickoffMs, channels: [] } as FootballMatchboardItem;
const native = { matchId: 456, sportType: 1, phase: 'live', hasStream: true, kickoffMs,
  title: 'Athletic Bilbao vs Real Betis Balompié', competitionName: 'Spanish Primera Division', countryName: 'Spain',
  homeTeam: { id: 1, name: 'Athletic Bilbao', logoUrl: '' }, awayTeam: { id: 2, name: 'Real Betis Balompié', logoUrl: '' },
  homeScore: 0, awayScore: 0 } as RbtvLiveMatchItem;

const url = (i: number, mirror: number) => 'https://video.example.com/test/' + i + '/' + mirror + '.m3u8';
const response: RbtvMatchStreamsResponse = { success: true, matchId: native.matchId, sportType: 1, embedFallbacks: [],
  channels: Array.from({length: 8}, (_, idx) => ({
    streamId: idx + 1, siteType: 1, status: 1, label: 'Licensed feed ' + (idx + 1),
    signedPrimaryUrl: url(idx, 0), signedBackupUrls: [url(idx, 1)], referer: 'https://video.example.com/',
  })) };
const existing: StreamTrack[] = [{ id: 'old-1', label: 'Existing', lang: 'ES', sourceUrl: '/existing.m3u8', resolverType: 'direct_hls' }];

describe('RBTV native match list in normal football', () => {
  it('matches different IDs using both teams, competition and kickoff', () => {
    expect(findUniqueRbtvFootballFixture(fixture, [native])?.matchId).toBe(456);
    expect(findUniqueRbtvFootballFixture({...fixture, awayTeam:'Real Betis Women'}, [native])).toBeUndefined();
    expect(findUniqueRbtvFootballFixture({...fixture, leagueSlug:'esp.2', leagueName:'LaLiga 2',groupTitle:'LaLiga 2'}, [native])).toBeUndefined();
    expect(findUniqueRbtvFootballFixture({...fixture, kickoffMs: kickoffMs + 16 * 60000}, [native])).toBeUndefined();
    expect(findUniqueRbtvFootballFixture(fixture, [native, {...native, matchId: 457}])).toBeUndefined();
    expect(findUniqueRbtvFootballFixture({...fixture, statusState:'finished'}, [native])).toBeUndefined();
  });
  it('preserves all 16 independently selectable primary and mirror tracks plus existing feeds', () => {
    const tracks = buildSportsMatchFromRbtv(native,response).channels;
    expect(tracks).toHaveLength(16);
    const combined = mergeRbtvFootballSignals(existing, tracks);
    expect(combined).toHaveLength(17);
    expect(combined.slice(0,16).map(t=>t.id)).toEqual(tracks.map(t=>t.id));
    expect(combined[1].label).toContain('Mirror 1');
    expect(combined[16]).toEqual(existing[0]);
  });
  it('replaces stale native tracks, keeps other providers and deduplicates repeated sources', () => {
    const tracks = buildSportsMatchFromRbtv(native,response).channels;
    expect(mergeRbtvFootballSignals([...existing,...tracks], [])).toEqual(existing);
    expect(mergeRbtvFootballSignals([...existing,...tracks], [...tracks,tracks[0]])).toHaveLength(17);
  });
});
