import {afterEach, beforeEach,expect,it,vi} from 'vitest';
import {stubOfflineAiEnv} from './offlineAiEnv';
import {buildSceneBrief} from '../shared/cineStudioTokenLabPrompt';
import {formatSecToTimestamp,buildCineStudioV3MinimalExample} from '../shared/cineStudioV3';
import {generateTokenLabStudioScript} from '../server/services/cineStudioTokenLab';
import {parseExternalRecapScriptJson} from '../shared/studioChatPrompt';
import {cineStudioFreeCascadeChat} from '../server/services/cineStudioFallbackAi';
const srt=Array.from({length:1000},(_,i)=>i+'\n'+formatSecToTimestamp(i*5)+' --> '+formatSecToTimestamp(i*5+3)+'\nWhat happened near the station in scene '+i+'?').join('\n\n');
const run=(partCount=5,viralClipCount=0)=>buildSceneBrief({title:'Test',lang:'EN',targetPartDurationSec:65,partCount,viralClipCount,viralClipDurationSec:45,spoilerFree:false},srt);
beforeEach(()=>{stubOfflineAiEnv();vi.stubEnv('GROQ_API_KEY','fake');vi.stubEnv('AMD_TOKENLAB_API_KEY','fake')});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()});
const completion=(obj:unknown)=>Response.json({choices:[{message:{content:JSON.stringify(obj)},finish_reason:'stop'}]});
function reply(_url:string,opts:RequestInit){
 const {messages}=JSON.parse(opts.body as string);
 const {context}=JSON.parse(messages[1].content);
 if(Array.isArray(context))return completion({clips:[0,1,2].map(index=>({index,hook:'New evidence '+index,title:'The station '+index}))});
 const n=Number(messages[0].content.match(/Total narration (\d+)/)[1]);
 return completion({hook:'Station '+context.part,closing:'What next?',beats:Array.from({length:5},(_,i)=>Array.from({length:Math.ceil(n/5)},(_,j)=>'word'+i+j).join(' '))});
}
it('recovers a timed-out selected AMD model and assembles five complete English parts from indexed subtitles',async()=>{
 const fetch=vi.fn(reply).mockRejectedValueOnce(new DOMException('The operation was aborted due to timeout','TimeoutError'));
 vi.stubGlobal('fetch',fetch);
 const prompt=run();
 expect(prompt.length).toBeLessThan(14000);
 const progress=vi.fn();
 const result=await generateTokenLabStudioScript(prompt,new AbortController().signal,'DeepSeek-V4.1-Flash',progress);
 expect(JSON.parse(fetch.mock.calls[0][1].body as string).model).toBe('DeepSeek-V4.1-Flash');
 expect(fetch.mock.calls[1][0]).toContain('groq.com');
 expect(fetch).toHaveBeenCalledTimes(6);
 const script=JSON.parse(result);
 expect(script.language).toMatch(/^en/);
 expect(script.parts).toHaveLength(5);
 expect(progress).toHaveBeenLastCalledWith(expect.objectContaining({step:5,total:5,provider:'groq'}));
 for(const part of script.parts){
 expect(part.segments.filter((s:any)=>s.type==='clip')).toHaveLength(2);
 expect(part.targetDuration).toBe(65);
 }
 expect(parseExternalRecapScriptJson(result).v3Issues?.filter(i=>i.severity==='error')).toEqual([]);
});
it('ranks three disjoint clips, preserves the completed parts and retries only a malformed block',async()=>{
 let num=0;
 const fetch=vi.fn((url:string,opts:RequestInit)=>++num===2?completion({}):reply(url,opts));
 vi.stubGlobal('fetch',fetch);
 const draft=JSON.parse(await generateTokenLabStudioScript(run(3,3),new AbortController().signal,'auto'));
 expect(fetch).toHaveBeenCalledTimes(5);
 expect(draft.parts).toHaveLength(3);
 expect(draft.viralClips).toHaveLength(3);
 expect(draft.viralClips[0].cuts[0].end<draft.viralClips[1].cuts[0].start).toBe(true);
});
it('does not charge another attempt after caller cancellation',async()=>{
 const controller=new AbortController();
 const fetch=vi.fn(async()=>{controller.abort();throw controller.signal.reason});
 vi.stubGlobal('fetch',fetch);
 await expect(generateTokenLabStudioScript(run(),controller.signal,'auto')).rejects.toMatchObject({name:'AbortError'});
 expect(fetch).toHaveBeenCalledTimes(1);
});
it('fails over on a timeout in the shared cascade without a routing preference',async()=>{
 const fetch=vi.fn().mockRejectedValueOnce(new DOMException('time','TimeoutError')).mockResolvedValueOnce(completion({ok:true}));
 vi.stubGlobal('fetch',fetch);
 const result=await cineStudioFreeCascadeChat({messages:[],maxTokens:32,timeoutMs:1000});
 expect(result.provider).toBe('amd');
});
it('continues to reject the eight-second schema example as an actual recap',async()=>{
 vi.stubGlobal('fetch',async()=>completion(buildCineStudioV3MinimalExample()));
 await expect(generateTokenLabStudioScript('draft',new AbortController().signal,'auto')).rejects.toThrow();
});
