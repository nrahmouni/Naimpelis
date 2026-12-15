// The stadium erupts: ticker-tape confetti over the scoring end, smoke flares in the club's colours
// on the terraces and sparks bursting in the night sky above the floodlights.
import * as THREE from 'three';
import { PITCH } from './config.js';

const COUNT = 900;

export function buildGoalEffects(scene) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(COUNT * 3);
  const col = new Float32Array(COUNT * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.38, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true }));
  points.frustumCulled = false;
  points.visible = false;
  scene.add(points);
  const vel = new Float32Array(COUNT * 3);
  const life = new Float32Array(COUNT);
  return { points, pos, col, vel, life, active: 0 };
}

/** Start the celebration at the end that was scored at, in the scorers' colours. */
export function launchGoalEffects(fx, side, colors, random) {
  const c = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    const firework = i < COUNT * 0.35;
    const i3 = i * 3;
    if (firework) {
      // Bursts high above the scoring end.
      const burst = i % 5;
      const cx = side * (PITCH.halfLength + 6) + (burst - 2) * 9;
      const cz = (burst % 2 ? -1 : 1) * 14;
      fx.pos[i3] = cx; fx.pos[i3 + 1] = 32 + burst * 2; fx.pos[i3 + 2] = cz;
      const a = random.next() * Math.PI * 2, b = random.next() * Math.PI - Math.PI / 2;
      const s = 9 + random.next() * 6;
      fx.vel[i3] = Math.cos(a) * Math.cos(b) * s; fx.vel[i3 + 1] = Math.sin(b) * s; fx.vel[i3 + 2] = Math.sin(a) * Math.cos(b) * s;
      fx.life[i] = 1.6 + random.next() * 0.8 + burst * 0.25;
    } else {
      // Ticker tape thrown from the stand behind the goal.
      fx.pos[i3] = side * (PITCH.halfLength + 8 + random.next() * 10);
      fx.pos[i3 + 1] = 6 + random.next() * 10;
      fx.pos[i3 + 2] = (random.next() - 0.5) * (PITCH.width + 6);
      fx.vel[i3] = -side * (4 + random.next() * 8); fx.vel[i3 + 1] = 2 + random.next() * 6; fx.vel[i3 + 2] = (random.next() - 0.5) * 4;
      fx.life[i] = 3 + random.next() * 2.5;
    }
    c.set(colors[i % colors.length]);
    fx.col[i3] = c.r; fx.col[i3 + 1] = c.g; fx.col[i3 + 2] = c.b;
  }
  fx.active = 6;
  fx.points.visible = true;
  fx.points.geometry.attributes.color.needsUpdate = true;
}

export function updateGoalEffects(fx, dt) {
  if (fx.active <= 0) return;
  fx.active -= dt;
  for (let i = 0; i < COUNT; i++) {
    const i3 = i * 3;
    if (fx.life[i] <= 0) { fx.pos[i3 + 1] = -50; continue; }
    fx.life[i] -= dt;
    const firework = i < COUNT * 0.35;
    fx.vel[i3 + 1] -= (firework ? 6 : 3.2) * dt;
    const drag = firework ? 1 - 1.6 * dt : 1 - 0.9 * dt;
    fx.vel[i3] *= drag; fx.vel[i3 + 2] *= drag;
    if (!firework) fx.vel[i3 + 1] = Math.max(fx.vel[i3 + 1], -2.2);
    fx.pos[i3] += fx.vel[i3] * dt;
    fx.pos[i3 + 1] += fx.vel[i3 + 1] * dt;
    fx.pos[i3 + 2] += fx.vel[i3 + 2] * dt;
    if (fx.pos[i3 + 1] < 0.05) { fx.pos[i3 + 1] = 0.05; fx.vel[i3] = 0; fx.vel[i3 + 2] = 0; }
  }
  fx.points.geometry.attributes.position.needsUpdate = true;
  if (fx.active <= 0) fx.points.visible = false;
}
