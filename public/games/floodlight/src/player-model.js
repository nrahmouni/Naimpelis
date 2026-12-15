// A footballer built from the Blender-modelled parts (simple solids if those are missing) in their club's kit, with the shirt number on the back,
// and the poses that bring them to life: running stride, kick, tackle lunge, slide, keeper dive,
// stumble and goal celebration.
import * as THREE from 'three';
import { modelLibrary } from './model-library.js';

const SKINS = ['#f2c9a8', '#d8a07a', '#a86c48', '#7b4a31', '#e6b48f', '#5a3725'];
const HAIR = ['#1c1410', '#3b2414', '#6b4423', '#d9b36b', '#0d0d0d', '#8a3b1c'];
const EYE_MATERIAL = new THREE.MeshStandardMaterial({ color: '#17120f', roughness: 0.3 });

function numberTexture(number, color, trim) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  g.font = 'bold 96px "Arial Black", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 10;
  g.strokeStyle = trim;
  g.strokeText(String(number), 64, 70);
  g.fillStyle = color;
  g.fillText(String(number), 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Where a shirt pattern paints the trim colour, in the torso's own coordinates. */
const KIT_RULES = {
  hoop: '(vKitPos.y > 0.33 && vKitPos.y < 0.43) || (vKitPos.y > 0.455 && vKitPos.y < 0.475)',
  sash: 'abs(vKitPos.x * 0.9 + (vKitPos.y - 0.36)) < 0.075',
  stripes: 'fract((vKitPos.x + 1.0) * 8.0) < 0.42',
  halves: 'vKitPos.x > 0.0',
};

/**
 * The club's shirt design, painted in the shader from the torso's own coordinates: a chest hoop,
 * a sash from shoulder to hip, vertical stripes or halves.
 */
function kitPattern(material, teamDef) {
  const trim = new THREE.Color(teamDef.shirtTrim);
  material.customProgramCacheKey = () => `kit-${teamDef.pattern}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTrim = { value: trim };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vKitPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKitPos = position;');
    const rule = KIT_RULES[teamDef.pattern] ?? KIT_RULES.hoop;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vKitPos;\nuniform vec3 uTrim;')
      .replace('#include <color_fragment>', `#include <color_fragment>\nif (${rule}) diffuseColor.rgb = uTrim;`);
  };
  return material;
}

function limb(radius, length, material) {
  const geo = new THREE.CapsuleGeometry(radius, length, 3, 8);
  geo.translate(0, -length / 2 - radius * 0.5, 0);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  return mesh;
}

/** A modelled part from the Blender library, or the fallback solid when it is not loaded. */
function part(name, material, fallback) {
  const lib = modelLibrary();
  const geo = lib && lib.get(name);
  const mesh = geo ? new THREE.Mesh(geo, material) : fallback();
  if (!geo) mesh.material = material;
  mesh.castShadow = true;
  return mesh;
}

