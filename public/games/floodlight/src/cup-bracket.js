// The Harbour Cup: all sixteen clubs drawn into a knockout bracket (round of 16, quarter-finals,
// semi-finals, final). Your ties are played on the pitch; every other tie is settled from the two clubs'
// ratings. A drawn tie goes to a penalty shootout. The caller passes the random source, so a
// seeded cup always draws and plays the same way.
import { CLUBS } from './clubs.js';

export const ROUND_NAMES = ['ROUND OF 16', 'QUARTER-FINAL', 'SEMI-FINAL', 'FINAL'];
export const ROUND_SHORT = ['R16', 'QF', 'SF', 'FINAL'];

/** Draw the bracket: your club and the fifteen others in a shuffled order, paired off. */
export function createCup(humanClub, rng) {
  const order = CLUBS.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const ties = [];
  for (let i = 0; i < order.length; i += 2) ties.push(newTie(order[i], order[i + 1]));
  return { human: humanClub, rounds: [ties], round: 0, champion: null, out: false };
}

function newTie(a, b) {
  return { a, b, ga: null, gb: null, pens: null, winner: null };
}

/** The tie your club plays in this round, or null once you are out or the cup is won. */
export function humanTie(cup) {
  if (cup.out || cup.champion !== null) return null;
  return cup.rounds[cup.round].find((t) => t.a === cup.human || t.b === cup.human) ?? null;
}

/** Your opponent in this round's tie. */
export function humanOpponent(cup) {
  const tie = humanTie(cup);
  return tie ? (tie.a === cup.human ? tie.b : tie.a) : null;
}

/** Goals from a club's rating against another's: a Poisson draw around a rating-led average. */
function goalsFor(rng, rating, against) {
  const mean = Math.min(2.6, Math.max(0.4, 1.35 + (rating - against) * 0.07));
  let goals = 0, p = Math.exp(-mean), sum = p;
  const u = rng.next();
  while (u > sum && goals < 7) { goals += 1; p *= mean / goals; sum += p; }
  return goals;
}

/** Five kicks each, then sudden death; each kick goes in about three times in four. */
export function penaltyShootout(rng, a, b) {
  const score = (club) => (rng.next() < 0.74 + (CLUBS[club].rating - 75) * 0.006 ? 1 : 0);
  let pa = 0, pb = 0;
  for (let k = 0; k < 5; k++) { pa += score(a); pb += score(b); }
  while (pa === pb) { pa += score(a); pb += score(b); }
  return [pa, pb];
}

/** Put a score on a tie and settle its winner, on penalties when it is level. */
function settle(tie, ga, gb, rng) {
  tie.ga = ga; tie.gb = gb;
  if (ga === gb) tie.pens = penaltyShootout(rng, tie.a, tie.b);
  const aWins = ga > gb || (ga === gb && tie.pens[0] > tie.pens[1]);
  tie.winner = aWins ? tie.a : tie.b;
}

/** A score for a tie nobody plays on the pitch, first club's goals first. */
export function simulatedScore(rng, a, b) {
  const ra = CLUBS[a].rating, rb = CLUBS[b].rating;
  return [goalsFor(rng, ra, rb), goalsFor(rng, rb, ra)];
}

function simulateTie(tie, rng) {
  const [ga, gb] = simulatedScore(rng, tie.a, tie.b);
  settle(tie, ga, gb, rng);
}

/** Close the round: the other ties are simulated, then the winners are paired for the next. */
function closeRound(cup, rng) {
  const ties = cup.rounds[cup.round];
  for (const t of ties) if (t.winner === null) simulateTie(t, rng);
  if (ties.length === 1) { cup.champion = ties[0].winner; return; }
  const next = [];
  for (let i = 0; i < ties.length; i += 2) next.push(newTie(ties[i].winner, ties[i + 1].winner));
  cup.rounds.push(next);
  cup.round += 1;
}

/**
 * Record the score of your tie (your goals first), settle it, play out the rest of the round and,
 * if you went out, the rest of the cup. Returns your tie as settled.
 */
export function recordHumanResult(cup, mine, theirs, rng) {
  const tie = humanTie(cup);
  if (!tie) return null;
  const humanIsA = tie.a === cup.human;
  settle(tie, humanIsA ? mine : theirs, humanIsA ? theirs : mine, rng);
  if (tie.winner !== cup.human) cup.out = true;
  closeRound(cup, rng);
  while (cup.out && cup.champion === null) closeRound(cup, rng);
  return tie;
}

/** Your club's ties so far, round by round: { round, mine, theirs, opponent, pens, won }. */
export function cupRun(cup) {
  const run = [];
  cup.rounds.forEach((ties, r) => {
    const t = ties.find((x) => (x.a === cup.human || x.b === cup.human) && x.winner !== null);
    if (!t) return;
    const isA = t.a === cup.human;
    run.push({ round: ROUND_SHORT[r], mine: isA ? t.ga : t.gb, theirs: isA ? t.gb : t.ga, opponent: isA ? t.b : t.a, pens: t.pens ? (isA ? t.pens : [t.pens[1], t.pens[0]]) : null, won: t.winner === cup.human });
  });
  return run;
}

/** One line on how your tie went: "LANTERNS GO THROUGH ON PENALTIES, 4–3". */
export function tieVerdict(cup, tie, roundIndex) {
  const won = tie.winner === cup.human;
  const name = CLUBS[cup.human].display;
  const pens = tie.pens ? ` ON PENALTIES, ${Math.max(...tie.pens)}–${Math.min(...tie.pens)}` : '';
  if (won && roundIndex === ROUND_NAMES.length - 1) return `${name} WIN THE HARBOUR CUP${pens}`;
  if (won) return `${name} GO THROUGH TO THE ${ROUND_NAMES[roundIndex + 1]}${pens}`;
  return `${name} GO OUT${pens}`;
}
