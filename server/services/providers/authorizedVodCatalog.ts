import { createHash } from 'node:crypto';
import { loadDistributedKey, saveDistributedKey } from '../distributedStore.ts';
import { validateSafeOutboundUrl } from '../../utils/ssrfGuard.ts';
import { normalizeVodLanguage } from './authorizedVodFeed.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';

export interface VodCatalogQuery { mediaType:'movie'|'tv'; query:string; category:string; sort:string; page:number; language:string }
export interface VodCatalogItem {
  id:string; tmdbId:number; mediaType:'movie'|'tv'; title:string; originalTitle:string;
  year:string; rating:string; overview:string; poster:string; backdrop:string; languages:string[];
  platform:string;
}
export interface VodCatalogPage { items:VodCatalogItem[]; hasMore:boolean }
const empty=():VodCatalogPage=>({items:[],hasMore:false});
const TTL=180;
const cache=new LruTtlCache<string,VodCatalogPage>(200,TTL*1000);
const inFlight=new Map<string,Promise<VodCatalogPage>>();
function text(value:unknown,max:number):string{return typeof value==='string'?value.trim().slice(0,max):'';}
function artwork(value:unknown):string{
  if(typeof value!=='string')return '';
  // Only metadata artwork from the existing trusted TMDB image CDN.
  const path=value.replace(/^https:\/\/image\.tmdb\.org\/t\/p\/(?:original|w\d+)/,'');
  return /^\/[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)$/i.test(path)?'https://image.tmdb.org/t/p/w500'+path:'';
}
export function parseAuthorizedVodCatalog(payload:unknown,request:VodCatalogQuery):VodCatalogPage{
  if(!payload||typeof payload!=='object')return empty();
  const p=payload as Record<string,unknown>;
  if(p.mediaType!==request.mediaType||p.page!==request.page||!Array.isArray(p.items))return empty();
  const items:VodCatalogItem[]=[];const seen=new Set<number>();
  for(const item of p.items.slice(0,100)){
    if(!item||typeof item!=='object'||item.mediaType!==request.mediaType||item.adult===true)continue;
    const tmdbId=Number(item.tmdbId),title=text(item.title,250);
    if(!Number.isSafeInteger(tmdbId)||tmdbId<=0||!title||seen.has(tmdbId))continue;
    seen.add(tmdbId);
    items.push({id:'tmdb-'+request.mediaType+'-'+tmdbId,tmdbId,mediaType:request.mediaType,title,
      originalTitle:text(item.originalTitle,250)||title,year:/^\d{4}$/.test(String(item.year))?String(item.year):'',
      rating:Number.isFinite(item.rating)&&item.rating>=0&&item.rating<=10?Number(item.rating).toFixed(1):'',
      overview:text(item.overview,1500),poster:artwork(item.poster),backdrop:artwork(item.backdrop),
      languages:[...new Set<string>((Array.isArray(item.languages)?item.languages.slice(0,40):[]).map(normalizeVodLanguage).filter((l:string)=>l!=='OTHER'))],
      platform:'Proveedor VOD autorizado'});
  }
  return {items,hasMore:p.hasMore===true};
}
export function mergeAuthorizedVodCatalog<T extends {tmdbId?:unknown; languages?:unknown}>(existing:readonly T[],incoming:readonly VodCatalogItem[]):Array<T|VodCatalogItem>{
  const result:Array<T|VodCatalogItem>=[...existing];
  const byId=new Map<number,number>();
  result.forEach((v,i)=>{const id=Number(v.tmdbId);if(Number.isSafeInteger(id)&&id>0&&!byId.has(id))byId.set(id,i);});
  for(const entry of incoming){
    const idx=byId.get(entry.tmdbId);
    if(idx===undefined){byId.set(entry.tmdbId,result.length);result.push(entry);continue;}
    const old=result[idx];
    const languages=[...new Set([...(Array.isArray(old.languages)?old.languages.filter(l=>typeof l==='string'):[]),...entry.languages])];
    result[idx]={...old,languages};
  }
  return result;
}
export function authorizedCatalogConfigKey():string{
  const endpoint=process.env.AUTHORIZED_VOD_CATALOG_URL?.trim(), token=process.env.AUTHORIZED_VOD_FEED_TOKEN||'';
  return endpoint?createHash('sha256').update([endpoint, process.env.AUTHORIZED_VOD_FEED_URL||'', process.env.AUTHORIZED_VOD_MEDIA_HOSTS||'', token].join('\0')).digest('hex').slice(0,16):'off';
}
export async function getAuthorizedVodCatalog(request:VodCatalogQuery):Promise<VodCatalogPage>{
  const endpoint=process.env.AUTHORIZED_VOD_CATALOG_URL?.trim();
  if(!endpoint||!process.env.AUTHORIZED_VOD_FEED_URL?.trim()||!process.env.AUTHORIZED_VOD_MEDIA_HOSTS?.trim()||process.env.VITEST)return empty();
  const q={...request,query:request.query.slice(0,200),category:request.category.slice(0,60),sort:request.sort.slice(0,60)};
  const key='catalog:authorized-vod:v1:'+createHash('sha256').update(authorizedCatalogConfigKey()+JSON.stringify(q)).digest('hex');
  const local=cache.get(key);if(local)return local;
  const existing=inFlight.get(key);if(existing)return existing;
  if(inFlight.size>=32)return empty();
  const task=(async()=>{
    try{
      const cached=await Promise.race([loadDistributedKey<VodCatalogPage>(key),new Promise<null>(r=>setTimeout(()=>r(null),150))]);
      if(cached&&Array.isArray(cached.items)&&typeof cached.hasMore==='boolean'){cache.set(key,cached);return cached;}
      const safe=await validateSafeOutboundUrl(endpoint);
      if(!safe.safe||safe.url.protocol!=='https:'||(safe.url.port&&safe.url.port!=='443'))return empty();
      for(const [k,v] of Object.entries(q))safe.url.searchParams.set(k,String(v));
      const token=process.env.AUTHORIZED_VOD_FEED_TOKEN?.trim();
      const response=await fetch(safe.url,{redirect:'error',signal:AbortSignal.timeout(2000),headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{})}});
      if(!response.ok||!response.headers.get('content-type')?.includes('application/json')){await response.body?.cancel();return empty();}
      const reader=response.body?.getReader();if(!reader)return empty();
      const chunks:Uint8Array[]=[];let total=0;
      try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>512*1024)return empty();chunks.push(value);}}
      finally{await reader.cancel().catch(()=>undefined);}
      const parsed=parseAuthorizedVodCatalog(JSON.parse(Buffer.concat(chunks).toString('utf8')),q);
      if(parsed.items.length){cache.set(key,parsed);void saveDistributedKey(key,parsed,TTL).catch(()=>{});}
      return parsed;
    }catch{return empty();}
  })().finally(()=>inFlight.delete(key));
  inFlight.set(key,task);return task;
}
