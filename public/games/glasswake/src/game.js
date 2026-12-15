// The run: state machine, collision, scoring, and the hand-off between waves.
// Everything else (stage, player, bolts, shards, waves, cards) is a part this
// file drives in a fixed order: input -> player -> waves -> shards -> bullets ->
// contacts -> score -> HUD.

import * as THREE from 'three';
import { COLORS, SCORE } from './config.js';
import { Player } from './player.js';
import { Enemy } from './enemies.js';
import { createBolts, createOrbs } from './bullets.js';
import { WaveDirector } from './waves.js';
import { RefractionDeck } from './upgrades.js';
import { clamp } from './utils.js';

const BEST_KEY = 'glasswake.best.v1';

const CONTACT_DAMAGE = {
  shard: 11, mite: 7, splitter: 15, lancer: 22, warden: 18,
};

export class Game {
  constructor({ stage, hud, input, audio, particles }) {
    this.stage = stage;
    this.hud = hud;
    this.input = input;
    this.audio = audio;
    this.particles = particles;

    this.player = new Player(stage, particles);
    this.bolts = createBolts(stage, particles);
    this.orbs = createOrbs(stage, particles);
    this.waves = new WaveDirector(this);
    this.deck = new RefractionDeck();
    this.enemies = [];
    this.ambient = [];

    this.state = 'title';
    this.score = 0;
    this.best = 0;
    this.bestWave = 0;
    this.kills = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.wave = 0;
    this.waveDamage = 0;
    this.waveTotal = 0;
    this.cards = [];
    this.interWaveTimer = 0;
    this.deathTimer = 0;
    this.elapsed = 0;
    this.timeScale = 1;
    this.loadBest();

    this.tmpAim = new THREE.Vector3();
    this.tmpPop = new THREE.Vector3();
    this.buildAmbient();
    this.hud.showTitle(this.best, this.bestWave);
    this.hud.announce('GLASSWAKE. Press Enter to begin.');
  }

  get multiplier() {
    return Math.min(SCORE.comboMax, 1 + Math.floor(this.combo / SCORE.comboStep) * SCORE.comboBonus);
  }