function badgeTexture(teamDef) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = teamDef.shirtTrim;
  g.beginPath(); g.moveTo(32, 4); g.lineTo(58, 14); g.lineTo(54, 44); g.lineTo(32, 60); g.lineTo(10, 44); g.lineTo(6, 14); g.closePath(); g.fill();
  g.fillStyle = teamDef.shorts;
  g.beginPath(); g.arc(32, 30, 13, 0, Math.PI * 2); g.fill();
  g.fillStyle = teamDef.shirt;
  g.beginPath(); g.arc(32, 30, 7, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * One player's model; the returned rig holds the joints the pose code moves. With
 * { cheer: true } it dresses a cheerleader instead: skirt, pom-poms, hair in a bun.
 */
export function buildPlayerModel(player, teamDef, random, options = {}) {
  const cheer = !!options.cheer;
  const isKeeper = player.isKeeper;
  const shirtColor = isKeeper ? teamDef.keeper : teamDef.shirt;
  const shirt = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.5, metalness: 0.02 });
  const shirtBody = isKeeper || cheer ? shirt : kitPattern(shirt.clone(), teamDef);
  const trim = new THREE.MeshStandardMaterial({ color: teamDef.shirtTrim, roughness: 0.5 });
  const shorts = new THREE.MeshStandardMaterial({ color: isKeeper ? '#202020' : teamDef.shorts, roughness: 0.55 });
  const socks = new THREE.MeshStandardMaterial({ color: isKeeper ? teamDef.keeper : teamDef.socks, roughness: 0.6 });
  const skin = new THREE.MeshStandardMaterial({ color: random.pick(SKINS), roughness: 0.62 });
  const hair = new THREE.MeshStandardMaterial({ color: random.pick(HAIR), roughness: 0.85 });
  const boots = new THREE.MeshStandardMaterial({ color: random.pick(['#111111', '#f5f5f5', '#ff3355', '#33ff99', '#ffd000', '#3a7bff']), roughness: 0.35, metalness: 0.1 });
  const gloves = new THREE.MeshStandardMaterial({ color: '#f4f4f4', roughness: 0.6 });
  const soles = new THREE.MeshStandardMaterial({ color: boots.color.getHex() === 0x111111 ? '#e8e8e8' : '#151515', roughness: 0.5 });

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const hips = new THREE.Group();
  hips.position.y = 0.98;
  body.add(hips);
  hips.add(part(cheer ? 'shorts' : 'shorts', cheer ? trim : shorts, () => {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.12, 3, 10));
    m.scale.set(1.2, 1, 0.85);
    return m;
  }));
  if (cheer) hips.add(part('skirt', shirt, () => new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.3, 16, 1, true))));

  const torso = new THREE.Group();
  torso.position.y = 0.12;
  hips.add(torso);
  torso.add(part('torso', shirtBody, () => {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.235, 0.36, 4, 12));
    m.scale.set(1.22, 1, 0.82);
    m.position.y = 0.3;
    return m;
  }));
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 6, 16), trim);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.64;
  torso.add(collar);
  if (!cheer) {
    const number = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), new THREE.MeshBasicMaterial({ map: numberTexture(player.number, isKeeper ? '#111111' : teamDef.shirtTrim, isKeeper ? teamDef.keeper : '#111111'), transparent: true }));
    number.position.set(0, 0.34, -0.168);
    number.rotation.y = Math.PI;
    torso.add(number);
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.09), new THREE.MeshBasicMaterial({ map: badgeTexture(teamDef), transparent: true }));
    badge.position.set(0.11, 0.45, 0.158);
    torso.add(badge);
  }
  const neck = part('neck', skin, () => new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.12, 8)));
  neck.position.y = 0.68;
  torso.add(neck);
  const head = new THREE.Group();
  head.position.y = 0.84;
  torso.add(head);
  head.add(part('head', skin, () => new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12))));
  if (modelLibrary()) {
    head.add(part('eyes', EYE_MATERIAL, () => new THREE.Mesh()));
    head.add(part('brows', hair, () => new THREE.Mesh()));
  }
  const style = cheer ? 'hair_bun' : random.pick(['hair_short', 'hair_short', 'hair_afro', 'hair_short', 'hair_bun']);
  head.add(part(style, hair, () => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.158, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55));
    m.position.y = 0.02;
    return m;
  }));

  const arms = [];
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(s * 0.31, 0.52, 0);
    torso.add(shoulder);
    shoulder.add(part('arm_sleeve', shirt, () => limb(0.08, 0.14, shirt)));
    if (modelLibrary() && !isKeeper) shoulder.add(part('cuff', trim, () => new THREE.Mesh()));
    shoulder.add(part('arm_skin', isKeeper ? shirt : skin, () => limb(0.065, 0.2, skin)));
    const elbow = new THREE.Group();
    elbow.position.y = -0.36;
    shoulder.add(elbow);
    elbow.add(part('forearm', isKeeper ? shirt : skin, () => limb(0.06, 0.26, skin)));
    if (isKeeper) elbow.add(part('glove', gloves, () => limb(0.07, 0.1, gloves)));
    if (cheer) {
      const pom = part('pompom', trim, () => new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1)));
      pom.position.y = -0.42;
      elbow.add(pom);
    }
    arms.push({ shoulder, elbow, side: s });
  }
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(s * 0.13, -0.02, 0);
    hips.add(hip);
    if (!cheer) hip.add(part('thigh_shorts', shorts, () => limb(0.1, 0.16, shorts)));
    hip.add(part('thigh_skin', skin, () => limb(0.085, 0.22, skin)));
    const knee = new THREE.Group();
    knee.position.y = -0.46;
    hip.add(knee);
    knee.add(part('shin_sock', cheer ? trim : socks, () => limb(0.075, 0.3, socks)));
    if (modelLibrary()) {
      knee.add(part('sock_band', cheer ? shirt : trim, () => new THREE.Mesh()));
      knee.add(part('sole', soles, () => new THREE.Mesh()));
    }
    knee.add(part('boot', cheer ? trim : boots, () => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.27));
      m.position.set(0, -0.47, 0.06);
      return m;
    }));
    legs.push({ hip, knee, side: s });
  }
  // The model is built facing +z; the game's facing angle is measured from +x.
  root.userData.rig = { body, hips, torso, head, arms, legs };
  return root;
}

