import {
  HS_ARENA_W,
  HS_BALL_RADIUS,
  HS_CROSSBAR_Y,
  HS_GOAL_W,
  HS_GROUND_Y,
  HS_HEAD_RADIUS,
  HS_MATCH_DURATION_SEC,
  HS_POST_RADIUS,
} from './headSoccerConstants.ts';

export * from './headSoccerConstants.ts';
export * from './headSoccerOnline.ts';
export type { HeadSoccerPlayerSeat as HeadSoccerSeat } from './headSoccerOnline.ts';

export interface HeadSoccerInput {
  left: boolean;
  right: boolean;
  jump: boolean;
  kick: boolean;
  superKick?: boolean;
}

export interface HeadSoccerPlayerSim {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  onGround: boolean;
  kickTimer: number;
  kickCooldown: number;
}

export interface HeadSoccerBallSim {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  superTrail: number;
}

export interface HeadSoccerSimulation {
  phase: 'playing' | 'goal' | 'finished';
  scores: [number, number];
  superCharge: [number, number];
  timeLeftSec: number;
  isGoldenGoal: boolean;
  goalBannerSide: 0 | 1 | null;
  goalResetTimer: number;
  winnerSide: 0 | 1 | null;
  netRipple: number;
  players: [HeadSoccerPlayerSim, HeadSoccerPlayerSim];
  ball: HeadSoccerBallSim;
}

export interface HeadSoccerStepEvents {
  kicked?: boolean;
  superShot?: boolean;
  headed?: boolean;
  postHit?: boolean;
  goalScoredBy?: 0 | 1;
  matchEnded?: boolean;
}

const GRAVITY = 1520;
const BALL_GRAVITY = 1180;
const PLAYER_SPEED = 365;
const JUMP_VELOCITY = -640;

function resetKickoffPositions(sim: HeadSoccerSimulation, serveToSide?: 0 | 1): void {
  sim.players[0] = {
    x: 215,
    y: HS_GROUND_Y - HS_HEAD_RADIUS,
    vx: 0,
    vy: 0,
    facing: 1,
    onGround: true,
    kickTimer: 0,
    kickCooldown: 0,
  };
  sim.players[1] = {
    x: HS_ARENA_W - 215,
    y: HS_GROUND_Y - HS_HEAD_RADIUS,
    vx: 0,
    vy: 0,
    facing: -1,
    onGround: true,
    kickTimer: 0,
    kickCooldown: 0,
  };
  sim.ball = {
    x: HS_ARENA_W / 2,
    y: 165,
    vx: serveToSide === 0 ? -90 : serveToSide === 1 ? 90 : 0,
    vy: -40,
    angle: 0,
    superTrail: 0,
  };
}

export function createHeadSoccerSimulation(
  _p1Skin?: string,
  _p2Skin?: string
): HeadSoccerSimulation {
  const sim: HeadSoccerSimulation = {
    phase: 'playing',
    scores: [0, 0],
    superCharge: [25, 25],
    timeLeftSec: HS_MATCH_DURATION_SEC,
    isGoldenGoal: false,
    goalBannerSide: null,
    goalResetTimer: 0,
    winnerSide: null,
    netRipple: 0,
    players: [
      {
        x: 215,
        y: HS_GROUND_Y - HS_HEAD_RADIUS,
        vx: 0,
        vy: 0,
        facing: 1,
        onGround: true,
        kickTimer: 0,
        kickCooldown: 0,
      },
      {
        x: HS_ARENA_W - 215,
        y: HS_GROUND_Y - HS_HEAD_RADIUS,
        vx: 0,
        vy: 0,
        facing: -1,
        onGround: true,
        kickTimer: 0,
        kickCooldown: 0,
      },
    ],
    ball: {
      x: HS_ARENA_W / 2,
      y: 165,
      vx: 0,
      vy: 0,
      angle: 0,
      superTrail: 0,
    },
  };
  resetKickoffPositions(sim);
  return sim;
}

