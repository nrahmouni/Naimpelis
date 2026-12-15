import {describe,it,expect} from 'vitest';
import {recapPartWindows,validateRecapPart,compactRecapWindows,recapOutputBudget} from '../server/services/studioNarratedRecap';
import type {CineStudioSceneCandidate} from '../shared/cineStudioTypes';
const candidates:CineStudioSceneCandidate[]=Array.from({length:18},(_,i)=>({id:'c'+i,startSec:20+i*40,durationSec:16,partHint:0,audioPeakScore:.6,motionScore:.5,focalPanRatio:.5,sceneTag:'story_beat',isDarkOrStatic:false,thumbnailDataUrl:'data:image/jpeg;base64,AAAA'}));
const sample=(windows:CineStudioSceneCandidate[][])=>({scenes:windows.map((w,i)=>({selectedCandidateId:w[0].id,actTitle:'Observación '+i,narrationText:'El encuadre de esta toma '+i+' muestra un contraste visual que merece atención.',sceneSummary:'Composición y contraste '+i,keepOriginalDialogue:true}))});
describe('Narrated film parts',()=>{
 it('supports six parts and eighteen unique scenes without exceeding six images per request',()=>{
  const parts=recapPartWindows(candidates,6,3);
  expect(parts).toHaveLength(6);
  const selected=parts.flatMap((p,i)=>validateRecapPart(sample(p),p,i,'guided_narration')!);
  expect(selected).toHaveLength(18);
  expect(new Set(selected.map(s=>s.selectedCandidateId)).size).toBe(18);
  expect(selected.every(s=>!s.keepOriginalDialogue&&s.narrationText.length>0)).toBe(true);
  for(const p of parts)expect(p.flat().length).toBeLessThanOrEqual(6);
 });
 it('offers alternate verified shots without overlapping windows',()=>{
  const p=recapPartWindows(candidates,3,3);
  expect(p.every(w=>w.flat().length===6)).toBe(true);
  expect(new Set(p.flat(2).map(c=>c.id)).size).toBe(18);
 });
 it('rejects invented or misplaced scenes, missing narration and unverified inputs',()=>{
  const p=recapPartWindows(candidates,3,3)[0];
  const invalid=sample(p);invalid.scenes[0].selectedCandidateId='invented';
  expect(validateRecapPart(invalid,p,0,'guided_narration')).toBeNull();
  const wrong=sample(p);wrong.scenes[0].selectedCandidateId=p[1][0].id;
  expect(validateRecapPart(wrong,p,0,'guided_narration')).toBeNull();
  const empty=sample(p);empty.scenes[0].narrationText='';
  expect(validateRecapPart(empty,p,0,'guided_narration')).toBeNull();
  expect(()=>recapPartWindows(candidates.map(c=>({...c,thumbnailDataUrl:undefined})),3,3)).toThrow();
 });
 it('always narrates the opening even in hybrid mode',()=>{
  const p=recapPartWindows(candidates,3,3)[0],acts=validateRecapPart(sample(p),p,0,'interleaved_hybrid')!;
  expect(acts[0].keepOriginalDialogue).toBe(false);expect(acts[1].narrationText).toBe('');
 });
});

describe('Fast recap input budget',()=>{
 it('reduces six frames to three distinct real frames without changing slot order',()=>{
  const windows=recapPartWindows(candidates,3,3)[0];
  const fast=compactRecapWindows(windows);
  expect(fast.flat()).toHaveLength(3);
  expect(compactRecapWindows(windows,true).flat()).toHaveLength(6);
  expect(fast.every((w,i)=>windows[i].some(c=>c.id===w[0].id))).toBe(true);
  expect(validateRecapPart(sample(fast),fast,0,'guided_narration')).toHaveLength(3);
 });
 it('keeps the generation budget bounded and scales it with narration length',()=>{
  expect(recapOutputBudget(2,15)).toBeLessThan(recapOutputBudget(3,65));
  expect(recapOutputBudget(3,65)).toBeLessThanOrEqual(1200);
  expect(recapOutputBudget(1,10)).toBeGreaterThanOrEqual(256);
 });
});