const HIP = 0.98;

/** Turn the body about the hips (not the feet) by `angle` round x, lifted by `lift`. */
function tiltAboutHips(rig, angle, lift) {
  rig.body.rotation.set(angle, 0, 0);
  rig.body.position.set(0, HIP - HIP * Math.cos(angle) + lift, -HIP * Math.sin(angle));
}

/** Bicycle kick, volley and diving header: the shapes of a footballer in the air. */
function poseAcrobatic(rig, p) {
  const t = p.stateTime;
  if (p.state === 'bicycle') {
    // Up, over onto the back, scissor the legs overhead, then land on the shoulders.
    const k = Math.min(1, t / 0.45);
    const lift = Math.sin(Math.min(1, t / 0.9) * Math.PI) * 1.0;
    tiltAboutHips(rig, -2.5 * k, lift);
    const scissor = Math.min(1, t / 0.3);
    rig.legs[1].hip.rotation.set(-2.4 * scissor, 0, 0);
    rig.legs[1].knee.rotation.set(0.15, 0, 0);
    rig.legs[0].hip.rotation.set(-0.6 - 0.8 * (1 - scissor), 0, 0);
    rig.legs[0].knee.rotation.set(0.9, 0, 0);
    for (const arm of rig.arms) { arm.shoulder.rotation.set(0.4, 0, arm.side * 1.5); arm.elbow.rotation.set(-0.3, 0, 0); }
    return;
  }
  if (p.state === 'volley') {
    // Lean back, the striking leg swept through at hip height.
    const k = Math.sin(Math.min(1, t / 0.4) * Math.PI);
    tiltAboutHips(rig, -0.45 * k, 0.18 * k);
    rig.body.rotation.z = 0.5 * k;
    rig.legs[1].hip.rotation.set(-1.7 * k, 0, -0.6 * k);
    rig.legs[1].knee.rotation.set(0.2, 0, 0);
    for (const arm of rig.arms) arm.shoulder.rotation.set(0, 0, arm.side * 1.3);
    return;
  }
  // Diving header: launched forward flat out, arms back, then down onto the grass.
  const k = Math.min(1, t / 0.25);
  const lift = Math.sin(Math.min(1, t / 0.6) * Math.PI) * 0.55;
  tiltAboutHips(rig, 1.45 * k, lift - 0.25 * k);
  rig.legs[0].hip.rotation.set(0.3, 0, 0);
  rig.legs[1].hip.rotation.set(0.2, 0, 0);
  for (const arm of rig.arms) { arm.shoulder.rotation.set(0.6, 0, arm.side * 0.4); arm.elbow.rotation.set(-0.2, 0, 0); }
}

const wrapAngle = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
const ease = (x) => x * x * (3 - 2 * x);

/** Every joint the poses move, in a fixed order, for the cross-fade between poses. */
function jointsOf(rig) {
  if (!rig.joints) {
    rig.joints = [rig.body.position, rig.body.rotation, rig.torso.rotation, rig.head.rotation];
    for (const a of rig.arms) rig.joints.push(a.shoulder.rotation, a.elbow.rotation);
    for (const l of rig.legs) rig.joints.push(l.hip.rotation, l.knee.rotation);
  }
  return rig.joints;
}

/** What the body is doing, coarsely: when this changes, the new pose fades in from the old. */
function poseKey(p, holding) {
  return p.state + (p.kickAnim > 0 ? '+kick' : '') + (holding ? '+' + holding : '') + (p.celebrate > 0 ? '+cheer' : '');
}

