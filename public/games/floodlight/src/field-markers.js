// Readable markings drawn on the grass around the players: club-coloured rings, the four soft
// floodlight shadows, your player's halo with a stamina arc and name tag, the pass you would play
// and the line of your aim as a shot charges.
import * as THREE from 'three';
import { passTargetFor } from './human-control.js';
import { uiColor } from './clubs.js';

function disc(inner, outer) {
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

function flat(mesh, y = 0.03) {
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  return mesh;
}

function nameTag(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(8,12,24,0.78)';
  g.beginPath(); g.roundRect(4, 8, 248, 48, 12); g.fill();
  g.fillStyle = color;
  g.fillRect(4, 8, 10, 48);
  g.font = 'bold 30px "Trebuchet MS", Arial, sans-serif';
  g.fillStyle = '#ffffff';
  g.textBaseline = 'middle';
  g.fillText(text, 24, 33);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildFieldMarkers(scene, world) {
  const shadowTex = disc('rgba(0,0,0,0.42)', 'rgba(0,0,0,0)');
  const lights = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const perPlayer = world.players.map((p) => {
    const team = world.teams[p.team].def;
    const ring = flat(new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 32), new THREE.MeshBasicMaterial({ color: team.ring, transparent: true, opacity: 0.55, depthWrite: false })));
    scene.add(ring);
    const shadows = lights.map(([lx, lz]) => {
      const s = flat(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })), 0.015);
      s.userData.dir = new THREE.Vector2(-lx, -lz).normalize();
      scene.add(s);
      return s;
    });
    return { p, ring, shadows };
  });

  const halo = flat(new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 40), new THREE.MeshBasicMaterial({ color: 0xfff15a, transparent: true, opacity: 0.95, depthWrite: false })), 0.035);
  scene.add(halo);
  const stamina = flat(new THREE.Mesh(new THREE.RingGeometry(1.02, 1.18, 48, 1, Math.PI / 2, Math.PI * 2), new THREE.MeshBasicMaterial({ color: 0x5dff8a, transparent: true, opacity: 0.95, depthWrite: false })), 0.036);
  scene.add(stamina);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 4), new THREE.MeshBasicMaterial({ color: 0xfff15a }));
  arrow.rotation.x = Math.PI;
  scene.add(arrow);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false }));
  tag.scale.set(3.2, 0.8, 1);
  tag.renderOrder = 10;
  scene.add(tag);
  const target = flat(new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 32), new THREE.MeshBasicMaterial({ color: 0x7dfcff, transparent: true, opacity: 0.9, depthWrite: false })), 0.04);
  scene.add(target);
  const aimGeo = new THREE.PlaneGeometry(1, 0.22);
  aimGeo.translate(0.5, 0, 0);
  const aim = flat(new THREE.Mesh(aimGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false })), 0.05);
  scene.add(aim);
  const pressRings = world.players.map(() => {
    const r = flat(new THREE.Mesh(new THREE.RingGeometry(0.7, 0.92, 28), new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.95, depthWrite: false })), 0.038);
    r.visible = false;
    scene.add(r);
    return r;
  });
  // Closing-down lines: from each presser to the man on the ball.
  const lineGeo = new THREE.PlaneGeometry(1, 0.2);
  lineGeo.translate(0.5, 0, 0);
  const pressLines = world.players.map(() => {
    const l = flat(new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.75, depthWrite: false })), 0.045);
    l.visible = false;
    scene.add(l);
    return l;
  });
  return { perPlayer, halo, stamina, arrow, tag, tagFor: null, target, aim, pressRings, pressLines, staminaShown: -1 };
}

