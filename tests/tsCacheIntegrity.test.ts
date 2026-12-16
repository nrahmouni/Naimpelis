import {afterEach,describe,expect,it} from 'vitest';
import {canReuseTsResponse,isCompleteTsSegment} from '../server/routes/proxies/tsCacheIntegrity.ts';
import {clearLiveTsSegmentCache,getCachedLiveTsSegment,setCachedLiveTsSegment} from '../server/routes/proxies/liveSegmentCache.ts';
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
