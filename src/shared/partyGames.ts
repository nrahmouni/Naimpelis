import type { PartyColor, PartyGameState, PartySeatPlayer } from './protocolGameTypes.ts';

export type { PartyColor, PartyGameState, PartyGameType, PartySeatPlayer } from './protocolGameTypes.ts';

export function vacatePartySeatToBot(
  state: PartyGameState,
  userId: string
): { state: PartyGameState; changed: boolean } {
  let changed = false;
  const players = state.players.map((p): PartySeatPlayer => {
    if (p.userId === userId && !p.isBot) {
      changed = true;
      return {
        ...p,
        userId: null,
        isBot: true,
        name: `Bot ${p.seatIndex + 1}`,
        avatar: '🤖',
      };
    }
    return p;
  });
  return {
    changed,
    state: changed ? { ...state, players, updatedAt: Date.now() } : state,
  };
}
