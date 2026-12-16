import React, { useEffect, useState } from 'react';
import { Activity, ChevronDown } from 'lucide-react';
import type { AppLanguage, StreamTrack } from '../../types';
import { pickLang } from '../../utils/i18n';
import { SourceHealthLabel } from './SourceHealthLabel';
import { extractTechnicalSourceInfo } from './trackLabelUtils';
import { getUxQualitySummary } from '../../utils/uxQualityMetrics';

interface Snapshot {
  online: boolean;
  resolution: string | null;
  bufferedSeconds: number | null;
  errorCode: number | null;
}

function readSnapshot(video: HTMLVideoElement | null): Snapshot {
  let bufferedSeconds: number | null = null;
  if (video) {
    bufferedSeconds = 0;
    for (let i=0;i<video.buffered.length;i++) {
      if (video.buffered.start(i)<=video.currentTime&&video.buffered.end(i)>=video.currentTime) {
        bufferedSeconds=Math.max(0,video.buffered.end(i)-video.currentTime);
        break;
      }
    }
  }
  return {
    online: typeof navigator === 'undefined' || navigator.onLine !== false,
    resolution: video?.videoWidth && video.videoHeight ? video.videoWidth+' × '+video.videoHeight : null,
    bufferedSeconds,
    errorCode: video?.error?.code ?? null
  };
}
interface Props {
  lang: AppLanguage;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  track?: StreamTrack;
  className?: string;
}
export function PlaybackDiagnostics({lang,videoRef,track,className}:Props) {
  const [open,setOpen]=useState(false);
  const [snapshot,setSnapshot]=useState<Snapshot>(()=>readSnapshot(videoRef.current));
  useEffect(()=>{
    if(!open)return;
    const update=()=>setSnapshot(readSnapshot(videoRef.current));
    update();
    const timer=window.setInterval(update,2000);
    window.addEventListener('online',update);
    window.addEventListener('offline',update);
    return()=>{window.clearInterval(timer);window.removeEventListener('online',update);window.removeEventListener('offline',update);};
  },[open,videoRef]);
  const unknown=pickLang(lang,{es:'No disponible',ca:'No disponible',en:'Not available'});
  const techInfo = extractTechnicalSourceInfo(track);
  const metrics = open ? getUxQualitySummary() : null;
  return <div className={`w-full rounded-xl border border-white/15 bg-white/5 text-left ${className ?? 'max-w-sm'}`}>
    <button type="button" className="w-full min-h-10 px-3 flex items-center justify-between gap-2 text-xs sm:text-sm text-zinc-200 cursor-pointer" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
      <Activity size={16} aria-hidden="true"/><span className="flex-1 text-left">{pickLang(lang,{es:'Diagnóstico técnico',ca:'Diagnòstic tècnic',en:'Technical diagnostics'})}</span><ChevronDown size={17} aria-hidden="true" className={open?'rotate-180 transition-transform':'transition-transform'}/>
    </button>
    {open&&<dl className="grid grid-cols-2 gap-x-2 gap-y-1.5 px-3 pb-3 text-xs sm:text-[13px] max-h-[140px] sm:max-h-none overflow-y-auto">
      <dt className="text-[#A1A6B8]">{pickLang(lang,{es:'Conexión',ca:'Connexió',en:'Connection'})}</dt><dd className={snapshot.online?'text-zinc-200':'text-amber-300'}>{snapshot.online?pickLang(lang,{es:'Red disponible',ca:'Xarxa disponible',en:'Network available'}):pickLang(lang,{es:'Sin conexión',ca:'Sense connexió',en:'Offline'})}</dd>
      <dt className="text-[#A1A6B8]">{pickLang(lang,{es:'Resolución real',ca:'Resolució real',en:'Actual resolution'})}</dt><dd>{snapshot.resolution||unknown}</dd>
      <dt className="text-[#A1A6B8]">{pickLang(lang,{es:'Búfer',ca:'Búfer',en:'Buffered'})}</dt><dd>{snapshot.bufferedSeconds===null?unknown:snapshot.bufferedSeconds.toFixed(1)+' s'}</dd>
      <dt className="text-[#A1A6B8]">{pickLang(lang,{es:'Código de error',ca:'Codi d’error',en:'Error code'})}</dt><dd>{snapshot.errorCode??'—'}</dd>
      {track&&<>
        <dt className="text-[#A1A6B8]">{pickLang(lang,{es:'Proveedor técnico',ca:'Proveïdor tècnic',en:'Provider'})}</dt><dd className="truncate font-mono text-zinc-200">{techInfo.provider}</dd>
        <dt className="text-[#A1A6B8]">{pickLang(lang,{es:'Host',ca:'Host',en:'Host'})}</dt><dd className="truncate font-mono text-zinc-300">{techInfo.host}</dd>
        <dt className="text-[#A1A6B8]">{pickLang(lang,{es:'Estado de la fuente',ca:'Estat de la font',en:'Source status'})}</dt><dd><SourceHealthLabel track={track} lang={lang}/></dd>
      </>}
      {metrics&&<>
        {metrics.lastTtffMs!==null&&<><dt className="text-[#A1A6B8]">{pickLang(lang,{es:'Último arranque',ca:'Últim arranc',en:'Last TTFF'})}</dt><dd className="tabular-nums text-zinc-200">{(metrics.lastTtffMs/1000).toFixed(2)} s</dd></>}
        {metrics.avgTtffMs!==null&&<><dt className="text-[#A1A6B8]">{pickLang(lang,{es:'Media arranque',ca:'Mitjana arranc',en:'Avg TTFF'})}</dt><dd className="tabular-nums text-zinc-300">{(metrics.avgTtffMs/1000).toFixed(2)} s</dd></>}
        {(['live','vod'] as const).map(kind=>{
          const frame=metrics.presentedFramePercentiles[kind];
          const startup=metrics.startupPercentiles[kind];
          const sample=frame.count?frame:startup;
          if(!sample.count)return null;
          return <React.Fragment key={kind}>
            <dt className="text-[#A1A6B8]">{kind==='live'?pickLang(lang,{es:'Directo',ca:'Directe',en:'Live'}):'VOD'} · {frame.count?pickLang(lang,{es:'Fotograma',ca:'Fotograma',en:'Frame'}):'Playing'} p50 / p95</dt>
            <dd className="tabular-nums text-zinc-200">{((sample.p50Ms??0)/1000).toFixed(2)} / {((sample.p95Ms??0)/1000).toFixed(2)} s <span className="text-zinc-400">({sample.count})</span></dd>
          </React.Fragment>;
        })}
        <dt className="text-[#A1A6B8]">{pickLang(lang,{es:'Errores sesión',ca:'Errors sessió',en:'Session errors'})}</dt><dd className="tabular-nums text-zinc-300">{metrics.playbackErrors}</dd>
        {metrics.avgSectionLoadMs!==null&&<><dt className="text-[#A1A6B8]">{pickLang(lang,{es:'Carga media',ca:'Càrrega mitjana',en:'Avg load'})}</dt><dd className="tabular-nums text-zinc-300">{metrics.avgSectionLoadMs} ms</dd></>}
      </>}
    </dl>}
  </div>;
}
