import {
  type PokerActionKind,
  type PokerCard,
  type PokerGameState,
  type PokerHandEvaluation,
  type PokerRank,
  type PokerSeatState,
  type PokerStreet,
  type PokerSuit,
  type PokerWinnerSummary,
  choosePokerBotAction,
  compareHandTuples,
  createShuffledDeck,
  evaluateBest5Of7,
  evaluateExact5,
  formatPokerRank,
  redactPokerStateForUser,
} from './pokerHandEvaluator.ts';

export type {
  PokerActionKind,
  PokerCard,
  PokerGameState,
  PokerHandEvaluation,
  PokerRank,
  PokerSeatState,
  PokerStreet,
  PokerSuit,
  PokerWinnerSummary,
};

export type PokerSeat = PokerSeatState;
export type PokerActionType = PokerActionKind;

export {
  choosePokerBotAction,
  compareHandTuples,
  createShuffledDeck,
  evaluateBest5Of7,
  evaluateExact5,
  formatPokerRank,
  redactPokerStateForUser,
};

export interface PokerHumanIdentity {
  id: string;
  name: string;
  avatar?: string;
  color?: string;
}

export const STARTING_CHIPS = 1000;
export const SMALL_BLIND = 10;
export const BIG_BLIND = 20;

const POKER_BOT_PRESETS = [
  { name: 'Bot Victoria', avatar: '🦊', color: '#F59E0B' },
  { name: 'Bot Maverick', avatar: '🦁', color: '#38BDF8' },
  { name: 'Bot Sofía', avatar: '🐱', color: '#EC4899' },
  { name: 'Bot Viper', avatar: '🦅', color: '#10B981' },
];

export function createInitialPokerState(
  humans: PokerHumanIdentity[],
  opts?: { fillWithBots?: boolean; autoStart?: boolean }
): PokerGameState {
  const seats: Array<PokerSeatState | null> = [null, null, null, null, null, null];
  humans.slice(0, 6).forEach((h, idx) => {
    seats[idx] = {
      seatIndex: idx,
      userId: h.id,
      name: h.name,
      avatar: h.avatar || '🃏',
      color: h.color || '#9146FF',
      chips: STARTING_CHIPS,
      holeCards: [],
      currentBet: 0,
      totalCommitted: 0,
      folded: false,
      allIn: false,
      actedThisRound: false,
    };
  });

  if (opts?.fillWithBots) {
    const botSlots = [2, 4, 1, 5];
    let botIdx = 0;
    for (const sIdx of botSlots) {
      if (seats[sIdx] === null && botIdx < 3) {
        const preset = POKER_BOT_PRESETS[botIdx];
        seats[sIdx] = {
          seatIndex: sIdx,
          userId: `bot-poker-${sIdx}`,
          name: preset.name,
          avatar: preset.avatar,
          color: preset.color,
          chips: STARTING_CHIPS,
          holeCards: [],
          currentBet: 0,
          totalCommitted: 0,
          folded: false,
          allIn: false,
          actedThisRound: false,
          isBot: true,
        };
        botIdx += 1;
      }
    }
  }

  const base: PokerGameState = {
    status: 'waiting',
    street: 'waiting',
    handNumber: 0,
    smallBlind: SMALL_BLIND,
    bigBlind: BIG_BLIND,
    dealerSeat: 0,
    sbSeat: 0,
    bbSeat: 0,
    turnSeat: -1,
    pot: 0,
    currentBet: 0,
    minRaiseIncrement: BIG_BLIND,
    communityCards: [],
    deck: [],
    seats,
    winners: [],
    statusMessage: 'Mesa lista · Toma asiento y pulsa Repartir.',
    updatedAt: Date.now(),
  };

  if (opts?.autoStart) {
    return startNextPokerHand(base).state;
  }
  return base;
}

