import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  clampStaggerIndex,
  computeMagneticOffset,
  computeScrollProgress,
  computeTiltAngles,
} from '../src/utils/motionFlowEngine.ts';

test('computeMagneticOffset centers at zero and clamps to maxPx', () => {
  const rect = { left: 100, top: 50, width: 200, height: 100 };
  assert.deepEqual(computeMagneticOffset(200, 100, rect, 4), { x: 0, y: 0 });
  assert.deepEqual(computeMagneticOffset(300, 150, rect, 4), { x: 4, y: 4 });
  assert.deepEqual(computeMagneticOffset(0, 0, rect, 4), { x: -4, y: -4 });
  assert.deepEqual(computeMagneticOffset(150, 75, { left: 0, top: 0, width: 0, height: 0 }, 4), {
    x: 0,
    y: 0,
  });
});

test('computeTiltAngles tilts inversely on Y and clamps safely', () => {
  const rect = { left: 0, top: 0, width: 100, height: 100 };
  assert.deepEqual(computeTiltAngles(50, 50, rect, 3), { rx: 0, ry: 0 });
  assert.deepEqual(computeTiltAngles(100, 0, rect, 3), { rx: 3, ry: 3 });
  assert.deepEqual(computeTiltAngles(0, 100, rect, 3), { rx: -3, ry: -3 });
});

test('clampStaggerIndex caps stagger delays cleanly', () => {
  assert.equal(clampStaggerIndex(-2), 0);
  assert.equal(clampStaggerIndex(3.8), 3);
  assert.equal(clampStaggerIndex(40, 6), 6);
  assert.equal(clampStaggerIndex(Number.NaN), 0);
});

test('computeScrollProgress returns bounded 0..1 progress', () => {
  assert.equal(computeScrollProgress(0, 1000, 500), 0);
  assert.equal(computeScrollProgress(250, 1000, 500), 0.5);
  assert.equal(computeScrollProgress(900, 1000, 500), 1);
  assert.equal(computeScrollProgress(100, 400, 500), 0);
});

test('motionFlow100.css defines and actively wires all 100 distinct animations', () => {
  const cssPath = path.resolve(process.cwd(), 'src/design-system/motionFlow100.css');
  const css = fs.readFileSync(cssPath, 'utf8');

  const declared = new Set<string>();
  for (const match of css.matchAll(/@keyframes\s+(mf-\d{2,3}-[a-z0-9-]+)/g)) {
    declared.add(match[1]);
  }
  assert.equal(declared.size, 100, `Expected 100 keyframes, found ${declared.size}`);

  // Strip @keyframes definitions and verify every single one of the 100 is referenced in live rules
  const withoutKeyframes = css.replace(/@keyframes\s+mf-\d{2,3}-[a-z0-9-]+\s*\{[^}]*(?:\{[^}]*\}[^}]*)*\}/g, '');
  const missing: string[] = [];
  for (const name of declared) {
    if (!withoutKeyframes.includes(name)) {
      missing.push(name);
    }
  }
  assert.deepEqual(missing, [], `Unwired keyframes: ${missing.join(', ')}`);
});