/** Getting up off the grass takes longer to blend than a change of stride; a strike is quick. */
function blendTime(from, to) {
  if (/^(slide|dive|bicycle|volley|header|stumble)/.test(from)) return 0.3;
  if (to.includes('+kick') && !from.includes('+kick')) return 0.07;
  return 0.16;
}

/**
 * Cross-fade into a new pose: the joints start where the last frame showed them and ease to the
 * pose just computed over a fraction of a second, so a tackle, a landing or the end of a dive
 * flows into the run instead of jumping.
 */
function blendPose(model, anim, key, dt) {
  const joints = jointsOf(model.userData.rig);
  if (!anim.shown) { anim.shown = new Float32Array(joints.length * 3); anim.from = new Float32Array(joints.length * 3); }
  if (anim.key !== null && key !== anim.key) {
    anim.from.set(anim.shown);
    anim.dur = blendTime(anim.key, key);
    anim.t = 0;
  }
  const first = anim.key === null;
  anim.key = key;
  anim.t += dt;
  const k = first || anim.t >= anim.dur ? 1 : ease(anim.t / anim.dur);
  const from = anim.from, shown = anim.shown;
  for (let i = 0; i < joints.length; i++) {
    const j = joints[i], o = i * 3;
    if (k < 1) {
      j.x = from[o] + (j.x - from[o]) * k;
      j.y = from[o + 1] + (j.y - from[o + 1]) * k;
      j.z = from[o + 2] + (j.z - from[o + 2]) * k;
    }
    shown[o] = j.x; shown[o + 1] = j.y; shown[o + 2] = j.z;
  }
}

/**
 * Pose the model from the player's state. The pose itself is a function of the sim; on top of it
 * the facing turns smoothly (a kick or a tackle snaps the sim's facing), the lean into a sprint
 * eases in and out, and a change of action cross-fades (blendPose).
 */
