import {useCallback,useEffect,useState} from 'react';
/** Only animate a visible showcase. No per-frame React state or GPU context. */
export function useCinematicVisibility<T extends HTMLElement>(){
 const [element,setElement]=useState<T|null>(null);
 const ref=useCallback((node:T|null)=>setElement(node),[]);
 const [visible,setVisible]=useState(false);
 useEffect(()=>{
  if(!element){setVisible(false);return;}
  let inView=false;
  const sync=()=>setVisible(inView&&!document.hidden);
  const observer=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{inView=entries[0]?.isIntersecting===true&&entries[0].intersectionRatio>=.2;sync();},{threshold:.2}):null;
  if(observer)observer.observe(element);else{inView=true;sync();}
  document.addEventListener('visibilitychange',sync);
  return()=>{observer?.disconnect();document.removeEventListener('visibilitychange',sync);};
 },[element]);
 return {ref,visible};
}
