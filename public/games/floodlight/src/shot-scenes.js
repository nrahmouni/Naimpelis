// The screenshot scenes behind ?shot=. Each plays the real match forward from a seed with both
// sides on autopilot until a chosen moment, so the same URL always gives the same frame:
//   match   — open play in the second half, the broadcast camera on the ball (the cover)
//   goal    — the instant a goal goes in: net bulging, GOAL! caption, crowd on its feet
//   shot    — your striker charging a shot on the edge of the box, aim line and power meter up
//   fulltime — the final whistle and the result screen with the match statistics
//   bracket  — the Harbour Cup bracket
// clubs=<a,b> picks the two clubs (default 0,1: Lanterns v Kestrels).
// cup=<0-3> plays the scene's match as that round of a Harbour Cup (0 round of 16, 3 final).
import { createCup, humanOpponent, recordHumanResult, simulatedScore, tieVerdict, ROUND_NAMES } from './cup-bracket.js';
import { createRandom } from './random.js';
import { MATCH, PITCH, STEP } from './config.js';
import { createWorld, stepWorld } from './match-engine.js';
import { matchMinute } from './match-rules.js';

const LIMIT = 60 * 60 * 12;

function runUntil(world, done, sink) {
  for (let i = 0; i < LIMIT; i++) {
    stepWorld(world, STEP, null);
    const finished = done(world);
    if (sink) sink.push(...world.events);
    world.events.length = 0;
    if (finished) return true;
    if (world.phase === 'fulltime') return false;
  }
  return false;
}

export const SHOT_SCENES = ['match', 'goal', 'shot', 'press', 'fulltime', 'bracket'];

/**
 * A Harbour Cup in which the Lanterns (club 0) reach round `round` and meet the Kestrels (club 1)
 * there, as in the scene's match: cups are drawn from successive seeds, the Lanterns' earlier
 * ties played out from the clubs' ratings, until one gets there.
 */
function cupReaching(round) {
  for (let seed = 1; seed < 5000; seed++) {
    const rng = createRandom(seed);
    const cup = createCup(0, rng);
    while (cup.round < round && !cup.out) {
      const [mine, theirs] = simulatedScore(rng, 0, humanOpponent(cup));
      recordHumanResult(cup, mine, theirs, rng);
    }
    if (!cup.out && cup.round === round && humanOpponent(cup) === 1) return { cup, rng };
  }
  return null;
}

/**
 * Build the world for a scene. Returns { world, events, setup } where events are the last
 * moments' match events (so the captions show) and setup tunes the view once it exists.
 */
