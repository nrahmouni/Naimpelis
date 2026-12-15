/** Dedicated, bounded Ollama adapter for Riffi. No credentials or URLs from clients. */
type Turn={role:'user'|'model';text:string};
export type RiffiOllamaReply={reply:string;model:string};
let active=0;
let retryAt=0;
export async function tryRiffiOllama(system:string,turns:Turn[],signal?:AbortSignal):Promise<RiffiOllamaReply|null>{
  const configured=process.env.RIFFI_OLLAMA_URL?.trim();
  if(!configured||signal?.aborted||active>=1||Date.now()<retryAt)return null;
  let url:URL;
  try{
    url=new URL(configured);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)return null;
    url.pathname=url.pathname.replace(/\/+$/,'')+'/api/chat';
  }catch{return null;}
  const model=process.env.RIFFI_OLLAMA_MODEL?.trim()||'qwen3:1.7b';
  if(!/^[a-zA-Z0-9._:/-]{1,120}$/.test(model))return null;
  const controller=new AbortController();
  const abort=()=>controller.abort();
  signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted)controller.abort();
  const timeout=setTimeout(abort,25000);
  active++;
  try{
    const response=await fetch(url,{
      method:'POST',redirect:'error',signal:controller.signal,
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        model,stream:false,think:false,keep_alive:'2m',
        messages:[{role:'system',content:system.slice(0,6000)},...turns.slice(-12).map(m=>({role:m.role==='model'?'assistant':'user',content:m.text.slice(0,500)}))],
        options:{num_ctx:4096,num_predict:150,temperature:.75,top_p:.9}
      })
    });
    if(!response.ok)throw new Error('Ollama HTTP '+response.status);
    const data=await response.json() as {message?:{content?:unknown}};
    const reply=typeof data.message?.content==='string'?data.message.content.replace(/<think>[\s\S]*?<\/think>/gi,'').trim().slice(0,1800):'';
    if(!reply)throw new Error('Empty Ollama reply');
    retryAt=0;return {reply,model};
  }catch{
    if(!signal?.aborted)retryAt=Date.now()+10000;
    return null;
  }finally{active--;clearTimeout(timeout);signal?.removeEventListener('abort',abort);}
}