export function joinPokerSeat(
  state: PokerGameState,
  user: PokerHumanIdentity,
  seatIndex?: number | 'spectate'
): { ok: boolean; state: PokerGameState } {
  const nextSeats = state.seats.map((s) => (s ? { ...s } : null));
  const curIdx = nextSeats.findIndex((s) => s && !s.isBot && s.userId === user.id);

  if (seatIndex === 'spectate') {
    if (curIdx === -1) return { ok: false, state };
    const existingSeat = nextSeats[curIdx];
    if (state.status === 'playing' && existingSeat && !existingSeat.folded) {
      return { ok: false, state };
    }
    nextSeats[curIdx] = null;
    return { ok: true, state: { ...state, seats: nextSeats, updatedAt: Date.now() } };
  }

  const target =
    typeof seatIndex === 'number' && seatIndex >= 0 && seatIndex < 6
      ? seatIndex
      : nextSeats.findIndex((s) => s === null || s.isBot);

  if (target < 0 || target >= 6) return { ok: false, state };
  const occupant = nextSeats[target];
  if (occupant && !occupant.isBot && occupant.userId !== user.id) {
    return { ok: false, state };
  }

  const curSeat = curIdx !== -1 ? nextSeats[curIdx] : null;
  const preservedChips = curSeat ? curSeat.chips : STARTING_CHIPS;
  if (curIdx !== -1 && curIdx !== target) {
    nextSeats[curIdx] = null;
  }

  nextSeats[target] = {
    seatIndex: target,
    userId: user.id,
    name: user.name,
    avatar: user.avatar || '🃏',
    color: user.color || '#9146FF',
    chips: Math.max(preservedChips, 0) || STARTING_CHIPS,
    holeCards: [],
    currentBet: 0,
    totalCommitted: 0,
    folded: state.status === 'playing',
    allIn: false,
    actedThisRound: state.status === 'playing',
  };

  return { ok: true, state: { ...state, seats: nextSeats, updatedAt: Date.now() } };
}

function findNextOccupiedSeat(
  seats: Array<PokerSeatState | null>,
  fromSeat: number,
  predicate: (seat: PokerSeatState) => boolean
): number {
  for (let offset = 1; offset <= 6; offset += 1) {
    const idx = (fromSeat + offset) % 6;
    const s = seats[idx];
    if (s && predicate(s)) return idx;
  }
  return -1;
}

export function startNextPokerHand(state: PokerGameState): {
  ok: boolean;
  error?: string;
  state: PokerGameState;
} {
  const nextSeats = state.seats.map((s) => {
    if (!s) return null;
    const chips = s.chips > 0 ? s.chips : STARTING_CHIPS;
    return {
      ...s,
      chips,
      holeCards: [] as PokerCard[],
      currentBet: 0,
      totalCommitted: 0,
      folded: false,
      allIn: false,
      actedThisRound: false,
      lastActionLabel: undefined as string | undefined,
      revealedHand: null,
    };
  });

  const activeSeatIndices = nextSeats
    .map((s, i) => (s && s.chips > 0 ? i : -1))
    .filter((i) => i !== -1);

  if (activeSeatIndices.length < 2) {
    return { ok: false, error: 'Se necesitan al menos 2 jugadores en la mesa.', state };
  }

  const deck = createShuffledDeck();
  const handNumber = state.handNumber + 1;
  const dealerSeat =
    handNumber === 1
      ? activeSeatIndices[0]
      : findNextOccupiedSeat(nextSeats, state.dealerSeat, (s) => s.chips > 0);
  const isHeadsUp = activeSeatIndices.length === 2;
  const sbSeat = isHeadsUp
    ? dealerSeat
    : findNextOccupiedSeat(nextSeats, dealerSeat, (s) => s.chips > 0);
  const bbSeat = findNextOccupiedSeat(nextSeats, sbSeat, (s) => s.chips > 0);

  for (const idx of activeSeatIndices) {
    const seat = nextSeats[idx];
    const c1 = deck.pop();
    const c2 = deck.pop();
    if (seat && c1 && c2) {
      seat.holeCards = [c1, c2];
    }
  }

  let pot = 0;
  const postBlind = (idx: number, amount: number, label: string) => {
    const seat = nextSeats[idx];
    if (!seat) return;
    const actual = Math.min(seat.chips, amount);
    seat.chips -= actual;
    seat.currentBet = actual;
    seat.totalCommitted = actual;
    if (seat.chips === 0) seat.allIn = true;
    seat.lastActionLabel = `${label} $${actual}`;
    pot += actual;
  };

  postBlind(sbSeat, state.smallBlind, 'SB');
  postBlind(bbSeat, state.bigBlind, 'BB');

  const firstTurn = findNextOccupiedSeat(nextSeats, bbSeat, (s) => !s.folded && !s.allIn);
  const sbCurrentBet = nextSeats[sbSeat]?.currentBet ?? 0;
  const bbCurrentBet = nextSeats[bbSeat]?.currentBet ?? 0;

  return {
    ok: true,
    state: {
      ...state,
      status: 'playing',
      street: 'preflop',
      handNumber,
      dealerSeat,
      sbSeat,
      bbSeat,
      turnSeat: firstTurn,
      pot,
      currentBet: Math.max(sbCurrentBet, bbCurrentBet),
      minRaiseIncrement: state.bigBlind,
      communityCards: [],
      deck,
      seats: nextSeats,
      winners: [],
      statusMessage: `Mano #${handNumber} · Pre-Flop`,
      updatedAt: Date.now(),
    },
  };
}

