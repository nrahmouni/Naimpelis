import type { Pool8BallState, PoolSeatPlayer } from './protocolGameTypes.ts';

export type {
  Pool8BallState,
  PoolDifficulty,
  PoolPocketId,
  PoolSeatPlayer,
  PoolShotInput,
} from './protocolGameTypes.ts';

export const POOL_DISCONNECT_GRACE_MS = 25_000;

export function joinPoolSeat(
  state: Pool8BallState,
  user: { id: string; name: string; avatar: string; color: string },
  preferredSeat: 0 | 1 | 'spectate',
  now = Date.now(),
  options?: { keepWaiting?: boolean }
): { ok: true; state: Pool8BallState } | { ok: false; error: string } {
  const nextPlayers: [PoolSeatPlayer | null, PoolSeatPlayer | null] = [
    state.players[0] && state.players[0].userId !== user.id ? { ...state.players[0] } : null,
    state.players[1] && state.players[1].userId !== user.id ? { ...state.players[1] } : null,
  ];
  if (preferredSeat !== 'spectate') {
    const seatIdx: 0 | 1 = !nextPlayers[preferredSeat] ? preferredSeat : nextPlayers[0] ? 1 : 0;
    if (nextPlayers[seatIdx] && nextPlayers[seatIdx]!.userId !== user.id) {
      return { ok: false, error: 'Asiento ocupado' };
    }
    nextPlayers[seatIdx] = {
      userId: user.id,
      name: user.name,
      avatar: user.avatar,
      color: user.color,
      connected: true,
      disconnectedAt: null,
    };
  }
  const bothReady = Boolean(nextPlayers[0] && nextPlayers[1]);
  return {
    ok: true,
    state: {
      ...state,
      players: nextPlayers,
      status: !options?.keepWaiting && bothReady && state.status === 'waiting' ? 'playing' : state.status,
      updatedAt: now,
    },
  };
}

export function startPoolMatch(state: Pool8BallState, now = Date.now()): Pool8BallState {
  return {
    ...state,
    status: 'playing',
    turnNumber: Math.max(1, state.turnNumber),
    turnEndsAt: now + 45_000,
    updatedAt: now,
  };
}

export function forfeitPoolMatch(
  state: Pool8BallState,
  forfeitingUserId: string,
  reason = 'forfeit'
): Pool8BallState | null {
  const idx = state.players.findIndex((p) => p?.userId === forfeitingUserId);
  if (idx === -1) return null;
  const winnerSeat: 0 | 1 = idx === 0 ? 1 : 0;
  return {
    ...state,
    status: 'finished',
    winnerSeat,
    winReason: reason,
    turnEndsAt: null,
    updatedAt: Date.now(),
  };
}
