// The keeper: narrows the angle between ball and goal, reads shots off the ball's predicted path,
// dives (and sometimes guesses wrong), claims loose balls in the box and restarts play.
import { predictBall } from './ball-physics.js';
import { faceToward, steerTo } from './player-movement.js';
import { loftTo, passTo } from './passing.js';
import { laneOpenness } from './team-shape.js';
import { BALL, DIFFICULTY, PITCH } from './config.js';
import { clamp, ownGoalX, inOwnPenaltyArea } from './pitch-math.js';

/** Stand on the line from goal centre to the ball, further out the closer the ball comes. */
function guardPosition(world, team) {
  const ball = world.ball;
  const gx = ownGoalX(team.dir);
  const dx = ball.x - gx, dz = ball.z;
  const d = Math.hypot(dx, dz) || 1;
  const out = clamp(d * 0.1, 0.7, 3.6);
  return { x: gx + (dx / d) * out, z: clamp((dz / d) * out * 1.4, -PITCH.goalWidth / 2 + 0.6, PITCH.goalWidth / 2 - 0.6) };
}

/** The point where a free ball moving at goal crosses the keeper's own depth, if it does soon. */
function readShot(world, team, keeper) {
  const ball = world.ball;
  if (ball.owner || ball.inNet) return null;
  const towardGoal = ball.vx * -team.dir;
  if (towardGoal < 7) return null;
  if (ball.lastTouch && ball.lastTouch.team === team.index) return null;
  // Only a real strike is read as a shot; a through ball rolling goalwards is just collected.
  const shotNow = world.lastShot && world.lastShot.team !== team.index && world.time - world.lastShot.at < 1.6;
  if (!shotNow) return null;
  const gx = ownGoalX(team.dir);
  const keeperDepth = (keeper.x - gx) * team.dir;
  const path = predictBall(ball, 1.4, 1 / 60);
  for (const pt of path) {
    if ((pt.x - gx) * team.dir <= keeperDepth + 0.1) {
      if (Math.abs(pt.z) > PITCH.goalWidth / 2 + 1.0 || pt.y > PITCH.goalHeight + 0.6) return null;
      return pt;
    }
  }
  return null;
}

function startDive(keeper, toX, toZ, height, duration) {
  keeper.state = 'dive';
  keeper.stateTime = 0;
  keeper.dive = { fromX: keeper.x, fromZ: keeper.z, toX, toZ, height, duration, side: Math.sign(toZ - keeper.z) || 1 };
}

