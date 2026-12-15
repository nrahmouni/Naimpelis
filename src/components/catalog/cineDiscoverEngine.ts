import type { CatalogMovie, WatchHistoryItem } from '../../types';
export type CineKind='movie'|'tv';
export type Feedback='like'|'love'|'hide'|'seen';
export interface Taste { enabled:boolean; genres:string[]; follows:string[]; feedback:Record<string,Feedback>; exploration:number }
export interface PersonRef {id:number;name:string;photo?:string;role?:string}
export interface Meta { castRefs?:PersonRef[]; creatorRefs?:PersonRef[]; releaseDate?:string; genres?:string[]; people?:string[]; directors?:string[]; keywords?:string[]; collection?:string; countries?:string[]; runtime?:number; status?:string; seasons?:number }
export const emptyTaste=():Taste=>({enabled:true,genres:[],follows:[],feedback:{},exploration:35});
export const norm=(s:unknown)=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const keyOf=(i:{id:string;tmdbId?:number;mediaType?:string;title?:string;year?:string},kind:CineKind='movie')=> (i.mediaType==='tv'?'tv':i.mediaType==='movie'?'movie':kind)+':'+(Number(i.tmdbId)>0?String(i.tmdbId):norm(i.title||i.id)+'-'+(i.year||''));
export function unique(items:CatalogMovie[],kind:CineKind){const map=new Map<string,CatalogMovie>();for(const i of items){if(!i?.title||i.mediaType&&i.mediaType!==kind)continue;const k=keyOf(i,kind);if(!map.has(k))map.set(k,i);}return [...map.values()];}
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
 "Robos de arte":["art theft","robo de arte"],
 "Crímenes sin resolver":["cold case","unsolved murder","crimen sin resolver"],
 "Policías y compañeros":["buddy cop","pareja de policias"],
 "Periodismo de investigación":["investigative journalism","periodista","journalist"],
 "Juicios y justicia":["legal drama","courtroom","tribunal"],
 "Cárceles y fugas":["prison","carcel","prison escape"],
 "Venganza":["revenge","venganza"],
 "Asesinos a sueldo":["hitman","sicario","assassin"],
 "Agentes secretos":["secret agent","agente secreto"],
 "Rescates imposibles":["rescue mission","mision de rescate"],
 "Secuestros":["kidnapping","secuestro"],
 "Cibercrimen":["cybercrime","cibercrimen","hacker"],
 "Carreras contra el reloj":["race against time","contra el reloj"],
 "Desapariciones":["missing person","desaparicion"],
 "Suspense doméstico":["domestic thriller","thriller domestico"],
 "Fantasmas":["ghost","fantasma"],
 "Casas encantadas":["haunted house","casa encantada"],
 "Zombis":["zombie","zombi"],
 "Monstruos gigantes":["kaiju","giant monster","monstruo gigante"],
 "Vampiros":["vampire","vampiro"],
 "Brujería":["witchcraft","brujeria"],
 "Terror espacial":["space horror","terror espacial"],
 "Maldiciones":["curse","maldicion"],
 "Realidades paralelas":["parallel universe","universo paralelo","multiverse"],
 "Clones":["clone","clon"],
 "Viajes espaciales":["space travel","viaje espacial"],
 "Colonias espaciales":["space colony","colonia espacial"],
 "Primer contacto":["first contact","primer contacto"],
 "Ciudades futuristas":["cyberpunk","futuristic city","ciudad futurista"],
 "Máquinas conscientes":["sentient robot","android","androide"],
 "Distopías políticas":["totalitarian","totalitarismo","dystopian"],
 "Mundos virtuales":["virtual reality","realidad virtual"],
 "Exploración oceánica":["deep sea","ocean exploration","fondo marino"],
 "Expediciones polares":["arctic expedition","antartida","polar expedition"],
 "Montañismo":["mountaineering","mountaineer","alpinismo","everest"],
 "Aventuras en la selva":["jungle","selva"],
 "Piratas":["pirate","pirata"],
 "Civilizaciones antiguas":["ancient civilization","civilizacion antigua","ancient egypt"],
 "Roma antigua":["ancient rome","roma antigua","roman empire"],
 "Samuráis":["samurai","samurai"],
 "Antiguo Egipto":["ancient egypt","antiguo egipto"],
 "Oeste americano":["western","wild west","viejo oeste"],
 "Guerra fría":["cold war","guerra fria"],
 "Primera Guerra Mundial":["world war i","primera guerra mundial"],
 "Historias de soldados":["soldier","soldado","military"],
 "Revoluciones":["revolution","revolucion"],
 "Historia de reyes":["royal family","monarquia","king","queen"],
 "Relaciones familiares":["family drama","drama familiar","parent child"],
 "Padres e hijos":["father son","mother daughter","padre e hijo","madre e hija"],
 "Adolescencia":["coming of age","adolescencia","teenager"],
 "Amor a distancia":["long distance relationship","amor a distancia"],
 "Bodas y compromisos":["wedding","boda","engagement"],
 "Amores de verano":["summer romance","amor de verano"],
 "Comedias románticas":["romantic comedy","comedia romantica"],
 "Comedias de oficina":["workplace comedy","comedia de oficina"],
 "Viajes entre amigos":["road trip","viaje por carretera"],
 "Humor negro":["dark comedy","black comedy","humor negro"],
 "Intercambio de identidades":["body swap","identity swap","intercambio de cuerpos"],
 "Historias de mascotas":["pet","mascota","dog","perro"],
 "Aventuras animadas":["animation","animacion"],
 "Cuentos de hadas":["fairy tale","cuento de hadas"],
 "Escuelas de magia":["magic school","escuela de magia"],
 "Dragones":["dragon"],
 "Superhéroes":["superhero","superheroe"],
 "Mitos y leyendas":["mythology","mitologia","legend"],
 "Fútbol":["football","soccer","futbol"],
 "Baloncesto":["basketball","baloncesto"],
 "Boxeo":["boxing","boxeo"],
 "Automovilismo":["motor racing","automovilismo","formula one"],
 "Juegos olímpicos":["olympic","olimpico"],
 "Competición y rivalidad":["rivalry","rivalidad","competition"],
 "Médicos y hospitales":["hospital","doctor","medico"],
 "Emprendimiento y empresas":["startup","entrepreneur","emprendedor"],
 "Historias de artistas":["painter","artist","pintor","artista"],
 "Bandas y conciertos":["concert","concierto","rock band"],
 "Baile":["dance","danza","bailarin"],
 "Aventuras escolares":["school","escuela","colegio"],
 "Viajes por el mundo":["travel","viaje","journey"],
 "Naturaleza salvaje":["wildlife","vida salvaje"],
 "Océanos":["ocean","oceano"],
 "Ciencia y descubrimientos":["scientist","scientific discovery","cientifico"],
 "Espacio real":["astronaut","astronauta","space mission"],
 "Cocineros y chefs":["chef","cocinero"],
 "Diseño y arquitectura":["architecture","arquitectura","design"],
};
export function tags(i:CatalogMovie,m?:Meta){return [...(i.genres||[]),...(m?.genres||[]),...(m?.keywords||[]),...(m?.people||[]),...(m?.directors||[]),m?.collection||'',...(m?.countries||[])].map(norm).filter(Boolean);}
export function matchesTheme(i:CatalogMovie,m:Meta|undefined,label:string){const corpus=norm([i.title,i.overview,...tags(i,m)].join(' '));return (themes[label]||[label]).some(x=>{const t=norm(x);return t.includes(' ')?corpus.includes(t):corpus.split(/[^a-z0-9]+/).includes(t);});}
export function followsTitle(i:CatalogMovie,m:Meta|undefined,label:string){
 const value=norm(label);if(!value)return false;
 return tags(i,m).includes(value)||Boolean(themes[label]&&matchesTheme(i,m,label));
}
export function completion(i:CatalogMovie,history:WatchHistoryItem[],taste:Taste,kind:CineKind){
 const k=keyOf(i,kind);
 if(taste.feedback[k]==='seen')return 'seen';
 // Series history is episode-level: never mark an entire series as completed from one episode.
 if(kind==='tv')return history.some(h=>keyOf(h,kind)===k)?'started':'new';
 let started=false;for(const h of history){if(keyOf(h,kind)!==k)continue;const duration=Number(h.durationSec),resume=Number(h.resumeTimeSec);if(duration>0&&resume/duration>=.92)return 'seen';if(resume>0)started=true;}
 return started?'started':'new';
}
export function sagaOrder(items:CatalogMovie[],meta:Record<string,Meta>){
 const date=(i:CatalogMovie)=>{const d=meta[keyOf(i,'movie')]?.releaseDate||i.releaseDate||i.year;return /^\d{4}/.test(d||'')?String(d):'9999';};
 return items.slice().sort((a,b)=>date(a).localeCompare(date(b))||a.title.localeCompare(b.title));
}
export function sagaProgress(items:CatalogMovie[],history:WatchHistoryItem[],taste:Taste,meta:Record<string,Meta>){
 const ordered=sagaOrder(items,meta),seen=ordered.filter(i=>completion(i,history,taste,'movie')==='seen').length;
 const next=ordered.find(i=>completion(i,history,taste,'movie')!=='seen');
 return {ordered,seen,total:ordered.length,next};
}
// Explain only genuine genre overlap with a title the viewer actually watched.
export function becauseYouWatched(items:CatalogMovie[],history:WatchHistoryItem[],kind:CineKind,meta:Record<string,Meta>,excluded:string[]=[],sourceCatalog:CatalogMovie[]=items){
 const blocked=new Set(excluded),seen=new Set(history.map(h=>keyOf(h,h.mediaType)));
 const recent=history.filter(h=>h.mediaType===kind&&Number(h.durationSec)>0&&Number(h.resumeTimeSec)/Number(h.durationSec)>=.5).slice().sort((a,b)=>Number(b.watchedAt)-Number(a.watchedAt)).slice(0,12);
 for(const h of recent){
  const source=sourceCatalog.find(i=>keyOf(i,kind)===keyOf(h,kind));
  const genres=new Set([...(source?.genres||[]),...(meta[keyOf(h,kind)]?.genres||[])].map(norm).filter(Boolean));if(!genres.size)continue;
  const matches=items.filter(i=>!blocked.has(keyOf(i,kind))&&!seen.has(keyOf(i,kind))&&keyOf(i,kind)!==keyOf(h,kind)).map(i=>({i,n:[...new Set([...(i.genres||[]),...(meta[keyOf(i,kind)]?.genres||[])].map(norm))].filter(g=>genres.has(g)).length})).filter(x=>x.n>0).sort((a,b)=>b.n-a.n).slice(0,10).map(x=>x.i);
  if(matches.length>=3)return {title:h.title,items:matches};
 }
 return null;
}
export function rank(items:CatalogMovie[],kind:CineKind,taste:Taste,history:WatchHistoryItem[],saved:CatalogMovie[],meta:Record<string,Meta>,seed:string){
 const liked=new Map<string,number>(),watched=new Set<string>(),byKey=new Map(items.map(i=>[keyOf(i,kind),i]));
 function add(i:CatalogMovie,w:number){for(const t of new Set(tags(i,meta[keyOf(i,kind)])))liked.set(t,(liked.get(t)||0)+w);}
 if(taste.enabled){
 for(const i of saved){const k=keyOf(i,kind),v=byKey.get(k);if(v)add(v,4);else if((i.mediaType||kind)===kind)add(i,4);}
 for(const h of history){const k=keyOf(h,kind),v=byKey.get(k);if(!v)continue;const progress=(h.resumeTimeSec||0)/Math.max(1,h.durationSec||1);if(progress>.5){add(v,progress>.85?6:3);if(progress>.92&&kind==='movie')watched.add(k);}}
 for(const [k,v] of Object.entries(taste.feedback)){const i=byKey.get(k);if(i&&(v==='love'||v==='like'))add(i,v==='love'?10:5);}
 for(const g of [...taste.genres,...taste.follows])liked.set(norm(g),(liked.get(norm(g))||0)+9);
 }
 return items.filter(i=>!taste.enabled||(!['hide','seen'].includes(taste.feedback[keyOf(i,kind)])&&!watched.has(keyOf(i,kind)))).map(i=>{const k=keyOf(i,kind),aff=taste.enabled?[...new Set(tags(i,meta[k]))].reduce((s,t)=>s+(liked.get(t)||0),0)+taste.follows.filter(label=>themes[label]&&matchesTheme(i,meta[k],label)).length*9:0;return {i,s:Math.min(40,aff)*((100-taste.exploration)/100)+hash(seed+k)*15+Math.min(9,Number(i.rating)||0)*.35};}).sort((a,b)=>b.s-a.s).map(x=>x.i);
}
export function buildRows(items:CatalogMovie[],kind:CineKind,meta:Record<string,Meta>,seed:string,exclude:string[]=[]){
 const used=new Set(exclude),rows:{id:string;title:string;items:CatalogMovie[]}[]=[];
 const take=(id:string,title:string,pool:CatalogMovie[])=>{const row=pool.filter(x=>!used.has(keyOf(x,kind))).slice(0,10);if(row.length<3)return;row.forEach(x=>used.add(keyOf(x,kind)));rows.push({id,title,items:row});};
 const labels=Object.keys(themes).sort((a,b)=>hash(seed+a)-hash(seed+b));
 for(const label of labels){if(rows.length>=3)break;take(label,label,items.filter(i=>matchesTheme(i,meta[keyOf(i,kind)],label)));}
 take('gems','Joyas por descubrir',items.filter(i=>Number(i.rating)>=7.5));
 take('decade','Viaja al pasado',items.filter(i=>Number(i.year)<2010&&Number(i.year)>1900));
 take('discovery','Algo diferente',items.slice().sort((a,b)=>hash(seed+keyOf(a,kind))-hash(seed+keyOf(b,kind))));
 return rows.slice(0,3);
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
 if(group==='mood'){for(const [label,terms] of Object.entries({'Quiero reírme':['comedia','comedy'],'Quiero pensar':['misterio','mystery','psychological','psicologico'],'Pura adrenalina':['accion','action','adventure','aventura'],'En familia':['family','familia','animation','animacion'],'Noche romántica':['romance','romantic'],'Quiero pasar miedo':['horror','terror']})){if(terms.some(t=>tags(i,m).some(g=>g.includes(t))))labels.push(label);}}
 if(group==='series'&&kind==='tv'){if((m.seasons||i.seasonsCount)===1)labels.push('Una temporada');if(m.status==='Ended'||m.status==='Canceled')labels.push('Historias terminadas');}
 for(const label of [...new Set(labels)]){const a=map.get(label)||[];a.push(i);map.set(label,a);}
 }return [...map.entries()].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0]));
}
