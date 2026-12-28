import {buildCineStudioV3MinimalExample} from '../shared/cineStudioV3';

// The schema example is intentionally short. Transport tests need a duration-valid draft.
export function durationValidScript(){
 const script=buildCineStudioV3MinimalExample({title:'Prueba',lang:'ES',includeViralClips:false});
 for(const seg of script.parts[0].segments){
 if(seg.type==='narrator')seg.text=Array.from({length:190},(_,i)=>'narración'+i).join(' ');
 }
 return JSON.stringify(script);
}
