import {describe,it,expect} from 'vitest';
import {parseOriginalImages,planOriginalVisuals,MAX_ORIGINAL_IMAGES,MAX_ORIGINAL_IMAGE_BYTES} from '../shared/studioOriginalVisuals';
describe('Original Studio visual montage',()=>{
  it('covers the entire narration with ordered, contiguous shots',()=>{
    const beats=planOriginalVisuals(6,30,[4.9,10.2,15,20.4,25.1]);
    expect(beats).toHaveLength(6);
    expect(beats[0].start).toBe(0);
    expect(beats[0].end).toBe(4.9);
    expect(beats[5].end).toBe(30);
    beats.forEach((b,i)=>{expect(b.imageIndex).toBe(i);expect(b.end-b.start).toBeGreaterThanOrEqual(1.5);if(i)expect(b.start).toBe(beats[i-1].end);});
  });
  it('avoids excessive cuts for very short narration',()=>{
    expect(planOriginalVisuals(6,3)).toHaveLength(2);
    expect(planOriginalVisuals(6,0)).toEqual([]);
  });
  it('rejects remote URLs, excessive counts and oversized image data',()=>{
    expect(parseOriginalImages(undefined)).toEqual([]);
    expect(parseOriginalImages([{url:'https://example.com/image.jpg'}])).toBeNull();
    expect(parseOriginalImages([{base64:'a'.repeat(16)}])).toBeNull();
    expect(parseOriginalImages(Array(MAX_ORIGINAL_IMAGES+1).fill({base64:'/9j/AAAAAAAAAAAA'}))).toBeNull();
    expect(parseOriginalImages([{base64:'/9j/'+'A'.repeat(Math.ceil(MAX_ORIGINAL_IMAGE_BYTES/3)*4)}])).toBeNull();
  });
});
