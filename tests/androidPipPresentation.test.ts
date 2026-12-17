import { describe, expect, it } from 'vitest';
import { isCompactAndroidPipViewport } from '../src/components/player/androidPipPresentation';

describe('Android native PiP viewport isolation', () => {
  it('detects compact floating windows without treating normal phones as PiP', () => {
    expect(isCompactAndroidPipViewport(240, 135)).toBe(true);
    expect(isCompactAndroidPipViewport(480, 270)).toBe(true);
    expect(isCompactAndroidPipViewport(360, 800)).toBe(false);
    expect(isCompactAndroidPipViewport(800, 360)).toBe(false);
    expect(isCompactAndroidPipViewport(320, 480)).toBe(false);
    expect(isCompactAndroidPipViewport(0, 0)).toBe(false);
  });
});
