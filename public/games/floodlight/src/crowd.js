// Thousands of fans on the terraces, drawn as instanced meshes from the Blender-modelled fan
// (body and head, and a separate pair of arms) in club colours, animated on the GPU: an idle
// sway, arms that go up and wave as the ball nears goal, and a leap with both arms high for a goal.
import * as THREE from 'three';
import { modelLibrary } from './model-library.js';

const SHARED = `
attribute vec3 aFan;
attribute float aPart;
uniform float uTime;
uniform vec2 uExcite;
varying float vPart;
varying vec3 vFanSeed;
float fanExcite() { return mix(uExcite.x, uExcite.y, aFan.y); }
float fanJump(float excite) { return max(0.0, sin(uTime * (7.0 + aFan.z * 3.0) + aFan.x * 6.283)) * 0.6 * excite; }
`;

/**
 * Parts of a supporter, by aPart: 0 shirt (the instance's club colour), 1 skin, 2 hair,
 * 3 scarf (the club's second colour), 4 trousers.
 */
function fanMaterial(uniforms, arms) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uExcite = uniforms.uExcite;
    shader.uniforms.uScarf = uniforms.uScarf;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SHARED}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float excite = fanExcite();
        vPart = aPart;
        vFanSeed = aFan;
        ${arms ? `
        // Arms: swing up about the shoulder, higher and wilder with excitement.
        float s = sign(position.x);
        float wave = sin(uTime * (5.0 + aFan.z * 4.0) + aFan.x * 9.0);
        float raise = 0.15 + excite * (1.9 + 0.6 * wave) + step(0.93, aFan.x) * (1.2 + 0.5 * wave);
        vec2 rel = vec2(transformed.x - s * 0.24, transformed.y - 0.68);
        float a = s * raise;
        transformed.x = s * 0.24 + rel.x * cos(a) - rel.y * sin(a);
        transformed.y = 0.68 + rel.x * sin(a) + rel.y * cos(a);` : ''}
        transformed.y += sin(uTime * (1.3 + aFan.z) + aFan.x * 6.283) * 0.04 + fanJump(excite);
        transformed.x += sin(uTime * 2.0 + aFan.x * 12.0) * 0.04 * (0.4 + excite);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vPart;\nvarying vec3 vFanSeed;\nuniform vec3 uScarf[2];')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 skin = mix(vec3(0.94, 0.75, 0.6), vec3(0.3, 0.19, 0.12), vFanSeed.z);
        float h = fract(vFanSeed.x * 7.13);
        vec3 hair = h < 0.4 ? vec3(0.07, 0.05, 0.04) : h < 0.7 ? vec3(0.25, 0.15, 0.08) : h < 0.85 ? vec3(0.75, 0.6, 0.35) : vec3(0.5, 0.5, 0.52);
        vec3 scarf = vFanSeed.y < 0.5 ? uScarf[0] : uScarf[1];
        if (vPart > 0.5 && vPart < 1.5) diffuseColor.rgb = skin;
        else if (vPart > 1.5 && vPart < 2.5) diffuseColor.rgb = hair;
        else if (vPart > 2.5 && vPart < 3.5) diffuseColor.rgb = scarf;
        else if (vPart > 3.5) diffuseColor.rgb = mix(vec3(0.08, 0.1, 0.16), vec3(0.18, 0.2, 0.26), vFanSeed.z);`);
  };
  return mat;
}

/** Join modelled parts into one geometry, tagging each vertex with its part number. */
function assemble(parts) {
  const pos = [], nor = [], tag = [], idx = [];
  for (const [geo, part] of parts) {
    const base = pos.length / 3;
    const p = geo.attributes.position.array, n = geo.attributes.normal.array;
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(n[i]); }
    for (let i = 0; i < p.length / 3; i++) tag.push(part);
    const ix = geo.index.array;
    for (let i = 0; i < ix.length; i++) idx.push(ix[i] + base);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(tag, 1));
  geo.setIndex(idx);
  return geo;
}

/**
 * Seat fans on every stand. teams[0]'s fans fill the east end and lean to the east half of the
 * long stands; the away end is to the west.
 */
export function buildCrowd(scene, stadium, teams, random) {
  const scarves = teams.map((t) => new THREE.Color(t.shirtTrim === '#ffffff' ? t.socks : t.shirtTrim));
  const uniforms = { uTime: { value: 0 }, uExcite: { value: new THREE.Vector2(0, 0) }, uScarf: { value: scarves } };
  const seats = [];
  const spacing = 0.84;
  for (const s of stadium.seats) {
    s.stand.updateMatrixWorld(true);
    const rows = 12;
    const perRow = Math.floor((s.length - 2) / spacing);
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < perRow; i++) {
        if (random.next() < 0.08) continue;
        const lx = -s.length / 2 + 1 + i * spacing + (random.next() - 0.5) * 0.2;
        const ly = (r + 1) * (s.rise / rows);
        const lz = (r + 0.5) * (s.depth / rows);
        const v = new THREE.Vector3(lx, ly, lz).applyMatrix4(s.stand.matrixWorld);
        let side;
        if (s.axis === 'east') side = random.next() < 0.9 ? 0 : 1;
        else if (s.axis === 'west') side = random.next() < 0.9 ? 1 : 0;
        else side = (v.x > 0 ? 0.65 : 0.35) > random.next() ? 0 : 1;
        // Face the pitch: the stand's local +z runs away from it.
        const face = s.stand.rotation.y + Math.PI;
        seats.push({ v, side, face, stand: s });
      }
    }
  }
  const count = seats.length;
  const lib = modelLibrary();
  let bodyGeo, armGeo;
  if (lib && lib.get('fan_shirt')) {
    bodyGeo = assemble([[lib.get('fan_shirt'), 0], [lib.get('fan_skin'), 1], [lib.get('fan_hair'), 2], [lib.get('fan_scarf'), 3], [lib.get('fan_legs'), 4]]);
    armGeo = assemble([[lib.get('fan_arm_sleeves'), 0], [lib.get('fan_arm_hands'), 1]]);
  } else {
    const torso = new THREE.CapsuleGeometry(0.21, 0.42, 2, 6); torso.translate(0, 0.43, 0);
    const head = new THREE.SphereGeometry(0.12, 8, 6); head.translate(0, 0.9, 0);
    bodyGeo = assemble([[torso, 0], [head, 1]]);
    const l = new THREE.CapsuleGeometry(0.05, 0.36, 2, 6); l.translate(-0.24, 0.46, 0);
    const r = new THREE.CapsuleGeometry(0.05, 0.36, 2, 6); r.translate(0.24, 0.46, 0);
    armGeo = assemble([[l, 0], [r, 0]]);
  }
  const fan = new Float32Array(count * 3);
  const bodies = new THREE.InstancedMesh(bodyGeo, fanMaterial(uniforms, false), count);
  const arms = new THREE.InstancedMesh(armGeo, fanMaterial(uniforms, true), count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const s = seats[i];
    const k = 0.92 + random.next() * 0.2;
    q.setFromAxisAngle(up, s.face);
    sc.set(k, k, k);
    m.compose(s.v, q, sc);
    bodies.setMatrixAt(i, m);
    arms.setMatrixAt(i, m);
    const palette = teams[s.side].fans;
    const roll = random.next();
    c.set(roll < 0.55 ? palette[0] : roll < 0.75 ? palette[1] : roll < 0.9 ? palette[2] : palette[3]);
    c.multiplyScalar(0.78 + random.next() * 0.3);
    bodies.setColorAt(i, c);
    arms.setColorAt(i, c);
    fan[i * 3] = random.next();
    fan[i * 3 + 1] = s.side;
    fan[i * 3 + 2] = random.next();
  }
  const attr = new THREE.InstancedBufferAttribute(fan, 3);
  bodyGeo.setAttribute('aFan', attr);
  armGeo.setAttribute('aFan', attr);
  scene.add(bodies);
  scene.add(arms);
  return { bodies, arms, uniforms, excite: [0, 0], count, seats };
}

/** Ease each end's excitement toward its target, and advance the sway. */
export function updateCrowd(crowd, time, dt, targets) {
  for (let t = 0; t < 2; t++) {
    const k = targets[t] > crowd.excite[t] ? 6 : 0.9;
    crowd.excite[t] += (targets[t] - crowd.excite[t]) * Math.min(1, k * dt);
  }
  crowd.uniforms.uTime.value = time;
  crowd.uniforms.uExcite.value.set(crowd.excite[0], crowd.excite[1]);
}
