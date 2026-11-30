import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  computeHeroCameraRig,
  computeMagneticCardTransform,
  detectIsSoftwareWebGL,
  disposeObject3DTree,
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

  it('detects software WebGL rasterizers cleanly via GL parameters without UA sniffing', () => {
    const swiftShaderMock = {
      RENDERER: 0x1f01,
      getExtension: (name: string) =>
        name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : null,
      getParameter: (param: number) =>
        param === 0x9246
          ? 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)'
          : 'WebKit WebGL',
    } as unknown as WebGLRenderingContext;

    const hardwareMock = {
      RENDERER: 0x1f01,
      getExtension: (name: string) =>
        name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : null,
      getParameter: () => 'ANGLE (Apple, Apple M3 Max, OpenGL 4.1)',
    } as unknown as WebGLRenderingContext;

    assert.equal(detectIsSoftwareWebGL(swiftShaderMock), true);
    assert.equal(detectIsSoftwareWebGL(hardwareMock), false);
    assert.equal(detectIsSoftwareWebGL(null), false);
  });

  it('computes clamped magnetic tilt and specular highlight percentages', () => {
    const center = computeMagneticCardTransform(0, 0, 7);
    assert.equal(center.rotateX, 0);
    assert.equal(center.rotateY, 0);
    assert.equal(center.glowX, 50);
    assert.equal(center.glowY, 50);

    const topRight = computeMagneticCardTransform(2, -3, 6);
    assert.equal(topRight.rotateY, 6);
    assert.equal(topRight.rotateX, 6);
    assert.equal(topRight.glowX, 100);
    assert.equal(topRight.glowY, 0);
  });

  it('maps Lenis scroll progress and velocity into smooth Hero 3D camera rig parameters', () => {
    const topRig = computeHeroCameraRig(0, 0, 0, 0);
    const scrolledRig = computeHeroCameraRig(1, 14, 0.5, -0.5);

    assert.ok(scrolledRig.cameraY < topRig.cameraY);
    assert.ok(scrolledRig.cameraZ > topRig.cameraZ);
    assert.ok(scrolledRig.fov > topRig.fov);
    assert.ok(scrolledRig.screenTiltY > 0);
  });

  it('disposes geometries, materials, and textures recursively across a scene graph', () => {
    const root = new THREE.Group();
    const geom = new THREE.BoxGeometry(1, 1, 1);
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const mat = new THREE.MeshStandardMaterial({ map: tex });

    let geomDisposed = false;
    let matDisposed = false;
    let texDisposed = false;
    geom.dispose = () => {
      geomDisposed = true;
    };
    mat.dispose = () => {
      matDisposed = true;
    };
    tex.dispose = () => {
      texDisposed = true;
    };

    root.add(new THREE.Mesh(geom, mat));
    disposeObject3DTree(root);

    assert.equal(geomDisposed, true);
    assert.equal(matDisposed, true);
    assert.equal(texDisposed, true);
  });
});
