import * as _tw from "./typesAndWords.ts";
import * as _bs from "./botSketches.ts";
const { PINTURILLO_WORDS, PINTURILLO_CATEGORIES, pickRandomWord, getWordHint, normalizeGuess } = _tw;
const { BOT_SKETCHES, getBotSketchForWord } = _bs;
export function buildPinturilloSeats(humans, preserved) {
  const cleanHumans = [];
  const seen = /* @__PURE__ */ new Set();
  for (const h of humans) {
    if (!h?.id || seen.has(h.id)) continue;
    seen.add(h.id);
    cleanHumans.push(h);
    if (cleanHumans.length >= PINTURILLO_MAX_PLAYERS) break;
  }
  const targetCount = Math.max(4, Math.min(PINTURILLO_MAX_PLAYERS, cleanHumans.length));
  const seats = [];
  for (let i = 0; i < targetCount; i += 1) {
    const h = cleanHumans[i];
    const prev = Array.isArray(preserved) ? preserved.find((p) => h ? p.userId === h.id : p.seatIndex === i && p.isBot) : void 0;
    if (h) {
      seats.push({
        seatIndex: i,
        userId: h.id,
        name: h.name,
        avatar: h.avatar || "\u{1F3A8}",
        color: h.color || "#9146FF",
        isBot: false,
        score: prev?.score || 0,
        streak: prev?.streak || 0,
        hasGuessedThisRound: false,
        roundPoints: 0
      });
    } else {
      const bot = PINTURILLO_BOT_PROFILES[i % PINTURILLO_BOT_PROFILES.length];
      seats.push({
        seatIndex: i,
        userId: `bot-pinturillo-${i}`,
        name: bot.name,
        avatar: bot.avatar,
        color: bot.color,
        isBot: true,
        score: prev?.score || 0,
        streak: prev?.streak || 0,
        hasGuessedThisRound: false,
        roundPoints: 0
      });
    }
  }
  return seats;
}
export function createInitialPinturilloState(humans, preservedOrOpts, opts) {
  const preserved = Array.isArray(preservedOrOpts) ? preservedOrOpts : void 0;
  const resolvedOpts = Array.isArray(preservedOrOpts) ? opts : preservedOrOpts ?? opts;
  const players = buildPinturilloSeats(humans, preserved);
  const now = Date.now();
  const drawerSeat = 0;
  const wordChoices = pickRandomWordChoices();
  const waitForHost = Boolean(resolvedOpts?.waitForHost);
  return {
    id: `pinturillo-${now}`,
    gameType: "pinturillo",
    status: waitForHost ? "waiting" : "choosing",
    players,
    round: 1,
    totalRounds: Math.min(6, Math.max(4, players.length)),
    drawerSeat,
    wordChoices,
    secretWord: null,
    maskedWord: "",
    wordLength: 0,
    hintIndices: [],
    strokes: [],
    guesses: [
      {
        id: `sys-start-${now}`,
        userId: "system",
        userName: "Pinturillo",
        text: waitForHost ? "Esperando a que los jugadores de la sala acepten la invitaci\xF3n\u2026" : `${players[drawerSeat].name} est\xE1 eligiendo una palabra\u2026`,
        kind: "system",
        timestamp: now
      }
    ],
    phaseDeadlineAt: waitForHost ? 0 : now + PINTURILLO_CHOOSE_MS,
    winnerSeat: null,
    updatedAt: now
  };
}
export function joinPinturilloPlayer(state2, user) {
  if (state2.players.some((p) => !p.isBot && p.userId === user.id)) {
    return state2;
  }
  const now = Date.now();
  const nextPlayers = state2.players.map((p) => ({ ...p }));
  const botIdx = nextPlayers.findIndex((p) => p.isBot);
  if (botIdx !== -1) {
    nextPlayers[botIdx] = {
      seatIndex: botIdx,
      userId: user.id,
      name: user.name,
      avatar: user.avatar || "\u{1F3A8}",
      color: user.color || "#9146FF",
      isBot: false,
      score: 0,
      streak: 0,
      hasGuessedThisRound: false,
      roundPoints: 0
    };
  } else if (nextPlayers.length < PINTURILLO_MAX_PLAYERS) {
    nextPlayers.push({
      seatIndex: nextPlayers.length,
      userId: user.id,
      name: user.name,
      avatar: user.avatar || "\u{1F3A8}",
      color: user.color || "#9146FF",
      isBot: false,
      score: 0,
      streak: 0,
      hasGuessedThisRound: false,
      roundPoints: 0
    });
  } else {
    return state2;
  }
  return {
    ...state2,
    players: nextPlayers,
    totalRounds: Math.min(6, Math.max(4, nextPlayers.length)),
    guesses: [
      ...state2.guesses.slice(-18),
      {
        id: `sys-join-${now}-${user.id}`,
        userId: "system",
        userName: "Pinturillo",
        text: `\u{1F44B} ${user.name} se uni\xF3 a Pinturillo`,
        kind: "system",
        timestamp: now
      }
    ],
    updatedAt: now
  };
}
export function startPinturilloMatch(state2) {
  if (state2.status !== "waiting") return state2;
  const now = Date.now();
  const drawer = state2.players[state2.drawerSeat] || state2.players[0];
  return {
    ...state2,
    status: "choosing",
    phaseDeadlineAt: now + PINTURILLO_CHOOSE_MS,
    guesses: [
      ...state2.guesses.slice(-18),
      {
        id: `sys-go-${now}`,
        userId: "system",
        userName: "Pinturillo",
        text: `\u{1F3A8} \xA1Comienza la partida! ${drawer?.name || "Jugador"} elige palabra\u2026`,
        kind: "system",
        timestamp: now
      }
    ],
    updatedAt: now
  };
}
export function selectPinturilloWord(state2, actorUserId, wordId) {
  if (state2.status !== "choosing") {
    return { ok: false, error: "Ya se eligi\xF3 la palabra." };
  }
  const drawer = state2.players[state2.drawerSeat];
  if (!drawer || !drawer.isBot && drawer.userId !== actorUserId) {
    return { ok: false, error: "Solo quien dibuja elige la palabra." };
  }
  const chosen = wordId && state2.wordChoices.find((w) => w.id === wordId) || state2.wordChoices[0] || PINTURILLO_WORDS[0];
  const now = Date.now();
  return {
    ok: true,
    state: {
      ...state2,
      status: "drawing",
      secretWord: chosen,
      maskedWord: formatMaskedWord(chosen.es, []),
      wordLength: chosen.es.replace(/\s+/g, "").length,
      hintIndices: [],
      strokes: [],
      guesses: [
        ...state2.guesses.slice(-18),
        {
          id: `sys-draw-${now}`,
          userId: "system",
          userName: "Pinturillo",
          text: `\u{1F3A8} \xA1${drawer.name} empez\xF3 a dibujar! (${chosen.es.replace(/\s+/g, "").length} letras)`,
          kind: "system",
          timestamp: now
        }
      ],
      phaseDeadlineAt: now + PINTURILLO_ROUND_MS,
      updatedAt: now
    }
  };
}
export function addPinturilloStroke(state2, actorUserId, stroke) {
  if (state2.status !== "drawing") {
    return { ok: false, error: "La ronda de dibujo no est\xE1 activa." };
  }
  const drawer = state2.players[state2.drawerSeat];
  if (!drawer || !drawer.isBot && drawer.userId !== actorUserId) {
    return { ok: false, error: "Solo quien dibuja puede pintar en el lienzo." };
  }
  const cleanPoints = (stroke.points || []).slice(0, 400).map((p) => ({
    x: Math.max(0, Math.min(1, Number(p.x) || 0)),
    y: Math.max(0, Math.min(1, Number(p.y) || 0))
  }));
  if (cleanPoints.length === 0) {
    return { ok: false, error: "Trazo vac\xEDo." };
  }
  const nextStroke = {
    id: stroke.id || `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    color: stroke.color || "#18181B",
    size: Math.max(2, Math.min(28, Number(stroke.size) || 5)),
    isEraser: Boolean(stroke.isEraser),
    points: cleanPoints
  };
  return {
    ok: true,
    state: {
      ...state2,
      strokes: [...state2.strokes.slice(-140), nextStroke],
      updatedAt: Date.now()
    }
  };
}
export function undoPinturilloStroke(state2, actorUserId) {
  if (state2.status !== "drawing") return { ok: false, error: "No se puede deshacer ahora." };
  const drawer = state2.players[state2.drawerSeat];
  if (!drawer || !drawer.isBot && drawer.userId !== actorUserId) {
    return { ok: false, error: "Solo quien dibuja puede deshacer." };
  }
  if (state2.strokes.length === 0) return { ok: true, state: state2 };
  return {
    ok: true,
    state: {
      ...state2,
      strokes: state2.strokes.slice(0, -1),
      updatedAt: Date.now()
    }
  };
}
export function clearPinturilloCanvas(state2, actorUserId) {
  if (state2.status !== "drawing") return { ok: false, error: "No se puede limpiar ahora." };
  const drawer = state2.players[state2.drawerSeat];
  if (!drawer || !drawer.isBot && drawer.userId !== actorUserId) {
    return { ok: false, error: "Solo quien dibuja puede limpiar." };
  }
  return {
    ok: true,
    state: {
      ...state2,
      strokes: [],
      updatedAt: Date.now()
    }
  };
}
export function revealPinturilloHintIfDue(state2, now = Date.now()) {
  if (state2.status !== "drawing" || !state2.secretWord) return state2;
  const remainingMs = state2.phaseDeadlineAt - now;
  const word = state2.secretWord.es;
  const letterIndices = Array.from(word).map((ch, i) => ch === " " ? -1 : i).filter((i) => i >= 0);
  if (letterIndices.length <= 2) return state2;
  const targetHintCount = remainingMs <= 18e3 ? 2 : remainingMs <= 36e3 ? 1 : 0;
  if (state2.hintIndices.length >= targetHintCount) return state2;
  const nextHints = [...state2.hintIndices];
  while (nextHints.length < targetHintCount) {
    const candidates = letterIndices.filter((i) => !nextHints.includes(i));
    if (candidates.length === 0) break;
    const pick = candidates[Math.floor((candidates.length - 1) / 2)];
    nextHints.push(pick);
  }
  return {
    ...state2,
    hintIndices: nextHints,
    maskedWord: formatMaskedWord(word, nextHints),
    updatedAt: now
  };
}
export function endPinturilloRound(state2, now = Date.now()) {
  if (state2.status !== "drawing" && state2.status !== "choosing") return state2;
  const wordLabel = state2.secretWord ? `${state2.secretWord.es} (${state2.secretWord.en})` : "\u2014";
  const nextPlayers = state2.players.map(
    (pl, idx) => idx !== state2.drawerSeat && !pl.hasGuessedThisRound ? { ...pl, streak: 0 } : pl
  );
  return {
    ...state2,
    status: "round_end",
    players: nextPlayers,
    maskedWord: state2.secretWord ? state2.secretWord.es.toUpperCase() : state2.maskedWord,
    guesses: [
      ...state2.guesses.slice(-20),
      {
        id: `sys-end-${now}`,
        userId: "system",
        userName: "Pinturillo",
        text: `\u23F0 Fin de ronda \xB7 La palabra era: ${wordLabel}`,
        kind: "system",
        timestamp: now
      }
    ],
    phaseDeadlineAt: now + PINTURILLO_ROUND_END_MS,
    updatedAt: now
  };
}
export function submitPinturilloGuess(state2, actorUserId, rawText) {
  if (state2.status !== "drawing" || !state2.secretWord) {
    return { ok: false, error: "Ahora no se puede adivinar." };
  }
  const seatIdx = state2.players.findIndex((p) => p.userId === actorUserId);
  if (seatIdx === -1) return { ok: false, error: "No est\xE1s en la partida." };
  if (seatIdx === state2.drawerSeat) return { ok: false, error: "El dibujante no puede adivinar." };
  const player = state2.players[seatIdx];
  if (player.hasGuessedThisRound) {
    return { ok: false, error: "Ya adivinaste esta ronda." };
  }
  const trimmed = rawText.trim().slice(0, 60);
  if (!trimmed) return { ok: false, error: "Escribe una palabra." };
  const normGuess = normalizePinturilloGuess(trimmed);
  const normEs = normalizePinturilloGuess(state2.secretWord.es);
  const normEn = normalizePinturilloGuess(state2.secretWord.en);
  const now = Date.now();
  const isExact = normGuess === normEs || normGuess === normEn;
  if (isExact) {
    const remainingRatio = Math.max(
      0,
      Math.min(1, (state2.phaseDeadlineAt - now) / PINTURILLO_ROUND_MS)
    );
    const nextStreak = player.streak + 1;
    const streakBonus = nextStreak >= 2 ? Math.min(80, (nextStreak - 1) * 25) : 0;
    const guesserPts = 110 + Math.round(remainingRatio * 180) + streakBonus;
    const drawerPts = 55;
    const nextPlayers = state2.players.map((pl, idx) => {
      if (idx === seatIdx) {
        return {
          ...pl,
          score: pl.score + guesserPts,
          streak: nextStreak,
          hasGuessedThisRound: true,
          roundPoints: pl.roundPoints + guesserPts
        };
      }
      if (idx === state2.drawerSeat) {
        return {
          ...pl,
          score: pl.score + drawerPts,
          roundPoints: pl.roundPoints + drawerPts
        };
      }
      return pl;
    });
    const allGuessersDone = nextPlayers.every(
      (pl, idx) => idx === state2.drawerSeat || pl.hasGuessedThisRound
    );
    const entry2 = {
      id: `g-${now}-${seatIdx}`,
      userId: player.userId,
      userName: player.name,
      text: `\xA1Acert\xF3! (+${guesserPts} pts${nextStreak >= 2 ? ` \xB7 \u{1F525}x${nextStreak}` : ""})`,
      kind: "correct",
      pointsAwarded: guesserPts,
      timestamp: now
    };
    const nextState = {
      ...state2,
      players: nextPlayers,
      guesses: [...state2.guesses.slice(-24), entry2],
      updatedAt: now
    };
    if (allGuessersDone) {
      return {
        ok: true,
        outcome: "correct",
        roundCompleted: true,
        state: endPinturilloRound(nextState, now)
      };
    }
    return {
      ok: true,
      outcome: "correct",
      roundCompleted: false,
      state: nextState
    };
  }
  const distEs = pinturilloLevenshtein(normGuess, normEs);
  const distEn = pinturilloLevenshtein(normGuess, normEn);
  const minDist = Math.min(distEs, distEn);
  const isClose = normGuess.length >= 3 && (minDist <= 2 || normEs.length >= 4 && normEs.includes(normGuess) || normEn.length >= 4 && normEn.includes(normGuess));
  const entry = {
    id: `g-${now}-${seatIdx}-${Math.random().toString(36).slice(2, 5)}`,
    userId: player.userId,
    userName: player.name,
    text: isClose ? `${trimmed} \xB7 \xA1Casi!` : trimmed,
    kind: isClose ? "close" : "guess",
    timestamp: now
  };
  return {
    ok: true,
    outcome: isClose ? "close" : "guess",
    roundCompleted: false,
    state: {
      ...state2,
      guesses: [...state2.guesses.slice(-24), entry],
      updatedAt: now
    }
  };
}
export function advancePinturilloRound(state2) {
  const now = Date.now();
  if (state2.round >= state2.totalRounds) {
    let bestIdx = 0;
    for (let i = 1; i < state2.players.length; i += 1) {
      if (state2.players[i].score > state2.players[bestIdx].score) bestIdx = i;
    }
    return {
      ...state2,
      status: "finished",
      winnerSeat: bestIdx,
      updatedAt: now
    };
  }
  const nextRound = state2.round + 1;
  const nextDrawerSeat = (state2.drawerSeat + 1) % state2.players.length;
  const usedIds = state2.secretWord ? [state2.secretWord.id] : [];
  const wordChoices = pickRandomWordChoices(usedIds);
  return {
    ...state2,
    status: "choosing",
    round: nextRound,
    drawerSeat: nextDrawerSeat,
    wordChoices,
    secretWord: null,
    maskedWord: "",
    wordLength: 0,
    hintIndices: [],
    strokes: [],
    players: state2.players.map((pl) => ({
      ...pl,
      hasGuessedThisRound: false,
      roundPoints: 0
    })),
    guesses: [
      {
        id: `sys-r-${nextRound}-${now}`,
        userId: "system",
        userName: "Pinturillo",
        text: `Ronda ${nextRound}/${state2.totalRounds} \xB7 ${state2.players[nextDrawerSeat].name} elige palabra\u2026`,
        kind: "system",
        timestamp: now
      }
    ],
    phaseDeadlineAt: now + PINTURILLO_CHOOSE_MS,
    updatedAt: now
  };
}
export function pickBotPinturilloGuess(state2) {
  if (state2.status !== "drawing" || !state2.secretWord) return null;
  const eligibleBots = state2.players.filter(
    (pl, idx) => pl.isBot && idx !== state2.drawerSeat && !pl.hasGuessedThisRound
  );
  if (eligibleBots.length === 0) return null;
  const bot = eligibleBots[Math.floor(Math.random() * eligibleBots.length)];
  const remainingMs = Math.max(0, state2.phaseDeadlineAt - Date.now());
  const elapsedFraction = 1 - remainingMs / PINTURILLO_ROUND_MS;
  const solveChance = state2.strokes.length >= 2 ? 0.14 + elapsedFraction * 0.45 : 0.05;
  if (Math.random() < solveChance) {
    return { botUserId: bot.userId, guessText: state2.secretWord.es };
  }
  const wrong = PINTURILLO_BOT_FILLER_GUESSES[Math.floor(Math.random() * PINTURILLO_BOT_FILLER_GUESSES.length)];
  return { botUserId: bot.userId, guessText: wrong };
}
export function redactPinturilloForUser(state2, viewerUserId) {
  if (!state2) return null;
  if (state2.status === "round_end" || state2.status === "finished") return state2;
  const drawer = state2.players[state2.drawerSeat];
  if (drawer && !drawer.isBot && drawer.userId === viewerUserId) {
    return state2;
  }
  return {
    ...state2,
    wordChoices: [],
    secretWord: null
  };
}

