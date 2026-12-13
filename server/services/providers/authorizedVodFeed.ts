import type { TrackRecord, SubtitleTrackOutput } from '../../extractors/httpHelpers.ts';
import { buildHlsProxyUrl, buildTsProxyUrl } from '../../extractors/httpHelpers.ts';
import { buildSubtitleProxyUrl } from '../subtitleAggregator.ts';
import { validateSafeOutboundUrl, isSafePublicHttpUrl } from '../../utils/ssrfGuard.ts';

export interface VodIdentity { mediaType: 'movie' | 'tv'; tmdbId: string; season?: number; episode?: number }
export interface AuthorizedVodResult { tracks: TrackRecord[]; subtitles: SubtitleTrackOutput[]; expiresAt: number }
const empty = (): AuthorizedVodResult => ({tracks: [], subtitles: [], expiresAt: 0});
const MAX_BODY = 256 * 1024;
const MAX_TTL = 8 * 60_000;

export function normalizeVodLanguage(value: unknown): string {
  const code = typeof value === 'string' ? value.trim().toUpperCase().replace(/_/g,'-') : '';
  const aliases: Record<string,string> = {'ES-ES':'ES', 'SPA':'ES', 'ES-419':'LAT', 'ES-MX':'LAT', 'ES-AR':'LAT', 'EN-US':'EN', 'EN-GB':'EN', 'ENG':'EN', 'CA':'CAT', 'CAT':'CAT', 'FRA':'FR', 'FRE':'FR', 'ARA':'AR', 'POR':'PT', 'DEU':'DE', 'GER':'DE', 'ITA':'IT', 'JPN':'JA', 'KOR':'KO'};
  return aliases[code] || (/^[A-Z]{2,3}(?:-[A-Z0-9]{2,8})?$/.test(code) ? code : 'OTHER');
}
function allowedUrl(value: unknown, hosts: ReadonlySet<string>, extensions: RegExp): URL | null {
  if(typeof value !== 'string' || value.length > 4096 || !isSafePublicHttpUrl(value)) return null;
  try {
    const url=new URL(value);
    return url.protocol==='https:' && (!url.port || url.port==='443') && !url.hash && hosts.has(url.hostname.toLowerCase()) && extensions.test(url.pathname) ? url : null;
  } catch { return null; }
}
export function parseAuthorizedVodFeed(payload: unknown, identity: VodIdentity, hosts: ReadonlySet<string>, now=Date.now()): AuthorizedVodResult {
  const result=empty();
  if(!payload || typeof payload!=='object') return result;
  const p=payload as Record<string,unknown>;
  if(p.mediaType!==identity.mediaType || String(p.tmdbId)!==identity.tmdbId ||
    (identity.mediaType==='tv' && (p.season!==identity.season || p.episode!==identity.episode))) return result;
  if(typeof p.expiresAt!=='number' || !Number.isFinite(p.expiresAt) || p.expiresAt<now+120_000) return result;
  result.expiresAt=Math.min(p.expiresAt,now+MAX_TTL);
  const seen=new Set<string>();
  for(const entry of Array.isArray(p.sources)?p.sources.slice(0,40):[]) {
    if(!entry || typeof entry!=='object') continue;
    const url=allowedUrl(entry.url,hosts,/\.(?:m3u8|mp4)$/i);
    if(!url)continue;
    const lang=normalizeVodLanguage(entry.lang);
    const key=url.href+'|'+lang;
    if(seen.has(key))continue;
    seen.add(key);
    const hls=/\.m3u8$/i.test(url.pathname);
    result.tracks.push({
      id:'authorized-vod-'+result.tracks.length,
      label:'Proveedor VOD · '+(typeof entry.label==='string' && entry.label.trim()?entry.label.trim().slice(0,70):lang),
      lang, quality:typeof entry.quality==='string'?entry.quality.slice(0,24):undefined,
      sourceUrl:url.href, resolvedStreamUrl:hls?buildHlsProxyUrl(url.href,''):buildTsProxyUrl(url.href,''),
      resolverType:hls?'direct_hls':'direct_mp4'
    });
  }
  seen.clear();
  for(const entry of Array.isArray(p.subtitles)?p.subtitles.slice(0,60):[]){
    if(!entry || typeof entry!=='object')continue;
    const url=allowedUrl(entry.url,hosts,/\.(?:vtt|srt)$/i);
    if(!url||seen.has(url.href))continue;
    seen.add(url.href);
    const lang=normalizeVodLanguage(entry.lang);
    result.subtitles.push({id:'authorized-vod-sub-'+result.subtitles.length,label:typeof entry.label==='string'?entry.label.slice(0,80):lang,lang,url:url.href});
  }
  return result;
}
async function readJson(response:Response):Promise<unknown>{
  const reader=response.body?.getReader();
  if(!reader)throw new Error('Empty feed');
  const chunks:Uint8Array[]=[];let total=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BODY)throw new Error('Feed too large');chunks.push(value);}
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }finally{await reader.cancel().catch(()=>undefined);}
}
export async function getAuthorizedVodFeed(identity:VodIdentity):Promise<AuthorizedVodResult>{
  const endpoint=process.env.AUTHORIZED_VOD_FEED_URL?.trim();
  const hosts=new Set((process.env.AUTHORIZED_VOD_MEDIA_HOSTS||'').split(',').map(h=>h.trim().toLowerCase()).filter(Boolean));
  if(!endpoint||!hosts.size||!/^\d{1,12}$/.test(identity.tmdbId)||
      (identity.mediaType==='tv'&&(!Number.isInteger(identity.season)||identity.season!<0||!Number.isInteger(identity.episode)||identity.episode!<1)))return empty();
  try{
    const safe=await validateSafeOutboundUrl(endpoint);
    if(!safe.safe||safe.url.protocol!=='https:'||(safe.url.port&&safe.url.port!=='443'))return empty();
    const url=safe.url;
    url.searchParams.set('mediaType',identity.mediaType);url.searchParams.set('tmdbId',identity.tmdbId);
    if(identity.mediaType==='tv'){url.searchParams.set('season',String(identity.season));url.searchParams.set('episode',String(identity.episode));}
    const token=process.env.AUTHORIZED_VOD_FEED_TOKEN?.trim();
    const response=await fetch(url,{signal:AbortSignal.timeout(2200),redirect:'error',headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{})}});
    if(!response.ok||!response.headers.get('content-type')?.toLowerCase().includes('application/json')){await response.body?.cancel();return empty();}
    const parsed=parseAuthorizedVodFeed(await readJson(response),identity,hosts);
    const checks=new Map<string,boolean>();
    const safeMedia=async(raw:string)=>{const host=new URL(raw).hostname;if(!checks.has(host))checks.set(host,(await validateSafeOutboundUrl(raw)).safe);return checks.get(host);};
    const tracks:TrackRecord[]=[];const subtitles:SubtitleTrackOutput[]=[];
    for(const track of parsed.tracks)if(await safeMedia(track.sourceUrl))tracks.push(track);
    for(const sub of parsed.subtitles)if(await safeMedia(sub.url))subtitles.push(sub);
    return {...parsed,tracks,subtitles:subtitles.map(sub=>({...sub,url:buildSubtitleProxyUrl(sub.url)}))};
  }catch{return empty();}
}
