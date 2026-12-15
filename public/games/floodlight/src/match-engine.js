// The match world and its fixed-step update: who thinks first (the human, the team shapes, the
// keepers, the ball carrier), then bodies move, the ball flies, touches resolve and the laws apply.
import { loftTo, passTo } from './passing.js';
import { resolveAerialBall } from './shooting.js';
import { runTeamShape, laneOpenness, progressOf } from './team-shape.js';
import { applyMatchRules, setupKickoff } from './match-rules.js';
import { resolveSlideContact } from './tackling.js';
import { decideWithBall } from './carrier-decisions.js';
import { applyHumanControl } from './human-control.js';
import { runGoalkeeper } from './goalkeeper-ai.js';
import { dribble, resolveLooseBall } from './ball-possession.js';
import { createPlayer, separatePlayers, steerTo, updatePlayerMovement } from './player-movement.js';
import { createBall, updateBall } from './ball-physics.js';
import { CLUBS, awayKit, formationOf, styleOf } from './clubs.js';
import { FORMATIONS } from './formations.js';
import { DIFFICULTY, MATCH, PITCH } from './config.js';
import { createRandom } from './random.js';

function createTeam(index, def, dir, isHuman, formation) {
  const players = formation.slots.map((slot, i) => createPlayer(index, i, slot, def.players[i], formation.numbers[i]));
  return {
    index, def, dir, isHuman,
    formation,
    players,
    style: styleOf(def),
    score: 0,
    tactic: styleOf(def).tactic,
    pressCall: 0,
    pressers: new Set(),
    shotRead: false,
    stats: { shots: 0, onTarget: 0, possession: 0, tackles: 0, saves: 0, corners: 0, throws: 0, goalKicks: 0 },
  };
}

/**
 * clubs: the two clubs by index in CLUBS, the first one kicking towards +x; the second wears its
 * change kit if the shirts clash. formations: a formation key for either side, or null for the
 * club's usual one.
 */
export function createWorld({ seed = 1, humanTeam = 0, difficulty = 'normal', clubs = [0, 1], formations = [null, null], cupRound = null } = {}) {
  const defs = [CLUBS[clubs[0]], awayKit(CLUBS[clubs[0]], CLUBS[clubs[1]])];
  const shapes = defs.map((d, i) => FORMATIONS[formations[i]] ?? formationOf(d));
  const world = {
    rng: createRandom(seed),
    seed,
    tick: 0,
    time: 0,
    half: 1,
    halfClock: 0,
    phase: 'kickoff',
    phaseTime: 0,
    ball: createBall(),
    teams: [createTeam(0, defs[0], 1, humanTeam === 0, shapes[0]), createTeam(1, defs[1], -1, humanTeam === 1, shapes[1])],
    players: [],
    humanTeam,
    controlled: null,
    difficulty: DIFFICULTY[difficulty],
    difficultyKey: difficulty,
    clubs,
    cupRound,
    goals: [],
    events: [],
    setPiece: null,
    pendingPass: null,
    pendingAssist: null,
    lastShot: null,
    firstKickoff: 0,
    concededLast: 1,
    matchTime: 0,
    emit(type, data) { world.events.push({ type, ...data, at: world.time }); },
  };
  world.players = [...world.teams[0].players, ...world.teams[1].players];
  // The computer side runs at the difficulty's pace times its club style's; your side at full pace.
  for (const team of world.teams) for (const p of team.players) p.pace = team.isHuman ? 1 : world.difficulty.pace * team.style.pace;
  setupKickoff(world, 0);
  world.events.length = 0;
  return world;
}

/** Computer-run restarts: after a short pause the taker plays it to a sensible team-mate. */
function runSetPieceTaker(world) {
  const sp = world.setPiece;
  const taker = sp.taker;
  const team = world.teams[sp.team];
  taker.vx = 0; taker.vz = 0;
  if (world.ball.owner === taker) {
    world.ball.x = sp.x; world.ball.z = sp.z;
  }
  const humanTakes = team.isHuman && !world.autopilot && world.controlled === taker;
  if (humanTakes && world.phaseTime < 8) return;
  if (world.phaseTime < MATCH.setPieceDelay + (sp.kind === 'corner' ? 0.6 : 0)) return;
  const opponents = world.teams[1 - sp.team].players;
  if (sp.kind === 'kickoff') { passTo(world, taker, team.players[4], 0.7); return; }
  if (sp.kind === 'corner') {
    const box = team.players.filter((m) => m !== taker && !m.isKeeper && progressOf(team, m.x) > 50);
    const target = box.length ? world.rng.pick(box) : team.players[6];
    loftTo(world, taker, target.x + world.rng.wobble(), target.z * 0.8, target);
    return;
  }
  let best = null, bestV = -Infinity;
  for (const m of team.players) {
    if (m === taker || m.isKeeper) continue;
    const d = Math.hypot(m.x - taker.x, m.z - taker.z);
    if (sp.kind === 'throw' && d > 18) continue;
    const { lane, space } = laneOpenness(world, taker.x, taker.z, m, opponents);
    const v = Math.min(space, 7) + Math.min(lane, 3) * 1.4 + progressOf(team, m.x) * 0.05 - d * 0.05;
    if (v > bestV) { bestV = v; best = m; }
  }
  if (!best) best = team.players[4];
  if (sp.kind === 'goalkick') loftTo(world, taker, best.x, best.z, best);
  else { passTo(world, taker, best, 0.8); world.ball.vy = 3.2; world.ball.y = 1.8; }
}

