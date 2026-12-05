export const HS_ARENA_W = 1000;
export const HS_ARENA_H = 540;
export const HS_GROUND_Y = 480;
export const HS_GOAL_W = 120;
export const HS_GOAL_H = 160;
export const HS_CROSSBAR_Y = 320; // HS_GROUND_Y - HS_GOAL_H
export const HS_POST_RADIUS = 8;
export const HS_BALL_RADIUS = 18;
export const HS_HEAD_RADIUS = 36;
export const HS_MATCH_DURATION_SEC = 90;

export type HeadSoccerSkinId = 'striker' | 'furia' | 'ninja' | 'robot' | 'golden' | 'alien';

export interface HeadSoccerSkinDef {
  id: HeadSoccerSkinId;
  name: string;
  speed: number;
  jump: number;
  kickPower: number;
  color: string;
  special: string;
}

export const HS_SKINS: HeadSoccerSkinDef[] = [
  { id: 'striker', name: 'Delantero', speed: 300, jump: 520, kickPower: 580, color: '#EF4444', special: 'Tiro Rápido' },
  { id: 'furia', name: 'Furia Roja', speed: 290, jump: 540, kickPower: 560, color: '#F59E0B', special: 'Salto Alto' },
  { id: 'ninja', name: 'Sombra', speed: 340, jump: 500, kickPower: 520, color: '#8B5CF6', special: 'Velocidad' },
  { id: 'robot', name: 'CyberBot', speed: 280, jump: 480, kickPower: 620, color: '#3B82F6', special: 'Cañonazo' },
  { id: 'golden', name: 'Balón de Oro', speed: 310, jump: 530, kickPower: 600, color: '#EAB308', special: 'Equilibrado' },
  { id: 'alien', name: 'Marciano', speed: 320, jump: 550, kickPower: 550, color: '#10B981', special: 'Antigravedad' },
];

export function getHeadSoccerSkin(id?: string): HeadSoccerSkinDef {
  return HS_SKINS.find((s) => s.id === id) || HS_SKINS[0];
}

export interface HeadSoccerInput {
  left: boolean;
  right: boolean;
  jump: boolean;
  kick: boolean;
}

export interface HeadSoccerPlayerSim {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kickTimer: number;
  skinId: HeadSoccerSkinId;
}

export interface HeadSoccerSimulation {
  arena: { w: number; h: number };
  ball: { x: number; y: number; vx: number; vy: number };
  players: [HeadSoccerPlayerSim, HeadSoccerPlayerSim];
  scores: [number, number];
  phase: 'playing' | 'goal' | 'finished';
  timeLeft: number;
}

export interface HeadSoccerSeat {
  userId: string;
  name: string;
  avatar: string;
  color: string;
  seatIndex: number;
  skinId: HeadSoccerSkinId;
  isBot: boolean;
  connected?: boolean;
}

export interface HeadSoccerOnlineState {
  id: string;
  gameType: 'head_soccer';
  status: 'waiting' | 'playing' | 'finished';
  players: [HeadSoccerSeat | null, HeadSoccerSeat | null];
  scores: [number, number];
  matchDurationSec: number;
  sim?: HeadSoccerSimulation;
  winnerSeat?: number | null;
  statusMessage?: string;
  updatedAt?: number;
}

export function createHeadSoccerSimulation(
  skin0: HeadSoccerSkinId = 'striker',
  skin1: HeadSoccerSkinId = 'furia'
): HeadSoccerSimulation {
  return {
    arena: { w: HS_ARENA_W, h: HS_ARENA_H },
    ball: { x: 500, y: 220, vx: 0, vy: 0 },
    players: [
      { x: 220, y: HS_GROUND_Y - HS_HEAD_RADIUS, vx: 0, vy: 0, kickTimer: 0, skinId: skin0 },
      { x: 780, y: HS_GROUND_Y - HS_HEAD_RADIUS, vx: 0, vy: 0, kickTimer: 0, skinId: skin1 },
    ],
    scores: [0, 0],
    phase: 'playing',
    timeLeft: HS_MATCH_DURATION_SEC,
  };
}

