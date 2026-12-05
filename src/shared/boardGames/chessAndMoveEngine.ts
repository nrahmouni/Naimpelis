import * as _bt from "./types.ts";
import * as _cm from "./chessMoveGen.ts";
export function getLegalMovesForSquare(state2, from) {
  if (state2.status === "finished" || !inBounds(from.r, from.c)) return [];
  const piece = state2.board[from.r][from.c];
  const side = getPieceSide(piece);
  if (!piece || side !== state2.turn) return [];
  if (state2.gameType === "checkers") {
    if (state2.mustContinueFrom && (state2.mustContinueFrom.r !== from.r || state2.mustContinueFrom.c !== from.c)) {
      return [];
    }
    const maxGlobalCaps = state2.mustContinueFrom ? maxCheckersCaptureChain(state2.board, from.r, from.c, side) : getBestCaptureCountForSide(state2.board, side);
    if (maxGlobalCaps > 0) {
      const jumps = getCheckersJumpsFrom(state2.board, from.r, from.c);
      return jumps.filter((j) => {
        const sim = cloneBoard(state2.board);
        sim[from.r][from.c] = null;
        sim[j.captureAt.r][j.captureAt.c] = null;
        if (j.isPromotion) {
          return 1 === maxGlobalCaps;
        }
        sim[j.r][j.c] = piece;
        return 1 + maxCheckersCaptureChain(sim, j.r, j.c, side) === maxGlobalCaps;
      });
    }
    return getCheckersSimpleMovesFrom(state2.board, from.r, from.c);
  }
  const pseudo = getPseudoChessMoves(state2, from.r, from.c);
  return pseudo.filter((mv) => {
    const sim = simulateChessBoardMove(state2.board, from, mv, "Q");
    return !isChessKingInCheck(sim, side);
  });
}
export function getAllLegalMovesForSide(state2, side) {
  const probeState = { ...state2, turn: side };
  const all = [];
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      if (getPieceSide(probeState.board[r][c]) === side) {
        const list = getLegalMovesForSquare(probeState, { r, c });
        for (const move of list) {
          all.push({ from: { r, c }, move });
        }
      }
    }
  }
  return all;
}
export function applyBoardMove(state2, actorUserId, from, to, promotionPiece = "Q") {
  if (state2.status !== "playing") {
    return {
      ok: false,
      error: state2.status === "waiting" ? "Esperando a que el anfitri\xF3n pulse Iniciar Partida." : "La partida ya ha finalizado."
    };
  }
  const activeSeat = state2.players[state2.turn];
  if (!state2.soloLocal) {
    if (!activeSeat) {
      return { ok: false, error: "Falta un jugador sentado en ese turno." };
    }
    if (!activeSeat.isBot && activeSeat.userId !== actorUserId) {
      return { ok: false, error: "No es tu turno." };
    }
  }
  const now = Date.now();
  const { clocksMs, timedOutSide } = withClockTick(state2, now);
  if (timedOutSide) {
    const winSide = timedOutSide === "w" ? "b" : "w";
    const nextPlayers2 = { ...state2.players };
    if (nextPlayers2[winSide]) {
      nextPlayers2[winSide] = { ...nextPlayers2[winSide], score: nextPlayers2[winSide].score + 1 };
    }
    return {
      ok: true,
      state: {
        ...state2,
        status: "finished",
        clocksMs,
        turnStartedAt: now,
        players: nextPlayers2,
        winner: winSide,
        winReason: "timeout",
        matchHistory: appendHistoryEntry(state2, winSide, "timeout", nextPlayers2),
        updatedAt: now
      },
      notation: "Tiempo agotado",
      finishedNow: true
    };
  }
  const side = state2.turn;
  const opp = side === "w" ? "b" : "w";
  if (state2.gameType === "connect4") {
    const dropRow = getConnect4DropRow(state2.board, to.c);
    if (dropRow < 0) {
      return { ok: false, error: "Columna completa." };
    }
    const nextBoard2 = cloneBoard(state2.board);
    nextBoard2[dropRow][to.c] = side;
    const notation2 = `Col ${to.c + 1}`;
    const won = checkConnect4Win(nextBoard2, dropRow, to.c, side);
    const winningLine = won ? findConnect4WinningLine(nextBoard2, side) : null;
    const full = !won && nextBoard2[0].every((cell) => cell !== null);
    const finishedNow2 = won || full;
    const nextPlayers2 = { ...state2.players };
    const winner2 = won ? side : full ? "draw" : null;
    if (won && nextPlayers2[side]) {
      nextPlayers2[side] = { ...nextPlayers2[side], score: nextPlayers2[side].score + 1 };
    }
    return {
      ok: true,
      state: {
        ...state2,
        status: finishedNow2 ? "finished" : "playing",
        board: nextBoard2,
        turn: opp,
        players: nextPlayers2,
        winner: winner2,
        winningLine,
        winReason: won ? "connect4" : full ? "draw_full" : null,
        clocksMs,
        turnStartedAt: now,
        turnDeadlineAt: finishedNow2 ? void 0 : now + BOARD_TURN_DECISION_MS,
        lastMove: { from: { r: dropRow, c: to.c }, to: { r: dropRow, c: to.c }, notation: notation2 },
        moveHistory: [...state2.moveHistory.slice(-39), notation2],
        matchHistory: finishedNow2 && winner2 ? appendHistoryEntry(state2, winner2, won ? "connect4" : "draw_full", nextPlayers2) : state2.matchHistory,
        updatedAt: now
      },
      notation: notation2,
      finishedNow: finishedNow2
    };
  }
  const legalMoves = getLegalMovesForSquare(state2, from);
  const matched = legalMoves.find((m) => m.r === to.r && m.c === to.c);
  if (!matched) {
    return { ok: false, error: "Movimiento no v\xE1lido." };
  }
  const piece = state2.board[from.r][from.c];
  if (state2.gameType === "checkers") {
    const nextBoard2 = cloneBoard(state2.board);
    nextBoard2[from.r][from.c] = null;
    let capturedPiece2 = null;
    if (matched.isCapture) {
      const capCoord = matched.captureAt;
      if (capCoord) {
        capturedPiece2 = nextBoard2[capCoord.r][capCoord.c];
        nextBoard2[capCoord.r][capCoord.c] = null;
      } else {
        const mr = Math.floor((from.r + to.r) / 2);
        const mc = Math.floor((from.c + to.c) / 2);
        capturedPiece2 = nextBoard2[mr][mc];
        nextBoard2[mr][mc] = null;
      }
    }
    let placedPiece = piece;
    const promoted = piece === "w" && to.r === 0 || piece === "b" && to.r === 7;
    if (promoted) {
      placedPiece = side === "w" ? "W" : "B";
    }
    nextBoard2[to.r][to.c] = placedPiece;
    const chainJumps = matched.isCapture && !promoted ? getCheckersJumpsFrom(nextBoard2, to.r, to.c) : [];
    const continueSameTurn = chainJumps.length > 0;
    const nextTurn = continueSameTurn ? side : opp;
    const notation2 = `${coordLabel(from.r, from.c)}${matched.isCapture ? "x" : "-"}${coordLabel(
      to.r,
      to.c
    )}${promoted ? " (Dama)" : ""}`;
    let oppPieces = 0;
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        if (getPieceSide(nextBoard2[r][c]) === opp) oppPieces += 1;
      }
    }
    const baseNext = {
      ...state2,
      status: "playing",
      board: nextBoard2,
      turn: nextTurn,
      mustContinueFrom: continueSameTurn ? { r: to.r, c: to.c } : null,
      lastMove: { from, to, notation: notation2, captured: capturedPiece2, promoted },
      moveHistory: [...state2.moveHistory.slice(-39), notation2],
      clocksMs,
      turnStartedAt: now,
      turnDeadlineAt: now + BOARD_TURN_DECISION_MS,
      updatedAt: now
    };
    if (oppPieces === 0) {
      const nextPlayers2 = { ...baseNext.players };
      if (nextPlayers2[side]) {
        nextPlayers2[side] = { ...nextPlayers2[side], score: nextPlayers2[side].score + 1 };
      }
      return {
        ok: true,
        state: {
          ...baseNext,
          status: "finished",
          players: nextPlayers2,
          winner: side,
          winReason: "no_pieces",
          matchHistory: appendHistoryEntry(state2, side, "no_pieces", nextPlayers2)
        },
        notation: notation2,
        finishedNow: true
      };
    }
    if (!continueSameTurn && getAllLegalMovesForSide(baseNext, opp).length === 0) {
      const nextPlayers2 = { ...baseNext.players };
      if (nextPlayers2[side]) {
        nextPlayers2[side] = { ...nextPlayers2[side], score: nextPlayers2[side].score + 1 };
      }
      return {
        ok: true,
        state: {
          ...baseNext,
          status: "finished",
          players: nextPlayers2,
          winner: side,
          winReason: "no_moves",
          matchHistory: appendHistoryEntry(state2, side, "no_moves", nextPlayers2)
        },
        notation: notation2,
        finishedNow: true
      };
    }
    return { ok: true, state: baseNext, notation: notation2, finishedNow: false };
  }
  const nextBoard = simulateChessBoardMove(state2.board, from, matched, promotionPiece);
  const capturedPiece = matched.isEnPassant ? state2.board[from.r][to.c] : state2.board[to.r][to.c];
  const nextCastling = { ...state2.castlingRights };
  if (piece === "wK") {
    nextCastling.wK = false;
    nextCastling.wQ = false;
  } else if (piece === "bK") {
    nextCastling.bK = false;
    nextCastling.bQ = false;
  } else if (piece === "wR") {
    if (from.r === 7 && from.c === 7) nextCastling.wK = false;
    if (from.r === 7 && from.c === 0) nextCastling.wQ = false;
  } else if (piece === "bR") {
    if (from.r === 0 && from.c === 7) nextCastling.bK = false;
    if (from.r === 0 && from.c === 0) nextCastling.bQ = false;
  }
  if (to.r === 7 && to.c === 7) nextCastling.wK = false;
  if (to.r === 7 && to.c === 0) nextCastling.wQ = false;
  if (to.r === 0 && to.c === 7) nextCastling.bK = false;
  if (to.r === 0 && to.c === 0) nextCastling.bQ = false;
  const nextEnPassant = piece[1] === "P" && Math.abs(to.r - from.r) === 2 ? { r: (from.r + to.r) / 2, c: from.c } : null;
  const nextHalfmoveClock = piece[1] === "P" || Boolean(capturedPiece) ? 0 : (state2.halfmoveClock || 0) + 1;
  const boardSig = nextBoard.map((row) => row.map((cell) => cell || ".").join(",")).join("/");
  const castlingSig = `${nextCastling.wK ? "K" : ""}${nextCastling.wQ ? "Q" : ""}${nextCastling.bK ? "k" : ""}${nextCastling.bQ ? "q" : ""}`;
  const epSig = nextEnPassant ? `${nextEnPassant.r},${nextEnPassant.c}` : "-";
  const posKey = `${boardSig}|${opp}|${castlingSig}|${epSig}`;
  const prevCounts = state2.positionCounts || {};
  const nextPosCount = (prevCounts[posKey] || 0) + 1;
  const nextPositionCounts = {
    ...prevCounts,
    [posKey]: nextPosCount
  };
  const minors = [];
  let hasMajorOrPawn = false;
  for (let rr = 0; rr < 8 && !hasMajorOrPawn; rr += 1) {
    for (let cc = 0; cc < 8; cc += 1) {
      const p = nextBoard[rr][cc];
      if (!p || p[1] === "K") continue;
      if (p[1] === "P" || p[1] === "R" || p[1] === "Q") {
        hasMajorOrPawn = true;
        break;
      }
      minors.push({ kind: p, color: (rr + cc) % 2 === 0 ? "l" : "d" });
    }
  }
  const insufficientMaterial = !hasMajorOrPawn && (minors.length === 0 || minors.length === 1 || minors.length === 2 && minors[0].kind[1] === "B" && minors[1].kind[1] === "B" && minors[0].kind[0] !== minors[1].kind[0] && minors[0].color === minors[1].color);
  const oppInCheck = isChessKingInCheck(nextBoard, opp);
  const baseChessNext = {
    ...state2,
    status: "playing",
    board: nextBoard,
    turn: opp,
    castlingRights: nextCastling,
    enPassant: nextEnPassant,
    mustContinueFrom: null,
    halfmoveClock: nextHalfmoveClock,
    positionCounts: nextPositionCounts,
    inCheck: oppInCheck ? opp : null,
    lastMove: { from, to, notation: "", captured: capturedPiece },
    moveHistory: state2.moveHistory,
    clocksMs,
    turnStartedAt: now,
    turnDeadlineAt: now + BOARD_TURN_DECISION_MS,
    updatedAt: now
  };
  const oppLegal = getAllLegalMovesForSide(baseChessNext, opp);
  const noMovesDraw = oppLegal.length === 0 && !oppInCheck;
  const checkmateWin = oppLegal.length === 0 && oppInCheck;
  const isFiftyMovesDraw = !checkmateWin && nextHalfmoveClock >= 100;
  const isThreefoldDraw = !checkmateWin && nextPosCount >= 3;
  const finishedNow = checkmateWin || noMovesDraw || insufficientMaterial || isFiftyMovesDraw || isThreefoldDraw;
  const winner = checkmateWin ? side : finishedNow ? "draw" : null;
  const winReason = checkmateWin ? "checkmate" : noMovesDraw ? "stalemate" : isThreefoldDraw ? "threefold_repetition" : isFiftyMovesDraw ? "fifty_moves" : insufficientMaterial ? "insufficient_material" : null;
  const piecePrefix = piece[1] === "P" ? "" : piece[1];
  let notation = matched.isCastle === "K" ? "O-O" : matched.isCastle === "Q" ? "O-O-O" : `${piecePrefix}${matched.isCapture ? (piece[1] === "P" ? coordLabel(from.r, from.c)[0] : "") + "x" : ""}${coordLabel(
    to.r,
    to.c
  )}${matched.isPromotion ? `=${promotionPiece}` : ""}`;
  if (checkmateWin) notation += "#";
  else if (oppInCheck) notation += "+";
  const nextPlayers = { ...baseChessNext.players };
  if (winner === side && nextPlayers[side]) {
    nextPlayers[side] = { ...nextPlayers[side], score: nextPlayers[side].score + 1 };
  }
  return {
    ok: true,
    state: {
      ...baseChessNext,
      status: finishedNow ? "finished" : "playing",
      turnDeadlineAt: finishedNow ? void 0 : now + BOARD_TURN_DECISION_MS,
      winner,
      winReason,
      players: nextPlayers,
      lastMove: { from, to, notation, captured: capturedPiece },
      moveHistory: [...state2.moveHistory.slice(-39), notation],
      matchHistory: finishedNow && winner ? appendHistoryEntry(state2, winner, winReason, nextPlayers) : state2.matchHistory
    },
    notation,
    finishedNow
  };
}
export function chooseAutoBoardMove(state2) {
  if (state2.status !== "playing") return null;
  if (state2.gameType === "connect4") {
    const validCols = [3, 2, 4, 1, 5, 0, 6].filter((c) => getConnect4DropRow(state2.board, c) >= 0);
    if (validCols.length === 0) return null;
    for (const col2 of validCols) {
      const row2 = getConnect4DropRow(state2.board, col2);
      const sim = cloneBoard(state2.board);
      sim[row2][col2] = state2.turn;
      if (checkConnect4Win(sim, row2, col2, state2.turn)) {
        return { from: { r: 0, c: col2 }, to: { r: row2, c: col2 } };
      }
    }
    const col = validCols[Math.random() < 0.5 ? 0 : Math.floor(Math.random() * validCols.length)];
    const row = getConnect4DropRow(state2.board, col);
    return { from: { r: 0, c: col }, to: { r: row, c: col } };
  }
  const all = getAllLegalMovesForSide(state2, state2.turn);
  if (all.length === 0) return null;
  const captures = all.filter((m) => m.move.isCapture || m.move.isPromotion);
  const pickList = captures.length > 0 ? captures : all;
  const chosen = pickList[Math.floor(Math.random() * pickList.length)];
  return { from: chosen.from, to: { r: chosen.move.r, c: chosen.move.c } };
}

