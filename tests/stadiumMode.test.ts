import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import {
  clampHeadLook,
  computeSeatProximityGain,
  createInitialStadiumState,
  getStadiumSeatById,
  getStadiumSeats,
  pickNextFreeStadiumSeatId,
  sanitizeStadiumLighting,
  sanitizeStadiumReaction,
  sanitizeStadiumRoomState,
  STADIUM_DIMENSIONS,
  type StadiumRoomState,
} from '../src/shared/stadiumMode.ts';
import { LruTtlCache } from '../server/utils/lruCache.ts';
import {
  serializeRoomForClient,
  type ClientMeta,
  type CloudRoomSession,
  type RoomRecord,
  type TvPairingSession,
} from '../server/ws/roomHubHelpers.ts';
import {
  ensureStadiumSeatForJoiner,
  handleStadiumMessage,
  releaseStadiumSeatForUser,
} from '../server/ws/handlers/stadiumHandlers.ts';
import type { RoomHubContext } from '../server/ws/handlers/types.ts';
import type { VoicePeerState } from '../src/shared/protocol.ts';

interface CapturedMessage {
  roomId: string;
  excludeWs?: WebSocket;
  message: {
    type: string;
    payload?: Record<string, unknown>;
  };
}

function createTestRoom(roomId: string): RoomRecord {
  const now = Date.now();
  return {
    id: roomId,
    name: 'Estadio Test',
    creatorId: 'user-host',
    hostId: 'user-host',
    coHostIds: [],
    hostOnlyControl: true,
    videoState: {
      mode: 'hls',
      url: 'https://example.com/live/master.m3u8',
      rawSourceUrl: 'https://example.com/live/master.m3u8',
      title: 'Partido de prueba',
      currentTime: 0,
      isPlaying: true,
      isLive: true,
      tracks: [],
      activeTrackIndex: 0,
      lastUpdated: now,
    },
    activePoll: null,
    queue: [],
    participants: [
      { id: 'user-host', name: 'Carlos', avatar: '😎', color: '#10b981', isHost: true, role: 'host', joinedAt: now },
      { id: 'user-ana', name: 'Ana', avatar: '🔥', color: '#3b82f6', isHost: false, role: 'viewer', joinedAt: now + 1 },
      { id: 'user-luis', name: 'Luis', avatar: '⚽', color: '#f59e0b', isHost: false, role: 'viewer', joinedAt: now + 2 },
      { id: 'tv-living', name: 'Salón (TV)', avatar: '📺', color: '#94a3b8', isHost: false, role: 'viewer', joinedAt: now + 3 },
    ],
    messages: [],
    stadiumState: null,
    createdAt: now,
  };
}

