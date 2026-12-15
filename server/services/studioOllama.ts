import {logger} from '../utils/logger.ts';
/** Private Ollama only. No client-controlled endpoint or model. */
export function studioOllamaConfig(){
  const raw=process.env.OLLAMA_BASE_URL?.trim();
  const model=process.env.OLLAMA_MODEL?.trim()||'gemma3:4b';
  if(!raw||!/^[-a-zA-Z0-9._:/]+$/.test(model)||model.length>120)return null;
  try{
    const url=new URL(raw);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)return null;
    url.pathname=url.pathname.replace(/\/+$/,'')+'/api/chat';
    const ms=Number(process.env.OLLAMA_TIMEOUT_MS||60000);
    const keepAliveMin=Number(process.env.STUDIO_OLLAMA_KEEP_ALIVE_MIN||10);
    return {url,model,timeoutMs:Number.isFinite(ms)?Math.max(5000,Math.min(120000,ms)):60000,keepAlive:Math.max(1,Math.min(30,Number.isFinite(keepAliveMin)?keepAliveMin:10))+'m'};
  }catch{return null;}
}
export class StudioOllamaError extends Error{
  constructor(public code:string){super(code);}
}
let active=false;
export async function studioOllamaChat(opts:{system:string;prompt:string;images?:string[];json?:boolean;maxTokens?:number;signal?:AbortSignal;minimumTimeoutMs?:number}){
  const cfg=studioOllamaConfig();
  if(!cfg)throw new StudioOllamaError('OLLAMA_NOT_CONFIGURED');
  if(active)throw new StudioOllamaError('BUSY');
  if(opts.signal?.aborted)throw new StudioOllamaError('CANCELLED');
  active=true;
  const started=Date.now();
  const controller=new AbortController(),abort=()=>controller.abort();
  opts.signal?.addEventListener('abort',abort,{once:true});
  if(opts.signal?.aborted)abort();
  const requested=opts.minimumTimeoutMs;
  const timeoutMs=typeof requested==='number'&&Number.isFinite(requested)?Math.max(cfg.timeoutMs,Math.min(120000,requested)):cfg.timeoutMs;
  const timer=setTimeout(abort,timeoutMs);
  try{
    const images=(opts.images||[]).filter(s=>s.length<=500000&&/^[A-Za-z0-9+/]+={0,2}$/.test(s)).slice(0,6);
    const res=await fetch(cfg.url,{method:'POST',redirect:'error',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({
      model:cfg.model,stream:false,keep_alive:cfg.keepAlive,...(opts.json?{format:'json'}:{}),
      messages:[{role:'system',content:opts.system.slice(0,6000)},{role:'user',content:opts.prompt.slice(0,24000),...(images.length?{images}:{})}],
      options:{num_ctx:8192,num_predict:Math.max(128,Math.min(3000,opts.maxTokens||1500)),temperature:.55}
    })});
    if(res.status===404)throw new StudioOllamaError('MODEL_NOT_FOUND');
    if(!res.ok)throw new StudioOllamaError('OLLAMA_UNAVAILABLE');
    const data=await res.json() as {message?:{content?:unknown};total_duration?:number;load_duration?:number;prompt_eval_duration?:number;eval_duration?:number;eval_count?:number};
    const text=typeof data.message?.content==='string'?data.message.content.trim():'';
    if(!text||text.length>64000)throw new StudioOllamaError('INVALID_RESPONSE');
    const ms=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)&&n>=0?Math.round(n/1e6):undefined;
    logger.info({model:cfg.model,images:images.length,wallMs:Date.now()-started,totalMs:ms(data.total_duration),loadMs:ms(data.load_duration),promptMs:ms(data.prompt_eval_duration),generationMs:ms(data.eval_duration),tokens:data.eval_count,tokensPerSec:data.eval_duration&&data.eval_count?Math.round(data.eval_count*1e10/data.eval_duration)/10:undefined},'studio_ollama_timing');
    return {text,model:cfg.model};
  }catch(e){
    logger.warn({model:cfg.model,wallMs:Date.now()-started,timeoutMs,reason:controller.signal.aborted?'TIMEOUT_OR_CANCELLED':e instanceof StudioOllamaError?e.code:'OLLAMA_UNAVAILABLE'},'studio_ollama_timing_failed');
    if(opts.signal?.aborted)throw new StudioOllamaError('CANCELLED');
    if(controller.signal.aborted)throw new StudioOllamaError('TIMEOUT');
    throw e instanceof StudioOllamaError?e:new StudioOllamaError('OLLAMA_UNAVAILABLE');
  }finally{active=false;clearTimeout(timer);opts.signal?.removeEventListener('abort',abort);}
}
