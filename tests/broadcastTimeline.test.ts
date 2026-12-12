import { describe, expect, it } from 'vitest';
import { getTimelineBlocks } from '../src/components/catalog/epgTimelineGeometry';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const native = readFileSync(new URL('../public/tv/tv-hub.js', import.meta.url), 'utf8');
const geometry = native.slice(native.indexOf('function tvTimelineBlocks('), native.indexOf('function tvTimelineTrackHtml('));
const getNativeBlocks = runInNewContext(geometry + '\ntvTimelineBlocks;') as (epg: object, start: number, end: number, now: number) => {left: number; width: number; live: boolean}[];
const item = (title: string, startMs: number, stopMs: number) => ({ title, startMs, stopMs });
describe('broadcast timeline', () => {
  it('clips real times, keeps gaps, deduplicates entries and marks live programmes', () => {
    const first = item('First', -20, 20);
    const second = item('Second', 40, 100);
    const programmes = [first, second, first, item('Invalid', 30, 20)];
    const blocks = getTimelineBlocks(programmes, 0, 100, 10);
    expect(blocks.map(({leftPct,widthPct,live}) => ({leftPct,widthPct,live}))).toEqual([
      {leftPct:0,widthPct:20,live:true},{leftPct:40,widthPct:60,live:false}
    ]);
    const tv = getNativeBlocks({now:first,next:second,upcoming:programmes},0,100,10);
    expect(tv.map(({left,width,live}) => ({left,width,live}))).toEqual([{left:0,width:20,live:true},{left:40,width:60,live:false}]);
  });
  it('does not fabricate missing programmes or display intervals outside the window', () => {
    expect(getTimelineBlocks([null,item('Outside',200,300)],0,100,50)).toEqual([]);
    expect(getNativeBlocks({upcoming:[item('Outside',200,300)]},0,100,50)).toEqual([]);
    expect(getTimelineBlocks([item('Bad',20,10)],0,100,50)).toEqual([]);
  });
  it('clips overlapping programmes so their visual blocks never overlap', () => {
    const programs = [item('One',0,60),item('Two',50,110)];
    expect(getTimelineBlocks(programs,0,100,70).map(b=>[b.leftPct,b.widthPct])).toEqual([[0,60],[60,40]]);
  });
});
