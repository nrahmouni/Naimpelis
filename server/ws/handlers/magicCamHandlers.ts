import { WebSocket } from 'ws';
import type { WsMessageHandler } from './types.ts';

const camHostByCode = new Map<string, WebSocket>();
const camCodeByWs = new Map<WebSocket, string>();
const camViewersByCode = new Map<string, Set<WebSocket>>();

export function cleanupMagicCamPeer(ws: WebSocket): void {
  const hostCode = camCodeByWs.get(ws);
  if (hostCode) {
    camCodeByWs.delete(ws);
    if (camHostByCode.get(hostCode) === ws) {
      camHostByCode.delete(hostCode);
      camViewersByCode.delete(hostCode);
    }
  }
  for (const viewers of camViewersByCode.values()) {
    viewers.delete(ws);
  }
}

export const handleMagicCamMessage: WsMessageHandler = (type, payload, ws, _ctx) => {
  if (!type.startsWith('CAM_PARTY_')) return false;
  const code = String(payload?.code || camCodeByWs.get(ws) || '').trim();
  if (!code) return true;

  if (type === 'CAM_PARTY_HOST') {
    camHostByCode.set(code, ws);
    camCodeByWs.set(ws, code);
    return true;
  }

  if (type === 'CAM_PARTY_JOIN') {
    let viewers = camViewersByCode.get(code);
    if (!viewers) {
      viewers = new Set();
      camViewersByCode.set(code, viewers);
    }
    viewers.add(ws);
    return true;
  }

  if (type === 'CAM_PARTY_LEAVE') {
    cleanupMagicCamPeer(ws);
    return true;
  }

  if (type === 'CAM_PARTY_FRAME') {
    const viewers = camViewersByCode.get(code);
    if (viewers) {
      const msg = JSON.stringify({ type, payload });
      for (const vWs of viewers) {
        if (vWs.readyState === WebSocket.OPEN) vWs.send(msg);
      }
    }
    return true;
  }

  if (type === 'CAM_PARTY_CMD') {
    const hostWs = camHostByCode.get(code);
    if (hostWs && hostWs.readyState === WebSocket.OPEN) {
      hostWs.send(JSON.stringify({ type, payload }));
    }
    return true;
  }

  return true;
};
