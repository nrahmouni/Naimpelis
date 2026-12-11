import { chooseChapasAiShot, stepChapasPhysicsFrame } from './chapasPhysicsAndAi.ts';

export { chooseChapasAiShot, stepChapasPhysicsFrame };

export type ChapasTeam = 'A' | 'B';
export type ChapasTeamId = ChapasTeam;
export type ChapasFlagId = string;
export type FutbolChapasState = ChapasGameState;

export interface ChapasTeamPreset {
  id: string;
  name: string;
  short: string;
  primary: string;
  secondary: string;
  accent: string;
}

export interface ChapasCap {
  id: string;
  team: ChapasTeam;
  number: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface ChapasBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spinAngle: number;
}

export interface ChapasPlayerSeat {
  seatIndex: number;
  team: ChapasTeam;
  userId: string;
  name: string;
  avatar: string;
  color: string;
  isBot: boolean;
  connected: boolean;
}

export interface ChapasHumanIdentity {
  id: string;
  name: string;
  avatar?: string;
  color?: string;
}

export interface ChapasShotInput {
  capId: string;
  angle: number;
  power: number;
}

export interface ChapasLastShot extends ChapasShotInput {
  shooterUserId: string;
  turnNumber: number;
  goalScoredBy: ChapasTeam | null;
  ballTouched: boolean;
}

export interface ChapasGameState {
  id: string;
  gameType: 'chapas';
  status: 'waiting' | 'playing' | 'finished';
  players: [
    ChapasPlayerSeat | null,
    ChapasPlayerSeat | null,
    ChapasPlayerSeat | null,
    ChapasPlayerSeat | null,
  ];
  teamFlags: { A: string; B: string };
  scores: { A: number; B: number };
  goalsToWin: number;
  activeTeam: ChapasTeam;
  activeSeatIndex: number;
  turnNumber: number;
  passesUsed: number;
  maxPasses: number;
  botsEnabled: boolean;
  awaitingHostStart: boolean;
  caps: ChapasCap[];
  ball: ChapasBall;
  winnerTeam: ChapasTeam | null;
  statusMessage: string;
  lastGoalTeam: ChapasTeam | null;
  lastGoalByName: string | null;
  lastGoalAt: number;
  lastShot: ChapasLastShot | null;
  turnDeadlineAt: number;
  updatedAt: number;
}

export const CHAPAS_ARENA_W = 540;
export const CHAPAS_ARENA_H = 780;
export const CHAPAS_PITCH_LEFT = 62;
export const CHAPAS_PITCH_RIGHT = 478;
export const CHAPAS_PITCH_TOP = 64;
export const CHAPAS_PITCH_BOTTOM = 716;
export const CHAPAS_PITCH_W = CHAPAS_PITCH_RIGHT - CHAPAS_PITCH_LEFT;
export const CHAPAS_PITCH_H = CHAPAS_PITCH_BOTTOM - CHAPAS_PITCH_TOP;
export const CHAPAS_GOAL_LEFT = 202;
export const CHAPAS_GOAL_RIGHT = 338;
export const CHAPAS_GOAL_WIDTH = CHAPAS_GOAL_RIGHT - CHAPAS_GOAL_LEFT;
export const CHAPAS_GOAL_DEPTH = 36;
export const CHAPAS_GOALPOST_RADIUS = 6;
export const CHAPAS_CAP_RADIUS = 21.5;
export const CHAPAS_BALL_RADIUS = 10.5;
export const CHAPAS_MAX_SHOT_SPEED = 24.5;
export const CHAPAS_MIN_POWER = 0.08;
export const CHAPAS_GOALS_TO_WIN = 3;
export const CHAPAS_MAX_PASSES = 3;
export const CHAPAS_TURN_TIMEOUT_MS = 15_000;
export const CHAPAS_SUBSTEPS = 3;
export const CHAPAS_MAX_SIM_FRAMES = 240;

