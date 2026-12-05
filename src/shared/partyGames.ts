export type PartyColor = 'yellow' | 'blue' | 'red' | 'green';
export type PartyGameType = 'parchis' | 'uno';

export const PARTY_COLORS: PartyColor[] = ['yellow', 'blue', 'red', 'green'];

export const PARCHIS_START_OFFSETS: Record<PartyColor, number> = {
  yellow: 4,
  blue: 21,
  red: 38,
  green: 55,
};

export const PARCHIS_SAFE_SQUARES = new Set<number>([4, 11, 16, 21, 28, 33, 38, 45, 50, 55, 62, 67]);
export const UNO_TARGET_SCORE = 500;
export const PARTY_TURN_DECISION_MS = 25000;

export function parchisGlobalSquare(color: PartyColor, progress: number): number | null {
  if (progress < 0 || progress > 63) return null;
  return (PARCHIS_START_OFFSETS[color] + progress) % 68;
}

export interface ParchisPiece {
  id: number;
  color: PartyColor;
  progress: number; // -1 = base, 0..63 = ring, 64..71 = goal corridor, 72 = home goal
}

export interface PartySeatPlayer {
  seatIndex: number;
  userId: string;
  name: string;
  avatar: string;
  color: string;
  partyColor: PartyColor;
  isBot: boolean;
  score: number;
  connected?: boolean;
}

export interface ParchisGameState {
  id: string;
  gameType: 'parchis';
  status: 'waiting' | 'playing' | 'finished';
  turnSeat: number;
  dice: number | null;
  phase: 'roll' | 'move';
  consecutiveSixes: number;
  pieces: Record<PartyColor, ParchisPiece[]>;
  players: PartySeatPlayer[];
  winnerColor: PartyColor | null;
  turnDeadlineAt: number;
  awaitingHostStart?: boolean;
  updatedAt?: number;
}

export type UnoCardColor = 'red' | 'blue' | 'yellow' | 'green' | 'wild';
export type UnoCardValue =
  | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'
  | 'skip' | 'reverse' | 'draw2' | 'wild' | 'wild_draw4';

export interface UnoCard {
  id: string;
  color: UnoCardColor;
  value: UnoCardValue;
}

export interface UnoGameState {
  id: string;
  gameType: 'uno';
  status: 'waiting' | 'playing' | 'round_end' | 'finished';
  turnSeat: number;
  direction: 1 | -1;
  activeColor: UnoCardColor;
  discardPile: UnoCard[];
  drawPile: UnoCard[];
  hands: Record<number, UnoCard[]>;
  players: PartySeatPlayer[];
  unoCalledSeats: number[];
  winnerSeat: number | null;
  turnDeadlineAt: number;
  awaitingHostStart?: boolean;
  updatedAt?: number;
}

export type PartyGameState = ParchisGameState | UnoGameState;

const DEFAULT_SEAT_COLORS: PartyColor[] = ['red', 'blue', 'yellow', 'green'];
const SEAT_HEX: Record<PartyColor, string> = {
  red: '#EF4444',
  blue: '#3B82F6',
  yellow: '#EAB308',
  green: '#10B981',
};

export function buildFourSeats(
  humans: Array<{ id: string; name: string; avatar?: string; color?: string }>,
  preserved?: PartySeatPlayer[],
  existingScores?: number[]
): PartySeatPlayer[] {
  const seats: PartySeatPlayer[] = [];
  for (let i = 0; i < 4; i++) {
    const pc = DEFAULT_SEAT_COLORS[i];
    const prev = preserved?.[i];
    const human = humans[i];
    const score = existingScores?.[i] ?? prev?.score ?? 0;

    if (human) {
      seats.push({
        seatIndex: i,
        userId: human.id,
        name: human.name,
        avatar: human.avatar || '🎮',
        color: human.color || SEAT_HEX[pc],
        partyColor: pc,
        isBot: false,
        score,
      });
    } else if (prev) {
      seats.push({ ...prev, seatIndex: i, score });
    } else {
      seats.push({
        seatIndex: i,
        userId: `bot-seat-${i}`,
        name: `Bot ${pc.toUpperCase()}`,
        avatar: '🤖',
        color: SEAT_HEX[pc],
        partyColor: pc,
        isBot: true,
        score,
      });
    }
  }
  return seats;
}

