import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BloomEffect,
  ChromaticAberrationEffect,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  RenderPass,
} from 'postprocessing';
import type { HomeScrollMetrics } from '../../hooks/useHomeLenisScroll';
import { useWebGLGpuLifecycle } from '../../hooks/useWebGLGpuLifecycle';
import {
  computeHeroCameraRig,
  detectIsSoftwareWebGL,
  disposeObject3DTree,
} from '../../utils/spatialCinemaMath';

export interface HomeHeroStage3DProps {
  accentMode: 'match' | 'movie' | 'series';
  scrollStateRef?: React.MutableRefObject<HomeScrollMetrics>;
  isVideoPlayerOpen?: boolean;
}

const _chromaticOffset = new THREE.Vector2(0.0008, 0.0008);

export const HomeHeroStage3D: React.FC<HomeHeroStage3DProps> = ({
  accentMode,
  scrollStateRef,
  isVideoPlayerOpen = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const accentUniformRef = useRef<{
    primary: THREE.Color;
    secondary: THREE.Color;
  }>({
    primary: new THREE.Color(0x7c3aed),
    secondary: new THREE.Color(0x38bdf8),
  });

  const engineStateRef = useRef<{
    paused: boolean;
    resumeLoop: (() => void) | null;
  }>({
    paused: false,
    resumeLoop: null,
  });

  useEffect(() => {
    if (accentMode === 'match') {
      accentUniformRef.current.primary.setHex(0x10b981);
      accentUniformRef.current.secondary.setHex(0x38bdf8);
    } else if (accentMode === 'series') {
      accentUniformRef.current.primary.setHex(0x6366f1);
      accentUniformRef.current.secondary.setHex(0xc084fc);
    } else {
      accentUniformRef.current.primary.setHex(0x7c3aed);
      accentUniformRef.current.secondary.setHex(0x38bdf8);
    }
  }, [accentMode]);

  useWebGLGpuLifecycle({
    containerRef,
    isVideoPlayerOpen,
    intersectionThreshold: 0.04,
    onPauseChange: (paused) => {
      engineStateRef.current.paused = paused;
      if (!paused) {
        engineStateRef.current.resumeLoop?.();
      }
    },
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window === 'undefined') return;

    const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') || null;
    let isReducedMotion = Boolean(reducedMotionQuery?.matches);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
        stencil: false,
      });
    } catch {
      return;
    }

    const gl = renderer.getContext();
    const isSoftwareGl = detectIsSoftwareWebGL(gl);
    const maxDpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

    renderer.setPixelRatio(maxDpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setClearColor(0x000000, 1);

    const canvas = renderer.domElement;
    canvas.className = 'block w-full h-full pointer-events-none select-none';
    canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);

    const width = Math.max(1, container.clientWidth || 1200);
    const height = Math.max(1, container.clientHeight || 460);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 50);
    camera.position.set(0, 0.14, 5.45);
    camera.lookAt(0, 0, 0);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.25);
    scene.add(ambientLight);

    const keyLight = new THREE.PointLight(0xa78bfa, 4.6, 18, 1.35);
    keyLight.position.set(2.4, 1.6, 3.2);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0x38bdf8, 3.0, 16, 1.45);
    rimLight.position.set(-2.8, -0.8, 2.8);
    scene.add(rimLight);

    // Curved Dark Crystal Display Arc (lusion.co liquid-crystal silhouette)
    const screenGroup = new THREE.Group();
    scene.add(screenGroup);

    const arcRadius = 7.4;
    const arcHeight = 3.25;
    const thetaLength = Math.PI * 0.34;
    const thetaStart = Math.PI - thetaLength * 0.5;

    // Outer obsidian bezel reflection shell
    const crystalGeo = new THREE.CylinderGeometry(
      arcRadius,
      arcRadius,
      arcHeight,
      56,
      12,
      true,
      thetaStart,
      thetaLength
    );
    // Shift arc back along -Z so center surface rests near Z = 0
    crystalGeo.translate(0, 0, arcRadius);

    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0x050509,
      metalness: 0.22,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      iridescence: isSoftwareGl ? 0 : 0.72,
      iridescenceIOR: 1.38,
      ior: 1.5,
      envMapIntensity: 1.65,
      side: THREE.DoubleSide,
    });
    const crystalMesh = new THREE.Mesh(crystalGeo, crystalMat);
    screenGroup.add(crystalMesh);

    // Luminous Liquid-Glass Caustic Surface Shader floating inside the curved dark crystal
    const liquidUniforms = {
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uScrollVelocity: { value: 0 },
      uPrimary: { value: accentUniformRef.current.primary.clone() },
      uSecondary: { value: accentUniformRef.current.secondary.clone() },
    };

    const liquidGeo = new THREE.CylinderGeometry(
      arcRadius - 0.03,
      arcRadius - 0.03,
      arcHeight * 0.94,
      56,
      10,
      true,
      thetaStart + 0.012,
      thetaLength - 0.024
    );
    liquidGeo.translate(0, 0, arcRadius);

    const liquidMat = new THREE.ShaderMaterial({
      uniforms: liquidUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        uniform float uTime;
        uniform float uScrollVelocity;

        void main() {
          vUv = uv;
          vec3 pos = position;
          float ripple = sin(uv.x * 10.0 + uTime * 0.7) * cos(uv.y * 6.0 - uTime * 0.45);
          pos.z += ripple * (0.018 + min(0.06, abs(uScrollVelocity) * 0.002));
          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          vViewPos = -mvPos.xyz;
          vNormalView = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;

        uniform float uTime;
        uniform vec2 uPointer;
        uniform float uScrollVelocity;
        uniform vec3 uPrimary;
        uniform vec3 uSecondary;

        void main() {
          vec2 p = vUv - vec2(0.5);
          // Liquid silk caustic waves (lusion-style subtle iridescent glass sheen)
          float w1 = sin(vUv.x * 7.5 + uTime * 0.42 + uPointer.x * 1.5);
          float w2 = cos(vUv.y * 5.2 - uTime * 0.34 + uPointer.y * 1.2);
          float flow = smoothstep(-0.3, 0.95, w1 * 0.55 + w2 * 0.45);

          // Cursor spotlight pool across curved crystal
          vec2 cursorUv = vec2(0.5 + uPointer.x * 0.28, 0.5 - uPointer.y * 0.22);
          float cursorGlow = exp(-dot(vUv - cursorUv, vUv - cursorUv) * 6.5);

          float edgeMask = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x)
                         * smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.84, vUv.y);
          float rim = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vViewPos))), 2.2);

          vec3 col = mix(uPrimary, uSecondary, flow * 0.65 + vUv.x * 0.25);
          float velBoost = 1.0 + min(0.55, abs(uScrollVelocity) * 0.02);
          float alpha = (0.08 + flow * 0.09 + cursorGlow * 0.26 + rim * 0.22) * edgeMask * velBoost;

          // Thin luminous crystal horizon line near top/bottom bevel
          float topBevel = smoothstep(0.96, 0.995, vUv.y) * smoothstep(1.0, 0.995, vUv.y);
          col += vec3(0.85, 0.9, 1.0) * topBevel * 0.65;

          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.68));
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const liquidMesh = new THREE.Mesh(liquidGeo, liquidMat);
    liquidMesh.position.z = 0.04;
    screenGroup.add(liquidMesh);

    // Atmospheric cinema bokeh motes floating gently around the crystal frame
    const moteCount = isSoftwareGl ? 45 : 110;
    const motePos = new Float32Array(moteCount * 3);
    const moteMeta = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const i3 = i * 3;
      motePos[i3] = (Math.random() - 0.5) * 9.0;
      motePos[i3 + 1] = (Math.random() - 0.5) * 3.8;
      motePos[i3 + 2] = -1.2 + Math.random() * 2.8;

      moteMeta[i3] = 0.7 + Math.random() * 1.4;
      moteMeta[i3 + 1] = 0.1 + Math.random() * 0.28;
      moteMeta[i3 + 2] = Math.random() * Math.PI * 2;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    moteGeo.setAttribute('aMeta', new THREE.BufferAttribute(moteMeta, 3));

    const moteUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: maxDpr },
      uPrimary: { value: accentUniformRef.current.primary.clone() },
    };
    const moteMat = new THREE.ShaderMaterial({
      uniforms: moteUniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aMeta;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;

        void main() {
          vec3 pos = position;
          pos.y = mod(pos.y + uTime * aMeta.y + 1.9, 3.8) - 1.9;
          pos.x += sin(uTime * 0.4 + aMeta.z) * 0.18;
          vAlpha = 0.25 + 0.45 * (0.5 + 0.5 * sin(uTime * 1.6 + aMeta.z * 2.0));
          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;
          gl_PointSize = clamp((aMeta.x * 11.0 * uPixelRatio) / max(1.0, -mvPos.z), 1.5, 12.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uPrimary;
        varying float vAlpha;
        void main() {
          float r = length(gl_PointCoord - vec2(0.5));
          if (r > 0.5) discard;
          float disc = smoothstep(0.5, 0.08, r);
          vec3 col = mix(vec3(0.92, 0.94, 1.0), uPrimary, 0.35);
          gl_FragColor = vec4(col, disc * vAlpha * 0.55);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const motePoints = new THREE.Points(moteGeo, moteMat);
    scene.add(motePoints);

    // Subtle multi-pass post-processing (Bloom + Chromatic Aberration + Film Grain)
    let composer: EffectComposer | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer, {
        frameBufferType: THREE.HalfFloatType,
      });
      composer.addPass(new RenderPass(scene, camera));

      const bloom = new BloomEffect({
        mipmapBlur: true,
        luminanceThreshold: 0.45,
        luminanceSmoothing: 0.25,
        intensity: 0.72,
        radius: 0.66,
      });
      const chromatic = new ChromaticAberrationEffect({
        offset: _chromaticOffset,
        radialModulation: true,
        modulationOffset: 0.18,
      });
      const noise = new NoiseEffect({ premultiply: true });
      noise.blendMode.opacity.value = 0.03;

      composer.addPass(new EffectPass(camera, bloom, chromatic, noise));
    }

    const syncSize = () => {
      const w = Math.max(1, container.clientWidth || 1200);
      const h = Math.max(1, container.clientHeight || 460);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      composer?.setSize(w, h);
    };
    syncSize();

    const pointer = { tx: 0, ty: 0, x: 0, y: 0 };
    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.tx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.ty = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObs = new ResizeObserver(syncSize);
      resizeObs.observe(container);
    } else {
      window.addEventListener('resize', syncSize);
    }

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      engineStateRef.current.paused = true;
    };
    const handleContextRestored = () => {
      engineStateRef.current.paused = false;
      engineStateRef.current.resumeLoop?.();
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    let rafId: number | null = null;
    let swTimerId: number | null = null;
    let isDisposed = false;
    let lastNow = performance.now();
    let elapsed = 0;

    const afterDraw = (nextTick: FrameRequestCallback) => {
      if (!isSoftwareGl) {
        rafId = window.requestAnimationFrame(nextTick);
        return;
      }
      const gl2 = gl as WebGL2RenderingContext;
      if (typeof gl2.fenceSync === 'function') {
        const fence = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl2.flush();
        if (fence) gl2.deleteSync(fence);
      } else {
        gl.finish();
      }
      swTimerId = window.setTimeout(() => {
        if (!isDisposed) rafId = window.requestAnimationFrame(nextTick);
      }, 80);
    };

    const tick = (now: number) => {
      rafId = null;
      if (isDisposed || engineStateRef.current.paused) return;

      const rawDt = (now - lastNow) * 0.001;
      lastNow = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      if (!isReducedMotion) {
        elapsed += dt;
      }

      pointer.x = THREE.MathUtils.damp(pointer.x, pointer.tx, 5.2, dt);
      pointer.y = THREE.MathUtils.damp(pointer.y, pointer.ty, 5.2, dt);

      const scrollProgress = scrollStateRef?.current?.progress ?? 0;
      const scrollVelocity = scrollStateRef?.current?.velocity ?? 0;
      const rig = computeHeroCameraRig(scrollProgress, scrollVelocity, pointer.x, pointer.y);

      liquidUniforms.uTime.value = elapsed;
      liquidUniforms.uPointer.value.set(pointer.x, pointer.y);
      liquidUniforms.uScrollVelocity.value = scrollVelocity;
      liquidUniforms.uPrimary.value.lerp(accentUniformRef.current.primary, 0.06);
      liquidUniforms.uSecondary.value.lerp(accentUniformRef.current.secondary, 0.06);

      moteUniforms.uTime.value = elapsed;
      moteUniforms.uPrimary.value.copy(liquidUniforms.uPrimary.value);

      keyLight.color.copy(liquidUniforms.uPrimary.value);
      rimLight.color.copy(liquidUniforms.uSecondary.value);
      keyLight.intensity = 4.2 * rig.beamIntensity;

      screenGroup.rotation.x = THREE.MathUtils.damp(screenGroup.rotation.x, rig.screenTiltX, 6.0, dt);
      screenGroup.rotation.y = THREE.MathUtils.damp(screenGroup.rotation.y, rig.screenTiltY, 6.0, dt);

      camera.position.set(
        THREE.MathUtils.damp(camera.position.x, rig.cameraX, 6.0, dt),
        THREE.MathUtils.damp(camera.position.y, rig.cameraY, 6.0, dt),
        THREE.MathUtils.damp(camera.position.z, rig.cameraZ, 6.0, dt)
      );
      if (Math.abs(camera.fov - rig.fov) > 0.06) {
        camera.fov = THREE.MathUtils.damp(camera.fov, rig.fov, 6.0, dt);
        camera.updateProjectionMatrix();
      }
      camera.lookAt(rig.lookAtX, rig.lookAtY, 0);

      if (composer) {
        composer.render(dt);
      } else {
        renderer.render(scene, camera);
      }

      if (!isReducedMotion) {
        afterDraw(tick);
      }
    };

    const resumeLoop = () => {
      if (isDisposed || rafId !== null || engineStateRef.current.paused) return;
      lastNow = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };
    engineStateRef.current.resumeLoop = resumeLoop;

    const handleMotionChange = (e: MediaQueryListEvent) => {
      isReducedMotion = e.matches;
      if (!isReducedMotion) resumeLoop();
    };
    reducedMotionQuery?.addEventListener('change', handleMotionChange);

    if (!engineStateRef.current.paused) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      isDisposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (swTimerId !== null) window.clearTimeout(swTimerId);
      reducedMotionQuery?.removeEventListener('change', handleMotionChange);
      window.removeEventListener('pointermove', handlePointerMove);
      resizeObs?.disconnect();
      window.removeEventListener('resize', syncSize);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);

      disposeObject3DTree(scene);
      composer?.dispose();
      envRT.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, [scrollStateRef]);

  return (
    <div
      ref={containerRef}
      data-testid="home-hero-webgl-stage"
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none select-none bg-black"
    />
  );
};
