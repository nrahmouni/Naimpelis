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

// Realistic stadium attire: deep navy/slate jackets + home/away club colors (no neon confetti)
const HOME_CROWD_COLORS = [
  0x0f172a, 0x1e293b, 0x1e3a8a, 0x1d4ed8, 0xe2e8f0, 0xcbd5e1, 0x334155, 0x172554,
];
const AWAY_CROWD_COLORS = [
  0x1f2937, 0x991b1b, 0xb91c1c, 0x374151, 0xd6d3d1, 0x0f172a, 0x7f1d1d, 0x475569,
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
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.42, metalness: 0.76 });
  // Dark smoked acrylic canopy so dugouts read clearly as team benches, never white goal frames
  const smokedGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.56,
    roughness: 0.14,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  const seatMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.58, metalness: 0.08 });
  const baseGeo = new THREE.BoxGeometry(8.6, 0.12, 2.0);
  const backGeo = new THREE.BoxGeometry(8.6, 1.35, 0.1);
  const sideGeo = new THREE.BoxGeometry(0.1, 1.45, 1.9);
  const roofGeo = new THREE.CylinderGeometry(1.15, 1.15, 8.6, 12, 1, true, 0, Math.PI * 0.58);
  roofGeo.rotateZ(Math.PI / 2);
  const seatGeo = new THREE.BoxGeometry(0.56, 0.52, 0.48);
  trackDispose(frameMat);
  trackDispose(smokedGlassMat);
  trackDispose(seatMat);
  trackDispose(baseGeo);
  trackDispose(backGeo);
  trackDispose(sideGeo);
  trackDispose(roofGeo);
  trackDispose(seatGeo);

  const base = new THREE.Mesh(baseGeo, frameMat);
  base.position.y = 0.06;
  const back = new THREE.Mesh(backGeo, smokedGlassMat);
  back.position.set(0, 0.72, -0.92);
  const sideL = new THREE.Mesh(sideGeo, smokedGlassMat);
  sideL.position.set(-4.26, 0.76, 0);
  const sideR = new THREE.Mesh(sideGeo, smokedGlassMat);
  sideR.position.set(4.26, 0.76, 0);
  const canopy = new THREE.Mesh(roofGeo, smokedGlassMat);
  canopy.position.set(0, 0.88, -0.22);
  canopy.rotation.x = -0.45;

  g.add(base, back, sideL, sideR, canopy);
  for (let i = 0; i < 8; i += 1) {
    const chair = new THREE.Mesh(seatGeo, seatMat);
    chair.position.set(-3.2 + i * 0.91, 0.44, -0.42);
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

  // Team dugouts (North side flanking halfway line, recessed behind touchline)
  const homeDugout = buildDugoutBench(0x1d4ed8, track);
  homeDugout.position.set(-14, 0, -d.halfPitchWidth - 2.9);
  const awayDugout = buildDugoutBench(0x991b1b, track);
  awayDugout.position.set(14, 0, -d.halfPitchWidth - 2.9);
  root.add(homeDugout, awayDugout);

  // =========================================================
  // 3. 360° ANIMATED LED PERIMETER BOARDS (CLAMPED EMISSIVE)
  // =========================================================
  const ledMat = track(
    new THREE.MeshStandardMaterial({
      map: ledTex,
      emissiveMap: ledTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.5,
      roughness: 0.42,
      metalness: 0.15,
    })
  );
  const ledH = 1.05;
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
      bumpScale: 0.06,
      roughness: 0.88,
      metalness: 0.06,
    })
  );
  const bowlDeckMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1a2638, // subtle architectural seat-bank navy backing
      roughness: 0.78,
      metalness: 0.08,
    })
  );
  const aisleMat = track(
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.82, metalness: 0.04 })
  );
  const railMat = track(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.72 })
  );
  const fasciaRingMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.48,
      roughness: 0.35,
    })
  );
  const vipWindowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2d4b7,
      emissive: 0xd97706,
      emissiveIntensity: 0.32,
      roughness: 0.25,
      metalness: 0.45,
    })
  );
  const roofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.45,
      metalness: 0.38,
      side: THREE.DoubleSide,
    })
  );
  const roofUnderMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.65,
      metalness: 0.4,
    })
  );
  const steelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.38,
      metalness: 0.82,
    })
  );

  const lowerSpanZ = d.lowerRows * d.lowerRowDepth;
  const upperStartOffset = d.upperOffsetZ;
  const upperSpanZ = d.upperRows * d.upperRowDepth;
  const outerWallOffset = upperStartOffset + upperSpanZ + 1.4;

  // Helper to build one tiered stand side (lower + VIP box + upper + canopy + trusses)
  // For the North screen side, upper bowl & roof split cleanly into left/right wings so
  // the 40x22.5m giant screen rises unobstructed with zero clipping from any camera angle!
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

    // Front concrete pitchside retaining wall + sleek tubular handrail
    const wallGeo = track(new THREE.BoxGeometry(length, d.lowerBaseY, 0.72));
    const wall = new THREE.Mesh(wallGeo, concreteMat);
    wall.position.set(0, d.lowerBaseY / 2, innerDist - 0.38);
    wall.receiveShadow = true;
    g.add(wall);

    const railGeo = track(new THREE.BoxGeometry(length, 0.08, 0.08));
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.position.set(0, d.lowerBaseY + 0.52, innerDist - 0.25);
    g.add(rail);

    // Lower bowl stepped concrete risers + subtle navy seat bank strip
    for (let r = 0; r < d.lowerRows; r += 1) {
      const y = d.lowerBaseY + r * d.lowerRowRise;
      const z = innerDist + r * d.lowerRowDepth;
      const riserGeo = track(new THREE.BoxGeometry(length, d.lowerRowRise + 0.24, d.lowerRowDepth + 0.08));
      const riser = new THREE.Mesh(riserGeo, concreteMat);
      riser.position.set(0, y - 0.06, z);
      riser.receiveShadow = true;
      g.add(riser);

      const bankStripGeo = track(new THREE.BoxGeometry(length - 0.4, 0.14, d.lowerRowDepth * 0.62));
      const bankStrip = new THREE.Mesh(bankStripGeo, bowlDeckMat);
      bankStrip.position.set(0, y + d.lowerRowRise * 0.36, z + 0.04);
      g.add(bankStrip);
    }

    // Solid concrete back-slope under lower tier (prevents light leaks/hollow voids in orbit view)
    const lowerBackGeo = track(new THREE.BoxGeometry(length, d.lowerBaseY + d.lowerRows * d.lowerRowRise, 0.9));
    const lowerBack = new THREE.Mesh(lowerBackGeo, concreteMat);
    lowerBack.position.set(0, (d.lowerBaseY + d.lowerRows * d.lowerRowRise) / 2, innerDist + lowerSpanZ + 0.2);
    g.add(lowerBack);

    // Flush concrete stair aisles (clean architectural lines, no floating yellow planks)
    const aisleCount = Math.max(4, Math.floor(length / 24));
    for (let a = 0; a < aisleCount; a += 1) {
      const ax = -length * 0.38 + (a / (aisleCount - 1)) * length * 0.76;
      const aisleGeo = track(new THREE.BoxGeometry(1.1, 0.14, lowerSpanZ - 0.2));
      const aisle = new THREE.Mesh(aisleGeo, aisleMat);
      aisle.position.set(
        ax,
        d.lowerBaseY + d.lowerRows * d.lowerRowRise * 0.47,
        innerDist + lowerSpanZ * 0.46
      );
      aisle.rotation.x = -Math.atan2(d.lowerRowRise, d.lowerRowDepth);
      g.add(aisle);
    }

    // VIP Executive Hospitality Ribbon strictly behind lower bowl (z >= innerDist + lowerSpanZ + 0.6)
    const vipZ = innerDist + lowerSpanZ + 1.05;
    const vipBaseY = d.lowerBaseY + d.lowerRows * d.lowerRowRise;
    const vipH = d.upperBaseY - vipBaseY;
    const vipBackingGeo = track(new THREE.BoxGeometry(length, Math.max(2.0, vipH), 2.1));
    const vipBacking = new THREE.Mesh(vipBackingGeo, steelMat);
    vipBacking.position.set(0, vipBaseY + vipH * 0.5, vipZ + 0.85);
    g.add(vipBacking);

    const vipGlassGeo = track(new THREE.BoxGeometry(length - 2.4, Math.max(1.1, vipH * 0.52), 0.14));
    const vipGlass = new THREE.Mesh(vipGlassGeo, vipWindowMat);
    vipGlass.position.set(0, vipBaseY + vipH * 0.54, vipZ - 0.22);
    g.add(vipGlass);

    // Sleek LED fascia ring flush along the front edge of the upper bowl balcony
    const upperStartZ = innerDist + upperStartOffset;
    const fasciaGeo = track(new THREE.BoxGeometry(length, 0.34, 0.32));
    const fascia = new THREE.Mesh(fasciaGeo, fasciaRingMat);
    fascia.position.set(0, d.upperBaseY - 0.26, upperStartZ - 0.42);
    g.add(fascia);

    // Helper to populate a horizontal span of the upper tier, outer wall, roof & trusses
    const addUpperSegment = (segCenterX: number, segLen: number) => {
      if (segLen <= 1) return;
      for (let r = 0; r < d.upperRows; r += 1) {
        const y = d.upperBaseY + r * d.upperRowRise;
        const z = upperStartZ + r * d.upperRowDepth;
        const riserGeo = track(new THREE.BoxGeometry(segLen, d.upperRowRise + 0.32, d.upperRowDepth + 0.08));
        const riser = new THREE.Mesh(riserGeo, concreteMat);
        riser.position.set(segCenterX, y - 0.08, z);
        riser.receiveShadow = true;
        g.add(riser);

        const bankStripGeo = track(new THREE.BoxGeometry(segLen - 0.3, 0.16, d.upperRowDepth * 0.62));
        const bankStrip = new THREE.Mesh(bankStripGeo, bowlDeckMat);
        bankStrip.position.set(segCenterX, y + d.upperRowRise * 0.38, z + 0.04);
        g.add(bankStrip);
      }

      // Outer structural concrete wall closing the stadium shell
      const outerZ = innerDist + outerWallOffset;
      const outerShellGeo = track(new THREE.BoxGeometry(segLen + 0.8, d.roofHeightY + 1.5, 1.8));
      const outerShell = new THREE.Mesh(outerShellGeo, concreteMat);
      outerShell.position.set(segCenterX, (d.roofHeightY + 1.5) / 2 - 0.5, outerZ);
      g.add(outerShell);

      // Architectural louvered vertical exterior ribs for crisp silhouette from orbit view
      const ribCount = Math.max(2, Math.floor(segLen / 9));
      const ribGeo = track(new THREE.BoxGeometry(0.65, d.roofHeightY, 0.8));
      for (let i = 0; i < ribCount; i += 1) {
        const rx = segCenterX - segLen * 0.45 + (ribCount === 1 ? 0 : (i / (ribCount - 1)) * segLen * 0.9);
        const rib = new THREE.Mesh(ribGeo, steelMat);
        rib.position.set(rx, d.roofHeightY * 0.5, outerZ + 1.15);
        g.add(rib);
      }

      // Cantilevered stadium roof canopy (stops cleanly above lower bowl edge)
      const roofDepth = 18.5;
      const roofCenterZ = outerZ - roofDepth * 0.5 + 1.1;
      const roofGeo = track(new THREE.BoxGeometry(segLen + 1.4, 0.65, roofDepth));
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.set(segCenterX, d.roofHeightY, roofCenterZ);
      roof.rotation.x = 0.06;
      roof.castShadow = true;
      g.add(roof);

      const roofUnderGeo = track(new THREE.BoxGeometry(segLen + 0.8, 0.25, roofDepth - 1.2));
      const roofUnder = new THREE.Mesh(roofUnderGeo, roofUnderMat);
      roofUnder.position.set(segCenterX, d.roofHeightY - 0.45, roofCenterZ);
      roofUnder.rotation.x = 0.06;
      g.add(roofUnder);

      // Subtle inner canopy rim LED accent
      const haloGeo = track(new THREE.BoxGeometry(segLen, 0.22, 0.34));
      const halo = new THREE.Mesh(haloGeo, fasciaRingMat);
      halo.position.set(segCenterX, d.roofHeightY - 0.82, outerZ - roofDepth + 1.45);
      g.add(halo);

      // Radial steel roof trusses
      const trussCount = Math.max(2, Math.floor(segLen / 14));
      const trussGeo = track(new THREE.BoxGeometry(0.55, 1.15, roofDepth + 0.8));
      for (let t = 0; t < trussCount; t += 1) {
        const tx =
          segCenterX - segLen * 0.44 + (trussCount === 1 ? 0 : (t / (trussCount - 1)) * segLen * 0.88);
        const truss = new THREE.Mesh(trussGeo, steelMat);
        truss.position.set(tx, d.roofHeightY + 0.62, roofCenterZ);
        truss.rotation.x = 0.06;
        g.add(truss);
      }
    };

    if (isNorthScreenSide) {
      // Leave clean architectural opening behind the giant 40m screen (|x| <= 22.5)
      const gapHalf = d.screenWidth * 0.5 + 2.8;
      const wingLen = length * 0.5 - gapHalf;
      addUpperSegment(-gapHalf - wingLen * 0.5, wingLen);
      addUpperSegment(gapHalf + wingLen * 0.5, wingLen);

      // Lower-profile architectural gantry backing behind the screen so orbit view sees a clean facade
      const gantryBackGeo = track(new THREE.BoxGeometry(gapHalf * 2 + 1.2, d.roofHeightY - 2, 1.6));
      const gantryBack = new THREE.Mesh(gantryBackGeo, concreteMat);
      gantryBack.position.set(0, (d.roofHeightY - 2) * 0.5, innerDist + outerWallOffset);
      g.add(gantryBack);
    } else {
      addUpperSegment(0, length);
    }

    root.add(g);
  };

  // South stand (where users sit facing North screen & pitch)
  buildStandSide(126, d.bowlInnerHalfZ, 0, 0, 0, false);
  // North stand (behind giant screen, split upper/roof wings for unobstructed sightlines)
  buildStandSide(126, d.bowlInnerHalfZ, 0, 0, Math.PI, true);
  // West stand (behind left goal)
  buildStandSide(90, d.bowlInnerHalfX, 0, 0, -Math.PI / 2, false);
  // East stand (behind right goal)
  buildStandSide(90, d.bowlInnerHalfX, 0, 0, Math.PI / 2, false);

  // Seamless angled corner bowl connectors (local +Z points strictly outward away from pitch)
  const cornerConfigs: Array<{ x: number; z: number; rotY: number }> = [
    { x: -d.bowlInnerHalfX - 11.5, z: -d.bowlInnerHalfZ - 11.5, rotY: -Math.PI * 0.75 },
    { x: d.bowlInnerHalfX + 11.5, z: -d.bowlInnerHalfZ - 11.5, rotY: Math.PI * 0.75 },
    { x: -d.bowlInnerHalfX - 11.5, z: d.bowlInnerHalfZ + 11.5, rotY: -Math.PI * 0.25 },
    { x: d.bowlInnerHalfX + 11.5, z: d.bowlInnerHalfZ + 11.5, rotY: Math.PI * 0.25 },
  ];
  const cornerShellGeo = track(new THREE.BoxGeometry(30, d.roofHeightY + 1.2, 2.2));
  const cornerRoofGeo = track(new THREE.BoxGeometry(31, 0.7, 21));
  const cornerLowerGeo = track(new THREE.BoxGeometry(28, d.lowerBaseY + d.lowerRows * d.lowerRowRise, 10));
  for (const cfg of cornerConfigs) {
    const cg = new THREE.Group();
    cg.position.set(cfg.x, 0, cfg.z);
    cg.rotation.y = cfg.rotY;

    const shell = new THREE.Mesh(cornerShellGeo, concreteMat);
    shell.position.set(0, (d.roofHeightY + 1.2) * 0.5 - 0.5, 11.5);
    const lDeck = new THREE.Mesh(cornerLowerGeo, bowlDeckMat);
    lDeck.position.set(0, (d.lowerBaseY + d.lowerRows * d.lowerRowRise) * 0.45, 5.5);
    const cRoof = new THREE.Mesh(cornerRoofGeo, roofMat);
    cRoof.position.set(0, d.roofHeightY, 2.5);
    cRoof.rotation.x = 0.06;

    cg.add(shell, lDeck, cRoof);
    root.add(cg);
  }

  // =========================================================
  // 5. EXTERIOR FLOODLIGHT TOWERS (CLEAN & GLARE-FREE)
  // =========================================================
  const lampEmissiveMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: new THREE.Color(0xe0f2fe),
      emissiveIntensity: 1.2,
      roughness: 0.3,
    })
  );
  const volumetricMats: THREE.ShaderMaterial[] = [];
  const volumetricMeshes: THREE.Mesh[] = [];
  const floodlightSpots: THREE.SpotLight[] = [];

  // Placed strictly outside the stadium corners so masts/cones never clip the camera or stands
  const mastCoords: Array<[number, number]> = [
    [-d.bowlInnerHalfX - 18, -d.bowlInnerHalfZ - 18],
    [d.bowlInnerHalfX + 18, -d.bowlInnerHalfZ - 18],
    [-d.bowlInnerHalfX - 18, d.bowlInnerHalfZ + 18],
    [d.bowlInnerHalfX + 18, d.bowlInnerHalfZ + 18],
  ];

  const mastGeo = track(new THREE.CylinderGeometry(0.75, 1.5, 39, 10));
  const bankGeo = track(new THREE.BoxGeometry(9.2, 3.6, 1.0));
  const lampGridGeo = track(new THREE.PlaneGeometry(8.4, 2.9));
  const beamGeo = track(new THREE.ConeGeometry(9.5, 28, 16, 1, true));
  beamGeo.translate(0, -14, 0);

  for (const [mx, mz] of mastCoords) {
    const mast = new THREE.Mesh(mastGeo, steelMat);
    mast.position.set(mx, 19.5, mz);
    root.add(mast);

    const headGroup = new THREE.Group();
    headGroup.position.set(mx, 39.2, mz);
    headGroup.lookAt(0, 0, 0);

    const bank = new THREE.Mesh(bankGeo, steelMat);
    const lamps = new THREE.Mesh(lampGridGeo, lampEmissiveMat);
    lamps.position.z = 0.56;
    headGroup.add(bank, lamps);

    // Subtle atmospheric light shaft near the tower head only (never crosses spectator cameras)
    const beamMat = track(createVolumetricBeamMaterial(0xdbeafe, 0.04));
    volumetricMats.push(beamMat);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.rotation.x = Math.PI / 2;
    beam.position.z = 0.8;
    headGroup.add(beam);
    volumetricMeshes.push(beam);

    root.add(headGroup);

    const spot = new THREE.SpotLight(0xeef6ff, 0, 210, Math.PI * 0.3, 0.75, 1.05);
    spot.position.set(mx, 38.5, mz);
    spot.target.position.set(mx * 0.1, 0, mz * 0.1);
    root.add(spot, spot.target);
    floodlightSpots.push(spot);
  }

  // =========================================================
  // 6. GIANT 16:9 JUMBOTRON SCREEN (100% UNOBSTRUCTED NORTH)
  // =========================================================
  const screenFrameGroup = new THREE.Group();
  screenFrameGroup.position.set(d.screenCenter.x, d.screenCenter.y, d.screenCenter.z);
  root.add(screenFrameGroup);

  const housingGeo = track(
    new THREE.BoxGeometry(d.screenWidth + 2.6, d.screenHeight + 2.4, 1.9)
  );
  const housing = new THREE.Mesh(housingGeo, steelMat);
  housing.position.z = -1.05;
  screenFrameGroup.add(housing);

  // Sleek flanking line-array speaker towers
  const speakerGeo = track(new THREE.BoxGeometry(1.8, d.screenHeight * 0.68, 1.3));
  const speakerL = new THREE.Mesh(speakerGeo, steelMat);
  speakerL.position.set(-d.screenWidth / 2 - 2.4, 0, -0.5);
  const speakerR = speakerL.clone();
  speakerR.position.x = d.screenWidth / 2 + 2.4;
  screenFrameGroup.add(speakerL, speakerR);

  // Twin steel A-frame pylons anchoring cleanly behind the North lower wall
  const pylonGeo = track(new THREE.BoxGeometry(1.05, 13.5, 1.25));
  const pylonL = new THREE.Mesh(pylonGeo, steelMat);
  pylonL.position.set(-d.screenWidth * 0.36, -d.screenHeight / 2 - 5.5, -1.65);
  const pylonR = pylonL.clone();
  pylonR.position.x = d.screenWidth * 0.36;
  screenFrameGroup.add(pylonL, pylonR);

  // Horizontal structural struts connecting screen back to North gantry wall
  const strutGeo = track(new THREE.BoxGeometry(1.1, 1.1, 19.5));
  for (const sx of [-d.screenWidth * 0.36, d.screenWidth * 0.36]) {
    const strut = new THREE.Mesh(strutGeo, steelMat);
    strut.position.set(sx, 0, -10.8);
    screenFrameGroup.add(strut);
  }

  // Thin LED accent trim along top & bottom edges of screen
  const bezelGeo = track(new THREE.BoxGeometry(d.screenWidth + 1.8, 0.28, 0.32));
  const bezelTop = new THREE.Mesh(bezelGeo, fasciaRingMat);
  bezelTop.position.set(0, d.screenHeight / 2 + 0.92, 0.04);
  const bezelBot = bezelTop.clone();
  bezelBot.position.y = -d.screenHeight / 2 - 0.92;
  screenFrameGroup.add(bezelTop, bezelBot);

  // Main live display mesh (faces +Z straight toward South spectator seats)
  const screenGeo = track(new THREE.PlaneGeometry(d.screenWidth, d.screenHeight));
  const screenMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false, // Preserve crisp video colors without ACES filmic washout
    })
  );
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.set(0, 0, 0.08);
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
  // 8. ANIMATED INSTANCED CROWD (ROW-BY-ROW CLUSTERED FANS)
  // =========================================================
  const crowdSlots: CrowdSlot[] = [];
  const addCrowdStrip = (
    length: number,
    innerDist: number,
    rotY: number,
    tier: 0 | 1,
    opts: {
      skipCenterSouthSelectable?: boolean;
      skipNorthScreenBay?: boolean;
      palette: readonly number[];
      densityStep?: number;
    }
  ) => {
    const rows = tier === 0 ? d.lowerRows : d.upperRows;
    const baseY = tier === 0 ? d.lowerBaseY : d.upperBaseY;
    const rowRise = tier === 0 ? d.lowerRowRise : d.upperRowRise;
    const rowDepth = tier === 0 ? d.lowerRowDepth : d.upperRowDepth;
    const startZ = tier === 0 ? innerDist + 0.15 : innerDist + d.upperOffsetZ + 0.15;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const aisleSpacing = 24;
    const spacingX = opts.densityStep ?? 1.45;
    const maxCols = Math.floor((length - 4) / spacingX);

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c <= maxCols; c += 1) {
        if (crowdSlots.length >= maxCrowdCount) return;
        const hash = (r * 73 + c * 197 + tier * 31) % 100;
        // ~76% natural attendance leaving organic empty seat pockets
        if (hash < 24) continue;

        const lx = -((length - 4) * 0.5) + c * spacingX + ((hash % 5) - 2) * 0.08;
        // Keep vertical stair aisles clear
        if (Math.abs((lx + length * 0.5) % aisleSpacing - 12) < 0.85) continue;

        // Leave clean open bay directly behind the North giant screen
        if (opts.skipNorthScreenBay && tier === 1 && Math.abs(lx) < d.screenWidth * 0.5 + 3.2) {
          continue;
        }

        // Leave clean clearance around selectable South seats (VIP, Sur Baja, Sur Alta, Corners)
        if (opts.skipCenterSouthSelectable) {
          if (tier === 0 && Math.abs(lx) < 10.5 && r >= 1 && r <= 8) continue;
          if (tier === 0 && Math.abs(lx) > 21.5 && Math.abs(lx) < 30.0 && r >= 4 && r <= 7) continue;
          if (tier === 1 && Math.abs(lx) < 9.5 && r >= 1 && r <= 5) continue;
        }

        const lz = startZ + r * rowDepth;
        const wx = lx * cosR + lz * sinR;
        const wz = -lx * sinR + lz * cosR;
        const wy = baseY + r * rowRise + 0.34;
        const useNeutral = hash % 3 === 0;
        const palette = useNeutral ? NEUTRAL_JACKETS : opts.palette;
        crowdSlots.push({
          x: wx,
          y: wy,
          z: wz,
          facingYaw: Math.atan2(-wx, -wz),
          phase: (hash * 0.0628 + c * 0.19) % (Math.PI * 2),
          angle: Math.atan2(wz, wx),
          heightScale: 0.9 + (hash % 5) * 0.04,
          shirtHex: palette[(c + r * 3 + hash) % palette.length],
          skinHex: SKIN_TONES[(c * 5 + r * 2 + hash) % SKIN_TONES.length],
          tier,
        });
      }
    }
  };

  // Scale horizontal seat density softly based on quality tier cap
  const stepX = maxCrowdCount < 2200 ? 2.15 : 1.48;
  // South stand (home fans, leaving user seat sections unobstructed)
  addCrowdStrip(122, d.bowlInnerHalfZ, 0, 0, {
    skipCenterSouthSelectable: true,
    palette: HOME_CROWD_COLORS,
    densityStep: stepX,
  });
  addCrowdStrip(122, d.bowlInnerHalfZ, 0, 1, {
    skipCenterSouthSelectable: true,
    palette: HOME_CROWD_COLORS,
    densityStep: stepX,
  });
  // North stand (home end; upper splits cleanly around the giant screen bay)
  addCrowdStrip(122, d.bowlInnerHalfZ, Math.PI, 0, {
    palette: HOME_CROWD_COLORS,
    densityStep: stepX,
  });
  addCrowdStrip(122, d.bowlInnerHalfZ, Math.PI, 1, {
    skipNorthScreenBay: true,
    palette: HOME_CROWD_COLORS,
    densityStep: stepX,
  });
  // West & East goal-end stands (West = home, East = away cluster)
  addCrowdStrip(86, d.bowlInnerHalfX, -Math.PI / 2, 0, {
    palette: HOME_CROWD_COLORS,
    densityStep: stepX,
  });
  addCrowdStrip(86, d.bowlInnerHalfX, -Math.PI / 2, 1, {
    palette: HOME_CROWD_COLORS,
    densityStep: stepX,
  });
  addCrowdStrip(86, d.bowlInnerHalfX, Math.PI / 2, 0, {
    palette: AWAY_CROWD_COLORS,
    densityStep: stepX,
  });
  addCrowdStrip(86, d.bowlInnerHalfX, Math.PI / 2, 1, {
    palette: AWAY_CROWD_COLORS,
    densityStep: stepX,
  });

  // Rounded capsule shoulders look far more natural than sharp Minecraft cubes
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
      hemiLight.color.setHex(0xcbe8ff);
      hemiLight.groundColor.setHex(0x285432);
      hemiLight.intensity = 1.05;
      keySun.color.setHex(0xfff6e5);
      keySun.intensity = 2.3;
      keySun.position.set(62, 88, 52);
      lampEmissiveMat.emissiveIntensity = 0.16;
      vipWindowMat.emissiveIntensity = 0.08;
      fasciaRingMat.color.setHex(0x0284c7);
      fasciaRingMat.emissive.setHex(0x0284c7);
      fasciaRingMat.emissiveIntensity = 0.18;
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
      outerGroundMat.color.setHex(0x2c3646);
    } else if (mode === 'sunset') {
      hemiLight.color.setHex(0xfdbe8c);
      hemiLight.groundColor.setHex(0x26212d);
      hemiLight.intensity = 0.8;
      keySun.color.setHex(0xffab6e);
      keySun.intensity = 1.95;
      keySun.position.set(78, 28, -28);
      lampEmissiveMat.emissiveIntensity = 0.8;
      vipWindowMat.emissiveIntensity = 0.28;
      fasciaRingMat.color.setHex(0xf59e0b);
      fasciaRingMat.emissive.setHex(0xf59e0b);
      fasciaRingMat.emissiveIntensity = 0.36;
      floodlightSpots.forEach((s) => {
        s.intensity = 32;
        s.color.setHex(0xffedd5);
      });
      volumetricMats.forEach((m) => {
        m.uniforms.uColor.value.setHex(0xffedd5);
        m.uniforms.uOpacity.value = 0.028;
      });
      volumetricMeshes.forEach((m) => {
        m.visible = true;
      });
      skylineMat.color.setHex(0x1f2438);
      outerGroundMat.color.setHex(0x1a1820);
    } else {
      // Crisp night broadcast stadium lighting (calibrated to prevent bloom blowout on mobile GPUs)
      hemiLight.color.setHex(0x6485b0);
      hemiLight.groundColor.setHex(0x142c1d);
      hemiLight.intensity = 0.72;
      keySun.color.setHex(0xe2efff);
      keySun.intensity = 1.28;
      keySun.position.set(36, 72, 48);
      lampEmissiveMat.emissiveIntensity = 1.25;
      vipWindowMat.emissiveIntensity = 0.38;
      fasciaRingMat.color.setHex(0x10b981);
      fasciaRingMat.emissive.setHex(0x10b981);
      fasciaRingMat.emissiveIntensity = 0.48;
      floodlightSpots.forEach((s) => {
        s.intensity = 58;
        s.color.setHex(0xf0f9ff);
      });
      volumetricMats.forEach((m) => {
        m.uniforms.uColor.value.setHex(0xdbeafe);
        m.uniforms.uOpacity.value = 0.042;
      });
      volumetricMeshes.forEach((m) => {
        m.visible = true;
      });
      skylineMat.color.setHex(0x0b1220);
      outerGroundMat.color.setHex(0x0d131c);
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
        1 + goalFlash01 * 0.25,
        1 + goalFlash01 * 0.45,
        1 + goalFlash01 * 0.25
      );
      ledMat.emissive.copy(currentLedBaseColor);
      ledMat.emissiveIntensity = 0.52 + goalFlash01 * 0.6;
    } else {
      ledMat.emissive.setHex(0xffffff);
      ledMat.emissiveIntensity = 0.5;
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
