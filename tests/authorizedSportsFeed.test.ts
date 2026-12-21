import { describe, expect, it } from 'vitest';
import { parseAuthorizedSportsFeed, attachAuthorizedSportsSignals, attachAuthorizedSportsSignalsToMatches } from '../server/services/rbtv/authorizedSportsFeed';
const now = 1_800_000_000_000;
const allowed = new Set(['video.example.com']);
const entry = { id:'source-1',matchId:'match-1',kickoffMs:now-60000,expiresAt:now+120000,streamUrl:'https://video.example.com/live/game.m3u8',lang:'ES',label:'HD' };
const parse = (signals:unknown[]) => parseAuthorizedSportsFeed({signals},allowed,now);
describe('authorized RBTV live signal routing',()=>{
  it('only accepts configured, direct HTTPS HLS URLs',()=>{
    expect(parse([entry,{...entry,streamUrl:'https://video.example.com/api/stream/detail'},{...entry,streamUrl:'https://other.example.com/live.m3u8'},{...entry,streamUrl:'https://video.example.com:8443/live.m3u8'},{...entry,streamUrl:'http://video.example.com/live.m3u8'},{...entry,streamUrl:'https://user:pass@video.example.com/live.m3u8'}])).toHaveLength(1);
    expect(parse([entry,entry])[0].track.resolverType).toBe('direct_hls');
  });
  it('rejects expired links and rejects incorrect or finished fixtures',()=>{
    expect(parse([{...entry,expiresAt:now}])).toEqual([]);
    const signals=parse([entry]);
    const match={id:'match-1',statusState:'live',kickoffMs:entry.kickoffMs,channels:[]};
    expect(attachAuthorizedSportsSignals(match,signals,now)).toHaveLength(1);
    expect(attachAuthorizedSportsSignals({...match,id:'match-2'},signals,now)).toEqual([]);
    expect(attachAuthorizedSportsSignals({...match,kickoffMs:now+180000},signals,now)).toEqual([]);
    expect(attachAuthorizedSportsSignals({...match,statusState:'finished'},signals,now)).toEqual([]);
    expect(attachAuthorizedSportsSignals({...match,statusState:'upcoming'},signals,now)).toEqual([]);
    expect(attachAuthorizedSportsSignals(match,signals,entry.expiresAt)).toEqual([]);
  });
  it('keeps existing signals without duplication and removes expired provider entries',()=>{
    const [signal]=parse([entry]);
    const old={...signal.track,id:'existing'};
    const match={id:'match-1',statusState:'live',kickoffMs:entry.kickoffMs,channels:[old,signal.track]};
    expect(attachAuthorizedSportsSignals(match,[signal],now)).toEqual([old]);
    expect(attachAuthorizedSportsSignals({...match,channels:[signal.track]},[],now)).toEqual([]);
  });
});

describe('authorized RBTV cross-provider football identity', () => {
  const match = {
    id: 'fb-espn-1', statusState: 'live', leagueSlug: 'esp.1', leagueName: 'LaLiga',
    kickoffMs: entry.kickoffMs, homeTeam: 'Athletic Club', awayTeam: 'Real Betis',
    channels: [{ id: 'ordinary', sourceUrl: 'https://video.example.com/ordinary.m3u8', label: 'Ordinary', lang: 'ES' }],
  };
  const providerEntry = {
    ...entry, matchId: '4433921', sport: 'soccer', homeTeam: 'Athletic Bilbao',
    awayTeam: 'Real Betis Balompié', competition: 'Spain: Spanish Primera Division',
  };
  const signals = parse([providerEntry]);
  it('matches different IDs using both teams, competition and kickoff and puts the authorized signal first', () => {
    const [result] = attachAuthorizedSportsSignalsToMatches([match], signals, now);
    expect(result.channels.map(t => t.id)).toEqual(['authorized-rbtv-source-1', 'ordinary']);
    expect(attachAuthorizedSportsSignals({...match, homeTeam: match.awayTeam, awayTeam: match.homeTeam}, signals, now)).toHaveLength(2);
  });
  it('rejects reserves, women, wrong competition, unrelated clubs, and time drift', () => {
    for (const mismatch of [
      {homeTeam:'Athletic Club B'}, {awayTeam:'Real Betis Women'},
      {homeTeam:'Atlético Madrid'}, {leagueSlug:'esp.2',leagueName:'LaLiga 2'},
      {kickoffMs:entry.kickoffMs+16*60_000}, {statusState:'finished'}, {sport:'basketball'},
    ]) {
      expect(attachAuthorizedSportsSignals({...match,...mismatch}, signals, now)).toEqual(match.channels);
    }
  });
  it('does not attach to ambiguous board fixtures or expired signals', () => {
    const rows = attachAuthorizedSportsSignalsToMatches([match,{...match,id:'other'}], signals, now);
    expect(rows.map(m=>m.channels)).toEqual([match.channels,match.channels]);
    expect(attachAuthorizedSportsSignals(match,signals,entry.expiresAt)).toEqual(match.channels);
  });
  it('keeps every distinct authorized signal, not only the first eight', () => {
    const many = parse(Array.from({length:12},(_,i)=>({...providerEntry,id:'s-'+i,
      streamUrl:'https://video.example.com/live/'+i+'.m3u8'})));
    expect(attachAuthorizedSportsSignals(match,many,now)).toHaveLength(13);
  });
});
