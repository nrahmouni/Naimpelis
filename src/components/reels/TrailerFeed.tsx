import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Heart, ThumbsDown, Plus, Check, Play, Info, Film, Volume2, VolumeX, RefreshCw } from 'lucide-react';
import type { AppLanguage, CatalogMovie } from '../../types';
import { pickLang } from '../../utils/i18n';
import { getTheatricalReleaseState } from '../../utils/theatricalRelease';
import { safeFetchJson } from '../../utils/safeFetchJson';
import { acquireSingleHardwareDecoder, getActiveHardwareDecoderSlot, normalizeAndValidateVideoSource, releaseIframeElement } from '../../utils/videoPlaybackStateMachine';
import { loadReelsTasteProfile, applyReelLike, applyReelDislike, markReelSeen } from './reelsTasteStore';
import type { MovieReelItem } from './reelsTypes';

type Entry = { movie: CatalogMovie; key: string };
type Props = { lang: AppLanguage; movies: CatalogMovie[]; watchlist: CatalogMovie[]; suspended: boolean; onPlay: (movie: CatalogMovie) => void; onDetails: (movie: CatalogMovie) => void; onSave: (movie: CatalogMovie) => void };
const idOf = (m: CatalogMovie) => String(m.tmdbId || m.id);
const asReel = (m: CatalogMovie): MovieReelItem => ({ id: idOf(m), title: m.title, genres: m.genres || [], mediaType: 'movie', clips: [], defaultClipIndex: 0, hostComment: {hook:'',whyForYou:''} });

