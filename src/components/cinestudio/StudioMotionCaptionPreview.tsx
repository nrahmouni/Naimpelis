import React,{useEffect,useMemo,useState} from 'react';
import {motion,useReducedMotion} from 'motion/react';
import type {CineStudioSceneClip,CineStudioSubtitlePreset} from '../../../shared/cineStudioTypes';
import {buildCaptionGroups,getCaptionFrame,normalizeCaptionWords} from '../../../shared/studioCaptionMotion';

export function StudioMotionCaptionPreview({scene,preset,text}:{scene:CineStudioSceneClip;preset:CineStudioSubtitlePreset;text:string}){
 const reduced=useReducedMotion();
 const [playing,setPlaying]=useState(false);
 const [time,setTime]=useState(0);
 const words=useMemo(()=>{
  const actual=normalizeCaptionWords(scene.wordTimestamps||[]);
  const tokens=text.trim().split(/\s+/).filter(Boolean);
  if(actual.length&&actual.length===tokens.length)return actual.map((w,i)=>({...w,text:tokens[i]}));
  const step=Math.max(.16,Math.min(.5,(scene.sourceDurationSec||4)/Math.max(1,tokens.length)));
  return tokens.map((word,i)=>({text:word,startSec:i*step,endSec:(i+1)*step}));
 },[scene.wordTimestamps,scene.sourceDurationSec,text]);
 const groups=useMemo(()=>buildCaptionGroups(words,preset),[words,preset]);
 const duration=groups.at(-1)?.endSec||0;
 useEffect(()=>{setTime(0);setPlaying(false);},[scene.id,preset,text]);
 useEffect(()=>{
  if(!playing||duration<=0)return;
  let frame=0;let previous=performance.now();
  const tick=(now:number)=>{const delta=Math.min(.1,(now-previous)/1000);previous=now;setTime(t=>Math.min(duration,t+delta));frame=requestAnimationFrame(tick);};
  frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);
 },[playing,duration]);
 useEffect(()=>{if(playing&&time>=duration)setPlaying(false);},[time,duration,playing]);
 const current=getCaptionFrame(groups,time);
 const palette=preset==='neon_pop'?'#38bdf8':preset==='kinetic_glow_center'?'#ff9966':preset==='single_word_flash'||preset==='cinema_minimal'?'#ffffff':'#ffe000';
 if(!duration||preset==='none')return null;
 return <div className="absolute inset-x-3 bottom-5 z-10 flex flex-col items-center gap-2">
  <div className="min-h-12 flex items-center justify-center text-center pointer-events-none">
   {current&&<motion.div key={current.group.startSec} initial={reduced?false:{scale:.92,opacity:.65}} animate={{scale:1,opacity:1}} transition={{duration:.14,ease:'easeOut'}} className="inline-flex flex-wrap justify-center gap-x-1.5 gap-y-0.5 px-2 py-1 text-[clamp(12px,2vw,20px)] font-black leading-tight" style={{textShadow:'0 2px 3px #000,0 -1px 3px #000,2px 0 3px #000,-2px 0 3px #000'}}>
    {current.group.words.map((word,i)=><motion.span key={i} animate={{color:i===current.active||preset==='bold_yellow'?palette:'#fff',scale:!reduced&&i===current.active&&preset!=='cinema_minimal'?1.06:1}} transition={{duration:.09}}>{word.text}</motion.span>)}
   </motion.div>}
  </div>
  <div className="w-full max-w-[220px] rounded-lg bg-black/85 px-2 py-1.5 flex flex-col gap-1">
   <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-300"><button type="button" className="min-h-8 font-semibold text-white" onClick={()=>{if(time>=duration)setTime(0);setPlaying(!playing);}}>{playing?'Pausar':'Animar subtítulos'}</button><span>{time.toFixed(1)} s</span></div>
   <input type="range" min={0} max={duration} step={.02} value={Math.min(time,duration)} aria-label="Tiempo de prueba de subtítulos" onChange={e=>{setPlaying(false);setTime(Number(e.target.value));}} className="w-full accent-violet-400"/>
   <span className="text-[9px] text-zinc-400">{scene.wordTimestamps?.length===words.length?'Tiempos de escena':'Estimación visual'} · vista de estilo, sin audio</span>
  </div>
 </div>;
}
