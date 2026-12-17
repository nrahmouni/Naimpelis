import { describe, expect, it } from 'vitest';
import { buildCaptionGroups, getCaptionFrame, normalizeCaptionWords, karaokeWordCentiseconds } from '../shared/studioCaptionMotion';
import { normalizeMotionLayers, motionLayerFrame, buildMotionLayerAss, buildMotionLayerTemplate } from '../shared/studioMotionLayers';
import { recapPartWindows, validateRecapPart, compactRecapWindows, recapOutputBudget } from '../server/services/studioNarratedRecap';
import type { CineStudioSceneCandidate, CineStudioSceneClip } from '../shared/cineStudioTypes';
import { buildGeminiManualPrompt, importGeminiManualResponse } from '../shared/studioGeminiManual';
import { editorialCandidates, selectEditorialCandidates, isEditorialSequence, editorialClipDuration } from '../server/services/cineStudioEditorialPlan.ts';
import { scaleSubtitleTiming, findActiveSubtitleText } from '../src/utils/subtitles';

// Previously studioCaptionMotion.test.ts
describe('studioCaptionMotion', () => {
  const words=[{text:'Una',startSec:0.1,endSec:0.3},{text:'escena',startSec:0.35,endSec:0.55},{text:'real',startSec:0.8,endSec:1.05}];
  describe('Studio caption motion',()=>{
   it('normalizes malformed and out-of-order timestamps',()=>{
    expect(normalizeCaptionWords([words[2],words[0],{text:'bad',startSec:2,endSec:1}],1)).toEqual([words[0],{...words[2],endSec:1}]);
   });
   it('never overlaps successive single-word captions',()=>{
    const groups=buildCaptionGroups(words,'single_word_flash');
    expect(groups).toHaveLength(3);
    expect(groups[0].endSec).toBe(words[1].startSec);
    expect(getCaptionFrame(groups,.35)?.group.words[0].text).toBe('escena');
    expect(getCaptionFrame(groups,0)).toBeNull();
   });
   it('uses the real word onset for active karaoke text',()=>{
    const groups=buildCaptionGroups(words,'viral_karaoke');
    expect(getCaptionFrame(groups,.6)?.active).toBe(1);
    expect(getCaptionFrame(groups,.8)?.active).toBe(2);
    expect(karaokeWordCentiseconds(words,1)).toBe(45);
   });
  });
});

// Previously studioMotionLayers.test.ts
describe('studioMotionLayers', () => {
  const title={id:'title',text:'Hola mundo',startSec:1,endSec:3,x:.2,y:.3,endX:.8,endY:.7,fontScale:.04,color:'#FF9900',fade:true};
  describe('Studio motion layers',()=>{
   it('interpolates normalized keyframes and respects visibility',()=>{
    expect(motionLayerFrame(title,0)).toBeNull();
    expect(motionLayerFrame(title,2)).toMatchObject({x:.5,y:.5,opacity:1});
    expect(motionLayerFrame(title,3)).toBeNull();
   });
   it('bounds untrusted layer geometry, count, timeline and removes ASS overrides',()=>{
    const layers=normalizeMotionLayers([{...title,text:'{\\pos(0,0)} Hola',x:500,y:-500,endSec:999,color:'bad'}],4);
    expect(layers[0]).toMatchObject({x:.95,y:.05,endSec:4,color:'#FFFFFF'});
    expect(layers[0].text).not.toMatch(/[{}\\]/);
    expect(normalizeMotionLayers(Array(15).fill(title))).toHaveLength(1);
   });
   it('generates frame-relative movement, color and fade in the ASS export',()=>{
    const ass=buildMotionLayerAss([title],720,1280,4);
    expect(ass).toContain('PlayResX: 720');
    expect(ass).toContain('\\move(144,384,576,896,0,2000)');
    expect(ass).toContain('\\1c&H0099FF&');
    expect(ass).toContain('\\fad(250,250)');
    expect(ass).toContain('0:00:01.00,0:00:03.00');
    expect(buildMotionLayerAss([title],720,1280,.5)).toBe('');
   });
  });
  describe('Motion title recipes',()=>{
   it('creates three distinct editable two-layer recipes with bounded time',()=>{
    for(const type of ['cinematic_title','lower_third','chapter_marker'] as const){
     const layers=buildMotionLayerTemplate(type,2,'example');
     expect(layers).toHaveLength(2);
     expect(new Set(layers.map(l=>l.id)).size).toBe(2);
     expect(layers.every(l=>l.endSec===2)).toBe(true);
     expect(buildMotionLayerAss(layers,720,1280,2)).toContain('Dialogue: 1,');
    }
   });
  });
});

// Previously studioNarratedRecap.test.ts
describe('studioNarratedRecap', () => {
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
});

