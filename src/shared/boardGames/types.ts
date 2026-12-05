export var BOARD_TURN_DECISION_MS = 15e3;
export function cloneBoard(board) {
  return board.map((row) => [...row]);
}
export function inBounds(r, c) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}
export function coordLabel(r, c) {
  const files = "abcdefgh";
  return `${files[c] || "?"}${8 - r}`;
}
export function getPieceSide(piece) {
  if (!piece) return null;
  if (piece === "w" || piece === "W" || piece.startsWith("w")) return "w";
  if (piece === "b" || piece === "B" || piece.startsWith("b")) return "b";
  return null;
}
export function createInitialCheckersBoard() {
  const board = Array.from(
    { length: 8 },
    () => Array(8).fill(null)
  );
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      if ((r + c) % 2 === 1) {
        if (r < 3) board[r][c] = "b";
        else if (r > 4) board[r][c] = "w";
      }
    }
  }
  return board;
}
export function createInitialChessBoard() {
  return [
    ["bR", "bN", "bB", "bQ", "bK", "bB", "bN", "bR"],
    ["bP", "bP", "bP", "bP", "bP", "bP", "bP", "bP"],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    ["wP", "wP", "wP", "wP", "wP", "wP", "wP", "wP"],
    ["wR", "wN", "wB", "wQ", "wK", "wB", "wN", "wR"]
  ];
}
export function createInitialConnect4Board() {
  return Array.from({ length: 6 }, () => Array(7).fill(null));
}
export function withClockTick(state2, now) {
  if (!state2.clockMinutes || !state2.clocksMs || !state2.turnStartedAt || state2.status !== "playing") {
    return { clocksMs: state2.clocksMs };
  }
  const elapsed = Math.max(0, now - state2.turnStartedAt);
  const nextClocks = {
    w: state2.clocksMs.w,
    b: state2.clocksMs.b
  };
  nextClocks[state2.turn] = Math.max(0, nextClocks[state2.turn] - elapsed);
  return {
    clocksMs: nextClocks,
    timedOutSide: nextClocks[state2.turn] <= 0 ? state2.turn : void 0
  };
}
export function appendHistoryEntry(state2, winner, reason, players) {
  const winnerName = winner === "draw" ? "Empate" : players[winner]?.name || (winner === "w" ? "Jugador 1" : "Jugador 2");
  return [
    ...(state2.matchHistory || []).slice(-14),
    {
      id: `mh-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      gameType: state2.gameType,
      winnerName,
      winnerSide: winner,
      reason: reason || null,
      endedAt: Date.now()
    }
  ];
}
export function createInitialBoardGameState(gameType, starter, soloLocal = false, existingScores, clockMinutes = 0, existingMatchHistory = [], waitForHost = false) {
  const starterSeat = starter ? {
    userId: starter.id,
    name: starter.name,
    avatar: starter.avatar || "\u{1F3AE}",
    color: starter.color || "#9146FF",
    score: existingScores?.w ?? 0
  } : null;
  const now = Date.now();
  const initialClockMs = clockMinutes > 0 ? clockMinutes * 60 * 1e3 : 0;
  const startImmediately = soloLocal && !waitForHost;
  return {
    id: `game-${now}-${Math.random().toString(36).slice(2, 6)}`,
    gameType,
    status: startImmediately ? "playing" : "waiting",
    board: gameType === "chess" ? createInitialChessBoard() : gameType === "connect4" ? createInitialConnect4Board() : createInitialCheckersBoard(),
    turn: "w",
    players: {
      w: starterSeat,
      b: soloLocal && starterSeat ? { ...starterSeat, score: existingScores?.b ?? 0 } : null
    },
    winner: null,
    winReason: null,
    inCheck: null,
    lastMove: null,
    moveHistory: [],
    castlingRights: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    mustContinueFrom: null,
    soloLocal,
    awaitingHostStart: waitForHost,
    ...clockMinutes > 0 ? {
      clockMinutes,
      clocksMs: { w: initialClockMs, b: initialClockMs },
      turnStartedAt: now
    } : {},
    ...startImmediately ? { turnDeadlineAt: now + BOARD_TURN_DECISION_MS } : {},
    matchHistory: existingMatchHistory.slice(-15),
    updatedAt: now
  };
}
export function joinGameSeat(state2, user, side) {
  const nextPlayers = {
    w: state2.players.w ? { ...state2.players.w } : null,
    b: state2.players.b ? { ...state2.players.b } : null
  };
  if (side === "spectate") {
    if (nextPlayers.w?.userId === user.id) nextPlayers.w = null;
    if (nextPlayers.b?.userId === user.id) nextPlayers.b = null;
  } else {
    const prevScore = (nextPlayers[side]?.userId === user.id ? nextPlayers[side]?.score : 0) || 0;
    const otherSide = side === "w" ? "b" : "w";
    if (!state2.soloLocal && nextPlayers[otherSide]?.userId === user.id) {
      nextPlayers[otherSide] = null;
    }
    nextPlayers[side] = {
      userId: user.id,
      name: user.name,
      avatar: user.avatar || "\u{1F3AE}",
      color: user.color || "#9146FF",
      score: prevScore
    };
  }
  const bothSeated = Boolean(nextPlayers.w && nextPlayers.b);
  const nextSolo = Boolean(nextPlayers.w && nextPlayers.b && nextPlayers.w.userId === nextPlayers.b.userId) || state2.soloLocal && !(nextPlayers.w && nextPlayers.b && nextPlayers.w.userId !== nextPlayers.b.userId);
  const now = Date.now();
  const nextStatus = state2.status === "finished" ? "finished" : state2.awaitingHostStart && state2.status === "waiting" ? "waiting" : bothSeated || nextSolo ? "playing" : "waiting";
  return {
    ...state2,
    players: nextPlayers,
    soloLocal: nextSolo,
    status: nextStatus,
    turnStartedAt: nextStatus === "playing" && state2.status !== "playing" ? now : state2.turnStartedAt,
    turnDeadlineAt: nextStatus === "playing" ? state2.turnDeadlineAt || now + BOARD_TURN_DECISION_MS : void 0,
    updatedAt: now
  };
}
export function resignBoardGame(state2, userId) {
  if (state2.status === "finished") return null;
  let resignSide = null;
  if (state2.players.w?.userId === userId && state2.players.b?.userId !== userId) {
    resignSide = "w";
  } else if (state2.players.b?.userId === userId && state2.players.w?.userId !== userId) {
    resignSide = "b";
  } else if (state2.players.w?.userId === userId && state2.players.b?.userId === userId) {
    resignSide = state2.turn;
  }
  if (!resignSide) return null;
  const winner = resignSide === "w" ? "b" : "w";
  const nextPlayers = { ...state2.players };
  if (nextPlayers[winner]) {
    nextPlayers[winner] = { ...nextPlayers[winner], score: nextPlayers[winner].score + 1 };
  }
  return {
    ...state2,
    status: "finished",
    players: nextPlayers,
    winner,
    winReason: "resign",
    matchHistory: appendHistoryEntry(state2, winner, "resign", nextPlayers),
    updatedAt: Date.now()
  };
}
export function resetBoardGame(state2, opts) {
  const nextType = opts?.gameType || state2.gameType;
  const clockMinutes = opts?.clockMinutes ?? state2.clockMinutes ?? 0;
  const fresh = createInitialBoardGameState(
    nextType,
    void 0,
    state2.soloLocal,
    void 0,
    clockMinutes,
    state2.matchHistory || []
  );
  const wSeat = opts?.swapColors ? state2.players.b : state2.players.w;
  const bSeat = opts?.swapColors ? state2.players.w : state2.players.b;
  const nextPlayers = {
    w: wSeat ? { ...wSeat } : null,
    b: bSeat ? { ...bSeat } : null
  };
  const bothSeated = Boolean(nextPlayers.w && nextPlayers.b);
  const waitForHost = Boolean(opts?.waitForHost) && !state2.soloLocal;
  const now = Date.now();
  const nextStatus = waitForHost ? "waiting" : bothSeated || state2.soloLocal ? "playing" : "waiting";
  return {
    ...fresh,
    players: nextPlayers,
    awaitingHostStart: waitForHost,
    status: nextStatus,
    turnStartedAt: now,
    turnDeadlineAt: nextStatus === "playing" ? now + BOARD_TURN_DECISION_MS : 0,
    updatedAt: now
  };
}
export function startBoardMatch(state2) {
  if (state2.status === "playing") return state2;
  const now = Date.now();
  const nextPlayers = {
    w: state2.players.w ? { ...state2.players.w } : {
      userId: "bot-board-w",
      name: "Poca-solta",
      avatar: "\u{1F92A}",
      color: "#9146FF",
      score: 0,
      isBot: true
    },
    b: state2.players.b ? { ...state2.players.b } : {
      userId: "bot-board-b",
      name: "Machupichu",
      avatar: "\u{1F5FF}",
      color: "#E11D48",
      score: 0,
      isBot: true
    }
  };
  return {
    ...state2,
    players: nextPlayers,
    awaitingHostStart: false,
    status: "playing",
    turnStartedAt: now,
    turnDeadlineAt: now + BOARD_TURN_DECISION_MS,
    updatedAt: now
  };
}

