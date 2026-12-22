import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import type { SolidoFinishSpec } from '../data/solidoCatalog';

export type CameraPresetId = 'hero' | 'top' | 'detail';

export interface SolidoSceneController {
  setExplodedTarget: (value: number) => void;
  setFinish: (finish: SolidoFinishSpec) => void;
  setCameraPreset: (preset: CameraPresetId) => void;
  setPointerTilt: (nx: number, ny: number) => void;
  setReducedMotion: (reduced: boolean) => void;
  dispose: () => void;
}

const CAMERA_PRESETS: Record<CameraPresetId, { pos: [number, number, number]; target: [number, number, number] }> = {
  hero: { pos: [4.25, 3.15, 4.85], target: [0, 0.32, 0] },
  top: { pos: [0.05, 5.4, 0.95], target: [0, 0.15, 0] },
  detail: { pos: [2.4, 1.55, 2.55], target: [0.55, 0.35, -0.1] },
};

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  const r = Math.min(radius, width / 2, height / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + width - r, y);
  s.quadraticCurveTo(x + width, y, x + width, y + r);
  s.lineTo(x + width, y + height - r);
  s.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  s.lineTo(x + r, y + height);
  s.quadraticCurveTo(x, y + height, x, y + height - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function createPcbTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#14171A';
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = 'rgba(218, 174, 92, 0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const y = 22 + i * 16;
      ctx.beginPath();
      ctx.moveTo(24, y);
      ctx.lineTo(140 + (i % 4) * 28, y);
      ctx.lineTo(165 + (i % 4) * 28, y + (i % 2 === 0 ? 10 : -10));
      ctx.lineTo(486, y + (i % 2 === 0 ? 10 : -10));
      ctx.stroke();
    }

    ctx.fillStyle = '#D8AE5C';
    for (let x = 36; x <= 476; x += 28) {
      ctx.beginPath();
      ctx.arc(x, 18, 3, 0, Math.PI * 2);
      ctx.arc(x, 238, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#20242A';
    ctx.fillRect(190, 78, 128, 96);
    ctx.strokeStyle = '#E5BE72';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(190, 78, 128, 96);

    ctx.fillStyle = '#F3F1EC';
    ctx.font = '700 13px monospace';
    ctx.fillText('SOLIDO DSP-32', 202, 122);
    ctx.fillStyle = '#FF4D00';
    ctx.font = '600 10px monospace';
    ctx.fillText('192KHZ · REV 04', 204, 144);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createGrilleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#B8B5AD';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#18191B';
    const step = 16;
    for (let y = 12; y < 250; y += step) {
      for (let x = 12; x < 250; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 120);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function drawOledWaveform(ctx: CanvasRenderingContext2D, phase: number, exploded: number): void {
  ctx.fillStyle = '#090A0C';
  ctx.fillRect(0, 0, 384, 160);

  // Subtle calibration grid
  ctx.strokeStyle = 'rgba(243, 241, 236, 0.12)';
  ctx.lineWidth = 1;
  for (let x = 48; x < 384; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 28);
    ctx.lineTo(x, 132);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(16, 80);
  ctx.lineTo(368, 80);
  ctx.stroke();

  // Header metadata inside hardware screen
  ctx.fillStyle = '#E8E6DF';
  ctx.font = '700 13px monospace';
  ctx.fillText('S-01 FIELD', 18, 22);
  ctx.fillStyle = '#FF4D00';
  ctx.fillText(`440 Hz  EXP ${Math.round(exploded * 100)}%`, 204, 22);

  // Dynamic harmonic wave
  ctx.strokeStyle = '#F8F7F2';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  const amp = 28 + exploded * 12;
  for (let x = 18; x <= 366; x += 3) {
    const t = (x - 18) / 348;
    const env = Math.sin(t * Math.PI);
    const y =
      80 +
      Math.sin(t * Math.PI * 4 + phase) * amp * env +
      Math.sin(t * Math.PI * 10 - phase * 1.4) * (amp * 0.26) * env;
    if (x === 18) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Footer readout
  ctx.fillStyle = 'rgba(232, 230, 223, 0.65)';
  ctx.font = '500 11px monospace';
  ctx.fillText('FM-4V · 32BIT · 1.8MS', 18, 148);
}

function buildKnobGeometry(): THREE.LatheGeometry {
  const points = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.185, 0),
    new THREE.Vector2(0.185, 0.045),
    new THREE.Vector2(0.148, 0.055),
    new THREE.Vector2(0.148, 0.24),
    new THREE.Vector2(0.132, 0.265),
    new THREE.Vector2(0.001, 0.265),
  ];
  return new THREE.LatheGeometry(points, 36);
}

export function mountSolidoThreeScene(
  container: HTMLDivElement,
  initialFinish: SolidoFinishSpec
): SolidoSceneController {
  const isSoftwareGl = detectSoftwareWebGL();
  const width = Math.max(container.clientWidth, 320);
  const height = Math.max(container.clientHeight, 320);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0E0E0D');
  scene.fog = new THREE.Fog('#0E0E0D', 9.5, 20);

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 45);
  camera.position.set(...CAMERA_PRESETS.hero.pos);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  // Studio 3-point warm/cool lighting rig
  const hemiLight = new THREE.HemisphereLight('#D8E2F0', '#24221F', 0.72);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#FFF3E2', 2.15);
  keyLight.position.set(4.5, 6.2, 4.2);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 16;
  keyLight.shadow.camera.left = -4;
  keyLight.shadow.camera.right = 4;
  keyLight.shadow.camera.top = 4;
  keyLight.shadow.camera.bottom = -4;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight('#B9D2FF', 1.05);
  rimLight.position.set(-4.2, 3.2, -3.8);
  scene.add(rimLight);

  if (!isSoftwareGl) {
    RectAreaLightUniformsLib.init();
    const softbox = new THREE.RectAreaLight('#FFFFFF', 2.4, 4.5, 2.2);
    softbox.position.set(-1.5, 4.4, 2.2);
    softbox.lookAt(0, 0.2, 0);
    scene.add(softbox);
  }

  // Ground contact shadow plane (prevents floating look)
  const contactTex = createContactShadowTexture();
  const contactShadowGeo = new THREE.PlaneGeometry(5.6, 3.4);
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });
  const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = -0.02;
  scene.add(contactShadow);

  // Subtle architectural studio floor grid
  const studioPlaneGeo = new THREE.PlaneGeometry(24, 24);
  const studioPlaneMat = new THREE.MeshStandardMaterial({
    color: '#121211',
    roughness: 0.92,
    metalness: 0.06,
  });
  const studioPlane = new THREE.Mesh(studioPlaneGeo, studioPlaneMat);
  studioPlane.rotation.x = -Math.PI / 2;
  studioPlane.position.y = -0.04;
  studioPlane.receiveShadow = !isSoftwareGl;
  scene.add(studioPlane);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // Materials (varied roughness & metalness >= 0.25 delta between adjacent parts)
  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    color: initialFinish.bodyHex,
    roughness: initialFinish.roughness,
    metalness: initialFinish.metalness,
    clearcoat: 0.14,
    clearcoatRoughness: 0.4,
  });

  const lowerPanMaterial = new THREE.MeshStandardMaterial({
    color: '#191A1D',
    roughness: 0.78,
    metalness: 0.22,
  });

  const knobMetalMaterial = new THREE.MeshPhysicalMaterial({
    color: '#D5D4CE',
    roughness: 0.22,
    metalness: 0.92,
    anisotropy: 0.65,
  });

  const accentKnobMaterial = new THREE.MeshPhysicalMaterial({
    color: initialFinish.accentHex,
    roughness: 0.25,
    metalness: 0.72,
    clearcoat: 0.35,
    clearcoatRoughness: 0.25,
  });

  const brassMaterial = new THREE.MeshStandardMaterial({
    color: '#C9A45C',
    roughness: 0.26,
    metalness: 0.9,
  });

  const keycapMaterial = new THREE.MeshStandardMaterial({
    color: '#2B2C30',
    roughness: 0.72,
    metalness: 0.08,
  });

  const rubberMaterial = new THREE.MeshStandardMaterial({
    color: '#111112',
    roughness: 0.94,
    metalness: 0.02,
  });

  const pcbTex = createPcbTexture(maxAniso);
  const pcbMaterial = new THREE.MeshStandardMaterial({
    map: pcbTex,
    roughness: 0.62,
    metalness: 0.18,
  });

  const grilleTex = createGrilleTexture(maxAniso);
  const grilleMaterial = new THREE.MeshStandardMaterial({
    map: grilleTex,
    roughness: 0.42,
    metalness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const oledCanvas = document.createElement('canvas');
  oledCanvas.width = 384;
  oledCanvas.height = 160;
  const oledCtx = oledCanvas.getContext('2d');
  if (oledCtx) drawOledWaveform(oledCtx, 0, 0);
  const oledTex = new THREE.CanvasTexture(oledCanvas);
  oledTex.colorSpace = THREE.SRGBColorSpace;
  oledTex.anisotropy = maxAniso;

  const oledMaterial = new THREE.MeshBasicMaterial({
    map: oledTex,
    toneMapped: false,
  });

  const sapphireGlassMaterial = new THREE.MeshPhysicalMaterial({
    color: '#FFFFFF',
    roughness: 0.05,
    metalness: 0,
    transmission: isSoftwareGl ? 0 : 0.9,
    transparent: true,
    opacity: isSoftwareGl ? 0.22 : 1,
    ior: 1.77,
    thickness: 0.18,
    clearcoat: 1.0,
    depthWrite: false,
  });

  const indicatorMaterial = new THREE.MeshBasicMaterial({ color: '#F4F2EC' });

  // Root composite hardware assembly (bottom-center grounded at y = 0)
  const synthRoot = new THREE.Group();
  scene.add(synthRoot);

  // Layer 1: Base pan + rubber feet
  const baseGroup = new THREE.Group();
  synthRoot.add(baseGroup);

  const footGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.06, 24);
  const footCoords: readonly [number, number][] = [
    [-1.42, -0.72],
    [1.42, -0.72],
    [-1.42, 0.72],
    [1.42, 0.72],
  ];
  for (const [fx, fz] of footCoords) {
    const foot = new THREE.Mesh(footGeo, rubberMaterial);
    foot.position.set(fx, 0.03, fz);
    foot.castShadow = !isSoftwareGl;
    baseGroup.add(foot);
  }

  const baseShape = createRoundedRectShape(3.45, 1.92, 0.18);
  const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 3,
  });
  baseGeo.rotateX(Math.PI / 2);
  const baseMesh = new THREE.Mesh(baseGeo, lowerPanMaterial);
  baseMesh.position.y = 0.21;
  baseMesh.castShadow = !isSoftwareGl;
  baseMesh.receiveShadow = !isSoftwareGl;
  baseGroup.add(baseMesh);

  // Layer 2: Internal DSP PCB + Instanced SMD chips + Brass acoustic chamber
  const pcbGroup = new THREE.Group();
  synthRoot.add(pcbGroup);

  const pcbBoardGeo = new THREE.BoxGeometry(3.16, 0.045, 1.66);
  const pcbBoard = new THREE.Mesh(pcbBoardGeo, pcbMaterial);
  pcbBoard.position.y = 0.25;
  pcbGroup.add(pcbBoard);

  const smdGeo = new THREE.BoxGeometry(0.08, 0.04, 0.05);
  const smdCount = 24;
  const smdInstanced = new THREE.InstancedMesh(smdGeo, brassMaterial, smdCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < smdCount; i++) {
    const col = i % 8;
    const row = Math.floor(i / 8);
    dummy.position.set(-1.26 + col * 0.36, 0.295, -0.58 + row * 0.56);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    smdInstanced.setMatrixAt(i, dummy.matrix);
  }
  smdInstanced.instanceMatrix.needsUpdate = true;
  smdInstanced.computeBoundingSphere();
  pcbGroup.add(smdInstanced);

  const brassChamberGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.07, 32);
  const brassChamber = new THREE.Mesh(brassChamberGeo, brassMaterial);
  brassChamber.position.set(-1.12, 0.3, -0.35);
  pcbGroup.add(brassChamber);

  // Layer 3: Upper CNC Unibody Chassis + Speaker Grille + Side I/O Jacks
  const chassisGroup = new THREE.Group();
  synthRoot.add(chassisGroup);

  const upperShape = createRoundedRectShape(3.52, 1.98, 0.2);
  const upperGeo = new THREE.ExtrudeGeometry(upperShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 4,
  });
  upperGeo.rotateX(Math.PI / 2);
  const upperMesh = new THREE.Mesh(upperGeo, bodyMaterial);
  upperMesh.position.y = 0.44;
  upperMesh.castShadow = !isSoftwareGl;
  upperMesh.receiveShadow = !isSoftwareGl;
  chassisGroup.add(upperMesh);

  // Acoustic grille patch on top-left
  const grilleGeo = new THREE.PlaneGeometry(0.68, 0.68);
  const grilleMesh = new THREE.Mesh(grilleGeo, grilleMaterial);
  grilleMesh.rotation.x = -Math.PI / 2;
  grilleMesh.position.set(-1.22, 0.484, -0.38);
  chassisGroup.add(grilleMesh);

  // Side machined audio jacks (brass rings)
  const jackGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.06, 20);
  jackGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const jack = new THREE.Mesh(jackGeo, brassMaterial);
    jack.position.set(1.78, 0.34, -0.45 + i * 0.28);
    chassisGroup.add(jack);
  }

  // Layer 4: OLED Screen + Sapphire Glass + 7 Lathed Knobs + 16 Instanced Keys
  const controlsGroup = new THREE.Group();
  synthRoot.add(controlsGroup);

  // Recessed OLED bezel
  const bezelGeo = new THREE.BoxGeometry(1.16, 0.03, 0.56);
  const bezelMesh = new THREE.Mesh(bezelGeo, lowerPanMaterial);
  bezelMesh.position.set(-0.22, 0.48, -0.44);
  controlsGroup.add(bezelMesh);

  const oledPlaneGeo = new THREE.PlaneGeometry(1.06, 0.46);
  const oledMesh = new THREE.Mesh(oledPlaneGeo, oledMaterial);
  oledMesh.rotation.x = -Math.PI / 2;
  oledMesh.position.set(-0.22, 0.498, -0.44);
  controlsGroup.add(oledMesh);

  const glassGeo = new THREE.BoxGeometry(1.1, 0.02, 0.5);
  const glassMesh = new THREE.Mesh(glassGeo, sapphireGlassMaterial);
  glassMesh.position.set(-0.22, 0.515, -0.44);
  glassMesh.renderOrder = 4;
  controlsGroup.add(glassMesh);

  // 6 Brushed Metal Rotary Encoders + 1 Signal Orange Master Encoder
  const knobGeo = buildKnobGeometry();
  const indicatorGeo = new THREE.BoxGeometry(0.018, 0.012, 0.085);
  const knobPositions: readonly { x: number; z: number; accent: boolean }[] = [
    { x: 0.66, z: -0.48, accent: false },
    { x: 1.24, z: -0.48, accent: true },
    { x: -1.18, z: 0.22, accent: false },
    { x: -0.64, z: 0.22, accent: false },
    { x: -0.1, z: 0.22, accent: false },
    { x: 0.44, z: 0.22, accent: false },
    { x: 1.24, z: 0.22, accent: false },
  ];

  const rotaryKnobs: THREE.Group[] = [];
  knobPositions.forEach((kp, idx) => {
    const kGroup = new THREE.Group();
    kGroup.position.set(kp.x, 0.482, kp.z);
    const body = new THREE.Mesh(knobGeo, kp.accent ? accentKnobMaterial : knobMetalMaterial);
    body.castShadow = !isSoftwareGl;
    body.receiveShadow = !isSoftwareGl;
    kGroup.add(body);

    const ind = new THREE.Mesh(indicatorGeo, indicatorMaterial);
    ind.position.set(0, 0.268, -0.06);
    kGroup.add(ind);

    kGroup.rotation.y = (idx - 3) * 0.45;
    rotaryKnobs.push(kGroup);
    controlsGroup.add(kGroup);
  });

  // 16 Tactile Keys via InstancedMesh
  const keyGeo = new THREE.CylinderGeometry(0.082, 0.09, 0.065, 24);
  const keyCount = 16;
  const keysInstanced = new THREE.InstancedMesh(keyGeo, keycapMaterial, keyCount);
  keysInstanced.castShadow = !isSoftwareGl;
  for (let i = 0; i < keyCount; i++) {
    const col = i % 8;
    const row = Math.floor(i / 8);
    dummy.position.set(-1.26 + col * 0.36, 0.505, 0.62 + row * 0.22);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    keysInstanced.setMatrixAt(i, dummy.matrix);
  }
  keysInstanced.instanceMatrix.needsUpdate = true;
  keysInstanced.computeBoundingSphere();
  controlsGroup.add(keysInstanced);

  // OrbitControls (manual inspection without fighting scroll)
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.065;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.minPolarAngle = 0.14;
  controls.target.set(...CAMERA_PRESETS.hero.target);
  controls.update();

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  // Reusable module-scope math vectors (zero GC in tick loop)
  const targetCamPos = new THREE.Vector3(...CAMERA_PRESETS.hero.pos);
  const targetCamLook = new THREE.Vector3(...CAMERA_PRESETS.hero.target);
  let hasCameraTransition = false;
  let userDragging = false;
  let reducedMotion = false;
  let explodedTarget = 0;
  let explodedCurrent = 0;
  let pointerX = 0;
  let pointerY = 0;
  let tiltX = 0;
  let tiltY = 0;
  let disposed = false;
  let contextLost = false;
  let frameId = 0;
  let oledFrameCounter = 0;
  let lastTime = performance.now();

  const onControlsStart = () => {
    userDragging = true;
    hasCameraTransition = false;
  };
  const onControlsEnd = () => {
    userDragging = false;
  };
  controls.addEventListener('start', onControlsStart);
  controls.addEventListener('end', onControlsEnd);

  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
  };
  const onContextRestored = () => {
    contextLost = false;
    scheduleNext();
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  const resizeObserver = new ResizeObserver(() => {
    if (disposed) return;
    const nextW = Math.max(container.clientWidth, 280);
    const nextH = Math.max(container.clientHeight, 280);
    camera.aspect = nextW / nextH;
    camera.updateProjectionMatrix();
    renderer.setSize(nextW, nextH);
  });
  resizeObserver.observe(container);

  function afterDraw(cb: () => void): void {
    const gl = renderer.getContext();
    if (gl instanceof WebGL2RenderingContext) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 85);
        }
      };
      frameId = window.setTimeout(poll, 6);
    } else {
      frameId = window.setTimeout(cb, 95);
    }
  }

  function scheduleNext(): void {
    if (disposed || contextLost) return;
    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = window.requestAnimationFrame(tick);
    }
  }

  function tick(): void {
    if (disposed || contextLost) return;
    const now = performance.now();
    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;
    const elapsed = now * 0.001;

    // Smooth exponential damping for exploded-view layers
    explodedCurrent = THREE.MathUtils.damp(explodedCurrent, explodedTarget, 6.5, dt);
    baseGroup.position.y = -explodedCurrent * 0.42;
    pcbGroup.position.y = explodedCurrent * 0.08;
    chassisGroup.position.y = explodedCurrent * 0.56;
    controlsGroup.position.y = explodedCurrent * 1.06;

    // Subtle pointer tilt & alive idle breathing
    const targetTiltX = reducedMotion ? 0 : pointerY * 0.09;
    const targetTiltY = reducedMotion ? 0 : pointerX * 0.16 + Math.sin(elapsed * 0.55) * 0.04;
    tiltX = THREE.MathUtils.damp(tiltX, targetTiltX, 5.2, dt);
    tiltY = THREE.MathUtils.damp(tiltY, targetTiltY, 5.2, dt);

    if (!userDragging) {
      synthRoot.rotation.x = tiltX;
      synthRoot.rotation.y = tiltY;
    }

    // Rotate signature knobs smoothly with exploded state
    rotaryKnobs.forEach((knob, i) => {
      const baseAngle = (i - 3) * 0.45;
      knob.rotation.y = baseAngle + explodedCurrent * (i === 1 ? 2.4 : 0.9);
    });

    // Camera preset transition (cancels automatically on arrival or user drag)
    if (hasCameraTransition) {
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamPos.x, 5.5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamPos.y, 5.5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamPos.z, 5.5, dt);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, targetCamLook.x, 5.5, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, targetCamLook.y, 5.5, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, targetCamLook.z, 5.5, dt);
      if (camera.position.distanceTo(targetCamPos) < 0.015) {
        hasCameraTransition = false;
      }
    }

    controls.update();

    // Update OLED live waveform every few frames to keep CPU light
    oledFrameCounter += 1;
    if (oledCtx && (oledFrameCounter % (isSoftwareGl ? 6 : 2) === 0)) {
      drawOledWaveform(oledCtx, reducedMotion ? 0.6 : elapsed * 2.1, explodedCurrent);
      oledTex.needsUpdate = true;
    }

    renderer.render(scene, camera);
    scheduleNext();
  }

  tick();

  return {
    setExplodedTarget(value: number) {
      explodedTarget = THREE.MathUtils.clamp(value, 0, 1);
    },
    setFinish(finish: SolidoFinishSpec) {
      bodyMaterial.color.set(finish.bodyHex);
      bodyMaterial.roughness = finish.roughness;
      bodyMaterial.metalness = finish.metalness;
      accentKnobMaterial.color.set(finish.accentHex);
    },
    setCameraPreset(preset: CameraPresetId) {
      const spec = CAMERA_PRESETS[preset];
      targetCamPos.set(...spec.pos);
      targetCamLook.set(...spec.target);
      hasCameraTransition = true;
    },
    setPointerTilt(nx: number, ny: number) {
      pointerX = THREE.MathUtils.clamp(nx, -1, 1);
      pointerY = THREE.MathUtils.clamp(ny, -1, 1);
    },
    setReducedMotion(reduced: boolean) {
      reducedMotion = reduced;
    },
    dispose() {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('end', onControlsEnd);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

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

      pcbTex.dispose();
      grilleTex.dispose();
      oledTex.dispose();
      contactTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