export function stepHeadSoccerFrame(
  sim: HeadSoccerSimulation,
  inputs: [HeadSoccerInput, HeadSoccerInput],
  dt: number = 1 / 60
): { goalScoredBy: number | null; kickHits: number } {
  let goalScoredBy: number | null = null;
  let kickHits = 0;

  // 1. Ball gravity and motion
  sim.ball.vy += 850 * dt;
  sim.ball.x += sim.ball.vx * dt;
  sim.ball.y += sim.ball.vy * dt;

  // Floor bounce
  if (sim.ball.y > HS_GROUND_Y - HS_BALL_RADIUS) {
    sim.ball.y = HS_GROUND_Y - HS_BALL_RADIUS;
    sim.ball.vy = -Math.abs(sim.ball.vy) * 0.72;
    sim.ball.vx *= 0.96;
  }
  // Ceiling
  if (sim.ball.y < HS_BALL_RADIUS) {
    sim.ball.y = HS_BALL_RADIUS;
    sim.ball.vy = Math.abs(sim.ball.vy) * 0.7;
  }

  // Left & Right goal detection or wall bounce
  if (sim.ball.y > HS_CROSSBAR_Y) {
    if (sim.ball.x < HS_GOAL_W - HS_BALL_RADIUS) {
      goalScoredBy = 1;
      sim.scores[1] += 1;
      sim.phase = 'goal';
    } else if (sim.ball.x > HS_ARENA_W - HS_GOAL_W + HS_BALL_RADIUS) {
      goalScoredBy = 0;
      sim.scores[0] += 1;
      sim.phase = 'goal';
    }
  }

  // Wall bounce if above crossbar
  if (sim.ball.y <= HS_CROSSBAR_Y) {
    if (sim.ball.x < HS_BALL_RADIUS) {
      sim.ball.x = HS_BALL_RADIUS;
      sim.ball.vx = Math.abs(sim.ball.vx) * 0.75;
    } else if (sim.ball.x > HS_ARENA_W - HS_BALL_RADIUS) {
      sim.ball.x = HS_ARENA_W - HS_BALL_RADIUS;
      sim.ball.vx = -Math.abs(sim.ball.vx) * 0.75;
    }
  }

  // 2. Players motion and inputs
  for (let i = 0; i < 2; i++) {
    const p = sim.players[i];
    const input = inputs[i];
    const skin = getHeadSoccerSkin(p.skinId);

    if (input.left) {
      p.vx = -skin.speed;
    } else if (input.right) {
      p.vx = skin.speed;
    } else {
      p.vx *= 0.8;
      if (Math.abs(p.vx) < 5) p.vx = 0;
    }

    if (input.jump && p.y >= HS_GROUND_Y - HS_HEAD_RADIUS - 1) {
      p.vy = -skin.jump;
    }

    p.vy += 1200 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (p.y > HS_GROUND_Y - HS_HEAD_RADIUS) {
      p.y = HS_GROUND_Y - HS_HEAD_RADIUS;
      p.vy = 0;
    }

    // Arena bounds
    const minX = HS_GOAL_W + HS_HEAD_RADIUS;
    const maxX = HS_ARENA_W - HS_GOAL_W - HS_HEAD_RADIUS;
    p.x = Math.max(minX, Math.min(maxX, p.x));

    if (input.kick && p.kickTimer <= 0) {
      p.kickTimer = 0.22;
    } else if (p.kickTimer > 0) {
      p.kickTimer -= dt;
    }

    // Player-Ball collision
    const dx = sim.ball.x - p.x;
    const dy = sim.ball.y - p.y;
    const dist = Math.hypot(dx, dy);
    const minDist = HS_HEAD_RADIUS + HS_BALL_RADIUS;

    if (dist > 0 && dist < minDist) {
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = minDist - dist;
      sim.ball.x += nx * overlap;
      sim.ball.y += ny * overlap;

      const kickBonus = p.kickTimer > 0 ? skin.kickPower : 180;
      const dirX = i === 0 ? 1 : -1;
      sim.ball.vx = nx * kickBonus + dirX * 120 + p.vx * 0.5;
      sim.ball.vy = ny * kickBonus - 160 + p.vy * 0.3;
      if (p.kickTimer > 0) kickHits++;
    }
  }

  return { goalScoredBy, kickHits };
}

