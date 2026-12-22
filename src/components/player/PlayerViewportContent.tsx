import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLivePresentationGate } from './useLivePresentationGate';
import { Volume2, VolumeX } from 'lucide-react';
import { SecondaryHlsStage } from '../SecondaryHlsStage';
import type {
  AppLanguage,
  ChatMessage,
  CloudBrowserState,
  FloatingReaction,
  LanguageNoticePopup,
  SecondaryStreamState,
  SubtitleStyleSettings,
  SubtitleTrackItem,
  VideoState,
} from '../../types';
import type { ParsedSubtitleCue } from '../../utils/subtitles';
import { triggerHaptic } from '../../utils/haptics';
import { pickLang } from '../../utils/i18n';
import { useAppStore } from '../../store/useAppStore';
import {
  SVG_ENHANCER_FILTER_ID,
  resolveEffectiveEnhancerParams,
  resolveEnhancerCategory,
  shouldBypassWebGlEnhancer,
} from '../../utils/videoImageEnhancer';
import type { NativeCinemaPlayerProps, StreamRefreshPhase } from './playerTypes';
import { CloudBrowserOverlay } from './CloudBrowserOverlay';
import { EmbedStagePanel } from './EmbedStagePanel';
import { EnhancerSplitOverlay } from './EnhancerSplitOverlay';
import { IdleStandbyStage } from './IdleStandbyStage';
import { ImageEnhancerQuickControl } from './ImageEnhancerQuickControl';
import { MiniPlayerHud } from './MiniPlayerHud';
import { WebGlVideoEnhancerCanvas } from './WebGlVideoEnhancerCanvas';
import { PlayerStageOverlays } from './PlayerStageOverlays';
import { PlayerTopHudBar } from './PlayerTopHudBar';
import { PlayerTransportBar, type GoalTimelinePin } from './PlayerTransportBar';
import { PlayerYoutubeStage } from './PlayerYoutubeAndVoiceAlert';
import {
  PlayerProSettingsModal,
  type PlayerProSettingsModalProps,
} from './PlayerProSettingsModal';

