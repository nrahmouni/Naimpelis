import { afterEach, expect, it, vi } from 'vitest';
import { discoveryGate } from '../server/routes/streamExtractHelpers/discoveryGate';
import { chooseLiveBackup, rankLiveBackups, noteLiveResult, preferRecentLive } from '../src/hooks/playback/liveBackup';
import { pickNextVodBackupTrackIndex } from '../src/utils/playbackFailureState';
import type { StreamTrack } from '../src/types';

const url = (i: number) => '/api/hls-proxy/stream.m3u8?url=' + i;
const tracks: StreamTrack[] = [0,1,2,3,4].map(i => ({
  sourceUrl: url(i), id: String(i), lang: 'ES', label: String(i), resolverType: 'direct_hls', quality: 'HD'
}));
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('reaches a working fourth alternative after three definitive failures', async () => {
  const request = vi.fn(async (u: string) => u === url(4) ? new Response('#EXTM3U\n#EXTINF:4,\na.ts') : new Response('', {status:424}));
  vi.stubGlobal('fetch',request);
  expect(await chooseLiveBackup([1,2,3,4],url,()=>true)).toBe(4);
  expect(request).toHaveBeenCalledTimes(4);
});
it('does not open a second connection to a single-slot provider', async () => {
  const request = vi.fn();
  vi.stubGlobal('fetch',request);
  expect(await chooseLiveBackup([1,2],()=>'/api/providers/live/test/channel',()=>true)).toBe(1);
  expect(request).not.toHaveBeenCalled();
});
it('ignores HTML and aborts unfinished probes as soon as the manifest wins', async () => {
  let aborted = false;
  vi.stubGlobal('fetch', async (u: string, init: RequestInit) => {
    if (u === url(3)) return new Promise((_,reject) => init.signal?.addEventListener('abort',()=>{aborted=true;reject();}));
    return new Response(u===url(1) ? '<html>#EXTM3U' : '#EXTM3U\n#EXT-X-VERSION:3');
  });
  expect(await chooseLiveBackup([1,2,3],url,()=>true)).toBe(2);
  expect(aborted).toBe(true);
});
it('lets the decoder try a slow source without treating a timeout as a dead URL', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', (_: string,init: RequestInit) => new Promise((_,reject)=>init.signal?.addEventListener('abort',()=>reject())));
  const selected = chooseLiveBackup([1],url,()=>true);
  await vi.advanceTimersByTimeAsync(2100);
  expect(await selected).toBe(1);
});
it('stops issuing requests when the viewer changes channels', async () => {
  const request = vi.fn();
  vi.stubGlobal('fetch',request);
  expect(await chooseLiveBackup([1,2],url,()=>false)).toBeUndefined();
  expect(request).not.toHaveBeenCalled();
});
it('does not ban siblings on the same origin or retry duplicate resolved URLs', () => {
  const list = [...tracks,{...tracks[1],resolvedStreamUrl:url(0),sourceUrl:url(5)}];
  expect(rankLiveBackups(list,0,new Map([[url(0),1]])).sort()).toEqual([1,2,3,4]);
  expect(pickNextVodBackupTrackIndex(list,0,new Set([url(0),url(1)]))).toBe(2);
});
it('verifies a preferred movie or episode before unrelated slow jobs finish', async () => {
  let finish!: () => void;
  const slow = new Promise<void>(resolve => {finish=resolve;});
  let complete = false;
  const gate = discoveryGate([Promise.reject(new Error('missing')), Promise.resolve(), slow],()=>true);
  void gate.all.then(()=>{complete=true;});
  await gate.early;
  expect(complete).toBe(false);
  finish();
  await gate.all;
  expect(complete).toBe(true);
});

it('retries failed preparation and coalesces successful lookups by language', async () => {
  const { warmCatalog } = await import('../src/utils/warmCatalog');
  vi.useFakeTimers();
  const request = vi.fn().mockResolvedValueOnce(new Response('',{status:503}))
    .mockImplementation(async()=>Response.json({success:true,mode:'hls',streamUrl:'/api/test.m3u8'}));
  vi.stubGlobal('fetch',request);
  for (const lang of ['ES','ES','ES','EN']) {
    warmCatalog(new URLSearchParams({tmdbId:'12',preferLang:lang}));
    await vi.advanceTimersByTimeAsync(150);
  }
  expect(request).toHaveBeenCalledTimes(3);
});

it('retunes to decoded video after failure, restoring dial priority after 30 seconds', () => {
  const list = tracks.map(sig=>({sig}));
  noteLiveResult('54',url(1),true,1);
  expect(preferRecentLive('54',list,true,2)[0]).toBe(list[0]);
  noteLiveResult('54',url(0),false,3);
  expect(preferRecentLive('54',list,true,4)[0]).toBe(list[1]);
  expect(preferRecentLive('other',list,false,4)[0]).toBe(list[0]);
  expect(preferRecentLive('54',list,true,31000)[0]).toBe(list[0]);
  expect(preferRecentLive('54',list,false,130000)[0]).toBe(list[0]);
});

