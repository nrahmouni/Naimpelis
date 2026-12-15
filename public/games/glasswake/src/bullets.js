// Bolts of light and the shadow orbs thrown back at the keeper. A bolt lives
// until its life runs out, its ricochets run out, or it strikes something; every
// ricochet off the glass rim makes it hit harder, which is the whole idea of the
// game. Orbs are simpler: they fly straight at where the keeper was.

import * as THREE from 'three';
import { ARENA, COLORS } from './config.js';

const BOLT_CAPACITY = 160;
const ORB_CAPACITY = 80;

export function createBolts(stage, particles) {
  const geometry = new THREE.SphereGeometry(0.15, 8, 8);
  const material = new THREE.MeshBasicMaterial({ color: COLORS.bolt });
  const items = [];

  for (let i = 0; i < BOLT_CAPACITY; i += 1) {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.set(1, 1, 4.6);
    group.add(mesh);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: stage.glowTexture, color: COLORS.boltHot, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9,
    }));
    glow.scale.setScalar(1.5);
    group.add(glow);
    group.visible = false;
    stage.world.add(group);
    items.push({
      active: false, group, mesh, glow,
      x: 0, z: 0, vx: 0, vz: 0, damage: 0, bounces: 0, maxBounces: 0,
      pierce: 0, life: 0, split: false, bounceGain: 0.35, hot: 0,
    });
  }

  let cursor = 0;

  function spawn(spec) {
    for (let i = 0; i < BOLT_CAPACITY; i += 1) {
      const b = items[(cursor + i) % BOLT_CAPACITY];
      if (b.active) continue;
      cursor = (cursor + i + 1) % BOLT_CAPACITY;
      b.active = true;
      b.x = spec.x;
      b.z = spec.z;
      b.vx = spec.vx;
      b.vz = spec.vz;
      b.damage = spec.damage;
      b.bounces = 0;
      b.maxBounces = spec.maxBounces;
      b.pierce = spec.pierce ?? 0;
      b.split = spec.split ?? false;
      b.bounceGain = spec.bounceGain ?? 0.35;
      b.life = spec.life ?? 2.6;
      b.hot = 0;
      b.group.visible = true;
      b.group.position.set(b.x, 0.72, b.z);
      b.group.rotation.y = Math.atan2(b.vx, b.vz);
      const heat = Math.min(1, b.bounces / 3);
      b.glow.material.color.setHex(COLORS.boltHot).lerp(new THREE.Color(0xff5f8d), heat);
      b.glow.scale.setScalar(1.4 + heat * 0.6);
      return b;
    }
    return null;
  }

  function retire(b, withSpark = false) {
    if (!b.active) return;
    b.active = false;
    b.group.visible = false;
    if (withSpark) {
      particles.burst(b.x, 0.75, b.z, 4, {
        color: 0xffd98a, speed: 3.5, spread: 1, life: 0.28, size: 0.32,
      });
    }
  }

  /** Returns the bounces that happened this step, for the caller's sound. */
  function update(dt, onBounce) {
    const wall = ARENA.radius - 0.25;
    for (let i = 0; i < BOLT_CAPACITY; i += 1) {
      const b = items[i];
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) {
        retire(b, true);
        continue;
      }
      b.x += b.vx * dt;
      b.z += b.vz * dt;

      const dist = Math.hypot(b.x, b.z);
      if (dist > wall) {
        const nx = -b.x / dist;
        const nz = -b.z / dist;
        const dot = b.vx * nx + b.vz * nz;
        b.vx -= 2 * dot * nx;
        b.vz -= 2 * dot * nz;
        b.x = (b.x / dist) * (wall - 0.02);
        b.z = (b.z / dist) * (wall - 0.02);
        b.bounces += 1;
        b.damage *= 1 + b.bounceGain;
        b.hot = 1;
        particles.burst(b.x, 0.72, b.z, 7, {
          color: 0x9ef4ff, speed: 4, spread: 1, life: 0.3, size: 0.34,
        });
        if (onBounce) onBounce(b);
        if (b.split && b.bounces === 1) {
          b.split = false;
          const speed = Math.hypot(b.vx, b.vz);
          const base = Math.atan2(b.vx, b.vz);
          for (const turn of [-0.5, 0.5]) {
            spawn({
              x: b.x, z: b.z,
              vx: Math.sin(base + turn) * speed,
              vz: Math.cos(base + turn) * speed,
              damage: b.damage * 0.62, maxBounces: b.maxBounces - 1,
              pierce: 0, split: false, bounceGain: b.bounceGain, life: b.life,
            });
          }
          particles.burst(b.x, 0.72, b.z, 10, {
            color: 0xfff0b8, speed: 5, spread: 1, life: 0.34, size: 0.4,
          });
        }
        if (b.bounces > b.maxBounces) {
          retire(b, true);
          continue;
        }
      }

      b.hot = Math.max(0, b.hot - dt * 3);
      b.group.position.set(b.x, 0.72, b.z);
      b.group.rotation.y = Math.atan2(b.vx, b.vz);
      const heat = Math.min(1, b.bounces / 3);
      b.mesh.scale.set(1 + b.hot * 0.4, 1 + b.hot * 0.4, 4.2 + b.hot * 2.4);
      b.glow.scale.setScalar(1.35 + heat * 0.5 + b.hot * 0.7);
    }
  }

  function clear() {
    for (const b of items) {
      b.active = false;
      b.group.visible = false;
    }
  }

  return { spawn, update, clear, items };
}