export function updateFieldMarkers(m, world, time, intent) {
  for (const e of m.perPlayer) {
    const p = e.p;
    e.ring.position.set(p.x, 0.03, p.z);
    e.ring.visible = p.state !== 'dive';
    for (const s of e.shadows) {
      const d = s.userData.dir;
      s.position.set(p.x + d.x * 0.9, 0.015 + 0.0001 * p.id, p.z + d.y * 0.9);
      s.scale.set(2.3, 0.75, 1);
      s.rotation.z = -Math.atan2(d.y, d.x);
    }
  }
  const team = world.humanTeam >= 0 ? world.teams[world.humanTeam] : null;
  const c = world.controlled;
  const show = !!(team && c && world.phase !== 'fulltime' && world.phase !== 'goal' && world.phase !== 'halftime');
  m.halo.visible = m.stamina.visible = m.arrow.visible = m.tag.visible = show;
  m.target.visible = false;
  m.aim.visible = false;
  if (show) {
    const pulse = 1 + Math.sin(time * 6) * 0.06;
    m.halo.position.set(c.x, 0.035, c.z);
    m.halo.scale.set(pulse, pulse, 1);
    const frac = Math.max(0.02, c.stamina / 100);
    if (Math.abs(frac - m.staminaShown) > 0.01) {
      m.staminaShown = frac;
      m.stamina.geometry.dispose();
      m.stamina.geometry = new THREE.RingGeometry(1.02, 1.2, 48, 1, Math.PI / 2, Math.PI * 2 * frac);
      m.stamina.material.color.set(frac > 0.5 ? 0x5dff8a : frac > 0.28 ? 0xffd23f : 0xff5a4a);
    }
    m.stamina.position.set(c.x, 0.036, c.z);
    m.arrow.position.set(c.x, 2.75 + Math.sin(time * 5) * 0.12, c.z);
    m.tag.position.set(c.x, 3.45, c.z);
    if (m.tagFor !== c) {
      m.tagFor = c;
      if (m.tag.material.map) m.tag.material.map.dispose();
      m.tag.material.map = nameTag(`${c.number}  ${c.name.toUpperCase()}`, uiColor(team.def));
      m.tag.material.needsUpdate = true;
    }
    if (world.ball.owner === c && intent && intent.aim) {
      const mate = passTargetFor(world, c, intent.aim.x, intent.aim.z);
      if (mate) {
        m.target.visible = true;
        m.target.position.set(mate.x, 0.04, mate.z);
        const s = 1 + Math.sin(time * 8) * 0.1;
        m.target.scale.set(s, s, 1);
      }
      const dx = intent.aim.x - c.x, dz = intent.aim.z - c.z;
      const len = Math.min(14, Math.hypot(dx, dz));
      m.aim.visible = true;
      m.aim.position.set(world.ball.x, 0.05, world.ball.z);
      m.aim.rotation.z = -Math.atan2(dz, dx);
      m.aim.scale.set(len, 1 + (world.charge || 0) * 1.5, 1);
      m.aim.material.color.setHSL(0.15 - (world.charge || 0) * 0.15, 1, 0.6);
    }
  }
  for (let i = 0; i < world.players.length; i++) {
    const p = world.players[i];
    const r = m.pressRings[i];
    const t = world.teams[p.team];
    r.visible = t.pressers && t.pressers.has(p) && world.phase === 'play' && p !== c && (t.isHuman || world.showAllPress);
    const line = m.pressLines[i];
    const carrier = world.ball.owner;
    line.visible = r.visible && !!carrier && carrier.team !== p.team;
    if (r.visible) {
      r.position.set(p.x, 0.038, p.z);
      const s = 1 + ((time * 2 + i * 0.3) % 1) * 0.45;
      r.scale.set(s, s, 1);
      r.material.opacity = 1 - ((time * 2 + i * 0.3) % 1) * 0.6;
    }
    if (line.visible) {
      const dx = carrier.x - p.x, dz = carrier.z - p.z;
      const len = Math.max(0.1, Math.hypot(dx, dz) - 0.9);
      line.position.set(p.x, 0.045, p.z);
      line.rotation.z = -Math.atan2(dz, dx);
      line.scale.set(len, 1, 1);
    }
  }
}
