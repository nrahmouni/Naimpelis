// One pooled additive point cloud for every spark, ember and shard of glass in
// the game. Particles are written straight into a Float32 buffer each frame, so
// a burst of a thousand costs no allocations and no draw-call storm.

import * as THREE from 'three';

const VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  uniform float uScale;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(0.6, -mv.z), 1.0, 180.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float falloff = smoothstep(0.5, 0.0, d);
    falloff *= falloff;
    gl_FragColor = vec4(vColor * falloff, falloff * vAlpha);
  }
`;

export function createParticles(stage, capacity = 1200) {
  const positions = new Float32Array(capacity * 3);
  const colors = new Float32Array(capacity * 3);
  const sizes = new Float32Array(capacity);
  const alphas = new Float32Array(capacity);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geometry.setDrawRange(0, 0);

  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uScale: { value: 600 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  stage.world.add(points);

  const pool = [];
  for (let i = 0; i < capacity; i += 1) {
    pool.push({
      alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      life: 0, maxLife: 1, size: 1, drag: 0.9, gravity: 0, color: new THREE.Color(1, 1, 1),
      fade: 1,
    });
  }
  let cursor = 0;
  const tmpColor = new THREE.Color();

  function spawn(x, y, z, opts = {}) {
    const p = pool[cursor];
    cursor = (cursor + 1) % capacity;
    const spread = opts.spread ?? 0;
    const speed = opts.speed ?? 0;
    const a = Math.random() * Math.PI * 2;
    const elevation = (Math.random() - 0.3) * 0.9;
    p.alive = true;
    p.x = x + (opts.jitter ? (Math.random() - 0.5) * opts.jitter : 0);
    p.y = y + (opts.jitter ? (Math.random() - 0.5) * opts.jitter * 0.4 : 0);
    p.z = z + (opts.jitter ? (Math.random() - 0.5) * opts.jitter : 0);
    p.vx = (opts.vx ?? 0) + Math.cos(a) * speed * Math.random() * spread;
    p.vz = (opts.vz ?? 0) + Math.sin(a) * speed * Math.random() * spread;
    p.vy = (opts.vy ?? 0) + elevation * speed * 0.6;
    p.maxLife = opts.life ?? 0.6;
    p.life = p.maxLife;
    p.size = (opts.size ?? 0.6) * (0.7 + Math.random() * 0.6);
    p.drag = opts.drag ?? 1.8;
    p.gravity = opts.gravity ?? 0;
    p.fade = opts.fade ?? 1;
    tmpColor.set(opts.color ?? 0xffffff);
    p.color.copy(tmpColor);
  }

  function burst(x, y, z, count, opts = {}) {
    for (let i = 0; i < count; i += 1) spawn(x, y, z, opts);
  }

  function update(dt) {
    let write = 0;
    for (let i = 0; i < capacity; i += 1) {
      const p = pool[i];
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        continue;
      }
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.vy = p.vy * drag - p.gravity * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.02, p.y + p.vy * dt);
      p.z += p.vz * dt;

      const t = p.life / p.maxLife;
      positions[write * 3] = p.x;
      positions[write * 3 + 1] = p.y;
      positions[write * 3 + 2] = p.z;
      colors[write * 3] = p.color.r;
      colors[write * 3 + 1] = p.color.g;
      colors[write * 3 + 2] = p.color.b;
      sizes[write] = p.size * (0.35 + t * 0.9);
      alphas[write] = Math.min(1, t * 1.6) * p.fade;
      write += 1;
    }
    geometry.setDrawRange(0, write);
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aColor.needsUpdate = true;
    geometry.attributes.aSize.needsUpdate = true;
    geometry.attributes.aAlpha.needsUpdate = true;
  }

  function setScale(height) {
    const fov = (stage.camera.fov * Math.PI) / 180;
    material.uniforms.uScale.value = height / (2 * Math.tan(fov / 2));
  }

  function clear() {
    for (let i = 0; i < capacity; i += 1) pool[i].alive = false;
    geometry.setDrawRange(0, 0);
  }

  return { spawn, burst, update, clear, setScale, points };
}
