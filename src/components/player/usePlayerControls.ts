import React, { useEffect, type MutableRefObject } from 'react';
import type Hls from 'hls.js';
import { triggerHaptic } from '../../utils/haptics';
import { pickLang } from '../../utils/i18n';
import { useAppStore } from '../../store/useAppStore';
import { detectNativeApkContext } from '../../utils/versionSync';
import { isCompactAndroidPipViewport, setAndroidPipPresentation } from './androidPipPresentation';
import {
  exitDocumentFullscreen,
  getDocumentFullscreenElement,
  isIosOrIpadOsUserAgent,
  isPhonePortraitDimensions,
  readVisualViewportRect,
  requestElementFullscreen,
} from '../../utils/appleSafari';
import { resolveTrackLang } from './trackLabelUtils';
import { clearTvChannelBadTracks } from '../../utils/tvTrackPreferences';
import type { HlsSegmentDvrBuffer } from '../../utils/hlsSegmentDvrBuffer';
import type { AppLanguage, LanguageNoticePopup, VideoState } from '../../types';
import type {
  ScreenOrientationWithLock,
  WebKitVideoElement,
  YouTubePlayerInstance,
} from './playerTypes';

interface UsePlayerControlsOptions {
  lang: AppLanguage;
  videoState: VideoState;
  stageWrapperRef: MutableRefObject<HTMLDivElement | null>;
  videoRef: MutableRefObject<HTMLVideoElement | null>;
  hlsRef: MutableRefObject<Hls | null>;
  hlsDvrBufferRef?: MutableRefObject<HlsSegmentDvrBuffer | null>;
  onRequestEvictedDvrReplay?: (targetSec: number) => void;
  ytPlayerRef: MutableRefObject<YouTubePlayerInstance | null>;
  showControlsRef: MutableRefObject<boolean>;
  lastMousePosRef: MutableRefObject<{ x: number; y: number } | null>;
  isMinimized: boolean;
  isTvMode: boolean;
  isCinemaMode: boolean;
  isMuted: boolean;
  setIsMuted: (muted: boolean) => void;
  setVolume: (vol: number) => void;
  localPlaying: boolean;
  setLocalPlaying: (playing: boolean) => void;
  currentTime: number;
  setCurrentTime: (sec: number) => void;
  duration: number;
  isFullscreen: boolean;
  setIsFullscreen: (fs: boolean) => void;
  isHorizontalFullscreen: boolean;
  setIsHorizontalFullscreen: (fs: boolean) => void;
  forceLandscapeRotation: boolean;
  setForceLandscapeRotation: (force: boolean) => void;
  setViewportDims: (dims: { w: number; h: number }) => void;
  setIsInPiP: (pip: boolean) => void;
  qualityLevels: { index: number; height: number; bitrate?: number }[];
  setSelectedQuality: (idx: number) => void;
  hlsAudioTracks: { id: number; name: string; lang: string; default?: boolean }[];
  setSelectedHlsAudioTrack: (id: number) => void;
  setActiveHudMenu: (menu: 'quality' | 'audio' | 'cc' | null) => void;
  setStreamError: (err: string | null) => void;
  setPlaybackSpeed: (rate: number) => void;
  setSeekRipple: (side: 'left' | 'right' | null) => void;
  subtitleTracks: { id: string; label: string; lang: string; url?: string }[];
  activeSubId: string;
  handleSelectSubtitleTrack: (id: string) => void;
  revealControls: () => void;
  hideControlsImmediately: () => void;
  showTransientToast: (msg: string) => void;
  triggerLocalLanguagePopup: (popup: Omit<LanguageNoticePopup, 'id'>) => void;
  onSyncAction: (
    action: 'play' | 'pause' | 'seek' | 'change_url',
    patch: Partial<VideoState>
  ) => void;
  onSelectTrack: (trackIndex: number, currentTimeSec: number) => void;
  onToggleCinemaMode?: () => void;
  onToggleMinimize?: () => void;
}

