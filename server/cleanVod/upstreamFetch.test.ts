import { describe, it, expect, beforeEach } from 'vitest';
import {
  clearCleanVodStealthHostsForTest,
  markCleanVodHostNeedsStealth,
  shouldUseCleanVodStealth,
} from './upstreamFetch.ts';

describe('Clean VOD stealthHttpClient integration', () => {
  beforeEach(() => {
    clearCleanVodStealthHostsForTest();
  });

  it('enables stealthHttpClient automatically for throttled/WAF VOD hosts', () => {
    expect(
      shouldUseCleanVodStealth('https://s14-s1001604.97bf1.com/hls/abc/seg_001.css')
    ).toBe(true);
    expect(shouldUseCleanVodStealth('https://vidaraa.cc/hls/master.m3u8')).toBe(true);
    expect(shouldUseCleanVodStealth('https://fastream.to/hls/index.m3u8')).toBe(true);
    expect(shouldUseCleanVodStealth('http://s14-s1001604.97bf1.com/hls/abc/seg_001.css')).toBe(false);
  });

  it('escalates any HTTPS host permanently (30m TTL) after markCleanVodHostNeedsStealth', () => {
    const customUrl = 'https://cdn-custom.example.com/hls/seg_001.ts';
    expect(shouldUseCleanVodStealth(customUrl)).toBe(false);
    markCleanVodHostNeedsStealth(customUrl);
    expect(shouldUseCleanVodStealth(customUrl)).toBe(true);
  });
});
