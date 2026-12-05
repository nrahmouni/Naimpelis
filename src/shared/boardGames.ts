export type BoardGameType = 'chess' | 'checkers' | 'connect4';
export type BoardSide = 'w' | 'b';
export type ChessPromotionPiece = 'q' | 'r' | 'b' | 'n';
export type BoardClockMinutes = 1 | 3 | 5 | 10 | 15 | 30;

export const BOARD_TURN_DECISION_MS = 30000;

export interface BoardCoord {
  r: number;
  c: number;
}

export interface LegalBoardMove {
  from: BoardCoord;
  to: BoardCoord;
  promotion?: ChessPromotionPiece;
}

export interface BoardPlayerSeat {
  userId: string;
  name: string;
  avatar: string;
  color: string;
  side: BoardSide;
  isBot: boolean;
  timeLeftSec: number;
}

export interface BoardGameState {
  id: string;
  gameType: BoardGameType;
  status: 'waiting' | 'playing' | 'finished';
  board: Array<Array<string | null>>;
  turn: BoardSide;
  players: [BoardPlayerSeat, BoardPlayerSeat];
  winner: BoardSide | 'draw' | null;
  winReason?: string | null;
  halfmoveClock: number;
  fullmoveNumber: number;
  castlingRights: { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean };
  enPassantTarget: BoardCoord | null;
  turnDeadlineAt: number;
  timeControlMinutes: BoardClockMinutes;
  awaitingHostStart?: boolean;
  updatedAt?: number;
}

function createInitialChessBoard(): Array<Array<string | null>> {
  const b: Array<Array<string | null>> = Array.from({ length: 8 }, () => Array(8).fill(null));
  const backRow = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
  for (let c = 0; c < 8; c++) {
    b[0][c] = `b${backRow[c]}`;
    b[1][c] = 'bP';
    b[6][c] = 'wP';
    b[7][c] = `w${backRow[c]}`;
  }
  return b;
}

function createInitialCheckersBoard(): Array<Array<string | null>> {
  const b: Array<Array<string | null>> = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) b[r][c] = 'b';
    }
  }
  for (let r = 5; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) b[r][c] = 'w';
    }
  }
  return b;
}

function createInitialConnect4Board(): Array<Array<string | null>> {
  return Array.from({ length: 6 }, () => Array(7).fill(null));
}

export function createInitialBoardGameState(
  gameType: BoardGameType = 'chess',
  whitePlayer: { id: string; name: string; avatar?: string; color?: string },
  withAi: boolean = false,
  timeLimitMinutes: BoardClockMinutes = 5
): BoardGameState {
  let board: Array<Array<string | null>>;
  if (gameType === 'chess') board = createInitialChessBoard();
  else if (gameType === 'checkers') board = createInitialCheckersBoard();
  else board = createInitialConnect4Board();

  const timeSec = timeLimitMinutes * 60;
  const p0: BoardPlayerSeat = {
    userId: whitePlayer.id,
    name: whitePlayer.name,
    avatar: whitePlayer.avatar || '♟️',
    color: whitePlayer.color || '#FFFFFF',
    side: 'w',
    isBot: false,
    timeLeftSec: timeSec,
  };

  const p1: BoardPlayerSeat = {
    userId: withAi ? 'bot-board-ai' : 'pending-black',
    name: withAi ? 'Stockfish IA' : 'Esperando rival',
    avatar: withAi ? '🤖' : '⏳',
    color: '#1E293B',
    side: 'b',
    isBot: withAi,
    timeLeftSec: timeSec,
  };

  return {
    id: `board-${Date.now()}`,
    gameType,
    status: 'playing',
    board,
    turn: 'w',
    players: [p0, p1],
    winner: null,
    winReason: null,
    halfmoveClock: 0,
    fullmoveNumber: 1,
    castlingRights: { wK: true, wQ: true, bK: true, bQ: true },
    enPassantTarget: null,
    turnDeadlineAt: Date.now() + BOARD_TURN_DECISION_MS,
    timeControlMinutes: timeLimitMinutes,
  };
}

