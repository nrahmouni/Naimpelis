// Skill moves on the ball, for the human (Q and F) and the computer alike: the roulette spins
// past a challenge and cannot be tackled while it turns, and the rainbow flick lifts the ball over
// the man in front. Each has a cooldown so it is a choice, not a habit.

import { release } from './ball-possession.js';

/** A roulette: a 360-degree spin that shields the ball and rolls past a challenge. */
export function roulette(world, p) {
  if (p.skillCooldown > 0 || world.ball.owner !== p) return false;
  let near = null, nd = 3;
  for (const o of world.teams[1 - p.team].players) {
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d < nd) { nd = d; near = o; }
  }
  // Spin away from the nearest challenger, sideways to the way we are going.
  const fx = Math.cos(p.facing), fz = Math.sin(p.facing);
  let sx = -fz, sz = fx;
  if (near && (near.x - p.x) * sx + (near.z - p.z) * sz > 0) { sx = -sx; sz = -sz; }
  p.vx += sx * 3.2; p.vz += sz * 3.2;
  p.state = 'roulette';
  p.stateTime = 0;
  p.skillCooldown = 2.6;
  world.emit('skill', { player: p, kind: 'roulette' });
  return true;
}

/** A rainbow flick: the ball is flicked up from behind over the head of the man in front. */
export function rainbowFlick(world, p) {
  if (p.skillCooldown > 0 || world.ball.owner !== p) return false;
  const speed = Math.hypot(p.vx, p.vz);
  const fx = Math.cos(p.facing), fz = Math.sin(p.facing);
  release(world, p, fx * (speed + 3.6), 6.4, fz * (speed + 3.6), 0);
  world.ball.intended = p;
  world.ball.kickLock = 0.35;
  p.kickAnim = 0;
  p.state = 'flick';
  p.stateTime = 0;
  p.skillCooldown = 2.2;
  world.emit('skill', { player: p, kind: 'rainbow' });
  return true;
}
