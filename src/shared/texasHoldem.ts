import type { PokerGameState, PokerSeatPlayer } from './protocolGameTypes.ts';

export type {
  PokerActionType,
  PokerGameState,
  PokerSeatPlayer,
} from './protocolGameTypes.ts';

export function redactPokerStateForUser(
  state: PokerGameState | null,
  viewerUserId: string
): PokerGameState | null {
  if (!state) return null;
  if (state.status === 'showdown' || state.status === 'finished') {
    return state;
  }
  return {
    ...state,
    players: state.players.map((p) => {
      if (!p) return null;
      if (viewerUserId && p.userId === viewerUserId) return p;
      return {
        ...p,
        holeCards: p.holeCards ? p.holeCards.map(() => '??') : undefined,
      };
    }),
  };
}

export function joinPokerSeat(
  state: PokerGameState,
  user: { id: string; name: string; avatar: string; color: string },
  seatIndex?: number | 'spectate'
): { ok: true; state: PokerGameState } | { ok: false; error: string } {
  const players = state.players.map((p) => (p && p.userId === user.id ? null : p));
  if (seatIndex !== 'spectate') {
    const target =
      typeof seatIndex === 'number' && seatIndex >= 0 && seatIndex < players.length
        ? seatIndex
        : players.findIndex((p) => !p || p.isBot);
    if (target === -1) {
      return { ok: false, error: 'Mesa llena' };
    }
    const seated: PokerSeatPlayer = {
      seatIndex: target,
      userId: user.id,
      name: user.name,
      avatar: user.avatar,
      color: user.color,
      chips: 1000,
      bet: 0,
      folded: false,
      isBot: false,
    };
    players[target] = seated;
  }
  return {
    ok: true,
    state: {
      ...state,
      players,
      updatedAt: Date.now(),
    },
  };
}
