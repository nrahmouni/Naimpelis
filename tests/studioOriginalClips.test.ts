import {describe,it,expect} from 'vitest';
import {parseOriginalClips,MAX_ORIGINAL_CLIPS,MAX_ORIGINAL_CLIP_BYTES} from '../shared/studioOriginalClips';
import {parseOriginalRenderInput} from '../shared/studioOriginalRender';
import {storeOriginalClip,readOriginalClip,deleteOriginalClip} from '../server/services/studioOriginalClipStore';
const id='c13c108a-a903-4bf3-a876-9ec25916b18b';
const valid={title:'Prueba de montaje',narration:'Narración original para verificar el montaje de imágenes y vídeos.',language:'es',duration:30,resolution:'preview',theme:'obsidian',rightsConfirmed:true};
describe('Original MP4 clips',()=>{
 it('accepts UUID references and bounded trim starts',()=>{
  expect(parseOriginalClips([{id,startSec:1.2}])).toEqual([{id,startSec:1.2}]);
  for(const bad of [{id,startSec:-1},{id,startSec:30},{id:'../secret',startSec:0},{id,startSec:NaN},{url:'https://example.com',startSec:0}])expect(parseOriginalClips([bad])).toBeNull();
  expect(parseOriginalClips([{id,startSec:0},{id,startSec:1}])).toBeNull();
 });
 it('limits total media and requires rights confirmation',()=>{
  const images=Array(6).fill({base64:'/9j/AAAAAAAAAAAA'});
  expect(parseOriginalRenderInput({...valid,images,clips:[{id,startSec:0}]})).toBeNull();
  expect(parseOriginalRenderInput({...valid,rightsConfirmed:false,clips:[{id,startSec:0}]})).toBeNull();
 });
 it('isolates temporary uploads by owner and removes them safely',()=>{
  const bytes=Buffer.alloc(64);bytes.write('ftyp',4);
  const stored:string[]=[];
  try{
   for(let i=0;i<MAX_ORIGINAL_CLIPS;i++){const ref=storeOriginalClip('test-owner',bytes);expect(ref).toBeTruthy();stored.push(ref!);}
   expect(storeOriginalClip('test-owner',bytes)).toBeNull();
   expect(readOriginalClip('other-owner',stored[0])).toBeNull();
   expect(readOriginalClip('test-owner',stored[0])).toEqual(bytes);
   expect(deleteOriginalClip('other-owner',stored[0])).toBe(false);
   expect(storeOriginalClip('test-owner',Buffer.alloc(64))).toBeNull();
   expect(storeOriginalClip('test-owner',Buffer.alloc(MAX_ORIGINAL_CLIP_BYTES+1))).toBeNull();
  }finally{stored.forEach(ref=>deleteOriginalClip('test-owner',ref));}
  expect(readOriginalClip('test-owner',stored[0])).toBeNull();
 });
});
