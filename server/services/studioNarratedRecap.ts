import type {CineStudioSceneCandidate} from '../../shared/cineStudioTypes.ts';
import {editorialCandidates,isEditorialSequence} from './cineStudioEditorialPlan.ts';

export type RecapAct={partIndex:number;actTitle:string;selectedCandidateId:string;narrationText:string;subtitleText:string;sceneSummary:string;keepOriginalDialogue:boolean};

/** Partition real samples into disjoint chronological windows. At most six
 * images per request: up to two alternatives per narrated scene. */
export function recapPartWindows(input:CineStudioSceneCandidate[],parts:number,scenesPerPart:number){
  const pool=editorialCandidates(input).filter(c=>(c.thumbnailDataUrl?.length||0)<500000);
  const count=parts*scenesPerPart;
  if(parts<2||parts>6||scenesPerPart<2||scenesPerPart>3||pool.length<count)throw new Error('No hay suficientes fotogramas reales para narrar todas las partes.');
  return Array.from({length:parts},(_,p)=>Array.from({length:scenesPerPart},(_,i)=>{
    const slot=p*scenesPerPart+i;
    return pool.slice(Math.floor(slot*pool.length/count),Math.floor((slot+1)*pool.length/count))
      .sort((a,b)=>(b.audioPeakScore+b.motionScore)-(a.audioPeakScore+a.motionScore))
      .slice(0,2).sort((a,b)=>a.startSec-b.startSec);
  }));
}
const clean=(value:unknown,max:number)=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,max):'';
export function validateRecapPart(raw:unknown,windows:CineStudioSceneCandidate[][],partIndex:number,mode:'guided_narration'|'interleaved_hybrid'|'original_only'):RecapAct[]|null{
  if(!raw||typeof raw!=='object')return null;
  const parsed=raw as {scenes?:unknown[]};
  if(!Array.isArray(parsed.scenes)||parsed.scenes.length!==windows.length)return null;
  const result:RecapAct[]=[];
  for(let i=0;i<windows.length;i++){
    const sc=parsed.scenes[i] as Record<string,unknown>|null;
    if(!sc||typeof sc!=='object'||typeof sc.selectedCandidateId!=='string'||!windows[i].some(c=>c.id===sc.selectedCandidateId))return null;
    const keepOriginalDialogue=mode==='original_only'||(mode==='interleaved_hybrid'&&i>0&&sc.keepOriginalDialogue===true);
    const narrationText=keepOriginalDialogue?'':clean(sc.narrationText,460);
    const sceneSummary=clean(sc.sceneSummary,220);
    if(!sceneSummary||(!keepOriginalDialogue&&(narrationText.split(/\s+/).length<8||narrationText.split(/\s+/).length>75)))return null;
    result.push({partIndex,actTitle:clean(sc.actTitle,65)||'Parte '+(partIndex+1),selectedCandidateId:sc.selectedCandidateId,narrationText,subtitleText:narrationText,sceneSummary,keepOriginalDialogue});
  }
  if(!isEditorialSequence(result.map(a=>a.selectedCandidateId),windows.flat(),windows.length))return null;
  if(mode==='guided_narration'&&new Set(result.map(a=>a.narrationText.toLowerCase())).size!==result.length)return null;
  return result;
}

/** Accept the occasional fenced JSON response, but never invent a candidate ID. */
export function parseRecapJson(text:string):unknown{
 try{return JSON.parse(text.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,''));}catch{return null;}
}

/** Rank locally before inference: keep one verified frame per slot in fast mode.
 * Quality mode retains two alternatives for the model. Never change chronology. */
export function compactRecapWindows(windows:CineStudioSceneCandidate[][],quality=false,contextScore:(c:CineStudioSceneCandidate)=>number=()=>0){
 return windows.map(choices=>quality?choices.slice(0,2):[...choices].sort((a,b)=>(b.audioPeakScore+b.motionScore+contextScore(b))-(a.audioPeakScore+a.motionScore+contextScore(a))).slice(0,1));
}
export function recapOutputBudget(scenes:number,wordsPerScene:number){
 return Math.max(256,Math.min(1200,Math.ceil(scenes*(wordsPerScene*3+100)+40)));
}

/** Preserve the verified shot and its original audio when narration is unavailable.
 * This is an editable draft, never a fabricated AI narration. */
export function buildVerifiedAudioDraft(candidate:CineStudioSceneCandidate,partIndex:number,slotIndex:number,language:string):RecapAct{
 const seconds=Math.max(0,Math.floor(candidate.startSec));
 const time=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
 const english=language==='English';
 return {partIndex,selectedCandidateId:candidate.id,actTitle:english?'Shot '+(slotIndex+1):'Toma '+(slotIndex+1),narrationText:'',subtitleText:'',sceneSummary:english?'Verified shot at '+time+' · original audio; narration pending.':'Toma verificada en '+time+' · audio original; narración pendiente.',keepOriginalDialogue:true};
}