function createTestContext(
  rooms: Map<string, RoomRecord>,
  clients: Map<WebSocket, ClientMeta>,
  broadcasts: CapturedMessage[],
  persistedRoomIds: string[]
): RoomHubContext {
  return {
    rooms,
    cloudSessions: new Map<string, CloudRoomSession>(),
    roomPollTimers: new Map<string, ReturnType<typeof setTimeout>>(),
    partyBotTimers: new Map<string, ReturnType<typeof setTimeout>>(),
    boardTurnTimers: new Map<string, ReturnType<typeof setTimeout>>(),
    pinturilloTimers: new Map<string, ReturnType<typeof setTimeout>>(),
    poolTurnTimers: new Map<string, ReturnType<typeof setTimeout>>(),
    poolDisconnectTimers: new Map<string, ReturnType<typeof setTimeout>>(),
    chapasTurnTimers: new Map<string, ReturnType<typeof setTimeout>>(),
    pokerBotTimers: new Map<string, ReturnType<typeof setTimeout>>(),
    headSoccerSeqByRoom: new Map<string, number>(),
    roomVoicePeers: new Map<string, Map<string, VoicePeerState>>(),
    tvPairingSessions: new LruTtlCache<string, TvPairingSession>(10, 60_000),
    tvSocketToCode: new Map<WebSocket, string>(),
    tvHttpHeartbeats: new LruTtlCache<string, number>(10, 60_000),
    tvAuthTokens: new LruTtlCache<string, { roomId: string; expiresAt: number }>(10, 60_000),
    clients,
    pendingDirectInvites: new LruTtlCache<string, unknown[]>(10, 60_000),
    schedulePersistRoom: (roomId?: string) => {
      if (roomId) persistedRoomIds.push(roomId);
    },
    generateTvPairingCode: () => '1234',
    getOrCreateRoom: (roomId: string) => {
      const existing = rooms.get(roomId);
      if (existing) return { room: existing, isFresh: false };
      const fresh = createTestRoom(roomId);
      rooms.set(roomId, fresh);
      return { room: fresh, isFresh: true };
    },
    hydrateRoomFromDistributedIfMissing: async () => undefined,
    getVoicePeersForRoom: () => [],
    removeVoicePeer: () => undefined,
    serializeRoomForClient,
    broadcastToRoom: (roomId: string, message: unknown, excludeWs?: WebSocket) => {
      if (typeof message === 'object' && message !== null && 'type' in message) {
        const typed = message as { type: string; payload?: Record<string, unknown> };
        broadcasts.push({ roomId, excludeWs, message: typed });
      }
    },
    broadcastPokerState: () => undefined,
    broadcastBlackjackState: () => undefined,
    broadcastPinturilloState: () => undefined,
    clearMatchResponses: () => undefined,
    maybeBroadcastHostGameInvite: () => undefined,
    claimTvPairingCodeCore: () => ({ ok: false, error: 'not_implemented_in_test' }),
    deriveServerFriendCode: (uid: string) => uid.slice(0, 6).toUpperCase(),
    getOnlineUsersSnapshot: () => [],
    scheduleBroadcastOnlineUsers: () => undefined,
    flushPendingInvitesForClient: () => undefined,
    finalizeRoomPoll: () => undefined,
    stopCloudSession: async () => undefined,
    startCloudSession: async () => undefined,
    stopPokerBotTimer: () => undefined,
    schedulePokerBotTimer: () => undefined,
    stopPinturilloTimer: () => undefined,
    schedulePinturilloLifecycle: () => undefined,
    stopPoolTurnTimer: () => undefined,
    clearPoolDisconnectTimer: () => undefined,
    schedulePoolTurnTimer: () => undefined,
    stopChapasTimer: () => undefined,
    scheduleChapasTurnTimer: () => undefined,
    stopBoardTurnTimer: () => undefined,
    scheduleBoardTurnTimer: () => undefined,
    stopPartyBotTimer: () => undefined,
    schedulePartyBotTurnIfNeeded: () => undefined,
  };
}

function connectSocket(port: number): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

function waitForDirectMessage(ws: WebSocket): Promise<{ type: string; payload?: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for direct WS message')), 2000);
    ws.once('message', (data) => {
      clearTimeout(timer);
      resolve(JSON.parse(String(data)) as { type: string; payload?: Record<string, unknown> });
    });
  });
}

