// Refractions: the three-card choice between waves. A card is only offered if it
// has levels left, and the pool is drawn from without repeats in one offer.

import { UPGRADES } from './config.js';

export class RefractionDeck {
  constructor() {
    this.levels = new Map();
  }

  reset() {
    this.levels.clear();
  }

  levelOf(id) {
    return this.levels.get(id) ?? 0;
  }

  /** Three distinct cards that still have room, best-effort. */
  offer(count = 3) {
    const available = UPGRADES.filter((u) => this.levelOf(u.id) < u.max);
    const pool = available.length >= count ? available : UPGRADES;
    const picked = [];
    const bag = [...pool];
    while (picked.length < count && bag.length) {
      const index = Math.floor(Math.random() * bag.length);
      picked.push(bag.splice(index, 1)[0]);
    }
    return picked;
  }

  take(card, player) {
    card.apply(player);
    this.levels.set(card.id, this.levelOf(card.id) + 1);
    return this.levelOf(card.id);
  }

  /** The levels of every card, for the pause screen's tally. */
  tally() {
    return UPGRADES
      .filter((u) => this.levelOf(u.id) > 0)
      .map((u) => ({ name: u.name, level: this.levelOf(u.id), max: u.max }));
  }
}
