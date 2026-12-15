/** Narrative context is evidence of plot, never evidence of a video timestamp. */
export type MoviePlotContext={text:string;sourceUrl:string;revision:number;language:'es'|'en'};
type Cue={startSec:number;endSec:number;text:string};
const cache=new Map<string,{expires:number;value:MoviePlotContext|null}>();
const inflight=new Map<string,Promise<MoviePlotContext|null>>();
const headers={'User-Agent':'RiffanTV/1.0 (personal film editorial context; https://github.com/nrahmouni/Naimpelis)','Accept':'application/json'};
async function getJson(url:URL,signal:AbortSignal){
 const response=await fetch(url,{headers,signal,redirect:'error'});
 if(!response.ok)throw new Error('Context HTTP '+response.status);
 const reader=response.body?.getReader();
 if(!reader)throw new Error('Missing context body');
 const chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1_500_000){await reader.cancel();throw new Error('Context too large');}chunks.push(value);}}
 finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function cleanPlotHtml(html:string){
 return html.replace(/<sup\b[^>]*>[\s\S]*?<\/sup>/gi,'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
 .replace(/<\/p>/gi,'\n\n').replace(/<[^>]+>/g,' ').replace(/&(?:nbsp|amp|quot|apos|lt|gt|#39);/g,x=>({'&nbsp;':' ','&amp;':'&','&quot;':'"','&apos;':"'",'&#39;':"'",'&lt;':'<','&gt;':'>'}[x]||' '))
 .replace(/\[\d+\]/g,'').replace(/[^\S\n]+/g,' ').replace(/\n{3,}/g,'\n\n').trim().slice(0,12000);
}
export function pickPlotArticle(rows:unknown,lang:'es'|'en'): {language:'es'|'en';title:string}|null{
 if(!Array.isArray(rows))return null;
 const matches=rows.filter(r=>typeof r?.item?.value==='string'&&/^https?:\/\/www\.wikidata\.org\/entity\/Q\d+$/.test(r.item.value));
 if(new Set(matches.map(r=>r.item.value)).size!==1)return null;
 for(const language of [lang,lang==='es'?'en':'es'] as const){
  const values=[...new Set(matches.map(r=>r[language]?.value).filter((v):v is string=>typeof v==='string'&&v.length>0&&v.length<=250))];
  if(values.length===1)return {language,title:values[0]};
 }
 return null;
}
async function loadPlot(id:number,lang:'es'|'en'):Promise<MoviePlotContext|null>{
 const signal=AbortSignal.timeout(10500);
 // Exact TMDB identifier, not title-only guessing (remakes may share titles).
 const query=new URL('https://query.wikidata.org/sparql');
 query.searchParams.set('format','json');
 query.searchParams.set('query','SELECT DISTINCT ?item ?es ?en WHERE { ?item wdt:P4947 "'+id+'". OPTIONAL { ?a schema:about ?item; schema:isPartOf <https://es.wikipedia.org/>; schema:name ?es. } OPTIONAL { ?b schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?en. } } LIMIT 10');
 const rows=(await getJson(query,signal))?.results?.bindings;
 const article=pickPlotArticle(rows,lang);if(!article)return null;
 const api=new URL('https://'+article.language+'.wikipedia.org/w/api.php');
 api.search=new URLSearchParams({action:'parse',page:article.title,prop:'sections|revid',redirects:'1',format:'json',formatversion:'2'}).toString();
 const sections=(await getJson(api,signal))?.parse;
 const section=sections?.sections?.find((s:{line?:string;index?:string})=>/^(plot|argumento|trama|sinopsis)$/i.test(String(s.line||'').trim())&&/^\d+$/.test(String(s.index)));
 if(!section||!Number.isSafeInteger(sections?.revid))return null;
 api.search=new URLSearchParams({action:'parse',oldid:String(sections.revid),section:String(section.index),prop:'text',format:'json',formatversion:'2'}).toString();
 const data=(await getJson(api,signal))?.parse;
 if(typeof data?.text!=='string')return null;
 const text=cleanPlotHtml(data.text);
 return text.length>=180?{text,sourceUrl:'https://'+article.language+'.wikipedia.org/w/index.php?oldid='+sections.revid,revision:sections.revid,language:article.language}:null;
}
export async function fetchMoviePlotContext(id:number|undefined,lang:'es'|'en'){
 if(!id||!Number.isSafeInteger(id)||id<1)return null;
 const key=id+':'+lang,hit=cache.get(key);if(hit&&hit.expires>Date.now())return hit.value;
 const ongoing=inflight.get(key);if(ongoing)return ongoing;
 if(inflight.size>=4)return null;
 const promise=loadPlot(id,lang).catch(()=>null).then(value=>{
  if(cache.size>=100)cache.delete(cache.keys().next().value!);
  cache.set(key,{value,expires:Date.now()+(value?24*3600000:5*60000)});return value;
 }).finally(()=>inflight.delete(key));inflight.set(key,promise);return promise;
}
const stop=new Set('the and that this with from have will were been they them then when into your what there about would could their para como pero esta este esto esos esas cuando donde quien porque sobre tiene tienen todo todos entre hacia desde ella ellos nosotros usted unas unos está estan película movie film'.split(' '));
function terms(text:string){return new Set(text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').split(/[^a-z0-9]+/).filter(w=>w.length>=4&&!stop.has(w)));}
/** Lexical overlap is only a context hint, not alignment proof. Never distribute
 * an untimed screenplay over guessed movie durations. */
export function narrativeHints(text:string,cues:Cue[],start:number,end:number){
 const dialogue=cues.filter(c=>c.startSec<end&&c.endSec>start).map(c=>c.text).join(' ').slice(0,1800);
 const words=terms(dialogue);if(words.size<3||!text)return [];
 const sections=text.slice(0,100000).split(/\n{2,}|(?<=[.!?])\s+/).filter(x=>x.trim().length>=20);
 return sections.map(s=>{const tokens=terms(s);const shared=[...words].filter(w=>tokens.has(w)).length;return {text:s.trim().slice(0,320),shared,score:shared/Math.sqrt(Math.max(1,tokens.size)*words.size)};})
 .filter(s=>s.shared>=3&&s.score>=.16).sort((a,b)=>b.score-a.score).slice(0,2).map(s=>s.text);
}
export function boundedImportedText(value:unknown,max:number){return typeof value==='string'&&value.length<=max?value.trim():'';}