/** Celebrations after a goal: the scorer wheels away, team-mates chase, the others trudge back. */
function runCelebration(world) {
  const goal = world.goals[world.goals.length - 1];
  const scorers = world.teams[goal.team];
  const scorer = world.players.find((p) => p.celebrate > 0) || scorers.players[6];
  const cornerX = Math.sign(world.ball.x || 1) * (PITCH.halfLength - 3);
  const cornerZ = Math.sign(scorer.z || 1) * (PITCH.halfWidth - 3);
  for (const p of world.players) {
    if (p.state !== 'run') continue;
    if (p === scorer) steerTo(p, cornerX, cornerZ, true);
    else if (p.team === goal.team && !p.isKeeper) steerTo(p, scorer.x - Math.cos(p.slot) * 1.6, scorer.z - Math.sin(p.slot) * 1.6, true);
    else steerTo(p, p.x * 0.98, p.z * 0.98, false);
  }
}

/** Autopilot (demo and screenshot scenes): the human side plays itself; the halo follows play. */
function followTheBallForDisplay(world) {
  const team = world.teams[world.humanTeam >= 0 ? world.humanTeam : 0];
  const ball = world.ball;
  if (ball.owner && ball.owner.team === team.index && !ball.owner.isKeeper) { world.controlled = ball.owner; return; }
  if (ball.intended && ball.intended.team === team.index && !ball.intended.isKeeper) { world.controlled = ball.intended; return; }
  if (world.controlled && world.switchCooldown > 0) { world.switchCooldown -= 1 / 60; return; }
  let best = null, bd = Infinity;
  for (const p of team.players) {
    if (p.isKeeper) continue;
    const d = Math.hypot(p.x - ball.x, p.z - ball.z);
    if (d < bd) { bd = d; best = p; }
  }
  if (best !== world.controlled) { world.controlled = best; world.switchCooldown = 1; }
}

export function stepWorld(world, dt, intent) {
  world.tick += 1;
  world.time += dt;
  const ball = world.ball;
  const live = world.phase === 'play' || world.phase === 'kickoff' || world.phase === 'setpiece';

  if (live) {
    if (world.autopilot) followTheBallForDisplay(world);
    else if (world.humanTeam >= 0) applyHumanControl(world, intent, dt);
    const steered = world.autopilot ? null : world.controlled;
    for (const team of world.teams) {
      runTeamShape(world, team, dt, team.isHuman ? steered : null);
      runGoalkeeper(world, team, dt);
    }
    if (world.phase === 'play' && ball.owner && ball.owner !== steered && !ball.owner.isKeeper) {
      decideWithBall(world, ball.owner, dt);
    }
    if (world.phase !== 'play') {
      if (ball.owner === world.setPiece.taker) runSetPieceTaker(world);
      if (!ball.owner) { world.phase = 'play'; world.phaseTime = 0; }
    }
  } else if (world.phase === 'goal') {
    runCelebration(world);
  } else {
    for (const p of world.players) steerTo(p, p.x, p.z, false);
  }

  for (const p of world.players) {
    const pinned = live && world.phase !== 'play' && world.setPiece && p === world.setPiece.taker;
    if (pinned) { p.vx = 0; p.vz = 0; continue; }
    updatePlayerMovement(p, dt, ball.owner === p);
  }
  dribble(world, dt);
  updateBall(ball, dt);
  if (world.phase === 'play') {
    resolveAerialBall(world);
    resolveLooseBall(world);
    resolveSlideContact(world);
  }
  separatePlayers(world.players);
  applyMatchRules(world, dt);
  world.matchTime = world.halfClock;
}
