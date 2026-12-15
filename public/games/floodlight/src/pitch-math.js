// Flat-ground geometry helpers shared by the rules, the AI and the camera.
import { PITCH } from './config.js';

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist2d = (ax, az, bx, bz) => Math.hypot(bx - ax, bz - az);

/** Angle difference folded into -PI..PI. */
export function angleDelta(from, to) {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** The x of the goal line a team attacks (dir +1 attacks +x). */
export const attackGoalX = (dir) => dir * PITCH.halfLength;
export const ownGoalX = (dir) => -dir * PITCH.halfLength;

/** Distance from point p to the segment a-b, on the ground plane. */
export function distanceToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / len2, 0, 1);
  return { distance: Math.hypot(px - (ax + dx * t), pz - (az + dz * t)), t };
}

export function insidePitch(x, z, margin = 0) {
  return Math.abs(x) <= PITCH.halfLength - margin && Math.abs(z) <= PITCH.halfWidth - margin;
}

/** True when (x, z) is inside the penalty area a team defends. */
export function inOwnPenaltyArea(dir, x, z) {
  const line = ownGoalX(dir);
  return Math.abs(x - line) <= PITCH.penaltyDepth && Math.abs(z) <= PITCH.penaltyWidth / 2 && Math.sign(x - line) === dir;
}
