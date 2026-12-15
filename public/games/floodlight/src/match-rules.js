// The laws of the match: the clock and its stoppage time, kick-offs, throw-ins, corners and goal
// kicks when the ball leaves the pitch, goals and own goals, half time with ends switched, and the
// final whistle.
import { pitchXAt, progressOf } from './team-shape.js';
import { takePossession } from './ball-possession.js';
import { restAtKickoff } from './stamina.js';
import { placeBall } from './ball-physics.js';
import { BALL, MATCH, PITCH } from './config.js';
import { clamp, ownGoalX } from './pitch-math.js';

export function matchMinute(world) {
  return (world.half - 1) * MATCH.halfMinutes + (world.halfClock / MATCH.realSecondsPerHalf) * MATCH.halfMinutes;
}

/** The scoreboard clock: "67:12", or "45+1" in stoppage time. */
export function clockText(world) {
  const minute = matchMinute(world);
  const cap = world.half * MATCH.halfMinutes;
  if (minute >= cap) return `${cap}+${Math.min(9, Math.floor(minute - cap) + 1)}`;
  const m = Math.floor(minute);
  const s = Math.floor((minute - m) * 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function setPhase(world, phase) {
  world.phase = phase;
  world.phaseTime = 0;
}

/** Line both sides up in their own halves with the ball on the spot. */
export function setupKickoff(world, kickingTeam) {
  placeBall(world.ball, 0, 0);
  world.ball.lastTouch = null;
  for (const team of world.teams) {
    for (const p of team.players) {
      const slot = team.formation.slots[p.slot];
      const progress = Math.min(slot.x * 0.62, 30.5);
      p.x = pitchXAt(team, progress);
      p.z = slot.z * 0.9;
      p.vx = 0; p.vz = 0;
      p.state = 'run'; p.stateTime = 0; p.dive = null;
      p.facing = team.dir > 0 ? 0 : Math.PI;
      restAtKickoff(p);
    }
  }
  const team = world.teams[kickingTeam];
  const taker = team.players[6];
  taker.x = -team.dir * 0.45; taker.z = 0;
  const partner = team.players[4];
  partner.x = -team.dir * 1.0; partner.z = -3.5;
  world.setPiece = { kind: 'kickoff', team: kickingTeam, taker, x: 0, z: 0 };
  setPhase(world, 'kickoff');
  takePossession(world, taker);
  world.emit('kickoff', { team: kickingTeam });
}

function startSetPiece(world, kind, teamIndex, x, z) {
  const team = world.teams[teamIndex];
  placeBall(world.ball, x, z);
  let taker;
  if (kind === 'goalkick') taker = team.players[0];
  else {
    taker = null;
    let bd = Infinity;
    for (const p of team.players) {
      if (p.isKeeper) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) { bd = d; taker = p; }
    }
  }
  const backX = kind === 'corner' ? Math.sign(x) * 0.6 : 0;
  const backZ = kind === 'throw' ? Math.sign(z) * 0.5 : kind === 'corner' ? Math.sign(z) * 0.6 : 0;
  taker.x = x + backX; taker.z = z + backZ;
  taker.vx = 0; taker.vz = 0; taker.state = 'run';
  taker.facing = Math.atan2(-z, -x * 0.3 + team.dir * 10);
  world.setPiece = { kind, team: teamIndex, taker, x, z };
  team.stats[kind === 'corner' ? 'corners' : kind === 'throw' ? 'throws' : 'goalKicks'] += 1;
  setPhase(world, 'setpiece');
  takePossession(world, taker);
  world.ball.x = x; world.ball.z = z;
  world.emit('setpiece', { kind, team: teamIndex });
}

/** Run every step after the ball moves: has it left the pitch, gone in, or is time up? */
export function applyMatchRules(world, dt) {
  world.phaseTime += dt;
  const ball = world.ball;
  const counting = world.phase === 'play' || world.phase === 'setpiece' || world.phase === 'kickoff';
  if (counting) world.halfClock += dt;
  if (ball.owner && world.phase === 'play') world.teams[ball.owner.team].stats.possession += dt;

  if (world.phase === 'goal' && world.phaseTime > MATCH.goalCelebration) {
    if (isTimeUp(world)) endHalf(world);
    else setupKickoff(world, world.concededLast);
    return;
  }
  if (world.phase === 'halftime' && world.phaseTime > 4.2) {
    world.half = 2;
    world.halfClock = 0;
    for (const t of world.teams) t.dir = -t.dir;
    setupKickoff(world, 1 - world.firstKickoff);
    return;
  }
  if (world.phase !== 'play') return;

  // Off over a touchline: a throw-in to the side that did not touch it last.
  if (Math.abs(ball.z) > PITCH.halfWidth + BALL.radius) {
    const touched = ball.lastTouch ? ball.lastTouch.team : 0;
    startSetPiece(world, 'throw', 1 - touched, clamp(ball.x, -PITCH.halfLength + 1, PITCH.halfLength - 1), Math.sign(ball.z) * PITCH.halfWidth);
    return;
  }
  if (Math.abs(ball.x) > PITCH.halfLength + BALL.radius) {
    const side = Math.sign(ball.x);
    const defending = world.teams.find((t) => Math.sign(ownGoalX(t.dir)) === side);
    const attacking = world.teams[1 - defending.index];
    const inMouth = Math.abs(ball.z) < PITCH.goalWidth / 2 && ball.y < PITCH.goalHeight;
    if (inMouth) { scoreGoal(world, attacking, defending); return; }
    const touched = ball.lastTouch ? ball.lastTouch.team : attacking.index;
    if (touched === defending.index) {
      startSetPiece(world, 'corner', attacking.index, side * (PITCH.halfLength - 0.3), Math.sign(ball.z || 1) * (PITCH.halfWidth - 0.3));
    } else {
      startSetPiece(world, 'goalkick', defending.index, side * (PITCH.halfLength - 5.5), Math.sign(ball.z || 1) * 3);
    }
    return;
  }
  if (isTimeUp(world) && !dangerousAttack(world)) endHalf(world);
}

function isTimeUp(world) {
  return world.halfClock >= MATCH.realSecondsPerHalf;
}

/** Stoppage time waits out an attack in the final third, but not for ever. */
function dangerousAttack(world) {
  const extra = world.halfClock - MATCH.realSecondsPerHalf;
  if (extra > MATCH.realSecondsPerHalf * 0.06) return false;
  const ball = world.ball;
  const holder = ball.owner || ball.lastTouch;
  if (!holder) return false;
  return progressOf(world.teams[holder.team], ball.x) > 46;
}

function endHalf(world) {
  if (world.half === 1) {
    setPhase(world, 'halftime');
    world.emit('halftime', {});
  } else {
    setPhase(world, 'fulltime');
    world.ball.owner = null;
    // The winners celebrate on the pitch; a draw leaves everyone standing.
    const [a, b] = world.teams;
    const winner = a.score === b.score ? null : a.score > b.score ? a : b;
    if (winner) for (const p of winner.players) p.celebrate = 600;
    world.emit('fulltime', { winner: winner ? winner.index : -1 });
  }
}

function scoreGoal(world, attacking, defending) {
  const ball = world.ball;
  const scorer = ball.lastTouch;
  const ownGoal = scorer && scorer.team === defending.index;
  attacking.score += 1;
  const minute = Math.min(world.half * 45 + 5, Math.floor(matchMinute(world)) + 1);
  const record = { team: attacking.index, name: scorer ? scorer.name : 'Unknown', minute, ownGoal };
  world.goals.push(record);
  if (scorer && !ownGoal) {
    scorer.stats.goals += 1;
    scorer.celebrate = MATCH.goalCelebration;
  }
  const assist = world.pendingAssist && world.pendingAssist.team === attacking.index && world.pendingAssist !== scorer ? world.pendingAssist : null;
  record.assist = assist ? assist.name : null;
  // How it went in: a bicycle kick, a volley, a diving header, a curler, or a plain strike.
  const shot = world.lastShot;
  record.kind = shot && !ownGoal && shot.player === scorer && world.time - shot.at < 3 ? shot.kind : null;
  world.concededLast = defending.index;
  setPhase(world, 'goal');
  world.emit('goal', { team: attacking.index, scorer, ownGoal, record });
}
