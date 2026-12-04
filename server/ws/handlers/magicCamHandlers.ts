import { WebSocket } from 'ws';
import type { RoomHubContext, WsMessageHandler } from './types.ts';

export interface CamPartyPeer {
  peerId: string;
  role: 'camera' | 'controller';
  name: string;
  joinedAt: number;
  lastSeenAt: number;
  ws?: WebSocket;
}

export interface CamPartyCmdItem {
  seq: number;
  from: 'tv' | 'phone';
  cmd: Record<string, unknown>;
}

export interface CamPartyFrameSnapshot {
  seq: number;
  peerId: string;
  frameData: string;
  w: number;
  h: number;
  facing: 'user' | 'environment';
  faces: Array<{ x: number; y: number; w: number; h: number }>;
  motion: number[];
  updatedAt: number;
}

interface CamPartySession {
  code: string;
  tvWs?: WebSocket;
  createdAt: number;
  updatedAt: number;
  peers: Map<string, CamPartyPeer>;
  latestFrame: CamPartyFrameSnapshot | null;
  cmdSeq: number;
  cmdsForTv: CamPartyCmdItem[];
  cmdsForPhone: CamPartyCmdItem[];
}

const sessionsByCode = new Map<string, CamPartySession>();
const tvCodeByWs = new Map<WebSocket, string>();
const peerBindingByWs = new Map<WebSocket, { code: string; peerId: string }>();

const SESSION_TTL_MS = 45 * 60 * 1000;

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [code, s] of sessionsByCode.entries()) {
    const tvAlive = s.tvWs && s.tvWs.readyState === WebSocket.OPEN;
    if (!tvAlive && now - s.updatedAt > SESSION_TTL_MS) {
      sessionsByCode.delete(code);
    }
  }
}

function safeSend(ws: WebSocket | null | undefined, msg: unknown): boolean {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  try {
    ws.send(JSON.stringify(msg));
    return true;
  } catch {
    return false;
  }
}

export function normalizeCamPartyCode(raw: unknown): string {
  return String(raw || '').replace(/\D/g, '').slice(0, 4);
}

function generateUniqueCode(): string {
  pruneExpiredSessions();
  for (let i = 0; i < 60; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!sessionsByCode.has(code)) return code;
  }
  return String(1000 + Math.floor(Math.random() * 9000));
}

function summarizePeers(session: CamPartySession) {
  const now = Date.now();
  const out: Array<{ peerId: string; role: string; name: string }> = [];
  for (const [id, p] of session.peers.entries()) {
    if (p.ws && p.ws.readyState !== WebSocket.OPEN) {
      session.peers.delete(id);
      continue;
    }
    if (!p.ws && now - p.lastSeenAt > 45_000) {
      session.peers.delete(id);
      continue;
    }
    out.push({ peerId: p.peerId, role: p.role, name: p.name });
  }
  return out;
}

function getOrCreateSession(requestedCode?: string, tvWs?: WebSocket): CamPartySession {
  pruneExpiredSessions();
  const reqCode = normalizeCamPartyCode(requestedCode);
  let session = reqCode.length === 4 ? sessionsByCode.get(reqCode) : undefined;
  if (session) {
    if (tvWs) {
      session.tvWs = tvWs;
      tvCodeByWs.set(tvWs, session.code);
    }
    session.updatedAt = Date.now();
    return session;
  }
  const code = reqCode.length === 4 ? reqCode : generateUniqueCode();
  session = {
    code,
    tvWs,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    peers: new Map(),
    latestFrame: null,
    cmdSeq: 0,
    cmdsForTv: [],
    cmdsForPhone: [],
  };
  sessionsByCode.set(code, session);
  if (tvWs) tvCodeByWs.set(tvWs, code);
  return session;
}

/* ------------------------------------------------------------------------- */
/* HTTP-COMPATIBLE API HELPERS (Instant code & QR + HTTP relay fallback)     */
/* ------------------------------------------------------------------------- */