// Previously studioGeminiManual.test.ts
describe('studioGeminiManual', () => {
  const scene=(id:string,start:number):CineStudioSceneClip=>({id,partIndex:0,actTitle:'Toma',sourceStartSec:start,sourceDurationSec:20,trimInSec:0,trimOutSec:0,speed:1,transition:'cut',narrationText:'',subtitleText:'Diálogo sincronizado de ejemplo',wordTimestamps:[],keepOriginalDialogue:true,originalVolume:1,focalPanRatio:.5,audioPeakScore:.6,sceneSummary:'Toma verificada; narración pendiente.'});
  const project={id:'p1',title:'Material autorizado',partCount:2 as const,spoilerFree:true,scenes:[scene('sc1',30),scene('sc2',90)],viralAudioMode:'guided_narration' as const};
  const answer={projectId:'p1',scenes:[{id:'sc1',narrationText:'El diálogo introduce una pregunta que permite comentar este momento con cautela.',sceneSummary:'Comentario sobre el diálogo'},{id:'sc2',narrationText:'',sceneSummary:''}]};
  describe('Gemini browser manual handoff',()=>{
   it('generates a prompt with exact IDs and excludes internal credentials',()=>{
    const prompt=buildGeminiManualPrompt(project);
    expect(prompt).toContain('"id":"sc1"');expect(prompt).toContain('"startSec":30');expect(prompt).toContain('No inventes');
    expect(prompt).not.toContain('narración pendiente');
   });
   it('imports narration without altering cuts or fabricating missing narration',()=>{
    const result=importGeminiManualResponse(project,JSON.stringify(answer));
    expect(result.imported).toBe(1);expect(result.pending).toBe(1);
    expect(result.scenes[0].sourceStartSec).toBe(30);expect(result.scenes[0].sourceDurationSec).toBe(20);
    expect(result.scenes[0].keepOriginalDialogue).toBe(false);expect(result.scenes[0].subtitleText).toBe(answer.scenes[0].narrationText);
    expect(result.scenes[1]).toEqual(project.scenes[1]);
   });
   it('rejects wrong projects, reordered IDs and incomplete responses',()=>{
    expect(()=>importGeminiManualResponse(project,JSON.stringify({...answer,projectId:'other'}))).toThrow();
    expect(()=>importGeminiManualResponse(project,JSON.stringify({...answer,scenes:[...answer.scenes].reverse()}))).toThrow();
    expect(()=>importGeminiManualResponse(project,JSON.stringify({...answer,scenes:answer.scenes.slice(0,1)}))).toThrow();
   });
  });
});

// Previously cineStudioEditorialPlan.test.ts
describe('cineStudioEditorialPlan', () => {
  function candidate(id: string, startSec: number, real = true): CineStudioSceneCandidate {
   return { id,startSec,durationSec:16,partHint:0,audioPeakScore:.6,motionScore:.5,focalPanRatio:.5,sceneTag:'story_beat',isDarkOrStatic:false,thumbnailDataUrl:real?'data:image/jpeg;base64,fixture':undefined };
  }
  describe('evidence-first CineStudio editing', () => {
   it('rejects missing evidence and duplicate/near-identical samples', () => {
    expect(editorialCandidates([candidate('b',20),candidate('a',1),candidate('a',10),candidate('c',21),candidate('d',40,false)]).map(c=>c.id)).toEqual(['a','b']);
   });
   it('never repeats a candidate to fill a series', () => {
    const pool = editorialCandidates([candidate('a',1),candidate('b',20),candidate('c',40),candidate('d',60)]);
    expect(() => selectEditorialCandidates(pool,5)).toThrow();
    expect(isEditorialSequence(selectEditorialCandidates(pool,3).map(c=>c.id),pool,3)).toBe(true);
    expect(isEditorialSequence(['b','a','c'],pool,3)).toBe(false);
    expect(isEditorialSequence(['a','a','c'],pool,3)).toBe(false);
    expect(isEditorialSequence(['a','b','missing'],pool,3)).toBe(false);
   });
   it('does not overlap adjacent scenes or cross source/spoiler bounds', () => {
    expect(editorialClipDuration(10,30,80,25)).toBe(15);
    expect(editorialClipDuration(70,30,80)).toBe(10);
    expect(() => editorialClipDuration(79,30,80)).toThrow();
   });
  });
});

// Previously subtitleTimingCorrection.test.ts
describe('subtitleTimingCorrection', () => {
  describe('progressive subtitle timing correction',()=>{
    const cues=[{startSec:100,endSec:103,text:'Hello'},{startSec:600,endSec:603,text:'Later'}];
    it('corrects cumulative drift without altering original timestamps',()=>{
      const adjusted=scaleSubtitleTiming(cues,1.04);
      expect(adjusted[1].startSec).toBeCloseTo(624);
      expect(cues[1].startSec).toBe(600);
      expect(findActiveSubtitleText(adjusted,625,0)).toBe('Later');
      expect(findActiveSubtitleText(adjusted,601,0)).toBeNull();
      expect(scaleSubtitleTiming(cues,1)).toBe(cues);
    });
    it('bounds invalid rates and composes with existing offset',()=>{
      expect(scaleSubtitleTiming(cues,NaN)).toBe(cues);
      expect(scaleSubtitleTiming(cues,10)[0].startSec).toBeCloseTo(110);
      expect(findActiveSubtitleText(scaleSubtitleTiming(cues,1.04),626,2)).toBe('Later');
    });
  });
});
