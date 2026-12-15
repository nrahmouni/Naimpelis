// The rendering stage: camera, lights, the glass arena and its decorations.
// Nothing here knows the rules of the game; it only draws what it is given and
// offers a screen-shake and a world-point lookup for the aim ray.

import * as THREE from 'three';
import { ARENA, COLORS } from './config.js';

const TAU = Math.PI * 2;

/** A soft round falloff used by every additive glow sprite in the game. */
export function makeGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The arena floor: concentric rings, twelve spokes and a faint hex lattice. */
function makeFloorTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;

  const base = ctx.createRadialGradient(c, c, size * 0.05, c, c, c);
  base.addColorStop(0, '#1d4f66');
  base.addColorStop(0.45, '#123648');
  base.addColorStop(1, '#08161f');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // A slow lattice of glass plates under the floor.
  ctx.strokeStyle = 'rgba(116, 236, 255, 0.16)';
  ctx.lineWidth = 1.5;
  const step = size / 16;
  for (let i = -8; i <= 8; i += 1) {
    ctx.beginPath();
    ctx.moveTo(c + i * step, 0);
    ctx.lineTo(c + i * step, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, c + i * step);
    ctx.lineTo(size, c + i * step);
    ctx.stroke();
  }

  // Rings.
  for (let r = 0.12; r < 1.0; r += 0.125) {
    ctx.beginPath();
    ctx.arc(c, c, c * r, 0, TAU);
    ctx.strokeStyle = `rgba(140, 244, 255, ${0.12 + r * 0.28})`;
    ctx.lineWidth = r > 0.95 ? 8 : 3;
    ctx.stroke();
  }

  // Spokes, brightest near the rim.
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * TAU;
    const grad = ctx.createLinearGradient(c, c, c + Math.cos(a) * c, c + Math.sin(a) * c);
    grad.addColorStop(0, 'rgba(116,236,255,0.05)');
    grad.addColorStop(0.75, 'rgba(116,236,255,0.18)');
    grad.addColorStop(1, 'rgba(255,210,122,0.55)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.lineTo(c + Math.cos(a) * c, c + Math.sin(a) * c);
    ctx.stroke();
  }

  // The keeper's mark at the centre.
  ctx.strokeStyle = 'rgba(255, 210, 122, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.035, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU;
    const r = size * 0.055;
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, /[?&]platform=tv\b/.test(location.search)?1:1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.background);
  scene.fog = new THREE.FogExp2(COLORS.fog, 0.017);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 220);
  const cameraHome = new THREE.Vector3(0, 30, 21);
  const cameraTarget = new THREE.Vector3(0, 0, 0.6);
  camera.position.copy(cameraHome);
  camera.lookAt(cameraTarget);

  scene.add(new THREE.AmbientLight(0x2a4a63, 1.35));
  const key = new THREE.DirectionalLight(0xdfefff, 1.5);
  key.position.set(9, 20, 7);
  scene.add(key);
  const warm = new THREE.PointLight(0xffb469, 90, 46, 2);
  warm.position.set(0, 7.5, 0);
  scene.add(warm);
  const cool = new THREE.PointLight(0x59d8ff, 70, 60, 2);
  cool.position.set(-10, 5, -12);
  scene.add(cool);

  const world = new THREE.Group();
  scene.add(world);

  // Floor.
  const floorTexture = makeFloorTexture();
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(ARENA.radius, 128),
    new THREE.MeshStandardMaterial({
      map: floorTexture,
      color: 0xbcdcea,
      roughness: 0.5,
      metalness: 0.45,
      emissive: 0x1a4a60,
      emissiveIntensity: 1.1,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  world.add(floor);

  // Rim wall: a bright glass ring plus a taller, dimmer glass collar.
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(ARENA.radius, 0.11, 8, 192),
    new THREE.MeshBasicMaterial({ color: COLORS.rim, transparent: true, opacity: 0.95 }),
  );
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.06;
  world.add(rim);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(ARENA.radius + 0.02, ARENA.radius + 0.02, 2.6, 128, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x2b7f96, transparent: true, opacity: 0.22, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  collar.position.y = 1.3;
  world.add(collar);

  // A second, thicker ring just outside the rim: the glass lip of the dome.
  const lip = new THREE.Mesh(
    new THREE.TorusGeometry(ARENA.radius + 0.28, 0.5, 6, 160),
    new THREE.MeshBasicMaterial({
      color: 0x2f9fc0, transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  lip.rotation.x = -Math.PI / 2;
  lip.position.y = 0.02;
  world.add(lip);

  // Twelve glass pylons around the rim: the lighthouse's broken crown.
  const pylonGeo = new THREE.ConeGeometry(0.55, 3.4, 4);
  const pylonMat = new THREE.MeshStandardMaterial({
    color: 0x123243, roughness: 0.18, metalness: 0.85,
    emissive: 0x0d5d75, emissiveIntensity: 0.55, flatShading: true,
  });
  const pylonTips = [];
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * TAU;
    const pylon = new THREE.Mesh(pylonGeo, pylonMat);
    pylon.position.set(Math.cos(a) * (ARENA.radius + 1.1), 1.7, Math.sin(a) * (ARENA.radius + 1.1));
    pylon.rotation.y = a;
    world.add(pylon);
    const tip = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x9ef4ff }),
    );
    tip.position.set(pylon.position.x, 3.45, pylon.position.z);
    world.add(tip);
    pylonTips.push(tip);
  }

  // Drifting dust above the floor, for depth.
  const dustCount = 260;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i += 1) {
    const a = Math.random() * TAU;
    const r = Math.sqrt(Math.random()) * (ARENA.radius + 6);
    dustPos[i * 3] = Math.cos(a) * r;
    dustPos[i * 3 + 1] = 0.4 + Math.random() * 9;
    dustPos[i * 3 + 2] = Math.sin(a) * r;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      color: 0x8fd8ff, size: 0.07, sizeAttenuation: true,
      transparent: true, opacity: 0.55, depthWrite: false,
      blending: THREE.AdditiveBlending, map: makeGlowTexture(),
    }),
  );
  world.add(dust);

  // A slow halo above the arena: the lighthouse beam, seen from outside.
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(ARENA.radius * 0.62, ARENA.radius * 0.66, 96),
    new THREE.MeshBasicMaterial({
      color: 0xffd27a, transparent: true, opacity: 0.12, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 6.5;
  world.add(halo);

  // The lighthouse beam itself: a wide, almost invisible cone of light through
  // the fog. It turns slowly and gives the empty air some structure.
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(11, 26, 40, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x6fd9ff, transparent: true, opacity: 0.045, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  beam.position.y = 13;
  beam.rotation.z = 0.22;
  world.add(beam);

  // Broken glass hanging outside the dome: silhouettes that give the arena depth.
  const shardGeo = new THREE.TetrahedronGeometry(1, 0);
  const shardMat = new THREE.MeshStandardMaterial({
    color: 0x0b1c2a, roughness: 0.15, metalness: 0.9,
    emissive: 0x0d3d52, emissiveIntensity: 0.5, flatShading: true,
  });
  const floaters = [];
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * TAU + 0.17;
    const r = ARENA.radius + 3 + Math.random() * 7;
    const shard = new THREE.Mesh(shardGeo, shardMat);
    shard.position.set(Math.cos(a) * r, 2.5 + Math.random() * 7, Math.sin(a) * r);
    shard.scale.setScalar(0.8 + Math.random() * 1.9);
    shard.rotation.set(Math.random() * TAU, Math.random() * TAU, Math.random() * TAU);
    world.add(shard);
    floaters.push({ mesh: shard, y: shard.position.y, speed: 0.1 + Math.random() * 0.2, phase: Math.random() * TAU });
  }

  const glowTexture = makeGlowTexture();
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.9);
  const hit = new THREE.Vector3();
  const shakeOffset = new THREE.Vector3();

  let shakeAmount = 0;
  let elapsed = 0;

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the whole disc in frame on narrow windows too.
    camera.fov = w / h < 1.2 ? 56 : 45;
    camera.updateProjectionMatrix();
  }

  /** World point on the aim plane under the given normalised device coords. */
  function worldPoint(ndcX, ndcY) {
    ray.setFromCamera({ x: ndcX, y: ndcY }, camera);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return hit;
  }

  function shake(amount) {
    shakeAmount = Math.min(1.4, shakeAmount + amount);
  }

  function update(dt) {
    elapsed += dt;
    dust.rotation.y = elapsed * 0.012;
    halo.rotation.z = elapsed * 0.06;
    beam.rotation.y = elapsed * 0.14;
    beam.material.opacity = 0.038 + Math.sin(elapsed * 0.7) * 0.012;
    for (const floater of floaters) {
      floater.mesh.position.y = floater.y + Math.sin(elapsed * floater.speed + floater.phase) * 0.7;
      floater.mesh.rotation.y += dt * floater.speed * 0.8;
      floater.mesh.rotation.x += dt * floater.speed * 0.3;
    }
    for (let i = 0; i < pylonTips.length; i += 1) {
      const t = 0.75 + Math.sin(elapsed * 1.4 + i) * 0.25;
      pylonTips[i].scale.setScalar(t);
    }
    shakeAmount = Math.max(0, shakeAmount - dt * 2.4);
    const a = shakeAmount * shakeAmount;
    shakeOffset.set(
      (Math.random() - 0.5) * a * 1.5,
      (Math.random() - 0.5) * a * 0.7,
      (Math.random() - 0.5) * a * 1.5,
    );
    camera.position.copy(cameraHome).add(shakeOffset);
    camera.lookAt(cameraTarget);
    warm.intensity = 78 + Math.sin(elapsed * 2.1) * 14;
  }

  function render() {
    renderer.render(scene, camera);
  }

  return {
    renderer, scene, camera, world, glowTexture,
    resize, update, render, shake, worldPoint,
    get shakeAmount() { return shakeAmount; },
  };
}
