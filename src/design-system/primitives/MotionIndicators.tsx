import React, { useEffect, useRef } from 'react';
import {prefersReducedMotion} from '../motion/presets';

/** State-driven transport glyph. Keeps one SVG mounted when playback changes. */
export function MotionPlayIcon({playing,size=24}:{playing:boolean;size?:number}){
 return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className="rtv-motion-play-icon" data-playing={playing?'true':'false'}>
  <path className="rtv-motion-play-triangle" d="M8 4.8a1 1 0 0 0-1.5.86v12.68a1 1 0 0 0 1.5.86l10.65-6.34a1 1 0 0 0 0-1.72Z"/>
  <g className="rtv-motion-pause-bars"><rect x="6" y="5" width="4.5" height="14" rx="1.25"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.25"/></g>
 </svg>;
}

export interface MotionProgressRingProps {
 value:number;
 max?:number;
 size?:number;
 label:string;
 className?:string;
}
export function MotionProgressRing({value,max=100,size=48,label,className=''}:MotionProgressRingProps){
 const ratio=Number.isFinite(value)&&Number.isFinite(max)&&max>0?Math.max(0,Math.min(1,value/max)):0;
 const pct=Math.round(ratio*100);
 return <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className={'relative inline-grid shrink-0 place-items-center tabular-nums '+className} style={{width:size,height:size}}>
  <svg aria-hidden="true" viewBox="0 0 48 48" className="absolute inset-0 w-full h-full -rotate-90">
   <circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" strokeOpacity=".13" strokeWidth="3.5"/>
   <circle cx="24" cy="24" r="20" pathLength="100" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeDasharray="100" strokeDashoffset={100-pct} className="rtv-motion-ring" opacity={pct===0?0:1}/>
  </svg>
  <span aria-hidden="true" className="relative font-mono font-bold text-[11px] leading-none">{pct}%</span>
 </span>;
}

/** Animate only a changed, already visible score. Never interpolate fabricated scores. */
export function MotionScore({value,className=''}:{value:string|number;className?:string}){
 const ref=useRef<HTMLSpanElement>(null);
 const previous=useRef(String(value));
 useEffect(()=>{
  const next=String(value),changed=previous.current!==next;
  previous.current=next;
  const node=ref.current;
  if(!changed||!node||prefersReducedMotion()||document.documentElement.dataset.lite==='true'||typeof node.animate!=='function')return;
  const animation=node.animate([{opacity:.55,transform:'translateY(4px) scale(.93)'},{opacity:1,transform:'translateY(0) scale(1.05)',offset:.7},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:280,easing:'ease-out'});
  return ()=>animation.cancel();
 },[value]);
 return <span ref={ref} className={'rtv-motion-score '+className}>{value}</span>;
}
