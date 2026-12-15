// Shooting: a struck shot whose pace and rise grow with the charged power, spread by range, a
// marker close by, tired legs and an over-hit strike; the Shift finesse shot that starts outside
// the post and curls in; and first-time finishes from a ball in the air (bicycle kick, volley,
// diving header), with defenders heading crosses clear.
import { BALL, KICK, PITCH } from './config.js';
import { attackGoalX, clamp } from './pitch-math.js';
import { release } from './ball-possession.js';
import { fatigue } from './stamina.js';

/**
 * A shot at a spot in the goal mouth (aimZ across, aimY up). Power (0..1) adds pace and rise; a
 * tired legs, a marker close by and a full-power strike all spread the shot. A finesse shot
 * trades pace for accuracy: it starts outside the post and curls back in.
 */
export function shootAt(world, p, aimZ, aimY, power, pressure = 0, finesse = false, kind = finesse ? 'finesse' : 'shot') {
  const ball = world.ball;
  const rng = world.rng;
  const team = world.teams[p.team];
  const gx = attackGoalX(team.dir);
  const tired = fatigue(p);
  const range = Math.hypot(attackGoalX(team.dir) - ball.x, ball.z);
  let spread = 0.42 + range * 0.035 + pressure * 0.9 + tired * 0.7 + Math.max(0, power - 0.85) * 3.2;
  if (finesse) spread *= 0.5;
  const z = aimZ + rng.wobble() * spread;
  const y = clamp(aimY + rng.wobble() * spread * 0.45 + power * 0.25, 0.25, 3.4);
  const dx = gx - ball.x;
  const speed = (KICK.shotMin + (KICK.shotMax - KICK.shotMin) * power) * (finesse ? 0.8 : 1);
  const d0 = Math.hypot(dx, z - ball.z);
  const flight = d0 / (speed * (1 - BALL.airDrag * 0.25 * d0 / speed));
  // Spin that bends the ball back toward the middle of the goal, whichever end it is.
  const inward = -Math.sign(z || 1) * Math.sign(dx);
  const spinSize = finesse ? 1.5 : (0.1 + power * 0.2) * (0.5 + rng.next()) * (d0 > 14 ? 1 : 0.3);
  const spin = inward * spinSize;
  // Start the curler outside the target by about the distance the spin will bend it.
  const bend = 0.5 * spinSize * BALL.spinCurve * speed * 0.12 * flight * flight * 0.85;
  const startZ = z + Math.sign(z || 1) * bend;
  const dz = startZ - ball.z;
  const d = Math.hypot(dx, dz);
  const vy = (y - Math.max(BALL.radius, ball.y)) / flight + (BALL.gravity * flight) / 2;
  release(world, p, (dx / d) * speed, Math.min(vy, 9.5), (dz / d) * speed, spin);
  ball.intended = null;
  p.stats.shots += 1;
  world.teams[p.team].stats.shots += 1;
  const onFrame = Math.abs(z) < PITCH.goalWidth / 2 - 0.1 && y < PITCH.goalHeight - 0.05;
  world.lastShot = { player: p, team: p.team, onFrame, time: world.matchTime, at: world.time, power, saved: false, kind };
  if (onFrame) world.teams[p.team].stats.onTarget += 1;
  world.emit('shot', { player: p, power, kind });
}

const ACROBATIC_POWER = { bicycle: 0.74, volley: 0.86, header: 0.5 };

/**
 * A ball in the air at an attacker in front of goal: a bicycle kick with the back to goal and
 * the ball overhead, a diving header for a ball at head height, else a volley.
 */
export function acrobaticKind(world, p) {
  const ball = world.ball;
  const team = world.teams[p.team];
  const gx = attackGoalX(team.dir);
  const toGoal = Math.atan2(-ball.z, gx - p.x);
  const facingGoal = Math.cos(p.facing - toGoal);
  if (ball.y > 1.35 && facingGoal < -0.1) return 'bicycle';
  if (ball.y > 1.25) return 'header';
  return 'volley';
}

/** Strike a dropping ball first time: the shot leaves from where the ball is, in the air. */
export function acrobaticFinish(world, p, kind) {
  const ball = world.ball;
  const keeper = world.teams[1 - p.team].players[0];
  const side = keeper.z > 0 ? -1 : 1;
  const aimZ = side * (PITCH.goalWidth / 2 - 0.65) * world.rng.range(0.45, 1);
  const aimY = kind === 'header' ? world.rng.range(0.3, 0.9) : world.rng.range(0.5, 1.9);
  ball.owner = null;
  shootAt(world, p, aimZ, aimY, ACROBATIC_POWER[kind], kind === 'bicycle' ? 0.45 : 0.3, false, kind);
  p.kickAnim = 0;
  p.state = kind;
  p.stateTime = 0;
  p.vx *= 0.35; p.vz *= 0.35;
  // An overhead kick is struck facing away from the goal.
  if (kind === 'bicycle') p.facing += Math.PI;
  world.emit('acrobatic', { player: p, kind });
}

/** A defender heads a dropping ball away from his own goal, out toward the wings. */
export function headerClearance(world, p) {
  const team = world.teams[p.team];
  const ball = world.ball;
  const side = Math.sign(ball.z) || (world.rng.chance(0.5) ? 1 : -1);
  release(world, p, team.dir * world.rng.range(9, 14), 5.5, side * world.rng.range(3, 8), 0);
  p.kickAnim = 0;
  p.state = 'header';
  p.stateTime = 0;
  p.facing = Math.atan2(world.ball.vz, world.ball.vx);
  world.emit('clearance', { player: p });
}

/**
 * Who meets a ball in the air this step: attackers within reach of goal try an acrobatic finish,
 * defenders head it clear. The human's player only goes for it when the shoot button is down.
 */
export function resolveAerialBall(world) {
  const ball = world.ball;
  if (ball.owner || ball.inNet || world.phase !== 'play') return;
  if (ball.y < 0.85 || ball.y > 2.45 || ball.vy > 3) return;
  for (const p of world.players) {
    if (p.isKeeper || p.state !== 'run') continue;
    if (ball.kickLock > 0 && ball.lockedKicker === p) continue;
    const d = Math.hypot(ball.x - p.x, ball.z - p.z);
    if (d > 1.35) continue;
    const team = world.teams[p.team];
    const goalDist = Math.hypot(attackGoalX(team.dir) - p.x, p.z);
    const human = p === world.controlled && !world.autopilot && team.isHuman;
    if (goalDist < 21) {
      if (human ? !world.humanWantsShot : !world.rng.chance(ball.intended === p ? 0.55 : 0.3)) continue;
      acrobaticFinish(world, p, acrobaticKind(world, p));
      return;
    }
    const ownGoalDist = Math.hypot(-attackGoalX(team.dir) - p.x, p.z);
    if (ownGoalDist < 26 && !human && world.rng.chance(0.4)) {
      headerClearance(world, p);
      return;
    }
  }
}
