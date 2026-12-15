// Possession: who controls a loose ball (the first touch, a keeper's hands, a parry), the dribble
// that keeps the ball at the carrier's feet, and the low-level kick that every pass, shot and
// flick in passing.js, shooting.js and skill-moves.js goes through.
import { BALL, KICK } from './config.js';
import { inOwnPenaltyArea } from './pitch-math.js';
import { spinTheBall } from './ball-physics.js';

/** Give the ball to a player: it now moves with their dribble. */
export function takePossession(world, p) {
  const ball = world.ball;
  if (ball.owner === p) return;
  const prev = ball.lastTouch;
  ball.owner = p;
  ball.intended = null;
  ball.spin = 0;
  ball.inNet = false;
  p.stats.touches += 1;
  if (prev && prev !== p && world.pendingPass && world.pendingPass.from === prev) {
    if (prev.team === p.team) {
      prev.stats.passesDone += 1;
      world.pendingAssist = prev;
    }
    world.pendingPass = null;
  }
  if (prev && prev.team !== p.team) world.pendingAssist = null;
  if (world.pendingPass && world.pendingPass.from.team !== p.team) world.pendingPass = null;
  ball.lastTouch = p;
  world.emit('touch', { player: p });
}

/** Who, if anyone, controls a free ball this step: the closest player close enough to trap it. */
export function resolveLooseBall(world) {
  const ball = world.ball;
  if (ball.owner || ball.inNet || world.phase !== 'play') return;
  const speed = Math.hypot(ball.vx, ball.vz);
  let best = null;
  let bestD = Infinity;
  for (const p of world.players) {
    if (p.state === 'stumble' || p.blind > 0) continue;
    if (ball.kickLock > 0 && ball.lockedKicker === p) continue;
    const d = Math.hypot(ball.x - p.x, ball.z - p.z);
    const hands = p.isKeeper && inOwnPenaltyArea(world.teams[p.team].dir, p.x, p.z);
    const keeperReach = hands && p.state === 'dive';
    const range = BALL.controlRange + (keeperReach ? 1.0 : hands ? 0.3 : 0) + (p.state === 'slide' ? 0.45 : 0);
    const height = hands ? 2.6 : BALL.controlHeight + (ball.intended === p ? 0.35 : 0);
    if (d > range || ball.y > height) continue;
    // A hard shot runs past an outfield player unless it was meant for them.
    if (!p.isKeeper && speed > 21 && ball.intended !== p && ball.y > 0.5) continue;
    if (d < bestD) { bestD = d; best = p; }
  }
  if (!best) return;
  if (best.state === 'slide') {
    // A slide pokes the ball away rather than winning it cleanly.
    knockLoose(world, best, Math.cos(best.facing), Math.sin(best.facing), 7.5);
    best.stats.tackles += 1;
    world.emit('tackle', { player: best, slide: true });
    return;
  }
  const fromRival = ball.lastTouch && ball.lastTouch.team !== best.team;
  if (best.isKeeper && fromRival && speed > 12) {
    const team = world.teams[best.team];
    best.stats.saves += 1;
    team.stats.saves += 1;
    if (world.lastShot && world.lastShot.team !== best.team) world.lastShot.saved = true;
    if (speed > 19 && world.rng.chance(0.55)) {
      // Too hot to hold: palm it away, wide of the post.
      const side = Math.sign(ball.z) || (world.rng.chance(0.5) ? 1 : -1);
      // Round the post for a corner, or back out into the box for a scramble.
      if (world.rng.chance(0.55)) knockLoose(world, best, -team.dir * 0.45, side, speed * 0.42);
      else knockLoose(world, best, team.dir * 0.7, side * 0.8, speed * 0.36);
      ball.vy = 3.5;
      ball.kickLock = 0.35; ball.lockedKicker = best;
      world.emit('save', { player: best, parried: true });
      return;
    }
    takePossession(world, best);
    world.emit('save', { player: best, parried: false });
    return;
  }
  takePossession(world, best);
}

/** Keep the ball at the carrier's feet, a little ahead in the direction they face. */
export function dribble(world, dt) {
  const ball = world.ball;
  const p = ball.owner;
  if (!p) return;
  const speed = Math.hypot(p.vx, p.vz);
  const lead = 0.55 + Math.min(speed, 9) * 0.045;
  const tx = p.x + Math.cos(p.facing) * lead;
  const tz = p.z + Math.sin(p.facing) * lead;
  const k = Math.min(1, dt * 16);
  const nx = ball.x + (tx - ball.x) * k;
  const nz = ball.z + (tz - ball.z) * k;
  ball.vx = (nx - ball.x) / dt; ball.vz = (nz - ball.z) / dt;
  ball.x = nx; ball.z = nz;
  ball.y = BALL.radius; ball.vy = 0;
  spinTheBall(ball, dt);
}

/** Strike the ball away from `p` with a velocity and spin: the common end of every kick. */
export function release(world, p, vx, vy, vz, spin = 0) {
  const ball = world.ball;
  ball.owner = null;
  ball.vx = vx; ball.vy = vy; ball.vz = vz;
  ball.spin = spin;
  ball.kickLock = KICK.receiveLock;
  ball.lockedKicker = p;
  ball.lastTouch = p;
  ball.y = Math.max(ball.y, BALL.radius + 0.01);
  p.kickAnim = 1;
  p.kickFoot = -p.kickFoot;
  p.facing = Math.atan2(vz, vx);
}

/** Knock the ball off its carrier, rolling away in the given direction. */
export function knockLoose(world, by, dirX, dirZ, speed) {
  const ball = world.ball;
  const victim = ball.owner;
  ball.owner = null;
  const len = Math.hypot(dirX, dirZ) || 1;
  ball.vx = (dirX / len) * speed; ball.vz = (dirZ / len) * speed; ball.vy = 1.2;
  ball.kickLock = 0.18;
  ball.lockedKicker = victim || null;
  ball.lastTouch = by;
  ball.intended = null;
  if (victim && victim !== by) { victim.state = 'stumble'; victim.stateTime = 0; }
}
