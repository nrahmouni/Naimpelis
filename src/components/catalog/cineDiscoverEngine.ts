import type { CatalogMovie, WatchHistoryItem } from '../../types';
export type CineKind='movie'|'tv';
export type Feedback='like'|'love'|'hide'|'seen';
export interface Taste { enabled:boolean; genres:string[]; follows:string[]; feedback:Record<string,Feedback>; exploration:number }
export interface Meta { genres?:string[]; people?:string[]; directors?:string[]; keywords?:string[]; collection?:string; countries?:string[]; runtime?:number; status?:string; seasons?:number }
export const emptyTaste=():Taste=>({enabled:true,genres:[],follows:[],feedback:{},exploration:35});
export const norm=(s:unknown)=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const keyOf=(i:{id:string;tmdbId?:number;mediaType?:string;title?:string;year?:string},kind:CineKind='movie')=> (i.mediaType==='tv'?'tv':i.mediaType==='movie'?'movie':kind)+':'+(Number(i.tmdbId)>0?String(i.tmdbId):norm(i.title||i.id)+'-'+(i.year||''));
export function unique(items:CatalogMovie[],kind:CineKind){const map=new Map<string,CatalogMovie>();for(const i of items){if(!i?.title||!i.poster||i.mediaType&&i.mediaType!==kind)continue;const k=keyOf(i,kind);if(!map.has(k))map.set(k,i);}return [...map.values()];}
export function dailySeed(){return new Date().toISOString().slice(0,10);}
export function hash(s:string){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0)/4294967296;}
export const themes:Record<string,string[]> = {
 'Atracos y golpes maestros':['atraco','robo','heist','robbery','bank robbery'],
 'Mafia y crimen organizado':['mafia','gangster','cartel','narcotrafico','organized crime'],
 'Investigaciones y detectives':['detective','investigacion','murder','asesinato','police'],
 'Espías y conspiraciones':['espia','spy','espionage','conspiracion','conspiracy'],
 'Viajes en el tiempo':['viaje en el tiempo','time travel','time loop','bucle temporal'],
 'Otros planetas':['alien','espacio','space','planet','extraterrestre'],
 'Robots y tecnología':['robot','artificial intelligence','inteligencia artificial','hacker','cyber'],
 'Supervivencia extrema':['survival','supervivencia','isla desierta','disaster','catastrofe'],
 'Artes marciales':['martial arts','artes marciales','kung fu','karate'],
 'Vikingos y mundo medieval':['viking','medieval','caballero','kingdom'],
 'Historias reales':['based on true story','historia real','biography','biografia'],
 'Fútbol y superación':['football','soccer','futbol','boxing','boxeo','sport'],
 'Magia y fantasía':['magic','magia','wizard','mago','dragon','fantasy'],
 'En familia':['family','familia','animation','animacion'],
 'Misterios psicológicos':['psychological','psicologico','mystery','misterio'],
 'Mundos distópicos':['dystopia','distopia','post-apocalyptic','apocalipsis'],
 'Segunda Guerra Mundial':['world war ii','segunda guerra mundial','nazis'],
 'Tesoros y expediciones':['treasure','tesoro','expedition','expedicion','explorer'],
 'Romances y segundas oportunidades':['romance','amor','love story','second chance'],
 'Comedia para desconectar':['comedy','comedia','humor'],
 'Terror sobrenatural':['ghost','fantasma','demon','posesion','haunted'],
 'Animales y naturaleza':['nature','naturaleza','wildlife','animals','animales'],
 'Cine de juicios':['courtroom','trial','juicio','abogado'],
 'Catástrofes y rescates':['rescue','rescate','earthquake','terremoto','disaster'],
 'Cocina y gastronomía':['cooking','chef','cocina','restaurant'],
 'Viajes y aventuras':['adventure','aventura','travel','viaje'],
 'Amistades inesperadas':['friendship','amistad','friends'],
 'Historias de música':['music','musica','musical','band'],
 'Carreras y motor':['racing','automovilismo','car race','carreras'],
 'Fantasía oscura':['dark fantasy','fantasia oscura','witch','bruja'],
};
export function tags(i:CatalogMovie,m?:Meta){return [...(i.genres||[]),...(m?.genres||[]),...(m?.keywords||[]),...(m?.people||[]),...(m?.directors||[]),m?.collection||'',...(m?.countries||[])].map(norm).filter(Boolean);}
export function matchesTheme(i:CatalogMovie,m:Meta|undefined,label:string){const corpus=norm([i.title,i.overview,...tags(i,m)].join(' '));return (themes[label]||[label]).some(x=>corpus.includes(norm(x)));}
export function rank(items:CatalogMovie[],kind:CineKind,taste:Taste,history:WatchHistoryItem[],saved:CatalogMovie[],meta:Record<string,Meta>,seed:string){
 const liked=new Map<string,number>(),watched=new Set<string>(),byKey=new Map(items.map(i=>[keyOf(i,kind),i]));
 function add(i:CatalogMovie,w:number){for(const t of tags(i,meta[keyOf(i,kind)]))liked.set(t,(liked.get(t)||0)+w);}
 if(taste.enabled){
 for(const i of saved){const k=keyOf(i,kind),v=byKey.get(k);if(v)add(v,4);}
 for(const h of history){const k=keyOf(h,kind),v=byKey.get(k);if(!v)continue;const progress=(h.resumeTimeSec||0)/Math.max(1,h.durationSec||1);if(progress>.5){add(v,progress>.85?6:3);if(progress>.92&&kind==='movie')watched.add(k);}}
 for(const [k,v] of Object.entries(taste.feedback)){const i=byKey.get(k);if(i&&(v==='love'||v==='like'))add(i,v==='love'?10:5);}
 for(const g of [...taste.genres,...taste.follows])liked.set(norm(g),(liked.get(norm(g))||0)+9);
 }
 return items.filter(i=>!taste.enabled||(!['hide','seen'].includes(taste.feedback[keyOf(i,kind)])&&!watched.has(keyOf(i,kind)))).map(i=>{const k=keyOf(i,kind),aff=taste.enabled?tags(i,meta[k]).reduce((s,t)=>s+(liked.get(t)||0),0):0;return {i,s:Math.min(40,aff)*((100-taste.exploration)/100)+hash(seed+k)*15+Math.min(9,Number(i.rating)||0)*.35};}).sort((a,b)=>b.s-a.s).map(x=>x.i);
}
export function buildRows(items:CatalogMovie[],kind:CineKind,meta:Record<string,Meta>,seed:string,exclude:string[]=[]){
 const used=new Set(exclude),rows:{id:string;title:string;items:CatalogMovie[]}[]=[];
 const take=(id:string,title:string,pool:CatalogMovie[])=>{const row=pool.filter(x=>!used.has(keyOf(x,kind))).slice(0,10);if(row.length<3)return;row.forEach(x=>used.add(keyOf(x,kind)));rows.push({id,title,items:row});};
 const labels=Object.keys(themes).sort((a,b)=>hash(seed+a)-hash(seed+b));
 for(const label of labels){if(rows.length>=3)break;take(label,label,items.filter(i=>matchesTheme(i,meta[keyOf(i,kind)],label)));}
 take('gems','Joyas por descubrir',items.filter(i=>Number(i.rating)>=7.5));
 take('decade','Viaja al pasado',items.filter(i=>Number(i.year)<2010&&Number(i.year)>1900));
 take('discovery','Algo diferente',items.slice().sort((a,b)=>hash(seed+keyOf(a,kind))-hash(seed+keyOf(b,kind))));
 return rows.slice(0,4);
}
export function facets(items:CatalogMovie[],kind:CineKind,meta:Record<string,Meta>,group:string){
 const map=new Map<string,CatalogMovie[]>();for(const i of items){const m=meta[keyOf(i,kind)]||{};let labels:string[]=[];
 if(group==='themes')labels=Object.keys(themes).filter(x=>matchesTheme(i,m,x));
 if(group==='directors')labels=m.directors||[];
 if(group==='actors')labels=m.people||[];
 if(group==='sagas')labels=m.collection?[m.collection]:[];
 if(group==='countries')labels=m.countries||[];
 if(group==='decades'&&Number(i.year)>1900)labels=[Math.floor(Number(i.year)/10)*10+'s'];
 if(group==='duration'&&m.runtime)labels=[m.runtime<=90?'Hasta 90 min':m.runtime<=120?'90–120 min':'Más de 2 horas'];
 if(group==='series'&&kind==='tv'){if(m.seasons===1)labels.push('Una temporada');if(m.status==='Ended'||m.status==='Canceled')labels.push('Historias terminadas');}
 for(const label of [...new Set(labels)]){const a=map.get(label)||[];a.push(i);map.set(label,a);}
 }return [...map.entries()].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0]));
}
