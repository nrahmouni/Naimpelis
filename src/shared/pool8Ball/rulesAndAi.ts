import * as _p8t from "./types.ts";
import * as _p8p from "./physics.ts";
export function createInitialPoolState(humans, opts) {
  const now = opts?.now ?? Date.now();
  const seed = opts?.seed ?? (now ^ 1597463007) >>> 0;
  const difficulty = opts?.difficulty || "medium";
  const balls = createStandardRackBalls(seed);
  const waitForHost = Boolean(opts?.waitForHost);
  const p0Src = humans[0] || {
    id: "local-p1",
    name: "Jugador 1",
    avatar: "\u{1F3B1}",
    color: "#9146FF"
  };
  const p0 = {
    seatIndex: 0,
    userId: p0Src.id,
    name: p0Src.name,
    avatar: p0Src.avatar || "\u{1F3B1}",
    color: p0Src.color || "#9146FF",
    isBot: false,
    group: null,
    connected: true
  };
  let p1 = null;
  if (opts?.offlineVsAi) {
    p1 = {
      seatIndex: 1,
      userId: "bot-pool-ai",
      name: difficulty === "hard" ? "Bot Maestro" : difficulty === "easy" ? "Bot Novato" : "Bot Billar",
      avatar: "\u{1F916}",
      color: "#10B981",
      isBot: true,
      group: null,
      connected: true
    };
  } else if (!waitForHost && humans[1]) {
    p1 = {
      seatIndex: 1,
      userId: humans[1].id,
      name: humans[1].name,
      avatar: humans[1].avatar || "\u{1F7E1}",
      color: humans[1].color || "#F59E0B",
      isBot: false,
      group: null,
      connected: true
    };
  }
  const isPlaying = !waitForHost && Boolean(p0 && p1);
  const status = isPlaying ? "playing" : "waiting";
  const phase = "AIMING";
  const base = {
    id: `pool-${seed}`,
    gameType: "pool",
    status,
    awaitingHostStart: waitForHost,
    phase,
    players: [p0, p1],
    turnSeat: 0,
    turnNumber: 1,
    isBreakShot: true,
    breakOnlyBehindHeadString: true,
    balls,
    calledPocketId: null,
    difficulty,
    winnerSeat: null,
    winReason: null,
    lastFoul: null,
    statusMessage: isPlaying ? `Saque inicial \xB7 Turno de ${p0.name}` : waitForHost ? "Esperando respuesta de los invitados en sala\u2026" : "Esperando al 2\xBA jugador en la mesa\u2026",
    turnDeadlineAt: isPlaying ? now + POOL_TURN_TIMEOUT_MS : 0,
    seed,
    checksum: 0,
    lastShot: null,
    updatedAt: now
  };
  base.checksum = computePoolChecksum(base);
  return base;
}
export function startPoolMatch(state2, now = Date.now()) {
  if (state2.status === "playing") return state2;
  const p0 = state2.players[0] || {
    seatIndex: 0,
    userId: "bot-pool-0",
    name: "Bot Billar",
    avatar: "\u{1F916}",
    color: "#9146FF",
    isBot: true,
    group: null,
    connected: true
  };
  const p1 = state2.players[1] || {
    seatIndex: 1,
    userId: "bot-pool-ai",
    name: state2.difficulty === "hard" ? "Bot Maestro" : state2.difficulty === "easy" ? "Bot Novato" : "Bot Billar",
    avatar: "\u{1F916}",
    color: "#10B981",
    isBot: true,
    group: null,
    connected: true
  };
  const next = {
    ...state2,
    status: "playing",
    awaitingHostStart: false,
    players: [p0, p1],
    statusMessage: `Saque inicial \xB7 Turno de ${p0.name}`,
    turnDeadlineAt: now + POOL_TURN_TIMEOUT_MS,
    updatedAt: now
  };
  next.checksum = computePoolChecksum(next);
  return next;
}
export function joinPoolSeat(state2, user, seatIndex, now = Date.now(), opts) {
  if (state2.status === "finished") {
    return { ok: false, error: "La partida ya termin\xF3" };
  }
  const nextPlayers = [
    state2.players[0] ? { ...state2.players[0] } : null,
    state2.players[1] ? { ...state2.players[1] } : null
  ];
  if (seatIndex === "spectate") {
    if (state2.status === "playing") {
      return { ok: false, error: "No puedes abandonar una mesa en juego desde aqu\xED" };
    }
    if (nextPlayers[0]?.userId === user.id) nextPlayers[0] = null;
    if (nextPlayers[1]?.userId === user.id) nextPlayers[1] = null;
  } else {
    const existing = nextPlayers[seatIndex];
    if (existing && !existing.isBot && existing.userId !== user.id) {
      return { ok: false, error: "Ese asiento ya est\xE1 ocupado" };
    }
    const otherIdx = seatIndex === 0 ? 1 : 0;
    if (nextPlayers[otherIdx]?.userId === user.id && state2.status === "waiting") {
      nextPlayers[otherIdx] = null;
    }
    nextPlayers[seatIndex] = {
      seatIndex,
      userId: user.id,
      name: user.name,
      avatar: user.avatar || "\u{1F3B1}",
      color: user.color || "#9146FF",
      isBot: false,
      group: existing?.group ?? null,
      connected: true
    };
  }
  const ready = Boolean(nextPlayers[0] && nextPlayers[1]);
  const keepWaiting = Boolean(opts?.keepWaiting);
  const shouldPlayNow = state2.status === "playing" || ready && !keepWaiting;
  const nextStatus = shouldPlayNow ? "playing" : "waiting";
  const next = {
    ...state2,
    status: nextStatus,
    awaitingHostStart: nextStatus === "playing" ? false : state2.awaitingHostStart,
    players: nextPlayers,
    statusMessage: nextStatus === "playing" && state2.status === "waiting" ? `Mesa completa \xB7 Saque inicial de ${nextPlayers[0].name}` : ready && keepWaiting ? `${nextPlayers[1]?.name || "Jugador 2"} se uni\xF3 a la mesa` : state2.statusMessage,
    turnDeadlineAt: nextStatus === "playing" && state2.status === "waiting" ? now + POOL_TURN_TIMEOUT_MS : state2.turnDeadlineAt,
    updatedAt: now
  };
  next.checksum = computePoolChecksum(next);
  return { ok: true, state: next };
}
export function callPoolPocket(state2, userId, pocketId, now = Date.now()) {
  if (state2.status !== "playing" || state2.phase === "GAME_OVER") {
    return { ok: false, error: "Partida no activa" };
  }
  const active = state2.players[state2.turnSeat];
  if (!active || active.userId !== userId) {
    return { ok: false, error: "No es tu turno" };
  }
  const next = {
    ...state2,
    calledPocketId: pocketId,
    updatedAt: now
  };
  next.checksum = computePoolChecksum(next);
  return { ok: true, state: next };
}
export function placePoolCueBall(state2, userId, x, y, now = Date.now()) {
  if (state2.status !== "playing") {
    return { ok: false, error: "Partida no activa" };
  }
  const active = state2.players[state2.turnSeat];
  if (!active || active.userId !== userId) {
    return { ok: false, error: "No es tu turno" };
  }
  const behindHead = state2.isBreakShot && state2.breakOnlyBehindHeadString;
  if (state2.phase !== "BALL_IN_HAND" && !(state2.isBreakShot && state2.phase === "AIMING")) {
    return { ok: false, error: "No tienes bola en mano ahora" };
  }
  if (!isValidCueBallPlacement(state2.balls, x, y, behindHead)) {
    return { ok: false, error: "Posici\xF3n de bola blanca no v\xE1lida" };
  }
  const nextBalls = state2.balls.map(
    (b) => b.id === 0 ? {
      ...b,
      x,
      y,
      vx: 0,
      vy: 0,
      pocketed: false,
      pocketId: null,
      offTable: false
    } : { ...b }
  );
  const next = {
    ...state2,
    balls: nextBalls,
    phase: state2.phase === "BALL_IN_HAND" ? "AIMING" : state2.phase,
    updatedAt: now
  };
  next.checksum = computePoolChecksum(next);
  return { ok: true, state: next };
}
export function resolvePoolShotOutcome(state2, runtime, calledPocketId, shot, now = Date.now()) {
  const shooterSeat = state2.turnSeat;
  const oppSeat = shooterSeat === 0 ? 1 : 0;
  const shooter = state2.players[shooterSeat];
  const opp = state2.players[oppSeat];
  const nextPlayers = [
    state2.players[0] ? { ...state2.players[0] } : null,
    state2.players[1] ? { ...state2.players[1] } : null
  ];
  const wasOnEight = isOnEightBall(state2.balls, shooter.group);
  const pocketedEntries = runtime.pocketedOrder;
  const pocketedIds = pocketedEntries.map((e) => e.ballId);
  const cueScratched = pocketedIds.includes(0) || runtime.offTableBallIds.includes(0);
  const eightPocketedEntry = pocketedEntries.find((e) => e.ballId === 8) || null;
  const eightOffTable = runtime.offTableBallIds.includes(8);
  let foul = null;
  if (runtime.offTableBallIds.length > 0) {
    foul = "BALL_OFF_TABLE";
  } else if (cueScratched) {
    foul = "SCRATCH";
  } else if (runtime.firstHitBallId === null) {
    foul = "NO_HIT";
  } else {
    const firstId = runtime.firstHitBallId;
    if (!state2.isBreakShot) {
      if (shooter.group === null) {
        if (firstId === 8) foul = "WRONG_FIRST_HIT";
      } else if (!wasOnEight) {
        if (getBallGroup(firstId) !== shooter.group) {
          foul = "WRONG_FIRST_HIT";
        }
      } else {
        if (firstId !== 8) {
          foul = "WRONG_FIRST_HIT";
        }
      }
    }
    if (!foul) {
      const anyObjectPocketed = pocketedIds.some((id) => id !== 0);
      if (!anyObjectPocketed && !runtime.railTouchedAfterHit) {
        foul = "NO_RAIL";
      }
    }
  }
  let resolvedBalls = runtime.balls.map((b) => ({ ...b, vx: 0, vy: 0 }));
  if (eightOffTable) {
    const next = {
      ...state2,
      status: "finished",
      phase: "GAME_OVER",
      balls: resolvedBalls,
      players: nextPlayers,
      winnerSeat: oppSeat,
      winReason: "opponent_eight_ball_foul",
      lastFoul: foul || "BALL_OFF_TABLE",
      statusMessage: `${shooter.name} sac\xF3 la bola 8 de la mesa \xB7 \xA1Gana ${opp.name}!`,
      turnDeadlineAt: 0,
      updatedAt: now
    };
    next.checksum = computePoolChecksum(next);
    return { nextState: next, foul: next.lastFoul, assignedGroup: null, turnContinued: false };
  }
  if (eightPocketedEntry) {
    if (state2.isBreakShot) {
      if (cueScratched || foul) {
        const next = {
          ...state2,
          status: "finished",
          phase: "GAME_OVER",
          balls: resolvedBalls,
          players: nextPlayers,
          winnerSeat: oppSeat,
          winReason: "opponent_eight_ball_foul",
          lastFoul: foul || "SCRATCH",
          statusMessage: `Falta en saque con bola 8 \xB7 \xA1Gana ${opp.name}!`,
          turnDeadlineAt: 0,
          updatedAt: now
        };
        next.checksum = computePoolChecksum(next);
        return { nextState: next, foul: next.lastFoul, assignedGroup: null, turnContinued: false };
      }
      resolvedBalls = respotBallOnFootSpot(resolvedBalls, 8);
    } else {
      const wrongPocket = Boolean(calledPocketId) && eightPocketedEntry.pocketId !== calledPocketId;
      const missingCall = !calledPocketId;
      if (!wasOnEight || foul !== null || wrongPocket || missingCall) {
        const reasonTxt = !wasOnEight ? `${shooter.name} meti\xF3 la bola 8 antes de tiempo` : cueScratched ? `${shooter.name} hizo scratch con la bola 8` : missingCall ? `${shooter.name} meti\xF3 la bola 8 sin cantar tronera` : wrongPocket ? `${shooter.name} meti\xF3 la bola 8 en tronera distinta` : `${shooter.name} cometi\xF3 falta al meter la bola 8`;
        const next2 = {
          ...state2,
          status: "finished",
          phase: "GAME_OVER",
          balls: resolvedBalls,
          players: nextPlayers,
          winnerSeat: oppSeat,
          winReason: "opponent_eight_ball_foul",
          lastFoul: foul,
          statusMessage: `${reasonTxt} \xB7 \xA1Gana ${opp.name}!`,
          turnDeadlineAt: 0,
          updatedAt: now
        };
        next2.checksum = computePoolChecksum(next2);
        return { nextState: next2, foul, assignedGroup: null, turnContinued: false };
      }
      const next = {
        ...state2,
        status: "finished",
        phase: "GAME_OVER",
        balls: resolvedBalls,
        players: nextPlayers,
        winnerSeat: shooterSeat,
        winReason: "eight_ball_pocketed",
        lastFoul: null,
        calledPocketId: null,
        statusMessage: `\u{1F3B1} \xA1${shooter.name} emboca la bola 8 y gana la partida!`,
        turnDeadlineAt: 0,
        updatedAt: now
      };
      next.checksum = computePoolChecksum(next);
      return { nextState: next, foul: null, assignedGroup: null, turnContinued: false };
    }
  }
  if (cueScratched) {
    const safeSpot = findNearestValidCueBallSpot(resolvedBalls, POOL_HEAD_STRING_X, POOL_FOOT_SPOT_Y, false);
    resolvedBalls = resolvedBalls.map(
      (b) => b.id === 0 ? { ...b, x: safeSpot.x, y: safeSpot.y, vx: 0, vy: 0, pocketed: false, pocketId: null, offTable: false } : b
    );
  }
  let assignedGroup = null;
  const pocketedObjectIds = pocketedIds.filter((id) => id !== 0 && id !== 8);
  const activeShooterSeat = nextPlayers[shooterSeat];
  const activeOppSeat = nextPlayers[oppSeat];
  if (!foul && !state2.isBreakShot && activeShooterSeat.group === null && pocketedObjectIds.length > 0) {
    const firstLegalObj = pocketedObjectIds[0];
    const g = getBallGroup(firstLegalObj);
    if (g) {
      assignedGroup = g;
      activeShooterSeat.group = g;
      activeOppSeat.group = g === "solids" ? "stripes" : "solids";
    }
  }
  let legalOwnPocketed = false;
  if (!foul) {
    if (state2.isBreakShot) {
      legalOwnPocketed = pocketedObjectIds.length > 0;
    } else if (activeShooterSeat.group === null) {
      legalOwnPocketed = pocketedObjectIds.length > 0;
    } else {
      legalOwnPocketed = pocketedObjectIds.some(
        (id) => getBallGroup(id) === activeShooterSeat.group
      );
    }
  }
  const nextTurnSeat = !foul && legalOwnPocketed ? shooterSeat : oppSeat;
  const nextPhase = foul ? "BALL_IN_HAND" : "AIMING";
  const foulLabelMap = {
    SCRATCH: "Falta: Bola blanca embocada (Scratch)",
    NO_HIT: "Falta: No se golpe\xF3 ninguna bola",
    WRONG_FIRST_HIT: "Falta: Se golpe\xF3 primero una bola contraria",
    NO_RAIL: "Falta: Ninguna bola toc\xF3 banda tras el impacto",
    BALL_OFF_TABLE: "Falta: Bola fuera de la mesa"
  };
  const nextActivePlayer = nextPlayers[nextTurnSeat];
  let statusMessage = "";
  if (foul) {
    statusMessage = `${foulLabelMap[foul]} \xB7 Bola en mano para ${nextActivePlayer.name}`;
  } else if (assignedGroup) {
    const grpEs = assignedGroup === "solids" ? "Lisas (1\u20137)" : "Rayadas (9\u201315)";
    statusMessage = `${shooter.name} asigna ${grpEs} y contin\xFAa`;
  } else if (legalOwnPocketed) {
    statusMessage = `\xA1Buena bola! Contin\xFAa ${shooter.name}`;
  } else {
    statusMessage = `Turno de ${nextActivePlayer.name}`;
  }
  const cueBall = resolvedBalls.find((b) => b.id === 0);
  const nextState = {
    ...state2,
    status: "playing",
    phase: nextPhase,
    players: nextPlayers,
    turnSeat: nextTurnSeat,
    turnNumber: state2.turnNumber + 1,
    isBreakShot: false,
    breakOnlyBehindHeadString: false,
    balls: resolvedBalls,
    calledPocketId: null,
    winnerSeat: null,
    winReason: null,
    lastFoul: foul,
    statusMessage,
    turnDeadlineAt: now + POOL_TURN_TIMEOUT_MS,
    lastShot: {
      shooterSeat,
      shooterUserId: shooter.userId,
      turnNumber: state2.turnNumber,
      angle: shot.angle,
      power: shot.power,
      spinX: shot.spinX,
      spinY: shot.spinY,
      calledPocketId,
      cueStartX: cueBall.x,
      cueStartY: cueBall.y,
      pocketedBallIds: pocketedIds,
      foul,
      checksum: 0,
      executedAt: now
    },
    updatedAt: now
  };
  nextState.checksum = computePoolChecksum(nextState);
  if (nextState.lastShot) {
    nextState.lastShot.checksum = nextState.checksum;
  }
  return {
    nextState,
    foul,
    assignedGroup,
    turnContinued: nextTurnSeat === shooterSeat
  };
}
export function applyPoolShot(state2, userId, shot, now = Date.now()) {
  if (state2.status !== "playing" || state2.phase === "GAME_OVER") {
    return { ok: false, error: "La partida no est\xE1 activa" };
  }
  const active = state2.players[state2.turnSeat];
  if (!active || active.userId !== userId) {
    return { ok: false, error: "No es tu turno" };
  }
  if (!Number.isFinite(shot.angle) || !Number.isFinite(shot.power)) {
    return { ok: false, error: "Par\xE1metros de tiro inv\xE1lidos" };
  }
  if (shot.power < POOL_MIN_SHOT_POWER) {
    return { ok: false, error: "Potencia insuficiente (tiro cancelado)" };
  }
  let workingState = state2;
  if (typeof shot.cueX === "number" && typeof shot.cueY === "number" && (state2.phase === "BALL_IN_HAND" || state2.isBreakShot)) {
    const behindHead = state2.isBreakShot && state2.breakOnlyBehindHeadString;
    if (isValidCueBallPlacement(state2.balls, shot.cueX, shot.cueY, behindHead)) {
      workingState = {
        ...state2,
        balls: state2.balls.map(
          (b) => b.id === 0 ? { ...b, x: shot.cueX, y: shot.cueY, pocketed: false } : b
        )
      };
    }
  }
  const effectiveCall = shot.calledPocketId ?? workingState.calledPocketId;
  const sim = simulatePoolShot(workingState.balls, shot);
  const resolved = resolvePoolShotOutcome(workingState, sim.runtime, effectiveCall, shot, now);
  return {
    ok: true,
    state: resolved.nextState,
    foul: resolved.foul,
    assignedGroup: resolved.assignedGroup,
    events: sim.events
  };
}
export function forfeitPoolMatch(state2, losingUserId, reason = "forfeit", now = Date.now()) {
  if (state2.status === "finished") return null;
  const idx = state2.players.findIndex((p) => p?.userId === losingUserId);
  if (idx === -1) return null;
  const winnerSeat = idx === 0 ? 1 : 0;
  const loser = state2.players[idx];
  const winner = state2.players[winnerSeat];
  const reasonLabel = reason === "timeout_forfeit" ? `${loser.name} agot\xF3 su tiempo` : reason === "disconnect_forfeit" ? `${loser.name} se desconect\xF3` : `${loser.name} se retir\xF3`;
  const next = {
    ...state2,
    status: "finished",
    phase: "GAME_OVER",
    winnerSeat,
    winReason: reason,
    statusMessage: `${reasonLabel} \xB7 \xA1Gana ${winner?.name || "el rival"}!`,
    turnDeadlineAt: 0,
    updatedAt: now
  };
  next.checksum = computePoolChecksum(next);
  return next;
}

