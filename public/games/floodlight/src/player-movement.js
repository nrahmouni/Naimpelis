// How a footballer moves: acceleration toward a wanted velocity, sprinting (paid for in
// stamina.js), and the short special moves (tackle lunge, slide, stumble, dive).
import { canSprint, tiredPace, updateStamina } from './stamina.js';
import { PITCH, PLAYER } from './config.js';
import { angleDelta, clamp } from './pitch-math.js';

export function createPlayer(teamIndex, slotIndex, slot, name, number) {
  return {
    id: teamIndex * 10 + slotIndex,
    team: teamIndex,
    slot: slotIndex,
    role: slot.role,
    isKeeper: slot.role === 'GK',
    name,
    number,
    x: 0, z: 0, vx: 0, vz: 0,
    facing: 0,
    stamina: PLAYER.staminaMax,
    pace: 1,
    sprinting: false,
    wantX: 0, wantZ: 0,
    wantSprint: false,
    moveMode: 'target',
    inputX: 0, inputZ: 0,
    state: 'run',
    stateTime: 0,
    dive: null,
    kickAnim: 0,
    kickFoot: 1,
    tackleCooldown: 0,
    stumble: 0,
    stride: 0,
    pressTimer: 0,
    runTimer: 0,
    runX: 0, runZ: 0,
    decisionTimer: 0,
    holdTimer: 0,
    celebrate: 0,
    stats: { goals: 0, shots: 0, passes: 0, passesDone: 0, tackles: 0, saves: 0, touches: 0 },
  };
}

export const playerSpeed = (p) => Math.hypot(p.vx, p.vz);

/** How long each acrobatic move keeps a player off his feet, in seconds. */
export const ACROBATICS = { bicycle: 1.15, volley: 0.5, header: 0.8 };

/** Top speed right now: sprint or jog, slower with the ball, slower when tired, scaled by the difficulty's pace. */
export function topSpeed(p, hasBall) {
  const tired = tiredPace(p);
  const base = p.sprinting ? PLAYER.sprintSpeed : PLAYER.jogSpeed;
  return base * tired * (hasBall ? PLAYER.dribbleSlow : 1) * (p.isKeeper ? 0.92 : 1) * p.pace;
}

/** Head for (x, z), easing off as it arrives so players settle instead of jittering. */
export function steerTo(p, x, z, sprint = false) {
  p.moveMode = 'target';
  p.wantX = x; p.wantZ = z;
  p.wantSprint = sprint;
}

/** Drive by a direction (the human's keys), each axis -1..1. */
export function steerBy(p, ix, iz, sprint) {
  p.moveMode = 'input';
  p.inputX = ix; p.inputZ = iz;
  p.wantSprint = sprint;
}

