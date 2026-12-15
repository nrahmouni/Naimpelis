import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
describe('Riffi Ollama provider',()=>{
  beforeEach(()=>{vi.resetModules();vi.stubEnv('RIFFI_OLLAMA_URL','http://riffi-ollama:11434');vi.stubEnv('RIFFI_OLLAMA_MODEL','qwen3:1.7b');});
  afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
  const turns=[{role:'user' as const,text:'Como estas?'},{role:'model' as const,text:'Bien, humano.'},{role:'user' as const,text:'Y Riffina?'}];
  it('uses the private configured provider and preserves conversation roles',async()=>{
    const mock=vi.fn().mockResolvedValue(new Response(JSON.stringify({message:{content:'Riffina está durmiendo.'}}),{status:200}));
    vi.stubGlobal('fetch',mock);
    const {tryRiffiOllama}=await import('../server/routes/aiStudio/riffiOllama');
    expect(await tryRiffiOllama('Eres Riffi.',turns)).toEqual({reply:'Riffina está durmiendo.',model:'qwen3:1.7b'});
    const [url,opts]=mock.mock.calls[0];
    expect(String(url)).toBe('http://riffi-ollama:11434/api/chat');
    expect(opts.redirect).toBe('error');
    const body=JSON.parse(opts.body);
    expect(body.messages.map((m:{role:string})=>m.role)).toEqual(['system','user','assistant','user']);
    expect(body.think).toBe(false);expect(body.stream).toBe(false);
  });
  it('skips an unconfigured endpoint and honors cancellation',async()=>{
    const mock=vi.fn();vi.stubGlobal('fetch',mock);
    const {tryRiffiOllama}=await import('../server/routes/aiStudio/riffiOllama');
    vi.stubEnv('RIFFI_OLLAMA_URL','');
    expect(await tryRiffiOllama('Riffi',turns)).toBeNull();
    vi.stubEnv('RIFFI_OLLAMA_URL','http://riffi-ollama:11434');
    const controller=new AbortController();controller.abort();
    expect(await tryRiffiOllama('Riffi',turns,controller.signal)).toBeNull();expect(mock).not.toHaveBeenCalled();
  });
  it('falls back promptly on provider error and avoids repeated failed requests',async()=>{
    const mock=vi.fn().mockResolvedValue(new Response('{}',{status:503}));vi.stubGlobal('fetch',mock);
    const {tryRiffiOllama}=await import('../server/routes/aiStudio/riffiOllama');
    expect(await tryRiffiOllama('Riffi',turns)).toBeNull();
    expect(await tryRiffiOllama('Riffi',turns)).toBeNull();expect(mock).toHaveBeenCalledTimes(1);
  });
});
