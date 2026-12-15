import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {parseStudioBriefInput,parseGeneratedStudioBrief,localStudioBrief} from '../shared/studioOriginalBrief';
const mocks=vi.hoisted(()=>({getClient:vi.fn(),generate:vi.fn(),flag:vi.fn(),key:vi.fn(),circuit:vi.fn(),mark:vi.fn(),details:vi.fn()}));
vi.mock('../server/routes/aiStudio/shared.ts',()=>({getGenAiClientSafe:mocks.getClient,extractErrorDetails:mocks.details}));
vi.mock('../server/services/geminiKeyState.ts',()=>({getSanitizedGeminiApiKey:mocks.key,isGeminiKeyCircuitOpen:mocks.circuit,markGeminiKeyUnavailableIfAuthError:mocks.mark}));
vi.mock('../server/services/featureFlags.ts',()=>({isFeatureFlagEnabledSync:mocks.flag}));
const input={topic:'Cómo iluminar una escena',format:'curiosity' as const,duration:30 as const,language:'es' as const};
const reply='Gancho\n[LOCUCION]La luz cambia cómo interpretamos una escena. Observa las sombras y la posición del foco.[/LOCUCION]\nPlan visual y descripción.';
describe('Studio dedicated brief provider',()=>{
 beforeEach(()=>{
   vi.resetModules();vi.resetAllMocks();vi.stubEnv('STUDIO_OLLAMA_URL','');vi.stubEnv('RIFFI_OLLAMA_URL','');vi.stubEnv('STUDIO_GEMINI_MODEL','');vi.stubEnv('STUDIO_OLLAMA_MODEL','');
   mocks.flag.mockReturnValue(true);mocks.key.mockReturnValue('');mocks.circuit.mockReturnValue(false);
   mocks.details.mockReturnValue({status:429,code:'QUOTA_EXCEEDED'});
 });
 afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
 it('requires a valid brief and extracts only the spoken text',()=>{
   expect(parseStudioBriefInput(input)).toEqual(input);
   expect(parseStudioBriefInput({...input,duration:600})).toBeNull();
   expect(parseGeneratedStudioBrief('No answer')).toBeNull();
   expect(parseGeneratedStudioBrief(reply)?.narration).not.toContain('Plan visual');
   expect(localStudioBrief(input,'MISSING_API_KEY')).toMatchObject({engineMode:'template',narration:'',reason:'MISSING_API_KEY'});
 });
 it('returns a genuine Gemini script using the dedicated model',async()=>{
   mocks.getClient.mockReturnValue({models:{generateContent:mocks.generate}});mocks.generate.mockResolvedValue({text:reply});
   const {generateStudioOriginalBrief}=await import('../server/services/studioOriginalBriefService');
   const result=await generateStudioOriginalBrief(input,new AbortController().signal);
   expect(result.engineMode).toBe('gemini');expect(result.narration).toContain('La luz');
   expect(mocks.generate.mock.calls[0][0].model).toBe('gemini-3.5-flash-lite');
 });
 it('tries configured Ollama after Gemini quota failure',async()=>{
   mocks.getClient.mockReturnValue({models:{generateContent:mocks.generate}});mocks.generate.mockRejectedValue(new Error('429'));
   vi.stubEnv('STUDIO_OLLAMA_URL','http://riffi-ollama:11434');
   const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({message:{content:reply}}),{status:200}));vi.stubGlobal('fetch',fetcher);
   const {generateStudioOriginalBrief}=await import('../server/services/studioOriginalBriefService');
   expect((await generateStudioOriginalBrief(input,new AbortController().signal)).engineMode).toBe('ollama');
   expect(String(fetcher.mock.calls[0][0])).toBe('http://riffi-ollama:11434/api/chat');
 });
 it('does not pass an invented script off as AI when neither provider is configured',async()=>{
   mocks.getClient.mockReturnValue(null);
   const {generateStudioOriginalBrief}=await import('../server/services/studioOriginalBriefService');
   expect(await generateStudioOriginalBrief(input,new AbortController().signal)).toMatchObject({engineMode:'template',reason:'MISSING_API_KEY',narration:''});
 });
});
