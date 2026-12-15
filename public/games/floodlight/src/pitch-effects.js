// Effects on the grass that sell speed and impact: turf kicked up behind sprinting players, a
// spray of grass from a slide tackle, a burst and a shock ring where a shot is struck, and a
// puff where a dropping ball lands.
import * as THREE from 'three';

const MAX = 700;

export function buildPitchEffects(scene) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(MAX * 3);
  const col = new Float32Array(MAX * 3);
  const size = new Float32Array(MAX);
  const alpha = new Float32Array(MAX);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    uniforms: { uScale: { value: 600 } },
    vertexShader: `attribute float size; attribute float alpha; varying vec3 vC; varying float vA;
      uniform float uScale;
      void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; varying float vA;
      void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d,d); if (r > 0.25) discard;
        gl_FragColor = vec4(vC, vA * (1.0 - r * 3.2)); }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  const vel = new Float32Array(MAX * 3);
  const life = new Float32Array(MAX);
  const maxLife = new Float32Array(MAX);
  const rings = [];
  for (let i = 0; i < 4; i++) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.0, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    scene.add(ring);
    rings.push({ ring, age: 9 });
  }
  return { points, pos, col, size, alpha, vel, life, maxLife, next: 0, rings, timers: new Map(), lastBallVy: 0 };
}

const TURF = [[0.32, 0.55, 0.22], [0.42, 0.62, 0.28], [0.5, 0.42, 0.26], [0.26, 0.46, 0.18]];

function emit(fx, x, y, z, vx, vy, vz, s, life, color) {
  const i = fx.next;
  fx.next = (fx.next + 1) % MAX;
  fx.pos[i * 3] = x; fx.pos[i * 3 + 1] = y; fx.pos[i * 3 + 2] = z;
  fx.vel[i * 3] = vx; fx.vel[i * 3 + 1] = vy; fx.vel[i * 3 + 2] = vz;
  fx.col[i * 3] = color[0]; fx.col[i * 3 + 1] = color[1]; fx.col[i * 3 + 2] = color[2];
  fx.size[i] = s; fx.life[i] = life; fx.maxLife[i] = life;
}

function teamGlow(fx, world, p) {
  if (!fx.glow) fx.glow = world.teams.map((t) => { const c = new THREE.Color(t.def.ring); return [c.r * 1.3, c.g * 1.3, c.b * 1.3]; });
  return fx.glow[p.team];
}

function turfBurst(fx, x, z, dirX, dirZ, count, power, random) {
  for (let k = 0; k < count; k++) {
    const spread = (random.next() - 0.5) * 2.2;
    emit(fx, x + (random.next() - 0.5) * 0.3, 0.08, z + (random.next() - 0.5) * 0.3,
      dirX * power * (0.4 + random.next()) - dirZ * spread, 1.5 + random.next() * 2.5 * power / 4, dirZ * power * (0.4 + random.next()) + dirX * spread,
      0.06 + random.next() * 0.07, 0.5 + random.next() * 0.5, TURF[k % TURF.length]);
  }
}

function startRing(fx, x, y, z, color) {
  const r = fx.rings.find((q) => q.age > 0.5) || fx.rings[0];
  r.age = 0;
  r.ring.position.set(x, Math.max(0.05, y), z);
  r.ring.material.color.set(color);
  r.ring.visible = true;
}

/** React to this frame's match events (shots, slides) and spawn trails from the runners. */
export function triggerPitchEffects(fx, world, events, random) {
  for (const e of events) {
    if (e.type === 'shot') {
      const b = world.ball;
      const sp = Math.hypot(b.vx, b.vz) || 1;
      turfBurst(fx, b.x, b.z, -b.vx / sp, -b.vz / sp, 18, 3 + e.power * 3, random);
      startRing(fx, b.x, 0.06, b.z, e.power > 0.7 ? 0xffd23f : 0xffffff);
    } else if (e.type === 'slide') {
      fx.timers.set(`slide${e.player.id}`, 0.45);
    } else if (e.type === 'goal') {
      startRing(fx, world.ball.x, world.ball.y, world.ball.z, 0xffd23f);
    }
  }
}

export function updatePitchEffects(fx, world, dt, random) {
  // Turf flicked up from the studs of sprinting players; a spray along a slide.
  for (const p of world.players) {
    const speed = Math.hypot(p.vx, p.vz);
    const key = `run${p.id}`;
    let t = (fx.timers.get(key) || 0) - dt;
    if ((p.sprinting && speed > 6.5) || p.state === 'slide') {
      if (t <= 0) {
        const dirX = -p.vx / (speed || 1), dirZ = -p.vz / (speed || 1);
        if (p.state === 'slide') turfBurst(fx, p.x, p.z, -dirX, -dirZ, 5, 4, random);
        else {
          turfBurst(fx, p.x + dirX * 0.2, p.z + dirZ * 0.2, dirX, dirZ, 2, 1.6, random);
          // A sprint leaves a short streak of club-coloured light: stamina being spent.
          const glow = teamGlow(fx, world, p);
          for (let k = 0; k < 3; k++) {
            emit(fx, p.x + dirX * (0.3 + k * 0.25), 0.35 + random.next() * 0.9, p.z + dirZ * (0.3 + k * 0.25), dirX * 0.6, 0.2, dirZ * 0.6, 0.11, 0.32, glow);
          }
        }
        t = p.state === 'slide' ? 0.03 : 0.06;
      }
    }
    fx.timers.set(key, t);
  }
  // A puff where a falling ball meets the grass.
  const b = world.ball;
  if (fx.lastBallVy < -4 && b.vy >= 0 && b.y < 0.4) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      emit(fx, b.x, 0.08, b.z, Math.cos(a) * 1.6, 0.8 + random.next(), Math.sin(a) * 1.6, 0.07, 0.45, TURF[k % 4]);
    }
  }
  fx.lastBallVy = b.vy;

  for (let i = 0; i < MAX; i++) {
    if (fx.life[i] <= 0) { fx.alpha[i] = 0; continue; }
    fx.life[i] -= dt;
    fx.vel[i * 3 + 1] -= 9 * dt;
    fx.pos[i * 3] += fx.vel[i * 3] * dt;
    fx.pos[i * 3 + 1] = Math.max(0.03, fx.pos[i * 3 + 1] + fx.vel[i * 3 + 1] * dt);
    fx.pos[i * 3 + 2] += fx.vel[i * 3 + 2] * dt;
    fx.alpha[i] = Math.max(0, fx.life[i] / fx.maxLife[i]) * 0.95;
  }
  const g = fx.points.geometry.attributes;
  g.position.needsUpdate = true; g.alpha.needsUpdate = true; g.color.needsUpdate = true; g.size.needsUpdate = true;

  for (const r of fx.rings) {
    if (!r.ring.visible) continue;
    r.age += dt;
    const s = 0.6 + r.age * 9;
    r.ring.scale.set(s, s, 1);
    r.ring.material.opacity = Math.max(0, 0.85 - r.age * 1.9);
    if (r.age > 0.5) r.ring.visible = false;
  }
}
