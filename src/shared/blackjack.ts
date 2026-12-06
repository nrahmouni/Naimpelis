import type { BlackjackGameState, BlackjackSeatPlayer } from './protocolGameTypes.ts';

export type { BlackjackGameState, BlackjackSeatPlayer } from './protocolGameTypes.ts';

export function redactBlackjackState(state: BlackjackGameState | null): BlackjackGameState | null {
  if (!state) return null;
  if (!state.dealerHidden || state.phase === 'dealer' || state.phase === 'settled') {
    return state;
  }
  return {
    ...state,
    dealerHand: state.dealerHand.map((card, idx) => (idx === 1 ? '??' : card)),
  };
}

export function joinBlackjackSeat(
  state: BlackjackGameState,
  user: { id: string; name: string; avatar: string; color: string },
  seatIndex?: number | 'spectate'
): { ok: true; state: BlackjackGameState } | { ok: false; error: string } {
  const players = state.players.map((p) => (p && p.userId === user.id ? null : p));
  if (seatIndex !== 'spectate') {
    const target =
      typeof seatIndex === 'number' && seatIndex >= 0 && seatIndex < players.length
        ? seatIndex
        : players.findIndex((p) => !p);
    if (target === -1) {
      return { ok: false, error: 'Mesa llena' };
    }
    const seated: BlackjackSeatPlayer = {
      seatIndex: target,
      userId: user.id,
      name: user.name,
      avatar: user.avatar,
      color: user.color,
      chips: 1000,
      bet: 0,
      hand: [],
      status: 'betting',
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
