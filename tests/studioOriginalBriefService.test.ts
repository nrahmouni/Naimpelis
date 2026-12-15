import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {parseStudioBriefInput,parseGeneratedStudioBrief,localStudioBrief} from '../shared/studioOriginalBrief';
const input={topic:'Cómo iluminar una escena',format:'curiosity' as const,duration:30 as const,language:'es' as const};
const reply='Gancho\n[LOCUCION]La luz cambia cómo interpretamos una escena. Observa las sombras y la posición del foco.[/LOCUCION]\nPlan visual y descripción.';
describe('Studio Ollama-only brief provider',()=>{
 beforeEach(()=>{
   vi.resetModules();vi.stubEnv('OLLAMA_BASE_URL','http://riffan-ollama:11434');vi.stubEnv('OLLAMA_MODEL','gemma3:4b');vi.stubEnv('OLLAMA_TIMEOUT_MS','60000');
 });
 afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
 it('requires a valid brief and extracts only the spoken text',()=>{
   expect(parseStudioBriefInput(input)).toEqual(input);
   expect(parseStudioBriefInput({...input,duration:600})).toBeNull();
   expect(parseGeneratedStudioBrief('No answer')).toBeNull();
   expect(parseGeneratedStudioBrief(reply)?.narration).not.toContain('Plan visual');
   expect(localStudioBrief(input,'OLLAMA_NOT_CONFIGURED')).toMatchObject({engineMode:'template',narration:'',reason:'OLLAMA_NOT_CONFIGURED'});
 });
 it('uses the exact configured Ollama URL and Gemma model without external AI calls',async()=>{
   const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({message:{content:reply}}),{status:200}));vi.stubGlobal('fetch',fetcher);
   const {generateStudioOriginalBrief}=await import('../server/services/studioOriginalBriefService');
   const result=await generateStudioOriginalBrief(input,new AbortController().signal);
   expect(result.engineMode).toBe('ollama');expect(result.narration).toContain('La luz');
   expect(fetcher).toHaveBeenCalledTimes(1);
   expect(String(fetcher.mock.calls[0][0])).toBe('http://riffan-ollama:11434/api/chat');
   expect(JSON.parse(fetcher.mock.calls[0][1].body).model).toBe('gemma3:4b');
 });
 it('reports the missing model and never calls another AI',async()=>{
   const fetcher=vi.fn().mockResolvedValue(new Response('{}',{status:404}));vi.stubGlobal('fetch',fetcher);
   const {generateStudioOriginalBrief}=await import('../server/services/studioOriginalBriefService');
   expect(await generateStudioOriginalBrief(input,new AbortController().signal)).toMatchObject({engineMode:'template',reason:'MODEL_NOT_FOUND'});
   expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('does not make external requests when Ollama is not configured',async()=>{
   vi.stubEnv('OLLAMA_BASE_URL','');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
   const {generateStudioOriginalBrief}=await import('../server/services/studioOriginalBriefService');
   expect(await generateStudioOriginalBrief(input,new AbortController().signal)).toMatchObject({engineMode:'template',reason:'OLLAMA_NOT_CONFIGURED',narration:''});
   expect(fetcher).not.toHaveBeenCalled();
 });
});

describe('Studio asynchronous script jobs',()=>{
 beforeEach(()=>{vi.resetModules();vi.stubEnv('OLLAMA_BASE_URL','http://riffan-ollama:11434');vi.stubEnv('OLLAMA_MODEL','gemma3:4b');});
 afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
 it('returns immediately, isolates results by authenticated owner and completes asynchronously',async()=>{
   let finish!:(response:Response)=>void;
   const pending=new Promise<Response>(resolve=>{finish=resolve;});
   vi.stubGlobal('fetch',vi.fn().mockReturnValue(pending));
   const {startStudioBriefJob,readStudioBriefJob,cancelStudioBriefJob}=await import('../server/services/studioOriginalBriefService');
   const job=startStudioBriefJob('owner-a',input)!;
   expect(job.status).toBe('running');
   expect(startStudioBriefJob('owner-b',input)).toBeNull();
   expect(readStudioBriefJob('owner-b',job.id)).toBeNull();
   expect(cancelStudioBriefJob('owner-b',job.id)).toBe(false);
   finish(new Response(JSON.stringify({message:{content:reply}}),{status:200}));
   await vi.waitFor(()=>expect(readStudioBriefJob('owner-a',job.id)?.result?.engineMode).toBe('ollama'));
 });
});
