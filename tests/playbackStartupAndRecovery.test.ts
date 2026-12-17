import { expect, it, describe, vi, test } from 'vitest';
import { encodeInitialPlayback, parseInitialPlayback } from '../src/shared/initialPlayback';
import { singleSourceRetryMs, chooseRecoveryTrack, findSmallBufferGap, getFeedHealth } from '../src/components/player/playbackRecoveryPolicy';
import type { StreamTrack, CatalogMovie } from '../src/types';
import { resolveHistoryEpisodeOnceWithRetry } from '../src/hooks/playback/resumeEpisodeRetry';
import type { SafeJsonResult } from '../src/utils/safeFetchJson';
import { collectVisualRound } from '../server/services/visualStartup';
import { movieRequest } from '../src/utils/movieRequest';

// Previously initialPlayback.test.ts
describe('initialPlayback', () => {
const path = '/partido/uno?token=private';
const navigation = 'https://example.test' + path;
const match = { isLive: true, channels: [{ label: '</script><img>&$&' }] };
const payload = encodeInitialPlayback(path, { kind: 'match', found: true, match })!;

it('preserves signal labels without letting them close the script or leaking query parameters', () => {
  expect(payload).not.toMatch(/<|>|private/);
  expect(parseInitialPlayback(payload, navigation, path, 'match', 10).match).toEqual(match);
});
it('falls back to the resolver on stale data, route changes and broken HTML', () => {
  expect(parseInitialPlayback(payload, navigation, path, 'match', 31_000)).toBeNull();
  expect(parseInitialPlayback(payload, navigation, path + '2', 'match', 1)).toBeNull();
  expect(parseInitialPlayback(payload, navigation, path, 'channel', 1)).toBeNull();
  expect(parseInitialPlayback('{', navigation, path, 'match', 1)).toBeNull();
});
it('skips missing signals and oversized responses', () => {
  expect(encodeInitialPlayback(path, { kind: 'match', found: true, match: { isLive: true } })).toBeUndefined();
  expect(encodeInitialPlayback(path, { kind: 'movie', found: true, movie: 'x'.repeat(50000) })).toBeUndefined();
});
it.each(['series', 'movie', 'channel'])('preserves the selected %s and episode', kind => {
  const item = { id: 123 };
  const encoded = encodeInitialPlayback(path, { kind, found: true, [kind]: item, requestedSeason: 2, requestedEpisode: 7 })!;
  expect(parseInitialPlayback(encoded, navigation, path, kind, 50)).toMatchObject({
    [kind]: item, requestedSeason: 2, requestedEpisode: 7,
  });
});
});

// Previously playbackRecoveryPolicy.test.ts
describe('playbackRecoveryPolicy', () => {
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
});

// Previously resumeEpisodeRetry.test.ts
describe('resumeEpisodeRetry', () => {
type Reply = { success?: boolean; streamUrl?: string; unreleased?: boolean };
const success: SafeJsonResult<Reply> = {ok:true,status:200,data:{success:true,streamUrl:'/example/video.mp4'}};
const empty: SafeJsonResult<Reply> = {ok:false,status:404,data:{success:false}};
const url='/api/extract/stream?mediaType=tv&tmdbId=123&season=1&episode=8&preferLang=ES';
describe('resume episode on first tap',()=>{
  it('retries a transient empty catalog response with the same episode and language',async()=>{
    const request=vi.fn().mockResolvedValueOnce(empty).mockResolvedValueOnce(success);
    const retry=vi.fn();
    const controller=new AbortController();
    expect(await resolveHistoryEpisodeOnceWithRetry<Reply>(url,controller.signal,retry,request,0)).toEqual(success);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls.map(c=>c[0])).toEqual([url,url]);
    expect(retry).toHaveBeenCalledTimes(1);
  });
  it('does not retry a successful first response',async()=>{
    const request=vi.fn().mockResolvedValue(success);
    expect(await resolveHistoryEpisodeOnceWithRetry<Reply>(url,new AbortController().signal,vi.fn(),request,0)).toEqual(success);
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('does not retry unreleased episodes, authentication errors or rate limits',async()=>{
    for(const result of [{...empty,data:{success:false,unreleased:true}},{...empty,status:401},{...empty,status:403},{...empty,status:429}]){
      const request=vi.fn().mockResolvedValue(result);
      expect(await resolveHistoryEpisodeOnceWithRetry<Reply>(url,new AbortController().signal,vi.fn(),request,0)).toEqual(result);
      expect(request).toHaveBeenCalledTimes(1);
    }
  });
  it('stops after the second failure',async()=>{
    const request=vi.fn().mockResolvedValue(empty);
    expect(await resolveHistoryEpisodeOnceWithRetry<Reply>(url,new AbortController().signal,vi.fn(),request,0)).toEqual(empty);
    expect(request).toHaveBeenCalledTimes(2);
  });
  it('cancels the retry when the user changes episode or closes playback',async()=>{
    const controller=new AbortController();
    const request=vi.fn().mockResolvedValue(empty);
    await expect(resolveHistoryEpisodeOnceWithRetry<Reply>(url,controller.signal,()=>controller.abort(),request,0)).rejects.toMatchObject({name:'AbortError'});
    expect(request).toHaveBeenCalledTimes(1);
  });
});
});

// Previously startupLatency.test.ts
describe('startupLatency', () => {
test('confirmed leader releases playback while a backup is pending', async () => {
  const best = {status:'live_match'};
  expect(await collectVisualRound([Promise.resolve(best), new Promise<null>(()=>{})], 100)).toEqual([best]);
});
test('a slate still waits for backup evidence and honours the deadline', async () => {
  vi.useFakeTimers();
  try {
    const slate = Promise.resolve({status:'slate_waiting'});
    const round = collectVisualRound([slate, new Promise<null>(()=>{})], 3000);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await round).toBeNull();
    expect(await collectVisualRound([slate, Promise.resolve({status:'live_match'})], 3000)).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});
test('movie lookups distinguish remakes, language, sandbox and explicit retries', () => {
  const film = {title:'Dune', year:'2021'} as CatalogMovie;
  const normal = movieRequest(film,'ES',false).toString();
  for (const other of [movieRequest({...film,year:'1984'},'ES',false), movieRequest(film,'EN',false),
    movieRequest(film,'ES',true), movieRequest(film,'ES',false,true)]) {
    expect(other.toString()).not.toBe(normal);
  }
});
});