export function updatePlayerMovement(p, dt, hasBall) {
  p.stateTime += dt;
  if (p.tackleCooldown > 0) p.tackleCooldown -= dt;
  if (p.kickAnim > 0) p.kickAnim = Math.max(0, p.kickAnim - dt * 3.2);
  if (p.celebrate > 0) p.celebrate -= dt;
  if (p.skillCooldown > 0) p.skillCooldown -= dt;

  // Acrobatics: the body is committed in the air, then back on its feet.
  const airborne = ACROBATICS[p.state];
  if (airborne) {
    p.vx *= 1 - 3 * dt; p.vz *= 1 - 3 * dt;
    p.x += p.vx * dt; p.z += p.vz * dt;
    if (p.stateTime > airborne) { p.state = 'run'; p.stateTime = 0; }
    keepOnPitch(p);
    return;
  }
  // Skill moves keep the player running; they only last a moment.
  if ((p.state === 'roulette' && p.stateTime > 0.5) || (p.state === 'flick' && p.stateTime > 0.3)) {
    p.state = 'run'; p.stateTime = 0;
  }

  if (p.state === 'slide' || p.state === 'lunge') {
    const decay = p.state === 'slide' ? 2.6 : 5;
    p.vx *= 1 - decay * dt; p.vz *= 1 - decay * dt;
    p.x += p.vx * dt; p.z += p.vz * dt;
    if (p.stateTime > (p.state === 'slide' ? 0.75 : 0.32)) { p.state = 'run'; p.stateTime = 0; }
    keepOnPitch(p);
    return;
  }
  if (p.state === 'stumble') {
    p.vx *= 1 - 6 * dt; p.vz *= 1 - 6 * dt;
    p.x += p.vx * dt; p.z += p.vz * dt;
    if (p.stateTime > 0.55) { p.state = 'run'; p.stateTime = 0; }
    keepOnPitch(p);
    return;
  }
  if (p.state === 'dive') {
    const d = p.dive;
    const k = clamp(p.stateTime / d.duration, 0, 1);
    p.x = d.fromX + (d.toX - d.fromX) * Math.sin(k * Math.PI / 2);
    p.z = d.fromZ + (d.toZ - d.fromZ) * Math.sin(k * Math.PI / 2);
    p.vx = 0; p.vz = 0;
    if (p.stateTime > d.duration + 0.55) { p.state = 'run'; p.stateTime = 0; p.dive = null; }
    return;
  }

  let wx, wz;
  const limit = topSpeed(p, hasBall);
  if (p.moveMode === 'input') {
    const len = Math.hypot(p.inputX, p.inputZ);
    const s = len > 1 ? 1 / len : 1;
    wx = p.inputX * s * limit; wz = p.inputZ * s * limit;
  } else {
    const dx = p.wantX - p.x, dz = p.wantZ - p.z;
    const d = Math.hypot(dx, dz);
    const arrive = d < 0.35 ? 0 : Math.min(limit, d * 2.2);
    wx = d > 0 ? (dx / d) * arrive : 0;
    wz = d > 0 ? (dz / d) * arrive : 0;
  }
  const moving = Math.hypot(wx, wz) > 0.3;
  p.sprinting = p.wantSprint && moving && canSprint(p);
  const ax = wx - p.vx, az = wz - p.vz;
  const a = Math.hypot(ax, az);
  const maxA = PLAYER.accel * dt * (hasBall ? 0.85 : 1);
  if (a > maxA) { p.vx += (ax / a) * maxA; p.vz += (az / a) * maxA; } else { p.vx = wx; p.vz = wz; }
  p.x += p.vx * dt; p.z += p.vz * dt;

  const speed = playerSpeed(p);
  if (speed > 0.4) {
    const target = Math.atan2(p.vz, p.vx);
    p.facing += angleDelta(p.facing, target) * Math.min(1, PLAYER.turnRate * dt);
  }
  // Stride cycle for the legs: longer strides as the pace rises, about one stride cycle a second
  // at a walk and 2.3 at a full sprint, as a footballer runs (the renderer swings the legs on it).
  p.stride += (2 * speed * dt) / (1.4 + speed * 0.28);
  updateStamina(p, dt, speed);
  keepOnPitch(p);
}

/** Turn to look at a point without moving (set pieces, the keeper watching the ball). */
export function faceToward(p, x, z, dt, rate = 8) {
  const target = Math.atan2(z - p.z, x - p.x);
  p.facing += angleDelta(p.facing, target) * Math.min(1, rate * dt);
}

function keepOnPitch(p) {
  const mx = PITCH.halfLength + 2.5;
  const mz = PITCH.halfWidth + 2.5;
  p.x = clamp(p.x, -mx, mx);
  p.z = clamp(p.z, -mz, mz);
}

/** Push apart any two players who overlap, so bodies never pass through each other. */
export function separatePlayers(players) {
  const min = 0.9;
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i], b = players[j];
      if (a.state === 'dive' || b.state === 'dive') continue;
      const dx = b.x - a.x, dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d > 0 && d < min) {
        const push = (min - d) / 2;
        a.x -= (dx / d) * push; a.z -= (dz / d) * push;
        b.x += (dx / d) * push; b.z += (dz / d) * push;
      }
    }
  }
}