export function buildShotScene(name, seed, params) {
  MATCH.realSecondsPerHalf = 150;
  const cupAt = params.get('cup');
  const clubs = (params.get('clubs') || '0,1').split(',').map(Number);
  const world = createWorld({ seed, humanTeam: 0, difficulty: 'normal', clubs, cupRound: cupAt !== null ? ROUND_NAMES[Number(cupAt)] : null });
  world.autopilot = true;
  const events = [];
  const tail = [];
  const keepTail = { push: (...e) => { tail.push(...e); if (tail.length > 40) tail.splice(0, tail.length - 40); } };
  const minute = Number(params.get('minute') || 0);

  if (name === 'match') {
    const at = minute || 63;
    runUntil(world, (w) => (w.half - 1) * 45 + (w.halfClock / MATCH.realSecondsPerHalf) * 45 >= at && w.phase === 'play', keepTail);
    // Then wait for a moment with the ball moving between players in midfield or attack.
    runUntil(world, (w) => w.phase === 'play' && w.ball.owner && Math.abs(w.ball.x) < PITCH.halfLength - 8 && w.ball.owner.team === Number(params.get('team') || 0) && !w.ball.owner.isKeeper, keepTail);
    if (params.get('moment') === 'acrobatic') {
      // Hold the frame on a bicycle kick, volley or diving header in flight.
      const want = params.get('kind');
      runUntil(world, (w) => w.events.some((e) => e.type === 'acrobatic' && (!want || e.kind === want)), keepTail);
      events.push(...tail.filter((e) => e.type === 'acrobatic').slice(-1));
    }
    if (params.get('moment') === 'shot') {
      // Hold the frame just after one of our players strikes a shot: ball in flight, keeper set.
      const team = Number(params.get('team') || 0);
      const skip = Number(params.get('skipShots') || 0);
      let seen = 0;
      runUntil(world, (w) => w.events.some((e) => e.type === 'shot' && e.player.team === team) && seen++ >= skip, keepTail);
      // The strike, and the acrobatic move it came from (if it was one).
      const last = tail.filter((e) => e.type === 'shot').slice(-1);
      const acrobatic = tail.filter((e) => e.type === 'acrobatic' && last.length && e.player === last[0].player && e.at === last[0].at);
      events.push(...last, ...acrobatic);
    }
    const extra = Number(params.get('extra') || 0);
    for (let i = 0; i < extra; i++) { stepWorld(world, STEP, null); world.events.length = 0; }
  } else if (name === 'goal') {
    const which = Number(params.get('nth') || 1);
    let count = 0;
    const team = Number(params.get('team') || 0);
    // kind=bicycle (or volley, header, finesse) picks only goals scored that way.
    const kind = params.get('kind');
    runUntil(world, (w) => {
      if (w.events.some((e) => e.type === 'goal' && e.team === team && (!kind || e.record.kind === kind))) count += 1;
      return count >= which;
    }, keepTail);
    events.push(...tail.filter((e) => e.type === 'goal'));
    const after = Number(params.get('after') || 30);
    for (let i = 0; i < after; i++) { stepWorld(world, STEP, null); world.events.length = 0; }
  } else if (name === 'shot') {
    const from = minute || 50;
    runUntil(world, (w) => w.half === 2 && matchMinute(w) >= from && w.phase === 'play', keepTail);
    // Find a moment our side has the ball within shooting range.
    runUntil(world, (w) => {
      const o = w.ball.owner;
      if (!o || o.team !== 0 || o.isKeeper || w.phase !== 'play') return false;
      const gx = w.teams[0].dir * PITCH.halfLength;
      const d = Math.hypot(gx - o.x, o.z);
      return d < 24 && d > 15;
    }, keepTail);
    world.freezeAI = true;
  } else if (name === 'press') {
    // Our side switches to High Press as the other side brings the ball out of defence.
    const from = minute || 60;
    runUntil(world, (w) => w.half === 2 && matchMinute(w) >= from && w.phase === 'play', keepTail);
    runUntil(world, (w) => {
      const o = w.ball.owner;
      if (!o || o.team !== 1 || o.isKeeper || w.phase !== 'play') return false;
      const progress = (o.x + PITCH.halfLength * w.teams[1].dir) * w.teams[1].dir;
      return progress > 24 && progress < 44;
    }, keepTail);
    world.teams[0].tactic = 2;
    world.teams[0].pressCall = 3.5;
    events.push({ type: 'tactic', team: 0, tactic: 2 });
  } else if (name === 'fulltime') {
    runUntil(world, (w) => w.phase === 'fulltime', keepTail);
    events.push(...tail.filter((e) => e.type === 'fulltime'));
    for (let i = 0; i < 30; i++) { stepWorld(world, STEP, null); world.events.length = 0; }
  }
  let cup = null, cupLine = '';
  if (cupAt !== null && (name === 'fulltime' || name === 'bracket')) {
    const found = cupReaching(Number(cupAt));
    cup = found.cup;
    if (name === 'fulltime' || params.get('played') === '1') {
      if (name === 'bracket') runUntil(world, (w) => w.phase === 'fulltime', null);
      const round = cup.round;
      const tie = recordHumanResult(cup, world.teams[0].score, world.teams[1].score, found.rng);
      cupLine = tieVerdict(cup, tie, round);
    }
  }
  return { world, events, cup, cupLine };
}
