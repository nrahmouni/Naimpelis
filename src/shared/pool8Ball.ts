export const POOL_TABLE_W = 1000;
export const POOL_TABLE_H = 500;
export const POOL_BALL_R = 14;
export const POOL_BALL_RESTITUTION = 0.94;
export const POOL_CUSHION_RESTITUTION = 0.85;
export const POOL_FIXED_DT = 1 / 120;
export const POOL_MAX_FRAME_DT = 1 / 20;
export const POOL_MIN_SHOT_POWER = 0.08;
export const POOL_HEAD_STRING_X = 250;
export const POOL_FOOT_SPOT_Y = 250;
export const POOL_DISCONNECT_GRACE_MS = 15000;

export type PoolBallGroup = 'solids' | 'stripes' | '8ball' | 'cue';
export type PoolDifficulty = 'easy' | 'medium' | 'hard';
export type PoolFoulType = 'cue_pocketed' | 'no_hit' | 'wrong_ball' | 'no_cushion' | 'off_table';
export type PoolPocketId = 'TL' | 'TM' | 'TR' | 'BL' | 'BM' | 'BR';

export interface PoolBallState {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  pocketed: boolean;
  pocketId: PoolPocketId | null;
  offTable: boolean;
  rollPhase: number;
  rollAngle: number;
}

export interface PoolShotInput {
  angle: number;
  power: number;
  spinX?: number;
  spinY?: number;
}

export interface PoolPlayerSeat {
  seatIndex: number;
  userId: string;
  name: string;
  avatar: string;
  color: string;
  isBot: boolean;
  group: PoolBallGroup | null;
}

export interface Pool8BallState {
  id: string;
  gameType: 'pool';
  status: 'waiting' | 'playing' | 'finished';
  turnSeat: number;
  players: [PoolPlayerSeat, PoolPlayerSeat];
  balls: PoolBallState[];
  winnerSeat: number | null;
  ballInHand: boolean;
  calledPocket: PoolPocketId | null;
  openTable: boolean;
  awaitingHostStart?: boolean;
  updatedAt?: number;
}

export interface PoolSimRuntime {
  balls: PoolBallState[];
  step: (dt?: number) => { moving: boolean; pocketed: number[] };
  isSettled: () => boolean;
}

export const POOL_POCKETS: Array<{ id: PoolPocketId; x: number; y: number; r: number }> = [
  { id: 'TL', x: 26, y: 26, r: 24 },
  { id: 'TM', x: 500, y: 20, r: 20 },
  { id: 'TR', x: 974, y: 26, r: 24 },
  { id: 'BL', x: 26, y: 474, r: 24 },
  { id: 'BM', x: 500, y: 480, r: 20 },
  { id: 'BR', x: 974, y: 474, r: 24 },
];

export function getBallGroup(ballId: number): PoolBallGroup {
  if (ballId === 0) return 'cue';
  if (ballId === 8) return '8ball';
  if (ballId >= 1 && ballId <= 7) return 'solids';
  return 'stripes';
}

export function createStandardRackBalls(): PoolBallState[] {
  const balls: PoolBallState[] = [];
  // Cue ball
  balls.push({
    id: 0,
    x: POOL_HEAD_STRING_X,
    y: POOL_FOOT_SPOT_Y,
    vx: 0,
    vy: 0,
    pocketed: false,
    pocketId: null,
    offTable: false,
    rollPhase: 0,
    rollAngle: 0,
  });

  // Standard 15 rack arrangement
  const rackLayout = [
    [1],
    [9, 2],
    [3, 8, 10],
    [11, 4, 12, 5],
    [6, 13, 7, 14, 15],
  ];
  const startX = 700;
  const startY = POOL_FOOT_SPOT_Y;
  const colSpacing = POOL_BALL_R * Math.sqrt(3) + 0.5;
  const rowSpacing = POOL_BALL_R * 2 + 0.5;

  for (let col = 0; col < rackLayout.length; col++) {
    const colBalls = rackLayout[col];
    const colX = startX + col * colSpacing;
    const colStartY = startY - ((colBalls.length - 1) * rowSpacing) / 2;

    for (let row = 0; row < colBalls.length; row++) {
      const bId = colBalls[row];
      balls.push({
        id: bId,
        x: colX,
        y: colStartY + row * rowSpacing,
        vx: 0,
        vy: 0,
        pocketed: false,
        pocketId: null,
        offTable: false,
        rollPhase: 0,
        rollAngle: 0,
      });
    }
  }

  return balls.sort((a, b) => a.id - b.id);
}

