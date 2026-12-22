import * as THREE from 'three';
import {
  STADIUM_DIMENSIONS,
  getStadiumSeats,
  type StadiumLightingMode,
  type StadiumReactionType,
  type StadiumSeatDef,
} from '../../shared/stadiumMode';
import {
  createInstancedGrassField,
  createVolumetricBeamMaterial,
  type InstancedGrassHandle,
} from '../games/arcade/threePostFxHelpers';
import {
  createArchitecturalConcreteTextures,
  createAvatarNameTagTexture,
  createCampNouFacadeBannerTexture,
  createCampNouRibbonTexture,
  createCampNouScoreboardTexture,
  createCampNouTierTextures,
  createHexGoalNetTexture,
  createLedPerimeterTexture,
  createRegulationPitchTextures,
  createStadiumFlagTexture,
} from './stadiumTextures';

export interface StadiumAvatarParticipant {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  seatId: string;
  isSelf: boolean;
  isSpeaking: boolean;
}

export interface StadiumAvatarHandle {
  group: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  speakingRing: THREE.Mesh;
  nameSprite: THREE.Sprite;
  seatId: string;
  name: string;
  color: string;
  isHost: boolean;
  reactionType: StadiumReactionType | null;
  reactionUntil: number;
  targetYaw: number;
  targetPitch: number;
  curYaw: number;
  curPitch: number;
  dispose: () => void;
}

export interface StadiumSceneObjects {
  root: THREE.Group;
  screenMesh: THREE.Mesh;
  screenFrameGroup: THREE.Group;
  seatPickMeshes: THREE.Mesh[];
  applyLighting: (mode: StadiumLightingMode) => void;
  update: (params: {
    elapsed: number;
    dt: number;
    crowdSurgeActive: boolean;
    waveStartedAtMs: number;
    goalFlash01: number;
    nowMs: number;
  }) => void;
  syncSeatColors: (
    occupiedSeatToUser: Map<string, string>,
    selfSeatId: string | null,
    hoveredSeatId: string | null
  ) => void;
  syncAvatars: (
    participants: StadiumAvatarParticipant[],
    headLooks: Record<string, { yaw: number; pitch: number }>,
    dt: number,
    nowMs: number
  ) => void;
  triggerAvatarReaction: (userId: string, kind: StadiumReactionType, nowMs: number) => void;
  setCrowdVisibleRatio: (ratio01: number) => void;
  dispose: () => void;
}

// Reusable scratch transforms (zero GC in render loop)
const _dummy = new THREE.Object3D();
const _headDummy = new THREE.Object3D();
const _col = new THREE.Color();

interface ContourSample {
  /** Base point on inner wall rectangle offset (x, z) before radial expansion s */
  bx: number;
  bz: number;
  /** Unit outward normal (nx, nz) */
  nx: number;
  nz: number;
  /** Normalized arc length u in [0, 1] starting from SE corner clockwise (+Z -> -X -> -Z -> +X) */
  u: number;
  /** Signed angle around stadium center for wave animation */
  angle: number;
}

// Exact rounded-rectangle inner contour matching STADIUM_DIMENSIONS (bowlInnerHalfX=61, bowlInnerHalfZ=42.5)
const CONTOUR_SX = 41; // 61 - 20
const CONTOUR_SZ = 22.5; // 42.5 - 20
const CONTOUR_R_INNER = 20;

/**
 * Generates clockwise-ordered points along the Camp Nou rounded-rectangle oval contour.
 * South Tribuna (+Z) runs +X -> -X (u: 0..0.216, center 0.108)
 * West Gol Nord (-X) runs +Z -> -Z (u: 0.299..0.417, center 0.358)
 * North Lateral (-Z) runs -X -> +X (u: 0.500..0.716, center 0.608)
 * East Gol Sud (+X) runs -Z -> +Z (u: 0.799..0.917, center 0.858)
 */
function buildOvalContour(): ContourSample[] {
  const raw: Array<{ bx: number; bz: number; nx: number; nz: number }> = [];
  const straightSegsX = 20;
  const straightSegsZ = 12;
  const cornerSegs = 12;

  // 1. South straight (Tribuna): +sx -> -sx, z = +sz, normal (0, 1)
  for (let i = 0; i < straightSegsX; i += 1) {
    const t = i / straightSegsX;
    raw.push({ bx: CONTOUR_SX - t * CONTOUR_SX * 2, bz: CONTOUR_SZ, nx: 0, nz: 1 });
  }
  // 2. SW corner arc: (-sx, +sz), angle pi/2 -> pi
  for (let i = 0; i < cornerSegs; i += 1) {
    const a = Math.PI * 0.5 + (i / cornerSegs) * (Math.PI * 0.5);
    raw.push({ bx: -CONTOUR_SX, bz: CONTOUR_SZ, nx: Math.cos(a), nz: Math.sin(a) });
  }
  // 3. West straight (Gol Nord): x = -sx, +sz -> -sz, normal (-1, 0)
  for (let i = 0; i < straightSegsZ; i += 1) {
    const t = i / straightSegsZ;
    raw.push({ bx: -CONTOUR_SX, bz: CONTOUR_SZ - t * CONTOUR_SZ * 2, nx: -1, nz: 0 });
  }
  // 4. NW corner arc: (-sx, -sz), angle pi -> 3pi/2
  for (let i = 0; i < cornerSegs; i += 1) {
    const a = Math.PI + (i / cornerSegs) * (Math.PI * 0.5);
    raw.push({ bx: -CONTOUR_SX, bz: -CONTOUR_SZ, nx: Math.cos(a), nz: Math.sin(a) });
  }
  // 5. North straight (Lateral): -sx -> +sx, z = -sz, normal (0, -1)
  for (let i = 0; i < straightSegsX; i += 1) {
    const t = i / straightSegsX;
    raw.push({ bx: -CONTOUR_SX + t * CONTOUR_SX * 2, bz: -CONTOUR_SZ, nx: 0, nz: -1 });
  }
  // 6. NE corner arc: (+sx, -sz), angle 3pi/2 -> 2pi
  for (let i = 0; i < cornerSegs; i += 1) {
    const a = Math.PI * 1.5 + (i / cornerSegs) * (Math.PI * 0.5);
    raw.push({ bx: CONTOUR_SX, bz: -CONTOUR_SZ, nx: Math.cos(a), nz: Math.sin(a) });
  }
  // 7. East straight (Gol Sud): x = +sx, -sz -> +sz, normal (1, 0)
  for (let i = 0; i < straightSegsZ; i += 1) {
    const t = i / straightSegsZ;
    raw.push({ bx: CONTOUR_SX, bz: -CONTOUR_SZ + t * CONTOUR_SZ * 2, nx: 1, nz: 0 });
  }
  // 8. SE corner arc: (+sx, +sz), angle 0 -> pi/2
  for (let i = 0; i < cornerSegs; i += 1) {
    const a = (i / cornerSegs) * (Math.PI * 0.5);
    raw.push({ bx: CONTOUR_SX, bz: CONTOUR_SZ, nx: Math.cos(a), nz: Math.sin(a) });
  }

  // Compute exact arc length along inner wall (R = CONTOUR_R_INNER)
  const dists: number[] = [0];
  let total = 0;
  for (let i = 1; i <= raw.length; i += 1) {
    const prev = raw[i - 1];
    const curr = raw[i % raw.length];
    const px = prev.bx + prev.nx * CONTOUR_R_INNER;
    const pz = prev.bz + prev.nz * CONTOUR_R_INNER;
    const cx = curr.bx + curr.nx * CONTOUR_R_INNER;
    const cz = curr.bz + curr.nz * CONTOUR_R_INNER;
    total += Math.hypot(cx - px, cz - pz);
    dists.push(total);
  }

  const samples: ContourSample[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const r = raw[i];
    const px = r.bx + r.nx * CONTOUR_R_INNER;
    const pz = r.bz + r.nz * CONTOUR_R_INNER;
    samples.push({
      bx: r.bx,
      bz: r.bz,
      nx: r.nx,
      nz: r.nz,
      u: dists[i] / total,
      angle: Math.atan2(pz, px),
    });
  }
  // Close seam cleanly with final duplicate vertex at u = 1
  const first = raw[0];
  samples.push({
    bx: first.bx,
    bz: first.bz,
    nx: first.nx,
    nz: first.nz,
    u: 1,
    angle: Math.atan2(first.bz + first.nz * CONTOUR_R_INNER, first.bx + first.nx * CONTOUR_R_INNER),
  });
  return samples;
}

function contourPos(c: ContourSample, radialOffsetS: number): [number, number] {
  const r = CONTOUR_R_INNER + radialOffsetS;
  return [c.bx + c.nx * r, c.bz + c.nz * r];
}

/**
 * Iconic asymmetric Camp Nou 3rd-tier rim elevation profile:
 *   - South Tribuna (+Z, u ~ 0.00..0.216) stays lower (~24.2m) tucked neatly under the cantilevered roof + press boxes
 *   - Smoothly sweeps up around SW & SE corners to towering ~32.2m on Gol Nord, Lateral, and Gol Sud
 */
function campNouThirdTierTopY(u: number): number {
  const distFromTribuna = Math.min(Math.abs(u - 0.108), Math.abs(u - 1.108), Math.abs(u + 0.892));
  // Smooth step from 0 (Tribuna center) to 1 (rest of stadium)
  const t = Math.max(0, Math.min(1, (distFromTribuna - 0.105) / 0.11));
  const smooth = t * t * (3 - 2 * t);
  return 24.4 + smooth * 7.8; // 24.4m under Tribuna roof -> 32.2m open bowl crest
}

