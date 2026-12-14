import { describe, it, expect } from 'vitest';
import { singleSourceRetryMs, chooseRecoveryTrack, findSmallBufferGap, getFeedHealth } from '../src/components/player/playbackRecoveryPolicy';
import type { StreamTrack } from '../src/types';
const now=1_800_000_000_000;
const track=(id:string, extra:Partial<StreamTrack>={}):StreamTrack=>({id,label:id,lang:'ES',sourceUrl:'https://example.com/'+id+'.m3u8',resolverType:'direct_hls',...extra});
describe('playback recovery across cinema and live TV',()=>{
  it('does not present stale health data as current',()=>{
    expect(getFeedHealth(track('old',{health:{status:'up',checkedAt:now-600000}}),now)).toBe('unchecked');
    expect(getFeedHealth(track('fresh',{health:{status:'up',checkedAt:now}}),now)).toBe('available');
  });
  it('prefers a recently healthy alternate with the original language',()=>{
    const active=track('a'),bad=track('b',{health:{status:'down',checkedAt:now}}),other=track('c',{lang:'EN',health:{status:'up',checkedAt:now}}),good=track('d',{health:{status:'up',checkedAt:now}});
    expect(chooseRecoveryTrack([active,bad,other,good],0,now)).toBe(3);
    expect(chooseRecoveryTrack([active,bad,{...active,id:'duplicate'}],0,now)).toBeNull();
  });
  it('only skips small gaps with a usable buffered range',()=>{
    const ranges={length:2,start:(i:number)=>[0,12][i],end:(i:number)=>[10,20][i]};
    expect(findSmallBufferGap(ranges,10)).toBeCloseTo(12.06);
    expect(findSmallBufferGap(ranges,4)).toBeNull();
  });
});

it('retries a transient manifest outage once only if no distinct backup exists', () => {
  const ch = track('only');
  expect(singleSourceRetryMs(424,0,[ch,ch])).toBe(2200);
  expect(singleSourceRetryMs(503,1,[ch])).toBeNull();
  expect(singleSourceRetryMs(503,0,[ch,track('other')])).toBeNull();
  expect(singleSourceRetryMs(503,0,[ch],track('other').sourceUrl)).toBeNull();
  for (const code of [401,403,404,410]) expect(singleSourceRetryMs(code,0,[ch])).toBeNull();
});