it('keeps the stall monitor off the first segment and still recovers a later freeze', async () => {
  const {createLivePlaybackHealthMonitor} = await import('../src/components/player/hlsHealthWatchdog');
  const monitor = createLivePlaybackHealthMonitor();
  const video = { paused:false, readyState:1, currentTime:0, videoWidth:1280 } as HTMLVideoElement;
  for (const ms of [3000,6000,9000,12000]) {
    expect(monitor.check(video,ms,false).action).toBe('healthy');
  }
  video.currentTime = 3;
  expect(monitor.check(video,15000,true).action).toBe('healthy');
  expect(monitor.check(video,18000,true).action).toBe('healthy');
  expect(monitor.check(video,22000,true).action).toBe('recover_signal');
});

it('uses fresh health for automatic TV tuning without reordering the source selector', () => {
  const list = [
    {sig:{sourceUrl:url(0),health:{status:'down' as const,checkedAt:1}}},
    {sig:{sourceUrl:url(1),health:{status:'healthy' as const,checkedAt:1}}},
  ];
  expect(preferRecentLive('dial',list,true,5,true)[0]).toBe(list[1]);
  expect(preferRecentLive('dial',list,true,100000,true)[0]).toBe(list[0]);
  expect(preferRecentLive('fixture',list,false,5)[0]).toBe(list[0]);
  expect(list[0].sig.sourceUrl).toBe(url(0));
});

it('allows time for provider resolution and network transfer before aborting', async () => {
  const {liveBudgetsMs,manifestTimeoutMs,manifestStartupWatchdogMs} = await import('../shared/liveManifestTiming');
  const path = '/api/providers/live/test/9.m3u8';
  const autoMs = manifestTimeoutMs(path,true,false);
  const manualMs = manifestTimeoutMs(path+'?manual=1',true,false);
  expect(autoMs).toBeGreaterThanOrEqual(liveBudgetsMs.automatic + 3000);
  expect(manualMs).toBeGreaterThanOrEqual(liveBudgetsMs.manual + 3000);
  expect(manifestTimeoutMs('/api/belix/stream/123.m3u8',true,false)).toBeGreaterThanOrEqual(liveBudgetsMs.automatic + 3000);
  expect(manifestTimeoutMs('/api/iptv/live/mplus-laliga.m3u8',true,false)).toBeGreaterThanOrEqual(liveBudgetsMs.automatic + 3000);
  expect(manifestTimeoutMs('/api/futbolvivo/live/x.m3u8',true,false)).toBe(4800);
  expect(manifestStartupWatchdogMs(autoMs, 1, 200, true)).toBeGreaterThan(autoMs * 2 + 200);
  expect(manifestStartupWatchdogMs(6500, 2, 200, false)).toBeGreaterThan(6500 * 3 + 400);
});

it('keeps the original episode lookup alive across a slow mobile retry', async () => {
  const {fetchVodSearchJson} = await import('../src/utils/safeFetchJson');
  vi.useFakeTimers();
  const request = vi.fn((_url:string, init:RequestInit) => new Promise<Response>((resolve,reject) => {
    const timer = setTimeout(() => resolve(Response.json({success:true})), 9500);
    init.signal?.addEventListener('abort', () => {clearTimeout(timer);reject(init.signal?.reason);});
  }));
  vi.stubGlobal('fetch',request);
  const result = fetchVodSearchJson('/api/extract/stream?mediaType=tv&tmdbId=12&episode=1');
  await vi.advanceTimersByTimeAsync(18100);
  expect((await result).ok).toBe(true);
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[0][0]).toContain('pollId=');
  expect(request.mock.calls[0][0]).toBe(request.mock.calls[1][0]);
});

it('uses a matching preloaded episode once, never across languages, force or expiry', async () => {
  const {warmCatalog, takeWarmCatalog} = await import('../src/utils/warmCatalog');
  const {fetchVodSearchJson} = await import('../src/utils/safeFetchJson');
  vi.useFakeTimers();
  const data = {success:true, mode:'hls',streamUrl:'/api/test.m3u8'};
  const request = vi.fn(async () => Response.json(data));
  vi.stubGlobal('fetch',request);
  const params = new URLSearchParams('tmdbId=88&mediaType=tv&season=1&episode=2&preferLang=ES');
  const url = '/api/extract/stream?' + params;
  warmCatalog(params);
  await vi.advanceTimersByTimeAsync(150);
  expect(takeWarmCatalog(url.replace('ES','EN'))).toBeUndefined();
  expect(takeWarmCatalog(url+'&force=1')).toBeUndefined();
  expect((await fetchVodSearchJson(url)).data).toEqual(data);
  expect(request).toHaveBeenCalledTimes(1);
  expect(takeWarmCatalog(url)).toBeUndefined();
  warmCatalog(params);
  await vi.advanceTimersByTimeAsync(21000);
  expect(takeWarmCatalog(url)).toBeUndefined();
});

