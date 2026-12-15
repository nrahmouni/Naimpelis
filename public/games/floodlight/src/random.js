// A small seeded random source (mulberry32), so a seed always plays the same match and the
// ?shot= scenes always land on the same frame.

export function createRandom(seed) {
  let state = (seed >>> 0) || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + (max - min) * next(),
    chance: (p) => next() < p,
    pick: (list) => list[Math.floor(next() * list.length)],
    /** Roughly normal, mean 0, spread about 1. */
    wobble: () => (next() + next() + next() - 1.5) * 1.15,
  };
}