export function preserveSeatsForRematch(seats: PartySeatPlayer[]): PartySeatPlayer[] {
  return seats.map((s) => ({ ...s }));
}

// === Parchis Engine ===

export function createInitialParchisState(
  players: Array<{ id: string; name: string; avatar?: string; color?: string }>,
  opts?: { waitForHost?: boolean; preservedSeats?: PartySeatPlayer[] }
): ParchisGameState {
  const seated = buildFourSeats(players, opts?.preservedSeats);
  const pieces: Record<PartyColor, ParchisPiece[]> = {
    yellow: [0, 1, 2, 3].map((id) => ({ id, color: 'yellow', progress: -1 })),
    blue: [0, 1, 2, 3].map((id) => ({ id, color: 'blue', progress: -1 })),
    red: [0, 1, 2, 3].map((id) => ({ id, color: 'red', progress: -1 })),
    green: [0, 1, 2, 3].map((id) => ({ id, color: 'green', progress: -1 })),
  };

  return {
    id: `parchis-${Date.now()}`,
    gameType: 'parchis',
    status: opts?.waitForHost ? 'waiting' : 'playing',
    turnSeat: 0,
    dice: null,
    phase: 'roll',
    consecutiveSixes: 0,
    pieces,
    players: seated,
    winnerColor: null,
    turnDeadlineAt: Date.now() + PARTY_TURN_DECISION_MS,
    awaitingHostStart: opts?.waitForHost,
  };
}

export function rollParchisDice(
  state: ParchisGameState,
  userId: string
): { ok: boolean; dice: number; state: ParchisGameState; error?: string } {
  const activePlayer = state.players[state.turnSeat];
  if (activePlayer && activePlayer.userId !== userId && !activePlayer.isBot) {
    return { ok: false, dice: 1, state, error: 'No es tu turno' };
  }
  const dice = Math.floor(Math.random() * 6) + 1;
  const legals = getLegalParchisPieceIds(state, dice);

  let nextPhase: 'roll' | 'move' = 'move';
  let nextSeat = state.turnSeat;
  if (legals.length === 0) {
    nextPhase = 'roll';
    nextSeat = (state.turnSeat + 1) % 4;
  }

  return {
    ok: true,
    dice,
    state: {
      ...state,
      dice,
      phase: nextPhase,
      turnSeat: nextSeat,
      turnDeadlineAt: Date.now() + PARTY_TURN_DECISION_MS,
      updatedAt: Date.now(),
    },
  };
}

export function getLegalParchisPieceIds(state: ParchisGameState, dice: number): number[] {
  const activeColor = state.players[state.turnSeat]?.partyColor || 'red';
  const myPieces = state.pieces[activeColor];
  const legals: number[] = [];

  for (const p of myPieces) {
    if (p.progress === 72) continue; // Already won
    if (p.progress === -1) {
      if (dice === 5) legals.push(p.id);
    } else if (p.progress + dice <= 72) {
      legals.push(p.id);
    }
  }
  return legals;
}