export function hostMagicCamSessionHttp(requestedCode?: string): { code: string } {
  const session = getOrCreateSession(requestedCode);
  return { code: session.code };
}

export function joinMagicCamSessionHttp(opts: {
  code: string;
  peerId?: string;
  role?: string;
  name?: string;
}): { ok: true; code: string; peerId: string; role: 'camera' | 'controller' } | { ok: false; error: string } {
  const code = normalizeCamPartyCode(opts.code);
  let session = code.length === 4 ? sessionsByCode.get(code) : undefined;
  if (!session && code.length === 4) {
    // Allow direct join even if TV is polling by code
    session = getOrCreateSession(code);
  }
  if (!session) {
    return { ok: false, error: 'Escribe el código de 4 dígitos que aparece en la TV.' };
  }
  const peerId = String(
    opts.peerId || `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  ).slice(0, 48);
  const role = opts.role === 'controller' ? 'controller' : 'camera';
  const name = String(opts.name || 'Móvil').trim().slice(0, 28) || 'Móvil';
  const now = Date.now();
  session.peers.set(peerId, { peerId, role, name, joinedAt: now, lastSeenAt: now });
  session.updatedAt = now;

  if (session.tvWs && session.tvWs.readyState === WebSocket.OPEN) {
    const peers = summarizePeers(session);
    safeSend(session.tvWs, { type: 'CAM_PARTY_PEERS', payload: { code: session.code, peers } });
    safeSend(session.tvWs, { type: 'CAM_PARTY_PEER_JOINED', payload: { code: session.code, peerId, role, name, peers } });
  }

  return { ok: true, code: session.code, peerId, role };
}

export function pushMagicCamFrameHttp(opts: {
  code: string;
  peerId?: string;
  frameData: string;
  w?: number;
  h?: number;
  facing?: string;
  faces?: unknown[];
  motion?: unknown[];
  seq?: number;
}): boolean {
  const code = normalizeCamPartyCode(opts.code);
  const session = sessionsByCode.get(code);
  if (!session) return false;
  if (!opts.frameData || opts.frameData.length < 32 || opts.frameData.length > 350_000) return false;
  const now = Date.now();
  const peerId = String(opts.peerId || 'http-cam').slice(0, 48);
  const existingPeer = session.peers.get(peerId);
  if (existingPeer) {
    existingPeer.lastSeenAt = now;
  } else {
    session.peers.set(peerId, { peerId, role: 'camera', name: 'Móvil', joinedAt: now, lastSeenAt: now });
  }
  const snap: CamPartyFrameSnapshot = {
    seq: Number(opts.seq || (session.latestFrame ? session.latestFrame.seq + 1 : 1)),
    peerId,
    frameData: opts.frameData,
    w: Number(opts.w || 640),
    h: Number(opts.h || 360),
    facing: opts.facing === 'user' ? 'user' : 'environment',
    faces: Array.isArray(opts.faces) ? (opts.faces.slice(0, 6) as Array<{ x: number; y: number; w: number; h: number }>) : [],
    motion: Array.isArray(opts.motion) ? opts.motion.slice(0, 96).map((n) => Number(n) || 0) : [],
    updatedAt: now,
  };
  session.latestFrame = snap;
  session.updatedAt = now;

  if (session.tvWs && session.tvWs.readyState === WebSocket.OPEN) {
    safeSend(session.tvWs, { type: 'CAM_PARTY_FRAME', payload: snap });
  }
  return true;
}

export function pushMagicCamCmdHttp(opts: {
  code: string;
  from: 'tv' | 'phone';
  cmd: Record<string, unknown>;
}): boolean {
  const code = normalizeCamPartyCode(opts.code);
  const session = sessionsByCode.get(code);
  if (!session) return false;
  const now = Date.now();
  session.updatedAt = now;
  const item: CamPartyCmdItem = { seq: ++session.cmdSeq, from: opts.from, cmd: opts.cmd };
  if (opts.from === 'phone') {
    session.cmdsForTv.push(item);
    if (session.cmdsForTv.length > 80) session.cmdsForTv.splice(0, 30);
    if (session.tvWs && session.tvWs.readyState === WebSocket.OPEN) {
      safeSend(session.tvWs, { type: 'CAM_PARTY_CMD', payload: { from: 'phone', ...opts.cmd } });
    }
  } else {
    session.cmdsForPhone.push(item);
    if (session.cmdsForPhone.length > 40) session.cmdsForPhone.splice(0, 15);
    for (const p of session.peers.values()) {
      safeSend(p.ws, { type: 'CAM_PARTY_CMD', payload: { from: 'tv', ...opts.cmd } });
    }
  }
  return true;
}

export function pollMagicCamTvHttp(rawCode: string, sinceFrameSeq = 0, sinceCmdSeq = 0) {
  const code = normalizeCamPartyCode(rawCode);
  const session = sessionsByCode.get(code);
  if (!session) return null;
  session.updatedAt = Date.now();
  const peers = summarizePeers(session);
  const frame =
    session.latestFrame && session.latestFrame.seq > sinceFrameSeq ? session.latestFrame : null;
  const cmds = session.cmdsForTv.filter((c) => c.seq > sinceCmdSeq);
  return {
    active: true,
    code: session.code,
    peers,
    peersCount: peers.length,
    frame,
    cmds,
    latestCmdSeq: session.cmdSeq,
  };
}

export function pollMagicCamPhoneHttp(rawCode: string, sinceCmdSeq = 0) {
  const code = normalizeCamPartyCode(rawCode);
  const session = sessionsByCode.get(code);
  if (!session) return null;
  const cmds = session.cmdsForPhone.filter((c) => c.seq > sinceCmdSeq);
  return {
    active: true,
    code: session.code,
    cmds,
    latestCmdSeq: session.cmdSeq,
  };
}

export function getMagicCamSessionStatus(rawCode: string) {
  const code = normalizeCamPartyCode(rawCode);
  if (code.length !== 4) return null;
  const session = sessionsByCode.get(code);
  if (!session) return null;
  return {
    active: true,
    code: session.code,
    peersCount: summarizePeers(session).length,
  };
}

export function cleanupMagicCamPeer(ws: WebSocket): void {
  const tvCode = tvCodeByWs.get(ws);
  if (tvCode) {
    tvCodeByWs.delete(ws);
    const session = sessionsByCode.get(tvCode);
    if (session && session.tvWs === ws) {
      session.tvWs = undefined;
    }
  }
  const bound = peerBindingByWs.get(ws);
  if (bound) {
    peerBindingByWs.delete(ws);
    const session = sessionsByCode.get(bound.code);
    if (session) {
      session.peers.delete(bound.peerId);
      const peers = summarizePeers(session);
      safeSend(session.tvWs, {
        type: 'CAM_PARTY_PEERS',
        payload: { code: session.code, peers },
      });
    }
  }
}

export const handleMagicCamMessage: WsMessageHandler = (
  type: string,
  payload: unknown,
  ws: WebSocket,
  _ctx: RoomHubContext
): boolean => {
  if (!type.startsWith('CAM_PARTY_')) return false;
  const data = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;

  if (type === 'CAM_PARTY_HOST') {
    const prevTvCode = tvCodeByWs.get(ws);
    if (prevTvCode) tvCodeByWs.delete(ws);
    const session = getOrCreateSession(typeof data.code === 'string' ? data.code : undefined, ws);
    safeSend(ws, {
      type: 'CAM_PARTY_HOSTED',
      payload: { code: session.code, peers: summarizePeers(session) },
    });
    return true;
  }

  if (type === 'CAM_PARTY_JOIN') {
    const code = normalizeCamPartyCode(data.code);
    let session = code.length === 4 ? sessionsByCode.get(code) : undefined;
    if (!session && code.length === 4) {
      // Create session if TV hosted via HTTP or is about to poll
      session = getOrCreateSession(code);
    }
    if (!session) {
      safeSend(ws, {
        type: 'CAM_PARTY_ERROR',
        payload: { error: 'Código no encontrado. Abre Magic Cam Party en tu TV primero.' },
      });
      return true;
    }
    cleanupMagicCamPeer(ws);
    const peerId = String(
      data.peerId || `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
    ).slice(0, 48);
    const role = data.role === 'controller' ? 'controller' : 'camera';
    const name = String(data.name || 'Móvil').trim().slice(0, 28) || 'Móvil';
    const now = Date.now();
    session.peers.set(peerId, { ws, peerId, role, name, joinedAt: now, lastSeenAt: now });
    session.updatedAt = now;
    peerBindingByWs.set(ws, { code: session.code, peerId });

    safeSend(ws, {
      type: 'CAM_PARTY_JOINED',
      payload: { code: session.code, peerId, role },
    });
    const peers = summarizePeers(session);
    safeSend(session.tvWs, {
      type: 'CAM_PARTY_PEERS',
      payload: { code: session.code, peers },
    });
    safeSend(session.tvWs, {
      type: 'CAM_PARTY_PEER_JOINED',
      payload: { code: session.code, peerId, role, name, peers },
    });
    return true;
  }

  if (type === 'CAM_PARTY_FRAME') {
    const bound = peerBindingByWs.get(ws);
    if (!bound) return true;
    const session = sessionsByCode.get(bound.code);
    if (!session) return true;
    const frameData = typeof data.frameData === 'string' ? data.frameData : '';
    if (frameData.length < 32 || frameData.length > 350_000) return true;
    const snap: CamPartyFrameSnapshot = {
      seq: Number(data.seq || 0),
      peerId: bound.peerId,
      frameData,
      w: Number(data.w || 640),
      h: Number(data.h || 360),
      facing: data.facing === 'user' ? 'user' : 'environment',
      faces: Array.isArray(data.faces) ? (data.faces.slice(0, 6) as Array<{ x: number; y: number; w: number; h: number }>) : [],
      motion: Array.isArray(data.motion) ? data.motion.slice(0, 96).map((n) => Number(n) || 0) : [],
      updatedAt: Date.now(),
    };
    session.latestFrame = snap;
    session.updatedAt = snap.updatedAt;
    if (session.tvWs && session.tvWs.readyState === WebSocket.OPEN) {
      safeSend(session.tvWs, { type: 'CAM_PARTY_FRAME', payload: snap });
    }
    return true;
  }

  if (type === 'CAM_PARTY_CMD') {
    const tvCode = tvCodeByWs.get(ws) || normalizeCamPartyCode(data.code);
    const bound = peerBindingByWs.get(ws);
    if (bound) {
      const session = sessionsByCode.get(bound.code);
      if (!session) return true;
      const cmdPayload = (data.cmd && typeof data.cmd === 'object' ? data.cmd : data) as Record<string, unknown>;
      session.cmdsForTv.push({ seq: ++session.cmdSeq, from: 'phone', cmd: cmdPayload });
      if (session.cmdsForTv.length > 80) session.cmdsForTv.splice(0, 30);
      safeSend(session.tvWs, {
        type: 'CAM_PARTY_CMD',
        payload: { from: 'phone', peerId: bound.peerId, ...cmdPayload },
      });
      return true;
    }
    if (tvCode) {
      const session = sessionsByCode.get(tvCode);
      if (!session) return true;
      const cmdPayload = (data.cmd && typeof data.cmd === 'object' ? data.cmd : data) as Record<string, unknown>;
      session.cmdsForPhone.push({ seq: ++session.cmdSeq, from: 'tv', cmd: cmdPayload });
      if (session.cmdsForPhone.length > 40) session.cmdsForPhone.splice(0, 15);
      for (const peer of session.peers.values()) {
        safeSend(peer.ws, { type: 'CAM_PARTY_CMD', payload: { from: 'tv', ...cmdPayload } });
      }
      return true;
    }
    return true;
  }

  if (type === 'CAM_PARTY_LEAVE') {
    cleanupMagicCamPeer(ws);
    return true;
  }

  return false;
};
