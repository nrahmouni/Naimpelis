import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, Gamepad2, Loader2, Play, RotateCcw, Trophy } from 'lucide-react';
import { useBackInterceptor } from '../../lib/backInterceptor';
const games = [{"id":"velocityrush","title":"Velocity Rush","desc":"Esquiva tráfico y recoge energía","category":"arcade","color":"#38bdf8","cls":"racing"},{"id":"orbitdefender","title":"Orbit Defender","desc":"Defiende la estación de oleadas alienígenas","category":"arcade","color":"#c084fc","cls":"space"},{"id":"crystalheist","title":"Crystal Heist","desc":"Recupera cristales y evita centinelas","category":"puzzle","color":"#2dd4bf","cls":"puzzle"},{"id":"precisiongolf","title":"Precision Golf","desc":"Apunta y supera seis circuitos","category":"sports","color":"#a3e635","cls":"golf"},{"id":"neonrally","title":"Neon Rally Court","desc":"Duelo de precisión contra la IA","category":"sports","color":"#fb7185","cls":"pingpong"}];

type Handle = {destroy:()=>void};
type Runtime = {mount:(el:HTMLElement,id:string,onClose:()=>void,externalKeys?:boolean)=>Handle};
function getRuntime() { return (window as unknown as {RiffanOriginals?:Runtime}).RiffanOriginals; }
let runtimePromise: Promise<Runtime> | undefined;
function loadRuntime() {
  const existing = getRuntime();
  if (existing) return Promise.resolve(existing);
  if (!runtimePromise) {
    runtimePromise = new Promise<Runtime>((resolve,reject) => {
      const script = document.createElement('script');
      script.src = import.meta.env.BASE_URL+'tv/riffan-originals.js?v=20261213-ux3';
      const timeout = window.setTimeout(() => fail(), 15000);
      function fail() { window.clearTimeout(timeout); script.remove(); reject(new Error('Game engine unavailable')); }
      script.onload = () => { window.clearTimeout(timeout); const api = getRuntime(); if (api) resolve(api); else fail(); };
      script.onerror = fail;
      document.body.appendChild(script);
    }).catch(error => { runtimePromise = undefined; throw error; });
  }
  return runtimePromise;
}
const art = ['M60 10h40l15 42H45z M80 10v42','M80 5l30 45-30-10-30 10z','M80 5l25 25-25 25-25-25z','M110 8v44M110 8h30v15h-30M35 44h40','M20 12v36M140 12v36M80 0v60'];
export const RiffanOriginalsCollection:React.FC=()=>{
  const [active,setActive]=useState<string|null>(null);
  const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
  const [attempt,setAttempt]=useState(0);
  const host=useRef<HTMLDivElement>(null);
  const lastGame=useRef<string|null>(null);
  const cardRefs=useRef<Record<string,HTMLButtonElement|null>>({});
  const errorRetry=useRef<HTMLButtonElement>(null);
  const close=()=>setActive(null);
  useBackInterceptor(Boolean(active),'riffan-originals',close,{priority:35});
  useEffect(()=>{
    if(!active) { if(lastGame.current) cardRefs.current[lastGame.current]?.focus(); return; }
    let cancelled=false,handle:Handle|undefined;
    setStatus('loading');
    void loadRuntime().then(api=>{
      if(cancelled||!host.current)return;
      handle=api.mount(host.current,active,()=>setActive(null));
      setStatus('ready');
    }).catch(()=>{if(!cancelled)setStatus('error');});
    return ()=>{cancelled=true;handle?.destroy();};
  },[active,attempt]);
  useEffect(()=>{ if(status==='error') errorRetry.current?.focus(); if(status==='ready') host.current?.querySelector<HTMLButtonElement>('[data-ro="start"]')?.focus(); },[status]);
  const game=games.find(g=>g.id===active);
  const best=(id:string)=>{try{return Math.max(0,Number(localStorage.getItem('riffan-original-'+id))||0);}catch{return 0;}};
  return <section className="space-y-4 min-w-0">
    <link rel="stylesheet" href={import.meta.env.BASE_URL+'tv/riffan-originals.css?v=20261213-ux3'}/>
    {active&&game ? <div className="rtv-original-overlay" role="dialog" aria-modal="true" aria-label={game.title} data-tv-modal="true">
      <div ref={host} className={status==='ready'?'':'hidden'}/>
      {status!=='ready' && <div className="rtv-original-state">
        {status==='loading'?<><Loader2 className="w-8 h-8 animate-spin"/><p role="status">Cargando {game.title}…</p></>:<><AlertCircle size={32}/><h2 className="text-xl font-semibold">No se pudo abrir {game.title}</h2><button ref={errorRetry} type="button" className="rtv-cta-primary min-h-11 px-5 rounded-xl flex items-center gap-2" onClick={()=>setAttempt(a=>a+1)}><RotateCcw size={18}/>Reintentar</button></>}
        <button type="button" data-tv-close="true" onClick={close} className="min-h-11 px-5 rounded-xl bg-white/10 flex items-center gap-2"><ArrowLeft size={18}/>Volver</button>
      </div>}
    </div>:<>
      <div className="flex items-center justify-between gap-3"><div><h2 className="font-display text-2xl font-semibold text-white">Riffan Originals</h2><p className="text-sm text-zinc-400 mt-1">Cinco juegos exclusivos · Juego local</p></div><Gamepad2 className="text-zinc-400 shrink-0" size={28}/></div>
      <div className="ro-collection">{games.map((g,i)=><button type="button" className="ro-card group" key={g.id} ref={el=>{cardRefs.current[g.id]=el;}} onClick={()=>{lastGame.current=g.id;setStatus('loading');setActive(g.id);}}>
        <svg viewBox="0 0 160 90" width="100%" aria-hidden="true"><rect width="160" height="90" rx="8" fill="#080b12"/><g transform="translate(0 15)"><path d={art[i]} stroke={g.color} strokeWidth="3" fill="none"/><circle cx={i===3?35:80} cy="30" r="6" fill={g.color}/></g></svg>
        <strong>{g.title}</strong><small>{g.desc}</small>
        <span className="flex items-center justify-between gap-2 mt-3 text-xs text-zinc-300"><span className="flex items-center gap-1"><Trophy size={14}/> {best(g.id)}</span><Play size={16} aria-hidden="true"/></span>
      </button>)}</div>
    </>}
  </section>;
};