export const CHAPAS_TEAM_PRESETS: ChapasTeamPreset[] = [
  { id: 'ar', name: 'Argentina', short: 'ARG', primary: '#75AADB', secondary: '#FFFFFF', accent: '#F6B40E' },
  { id: 'es', name: 'España', short: 'ESP', primary: '#C60B1E', secondary: '#FFC400', accent: '#AD1519' },
  { id: 'br', name: 'Brasil', short: 'BRA', primary: '#009C3B', secondary: '#FFDF00', accent: '#002776' },
  { id: 'fr', name: 'Francia', short: 'FRA', primary: '#002395', secondary: '#FFFFFF', accent: '#ED2939' },
  { id: 'ma', name: 'Marruecos', short: 'MAR', primary: '#C1272D', secondary: '#006233', accent: '#F59E0B' },
  { id: 'pt', name: 'Portugal', short: 'POR', primary: '#046A38', secondary: '#DA291C', accent: '#FFE900' },
  { id: 'it', name: 'Italia', short: 'ITA', primary: '#009246', secondary: '#FFFFFF', accent: '#CE2B37' },
  { id: 'de', name: 'Alemania', short: 'ALE', primary: '#111111', secondary: '#DD0000', accent: '#FFCE00' },
];

export function isChapasFlippedForTeam(team?: ChapasTeam | null): boolean {
  return team === 'A';
}

