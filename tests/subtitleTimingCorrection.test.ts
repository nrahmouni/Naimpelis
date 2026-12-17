import { describe, expect, it } from 'vitest';
import { scaleSubtitleTiming, findActiveSubtitleText } from '../src/utils/subtitles';

// Previously subtitleTimingCorrection.test.ts
describe('subtitleTimingCorrection', () => {
  describe('progressive subtitle timing correction',()=>{
    const cues=[{startSec:100,endSec:103,text:'Hello'},{startSec:600,endSec:603,text:'Later'}];
    it('corrects cumulative drift without altering original timestamps',()=>{
      const adjusted=scaleSubtitleTiming(cues,1.04);
      expect(adjusted[1].startSec).toBeCloseTo(624);
      expect(cues[1].startSec).toBe(600);
      expect(findActiveSubtitleText(adjusted,625,0)).toBe('Later');
      expect(findActiveSubtitleText(adjusted,601,0)).toBeNull();
      expect(scaleSubtitleTiming(cues,1)).toBe(cues);
    });
    it('bounds invalid rates and composes with existing offset',()=>{
      expect(scaleSubtitleTiming(cues,NaN)).toBe(cues);
      expect(scaleSubtitleTiming(cues,10)[0].startSec).toBeCloseTo(110);
      expect(findActiveSubtitleText(scaleSubtitleTiming(cues,1.04),626,2)).toBe('Later');
    });
  });
});
