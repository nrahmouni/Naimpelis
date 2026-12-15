import React,{useEffect,useRef,useState} from 'react';
import {Download,Film,Loader2,Square} from 'lucide-react';
import {studioAdminFetch,studioAdminResponse,StudioAdminAuthError} from '../../utils/studioAdminApi';
import type {StudioBriefDuration,StudioBriefLanguage} from '../../../shared/studioOriginalBrief';
import {parseOriginalRenderInput,type OriginalRenderInput,type OriginalRenderStatus} from '../../../shared/studioOriginalRender';

import {StudioVisualPicker,type StudioVisual} from './StudioVisualPicker';
import {StudioClipPicker,type StudioLocalClip} from './StudioClipPicker';

const endpoint='/api/cinestudio/original/render';
const running=(job:OriginalRenderStatus|null)=>Boolean(job&&['queued','voice','rendering'].includes(job.status));
export function StudioOriginalProduction({title,narration,onNarration,language,duration,adminToken,onAuthRequired}:{title:string;narration:string;onNarration:(value:string)=>void;language:StudioBriefLanguage;duration:StudioBriefDuration;adminToken:string;onAuthRequired:()=>void}){
  const [images,setImages]=useState<StudioVisual[]>([]),[clips,setClips]=useState<StudioLocalClip[]>([]);
  const uploaded=useRef<string[]>([]);
  const clipEndpoint='/api/cinestudio/original/clips';
  const removeUploads=async()=>{const ids=uploaded.current;uploaded.current=[];await Promise.all(ids.map(id=>studioAdminFetch(clipEndpoint+'/'+encodeURIComponent(id),adminToken,{method:'DELETE'}).catch(()=>undefined)));};
  const [theme,setTheme]=useState<OriginalRenderInput['theme']>('obsidian'),[resolution,setResolution]=useState<OriginalRenderInput['resolution']>('preview');
  const [autoSelect,setAutoSelect]=useState(true);
  const [rights,setRights]=useState(false),[job,setJob]=useState<OriginalRenderStatus|null>(null),[busy,setBusy]=useState(false),[loadingFile,setLoadingFile]=useState(false),[error,setError]=useState(''),[video,setVideo]=useState('');
  const [pollRevision,setPollRevision]=useState(0);
  const objectUrl=useRef(''),startRequest=useRef<AbortController|null>(null),fileRequest=useRef<AbortController|null>(null);
  const isRunning=running(job);
  const clearVideo=()=>{if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);objectUrl.current='';setVideo('');};
  useEffect(()=>()=>{startRequest.current?.abort();fileRequest.current?.abort();if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);},[]);
  const id=job?.id;
  useEffect(()=>{
    if(!id||!isRunning)return;
    const controller=new AbortController();let timer:number|undefined;let failures=0;
    const poll=async()=>{
      try{
        const data=await studioAdminFetch<{job:OriginalRenderStatus}>(endpoint+'/'+encodeURIComponent(id),adminToken,{signal:controller.signal});
        if(controller.signal.aborted)return;
        setJob(data.job);failures=0;setError('');
        if(running(data.job))timer=window.setTimeout(poll,1800);
      }catch(e){
        if(controller.signal.aborted)return;
        if(e instanceof StudioAdminAuthError){onAuthRequired();setError(e.message);return;}
        failures++;
        if(failures<3){timer=window.setTimeout(poll,3000);return;}
        setError((e instanceof Error?e.message:'No se pudo consultar el progreso')+'. Puedes reanudar la consulta.');
      }
    };
    void poll();return()=>{controller.abort();window.clearTimeout(timer);};
  },[id,isRunning,pollRevision,adminToken]);
  const start=async()=>{
    if(startRequest.current||isRunning||loadingFile)return;
    if(images.length+clips.length>6){setError('El montaje admite un máximo de seis recursos entre imágenes y clips.');return;}
    const input=parseOriginalRenderInput({title,narration,language,duration,resolution,theme,autoSelect,rightsConfirmed:rights,images:images.map(({base64})=>({base64}))});
    if(!input){setError('Introduce un título (máx. 100 caracteres), una locución de 20 a 1800 caracteres y hasta 230 palabras, y confirma los derechos.');return;}
    setError('');setBusy(true);clearVideo();setJob(null);
    const ctrl=new AbortController();startRequest.current=ctrl;
    try{
      await removeUploads();
      const references: {id:string;startSec:number}[]=[];
      for(const clip of clips){
        if(ctrl.signal.aborted)throw new Error('Cancelado');
        const data=await studioAdminFetch<{id:string}>(clipEndpoint,adminToken,{method:'POST',signal:ctrl.signal,headers:{'Content-Type':'video/mp4'},body:clip.file});
        uploaded.current.push(data.id);references.push({id:data.id,startSec:clip.startSec});
      }
      const data=await studioAdminFetch<{job:OriginalRenderStatus}>(endpoint,adminToken,{method:'POST',signal:ctrl.signal,body:JSON.stringify({...input,clips:references})});
      if(!ctrl.signal.aborted)setJob(data.job);
    }
    catch(e){await removeUploads();if(!ctrl.signal.aborted){if(e instanceof StudioAdminAuthError)onAuthRequired();setError(e instanceof Error?e.message:'No se pudo iniciar el render');}}
    finally{if(startRequest.current===ctrl){startRequest.current=null;setBusy(false);}}
  };
  const cancel=async()=>{
    if(!id)return;
    try{await studioAdminFetch(endpoint+'/'+encodeURIComponent(id)+'/cancel',adminToken,{method:'POST'});setPollRevision(v=>v+1);}
    catch(e){if(e instanceof StudioAdminAuthError)onAuthRequired();setError(e instanceof Error?e.message:'No se pudo cancelar');}
  };
  const loadFile=async()=>{
    if(!id||job?.status!=='completed'||fileRequest.current)return;
    setLoadingFile(true);setError('');const ctrl=new AbortController();fileRequest.current=ctrl;
    try{
      const response=await studioAdminResponse(endpoint+'/'+encodeURIComponent(id)+'/mp4',adminToken,{signal:ctrl.signal});
      if(!response.ok||!response.headers.get('content-type')?.includes('video/mp4'))throw new Error('No se pudo descargar el MP4. Comprueba la sesión y la caducidad.');
      const blob=await response.blob();if(ctrl.signal.aborted)return;
      clearVideo();const url=URL.createObjectURL(blob);objectUrl.current=url;setVideo(url);
    }catch(e){if(!ctrl.signal.aborted){if(e instanceof StudioAdminAuthError)onAuthRequired();setError(e instanceof Error?e.message:'No se pudo abrir el MP4');}}
    finally{if(fileRequest.current===ctrl){fileRequest.current=null;setLoadingFile(false);}}
  };
  const words=narration.trim()?narration.trim().split(/\s+/).length:0;
  const disabled=busy||isRunning||loadingFile;
  return <section className="space-y-4 rounded-2xl bg-[#14111c] border border-white/10 p-4 sm:p-5" aria-label="Producción del vídeo original">
    <div><p className="text-xs font-bold tracking-widest text-violet-300">VIRAL FACTORY · PRODUCCIÓN</p><h2 className="text-xl font-bold text-white mt-1">Convierte tu guion en un MP4</h2><p className="text-sm text-zinc-400 mt-1">Montaje de imágenes y vídeos propios o licenciados, locución neural y subtítulos dinámicos. Requiere una sesión de administrador.</p></div>
    <label className="block text-sm font-medium text-white">Locución final (solo el texto que se leerá)<textarea value={narration} maxLength={1800} rows={6} disabled={disabled} onChange={e=>onNarration(e.target.value)} placeholder="Escribe o pega el texto hablado, sin instrucciones de montaje ni hashtags." className="block w-full mt-2 rounded-xl bg-black/40 border border-white/15 p-3 text-white"/><span className="text-xs text-zinc-400">{words}/230 palabras · objetivo {duration} s (la duración real depende de la voz)</span></label>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><label className="text-sm text-zinc-200">Estilo<select value={theme} disabled={disabled} onChange={e=>setTheme(e.target.value as OriginalRenderInput['theme'])} className="block w-full mt-2 min-h-11 rounded-xl bg-[#181824] px-3 text-white"><option value="obsidian">Obsidian · violeta</option><option value="amber">Amber · cálido</option><option value="ocean">Ocean · turquesa</option></select></label><label className="text-sm text-zinc-200">Calidad<select value={resolution} disabled={disabled} onChange={e=>setResolution(e.target.value as OriginalRenderInput['resolution'])} className="block w-full mt-2 min-h-11 rounded-xl bg-[#181824] px-3 text-white"><option value="preview">Vista previa · 540 × 960</option><option value="full">Full HD · 1080 × 1920</option></select></label></div>
    <StudioVisualPicker images={images} onChange={setImages} disabled={disabled}/>
    <StudioClipPicker clips={clips} onChange={setClips} disabled={disabled} maxCount={6-images.length} autoSelect={autoSelect}/>
    {clips.length>0&&<label className="flex items-start gap-3 rounded-xl border border-violet-500/30 bg-violet-500/10 p-3 text-sm text-white"><input type="checkbox" checked={autoSelect} disabled={disabled} onChange={e=>setAutoSelect(e.target.checked)} className="mt-1 accent-violet-500"/><span><strong>Selección automática de momentos</strong><small className="block text-zinc-400 mt-1">Analiza luz, movimiento y detalle para elegir un inicio adecuado a la duración de cada escena. Desactiva para usar tus recortes manuales.</small></span></label>}
    <p className="text-xs text-zinc-400">{images.length+clips.length}/6 recursos. Los clips se suben únicamente al generar el vídeo.</p>
    <label className="flex items-start gap-2 text-sm text-zinc-300"><input type="checkbox" checked={rights} disabled={disabled} onChange={e=>setRights(e.target.checked)} className="mt-1 accent-violet-500"/> Confirmo que el texto y sus materiales son originales o tengo permiso para usarlos.</label>
    <div className="flex flex-wrap gap-2"><button type="button" disabled={disabled||images.length+clips.length>6||!rights||!title.trim()||title.trim().length>100||narration.trim().length<20||words>230} onClick={()=>void start()} className="min-h-12 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold disabled:opacity-40 inline-flex items-center gap-2">{busy||isRunning?<Loader2 size={18} className="animate-spin"/>:<Film size={18}/>} {busy?'Enviando…':isRunning?'Produciendo…':'Generar MP4'}</button>{isRunning&&<button type="button" onClick={()=>void cancel()} className="min-h-12 px-4 rounded-xl bg-white/10 text-white inline-flex items-center gap-2"><Square size={16}/> Cancelar</button>}</div>
    {job&&<div className="space-y-2" role="status"><div className="flex justify-between text-sm text-white"><span>{job.message}</span><span>{job.progress}%</span></div><progress max={100} value={job.progress} className="w-full accent-violet-500"/>{job.error&&<p className="text-sm text-rose-300">{job.error}</p>}{job.status==='completed'&&<p className="text-xs text-zinc-400">{job.width} × {job.height} · {job.durationSec?.toFixed(1)} s · archivo temporal, descárgalo antes de salir</p>}</div>}
    {error&&<div role="alert" className="text-sm text-rose-300">{error}{isRunning&&<button type="button" onClick={()=>setPollRevision(v=>v+1)} className="block mt-2 text-white underline">Reanudar consulta</button>}</div>}
    {job?.status==='completed'&&!video&&<button type="button" disabled={loadingFile} onClick={()=>void loadFile()} className="min-h-11 px-4 rounded-xl bg-white/10 text-white">{loadingFile?'Abriendo…':'Previsualizar y descargar MP4'}</button>}
    {video&&<div className="space-y-3"><video controls playsInline src={video} className="block w-full max-w-[300px] mx-auto aspect-[9/16] object-contain rounded-xl bg-black"/><a href={video} download="riffan-original.mp4" className="min-h-11 px-4 rounded-xl bg-white/10 text-white inline-flex items-center gap-2"><Download size={18}/> Descargar vídeo</a></div>}
  </section>;
}
