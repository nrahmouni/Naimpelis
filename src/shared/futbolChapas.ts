
export type ChapasTeamId = 'A' | 'B';
export type ChapasFlagId = 'ar' | 'es' | 'br' | 'fr' | 'ma' | 'pt' | 'it' | 'de';

export interface ChapasCap {
  id: string;
  team: ChapasTeamId;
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
  team: ChapasTeamId;
  userId: string;
  name: string;
  avatar: string;
  color: string;
  isBot: boolean;
  connected: boolean;
}

export interface ChapasShotInput {
  capId: string;
  angle: number;
  power: number;
}

export interface FutbolChapasState {
  id: string;
  gameType: 'chapas';
  status: 'waiting' | 'playing' | 'finished';
  players: [
    ChapasPlayerSeat | null,
    ChapasPlayerSeat | null,
    ChapasPlayerSeat | null,
    ChapasPlayerSeat | null,
  ];
  teamFlags: Record<ChapasTeamId, ChapasFlagId>;
  scores: Record<ChapasTeamId, number>;
  goalsToWin: number;
  activeTeam: ChapasTeamId;
  activeSeatIndex: number;
  turnNumber: number;
  passesUsed: number;
  maxPasses: number;
  botsEnabled: boolean;
  awaitingHostStart?: boolean;
  caps: ChapasCap[];
  ball: ChapasBall;
  winnerTeam: ChapasTeamId | null;
  statusMessage: string;
  lastGoalTeam: ChapasTeamId | null;
  lastGoalByName: string | null;
  lastGoalAt: number;
  lastShot: {
    capId: string;
    angle: number;
    power: number;
    shooterUserId: string;
    turnNumber: number;
    goalScoredBy: ChapasTeamId | null;
    ballTouched: boolean;
  } | null;
  turnDeadlineAt: number;
  updatedAt: number;
}

export var CHAPAS_ARENA_W = 540;
export var CHAPAS_ARENA_H = 780;
export var CHAPAS_PITCH_LEFT = 62;
export var CHAPAS_PITCH_RIGHT = 478;
export var CHAPAS_PITCH_TOP = 64;
export var CHAPAS_PITCH_BOTTOM = 716;
export var CHAPAS_PITCH_W = CHAPAS_PITCH_RIGHT - CHAPAS_PITCH_LEFT;
export var CHAPAS_PITCH_H = CHAPAS_PITCH_BOTTOM - CHAPAS_PITCH_TOP;
export var CHAPAS_GOAL_LEFT = 202;
export var CHAPAS_GOAL_RIGHT = 338;
export var CHAPAS_GOAL_WIDTH = CHAPAS_GOAL_RIGHT - CHAPAS_GOAL_LEFT;
export var CHAPAS_GOAL_DEPTH = 36;
export var CHAPAS_GOALPOST_RADIUS = 6;
export var CHAPAS_CAP_RADIUS = 21.5;
export var CHAPAS_BALL_RADIUS = 10.5;
export var CHAPAS_MAX_SHOT_SPEED = 24.5;
export var CHAPAS_MIN_POWER = 0.08;
export var CHAPAS_GOALS_TO_WIN = 3;
export var CHAPAS_MAX_PASSES = 3;
export var CHAPAS_TURN_TIMEOUT_MS = 15e3;
export var CHAPAS_SUBSTEPS = 3;
export var CHAPAS_MAX_SIM_FRAMES = 240;

export function isChapasFlippedForTeam(team?: ChapasTeamId | null): boolean {
  return team === 'A';
}

export function orientChapasArenaPoint(
  x: number,
  y: number,
  flipped: boolean
): { x: number; y: number } {
  if (!flipped) return { x, y };
  return {
    x: CHAPAS_ARENA_W - x,
    y: CHAPAS_ARENA_H - y,
  };
}