export function TrailerFeed({lang,movies,watchlist,suspended,onPlay,onDetails,onSave}: Props) {
  const t = (es:string,ca:string,en:string) => pickLang(lang,{es,ca,en});
  const [taste,setTaste] = useState(() => loadReelsTasteProfile(watchlist));
  const [feed,setFeed] = useState<Entry[]>([]);
  const [extraMovies,setExtraMovies] = useState<CatalogMovie[]>([]);
  const [catalogPage,setCatalogPage] = useState(1);
  const [catalogEnded,setCatalogEnded] = useState(false);
  const [catalogLoading,setCatalogLoading] = useState(false);
  const [index,setIndex] = useState(0);
  const [loading,setLoading] = useState(false);
  const [done,setDone] = useState(false);
  const [error,setError] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const [muted,setMuted] = useState(true);
  const [notice,setNotice] = useState('');
  const [visible,setVisible] = useState(() => typeof document === 'undefined' || !document.hidden);
  const [playingId,setPlayingId] = useState<string|null>(null);
  const [embedFailed,setEmbedFailed] = useState(false);
  const [blocked,setBlocked] = useState(false);
  const [retry,setRetry] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const attempted = useRef(new Set<string>());
  const request = useRef<AbortController|null>(null);
  const catalogRequest = useRef<AbortController|null>(null);
  const releaseSlot = useRef<(()=>void)|null>(null);
  const touch = useRef<number|null>(null);
  const wheelAt = useRef(0);
  const tasteRef = useRef(taste);
  const slot = 'riffan-trailer-feed';
  const candidates = useMemo(() => {
    const seen = new Set<string>();
    return [...movies,...extraMovies].filter(m => {
      const id = idOf(m);
      if (!Number(m.tmdbId) || m.mediaType === 'tv' || seen.has(id)) return false;
      seen.add(id); return true;
    });
  },[movies,extraMovies]);
  const current = feed[index];
  const liked = !!current && taste.likedIds.includes(idOf(current.movie));
  const disliked = !!current && taste.dislikedIds.includes(idOf(current.movie));
  const saved = !!current && watchlist.some(m => idOf(m) === idOf(current.movie) && m.mediaType !== 'tv');

  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange',update);
    return () => document.removeEventListener('visibilitychange',update);
  },[]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''),1800);
    return () => window.clearTimeout(timer);
  },[notice]);
  useEffect(() => {
    if (!current) return;
    const started = Date.now();
    return () => { const p = markReelSeen(tasteRef.current,asReel(current.movie),Date.now()-started); tasteRef.current=p; };
  },[current]);
  useEffect(() => () => {request.current?.abort();catalogRequest.current?.abort();},[]);
  useEffect(() => {
    if (suspended || !visible || catalogEnded || catalogLoading || loading || (feed.length-index>3)) return;
    if (candidates.some(m=>!attempted.current.has(idOf(m))&&!tasteRef.current.dislikedIds.includes(idOf(m)))) return;
    const ctrl=new AbortController();catalogRequest.current=ctrl;setCatalogLoading(true);
    void (async()=>{
      try {
        const {ok,data}=await safeFetchJson<{movies?:CatalogMovie[];results?:CatalogMovie[]}>('/api/catalog/movies?category=trending&page='+catalogPage+'&lang='+encodeURIComponent(lang),{signal:ctrl.signal,retries:1,timeoutMs:10000});
        if(ctrl.signal.aborted)return;
        if(!ok||!data){setError(true);setCatalogEnded(true);return;}
        const list=[...(Array.isArray(data.movies)?data.movies:[]),...(Array.isArray(data.results)?data.results:[])];
        const known=new Set(candidates.map(idOf));
        const unseen=list.filter(m=>Number(m.tmdbId)&&!known.has(idOf(m)));
        if(unseen.length)setExtraMovies(old=>[...old,...unseen]);
        if(!list.length||catalogPage>=20||(!unseen.length&&catalogPage>1))setCatalogEnded(true);
        else setCatalogPage(p=>p+1);
        setDone(false);
      } catch {if(!ctrl.signal.aborted){setError(true);setCatalogEnded(true);}}
      finally {if(!ctrl.signal.aborted)setCatalogLoading(false);}
    })();
  },[candidates,catalogPage,catalogEnded,catalogLoading,loading,feed.length,index,lang,suspended,visible]);
  useEffect(() => {
    if (suspended || !visible || loading || done || feed.length-index>3 || !candidates.length) return;
    const profile=tasteRef.current;
    const score=(m:CatalogMovie)=>(m.genres||[]).reduce((n,g)=>n+(profile.likedGenres[g]||0)-(profile.dislikedGenres[g]||0),0)+(profile.likedIds.includes(idOf(m))?2:0)-(profile.seenIds.includes(idOf(m))?4:0)-(profile.dislikedIds.includes(idOf(m))?1000:0);
    const batch=candidates.filter(m=>!attempted.current.has(idOf(m))&&!profile.dislikedIds.includes(idOf(m))).sort((a,b)=>score(b)-score(a)).slice(0,6);
    if (!batch.length) {setDone(true);return;}
    const ctrl=new AbortController(); request.current=ctrl; setLoading(true);
    void (async()=>{
      let failures=0;
      // Bound the concurrency to two metadata requests; never preload a second video.
      for(let i=0;i<batch.length;i+=2){
        if(ctrl.signal.aborted) return;
        const results=await Promise.all(batch.slice(i,i+2).map(async movie=>{
          try {
            const {data}=await safeFetchJson<{success?:boolean;details?:{trailerKey?:string}}>('/api/catalog/details/movie/'+encodeURIComponent(String(movie.tmdbId))+'?lang='+encodeURIComponent(lang)+'&title='+encodeURIComponent(movie.title),{signal:ctrl.signal,retries:0,timeoutMs:6500});
            if(ctrl.signal.aborted)return null;
            if(!data?.success){failures++;return null;}
            attempted.current.add(idOf(movie));
            const v=normalizeAndValidateVideoSource(data.details?.trailerKey,'youtube');
            return v.valid?{movie,key:v.normalizedUrl}:null;
          } catch { failures++; return null; }
        }));
        const found=results.filter((entry):entry is Entry=>entry!==null);
        if(found.length&&!ctrl.signal.aborted)setFeed(old=>[...old,...found.filter(e=>!old.some(o=>idOf(o.movie)===idOf(e.movie)))]);
      }
      if(ctrl.signal.aborted)return;
      if(failures){setError(true);setDone(true);}
      setLoading(false);
    })();
  },[candidates,feed.length,index,loading,done,lang,refresh,suspended,visible]);
  useEffect(()=>{
    setPlayingId(null);setBlocked(false);setMuted(true);setEmbedFailed(false);
    if(!current || suspended || !visible)return;
    const active=getActiveHardwareDecoderSlot();
    if(active && active!==slot){setBlocked(true);return;}
    const release=acquireSingleHardwareDecoder(slot,()=>{releaseIframeElement(frame.current);setPlayingId(null);});
    releaseSlot.current=release;setPlayingId(idOf(current.movie));
    return () => {release();if(releaseSlot.current===release)releaseSlot.current=null;};
  },[current,suspended,visible,retry]);
  const next=(delta:number)=>setIndex(i=>Math.max(0,Math.min(feed.length-1,i+delta)));
  const reset=()=>{request.current?.abort();catalogRequest.current?.abort();attempted.current.clear();setFeed([]);setExtraMovies([]);setIndex(0);setCatalogPage(1);setCatalogEnded(false);setCatalogLoading(false);setLoading(false);setError(false);setDone(false);setRefresh(r=>r+1);};
  const vote=(positive:boolean)=>{
    if(!current)return;
    const reel=asReel(current.movie);
    if(!positive&&disliked){next(1);return;}
    const updated=positive?applyReelLike(tasteRef.current,reel,!liked):applyReelDislike(tasteRef.current,reel);
    tasteRef.current=updated;setTaste(updated);
    setNotice(positive?(liked?t('Me gusta retirado','M’agrada retirat','Like removed'):t('Me gusta guardado','M’agrada desat','Liked')):t('Verás menos de este estilo','Veuràs menys d’aquest estil','Less like this'));
    if(!positive)next(1);
  };
  const handoff=(action:(m:CatalogMovie)=>void)=>{if(!current)return;releaseSlot.current?.();releaseSlot.current=null;releaseIframeElement(frame.current);setPlayingId(null);action(current.movie);};
  useEffect(()=>{
    const receive=(event:MessageEvent)=>{
      if(event.origin!=='https://www.youtube-nocookie.com'||event.source!==frame.current?.contentWindow)return;
      try {
        const data=typeof event.data==='string'?JSON.parse(event.data):event.data;
        if(data?.event==='onError'){setEmbedFailed(true);releaseSlot.current?.();releaseSlot.current=null;}
        const state=data?.event==='onStateChange'?data.info:data?.info?.playerState;
        if(state===0&&tasteRef.current.autoAdvance)setIndex(i=>Math.min(feed.length-1,i+1));
        if(typeof data?.info?.muted==='boolean')setMuted(data.info.muted);
      } catch {}
    };
    window.addEventListener('message',receive);
    return ()=>window.removeEventListener('message',receive);
  },[feed.length]);
  const connectFrame=()=>{
    const target=frame.current?.contentWindow;
    if(!target)return;
    target.postMessage(JSON.stringify({event:'listening',id:slot}), 'https://www.youtube-nocookie.com');
    for(const name of ['onStateChange','onError'])target.postMessage(JSON.stringify({event:'command',func:'addEventListener',args:[name]}), 'https://www.youtube-nocookie.com');
  };
  const sendMute=()=>{const value=!muted;setMuted(value);frame.current?.contentWindow?.postMessage(JSON.stringify({event:'command',func:value?'mute':'unMute',args:[]}), 'https://www.youtube-nocookie.com');};
  const src=current?'https://www.youtube-nocookie.com/embed/'+encodeURIComponent(current.key)+'?autoplay=1&mute=1&playsinline=1&controls=1&rel=0&enablejsapi=1&origin='+encodeURIComponent(typeof window==='undefined'?'':window.location.origin):'';
  return <section className="rtv-trailer-feed" aria-label={t('Tráilers','Tràilers','Trailers')} onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){if((e.target as HTMLElement).tagName==='IFRAME')return;e.preventDefault();e.stopPropagation();next(e.key==='ArrowDown'?1:-1);}}}>
    <header className="rtv-trailer-heading"><div><p>RIFFAN / DISCOVER</p><h1>{t('Tráilers','Tràilers','Trailers')}</h1></div><span>{t('Para ti','Per a tu','For you')}</span></header>
    {!current?<div className="rtv-trailer-empty" role="status"><Film size={34}/><h2>{loading||catalogLoading||(!candidates.length&&!catalogEnded)?t('Buscando tráilers…','Cercant tràilers…','Finding trailers…'):t('No hay tráilers disponibles','No hi ha tràilers disponibles','No trailers available')}</h2><p>{error?t('No se pudo consultar el catálogo.','No s’ha pogut consultar el catàleg.','Could not load catalog.'):t('Descubre avances de películas del catálogo.','Descobreix tràilers del catàleg.','Discover trailers from the catalog.')}</p><button type="button" onClick={reset}><RefreshCw size={16}/> {t('Actualizar','Actualitzar','Refresh')}</button></div>:
    <div className="rtv-trailer-layout">
      <article className="rtv-trailer-stage" tabIndex={0} aria-label={current.movie.title} onTouchStart={e=>{touch.current=e.touches[0]?.clientY??null;}} onTouchEnd={e=>{const y=e.changedTouches[0]?.clientY;if(touch.current!==null&&y!==undefined&&Math.abs(y-touch.current)>55)next(y<touch.current?1:-1);touch.current=null;}} onWheel={e=>{if(Math.abs(e.deltaY)>20&&Date.now()-wheelAt.current>500){wheelAt.current=Date.now();next(e.deltaY>0?1:-1);}}}>
        {(current.movie.backdrop||current.movie.poster)&&<img className="rtv-trailer-art" src={current.movie.backdrop||current.movie.poster} alt="" />}
        <div className="rtv-trailer-shade"/>
        <div className="rtv-trailer-counter">{index+1} / {feed.length}{loading||catalogLoading?' +':''}</div>
        <div className="rtv-trailer-video">
          {playingId===idOf(current.movie)&&!suspended&&visible?<iframe key={current.key+':'+retry} ref={frame} onLoad={connectFrame} onError={()=>{setEmbedFailed(true);releaseSlot.current?.();releaseSlot.current=null;}} src={src} title={t('Tráiler de ','Tràiler de ','Trailer of ')+current.movie.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>:<div className="rtv-trailer-recovery"><button type="button" onClick={()=>setRetry(r=>r+1)}><Play size={24}/>{embedFailed?t('Reintentar tráiler','Reintentar tràiler','Retry trailer'):blocked?t('Otro vídeo está en reproducción','Un altre vídeo es reprodueix','Another video is playing'):t('Ver tráiler','Veure tràiler','Watch trailer')}</button>{embedFailed&&<a href={'https://www.youtube.com/watch?v='+encodeURIComponent(current.key)} target="_blank" rel="noopener noreferrer">{t('Abrir avance en YouTube','Obrir tràiler a YouTube','Open trailer on YouTube')}</a>}</div>}
        </div>
        <div className="rtv-trailer-copy"><p className="rtv-trailer-kicker">{t('TRÁILER OFICIAL','TRÀILER OFICIAL','OFFICIAL TRAILER')}</p><h2>{current.movie.title}</h2><p className="rtv-trailer-meta">{[current.movie.rating?'★ '+current.movie.rating:null,current.movie.year,...(current.movie.genres||[]).slice(0,2)].filter(Boolean).join(' · ')}</p><p className="rtv-trailer-synopsis">{current.movie.overview}</p>
          <div className="rtv-trailer-cta"><button type="button" onClick={()=>handoff(getTheatricalReleaseState(current.movie,lang)?.isTheatricalOnly?onDetails:onPlay)}><Play size={19} fill="currentColor"/>{getTheatricalReleaseState(current.movie,lang)?.isTheatricalOnly?t('Ver ficha','Veure fitxa','View details'):t('Ver película','Veure pel·lícula','Watch movie')}</button><button type="button" onClick={()=>handoff(onDetails)} aria-label={t('Detalles','Detalls','Details')}><Info size={20}/></button></div>
        </div>
        <div className="rtv-trailer-actions">
          <button type="button" aria-pressed={liked} onClick={()=>vote(true)}><Heart size={25} fill={liked?'currentColor':'none'}/><span>{t('Me gusta','M’agrada','Like')}</span></button>
          <button type="button" aria-pressed={disliked} onClick={()=>vote(false)}><ThumbsDown size={23}/><span>{t('No me gusta','No m’agrada','Dislike')}</span></button>
          <button type="button" aria-pressed={saved} onClick={()=>onSave(current.movie)}>{saved?<Check size={25}/>:<Plus size={25}/>}<span>{t('Mi lista','La meva llista','My list')}</span></button>
          <button type="button" onClick={sendMute} disabled={playingId!==idOf(current.movie)} aria-label={muted?t('Activar sonido','Activar so','Unmute'):t('Silenciar','Silenciar','Mute')}>{muted?<VolumeX size={23}/>:<Volume2 size={23}/>}</button>
        </div>
        {notice&&<div className="rtv-trailer-toast" role="status">{notice}</div>}
      </article>
      <nav className="rtv-trailer-nav" aria-label={t('Cambiar tráiler','Canviar tràiler','Change trailer')}><button type="button" disabled={index===0} onClick={()=>next(-1)} aria-label={t('Anterior','Anterior','Previous')}><ChevronUp/></button><button type="button" disabled={index>=feed.length-1} onClick={()=>next(1)} aria-label={t('Siguiente','Següent','Next')}><ChevronDown/></button>{index>=feed.length-1&&done&&<button type="button" onClick={reset} aria-label={t('Actualizar','Actualitzar','Refresh')}><RefreshCw/></button>}</nav>
    </div>}
  </section>;
}
