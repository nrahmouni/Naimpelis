import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFullscreenStageGeometry,
  isAppleSafariEngine,
  isIosOrIpadOsUserAgent,
  isPhonePortraitDimensions,
} from '../src/utils/appleSafari';

describe('Apple / Safari device detection', () => {
  it('detects iPhone, iPad, iPadOS desktop-UA, and iOS Chrome', () => {
    const iphoneSafariUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1';
    const iphoneChromeUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/133.0.0.0 Mobile/15E148 Safari/604.1';
    const ipadDesktopUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Safari/605.1.15';
    const macChromeUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';

    assert.equal(isIosOrIpadOsUserAgent(iphoneSafariUa, 5), true);
    assert.equal(isIosOrIpadOsUserAgent(iphoneChromeUa, 5), true);
    assert.equal(isIosOrIpadOsUserAgent(ipadDesktopUa, 5), true);
    assert.equal(isIosOrIpadOsUserAgent(ipadDesktopUa, 0), false);

    assert.equal(isAppleSafariEngine(iphoneSafariUa, 5), true);
    assert.equal(isAppleSafariEngine(iphoneChromeUa, 5), true);
    assert.equal(isAppleSafariEngine(ipadDesktopUa, 0), true);
    assert.equal(isAppleSafariEngine(macChromeUa, 0), false);
  });

  it('auto-rotates only on portrait phone viewports (< 640px min dimension)', () => {
    assert.equal(isPhonePortraitDimensions(390, 664), true);
    assert.equal(isPhonePortraitDimensions(430, 932), true);
    assert.equal(isPhonePortraitDimensions(844, 390), false);
    assert.equal(isPhonePortraitDimensions(768, 1024), false);
    assert.equal(isPhonePortraitDimensions(1280, 800), false);
  });
});

describe('Safari visualViewport fullscreen stage geometry', () => {
  it('clamps rotated iPhone Safari CSS fullscreen stage strictly inside visualViewport (zero toolbar clipping)', () => {
    const geom = computeFullscreenStageGeometry({
      vvTop: 54,
      vvLeft: 0,
      vvWidth: 390,
      vvHeight: 664,
      forceLandscapeRotation: true,
      isStageFullscreen: true,
      isNativeBrowserFullscreen: false,
    });

    assert.deepEqual(geom.stageRect, { top: 54, left: 0, width: 390, height: 664 });
    assert.equal(geom.shouldRotate90, true);
    // Rotated inner box uses stageRect.height as CSS width and stageRect.width as CSS height
    assert.deepEqual(geom.rotatedBox, { width: 664, height: 390 });
  });

  it('does not force rotated fixed box when native browser fullscreenElement is active on landscape screen', () => {
    const geom = computeFullscreenStageGeometry({
      vvTop: 0,
      vvLeft: 0,
      vvWidth: 844,
      vvHeight: 390,
      forceLandscapeRotation: true,
      isStageFullscreen: true,
      isNativeBrowserFullscreen: true,
    });

    assert.equal(geom.stageRect, null);
    assert.equal(geom.shouldRotate90, false);
    assert.equal(geom.rotatedBox, null);
  });

  it('returns unrotated full visualViewport stage when portrait rotation is turned off', () => {
    const geom = computeFullscreenStageGeometry({
      vvTop: 0,
      vvLeft: 0,
      vvWidth: 768,
      vvHeight: 1024,
      forceLandscapeRotation: false,
      isStageFullscreen: true,
      isNativeBrowserFullscreen: false,
    });

    assert.deepEqual(geom.stageRect, { top: 0, left: 0, width: 768, height: 1024 });
    assert.equal(geom.shouldRotate90, false);
    assert.equal(geom.rotatedBox, null);
  });
});