export function stepHeadSoccerFrame(
  sim: HeadSoccerSimulation,
  inputs: [HeadSoccerInput, HeadSoccerInput],
  dtRaw: number
): HeadSoccerStepEvents {
  const events: HeadSoccerStepEvents = {};
  const dt = Math.min(0.05, Math.max(0.001, dtRaw));

  sim.netRipple = Math.max(0, sim.netRipple - dt * 1.4);
  sim.ball.superTrail = Math.max(0, sim.ball.superTrail - dt * 1.15);

  if (sim.phase === 'finished') return events;

  if (sim.phase === 'goal') {
    sim.goalResetTimer -= dt;
    // Let ball settle slightly inside net
    sim.ball.vy += BALL_GRAVITY * dt * 0.6;
    sim.ball.x += sim.ball.vx * dt;
    sim.ball.y += sim.ball.vy * dt;
    sim.ball.vx *= 0.92;
    if (sim.ball.y > HS_GROUND_Y - HS_BALL_RADIUS) {
      sim.ball.y = HS_GROUND_Y - HS_BALL_RADIUS;
      sim.ball.vy *= -0.35;
    }
    if (sim.goalResetTimer <= 0) {
      const scoredBy = sim.goalBannerSide;
      sim.goalBannerSide = null;
      if (sim.isGoldenGoal && scoredBy !== null) {
        sim.phase = 'finished';
        sim.winnerSide = scoredBy;
        events.matchEnded = true;
      } else {
        sim.phase = 'playing';
        resetKickoffPositions(sim, scoredBy === 0 ? 1 : 0);
      }
    }
    return events;
  }

  // Match clock
  if (!sim.isGoldenGoal) {
    sim.timeLeftSec = Math.max(0, sim.timeLeftSec - dt);
    if (sim.timeLeftSec <= 0) {
      if (sim.scores[0] === sim.scores[1]) {
        sim.isGoldenGoal = true;
      } else {
        sim.phase = 'finished';
        sim.winnerSide = sim.scores[0] > sim.scores[1] ? 0 : 1;
        events.matchEnded = true;
        return events;
      }
    }
  }

  // Passive super charge regeneration
  sim.superCharge[0] = Math.min(100, sim.superCharge[0] + dt * 4.2);
  sim.superCharge[1] = Math.min(100, sim.superCharge[1] + dt * 4.2);

  // Update both players
  for (let i = 0; i < 2; i += 1) {
    const p = sim.players[i];
    const inp = inputs[i];
    const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    p.vx = moveDir * PLAYER_SPEED;
    if (inp.jump && p.onGround) {
      p.vy = JUMP_VELOCITY;
      p.onGround = false;
    }

    p.kickTimer = Math.max(0, p.kickTimer - dt);
    p.kickCooldown = Math.max(0, p.kickCooldown - dt);

    const wantsSuper = Boolean(inp.superKick) && sim.superCharge[i] >= 100;
    const wantsKick = Boolean(inp.kick) || wantsSuper;

    if (wantsKick && p.kickCooldown <= 0) {
      p.kickTimer = 0.22;
      p.kickCooldown = 0.34;
      const footX = p.x + p.facing * (HS_HEAD_RADIUS + 14);
      const footY = p.y + HS_HEAD_RADIUS * 0.65;
      const distToBall = Math.hypot(sim.ball.x - footX, sim.ball.y - footY);
      if (distToBall <= HS_BALL_RADIUS + 36) {
        if (wantsSuper) {
          sim.superCharge[i] = 0;
          sim.ball.vx = p.facing * 980;
          sim.ball.vy = -210;
          sim.ball.superTrail = 1;
          events.superShot = true;
        } else {
          sim.ball.vx = p.facing * 610 + p.vx * 0.35;
          sim.ball.vy = -345 - (p.onGround ? 0 : 85);
          sim.superCharge[i] = Math.min(100, sim.superCharge[i] + 18);
          events.kicked = true;
        }
      }
    }

    p.vy += GRAVITY * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (p.y >= HS_GROUND_Y - HS_HEAD_RADIUS) {
      p.y = HS_GROUND_Y - HS_HEAD_RADIUS;
      p.vy = 0;
      p.onGround = true;
    }

    const minX = HS_GOAL_W + HS_HEAD_RADIUS;
    const maxX = HS_ARENA_W - HS_GOAL_W - HS_HEAD_RADIUS;
    if (p.x < minX) p.x = minX;
    if (p.x > maxX) p.x = maxX;
  }

  // Player-player separation
  const p0 = sim.players[0];
  const p1 = sim.players[1];
  const pdx = p1.x - p0.x;
  const pdy = p1.y - p0.y;
  const pDist = Math.hypot(pdx, pdy);
  const minPlayerDist = HS_HEAD_RADIUS * 2;
  if (pDist > 0.01 && pDist < minPlayerDist) {
    const overlap = (minPlayerDist - pDist) * 0.5;
    const nx = pdx / pDist;
    p0.x -= nx * overlap;
    p1.x += nx * overlap;
  }

  // Ball physics
  const ball = sim.ball;
  ball.vy += BALL_GRAVITY * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.vx *= 0.996;
  ball.angle += (ball.vx * dt) / Math.max(10, HS_BALL_RADIUS);

  // Ground & ceiling bounds
  if (ball.y > HS_GROUND_Y - HS_BALL_RADIUS) {
    ball.y = HS_GROUND_Y - HS_BALL_RADIUS;
    ball.vy = Math.abs(ball.vy) > 90 ? -ball.vy * 0.72 : 0;
    ball.vx *= 0.92;
  }
  if (ball.y < HS_BALL_RADIUS + 8) {
    ball.y = HS_BALL_RADIUS + 8;
    ball.vy = Math.abs(ball.vy) * 0.75;
  }

  // Goalpost crossbar circles
  const posts = [
    { x: HS_GOAL_W, y: HS_CROSSBAR_Y },
    { x: HS_ARENA_W - HS_GOAL_W, y: HS_CROSSBAR_Y },
  ];
  for (const post of posts) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const dist = Math.hypot(dx, dy);
    const minDist = HS_BALL_RADIUS + HS_POST_RADIUS;
    if (dist > 0.001 && dist < minDist) {
      const nx = dx / dist;
      const ny = dy / dist;
      ball.x = post.x + nx * minDist;
      ball.y = post.y + ny * minDist;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx -= 1.85 * dot * nx;
        ball.vy -= 1.85 * dot * ny;
        events.postHit = true;
      }
    }
  }

  // Side walls above crossbar
  if (ball.y < HS_CROSSBAR_Y) {
    if (ball.x < HS_BALL_RADIUS + 8) {
      ball.x = HS_BALL_RADIUS + 8;
      ball.vx = Math.abs(ball.vx) * 0.8;
    } else if (ball.x > HS_ARENA_W - HS_BALL_RADIUS - 8) {
      ball.x = HS_ARENA_W - HS_BALL_RADIUS - 8;
      ball.vx = -Math.abs(ball.vx) * 0.8;
    }
  }

  // Head-ball collisions
  for (let i = 0; i < 2; i += 1) {
    const p = sim.players[i];
    const dx = ball.x - p.x;
    const dy = ball.y - p.y;
    const dist = Math.hypot(dx, dy);
    const minDist = HS_HEAD_RADIUS + HS_BALL_RADIUS;
    if (dist > 0.001 && dist < minDist) {
      const nx = dx / dist;
      const ny = dy / dist;
      ball.x = p.x + nx * (minDist + 1);
      ball.y = p.y + ny * (minDist + 1);
      const relVx = ball.vx - p.vx;
      const relVy = ball.vy - p.vy;
      const vn = relVx * nx + relVy * ny;
      if (vn < 0) {
        const impulse = -1.72 * vn;
        ball.vx += impulse * nx + p.vx * 0.45;
        ball.vy += impulse * ny + p.vy * 0.35 - 75;
        const speed = Math.hypot(ball.vx, ball.vy);
        if (speed > 920) {
          ball.vx = (ball.vx / speed) * 920;
          ball.vy = (ball.vy / speed) * 920;
        }
        sim.superCharge[i] = Math.min(100, sim.superCharge[i] + 10);
        events.headed = true;
      }
    }
  }

  // Goal detection
  if (ball.y > HS_CROSSBAR_Y + HS_BALL_RADIUS * 0.4) {
    if (ball.x < HS_GOAL_W - HS_BALL_RADIUS * 0.35) {
      // Right player (1) scored in left goal
      sim.scores[1] += 1;
      sim.phase = 'goal';
      sim.goalBannerSide = 1;
      sim.goalResetTimer = 1.65;
      sim.netRipple = 1;
      sim.superCharge[0] = Math.min(100, sim.superCharge[0] + 25);
      events.goalScoredBy = 1;
    } else if (ball.x > HS_ARENA_W - HS_GOAL_W + HS_BALL_RADIUS * 0.35) {
      // Left player (0) scored in right goal
      sim.scores[0] += 1;
      sim.phase = 'goal';
      sim.goalBannerSide = 0;
      sim.goalResetTimer = 1.65;
      sim.netRipple = 1;
      sim.superCharge[1] = Math.min(100, sim.superCharge[1] + 25);
      events.goalScoredBy = 0;
    }
  }

  return events;
}

