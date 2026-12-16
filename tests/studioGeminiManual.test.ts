import {describe,it,expect} from 'vitest';
import type {CineStudioSceneClip} from '../shared/cineStudioTypes';
import {buildGeminiManualPrompt,importGeminiManualResponse} from '../shared/studioGeminiManual';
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