// Pressing: when the other side has the ball, the outfielders nearest it close the carrier down
// from the goal side, cutting off the way to goal, and dive in when they get close. The mentality
// sets how many go (Deep Block and Balanced one, High Press two) and the human's press call
// sends one more for a few seconds. Pressing costs legs: a presser only sprints with stamina left.
import { startSlide, tryTackle } from './tackling.js';
import { hasLegsFor } from './stamina.js';
import { steerTo } from './player-movement.js';
import { TACTICS } from './config.js';
import { ownGoalX } from './pitch-math.js';

/** The outfielders this side sends at the carrier this step (none when it has the ball itself). */
export function pickPressers(world, team, controlled) {
  const ball = world.ball;
  const carrier = ball.owner;
  const pressers = new Set();
  if (carrier && carrier.team !== team.index && world.phase === 'play') {
    const count = TACTICS[team.tactic].pressers + (team.pressCall > 0 ? 1 : 0);
    const ranked = team.players.filter((p) => !p.isKeeper).sort((a, b) =>
      Math.hypot(a.x - ball.x, a.z - ball.z) - Math.hypot(b.x - ball.x, b.z - ball.z));
    for (const p of ranked) {
      if (pressers.size >= count) break;
      if (p === controlled) { pressers.add(p); continue; }
      pressers.add(p);
    }
  }
  team.pressers = pressers;
  return pressers;
}

/** Close the carrier down from the goal side, cutting off the goal behind, and tackle when close. */
export function closeDown(world, team, p, carrier, dt) {
  p.aiRole = 'press';
  const gx = ownGoalX(team.dir);
  const toGoalX = gx - carrier.x, toGoalZ = -carrier.z;
  const len = Math.hypot(toGoalX, toGoalZ) || 1;
  const d = Math.hypot(carrier.x - p.x, carrier.z - p.z);
  const stand = d > 3 ? 1.1 : 0.5;
  steerTo(p, carrier.x + (toGoalX / len) * stand + carrier.vx * 0.2, carrier.z + (toGoalZ / len) * stand + carrier.vz * 0.2, d > 4 && hasLegsFor(p, 25));
  aiTackleChance(world, team, p, carrier, dt, d);
}

/** Pressing players dive in when close: more often on the hard setting, rarely from behind. */
function aiTackleChance(world, team, p, carrier, dt, d) {
  if (d > 1.5 || p.tackleCooldown > 0) return;
  const rate = team.isHuman && !world.autopilot ? 1.1 : world.difficulty.tackleRate * team.style.press;
  if (!world.rng.chance(rate * dt)) return;
  if (d > 1.2 && world.rng.chance(0.18)) startSlide(world, p, carrier.x - p.x, carrier.z - p.z);
  else tryTackle(world, p);
}
