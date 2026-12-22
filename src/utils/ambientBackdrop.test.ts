import { describe, expect, it } from 'vitest';
import {
  fallbackAmbientRgbFromSeed,
  formatAmbientRgba,
  hexToAmbientRgba,
  normalizeForOledAmbient,
  resolveWorldAmbientRgb,
} from './ambientBackdrop';

describe('ambientBackdrop engine', () => {
  it('returns deterministic fallback colors for the same title seed', () => {
    const first = fallbackAmbientRgbFromSeed('Interstellar');
    const second = fallbackAmbientRgbFromSeed('Interstellar');
    expect(first).toEqual(second);
    expect(first.r).toBeGreaterThanOrEqual(0);
    expect(first.r).toBeLessThanOrEqual(255);
  });

  it('normalizes extreme dark or bright colors to OLED-friendly luminance', () => {
    const dark = normalizeForOledAmbient({ r: 5, g: 5, b: 10 });
    const bright = normalizeForOledAmbient({ r: 252, g: 250, b: 248 });
    expect(Math.max(dark.r, dark.g, dark.b)).toBeGreaterThan(60);
    expect(Math.min(bright.r, bright.g, bright.b)).toBeLessThan(190);
  });

  it('formats rgba values cleanly with clamped alpha', () => {
    expect(formatAmbientRgba({ r: 10, g: 20, b: 30 }, 0.5)).toBe('rgba(10, 20, 30, 0.500)');
    expect(formatAmbientRgba({ r: 10, g: 20, b: 30 }, 2)).toBe('rgba(10, 20, 30, 1.000)');
    expect(formatAmbientRgba({ r: 10, g: 20, b: 30 }, -1)).toBe('rgba(10, 20, 30, 0.000)');
  });

  it('parses valid hex colors and resolves world ambient RGBs', () => {
    expect(hexToAmbientRgba('#9146ff', 0.2)).toBe('rgba(145, 70, 255, 0.20)');
    expect(hexToAmbientRgba('invalid')).toBeNull();
    expect(resolveWorldAmbientRgb('futbol')).toEqual({ r: 16, g: 185, b: 129 });
    expect(resolveWorldAmbientRgb('unknown-world')).toEqual(resolveWorldAmbientRgb('entry'));
  });
});
