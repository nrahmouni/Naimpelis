import type express from 'express';
import {
  isDistributedStoreEnabled,
  loadDistributedKey,
  saveDistributedKey,
} from '../services/distributedStore.ts';
import { canUserControlRoom } from '../services/roomSync.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import { isAnyBelixConnected } from '../services/belix/belixXtreamClient.ts';
import type { TvPairingSession } from './roomHubHelpers.ts';
import type { RoomHubContext } from './handlers/types.ts';

const tvClaimAttemptsByIp = new LruTtlCache<string, { count: number; resetAt: number }>(500, 120_000);
const ROOM_ID_RE = /^[a-z0-9_-]{2,48}$/;
const MAX_ACTIVE_ROOMS = 500;
const MAX_TV_PARTICIPANTS_PER_ROOM = 12;
const TV_HEARTBEAT_STALE_MS = 12_000;
const MAX_TV_REMOTE_COMMAND_LENGTH = 2048;

const ALLOWED_TV_REMOTE_COMMANDS = new Set([
  'vol_up',
  'vol_down',
  'toggle_mute',
  'toggle_fullscreen',
  'toggle_aspect',
  'toggle_hud',
  'reload_tv',
  'toggle_ambilight',
  'cycle_subtitles',
  'cycle_audio',
  'disconnect_tv',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
  'dpad_ok',
  'dpad_back',
  'toggle_play',
  'cycle_hdr',
]);

function isValidTvRemoteCommand(command: string): boolean {
  if (!command || command.length > MAX_TV_REMOTE_COMMAND_LENGTH || /[\r\n\0]/.test(command)) {
    return false;
  }
  if (ALLOWED_TV_REMOTE_COMMANDS.has(command)) {
    return true;
  }
  if (command.startsWith('play_url:')) {
    const rawUrl = command.slice('play_url:'.length).split('|')[0]?.trim() || '';
    return /^(?:https?:\/\/|\/)/i.test(rawUrl) && rawUrl.length <= 1800;
  }
  return false;
}

