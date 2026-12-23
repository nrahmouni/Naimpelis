import { describe, it, expect } from 'vitest';
import { singleSourceRetryMs, chooseRecoveryTrack, findSmallBufferGap, hasActualLiveStall, getFeedHealth, summarizeFeedHealth, mergeFeedHealth, shouldEscalateDirectVodToTranscode } from '../src/components/player/playbackRecoveryPolicy';
import { pickBestCleanSatelliteTrackIndex } from '../src/components/player/hlsHealthWatchdog';
import type { StreamTrack } from '../src/types';
const now=1_800_000_000_000;
const track=(id:string, extra:Partial<StreamTrack>={}):StreamTrack=>({id,label:id,lang:'ES',sourceUrl:'https://example.com/'+id+'.m3u8',resolverType:'direct_hls',...extra});
describe('playback recovery across cinema and live TV',()=>{
  it('does not present stale health data as current',()=>{
    expect(getFeedHealth(track('old',{health:{status:'up',checkedAt:now-600000}}),now)).toBe('unchecked');
    expect(getFeedHealth(track('fresh',{health:{status:'up',checkedAt:now}}),now)).toBe('available');
  });
  it('counts available, failed and unchecked signals separately without refreshing old checks', () => {
    const tracks = [
      track('up', { health: { status: 'up', checkedAt: now - 240_000 } }),
      track('down', { health: { status: 'down', checkedAt: now } }),
      track('degraded', { health: { status: 'degraded', checkedAt: now } }),
      track('stale', { health: { status: 'up', checkedAt: now - 300_001 } }),
      track('missing'),
    ];
    expect(summarizeFeedHealth(tracks, now)).toEqual({ available: 1, degraded: 1, unavailable: 1, unchecked: 2, checked: 3, total: 5 });
    expect(summarizeFeedHealth(tracks, now + 60_001).available).toBe(0);
    expect(summarizeFeedHealth([], now).checked).toBe(0);
  });
  it('updates the live drawer with exact-source observations without reassigning playback indices', () => {
    const initial = [track('la1'), track('telecinco'), track('lasexta')];
    const health = [{ status: 'up' as const, checkedAt: now, latencyMs: 112 },
      { status: 'up' as const, checkedAt: now, latencyMs: 69 },
      { status: 'degraded' as const, checkedAt: now, latencyMs: 3000 }];
    const updated = initial.map((item, index) => mergeFeedHealth(item, health[index], now));
    expect(updated.map(item => item.sourceUrl)).toEqual(initial.map(item => item.sourceUrl));
    expect(summarizeFeedHealth(updated, now)).toEqual({ available: 2, degraded: 1, unavailable: 0, unchecked: 0, checked: 3, total: 3 });
    expect(mergeFeedHealth(updated[1], { status: 'down', checkedAt: now - 1 }, now)).toBe(updated[1]);
    expect(mergeFeedHealth(updated[1], null, now)).toBe(updated[1]);
    expect(mergeFeedHealth(updated[1], { status: 'down', checkedAt: now + 1 }, now).health?.status).toBe('down');
    expect(getFeedHealth(updated[1], now + 300_001)).toBe('unchecked');
    expect(mergeFeedHealth(initial[1], { status: 'up', checkedAt: now + 60_001 }, now)).toBe(initial[1]);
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
  expect(singleSourceRetryMs(503,1,[ch,ch],undefined,true)).toBe(5000);
  expect(singleSourceRetryMs(503,2,[ch],undefined,true)).toBeNull();
  expect(singleSourceRetryMs(403,0,[ch],undefined,true)).toBeNull();
  expect(singleSourceRetryMs(502,0,[ch,track('other')],undefined,true)).toBeNull();
  expect(singleSourceRetryMs(503,0,[ch,track('other')])).toBeNull();
  expect(singleSourceRetryMs(503,0,[ch],track('other').sourceUrl)).toBeNull();
  for (const code of [401,403,404,410]) expect(singleSourceRetryMs(code,0,[ch])).toBeNull();
});

 describe('confirmed live stalls', () => {
  it('does not jump over a nearby playable range', () => {
    const ranges = {length:2,start:(i:number)=>[0,12][i],end:(i:number)=>[10,20][i]};
    expect(findSmallBufferGap(ranges,9)).toBeNull();
    expect(findSmallBufferGap(ranges,10)).toBeCloseTo(12.06);
  });
  it('requires a stationary clock for at least two seconds', () => {
    expect(hasActualLiveStall(30,31,2200)).toBe(false);
    expect(hasActualLiveStall(30,30,500)).toBe(false);
    expect(hasActualLiveStall(30,30,2200)).toBe(true);
  });
  it('picks healthy DVB or alternate clean provider over degraded or recently failed provider group', () => {
    const tracks: StreamTrack[] = [
      track('octopus', {
        sourceUrl: '/api/providers/live/octopus-tv/743023.m3u8',
        health: { status: 'degraded', checkedAt: now, failCount: 1 },
      }),
      track('dvb', {
        sourceUrl: 'http://90.163.85.113:8093/play/a3.m3u8',
        resolverType: 'tdt_hls',
        health: { status: 'up', checkedAt: now, latencyMs: 65 },
      }),
      track('shark', {
        sourceUrl: '/api/providers/live/shark-pro/743023.m3u8',
        health: { status: 'up', checkedAt: now, latencyMs: 180 },
      }),
    ];
    const failedGroups = new Set<string>(['provider:octopus-tv']);
    expect(pickBestCleanSatelliteTrackIndex(tracks, 0, new Set(), failedGroups)).toBe(1);
  });
});

describe('shouldEscalateDirectVodToTranscode', () => {
  it('does not transcode an already-decoded H.264 remux stream on stall', () => {
    expect(
      shouldEscalateDirectVodToTranscode({
        isProviderDirectUrl: true,
        isRemuxStream: true,
        transcodeRetryAttempted: false,
        failureKind: 'network',
        videoWidth: 1920,
      })
    ).toBe(false);
  });

  it('escalates when remux metadata has zero decoded width or MEDIA_ERR_DECODE', () => {
    expect(
      shouldEscalateDirectVodToTranscode({
        isProviderDirectUrl: true,
        isRemuxStream: true,
        transcodeRetryAttempted: false,
        failureKind: 'network',
        videoWidth: 0,
      })
    ).toBe(true);
    expect(
      shouldEscalateDirectVodToTranscode({
        isProviderDirectUrl: true,
        isRemuxStream: true,
        transcodeRetryAttempted: false,
        failureKind: 'codec_unsupported',
        videoWidth: 1920,
        mediaErrorCode: 3,
      })
    ).toBe(true);
  });

  it('skips transcode when already attempted, non-remux, or expired/cors/range error', () => {
    expect(
      shouldEscalateDirectVodToTranscode({
        isProviderDirectUrl: true,
        isRemuxStream: true,
        transcodeRetryAttempted: true,
        failureKind: 'network',
        videoWidth: 0,
      })
    ).toBe(false);
    expect(
      shouldEscalateDirectVodToTranscode({
        isProviderDirectUrl: true,
        isRemuxStream: false,
        transcodeRetryAttempted: false,
        failureKind: 'network',
        videoWidth: 0,
      })
    ).toBe(false);
    for (const failureKind of ['signed_url_expired', 'range_unsupported', 'cors_blocked']) {
      expect(
        shouldEscalateDirectVodToTranscode({
          isProviderDirectUrl: true,
          isRemuxStream: true,
          transcodeRetryAttempted: false,
          failureKind,
          videoWidth: 0,
        })
      ).toBe(false);
    }
  });
});

