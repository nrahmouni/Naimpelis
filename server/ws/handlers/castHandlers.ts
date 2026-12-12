import { WebSocket } from 'ws';
import {
  wsCastFrameChunkSchema,
  wsCastMediaEventSchema,
  wsCastPlaybackStatusSchema,
  wsCastRegisterSchema,
  wsCastSenderJoinSchema,
  wsCastSenderLeaveSchema,
  wsCastSignalSchema,
  wsCastToggleSchema,
  wsSecondScreenCommandSchema,
} from '../wsSchemas.ts';
import type { RoomHubContext, WsMessageHandler } from './types.ts';

interface CastSenderPeer {
  ws: WebSocket;
  senderId: string;
  senderName: string;
  browserInfo: string;
  joinedAt: number;
}

interface CastReceiverSession {
  code: string;
  ws: WebSocket;
  deviceName: string;
  platform: string;
  enabled: boolean;
  supportsWebRtc: boolean;
  registeredAt: number;
  senders: Map<string, CastSenderPeer>;
}

const receiversByCode = new Map<string, CastReceiverSession>();
const receiverCodeByWs = new Map<WebSocket, string>();
const senderBindingByWs = new Map<WebSocket, { code: string; senderId: string }>();

function safeSend(ws: WebSocket | null | undefined, data: unknown): boolean {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  try {
    ws.send(JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function getCastReceiverSnapshot(rawCode: string): {
  active: boolean;
  enabled: boolean;
  deviceName: string;
  platform: string;
  supportsWebRtc: boolean;
  sendersCount: number;
} | null {
  const code = String(rawCode || '').replace(/\D/g, '').slice(0, 4);
  if (code.length !== 4) return null;
  const session = receiversByCode.get(code);
  if (!session || session.ws.readyState !== WebSocket.OPEN) {
    return null;
  }
  return {
    active: true,
    enabled: session.enabled,
    deviceName: session.deviceName,
    platform: session.platform,
    supportsWebRtc: session.supportsWebRtc,
    sendersCount: session.senders.size,
  };
}

function summarizeSenders(session: CastReceiverSession) {
  const list: Array<{ senderId: string; senderName: string; browserInfo: string; joinedAt: number }> = [];
  for (const [id, s] of session.senders.entries()) {
    if (s.ws.readyState !== WebSocket.OPEN) {
      session.senders.delete(id);
      continue;
    }
    list.push({
      senderId: s.senderId,
      senderName: s.senderName,
      browserInfo: s.browserInfo,
      joinedAt: s.joinedAt,
    });
  }
  return list;
}

export function cleanupCastPeer(ws: WebSocket): void {
  const recCode = receiverCodeByWs.get(ws);
  if (recCode) {
    receiverCodeByWs.delete(ws);
    const session = receiversByCode.get(recCode);
    if (session && session.ws === ws) {
      for (const sender of session.senders.values()) {
        senderBindingByWs.delete(sender.ws);
        safeSend(sender.ws, {
          type: 'CAST_RECEIVER_DISCONNECTED',
          payload: { code: recCode },
        });
      }
      receiversByCode.delete(recCode);
    }
  }

  const senderBind = senderBindingByWs.get(ws);
  if (senderBind) {
    senderBindingByWs.delete(ws);
    const session = receiversByCode.get(senderBind.code);
    if (session) {
      session.senders.delete(senderBind.senderId);
      const senders = summarizeSenders(session);
      safeSend(session.ws, {
        type: 'CAST_SENDER_DISCONNECTED',
        payload: {
          code: senderBind.code,
          senderId: senderBind.senderId,
          senders,
        },
      });
    }
  }
}

export const handleCastMessage: WsMessageHandler = (
  type,
  payload,
  ws,
  _ctx: RoomHubContext
) => {
  if (type === 'CAST_REGISTER_RECEIVER') {
    const parsed = wsCastRegisterSchema.safeParse(payload);
    if (!parsed.success) return true;
    const { code, deviceName, platform, enabled, supportsWebRtc } = parsed.data;

    const prevCode = receiverCodeByWs.get(ws);
    if (prevCode && prevCode !== code) {
      const prevSession = receiversByCode.get(prevCode);
      if (prevSession && prevSession.ws === ws) {
        for (const sender of prevSession.senders.values()) {
          senderBindingByWs.delete(sender.ws);
          safeSend(sender.ws, {
            type: 'CAST_RECEIVER_DISCONNECTED',
            payload: { code: prevCode },
          });
        }
        receiversByCode.delete(prevCode);
      }
    }

    const existing = receiversByCode.get(code);
    const preservedSenders =
      existing && existing.ws === ws ? existing.senders : new Map<string, CastSenderPeer>();

    if (existing && existing.ws !== ws && existing.ws.readyState === WebSocket.OPEN) {
      receiverCodeByWs.delete(existing.ws);
    }

    const session: CastReceiverSession = {
      code,
      ws,
      deviceName,
      platform,
      enabled,
      supportsWebRtc,
      registeredAt: Date.now(),
      senders: preservedSenders,
    };
    receiversByCode.set(code, session);
    receiverCodeByWs.set(ws, code);

    safeSend(ws, {
      type: 'CAST_RECEIVER_READY',
      payload: {
        code,
        deviceName,
        enabled,
        senders: summarizeSenders(session),
      },
    });
    return true;
  }

  if (type === 'CAST_RECEIVER_TOGGLE') {
    const parsed = wsCastToggleSchema.safeParse(payload);
    if (!parsed.success) return true;
    const session = receiversByCode.get(parsed.data.code);
    if (!session || session.ws !== ws) return true;

    session.enabled = parsed.data.enabled;
    if (!session.enabled) {
      for (const sender of session.senders.values()) {
        safeSend(sender.ws, {
          type: 'CAST_ERROR',
          payload: {
            code: session.code,
            error: 'El receptor AirCast se ha pausado en el televisor.',
            pausedByTv: true,
          },
        });
      }
    }
    safeSend(ws, {
      type: 'CAST_RECEIVER_READY',
      payload: {
        code: session.code,
        deviceName: session.deviceName,
        enabled: session.enabled,
        senders: summarizeSenders(session),
      },
    });
    return true;
  }

  if (type === 'CAST_SENDER_JOIN') {
    const parsed = wsCastSenderJoinSchema.safeParse(payload);
    if (!parsed.success) {
      safeSend(ws, {
        type: 'CAST_ERROR',
        payload: { error: 'Código de televisor inválido (4 dígitos).' },
      });
      return true;
    }

    const { code, senderId, senderName, browserInfo } = parsed.data;
    const session = receiversByCode.get(code);
    if (!session || session.ws.readyState !== WebSocket.OPEN) {
      safeSend(ws, {
        type: 'CAST_ERROR',
        payload: {
          code,
          error: 'No encontramos una TV activa con ese código. Abre RiffanTV en la tele y comprueba los 4 dígitos.',
        },
      });
      return true;
    }
    if (!session.enabled) {
      safeSend(ws, {
        type: 'CAST_ERROR',
        payload: {
          code,
          error: 'El receptor está pausado en este momento en la TV.',
        },
      });
      return true;
    }

    // Leave any previous binding cleanly
    const prevBind = senderBindingByWs.get(ws);
    if (prevBind && (prevBind.code !== code || prevBind.senderId !== senderId)) {
      const oldSession = receiversByCode.get(prevBind.code);
      if (oldSession) {
        oldSession.senders.delete(prevBind.senderId);
        safeSend(oldSession.ws, {
          type: 'CAST_SENDER_DISCONNECTED',
          payload: {
            code: prevBind.code,
            senderId: prevBind.senderId,
            senders: summarizeSenders(oldSession),
          },
        });
      }
    }

    const peer: CastSenderPeer = {
      ws,
      senderId,
      senderName: senderName || 'Navegador',
      browserInfo: browserInfo || '',
      joinedAt: Date.now(),
    };
    session.senders.set(senderId, peer);
    senderBindingByWs.set(ws, { code, senderId });

    safeSend(ws, {
      type: 'CAST_SESSION_READY',
      payload: {
        code,
        senderId,
        deviceName: session.deviceName,
        platform: session.platform,
        supportsWebRtc: session.supportsWebRtc,
      },
    });

    safeSend(session.ws, {
      type: 'CAST_SENDER_CONNECTED',
      payload: {
        code,
        senderId,
        senderName: peer.senderName,
        browserInfo: peer.browserInfo,
        senders: summarizeSenders(session),
      },
    });
    return true;
  }

  if (type === 'CAST_SENDER_LEAVE') {
    const parsed = wsCastSenderLeaveSchema.safeParse(payload);
    const senderBind = senderBindingByWs.get(ws);
    const code = parsed.success ? parsed.data.code : senderBind?.code;
    const senderId = parsed.success ? parsed.data.senderId || senderBind?.senderId : senderBind?.senderId;
    if (senderBind) senderBindingByWs.delete(ws);
    if (code && senderId) {
      const session = receiversByCode.get(code);
      if (session) {
        session.senders.delete(senderId);
        safeSend(session.ws, {
          type: 'CAST_SENDER_DISCONNECTED',
          payload: {
            code,
            senderId,
            senders: summarizeSenders(session),
          },
        });
      }
    }
    return true;
  }

  if (type === 'CAST_SIGNAL') {
    const parsed = wsCastSignalSchema.safeParse(payload);
    if (!parsed.success) return true;
    const { code, senderId, signalType, sdp, candidate } = parsed.data;
    const session = receiversByCode.get(code);
    if (!session || session.ws.readyState !== WebSocket.OPEN) return true;

    if (session.ws === ws) {
      // TV receiver -> specific browser sender
      const targetSender = session.senders.get(senderId);
      if (targetSender) {
        safeSend(targetSender.ws, {
          type: 'CAST_SIGNAL',
          payload: { code, senderId, from: 'receiver', signalType, sdp, candidate },
        });
      }
    } else {
      // Browser sender -> TV receiver
      const bound = senderBindingByWs.get(ws);
      if (!bound || bound.code !== code || bound.senderId !== senderId) return true;
      safeSend(session.ws, {
        type: 'CAST_SIGNAL',
        payload: { code, senderId, from: 'sender', signalType, sdp, candidate },
      });
    }
    return true;
  }

  if (type === 'CAST_MEDIA_EVENT') {
    const parsed = wsCastMediaEventSchema.safeParse(payload);
    if (!parsed.success) return true;
    const data = parsed.data;
    const session = receiversByCode.get(data.code);
    if (!session || session.ws.readyState !== WebSocket.OPEN) {
      safeSend(ws, {
        type: 'CAST_ERROR',
        payload: { code: data.code, error: 'El televisor se ha desconectado.' },
      });
      return true;
    }
    if (!session.enabled) {
      safeSend(ws, {
        type: 'CAST_ERROR',
        payload: { code: data.code, error: 'El receptor está pausado en la TV.' },
      });
      return true;
    }
    const bound = senderBindingByWs.get(ws);
    if (!bound || bound.code !== data.code) return true;

    const senderPeer = session.senders.get(bound.senderId);
    safeSend(session.ws, {
      type: 'CAST_MEDIA_EVENT',
      payload: {
        ...data,
        senderId: bound.senderId,
        senderName: data.senderName || senderPeer?.senderName || 'Navegador',
      },
    });
    return true;
  }

  if (type === 'CAST_FRAME_CHUNK') {
    const parsed = wsCastFrameChunkSchema.safeParse(payload);
    if (!parsed.success) return true;
    const { code, senderId, frameData, width, height, seq } = parsed.data;
    const session = receiversByCode.get(code);
    if (!session || !session.enabled || session.ws.readyState !== WebSocket.OPEN) return true;
    const bound = senderBindingByWs.get(ws);
    if (!bound || bound.code !== code || bound.senderId !== senderId) return true;

    safeSend(session.ws, {
      type: 'CAST_FRAME_CHUNK',
      payload: { code, senderId, frameData, width, height, seq },
    });
    return true;
  }

  if (type === 'CAST_PLAYBACK_STATUS') {
    const parsed = wsCastPlaybackStatusSchema.safeParse(payload);
    if (!parsed.success) return true;
    const session = receiversByCode.get(parsed.data.code);
    if (!session || session.ws !== ws) return true;

    if (parsed.data.senderId) {
      const targetSender = session.senders.get(parsed.data.senderId);
      if (targetSender) {
        safeSend(targetSender.ws, {
          type: 'CAST_PLAYBACK_STATUS',
          payload: parsed.data,
        });
      }
      return true;
    }

    for (const sender of session.senders.values()) {
      safeSend(sender.ws, {
        type: 'CAST_PLAYBACK_STATUS',
        payload: parsed.data,
      });
    }
    return true;
  }

  if (type === 'SECOND_SCREEN_COMMAND') {
    const parsed = wsSecondScreenCommandSchema.safeParse(payload);
    if (!parsed.success) {
      safeSend(ws, {
        type: 'CAST_ERROR',
        payload: { error: 'Comando Second-Screen inválido.' },
      });
      return true;
    }
    const data = parsed.data;
    const session = receiversByCode.get(data.code);
    if (!session || session.ws.readyState !== WebSocket.OPEN) {
      safeSend(ws, {
        type: 'CAST_ERROR',
        payload: { code: data.code, error: 'El televisor no está conectado.' },
      });
      return true;
    }
    if (!session.enabled) {
      safeSend(ws, {
        type: 'CAST_ERROR',
        payload: { code: data.code, error: 'El receptor está pausado en la TV.' },
      });
      return true;
    }
    const bound = senderBindingByWs.get(ws);
    if (!bound || bound.code !== data.code) {
      safeSend(ws, {
        type: 'CAST_ERROR',
        payload: { code: data.code, error: 'Empareja primero tu dispositivo con el código de 4 dígitos.' },
      });
      return true;
    }

    const senderPeer = session.senders.get(bound.senderId);
    const enrichedPayload = {
      ...data,
      senderId: bound.senderId,
      senderName: senderPeer?.senderName || 'Mando Móvil',
      ts: Date.now(),
    };

    safeSend(session.ws, {
      type: 'SECOND_SCREEN_COMMAND',
      payload: enrichedPayload,
    });
    safeSend(ws, {
      type: 'SECOND_SCREEN_ACK',
      payload: {
        ok: true,
        code: data.code,
        command: data.command,
        ts: enrichedPayload.ts,
      },
    });
    return true;
  }

  return false;
};
