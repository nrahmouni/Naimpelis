import { test } from 'vitest';
import assert from 'node:assert/strict';
import { computeCineCardTilt, MAX_CINE_TILT_DEG } from './cineTiltMath';
import {
  buildAmbientTokens,
  fallbackAmbientFromSeed,
  rgbToOklchString,
  setAmbientCacheEntry,
  type AmbientColorTokens,
} from './colorExtractor';
import { createSliceDebouncer } from './indexedDbAdapter';
import {
  buildCineProgressKey,
  clampProgressRatio,
  computeBufferedRatio,
  computeSkipIntroTarget,
  useCineStore,
} from './useCineStore';

test('computeCineCardTilt clamps rotation strictly within ±MAX_CINE_TILT_DEG', () => {
  const topLeft = computeCineCardTilt(0, 0, 200, 300);
  assert.equal(topLeft.rx, MAX_CINE_TILT_DEG);
  assert.equal(topLeft.ry, -MAX_CINE_TILT_DEG);
  assert.equal(topLeft.glareX, 0);
  assert.equal(topLeft.glareY, 0);

  const bottomRight = computeCineCardTilt(200, 300, 200, 300);
  assert.equal(bottomRight.rx, -MAX_CINE_TILT_DEG);
  assert.equal(bottomRight.ry, MAX_CINE_TILT_DEG);
  assert.equal(bottomRight.glareX, 100);
  assert.equal(bottomRight.glareY, 100);

  const center = computeCineCardTilt(100, 150, 200, 300);
  assert.equal(center.rx, 0);
  assert.equal(center.ry, 0);
  assert.equal(center.glareX, 50);
  assert.equal(center.glareY, 50);
});

test('computeCineCardTilt guards invalid dimensions', () => {
  const safe = computeCineCardTilt(NaN, 10, 0, -5);
  assert.deepEqual(safe, { rx: 0, ry: 0, glareX: 50, glareY: 50, tx: 0, ty: 0 });
});

test('rgbToOklchString and buildAmbientTokens produce valid luminous OKLCH tokens', () => {
  const oklch = rgbToOklchString(139, 92, 246);
  assert.match(oklch, /^oklch\(\d+\.\d+ \d+\.\d+ \d+\.\d+\)$/);

  const darkBoosted = buildAmbientTokens([10, 20, 30]);
  const [r, g, b] = darkBoosted.rgb.split(',').map((s) => Number(s.trim()));
  assert.ok(Math.max(r, g, b) >= 140, 'dark posters should be boosted for visible ambient light');

  const brightCapped = buildAmbientTokens([255, 255, 255]);
  const [br, bg, bb] = brightCapped.rgb.split(',').map((s) => Number(s.trim()));
  assert.ok(Math.max(br, bg, bb) <= 215, 'bright posters should be capped for OLED contrast');
});

test('fallbackAmbientFromSeed is deterministic and LRU cache evicts oldest entry', () => {
  const a = fallbackAmbientFromSeed('Inception');
  const b = fallbackAmbientFromSeed('Inception');
  assert.deepEqual(a, b);

  const cache = new Map<string, AmbientColorTokens>();
  setAmbientCacheEntry('k1', a, cache, 2);
  setAmbientCacheEntry('k2', fallbackAmbientFromSeed('Interstellar'), cache, 2);
  setAmbientCacheEntry('k3', fallbackAmbientFromSeed('Dune'), cache, 2);
  assert.equal(cache.has('k1'), false);
  assert.equal(cache.has('k2'), true);
  assert.equal(cache.has('k3'), true);
});

test('createSliceDebouncer coalesces rapid writes into a single latest call', async () => {
  const written: number[] = [];
  const debouncer = createSliceDebouncer<number>((v) => written.push(v), 35);
  debouncer.schedule(1);
  debouncer.schedule(2);
  debouncer.schedule(3);
  assert.equal(written.length, 0);
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(written, [3]);
});

test('useCineStore updates ambient and playerBufferRatio slices without cross-notifying unrelated subscribers', () => {
  let heroNotifications = 0;
  let progressNotifications = 0;
  const unsubHero = useCineStore.subscribe(
    (s) => s.heroPaused,
    () => {
      heroNotifications += 1;
    }
  );
  const unsubProgress = useCineStore.subscribe(
    (s) => s.progressMap,
    () => {
      progressNotifications += 1;
    }
  );
  const tokens = buildAmbientTokens([200, 90, 60]);
  useCineStore.getState().setAmbient(tokens, 'test-poster');
  useCineStore.getState().setPlayerBufferRatio(0.42);
  assert.equal(useCineStore.getState().ambient.rgb, tokens.rgb);
  assert.equal(useCineStore.getState().playerBufferRatio, 0.42);
  assert.equal(heroNotifications, 0, 'unrelated hero subscribers must not fire');
  assert.equal(progressNotifications, 0, 'unrelated progress subscribers must not fire');
  unsubHero();
  unsubProgress();
});

test('clampProgressRatio bounds progress strictly to [0, 1]', () => {
  assert.equal(clampProgressRatio(50, 100), 0.5);
  assert.equal(clampProgressRatio(200, 100), 1);
  assert.equal(clampProgressRatio(-10, 100), 0);
  assert.equal(clampProgressRatio(20, 0), 0);
});

test('computeBufferedRatio resolves active range end and clamps to [0, 1]', () => {
  const ranges = {
    length: 2,
    start: (i: number) => (i === 0 ? 0 : 120),
    end: (i: number) => (i === 0 ? 45 : 180),
  };
  assert.equal(computeBufferedRatio(ranges, 20, 200), 0.225);
  assert.equal(computeBufferedRatio(ranges, 130, 200), 0.9);
  assert.equal(computeBufferedRatio(ranges, 190, 200), 0);
  assert.equal(computeBufferedRatio(null, 10, 200), 0);
});

test('buildCineProgressKey canonicalizes movie and tv keys consistently', () => {
  assert.equal(buildCineProgressKey('tv', 1396, 'fallback-1'), 'tv:1396');
  assert.equal(buildCineProgressKey('movie', '550', 'fallback-2'), 'movie:550');
  assert.equal(buildCineProgressKey(undefined, undefined, 'movidy-test'), 'movidy-test');
  assert.equal(buildCineProgressKey('movie', 0, 'movidy-test'), 'movidy-test');
});

test('computeSkipIntroTarget activates only in series opening window', () => {
  assert.equal(computeSkipIntroTarget(5, 1400, true, false, false), null);
  assert.equal(computeSkipIntroTarget(25, 1400, true, false, false), 105);
  assert.equal(computeSkipIntroTarget(25, 1400, true, false, true), null);
  assert.equal(computeSkipIntroTarget(25, 1400, true, true, false), null);
  assert.equal(computeSkipIntroTarget(25, 1400, false, false, false), null);
  assert.equal(computeSkipIntroTarget(120, 1400, true, false, false), null);
});
