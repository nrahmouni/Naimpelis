import React,{useEffect,useRef,useState} from 'react';
import {Copy,Download,Loader2,Sparkles} from 'lucide-react';
import {studioFetch} from '../../utils/studioApi';
import {StudioOriginalProduction} from './StudioOriginalProduction';
import {buildStudioBriefTemplate,type StudioBriefResult,type StudioBriefDuration,type StudioBriefLanguage,type StudioBriefFormat} from '../../../shared/studioOriginalBrief';

type Format=StudioBriefFormat;
const formats:{id:Format;label:string;description:string}[]=[
  {id:'review',label:'Crítica',description:'Una opinión con argumentos'},
  {id:'curiosity',label:'Curiosidades',description:'Un dato interesante contrastado'},
  {id:'recommendation',label:'Recomendación',description:'Una razón para descubrir un título'},
  {id:'story',label:'Historia original',description:'Una narración creada desde cero'},
];
export function StudioOriginalBrief(){
  const [topic,setTopic]=useState(''),[format,setFormat]=useState<Format>('curiosity'),[duration,setDuration]=useState<StudioBriefDuration>(60),[language,setLanguage]=useState<StudioBriefLanguage>('es');
  const [narration,setNarration]=useState('');
  const [draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
  const pending=useRef<AbortController|null>(null);
  useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
  const generate=async()=>{
    if(!topic.trim()||pending.current)return;
    const controller=new AbortController();pending.current=controller;setBusy(true);setError('');setStatus('');
    const timeout=window.setTimeout(()=>controller.abort(),65000);
    try{
      const result=await studioFetch<StudioBriefResult>('/api/ai/studio-original-brief',{method:'POST',signal:controller.signal,body:JSON.stringify({topic:topic.trim(),format,duration,language})});
      if(!['gemini','ollama','template'].includes(result.engineMode)||!result.draft?.trim())throw new Error('El servidor no ha devuelto un guion válido. Comprueba que esté desplegada la última versión.');
      if(pending.current===controller){
        setDraft(result.draft);
        setNarration(result.narration||'');
        if(result.engineMode==='template'){
          const reasons:Record<string,string>={
            MISSING_API_KEY:'Falta GEMINI_API_KEY en el servidor.',
            GEMINI_DISABLED:'El motor Gemini está desactivado en la configuración.',
            API_KEY_ERROR:'La clave Gemini no es válida o carece de permisos.',
            QUOTA_EXCEEDED:'Se ha alcanzado la cuota de Gemini.',
            SPENDING_CAP_EXCEEDED:'Se ha alcanzado el límite de gasto.',
            OLLAMA_UNAVAILABLE:'Ollama no responde o no tiene el modelo descargado.',
            TIMEOUT:'El proveedor no respondió a tiempo.',
            BUSY:'Ya hay un guion en generación.',
            INVALID_RESPONSE:'El modelo no devolvió una locución válida.',
            PROVIDER_COOLDOWN:'El proveedor está temporalmente en espera.',
          };
          setStatus('Plantilla de respaldo sin IA. '+(reasons[result.reason||'']||'No hay un proveedor de IA operativo.')+' Completa la locución antes de generar el MP4.');
        }else setStatus('Guion generado con '+(result.engineMode==='ollama'?'Ollama':'Gemini')+'. Revisa la locución y los datos antes de producir.');
      }
    }catch(e){if(pending.current===controller)setError(controller.signal.aborted?'La generación se canceló o agotó el tiempo disponible.':(e instanceof Error?e.message:'No se pudo generar el guion.'));}
    finally{window.clearTimeout(timeout);if(pending.current===controller){pending.current=null;setBusy(false);}}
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
    {status&&<p role="status" className="text-sm text-zinc-300">{status}</p>}
    <div className="space-y-2"><label className="block text-sm font-semibold text-white" htmlFor="studio-original-draft">Guion editable</label><textarea id="studio-original-draft" value={draft} onChange={e=>setDraft(e.target.value)} rows={12} placeholder="Aquí aparecerá el guion. También puedes escribirlo tú." readOnly={busy} className="w-full rounded-xl bg-black/30 border border-white/10 p-3 text-sm text-white leading-relaxed"/><div className="flex flex-wrap gap-2"><button type="button" disabled={!draft.trim()} onClick={()=>void copy()} className="min-h-11 px-3 rounded-xl bg-white/10 text-white disabled:opacity-40 inline-flex items-center gap-2"><Copy size={16}/> Copiar</button><button type="button" disabled={!draft.trim()} onClick={download} className="min-h-11 px-3 rounded-xl bg-white/10 text-white disabled:opacity-40 inline-flex items-center gap-2"><Download size={16}/> Descargar guion</button></div></div>
    <StudioOriginalProduction title={topic.trim().slice(0,100)} narration={narration} onNarration={setNarration} language={language} duration={duration}/>
  </section>;
}
