import { useEffect } from 'react';
import { socketService } from '../services/socket';
import type { CatalogSection } from '../components/MediaCatalogHub';
import type { UnifiedGameId } from '../components/games/GameLogos';
import type { PartyGameState } from '../shared/partyGames';
import type { RoomMatchResponsesState } from '../shared/protocol';
import type { SessionMode } from '../store/useAppStore';
import type { StoredProfile } from '../utils/storage';
import type { MobileNavTab } from '../utils/appSessionHelpers';
import type {
  AppLanguage,
  BlackjackGameState,
  BoardGameState,
  ChatMessage,
  CloudBrowserState,
  CloudSavedRoom,
  FloatingReaction,
  FutbolChapasState,
  HeadSoccerInput,
  HeadSoccerOnlineState,
  HeadSoccerSimulation,
  IncomingFriendAddedNotice,
  IncomingGameInvite,
  IncomingRoomInvite,
  OnlineAppUser,
  Participant,
  PinturilloGameState,
  PokerGameState,
  Pool8BallState,
  RoomQueueItem,
  VideoState,
} from '../types';
import { addRecentRoom, getRecentRooms, type RecentRoomEntry } from '../utils/storage';

interface UseRoomSocketEventsOptions {
  sessionMode: SessionMode;
  hasAuthUser: boolean;
  inRoom: boolean;
  roomId: string;
  roomName: string;
  isTvMode: boolean;
  isTvPairLobby: boolean;
  tvAuthToken: string;
  lang: AppLanguage;
  profile: StoredProfile;
  mobileTabRef: React.MutableRefObject<MobileNavTab>;
  hostIdRef: React.MutableRefObject<string>;
  roomQueueRef: React.MutableRefObject<RoomQueueItem[]>;
  videoStateUrlRef: React.MutableRefObject<string>;
  savedRoomsRef: React.MutableRefObject<CloudSavedRoom[]>;
  sessionPinMapRef: React.MutableRefObject<Record<string, string>>;
  isExtractingRef: React.MutableRefObject<boolean>;
  activeHubGameRef: React.MutableRefObject<UnifiedGameId | null>;
  catalogSectionRef: React.MutableRefObject<CatalogSection>;
  handlePlayQueueItemRef: React.MutableRefObject<(item: RoomQueueItem) => Promise<void>>;
  inviteFeedbackTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  friendNoticeTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  seenFriendNoticeBySenderRef: React.MutableRefObject<Map<string, number>>;
  tvClaimTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  pendingSoloUpgradeVideoStateRef: React.MutableRefObject<VideoState | null>;
  recordStateInWatchHistory: (vState: VideoState) => void;
  rememberSessionPin: (roomCode: string, pinCode: string) => void;
  showHostLockNotice: (hostDisplayName?: string, reason?: string) => void;
  setTypingUser: (userId: string, userName: string, isTyping: boolean) => void;
  pushNotification: (notif: {
    type: 'chat' | 'invite' | 'game' | 'system' | 'media' | 'friend';
    title: string;
    body?: string;
  }) => void;
  setOnlineUsers: React.Dispatch<React.SetStateAction<OnlineAppUser[]>>;
  setIncomingInvite: React.Dispatch<React.SetStateAction<IncomingRoomInvite | null>>;
  setFriendAddedNotice: React.Dispatch<React.SetStateAction<IncomingFriendAddedNotice | null>>;
  setInviteSentFeedback: React.Dispatch<React.SetStateAction<string | null>>;
  setRoomName: React.Dispatch<React.SetStateAction<string>>;
  setHostId: React.Dispatch<React.SetStateAction<string>>;
  setCreatorId: React.Dispatch<React.SetStateAction<string>>;
  setHostOnlyControl: React.Dispatch<React.SetStateAction<boolean>>;
  setRoomHasPin: React.Dispatch<React.SetStateAction<boolean>>;
  setPinPromptState: React.Dispatch<
    React.SetStateAction<{ open: boolean; roomName: string; invalidAttempt: boolean }>
  >;
  setActivePoll: React.Dispatch<React.SetStateAction<RoomPoll | null>>;
  setRoomGameState: React.Dispatch<React.SetStateAction<BoardGameState | null>>;
  setPartyGameState: React.Dispatch<React.SetStateAction<PartyGameState | null>>;
  setPinturilloState: React.Dispatch<React.SetStateAction<PinturilloGameState | null>>;
  setPoolGameState: React.Dispatch<React.SetStateAction<Pool8BallState | null>>;
  setChapasGameState: React.Dispatch<React.SetStateAction<FutbolChapasState | null>>;
  setHeadSoccerGameState: React.Dispatch<React.SetStateAction<HeadSoccerOnlineState | null>>;
  setHeadSoccerPeerInput: React.Dispatch<
    React.SetStateAction<{ side: 0 | 1; input: HeadSoccerInput; seq: number } | null>
  >;
  setHeadSoccerSyncSnapshot: React.Dispatch<
    React.SetStateAction<{ seq: number; sim: HeadSoccerSimulation } | null>
  >;
  setPokerGameState: React.Dispatch<React.SetStateAction<PokerGameState | null>>;
  setBlackjackGameState: React.Dispatch<React.SetStateAction<BlackjackGameState | null>>;
  setMatchResponses: React.Dispatch<React.SetStateAction<RoomMatchResponsesState | null>>;
  setGameMoveError: React.Dispatch<React.SetStateAction<string | null>>;
  setParticipants: React.Dispatch<React.SetStateAction<Participant[]>>;
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  setPinnedMessage: React.Dispatch<React.SetStateAction<ChatMessage | null>>;
  setRoomQueue: React.Dispatch<React.SetStateAction<RoomQueueItem[]>>;
  setRecentRooms: React.Dispatch<React.SetStateAction<RecentRoomEntry[]>>;
  setVideoState: React.Dispatch<React.SetStateAction<VideoState>>;
  setIsPlayerClosedLocally: React.Dispatch<React.SetStateAction<boolean>>;
  setCloudFrame: React.Dispatch<React.SetStateAction<string | null>>;
  setCloudState: React.Dispatch<React.SetStateAction<CloudBrowserState | null>>;
  setUnreadChatCount: React.Dispatch<React.SetStateAction<number>>;
  setFloatingReactions: React.Dispatch<React.SetStateAction<FloatingReaction[]>>;
  setTvClaimStatus: React.Dispatch<
    React.SetStateAction<{ type: 'success' | 'error'; message: string } | null>
  >;
  setIncomingGameInvite: React.Dispatch<React.SetStateAction<IncomingGameInvite | null>>;
  setForcedOpenGame: React.Dispatch<
    React.SetStateAction<{ gameType: UnifiedGameId; seq: number } | null>
  >;
}

