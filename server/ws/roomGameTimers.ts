import type { RoomChatMessageRecord, RoomRecord } from './roomHubHelpers.ts';

export function createRoomGameTimers(deps: {
  rooms: Map<string, RoomRecord>;
  pokerBotTimers: Map<string, ReturnType<typeof setTimeout>>;
  pinturilloTimers: Map<string, ReturnType<typeof setTimeout>>;
  poolTurnTimers: Map<string, ReturnType<typeof setTimeout>>;
  poolDisconnectTimers: Map<string, ReturnType<typeof setTimeout>>;
  chapasTurnTimers: Map<string, ReturnType<typeof setTimeout>>;
  boardTurnTimers: Map<string, ReturnType<typeof setTimeout>>;
  partyBotTimers: Map<string, ReturnType<typeof setTimeout>>;
  schedulePersistRoom: (roomId?: string) => void;
  broadcastToRoom: (roomId: string, message: unknown) => void;
  broadcastPokerState: (room: RoomRecord, message?: RoomChatMessageRecord | null) => void;
  broadcastPinturilloState: (room: RoomRecord, message?: RoomChatMessageRecord | null) => void;
}) {
  const clearMapTimer = (map: Map<string, ReturnType<typeof setTimeout>>, roomId: string) => {
    const t = map.get(roomId);
    if (t) {
      clearTimeout(t);
      map.delete(roomId);
    }
  };

  const stopPokerBotTimer = (roomId: string) => clearMapTimer(deps.pokerBotTimers, roomId);
  const schedulePokerBotTimer = (_room: RoomRecord) => {};

  const stopPinturilloTimer = (roomId: string) => clearMapTimer(deps.pinturilloTimers, roomId);
  const schedulePinturilloLifecycle = (room: RoomRecord) => {
    stopPinturilloTimer(room.id);
    if (!room.pinturilloState || room.pinturilloState.status === 'waiting' || room.pinturilloState.status === 'finished') {
      return;
    }
    const timer = setTimeout(() => {
      deps.pinturilloTimers.delete(room.id);
      const latest = deps.rooms.get(room.id);
      if (!latest?.pinturilloState) return;
      if (latest.pinturilloState.status === 'choosing') {
        latest.pinturilloState = {
          ...latest.pinturilloState,
          status: 'drawing',
          roundEndsAt: Date.now() + 60_000,
          updatedAt: Date.now(),
        };
        deps.schedulePersistRoom(room.id);
        deps.broadcastPinturilloState(latest);
      }
    }, 25_000);
    timer.unref?.();
    deps.pinturilloTimers.set(room.id, timer);
  };

  const stopPoolTurnTimer = (roomId: string) => clearMapTimer(deps.poolTurnTimers, roomId);
  const clearPoolDisconnectTimer = (roomId: string, userId: string) => {
    const key = `${roomId}:${userId}`;
    const t = deps.poolDisconnectTimers.get(key);
    if (t) {
      clearTimeout(t);
      deps.poolDisconnectTimers.delete(key);
    }
  };
  const schedulePoolTurnTimer = (room: RoomRecord) => {
    stopPoolTurnTimer(room.id);
    if (!room.poolGameState || room.poolGameState.status !== 'playing') return;
    const timer = setTimeout(() => {
      deps.poolTurnTimers.delete(room.id);
      const latest = deps.rooms.get(room.id);
      if (!latest?.poolGameState || latest.poolGameState.status !== 'playing') return;
      latest.poolGameState = {
        ...latest.poolGameState,
        currentTurn: latest.poolGameState.currentTurn === 0 ? 1 : 0,
        turnNumber: latest.poolGameState.turnNumber + 1,
        turnEndsAt: Date.now() + 45_000,
        updatedAt: Date.now(),
      };
      deps.schedulePersistRoom(room.id);
      deps.broadcastToRoom(room.id, {
        type: 'POOL_STATE_UPDATED',
        payload: { poolGameState: latest.poolGameState },
      });
    }, 45_000);
    timer.unref?.();
    deps.poolTurnTimers.set(room.id, timer);
  };

  const stopChapasTimer = (roomId: string) => clearMapTimer(deps.chapasTurnTimers, roomId);
  const scheduleChapasTurnTimer = (_room: RoomRecord) => {};

  const stopBoardTurnTimer = (roomId: string) => clearMapTimer(deps.boardTurnTimers, roomId);
  const scheduleBoardTurnTimer = (_room: RoomRecord) => {};

  const stopPartyBotTimer = (roomId: string) => clearMapTimer(deps.partyBotTimers, roomId);
  const schedulePartyBotTurnIfNeeded = (_room: RoomRecord) => {};

  return {
    stopPokerBotTimer,
    schedulePokerBotTimer,
    stopPinturilloTimer,
    schedulePinturilloLifecycle,
    stopPoolTurnTimer,
    clearPoolDisconnectTimer,
    schedulePoolTurnTimer,
    stopChapasTimer,
    scheduleChapasTurnTimer,
    stopBoardTurnTimer,
    scheduleBoardTurnTimer,
    stopPartyBotTimer,
    schedulePartyBotTurnIfNeeded,
  };
}
