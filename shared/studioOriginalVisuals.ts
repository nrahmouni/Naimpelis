/** Original Studio visual assets: bounded local images, no external URL fetching. */
export const MAX_ORIGINAL_IMAGES=6;
export const MAX_ORIGINAL_IMAGE_BYTES=180000;
export type OriginalImage={base64:string};
export type OriginalVisualBeat={imageIndex:number;start:number;end:number};
export function parseOriginalImages(value:unknown):OriginalImage[]|null{
  if(value===undefined)return [];
  if(!Array.isArray(value)||value.length>MAX_ORIGINAL_IMAGES)return null;
  const images:OriginalImage[]=[];
  for(const image of value){
    const base64=image&&typeof image==='object'?(image as Record<string,unknown>).base64:undefined;
    if(typeof base64!=='string'||base64.length<16||base64.length>Math.ceil(MAX_ORIGINAL_IMAGE_BYTES/3)*4||base64.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)||!base64.startsWith('/9j/'))return null;
    images.push({base64});
  }
  return images;
}
/** Spread visuals across spoken time, preferring nearby sentence/phrase endings. */
export function planOriginalVisuals(count:number,duration:number,phraseEnds:number[]=[]):OriginalVisualBeat[]{
  if(!Number.isInteger(count)||count<1||count>MAX_ORIGINAL_IMAGES||!Number.isFinite(duration)||duration<=0)return [];
  const n=Math.min(count,Math.max(1,Math.floor(duration/1.5)));
  const cuts=[0];
  const ideal=duration/n;
  for(let i=1;i<n;i++){
    const target=ideal*i;
    const min=cuts[i-1]+Math.min(1.5,ideal),max=duration-(n-i)*Math.min(1.5,ideal);
    const candidates=phraseEnds.filter(t=>Number.isFinite(t)&&t>=min&&t<=max&&Math.abs(t-target)<=Math.min(1.4,ideal*.3));
    const closest=candidates.sort((a,b)=>Math.abs(a-target)-Math.abs(b-target))[0];
    cuts.push(Math.max(min,Math.min(max,closest??target)));
  }
  cuts.push(duration);
  return cuts.slice(0,-1).map((start,imageIndex)=>({imageIndex,start,end:cuts[imageIndex+1]}));
}
