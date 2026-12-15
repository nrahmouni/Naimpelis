import {randomUUID} from 'node:crypto';
import {MAX_ORIGINAL_CLIPS,MAX_ORIGINAL_CLIP_BYTES} from '../../shared/studioOriginalClips.ts';
type Upload={owner:string;bytes:Buffer;expires:number};
const uploads=new Map<string,Upload>();
const TTL=30*60_000;
function prune(){for(const [id,u] of uploads)if(u.expires<=Date.now())uploads.delete(id);}
const timer=setInterval(prune,60000);timer.unref();
export function storeOriginalClip(owner:string,bytes:Buffer){
  prune();
  if(!Buffer.isBuffer(bytes)||bytes.length<32||bytes.length>MAX_ORIGINAL_CLIP_BYTES||bytes.toString('ascii',4,8)!=='ftyp')return null;
  if([...uploads.values()].filter(u=>u.owner===owner).length>=MAX_ORIGINAL_CLIPS||uploads.size>=MAX_ORIGINAL_CLIPS*2)return null;
  const id=randomUUID();uploads.set(id,{owner,bytes,expires:Date.now()+TTL});return id;
}
export function readOriginalClip(owner:string,id:string){
  prune();const u=uploads.get(id);return u?.owner===owner?u.bytes:null;
}
export function deleteOriginalClip(owner:string,id:string){
  if(uploads.get(id)?.owner!==owner)return false;
  return uploads.delete(id);
}
