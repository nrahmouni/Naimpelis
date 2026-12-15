// Winning the ball back: a standing tackle that works best close, from the front or side, on a
// slow or tired dribbler; and a slide tackle, a long committed lunge that pokes the ball away if
// it meets it and costs a burst of stamina either way.
import { fatigue, freshness, spendStamina } from './stamina.js';
import { knockLoose, takePossession } from './ball-possession.js';
import { PLAYER } from './config.js';
import { clamp } from './pitch-math.js';

/** A standing tackle: works best close, from the front or side, on a slow or tired dribbler. */
export function tryTackle(world, p) {
  const ball = world.ball;
  if (p.tackleCooldown > 0) return false;
  p.tackleCooldown = PLAYER.tackleCooldown;
  p.state = 'lunge'; p.stateTime = 0;
  const carrier = ball.owner;
  const dx = ball.x - p.x, dz = ball.z - p.z;
  const d = Math.hypot(dx, dz);
  p.facing = Math.atan2(dz, dx);
  p.vx += (dx / (d || 1)) * 4; p.vz += (dz / (d || 1)) * 4;
  if (!carrier || carrier.team === p.team || d > PLAYER.tackleRange) return false;
  if (carrier.state === 'roulette') {
    // Spun past: the tackle meets nothing.
    world.emit('tackle', { player: p, won: false });
    return false;
  }
  const carrierSpeed = Math.hypot(carrier.vx, carrier.vz);
  const behind = Math.cos(carrier.facing - Math.atan2(p.z - carrier.z, p.x - carrier.x)) < -0.4;
  let chance = 0.78 - d * 0.18 - carrierSpeed * 0.025 + fatigue(carrier) * 0.2 + freshness(p) * 0.08;
  if (behind) chance -= 0.25;
  const won = world.rng.chance(clamp(chance, 0.12, 0.9));
  world.emit('tackle', { player: p, won });
  if (!won) return false;
  p.stats.tackles += 1;
  world.teams[p.team].stats.tackles += 1;
  if (world.rng.chance(0.55)) {
    ball.owner = null;
    carrier.state = 'stumble'; carrier.stateTime = 0;
    takePossession(world, p);
  } else {
    knockLoose(world, p, dx + world.rng.wobble() * 0.6, dz + world.rng.wobble() * 0.6, 5.5);
  }
  return true;
}

/** A slide tackle: a long, committed lunge along the ground that pokes the ball away if it meets it. */
export function startSlide(world, p, dirX, dirZ) {
  if (p.tackleCooldown > 0 || p.state !== 'run') return false;
  const len = Math.hypot(dirX, dirZ) || 1;
  p.state = 'slide'; p.stateTime = 0; p.slideResolved = false;
  p.tackleCooldown = PLAYER.tackleCooldown * 1.6;
  const speed = 10.5;
  p.vx = (dirX / len) * speed; p.vz = (dirZ / len) * speed;
  p.facing = Math.atan2(dirZ, dirX);
  spendStamina(p, 8);
  world.emit('slide', { player: p });
  return true;
}

/** While a slide is live, meeting a carried ball pokes it away from the dribbler. */
export function resolveSlideContact(world) {
  const ball = world.ball;
  const carrier = ball.owner;
  if (!carrier || carrier.state === 'roulette') return;
  for (const p of world.players) {
    if (p.state !== 'slide' || p.team === carrier.team || p.stateTime > 0.6 || p.slideResolved) continue;
    const d = Math.hypot(ball.x - p.x, ball.z - p.z);
    if (d > 1.15) continue;
    p.slideResolved = true;
    if (world.rng.chance(0.82)) {
      knockLoose(world, p, Math.cos(p.facing), Math.sin(p.facing), 7);
      p.stats.tackles += 1;
      world.teams[p.team].stats.tackles += 1;
      world.emit('tackle', { player: p, won: true, slide: true });
    }
  }
}