function resolveShowdownOrLastStanding(state: PokerGameState): PokerGameState {
  const nextSeats = state.seats.map((s) => (s ? { ...s } : null));
  const deck = [...state.deck];
  const board = [...state.communityCards];
  const contenders = nextSeats.filter((s): s is PokerSeatState => Boolean(s && !s.folded));

  if (contenders.length === 1) {
    const sole = contenders[0];
    sole.chips += state.pot;
    return {
      ...state,
      status: 'finished',
      street: 'showdown',
      turnSeat: -1,
      seats: nextSeats,
      winners: [
        {
          seatIndex: sole.seatIndex,
          userId: sole.userId,
          name: sole.name,
          amount: state.pot,
          hand: null,
        },
      ],
      statusMessage: `${sole.name} gana $${state.pot} (todos se retiraron)`,
      updatedAt: Date.now(),
    };
  }

  while (board.length < 5 && deck.length > 0) {
    const card = deck.pop();
    if (card) board.push(card);
  }

  const evalMap = new Map<number, PokerHandEvaluation>();
  for (const c of contenders) {
    const ev = evaluateBest5Of7([...c.holeCards, ...board]);
    c.revealedHand = ev;
    evalMap.set(c.seatIndex, ev);
  }

  const levels = Array.from(
    new Set(
      nextSeats
        .filter((s): s is PokerSeatState => Boolean(s && s.totalCommitted > 0))
        .map((s) => s.totalCommitted)
    )
  ).sort((a, b) => a - b);

  const payoutBySeat = new Map<number, number>();
  let prevLevel = 0;

  for (const level of levels) {
    const slice = level - prevLevel;
    if (slice <= 0) continue;
    let slicePot = 0;
    for (const s of nextSeats) {
      if (s && s.totalCommitted > prevLevel) {
        slicePot += Math.min(slice, s.totalCommitted - prevLevel);
      }
    }
    const eligible = contenders.filter((c) => c.totalCommitted >= level);
    if (eligible.length > 0 && slicePot > 0) {
      let bestGroup: PokerSeatState[] = [eligible[0]];
      for (let i = 1; i < eligible.length; i += 1) {
        const candEval = evalMap.get(eligible[i].seatIndex);
        const bestEval = evalMap.get(bestGroup[0].seatIndex);
        if (!candEval || !bestEval) continue;
        const cmp = compareHandTuples(candEval.scoreTuple, bestEval.scoreTuple);
        if (cmp > 0) bestGroup = [eligible[i]];
        else if (cmp === 0) bestGroup.push(eligible[i]);
      }
      const share = Math.floor(slicePot / bestGroup.length);
      let rem = slicePot - share * bestGroup.length;
      for (const w of bestGroup) {
        const extra = rem > 0 ? 1 : 0;
        if (rem > 0) rem -= 1;
        payoutBySeat.set(w.seatIndex, (payoutBySeat.get(w.seatIndex) || 0) + share + extra);
      }
    }
    prevLevel = level;
  }

  const winners: PokerWinnerSummary[] = [];
  for (const [seatIdx, amount] of payoutBySeat.entries()) {
    const s = nextSeats[seatIdx];
    if (!s) continue;
    s.chips += amount;
    winners.push({
      seatIndex: seatIdx,
      userId: s.userId,
      name: s.name,
      amount,
      hand: evalMap.get(seatIdx) || null,
    });
  }
  winners.sort((a, b) => b.amount - a.amount);
  const topWinner = winners[0];
  const label = topWinner?.hand?.categoryLabelEs ? ` (${topWinner.hand.categoryLabelEs})` : '';

  return {
    ...state,
    status: 'finished',
    street: 'showdown',
    turnSeat: -1,
    communityCards: board,
    deck,
    seats: nextSeats,
    winners,
    statusMessage: topWinner
      ? `${topWinner.name} gana $${topWinner.amount}${label}`
      : 'Showdown completado',
    updatedAt: Date.now(),
  };
}

