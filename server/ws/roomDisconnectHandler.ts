import { WebSocket } from 'ws';
import type { RoomChatMessageRecord } from './roomHubHelpers.ts';
import type { RoomHubContext } from './handlers/types.ts';
import { cleanupCastPeer } from './handlers/castHandlers.ts';

export async function handleSocketDisconnect(
  ws: WebSocket,
  ctx: RoomHubContext
): Promise<void> {
  const {
    rooms,
    tvPairingSessions,
    tvSocketToCode,
    clients,
    schedulePersistRoom,
    removeVoicePeer,
    broadcastToRoom,
    scheduleBroadcastOnlineUsers,
    stopCloudSession,
  } = ctx;

  const pairedCode = tvSocketToCode.get(ws);
  if (pairedCode) {
    const sess = tvPairingSessions.get(pairedCode);
    if (sess?.ws === ws) sess.ws = null;
    tvSocketToCode.delete(ws);
  }

  const meta = clients.get(ws);
  clients.delete(ws);
  cleanupCastPeer(ws);
  scheduleBroadcastOnlineUsers();
  if (!meta?.roomId || !meta?.userId) return;

  // Guard: if the same user still has another open socket in this room (reconnect/tab/auth refresh),
  // NEVER vacate their participant record or voice slot!
  let hasOtherOpenSocketInRoom = false;
  clients.forEach((otherMeta, otherWs) => {
    if (
      otherWs !== ws &&
      otherWs.readyState === WebSocket.OPEN &&
      otherMeta.roomId === meta.roomId &&
      otherMeta.userId === meta.userId
    ) {
      hasOtherOpenSocketInRoom = true;
    }
  });
  if (hasOtherOpenSocketInRoom) {
    return;
  }

  removeVoicePeer(meta.roomId, meta.userId);

  const room = rooms.get(meta.roomId);
  if (!room) return;

  room.participants = room.participants.filter((p) => p.id !== meta.userId);

  schedulePersistRoom(meta.roomId);
  if (room.participants.length === 0) {
    await stopCloudSession(meta.roomId);
    return;
  }

  if (room.creatorId) {
    room.hostId = room.creatorId;
  }

  const leaveMsg: RoomChatMessageRecord = {
    id: `leave-${Date.now()}`,
    senderId: 'system',
    senderName: 'RiffanTV',
    senderAvatar: '👋',
    senderColor: '#71717a',
    text: `${meta.userName || 'Un participante'} salió de la sala`,
    timestamp: Date.now(),
    isSystem: true,
    systemType: 'leave',
  };
  room.messages.push(leaveMsg);
  schedulePersistRoom(meta.roomId);

  broadcastToRoom(meta.roomId, {
    type: 'PARTICIPANTS_UPDATED',
    payload: {
      participants: room.participants,
      hostId: room.hostId,
      message: leaveMsg,
    },
  });
}
