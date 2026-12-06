import type { WsMessageHandler } from './types.ts';
import type { BoardGameType, PartyGameType } from '../../src/shared/protocol.ts';

export const handleBoardAndPartyMessage: WsMessageHandler = (type, payload, ws, ctx) => {
  const { rooms, clients, schedulePersistRoom, broadcastToRoom, stopBoardTurnTimer, stopPartyBotTimer, clearMatchResponses, maybeBroadcastHostGameInvite } = ctx;
  const roomId = String(payload?.roomId || '').trim().toLowerCase();
  const room = roomId ? rooms.get(roomId) : undefined;
  const senderMeta = clients.get(ws);

  if (type === 'GAME_START') {
    if (!room) return true;
    const gameType = (payload?.gameType || 'chess') as BoardGameType;
    const now = Date.now();
    room.gameState = {
      id: `board-${now}`,
      gameType,
      status: 'waiting',
      turn: 'w',
      players: {
        w: senderMeta?.userId
          ? {
              userId: senderMeta.userId,
              name: senderMeta.userName || 'Jugador 1',
              avatar: senderMeta.userAvatar || '♟️',
              color: senderMeta.userColor || '#9146FF',
            }
          : null,
        b: null,
      },
      board: null,
      updatedAt: now,
    };
    schedulePersistRoom(room.id);
    broadcastToRoom(room.id, { type: 'GAME_STATE_UPDATED', payload: { gameState: room.gameState } });
    maybeBroadcastHostGameInvite(room, ws, senderMeta, gameType, Boolean(payload?.soloLocal));
    return true;
  }

  if (type === 'GAME_CLOSE') {
    if (!room) return true;
    stopBoardTurnTimer(room.id);
    room.gameState = null;
    clearMatchResponses(room);
    schedulePersistRoom(room.id);
    broadcastToRoom(room.id, { type: 'GAME_STATE_UPDATED', payload: { gameState: null } });
    return true;
  }

  if (type === 'GAME_JOIN_SEAT' || type === 'GAME_START_MATCH' || type === 'GAME_MOVE' || type === 'GAME_RESIGN' || type === 'GAME_RESET') {
    if (!room || !room.gameState) return true;
    if (type === 'GAME_JOIN_SEAT' && senderMeta?.userId) {
      const side = payload?.side;
      if (side === 'w' || side === 'b') {
        room.gameState.players[side] = {
          userId: senderMeta.userId,
          name: senderMeta.userName || 'Jugador',
          avatar: senderMeta.userAvatar || '♟️',
          color: senderMeta.userColor || '#9146FF',
        };
        if (room.gameState.players.w && room.gameState.players.b) {
          room.gameState.status = 'playing';
        }
      }
    } else if (type === 'GAME_START_MATCH') {
      room.gameState.status = 'playing';
    } else if (type === 'GAME_MOVE') {
      room.gameState.turn = room.gameState.turn === 'w' ? 'b' : 'w';
      room.gameState.lastMove = payload?.from && payload?.to ? { from: payload.from, to: payload.to } : null;
    } else if (type === 'GAME_RESIGN') {
      room.gameState.status = 'finished';
      room.gameState.winner = room.gameState.turn === 'w' ? 'b' : 'w';
    } else if (type === 'GAME_RESET') {
      room.gameState.status = 'waiting';
      room.gameState.winner = null;
      room.gameState.turn = 'w';
    }
    room.gameState.updatedAt = Date.now();
    schedulePersistRoom(room.id);
    broadcastToRoom(room.id, { type: 'GAME_STATE_UPDATED', payload: { gameState: room.gameState } });
    return true;
  }

  if (type === 'PARTY_GAME_START') {
    if (!room) return true;
    const gameType = (payload?.gameType || 'parchis') as PartyGameType;
    const colors = ['red', 'blue', 'green', 'yellow'] as const;
    room.partyGameState = {
      id: `party-${Date.now()}`,
      gameType,
      status: 'waiting',
      currentTurnSeat: 0,
      players: colors.map((color, idx) =>
        idx === 0 && senderMeta?.userId
          ? {
              seatIndex: 0,
              userId: senderMeta.userId,
              name: senderMeta.userName || 'Jugador 1',
              avatar: senderMeta.userAvatar || '🎲',
              color,
              isBot: false,
            }
          : { seatIndex: idx, userId: null, name: `Bot ${idx + 1}`, avatar: '🤖', color, isBot: true }
      ),
      updatedAt: Date.now(),
    };
    schedulePersistRoom(room.id);
    broadcastToRoom(room.id, { type: 'PARTY_GAME_STATE_UPDATED', payload: { partyGameState: room.partyGameState } });
    return true;
  }

  if (type === 'PARTY_GAME_ACTION') {
    if (!room?.partyGameState) return true;
    if (payload?.action === 'start_match') {
      room.partyGameState.status = 'playing';
    } else if (payload?.action === 'roll_dice') {
      room.partyGameState.diceValue = Math.floor(Math.random() * 6) + 1;
    } else if (payload?.action === 'pass_turn' || payload?.action === 'move_piece') {
      room.partyGameState.currentTurnSeat = (room.partyGameState.currentTurnSeat + 1) % 4;
    }
    room.partyGameState.updatedAt = Date.now();
    schedulePersistRoom(room.id);
    broadcastToRoom(room.id, { type: 'PARTY_GAME_STATE_UPDATED', payload: { partyGameState: room.partyGameState } });
    return true;
  }

  if (type === 'PARTY_GAME_CLOSE') {
    if (!room) return true;
    stopPartyBotTimer(room.id);
    room.partyGameState = null;
    schedulePersistRoom(room.id);
    broadcastToRoom(room.id, { type: 'PARTY_GAME_STATE_UPDATED', payload: { partyGameState: null } });
    return true;
  }

  return false;
};
