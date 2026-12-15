// GLASSWAKE — every tuning number and colour in one place.
// The arena is a flat disc on the XZ plane; one world unit is roughly a player width.

export const ARENA = {
  radius: 16,
  wallInset: 0.35,
};

export const COLORS = {
  background: 0x05070f,
  fog: 0x070b16,
  floor: 0x0a1520,
  rim: 0x74ecff,
  playerCore: 0xfff3cf,
  playerGlow: 0xffc766,
  playerRing: 0x7ff0ff,
  bolt: 0xffe3a1,
  boltHot: 0xffb347,
  shard: 0x8f7bff,
  mite: 0x59e0b8,
  splitter: 0xff7bb0,
  lancer: 0xffd166,
  warden: 0xff5f8d,
  orb: 0xff4d7d,
  ward: 0x66d9ff,
  glass: 0x1b3b4d,
};

export const PLAYER = {
  radius: 0.55,
  accel: 105,
  maxSpeed: 12.5,
  damping: 8.5,
  maxHull: 100,
  fireDelay: 0.19,
  boltSpeed: 30,
  boltDamage: 12,
  boltLife: 2.6,
  maxBounces: 2,
  bounceGain: 0.35,
  pierce: 0,
  splitOnBounce: false,
  dashSpeed: 36,
  dashTime: 0.16,
  dashCooldown: 1.7,
  dashInvuln: 0.32,
  hitInvuln: 0.75,
  wardMax: 0,
  ward: 0,
  wardRecharge: 5,
};

// Enemy archetypes: hp and speed are multiplied by the wave's own difficulty ramp.
export const ENEMIES = {
  shard: {
    hp: 20, speed: 3.1, radius: 0.62, score: 10, cost: 1.0,
    color: COLORS.shard, shape: 'tetra', label: 'Shard',
  },
  mite: {
    hp: 8, speed: 5.6, radius: 0.32, score: 6, cost: 0.55,
    color: COLORS.mite, shape: 'octa', label: 'Mite',
  },
  splitter: {
    hp: 36, speed: 2.4, radius: 0.9, score: 22, cost: 2.0,
    color: COLORS.splitter, shape: 'icosa', label: 'Splitter',
  },
  lancer: {
    hp: 28, speed: 7.4, radius: 0.7, score: 28, cost: 1.7,
    color: COLORS.lancer, shape: 'cone', label: 'Lancer',
  },
  warden: {
    hp: 96, speed: 1.4, radius: 1.4, score: 70, cost: 4.2,
    color: COLORS.warden, shape: 'dodeca', label: 'Warden',
  },
};

// The drip of a wave: it spends a threat budget, gated by the wave number.
export const WAVES = {
  baseBudget: 4.5,
  budgetPerWave: 2.7,
  budgetCap: 40,
  spawnInterval: 0.62,
  spawnIntervalFloor: 0.22,
  firstSpawnDelay: 0.9,
  unlock: { mite: 2, splitter: 3, lancer: 5, warden: 7 },
  hpRamp: 0.055,
  hpRampCap: 1.9,
  speedRamp: 0.018,
  speedRampCap: 1.45,
};

export const SCORE = {
  comboWindow: 2.6,
  comboStep: 5,
  comboBonus: 0.5,
  comboMax: 4,
  waveClear: 25,
  surviveNoHit: 30,
};

export const UPGRADES = [
  {
    id: 'focus', name: 'FOCUS', max: 6,
    text: 'The prism cycles 18% faster.',
    apply: (p) => { p.fireDelay *= 0.82; },
  },
  {
    id: 'bright', name: 'BRIGHTSHARD', max: 6,
    text: 'Bolts strike 22% harder.',
    apply: (p) => { p.boltDamage *= 1.22; },
  },
  {
    id: 'angle', name: 'SECOND ANGLE', max: 3,
    text: '+1 ricochet, and each one bites deeper.',
    apply: (p) => { p.maxBounces += 1; p.bounceGain += 0.12; },
  },
  {
    id: 'pierce', name: 'LONG GLASS', max: 3,
    text: 'Bolts pass through 1 more shard.',
    apply: (p) => { p.pierce += 1; },
  },
  {
    id: 'speed', name: 'FEATHERDRIVE', max: 4,
    text: 'Drift 12% faster, answer 8% quicker.',
    apply: (p) => { p.maxSpeed *= 1.12; p.accel *= 1.08; },
  },
  {
    id: 'hull', name: 'HULL WEAVE', max: 4,
    text: '+30 hull, and mend 30 at once.',
    apply: (p) => { p.maxHull += 30; p.heal(30); },
  },
  {
    id: 'phase', name: 'PHASE STEP', max: 3,
    text: 'Dash recharges 22% sooner.',
    apply: (p) => { p.dashCooldown *= 0.78; },
  },
  {
    id: 'split', name: 'SPLITBEAM', max: 1,
    text: 'A bolt splits in two on its first bounce.',
    apply: (p) => { p.splitOnBounce = true; },
  },
  {
    id: 'ward', name: 'WARD', max: 2,
    text: '+25 shield that reknits after 5 quiet seconds.',
    apply: (p) => { p.wardMax += 25; p.ward = p.wardMax; },
  },
];
