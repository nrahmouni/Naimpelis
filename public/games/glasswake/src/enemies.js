// The shadow shards: five archetypes with their own bodies and their own way of
// closing in. Each one is a small state machine; the wave director decides which
// kinds arrive and how many.

import * as THREE from 'three';
import { ENEMIES } from './config.js';

const geometryCache = new Map();

function shapeFor(type) {
  if (geometryCache.has(type)) return geometryCache.get(type);
  const r = ENEMIES[type].radius;
  let geo;
  switch (ENEMIES[type].shape) {
    case 'tetra': geo = new THREE.TetrahedronGeometry(r * 1.25); break;
    case 'octa': geo = new THREE.OctahedronGeometry(r * 1.2); break;
    case 'icosa': geo = new THREE.IcosahedronGeometry(r * 1.1); break;
    case 'cone': geo = new THREE.ConeGeometry(r * 0.95, r * 2.6, 4); break;
    case 'dodeca': geo = new THREE.DodecahedronGeometry(r * 1.15); break;
    default: geo = new THREE.IcosahedronGeometry(r); break;
  }
  geometryCache.set(type, geo);
  return geo;
}

export class Enemy {
  constructor(type, x, z, stage, scale = { hp: 1, speed: 1 }) {
    const def = ENEMIES[type];
    this.type = type;
    this.stage = stage;
    this.x = x;
    this.z = z;
    this.vx = 0;
    this.vz = 0;
    this.radius = def.radius;
    this.maxHp = def.hp * scale.hp;
    this.hp = this.maxHp;
    this.speed = def.speed * scale.speed;
    this.score = def.score;
    this.alive = true;
    this.age = 0;
    this.state = 'approach';
    this.stateTimer = 0;
    this.orbit = Math.random() * Math.PI * 2;
    this.orbitDir = Math.random() < 0.5 ? -1 : 1;
    this.fireTimer = 1.4 + Math.random();
    this.hitFlash = 0;
    this.aimAngle = 0;
    this.spawnScale = 0;

    const geo = shapeFor(type);
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color: 0x101826,
        emissive: def.color,
        emissiveIntensity: 0.85,
        roughness: 0.35,
        metalness: 0.55,
        flatShading: true,
      }),
    );
    body.position.y = def.radius * 0.95;
    group.add(body);
    this.body = body;

    const wire = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color: def.color, wireframe: true, transparent: true,
        opacity: 0.65, depthWrite: false,
      }),
    );
    wire.position.y = body.position.y;
    wire.scale.setScalar(1.12);
    group.add(wire);
    this.wire = wire;

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: stage.glowTexture, color: def.color, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55,
    }));
    halo.scale.setScalar(def.radius * 5.5);
    halo.position.y = body.position.y;
    group.add(halo);
    this.halo = halo;

    group.position.set(x, 0, z);
    group.scale.setScalar(0.01);
    stage.world.add(group);
    this.mesh = group;
  }

  get damageScale() {
    return this.type === 'lancer' ? 1.4 : 1;
  }

  takeHit(amount) {
    this.hp -= amount;
    this.hitFlash = 1;
    if (this.hp <= 0) this.alive = false;
    this.body.material.emissiveIntensity = 3.2;
    return !this.alive;
  }

  update(dt, ctx) {
    this.age += dt;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4);
    this.body.material.emissiveIntensity = 0.85 + this.hitFlash * 3.4;
    this.wire.material.opacity = 0.45 + this.hitFlash * 0.55;

    const px = ctx.player.x;
    const pz = ctx.player.z;
    let dx = px - this.x;
    let dz = pz - this.z;
    let dist = Math.hypot(dx, dz) || 1;

    if (this.type === 'lancer') {
      this.updateLancer(dt, dx / dist, dz / dist, dist);
    } else if (this.type === 'warden') {
      this.updateWarden(dt, dx / dist, dz / dist, dist, ctx);
    } else {
      this.orbit += dt * this.orbitDir * 0.9;
      const wobble = Math.sin(this.orbit) * 0.55;
      const tx = dx / dist + (-dz / dist) * wobble;
      const tz = dz / dist + (dx / dist) * wobble;
      const len = Math.hypot(tx, tz) || 1;
      this.vx = tx / len * this.speed;
      this.vz = tz / len * this.speed;
    }

    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // Shards are spawned at the rim, so they never need to leave it.
    const distFromCentre = Math.hypot(this.x, this.z);
    const limit = 16.6 - this.radius;
    if (distFromCentre > limit) {
      this.x = (this.x / distFromCentre) * limit;
      this.z = (this.z / distFromCentre) * limit;
    }

    this.spawnScale = Math.min(1, this.spawnScale + dt * 4);
    const pop = this.spawnScale < 1 ? this.spawnScale * this.spawnScale : 1;
    this.mesh.position.set(this.x, 0, this.z);
    this.mesh.scale.setScalar(pop);
    this.body.rotation.y += dt * (this.type === 'warden' ? 0.4 : 1.6);
    this.body.rotation.x += dt * 0.7;
    this.body.position.y = ENEMIES[this.type].radius * 0.95 + Math.sin(this.age * 2.4 + this.orbit) * 0.09;
    this.wire.position.y = this.body.position.y;
    this.wire.rotation.copy(this.body.rotation);
    this.halo.material.opacity = 0.35 + this.hitFlash * 0.5 + Math.sin(this.age * 3) * 0.08;

    if (this.type === 'lancer') {
      this.mesh.rotation.y = Math.atan2(this.vx, this.vz);
      this.body.rotation.set(Math.PI * 0.5, 0, 0);
      this.body.rotation.y = 0;
      this.body.rotation.x = Math.PI * 0.5;
    }
  }

  updateLancer(dt, nx, nz, dist) {
    this.stateTimer -= dt;
    if (this.state === 'approach') {
      const want = dist > 9 ? 1 : (dist < 5 ? -0.7 : 0);
      this.vx = nx * this.speed * 0.7 * want;
      this.vz = nz * this.speed * 0.7 * want;
      if (this.stateTimer <= 0 && dist < 11) {
        this.state = 'telegraph';
        this.stateTimer = 0.62;
        this.aimAngle = Math.atan2(nx, nz);
        this.vx = 0;
        this.vz = 0;
      }
    } else if (this.state === 'telegraph') {
      this.vx *= 0.85;
      this.vz *= 0.85;
      this.body.material.emissiveIntensity = 1.6 + Math.sin(this.age * 40) * 0.9;
      if (this.stateTimer <= 0) {
        this.state = 'dash';
        this.stateTimer = 0.5;
        this.vx = Math.sin(this.aimAngle) * 25;
        this.vz = Math.cos(this.aimAngle) * 25;
      }
    } else if (this.state === 'dash') {
      if (this.stateTimer <= 0) {
        this.state = 'recover';
        this.stateTimer = 0.85;
        this.vx *= 0.2;
        this.vz *= 0.2;
      }
    } else {
      this.vx *= 0.9;
      this.vz *= 0.9;
      if (this.stateTimer <= 0) {
        this.state = 'approach';
        this.stateTimer = 0.6;
      }
    }
  }

  updateWarden(dt, nx, nz, dist, ctx) {
    const ideal = 8.5;
    const push = dist > ideal + 1 ? 1 : (dist < ideal - 1 ? -1 : 0);
    const strafe = 0.55 * this.orbitDir;
    this.vx = (nx * push - nz * strafe) * this.speed;
    this.vz = (nz * push + nx * strafe) * this.speed;
    this.fireTimer -= dt;
    if (this.fireTimer <= 0 && dist < 16 && ctx.fireOrb) {
      this.fireTimer = 2.5;
      ctx.fireOrb(this.x, this.z, nx * 8.5, nz * 8.5, 13);
      this.hitFlash = 0.6;
    }
  }

  dispose() {
    this.alive = false;
    this.stage.world.remove(this.mesh);
    this.body.material.dispose();
    this.wire.material.dispose();
    this.halo.material.dispose();
  }
}
