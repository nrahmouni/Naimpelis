import {afterEach,describe,expect,it,vi} from 'vitest';
vi.mock('../server/utils/tlsFetch.ts',()=>({streamingFetch:vi.fn()}));
vi.mock('../server/utils/ssrfGuard.ts',()=>({assertSafeProxyUrl:vi.fn()}));
vi.mock('../server/extractors/httpHelpers.ts',()=>({curlGetBufferWithStatus:vi.fn()}));
vi.mock('../server/routes/proxies/domainHeaderProfiles.ts',()=>({
  enforceRangePolicy:vi.fn(),resolveDomainHeaderProfile:vi.fn(),stripProxyAndInternalHeaders:vi.fn()
}));
vi.mock('../server/services/hostTrafficController.ts',()=>({
  acquireHostTrafficSlot:vi.fn(),hasActiveInteractiveHostTraffic:vi.fn()
}));
import {clearWarmSegmentCache,consumeWarmRawManifest,setWarmRawManifest} from '../server/routes/proxies/liveManifestWarmCache.ts';
const url='https://media.example.com/master.m3u8';
const ref='https://media.example.com/';
const master='#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=200000\nvariant.m3u8\n';
const vod='#EXTM3U\n#EXTINF:2,\nsegment.ts\n#EXT-X-ENDLIST\n';
afterEach(()=>{clearWarmSegmentCache();vi.useRealTimers();});
describe('raw manifest warmup handoff',()=>{
  it('consumes only the exact request context and only once',()=>{
    setWarmRawManifest(url,{text:master,baseUrl:url,referer:ref},{isVod:true});
    expect(consumeWarmRawManifest(url,'')).toBeNull();
    expect(consumeWarmRawManifest(url,ref)?.text).toBe(master);
    expect(consumeWarmRawManifest(url,ref)).toBeNull();
  });
  it('expires masters and VOD handoffs on their own schedules',()=>{
    vi.useFakeTimers();
    setWarmRawManifest(url,{text:master,baseUrl:url,referer:ref},{isVod:true});
    const v='https://media.example.com/movie.m3u8';
    setWarmRawManifest(v,{text:vod,baseUrl:v,referer:ref},{isVod:true});
    vi.advanceTimersByTime(2001);
    expect(consumeWarmRawManifest(url,ref)).toBeNull();
    vi.advanceTimersByTime(10000);
    expect(consumeWarmRawManifest(v,ref)).toBeNull();
  });
  it('does not store rolling or access-parameter playlists',()=>{
    const live='#EXTM3U\n#EXTINF:2,\nsegment.ts\n';
    for(const text of [live,master.replace('variant.m3u8','variant.m3u8?token=x')]){
      setWarmRawManifest(url,{text,baseUrl:url,referer:ref},{isVod:true});
      expect(consumeWarmRawManifest(url,ref)).toBeNull();
    }
  });
  it('clears both raw warm caches on reset',()=>{
    setWarmRawManifest(url,{text:master,baseUrl:url,referer:ref});
    setWarmRawManifest(url+'2',{text:vod,baseUrl:url+'2',referer:ref},{isVod:true});
    clearWarmSegmentCache();
    expect(consumeWarmRawManifest(url,ref)).toBeNull();
    expect(consumeWarmRawManifest(url+'2',ref)).toBeNull();
  });
});
