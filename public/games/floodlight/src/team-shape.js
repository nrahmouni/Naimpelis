// Team shape off the ball: holding the team's formation and sliding the block with the ball and the
// chosen mentality, support runs that open passing lanes (wingers and the No. 8 arriving late in the
// box), marking goal-side, and sending the quickest player after a loose ball. Who presses the
// carrier is pressing.js.
import { pickPressers, closeDown } from './pressing.js';
import { steerTo } from './player-movement.js';
import { predictBall } from './ball-physics.js';
import { hasLegsFor } from './stamina.js';
import { isDefender } from './formations.js';
import { PITCH, PLAYER, TACTICS } from './config.js';
import { clamp, distanceToSegment, ownGoalX } from './pitch-math.js';

/** How far up the pitch (0 = own goal line, 68 = the far one) a point is for this team. */
export const progressOf = (team, x) => (x - ownGoalX(team.dir)) * team.dir;
export const pitchXAt = (team, progress) => ownGoalX(team.dir) + team.dir * progress;

/** The team's formation spot for a player, slid with the ball and the chosen mentality. */
export function formationSpot(world, team, p, inPossession) {
  const ball = world.ball;
  const slot = team.formation.slots[p.slot];
  const tactic = TACTICS[team.tactic];
  const ballProgress = progressOf(team, ball.x);
  const shift = (ballProgress - 34) * 0.55 + tactic.shift + (inPossession ? 5 : -3);
  let progress = slot.x + shift;
  const role = slot.role;
  if (isDefender(role)) progress = clamp(progress, 7, Math.min(46, ballProgress + 4));
  else if (role === 'ST') progress = clamp(progress, 30, 63);
  else progress = clamp(progress, 12, 60);
  const squeeze = inPossession ? 1.08 : 0.82;
  let z = slot.z * tactic.width * squeeze + ball.z * (inPossession ? 0.22 : 0.42);
  z = clamp(z, -PITCH.halfWidth + 1.5, PITCH.halfWidth - 1.5);
  return { x: pitchXAt(team, progress), z };
}

/** The earliest spot on a loose ball's path this player can reach first; used to chase and to meet passes. */
export function interceptPoint(world, p) {
  if (world.ballPathTick !== world.tick) {
    world.ballPath = predictBall(world.ball, 2.2, 1 / 20);
    world.ballPathTick = world.tick;
  }
  const path = world.ballPath;
  const speed = PLAYER.sprintSpeed * 0.92;
  for (const pt of path) {
    if (pt.y > 1.6) continue;
    const reach = Math.hypot(pt.x - p.x, pt.z - p.z) / speed + 0.12;
    if (reach <= pt.t) return { x: pt.x, z: pt.z, t: pt.t };
  }
  const last = path[path.length - 1];
  return { x: last.x, z: last.z, t: 2.2 };
}

/** The players this side sends after a loose ball: whoever gets to it soonest. */
function closestChaser(world, team) {
  let best = null, bestT = Infinity;
  for (const p of team.players) {
    if (p.isKeeper || p.state === 'stumble') continue;
    const ip = interceptPoint(world, p);
    const t = ip.t + Math.hypot(ip.x - p.x, ip.z - p.z) * 0.01;
    if (t < bestT) { bestT = t; best = p; p.chasePoint = ip; }
  }
  return best;
}

function pickRun(world, team, p, spot) {
  const rng = world.rng;
  const roleForward = p.role === 'ST' ? 9 : p.role === 'LM' || p.role === 'RM' ? 7 : p.role === 'CM' ? 5 : 2;
  const forward = rng.range(1, roleForward + 4);
  let x = spot.x + team.dir * forward;
  let z = spot.z + rng.wobble() * 4;
  // Late runs into the box once the ball is in the final third: wingers and the No. 8 arrive.
  const ballProgress = progressOf(team, world.ball.x);
  if (ballProgress > 46 && (p.role === 'LM' || p.role === 'RM' || p.role === 'CM') && rng.chance(0.55)) {
    x = pitchXAt(team, rng.range(54, 62));
    z = (p.role === 'LM' ? -1 : p.role === 'RM' ? 1 : rng.chance(0.5) ? -1 : 1) * rng.range(1.5, 8);
  }
  // Lean away from the nearest opponent so the run opens a passing lane.
  let near = null, nd = Infinity;
  for (const o of world.teams[1 - team.index].players) {
    const d = Math.hypot(o.x - x, o.z - z);
    if (d < nd) { nd = d; near = o; }
  }
  if (near && nd < 5) {
    x += (x - near.x) / nd * (5 - nd) * 0.8;
    z += (z - near.z) / nd * (5 - nd) * 0.8;
  }
  const progress = clamp(progressOf(team, x), 8, 64);
  p.runX = pitchXAt(team, progress);
  p.runZ = clamp(z, -PITCH.halfWidth + 1.2, PITCH.halfWidth - 1.2);
  p.runTimer = rng.range(1.4, 3.2);
}

