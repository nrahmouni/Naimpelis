/** Lightweight, deterministic visual ranking. A quality heuristic, not a viral prediction. */
export const SAMPLE_WIDTH=96;
export const SAMPLE_HEIGHT=54;
export const SAMPLE_FPS=3;
export type VisualSample={time:number;quality:number;motion:number;cut:boolean};
const clamp=(v:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
export function scoreVisualFrames(bytes:Uint8Array,width=SAMPLE_WIDTH,height=SAMPLE_HEIGHT,fps=SAMPLE_FPS):VisualSample[]{
  const size=width*height;
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||size>16384||!Number.isFinite(fps)||fps<=0)return [];
  const count=Math.min(100,Math.floor(bytes.length/size)),samples:VisualSample[]=[];
  for(let n=0;n<count;n++){
    const offset=n*size;
    let sum=0,clipped=0,detail=0,motion=0;
    for(let i=0;i<size;i++){
      const v=bytes[offset+i];sum+=v;
      if(v<12||v>244)clipped++;
      if(i%width>0)detail+=Math.abs(v-bytes[offset+i-1]);
      if(i>=width)detail+=Math.abs(v-bytes[offset+i-width]);
      if(n>0)motion+=Math.abs(v-bytes[offset-size+i]);
    }
    const exposure=1-clamp(Math.abs(sum/size-128)/120);
    const texture=clamp(detail/(size*2*18));
    const delta=n?motion/(size*255):0;
    const cut=delta>.24;
    // Moderate motion helps; a hard cut or camera shake should not win by itself.
    const activity=clamp(delta/.065)*(1-clamp((delta-.13)/.13));
    const quality=clamp(.37*exposure+.31*texture+.32*activity-.45*clipped/size-(cut?.14:0));
    samples.push({time:n/fps,quality,motion:delta,cut});
  }
  return samples;
}
export function chooseVisualWindow(samples:VisualSample[],duration:number,targetSeconds:number):{startSec:number;score:number}|null{
  if(!samples.length||!Number.isFinite(duration)||duration<1||!Number.isFinite(targetSeconds)||targetSeconds<=0)return null;
  const length=Math.min(duration,Math.max(1,targetSeconds));
  const latest=Math.max(0,duration-length);
  const candidates=[0,...samples.filter(s=>s.time>0&&s.time<=latest).map(s=>s.time)];
  let best:{startSec:number;score:number}|null=null;
  for(const start of candidates){
    const window=samples.filter(s=>s.time>=start&&s.time<start+length);
    if(!window.length)continue;
    const mean=window.reduce((sum,s)=>sum+s.quality,0)/window.length;
    const opening=window.slice(0,3).reduce((sum,s)=>sum+s.quality,0)/Math.min(window.length,3);
    const cuts=window.filter(s=>s.cut).length;
    const score=clamp(mean*.8+opening*.2-Math.max(0,cuts-1)*.025);
    if(!best||score>best.score+.005)best={startSec:Math.min(latest,Math.floor(start*10)/10),score};
  }
  return best;
}