export function createInitialPoolState(
  players: Array<{ id: string; name: string; avatar?: string; color?: string }>,
  opts?: { waitForHost?: boolean }
): Pool8BallState {
  const p0: PoolPlayerSeat = {
    seatIndex: 0,
    userId: players[0]?.id || 'host',
    name: players[0]?.name || 'Jugador 1',
    avatar: players[0]?.avatar || '🎱',
    color: players[0]?.color || '#3B82F6',
    isBot: false,
    group: null,
  };
  const p1: PoolPlayerSeat = {
    seatIndex: 1,
    userId: players[1]?.id || 'bot-pool-rival',
    name: players[1]?.name || 'Bot Billar',
    avatar: players[1]?.avatar || '🤖',
    color: players[1]?.color || '#EF4444',
    isBot: !players[1],
    group: null,
  };

  return {
    id: `pool-${Date.now()}`,
    gameType: 'pool',
    status: opts?.waitForHost ? 'waiting' : 'playing',
    turnSeat: 0,
    players: [p0, p1],
    balls: createStandardRackBalls(),
    winnerSeat: null,
    ballInHand: false,
    calledPocket: null,
    openTable: true,
    awaitingHostStart: opts?.waitForHost,
  };
}

export function stepPoolPhysicsSubstep(
  balls: PoolBallState[],
  dt: number = POOL_FIXED_DT
): { moving: boolean; pocketed: number[] } {
  let moving = false;
  const pocketed: number[] = [];

  const CUSHION_LEFT = 40 + POOL_BALL_R;
  const CUSHION_RIGHT = 960 - POOL_BALL_R;
  const CUSHION_TOP = 40 + POOL_BALL_R;
  const CUSHION_BOTTOM = 460 - POOL_BALL_R;

  for (const b of balls) {
    if (b.pocketed) continue;

    if (Math.abs(b.vx) > 0 || Math.abs(b.vy) > 0) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= 0.992;
      b.vy *= 0.992;

      const spd = Math.hypot(b.vx, b.vy);
      if (spd < 1.5) {
        b.vx = 0;
        b.vy = 0;
      } else {
        moving = true;
      }

      // Check pocket entry
      for (const p of POOL_POCKETS) {
        if (Math.hypot(b.x - p.x, b.y - p.y) < p.r) {
          b.pocketed = true;
          b.pocketId = p.id;
          b.vx = 0;
          b.vy = 0;
          pocketed.push(b.id);
          break;
        }
      }
      if (b.pocketed) continue;

      // Cushion bounces
      if (b.x < CUSHION_LEFT) {
        b.x = CUSHION_LEFT;
        b.vx = -b.vx * POOL_CUSHION_RESTITUTION;
      } else if (b.x > CUSHION_RIGHT) {
        b.x = CUSHION_RIGHT;
        b.vx = -b.vx * POOL_CUSHION_RESTITUTION;
      }
      if (b.y < CUSHION_TOP) {
        b.y = CUSHION_TOP;
        b.vy = -b.vy * POOL_CUSHION_RESTITUTION;
      } else if (b.y > CUSHION_BOTTOM) {
        b.y = CUSHION_BOTTOM;
        b.vy = -b.vy * POOL_CUSHION_RESTITUTION;
      }
    }
  }

  // Ball-ball collisions
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const b1 = balls[i];
      const b2 = balls[j];
      if (b1.pocketed || b2.pocketed) continue;

      const dx = b2.x - b1.x;
      const dy = b2.y - b1.y;
      const dist = Math.hypot(dx, dy);
      const minDist = POOL_BALL_R * 2;

      if (dist > 0 && dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = (minDist - dist) / 2;
        b1.x -= nx * overlap;
        b1.y -= ny * overlap;
        b2.x += nx * overlap;
        b2.y += ny * overlap;

        const kx = b1.vx - b2.vx;
        const ky = b1.vy - b2.vy;
        const p = 2 * (nx * kx + ny * ky) / 2;
        b1.vx -= p * nx * POOL_BALL_RESTITUTION;
        b1.vy -= p * ny * POOL_BALL_RESTITUTION;
        b2.vx += p * nx * POOL_BALL_RESTITUTION;
        b2.vy += p * ny * POOL_BALL_RESTITUTION;
        moving = true;
      }
    }
  }

  return { moving, pocketed };
}

