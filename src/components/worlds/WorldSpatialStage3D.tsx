import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  RenderPass,
} from 'postprocessing';
import type { WorldId } from '../../store/useAppStore';
import { globalWorldScrollMetrics } from '../../hooks/useHomeLenisScroll';
import { useWebGLGpuLifecycle } from '../../hooks/useWebGLGpuLifecycle';
import {
  clamp,
  detectIsSoftwareWebGL,
  disposeObject3DTree,
} from '../../utils/spatialCinemaMath';

export interface WorldSpatialStage3DProps {
  world: Exclude<WorldId, 'entry'>;
  paused?: boolean;
  isVideoPlayerOpen?: boolean;
}

interface WorldPalette {
  primary: number;
  secondary: number;
}

const WORLD_PALETTES: Record<Exclude<WorldId, 'entry'>, WorldPalette> = {
  cine: { primary: 0x7c3aed, secondary: 0x38bdf8 },
  futbol: { primary: 0x10b981, secondary: 0x38bdf8 },
  champions: { primary: 0x38bdf8, secondary: 0x2563eb },
  tv: { primary: 0x38bdf8, secondary: 0x818cf8 },
  music: { primary: 0x3b82f6, secondary: 0xa855f7 },
  sala: { primary: 0x8b5cf6, secondary: 0x38bdf8 },
  juegos: { primary: 0xa855f7, secondary: 0x22d3ee },
  clipbox: { primary: 0x06b6d4, secondary: 0x7c3aed },
  rbtv: { primary: 0xf59e0b, secondary: 0x10b981 },
  belix: { primary: 0xf43f5e, secondary: 0x818cf8 },
  hktw: { primary: 0x14b8a6, secondary: 0x38bdf8 },
  china: { primary: 0xdc2626, secondary: 0xf59e0b },
  atresplayer: { primary: 0xff5e1a, secondary: 0xf59e0b },
  movistardazn: { primary: 0xd4ff00, secondary: 0x00a9e0 },
  server: { primary: 0x7c3aed, secondary: 0x38bdf8 },
  mas: { primary: 0x8b5cf6, secondary: 0x10b981 },
  youtube: { primary: 0xf43f5e, secondary: 0xa855f7 },
};

// Pre-allocated scratchpads (Zero-GC)
const _targetPrimary = new THREE.Color();
const _targetSecondary = new THREE.Color();

/**
 * Full-viewport 3D Spatial WebGL backdrop for all non-Home sections & pages.
 * Renders an obsidian optical ring assembly, liquid-glass caustic ribbon, central faceted prism,
 * and atmospheric depth motes over pure OLED #000000 with synchronized Lenis/touch scroll inertia.
 * Automatically pauses RAF when video plays, tab hides, viewport leaves, or active games run.
 */