export function moveParchisPiece(
  state: ParchisGameState,
  userId: string,
  pieceId: number
): { ok: boolean; state: ParchisGameState; error?: string } {
  const activeColor = state.players[state.turnSeat]?.partyColor || 'red';
  const myPieces = [...state.pieces[activeColor]];
  const target = myPieces.find((p) => p.id === pieceId);
  if (!target || !state.dice) {
    return { ok: false, state, error: 'Movimiento no permitido' };
  }

  const dice = state.dice;
  let nextProgress = target.progress;
  if (target.progress === -1) {
    nextProgress = 0;
  } else {
    nextProgress = Math.min(72, target.progress + dice);
  }

  myPieces[target.id] = { ...target, progress: nextProgress };
  const nextPieces = { ...state.pieces, [activeColor]: myPieces };

  // Check winner
  const hasWon = myPieces.every((p) => p.progress === 72);
  const nextTurn = dice === 6 ? state.turnSeat : (state.turnSeat + 1) % 4;

  return {
    ok: true,
    state: {
      ...state,
      pieces: nextPieces,
      phase: 'roll',
      dice: null,
      turnSeat: hasWon ? state.turnSeat : nextTurn,
      status: hasWon ? 'finished' : state.status,
      winnerColor: hasWon ? activeColor : null,
      turnDeadlineAt: Date.now() + PARTY_TURN_DECISION_MS,
      updatedAt: Date.now(),
    },
  };
}

export function chooseBotParchisAction(
  state: ParchisGameState
): { action: 'roll' | 'move'; pieceId?: number } {
  if (state.phase === 'roll') return { action: 'roll' };
  const legals = getLegalParchisPieceIds(state, state.dice || 1);
  return { action: 'move', pieceId: legals[0] ?? 0 };
}

// === UNO Engine ===

