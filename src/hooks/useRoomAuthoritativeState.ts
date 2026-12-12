import { useRef, useState } from 'react';
import type { ActiveMovieContext } from '../components/MoviePlaybackDock';
import type { CatalogSection } from '../components/MediaCatalogHub';
import type { UnifiedGameId } from '../components/games/GameLogos';
import type { PartyGameState } from '../shared/partyGames';
import type { RoomMatchResponsesState } from '../shared/protocol';
import type {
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
  IncomingGameInvite,
  Participant,
  PinturilloGameState,
  PokerGameState,
  Pool8BallState,
  RoomPoll,
  RoomQueueItem,
  SecondaryStreamState,
  VideoState,
  WatchHistoryItem,
} from '../types';
import {
  INITIAL_VIDEO_STATE,
  type MobileNavTab,
} from '../utils/appSessionHelpers';

interface UseRoomAuthoritativeStateOptions {
  effectiveInitialRoom: string;
  initialDeepLinkGame: UnifiedGameId | null;
  watchHistory: WatchHistoryItem[];
  isTvPairLobby: boolean;
  savedRooms: CloudSavedRoom[];
  sessionPinMap: Record<string, string>;
  isCinemaMode: boolean;
  isPlayerMinimized: boolean;
  isPlayerClosedLocally: boolean;
}

