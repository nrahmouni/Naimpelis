import React,{useEffect,useRef,useState} from 'react';
import {Copy,Download,Loader2,Sparkles} from 'lucide-react';
import {studioAdminFetch,loginStudioAdmin,StudioAdminAuthError,StudioHttpError} from '../../utils/studioAdminApi';
import {auth} from '../../firebase';
import {StudioOriginalProduction} from './StudioOriginalProduction';
import {buildStudioBriefTemplate,type StudioBriefResult,type StudioBriefDuration,type StudioBriefLanguage,type StudioBriefFormat} from '../../../shared/studioOriginalBrief';

type Format=StudioBriefFormat;
const formats:{id:Format;label:string;description:string}[]=[
  {id:'review',label:'Crítica',description:'Una opinión con argumentos'},
  {id:'curiosity',label:'Curiosidades',description:'Un dato interesante contrastado'},
  {id:'recommendation',label:'Recomendación',description:'Una razón para descubrir un título'},
  {id:'story',label:'Historia original',description:'Una narración creada desde cero'},
];
const jobsEndpoint='/api/ai/studio-original-brief/jobs';
type BriefJob={id:string;status:'running'|'completed'|'cancelled';result?:StudioBriefResult};
function delay(ms:number,signal:AbortSignal){return new Promise<void>((resolve,reject)=>{if(signal.aborted){reject(new Error('Cancelado'));return;}const timer=window.setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},ms);function cancel(){window.clearTimeout(timer);reject(new Error('Cancelado'));}signal.addEventListener('abort',cancel,{once:true});});}
export function StudioOriginalBrief(){
  const [topic,setTopic]=useState(''),[format,setFormat]=useState<Format>('curiosity'),[duration,setDuration]=useState<StudioBriefDuration>(60),[language,setLanguage]=useState<StudioBriefLanguage>('es');
  const [narration,setNarration]=useState('');
  const [draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
  const pending=useRef<AbortController|null>(null);
  const [adminToken,setAdminToken]=useState(''),[needsAdmin,setNeedsAdmin]=useState(false),[email,setEmail]=useState(auth.currentUser?.email||''),[password,setPassword]=useState(''),[loginBusy,setLoginBusy]=useState(false),[loginError,setLoginError]=useState('');
  const loginRequest=useRef<AbortController|null>(null);
  const requestAdmin=()=>{setAdminToken('');setNeedsAdmin(true);};
  useEffect(()=>{let lastUid=auth.currentUser?.uid;return auth.onAuthStateChanged(user=>{if(lastUid!==user?.uid){setAdminToken('');lastUid=user?.uid;}});},[]);
  const login=async(e:React.FormEvent)=>{e.preventDefault();if(loginRequest.current)return;const ctrl=new AbortController();loginRequest.current=ctrl;setLoginBusy(true);setLoginError('');try{const token=await loginStudioAdmin(email,password,ctrl.signal);if(!ctrl.signal.aborted){setAdminToken(token);setNeedsAdmin(false);setError('');setStatus('Sesión de administrador validada. Ya puedes generar el guion o continuar el montaje.');}}catch(e){if(!ctrl.signal.aborted)setLoginError(e instanceof Error?e.message:'No se pudo identificar al administrador.');}finally{setPassword('');if(loginRequest.current===ctrl){loginRequest.current=null;setLoginBusy(false);}}}};
  useEffect(()=>()=>{pending.current?.abort();pending.current=null;loginRequest.current?.abort();loginRequest.current=null;},[]);
  const generate=async()=>{
    if(!topic.trim()||pending.current)return;
    const controller=new AbortController();pending.current=controller;setBusy(true);setError('');setStatus('');
    const timeout=window.setTimeout(()=>controller.abort(),150000);
    let jobId='';
    try{
      let job=await studioAdminFetch<BriefJob>(jobsEndpoint,adminToken,{method:'POST',signal:controller.signal,body:JSON.stringify({topic:topic.trim(),format,duration,language})});
      jobId=job.id;
      let failures=0;
      while(job.status==='running'){
        await delay(3500,controller.signal);
        try{job=await studioAdminFetch<BriefJob>(jobsEndpoint+'/'+encodeURIComponent(jobId),adminToken,{signal:controller.signal});failures=0;}
        catch(e){if(controller.signal.aborted||e instanceof StudioAdminAuthError||e instanceof StudioHttpError&&![502,503,504].includes(e.status)||++failures>3)throw e;setStatus('Servidor ocupado. Reanudando la consulta del guion…');}
      }
      const result=job.result;
      if(job.status==='cancelled')throw new Error('Generación cancelada.');
      if(!result)throw new Error('El servidor no devolvió el resultado del trabajo.');
      jobId='';
      if(!['ollama','template'].includes(result.engineMode)||!result.draft?.trim())throw new Error('El servidor no ha devuelto un guion válido. Comprueba que esté desplegada la última versión.');
      if(pending.current===controller){
        setDraft(result.draft);
        setNarration(result.narration||'');
        if(result.engineMode==='template'){
          const reasons:Record<string,string>={
            OLLAMA_NOT_CONFIGURED:'Falta configurar OLLAMA_BASE_URL en el servidor.',
            MODEL_NOT_FOUND:'El modelo configurado no está descargado en Ollama.',
            OLLAMA_UNAVAILABLE:'Ollama no responde o no tiene el modelo descargado.',
            TIMEOUT:'El proveedor no respondió a tiempo.',
            BUSY:'Ya hay un guion en generación.',
            INVALID_RESPONSE:'El modelo no devolvió una locución válida.',
            PROVIDER_COOLDOWN:'El proveedor está temporalmente en espera.',
          };
          setStatus('Plantilla de respaldo sin IA. '+(reasons[result.reason||'']||'No hay un proveedor de IA operativo.')+' Completa la locución antes de generar el MP4.');
        }else setStatus('Guion generado con Ollama · '+(result.model||'modelo local')+'. Revisa la locución y los datos antes de producir.');
      }
    }catch(e){if(pending.current===controller){if(e instanceof StudioAdminAuthError)requestAdmin();setError(controller.signal.aborted?'La generación se canceló o agotó el tiempo disponible.':(e instanceof Error?e.message:'No se pudo generar el guion.'));}}
    finally{window.clearTimeout(timeout);if(jobId&&controller.signal.aborted)void studioAdminFetch(jobsEndpoint+'/'+encodeURIComponent(jobId),adminToken,{method:'DELETE'}).catch(()=>undefined);if(pending.current===controller){pending.current=null;setBusy(false);}}
  };
  const download=()=>{
    if(!draft.trim())return;
    const url=URL.createObjectURL(new Blob([draft],{type:'text/plain;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='riffan-guion.txt';document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const copy=async()=>{try{await navigator.clipboard.writeText(draft);setStatus('Guion copiado.');}catch{setStatus('No se pudo copiar. Puedes seleccionar el texto o descargarlo.');}};
  return <section className="rounded-2xl bg-[#101018] border border-white/10 p-4 sm:p-6 space-y-5" aria-label="Crear contenido original">
    <div><p className="text-xs font-bold tracking-widest text-violet-300">VIRAL FACTORY · GUION</p><h2 className="text-xl sm:text-2xl font-bold text-white mt-1">De una idea a un guion</h2><p className="text-sm text-zinc-400 mt-1">Prepara un vídeo original para TikTok. Genera un guion, revisa la locución y produce el vídeo desde el panel inferior.</p></div>
    <label className="block text-sm font-medium text-zinc-200">Tema o idea<textarea maxLength={700} rows={3} value={topic} onChange={e=>setTopic(e.target.value)} placeholder="Ej. Tres detalles de iluminación que hacen que una escena dé miedo" className="block w-full mt-2 rounded-xl bg-black/40 border border-white/15 p-3 text-white focus-visible:outline focus-visible:outline-violet-400"/></label>
    <div><p className="text-sm font-medium text-zinc-200 mb-2">Formato</p><div className="grid grid-cols-2 gap-2">{formats.map(f=><button type="button" key={f.id} aria-pressed={format===f.id} onClick={()=>setFormat(f.id)} className={'text-left rounded-xl border p-3 min-h-16 '+(format===f.id?'border-violet-400 bg-violet-500/15':'border-white/10 bg-black/20')}><strong className="block text-sm text-white">{f.label}</strong><span className="block text-xs text-zinc-400">{f.description}</span></button>)}</div></div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><label className="text-sm text-zinc-200">Duración objetivo<select value={duration} onChange={e=>setDuration(Number(e.target.value) as StudioBriefDuration)} className="block w-full mt-2 min-h-11 rounded-xl bg-[#181824] px-3 text-white"><option value={30}>30 segundos</option><option value={60}>60 segundos</option><option value={90}>90 segundos</option></select></label><label className="text-sm text-zinc-200">Idioma<select value={language} onChange={e=>setLanguage(e.target.value as StudioBriefLanguage)} className="block w-full mt-2 min-h-11 rounded-xl bg-[#181824] px-3 text-white"><option value="es">Español</option><option value="ca">Català</option><option value="en">English</option></select></label></div>
    <div className="flex flex-wrap gap-2"><button type="button" disabled={!topic.trim()||busy} onClick={()=>{if(!draft.trim()||window.confirm('¿Sustituir el borrador actual?'))void generate();}} className="min-h-12 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-semibold inline-flex items-center gap-2">{busy?<Loader2 size={18} className="animate-spin"/>:<Sparkles size={18}/>} {busy?'Generando…':'Generar guion y plan'}</button><button type="button" disabled={!topic.trim()||busy||Boolean(draft.trim())} onClick={()=>{setDraft(buildStudioBriefTemplate(topic,format,duration,language));setError('');setStatus('Plantilla local creada. Completa los textos y comprueba los datos.');}} className="min-h-12 px-4 rounded-xl bg-white/10 disabled:opacity-40 text-white">Plantilla sin IA</button>{busy&&<button type="button" onClick={()=>pending.current?.abort()} className="min-h-12 px-4 rounded-xl bg-white/10 text-white">Cancelar</button>}</div>
    {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
    {needsAdmin&&<form onSubmit={login} className="rounded-xl border border-violet-400/30 bg-violet-500/10 p-4 space-y-3">
      <h3 className="font-semibold text-white">Acceso de administrador</h3><p className="text-sm text-zinc-300">Usa tus credenciales de administrador de RiffanTV. Tu guion y tus recursos se conservan.</p>
      <label className="block text-sm text-white">Correo<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} className="block w-full mt-1 rounded-lg bg-black/40 border border-white/15 p-3"/></label>
      <label className="block text-sm text-white">Contraseña<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} className="block w-full mt-1 rounded-lg bg-black/40 border border-white/15 p-3"/></label>
      {loginError&&<p role="alert" className="text-sm text-rose-300">{loginError}</p>}
      <button type="submit" disabled={loginBusy} className="min-h-11 rounded-lg bg-violet-600 px-4 text-white font-semibold disabled:opacity-40">{loginBusy?'Validando…':'Identificarme'}</button>
    </form>}
    {status&&<p role="status" className="text-sm text-zinc-300">{status}</p>}
    <div className="space-y-2"><label className="block text-sm font-semibold text-white" htmlFor="studio-original-draft">Guion editable</label><textarea id="studio-original-draft" value={draft} onChange={e=>setDraft(e.target.value)} rows={12} placeholder="Aquí aparecerá el guion. También puedes escribirlo tú." readOnly={busy} className="w-full rounded-xl bg-black/30 border border-white/10 p-3 text-sm text-white leading-relaxed"/><div className="flex flex-wrap gap-2"><button type="button" disabled={!draft.trim()} onClick={()=>void copy()} className="min-h-11 px-3 rounded-xl bg-white/10 text-white disabled:opacity-40 inline-flex items-center gap-2"><Copy size={16}/> Copiar</button><button type="button" disabled={!draft.trim()} onClick={download} className="min-h-11 px-3 rounded-xl bg-white/10 text-white disabled:opacity-40 inline-flex items-center gap-2"><Download size={16}/> Descargar guion</button></div></div>
    <StudioOriginalProduction title={topic.trim().slice(0,100)} narration={narration} onNarration={setNarration} language={language} duration={duration} adminToken={adminToken} onAuthRequired={requestAdmin}/>
  </section>;
}