export function chooseHeadSoccerAiInput(sim: HeadSoccerSimulation, seatIndex: number = 1): HeadSoccerInput {
  const p = sim.players[seatIndex];
  const ball = sim.ball;
  const isRightSide = seatIndex === 1;

  let left = false;
  let right = false;
  let jump = false;
  let kick = false;

  const targetX = isRightSide ? ball.x + 35 : ball.x - 35;
  if (p.x < targetX - 15) right = true;
  else if (p.x > targetX + 15) left = true;

  if (Math.hypot(ball.x - p.x, ball.y - p.y) < 140) {
    kick = true;
    if (ball.y < p.y - 10) jump = true;
  }

  return { left, right, jump, kick };
}

export function createInitialHeadSoccerOnlineState(hostPlayer: {
  id: string;
  name: string;
  avatar?: string;
  color?: string;
}): HeadSoccerOnlineState {
  return {
    id: `hs-${Date.now()}`,
    gameType: 'head_soccer',
    status: 'waiting',
    players: [
      {
        userId: hostPlayer.id,
        name: hostPlayer.name,
        avatar: hostPlayer.avatar || '⚽',
        color: hostPlayer.color || '#EF4444',
        seatIndex: 0,
        skinId: 'striker',
        isBot: false,
      },
      null,
    ],
    scores: [0, 0],
    matchDurationSec: HS_MATCH_DURATION_SEC,
  };
}

export function selectHeadSoccerSkin(
  state: HeadSoccerOnlineState,
  userId: string,
  skinId: HeadSoccerSkinId
): HeadSoccerOnlineState {
  const nextPlayers = state.players.map((p) => {
    if (p && p.userId === userId) {
      return { ...p, skinId };
    }
    return p;
  }) as [HeadSoccerSeat | null, HeadSoccerSeat | null];
  return { ...state, players: nextPlayers };
}

export function joinHeadSoccerSeat(
  state: HeadSoccerOnlineState,
  player: { id: string; name: string; avatar?: string; color?: string },
  seatIndex: number = 1
): { ok: boolean; state: HeadSoccerOnlineState; error?: string } {
  if (seatIndex < 0 || seatIndex > 1) {
    return { ok: false, state, error: 'Asiento inválido' };
  }
  const nextPlayers = [...state.players] as [HeadSoccerSeat | null, HeadSoccerSeat | null];
  nextPlayers[seatIndex] = {
    userId: player.id,
    name: player.name,
    avatar: player.avatar || '⚽',
    color: player.color || (seatIndex === 0 ? '#EF4444' : '#3B82F6'),
    seatIndex,
    skinId: seatIndex === 0 ? 'striker' : 'furia',
    isBot: false,
  };
  return { ok: true, state: { ...state, players: nextPlayers } };
}

export function startHeadSoccerMatch(
  state: HeadSoccerOnlineState
): { ok: boolean; state: HeadSoccerOnlineState } {
  const nextPlayers = [...state.players] as [HeadSoccerSeat | null, HeadSoccerSeat | null];
  if (!nextPlayers[0]) {
    nextPlayers[0] = {
      userId: 'bot-hs-0',
      name: 'Bot Local',
      avatar: '🤖',
      color: '#EF4444',
      seatIndex: 0,
      skinId: 'striker',
      isBot: true,
    };
  }
  if (!nextPlayers[1]) {
    nextPlayers[1] = {
      userId: 'bot-hs-1',
      name: 'Bot Rival',
      avatar: '🤖',
      color: '#3B82F6',
      seatIndex: 1,
      skinId: 'furia',
      isBot: true,
    };
  }
  const sim = createHeadSoccerSimulation(nextPlayers[0].skinId, nextPlayers[1].skinId);
  return {
    ok: true,
    state: {
      ...state,
      status: 'playing',
      players: nextPlayers,
      sim,
      updatedAt: Date.now(),
    },
  };
}
