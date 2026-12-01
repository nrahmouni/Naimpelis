import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clamp,
  inverseLerp,
  lerp,
  remap,
  shouldPauseWebGLRender,
} from './spatialCinemaMath.ts';

describe('spatialCinemaMath', () => {
  it('pauses WebGL loop when video player opens, viewport is hidden, or document is hidden', () => {
    assert.equal(
      shouldPauseWebGLRender({
        isDocumentHidden: false,
        isOutOfViewport: false,
        isVideoPlayerOpen: false,
      }),
      false
    );
    assert.equal(
      shouldPauseWebGLRender({
        isDocumentHidden: false,
        isOutOfViewport: false,
        isVideoPlayerOpen: true,
      }),
      true
    );
    assert.equal(
      shouldPauseWebGLRender({
        isDocumentHidden: false,
        isOutOfViewport: true,
        isVideoPlayerOpen: false,
      }),
      true
    );
    assert.equal(
      shouldPauseWebGLRender({
        isDocumentHidden: true,
        isOutOfViewport: false,
        isVideoPlayerOpen: false,
      }),
      true
    );
  });

  it('clamps, interpolates, and remaps numeric ranges deterministically', () => {
    assert.equal(clamp(15, 0, 10), 10);
    assert.equal(clamp(-5, 0, 10), 0);
    assert.equal(clamp(Number.NaN, 2, 10), 2);
    assert.equal(lerp(10, 20, 0.5), 15);
    assert.equal(inverseLerp(10, 20, 15), 0.5);
    assert.equal(inverseLerp(10, 10, 10), 0);
    assert.equal(remap(50, 0, 100, 0, 1), 0.5);
  });
});
