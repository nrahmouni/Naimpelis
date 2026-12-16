import {describe,it,expect} from 'vitest';
import {buildCaptionGroups,getCaptionFrame,normalizeCaptionWords,karaokeWordCentiseconds} from '../shared/studioCaptionMotion';
const words=[{text:'Una',startSec:0.1,endSec:0.3},{text:'escena',startSec:0.35,endSec:0.55},{text:'real',startSec:0.8,endSec:1.05}];
describe('Studio caption motion',()=>{
 it('normalizes malformed and out-of-order timestamps',()=>{
  expect(normalizeCaptionWords([words[2],words[0],{text:'bad',startSec:2,endSec:1}],1)).toEqual([words[0],{...words[2],endSec:1}]);
 });
 it('never overlaps successive single-word captions',()=>{
  const groups=buildCaptionGroups(words,'single_word_flash');
  expect(groups).toHaveLength(3);
  expect(groups[0].endSec).toBe(words[1].startSec);
  expect(getCaptionFrame(groups,.35)?.group.words[0].text).toBe('escena');
  expect(getCaptionFrame(groups,0)).toBeNull();
 });
 it('uses the real word onset for active karaoke text',()=>{
  const groups=buildCaptionGroups(words,'viral_karaoke');
  expect(getCaptionFrame(groups,.6)?.active).toBe(1);
  expect(getCaptionFrame(groups,.8)?.active).toBe(2);
  expect(karaokeWordCentiseconds(words,1)).toBe(45);
 });
});
