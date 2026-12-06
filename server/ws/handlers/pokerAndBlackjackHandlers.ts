import { joinPokerSeat } from '../../../src/shared/texasHoldem.ts';
import { joinBlackjackSeat } from '../../../src/shared/blackjack.ts';
import type { WsMessageHandler } from './types.ts';

export const handlePokerAndBlackjackMessage: WsMessageHandler = (type, payload, ws, ctx) => {
  const {
    rooms,
    clients,
    schedulePersistRoom,
    broadcastPokerState,
    broadcastBlackjackState,
    stopPokerBotTimer,
    clearMatchResponses,
    maybeBroadcastHostGameInvite,
  } = ctx;

  const roomId = String(payload?.roomId || '').trim().toLowerCase();
  const room = roomId ? rooms.get(roomId) : undefined;
  const senderMeta = clients.get(ws);

  if (type.startsWith('POKER_')) {
    if (!room) return true;
    const now = Date.now();
    if (type === 'POKER_START') {
      room.pokerGameState = {
        id: `poker-${now}`,
        status: 'waiting',
        stage: 'preflop',
        botsEnabled: Boolean(payload?.botsEnabled),
        pot: 0,
        currentTurnSeat: 0,
        communityCards: [],
        players: Array.from({ length: 6 }, (_, i) =>
          i === 0 && senderMeta?.userId
            ? {
                seatIndex: 0,
                userId: senderMeta.userId,
                name: senderMeta.userName || 'Jugador 1',
                avatar: senderMeta.userAvatar || '🃏',
                color: senderMeta.userColor || '#9146FF',
                chips: 1000,
                bet: 0,
                folded: false,
                isBot: false,
              }
            : null
        ),
        updatedAt: now,
      };
      maybeBroadcastHostGameInvite(room, ws, senderMeta, 'poker', false);
    } else if (type === 'POKER_JOIN_SEAT' && room.pokerGameState && senderMeta?.userId) {
      const joined = joinPokerSeat(room.pokerGameState, {
        id: senderMeta.userId,
        name: senderMeta.userName || 'Jugador',
        avatar: senderMeta.userAvatar || '🃏',
        color: senderMeta.userColor || '#9146FF',
      }, payload?.seatIndex);
      if (joined.ok) room.pokerGameState = joined.state;
    } else if (type === 'POKER_START_MATCH' && room.pokerGameState) {
      room.pokerGameState = { ...room.pokerGameState, status: 'playing', updatedAt: now };
    } else if (type === 'POKER_TOGGLE_BOTS' && room.pokerGameState) {
      room.pokerGameState = { ...room.pokerGameState, botsEnabled: Boolean(payload?.botsEnabled), updatedAt: now };
    } else if (type === 'POKER_ACTION' && room.pokerGameState) {
      room.pokerGameState = { ...room.pokerGameState, currentTurnSeat: (room.pokerGameState.currentTurnSeat + 1) % 6, updatedAt: now };
    } else if (type === 'POKER_CLOSE') {
      stopPokerBotTimer(room.id);
      room.pokerGameState = null;
      clearMatchResponses(room, 'poker');
    }
    schedulePersistRoom(room.id);
    broadcastPokerState(room);
    return true;
  }

  if (type.startsWith('BLACKJACK_')) {
    if (!room) return true;
    const now = Date.now();
    if (type === 'BLACKJACK_START') {
      room.blackjackState = {
        id: `bj-${now}`,
        phase: 'betting',
        currentTurnSeat: 0,
        dealerHand: [],
        dealerHidden: true,
        players: Array.from({ length: 4 }, (_, i) =>
          i === 0 && senderMeta?.userId
            ? {
                seatIndex: 0,
                userId: senderMeta.userId,
                name: senderMeta.userName || 'Jugador 1',
                avatar: senderMeta.userAvatar || '🎰',
                color: senderMeta.userColor || '#10B981',
                chips: 1000,
                bet: 0,
                hand: [],
                status: 'betting',
              }
            : null
        ),
        updatedAt: now,
      };
      maybeBroadcastHostGameInvite(room, ws, senderMeta, 'blackjack', false);
    } else if (type === 'BLACKJACK_JOIN_SEAT' && room.blackjackState && senderMeta?.userId) {
      const joined = joinBlackjackSeat(room.blackjackState, {
        id: senderMeta.userId,
        name: senderMeta.userName || 'Jugador',
        avatar: senderMeta.userAvatar || '🎰',
        color: senderMeta.userColor || '#10B981',
      }, payload?.seatIndex);
      if (joined.ok) room.blackjackState = joined.state;
    } else if (type === 'BLACKJACK_DEAL' && room.blackjackState) {
      room.blackjackState = { ...room.blackjackState, phase: 'playing', updatedAt: now };
    } else if (type === 'BLACKJACK_NEW_ROUND' && room.blackjackState) {
      room.blackjackState = { ...room.blackjackState, phase: 'betting', dealerHand: [], dealerHidden: true, updatedAt: now };
    } else if (type === 'BLACKJACK_CLOSE') {
      room.blackjackState = null;
      clearMatchResponses(room, 'blackjack');
    }
    schedulePersistRoom(room.id);
    broadcastBlackjackState(room);
    return true;
  }

  return false;
};
