import type { ChapasFlagId, ChapasSeatPlayer, ChapasTeamId, FutbolChapasState } from './protocolGameTypes.ts';

export type {
  ChapasFlagId,
  ChapasSeatPlayer,
  ChapasShotInput,
  ChapasTeamId,
  FutbolChapasState,
} from './protocolGameTypes.ts';

export function joinChapasSeat(
  state: FutbolChapasState,
  user: { id: string; name: string; avatar: string; color: string },
  seatIndex?: 0 | 1 | 2 | 3 | 'spectate'
): { ok: true; state: FutbolChapasState } | { ok: false; error: string } {
  const players = [...state.players] as FutbolChapasState['players'];
  for (let i = 0; i < players.length; i++) {
    if (players[i]?.userId === user.id) players[i] = null;
  }
  if (seatIndex !== 'spectate') {
    const target =
      typeof seatIndex === 'number'
        ? seatIndex
        : (players.findIndex((p) => !p || p.isBot) as 0 | 1 | 2 | 3 | -1);
    if (target < 0 || target > 3) {
      return { ok: false, error: 'Mesa llena' };
    }
    const team: ChapasTeamId = target % 2 === 0 ? 'A' : 'B';
    const flag: ChapasFlagId = team === 'A' ? 'es' : 'ar';
    players[target] = {
      seatIndex: target,
      userId: user.id,
      name: user.name,
      avatar: user.avatar,
      color: user.color,
      team,
      flag,
      isBot: false,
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