function advanceStreetOrNextTurn(state: PokerGameState): PokerGameState {
  const activeNotFolded = state.seats.filter((s): s is PokerSeatState => Boolean(s && !s.folded));
  if (activeNotFolded.length <= 1) {
    return resolveShowdownOrLastStanding(state);
  }
  const canAct = activeNotFolded.filter((s) => !s.allIn);
  const everyoneMatched = canAct.every(
    (s) => s.actedThisRound && s.currentBet === state.currentBet
  );

  if (everyoneMatched) {
    const nextSeats = state.seats.map((s) =>
      s
        ? {
            ...s,
            currentBet: 0,
            actedThisRound: false,
            lastActionLabel: s.folded ? 'Retirado' : s.allIn ? 'All-In' : undefined,
          }
        : null
    );
    const deck = [...state.deck];
    const board = [...state.communityCards];
    let nextStreet: PokerStreet = state.street;

    if (state.street === 'preflop') {
      nextStreet = 'flop';
      const c1 = deck.pop();
      const c2 = deck.pop();
      const c3 = deck.pop();
      if (c1) board.push(c1);
      if (c2) board.push(c2);
      if (c3) board.push(c3);
    } else if (state.street === 'flop') {
      nextStreet = 'turn';
      const c1 = deck.pop();
      if (c1) board.push(c1);
    } else if (state.street === 'turn') {
      nextStreet = 'river';
      const c1 = deck.pop();
      if (c1) board.push(c1);
    } else {
      return resolveShowdownOrLastStanding(state);
    }

    if (canAct.length <= 1) {
      return resolveShowdownOrLastStanding({
        ...state,
        street: nextStreet,
        communityCards: board,
        deck,
        seats: nextSeats,
        currentBet: 0,
      });
    }

    const firstTurn = findNextOccupiedSeat(
      nextSeats,
      state.dealerSeat,
      (s) => !s.folded && !s.allIn
    );
    const streetNames: Record<PokerStreet, string> = {
      waiting: 'Esperando',
      preflop: 'Pre-Flop',
      flop: 'Flop',
      turn: 'Turn',
      river: 'River',
      showdown: 'Showdown',
    };

    return {
      ...state,
      street: nextStreet,
      communityCards: board,
      deck,
      seats: nextSeats,
      currentBet: 0,
      minRaiseIncrement: state.bigBlind,
      turnSeat: firstTurn,
      statusMessage: `Mano #${state.handNumber} · ${streetNames[nextStreet]}`,
      updatedAt: Date.now(),
    };
  }

  const nextTurn = findNextOccupiedSeat(
    state.seats,
    state.turnSeat,
    (s) => !s.folded && !s.allIn
  );
  if (nextTurn === -1) {
    return resolveShowdownOrLastStanding(state);
  }
  return {
    ...state,
    turnSeat: nextTurn,
    updatedAt: Date.now(),
  };
}

