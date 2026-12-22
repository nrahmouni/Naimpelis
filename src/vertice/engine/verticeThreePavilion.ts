import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  LIGHT_SCENES,
  type LightTemperatureId,
  type PavilionCameraPreset,
} from '../data/verticeCatalog';

export interface VerticePavilionController {
  setLightTemperature: (id: LightTemperatureId) => void;
  setLightAzimuth: (degrees: number) => void;
  setCameraPreset: (preset: PavilionCameraPreset) => void;
  resetView: () => void;
  dispose: () => void;
}

interface CameraTargetPair {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

const CAMERA_PRESETS: Record<PavilionCameraPreset, CameraTargetPair> = {
  facade: {
    pos: new THREE.Vector3(7.6, 3.35, 8.8),
    target: new THREE.Vector3(0.15, 1.55, 0.0),
  },
  courtyard: {
    pos: new THREE.Vector3(-4.2, 2.05, 6.9),
    target: new THREE.Vector3(0.5, 1.45, -0.5),
  },
  aerial: {
    pos: new THREE.Vector3(6.8, 8.9, 6.2),
    target: new THREE.Vector3(0.0, 1.1, 0.0),
  },
};

function createBoardFormedConcreteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  ctx.fillStyle = '#484642';
  ctx.fillRect(0, 0, 512, 512);

  // Horizontal concrete formwork plank seams
  const plankCount = 12;
  const plankH = 512 / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const shade = 64 + ((i * 19) % 14);
    ctx.fillStyle = `rgb(${shade}, ${shade - 1}, ${shade - 4})`;
    ctx.fillRect(0, i * plankH, 512, plankH - 2);
    ctx.fillStyle = 'rgba(18, 17, 16, 0.55)';
    ctx.fillRect(0, (i + 1) * plankH - 2, 512, 2);
  }

  // Subtle mineral aggregate grain
  for (let i = 0; i < 3800; i++) {
    const x = (i * 173) % 512;
    const y = (i * 281) % 512;
    const alpha = 0.03 + ((i * 13) % 10) * 0.004;
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,250,240,${alpha})` : `rgba(12,12,12,${alpha})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Architectural formwork tie-rod recesses
  const tieX = [96, 256, 416];
  const tieY = [108, 256, 404];
  for (const x of tieX) {
    for (const y of tieY) {
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(16, 15, 14, 0.72)';
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 1);
  return texture;
}

function createCortenSteelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#723A22');
  grad.addColorStop(0.55, '#592B19');
  grad.addColorStop(1, '#431F13');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1600; i++) {
    const x = (i * 97) % 256;
    const y = (i * 151) % 256;
    const w = 2 + (i % 5);
    const h = 4 + (i % 14);
    ctx.fillStyle =
      i % 3 === 0 ? 'rgba(196, 102, 48, 0.09)' : 'rgba(28, 12, 7, 0.11)';
    ctx.fillRect(x, y, w, h);
  }

  // Vertical steel panel joints
  ctx.fillStyle = 'rgba(14, 8, 6, 0.55)';
  ctx.fillRect(84, 0, 2, 256);
  ctx.fillRect(170, 0, 2, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function createLightBeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(255, 240, 200, 0.85)');
  grad.addColorStop(0.42, 'rgba(255, 210, 140, 0.35)');
  grad.addColorStop(1, 'rgba(255, 190, 100, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createRadialLightPoolTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 124);
  grad.addColorStop(0, 'rgba(255, 224, 150, 0.72)');
  grad.addColorStop(0.45, 'rgba(245, 168, 56, 0.28)');
  grad.addColorStop(0.8, 'rgba(217, 119, 6, 0.06)');
  grad.addColorStop(1, 'rgba(217, 119, 6, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
  if (!debugExt) return false;
  const rendererName = String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) ?? '');
  return /SwiftShader|llvmpipe|Software|Mesa OffScreen/i.test(rendererName);
}

