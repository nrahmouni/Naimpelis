import React,{useEffect,useRef} from 'react';
import {prefersReducedMotion} from '../motion/presets';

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
