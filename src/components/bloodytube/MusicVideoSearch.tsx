import React, { useEffect, useState } from 'react';
import { EllipsisVertical, ListPlus } from 'lucide-react';
import type { YouTubeSearchItem, AppLanguage, RoomQueueItem } from '../../types';

export type VideoActions = {
  onPlayVideo:(v:YouTubeSearchItem)=>void;
  onAddToQueue:(v:Omit<RoomQueueItem,'id'|'addedBy'>)=>void;
};
type Item = YouTubeSearchItem & {avatar?:string;published?:string};
type Props = VideoActions & {
  lang:AppLanguage;query:string;shorts?:boolean;library?:Item[];filterChannel?:string;
  channels?:string[];saved?:Item[];follow?:(c:string)=>void;save?:(v:Item)=>void;
};

export function MusicVideoSearch({query,lang,onPlayVideo,onAddToQueue,shorts,library,filterChannel,channels,saved,follow,save}:Props) {
  const [results,setResults]=useState<Item[]>([]);
  const [status,setStatus]=useState('loading');
  const [retry,setRetry]=useState(0);
  const [menu,setMenu]=useState('');
  const en=lang==='en';
  useEffect(()=>{
    if(library) return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try {
        const response=await fetch('/api/catalog/youtube?q='+encodeURIComponent(query)+(shorts?'&shorts=1':''),{signal:controller.signal});
        if(!response.ok) throw new Error();
        const data=await response.json();
        if(controller.signal.aborted) return;
        if(!Array.isArray(data.videos)) throw new Error();
        setResults(data.videos);
        setStatus(data.disabled?'disabled':'ready');
      } catch { if(!controller.signal.aborted) setStatus('error'); }
    },300);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[query,library,shorts,retry]);
  const videos=library || results.filter(v=>!filterChannel || v.channel===filterChannel);
  if(!library && status==='loading') return <div aria-busy="true" className="bt-skeleton"/>;
  if(!videos.length) return <div className="bt-empty" role="status">
    {status==='disabled' ? (en?'Paste a YouTube link':'Pega un enlace de YouTube') :
      status==='error' ? (en?'Connection failed':'Error de conexión') : (en?'No videos here yet':'No hay vídeos aquí todavía')}
    {!library && <button onClick={()=>{setStatus('loading');setRetry(x=>x+1);}}>{en?'Retry':'Reintentar'}</button>}
  </div>;
  return <div className={'bt-grid'+(shorts?' bt-shorts':'')}>{videos.map(v=>
    <article key={v.videoId}>
      <button className="bt-thumb" onClick={()=>onPlayVideo(v)}>
        <img loading="lazy" src={v.thumbnail} alt={v.title}/>
        {v.duration && <time>{v.duration}</time>}
      </button>
      <div className="bt-info">
        <span className="bt-avatar">{v.avatar?<img alt="" src={v.avatar}/>:v.channel.slice(0,1)}</span>
        <button className="bt-title" onClick={()=>onPlayVideo(v)}>
          <strong>{v.title}</strong><small>{[v.channel,v.views,v.published].filter(Boolean).join(' · ')}</small>
        </button>
        <button aria-label="Opciones" aria-expanded={menu===v.videoId} onClick={()=>setMenu(menu===v.videoId?'':v.videoId)}><EllipsisVertical size={19}/></button>
      </div>
      {menu===v.videoId && <div className="bt-actions">
        <button aria-label="Cola" onClick={()=>{onAddToQueue({kind:'youtube',title:v.title,subtitle:v.channel,poster:v.thumbnail,youtubeId:v.videoId});setMenu('');}}><ListPlus size={18}/>{en?'Queue':'A la cola'}</button>
        <button onClick={()=>follow?.(v.channel)}>{channels?.includes(v.channel)?(en?'Unfollow':'Dejar de seguir'):(en?'Follow':'Seguir')}</button>
        <button onClick={()=>save?.(v)}>{saved?.some(x=>x.videoId===v.videoId)?(en?'Remove':'Quitar'):(en?'Save':'Guardar')}</button>
        <a href={v.url} target="_blank" rel="noopener noreferrer">YouTube ↗</a>
      </div>}
    </article>)}</div>;
}
