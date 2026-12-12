import React from 'react';
import { Bookmark, Film, Gamepad2, Home, Music, Trophy, Tv, Users, Search } from 'lucide-react';
import type { AppLanguage } from '../types';
import type { ClipboxTabKey } from './AppClipboxNav';
import { pickLang } from '../utils/i18n';
import { triggerHaptic } from '../utils/haptics';

interface Props {
  lang: AppLanguage;
  activeTab: ClipboxTabKey | null;
  onSelectTab: (tab: ClipboxTabKey) => void;
  onSearch: () => void;
  onParty: () => void;
}

/** Desktop-only navigation: keeps the reading area clear and all main destinations visible. */
export function DesktopNavigationRail({lang, activeTab, onSelectTab, onSearch, onParty}: Props) {
  const destinations = [
    {id:'inicio', icon:Home, text:pickLang(lang,{es:'Inicio',ca:'Inici',en:'Home'})},
    {id:'peliculas',icon:Film,text:pickLang(lang,{es:'Cine y series',ca:'Cinema i sèries',en:'Movies & series'})},
    {id:'tv',icon:Tv,text:pickLang(lang,{es:'TV en directo',ca:'TV en directe',en:'Live TV'})},
    {id:'futbol',icon:Trophy,text:pickLang(lang,{es:'Deportes',ca:'Esports',en:'Sports'})},
    {id:'music',icon:Music,text:pickLang(lang,{es:'Música',ca:'Música',en:'Music'})},
    {id:'juegos',icon:Gamepad2,text:pickLang(lang,{es:'Arcade',ca:'Arcade',en:'Arcade'})},
  ] as const;
  const select = (id: ClipboxTabKey) => { triggerHaptic('light'); onSelectTab(id); };
  return <aside className="rtv-desktop-rail" aria-label={pickLang(lang,{es:'Navegación lateral',ca:'Navegació lateral',en:'Side navigation'})}>
    <nav className="rtv-rail-group" aria-label={pickLang(lang,{es:'Explorar',ca:'Explorar',en:'Explore'})}>
      <p className="rtv-rail-heading">{pickLang(lang,{es:'Explorar',ca:'Explorar',en:'Explore'})}</p>
      {destinations.map(({id,icon:Icon,text}) => {
        const selected = id === activeTab || (id === 'peliculas' && activeTab === 'series');
        return <button key={id} type="button" aria-current={selected ? 'page' : undefined} onClick={() => select(id)}><Icon aria-hidden="true" size={21}/><span>{text}</span></button>;
      })}
    </nav>
    <nav className="rtv-rail-group" aria-label={pickLang(lang,{es:'Tu espacio',ca:'El teu espai',en:'Your space'})}>
      <p className="rtv-rail-heading">{pickLang(lang,{es:'Tu espacio',ca:'El teu espai',en:'Your space'})}</p>
      <button type="button" aria-current={activeTab === 'mi_lista' ? 'page' : undefined} onClick={() => select('mi_lista')}><Bookmark size={21}/><span>{pickLang(lang,{es:'Mi lista',ca:'La meva llista',en:'My list'})}</span></button>
      <button type="button" onClick={onParty}><Users size={21}/><span>{pickLang(lang,{es:'Ver en compañía',ca:'Veure en companyia',en:'Watch together'})}</span></button>
      <button type="button" onClick={onSearch}><Search size={21}/><span>{pickLang(lang,{es:'Buscar',ca:'Cercar',en:'Search'})}</span></button>
    </nav>
  </aside>;
}