export function orientChapasArenaPoint(
  x: number,
  y: number,
  flipped: boolean
): { x: number; y: number } {
  if (!flipped) return { x, y };
  return { x: CHAPAS_ARENA_W - x, y: CHAPAS_ARENA_H - y };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createInitialChapasCaps(): ChapasCap[] {
  const cx = CHAPAS_ARENA_W / 2;
  return [
    // Team A (Top half, defends TOP goal, attacks BOTTOM goal)
    { id: 'A-1', team: 'A', number: 1, x: cx, y: CHAPAS_PITCH_TOP + 22, vx: 0, vy: 0 },
    { id: 'A-2', team: 'A', number: 2, x: CHAPAS_PITCH_LEFT + 68, y: CHAPAS_PITCH_TOP + 118, vx: 0, vy: 0 },
    { id: 'A-3', team: 'A', number: 3, x: CHAPAS_PITCH_RIGHT - 68, y: CHAPAS_PITCH_TOP + 118, vx: 0, vy: 0 },
    { id: 'A-4', team: 'A', number: 4, x: cx - 86, y: CHAPAS_PITCH_TOP + 224, vx: 0, vy: 0 },
    { id: 'A-5', team: 'A', number: 5, x: cx + 86, y: CHAPAS_PITCH_TOP + 224, vx: 0, vy: 0 },
    { id: 'A-6', team: 'A', number: 6, x: cx, y: CHAPAS_PITCH_TOP + 278, vx: 0, vy: 0 },
    // Team B (Bottom half, defends BOTTOM goal, attacks TOP goal)
    { id: 'B-1', team: 'B', number: 1, x: cx, y: CHAPAS_PITCH_BOTTOM - 22, vx: 0, vy: 0 },
    { id: 'B-2', team: 'B', number: 2, x: CHAPAS_PITCH_RIGHT - 68, y: CHAPAS_PITCH_BOTTOM - 118, vx: 0, vy: 0 },
    { id: 'B-3', team: 'B', number: 3, x: CHAPAS_PITCH_LEFT + 68, y: CHAPAS_PITCH_BOTTOM - 118, vx: 0, vy: 0 },
    { id: 'B-4', team: 'B', number: 4, x: cx + 86, y: CHAPAS_PITCH_BOTTOM - 224, vx: 0, vy: 0 },
    { id: 'B-5', team: 'B', number: 5, x: cx - 86, y: CHAPAS_PITCH_BOTTOM - 224, vx: 0, vy: 0 },
    { id: 'B-6', team: 'B', number: 6, x: cx, y: CHAPAS_PITCH_BOTTOM - 278, vx: 0, vy: 0 },
  ];
}

export function createInitialChapasBall(): ChapasBall {
  return {
    x: CHAPAS_ARENA_W / 2,
    y: (CHAPAS_PITCH_TOP + CHAPAS_PITCH_BOTTOM) / 2,
    vx: 0,
    vy: 0,
    spinAngle: 0,
  };
}

function getChapasTeamSeats(team: ChapasTeam): [number, number] {
  return team === 'A' ? [0, 1] : [2, 3];
}

function findNextSeatInTeam(
  players: Array<ChapasPlayerSeat | null>,
  team: ChapasTeam,
  currentSeatIndex: number
): number {
  const [s0, s1] = getChapasTeamSeats(team);
  const p0 = players[s0];
  const p1 = players[s1];
  if (currentSeatIndex === s0 && p1) return s1;
  if (currentSeatIndex === s1 && p0) return s0;
  if (p0) return s0;
  if (p1) return s1;
  return s0;
}

function makeChapasBot(seatIndex: number): ChapasPlayerSeat {
  const team: ChapasTeam = seatIndex <= 1 ? 'A' : 'B';
  const botNames = ['Machupichu', 'Poca-solta', 'Botifler', 'Pallús', 'Tòtil', 'Nyicris'];
  return {
    seatIndex,
    team,
    userId: `bot-chapas-${seatIndex}`,
    name: botNames[seatIndex] || 'Bot IA',
    avatar: '🤖',
    color: team === 'A' ? '#38BDF8' : '#F43F5E',
    isBot: true,
    connected: true,
  };
}

export function createInitialChapasState(
  humans: ChapasHumanIdentity[],
  opts?: {
    waitForHost?: boolean;
    botsEnabled?: boolean;
    teamFlags?: { A: string; B: string };
  }
): ChapasGameState {
  const now = Date.now();
  const waitForHost = opts?.waitForHost ?? true;
  const botsEnabled = opts?.botsEnabled ?? true;
  const cleanHumans: ChapasHumanIdentity[] = [];
  const seen = new Set<string>();
  for (const h of humans) {
    if (!h?.id || seen.has(h.id)) continue;
    seen.add(h.id);
    cleanHumans.push(h);
    if (cleanHumans.length >= 4) break;
  }

  const players: ChapasGameState['players'] = [null, null, null, null];
  if (waitForHost) {
    if (cleanHumans[0]) {
      players[0] = {
        seatIndex: 0,
        team: 'A',
        userId: cleanHumans[0].id,
        name: cleanHumans[0].name,
        avatar: cleanHumans[0].avatar || '⚽',
        color: cleanHumans[0].color || '#38BDF8',
        isBot: false,
        connected: true,
      };
    }
    if (botsEnabled) {
      players[2] = makeChapasBot(2);
    }
  } else {
    const seatOrder = [0, 2, 1, 3];
    cleanHumans.forEach((h, i) => {
      const idx = seatOrder[i];
      const team: ChapasTeam = idx <= 1 ? 'A' : 'B';
      players[idx] = {
        seatIndex: idx,
        team,
        userId: h.id,
        name: h.name,
        avatar: h.avatar || '⚽',
        color: h.color || (team === 'A' ? '#38BDF8' : '#F43F5E'),
        isBot: false,
        connected: true,
      };
    });
    if (!players[2] && botsEnabled) players[2] = makeChapasBot(2);
    if (!players[0] && botsEnabled) players[0] = makeChapasBot(0);
  }

  const activeSeatIndex = findNextSeatInTeam(players, 'A', 1);
  const status = waitForHost ? 'waiting' : 'playing';
  return {
    id: `chapas-${now}`,
    gameType: 'chapas',
    status,
    players,
    teamFlags: opts?.teamFlags || { A: 'ar', B: 'es' },
    scores: { A: 0, B: 0 },
    goalsToWin: CHAPAS_GOALS_TO_WIN,
    activeTeam: 'A',
    activeSeatIndex,
    turnNumber: 1,
    passesUsed: 0,
    maxPasses: CHAPAS_MAX_PASSES,
    botsEnabled,
    awaitingHostStart: waitForHost,
    caps: createInitialChapasCaps(),
    ball: createInitialChapasBall(),
    winnerTeam: null,
    statusMessage: waitForHost
      ? 'Elige equipo y pulsa Play para sacar'
      : `Saque inicial · Turno de ${players[activeSeatIndex]?.name || 'Equipo A'}`,
    lastGoalTeam: null,
    lastGoalByName: null,
    lastGoalAt: 0,
    lastShot: null,
    turnDeadlineAt: status === 'playing' ? now + CHAPAS_TURN_TIMEOUT_MS : 0,
    updatedAt: now,
  };
}

export function joinChapasSeat(
  state: ChapasGameState,
  user: ChapasHumanIdentity,
  requestedSeat?: number | 'spectate',
  now = Date.now()
): { ok: true; state: ChapasGameState } | { ok: false; error: string } {
  if (state.status === 'finished') {
    return { ok: false, error: 'La partida ya terminó.' };
  }
  const nextPlayers: ChapasGameState['players'] = [
    state.players[0] ? { ...state.players[0] } : null,
    state.players[1] ? { ...state.players[1] } : null,
    state.players[2] ? { ...state.players[2] } : null,
    state.players[3] ? { ...state.players[3] } : null,
  ];

  if (requestedSeat === 'spectate') {
    if (state.status === 'playing') {
      return { ok: false, error: 'No puedes bajar a espectador con el partido iniciado.' };
    }
    for (let i = 0; i < 4; i += 1) {
      if (nextPlayers[i]?.userId === user.id) {
        nextPlayers[i] = null;
      }
    }
  } else {
    let targetIdx: number | null = typeof requestedSeat === 'number' ? requestedSeat : null;
    if (targetIdx === null) {
      const countA = [0, 1].filter((i) => nextPlayers[i] && !nextPlayers[i]?.isBot).length;
      const countB = [2, 3].filter((i) => nextPlayers[i] && !nextPlayers[i]?.isBot).length;
      const preferredOrder = countB <= countA ? [2, 3, 0, 1] : [0, 1, 2, 3];
      for (const idx of preferredOrder) {
        const seat = nextPlayers[idx];
        if (!seat || seat.isBot || seat.userId === user.id) {
          targetIdx = idx;
          break;
        }
      }
    }
    if (targetIdx === null || targetIdx < 0 || targetIdx > 3) {
      return { ok: false, error: 'Todos los puestos están ocupados por jugadores.' };
    }
    const occupiedSeat = nextPlayers[targetIdx];
    const occupiedByHuman = Boolean(
      occupiedSeat && !occupiedSeat.isBot && occupiedSeat.userId !== user.id
    );
    if (occupiedByHuman) {
      return { ok: false, error: 'Ese puesto ya está ocupado.' };
    }
    for (let i = 0; i < 4; i += 1) {
      if (i !== targetIdx && nextPlayers[i]?.userId === user.id) {
        nextPlayers[i] = null;
      }
    }
    const team: ChapasTeam = targetIdx <= 1 ? 'A' : 'B';
    nextPlayers[targetIdx] = {
      seatIndex: targetIdx,
      team,
      userId: user.id,
      name: user.name,
      avatar: user.avatar || '⚽',
      color: user.color || (team === 'A' ? '#38BDF8' : '#F43F5E'),
      isBot: false,
      connected: true,
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      players: nextPlayers,
      updatedAt: now,
    },
  };
}

export function toggleChapasBots(
  state: ChapasGameState,
  botsEnabled: boolean,
  now = Date.now()
): ChapasGameState {
  if (state.status !== 'waiting') return state;
  const nextPlayers: ChapasGameState['players'] = [
    state.players[0] ? { ...state.players[0] } : null,
    state.players[1] ? { ...state.players[1] } : null,
    state.players[2] ? { ...state.players[2] } : null,
    state.players[3] ? { ...state.players[3] } : null,
  ];
  if (!botsEnabled) {
    for (let i = 0; i < 4; i += 1) {
      if (nextPlayers[i]?.isBot) {
        nextPlayers[i] = null;
      }
    }
  } else {
    const hasA = Boolean(nextPlayers[0] || nextPlayers[1]);
    const hasB = Boolean(nextPlayers[2] || nextPlayers[3]);
    if (!hasA) nextPlayers[0] = makeChapasBot(0);
    if (!hasB) nextPlayers[2] = makeChapasBot(2);
  }
  return {
    ...state,
    botsEnabled,
    players: nextPlayers,
    updatedAt: now,
  };
}

export function updateChapasTeamFlag(
  state: ChapasGameState,
  team: ChapasTeam,
  flag: string,
  now = Date.now()
): ChapasGameState {
  if (state.status === 'finished') return state;
  return {
    ...state,
    teamFlags: {
      ...state.teamFlags,
      [team]: flag,
    },
    updatedAt: now,
  };
}

export function startChapasMatch(
  state: ChapasGameState,
  now = Date.now()
): { ok: true; state: ChapasGameState } | { ok: false; error: string } {
  if (state.status === 'playing') return { ok: true, state };
  const nextPlayers: ChapasGameState['players'] = [
    state.players[0] ? { ...state.players[0] } : null,
    state.players[1] ? { ...state.players[1] } : null,
    state.players[2] ? { ...state.players[2] } : null,
    state.players[3] ? { ...state.players[3] } : null,
  ];
  const hasA = Boolean(nextPlayers[0] || nextPlayers[1]);
  const hasB = Boolean(nextPlayers[2] || nextPlayers[3]);
  if (!hasA) {
    if (!state.botsEnabled) {
      return { ok: false, error: 'Falta un jugador en el Equipo 1 (o activa Bots).' };
    }
    nextPlayers[0] = makeChapasBot(0);
  }
  if (!hasB) {
    if (!state.botsEnabled) {
      return { ok: false, error: 'Falta un jugador en el Equipo 2 (o activa Bots).' };
    }
    nextPlayers[2] = makeChapasBot(2);
  }
  const activeSeatIndex = findNextSeatInTeam(nextPlayers, 'A', 1);
  return {
    ok: true,
    state: {
      ...state,
      players: nextPlayers,
      status: 'playing',
      awaitingHostStart: false,
      activeTeam: 'A',
      activeSeatIndex,
      turnNumber: 1,
      passesUsed: 0,
      statusMessage: `¡Pitido inicial! Turno de ${nextPlayers[activeSeatIndex]?.name || 'Equipo A'}`,
      turnDeadlineAt: now + CHAPAS_TURN_TIMEOUT_MS,
      updatedAt: now,
    },
  };
}

export function shootChapasCap(
  state: ChapasGameState,
  actorUserId: string,
  shot: ChapasShotInput,
  now = Date.now()
):
  | { ok: true; preShotState: ChapasGameState; state: ChapasGameState }
  | { ok: false; error: string } {
  if (state.status !== 'playing') {
    return { ok: false, error: 'El partido no está en juego.' };
  }
  const activeSeat = state.players[state.activeSeatIndex];
  if (!activeSeat || (!activeSeat.isBot && activeSeat.userId !== actorUserId)) {
    return { ok: false, error: 'No es tu turno.' };
  }
  const targetCapIdx = state.caps.findIndex((c) => c.id === shot.capId);
  if (targetCapIdx === -1) {
    return { ok: false, error: 'Chapa no encontrada.' };
  }
  const targetCap = state.caps[targetCapIdx];
  if (targetCap.team !== state.activeTeam) {
    return { ok: false, error: 'Solo puedes mover tus propias chapas.' };
  }

  const power = clamp(Number(shot.power) || 0, CHAPAS_MIN_POWER, 1);
  const angle = Number.isFinite(shot.angle) ? shot.angle : 0;
  const speed = power * CHAPAS_MAX_SHOT_SPEED;

  const preShotState: ChapasGameState = {
    ...state,
    caps: state.caps.map((c) => ({ ...c })),
    ball: { ...state.ball },
  };
  const simCaps = state.caps.map((c) => ({ ...c, vx: 0, vy: 0 }));
  simCaps[targetCapIdx].vx = Math.cos(angle) * speed;
  simCaps[targetCapIdx].vy = Math.sin(angle) * speed;
  const simBall = { ...state.ball, vx: 0, vy: 0 };

  let ballTouched = false;
  let goalScoredBy: ChapasTeam | null = null;
  for (let frame = 0; frame < CHAPAS_MAX_SIM_FRAMES; frame += 1) {
    const step = stepChapasPhysicsFrame(simCaps, simBall);
    if (step.ballTouched) ballTouched = true;
    if (step.goalScoredBy && !goalScoredBy) {
      goalScoredBy = step.goalScoredBy;
    }
    if (!step.anyMoving) break;
  }

  for (const c of simCaps) {
    c.vx = 0;
    c.vy = 0;
  }
  simBall.vx = 0;
  simBall.vy = 0;

  const nextScores = { ...state.scores };
  const nextTurnNumber = state.turnNumber + 1;
  let nextCaps = simCaps;
  let nextBall = simBall;
  let nextStatus: ChapasGameState['status'] = 'playing';
  let winnerTeam: ChapasTeam | null = null;
  let nextActiveTeam: ChapasTeam = state.activeTeam;
  let nextActiveSeatIndex = state.activeSeatIndex;
  let nextPassesUsed = state.passesUsed;
  let statusMessage = '';
  let lastGoalTeam = state.lastGoalTeam;
  let lastGoalByName = state.lastGoalByName;
  let lastGoalAt = state.lastGoalAt;

  if (goalScoredBy) {
    nextScores[goalScoredBy] += 1;
    lastGoalTeam = goalScoredBy;
    lastGoalByName = activeSeat.name;
    lastGoalAt = now;
    if (nextScores[goalScoredBy] >= state.goalsToWin) {
      nextStatus = 'finished';
      winnerTeam = goalScoredBy;
      const flagName =
        CHAPAS_TEAM_PRESETS.find((f) => f.id === state.teamFlags[goalScoredBy])?.name ||
        `Equipo ${goalScoredBy}`;
      statusMessage = `🏆 ¡${flagName} gana ${nextScores.A} - ${nextScores.B}!`;
    } else {
      nextCaps = createInitialChapasCaps();
      nextBall = createInitialChapasBall();
      nextActiveTeam = goalScoredBy === 'A' ? 'B' : 'A';
      nextPassesUsed = 0;
      nextActiveSeatIndex = findNextSeatInTeam(state.players, nextActiveTeam, -1);
      const flagName =
        CHAPAS_TEAM_PRESETS.find((f) => f.id === state.teamFlags[goalScoredBy])?.name ||
        `Equipo ${goalScoredBy}`;
      statusMessage = `⚽ ¡GOL de ${flagName}! Saca ${state.players[nextActiveSeatIndex]?.name || 'rival'}`;
    }
  } else if (ballTouched && state.passesUsed + 1 < state.maxPasses) {
    nextPassesUsed = state.passesUsed + 1;
    nextActiveTeam = state.activeTeam;
    nextActiveSeatIndex = findNextSeatInTeam(state.players, nextActiveTeam, state.activeSeatIndex);
    statusMessage = `Pase ${nextPassesUsed}/${state.maxPasses} · Turno de ${state.players[nextActiveSeatIndex]?.name || nextActiveTeam}`;
  } else {
    nextActiveTeam = state.activeTeam === 'A' ? 'B' : 'A';
    nextPassesUsed = 0;
    nextActiveSeatIndex = findNextSeatInTeam(state.players, nextActiveTeam, -1);
    statusMessage = `Turno de ${state.players[nextActiveSeatIndex]?.name || nextActiveTeam}`;
  }

  return {
    ok: true,
    preShotState,
    state: {
      ...state,
      status: nextStatus,
      scores: nextScores,
      activeTeam: nextActiveTeam,
      activeSeatIndex: nextActiveSeatIndex,
      turnNumber: nextTurnNumber,
      passesUsed: nextPassesUsed,
      caps: nextCaps,
      ball: nextBall,
      winnerTeam,
      statusMessage,
      lastGoalTeam,
      lastGoalByName,
      lastGoalAt,
      lastShot: {
        capId: shot.capId,
        angle,
        power,
        shooterUserId: activeSeat.userId,
        turnNumber: state.turnNumber,
        goalScoredBy,
        ballTouched,
      },
      turnDeadlineAt: nextStatus === 'playing' ? now + CHAPAS_TURN_TIMEOUT_MS : 0,
      updatedAt: now,
    },
  };
}

export function forfeitChapasMatch(
  state: ChapasGameState,
  actorUserId: string,
  now = Date.now()
): ChapasGameState | null {
  if (state.status !== 'playing') return null;
  const leaver = state.players.find((p) => p?.userId === actorUserId);
  if (!leaver) return null;
  const winnerTeam: ChapasTeam = leaver.team === 'A' ? 'B' : 'A';
  const nextScores = { ...state.scores };
  if (nextScores[winnerTeam] < state.goalsToWin) {
    nextScores[winnerTeam] = state.goalsToWin;
  }
  return {
    ...state,
    status: 'finished',
    winnerTeam,
    scores: nextScores,
    statusMessage: `🏳️ ${leaver.name} abandonó el partido`,
    turnDeadlineAt: 0,
    updatedAt: now,
  };
}
