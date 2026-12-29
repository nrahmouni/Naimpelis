import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  clampPressScale,
  computeRailEdgeState,
  computeRippleGeometry,
  shouldEnablePointerPhysics,
  shouldEnableRippleEffects,
} from '../src/utils/microInteractions';

const ROOT = process.cwd();
const v3Css = fs.readFileSync(path.join(ROOT, 'src/design-system/materialGlassV3.css'), 'utf8');
const mainTsx = fs.readFileSync(path.join(ROOT, 'src/main.tsx'), 'utf8');

describe('Material Glass v3 interaction math', () => {
  it('computes contained ripple geometry and clamps out-of-bounds pointers', () => {
    const rect = { left: 100, top: 50, width: 200, height: 100 };
    expect(computeRippleGeometry(200, 100, rect)).toEqual({ x: 100, y: 50, size: 224 });
    expect(computeRippleGeometry(0, 0, rect)).toEqual({ x: 0, y: 0, size: 448 });
    expect(computeRippleGeometry(400, 300, rect)).toEqual({ x: 200, y: 100, size: 448 });
    expect(computeRippleGeometry(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual({
      x: 0,
      y: 0,
      size: 0,
    });
  });

  it('computes rail edge affordance state', () => {
    expect(computeRailEdgeState(0, 400, 400)).toEqual({
      scrollable: false,
      atStart: true,
      atEnd: true,
    });
    expect(computeRailEdgeState(0, 400, 1200)).toEqual({
      scrollable: true,
      atStart: true,
      atEnd: false,
    });
    expect(computeRailEdgeState(400, 400, 1200)).toEqual({
      scrollable: true,
      atStart: false,
      atEnd: false,
    });
    expect(computeRailEdgeState(800, 400, 1200)).toEqual({
      scrollable: true,
      atStart: false,
      atEnd: true,
    });
  });

  it('clamps press scale into the tactile band', () => {
    expect(clampPressScale(0.975)).toBe(0.975);
    expect(clampPressScale(1.2)).toBe(1);
    expect(clampPressScale(0.4)).toBe(0.96);
    expect(clampPressScale(Number.NaN)).toBe(0.985);
  });

  it('gates ripple and pointer physics by capability environment', () => {
    expect(shouldEnableRippleEffects({})).toBe(true);
    expect(shouldEnableRippleEffects({ reducedMotion: true })).toBe(false);
    expect(shouldEnableRippleEffects({ lite: true })).toBe(false);
    expect(shouldEnableRippleEffects({ reducedTransparency: true })).toBe(false);
    expect(shouldEnableRippleEffects({ saveData: true })).toBe(false);
    expect(shouldEnablePointerPhysics({ coarsePointer: true })).toBe(false);
    expect(shouldEnablePointerPhysics({ videoPlaying: true })).toBe(false);
    expect(shouldEnablePointerPhysics({})).toBe(true);
  });
});

describe('Material Glass v3 CSS contract', () => {
  it('loads after designFixes so it owns the final cascade', () => {
    const v3Index = mainTsx.indexOf('./design-system/materialGlassV3.css');
    const fixesIndex = mainTsx.indexOf('./design-system/designFixes.css');
    expect(fixesIndex).toBeGreaterThan(-1);
    expect(v3Index).toBeGreaterThan(fixesIndex);
  });

  it('declares v3 depth tokens, ripple, hold dial and rail affordance', () => {
    expect(v3Css).toContain('--mg3-edge-top');
    expect(v3Css).toContain('--mg3-hold-progress');
    expect(v3Css).toContain('@keyframes mg3-ripple-bloom');
    expect(v3Css).toContain('@keyframes mg3-hold-fill');
    expect(v3Css).toContain('data-mg-rail-start');
    expect(v3Css).toContain('data-mg-rail-end');
    expect(v3Css).toContain('.mg3-hold-ring');
    expect(v3Css).toContain('.mg3-ripple');
  });

  it('keeps accessibility and performance fallbacks in the final layer', () => {
    expect(v3Css).toContain('prefers-reduced-transparency: reduce');
    expect(v3Css).toContain('prefers-reduced-motion: reduce');
    expect(v3Css).toContain(':root[data-reduced-motion="true"]');
    expect(v3Css).toContain(':root[data-lite="true"]');
    expect(v3Css).toContain('body.rtv-video-playing .rtv-player-control-dock');
    expect(v3Css).toContain(':root[data-theme="light"] .rtv-desktop-rail');
    expect(v3Css).toContain(':root[data-theme="high-contrast"]');
    expect(v3Css).toContain('@media (forced-colors: active)');
  });

  it('wires the new microinteractions without adding heavy backdrop blur', () => {
    expect(v3Css).toContain('.rtv-seek-ripple');
    expect(v3Css).toContain('.rtv-player-toast');
    expect(v3Css).toContain('.rtv-music-play-button::after');
    expect(v3Css).toContain('.rtv-music-play-button[data-playing="true"]::after');
    expect(v3Css).toContain('.rtv-hero-progress-fill');
    expect(v3Css).not.toMatch(/backdrop-filter:\s*blur\(\s*2[4-9]px/);
  });
});
