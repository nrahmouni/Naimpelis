/** Portable motion layer model: normalized coordinates, seconds on the output clip clock. */
export interface StudioMotionLayer {
 id:string;
 text:string;
 startSec:number;
 endSec:number;
 x:number;
 y:number;
 endX:number;
 endY:number;
 fontScale:number;
 color:string;
 fade:boolean;
}
const finite=(v:unknown,fallback:number)=>typeof v==='number'&&Number.isFinite(v)?v:fallback;
const clamp=(v:unknown,min:number,max:number,fallback:number)=>Math.max(min,Math.min(max,finite(v,fallback)));
export function normalizeMotionLayers(input:unknown,duration=90):StudioMotionLayer[]{
 if(!Array.isArray(input))return [];
 const limit=clamp(duration,0,90,90);
 const used=new Set<string>();
 const out:StudioMotionLayer[]=[];
 for(const raw of input.slice(0,8)){
  if(!raw||typeof raw!=='object')continue;
  const text=typeof raw.text==='string'?raw.text.replace(/[\u0000-\u001f\u007f\\{}]/g,' ').replace(/\s+/g,' ').trim().slice(0,100):'';
  if(!text)continue;
  const id=typeof raw.id==='string'&&/^[a-zA-Z0-9_-]{1,60}$/.test(raw.id)?raw.id:'layer_'+out.length;
  if(used.has(id))continue;
  const startSec=clamp(raw.startSec,0,limit,0);
  const endSec=clamp(raw.endSec,0,limit,Math.min(3,limit));
  if(endSec-startSec<.1)continue;
  const x=clamp(raw.x,.05,.95,.5),y=clamp(raw.y,.05,.95,.25);
  used.add(id);
  out.push({id,text,startSec,endSec,x,y,endX:clamp(raw.endX,.05,.95,x),endY:clamp(raw.endY,.05,.95,y),fontScale:clamp(raw.fontScale,.015,.075,.04),color:typeof raw.color==='string'&&/^#[a-fA-F0-9]{6}$/.test(raw.color)?raw.color.toUpperCase():'#FFFFFF',fade:raw.fade===true});
 }
 return out;
}
export function motionLayerFrame(layer:StudioMotionLayer,time:number){
 if(!Number.isFinite(time)||time<layer.startSec||time>=layer.endSec)return null;
 const elapsed=time-layer.startSec,duration=layer.endSec-layer.startSec;
 const p=Math.min(1,Math.max(0,elapsed/duration));
 const fadeDuration=Math.min(.25,duration/2);
 return {x:layer.x+(layer.endX-layer.x)*p,y:layer.y+(layer.endY-layer.y)*p,opacity:layer.fade?Math.min(1,elapsed/fadeDuration,(duration-elapsed)/fadeDuration):1};
}
function assTime(sec:number){
 const cs=Math.max(0,Math.round(sec*100));
 return Math.floor(cs/360000)+':'+String(Math.floor(cs/6000)%60).padStart(2,'0')+':'+String(Math.floor(cs/100)%60).padStart(2,'0')+'.'+String(cs%100).padStart(2,'0');
}
function assColor(hex:string){return '&H'+hex.slice(5,7)+hex.slice(3,5)+hex.slice(1,3)+'&';}
/** Dedicated ASS overlay file; text is sanitized, no arbitrary ASS overrides accepted. */
export function buildMotionLayerAss(input:unknown,width:number,height:number,duration:number):string{
 const layers=normalizeMotionLayers(input,duration);
 if(!layers.length)return '';
 const w=Math.max(1,Math.round(width)),h=Math.max(1,Math.round(height));
 const header=['[Script Info]','ScriptType: v4.00+','WrapStyle: 2','ScaledBorderAndShadow: yes','PlayResX: '+w,'PlayResY: '+h,'','[V4+ Styles]','Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding','Style: Overlay,DejaVu Sans,40,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,2,1,5,0,0,0,1','','[Events]','Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'];
 const events=layers.map((l,i)=>{
  const ms=Math.round((l.endSec-l.startSec)*1000),fade=Math.round(Math.min(250,ms/2));
  const xy=[l.x*w,l.y*h,l.endX*w,l.endY*h].map(Math.round);
  const pos=l.x===l.endX&&l.y===l.endY?'\\pos('+xy.slice(0,2).join(',')+')':'\\move('+xy.join(',')+',0,'+ms+')';
  const tags='{\\an5\\fs'+Math.max(10,Math.round(h*l.fontScale))+'\\1c'+assColor(l.color)+pos+(l.fade?'\\fad('+fade+','+fade+')':'')+'}';
  return 'Dialogue: '+i+','+assTime(l.startSec)+','+assTime(l.endSec)+',Overlay,,0,0,0,,'+tags+l.text;
 });
 return [...header,...events,''].join('\n');
}

export type StudioLayerTemplate='cinematic_title'|'lower_third'|'chapter_marker';
/** Original text motion recipes for the editable layer system. */
export function buildMotionLayerTemplate(template:StudioLayerTemplate,duration:number,seed:string):StudioMotionLayer[]{
 const end=Math.min(4,Math.max(0,duration));
 const base={startSec:0,endSec:end,x:.5,y:.25,endX:.5,endY:.25,fontScale:.04,color:'#FFFFFF',fade:true};
 const rows=template==='lower_third'?
 [{...base,id:seed+'_1',text:'TÍTULO',x:.38,endX:.38,y:.73,endY:.73,fontScale:.045},{...base,id:seed+'_2',text:'Descripción breve',x:.38,endX:.38,y:.79,endY:.79,fontScale:.026,color:'#C4B5FD'}]:
 template==='chapter_marker'?
 [{...base,id:seed+'_1',text:'CAPÍTULO 01',y:.17,endY:.13,fontScale:.027,color:'#C4B5FD'},{...base,id:seed+'_2',text:'El comienzo',y:.24,endY:.21,fontScale:.05}]:
 [{...base,id:seed+'_1',text:'UNA HISTORIA',y:.31,endY:.28,fontScale:.035,color:'#C4B5FD'},{...base,id:seed+'_2',text:'Título principal',y:.39,endY:.36,fontScale:.055}];
 return normalizeMotionLayers(rows,duration);
}
