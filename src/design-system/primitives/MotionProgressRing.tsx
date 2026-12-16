import React from 'react';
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
