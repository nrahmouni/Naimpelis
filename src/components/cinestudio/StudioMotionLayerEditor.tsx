import React,{useEffect,useRef,useState} from 'react';
import {Layers,Plus,Trash2,Play,Pause,Save} from 'lucide-react';
import type {CineStudioSceneClip,CineStudioAspectRatio} from '../../../shared/cineStudioTypes';
import {motionLayerFrame,normalizeMotionLayers,buildMotionLayerTemplate,type StudioMotionLayer,type StudioLayerTemplate} from '../../../shared/studioMotionLayers';
import {useCineStudioLang} from './cineStudioLangContext';

type Props={scene:CineStudioSceneClip;aspectRatio:CineStudioAspectRatio;onSave:(layers:StudioMotionLayer[])=>Promise<void>;disabled?:boolean};
const clamp=(v:number)=>Math.max(.05,Math.min(.95,v));
export function StudioMotionLayerEditor({scene,aspectRatio,onSave,disabled=false}:Props){
 const {t}=useCineStudioLang();
 const duration=Math.min(90,Math.max(3,scene.sourceDurationSec-scene.trimInSec-scene.trimOutSec)/Math.max(.5,Math.min(2,scene.speed||1)));
 const [layers,setLayers]=useState<StudioMotionLayer[]>(()=>normalizeMotionLayers(scene.motionLayers,duration));
 const [selected,setSelected]=useState<string|null>(layers[0]?.id||null);
 const [endpoint,setEndpoint]=useState<'start'|'end'>('start');
 const [time,setTime]=useState(0);
 const [playing,setPlaying]=useState(false);
 const [saving,setSaving]=useState(false);
 const [status,setStatus]=useState('');
 const canvas=useRef<HTMLDivElement>(null);
 const dragging=useRef<string|null>(null);
 const active=layers.find(l=>l.id===selected);
 const dirty=JSON.stringify(normalizeMotionLayers(layers,duration))!==JSON.stringify(normalizeMotionLayers(scene.motionLayers,duration));
 useEffect(()=>{setPlaying(false);setTime(0);setLayers(normalizeMotionLayers(scene.motionLayers,duration));setStatus('');},[scene.id,scene.motionLayers,duration]);
 useEffect(()=>{
  if(!playing)return;
  let frame=0;let previous=performance.now();
  const tick=(now:number)=>{const delta=Math.min(.1,(now-previous)/1000);previous=now;setTime(t=>Math.min(duration,t+delta));frame=requestAnimationFrame(tick);};
  frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);
 },[playing,duration]);
 useEffect(()=>{if(time>=duration&&playing)setPlaying(false);},[time,duration,playing]);
 const update=(id:string,patch:Partial<StudioMotionLayer>)=>setLayers(ls=>ls.map(l=>l.id===id?{...l,...patch}:l));
 const choose=(l:StudioMotionLayer,point:'start'|'end'=endpoint)=>{setSelected(l.id);setEndpoint(point);setPlaying(false);setTime(point==='start'?l.startSec:Math.max(l.startSec,l.endSec-.001));};
 const add=()=>{
  if(layers.length>=8)return;
  const id='layer_'+Date.now().toString(36);
  const l:StudioMotionLayer={id,text:t('Nuevo título','New title'),startSec:0,endSec:Math.min(duration,3),x:.5,y:.25,endX:.5,endY:.25,fontScale:.04,color:'#FFFFFF',fade:true};
  setLayers(ls=>[...ls,l]);choose(l);
 };
 const addTemplate=(template:StudioLayerTemplate)=>{
  if(layers.length>6)return;
  const items=buildMotionLayerTemplate(template,duration,'tpl_'+Date.now().toString(36));
  if(!items.length)return;
  setLayers(ls=>[...ls,...items]);choose(items[0]);
 };
 const drag=(e:React.PointerEvent,id:string)=>{
  const rect=canvas.current?.getBoundingClientRect();if(!rect||!rect.width||!rect.height)return;
  const x=clamp((e.clientX-rect.left)/rect.width),y=clamp((e.clientY-rect.top)/rect.height);
  update(id,endpoint==='start'?{x,y}:{endX:x,endY:y});
 };
 const save=async()=>{
  setSaving(true);setStatus('');
  try{const clean=normalizeMotionLayers(layers,duration);if(clean.length!==layers.length)throw Error(t('Revisa los textos y los intervalos de las capas.','Check layer texts and time intervals.'));await onSave(clean);setStatus(t('Capas guardadas y confirmadas en el servidor.','Layers saved and confirmed on the server.'));}catch(e){setStatus(e instanceof Error?e.message:t('No se pudieron guardar las capas.','Could not save layers.'));}finally{setSaving(false);}
 };
 return <section className="rounded-2xl bg-[#0B0C13] border border-white/10 p-4 space-y-4">
  <div className="flex items-center justify-between gap-2"><div><h3 className="font-bold text-white flex items-center gap-2"><Layers size={18} className="text-violet-400"/> {t('Capas de movimiento','Motion layers')}</h3><p className="text-xs text-zinc-400 mt-1">{t('Títulos animados en la toma seleccionada · hasta 8 capas.','Animated titles on the selected shot · up to 8 layers.')}</p></div><button type="button" onClick={add} disabled={disabled||layers.length>=8} className="min-h-11 px-3 rounded-xl bg-violet-600 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"><Plus size={16}/> {t('Capa','Layer')}</button></div>
  <div className="flex flex-wrap gap-2"><span className="self-center text-xs text-zinc-400">{t('Plantillas:','Templates:')}</span>{([['cinematic_title',t('Título cine','Cinema title')],['lower_third',t('Rótulo inferior','Lower third')],['chapter_marker',t('Capítulo','Chapter')]] as const).map(([id,label])=><button type="button" key={id} disabled={disabled||layers.length>6} onClick={()=>addTemplate(id)} className="min-h-10 rounded-lg bg-white/[0.06] hover:bg-violet-500/20 px-3 text-xs font-semibold text-zinc-200 disabled:opacity-40">{label}</button>)}</div>
  <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
   <div className="space-y-2">
    <div ref={canvas} className="relative mx-auto w-full max-w-[360px] bg-black rounded-xl overflow-hidden border border-white/10" style={{aspectRatio:aspectRatio.replace(':',' / '),containerType:'size'}}>
     {scene.thumbnailDataUrl&&<img src={scene.thumbnailDataUrl} alt={t('Fotograma de referencia','Reference frame')} draggable={false} className="absolute inset-0 w-full h-full object-contain pointer-events-none"/>}
     <div aria-hidden className="absolute inset-[8%] border border-dashed border-white/30 pointer-events-none"/>
     {layers.map(l=>{
      const edit=selected===l.id&&!playing;
      const frame=edit?{x:endpoint==='start'?l.x:l.endX,y:endpoint==='start'?l.y:l.endY,opacity:1}:motionLayerFrame(l,time);
      if(!frame)return null;
      return <button type="button" key={l.id} aria-label={t('Mover ','Move ')+l.text} disabled={disabled||playing} onPointerDown={e=>{if(playing||disabled)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);choose(l);dragging.current=l.id;}} onPointerMove={e=>{if(dragging.current===l.id)drag(e,l.id);}} onPointerUp={()=>{dragging.current=null;}} onPointerCancel={()=>{dragging.current=null;}} onClick={()=>choose(l)} className={'absolute max-w-[92%] px-1 text-center font-bold leading-tight touch-none select-none break-words '+(edit?'outline outline-1 outline-violet-400':'')} style={{left:frame.x*100+'%',top:frame.y*100+'%',transform:'translate(-50%, -50%)',opacity:frame.opacity,color:l.color,fontSize:(l.fontScale*100)+'cqh',textShadow:'0 1px 3px #000,1px 0 2px #000,-1px 0 2px #000'}}>{l.text}</button>;
     })}
    </div>
    <div className="flex items-center gap-2"><button type="button" aria-label={playing?t('Pausar','Pause'):t('Reproducir animación','Play animation')} onClick={()=>{if(time>=duration)setTime(0);setPlaying(!playing);}} className="min-h-10 min-w-10 rounded-lg bg-white/10 text-white grid place-items-center">{playing?<Pause size={18}/>:<Play size={18}/>}</button><input type="range" min={0} max={duration} step={.05} value={Math.min(time,duration)} aria-label={t('Tiempo de previsualización','Preview time')} onChange={e=>{setPlaying(false);setSelected(null);setTime(Number(e.target.value));}} className="w-full accent-violet-400"/><span className="text-xs text-zinc-300 tabular-nums">{time.toFixed(1)}s</span></div>
    <p className="text-xs text-zinc-400">{t('Vista sobre fotograma fijo. La muestra MP4 utiliza las capas renderizadas.','Static frame preview. The MP4 sample renders the actual layers.')}</p>
   </div>
   <div className="space-y-3 min-w-0">
    {layers.length===0&&<p className="text-sm text-zinc-400">{t('Añade una capa para crear un título, una etiqueta o una llamada de atención.','Add a layer to create a title, label, or callout.')}</p>}
    {layers.map(l=><div key={l.id} className="flex gap-2"><button type="button" onClick={()=>choose(l)} className={'min-h-10 flex-1 truncate text-left px-3 rounded-lg text-sm '+(l.id===selected?'bg-violet-600 text-white':'bg-white/5 text-zinc-300')}>{l.text||t('Sin texto','Untitled')}</button><button type="button" aria-label={t('Eliminar ','Delete ')+l.text} disabled={disabled} onClick={()=>{setLayers(ls=>ls.filter(x=>x.id!==l.id));if(selected===l.id)setSelected(null);}} className="min-w-10 rounded-lg bg-white/5 text-rose-300 grid place-items-center"><Trash2 size={16}/></button></div>)}
    {active&&<fieldset disabled={disabled} className="space-y-3">
      <label className="block text-xs text-zinc-400">{t('Texto','Text')}<input value={active.text} maxLength={100} onChange={e=>update(active.id,{text:e.target.value})} className="block w-full mt-1 min-h-11 rounded-lg bg-black/50 border border-white/10 px-3 text-white text-sm"/></label>
      <div className="grid grid-cols-2 gap-2">
       <label className="text-xs text-zinc-400">{t('Inicio (s)','Start (s)')}<input type="number" min={0} max={Math.max(0,active.endSec-.1)} step={.1} value={active.startSec} onChange={e=>update(active.id,{startSec:Math.max(0,Math.min(active.endSec-.1,Number(e.target.value)||0))})} className="block w-full min-h-10 rounded-lg bg-black/50 px-2 text-white"/></label>
       <label className="text-xs text-zinc-400">{t('Final (s)','End (s)')}<input type="number" min={active.startSec+.1} max={duration} step={.1} value={active.endSec} onChange={e=>update(active.id,{endSec:Math.min(duration,Math.max(active.startSec+.1,Number(e.target.value)||0))})} className="block w-full min-h-10 rounded-lg bg-black/50 px-2 text-white"/></label>
      </div>
      <div className="grid grid-cols-2 gap-2">{(['start','end'] as const).map(point=><button type="button" key={point} aria-pressed={endpoint===point} onClick={()=>choose(active,point)} className={'min-h-10 rounded-lg text-xs font-semibold '+(endpoint===point?'bg-violet-600 text-white':'bg-white/5 text-zinc-300')}>{point==='start'?t('Posición inicial','Start position'):t('Posición final','End position')}</button>)}</div>
      <div className="grid grid-cols-2 gap-2">{(['x','y'] as const).map(axis=>{const key=endpoint==='start'?axis:axis==='x'?'endX':'endY';return <label key={axis} className="text-xs text-zinc-400">{axis.toUpperCase()} · {Math.round(active[key]*100)}%<input type="range" min={.05} max={.95} step={.01} value={active[key]} onChange={e=>update(active.id,{[key]:Number(e.target.value)})} className="block w-full accent-violet-400"/></label>;})}</div>
      <label className="block text-xs text-zinc-400">{t('Tamaño','Size')}<input type="range" min={.015} max={.075} step={.001} value={active.fontScale} onChange={e=>update(active.id,{fontScale:Number(e.target.value)})} className="block w-full accent-violet-400"/></label>
      <div className="flex items-center gap-4"><label className="flex gap-2 items-center text-xs text-zinc-300">{t('Color','Color')}<input type="color" value={active.color} onChange={e=>update(active.id,{color:e.target.value})} className="w-10 h-9"/></label><label className="flex gap-2 items-center text-xs text-zinc-300"><input type="checkbox" checked={active.fade} onChange={e=>update(active.id,{fade:e.target.checked})}/> {t('Fundido','Fade')}</label></div>
    </fieldset>}
    <button type="button" disabled={saving||disabled||!dirty} onClick={()=>void save()} className="min-h-11 w-full rounded-xl bg-violet-600 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-40"><Save size={16}/>{saving?t('Guardando…','Saving…'):t('Guardar capas','Save layers')}</button>
    {status&&<p role="status" className="text-xs text-zinc-300">{status}</p>}
   </div>
  </div>
 </section>;
}
