import { WebSocket } from 'ws';
import { wsGyroInputSchema, wsGyroJoinSchema, wsRacingTelemetrySchema } from '../wsSchemas.ts';
import type { RoomHubContext, WsMessageHandler } from './types.ts';

interface GyroPeerBinding {
  roomId: string;
  role: 'controller' | 'display';
  slot: 1 | 2;
  deviceName: string;
  gameId?: string;
}

const peerByWs = new Map<WebSocket, GyroPeerBinding>();
const displaysByRoom = new Map<string, Set<WebSocket>>();
const controllersByRoom = new Map<string, Map<WebSocket, GyroPeerBinding>>();

let latestActiveGyroRoom: {
  roomId: string;
  gameId: string;
  updatedAt: number;
} | null = null;

function safeSend(ws: WebSocket, data: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(data));
    } catch {
      // ignore
    }
  }
}

export function getLatestActiveGyroRoom() {
  if (!latestActiveGyroRoom) return null;
  if (Date.now() - latestActiveGyroRoom.updatedAt > 5 * 60 * 1000) {
    return null;
  }
  return latestActiveGyroRoom;
}

export function cleanupRacingGyroPeer(ws: WebSocket, _ctx: RoomHubContext): void {
  const binding = peerByWs.get(ws);
  if (!binding) return;
  peerByWs.delete(ws);

  if (binding.role === 'display') {
    displaysByRoom.get(binding.roomId)?.delete(ws);
  } else {
    const ctrlMap = controllersByRoom.get(binding.roomId);
    ctrlMap?.delete(ws);
    const displays = displaysByRoom.get(binding.roomId);
    if (displays) {
      for (const dWs of displays) {
        safeSend(dWs, {
          type: 'GYRO_CONTROLLER_LEFT',
          payload: { roomId: binding.roomId, playerSlot: binding.slot },
        });
      }
    }
  }
}

export const handleRacingGyroMessage: WsMessageHandler = (type, payload, ws, _ctx) => {
  if (type === 'GYRO_CONTROLLER_JOIN') {
    const parsed = wsGyroJoinSchema.safeParse(payload);
    if (!parsed.success) return true;
    const { roomId, role, preferredSlot, deviceName, gameId } = parsed.data;
    const cleanRoomId = roomId.toLowerCase();

    if (role === 'display') {
      let set = displaysByRoom.get(cleanRoomId);
      if (!set) {
        set = new Set();
        displaysByRoom.set(cleanRoomId, set);
      }
      set.add(ws);
      peerByWs.set(ws, {
        roomId: cleanRoomId,
        role: 'display',
        slot: 1,
        deviceName: deviceName || 'Smart TV',
        gameId,
      });
      latestActiveGyroRoom = {
        roomId: cleanRoomId,
        gameId: gameId || 'racing3d',
        updatedAt: Date.now(),
      };
      safeSend(ws, {
        type: 'GYRO_DISPLAY_READY',
        payload: { roomId: cleanRoomId, gameId: gameId || 'racing3d' },
      });
      return true;
    }

    let ctrlMap = controllersByRoom.get(cleanRoomId);
    if (!ctrlMap) {
      ctrlMap = new Map();
      controllersByRoom.set(cleanRoomId, ctrlMap);
    }
    let assignedSlot: 1 | 2 = preferredSlot || 1;
    const usedSlots = new Set(Array.from(ctrlMap.values()).map((b) => b.slot));
    if (usedSlots.has(assignedSlot)) {
      assignedSlot = assignedSlot === 1 ? 2 : 1;
    }
    const binding: GyroPeerBinding = {
      roomId: cleanRoomId,
      role: 'controller',
      slot: assignedSlot,
      deviceName: deviceName || 'Móvil Gyro',
      gameId,
    };
    ctrlMap.set(ws, binding);
    peerByWs.set(ws, binding);

    safeSend(ws, {
      type: 'GYRO_CONTROLLER_READY',
      payload: { roomId: cleanRoomId, playerSlot: assignedSlot },
    });

    const displays = displaysByRoom.get(cleanRoomId);
    if (displays) {
      for (const dWs of displays) {
        safeSend(dWs, {
          type: 'GYRO_CONTROLLER_JOINED',
          payload: {
            roomId: cleanRoomId,
            playerSlot: assignedSlot,
            deviceName: binding.deviceName,
          },
        });
      }
    }
    return true;
  }

  if (type === 'GYRO_INPUT_UPDATE') {
    const parsed = wsGyroInputSchema.safeParse(payload);
    if (!parsed.success) return true;
    const cleanRoomId = parsed.data.roomId.toLowerCase();
    const binding = peerByWs.get(ws);
    const displays = displaysByRoom.get(cleanRoomId);
    if (displays) {
      const msg = {
        type: 'GYRO_INPUT_UPDATE',
        payload: {
          ...parsed.data,
          playerSlot: parsed.data.playerSlot || binding?.slot || 1,
        },
      };
      for (const dWs of displays) {
        safeSend(dWs, msg);
      }
    }
    return true;
  }

  if (type === 'RACING_TV_TELEMETRY') {
    const parsed = wsRacingTelemetrySchema.safeParse(payload);
    if (!parsed.success) return true;
    const cleanRoomId = parsed.data.roomId.toLowerCase();
    const ctrlMap = controllersByRoom.get(cleanRoomId);
    if (ctrlMap) {
      for (const [cWs, binding] of ctrlMap.entries()) {
        if (!parsed.data.targetSlot || parsed.data.targetSlot === binding.slot) {
          safeSend(cWs, { type: 'RACING_TV_TELEMETRY', payload: parsed.data });
        }
      }
    }
    return true;
  }

  return false;
};
