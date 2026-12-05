export interface PokerCard {
  rank: number | string;
  suit: string;
  id?: string;
}

export interface PokerSeat {
  seatIndex: number;
  userId?: string;
  name: string;
  avatar: string;
  color: string;
  chips: number;
  holeCards: PokerCard[];
  currentBet: number;
  totalCommitted: number;
  folded: boolean;
  allIn: boolean;
  actedThisRound: boolean;
  isBot?: boolean;
  [key: string]: any;
}

export interface PokerGameState {
  phase: string;
  communityCards: PokerCard[];
  deck: PokerCard[];
  seats: (PokerSeat | null)[];
  pot: number;
  currentBet: number;
  activeTurnIndex: number;
  dealerIndex: number;
  handNumber: number;
  [key: string]: any;
}

export var STARTING_CHIPS = 1e3;
export var SMALL_BLIND = 10;
export var BIG_BLIND = 20;
export var POKER_BOT_PRESETS = [
  { name: "Bot Victoria", avatar: "\u{1F98A}", color: "#F59E0B" },
  { name: "Bot Maverick", avatar: "\u{1F981}", color: "#38BDF8" },
  { name: "Bot Sof\xEDa", avatar: "\u{1F431}", color: "#EC4899" },
  { name: "Bot Viper", avatar: "\u{1F985}", color: "#10B981" }
];
export function createInitialPokerState(humans, opts) {
  const seats = [null, null, null, null, null, null];
  humans.slice(0, 6).forEach((h, idx) => {
    seats[idx] = {
      seatIndex: idx,
      userId: h.id,
      name: h.name,
      avatar: h.avatar || "\u{1F0CF}",
      color: h.color || "#9146FF",
      chips: STARTING_CHIPS,
      holeCards: [],
      currentBet: 0,
      totalCommitted: 0,
      folded: false,
      allIn: false,
      actedThisRound: false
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
          isBot: true
        };
        botIdx += 1;
      }
    }
  }
  const base = {
    status: "waiting",
    street: "waiting",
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
    statusMessage: "Mesa lista \xB7 Toma asiento y pulsa Repartir.",
    updatedAt: Date.now()
  };
  if (opts?.autoStart) {
    return startNextPokerHand(base).state;
  }
  return base;
}
export function joinPokerSeat(state2, user, seatIndex) {
  const nextSeats = state2.seats.map((s) => s ? { ...s } : null);
  const curIdx = nextSeats.findIndex((s) => s && !s.isBot && s.userId === user.id);
  if (seatIndex === "spectate") {
    if (curIdx === -1) return { ok: false, state: state2 };
    if (state2.status === "playing" && !nextSeats[curIdx].folded) return { ok: false, state: state2 };
    nextSeats[curIdx] = null;
    return { ok: true, state: { ...state2, seats: nextSeats, updatedAt: Date.now() } };
  }
  const target = typeof seatIndex === "number" && seatIndex >= 0 && seatIndex < 6 ? seatIndex : nextSeats.findIndex((s) => s === null || s.isBot);
  if (target < 0 || target >= 6) return { ok: false, state: state2 };
  const occupant = nextSeats[target];
  if (occupant && !occupant.isBot && occupant.userId !== user.id) return { ok: false, state: state2 };
  const preservedChips = curIdx !== -1 && nextSeats[curIdx] ? nextSeats[curIdx].chips : STARTING_CHIPS;
  if (curIdx !== -1 && curIdx !== target) {
    nextSeats[curIdx] = null;
  }
  nextSeats[target] = {
    seatIndex: target,
    userId: user.id,
    name: user.name,
    avatar: user.avatar || "\u{1F0CF}",
    color: user.color || "#9146FF",
    chips: Math.max(preservedChips, 0) || STARTING_CHIPS,
    holeCards: [],
    currentBet: 0,
    totalCommitted: 0,
    folded: state2.status === "playing",
    allIn: false,
    actedThisRound: state2.status === "playing"
  };
  return { ok: true, state: { ...state2, seats: nextSeats, updatedAt: Date.now() } };
}
export function findNextOccupiedSeat(seats, fromSeat, predicate) {
  for (let offset = 1; offset <= 6; offset += 1) {
    const idx = (fromSeat + offset) % 6;
    const s = seats[idx];
    if (s && predicate(s)) return idx;
  }
  return -1;
}
export function startNextPokerHand(state2) {
  const nextSeats = state2.seats.map((s) => {
    if (!s) return null;
    const chips = s.chips > 0 ? s.chips : s.isBot ? STARTING_CHIPS : STARTING_CHIPS;
    return {
      ...s,
      chips,
      holeCards: [],
      currentBet: 0,
      totalCommitted: 0,
      folded: false,
      allIn: false,
      actedThisRound: false,
      lastActionLabel: void 0,
      revealedHand: null
    };
  });
  const activeSeatIndices = nextSeats.map((s, i) => s && s.chips > 0 ? i : -1).filter((i) => i !== -1);
  if (activeSeatIndices.length < 2) {
    return { ok: false, error: "Se necesitan al menos 2 jugadores en la mesa.", state: state2 };
  }
  const deck = createShuffledDeck();
  const handNumber = state2.handNumber + 1;
  const dealerSeat = handNumber === 1 ? activeSeatIndices[0] : findNextOccupiedSeat(nextSeats, state2.dealerSeat, (s) => s.chips > 0);
  const isHeadsUp = activeSeatIndices.length === 2;
  const sbSeat = isHeadsUp ? dealerSeat : findNextOccupiedSeat(nextSeats, dealerSeat, (s) => s.chips > 0);
  const bbSeat = findNextOccupiedSeat(nextSeats, sbSeat, (s) => s.chips > 0);
  for (const idx of activeSeatIndices) {
    nextSeats[idx].holeCards = [deck.pop(), deck.pop()];
  }
  let pot = 0;
  const postBlind = (idx, amount, label) => {
    const seat = nextSeats[idx];
    const actual = Math.min(seat.chips, amount);
    seat.chips -= actual;
    seat.currentBet = actual;
    seat.totalCommitted = actual;
    if (seat.chips === 0) seat.allIn = true;
    seat.lastActionLabel = `${label} $${actual}`;
    pot += actual;
  };
  postBlind(sbSeat, state2.smallBlind, "SB");
  postBlind(bbSeat, state2.bigBlind, "BB");
  const firstTurn = findNextOccupiedSeat(nextSeats, bbSeat, (s) => !s.folded && !s.allIn);
  return {
    ok: true,
    state: {
      ...state2,
      status: "playing",
      street: "preflop",
      handNumber,
      dealerSeat,
      sbSeat,
      bbSeat,
      turnSeat: firstTurn,
      pot,
      currentBet: Math.max(nextSeats[sbSeat].currentBet, nextSeats[bbSeat].currentBet),
      minRaiseIncrement: state2.bigBlind,
      communityCards: [],
      deck,
      seats: nextSeats,
      winners: [],
      statusMessage: `Mano #${handNumber} \xB7 Pre-Flop`,
      updatedAt: Date.now()
    }
  };
}
export function resolveShowdownOrLastStanding(state2) {
  const nextSeats = state2.seats.map((s) => s ? { ...s } : null);
  const deck = [...state2.deck];
  const board = [...state2.communityCards];
  const contenders = nextSeats.filter((s) => Boolean(s && !s.folded));
  if (contenders.length === 1) {
    const sole = contenders[0];
    sole.chips += state2.pot;
    return {
      ...state2,
      status: "finished",
      street: "showdown",
      turnSeat: -1,
      seats: nextSeats,
      winners: [
        {
          seatIndex: sole.seatIndex,
          userId: sole.userId,
          name: sole.name,
          amount: state2.pot,
          hand: null
        }
      ],
      statusMessage: `${sole.name} gana $${state2.pot} (todos se retiraron)`,
      updatedAt: Date.now()
    };
  }
  while (board.length < 5 && deck.length > 0) {
    board.push(deck.pop());
  }
  const evalMap = /* @__PURE__ */ new Map();
  for (const c of contenders) {
    const ev = evaluateBest5Of7([...c.holeCards, ...board]);
    c.revealedHand = ev;
    evalMap.set(c.seatIndex, ev);
  }
  const levels = Array.from(
    new Set(
      nextSeats.filter((s) => Boolean(s && s.totalCommitted > 0)).map((s) => s.totalCommitted)
    )
  ).sort((a, b) => a - b);
  const payoutBySeat = /* @__PURE__ */ new Map();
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
      let bestGroup = [eligible[0]];
      for (let i = 1; i < eligible.length; i += 1) {
        const cmp = compareHandTuples(
          evalMap.get(eligible[i].seatIndex).scoreTuple,
          evalMap.get(bestGroup[0].seatIndex).scoreTuple
        );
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
  const winners = [];
  for (const [seatIdx, amount] of payoutBySeat.entries()) {
    const s = nextSeats[seatIdx];
    s.chips += amount;
    winners.push({
      seatIndex: seatIdx,
      userId: s.userId,
      name: s.name,
      amount,
      hand: evalMap.get(seatIdx) || null
    });
  }
  winners.sort((a, b) => b.amount - a.amount);
  const topWinner = winners[0];
  const label = topWinner?.hand?.categoryLabelEs ? ` (${topWinner.hand.categoryLabelEs})` : "";
  return {
    ...state2,
    status: "finished",
    street: "showdown",
    turnSeat: -1,
    communityCards: board,
    deck,
    seats: nextSeats,
    winners,
    statusMessage: topWinner ? `${topWinner.name} gana $${topWinner.amount}${label}` : "Showdown completado",
    updatedAt: Date.now()
  };
}
export function advanceStreetOrNextTurn(state2) {
  const activeNotFolded = state2.seats.filter((s) => Boolean(s && !s.folded));
  if (activeNotFolded.length <= 1) {
    return resolveShowdownOrLastStanding(state2);
  }
  const canAct = activeNotFolded.filter((s) => !s.allIn);
  const everyoneMatched = canAct.every(
    (s) => s.actedThisRound && s.currentBet === state2.currentBet
  );
  if (everyoneMatched) {
    const nextSeats = state2.seats.map(
      (s) => s ? {
        ...s,
        currentBet: 0,
        actedThisRound: false,
        lastActionLabel: s.folded ? "Retirado" : s.allIn ? "All-In" : void 0
      } : null
    );
    const deck = [...state2.deck];
    const board = [...state2.communityCards];
    let nextStreet = state2.street;
    if (state2.street === "preflop") {
      nextStreet = "flop";
      board.push(deck.pop(), deck.pop(), deck.pop());
    } else if (state2.street === "flop") {
      nextStreet = "turn";
      board.push(deck.pop());
    } else if (state2.street === "turn") {
      nextStreet = "river";
      board.push(deck.pop());
    } else {
      return resolveShowdownOrLastStanding(state2);
    }
    if (canAct.length <= 1) {
      return resolveShowdownOrLastStanding({
        ...state2,
        street: nextStreet,
        communityCards: board,
        deck,
        seats: nextSeats,
        currentBet: 0
      });
    }
    const firstTurn = findNextOccupiedSeat(
      nextSeats,
      state2.dealerSeat,
      (s) => !s.folded && !s.allIn
    );
    const streetNames = {
      waiting: "Esperando",
      preflop: "Pre-Flop",
      flop: "Flop",
      turn: "Turn",
      river: "River",
      showdown: "Showdown"
    };
    return {
      ...state2,
      street: nextStreet,
      communityCards: board,
      deck,
      seats: nextSeats,
      currentBet: 0,
      minRaiseIncrement: state2.bigBlind,
      turnSeat: firstTurn,
      statusMessage: `Mano #${state2.handNumber} \xB7 ${streetNames[nextStreet]}`,
      updatedAt: Date.now()
    };
  }
  const nextTurn = findNextOccupiedSeat(
    state2.seats,
    state2.turnSeat,
    (s) => !s.folded && !s.allIn
  );
  if (nextTurn === -1) {
    return resolveShowdownOrLastStanding(state2);
  }
  return {
    ...state2,
    turnSeat: nextTurn,
    updatedAt: Date.now()
  };
}
export function applyPokerAction(state2, userId, action, raiseToAmount) {
  if (state2.status !== "playing") {
    return { ok: false, error: "La mano no est\xE1 activa.", state: state2 };
  }
  const seat = state2.seats[state2.turnSeat];
  if (!seat || seat.userId !== userId) {
    return { ok: false, error: "No es tu turno.", state: state2 };
  }
  const nextSeats = state2.seats.map((s) => s ? { ...s } : null);
  const actor = nextSeats[state2.turnSeat];
  let nextPot = state2.pot;
  let nextCurrentBet = state2.currentBet;
  let nextMinRaise = state2.minRaiseIncrement;
  const toCall = Math.max(0, state2.currentBet - actor.currentBet);
  if (action === "fold") {
    actor.folded = true;
    actor.actedThisRound = true;
    actor.lastActionLabel = "Fold";
  } else if (action === "check") {
    if (toCall > 0) {
      return { ok: false, error: "Debes igualar la apuesta o retirarte.", state: state2 };
    }
    actor.actedThisRound = true;
    actor.lastActionLabel = "Pasar";
  } else if (action === "call") {
    const pay = Math.min(actor.chips, toCall);
    actor.chips -= pay;
    actor.currentBet += pay;
    actor.totalCommitted += pay;
    nextPot += pay;
    if (actor.chips === 0) actor.allIn = true;
    actor.actedThisRound = true;
    actor.lastActionLabel = actor.allIn ? "All-In" : toCall === 0 ? "Pasar" : `Igualar $${pay}`;
  } else if (action === "all_in") {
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
  } else if (action === "raise") {
    const minRaiseTo = state2.currentBet + state2.minRaiseIncrement;
    const targetTotalBet = Math.max(minRaiseTo, Math.floor(raiseToAmount || minRaiseTo));
    const maxPossible = actor.currentBet + actor.chips;
    const clampedTarget = Math.min(targetTotalBet, maxPossible);
    const delta = Math.max(0, clampedTarget - actor.currentBet);
    if (delta <= 0) {
      return { ok: false, error: "Cantidad de subida inv\xE1lida.", state: state2 };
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
    actor.lastActionLabel = actor.allIn ? "All-In" : `Subir $${actor.currentBet}`;
  }
  const nextState = advanceStreetOrNextTurn({
    ...state2,
    pot: nextPot,
    currentBet: nextCurrentBet,
    minRaiseIncrement: nextMinRaise,
    seats: nextSeats
  });
  return { ok: true, state: nextState };
}


export interface PokerCard {
  id: string;
  rank: number;
  suit: 'spades' | 'hearts' | 'diamonds' | 'clubs';
}

export type PokerActionType = 'fold' | 'check' | 'call' | 'raise' | 'all_in';

export interface EvaluatedHand {
  category: number;
  rankName: string;
  scoreTuple: number[];
  best5Ids: string[];
}

export function createShuffledDeck(): PokerCard[] {
  const suits: PokerCard['suit'][] = ['spades', 'hearts', 'diamonds', 'clubs'];
  const deck: PokerCard[] = [];
  for (const s of suits) {
    for (let r = 2; r <= 14; r++) {
      deck.push({ id: `${r}-${s}`, rank: r, suit: s });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

function evaluate5Cards(cards5: PokerCard[]): { category: number; rankName: string; scoreTuple: number[] } {
  const sorted = [...cards5].sort((a, b) => b.rank - a.rank);
  const ranks = sorted.map((c) => c.rank);
  const isFlush = sorted.every((c) => c.suit === sorted[0].suit);

  // Check straight
  let isStraight = false;
  let straightHigh = 0;
  if (
    ranks[0] - ranks[1] === 1 &&
    ranks[1] - ranks[2] === 1 &&
    ranks[2] - ranks[3] === 1 &&
    ranks[3] - ranks[4] === 1
  ) {
    isStraight = true;
    straightHigh = ranks[0];
  } else if (
    ranks[0] === 14 &&
    ranks[1] === 5 &&
    ranks[2] === 4 &&
    ranks[3] === 3 &&
    ranks[4] === 2
  ) {
    // Wheel A-2-3-4-5
    isStraight = true;
    straightHigh = 5;
  }

  if (isFlush && isStraight) {
    if (straightHigh === 14) {
      return { category: 9, rankName: 'Escalera Real', scoreTuple: [9, 14] };
    }
    return { category: 8, rankName: 'Escalera de Color', scoreTuple: [8, straightHigh] };
  }

  const counts: Record<number, number> = {};
  for (const r of ranks) counts[r] = (counts[r] || 0) + 1;
  const groups = Object.entries(counts)
    .map(([r, count]) => ({ rank: Number(r), count }))
    .sort((a, b) => b.count - a.count || b.rank - a.rank);

  if (groups[0].count === 4) {
    return {
      category: 7,
      rankName: 'Póker',
      scoreTuple: [7, groups[0].rank, groups[1].rank],
    };
  }
  if (groups[0].count === 3 && groups[1].count === 2) {
    return {
      category: 6,
      rankName: 'Full House',
      scoreTuple: [6, groups[0].rank, groups[1].rank],
    };
  }
  if (isFlush) {
    return {
      category: 5,
      rankName: 'Color',
      scoreTuple: [5, ...ranks],
    };
  }
  if (isStraight) {
    return {
      category: 4,
      rankName: 'Escalera',
      scoreTuple: [4, straightHigh],
    };
  }
  if (groups[0].count === 3) {
    return {
      category: 3,
      rankName: 'Trío',
      scoreTuple: [3, groups[0].rank, groups[1].rank, groups[2].rank],
    };
  }
  if (groups[0].count === 2 && groups[1].count === 2) {
    return {
      category: 2,
      rankName: 'Doble Pareja',
      scoreTuple: [2, groups[0].rank, groups[1].rank, groups[2].rank],
    };
  }
  if (groups[0].count === 2) {
    return {
      category: 1,
      rankName: 'Pareja',
      scoreTuple: [1, groups[0].rank, groups[1].rank, groups[2].rank, groups[3].rank],
    };
  }
  return {
    category: 0,
    rankName: 'Carta Alta',
    scoreTuple: [0, ...ranks],
  };
}

export function comparePokerHands(a: EvaluatedHand, b: EvaluatedHand): number {
  const len = Math.max(a.scoreTuple.length, b.scoreTuple.length);
  for (let i = 0; i < len; i++) {
    const va = a.scoreTuple[i] ?? 0;
    const vb = b.scoreTuple[i] ?? 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

export function evaluateBest5Of7(cards: PokerCard[]): EvaluatedHand {
  if (cards.length <= 5) {
    const res = evaluate5Cards(cards);
    return { ...res, best5Ids: cards.map((c) => c.id) };
  }

  // 6 or 7 cards: check all 5-combinations
  let bestHand: EvaluatedHand | null = null;
  const n = cards.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        for (let l = k + 1; l < n; l++) {
          for (let m = l + 1; m < n; m++) {
            const subset = [cards[i], cards[j], cards[k], cards[l], cards[m]];
            const ev = evaluate5Cards(subset);
            const candidate: EvaluatedHand = { ...ev, best5Ids: subset.map((c) => c.id) };
            if (!bestHand || comparePokerHands(candidate, bestHand) > 0) {
              bestHand = candidate;
            }
          }
        }
      }
    }
  }
  return bestHand!;
}

export function evaluateBestPokerHand(cards: PokerCard[]): EvaluatedHand {
  return evaluateBest5Of7(cards);
}

export function redactPokerStateForUser(
  state: any,
  userId: string
): any {
  if (state.stage === 'showdown') {
    return state;
  }
  const nextSeats = state.seats.map((s: any) => {
    if (!s) return null;
    if (s.userId === userId) return s;
    return {
      ...s,
      holeCards: [],
    };
  });
  return {
    ...state,
    seats: nextSeats,
  };
}

export function choosePokerBotAction(
  state: any
): { action: PokerActionType; raiseTo?: number } {
  const actor = state.seats[state.turnSeat];
  if (!actor) return { action: 'check' };

  const callCost = Math.max(0, state.currentBet - actor.currentBet);
  if (callCost === 0) {
    return { action: 'check' };
  }
  if (callCost <= actor.chips * 0.35) {
    return { action: 'call' };
  }
  return { action: 'fold' };
}

export function formatPokerRank(rank: number | string): string {
  const n = Number(rank);
  if (n === 14) return 'A';
  if (n === 13) return 'K';
  if (n === 12) return 'Q';
  if (n === 11) return 'J';
  if (Number.isFinite(n) && n >= 2 && n <= 10) return String(n);
  return String(rank || '');
}


