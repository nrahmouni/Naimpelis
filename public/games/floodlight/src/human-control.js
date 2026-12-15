// The human side: which footballer you control (auto-switching to the ball carrier and the pass
// receiver), moving them, charged shots aimed with the mouse, passes picked by the aim, lofted
// through balls, tackles, slides, calling a press and changing the team's mentality.
import { loftTo, passTo } from './passing.js';
import { shootAt } from './shooting.js';
import { rainbowFlick, roulette } from './skill-moves.js';
import { startSlide, tryTackle } from './tackling.js';
import { steerBy, steerTo } from './player-movement.js';
import { nearestOpponent } from './carrier-decisions.js';
import { interceptPoint } from './team-shape.js';
import { KICK, PITCH } from './config.js';
import { attackGoalX, clamp } from './pitch-math.js';

function nearestTo(team, x, z, exclude) {
  let best = null, bd = Infinity;
  for (const p of team.players) {
    if (p.isKeeper || p === exclude) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/** The team-mate best lined up with the aim direction, near ones preferred. */
export function passTargetFor(world, p, aimX, aimZ) {
  const team = world.teams[p.team];
  let dirX = aimX - p.x, dirZ = aimZ - p.z;
  const len = Math.hypot(dirX, dirZ);
  if (len < 0.5) { dirX = Math.cos(p.facing); dirZ = Math.sin(p.facing); } else { dirX /= len; dirZ /= len; }
  let best = null, bestV = -Infinity;
  for (const m of team.players) {
    if (m === p) continue;
    const dx = m.x - p.x, dz = m.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 2) continue;
    const align = (dx * dirX + dz * dirZ) / d;
    if (align < 0.35) continue;
    const v = align * 2.2 - d / 40 - (m.isKeeper ? 0.6 : 0);
    if (v > bestV) { bestV = v; best = m; }
  }
  return best;
}

function switchPlayer(world, team) {
  const ball = world.ball;
  const next = nearestTo(team, ball.x + ball.vx * 0.4, ball.z + ball.vz * 0.4, world.controlled);
  if (next) { world.controlled = next; world.switchCooldown = 0.6; world.emit('switch', { player: next }); }
}

export function applyHumanControl(world, intent, dt) {
  const team = world.teams[world.humanTeam];
  const ball = world.ball;
  if (!intent) return;
  if (world.switchCooldown > 0) world.switchCooldown -= dt;
  if (intent.tactic !== null && intent.tactic !== undefined && intent.tactic !== team.tactic) {
    team.tactic = intent.tactic;
    world.emit('tactic', { team: team.index, tactic: intent.tactic });
  }

  // Who is under your control.
  if (!world.controlled || world.controlled.team !== team.index || world.controlled.isKeeper) {
    world.controlled = nearestTo(team, ball.x, ball.z, null);
  }
  if (ball.owner && ball.owner.team === team.index && !ball.owner.isKeeper) world.controlled = ball.owner;
  else if (ball.intended && ball.intended.team === team.index && !ball.intended.isKeeper) world.controlled = ball.intended;
  else if (intent.switch) switchPlayer(world, team);
  else if (!ball.owner || ball.owner.team !== team.index) {
    // Hand control to a much closer team-mate when the ball runs away from yours.
    const c = world.controlled;
    const near = nearestTo(team, ball.x, ball.z, null);
    const dc = Math.hypot(c.x - ball.x, c.z - ball.z);
    const dn = near ? Math.hypot(near.x - ball.x, near.z - ball.z) : Infinity;
    if (near && near !== c && dc > 11 && dn < dc - 7 && !(world.switchCooldown > 0) && intent.idle > 0.4) {
      world.controlled = near; world.switchCooldown = 1.2;
    }
  }
  const p = world.controlled;
  const setPieceTaker = world.phase !== 'play' && world.setPiece && world.setPiece.taker === p;
  const hands = Math.hypot(intent.moveX, intent.moveZ) > 0.1;
  if (!setPieceTaker && !hands && ball.intended === p) {
    // Assisted first touch: with no keys held, the receiver goes to meet the pass.
    const ip = interceptPoint(world, p);
    steerTo(p, ip.x, ip.z, Math.hypot(ip.x - p.x, ip.z - p.z) > 3);
  } else if (!setPieceTaker) steerBy(p, intent.moveX, intent.moveZ, intent.sprint);

  // A ball dropping out of the air is met first time when the shoot button is down.
  world.humanWantsShot = !!(intent.shootDown || intent.shootUp || intent.tackle);
  const aimX = intent.aim ? intent.aim.x : p.x + Math.cos(p.facing) * 10;
  const aimZ = intent.aim ? intent.aim.z : p.z + Math.sin(p.facing) * 10;
  const hasBall = ball.owner === p;

  if (hasBall) {
    if (intent.skill && roulette(world, p)) return;
    if (intent.flick && rainbowFlick(world, p)) return;
    if (intent.shootDown) world.charge = Math.min(1, (world.charge || 0) + dt / KICK.chargeTime);
    if (intent.shootUp && world.charge > 0) {
      const power = Math.max(0.15, world.charge);
      world.charge = 0;
      const gx = attackGoalX(team.dir);
      const goalDist = Math.hypot(gx - p.x, p.z);
      if (goalDist < 38 || (aimX - p.x) * team.dir > 0 && Math.abs(aimX - gx) < 10) {
        // Project the aim onto the goal line: the mouse picks the corner.
        let z;
        if (Math.abs(aimX - gx) < 12) z = aimZ;
        else {
          const t = (gx - p.x) / ((aimX - p.x) || 0.001);
          z = t > 0 ? p.z + (aimZ - p.z) * t : 0;
        }
        z = clamp(z, -PITCH.goalWidth / 2 + 0.35, PITCH.goalWidth / 2 - 0.35);
        const pressure = nearestOpponent(world, p).distance < 2 ? 0.5 : 0.1;
        // Shift held at the release: a finesse curler, placed rather than blasted.
        const finesse = !!intent.sprint;
        shootAt(world, p, z, (finesse ? 0.6 : 0.35) + power * (finesse ? 1.0 : 1.55), power, pressure, finesse);
      } else {
        loftTo(world, p, aimX, aimZ, passTargetFor(world, p, aimX, aimZ));
      }
      return;
    }
    if (intent.pass) {
      const mate = passTargetFor(world, p, aimX, aimZ);
      if (mate) passTo(world, p, mate);
      else loftTo(world, p, aimX, aimZ, null);
      world.charge = 0;
      return;
    }
    if (intent.loft) {
      const mate = passTargetFor(world, p, aimX, aimZ);
      if (mate && !mate.isKeeper) {
        // Through ball: drop it into the space ahead of the runner.
        const lead = 4.5;
        const tx = mate.x + team.dir * lead + mate.vx * 0.5;
        const tz = mate.z + mate.vz * 0.5;
        loftTo(world, p, clamp(tx, -PITCH.halfLength + 2, PITCH.halfLength - 2), clamp(tz, -PITCH.halfWidth + 1, PITCH.halfWidth - 1), mate);
      } else {
        loftTo(world, p, aimX, aimZ, null);
      }
      world.charge = 0;
      return;
    }
  } else {
    world.charge = 0;
    if (world.phase !== 'play') return;
    if (intent.tackle) tryTackle(world, p);
    if (intent.slide) {
      const dx = intent.moveX || Math.cos(p.facing);
      const dz = intent.moveZ || Math.sin(p.facing);
      startSlide(world, p, dx, dz);
    }
    if (intent.press) {
      team.pressCall = 3.5;
      world.emit('press', { team: team.index });
    }
  }
}
