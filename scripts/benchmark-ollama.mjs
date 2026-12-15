import {execFileSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
const base=process.env.OLLAMA_BASE_URL?.trim();
if(!base){console.error('Falta OLLAMA_BASE_URL. Ejecuta dentro del contenedor RiffanTV.');process.exit(1);}
const root=new URL(base);
if(!['http:','https:'].includes(root.protocol)||root.username||root.password||root.search||root.hash)throw new Error('URL Ollama no válida');
root.pathname=root.pathname.replace(/\/+$/,'')+'/';
const model=process.env.OLLAMA_MODEL||'gemma3:4b';
const timeout=Math.min(120000,Math.max(5000,Number(process.env.OLLAMA_TIMEOUT_MS)||60000));
const results=[];
const ms=n=>Number.isFinite(n)?Math.round(n/1e6):null;
async function request(path,body){
 const start=performance.now();
 const response=await fetch(new URL(path,root),{...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(timeout),redirect:'error'});
 if(!response.ok)throw new Error('HTTP '+response.status);
 return {data:await response.json(),elapsed:Math.round(performance.now()-start)};
}
async function bench(label,images=[]){
 const start=performance.now();
 try{
  const {data,elapsed}=await request('api/chat',{model,stream:false,keep_alive:'5m',format:'json',messages:[{role:'system',content:'Responde JSON válido con un campo narracion. Describe únicamente lo visible, sin inventar hechos.'},{role:'user',content:images.length?'Describe estas imágenes de prueba en una narración breve de 45 palabras.':'Escribe una narración original de 45 palabras sobre la iluminación cinematográfica.',...(images.length?{images}:{})}],options:{num_ctx:8192,num_predict:180,temperature:.55}});
  const content=data.message?.content;
  let valid=false;try{valid=typeof JSON.parse(content).narracion==='string'}catch{}
  const r={prueba:label,imagenes:images.length,tiempo_ms:elapsed,carga_ms:ms(data.load_duration),entrada_ms:ms(data.prompt_eval_duration),generacion_ms:ms(data.eval_duration),tokens:data.eval_count??null,tokens_s:data.eval_duration>0?Math.round(data.eval_count*1e10/data.eval_duration)/10:null,json_valido:valid,estado:data.done_reason||'ok'};
  results.push(r);console.log(JSON.stringify(r));
 }catch(e){const r={prueba:label,imagenes:images.length,tiempo_ms:Math.round(performance.now()-start),estado:e.name==='TimeoutError'?'TIMEOUT':String(e.message)};results.push(r);console.log(JSON.stringify(r));}
}
function frame(i){
 return execFileSync(process.env.FFMPEG_PATH||'ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=1','-ss',String(i),'-frames:v','1','-threads','1','-c:v','mjpeg','-f','image2pipe','pipe:1'],{timeout:8000,maxBuffer:500000}).toString('base64');
}
console.log('Modelo: '+model+' | timeout: '+timeout+' ms. Ejecutar sin otros análisis activos.');
try{const {data}=await request('api/ps');console.log('Modelos cargados: '+JSON.stringify((data.models||[]).map(m=>({name:m.name,size:m.size,size_vram:m.size_vram}))));}catch(e){console.log('No se pudo consultar api/ps: '+e.message);}
await bench('Texto inicial (modelo frío o caliente)');
await bench('Texto caliente');
if(process.argv.includes('--vision')){
 try{const frames=Array.from({length:6},(_,i)=>frame(i));await bench('Vision 1 imagen',[frames[0]]);await bench('Vision 3 imágenes (modo rápido)',frames.slice(0,3));await bench('Vision 6 imágenes (modo calidad)',frames);}catch(e){console.error('No se pudieron crear fotogramas de prueba: '+e.message);}
}
console.table(results);
if(results.some(r=>r.estado==='TIMEOUT'||String(r.estado).startsWith('HTTP')||r.json_valido===false))process.exitCode=1;
