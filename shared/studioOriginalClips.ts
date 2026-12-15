/** Temporary, administrator-owned MP4 upload references. */
export const MAX_ORIGINAL_CLIPS=3;
export const MAX_ORIGINAL_CLIP_BYTES=8*1024*1024;
export type OriginalClip={id:string;startSec:number};
export function parseOriginalClips(value:unknown):OriginalClip[]|null{
  if(value===undefined)return [];
  if(!Array.isArray(value)||value.length>MAX_ORIGINAL_CLIPS)return null;
  const clips:OriginalClip[]=[];
  for(const item of value){
    if(!item||typeof item!=='object')return null;
    const {id,startSec}=item as Record<string,unknown>;
    if(typeof id!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(id)||typeof startSec!=='number'||!Number.isFinite(startSec)||startSec<0||startSec>29||clips.some(c=>c.id===id))return null;
    clips.push({id,startSec});
  }
  return clips;
}
