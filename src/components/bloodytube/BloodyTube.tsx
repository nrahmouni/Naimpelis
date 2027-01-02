import React, { useEffect, useState } from 'react';
import { ArrowLeft, CircleArrowDown, CirclePlay, CircleUserRound, House, ListVideo, Search, X, Zap } from 'lucide-react';
import type { AppLanguage, YouTubeSearchItem } from '../../types';
import { MusicVideoSearch, type VideoActions } from './MusicVideoSearch';
import './bloody.css';

const categories = ['All','Music','Gaming','News','Sports','Technology','Films'];
const terms = ['tendencias España','música éxitos','gaming en español','noticias hoy España','deportes resumen','tecnología','tráilers cine'];
const tabs = [House,Zap,ListVideo,CircleArrowDown,CircleUserRound];
function useLibrary<T>(key:string) {
  const [values,set] = useState<T[]>(()=>{
    try {
      const parsed = JSON.parse(localStorage.getItem('bt:'+key) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  });
  useEffect(()=>{try {localStorage.setItem('bt:'+key,JSON.stringify(values));} catch { /* private browsing */ }},[key,values]);
  return [values,set] as const;
}

export function BloodyTube({lang, externalSearchQuery, onExit, onPlayVideo, onAddToQueue}: VideoActions & {
  lang: AppLanguage; externalSearchQuery?: string; onExit:()=>void;
}) {
  const en = lang === 'en';
  const [query,setQuery] = useState(()=>externalSearchQuery || new URLSearchParams(location.search).get('musicq') || '');
  const [searching,setSearching] = useState(Boolean(query));
  const [tab,setTab] = useState(0);
  const [category,setCategory] = useState(1);
  const [music,setMusic] = useState(false);
  const [channels,setChannels] = useLibrary<string>('channels');
  const [history,setHistory] = useLibrary<YouTubeSearchItem>('history');
  const [channel,setChannel] = useState('');
  const [saved,setSaved] = useLibrary<YouTubeSearchItem>('saved');
  const [showSaved,setShowSaved] = useState(false);
  useEffect(()=>{if(externalSearchQuery){setQuery(externalSearchQuery);setSearching(true);setTab(0);}},[externalSearchQuery]);
  const labels = en ? ['Home','Shorts','Subscriptions','Downloads','You'] : ['Inicio','Shorts','Suscripciones','Archivos','Tú'];
  const names = en ? categories : ['Todo','Música','Gaming','Noticias','Deportes','Tecnología','Cine'];
  const selected = channels.includes(channel) ? channel : channels[0];
  const text = query.trim();
  const term = tab===2 ? selected : tab===1 ? '#shorts España' :
    text ? (music && !/^https?:/i.test(text) ? text+' música' : text) : terms[category];
  function navigate(i:number) {setTab(i);setSearching(false);setQuery('');}
  function play(v:YouTubeSearchItem) {
    setHistory(prev=>[v,...prev.filter(t=>t.videoId!==v.videoId)].slice(0,80));
    onPlayVideo(v);
  }
  return <section className="bt">
    <header>
      {searching ? <>
        <button aria-label="Volver" onClick={()=>navigate(0)}><ArrowLeft/></button>
        <input autoFocus type="search" value={query} onChange={e=>setQuery(e.target.value)}
          placeholder={en?'Search or paste a link':'Buscar o pegar enlace'} aria-label="Buscar"/>
      </> : <>
        <button className="bt-brand" onClick={onExit} aria-label="Volver a RiffanTV"><img alt="" src="/bloodytube/logo.png"/>BloodyTube</button>
        <button aria-label="Buscar" onClick={()=>{setTab(0);setSearching(true);}}><Search/></button>
        <div className="bt-switch">
          <button aria-label="YouTube" aria-pressed={!music} onClick={()=>{navigate(0);setMusic(false);setCategory(0);}}><img src="/bloodytube/logo.png" alt=""/></button>
          <button aria-label="Music" aria-pressed={music} onClick={()=>{navigate(0);setMusic(true);setCategory(1);}}><CirclePlay/></button>
        </div>
      </>}
    </header>
    {tab===0 && !searching && <div className="bt-chips">{names.map((name,i)=>
      <button key={name} aria-pressed={category===i} onClick={()=>{setCategory(i);if(i!==1)setMusic(false);}}>{name}</button>)}</div>}
    {tab===2 && <div className="bt-chips">{channels.map(c=><button key={c} aria-pressed={selected===c} onClick={()=>setChannel(c)}>{c}</button>)}</div>}
    {tab===4 && <div className="bt-chips">
      <button aria-pressed={!showSaved} onClick={()=>setShowSaved(false)}>{en?'History':'Historial'}</button>
      <button aria-pressed={showSaved} onClick={()=>setShowSaved(true)}>{en?'Saved':'Guardados'}</button>
      {!showSaved && history.length>0 && <button aria-label="Borrar historial" onClick={()=>setHistory([])}><X/></button>}
    </div>}
    {tab===3 ? <div className="bt-empty">
      <label><CircleArrowDown size={36}/>{en?'Open a downloaded file':'Abrir un archivo descargado'}
        <input type="file" accept="audio/*,video/*" onChange={e=>{
          const file=e.target.files?.[0];
          if(file) window.dispatchEvent(new CustomEvent('bloodytube:file',{detail:file}));
          e.target.value='';
        }}/>
      </label>
    </div> : tab===2 && !selected ? <p className="bt-empty">{en?'Follow a channel using ⋮ on a video.':'Usa ⋮ en un vídeo para seguir un canal.'}</p> :
    <MusicVideoSearch key={tab+':'+term} query={term||''} lang={lang} shorts={tab===1}
      library={tab===4 ? (showSaved?saved:history) : undefined}
      channels={channels} saved={saved} filterChannel={tab===2?selected:undefined}
      follow={c=>setChannels(prev=>prev.includes(c)?prev.filter(x=>x!==c):[c,...prev])}
      save={v=>setSaved(prev=>prev.some(x=>x.videoId===v.videoId)?prev.filter(x=>x.videoId!==v.videoId):[v,...prev])}
      onPlayVideo={play} onAddToQueue={onAddToQueue}/>}
    <nav aria-label="BloodyTube">{tabs.map((Icon,i)=><button key={i} aria-current={tab===i?'page':undefined} onClick={()=>navigate(i)}>
      <Icon size={20} fill={tab===i && i===0?'currentColor':'none'}/>{labels[i]}</button>)}</nav>
  </section>;
}
