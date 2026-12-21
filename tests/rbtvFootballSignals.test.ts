import { describe, expect, it, vi } from 'vitest';
import type { FootballMatchboardItem, StreamTrack } from '../src/types';
import type { RbtvLiveMatchItem, RbtvMatchStreamsResponse } from '../src/components/rbtv/rbtvTypes';
import { buildSportsMatchFromRbtv, findUniqueRbtvFootballFixture, mergeRbtvFootballSignals, resolveRbtvFootballSignals, retainSportsPlayerSignals } from '../src/components/rbtv/rbtvFixtureSignals';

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
    expect(findUniqueRbtvFootballFixture(fixture, [{...native, hasStream:false}])?.matchId).toBe(456);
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
  it('preserves the last native list when a refresh finds nothing, and deduplicates IDs', () => {
    const tracks = buildSportsMatchFromRbtv(native,response).channels;
    expect(mergeRbtvFootballSignals([...existing,...tracks], [])).toEqual([...tracks,...existing]);
    expect(mergeRbtvFootballSignals([...existing,...tracks], [...tracks,tracks[0]])).toHaveLength(17);
  });
  it('regression: Famalicão vs FC Porto matches Famalicao vs Oporto and provider league variants', () => {
    const normal = {...fixture, homeTeam:'Famalicão', awayTeam:'FC Porto', leagueSlug:'por.1',
      leagueName:'Liga Portugal Betclic', groupTitle:'Portugal: Liga Portugal', kickoffMs:undefined,
      kickoffIso:new Date(kickoffMs).toISOString()};
    const provider = {...native, homeTeam:{...native.homeTeam!,name:'Famalicao'},
      awayTeam:{...native.awayTeam!,name:'Oporto'}, competitionName:'Portuguese Primeria Liga',countryName:'Portugal'};
    expect(findUniqueRbtvFootballFixture(normal,[provider])?.matchId).toBe(456);
    expect(findUniqueRbtvFootballFixture({...normal,awayTeam:'FC Porto B'},[provider])).toBeUndefined();
    expect(findUniqueRbtvFootballFixture({...normal,kickoffIso:'2026-12-21T19:30:00'},[provider])).toBeUndefined();
    expect(findUniqueRbtvFootballFixture({...normal,leagueSlug:'por.2',leagueName:'Liga Portugal 2',groupTitle:'Liga Portugal 2'},[provider])).toBeUndefined();
  });
  it('handles club prefixes, suffixes and common abbreviations without ignoring squad qualifiers', () => {
    const normal = {...fixture,homeTeam:'Manchester United FC',awayTeam:'Newcastle United',leagueSlug:'eng.1',leagueName:'Premier League',groupTitle:'England'};
    const provider = {...native,homeTeam:{...native.homeTeam!,name:'Man Utd'},awayTeam:{...native.awayTeam!,name:'Newcastle Utd'},competitionName:'English Premier League',countryName:'England'};
    expect(findUniqueRbtvFootballFixture(normal,[provider])?.matchId).toBe(456);
    expect(findUniqueRbtvFootballFixture({...normal,homeTeam:'Manchester United U21'},[provider])).toBeUndefined();
    expect(findUniqueRbtvFootballFixture({...normal,awayTeam:'Newcastle United Women'},[provider])).toBeUndefined();
  });
  it('keeps 15 RBTV signals plus 8 independent original signals even if URLs overlap and preplay discards tracks', () => {
    const fifteen = buildSportsMatchFromRbtv(native,{...response,channels:response.channels.map((c,i)=>i===7?{...c,signedBackupUrls:[]}:c)}).channels;
    const originals = Array.from({length:8},(_,i)=>({...existing[0],id:'legacy-'+i,sourceUrl:i===0?fifteen[0].sourceUrl:'/original/'+i+'.m3u8'}));
    const list = mergeRbtvFootballSignals(originals,fifteen);
    expect(list).toHaveLength(23);
    expect(list.slice(0,15).map(t=>t.id)).toEqual(fifteen.map(t=>t.id));
    const result = retainSportsPlayerSignals(list,15,'/resolved.m3u8',new Set([0,2]),new Set([fifteen[3].sourceUrl]));
    expect(result.tracks).toHaveLength(23);
    expect(result.activeIndex).toBe(15);
    expect(result.tracks[15].resolvedStreamUrl).toBe('/resolved.m3u8');
  });
  it('uses the dedicated all-sports catalogue and preserves the exact list from its stream response', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (input: string) => {
      calls.push(input);
      return {ok:true,json:async()=>input.includes('live-matches')?{success:true,matches:[native]}:response};
    });
    try {
      expect(await resolveRbtvFootballSignals(fixture,'en')).toHaveLength(16);
      expect(calls[0]).toContain('sportType=0');
      expect(calls[1]).toContain('matchId=456');
      expect(calls).toHaveLength(2);
    } finally { vi.unstubAllGlobals(); }
  });
  it('falls back to football catalogue when all-sports list omits the fixture', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (input: string) => {
      calls.push(input);
      return {ok:true,json:async()=>input.includes('sportType=0')?{success:true,matches:[]}:
        input.includes('live-matches')?{success:true,matches:[native]}:response};
    });
    try {
      expect(await resolveRbtvFootballSignals(fixture,'es')).toHaveLength(16);
      expect(calls[0]).toContain('sportType=0');
      expect(calls[1]).toContain('sportType=1');
      expect(calls[2]).toContain('matchId=456');
    } finally { vi.unstubAllGlobals(); }
  });
});
