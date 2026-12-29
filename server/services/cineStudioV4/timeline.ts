import type {Cue,Scene,Shot,Segment,MovieMemory,Input} from './types.ts';
import {grounded,writePart,type Ask,type Fact,type Story} from './director.ts';
import {synthesize} from './voice.ts';

// Prefer sentence boundaries, disallow cuts inside overlapping subtitles.
export function dialogue(memory:MovieMemory, scene:Scene, target:number, tolerance:number, duration:number):Segment|undefined {
 const cues=memory.cues.filter(c=>c.startMs>=scene.startMs-target && c.endMs<=scene.endMs+target);
 const center=(scene.startMs+scene.endMs)/2;
 let best:Segment|undefined, cost=Infinity;
 for(let a=0;a<cues.length;a++){
 const first=cues[a];
 const before=cues[a-1]?.endMs??0;
 if(before>first.startMs)continue;
 const gap=first.startMs-before;
 // Si el cue arranca pegado al anterior no se recortan 220 ms del inicio: se protege la primera palabra.
 const startMs=Math.max(before,gap>=220?first.startMs-220:first.startMs);
 for(let b=a;b<cues.length;b++){
 const last=cues[b],after=cues[b+1]?.startMs??duration;
 if(last.endMs-startMs>target+tolerance)break;
 if(after<last.endMs||last.endMs<=scene.startMs||first.startMs>=scene.endMs)continue;
 const end=Math.min(after,last.endMs+350,duration);
 const durationMs=end-startMs;
 if(Math.abs(durationMs-target)>tolerance)continue;
 const penalty=Math.abs((startMs+end)/2-center)*.25+Math.abs(durationMs-target)
 +(!/[.!?…]["»]?$/u.test(last.text)?4000:0)+(first.startMs-before<100?600:0);
 if(penalty>=cost)continue;
 const lines=cues.slice(a,b+1);
 if(lines.some((c,i)=>i>0&&c.startMs-lines[i-1].endMs>6000))continue;
 cost=penalty;
 best={shots:[{startMs,durationMs}],cues:lines.map(c=>({...c,startMs:c.startMs-startMs,endMs:c.endMs-startMs}))};
 }
 }
 return best;
}
export function overlaps(a:Shot,b:Shot){return a.startMs<b.startMs+b.durationMs&&b.startMs<a.startMs+a.durationMs}
/**
 * Reparte la duración de voz en tomas (shots) dentro de las escenas dadas.
 *
 * Reglas:
 * - Máximo 12 tomas (límite impuesto por render.ts).
 * - Mínimo 800 ms por toma; nunca se crea una toma más corta.
 * - Cada toma queda dentro de los límites de su escena (startMs/endMs) y no
 *   se solapa con tomas ya usadas.
 * - `visualIntent` (opcional, p. ej. beat.visual): si se pasa, prioriza los
 *   intervalos cuya escena coincida con la intención visual; se ignora si no.
 * - Descarta shots fuera de los límites de la escena (comprobación defensiva).
 * Lanza si no es posible cubrir la duración con las escenas disponibles.
 */
export function fitShots(scenes:Scene[],durationMs:number,used:Shot[],visualIntent?:string):Shot[]{
 const MAX_SHOTS=12;
 const MIN_SHOT=800;
 const shots:Shot[]=[];
 if(!(durationMs>=MIN_SHOT))throw new Error('Faltan planos distintos para cubrir la voz.');
 const sorted=scenes.slice().sort((a,b)=>a.startMs-b.startMs);
 const intent=visualIntent?String(visualIntent).toLowerCase():'';
 const intervals:Array<{s:number;e:number;t?:string}>=[];
 for(const scene of sorted){
 let occ=used.filter(s=>overlaps(s,{startMs:scene.startMs,durationMs:scene.endMs-scene.startMs})).sort((a,b)=>a.startMs-b.startMs);
 let cursor=scene.startMs;
 for(const u of occ){
 if(u.startMs>cursor)intervals.push({s:cursor,e:Math.min(u.startMs,scene.endMs),t:scene.text});
 cursor=Math.max(cursor,u.startMs+u.durationMs);
 }
 if(cursor<scene.endMs)intervals.push({s:cursor,e:scene.endMs,t:scene.text});
 }
 if(intent){
 intervals.sort((a,b)=>{
 const ha=(a.t&&a.t.toLowerCase().includes(intent))?1:0;
 const hb=(b.t&&b.t.toLowerCase().includes(intent))?1:0;
 return hb-ha;
 });
 }
 let remaining=durationMs;
 for(let i=0;i<intervals.length&&remaining>0;i++){
 if(shots.length>=MAX_SHOTS)break;
 const {s,e}=intervals[i];
 const avail=e-s;
 if(avail<MIN_SHOT)continue;
 const slotsLeft=MAX_SHOTS-shots.length;
 const intervalsLeft=intervals.length-i;
 // Reparte la duración restante entre las tomas y los intervalos que quedan: nunca
 // agota la última toma disponible si aún hay más intervalos por visitar.
 let length=Math.max(MIN_SHOT,Math.ceil(remaining/Math.min(slotsLeft,intervalsLeft)));
 length=Math.min(length,avail,remaining);
 length=Math.min(length,avail,remaining);
 if(length<MIN_SHOT)continue;
 const offset=Math.round((s+e-length)/2);
 shots.push({startMs:offset,durationMs:length});
 remaining-=length;
 }
 if(remaining>0)throw new Error('Faltan planos distintos para cubrir la voz.');
 return shots.filter(sh=>sorted.some(sc=>sh.startMs>=sc.startMs&&sh.startMs+sh.durationMs<=sc.endMs));
}
export function regions(facts:Fact[],count:number){
 // Choose strong turns close to each boundary, keeping every region non-empty.
 const groups:Fact[][]=[];let start=0;
 for(let i=1;i<count;i++){
 const ideal=Math.round(facts.length*i/count);
 const radius=Math.floor(facts.length/(count*5));
 let cut=ideal;
 for(let j=Math.max(start+1,ideal-radius);j<=Math.min(facts.length-(count-i),ideal+radius);j++)
 if(facts[j]?.importance>facts[cut]?.importance)cut=j;
 groups.push(facts.slice(start,cut));start=cut;
 }
 groups.push(facts.slice(start));return groups;
}
export async function recap(input:Input,number:number,facts:Fact[],previous:string[],memory:MovieMemory,duration:number,ask:Ask,dir:string,signal:AbortSignal,feedback:string,tts= synthesize,existing?:Story){
 const min=input.partDurationSec*1000;
 let words=Math.round((input.partDurationSec-3)*2.55);
 const map=new Map(memory.scenes.map(s=>[s.id,s]));
 for(let i=0;i<3;i++){
 const script=(i===0?existing:undefined)??await writePart(ask,input,number,facts,previous,words,feedback);
 if(!existing||i>0){feedback=await grounded(ask,script,facts,previous);if(feedback)continue}
 const segments:Segment[]=[];
 const used:Shot[]=[];
 let length=0;
 try{
 const beats = script.beats;
 const voices = await Promise.all(
   beats.map((beat, idx) =>
     idx < 3
       ? tts(beat.narration, input.voiceId, dir, signal, { purpose: beat.purpose })
       : Promise.resolve(null)
   )
 );
 for(const [index, beat] of beats.entries()){
 const scenes=[...new Set(beat.ids)].map(id=>map.get(id)!);
 const voice = voices[index] ?? await tts(beat.narration, input.voiceId, dir, signal, { purpose: beat.purpose });
 const shots=fitShots(scenes,voice.durationMs,used);
 used.push(...shots);
 segments.push({shots,cues:voice.cues,voice});
 length+=voice.durationMs;
 if(index===1||index===beats.length-2){
 const last=scenes.at(-1)!; const point=Math.max(...shots.map(s=>s.startMs+s.durationMs));
 const cut=dialogue(memory,{...last,startMs:point,endMs:Math.min(duration,point+4800)},4100,1400,duration);
 if(cut&&cut.shots[0].startMs>=point&&cut.shots[0].startMs<last.endMs&&!used.some(s=>overlaps(s,cut.shots[0]))){segments.push(cut);used.push(...cut.shots);length+=cut.shots[0].durationMs}
 }
 }
 }catch(e){
 if(!(e instanceof Error&&e.message.startsWith('Faltan planos')))throw e;
 feedback='Usa más ids diferentes por bloque y evita repetir planos.';continue;
 }
 if(length>=min&&length<=min+8000)return {script,segments};
 const actual=script.beats.reduce((n,b)=>n+b.narration.split(/\s+/).length,0);
 words=Math.round(actual*(min+4500)/length);
 feedback='Duración medida '+length+' ms. Reescribe con '+words+' palabras reales, usando hechos concretos y sin relleno.';
 }
 throw new Error('La voz y los planos no alcanzaron la duración solicitada tras dos ajustes.');
}
