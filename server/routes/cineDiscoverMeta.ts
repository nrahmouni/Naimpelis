import type { Express } from 'express';
import {fetchTmdbJson,resolveTmdbLanguageTag} from '../services/tmdbService.ts';
import {createSlidingWindowRateLimiter} from '../middleware/errorHandler.ts';
import {LruTtlCache} from '../utils/lruCache.ts';
type Meta={genres:string[];people:string[];directors:string[];keywords:string[];collection:string;countries:string[];runtime?:number;status?:string;seasons?:number};
const cache=new LruTtlCache<string,Meta>(1000,24*60*60*1000);
const names=(v:unknown):string[]=>Array.isArray(v)?v.map(x=>typeof x==='string'?x:String(x?.name||'')).filter(Boolean).slice(0,25):[];
export function registerCineDiscoverMeta(app:Express){
 app.get('/api/catalog/cine-discover-meta',createSlidingWindowRateLimiter({maxRequests:8,windowMs:60_000,keyPrefix:'cine-discover-meta'}),async(req,res)=>{
  const kind=req.query.kind==='tv'?'tv':'movie',lang=resolveTmdbLanguageTag(String(req.query.lang||'es'));
  const ids=[...new Set(String(req.query.ids||'').split(',').filter(x=>/^\d{1,9}$/.test(x)&&Number(x)>0))].slice(0,12);
  const items:Record<string,Meta>={};
  // Metadata only: no sources, streams, language probing or playback.
  for(let n=0;n<ids.length;n+=3){await Promise.all(ids.slice(n,n+3).map(async id=>{
   const k=kind+':'+id,c=lang+':'+k,hit=cache.get(c);if(hit){items[k]=hit;return;}
   try{const d=await fetchTmdbJson<any>('/'+kind+'/'+id,{language:lang,append_to_response:'credits,keywords'},24*60*60*1000);if(!d)return;
   const m:Meta={genres:names(d.genres),people:names(d.credits?.cast).slice(0,10),directors:kind==='tv'?names(d.created_by):names((d.credits?.crew||[]).filter((x:any)=>x.job==='Director')),keywords:names(d.keywords?.keywords||d.keywords?.results),collection:String(d.belongs_to_collection?.name||''),countries:names(d.production_countries),runtime:Number(d.runtime||d.episode_run_time?.[0])||undefined,status:String(d.status||''),seasons:Number(d.number_of_seasons)||undefined};cache.set(c,m);items[k]=m;}catch{}
  }));}
  res.setHeader('Cache-Control','public, max-age=300');res.json({items});
 });
}
