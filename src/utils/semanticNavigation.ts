import type {MouseEvent} from 'react';
import {buildCanonicalRoute} from '../shared/dedicatedRoutes';
import type {ClipboxTabKey} from '../components/AppClipboxNav';
export function shouldHandleNavigation(event:MouseEvent<HTMLElement>){return !event.defaultPrevented&&event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey;}
export const tabHref=(tab:ClipboxTabKey):string=>({inicio:'/',tv:'/television',peliculas:'/cine',series:'/series',futbol:'/deportes',music:'/musica',trailers:'/trailers',juegos:'/juegos',cinestudio:'/cinestudio',reelsstudio:'/reelsstudio',moneyprinter:'/moneyprinter',cinetic:'/cinetic',aichat:'/aichat',world2code:'/world2code',servidores:'/servidor',mi_lista:'/mi-lista',sala:'/ver-en-compania'}[tab]);
export const pillarHref=(target:string):string=>({entry:'/',tv:'/television',futbol:'/deportes',cine:'/cine',mas:'/mas'} as Record<string,string>)[target]||'/';
export const titleHref=(item:{id:string;tmdbId?:number;title:string;mediaType?:'movie'|'tv';seasonNumber?:number;episodeNumber?:number})=>buildCanonicalRoute(item.mediaType==='tv'?{kind:'series',id:item.id,tmdbId:item.tmdbId,title:item.title,season:item.seasonNumber,episode:item.episodeNumber}:{kind:'movie',id:item.id,tmdbId:item.tmdbId,title:item.title});
