// Instant replays: the last few seconds of play are kept in a ring buffer, and after a goal they
// are played back in slow motion from a side-on action camera while the match waits.
import * as THREE from 'three';
import { PITCH, STEP } from './config.js';

const KEEP = 60 * 6;
const PLAYER_FIELDS = ['x', 'z', 'vx', 'vz', 'facing', 'stride', 'sprinting', 'kickAnim', 'kickFoot', 'state', 'stateTime', 'celebrate'];

export function createReplay(world) {
  return { frames: new Array(KEEP), head: 0, count: 0, playing: false, t: 0, from: 0, length: 0, scorer: -1, ghost: makeGhost(world) };
}

function makeGhost(world) {
  const players = world.players.map((p) => ({ ...p, dive: null }));
  return {
    ...world,
    players,
    teams: world.teams,
    ball: { ...world.ball, owner: null, netHit: null },
    phase: 'replay',
    controlled: null,
    autopilot: true,
  };
}

/** Keep this step: every player's pose fields and the ball. */
export function recordFrame(replay, world) {
  const b = world.ball;
  const frame = {
    ball: [b.x, b.y, b.z, b.vx, b.vy, b.vz, b.roll, b.rollAxisX, b.rollAxisZ],
    net: b.netHit ? { ...b.netHit } : null,
    players: world.players.map((p) => {
      const o = {};
      for (const f of PLAYER_FIELDS) o[f] = p[f];
      o.dive = p.dive ? { ...p.dive } : null;
      return o;
    }),
  };
  replay.frames[replay.head] = frame;
  replay.head = (replay.head + 1) % KEEP;
  replay.count = Math.min(KEEP, replay.count + 1);
}

/** Start a slow-motion replay of the last `seconds` before now (plus a moment after). */
export function startReplay(replay, world, seconds = 3.6) {
  const frames = Math.min(replay.count, Math.round(seconds * 60));
  if (frames < 60) return false;
  replay.playing = true;
  replay.t = 0;
  replay.length = frames;
  replay.from = (replay.head - frames + KEEP) % KEEP;
  const shooter = world.lastShot && world.lastShot.player;
  replay.scorer = shooter ? world.players.indexOf(shooter) : -1;
  replay.goalSide = Math.sign(world.ball.x) || 1;
  return true;
}

/** Copy the replay frame for time t into the ghost world. */
function applyFrame(replay, index) {
  const frame = replay.frames[(replay.from + index) % KEEP];
  if (!frame) return;
  const g = replay.ghost;
  const [x, y, z, vx, vy, vz, roll, ax, az] = frame.ball;
  Object.assign(g.ball, { x, y, z, vx, vy, vz, roll, rollAxisX: ax, rollAxisZ: az, netHit: frame.net });
  frame.players.forEach((src, i) => Object.assign(g.players[i], src));
}

/**
 * Advance the replay by dt of real time (it runs at 0.45 speed); returns the ghost world to draw,
 * or null when it has finished.
 */
export function stepReplay(replay, dt) {
  if (!replay.playing) return null;
  replay.t += dt * 0.45;
  const index = Math.floor(replay.t / STEP);
  if (index >= replay.length) { replay.playing = false; return null; }
  applyFrame(replay, index);
  return replay.ghost;
}

/** Side-on to the shot: from the touchline side of the line between the shooter and the goal. */
export function replayFraming(replay) {
  const g = replay.ghost;
  const s = replay.scorer >= 0 ? g.players[replay.scorer] : g.ball;
  const gx = replay.goalSide * PITCH.halfLength;
  const mx = (s.x * 0.5 + g.ball.x * 0.5) * 0.6 + gx * 0.4;
  const mz = (s.z * 0.5 + g.ball.z * 0.5) * 0.7;
  const side = mz > 0 ? 1 : -1;
  return {
    eye: new THREE.Vector3(mx - replay.goalSide * 6, 4.2, mz + side * 15),
    focus: new THREE.Vector3(mx + replay.goalSide * 2, 1.0, mz),
    fov: 42,
  };
}

export function stopReplay(replay) {
  replay.playing = false;
}
