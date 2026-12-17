import { WebSocket } from 'ws';
import { wsVoiceRoomSchema, wsVoiceSignalSchema, wsVoiceStateSchema } from '../wsSchemas.ts';
import type { WsMessageHandler } from './types.ts';

export const handleRoomVoiceMessage: WsMessageHandler = (type, payload, ws, ctx) => {
  const { roomVoicePeers, clients, getVoicePeersForRoom, removeVoicePeer, broadcastToRoom } = ctx;
  if (type === 'VOICE_JOIN') {
    const valid = wsVoiceRoomSchema.safeParse(payload);
    if (!valid.success) return true;
    const senderMeta = clients.get(ws);
    const roomId = valid.data.roomId.toLowerCase();
    if (!senderMeta?.userId || senderMeta.roomId !== roomId) return true;

    let peersMap = roomVoicePeers.get(roomId);
    if (!peersMap) {
      peersMap = new Map();
      roomVoicePeers.set(roomId, peersMap);
    }
    peersMap.set(senderMeta.userId, {
      userId: senderMeta.userId,
      userName: senderMeta.userName || 'Participante',
      avatar: senderMeta.userAvatar || '🍿',
      color: senderMeta.userColor || '#9146FF',
      isMuted: false,
      joinedAt: Date.now(),
    });

    broadcastToRoom(roomId, {
      type: 'VOICE_PARTICIPANTS_UPDATED',
      payload: {
        roomId,
        peers: getVoicePeersForRoom(roomId),
      },
    });
    return true;
  }

  if (type === 'VOICE_LEAVE') {
    const valid = wsVoiceRoomSchema.safeParse(payload);
    if (!valid.success) return true;
    const senderMeta = clients.get(ws);
    const roomId = valid.data.roomId.toLowerCase();
    if (!senderMeta?.userId || senderMeta.roomId !== roomId) return true;
    removeVoicePeer(roomId, senderMeta.userId);
    return true;
  }

  if (type === 'VOICE_STATE_UPDATE') {
    const valid = wsVoiceStateSchema.safeParse(payload);
    if (!valid.success) return true;
    const senderMeta = clients.get(ws);
    const roomId = valid.data.roomId.toLowerCase();
    if (!senderMeta?.userId || senderMeta.roomId !== roomId) return true;
    const peersMap = roomVoicePeers.get(roomId);
    const existing = peersMap?.get(senderMeta.userId);
    if (!existing) return true;
    peersMap!.set(senderMeta.userId, {
      ...existing,
      isMuted: valid.data.isMuted,
    });
    broadcastToRoom(roomId, {
      type: 'VOICE_PARTICIPANTS_UPDATED',
      payload: {
        roomId,
        peers: getVoicePeersForRoom(roomId),
      },
    });
    return true;
  }

  if (type === 'VOICE_SIGNAL') {
    const valid = wsVoiceSignalSchema.safeParse(payload);
    if (!valid.success) return true;
    const senderMeta = clients.get(ws);
    const roomId = valid.data.roomId.toLowerCase();
    if (!senderMeta?.userId || senderMeta.roomId !== roomId) return true;
    const { targetUserId, signalType, sdp, candidate } = valid.data;
    if (!targetUserId || targetUserId === senderMeta.userId) return true;

    const packet = JSON.stringify({
      type: 'VOICE_SIGNAL',
      payload: {
        roomId,
        fromUserId: senderMeta.userId,
        targetUserId,
        signalType,
        sdp,
        candidate,
      },
    });
    clients.forEach((meta, clientWs) => {
      if (
        meta.roomId === roomId &&
        meta.userId === targetUserId &&
        clientWs.readyState === WebSocket.OPEN
      ) {
        clientWs.send(packet);
      }
    });
    return true;
  }

  return false;
};