export function posePlayer(model, p, time, holding = null, dt = 1 / 60) {
  const rig = model.userData.rig;
  const anim = model.userData.anim || (model.userData.anim = { key: null, t: 0, dur: 0, yaw: 0, lean: 0 });
  const fresh = anim.key === null;
  const step = Math.min(0.1, Math.max(0, dt));
  model.position.set(p.x, 0, p.z);
  const yaw = Math.PI / 2 - p.facing;
  anim.yaw = fresh ? yaw : anim.yaw + wrapAngle(yaw - anim.yaw) * Math.min(1, step * 16);
  model.rotation.set(0, anim.yaw, 0);
  const speed = Math.hypot(p.vx, p.vz);
  const run = Math.min(1, speed / 7);
  const phase = p.stride * Math.PI;
  const swing = Math.sin(phase) * (0.25 + 0.6 * run);
  const lean = run * (p.sprinting ? 0.22 : 0.12);
  anim.lean = fresh ? lean : anim.lean + (lean - anim.lean) * Math.min(1, step * 8);
  rig.body.position.set(0, Math.abs(Math.cos(phase)) * 0.07 * run, 0);
  rig.body.rotation.set(0.08 + anim.lean, 0, 0);
  rig.torso.rotation.set(0, Math.sin(phase) * 0.18 * run, 0);
  rig.head.rotation.set(0, 0, 0);
  for (const leg of rig.legs) {
    const s = leg.side;
    leg.hip.rotation.set(-swing * s, 0, 0);
    leg.knee.rotation.set(Math.max(0, Math.sin(phase + (s > 0 ? 0 : Math.PI)) * 1.1 * run + 0.08), 0, 0);
  }
  for (const arm of rig.arms) {
    const s = arm.side;
    arm.shoulder.rotation.set(swing * s * 0.9, 0, s * 0.12);
    arm.elbow.rotation.set(-0.5 - run * 0.5, 0, 0);
  }

  if (p.kickAnim > 0) {
    // Follow-through: the kicking leg snaps up in front, then drops back.
    const q = 1 - p.kickAnim;
    const leg = rig.legs[p.kickFoot > 0 ? 1 : 0];
    leg.hip.rotation.x = -1.5 * Math.sin(Math.min(1, q * 1.3) * Math.PI);
    leg.knee.rotation.x = 0.15 + q * 0.4;
    rig.body.rotation.x = -0.15;
    for (const arm of rig.arms) arm.shoulder.rotation.z = arm.side * 0.9;
  }
  if (p.state === 'lunge') {
    rig.body.rotation.x = 0.45;
    rig.legs[1].hip.rotation.x = -1.0;
    rig.legs[1].knee.rotation.x = 0.1;
  }
  if (p.state === 'slide') {
    rig.body.position.y = -0.62;
    rig.body.rotation.x = -1.05;
    rig.legs[0].hip.rotation.x = -1.4; rig.legs[0].knee.rotation.x = 0.1;
    rig.legs[1].hip.rotation.x = -0.8; rig.legs[1].knee.rotation.x = 1.3;
    for (const arm of rig.arms) { arm.shoulder.rotation.set(-0.4, 0, arm.side * 1.2); }
  }
  if (p.state === 'stumble') {
    const k = Math.min(1, p.stateTime / 0.25);
    rig.body.rotation.x = 0.5 * k;
    rig.body.rotation.z = 0.35 * k;
    for (const arm of rig.arms) arm.shoulder.rotation.z = arm.side * 1.4;
  }
  if (p.state === 'dive' && p.dive) {
    const d = p.dive;
    const k = Math.min(1, p.stateTime / d.duration);
    const lateral = d.toZ - d.fromZ;
    // The model faces the ball; the dive goes to its left or right side.
    const fwdX = Math.cos(p.facing), fwdZ = Math.sin(p.facing);
    const rightX = -fwdZ, rightZ = fwdX;
    const sideSign = Math.sign(lateral * rightZ + (d.toX - d.fromX) * rightX) || 1;
    const lift = Math.min(1.1, Math.max(0, d.height - 0.4));
    const arc = Math.sin(Math.min(1, k) * Math.PI * 0.9);
    rig.body.rotation.set(0, 0, sideSign * 1.35 * Math.min(1, k * 1.6));
    rig.body.position.set(0, lift * arc * 0.8 + 0.2 * arc, 0);
    for (const arm of rig.arms) { arm.shoulder.rotation.set(0, 0, arm.side * 2.9); arm.elbow.rotation.x = 0; }
    rig.legs[0].hip.rotation.x = -0.3;
    rig.legs[1].hip.rotation.x = 0.2;
  }
  if (p.state === 'bicycle' || p.state === 'volley' || p.state === 'header') poseAcrobatic(rig, p);
  if (p.state === 'roulette') {
    // A full turn on the ball, sole dragging it round.
    const k = Math.min(1, p.stateTime / 0.5);
    model.rotation.y += k * Math.PI * 2;
    rig.legs[1].hip.rotation.x = -0.5;
    rig.body.rotation.x = 0.15;
    for (const arm of rig.arms) arm.shoulder.rotation.z = arm.side * 0.9;
  }
  if (p.state === 'flick') {
    // Heel flick: the trailing leg kicks up behind to lift the ball over.
    const k = Math.sin(Math.min(1, p.stateTime / 0.3) * Math.PI);
    rig.legs[1].hip.rotation.x = 0.9 * k;
    rig.legs[1].knee.rotation.x = 1.8 * k;
    rig.body.rotation.x = 0.25;
  }
  if (holding === 'chest') {
    for (const arm of rig.arms) { arm.shoulder.rotation.set(-1.15, 0, -arm.side * 0.35); arm.elbow.rotation.set(-1.2, 0, 0); }
  } else if (holding === 'throw') {
    for (const arm of rig.arms) { arm.shoulder.rotation.set(-2.95, 0, -arm.side * 0.25); arm.elbow.rotation.set(-0.5, 0, 0); }
    rig.body.rotation.x = -0.12;
  }
  if (p.celebrate > 0) {
    const k = p.celebrate;
    rig.body.position.y += Math.max(0, Math.sin(time * 9)) * 0.25 * (k > 1 ? 1 : k);
    for (const arm of rig.arms) { arm.shoulder.rotation.set(-0.2, 0, arm.side * (2.6 + Math.sin(time * 9) * 0.2)); arm.elbow.rotation.x = -0.2; }
  }
  blendPose(model, anim, poseKey(p, holding), step);
}
