import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useDriveStore } from '../store/useDriveStore';
import { useFocusTrap } from '../utils/useFocusTrap';
import { useBackInterceptor } from '../lib/backInterceptor';
import { type NativeCinemaPlayerProps, type StreamRefreshPhase } from './player/playerTypes';
import { useDirectCast } from './player/useDirectCast';
import { PlayerProSettingsModal } from './player/PlayerProSettingsModal';
import { VoiceWaveBars } from './games/GameVoiceBar';
import { resolveTrackLang } from './player/trackLabelUtils';
import { useEmbedExternalWindow } from './player/useEmbedExternalWindow';
import { usePlayerSubtitles } from './player/usePlayerSubtitles';
import { useCinemaEnginesBundle } from './player/useCinemaEnginesBundle';
import { usePlayerControls } from './player/usePlayerControls';
import { PlayerBottomControlStrip } from './player/PlayerBottomControlStrip';
import { usePlayerVideoCallbacks } from './player/usePlayerVideoCallbacks';
import { PlayerFullscreenVoiceControls } from './player/PlayerFullscreenVoiceControls';
import { useNativePlayerStageState } from './player/useNativePlayerStageState';
import { PlayerVoiceBanner } from './player/PlayerYoutubeAndVoiceAlert';
import { PlayerStripVoiceControls } from './player/PlayerStripVoiceControls';
import { PlayerViewportContent } from './player/PlayerViewportContent';
import type { GoalTimelinePin } from './player/PlayerTransportBar';
import { HalftimeChiringuitoBar } from './player/HalftimeChiringuitoBar';
import { InstantClipModal } from './player/InstantClipModal';
import {
  GoalReplaysGallery,
  type GoalReplayItem,
  type ActiveGoalSyncStatus,
} from './player/GoalReplaysGallery';
import {
  captureServerLiveWindowAsMp4,
  compileGoalHighlightsMp4,
  exportHlsBufferWindowAsMp4,
  loadPreferredClipAspect,
  loadPreferredCropMode,
  publishGoalClipToServer,
  renderClipBlobToMp4,
  RollingClipBufferController,
  savePreferredClipAspect,
  savePreferredCropMode,
  trimRenderedClipMp4,
  type ClipAspectRatio,
  type ClipCropMode,
  type GeneratedClipResult,
} from '../utils/instantClipRecorder';
import { useLiveVisualWatchdog } from '../hooks/playback/useLiveVisualWatchdog';
import type { HlsSegmentDvrBuffer } from '../utils/hlsSegmentDvrBuffer';
import { GoalAudioSyncController } from '../utils/goalAudioSpikeDetector';
import { createAudioEnergyMonitor } from '../utils/videoAudioTap';
import {
  deleteGoalReplayFromDb,
  loadGoalReplaysFromDb,
  saveGoalReplayToDb,
  updateGoalReplayInDb,
} from '../utils/goalReplaysStore';
import {
  buildCinemaProSettingsProps,
  shouldRenderBottomControlStrip,
} from './player/buildCinemaPlayerProps';
import {
  createStagePointerHandlers,
  getPlayerSectionClass,
  getStageWrapperClass,
  getStageWrapperStyle,
  usePlayerStagePrefs,
  usePlayerStageRefs,
} from './player/playerStageLayout';
import { UI_COPY } from '../utils/i18n';