describe('Stadium Mode shared geometry and sanitizers', () => {
  it('defines unique spectator seats with FIFA 105x68m pitch proportions and 16:9 screen', () => {
    const seats = getStadiumSeats();
    const ids = new Set(seats.map((s) => s.id));
    expect(seats.length).toBeGreaterThanOrEqual(80);
    expect(ids.size).toBe(seats.length);
    expect(STADIUM_DIMENSIONS.pitchLength).toBe(105);
    expect(STADIUM_DIMENSIONS.pitchWidth).toBe(68);
    expect(STADIUM_DIMENSIONS.screenWidth / STADIUM_DIMENSIONS.screenHeight).toBeCloseTo(16 / 9, 2);
    expect(getStadiumSeatById('vip-r1-c4')?.isVip).toBe(true);
    expect(getStadiumSeatById('non-existent')).toBeNull();
  });

  it('assigns adjacent central VIP seats first and respects free preferred seats', () => {
    const first = pickNextFreeStadiumSeatId({});
    expect(first).toBe('vip-r1-c4');
    const second = pickNextFreeStadiumSeatId({ u1: 'vip-r1-c4' });
    expect(second).toBe('vip-r1-c5');
    const preferred = pickNextFreeStadiumSeatId({ u1: 'vip-r1-c4' }, 'su-r2-c5');
    expect(preferred).toBe('su-r2-c5');
    const fallbackIfTaken = pickNextFreeStadiumSeatId({ u1: 'vip-r1-c4' }, 'vip-r1-c4');
    expect(fallbackIfTaken).toBe('vip-r1-c5');
  });

  it('sanitizes lighting, reactions, duplicate seats, head look, and proximity gain', () => {
    expect(sanitizeStadiumLighting('sunset')).toBe('sunset');
    expect(sanitizeStadiumLighting('storm')).toBe('night');
    expect(sanitizeStadiumReaction('goal')).toBe('goal');
    expect(sanitizeStadiumReaction('dance')).toBeNull();

    const sanitized = sanitizeStadiumRoomState({
      enabled: true,
      lighting: 'invalid',
      seats: {
        u1: 'vip-r1-c4',
        u2: 'vip-r1-c4', // duplicate seat should be dropped
        u3: 'bad-seat-id',
        u4: 'sl-r1-c6',
      },
      updatedAt: Number.NaN,
      updatedBy: 'Host',
      lastReaction: {
        id: 'r1',
        userId: 'u1',
        userName: 'Carlos',
        seatId: 'vip-r1-c4',
        kind: 'invalid',
        serverTime: Number.POSITIVE_INFINITY,
      },
    });
    expect(sanitized).not.toBeNull();
    expect(sanitized?.lighting).toBe('night');
    expect(sanitized?.seats).toEqual({ u1: 'vip-r1-c4', u4: 'sl-r1-c6' });
    expect(sanitized?.lastReaction?.kind).toBe('applause');
    expect(Number.isFinite(sanitized?.updatedAt)).toBe(true);
    expect(Number.isFinite(sanitized?.lastReaction?.serverTime)).toBe(true);

    expect(clampHeadLook(99, -99)).toEqual({ yaw: 2.1, pitch: -0.95 });
    expect(clampHeadLook(Number.NaN, 0.5)).toEqual({ yaw: 0, pitch: 0.5 });

    const adjacentGain = computeSeatProximityGain('vip-r1-c4', 'vip-r1-c5');
    const farGain = computeSeatProximityGain('wc-r1-c5', 'ec-r1-c5');
    expect(adjacentGain).toBe(1);
    expect(farGain).toBeLessThan(adjacentGain);
    expect(farGain).toBeGreaterThanOrEqual(0.22);

    const init = createInitialStadiumState(['u1', 'u2', 'u3'], 'Carlos', 'day', true);
    expect(init.enabled).toBe(true);
    expect(init.lighting).toBe('day');
    expect(Object.keys(init.seats)).toEqual(['u1', 'u2', 'u3']);
    expect(new Set(Object.values(init.seats)).size).toBe(3);
  });
});

