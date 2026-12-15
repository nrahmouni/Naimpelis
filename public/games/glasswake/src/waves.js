// The wave director: it spends a threat budget on the archetypes unlocked so far
// and drips them in from the glass rim, then waits for the arena to fall quiet.
// Later waves get a slightly larger budget and slightly tougher shards.

import { ENEMIES, WAVES } from './config.js';
import { rimPoint } from './utils.js';

const COST = Object.fromEntries(Object.entries(ENEMIES).map(([k, v]) => [k, v.cost]));
const WEIGHT = { shard: 3.2, mite: 2.2, splitter: 1.5, lancer: 1.4, warden: 0.8 };

export class WaveDirector {
  constructor(game) {
    this.game = game;
    this.wave = 0;
    this.budget = 0;
    this.spent = 0;
    this.spawnTimer = 0;
    this.queued = 0;
    this.totalSpawned = 0;
    this.state = 'idle';
    this.interval = WAVES.spawnInterval;
    this.scale = { hp: 1, speed: 1 };
    this.lastType = 'shard';
  }

  get unlocked() {
    const list = ['shard'];
    for (const [type, at] of Object.entries(WAVES.unlock)) {
      if (this.wave >= at) list.push(type);
    }
    return list;
  }

  begin(wave) {
    this.wave = wave;
    this.budget = Math.min(WAVES.budgetCap, WAVES.baseBudget + (wave - 1) * WAVES.budgetPerWave);
    this.spent = 0;
    this.queued = 0;
    this.totalSpawned = 0;
    this.spawnTimer = WAVES.firstSpawnDelay;
    this.interval = Math.max(WAVES.spawnIntervalFloor, WAVES.spawnInterval - wave * 0.02);
    this.state = 'spawning';
    this.scale = {
      hp: Math.min(WAVES.hpRampCap, 1 + (wave - 1) * WAVES.hpRamp),
      speed: Math.min(WAVES.speedRampCap, 1 + (wave - 1) * WAVES.speedRamp),
    };
    // A warden turns up on schedule, so wave 7 is a real change of pace.
    this.pendingWarden = wave >= WAVES.unlock.warden && wave % 2 === 1;
  }

  chooseType() {
    const pool = this.unlocked;
    const remaining = this.budget - this.spent;
    const affordable = pool.filter((t) => COST[t] <= remaining);
    if (!affordable.length) return null;
    if (this.pendingWarden && remaining >= COST.warden) {
      this.pendingWarden = false;
      this.lastType = 'warden';
      return 'warden';
    }
    // Weight against repeating the same archetype three times in a row.
    let best = null;
    let bestScore = -1;
    for (const type of affordable) {
      let w = WEIGHT[type];
      if (type === this.lastType) w *= 0.45;
      if (this.wave < 4 && type !== 'shard' && type !== 'mite') w *= 0.6;
      const score = w * (0.55 + Math.random());
      if (score > bestScore) {
        bestScore = score;
        best = type;
      }
    }
    this.lastType = best;
    return best;
  }

  update(dt) {
    if (this.state !== 'spawning') return;
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = this.interval * (0.6 + Math.random() * 0.8);

    const type = this.chooseType();
    if (!type) {
      this.state = 'clearing';
      return;
    }
    this.spent += COST[type];
    this.totalSpawned += 1;
    const player = this.game.player.pos;
    const point = rimPoint(16.2, player.x, player.y, 8.5);
    this.game.spawnEnemy(type, point.x, point.z, this.scale);
    if (this.spent >= this.budget - 0.4) {
      // The budget is spent; one last arrival may still be in flight.
      this.state = 'clearing';
    }
  }

  /** Called by the game whenever the arena is empty. */
  get cleared() {
    return this.state === 'clearing' && this.game.enemies.length === 0;
  }
}