export function createPoolSimRuntime(balls: PoolBallState[]): PoolSimRuntime {
  const currentBalls = balls.map((b) => ({ ...b }));
  return {
    balls: currentBalls,
    step: (dt = POOL_FIXED_DT) => stepPoolPhysicsSubstep(currentBalls, dt),
    isSettled: () => currentBalls.every((b) => b.pocketed || (b.vx === 0 && b.vy === 0)),
  };
}

export function simulatePoolShot(
  balls: PoolBallState[],
  shot: PoolShotInput
): { finalBalls: PoolBallState[]; pocketedIds: number[] } {
  const sim = createPoolSimRuntime(balls);
  const cue = sim.balls.find((b) => b.id === 0);
  if (cue && !cue.pocketed) {
    const powerSpeed = Math.min(1800, Math.max(100, shot.power * 1600));
    cue.vx = Math.cos(shot.angle) * powerSpeed;
    cue.vy = Math.sin(shot.angle) * powerSpeed;
  }

  const pocketedIds: number[] = [];
  for (let frame = 0; frame < 360; frame++) {
    const res = sim.step(POOL_FIXED_DT);
    for (const id of res.pocketed) {
      if (!pocketedIds.includes(id)) pocketedIds.push(id);
    }
    if (!res.moving && frame > 10) break;
  }

  return { finalBalls: sim.balls, pocketedIds };
}

export function resolvePoolShotOutcome(
  initialBalls: PoolBallState[],
  finalBalls: PoolBallState[],
  shot: PoolShotInput,
  state: Pool8BallState
): { nextState: Pool8BallState; foul: boolean } {
  const cueBall = finalBalls.find((b) => b.id === 0);
  const cuePocketed = !cueBall || cueBall.pocketed;
  const eightBall = finalBalls.find((b) => b.id === 8);
  const eightPocketed = !eightBall || eightBall.pocketed;

  let foul = cuePocketed;
  let nextWinner = state.winnerSeat;
  let nextTurn = state.turnSeat;
  let ballInHand = false;

  if (cuePocketed) {
    foul = true;
    ballInHand = true;
    if (cueBall) {
      cueBall.pocketed = false;
      cueBall.pocketId = null;
      cueBall.x = POOL_HEAD_STRING_X;
      cueBall.y = POOL_FOOT_SPOT_Y;
      cueBall.vx = 0;
      cueBall.vy = 0;
    }
    nextTurn = (state.turnSeat + 1) % 2;
  }

  if (eightPocketed) {
    // 8-ball sunk: player wins if all their group balls were sunk without foul, else loses
    const myGroup = state.players[state.turnSeat].group;
    const remainingGroupBalls = initialBalls.filter(
      (b) => !b.pocketed && b.id !== 0 && b.id !== 8 && getBallGroup(b.id) === myGroup
    );
    if (!foul && remainingGroupBalls.length === 0) {
      nextWinner = state.turnSeat;
    } else {
      nextWinner = (state.turnSeat + 1) % 2; // Lost
    }
  }

  return {
    foul,
    nextState: {
      ...state,
      balls: finalBalls,
      turnSeat: nextWinner !== null ? state.turnSeat : nextTurn,
      winnerSeat: nextWinner,
      status: nextWinner !== null ? 'finished' : state.status,
      ballInHand,
      updatedAt: Date.now(),
    },
  };
}

export function applyPoolShot(
  state: Pool8BallState,
  shotInput: PoolShotInput
): { ok: boolean; state: Pool8BallState } {
  const { finalBalls } = simulatePoolShot(state.balls, shotInput);
  const { nextState } = resolvePoolShotOutcome(state.balls, finalBalls, shotInput, state);
  return { ok: true, state: nextState };
}

