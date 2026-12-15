import React, { useEffect, useMemo, useRef, useState } from 'react';
import './trailerFeed.css';
import { ChevronDown, ChevronUp, Heart, ThumbsDown, Plus, Check, Play, Info, Film, Volume2, VolumeX, RefreshCw } from 'lucide-react';
import type { AppLanguage, CatalogMovie } from '../../types';
import { pickLang } from '../../utils/i18n';
import { getTheatricalReleaseState } from '../../utils/theatricalRelease';
import { safeFetchJson } from '../../utils/safeFetchJson';
import { normalizeAndValidateVideoSource } from '../../utils/videoPlaybackStateMachine';
import { TrailerVideo, type TrailerVideoHandle } from './TrailerVideo';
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
  const [muted,setMuted] = useState(false);
  const [notice,setNotice] = useState('');
  const [expandedId,setExpandedId] = useState<string|null>(null);
  const [visible,setVisible] = useState(() => typeof document === 'undefined' || !document.hidden);
  const video = useRef<TrailerVideoHandle>(null);
  const attempted = useRef(new Set<string>());
  const request = useRef<AbortController|null>(null);
  const catalogRequest = useRef<AbortController|null>(null);
  const scrollport = useRef<HTMLDivElement>(null);
  const settleTimer = useRef<number|undefined>(undefined);
  const selectedIndex = useRef(0);
  const scrolling = useRef(false);
  const [isScrolling,setIsScrolling] = useState(false);
  const feedLength=useRef(feed.length);
  feedLength.current=feed.length;
  const tasteRef = useRef(taste);
  const candidates = useMemo(() => {
    const seen = new Set<string>();
    return [...movies,...extraMovies].filter(m => {
      const id = idOf(m);
      if (!Number(m.tmdbId) || m.mediaType === 'tv' || seen.has(id)) return false;
      seen.add(id); return true;
    });
  },[movies,extraMovies]);
  const current = feed[index];
  const currentLiked = !!current && taste.likedIds.includes(idOf(current.movie));
  const currentDisliked = !!current && taste.dislikedIds.includes(idOf(current.movie));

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
  const settleScroll=()=>{
    const el=scrollport.current;
    if(!el||!el.clientHeight||!feedLength.current)return;
    const target=Math.max(0,Math.min(feedLength.current-1,Math.round(el.scrollTop/el.clientHeight)));
    if(target!==selectedIndex.current&&el.contains(document.activeElement)&&document.activeElement!==el)el.focus({preventScroll:true});
    selectedIndex.current=target;
    scrolling.current=false;
    setIndex(target);
    setExpandedId(null);
    setIsScrolling(false);
  };
  const handleScroll=()=>{
    if(!scrolling.current){scrolling.current=true;setIsScrolling(true);}
    window.clearTimeout(settleTimer.current);
    settleTimer.current=window.setTimeout(settleScroll,160);
  };
  const next=(delta:number)=>{
    const el=scrollport.current;
    const base=el&&el.clientHeight?Math.round(el.scrollTop/el.clientHeight):selectedIndex.current;
    const target=Math.max(0,Math.min(feed.length-1,base+delta));
    if(target===base)return;
    if(!el||!el.clientHeight){selectedIndex.current=target;setIndex(target);return;}
    const reduce=typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(typeof el.scrollTo==='function')el.scrollTo({top:target*el.clientHeight,behavior:reduce?'auto':'smooth'});
    else el.scrollTop=target*el.clientHeight;
  };
  useEffect(()=>{
    const el=scrollport.current;
    if(!el)return;
    let previous=el.clientHeight;
    const resize=()=>{
      if(el.clientHeight===previous)return;
      previous=el.clientHeight;
      el.scrollTop=selectedIndex.current*previous;
    };
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;
    observer?.observe(el);
    window.addEventListener('resize',resize);
    return ()=>{observer?.disconnect();window.removeEventListener('resize',resize);window.clearTimeout(settleTimer.current);};
  },[Boolean(current)]);
  const reset=()=>{window.clearTimeout(settleTimer.current);selectedIndex.current=0;scrolling.current=false;setIsScrolling(false);if(scrollport.current)scrollport.current.scrollTop=0;request.current?.abort();catalogRequest.current?.abort();attempted.current.clear();setFeed([]);setExtraMovies([]);setIndex(0);setCatalogPage(1);setCatalogEnded(false);setCatalogLoading(false);setLoading(false);setError(false);setDone(false);setRefresh(r=>r+1);};
  const vote=(positive:boolean)=>{
    if(!current)return;
    const reel=asReel(current.movie);
    if(!positive&&currentDisliked){next(1);return;}
    const updated=positive?applyReelLike(tasteRef.current,reel,!currentLiked):applyReelDislike(tasteRef.current,reel);
    tasteRef.current=updated;setTaste(updated);
    setNotice(positive?(currentLiked?t('Me gusta retirado','M’agrada retirat','Like removed'):t('Me gusta guardado','M’agrada desat','Liked')):t('Verás menos de este estilo','Veuràs menys d’aquest estil','Less like this'));
    if(!positive)next(1);
  };
  const handoff=(action:(m:CatalogMovie)=>void)=>{if(!current)return;video.current?.stop();action(current.movie);};
  return <section className="rtv-trailer-feed rtv-reels-cinema" aria-label={t('Tráilers','Tràilers','Trailers')} onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){if((e.target as HTMLElement).tagName==='IFRAME')return;e.preventDefault();e.stopPropagation();next(e.key==='ArrowDown'?1:-1);}}}>
    <header className="rtv-trailer-heading"><h1>{t('Tráilers','Tràilers','Trailers')}</h1><span>{t('Para ti','Per a tu','For you')}</span></header>
    {!current?<div className="rtv-trailer-empty" role="status"><Film size={34}/><h2>{loading||catalogLoading||(!candidates.length&&!catalogEnded)?t('Buscando tráilers…','Cercant tràilers…','Finding trailers…'):t('No hay tráilers disponibles','No hi ha tràilers disponibles','No trailers available')}</h2><p>{error?t('No se pudo consultar el catálogo.','No s’ha pogut consultar el catàleg.','Could not load catalog.'):t('Descubre avances de películas del catálogo.','Descobreix tràilers del catàleg.','Discover trailers from the catalog.')}</p><button type="button" onClick={reset}><RefreshCw size={16}/> {t('Actualizar','Actualitzar','Refresh')}</button></div>:
    <div className="rtv-trailer-layout">
      <div className="rtv-trailer-scrollport" ref={scrollport} onScroll={handleScroll} tabIndex={0} aria-label={t('Desliza verticalmente para cambiar de tráiler','Llisca verticalment per canviar de tràiler','Scroll vertically to change trailer')} data-scrolling={isScrolling}>
        {feed.map((entry,position)=>{
          const active=position===index;
          const liked=taste.likedIds.includes(idOf(entry.movie));
          const disliked=taste.dislikedIds.includes(idOf(entry.movie));
          const saved=watchlist.some(m=>idOf(m)===idOf(entry.movie)&&m.mediaType!=='tv');
          if(Math.abs(position-index)>3)return <article key={idOf(entry.movie)} className="rtv-trailer-stage rtv-trailer-placeholder" aria-hidden="true" inert/>;
          return (
      <article className="rtv-trailer-stage" key={idOf(entry.movie)} aria-label={entry.movie.title} aria-hidden={!active} inert={!active}>
        {(entry.movie.backdrop||entry.movie.poster)&&<img className="rtv-trailer-art" src={entry.movie.backdrop||entry.movie.poster} alt="" />}
        <div className="rtv-trailer-shade"/>
        <div className="rtv-trailer-counter" aria-label={t('Tráiler','Tràiler','Trailer')+' '+(position+1)}>{String(position+1).padStart(2,'0')} <span>/ {String(feed.length).padStart(2,'0')}</span></div>
        <div className="rtv-reels-media">
        {active?<TrailerVideo key={idOf(entry.movie)+':'+entry.key} ref={video} videoId={entry.key} title={entry.movie.title} lang={lang}
          poster={entry.movie.backdrop||entry.movie.poster} active={!suspended&&visible&&!isScrolling}
          muted={muted} onMuteChange={setMuted} onEnded={()=>{if(!scrolling.current&&tasteRef.current.autoAdvance)next(1);}}/>
          :<div className="rtv-trailer-video rtv-trailer-preview" aria-hidden="true">{(entry.movie.backdrop||entry.movie.poster)&&<img loading="lazy" src={entry.movie.backdrop||entry.movie.poster} alt=""/>}<Play size={28}/></div>}
        </div>
        <div className="rtv-reels-bottom">
        <div className="rtv-trailer-copy"><p className="rtv-trailer-kicker">{t('Tráiler oficial','Tràiler oficial','Official trailer')}</p><h2>{entry.movie.title}</h2><p className="rtv-trailer-meta">{[entry.movie.rating?'★ '+entry.movie.rating:null,entry.movie.year,...(entry.movie.genres||[]).slice(0,2)].filter(Boolean).join(' · ')}</p><p className={"rtv-trailer-synopsis"+(expandedId===idOf(entry.movie)?" is-expanded":"")}>{entry.movie.overview}</p>{entry.movie.overview&&entry.movie.overview.length>95&&<button type="button" className="rtv-reels-more" aria-expanded={expandedId===idOf(entry.movie)} onClick={()=>setExpandedId(v=>v===idOf(entry.movie)?null:idOf(entry.movie))}>{expandedId===idOf(entry.movie)?t('Ver menos','Veure menys','Less'):t('Más información','Més informació','More information')}</button>}
          <div className="rtv-trailer-cta"><button type="button" onClick={()=>handoff(getTheatricalReleaseState(entry.movie,lang)?.isTheatricalOnly?onDetails:onPlay)}><Play size={19} fill="currentColor"/>{getTheatricalReleaseState(entry.movie,lang)?.isTheatricalOnly?t('Ver ficha','Veure fitxa','View details'):t('Ver película','Veure pel·lícula','Watch movie')}</button><button type="button" onClick={()=>handoff(onDetails)} aria-label={t('Detalles','Detalls','Details')}><Info size={20}/></button></div>
        </div>
        <div className="rtv-trailer-actions">
          <button type="button" data-riffi-stealable="true" aria-pressed={liked} onClick={()=>vote(true)}><Heart size={25} fill={liked?'currentColor':'none'}/><span>{t('Me gusta','M’agrada','Like')}</span></button>
          <button type="button" data-riffi-stealable="true" aria-pressed={disliked} onClick={()=>vote(false)}><ThumbsDown size={23}/><span>{t('No me gusta','No m’agrada','Dislike')}</span></button>
          <button type="button" data-riffi-stealable="true" aria-pressed={saved} onClick={()=>onSave(entry.movie)}>{saved?<Check size={25}/>:<Plus size={25}/>}<span>{t('Mi lista','La meva llista','My list')}</span></button>
          <button type="button" onClick={()=>video.current?.toggleMute()} disabled={suspended||!visible} aria-label={muted?t('Activar sonido','Activar so','Unmute'):t('Silenciar','Silenciar','Mute')}>{muted?<VolumeX size={23}/>:<Volume2 size={23}/>}</button>
        </div>
                </div>
        {active&&notice&&<div className="rtv-trailer-toast" role="status">{notice}</div>}
        {active&&position===0&&feed.length>1&&<span className="rtv-reels-swipe" aria-hidden="true"><ChevronUp size={16}/></span>}
      </article>
          );
        })}
      </div>
      <nav className="rtv-trailer-nav" aria-label={t('Cambiar tráiler','Canviar tràiler','Change trailer')}><button type="button" disabled={index===0} onClick={()=>next(-1)} aria-label={t('Anterior','Anterior','Previous')}><ChevronUp/></button><button type="button" disabled={index>=feed.length-1} onClick={()=>next(1)} aria-label={t('Siguiente','Següent','Next')}><ChevronDown/></button>{index>=feed.length-1&&(error||(done&&catalogEnded))&&<button type="button" onClick={reset} aria-label={t('Actualizar','Actualitzar','Refresh')}><RefreshCw/></button>}</nav>
    </div>}
  </section>;
}
