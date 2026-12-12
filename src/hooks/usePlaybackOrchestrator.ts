import { useCallback, useEffect, useRef, useState } from 'react';
import { socketService } from '../services/socket';
import { triggerHaptic } from '../utils/haptics';
import { INITIAL_VIDEO_STATE } from '../utils/appSessionHelpers';
import type { LanguageNoticePopup, VideoState, YouTubeSearchItem } from '../types';
import type {
  PlaybackCoreContext,
  PreExtractionSnapshot,
  UsePlaybackOrchestratorOptions,
} from './playback/playbackTypes';
import { useWatchHistorySync } from './playback/useWatchHistorySync';
import { useVodAndCatalaPlayback } from './playback/useVodAndCatalaPlayback';
import { useLiveAndQueuePlayback } from './playback/useLiveAndQueuePlayback';

export function usePlaybackOrchestrator(opts: UsePlaybackOrchestratorOptions) {
  const {
    sessionMode,
    profileName,
    canChangeMedia,
    canControlRoom,
    hostId,
    participants,
    isNestedSandboxFrame,
    videoStateRef,
    videoStateUrlRef,
    isCinemaModeRef,
    watchHistoryRef,
    setWatchHistory,
    setVideoState,
    isPlayerClosedLocallyRef,
    setIsPlayerClosedLocally,
    isPlayerMinimizedRef,
    setIsPlayerMinimized,
    setCinemaModePersist,
    setIsExtracting,
    isExtractingRef,
    activeSportsMatchRef,
    setActiveSportsMatch,
    activeMatchDetailsRef,
    setActiveMatchDetails,
    setShowLiveMatchDock,
    activeMovieContextRef,
    setActiveMovieContext,
    setSecondaryStream,
    setSecondaryStreams,
    setActiveAudioSlot,
    showHostLockNotice,
    scrollDesktopToPlayer,
    onRestorePlaybackOrigin,
  } = opts;

  const [extractionLabel, setExtractionLabel] = useState<string>('');
  const [extractionError, setExtractionError] = useState<string | null>(null);
  const [loadingItemId, setLoadingItemId] = useState<string | null>(null);
  const [languageNotice, setLanguageNotice] = useState<LanguageNoticePopup | null>(null);

  const extractionReqSeqRef = useRef<number>(0);
  const extractionAbortRef = useRef<AbortController | null>(null);
  const multiPresetAbortRef = useRef<AbortController | null>(null);
  const secondaryExtractAbortRef = useRef<AbortController | null>(null);
  const preExtractionSnapshotRef = useRef<PreExtractionSnapshot | null>(null);
  const languageNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const watchHistorySync = useWatchHistorySync({
    isNestedSandboxFrame,
    videoStateRef,
    watchHistoryRef,
    setWatchHistory,
  });

  useEffect(() => {
    return () => {
      extractionAbortRef.current?.abort();
      multiPresetAbortRef.current?.abort();
      secondaryExtractAbortRef.current?.abort();
      if (languageNoticeTimerRef.current) {
        clearTimeout(languageNoticeTimerRef.current);
      }
    };
  }, []);

  const clearExtractionSnapshot = useCallback(() => {
    preExtractionSnapshotRef.current = null;
  }, []);

  const showLanguageNotice = useCallback((popup: Omit<LanguageNoticePopup, 'id'>) => {
    if (languageNoticeTimerRef.current) {
      clearTimeout(languageNoticeTimerRef.current);
    }
    const id = `lang-notice-${Date.now()}`;
    setLanguageNotice({ ...popup, id });
    languageNoticeTimerRef.current = setTimeout(() => {
      setLanguageNotice((prev) => (prev?.id === id ? null : prev));
    }, 6500);
  }, []);

  const beginMediaExtraction = useCallback(() => {
    extractionAbortRef.current?.abort();
    const ctrl = new AbortController();
    extractionAbortRef.current = ctrl;
    extractionReqSeqRef.current += 1;
    const reqSeq = extractionReqSeqRef.current;

    if (!preExtractionSnapshotRef.current) {
      preExtractionSnapshotRef.current = {
        videoState: { ...videoStateRef.current },
        activeSportsMatch: activeSportsMatchRef.current,
        activeMatchDetails: activeMatchDetailsRef.current,
        activeMovieContext: activeMovieContextRef.current,
        isPlayerClosedLocally: isPlayerClosedLocallyRef.current,
        isPlayerMinimized: isPlayerMinimizedRef.current,
        isCinemaMode: isCinemaModeRef.current,
      };
    }

    isExtractingRef.current = true;
    setIsExtracting(true);
    setExtractionError(null);
    return { reqSeq, signal: ctrl.signal };
  }, [
    activeMatchDetailsRef,
    activeMovieContextRef,
    activeSportsMatchRef,
    isCinemaModeRef,
    isExtractingRef,
    isPlayerClosedLocallyRef,
    isPlayerMinimizedRef,
    setIsExtracting,
    videoStateRef,
  ]);

  const commitVideoStateSync = useCallback(
    (action: 'play' | 'pause' | 'seek' | 'change_url', nextState: VideoState) => {
      watchHistorySync.recordStateInWatchHistory(nextState);
      if (sessionMode !== 'solo') {
        socketService.syncVideoState(action, nextState, profileName);
      }
    },
    [profileName, sessionMode, watchHistorySync]
  );

  const handleSyncPlayerAction = useCallback(
    (action: 'play' | 'pause' | 'seek' | 'change_url', overrides?: Partial<VideoState>) => {
      if (!canControlRoom) {
        showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
        return;
      }
      const nextState: VideoState = {
        ...videoStateRef.current,
        ...(overrides || {}),
        isPlaying:
          action === 'play'
            ? true
            : action === 'pause'
            ? false
            : overrides?.isPlaying ?? videoStateRef.current.isPlaying,
        lastUpdated: Date.now(),
        updatedBy: profileName,
      };
      videoStateUrlRef.current = nextState.url || '';
      setVideoState(nextState);
      commitVideoStateSync(action, nextState);
    },
    [
      canControlRoom,
      commitVideoStateSync,
      hostId,
      participants,
      profileName,
      setVideoState,
      showHostLockNotice,
      videoStateRef,
      videoStateUrlRef,
    ]
  );

  const handlePlayYouTubeVideo = useCallback(
    (item: YouTubeSearchItem) => {
      if (!canChangeMedia) {
        showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
        return;
      }
      const watchUrl =
        item.url || `https://www.youtube.com/watch?v=${encodeURIComponent(item.videoId)}`;
      const nextState: VideoState = {
        mode: 'youtube',
        url: watchUrl,
        rawSourceUrl: watchUrl,
        title: item.title,
        subtitle: item.channelTitle || 'YouTube',
        poster: item.thumbnail,
        backdrop: item.thumbnail,
        currentTime: 0,
        isPlaying: true,
        isLive: Boolean(item.isLive),
        tracks: [],
        activeTrackIndex: 0,
        lastUpdated: Date.now(),
        updatedBy: profileName,
      };
      clearExtractionSnapshot();
      setActiveSportsMatch(null);
      setActiveMatchDetails(null);
      setActiveMovieContext(null);
      setShowLiveMatchDock(false);
      videoStateUrlRef.current = nextState.url;
      setVideoState(nextState);
      scrollDesktopToPlayer();
      commitVideoStateSync('change_url', nextState);
    },
    [
      canChangeMedia,
      clearExtractionSnapshot,
      commitVideoStateSync,
      hostId,
      participants,
      profileName,
      scrollDesktopToPlayer,
      setActiveMatchDetails,
      setActiveMovieContext,
      setActiveSportsMatch,
      setShowLiveMatchDock,
      setVideoState,
      showHostLockNotice,
      videoStateUrlRef,
    ]
  );

  const handleCancelMediaExtraction = useCallback(() => {
    extractionAbortRef.current?.abort();
    extractionReqSeqRef.current += 1;
    isExtractingRef.current = false;
    setIsExtracting(false);
    setExtractionError(null);
    setExtractionLabel('');
    setLoadingItemId(null);

    const snap = preExtractionSnapshotRef.current;
    preExtractionSnapshotRef.current = null;
    if (snap) {
      videoStateUrlRef.current = snap.videoState.url || '';
      setVideoState(snap.videoState);
      setActiveSportsMatch(snap.activeSportsMatch);
      setActiveMatchDetails(snap.activeMatchDetails);
      setActiveMovieContext(snap.activeMovieContext);
      setIsPlayerClosedLocally(snap.isPlayerClosedLocally);
      setIsPlayerMinimized(snap.isPlayerMinimized);
      setCinemaModePersist(snap.isCinemaMode);
    }
    onRestorePlaybackOrigin?.({ reason: 'cancel' });
  }, [
    isExtractingRef,
    onRestorePlaybackOrigin,
    setActiveMatchDetails,
    setActiveMovieContext,
    setActiveSportsMatch,
    setCinemaModePersist,
    setIsExtracting,
    setIsPlayerClosedLocally,
    setIsPlayerMinimized,
    setVideoState,
    videoStateUrlRef,
  ]);

  const handleClosePlayer = useCallback(() => {
    triggerHaptic('light');
    extractionAbortRef.current?.abort();
    multiPresetAbortRef.current?.abort();
    secondaryExtractAbortRef.current?.abort();
    extractionReqSeqRef.current += 1;
    isExtractingRef.current = false;
    setIsExtracting(false);
    setExtractionError(null);
    setLoadingItemId(null);
    setCinemaModePersist(false);
    setIsPlayerMinimized(false);
    setIsPlayerClosedLocally(true);
    setSecondaryStream(null);
    setSecondaryStreams([]);
    setActiveAudioSlot(0);
    clearExtractionSnapshot();
    onRestorePlaybackOrigin?.({ reason: 'close' });
  }, [
    clearExtractionSnapshot,
    isExtractingRef,
    onRestorePlaybackOrigin,
    setActiveAudioSlot,
    setCinemaModePersist,
    setIsExtracting,
    setIsPlayerClosedLocally,
    setIsPlayerMinimized,
    setSecondaryStream,
    setSecondaryStreams,
  ]);

  const handleStopRoomPlaybackForEveryone = useCallback(() => {
    if (!canControlRoom) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return;
    }
    handleClosePlayer();
    const idleState: VideoState = {
      ...INITIAL_VIDEO_STATE,
      lastUpdated: Date.now(),
      updatedBy: profileName,
    };
    videoStateUrlRef.current = '';
    setVideoState(idleState);
    setActiveSportsMatch(null);
    setActiveMatchDetails(null);
    setActiveMovieContext(null);
    setShowLiveMatchDock(false);
    if (sessionMode !== 'solo') {
      socketService.syncVideoState('change_url', idleState, profileName);
    }
  }, [
    canControlRoom,
    handleClosePlayer,
    hostId,
    participants,
    profileName,
    sessionMode,
    setActiveMatchDetails,
    setActiveMovieContext,
    setActiveSportsMatch,
    setShowLiveMatchDock,
    setVideoState,
    showHostLockNotice,
    videoStateUrlRef,
  ]);

  const coreContext: PlaybackCoreContext = {
    opts,
    extractionReqSeqRef,
    activeHistoryIdRef: watchHistorySync.activeHistoryIdRef,
    multiPresetAbortRef,
    secondaryExtractAbortRef,
    beginMediaExtraction,
    clearExtractionSnapshot,
    showLanguageNotice,
    setExtractionLabel,
    setExtractionError,
    setLoadingItemId,
    findSavedResumeSec: watchHistorySync.findSavedResumeSec,
    commitVideoStateSync,
  };

  const vodHandlers = useVodAndCatalaPlayback(coreContext);
  const liveAndQueueHandlers = useLiveAndQueuePlayback(coreContext, {
    handlePlayMovie: vodHandlers.handlePlayMovie,
    handleReplayHistoryItem: vodHandlers.handleReplayHistoryItem,
    handlePlayYouTubeVideo,
  });

  return {
    extractionLabel,
    setExtractionLabel,
    extractionError,
    setExtractionError,
    loadingItemId,
    languageNotice,
    setLanguageNotice,
    livePlaybackSec: watchHistorySync.livePlaybackSec,
    getLivePlaybackSec: watchHistorySync.getLivePlaybackSec,
    recordStateInWatchHistory: watchHistorySync.recordStateInWatchHistory,
    handlePlayerProgressUpdate: watchHistorySync.handlePlayerProgressUpdate,
    clearExtractionSnapshot,
    handleSyncPlayerAction,
    handlePlayYouTubeVideo,
    handleCancelMediaExtraction,
    handleClosePlayer,
    handleStopRoomPlaybackForEveryone,
    ...vodHandlers,
    ...liveAndQueueHandlers,
  };
}
