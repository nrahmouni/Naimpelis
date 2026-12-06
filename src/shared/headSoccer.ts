import type { HeadSoccerOnlineState, HeadSoccerSeatPlayer } from './protocolGameTypes.ts';

export type {
  HeadSoccerInput,
  HeadSoccerOnlineState,
  HeadSoccerSeatPlayer,
  HeadSoccerSimulation,
  HeadSoccerSkinId,
} from './protocolGameTypes.ts';

export function joinHeadSoccerSeat(
  state: HeadSoccerOnlineState,
  user: { id: string; name: string; avatar: string; color: string },
  seatIndex?: 0 | 1 | 'spectate'
): { ok: true; state: HeadSoccerOnlineState } | { ok: false; error: string } {
  const players: [HeadSoccerSeatPlayer | null, HeadSoccerSeatPlayer | null] = [
    state.players[0] && state.players[0].userId !== user.id ? { ...state.players[0] } : null,
    state.players[1] && state.players[1].userId !== user.id ? { ...state.players[1] } : null,
  ];
  if (seatIndex !== 'spectate') {
    const target: 0 | 1 =
      seatIndex === 0 || seatIndex === 1
        ? seatIndex
        : players[0]
          ? 1
          : 0;
    if (players[target]) {
      return { ok: false, error: 'Asiento ocupado' };
    }
    players[target] = {
      userId: user.id,
      name: user.name,
      avatar: user.avatar,
      color: user.color,
      skinId: 'striker',
    };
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