describe('Stadium Mode multi-user WebSocket handler lifecycle', () => {
  let wss: WebSocketServer;
  let port = 0;
  let serverHostWs: WebSocket;
  let serverAnaWs: WebSocket;
  let serverLuisWs: WebSocket;
  let serverLateWs: WebSocket;
  let clientHostWs: WebSocket;
  let clientAnaWs: WebSocket;
  let clientLuisWs: WebSocket;
  let clientLateWs: WebSocket;

  let rooms: Map<string, RoomRecord>;
  let clients: Map<WebSocket, ClientMeta>;
  let broadcasts: CapturedMessage[];
  let persistedRoomIds: string[];
  let ctx: RoomHubContext;

  beforeAll(async () => {
    wss = new WebSocketServer({ port: 0 });
    await new Promise<void>((resolve) => wss.once('listening', () => resolve()));
    const address = wss.address() as AddressInfo;
    port = address.port;

    const accepted: WebSocket[] = [];
    wss.on('connection', (ws) => {
      accepted.push(ws);
    });

    clientHostWs = await connectSocket(port);
    clientAnaWs = await connectSocket(port);
    clientLuisWs = await connectSocket(port);
    clientLateWs = await connectSocket(port);

    await new Promise<void>((resolve) => {
      const check = () => {
        if (accepted.length >= 4) resolve();
        else setTimeout(check, 10);
      };
      check();
    });

    serverHostWs = accepted[0];
    serverAnaWs = accepted[1];
    serverLuisWs = accepted[2];
    serverLateWs = accepted[3];
  });

  afterAll(async () => {
    for (const sock of [clientHostWs, clientAnaWs, clientLuisWs, clientLateWs]) {
      sock.close();
    }
    await new Promise<void>((resolve) => wss.close(() => resolve()));
  });

  beforeEach(() => {
    rooms = new Map<string, RoomRecord>();
    const room = createTestRoom('sala-estadio');
    rooms.set(room.id, room);

    clients = new Map<WebSocket, ClientMeta>([
      [serverHostWs, { ws: serverHostWs, roomId: room.id, userId: 'user-host', userName: 'Carlos', userColor: '#10b981' }],
      [serverAnaWs, { ws: serverAnaWs, roomId: room.id, userId: 'user-ana', userName: 'Ana', userColor: '#3b82f6' }],
      [serverLuisWs, { ws: serverLuisWs, roomId: room.id, userId: 'user-luis', userName: 'Luis', userColor: '#f59e0b' }],
      [serverLateWs, { ws: serverLateWs, roomId: room.id, userId: 'user-late', userName: 'Marta', userColor: '#ec4899' }],
    ]);
    broadcasts = [];
    persistedRoomIds = [];
    ctx = createTestContext(rooms, clients, broadcasts, persistedRoomIds);
  });

  it('enforces host-only toggle and lighting changes while assigning seats to 3 human viewers and skipping TV devices', async () => {
    const rejectTogglePromise = waitForDirectMessage(clientAnaWs);
    handleStadiumMessage('STADIUM_TOGGLE', { roomId: 'sala-estadio', enabled: true, lighting: 'night' }, serverAnaWs, ctx);
    const rejectToggle = await rejectTogglePromise;
    expect(rejectToggle.type).toBe('STADIUM_REJECTED');
    expect(rooms.get('sala-estadio')?.stadiumState).toBeNull();

    handleStadiumMessage('STADIUM_TOGGLE', { roomId: 'sala-estadio', enabled: true, lighting: 'sunset' }, serverHostWs, ctx);
    const room = rooms.get('sala-estadio');
    const st: StadiumRoomState | null | undefined = room?.stadiumState;
    expect(st?.enabled).toBe(true);
    expect(st?.lighting).toBe('sunset');
    expect(Object.keys(st?.seats ?? {})).toEqual(['user-host', 'user-ana', 'user-luis']);
    expect(st?.seats['tv-living']).toBeUndefined();
    expect(new Set(Object.values(st?.seats ?? {})).size).toBe(3);
    expect(persistedRoomIds).toContain('sala-estadio');
    expect(broadcasts.some((b) => b.message.type === 'STADIUM_STATE_UPDATED')).toBe(true);

    const rejectLightPromise = waitForDirectMessage(clientLuisWs);
    handleStadiumMessage('STADIUM_SET_LIGHTING', { roomId: 'sala-estadio', lighting: 'day' }, serverLuisWs, ctx);
    const rejectLight = await rejectLightPromise;
    expect(rejectLight.type).toBe('STADIUM_REJECTED');
    expect(room?.stadiumState?.lighting).toBe('sunset');

    handleStadiumMessage('STADIUM_SET_LIGHTING', { roomId: 'sala-estadio', lighting: 'day' }, serverHostWs, ctx);
    expect(room?.stadiumState?.lighting).toBe('day');
  });

  it('handles seat selection conflicts, late joiners, disconnect release, and preserving seats on re-enable', async () => {
    handleStadiumMessage('STADIUM_TOGGLE', { roomId: 'sala-estadio', enabled: true, lighting: 'night' }, serverHostWs, ctx);
    const room = rooms.get('sala-estadio');
    expect(room).toBeDefined();
    if (!room) return;

    const hostSeat = room.stadiumState?.seats['user-host'];
    expect(hostSeat).toBe('vip-r1-c4');

    // Ana tries to take Host's occupied seat -> rejected
    const conflictPromise = waitForDirectMessage(clientAnaWs);
    handleStadiumMessage('STADIUM_PICK_SEAT', { roomId: 'sala-estadio', seatId: hostSeat }, serverAnaWs, ctx);
    const conflict = await conflictPromise;
    expect(conflict.type).toBe('STADIUM_REJECTED');

    // Ana picks a free panoramic seat -> accepted
    handleStadiumMessage('STADIUM_PICK_SEAT', { roomId: 'sala-estadio', seatId: 'su-r2-c5' }, serverAnaWs, ctx);
    expect(room.stadiumState?.seats['user-ana']).toBe('su-r2-c5');

    // Late joiner Marta enters -> auto-assigned next free seat
    room.participants.push({
      id: 'user-late',
      name: 'Marta',
      avatar: '✨',
      color: '#ec4899',
      isHost: false,
      role: 'viewer',
      joinedAt: Date.now(),
    });
    expect(ensureStadiumSeatForJoiner(room, 'user-late')).toBe(true);
    const martaSeat = room.stadiumState?.seats['user-late'];
    expect(martaSeat).toBeTruthy();
    expect(ensureStadiumSeatForJoiner(room, 'user-late')).toBe(false);

    // Luis disconnects -> seat released cleanly
    expect(releaseStadiumSeatForUser(room, 'user-luis')).toBe(true);
    expect(room.stadiumState?.seats['user-luis']).toBeUndefined();
    expect(releaseStadiumSeatForUser(room, 'user-luis')).toBe(false);

    // Host disables and re-enables -> valid existing seats preserved
    handleStadiumMessage('STADIUM_TOGGLE', { roomId: 'sala-estadio', enabled: false }, serverHostWs, ctx);
    expect(room.stadiumState?.enabled).toBe(false);
    expect(room.stadiumState?.crowdSurgeUntil).toBe(0);
    expect(room.stadiumState?.waveStartedAt).toBe(0);

    handleStadiumMessage('STADIUM_TOGGLE', { roomId: 'sala-estadio', enabled: true, lighting: 'night' }, serverHostWs, ctx);
    expect(room.stadiumState?.enabled).toBe(true);
    expect(room.stadiumState?.seats['user-ana']).toBe('su-r2-c5');
    expect(room.stadiumState?.seats['user-host']).toBe('vip-r1-c4');
    expect(room.stadiumState?.seats['user-late']).toBe(martaSeat);
  });

  it('broadcasts reactions, crowd wave/surge, and clamped head-look updates excluding sender', () => {
    handleStadiumMessage('STADIUM_TOGGLE', { roomId: 'sala-estadio', enabled: true, lighting: 'night' }, serverHostWs, ctx);
    broadcasts.length = 0;

    handleStadiumMessage('STADIUM_REACTION', { roomId: 'sala-estadio', kind: 'goal' }, serverAnaWs, ctx);
    const room = rooms.get('sala-estadio');
    expect(room?.stadiumState?.lastReaction?.kind).toBe('goal');
    expect((room?.stadiumState?.crowdSurgeUntil ?? 0) > Date.now()).toBe(true);
    expect((room?.stadiumState?.waveStartedAt ?? 0) > 0).toBe(true);
    expect(broadcasts.some((b) => b.message.type === 'STADIUM_REACTION_EVENT')).toBe(true);
    expect(broadcasts.some((b) => b.message.type === 'FLOATING_REACTION')).toBe(true);

    broadcasts.length = 0;
    handleStadiumMessage('STADIUM_LOOK_UPDATE', { roomId: 'sala-estadio', yaw: 12.5, pitch: -4.2 }, serverLuisWs, ctx);
    expect(broadcasts.length).toBe(0);

    handleStadiumMessage('STADIUM_LOOK_UPDATE', { roomId: 'sala-estadio', yaw: 2.8, pitch: -1.3 }, serverLuisWs, ctx);
    expect(broadcasts.length).toBe(1);
    expect(broadcasts[0].excludeWs).toBe(serverLuisWs);
    expect(broadcasts[0].message.type).toBe('STADIUM_LOOK_UPDATED');
    expect(broadcasts[0].message.payload?.yaw).toBe(2.1);
    expect(broadcasts[0].message.payload?.pitch).toBe(-0.95);
  });
});

