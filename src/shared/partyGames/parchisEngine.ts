import * as _pt from "./typesAndSeats.ts";
export var PARCHIS_START_OFFSETS = {
  yellow: 4,
  blue: 21,
  red: 38,
  green: 55
};
export var PARCHIS_SAFE_SQUARES = /* @__PURE__ */ new Set([4, 11, 16, 21, 28, 33, 38, 45, 50, 55, 62, 67]);
export function parchisGlobalSquare(color, progress) {
  if (progress < 0 || progress > 63) return null;
  return (PARCHIS_START_OFFSETS[color] + progress) % 68;
}
export function createInitialParchisState(humans, opts) {
  const players = opts?.preservedSeats ? preserveSeatsForRematch(opts.preservedSeats, humans).map((p) => ({ ...p, score: 0 })) : buildFourSeats(humans);
  const waitForHost = Boolean(opts?.waitForHost);
  const now = Date.now();
  const pieces = {
    red: [0, 1, 2, 3].map((id) => ({ id, color: "red", progress: -1 })),
    blue: [0, 1, 2, 3].map((id) => ({ id, color: "blue", progress: -1 })),
    yellow: [0, 1, 2, 3].map((id) => ({ id, color: "yellow", progress: -1 })),
    green: [0, 1, 2, 3].map((id) => ({ id, color: "green", progress: -1 }))
  };
  return {
    id: `parchis-${now}`,
    gameType: "parchis",
    status: waitForHost ? "waiting" : "playing",
    players,
    turnSeat: 0,
    dice: null,
    phase: "roll",
    consecutiveSixes: 0,
    lastMovedPieceId: null,
    bonusSteps: 0,
    pieces,
    winnerSeat: null,
    log: [
      waitForHost ? "Mesa de Parch\xEDs Espa\xF1ol (68 casillas) \xB7 Elige color y espera al anfitri\xF3n." : "Partida de Parch\xEDs Espa\xF1ol iniciada (68 casillas \xB7 Sal con 5 \xB7 Puentes y +20/+10)."
    ],
    turnDeadlineAt: waitForHost ? void 0 : now + PARTY_TURN_DECISION_MS,
    updatedAt: now
  };
}
export function countPiecesOnRingSquare(pieces, sq) {
  const found = [];
  for (const c of PARTY_COLORS) {
    for (const p of pieces[c]) {
      if (parchisGlobalSquare(c, p.progress) === sq) {
        found.push({ color: c, id: p.id });
      }
    }
  }
  return found;
}
export function hasBridgeAtRingSquare(pieces, sq) {
  const occupants = countPiecesOnRingSquare(pieces, sq);
  return occupants.length >= 2 && occupants[0].color === occupants[1].color;
}
export function canPieceAdvanceSteps(state2, color, piece, steps) {
  if (piece.progress === 71 || steps <= 0) return false;
  if (piece.progress === -1) {
    if (steps !== 5) return false;
    const startSq = PARCHIS_START_OFFSETS[color];
    const occupants = countPiecesOnRingSquare(state2.pieces, startSq);
    if (occupants.length >= 2) {
      const hasOpponent = occupants.some((o) => o.color !== color);
      return hasOpponent;
    }
    return true;
  }
  const targetProg = piece.progress + steps;
  if (targetProg > 71) return false;
  for (let step = 1; step < steps; step += 1) {
    const midProg = piece.progress + step;
    if (midProg <= 63) {
      const midSq = parchisGlobalSquare(color, midProg);
      if (midSq !== null && hasBridgeAtRingSquare(state2.pieces, midSq)) {
        return false;
      }
    }
  }
  if (targetProg <= 63) {
    const destSq = parchisGlobalSquare(color, targetProg);
    if (destSq !== null) {
      const occupants = countPiecesOnRingSquare(state2.pieces, destSq);
      if (occupants.length >= 2) return false;
    }
  } else if (targetProg <= 70) {
    const sameStepCount = state2.pieces[color].filter((p) => p.progress === targetProg).length;
    if (sameStepCount >= 2) return false;
  }
  return true;
}
export function getLegalParchisPieceIds(state2, steps) {
  const seat = state2.players[state2.turnSeat];
  if (!seat || state2.status === "finished") return [];
  const own = state2.pieces[seat.color];
  const allCandidates = own.filter((p) => canPieceAdvanceSteps(state2, seat.color, p, steps));
  if (allCandidates.length === 0) return [];
  if (steps === 5 && state2.bonusSteps === 0) {
    const inHomeExit = allCandidates.filter((p) => p.progress === -1);
    if (inHomeExit.length > 0) {
      return inHomeExit.map((p) => p.id);
    }
  }
  if (steps === 6 && state2.bonusSteps === 0) {
    const bridgePieceIds = /* @__PURE__ */ new Set();
    for (const p of own) {
      const sq = parchisGlobalSquare(seat.color, p.progress);
      if (sq !== null) {
        const sameColorHere = own.filter((other) => parchisGlobalSquare(seat.color, other.progress) === sq);
        if (sameColorHere.length >= 2) {
          for (const bp of sameColorHere) bridgePieceIds.add(bp.id);
        }
      }
    }
    if (bridgePieceIds.size > 0) {
      const bridgeMovers = allCandidates.filter((p) => bridgePieceIds.has(p.id));
      if (bridgeMovers.length > 0) {
        return bridgeMovers.map((p) => p.id);
      }
    }
  }
  return allCandidates.map((p) => p.id);
}
export function rollParchisDice(state2, actorUserId, forcedRoll) {
  if (state2.status !== "playing") {
    return {
      ok: false,
      error: state2.status === "waiting" ? "Esperando a que el anfitri\xF3n inicie la partida." : "Partida terminada."
    };
  }
  if (state2.phase !== "roll") return { ok: false, error: "Mueve una ficha antes de tirar." };
  const activeSeat = state2.players[state2.turnSeat];
  if (!activeSeat.isBot && activeSeat.userId !== actorUserId) {
    return { ok: false, error: "No es tu turno." };
  }
  const now = Date.now();
  const roll = typeof forcedRoll === "number" && forcedRoll >= 1 && forcedRoll <= 6 ? Math.floor(forcedRoll) : 1 + Math.floor(Math.random() * 6);
  const nextSixes = roll === 6 ? state2.consecutiveSixes + 1 : 0;
  if (nextSixes >= 3) {
    const nextPieces = {
      red: state2.pieces.red.map((p) => ({ ...p })),
      blue: state2.pieces.blue.map((p) => ({ ...p })),
      yellow: state2.pieces.yellow.map((p) => ({ ...p })),
      green: state2.pieces.green.map((p) => ({ ...p }))
    };
    let penaltyText = `${activeSeat.name} sac\xF3 tres 6 seguidos \xB7 pierde el turno.`;
    if (typeof state2.lastMovedPieceId === "number") {
      const penalizedPiece = nextPieces[activeSeat.color].find((p) => p.id === state2.lastMovedPieceId);
      if (penalizedPiece && penalizedPiece.progress >= 0 && penalizedPiece.progress <= 63) {
        penalizedPiece.progress = -1;
        penaltyText = `${activeSeat.name} sac\xF3 tres 6 seguidos \xB7 ficha #${penalizedPiece.id + 1} vuelve a casa.`;
      } else if (penalizedPiece && penalizedPiece.progress >= 64) {
        penaltyText = `${activeSeat.name} sac\xF3 tres 6 seguidos \xB7 ficha #${penalizedPiece.id + 1} a salvo en pasillo.`;
      }
    }
    const nextSeat = (state2.turnSeat + 1) % 4;
    return {
      ok: true,
      state: {
        ...state2,
        pieces: nextPieces,
        dice: roll,
        phase: "roll",
        consecutiveSixes: 0,
        lastMovedPieceId: null,
        turnSeat: nextSeat,
        log: [...state2.log.slice(-14), penaltyText],
        turnDeadlineAt: now + PARTY_TURN_DECISION_MS,
        updatedAt: now
      }
    };
  }
  const legal = getLegalParchisPieceIds(state2, roll);
  if (legal.length === 0) {
    const nextSeat = roll === 6 ? state2.turnSeat : (state2.turnSeat + 1) % 4;
    return {
      ok: true,
      state: {
        ...state2,
        dice: roll,
        phase: "roll",
        consecutiveSixes: roll === 6 ? nextSixes : 0,
        turnSeat: nextSeat,
        log: [
          ...state2.log.slice(-14),
          `${activeSeat.name} sac\xF3 ${roll} (sin movimiento${roll === 6 ? ", repite tirada" : ""}).`
        ],
        turnDeadlineAt: now + PARTY_TURN_DECISION_MS,
        updatedAt: now
      }
    };
  }
  return {
    ok: true,
    state: {
      ...state2,
      dice: roll,
      phase: "move",
      consecutiveSixes: nextSixes,
      log: [...state2.log.slice(-14), `${activeSeat.name} sac\xF3 un ${roll}.`],
      turnDeadlineAt: now + PARTY_TURN_DECISION_MS,
      updatedAt: now
    }
  };
}
export function moveParchisPiece(state2, actorUserId, pieceId) {
  if (state2.status !== "playing") {
    return {
      ok: false,
      error: state2.status === "waiting" ? "Esperando a que el anfitri\xF3n inicie la partida." : "Partida terminada."
    };
  }
  if (state2.phase !== "move") return { ok: false, error: "Primero tira el dado." };
  const activeSeat = state2.players[state2.turnSeat];
  if (!activeSeat.isBot && activeSeat.userId !== actorUserId) {
    return { ok: false, error: "No es tu turno." };
  }
  const steps = state2.bonusSteps > 0 ? state2.bonusSteps : state2.dice || 0;
  if (steps <= 0) return { ok: false, error: "Dado inv\xE1lido." };
  const legal = getLegalParchisPieceIds(state2, steps);
  if (!legal.includes(pieceId)) {
    return { ok: false, error: "Movimiento no permitido por las reglas del Parch\xEDs." };
  }
  const nextPieces = {
    red: state2.pieces.red.map((p) => ({ ...p })),
    blue: state2.pieces.blue.map((p) => ({ ...p })),
    yellow: state2.pieces.yellow.map((p) => ({ ...p })),
    green: state2.pieces.green.map((p) => ({ ...p }))
  };
  const targetPiece = nextPieces[activeSeat.color].find((p) => p.id === pieceId);
  const wasInBase = targetPiece.progress === -1;
  targetPiece.progress = wasInBase ? 0 : targetPiece.progress + steps;
  const logs = [...state2.log.slice(-13)];
  let nextBonus = 0;
  const landingSquare = parchisGlobalSquare(activeSeat.color, targetPiece.progress);
  if (landingSquare !== null) {
    if (wasInBase) {
      const othersAtStart = PARTY_COLORS.filter((c) => c !== activeSeat.color).flatMap(
        (c) => nextPieces[c].filter((op) => parchisGlobalSquare(c, op.progress) === landingSquare)
      );
      const totalBeforeEntry = countPiecesOnRingSquare(state2.pieces, landingSquare).length;
      if (totalBeforeEntry >= 2 && othersAtStart.length > 0) {
        const victim = othersAtStart[othersAtStart.length - 1];
        victim.progress = -1;
        nextBonus = 20;
        logs.push(`${activeSeat.name} comi\xF3 al salir en casilla segura (+20 pasos).`);
      }
    } else if (!PARCHIS_SAFE_SQUARES.has(landingSquare)) {
      for (const c of PARTY_COLORS) {
        if (c === activeSeat.color) continue;
        for (const oppPiece of nextPieces[c]) {
          if (parchisGlobalSquare(c, oppPiece.progress) === landingSquare) {
            oppPiece.progress = -1;
            nextBonus = 20;
            logs.push(`${activeSeat.name} comi\xF3 una ficha ${c} (+20 pasos extra).`);
            break;
          }
        }
        if (nextBonus === 20) break;
      }
    }
  }
  if (targetPiece.progress === 71) {
    nextBonus = Math.max(nextBonus, 10);
    logs.push(`${activeSeat.name} meti\xF3 una ficha en Meta (+10 pasos).`);
  }
  const wonNow = nextPieces[activeSeat.color].every((p) => p.progress === 71);
  if (wonNow) {
    const nextPlayers = state2.players.map(
      (pl, idx) => idx === state2.turnSeat ? { ...pl, score: pl.score + 1 } : pl
    );
    return {
      ok: true,
      finishedNow: true,
      state: {
        ...state2,
        status: "finished",
        players: nextPlayers,
        pieces: nextPieces,
        winnerSeat: state2.turnSeat,
        phase: "roll",
        bonusSteps: 0,
        lastMovedPieceId: null,
        log: [...logs, `\u{1F3C6} ${activeSeat.name} ha ganado el Parch\xEDs Espa\xF1ol!`],
        updatedAt: Date.now()
      }
    };
  }
  const now = Date.now();
  const tempState = {
    ...state2,
    pieces: nextPieces,
    bonusSteps: nextBonus,
    lastMovedPieceId: targetPiece.id
  };
  if (nextBonus > 0 && getLegalParchisPieceIds(tempState, nextBonus).length > 0) {
    return {
      ok: true,
      finishedNow: false,
      state: {
        ...tempState,
        phase: "move",
        log: logs,
        turnDeadlineAt: now + PARTY_TURN_DECISION_MS,
        updatedAt: now
      }
    };
  }
  const extraTurn = state2.dice === 6;
  const nextSeat = extraTurn ? state2.turnSeat : (state2.turnSeat + 1) % 4;
  return {
    ok: true,
    finishedNow: false,
    state: {
      ...state2,
      pieces: nextPieces,
      turnSeat: nextSeat,
      phase: "roll",
      bonusSteps: 0,
      lastMovedPieceId: extraTurn ? targetPiece.id : null,
      consecutiveSixes: extraTurn ? state2.consecutiveSixes : 0,
      log: logs,
      turnDeadlineAt: now + PARTY_TURN_DECISION_MS,
      updatedAt: now
    }
  };
}
export function chooseBotParchisAction(state2) {
  if (state2.phase === "roll") return { action: "roll_dice" };
  const steps = state2.bonusSteps > 0 ? state2.bonusSteps : state2.dice || 0;
  const legal = getLegalParchisPieceIds(state2, steps);
  if (legal.length === 0) return { action: "roll_dice" };
  const activeColor = state2.players[state2.turnSeat].color;
  const own = state2.pieces[activeColor];
  let bestId = legal[0];
  let bestScore = -999;
  for (const id of legal) {
    const p = own.find((x) => x.id === id);
    const nextProg = p.progress === -1 ? 0 : p.progress + steps;
    let score = nextProg;
    if (p.progress === -1) score += 95;
    if (nextProg === 71) score += 130;
    const sq = parchisGlobalSquare(activeColor, nextProg);
    if (sq !== null && !PARCHIS_SAFE_SQUARES.has(sq)) {
      const canCapture = PARTY_COLORS.some(
        (c) => c !== activeColor && state2.pieces[c].some((op) => parchisGlobalSquare(c, op.progress) === sq)
      );
      if (canCapture) score += 180;
    }
    if (sq !== null && PARCHIS_SAFE_SQUARES.has(sq)) score += 35;
    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }
  return { action: "move_piece", pieceId: bestId };
}