it('does not hand off an incomplete, mismatched, or already expiring preparation', async () => {
  const {warmCatalog, takeWarmCatalog} = await import('../src/utils/warmCatalog');
  vi.useFakeTimers();
  const responses = [
    {success:true, streamUrl:'/api/test.m3u8'},
    {success:true, mode:'hls', streamUrl:'/api/test.m3u8', resolvedLang:'LAT'},
    {success:true, mode:'hls', streamUrl:'/api/test.m3u8', languageFallbackUsed:true},
    {success:true, mode:'hls', streamUrl:'/api/test.m3u8', expiresAt:Date.now()+1000},
  ];
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json(responses.shift())));
  for(let i=0;i<4;i++){
    const params=new URLSearchParams({tmdbId:String(900+i),mediaType:'movie',preferLang:'ES'});
    warmCatalog(params);
    await vi.advanceTimersByTimeAsync(150);
    expect(takeWarmCatalog('/api/extract/stream?'+params)).toBeUndefined();
  }
});

it('uses measured latency only for fresh healthy alternatives', () => {
  const list = [2400,300].map((latencyMs,i)=>({sig:{...tracks[i],health:{status:'up' as const,checkedAt:1,latencyMs}}}));
  expect(preferRecentLive('sport',list,false,10,true)[0]).toBe(list[1]);
  expect(preferRecentLive('sport',list,false,100000,true)[0]).toBe(list[0]);
  expect(preferRecentLive('sport',list,true,10,true)[0]).toBe(list[0]);
});

it('does not recover a transient six-second stall or user seeking', async () => {
  const {createLivePlaybackHealthMonitor} = await import('../src/components/player/hlsHealthWatchdog');
  const monitor = createLivePlaybackHealthMonitor();
  const video = {paused:false,seeking:false,readyState:2,currentTime:20,videoWidth:1280} as HTMLVideoElement;
  expect(monitor.check(video,1000,true).action).toBe('healthy');
  expect(monitor.check(video,7000,true).action).toBe('healthy');
  video.currentTime = 21;
  expect(monitor.check(video,8000,true).action).toBe('healthy');
  Object.defineProperty(video,'seeking',{value:true});
  expect(monitor.check(video,28000,true).action).toBe('healthy');
});

it('rearms stall escalation after an unsuccessful in-place reload', async () => {
  const {createLivePlaybackHealthMonitor} = await import('../src/components/player/hlsHealthWatchdog');
  const monitor = createLivePlaybackHealthMonitor();
  const video = {paused:false,seeking:false,readyState:2,currentTime:20,videoWidth:1280} as HTMLVideoElement;
  expect(monitor.check(video,1000,true).action).toBe('healthy');
  expect(monitor.check(video,8000,true).action).toBe('recover_signal');
  expect(monitor.check(video,16000,true).action).toBe('soft_reconnect');
  monitor.reset();
  expect(monitor.check(video,17000,true).action).toBe('healthy');
  expect(monitor.check(video,24000,true).action).toBe('recover_signal');
  expect(monitor.check(video,32000,true).action).toBe('soft_reconnect');
});

it('does not count a paused interval as a live stall after monitoring resumes', async () => {
  const {createLivePlaybackHealthMonitor} = await import('../src/components/player/hlsHealthWatchdog');
  const monitor = createLivePlaybackHealthMonitor();
  const video = {paused:false,seeking:false,readyState:2,currentTime:20,videoWidth:1280} as HTMLVideoElement;
  expect(monitor.check(video,1000,true).action).toBe('healthy');
  monitor.reset();
  expect(monitor.check(video,30000,true).action).toBe('healthy');
  expect(monitor.check(video,33000,true).action).toBe('healthy');
});

it('does not retry permanent HTML client errors', async () => {
  const {safeFetchJson} = await import('../src/utils/safeFetchJson');
  const fetchMock = vi.fn(async () => new Response('<html>Not found</html>', {status:404}));
  vi.stubGlobal('fetch', fetchMock);
  const result = await safeFetchJson('/api/catalog/missing');
  expect(result.status).toBe(404);
  expect(result.ok).toBe(false);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('never replays a mutating Request even when retries were requested', async () => {
  const {safeFetchJson} = await import('../src/utils/safeFetchJson');
  const fetchMock = vi.fn(async () => new Response('<html>Unavailable</html>', {status:503}));
  vi.stubGlobal('fetch', fetchMock);
  const request = new Request('https://example.test/api/settings', {method:'POST', body:'{}'});
  expect((await safeFetchJson(request, {retries:3})).status).toBe(503);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('respects a Request already cancelled before the network call', async () => {
  const {safeFetchJson} = await import('../src/utils/safeFetchJson');
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  const ctrl = new AbortController();
  const request = new Request('https://example.test/api/catalog', {signal:ctrl.signal});
  ctrl.abort();
  await expect(safeFetchJson(request)).rejects.toMatchObject({name:'AbortError'});
  expect(fetchMock).not.toHaveBeenCalled();
});
