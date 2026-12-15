import React,{useEffect,useRef,useState} from 'react';
import {ImagePlus,ChevronLeft,ChevronRight,X} from 'lucide-react';
import {MAX_ORIGINAL_IMAGES,MAX_ORIGINAL_IMAGE_BYTES,type OriginalImage} from '../../../shared/studioOriginalVisuals';
export type StudioVisual=OriginalImage&{name:string};
async function compressVisual(file:File):Promise<StudioVisual>{
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024)throw new Error('Selecciona JPG, PNG o WebP de hasta 15 MB.');
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    if(img.naturalWidth<32||img.naturalHeight<32||img.naturalWidth*img.naturalHeight>40_000_000)throw new Error('Dimensiones de imagen no admitidas.');
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw new Error('No se pudo procesar la imagen.');
    for(const max of [1280,960,720,540]){
      const factor=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));canvas.width=Math.max(32,Math.round(img.naturalWidth*factor));canvas.height=Math.max(32,Math.round(img.naturalHeight*factor));
      ctx.fillStyle='#111018';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      for(const q of [.82,.68,.52]){
        const base64=canvas.toDataURL('image/jpeg',q).split(',')[1];
        if(base64&&base64.length<=Math.floor(MAX_ORIGINAL_IMAGE_BYTES/3)*4)return {base64,name:file.name.slice(0,80)};
      }
    }
    throw new Error('No se pudo comprimir la imagen al límite admitido.');
  }finally{URL.revokeObjectURL(url);}
}
export function StudioVisualPicker({images,onChange,disabled}:{images:StudioVisual[];onChange:(images:StudioVisual[])=>void;disabled:boolean}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const active=useRef(true);
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  const add=async(files:FileList|null)=>{
    if(!files||busy||disabled)return;
    const picked=Array.from(files).slice(0,MAX_ORIGINAL_IMAGES-images.length);if(!picked.length)return;
    setBusy(true);setError('');const next=[...images];const failures:string[]=[];
    for(const file of picked){try{next.push(await compressVisual(file));}catch(e){failures.push(file.name+': '+(e instanceof Error?e.message:'No se pudo abrir'));}}
    if(active.current){onChange(next);setError(failures.join(' · '));setBusy(false);}
  };
  const reorder=(i:number,d:number)=>{const j=i+d;if(j<0||j>=images.length)return;const next=[...images];[next[i],next[j]]=[next[j],next[i]];onChange(next);};
  return <section className="space-y-3 rounded-xl border border-white/10 bg-black/20 p-3" aria-label="Montaje visual">
    <div className="flex items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-white">Imágenes del vídeo</h3><p className="text-xs text-zinc-400">Hasta seis imágenes propias o licenciadas. Se montan en orden y se ajustan a la voz.</p></div><span className="text-xs text-zinc-400">{images.length}/{MAX_ORIGINAL_IMAGES}</span></div>
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{images.map((image,i)=><div key={i} className="rounded-lg overflow-hidden bg-[#181824] border border-white/10"><div className="relative aspect-[9/16]"><img src={'data:image/jpeg;base64,'+image.base64} alt={image.name} className="w-full h-full object-cover"/><span className="absolute left-1 top-1 bg-black/70 text-white text-xs rounded px-2 py-1">{i+1}</span></div><p title={image.name} className="truncate px-2 pt-1 text-xs text-zinc-300">{image.name}</p><div className="flex items-center justify-between p-1"><button type="button" disabled={disabled||busy||i===0} onClick={()=>reorder(i,-1)} aria-label={'Mover imagen '+(i+1)+' antes'} className="p-2 text-white disabled:opacity-30"><ChevronLeft size={17}/></button><button type="button" disabled={disabled||busy||i===images.length-1} onClick={()=>reorder(i,1)} aria-label={'Mover imagen '+(i+1)+' después'} className="p-2 text-white disabled:opacity-30"><ChevronRight size={17}/></button><button type="button" disabled={disabled||busy} onClick={()=>onChange(images.filter((_,j)=>j!==i))} aria-label={'Quitar imagen '+(i+1)} className="p-2 text-white disabled:opacity-30"><X size={17}/></button></div></div>)}</div>
    <label className={'min-h-11 inline-flex gap-2 items-center px-3 rounded-lg bg-white/10 text-sm text-white '+(disabled||busy||images.length>=MAX_ORIGINAL_IMAGES?'opacity-40 pointer-events-none':'cursor-pointer')}><ImagePlus size={18}/>{busy?'Preparando imágenes…':'Añadir imágenes'}<input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={disabled||busy||images.length>=MAX_ORIGINAL_IMAGES} onChange={e=>{void add(e.target.files);e.target.value='';}} className="sr-only"/></label>
    {error&&<p role="alert" className="text-xs text-rose-300">{error}</p>}
    <p className="text-xs text-zinc-400">{images.length?'Encuadre vertical centrado, zoom suave y cortes cerca de las pausas de la narración.':'Sin imágenes, se utilizará el fondo gráfico seleccionado.'}</p>
  </section>;
}
