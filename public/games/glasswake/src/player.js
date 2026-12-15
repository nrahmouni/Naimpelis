// The keeper: the mote of light the player steers. This file owns movement,
// the dash, the hit box, hull and ward, and the small glowing craft's pose.

import * as THREE from 'three';
import { ARENA, COLORS, PLAYER } from './config.js';
import { clamp } from './utils.js';

export class Player {
  constructor(stage, particles) {
    this.stage = stage;
    this.particles = particles;
    this.stats = { ...PLAYER };
    this.pos = new THREE.Vector2(0, 4.5);
    this.vel = new THREE.Vector2();
    this.aimAngle = -Math.PI / 2;
    this.aimDir = new THREE.Vector2(0, -1);
    this.reset();

    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46, 0),
      new THREE.MeshStandardMaterial({
        color: COLORS.playerCore, emissive: 0xffcf6b, emissiveIntensity: 2.4,
        roughness: 0.2, metalness: 0.4, flatShading: true,
      }),
    );
    core.position.y = 0.78;
    group.add(core);
    this.core = core;

    const fin = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.62, 3),
      new THREE.MeshStandardMaterial({
        color: 0xfff3cf, emissive: 0xfff0c0, emissiveIntensity: 2.2,
        roughness: 0.3, metalness: 0.2,
      }),
    );
    fin.rotation.x = Math.PI / 2;
    fin.position.set(0, 0.78, 0.62);
    group.add(fin);
    this.fin = fin;

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.78, 0.025, 6, 48),
      new THREE.MeshBasicMaterial({ color: COLORS.playerRing, transparent: true, opacity: 0.85 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.78;
    group.add(ring);
    this.ring = ring;

    // A bright footprint on the glass, so the keeper never gets lost in a crowd.
    const footprint = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.92, 40),
      new THREE.MeshBasicMaterial({
        color: 0xffd27a, transparent: true, opacity: 0.55, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    footprint.rotation.x = -Math.PI / 2;
    footprint.position.y = 0.035;
    group.add(footprint);
    this.footprint = footprint;

    // The aiming sight: a short line of light running along the barrel.
    const sight = new THREE.Mesh(
      new THREE.PlaneGeometry(0.055, 3.6),
      new THREE.MeshBasicMaterial({
        color: 0xfff0c0, transparent: true, opacity: 0.22, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    sight.rotation.x = -Math.PI / 2;
    sight.position.set(0, 0.04, 2.2);
    group.add(sight);
    this.sight = sight;

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: stage.glowTexture, color: 0xffc766, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.85,
    }));
    halo.scale.setScalar(4.2);
    halo.position.y = 0.8;
    group.add(halo);
    this.halo = halo;

    const shield = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.05, 1),
      new THREE.MeshBasicMaterial({
        color: COLORS.ward, wireframe: true, transparent: true,
        opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    shield.position.y = 0.78;
    group.add(shield);
    this.shieldMesh = shield;

    this.mesh = group;
    stage.world.add(group);
    this.syncMesh(0);
  }

  reset() {
    this.stats = { ...PLAYER };
    this.hull = this.stats.maxHull;
    this.ward = this.stats.wardMax;
    this.alive = true;
    this.pos.set(0, 4.5);
    this.vel.set(0, 0);
    this.fireTimer = 0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.dashDir = new THREE.Vector2(0, -1);
    this.invuln = 0.6;
    this.sinceDamage = 99;
    this.dashGhostTimer = 0;
    if (this.mesh) {
      this.mesh.visible = true;
      this.mesh.position.set(this.pos.x, 0, this.pos.y);
    }
  }

  heal(amount) {
    this.hull = clamp(this.hull + amount, 0, this.stats.maxHull);
  }

  get dashReady() {
    return this.dashCooldown <= 0 && this.dashTimer <= 0;
  }

  get dashCharge() {
    return this.stats.dashCooldown <= 0 ? 1 : 1 - clamp(this.dashCooldown / this.stats.dashCooldown, 0, 1);
  }

  aimAt(point) {
    if (!point) return;
    const dx = point.x - this.pos.x;
    const dz = point.z - this.pos.y;
    const len = Math.hypot(dx, dz) || 1;
    this.aimDir.set(dx / len, dz / len);
    this.aimAngle = Math.atan2(this.aimDir.x, this.aimDir.y);
  }

  tryDash() {
    if (!this.dashReady) return false;
    const speed = this.vel.length();
    if (speed > 0.8) this.dashDir.copy(this.vel).normalize();
    else this.dashDir.copy(this.aimDir);
    this.dashTimer = this.stats.dashTime;
    this.dashCooldown = this.stats.dashCooldown;
    this.invuln = Math.max(this.invuln, this.stats.dashInvuln);
    this.stage.shake(0.18);
    this.particles.burst(this.pos.x, 0.8, this.pos.y, 16, {
      color: 0x9ef4ff, speed: 6, spread: 1, life: 0.45, size: 0.45, jitter: 0.3,
    });
    return true;
  }

  update(dt, input) {
    const s = this.stats;
    this.sinceDamage += dt;
    this.fireTimer -= dt;
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.invuln = Math.max(0, this.invuln - dt);

    const axis = input.axis();
    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.vel.copy(this.dashDir).multiplyScalar(s.dashSpeed);
    } else {
      this.vel.x += axis.x * s.accel * dt;
      this.vel.y += axis.z * s.accel * dt;
      const damping = Math.exp(-s.damping * dt);
      this.vel.multiplyScalar(damping);
      const magnitude = this.vel.length();
      if (magnitude > s.maxSpeed) this.vel.multiplyScalar(s.maxSpeed / magnitude);
      if (axis.x === 0 && axis.z === 0 && magnitude < 0.06) this.vel.set(0, 0);
    }

    this.pos.addScaledVector(this.vel, dt);
    const limit = ARENA.radius - 0.6;
    const distance = this.pos.length();
    if (distance > limit) {
      this.pos.multiplyScalar(limit / distance);
      this.vel.multiplyScalar(0.35);
    }

    // Hull ward reknits while the keeper stays unhurt.
    if (s.wardMax > 0 && this.sinceDamage > s.wardRecharge && this.ward < s.wardMax) {
      this.ward = Math.min(s.wardMax, this.ward + 10 * dt);
    }

    // A faint trail so movement reads even in a still frame.
    this.dashGhostTimer -= dt;
    if (this.dashGhostTimer <= 0 && this.vel.length() > 3.5) {
      this.dashGhostTimer = 0.035;
      this.particles.spawn(this.pos.x, 0.55, this.pos.y, {
        color: 0x6fd9ff, life: 0.28, size: 0.5, jitter: 0.28, vy: 0.4,
      });
    }
  }

  /** Returns true when a bolt should be fired this frame. */
  wantsFire(input) {
    if (!this.alive || this.fireTimer > 0) return false;
    if (!input.firing && !input.isDown('Space')) return false;
    this.fireTimer = this.stats.fireDelay;
    return true;
  }

  takeDamage(amount) {
    if (!this.alive || this.invuln > 0) return 0;
    this.invuln = this.stats.hitInvuln;
    this.sinceDamage = 0;
    let left = amount;
    if (this.ward > 0) {
      const absorbed = Math.min(this.ward, left);
      this.ward -= absorbed;
      left -= absorbed;
      this.particles.burst(this.pos.x, 0.9, this.pos.y, 14, {
        color: COLORS.ward, speed: 7, spread: 1, life: 0.4, size: 0.4,
      });
    }
    if (left > 0) {
      this.hull -= left;
      this.particles.burst(this.pos.x, 0.8, this.pos.y, 22, {
        color: 0xff7b57, speed: 8, spread: 1, life: 0.5, size: 0.55,
      });
    }
    this.stage.shake(0.5);
    if (this.hull <= 0) {
      this.hull = 0;
      this.alive = false;
    }
    return left + (amount - left);
  }

  syncMesh(dt) {
    this.mesh.position.set(this.pos.x, 0, this.pos.y);
    const wobble = Math.sin(performance.now() * 0.006) * 0.05;
    this.core.position.y = 0.78 + wobble;
    this.core.rotation.y += dt * 2.2;
    this.core.rotation.x += dt * 1.1;
    this.fin.rotation.z = Math.sin(performance.now() * 0.004) * 0.12;
    this.mesh.rotation.y = this.aimAngle;
    this.ring.rotation.z += dt * 1.6;
    const blink = this.invuln > 0 ? (Math.sin(performance.now() * 0.04) * 0.5 + 0.5) * 0.6 + 0.4 : 1;
    this.halo.material.opacity = 0.55 * blink;
    this.halo.scale.setScalar(4.2 + Math.sin(performance.now() * 0.005) * 0.3);
    this.footprint.scale.setScalar(1 + Math.sin(performance.now() * 0.004) * 0.06);
    this.footprint.material.opacity = 0.35 + 0.2 * blink;
    this.sight.material.opacity = 0.12 + 0.1 * blink;
    this.sight.scale.z = 1 + Math.sin(performance.now() * 0.006) * 0.05;
    const wardRatio = this.stats.wardMax > 0 ? this.ward / this.stats.wardMax : 0;
    this.shieldMesh.material.opacity = wardRatio * 0.55;
    this.shieldMesh.rotation.y += dt * 0.8;
    this.shieldMesh.rotation.x += dt * 0.3;
    this.shieldMesh.visible = wardRatio > 0.01;
    if (this.invuln > 0 && this.alive) {
      this.mesh.visible = Math.sin(performance.now() * 0.03) > -0.55;
    } else {
      this.mesh.visible = this.alive;
    }
  }
}
