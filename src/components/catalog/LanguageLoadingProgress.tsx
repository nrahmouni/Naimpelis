import React from 'react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import '../player/channelConnectionProgress.css';

export function estimateLanguageProgress(elapsedMs: number): number {
  return Math.min(94,Math.round(8+87*(1-Math.exp(-Math.max(0,elapsedMs)/3500))));
}
export function LanguageLoadingProgress({lang,active,confirmed,compact=false}:{lang:AppLanguage;active:boolean;confirmed:boolean;compact?:boolean}) {
  const [progress,setProgress]=React.useState(8);
  const [complete,setComplete]=React.useState(false);
  const wasActive=React.useRef(false);
  const confirmedRef=React.useRef(confirmed);
  confirmedRef.current=confirmed;
  React.useEffect(()=>{
    if(active){
      wasActive.current=true;
      setComplete(false);
      setProgress(8);
      const start=Date.now();
      const timer=window.setInterval(()=>setProgress(estimateLanguageProgress(Date.now()-start)),100);
      return ()=>window.clearInterval(timer);
    }
    const show=wasActive.current && confirmedRef.current;
    wasActive.current=false;
    setComplete(show);
    if(show){const timer=window.setTimeout(()=>setComplete(false),300);return ()=>window.clearTimeout(timer);}
  },[active]);
  if(!active&&!complete)return null;
  const value=active?progress:100;
  const label=active?pickLang(lang,{es:'Cargando idiomas',ca:'Carregant idiomes',en:'Loading languages'}):pickLang(lang,{es:'Idiomas encontrados',ca:'Idiomes trobats',en:'Languages found'});
  return <div className={'rtv-language-progress'+(compact?' is-compact':'')}>
    <div className="rtv-connection-meta"><span className="rtv-connection-label" role="status">{label}</span><span className="rtv-connection-percent" aria-hidden="true">{value}%</span></div>
    <div className="rtv-connection-track" role="progressbar" aria-label={label} aria-valuetext={active?pickLang(lang,{es:'Progreso estimado: '+value+'%',ca:'Progrés estimat: '+value+'%',en:'Estimated progress: '+value+'%'}):label}>
      <div className="rtv-connection-beam" style={{width:value+'%'}}/>
    </div>
  </div>;
}
