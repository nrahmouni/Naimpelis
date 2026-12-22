import type { CineStudioSubtitlePreset, CineStudioWordTimestamp } from './cineStudioTypes';

export function captionGroupSize(preset:CineStudioSubtitlePreset):number{
 return preset==='single_word_flash'?1:preset==='viral_karaoke'||preset==='cinematic_bold'||preset==='kinetic_glow_center'?3:4;
}
export function normalizeCaptionWords(input:readonly CineStudioWordTimestamp[],duration=Infinity):CineStudioWordTimestamp[]{
 const cap=Number.isFinite(duration)?Math.max(0,duration):Infinity;
 return input.filter(w=>typeof w.text==='string'&&w.text.trim()&&Number.isFinite(w.startSec)&&Number.isFinite(w.endSec)&&w.endSec>w.startSec&&w.endSec>0&&w.startSec<cap)
  .map(w=>({text:w.text.trim(),startSec:Math.max(0,w.startSec),endSec:Math.min(cap,w.endSec)}))
  .sort((a,b)=>a.startSec-b.startSec)
  .filter(w=>w.endSec>w.startSec);
}
export function buildCaptionGroups(words:readonly CineStudioWordTimestamp[],preset:CineStudioSubtitlePreset){
 const sorted=normalizeCaptionWords(words);
 const size=captionGroupSize(preset);
 const minGroupDur=size===1?0.08:0.35;
 const groups:{startSec:number;endSec:number;words:CineStudioWordTimestamp[]}[]=[];
 for(let i=0;i<sorted.length;i+=size){
  const slice=sorted.slice(i,i+size);
  const startSec=slice[0].startSec;
  const endSec=Math.min(sorted[i+size]?.startSec??Infinity,Math.max(slice[slice.length-1].endSec,startSec+minGroupDur));
  if(endSec>startSec)groups.push({startSec,endSec,words:slice});
 }
 return groups;
}
export function getCaptionFrame(groups:ReturnType<typeof buildCaptionGroups>,time:number){
 const group=groups.find(g=>time>=g.startSec&&time<g.endSec);
 if(!group)return null;
 let active=-1;
 for(let i=0;i<group.words.length;i++)if(time>=group.words[i].startSec)active=i;
 return {group,active};
}
/** ASS karaoke advances by cumulative durations. Preserve actual word onset gaps. */
export function karaokeWordCentiseconds(words:readonly CineStudioWordTimestamp[],index:number):number{
 const w=words[index];
 if(!w)return 1;
 const next=words[index+1];
 return Math.max(1,Math.round((Math.max(w.startSec+.01,next?next.startSec:w.endSec)-w.startSec)*100));
}
