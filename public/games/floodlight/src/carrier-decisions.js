// What a computer-run player does with the ball at their feet: weigh a shot against every pass
// (forward progress, open lanes, free receivers) and against carrying it on, then act.
import { loftTo, passTo } from './passing.js';
import { shootAt } from './shooting.js';
import { rainbowFlick, roulette } from './skill-moves.js';
import { laneOpenness, progressOf } from './team-shape.js';
import { steerTo } from './player-movement.js';
import { hasLegsFor } from './stamina.js';
import { PITCH } from './config.js';
import { attackGoalX, clamp } from './pitch-math.js';

/** Nearest opponent to a player, and how far. */
export function nearestOpponent(world, p) {
  let best = null, bd = Infinity;
  for (const o of world.teams[1 - p.team].players) {
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d < bd) { bd = d; best = o; }
  }
  return { player: best, distance: bd };
}

/** Score a shot from here: closer and more central is better; bodies in the way are worse. */
export function shotValue(world, p) {
  const team = world.teams[p.team];
  const gx = attackGoalX(team.dir);
  const d = Math.hypot(gx - p.x, p.z);
  if (d > 27) return { value: -1, d };
  const angle = Math.abs(Math.atan2(Math.abs(p.z), Math.abs(gx - p.x)));
  let blockers = 0;
  for (const o of world.teams[1 - p.team].players) {
    const ahead = (o.x - p.x) * team.dir;
    if (ahead < 0.5 || ahead > d) continue;
    const zAtO = p.z + (0 - p.z) * (ahead / Math.abs(gx - p.x));
    if (Math.abs(o.z - zAtO) < 1.3 && !o.isKeeper) blockers += 1;
  }
  const value = 1.62 - d / 18 - angle * 0.45 - blockers * 0.2 + (d < 12 ? 0.3 : 0) + (d < 17 ? 0.15 : 0) + (p.role === 'ST' ? 0 : 0.14);
  return { value, d };
}

/** Where to aim inside the goal: the side the keeper is not covering, low or high. */
export function pickShotAim(world, p) {
  const team = world.teams[p.team];
  const keeper = world.teams[1 - p.team].players[0];
  const half = PITCH.goalWidth / 2 - 0.55;
  const side = keeper.z > p.z * 0.3 ? -1 : 1;
  const z = side * half * world.rng.range(0.55, 0.95);
  const y = world.rng.chance(0.55) ? world.rng.range(0.3, 0.8) : world.rng.range(1.4, 2.1);
  return { z, y, power: world.rng.range(0.62, 0.92), team };
}

