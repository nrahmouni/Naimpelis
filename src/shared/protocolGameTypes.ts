export type BoardGameType = 'chess' | 'checkers' | 'connect4';
export type BoardClockMinutes = 0 | 3 | 5 | 10 | 15;
export type ChessPromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface BoardCoord {
  r: number;
  c: number;
}

export interface BoardSeatPlayer {
  userId: string;
  name: string;
  avatar: string;
  color: string;
  isBot?: boolean;
}

export interface BoardGameState {
  id: string;
  gameType: BoardGameType;
  status: 'waiting' | 'playing' | 'finished';
  turn: 'w' | 'b';
  winner?: 'w' | 'b' | 'draw' | null;
  players: {
    w: BoardSeatPlayer | null;
    b: BoardSeatPlayer | null;
  };
  board: unknown;
  clockMinutes?: BoardClockMinutes;
  clocksMs?: { w: number; b: number };
  lastMove?: { from: BoardCoord; to: BoardCoord } | null;
  updatedAt: number;
}

export type PartyGameType = 'parchis' | 'uno';
export type PartyColor = 'red' | 'blue' | 'green' | 'yellow';

export interface PartySeatPlayer {
  seatIndex: number;
  userId: string | null;
  name: string;
  avatar: string;
  color: PartyColor;
  isBot: boolean;
  score?: number;
}

export interface PartyGameState {
  id: string;
  gameType: PartyGameType;
  status: 'waiting' | 'playing' | 'finished';
  currentTurnSeat: number;
  players: PartySeatPlayer[];
  winnerSeat?: number | null;
  diceValue?: number | null;
  activeColor?: PartyColor;
  topCardId?: string;
  updatedAt: number;
}

export interface PinturilloPoint {
  x: number;
  y: number;
}

export interface PinturilloStroke {
  id: string;
  color: string;
  size: number;
  isEraser?: boolean;
  points: PinturilloPoint[];
}

export interface PinturilloPlayer {
  userId: string;
  name: string;
  avatar: string;
  color: string;
  score: number;
  guessedCurrentRound?: boolean;
}

export interface PinturilloGameState {
  id: string;
  status: 'waiting' | 'choosing' | 'drawing' | 'round_end' | 'finished';
  round: number;
  totalRounds: number;
  drawerUserId: string | null;
  maskedWord: string;
  secretWord?: string;
  wordOptions?: { id: string; word: string }[];
  strokes: PinturilloStroke[];
  players: PinturilloPlayer[];
  roundEndsAt?: number | null;
  winnerUserId?: string | null;
  updatedAt: number;
}

export type PoolDifficulty = 'easy' | 'medium' | 'hard';
export type PoolPocketId = 'TL' | 'TM' | 'TR' | 'BL' | 'BM' | 'BR';

export interface PoolShotInput {
  angle: number;
  power: number;
  spinX: number;
  spinY: number;
  calledPocketId?: PoolPocketId | null;
  cueX?: number;
  cueY?: number;
}

export interface PoolSeatPlayer {
  userId: string;
  name: string;
  avatar: string;
  color: string;
  group?: 'solids' | 'stripes' | null;
  connected?: boolean;
  disconnectedAt?: number | null;
}

export interface Pool8BallState {
  id: string;
  status: 'waiting' | 'playing' | 'finished';
  difficulty: PoolDifficulty;
  currentTurn: 0 | 1;
  turnNumber: number;
  players: [PoolSeatPlayer | null, PoolSeatPlayer | null];
  calledPocketId?: PoolPocketId | null;
  winnerSeat?: 0 | 1 | null;
  winReason?: string | null;
  turnEndsAt?: number | null;
  updatedAt: number;
}

export type ChapasTeamId = 'A' | 'B';
export type ChapasFlagId = 'ar' | 'es' | 'br' | 'fr' | 'ma' | 'pt' | 'it' | 'de';

export interface ChapasShotInput {
  capId: string;
  angle: number;
  power: number;
}

export interface ChapasSeatPlayer {
  seatIndex: 0 | 1 | 2 | 3;
  userId: string | null;
  name: string;
  avatar: string;
  color: string;
  team: ChapasTeamId;
  flag: ChapasFlagId;
  isBot: boolean;
}

export interface FutbolChapasState {
  id: string;
  status: 'waiting' | 'playing' | 'finished';
  botsEnabled: boolean;
  currentTurnTeam: ChapasTeamId;
  scoreA: number;
  scoreB: number;
  players: [ChapasSeatPlayer | null, ChapasSeatPlayer | null, ChapasSeatPlayer | null, ChapasSeatPlayer | null];
  winnerTeam?: ChapasTeamId | 'draw' | null;
  updatedAt: number;
}

export type HeadSoccerSkinId = 'striker' | 'maestro' | 'furia' | 'astro' | 'titan' | 'ninja';

export interface HeadSoccerInput {
  left: boolean;
  right: boolean;
  jump: boolean;
  kick: boolean;
}

export interface HeadSoccerSimulation {
  t: number;
  scoreA: number;
  scoreB: number;
  ball: { x: number; y: number; vx: number; vy: number };
  p1: { x: number; y: number; vx: number; vy: number };
  p2: { x: number; y: number; vx: number; vy: number };
}

export interface HeadSoccerSeatPlayer {
  userId: string;
  name: string;
  avatar: string;
  color: string;
  skinId: HeadSoccerSkinId;
}

export interface HeadSoccerOnlineState {
  id: string;
  status: 'waiting' | 'playing' | 'finished';
  players: [HeadSoccerSeatPlayer | null, HeadSoccerSeatPlayer | null];
  sim: HeadSoccerSimulation;
  winnerSide?: 0 | 1 | 'draw' | null;
  updatedAt: number;
}

export type PokerActionType = 'fold' | 'check' | 'call' | 'raise' | 'allin';

export interface PokerSeatPlayer {
  seatIndex: number;
  userId: string;
  name: string;
  avatar: string;
  color: string;
  chips: number;
  bet: number;
  folded: boolean;
  isBot: boolean;
  holeCards?: string[];
}

export interface PokerGameState {
  id: string;
  status: 'waiting' | 'playing' | 'showdown' | 'finished';
  stage: 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
  botsEnabled: boolean;
  pot: number;
  currentTurnSeat: number;
  communityCards: string[];
  players: (PokerSeatPlayer | null)[];
  winnerUserIds?: string[];
  updatedAt: number;
}

export interface BlackjackSeatPlayer {
  seatIndex: number;
  userId: string;
  name: string;
  avatar: string;
  color: string;
  chips: number;
  bet: number;
  hand: string[];
  status: 'betting' | 'playing' | 'stand' | 'bust' | 'blackjack';
}

export interface BlackjackGameState {
  id: string;
  phase: 'betting' | 'playing' | 'dealer' | 'settled';
  currentTurnSeat: number;
  dealerHand: string[];
  dealerHidden?: boolean;
  players: (BlackjackSeatPlayer | null)[];
  updatedAt: number;
}