export var CHAPAS_TEAM_PRESETS: Array<{
  id: ChapasFlagId;
  name: string;
  short: string;
  primary: string;
  secondary: string;
  accent: string;
}> = [
  { id: "ar", name: "Argentina", short: "ARG", primary: "#75AADB", secondary: "#FFFFFF", accent: "#F6B40E" },
  { id: "es", name: "Espa\xF1a", short: "ESP", primary: "#C60B1E", secondary: "#FFC400", accent: "#AD1519" },
  { id: "br", name: "Brasil", short: "BRA", primary: "#009C3B", secondary: "#FFDF00", accent: "#002776" },
  { id: "fr", name: "Francia", short: "FRA", primary: "#002395", secondary: "#FFFFFF", accent: "#ED2939" },
  { id: "ma", name: "Marruecos", short: "MAR", primary: "#C1272D", secondary: "#006233", accent: "#F59E0B" },
  { id: "pt", name: "Portugal", short: "POR", primary: "#046A38", secondary: "#DA291C", accent: "#FFE900" },
  { id: "it", name: "Italia", short: "ITA", primary: "#009246", secondary: "#FFFFFF", accent: "#CE2B37" },
  { id: "de", name: "Alemania", short: "ALE", primary: "#111111", secondary: "#DD0000", accent: "#FFCE00" }
];
export function clamp2(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
export function createInitialChapasCaps() {
  const cx = CHAPAS_ARENA_W / 2;
  return [
    // Team A (Top half, defends TOP goal, attacks BOTTOM goal)
    { id: "A-1", team: "A", number: 1, x: cx, y: CHAPAS_PITCH_TOP + 22, vx: 0, vy: 0 },
    { id: "A-2", team: "A", number: 2, x: CHAPAS_PITCH_LEFT + 68, y: CHAPAS_PITCH_TOP + 118, vx: 0, vy: 0 },
    { id: "A-3", team: "A", number: 3, x: CHAPAS_PITCH_RIGHT - 68, y: CHAPAS_PITCH_TOP + 118, vx: 0, vy: 0 },
    { id: "A-4", team: "A", number: 4, x: cx - 86, y: CHAPAS_PITCH_TOP + 224, vx: 0, vy: 0 },
    { id: "A-5", team: "A", number: 5, x: cx + 86, y: CHAPAS_PITCH_TOP + 224, vx: 0, vy: 0 },
    { id: "A-6", team: "A", number: 6, x: cx, y: CHAPAS_PITCH_TOP + 278, vx: 0, vy: 0 },
    // Team B (Bottom half, defends BOTTOM goal, attacks TOP goal)
    { id: "B-1", team: "B", number: 1, x: cx, y: CHAPAS_PITCH_BOTTOM - 22, vx: 0, vy: 0 },
    { id: "B-2", team: "B", number: 2, x: CHAPAS_PITCH_RIGHT - 68, y: CHAPAS_PITCH_BOTTOM - 118, vx: 0, vy: 0 },
    { id: "B-3", team: "B", number: 3, x: CHAPAS_PITCH_LEFT + 68, y: CHAPAS_PITCH_BOTTOM - 118, vx: 0, vy: 0 },
    { id: "B-4", team: "B", number: 4, x: cx + 86, y: CHAPAS_PITCH_BOTTOM - 224, vx: 0, vy: 0 },
    { id: "B-5", team: "B", number: 5, x: cx - 86, y: CHAPAS_PITCH_BOTTOM - 224, vx: 0, vy: 0 },
    { id: "B-6", team: "B", number: 6, x: cx, y: CHAPAS_PITCH_BOTTOM - 278, vx: 0, vy: 0 }
  ];
}
export function createInitialChapasBall() {
  return {
    x: CHAPAS_ARENA_W / 2,
    y: (CHAPAS_PITCH_TOP + CHAPAS_PITCH_BOTTOM) / 2,
    vx: 0,
    vy: 0,
    spinAngle: 0
  };
}
export function getChapasTeamSeats(team) {
  return team === "A" ? [0, 1] : [2, 3];
}
export function findNextSeatInTeam(players, team, currentSeatIndex) {
  const [s0, s1] = getChapasTeamSeats(team);
  const p0 = players[s0];
  const p1 = players[s1];
  if (currentSeatIndex === s0 && p1) return s1;
  if (currentSeatIndex === s1 && p0) return s0;
  if (p0) return s0;
  if (p1) return s1;
  return s0;
}
export function makeChapasBot(seatIndex) {
  const team = seatIndex <= 1 ? "A" : "B";
  const botNames = ["Machupichu", "Poca-solta", "Botifler", "Pall\xFAs", "T\xF2til", "Nyicris"];
  return {
    seatIndex,
    team,
    userId: `bot-chapas-${seatIndex}`,
    name: botNames[seatIndex] || "Bot IA",
    avatar: "\u{1F916}",
    color: team === "A" ? "#38BDF8" : "#F43F5E",
    isBot: true,
    connected: true
  };
}
export function createInitialChapasState(humans, opts) {
  const now = Date.now();
  const waitForHost = opts?.waitForHost ?? true;
  const botsEnabled = opts?.botsEnabled ?? true;
  const cleanHumans = [];
  const seen = /* @__PURE__ */ new Set();
  for (const h of humans) {
    if (!h?.id || seen.has(h.id)) continue;
    seen.add(h.id);
    cleanHumans.push(h);
    if (cleanHumans.length >= 4) break;
  }
  const players = [null, null, null, null];
  if (waitForHost) {
    if (cleanHumans[0]) {
      players[0] = {
        seatIndex: 0,
        team: "A",
        userId: cleanHumans[0].id,
        name: cleanHumans[0].name,
        avatar: cleanHumans[0].avatar || "\u26BD",
        color: cleanHumans[0].color || "#38BDF8",
        isBot: false,
        connected: true
      };
    }
    if (botsEnabled) {
      players[2] = makeChapasBot(2);
    }
  } else {
    const seatOrder = [0, 2, 1, 3];
    cleanHumans.forEach((h, i) => {
      const idx = seatOrder[i];
      const team = idx <= 1 ? "A" : "B";
      players[idx] = {
        seatIndex: idx,
        team,
        userId: h.id,
        name: h.name,
        avatar: h.avatar || "\u26BD",
        color: h.color || (team === "A" ? "#38BDF8" : "#F43F5E"),
        isBot: false,
        connected: true
      };
    });
    if (!players[2] && botsEnabled) {
      players[2] = makeChapasBot(2);
    }
    if (!players[0] && botsEnabled) {
      players[0] = makeChapasBot(0);
    }
  }
  const activeSeatIndex = findNextSeatInTeam(players, "A", 1);
  const status = waitForHost ? "waiting" : "playing";
  return {
    id: `chapas-${now}`,
    gameType: "chapas",
    status,
    players,
    teamFlags: opts?.teamFlags || { A: "ar", B: "es" },
    scores: { A: 0, B: 0 },
    goalsToWin: CHAPAS_GOALS_TO_WIN,
    activeTeam: "A",
    activeSeatIndex,
    turnNumber: 1,
    passesUsed: 0,
    maxPasses: CHAPAS_MAX_PASSES,
    botsEnabled,
    awaitingHostStart: waitForHost,
    caps: createInitialChapasCaps(),
    ball: createInitialChapasBall(),
    winnerTeam: null,
    statusMessage: waitForHost ? "Elige equipo y pulsa Play para sacar" : `Saque inicial \xB7 Turno de ${players[activeSeatIndex]?.name || "Equipo A"}`,
    lastGoalTeam: null,
    lastGoalByName: null,
    lastGoalAt: 0,
    lastShot: null,
    turnDeadlineAt: status === "playing" ? now + CHAPAS_TURN_TIMEOUT_MS : 0,
    updatedAt: now
  };
}
export function joinChapasSeat(state2, user, requestedSeat, now = Date.now()) {
  if (state2.status === "finished") {
    return { ok: false, error: "La partida ya termin\xF3." };
  }
  const nextPlayers = [
    state2.players[0] ? { ...state2.players[0] } : null,
    state2.players[1] ? { ...state2.players[1] } : null,
    state2.players[2] ? { ...state2.players[2] } : null,
    state2.players[3] ? { ...state2.players[3] } : null
  ];
  if (requestedSeat === "spectate") {
    if (state2.status === "playing") {
      return { ok: false, error: "No puedes bajar a espectador con el partido iniciado." };
    }
    for (let i = 0; i < 4; i += 1) {
      if (nextPlayers[i]?.userId === user.id) {
        nextPlayers[i] = null;
      }
    }
  } else {
    let targetIdx = typeof requestedSeat === "number" ? requestedSeat : null;
    if (targetIdx === null) {
      const countA = [0, 1].filter((i) => nextPlayers[i] && !nextPlayers[i].isBot).length;
      const countB = [2, 3].filter((i) => nextPlayers[i] && !nextPlayers[i].isBot).length;
      const preferredOrder = countB <= countA ? [2, 3, 0, 1] : [0, 1, 2, 3];
      for (const idx of preferredOrder) {
        if (!nextPlayers[idx] || nextPlayers[idx].isBot || nextPlayers[idx].userId === user.id) {
          targetIdx = idx;
          break;
        }
      }
    }
    if (targetIdx === null) {
      return { ok: false, error: "Todos los puestos est\xE1n ocupados por jugadores." };
    }
    const occupiedByHuman = nextPlayers[targetIdx] && !nextPlayers[targetIdx].isBot && nextPlayers[targetIdx].userId !== user.id;
    if (occupiedByHuman) {
      return { ok: false, error: "Ese puesto ya est\xE1 ocupado." };
    }
    for (let i = 0; i < 4; i += 1) {
      if (i !== targetIdx && nextPlayers[i]?.userId === user.id) {
        nextPlayers[i] = null;
      }
    }
    const team = targetIdx <= 1 ? "A" : "B";
    nextPlayers[targetIdx] = {
      seatIndex: targetIdx,
      team,
      userId: user.id,
      name: user.name,
      avatar: user.avatar || "\u26BD",
      color: user.color || (team === "A" ? "#38BDF8" : "#F43F5E"),
      isBot: false,
      connected: true
    };
  }
  return {
    ok: true,
    state: {
      ...state2,
      players: nextPlayers,
      updatedAt: now
    }
  };
}
export function toggleChapasBots(state2, botsEnabled, now = Date.now()) {
  if (state2.status !== "waiting") return state2;
  const nextPlayers = [
    state2.players[0] ? { ...state2.players[0] } : null,
    state2.players[1] ? { ...state2.players[1] } : null,
    state2.players[2] ? { ...state2.players[2] } : null,
    state2.players[3] ? { ...state2.players[3] } : null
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
    ...state2,
    botsEnabled,
    players: nextPlayers,
    updatedAt: now
  };
}
export function updateChapasTeamFlag(state2, team, flag, now = Date.now()) {
  if (state2.status === "finished") return state2;
  return {
    ...state2,
    teamFlags: {
      ...state2.teamFlags,
      [team]: flag
    },
    updatedAt: now
  };
}
export function startChapasMatch(state2, now = Date.now()) {
  if (state2.status === "playing") return { ok: true, state: state2 };
  const nextPlayers = [
    state2.players[0] ? { ...state2.players[0] } : null,
    state2.players[1] ? { ...state2.players[1] } : null,
    state2.players[2] ? { ...state2.players[2] } : null,
    state2.players[3] ? { ...state2.players[3] } : null
  ];
  const hasA = Boolean(nextPlayers[0] || nextPlayers[1]);
  const hasB = Boolean(nextPlayers[2] || nextPlayers[3]);
  if (!hasA) {
    if (!state2.botsEnabled) {
      return { ok: false, error: "Falta un jugador en el Equipo 1 (o activa Bots)." };
    }
    nextPlayers[0] = makeChapasBot(0);
  }
  if (!hasB) {
    if (!state2.botsEnabled) {
      return { ok: false, error: "Falta un jugador en el Equipo 2 (o activa Bots)." };
    }
    nextPlayers[2] = makeChapasBot(2);
  }
  const activeSeatIndex = findNextSeatInTeam(nextPlayers, "A", 1);
  return {
    ok: true,
    state: {
      ...state2,
      players: nextPlayers,
      status: "playing",
      awaitingHostStart: false,
      activeTeam: "A",
      activeSeatIndex,
      turnNumber: 1,
      passesUsed: 0,
      statusMessage: `\xA1Pitido inicial! Turno de ${nextPlayers[activeSeatIndex]?.name || "Equipo A"}`,
      turnDeadlineAt: now + CHAPAS_TURN_TIMEOUT_MS,
      updatedAt: now
    }
  };
}
export function shootChapasCap(state2, actorUserId, shot, now = Date.now()) {
  if (state2.status !== "playing") {
    return { ok: false, error: "El partido no est\xE1 en juego." };
  }
  const activeSeat = state2.players[state2.activeSeatIndex];
  if (!activeSeat || !activeSeat.isBot && activeSeat.userId !== actorUserId) {
    return { ok: false, error: "No es tu turno." };
  }
  const targetCapIdx = state2.caps.findIndex((c) => c.id === shot.capId);
  if (targetCapIdx === -1) {
    return { ok: false, error: "Chapa no encontrada." };
  }
  const targetCap = state2.caps[targetCapIdx];
  if (targetCap.team !== state2.activeTeam) {
    return { ok: false, error: "Solo puedes mover tus propias chapas." };
  }
  const power = clamp2(Number(shot.power) || 0, CHAPAS_MIN_POWER, 1);
  const angle = Number.isFinite(shot.angle) ? shot.angle : 0;
  const speed = power * CHAPAS_MAX_SHOT_SPEED;
  const preShotState = {
    ...state2,
    caps: state2.caps.map((c) => ({ ...c })),
    ball: { ...state2.ball }
  };
  const simCaps = state2.caps.map((c) => ({ ...c, vx: 0, vy: 0 }));
  simCaps[targetCapIdx].vx = Math.cos(angle) * speed;
  simCaps[targetCapIdx].vy = Math.sin(angle) * speed;
  const simBall = { ...state2.ball, vx: 0, vy: 0 };
  let ballTouched = false;
  let goalScoredBy = null;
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
  const nextScores = { ...state2.scores };
  const nextTurnNumber = state2.turnNumber + 1;
  let nextCaps = simCaps;
  let nextBall = simBall;
  let nextStatus = "playing";
  let winnerTeam = null;
  let nextActiveTeam = state2.activeTeam;
  let nextActiveSeatIndex = state2.activeSeatIndex;
  let nextPassesUsed = state2.passesUsed;
  let statusMessage = "";
  let lastGoalTeam = state2.lastGoalTeam;
  let lastGoalByName = state2.lastGoalByName;
  let lastGoalAt = state2.lastGoalAt;
  if (goalScoredBy) {
    nextScores[goalScoredBy] += 1;
    lastGoalTeam = goalScoredBy;
    lastGoalByName = activeSeat.name;
    lastGoalAt = now;
    if (nextScores[goalScoredBy] >= state2.goalsToWin) {
      nextStatus = "finished";
      winnerTeam = goalScoredBy;
      const flagName = CHAPAS_TEAM_PRESETS.find((f) => f.id === state2.teamFlags[goalScoredBy])?.name || `Equipo ${goalScoredBy}`;
      statusMessage = `\u{1F3C6} \xA1${flagName} gana ${nextScores.A} - ${nextScores.B}!`;
    } else {
      nextCaps = createInitialChapasCaps();
      nextBall = createInitialChapasBall();
      nextActiveTeam = goalScoredBy === "A" ? "B" : "A";
      nextPassesUsed = 0;
      nextActiveSeatIndex = findNextSeatInTeam(state2.players, nextActiveTeam, -1);
      const flagName = CHAPAS_TEAM_PRESETS.find((f) => f.id === state2.teamFlags[goalScoredBy])?.name || `Equipo ${goalScoredBy}`;
      statusMessage = `\u26BD \xA1GOL de ${flagName}! Saca ${state2.players[nextActiveSeatIndex]?.name || "rival"}`;
    }
  } else if (ballTouched && state2.passesUsed + 1 < state2.maxPasses) {
    nextPassesUsed = state2.passesUsed + 1;
    nextActiveTeam = state2.activeTeam;
    nextActiveSeatIndex = findNextSeatInTeam(state2.players, nextActiveTeam, state2.activeSeatIndex);
    statusMessage = `Pase ${nextPassesUsed}/${state2.maxPasses} \xB7 Turno de ${state2.players[nextActiveSeatIndex]?.name || nextActiveTeam}`;
  } else {
    nextActiveTeam = state2.activeTeam === "A" ? "B" : "A";
    nextPassesUsed = 0;
    nextActiveSeatIndex = findNextSeatInTeam(state2.players, nextActiveTeam, -1);
    statusMessage = `Turno de ${state2.players[nextActiveSeatIndex]?.name || nextActiveTeam}`;
  }
  return {
    ok: true,
    preShotState,
    state: {
      ...state2,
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
        turnNumber: state2.turnNumber,
        goalScoredBy,
        ballTouched
      },
      turnDeadlineAt: nextStatus === "playing" ? now + CHAPAS_TURN_TIMEOUT_MS : 0,
      updatedAt: now
    }
  };
}
export function forfeitChapasMatch(state2, actorUserId, now = Date.now()) {
  if (state2.status !== "playing") return null;
  const leaver = state2.players.find((p) => p?.userId === actorUserId);
  if (!leaver) return null;
  const winnerTeam = leaver.team === "A" ? "B" : "A";
  const nextScores = { ...state2.scores };
  if (nextScores[winnerTeam] < state2.goalsToWin) {
    nextScores[winnerTeam] = state2.goalsToWin;
  }
  return {
    ...state2,
    status: "finished",
    winnerTeam,
    scores: nextScores,
    statusMessage: `\u{1F3F3}\uFE0F ${leaver.name} abandon\xF3 el partido`,
    turnDeadlineAt: 0,
    updatedAt: now
  };
}


