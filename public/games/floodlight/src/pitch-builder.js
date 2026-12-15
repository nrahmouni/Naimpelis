// The pitch: mown grass painted on a canvas (stripes, a cross-cut, soft colour drifts, blade grain
// and worn goalmouths) with every marking, a tiled bump map for the texture of the turf, and two
// match goals built like the real thing: slim posts and crossbar, top supports and stanchions, a
// ground frame, a roof net, trapezoid side nets and a sloping back net that bulges where the ball
// strikes it.
import * as THREE from 'three';
import { PITCH } from './config.js';

const PX_PER_M = 52;
/** Depth of the goal's top supports, and of the frame on the ground, behind the goal line. */
export const GOAL_TOP_DEPTH = 1.0;
export const GOAL_TOP_DROP = 0.08;

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** Soft blotches of colour: a coarse random grid drawn smoothly enlarged over the grass. */
function colourDrift(ctx, w, h, rand, cells, alpha) {
  const small = document.createElement('canvas');
  small.width = cells; small.height = Math.round(cells * h / w);
  const g = small.getContext('2d');
  for (let y = 0; y < small.height; y++) {
    for (let x = 0; x < small.width; x++) {
      const v = rand();
      g.fillStyle = v > 0.5 ? `rgba(190,220,120,${(v - 0.5) * alpha})` : `rgba(10,40,10,${(0.5 - v) * alpha})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, w, h);
}

function paintGrass(ctx, w, h, ox, oz) {
  const m = (v) => v * PX_PER_M;
  const rand = seeded(11);
  ctx.fillStyle = '#245f2a';
  ctx.fillRect(0, 0, w, h);
  // Mowing: wide stripes along the pitch, a fainter cross-cut.
  const stripes = 14;
  const stripeW = PITCH.length / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? '#2e8636' : '#39993f';
    ctx.fillRect(m(ox + i * stripeW), m(oz), m(stripeW) + 1, m(PITCH.width));
  }
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(m(ox), m(oz + (i * PITCH.width) / 8), m(PITCH.length), m(PITCH.width / 8) + 1);
  }
  colourDrift(ctx, w, h, rand, 48, 0.22);
  colourDrift(ctx, w, h, rand, 180, 0.12);
  // Blade grain: short strokes laid the way each stripe was mown.
  for (let i = 0; i < 160000; i++) {
    const x = rand() * w, y = rand() * h;
    const stripe = Math.floor((x / PX_PER_M - ox) / stripeW);
    const dir = stripe % 2 ? 1 : -1;
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(200,240,150,0.10)' : 'rgba(0,30,0,0.13)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dir * (2 + rand() * 3), y + (rand() - 0.5) * 2);
    ctx.stroke();
  }
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (rand() - 0.5) * 22;
    data[i] += n * 0.45; data[i + 1] += n; data[i + 2] += n * 0.3;
  }
  ctx.putImageData(img, 0, 0);
  // Wear: the goalmouths, the penalty spots and the centre circle take a beating.
  const wear = [[0, 0, 4.5, 0.22], [-PITCH.halfLength + 2.5, 0, 4, 0.36], [PITCH.halfLength - 2.5, 0, 4, 0.36],
    [-PITCH.halfLength + PITCH.penaltySpot, 0, 1.6, 0.25], [PITCH.halfLength - PITCH.penaltySpot, 0, 1.6, 0.25]];
  for (const [x, z, r, a] of wear) {
    const cx = m(ox + PITCH.halfLength + x), cz = m(oz + PITCH.halfWidth + z);
    const g = ctx.createRadialGradient(cx, cz, 0, cx, cz, m(r));
    g.addColorStop(0, `rgba(128,112,62,${a})`);
    g.addColorStop(0.6, `rgba(110,110,60,${a * 0.45})`);
    g.addColorStop(1, 'rgba(110,110,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - m(r), cz - m(r), m(r * 2), m(r * 2));
  }
}

function paintMarkings(ctx, ox, oz) {
  const m = (v) => v * PX_PER_M;
  const X = (x) => m(ox + PITCH.halfLength + x);
  const Z = (z) => m(oz + PITCH.halfWidth + z);
  const L = PITCH.halfLength, W = PITCH.halfWidth;
  const draw = () => {
    ctx.strokeRect(X(-L), Z(-W), m(PITCH.length), m(PITCH.width));
    ctx.beginPath(); ctx.moveTo(X(0), Z(-W)); ctx.lineTo(X(0), Z(W)); ctx.stroke();
    ctx.beginPath(); ctx.arc(X(0), Z(0), m(PITCH.centreRadius), 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(X(0), Z(0), m(0.3), 0, Math.PI * 2); ctx.fill();
    for (const s of [-1, 1]) {
      const line = s * L;
      const box = (depth, width) => {
        const x0 = s < 0 ? X(line) : X(line - depth);
        ctx.strokeRect(x0, Z(-width / 2), m(depth), m(width));
      };
      box(PITCH.penaltyDepth, PITCH.penaltyWidth);
      box(PITCH.goalAreaDepth, PITCH.goalAreaWidth);
      const spot = line - s * PITCH.penaltySpot;
      ctx.beginPath(); ctx.arc(X(spot), Z(0), m(0.26), 0, Math.PI * 2); ctx.fill();
      // The arc outside the box: the part of a circle round the spot beyond the box edge.
      const r = 7.2;
      const edge = PITCH.penaltyDepth - PITCH.penaltySpot;
      const a = Math.acos(edge / r);
      ctx.beginPath();
      if (s < 0) ctx.arc(X(spot), Z(0), m(r), -a, a);
      else ctx.arc(X(spot), Z(0), m(r), Math.PI - a, Math.PI + a);
      ctx.stroke();
      for (const t of [-1, 1]) {
        ctx.beginPath();
        const start = s < 0 ? (t < 0 ? 0 : -Math.PI / 2) : (t < 0 ? Math.PI / 2 : Math.PI);
        ctx.arc(X(line), Z(t * W), m(1), start, start + Math.PI / 2);
        ctx.stroke();
        // Small marks off the pitch, 9 m from the corner, for defenders at a corner kick.
        ctx.beginPath(); ctx.moveTo(X(line - s * 7.5), Z(t * W)); ctx.lineTo(X(line - s * 7.5), Z(t * (W + 0.5))); ctx.stroke();
      }
    }
  };
  // A soft bleed of paint into the grass, then the crisp line.
  ctx.strokeStyle = 'rgba(240,250,236,0.22)';
  ctx.fillStyle = 'rgba(240,250,236,0.22)';
  ctx.lineWidth = m(PITCH.lineWidth) + 3;
  draw();
  ctx.strokeStyle = 'rgba(250,253,248,0.96)';
  ctx.fillStyle = 'rgba(250,253,248,0.96)';
  ctx.lineWidth = m(PITCH.lineWidth);
  draw();
}

/** A small tile of blade-like noise for the turf's bump map, repeated across the pitch. */
function grassBumpTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, size, size);
  const rand = seeded(5);
  for (let i = 0; i < 9000; i++) {
    const x = rand() * size, y = rand() * size;
    const v = Math.floor(70 + rand() * 120);
    g.strokeStyle = `rgb(${v},${v},${v})`;
    g.lineWidth = 1 + rand();
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rand() - 0.5) * 3, y + 2 + rand() * 4);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function buildPitch(scene, renderer) {
  const totalL = PITCH.length + PITCH.runoff * 2;
  const totalW = PITCH.width + PITCH.runoff * 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(totalL * PX_PER_M);
  canvas.height = Math.round(totalW * PX_PER_M);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  paintGrass(ctx, canvas.width, canvas.height, PITCH.runoff, PITCH.runoff);
  paintMarkings(ctx, PITCH.runoff, PITCH.runoff);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const bump = grassBumpTexture();
  bump.repeat.set(totalL / 1.4, totalW / 1.4);
  bump.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(totalL, totalW),
    new THREE.MeshStandardMaterial({ map: texture, bumpMap: bump, bumpScale: 1.2, roughness: 0.88, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  // Track around the grass, under the stands.
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(totalL + 40, totalW + 40),
    new THREE.MeshStandardMaterial({ color: 0x1d2a26, roughness: 1 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.02;
  apron.receiveShadow = true;
  scene.add(apron);
  const goals = [-1, 1].map((side) => buildGoal(scene, side, renderer));
  const flags = buildCornerFlags(scene);
  return { ground, goals, flags };
}

function netTexture(renderer) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  // One diamond-knotted cell of netting.
  g.strokeStyle = 'rgba(255,255,255,1)';
  g.lineWidth = 7;
  g.beginPath(); g.moveTo(0, 3.5); g.lineTo(64, 3.5); g.moveTo(3.5, 0); g.lineTo(3.5, 64); g.stroke();
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 10, 10);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

/**
 * A rectangle of netting from four corners (p00 bottom-left, p10 bottom-right, p01 top-left),
 * with uv measured in net cells so the mesh is the same size on every panel.
 */
function netPanel(p00, p10, p01, p11, segU, segV, cell) {
  const geo = new THREE.BufferGeometry();
  const pos = [], uv = [], idx = [];
  const lenU = p00.distanceTo(p10), lenV = p00.distanceTo(p01);
  for (let j = 0; j <= segV; j++) {
    for (let i = 0; i <= segU; i++) {
      const u = i / segU, v = j / segV;
      const a = p00.clone().lerp(p10, u), b = p01.clone().lerp(p11, u);
      const p = a.lerp(b, v);
      pos.push(p.x, p.y, p.z);
      uv.push((u * lenU) / cell, (v * lenV) / cell);
    }
  }
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = j * (segU + 1) + i, b = a + 1, c = a + segU + 1, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function tubeBetween(a, b, radius, material) {
  const len = a.distanceTo(b);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 16), material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  mesh.castShadow = true;
  return mesh;
}

function buildGoal(scene, side, renderer) {
  const group = new THREE.Group();
  const line = side * PITCH.halfLength;
  const half = PITCH.goalWidth / 2;
  const H = PITCH.goalHeight, D = PITCH.goalDepth;
  const topX = line + side * GOAL_TOP_DEPTH, topY = H - GOAL_TOP_DROP, backX = line + side * D;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const frame = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.15, emissive: 0x2a2a2a });
  const support = new THREE.MeshStandardMaterial({ color: 0xd9dde3, roughness: 0.4, metalness: 0.5 });
  // The frame the ball meets: posts and crossbar, with rounded joints.
  for (const t of [-1, 1]) {
    group.add(tubeBetween(V(line, 0, t * half), V(line, H, t * half), 0.062, frame));
    const joint = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 10), frame);
    joint.position.set(line, H, t * half);
    group.add(joint);
    // Top support back from the crossbar, the stanchion down to the ground, the ground bar.
    group.add(tubeBetween(V(line, H - 0.04, t * half), V(topX, topY, t * half), 0.03, support));
    group.add(tubeBetween(V(topX, topY, t * half), V(backX, 0.03, t * half), 0.03, support));
    group.add(tubeBetween(V(line, 0.03, t * half), V(backX, 0.03, t * half), 0.025, support));
  }
  group.add(tubeBetween(V(line, H, -half), V(line, H, half), 0.062, frame));
  group.add(tubeBetween(V(topX, topY, -half), V(topX, topY, half), 0.028, support));
  group.add(tubeBetween(V(backX, 0.03, -half), V(backX, 0.03, half), 0.028, support));

  const tex = netTexture(renderer);
  const netMat = new THREE.MeshStandardMaterial({ map: tex, alphaMap: tex, alphaTest: 0.35, side: THREE.DoubleSide, color: 0xf4f7ff, emissive: 0x30343c, roughness: 0.7 });
  netMat.alphaToCoverage = true;
  const cell = 0.13;
  const roof = new THREE.Mesh(netPanel(V(line, H, -half), V(line, H, half), V(topX, topY, -half), V(topX, topY, half), 6, 2, cell), netMat);
  group.add(roof);
  const backGeo = netPanel(V(backX, 0.03, -half), V(backX, 0.03, half), V(topX, topY, -half), V(topX, topY, half), 30, 12, cell);
  const backNet = new THREE.Mesh(backGeo, netMat);
  group.add(backNet);
  for (const t of [-1, 1]) {
    const sideNet = new THREE.Mesh(netPanel(V(line, 0.03, t * half), V(backX, 0.03, t * half), V(line, H, t * half), V(topX, topY, t * half), 8, 8, cell), netMat);
    group.add(sideNet);
  }
  scene.add(group);
  // The back net leans out: its outward normal points behind and up.
  const outward = new THREE.Vector3(side * topY, D - GOAL_TOP_DEPTH, 0).normalize();
  return { side, group, backNet, base: backGeo.attributes.position.array.slice(), line, outward };
}

/** Bulge the back net around the point the ball struck, rippling back out over a second. */
export function updateGoalNets(goals, ball) {
  for (const goal of goals) {
    const hit = ball.netHit && ball.netHit.side === goal.side ? ball.netHit : null;
    if (!hit && !goal.dirty) continue;
    goal.dirty = !!hit;
    const pos = goal.backNet.geometry.attributes.position;
    const arr = pos.array;
    const age = hit ? hit.age : 9;
    const envelope = hit ? Math.exp(-age * 2.2) * Math.cos(age * 9) : 0;
    const amount = hit ? Math.min(1.1, hit.power * 0.055) * envelope : 0;
    const o = goal.outward;
    for (let i = 0; i < arr.length; i += 3) {
      const bx = goal.base[i], by = goal.base[i + 1], bz = goal.base[i + 2];
      const d2 = hit ? (bz - hit.z) ** 2 + (by - hit.y) ** 2 : 0;
      const push = amount * Math.exp(-d2 / 1.1);
      arr[i] = bx + o.x * push; arr[i + 1] = by + o.y * push; arr[i + 2] = bz;
    }
    pos.needsUpdate = true;
    goal.backNet.geometry.computeVertexNormals();
  }
}

function flagTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 24;
  const g = c.getContext('2d');
  for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) {
    g.fillStyle = (x + y) % 2 ? '#ffd23f' : '#ff5a1f';
    g.fillRect(x * 8, y * 8, 8, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}

function buildCornerFlags(scene) {
  const flags = [];
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.4 });
  const flagMat = new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: 0.6 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.6, 8), poleMat);
    pole.position.set(sx * PITCH.halfLength, 0.8, sz * PITCH.halfWidth);
    pole.castShadow = true;
    scene.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.32, 4, 1), flagMat);
    flag.position.set(sx * PITCH.halfLength + 0.23, 1.44, sz * PITCH.halfWidth);
    scene.add(flag);
    flags.push(flag);
  }
  return flags;
}
