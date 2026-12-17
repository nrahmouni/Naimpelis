import { describe, it, expect, afterEach } from 'vitest';
import { manifestCacheKey, manifestCacheTtlMs } from '../server/routes/proxies/hlsManifestCachePolicy';
import { canReuseTsResponse, isCompleteTsSegment } from '../server/routes/proxies/tsCacheIntegrity.ts';
import { clearLiveTsSegmentCache, getCachedLiveTsSegment, setCachedLiveTsSegment } from '../server/routes/proxies/liveSegmentCache.ts';

// Previously hlsManifestCachePolicy.test.ts
describe('hlsManifestCachePolicy', () => {
const source='https://media.example.com/master.m3u8';
const master='#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=200000\nvariant.m3u8\n';
const live='#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\nsegment.ts\n';
describe('HLS reuse without stale dynamic manifests',()=>{
  it('separates request contexts and avoids ambiguous composite keys',()=>{
    expect(manifestCacheKey(source,'https://a.example/','')).not.toBe(manifestCacheKey(source,'https://b.example/',''));
    expect(manifestCacheKey(source,'','https://a.example')).not.toBe(manifestCacheKey(source,'',''));
    expect(manifestCacheKey('a|b','c','')).not.toBe(manifestCacheKey('a','b|c',''));
  });
  it('briefly caches clear masters and finalized VOD, not live timelines',()=>{
    expect(manifestCacheTtlMs(source,source,master)).toBe(2000);
    expect(manifestCacheTtlMs(source,source,live)).toBe(0);
    expect(manifestCacheTtlMs(source,source,live+'#EXT-X-ENDLIST\n')).toBe(30000);
  });
  it('does not cache query-bearing source, redirected base, media or audio URIs',()=>{
    expect(manifestCacheTtlMs(source+'?token=a',source,master)).toBe(0);
    expect(manifestCacheTtlMs(source,source+'?expires=1',master)).toBe(0);
    expect(manifestCacheTtlMs(source,source,master.replace('variant.m3u8','variant.m3u8?token=a'))).toBe(0);
    expect(manifestCacheTtlMs(source,source,master+'#EXT-X-MEDIA:TYPE=AUDIO,URI="audio.m3u8?x=1"\n')).toBe(0);
  });
  it('excludes encrypted, oversized and invalid resources',()=>{
    expect(manifestCacheTtlMs(source,source,live+'#EXT-X-KEY:METHOD=AES-128,URI="key"\n#EXT-X-ENDLIST\n')).toBe(0);
    expect(manifestCacheTtlMs(source,source,master+'#'+'x'.repeat(65536))).toBe(0);
    expect(manifestCacheTtlMs(source,source,master.replace('variant.m3u8','http://media.example.com/variant.m3u8'))).toBe(0);
  });
});
});

// Previously tsCacheIntegrity.test.ts
describe('tsCacheIntegrity', () => {
const valid=Buffer.alloc(188*3,0);
for(let i=0;i<valid.length;i+=188)valid[i]=0x47;
afterEach(clearLiveTsSegmentCache);
describe('Shared MPEG-TS segment integrity',()=>{
  it('accepts a complete aligned transport stream',()=>expect(isCompleteTsSegment(valid)).toBe(true));
  it('rejects truncated or malformed packet sequences',()=>{
    expect(isCompleteTsSegment(valid.subarray(0,valid.length-1))).toBe(false);
    const broken=Buffer.from(valid);broken[188]=0;
    expect(isCompleteTsSegment(broken)).toBe(false);
    expect(isCompleteTsSegment(Buffer.from('<html>error</html>'))).toBe(false);
  });
  it('never promotes a range response to a complete object',()=>{
    expect(canReuseTsResponse(206,true,'bytes 0-563/1128',valid)).toBe(false);
    expect(canReuseTsResponse(200,false,'bytes 0-563/1128',valid)).toBe(false);
    expect(canReuseTsResponse(200,true,null,valid)).toBe(false);
    expect(canReuseTsResponse(200,false,null,valid)).toBe(true);
  });
  it('does not replace a healthy cache object with a truncated segment',()=>{
    const url='https://media.example.com/seg.ts';
    setCachedLiveTsSegment(url,valid);
    setCachedLiveTsSegment(url,valid.subarray(0,valid.length-1));
    expect(getCachedLiveTsSegment(url)?.buf).toEqual(valid);
  });
});
});
