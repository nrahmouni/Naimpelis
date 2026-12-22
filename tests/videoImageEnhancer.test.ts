import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  SVG_ENHANCER_FILTER_ID,
  buildNormalizedConvolveKernel,
  getCartoonStrength,
  getDehazeStrength,
  getEnhancerProfileLabel,
  createDefaultImageEnhancerByCategory,
  resolveEffectiveEnhancerParams,
  resolveEffectiveProfile,
  resolveEnhancerCategory,
} from '../src/utils/videoImageEnhancer';
import { useAppStore } from '../src/store/useAppStore';

test('resolveEnhancerCategory separates futbol, tv, and cine accurately', () => {
  assert.equal(
    resolveEnhancerCategory({ isLive: true, hasMatchContext: true, activeWorld: 'futbol' }),
    'futbol'
  );
  assert.equal(
    resolveEnhancerCategory({
      isLive: true,
      hasMatchContext: false,
      activeWorld: 'tv',
      title: 'La 1 HD',
    }),
    'tv'
  );
  assert.equal(
    resolveEnhancerCategory({
      isLive: true,
      hasMatchContext: false,
      activeWorld: 'tv',
      title: 'Real Madrid vs Barcelona · LaLiga',
    }),
    'futbol'
  );
  assert.equal(
    resolveEnhancerCategory({
      isLive: false,
      hasMatchContext: false,
      activeWorld: 'cine',
      title: 'Dune: Parte Dos',
    }),
    'cine'
  );
  for (const sportTitle of [
    'DAZN 1 HD',
    'Movistar LaLiga',
    'Teledeporte',
    'Eurosport 1',
    'GOL PLAY',
    'Esport3',
    'Real Madrid TV',
  ]) {
    assert.equal(
      resolveEnhancerCategory({
        isLive: true,
        hasMatchContext: false,
        activeWorld: 'tv',
        title: sportTitle,
      }),
      'futbol',
      `Expected ${sportTitle} to resolve to futbol`
    );
  }
  for (const generalTitle of ['Antena 3 · TV en Directo', 'laSexta · TV en Directo']) {
    assert.equal(
      resolveEnhancerCategory({
        isLive: true,
        hasMatchContext: false,
        activeWorld: 'tv',
        title: generalTitle,
      }),
      'tv',
      `Expected ${generalTitle} to remain tv`
    );
  }
});

test('resolveEffectiveProfile upgrades auto profile to sd_rescue on low resolution streams', () => {
  assert.equal(resolveEffectiveProfile('auto', 'cine', 480), 'sd_rescue');
  assert.equal(resolveEffectiveProfile('auto', 'futbol', 576), 'sd_rescue');
  assert.equal(resolveEffectiveProfile('auto', 'cine', 1080), 'cinema_hdr');
  assert.equal(resolveEffectiveProfile('auto', 'futbol', 1080), 'sports_hdr');
  assert.equal(resolveEffectiveProfile('cinema_hdr', 'cine', 480), 'cinema_hdr');
});

test('buildNormalizedConvolveKernel always preserves brightness sum = 1', () => {
  for (const strength of [0, 0.25, 0.5, 0.9, 1.35]) {
    const kernel = buildNormalizedConvolveKernel(strength);
    const nums = kernel.split(/\s+/).map(Number);
    assert.equal(nums.length, 9);
    const sum = nums.reduce((acc, v) => acc + v, 0);
    assert.ok(Math.abs(sum - 1) < 0.002, `Expected kernel sum ~1, got ${sum}`);
  }
});

test('resolveEffectiveEnhancerParams scales intensity, protects bounds, and emits SVG + CSS filters', () => {
  const defaults = createDefaultImageEnhancerByCategory();
  assert.equal(defaults.cine.enabled, false);
  assert.equal(defaults.cine.profile, 'auto');
  assert.equal(defaults.tv.enabled, false);
  assert.equal(defaults.futbol.enabled, false);

  const offParams = resolveEffectiveEnhancerParams({
    config: { ...defaults.cine, enabled: false },
    category: 'cine',
  });
  assert.equal(offParams.enabled, false);
  assert.equal(offParams.cssOnlyFilter, 'none');

  const softCine = resolveEffectiveEnhancerParams({
    config: { ...defaults.cine, enabled: true, profile: 'cinema_hdr', intensity: 'soft' },
    category: 'cine',
  });
  const proCine = resolveEffectiveEnhancerParams({
    config: { ...defaults.cine, enabled: true, profile: 'cinema_hdr', intensity: 'pro' },
    category: 'cine',
  });
  const maxCine = resolveEffectiveEnhancerParams({
    config: { ...defaults.cine, enabled: true, profile: 'cinema_hdr', intensity: 'max' },
    category: 'cine',
  });

  assert.ok(softCine.sharpen < proCine.sharpen && proCine.sharpen < maxCine.sharpen);
  assert.ok(softCine.hdrTone < proCine.hdrTone && proCine.hdrTone < maxCine.hdrTone);
  assert.ok(proCine.svgFilterCss.includes(`url(#${SVG_ENHANCER_FILTER_ID})`));
  assert.ok(!proCine.cssOnlyFilter.includes('url('));
  assert.ok(Number.isFinite(maxCine.contrast) && maxCine.contrast <= 1.35);
});