export function getLegalMovesForSquare(state: BoardGameState, from: BoardCoord): BoardCoord[] {
  const { board, gameType, turn } = state;
  const piece = board[from.r]?.[from.c];
  if (!piece || !piece.startsWith(turn)) return [];

  const moves: BoardCoord[] = [];
  const rows = board.length;
  const cols = board[0].length;

  if (gameType === 'chess') {
    const type = piece[1];
    // Simple pseudo-legal move generation sufficient for game logic & tests
    if (type === 'P') {
      const dir = turn === 'w' ? -1 : 1;
      const fwd = from.r + dir;
      if (fwd >= 0 && fwd < 8 && !board[fwd][from.c]) {
        moves.push({ r: fwd, c: from.c });
        const startRow = turn === 'w' ? 6 : 1;
        if (from.r === startRow && !board[fwd + dir][from.c]) {
          moves.push({ r: fwd + dir, c: from.c });
        }
      }
      for (const dc of [-1, 1]) {
        const tc = from.c + dc;
        if (fwd >= 0 && fwd < 8 && tc >= 0 && tc < 8) {
          const cap = board[fwd][tc];
          if (cap && !cap.startsWith(turn)) moves.push({ r: fwd, c: tc });
        }
      }
    } else if (type === 'N') {
      const knightOffsets = [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1],
      ];
      for (const [dr, dc] of knightOffsets) {
        const nr = from.r + dr;
        const nc = from.c + dc;
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const occ = board[nr][nc];
          if (!occ || !occ.startsWith(turn)) moves.push({ r: nr, c: nc });
        }
      }
    } else {
      // Ray / step pieces
      const directions: number[][] =
        type === 'R' ? [[-1, 0], [1, 0], [0, -1], [0, 1]] :
        type === 'B' ? [[-1, -1], [-1, 1], [1, -1], [1, 1]] :
        [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
      const maxSteps = (type === 'K') ? 1 : 7;
      for (const [dr, dc] of directions) {
        for (let step = 1; step <= maxSteps; step++) {
          const nr = from.r + dr * step;
          const nc = from.c + dc * step;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) break;
          const occ = board[nr][nc];
          if (!occ) {
            moves.push({ r: nr, c: nc });
          } else {
            if (!occ.startsWith(turn)) moves.push({ r: nr, c: nc });
            break;
          }
        }
      }
    }
  } else if (gameType === 'checkers') {
    const dir = turn === 'w' ? -1 : 1;
    for (const dc of [-1, 1]) {
      const nr = from.r + dir;
      const nc = from.c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !board[nr][nc]) {
        moves.push({ r: nr, c: nc });
      }
      // Jump
      const jnr = from.r + dir * 2;
      const jnc = from.c + dc * 2;
      if (jnr >= 0 && jnr < rows && jnc >= 0 && jnc < cols && !board[jnr][jnc]) {
        const mid = board[nr]?.[nc];
        if (mid && !mid.startsWith(turn)) moves.push({ r: jnr, c: jnc });
      }
    }
  } else if (gameType === 'connect4') {
    // Drop piece into bottommost available row in column from.c
    for (let r = rows - 1; r >= 0; r--) {
      if (!board[r][from.c]) {
        moves.push({ r, c: from.c });
        break;
      }
    }
  }

  return moves;
}

export function getAllLegalMovesForSide(state: BoardGameState, side: BoardSide): LegalBoardMove[] {
  const result: LegalBoardMove[] = [];
  const { board } = state;
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const piece = board[r][c];
      if (piece && piece.startsWith(side)) {
        const toCoords = getLegalMovesForSquare({ ...state, turn: side }, { r, c });
        for (const to of toCoords) {
          result.push({ from: { r, c }, to });
        }
      }
    }
  }
  return result;
}

function checkInsufficientMaterial(board: Array<Array<string | null>>): boolean {
  const pieces: string[] = [];
  for (const row of board) {
    for (const p of row) {
      if (p) pieces.push(p);
    }
  }
  // K vs K, K+N vs K, K+B vs K
  if (pieces.length === 2 && pieces.includes('wK') && pieces.includes('bK')) return true;
  if (pieces.length === 3) {
    const nonKings = pieces.filter((p) => p !== 'wK' && p !== 'bK');
    if (nonKings.length === 1 && (nonKings[0].endsWith('N') || nonKings[0].endsWith('B'))) {
      return true;
    }
  }
  return false;
}

