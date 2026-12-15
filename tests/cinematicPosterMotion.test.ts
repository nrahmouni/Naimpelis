import {describe,it,expect} from 'vitest';
import {posterPointerOffset} from '../src/utils/cinematicPosterMotion';
describe('Cinematic poster motion',()=>{
 it('centers artwork at rest',()=>expect(posterPointerOffset(50,100,100,200)).toEqual({x:0,y:0}));
 it('clamps movement beyond poster bounds',()=>{
  expect(posterPointerOffset(-100,300,100,200)).toEqual({x:3,y:-6});
  expect(posterPointerOffset(300,-100,100,200)).toEqual({x:-3,y:6});
 });
 it('limits movement even on large displays',()=>expect(posterPointerOffset(0,600,400,600)).toEqual({x:8,y:-10}));
 it('handles invalid and zero geometry',()=>{
  expect(posterPointerOffset(NaN,10,100,100)).toEqual({x:0,y:0});
  expect(posterPointerOffset(1,1,0,0)).toEqual({x:0,y:0});
 });
});