export interface ChapasPhysicsStepResult {
  anyMoving: boolean;
  ballTouched: boolean;
  goalScoredBy: ChapasTeamId | null;
  capHitCount: number;
  ballHitCount: number;
}

export function stepChapasPhysicsFrame(
  caps: ChapasCap[],
  ball: ChapasBall
): ChapasPhysicsStepResult {
  let anyMoving = false;
  let ballTouched = false;
  let goalScoredBy: ChapasTeamId | null = null;
  let capHitCount = 0;
  let ballHitCount = 0;

  const FRICTION_CAP = 0.985;
  const FRICTION_BALL = 0.988;
  const STOP_EPSILON = 0.05;

  for (const cap of caps) {
    if (Math.abs(cap.vx) > 0 || Math.abs(cap.vy) > 0) {
      cap.x += cap.vx;
      cap.y += cap.vy;
      cap.vx *= FRICTION_CAP;
      cap.vy *= FRICTION_CAP;
      if (Math.hypot(cap.vx, cap.vy) < STOP_EPSILON) {
        cap.vx = 0;
        cap.vy = 0;
      } else {
        anyMoving = true;
      }

      const minX = CHAPAS_PITCH_LEFT + CHAPAS_CAP_RADIUS;
      const maxX = CHAPAS_PITCH_RIGHT - CHAPAS_CAP_RADIUS;
      const minY = CHAPAS_PITCH_TOP + CHAPAS_CAP_RADIUS;
      const maxY = CHAPAS_PITCH_BOTTOM - CHAPAS_CAP_RADIUS;

      if (cap.x < minX) {
        cap.x = minX;
        cap.vx = -cap.vx * 0.7;
      } else if (cap.x > maxX) {
        cap.x = maxX;
        cap.vx = -cap.vx * 0.7;
      }
      if (cap.y < minY) {
        cap.y = minY;
        cap.vy = -cap.vy * 0.7;
      } else if (cap.y > maxY) {
        cap.y = maxY;
        cap.vy = -cap.vy * 0.7;
      }
    }
  }

  if (Math.abs(ball.vx) > 0 || Math.abs(ball.vy) > 0) {
    ball.x += ball.vx;
    ball.y += ball.vy;
    ball.vx *= FRICTION_BALL;
    ball.vy *= FRICTION_BALL;
    ball.spinAngle = (ball.spinAngle + (ball.vx + ball.vy) * 0.1) % (Math.PI * 2);

    if (Math.hypot(ball.vx, ball.vy) < STOP_EPSILON) {
      ball.vx = 0;
      ball.vy = 0;
    } else {
      anyMoving = true;
    }

    const isGoalX = ball.x >= CHAPAS_GOAL_LEFT && ball.x <= CHAPAS_GOAL_RIGHT;
    if (isGoalX) {
      if (ball.y < CHAPAS_PITCH_TOP - CHAPAS_BALL_RADIUS) {
        goalScoredBy = 'B';
      } else if (ball.y > CHAPAS_PITCH_BOTTOM + CHAPAS_BALL_RADIUS) {
        goalScoredBy = 'A';
      }
    }

    if (!goalScoredBy) {
      const minX = CHAPAS_PITCH_LEFT + CHAPAS_BALL_RADIUS;
      const maxX = CHAPAS_PITCH_RIGHT - CHAPAS_BALL_RADIUS;
      const minY = CHAPAS_PITCH_TOP + CHAPAS_BALL_RADIUS;
      const maxY = CHAPAS_PITCH_BOTTOM - CHAPAS_BALL_RADIUS;

      if (ball.x < minX) {
        ball.x = minX;
        ball.vx = -ball.vx * 0.8;
      } else if (ball.x > maxX) {
        ball.x = maxX;
        ball.vx = -ball.vx * 0.8;
      }
      if (!isGoalX) {
        if (ball.y < minY) {
          ball.y = minY;
          ball.vy = -ball.vy * 0.8;
        } else if (ball.y > maxY) {
          ball.y = maxY;
          ball.vy = -ball.vy * 0.8;
        }
      }
    }
  }

  for (let i = 0; i < caps.length; i++) {
    for (let j = i + 1; j < caps.length; j++) {
      const c1 = caps[i];
      const c2 = caps[j];
      const dx = c2.x - c1.x;
      const dy = c2.y - c1.y;
      const dist = Math.hypot(dx, dy);
      const minDist = CHAPAS_CAP_RADIUS * 2;
      if (dist > 0 && dist < minDist) {
        capHitCount++;
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = (minDist - dist) / 2;
        c1.x -= nx * overlap;
        c1.y -= ny * overlap;
        c2.x += nx * overlap;
        c2.y += ny * overlap;

        const kx = c1.vx - c2.vx;
        const ky = c1.vy - c2.vy;
        const p = 2 * (nx * kx + ny * ky) / 2;
        c1.vx -= p * nx * 0.85;
        c1.vy -= p * ny * 0.85;
        c2.vx += p * nx * 0.85;
        c2.vy += p * ny * 0.85;
        anyMoving = true;
      }
    }
  }

  for (const cap of caps) {
    const dx = ball.x - cap.x;
    const dy = ball.y - cap.y;
    const dist = Math.hypot(dx, dy);
    const minDist = CHAPAS_CAP_RADIUS + CHAPAS_BALL_RADIUS;
    if (dist > 0 && dist < minDist) {
      ballTouched = true;
      ballHitCount++;
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = minDist - dist;
      ball.x += nx * overlap;
      ball.y += ny * overlap;

      const relVx = ball.vx - cap.vx;
      const relVy = ball.vy - cap.vy;
      const dot = relVx * nx + relVy * ny;
      if (dot < 0) {
        ball.vx -= 1.6 * dot * nx;
        ball.vy -= 1.6 * dot * ny;
        cap.vx += 0.4 * dot * nx;
        cap.vy += 0.4 * dot * ny;
      }
      anyMoving = true;
    }
  }

  return { anyMoving, ballTouched, goalScoredBy, capHitCount, ballHitCount };
}

export function chooseChapasAiShot(state: FutbolChapasState): ChapasShotInput | null {
  const myCaps = state.caps.filter((c) => c.team === state.activeTeam);
  if (myCaps.length === 0) return null;

  let bestCap = myCaps[0];
  let minDist = Infinity;
  for (const c of myCaps) {
    const d = Math.hypot(state.ball.x - c.x, state.ball.y - c.y);
    if (d < minDist) {
      minDist = d;
      bestCap = c;
    }
  }

  const angle = Math.atan2(state.ball.y - bestCap.y, state.ball.x - bestCap.x);
  return {
    capId: bestCap.id,
    angle,
    power: 0.65,
  };
}