function buildLoftedRingGeometry(
  contour: ContourSample[],
  sBottom: number,
  yBottomFn: (u: number) => number,
  sTop: number | ((u: number) => number),
  yTopFn: (u: number) => number,
  flipWinding: boolean,
  uRepeat = 1,
  vBottom = 0,
  vTop = 1
): THREE.BufferGeometry {
  const n = contour.length;
  const positions = new Float32Array(n * 2 * 3);
  const uvs = new Float32Array(n * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i < n; i += 1) {
    const c = contour[i];
    const [x0, z0] = contourPos(c, sBottom);
    const s1 = typeof sTop === 'function' ? sTop(c.u) : sTop;
    const [x1, z1] = contourPos(c, s1);
    const yb = yBottomFn(c.u);
    const yt = yTopFn(c.u);

    const pIdx = i * 2 * 3;
    positions[pIdx] = x0;
    positions[pIdx + 1] = yb;
    positions[pIdx + 2] = z0;

    positions[pIdx + 3] = x1;
    positions[pIdx + 4] = yt;
    positions[pIdx + 5] = z1;

    const uvIdx = i * 2 * 2;
    uvs[uvIdx] = c.u * uRepeat;
    uvs[uvIdx + 1] = vBottom;
    uvs[uvIdx + 2] = c.u * uRepeat;
    uvs[uvIdx + 3] = vTop;

    if (i < n - 1) {
      const b0 = i * 2;
      const t0 = b0 + 1;
      const b1 = b0 + 2;
      const t1 = b0 + 3;
      if (flipWinding) {
        indices.push(b0, t1, b1, b0, t0, t1);
      } else {
        indices.push(b0, b1, t1, b0, t1, t0);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface CrowdSlot {
  x: number;
  y: number;
  z: number;
  facingYaw: number;
  phase: number;
  angle: number;
  heightScale: number;
  shirtHex: number;
  skinHex: number;
}

// Authentic Camp Nou Blaugrana crowd attire
const HOME_CROWD_COLORS = [
  0x123d8a, 0x1d4ed8, 0x991b1b, 0xb91c1c, 0x0f172a, 0x1e293b, 0xfacc15, 0xe2e8f0,
];
const AWAY_CROWD_COLORS = [
  0xf8fafc, 0xcbd5e1, 0x334155, 0x1f2937, 0x0f172a, 0x475569,
];
const NEUTRAL_JACKETS = [0x0f172a, 0x1e293b, 0x27272a, 0x334155, 0x3f3f46, 0x1f2937];
const SKIN_TONES = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0xd49a6a];

function buildGoalAssembly(
  netTexture: THREE.CanvasTexture,
  trackDispose: (res: THREE.BufferGeometry | THREE.Material) => void
): { group: THREE.Group; netMesh: THREE.Mesh } {
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.28,
    metalness: 0.55,
  });
  trackDispose(postMat);

  const w = 7.32;
  const h = 2.44;
  const depth = 2.15;
  const r = 0.08;

  const postGeo = new THREE.CylinderGeometry(r, r, h, 14);
  const barGeo = new THREE.CylinderGeometry(r, r, w + r * 2, 14);
  barGeo.rotateZ(Math.PI / 2);
  const backBarGeo = new THREE.CylinderGeometry(r * 0.6, r * 0.6, w, 10);
  backBarGeo.rotateZ(Math.PI / 2);
  const stanchionGeo = new THREE.CylinderGeometry(r * 0.5, r * 0.5, Math.hypot(depth, h), 8);
  trackDispose(postGeo);
  trackDispose(barGeo);
  trackDispose(backBarGeo);
  trackDispose(stanchionGeo);

  const postL = new THREE.Mesh(postGeo, postMat);
  postL.position.set(-w / 2, h / 2, 0);
  const postR = new THREE.Mesh(postGeo, postMat);
  postR.position.set(w / 2, h / 2, 0);
  const crossbar = new THREE.Mesh(barGeo, postMat);
  crossbar.position.set(0, h, 0);

  const baseBack = new THREE.Mesh(backBarGeo, postMat);
  baseBack.position.set(0, 0.04, -depth);

  const stanL = new THREE.Mesh(stanchionGeo, postMat);
  stanL.position.set(-w / 2, h / 2, -depth / 2);
  stanL.rotation.x = Math.atan2(depth, h);
  const stanR = stanL.clone();
  stanR.position.x = w / 2;

  const netGeo = new THREE.BoxGeometry(w, h, depth, 8, 5, 4);
  const netMat = new THREE.MeshStandardMaterial({
    map: netTexture,
    transparent: true,
    opacity: 0.88,
    alphaTest: 0.14,
    roughness: 0.85,
    side: THREE.DoubleSide,
  });
  trackDispose(netGeo);
  trackDispose(netMat);
  const netMesh = new THREE.Mesh(netGeo, netMat);
  netMesh.position.set(0, h / 2, -depth / 2);
  const indexAttr = netGeo.getIndex();
  if (indexAttr) {
    const newIndices: number[] = [];
    const arr = indexAttr.array;
    const keepFaces = [0, 1, 2, 5]; // right, left, top, back
    const perFace = arr.length / 6;
    for (const f of keepFaces) {
      const start = f * perFace;
      for (let i = 0; i < perFace; i += 1) {
        newIndices.push(arr[start + i]);
      }
    }
    netGeo.setIndex(newIndices);
    netGeo.clearGroups();
  }

  group.add(postL, postR, crossbar, baseBack, stanL, stanR, netMesh);
  return { group, netMesh };
}

function buildCampNouDugout(
  trackDispose: (res: THREE.BufferGeometry | THREE.Material) => void
): THREE.Group {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x0b2558, roughness: 0.36, metalness: 0.72 });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c3478,
    transparent: true,
    opacity: 0.54,
    roughness: 0.16,
    metalness: 0.28,
    side: THREE.DoubleSide,
  });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x164296, roughness: 0.45, metalness: 0.12 });
  const baseGeo = new THREE.BoxGeometry(9.2, 0.14, 2.2);
  const backGeo = new THREE.BoxGeometry(9.2, 1.4, 0.12);
  const sideGeo = new THREE.BoxGeometry(0.12, 1.5, 2.05);
  const roofGeo = new THREE.CylinderGeometry(1.22, 1.22, 9.2, 14, 1, true, 0, Math.PI * 0.58);
  roofGeo.rotateZ(Math.PI / 2);
  const ribGeo = new THREE.TorusGeometry(1.23, 0.045, 6, 14, Math.PI * 0.58);
  const seatGeo = new THREE.BoxGeometry(0.58, 0.56, 0.5);
  trackDispose(frameMat);
  trackDispose(canopyMat);
  trackDispose(seatMat);
  trackDispose(baseGeo);
  trackDispose(backGeo);
  trackDispose(sideGeo);
  trackDispose(roofGeo);
  trackDispose(ribGeo);
  trackDispose(seatGeo);

  const base = new THREE.Mesh(baseGeo, frameMat);
  base.position.y = 0.07;
  const back = new THREE.Mesh(backGeo, canopyMat);
  back.position.set(0, 0.74, -0.96);
  const sideL = new THREE.Mesh(sideGeo, canopyMat);
  sideL.position.set(-4.56, 0.78, 0);
  const sideR = new THREE.Mesh(sideGeo, canopyMat);
  sideR.position.set(4.56, 0.78, 0);
  const canopy = new THREE.Mesh(roofGeo, canopyMat);
  canopy.position.set(0, 0.92, -0.22);
  canopy.rotation.x = -0.45;

  g.add(base, back, sideL, sideR, canopy);
  for (let i = 0; i < 4; i += 1) {
    const rib = new THREE.Mesh(ribGeo, frameMat);
    rib.position.set(-4.4 + i * 2.93, 0.92, -0.22);
    rib.rotation.y = Math.PI / 2;
    rib.rotation.x = -0.45;
    g.add(rib);
  }
  for (let i = 0; i < 9; i += 1) {
    const chair = new THREE.Mesh(seatGeo, seatMat);
    chair.position.set(-3.6 + i * 0.9, 0.45, -0.45);
    g.add(chair);
  }
  return g;
}

function buildAvatarMesh(
  p: StadiumAvatarParticipant,
  seat: StadiumSeatDef
): StadiumAvatarHandle {
  const disposables: Array<THREE.BufferGeometry | THREE.Material | THREE.Texture> = [];
  const group = new THREE.Group();
  group.position.set(seat.position.x, seat.position.y, seat.position.z);
  group.rotation.y = seat.facingYaw;

  const accentColor = p.color || '#22c55e';
  const jerseyMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.56,
    metalness: 0.08,
  });
  const pantMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.78,
  });
  const skinHex = SKIN_TONES[Math.abs(p.name.charCodeAt(0) + p.name.length) % SKIN_TONES.length];
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinHex,
    roughness: 0.62,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x1c1917,
    roughness: 0.85,
  });
  disposables.push(jerseyMat, pantMat, skinMat, hairMat);

  const thighGeo = new THREE.CapsuleGeometry(0.085, 0.24, 4, 8);
  thighGeo.rotateX(Math.PI / 2);
  const shinGeo = new THREE.CapsuleGeometry(0.072, 0.28, 4, 8);
  const torsoGeo = new THREE.CapsuleGeometry(0.185, 0.34, 6, 12);
  const collarGeo = new THREE.TorusGeometry(0.11, 0.025, 6, 14);
  collarGeo.rotateX(Math.PI / 2);
  const armGeo = new THREE.CapsuleGeometry(0.056, 0.32, 4, 8);
  const headGeo = new THREE.SphereGeometry(0.135, 16, 14);
  const hairGeo = new THREE.SphereGeometry(0.142, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const eyeGeo = new THREE.SphereGeometry(0.018, 6, 6);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const ringGeo = new THREE.RingGeometry(0.38, 0.48, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.4,
    side: THREE.DoubleSide,
  });
  disposables.push(thighGeo, shinGeo, torsoGeo, collarGeo, armGeo, headGeo, hairGeo, eyeGeo, eyeMat, ringGeo, ringMat);

  const thighL = new THREE.Mesh(thighGeo, pantMat);
  thighL.position.set(-0.1, 0.46, -0.14);
  const thighR = thighL.clone();
  thighR.position.x = 0.1;
  const shinL = new THREE.Mesh(shinGeo, pantMat);
  shinL.position.set(-0.1, 0.24, -0.28);
  const shinR = shinL.clone();
  shinR.position.x = 0.1;

  const torso = new THREE.Mesh(torsoGeo, jerseyMat);
  torso.position.set(0, 0.78, 0.02);
  torso.castShadow = true;

  const collarMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  disposables.push(collarMat);
  const collar = new THREE.Mesh(collarGeo, collarMat);
  collar.position.set(0, 1.02, 0.01);

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.24, 0.96, 0.0);
  const leftArm = new THREE.Mesh(armGeo, jerseyMat);
  leftArm.position.set(0, -0.18, -0.06);
  leftArm.rotation.x = 0.4;
  leftArmPivot.add(leftArm);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.24, 0.96, 0.0);
  const rightArm = new THREE.Mesh(armGeo, jerseyMat);
  rightArm.position.set(0, -0.18, -0.06);
  rightArm.rotation.x = 0.4;
  rightArmPivot.add(rightArm);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.12, 0.01);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 0.09;
  head.castShadow = true;
  const hair = new THREE.Mesh(hairGeo, hairMat);
  hair.position.set(0, 0.105, 0.01);
  hair.rotation.x = 0.15;
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.048, 0.105, -0.122);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.048, 0.105, -0.122);
  headPivot.add(head, hair, eyeL, eyeR);

  const speakingRing = new THREE.Mesh(ringGeo, ringMat);
  speakingRing.position.set(0, 0.08, 0);

  const tagTex = createAvatarNameTagTexture(p.name, accentColor, p.isHost);
  const tagMat = new THREE.SpriteMaterial({
    map: tagTex,
    transparent: true,
    depthTest: false,
  });
  disposables.push(tagTex, tagMat);
  const nameSprite = new THREE.Sprite(tagMat);
  nameSprite.position.set(0, 1.56, 0);
  nameSprite.scale.set(1.25, 0.31, 1);

  group.add(thighL, thighR, shinL, shinR, torso, collar, leftArmPivot, rightArmPivot, headPivot, speakingRing, nameSprite);

  if (p.isSelf) {
    headPivot.visible = false;
    nameSprite.visible = false;
    speakingRing.visible = false;
  }

  return {
    group,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    speakingRing,
    nameSprite,
    seatId: p.seatId,
    name: p.name,
    color: accentColor,
    isHost: p.isHost,
    reactionType: null,
    reactionUntil: 0,
    targetYaw: 0,
    targetPitch: 0,
    curYaw: 0,
    curPitch: 0,
    dispose: () => {
      for (const d of disposables) d.dispose();
      if (group.parent) group.parent.remove(group);
    },
  };
}

