import {describe,it,expect} from 'vitest';
import {normalizeMotionLayers,motionLayerFrame,buildMotionLayerAss,buildMotionLayerTemplate} from '../shared/studioMotionLayers';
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