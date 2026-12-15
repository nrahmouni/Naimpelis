import {describe,it,expect} from 'vitest';
import {scoreVisualFrames,chooseVisualWindow,SAMPLE_WIDTH,SAMPLE_HEIGHT,SAMPLE_FPS} from '../shared/studioVisualRanking';
import {parseOriginalRenderInput} from '../shared/studioOriginalRender';

describe('Studio automatic visual selection',()=>{
  it('prefers a detailed, exposed shot over an opening black screen',()=>{
    const size=SAMPLE_WIDTH*SAMPLE_HEIGHT;
    const bytes=new Uint8Array(size*27);
    for(let n=9;n<27;n++)for(let y=0;y<SAMPLE_HEIGHT;y++)for(let x=0;x<SAMPLE_WIDTH;x++){
      bytes[n*size+y*SAMPLE_WIDTH+x]=((Math.floor((x+n)/5)+Math.floor(y/5))%2)?85:165;
    }
    const scored=scoreVisualFrames(bytes);
    expect(scored).toHaveLength(27);
    expect(scored[0].quality).toBeLessThan(scored[15].quality);
    expect(scored[9].cut).toBe(true);
    const choice=chooseVisualWindow(scored,9,3)!;
    expect(choice.startSec).toBeGreaterThanOrEqual(3);
    expect(choice.startSec).toBeLessThanOrEqual(6);
    expect(choice.score).toBeGreaterThan(0);
  });
  it('keeps the selected window inside the clip and handles empty data',()=>{
    const frame=new Uint8Array(SAMPLE_WIDTH*SAMPLE_HEIGHT*6).fill(128);
    const scored=scoreVisualFrames(frame);
    expect(scored[1].time).toBe(1/SAMPLE_FPS);
    expect(chooseVisualWindow(scored,2,10)?.startSec).toBe(0);
    expect(chooseVisualWindow([],2,1)).toBeNull();
    expect(scoreVisualFrames(new Uint8Array(0))).toEqual([]);
  });
  it('preserves manual mode for existing clients and accepts only explicit boolean flags',()=>{
    const input={title:'Prueba',narration:'Un texto original para probar el modo de selección.',language:'es',duration:30,resolution:'preview',theme:'obsidian',rightsConfirmed:true};
    expect(parseOriginalRenderInput(input)?.autoSelect).toBe(false);
    expect(parseOriginalRenderInput({...input,autoSelect:true})?.autoSelect).toBe(true);
    expect(parseOriginalRenderInput({...input,autoSelect:'yes'})).toBeNull();
  });
});