export function buildHyperRealisticStadium(
  anisotropy: number,
  maxCrowdCount = 4200
): StadiumSceneObjects {
  const root = new THREE.Group();
  const d = STADIUM_DIMENSIONS;
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const contour = buildOvalContour();

  // =========================================================
  // 1. LES CORTS ESPLANADE PLAZA, TREES & BARCELONA HORIZON
  // =========================================================
  const outerGroundGeo = track(new THREE.CircleGeometry(390, 64));
  outerGroundGeo.rotateX(-Math.PI / 2);
  const outerGroundMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b3d40,
      roughness: 0.94,
      metalness: 0.04,
    })
  );
  const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
  outerGround.position.y = -0.35;
  outerGround.receiveShadow = true;
  root.add(outerGround);

  // Subtle raised oval concrete esplanade collar hugging Camp Nou exterior
  const plazaRingGeo = track(
    buildLoftedRingGeometry(contour, 34.5, () => -0.08, 66.0, () => -0.22, false, 1, 0, 1)
  );
  const plazaMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x52504c,
      roughness: 0.9,
      metalness: 0.05,
    })
  );
  const plazaRing = new THREE.Mesh(plazaRingGeo, plazaMat);
  plazaRing.receiveShadow = true;
  root.add(plazaRing);

  // Distant low-rise Barcelona skyline ring
  const skylineCount = 60;
  const skylineGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const skylineMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1a2232,
      roughness: 0.88,
      metalness: 0.16,
    })
  );
  const skylineMesh = new THREE.InstancedMesh(skylineGeo, skylineMat, skylineCount);
  for (let i = 0; i < skylineCount; i += 1) {
    const a = (i / skylineCount) * Math.PI * 2;
    const dist = 215 + ((i * 29) % 58);
    const h = 16 + ((i * 37) % 44);
    const w = 15 + ((i * 13) % 18);
    _dummy.position.set(Math.cos(a) * dist, h / 2 - 1, Math.sin(a) * dist);
    _dummy.rotation.set(0, -a, 0);
    _dummy.scale.set(w, h, 14 + ((i * 7) % 10));
    _dummy.updateMatrix();
    skylineMesh.setMatrixAt(i, _dummy.matrix);
  }
  skylineMesh.instanceMatrix.needsUpdate = true;
  skylineMesh.computeBoundingSphere();
  root.add(skylineMesh);

  // Mediterranean plane/cypress trees along exterior esplanade (matches ref aerial)
  const treeCount = 34;
  const trunkGeo = track(new THREE.CylinderGeometry(0.32, 0.48, 3.6, 8));
  const crownGeo = track(new THREE.DodecahedronGeometry(2.6, 1));
  const trunkMat = track(new THREE.MeshStandardMaterial({ color: 0x4b3b2e, roughness: 0.92 }));
  const crownMat = track(new THREE.MeshStandardMaterial({ color: 0x26482b, roughness: 0.85 }));
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  for (let i = 0; i < treeCount; i += 1) {
    const idx = Math.floor((i / treeCount) * (contour.length - 1));
    const c = contour[idx];
    const dist = 54 + (i % 3) * 6;
    const [tx, tz] = contourPos(c, dist);
    const s = 0.85 + ((i * 17) % 35) / 100;
    _dummy.position.set(tx, 1.5 * s, tz);
    _dummy.rotation.set(0, i * 0.7, 0);
    _dummy.scale.setScalar(s);
    _dummy.updateMatrix();
    trunks.setMatrixAt(i, _dummy.matrix);
    _dummy.position.set(tx, 4.4 * s, tz);
    _dummy.scale.set(s * (0.9 + (i % 2) * 0.25), s * 1.15, s);
    _dummy.updateMatrix();
    crowns.setMatrixAt(i, _dummy.matrix);
  }
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  root.add(trunks, crowns);

  // =========================================================
  // 2. CAMP NOU CHECKERBOARD PITCH, ROYAL BLUE APRON & DUGOUTS
  // =========================================================
  const pitchTex = track(createRegulationPitchTextures(anisotropy));
  const concreteTex = track(createArchitecturalConcreteTextures(anisotropy));
  const tier1Tex = track(createCampNouTierTextures('lower', anisotropy));
  const tier2Tex = track(createCampNouTierTextures('middle', anisotropy));
  const tier3Tex = track(createCampNouTierTextures('upper', anisotropy));
  const ribbonTex = track(createCampNouRibbonTexture(anisotropy));
  const scoreboardTex = track(createCampNouScoreboardTexture(anisotropy));
  const bannerTexA = track(createCampNouFacadeBannerTexture(0, anisotropy));
  const bannerTexB = track(createCampNouFacadeBannerTexture(1, anisotropy));
  const netTex = track(createHexGoalNetTexture(anisotropy));
  const ledTex = track(createLedPerimeterTexture(anisotropy));
  const flagSenyera = track(createStadiumFlagTexture('senyera'));
  const flagBlaugrana = track(createStadiumFlagTexture('blaugrana'));
  const flagCrest = track(createStadiumFlagTexture('crest'));

  // Iconic Camp Nou royal blue perimeter apron floor extending cleanly under the rounded bowl wall
  const floorContourGeo = track(
    buildLoftedRingGeometry(contour, -6, () => -0.04, 1.5, () => -0.04, false, 1, 0, 1)
  );
  const blueApronMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e4e9e,
      roughness: 0.78,
      metalness: 0.08,
    })
  );
  const apronOvalGeo = track(new THREE.PlaneGeometry(d.pitchLength + 46, d.pitchWidth + 46));
  apronOvalGeo.rotateX(-Math.PI / 2);
  const apron = new THREE.Mesh(apronOvalGeo, blueApronMat);
  apron.position.y = -0.05;
  apron.receiveShadow = true;
  root.add(apron, new THREE.Mesh(floorContourGeo, blueApronMat));

  // Signature deep grana technical strip along the team bench touchline (Image 5!)
  const techStripGeo = track(new THREE.PlaneGeometry(46, 4.4));
  techStripGeo.rotateX(-Math.PI / 2);
  const techStripMat = track(
    new THREE.MeshStandardMaterial({ color: 0x8a1d32, roughness: 0.78, metalness: 0.05 })
  );
  const techStrip = new THREE.Mesh(techStripGeo, techStripMat);
  techStrip.position.set(0, -0.02, -d.halfPitchWidth - 3.6);
  techStrip.receiveShadow = true;
  root.add(techStrip);

  // Main FIFA regulation checkerboard pitch
  const pitchGeo = track(new THREE.PlaneGeometry(d.pitchLength + 4, d.pitchWidth + 4));
  pitchGeo.rotateX(-Math.PI / 2);
  const pitchMat = track(
    new THREE.MeshStandardMaterial({
      map: pitchTex.map,
      roughnessMap: pitchTex.roughnessMap,
      bumpMap: pitchTex.bumpMap,
      bumpScale: 0.05,
      roughness: 0.82,
      metalness: 0.02,
    })
  );
  const pitch = new THREE.Mesh(pitchGeo, pitchMat);
  pitch.receiveShadow = true;
  root.add(pitch);

  // Subtle turf blades collar right around touchline
  const grassField: InstancedGrassHandle = createInstancedGrassField(root, {
    count: Math.min(720, Math.round(maxCrowdCount * 0.18)),
    innerHalfW: d.halfPitchLength + 1.1,
    innerHalfZ: d.halfPitchWidth + 1.1,
    outerPad: 2.8,
    bladeHeight: 0.2,
  });
  disposables.push(grassField);

  // Regulation goals
  const leftGoal = buildGoalAssembly(netTex, track);
  leftGoal.group.position.set(-d.halfPitchLength, 0, 0);
  leftGoal.group.rotation.y = Math.PI / 2;
  root.add(leftGoal.group);

  const rightGoal = buildGoalAssembly(netTex, track);
  rightGoal.group.position.set(d.halfPitchLength, 0, 0);
  rightGoal.group.rotation.y = -Math.PI / 2;
  root.add(rightGoal.group);

  // Corner flags
  const flagPoleGeo = track(new THREE.CylinderGeometry(0.028, 0.028, 1.55, 8));
  const flagPoleMat = track(new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 }));
  const flagClothGeo = track(new THREE.PlaneGeometry(0.42, 0.3));
  const flagClothMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.65, side: THREE.DoubleSide })
  );
  const cornerFlags: THREE.Mesh[] = [];
  for (const [fx, fz] of [
    [-d.halfPitchLength, -d.halfPitchWidth],
    [d.halfPitchLength, -d.halfPitchWidth],
    [-d.halfPitchLength, d.halfPitchWidth],
    [d.halfPitchLength, d.halfPitchWidth],
  ]) {
    const pole = new THREE.Mesh(flagPoleGeo, flagPoleMat);
    pole.position.set(fx, 0.77, fz);
    const cloth = new THREE.Mesh(flagClothGeo, flagClothMat);
    cloth.position.set(fx + 0.21, 1.38, fz);
    root.add(pole, cloth);
    cornerFlags.push(cloth);
  }

  // Curved Blaugrana team dugouts resting on the grana technical zone (Image 5!)
  const homeDugout = buildCampNouDugout(track);
  homeDugout.position.set(-13.5, 0, -d.halfPitchWidth - 3.6);
  const awayDugout = buildCampNouDugout(track);
  awayDugout.position.set(13.5, 0, -d.halfPitchWidth - 3.6);
  root.add(homeDugout, awayDugout);

  // 360° Animated LED perimeter boards
  const ledMat = track(
    new THREE.MeshStandardMaterial({
      map: ledTex,
      emissiveMap: ledTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.46,
      roughness: 0.42,
      metalness: 0.14,
    })
  );
  const ledH = 1.02;
  const ledLongGeo = track(new THREE.BoxGeometry(d.pitchLength + 10, ledH, 0.34));
  const ledShortGeo = track(new THREE.BoxGeometry(0.34, ledH, d.pitchWidth + 10));
  const ledNorth = new THREE.Mesh(ledLongGeo, ledMat);
  ledNorth.position.set(0, ledH / 2, -d.halfPitchWidth - 6.0);
  const ledSouth = new THREE.Mesh(ledLongGeo, ledMat);
  ledSouth.position.set(0, ledH / 2, d.halfPitchWidth + 6.0);
  const ledWest = new THREE.Mesh(ledShortGeo, ledMat);
  ledWest.position.set(-d.halfPitchLength - 6.0, ledH / 2, 0);
  const ledEast = new THREE.Mesh(ledShortGeo, ledMat);
  ledEast.position.set(d.halfPitchLength + 6.0, ledH / 2, 0);
  root.add(ledNorth, ledSouth, ledWest, ledEast);

  // =========================================================
  // 3. CAMP NOU 3-TIER CONCENTRIC ROUNDED-OVAL SUPER-BOWL
  // =========================================================
  const concreteMat = track(
    new THREE.MeshStandardMaterial({
      map: concreteTex.map,
      bumpMap: concreteTex.bumpMap,
      bumpScale: 0.08,
      roughness: 0.86,
      metalness: 0.05,
    })
  );
  const darkRecessMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.9, metalness: 0.12 })
  );
  const steelMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1e242e, roughness: 0.42, metalness: 0.78 })
  );
  const fasciaMat = track(
    new THREE.MeshStandardMaterial({
      map: ribbonTex,
      emissiveMap: ribbonTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.24,
      roughness: 0.36,
      metalness: 0.1,
    })
  );
  const vipWindowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe8dcc4,
      emissive: new THREE.Color(0xd97706),
      emissiveIntensity: 0.28,
      roughness: 0.2,
      metalness: 0.55,
    })
  );
  const tier1Mat = track(
    new THREE.MeshStandardMaterial({
      map: tier1Tex.map,
      bumpMap: tier1Tex.bumpMap,
      bumpScale: 0.14,
      roughness: 0.72,
      metalness: 0.05,
    })
  );
  const tier2Mat = track(
    new THREE.MeshStandardMaterial({
      map: tier2Tex.map,
      bumpMap: tier2Tex.bumpMap,
      bumpScale: 0.14,
      roughness: 0.68,
      metalness: 0.06,
    })
  );
  const tier3Mat = track(
    new THREE.MeshStandardMaterial({
      map: tier3Tex.map,
      bumpMap: tier3Tex.bumpMap,
      bumpScale: 0.14,
      roughness: 0.72,
      metalness: 0.05,
    })
  );

  // Inner pitchside concrete wall (s = 0, y = 0..1.35) + crisp metal safety railing
  const innerWallGeo = track(
    buildLoftedRingGeometry(contour, 0, () => -0.1, 0, () => d.lowerBaseY, false, 1, 0, 1)
  );
  root.add(new THREE.Mesh(innerWallGeo, concreteMat));

  const railGeo = track(
    buildLoftedRingGeometry(contour, 0.08, () => d.lowerBaseY, 0.08, () => d.lowerBaseY + 0.55, false, 1, 0, 1)
  );
  const railMat = track(
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.75, transparent: true, opacity: 0.65 })
  );
  root.add(new THREE.Mesh(railGeo, railMat));

  // TIER 1 — Primera Gradería (Grana Red, s: 0 -> 11.04, y: 1.35 -> 8.07)
  const lowerSpanS = d.lowerRows * d.lowerRowDepth; // 11.04
  const lowerTopY = d.lowerBaseY + d.lowerRows * d.lowerRowRise; // 8.07
  const tier1Geo = track(
    buildLoftedRingGeometry(contour, 0, () => d.lowerBaseY, lowerSpanS, () => lowerTopY, false, 1, 0, 1)
  );
  const tier1Mesh = new THREE.Mesh(tier1Geo, tier1Mat);
  tier1Mesh.receiveShadow = true;
  root.add(tier1Mesh);

  // Tier 1 -> Tier 2 Horizontal Concourse Walkway + Vibrant Blaugrana Advertising Ribbon
  const conc1Geo = track(
    buildLoftedRingGeometry(contour, lowerSpanS, () => lowerTopY, d.upperOffsetZ, () => lowerTopY, false, 1, 0, 1)
  );
  root.add(new THREE.Mesh(conc1Geo, concreteMat));

  const fascia1Geo = track(
    buildLoftedRingGeometry(
      contour,
      d.upperOffsetZ - 0.12,
      () => lowerTopY,
      d.upperOffsetZ - 0.12,
      () => d.upperBaseY - 0.15,
      false,
      1,
      0,
      1
    )
  );
  root.add(new THREE.Mesh(fascia1Geo, fasciaMat));

  // Subtle top lip molding on Tier 2 balcony
  const lip2Geo = track(
    buildLoftedRingGeometry(contour, d.upperOffsetZ - 0.25, () => d.upperBaseY - 0.15, d.upperOffsetZ, () => d.upperBaseY, false, 1, 0, 1)
  );
  root.add(new THREE.Mesh(lip2Geo, concreteMat));

  // TIER 2 — Segunda Gradería (Royal Blaugrana Blue + FC BARCELONA & MÉS QUE UN CLUB)
  const middleSpanS = d.upperRows * d.upperRowDepth; // 9.4
  const middleEndS = d.upperOffsetZ + middleSpanS; // 21.6
  const middleTopY = d.upperBaseY + d.upperRows * d.upperRowRise; // 18.4
  const tier2Geo = track(
    buildLoftedRingGeometry(contour, d.upperOffsetZ, () => d.upperBaseY, middleEndS, () => middleTopY, false, 1, 0, 1)
  );
  const tier2Mesh = new THREE.Mesh(tier2Geo, tier2Mat);
  tier2Mesh.receiveShadow = true;
  root.add(tier2Mesh);

  // Tier 2 -> Tier 3 Concourse + Upper Blaugrana Ribbon
  const upperStartS = 22.0;
  const upperStartY = 19.9;
  const fascia2Geo = track(
    buildLoftedRingGeometry(
      contour,
      middleEndS,
      () => middleTopY,
      upperStartS - 0.1,
      () => upperStartY,
      false,
      1,
      0,
      1
    )
  );
  root.add(new THREE.Mesh(fascia2Geo, fasciaMat));

  // TIER 3 — Tercera Gradería (Iconic asymmetric soaring Camp Nou bowl!)
  const outerS = 35.6;
  const tier3Geo = track(
    buildLoftedRingGeometry(
      contour,
      upperStartS,
      () => upperStartY,
      outerS - 1.2,
      campNouThirdTierTopY,
      false,
      1,
      0,
      1
    )
  );
  const tier3Mesh = new THREE.Mesh(tier3Geo, tier3Mat);
  tier3Mesh.receiveShadow = true;
  root.add(tier3Mesh);

  // Upper concrete parapet cap ring sealing the bowl cleanly
  const parapetTopGeo = track(
    buildLoftedRingGeometry(
      contour,
      outerS - 1.2,
      campNouThirdTierTopY,
      outerS + 0.6,
      (u) => campNouThirdTierTopY(u) + 0.35,
      false,
      1,
      0,
      1
    )
  );
  root.add(new THREE.Mesh(parapetTopGeo, concreteMat));

  // =========================================================
  // 4. EXTERIOR BRUTALIST CONCRETE SHELL, BUTTRESSES & RAMPS
  // =========================================================
  // Continuous exterior concrete cylinder wrapping smoothly 360°
  const outerWallGeo = track(
    buildLoftedRingGeometry(
      contour,
      outerS + 0.6,
      () => -0.5,
      outerS + 0.6,
      (u) => campNouThirdTierTopY(u) + 0.35,
      true,
      1,
      0,
      1
    )
  );
  const outerWallMesh = new THREE.Mesh(outerWallGeo, concreteMat);
  outerWallMesh.castShadow = true;
  outerWallMesh.receiveShadow = true;
  root.add(outerWallMesh);

  // 72 Iconic vertical concrete buttress fins + recessed dark stairwell shafts
  const finCount = 72;
  const finGeo = track(new THREE.BoxGeometry(1.15, 1, 2.35));
  const shaftGeo = track(new THREE.BoxGeometry(1.85, 1, 0.72));
  const finInst = new THREE.InstancedMesh(finGeo, concreteMat, finCount);
  const shaftInst = new THREE.InstancedMesh(shaftGeo, darkRecessMat, Math.floor(finCount / 2));

  let shaftIdx = 0;
  for (let i = 0; i < finCount; i += 1) {
    const t = i / finCount;
    const sampleIdx = Math.floor(t * (contour.length - 1));
    const c = contour[sampleIdx];
    const h = campNouThirdTierTopY(c.u) + 0.5;
    const [fx, fz] = contourPos(c, outerS + 1.45);
    const yaw = Math.atan2(c.nx, c.nz);

    _dummy.position.set(fx, h * 0.5 - 0.3, fz);
    _dummy.rotation.set(0, yaw, 0);
    _dummy.scale.set(1, h, 1);
    _dummy.updateMatrix();
    finInst.setMatrixAt(i, _dummy.matrix);

    if (i % 2 === 1 && shaftIdx < shaftInst.count) {
      const [sx, sz] = contourPos(c, outerS + 0.75);
      _dummy.position.set(sx, h * 0.48, sz);
      _dummy.scale.set(1, h * 0.86, 1);
      _dummy.updateMatrix();
      shaftInst.setMatrixAt(shaftIdx, _dummy.matrix);
      shaftIdx += 1;
    }
  }
  finInst.instanceMatrix.needsUpdate = true;
  shaftInst.instanceMatrix.needsUpdate = true;
  finInst.computeBoundingSphere();
  shaftInst.computeBoundingSphere();
  root.add(finInst, shaftInst);

  // Wrap-around exterior cantilevered concrete access walkways / ramps (left side of Image 1!)
  for (const walkY of [8.2, 14.8]) {
    const walkGeo = track(
      buildLoftedRingGeometry(contour, outerS + 1.8, () => walkY, outerS + 4.4, () => walkY + 0.15, false, 1, 0, 1)
    );
    const walkRailGeo = track(
      buildLoftedRingGeometry(contour, outerS + 4.4, () => walkY + 0.15, outerS + 4.4, () => walkY + 1.25, true, 1, 0, 1)
    );
    const walkUnderGeo = track(
      buildLoftedRingGeometry(contour, outerS + 1.8, () => walkY - 0.55, outerS + 4.4, () => walkY - 0.4, true, 1, 0, 1)
    );
    root.add(
      new THREE.Mesh(walkGeo, concreteMat),
      new THREE.Mesh(walkRailGeo, concreteMat),
      new THREE.Mesh(walkUnderGeo, darkRecessMat)
    );
  }

  // Slender exterior angled steel walkway support columns around perimeter
  const strutCount = 24;
  const strutGeo = track(new THREE.CylinderGeometry(0.18, 0.24, 16.5, 6));
  const struts = new THREE.InstancedMesh(strutGeo, steelMat, strutCount);
  for (let i = 0; i < strutCount; i += 1) {
    const sampleIdx = Math.floor((i / strutCount) * (contour.length - 1));
    const c = contour[sampleIdx];
    const [cx, cz] = contourPos(c, outerS + 4.65);
    _dummy.position.set(cx, 7.6, cz);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    struts.setMatrixAt(i, _dummy.matrix);
  }
  struts.instanceMatrix.needsUpdate = true;
  struts.computeBoundingSphere();
  root.add(struts);

  // Giant vertical Blaugrana exterior mural banners (exact Camp Nou facade accent!)
  const bannerMatA = track(new THREE.MeshStandardMaterial({ map: bannerTexA, roughness: 0.62, metalness: 0.08 }));
  const bannerMatB = track(new THREE.MeshStandardMaterial({ map: bannerTexB, roughness: 0.62, metalness: 0.08 }));
  const bannerGeo = track(new THREE.PlaneGeometry(7.2, 14.5));
  const bannerUs = [0.055, 0.16, 0.28, 0.43, 0.56, 0.66, 0.80, 0.91];
  bannerUs.forEach((bu, idx) => {
    const sampleIdx = Math.min(contour.length - 1, Math.floor(bu * (contour.length - 1)));
    const c = contour[sampleIdx];
    const [bx, bz] = contourPos(c, outerS + 2.75);
    const mesh = new THREE.Mesh(bannerGeo, idx % 2 === 0 ? bannerMatA : bannerMatB);
    mesh.position.set(bx, 11.8, bz);
    mesh.rotation.y = Math.atan2(c.nx, c.nz);
    root.add(mesh);
  });

  // =========================================================
  // 5. ICONIC SINGLE-SIDE CANTILEVERED TRIBUNA ROOF (SOUTH +Z)
  // =========================================================
  const roofGroup = new THREE.Group();
  const roofSpanX = 94;
  const roofDepthZ = 27.5;
  const roofBackZ = d.bowlInnerHalfZ + outerS + 1.4; // ~79.5m
  const roofCenterZ = roofBackZ - roofDepthZ * 0.5; // ~65.75m
  const roofHeightY = 33.4; // soaring high above South Upper seats (zero sightline obstruction!)

  // Glazed Press & Commentary Skybox Gallery tucked directly under Tribuna roof rear
  const pressBackGeo = track(new THREE.BoxGeometry(84, 5.2, 4.6));
  const pressBack = new THREE.Mesh(pressBackGeo, concreteMat);
  pressBack.position.set(0, 26.8, roofBackZ - 2.6);
  roofGroup.add(pressBack);

  const pressGlassGeo = track(new THREE.BoxGeometry(80, 3.3, 0.24));
  const pressGlass = new THREE.Mesh(pressGlassGeo, vipWindowMat);
  pressGlass.position.set(0, 27.1, roofBackZ - 4.95);
  roofGroup.add(pressGlass);

  // Silver-white corrugated outer roof canopy shell (sloped slightly inward)
  const roofTopMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd9dde2,
      roughness: 0.42,
      metalness: 0.44,
    })
  );
  const roofSlabGeo = track(new THREE.BoxGeometry(roofSpanX, 0.65, roofDepthZ));
  const roofSlab = new THREE.Mesh(roofSlabGeo, roofTopMat);
  roofSlab.position.set(0, roofHeightY, roofCenterZ);
  roofSlab.rotation.x = 0.09; // higher front cantilevered lip toward pitch!
  roofSlab.castShadow = true;
  roofSlab.receiveShadow = true;
  roofGroup.add(roofSlab);

  // Ribbed silver top corrugation ridges (matches 3D model Image 2!)
  const ribCount = 19;
  const roofRibGeo = track(new THREE.BoxGeometry(0.95, 0.85, roofDepthZ + 0.6));
  const roofRibInst = new THREE.InstancedMesh(roofRibGeo, roofTopMat, ribCount);
  for (let i = 0; i < ribCount; i += 1) {
    const rx = -roofSpanX * 0.48 + (i / (ribCount - 1)) * roofSpanX * 0.96;
    _dummy.position.set(rx, roofHeightY + 0.48, roofCenterZ);
    _dummy.rotation.set(0.09, 0, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    roofRibInst.setMatrixAt(i, _dummy.matrix);
  }
  roofRibInst.instanceMatrix.needsUpdate = true;
  roofRibInst.computeBoundingSphere();
  roofGroup.add(roofRibInst);

  // Deep charcoal exposed structural steel space-frame truss underside (Image 5!)
  const roofUnderMat = track(
    new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.56, metalness: 0.72 })
  );
  const rafterGeo = track(new THREE.BoxGeometry(0.42, 1.35, roofDepthZ - 0.6));
  const rafterInst = new THREE.InstancedMesh(rafterGeo, roofUnderMat, ribCount);
  for (let i = 0; i < ribCount; i += 1) {
    const rx = -roofSpanX * 0.48 + (i / (ribCount - 1)) * roofSpanX * 0.96;
    _dummy.position.set(rx, roofHeightY - 0.85, roofCenterZ);
    _dummy.rotation.set(0.09, 0, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    rafterInst.setMatrixAt(i, _dummy.matrix);
  }
  rafterInst.instanceMatrix.needsUpdate = true;
  rafterInst.computeBoundingSphere();
  roofGroup.add(rafterInst);

  // Longitudinal steel purlin cross-beams tying trusses together
  const purlinGeo = track(new THREE.BoxGeometry(roofSpanX - 1.5, 0.55, 0.45));
  for (const frac of [0.16, 0.42, 0.68, 0.92]) {
    const pz = roofBackZ - roofDepthZ * frac;
    const py = roofHeightY - 1.15 + (frac - 0.5) * roofDepthZ * 0.09;
    const purlin = new THREE.Mesh(purlinGeo, roofUnderMat);
    purlin.position.set(0, py, pz);
    roofGroup.add(purlin);
  }

  // Iconic suspended cylindrical PA / acoustics pod under Tribuna roof truss (exact match to Image 5!)
  const paPodGeo = track(new THREE.CylinderGeometry(1.55, 1.45, 5.2, 14));
  const paPod = new THREE.Mesh(paPodGeo, roofUnderMat);
  paPod.position.set(-16, roofHeightY - 3.6, roofCenterZ + 1.5);
  roofGroup.add(paPod);

  root.add(roofGroup);

  // =========================================================
  // 6. TWIN ROOFTOP SCOREBOARDS, WAVING FLAGS & RIM FLOODLIGHTS
  // =========================================================
  const scoreMat = track(
    new THREE.MeshStandardMaterial({
      map: scoreboardTex,
      emissiveMap: scoreboardTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.48,
      roughness: 0.35,
      metalness: 0.25,
    })
  );

  // West Gol Nord (-X) rectangular iconic Camp Nou rooftop scoreboard (Images 1, 2, 3)
  const westBoardGroup = new THREE.Group();
  westBoardGroup.position.set(-(d.bowlInnerHalfX + outerS - 0.5), 36.2, 0);
  westBoardGroup.rotation.y = Math.PI / 2;
  const wHousingGeo = track(new THREE.BoxGeometry(26, 8.6, 1.4));
  westBoardGroup.add(new THREE.Mesh(wHousingGeo, steelMat));
  const wScreenGeo = track(new THREE.PlaneGeometry(24.6, 7.6));
  const wScreen = new THREE.Mesh(wScreenGeo, scoreMat);
  wScreen.position.z = 0.74;
  westBoardGroup.add(wScreen);
  const wStrutGeo = track(new THREE.BoxGeometry(0.9, 5.2, 0.9));
  for (const sx of [-9, 9]) {
    const s = new THREE.Mesh(wStrutGeo, steelMat);
    s.position.set(sx, -5.6, 0);
    westBoardGroup.add(s);
  }
  root.add(westBoardGroup);

  // East Gol Sud (+X) sleek slightly-curved dark panoramic rooftop scoreboard (Images 1 & 2)
  const eastBoardGroup = new THREE.Group();
  eastBoardGroup.position.set(d.bowlInnerHalfX + outerS - 0.5, 36.4, 0);
  eastBoardGroup.rotation.y = -Math.PI / 2;
  const eHousingGeo = track(new THREE.CylinderGeometry(34, 34, 8.6, 18, 1, true, -0.34, 0.68));
  const eHousing = new THREE.Mesh(eHousingGeo, steelMat);
  eHousing.position.z = -33.2;
  eastBoardGroup.add(eHousing);
  const eScreenGeo = track(new THREE.CylinderGeometry(33.7, 33.7, 7.2, 18, 1, true, -0.32, 0.64));
  const eScreenMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0b1220,
      emissive: new THREE.Color(0x1d4ed8),
      emissiveIntensity: 0.22,
      roughness: 0.22,
      metalness: 0.65,
      side: THREE.DoubleSide,
    })
  );
  const eScreen = new THREE.Mesh(eScreenGeo, eScreenMat);
  eScreen.position.z = -33.0;
  eastBoardGroup.add(eScreen);
  root.add(eastBoardGroup);

  // 12 Iconic waving Catalan & Blaugrana flags along the high North Lateral parapet (Image 2!)
  const rimFlags: THREE.Mesh[] = [];
  const mastFlagGeo = track(new THREE.CylinderGeometry(0.11, 0.14, 7.2, 6));
  const rimFlagClothGeo = track(new THREE.PlaneGeometry(3.8, 2.35));
  const flagMats = [
    track(new THREE.MeshStandardMaterial({ map: flagSenyera, side: THREE.DoubleSide, roughness: 0.72 })),
    track(new THREE.MeshStandardMaterial({ map: flagBlaugrana, side: THREE.DoubleSide, roughness: 0.72 })),
    track(new THREE.MeshStandardMaterial({ map: flagCrest, side: THREE.DoubleSide, roughness: 0.72 })),
  ];
  for (let i = 0; i < 12; i += 1) {
    const u = 0.48 + (i / 11) * 0.27; // along sweeping open North Lateral rim
    const sampleIdx = Math.min(contour.length - 1, Math.floor(u * (contour.length - 1)));
    const c = contour[sampleIdx];
    const [fx, fz] = contourPos(c, outerS);
    const baseY = campNouThirdTierTopY(c.u);
    const pole = new THREE.Mesh(mastFlagGeo, steelMat);
    pole.position.set(fx, baseY + 3.6, fz);
    const cloth = new THREE.Mesh(rimFlagClothGeo, flagMats[i % flagMats.length]);
    cloth.position.set(fx + 1.9, baseY + 6.0, fz);
    root.add(pole, cloth);
    rimFlags.push(cloth);
  }

  // Compact Camp Nou rooftop halide floodlight banks + under-roof LED bar (Images 1 & 5)
  const lampEmissiveMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: new THREE.Color(0xe0f2fe),
      emissiveIntensity: 1.15,
      roughness: 0.28,
    })
  );
  const volumetricMats: THREE.ShaderMaterial[] = [];
  const volumetricMeshes: THREE.Mesh[] = [];
  const floodlightSpots: THREE.SpotLight[] = [];

  const bankFrameGeo = track(new THREE.BoxGeometry(10.5, 3.2, 1.0));
  const lampGridGeo = track(new THREE.PlaneGeometry(9.6, 2.5));
  const bankPostGeo = track(new THREE.BoxGeometry(0.6, 4.4, 0.6));
  const beamGeo = track(new THREE.ConeGeometry(8.2, 22, 14, 1, true));
  beamGeo.translate(0, -11, 0);

  const bankPositions: Array<[number, number, number]> = [
    [-64, 36.2, -52],
    [0, 36.6, -77],
    [64, 36.2, -52],
    [-64, 35.4, 52],
    [64, 35.4, 52],
  ];
  for (const [mx, my, mz] of bankPositions) {
    const head = new THREE.Group();
    head.position.set(mx, my, mz);
    head.lookAt(0, 0, 0);

    const postL = new THREE.Mesh(bankPostGeo, steelMat);
    postL.position.set(-3.2, -3.2, -0.4);
    const postR = postL.clone();
    postR.position.x = 3.2;

    const frame = new THREE.Mesh(bankFrameGeo, steelMat);
    const lamps = new THREE.Mesh(lampGridGeo, lampEmissiveMat);
    lamps.position.z = 0.56;
    head.add(postL, postR, frame, lamps);

    const beamMat = track(createVolumetricBeamMaterial(0xdbeafe, 0.036));
    volumetricMats.push(beamMat);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.rotation.x = Math.PI / 2;
    beam.position.z = 0.7;
    head.add(beam);
    volumetricMeshes.push(beam);

    root.add(head);

    const spot = new THREE.SpotLight(0xf0f9ff, 0, 220, Math.PI * 0.34, 0.78, 1.0);
    spot.position.set(mx, my, mz);
    spot.target.position.set(mx * 0.08, 0, mz * 0.08);
    root.add(spot, spot.target);
    floodlightSpots.push(spot);
  }

  // Sleek linear LED light bar tucked flush along leading underside lip of Tribuna roof
  const eaveLightGeo = track(new THREE.BoxGeometry(84, 0.45, 0.75));
  const eaveLight = new THREE.Mesh(eaveLightGeo, lampEmissiveMat);
  eaveLight.position.set(0, roofHeightY + 0.5, roofBackZ - roofDepthZ + 1.2);
  root.add(eaveLight);

  // Rear structural steel columns anchoring the cantilevered roof truss cleanly into the press box concrete
  const roofSupportGeo = track(new THREE.BoxGeometry(0.9, 3.2, 0.9));
  for (let i = 0; i < 9; i += 1) {
    const sx = -38 + (i / 8) * 76;
    const col = new THREE.Mesh(roofSupportGeo, roofUnderMat);
    col.position.set(sx, 30.8, roofBackZ - 2.6);
    root.add(col);
  }

  // =========================================================
  // 7. GIANT 16:9 LIVE MATCH JUMBOTRON (100% UNOBSTRUCTED NORTH)
  // =========================================================
  const screenFrameGroup = new THREE.Group();
  screenFrameGroup.position.set(d.screenCenter.x, d.screenCenter.y, d.screenCenter.z);
  root.add(screenFrameGroup);

  const housingGeo = track(new THREE.BoxGeometry(d.screenWidth + 2.2, d.screenHeight + 2.0, 1.6));
  const housing = new THREE.Mesh(housingGeo, steelMat);
  housing.position.z = -0.9;
  screenFrameGroup.add(housing);

  const pylonGeo = track(new THREE.BoxGeometry(0.95, 13.0, 1.1));
  const pylonL = new THREE.Mesh(pylonGeo, steelMat);
  pylonL.position.set(-d.screenWidth * 0.36, -d.screenHeight / 2 - 5.2, -1.4);
  const pylonR = pylonL.clone();
  pylonR.position.x = d.screenWidth * 0.36;
  screenFrameGroup.add(pylonL, pylonR);

  const bezelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0b4ea2,
      emissive: new THREE.Color(0x1d4ed8),
      emissiveIntensity: 0.38,
      roughness: 0.35,
    })
  );
  const bezelGeo = track(new THREE.BoxGeometry(d.screenWidth + 1.6, 0.28, 0.32));
  const bezelTop = new THREE.Mesh(bezelGeo, bezelMat);
  bezelTop.position.set(0, d.screenHeight / 2 + 0.85, 0.04);
  const bezelBot = bezelTop.clone();
  bezelBot.position.y = -d.screenHeight / 2 - 0.85;
  screenFrameGroup.add(bezelTop, bezelBot);

  const screenGeo = track(new THREE.PlaneGeometry(d.screenWidth, d.screenHeight));
  const screenMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    })
  );
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.set(0, 0, 0.08);
  screenFrameGroup.add(screenMesh);

  // =========================================================
  // 8. SELECTABLE INSTANCED STADIUM SEATS + RAYCAST PROXIES
  // =========================================================
  const seats = getStadiumSeats();
  const seatShellGeo = track(new THREE.BoxGeometry(0.56, 0.09, 0.48));
  const seatBackGeo = track(new THREE.BoxGeometry(0.54, 0.56, 0.09));
  const seatMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.46, metalness: 0.12 }));
  const seatShellInst = new THREE.InstancedMesh(seatShellGeo, seatMat, seats.length);
  const seatBackInst = new THREE.InstancedMesh(seatBackGeo, seatMat, seats.length);
  const seatIndexById = new Map<string, number>();

  const pickGeo = track(new THREE.BoxGeometry(0.95, 1.1, 0.85));
  const pickMat = track(new THREE.MeshBasicMaterial({ visible: false }));
  const seatPickMeshes: THREE.Mesh[] = [];

  seats.forEach((seat, idx) => {
    seatIndexById.set(seat.id, idx);

    _dummy.position.set(seat.position.x, seat.position.y + 0.36, seat.position.z);
    _dummy.rotation.set(0, seat.facingYaw, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    seatShellInst.setMatrixAt(idx, _dummy.matrix);

    const backOffsetZ = Math.cos(seat.facingYaw) * 0.22;
    const backOffsetX = Math.sin(seat.facingYaw) * 0.22;
    _dummy.position.set(
      seat.position.x + backOffsetX,
      seat.position.y + 0.65,
      seat.position.z + backOffsetZ
    );
    _dummy.rotation.set(0, seat.facingYaw, 0);
    _dummy.updateMatrix();
    seatBackInst.setMatrixAt(idx, _dummy.matrix);

    // Authentic Camp Nou grana lower & Blaugrana blue upper default chair palette
    _col.setHex(seat.section === 'south_upper' ? 0x1d4ed8 : seat.isVip ? 0xd97706 : 0xb91c1c);
    seatShellInst.setColorAt(idx, _col);
    seatBackInst.setColorAt(idx, _col);

    const proxy = new THREE.Mesh(pickGeo, pickMat);
    proxy.position.set(seat.position.x, seat.position.y + 0.55, seat.position.z);
    proxy.rotation.y = seat.facingYaw;
    proxy.userData.seatId = seat.id;
    root.add(proxy);
    seatPickMeshes.push(proxy);
  });

  seatShellInst.instanceMatrix.needsUpdate = true;
  seatBackInst.instanceMatrix.needsUpdate = true;
  if (seatShellInst.instanceColor) seatShellInst.instanceColor.needsUpdate = true;
  if (seatBackInst.instanceColor) seatBackInst.instanceColor.needsUpdate = true;
  seatShellInst.computeBoundingSphere();
  seatBackInst.computeBoundingSphere();
  root.add(seatShellInst, seatBackInst);

  // =========================================================
  // 9. ANIMATED INSTANCED BLAUGRANA CROWD
  // =========================================================
  const crowdSlots: CrowdSlot[] = [];
  const stepX = maxCrowdCount < 2200 ? 2.2 : 1.55;
  const populateOvalCrowd = (
    sStart: number,
    sSpan: number,
    yStart: number,
    ySpan: number,
    rows: number,
    tierIdx: 0 | 1 | 2
  ) => {
    for (let r = 0; r < rows; r += 1) {
      const f = (r + 0.5) / rows;
      const s = sStart + f * sSpan;
      const y = yStart + f * ySpan + 0.25;
      const sampleCount = Math.floor(390 / stepX);
      for (let i = 0; i < sampleCount; i += 1) {
        if (crowdSlots.length >= maxCrowdCount) return;
        const hash = (r * 73 + i * 197 + tierIdx * 31) % 100;
        // ~68% natural attendance so Camp Nou's iconic yellow mosaic letters & seat colors still show!
        if (hash < 32) continue;

        const u = i / sampleCount;
        const cIdx = Math.min(contour.length - 1, Math.floor(u * (contour.length - 1)));
        const c = contour[cIdx];

        // Keep North screen bay clear in tiers 2 & 3 behind the giant live screen
        if (tierIdx >= 1 && u > 0.525 && u < 0.69) continue;

        const [wx, wz] = contourPos(c, s);

        // Leave clean clearance around selectable South seats
        if (tierIdx === 0 && wz > d.bowlInnerHalfZ && Math.abs(wx) < 10.5 && r >= 1 && r <= 8) continue;
        if (tierIdx === 0 && wz > d.bowlInnerHalfZ && Math.abs(wx) > 21.5 && Math.abs(wx) < 30.0 && r >= 4 && r <= 7) continue;
        if (tierIdx === 1 && wz > d.bowlInnerHalfZ && Math.abs(wx) < 9.5 && r >= 1 && r <= 5) continue;

        const isAwaySection = u > 0.80 && u < 0.90 && tierIdx === 2;
        const palette = isAwaySection
          ? AWAY_CROWD_COLORS
          : hash % 3 === 0
            ? NEUTRAL_JACKETS
            : HOME_CROWD_COLORS;

        crowdSlots.push({
          x: wx,
          y,
          z: wz,
          facingYaw: Math.atan2(-wx, -wz),
          phase: (hash * 0.0628 + i * 0.19) % (Math.PI * 2),
          angle: c.angle,
          heightScale: 0.9 + (hash % 5) * 0.04,
          shirtHex: palette[(i + r * 3 + hash) % palette.length],
          skinHex: SKIN_TONES[(i * 5 + r * 2 + hash) % SKIN_TONES.length],
        });
      }
    }
  };

  populateOvalCrowd(0.5, lowerSpanS - 0.8, d.lowerBaseY, lowerTopY - d.lowerBaseY, 8, 0);
  populateOvalCrowd(d.upperOffsetZ + 0.5, middleSpanS - 0.8, d.upperBaseY, middleTopY - d.upperBaseY, 6, 1);

  const fanTorsoGeo = track(new THREE.CapsuleGeometry(0.2, 0.34, 4, 8));
  const fanHeadGeo = track(new THREE.SphereGeometry(0.135, 8, 6));
  const fanTorsoMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 }));
  const fanHeadMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 }));

  const crowdTorsoInst = new THREE.InstancedMesh(fanTorsoGeo, fanTorsoMat, crowdSlots.length);
  const crowdHeadInst = new THREE.InstancedMesh(fanHeadGeo, fanHeadMat, crowdSlots.length);
  crowdTorsoInst.frustumCulled = false;
  crowdHeadInst.frustumCulled = false;

  for (let i = 0; i < crowdSlots.length; i += 1) {
    const s = crowdSlots[i];
    _dummy.position.set(s.x, s.y + 0.35, s.z);
    _dummy.rotation.set(0, s.facingYaw, 0);
    _dummy.scale.set(1, s.heightScale, 1);
    _dummy.updateMatrix();
    crowdTorsoInst.setMatrixAt(i, _dummy.matrix);
    _col.setHex(s.shirtHex);
    crowdTorsoInst.setColorAt(i, _col);

    _headDummy.position.set(s.x, s.y + 0.76 * s.heightScale, s.z);
    _headDummy.rotation.set(0, s.facingYaw, 0);
    _headDummy.scale.setScalar(s.heightScale);
    _headDummy.updateMatrix();
    crowdHeadInst.setMatrixAt(i, _headDummy.matrix);
    _col.setHex(s.skinHex);
    crowdHeadInst.setColorAt(i, _col);
  }
  crowdTorsoInst.instanceMatrix.needsUpdate = true;
  crowdHeadInst.instanceMatrix.needsUpdate = true;
  if (crowdTorsoInst.instanceColor) crowdTorsoInst.instanceColor.needsUpdate = true;
  if (crowdHeadInst.instanceColor) crowdHeadInst.instanceColor.needsUpdate = true;
  root.add(crowdTorsoInst, crowdHeadInst);

  // =========================================================
  // 10. LIGHTING RIG (DAY / SUNSET / NIGHT CALIBRATED)
  // =========================================================
  const hemiLight = new THREE.HemisphereLight(0x9ec5fe, 0x223a28, 0.7);
  const keySun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  keySun.position.set(66, 84, 52);
  keySun.castShadow = true;
  keySun.shadow.mapSize.set(2048, 2048);
  keySun.shadow.camera.left = -110;
  keySun.shadow.camera.right = 110;
  keySun.shadow.camera.top = 95;
  keySun.shadow.camera.bottom = -95;
  keySun.shadow.camera.near = 15;
  keySun.shadow.camera.far = 260;
  keySun.shadow.bias = -0.0005;
  root.add(hemiLight, keySun);

  const avatars = new Map<string, StadiumAvatarHandle>();
  let currentLedBaseColor = new THREE.Color(0xffffff);
  let lastCrowdVisibleRatio = 1;

  const applyLighting = (mode: StadiumLightingMode) => {
    if (mode === 'day') {
      hemiLight.color.setHex(0xdbeeff);
      hemiLight.groundColor.setHex(0x3a4d3c);
      hemiLight.intensity = 1.1;
      keySun.color.setHex(0xfff7e6);
      keySun.intensity = 2.4;
      keySun.position.set(68, 92, 58);
      lampEmissiveMat.emissiveIntensity = 0.14;
      vipWindowMat.emissiveIntensity = 0.08;
      fasciaMat.emissiveIntensity = 0.12;
      scoreMat.emissiveIntensity = 0.25;
      floodlightSpots.forEach((s) => {
        s.intensity = 0;
      });
      volumetricMats.forEach((m) => {
        m.uniforms.uOpacity.value = 0.0;
      });
      volumetricMeshes.forEach((m) => {
        m.visible = false;
      });
      skylineMat.color.setHex(0x6b7280);
      outerGroundMat.color.setHex(0x6d6a63);
      plazaMat.color.setHex(0x8a857c);
    } else if (mode === 'sunset') {
      hemiLight.color.setHex(0xfdbe8c);
      hemiLight.groundColor.setHex(0x2d242c);
      hemiLight.intensity = 0.85;
      keySun.color.setHex(0xffab6e);
      keySun.intensity = 2.05;
      keySun.position.set(82, 32, -32);
      lampEmissiveMat.emissiveIntensity = 0.78;
      vipWindowMat.emissiveIntensity = 0.32;
      fasciaMat.emissiveIntensity = 0.26;
      scoreMat.emissiveIntensity = 0.44;
      floodlightSpots.forEach((s) => {
        s.intensity = 34;
        s.color.setHex(0xffedd5);
      });
      volumetricMats.forEach((m) => {
        m.uniforms.uColor.value.setHex(0xffedd5);
        m.uniforms.uOpacity.value = 0.025;
      });
      volumetricMeshes.forEach((m) => {
        m.visible = true;
      });
      skylineMat.color.setHex(0x26263a);
      outerGroundMat.color.setHex(0x3a3432);
      plazaMat.color.setHex(0x4e4844);
    } else {
      // Crisp twilight/night broadcast matching Camp Nou aerial reference (Image 1!)
      hemiLight.color.setHex(0x7ca2cf);
      hemiLight.groundColor.setHex(0x1e2c26);
      hemiLight.intensity = 0.82;
      keySun.color.setHex(0xe8f1ff);
      keySun.intensity = 1.4;
      keySun.position.set(42, 82, 54);
      lampEmissiveMat.emissiveIntensity = 1.2;
      vipWindowMat.emissiveIntensity = 0.42;
      fasciaMat.emissiveIntensity = 0.34;
      scoreMat.emissiveIntensity = 0.56;
      floodlightSpots.forEach((s) => {
        s.intensity = 62;
        s.color.setHex(0xf0f9ff);
      });
      volumetricMats.forEach((m) => {
        m.uniforms.uColor.value.setHex(0xdbeafe);
        m.uniforms.uOpacity.value = 0.036;
      });
      volumetricMeshes.forEach((m) => {
        m.visible = true;
      });
      skylineMat.color.setHex(0x0f1624);
      outerGroundMat.color.setHex(0x242426);
      plazaMat.color.setHex(0x3b3936);
    }
  };

  applyLighting('night');

  const syncSeatColors: StadiumSceneObjects['syncSeatColors'] = (
    occupiedSeatToUser,
    selfSeatId,
    hoveredSeatId
  ) => {
    for (const seat of seats) {
      const idx = seatIndexById.get(seat.id);
      if (idx === undefined) continue;
      if (seat.id === selfSeatId) {
        _col.setHex(0x22c55e);
      } else if (seat.id === hoveredSeatId) {
        _col.setHex(0x38bdf8);
      } else if (occupiedSeatToUser.has(seat.id)) {
        _col.setHex(0xf59e0b);
      } else if (seat.section === 'south_upper') {
        _col.setHex(0x1d4ed8);
      } else if (seat.isVip) {
        _col.setHex(0xd97706);
      } else {
        _col.setHex(0xb91c1c);
      }
      seatShellInst.setColorAt(idx, _col);
      seatBackInst.setColorAt(idx, _col);
    }
    if (seatShellInst.instanceColor) seatShellInst.instanceColor.needsUpdate = true;
    if (seatBackInst.instanceColor) seatBackInst.instanceColor.needsUpdate = true;
  };

  const syncAvatars: StadiumSceneObjects['syncAvatars'] = (
    participants,
    headLooks,
    dt,
    nowMs
  ) => {
    const activeIds = new Set<string>();
    for (const p of participants) {
      const seat = seats.find((s) => s.id === p.seatId);
      if (!seat) continue;
      activeIds.add(p.id);
      let handle = avatars.get(p.id);
      if (
        handle &&
        (handle.name !== p.name || handle.color !== p.color || handle.isHost !== p.isHost)
      ) {
        handle.dispose();
        avatars.delete(p.id);
        handle = undefined;
      }
      if (!handle) {
        handle = buildAvatarMesh(p, seat);
        root.add(handle.group);
        avatars.set(p.id, handle);
      } else if (handle.seatId !== seat.id) {
        handle.seatId = seat.id;
        handle.group.position.set(seat.position.x, seat.position.y, seat.position.z);
        handle.group.rotation.y = seat.facingYaw;
      }

      const look = headLooks[p.id];
      if (look) {
        handle.targetYaw = look.yaw;
        handle.targetPitch = look.pitch;
      }
      handle.curYaw = THREE.MathUtils.damp(handle.curYaw, handle.targetYaw, 8, dt);
      handle.curPitch = THREE.MathUtils.damp(handle.curPitch, handle.targetPitch, 8, dt);
      handle.headPivot.rotation.y = handle.curYaw;
      handle.headPivot.rotation.x = handle.curPitch;

      const ringMat = handle.speakingRing.material as THREE.MeshBasicMaterial;
      if (p.isSpeaking) {
        ringMat.opacity = 0.72 + Math.sin(nowMs * 0.012) * 0.22;
        handle.speakingRing.scale.setScalar(1.06 + Math.sin(nowMs * 0.012) * 0.08);
      } else {
        ringMat.opacity = 0.22;
        handle.speakingRing.scale.setScalar(1);
      }

      if (handle.reactionType && nowMs < handle.reactionUntil) {
        if (handle.reactionType === 'goal') {
          const hop = Math.abs(Math.sin(nowMs * 0.015)) * 0.28;
          handle.group.position.y = seat.position.y + hop;
          handle.leftArmPivot.rotation.x = -2.65 + Math.sin(nowMs * 0.018) * 0.25;
          handle.rightArmPivot.rotation.x = -2.65 - Math.sin(nowMs * 0.018) * 0.25;
        } else if (handle.reactionType === 'applause') {
          handle.group.position.y = seat.position.y;
          const clap = Math.sin(nowMs * 0.024) * 0.35;
          handle.leftArmPivot.rotation.x = -1.1;
          handle.rightArmPivot.rotation.x = -1.1;
          handle.leftArmPivot.rotation.z = -0.35 + clap * 0.4;
          handle.rightArmPivot.rotation.z = 0.35 - clap * 0.4;
        } else {
          handle.group.position.y = seat.position.y;
          handle.rightArmPivot.rotation.x = -1.9 + Math.sin(nowMs * 0.02) * 0.3;
          handle.leftArmPivot.rotation.x = 0;
        }
      } else {
        handle.reactionType = null;
        handle.group.position.y = THREE.MathUtils.damp(handle.group.position.y, seat.position.y, 10, dt);
        handle.leftArmPivot.rotation.x = THREE.MathUtils.damp(handle.leftArmPivot.rotation.x, 0, 8, dt);
        handle.rightArmPivot.rotation.x = THREE.MathUtils.damp(handle.rightArmPivot.rotation.x, 0, 8, dt);
        handle.leftArmPivot.rotation.z = THREE.MathUtils.damp(handle.leftArmPivot.rotation.z, 0, 8, dt);
        handle.rightArmPivot.rotation.z = THREE.MathUtils.damp(handle.rightArmPivot.rotation.z, 0, 8, dt);
      }
    }

    for (const [uid, handle] of avatars.entries()) {
      if (!activeIds.has(uid)) {
        handle.dispose();
        avatars.delete(uid);
      }
    }
  };

  const triggerAvatarReaction: StadiumSceneObjects['triggerAvatarReaction'] = (
    userId,
    kind,
    nowMs
  ) => {
    const handle = avatars.get(userId);
    if (!handle) return;
    handle.reactionType = kind;
    handle.reactionUntil = nowMs + (kind === 'goal' ? 5200 : 2800);
  };

  const setCrowdVisibleRatio = (ratio01: number) => {
    const clamped = Math.max(0.2, Math.min(1, ratio01));
    if (Math.abs(clamped - lastCrowdVisibleRatio) < 0.02) return;
    lastCrowdVisibleRatio = clamped;
    const count = Math.max(120, Math.floor(crowdSlots.length * clamped));
    crowdTorsoInst.count = count;
    crowdHeadInst.count = count;
  };

  const update: StadiumSceneObjects['update'] = ({
    elapsed,
    crowdSurgeActive,
    waveStartedAtMs,
    goalFlash01,
    nowMs,
  }) => {
    ledTex.offset.x = (elapsed * 0.032) % 1;
    if (goalFlash01 > 0.01) {
      currentLedBaseColor.setRGB(
        1 + goalFlash01 * 0.25,
        1 + goalFlash01 * 0.45,
        1 + goalFlash01 * 0.25
      );
      ledMat.emissive.copy(currentLedBaseColor);
      ledMat.emissiveIntensity = 0.48 + goalFlash01 * 0.56;
    } else {
      ledMat.emissive.setHex(0xffffff);
      ledMat.emissiveIntensity = 0.46;
    }

    for (let i = 0; i < cornerFlags.length; i += 1) {
      cornerFlags[i].rotation.y = Math.sin(elapsed * 3.1 + i * 1.4) * 0.25;
    }
    for (let i = 0; i < rimFlags.length; i += 1) {
      rimFlags[i].rotation.y = Math.sin(elapsed * 2.4 + i * 0.9) * 0.22;
    }

    const netRipple = goalFlash01 > 0.01 ? Math.sin(elapsed * 18) * 0.05 * goalFlash01 : 0;
    leftGoal.netMesh.scale.z = 1 + netRipple;
    rightGoal.netMesh.scale.z = 1 + netRipple;

    grassField.update(elapsed);

    const waveElapsedSec = waveStartedAtMs > 0 ? (nowMs - waveStartedAtMs) / 1000 : -1;
    const waveActive = waveElapsedSec >= 0 && waveElapsedSec < 7.5;
    const waveAngle = waveActive ? waveElapsedSec * 1.85 : 0;

    const visibleCount = crowdTorsoInst.count;
    for (let i = 0; i < visibleCount; i += 1) {
      const s = crowdSlots[i];
      let lift = Math.sin(elapsed * (crowdSurgeActive ? 7.8 : 2.1) + s.phase) *
        (crowdSurgeActive ? 0.24 : 0.04);
      if (crowdSurgeActive) {
        lift += 0.36;
      }
      if (waveActive) {
        const diff = Math.atan2(Math.sin(s.angle - waveAngle), Math.cos(s.angle - waveAngle));
        const waveFactor = Math.max(0, 1 - Math.abs(diff) / 0.52);
        lift += waveFactor * 0.72;
      }

      _dummy.position.set(s.x, s.y + 0.35 + lift, s.z);
      _dummy.rotation.set(0, s.facingYaw, 0);
      _dummy.scale.set(1, s.heightScale, 1);
      _dummy.updateMatrix();
      crowdTorsoInst.setMatrixAt(i, _dummy.matrix);

      _headDummy.position.set(s.x, s.y + 0.76 * s.heightScale + lift, s.z);
      _headDummy.rotation.set(0, s.facingYaw, 0);
      _headDummy.scale.setScalar(s.heightScale);
      _headDummy.updateMatrix();
      crowdHeadInst.setMatrixAt(i, _headDummy.matrix);
    }
    crowdTorsoInst.instanceMatrix.needsUpdate = true;
    crowdHeadInst.instanceMatrix.needsUpdate = true;
  };

  return {
    root,
    screenMesh,
    screenFrameGroup,
    seatPickMeshes,
    applyLighting,
    update,
    syncSeatColors,
    syncAvatars,
    triggerAvatarReaction,
    setCrowdVisibleRatio,
    dispose: () => {
      for (const h of avatars.values()) {
        h.dispose();
      }
      avatars.clear();
      for (const item of disposables) {
        item.dispose();
      }
      if (root.parent) root.parent.remove(root);
    },
  };
}