/** Order every outfield player of `team` this step (the keeper has goalkeeper-ai.js). */
export function runTeamShape(world, team, dt, controlled) {
  const ball = world.ball;
  const carrier = ball.owner;
  const intendedMate = ball.intended && ball.intended.team === team.index ? ball.intended : null;
  const inPossession = (carrier && carrier.team === team.index) || !!intendedMate;
  const opponents = world.teams[1 - team.index];
  if (team.pressCall > 0) team.pressCall -= dt;

  let chaser = null;
  if (!carrier && !intendedMate) chaser = closestChaser(world, team);

  // Pressers: the outfielders nearest the ball when the other side has it.
  const pressers = pickPressers(world, team, controlled);

  const marked = new Set();
  for (const p of team.players) {
    p.aiRole = 'shape';
    if (p.isKeeper || p === controlled || p === carrier) continue;
    if (p.state !== 'run') continue;
    const spot = formationSpot(world, team, p, inPossession);

    if (p === intendedMate) {
      const ip = interceptPoint(world, p);
      p.aiRole = 'receive';
      steerTo(p, ip.x, ip.z, Math.hypot(ip.x - p.x, ip.z - p.z) > 3);
      continue;
    }
    if (p === chaser) {
      p.aiRole = 'chase';
      const ip = p.chasePoint || interceptPoint(world, p);
      steerTo(p, ip.x, ip.z, true);
      continue;
    }
    if (pressers.has(p)) {
      closeDown(world, team, p, carrier, dt);
      continue;
    }
    if (inPossession) {
      p.aiRole = 'support';
      p.runTimer -= dt;
      if (p.runTimer <= 0) pickRun(world, team, p, spot);
      const tx = p.runX * 0.75 + spot.x * 0.25;
      const tz = p.runZ * 0.75 + spot.z * 0.25;
      const far = Math.hypot(tx - p.x, tz - p.z) > 9;
      steerTo(p, tx, tz, far && hasLegsFor(p, 45));
      continue;
    }
    // Out of possession: mark the most dangerous opponent near my zone, standing goal-side.
    p.aiRole = 'mark';
    let target = null, td = 10;
    for (const o of opponents.players) {
      if (o.isKeeper || marked.has(o) || o === carrier) continue;
      const d = Math.hypot(o.x - spot.x, o.z - spot.z);
      if (d < td) { td = d; target = o; }
    }
    if (target) {
      marked.add(target);
      const gx = ownGoalX(team.dir);
      const len = Math.hypot(gx - target.x, -target.z) || 1;
      const mx = target.x + ((gx - target.x) / len) * 1.8;
      const mz = target.z + (-target.z / len) * 1.8;
      steerTo(p, mx * 0.7 + spot.x * 0.3, mz * 0.7 + spot.z * 0.3, Math.hypot(mx - p.x, mz - p.z) > 7);
    } else {
      steerTo(p, spot.x, spot.z, false);
    }
  }
}

/** How open a team-mate is: the gap to the nearest opponent, and to the pass line from the ball. */
export function laneOpenness(world, fromX, fromZ, mate, opponents) {
  let lane = 99, space = 99;
  for (const o of opponents) {
    const seg = distanceToSegment(o.x, o.z, fromX, fromZ, mate.x, mate.z);
    if (seg.t > 0.05) lane = Math.min(lane, seg.distance + seg.t * 0.6);
    space = Math.min(space, Math.hypot(o.x - mate.x, o.z - mate.z));
  }
  return { lane, space };
}
