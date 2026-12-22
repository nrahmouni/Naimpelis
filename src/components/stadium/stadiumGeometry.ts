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
  createHexGoalNetTexture,
  createLedPerimeterTexture,
  createRegulationPitchTextures,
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
  tier: 0 | 1;
}

const FAN_SHIRTS = [
  0xe11d48, 0x2563eb, 0xf8fafc, 0xfacc15, 0x16a34a,
  0x7c3aed, 0x0ea5e9, 0xf97316, 0x1e293b, 0x10b981,
  0x991b1b, 0x1d4ed8, 0xe2e8f0,
];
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

  // Woven net box (front open)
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
  // Hide front face so players/camera see straight into the goal
  const groups = [
    { start: 0, count: 6 }, // right
    { start: 6, count: 6 }, // left
    { start: 12, count: 6 }, // top
    { start: 24, count: 6 }, // back
  ];
  netGeo.clearGroups();
  for (const grp of groups) {
    netGeo.addGroup(grp.start, grp.count, 0);
  }
  const indexAttr = netGeo.getIndex();
  if (indexAttr) {
    const newIndices: number[] = [];
    const arr = indexAttr.array;
    // BoxGeometry faces: 0=+x, 1=-x, 2=+y, 3=-y, 4=+z(front), 5=-z(back)
    const keepFaces = [0, 1, 2, 5];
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

function buildDugoutBench(
  colorHex: number,
  trackDispose: (res: THREE.BufferGeometry | THREE.Material) => void
): THREE.Group {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.72 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.34,
    roughness: 0.08,
    metalness: 0.1,
    transmission: 0.25,
    side: THREE.DoubleSide,
  });
  const seatMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.48, metalness: 0.1 });
  const baseGeo = new THREE.BoxGeometry(8.5, 0.14, 2.2);
  const sideGeo = new THREE.BoxGeometry(0.12, 2.1, 2.1);
  const roofGeo = new THREE.CylinderGeometry(1.4, 1.4, 8.6, 12, 1, true, 0, Math.PI * 0.65);
  roofGeo.rotateZ(Math.PI / 2);
  const seatGeo = new THREE.BoxGeometry(0.62, 0.65, 0.56);
  trackDispose(frameMat);
  trackDispose(glassMat);
  trackDispose(seatMat);
  trackDispose(baseGeo);
  trackDispose(sideGeo);
  trackDispose(roofGeo);
  trackDispose(seatGeo);

  const base = new THREE.Mesh(baseGeo, frameMat);
  base.position.y = 0.07;
  const sideL = new THREE.Mesh(sideGeo, glassMat);
  sideL.position.set(-4.2, 1.1, 0);
  const sideR = new THREE.Mesh(sideGeo, glassMat);
  sideR.position.set(4.2, 1.1, 0);
  const canopy = new THREE.Mesh(roofGeo, glassMat);
  canopy.position.set(0, 1.15, -0.35);
  canopy.rotation.x = -0.35;

  g.add(base, sideL, sideR, canopy);
  for (let i = 0; i < 8; i += 1) {
    const chair = new THREE.Mesh(seatGeo, seatMat);
    chair.position.set(-3.3 + i * 0.94, 0.55, -0.35);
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

  // Seated legs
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

  const collar = new THREE.Mesh(collarGeo, new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }));
  disposables.push(collar.material as THREE.Material);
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

  // Hide own body/tag slightly to prevent camera clipping into own face while seated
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
      for (const d of disposables) {
        d.dispose();
      }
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

  // =========================================================
  // 1. EXTERIOR GROUND & HORIZON CITY SILHOUETTE
  // =========================================================
  const outerGroundGeo = track(new THREE.CircleGeometry(320, 48));
  outerGroundGeo.rotateX(-Math.PI / 2);
  const outerGroundMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x161b22,
      roughness: 0.96,
      metalness: 0.04,
    })
  );
  const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
  outerGround.position.y = -0.35;
  root.add(outerGround);

  // Distant architectural city skyline ring so no angle sees an empty void
  const skylineCount = 54;
  const skylineGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const skylineMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.85,
      metalness: 0.25,
    })
  );
  const skylineMesh = new THREE.InstancedMesh(skylineGeo, skylineMat, skylineCount);
  for (let i = 0; i < skylineCount; i += 1) {
    const a = (i / skylineCount) * Math.PI * 2;
    const dist = 165 + ((i * 29) % 45);
    const h = 18 + ((i * 37) % 52);
    const w = 14 + ((i * 13) % 16);
    _dummy.position.set(Math.cos(a) * dist, h / 2 - 1, Math.sin(a) * dist);
    _dummy.rotation.set(0, -a, 0);
    _dummy.scale.set(w, h, 14 + ((i * 7) % 10));
    _dummy.updateMatrix();
    skylineMesh.setMatrixAt(i, _dummy.matrix);
  }
  skylineMesh.instanceMatrix.needsUpdate = true;
  skylineMesh.computeBoundingSphere();
  root.add(skylineMesh);

  // =========================================================
  // 2. PITCH, APRON, GRASS TUFTS, GOALS, FLAGS, DUGOUTS
  // =========================================================
  const pitchTex = track(createRegulationPitchTextures(anisotropy));
  const concreteTex = track(createArchitecturalConcreteTextures(anisotropy));
  const netTex = track(createHexGoalNetTexture(anisotropy));
  const ledTex = track(createLedPerimeterTexture(anisotropy));

  // Surrounding hybrid dark turf/track apron
  const apronGeo = track(
    new THREE.PlaneGeometry(d.pitchLength + d.apronMarginX * 2 + 8, d.pitchWidth + d.apronMarginZ * 2 + 8)
  );
  apronGeo.rotateX(-Math.PI / 2);
  const apronMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x162922,
      roughness: 0.88,
      metalness: 0.06,
    })
  );
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.position.y = -0.02;
  apron.receiveShadow = true;
  root.add(apron);

  // Main FIFA regulation pitch
  const pitchGeo = track(new THREE.PlaneGeometry(d.pitchLength + 4, d.pitchWidth + 4));
  pitchGeo.rotateX(-Math.PI / 2);
  const pitchMat = track(
    new THREE.MeshStandardMaterial({
      map: pitchTex.map,
      roughnessMap: pitchTex.roughnessMap,
      bumpMap: pitchTex.bumpMap,
      bumpScale: 0.055,
      roughness: 0.84,
      metalness: 0.02,
    })
  );
  const pitch = new THREE.Mesh(pitchGeo, pitchMat);
  pitch.receiveShadow = true;
  root.add(pitch);

  // Subtle wind-swaying turf blades collar around pitch perimeter
  const grassField: InstancedGrassHandle = createInstancedGrassField(root, {
    count: Math.min(820, Math.round(maxCrowdCount * 0.2)),
    innerHalfW: d.halfPitchLength + 1.2,
    innerHalfZ: d.halfPitchWidth + 1.2,
    outerPad: 4.5,
    bladeHeight: 0.22,
  });
  disposables.push(grassField);

  // Regulation goals (West & East ends)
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
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.65, side: THREE.DoubleSide })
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

  // Team dugouts (North side flanking halfway line)
  const homeDugout = buildDugoutBench(0x0ea5e9, track);
  homeDugout.position.set(-14, 0, -d.halfPitchWidth - 3.6);
  const awayDugout = buildDugoutBench(0xe11d48, track);
  awayDugout.position.set(14, 0, -d.halfPitchWidth - 3.6);
  root.add(homeDugout, awayDugout);

  // =========================================================
  // 3. 360° ANIMATED LED PERIMETER BOARDS
  // =========================================================
  const ledMat = track(
    new THREE.MeshStandardMaterial({
      map: ledTex,
      emissiveMap: ledTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.95,
      roughness: 0.32,
      metalness: 0.2,
    })
  );
  const ledH = 1.15;
  const ledLongGeo = track(new THREE.BoxGeometry(d.pitchLength + 12, ledH, 0.35));
  const ledShortGeo = track(new THREE.BoxGeometry(0.35, ledH, d.pitchWidth + 10));

  const ledNorth = new THREE.Mesh(ledLongGeo, ledMat);
  ledNorth.position.set(0, ledH / 2, -d.halfPitchWidth - 5.2);
  const ledSouth = new THREE.Mesh(ledLongGeo, ledMat);
  ledSouth.position.set(0, ledH / 2, d.halfPitchWidth + 5.2);
  const ledWest = new THREE.Mesh(ledShortGeo, ledMat);
  ledWest.position.set(-d.halfPitchLength - 6.0, ledH / 2, 0);
  const ledEast = new THREE.Mesh(ledShortGeo, ledMat);
  ledEast.position.set(d.halfPitchLength + 6.0, ledH / 2, 0);
  root.add(ledNorth, ledSouth, ledWest, ledEast);

  // =========================================================
  // 4. MULTI-TIER ARCHITECTURAL BOWL GRANDSTANDS + VIP RIBBON
  // =========================================================
  const concreteMat = track(
    new THREE.MeshStandardMaterial({
      map: concreteTex.map,
      bumpMap: concreteTex.bumpMap,
      bumpScale: 0.08,
      roughness: 0.88,
      metalness: 0.06,
    })
  );
  const aisleMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.72, metalness: 0.05 })
  );
  const fasciaRingMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    })
  );
  const vipWindowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.35,
    })
  );
  const roofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.38,
      metalness: 0.42,
      side: THREE.DoubleSide,
    })
  );
  const steelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.42,
      metalness: 0.82,
    })
  );

  // Helper to build one tiered stand side (lower + VIP box + upper + canopy + trusses)
  const buildStandSide = (
    length: number,
    innerDist: number,
    posX: number,
    posZ: number,
    rotY: number,
    isNorthScreenSide: boolean
  ) => {
    const g = new THREE.Group();
    g.position.set(posX, 0, posZ);
    g.rotation.y = rotY;

    // Front concrete pitchside retaining wall
    const wallGeo = track(new THREE.BoxGeometry(length, d.lowerBaseY, 0.9));
    const wall = new THREE.Mesh(wallGeo, concreteMat);
    wall.position.set(0, d.lowerBaseY / 2, innerDist);
    wall.receiveShadow = true;
    g.add(wall);

    // Lower bowl stepped concrete risers
    for (let r = 0; r < d.lowerRows; r += 1) {
      const y = d.lowerBaseY + r * d.lowerRowRise;
      const z = innerDist + r * d.lowerRowDepth;
      const riserGeo = track(new THREE.BoxGeometry(length, d.lowerRowRise + 0.35, d.lowerRowDepth + 0.14));
      const riser = new THREE.Mesh(riserGeo, concreteMat);
      riser.position.set(0, y, z);
      riser.receiveShadow = true;
      g.add(riser);
    }

    // Yellow safety stair aisles
    const aisleStepCount = 5;
    for (let a = 0; a < aisleStepCount; a += 1) {
      const ax = -length * 0.4 + (a / (aisleStepCount - 1)) * length * 0.8;
      const aisleGeo = track(new THREE.BoxGeometry(1.15, 0.25, d.lowerRows * d.lowerRowDepth + 0.5));
      const aisle = new THREE.Mesh(aisleGeo, aisleMat);
      aisle.position.set(
        ax,
        d.lowerBaseY + d.lowerRows * d.lowerRowRise * 0.48,
        innerDist + d.lowerRows * d.lowerRowDepth * 0.5
      );
      aisle.rotation.x = Math.atan2(d.lowerRowRise, d.lowerRowDepth);
      g.add(aisle);
    }

    // VIP Executive Ribbon between Lower & Upper tiers
    const vipZ = innerDist + d.lowerRows * d.lowerRowDepth + 1.1;
    const vipY = d.lowerBaseY + d.lowerRows * d.lowerRowRise + 1.15;
    const vipBackingGeo = track(new THREE.BoxGeometry(length, 2.3, 2.2));
    const vipBacking = new THREE.Mesh(vipBackingGeo, steelMat);
    vipBacking.position.set(0, vipY, vipZ + 0.8);
    g.add(vipBacking);

    const vipGlassGeo = track(new THREE.BoxGeometry(length - 2, 1.35, 0.15));
    const vipGlass = new THREE.Mesh(vipGlassGeo, vipWindowMat);
    vipGlass.position.set(0, vipY + 0.1, vipZ - 0.25);
    g.add(vipGlass);

    // Glowing LED tier fascia ring
    const fasciaGeo = track(new THREE.BoxGeometry(length, 0.42, 0.35));
    const fascia = new THREE.Mesh(fasciaGeo, fasciaRingMat);
    fascia.position.set(0, d.upperBaseY - 0.35, innerDist + d.upperOffsetZ - 0.1);
    g.add(fascia);

    // Upper bowl stepped concrete risers
    const upperStartZ = innerDist + d.upperOffsetZ;
    for (let r = 0; r < d.upperRows; r += 1) {
      const y = d.upperBaseY + r * d.upperRowRise;
      const z = upperStartZ + r * d.upperRowDepth;
      const riserGeo = track(new THREE.BoxGeometry(length, d.upperRowRise + 0.42, d.upperRowDepth + 0.16));
      const riser = new THREE.Mesh(riserGeo, concreteMat);
      riser.position.set(0, y, z);
      riser.receiveShadow = true;
      g.add(riser);
    }

    // Architectural outer facade wall closing the stadium shell
    const outerZ = upperStartZ + d.upperRows * d.upperRowDepth + 1.6;
    const outerShellGeo = track(new THREE.BoxGeometry(length + 4, d.roofHeightY + 2, 1.8));
    const outerShell = new THREE.Mesh(outerShellGeo, concreteMat);
    outerShell.position.set(0, (d.roofHeightY + 2) / 2 - 1, outerZ);
    g.add(outerShell);

    // Cantilevered stadium roof canopy
    const roofDepth = isNorthScreenSide ? 20 : 25;
    const roofGeo = track(new THREE.BoxGeometry(length + 6, 0.72, roofDepth));
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(0, d.roofHeightY, outerZ - roofDepth / 2 + 1.5);
    roof.rotation.x = 0.08;
    roof.castShadow = true;
    g.add(roof);

    // Inner canopy LED halo rim
    const haloGeo = track(new THREE.BoxGeometry(length + 2, 0.28, 0.45));
    const halo = new THREE.Mesh(haloGeo, fasciaRingMat);
    halo.position.set(0, d.roofHeightY - 1.15, outerZ - roofDepth + 1.8);
    g.add(halo);

    // Radial steel roof trusses
    const trussCount = Math.max(4, Math.floor(length / 18));
    const trussGeo = track(new THREE.BoxGeometry(0.65, 1.35, roofDepth + 1));
    for (let t = 0; t < trussCount; t += 1) {
      const tx = -length * 0.46 + (t / (trussCount - 1)) * length * 0.92;
      const truss = new THREE.Mesh(trussGeo, steelMat);
      truss.position.set(tx, d.roofHeightY + 0.75, outerZ - roofDepth / 2 + 1.5);
      truss.rotation.x = 0.08;
      g.add(truss);
    }

    root.add(g);
  };

  // South stand (where users sit facing North screen & pitch)
  buildStandSide(126, d.bowlInnerHalfZ, 0, 0, 0, false);
  // North stand (behind giant screen)
  buildStandSide(126, d.bowlInnerHalfZ, 0, 0, Math.PI, true);
  // West stand (behind left goal)
  buildStandSide(94, d.bowlInnerHalfX, 0, 0, -Math.PI / 2, false);
  // East stand (behind right goal)
  buildStandSide(94, d.bowlInnerHalfX, 0, 0, Math.PI / 2, false);

  // Corner structural closure towers & concrete decks (closes gaps between the 4 stands)
  const cornerTowerGeo = track(new THREE.CylinderGeometry(14, 16, d.roofHeightY + 1, 14));
  const cornerPositions: Array<[number, number]> = [
    [-d.bowlInnerHalfX - 9, -d.bowlInnerHalfZ - 9],
    [d.bowlInnerHalfX + 9, -d.bowlInnerHalfZ - 9],
    [-d.bowlInnerHalfX - 9, d.bowlInnerHalfZ + 9],
    [d.bowlInnerHalfX + 9, d.bowlInnerHalfZ + 9],
  ];
  for (const [cx, cz] of cornerPositions) {
    const tower = new THREE.Mesh(cornerTowerGeo, concreteMat);
    tower.position.set(cx, (d.roofHeightY + 1) / 2 - 1, cz);
    root.add(tower);
  }

  // =========================================================
  // 5. FOUR FLOODLIGHT TOWERS + VOLUMETRIC BEAMS
  // =========================================================
  const lampEmissiveMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xf8fafc),
      emissiveIntensity: 3.0,
      roughness: 0.2,
    })
  );
  const volumetricMats: THREE.ShaderMaterial[] = [];
  const volumetricMeshes: THREE.Mesh[] = [];
  const floodlightSpots: THREE.SpotLight[] = [];

  const mastCoords: Array<[number, number]> = [
    [-d.bowlInnerHalfX - 2, -d.bowlInnerHalfZ - 2],
    [d.bowlInnerHalfX + 2, -d.bowlInnerHalfZ - 2],
    [-d.bowlInnerHalfX - 2, d.bowlInnerHalfZ + 2],
    [d.bowlInnerHalfX + 2, d.bowlInnerHalfZ + 2],
  ];

  const mastGeo = track(new THREE.CylinderGeometry(0.95, 1.85, 42, 8));
  const bankGeo = track(new THREE.BoxGeometry(10.5, 4.4, 1.2));
  const lampGridGeo = track(new THREE.PlaneGeometry(9.6, 3.6));
  const beamGeo = track(new THREE.ConeGeometry(28, 72, 18, 1, true));
  beamGeo.translate(0, -36, 0);

  for (const [mx, mz] of mastCoords) {
    const mast = new THREE.Mesh(mastGeo, steelMat);
    mast.position.set(mx, 21, mz);
    root.add(mast);

    const headGroup = new THREE.Group();
    headGroup.position.set(mx, 42.5, mz);
    headGroup.lookAt(0, 0, 0);

    const bank = new THREE.Mesh(bankGeo, steelMat);
    const lamps = new THREE.Mesh(lampGridGeo, lampEmissiveMat);
    lamps.position.z = 0.65;
    headGroup.add(bank, lamps);

    const beamMat = track(createVolumetricBeamMaterial(0xe0f2fe, 0.14));
    volumetricMats.push(beamMat);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.rotation.x = Math.PI / 2;
    beam.position.z = 0.8;
    headGroup.add(beam);
    volumetricMeshes.push(beam);

    root.add(headGroup);

    const spot = new THREE.SpotLight(0xeef6ff, 0, 180, Math.PI * 0.28, 0.65, 1.35);
    spot.position.set(mx, 41.5, mz);
    spot.target.position.set(mx * 0.12, 0, mz * 0.12);
    root.add(spot, spot.target);
    floodlightSpots.push(spot);
  }

  // =========================================================
  // 6. GIANT 16:9 JUMBOTRON SCREEN (ABOVE NORTH STAND)
  // =========================================================
  const screenFrameGroup = new THREE.Group();
  screenFrameGroup.position.set(d.screenCenter.x, d.screenCenter.y, d.screenCenter.z);
  root.add(screenFrameGroup);

  const housingGeo = track(
    new THREE.BoxGeometry(d.screenWidth + 3.2, d.screenHeight + 3.0, 2.2)
  );
  const housing = new THREE.Mesh(housingGeo, steelMat);
  housing.position.z = -1.25;
  screenFrameGroup.add(housing);

  // Speaker wings flanking the giant screen
  const speakerGeo = track(new THREE.BoxGeometry(2.6, d.screenHeight * 0.72, 1.6));
  const speakerL = new THREE.Mesh(speakerGeo, steelMat);
  speakerL.position.set(-d.screenWidth / 2 - 3.2, 0, -0.5);
  const speakerR = speakerL.clone();
  speakerR.position.x = d.screenWidth / 2 + 3.2;
  screenFrameGroup.add(speakerL, speakerR);

  // Steel support pylons anchoring screen frame to North stand
  const pylonGeo = track(new THREE.CylinderGeometry(0.65, 0.85, 18, 10));
  const pylonL = new THREE.Mesh(pylonGeo, steelMat);
  pylonL.position.set(-d.screenWidth * 0.36, -d.screenHeight / 2 - 6, -1.6);
  const pylonR = pylonL.clone();
  pylonR.position.x = d.screenWidth * 0.36;
  screenFrameGroup.add(pylonL, pylonR);

  // Accent LED bezel strip around giant screen
  const bezelTopGeo = track(new THREE.BoxGeometry(d.screenWidth + 2.4, 0.35, 0.45));
  const bezelTop = new THREE.Mesh(bezelTopGeo, fasciaRingMat);
  bezelTop.position.set(0, d.screenHeight / 2 + 1.05, 0.05);
  const bezelBot = bezelTop.clone();
  bezelBot.position.y = -d.screenHeight / 2 - 1.05;
  screenFrameGroup.add(bezelTop, bezelBot);

  // Main live display mesh (faces +Z straight toward South spectator seats!)
  const screenGeo = track(new THREE.PlaneGeometry(d.screenWidth, d.screenHeight));
  const screenMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false, // Preserve crisp video colors without ACES filmic washout
    })
  );
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.set(0, 0, 0.05);
  screenFrameGroup.add(screenMesh);

  // =========================================================
  // 7. SELECTABLE INSTANCED STADIUM SEATS + RAYCAST PROXIES
  // =========================================================
  const seats = getStadiumSeats();
  const seatShellGeo = track(new THREE.BoxGeometry(0.56, 0.09, 0.48));
  const seatBackGeo = track(new THREE.BoxGeometry(0.54, 0.56, 0.09));
  const seatMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48, metalness: 0.14 }));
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

    _col.setHex(seat.isVip ? 0x1e293b : 0x1d4ed8);
    seatShellInst.setColorAt(idx, _col);
    seatBackInst.setColorAt(idx, _col);

    // Invisible raycast mesh for direct click-to-seat picking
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
  // 8. ANIMATED INSTANCED CROWD (TORSO + HEAD PAIRS)
  // =========================================================
  const crowdSlots: CrowdSlot[] = [];
  const addCrowdStrip = (
    count: number,
    length: number,
    innerDist: number,
    rotY: number,
    tier: 0 | 1,
    skipCenterSouthSelectable: boolean
  ) => {
    const rows = tier === 0 ? d.lowerRows : d.upperRows;
    const baseY = tier === 0 ? d.lowerBaseY : d.upperBaseY;
    const rowRise = tier === 0 ? d.lowerRowRise : d.upperRowRise;
    const rowDepth = tier === 0 ? d.lowerRowDepth : d.upperRowDepth;
    const startZ = tier === 0 ? innerDist : innerDist + d.upperOffsetZ;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);

    for (let i = 0; i < count; i += 1) {
      const r = Math.floor((i * 17) % rows);
      const frac = ((i * 0.6180339887) % 1) - 0.5;
      const lx = frac * (length - 5);
      // Leave clean space around selectable user seats on South stand so crowd never clips users
      if (skipCenterSouthSelectable && Math.abs(lx) < 11.5 && r >= 1 && r <= 7) {
        continue;
      }
      const lz = startZ + r * rowDepth;
      const wx = lx * cosR + lz * sinR;
      const wz = -lx * sinR + lz * cosR;
      const wy = baseY + r * rowRise + 0.34;
      crowdSlots.push({
        x: wx,
        y: wy,
        z: wz,
        facingYaw: Math.atan2(-wx, -wz),
        phase: (i * 0.73) % (Math.PI * 2),
        angle: Math.atan2(wz, wx),
        heightScale: 0.9 + ((i * 13) % 5) * 0.045,
        shirtHex: FAN_SHIRTS[(i * 7 + r * 3) % FAN_SHIRTS.length],
        skinHex: SKIN_TONES[(i * 5 + r * 2) % SKIN_TONES.length],
        tier,
      });
    }
  };

  const perStrip = Math.max(160, Math.floor(maxCrowdCount / 8));
  // Lower + upper bowls across all 4 stands
  addCrowdStrip(perStrip, 122, d.bowlInnerHalfZ, 0, 0, true);
  addCrowdStrip(Math.floor(perStrip * 0.85), 122, d.bowlInnerHalfZ, 0, 1, true);
  addCrowdStrip(perStrip, 122, d.bowlInnerHalfZ, Math.PI, 0, false);
  addCrowdStrip(Math.floor(perStrip * 0.85), 122, d.bowlInnerHalfZ, Math.PI, 1, false);
  addCrowdStrip(Math.floor(perStrip * 0.8), 90, d.bowlInnerHalfX, -Math.PI / 2, 0, false);
  addCrowdStrip(Math.floor(perStrip * 0.7), 90, d.bowlInnerHalfX, -Math.PI / 2, 1, false);
  addCrowdStrip(Math.floor(perStrip * 0.8), 90, d.bowlInnerHalfX, Math.PI / 2, 0, false);
  addCrowdStrip(Math.floor(perStrip * 0.7), 90, d.bowlInnerHalfX, Math.PI / 2, 1, false);

  const fanTorsoGeo = track(new THREE.BoxGeometry(0.46, 0.56, 0.28));
  const fanHeadGeo = track(new THREE.SphereGeometry(0.145, 7, 6));
  const fanTorsoMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 }));
  const fanHeadMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 }));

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
  // 9. LIGHTING RIG (SUN / HEMI / FILL — CONTROLLED BY MODE)
  // =========================================================
  const hemiLight = new THREE.HemisphereLight(0x9ec5fe, 0x1a3622, 0.55);
  const keySun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  keySun.position.set(62, 78, 44);
  keySun.castShadow = true;
  keySun.shadow.mapSize.set(2048, 2048);
  keySun.shadow.camera.left = -78;
  keySun.shadow.camera.right = 78;
  keySun.shadow.camera.top = 60;
  keySun.shadow.camera.bottom = -60;
  keySun.shadow.camera.near = 15;
  keySun.shadow.camera.far = 220;
  keySun.shadow.bias = -0.0005;
  root.add(hemiLight, keySun);

  const avatars = new Map<string, StadiumAvatarHandle>();
  let currentLedBaseColor = new THREE.Color(0xffffff);
  let lastCrowdVisibleRatio = 1;

  const applyLighting = (mode: StadiumLightingMode) => {
    if (mode === 'day') {
      hemiLight.color.setHex(0xbde0fe);
      hemiLight.groundColor.setHex(0x2d5a34);
      hemiLight.intensity = 1.15;
      keySun.color.setHex(0xfff7e6);
      keySun.intensity = 2.65;
      keySun.position.set(65, 92, 48);
      lampEmissiveMat.emissiveIntensity = 0.25;
      vipWindowMat.emissiveIntensity = 0.15;
      fasciaRingMat.color.setHex(0x0284c7);
      fasciaRingMat.emissive.setHex(0x0284c7);
      fasciaRingMat.emissiveIntensity = 0.35;
      floodlightSpots.forEach((s) => {
        s.intensity = 0;
      });
      volumetricMats.forEach((m) => {
        m.uniforms.uOpacity.value = 0.0;
      });
      volumetricMeshes.forEach((m) => {
        m.visible = false;
      });
      skylineMat.color.setHex(0x475569);
      outerGroundMat.color.setHex(0x334155);
    } else if (mode === 'sunset') {
      hemiLight.color.setHex(0xfdba74);
      hemiLight.groundColor.setHex(0x2b2430);
      hemiLight.intensity = 0.78;
      keySun.color.setHex(0xff9f5a);
      keySun.intensity = 2.15;
      keySun.position.set(82, 26, -32);
      lampEmissiveMat.emissiveIntensity = 1.9;
      vipWindowMat.emissiveIntensity = 0.75;
      fasciaRingMat.color.setHex(0xf97316);
      fasciaRingMat.emissive.setHex(0xf97316);
      fasciaRingMat.emissiveIntensity = 0.95;
      floodlightSpots.forEach((s) => {
        s.intensity = 160;
        s.color.setHex(0xffedd5);
      });
      volumetricMats.forEach((m) => {
        m.uniforms.uColor.value.setHex(0xffedd5);
        m.uniforms.uOpacity.value = 0.09;
      });
      volumetricMeshes.forEach((m) => {
        m.visible = true;
      });
      skylineMat.color.setHex(0x1f2438);
      outerGroundMat.color.setHex(0x1c1921);
    } else {
      // Night champions-league stadium atmosphere
      hemiLight.color.setHex(0x4c6b94);
      hemiLight.groundColor.setHex(0x14261c);
      hemiLight.intensity = 0.58;
      keySun.color.setHex(0xdbeafe);
      keySun.intensity = 0.95;
      keySun.position.set(42, 68, 52);
      lampEmissiveMat.emissiveIntensity = 3.2;
      vipWindowMat.emissiveIntensity = 1.05;
      fasciaRingMat.color.setHex(0x10b981);
      fasciaRingMat.emissive.setHex(0x10b981);
      fasciaRingMat.emissiveIntensity = 1.35;
      floodlightSpots.forEach((s) => {
        s.intensity = 340;
        s.color.setHex(0xf0f9ff);
      });
      volumetricMats.forEach((m) => {
        m.uniforms.uColor.value.setHex(0xe0f2fe);
        m.uniforms.uOpacity.value = 0.14;
      });
      volumetricMeshes.forEach((m) => {
        m.visible = true;
      });
      skylineMat.color.setHex(0x090f1d);
      outerGroundMat.color.setHex(0x0d121a);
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
      } else if (seat.isVip) {
        _col.setHex(0x334155);
      } else {
        _col.setHex(0x1e40af);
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

      // Smoothly interpolate head yaw/pitch from remote peer updates
      const look = headLooks[p.id];
      if (look) {
        handle.targetYaw = look.yaw;
        handle.targetPitch = look.pitch;
      }
      handle.curYaw = THREE.MathUtils.damp(handle.curYaw, handle.targetYaw, 8, dt);
      handle.curPitch = THREE.MathUtils.damp(handle.curPitch, handle.targetPitch, 8, dt);
      handle.headPivot.rotation.y = handle.curYaw;
      handle.headPivot.rotation.x = handle.curPitch;

      // Speaking halo pulse
      const ringMat = handle.speakingRing.material as THREE.MeshBasicMaterial;
      if (p.isSpeaking) {
        ringMat.opacity = 0.72 + Math.sin(nowMs * 0.012) * 0.22;
        handle.speakingRing.scale.setScalar(1.06 + Math.sin(nowMs * 0.012) * 0.08);
      } else {
        ringMat.opacity = 0.22;
        handle.speakingRing.scale.setScalar(1);
      }

      // Arm reaction animations (goal cheer, applause clap, whistle wave)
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
    // Scroll LED perimeter boards smoothly
    ledTex.offset.x = (elapsed * 0.032) % 1;
    if (goalFlash01 > 0.01) {
      currentLedBaseColor.setRGB(
        1 + goalFlash01 * 0.6,
        1 + goalFlash01 * 1.4,
        1 + goalFlash01 * 0.6
      );
      ledMat.emissive.copy(currentLedBaseColor);
      ledMat.emissiveIntensity = 1.0 + goalFlash01 * 2.1;
    } else {
      ledMat.emissive.setHex(0xffffff);
      ledMat.emissiveIntensity = 0.92;
    }

    // Corner flag gentle breeze
    for (let i = 0; i < cornerFlags.length; i += 1) {
      cornerFlags[i].rotation.y = Math.sin(elapsed * 3.1 + i * 1.4) * 0.25;
    }

    // Goal net subtle ripple on goal reaction
    const netRipple = goalFlash01 > 0.01 ? Math.sin(elapsed * 18) * 0.05 * goalFlash01 : 0;
    leftGoal.netMesh.scale.z = 1 + netRipple;
    rightGoal.netMesh.scale.z = 1 + netRipple;

    grassField.update(elapsed);

    // Animate crowd: idle sway, goal cheer surge, and traveling Mexican wave ("la ola")
    const waveElapsedSec = waveStartedAtMs > 0 ? (nowMs - waveStartedAtMs) / 1000 : -1;
    const waveActive = waveElapsedSec >= 0 && waveElapsedSec < 7.5;
    const waveAngle = waveActive ? waveElapsedSec * 1.85 : 0;

    const visibleCount = crowdTorsoInst.count;
    for (let i = 0; i < visibleCount; i += 1) {
      const s = crowdSlots[i];
      let lift = Math.sin(elapsed * (crowdSurgeActive ? 7.8 : 2.1) + s.phase) *
        (crowdSurgeActive ? 0.24 : 0.04);
      if (crowdSurgeActive) {
        lift += 0.36; // crowd stands up!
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
