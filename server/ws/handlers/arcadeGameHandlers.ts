import { joinPinturilloPlayer, startPinturilloMatch } from '../../../src/shared/pinturillo.ts';
import { forfeitPoolMatch, joinPoolSeat, startPoolMatch } from '../../../src/shared/pool8Ball.ts';
import { joinChapasSeat } from '../../../src/shared/futbolChapas.ts';
import { joinHeadSoccerSeat } from '../../../src/shared/headSoccer.ts';
import type { WsMessageHandler } from './types.ts';

export const handleArcadeGameMessage: WsMessageHandler = (type, payload, ws, ctx) => {
  const {
    rooms,
    clients,
    headSoccerSeqByRoom,
    schedulePersistRoom,
    broadcastToRoom,
    broadcastPinturilloState,
    stopPinturilloTimer,
    schedulePinturilloLifecycle,
    stopPoolTurnTimer,
    schedulePoolTurnTimer,
    stopChapasTimer,
    clearMatchResponses,
    maybeBroadcastHostGameInvite,
  } = ctx;

  const roomId = String(payload?.roomId || '').trim().toLowerCase();
  const room = roomId ? rooms.get(roomId) : undefined;
  const senderMeta = clients.get(ws);

  if (type.startsWith('PINTURILLO_')) {
    if (!room) return true;
    const now = Date.now();
    if (type === 'PINTURILLO_START') {
      room.pinturilloState = {
        id: `pint-${now}`,
        status: 'waiting',
        round: 1,
        totalRounds: 3,
        drawerUserId: senderMeta?.userId ?? null,
        maskedWord: '_ _ _ _ _',
        strokes: [],
        players: senderMeta?.userId
          ? [{ userId: senderMeta.userId, name: senderMeta.userName || 'Jugador', avatar: senderMeta.userAvatar || '🎨', color: senderMeta.userColor || '#9146FF', score: 0 }]
          : [],
        updatedAt: now,
      };
      maybeBroadcastHostGameInvite(room, ws, senderMeta, 'pinturillo', false);
    } else if (type === 'PINTURILLO_START_MATCH' && room.pinturilloState) {
      room.pinturilloState = startPinturilloMatch(room.pinturilloState);
      schedulePinturilloLifecycle(room);
    } else if (type === 'PINTURILLO_PICK_WORD' && room.pinturilloState) {
      room.pinturilloState = { ...room.pinturilloState, status: 'drawing', secretWord: String(payload?.wordId || 'riffan'), maskedWord: '_ _ _ _ _ _', roundEndsAt: now + 60_000, updatedAt: now };
    } else if (type === 'PINTURILLO_STROKE' && room.pinturilloState && payload?.stroke) {
      room.pinturilloState = { ...room.pinturilloState, strokes: [...room.pinturilloState.strokes.slice(-180), payload.stroke], updatedAt: now };
    } else if (type === 'PINTURILLO_UNDO' && room.pinturilloState) {
      room.pinturilloState = { ...room.pinturilloState, strokes: room.pinturilloState.strokes.slice(0, -1), updatedAt: now };
    } else if (type === 'PINTURILLO_CLEAR' && room.pinturilloState) {
      room.pinturilloState = { ...room.pinturilloState, strokes: [], updatedAt: now };
    } else if (type === 'PINTURILLO_GUESS' && room.pinturilloState && senderMeta?.userId) {
      room.pinturilloState = joinPinturilloPlayer(room.pinturilloState, {
        id: senderMeta.userId,
        name: senderMeta.userName || 'Jugador',
        avatar: senderMeta.userAvatar || '🎨',
        color: senderMeta.userColor || '#9146FF',
      });
    } else if (type === 'PINTURILLO_CLOSE') {
      stopPinturilloTimer(room.id);
      room.pinturilloState = null;
      clearMatchResponses(room, 'pinturillo');
    }
    schedulePersistRoom(room.id);
    broadcastPinturilloState(room);
    return true;
  }

  if (type.startsWith('POOL_')) {
    if (!room) return true;
    const now = Date.now();
    if (type === 'POOL_START') {
      room.poolGameState = {
        id: `pool-${now}`,
        status: 'waiting',
        difficulty: payload?.difficulty || 'medium',
        currentTurn: 0,
        turnNumber: 1,
        players: [
          senderMeta?.userId ? { userId: senderMeta.userId, name: senderMeta.userName || 'Jugador 1', avatar: senderMeta.userAvatar || '🎱', color: senderMeta.userColor || '#9146FF', connected: true } : null,
          null,
        ],
        updatedAt: now,
      };
      maybeBroadcastHostGameInvite(room, ws, senderMeta, 'pool', false);
    } else if (type === 'POOL_JOIN_SEAT' && room.poolGameState && senderMeta?.userId) {
      const joined = joinPoolSeat(room.poolGameState, { id: senderMeta.userId, name: senderMeta.userName || 'Jugador', avatar: senderMeta.userAvatar || '🎱', color: senderMeta.userColor || '#9146FF' }, payload?.seatIndex ?? 1, now);
      if (joined.ok) room.poolGameState = joined.state;
    } else if (type === 'POOL_START_MATCH' && room.poolGameState) {
      room.poolGameState = startPoolMatch(room.poolGameState, now);
      schedulePoolTurnTimer(room);
    } else if (type === 'POOL_CALL_POCKET' && room.poolGameState) {
      room.poolGameState = { ...room.poolGameState, calledPocketId: payload?.pocketId || null, updatedAt: now };
    } else if (type === 'POOL_TAKE_SHOT' && room.poolGameState) {
      room.poolGameState = { ...room.poolGameState, currentTurn: room.poolGameState.currentTurn === 0 ? 1 : 0, turnNumber: room.poolGameState.turnNumber + 1, updatedAt: now };
      schedulePoolTurnTimer(room);
    } else if (type === 'POOL_FORFEIT' && room.poolGameState && senderMeta?.userId) {
      room.poolGameState = forfeitPoolMatch(room.poolGameState, senderMeta.userId, 'forfeit') || room.poolGameState;
      stopPoolTurnTimer(room.id);
    } else if (type === 'POOL_CLOSE') {
      stopPoolTurnTimer(room.id);
      room.poolGameState = null;
      clearMatchResponses(room, 'pool');
    }
    schedulePersistRoom(room.id);
    broadcastToRoom(room.id, { type: 'POOL_STATE_UPDATED', payload: { poolGameState: room.poolGameState } });
    return true;
  }

  if (type.startsWith('CHAPAS_')) {
    if (!room) return true;
    const now = Date.now();
    if (type === 'CHAPAS_START') {
      room.chapasState = {
        id: `chapas-${now}`,
        status: 'waiting',
        botsEnabled: false,
        currentTurnTeam: 'A',
        scoreA: 0,
        scoreB: 0,
        players: [
          senderMeta?.userId ? { seatIndex: 0, userId: senderMeta.userId, name: senderMeta.userName || 'Jugador 1', avatar: senderMeta.userAvatar || '⚽', color: senderMeta.userColor || '#38BDF8', team: 'A', flag: 'es', isBot: false } : null,
          null,
          null,
          null,
        ],
        updatedAt: now,
      };
      maybeBroadcastHostGameInvite(room, ws, senderMeta, 'chapas', false);
    } else if (type === 'CHAPAS_JOIN_SEAT' && room.chapasState && senderMeta?.userId) {
      const joined = joinChapasSeat(room.chapasState, { id: senderMeta.userId, name: senderMeta.userName || 'Jugador', avatar: senderMeta.userAvatar || '⚽', color: senderMeta.userColor || '#38BDF8' }, payload?.seatIndex);
      if (joined.ok) room.chapasState = joined.state;
    } else if (type === 'CHAPAS_START_MATCH' && room.chapasState) {
      room.chapasState = { ...room.chapasState, status: 'playing', updatedAt: now };
    } else if (type === 'CHAPAS_SHOOT' && room.chapasState) {
      room.chapasState = { ...room.chapasState, currentTurnTeam: room.chapasState.currentTurnTeam === 'A' ? 'B' : 'A', updatedAt: now };
    } else if (type === 'CHAPAS_CLOSE') {
      stopChapasTimer(room.id);
      room.chapasState = null;
      clearMatchResponses(room, 'chapas');
    }
    schedulePersistRoom(room.id);
    broadcastToRoom(room.id, { type: 'CHAPAS_STATE_UPDATED', payload: { chapasState: room.chapasState } });
    return true;
  }

  if (type.startsWith('HEADSOCCER_')) {
    if (!room) return true;
    const now = Date.now();
    if (type === 'HEADSOCCER_START') {
      room.headSoccerState = {
        id: `hs-${now}`,
        status: 'waiting',
        players: [
          senderMeta?.userId ? { userId: senderMeta.userId, name: senderMeta.userName || 'Jugador 1', avatar: senderMeta.userAvatar || '⚽', color: senderMeta.userColor || '#38BDF8', skinId: 'striker' } : null,
          null,
        ],
        sim: { t: 0, scoreA: 0, scoreB: 0, ball: { x: 0.5, y: 0.5, vx: 0, vy: 0 }, p1: { x: 0.2, y: 0.8, vx: 0, vy: 0 }, p2: { x: 0.8, y: 0.8, vx: 0, vy: 0 } },
        updatedAt: now,
      };
      maybeBroadcastHostGameInvite(room, ws, senderMeta, 'headsoccer', false);
    } else if (type === 'HEADSOCCER_JOIN_SEAT' && room.headSoccerState && senderMeta?.userId) {
      const joined = joinHeadSoccerSeat(room.headSoccerState, { id: senderMeta.userId, name: senderMeta.userName || 'Jugador', avatar: senderMeta.userAvatar || '⚽', color: senderMeta.userColor || '#38BDF8' }, payload?.seatIndex);
      if (joined.ok) room.headSoccerState = joined.state;
    } else if (type === 'HEADSOCCER_START_MATCH' && room.headSoccerState) {
      room.headSoccerState = { ...room.headSoccerState, status: 'playing', updatedAt: now };
    } else if (type === 'HEADSOCCER_INPUT') {
      const seq = (headSoccerSeqByRoom.get(room.id) || 0) + 1;
      headSoccerSeqByRoom.set(room.id, seq);
      broadcastToRoom(room.id, { type: 'HEADSOCCER_PEER_INPUT', payload: { side: payload?.side ?? 0, input: payload?.input, seq } }, ws);
      return true;
    } else if (type === 'HEADSOCCER_SYNC_STATE' && room.headSoccerState && payload?.sim) {
      const seq = (headSoccerSeqByRoom.get(room.id) || 0) + 1;
      headSoccerSeqByRoom.set(room.id, seq);
      room.headSoccerState = { ...room.headSoccerState, sim: payload.sim, updatedAt: now };
      broadcastToRoom(room.id, { type: 'HEADSOCCER_SYNC_SNAPSHOT', payload: { seq, sim: payload.sim } }, ws);
      return true;
    } else if (type === 'HEADSOCCER_CLOSE') {
      headSoccerSeqByRoom.delete(room.id);
      room.headSoccerState = null;
      clearMatchResponses(room, 'headsoccer');
    }
    schedulePersistRoom(room.id);
    broadcastToRoom(room.id, { type: 'HEADSOCCER_STATE_UPDATED', payload: { headSoccerState: room.headSoccerState } });
    return true;
  }

  return false;
};
