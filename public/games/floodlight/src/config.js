// Floodlight Derby: every tuning number in one place. Distances are metres, times seconds.
// The pitch runs along x (goal to goal) and across z (touchline to touchline); y is up.

export const STEP = 1 / 60;

export const PITCH = {
  length: 68,
  width: 42,
  halfLength: 34,
  halfWidth: 21,
  runoff: 5,
  goalWidth: 7.2,
  goalHeight: 2.44,
  goalDepth: 2.2,
  penaltyDepth: 14,
  penaltyWidth: 28,
  goalAreaDepth: 5,
  goalAreaWidth: 13,
  penaltySpot: 10,
  centreRadius: 7,
  lineWidth: 0.14,
};

export const BALL = {
  radius: 0.24,
  gravity: 19.5,
  airDrag: 0.16,
  rollFriction: 3.4,
  bounce: 0.52,
  spinCurve: 0.85,
  controlRange: 0.95,
  controlHeight: 0.9,
};

export const PLAYER = {
  radius: 0.48,
  height: 1.95,
  jogSpeed: 6.3,
  sprintSpeed: 9.0,
  accel: 26,
  turnRate: 11,
  dribbleSlow: 0.86,
  staminaMax: 100,
  sprintDrain: 15,
  recoverRate: 6.5,
  tiredBelow: 28,
  tackleRange: 1.55,
  tackleCooldown: 0.9,
  slideDistance: 3.4,
};

export const KICK = {
  passMin: 9,
  passMax: 24,
  shotMin: 17,
  shotMax: 33,
  chargeTime: 0.85,
  loftPassSpeed: 15,
  receiveLock: 0.28,
};

export const MATCH = {
  halfMinutes: 45,
  realSecondsPerHalf: 150,
  setPieceDelay: 1.15,
  goalCelebration: 3.6,
};

/** Each mentality nudges the team's block up or down the pitch and sets how many players hunt the ball. */
export const TACTICS = [
  { key: 'park', label: 'Deep Block', shift: -7, pressers: 1, width: 0.82 },
  { key: 'balanced', label: 'Balanced', shift: 0, pressers: 1, width: 1.0 },
  { key: 'press', label: 'High Press', shift: 7, pressers: 2, width: 1.08 },
];

// The formations are in formations.js.

// The clubs, their kits and their playing styles are in clubs.js.

export const COLORS = {
  grassA: '#2f8f3a',
  grassB: '#2a8235',
  runoff: '#256d2e',
  line: '#f4f8f2',
  sky: '#0b1430',
};

/**
 * How strong the computer side is, picked on the title screen. keeper: its keeper's save chance;
 * tackleRate: how often its pressers dive in; shootBias: how eager it is to shoot; pace: its
 * players' top speed. Your own keeper plays at the Pro level whatever you pick.
 */
export const DIFFICULTY = {
  rookie: { label: 'Rookie', blurb: 'Slower legs, a shaky keeper and hardly a tackle: learn the keys.', keeper: 0.8, tackleRate: 0.5, shootBias: -0.2, pace: 0.9 },
  easy: { label: 'Amateur', blurb: 'A Sunday League side: beatable, but it punishes a loose pass.', keeper: 0.96, tackleRate: 0.9, shootBias: -0.1, pace: 0.96 },
  normal: { label: 'Pro', blurb: 'A sharp keeper and a side that presses and shoots on sight.', keeper: 1.16, tackleRate: 1.5, shootBias: 0, pace: 1 },
  hard: { label: 'Legend', blurb: 'Quicker than you, tackling hard, a keeper who stops almost everything.', keeper: 1.24, tackleRate: 2.4, shootBias: 0.05, pace: 1.05 },
};