test('useAppStore keeps per-category HDR+ settings isolated and clamps split percentage', () => {
  const store = useAppStore.getState();
  store.setCategoryImageEnhancer('futbol', {
    enabled: true,
    profile: 'sports_hdr',
    intensity: 'max',
    sharpnessOffset: 0.99, // should clamp to 0.35
  });
  store.setCategoryImageEnhancer('cine', {
    enabled: false,
  });

  const next = useAppStore.getState();
  assert.equal(next.imageEnhancerByCategory.futbol.enabled, true);
  assert.equal(next.imageEnhancerByCategory.futbol.profile, 'sports_hdr');
  assert.equal(next.imageEnhancerByCategory.futbol.sharpnessOffset, 0.35);
  assert.equal(next.imageEnhancerByCategory.cine.enabled, false);
  assert.equal(next.imageEnhancerByCategory.tv.enabled, false);
  assert.equal(next.imageEnhancerByCategory.tv.profile, 'auto');

  store.setEnhancerSplitPercent(2);
  assert.equal(useAppStore.getState().enhancerSplitPercent, 8);
  store.setEnhancerSplitPercent(99);
  assert.equal(useAppStore.getState().enhancerSplitPercent, 92);

  store.resetCategoryImageEnhancer('futbol');
  const afterReset = useAppStore.getState().imageEnhancerByCategory.futbol;
  assert.equal(afterReset.enabled, true);
  assert.equal(afterReset.profile, 'sports_hdr');
  assert.equal(afterReset.intensity, 'pro');
  assert.equal(afterReset.sharpnessOffset, 0);
});

test('dehaze is opt-in, strengthens contrast progressively and preserves existing defaults', () => {
  const defaults = createDefaultImageEnhancerByCategory();
  assert.equal(defaults.tv.profile, 'auto');
  assert.equal(resolveEffectiveProfile('dehaze', 'tv', 480), 'dehaze');
  const levels = (['soft', 'pro', 'max'] as const).map(intensity => resolveEffectiveEnhancerParams({
    config: {...defaults.tv, enabled:true, profile:'dehaze', intensity},
    category:'tv',
  }));
  assert.ok(levels[0].contrast < levels[1].contrast && levels[1].contrast < levels[2].contrast);
  assert.ok(levels[1].contrast >= 1.2 && levels[2].contrast <= 1.42);
  assert.ok(getDehazeStrength('soft') < getDehazeStrength('pro') && getDehazeStrength('pro') < getDehazeStrength('max'));
  for(const p of levels){
    assert.equal(p.shadowLift,0);
    assert.ok(p.brightness >= .98 && p.brightness <= 1.05);
    assert.ok(p.cssOnlyFilter.includes('contrast(') && !p.cssOnlyFilter.includes('url('));
  }
  assert.equal(resolveEffectiveEnhancerParams({config:{...defaults.tv,profile:'dehaze',enabled:false},category:'tv'}).cssOnlyFilter,'none');
});

test('cartoon profile is opt-in, localized, scales progressively, and keeps SVG fallback active', () => {
  const defaults = createDefaultImageEnhancerByCategory();
  assert.equal(defaults.futbol.profile, 'sports_hdr');
  assert.equal(resolveEffectiveProfile('cartoon', 'futbol', 1080), 'cartoon');
  assert.equal(getEnhancerProfileLabel('cartoon', 'es'), 'Dibujos');
  assert.equal(getEnhancerProfileLabel('cartoon', 'ca'), 'Dibuixos');
  assert.equal(getEnhancerProfileLabel('cartoon', 'en'), 'Cartoon');

  assert.ok(
    getCartoonStrength('soft') < getCartoonStrength('pro') &&
      getCartoonStrength('pro') < getCartoonStrength('max')
  );
  assert.equal(getCartoonStrength('max'), 1.0);

  const soft = resolveEffectiveEnhancerParams({
    config: { ...defaults.futbol, enabled: true, profile: 'cartoon', intensity: 'soft' },
    category: 'futbol',
  });
  const pro = resolveEffectiveEnhancerParams({
    config: { ...defaults.futbol, enabled: true, profile: 'cartoon', intensity: 'pro' },
    category: 'futbol',
  });
  const max = resolveEffectiveEnhancerParams({
    config: { ...defaults.futbol, enabled: true, profile: 'cartoon', intensity: 'max' },
    category: 'futbol',
  });

  assert.ok(soft.saturation < pro.saturation && pro.saturation < max.saturation);
  assert.ok(max.saturation <= 1.42);
  assert.ok(pro.svgFilterCss.includes(`url(#${SVG_ENHANCER_FILTER_ID})`));
  assert.ok(pro.cssOnlyFilter.includes('saturate(') && !pro.cssOnlyFilter.includes('url('));
  assert.equal(
    resolveEffectiveEnhancerParams({
      config: { ...defaults.futbol, profile: 'cartoon', enabled: false },
      category: 'futbol',
    }).cssOnlyFilter,
    'none'
  );
});
