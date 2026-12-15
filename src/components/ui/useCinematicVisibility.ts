import {useEffect,useRef,useState} from 'react';
/** Only animate a visible showcase. No per-frame React state or GPU context. */
export function useCinematicVisibility<T extends HTMLElement>(){
 const ref=useRef<T>(null);
 const [visible,setVisible]=useState(false);
 useEffect(()=>{
  let inView=false;
  const sync=()=>setVisible(inView&&!document.hidden);
  const el=ref.current;
  const observer=typeof IntersectionObserver!=='undefined'&&el?new IntersectionObserver(entries=>{inView=entries[0]?.isIntersecting===true;sync();},{threshold:.2}):null;
  if(observer&&el)observer.observe(el);else{inView=true;sync();}
  document.addEventListener('visibilitychange',sync);
  return()=>{observer?.disconnect();document.removeEventListener('visibilitychange',sync);};
 },[]);
 return {ref,visible};
}