export function registerRoomHttpRoutes(app: express.Express, ctx: RoomHubContext): void {
  const {
    rooms,
    tvPairingSessions,
    tvHttpHeartbeats,
    tvAuthTokens,
    generateTvPairingCode,
    getOrCreateRoom,
    hydrateRoomFromDistributedIfMissing,
    serializeRoomForClient,
    broadcastToRoom,
    claimTvPairingCodeCore,
  } = ctx;

  // SMART TV (SAMSUNG TIZEN / LG WEBOS / ANDROID TV) HTTP PAIRING & SYNC FALLBACK
  app.post('/api/tv/register', (req, res) => {
    const forceNew = Boolean(req.body?.forceNew);
    const existingCode = String(req.body?.existingCode || '')
      .replace(/\D/g, '')
      .slice(0, 4);
    const now = Date.now();

    if (!forceNew && existingCode.length === 4) {
      const existing = tvPairingSessions.get(existingCode);
      if (existing && existing.expiresAt > now && !existing.pairedPayload) {
        existing.expiresAt = now + 15 * 60 * 1000;
        tvPairingSessions.set(existingCode, existing, 15 * 60 * 1000);
        return res.json({
          success: true,
          code: existing.code,
          expiresAt: existing.expiresAt,
        });
      }
    }

    const code = generateTvPairingCode();
    const expiresAt = now + 15 * 60 * 1000;
    tvPairingSessions.set(code, {
      code,
      ws: null,
      createdAt: now,
      expiresAt,
    });
    saveDistributedKey(`tvpair:${code}`, { code, createdAt: now, expiresAt }, 900).catch(() => {});

    return res.json({
      success: true,
      code,
      expiresAt,
    });
  });

  app.get('/api/tv/poll/:code', async (req, res) => {
    const code = String(req.params.code || '')
      .replace(/\D/g, '')
      .slice(0, 4);
    let session = tvPairingSessions.get(code);
    if (!session && isDistributedStoreEnabled()) {
      const remote = await loadDistributedKey<TvPairingSession>(`tvpair:${code}`);
      if (remote) {
        session = remote;
        tvPairingSessions.set(code, remote);
      }
    }
    if (!session || session.expiresAt <= Date.now()) {
      return res.json({ success: false, expired: true, paired: false });
    }
    if (session.pairedPayload) {
      if (
        session.pairedPayload.belixSessionKey &&
        /^[a-zA-Z0-9_-]{8,64}$/.test(session.pairedPayload.belixSessionKey)
      ) {
        res.setHeader(
          'Set-Cookie',
          `belix_sid=${encodeURIComponent(session.pairedPayload.belixSessionKey)}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=21600`
        );
      }
      return res.json({
        success: true,
        paired: true,
        ...session.pairedPayload,
      });
    }
    return res.json({
      success: true,
      paired: false,
      expiresAt: session.expiresAt,
    });
  });

  app.post('/api/tv/claim', (req, res) => {
    const clientIp = String(req.headers['x-forwarded-for'] || req.ip || 'unknown')
      .split(',')[0]
      .trim();
    const now = Date.now();
    const bucket = tvClaimAttemptsByIp.get(clientIp);
    if (bucket && now < bucket.resetAt && bucket.count >= 12) {
      return res.status(429).json({
        success: false,
        error: 'Demasiados intentos de vinculación. Espera un momento.',
      });
    }
    tvClaimAttemptsByIp.set(
      clientIp,
      bucket && now < bucket.resetAt
        ? { count: bucket.count + 1, resetAt: bucket.resetAt }
        : { count: 1, resetAt: now + 120_000 }
    );

    const targetRoomId = String(req.body?.roomId || '')
      .trim()
      .toLowerCase();
    if (!/^[a-z0-9_-]{1,64}$/.test(targetRoomId)) {
      return res.status(400).json({
        success: false,
        error: 'ID de sala inválido.',
      });
    }

    const belixSidCookieMatch = String(req.headers.cookie || '').match(/(?:^|;\s*)belix_sid=([^;]+)/);
    const candidateBelixKey =
      String(req.headers['x-belix-session'] || '').trim() ||
      (belixSidCookieMatch ? decodeURIComponent(belixSidCookieMatch[1].trim()) : '');
    const belixSessionKey =
      /^[a-zA-Z0-9_-]{8,64}$/.test(candidateBelixKey) && isAnyBelixConnected(candidateBelixKey)
        ? candidateBelixKey
        : undefined;
    const hdrPreset = typeof req.body?.hdrPreset === 'string' ? req.body.hdrPreset.trim() : undefined;

    const result = claimTvPairingCodeCore({
      rawCode: req.body?.code,
      targetRoomId,
      roomNameHint: req.body?.roomName,
      claimedByRaw: req.body?.claimedBy,
      belixSessionKey,
      hdrPreset,
    });

    if (!result.ok) {
      return res.status(400).json({
        success: false,
        error: result.error,
      });
    }

    return res.json({
      success: true,
      code: result.code,
      roomId: result.roomId,
      roomName: result.roomName,
    });
  });

  app.post('/api/tv/remote', (req, res) => {
    const roomId = String(req.body?.roomId || '')
      .trim()
      .toLowerCase();
    const command = String(req.body?.command || '').trim();
    const senderName = String(req.body?.senderName || 'Mando móvil')
      .trim()
      .slice(0, 32);
    const userId = String(req.body?.userId || '').trim();

    if (!ROOM_ID_RE.test(roomId)) {
      return res.status(400).json({ success: false, error: 'ID de sala inválido' });
    }
    if (!isValidTvRemoteCommand(command)) {
      return res.status(400).json({ success: false, error: 'Comando remoto inválido' });
    }

    const room = rooms.get(roomId);
    if (!room) {
      return res.status(404).json({ success: false, error: 'Sala no encontrada' });
    }
    if (
      !canUserControlRoom({
        hostOnlyControl: room.hostOnlyControl,
        creatorId: room.creatorId,
        hostId: room.hostId,
        userId: userId || undefined,
        participants: room.participants,
      })
    ) {
      return res.status(403).json({
        success: false,
        error: 'Solo el anfitrión o un Co-anfitrión controla la sala',
      });
    }

    room.lastTvRemoteCommand = {
      seq: (room.lastTvRemoteCommand?.seq || 0) + 1,
      command,
      senderName,
      ts: Date.now(),
    };

    broadcastToRoom(room.id, {
      type: 'TV_REMOTE_COMMAND',
      payload: {
        command,
        senderName,
        seq: room.lastTvRemoteCommand.seq,
      },
    });

    return res.json({ success: true, seq: room.lastTvRemoteCommand.seq });
  });

  app.get('/api/rooms/:roomId', async (req, res) => {
    const roomId = String(req.params.roomId || '')
      .trim()
      .toLowerCase();
    if (!ROOM_ID_RE.test(roomId)) {
      return res.status(400).json({ error: 'Invalid room ID' });
    }
    await hydrateRoomFromDistributedIfMissing(roomId);
    if (!rooms.has(roomId) && rooms.size >= MAX_ACTIVE_ROOMS) {
      return res.status(503).json({ error: 'Room capacity reached' });
    }
    const { room } = getOrCreateRoom(roomId);

    if (room.pinCode) {
      const incomingPin = typeof req.query.pin === 'string' ? req.query.pin.trim() : '';
      const incomingTvToken =
        typeof req.query.tvAuthToken === 'string' ? req.query.tvAuthToken.trim() : '';
      let validTvToken = false;
      if (incomingTvToken) {
        let tokenEntry = tvAuthTokens.get(incomingTvToken);
        if (!tokenEntry && isDistributedStoreEnabled()) {
          const remoteTok = await loadDistributedKey<{ roomId: string; expiresAt: number }>(
            `tvtoken:${incomingTvToken}`
          );
          if (remoteTok) {
            tvAuthTokens.set(incomingTvToken, remoteTok);
            tokenEntry = remoteTok;
          }
        }
        if (tokenEntry && tokenEntry.roomId === roomId && tokenEntry.expiresAt > Date.now()) {
          validTvToken = true;
        }
      }
      if (!validTvToken && incomingPin !== room.pinCode) {
        return res.status(403).json({
          error: 'PIN required',
          hasPin: true,
          roomName: room.name,
        });
      }
    }

    const now = Date.now();
    let participantsChanged = false;
    const prefix = `${roomId}:`;
    const activeHttpTvIds = new Set<string>();
    for (const [key, lastSeen] of tvHttpHeartbeats.entries()) {
      if (!key.startsWith(prefix)) continue;
      const pId = key.slice(prefix.length);
      if (now - lastSeen > TV_HEARTBEAT_STALE_MS) {
        tvHttpHeartbeats.delete(key);
        if (pId) {
          const before = room.participants.length;
          room.participants = room.participants.filter((p) => p.id !== pId);
          if (room.participants.length !== before) participantsChanged = true;
        }
      } else if (pId) {
        activeHttpTvIds.add(pId);
      }
    }
    const beforeOrphanPrune = room.participants.length;
    room.participants = room.participants.filter(
      (p) => !p.id.startsWith('tv-http-') || activeHttpTvIds.has(p.id)
    );
    if (room.participants.length !== beforeOrphanPrune) {
      participantsChanged = true;
    }

    if (req.query.tv === '1') {
      const ua = String(req.headers['user-agent'] || '');
      const defaultTvName = /Web0S|WebOS|LG/i.test(ua)
        ? 'LG webOS Smart TV'
        : /Tizen|Samsung/i.test(ua)
          ? 'Samsung Smart TV'
          : 'Smart TV';
      const tvId =
        typeof req.query.tvId === 'string' && req.query.tvId.trim()
          ? req.query.tvId.trim().slice(0, 40)
          : `tv-http-${roomId}`;
      const tvNameRaw =
        typeof req.query.tvName === 'string' && req.query.tvName.trim()
          ? req.query.tvName.trim().slice(0, 28)
          : defaultTvName;
      const tvDisplayName = tvNameRaw.includes('(TV)') ? tvNameRaw : `${tvNameRaw} (TV)`;

      const exists = room.participants.some((p) => p.id === tvId);
      const currentTvCount = room.participants.filter(
        (p) => p.avatar === '📺' || activeHttpTvIds.has(p.id)
      ).length;

      if (exists) {
        tvHttpHeartbeats.set(`${roomId}:${tvId}`, now);
      } else if (currentTvCount < MAX_TV_PARTICIPANTS_PER_ROOM) {
        tvHttpHeartbeats.set(`${roomId}:${tvId}`, now);
        room.participants.push({
          id: tvId,
          name: tvDisplayName,
          avatar: '📺',
          color: '#E11D48',
          isHost: false,
          joinedAt: now,
        });
        participantsChanged = true;
      }
    }

    if (participantsChanged) {
      broadcastToRoom(roomId, {
        type: 'PARTICIPANTS_UPDATED',
        payload: {
          participants: room.participants,
          hostId: room.hostId,
        },
      });
    }

    res.json(serializeRoomForClient(room));
  });
}

