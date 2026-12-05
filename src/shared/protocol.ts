import type {
  BjCard,
  BlackjackGameState,
  BlackjackSeat,
} from './blackjack.ts';

import type {
  BoardClockMinutes,
  BoardCoord,
  BoardGameState,
  BoardGameType,
  BoardSide,
  ChessPromotionPiece,
  LegalBoardMove,
} from './boardGames.ts';

import type {
  ChapasCap,
  ChapasFlagId,
  ChapasPlayerSeat,
  ChapasShotInput,
  ChapasTeamId,
  FutbolChapasState,
} from './futbolChapas.ts';

import type {
  HeadSoccerInput,
  HeadSoccerOnlineState,
  HeadSoccerSeat,
  HeadSoccerSimulation,
  HeadSoccerSkinId,
} from './headSoccer.ts';

import type {
  ParchisGameState,
  PartyColor,
  PartyGameState,
  PartyGameType,
  PartySeatPlayer,
  UnoCard,
  UnoGameState,
} from './partyGames.ts';

import type {
  PinturilloGameState,
  PinturilloPlayer,
  PinturilloStroke,
  PinturilloWord,
} from './pinturillo.ts';

import type {
  Pool8BallState,
  PoolBallGroup,
  PoolBallState,
  PoolDifficulty,
  PoolFoulType,
  PoolPocketId,
  PoolShotInput,
  PoolSimRuntime,
} from './pool8Ball.ts';

import type {
  PokerActionType,
  PokerCard,
  PokerGameState,
  PokerSeat,
} from './texasHoldem.ts';

export type {
  BjCard,
  BlackjackGameState,
  BlackjackSeat,
  BoardClockMinutes,
  BoardCoord,
  BoardGameState,
  BoardGameType,
  BoardSide,
  ChessPromotionPiece,
  LegalBoardMove,
  ChapasCap,
  ChapasFlagId,
  ChapasPlayerSeat,
  ChapasShotInput,
  ChapasTeamId,
  FutbolChapasState,
  HeadSoccerInput,
  HeadSoccerOnlineState,
  HeadSoccerSeat,
  HeadSoccerSimulation,
  HeadSoccerSkinId,
  ParchisGameState,
  PartyColor,
  PartyGameState,
  PartyGameType,
  PartySeatPlayer,
  UnoCard,
  UnoGameState,
  PinturilloGameState,
  PinturilloPlayer,
  PinturilloStroke,
  PinturilloWord,
  Pool8BallState,
  PoolBallGroup,
  PoolBallState,
  PoolDifficulty,
  PoolFoulType,
  PoolPocketId,
  PoolShotInput,
  PoolSimRuntime,
  PokerActionType,
  PokerCard,
  PokerGameState,
  PokerSeat,
};

export type MediaType = 'movie' | 'tv' | 'youtube' | 'direct' | 'stream' | 'cloud';

export type VideoSyncAction = 'play' | 'pause' | 'seek' | 'change_url' | 'sync_request';

export type RoomRole = 'host' | 'mod' | 'viewer';

export interface AuthoritativeVideoState {
  url: string;
  playing: boolean;
  currentTime: number;
  lastUpdated: number;
  updatedBy: string;
  playbackRate?: number;
  mediaType?: MediaType;
  title?: string;
  poster?: string;
  backdrop?: string;
  mode?: 'hls' | 'direct' | 'cloud' | 'youtube';
  tmdbId?: string;
  season?: number;
  episode?: number;
  preferLang?: string;
}

export type VideoState = AuthoritativeVideoState;

export interface RoomParticipant {
  id: string;
  name: string;
  avatar: string;
  color: string;
  isHost: boolean;
  role?: RoomRole;
  joinedAt: number;
  isOnline?: boolean;
}

export interface RoomChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  senderColor: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
  systemUserId?: string;
  systemType?: 'join' | 'leave' | 'video_change' | 'host_transfer' | 'host_change' | 'poll' | 'lock';
}

export interface FloatingReactionEvent {
  id: string;
  emoji: string;
  senderName: string;
  senderColor: string;
  xOffset: number;
  timestamp: number;
}

export interface VoicePeerState {
  userId: string;
  userName: string;
  avatar: string;
  color: string;
  isMuted: boolean;
  joinedAt: number;
}

export interface VoiceSignalPayload {
  roomId: string;
  targetUserId: string;
  signalType: 'offer' | 'answer' | 'ice';
  sdp?: { type: string; sdp?: string };
  candidate?: {
    candidate: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
  };
}

export type RoomGameInviteType =
  | 'chess'
  | 'checkers'
  | 'connect4'
  | 'parchis'
  | 'uno'
  | 'pinturillo'
  | 'pool'
  | 'chapas'
  | 'head_soccer'
  | 'poker'
  | 'blackjack'
  | 'arcade'
  | 'racing';

export interface RoomGameInvite {
  id: string;
  gameType: RoomGameInviteType;
  inviterId: string;
  inviterName: string;
  inviterAvatar: string;
  inviterColor: string;
  createdAt: number;
  expiresAt: number;
}

export interface RoomMatchResponsesState {
  gameType: RoomGameInviteType;
  responses: Record<string, { status: 'accepted' | 'declined' | 'pending'; respondedAt?: number }>;
}

export interface TypingUserPayload {
  userId: string;
  userName: string;
  isTyping: boolean;
}
