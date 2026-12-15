// The ball in flight and on the ground: gravity, air drag, bounce, rolling friction, a curling
// spin, the woodwork (posts and crossbar) and the net that swallows a goal.
import { BALL, PITCH } from './config.js';

const POST_RADIUS = 0.07;
const POST_BOUNCE = 0.62;

export function createBall() {
  return {
    x: 0, y: BALL.radius, z: 0,
    vx: 0, vy: 0, vz: 0,
    spin: 0,
    roll: 0,
    rollAxisX: 0, rollAxisZ: 1,
    owner: null,
    lastTouch: null,
    intended: null,
    kickLock: 0,
    lockedKicker: null,
    inNet: false,
    netHit: null,
    hitWoodwork: 0,
  };
}

export function placeBall(ball, x, z) {
  ball.x = x; ball.z = z; ball.y = BALL.radius;
  ball.vx = 0; ball.vy = 0; ball.vz = 0; ball.spin = 0;
  ball.owner = null; ball.intended = null; ball.inNet = false; ball.netHit = null;
}

export const ballSpeed = (ball) => Math.hypot(ball.vx, ball.vz);
export const ballOnGround = (ball) => ball.y <= BALL.radius + 0.05 && Math.abs(ball.vy) < 1.2;

/** Bounce the ball off one round bar from a to b (a post or the crossbar). */
function bounceOffBar(ball, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len2 = dx * dx + dy * dy + dz * dz;
  let t = ((ball.x - ax) * dx + (ball.y - ay) * dy + (ball.z - az) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + dx * t, cy = ay + dy * t, cz = az + dz * t;
  let nx = ball.x - cx, ny = ball.y - cy, nz = ball.z - cz;
  const d = Math.hypot(nx, ny, nz);
  const reach = BALL.radius + POST_RADIUS;
  if (d >= reach || d === 0) return false;
  nx /= d; ny /= d; nz /= d;
  const vn = ball.vx * nx + ball.vy * ny + ball.vz * nz;
  if (vn >= 0) return false;
  ball.vx -= (1 + POST_BOUNCE) * vn * nx;
  ball.vy -= (1 + POST_BOUNCE) * vn * ny;
  ball.vz -= (1 + POST_BOUNCE) * vn * nz;
  ball.x = cx + nx * reach; ball.y = cy + ny * reach; ball.z = cz + nz * reach;
  ball.spin *= 0.3;
  return true;
}

function hitWoodwork(ball) {
  const half = PITCH.goalWidth / 2;
  const h = PITCH.goalHeight;
  let hit = false;
  for (const side of [-1, 1]) {
    const gx = side * PITCH.halfLength;
    if (Math.abs(ball.x - gx) > 1.2) continue;
    hit = bounceOffBar(ball, gx, 0, -half, gx, h, -half) || hit;
    hit = bounceOffBar(ball, gx, 0, half, gx, h, half) || hit;
    hit = bounceOffBar(ball, gx, h, -half, gx, h, half) || hit;
  }
  return hit;
}

/** Once over the line inside the frame, the net box catches the ball and records where it struck. */
function catchInNet(ball) {
  const side = Math.sign(ball.x);
  const line = side * PITCH.halfLength;
  // The back net slopes from the top supports (1 m deep) down to the ground frame (full depth).
  const rise = Math.max(0, Math.min(1, ball.y / (PITCH.goalHeight - 0.08)));
  const back = line + side * (PITCH.goalDepth - (PITCH.goalDepth - 1.0) * rise);
  const half = PITCH.goalWidth / 2 - BALL.radius;
  if (Math.abs(ball.x) <= PITCH.halfLength + BALL.radius) return;
  if (Math.abs(ball.z) > PITCH.goalWidth / 2 + 0.3 || ball.y > PITCH.goalHeight + 0.3) return;
  ball.inNet = true;
  const strike = (x, y, z, power) => {
    if (!ball.netHit || power > ball.netHit.power) ball.netHit = { x, y, z, power, side, age: 0 };
  };
  if (Math.abs(ball.x) > Math.abs(back) - BALL.radius) {
    strike(ball.x, ball.y, ball.z, Math.abs(ball.vx));
    ball.x = back - side * BALL.radius;
    ball.vx *= -0.12; ball.vz *= 0.4; ball.vy *= 0.4;
  }
  if (Math.abs(ball.z) > half) {
    strike(ball.x, ball.y, ball.z, Math.abs(ball.vz));
    ball.z = Math.sign(ball.z) * half;
    ball.vz *= -0.15;
  }
  if (ball.y > PITCH.goalHeight - BALL.radius) {
    strike(ball.x, ball.y, ball.z, Math.abs(ball.vy));
    ball.y = PITCH.goalHeight - BALL.radius;
    ball.vy *= -0.1;
  }
}

/** Advance a free ball by dt. The owner's dribble moves a carried ball instead (see ball-possession.js). */
export function updateBall(ball, dt) {
  if (ball.kickLock > 0) ball.kickLock -= dt;
  if (ball.netHit) ball.netHit.age += dt;
  if (ball.owner) return;
  const airborne = ball.y > BALL.radius + 0.01 || ball.vy > 0;
  if (airborne) {
    ball.vy -= BALL.gravity * dt;
    const drag = 1 - BALL.airDrag * dt;
    ball.vx *= drag; ball.vz *= drag;
    const speed = Math.hypot(ball.vx, ball.vz);
    if (speed > 1 && ball.spin !== 0) {
      // Curl: push sideways, across the line of flight.
      const px = -ball.vz / speed, pz = ball.vx / speed;
      ball.vx += px * ball.spin * BALL.spinCurve * dt * speed * 0.12;
      ball.vz += pz * ball.spin * BALL.spinCurve * dt * speed * 0.12;
    }
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  if (ball.y < BALL.radius) {
    ball.y = BALL.radius;
    if (ball.vy < -2.2) {
      ball.vy = -ball.vy * BALL.bounce;
      ball.vx *= 0.88; ball.vz *= 0.88;
      ball.spin *= 0.5;
    } else {
      ball.vy = 0;
    }
  }
  if (ball.y <= BALL.radius + 0.001 && ball.vy === 0) {
    const speed = Math.hypot(ball.vx, ball.vz);
    if (speed > 0) {
      const slowed = Math.max(0, speed - (BALL.rollFriction + speed * 0.22) * dt);
      ball.vx *= slowed / speed; ball.vz *= slowed / speed;
    }
    ball.spin *= 1 - 2.5 * dt;
  }
  if (hitWoodwork(ball)) ball.hitWoodwork = 0.6;
  else if (ball.hitWoodwork > 0) ball.hitWoodwork -= dt;
  catchInNet(ball);
  spinTheBall(ball, dt);
}

/** The ball's visible roll, from how far it travelled this step. */
export function spinTheBall(ball, dt) {
  const speed = Math.hypot(ball.vx, ball.vz);
  if (speed > 0.05) {
    ball.rollAxisX = -ball.vz / speed;
    ball.rollAxisZ = ball.vx / speed;
    ball.roll += (speed * dt) / BALL.radius;
  }
}

/**
 * Where a free ball will be after `seconds`, by running a copy of the same physics; the AI uses it
 * to meet a pass and the keeper to read a shot.
 */
export function predictBall(ball, seconds, step = 1 / 30) {
  const ghost = { ...ball, owner: null, netHit: null };
  const points = [];
  for (let t = 0; t < seconds; t += step) {
    updateBall(ghost, step);
    points.push({ t: t + step, x: ghost.x, y: ghost.y, z: ghost.z });
  }
  return points;
}
