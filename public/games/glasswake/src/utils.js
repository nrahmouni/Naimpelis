// Small maths helpers shared by the simulation modules, plus the seeded sort
// used when a wave would otherwise spawn the same order every run.

export const TAU = Math.PI * 2;

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const lerp = (a, b, t) => a + (b - a) * t;

/** Frame-rate independent damping: a fraction of the way there per second. */
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));

export const rand = (lo, hi) => lo + Math.random() * (hi - lo);

export const randInt = (lo, hi) => Math.floor(rand(lo, hi + 1));

export const pick = (list) => list[Math.floor(Math.random() * list.length)];

export const dist2 = (ax, az, bx, bz) => {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
};

/** Wraps an angle into (-PI, PI]. */
export function wrapAngle(a) {
  while (a <= -Math.PI) a += TAU;
  while (a > Math.PI) a -= TAU;
  return a;
}

/** A point on the arena rim, at least `margin` away from (x, z). */
export function rimPoint(radius, awayX = 0, awayZ = 0, minAway = 0) {
  for (let i = 0; i < 8; i += 1) {
    const a = Math.random() * TAU;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    if (dist2(x, z, awayX, awayZ) > minAway * minAway) return { x, z };
  }
  return { x: radius, z: 0 };
}

/** 1_250_000 -> "1,250,000" without relying on locale data. */
export function commas(n) {
  const s = String(Math.max(0, Math.round(n)));
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    if (i > 0 && (s.length - i) % 3 === 0) out += ',';
    out += s[i];
  }
  return out;
}

export function timeStamp(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