export function applyPokerAction(
  state: PokerGameState,
  userId: string,
  action: PokerActionKind,
  raiseToAmount?: number
): { ok: boolean; error?: string; state: PokerGameState } {
  if (state.status !== 'playing') {
    return { ok: false, error: 'La mano no está activa.', state };
  }
  const seat = state.seats[state.turnSeat];
  if (!seat || seat.userId !== userId) {
    return { ok: false, error: 'No es tu turno.', state };
  }

  const nextSeats = state.seats.map((s) => (s ? { ...s } : null));
  const actor = nextSeats[state.turnSeat];
  if (!actor) {
    return { ok: false, error: 'Asiento inválido.', state };
  }

  let nextPot = state.pot;
  let nextCurrentBet = state.currentBet;
  let nextMinRaise = state.minRaiseIncrement;
  const toCall = Math.max(0, state.currentBet - actor.currentBet);

  if (action === 'fold') {
    actor.folded = true;
    actor.actedThisRound = true;
    actor.lastActionLabel = 'Fold';
  } else if (action === 'check') {
    if (toCall > 0) {
      return { ok: false, error: 'Debes igualar la apuesta o retirarte.', state };
    }
    actor.actedThisRound = true;
    actor.lastActionLabel = 'Pasar';
  } else if (action === 'call') {
    const pay = Math.min(actor.chips, toCall);
    actor.chips -= pay;
    actor.currentBet += pay;
    actor.totalCommitted += pay;
    nextPot += pay;
    if (actor.chips === 0) actor.allIn = true;
    actor.actedThisRound = true;
    actor.lastActionLabel = actor.allIn
      ? 'All-In'
      : toCall === 0
      ? 'Pasar'
      : `Igualar $${pay}`;
  } else if (action === 'all_in') {
    const pay = actor.chips;
    const prevBet = actor.currentBet;
    actor.chips = 0;
    actor.currentBet += pay;
    actor.totalCommitted += pay;
    nextPot += pay;
    actor.allIn = true;
    actor.actedThisRound = true;
    if (actor.currentBet > nextCurrentBet) {
      const raiseDiff = actor.currentBet - nextCurrentBet;
      if (raiseDiff >= nextMinRaise) nextMinRaise = raiseDiff;
      nextCurrentBet = actor.currentBet;
      for (const s of nextSeats) {
        if (s && s.seatIndex !== actor.seatIndex && !s.folded && !s.allIn) {
          s.actedThisRound = false;
        }
      }
    }
    actor.lastActionLabel = prevBet > 0 ? `All-In $${actor.currentBet}` : `All-In $${pay}`;
  } else if (action === 'raise') {
    const minRaiseTo = state.currentBet + state.minRaiseIncrement;
    const targetTotalBet = Math.max(minRaiseTo, Math.floor(raiseToAmount || minRaiseTo));
    const maxPossible = actor.currentBet + actor.chips;
    const clampedTarget = Math.min(targetTotalBet, maxPossible);
    const delta = Math.max(0, clampedTarget - actor.currentBet);
    if (delta <= 0) {
      return { ok: false, error: 'Cantidad de subida inválida.', state };
    }
    actor.chips -= delta;
    actor.currentBet += delta;
    actor.totalCommitted += delta;
    nextPot += delta;
    if (actor.chips === 0) actor.allIn = true;
    if (actor.currentBet > nextCurrentBet) {
      const raiseDiff = actor.currentBet - nextCurrentBet;
      if (raiseDiff >= nextMinRaise) nextMinRaise = raiseDiff;
      nextCurrentBet = actor.currentBet;
      for (const s of nextSeats) {
        if (s && s.seatIndex !== actor.seatIndex && !s.folded && !s.allIn) {
          s.actedThisRound = false;
        }
      }
    }
    actor.actedThisRound = true;
    actor.lastActionLabel = actor.allIn ? 'All-In' : `Subir $${actor.currentBet}`;
  }

  const nextState = advanceStreetOrNextTurn({
    ...state,
    pot: nextPot,
    currentBet: nextCurrentBet,
    minRaiseIncrement: nextMinRaise,
    seats: nextSeats,
  });

  return { ok: true, state: nextState };
}