export function computeHeadSoccerAiInput(
  sim: HeadSoccerSimulation,
  side: 0 | 1 = 1
): HeadSoccerInput {
  const me = sim.players[side];
  const ball = sim.ball;
  const defendGoalX = side === 1 ? HS_ARENA_W - HS_GOAL_W - 42 : HS_GOAL_W + 42;
  const desiredOffset = side === 1 ? 30 : -30;
  const ballApproachingOwnGoal = side === 1 ? ball.x > HS_ARENA_W * 0.42 : ball.x < HS_ARENA_W * 0.58;
  const targetX = ballApproachingOwnGoal ? ball.x + desiredOffset : (defendGoalX + ball.x) * 0.5;

  const dx = targetX - me.x;
  const distToBall = Math.hypot(ball.x - me.x, ball.y - me.y);

  const left = dx < -18;
  const right = dx > 18;
  const jump =
    me.onGround &&
    Math.abs(ball.x - me.x) < 92 &&
    ball.y < me.y - 34 &&
    ball.y > HS_CROSSBAR_Y - 50;
  const inKickZone =
    distToBall < HS_HEAD_RADIUS + HS_BALL_RADIUS + 34 &&
    (side === 1 ? ball.x <= me.x + 12 : ball.x >= me.x - 12);
  const superKick = inKickZone && sim.superCharge[side] >= 100 && Math.abs(ball.y - me.y) < 42;

  return {
    left,
    right,
    jump,
    kick: inKickZone,
    superKick,
  };
}

export const chooseHeadSoccerAiInput = computeHeadSoccerAiInput;
