import React, { useEffect, useRef, useState } from 'react';
import { mountForestDrive } from './forestDriveEngine';
import type { AppLanguage } from '../../../types';
export function ForestDriveStage({lang,onClose}:{lang:AppLanguage;onClose:()=>void}){
  const host=useRef<HTMLDivElement>(null), exit=useRef(onClose);
  exit.current=onClose;
  const [unavailable,setUnavailable]=useState(false);
  useEffect(()=>{if(!host.current)return;setUnavailable(false);const game=mountForestDrive(host.current,{lang,onExit:()=>exit.current()});if(!game)setUnavailable(true);return()=>game?.destroy();},[lang]);
  return <div className="relative w-full h-[min(74dvh,720px)] min-h-[340px] bg-black rounded-xl overflow-hidden">
    <div ref={host} className="w-full h-full"/>
    {unavailable&&<div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-5 text-center text-white"><p>WebGL no disponible / WebGL unavailable</p><button className="min-h-11 px-5 bg-white text-black rounded-lg" onClick={onClose}>Volver / Back</button></div>}
  </div>;
}
