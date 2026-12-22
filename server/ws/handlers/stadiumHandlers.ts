import type { WebSocket } from 'ws';
import {
  clampHeadLook,
  createInitialStadiumState,
  getStadiumSeatById,
  pickNextFreeStadiumSeatId,
  sanitizeStadiumLighting,
  sanitizeStadiumReaction,
  type StadiumReactionRecord,
  type StadiumRoomState,
} from '../../../src/shared/stadiumMode.ts';
import type { RoomChatMessageRecord, RoomRecord } from '../roomHubHelpers.ts';
import {
  wsStadiumLightingSchema,
  wsStadiumLookSchema,
  wsStadiumPickSeatSchema,
  wsStadiumReactionSchema,
  wsStadiumToggleSchema,
} from '../wsSchemas.ts';
import type { RoomHubContext, WsMessageHandler } from './types.ts';

function isHostOfRoom(room: RoomRecord, userId: string): boolean {
  if (!userId) return false;
  return room.hostId === userId || room.creatorId === userId;
}

function getHumanParticipantIds(room: RoomRecord): string[] {
  return room.participants
    .filter((p) => !p.name.includes('(TV)') && p.avatar !== '📺')
    .map((p) => p.id);
}

/**
 * Ensures active stadium state has seats assigned for a newly joined human participant
 * and returns true if state changed so the caller can broadcast an update.
 */
export function ensureStadiumSeatForJoiner(room: RoomRecord, userId: string): boolean {
  const st = room.stadiumState;
  if (!st || !st.enabled || !userId) return false;
  const participant = room.participants.find((p) => p.id === userId);
  if (!participant || participant.name.includes('(TV)') || participant.avatar === '📺') {
    return false;
  }
  const existingSeat = st.seats[userId];
  if (existingSeat && getStadiumSeatById(existingSeat)) {
    return false;
  }
  const nextSeat = pickNextFreeStadiumSeatId(st.seats);
  if (!nextSeat) return false;
  st.seats = { ...st.seats, [userId]: nextSeat };
  st.updatedAt = Date.now();
  return true;
}

/**
 * Releases a seat when a participant leaves the room cleanly.
 */
export function releaseStadiumSeatForUser(room: RoomRecord, userId: string): boolean {
  const st = room.stadiumState;
  if (!st || !st.seats || !(userId in st.seats)) return false;
  const nextSeats = { ...st.seats };
  delete nextSeats[userId];
  st.seats = nextSeats;
  st.updatedAt = Date.now();
  return true;
}

