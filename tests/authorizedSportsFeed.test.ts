import { describe, expect, it } from 'vitest';
import { parseAuthorizedSportsFeed, attachAuthorizedSportsSignals } from '../server/services/rbtv/authorizedSportsFeed';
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
