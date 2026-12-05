import * as _pt from "./typesAndSeats.ts";
export var UNO_TARGET_SCORE = 500;
export function buildUnoDeck() {
  const cards = [];
  let seq = 1;
  const push = (color, value) => {
    cards.push({ id: `u-${seq++}`, color, value });
  };
  for (const c of PARTY_COLORS) {
    push(c, "0");
    const vals = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "skip", "reverse", "draw2"];
    for (const v of vals) {
      push(c, v);
      push(c, v);
    }
  }
  for (let i = 0; i < 4; i += 1) {
    push("wild", "wild");
    push("wild", "wild4");
  }
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}
export function getUnoCardPoints(card) {
  if (card.value === "wild" || card.value === "wild4") return 50;
  if (card.value === "skip" || card.value === "reverse" || card.value === "draw2") return 20;
  return Number.parseInt(card.value, 10) || 0;
}
export function calculateUnoRoundScore(hands, winnerSeat) {
  let total = 0;
  for (const [seatStr, hand] of Object.entries(hands)) {
    if (Number(seatStr) === winnerSeat) continue;
    for (const c of hand) total += getUnoCardPoints(c);
  }
  return total;
}
export function createInitialUnoState(humans, opts) {
  const basePlayers = opts?.preservedSeats ? preserveSeatsForRematch(opts.preservedSeats, humans) : buildFourSeats(humans);
  const players = basePlayers.map((pl, idx) => ({
    ...pl,
    score: opts?.existingScores?.[idx] ?? pl.score
  }));
  const waitForHost = Boolean(opts?.waitForHost);
  const now = Date.now();
  const deck = buildUnoDeck();
  const hands = { 0: [], 1: [], 2: [], 3: [] };
  for (let r = 0; r < 7; r += 1) {
    for (let s = 0; s < 4; s += 1) {
      hands[s].push(deck.pop());
    }
  }
  let topCard = deck.pop();
  while (topCard.value === "wild4") {
    deck.unshift(topCard);
    for (let i = deck.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    topCard = deck.pop();
  }
  let initialDirection = 1;
  let initialTurnSeat = 0;
  const setupLogs = [];
  if (topCard.value === "reverse") {
    initialDirection = -1;
    initialTurnSeat = 3;
    setupLogs.push("Carta inicial Cambio de Sentido: empieza en sentido antihorario.");
  } else if (topCard.value === "skip") {
    initialTurnSeat = 1;
    setupLogs.push(`Carta inicial Salto: ${players[0].name} pierde primer turno.`);
  } else if (topCard.value === "draw2") {
    const drawn = [deck.pop(), deck.pop()].filter(Boolean);
    hands[1].push(...drawn);
    initialTurnSeat = 2;
    setupLogs.push(`Carta inicial +2: ${players[1].name} roba 2 cartas y pierde turno.`);
  }
  const initialColor = topCard.color === "wild" ? "red" : topCard.color;
  return {
    id: `uno-${now}`,
    gameType: "uno",
    status: waitForHost ? "waiting" : "playing",
    players,
    hands,
    deck,
    discardPile: [topCard],
    activeColor: initialColor,
    turnSeat: initialTurnSeat,
    direction: initialDirection,
    pendingDraw: 0,
    pendingWild4Challenge: null,
    drawnPlayableCardId: null,
    vulnerableUnoSeat: null,
    roundPointsWon: 0,
    winnerSeat: null,
    unoCalledSeats: [],
    log: [
      ...setupLogs,
      waitForHost ? "Mesa UNO Oficial (108 cartas) \xB7 Elige color y espera al anfitri\xF3n." : "UNO Oficial (Mattel 1971) iniciado \xB7 Sin acumular +2/+4 \xB7 Desaf\xEDo +4 activo."
    ],
    turnDeadlineAt: waitForHost ? void 0 : now + PARTY_TURN_DECISION_MS,
    updatedAt: now
  };
}
export function isUnoCardPlayable(state2, card) {
  if (state2.pendingWild4Challenge) return false;
  if (state2.drawnPlayableCardId) {
    return card.id === state2.drawnPlayableCardId;
  }
  const top = state2.discardPile[state2.discardPile.length - 1];
  if (!top) return true;
  if (card.color === "wild") return true;
  return card.color === state2.activeColor || card.value === top.value;
}
export function drawFromDeck(deck, discardPile, count) {
  const nextDeck = [...deck];
  let nextDiscard = [...discardPile];
  const drawn = [];
  for (let i = 0; i < count; i += 1) {
    if (nextDeck.length === 0 && nextDiscard.length > 1) {
      const top = nextDiscard.pop();
      for (let k = nextDiscard.length - 1; k > 0; k -= 1) {
        const j = Math.floor(Math.random() * (k + 1));
        [nextDiscard[k], nextDiscard[j]] = [nextDiscard[j], nextDiscard[k]];
      }
      nextDeck.push(...nextDiscard);
      nextDiscard = [top];
    }
    if (nextDeck.length > 0) {
      drawn.push(nextDeck.pop());
    }
  }
  return { drawn, deck: nextDeck, discardPile: nextDiscard };
}
export function playUnoCard(state2, actorUserId, cardId, chosenColor) {
  if (state2.status !== "playing") {
    return {
      ok: false,
      error: state2.status === "waiting" ? "Esperando a que el anfitri\xF3n inicie la partida." : "Partida finalizada."
    };
  }
  if (state2.pendingWild4Challenge) {
    return { ok: false, error: "Primero hay que aceptar o desafiar el +4 activo." };
  }
  const seat = state2.players[state2.turnSeat];
  if (!seat.isBot && seat.userId !== actorUserId) {
    return { ok: false, error: "No es tu turno." };
  }
  const hand = state2.hands[state2.turnSeat] || [];
  const cardIdx = hand.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) return { ok: false, error: "Carta no encontrada." };
  const card = hand[cardIdx];
  if (!isUnoCardPlayable(state2, card)) {
    return { ok: false, error: "Esa carta no coincide con el color, n\xFAmero o s\xEDmbolo activo." };
  }
  const nextHand = hand.filter((c) => c.id !== cardId);
  let nextHands = { ...state2.hands, [state2.turnSeat]: nextHand };
  let nextDeck = state2.deck;
  let nextDiscard = [...state2.discardPile, card];
  const prevColor = state2.activeColor;
  const nextColor = card.color === "wild" ? chosenColor || "red" : card.color;
  if (nextHand.length === 0) {
    const pts = calculateUnoRoundScore(nextHands, state2.turnSeat);
    const nextPlayers = state2.players.map(
      (pl, idx) => idx === state2.turnSeat ? { ...pl, score: pl.score + pts } : pl
    );
    const totalScore = nextPlayers[state2.turnSeat].score;
    return {
      ok: true,
      finishedNow: true,
      state: {
        ...state2,
        status: "finished",
        players: nextPlayers,
        hands: nextHands,
        discardPile: nextDiscard,
        activeColor: nextColor,
        winnerSeat: state2.turnSeat,
        pendingDraw: 0,
        pendingWild4Challenge: null,
        drawnPlayableCardId: null,
        vulnerableUnoSeat: null,
        roundPointsWon: pts,
        log: [
          ...state2.log.slice(-14),
          `\u{1F3C6} \xA1${seat.name} se qued\xF3 sin cartas (+${pts} pts \xB7 Total ${totalScore}/${UNO_TARGET_SCORE})!`
        ],
        updatedAt: Date.now()
      }
    };
  }
  const now = Date.now();
  const nextUnoCalled = state2.unoCalledSeats.includes(state2.turnSeat);
  const nextVulnerable = nextHand.length === 1 && !nextUnoCalled ? state2.turnSeat : null;
  const logs = [...state2.log.slice(-13)];
  if (card.value === "wild4") {
    const wasIllegal = nextHand.some((c) => c.color === prevColor);
    const victimSeat = ((state2.turnSeat + state2.direction) % 4 + 4) % 4;
    logs.push(`${seat.name} lanz\xF3 +4 (${nextColor.toUpperCase()}) \xB7 ${state2.players[victimSeat].name} decide si acepta o desaf\xEDa.`);
    return {
      ok: true,
      finishedNow: false,
      state: {
        ...state2,
        hands: nextHands,
        discardPile: nextDiscard,
        activeColor: nextColor,
        turnSeat: victimSeat,
        pendingWild4Challenge: {
          offenderSeat: state2.turnSeat,
          victimSeat,
          wasIllegal,
          chosenColor: nextColor
        },
        drawnPlayableCardId: null,
        vulnerableUnoSeat: nextVulnerable,
        unoCalledSeats: nextHand.length === 1 ? state2.unoCalledSeats : state2.unoCalledSeats.filter((s) => s !== state2.turnSeat),
        log: logs,
        turnDeadlineAt: now + PARTY_TURN_DECISION_MS,
        updatedAt: now
      }
    };
  }
  let nextDir = state2.direction;
  let stepCount = 1;
  if (card.value === "reverse") {
    nextDir = state2.direction * -1;
    logs.push(`${seat.name} jug\xF3 Cambio de Sentido (${nextColor}).`);
  } else if (card.value === "skip") {
    stepCount = 2;
    const skippedSeat = ((state2.turnSeat + nextDir) % 4 + 4) % 4;
    logs.push(`${seat.name} salt\xF3 a ${state2.players[skippedSeat].name}.`);
  } else if (card.value === "draw2") {
    const victimSeat = ((state2.turnSeat + nextDir) % 4 + 4) % 4;
    const drawRes = drawFromDeck(nextDeck, nextDiscard, 2);
    nextDeck = drawRes.deck;
    nextDiscard = drawRes.discardPile;
    nextHands = {
      ...nextHands,
      [victimSeat]: [...nextHands[victimSeat] || [], ...drawRes.drawn]
    };
    stepCount = 2;
    logs.push(`${seat.name} tir\xF3 +2 \xB7 ${state2.players[victimSeat].name} roba 2 y pierde turno.`);
  } else {
    logs.push(`${seat.name} jug\xF3 ${card.value.toUpperCase()} (${nextColor}).`);
  }
  const nextSeat = ((state2.turnSeat + nextDir * stepCount) % 4 + 4) % 4;
  return {
    ok: true,
    finishedNow: false,
    state: {
      ...state2,
      hands: nextHands,
      deck: nextDeck,
      discardPile: nextDiscard,
      activeColor: nextColor,
      direction: nextDir,
      turnSeat: nextSeat,
      pendingDraw: 0,
      pendingWild4Challenge: null,
      drawnPlayableCardId: null,
      vulnerableUnoSeat: nextVulnerable,
      unoCalledSeats: nextHand.length === 1 ? state2.unoCalledSeats : state2.unoCalledSeats.filter((s) => s !== state2.turnSeat),
      log: logs,
      turnDeadlineAt: now + PARTY_TURN_DECISION_MS,
      updatedAt: now
    }
  };
}
export function resolveUnoWild4Challenge(state2, actorUserId, decision) {
  if (state2.status !== "playing" || !state2.pendingWild4Challenge) {
    return { ok: false, error: "No hay ning\xFAn +4 pendiente de respuesta." };
  }
  const { offenderSeat, victimSeat, wasIllegal } = state2.pendingWild4Challenge;
  const victim = state2.players[victimSeat];
  if (!victim.isBot && victim.userId !== actorUserId) {
    return { ok: false, error: "Solo el jugador afectado puede responder al +4." };
  }
  const now = Date.now();
  let nextDeck = state2.deck;
  let nextDiscard = state2.discardPile;
  const nextHands = { ...state2.hands };
  let nextTurnSeat = victimSeat;
  const logs = [...state2.log.slice(-13)];
  if (decision === "accept") {
    const drawRes = drawFromDeck(nextDeck, nextDiscard, 4);
    nextDeck = drawRes.deck;
    nextDiscard = drawRes.discardPile;
    nextHands[victimSeat] = [...nextHands[victimSeat] || [], ...drawRes.drawn];
    nextTurnSeat = ((victimSeat + state2.direction) % 4 + 4) % 4;
    logs.push(`${victim.name} acept\xF3 el +4, rob\xF3 4 cartas y perdi\xF3 turno.`);
  } else if (wasIllegal) {
    const drawRes = drawFromDeck(nextDeck, nextDiscard, 4);
    nextDeck = drawRes.deck;
    nextDiscard = drawRes.discardPile;
    nextHands[offenderSeat] = [...nextHands[offenderSeat] || [], ...drawRes.drawn];
    nextTurnSeat = victimSeat;
    logs.push(
      `\u2696\uFE0F \xA1Desaf\xEDo ganado! ${state2.players[offenderSeat].name} ten\xEDa carta del color y roba 4 cartas.`
    );
  } else {
    const drawRes = drawFromDeck(nextDeck, nextDiscard, 6);
    nextDeck = drawRes.deck;
    nextDiscard = drawRes.discardPile;
    nextHands[victimSeat] = [...nextHands[victimSeat] || [], ...drawRes.drawn];
    nextTurnSeat = ((victimSeat + state2.direction) % 4 + 4) % 4;
    logs.push(`\u274C Desaf\xEDo fallido \xB7 ${victim.name} roba 6 cartas (4+2) y pierde turno.`);
  }
  return {
    ok: true,
    state: {
      ...state2,
      hands: nextHands,
      deck: nextDeck,
      discardPile: nextDiscard,
      turnSeat: nextTurnSeat,
      pendingWild4Challenge: null,
      unoCalledSeats: state2.unoCalledSeats.filter((s) => s !== victimSeat && s !== offenderSeat),
      log: logs,
      turnDeadlineAt: now + PARTY_TURN_DECISION_MS,
      updatedAt: now
    }
  };
}
export function drawUnoCardsAndAdvance(state2, actorUserId) {
  if (state2.status !== "playing") {
    return {
      ok: false,
      error: state2.status === "waiting" ? "Esperando a que el anfitri\xF3n inicie la partida." : "Partida finalizada."
    };
  }
  if (state2.pendingWild4Challenge) {
    return resolveUnoWild4Challenge(state2, actorUserId, "accept");
  }
  const seat = state2.players[state2.turnSeat];
  if (!seat.isBot && seat.userId !== actorUserId) {
    return { ok: false, error: "No es tu turno." };
  }
  const now = Date.now();
  if (state2.drawnPlayableCardId) {
    const nextSeat2 = ((state2.turnSeat + state2.direction) % 4 + 4) % 4;
    return {
      ok: true,
      state: {
        ...state2,
        turnSeat: nextSeat2,
        drawnPlayableCardId: null,
        vulnerableUnoSeat: null,
        log: [...state2.log.slice(-14), `${seat.name} decidi\xF3 guardar la carta robada y pas\xF3.`],
        turnDeadlineAt: now + PARTY_TURN_DECISION_MS,
        updatedAt: now
      }
    };
  }
  const { drawn, deck, discardPile } = drawFromDeck(state2.deck, state2.discardPile, 1);
  const drawnCard = drawn[0];
  const nextHands = {
    ...state2.hands,
    [state2.turnSeat]: [...state2.hands[state2.turnSeat] || [], ...drawn]
  };
  if (drawnCard && isUnoCardPlayable(state2, drawnCard)) {
    return {
      ok: true,
      state: {
        ...state2,
        hands: nextHands,
        deck,
        discardPile,
        drawnPlayableCardId: drawnCard.id,
        vulnerableUnoSeat: null,
        unoCalledSeats: state2.unoCalledSeats.filter((s) => s !== state2.turnSeat),
        log: [...state2.log.slice(-14), `${seat.name} rob\xF3 1 carta jugable (puede jugarla o pasar).`],
        turnDeadlineAt: now + PARTY_TURN_DECISION_MS,
        updatedAt: now
      }
    };
  }
  const nextSeat = ((state2.turnSeat + state2.direction) % 4 + 4) % 4;
  return {
    ok: true,
    state: {
      ...state2,
      hands: nextHands,
      deck,
      discardPile,
      pendingDraw: 0,
      drawnPlayableCardId: null,
      vulnerableUnoSeat: null,
      turnSeat: nextSeat,
      unoCalledSeats: state2.unoCalledSeats.filter((s) => s !== state2.turnSeat),
      log: [...state2.log.slice(-14), `${seat.name} rob\xF3 1 carta.`],
      turnDeadlineAt: now + PARTY_TURN_DECISION_MS,
      updatedAt: now
    }
  };
}
export function callUnoAction(state2, actorUserId) {
  if (state2.status === "finished") return { ok: false, error: "Partida finalizada." };
  const seatIdx = state2.players.findIndex((p) => !p.isBot && p.userId === actorUserId);
  if (seatIdx === -1) return { ok: false, error: "No est\xE1s sentado en la mesa." };
  const hand = state2.hands[seatIdx] || [];
  if (hand.length > 2) return { ok: false, error: "Solo puedes cantar \xA1UNO! con 1 o 2 cartas." };
  const seat = state2.players[seatIdx];
  return {
    ok: true,
    state: {
      ...state2,
      unoCalledSeats: Array.from(/* @__PURE__ */ new Set([...state2.unoCalledSeats, seatIdx])),
      vulnerableUnoSeat: state2.vulnerableUnoSeat === seatIdx ? null : state2.vulnerableUnoSeat,
      log: [...state2.log.slice(-14), `\u{1F4E3} \xA1${seat.name} grit\xF3 \xA1UNO!!`],
      updatedAt: Date.now()
    }
  };
}
export function catchUnoFailureAction(state2, catcherUserId) {
  if (state2.status !== "playing") return { ok: false, error: "Partida inactiva." };
  const targetSeat = state2.vulnerableUnoSeat;
  if (targetSeat === null || targetSeat === void 0) {
    return { ok: false, error: "Nadie olvid\xF3 decir \xA1UNO! ahora mismo." };
  }
  const victim = state2.players[targetSeat];
  if (!victim || victim.userId === catcherUserId) {
    return { ok: false, error: "No puedes pillarte a ti mismo." };
  }
  const catcher = state2.players.find((p) => p.userId === catcherUserId)?.name || "Un jugador";
  const { drawn, deck, discardPile } = drawFromDeck(state2.deck, state2.discardPile, 2);
  const nextHands = {
    ...state2.hands,
    [targetSeat]: [...state2.hands[targetSeat] || [], ...drawn]
  };
  return {
    ok: true,
    state: {
      ...state2,
      hands: nextHands,
      deck,
      discardPile,
      vulnerableUnoSeat: null,
      log: [
        ...state2.log.slice(-14),
        `\u{1F6A8} \xA1${catcher} pill\xF3 a ${victim.name} sin gritar UNO! (+2 cartas de penalizaci\xF3n).`
      ],
      updatedAt: Date.now()
    }
  };
}
export function chooseBotUnoMove(state2) {
  if (state2.pendingWild4Challenge) {
    return { action: Math.random() < 0.3 ? "challenge_wild4" : "accept_wild4" };
  }
  if (state2.drawnPlayableCardId) {
    const hand2 = state2.hands[state2.turnSeat] || [];
    const card = hand2.find((c) => c.id === state2.drawnPlayableCardId);
    if (card) {
      let chosenColor2 = "red";
      if (card.color === "wild") {
        const counts = { red: 0, blue: 0, yellow: 0, green: 0 };
        for (const c of hand2) if (c.color !== "wild") counts[c.color] += 1;
        chosenColor2 = PARTY_COLORS.reduce((best, col) => counts[col] > counts[best] ? col : best, "red");
      }
      return { action: "play_card", cardId: card.id, chosenColor: chosenColor2 };
    }
    return { action: "pass_turn" };
  }
  const hand = state2.hands[state2.turnSeat] || [];
  const playable = hand.filter((c) => isUnoCardPlayable(state2, c));
  if (playable.length === 0) {
    return { action: "draw_card" };
  }
  const hasMatchingColor = hand.some((c) => c.color === state2.activeColor);
  const sorted = [...playable].sort((a, b) => {
    const score = (c) => {
      if (c.value === "wild4") return hasMatchingColor ? -10 : 1;
      if (c.color === "wild") return 2;
      if (c.value === "draw2" || c.value === "skip" || c.value === "reverse") return 10;
      return 6;
    };
    return score(b) - score(a);
  });
  const pick = sorted[0];
  let chosenColor = "red";
  if (pick.color === "wild") {
    const counts = { red: 0, blue: 0, yellow: 0, green: 0 };
    for (const c of hand) {
      if (c.color !== "wild") counts[c.color] += 1;
    }
    chosenColor = PARTY_COLORS.reduce((best, col) => counts[col] > counts[best] ? col : best, "red");
  }
  return { action: "play_card", cardId: pick.id, chosenColor };
}

