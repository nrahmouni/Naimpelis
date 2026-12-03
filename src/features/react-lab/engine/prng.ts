/**
 * Deterministic Pseudo-Random Number Generator (Mulberry32)
 * Ensures reproducible variant generation across reloads and runs without external seeds.
 */
export interface PRNG {
  next(): number;
  nextInt(min: number, max: number): number;
  pickOne<T>(items: readonly T[]): T;
  shuffle<T>(items: readonly T[]): T[];
}

export function hashStringToSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

export function createPrng(initialSeed: number): PRNG {
  let s = (initialSeed >>> 0) || 1337;

  const next = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const nextInt = (min: number, max: number): number => {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    return Math.floor(next() * (hi - lo + 1)) + lo;
  };

  const pickOne = <T>(items: readonly T[]): T => {
    if (items.length === 0) throw new Error('Cannot pick from empty array');
    const idx = Math.floor(next() * items.length);
    return items[idx]!;
  };

  const shuffle = <T>(items: readonly T[]): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      const temp = copy[i]!;
      copy[i] = copy[j]!;
      copy[j] = temp;
    }
    return copy;
  };

  return { next, nextInt, pickOne, shuffle };
}
