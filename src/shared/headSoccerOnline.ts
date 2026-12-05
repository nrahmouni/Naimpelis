import * as _hsc from "./headSoccerConstants.ts";
export function createInitialHeadSoccerOnlineState(hostUser) {
  const players = [
    hostUser ? {
      seatIndex: 0,
      userId: hostUser.id,
      name: hostUser.name,
      avatar: hostUser.avatar || "\u26BD",
      color: hostUser.color || "#9146FF",
      skinId: "striker",
      connected: true
    } : null,
    null
  ];
  return {
    status: "waiting",
    players,
    scores: [0, 0],
    timeLeftSec: HS_MATCH_DURATION_SEC,
    isGoldenGoal: false,
    winnerSeat: null,
    updatedAt: Date.now(),
    startedAt: null
  };
}
export function joinHeadSoccerSeat(state2, user, requestedSeat) {
  const nextPlayers = [
    state2.players[0] ? { ...state2.players[0] } : null,
    state2.players[1] ? { ...state2.players[1] } : null
  ];
  const existingIdx = nextPlayers.findIndex((p) => p?.userId === user.id);
  if (requestedSeat === "spectate") {
    if (state2.status !== "waiting" || existingIdx === -1) return { ok: false, state: state2 };
    nextPlayers[existingIdx] = null;
    return {
      ok: true,
      state: { ...state2, players: nextPlayers, updatedAt: Date.now() }
    };
  }
  const targetIdx = requestedSeat === 0 || requestedSeat === 1 ? requestedSeat : nextPlayers[0] === null ? 0 : nextPlayers[1] === null ? 1 : null;
  if (targetIdx === null) return { ok: false, state: state2 };
  if (nextPlayers[targetIdx] && nextPlayers[targetIdx].userId !== user.id && !nextPlayers[targetIdx].isBot) {
    return { ok: false, state: state2 };
  }
  const prevSkin = existingIdx !== -1 && nextPlayers[existingIdx] ? nextPlayers[existingIdx].skinId : targetIdx === 0 ? "striker" : "furia";
  if (existingIdx !== -1 && existingIdx !== targetIdx) {
    nextPlayers[existingIdx] = null;
  }
  nextPlayers[targetIdx] = {
    seatIndex: targetIdx,
    userId: user.id,
    name: user.name,
    avatar: user.avatar || "\u26BD",
    color: user.color || (targetIdx === 0 ? "#9146FF" : "#EF4444"),
    skinId: prevSkin,
    connected: true
  };
  return {
    ok: true,
    state: { ...state2, players: nextPlayers, updatedAt: Date.now() }
  };
}
export function selectHeadSoccerSkin(state2, userId, skinId) {
  const nextPlayers = [
    state2.players[0] ? { ...state2.players[0] } : null,
    state2.players[1] ? { ...state2.players[1] } : null
  ];
  const idx = nextPlayers.findIndex((p) => p?.userId === userId);
  if (idx === -1 || !nextPlayers[idx]) return state2;
  nextPlayers[idx].skinId = skinId;
  return { ...state2, players: nextPlayers, updatedAt: Date.now() };
}
export function startHeadSoccerMatch(state2) {
  if (!state2.players[0]) {
    return { ok: false, error: "Falta jugador 1 en la porter\xEDa izquierda.", state: state2 };
  }
  const players = [
    { ...state2.players[0] },
    state2.players[1] ? { ...state2.players[1] } : {
      seatIndex: 1,
      userId: "bot-headsoccer-ia",
      name: "Bot Cabez\xF3n",
      avatar: "\u{1F916}",
      color: "#EF4444",
      skinId: state2.players[0].skinId === "furia" ? "maestro" : "furia",
      isBot: true,
      connected: true
    }
  ];
  return {
    ok: true,
    state: {
      status: "playing",
      players,
      scores: [0, 0],
      timeLeftSec: HS_MATCH_DURATION_SEC,
      isGoldenGoal: false,
      winnerSeat: null,
      updatedAt: Date.now(),
      startedAt: Date.now()
    }
  };
}