export function buildUnoDeck(): UnoCard[] {
  const colors: UnoCardColor[] = ['red', 'blue', 'yellow', 'green'];
  const deck: UnoCard[] = [];
  let uid = 0;

  for (const c of colors) {
    deck.push({ id: `c-${uid++}`, color: c, value: '0' });
    const numbers: UnoCardValue[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
    for (const n of numbers) {
      deck.push({ id: `c-${uid++}`, color: c, value: n });
      deck.push({ id: `c-${uid++}`, color: c, value: n });
    }
    const actions: UnoCardValue[] = ['skip', 'reverse', 'draw2'];
    for (const a of actions) {
      deck.push({ id: `c-${uid++}`, color: c, value: a });
      deck.push({ id: `c-${uid++}`, color: c, value: a });
    }
  }

  for (let i = 0; i < 4; i++) {
    deck.push({ id: `c-${uid++}`, color: 'wild', value: 'wild' });
    deck.push({ id: `c-${uid++}`, color: 'wild', value: 'wild_draw4' });
  }

  // Shuffle
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

export function createInitialUnoState(
  players: Array<{ id: string; name: string; avatar?: string; color?: string }>,
  opts?: {
    waitForHost?: boolean;
    preservedSeats?: PartySeatPlayer[];
    existingScores?: number[];
  }
): UnoGameState {
  const seated = buildFourSeats(players, opts?.preservedSeats, opts?.existingScores);
  const deck = buildUnoDeck();
  const hands: Record<number, UnoCard[]> = {};

  for (let s = 0; s < 4; s++) {
    hands[s] = deck.splice(0, 7);
  }

  // First card on discard pile must not be wild
  let startIdx = deck.findIndex((c) => c.color !== 'wild');
  if (startIdx === -1) startIdx = 0;
  const firstCard = deck.splice(startIdx, 1)[0] || { id: 'top', color: 'red', value: '7' };

  return {
    id: `uno-${Date.now()}`,
    gameType: 'uno',
    status: opts?.waitForHost ? 'waiting' : 'playing',
    turnSeat: 0,
    direction: 1,
    activeColor: firstCard.color === 'wild' ? 'red' : firstCard.color,
    discardPile: [firstCard],
    drawPile: deck,
    hands,
    players: seated,
    unoCalledSeats: [],
    winnerSeat: null,
    turnDeadlineAt: Date.now() + PARTY_TURN_DECISION_MS,
    awaitingHostStart: opts?.waitForHost,
  };
}

export function playUnoCard(
  state: UnoGameState,
  userId: string,
  cardId: string,
  chosenColor?: UnoCardColor
): { ok: boolean; state: UnoGameState; error?: string } {
  const activeSeat = state.turnSeat;
  const player = state.players[activeSeat];
  if (player && player.userId !== userId && !player.isBot) {
    return { ok: false, state, error: 'No es tu turno' };
  }

  const hand = state.hands[activeSeat] || [];
  const cardIdx = hand.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) {
    return { ok: false, state, error: 'Carta no encontrada' };
  }
  const card = hand[cardIdx];
  const top = state.discardPile[state.discardPile.length - 1];

  // Validate legality
  const isMatch =
    card.color === 'wild' ||
    card.color === state.activeColor ||
    card.value === top.value;

  if (!isMatch) {
    return { ok: false, state, error: 'Esta carta no coincide con el color o número activo' };
  }

  const nextHand = hand.filter((_, idx) => idx !== cardIdx);
  const nextHands = { ...state.hands, [activeSeat]: nextHand };
  const nextDiscard = [...state.discardPile, card];
  let nextActiveColor = card.color === 'wild' ? (chosenColor || 'red') : card.color;
  let nextDirection = state.direction;
  let advanceSteps = 1;

  if (card.value === 'reverse') {
    nextDirection = (state.direction * -1) as 1 | -1;
    if (state.players.length === 2) advanceSteps = 2; // reverse acts as skip in 2p
  } else if (card.value === 'skip') {
    advanceSteps = 2;
  } else if (card.value === 'draw2') {
    advanceSteps = 2;
    // Next player draws 2
    const victim = (activeSeat + state.direction + 4) % 4;
    const drawn = state.drawPile.slice(0, 2);
    nextHands[victim] = [...(nextHands[victim] || []), ...drawn];
  } else if (card.value === 'wild_draw4') {
    advanceSteps = 2;
    const victim = (activeSeat + state.direction + 4) % 4;
    const drawn = state.drawPile.slice(0, 4);
    nextHands[victim] = [...(nextHands[victim] || []), ...drawn];
  }

  const hasWon = nextHand.length === 0;
  const nextTurn = (activeSeat + nextDirection * advanceSteps + 8) % 4;

  return {
    ok: true,
    state: {
      ...state,
      hands: nextHands,
      discardPile: nextDiscard,
      activeColor: nextActiveColor,
      direction: nextDirection,
      turnSeat: hasWon ? activeSeat : nextTurn,
      status: hasWon ? 'finished' : state.status,
      winnerSeat: hasWon ? activeSeat : null,
      turnDeadlineAt: Date.now() + PARTY_TURN_DECISION_MS,
      updatedAt: Date.now(),
    },
  };
}

export function drawUnoCardsAndAdvance(
  state: UnoGameState,
  userId: string,
  count: number = 1
): { ok: boolean; state: UnoGameState } {
  let deck = [...state.drawPile];
  if (deck.length < count) {
    deck = [...deck, ...buildUnoDeck()];
  }
  const drawn = deck.splice(0, count);
  const activeSeat = state.turnSeat;
  const currentHand = state.hands[activeSeat] || [];
  const nextHands = { ...state.hands, [activeSeat]: [...currentHand, ...drawn] };
  const nextTurn = (activeSeat + state.direction + 4) % 4;

  return {
    ok: true,
    state: {
      ...state,
      drawPile: deck,
      hands: nextHands,
      turnSeat: nextTurn,
      turnDeadlineAt: Date.now() + PARTY_TURN_DECISION_MS,
      updatedAt: Date.now(),
    },
  };
}

export function callUnoAction(
  state: UnoGameState,
  userId: string
): { ok: boolean; state: UnoGameState } {
  const seatIdx = state.players.findIndex((p) => p.userId === userId);
  if (seatIdx === -1) return { ok: false, state };
  const hand = state.hands[seatIdx] || [];
  if (hand.length > 2) return { ok: false, state }; // Valid with 1 or 2 cards

  return {
    ok: true,
    state: {
      ...state,
      unoCalledSeats: Array.from(new Set([...state.unoCalledSeats, seatIdx])),
      updatedAt: Date.now(),
    },
  };
}

export function catchUnoFailureAction(
  state: UnoGameState,
  targetSeat: number
): { ok: boolean; state: UnoGameState } {
  const hand = state.hands[targetSeat] || [];
  if (hand.length === 1 && !state.unoCalledSeats.includes(targetSeat)) {
    let deck = [...state.drawPile];
    if (deck.length < 2) deck = [...deck, ...buildUnoDeck()];
    const penalty = deck.splice(0, 2);
    const nextHands = { ...state.hands, [targetSeat]: [...hand, ...penalty] };
    return {
      ok: true,
      state: { ...state, drawPile: deck, hands: nextHands, updatedAt: Date.now() },
    };
  }
  return { ok: false, state };
}

export function resolveUnoWild4Challenge(
  state: UnoGameState,
  challengerSeat: number
): { ok: boolean; state: UnoGameState } {
  return { ok: true, state };
}

export function chooseBotUnoMove(
  state: UnoGameState,
  seatIndex: number
): { action: 'play' | 'draw'; cardId?: string; chosenColor?: UnoCardColor } {
  const hand = state.hands[seatIndex] || [];
  const top = state.discardPile[state.discardPile.length - 1];
  for (const c of hand) {
    if (c.color === 'wild' || c.color === state.activeColor || c.value === top.value) {
      return {
        action: 'play',
        cardId: c.id,
        chosenColor: c.color === 'wild' ? 'blue' : undefined,
      };
    }
  }
  return { action: 'draw' };
}

export function calculateUnoRoundScore(
  hands: Record<number, UnoCard[]>,
  winnerSeat: number
): number {
  let score = 0;
  for (const [s, cards] of Object.entries(hands)) {
    if (Number(s) === winnerSeat) continue;
    for (const c of cards) {
      if (['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(c.value)) {
        score += Number(c.value);
      } else if (['skip', 'reverse', 'draw2'].includes(c.value)) {
        score += 20;
      } else {
        score += 50; // wild & wild_draw4
      }
    }
  }
  return score;
}

export function startPartyMatch(state: PartyGameState): PartyGameState {
  return {
    ...state,
    status: 'playing',
    awaitingHostStart: false,
    updatedAt: Date.now(),
  };
}

export function claimPartyBotSeat(
  state: PartyGameState,
  seatIndex: number,
  human: { id: string; name: string; avatar?: string; color?: string }
): PartyGameState {
  const nextPlayers = [...state.players];
  const prev = nextPlayers[seatIndex];
  if (!prev) return state;

  nextPlayers[seatIndex] = {
    ...prev,
    userId: human.id,
    name: human.name,
    avatar: human.avatar || '🎮',
    color: human.color || prev.color,
    isBot: false,
  };
  return { ...state, players: nextPlayers, updatedAt: Date.now() };
}

export function vacatePartySeatToBot(
  state: PartyGameState,
  userId: string
): { changed: boolean; state: PartyGameState } {
  let changed = false;
  const nextPlayers = state.players.map((p) => {
    if (p && p.userId === userId && !p.isBot) {
      changed = true;
      return {
        ...p,
        userId: `bot-seat-${p.seatIndex}`,
        name: `Bot ${p.partyColor.toUpperCase()}`,
        avatar: '🤖',
        isBot: true,
      };
    }
    return p;
  });

  return {
    changed,
    state: changed ? { ...state, players: nextPlayers, updatedAt: Date.now() } : state,
  };
}

export function isUnoCardPlayable(state: UnoGameState, card: UnoCard): boolean {
  if (!state || !card) return false;
  if (card.color === 'wild' || card.color === state.activeColor) return true;
  const top = state.discardPile[state.discardPile.length - 1];
  return Boolean(top && card.value === top.value);
}


