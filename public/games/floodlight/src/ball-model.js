// The match ball as drawn: a stitched panel pattern painted on a canvas, a shadow that shrinks as
// the ball climbs (so its height reads at a glance) and a streak that follows a struck ball.
import * as THREE from 'three';
import { BALL } from './config.js';

function ballTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fbfbf7';
  g.fillRect(0, 0, 512, 256);
  // Swept triangular panels in navy and amber: the Harbour Cup match ball.
  const colors = ['#1b2440', '#ff8a1f'];
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 6; i++) {
      const cx = i * 85 + (row % 2) * 42 + 20;
      const cy = 45 + row * 82;
      g.fillStyle = colors[(i + row) % 2];
      g.beginPath();
      g.moveTo(cx, cy - 26);
      g.quadraticCurveTo(cx + 30, cy - 4, cx + 22, cy + 24);
      g.quadraticCurveTo(cx, cy + 12, cx - 24, cy + 22);
      g.quadraticCurveTo(cx - 28, cy - 6, cx, cy - 26);
      g.fill();
    }
  }
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 2;
  for (let x = 0; x < 512; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 30, 256); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function softDisc(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function buildBallModel(scene) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(BALL.radius, 24, 16),
    new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.35, emissive: 0x222222 }),
  );
  mesh.castShadow = true;
  scene.add(mesh);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: softDisc('rgba(0,0,0,0.65)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  // The streak: a ribbon through the ball's last positions, bright at the head.
  const trailCount = 16;
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(trailCount * 2 * 3), 3));
  trailGeo.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(trailCount * 2), 1));
  const idx = [];
  for (let i = 0; i < trailCount - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  trailGeo.setIndex(idx);
  const trail = new THREE.Mesh(trailGeo, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(1.0, 0.86, 0.55, vA * 0.75); }',
  }));
  trail.frustumCulled = false;
  scene.add(trail);
  return { mesh, shadow, trail, history: [], trailCount };
}

const axis = new THREE.Vector3();
const spinQ = new THREE.Quaternion();

export function updateBallModel(model, ball, camera, dt) {
  model.mesh.position.set(ball.x, ball.y, ball.z);
  // Seen from a distant camera the ball is drawn a little larger, so it still reads at speed.
  const far = Math.min(1.9, Math.max(1, camera.position.distanceTo(model.mesh.position) / 26));
  model.mesh.scale.setScalar(far);
  axis.set(ball.rollAxisX, 0, ball.rollAxisZ);
  if (axis.lengthSq() > 0) {
    const step = ball.roll - (model.lastRoll || 0);
    spinQ.setFromAxisAngle(axis.normalize(), step);
    model.mesh.quaternion.premultiply(spinQ);
  }
  model.lastRoll = ball.roll;
  const h = Math.max(0, ball.y - BALL.radius);
  const size = 0.75 + h * 0.25;
  model.shadow.scale.set(size, size, 1);
  model.shadow.position.set(ball.x + h * 0.15, 0.02, ball.z + h * 0.1);
  model.shadow.material.opacity = Math.max(0.25, 1 - h * 0.12);

  // Trail: only for a ball moving fast.
  const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
  const hist = model.history;
  hist.unshift({ x: ball.x, y: ball.y, z: ball.z, s: speed });
  if (hist.length > model.trailCount) hist.length = model.trailCount;
  const pos = model.trail.geometry.attributes.position.array;
  const alpha = model.trail.geometry.attributes.alpha.array;
  const camDir = new THREE.Vector3();
  camera.getWorldDirection(camDir);
  for (let i = 0; i < model.trailCount; i++) {
    const a = hist[Math.min(i, hist.length - 1)];
    const b = hist[Math.min(i + 1, hist.length - 1)];
    let dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
    // Side vector: across the path, facing the camera.
    let sx = dy * camDir.z - dz * camDir.y, sy = dz * camDir.x - dx * camDir.z, sz = dx * camDir.y - dy * camDir.x;
    const sl = Math.hypot(sx, sy, sz) || 1;
    const w = BALL.radius * 0.9 * far * (1 - i / model.trailCount);
    sx = (sx / sl) * w; sy = (sy / sl) * w; sz = (sz / sl) * w;
    pos.set([a.x + sx, a.y + sy, a.z + sz, a.x - sx, a.y - sy, a.z - sz], i * 6);
    const fade = (1 - i / model.trailCount) * Math.min(1, Math.max(0, (a.s - 13) / 10));
    alpha[i * 2] = fade; alpha[i * 2 + 1] = fade;
  }
  model.trail.geometry.attributes.position.needsUpdate = true;
  model.trail.geometry.attributes.alpha.needsUpdate = true;
  void dt;
}
