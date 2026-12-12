import { describe, expect, it, vi } from 'vitest';
import { resolveHistoryEpisodeOnceWithRetry } from '../src/hooks/playback/resumeEpisodeRetry';
import type { SafeJsonResult } from '../src/utils/safeFetchJson';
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
