import {describe,it,expect} from 'vitest';
import {buildMarketingTrailerPlan,type MarketingShotRecipe} from '../shared/marketingShotcraftEngine';
import {compileFfmpegXfadeChain} from '../shared/motionGraphicsEngine';
const base=buildMarketingTrailerPlan('riffan_apex_launch').shots[0];
describe('Marketing composition',()=>{
 it('preserves shot order, title and audio style while aligning output frames',()=>{
  const plan=buildMarketingTrailerPlan('riffan_apex_launch',{title:'Original promotion',audioBedStyle:'silent',aspectRatio:'9:16',bpm:127,shots:[{...base,id:'a',durationSec:3.1},{...base,id:'b',durationSec:5.5,cameraMotion:'slide_reveal'}]});
  expect(plan.title).toBe('Original promotion');
  expect(plan.audioBedStyle).toBe('silent');
  expect(plan.shots.map(s=>s.id)).toEqual(['a','b']);
  expect(plan.shots[1].cameraMotion).toBe('slide_reveal');
  for(const s of plan.shots)expect(s.durationSec*plan.fps).toBeCloseTo(Math.round(s.durationSec*plan.fps),8);
  const graph=compileFfmpegXfadeChain(plan.shots.map(s=>({...s,transitionDurationSec:.4})));
  expect(plan.totalDurationSec).toBeCloseTo(graph.totalDurationSec,2);
 });
 it('bounds invalid shot values and creates unique identifiers',()=>{
  const bad={...base,id:'repeat',durationSec:NaN,accentHex:'bad',cameraMotion:'bad',transitionOut:'bad'} as unknown as MarketingShotRecipe;
  const plan=buildMarketingTrailerPlan('riffan_apex_launch',{bpm:NaN,shots:Array(10).fill(bad)});
  expect(plan.shots).toHaveLength(8);
  expect(new Set(plan.shots.map(s=>s.id)).size).toBe(8);
  expect(plan.shots.every(s=>Number.isFinite(s.durationSec)&&s.durationSec>=2&&s.durationSec<=8)).toBe(true);
  expect(plan.shots[0]).toMatchObject({accentHex:'#9146FF',cameraMotion:'ken_burns_in',transitionOut:'fade'});
 });
});