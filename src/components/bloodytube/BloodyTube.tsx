import React, { useEffect, useState } from 'react';
import { Disc3, Film, FolderOpen, Search } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { MusicVideoSearch, type VideoActions } from './MusicVideoSearch';

export function BloodyTube({lang, externalSearchQuery, ...actions}: VideoActions & {
  lang: AppLanguage; externalSearchQuery?: string;
}) {
  const [query, setQuery] = useState(() => externalSearchQuery || new URLSearchParams(location.search).get('musicq') || '');
  const [music, setMusic] = useState(false);
  useEffect(() => { if (externalSearchQuery) setQuery(externalSearchQuery); }, [externalSearchQuery]);
  const term = query.trim();
  const search = music && !/^https?:\/\//i.test(term)
    ? (term ? term + ' official music video' : 'music charts España')
    : term || 'trailers de cine español';
  const hint = pickLang(lang,{es:'Busca o pega un enlace de YouTube',ca:'Cerca o enganxa un enllaç de YouTube',en:'Search or paste a YouTube link'});
  return <section className="relative mx-auto w-full max-w-6xl space-y-5 px-3 pt-4 pb-36">
    <h1 className="text-3xl font-black tracking-tight">Bloody<span className="text-rose-400">Tube</span></h1>
    <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-rose-950/60 to-zinc-950 p-4 sm:p-6 space-y-4">
      <div className="flex items-center gap-1">
        {[{icon: Film, label: 'YouTube'}, {icon: Disc3, label: lang === 'en' ? 'Music' : 'Música'}].map(({icon: Icon,label}, i) =>
          <button key={label} type="button" aria-pressed={music === Boolean(i)} onClick={() => setMusic(Boolean(i))}
            className="inline-flex items-center gap-2 min-h-11 rounded-full px-3 text-sm font-bold text-white/75 aria-pressed:bg-rose-600 aria-pressed:text-white">
            <Icon size={16}/>{label}
          </button>)}
      </div>
      <label className="flex gap-3 items-center rounded-2xl bg-black/50 border border-white/15 px-4 focus-within:ring-2 ring-rose-400">
        <Search size={18}/><input aria-label={hint} placeholder={hint} type="search" value={query} onChange={e=>setQuery(e.target.value)}
          className="h-12 w-full min-w-0 bg-transparent outline-none text-base"/>
      </label>
      <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-rose-100 focus-within:underline">
        <FolderOpen size={18}/>{pickLang(lang,{es:'Abrir audio o vídeo del dispositivo',ca:'Obre àudio o vídeo del dispositiu',en:'Open local audio or video'})}
        <input type="file" className="sr-only" accept="audio/*,video/*" onChange={e=>{
          const file = e.target.files?.[0];
          if (file) window.dispatchEvent(new CustomEvent('bloodytube:file',{detail:file}));
          e.target.value = '';
        }}/>
      </label>
    </div>
    <MusicVideoSearch {...actions} key={search} lang={lang} query={search} onSelectTopic={setQuery}/>
  </section>;
}