  loadBest() {
    try {
      const raw = window.localStorage.getItem(BEST_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      this.best = Number(parsed.score) || 0;
      this.bestWave = Number(parsed.wave) || 0;
    } catch {
      this.best = 0;
      this.bestWave = 0;
    }
  }

  saveBest() {
    try {
      window.localStorage.setItem(BEST_KEY, JSON.stringify({ score: this.best, wave: this.bestWave }));
    } catch {
      /* a private window with no storage still plays fine */
    }
  }

  /** A slow ring of idle shards, so the title screen is a living scene. */
  buildAmbient() {
    const kinds = ['shard', 'splitter', 'shard', 'mite', 'warden', 'shard', 'mite'];
    kinds.forEach((kind, i) => {
      const angle = (i / kinds.length) * Math.PI * 2 + 0.3;
      const radius = 9 + (i % 3) * 2.2;
      const enemy = new Enemy(kind, Math.cos(angle) * radius, Math.sin(angle) * radius, this.stage, { hp: 1, speed: 1 });
      enemy.ambient = true;
      enemy.orbit = angle;
      enemy.orbitRadius = radius;
      enemy.orbitSpeed = 0.06 + (i % 4) * 0.012;
      enemy.spawnScale = 1;
      if (enemy.type === 'warden') enemy.fireTimer = 1e9;
      this.ambient.push(enemy);
      this.enemies.push(enemy);
    });
    this.player.mesh.visible = true;
  }

  clearAmbient() {
    for (const enemy of this.ambient) {
      enemy.dispose();
      const index = this.enemies.indexOf(enemy);
      if (index >= 0) this.enemies.splice(index, 1);
    }
    this.ambient.length = 0;
  }

  startRun() {
    this.audio.unlock();
    this.clearAmbient();
    for (const enemy of this.enemies) enemy.dispose();
    this.enemies.length = 0;
    this.bolts.clear();
    this.orbs.clear();
    this.particles.clear();
    this.player.reset();
    this.deck.reset();

    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.wave = 0;
    this.waveDamage = 0;
    this.bestAtStart = this.best;
    this.interWaveTimer = 0;
    this.deathTimer = 0;
    this.timeScale = 1;
    this.state = 'playing';
    this.hud.setScreen(null);
    this.hud.announce('The dome wakes. Wave one.');
    this.beginWave(1);
  }

  beginWave(wave) {
    this.wave = wave;
    this.waveDamage = 0;
    this.waveTotal = 0;
    this.waveClearPending = false;
    this.waves.begin(wave);
    this.hud.banner(`WAVE ${String(wave).padStart(2, '0')}`, wave === 1 ? 'HOLD THE DOME' : 'THE SHARDS RETURN', 1.7);
    this.audio.waveStart();
    if (wave > this.bestWave) {
      this.bestWave = wave;
      this.saveBest();
    }
  }

  spawnEnemy(type, x, z, scale) {
    const enemy = new Enemy(type, x, z, this.stage, scale);
    this.enemies.push(enemy);
    this.waveTotal = Math.max(this.waveTotal, this.waves.totalSpawned);
    this.particles.burst(x, 0.7, z, 9, {
      color: COLORS[type] ?? 0xffffff, speed: 3, spread: 1, life: 0.4, size: 0.4,
    });
    return enemy;
  }

  addScore(base) {
    const gained = Math.round(base * this.multiplier);
    this.score += gained;
    if (this.score > this.best) {
      this.best = this.score;
      this.saveBest();
    }
    return gained;
  }

  registerKill(enemy) {
    this.kills += 1;
    this.combo += 1;
    this.comboTimer = SCORE.comboWindow;
    const points = this.addScore(enemy.score);
    const radius = enemy.radius;
    this.tmpPop.set(enemy.x, 1.1, enemy.z).project(this.stage.camera);
    this.hud.pop(
      (this.tmpPop.x * 0.5 + 0.5) * window.innerWidth,
      (-this.tmpPop.y * 0.5 + 0.5) * window.innerHeight,
      `+${points}`,
      this.multiplier > 1.5,
    );
    this.particles.burst(enemy.x, 0.7, enemy.z, 12 + Math.round(radius * 14), {
      color: enemy.body.material.emissive.getHex(),
      speed: 5 + radius * 2.5,
      spread: 1,
      life: 0.55,
      size: 0.42 + radius * 0.22,
      gravity: -1.5,
    });
    this.particles.burst(enemy.x, 0.7, enemy.z, 4, {
      color: 0xffffff, speed: 2, spread: 1, life: 0.3, size: 0.7,
    });
    this.stage.shake(0.12 + radius * 0.06);
    this.audio.kill();

    if (enemy.type === 'splitter') {
      for (let i = 0; i < 2; i += 1) {
        const angle = (i / 2) * Math.PI * 2 + Math.random();
        const child = this.spawnEnemy('shard', enemy.x + Math.cos(angle) * 1.1, enemy.z + Math.sin(angle) * 1.1, this.waves.scale);
        child.spawnScale = 0.4;
      }
    }
    if (points > 0 && radius > 1) {
      this.hud.announce(`Warden broken. ${this.combo} in a row.`);
    }
  }

  removeEnemy(enemy) {
    const index = this.enemies.indexOf(enemy);
    if (index >= 0) this.enemies.splice(index, 1);
    enemy.dispose();
  }

  hurtPlayer(amount) {
    if (this.state !== 'playing') return;
    const before = this.player.hull + this.player.ward;
    this.player.takeDamage(amount);
    const lost = before - (this.player.hull + this.player.ward);
    if (lost <= 0) return;
    this.waveDamage += lost;
    this.combo = 0;
    this.comboTimer = 0;
    this.audio.hurt();
    this.hud.flash('hit');
    this.hud.announce(`Hull hit. ${Math.ceil(this.player.hull)} left.`);
    if (!this.player.alive) this.beginDeath();
  }

  beginDeath() {
    this.state = 'dying';
    this.deathTimer = 1.35;
    this.timeScale = 0.35;
    this.particles.burst(this.player.pos.x, 0.9, this.player.pos.y, 90, {
      color: 0xffd27a, speed: 12, spread: 1, life: 1.1, size: 0.75, gravity: 3,
    });
    this.particles.burst(this.player.pos.x, 0.9, this.player.pos.y, 40, {
      color: 0xff6b8a, speed: 7, spread: 1, life: 1.4, size: 0.9, gravity: 2,
    });
    this.stage.shake(1.3);
    this.player.mesh.visible = false;
    this.audio.gameOver();
  }

  finishRun() {
    this.state = 'dead';
    this.timeScale = 1;
    const isBest = this.score > (this.bestAtStart ?? 0) && this.score > 0;
    if (this.score > this.best) this.best = this.score;
    this.saveBest();
    this.hud.showDead({
      score: this.score,
      wave: Math.max(1, this.wave),
      kills: this.kills,
      best: this.best,
      isBest,
    });
    this.hud.announce(`Run over. Score ${this.score}. Press R to rise again.`);
  }

  toTitle() {
    this.state = 'title';
    this.timeScale = 1;
    this.bolts.clear();
    this.orbs.clear();
    for (const enemy of this.enemies) enemy.dispose();
    this.enemies.length = 0;
    this.ambient.length = 0;
    this.player.reset();
    this.buildAmbient();
    this.hud.showTitle(this.best, this.bestWave);
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.hud.showPause(this.deck.tally());
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.hud.setScreen(null);
  }

  toggleMute() {
    const muted = this.audio.toggleMute();
    this.hud.announce(muted ? 'Sound muted.' : 'Sound on.');
  }

  pickCard(index) {
    if (this.state !== 'upgrade') return;
    const card = this.cards[index];
    if (!card) return;
    const level = this.deck.take(card, this.player);
    this.audio.upgrade();
    this.hud.banner(card.name, `REFRACTION ${level} OF ${card.max}`, 1.5);
    this.particles.burst(this.player.pos.x, 0.8, this.player.pos.y, 26, {
      color: 0xffd27a, speed: 6, spread: 1, life: 0.7, size: 0.5,
    });
    this.state = 'playing';
    this.hud.setScreen(null);
    this.beginWave(this.wave + 1);
  }

  openRefraction() {
    this.state = 'upgrade';
    this.cards = this.deck.offer(3);
    if (!this.cards.length) {
      this.player.heal(30);
      this.hud.banner('MENDED', 'EVERY REFRACTION IS MASTERED', 1.6);
      this.state = 'playing';
      this.beginWave(this.wave + 1);
      return;
    }
    this.audio.waveClear();
    this.hud.showUpgrade(this.cards, this.deck.levels, this.wave);
  }

  handleKeys() {
    const input = this.input;
    if (input.consume('KeyM')) this.toggleMute();

    if (this.state === 'title') {
      if (input.consume('Enter') || input.consume('Space')) this.startRun();
      return;
    }
    if (this.state === 'playing') {
      if (input.consume('Escape')) this.pause();
      if (input.consume('ShiftLeft') || input.consume('ShiftRight')) {
        if (this.player.tryDash()) this.audio.dash();
      }
      return;
    }
    if (this.state === 'paused') {
      if (input.consume('Escape')) this.resume();
      if (input.consume('KeyR')) this.startRun();
      return;
    }
    if (this.state === 'upgrade') {
      if (input.consume('Digit1')) this.pickCard(0);
      else if (input.consume('Digit2')) this.pickCard(1);
      else if (input.consume('Digit3')) this.pickCard(2);
      return;
    }
    if (this.state === 'dead') {
      if (input.consume('KeyR') || input.consume('Enter') || input.consume('Space')) this.startRun();
      else if (input.consume('Escape')) this.toTitle();
    }
  }

  updateAim() {
    if(this.input.assisted){
      let best=null, dist=Infinity;
      for(const enemy of this.enemies){if(!enemy.alive||enemy.ambient)continue;const d=(enemy.x-this.player.pos.x)**2+(enemy.z-this.player.pos.y)**2;if(d<dist){dist=d;best=enemy;}}
      if(best)this.player.aimAt({x:best.x,z:best.z});
      return;
    }
    const point = this.stage.worldPoint(this.input.aim.x, this.input.aim.y);
    if (point) this.player.aimAt(point);
  }

  fireBolt() {
    const s = this.player.stats;
    const dir = this.player.aimDir;
    const spread = 0.018;
    const angle = Math.atan2(dir.x, dir.y) + (Math.random() - 0.5) * spread;
    const x = this.player.pos.x + Math.sin(angle) * 0.85;
    const z = this.player.pos.y + Math.cos(angle) * 0.85;
    this.bolts.spawn({
      x, z,
      vx: Math.sin(angle) * s.boltSpeed,
      vz: Math.cos(angle) * s.boltSpeed,
      damage: s.boltDamage,
      maxBounces: s.maxBounces,
      pierce: s.pierce,
      split: s.splitOnBounce,
      bounceGain: s.bounceGain,
      life: s.boltLife,
    });
    this.particles.burst(x, 0.72, z, 3, {
      color: 0xfff0b8, speed: 3.4, spread: 1, life: 0.16, size: 0.4,
    });
    this.player.vel.x -= dir.x * 0.55;
    this.player.vel.y -= dir.y * 0.55;
    this.stage.shake(0.035);
    this.audio.shoot();
  }

  simulateAmbient(dt) {
    for (const enemy of this.ambient) {
      enemy.orbit += dt * enemy.orbitSpeed;
      enemy.x = Math.cos(enemy.orbit) * enemy.orbitRadius;
      enemy.z = Math.sin(enemy.orbit) * enemy.orbitRadius;
      enemy.age += dt;
      enemy.mesh.position.set(enemy.x, 0, enemy.z);
      enemy.body.rotation.y += dt * 0.8;
      enemy.body.rotation.x += dt * 0.4;
      enemy.body.position.y = 0.9 + Math.sin(enemy.age * 1.5 + enemy.orbit) * 0.12;
      enemy.wire.rotation.copy(enemy.body.rotation);
      enemy.wire.position.y = enemy.body.position.y;
      enemy.wire.material.opacity = 0.35 + Math.sin(enemy.age * 2) * 0.12;
    }
    this.player.syncMesh(dt);
    // The keeper turns slowly on the title screen, showing off the craft.
    if (this.state === 'title') this.player.mesh.rotation.y += dt * 0.35;
  }

  update(dt) {
    const scaled = dt * this.timeScale;
    this.elapsed += scaled;
    this.handleKeys();

    if (this.state === 'title') {
      this.simulateAmbient(dt);
      this.hud.reticle(this.input.pointerX, this.input.pointerY, false);
      return;
    }
    if (this.state === 'paused') {
      this.hud.reticle(this.input.pointerX, this.input.pointerY, false);
      return;
    }
    if (this.state === 'upgrade') {
      this.hud.reticle(this.input.pointerX, this.input.pointerY, false);
      this.player.syncMesh(dt);
      this.updateParticlesOnly(dt);
      return;
    }
    if (this.state === 'dead') {
      this.hud.reticle(this.input.pointerX, this.input.pointerY, false);
      this.updateParticlesOnly(dt);
      for (const enemy of this.enemies) enemy.update(dt, this.enemyContext());
      return;
    }

    // 'playing' and 'dying' both run the world; only the keeper's input stops.
    this.updateAim();
    if (this.state === 'playing') {
      this.player.update(scaled, this.input);
      if (this.player.wantsFire(this.input)) this.fireBolt();
    } else {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) {
        this.finishRun();
        return;
      }
    }
    this.player.syncMesh(scaled);

    this.waves.update(scaled);
    const ctx = this.enemyContext();
    for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
      const enemy = this.enemies[i];
      enemy.update(scaled, ctx);
      if (enemy.ambient) continue;
      // Contact with the keeper.
      const dx = enemy.x - this.player.pos.x;
      const dz = enemy.z - this.player.pos.y;
      const reach = enemy.radius + this.player.stats.radius;
      if (dx * dx + dz * dz < reach * reach && this.player.alive) {
        this.hurtPlayer(CONTACT_DAMAGE[enemy.type] ?? 10);
        const len = Math.hypot(dx, dz) || 1;
        enemy.x += (dx / len) * 0.9;
        enemy.z += (dz / len) * 0.9;
        this.player.vel.x -= (dx / len) * 5;
        this.player.vel.y -= (dz / len) * 5;
      }
    }

