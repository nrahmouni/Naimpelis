import type { Express } from 'express';
import {fetchTmdbJson,resolveTmdbLanguageTag} from '../services/tmdbService.ts';
import {createSlidingWindowRateLimiter} from '../middleware/errorHandler.ts';
import {LruTtlCache} from '../utils/lruCache.ts';
type PersonRef={id:number;name:string;photo?:string;role?:string};
type Meta={castRefs?:PersonRef[];creatorRefs?:PersonRef[];releaseDate?:string;genres:string[];people:string[];directors:string[];keywords:string[];collection:string;countries:string[];runtime?:number;status?:string;seasons?:number};
const cache=new LruTtlCache<string,Meta>(1000,24*60*60*1000);
const names=(v:unknown):string[]=>Array.isArray(v)?v.map(x=>typeof x==='string'?x:String(x?.name||'')).filter(Boolean).slice(0,25):[];
const personRefs=(v:unknown):PersonRef[]=>Array.isArray(v)?v.filter(x=>Number.isSafeInteger(x?.id)&&x.id>0&&typeof x.name==='string').slice(0,12).map(x=>({id:x.id,name:x.name,photo:typeof x.profile_path==='string'&&/^\/[A-Za-z0-9_.-]+$/.test(x.profile_path)?'https://image.tmdb.org/t/p/w185'+x.profile_path:undefined,role:typeof x.job==='string'?x.job:undefined})):[];
export function registerCineDiscoverMeta(app:Express){
 app.get('/api/catalog/cine-discover-person',createSlidingWindowRateLimiter({maxRequests:12,windowMs:60_000,keyPrefix:'cine-discover-person'}),async(req,res)=>{
  const id=String(req.query.id||'');if(!/^\d{1,9}$/.test(id)||Number(id)<1)return res.status(400).json({error:'Invalid person'});
  const lang=resolveTmdbLanguageTag(String(req.query.lang||'es'));
  try{const p=await fetchTmdbJson<any>('/person/'+id,{language:lang},24*60*60*1000);if(!p)return res.status(404).json({error:'Person not found'});
   res.setHeader('Cache-Control','public, max-age=600');return res.json({id:Number(id),name:String(p.name||''),biography:String(p.biography||'').slice(0,4000),photo:personRefs([p])[0]?.photo||'',department:String(p.known_for_department||'')});
  }catch{return res.status(503).json({error:'Metadata unavailable'});}
 });
 app.get('/api/catalog/cine-discover-meta',createSlidingWindowRateLimiter({maxRequests:8,windowMs:60_000,keyPrefix:'cine-discover-meta'}),async(req,res)=>{
  const kind=req.query.kind==='tv'?'tv':'movie',lang=resolveTmdbLanguageTag(String(req.query.lang||'es'));
  const ids=[...new Set(String(req.query.ids||'').split(',').filter(x=>/^\d{1,9}$/.test(x)&&Number(x)>0))].slice(0,12);
  const items:Record<string,Meta>={};
  // Metadata only: no sources, streams, language probing or playback.
  for(let n=0;n<ids.length;n+=3){await Promise.all(ids.slice(n,n+3).map(async id=>{
   const k=kind+':'+id,c=lang+':'+k,hit=cache.get(c);if(hit){items[k]=hit;return;}
   try{const d=await fetchTmdbJson<any>('/'+kind+'/'+id,{language:lang,append_to_response:'credits,keywords'},24*60*60*1000);if(!d)return;
   const m:Meta={castRefs:personRefs(d.credits?.cast),creatorRefs:personRefs(kind==='tv'?d.created_by:(d.credits?.crew||[]).filter((x:any)=>x.job==='Director')),releaseDate:String(d.release_date||d.first_air_date||''),genres:names(d.genres),people:names(d.credits?.cast).slice(0,10),directors:kind==='tv'?names(d.created_by):names((d.credits?.crew||[]).filter((x:any)=>x.job==='Director')),keywords:names(d.keywords?.keywords||d.keywords?.results),collection:String(d.belongs_to_collection?.name||''),countries:names(d.production_countries),runtime:Number(d.runtime||d.episode_run_time?.[0])||undefined,status:String(d.status||''),seasons:Number(d.number_of_seasons)||undefined};cache.set(c,m);items[k]=m;}catch{}
  }));}
  res.setHeader('Cache-Control','public, max-age=300');res.json({items});
 });
}