function pushSystemNotice(
  room: RoomRecord,
  text: string,
  avatar = '🏟️'
): RoomChatMessageRecord {
  const msg: RoomChatMessageRecord = {
    id: `stadium-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    senderId: 'system',
    senderName: 'RiffanTV',
    senderAvatar: avatar,
    senderColor: '#10b981',
    text,
    timestamp: Date.now(),
    isSystem: true,
    systemType: 'video_change',
  };
  room.messages.push(msg);
  if (room.messages.length > 150) room.messages.shift();
  return msg;
}

function broadcastStadiumState(
  room: RoomRecord,
  ctx: RoomHubContext,
  message?: RoomChatMessageRecord | null
): void {
  const state: StadiumRoomState | null = room.stadiumState ?? null;
  ctx.broadcastToRoom(room.id, {
    type: 'STADIUM_STATE_UPDATED',
    payload: {
      stadiumState: state,
      serverTime: Date.now(),
      message: message ?? null,
    },
  });
}

export const handleStadiumMessage: WsMessageHandler = (type, payload, ws, ctx) => {
  if (
    type !== 'STADIUM_TOGGLE' &&
    type !== 'STADIUM_SET_LIGHTING' &&
    type !== 'STADIUM_PICK_SEAT' &&
    type !== 'STADIUM_REACTION' &&
    type !== 'STADIUM_LOOK_UPDATE'
  ) {
    return false;
  }

  const meta = ctx.clients.get(ws);
  if (!meta?.roomId || !meta?.userId) return true;
  const room = ctx.rooms.get(meta.roomId);
  if (!room) return true;
  const userId = meta.userId;
  const userName = meta.userName || 'Espectador';

  if (type === 'STADIUM_TOGGLE') {
    const parsed = wsStadiumToggleSchema.safeParse(payload);
    if (!parsed.success) return true;
    if (!isHostOfRoom(room, userId)) {
      sendWsSafe(ws, {
        type: 'STADIUM_REJECTED',
        payload: { error: 'Solo el anfitrión puede activar o cerrar el Modo Estadio.' },
      });
      return true;
    }

    const nextEnabled = parsed.data.enabled;
    const nextLighting = sanitizeStadiumLighting(
      parsed.data.lighting ?? room.stadiumState?.lighting ?? 'night'
    );

    if (nextEnabled) {
      const existingSeats = room.stadiumState?.seats ?? {};
      const nextState = createInitialStadiumState(
        getHumanParticipantIds(room),
        userName,
        nextLighting,
        true
      );
      // Preserve valid prior seats for participants still present
      const keptSeats: Record<string, string> = {};
      const occupied = new Set<string>();
      for (const pid of getHumanParticipantIds(room)) {
        const prevSeat = existingSeats[pid];
        if (prevSeat && getStadiumSeatById(prevSeat) && !occupied.has(prevSeat)) {
          keptSeats[pid] = prevSeat;
          occupied.add(prevSeat);
        }
      }
      for (const pid of getHumanParticipantIds(room)) {
        if (!keptSeats[pid]) {
          const free = pickNextFreeStadiumSeatId(keptSeats);
          if (free) {
            keptSeats[pid] = free;
            occupied.add(free);
          }
        }
      }
      nextState.seats = keptSeats;
      room.stadiumState = nextState;
      const sysMsg = pushSystemNotice(room, `${userName} activó el Modo Estadio 3D`);
      ctx.schedulePersistRoom(room.id);
      broadcastStadiumState(room, ctx, sysMsg);
    } else {
      room.stadiumState = {
        enabled: false,
        lighting: nextLighting,
        seats: room.stadiumState?.seats ?? {},
        updatedAt: Date.now(),
        updatedBy: userName,
        lastReaction: null,
        crowdSurgeUntil: 0,
        waveStartedAt: 0,
      };
      const sysMsg = pushSystemNotice(room, `${userName} volvió a la vista clásica de sala`, '🎬');
      ctx.schedulePersistRoom(room.id);
      broadcastStadiumState(room, ctx, sysMsg);
    }
    return true;
  }

  if (type === 'STADIUM_SET_LIGHTING') {
    const parsed = wsStadiumLightingSchema.safeParse(payload);
    if (!parsed.success) return true;
    if (!room.stadiumState) return true;
    if (!isHostOfRoom(room, userId)) {
      sendWsSafe(ws, {
        type: 'STADIUM_REJECTED',
        payload: { error: 'Solo el anfitrión puede cambiar la iluminación del estadio.' },
      });
      return true;
    }
    room.stadiumState = {
      ...room.stadiumState,
      lighting: sanitizeStadiumLighting(parsed.data.lighting),
      updatedAt: Date.now(),
      updatedBy: userName,
    };
    ctx.schedulePersistRoom(room.id);
    broadcastStadiumState(room, ctx);
    return true;
  }

  if (type === 'STADIUM_PICK_SEAT') {
    const parsed = wsStadiumPickSeatSchema.safeParse(payload);
    if (!parsed.success) return true;
    if (!room.stadiumState || !room.stadiumState.enabled) return true;
    const seatDef = getStadiumSeatById(parsed.data.seatId);
    if (!seatDef) {
      sendWsSafe(ws, {
        type: 'STADIUM_REJECTED',
        payload: { error: 'Asiento no válido.' },
      });
      return true;
    }
    const occupiedByOther = Object.entries(room.stadiumState.seats).some(
      ([uid, sid]) => uid !== userId && sid === seatDef.id
    );
    if (occupiedByOther) {
      sendWsSafe(ws, {
        type: 'STADIUM_REJECTED',
        payload: { error: 'Esa butaca ya está ocupada.' },
      });
      return true;
    }
    room.stadiumState = {
      ...room.stadiumState,
      seats: { ...room.stadiumState.seats, [userId]: seatDef.id },
      updatedAt: Date.now(),
      updatedBy: userName,
    };
    ctx.schedulePersistRoom(room.id);
    broadcastStadiumState(room, ctx);
    return true;
  }

  if (type === 'STADIUM_REACTION') {
    const parsed = wsStadiumReactionSchema.safeParse(payload);
    if (!parsed.success) return true;
    if (!room.stadiumState || !room.stadiumState.enabled) return true;
    const kind = sanitizeStadiumReaction(parsed.data.kind);
    if (!kind) return true;
    const now = Date.now();
    const record: StadiumReactionRecord = {
      id: `sr-${now}-${Math.random().toString(36).slice(2, 6)}`,
      userId,
      userName,
      seatId: room.stadiumState.seats[userId] ?? null,
      kind,
      serverTime: now,
    };

    const nextSurge =
      kind === 'goal'
        ? now + 7500
        : kind === 'applause'
          ? Math.max(room.stadiumState.crowdSurgeUntil ?? 0, now + 3800)
          : room.stadiumState.crowdSurgeUntil ?? 0;
    const nextWave =
      kind === 'goal' ? now : room.stadiumState.waveStartedAt ?? 0;

    room.stadiumState = {
      ...room.stadiumState,
      lastReaction: record,
      crowdSurgeUntil: nextSurge,
      waveStartedAt: nextWave,
      updatedAt: now,
    };

    ctx.broadcastToRoom(room.id, {
      type: 'STADIUM_REACTION_EVENT',
      payload: {
        reaction: record,
        crowdSurgeUntil: nextSurge,
        waveStartedAt: nextWave,
        serverTime: now,
      },
    });

    // Mirror reaction into the classic floating reaction stream so 2D sidebar stays unified
    const emoji = kind === 'goal' ? '⚽' : kind === 'applause' ? '👏' : '📣';
    ctx.broadcastToRoom(room.id, {
      type: 'FLOATING_REACTION',
      payload: {
        id: record.id,
        emoji,
        senderName: userName,
        senderColor: meta.userColor || '#22c55e',
        timestamp: now,
      },
    });
    return true;
  }

  if (type === 'STADIUM_LOOK_UPDATE') {
    const parsed = wsStadiumLookSchema.safeParse(payload);
    if (!parsed.success) return true;
    if (!room.stadiumState || !room.stadiumState.enabled) return true;
    const clamped = clampHeadLook(parsed.data.yaw, parsed.data.pitch);
    ctx.broadcastToRoom(
      room.id,
      {
        type: 'STADIUM_LOOK_UPDATED',
        payload: {
          userId,
          yaw: clamped.yaw,
          pitch: clamped.pitch,
          ts: Date.now(),
        },
      },
      ws
    );
    return true;
  }

  return false;
};

function sendWsSafe(ws: WebSocket, msg: unknown): void {
  if (ws.readyState !== 1) return;
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // ignore transient broken pipe
  }
}