export function mountVerticePavilion(
  container: HTMLElement
): VerticePavilionController {
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const width = Math.max(container.clientWidth, 320);
  const height = Math.max(container.clientHeight, 320);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  const isSoftwareGl = detectSoftwareGl(renderer.getContext());
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = LIGHT_SCENES[0].exposure;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(LIGHT_SCENES[0].backgroundHex);
  scene.fog = new THREE.FogExp2(LIGHT_SCENES[0].fogColor, 0.032);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 80);
  camera.position.copy(CAMERA_PRESETS.facade.pos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(CAMERA_PRESETS.facade.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 5.2;
  controls.maxDistance = 16.5;
  controls.minPolarAngle = 0.28;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.update();

  // Procedural architectural textures & materials
  const concreteTexture = createBoardFormedConcreteTexture();
  const cortenTexture = createCortenSteelTexture();
  const beamTexture = createLightBeamTexture();
  const poolTexture = createRadialLightPoolTexture();

  const concreteMat = new THREE.MeshStandardMaterial({
    map: concreteTexture,
    roughness: 0.86,
    metalness: 0.04,
    color: new THREE.Color('#B5B0A6'),
  });

  const darkBasaltMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#191A1C'),
    roughness: 0.52,
    metalness: 0.14,
  });

  const cortenMat = new THREE.MeshStandardMaterial({
    map: cortenTexture,
    roughness: 0.78,
    metalness: 0.28,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#D3A453'),
    roughness: 0.24,
    metalness: 0.92,
  });

  const blackenedSteelMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#18181A'),
    roughness: 0.36,
    metalness: 0.82,
  });

  const waterMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#0E1115'),
    roughness: 0.06,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 0.96,
  });

  const flutedGlassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#E8E4DA'),
    roughness: 0.18,
    metalness: 0.0,
    transmission: isSoftwareGl ? 0 : 0.72,
    transparent: true,
    opacity: isSoftwareGl ? 0.46 : 0.88,
    ior: 1.5,
    thickness: 0.25,
  });

  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTexture,
    color: new THREE.Color(LIGHT_SCENES[0].beamColor),
    transparent: true,
    opacity: LIGHT_SCENES[0].beamOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const poolGlowMat = new THREE.MeshBasicMaterial({
    map: poolTexture,
    color: new THREE.Color(LIGHT_SCENES[0].beamColor),
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const pavilion = new THREE.Group();
  scene.add(pavilion);

  // Subtle architectural ground plane extending into fog
  const horizonFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#0E0E10'),
      roughness: 0.92,
      metalness: 0.05,
    })
  );
  horizonFloor.rotation.x = -Math.PI / 2;
  horizonFloor.position.y = -0.02;
  horizonFloor.receiveShadow = true;
  pavilion.add(horizonFloor);

  // 1. Stepped dark basalt architectural plinth
  const lowerPlinth = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.22, 8.6), darkBasaltMat);
  lowerPlinth.position.set(0, 0.11, 0);
  lowerPlinth.receiveShadow = true;
  pavilion.add(lowerPlinth);

  const upperTerrace = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.16, 7.6), concreteMat);
  upperTerrace.position.set(0, 0.3, 0);
  upperTerrace.receiveShadow = true;
  upperTerrace.castShadow = true;
  pavilion.add(upperTerrace);

  // 2. Recessed reflecting water basin & blackened steel coping frame
  const basinFrame = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.12, 3.6), blackenedSteelMat);
  basinFrame.position.set(1.15, 0.37, 0.65);
  basinFrame.receiveShadow = true;
  pavilion.add(basinFrame);

  const waterSurface = new THREE.Mesh(new THREE.PlaneGeometry(4.65, 3.35, 16, 16), waterMat);
  waterSurface.rotation.x = -Math.PI / 2;
  waterSurface.position.set(1.15, 0.435, 0.65);
  waterSurface.receiveShadow = true;
  pavilion.add(waterSurface);

  // 3. Rear board-formed concrete monolith wall
  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(8.6, 3.85, 0.46), concreteMat);
  rearWall.position.set(-0.55, 2.28, -2.25);
  rearWall.castShadow = true;
  rearWall.receiveShadow = true;
  pavilion.add(rearWall);

  // 4. Cantilevered split roof slab forming a linear skylight oculus
  const roofRear = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.36, 2.25), concreteMat);
  roofRear.position.set(0.35, 4.18, -1.65);
  roofRear.castShadow = true;
  roofRear.receiveShadow = true;
  pavilion.add(roofRear);

  const roofFront = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.36, 2.35), concreteMat);
  roofFront.position.set(0.35, 4.18, 1.48);
  roofFront.castShadow = true;
  roofFront.receiveShadow = true;
  pavilion.add(roofFront);

  // Steel tie ribs closing the skylight slot at both ends
  const roofTieLeft = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 1.1), blackenedSteelMat);
  roofTieLeft.position.set(-4.22, 4.18, -0.08);
  pavilion.add(roofTieLeft);

  const roofTieRight = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 1.1), blackenedSteelMat);
  roofTieRight.position.set(4.92, 4.18, -0.08);
  pavilion.add(roofTieRight);

  // 5. Flanking Corten architectural baffle wall on left
  const cortenWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.65, 4.2), cortenMat);
  cortenWall.position.set(-3.75, 2.2, -0.15);
  cortenWall.castShadow = true;
  cortenWall.receiveShadow = true;
  pavilion.add(cortenWall);

  // 6. Vertical fluted glass louver screen along right edge
  const glassGroup = new THREE.Group();
  const louverGeo = new THREE.BoxGeometry(0.05, 3.55, 0.24);
  for (let i = 0; i < 9; i++) {
    const fin = new THREE.Mesh(louverGeo, flutedGlassMat);
    fin.position.set(4.45, 2.18, -1.85 + i * 0.42);
    fin.rotation.y = 0.22;
    glassGroup.add(fin);
  }
  const glassTopTrack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 3.8), blackenedSteelMat);
  glassTopTrack.position.set(4.45, 3.98, -0.17);
  glassGroup.add(glassTopTrack);
  pavilion.add(glassGroup);

  // 7. Suspended brushed-brass sculptural light monolith hovering over the basin
  const monolithGroup = new THREE.Group();
  monolithGroup.position.set(1.05, 2.12, 0.45);

  const brassCore = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.56, 0.44), brassMat);
  brassCore.castShadow = true;
  brassCore.receiveShadow = true;
  monolithGroup.add(brassCore);

  // Underside recessed warm diffuser strip
  const diffuserMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FDE68A'),
  });
  const diffuserStrip = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.03, 0.22), diffuserMat);
  diffuserStrip.position.set(0, -0.285, 0);
  monolithGroup.add(diffuserStrip);

  // Twin hairline suspension cables
  const cableGeo = new THREE.CylinderGeometry(0.012, 0.012, 1.85, 8);
  const cableLeft = new THREE.Mesh(cableGeo, blackenedSteelMat);
  cableLeft.position.set(-0.88, 1.12, 0);
  monolithGroup.add(cableLeft);

  const cableRight = new THREE.Mesh(cableGeo, blackenedSteelMat);
  cableRight.position.set(0.88, 1.12, 0);
  monolithGroup.add(cableRight);

  pavilion.add(monolithGroup);

  // 8. Architectural stone bench & human-scale reference plinth
  const stoneBench = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 0.58), darkBasaltMat);
  stoneBench.position.set(-1.95, 0.59, 1.55);
  stoneBench.castShadow = true;
  stoneBench.receiveShadow = true;
  pavilion.add(stoneBench);

  const scaleStele = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.72, 0.22), blackenedSteelMat);
  scaleStele.position.set(-2.35, 1.24, -0.45);
  scaleStele.castShadow = true;
  pavilion.add(scaleStele);

  // 9. Volumetric tungsten light beam from skylight aperture + water specular pool
  const beamRig = new THREE.Group();
  beamRig.position.set(0.65, 4.12, 0.0);
  pavilion.add(beamRig);

  const beamConeGeo = new THREE.CylinderGeometry(0.45, 1.78, 4.15, 24, 1, true);
  beamConeGeo.translate(0, -2.075, 0);
  const beamMesh = new THREE.Mesh(beamConeGeo, beamMat);
  beamRig.add(beamMesh);

  const poolGlow = new THREE.Mesh(new THREE.CircleGeometry(1.55, 32), poolGlowMat);
  poolGlow.rotation.x = -Math.PI / 2;
  poolGlow.position.set(0.65, 0.445, 0.35);
  pavilion.add(poolGlow);

  // Lighting Rig (3-point architectural setup + dynamic directional skylight)
  const ambientLight = new THREE.HemisphereLight(
    new THREE.Color('#D6CFC4'),
    new THREE.Color(LIGHT_SCENES[0].ambientColor),
    0.75
  );
  scene.add(ambientLight);

  const keyLight = new THREE.SpotLight(
    new THREE.Color(LIGHT_SCENES[0].keyColor),
    LIGHT_SCENES[0].keyIntensity * 14,
    28,
    Math.PI * 0.24,
    0.62,
    1.35
  );
  keyLight.position.set(1.8, 7.6, 1.4);
  keyLight.target.position.set(0.75, 0.4, 0.35);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0004;
  }
  scene.add(keyLight);
  scene.add(keyLight.target);

  const fillLight = new THREE.DirectionalLight(new THREE.Color('#94A3B8'), 0.65);
  fillLight.position.set(-7.5, 4.2, 6.2);
  scene.add(fillLight);

  const monolithBounce = new THREE.PointLight(new THREE.Color('#F59E0B'), 2.8, 6.5, 1.8);
  monolithBounce.position.set(1.05, 1.68, 0.45);
  scene.add(monolithBounce);

  // Interactive target state
  let targetScene = LIGHT_SCENES[0];
  let targetAzimuthDeg = 14;
  let currentAzimuthDeg = 14;
  let pointerOffsetX = 0;
  let pointerOffsetY = 0;

  let desiredCameraPos: THREE.Vector3 | null = null;
  let desiredCameraTarget: THREE.Vector3 | null = null;

  const stopCameraLerp = () => {
    desiredCameraPos = null;
    desiredCameraTarget = null;
  };
  controls.addEventListener('start', stopCameraLerp);

  const onPointerMove = (event: PointerEvent) => {
    if (reducedMotion) return;
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointerOffsetX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    pointerOffsetY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
  };
  renderer.domElement.addEventListener('pointermove', onPointerMove, { passive: true });

  // ResizeObserver
  const resizeObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const nextW = Math.max(Math.floor(entry.contentRect.width), 280);
      const nextH = Math.max(Math.floor(entry.contentRect.height), 280);
      camera.aspect = nextW / nextH;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, nextH);
    }
  });
  resizeObserver.observe(container);

  // Visibility pause when off-screen
  let isVisible = true;
  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      isVisible = entries.some((entry) => entry.isIntersecting);
    },
    { threshold: 0.05 }
  );
  intersectionObserver.observe(container);

  // Animation loop with software GL pacing
  let disposed = false;
  let rafId = 0;
  let paceTimer = 0;
  let lastTime = performance.now();
  const targetBgColor = new THREE.Color(targetScene.backgroundHex);
  const targetKeyColor = new THREE.Color(targetScene.keyColor);
  const targetBeamColor = new THREE.Color(targetScene.beamColor);
  const targetFogColor = new THREE.Color(targetScene.fogColor);

  const scheduleNextFrame = () => {
    if (disposed) return;
    if (isSoftwareGl) {
      paceTimer = window.setTimeout(() => {
        if (!disposed) rafId = window.requestAnimationFrame(animate);
      }, 24);
    } else {
      rafId = window.requestAnimationFrame(animate);
    }
  };

  const animate = (now: number) => {
    if (disposed) return;
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    if (isVisible) {
      // Smoothly transition light angle & pointer tracking
      const effectiveAzimuth = targetAzimuthDeg + pointerOffsetX * 7.5;
      currentAzimuthDeg = THREE.MathUtils.damp(currentAzimuthDeg, effectiveAzimuth, 4.5, dt);
      const rad = THREE.MathUtils.degToRad(currentAzimuthDeg);

      beamRig.rotation.z = rad;
      beamRig.rotation.x = THREE.MathUtils.damp(
        beamRig.rotation.x,
        0.12 + pointerOffsetY * 0.08,
        4.2,
        dt
      );

      const poolX = 0.65 + Math.sin(rad) * 3.45;
      const poolZ = 0.35 + Math.sin(beamRig.rotation.x) * 1.4;
      poolGlow.position.x = poolX;
      poolGlow.position.z = poolZ;

      keyLight.position.x = 0.65 - Math.sin(rad) * 2.8;
      keyLight.position.z = 0.25 - Math.sin(beamRig.rotation.x) * 1.8;
      keyLight.target.position.set(poolX, 0.4, poolZ);
      keyLight.target.updateMatrixWorld();

      // Smooth lighting mood transitions
      targetBgColor.set(targetScene.backgroundHex);
      targetKeyColor.set(targetScene.keyColor);
      targetBeamColor.set(targetScene.beamColor);
      targetFogColor.set(targetScene.fogColor);

      if (scene.background instanceof THREE.Color) {
        scene.background.lerp(targetBgColor, 1 - Math.exp(-5 * dt));
      }
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.lerp(targetFogColor, 1 - Math.exp(-5 * dt));
      }
      keyLight.color.lerp(targetKeyColor, 1 - Math.exp(-5 * dt));
      keyLight.intensity = THREE.MathUtils.damp(
        keyLight.intensity,
        targetScene.keyIntensity * 14,
        4.5,
        dt
      );
      beamMat.color.lerp(targetBeamColor, 1 - Math.exp(-5 * dt));
      beamMat.opacity = THREE.MathUtils.damp(beamMat.opacity, targetScene.beamOpacity, 4.5, dt);
      poolGlowMat.color.lerp(targetBeamColor, 1 - Math.exp(-5 * dt));
      monolithBounce.color.lerp(targetKeyColor, 1 - Math.exp(-5 * dt));
      renderer.toneMappingExposure = THREE.MathUtils.damp(
        renderer.toneMappingExposure,
        targetScene.exposure,
        4.5,
        dt
      );

      // Subtle architectural breathing of suspended brass monolith
      if (!reducedMotion) {
        const t = now * 0.001;
        monolithGroup.position.y = 2.12 + Math.sin(t * 0.85) * 0.035;
        monolithGroup.rotation.y = Math.sin(t * 0.4) * 0.02;
      }

      // Smooth camera preset interpolation
      if (desiredCameraPos && desiredCameraTarget) {
        const alpha = 1 - Math.exp(-5.2 * dt);
        camera.position.lerp(desiredCameraPos, alpha);
        controls.target.lerp(desiredCameraTarget, alpha);
        if (
          camera.position.distanceTo(desiredCameraPos) < 0.025 &&
          controls.target.distanceTo(desiredCameraTarget) < 0.025
        ) {
          desiredCameraPos = null;
          desiredCameraTarget = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    }

    scheduleNextFrame();
  };

  rafId = window.requestAnimationFrame(animate);

  return {
    setLightTemperature(id: LightTemperatureId) {
      const found = LIGHT_SCENES.find((s) => s.id === id);
      if (found) targetScene = found;
    },
    setLightAzimuth(degrees: number) {
      targetAzimuthDeg = Math.max(-40, Math.min(40, degrees));
    },
    setCameraPreset(preset: PavilionCameraPreset) {
      const targetPair = CAMERA_PRESETS[preset];
      desiredCameraPos = targetPair.pos.clone();
      desiredCameraTarget = targetPair.target.clone();
    },
    resetView() {
      targetScene = LIGHT_SCENES[0];
      targetAzimuthDeg = 14;
      desiredCameraPos = CAMERA_PRESETS.facade.pos.clone();
      desiredCameraTarget = CAMERA_PRESETS.facade.target.clone();
    },
    dispose() {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      if (paceTimer) window.clearTimeout(paceTimer);
      controls.removeEventListener('start', stopCameraLerp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();
      concreteTexture.dispose();
      cortenTexture.dispose();
      beamTexture.dispose();
      poolTexture.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