export interface PlayerViewportContentProps {
  lang: AppLanguage;
  videoState: VideoState;
  isTvMode: boolean;
  isMinimized: boolean;
  isCompressed: boolean;
  isStageFullscreen: boolean;
  isFullscreen: boolean;
  isHorizontalFullscreen: boolean;
  forceLandscapeRotation: boolean;
  shouldRotate90: boolean;
  viewportDims: { w: number; h: number };
  rotatedBox?: { width: number; height: number } | null;
  showControls: boolean;
  localPlaying: boolean;
  duration: number;
  currentTime: number;
  playbackSpeed: number;
  isMuted: boolean;
  volume: number;
  isBuffering: boolean;
  streamRefreshPhase: StreamRefreshPhase;
  isExtracting: boolean;
  streamError: string | null;
  extractionLabel?: string;
  extractionError?: string | null;
  onLiveConnectionTimeout?: () => void;
  extractingTitleCopy: string;
  extractingSubCopy: string;
  floatingReactions: FloatingReaction[];
  seekRipple: 'left' | 'right' | null;
  activeLanguagePopup: LanguageNoticePopup | null;
  playerToast: string | null;
  recentIncomingChatBubble: ChatMessage | null;
  floatingChatOpen: boolean;
  isCastingToTv: boolean;
  batterySaverTvMode: boolean;
  hasConnectedSmartTv: boolean;
  castDeviceName?: string | null;
  showProMenu: boolean;
  isCinemaMode: boolean;
  isInPiP: boolean;
  vocalBoostEnabled: boolean;
  canUseNativePiPOrCast: boolean;
  roomCode?: string;
  roomDisplayName?: string;
  participantCount: number;
  tvAspectMode: 'contain' | 'cover' | 'fill';
  secondaryStream: SecondaryStreamState | null;
  secondaryStreams?: SecondaryStreamState[];
  activeAudioSlot?: number;
  activeSubId: string;
  subtitleTracks?: SubtitleTrackItem[];
  onSelectSubtitleTrack?: (id: string) => void;
  parsedCues: ParsedSubtitleCue[];
  subtitleOffsetSec: number;
  subtitleSize: 'sm' | 'md' | 'lg';
  subtitleStyle: SubtitleStyleSettings;
  subtitleFileInputRef: React.RefObject<HTMLInputElement | null>;
  autoNextCountdown: number | null;
  autoNextTriggeredUrlRef: React.MutableRefObject<string>;
  ytContainerId: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  castBridgeVideoRef: React.RefObject<HTMLVideoElement | null>;
  cloudFrame: string | null;
  cloudState: CloudBrowserState | null;
  cloudUrlInput: string;
  setCloudUrlInput: (v: string) => void;
  isMobileExternal: boolean;
  externalWinState: 'idle' | 'open' | 'closed' | 'blocked';
  externalTargetUrl: string;
  embedWatchdogPhase: 'watching' | 'verified' | 'window_preferred' | 'exhausted';
  activeEmbedInlineUrl: string;
  activeEmbedDirectUrl: string;
  lastAttemptedEmbedUrl: string;
  embedRescueDismissedUrl: string;
  setEmbedRescueDismissedUrl: (u: string) => void;
  hlsAudioTracks: { id: number; name: string; lang: string; default?: boolean }[];
  selectedHlsAudioTrack: number;
  qualityLevels: { index: number; height: number; bitrate?: number }[];
  selectedQuality: number;
  autoActiveHeight: number | null;
  activeHudMenu: 'quality' | 'audio' | 'cc' | null;
  setActiveHudMenu: React.Dispatch<React.SetStateAction<'quality' | 'audio' | 'cc' | null>>;
  voiceSlot: React.ReactNode;
  setDuration: (d: number) => void;
  clearBufferingIndicator: () => void;
  revealControls: () => void;
  setLocalLangPopup: (p: null) => void;
  setRecentIncomingChatBubble: (b: null) => void;
  setBatterySaverTvMode: (v: boolean) => void;
  setShowProMenu: (v: boolean) => void;
  setAutoNextCancelledForUrl: (u: string) => void;
  setAutoNextCountdown: (n: number | null) => void;
  onDismissLanguageNotice?: () => void;
  onToggleFloatingChat?: () => void;
  onExpandCompressed?: () => void;
  onCancelExtraction?: () => void;
  onToggleMinimize?: () => void;
  onClosePlayer?: () => void;
  onExitTvMode?: () => void;
  onToggleCinemaMode?: () => void;
  onOpenCatalogSection?: NativeCinemaPlayerProps['onOpenCatalogSection'];
  onPrevEpisode?: () => void;
  onNextEpisode?: () => void;
  onSelectTrack: (trackIndex: number, currentTimeSec: number) => void;
  onPromoteCloudStreamToNative: (url: string) => void;
  onSetMultiAudioSlot?: (slot: number) => void;
  onSwapSecondaryStream?: (slotIdx?: number) => void;
  onToggleSecondaryLayout?: () => void;
  onRetrySecondarySlot?: (slotIdx: number) => void;
  onCloseSecondaryStream?: (slotIdx?: number) => void;
  onOpenInCloudBrowser?: (url: string) => void;
  handleDirectCastToTv: (e?: React.MouseEvent) => void | Promise<void>;
  handleTogglePiP: () => void;
  handleToggleFullscreen: (e?: React.MouseEvent) => void;
  handleToggleLandscapeRotation: () => void;
  handleVideoSurfaceTap: (e: React.MouseEvent<HTMLElement>) => void;
  handleUploadLocalSubtitle: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleForceReloadStream: () => void;
  handleSeekRelative: (delta: number, e?: React.MouseEvent) => void;
  handleTogglePlay: (e?: React.MouseEvent) => void;
  handleToggleMute: (e: React.MouseEvent) => void;
  handleVolumeSlider: (val: number) => void;
  handleScrub: (sec: number) => void;
  handleSelectHlsAudioTrack: (id: number) => void;
  handleChangeQuality: (idx: number) => void;
  openControlledExternalWindow: (urlOverride?: string) => void;
  handleFocusExternalWindow: () => void;
  handleCloseExternalWindow: () => void;
  handleSelectExternalServer: (trackIndex: number) => void;
  handleMarkInlineServerWorking: () => void;
  handleRetryInlineEmbed: () => void;
  isTouchLocked?: boolean;
  onToggleTouchLock?: () => void;
  liveDvrEnabled?: boolean;
  dvrRange?: { start: number; end: number } | null;
  onJumpToLive?: () => void;
  onOpenInstantClip?: () => void;
  goalTimelinePins?: GoalTimelinePin[];
  proSettingsProps?: PlayerProSettingsModalProps;
  hasMatchContext?: boolean;
  videoCallbacks: {
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLVideoElement>) => void;
    onEnded: (e: React.SyntheticEvent<HTMLVideoElement>) => void;
    onTimeUpdate: (e: React.SyntheticEvent<HTMLVideoElement>) => void;
    onProgress?: (e: React.SyntheticEvent<HTMLVideoElement>) => void;
    onWaiting: () => void;
    onStalled: () => void;
    onPlaying: (e: React.SyntheticEvent<HTMLVideoElement>) => void;
    onPause: (e: React.SyntheticEvent<HTMLVideoElement>) => void;
    onVolumeChange: (e: React.SyntheticEvent<HTMLVideoElement>) => void;
    handleCloudWheel: (e: React.WheelEvent<HTMLDivElement>) => void;
    handleCloudNavigate: (e: React.FormEvent) => void;
    handleCloudCanvasClick: (e: React.MouseEvent<HTMLImageElement>) => void;
  };
}

