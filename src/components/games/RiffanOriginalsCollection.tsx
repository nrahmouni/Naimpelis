import React, { useEffect, useRef, useState } from 'react';
const games = [{"id":"velocityrush","title":"Velocity Rush","desc":"Esquiva tráfico y recoge energía","category":"arcade","color":"#38bdf8","cls":"racing"},{"id":"orbitdefender","title":"Orbit Defender","desc":"Defiende la estación de oleadas alienígenas","category":"arcade","color":"#c084fc","cls":"space"},{"id":"crystalheist","title":"Crystal Heist","desc":"Recupera cristales y evita centinelas","category":"puzzle","color":"#2dd4bf","cls":"puzzle"},{"id":"precisiongolf","title":"Precision Golf","desc":"Apunta y supera seis circuitos","category":"sports","color":"#a3e635","cls":"golf"},{"id":"neonrally","title":"Neon Rally Court","desc":"Duelo de precisión contra la IA","category":"sports","color":"#fb7185","cls":"pingpong"}];
type Handle = {destroy:()=>void};
type Runtime = {mount:(el:HTMLElement,id:string,onClose:()=>void,externalKeys?:boolean)=>Handle};
export const RiffanOriginalsCollection:React.FC=()=>{
 const [active,setActive]=useState<string|null>(null);
 const [error,setError]=useState(false);
 const host=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!active)return;
  let cancelled=false,handle:Handle|undefined;
  const launch=()=>{if(cancelled||!host.current)return;const api=(window as unknown as {RiffanOriginals?:Runtime}).RiffanOriginals;if(!api){setError(true);return;}handle=api.mount(host.current,active,()=>setActive(null));};
  const existing=(window as unknown as {RiffanOriginals?:Runtime}).RiffanOriginals;
  if(existing){launch();return ()=>{cancelled=true;handle?.destroy();};}
  const script=document.createElement('script');script.src=import.meta.env.BASE_URL+'tv/riffan-originals.js';script.onload=launch;script.onerror=()=>{if(!cancelled)setError(true);};document.body.appendChild(script);
  return ()=>{cancelled=true;handle?.destroy();script.remove();};
 },[active]);
 return <section className="space-y-3 min-w-0"><link rel="stylesheet" href={import.meta.env.BASE_URL+'tv/riffan-originals.css'}/>{active?<><div ref={host}/>{error&&<button type="button" onClick={()=>setActive(null)}>No se pudo cargar el juego · Volver</button>}</>:<><h2 className="font-display text-xl font-bold text-white">Riffan Originals</h2><p className="text-sm text-zinc-400">Cinco juegos exclusivos · Solo local · Móvil, teclado y TV</p><div className="ro-collection">{games.map((g,i)=><button type="button" className="ro-card" key={g.id} onClick={()=>{setError(false);setActive(g.id);}}><svg viewBox="0 0 160 60" width="100%" aria-hidden="true"><rect width="160" height="60" rx="8" fill="#080b12"/><path d={['M60 10h40l15 42H45z M80 10v42','M80 5l30 45-30-10-30 10z','M80 5l25 25-25 25-25-25z','M110 8v44M110 8h30v15h-30M35 44h40','M20 12v36M140 12v36M80 0v60'][i]} stroke={g.color} strokeWidth="3" fill="none"/><circle cx={i===3?35:80} cy="30" r="6" fill={g.color}/></svg><strong>{g.title}</strong><small>{g.desc}</small></button>)}</div></>}</section>;
};
