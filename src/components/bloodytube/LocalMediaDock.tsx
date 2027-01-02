import { armAndroidPip } from '../player/androidAutoPip';
import React, {useEffect, useRef, useState} from 'react';
import { PictureInPicture2, X } from 'lucide-react';

// Keep native media mounted outside world navigation. Files never leave the device.
export function LocalMediaDock() {
  const [file,setFile] = useState<File>();
  const media = useRef<HTMLVideoElement>(null);
  const [error,setError] = useState('');
  useEffect(()=>{
    const open = (event:Event) => {
      const next = (event as CustomEvent).detail;
      if (next instanceof File && /^(audio|video)\//.test(next.type)) setFile(next);
    };
    const close = () => setFile(undefined);
    window.addEventListener('bloodytube:file',open);
    window.addEventListener('bloodytube:stop',close);
    return ()=>{
      window.removeEventListener('bloodytube:file',open);
      window.removeEventListener('bloodytube:stop',close);
    };
  },[]);
  useEffect(()=>{
    const el = media.current;
    if (!file || !el) return;
    const url = URL.createObjectURL(file);
    setError('');
    el.src = url;
    let active = true;
    let release: (() => void) | undefined;
    const arm = () => { release ??= armAndroidPip(); };
    const disarm = () => { release?.(); release = undefined; };
    el.addEventListener('playing',arm);
    el.addEventListener('pause',disarm);
    el.addEventListener('ended',disarm);
    const play = () => { void el.play().catch(()=>{ if(active) setError('Pulsa reproducir para continuar.'); }); };
    const session = navigator.mediaSession;
    if(session) {
      if(typeof MediaMetadata !== 'undefined') session.metadata = new MediaMetadata({title:file.name,artist:'BloodyTube'});
      try {
        session.setActionHandler('play',play);
        session.setActionHandler('pause',()=>el.pause());
      } catch { /* Native controls remain available. */ }
    }
    play();
    return ()=>{
      active = false;
      el.removeEventListener('playing',arm);
      el.removeEventListener('pause',disarm);
      el.removeEventListener('ended',disarm);
      disarm();
      el.pause();
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(url);
      if(session) {
        session.metadata = null;
        try {
          session.setActionHandler('play',null);
          session.setActionHandler('pause',null);
        } catch { /* Unsupported actions. */ }
      }
    };
  },[file]);
  if(!file) return null;
  const video = file.type.startsWith('video/');
  return <aside aria-label="BloodyTube" className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-3 z-[100] w-80 max-w-[94vw] rounded-2xl bg-zinc-950 p-2 text-white border border-white/15 shadow-xl">
    <div className="flex items-center gap-2 pl-2">
      <span className="truncate text-sm flex-1">{file.name}</span>
      {video && document.pictureInPictureEnabled && <button aria-label="Ventana flotante" className="p-3" onClick={async()=>{
        try { await media.current?.requestPictureInPicture(); } catch {setError('Ventana flotante no disponible.');}
      }}><PictureInPicture2 size={18}/></button>}
      <button aria-label="Cerrar" className="p-3" onClick={()=>setFile(undefined)}><X size={18}/></button>
    </div>
    <video playsInline controls ref={media} className={video?'w-full max-h-[35vh]':'w-full h-14'}
      onPlaying={()=>setError('')} onError={()=>setError('No se pudo reproducir este archivo.')}/>
    {error && <p role="status" className="text-xs p-2">{error}</p>}
  </aside>;
}
