import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useAppStore } from '../store/useAppStore';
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
import { HalftimeChiringuitoBar } from './player/HalftimeChiringuitoBar';
import { useLiveVisualWatchdog } from '../hooks/playback/useLiveVisualWatchdog';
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
import { isTrackSessionVerified } from './player/playbackRecoveryPolicy';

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
  const [dvrRange, setDvrRange] = useState<{ start: number; end: number } | null>(null);
  const proMenuRef = useRef<HTMLDivElement | null>(null);
  const isFullscreenLike = isFullscreen || isHorizontalFullscreen;
  useFocusTrap(showProMenu && (isTvMode || isFullscreenLike), () => setShowProMenu(false), proMenuRef);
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
  const [hasActiveVideoFrames, setHasActiveVideoFrames] = useState(false);

  latestCurrentTimeRef.current = currentTime;

  useEffect(() => {
    latestCurrentTimeRef.current = 0;
    setCurrentTime(0);
    setDuration(0);
    setAutoNextCountdown(null);
    setStreamError(null);
    setHasActiveVideoFrames(false);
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

  const [hasPresentedFramesInSession, setHasPresentedFramesInSession] = useState(false);

  useEffect(() => {
    setHasPresentedFramesInSession(false);
  }, [videoState.url, videoState.activeTrackIndex]);

  const wrappedVideoCallbacks = {
    ...videoCallbacks,
    onPlaying: (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const v = e.currentTarget;
      const ready = !v.paused && v.readyState >= 3 && v.videoWidth > 0;
      setHasActiveVideoFrames(ready);
      if (v.videoWidth > 0 && v.readyState >= 2) {
        setHasPresentedFramesInSession(true);
      }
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
    onTimeUpdate: (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const v = e.currentTarget;
      const readyNow = !v.paused && !v.seeking && v.readyState >= 3 && v.videoWidth > 0;
      setHasActiveVideoFrames((prev) => (prev === readyNow ? prev : readyNow));
      if (readyNow) {
        setHasPresentedFramesInSession((prev) => (prev ? prev : true));
      }
      videoCallbacks.onTimeUpdate(e);
    },
    onPause: (e: React.SyntheticEvent<HTMLVideoElement>) => {
      if (e.currentTarget.dataset.riffanVodSeekHold === '1') return;
      setHasActiveVideoFrames(false);
      videoCallbacks.onPause(e);
    },
    onWaiting: () => {
      const v = videoRef.current;
      if (!v || v.readyState < 3) setHasActiveVideoFrames(false);
      videoCallbacks.onWaiting();
    },
    onStalled: () => {
      const v = videoRef.current;
      if (!v || v.readyState < 3) setHasActiveVideoFrames(false);
      videoCallbacks.onStalled();
    },
    onEnded: (e: React.SyntheticEvent<HTMLVideoElement>) => {
      setHasActiveVideoFrames(false);
      videoCallbacks.onEnded(e);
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

  // Track the real seekable DVR range exposed by the video element.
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
      if (Number.isFinite(end) && Number.isFinite(start) && end - start > 1) {
        const clampedStart = Math.max(start, end - 600);
        setDvrRange({ start: clampedStart, end });
      }
    };

    sampleDvrRange();
    const timer = setInterval(sampleDvrRange, 1000);
    return () => clearInterval(timer);
  }, [videoState.isLive, videoState.mode, videoState.url, liveDvrEnabled]);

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
    onShareCurrentMedia,
    hasMatchContext: Boolean(matchContext),
    videoRef,
    isCastingToTv,
    hasConnectedSmartTv,
    batterySaverTvMode,
    onToggleBatterySaverTvMode: () => setBatterySaverTvMode((v) => !v),
    onDirectCastToTv: handleDirectCastToTv,
    onOpenControlledExternalWindow: openControlledExternalWindow,
    onOpenInCloudBrowser,
    isMobileExternal,
    sessionMode,
    onUpgradeSoloToParty,
    voiceSlot: sessionMode === 'solo' ? null : stripVoiceSlot,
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
            // The progress overlay is presentation only for live playback.
            // Never pause a live HLS session while its recovery is in flight.
            if (videoState.isLive && !isExtracting) return;
            if (isExtracting) onCancelExtraction?.();
            else if (videoRef.current && (videoRef.current.seeking || videoRef.current.readyState >= 2)) return;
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
          proSettingsProps={proSettingsProps}
          hasMatchContext={Boolean(matchContext)}
          videoCallbacks={wrappedVideoCallbacks}
        />
      </div>

      {showBottomStrip && (
        <PlayerBottomControlStrip
          lang={lang} videoState={videoState} activeTrackLangCode={activeTrackLangCode}
          currentTime={currentTime}
          duration={duration}
          activeTrackPlaying={isTrackSessionVerified({
            isPlaying: localPlaying,
            isBuffering,
            hasError: Boolean(streamError),
            hasActiveVideoFrames,
            hasPresentedFramesInSession,
          })}
          externalWinState={externalWinState} isMobileExternal={isMobileExternal}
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
          onDirectCastToTv={handleDirectCastToTv}
          proMenuOpen={showProMenu}
          onOpenProMenu={() => setShowProMenu((prev) => !prev)}
          visualStatusByUrl={visualStatusByUrl}
          hasMatchContext={Boolean(matchContext)}
        />
      )}

      {!isTvMode && !isMinimized && !isCompressed && !isFullscreenLike && halftimeBreak && (
        <HalftimeChiringuitoBar state={halftimeBreak} />
      )}

      {!isTvMode && !isMinimized && !isCompressed && voiceChat && (
        <PlayerVoiceBanner lang={lang} voiceChat={voiceChat} />
      )}

      {!isStageFullscreen && <PlayerProSettingsModal {...proSettingsProps} />}

    </section>
  );
};
