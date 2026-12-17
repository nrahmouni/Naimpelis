import type { WebSocket } from 'ws';
import type { LruTtlCache } from '../../utils/lruCache.ts';
import type { VoicePeerState } from '../../../src/shared/protocol.ts';
import type {
  ClientMeta,
  CloudRoomSession,
  RoomChatMessageRecord,
  RoomRecord,
  TvPairingSession,
  serializeRoomForClient as serializeRoomForClientBase,
} from '../roomHubHelpers.ts';

export interface OnlineUserSnapshot {
  userId: string;
  name: string;
  avatar: string;
  color: string;
  friendCode: string;
  roomId?: string;
  roomName?: string;
  mediaTitle?: string;
  lastSeen: number;
}

export interface RoomHubContext {
  rooms: Map<string, RoomRecord>;
  cloudSessions: Map<string, CloudRoomSession>;
  roomPollTimers: Map<string, ReturnType<typeof setTimeout>>;
  roomVoicePeers: Map<string, Map<string, VoicePeerState>>;
  tvPairingSessions: LruTtlCache<string, TvPairingSession>;
  tvSocketToCode: Map<WebSocket, string>;
  tvHttpHeartbeats: LruTtlCache<string, number>;
  tvAuthTokens: LruTtlCache<string, { roomId: string; expiresAt: number }>;
  clients: Map<WebSocket, ClientMeta>;
  pendingDirectInvites: LruTtlCache<string, unknown[]>;

  schedulePersistRoom: (roomId?: string) => void;
  generateTvPairingCode: () => string;
  getOrCreateRoom: (roomId: string, roomName?: string) => { room: RoomRecord; isFresh: boolean };
  hydrateRoomFromDistributedIfMissing: (roomId: string) => Promise<void>;
  getVoicePeersForRoom: (roomId: string) => VoicePeerState[];
  removeVoicePeer: (roomId: string, userId: string) => void;
  serializeRoomForClient: (room: RoomRecord, viewerUserId?: string) => ReturnType<typeof serializeRoomForClientBase>;
  broadcastToRoom: (roomId: string, message: unknown, excludeWs?: WebSocket) => void;
  claimTvPairingCodeCore: (params: {
    rawCode: string;
    targetRoomId: string;
    roomNameHint?: string;
    claimedByRaw?: string;
    belixSessionKey?: string;
    hdrPreset?: string;
  }) =>
    | { ok: true; code: string; roomId: string; roomName: string; tvAuthToken: string }
    | { ok: false; error: string };
  deriveServerFriendCode: (userId: string) => string;
  getOnlineUsersSnapshot: () => OnlineUserSnapshot[];
  scheduleBroadcastOnlineUsers: () => void;
  flushPendingInvitesForClient: (ws: WebSocket, userId: string, friendCode: string) => void;
  finalizeRoomPoll: (roomId: string, expectedPollId: string) => void;
  stopCloudSession: (roomId: string) => Promise<void>;
  startCloudSession: (roomId: string, targetUrl: string) => Promise<void>;


}

export type WsMessageHandler = (
  type: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any,
  ws: WebSocket,
  ctx: RoomHubContext
) => Promise<boolean> | boolean;
