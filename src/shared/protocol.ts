export type RoomRole = 'host' | 'mod' | 'viewer';

export interface RoomParticipant {
  id: string;
  name: string;
  avatar: string;
  color: string;
  isHost: boolean;
  role?: RoomRole;
  joinedAt: number;
}

export interface RoomChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  senderColor: string;
  text: string;
  timestamp: number;
  replyTo?: {
    id: string;
    senderName: string;
    text: string;
  };
  audioStickerId?: string;
  isSystem?: boolean;
  systemUserId?: string;
  systemType?: 'join' | 'leave' | 'video_change' | 'host_transfer' | 'host_change' | 'poll' | 'lock';
}

export interface TypingUserPayload {
  roomId?: string;
  userId: string;
  userName: string;
  isTyping?: boolean;
  updatedAt?: number;
}

export interface VoiceSignalPayload {
  toUserId?: string;
  fromUserId?: string;
  signalType?: 'offer' | 'answer' | 'ice-candidate' | 'ice' | string;
  sdp?: RTCSessionDescriptionInit | string;
  candidate?: RTCIceCandidateInit | unknown;
  [key: string]: unknown;
}

export interface GyroInputPayload {
  playerId?: string;
  steer?: number;
  tiltX?: number;
  tiltY?: number;
  alpha?: number;
  beta?: number;
  gamma?: number;
  jump?: boolean;
  kick?: boolean;
  boost?: boolean;
  brake?: boolean;
  action?: string;
  ts?: number;
  [key: string]: unknown;
}

export interface RacingTelemetryPayload {
  speedKmh?: number;
  lap?: number;
  totalLaps?: number;
  position?: number;
  nitroPct?: number;
  drift?: boolean;
  offTrack?: boolean;
  impact?: number;
  finished?: boolean;
  [key: string]: unknown;
}

export interface VoicePeerState {
  userId: string;
  userName: string;
  avatar: string;
  color: string;
  isMuted: boolean;
  joinedAt: number;
}

export type RoomGameInviteType =
  | 'pool'
  | 'chapas'
  | 'headsoccer'
  | 'poker'
  | 'blackjack'
  | 'parchis'
  | 'uno'
  | 'pinturillo'
  | 'chess'
  | 'checkers'
  | 'connect4'
  | 'penalty'
  | 'racing3d'
  | 'motiontv'
  | 'auraar'
  | 'gyrohockey'
  | 'gyrospace'
  | 'gyrobowling'
  | 'gyrotennis'
  | 'gyrolab'
  | 'sms3d'
  | 'pingpong'
  | 'soccerpong'
  | 'bomberman'
  | 'pacman'
  | 'tetris'
  | 'hextris'
  | 'game2048'
  | 'flappy'
  | 'hexgl'
  | 'arkanoid'
  | 'invaders'
  | 'tvtrivia';

export interface RoomGameInvite {
  id: string;
  roomId: string;
  gameType: RoomGameInviteType;
  inviterId: string;
  inviterName: string;
  inviterAvatar: string;
  roomName: string;
  createdAt: number;
}

export interface RoomMatchResponseEntry {
  userId: string;
  userName: string;
  avatar: string;
  status: 'pending' | 'accepted' | 'declined';
  updatedAt: number;
}

export interface RoomMatchResponsesState {
  inviteId: string;
  gameType: RoomGameInviteType;
  hostId: string;
  hostName: string;
  createdAt: number;
  responses: RoomMatchResponseEntry[];
}