export function createOrbs(stage, particles) {
  const geometry = new THREE.SphereGeometry(0.26, 10, 10);
  const material = new THREE.MeshBasicMaterial({ color: COLORS.orb });
  const items = [];
  for (let i = 0; i < ORB_CAPACITY; i += 1) {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(geometry, material);
    group.add(mesh);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: stage.glowTexture, color: 0xff7ba6, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9,
    }));
    glow.scale.setScalar(2.1);
    group.add(glow);
    group.visible = false;
    stage.world.add(group);
    items.push({ active: false, group, glow, x: 0, z: 0, vx: 0, vz: 0, life: 0, damage: 12, r: 0.26 });
  }
  let cursor = 0;

  function spawn(x, z, vx, vz, damage = 12) {
    for (let i = 0; i < ORB_CAPACITY; i += 1) {
      const o = items[(cursor + i) % ORB_CAPACITY];
      if (o.active) continue;
      cursor = (cursor + i + 1) % ORB_CAPACITY;
      o.active = true;
      o.x = x; o.z = z; o.vx = vx; o.vz = vz; o.life = 6; o.damage = damage;
      o.group.visible = true;
      o.group.position.set(x, 0.6, z);
      return o;
    }
    return null;
  }

  function retire(o, spark = true) {
    o.active = false;
    o.group.visible = false;
    if (spark) {
      particles.burst(o.x, 0.6, o.z, 7, {
        color: 0xff4d7d, speed: 4, spread: 1, life: 0.3, size: 0.36,
      });
    }
  }

  function update(dt) {
    const wall = ARENA.radius - 0.2;
    for (const o of items) {
      if (!o.active) continue;
      o.life -= dt;
      o.x += o.vx * dt;
      o.z += o.vz * dt;
      if (o.life <= 0 || Math.hypot(o.x, o.z) > wall) {
        retire(o, true);
        continue;
      }
      o.group.position.set(o.x, 0.6 + Math.sin(o.life * 8) * 0.06, o.z);
      o.glow.scale.setScalar(2.0 + Math.sin(o.life * 12) * 0.25);
    }
  }

  function clear() {
    for (const o of items) {
      o.active = false;
      o.group.visible = false;
    }
  }

  return { spawn, update, clear, items };
}