export function computePoolChecksum(balls: PoolBallState[]): string {
  return balls
    .map((b) => `${b.id}:${Math.round(b.x)}:${Math.round(b.y)}:${b.pocketed ? 1 : 0}`)
    .join('|');
}

export function choosePoolAiShot(
  state: Pool8BallState,
  difficulty: PoolDifficulty = 'medium'
): PoolShotInput {
  const cue = state.balls.find((b) => b.id === 0);
  const targets = state.balls.filter((b) => !b.pocketed && b.id !== 0);
  const target = targets[0] || { x: 500, y: 250 };
  const angle = cue ? Math.atan2(target.y - cue.y, target.x - cue.x) : 0;
  const power = difficulty === 'hard' ? 0.8 : difficulty === 'easy' ? 0.45 : 0.65;
  return { angle, power };
}

export function callPoolPocket(
  state: Pool8BallState,
  userId: string,
  pocketId: PoolPocketId
): Pool8BallState {
  return { ...state, calledPocket: pocketId, updatedAt: Date.now() };
}

export function isValidCueBallPlacement(
  balls: PoolBallState[],
  pos: { x: number; y: number }
): boolean {
  if (pos.x < 50 || pos.x > 950 || pos.y < 50 || pos.y > 450) return false;
  for (const b of balls) {
    if (!b.pocketed && b.id !== 0) {
      if (Math.hypot(b.x - pos.x, b.y - pos.y) < POOL_BALL_R * 2 + 1) return false;
    }
  }
  return true;
}

export function placePoolCueBall(
  state: Pool8BallState,
  userId: string,
  pos: { x: number; y: number }
): { ok: boolean; state: Pool8BallState } {
  if (!state.ballInHand || !isValidCueBallPlacement(state.balls, pos)) {
    return { ok: false, state };
  }
  const nextBalls = state.balls.map((b) =>
    b.id === 0 ? { ...b, x: pos.x, y: pos.y, vx: 0, vy: 0, pocketed: false } : b
  );
  return {
    ok: true,
    state: { ...state, balls: nextBalls, ballInHand: false, updatedAt: Date.now() },
  };
}

export function forfeitPoolMatch(
  state: Pool8BallState,
  userId: string
): { ok: boolean; state: Pool8BallState } {
  const forfeitingSeat = state.players.findIndex((p) => p.userId === userId);
  if (forfeitingSeat === -1) return { ok: false, state };
  const winnerSeat = (forfeitingSeat + 1) % 2;
  return {
    ok: true,
    state: { ...state, status: 'finished', winnerSeat, updatedAt: Date.now() },
  };
}

export function startPoolMatch(state: Pool8BallState): Pool8BallState {
  return {
    ...state,
    status: 'playing',
    awaitingHostStart: false,
    updatedAt: Date.now(),
  };
}

export function joinPoolSeat(
  state: Pool8BallState,
  player: { id: string; name: string; avatar?: string; color?: string },
  seat: 0 | 1 = 1
): Pool8BallState {
  const nextPlayers = [...state.players] as [PoolPlayerSeat, PoolPlayerSeat];
  nextPlayers[seat] = {
    ...nextPlayers[seat],
    userId: player.id,
    name: player.name,
    avatar: player.avatar || '🎱',
    color: player.color || (seat === 0 ? '#3B82F6' : '#EF4444'),
    isBot: false,
  };
  return { ...state, players: nextPlayers, updatedAt: Date.now() };
}

export function isOnEightBall(balls: PoolBallState[], group: PoolBallGroup | null | undefined): boolean {
  if (group !== 'solids' && group !== 'stripes') return false;
  return !balls.some((b) => !b.pocketed && b.id !== 0 && b.id !== 8 && getBallGroup(b.id) === group);
}

export function isPoolRuntimeMoving(runtime: PoolSimRuntime | null | undefined): boolean {
  if (!runtime) return false;
  if (typeof runtime.isSettled === 'function') return !runtime.isSettled();
  return runtime.balls.some((b) => !b.pocketed && (Math.abs(b.vx) > 0.01 || Math.abs(b.vy) > 0.01));
}