describe('Stadium Mode runtime quality and UI guards', () => {
  it('avoids backdrop-blur and animate-pulse over WebGL in StadiumModeOverlay', () => {
    const overlaySrc = fs.readFileSync(
      path.resolve('src/components/stadium/StadiumModeOverlay.tsx'),
      'utf8'
    );
    expect(overlaySrc).not.toContain('backdrop-blur');
    expect(overlaySrc).not.toContain('animate-pulse');
  });

  it('hoists screenTargetVec and throttles idle head-look emits in stadiumEngine', () => {
    const engineSrc = fs.readFileSync(
      path.resolve('src/components/stadium/stadiumEngine.ts'),
      'utf8'
    );
    expect(engineSrc).toContain('const screenTargetVec = new THREE.Vector3();');
    expect(engineSrc).toContain('lastEmittedYaw');
    expect(engineSrc).toContain('lastEmittedPitch');
  });

  it('keeps upper bowl behind lower bowl and guarantees clear sightlines from every seat to the 16:9 screen', () => {
    const d = STADIUM_DIMENSIONS;
    const lowerDepthSpan = d.lowerRows * d.lowerRowDepth;
    expect(d.upperOffsetZ).toBeGreaterThan(lowerDepthSpan);

    // North upper tier sits strictly behind the screen plane (negative Z)
    const northUpperFrontZ = -(d.bowlInnerHalfZ + d.upperOffsetZ);
    expect(northUpperFrontZ).toBeLessThan(d.screenCenter.z);

    // North lower bowl max top sits cleanly below screen bottom edge
    const screenBottomY = d.screenCenter.y - d.screenHeight / 2;
    const northLowerTopY = d.lowerBaseY + (d.lowerRows - 1) * d.lowerRowRise;
    expect(northLowerTopY).toBeLessThan(screenBottomY);

    // Every selectable seat sits squarely on or behind bowlInnerHalfZ (never floating over pitch)
    const seats = getStadiumSeats();
    for (const seat of seats) {
      expect(seat.position.z).toBeGreaterThan(d.bowlInnerHalfZ);
      // Ray to screen bottom edge must clear the front retaining wall at z = bowlInnerHalfZ
      const tSouth = (d.bowlInnerHalfZ - seat.eyePosition.z) / (d.screenCenter.z - seat.eyePosition.z);
      if (tSouth > 0 && tSouth < 1) {
        const yAtSouthWall = seat.eyePosition.y + tSouth * (screenBottomY - seat.eyePosition.y);
        expect(yAtSouthWall).toBeGreaterThan(d.lowerBaseY);
      }
      // Ray to North screen bottom edge must clear North retaining wall at z = -bowlInnerHalfZ
      const tNorth = (-d.bowlInnerHalfZ - seat.eyePosition.z) / (d.screenCenter.z - seat.eyePosition.z);
      const yAtNorthWall = seat.eyePosition.y + tNorth * (screenBottomY - seat.eyePosition.y);
      expect(yAtNorthWall).toBeGreaterThan(d.lowerBaseY);
    }
  });

  it('enables mobile touch dragging, on-screen look pad, camera modes, and safe anti-glare emissive caps', () => {
    const engineSrc = fs.readFileSync(
      path.resolve('src/components/stadium/stadiumEngine.ts'),
      'utf8'
    );
    const geomSrc = fs.readFileSync(
      path.resolve('src/components/stadium/stadiumGeometry.ts'),
      'utf8'
    );
    const overlaySrc = fs.readFileSync(
      path.resolve('src/components/stadium/StadiumModeOverlay.tsx'),
      'utf8'
    );

    expect(engineSrc).toContain("touchAction = 'none'");
    expect(engineSrc).toContain("cameraMode === 'orbit'");
    expect(overlaySrc).toContain('Controles para girar la vista');
    expect(overlaySrc).toContain('Órbita');

    // Guard against blinding night emissive values or huge floodlight cones returning
    expect(geomSrc).not.toContain('emissiveIntensity: 3.0');
    expect(geomSrc).not.toContain('emissiveIntensity = 3.2');
    expect(geomSrc).not.toContain('ConeGeometry(28, 72');
  });
});