export function useRoomSocketEvents(opts: UseRoomSocketEventsOptions): void {
  const {
    sessionMode,
    inRoom,
    roomId,
    roomName,
    isTvMode,
    isTvPairLobby,
    tvAuthToken,
    profile,
    mobileTabRef,
    videoStateUrlRef,
    sessionPinMapRef,
    isExtractingRef,
    pendingSoloUpgradeVideoStateRef,
    recordStateInWatchHistory,
    showHostLockNotice,
    setTypingUser,
    pushNotification,
    setOnlineUsers,
    setIncomingInvite,
    setFriendAddedNotice,
    setInviteSentFeedback,
    setRoomName,
    setHostId,
    setCreatorId,
    setHostOnlyControl,
    setRoomHasPin,
    setPinPromptState,
    setActivePoll,
    setRoomGameState,
    setPartyGameState,
    setPinturilloState,
    setPoolGameState,
    setChapasGameState,
    setHeadSoccerGameState,
    setHeadSoccerPeerInput,
    setHeadSoccerSyncSnapshot,
    setPokerGameState,
    setBlackjackGameState,
    setMatchResponses,
    setGameMoveError,
    setParticipants,
    setMessages,
    setPinnedMessage,
    setRoomQueue,
    setRecentRooms,
    setVideoState,
    setIsPlayerClosedLocally,
    setCloudFrame,
    setCloudState,
    setUnreadChatCount,
    setFloatingReactions,
    setTvClaimStatus,
    setIncomingGameInvite,
    setForcedOpenGame,
    inviteFeedbackTimerRef,
    friendNoticeTimerRef,
    seenFriendNoticeBySenderRef,
    tvClaimTimerRef,
  } = opts;

  useEffect(() => {
    if (sessionMode === 'solo' || !inRoom || !roomId || isTvPairLobby) {
      return undefined;
    }

    const pinCode = sessionPinMapRef.current[roomId.toLowerCase()];
    const userParticipant: Participant = {
      id: profile.id,
      name: profile.name,
      avatar: profile.avatar,
      color: profile.color,
      role: isTvMode ? 'viewer' : 'member',
      isHost: false,
      joinedAt: Date.now(),
    };

    socketService.connect(roomId, userParticipant, roomName, {
      pin: pinCode,
      tvAuthToken: tvAuthToken || undefined,
    });

    const unsub = socketService.subscribe((ev) => {
      const p = ev.payload || {};
      switch (ev.type) {
        case 'ROOM_STATE': {
          if (typeof p.roomName === 'string' && p.roomName.trim()) {
            setRoomName(p.roomName);
            addRecentRoom({ id: roomId, name: p.roomName });
            setRecentRooms(getRecentRooms());
          }
          if (typeof p.hostId === 'string') setHostId(p.hostId);
          if (typeof p.creatorId === 'string') setCreatorId(p.creatorId);
          if (typeof p.hostOnlyControl === 'boolean') setHostOnlyControl(p.hostOnlyControl);
          if (typeof p.hasPin === 'boolean') setRoomHasPin(p.hasPin);
          if (Array.isArray(p.participants)) setParticipants(p.participants as Participant[]);
          if (Array.isArray(p.messages)) setMessages(p.messages as ChatMessage[]);
          if ('pinnedMessage' in p) setPinnedMessage((p.pinnedMessage as ChatMessage) || null);
          if (Array.isArray(p.queue)) setRoomQueue(p.queue as RoomQueueItem[]);
          if ('activePoll' in p) setActivePoll((p.activePoll as RoomPoll) || null);
          if ('boardGame' in p) setRoomGameState((p.boardGame as BoardGameState) || null);
          if ('partyGame' in p) setPartyGameState((p.partyGame as PartyGameState) || null);
          if ('pinturilloGame' in p) setPinturilloState((p.pinturilloGame as PinturilloGameState) || null);
          if ('poolGame' in p) setPoolGameState((p.poolGame as Pool8BallState) || null);
          if ('chapasGame' in p) setChapasGameState((p.chapasGame as FutbolChapasState) || null);
          if ('headSoccerGame' in p) setHeadSoccerGameState((p.headSoccerGame as HeadSoccerOnlineState) || null);
          if ('pokerGame' in p) setPokerGameState((p.pokerGame as PokerGameState) || null);
          if ('blackjackGame' in p) setBlackjackGameState((p.blackjackGame as BlackjackGameState) || null);
          if ('matchResponses' in p) setMatchResponses((p.matchResponses as RoomMatchResponsesState) || null);
          if ('cloudState' in p) setCloudState((p.cloudState as CloudBrowserState) || null);

          const pendingUpgrade = pendingSoloUpgradeVideoStateRef.current;
          if (pendingUpgrade && pendingUpgrade.mode !== 'idle') {
            pendingSoloUpgradeVideoStateRef.current = null;
            socketService.syncVideoState('change_url', pendingUpgrade, profile.name);
          } else if (p.videoState && !isExtractingRef.current) {
            const nextVideo = p.videoState as VideoState;
            videoStateUrlRef.current = nextVideo.url || '';
            setVideoState(nextVideo);
            if (nextVideo.mode !== 'idle') {
              setIsPlayerClosedLocally(false);
              recordStateInWatchHistory(nextVideo);
            }
          }
          setPinPromptState({ open: false, roomName: '', invalidAttempt: false });
          break;
        }
        case 'PARTICIPANTS_UPDATE': {
          if (Array.isArray(p.participants)) setParticipants(p.participants as Participant[]);
          if (typeof p.hostId === 'string') setHostId(p.hostId);
          break;
        }
        case 'VIDEO_SYNC': {
          if (p.videoState && !isExtractingRef.current) {
            const nextVideo = p.videoState as VideoState;
            videoStateUrlRef.current = nextVideo.url || '';
            setVideoState(nextVideo);
            if (nextVideo.mode !== 'idle') {
              setIsPlayerClosedLocally(false);
              recordStateInWatchHistory(nextVideo);
            }
          }
          break;
        }
        case 'CHAT_MESSAGE': {
          const msg = (p.message || p) as ChatMessage;
          if (msg && msg.id) {
            setMessages((prev) =>
              prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-199), msg]
            );
            if (mobileTabRef.current !== 'chat' && msg.senderId !== profile.id) {
              setUnreadChatCount((c) => c + 1);
            }
          }
          break;
        }
        case 'PINNED_MESSAGE_UPDATE': {
          setPinnedMessage((p.pinnedMessage as ChatMessage) || null);
          break;
        }
        case 'TYPING_STATE': {
          const uid = String(p.userId || '');
          if (uid && uid !== profile.id) {
            setTypingUser(uid, String(p.userName || 'Usuario'), Boolean(p.isTyping));
          }
          break;
        }
        case 'REACTION': {
          const reaction: FloatingReaction = {
            id: String(p.id || `react-${Date.now()}-${Math.random()}`),
            emoji: String(p.emoji || '🔥'),
            senderName: String(p.senderName || ''),
            x: typeof p.x === 'number' ? p.x : 15 + Math.random() * 70,
          };
          setFloatingReactions((prev) => [...prev.slice(-14), reaction]);
          window.setTimeout(() => {
            setFloatingReactions((prev) => prev.filter((r) => r.id !== reaction.id));
          }, 2600);
          break;
        }
        case 'QUEUE_UPDATE': {
          if (Array.isArray(p.queue)) setRoomQueue(p.queue as RoomQueueItem[]);
          break;
        }
        case 'POLL_UPDATE': {
          setActivePoll((p.poll as RoomPoll) || null);
          break;
        }
        case 'ROOM_PIN_REQUIRED': {
          setPinPromptState({
            open: true,
            roomName: String(p.roomName || roomName || roomId),
            invalidAttempt: Boolean(p.invalidAttempt),
          });
          break;
        }
        case 'HOST_LOCK_NOTICE': {
          showHostLockNotice(
            typeof p.hostName === 'string' ? p.hostName : undefined,
            typeof p.reason === 'string' ? p.reason : undefined
          );
          break;
        }
        case 'CLOUD_FRAME': {
          if (typeof p.frame === 'string') setCloudFrame(p.frame);
          break;
        }
        case 'CLOUD_STATE': {
          setCloudState((p.cloudState as CloudBrowserState) || null);
          break;
        }
        case 'ONLINE_USERS': {
          if (Array.isArray(p.users)) setOnlineUsers(p.users as OnlineAppUser[]);
          break;
        }
        case 'ROOM_INVITE': {
          if (p.roomId) {
            const invite = p as unknown as IncomingRoomInvite;
            setIncomingInvite(invite);
            pushNotification({
              type: 'invite',
              title: `${invite.fromName || 'Alguien'} te invitó a una sala`,
              body: invite.roomName || invite.roomId,
            });
          }
          break;
        }
        case 'FRIEND_ADDED_NOTICE': {
          const notice = p as unknown as IncomingFriendAddedNotice;
          const senderKey = String(notice.fromUserId || notice.fromName || '');
          const lastSeen = seenFriendNoticeBySenderRef.current.get(senderKey) || 0;
          if (Date.now() - lastSeen > 10_000) {
            seenFriendNoticeBySenderRef.current.set(senderKey, Date.now());
            setFriendAddedNotice(notice);
            if (friendNoticeTimerRef.current) clearTimeout(friendNoticeTimerRef.current);
            friendNoticeTimerRef.current = setTimeout(() => setFriendAddedNotice(null), 6000);
          }
          break;
        }
        case 'INVITE_SENT_OK': {
          if (typeof p.message === 'string') {
            setInviteSentFeedback(p.message);
            if (inviteFeedbackTimerRef.current) clearTimeout(inviteFeedbackTimerRef.current);
            inviteFeedbackTimerRef.current = setTimeout(() => setInviteSentFeedback(null), 3500);
          }
          break;
        }
        case 'TV_CLAIM_RESULT': {
          if (typeof p.message === 'string') {
            setTvClaimStatus({
              type: p.success ? 'success' : 'error',
              message: p.message,
            });
            if (tvClaimTimerRef.current) clearTimeout(tvClaimTimerRef.current);
            tvClaimTimerRef.current = setTimeout(() => setTvClaimStatus(null), 4000);
          }
          break;
        }
        case 'BOARD_GAME_STATE': {
          setRoomGameState((p.game as BoardGameState) || null);
          setGameMoveError(null);
          break;
        }
        case 'PARTY_GAME_STATE': {
          setPartyGameState((p.game as PartyGameState) || null);
          setGameMoveError(null);
          break;
        }
        case 'PINTURILLO_STATE': {
          setPinturilloState((p.game as PinturilloGameState) || null);
          setGameMoveError(null);
          break;
        }
        case 'POOL_GAME_STATE': {
          setPoolGameState((p.game as Pool8BallState) || null);
          setGameMoveError(null);
          break;
        }
        case 'CHAPAS_GAME_STATE': {
          setChapasGameState((p.game as FutbolChapasState) || null);
          setGameMoveError(null);
          break;
        }
        case 'HEADSOCCER_STATE': {
          setHeadSoccerGameState((p.game as HeadSoccerOnlineState) || null);
          break;
        }
        case 'HEADSOCCER_INPUT': {
          if (p.input) {
            setHeadSoccerPeerInput({
              side: p.side === 1 ? 1 : 0,
              input: p.input as HeadSoccerInput,
              seq: Number(p.seq || Date.now()),
            });
          }
          break;
        }
        case 'HEADSOCCER_SYNC': {
          if (p.sim) {
            setHeadSoccerSyncSnapshot({
              seq: Number(p.seq || Date.now()),
              sim: p.sim as HeadSoccerSimulation,
            });
          }
          break;
        }
        case 'POKER_GAME_STATE': {
          setPokerGameState((p.game as PokerGameState) || null);
          break;
        }
        case 'BLACKJACK_GAME_STATE': {
          setBlackjackGameState((p.game as BlackjackGameState) || null);
          break;
        }
        case 'MATCH_RESPONSES_UPDATE': {
          setMatchResponses((p.responses as RoomMatchResponsesState) || null);
          break;
        }
        case 'GAME_MOVE_ERROR': {
          setGameMoveError(String(p.error || p.message || 'Movimiento inválido'));
          break;
        }
        case 'GAME_INVITE': {
          if (p.gameType) {
            const invite = p as unknown as IncomingGameInvite;
            setIncomingGameInvite(invite);
            if (p.forceOpen) {
              setForcedOpenGame({
                gameType: invite.gameType as UnifiedGameId,
                seq: Date.now(),
              });
            }
          }
          break;
        }
        default:
          break;
      }
    });

    return () => {
      unsub();
    };
  }, [
    friendNoticeTimerRef,
    inRoom,
    inviteFeedbackTimerRef,
    isExtractingRef,
    isTvMode,
    isTvPairLobby,
    mobileTabRef,
    pendingSoloUpgradeVideoStateRef,
    profile.avatar,
    profile.color,
    profile.id,
    profile.name,
    pushNotification,
    recordStateInWatchHistory,
    roomId,
    roomName,
    seenFriendNoticeBySenderRef,
    sessionMode,
    sessionPinMapRef,
    setActivePoll,
    setBlackjackGameState,
    setChapasGameState,
    setCloudFrame,
    setCloudState,
    setCreatorId,
    setFloatingReactions,
    setForcedOpenGame,
    setFriendAddedNotice,
    setGameMoveError,
    setHeadSoccerGameState,
    setHeadSoccerPeerInput,
    setHeadSoccerSyncSnapshot,
    setHostId,
    setHostOnlyControl,
    setIncomingGameInvite,
    setIncomingInvite,
    setInviteSentFeedback,
    setIsPlayerClosedLocally,
    setMatchResponses,
    setMessages,
    setOnlineUsers,
    setParticipants,
    setPartyGameState,
    setPinPromptState,
    setPinnedMessage,
    setPinturilloState,
    setPokerGameState,
    setPoolGameState,
    setRecentRooms,
    setRoomGameState,
    setRoomHasPin,
    setRoomName,
    setRoomQueue,
    setTvClaimStatus,
    setTypingUser,
    setUnreadChatCount,
    setVideoState,
    showHostLockNotice,
    tvAuthToken,
    tvClaimTimerRef,
    videoStateUrlRef,
  ]);
}
