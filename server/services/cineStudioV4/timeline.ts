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
 const startMs=Math.max(before,first.startMs-220);
 for(let b=a;b<cues.length;b++){
 const last=cues[b],after=cues[b+1]?.startMs??duration;
 if(last.endMs-startMs>target+tolerance)break;
 if(after<last.endMs||last.endMs<=scene.startMs||first.startMs>=scene.endMs)continue;
 const end=Math.min(after,last.endMs+350,duration);
 const durationMs=end-startMs;
 if(Math.abs(durationMs-target)>tolerance)continue;
 const penalty=Math.abs((startMs+end)/2-center)*.25+Math.abs(durationMs-target)
 +(!/[.!?…]["»]?$/u.test(last.text)?1600:0)+(first.startMs-before<100?600:0);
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
export function fitShots(scenes:Scene[],durationMs:number,used:Shot[]):Shot[]{
 const shots:Shot[]=[];
 let remaining=durationMs;
 const sorted=scenes.slice().sort((a,b)=>a.startMs-b.startMs);
 for(const [index,scene] of sorted.entries()){
 let startMs=scene.startMs;
 const preferred=Math.max(1600,Math.ceil(remaining/(sorted.length-index)));
 const occupied=used.filter(s=>overlaps(s,{startMs,durationMs:scene.endMs-startMs})).sort((a,b)=>a.startMs-b.startMs);
 for(const next of [...occupied,{startMs:scene.endMs,durationMs:0}]){
 const end=Math.min(next.startMs,scene.endMs);
 let length=Math.min(end-startMs,preferred,remaining);
 if(remaining-length<800)length=end-startMs>=remaining?remaining:remaining-800;
 if(length>=800){
 const offset=Math.min(end-length,Math.max(startMs,Math.round((scene.startMs+scene.endMs-length)/2)));
 shots.push({startMs:offset,durationMs:length});remaining-=length;
 if(!remaining)return shots;
 }
 startMs=Math.max(startMs,next.startMs+next.durationMs);
 }
 }
 throw new Error('Faltan planos distintos para cubrir la voz.');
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
       ? tts(beat.narration, input.voiceId, dir, signal)
       : Promise.resolve(null)
   )
 );
 for(const [index, beat] of beats.entries()){
 const scenes=[...new Set(beat.ids)].map(id=>map.get(id)!);
 const voice = voices[index] ?? await tts(beat.narration, input.voiceId, dir, signal);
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