export function useRoomAuthoritativeState({
  initialDeepLinkGame,
  watchHistory,
  isTvPairLobby,
  savedRooms,
  sessionPinMap,
  isCinemaMode,
  isPlayerMinimized,
  isPlayerClosedLocally,
}: UseRoomAuthoritativeStateOptions) {
  const [hostId, setHostId] = useState<string>('');
  const [creatorId, setCreatorId] = useState<string>('');
  const [hostOnlyControl, setHostOnlyControl] = useState<boolean>(false);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pinnedMessage, setPinnedMessage] = useState<ChatMessage | null>(null);
  const [roomQueue, setRoomQueue] = useState<RoomQueueItem[]>([]);
  const [activePoll, setActivePoll] = useState<RoomPoll | null>(null);

  const [videoState, setVideoState] = useState<VideoState>(INITIAL_VIDEO_STATE);
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [cloudFrame, setCloudFrame] = useState<string | null>(null);
  const [cloudState, setCloudState] = useState<CloudBrowserState | null>(null);

  const [secondaryStream, setSecondaryStream] = useState<SecondaryStreamState | null>(null);
  const [secondaryStreams, setSecondaryStreams] = useState<SecondaryStreamState[]>([]);
  const [activeAudioSlot, setActiveAudioSlot] = useState<number>(0);

  const [activeMovieContext, setActiveMovieContext] = useState<ActiveMovieContext | null>(null);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [floatingChatOpen, setFloatingChatOpen] = useState<boolean>(false);
  const [openQueueTrigger, setOpenQueueTrigger] = useState<number>(0);
  const [lockNoticeToast, setLockNoticeToast] = useState<string | null>(null);
  const [queueAddedNotice, setQueueAddedNotice] = useState<string | null>(null);

  const [catalogSection, setCatalogSection] = useState<CatalogSection>(
    initialDeepLinkGame ? 'games' : 'home'
  );
  const [mobileTab, setMobileTab] = useState<MobileNavTab>(
    initialDeepLinkGame ? 'games' : 'home'
  );

  // Room games state
  const [roomGameState, setRoomGameState] = useState<BoardGameState | null>(null);
  const [partyGameState, setPartyGameState] = useState<PartyGameState | null>(null);
  const [pinturilloState, setPinturilloState] = useState<PinturilloGameState | null>(null);
  const [poolGameState, setPoolGameState] = useState<Pool8BallState | null>(null);
  const [chapasGameState, setChapasGameState] = useState<FutbolChapasState | null>(null);
  const [headSoccerGameState, setHeadSoccerGameState] = useState<HeadSoccerOnlineState | null>(
    null
  );
  const [headSoccerPeerInput, setHeadSoccerPeerInput] = useState<{
    side: 0 | 1;
    input: HeadSoccerInput;
    seq: number;
  } | null>(null);
  const [headSoccerSyncSnapshot, setHeadSoccerSyncSnapshot] = useState<{
    seq: number;
    sim: HeadSoccerSimulation;
  } | null>(null);
  const [pokerGameState, setPokerGameState] = useState<PokerGameState | null>(null);
  const [blackjackGameState, setBlackjackGameState] = useState<BlackjackGameState | null>(null);
  const [matchResponses, setMatchResponses] = useState<RoomMatchResponsesState | null>(null);
  const [gameMoveError, setGameMoveError] = useState<string | null>(null);
  const [incomingGameInvite, setIncomingGameInvite] = useState<IncomingGameInvite | null>(null);
  const [forcedOpenGame, setForcedOpenGame] = useState<{
    gameType: UnifiedGameId;
    seq: number;
  } | null>(initialDeepLinkGame ? { gameType: initialDeepLinkGame, seq: 1 } : null);
  const [isInActiveGame, setIsInActiveGame] = useState<boolean>(Boolean(initialDeepLinkGame));

  // Synced refs for socket callbacks and lifecycle handlers
  const videoStateRef = useRef<VideoState>(videoState);
  videoStateRef.current = videoState;
  const videoStateUrlRef = useRef<string>(videoState.url || '');
  videoStateUrlRef.current = videoState.url || '';
  const isExtractingRef = useRef<boolean>(isExtracting);
  isExtractingRef.current = isExtracting;
  const hostIdRef = useRef<string>(hostId);
  hostIdRef.current = hostId;
  const roomQueueRef = useRef<RoomQueueItem[]>(roomQueue);
  roomQueueRef.current = roomQueue;
  const mobileTabRef = useRef<MobileNavTab>(mobileTab);
  mobileTabRef.current = mobileTab;
  const catalogSectionRef = useRef<CatalogSection>(catalogSection);
  catalogSectionRef.current = catalogSection;
  const watchHistoryRef = useRef<WatchHistoryItem[]>(watchHistory);
  watchHistoryRef.current = watchHistory;
  const isTvPairLobbyRef = useRef<boolean>(isTvPairLobby);
  isTvPairLobbyRef.current = isTvPairLobby;
  const savedRoomsRef = useRef<CloudSavedRoom[]>(savedRooms);
  savedRoomsRef.current = savedRooms;
  const sessionPinMapRef = useRef<Record<string, string>>(sessionPinMap);
  sessionPinMapRef.current = sessionPinMap;
  const isCinemaModeRef = useRef<boolean>(isCinemaMode);
  isCinemaModeRef.current = isCinemaMode;
  const isPlayerMinimizedRef = useRef<boolean>(isPlayerMinimized);
  isPlayerMinimizedRef.current = isPlayerMinimized;
  const isPlayerClosedLocallyRef = useRef<boolean>(isPlayerClosedLocally);
  isPlayerClosedLocallyRef.current = isPlayerClosedLocally;
  const activeMovieContextRef = useRef<ActiveMovieContext | null>(activeMovieContext);
  activeMovieContextRef.current = activeMovieContext;

  const activeHubGameRef = useRef<UnifiedGameId | null>(initialDeepLinkGame);
  const manualLobbyStayRef = useRef<boolean>(false);
  const hadActivePlaybackRef = useRef<boolean>(false);
  const pendingSoloUpgradeVideoStateRef = useRef<VideoState | null>(null);
  const lockToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tvClaimTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handlePlayQueueItemRef = useRef<(item: RoomQueueItem) => Promise<void>>(async () => {});

  return {
    hostId,
    setHostId,
    creatorId,
    setCreatorId,
    hostOnlyControl,
    setHostOnlyControl,
    participants,
    setParticipants,
    messages,
    setMessages,
    pinnedMessage,
    setPinnedMessage,
    roomQueue,
    setRoomQueue,
    activePoll,
    setActivePoll,
    videoState,
    setVideoState,
    isExtracting,
    setIsExtracting,
    cloudFrame,
    setCloudFrame,
    cloudState,
    setCloudState,
    secondaryStream,
    setSecondaryStream,
    secondaryStreams,
    setSecondaryStreams,
    activeAudioSlot,
    setActiveAudioSlot,
    activeMovieContext,
    setActiveMovieContext,
    floatingReactions,
    setFloatingReactions,
    unreadChatCount,
    setUnreadChatCount,
    floatingChatOpen,
    setFloatingChatOpen,
    openQueueTrigger,
    setOpenQueueTrigger,
    lockNoticeToast,
    setLockNoticeToast,
    queueAddedNotice,
    setQueueAddedNotice,
    catalogSection,
    setCatalogSection,
    mobileTab,
    setMobileTab,
    roomGameState,
    setRoomGameState,
    partyGameState,
    setPartyGameState,
    pinturilloState,
    setPinturilloState,
    poolGameState,
    setPoolGameState,
    chapasGameState,
    setChapasGameState,
    headSoccerGameState,
    setHeadSoccerGameState,
    headSoccerPeerInput,
    setHeadSoccerPeerInput,
    headSoccerSyncSnapshot,
    setHeadSoccerSyncSnapshot,
    pokerGameState,
    setPokerGameState,
    blackjackGameState,
    setBlackjackGameState,
    matchResponses,
    setMatchResponses,
    gameMoveError,
    setGameMoveError,
    incomingGameInvite,
    setIncomingGameInvite,
    forcedOpenGame,
    setForcedOpenGame,
    isInActiveGame,
    setIsInActiveGame,
    videoStateRef,
    videoStateUrlRef,
    isExtractingRef,
    hostIdRef,
    roomQueueRef,
    mobileTabRef,
    catalogSectionRef,
    watchHistoryRef,
    isTvPairLobbyRef,
    savedRoomsRef,
    sessionPinMapRef,
    isCinemaModeRef,
    isPlayerMinimizedRef,
    isPlayerClosedLocallyRef,
    activeMovieContextRef,
    activeHubGameRef,
    manualLobbyStayRef,
    hadActivePlaybackRef,
    pendingSoloUpgradeVideoStateRef,
    lockToastTimerRef,
    queueToastTimerRef,
    tvClaimTimerRef,
    handlePlayQueueItemRef,
  };
}
