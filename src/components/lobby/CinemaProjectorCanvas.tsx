import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  RenderPass,
  VignetteEffect,
} from 'postprocessing';
import gsap from 'gsap';
import {
  detectIsSoftwareWebGL,
  disposeObject3DTree,
} from '../../utils/spatialCinemaMath';
import { useWebGLGpuLifecycle } from '../../hooks/useWebGLGpuLifecycle';

export interface CinemaProjectorCanvasHandle {
  playEnterTransition: (onComplete: () => void) => void;
}

interface CinemaProjectorCanvasProps {
  isVideoPlayerOpen?: boolean;
}

// Module-level Zero-GC scratchpads
const _camBasePos = new THREE.Vector3(0, 0.08, 6.2);
const _lookTarget = new THREE.Vector3(0, 0, -0.5);
const _rimTarget = new THREE.Vector3(0, 0, 2.2);

export const CinemaProjectorCanvas = forwardRef<
  CinemaProjectorCanvasHandle,
  CinemaProjectorCanvasProps
>(({ isVideoPlayerOpen = false }, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const transitionTriggerRef = useRef<((onComplete: () => void) => void) | null>(null);

  const engineStateRef = useRef<{
    paused: boolean;
    resumeLoop: (() => void) | null;
  }>({
    paused: false,
    resumeLoop: null,
  });

  useImperativeHandle(ref, () => ({
    playEnterTransition: (onComplete: () => void) => {
      if (transitionTriggerRef.current) {
        transitionTriggerRef.current(onComplete);
      } else {
        onComplete();
      }
    },
  }));

  useWebGLGpuLifecycle({
    containerRef,
    isVideoPlayerOpen,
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
    renderer.toneMappingExposure = 1.12;
    renderer.setClearColor(0x000000, 1);

    const canvas = renderer.domElement;
    canvas.className = 'block w-full h-full pointer-events-none select-none';
    canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    scene.fog = new THREE.FogExp2(0x000000, 0.055);

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60);
    camera.position.copy(_camBasePos);
    camera.lookAt(_lookTarget);

    // Procedural RoomEnvironment for crisp dark crystal highlights (zero external HDR 404s)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    // Soft ambient rim lights reacting with cursor inertia
    const ambientLight = new THREE.AmbientLight(0x8b5cf6, 0.24);
    scene.add(ambientLight);

    const rimLight = new THREE.PointLight(0xa78bfa, 4.2, 16, 1.4);
    rimLight.position.set(-2.4, 2.2, 2.8);
    scene.add(rimLight);

    const accentCyanLight = new THREE.PointLight(0x38bdf8, 2.2, 14, 1.6);
    accentCyanLight.position.set(2.8, -1.6, 2.2);
    scene.add(accentCyanLight);

    // Projector assembly group (upper-left space)
    const projectorGroup = new THREE.Group();
    projectorGroup.position.set(-3.55, 2.55, -2.5);
    projectorGroup.lookAt(1.45, -0.85, 2.45);
    scene.add(projectorGroup);

    // Optical Obsidian Lens Ring (Vision Pro / igloo.inc dark crystal precision)
    const lensRingGeo = new THREE.TorusGeometry(0.28, 0.032, 24, 64);
    const lensRingMat = new THREE.MeshPhysicalMaterial({
      color: 0x090910,
      metalness: 0.45,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      ior: 1.52,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.28,
      envMapIntensity: 1.2,
      transparent: true,
      opacity: 0.72,
    });
    const lensRing = new THREE.Mesh(lensRingGeo, lensRingMat);
    projectorGroup.add(lensRing);

    const lensCoreGeo = new THREE.PlaneGeometry(0.85, 0.85);
    const lensCoreMat = new THREE.ShaderMaterial({
      uniforms: {
        uColorInner: { value: new THREE.Color(0xf3e8ff) },
        uColorOuter: { value: new THREE.Color(0x7c3aed) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColorInner;
        uniform vec3 uColorOuter;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - vec2(0.5)) * 2.0;
          float core = exp(-d * d * 14.0);
          float halo = exp(-d * d * 4.2) * 0.45;
          vec3 col = mix(uColorOuter, uColorInner, smoothstep(0.65, 0.0, d));
          gl_FragColor = vec4(col, clamp(core + halo, 0.0, 0.92));
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lensCore = new THREE.Mesh(lensCoreGeo, lensCoreMat);
    lensCore.position.z = 0.02;
    projectorGroup.add(lensCore);

    // Volumetric Cinema Projector Beam Cone (custom GLSL Fresnel attenuation)
    const beamUniforms = {
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uWarpProgress: { value: 0 },
      uBeamColorA: { value: new THREE.Color(0xc4b5fd) },
      uBeamColorB: { value: new THREE.Color(0x38bdf8) },
    };

    const beamVertexShader = /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `;

    const beamFragmentShader = /* glsl */ `
      uniform float uTime;
      uniform vec2 uPointer;
      uniform float uWarpProgress;
      uniform vec3 uBeamColorA;
      uniform vec3 uBeamColorB;

      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        // vUv.y goes 1.0 at projector tip -> 0.0 at far spread
        float lenFade = smoothstep(0.0, 0.82, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
        float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.75);

        // Subtle atmospheric volumetric light streaks
        float streak1 = sin(vUv.x * 18.849 + uTime * 0.35 + uPointer.x * 1.4) * 0.5 + 0.5;
        float streak2 = cos(vUv.x * 31.415 - uTime * 0.24 - uPointer.y * 1.1) * 0.5 + 0.5;
        float caustics = 0.65 + 0.35 * (streak1 * 0.6 + streak2 * 0.4);

        vec3 tint = mix(uBeamColorB, uBeamColorA, smoothstep(0.1, 0.9, vUv.y));
        float warpBoost = 1.0 + uWarpProgress * 1.65;
        float alpha = lenFade * fresnel * caustics * (0.22 + uWarpProgress * 0.24);

        gl_FragColor = vec4(tint * warpBoost, clamp(alpha, 0.0, 0.85));
      }
    `;

    // Rotate CylinderGeometry along +Z so lookAt aims the cone forward
    const outerBeamGeo = new THREE.CylinderGeometry(0.18, 3.65, 13.5, 48, 1, true);
    outerBeamGeo.translate(0, -6.75, 0);
    outerBeamGeo.rotateX(-Math.PI * 0.5);

    const outerBeamMat = new THREE.ShaderMaterial({
      uniforms: beamUniforms,
      vertexShader: beamVertexShader,
      fragmentShader: beamFragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const outerBeamMesh = new THREE.Mesh(outerBeamGeo, outerBeamMat);
    projectorGroup.add(outerBeamMesh);

    const innerBeamGeo = new THREE.CylinderGeometry(0.07, 1.45, 12.2, 32, 1, true);
    innerBeamGeo.translate(0, -6.1, 0);
    innerBeamGeo.rotateX(-Math.PI * 0.5);

    const innerBeamMat = new THREE.ShaderMaterial({
      uniforms: {
        ...beamUniforms,
        uBeamColorA: { value: new THREE.Color(0xf5f3ff) },
        uBeamColorB: { value: new THREE.Color(0xa78bfa) },
      },
      vertexShader: beamVertexShader,
      fragmentShader: beamFragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const innerBeamMesh = new THREE.Mesh(innerBeamGeo, innerBeamMat);
    projectorGroup.add(innerBeamMesh);

    // Floating GPU Dust & Bokeh Particles inside the projector beam space
    const particleCount = isSoftwareGl ? 90 : 210;
    const particlePositions = new Float32Array(particleCount * 3);
    const particleParams = new Float32Array(particleCount * 3); // size, speed, phase
    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;
      particlePositions[i3] = (Math.random() - 0.5) * 9.5;
      particlePositions[i3 + 1] = (Math.random() - 0.5) * 6.2;
      particlePositions[i3 + 2] = (Math.random() - 0.5) * 6.0;

      particleParams[i3] = 0.75 + Math.random() * 1.9;
      particleParams[i3 + 1] = 0.14 + Math.random() * 0.35;
      particleParams[i3 + 2] = Math.random() * Math.PI * 2;
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
    particleGeo.setAttribute('aParam', new THREE.BufferAttribute(particleParams, 3));

    const particleUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: maxDpr },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uWarpProgress: { value: 0 },
    };

    const particleMat = new THREE.ShaderMaterial({
      uniforms: particleUniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aParam;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform vec2 uPointer;
        uniform float uWarpProgress;

        varying float vAlpha;
        varying float vBeamProximity;

        void main() {
          vec3 pos = position;
          float speed = aParam.y;
          float phase = aParam.z;

          // Gentle upward thermal drift inside the projector beam
          pos.y = mod(pos.y + uTime * speed + 3.1, 6.2) - 3.1;
          pos.x += sin(uTime * 0.45 + phase) * 0.22 + uPointer.x * (0.18 + pos.z * 0.04);
          pos.y += uPointer.y * (0.12 + pos.z * 0.03);
          pos.z += uWarpProgress * 5.8;

          // Highlight motes passing through diagonal projector ray
          float diagDist = abs((pos.y - 2.1) + (pos.x + 2.95) * 0.56);
          vBeamProximity = 1.0 - smoothstep(0.0, 2.35, diagDist);
          float twinkle = 0.52 + 0.48 * sin(uTime * 1.4 + phase * 2.0);
          vAlpha = (0.16 + vBeamProximity * 0.68) * twinkle * (1.0 - uWarpProgress * 0.35);

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = clamp((aParam.x * 16.0 * uPixelRatio) / max(1.0, -mvPosition.z), 1.5, 18.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying float vBeamProximity;

        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float r = length(c);
          if (r > 0.5) discard;
          float softDisc = smoothstep(0.5, 0.06, r);
          vec3 col = mix(vec3(0.58, 0.72, 1.0), vec3(0.95, 0.90, 1.0), vBeamProximity);
          gl_FragColor = vec4(col, softDisc * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const particlePoints = new THREE.Points(particleGeo, particleMat);
    scene.add(particlePoints);

    // Subtle frosted obsidian crystal shard floating off-center for spatial depth
    const crystalGeo = new THREE.OctahedronGeometry(0.44, 0);
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0x090910,
      metalness: 0.15,
      roughness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      ior: 1.48,
      envMapIntensity: 1.8,
      transparent: true,
      opacity: 0.72,
    });
    const crystalMesh = new THREE.Mesh(crystalGeo, crystalMat);
    crystalMesh.position.set(2.35, 0.95, -0.8);
    scene.add(crystalMesh);

    // Post-processing composer (hardware WebGL only; cleanly bypassed on SwiftShader)
    let composer: EffectComposer | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer, {
        frameBufferType: THREE.HalfFloatType,
      });
      composer.addPass(new RenderPass(scene, camera));

      const bloomEffect = new BloomEffect({
        mipmapBlur: true,
        luminanceThreshold: 0.42,
        luminanceSmoothing: 0.28,
        intensity: 0.85,
        radius: 0.72,
      });
      const noiseEffect = new NoiseEffect({ premultiply: true });
      noiseEffect.blendMode.opacity.value = 0.035;
      const vignetteEffect = new VignetteEffect({
        offset: 0.28,
        darkness: 0.62,
      });

      const effectPass = new EffectPass(camera, bloomEffect, noiseEffect, vignetteEffect);
      composer.addPass(effectPass);
    }

    const syncSize = () => {
      const w = Math.max(1, container.clientWidth || window.innerWidth);
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      composer?.setSize(w, h);
    };
    syncSize();

    const pointer = { tx: 0, ty: 0, x: 0, y: 0 };
    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      pointer.tx = (e.clientX / w - 0.5) * 2;
      pointer.ty = (e.clientY / h - 0.5) * 2;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObs = new ResizeObserver(syncSize);
      resizeObs.observe(container);
    } else {
      window.addEventListener('resize', syncSize);
    }

    // GSAP Enter fly-through transition
    let activeTween: gsap.core.Timeline | null = null;
    const transitionState = { camZ: _camBasePos.z, fov: 42, warp: 0 };
    let inEnterTransition = false;

    transitionTriggerRef.current = (onComplete: () => void) => {
      if (isReducedMotion || isSoftwareGl) {
        onComplete();
        return;
      }
      inEnterTransition = true;
      engineStateRef.current.paused = false;
      engineStateRef.current.resumeLoop?.();

      activeTween?.kill();
      activeTween = gsap.timeline({
        onComplete: () => {
          inEnterTransition = false;
          onComplete();
        },
      });
      activeTween.to(transitionState, {
        camZ: 2.35,
        fov: 54,
        warp: 1,
        duration: 0.42,
        ease: 'power3.in',
      });
    };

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
      if (isDisposed) return;
      if (engineStateRef.current.paused && !inEnterTransition) return;

      const rawDt = (now - lastNow) * 0.001;
      lastNow = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      if (!isReducedMotion) {
        elapsed += dt;
      }

      // Smooth damped pointer inertia
      const dampLambda = 4.6;
      pointer.x = THREE.MathUtils.damp(pointer.x, pointer.tx, dampLambda, dt);
      pointer.y = THREE.MathUtils.damp(pointer.y, pointer.ty, dampLambda, dt);

      beamUniforms.uTime.value = elapsed;
      beamUniforms.uPointer.value.set(pointer.x, pointer.y);
      beamUniforms.uWarpProgress.value = transitionState.warp;

      particleUniforms.uTime.value = elapsed;
      particleUniforms.uPointer.value.set(pointer.x, pointer.y);
      particleUniforms.uWarpProgress.value = transitionState.warp;

      // Cursor-lerped rim light & camera drift (Zero-GC)
      _rimTarget.set(-2.4 + pointer.x * 1.15, 2.2 - pointer.y * 0.85, 2.8);
      rimLight.position.lerp(_rimTarget, 0.08);
      accentCyanLight.position.x = 2.8 - pointer.x * 0.9;
      accentCyanLight.position.y = -1.6 + pointer.y * 0.7;

      crystalMesh.rotation.y = elapsed * 0.22 + pointer.x * 0.45;
      crystalMesh.rotation.x = Math.sin(elapsed * 0.31) * 0.25 + pointer.y * 0.3;

      camera.position.set(
        _camBasePos.x + pointer.x * 0.28,
        _camBasePos.y - pointer.y * 0.16,
        transitionState.camZ
      );
      if (Math.abs(camera.fov - transitionState.fov) > 0.05) {
        camera.fov = transitionState.fov;
        camera.updateProjectionMatrix();
      }
      camera.lookAt(pointer.x * 0.1, -pointer.y * 0.06, -0.6);

      if (composer) {
        composer.render(dt);
      } else {
        renderer.render(scene, camera);
      }

      if (!isReducedMotion || inEnterTransition) {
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

    // Draw initial frame immediately and kick off loop
    if (!engineStateRef.current.paused) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      isDisposed = true;
      transitionTriggerRef.current = null;
      activeTween?.kill();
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
      data-testid="lobby-webgl-stage"
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none select-none bg-black"
    />
  );
});

CinemaProjectorCanvas.displayName = 'CinemaProjectorCanvas';
