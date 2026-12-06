import type { PinturilloGameState, PinturilloPlayer } from './protocolGameTypes.ts';

export type {
  PinturilloGameState,
  PinturilloPlayer,
  PinturilloPoint,
  PinturilloStroke,
} from './protocolGameTypes.ts';

export function redactPinturilloForUser(
  state: PinturilloGameState | null,
  viewerUserId: string
): PinturilloGameState | null {
  if (!state) return null;
  const isDrawer = Boolean(viewerUserId && state.drawerUserId === viewerUserId);
  if (isDrawer || state.status === 'round_end' || state.status === 'finished') {
    return state;
  }
  return {
    ...state,
    secretWord: undefined,
    wordOptions: undefined,
  };
}

export function joinPinturilloPlayer(
  state: PinturilloGameState,
  player: { id: string; name: string; avatar: string; color: string }
): PinturilloGameState {
  if (state.players.some((p) => p.userId === player.id)) {
    return state;
  }
  const nextPlayer: PinturilloPlayer = {
    userId: player.id,
    name: player.name,
    avatar: player.avatar,
    color: player.color,
    score: 0,
  };
  return {
    ...state,
    players: [...state.players, nextPlayer],
    updatedAt: Date.now(),
  };
}

export function startPinturilloMatch(state: PinturilloGameState): PinturilloGameState {
  const firstDrawer = state.players[0]?.userId ?? null;
  return {
    ...state,
    status: firstDrawer ? 'choosing' : 'waiting',
    round: Math.max(1, state.round),
    drawerUserId: firstDrawer,
    roundEndsAt: Date.now() + 25_000,
    updatedAt: Date.now(),
  };
}
