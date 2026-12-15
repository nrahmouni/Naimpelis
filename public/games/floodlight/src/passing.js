// Passing: a ground pass led into the receiver's run and weighted to arrive at a jog, and a lofted
// ball (cross, switch of play, through ball over the top) that drops onto a spot. The pace comes
// from the same rolling law the ball obeys, so a pass travels the distance it was struck for.
import { release } from './ball-possession.js';
import { BALL, KICK } from './config.js';
import { clamp } from './pitch-math.js';

/**
 * The strike speed a rolling ball needs to cover `distance` and still arrive at `arrival` m/s,
 * from the rolling law in ball-physics (slowing by a + b*v each second).
 */
export function rollingPassSpeed(distance, arrival = 7) {
  const a = BALL.rollFriction, b = 0.22;
  const f = (v) => v / b - (a / (b * b)) * Math.log(a + b * v);
  const goal = distance + f(arrival);
  let lo = arrival, hi = 40;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < goal) lo = mid; else hi = mid;
  }
  return lo;
}

/** A ground pass to a team-mate, led to where they are running, weighted to arrive at a jog. */
export function passTo(world, p, mate, weight = 1) {
  const ball = world.ball;
  let tx = mate.x, tz = mate.z;
  const d0 = Math.hypot(tx - ball.x, tz - ball.z);
  const t = d0 / ((rollingPassSpeed(d0) + 7) / 2);
  tx += mate.vx * t * 0.85; tz += mate.vz * t * 0.85;
  const d = Math.hypot(tx - ball.x, tz - ball.z);
  const speed = clamp(rollingPassSpeed(d, 6.5 + d * 0.08) * weight, KICK.passMin, KICK.passMax);
  release(world, p, ((tx - ball.x) / d) * speed, 0, ((tz - ball.z) / d) * speed, 0);
  ball.y = BALL.radius;
  ball.intended = mate;
  world.pendingPass = { from: p, to: mate };
  p.stats.passes += 1;
  world.emit('pass', { player: p, to: mate, lofted: false });
}

/** A lofted ball that drops onto a point (crosses, switches of play, through balls over the top). */
export function loftTo(world, p, x, z, mate = null) {
  const ball = world.ball;
  const d = Math.max(4, Math.hypot(x - ball.x, z - ball.z));
  const hSpeed = clamp(KICK.loftPassSpeed + d * 0.16, 12, 26);
  const flight = d / hSpeed;
  const vy = (BALL.gravity * flight) / 2;
  const boost = 1 + BALL.airDrag * flight * 0.55;
  release(world, p, ((x - ball.x) / d) * hSpeed * boost, vy, ((z - ball.z) / d) * hSpeed * boost, 0);
  ball.intended = mate;
  if (mate) world.pendingPass = { from: p, to: mate };
  p.stats.passes += 1;
  world.emit('pass', { player: p, to: mate, lofted: true });
}