export const PlayerViewportContent: React.FC<PlayerViewportContentProps> = (p) => {
  const activeSecondaryStreams: SecondaryStreamState[] =
    p.secondaryStreams && p.secondaryStreams.length > 0
      ? p.secondaryStreams.slice(0, 3)
      : p.secondaryStream
      ? [p.secondaryStream]
      : [];
  const isNativePlayable = p.videoState.mode === 'hls' || p.videoState.mode === 'direct';
  const checkLivePicture = Boolean(isNativePlayable && !p.isCastingToTv &&
    !(p.batterySaverTvMode && p.hasConnectedSmartTv));
  const episode = p.videoState.seriesMeta;
  const presentationKey = p.videoState.url && JSON.stringify([
    p.videoState.mode, p.videoState.isLive, episode?.tmdbId, episode?.season, episode?.episode, p.videoState.url,
  ]);
  const livePicture = useLivePresentationGate(p.videoRef, presentationKey, checkLivePicture, p.isExtracting, Boolean(p.streamError), Boolean(p.videoState.isLive));
  // An MSE reset can make the picture pending again without a new tune.
  const [presentedKey, setPresentedKey] = useState('');
  const ready = livePicture === 'ready' || livePicture === 'uninspectable';
  useEffect(() => {
    if (ready) setPresentedKey(presentationKey);
    else setPresentedKey(previous => previous === presentationKey ? previous : '');
  }, [ready, presentationKey]);
  const presented = checkLivePicture && Boolean(presentationKey) && (ready || presentedKey === presentationKey);
  const recoveringPresentedLive = presented && p.videoState.isLive;
  const recoveringPresentedVod = presented && !p.videoState.isLive;
  // Keep the recovery note tied to a confirmed stationary media clock, not
  // a stale HLS loading flag. Never suppress the terminal error UI.
  const [confirmedLiveStall, setConfirmedLiveStall] = useState(false);
  useEffect(() => {
    setConfirmedLiveStall(false);
    if (!presented || !p.isBuffering || p.streamError) return;
    let lastTime = p.videoRef.current?.currentTime ?? NaN;
    let lastProgressAt = performance.now();
    const timer = window.setInterval(() => {
      const v = p.videoRef.current;
      if (!v || v.paused || v.seeking || v.ended || document.visibilityState === 'hidden') {
        lastTime = v?.currentTime ?? NaN;
        lastProgressAt = performance.now();
        setConfirmedLiveStall(false);
        return;
      }
      const now = performance.now();
      if (!Number.isFinite(lastTime) || Math.abs(v.currentTime - lastTime) >= 0.08) {
        lastTime = v.currentTime;
        lastProgressAt = now;
        setConfirmedLiveStall(false);
      } else if (now - lastProgressAt >= 2000) {
        setConfirmedLiveStall(true);
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [presented, p.isBuffering, p.streamError, p.videoState.url, p.videoRef]);
  const liveConnecting = !p.streamError && !recoveringPresentedLive && !recoveringPresentedVod && (p.isExtracting || (checkLivePicture &&
    (p.isBuffering || (p.videoState.isPlaying && livePicture !== 'ready' && livePicture !== 'uninspectable'))));
  const liveTitle = p.isExtracting ? (p.extractionLabel || '').split(' · ')[0] || p.videoState.title : p.videoState.title;
  const connectionTitleRef = useRef(liveTitle);
  const connectionActiveRef = useRef(false);
  if (liveConnecting && !connectionActiveRef.current) connectionTitleRef.current = liveTitle;
  connectionActiveRef.current = liveConnecting;
  const hasSecondary = !p.isMinimized && isNativePlayable && activeSecondaryStreams.length > 0;
  const isMultiGrid =
    hasSecondary &&
    (activeSecondaryStreams.length >= 2 || activeSecondaryStreams[0].layout === 'split');
  const isCornerPiP = hasSecondary && !isMultiGrid;
  const totalScreens = isMultiGrid ? 1 + activeSecondaryStreams.length : hasSecondary ? 2 : 1;
  const audioSlot = p.activeAudioSlot ?? 0;

  const gridContainerClass =
    totalScreens >= 4
      ? 'grid grid-cols-2 grid-rows-2 gap-1 bg-[var(--bg-obsidian)]'
      : totalScreens === 3
      ? 'grid grid-cols-1 md:grid-cols-2 grid-rows-3 md:grid-rows-2 gap-1 bg-[var(--bg-obsidian)]'
      : isMultiGrid
      ? 'grid grid-cols-1 md:grid-cols-2 grid-rows-2 md:grid-rows-1 gap-1 bg-[var(--bg-obsidian)]'
      : 'block';

  const activeWorld = useAppStore((s) => s.activeWorld);
  const videoFilterPreset = useAppStore((s) => s.videoFilterPreset);
  const enhancerCategory = resolveEnhancerCategory({
    isLive: p.videoState.isLive,
    hasMatchContext: p.hasMatchContext,
    activeWorld,
    title: p.videoState.title,
    subtitle: p.videoState.subtitle,
  });
  const enhancerConfig = useAppStore((s) => s.imageEnhancerByCategory[enhancerCategory]);
  const enhancerSplitView = useAppStore((s) => s.enhancerSplitView);
  const enhancerSplitPercent = useAppStore((s) => s.enhancerSplitPercent);
  const setEnhancerSplitView = useAppStore((s) => s.setEnhancerSplitView);
  const setEnhancerSplitPercent = useAppStore((s) => s.setEnhancerSplitPercent);
  const setEnhancerActiveEngine = useAppStore((s) => s.setEnhancerActiveEngine);

  const activeQualityHeight = useMemo(() => {
    if (p.selectedQuality >= 0) {
      const level = p.qualityLevels.find((q) => q.index === p.selectedQuality);
      if (level?.height) return level.height;
    }
    return p.autoActiveHeight;
  }, [p.qualityLevels, p.selectedQuality, p.autoActiveHeight]);

  const enhancerParams = useMemo(
    () =>
      resolveEffectiveEnhancerParams({
        config: enhancerConfig,
        category: enhancerCategory,
        streamHeightPx: activeQualityHeight,
        legacyFilterPreset: videoFilterPreset,
      }),
    [enhancerConfig, enhancerCategory, activeQualityHeight, videoFilterPreset]
  );

  const [webglRejectedUrl, setWebglRejectedUrl] = useState<string | null>(null);
  const [webglActiveReady, setWebglActiveReady] = useState(false);

  useEffect(() => {
    setWebglActiveReady(false);
    setWebglRejectedUrl(null);
  }, [p.videoState.url]);

  const bypassWebGlForTv = shouldBypassWebGlEnhancer(p.isTvMode);

  const canMountWebGl =
    enhancerConfig.enabled &&
    isNativePlayable &&
    !p.isMinimized &&
    !isMultiGrid &&
    !p.batterySaverTvMode &&
    !bypassWebGlForTv &&
    webglRejectedUrl !== p.videoState.url;

  useEffect(() => {
    if (!enhancerParams.enabled) {
      setEnhancerActiveEngine('off');
      return;
    }
    if (canMountWebGl && webglActiveReady) {
      setEnhancerActiveEngine('webgl2');
      return;
    }
    setEnhancerActiveEngine('svg_css');
  }, [enhancerParams.enabled, canMountWebGl, webglActiveReady, setEnhancerActiveEngine]);

  const useCssFallbackFilter = enhancerParams.enabled && !(canMountWebGl && webglActiveReady);
  const legacyHueClass =
    !enhancerConfig.enabled && videoFilterPreset === 'technicolor'
      ? '-hue-rotate-3'
      : !enhancerConfig.enabled && videoFilterPreset === 'cyberpunk'
      ? 'hue-rotate-15'
      : '';

  const rotatedW = p.rotatedBox?.width || p.viewportDims.h;
  const rotatedH = p.rotatedBox?.height || p.viewportDims.w;

  return (
    <div
      data-live-connecting={liveConnecting ? 'true' : 'false'}
      data-player-rotated-stage={p.shouldRotate90 ? 'true' : 'false'}
      data-stage-expanded={p.isStageFullscreen}
      data-player-inline={!p.isStageFullscreen && !p.isTvMode && !p.isMinimized && !p.shouldRotate90 ? 'true' : 'false'}
      style={
        p.shouldRotate90
          ? {
              position: 'absolute',
              top: 0,
              left: 0,
              width: `${rotatedW}px`,
              height: `${rotatedH}px`,
              maxWidth: `${rotatedW}px`,
              maxHeight: `${rotatedH}px`,
              transform: `translate3d(${rotatedH}px, 0, 0) rotate(90deg)`,
              transformOrigin: '0 0',
            }
          : p.isStageFullscreen
          ? {
              position: 'relative',
              width: '100%',
              height: '100%',
            }
          : undefined
      }
      className={
        p.shouldRotate90
          ? 'overflow-hidden select-none bg-black'
          : 'relative w-full h-full overflow-hidden select-none'
      }
    >
      {enhancerConfig.enabled && (
        <svg aria-hidden="true" className="absolute w-0 h-0 overflow-hidden pointer-events-none">
          <defs>
            <filter id={SVG_ENHANCER_FILTER_ID} colorInterpolationFilters="sRGB">
              {enhancerParams.effectiveProfile === 'cartoon' ? (
                <>
                  <feColorMatrix type="saturate" values="1.28" result="sat" />
                  <feComponentTransfer in="sat" result="cel">
                    <feFuncR type="discrete" tableValues="0 0.14 0.30 0.46 0.62 0.78 0.92 1" />
                    <feFuncG type="discrete" tableValues="0 0.14 0.30 0.46 0.62 0.78 0.92 1" />
                    <feFuncB type="discrete" tableValues="0 0.16 0.32 0.48 0.64 0.80 0.93 1" />
                  </feComponentTransfer>
                  <feConvolveMatrix
                    in="cel"
                    order="3"
                    kernelMatrix="0 -0.45 0 -0.45 2.8 -0.45 0 -0.45 0"
                    preserveAlpha="true"
                  />
                </>
              ) : (
                <feConvolveMatrix
                  order="3"
                  kernelMatrix={enhancerParams.svgConvolveKernel}
                  preserveAlpha="true"
                />
              )}
            </filter>
          </defs>
        </svg>
      )}

      <PlayerTopHudBar
        lang={p.lang}
        videoState={p.videoState}
        isTvMode={p.isTvMode}
        isMinimized={p.isMinimized}
        isCompressed={p.isCompressed}
        isStageFullscreen={p.isStageFullscreen}
        isFullscreen={p.isFullscreen}
        isHorizontalFullscreen={p.isHorizontalFullscreen}
        showControls={p.showControls && !liveConnecting}
        localPlaying={p.localPlaying}
        duration={p.duration}
        currentTime={p.currentTime}
        playbackSpeed={p.playbackSpeed}
        isCastingToTv={p.isCastingToTv}
        hasConnectedSmartTv={p.hasConnectedSmartTv}
        showProMenu={p.showProMenu}
        isCinemaMode={p.isCinemaMode}
        isInPiP={p.isInPiP}
        vocalBoostEnabled={p.vocalBoostEnabled}
        activeSubId={p.activeSubId}
        canUseNativePiPOrCast={p.canUseNativePiPOrCast}
        voiceSlot={p.voiceSlot}
        enhancerSlot={
          p.isTvMode ? (
            <ImageEnhancerQuickControl
              lang={p.lang}
              category={enhancerCategory}
              isNativeStream={isNativePlayable}
              tvHudStyle
            />
          ) : undefined
        }
        onDirectCastToTv={() => {
          void p.handleDirectCastToTv();
        }}
        onOpenProMenu={() => p.setShowProMenu(true)}
        onTogglePiP={p.handleTogglePiP}
        onToggleMinimize={p.onToggleMinimize}
        onToggleFullscreen={p.handleToggleFullscreen}
        onExitTvMode={p.onExitTvMode}
        onClosePlayer={p.onClosePlayer}
        isTouchLocked={p.isTouchLocked}
        onToggleTouchLock={p.onToggleTouchLock}
        shouldRotate90={p.shouldRotate90}
      />

      {p.videoState.mode === 'idle' && !p.isExtracting && !p.isMinimized && (
        <IdleStandbyStage
          lang={p.lang}
          isTvMode={p.isTvMode}
          isFullscreen={p.isFullscreen}
          roomCode={p.roomCode}
          roomDisplayName={p.roomDisplayName}
          participantCount={p.participantCount}
          extractionError={p.extractionError}
          onToggleFullscreen={p.handleToggleFullscreen}
          onExitTvMode={p.onExitTvMode}
          onOpenCatalogSection={p.onOpenCatalogSection}
        />
      )}

      <div
        onClick={
          isMultiGrid
            ? undefined
            : p.isTouchLocked
            ? () => p.revealControls()
            : p.handleVideoSurfaceTap
        }
        className={`w-full h-full ${isNativePlayable ? gridContainerClass : 'hidden'}`}
      >
        <div
          className={
            isMultiGrid
              ? `relative w-full h-full min-h-0 bg-black overflow-hidden ${
                  totalScreens === 3 ? 'md:row-span-2' : ''
                } ${
                  audioSlot === 0
                    ? 'ring-2 ring-inset ring-emerald-400/80'
                    : 'border border-white/[0.08]'
                }`
              : 'relative w-full h-full'
          }
        >
          <video
            ref={p.videoRef}
            playsInline
            x-webkit-airplay="allow"
            onClick={(e) => {
              if (isMultiGrid && p.onSetMultiAudioSlot && audioSlot !== 0) {
                e.stopPropagation();
                triggerHaptic('light');
                p.onSetMultiAudioSlot(0);
                return;
              }
              if (p.isTouchLocked) {
                p.revealControls();
              } else {
                p.handleVideoSurfaceTap(e);
              }
            }}
            onLoadedMetadata={p.videoCallbacks.onLoadedMetadata}
            onEnded={p.videoCallbacks.onEnded}
            onTimeUpdate={p.videoCallbacks.onTimeUpdate}
            onProgress={p.videoCallbacks.onProgress}
            onDurationChange={(e) => p.setDuration(e.currentTarget.duration || 0)}
            onCanPlay={p.clearBufferingIndicator}
            onCanPlayThrough={p.clearBufferingIndicator}
            onWaiting={p.videoCallbacks.onWaiting}
            onStalled={p.videoCallbacks.onStalled}
            onPlaying={p.videoCallbacks.onPlaying}
            onPause={p.videoCallbacks.onPause}
            onVolumeChange={p.videoCallbacks.onVolumeChange}
            style={
              useCssFallbackFilter && !enhancerSplitView
                ? { filter: enhancerParams.svgFilterCss }
                : undefined
            }
            className={`w-full h-full ${
              p.tvAspectMode === 'cover'
                ? 'object-cover'
                : p.tvAspectMode === 'fill'
                ? 'object-fill'
                : 'object-contain'
            } ${legacyHueClass} bg-black cursor-pointer [transform:translateZ(0)]`}
          />

          {canMountWebGl && (
            <WebGlVideoEnhancerCanvas
              videoRef={p.videoRef}
              params={enhancerParams}
              aspectMode={p.tvAspectMode}
              splitView={enhancerSplitView}
              splitPercent={enhancerSplitPercent}
              pausedByThermal={p.batterySaverTvMode || p.isMinimized}
              onEngineReady={() => setWebglActiveReady(true)}
              onEngineFallback={() => {
                setWebglActiveReady(false);
                setWebglRejectedUrl(p.videoState.url);
              }}
            />
          )}

          <ZeroFlashZappingFrameHold
            videoRef={p.videoRef}
            streamKey={p.videoState.url || p.videoState.rawSourceUrl || ''}
            aspectMode={p.tvAspectMode}
          />

          {!canMountWebGl &&
            enhancerParams.enabled &&
            enhancerSplitView &&
            isNativePlayable &&
            !p.isMinimized && (
              <div
                aria-hidden="true"
                style={{
                  left: `${enhancerSplitPercent}%`,
                  backdropFilter: enhancerParams.cssOnlyFilter,
                  WebkitBackdropFilter: enhancerParams.cssOnlyFilter,
                }}
                className="absolute inset-y-0 right-0 pointer-events-none z-[15]"
              />
            )}

          {enhancerParams.enabled &&
            enhancerSplitView &&
            isNativePlayable &&
            !p.isMinimized &&
            !isMultiGrid && (
              <EnhancerSplitOverlay
                lang={p.lang}
                splitPercent={enhancerSplitPercent}
                shouldRotate90={p.shouldRotate90}
                onChangePercent={setEnhancerSplitPercent}
                onClose={() => setEnhancerSplitView(false)}
              />
            )}

          {isMultiGrid && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute top-0 inset-x-0 px-2 sm:px-2.5 py-1.5 bg-gradient-to-b from-black/92 via-black/60 to-transparent flex items-center justify-between gap-1.5 pointer-events-auto z-20"
            >
              <div className="min-w-0 flex items-center gap-1.5 text-[11px] font-semibold text-zinc-100 truncate">
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold tabular-nums shrink-0 ${
                    audioSlot === 0 ? 'bg-emerald-500 text-black' : 'bg-white/15 text-white'
                  }`}
                >
                  P1
                </span>
                <span className="truncate">{p.videoState.title}</span>
              </div>
              {p.onSetMultiAudioSlot && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    p.onSetMultiAudioSlot?.(0);
                  }}
                  className={`h-7 px-2 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
                    audioSlot === 0
                      ? 'bg-emerald-500 text-black'
                      : 'bg-black/75 hover:bg-white/20 text-zinc-200 border border-white/15'
                  }`}
                >
                  {audioSlot === 0 ? (
                    <Volume2 className="w-3 h-3 shrink-0" />
                  ) : (
                    <VolumeX className="w-3 h-3 shrink-0" />
                  )}
                  <span className="hidden sm:inline">
                    {audioSlot === 0
                      ? pickLang(p.lang, { es: 'Audio', ca: 'Àudio', en: 'Audio' })
                      : pickLang(p.lang, { es: 'Oír P1', ca: 'Sentir P1', en: 'Listen P1' })}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        <video
          ref={p.castBridgeVideoRef}
          preload="metadata"
          playsInline
          muted
          x-webkit-airplay="allow"
          className="absolute bottom-0 right-0 w-[2px] h-[2px] opacity-[0.01] pointer-events-none -z-10"
        />

        {isMultiGrid &&
          p.onSwapSecondaryStream &&
          p.onCloseSecondaryStream &&
          activeSecondaryStreams.map((secStream, slotIdx) => (
            <SecondaryHlsStage
              key={secStream.id || `${secStream.rawSourceUrl}-${slotIdx}`}
              secondaryStream={secStream}
              slotIndex={slotIdx}
              totalScreens={totalScreens}
              isAudioActive={audioSlot === slotIdx + 1}
              lang={p.lang}
              onFocusAudio={
                p.onSetMultiAudioSlot ? () => p.onSetMultiAudioSlot?.(slotIdx + 1) : undefined
              }
              onSwapWithPrimary={() => p.onSwapSecondaryStream?.(slotIdx)}
              onToggleLayout={totalScreens === 2 ? p.onToggleSecondaryLayout : undefined}
              onRetryStream={
                p.onRetrySecondarySlot ? () => p.onRetrySecondarySlot?.(slotIdx) : undefined
              }
              onCloseSecondary={() => p.onCloseSecondaryStream?.(slotIdx)}
              enhancerFilter={enhancerParams.enabled ? enhancerParams.svgFilterCss : undefined}
            />
          ))}
      </div>

      {isCornerPiP &&
        activeSecondaryStreams[0] &&
        p.onSwapSecondaryStream &&
        p.onToggleSecondaryLayout &&
        p.onCloseSecondaryStream && (
          <SecondaryHlsStage
            key={activeSecondaryStreams[0].id || activeSecondaryStreams[0].rawSourceUrl}
            secondaryStream={activeSecondaryStreams[0]}
            slotIndex={0}
            totalScreens={2}
            isAudioActive={audioSlot === 1}
            isCornerPiP
            lang={p.lang}
            onFocusAudio={p.onSetMultiAudioSlot ? () => p.onSetMultiAudioSlot?.(1) : undefined}
            onSwapWithPrimary={() => p.onSwapSecondaryStream?.(0)}
            onToggleLayout={p.onToggleSecondaryLayout}
            onRetryStream={
              p.onRetrySecondarySlot ? () => p.onRetrySecondarySlot?.(0) : undefined
            }
            onCloseSecondary={() => p.onCloseSecondaryStream?.(0)}
            enhancerFilter={enhancerParams.enabled ? enhancerParams.svgFilterCss : undefined}
          />
        )}

      <input
        ref={p.subtitleFileInputRef}
        type="file"
        accept=".srt,.vtt,text/plain"
        onChange={p.handleUploadLocalSubtitle}
        className="hidden"
      />

      <PlayerStageOverlays
        lang={p.lang}
        videoState={p.videoState}
        isMinimized={p.isMinimized}
        isCompressed={p.isCompressed}
        isTvMode={p.isTvMode}
        isStageFullscreen={p.isStageFullscreen}
        isExtracting={p.isExtracting && !presented}
        isBuffering={p.isBuffering && (!presented || confirmedLiveStall)}
        liveConnecting={liveConnecting}
        liveConnectionTitle={connectionTitleRef.current || liveTitle}
        livePictureReady={!p.isExtracting && !p.extractionError && (livePicture === 'ready' || livePicture === 'uninspectable')}
        onLiveConnectionTimeout={p.onLiveConnectionTimeout}
        streamRefreshPhase={p.streamRefreshPhase}
        streamError={p.streamError}
        videoRef={p.videoRef}
        extractionLabel={p.extractionLabel}
        extractingTitleCopy={p.extractingTitleCopy}
        extractingSubCopy={p.extractingSubCopy}
        floatingReactions={p.floatingReactions}
        seekRipple={p.seekRipple}
        activeLanguagePopup={liveConnecting ? null : p.activeLanguagePopup}
        playerToast={liveConnecting ? null : p.playerToast}
        recentIncomingChatBubble={p.recentIncomingChatBubble}
        floatingChatOpen={p.floatingChatOpen}
        isCastingToTv={p.isCastingToTv}
        batterySaverTvMode={p.batterySaverTvMode}
        hasConnectedSmartTv={p.hasConnectedSmartTv}
        castDeviceName={p.castDeviceName}
        showControls={p.showControls && !liveConnecting}
        hudMenuOpen={p.activeHudMenu !== null}
        localPlaying={p.localPlaying}
        currentTime={p.currentTime}
        duration={p.duration}
        activeSubId={p.activeSubId}
        parsedCues={p.parsedCues}
        subtitleOffsetSec={p.subtitleOffsetSec}
        subtitleSize={p.subtitleSize}
        subtitleStyle={p.subtitleStyle}
        autoNextCountdown={p.autoNextCountdown}
        onDismissLocalLangPopup={() => p.setLocalLangPopup(null)}
        onDismissLanguageNotice={p.onDismissLanguageNotice}
        onDismissChatBubble={() => p.setRecentIncomingChatBubble(null)}
        onToggleFloatingChat={p.onToggleFloatingChat}
        onDisableBatterySaverTvMode={() => p.setBatterySaverTvMode(false)}
        onExpandCompressed={p.onExpandCompressed}
        onCancelExtraction={p.onCancelExtraction}
        onClosePlayer={p.onClosePlayer}
        onForceReloadStream={p.handleForceReloadStream}
        onSelectTrack={p.onSelectTrack}
        onSeekRelative={p.handleSeekRelative}
        onScrub={p.handleScrub}
        onTogglePlay={p.handleTogglePlay}
        onNextEpisode={p.onNextEpisode}
        onAcceptAutoNext={() => {
          triggerHaptic('success');
          p.autoNextTriggeredUrlRef.current = p.videoState.url;
          p.setAutoNextCountdown(null);
          p.onNextEpisode?.();
        }}
        onCancelAutoNext={() => {
          p.setAutoNextCancelledForUrl(p.videoState.url);
          p.setAutoNextCountdown(null);
        }}
        isTouchLocked={p.isTouchLocked}
        onToggleTouchLock={p.onToggleTouchLock}
      />

      {p.videoState.mode === 'youtube' && (
        <div
          className="w-full h-full"
          style={
            enhancerParams.enabled && !p.isMinimized
              ? { filter: enhancerParams.cssOnlyFilter }
              : undefined
          }
        >
          <PlayerYoutubeStage
            containerId={p.ytContainerId}
            isMinimized={p.isMinimized}
            isMuted={p.isMuted}
            lang={p.lang}
            onToggleMute={p.handleToggleMute}
          />
        </div>
      )}

      {p.videoState.mode === 'embed' && p.videoState.url && (
        <div
          className="w-full h-full"
          style={
            enhancerParams.enabled && !p.isMinimized
              ? { filter: enhancerParams.cssOnlyFilter }
              : undefined
          }
        >
          <EmbedStagePanel
            lang={p.lang}
            videoState={p.videoState}
            isExtracting={p.isExtracting}
            isMinimized={p.isMinimized}
            isMobileExternal={p.isMobileExternal}
            externalWinState={p.externalWinState}
            externalTargetUrl={p.externalTargetUrl}
            embedWatchdogPhase={p.embedWatchdogPhase}
            activeEmbedInlineUrl={p.activeEmbedInlineUrl}
            activeEmbedDirectUrl={p.activeEmbedDirectUrl}
            lastAttemptedEmbedUrl={p.lastAttemptedEmbedUrl}
            embedRescueDismissedUrl={p.embedRescueDismissedUrl}
            setEmbedRescueDismissedUrl={p.setEmbedRescueDismissedUrl}
            onPrevEpisode={p.onPrevEpisode}
            onNextEpisode={p.onNextEpisode}
            onOpenControlledExternalWindow={p.openControlledExternalWindow}
            onFocusExternalWindow={p.handleFocusExternalWindow}
            onCloseExternalWindow={p.handleCloseExternalWindow}
            onSelectExternalServer={p.handleSelectExternalServer}
            onMarkInlineServerWorking={p.handleMarkInlineServerWorking}
            onRetryInlineEmbed={p.handleRetryInlineEmbed}
            onOpenInCloudBrowser={p.onOpenInCloudBrowser}
          />
        </div>
      )}

      {p.videoState.mode === 'cloud' && (
        <CloudBrowserOverlay
          lang={p.lang}
          videoState={p.videoState}
          cloudFrame={p.cloudFrame}
          cloudState={p.cloudState}
          cloudUrlInput={p.cloudUrlInput}
          setCloudUrlInput={p.setCloudUrlInput}
          isTvMode={p.isTvMode}
          isCinemaMode={p.isCinemaMode}
          onToggleCinemaMode={p.onToggleCinemaMode}
          onClosePlayer={p.onClosePlayer}
          onPromoteCloudStreamToNative={p.onPromoteCloudStreamToNative}
          onCloudWheel={p.videoCallbacks.handleCloudWheel}
          onCloudNavigate={p.videoCallbacks.handleCloudNavigate}
          onCloudCanvasClick={p.videoCallbacks.handleCloudCanvasClick}
        />
      )}

      {!p.isMinimized && !p.streamError && !liveConnecting && (p.videoState.mode === 'hls' || p.videoState.mode === 'direct') && (
        <PlayerTransportBar
          lang={p.lang}
          mode={p.videoState.mode}
          isLive={p.videoState.isLive}
          duration={p.duration}
          currentTime={p.currentTime}
          shouldRotate90={p.shouldRotate90}
          showControls={p.showControls}
          localPlaying={p.localPlaying}
          isMuted={p.isMuted}
          volume={p.volume}
          hlsAudioTracks={p.hlsAudioTracks}
          selectedHlsAudioTrack={p.selectedHlsAudioTrack}
          qualityLevels={p.qualityLevels}
          selectedQuality={p.selectedQuality}
          autoActiveHeight={p.autoActiveHeight}
          activeHudMenu={p.activeHudMenu}
          setActiveHudMenu={p.setActiveHudMenu}
          canUseNativePiPOrCast={p.canUseNativePiPOrCast}
          isInPiP={p.isInPiP}
          isFullscreen={p.isFullscreen}
          isHorizontalFullscreen={p.isHorizontalFullscreen}
          forceLandscapeRotation={p.forceLandscapeRotation}
          revealControls={p.revealControls}
          onScrub={p.handleScrub}
          onTogglePlay={p.handleTogglePlay}
          onToggleMute={p.handleToggleMute}
          onVolumeSlider={p.handleVolumeSlider}
          onSelectHlsAudioTrack={p.handleSelectHlsAudioTrack}
          onChangeQuality={p.handleChangeQuality}
          onTogglePiP={p.handleTogglePiP}
          onToggleLandscapeRotation={p.handleToggleLandscapeRotation}
          onToggleFullscreen={p.handleToggleFullscreen}
          isTouchLocked={p.isTouchLocked}
          onSeekRelative={p.handleSeekRelative}
          subtitleTracks={p.subtitleTracks}
          activeSubId={p.activeSubId}
          onSelectSubtitleTrack={p.onSelectSubtitleTrack}
          subtitleFileInputRef={p.subtitleFileInputRef}
          liveDvrEnabled={p.liveDvrEnabled}
          dvrRange={p.dvrRange}
          onJumpToLive={p.onJumpToLive}
          onOpenInstantClip={p.onOpenInstantClip}
          goalTimelinePins={p.goalTimelinePins}
        />
      )}

      {p.isMinimized && !liveConnecting && (
        <MiniPlayerHud
          lang={p.lang}
          title={p.videoState.title}
          mode={p.videoState.mode}
          isLive={p.videoState.isLive}
          duration={p.duration}
          currentTime={p.currentTime}
          localPlaying={p.localPlaying}
          isMuted={p.isMuted}
          volume={p.volume}
          canUseNativePiPOrCast={p.canUseNativePiPOrCast}
          onToggleMinimize={p.onToggleMinimize}
          onClosePlayer={p.onClosePlayer}
          onTogglePlay={p.handleTogglePlay}
          onToggleMute={p.handleToggleMute}
        />
      )}

      {p.isStageFullscreen && p.proSettingsProps && (
        <PlayerProSettingsModal {...p.proSettingsProps} inStageFullscreen />
      )}
    </div>
  );
};

interface ZeroFlashZappingFrameHoldProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  streamKey: string;
  aspectMode: 'contain' | 'cover' | 'fill';
}

const ZeroFlashZappingFrameHold: React.FC<ZeroFlashZappingFrameHoldProps> = ({
  videoRef,
  streamKey,
  aspectMode,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevStreamKeyRef = useRef<string>(streamKey);
  const [holdingFrame, setHoldingFrame] = useState(false);

  useEffect(() => {
    const prevKey = prevStreamKeyRef.current;
    prevStreamKeyRef.current = streamKey;
    if (!prevKey || !streamKey || prevKey === streamKey) return;

    const videoEl = videoRef.current;
    const canvasEl = canvasRef.current;
    if (!videoEl || !canvasEl || videoEl.readyState < 2 || videoEl.videoWidth <= 0 || videoEl.videoHeight <= 0) {
      return;
    }

    try {
      canvasEl.width = videoEl.videoWidth;
      canvasEl.height = videoEl.videoHeight;
      const ctx = canvasEl.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);
      setHoldingFrame(true);
    } catch {
      // Cross-origin tainted video canvas is non-fatal
      return;
    }

    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      setHoldingFrame(false);
    };

    const safetyTimer = window.setTimeout(release, 1800);
    videoEl.addEventListener('playing', release, { once: true });
    videoEl.addEventListener('loadeddata', release, { once: true });
    videoEl.addEventListener('error', release, { once: true });

    return () => {
      window.clearTimeout(safetyTimer);
      videoEl.removeEventListener('playing', release);
      videoEl.removeEventListener('loadeddata', release);
      videoEl.removeEventListener('error', release);
    };
  }, [streamKey, videoRef]);

  const objectFitClass =
    aspectMode === 'cover'
      ? 'object-cover'
      : aspectMode === 'fill'
        ? 'object-fill'
        : 'object-contain';

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 w-full h-full ${objectFitClass} z-[12] transition-opacity duration-200 ${
        holdingFrame ? 'opacity-100' : 'opacity-0'
      }`}
    />
  );
};