    this.bolts.update(scaled, () => this.audio.bounce());
    this.orbs.update(scaled);
    this.resolveBoltHits();
    this.resolveOrbHits();

    if (this.comboTimer > 0) {
      this.comboTimer -= scaled;
      if (this.comboTimer <= 0) {
        this.combo = 0;
      }
    }

    this.updateParticlesOnly(scaled);

    if (this.state === 'playing' && !this.waveClearPending && this.waves.cleared) {
      this.waveClearPending = true;
      const bonus = 20 + this.wave * 12 + (this.waveDamage === 0 ? SCORE.surviveNoHit : 0);
      this.addScore(bonus);
      this.hud.banner('WAVE CLEAR', `+${bonus} · ${this.waveDamage === 0 ? 'UNTOUCHED' : 'HOLD THE LINE'}`, 1.6);
      this.interWaveTimer = 1.35;
    }
    if (this.interWaveTimer > 0) {
      this.interWaveTimer -= dt;
      if (this.interWaveTimer <= 0) {
        this.interWaveTimer = 0;
        this.openRefraction();
      }
    }

    this.hud.reticle(this.input.pointerX, this.input.pointerY, this.state === 'playing');
    this.hud.update({
      hull: this.player.hull,
      maxHull: this.player.stats.maxHull,
      ward: this.player.ward,
      wardMax: this.player.stats.wardMax,
      dash: this.player.dashCharge,
      wave: Math.max(1, this.wave),
      remaining: this.enemies.filter((e) => !e.ambient).length,
      total: Math.max(this.waveTotal, 1),
      score: this.score,
      best: Math.max(this.best, this.score),
      multiplier: this.multiplier,
      comboTimer: Math.max(0, this.comboTimer),
      comboWindow: SCORE.comboWindow,
    });
  }

  updateParticlesOnly(dt) {
    this.particles.update(dt);
  }

  enemyContext() {
    return {
      player: this.player.pos,
      fireOrb: (x, z, vx, vz, damage) => {
        this.orbs.spawn(x, z, vx, vz, damage);
        this.particles.burst(x, 0.6, z, 5, {
          color: COLORS.orb, speed: 3, spread: 1, life: 0.3, size: 0.35,
        });
      },
    };
  }

  resolveBoltHits() {
    for (const bolt of this.bolts.items) {
      if (!bolt.active) continue;
      for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
        const enemy = this.enemies[i];
        if (enemy.ambient || !enemy.alive) continue;
        const dx = enemy.x - bolt.x;
        const dz = enemy.z - bolt.z;
        const reach = enemy.radius + 0.3;
        if (dx * dx + dz * dz > reach * reach) continue;

        enemy.takeHit(bolt.damage);
        this.particles.burst(bolt.x, 0.75, bolt.z, 6, {
          color: 0xffffff, speed: 5, spread: 1, life: 0.24, size: 0.36,
        });
        this.audio.hit();
        this.stage.shake(0.05);
        if (!enemy.alive) {
          this.registerKill(enemy);
          this.removeEnemy(enemy);
        }
        if (bolt.pierce > 0) {
          bolt.pierce -= 1;
        } else {
          bolt.active = false;
          bolt.group.visible = false;
          break;
        }
      }
    }
  }

  resolveOrbHits() {
    for (const orb of this.orbs.items) {
      if (!orb.active) continue;
      const dx = orb.x - this.player.pos.x;
      const dz = orb.z - this.player.pos.y;
      const reach = this.player.stats.radius + orb.r;
      if (dx * dx + dz * dz < reach * reach) {
        this.hurtPlayer(orb.damage);
        orb.active = false;
        orb.group.visible = false;
        this.particles.burst(orb.x, 0.6, orb.z, 12, {
          color: COLORS.orb, speed: 6, spread: 1, life: 0.4, size: 0.4,
        });
      }
    }
  }
}