/** Run once in a while for each computer-run carrier; between decisions they dribble on. */
export function decideWithBall(world, p, dt) {
  const team = world.teams[p.team];
  const opponents = world.teams[1 - p.team].players;
  const rng = world.rng;
  const pressure = nearestOpponent(world, p);
  p.decisionTimer -= dt;

  // Beat the man in front with a trick: a roulette when he is on top of us, a flick over him
  // when he is a step away.
  if (pressure.player && !(p.skillCooldown > 0)) {
    const ahead = Math.cos(Math.atan2(pressure.player.z - p.z, pressure.player.x - p.x) - p.facing);
    if (ahead > 0.3 && pressure.distance < 1.6 && rng.chance(dt * 0.45) && roulette(world, p)) return;
    if (ahead > 0.6 && pressure.distance > 1.7 && pressure.distance < 3.2 && rng.chance(dt * 0.5) && rainbowFlick(world, p)) return;
  }

  if (p.decisionTimer <= 0) {
    p.decisionTimer = rng.range(0.22, 0.48);
    const myProgress = progressOf(team, p.x);
    const shot = shotValue(world, p);
    let best = { kind: 'dribble', value: 0.42 + Math.min(pressure.distance, 8) / 8 * 0.35 - (myProgress > 60 ? 0.25 : myProgress > 50 ? 0.12 : 0) };
    if (shot.value > 0) {
      const v = shot.value + (pressure.distance < 2 ? 0.1 : 0) + world.difficulty.shootBias + team.style.shoot + rng.next() * 0.22;
      if (v > best.value) best = { kind: 'shoot', value: v };
    }
    for (const mate of team.players) {
      if (mate === p) continue;
      const d = Math.hypot(mate.x - p.x, mate.z - p.z);
      if (d < 4 || d > 36) continue;
      if (mate.isKeeper && pressure.distance > 2.5) continue;
      const { lane, space } = laneOpenness(world, p.x, p.z, mate, opponents);
      const gain = (progressOf(team, mate.x) - myProgress) / 26;
      let v = 0.28 + clamp(gain, -0.6, 0.9) * 0.75 + Math.min(space, 7) / 7 * 0.42 + Math.min(lane, 3.5) / 3.5 * 0.5 - (d > 28 ? 0.3 : 0);
      if (lane < 1.1) v -= 0.65;
      if (pressure.distance < 2.2) v += 0.15;
      if (mate.isKeeper) v -= 0.35;
      // Near goal a shot beats one more square pass.
      if (myProgress > 48) v -= 0.22;
      // Reward finding a late runner in the box.
      if (progressOf(team, mate.x) > 51 && Math.abs(mate.z) < 11 && mate.role !== 'ST') v += 0.36;
      // A striker with a defender on his back is a poor target; find the free man instead.
      if (mate.role === 'ST' && space < 2.5) v -= 0.22;
      v += rng.next() * 0.12;
      if (v > best.value) best = { kind: 'pass', value: v, mate, lane };
    }
    // From wide near the byline, a cross into the box.
    const wide = Math.abs(p.z) > 10 && myProgress > 54;
    if (wide) {
      const box = team.players.filter((m) => m !== p && progressOf(team, m.x) > 50 && Math.abs(m.z) < 9);
      if (box.length > 0) {
        const target = rng.pick(box);
        const v = 0.95 + rng.next() * 0.2;
        if (v > best.value) best = { kind: 'cross', value: v, mate: target };
      }
    }
    if (best.kind === 'shoot') {
      const aim = pickShotAim(world, p);
      shootAt(world, p, aim.z, aim.y, aim.power, pressure.distance < 2 ? 0.6 : 0.15);
      return;
    }
    if (best.kind === 'pass') {
      const mate = best.mate;
      const ahead = (mate.vx * team.dir) > 3 && progressOf(team, mate.x) > myProgress + 6;
      if (ahead && best.lane < 2 && Math.hypot(mate.x - p.x, mate.z - p.z) > 14) {
        loftTo(world, p, mate.x + mate.vx * 0.9, mate.z + mate.vz * 0.9, mate);
      } else {
        passTo(world, p, mate);
      }
      return;
    }
    if (best.kind === 'cross') {
      const m = best.mate;
      loftTo(world, p, m.x + m.vx * 0.7, m.z + m.vz * 0.7, m);
      return;
    }
  }
  // Dribble toward goal, bending away from the nearest defender.
  const gx = attackGoalX(team.dir);
  let dx = gx - p.x, dz = -p.z * 0.6;
  const len = Math.hypot(dx, dz) || 1;
  dx /= len; dz /= len;
  if (pressure.player && pressure.distance < 5) {
    const ax = p.x - pressure.player.x, az = p.z - pressure.player.z;
    const al = Math.hypot(ax, az) || 1;
    const w = (5 - pressure.distance) / 5;
    dx += (ax / al) * w * 0.9; dz += (az / al) * w * 1.2;
  }
  const sprint = pressure.distance > 2.5 && hasLegsFor(p, 35) && progressOf(team, p.x) < 58;
  steerTo(p, p.x + dx * 6, clamp(p.z + dz * 6, -PITCH.halfWidth + 2, PITCH.halfWidth - 2), sprint);
}
