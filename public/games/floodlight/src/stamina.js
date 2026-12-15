// Stamina: every sprint spends it and easing off wins it back, fastest at a walk. A tired player
// loses pace, shoots wider and is easier to rob, so a side that chases the ball all match fades
// late while one that moves the ball and saves its sprints keeps its legs. Each kickoff gives a
// little back.
import { PLAYER } from './config.js';

/** 0 when fresh, 1 when empty: spreads shots and loses tackles. */
export const fatigue = (p) => 1 - p.stamina / PLAYER.staminaMax;

/** 1 when fresh, 0 when empty: a fresh tackler wins the ball more often. */
export const freshness = (p) => p.stamina / PLAYER.staminaMax;

/** Pace kept when tired: all of it above PLAYER.tiredBelow, down to 78% on empty legs. */
export function tiredPace(p) {
  return p.stamina < PLAYER.tiredBelow ? 0.78 + 0.22 * (p.stamina / PLAYER.tiredBelow) : 1;
}

/** A sprint needs a little left in the tank. */
export const canSprint = (p) => p.stamina > 4;

/** The computer only sprints for a job when it has more than `reserve` left. */
export const hasLegsFor = (p, reserve) => p.stamina > reserve;

/** Spend while sprinting, recover otherwise (faster when nearly standing still). */
export function updateStamina(p, dt, speed) {
  if (p.sprinting) p.stamina = Math.max(0, p.stamina - PLAYER.sprintDrain * dt);
  else p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.recoverRate * dt * (speed < 2 ? 1.6 : 1));
}

/** A committed effort (a slide tackle) costs a burst at once. */
export function spendStamina(p, amount) {
  p.stamina = Math.max(0, p.stamina - amount);
}

/** The pause at a kickoff gives every player some legs back. */
export function restAtKickoff(p) {
  p.stamina = Math.min(PLAYER.staminaMax, p.stamina + 12);
}