export function usePlayerControls(opts: UsePlayerControlsOptions) {
  const {
    lang,
    videoState,
    stageWrapperRef,
    videoRef,
    hlsRef,
    hlsDvrBufferRef,
    onRequestEvictedDvrReplay,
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
  } = opts;

  const handleSelectSpeed = (rate: number) => {
    setPlaybackSpeed(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
    if (ytPlayerRef.current?.setPlaybackRate) {
      try {
        ytPlayerRef.current.setPlaybackRate(rate);
      } catch {
        // ignore
      }
    }
  };

  const handleTogglePlay = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    triggerHaptic('light');
    revealControls();

    if (videoState.mode === 'youtube' && ytPlayerRef.current) {
      const state = ytPlayerRef.current.getPlayerState?.();
      if (state === 1) {
        ytPlayerRef.current.pauseVideo?.();
        setLocalPlaying(false);
        onSyncAction('pause', {
          isPlaying: false,
          currentTime: ytPlayerRef.current.getCurrentTime?.() || 0,
        });
      } else {
        ytPlayerRef.current.playVideo?.();
        setLocalPlaying(true);
        onSyncAction('play', {
          isPlaying: true,
          currentTime: ytPlayerRef.current.getCurrentTime?.() || 0,
        });
      }
      return;
    }

    const video = videoRef.current;
    if (!video || (videoState.mode !== 'hls' && videoState.mode !== 'direct')) return;

    const isSeekHolding = video.dataset.riffanVodSeekHold === '1';
    if ((video.paused && !isSeekHolding) || !localPlaying) {
      delete video.dataset.riffanUserPaused;
      delete video.dataset.riffanVodSeekHold;
      video.play().catch(() => {});
      setLocalPlaying(true);
      onSyncAction('play', {
        isPlaying: true,
        currentTime: video.currentTime || currentTime || 0,
      });
    } else {
      delete video.dataset.riffanVodSeekHold;
      video.dataset.riffanUserPaused = '1';
      video.pause();
      setLocalPlaying(false);
      onSyncAction('pause', {
        isPlaying: false,
        currentTime: video.currentTime || currentTime || 0,
      });
    }
  };

  const getLiveDvrBounds = (video: HTMLVideoElement): { start: number; end: number; mseStart: number } | null => {
    try {
      const segRange = hlsDvrBufferRef?.current?.getMediaRange() || null;
      if (video.seekable && video.seekable.length > 0) {
        const end = video.seekable.end(video.seekable.length - 1);
        const mseStart =
          video.buffered && video.buffered.length > 0
            ? video.buffered.start(0)
            : video.seekable.start(0);
        const rawStart = segRange ? Math.min(mseStart, segRange.startSec) : video.seekable.start(0);
        const start = Math.max(rawStart, end - 600);
        if (Number.isFinite(start) && Number.isFinite(end) && end > start + 0.5) {
          return { start, end, mseStart };
        }
      }
      if (video.buffered && video.buffered.length > 0) {
        const end = video.buffered.end(video.buffered.length - 1);
        const mseStart = video.buffered.start(0);
        const rawStart = segRange ? Math.min(mseStart, segRange.startSec) : mseStart;
        const start = Math.max(rawStart, end - 600);
        if (Number.isFinite(start) && Number.isFinite(end) && end > start + 0.5) {
          return { start, end, mseStart };
        }
      }
      if (segRange && segRange.endSec - segRange.startSec > 1) {
        return { start: segRange.startSec, end: segRange.endSec, mseStart: segRange.startSec };
      }
    } catch {
      // ignore
    }
    return null;
  };

  const handleSeekRelative = (deltaSec: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const liveDvrEnabled = useAppStore.getState().liveDvrEnabled;
    if (videoState.isLive && !liveDvrEnabled) return;
    triggerHaptic('light');
    revealControls();

    const side: 'left' | 'right' = deltaSec < 0 ? 'left' : 'right';
    setSeekRipple(side);
    setTimeout(() => setSeekRipple(null), 550);

    if (videoState.mode === 'youtube' && ytPlayerRef.current?.seekTo && !videoState.isLive) {
      const baseTime = ytPlayerRef.current.getCurrentTime?.() || currentTime || 0;
      const target = Math.max(0, baseTime + deltaSec);
      ytPlayerRef.current.seekTo(target, true);
      setCurrentTime(target);
      onSyncAction('seek', { currentTime: target, isPlaying: localPlaying });
      return;
    }

    const video = videoRef.current;
    if (!video) return;
    const baseTime =
      Number.isFinite(video.currentTime) && video.currentTime > 0
        ? video.currentTime
        : currentTime || videoState.currentTime || 0;

    if (videoState.isLive && liveDvrEnabled) {
      const bounds = getLiveDvrBounds(video);
      if (!bounds) {
        showTransientToast(
          pickLang(lang, {
            es: 'Acumulando buffer DVR (espera unos segundos)...',
            ca: 'Acumulant buffer DVR (espera uns segons)...',
            en: 'Buffering Live DVR window...',
          })
        );
        return;
      }
      const target = Math.max(bounds.start, Math.min(bounds.end - 0.5, baseTime + deltaSec));
      if (
        target < bounds.mseStart - 2 &&
        hlsDvrBufferRef?.current?.hasMediaTime(target) &&
        onRequestEvictedDvrReplay
      ) {
        onRequestEvictedDvrReplay(target);
        return;
      }
      try {
        video.currentTime = target;
      } catch {
        // ignore
      }
      setCurrentTime(target);
      return;
    }

    const maxDur =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : duration > 0
        ? duration
        : Infinity;
    const target = Math.max(0, Math.min(maxDur, baseTime + deltaSec));
    try {
      video.currentTime = target;
    } catch {
      // ignore if media not yet seekable
    }
    setCurrentTime(target);
    onSyncAction('seek', { currentTime: target, isPlaying: !video.paused });
  };

  const handleVideoSurfaceTap = (e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    if (isMinimized) {
      return;
    }
    lastMousePosRef.current = { x: e.clientX, y: e.clientY };

    if (showControlsRef.current) {
      hideControlsImmediately();
    } else {
      revealControls();
    }
  };

  const handleToggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    if (videoState.mode === 'youtube' && ytPlayerRef.current) {
      try {
        const currentlyMuted = Boolean(ytPlayerRef.current.isMuted?.()) || isMuted;
        if (currentlyMuted) {
          ytPlayerRef.current.unMute?.();
          ytPlayerRef.current.setVolume?.(100);
          ytPlayerRef.current.playVideo?.();
          setIsMuted(false);
          setVolume(1);
        } else {
          ytPlayerRef.current.mute?.();
          setIsMuted(true);
        }
      } catch {
        // ignore
      }
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
    if (!nextMuted && video.volume === 0) {
      video.volume = 0.85;
      setVolume(0.85);
    }
  };

  const handleVolumeSlider = (val: number) => {
    setVolume(val);
    if (videoState.mode === 'youtube' && ytPlayerRef.current) {
      try {
        ytPlayerRef.current.setVolume?.(Math.round(val * 100));
        if (val > 0) {
          ytPlayerRef.current.unMute?.();
          setIsMuted(false);
        } else {
          ytPlayerRef.current.mute?.();
          setIsMuted(true);
        }
      } catch {
        // ignore
      }
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    video.volume = val;
    video.muted = val === 0;
    setIsMuted(val === 0);
  };

  const handleScrub = (nextSec: number) => {
    const video = videoRef.current;
    const liveDvrEnabled = useAppStore.getState().liveDvrEnabled;
    if (!video || !Number.isFinite(nextSec) || (videoState.isLive && !liveDvrEnabled)) return;
    if (videoState.isLive && liveDvrEnabled) {
      const bounds = getLiveDvrBounds(video);
      const clamped = bounds
        ? Math.max(bounds.start, Math.min(bounds.end - 0.5, nextSec))
        : Math.max(0, nextSec);
      if (
        bounds &&
        clamped < bounds.mseStart - 2 &&
        hlsDvrBufferRef?.current?.hasMediaTime(clamped) &&
        onRequestEvictedDvrReplay
      ) {
        onRequestEvictedDvrReplay(clamped);
        return;
      }
      try {
        video.currentTime = clamped;
      } catch {
        // ignore
      }
      setCurrentTime(clamped);
      return;
    }
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    const target = Math.max(0, Math.min(video.duration, nextSec));
    try {
      video.currentTime = target;
    } catch {
      return;
    }
    setCurrentTime(target);
    onSyncAction('seek', {
      currentTime: target,
      isPlaying: !video.paused || video.dataset.riffanVodSeekHold === '1',
    });
  };

  const handleJumpToLive = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const video = videoRef.current;
    if (!video || !videoState.isLive) return;
    triggerHaptic('medium');
    revealControls();
    let liveEdge: number | null = null;
    const hlsLivePos = hlsRef.current?.liveSyncPosition;
    if (typeof hlsLivePos === 'number' && Number.isFinite(hlsLivePos) && hlsLivePos > 0) {
      liveEdge = hlsLivePos;
    } else {
      const bounds = getLiveDvrBounds(video);
      if (bounds) {
        liveEdge = Math.max(bounds.start, bounds.end - 1.2);
      }
    }
    if (liveEdge !== null) {
      try {
        video.currentTime = liveEdge;
        setCurrentTime(liveEdge);
      } catch {
        // ignore
      }
    } else if (hlsRef.current) {
      try {
        hlsRef.current.startLoad(-1);
      } catch {
        // ignore
      }
    }
    if (video.paused) {
      video.play().catch(() => {});
      setLocalPlaying(true);
    }
    showTransientToast(
      pickLang(lang, {
        es: 'Sincronizado al borde del directo',
        ca: 'Sincronitzat al directe',
        en: 'Synced to live edge',
      })
    );
  };

  const readVisualViewportDims = () => {
    const r = readVisualViewportRect();
    return { w: r.w, h: r.h };
  };

  const handleToggleFullscreen = async (e?: React.MouseEvent, preferCssStageOnly = false) => {
    e?.stopPropagation();
    triggerHaptic('light');
    revealControls();
    const container = stageWrapperRef.current;
    const video = videoRef.current as WebKitVideoElement | null;

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    const touchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
    const isIosDevice = isIosOrIpadOsUserAgent(ua, touchPoints);
    const isNativeVideoMode = videoState.mode === 'hls' || videoState.mode === 'direct';

    const currentlyFull =
      Boolean(getDocumentFullscreenElement()) || isHorizontalFullscreen || isFullscreen;
    if (currentlyFull) {
      setIsHorizontalFullscreen(false);
      setIsFullscreen(false);
      setForceLandscapeRotation(false);
      try {
        (window.screen?.orientation as unknown as ScreenOrientationWithLock)?.unlock?.();
      } catch {
        // ignore
      }
      if (getDocumentFullscreenElement()) {
        try {
          await exitDocumentFullscreen();
        } catch {
          // ignore
        }
      }
      const wkExit = (video as unknown as { webkitExitFullscreen?: () => void } | null)
        ?.webkitExitFullscreen;
      if (typeof wkExit === 'function') {
        try {
          wkExit.call(video);
        } catch {
          // ignore
        }
      }
      setTimeout(() => {
        setViewportDims(readVisualViewportDims());
      }, 120);
      return;
    }

    // On iOS Safari, invoking native webkitEnterFullscreen directly gives true edge-to-edge full screen
    // when metadata is ready, unless the user explicitly requested the CSS landscape rotation stage.
    if (!preferCssStageOnly && isIosDevice && isNativeVideoMode && video?.webkitEnterFullscreen) {
      try {
        setForceLandscapeRotation(false);
        setIsHorizontalFullscreen(false);
        video.webkitEnterFullscreen();
        return;
      } catch {
        // Fall through cleanly to unrotated full-bleed stage if native call throws (e.g. before loadedmetadata)
      }
    }

    const initialDims = readVisualViewportDims();
    // Only apply CSS 90deg rotation automatically when explicitly requested via the Rotate button
    // (or native fullscreen succeeded without orientation lock). Never trap portrait Safari/iOS WebViews
    // inside a clipped sideways CSS rotation on normal fullscreen tap.
    const shouldDefaultRotate = Boolean(preferCssStageOnly) && isPhonePortraitDimensions(initialDims.w, initialDims.h);
    setForceLandscapeRotation(shouldDefaultRotate);
    setIsHorizontalFullscreen(true);
    setIsFullscreen(true);
    setViewportDims(initialDims);

    try {
      await requestElementFullscreen(container);
    } catch {
      // Fallback: CSS Fullscreen Stage is active bounded to visualViewport
    }

    try {
      const ori = window.screen?.orientation as unknown as ScreenOrientationWithLock | undefined;
      if (ori?.lock) {
        await ori.lock('landscape');
      }
    } catch {
      // ignore
    }

    setTimeout(() => {
      setViewportDims(readVisualViewportDims());
    }, 120);
    setTimeout(() => {
      setViewportDims(readVisualViewportDims());
    }, 350);

    showTransientToast(
      shouldDefaultRotate
        ? pickLang(lang, {
            es: 'Pantalla completa horizontal (16:9) activada',
            ca: 'Pantalla completa horitzontal (16:9) activada',
            en: 'Landscape fullscreen enabled',
          })
        : pickLang(lang, {
            es: 'Pantalla completa activada',
            ca: 'Pantalla completa activada',
            en: 'Fullscreen enabled',
          })
    );
  };

  const handleToggleLandscapeRotation = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    triggerHaptic('medium');
    revealControls();

    if (!isHorizontalFullscreen && !isFullscreen) {
      await handleToggleFullscreen(e, true);
      return;
    }

    const nextForce = !forceLandscapeRotation;
    setForceLandscapeRotation(nextForce);
    try {
      const ori = window.screen?.orientation as unknown as ScreenOrientationWithLock | undefined;
      if (nextForce && ori?.lock) {
        await ori.lock('landscape');
      } else if (!nextForce && ori?.unlock) {
        ori.unlock();
      }
    } catch {
      // ignore
    }
    showTransientToast(
      nextForce
        ? pickLang(lang, {
            es: 'Vista horizontal (16:9) activada',
            ca: 'Vista horitzontal (16:9) activada',
            en: 'Horizontal view enabled',
          })
        : pickLang(lang, {
            es: 'Vista vertical activada',
            ca: 'Vista vertical activada',
            en: 'Vertical view enabled',
          })
    );
  };

  const handleTogglePiP = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    triggerHaptic('medium');
    const video = videoRef.current as WebKitVideoElement | null;

    const hasLoadedSource =
      Boolean(videoState.url) ||
      Boolean(video?.currentSrc) ||
      Boolean(video?.src) ||
      localPlaying ||
      currentTime > 0 ||
      Boolean(video && video.readyState >= 1);
    const isActuallyUnloaded = videoState.mode === 'idle' || !hasLoadedSource;

    if (isActuallyUnloaded) {
      showTransientToast(
        pickLang(lang, {
          es: 'Inicia la reproducción un segundo antes de activar pantalla flotante',
          ca: 'Inicia la reproducció un segon abans d’activar la pantalla flotant',
          en: 'Play the video first to enable floating PiP window',
        })
      );
      return;
    }

    const nativeCtx = detectNativeApkContext();
    const surface = videoState.mode === 'youtube' ? ytPlayerRef.current?.getIframe?.() : video;
    if (
      nativeCtx.isNativeApkShell &&
      nativeCtx.isAndroidMobileApk &&
      typeof window !== 'undefined' && surface
    ) {
      // Switch to the clean video surface before Android captures the Activity.
      setAndroidPipPresentation(surface, true);
      try {
        const ack = window.prompt('__riffan_pip__');
        if (ack === 'ok') {
          setIsInPiP(true);
          // Older shells may acknowledge PiP even if Android rejected entry.
          window.setTimeout(() => {
            if (document.visibilityState === 'visible' &&
                !isCompactAndroidPipViewport(window.innerWidth, window.innerHeight)) {
              setAndroidPipPresentation(surface, false);
              setIsInPiP(false);
            }
          }, 1800);
          return;
        }
      } catch {
        // Fall through cleanly to browser/mini-player fallback
      }
      setAndroidPipPresentation(surface, false);
    }

    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        setIsInPiP(false);
        return;
      }
      if (
        video?.webkitPresentationMode === 'picture-in-picture' &&
        video?.webkitSetPresentationMode
      ) {
        video.webkitSetPresentationMode('inline');
        setIsInPiP(false);
        return;
      }
      if (video?.requestPictureInPicture) {
        try {
          await video.requestPictureInPicture();
          setIsInPiP(true);
          return;
        } catch {
          // Safari iOS/macOS may reject requestPictureInPicture while supporting webkitSetPresentationMode
        }
      }
      if (
        video?.webkitSupportsPresentationMode?.('picture-in-picture') &&
        video?.webkitSetPresentationMode
      ) {
        const nextMode =
          video.webkitPresentationMode === 'picture-in-picture'
            ? 'inline'
            : 'picture-in-picture';
        video.webkitSetPresentationMode(nextMode);
        setIsInPiP(nextMode === 'picture-in-picture');
        return;
      }
    } catch {
      // Android WebView & some mobile browsers throw NotSupportedError / InvalidStateError on native PiP
      // even while actively playing; fall through cleanly to our in-app floating mini-player dock.
    }

    if (!isMinimized && onToggleMinimize) {
      if (isHorizontalFullscreen || isFullscreen) {
        await handleToggleFullscreen(undefined, false);
      }
      onToggleMinimize();
      showTransientToast(
        pickLang(lang, {
          es: 'Mini-reproductor flotante activado',
          ca: 'Mini-reproductor flotant activat',
          en: 'Floating mini-player enabled',
        })
      );
      return;
    }

    showTransientToast(
      pickLang(lang, {
        es: 'Tu visor actual no permite PiP del sistema; usa el mini-reproductor de la app',
        ca: 'El visor actual no admet PiP del sistema; fes servir el mini-reproductor de l’app',
        en: 'System PiP is not available here; use the in-app mini-player',
      })
    );
  };

  const handleChangeQuality = (levelIndex: number) => {
    setSelectedQuality(levelIndex);
    setActiveHudMenu(null);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
    const chosenLevel = qualityLevels.find((q) => q.index === levelIndex);
    showTransientToast(
      levelIndex === -1
        ? pickLang(lang, {
            es: 'Calidad: Automática (ABR)',
            ca: 'Qualitat: Automàtica (ABR)',
            en: 'Quality: Auto (ABR)',
          })
        : pickLang(lang, {
            es: `Calidad fijada en ${chosenLevel?.height || ''}p`,
            ca: `Qualitat fixada a ${chosenLevel?.height || ''}p`,
            en: `Quality locked to ${chosenLevel?.height || ''}p`,
          })
    );
  };

  const handleSelectHlsAudioTrack = (trackId: number) => {
    setSelectedHlsAudioTrack(trackId);
    setActiveHudMenu(null);
    if (hlsRef.current) {
      hlsRef.current.audioTrack = trackId;
    }
    const found = hlsAudioTracks.find((tr) => tr.id === trackId);
    showTransientToast(
      pickLang(lang, {
        es: `Audio: ${found?.name || `Pista ${trackId + 1}`}`,
        ca: `Àudio: ${found?.name || `Pista ${trackId + 1}`}`,
        en: `Audio: ${found?.name || `Track ${trackId + 1}`}`,
      })
    );
  };

  const handleForceReloadStream = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    triggerHaptic('medium');
    setStreamError(null);
    clearTvChannelBadTracks(videoState.title);
    if (videoState.tracks.length > 0) {
      onSelectTrack(videoState.activeTrackIndex, currentTime);
    } else if (hlsRef.current) {
      hlsRef.current.startLoad();
    } else if (videoRef.current && videoState.url) {
      videoRef.current.load();
      videoRef.current.play().catch(() => {});
    }
  };

  const handleQuickLanguageSwitch = (targetLangCode: 'ES' | 'LAT' | 'VOSE' | 'EN' | 'CAT') => {
    triggerHaptic('light');
    const langDisplayNames: Record<'ES' | 'LAT' | 'VOSE' | 'EN' | 'CAT', string> = {
      ES: 'Castellano (España)',
      CAT: 'Català',
      LAT: 'Español Latino',
      VOSE: 'Subtitulado (VOSE)',
      EN: 'Inglés Original (EN)',
    };
    const requestedName = langDisplayNames[targetLangCode];

    const matchingIdx = (videoState.tracks || []).findIndex(
      (tr) =>
        resolveTrackLang(tr, {
          subtitle: videoState.subtitle,
          title: videoState.title,
        }) === targetLangCode
    );

    if (matchingIdx === -1) {
      const availableLabels = Array.from(
        new Set((videoState.tracks || []).map((tr) => tr.label).filter(Boolean))
      );
      triggerLocalLanguagePopup({
        type: 'warning',
        title: `Idioma no disponible: ${requestedName}`,
        subtitle:
          availableLabels.length > 0
            ? `Este título solo está disponible en: ${availableLabels.join(' · ')}`
            : 'No hay pistas alternativas disponibles para este contenido.',
      });
      return;
    }

    const targetTrack = videoState.tracks[matchingIdx];
    if (matchingIdx === videoState.activeTrackIndex) {
      triggerLocalLanguagePopup({
        type: 'success',
        title: `Reproduciendo en: ${targetTrack.label}`,
        subtitle: 'Este idioma ya se encuentra activo en el reproductor.',
      });
      return;
    }

    triggerLocalLanguagePopup({
      type: 'success',
      title: `Cambiando idioma a: ${targetTrack.label}`,
      subtitle: 'Sincronizando señal de audio HD en la sala...',
    });
    onSelectTrack(matchingIdx, currentTime);
  };

  // Keyboard shortcuts for Modo Cine (T / Escape) when player is active
  useEffect(() => {
    if (isTvMode || videoState.mode === 'idle') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Escape' && !getDocumentFullscreenElement()) {
        if (isHorizontalFullscreen) {
          void handleToggleFullscreen();
        } else if (isCinemaMode) {
          onToggleCinemaMode?.();
        }
      } else if ((e.key === 't' || e.key === 'T') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        onToggleCinemaMode?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTvMode, videoState.mode, isCinemaMode, isHorizontalFullscreen, onToggleCinemaMode]);

  // Global PC Keyboard Shortcuts (Space/K, F, M, J/ArrowLeft, L/ArrowRight, C)
  useEffect(() => {
    if (videoState.mode === 'idle' || videoState.mode === 'cloud') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === ' ' || key === 'k') {
        e.preventDefault();
        handleTogglePlay();
      } else if (key === 'f') {
        e.preventDefault();
        handleToggleFullscreen();
      } else if (key === 'm') {
        e.preventDefault();
        const v = videoRef.current;
        if (v) {
          const next = !v.muted;
          v.muted = next;
          setIsMuted(next);
          showTransientToast(next ? '🔇 Silenciado' : '🔊 Sonido activo');
        }
      } else if ((key === 'arrowleft' || key === 'j') && (!videoState.isLive || useAppStore.getState().liveDvrEnabled)) {
        e.preventDefault();
        handleSeekRelative(-10);
        setSeekRipple('left');
        setTimeout(() => setSeekRipple(null), 500);
      } else if ((key === 'arrowright' || key === 'l') && (!videoState.isLive || useAppStore.getState().liveDvrEnabled)) {
        e.preventDefault();
        handleSeekRelative(10);
        setSeekRipple('right');
        setTimeout(() => setSeekRipple(null), 500);
      } else if (key === 'arrowup') {
        e.preventDefault();
        revealControls();
        if (videoState.mode === 'youtube' && ytPlayerRef.current) {
          const curVol = Math.min(100, (ytPlayerRef.current.getVolume?.() ?? 80) + 10);
          ytPlayerRef.current.unMute?.();
          ytPlayerRef.current.setVolume?.(curVol);
          setIsMuted(false);
          setVolume(curVol / 100);
          showTransientToast(`🔊 ${curVol}%`);
        } else if (videoRef.current) {
          const nextVol = Math.min(1, Number(((videoRef.current.volume || 0) + 0.1).toFixed(2)));
          videoRef.current.muted = false;
          videoRef.current.volume = nextVol;
          setIsMuted(false);
          setVolume(nextVol);
          showTransientToast(`🔊 ${Math.round(nextVol * 100)}%`);
        }
      } else if (key === 'arrowdown') {
        e.preventDefault();
        revealControls();
        if (videoState.mode === 'youtube' && ytPlayerRef.current) {
          const curVol = Math.max(0, (ytPlayerRef.current.getVolume?.() ?? 80) - 10);
          if (curVol === 0) ytPlayerRef.current.mute?.();
          ytPlayerRef.current.setVolume?.(curVol);
          setIsMuted(curVol === 0);
          setVolume(curVol / 100);
          showTransientToast(curVol === 0 ? '🔇 0%' : `🔉 ${curVol}%`);
        } else if (videoRef.current) {
          const nextVol = Math.max(0, Number(((videoRef.current.volume || 0) - 0.1).toFixed(2)));
          videoRef.current.volume = nextVol;
          videoRef.current.muted = nextVol === 0;
          setIsMuted(nextVol === 0);
          setVolume(nextVol);
          showTransientToast(nextVol === 0 ? '🔇 0%' : `🔉 ${Math.round(nextVol * 100)}%`);
        }
      } else if (
        key === 'enter' &&
        tag !== 'button' &&
        tag !== 'a' &&
        (videoState.mode === 'hls' || videoState.mode === 'direct' || videoState.mode === 'youtube')
      ) {
        e.preventDefault();
        handleTogglePlay();
      } else if (key === 'c' && subtitleTracks.length > 0) {
        e.preventDefault();
        const subOptions = ['off', ...subtitleTracks.map((s) => s.id)];
        const curIdx = Math.max(0, subOptions.indexOf(activeSubId));
        const nextSub = subOptions[(curIdx + 1) % subOptions.length];
        handleSelectSubtitleTrack(nextSub);
      } else if (
        (key === 'pageup' || key === 'channelup') &&
        videoState.isLive &&
        videoState.tracks.length > 1
      ) {
        e.preventDefault();
        const len = videoState.tracks.length;
        const nextIdx = (videoState.activeTrackIndex + 1) % len;
        onSelectTrack(nextIdx, 0);
        const nextTrack = videoState.tracks[nextIdx];
        showTransientToast(`📡 Señal ${nextIdx + 1}/${len}: ${nextTrack?.label || 'Alternativa'}`);
      } else if (
        (key === 'pagedown' || key === 'channeldown') &&
        videoState.isLive &&
        videoState.tracks.length > 1
      ) {
        e.preventDefault();
        const len = videoState.tracks.length;
        const nextIdx = (videoState.activeTrackIndex - 1 + len) % len;
        onSelectTrack(nextIdx, 0);
        const nextTrack = videoState.tracks[nextIdx];
        showTransientToast(`📡 Señal ${nextIdx + 1}/${len}: ${nextTrack?.label || 'Alternativa'}`);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [videoState.mode, videoState.isLive, videoState.tracks, videoState.activeTrackIndex, subtitleTracks, activeSubId, onSelectTrack, showTransientToast]);

  return {
    handleSelectSpeed,
    handleTogglePlay,
    handleSeekRelative,
    handleVideoSurfaceTap,
    handleToggleMute,
    handleVolumeSlider,
    handleScrub,
    handleJumpToLive,
    handleToggleFullscreen,
    handleToggleLandscapeRotation,
    handleTogglePiP,
    handleChangeQuality,
    handleSelectHlsAudioTrack,
    handleForceReloadStream,
    handleQuickLanguageSwitch,
  };
}