export function findNearestValidCueBallSpot(
  balls: PoolBallState[],
  rawX: number,
  rawY: number,
  behindHeadString: boolean = false
): { x: number; y: number } {
  const minX = 50;
  const maxX = behindHeadString ? POOL_HEAD_STRING_X : 950;
  const minY = 50;
  const maxY = 450;
  const cx = Math.max(minX, Math.min(maxX, rawX));
  const cy = Math.max(minY, Math.min(maxY, rawY));
  if (isValidCueBallPlacement(balls, { x: cx, y: cy })) return { x: cx, y: cy };
  for (let radius = 8; radius <= 240; radius += 8) {
    for (let step = 0; step < 16; step++) {
      const ang = (step / 16) * Math.PI * 2;
      const tx = Math.max(minX, Math.min(maxX, cx + Math.cos(ang) * radius));
      const ty = Math.max(minY, Math.min(maxY, cy + Math.sin(ang) * radius));
      if (isValidCueBallPlacement(balls, { x: tx, y: ty })) return { x: tx, y: ty };
    }
  }
  return { x: POOL_HEAD_STRING_X, y: POOL_FOOT_SPOT_Y };
}

export function computeAimPrediction(balls: PoolBallState[], angle: number, spinY: number = 0) {
  const cue = balls.find((b) => b.id === 0) || { x: POOL_HEAD_STRING_X, y: POOL_FOOT_SPOT_Y };
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const minX = 40 + POOL_BALL_R;
  const maxX = 960 - POOL_BALL_R;
  const minY = 40 + POOL_BALL_R;
  const maxY = 460 - POOL_BALL_R;

  let bestT = 1200;
  if (dx < -1e-6) bestT = Math.min(bestT, (minX - cue.x) / dx);
  if (dx > 1e-6) bestT = Math.min(bestT, (maxX - cue.x) / dx);
  if (dy < -1e-6) bestT = Math.min(bestT, (minY - cue.y) / dy);
  if (dy > 1e-6) bestT = Math.min(bestT, (maxY - cue.y) / dy);
  bestT = Math.max(0, bestT);

  let hitBall: PoolBallState | null = null;
  const hitR2 = (POOL_BALL_R * 2) ** 2;
  for (const b of balls) {
    if (b.id === 0 || b.pocketed) continue;
    const ocx = b.x - cue.x;
    const ocy = b.y - cue.y;
    const proj = ocx * dx + ocy * dy;
    if (proj <= 0) continue;
    const perp2 = ocx * ocx + ocy * ocy - proj * proj;
    if (perp2 > hitR2) continue;
    const tHit = proj - Math.sqrt(Math.max(0, hitR2 - perp2));
    if (tHit > 0 && tHit < bestT) {
      bestT = tHit;
      hitBall = b;
    }
  }

  const ghostX = cue.x + dx * bestT;
  const ghostY = cue.y + dy * bestT;
  if (hitBall) {
    const nx = hitBall.x - ghostX;
    const ny = hitBall.y - ghostY;
    const nLen = Math.hypot(nx, ny) || 1;
    const ux = nx / nLen;
    const uy = ny / nLen;
    const tx = -uy;
    const ty = ux;
    const dotT = dx * tx + dy * ty;
    const defDirX = (dotT >= 0 ? tx : -tx) + dx * spinY * 0.35;
    const defDirY = (dotT >= 0 ? ty : -ty) + dy * spinY * 0.35;
    const dLen = Math.hypot(defDirX, defDirY) || 1;
    return {
      ghostX,
      ghostY,
      hitType: 'ball' as const,
      hitBallId: hitBall.id,
      targetEndX: hitBall.x + ux * 110,
      targetEndY: hitBall.y + uy * 110,
      cueDeflectX: ghostX + (defDirX / dLen) * 70,
      cueDeflectY: ghostY + (defDirY / dLen) * 70,
    };
  }
  return {
    ghostX,
    ghostY,
    hitType: 'cushion' as const,
    hitBallId: null,
    targetEndX: ghostX,
    targetEndY: ghostY,
    cueDeflectX: ghostX,
    cueDeflectY: ghostY,
  };
}


