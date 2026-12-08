import { WebSocket } from 'ws';
import {
  wsMotionCamJoinSchema,
  wsMotionCamLeaveSchema,
  wsMotionSignalSchema,
  wsMotionTrackFrameSchema,
  wsMotionTvCommandSchema,
  wsMotionTvRegisterSchema,
  wsMotionVideoFrameSchema,
} from '../wsSchemas.ts';
import type { RoomHubContext, WsMessageHandler } from './types.ts';

interface MotionCamPeer {
  ws: WebSocket;
  senderId: string;
  deviceName: string;
  joinedAt: number;
}

interface MotionTvSession {
  code: string;
  ws: WebSocket;
  deviceName: string;
  registeredAt: number;
  cameras: Map<string, MotionCamPeer>;
}

const tvSessionsByCode = new Map<string, MotionTvSession>();
const tvCodeByWs = new Map<WebSocket, string>();
const camBindingByWs = new Map<WebSocket, { code: string; senderId: string }>();

function safeSend(ws: WebSocket | null | undefined, data: unknown): boolean {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  try {
    ws.send(JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

function summarizeCameras(session: MotionTvSession) {
  const list: Array<{ senderId: string; deviceName: string; joinedAt: number }> = [];
  for (const [id, cam] of session.cameras.entries()) {
    if (cam.ws.readyState !== WebSocket.OPEN) {
      session.cameras.delete(id);
      continue;
    }
    list.push({
      senderId: cam.senderId,
      deviceName: cam.deviceName,
      joinedAt: cam.joinedAt,
    });
  }
  return list;
}

export function getMotionTvSessionSnapshot(rawCode: string): {
  active: boolean;
  code: string;
  deviceName: string;
  camerasCount: number;
} | null {
  const code = String(rawCode || '').replace(/\D/g, '').slice(0, 4);
  if (code.length !== 4) return null;
  const session = tvSessionsByCode.get(code);
  if (!session || session.ws.readyState !== WebSocket.OPEN) return null;
  return {
    active: true,
    code: session.code,
    deviceName: session.deviceName,
    camerasCount: summarizeCameras(session).length,
  };
}

export function cleanupMotionCameraPeer(ws: WebSocket): void {
  const tvCode = tvCodeByWs.get(ws);
  if (tvCode) {
    tvCodeByWs.delete(ws);
    const session = tvSessionsByCode.get(tvCode);
    if (session && session.ws === ws) {
      for (const cam of session.cameras.values()) {
        camBindingByWs.delete(cam.ws);
        safeSend(cam.ws, {
          type: 'MOTION_TV_DISCONNECTED',
          payload: { code: tvCode },
        });
      }
      tvSessionsByCode.delete(tvCode);
    }
  }

  const camBind = camBindingByWs.get(ws);
  if (camBind) {
    camBindingByWs.delete(ws);
    const session = tvSessionsByCode.get(camBind.code);
    if (session) {
      session.cameras.delete(camBind.senderId);
      safeSend(session.ws, {
        type: 'MOTION_CAM_DISCONNECTED',
        payload: {
          code: camBind.code,
          senderId: camBind.senderId,
          cameras: summarizeCameras(session),
        },
      });
    }
  }
}

export const handleMotionCameraMessage: WsMessageHandler = (
  type,
  payload,
  ws,
  _ctx: RoomHubContext
) => {
  if (type === 'MOTION_TV_REGISTER') {
    const parsed = wsMotionTvRegisterSchema.safeParse(payload);
    if (!parsed.success) return true;
    const { code, deviceName } = parsed.data;

    const prevCode = tvCodeByWs.get(ws);
    if (prevCode && prevCode !== code) {
      const prevSession = tvSessionsByCode.get(prevCode);
      if (prevSession && prevSession.ws === ws) {
        for (const cam of prevSession.cameras.values()) {
          camBindingByWs.delete(cam.ws);
          safeSend(cam.ws, {
            type: 'MOTION_TV_DISCONNECTED',
            payload: { code: prevCode },
          });
        }
        tvSessionsByCode.delete(prevCode);
      }
    }

    const existing = tvSessionsByCode.get(code);
    const preservedCameras =
      existing && existing.ws === ws ? existing.cameras : new Map<string, MotionCamPeer>();

    if (existing && existing.ws !== ws && existing.ws.readyState === WebSocket.OPEN) {
      tvCodeByWs.delete(existing.ws);
    }

    const session: MotionTvSession = {
      code,
      ws,
      deviceName,
      registeredAt: Date.now(),
      cameras: preservedCameras,
    };
    tvSessionsByCode.set(code, session);
    tvCodeByWs.set(ws, code);

    safeSend(ws, {
      type: 'MOTION_TV_READY',
      payload: {
        code,
        deviceName,
        cameras: summarizeCameras(session),
      },
    });
    return true;
  }

  if (type === 'MOTION_CAM_JOIN') {
    const parsed = wsMotionCamJoinSchema.safeParse(payload);
    if (!parsed.success) {
      safeSend(ws, {
        type: 'MOTION_ERROR',
        payload: { error: 'Código inválido. Introduce los 4 dígitos de la TV.' },
      });
      return true;
    }

    const { code, senderId, deviceName } = parsed.data;
    const session = tvSessionsByCode.get(code);
    if (!session || session.ws.readyState !== WebSocket.OPEN) {
      safeSend(ws, {
        type: 'MOTION_ERROR',
        payload: {
          code,
          error: 'No encontramos ninguna pantalla Motion Arena activa con ese código.',
        },
      });
      return true;
    }

    const prevBind = camBindingByWs.get(ws);
    if (prevBind && (prevBind.code !== code || prevBind.senderId !== senderId)) {
      const oldSession = tvSessionsByCode.get(prevBind.code);
      if (oldSession) {
        oldSession.cameras.delete(prevBind.senderId);
        safeSend(oldSession.ws, {
          type: 'MOTION_CAM_DISCONNECTED',
          payload: {
            code: prevBind.code,
            senderId: prevBind.senderId,
            cameras: summarizeCameras(oldSession),
          },
        });
      }
    }

    const peer: MotionCamPeer = {
      ws,
      senderId,
      deviceName: deviceName || 'Cámara Móvil',
      joinedAt: Date.now(),
    };
    session.cameras.set(senderId, peer);
    camBindingByWs.set(ws, { code, senderId });

    safeSend(ws, {
      type: 'MOTION_CAM_JOINED',
      payload: {
        code,
        senderId,
        tvDeviceName: session.deviceName,
      },
    });

    safeSend(session.ws, {
      type: 'MOTION_CAM_CONNECTED',
      payload: {
        code,
        senderId,
        deviceName: peer.deviceName,
        cameras: summarizeCameras(session),
      },
    });
    return true;
  }

  if (type === 'MOTION_CAM_LEAVE') {
    const parsed = wsMotionCamLeaveSchema.safeParse(payload);
    const bind = camBindingByWs.get(ws);
    const code = parsed.success ? parsed.data.code : bind?.code;
    const senderId = parsed.success ? parsed.data.senderId || bind?.senderId : bind?.senderId;
    if (bind) camBindingByWs.delete(ws);
    if (code && senderId) {
      const session = tvSessionsByCode.get(code);
      if (session) {
        session.cameras.delete(senderId);
        safeSend(session.ws, {
          type: 'MOTION_CAM_DISCONNECTED',
          payload: {
            code,
            senderId,
            cameras: summarizeCameras(session),
          },
        });
      }
    }
    return true;
  }

  if (type === 'MOTION_SIGNAL') {
    const parsed = wsMotionSignalSchema.safeParse(payload);
    if (!parsed.success) return true;
    const { code, senderId, signalType, sdp, candidate } = parsed.data;
    const session = tvSessionsByCode.get(code);
    if (!session || session.ws.readyState !== WebSocket.OPEN) return true;

    if (session.ws === ws) {
      const targetCam = session.cameras.get(senderId);
      if (targetCam) {
        safeSend(targetCam.ws, {
          type: 'MOTION_SIGNAL',
          payload: { code, senderId, from: 'tv', signalType, sdp, candidate },
        });
      }
    } else {
      const bound = camBindingByWs.get(ws);
      if (!bound || bound.code !== code || bound.senderId !== senderId) return true;
      safeSend(session.ws, {
        type: 'MOTION_SIGNAL',
        payload: { code, senderId, from: 'camera', signalType, sdp, candidate },
      });
    }
    return true;
  }

  if (type === 'MOTION_VIDEO_FRAME') {
    const parsed = wsMotionVideoFrameSchema.safeParse(payload);
    if (!parsed.success) return true;
    const { code, senderId, frameData, width, height, seq } = parsed.data;
    const session = tvSessionsByCode.get(code);
    if (!session || session.ws.readyState !== WebSocket.OPEN) return true;
    const bound = camBindingByWs.get(ws);
    if (!bound || bound.code !== code || bound.senderId !== senderId) return true;

    safeSend(session.ws, {
      type: 'MOTION_VIDEO_FRAME',
      payload: { code, senderId, frameData, width, height, seq },
    });
    return true;
  }

  if (type === 'MOTION_TRACK_FRAME') {
    const parsed = wsMotionTrackFrameSchema.safeParse(payload);
    if (!parsed.success) return true;
    const { code, senderId, frame } = parsed.data;
    const session = tvSessionsByCode.get(code);
    if (!session || session.ws.readyState !== WebSocket.OPEN) return true;
    const bound = camBindingByWs.get(ws);
    if (!bound || bound.code !== code || bound.senderId !== senderId) return true;

    safeSend(session.ws, {
      type: 'MOTION_TRACK_FRAME',
      payload: { code, senderId, frame },
    });
    return true;
  }

  if (type === 'MOTION_TV_COMMAND') {
    const parsed = wsMotionTvCommandSchema.safeParse(payload);
    if (!parsed.success) return true;
    const { code, senderId, cmd, value } = parsed.data;
    const session = tvSessionsByCode.get(code);
    if (!session || session.ws.readyState !== WebSocket.OPEN) return true;

    if (session.ws === ws) {
      if (senderId) {
        const targetCam = session.cameras.get(senderId);
        if (targetCam) {
          safeSend(targetCam.ws, {
            type: 'MOTION_TV_COMMAND',
            payload: { code, from: 'tv', cmd, value },
          });
        }
      } else {
        for (const cam of session.cameras.values()) {
          safeSend(cam.ws, {
            type: 'MOTION_TV_COMMAND',
            payload: { code, from: 'tv', cmd, value },
          });
        }
      }
    } else {
      const bound = camBindingByWs.get(ws);
      if (!bound || bound.code !== code) return true;
      safeSend(session.ws, {
        type: 'MOTION_TV_COMMAND',
        payload: { code, senderId: bound.senderId, from: 'camera', cmd, value },
      });
    }
    return true;
  }

  return false;
};
