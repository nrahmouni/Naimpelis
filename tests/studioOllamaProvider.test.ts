import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
describe('Studio Ollama-only provider',()=>{
 beforeEach(()=>{vi.resetModules();vi.stubEnv('OLLAMA_BASE_URL','http://riffan-ollama:11434');vi.stubEnv('OLLAMA_MODEL','gemma3:4b');vi.stubEnv('OLLAMA_TIMEOUT_MS','60000');vi.stubEnv('STUDIO_OLLAMA_KEEP_ALIVE_MIN','10');});
 afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
 it('sends only to the configured private model',async()=>{
  const mock=vi.fn().mockResolvedValue(new Response(JSON.stringify({message:{content:'Una escena original.'}}),{status:200}));vi.stubGlobal('fetch',mock);
  const {studioOllamaChat}=await import('../server/services/studioOllama');
  expect(await studioOllamaChat({system:'Editor',prompt:'Guion'})).toEqual({model:'gemma3:4b',text:'Una escena original.'});
  expect(mock).toHaveBeenCalledTimes(1);expect(String(mock.mock.calls[0][0])).toBe('http://riffan-ollama:11434/api/chat');
  expect(JSON.parse(mock.mock.calls[0][1].body).model).toBe('gemma3:4b');
  expect(JSON.parse(mock.mock.calls[0][1].body).keep_alive).toBe('10m');
 });
 it('never sends to an external fallback if the model fails',async()=>{
  const mock=vi.fn().mockResolvedValue(new Response('{}',{status:404}));vi.stubGlobal('fetch',mock);
  const {studioOllamaChat}=await import('../server/services/studioOllama');
  await expect(studioOllamaChat({system:'Editor',prompt:'Guion'})).rejects.toMatchObject({code:'MODEL_NOT_FOUND'});expect(mock).toHaveBeenCalledTimes(1);
 });
});
