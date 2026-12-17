import { describe,it,expect } from 'vitest';
import { classifyLiveFramePixels } from '../src/components/player/hlsHealthWatchdog';
function pixels(rgb:number[],n=576) { const result=new Uint8ClampedArray(n*4); for(let i=0;i<n;i++)result.set([...rgb,255],i*4);return result; }
describe('live rendered picture validation',()=>{
  it('detects the decoder green signature',()=>expect(classifyLiveFramePixels(pixels([0,82,0]))).toEqual({corrupt:true,reason:'green_frame'}));
  it('does not reject bright green pitches or ordinary saturated scenes',()=>{
    expect(classifyLiveFramePixels(pixels([42,145,35])).corrupt).toBe(false);
    expect(classifyLiveFramePixels(pixels([0,215,0])).corrupt).toBe(false);
    expect(classifyLiveFramePixels(pixels([12,12,12])).corrupt).toBe(false);
  });
  it('rejects a uniform grey decoder output',()=>expect(classifyLiveFramePixels(pixels([128,128,128])).corrupt).toBe(true));
  it('does not reject a varied scene',()=>{
    const sample=pixels([0,82,0]); for(let i=0;i<sample.length/2;i+=4)sample.set([143,150,80,255],i);
    expect(classifyLiveFramePixels(sample).corrupt).toBe(false);
  });
});