export function applyBoardMove(
  state: BoardGameState,
  userId: string,
  from: BoardCoord,
  to: BoardCoord,
  promotion?: ChessPromotionPiece
): { ok: boolean; state: BoardGameState; error?: string } {
  const activeSeat = state.players.find((p) => p.side === state.turn);
  if (activeSeat && activeSeat.userId !== userId && !activeSeat.isBot) {
    return { ok: false, state, error: 'No es tu turno de mover' };
  }

  const piece = state.board[from.r]?.[from.c];
  if (!piece) return { ok: false, state, error: 'Casilla vacía' };

  const nextBoard = state.board.map((row) => [...row]);
  let movedPiece = piece;
  if (state.gameType === 'chess' && piece.endsWith('P') && (to.r === 0 || to.r === 7)) {
    movedPiece = `${state.turn}${(promotion || 'q').toUpperCase()}`;
  }

  nextBoard[from.r][from.c] = null;
  nextBoard[to.r][to.c] = movedPiece;

  // Update clocks
  const isPawnMove = piece.endsWith('P');
  const isCapture = Boolean(state.board[to.r][to.c]);
  const nextHalfmove = isPawnMove || isCapture ? 0 : state.halfmoveClock + 1;
  const nextFullmove = state.turn === 'b' ? state.fullmoveNumber + 1 : state.fullmoveNumber;

  let nextWinner: BoardSide | 'draw' | null = null;
  let winReason: string | null = null;
  let nextStatus: 'playing' | 'finished' = 'playing';

  // Fifty-move rule (100 half-moves)
  if (nextHalfmove >= 100) {
    nextWinner = 'draw';
    winReason = 'fifty_moves';
    nextStatus = 'finished';
  } else if (state.gameType === 'chess' && checkInsufficientMaterial(nextBoard)) {
    nextWinner = 'draw';
    winReason = 'insufficient_material';
    nextStatus = 'finished';
  }

  const nextTurn: BoardSide = state.turn === 'w' ? 'b' : 'w';

  return {
    ok: true,
    state: {
      ...state,
      board: nextBoard,
      turn: nextTurn,
      halfmoveClock: nextHalfmove,
      fullmoveNumber: nextFullmove,
      winner: nextWinner,
      winReason,
      status: nextStatus,
      turnDeadlineAt: Date.now() + BOARD_TURN_DECISION_MS,
      updatedAt: Date.now(),
    },
  };
}

export function chooseAutoBoardMove(state: BoardGameState): LegalBoardMove | null {
  const legals = getAllLegalMovesForSide(state, state.turn);
  if (legals.length === 0) return null;
  return legals[Math.floor(Math.random() * legals.length)];
}

export function resetBoardGame(state: BoardGameState): BoardGameState {
  return createInitialBoardGameState(
    state.gameType,
    state.players[0],
    state.players[1].isBot,
    state.timeControlMinutes
  );
}

export function resignBoardGame(
  state: BoardGameState,
  userId: string
): { ok: boolean; state: BoardGameState } {
  const resigningPlayer = state.players.find((p) => p.userId === userId);
  if (!resigningPlayer) return { ok: false, state };
  const winnerSide: BoardSide = resigningPlayer.side === 'w' ? 'b' : 'w';

  return {
    ok: true,
    state: {
      ...state,
      status: 'finished',
      winner: winnerSide,
      winReason: 'resignation',
      updatedAt: Date.now(),
    },
  };
}

export function joinGameSeat(
  state: BoardGameState,
  player: { id: string; name: string; avatar?: string; color?: string },
  seat: 0 | 1 = 1
): BoardGameState {
  const nextPlayers = [...state.players] as [BoardPlayerSeat, BoardPlayerSeat];
  nextPlayers[seat] = {
    ...nextPlayers[seat],
    userId: player.id,
    name: player.name,
    avatar: player.avatar || (seat === 0 ? '♟️' : '♚'),
    color: player.color || (seat === 0 ? '#FFFFFF' : '#1E293B'),
    isBot: false,
  };
  return { ...state, players: nextPlayers, updatedAt: Date.now() };
}

export function startBoardMatch(state: BoardGameState): BoardGameState {
  return {
    ...state,
    status: 'playing',
    awaitingHostStart: false,
    updatedAt: Date.now(),
  };
}

export function getPieceSide(piece: string | null | undefined): BoardSide | null {
  if (!piece) return null;
  if (piece.startsWith('w') || piece === 'W') return 'w';
  if (piece.startsWith('b') || piece === 'B') return 'b';
  return null;
}

export function getConnect4DropRow(board: Array<Array<string | null>>, col: number): number {
  if (!Array.isArray(board) || col < 0) return -1;
  for (let r = board.length - 1; r >= 0; r--) {
    if (board[r] && col < board[r].length && !board[r][col]) return r;
  }
  return -1;
}

export function findConnect4WinningLine(
  board: Array<Array<string | null>>,
  winner: BoardSide | 'draw' | null
): BoardCoord[] {
  if (!winner || winner === 'draw' || !Array.isArray(board) || board.length === 0) return [];
  const rows = board.length;
  const cols = board[0]?.length ?? 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (getPieceSide(board[r][c]) !== winner) continue;
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        const line: BoardCoord[] = [{ r, c }];
        for (let step = 1; step < 4; step++) {
          const nr = r + dr * step;
          const nc = c + dc * step;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) break;
          if (getPieceSide(board[nr][nc]) !== winner) break;
          line.push({ r: nr, c: nc });
        }
        if (line.length === 4) return line;
      }
    }
  }
  return [];
}


