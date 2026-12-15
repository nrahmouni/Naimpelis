import type { TvSeriesDetails } from '../types';
const TTL=5*60_000;
const LIMIT=40;
const seasons=new Map<string,{details:TvSeriesDetails,expires:number}>();
const key=(id:number,season:number,lang:string)=>id+':'+season+':'+(lang==='en'?'en':'es');
export function rememberSeriesSeason(details:TvSeriesDetails,lang:string,now=Date.now()){
  if(!details.tmdbId||!Number.isInteger(details.activeSeason)||!details.episodes?.length||details.episodes.some(e=>e.seasonNumber!==details.activeSeason))return;
  const k=key(details.tmdbId,details.activeSeason,lang);
  seasons.delete(k);seasons.set(k,{details,expires:now+TTL});
  while(seasons.size>LIMIT){
    const oldestKey=seasons.keys().next().value;
    if(oldestKey!==undefined)seasons.delete(oldestKey);
    else break;
  }
}
export function readSeriesSeason(id:number,season:number,lang:string,now=Date.now()):TvSeriesDetails|null{
  const k=key(id,season,lang),entry=seasons.get(k);
  if(!entry)return null;
  if(entry.expires<=now){seasons.delete(k);return null;}
  return entry.details;
}