export const NativeCinemaPlayer: React.FC<NativeCinemaPlayerProps> = ({
  videoState, lang, isExtracting, extractionLabel, extractionError,
  cloudFrame, cloudState, floatingReactions, onSyncAction, onSelectTrack,
  onAutoSwitchBackupTrack, onPromoteCloudStreamToNative, onOpenCatalogSection,
  onPrevEpisode, onNextEpisode, onProgressUpdate, isCinemaMode = false,
  onToggleCinemaMode, secondaryStream = null, secondaryStreams = [], activeAudioSlot = 0,
  onSetMultiAudioSlot, onSwapSecondaryStream,
  onToggleSecondaryLayout, onRetrySecondarySlot, onCloseSecondaryStream, canControlRoom = true,
  isMinimized = false, isCompressed = false, onExpandCompressed,
  onToggleMinimize, onClosePlayer, onCancelExtraction, isTvMode = false,
  roomCode, roomDisplayName, participantCount = 1, onExitTvMode,
  onOpenSmartTvModal, hasConnectedSmartTv = false, onSendTvRemoteCommand,
  languageNotice = null, onDismissLanguageNotice, messages = [],
  currentUserId = '', floatingChatOpen = false, onToggleFloatingChat,
  unreadChatCount = 0, compactVideoForMobileKeyboard = false,
  onOpenInCloudBrowser, voiceChat, onVideoEnded, sessionMode = 'party',
  onUpgradeSoloToParty, onShareCurrentMedia, matchContext = null, halftimeBreak = null,
}) => {
  const subtitleStyle = useAppStore((s) => s.subtitleStyle);
  const setSubtitleStyle = useAppStore((s) => s.setSubtitleStyle);
  const syncOffsetMs = useAppStore((s) => s.syncOffsetMs);
  const setSyncOffsetMs = useAppStore((s) => s.setSyncOffsetMs);
  const liveDvrEnabled = useAppStore((s) => s.liveDvrEnabled);
  const t = UI_COPY[lang];
  const {
    stageWrapperRef,
    videoRef,
    castBridgeVideoRef,
    hlsRef,
    ytPlayerRef,
    ytContainerId,
    isApplyingRemoteRef,
    controlsTimeoutRef,
    bufferingDelayTimerRef,
    showControlsRef,
    lastManualHideAtRef,
    lastMousePosRef,
    lastProgressEmitRef,
    streamLoadStartRef,
    qoeStartupSentForUrlRef,
    rebufferCountRef,
    smoothDriftTimerRef,
    latestCurrentTimeRef,
    autoNextTriggeredUrlRef,
    playerToast,
    showTransientToast,
  } = usePlayerStageRefs();
  const [localPlaying, setLocalPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isBuffering, setIsBuffering] = useState(false);
  const [streamRefreshPhase, setStreamRefreshPhase] = useState<StreamRefreshPhase>('idle');

  const clearBufferingIndicator = useCallback(() => {
    if (bufferingDelayTimerRef.current) {
      clearTimeout(bufferingDelayTimerRef.current);
      bufferingDelayTimerRef.current = null;
    }
    setIsBuffering(false);
    setStreamRefreshPhase('idle');
  }, []);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isInPiP, setIsInPiP] = useState(false);
  const [isHorizontalFullscreen, setIsHorizontalFullscreen] = useState(false);
  const [forceLandscapeRotation, setForceLandscapeRotation] = useState(true);
  const [viewportDims, setViewportDims] = useState<{ w: number; h: number }>(() =>
    typeof window !== 'undefined'
      ? {
          w: Math.round(window.visualViewport?.width || window.innerWidth),
          h: Math.round(window.visualViewport?.height || window.innerHeight),
        }
      : { w: 390, h: 844 }
  );
  const [showControls, setShowControls] = useState(true);
  const [qualityLevels, setQualityLevels] = useState<{ index: number; height: number; bitrate?: number }[]>([]);
  const [selectedQuality, setSelectedQuality] = useState<number>(-1);
  const [autoActiveHeight, setAutoActiveHeight] = useState<number | null>(null);
  const [hlsAudioTracks, setHlsAudioTracks] = useState<{ id: number; name: string; lang: string; default?: boolean }[]>([]);
  const [selectedHlsAudioTrack, setSelectedHlsAudioTrack] = useState<number>(-1);
  const [activeHudMenu, setActiveHudMenu] = useState<'quality' | 'audio' | 'cc' | null>(null);
  const [cloudUrlInput, setCloudUrlInput] = useState('');
  const [seekRipple, setSeekRipple] = useState<'left' | 'right' | null>(null);
  const [embedRescueDismissedUrl, setEmbedRescueDismissedUrl] = useState<string>('');
  const [showProMenu, setShowProMenu] = useState<boolean>(false);
  const [instantClipOpen, setInstantClipOpen] = useState<boolean>(false);
  const [isRecordingClip, setIsRecordingClip] = useState<boolean>(false);
  const [clipFromGoalTrigger, setClipFromGoalTrigger] = useState<boolean>(false);
  const [autoGoalClipEnabled, setAutoGoalClipEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('riffan_auto_goal_clip_v1') !== '0';
    } catch {
      return true;
    }
  });
  const [activeGoalSync, setActiveGoalSync] = useState<ActiveGoalSyncStatus | null>(null);
  const [goalCaptureFeedback, setGoalCaptureFeedback] = useState<string | null>(null);
  const [preferredClipAspect, setPreferredClipAspect] = useState<ClipAspectRatio>(() =>
    loadPreferredClipAspect()
  );
  const [preferredCropMode, setPreferredCropMode] = useState<ClipCropMode>(() =>
    loadPreferredCropMode()
  );
  const [goalReplays, setGoalReplays] = useState<GoalReplayItem[]>([]);
  const [isCapturingGoalReplay, setIsCapturingGoalReplay] = useState(false);
  const [shiftingReplayId, setShiftingReplayId] = useState<string | null>(null);
  const [trimmingReplayId, setTrimmingReplayId] = useState<string | null>(null);
  const [isCompilingHighlights, setIsCompilingHighlights] = useState(false);
  const [dvrRange, setDvrRange] = useState<{ start: number; end: number } | null>(null);
  const hlsDvrBufferRef = useRef<HlsSegmentDvrBuffer | null>(null);
  const rollingClipBufferRef = useRef<RollingClipBufferController | null>(null);
  const goalAudioSyncRef = useRef<GoalAudioSyncController | null>(null);
  const goalReplaysRef = useRef<GoalReplayItem[]>([]);
  const recordedGoalKeysRef = useRef<Set<string>>(new Set());
  const goalMatchKeyRef = useRef<string>('');
  const lastGoalSseIdRef = useRef<string>('');
  const lastVarSignalIdRef = useRef<string>('');
  const lastGoalSnapshotRef = useRef<{
    matchKey: string;
    homeScore: number;
    awayScore: number;
    goalCount: number;
  } | null>(null);
  const lastGoalScoreSigRef = useRef<string>('');
  const activeGoalSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const serverGoalFallbackTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const scheduleClearGoalSync = useCallback((expectedStage: ActiveGoalSyncStatus['stage'], delayMs: number) => {
    if (activeGoalSyncTimerRef.current) {
      clearTimeout(activeGoalSyncTimerRef.current);
    }
    activeGoalSyncTimerRef.current = setTimeout(() => {
      setActiveGoalSync((curr) => (curr?.stage === expectedStage ? null : curr));
    }, delayMs);
  }, []);
  const proMenuRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(showProMenu, () => setShowProMenu(false), proMenuRef);
  const isFullscreenLike = isFullscreen || isHorizontalFullscreen;
  const {
    batterySaverTvMode,
    setBatterySaverTvMode,
    isMuted,
    setIsMuted,
    volume,
    setVolume,
    isTouchLocked,
    setIsTouchLocked,
    tvAspectMode,
    setTvAspectMode,
    ambilightEnabled,
    setAmbilightEnabled,
    vocalBoostEnabled,
    setVocalBoostEnabled,
    playbackSpeed,
    setPlaybackSpeed,
  } = usePlayerStagePrefs({
    videoRef,
    videoUrl: videoState.url,
    videoMode: videoState.mode,
    isStageFullscreen: isTvMode || isFullscreenLike,
    isMinimized,
    forcePrimaryMuted:
      activeAudioSlot > 0 &&
      ((secondaryStreams && secondaryStreams.length > 0) || Boolean(secondaryStream)),
  });

  const [autoNextCountdown, setAutoNextCountdown] = useState<number | null>(null);
  const [autoNextCancelledForUrl, setAutoNextCancelledForUrl] = useState<string>('');

  latestCurrentTimeRef.current = currentTime;

  useEffect(() => {
    latestCurrentTimeRef.current = 0;
    setCurrentTime(0);
    setDuration(0);
    setAutoNextCountdown(null);
    setStreamError(null);
    if (!videoState.url) {
      autoNextTriggeredUrlRef.current = '';
    }
  }, [
    videoState.url,
    videoState.mode,
    videoState.seriesMeta?.tmdbId,
    videoState.seriesMeta?.season,
    videoState.seriesMeta?.episode,
  ]);

  const {
    externalWinState,
    externalTargetUrl,
    embedWatchdogPhase,
    activeEmbedInlineUrl,
    activeEmbedDirectUrl,
    lastAttemptedEmbedUrl,
    isMobileExternal,
    openControlledExternalWindow,
    handleFocusExternalWindow,
    handleCloseExternalWindow,
    handleSelectExternalServer,
    handleMarkInlineServerWorking,
    handleRetryInlineEmbed,
  } = useEmbedExternalWindow({
    videoState,
    isExtracting,
    currentTime,
    onSelectTrack,
    showTransientToast,
  });

  const { isCastingToTv, castDeviceName, handleDirectCastToTv } = useDirectCast({
    lang,
    roomCode,
    videoState,
    hasConnectedSmartTv,
    videoRef,
    castBridgeVideoRef,
    hlsRef,
    setIsMuted,
    setBatterySaverTvMode,
    showTransientToast,
    onOpenSmartTvModal,
    onSendTvRemoteCommand,
  });

  const {
    localLangPopup,
    setLocalLangPopup,
    recentIncomingChatBubble,
    setRecentIncomingChatBubble,
    triggerLocalLanguagePopup,
    scheduleHideControls,
    hideControlsImmediately,
    revealControls,
    isStageFullscreen,
    shouldRotate90,
    stageRect,
    rotatedBox,
  } = useNativePlayerStageState({
    videoState,
    cloudState,
    messages,
    currentUserId,
    floatingChatOpen,
    canControlRoom,
    isMinimized,
    isExtracting,
    showProMenu,
    currentTime,
    duration,
    autoNextCancelledForUrl,
    onNextEpisode,
    stageWrapperRef,
    videoRef,
    controlsTimeoutRef,
    showControlsRef,
    lastManualHideAtRef,
    autoNextTriggeredUrlRef,
    setShowControls,
    setIsFullscreen,
    setIsHorizontalFullscreen,
    setViewportDims,
    setAutoNextCountdown,
    setCloudUrlInput,
    isFullscreen,
    isHorizontalFullscreen,
    forceLandscapeRotation,
    viewportDims,
  });

  useEffect(() => {
    showControlsRef.current = showControls;
  }, [showControls]);

  const {
    subtitleTracks,
    activeSubId,
    parsedCues,
    subtitleTimingRate,
    setSubtitleTimingRate,
    subtitleOffsetSec,
    setSubtitleOffsetSec,
    subtitleSize,
    setSubtitleSize,
    subtitleFileInputRef,
    handleSelectSubtitleTrack,
    handleUploadLocalSubtitle,
  } = usePlayerSubtitles({
    videoState,
    lang,
    showTransientToast,
    onResetMenus: () => {
      setShowProMenu(false);
      setActiveHudMenu(null);
    },
  });

  const { toggleVocalBoost } = useCinemaEnginesBundle({
    lang,
    videoState,
    isExtracting,
    stageWrapperRef,
    videoRef,
    hlsRef,
    hlsDvrBufferRef,
    ytPlayerRef,
    ytContainerId,
    isApplyingRemoteRef,
    streamLoadStartRef,
    qoeStartupSentForUrlRef,
    rebufferCountRef,
    smoothDriftTimerRef,
    subtitleTracks,
    activeSubId,
    ambilightEnabled,
    vocalBoostEnabled,
    setVocalBoostEnabled,
    isMinimized,
    isCompressed,
    isTvMode,
    isStageFullscreen,
    isCinemaMode,
    isCastingToTv,
    hasConnectedSmartTv,
    batterySaverTvMode,
    setBatterySaverTvMode,
    localPlaying,
    currentTime,
    duration,
    playbackSpeed,
    syncOffsetMs,
    setVolume,
    setIsMuted,
    setTvAspectMode,
    setShowControls,
    setAmbilightEnabled,
    setIsInPiP,
    setIsBuffering,
    setStreamRefreshPhase,
    clearBufferingIndicator,
    setStreamError,
    setQualityLevels,
    setSelectedQuality,
    setAutoActiveHeight,
    setHlsAudioTracks,
    setSelectedHlsAudioTrack,
    setActiveHudMenu,
    setLocalPlaying,
    handleSelectSubtitleTrack,
    scheduleHideControls,
    showTransientToast,
    onSelectTrack,
    onAutoSwitchBackupTrack,
    onExitTvMode,
    onNextEpisode,
    onSyncAction,
  });

  const {
    handleSelectSpeed,
    handleTogglePlay,
    handleSeekRelative,
    handleVideoSurfaceTap,
    handleToggleMute,
    handleVolumeSlider,
    handleScrub,
    handleToggleFullscreen,
    handleToggleLandscapeRotation,
    handleTogglePiP,
    handleChangeQuality,
    handleSelectHlsAudioTrack,
    handleForceReloadStream,
    handleQuickLanguageSwitch,
    handleJumpToLive,
  } = usePlayerControls({
    lang,
    videoState,
    stageWrapperRef,
    videoRef,
    hlsRef,
    hlsDvrBufferRef,
    onRequestEvictedDvrReplay: (targetSec: number) => {
      void handleEvictedDvrSeekReplay(targetSec);
    },
    ytPlayerRef,
    showControlsRef,
    lastMousePosRef,
    isMinimized,
    isTvMode,
    isCinemaMode,
    isMuted,
    setIsMuted,
    setVolume,
    localPlaying,
    setLocalPlaying,
    currentTime,
    setCurrentTime,
    duration,
    isFullscreen,
    setIsFullscreen,
    isHorizontalFullscreen,
    setIsHorizontalFullscreen,
    forceLandscapeRotation,
    setForceLandscapeRotation,
    setViewportDims,
    setIsInPiP,
    qualityLevels,
    setSelectedQuality,
    hlsAudioTracks,
    setSelectedHlsAudioTrack,
    setActiveHudMenu,
    setStreamError,
    setPlaybackSpeed,
    setSeekRipple,
    subtitleTracks,
    activeSubId,
    handleSelectSubtitleTrack,
    revealControls,
    hideControlsImmediately,
    showTransientToast,
    triggerLocalLanguagePopup,
    onSyncAction,
    onSelectTrack,
    onToggleCinemaMode,
    onToggleMinimize,
  });

  const fullscreenExitRef = useRef<(() => void) | null>(null);
  fullscreenExitRef.current = () => {
    void handleToggleFullscreen();
  };

  useEffect(() => {
    useAppStore.getState().setPlayerFullscreenStage(
      isFullscreenLike && !isTvMode && !isMinimized,
      () => fullscreenExitRef.current?.()
    );
    return () => {
      useAppStore.getState().setPlayerFullscreenStage(false, null);
    };
  }, [isFullscreenLike, isTvMode, isMinimized]);

  useBackInterceptor(
    instantClipOpen && !isRecordingClip,
    'player-instant-clip',
    () => setInstantClipOpen(false),
    { priority: 31 }
  );

  useBackInterceptor(
    showProMenu,
    'player-pro-settings',
    () => setShowProMenu(false),
    { priority: 30 }
  );

  useBackInterceptor(
    activeHudMenu !== null,
    'player-hud-menu',
    () => setActiveHudMenu(null),
    { priority: 29 }
  );

  useBackInterceptor(
    isHorizontalFullscreen && !isTvMode && !isMinimized,
    'player-horizontal-fullscreen',
    () => {
      void handleToggleFullscreen();
    },
    { priority: 21 }
  );

  const videoCallbacks = usePlayerVideoCallbacks({
    videoState,
    isTvMode,
    isExtracting,
    playbackSpeed,
    currentTime,
    activeSubId,
    autoNextCancelledForUrl,
    cloudUrlInput,
    videoRef,
    autoNextTriggeredUrlRef,
    latestCurrentTimeRef,
    showControlsRef,
    lastProgressEmitRef,
    bufferingDelayTimerRef,
    controlsTimeoutRef,
    qoeStartupSentForUrlRef,
    streamLoadStartRef,
    rebufferCountRef,
    setAutoNextCountdown,
    setCurrentTime,
    setDuration,
    setIsBuffering,
    setStreamRefreshPhase,
    setLocalPlaying,
    setStreamError,
    setShowControls,
    setIsMuted,
    setVolume,
    clearBufferingIndicator,
    scheduleHideControls,
    onVideoEnded,
    onNextEpisode,
    canControlRoom,
    onProgressUpdate,
  });

  const wrappedVideoCallbacks = {
    ...videoCallbacks,
    onPlaying: (e: React.SyntheticEvent<HTMLVideoElement>) => {
      videoCallbacks.onPlaying(e);
      if (localLangPopup?.type === 'connecting') {
        triggerLocalLanguagePopup({
          type: 'success',
          title: localLangPopup.title.replace(/^⏳\s*/, '✓ '),
          subtitle: localLangPopup.subtitle,
        });
      } else if (languageNotice?.type === 'connecting') {
        const confirmedTitle = languageNotice.title.replace(/^⏳\s*/, '✓ ');
        const confirmedSub = languageNotice.subtitle;
        onDismissLanguageNotice?.();
        triggerLocalLanguagePopup({
          type: 'success',
          title: confirmedTitle,
          subtitle: confirmedSub,
        });
      }
    },
  };

  useEffect(() => {
    if (streamError && languageNotice?.type === 'connecting') {
      onDismissLanguageNotice?.();
    }
  }, [streamError, languageNotice?.type, onDismissLanguageNotice]);

  const canUseNativePiPOrCast = videoState.mode === 'hls' || videoState.mode === 'direct';
  const activeLanguagePopup =
    streamError && (localLangPopup || languageNotice)?.type === 'connecting'
      ? null
      : localLangPopup || languageNotice;
  const activeTrackObj = videoState.tracks?.[videoState.activeTrackIndex];
  const activeTrackLangCode = resolveTrackLang(activeTrackObj, {
    subtitle: videoState.subtitle,
    title: videoState.title,
  });

  const fullscreenVoiceSlot =
    !isTvMode && (isFullscreen || isHorizontalFullscreen) && voiceChat ? (
      <PlayerFullscreenVoiceControls lang={lang} voiceChat={voiceChat} compact={shouldRotate90} />
    ) : null;

  const stripVoiceSlot = voiceChat ? (
    <PlayerStripVoiceControls
      lang={lang}
      voiceChat={voiceChat}
      waveSlot={
        <VoiceWaveBars
          active={
            !voiceChat.isMuted &&
            (voiceChat.localAudioLevel > 0.06 || voiceChat.speakingUserIds.length > 0)
          }
          level={voiceChat.localAudioLevel}
          size="sm"
        />
      }
    />
  ) : null;

  const { visualStatusByUrl } = useLiveVisualWatchdog({
    videoState,
    matchContext,
    isMinimized,
    onSelectTrack,
    onSlateStuck: (reason) => {
      try {
        videoRef.current?.pause();
      } catch {
        // ignore
      }
      setLocalPlaying(false);
      setStreamError(reason);
    },
    showTransientToast,
  });

  const currentMatchStorageKey = matchContext
    ? `${matchContext.homeTeam}__${matchContext.awayTeam}`
    : videoState.url || 'riffan_live_stream';

  const buildBroadcastScorebugLabel = useCallback(
    (overrideHome?: string, overrideAway?: string, overrideClock?: string): string => {
      if (!matchContext) return '';
      const hAbbr = (
        matchContext.homeShort ||
        matchContext.homeTeam.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3) ||
        'LOC'
      ).toUpperCase();
      const aAbbr = (
        matchContext.awayShort ||
        matchContext.awayTeam.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3) ||
        'VIS'
      ).toUpperCase();
      const hScore = overrideHome ?? matchContext.homeScore ?? '-';
      const aScore = overrideAway ?? matchContext.awayScore ?? '-';
      const clock = overrideClock || matchContext.statusLabel || '';
      return clock ? `${hAbbr} ${hScore} - ${aScore} ${aAbbr} · ${clock}` : `${hAbbr} ${hScore} - ${aScore} ${aAbbr}`;
    },
    [matchContext]
  );

  const revokeReplayUrls = (item: GoalReplayItem) => {
    if (item.clip.blobUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(item.clip.blobUrl);
    }
    if (item.clip.posterUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(item.clip.posterUrl);
    }
  };

  const addGoalReplayFromClip = useCallback(
    (
      clip: GeneratedClipResult,
      meta: {
        title: string;
        minuteLabel: string;
        scoreLabel: string;
        source: 'auto_goal' | 'manual_goal';
        captureCenterMs?: number;
      }
    ) => {
      // Clone ObjectURLs independently so closing/cleaning modals cannot revoke gallery URLs
      const clonedUrl = URL.createObjectURL(clip.blob);
      const clonedPosterUrl = clip.posterBlob ? URL.createObjectURL(clip.posterBlob) : undefined;
      const itemId = `goal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const item: GoalReplayItem = {
        id: itemId,
        title: meta.title,
        minuteLabel: meta.minuteLabel,
        scoreLabel: meta.scoreLabel,
        createdAt: Date.now(),
        source: meta.source,
        captureCenterMs: meta.captureCenterMs,
        clip: {
          ...clip,
          blobUrl: clonedUrl,
          posterUrl: clonedPosterUrl,
        },
      };
      setGoalReplays((prev) => {
        const next = [item, ...prev].slice(0, 14);
        const trimmed = prev.slice(13);
        for (const old of trimmed) {
          revokeReplayUrls(old);
        }
        goalReplaysRef.current = next;
        return next;
      });
      void saveGoalReplayToDb(currentMatchStorageKey, item);

      // Publish clip in background so /gol/:clipId share links work seamlessly across devices
      if (!item.clip.sharedId && item.clip.blob.size > 1024) {
        const matchLabel = matchContext
          ? `${matchContext.homeShort || matchContext.homeTeam} vs ${matchContext.awayShort || matchContext.awayTeam}`
          : videoState.title || 'RiffanTV';
        void publishGoalClipToServer({
          clip: item.clip,
          requestedId: itemId,
          title: item.title,
          matchTitle: matchLabel,
          minuteLabel: item.minuteLabel,
          scoreLabel: item.scoreLabel,
        }).then((pub) => {
          if (!pub?.clipId) return;
          setGoalReplays((prev) => {
            const next = prev.map((r) =>
              r.id === itemId ? { ...r, clip: { ...r.clip, sharedId: pub.clipId } } : r
            );
            goalReplaysRef.current = next;
            return next;
          });
          const latest = goalReplaysRef.current.find((r) => r.id === itemId);
          if (latest) {
            void updateGoalReplayInDb(itemId, { clip: latest.clip });
          }
        });
      }

      const driveState = useDriveStore.getState();
      if (
        driveState.autoSaveToDrive &&
        driveState.isConnected &&
        item.clip.blob &&
        item.clip.blob.size > 4096
      ) {
        void driveState.uploadBlobToDrive({
          blob: item.clip.blob,
          title: item.title,
          fileName: item.clip.fileName,
          folderKind: meta.minuteLabel === 'HIGHLIGHTS' ? 'match_recaps' : 'goals',
          riffanRefId: item.id,
          silent: true,
        });
      }
    },
    [currentMatchStorageKey, matchContext, videoState.title]
  );

  const handleSaveReplayToDrive = useCallback(
    async (item: GoalReplayItem) => {
      const drive = useDriveStore.getState();
      if (!drive.isConnected) {
        await drive.connectDrive();
        if (!useDriveStore.getState().isConnected) return;
      }
      const folderKind =
        item.minuteLabel === 'HIGHLIGHTS' ? 'match_recaps' : 'goals';
      if (item.clip.blob && item.clip.blob.size > 4096) {
        await useDriveStore.getState().uploadBlobToDrive({
          blob: item.clip.blob,
          title: item.title,
          fileName: item.clip.fileName,
          folderKind,
          riffanRefId: item.id,
        });
      } else if (item.clip.blobUrl) {
        await useDriveStore.getState().uploadUrlToDrive({
          videoUrl: item.clip.blobUrl,
          title: item.title,
          fileName: item.clip.fileName,
          folderKind,
          riffanRefId: item.id,
        });
      }
    },
    []
  );

  const handleDeleteGoalReplay = useCallback((id: string) => {
    setGoalReplays((prev) => {
      const target = prev.find((r) => r.id === id);
      if (target) {
        revokeReplayUrls(target);
      }
      const next = prev.filter((r) => r.id !== id);
      goalReplaysRef.current = next;
      return next;
    });
    void deleteGoalReplayFromDb(id);
    if (id.startsWith('bg_')) {
      void fetch(`/api/clips/auto-goals/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
    }
  }, []);

  const captureGoalToGallery = useCallback(
    async (opts?: {
      minuteLabel?: string;
      scorerLabel?: string;
      homeScore?: string;
      awayScore?: string;
      goalKey?: string;
      source?: 'auto_goal' | 'manual_goal';
      centerTimestampMs?: number;
      centerMediaTimeSec?: number;
      openModalIfBufferEmpty?: boolean;
    }) => {
      if (opts?.goalKey) {
        if (recordedGoalKeysRef.current.has(opts.goalKey)) return;
        recordedGoalKeysRef.current.add(opts.goalKey);
      }

      const hlsBuf = hlsDvrBufferRef.current;
      const hlsBufferedSec = hlsBuf?.getBufferedSeconds() || 0;
      const rollingCtrl = rollingClipBufferRef.current;
      const rollingBufferedSec = rollingCtrl?.getBufferedSeconds() || 0;
      const canServerLiveFallback =
        Boolean(videoState.isLive && videoState.url) &&
        (videoState.mode === 'hls' || videoState.mode === 'direct');

      if (
        hlsBufferedSec < 5 &&
        (!rollingCtrl || rollingBufferedSec < 5) &&
        !canServerLiveFallback
      ) {
        if (opts?.goalKey) {
          recordedGoalKeysRef.current.delete(opts.goalKey);
        }
        setGoalCaptureFeedback(
          'Aún no hay suficientes segundos grabados de la señal. Espera unos instantes y pulsa Capturar gol.'
        );
        if (opts?.openModalIfBufferEmpty) {
          setClipFromGoalTrigger(false);
          setInstantClipOpen(true);
        } else {
          scheduleClearGoalSync('audio_sync', 1500);
        }
        return;
      }
      setGoalCaptureFeedback(null);

      const ratio = loadPreferredClipAspect();
      const activeCrop = loadPreferredCropMode();
      setPreferredClipAspect(ratio);
      setPreferredCropMode(activeCrop);
      const matchName = matchContext
        ? `${matchContext.homeShort || matchContext.homeTeam} vs ${matchContext.awayShort || matchContext.awayTeam}`
        : videoState.title || 'RiffanTV';
      const minuteLabel = opts?.minuteLabel || matchContext?.statusLabel || 'EN VIVO';
      const hScore = opts?.homeScore ?? matchContext?.homeScore ?? '-';
      const aScore = opts?.awayScore ?? matchContext?.awayScore ?? '-';
      const scoreLabel = `${hScore}-${aScore}`;
      const scorebugLabel = buildBroadcastScorebugLabel(hScore, aScore, minuteLabel);
      const title = opts?.scorerLabel ? `Gol · ${opts.scorerLabel}` : `Gol · ${matchName}`;

      // Check passive acoustic crowd-roar memory if user manually tapped Capture Goal
      const recentAudioRoar =
        opts?.centerTimestampMs === undefined && opts?.centerMediaTimeSec === undefined
          ? goalAudioSyncRef.current?.getLatestSignificantRoarPeak(50_000)
          : null;
      const effectiveCenterMs = opts?.centerTimestampMs ?? recentAudioRoar?.timestampMs;
      const effectiveMediaSec = opts?.centerMediaTimeSec ?? recentAudioRoar?.mediaTimeSec;
      const useServerAudioAutoCenter =
        effectiveCenterMs === undefined && effectiveMediaSec === undefined;

      setIsCapturingGoalReplay(true);
      setActiveGoalSync((curr) => {
        if (!curr) {
          return {
            goalKey: opts?.goalKey || `goal_${Date.now()}`,
            minuteLabel,
            scorerLabel: opts?.scorerLabel,
            homeScore: String(hScore),
            awayScore: String(aScore),
            statusLabel: 'Generando repetición MP4 con marcador...',
            stage: 'rendering',
            timestamp: Date.now(),
          };
        }
        return {
          ...curr,
          minuteLabel: opts?.minuteLabel || curr.minuteLabel,
          scorerLabel: opts?.scorerLabel || curr.scorerLabel,
          stage: 'rendering',
          statusLabel: 'Generando repetición MP4 oficial...',
        };
      });
      try {
        let clip: GeneratedClipResult;
        let resolvedCenterMs: number | undefined = effectiveCenterMs;

        if (hlsBuf && hlsBufferedSec >= 5) {
          const hlsRes = await exportHlsBufferWindowAsMp4({
            hlsBuffer: hlsBuf,
            aspectRatio: ratio,
            cropMode: activeCrop,
            autoCenterAudio: useServerAudioAutoCenter,
            title: `${matchName} ${scoreLabel}`,
            scoreLabel: scorebugLabel,
            centerTimestampMs: effectiveCenterMs,
            centerMediaTimeSec: effectiveMediaSec,
            preSec: 18,
            postSec: 10,
            fromEndSec:
              effectiveCenterMs !== undefined || effectiveMediaSec !== undefined ? undefined : 28,
          });
          clip = hlsRes;
          resolvedCenterMs = hlsRes.centerTimestampMs;
        } else if (rollingCtrl && rollingBufferedSec >= 5) {
          clip = await rollingCtrl.exportLastSecondsAsMp4({
            seconds: 28,
            aspectRatio: ratio,
            title: `${matchName} ${scoreLabel}`,
          });
          resolvedCenterMs = Date.now() - 14_000;
        } else if (canServerLiveFallback) {
          clip = await captureServerLiveWindowAsMp4({
            streamUrl: videoState.url,
            aspectRatio: ratio,
            cropMode: activeCrop,
            title,
            matchTitle: matchName,
            scoreLabel: scorebugLabel || scoreLabel,
            minuteLabel,
            durationSec: 28,
          });
          resolvedCenterMs = Date.now() - 14_000;
        } else {
          return;
        }

        addGoalReplayFromClip(clip, {
          title,
          minuteLabel,
          scoreLabel,
          source: opts?.source || 'manual_goal',
          captureCenterMs: resolvedCenterMs,
        });
        URL.revokeObjectURL(clip.blobUrl);
        if (clip.posterUrl) URL.revokeObjectURL(clip.posterUrl);

        setActiveGoalSync((curr) => {
          if (!curr) return null;
          return {
            ...curr,
            stage: 'saved',
            statusLabel: '✓ ¡Gol guardado en la galería!',
          };
        });
        scheduleClearGoalSync('saved', 8_000);

        if (opts?.source === 'manual_goal') {
          showTransientToast(`⚽ Gol guardado en la galería (${ratio})`);
        }
      } catch {
        if (opts?.goalKey) {
          recordedGoalKeysRef.current.delete(opts.goalKey);
        }
        setGoalCaptureFeedback(
          'No se pudo generar el clip MP4 de esta señal. Pulsa "Capturar gol" para reintentar.'
        );
        scheduleClearGoalSync('rendering', 1_200);
        if (opts?.openModalIfBufferEmpty) {
          setClipFromGoalTrigger(false);
          setInstantClipOpen(true);
        }
      } finally {
        setIsCapturingGoalReplay(false);
      }
    },
    [
      matchContext,
      videoState.title,
      videoState.isLive,
      videoState.url,
      videoState.mode,
      buildBroadcastScorebugLabel,
      addGoalReplayFromClip,
      showTransientToast,
      scheduleClearGoalSync,
    ]
  );

  const handleChangeAspectRatioPref = useCallback((aspect: ClipAspectRatio) => {
    savePreferredClipAspect(aspect);
    setPreferredClipAspect(aspect);
  }, []);

  const handleChangeCropModePref = useCallback((mode: ClipCropMode) => {
    savePreferredCropMode(mode);
    setPreferredCropMode(mode);
  }, []);

  const handleTrimGoalReplay = useCallback(
    async (id: string, startSec: number, endSec: number) => {
      const target = goalReplaysRef.current.find((r) => r.id === id);
      if (!target) return;
      setTrimmingReplayId(id);
      try {
        const trimmed = await trimRenderedClipMp4({
          clipId: target.clip.sharedId,
          clip: target.clip,
          startSec,
          endSec,
        });
        const freshUrl = URL.createObjectURL(trimmed.blob);
        const freshPosterUrl = trimmed.posterBlob ? URL.createObjectURL(trimmed.posterBlob) : undefined;
        URL.revokeObjectURL(trimmed.blobUrl);
        if (trimmed.posterUrl) URL.revokeObjectURL(trimmed.posterUrl);

        const nextClip: GeneratedClipResult = {
          ...trimmed,
          blobUrl: freshUrl,
          posterUrl: freshPosterUrl,
          sharedId: undefined,
        };

        setGoalReplays((prev) => {
          const updated = prev.map((r) => {
            if (r.id !== id) return r;
            revokeReplayUrls(r);
            return { ...r, clip: nextClip };
          });
          goalReplaysRef.current = updated;
          return updated;
        });
        void updateGoalReplayInDb(id, { clip: nextClip });

        // Re-publish updated trimmed clip silently for fresh /gol link
        const matchLabel = matchContext
          ? `${matchContext.homeShort || matchContext.homeTeam} vs ${matchContext.awayShort || matchContext.awayTeam}`
          : videoState.title || 'RiffanTV';
        void publishGoalClipToServer({
          clip: nextClip,
          requestedId: target.id,
          title: target.title,
          matchTitle: matchLabel,
          minuteLabel: target.minuteLabel,
          scoreLabel: target.scoreLabel,
        }).then((pub) => {
          if (!pub?.clipId) return;
          setGoalReplays((prev) => {
            const updated = prev.map((r) =>
              r.id === id ? { ...r, clip: { ...r.clip, sharedId: pub.clipId } } : r
            );
            goalReplaysRef.current = updated;
            return updated;
          });
        });

        showTransientToast(`✂️ Clip recortado (${Math.round(endSec - startSec)}s)`);
      } catch {
        showTransientToast('No se pudo recortar el clip seleccionado');
      } finally {
        setTrimmingReplayId(null);
      }
    },
    [matchContext, videoState.title, showTransientToast]
  );

  const handleCompileHighlights = useCallback(async () => {
    const valid = goalReplaysRef.current.filter((r) => !r.isDisallowedVar);
    if (valid.length < 2) {
      showTransientToast('Necesitas al menos 2 goles válidos para compilar el resumen');
      return;
    }

    setIsCompilingHighlights(true);
    try {
      const matchName = matchContext
        ? `${matchContext.homeShort || matchContext.homeTeam} vs ${matchContext.awayShort || matchContext.awayTeam}`
        : videoState.title || 'RiffanTV';

      const parseSortMinute = (lbl?: string): number | null => {
        const s = String(lbl || '').trim();
        const m = s.match(/(\d{1,3})\s*(?:\+\s*(\d{1,2}))?/);
        if (!m) return null;
        return Number.parseInt(m[1], 10) + (m[2] ? Number.parseInt(m[2], 10) * 0.01 : 0);
      };
      const parseSortScoreSum = (lbl?: string): number | null => {
        const m = String(lbl || '').match(/(\d+)\s*[-:]\s*(\d+)/);
        if (!m) return null;
        return Number.parseInt(m[1], 10) + Number.parseInt(m[2], 10);
      };
      const ordered = [...valid].sort((a, b) => {
        const minA = parseSortMinute(a.minuteLabel);
        const minB = parseSortMinute(b.minuteLabel);
        if (minA !== null && minB !== null && minA !== minB) return minA - minB;
        const sumA = parseSortScoreSum(a.scoreLabel);
        const sumB = parseSortScoreSum(b.scoreLabel);
        if (sumA !== null && sumB !== null && sumA !== sumB) return sumA - sumB;
        return a.createdAt - b.createdAt;
      });
      const clipIds: string[] = [];
      const chapterLabels: string[] = [];
      for (const item of ordered) {
        const chap = [item.minuteLabel, item.scoreLabel, item.title.replace(/^Gol\s*·\s*/i, '')]
          .filter(Boolean)
          .join(' · ')
          .trim();
        if (item.clip.sharedId) {
          clipIds.push(item.clip.sharedId);
          chapterLabels.push(chap);
        } else if (item.clip.blob && item.clip.blob.size > 1024) {
          const pub = await publishGoalClipToServer({
            clip: item.clip,
            requestedId: item.id,
            title: item.title,
            matchTitle: matchName,
            minuteLabel: item.minuteLabel,
            scoreLabel: item.scoreLabel,
          });
          if (pub?.clipId) {
            clipIds.push(pub.clipId);
            chapterLabels.push(chap);
          }
        }
      }

      if (clipIds.length === 0 || (clipIds.length < 2 && valid.length < 2)) {
        showTransientToast('Sincroniza o espera unos segundos para compilar los goles');
        return;
      }

      const hScore = matchContext?.homeScore ?? '-';
      const aScore = matchContext?.awayScore ?? '-';
      const compiled = await compileGoalHighlightsMp4({
        clipIds,
        title: `Resumen · ${matchName}`,
        matchTitle: matchName,
        scoreLabel: `${hScore}-${aScore}`,
        aspectRatio: preferredClipAspect,
        resolution: '720p',
        chapterLabels,
        transitionSec: 0.5,
      });

      addGoalReplayFromClip(compiled, {
        title: `Resumen (${clipIds.length} goles)`,
        minuteLabel: 'HIGHLIGHTS',
        scoreLabel: `${hScore}-${aScore}`,
        source: 'manual_goal',
      });
      URL.revokeObjectURL(compiled.blobUrl);
      if (compiled.posterUrl) URL.revokeObjectURL(compiled.posterUrl);
      const missingNotice =
        compiled.missingClipsCount && compiled.missingClipsCount > 0
          ? ` · ${compiled.missingClipsCount} caducados omitidos`
          : '';
      showTransientToast(
        `🎬 Resumen compilado (${clipIds.length} goles · ${preferredClipAspect}${missingNotice})`
      );
    } catch {
      showTransientToast('No se pudo compilar el resumen del partido');
    } finally {
      setIsCompilingHighlights(false);
    }
  }, [matchContext, videoState.title, preferredClipAspect, addGoalReplayFromClip, showTransientToast]);

  const handleShiftGoalReplay = useCallback(
    async (id: string, deltaSec: number) => {
      const target = goalReplaysRef.current.find((r) => r.id === id);
      const hlsBuf = hlsDvrBufferRef.current;
      if (!target || !hlsBuf || !target.captureCenterMs) {
        showTransientToast('Ajuste ±10s disponible con el buffer HLS activo en directo');
        return;
      }

      const nextCenterMs = Math.min(Date.now(), target.captureCenterMs + deltaSec * 1000);
      setShiftingReplayId(id);
      try {
        const matchName = matchContext
          ? `${matchContext.homeShort || matchContext.homeTeam} vs ${matchContext.awayShort || matchContext.awayTeam}`
          : videoState.title || 'RiffanTV';
        const scorebugLabel = buildBroadcastScorebugLabel(undefined, undefined, target.minuteLabel);
        const reclipped = await exportHlsBufferWindowAsMp4({
          hlsBuffer: hlsBuf,
          aspectRatio: target.clip.aspectRatio,
          cropMode: target.clip.cropMode || loadPreferredCropMode(),
          title: `${matchName} ${target.scoreLabel}`,
          scoreLabel: scorebugLabel,
          centerTimestampMs: nextCenterMs,
          preSec: 18,
          postSec: 10,
        });

        const freshUrl = URL.createObjectURL(reclipped.blob);
        const freshPosterUrl = reclipped.posterBlob
          ? URL.createObjectURL(reclipped.posterBlob)
          : undefined;
        URL.revokeObjectURL(reclipped.blobUrl);
        if (reclipped.posterUrl) URL.revokeObjectURL(reclipped.posterUrl);

        const nextClip: GeneratedClipResult = {
          ...reclipped,
          blobUrl: freshUrl,
          posterUrl: freshPosterUrl,
        };

        setGoalReplays((prev) => {
          const updated = prev.map((r) => {
            if (r.id !== id) return r;
            revokeReplayUrls(r);
            return {
              ...r,
              captureCenterMs: reclipped.centerTimestampMs,
              clip: nextClip,
            };
          });
          goalReplaysRef.current = updated;
          return updated;
        });

        void updateGoalReplayInDb(id, {
          captureCenterMs: reclipped.centerTimestampMs,
          clip: nextClip,
        });
        showTransientToast(`✂️ Clip ajustado ${deltaSec > 0 ? '+10s' : '-10s'}`);
      } catch {
        showTransientToast('No hay suficientes segmentos para desplazar más esa ventana');
      } finally {
        setShiftingReplayId(null);
      }
    },
    [matchContext, videoState.title, buildBroadcastScorebugLabel, showTransientToast]
  );

  const handleEvictedDvrSeekReplay = useCallback(
    async (targetSec: number) => {
      const hlsBuf = hlsDvrBufferRef.current;
      if (!hlsBuf || !hlsBuf.hasMediaTime(targetSec)) return;
      const ratio = loadPreferredClipAspect();
      const matchName = matchContext
        ? `${matchContext.homeShort || matchContext.homeTeam} vs ${matchContext.awayShort || matchContext.awayTeam}`
        : videoState.title || 'RiffanTV';
      const scorebugLabel = buildBroadcastScorebugLabel();

      setIsCapturingGoalReplay(true);
      showTransientToast('⏪ Recuperando fragmento DVR desde caché móvil...');
      try {
        const extracted = await hlsBuf.extractWindowBlob({
          targetMediaTimeSec: targetSec,
          durationSec: 45,
        });
        const baseName = `riffantv_dvr_${Date.now()}`;
        const rendered = await renderClipBlobToMp4({
          blob: extracted.blob,
          aspectRatio: ratio,
          title: `${matchName} DVR`,
          scoreLabel: scorebugLabel,
          fileNameBase: baseName,
          alreadyWatermarked: false,
          inputFormat: extracted.inputFormat,
          startOffsetSec: extracted.startOffsetSec,
          durationSec: 45,
        });
        if (!rendered.isMp4) return;
        const resultClip: GeneratedClipResult = {
          blob: rendered.blob,
          blobUrl: URL.createObjectURL(rendered.blob),
          fileName: `${baseName}.mp4`,
          durationSec: rendered.durationSec || 45,
          aspectRatio: ratio,
          isMp4: true,
          posterBlob: rendered.posterBlob,
          posterUrl: rendered.posterUrl,
        };
        addGoalReplayFromClip(resultClip, {
          title: `DVR Retroceso · ${matchName}`,
          minuteLabel: 'DVR 10m',
          scoreLabel:
            matchContext?.homeScore !== undefined && matchContext?.awayScore !== undefined
              ? `${matchContext.homeScore}-${matchContext.awayScore}`
              : 'DVR',
          source: 'manual_goal',
          captureCenterMs: extracted.centerTimestampMs,
        });
        URL.revokeObjectURL(resultClip.blobUrl);
        if (resultClip.posterUrl) URL.revokeObjectURL(resultClip.posterUrl);
        showTransientToast('✓ Repetición DVR guardada en la galería inferior');
      } catch {
        showTransientToast('Ese instante DVR ya expiró del buffer local');
      } finally {
        setIsCapturingGoalReplay(false);
      }
    },
    [matchContext, videoState.title, buildBroadcastScorebugLabel, addGoalReplayFromClip, showTransientToast]
  );

  const toggleAutoGoalClip = useCallback(() => {
    setAutoGoalClipEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('riffan_auto_goal_clip_v1', next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }, []);

  const handleOpenInstantClip = useCallback(() => {
    setClipFromGoalTrigger(false);
    setInstantClipOpen(true);
  }, []);

  // Track active 10-minute Live DVR seekable range (combining video MSE + IndexedDB/RAM HLS segments)
  useEffect(() => {
    const canDvr =
      Boolean(videoState.isLive) &&
      liveDvrEnabled &&
      (videoState.mode === 'hls' || videoState.mode === 'direct');
    if (!canDvr) {
      setDvrRange(null);
      return;
    }

    const sampleDvrRange = () => {
      const video = videoRef.current;
      if (!video) return;
      let start = 0;
      let end = 0;
      if (video.seekable && video.seekable.length > 0) {
        const lastIdx = video.seekable.length - 1;
        start = video.seekable.start(lastIdx);
        end = video.seekable.end(lastIdx);
      } else if (video.buffered && video.buffered.length > 0) {
        const lastIdx = video.buffered.length - 1;
        start = video.buffered.start(lastIdx);
        end = video.buffered.end(lastIdx);
      }
      const hlsMediaRange = hlsDvrBufferRef.current?.getMediaRange();
      if (hlsMediaRange && hlsMediaRange.endSec > end) {
        end = hlsMediaRange.endSec;
      }
      if (hlsMediaRange && (start === 0 || hlsMediaRange.startSec < start)) {
        start = hlsMediaRange.startSec;
      }
      if (Number.isFinite(end) && Number.isFinite(start) && end - start > 1) {
        const clampedStart = Math.max(start, end - 600);
        setDvrRange({ start: clampedStart, end });
      }
    };

    sampleDvrRange();
    const timer = setInterval(sampleDvrRange, 1000);
    return () => clearInterval(timer);
  }, [videoState.isLive, videoState.mode, videoState.url, liveDvrEnabled]);

  const isBackgroundMonitoredMatch = Boolean(
    matchContext &&
      (() => {
        const cleanTeams = `${matchContext.homeTeam} ${matchContext.awayTeam}`
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        const cleanFull = `${cleanTeams} ${(matchContext.competition || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')}`;
        if (
          /\b(?:ecuador|guayaquil|barcelona\s*sc|ligapro|atletic|barca\s*b|barcelona\s*b|castilla|real\s*madrid\s*[bc]|femenin|femeni|women|u19|juvenil|basket|baloncesto|futsal)\b/i.test(
            cleanFull
          )
        ) {
          return false;
        }
        return (
          /\b(?:fc\s*barcelona|barcelona|fc\s*barca|barca)\b/i.test(cleanTeams) ||
          /\breal\s+madrid\b/i.test(cleanTeams)
        );
      })()
  );

  // Isolate live <video> playback: only arm RollingClipBufferController when explicitly requested inside the clip modal
  useEffect(() => {
    const video = videoRef.current;
    const shouldArmFallbackRecorder =
      instantClipOpen &&
      autoGoalClipEnabled &&
      !isBackgroundMonitoredMatch &&
      (videoState.mode === 'hls' || videoState.mode === 'direct') &&
      Boolean(videoState.isLive) &&
      !isMinimized;

    if (!video || !shouldArmFallbackRecorder) {
      if (rollingClipBufferRef.current) {
        rollingClipBufferRef.current.dispose();
        rollingClipBufferRef.current = null;
      }
      return;
    }

    const armFallbackTimer = setTimeout(() => {
      if (hlsDvrBufferRef.current) return;
      if (rollingClipBufferRef.current) return;
      const ctrl = new RollingClipBufferController(video, 120);
      rollingClipBufferRef.current = ctrl;
      if (localPlaying) {
        ctrl.start();
      }
    }, 2200);

    return () => {
      clearTimeout(armFallbackTimer);
      if (rollingClipBufferRef.current) {
        rollingClipBufferRef.current.dispose();
        rollingClipBufferRef.current = null;
      }
    };
  }, [
    instantClipOpen,
    videoState.mode,
    videoState.url,
    videoState.isLive,
    autoGoalClipEnabled,
    isBackgroundMonitoredMatch,
    isMinimized,
  ]);

  useEffect(() => {
    const ctrl = rollingClipBufferRef.current;
    if (ctrl && localPlaying && !ctrl.isRunning() && !hlsDvrBufferRef.current) {
      ctrl.start();
    }
  }, [localPlaying]);

  // Isolate live <video>: never mount AudioContext createMediaElementSource during normal live viewing (attachIfMissing: false)
  useEffect(() => {
    const video = videoRef.current;
    const isLiveAudioTrackable =
      Boolean(videoState.isLive) &&
      autoGoalClipEnabled &&
      (videoState.mode === 'hls' || videoState.mode === 'direct') &&
      !isMinimized;

    if (!video || !isLiveAudioTrackable) {
      goalAudioSyncRef.current?.dispose();
      goalAudioSyncRef.current = null;
      return;
    }

    const syncCtrl = new GoalAudioSyncController({
      onGoalMoment: (match) => {
        const expectedScoreLabel = `${match.task.homeScore}-${match.task.awayScore}`;
        const alreadySaved = goalReplaysRef.current.some(
          (r) => !r.isDisallowedVar && r.scoreLabel === expectedScoreLabel
        );
        if (alreadySaved) return;
        void captureGoalToGallery({
          minuteLabel: match.task.minuteLabel,
          scorerLabel: match.task.scorerLabel,
          homeScore: match.task.homeScore,
          awayScore: match.task.awayScore,
          goalKey: match.task.goalKey,
          source: 'auto_goal',
          centerTimestampMs: match.momentTimestampMs,
          centerMediaTimeSec: match.momentMediaTimeSec,
        });
      },
    });
    goalAudioSyncRef.current = syncCtrl;

    const stopMonitor = createAudioEnergyMonitor(
      video,
      (rms, ts, mediaTimeSec) => {
        syncCtrl.pushAudioSample(rms, ts, mediaTimeSec);
      },
      { intervalMs: 320, attachIfMissing: false }
    );

    return () => {
      stopMonitor();
      syncCtrl.dispose();
      if (goalAudioSyncRef.current === syncCtrl) {
        goalAudioSyncRef.current = null;
      }
    };
  }, [
    videoState.isLive,
    videoState.mode,
    videoState.url,
    autoGoalClipEnabled,
    isMinimized,
    captureGoalToGallery,
  ]);

  // Hydrate persisted Goal Replays from IndexedDB + 24/7 Server Auto-Goal DVR (FCB & Real Madrid)
  useEffect(() => {
    if (!matchContext || !videoState.isLive) {
      lastGoalSnapshotRef.current = null;
      return;
    }
    const matchKey = `${matchContext.homeTeam}__${matchContext.awayTeam}`;
    if (goalMatchKeyRef.current !== matchKey) {
      goalMatchKeyRef.current = matchKey;
      recordedGoalKeysRef.current.clear();
      lastGoalSseIdRef.current = '';
      lastVarSignalIdRef.current = '';
      lastGoalScoreSigRef.current = '';
      setActiveGoalSync(null);
      for (const old of goalReplaysRef.current) {
        revokeReplayUrls(old);
      }
      goalReplaysRef.current = [];
      setGoalReplays([]);

      let cancelled = false;
      void loadGoalReplaysFromDb(matchKey).then((savedItems) => {
        if (cancelled || goalMatchKeyRef.current !== matchKey) {
          for (const item of savedItems) revokeReplayUrls(item);
          return;
        }
        if (savedItems.length > 0) {
          goalReplaysRef.current = savedItems;
          setGoalReplays(savedItems);
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [matchContext?.homeTeam, matchContext?.awayTeam, videoState.isLive]);

  // Sync 24/7 server-recorded goals on mount + SSE push + lightweight safety poll while goals are pending
  useEffect(() => {
    if (!matchContext || !isBackgroundMonitoredMatch) return;
    let cancelled = false;
    let activeSyncCtrl: AbortController | null = null;

    const syncServerClips = async () => {
      activeSyncCtrl?.abort();
      const ctrl = new AbortController();
      activeSyncCtrl = ctrl;
      try {
        const params = new URLSearchParams({
          homeTeam: matchContext.homeTeam,
          awayTeam: matchContext.awayTeam,
        });
        const res = await fetch(`/api/clips/auto-goals?${params.toString()}`, {
          signal: ctrl.signal,
        });
        if (!res.ok || cancelled || ctrl.signal.aborted) return;
        const data = (await res.json()) as {
          clips?: Array<{
            id: string;
            title: string;
            minuteLabel: string;
            scoreLabel: string;
            aspectRatio: '16:9' | '9:16';
            durationSec: number;
            createdAt: number;
            isDisallowedVar?: boolean;
            fileName: string;
            videoUrl: string;
            posterUrl?: string;
          }>;
        };
        if (cancelled || !Array.isArray(data?.clips) || data.clips.length === 0) return;

        setGoalReplays((prev) => {
          const existingIds = new Set(prev.map((r) => r.id));
          const existingLocalScores = new Set(
            prev.filter((r) => r.source !== 'server_auto' && !r.isDisallowedVar).map((r) => r.scoreLabel)
          );
          let changed = false;
          const updated = prev.map((existing) => {
            const matchSrv = data.clips!.find((c) => c.id === existing.id);
            if (matchSrv && matchSrv.isDisallowedVar && !existing.isDisallowedVar) {
              changed = true;
              void updateGoalReplayInDb(existing.id, { isDisallowedVar: true });
              return { ...existing, isDisallowedVar: true };
            }
            return existing;
          });

          const toAdd: GoalReplayItem[] = [];
          for (const srv of data.clips!) {
            if (existingIds.has(srv.id)) continue;
            if (!srv.isDisallowedVar && existingLocalScores.has(srv.scoreLabel)) continue;
            changed = true;
            const fbTimer = serverGoalFallbackTimersRef.current.get(srv.scoreLabel);
            if (fbTimer) {
              clearTimeout(fbTimer);
              serverGoalFallbackTimersRef.current.delete(srv.scoreLabel);
            }
            toAdd.push({
              id: srv.id,
              title: srv.title,
              minuteLabel: srv.minuteLabel,
              scoreLabel: srv.scoreLabel,
              createdAt: srv.createdAt,
              source: 'server_auto',
              isDisallowedVar: srv.isDisallowedVar,
              clip: {
                blob: new Blob([], { type: 'video/mp4' }),
                blobUrl: srv.videoUrl,
                posterUrl: srv.posterUrl,
                fileName: srv.fileName || `riffantv_${srv.id}.mp4`,
                durationSec: srv.durationSec || 28,
                aspectRatio: srv.aspectRatio || '16:9',
                isMp4: true,
              },
            });
          }

          if (!changed) return prev;
          const merged = [...toAdd, ...updated]
            .sort((a, b) => b.createdAt - a.createdAt)
            .slice(0, 14);
          goalReplaysRef.current = merged;
          return merged;
        });
      } catch {
        // ignore transient fetch errors
      }
    };

    void syncServerClips();
    const onAutoGoalSaved = () => {
      if (!cancelled) {
        void syncServerClips();
      }
    };
    const onAutoGoalVarCancelled = (ev: Event) => {
      if (cancelled) return;
      const detail = (ev as CustomEvent<{ clipId?: string | null; reason?: string }>).detail;
      goalAudioSyncRef.current?.cancelPendingGoalByVar();
      if (detail?.clipId) {
        setGoalReplays((prev) => {
          const updated = prev.map((r) =>
            r.id === detail.clipId ? { ...r, isDisallowedVar: true } : r
          );
          goalReplaysRef.current = updated;
          return updated;
        });
        void updateGoalReplayInDb(detail.clipId, { isDisallowedVar: true });
      }
      void syncServerClips();
    };
    window.addEventListener('riffan:auto-goal-saved', onAutoGoalSaved);
    window.addEventListener('riffan:auto-goal-var-cancelled', onAutoGoalVarCancelled);

    const pollTimer = setInterval(() => {
      if (cancelled || document.visibilityState !== 'visible') return;
      const h = Number.parseInt(String(matchContext.homeScore ?? '0'), 10) || 0;
      const a = Number.parseInt(String(matchContext.awayScore ?? '0'), 10) || 0;
      const savedValid = goalReplaysRef.current.filter((r) => !r.isDisallowedVar).length;
      if (h + a > savedValid) {
        void syncServerClips();
      }
    }, 12_000);

    return () => {
      cancelled = true;
      activeSyncCtrl?.abort();
      clearInterval(pollTimer);
      window.removeEventListener('riffan:auto-goal-saved', onAutoGoalSaved);
      window.removeEventListener('riffan:auto-goal-var-cancelled', onAutoGoalVarCancelled);
    };
  }, [matchContext?.homeTeam, matchContext?.awayTeam, matchContext?.homeScore, matchContext?.awayScore, isBackgroundMonitoredMatch]);

  // Automatic Live Goal + VAR Disallowed Detector (SSE + Scoreboard + Audio Roar Sync)
  useEffect(() => {
    if (!matchContext || !videoState.isLive) {
      lastGoalSnapshotRef.current = null;
      return;
    }
    const matchKey = `${matchContext.homeTeam}__${matchContext.awayTeam}`;

    // Handle VAR disallowed goal signal from SSE
    const varSignal = matchContext.details?.lastDisallowedSignal;
    if (varSignal && varSignal.id && lastVarSignalIdRef.current !== varSignal.id) {
      lastVarSignalIdRef.current = varSignal.id;
      const cancelledPending = goalAudioSyncRef.current?.cancelPendingGoalByVar();
      if (lastGoalScoreSigRef.current) {
        recordedGoalKeysRef.current.delete(lastGoalScoreSigRef.current);
        lastGoalScoreSigRef.current = '';
      }
      setActiveGoalSync((curr) => ({
        goalKey: curr?.goalKey || `var_${varSignal.id}`,
        minuteLabel: curr?.minuteLabel || matchContext.statusLabel || 'VAR',
        scorerLabel: curr?.scorerLabel,
        homeScore: String(varSignal.homeScore ?? matchContext.homeScore ?? '-'),
        awayScore: String(varSignal.awayScore ?? matchContext.awayScore ?? '-'),
        statusLabel: '⚠️ VAR: Gol anulado',
        stage: 'var_cancelled',
        timestamp: Date.now(),
      }));
      scheduleClearGoalSync('var_cancelled', 7_500);

      // Mark latest recent auto-captured goal (within last 2.5 min) as VAR disallowed
      const nowMs = Date.now();
      const targetAuto = !cancelledPending
        ? goalReplaysRef.current.find(
            (r) => r.source === 'auto_goal' && !r.isDisallowedVar && nowMs - r.createdAt < 150_000
          )
        : undefined;
      if (targetAuto) {
        setGoalReplays((prev) => {
          const updated = prev.map((r) =>
            r.id === targetAuto.id ? { ...r, isDisallowedVar: true } : r
          );
          goalReplaysRef.current = updated;
          return updated;
        });
        void updateGoalReplayInDb(targetAuto.id, { isDisallowedVar: true });
      }
    }

    const homeScore =
      Number.parseInt(
        String(matchContext.homeScore ?? matchContext.details?.homeScore ?? '0'),
        10
      ) || 0;
    const awayScore =
      Number.parseInt(
        String(matchContext.awayScore ?? matchContext.details?.awayScore ?? '0'),
        10
      ) || 0;
    const goalEvents = Array.isArray(matchContext.details?.events)
      ? matchContext.details.events.filter((ev) => ev.type === 'goal')
      : [];
    const goalCount = goalEvents.length;

    const prev = lastGoalSnapshotRef.current;
    if (!prev || prev.matchKey !== matchKey) {
      lastGoalSnapshotRef.current = { matchKey, homeScore, awayScore, goalCount };
      return;
    }

    const sseGoal = matchContext.details?.lastGoalSignal;
    const isFreshSseGoal = Boolean(sseGoal && sseGoal.id && lastGoalSseIdRef.current !== sseGoal.id);
    if (isFreshSseGoal && sseGoal) {
      lastGoalSseIdRef.current = sseGoal.id;
    }

    const scoreIncreased = homeScore > prev.homeScore || awayScore > prev.awayScore;
    const newGoalEvent = goalCount > prev.goalCount;
    lastGoalSnapshotRef.current = { matchKey, homeScore, awayScore, goalCount };

    if (isFreshSseGoal || scoreIncreased || newGoalEvent) {
      const latestGoal = goalEvents[goalEvents.length - 1];
      const scoringTeam =
        (isFreshSseGoal && sseGoal?.teamName) ||
        (homeScore > prev.homeScore
          ? matchContext.homeShort || matchContext.homeTeam
          : awayScore > prev.awayScore
          ? matchContext.awayShort || matchContext.awayTeam
          : '');
      const playerHint =
        (isFreshSseGoal && sseGoal?.playerName !== scoringTeam ? sseGoal?.playerName : '') ||
        latestGoal?.playerName ||
        '';
      const scorerName = playerHint
        ? scoringTeam
          ? `${playerHint} (${scoringTeam})`
          : playerHint
        : scoringTeam;

      const minuteLabel =
        (isFreshSseGoal && sseGoal?.clock) ||
        latestGoal?.clock ||
        matchContext.statusLabel ||
        'EN VIVO';
      const scoreSig = `${matchKey}_${homeScore}_${awayScore}`;

      if (!scoreIncreased && !isFreshSseGoal && lastGoalScoreSigRef.current === scoreSig) {
        if (scorerName || minuteLabel) {
          goalAudioSyncRef.current?.updatePendingGoalMetadata(scoreSig, {
            minuteLabel,
            scorerLabel: scorerName || undefined,
          });
          setActiveGoalSync((curr) =>
            curr && curr.goalKey === scoreSig
              ? {
                  ...curr,
                  minuteLabel,
                  scorerLabel: scorerName || curr.scorerLabel,
                }
              : curr
          );
        }
        return;
      }

      if (recordedGoalKeysRef.current.has(scoreSig)) {
        return;
      }
      lastGoalScoreSigRef.current = scoreSig;

      if (activeGoalSyncTimerRef.current) {
        clearTimeout(activeGoalSyncTimerRef.current);
        activeGoalSyncTimerRef.current = null;
      }

      setActiveGoalSync({
        goalKey: scoreSig,
        minuteLabel,
        scorerLabel: scorerName || undefined,
        homeScore: String(homeScore),
        awayScore: String(awayScore),
        statusLabel: scorerName ? `⚽ ¡GOL! ${scorerName}` : '⚽ ¡GOL EN DIRECTO!',
        stage: 'audio_sync',
        timestamp: Date.now(),
      });

      if (!autoGoalClipEnabled) {
        scheduleClearGoalSync('audio_sync', 18_000);
        return;
      }

      const expectedScoreLabel = `${homeScore}-${awayScore}`;
      const videoEl = videoRef.current;
      const isAudible = Boolean(videoEl && !videoEl.muted && !videoEl.paused);

      // On 24/7 monitored matches (FCB/RMA), give the server DVR an 18s head-start while keeping immediate client fallback
      if (isBackgroundMonitoredMatch) {
        scheduleClearGoalSync('audio_sync', 32_000);
        if (!serverGoalFallbackTimersRef.current.has(expectedScoreLabel)) {
          const fallbackTimer = setTimeout(() => {
            serverGoalFallbackTimersRef.current.delete(expectedScoreLabel);
            const alreadySaved = goalReplaysRef.current.some(
              (r) => !r.isDisallowedVar && r.scoreLabel === expectedScoreLabel
            );
            if (alreadySaved) return;
            void captureGoalToGallery({
              minuteLabel,
              scorerLabel: scorerName || undefined,
              homeScore: String(homeScore),
              awayScore: String(awayScore),
              goalKey: scoreSig,
              source: 'auto_goal',
            });
          }, 18_000);
          serverGoalFallbackTimersRef.current.set(expectedScoreLabel, fallbackTimer);
        }
        return;
      }

      if (goalAudioSyncRef.current) {
        goalAudioSyncRef.current.queuePendingGoal(
          {
            goalKey: scoreSig,
            minuteLabel,
            scorerLabel: scorerName || undefined,
            homeScore: String(homeScore),
            awayScore: String(awayScore),
            notifiedAtMs: Date.now(),
          },
          isAudible
        );
      } else {
        void captureGoalToGallery({
          minuteLabel,
          scorerLabel: scorerName || undefined,
          homeScore: String(homeScore),
          awayScore: String(awayScore),
          goalKey: scoreSig,
          source: 'auto_goal',
        });
      }
    }
  }, [
    matchContext,
    videoState.isLive,
    autoGoalClipEnabled,
    isBackgroundMonitoredMatch,
    captureGoalToGallery,
    scheduleClearGoalSync,
  ]);

  useEffect(() => {
    const timersMap = serverGoalFallbackTimersRef.current;
    return () => {
      if (activeGoalSyncTimerRef.current) clearTimeout(activeGoalSyncTimerRef.current);
      for (const timer of timersMap.values()) clearTimeout(timer);
      timersMap.clear();
      for (const item of goalReplaysRef.current) {
        revokeReplayUrls(item);
      }
      goalReplaysRef.current = [];
    };
  }, []);

  const stagePointerHandlers = createStagePointerHandlers({
    isMinimized, lastManualHideAtRef, lastMousePosRef, showControlsRef, revealControls, scheduleHideControls,
  });

  const showBottomStrip = shouldRenderBottomControlStrip({
    isTvMode,
    isMinimized,
    isCompressed,
    compactVideoForMobileKeyboard,
    videoMode: videoState.mode,
  });
  const showGoalReplaysBelow =
    !isTvMode &&
    !isMinimized &&
    !isCompressed &&
    !isFullscreenLike &&
    !compactVideoForMobileKeyboard &&
    ((Boolean(matchContext) &&
      videoState.isLive &&
      (videoState.mode === 'hls' || videoState.mode === 'direct' || isBackgroundMonitoredMatch)) ||
      goalReplays.length > 0 ||
      Boolean(activeGoalSync));

  const goalTimelinePins = useMemo<GoalTimelinePin[]>(() => {
    if (!goalReplays || goalReplays.length === 0) return [];
    return goalReplays
      .map((r) => {
        let second = 0;
        if (dvrRange && r.captureCenterMs) {
          const deltaFromNowSec = (Date.now() - r.captureCenterMs) / 1000;
          second = Math.max(dvrRange.start, Math.min(dvrRange.end, dvrRange.end - deltaFromNowSec));
        } else if (duration > 0 && r.minuteLabel) {
          const minNum = Number.parseInt(r.minuteLabel.replace(/\D/g, ''), 10);
          if (Number.isFinite(minNum) && minNum > 0) {
            second = Math.min(duration, minNum * 60);
          }
        }
        if (second <= 0) return null;
        return {
          id: r.id,
          second: Math.round(second),
          minuteLabel: r.minuteLabel || 'Gol',
          title: r.title || 'Gol',
        };
      })
      .filter(Boolean) as GoalTimelinePin[];
  }, [goalReplays, dvrRange, duration]);

  const proSettingsProps = buildCinemaProSettingsProps({
    showProMenu,
    onClose: () => setShowProMenu(false),
    proMenuRef,
    lang,
    videoState,
    currentTime,
    isCinemaMode,
    onToggleCinemaMode,
    canUseNativePiPOrCast,
    isInPiP,
    onTogglePiP: handleTogglePiP,
    hlsAudioTracks,
    selectedHlsAudioTrack,
    onSelectHlsAudioTrack: handleSelectHlsAudioTrack,
    activeTrackLangCode,
    onQuickLanguageSwitch: handleQuickLanguageSwitch,
    onTriggerLanguagePopup: triggerLocalLanguagePopup,
    onSelectTrack,
    subtitleFileInputRef,
    activeSubId,
    onSelectSubtitleTrack: handleSelectSubtitleTrack,
    subtitleTracks,
    subtitleTimingRate,
    setSubtitleTimingRate,
    subtitleOffsetSec,
    setSubtitleOffsetSec,
    subtitleSize,
    setSubtitleSize,
    subtitleStyle,
    setSubtitleStyle,
    syncOffsetMs,
    setSyncOffsetMs,
    vocalBoostEnabled,
    onToggleVocalBoost: toggleVocalBoost,
    ambilightEnabled,
    setAmbilightEnabled,
    playbackSpeed,
    onSelectSpeed: handleSelectSpeed,
    qualityLevels,
    selectedQuality,
    autoActiveHeight,
    onChangeQuality: handleChangeQuality,
    onJumpToLive: handleJumpToLive,
    onOpenInstantClip: handleOpenInstantClip,
    onShareCurrentMedia,
    hasMatchContext: Boolean(matchContext),
    videoRef,
  });

  const effectiveMultiCount =
    (videoState.mode === 'hls' || videoState.mode === 'direct') && !isMinimized
      ? 1 + (secondaryStreams.length > 0 ? secondaryStreams.length : secondaryStream ? 1 : 0)
      : 1;
  const effectiveMultiLayout: 'corner' | 'split' =
    effectiveMultiCount >= 3
      ? 'split'
      : secondaryStreams[0]?.layout || secondaryStream?.layout || 'corner';

  return (
    <section className={getPlayerSectionClass({ isTvMode, isMinimized, isCinemaMode, isStageFullscreen })}>
      <div
        ref={stageWrapperRef}
        data-player-stage-wrapper="true"
        data-stage-fullscreen={isStageFullscreen ? 'true' : 'false'}
        {...stagePointerHandlers}
        style={getStageWrapperStyle(isStageFullscreen, stageRect)}
        className={getStageWrapperClass({
          isTvMode,
          isStageFullscreen,
          compactVideoForMobileKeyboard,
          isCompressed,
          isMinimized,
          isCinemaMode,
          multiScreenCount: effectiveMultiCount,
          multiScreenLayout: effectiveMultiLayout,
        })}
      >
        <PlayerViewportContent
          lang={lang} videoState={videoState} isTvMode={isTvMode} isMinimized={isMinimized}
          isCompressed={isCompressed} isStageFullscreen={isStageFullscreen} isFullscreen={isFullscreen}
          isHorizontalFullscreen={isHorizontalFullscreen} forceLandscapeRotation={forceLandscapeRotation}
          shouldRotate90={shouldRotate90} viewportDims={viewportDims} rotatedBox={rotatedBox} showControls={showControls}
          localPlaying={localPlaying} duration={duration} currentTime={currentTime}
          playbackSpeed={playbackSpeed} isMuted={isMuted} volume={volume} isBuffering={isBuffering}
          streamRefreshPhase={streamRefreshPhase} isExtracting={isExtracting} streamError={streamError}
          extractionLabel={extractionLabel} extractionError={extractionError}
          onLiveConnectionTimeout={() => {
            if (isExtracting) onCancelExtraction?.();
            else { try { videoRef.current?.pause(); } catch { /* ignore */ } }
            setIsBuffering(false);
            setStreamRefreshPhase('idle');
            setStreamError(videoState.isLive ? 'No se ha podido establecer una emisión estable. Reintenta.' : 'No se ha podido iniciar la reproducción. Reintenta o elige otro servidor.');
          }}
          extractingTitleCopy={t.extractingTitle} extractingSubCopy={t.extractingSub}
          floatingReactions={floatingReactions} seekRipple={seekRipple}
          activeLanguagePopup={activeLanguagePopup} playerToast={playerToast}
          recentIncomingChatBubble={recentIncomingChatBubble} floatingChatOpen={floatingChatOpen}
          isCastingToTv={isCastingToTv} batterySaverTvMode={batterySaverTvMode}
          hasConnectedSmartTv={hasConnectedSmartTv} castDeviceName={castDeviceName}
          showProMenu={showProMenu} isCinemaMode={isCinemaMode} isInPiP={isInPiP}
          vocalBoostEnabled={vocalBoostEnabled} canUseNativePiPOrCast={canUseNativePiPOrCast}
          roomCode={roomCode} roomDisplayName={roomDisplayName} participantCount={participantCount}
          tvAspectMode={tvAspectMode} secondaryStream={secondaryStream}
          secondaryStreams={secondaryStreams} activeAudioSlot={activeAudioSlot}
          activeSubId={activeSubId}
          subtitleTracks={subtitleTracks}
          onSelectSubtitleTrack={handleSelectSubtitleTrack}
          parsedCues={parsedCues} subtitleOffsetSec={subtitleOffsetSec} subtitleSize={subtitleSize}
          subtitleStyle={subtitleStyle} subtitleFileInputRef={subtitleFileInputRef}
          autoNextCountdown={autoNextCountdown} autoNextTriggeredUrlRef={autoNextTriggeredUrlRef}
          ytContainerId={ytContainerId.current} videoRef={videoRef} castBridgeVideoRef={castBridgeVideoRef}
          cloudFrame={cloudFrame} cloudState={cloudState} cloudUrlInput={cloudUrlInput}
          setCloudUrlInput={setCloudUrlInput} isMobileExternal={isMobileExternal}
          externalWinState={externalWinState} externalTargetUrl={externalTargetUrl}
          embedWatchdogPhase={embedWatchdogPhase} activeEmbedInlineUrl={activeEmbedInlineUrl}
          activeEmbedDirectUrl={activeEmbedDirectUrl} lastAttemptedEmbedUrl={lastAttemptedEmbedUrl}
          embedRescueDismissedUrl={embedRescueDismissedUrl} setEmbedRescueDismissedUrl={setEmbedRescueDismissedUrl}
          hlsAudioTracks={hlsAudioTracks} selectedHlsAudioTrack={selectedHlsAudioTrack}
          qualityLevels={qualityLevels} selectedQuality={selectedQuality} autoActiveHeight={autoActiveHeight}
          activeHudMenu={activeHudMenu} setActiveHudMenu={setActiveHudMenu} voiceSlot={fullscreenVoiceSlot}
          setDuration={setDuration} clearBufferingIndicator={clearBufferingIndicator}
          revealControls={revealControls} setLocalLangPopup={setLocalLangPopup}
          setRecentIncomingChatBubble={setRecentIncomingChatBubble} setBatterySaverTvMode={setBatterySaverTvMode}
          setShowProMenu={(v) => setShowProMenu((prev) => (typeof v === 'boolean' ? v : !prev))}
          setAutoNextCancelledForUrl={setAutoNextCancelledForUrl}
          setAutoNextCountdown={setAutoNextCountdown} onDismissLanguageNotice={onDismissLanguageNotice}
          onToggleFloatingChat={onToggleFloatingChat} onExpandCompressed={onExpandCompressed}
          onCancelExtraction={onCancelExtraction} onToggleMinimize={onToggleMinimize}
          onClosePlayer={onClosePlayer} onExitTvMode={onExitTvMode} onToggleCinemaMode={onToggleCinemaMode}
          onOpenCatalogSection={onOpenCatalogSection} onPrevEpisode={onPrevEpisode} onNextEpisode={onNextEpisode}
          onSelectTrack={onSelectTrack} onPromoteCloudStreamToNative={onPromoteCloudStreamToNative}
          onSetMultiAudioSlot={onSetMultiAudioSlot}
          onSwapSecondaryStream={onSwapSecondaryStream} onToggleSecondaryLayout={onToggleSecondaryLayout}
          onRetrySecondarySlot={onRetrySecondarySlot}
          onCloseSecondaryStream={onCloseSecondaryStream} onOpenInCloudBrowser={onOpenInCloudBrowser}
          handleDirectCastToTv={handleDirectCastToTv} handleTogglePiP={handleTogglePiP}
          handleToggleFullscreen={handleToggleFullscreen}
          handleToggleLandscapeRotation={handleToggleLandscapeRotation}
          handleVideoSurfaceTap={handleVideoSurfaceTap}
          handleUploadLocalSubtitle={handleUploadLocalSubtitle}
          handleForceReloadStream={handleForceReloadStream} handleSeekRelative={handleSeekRelative}
          handleTogglePlay={handleTogglePlay} handleToggleMute={handleToggleMute}
          handleVolumeSlider={handleVolumeSlider} handleScrub={handleScrub}
          handleSelectHlsAudioTrack={handleSelectHlsAudioTrack} handleChangeQuality={handleChangeQuality}
          openControlledExternalWindow={openControlledExternalWindow}
          handleFocusExternalWindow={handleFocusExternalWindow}
          handleCloseExternalWindow={handleCloseExternalWindow}
          handleSelectExternalServer={handleSelectExternalServer}
          handleMarkInlineServerWorking={handleMarkInlineServerWorking}
          handleRetryInlineEmbed={handleRetryInlineEmbed} isTouchLocked={isTouchLocked}
          onToggleTouchLock={() => {
            setIsTouchLocked((prev) => !prev);
            revealControls();
          }}
          liveDvrEnabled={liveDvrEnabled}
          dvrRange={dvrRange}
          onJumpToLive={handleJumpToLive}
          onOpenInstantClip={handleOpenInstantClip}
          goalTimelinePins={goalTimelinePins}
          proSettingsProps={proSettingsProps}
          hasMatchContext={Boolean(matchContext)}
          videoCallbacks={wrappedVideoCallbacks}
        />
      </div>

      {showBottomStrip && (
        <PlayerBottomControlStrip
          lang={lang} videoState={videoState} activeTrackLangCode={activeTrackLangCode}
          currentTime={currentTime} externalWinState={externalWinState} isMobileExternal={isMobileExternal}
          participantCount={participantCount} floatingChatOpen={floatingChatOpen}
          unreadChatCount={unreadChatCount} hasConnectedSmartTv={hasConnectedSmartTv}
          batterySaverTvMode={batterySaverTvMode} isCastingToTv={isCastingToTv}
          voiceSlot={sessionMode === 'solo' ? null : stripVoiceSlot} sessionMode={sessionMode}
          subtitleTracks={subtitleTracks}
          activeSubId={activeSubId}
          onSelectSubtitleTrack={handleSelectSubtitleTrack}
          subtitleFileInputRef={subtitleFileInputRef}
          onUpgradeSoloToParty={onUpgradeSoloToParty} onShareCurrentMedia={onShareCurrentMedia}
          onQuickLanguageSwitch={handleQuickLanguageSwitch} onSelectTrack={onSelectTrack}
          onSelectExternalServer={handleSelectExternalServer}
          onOpenControlledExternalWindow={openControlledExternalWindow}
          onOpenInCloudBrowser={onOpenInCloudBrowser} onToggleFloatingChat={onToggleFloatingChat}
          onToggleBatterySaverTvMode={() => setBatterySaverTvMode((v) => !v)}
          onDirectCastToTv={handleDirectCastToTv} onOpenProMenu={() => setShowProMenu(true)}
          visualStatusByUrl={visualStatusByUrl}
          hasMatchContext={Boolean(matchContext)}
        />
      )}

      {!isTvMode && !isMinimized && !isCompressed && !isFullscreenLike && halftimeBreak && (
        <HalftimeChiringuitoBar state={halftimeBreak} />
      )}

      {showGoalReplaysBelow && (
        <GoalReplaysGallery
          lang={lang}
          matchTitle={
            matchContext
              ? `${matchContext.homeShort || matchContext.homeTeam} vs ${matchContext.awayShort || matchContext.awayTeam}`
              : videoState.title || 'RiffanTV'
          }
          homeScore={matchContext?.homeScore}
          awayScore={matchContext?.awayScore}
          statusLabel={matchContext?.statusLabel}
          replays={goalReplays}
          officialGoalEvents={(matchContext?.details?.events || []).filter((e) => e.type === 'goal')}
          isCapturingGoal={isCapturingGoalReplay}
          shiftingReplayId={shiftingReplayId}
          canFineTrim={(hlsDvrBufferRef.current?.getBufferedSeconds() || 0) >= 8}
          isBackgroundMonitoredMatch={isBackgroundMonitoredMatch}
          preferredAspect={preferredClipAspect}
          cropMode={preferredCropMode}
          trimmingReplayId={trimmingReplayId}
          isCompilingHighlights={isCompilingHighlights}
          bufferedSeconds={Math.max(
            hlsDvrBufferRef.current?.getBufferedSeconds() || 0,
            rollingClipBufferRef.current?.getBufferedSeconds() || 0
          )}
          activeGoalSync={activeGoalSync}
          captureFeedback={goalCaptureFeedback}
          onForceCaptureNow={() => {
            for (const timer of serverGoalFallbackTimersRef.current.values()) clearTimeout(timer);
            serverGoalFallbackTimersRef.current.clear();
            const triggered = goalAudioSyncRef.current?.triggerImmediateCapture();
            if (!triggered) {
              void captureGoalToGallery({
                minuteLabel: activeGoalSync?.minuteLabel,
                scorerLabel: activeGoalSync?.scorerLabel,
                homeScore: activeGoalSync?.homeScore,
                awayScore: activeGoalSync?.awayScore,
                source: 'manual_goal',
              });
            }
          }}
          onCancelGoalSync={() => {
            for (const timer of serverGoalFallbackTimersRef.current.values()) clearTimeout(timer);
            serverGoalFallbackTimersRef.current.clear();
            goalAudioSyncRef.current?.cancelPendingGoal();
            setActiveGoalSync(null);
            setGoalCaptureFeedback(null);
          }}
          onCaptureGoalReplay={(hint) => {
            void captureGoalToGallery({
              minuteLabel: hint?.minuteLabel,
              scorerLabel: hint?.scorerLabel,
              source: 'manual_goal',
              openModalIfBufferEmpty: true,
            });
          }}
          onChangeAspectRatio={handleChangeAspectRatioPref}
          onChangeCropMode={handleChangeCropModePref}
          onShiftReplay={(id, deltaSec) => {
            void handleShiftGoalReplay(id, deltaSec);
          }}
          onTrimReplay={handleTrimGoalReplay}
          onCompileHighlights={handleCompileHighlights}
          onDeleteReplay={handleDeleteGoalReplay}
          onSaveToDrive={handleSaveReplayToDrive}
        />
      )}

      {!isTvMode && !isMinimized && !isCompressed && voiceChat && (
        <PlayerVoiceBanner lang={lang} voiceChat={voiceChat} />
      )}

      {!isStageFullscreen && <PlayerProSettingsModal {...proSettingsProps} />}

      <InstantClipModal
        isOpen={instantClipOpen}
        onClose={() => {
          setInstantClipOpen(false);
          setClipFromGoalTrigger(false);
          setIsRecordingClip(false);
        }}
        videoElement={videoRef.current}
        streamTitle={videoState.title || 'RiffanTV'}
        scoreLabel={buildBroadcastScorebugLabel() || undefined}
        currentTimestampSec={currentTime}
        rollingBuffer={rollingClipBufferRef.current}
        hlsDvrBuffer={hlsDvrBufferRef.current}
        initialGoalTrigger={clipFromGoalTrigger}
        autoGoalClipEnabled={autoGoalClipEnabled}
        onToggleAutoGoalClip={toggleAutoGoalClip}
        onRecordingChange={setIsRecordingClip}
        onAspectRatioChange={setPreferredClipAspect}
        onClipGenerated={(clip, source) => {
          if (matchContext || videoState.isLive) {
            const matchName = matchContext
              ? `${matchContext.homeShort || matchContext.homeTeam} vs ${matchContext.awayShort || matchContext.awayTeam}`
              : videoState.title || 'RiffanTV';
            addGoalReplayFromClip(clip, {
              title: source === 'replay_past' ? `Gol · ${matchName}` : `Clip · ${matchName}`,
              minuteLabel: matchContext?.statusLabel || 'EN VIVO',
              scoreLabel:
                matchContext?.homeScore !== undefined && matchContext?.awayScore !== undefined
                  ? `${matchContext.homeScore}-${matchContext.awayScore}`
                  : 'MP4',
              source: 'manual_goal',
              captureCenterMs: Date.now() - Math.round((clip.durationSec * 1000) / 2),
            });
          }
        }}
      />
    </section>
  );
};