export const WorldSpatialStage3D: React.FC<WorldSpatialStage3DProps> = ({
  world,
  paused = false,
  isVideoPlayerOpen = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const targetPaletteRef = useRef<{ primary: THREE.Color; secondary: THREE.Color }>({
    primary: new THREE.Color(WORLD_PALETTES[world]?.primary ?? 0x7c3aed),
    secondary: new THREE.Color(WORLD_PALETTES[world]?.secondary ?? 0x38bdf8),
  });

  const engineStateRef = useRef<{
    lifecyclePaused: boolean;
    propPaused: boolean;
    resumeLoop: (() => void) | null;
  }>({
    lifecyclePaused: false,
    propPaused: Boolean(paused),
    resumeLoop: null,
  });

  const isEffectivePaused = () =>
    engineStateRef.current.lifecyclePaused || engineStateRef.current.propPaused;

  useEffect(() => {
    const pal = WORLD_PALETTES[world] || WORLD_PALETTES.cine;
    targetPaletteRef.current.primary.setHex(pal.primary);
    targetPaletteRef.current.secondary.setHex(pal.secondary);
  }, [world]);

  useEffect(() => {
    engineStateRef.current.propPaused = Boolean(paused);
    const container = containerRef.current;
    if (container) {
      container.setAttribute('data-webgl-paused', isEffectivePaused() ? 'true' : 'false');
    }
    if (!isEffectivePaused()) {
      engineStateRef.current.resumeLoop?.();
    }
  }, [paused]);

  useWebGLGpuLifecycle({
    containerRef,
    isVideoPlayerOpen,
    intersectionThreshold: 0.01,
    onPauseChange: (lifecyclePaused) => {
      engineStateRef.current.lifecyclePaused = lifecyclePaused;
      if (containerRef.current) {
        containerRef.current.setAttribute(
          'data-webgl-paused',
          isEffectivePaused() ? 'true' : 'false'
        );
      }
      if (!isEffectivePaused()) {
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
    renderer.toneMappingExposure = 1.06;
    renderer.setClearColor(0x000000, 1);

    const canvas = renderer.domElement;
    canvas.className = 'block w-full h-full pointer-events-none select-none';
    canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    scene.fog = new THREE.FogExp2(0x000000, 0.048);

    const width = Math.max(1, container.clientWidth || window.innerWidth || 1200);
    const height = Math.max(1, container.clientHeight || window.innerHeight || 720);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60);
    camera.position.set(0, 0.1, 6.2);
    camera.lookAt(0, 0, -0.8);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x050509, 0.26);
    scene.add(hemiLight);

    const keyLight = new THREE.PointLight(
      targetPaletteRef.current.primary.getHex(),
      4.5,
      20,
      1.35
    );
    keyLight.position.set(2.8, 2.0, 3.6);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(
      targetPaletteRef.current.secondary.getHex(),
      3.4,
      18,
      1.45
    );
    rimLight.position.set(-3.2, -1.4, 2.8);
    scene.add(rimLight);

    // Composite 4-part spatial obsidian architecture
    const architectureGroup = new THREE.Group();
    architectureGroup.position.set(0, 0.12, -1.35);
    scene.add(architectureGroup);

    // 1. Outer obsidian crystal arch torus
    const outerRingGeo = new THREE.TorusGeometry(2.35, 0.055, 24, 96);
    const outerRingMat = new THREE.MeshPhysicalMaterial({
      color: 0x06060b,
      metalness: 0.38,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
      iridescence: isSoftwareGl ? 0 : 0.68,
      iridescenceIOR: 1.4,
      ior: 1.52,
      envMapIntensity: 1.45,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.x = 0.28;
    architectureGroup.add(outerRing);

    // 2. Inner counter-tilted brushed titanium bezel ring
    const innerRingGeo = new THREE.TorusGeometry(1.72, 0.028, 20, 84);
    const innerRingMat = new THREE.MeshStandardMaterial({
      color: 0x161822,
      metalness: 0.9,
      roughness: 0.22,
      envMapIntensity: 1.3,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = -0.34;
    innerRing.rotation.y = 0.22;
    architectureGroup.add(innerRing);

    // 3. Curved liquid-glass caustic ribbon shader behind sections
    const liquidUniforms = {
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uScrollProgress: { value: 0 },
      uScrollVelocity: { value: 0 },
      uPrimary: { value: targetPaletteRef.current.primary.clone() },
      uSecondary: { value: targetPaletteRef.current.secondary.clone() },
    };

    const ribbonGeo = new THREE.CylinderGeometry(3.8, 3.8, 3.4, 52, 10, true, Math.PI * 0.78, Math.PI * 0.44);
    ribbonGeo.translate(0, 0, 3.8);
    const ribbonMat = new THREE.ShaderMaterial({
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
          float wave = sin(uv.x * 8.5 + uTime * 0.55) * cos(uv.y * 5.0 - uTime * 0.35);
          pos.z += wave * (0.04 + min(0.12, abs(uScrollVelocity) * 0.004));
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
        uniform float uScrollProgress;
        uniform float uScrollVelocity;
        uniform vec3 uPrimary;
        uniform vec3 uSecondary;

        void main() {
          float w1 = sin(vUv.x * 6.5 + uTime * 0.32 + uPointer.x * 1.4 + uScrollProgress * 2.2);
          float w2 = cos(vUv.y * 5.2 - uTime * 0.26 + uPointer.y * 1.2);
          float flow = smoothstep(-0.35, 0.95, w1 * 0.55 + w2 * 0.45);

          vec2 cursorUv = vec2(0.5 + uPointer.x * 0.25, 0.5 - uPointer.y * 0.22);
          float cursorGlow = exp(-dot(vUv - cursorUv, vUv - cursorUv) * 6.0);

          float edgeMask = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x)
                         * smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
          float rim = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vViewPos))), 2.0);

          vec3 col = mix(uPrimary, uSecondary, flow * 0.65 + vUv.x * 0.25);
          float velBoost = 1.0 + min(0.45, abs(uScrollVelocity) * 0.015);
          float alpha = (0.045 + flow * 0.055 + cursorGlow * 0.14 + rim * 0.12) * edgeMask * velBoost;

          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.44));
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbonMesh.position.set(0, 0, -0.45);
    architectureGroup.add(ribbonMesh);

    // 4. Precision faceted obsidian core gem
    const coreGemGeo = new THREE.OctahedronGeometry(0.46, 0);
    const coreGemMat = new THREE.MeshPhysicalMaterial({
      color: 0x05050a,
      metalness: 0.25,
      roughness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      emissive: targetPaletteRef.current.primary.clone().multiplyScalar(0.28),
      envMapIntensity: 1.8,
    });
    const coreGem = new THREE.Mesh(coreGemGeo, coreGemMat);
    coreGem.position.set(0, 0, 0.35);
    architectureGroup.add(coreGem);

    // Depth bokeh particles
    const moteCount = isSoftwareGl ? 50 : 120;
    const motePos = new Float32Array(moteCount * 3);
    const moteMeta = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const i3 = i * 3;
      motePos[i3] = (Math.random() - 0.5) * 11.0;
      motePos[i3 + 1] = (Math.random() - 0.5) * 6.5;
      motePos[i3 + 2] = -3.4 + Math.random() * 4.8;

      moteMeta[i3] = 0.7 + Math.random() * 1.4;
      moteMeta[i3 + 1] = 0.08 + Math.random() * 0.22;
      moteMeta[i3 + 2] = Math.random() * Math.PI * 2;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    moteGeo.setAttribute('aMeta', new THREE.BufferAttribute(moteMeta, 3));

    const moteUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: maxDpr },
      uScrollY: { value: 0 },
      uPrimary: { value: targetPaletteRef.current.primary.clone() },
      uSecondary: { value: targetPaletteRef.current.secondary.clone() },
    };
    const moteMat = new THREE.ShaderMaterial({
      uniforms: moteUniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aMeta;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uScrollY;
        varying float vAlpha;
        varying float vMix;

        void main() {
          vec3 pos = position;
          pos.y = mod(pos.y + uTime * aMeta.y + uScrollY * 0.002 + 3.25, 6.5) - 3.25;
          pos.x += sin(uTime * 0.35 + aMeta.z) * 0.22;
          vAlpha = 0.2 + 0.4 * (0.5 + 0.5 * sin(uTime * 1.3 + aMeta.z * 2.0));
          vMix = fract(aMeta.z * 0.3183);
          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;
          gl_PointSize = clamp((aMeta.x * 10.0 * uPixelRatio) / max(1.0, -mvPos.z), 1.5, 11.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uPrimary;
        uniform vec3 uSecondary;
        varying float vAlpha;
        varying float vMix;
        void main() {
          float r = length(gl_PointCoord - vec2(0.5));
          if (r > 0.5) discard;
          float disc = smoothstep(0.5, 0.08, r);
          vec3 tint = mix(uPrimary, uSecondary, vMix);
          vec3 col = mix(vec3(0.92, 0.94, 1.0), tint, 0.45);
          gl_FragColor = vec4(col, disc * vAlpha * 0.48);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const motePoints = new THREE.Points(moteGeo, moteMat);
    scene.add(motePoints);

    // Hardware-only subtle post-processing
    let composer: EffectComposer | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer, {
        frameBufferType: THREE.HalfFloatType,
      });
      composer.addPass(new RenderPass(scene, camera));

      const bloom = new BloomEffect({
        mipmapBlur: true,
        luminanceThreshold: 0.48,
        luminanceSmoothing: 0.25,
        intensity: 0.62,
        radius: 0.64,
      });
      const noise = new NoiseEffect({ premultiply: true });
      noise.blendMode.opacity.value = 0.025;

      composer.addPass(new EffectPass(camera, bloom, noise));
    }

    const syncSize = () => {
      const w = Math.max(1, container.clientWidth || window.innerWidth || 1200);
      const h = Math.max(1, container.clientHeight || window.innerHeight || 720);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      composer?.setSize(w, h);
    };
    syncSize();

    const pointer = { tx: 0, ty: 0, x: 0, y: 0 };
    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const w = Math.max(1, window.innerWidth || 1);
      const h = Math.max(1, window.innerHeight || 1);
      pointer.tx = clamp((e.clientX / w) * 2 - 1, -1, 1);
      pointer.ty = clamp((e.clientY / h) * 2 - 1, -1, 1);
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
      engineStateRef.current.lifecyclePaused = true;
    };
    const handleContextRestored = () => {
      engineStateRef.current.lifecyclePaused = false;
      if (!isEffectivePaused()) {
        engineStateRef.current.resumeLoop?.();
      }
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
      if (isDisposed || isEffectivePaused()) return;

      const rawDt = (now - lastNow) * 0.001;
      lastNow = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      if (!isReducedMotion) {
        elapsed += dt;
      }

      pointer.x = THREE.MathUtils.damp(pointer.x, pointer.tx, 4.8, dt);
      pointer.y = THREE.MathUtils.damp(pointer.y, pointer.ty, 4.8, dt);

      const scrollProgress = globalWorldScrollMetrics.progress;
      const scrollVelocity = globalWorldScrollMetrics.velocity;
      const scrollY = globalWorldScrollMetrics.scrollY;
      const absVel = Math.min(1, Math.abs(scrollVelocity) / 28);

      _targetPrimary.copy(targetPaletteRef.current.primary);
      _targetSecondary.copy(targetPaletteRef.current.secondary);

      liquidUniforms.uTime.value = elapsed;
      liquidUniforms.uPointer.value.set(pointer.x, pointer.y);
      liquidUniforms.uScrollProgress.value = scrollProgress;
      liquidUniforms.uScrollVelocity.value = scrollVelocity;
      liquidUniforms.uPrimary.value.lerp(_targetPrimary, 0.055);
      liquidUniforms.uSecondary.value.lerp(_targetSecondary, 0.055);

      moteUniforms.uTime.value = elapsed;
      moteUniforms.uScrollY.value = scrollY;
      moteUniforms.uPrimary.value.copy(liquidUniforms.uPrimary.value);
      moteUniforms.uSecondary.value.copy(liquidUniforms.uSecondary.value);

      keyLight.color.copy(liquidUniforms.uPrimary.value);
      rimLight.color.copy(liquidUniforms.uSecondary.value);
      coreGemMat.emissive.copy(liquidUniforms.uPrimary.value).multiplyScalar(0.28);

      outerRing.rotation.z = elapsed * 0.08 + scrollProgress * 0.45;
      innerRing.rotation.z = -elapsed * 0.12 - scrollProgress * 0.6;
      coreGem.rotation.y = elapsed * 0.28 + pointer.x * 0.45;
      coreGem.rotation.x = Math.sin(elapsed * 0.25) * 0.25 - pointer.y * 0.3;

      architectureGroup.rotation.y = THREE.MathUtils.damp(
        architectureGroup.rotation.y,
        pointer.x * 0.14,
        5.0,
        dt
      );
      architectureGroup.rotation.x = THREE.MathUtils.damp(
        architectureGroup.rotation.x,
        -pointer.y * 0.09 - scrollProgress * 0.16,
        5.0,
        dt
      );

      const targetCamX = pointer.x * 0.34;
      const targetCamY = 0.1 - scrollProgress * 0.55 - pointer.y * 0.18;
      const targetCamZ = 6.2 + scrollProgress * 0.8 - absVel * 0.14;

      camera.position.set(
        THREE.MathUtils.damp(camera.position.x, targetCamX, 5.2, dt),
        THREE.MathUtils.damp(camera.position.y, targetCamY, 5.2, dt),
        THREE.MathUtils.damp(camera.position.z, targetCamZ, 5.2, dt)
      );
      camera.lookAt(pointer.x * 0.1, -scrollProgress * 0.22 - pointer.y * 0.06, -0.8);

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
      if (isDisposed || rafId !== null || isEffectivePaused()) return;
      lastNow = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };
    engineStateRef.current.resumeLoop = resumeLoop;

    const handleMotionChange = (e: MediaQueryListEvent) => {
      isReducedMotion = e.matches;
      if (!isReducedMotion && !isEffectivePaused()) resumeLoop();
    };
    reducedMotionQuery?.addEventListener('change', handleMotionChange);

    if (!isEffectivePaused()) {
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
  }, []);

  return (
    <div
      ref={containerRef}
      data-testid="world-webgl-stage"
      data-world={world}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none select-none overflow-hidden bg-[#000000] z-0"
    />
  );
};
