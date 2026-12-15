import {describe,it,expect} from 'vitest';
import {parseOriginalRenderInput,originalDimensions,originalVoice} from '../shared/studioOriginalRender';
const valid={title:'Cómo se rueda una escena',narration:'Un texto original de ejemplo para probar el render de narración.',language:'es',duration:60,resolution:'preview',theme:'obsidian',rightsConfirmed:true};
describe('Original MP4 production',()=>{
 it('accepts a bounded original narration and uses 9:16 dimensions',()=>{
  expect(parseOriginalRenderInput(valid)?.narration).toBe(valid.narration);
  expect(originalDimensions('preview')).toEqual({width:540,height:960});
  expect(originalDimensions('full')).toEqual({width:1080,height:1920});
 });
 it('requires explicit rights and rejects arbitrary rendering options',()=>{
  for(const patch of [{rightsConfirmed:false},{duration:600},{theme:'custom'},{resolution:'8k'},{language:'xx'},{title:''},{narration:'a'},{narration:'a '.repeat(231)}])expect(parseOriginalRenderInput({...valid,...patch})).toBeNull();
 });
 it('never forwards arbitrary media paths, filter expressions or voices',()=>{
  const parsed=parseOriginalRenderInput({...valid,sourceUrl:'https://example.com',filters:'evil',voiceId:'external'});
  expect(parsed).not.toHaveProperty('sourceUrl');
  expect(parsed).not.toHaveProperty('filters');
  expect(parsed).not.toHaveProperty('voiceId');
  expect(originalVoice('ca')).toBe('ca-ES-EnricNeural');
 });
});
