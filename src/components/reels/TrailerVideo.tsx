import React, { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';
import { Loader2, Play, RefreshCw, ExternalLink } from 'lucide-react';
import type { AppLanguage } from '../../types';
import type { YouTubePlayerInstance } from '../player/playerTypes';
import { pickLang } from '../../utils/i18n';
import { acquireSingleHardwareDecoder, getActiveHardwareDecoderSlot } from '../../utils/videoPlaybackStateMachine';

export type TrailerVideoHandle = { stop: () => void; toggleMute: () => void };
type Props = { videoId:string; title:string; lang:AppLanguage; active:boolean; poster?:string; muted?:boolean; onEnded:()=>void; onMuteChange:(muted:boolean)=>void };
type Phase = 'loading'|'ready'|'playing'|'paused'|'error'|'blocked'|'idle';

// YouTube manages its own DOM subtree. React never writes src=about:blank on
// a newly mounted iframe while disposing of the previous trailer.
export const TrailerVideo = forwardRef<TrailerVideoHandle, Props>(function TrailerVideo({videoId,title,lang,active,poster,muted=false,onEnded,onMuteChange},ref) {
  const host=useRef<HTMLDivElement>(null);
  const player=useRef<YouTubePlayerInstance|null>(null);
  const dispose=useRef<()=>void>(()=>{});
  const desiredMuted=useRef(muted);
  desiredMuted.current=muted;
  const applyAudio=(p:YouTubePlayerInstance,value:boolean)=>{
    if(value)p.mute?.();else {p.unMute?.();p.setVolume?.(100);}
  };
  const callbacks=useRef({onEnded,onMuteChange});
  callbacks.current={onEnded,onMuteChange};
  const [phase,setPhase]=useState<Phase>('idle');
  const [retry,setRetry]=useState(0);
  const manualTimer=useRef<number|undefined>(undefined);
  const uid=useId().replace(/[^a-zA-Z0-9_-]/g,'');
  const t=(es:string,ca:string,en:string)=>pickLang(lang,{es,ca,en});
  useImperativeHandle(ref,()=>({
    stop:()=>{dispose.current();setPhase('idle');},
    toggleMute:()=>{
      const p=player.current;
      const next=!desiredMuted.current;
      desiredMuted.current=next;
      callbacks.current.onMuteChange(next);
      try{if(p)applyAudio(p,next);}catch{}
    }
  }),[]);
  useEffect(()=>{
    const node=host.current;
    if(!node||!active){setPhase('idle');return;}
    if(getActiveHardwareDecoderSlot()){setPhase('blocked');return;}
    let cancelled=false;
    let poll:number|undefined;
    let timeout:number|undefined;
    let autoplayTimer:number|undefined;
    let reachedVideo=false;
    let instance:YouTubePlayerInstance|null=null;
    const clearTimers=()=>{
      if(poll!==undefined)window.clearInterval(poll);
      if(timeout!==undefined)window.clearTimeout(timeout);
      if(autoplayTimer!==undefined)window.clearTimeout(autoplayTimer);
    };
    const cleanup=()=>{
      cancelled=true;clearTimers();
      if(manualTimer.current!==undefined)window.clearTimeout(manualTimer.current);
      try{instance?.destroy?.();}catch{}
      if(player.current===instance)player.current=null;
      while(node.firstChild)node.removeChild(node.firstChild);
    };
    const release=acquireSingleHardwareDecoder('riffan-trailer-feed',cleanup);
    dispose.current=release;
    const fail=()=>{
      if(cancelled)return;
      release();setPhase('error');
    };
    setPhase('loading');
    timeout=window.setTimeout(fail,15000);
    const mount=()=>{
      if(cancelled||!window.YT?.Player||instance)return;
      if(poll!==undefined)window.clearInterval(poll);
      const child=document.createElement('div');
      child.id='riffan-trailer-'+uid;
      while(node.firstChild)node.removeChild(node.firstChild);
      node.appendChild(child);
      try{
        instance=new window.YT.Player(child.id,{
          videoId,
          playerVars:{autoplay:1,mute:desiredMuted.current?1:0,controls:1,rel:0,playsinline:1,origin:window.location.origin},
          events:{
            onReady:({target})=>{
              if(cancelled)return;
              if(timeout!==undefined)window.clearTimeout(timeout);
              player.current=target;
              try{applyAudio(target,desiredMuted.current);target.playVideo();}catch{}
              autoplayTimer=window.setTimeout(()=>{
                if(!cancelled&&!reachedVideo)setPhase('ready');
              },4500);
            },
            onStateChange:({data,target})=>{
              if(cancelled)return;
              if(data===1){reachedVideo=true;if(manualTimer.current!==undefined)window.clearTimeout(manualTimer.current);setPhase('playing');if(typeof target.isMuted==='function')callbacks.current.onMuteChange(target.isMuted());}
              else if(data===2){if(reachedVideo)setPhase('paused');}
              else if(data===0&&reachedVideo){setPhase('paused');callbacks.current.onEnded();}
            },
            onError:fail
          }
        });
        player.current=instance;
      }catch{fail();}
    };
    if(window.YT?.Player)mount();
    else{
      if(!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')){
        const script=document.createElement('script');
        script.src='https://www.youtube.com/iframe_api';script.async=true;document.head.appendChild(script);
      }
      // Do not overwrite another player's global ready callback.
      poll=window.setInterval(mount,100);
    }
    return ()=>{release();if(dispose.current===release)dispose.current=()=>{};};
  },[videoId,active,retry,uid]);
  const playManually=()=>{
    const p=player.current;if(!p)return;
    if(manualTimer.current!==undefined)window.clearTimeout(manualTimer.current);
    setPhase('loading');
    manualTimer.current=window.setTimeout(()=>{dispose.current();setPhase('error');},10000);
    try{applyAudio(p,desiredMuted.current);p.playVideo();}catch{dispose.current();setPhase('error');}
  };
  const showVideo=phase==='playing'||phase==='paused';
  return <div className="rtv-trailer-video">
    <div ref={host} className={'rtv-trailer-yt-host '+(showVideo?'is-ready':'')} aria-hidden={!showVideo} aria-label={title} inert={!showVideo}/>
    {!showVideo&&<div className="rtv-trailer-video-cover">
      {poster&&<img src={poster} alt=""/>}
      <div className="rtv-trailer-recovery">
        {phase==='loading'?<><Loader2 className="animate-spin" size={26}/><span role="status">{t('Cargando tráiler…','Carregant tràiler…','Loading trailer…')}</span></>:
          phase==='ready'?<button type="button" onClick={playManually}><Play size={22}/>{t('Reproducir tráiler','Reproduir tràiler','Play trailer')}</button>:
          <><button type="button" disabled={!active} onClick={()=>setRetry(n=>n+1)}>{phase==='error'?<RefreshCw size={20}/>:<Play size={22}/>}
          {phase==='error'?t('Reintentar tráiler','Reintentar tràiler','Retry trailer'):phase==='blocked'?t('Otro vídeo está activo','Un altre vídeo està actiu','Another video is active'):t('Ver tráiler','Veure tràiler','Watch trailer')}</button>
          {phase==='error'&&<a href={'https://www.youtube.com/watch?v='+encodeURIComponent(videoId)} target="_blank" rel="noopener noreferrer"><ExternalLink size={14}/>{t('Ver avance en YouTube','Veure tràiler a YouTube','Watch on YouTube')}</a>}</>}
      </div>
    </div>}
  </div>;
});