export function runGoalkeeper(world, team, dt) {
  const keeper = team.players[0];
  const ball = world.ball;
  if (keeper.blind > 0) keeper.blind -= dt;
  if (keeper.state === 'dive' || keeper.state === 'stumble') return;

  if (ball.owner === keeper) {
    distribute(world, team, keeper, dt);
    return;
  }
  keeper.holdTimer = 0;

  const shot = readShot(world, team, keeper);
  if (shot && !team.shotRead) {
    team.shotRead = true;
    const speed = Math.hypot(ball.vx, ball.vz);
    const lateral = Math.abs(shot.z - keeper.z);
    const high = shot.y > 1.6 ? 0.08 : 0;
    const corner = Math.abs(shot.z) > PITCH.goalWidth / 2 - 0.8 ? 0.12 : 0;
    // The difficulty sets the computer's keeper; yours is always a Pro.
    const skill = team.isHuman && !world.autopilot ? DIFFICULTY.normal.keeper : world.difficulty.keeper;
    let chance = skill - lateral * 0.055 - Math.max(0, speed - 24) * 0.012 - high - corner;
    if (shot.t < 0.22) chance -= 0.1;
    const save = world.rng.chance(clamp(chance, 0.08, 0.95));
    const inFrame = Math.abs(shot.z) < PITCH.goalWidth / 2 && shot.y < PITCH.goalHeight;
    if (save || !inFrame) {
      const reach = Math.max(0.12, Math.min(shot.t, 0.42));
      if (lateral > 0.9 || shot.y > 1.5) startDive(keeper, shot.x, shot.z, shot.y, reach);
      else steerTo(keeper, shot.x, shot.z, true);
      if (!inFrame) keeper.blind = 1.2;
    } else {
      // Beaten: a dive too short, or the wrong way.
      keeper.blind = 1.4;
      const wrongWay = world.rng.chance(0.35);
      const dz = wrongWay ? -(shot.z - keeper.z) * 0.7 : (shot.z - keeper.z) * 0.45;
      const tz = keeper.z + (Math.abs(dz) < 1.6 ? Math.sign(dz || 1) * 1.9 : dz);
      startDive(keeper, keeper.x, clamp(tz, -PITCH.goalWidth / 2, PITCH.goalWidth / 2), Math.min(shot.y, 1.5), Math.max(0.2, Math.min(shot.t, 0.45)));
    }
    world.emit('keeperRead', { keeper, save });
    return;
  }
  if (!shot) team.shotRead = false;

  // Sweep up a loose ball in the box when it is the keeper's to win.
  if (!ball.owner && ball.y < 2.2 && inOwnPenaltyArea(team.dir, ball.x, ball.z)) {
    const mine = Math.hypot(ball.x - keeper.x, ball.z - keeper.z);
    let rival = Infinity;
    for (const o of world.teams[1 - team.index].players) rival = Math.min(rival, Math.hypot(ball.x - o.x, ball.z - o.z));
    if (mine < rival * 0.85 && Math.hypot(ball.vx, ball.vz) < 16) {
      steerTo(keeper, ball.x, ball.z, true);
      return;
    }
  }
  // Rush a striker who is clean through.
  const carrier = ball.owner;
  if (carrier && carrier.team !== team.index) {
    const gx = ownGoalX(team.dir);
    const d = Math.hypot(carrier.x - gx, carrier.z);
    if (d < 13 && Math.abs(carrier.z) < 10) {
      let covered = false;
      for (const m of team.players) {
        if (m === keeper) continue;
        if ((m.x - carrier.x) * -team.dir > 0 && Math.hypot(m.x - carrier.x, m.z - carrier.z) < 4) covered = true;
      }
      if (!covered) {
        const t = clamp(1 - d / 13, 0, 0.55);
        steerTo(keeper, gx + (carrier.x - gx) * t, carrier.z * t, true);
        faceToward(keeper, ball.x, ball.z, dt);
        return;
      }
    }
  }
  const spot = guardPosition(world, team);
  steerTo(keeper, spot.x, spot.z, false);
  faceToward(keeper, ball.x, ball.z, dt);
}

/** With the ball in hand, wait a beat, then roll it to a free defender or launch it long. */
function distribute(world, team, keeper, dt) {
  keeper.holdTimer += dt;
  const gx = ownGoalX(team.dir);
  steerTo(keeper, gx + team.dir * 5, keeper.z * 0.5, false);
  if (keeper.holdTimer < (team.isHuman && world.humanKeeperWait ? 99 : 1.3)) return;
  const opponents = world.teams[1 - team.index].players;
  let best = null, bestV = -Infinity;
  for (const m of team.players) {
    if (m === keeper) continue;
    const { lane, space } = laneOpenness(world, keeper.x, keeper.z, m, opponents);
    const d = Math.hypot(m.x - keeper.x, m.z - keeper.z);
    const v = Math.min(space, 8) + Math.min(lane, 3) * 1.5 - d * 0.08;
    if (v > bestV) { bestV = v; best = m; }
  }
  keeper.holdTimer = 0;
  if (!best) return;
  const d = Math.hypot(best.x - keeper.x, best.z - keeper.z);
  if (d > 24) loftTo(world, keeper, best.x, best.z, best);
  else passTo(world, keeper, best);
  world.ball.y = BALL.radius + 0.4;
}
