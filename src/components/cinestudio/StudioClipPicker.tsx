import React,{useEffect,useRef,useState} from 'react';
import {Film,X,ChevronLeft,ChevronRight} from 'lucide-react';
import {MAX_ORIGINAL_CLIPS,MAX_ORIGINAL_CLIP_BYTES} from '../../../shared/studioOriginalClips';
export type StudioLocalClip={file:File;startSec:number;duration:number;url:string};
export function StudioClipPicker({clips,onChange,disabled,maxCount,autoSelect=false}:{clips:StudioLocalClip[];onChange:(clips:StudioLocalClip[])=>void;disabled:boolean;maxCount:number;autoSelect?:boolean}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const urls=useRef(new Set<string>()),mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;for(const url of urls.current)URL.revokeObjectURL(url);urls.current.clear();};},[]);
  const add=async(files:FileList|null)=>{
    if(!files||busy||disabled)return;
    const picked=Array.from(files).slice(0,Math.max(0,Math.min(MAX_ORIGINAL_CLIPS,maxCount)-clips.length));
    if(!picked.length)return;
    setBusy(true);setError('');const next=[...clips],errors:string[]=[];
    for(const file of picked){
      if(file.size>MAX_ORIGINAL_CLIP_BYTES||!file.name.toLowerCase().endsWith('.mp4')){errors.push(file.name+': MP4 de hasta 8 MB');continue;}
      const url=URL.createObjectURL(file);urls.current.add(url);
      const video=document.createElement('video');video.preload='metadata';
      try{
        await new Promise<void>((resolve,reject)=>{
          const timeout=window.setTimeout(()=>finish(new Error('No se pudo leer el vídeo')),6000);
          function finish(err?:Error){window.clearTimeout(timeout);video.onloadedmetadata=null;video.onerror=null;err?reject(err):resolve();}
          video.onloadedmetadata=()=>finish();video.onerror=()=>finish(new Error('Formato no compatible'));video.src=url;
        });
        if(!Number.isFinite(video.duration)||video.duration<1||video.duration>30.1||video.videoWidth<32||video.videoHeight<32||video.videoWidth>1920||video.videoHeight>1920||video.videoWidth*video.videoHeight>2073600)throw new Error('Usa un fragmento de 1 a 30 segundos, hasta Full HD.');
        if(!mounted.current){URL.revokeObjectURL(url);urls.current.delete(url);continue;}
        next.push({file,startSec:0,duration:video.duration,url});
      }catch(e){URL.revokeObjectURL(url);urls.current.delete(url);errors.push(file.name+': '+(e instanceof Error?e.message:'No válido'));}
      finally{video.removeAttribute('src');video.load();}
    }
    if(mounted.current){onChange(next);setError(errors.join(' · '));setBusy(false);}
  };
  const reorder=(i:number,d:number)=>{const j=i+d;if(j<0||j>=clips.length)return;const next=[...clips];[next[i],next[j]]=[next[j],next[i]];onChange(next);};
  return <section className="space-y-3 rounded-xl border border-white/10 bg-black/20 p-3" aria-label="Fragmentos de vídeo">
    <div><h3 className="text-sm font-bold text-white">Clips propios o licenciados</h3><p className="text-xs text-zinc-400">Hasta 3 MP4 H.264, 8 MB y 30 s por clip. Se reproducen después de las imágenes, con la locución como audio principal. Si sobra tiempo se mantiene el último fotograma.</p></div>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{clips.map((clip,i)=><div key={clip.url} className="rounded-lg overflow-hidden bg-[#181824] border border-white/10 p-2 space-y-2"><video src={clip.url} controls muted playsInline preload="metadata" className="w-full aspect-[9/16] object-contain bg-black rounded-md"/><p className="truncate text-xs text-zinc-300" title={clip.file.name}>{i+1}. {clip.file.name}</p>{autoSelect?<p className="text-xs text-violet-300">Inicio seleccionado automáticamente al producir</p>:<label className="block text-xs text-zinc-300">Inicio: {clip.startSec.toFixed(1)} s<input type="range" min={0} max={Math.max(0,Math.floor((clip.duration-1)*10)/10)} step={.1} value={clip.startSec} disabled={disabled||busy} onChange={e=>onChange(clips.map((c,j)=>i===j?{...c,startSec:Number(e.target.value)}:c))} className="block w-full accent-violet-500"/></label>}<div className="flex items-center justify-between"><button type="button" disabled={disabled||busy||i===0} onClick={()=>reorder(i,-1)} aria-label="Mover clip antes" className="p-2 text-white disabled:opacity-30"><ChevronLeft size={17}/></button><button type="button" disabled={disabled||busy||i===clips.length-1} onClick={()=>reorder(i,1)} aria-label="Mover clip después" className="p-2 text-white disabled:opacity-30"><ChevronRight size={17}/></button><button type="button" disabled={disabled||busy} onClick={()=>{URL.revokeObjectURL(clip.url);urls.current.delete(clip.url);onChange(clips.filter((_,j)=>j!==i));}} aria-label="Quitar clip" className="p-2 text-white disabled:opacity-30"><X size={17}/></button></div></div>)}</div>
    <label className={'min-h-11 inline-flex gap-2 items-center px-3 rounded-lg bg-white/10 text-sm text-white '+(disabled||busy||clips.length>=Math.min(MAX_ORIGINAL_CLIPS,maxCount)?'opacity-40 pointer-events-none':'cursor-pointer')}><Film size={18}/>{busy?'Leyendo clips…':'Añadir MP4'}<input type="file" multiple accept="video/mp4,.mp4" disabled={disabled||busy||clips.length>=Math.min(MAX_ORIGINAL_CLIPS,maxCount)} onChange={e=>{void add(e.target.files);e.target.value='';}} className="sr-only"/></label>
    {error&&<p role="alert" className="text-xs text-rose-300">{error}</p>}
  </section>;
}
