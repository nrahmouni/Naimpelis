import { describe, expect, it } from 'vitest';
import { estimateConnectionProgress, advanceConnectionProgress } from '../src/components/player/ChannelConnectionProgress';

describe('estimated live connection progress', () => {
  it('advances with time but never claims readiness', () => {
    expect(estimateConnectionProgress(0,'connecting')).toBe(8);
    expect(estimateConnectionProgress(1000,'connecting')).toBeGreaterThan(8);
    expect(estimateConnectionProgress(100000,'connecting')).toBe(94);
  });
  it('reflects the actual pipeline phase without reaching 100', () => {
    expect(estimateConnectionProgress(0,'buffering')).toBe(62);
    expect(estimateConnectionProgress(0,'switching')).toBe(24);
    for (const phase of ['connecting','buffering','switching','recovering','reconnecting'] as const) {
      expect(estimateConnectionProgress(600000,phase)).toBeLessThan(100);
    }
  });
});
