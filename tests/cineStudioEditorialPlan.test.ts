import { describe, expect, it } from 'vitest';
import { editorialCandidates, selectEditorialCandidates, isEditorialSequence, editorialClipDuration } from '../server/services/cineStudioEditorialPlan.ts';
import type { CineStudioSceneCandidate } from '../shared/cineStudioTypes.ts';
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
