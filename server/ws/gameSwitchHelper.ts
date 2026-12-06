import type { RoomGameInviteType } from '../../src/shared/protocol.ts';
import type { RoomRecord } from './roomHubHelpers.ts';

export interface SeatedHumanActor {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

export function collectSeatedHumansFromRoom(
  room: RoomRecord,
  fallbackActor: SeatedHumanActor
): SeatedHumanActor[] {
  const map = new Map<string, SeatedHumanActor>();
  const add = (userId: string | null | undefined, name?: string, avatar?: string, color?: string) => {
    const id = String(userId || '').trim();
    if (!id || id.startsWith('bot-')) return;
    if (!map.has(id)) {
      map.set(id, {
        id,
        name: name || 'Jugador',
        avatar: avatar || '🎮',
        color: color || '#9146FF',
      });
    }
  };

  if (room.gameState) {
    if (room.gameState.players.w && !room.gameState.players.w.isBot) {
      add(room.gameState.players.w.userId, room.gameState.players.w.name, room.gameState.players.w.avatar, room.gameState.players.w.color);
    }
    if (room.gameState.players.b && !room.gameState.players.b.isBot) {
      add(room.gameState.players.b.userId, room.gameState.players.b.name, room.gameState.players.b.avatar, room.gameState.players.b.color);
    }
  }
  if (room.partyGameState) {
    for (const p of room.partyGameState.players) {
      if (!p.isBot && p.userId) add(p.userId, p.name, p.avatar, p.color);
    }
  }
  if (room.pinturilloState) {
    for (const p of room.pinturilloState.players) {
      add(p.userId, p.name, p.avatar, p.color);
    }
  }
  if (room.poolGameState) {
    for (const p of room.poolGameState.players) {
      if (p) add(p.userId, p.name, p.avatar, p.color);
    }
  }
  if (room.chapasState) {
    for (const p of room.chapasState.players) {
      if (p && !p.isBot && p.userId) add(p.userId, p.name, p.avatar, p.color);
    }
  }
  if (room.headSoccerState) {
    for (const p of room.headSoccerState.players) {
      if (p) add(p.userId, p.name, p.avatar, p.color);
    }
  }
  if (room.pokerGameState) {
    for (const p of room.pokerGameState.players) {
      if (p && !p.isBot) add(p.userId, p.name, p.avatar, p.color);
    }
  }
  if (room.blackjackState) {
    for (const p of room.blackjackState.players) {
      if (p) add(p.userId, p.name, p.avatar, p.color);
    }
  }

  add(fallbackActor.id, fallbackActor.name, fallbackActor.avatar, fallbackActor.color);
  return Array.from(map.values());
}

export function buildSwitchedRoomGameStates(
  targetGame: RoomGameInviteType,
  humans: SeatedHumanActor[]
): Pick<
  RoomRecord,
  | 'gameState'
  | 'partyGameState'
  | 'pinturilloState'
  | 'poolGameState'
  | 'chapasState'
  | 'headSoccerState'
  | 'pokerGameState'
  | 'blackjackState'
> {
  const now = Date.now();
  const base: Pick<
    RoomRecord,
    | 'gameState'
    | 'partyGameState'
    | 'pinturilloState'
    | 'poolGameState'
    | 'chapasState'
    | 'headSoccerState'
    | 'pokerGameState'
    | 'blackjackState'
  > = {
    gameState: null,
    partyGameState: null,
    pinturilloState: null,
    poolGameState: null,
    chapasState: null,
    headSoccerState: null,
    pokerGameState: null,
    blackjackState: null,
  };

  if (targetGame === 'chess' || targetGame === 'checkers' || targetGame === 'connect4') {
    const p0 = humans[0] || null;
    const p1 = humans[1] || null;
    base.gameState = {
      id: `board-${now}`,
      gameType: targetGame,
      status: p0 && p1 ? 'playing' : 'waiting',
      turn: 'w',
      players: {
        w: p0 ? { userId: p0.id, name: p0.name, avatar: p0.avatar, color: p0.color } : null,
        b: p1 ? { userId: p1.id, name: p1.name, avatar: p1.avatar, color: p1.color } : null,
      },
      board: null,
      updatedAt: now,
    };
  } else if (targetGame === 'parchis' || targetGame === 'uno') {
    const colors = ['red', 'blue', 'green', 'yellow'] as const;
    base.partyGameState = {
      id: `party-${now}`,
      gameType: targetGame,
      status: humans.length >= 2 ? 'playing' : 'waiting',
      currentTurnSeat: 0,
      players: colors.map((color, idx) => {
        const h = humans[idx];
        return h
          ? { seatIndex: idx, userId: h.id, name: h.name, avatar: h.avatar, color, isBot: false }
          : { seatIndex: idx, userId: null, name: `Bot ${idx + 1}`, avatar: '🤖', color, isBot: true };
      }),
      updatedAt: now,
    };
  } else if (targetGame === 'pinturillo') {
    base.pinturilloState = {
      id: `pint-${now}`,
      status: 'waiting',
      round: 1,
      totalRounds: 3,
      drawerUserId: humans[0]?.id ?? null,
      maskedWord: '_ _ _ _ _',
      strokes: [],
      players: humans.map((h) => ({
        userId: h.id,
        name: h.name,
        avatar: h.avatar,
        color: h.color,
        score: 0,
      })),
      updatedAt: now,
    };
  } else if (targetGame === 'pool') {
    const p0 = humans[0];
    const p1 = humans[1];
    base.poolGameState = {
      id: `pool-${now}`,
      status: p0 && p1 ? 'playing' : 'waiting',
      difficulty: 'medium',
      currentTurn: 0,
      turnNumber: 1,
      players: [
        p0 ? { userId: p0.id, name: p0.name, avatar: p0.avatar, color: p0.color, connected: true } : null,
        p1 ? { userId: p1.id, name: p1.name, avatar: p1.avatar, color: p1.color, connected: true } : null,
      ],
      updatedAt: now,
    };
  } else if (targetGame === 'chapas') {
    base.chapasState = {
      id: `chapas-${now}`,
      status: humans.length >= 2 ? 'playing' : 'waiting',
      botsEnabled: false,
      currentTurnTeam: 'A',
      scoreA: 0,
      scoreB: 0,
      players: [0, 1, 2, 3].map((idx) => {
        const h = humans[idx];
        return h
          ? {
              seatIndex: idx as 0 | 1 | 2 | 3,
              userId: h.id,
              name: h.name,
              avatar: h.avatar,
              color: h.color,
              team: idx % 2 === 0 ? 'A' : 'B',
              flag: idx % 2 === 0 ? 'es' : 'ar',
              isBot: false,
            }
          : null;
      }) as [
        NonNullable<RoomRecord['chapasState']>['players'][0],
        NonNullable<RoomRecord['chapasState']>['players'][1],
        NonNullable<RoomRecord['chapasState']>['players'][2],
        NonNullable<RoomRecord['chapasState']>['players'][3],
      ],
      updatedAt: now,
    };
  } else if (targetGame === 'headsoccer') {
    const p0 = humans[0];
    const p1 = humans[1];
    base.headSoccerState = {
      id: `hs-${now}`,
      status: p0 && p1 ? 'playing' : 'waiting',
      players: [
        p0 ? { userId: p0.id, name: p0.name, avatar: p0.avatar, color: p0.color, skinId: 'striker' } : null,
        p1 ? { userId: p1.id, name: p1.name, avatar: p1.avatar, color: p1.color, skinId: 'maestro' } : null,
      ],
      sim: {
        t: 0,
        scoreA: 0,
        scoreB: 0,
        ball: { x: 0.5, y: 0.5, vx: 0, vy: 0 },
        p1: { x: 0.2, y: 0.8, vx: 0, vy: 0 },
        p2: { x: 0.8, y: 0.8, vx: 0, vy: 0 },
      },
      updatedAt: now,
    };
  } else if (targetGame === 'poker') {
    base.pokerGameState = {
      id: `poker-${now}`,
      status: 'waiting',
      stage: 'preflop',
      botsEnabled: false,
      pot: 0,
      currentTurnSeat: 0,
      communityCards: [],
      players: Array.from({ length: 6 }, (_, i) => {
        const h = humans[i];
        return h
          ? {
              seatIndex: i,
              userId: h.id,
              name: h.name,
              avatar: h.avatar,
              color: h.color,
              chips: 1000,
              bet: 0,
              folded: false,
              isBot: false,
            }
          : null;
      }),
      updatedAt: now,
    };
  } else if (targetGame === 'blackjack') {
    base.blackjackState = {
      id: `bj-${now}`,
      phase: 'betting',
      currentTurnSeat: 0,
      dealerHand: [],
      dealerHidden: true,
      players: Array.from({ length: 4 }, (_, i) => {
        const h = humans[i];
        return h
          ? {
              seatIndex: i,
              userId: h.id,
              name: h.name,
              avatar: h.avatar,
              color: h.color,
              chips: 1000,
              bet: 0,
              hand: [],
              status: 'betting',
            }
          : null;
      }),
      updatedAt: now,
    };
  }

  return base;
}
