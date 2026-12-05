export var PARTY_COLORS = ["red", "blue", "yellow", "green"];
export var PARTY_TURN_DECISION_MS = 15e3;
export var BOT_PROFILES = [
  { name: "Machupichu", avatar: "\u{1F999}" },
  { name: "Pocasoltes", avatar: "\u{1F92A}" },
  { name: "Capgr\xF2s", avatar: "\u{1F5FF}" },
  { name: "Tros d\u2019Ase", avatar: "\u{1FACF}" }
];
export function buildFourSeats(humanParticipants) {
  const uniqueHumans = [];
  const seen = /* @__PURE__ */ new Set();
  for (const h of humanParticipants) {
    if (!h?.id || seen.has(h.id)) continue;
    seen.add(h.id);
    uniqueHumans.push(h);
    if (uniqueHumans.length >= 4) break;
  }
  const seats = [];
  for (let i = 0; i < 4; i += 1) {
    const color = PARTY_COLORS[i];
    const h = uniqueHumans[i];
    if (h) {
      seats.push({
        seatIndex: i,
        userId: h.id,
        name: h.name,
        avatar: h.avatar || "\u{1F3AE}",
        color,
        isBot: false,
        score: 0
      });
    } else {
      const bot = BOT_PROFILES[i % BOT_PROFILES.length];
      seats.push({
        seatIndex: i,
        userId: `bot-seat-${i}-${color}`,
        name: bot.name,
        avatar: bot.avatar,
        color,
        isBot: true,
        score: 0
      });
    }
  }
  return seats;
}
export function preserveSeatsForRematch(prevPlayers, humans) {
  const humanMap = new Map(humans.filter((h) => h?.id).map((h) => [h.id, h]));
  const alreadySeated = /* @__PURE__ */ new Set();
  const seats = prevPlayers.map((pl, idx) => {
    const color = pl.color || PARTY_COLORS[idx % PARTY_COLORS.length];
    if (!pl.isBot && humanMap.has(pl.userId)) {
      const h = humanMap.get(pl.userId);
      alreadySeated.add(h.id);
      return {
        ...pl,
        seatIndex: idx,
        userId: h.id,
        name: h.name || pl.name,
        avatar: h.avatar || pl.avatar || "\u{1F3AE}",
        color,
        isBot: false
      };
    }
    const bot = BOT_PROFILES[idx % BOT_PROFILES.length];
    return {
      seatIndex: idx,
      userId: `bot-seat-${idx}-${color}`,
      name: bot.name,
      avatar: bot.avatar,
      color,
      isBot: true,
      score: pl.isBot ? pl.score : 0
    };
  });
  for (const h of humans) {
    if (!h?.id || alreadySeated.has(h.id)) continue;
    const botIdx = seats.findIndex((s) => s.isBot);
    if (botIdx === -1) break;
    alreadySeated.add(h.id);
    seats[botIdx] = {
      ...seats[botIdx],
      userId: h.id,
      name: h.name || "Jugador",
      avatar: h.avatar || "\u{1F3AE}",
      isBot: false,
      score: 0
    };
  }
  return seats;
}
export function claimPartyBotSeat(state2, human, preferredSeatIndex) {
  const existingIdx = state2.players.findIndex((p) => !p.isBot && p.userId === human.id);
  if (existingIdx !== -1) {
    if (state2.status === "waiting" && typeof preferredSeatIndex === "number" && preferredSeatIndex >= 0 && preferredSeatIndex < state2.players.length && preferredSeatIndex !== existingIdx && state2.players[preferredSeatIndex]?.isBot) {
      const oldSeat = state2.players[existingIdx];
      const oldBot = BOT_PROFILES[existingIdx % BOT_PROFILES.length];
      const nextPlayers2 = state2.players.map((pl, idx) => {
        if (idx === existingIdx) {
          return {
            ...pl,
            userId: `bot-seat-${existingIdx}-${oldSeat.color}`,
            name: oldBot.name,
            avatar: oldBot.avatar,
            isBot: true
          };
        }
        if (idx === preferredSeatIndex) {
          return {
            ...pl,
            userId: human.id,
            name: human.name || pl.name,
            avatar: human.avatar || "\u{1F3AE}",
            isBot: false
          };
        }
        return pl;
      });
      return {
        ok: true,
        claimedSeat: preferredSeatIndex,
        state: {
          ...state2,
          players: nextPlayers2,
          log: [
            ...state2.log.slice(-14),
            `\u{1F3A8} ${human.name || "Jugador"} eligi\xF3 el color ${state2.players[preferredSeatIndex].color.toUpperCase()}.`
          ],
          updatedAt: Date.now()
        }
      };
    }
    return { ok: true, state: state2, claimedSeat: existingIdx };
  }
  let targetIdx = -1;
  if (typeof preferredSeatIndex === "number" && preferredSeatIndex >= 0 && preferredSeatIndex < state2.players.length && state2.players[preferredSeatIndex]?.isBot) {
    targetIdx = preferredSeatIndex;
  } else {
    targetIdx = state2.players.findIndex((p) => p.isBot);
  }
  if (targetIdx === -1) {
    return { ok: false, error: "La mesa est\xE1 completa (4/4 jugadores)." };
  }
  const nextPlayers = state2.players.map(
    (pl, idx) => idx === targetIdx ? {
      ...pl,
      userId: human.id,
      name: human.name || pl.name,
      avatar: human.avatar || "\u{1F3AE}",
      isBot: false
    } : pl
  );
  return {
    ok: true,
    claimedSeat: targetIdx,
    state: {
      ...state2,
      players: nextPlayers,
      log: [
        ...state2.log.slice(-14),
        `\u{1FA91} ${human.name || "Jugador"} ocup\xF3 el asiento #${targetIdx + 1}.`
      ],
      updatedAt: Date.now()
    }
  };
}
export function startPartyMatch(state2) {
  if (state2.status === "playing") return state2;
  const now = Date.now();
  return {
    ...state2,
    status: "playing",
    turnDeadlineAt: now + PARTY_TURN_DECISION_MS,
    log: [...state2.log.slice(-14), "\u{1F680} \xA1El anfitri\xF3n inici\xF3 la partida! Turnos de 15 segundos."],
    updatedAt: now
  };
}
export function vacatePartySeatToBot(state2, userId) {
  const idx = state2.players.findIndex((p) => !p.isBot && p.userId === userId);
  if (idx === -1) {
    return { state: state2, changed: false };
  }
  const prevSeat = state2.players[idx];
  const bot = BOT_PROFILES[idx % BOT_PROFILES.length];
  const nextPlayers = state2.players.map(
    (pl, i) => i === idx ? {
      ...pl,
      userId: `bot-seat-${idx}-${prevSeat.color}`,
      name: bot.name,
      avatar: bot.avatar,
      isBot: true
    } : pl
  );
  return {
    changed: true,
    state: {
      ...state2,
      players: nextPlayers,
      log: [
        ...state2.log.slice(-14),
        `\u{1F916} ${bot.name} tom\xF3 el relevo de ${prevSeat.name}.`
      ],
      updatedAt: Date.now()
    }
  };
}

