import { createPlaybackContinuity } from './playbackContinuity';
import { observePlayback } from './observePlayback';
import {
  liveManifestMaxRetries,
  manifestStartupWatchdogMs,
  manifestTimeoutMs,
} from '../../../shared/liveManifestTiming';
import {
  computeBufferedAheadSeconds,
  computeEffectiveHlsBufferLimits,
  computeQuotaStepDownConfig,
  computeVodBufferBudget,
  isVodStartupOrResumeFrozen,
  playlistRecoveryAction,
  findSmallBufferGap,
  shouldForceVodDomSeek,
  shouldReleaseVodInitialPrebuffer,
  shouldReleaseVodSeekPrebuffer,
  singleSourceRetryMs,
  shouldEscalateDirectVodToTranscode,
} from './playbackRecoveryPolicy';
import { noteLiveResult } from '../../hooks/playback/liveBackup';
import { useEffect, useRef, type MutableRefObject } from 'react';
import type Hls from 'hls.js';
import type { ErrorData } from 'hls.js';
import { loadHlsModule, supportsMseQuick } from '../../core/cine/hlsLoader';
import { pickLang } from '../../utils/i18n';
import { computeNetworkAdaptationProfile } from '../../utils/networkAdaptation';
import type { AppLanguage, VideoState } from '../../types';
import { formatTimecode, type StreamRefreshPhase } from './playerTypes';
import { useAppStore } from '../../store/useAppStore';
import {
  createLivePlaybackHealthMonitor,
  isAndroidChromeBrowser,
} from './hlsHealthWatchdog';
import {
  acquireSingleHardwareDecoder,
  classifyHttpOrMediaFailure,
  computeRetryBackoffMs,
  createPlaylistSequenceTracker,
  createPtsDiscontinuityGuard,
  detectHlsPlatformStrategy,
  isRealAppleEngine,
  normalizeAndValidateVideoSource,
  releaseHtmlVideoElement,
  selectPlayableHlsLevelIndices,
  shouldUseLowMemoryTvBuffer,
  toHttpsSafeLiveStreamUrl,
} from '../../utils/videoPlaybackStateMachine';
import { HlsSegmentDvrBuffer } from '../../utils/hlsSegmentDvrBuffer';
import { saveTvGoodTrackIndex } from '../../utils/tvTrackPreferences';
import { formatSportsAudioTrackName } from './trackLabelUtils';
import { reportClientTelemetryEvent } from '../../utils/clientTelemetry';
import {
  ensureActivePlaybackTrace,
  markPlaybackTraceError,
  markPlaybackTraceEvent,
  recordPlaybackTraceNetworkEvent,
} from '../../utils/playbackDiagnosticTracer';
import {
  computeFastAdaptiveAbrConfig,
  computeTurboRecoveryStartSec,
  createPlaybackQoeTracker,
  extractTurboErrorDetails,
  isDecodeFatalOrRepeatedError,
  shouldTriggerFrozenFrameRecovery,
  shouldTriggerStartupStallRecovery,
  shouldTriggerTurboMidstreamFallback,
  withTurboBypassParam,
  type PlaybackQoeSnapshot,
  type PlaybackStartupStage,
} from './turboPlaybackRecovery';

function requestPolicy(
  timeout: number,
  maxNumRetry: number,
  retryDelayMs: number,
  maxTtfbMs = timeout
) {
  const retry = { maxNumRetry, retryDelayMs, maxRetryDelayMs: 3000 };
  return { default: {
    maxTimeToFirstByteMs: maxTtfbMs, maxLoadTimeMs: timeout,
    timeoutRetry: { ...retry }, errorRetry: { ...retry },
  } };
}

interface UseHlsPlaybackEngineOptions {
  lang: AppLanguage;
  videoState: VideoState;
  videoRef: MutableRefObject<HTMLVideoElement | null>;
  hlsRef: MutableRefObject<Hls | null>;
  hlsDvrBufferRef?: MutableRefObject<HlsSegmentDvrBuffer | null>;
  isApplyingRemoteRef: MutableRefObject<boolean>;
  streamLoadStartRef: MutableRefObject<number>;
  qoeStartupSentForUrlRef: MutableRefObject<string>;
  rebufferCountRef: MutableRefObject<number>;
  smoothDriftTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  isCastingToTv: boolean;
  hasConnectedSmartTv: boolean;
  batterySaverTvMode: boolean;
  setBatterySaverTvMode: (next: boolean) => void;
  isTvMode: boolean;
  playbackSpeed: number;
  syncOffsetMs: number;
  setIsBuffering: (next: boolean) => void;
  setStreamRefreshPhase: (phase: StreamRefreshPhase) => void;
  clearBufferingIndicator: () => void;
  setStreamError: (err: string | null) => void;
  setQualityLevels: (levels: { index: number; height: number; bitrate?: number }[]) => void;
  setSelectedQuality: (level: number) => void;
  setAutoActiveHeight: (height: number | null) => void;
  setHlsAudioTracks: (
    tracks: { id: number; name: string; lang: string; default?: boolean }[]
  ) => void;
  setSelectedHlsAudioTrack: (trackId: number) => void;
  setActiveHudMenu: (menu: 'quality' | 'audio' | 'cc' | null) => void;
  userMuted?: boolean;
  setIsMuted: (muted: boolean) => void;
  onAutoplayBlockedMute?: () => void;
  onClearAutoplayBlockedMute?: () => void;
  setLocalPlaying: (playing: boolean) => void;
  scheduleHideControls: () => void;
  showTransientToast: (msg: string) => void;
  onAutoSwitchBackupTrack?: (reason?: string, atSec?: number) => void | boolean | Promise<boolean>;
}

export function useHlsPlaybackEngine(opts: UseHlsPlaybackEngineOptions) {
  const {
    lang,
    videoState,
    videoRef,
    hlsRef,
    hlsDvrBufferRef,
    isApplyingRemoteRef,
    streamLoadStartRef,
    qoeStartupSentForUrlRef,
    rebufferCountRef,
    smoothDriftTimerRef,
    isCastingToTv,
    hasConnectedSmartTv,
    batterySaverTvMode,
    setBatterySaverTvMode,
    isTvMode,
    playbackSpeed,
    syncOffsetMs,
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
    userMuted = false,
    setIsMuted,
    onAutoplayBlockedMute,
    onClearAutoplayBlockedMute,
    setLocalPlaying,
    scheduleHideControls,
    showTransientToast,
    onAutoSwitchBackupTrack,
  } = opts;

  const backupRef = useRef(onAutoSwitchBackupTrack);
  backupRef.current = onAutoSwitchBackupTrack;
  const generationRef = useRef(0);
  const lastSyncedEventKeyRef = useRef<string>('');
  const prevSyncOffsetMsRef = useRef<number>(syncOffsetMs);
  const playbackSpeedRef = useRef<number>(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;
  const latestVideoStateRef = useRef<VideoState>(videoState);
  latestVideoStateRef.current = videoState;
  const liveDvrEnabled = useAppStore((s) => s.liveDvrEnabled);
  const ultraLowLatencyEnabled = useAppStore((s) => s.ultraLowLatencyEnabled);

  // Pause local phone decoding when Battery Saver Remote Mode is enabled
  useEffect(() => {
    if (!hasConnectedSmartTv && !isCastingToTv) {
      if (batterySaverTvMode) setBatterySaverTvMode(false);
      return;
    }
    const v = videoRef.current;
    if (!v || isTvMode) return;
    if (batterySaverTvMode) {
      v.pause();
    } else if (videoState.isPlaying && v.paused) {
      v.play().catch(() => {});
    }
  }, [
    batterySaverTvMode,
    hasConnectedSmartTv,
    isCastingToTv,
    isTvMode,
    videoState.isPlaying,
    setBatterySaverTvMode,
    videoRef,
  ]);

  // ============================================================================
  // ENGINE 1: NATIVE HTML5 + HLS.JS ENGINE (WITH APPLE NATIVE HLS + VIDEO WATCHDOG)
  // ============================================================================
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (hlsDvrBufferRef?.current) {
      hlsDvrBufferRef.current.dispose();
      hlsDvrBufferRef.current = null;
    }

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (videoState.isPlaying) {
      delete video.dataset.riffanUserPaused;
    }

    setStreamError(null);
    setQualityLevels([]);
    setSelectedQuality(-1);

    if (videoState.mode !== 'hls' && videoState.mode !== 'direct') {
      releaseHtmlVideoElement(video);
      return;
    }

    const sourceCheck = normalizeAndValidateVideoSource(videoState.url, videoState.mode);
    if (!sourceCheck.valid || !sourceCheck.normalizedUrl) {
      releaseHtmlVideoElement(video);
      setIsBuffering(false);
      setStreamRefreshPhase('idle');
      setStreamError(
        pickLang(lang, {
          es: 'La URL de esta señal no es válida o está vacía. Elige otro servidor o reintenta.',
          ca: 'L’URL d’aquest senyal no és vàlida o és buida. Tria un altre servidor o reintenta.',
          en: 'This stream URL is invalid or empty. Select another server or retry.',
        })
      );
      return;
    }

    const isHttpsPage =
      typeof window !== 'undefined' && window.location.protocol === 'https:';
    const rawValidatedUrl = sourceCheck.normalizedUrl;
    const playbackUrl =
      videoState.mode === 'hls' || (isHttpsPage && /^http:\/\//i.test(rawValidatedUrl))
        ? toHttpsSafeLiveStreamUrl(rawValidatedUrl)
        : rawValidatedUrl;
    let activeSourceUrl = playbackUrl;
    let didFallbackExternalToProxy = false;
    let didTurboMidstreamBypass = false;
    let pendingRestoredAudioTrack: number | null = null;
    let cancelled = false;
    const generation = ++generationRef.current;
    const stopObservation = observePlayback(video, generation);
    const continuity = createPlaybackContinuity(video, generation, Boolean(videoState.isLive));
    let manifestHasAudioCodec = false;
    let didSeeTurboTraffic = false;
    let recoveryPendingConfirmation = false;
    let lastDecodedFramesSample = -1;
    let frozenFramesSinceMs = 0;
    let rvfcId: number | null = null;
    const qoeTracker = createPlaybackQoeTracker(Date.now());
    const publishPlaybackQoe = () => {
      if (typeof window === 'undefined') return;
      try {
        (window as Window & { __riffanPlaybackQoe?: PlaybackQoeSnapshot }).__riffanPlaybackQoe =
          qoeTracker.snapshot();
      } catch {
        // ignore read-only window edge cases
      }
    };
    const markStartupStage = (stage: PlaybackStartupStage) => {
      if (cancelled) return;
      qoeTracker.recordStartupStage(stage, Date.now());
      publishPlaybackQoe();
    };
    const readVideoPlaybackStats = () => {
      let decoded = 0;
      let dropped = 0;
      try {
        const quality =
          typeof video.getVideoPlaybackQuality === 'function'
            ? video.getVideoPlaybackQuality()
            : null;
        if (quality) {
          decoded = Number(quality.totalVideoFrames) || 0;
          dropped = Number(quality.droppedVideoFrames) || 0;
        }
      } catch {
        // ignore
      }
      const audioCount =
        (hlsRef.current?.audioTracks?.length || 0) > 0
          ? hlsRef.current?.audioTracks?.length || 0
          : manifestHasAudioCodec
          ? 1
          : 0;
      return { decoded, dropped, audioCount };
    };
    const recordRealVideoFrame = () => {
      if (cancelled || video.videoWidth <= 0 || video.videoHeight <= 0) return;
      const stats = readVideoPlaybackStats();
      qoeTracker.recordFirstFrame(Date.now(), video.videoWidth, video.videoHeight, stats.audioCount);
      qoeTracker.recordFrameProgress(
        stats.decoded,
        stats.dropped,
        video.videoWidth,
        video.videoHeight,
        stats.audioCount
      );
      qoeTracker.recordStallEnd(Date.now());
      qoeTracker.resetDecodeErrors();
      if (recoveryPendingConfirmation) {
        recoveryPendingConfirmation = false;
        qoeTracker.recordRecoverySuccess();
      }
      publishPlaybackQoe();
    };
    const videoWithRvfc = video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
      cancelVideoFrameCallback?: (id: number) => void;
    };
    const onSourceLoadStart = () => {
      if (cancelled || rvfcId !== null || typeof videoWithRvfc.requestVideoFrameCallback !== 'function') return;
      try {
        rvfcId = videoWithRvfc.requestVideoFrameCallback(() => {
          rvfcId = null;
          if (!cancelled && video.videoWidth > 0 && video.videoHeight > 0) {
            markStartupStage('firstPresentedFrame');
          }
          recordRealVideoFrame();
        });
      } catch {
        rvfcId = null;
      }
    }
    video.addEventListener('loadstart', onSourceLoadStart);
    let waitingTimer: ReturnType<typeof setTimeout> | undefined;
    const onQoeWaiting = () => {
      if (cancelled || video.paused || video.seeking) return;
      if (waitingTimer) return;
      const at = video.currentTime;
      const started = Date.now();
      waitingTimer = setTimeout(() => {
        waitingTimer = undefined;
        if (cancelled || video.paused || video.seeking || video.ended ||
            video.readyState >= 3 || Math.abs(at - video.currentTime) >= 0.08) return;
        qoeTracker.recordStallStart(started);
        publishPlaybackQoe();
      }, 500);
    };
    const onQoePlayingOrData = () => {
      clearTimeout(waitingTimer);
      waitingTimer = undefined;
      if (cancelled) return;
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        recordRealVideoFrame();
      }
    };
    video.addEventListener('waiting', onQoeWaiting);
    video.addEventListener('loadeddata', onQoePlayingOrData);
    video.addEventListener('playing', onQoePlayingOrData);

    const effectAbortCtrl = new AbortController();
    let videoWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
    let frameHealthInterval: ReturnType<typeof setInterval> | null = null;
    let liveAutoReconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let networkRetryTimer: ReturnType<typeof setTimeout> | null = null;
    let nativeRetryTimer: ReturnType<typeof setTimeout> | null = null;
    let cleanupUnmuteListener: (() => void) | null = null;
    let decodedLive = false;
    let liveWatchdogReloads = 0;
    let lastHealthyClock = -1;
    let healthyClockSince = 0;
    let lastStableLiveRecordedAt = 0;
    let started = false;
    const recordPlaying = () => {
      if (cancelled || started || video.videoWidth === 0 ||
          video.readyState < 2 || latestVideoStateRef.current.url !== videoState.url) return;
      started = true;
      decodedLive = Boolean(videoState.isLive);
      if (videoWatchdogTimer) {
        clearTimeout(videoWatchdogTimer);
        videoWatchdogTimer = null;
      }
      recordRealVideoFrame();
      // A first frame is evidence of startup, not of sustained playback.
      // Remember the live source only after continuous clock progress.
    };
    let switchEpoch = 0;
    let switchTimer: ReturnType<typeof setTimeout> | undefined;
    let pendingSwitch = false;
    let didTriggerBackupSwitch = false;
    let lastBackupSwitchAt = 0;
    const playlistTracker = createPlaylistSequenceTracker();
    const ptsGuard = createPtsDiscontinuityGuard();
    const releaseDecoderSlot = acquireSingleHardwareDecoder('main-player', () => {
      if (hlsDvrBufferRef?.current) {
        hlsDvrBufferRef.current.dispose();
        hlsDvrBufferRef.current = null;
      }
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      releaseHtmlVideoElement(video);
    });
    const isAndroidChrome = isAndroidChromeBrowser();
    const liveHealthMonitor = createLivePlaybackHealthMonitor({ continuityFirst: true });

    const liveDvrNow = useAppStore.getState().liveDvrEnabled;
    const ultraLowNow = useAppStore.getState().ultraLowLatencyEnabled;
    const pendingDeepLinkSec = useAppStore.getState().pendingDeepLinkStartSec || 0;
    const rawResumeTarget =
      !videoState.isLive && Number.isFinite(videoState.currentTime) && videoState.currentTime > 3
        ? Math.floor(videoState.currentTime)
        : 0;
    const targetResumeSec = !videoState.isLive
      ? Math.max(rawResumeTarget, pendingDeepLinkSec)
      : 0;
    if (pendingDeepLinkSec > 0) {
      useAppStore.getState().setPendingDeepLinkStartSec(null);
    }

    let pendingResumeSec: number | null =
      !videoState.isLive && targetResumeSec > 3 ? targetResumeSec : null;
    let didShowInitialResumeToast = false;
    let hlsOwnsStartPosition = false;
    let lastNonFatalTraceAt = 0;
    let lastNonFatalTraceDetail = '';
    let lastKnownVodTimeSec = !videoState.isLive && targetResumeSec > 3 ? targetResumeSec : 0;

    const onVodTimeTrack = () => {
      if (cancelled || latestVideoStateRef.current.isLive) return;
      if (video.readyState >= 2 && Number.isFinite(video.currentTime) && video.currentTime > 0.5) {
        if (!video.paused && !video.seeking && video.readyState >= 3 && !healthyClockSince) healthyClockSince = Date.now();
        if (pendingResumeSec === null) {
          lastKnownVodTimeSec = video.currentTime;
        }
      }
    };
    const onVodSeekingTrack = () => {
      if (cancelled || latestVideoStateRef.current.isLive) return;
      if (didShowInitialResumeToast) {
        pendingResumeSec = null;
      }
      if (Number.isFinite(video.currentTime) && video.currentTime > 0.5) {
        lastKnownVodTimeSec = video.currentTime;
      }
    };
    video.addEventListener('timeupdate', onVodTimeTrack);
    video.addEventListener('seeking', onVodSeekingTrack);

    const readSavedAbrBw = (): number => {
      try {
        const raw = Number(localStorage.getItem('riffan_abr_bw_bps') || 0);
        return Number.isFinite(raw) && raw >= 400_000 && raw <= 25_000_000 ? raw : 7_500_000;
      } catch {
        return 7_500_000;
      }
    };

    const saveAbrBw = (bw: number) => {
      if (!Number.isFinite(bw) || bw < 400_000) return;
      try {
        localStorage.setItem('riffan_abr_bw_bps', String(Math.round(Math.min(25_000_000, bw))));
      } catch {
        // ignore storage restrictions
      }
    };

    const reportQoeLiveFailover = (reason: string) => {
      const target = videoState.rawSourceUrl || videoState.url;
      if (!target || typeof fetch !== 'function') return;
      // Multi-track and VOD failures are already reported by the selector.
      if (backupRef.current && (!videoState.isLive || (videoState.tracks?.length || 0) > 1)) return;
      try {
        void fetch('/api/metrics/qoe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceUrl: target,
            vertical: videoState.isLive ? 'tv' : 'cine',
            startupMs: 0,
            stallFailoverUsed: true,
            failed: true,
            requestId: reason.slice(0, 64),
          }),
          signal: effectAbortCtrl.signal,
          keepalive: true,
        }).catch(() => {});
      } catch {
        // ignore
      }
    };

    const triggerBackupSwitch = (reason: string, onExhausted?: () => void) => {
      if (cancelled || latestVideoStateRef.current.url !== videoState.url) return false;
      if (pendingSwitch || networkRetryTimer || liveAutoReconnectTimer || continuity.waiting) return true;
      const isLinearTvDial = isTvMode || Boolean(videoState.channelId && /^tdt-/.test(videoState.channelId));
      const hasBackups = (videoState.tracks?.length || 0) > 1 || Boolean(videoState.backupStreamUrl);
      if (videoState.isLive && isLinearTvDial && !hasBackups) {
        return false;
      }
      const now = Date.now();
      const isBlackScreen = !video || video.videoWidth === 0 || (video.currentTime || 0) < 0.1;
      const isHardLiveFailureReason =
        reason.startsWith('live_http_424') ||
        reason.startsWith('live_http_404') ||
        reason.startsWith('live_http_410') ||
        reason.startsWith('live_http_502') ||
        reason.startsWith('live_http_503') ||
        reason === 'live_http_manifestLoadTimeOut' ||
        reason === 'live_http_levelLoadTimeOut' ||
        reason === 'live_level_parsing_error';
      const minCooldown = isBlackScreen
        ? 400
        : isHardLiveFailureReason
        ? 1_500
        : videoState.isLive
        ? 12_000
        : 3_000;
      if (cancelled || (didTriggerBackupSwitch && now - lastBackupSwitchAt < minCooldown)) {
        return false;
      }
      const switchBackup = backupRef.current;
      if (switchBackup && (!videoState.isLive || (latestVideoStateRef.current.tracks?.length || 0) > 1)) {
        didTriggerBackupSwitch = true;
        lastBackupSwitchAt = now;
        setStreamRefreshPhase('switching');
        setIsBuffering(true);
        pendingSwitch = true;
        continuity.transition('switching', reason);
        const attempt = ++switchEpoch;
        switchTimer = setTimeout(() => {
          switchEpoch++;
          pendingSwitch = false;
          if (!cancelled) {
            continuity.transition('error', reason);
            didTriggerBackupSwitch = false;
            setIsBuffering(false);
            setStreamRefreshPhase('idle');
            onExhausted?.();
          }
        }, 18_000);
        const liveOrCurrentSec = latestVideoStateRef.current.isLive
          ? 0
          : video.currentTime > 1
          ? Math.floor(video.currentTime)
          : Math.floor(lastKnownVodTimeSec || targetResumeSec);
        const res = switchBackup(reason, liveOrCurrentSec);
        if (res && typeof (res as Promise<boolean>).then === 'function') {
          void (res as Promise<boolean>)
            .then((switched) => {
              if (cancelled || attempt !== switchEpoch) return;
              pendingSwitch = false;
              clearTimeout(switchTimer);
              if (switched !== false) continuity.transition('starting', 'source_selected');
              if (!cancelled && switched === false) {
                continuity.transition('error', reason);
                didTriggerBackupSwitch = false;
                setIsBuffering(false);
                setStreamRefreshPhase('idle');
                onExhausted?.();
              }
            })
            .catch(() => {
              if (cancelled || attempt !== switchEpoch) return;
              pendingSwitch = false;
              clearTimeout(switchTimer);
              if (!cancelled) {
                continuity.transition('error', reason);
                didTriggerBackupSwitch = false;
                setIsBuffering(false);
                setStreamRefreshPhase('idle');
                onExhausted?.();
              }
            });
        } else if (res === false) {
          pendingSwitch = false;
          clearTimeout(switchTimer);
          continuity.transition('error', reason);
          didTriggerBackupSwitch = false;
          setIsBuffering(false);
          setStreamRefreshPhase('idle');
          onExhausted?.();
          return false;
        }
        return true;
      }
      const backupCheck = normalizeAndValidateVideoSource(videoState.isLive ? videoState.backupStreamUrl : undefined, videoState.mode);
      const backupUrl = backupCheck.valid
        ? (videoState.mode === 'hls' || (isHttpsPage && /^http:\/\//i.test(backupCheck.normalizedUrl))
          ? toHttpsSafeLiveStreamUrl(backupCheck.normalizedUrl)
          : backupCheck.normalizedUrl)
        : '';
      if (backupUrl && backupUrl !== activeSourceUrl) {
        didTriggerBackupSwitch = true;
        lastBackupSwitchAt = now;
        setStreamRefreshPhase('switching');
        setIsBuffering(true);
        if (hlsRef.current) {
          try {
            if (networkRetryTimer) { clearTimeout(networkRetryTimer); networkRetryTimer = null; }
            if (liveAutoReconnectTimer) { clearTimeout(liveAutoReconnectTimer); liveAutoReconnectTimer = null; }
            liveHealthMonitor.reset();
            hlsRef.current.stopLoad();
            hlsRef.current.loadSource(backupUrl);
            activeSourceUrl = backupUrl;
            hlsRef.current.startLoad(-1);
            void startPlaybackSafely();
            return true;
          } catch {
            // fallback to direct src below
          }
        }
        try {
          video.src = backupUrl;
          activeSourceUrl = backupUrl;
          void startPlaybackSafely();
          return true;
        } catch {
          // exhausted
        }
      }
      return false;
    };
    // The local presentation gate samples the existing decoder, never opens
    // another upstream stream. Use the same bounded recovery path as HLS errors.
    let visualRecoveryRequested = false;
    const onCorruptPresentation = () => {
      if (cancelled || !videoState.isLive || decodedLive || visualRecoveryRequested || pendingSwitch) return;
      visualRecoveryRequested = true;
      setIsBuffering(true);
      setStreamRefreshPhase('switching');
      const exhausted = () => {
        if (cancelled) return;
        try { video.pause(); } catch { /* ignore */ }
        setStreamError(pickLang(lang, {
          es: 'La imagen de esta señal está dañada. Prueba otra señal o reintenta.',
          ca: 'La imatge d’aquest senyal està malmesa. Prova un altre senyal o reintenta.',
          en: 'This stream has corrupted video. Try another source or retry.',
        }));
        setIsBuffering(false);
        setStreamRefreshPhase('idle');
      };
      reportQoeLiveFailover('visual_corruption');
      if (!triggerBackupSwitch('visual_corruption', exhausted)) exhausted();
    };
    video.addEventListener('riffan-corrupt-presentation', onCorruptPresentation);
    streamLoadStartRef.current = Date.now();
    rebufferCountRef.current = 0;
    qoeStartupSentForUrlRef.current = '';
    setStreamRefreshPhase('idle');
    setIsBuffering(Boolean(videoState.isPlaying));
    let startupBufferingTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      if (!cancelled && video && video.readyState < 3) {
        setIsBuffering(true);
      }
    }, 550);
    const clearStartupBufferingTimer = () => {
      if (startupBufferingTimer) {
        clearTimeout(startupBufferingTimer);
        startupBufferingTimer = null;
      }
    };

    const applyPendingVodResumeIfReady = (hasBufferedOrFrag = false) => {
      if (!video || cancelled || pendingResumeSec === null || pendingResumeSec <= 3) return;
      const curState = latestVideoStateRef.current;
      if (curState.isLive) {
        pendingResumeSec = null;
        return;
      }
      const activeDirectSrc = String(video.currentSrc || video.src || playbackUrl || '');
      const hasServerSideSeek =
        curState.mode === 'direct' &&
        /[?&]remux=1\b/i.test(activeDirectSrc) &&
        /[?&]t=\d+/i.test(activeDirectSrc);
      if (hasServerSideSeek) {
        pendingResumeSec = null;
        return;
      }
      if (video.readyState < 1 && !hasBufferedOrFrag) {
        return;
      }
      const resumeSec = pendingResumeSec;
      const curSec = Number.isFinite(video.currentTime) ? video.currentTime : 0;
      const hasMediaReady = hasBufferedOrFrag || video.buffered.length > 0;
      // When hls.js owns startPosition, wait for its first fragment before touching video.currentTime
      // so we never abort the initial segment fetch with a competing DOM seek.
      if (hlsOwnsStartPosition && !didShowInitialResumeToast && !hasMediaReady) {
        return;
      }
      pendingResumeSec = null;
      const shouldSeek = shouldForceVodDomSeek({
        currentTime: curSec,
        resumeSec,
        hlsOwnsStartPosition,
        didShowInitialResumeToast,
        hasBufferedOrFrag: hasMediaReady,
      });
      if (shouldSeek) {
        try {
          video.currentTime = resumeSec;
        } catch {
          // ignore
        }
      }
      if (!didShowInitialResumeToast) {
        didShowInitialResumeToast = true;
        showTransientToast(
          `${pickLang(lang, {
            es: 'Reanudando en',
            ca: 'Reprenent a',
            en: 'Resuming at',
          })} ${formatTimecode(resumeSec)}`
        );
      }
    };

    const canPlayNow = () => !cancelled && latestVideoStateRef.current.url === videoState.url &&
      latestVideoStateRef.current.isPlaying && video.dataset.riffanUserPaused !== '1';
    const startPlaybackSafely = async () => {
      if (!video || cancelled) return;
      applyPendingVodResumeIfReady();
      if (!latestVideoStateRef.current.isPlaying || video.dataset.riffanUserPaused === '1') {
        video.pause();
        setLocalPlaying(false);
        return;
      }

      try {
        video.muted = Boolean(isCastingToTv || userMuted);
        await video.play();
        if (!canPlayNow()) return;
        setIsMuted(video.muted);
        if (!video.muted) {
          onClearAutoplayBlockedMute?.();
        }
        setLocalPlaying(true);
        scheduleHideControls();
      } catch (error) {
        if (!canPlayNow() ||
            (error instanceof DOMException && error.name !== 'NotAllowedError')) return;
        video.muted = true;
        setIsMuted(true);
        onAutoplayBlockedMute?.();
        showTransientToast(
          pickLang(lang, {
            es: 'Pulsa en la pantalla para activar el sonido',
            ca: 'Toca la pantalla per activar el so',
            en: 'Tap anywhere to enable sound',
          })
        );
        cleanupUnmuteListener?.();
        if (typeof window !== 'undefined') {
          const handleUnlockSound = () => {
            cleanupUnmuteListener?.();
            if (cancelled || !video) return;
            try {
              video.muted = false;
              setIsMuted(false);
              onClearAutoplayBlockedMute?.();
            } catch {
              // ignore
            }
          };
          window.addEventListener('pointerdown', handleUnlockSound, { once: true, passive: true });
          window.addEventListener('keydown', handleUnlockSound, { once: true, passive: true });
          cleanupUnmuteListener = () => {
            window.removeEventListener('pointerdown', handleUnlockSound);
            window.removeEventListener('keydown', handleUnlockSound);
            cleanupUnmuteListener = null;
          };
        }
        try {
          await video.play();
          if (!canPlayNow()) return;
          setLocalPlaying(true);
          scheduleHideControls();
        } catch {
          if (!cancelled) setLocalPlaying(false);
        }
      }
    };

    const attachHlsJs = async (): Promise<boolean> => {
      if (!supportsMseQuick() || cancelled || generationRef.current !== generation) return false;
      if (hlsRef.current) return true;
      let Hls: Awaited<ReturnType<typeof loadHlsModule>>;
      try {
        Hls = await loadHlsModule();
      } catch {
        return false;
      }
      if (cancelled || generationRef.current !== generation || hlsRef.current) return false;
      if (!Hls.isSupported()) return false;
      const isDvbLiveUrl = /\/api\/(?:dvb-live|belix\/stream)\//i.test(playbackUrl);
      const hasBackupTracks =
        (videoState.tracks?.length || 0) > 1 || Boolean(videoState.backupStreamUrl);
      const manifestMs = manifestTimeoutMs(playbackUrl, Boolean(videoState.isLive), isDvbLiveUrl);
      const manifestMaxRetries = liveManifestMaxRetries(
        playbackUrl,
        Boolean(videoState.isLive),
        hasBackupTracks
      );
      const manifestRetryDelayMs = 200;
      const uaNow = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
      const isTvClient = shouldUseLowMemoryTvBuffer(uaNow, isTvMode);
      const netProfile = computeNetworkAdaptationProfile();
      const savedAbr = readSavedAbrBw();
      const fastAbr = computeFastAdaptiveAbrConfig({
        savedBandwidthBps: savedAbr,
        netDefaultAbrEstimate: netProfile.defaultAbrEstimate,
        netTier: netProfile.tier,
        isTvClient,
        isLive: Boolean(videoState.isLive),
        capLevelToPlayerSize: netProfile.capLevelToPlayerSize,
      });
      const useLowLatency = Boolean(videoState.isLive && !liveDvrNow && ultraLowNow);
      // PRO BUFFER BOOST for VOD (Gnula, Movidy, SeriesMetro, Xtream VOD):
      // Generous forward buffer cushion (60s/120s on mobile, 120s/240s on desktop, 45s/90s on TV)
      // to absorb server rate-limiting and network jitter without micro-stutters.
      const isMobileClient =
        !isTvClient && /android|iphone|ipad|ipod|mobile/i.test(uaNow);
      const vodBudget = computeVodBufferBudget({ isTvClient, isMobileClient });
      const { maxBufferLength: tvMaxBuf, maxMaxBufferLength: tvMaxMaxBuf } =
        computeEffectiveHlsBufferLimits({
          isLive: Boolean(videoState.isLive),
          liveDvrEnabled: Boolean(liveDvrNow),
          useLowLatency,
          isTvClient,
          saveData: netProfile.saveData,
          netMaxBufferLength: netProfile.maxBufferLength,
          netMaxMaxBufferLength: netProfile.maxMaxBufferLength,
          vodBudget,
        });
      const hlsStartPosition = !videoState.isLive && targetResumeSec > 3 ? targetResumeSec : -1;
      hlsOwnsStartPosition = hlsStartPosition > 3;
      const hls = new Hls({
        enableWorker: !isTvClient,
        progressive: !isTvClient,
        lowLatencyMode: useLowLatency && !isDvbLiveUrl,
        startFragPrefetch: !videoState.isLive ? true : (!isTvClient && netProfile.allowPrefetch),
        testBandwidth: fastAbr.testBandwidth,
        capLevelToPlayerSize: fastAbr.capLevelToPlayerSize,
        startPosition: hlsStartPosition,
        liveSyncDurationCount: isDvbLiveUrl
          ? (useLowLatency ? 2 : 3)
          : videoState.isLive
          ? (useLowLatency ? 2 : 4)
          : 2,
        liveMaxLatencyDurationCount:
          videoState.isLive && liveDvrNow
            ? Infinity
            : useLowLatency
            ? 5
            : 12,
        maxLiveSyncPlaybackRate: 1,
        backBufferLength: videoState.isLive && liveDvrNow
          ? (isTvClient ? 180 : 600)
          : videoState.isLive
          ? (isTvClient ? 8 : netProfile.tier === 'saver' ? 15 : 30)
          : vodBudget.backBufferLength,
        maxBufferLength: tvMaxBuf,
        maxMaxBufferLength: tvMaxMaxBuf,
        ...(videoState.isLive && liveDvrNow
          ? { maxBufferSize: (isTvClient ? 64 : 165) * 1000 * 1000 }
          : videoState.isLive && !useLowLatency
          ? { maxBufferSize: (isTvClient ? 48 : 100) * 1000 * 1000 }
          : isTvClient && videoState.isLive
          ? { maxBufferSize: 32 * 1000 * 1000 }
          : !videoState.isLive
          ? { maxBufferSize: vodBudget.maxBufferSize }
          : {}),
        maxBufferHole: !videoState.isLive ? 0.75 : 0.5,
        maxFragLookUpTolerance: 0.25,
        highBufferWatchdogPeriod: 2,
        nudgeOffset: 0.1,
        nudgeMaxRetry: 10,
        stretchShortVideoTrack: !videoState.isLive,
        maxAudioFramesDrift: videoState.isLive ? 3 : 4,
        abrEwmaDefaultEstimate: fastAbr.abrEwmaDefaultEstimate,
        abrEwmaFastLive: fastAbr.abrEwmaFastLive,
        abrEwmaSlowLive: fastAbr.abrEwmaSlowLive,
        abrEwmaFastVoD: fastAbr.abrEwmaFastVoD,
        abrEwmaSlowVoD: fastAbr.abrEwmaSlowVoD,
        abrBandWidthFactor: fastAbr.abrBandWidthFactor,
        abrBandWidthUpFactor: fastAbr.abrBandWidthUpFactor,
        manifestLoadPolicy: requestPolicy(manifestMs, manifestMaxRetries, manifestRetryDelayMs),
        playlistLoadPolicy: videoState.isLive
          ? requestPolicy(10000, 3, 500)
          : requestPolicy(16000, 4, 400, 12000),
        fragLoadPolicy: videoState.isLive
          ? requestPolicy(14000, 4, 500, 9000)
          : requestPolicy(35000, 4, 300, 12000),
      });
      hlsRef.current = hls;
      const traceEngine = (phase: string) => {
        if (!cancelled && hlsRef.current === hls) markPlaybackTraceEvent(phase, { generation, ct: video.currentTime });
      };
      hls.on(Hls.Events.MEDIA_DETACHING, () => traceEngine('media_detaching'));
      hls.on(Hls.Events.MANIFEST_LOADING, () => traceEngine('manifest_loading'));

      if (videoState.isLive && liveDvrNow && hlsDvrBufferRef) {
        if (hlsDvrBufferRef.current) {
          hlsDvrBufferRef.current.dispose();
        }
        const dvrBuf = new HlsSegmentDvrBuffer(playbackUrl, 600);
        dvrBuf.attachToHls(hls);
        hlsDvrBufferRef.current = dvrBuf;
      }

      let manifestLoaded = false;
      let manifestParsed = false;
      let fragLoadedCount = 0;
      let activeMainFragLoadStartMs = 0;
      let vodPrebufferReleased = Boolean(videoState.isLive);
      let vodFirstFragBufferedAtMs = 0;
      let vodPrebufferTimer: ReturnType<typeof setTimeout> | null = null;
      if (!videoState.isLive) {
        video.dataset.riffanVodPrebuffering = '1';
      }
      const clearVodPrebufferTimer = () => {
        if (vodPrebufferTimer) {
          clearTimeout(vodPrebufferTimer);
          vodPrebufferTimer = null;
        }
      };
      const releaseVodPrebuffer = () => {
        clearVodPrebufferTimer();
        if (vodPrebufferReleased) return;
        vodPrebufferReleased = true;
        delete video.dataset.riffanVodPrebuffering;
        if (!cancelled && hlsRef.current === hls && canPlayNow() && video.paused) {
          void startPlaybackSafely();
        }
      };
      const checkVodInitialPrebuffer = (): boolean => {
        if (vodPrebufferReleased || videoState.isLive) return true;
        const currentPos =
          pendingResumeSec !== null && pendingResumeSec > 3
            ? pendingResumeSec
            : Number.isFinite(video.currentTime)
            ? video.currentTime
            : 0;
        const bufferedAheadSec = computeBufferedAheadSeconds(video.buffered, currentPos, 0.25);
        const elapsedMs = vodFirstFragBufferedAtMs > 0 ? Date.now() - vodFirstFragBufferedAtMs : 0;
        if (
          shouldReleaseVodInitialPrebuffer({
            bufferedAheadSec,
            currentPosSec: currentPos,
            durationSec: video.duration,
            elapsedSinceFirstFragMs: elapsedMs,
          })
        ) {
          releaseVodPrebuffer();
          return true;
        }
        if (vodFirstFragBufferedAtMs > 0 && !vodPrebufferTimer) {
          const remainingMs = Math.max(50, 1_800 - elapsedMs);
          vodPrebufferTimer = setTimeout(() => {
            vodPrebufferTimer = null;
            releaseVodPrebuffer();
          }, remainingMs);
        }
        return false;
      };
      let vodSeekPrebufferActive = false;
      let vodSeekFirstFragAtMs = 0;
      let vodSeekSpinnerTimer: ReturnType<typeof setTimeout> | null = null;
      let vodSeekReleaseTimer: ReturnType<typeof setTimeout> | null = null;
      let vodSeekMaxHoldTimer: ReturnType<typeof setTimeout> | null = null;
      let vodSeekRescueTimer: ReturnType<typeof setTimeout> | null = null;
      let vodSeekRescueUsedForPos = -1;

      const clearVodSeekTimers = () => {
        if (vodSeekSpinnerTimer) {
          clearTimeout(vodSeekSpinnerTimer);
          vodSeekSpinnerTimer = null;
        }
        if (vodSeekReleaseTimer) {
          clearTimeout(vodSeekReleaseTimer);
          vodSeekReleaseTimer = null;
        }
        if (vodSeekMaxHoldTimer) {
          clearTimeout(vodSeekMaxHoldTimer);
          vodSeekMaxHoldTimer = null;
        }
        if (vodSeekRescueTimer) {
          clearTimeout(vodSeekRescueTimer);
          vodSeekRescueTimer = null;
        }
      };

      const releaseVodSeekPrebuffer = (shouldResume: boolean) => {
        clearVodSeekTimers();
        const wasHeld = vodSeekPrebufferActive;
        vodSeekPrebufferActive = false;
        vodSeekFirstFragAtMs = 0;
        delete video.dataset.riffanVodSeekHold;
        if (
          shouldResume &&
          wasHeld &&
          !cancelled &&
          hlsRef.current === hls &&
          video.dataset.riffanUserPaused !== '1' &&
          latestVideoStateRef.current.isPlaying
        ) {
          clearBufferingIndicator();
          if (video.paused) {
            void startPlaybackSafely();
          }
        }
      };

      const checkVodSeekPrebuffer = (): boolean => {
        if (!vodSeekPrebufferActive || videoState.isLive) return true;
        if (video.dataset.riffanUserPaused === '1') {
          releaseVodSeekPrebuffer(false);
          return true;
        }
        const currentPos = Number.isFinite(video.currentTime) ? video.currentTime : 0;
        const bufferedAheadSec = computeBufferedAheadSeconds(video.buffered, currentPos, 0.25);
        if (bufferedAheadSec >= 0.5 && vodSeekRescueTimer) {
          clearTimeout(vodSeekRescueTimer);
          vodSeekRescueTimer = null;
        }
        if (bufferedAheadSec >= 0.5 && !vodSeekFirstFragAtMs) {
          vodSeekFirstFragAtMs = Date.now();
        }
        const elapsedMs = vodSeekFirstFragAtMs > 0 ? Date.now() - vodSeekFirstFragAtMs : 0;
        if (
          shouldReleaseVodSeekPrebuffer({
            bufferedAheadSec,
            currentPosSec: currentPos,
            durationSec: video.duration,
            elapsedSinceFirstSeekFragMs: elapsedMs,
          })
        ) {
          releaseVodSeekPrebuffer(true);
          return true;
        }
        if (vodSeekFirstFragAtMs > 0 && !vodSeekReleaseTimer) {
          const remainingMs = Math.max(50, 1_600 - elapsedMs);
          vodSeekReleaseTimer = setTimeout(() => {
            vodSeekReleaseTimer = null;
            releaseVodSeekPrebuffer(true);
          }, remainingMs);
        }
        return false;
      };

      const onVodSeeking = () => {
        if (cancelled || videoState.isLive || hlsRef.current !== hls) return;
        const targetPos = Number.isFinite(video.currentTime) ? video.currentTime : 0;
        const ahead = computeBufferedAheadSeconds(video.buffered, targetPos, 0.25);
        if (ahead >= 3.5) {
          releaseVodSeekPrebuffer(false);
          return;
        }
        clearVodSeekTimers();
        vodSeekFirstFragAtMs = 0;
        // Show responsive loading state quickly on unbuffered seeks so the screen never looks frozen
        vodSeekSpinnerTimer = setTimeout(() => {
          vodSeekSpinnerTimer = null;
          if (cancelled || hlsRef.current !== hls) return;
          if (video.seeking || vodSeekPrebufferActive || video.readyState < 3) {
            setIsBuffering(true);
          }
        }, 220);

        // HLS.js #5887 post-seek cushion: briefly hold playback on unbuffered seeks so the
        // player builds a 3.5s cushion (max 1.6s after first frag, max 3.0s absolute) without deadlocking.
        if (
          vodPrebufferReleased &&
          !video.ended &&
          video.dataset.riffanUserPaused !== '1' &&
          latestVideoStateRef.current.isPlaying
        ) {
          vodSeekPrebufferActive = true;
          video.dataset.riffanVodSeekHold = '1';
          if (!video.paused) {
            try {
              video.pause();
            } catch {
              // ignore
            }
          }
          // Absolute cap so riffanVodSeekHold can NEVER stay latched when bufferedAheadSec stays 0.0s,
          // while keeping vodSeekRescueTimer armed in case the seek target still has zero data at 8.5s.
          vodSeekMaxHoldTimer = setTimeout(() => {
            vodSeekMaxHoldTimer = null;
            if (vodSeekReleaseTimer) {
              clearTimeout(vodSeekReleaseTimer);
              vodSeekReleaseTimer = null;
            }
            const wasHeld = vodSeekPrebufferActive;
            vodSeekPrebufferActive = false;
            vodSeekFirstFragAtMs = 0;
            delete video.dataset.riffanVodSeekHold;
            if (
              wasHeld &&
              !cancelled &&
              hlsRef.current === hls &&
              video.dataset.riffanUserPaused !== '1' &&
              latestVideoStateRef.current.isPlaying
            ) {
              if (video.paused) {
                void startPlaybackSafely();
              }
            }
          }, 3_000);
        }

        // Bounded seek-stall rescue: if an unbuffered seek receives zero data after 8.5s and no
        // main fragment is actively downloading, release hold and nudge hls.startLoad once.
        const seekPosBucket = Math.round(targetPos);
        vodSeekRescueTimer = setTimeout(() => {
          vodSeekRescueTimer = null;
          if (cancelled || hlsRef.current !== hls || pendingSwitch) return;
          if (video.dataset.riffanUserPaused === '1' || video.ended) return;
          const posNow = Number.isFinite(video.currentTime) ? video.currentTime : targetPos;
          const aheadNow = computeBufferedAheadSeconds(video.buffered, posNow, 0.25);
          if (aheadNow < 0.5) {
            releaseVodSeekPrebuffer(true);
            const fragInFlight =
              activeMainFragLoadStartMs > 0 && Date.now() - activeMainFragLoadStartMs < 7_000;
            if (!fragInFlight && vodSeekRescueUsedForPos !== seekPosBucket) {
              vodSeekRescueUsedForPos = seekPosBucket;
              try {
                hls.startLoad(posNow, true);
              } catch {
                // ignore
              }
            }
          }
        }, 8_500);
      };

      const onVodSeeked = () => {
        if (cancelled || videoState.isLive || hlsRef.current !== hls) return;
        if (vodSeekPrebufferActive) {
          checkVodSeekPrebuffer();
          return;
        }
        if (video.readyState >= 3) {
          clearVodSeekTimers();
          clearBufferingIndicator();
        }
      };

      if (!videoState.isLive) {
        video.addEventListener('seeking', onVodSeeking);
        video.addEventListener('seeked', onVodSeeked);
      }

      effectAbortCtrl.signal.addEventListener(
        'abort',
        () => {
          clearVodPrebufferTimer();
          clearVodSeekTimers();
          if (!videoState.isLive) {
            video.removeEventListener('seeking', onVodSeeking);
            video.removeEventListener('seeked', onVodSeeked);
          }
          delete video.dataset.riffanVodPrebuffering;
          delete video.dataset.riffanVodSeekHold;
        },
        { once: true }
      );
      hls.on(Hls.Events.FRAG_LOADING, (_evt, data) => {
        if (data.frag?.type === 'main') {
          activeMainFragLoadStartMs = Date.now();
        }
      });
      hls.on(Hls.Events.FRAG_LOAD_EMERGENCY_ABORTED, (_evt, data) => {
        if (data.frag?.type === 'main') {
          activeMainFragLoadStartMs = 0;
        }
      });

      let preManifestTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
        if (
          cancelled ||
          hlsRef.current !== hls || (videoState.isLive && decodedLive) ||
          manifestLoaded ||
          manifestParsed ||
          pendingSwitch ||
          networkRetryTimer
        ) return;
        if (video.readyState < 2 || video.videoWidth === 0) {
          markPlaybackTraceError(
            'manifest_startup_timeout',
            {
              elapsedMs: Date.now() - streamLoadStartRef.current,
              manifestMs,
              readyState: video.readyState,
            },
            true
          );
          reportQoeLiveFailover('manifest_startup_timeout');
          if (!triggerBackupSwitch('manifest_startup_timeout', () => {
            clearBufferingIndicator();
            setStreamError(
              pickLang(lang, {
                es: 'Esta señal tarda demasiado o no responde en origen. Pulsa Reintentar o elige otro servidor.',
                ca: 'Aquest senyal triga massa o no respon a l’origen. Prem Reintentar o tria un altre servidor.',
                en: 'This stream timed out at the source. Press Retry or select another server.',
              })
            );
          })) {
            clearBufferingIndicator();
            setStreamError(
              pickLang(lang, {
                es: 'Esta señal no responde ahora mismo. Pulsa Reintentar o elige otro canal.',
                ca: 'Aquest senyal no respon ara mateix. Prem Reintentar o tria un altre canal.',
                en: 'This stream is not responding right now. Press Retry or choose another channel.',
              })
            );
          }
        }
      }, manifestStartupWatchdogMs(manifestMs, manifestMaxRetries, manifestRetryDelayMs, Boolean(videoState.isLive)));
      const clearPreManifestTimer = () => {
        if (preManifestTimer) {
          clearTimeout(preManifestTimer);
          preManifestTimer = null;
        }
      };

      effectAbortCtrl.signal.addEventListener('abort', clearPreManifestTimer, { once: true });
      const triggerControlledTurboBypass = (reasonTag: string, httpCode = 0): boolean => {
        if (didTurboMidstreamBypass || !activeSourceUrl) return false;
        didTurboMidstreamBypass = true;
        recoveryPendingConfirmation = true;
        qoeTracker.recordRecoveryAttempt();
        publishPlaybackQoe();
        if (networkRetryTimer) {
          clearTimeout(networkRetryTimer);
          networkRetryTimer = null;
        }
        clearPreManifestTimer();
        const resumeSec = computeTurboRecoveryStartSec(
          Boolean(latestVideoStateRef.current.isLive),
          video.currentTime || 0,
          lastKnownVodTimeSec
        );
        if (!latestVideoStateRef.current.isLive && resumeSec > 1) {
          lastKnownVodTimeSec = resumeSec;
          pendingResumeSec = resumeSec;
          didShowInitialResumeToast = true;
        }
        if (typeof hls.audioTrack === 'number' && hls.audioTrack >= 0) {
          pendingRestoredAudioTrack = hls.audioTrack;
        }
        activeSourceUrl = withTurboBypassParam(activeSourceUrl);
        setStreamRefreshPhase('reconnecting');
        setIsBuffering(true);
        reportClientTelemetryEvent({
          component: 'stream',
          severity: 'warn',
          source: `hls:turbo_recovery_${reasonTag}`,
          message: `${videoState.title || 'Player'}: recuperación controlada Turbo -> motor original (${reasonTag}${httpCode ? ` HTTP ${httpCode}` : ''})`,
        });
        try {
          hls.stopLoad();
          hls.loadSource(activeSourceUrl);
          hls.startLoad(latestVideoStateRef.current.isLive ? -1 : resumeSec);
          void startPlaybackSafely();
          return true;
        } catch {
          return false;
        }
      };

      const activeTrackForTrace = videoState.tracks?.[videoState.activeTrackIndex];
      ensureActivePlaybackTrace({
        channelId: videoState.channelId,
        title: videoState.title || 'Player',
        contentType: videoState.isLive ? 'live' : 'vod',
        trigger: 'hls_attach',
        trackCount: videoState.tracks?.length || 1,
        activeTrackIndex: videoState.activeTrackIndex || 0,
        activeTrackLabel: activeTrackForTrace?.label,
        sourceUrl: playbackUrl,
        isTvMode,
      });
      markPlaybackTraceEvent('engine_load_start', {
        generation,
        engine: 'hls.js',
        isDvb: isDvbLiveUrl,
        lowLatency: useLowLatency,
        manifestTimeoutMs: manifestMs,
      });

      const inspectRouteHeaderFromEvent = (
        phase: 'manifest_loaded' | 'level_loaded' | 'frag_loaded',
        data: unknown
      ) => {
        const typed = data as {
          networkDetails?: {
            getResponseHeader?: (name: string) => string | null;
            responseURL?: string;
            status?: number;
          };
          stats?: {
            loading?: { start?: number; first?: number; end?: number };
            loaded?: number;
            total?: number;
          };
          frag?: { sn?: number | string; level?: number };
          level?: number;
          details?: { targetduration?: number; fragments?: unknown[] };
        };
        const net = typed?.networkDetails;
        let routeHdr: string | null = null;
        let edgeHdr = false;
        let cacheHdr: string | null = null;
        let integrityHdr: string | null = null;
        let failureHdr: string | null = null;
        let responseUrl: string | undefined;
        let httpStatus: number | undefined;

        if (net) {
          responseUrl = typeof net.responseURL === 'string' ? net.responseURL : undefined;
          httpStatus = typeof net.status === 'number' ? net.status : undefined;
          if (responseUrl && responseUrl.includes('/api/turbostream/media/')) {
            didSeeTurboTraffic = true;
          }
          if (typeof net.getResponseHeader === 'function') {
            try {
              routeHdr = net.getResponseHeader('X-Riffan-Media-Route');
              edgeHdr = net.getResponseHeader('X-Riffan-Turbo-Edge') === '1';
              cacheHdr = net.getResponseHeader('X-Riffan-Turbo-Cache');
              integrityHdr = net.getResponseHeader('X-Riffan-Turbo-Integrity');
              failureHdr = net.getResponseHeader('X-Riffan-Failure-Reason');
              if (routeHdr) {
                if (routeHdr.toLowerCase().startsWith('turbostream')) didSeeTurboTraffic = true;
                qoeTracker.markRouteMode(routeHdr);
                publishPlaybackQoe();
              }
            } catch {
              // ignore CORS header access
            }
          }
        }

        const loading = typed?.stats?.loading;
        const ttfbMs =
          loading && typeof loading.start === 'number' && typeof loading.first === 'number'
            ? Math.max(0, loading.first - loading.start)
            : undefined;
        const loadMs =
          loading && typeof loading.start === 'number' && typeof loading.end === 'number'
            ? Math.max(0, loading.end - loading.start)
            : undefined;
        const byteLength =
          typeof typed?.stats?.loaded === 'number'
            ? typed.stats.loaded
            : typeof typed?.stats?.total === 'number'
            ? typed.stats.total
            : undefined;

        recordPlaybackTraceNetworkEvent(phase, {
          routeMode: routeHdr,
          turboEdge: edgeHdr,
          turboCache: cacheHdr,
          turboIntegrity: integrityHdr,
          failureReason: failureHdr,
          httpStatus,
          ttfbMs,
          loadMs,
          byteLength,
          fragSn: typed?.frag?.sn,
          level: typeof typed?.frag?.level === 'number' ? typed.frag.level : typed?.level,
          responseUrl,
        });
      };

      hls.on(Hls.Events.MANIFEST_LOADED, (_evt, data) => {
        manifestLoaded = true;
        clearPreManifestTimer();
        markStartupStage('manifestLoaded');
        inspectRouteHeaderFromEvent('manifest_loaded', data);
      });
      hls.on(Hls.Events.MEDIA_ATTACHED, () => {
        markStartupStage('mediaAttached');
        markPlaybackTraceEvent('hls_media_attached');
      });
      // Resume at the playhead unless the rolling playlist has already dropped it.
      // Never seek over playable media or override a user-controlled DVR position.
      const resumeLiveLoader = () => {
        if (cancelled || pendingSwitch || hlsRef.current !== hls || continuity.suspended) return;
        const current = video.currentTime;
        let position = current > 0 ? current : -1;
        if (videoState.isLive && started && !useAppStore.getState().liveDvrEnabled &&
            !video.paused && video.readyState < 3 && current > 0) {
          const ranges = video.buffered;
          let playable = false;
          for (let i = 0; i < ranges.length; ++i) {
            if (ranges.start(i) <= current && ranges.end(i) > current + 0.1) playable = true;
          }
          const level = hls.levels[hls.loadLevel]?.details;
          const first = level?.fragments?.[0]?.start;
          const sync = hls.liveSyncPosition;
          if (!playable && level?.live && first != null && current + 0.5 < first &&
              sync != null && Number.isFinite(sync) && sync >= first && sync < level.edge) {
            position = sync;
            video.currentTime = sync;
          }
        }
        if (position !== (video.currentTime > 0 ? video.currentTime : -1)) {
          hls.startLoad(position, started);
        } else {
          hls.startLoad(video.currentTime > 0 ? video.currentTime : -1);
        }
      };
      let liveParseErrorStreak = 0;
      let liveParseErrorWindowStart = 0;
      let lastPlaylistRetry = -Infinity;
      let retryScheduledAt: number | null = null;
      hls.on(Hls.Events.LEVEL_LOADED, (_evt, data) => {
        if (data.details?.fragments?.length) {
          liveParseErrorStreak = 0;
          liveParseErrorWindowStart = 0;
        }
        markStartupStage('levelLoaded');
        inspectRouteHeaderFromEvent('level_loaded', data);
        // Prefer continuity without requesting expired segments.
        const { liveDvrEnabled, ultraLowLatencyEnabled } = useAppStore.getState();
        const details = data.details;
        if (videoState.isLive && details?.live && !liveDvrEnabled && !ultraLowLatencyEnabled) {
          const td = Number(details.targetduration);
          const count = details.fragments?.length || 0;
          if (td > 0 && Number.isFinite(td) && count >= 3) {
            const maxCount = Math.min(Math.floor((isTvClient ? 60 : 120) / td), count - 2);
            const retained = details.fragments.slice(2).reduce((sum, frag) => sum + (frag?.duration || 0), 0);
            const syncCount = Math.max(1, Math.min(maxCount, Math.floor(retained / td)));
            hls.config.liveMaxLatencyDurationCount = Math.max(12, syncCount + 3);
            hls.config.liveSyncDurationCount = syncCount;
            hls.config.maxLiveSyncPlaybackRate = 1;
          }
        }
      });

      hls.on(Hls.Events.FRAG_LOADED, (_evt, data) => {
        if (data.frag?.type === 'main') {
          activeMainFragLoadStartMs = 0;
        }
        // A main fragment requested *after* the error proves the loader restarted.
        // Old in-flight audio or buffered fragments cannot cancel a needed recovery.
        if (videoState.isLive && data.frag.type === 'main' && retryScheduledAt !== null &&
            data.frag.stats.loading.start > retryScheduledAt && networkRetryTimer &&
            hlsRef.current === hls && !cancelled && !pendingSwitch) {
          clearTimeout(networkRetryTimer);
          networkRetryTimer = null;
          retryScheduledAt = null;
        }
        fragLoadedCount += 1;
        markStartupStage('firstFragmentLoaded');
        clearPreManifestTimer();
        inspectRouteHeaderFromEvent('frag_loaded', data);
      });

      markStartupStage('manifestRequest');
      markPlaybackTraceEvent('hls_manifest_request');
      hls.loadSource(playbackUrl);
      hls.attachMedia(video);

      const onHlsCanPlayOrPlaying = () => {
        if (cancelled || hlsRef.current !== hls) return;
        clearPreManifestTimer();
        applyPendingVodResumeIfReady();
        if (!videoState.isLive && !vodPrebufferReleased) {
          if (!checkVodInitialPrebuffer()) return;
        }
        if (
          latestVideoStateRef.current.isPlaying &&
          video.dataset.riffanUserPaused !== '1' &&
          video.paused
        ) {
          void startPlaybackSafely();
        }
        if (video.readyState >= 2 && video.videoWidth > 0 && (videoState.isLive || video.currentTime > 0.05)) {
          clearStartupBufferingTimer();
          clearBufferingIndicator();
        }
      };
      const onHlsLoadedMetadata = () => {
        if (cancelled || hlsRef.current !== hls) return;
        applyPendingVodResumeIfReady();
      };
      video.addEventListener('loadedmetadata', onHlsLoadedMetadata);
      video.addEventListener('canplay', onHlsCanPlayOrPlaying);
      video.addEventListener('playing', onHlsCanPlayOrPlaying);
      const prevDirectCleanupHls = cleanupDirectListeners;
      cleanupDirectListeners = () => {
        clearPreManifestTimer();
        video.removeEventListener('loadedmetadata', onHlsLoadedMetadata);
        video.removeEventListener('canplay', onHlsCanPlayOrPlaying);
        video.removeEventListener('playing', onHlsCanPlayOrPlaying);
        prevDirectCleanupHls?.();
      };

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        markStartupStage('manifestParsed');
        markPlaybackTraceEvent('hls_manifest_parsed', {
          levels: data.levels?.length || 0,
        });
        manifestParsed = true;
        clearPreManifestTimer();
        playlistTracker.reset();
        ptsGuard.reset();
        const rawLevels = data.levels || [];
        const codecScan = selectPlayableHlsLevelIndices(
          rawLevels.map((lvl) => {
            const typed = lvl as {
              videoCodec?: string;
              audioCodec?: string;
              codecSet?: string;
            };
            return {
              videoCodec: typed.videoCodec,
              audioCodec: typed.audioCodec,
              codecSet: typed.codecSet,
            };
          })
        );
        if (rawLevels.length > 0 && codecScan.playableIndices.length === 0) {
          reportQoeLiveFailover('codec_unsupported');
          if (triggerBackupSwitch('codec_unsupported')) {
            return;
          }
          setIsBuffering(false);
          setStreamError(
            pickLang(lang, {
              es: 'El códec de vídeo o audio (ej. Dolby AC-3 / HEVC) no es compatible con este dispositivo.',
              ca: 'El còdec de vídeo o àudio no és compatible amb aquest dispositiu.',
              en: 'This stream uses an unsupported video or audio codec on this device.',
            })
          );
          hls.stopLoad();
          return;
        }
        if (codecScan.unsupportedIndices.length > 0 && codecScan.playableIndices.length > 0) {
          codecScan.unsupportedIndices.forEach((badIdx) => ptsGuard.blacklistLevel(badIdx));
          const preferredIdx = codecScan.playableIndices[0];
          if (typeof preferredIdx === 'number' && preferredIdx >= 0) {
            hls.currentLevel = preferredIdx;
          }
        }
        manifestHasAudioCodec =
          rawLevels.some((lvl) =>
            /mp4a|ac-3|ec-3|opus|flac/i.test(
              String((lvl as { audioCodec?: string; codecSet?: string }).audioCodec || (lvl as { codecSet?: string }).codecSet || '')
            )
          ) ||
          (data.audioTracks?.length || 0) > 0 ||
          (hls.audioTracks?.length || 0) > 0;
        const bestByHeight = new Map<number, { index: number; height: number; bitrate: number }>();
        (data.levels || []).forEach((lvl, idx) => {
          const height = lvl.height || 0;
          if (height <= 0) return;
          const bitrate = lvl.bitrate || 0;
          const existing = bestByHeight.get(height);
          if (!existing || bitrate > existing.bitrate) {
            bestByHeight.set(height, { index: idx, height, bitrate });
          }
        });
        const dedupedLevels = Array.from(bestByHeight.values()).sort(
          (a, b) => b.height - a.height
        );
        setQualityLevels(dedupedLevels);
        setSelectedQuality(-1);

        const initialAudio = (hls.audioTracks || []).map((tr, idx) => ({
          id: typeof tr.id === 'number' ? tr.id : idx,
          name: formatSportsAudioTrackName(tr.name || tr.lang || `Audio ${idx + 1}`, tr.lang, idx),
          lang: (tr.lang || '').toUpperCase(),
          default: Boolean(tr.default),
        }));
        setHlsAudioTracks(initialAudio);
        if (
          pendingRestoredAudioTrack !== null &&
          pendingRestoredAudioTrack >= 0 &&
          pendingRestoredAudioTrack < (hls.audioTracks?.length || 0)
        ) {
          try {
            hls.audioTrack = pendingRestoredAudioTrack;
          } catch {
            // ignore track restore errors
          }
          pendingRestoredAudioTrack = null;
        }
        setSelectedHlsAudioTrack(typeof hls.audioTrack === 'number' ? hls.audioTrack : 0);

        if (videoState.isLive) {
          startPlaybackSafely();
        }

        // Watchdog: detect black-screen startup stalls (readyState < 2 or videoWidth===0) on BOTH live and VOD
        if (videoWatchdogTimer) clearTimeout(videoWatchdogTimer);
        videoWatchdogTimer = setTimeout(() => {
          if (cancelled || !video || hlsRef.current !== hls || started || continuity.started ||
              continuity.suspended || continuity.waiting || pendingSwitch || networkRetryTimer) return;
          const bufferedAheadSec = computeBufferedAheadSeconds(
            video.buffered,
            video.currentTime || 0,
            0.25
          );
          if (!videoState.isLive && !vodPrebufferReleased) {
            if (bufferedAheadSec >= 0.5) {
              releaseVodPrebuffer();
              return;
            }
          }
          if (
            latestVideoStateRef.current.isPlaying &&
            video.dataset.riffanUserPaused !== '1' &&
            video.paused &&
            (videoState.isLive || vodPrebufferReleased)
          ) {
            void startPlaybackSafely();
          }
          const isStuckStartup = videoState.isLive
            ? video.readyState < 2 || video.videoWidth === 0
            : isVodStartupOrResumeFrozen({
                isLive: false,
                paused: video.paused,
                seeking: video.seeking,
                ended: video.ended,
                readyState: video.readyState,
                videoWidth: video.videoWidth,
                currentTime: video.currentTime || 0,
                bufferedAheadSec,
                clockAdvanced: started || continuity.started,
              });
          const isAudioOnlyBlack =
            !video.paused && video.readyState >= 2 && video.currentTime > 1.5 && video.videoWidth === 0;
          if (isStuckStartup || isAudioOnlyBlack) {
            if (
              didSeeTurboTraffic &&
              shouldTriggerStartupStallRecovery({
                elapsedSinceLoadMs: Date.now() - streamLoadStartRef.current,
                readyState: video.readyState,
                videoWidth: video.videoWidth,
                currentTime: video.currentTime || 0,
                isLive: Boolean(videoState.isLive),
                alreadyRecovered: didTurboMidstreamBypass,
              }) &&
              triggerControlledTurboBypass(isAudioOnlyBlack ? 'missing_frames' : 'startup_stall')
            ) {
              return;
            }
            const isStarvedVodResume =
              !videoState.isLive &&
              !isAudioOnlyBlack &&
              video.readyState >= 2 &&
              video.videoWidth > 0 &&
              bufferedAheadSec < 0.2;
            const hasInFlightMainFrag =
              activeMainFragLoadStartMs > 0 && Date.now() - activeMainFragLoadStartMs < 20_000;
            // Only intervene with recoverMediaError if fragments already downloaded or video is black-audio-only;
            // never abort an active first 1080p segment download on mobile connections or destroy healthy VOD buffer.
            if (isStarvedVodResume && !hasInFlightMainFrag) {
              qoeTracker.recordRecoveryAttempt();
              recoveryPendingConfirmation = true;
              publishPlaybackQoe();
              markPlaybackTraceError(
                'vod_watchdog',
                {
                  reason: 'vod_resume_frozen_buffer_empty',
                  readyState: video.readyState,
                  ct: Number((video.currentTime || 0).toFixed(1)),
                  bufferedAheadSec: Number(bufferedAheadSec.toFixed(2)),
                },
                false
              );
              try {
                if ((hls.levels?.length || 0) > 1 && hls.currentLevel !== 0) {
                  hls.nextLevel = 0;
                }
                const reloadPos = video.currentTime > 3 ? video.currentTime : targetResumeSec > 3 ? targetResumeSec : -1;
                hls.startLoad(reloadPos, true);
                if (!vodPrebufferReleased) releaseVodPrebuffer();
                else void startPlaybackSafely();
              } catch {
                // ignore
              }
            } else if ((fragLoadedCount > 0 && (videoState.isLive || bufferedAheadSec < 1.0)) || isAudioOnlyBlack) {
              qoeTracker.recordRecoveryAttempt();
              recoveryPendingConfirmation = true;
              publishPlaybackQoe();
              try {
                if (!videoState.isLive && (hls.levels?.length || 0) > 1 && hls.currentLevel !== 0) {
                  hls.nextLevel = 0;
                }
                hls.recoverMediaError();
                if (!vodPrebufferReleased) releaseVodPrebuffer();
                else void startPlaybackSafely();
              } catch {
                // ignore
              }
            }
            videoWatchdogTimer = setTimeout(() => {
              if (cancelled || !video || hlsRef.current !== hls || started || continuity.started ||
              continuity.suspended || continuity.waiting || pendingSwitch || networkRetryTimer) return;
              const stillBufferedAheadSec = computeBufferedAheadSeconds(
                video.buffered,
                video.currentTime || 0,
                0.25
              );
              const stillStuckStartup = videoState.isLive
                ? video.readyState < 2 || video.videoWidth === 0
                : isVodStartupOrResumeFrozen({
                    isLive: false,
                    paused: video.paused,
                    seeking: video.seeking,
                    ended: video.ended,
                    readyState: video.readyState,
                    videoWidth: video.videoWidth,
                    currentTime: video.currentTime || 0,
                    bufferedAheadSec: stillBufferedAheadSec,
                    clockAdvanced: started || continuity.started,
                  });
              const stillBlack =
                !video.paused && video.readyState >= 2 && video.currentTime > 2.2 && video.videoWidth === 0;
              if (stillStuckStartup || stillBlack) {
                const reason = stillBlack
                  ? 'black_screen_video_width_zero'
                  : videoState.isLive
                  ? 'live_startup_black_screen'
                  : stillBufferedAheadSec < 0.2 && video.readyState >= 2
                  ? 'vod_resume_frozen_stall'
                  : 'vod_startup_black_screen';
                markPlaybackTraceError(
                  'vod_watchdog',
                  {
                    reason,
                    readyState: video.readyState,
                    ct: Number((video.currentTime || 0).toFixed(1)),
                    bufferedAheadSec: Number(stillBufferedAheadSec.toFixed(2)),
                  },
                  true
                );
                reportQoeLiveFailover(reason);
                if (
                  !triggerBackupSwitch(reason, () => {
                    clearBufferingIndicator();
                    setStreamError(
                      pickLang(lang, {
                        es: 'Esta señal no logra iniciar vídeo compatible en este dispositivo. Pulsa Reintentar o elige otro servidor.',
                        ca: 'Aquest senyal no aconsegueix iniciar vídeo compatible en aquest dispositiu. Prem Reintentar o tria un altre servidor.',
                        en: 'This stream could not start compatible video on this device. Press Retry or pick another server.',
                      })
                    );
                  })
                ) {
                  clearBufferingIndicator();
                  setStreamError(
                    pickLang(lang, {
                      es: 'Esta señal no logra iniciar vídeo en este dispositivo. Pulsa Reintentar o elige otro canal.',
                      ca: 'Aquest senyal no aconsegueix iniciar vídeo en aquest dispositiu. Prem Reintentar o tria un altre canal.',
                      en: 'This stream failed to start video on this device. Press Retry or try another channel.',
                    })
                  );
                }
              }
            }, videoState.isLive ? 4_500 : fragLoadedCount === 0 ? 12_000 : 8_000);
          }
        }, videoState.isLive ? 7_500 : 10_000);

        if (videoState.isLive) {
          if (frameHealthInterval) clearInterval(frameHealthInterval);
          liveHealthMonitor.reset();
          frameHealthInterval = setInterval(() => {
            if (cancelled || !video || hlsRef.current !== hls) return;
            if (pendingSwitch || networkRetryTimer || liveAutoReconnectTimer || continuity.waiting || continuity.suspended || video.paused) {
              liveHealthMonitor.reset();
              lastHealthyClock = -1;
              healthyClockSince = 0;
              frozenFramesSinceMs = 0;
              return;
            }
            const nowFrameMs = Date.now();
            const clock = video.currentTime;
            if (!video.paused && video.readyState >= 3 && lastHealthyClock >= 0 && clock > lastHealthyClock + 0.1) {
              if (!healthyClockSince) healthyClockSince = nowFrameMs;
              if (decodedLive && video.videoWidth > 0) {
                clearBufferingIndicator();
                setStreamError(null);
              }
              if (nowFrameMs - healthyClockSince >= 30_000) {
                liveWatchdogReloads = 0;
                if (decodedLive && video.videoWidth > 0 && (!lastStableLiveRecordedAt || nowFrameMs - lastStableLiveRecordedAt >= 60_000)) {
                  const raw = videoState.tracks?.[videoState.activeTrackIndex]?.sourceUrl || videoState.rawSourceUrl;
                  if (raw) noteLiveResult(videoState.channelId || videoState.title, raw, true, nowFrameMs);
                  if (isTvClient && videoState.title && videoState.activeTrackIndex >= 0) {
                    saveTvGoodTrackIndex(videoState.title, videoState.activeTrackIndex);
                  }
                  lastStableLiveRecordedAt = nowFrameMs;
                }
              }
            } else healthyClockSince = 0;
            lastHealthyClock = clock;
            const frameStats = readVideoPlaybackStats();
            if (frameStats.decoded !== lastDecodedFramesSample && frameStats.decoded > 0) {
              lastDecodedFramesSample = frameStats.decoded;
              frozenFramesSinceMs = 0;
              qoeTracker.recordFrameProgress(
                frameStats.decoded,
                frameStats.dropped,
                video.videoWidth,
                video.videoHeight,
                frameStats.audioCount
              );
              publishPlaybackQoe();
            } else if (!video.paused && !video.seeking && video.readyState >= 2) {
              if (!frozenFramesSinceMs) frozenFramesSinceMs = nowFrameMs;
              const frozenElapsed = nowFrameMs - frozenFramesSinceMs;
              if (
                didSeeTurboTraffic && frameStats.decoded > 0 &&
                frozenElapsed >= 25_000 &&
                shouldTriggerFrozenFrameRecovery({
                  isPlaying: true,
                  paused: video.paused,
                  seeking: video.seeking,
                  readyState: video.readyState,
                  videoWidth: video.videoWidth,
                  decodedFrames: frameStats.decoded,
                  lastDecodedFrames: lastDecodedFramesSample,
                  frozenElapsedMs: frozenElapsed,
                  alreadyRecovered: didTurboMidstreamBypass,
                }) &&
                triggerControlledTurboBypass('frozen_frames')
              ) {
                frozenFramesSinceMs = 0;
                return;
              }
            }
            const hasBackup = Boolean(videoState.backupStreamUrl) || (videoState.tracks?.length || 0) > 1;
            const res = liveHealthMonitor.check(video, nowFrameMs, decodedLive && !pendingSwitch, hasBackup);
            if (res.isStalled) {
              setIsBuffering(true);
            }
            if (res.action === 'recover_signal') {
              setStreamRefreshPhase('recovering');
              setIsBuffering(true);
              try {
                // Jump real gap >= 80ms if buffered ahead, otherwise gently pull edge only if buffer ran dry
                let nudged = false;
                const current = video.currentTime;
                let playableAhead = false;
                for (let i = 0; i < video.buffered.length; i++) {
                  if (video.buffered.start(i) <= current && video.buffered.end(i) - current > 0.1) playableAhead = true;
                }
                for (let i = 0; !playableAhead && i < video.buffered.length; i++) {
                  const bStart = video.buffered.start(i);
                  const bEnd = video.buffered.end(i);
                  if (bStart > video.currentTime + 0.08 && bStart - video.currentTime <= 4 && bEnd - bStart >= 0.3) {
                    video.currentTime = bStart + 0.05;
                    video.play().catch(() => {});
                    nudged = true;
                    break;
                  }
                }
                // Let the ongoing HLS fragment retry finish before escalating.
                if (!nudged) void video.play().catch(() => {});
              } catch {
                // ignore
              }
            } else if (res.action === 'recover_media') {
              setStreamRefreshPhase('recovering');
              setIsBuffering(true);
              try {
                hls.recoverMediaError();
              } catch {
                // ignore
              }
            } else if (res.action === 'soft_reconnect') {
              // Allow one in-place recovery before the persistent-stall tier owns failover.
              if (liveWatchdogReloads >= 1) return;
              liveWatchdogReloads += 1;
              healthyClockSince = 0;
              setStreamRefreshPhase('recovering');
              setIsBuffering(true);
              try {
                // Restart the loader, not the MediaSource or manifest session.
                // Keep the playhead and downloaded video/audio in place.
                resumeLiveLoader();
                video.play().catch(() => {});
              } catch {
                // The persistent-stall tier handles escalation.
              }
            } else if (res.action === 'switch_backup') {
              reportQoeLiveFailover(res.reason || 'live_corruption');
              const switched = triggerBackupSwitch(res.reason || 'live_corruption');
              if (!switched) {
                // One in-place reload; do not loop forever on the same stalled source.
                if (liveWatchdogReloads >= 1) {
                  setIsBuffering(false);
                  setStreamRefreshPhase('idle');
                  setStreamError('La emisión sigue interrumpida. Reintenta o elige otra fuente.');
                  return;
                }
                liveWatchdogReloads += 1;
                liveHealthMonitor.reset();
                lastHealthyClock = -1;
                healthyClockSince = 0;
                setStreamRefreshPhase('reconnecting');
                setIsBuffering(true);
                try {
                  resumeLiveLoader();
                  video.play().catch(() => {});
                } catch {
                  // ignore
                }
              }
            }
          }, 3_000);

          const onVisibilityHealthReset = () => {
            if (document.visibilityState === 'visible') {
              liveHealthMonitor.reset();
            }
          };
          document.addEventListener('visibilitychange', onVisibilityHealthReset);
          const prevCleanups = cleanupDirectListeners;
          cleanupDirectListeners = () => {
            document.removeEventListener('visibilitychange', onVisibilityHealthReset);
            prevCleanups?.();
          };
        } else {
          continuity.onVodStop(action => {
            if (cancelled || hlsRef.current !== hls || pendingSwitch || networkRetryTimer || !started) return;
            if (action === 'resume') {
              const vodGapJump = findSmallBufferGap(video.buffered, video.currentTime, 2.0);
              if (vodGapJump !== null) {
                traceEngine('vod_clock_resume_gap');
                try {
                  video.currentTime = vodGapJump;
                  void video.play().catch(() => {});
                  return;
                } catch {
                  // fall through to loader check
                }
              }
              // hls.startLoad() calls stopLoad() internally and aborts any in-flight segment!
              // Never abort an active 1080p segment download on mobile 4G+.
              const hasInFlightMainFrag =
                activeMainFragLoadStartMs > 0 && Date.now() - activeMainFragLoadStartMs < 20_000;
              if (hasInFlightMainFrag) {
                traceEngine('vod_clock_resume_inflight_kept');
                setIsBuffering(true);
                return;
              }
              traceEngine('vod_clock_resume');
              // Do not detach MSE or overwrite manual quality/audio.
              hls.startLoad(video.currentTime, true);
              return;
            }
            const bufferedAheadSec = computeBufferedAheadSeconds(video.buffered, video.currentTime, 0.25);
            if (bufferedAheadSec >= 0.5) {
              void video.play().catch(() => {});
              return;
            }
            const exhausted = () => {
              if (cancelled) return;
              clearBufferingIndicator();
              setStreamError('La reproducción sigue detenida. Reintenta o elige otro servidor.');
            };
            if (!triggerBackupSwitch('vod_persistent_stall', exhausted)) exhausted();
          });
        }
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
        const lvl = hls.levels?.[data.level];
        if (lvl?.height) {
          setAutoActiveHeight(lvl.height);
          qoeTracker.recordEffectiveHeight(lvl.height);
          publishPlaybackQoe();
        }
      });

      hls.on(Hls.Events.LEVEL_UPDATED, (_evt, data) => {
        if (!videoState.isLive || cancelled) return;
        const details = data.details as {
          endSN?: number;
          totalduration?: number;
          targetduration?: number;
          live?: boolean;
        } | undefined;
        if (!details || details.live === false) return;
        const seqState = playlistTracker.observe({
          endSN: Number(details.endSN ?? -1),
          totalDuration: details.totalduration,
          targetDurationSec: details.targetduration,
          isLive: true,
        });
        if (seqState.stale) {
          playlistTracker.reset();
          // A repeated playlist is diagnostic only. The live clock owns reconnects.
          traceEngine('playlist_unchanged');
        }
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_evt, data) => {
        const mapped = (data.audioTracks || []).map((tr, idx) => ({
          id: typeof tr.id === 'number' ? tr.id : idx,
          name: formatSportsAudioTrackName(tr.name || tr.lang || `Audio ${idx + 1}`, tr.lang, idx),
          lang: (tr.lang || '').toUpperCase(),
          default: Boolean(tr.default),
        }));
        setHlsAudioTracks(mapped);
        if (typeof hls.audioTrack === 'number' && hls.audioTrack >= 0) {
          setSelectedHlsAudioTrack(hls.audioTrack);
        }
      });

      hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_evt, data) => {
        if (typeof data.id === 'number') {
          setSelectedHlsAudioTrack(data.id);
        }
      });

      let mediaRecoveries = 0;
      let networkRecoveries = 0;
      let singleSourceRetries = 0;
      let liveNetworkStallBurst = 0;
      let liveExhaustedReconnects = 0;
      let playlistErrorAt = 0;

      hls.on(Hls.Events.FRAG_BUFFERED, () => {
        if (cancelled || pendingSwitch || hlsRef.current !== hls) return;
        continuity.noteFragment();
        markStartupStage('firstFragmentBuffered');
        clearPreManifestTimer();
        if (!videoState.isLive && pendingResumeSec !== null && !didShowInitialResumeToast) {
          applyPendingVodResumeIfReady(true);
        }
        // A single buffered fragment does not prove that the live feed recovered.
        if (healthyClockSince && Date.now() - healthyClockSince >= 30_000) {
          networkRecoveries = 0;
          liveNetworkStallBurst = 0;
          liveExhaustedReconnects = 0;
          mediaRecoveries = 0;
        }
        setStreamError(null);
        if (!videoState.isLive && !vodPrebufferReleased) {
          if (!vodFirstFragBufferedAtMs) {
            vodFirstFragBufferedAtMs = Date.now();
          }
          if (!checkVodInitialPrebuffer()) {
            if (hls.bandwidthEstimate > 0) {
              saveAbrBw(hls.bandwidthEstimate);
            }
            return;
          }
        }
        if (!videoState.isLive && vodSeekPrebufferActive) {
          if (!checkVodSeekPrebuffer()) {
            if (hls.bandwidthEstimate > 0) {
              saveAbrBw(hls.bandwidthEstimate);
            }
            return;
          }
        }
        if (video.readyState >= 2 && (videoState.isLive || video.videoWidth > 0)) {
          clearStartupBufferingTimer();
          clearBufferingIndicator();
        }
        if (
          latestVideoStateRef.current.isPlaying &&
          video.dataset.riffanUserPaused !== '1' &&
          video.dataset.riffanVodSeekHold !== '1' &&
          video.paused
        ) {
          void startPlaybackSafely();
        }
        if (hls.bandwidthEstimate > 0) {
          saveAbrBw(hls.bandwidthEstimate);
        }
        // Do not remember a source as good from a single buffered fragment.
      });

      const scheduleLoaderRetry = (backoffMs: number) => {
        if (networkRetryTimer) clearTimeout(networkRetryTimer);
        retryScheduledAt = performance.now();
        networkRetryTimer = setTimeout(() => {
          networkRetryTimer = null;
          retryScheduledAt = null;
          continuity.schedule('network_retry', () => {
            if (cancelled || pendingSwitch || hlsRef.current !== hls) return;
            traceEngine('network_retry');
            if (videoState.isLive) {
              resumeLiveLoader();
              return;
            }
            const position = pendingResumeSec ?? video.currentTime;
            hls.startLoad(Number.isFinite(position) ? position : -1, started);
          });
        }, backoffMs);
      };

      const recoveryFor = (data: ErrorData) => playlistRecoveryAction({
        details: String(data.details), status: data.response?.code, fatal: data.fatal, started,
        buffered: computeBufferedAheadSeconds(video.buffered, video.currentTime, 0),
        pausedOrSeeking: video.paused || video.seeking,
        sinceRetryMs: performance.now() - lastPlaylistRetry,
      });

      const handleHlsError = (data: ErrorData) => {
        if (cancelled || hlsRef.current !== hls) return;
        if (
          data.details === Hls.ErrorDetails.FRAG_LOAD_ERROR ||
          data.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT
        ) {
          activeMainFragLoadStartMs = 0;
        }
        const errResponseCode = (data as { response?: { code?: number } }).response?.code;
        const errFrag = (data as { frag?: { level?: number; sn?: number | string } }).frag;
        const errMsg = (data as { err?: { message?: string } }).err?.message || '';
        const parseFailure = /^(levelParsingError|levelEmptyError)$/.test(String(data.details));
        if (parseFailure) {
          const now = Date.now();
          if (!liveParseErrorWindowStart || now - liveParseErrorWindowStart > 15_000) {
            liveParseErrorWindowStart = now;
            liveParseErrorStreak = 1;
          } else {
            liveParseErrorStreak += 1;
          }
          if (!playlistErrorAt || now - playlistErrorAt >= 5000) {
            playlistErrorAt = now;
            const reason = String((data as { reason?: string }).reason || errMsg);
            // Do not log raw URLs, tokens or key attributes from upstream errors.
            const category = /target duration/i.test(reason) ? 'target_duration'
              : /duplicate|multiple|more than once/i.test(reason) ? 'duplicate_tag'
              : /before.*segment/i.test(reason) ? 'tag_order'
              : /no segments/i.test(reason) ? 'empty_playlist'
              : /key|encrypt/i.test(reason) ? 'key_or_encryption'
              : 'other_playlist_parse_error';
            reportClientTelemetryEvent({
              component: 'stream', severity: 'warn',
              source: 'hls:playlist_parse_error',
              message: category,
            });
          }
        }
        if (pendingSwitch || networkRetryTimer || liveAutoReconnectTimer) return;
        const recovery = recoveryFor(data);
        if (recovery === 'keep') return;
        if (recovery === 'resume') {
          lastPlaylistRetry = performance.now();
          scheduleLoaderRetry(100);
          return;
        }
        if (parseFailure) {
          if (video.readyState < 3) {
            healthyClockSince = 0;
            setIsBuffering(true);
          }
          const hasLiveBackups =
            videoState.isLive &&
            ((videoState.tracks?.length || 0) > 1 || Boolean(videoState.backupStreamUrl));
          if (
            hasLiveBackups &&
            (data.fatal ||
              liveParseErrorStreak >= 2 ||
              (video.readyState < 2 && fragLoadedCount === 0)) &&
            triggerBackupSwitch('live_level_parsing_error')
          ) {
            return;
          }
          // HLS owns single-shot nonfatal playlist retries; fatal or stalled streaks fail over above.
          if (!data.fatal) return;
        }
        // Transient network errors are already retried internally by HLS.
        // Never tear down a session that has presented video for a nonfatal
        // fragment/playlist error; leave the buffered media playing.
        if (started && !data.fatal && data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          if (video.readyState < 3) {
            healthyClockSince = 0;
            setIsBuffering(true);
          }
          return;
        }
        if (!data.fatal && started && (video.paused || video.seeking || video.readyState >= 3)) return;
        const turboErr = extractTurboErrorDetails(data);
        if (turboErr.isTurboUrl) {
          didSeeTurboTraffic = true;
        }
        const consecutiveDecodeErrs =
          data.type === Hls.ErrorTypes.MEDIA_ERROR ||
          /fragparsing|bufferappend|bufferaddcodec|remuxalloc/i.test(String(data.details || ''))
            ? qoeTracker.recordDecodeError()
            : 0;
        if (
          data.fatal && shouldTriggerTurboMidstreamFallback({
            errorUrl: turboErr.errorUrl,
            responseCode: turboErr.responseCode || errResponseCode || 0,
            recoveryHeader: turboErr.recoveryHeader,
            fatal: Boolean(data.fatal),
            errorType: String(data.type || ''),
            errorDetail: String(data.details || ''),
            alreadyBypassed: didTurboMidstreamBypass,
            activeSourceUrl,
          })
        ) {
          networkRecoveries = 0;
          singleSourceRetries = 0;
          liveNetworkStallBurst = 0;
          if (triggerControlledTurboBypass('midstream', turboErr.responseCode || errResponseCode || 0)) {
            return;
          }
        }
        if (
          data.fatal && didSeeTurboTraffic &&
          !didTurboMidstreamBypass &&
          isDecodeFatalOrRepeatedError({
            errorType: String(data.type || ''),
            errorDetail: String(data.details || ''),
            fatal: Boolean(data.fatal),
            consecutiveDecodeErrors: consecutiveDecodeErrs,
          }) &&
          triggerControlledTurboBypass('decode_error', turboErr.responseCode || errResponseCode || 0)
        ) {
          return;
        }
        const causal = classifyHttpOrMediaFailure({
          httpStatus: errResponseCode,
          mediaErrorMessage: errMsg,
          detail: String(data.details || ''),
        });

        if (causal.kind === 'signed_url_expired') {
          reportQoeLiveFailover('signed_url_expired');
          reportClientTelemetryEvent({
            component: 'stream',
            severity: 'warn',
            source: 'hls:signed_url_expired',
            message: `${videoState.title || 'Stream'}: URL firmada expirada (${errResponseCode || 'token'})`,
          });
          if (triggerBackupSwitch('signed_url_expired')) {
            return;
          }
          clearBufferingIndicator();
          setStreamError(causal.message);
          return;
        }

        const isHtmlManifestError =
          data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR ||
          /<!doctype|<html\b|manifestparsing/i.test(`${errMsg} ${String(data.details || '')}`);
        // startLoad cannot acquire a missing manifest. Allow one fresh
        // request after HLS has exhausted its retries on a lone source.
        const missingManifest = !manifestParsed && data.fatal && (
          data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR ||
          data.details === Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT ||
          data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR
        );
        const hasBackupSignals =
          (videoState.tracks?.length || 0) > 1 || Boolean(videoState.backupStreamUrl);
        const isLiveFatalHttpStatus =
          videoState.isLive &&
          data.fatal &&
          hasBackupSignals &&
          (errResponseCode === 404 ||
            errResponseCode === 410 ||
            errResponseCode === 424 ||
            errResponseCode === 502 ||
            errResponseCode === 503) &&
          (data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR ||
            data.details === Hls.ErrorDetails.LEVEL_LOAD_ERROR);
        const isLiveManifestOrLevelTimeout =
          videoState.isLive &&
          data.fatal &&
          hasBackupSignals &&
          video.readyState < 3 &&
          (data.details === Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT ||
            data.details === Hls.ErrorDetails.LEVEL_LOAD_TIMEOUT);
        const fastFailLiveStream = isLiveFatalHttpStatus || isLiveManifestOrLevelTimeout;
        const allowInitialProxyFallback = !errResponseCode && !didFallbackExternalToProxy &&
          /^https?:\/\//i.test(activeSourceUrl) && !activeSourceUrl.includes('/api/hls-proxy') &&
          data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR;
        if (missingManifest && !fastFailLiveStream && !isHtmlManifestError && !allowInitialProxyFallback) {
          const delay = singleSourceRetryMs(errResponseCode || 408, singleSourceRetries,
            videoState.tracks || [], videoState.backupStreamUrl);
          if (delay !== null) {
            singleSourceRetries++;
            clearPreManifestTimer();
            setStreamRefreshPhase('reconnecting');
            setIsBuffering(true);
            if (networkRetryTimer) clearTimeout(networkRetryTimer);
            networkRetryTimer = setTimeout(() => {
              networkRetryTimer = null;
              if (cancelled || pendingSwitch || manifestParsed || hlsRef.current !== hls) return;
              continuity.schedule('manifest_retry', () => {
                if (!cancelled && !manifestParsed && hlsRef.current === hls) hls.loadSource(activeSourceUrl);
              });
            }, delay);
            return;
          }
        }
        if ((missingManifest || fastFailLiveStream) && !allowInitialProxyFallback) {
          reportClientTelemetryEvent({
            component: 'stream',
            severity: 'error',
            source: errResponseCode === 424 ? 'hls:provider_unavailable' : `hls:fast_fail_${errResponseCode || data.details}`,
            message: `Manifest HTTP ${errResponseCode || 0} (${String(data.details || '')})`,
          });
          clearPreManifestTimer();
          const showUnavailableError = () => {
            clearBufferingIndicator();
            setStreamError(
              pickLang(lang, {
                es: 'Esta señal no está disponible en este momento. Pulsa Reintentar o elige otra señal.',
                ca: 'Aquest senyal no està disponible en aquest moment. Prem Reintentar o tria un altre senyal.',
                en: 'This stream is unavailable right now. Press Retry or select another channel.',
              })
            );
          };
          if (triggerBackupSwitch(`${videoState.isLive ? 'live' : 'vod'}_http_${errResponseCode || data.details}`, showUnavailableError)) {
            return;
          }
          showUnavailableError();
          return;
        }

        if (
          data.details === Hls.ErrorDetails.BUFFER_FULL_ERROR ||
          /QuotaExceededError/i.test(errMsg)
        ) {
          try {
            const stepped = computeQuotaStepDownConfig({
              currentMaxBufferLength: hls.config.maxBufferLength,
              currentBackBufferLength: hls.config.backBufferLength,
            });
            hls.config.backBufferLength = stepped.backBufferLength;
            hls.config.maxBufferLength = stepped.maxBufferLength;
          } catch {
            // ignore config edge
          }
        }

        if (
          data.details === Hls.ErrorDetails.BUFFER_APPEND_ERROR ||
          data.details === Hls.ErrorDetails.FRAG_PARSING_ERROR ||
          data.details === Hls.ErrorDetails.BUFFER_SEEK_OVER_HOLE ||
          (data.type === Hls.ErrorTypes.MEDIA_ERROR && data.fatal)
        ) {
          const gapJumpSec = !video.seeking && !video.paused && video.readyState < 3
            ? findSmallBufferGap(video.buffered, video.currentTime, videoState.isLive ? 0.5 : 1.0)
            : null;
          const hasAltLevels =
            (hls.levels?.length || 0) > 1 &&
            hls.levels.some((_, idx) => !ptsGuard.isLevelBlacklisted(idx) && idx !== errFrag?.level);
          const ptsAction = ptsGuard.recordMediaFault({
            detail: String(data.details || 'media_error'),
            level: errFrag?.level,
            fragSn: errFrag?.sn,
            hasBufferedHoleAhead: gapJumpSec !== null,
            hasAlternativeLevels: hasAltLevels,
          });
          if (ptsAction === 'jump_hole' && gapJumpSec !== null) {
            try {
              video.currentTime = gapJumpSec;
              void video.play().catch(() => {});
              return;
            } catch {
              // fall through
            }
          } else if (ptsAction === 'blacklist_level') {
            const safeLevel = hls.levels.findIndex((_, idx) => !ptsGuard.isLevelBlacklisted(idx));
            if (safeLevel >= 0) {
              setStreamRefreshPhase('recovering');
              hls.nextLevel = safeLevel;
              if (data.fatal) hls.startLoad(video.currentTime || -1);
              return;
            }
          }
          // Nonfatal splices are owned by HLS. Fatal decoder failures use
          // the single bounded recovery budget below.
        }

        if (!data.fatal) {
          if (
            data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR ||
            data.details === Hls.ErrorDetails.FRAG_LOAD_ERROR ||
            data.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT ||
            data.details === Hls.ErrorDetails.LEVEL_LOAD_ERROR ||
            data.details === Hls.ErrorDetails.LEVEL_LOAD_TIMEOUT ||
            data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR ||
            data.details === Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT
          ) {
            const pausedByUser = video.paused && video.dataset.riffanVodSeekHold !== '1';
            if (pausedByUser || video.seeking || video.ended || video.readyState >= 3) return;
            if (pendingSwitch) return;
            if (!videoState.isLive) {
              const detailKey = String(data.details || 'unknown');
              const nowMs = Date.now();
              if (detailKey !== lastNonFatalTraceDetail || nowMs - lastNonFatalTraceAt >= 5_000) {
                lastNonFatalTraceDetail = detailKey;
                lastNonFatalTraceAt = nowMs;
                markPlaybackTraceError(
                  `hls:${String(data.type || 'unknown')}`,
                  {
                    details: detailKey,
                    fatal: false,
                    httpCode: errResponseCode || 0,
                    readyState: video.readyState,
                    ct: Number((video.currentTime || 0).toFixed(1)),
                  },
                  false
                );
              }
              if (data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR) {
                const vodGapJump = findSmallBufferGap(video.buffered, video.currentTime, 1.5);
                if (vodGapJump !== null) {
                  try {
                    video.currentTime = vodGapJump;
                    void video.play().catch(() => {});
                    return;
                  } catch {
                    // fall through to buffering indicator
                  }
                }
                if (!video.seeking && !video.paused && videoState.tracks.length > 1) {
                  const extractEffectiveHost = (rawUrl?: string): string => {
                    const s = String(rawUrl || '').trim();
                    if (!s) return '';
                    try {
                      if (s.startsWith('/api/hls-proxy/')) {
                        const inner = new URL(s, window.location.origin).searchParams.get('url');
                        if (inner) return new URL(inner).hostname.toLowerCase();
                      }
                      return new URL(s, window.location.origin).hostname.toLowerCase();
                    } catch {
                      return '';
                    }
                  };
                  const currentHost = extractEffectiveHost(videoState.url);
                  const activeTrack = videoState.tracks[videoState.activeTrackIndex];
                  const activeLang = String(activeTrack?.lang || '').toUpperCase();
                  const hasDistinctHostBackup = videoState.tracks.some((tr, idx) => {
                    if (idx === videoState.activeTrackIndex) return false;
                    const trLang = String(tr?.lang || '').toUpperCase();
                    if (activeLang && trLang && trLang !== activeLang) return false;
                    const trHost = extractEffectiveHost(tr?.resolvedStreamUrl || tr?.sourceUrl);
                    return Boolean(trHost && trHost !== currentHost);
                  });
                  if (hasDistinctHostBackup) {
                    const stallBucket = ((hls as any).__riffanVodStallTimes ||= []) as number[];
                    const lastStallTs = stallBucket[stallBucket.length - 1] || 0;
                    if (nowMs - lastStallTs >= 6_000) {
                      stallBucket.push(nowMs);
                      while (stallBucket.length > 0 && nowMs - stallBucket[0] > 60_000) {
                        stallBucket.shift();
                      }
                      if (stallBucket.length >= 3) {
                        stallBucket.length = 0;
                        reportQoeLiveFailover('vod_chronic_rebuffer');
                        if (triggerBackupSwitch('vod_chronic_rebuffer', () => {})) {
                          return;
                        }
                      }
                    }
                  }
                }
              }
              setIsBuffering(true);
              return;
            }
            healthyClockSince = 0;
            liveNetworkStallBurst += 1;
            if (liveNetworkStallBurst >= 2 && video.readyState < 3) {
              setStreamRefreshPhase(liveNetworkStallBurst >= 3 ? 'reconnecting' : 'recovering');
              setIsBuffering(true);
            }
            // The startup timeout owns initial failover; an event burst does not.
            return;
          }
          return;
        }
        healthyClockSince = 0;
        const uaErr = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
        const touchPtsErr = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
        const isRealAppleHls = isRealAppleEngine(
          uaErr,
          touchPtsErr,
          Boolean(video.canPlayType('application/vnd.apple.mpegurl'))
        );
        const maxMediaRecoveries = isAndroidChrome ? 2 : 3;

        // HLS has already exhausted its own fragment retry policy. Before
        // first frame, do not restart the same empty playlist five more times.
        const failedVodStart = !videoState.isLive && !started && !continuity.started &&
          video.readyState < 2 && !video.seeking && !video.buffered.length &&
          (data.details === Hls.ErrorDetails.FRAG_LOAD_ERROR || data.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT);
        const maxNetRecoveries = videoState.isLive ? (decodedLive ? 4 : 1)
          : failedVodStart && (videoState.tmdbId || videoState.tracks.length > 1) ? 0 : 5;
        const isRecoverableMedia = data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveries < maxMediaRecoveries;
        const isRecoverableNet = data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRecoveries < maxNetRecoveries;

        markPlaybackTraceError(
          `hls:${String(data.type || 'unknown')}`,
          {
            details: String(data.details || 'unknown'),
            fatal: Boolean(data.fatal),
            httpCode: errResponseCode || 0,
            recoverableNet: isRecoverableNet,
            recoverableMedia: isRecoverableMedia,
          },
          Boolean(data.fatal && !isRecoverableMedia && !isRecoverableNet)
        );
        if (data.fatal && !isRecoverableMedia && !isRecoverableNet) {
          reportClientTelemetryEvent({
            component: 'stream',
            severity: 'error',
            source: `hls:${String(data.type || 'unknown')}:${String(data.details || 'fatal')}`,
            message: `Player fatal HLS: ${String(data.details || data.type)}${errResponseCode ? ` (HTTP ${errResponseCode})` : ''}`,
          });
        }

        const isExternalDirectHls =
          /^https?:\/\//i.test(activeSourceUrl) && !activeSourceUrl.includes('/api/hls-proxy');
        if (
          data.type === Hls.ErrorTypes.NETWORK_ERROR &&
          isExternalDirectHls && !manifestParsed && video.currentTime === 0 &&
          !didFallbackExternalToProxy
        ) {
          didFallbackExternalToProxy = true;
          activeSourceUrl = `/api/hls-proxy/stream.m3u8?url=${encodeURIComponent(activeSourceUrl)}`;
          setStreamRefreshPhase('reconnecting');
          setIsBuffering(true);
          try {
            hls.stopLoad();
            hls.loadSource(activeSourceUrl);
            hls.startLoad(-1);
            return;
          } catch {
            // fall through to normal recovery/failover
          }
        }

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRecoveries < maxNetRecoveries) {
          const backoffMs = computeRetryBackoffMs(networkRecoveries, 400, 3000);
          networkRecoveries += 1;
          if (!video.paused && !video.seeking && video.readyState < 3) {
            setStreamRefreshPhase('recovering');
            setIsBuffering(true);
          }
          scheduleLoaderRetry(backoffMs);
        } else if (
          data.type === Hls.ErrorTypes.NETWORK_ERROR &&
          videoState.isLive &&
          triggerBackupSwitch('live_fatal_network_error', () => {
            clearBufferingIndicator();
            setStreamError(
              pickLang(lang, {
                es: 'Esta señal no responde ahora mismo. Pulsa Reintentar o elige otra señal debajo del reproductor.',
                ca: 'Aquest senyal no respon ara mateix. Prem Reintentar o tria un altre senyal sota el reproductor.',
                en: 'This stream is not responding right now. Press Retry or choose another signal below.',
              })
            );
          })
        ) {
          clearPreManifestTimer();
          return;
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveries < maxMediaRecoveries) {
          mediaRecoveries += 1;
          setStreamRefreshPhase('recovering');
          setIsBuffering(true);
          try {
            // HLS.js already detaches, reattaches and restarts at currentTime.
            // A preceding manual detach would discard the playhead.
            markPlaybackTraceEvent('media_recovery', { attempt: mediaRecoveries, ct: video.currentTime });
            if (mediaRecoveries >= 2 && typeof hls.swapAudioCodec === 'function') {
              hls.swapAudioCodec();
            }
            hls.recoverMediaError();
          } catch {
            // fallback to backup/error below on next failure
          }
        } else if (
          triggerBackupSwitch(`fatal_${data.type}_${data.details || 'error'}`, () => {
            if (!videoState.isLive) {
              setStreamError(
                pickLang(lang, {
                  es: 'Esta señal no responde ahora mismo. Pulsa Reintentar o elige tú otra señal debajo del reproductor.',
                  ca: 'Aquest senyal no respon ara mateix. Prem Reintentar o tria un altre senyal sota el reproductor.',
                  en: 'This stream is not responding right now. Press Retry or choose another signal below.',
                })
              );
            }
          })
        ) {
          setIsBuffering(true);
        } else if (isRealAppleHls) {
          const preservedTimeSec = video.currentTime > 3 ? Math.floor(video.currentTime) : targetResumeSec;
          hls.destroy();
          hlsRef.current = null;
          video.src = activeSourceUrl;
          video.addEventListener(
            'loadedmetadata',
            () => {
              if (cancelled) return;
              clearBufferingIndicator();
              if (preservedTimeSec > 3) {
                try {
                  video.currentTime = preservedTimeSec;
                } catch {
                  // ignore
                }
              }
              if (latestVideoStateRef.current.isPlaying && video.dataset.riffanUserPaused !== '1') {
                void startPlaybackSafely();
              }
            },
            { once: true }
          );
        } else if (videoState.isLive && video.videoWidth > 0 && liveExhaustedReconnects < 1) {
          liveExhaustedReconnects += 1;
          setStreamError(null);
          setStreamRefreshPhase('reconnecting');
          setIsBuffering(true);
          if (liveAutoReconnectTimer) clearTimeout(liveAutoReconnectTimer);
          const liveReconnectMs = computeRetryBackoffMs(networkRecoveries, 1800, 4500);
          liveAutoReconnectTimer = setTimeout(() => {
            liveAutoReconnectTimer = null;
            continuity.schedule('live_reconnect', () => {
              if (cancelled || pendingSwitch || hlsRef.current !== hls) return;
              liveHealthMonitor.reset();
              lastHealthyClock = -1;
              healthyClockSince = 0;
              networkRecoveries = 0;
              mediaRecoveries = 0;
              try {
                resumeLiveLoader();
                void startPlaybackSafely();
              } catch {
                // ignore
              }
            }, true);
          }, liveReconnectMs);
        } else {
          if (!video.paused && video.readyState >= 3) return;
          clearPreManifestTimer();
          clearBufferingIndicator();
          setStreamError(
            pickLang(lang, {
              es: 'Esta señal no responde ahora mismo. Pulsa Reintentar o elige tú otra señal debajo del reproductor.',
              ca: 'Aquest senyal no respon ara mateix. Prem Reintentar o tria un altre senyal sota el reproductor.',
              en: 'This stream is not responding right now. Press Retry or choose another signal below.',
            })
          );
        }
      };
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (cancelled || pendingSwitch || hlsRef.current !== hls || latestVideoStateRef.current.url !== videoState.url) return;
        if (!data.fatal) {
          handleHlsError(data);
          return;
        }
        // A stopped downloader can be restarted in place with a full buffer.
        // Tearing down MSE, switching or renewing must wait for actual starvation.
        const status = data.response?.code;
        const network = data.type === Hls.ErrorTypes.NETWORK_ERROR;
        const destructive = !network || status === 401 || status === 403 || status === 410 ||
          networkRecoveries >= (videoState.isLive ? 4 : 5) || extractTurboErrorDetails(data).isTurboUrl;
        // Once the in-place retry is spent, defer destructive playlist failover
        // until playback actually stalls, even for an HTTP 424 network error.
        const playlist = /^(level|manifest)/i.test(String(data.details));
        const waitForStop = playlist ? recoveryFor(data) !== 'resume' : destructive;
        continuity.schedule('hls_' + data.details, () => handleHlsError(data), started && waitForStop);
      });
      return true;
    };

    video.addEventListener('playing', recordPlaying);
    let cleanupDirectListeners: (() => void) | null = null;
    if (videoState.mode === 'hls') {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
      const touchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
      const canPlayNativeHls = Boolean(video.canPlayType('application/vnd.apple.mpegurl'));
      const isSmartTvBrowser = shouldUseLowMemoryTvBuffer(ua, isTvMode);
      const strategy = detectHlsPlatformStrategy({
        ua,
        maxTouchPoints: touchPoints,
        canPlayNativeHls,
        hlsJsSupported: supportsMseQuick(),
        isTvMode,
        isCastingToTv,
        url: playbackUrl,
      });

      const attachNativeAppleHls = () => {
        let nativeRetryCount = 0;
        let nativeMonitorInterval: ReturnType<typeof setInterval> | null = null;
        let nativeStartupFallbackTimer: ReturnType<typeof setTimeout> | null = null;
        let nativeLoaded = false;
        let nativeLastTime = -1;
        let nativeFrozenSince = 0;

        const stopNativeMonitor = () => {
          if (nativeStartupFallbackTimer) {
            clearTimeout(nativeStartupFallbackTimer);
            nativeStartupFallbackTimer = null;
          }
          if (nativeMonitorInterval) {
            clearInterval(nativeMonitorInterval);
            nativeMonitorInterval = null;
          }
        };

        const armNativeLiveMonitor = () => {
          stopNativeMonitor();
          if (!videoState.isLive) return;
          nativeLastTime = video.currentTime;
          nativeFrozenSince = 0;
          nativeMonitorInterval = setInterval(() => {
            if (cancelled || !videoState.isLive) {
              stopNativeMonitor();
              return;
            }
            if (video.paused || continuity.suspended || pendingSwitch || nativeRetryTimer || video.readyState < 1) {
              nativeFrozenSince = 0;
              nativeLastTime = video.currentTime;
              return;
            }
            const cur = video.currentTime;
            if (Math.abs(cur - nativeLastTime) < 0.05) {
              if (!nativeFrozenSince) nativeFrozenSince = Date.now();
              const frozenMs = Date.now() - nativeFrozenSince;
              if (frozenMs > 15_000 && nativeRetryCount < 1) {
                nativeRetryCount += 1;
                nativeFrozenSince = Date.now();
                setStreamRefreshPhase('reconnecting');
                setIsBuffering(true);
                try {
                  video.src = playbackUrl;
                  video.load();
                  void startPlaybackSafely();
                } catch {
                  // ignore
                }
              } else if (frozenMs > 40_000) {
                stopNativeMonitor();
                const exhausted = () => {
                  clearBufferingIndicator();
                  setStreamError('La emisión sigue interrumpida. Reintenta o elige otra fuente.');
                };
                if (!triggerBackupSwitch('native_hls_frozen_stall', exhausted)) exhausted();
              }
            } else {
              nativeLastTime = cur;
              nativeFrozenSince = 0;
            }
          }, 4000);
        };

        let nativeWaitingTimer: ReturnType<typeof setTimeout> | null = null;
        const onNativeLoaded = () => {
          if (cancelled) return;
          clearStartupBufferingTimer();
          if (nativeWaitingTimer) {
            clearTimeout(nativeWaitingTimer);
            nativeWaitingTimer = null;
          }
          nativeLoaded = true;
          if (nativeStartupFallbackTimer) {
            clearTimeout(nativeStartupFallbackTimer);
            nativeStartupFallbackTimer = null;
          }
          clearBufferingIndicator();
          void startPlaybackSafely();
          armNativeLiveMonitor();
        };

        const onNativePlaying = () => {
          if (cancelled) return;
          clearStartupBufferingTimer();
          if (nativeWaitingTimer) {
            clearTimeout(nativeWaitingTimer);
            nativeWaitingTimer = null;
          }
          nativeLoaded = true;
          if (nativeStartupFallbackTimer) {
            clearTimeout(nativeStartupFallbackTimer);
            nativeStartupFallbackTimer = null;
          }
          nativeFrozenSince = 0;
          clearBufferingIndicator();
          if (isSmartTvBrowser && videoState.isLive && videoState.title && videoState.activeTrackIndex >= 0) {
            saveTvGoodTrackIndex(videoState.title, videoState.activeTrackIndex);
          }
        };

        const onNativeWaitingOrStalled = () => {
          if (cancelled || video.paused || video.readyState >= 3) return;
          if (nativeWaitingTimer) return;
          nativeWaitingTimer = setTimeout(() => {
            nativeWaitingTimer = null;
            if (!cancelled && !video.paused && video.readyState < 3) {
              setStreamRefreshPhase('recovering');
              setIsBuffering(true);
            }
          }, 600);
        };

        const onNativeError = () => {
          if (cancelled || pendingSwitch || nativeRetryTimer || hlsRef.current) return;
          stopNativeMonitor();
          if (supportsMseQuick()) {
            cleanupDirectListeners?.();
            cleanupDirectListeners = null;
            if (!videoState.isLive && video.currentTime > 3) pendingResumeSec = video.currentTime;
            void attachHlsJs();
            return;
          }
          if (videoState.isLive && nativeRetryCount < 2) {
            const retryDelay = computeRetryBackoffMs(nativeRetryCount, 1000, 5000);
            nativeRetryCount += 1;
            setStreamRefreshPhase('reconnecting');
            setIsBuffering(true);
            if (nativeRetryTimer) clearTimeout(nativeRetryTimer);
            nativeRetryTimer = setTimeout(() => {
              nativeRetryTimer = null;
              if (cancelled || pendingSwitch || hlsRef.current || video.dataset.riffanUserPaused === '1') return;
              video.src = playbackUrl;
              video.load();
              void startPlaybackSafely();
            }, retryDelay);
            return;
          }
          const showNativeError = () => {
            clearBufferingIndicator();
            setStreamError(
              pickLang(lang, {
                es: 'Esta señal no responde ahora mismo en tu pantalla. Pulsa Reintentar o elige otro servidor.',
                ca: 'Aquest senyal no respon ara mateix a la teva pantalla. Prem Reintentar o tria un altre servidor.',
                en: 'This stream is not responding right now. Press Retry or select another signal.',
              })
            );
          };
          if (!triggerBackupSwitch('native_hls_error', showNativeError)) {
            showNativeError();
          }
        };

        if (isSmartTvBrowser && supportsMseQuick()) {
          nativeStartupFallbackTimer = setTimeout(() => {
            if (cancelled || nativeLoaded || continuity.suspended || pendingSwitch || video.readyState >= 2) return;
            cleanupDirectListeners?.();
            releaseHtmlVideoElement(video);
            void attachHlsJs().then((ok) => {
              if (!ok && !cancelled && generationRef.current === generation) {
                triggerBackupSwitch('native_tv_hls_timeout');
              }
            });
          }, 6500);
        }

        video.src = playbackUrl;
        video.addEventListener('loadedmetadata', onNativeLoaded);
        video.addEventListener('playing', onNativePlaying);
        video.addEventListener('waiting', onNativeWaitingOrStalled);
        video.addEventListener('stalled', onNativeWaitingOrStalled);
        video.addEventListener('error', onNativeError);

        cleanupDirectListeners = () => {
          clearStartupBufferingTimer();
          if (nativeWaitingTimer) {
            clearTimeout(nativeWaitingTimer);
            nativeWaitingTimer = null;
          }
          stopNativeMonitor();
          video.removeEventListener('loadedmetadata', onNativeLoaded);
          video.removeEventListener('playing', onNativePlaying);
          video.removeEventListener('waiting', onNativeWaitingOrStalled);
          video.removeEventListener('stalled', onNativeWaitingOrStalled);
          video.removeEventListener('error', onNativeError);
        };
      };

      if (strategy === 'native_hls') {
        attachNativeAppleHls();
      } else if (strategy === 'hls_js') {
        void attachHlsJs().then((ok) => {
          if (cancelled || generationRef.current !== generation) return;
          if (!ok) {
            if (canPlayNativeHls) {
              attachNativeAppleHls();
            } else {
              setIsBuffering(false);
              setStreamError('HLS not supported on this browser');
            }
          }
        });
      } else {
        setIsBuffering(false);
        setStreamError('HLS not supported on this browser');
      }
    } else if (videoState.mode === 'direct') {
      const isMatroskaOrAvi = /\.(?:mkv|avi)(?:$|[?#])/i.test(playbackUrl);
      const isProviderDirectUrl = /\/api\/providers\/(?:vod|series-stream)\//i.test(playbackUrl);
      const directNetProfile = computeNetworkAdaptationProfile();
      const isConstrainedMobileLink =
        directNetProfile.tier === 'congested' || directNetProfile.tier === 'saver';
      // Always stream provider VOD (.mkv/.mp4/.avi) through the single-connection micro-fragmented pipe (?remux=1)
      // when on 1-connection Xtream providers or constrained mobile/VPN links so Chrome never stalls downloading
      // multi-megabyte moov headers or opening 2 parallel Range sockets.
      const shouldStartWithRemux =
        isProviderDirectUrl &&
        (isMatroskaOrAvi || isConstrainedMobileLink || targetResumeSec > 3) &&
        !/[?&]remux=1\b/i.test(playbackUrl);
      const initialDirectUrl = shouldStartWithRemux
        ? `${playbackUrl}${playbackUrl.includes('?') ? '&' : '?'}remux=1${
            isConstrainedMobileLink ? '&transcode=1&lite=1' : ''
          }${targetResumeSec > 3 ? `&t=${targetResumeSec}` : ''}`
        : playbackUrl;
      const canUpgradeToRemux =
        isProviderDirectUrl && !/[?&]remux=1\b/i.test(initialDirectUrl);
      let remuxRetryAttempted = shouldStartWithRemux;
      let transcodeRetryAttempted = /[?&]transcode=1\b/i.test(initialDirectUrl);
      let activeDirectSrcUrl = initialDirectUrl;
      let directFailInFlight = false;
      let remuxEndedResumeAttempts = 0;
      const parseRemuxSeekOffset = (url: string): number => {
        const m = url.match(/[?&]t=(\d+)/i);
        const n = m ? Number(m[1]) : 0;
        return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
      };
      const buildRemuxResumeUrl = (url: string, nextSeekSec: number): string => {
        const cleaned = url.replace(/([?&])t=\d+(&?)/i, (_match, sep: string, trail: string) =>
          trail ? sep : ''
        );
        const sep = cleaned.includes('?') ? '&' : '?';
        return `${cleaned}${sep}t=${Math.max(1, Math.floor(nextSeekSec))}`;
      };
      const activeDirectTrackForTrace = videoState.tracks?.[videoState.activeTrackIndex];
      ensureActivePlaybackTrace({
        channelId: videoState.channelId,
        title: videoState.title || 'Player',
        contentType: videoState.isLive ? 'live' : 'vod',
        trigger: 'direct_attach',
        trackCount: videoState.tracks?.length || 1,
        activeTrackIndex: videoState.activeTrackIndex || 0,
        activeTrackLabel: activeDirectTrackForTrace?.label,
        sourceUrl: initialDirectUrl,
        isTvMode,
      });
      markPlaybackTraceEvent('engine_load_start', {
        generation,
        engine: 'direct',
        remux: shouldStartWithRemux,
        transcode: transcodeRetryAttempted,
      });
      const stallMs =
        shouldStartWithRemux && targetResumeSec > 3
          ? 18_000
          : isConstrainedMobileLink
          ? 16_000
          : isMatroskaOrAvi
          ? 13_000
          : isProviderDirectUrl
          ? 9_000
          : 7_000;
      let directStalledTimer: ReturnType<typeof setTimeout> | null = null;
      let zeroWidthCheckTimer: ReturnType<typeof setTimeout> | null = null;

      const clearDirectTimer = () => {
        if (directStalledTimer) {
          clearTimeout(directStalledTimer);
          directStalledTimer = null;
        }
        if (zeroWidthCheckTimer) {
          clearTimeout(zeroWidthCheckTimer);
          zeroWidthCheckTimer = null;
        }
      };

      const directUnavailableMsg = pickLang(lang, {
        es: 'Esta señal directa no responde o usa un formato incompatible. Pulsa Reintentar o elige otro servidor.',
        ca: 'Aquest senyal directe no respon o fa servir un format incompatible. Prem Reintentar o tria un altre servidor.',
        en: 'This direct stream failed to start or uses an unsupported codec. Press Retry or choose another server.',
      });

      let directStallAnchor: number | null = null;
      let directClockAdvanced = false;
      const armDirectStallTimer = (ms: number, stallReason: string) => {
        clearDirectTimer();
        directStallAnchor = null;
        directClockAdvanced = false;
        directStalledTimer = setTimeout(() => {
          directStalledTimer = null;
          if (cancelled || video.seeking || video.ended || pendingSwitch ||
              (stallReason === 'direct_midstream_stall' && video.paused)) return;
          if (video.dataset.riffanUserPaused !== '1' && latestVideoStateRef.current.isPlaying &&
              (video.readyState < 2 || video.videoWidth === 0 || !directClockAdvanced)) {
            void handleDirectFailure(stallReason);
          }
        }, ms);
      };

      const handleDirectFailure = async (reason: string) => {
        if (cancelled || pendingSwitch || directFailInFlight) return;
        directFailInFlight = true;
        const atFailure = video.currentTime;
        const mediaErr = video.error;
        let resolvedFailure = classifyHttpOrMediaFailure({
          mediaErrorCode: mediaErr?.code,
          mediaErrorMessage: mediaErr?.message,
          isCrossOrigin:
            playbackUrl.startsWith('http') &&
            typeof window !== 'undefined' &&
            !playbackUrl.startsWith(window.location.origin),
          detail: reason,
        });

        const isRemuxStream = /[?&]remux=1\b/i.test(activeDirectSrcUrl);
        let probedHttpStatus: number | null = null;
        if (
          !isRemuxStream &&
          !(isProviderDirectUrl && mediaErr) &&
          (playbackUrl.startsWith('http') || playbackUrl.startsWith('/api/'))
        ) {
          const probeCtrl = new AbortController();
          const probeTimer = setTimeout(() => probeCtrl.abort(), 1_800);
          const onEffectAbort = () => probeCtrl.abort();
          effectAbortCtrl.signal.addEventListener('abort', onEffectAbort, { once: true });
          try {
            const probeRes = await fetch(playbackUrl, {
              method: 'GET',
              headers: { Range: 'bytes=0-1' },
              signal: probeCtrl.signal,
            });
            probedHttpStatus = probeRes.status;
            // Some origins ignore Range and send the entire film.
            void probeRes.body?.cancel().catch(() => {});
            const probed = classifyHttpOrMediaFailure({
              httpStatus: probeRes.status,
              acceptRangesHeader: probeRes.headers.get('accept-ranges'),
              isRangeRequest: !isProviderDirectUrl,
              mediaErrorCode: mediaErr?.code,
              mediaErrorMessage: mediaErr?.message,
              isCrossOrigin:
                playbackUrl.startsWith('http') &&
                typeof window !== 'undefined' &&
                !playbackUrl.startsWith(window.location.origin),
              detail: reason,
            });
            resolvedFailure = probed;
          } catch {
            // keep initial classification on opaque/network probe fail
          } finally {
            clearTimeout(probeTimer);
            effectAbortCtrl.signal.removeEventListener('abort', onEffectAbort);
          }
        }
        if (cancelled || pendingSwitch || (!video.error && (video.seeking ||
            video.dataset.riffanUserPaused === '1' || (video.videoWidth > 0 && Math.abs(video.currentTime - atFailure) >= 0.15)))) {
          directFailInFlight = false;
          return;
        }

        const willUpgradeToRemux =
          canUpgradeToRemux &&
          !remuxRetryAttempted &&
          resolvedFailure.kind !== 'signed_url_expired';
        const willEscalateToTranscode =
          !willUpgradeToRemux &&
          shouldEscalateDirectVodToTranscode({
            isProviderDirectUrl,
            isRemuxStream,
            transcodeRetryAttempted,
            failureKind: resolvedFailure.kind,
            videoWidth: video.videoWidth || 0,
            mediaErrorCode: mediaErr?.code,
          });
        markPlaybackTraceError(
          reason,
          {
            ...(probedHttpStatus !== null && probedHttpStatus > 0 ? { status: probedHttpStatus } : {}),
            ...(typeof mediaErr?.code === 'number' && mediaErr.code > 0 ? { code: mediaErr.code } : {}),
            failureReason: resolvedFailure.kind,
            details: `${resolvedFailure.kind}${mediaErr?.message ? `: ${mediaErr.message}` : ''}`.slice(0, 140),
          },
          !willUpgradeToRemux && !willEscalateToTranscode
        );

        if (willUpgradeToRemux) {
          remuxRetryAttempted = true;
          const sep = videoState.url.includes('?') ? '&' : '?';
          const resume = atFailure > 0 ? atFailure : lastKnownVodTimeSec;
          const seekParam = !videoState.isLive && resume > 0 ? `&t=${Math.floor(resume)}` : '';
          activeDirectSrcUrl = `${videoState.url}${sep}remux=1${seekParam}`;
          setStreamError(null);
          setStreamRefreshPhase('recovering');
          setIsBuffering(true);
          directFailInFlight = false;
          armDirectStallTimer(13_000, 'direct_remux_stall');
          try {
            video.src = activeDirectSrcUrl;
            video.load();
            void startPlaybackSafely();
          } catch {
            // ignore
          }
          return;
        }

        if (willEscalateToTranscode) {
          transcodeRetryAttempted = true;
          const sep = videoState.url.includes('?') ? '&' : '?';
          const resume = atFailure > 0 ? atFailure : lastKnownVodTimeSec;
          const seekParam = !videoState.isLive && resume > 0 ? `&t=${Math.floor(resume)}` : '';
          const liteParam = isConstrainedMobileLink ? '&lite=1' : '';
          activeDirectSrcUrl = `${videoState.url}${sep}remux=1&transcode=1${liteParam}${seekParam}`;
          setStreamError(null);
          setStreamRefreshPhase('recovering');
          setIsBuffering(true);
          directFailInFlight = false;
          armDirectStallTimer(16_000, 'direct_transcode_stall');
          try {
            video.src = activeDirectSrcUrl;
            video.load();
            void startPlaybackSafely();
          } catch {
            // ignore
          }
          return;
        }
        const safeUserErrorMsg =
          resolvedFailure.kind === 'range_unsupported'
            ? directUnavailableMsg
            : resolvedFailure.message || directUnavailableMsg;
        if (
          triggerBackupSwitch(resolvedFailure.kind, () => {
            directFailInFlight = false;
            setStreamError(safeUserErrorMsg);
          })
        ) {
          setIsBuffering(true);
          return;
        }
        directFailInFlight = false;
        setStreamRefreshPhase('idle');
        setIsBuffering(false);
        setStreamError(safeUserErrorMsg);
      };

      armDirectStallTimer(stallMs, isMatroskaOrAvi ? 'direct_mkv_stall' : 'direct_mp4_stall');
      const onDirectLoaded = () => {
        // Metadata and canplay are not proof that the media clock advances.
        void startPlaybackSafely();
        // Fast HEVC / 10-bit H.264 escalation: if remux metadata loaded with 0x0 video dimensions,
        // escalate to server H.264 transcoding in 1.2s instead of waiting the full 13-18s stall timeout.
        if (
          isProviderDirectUrl &&
          /[?&]remux=1\b/i.test(activeDirectSrcUrl) &&
          !transcodeRetryAttempted &&
          video.videoWidth === 0
        ) {
          if (zeroWidthCheckTimer) clearTimeout(zeroWidthCheckTimer);
          zeroWidthCheckTimer = setTimeout(() => {
            zeroWidthCheckTimer = null;
            if (!cancelled && !pendingSwitch && video.videoWidth === 0 && !transcodeRetryAttempted) {
              void handleDirectFailure('direct_remux_stall');
            }
          }, 1_200);
        }
      };
      const onDirectWaiting = () => {
        if (cancelled || pendingSwitch || directFailInFlight || directStalledTimer ||
            video.paused || video.seeking || video.ended || !directClockAdvanced) return;
        armDirectStallTimer(stallMs, 'direct_midstream_stall');
      };
      const onDirectProgress = () => {
        if (video.paused || video.seeking || video.readyState < 2 || video.videoWidth === 0) return;
        if (directStallAnchor === null || video.currentTime < directStallAnchor) {
          directStallAnchor = video.currentTime;
          return;
        }
        if (video.currentTime - directStallAnchor < 0.15) return;
        directClockAdvanced = true;
        delete video.dataset.riffanRemuxRecovering;
        if (video.currentTime >= 30) {
          remuxEndedResumeAttempts = 0;
        }
        clearDirectTimer();
        setStreamRefreshPhase('idle');
        setIsBuffering(false);
      };
      const onDirectEnded = () => {
        if (cancelled || pendingSwitch || videoState.isLive || video.dataset.riffanUserPaused === '1') {
          return;
        }
        const isRemuxVod =
          isProviderDirectUrl && /[?&]remux=1\b/i.test(activeDirectSrcUrl);
        if (!isRemuxVod) return;
        const domDur = Number.isFinite(video.duration) ? video.duration : 0;
        const domCur = Number.isFinite(video.currentTime) ? video.currentTime : 0;
        // Empty-moov fragmented MP4 pipes have no total movie duration header, so any
        // mid-stream upstream/FFmpeg EOF looks like a clean "ended" event (e.g. 00:20 / 00:20).
        if (domDur <= 0 || domDur >= 300 || domCur < 1) return;
        video.dataset.riffanRemuxRecovering = '1';
        if (remuxEndedResumeAttempts < 2) {
          remuxEndedResumeAttempts += 1;
          const nextSeekSec = parseRemuxSeekOffset(activeDirectSrcUrl) + Math.floor(domCur);
          activeDirectSrcUrl = buildRemuxResumeUrl(activeDirectSrcUrl, nextSeekSec);
          setStreamError(null);
          setStreamRefreshPhase('recovering');
          setIsBuffering(true);
          armDirectStallTimer(16_000, 'direct_remux_stall');
          try {
            video.src = activeDirectSrcUrl;
            video.load();
            void startPlaybackSafely();
          } catch {
            delete video.dataset.riffanRemuxRecovering;
            void handleDirectFailure('direct_remux_premature_eof');
          }
          return;
        }
        delete video.dataset.riffanRemuxRecovering;
        void handleDirectFailure('direct_remux_premature_eof');
      };
      const onDirectError = () => {
        clearDirectTimer();
        void handleDirectFailure(isMatroskaOrAvi ? 'direct_mkv_error' : 'direct_mp4_error');
      };
      const onDirectReadyAnchor = () => {
        if (video.readyState >= 2 && video.videoWidth > 0 && directStallAnchor === null) {
          directStallAnchor = video.currentTime;
        }
      };
      const onDirectSeeking = () => { if (!directClockAdvanced) directStallAnchor = null; };
      cleanupDirectListeners = () => {
        clearDirectTimer();
        delete video.dataset.riffanRemuxRecovering;
        video.removeEventListener('seeking', onDirectSeeking);
        video.removeEventListener('loadedmetadata', onDirectLoaded);
        video.removeEventListener('loadeddata', onDirectReadyAnchor);
        video.removeEventListener('playing', onDirectReadyAnchor);
        video.removeEventListener('waiting', onDirectWaiting);
        video.removeEventListener('stalled', onDirectWaiting);
        video.removeEventListener('timeupdate', onDirectProgress);
        video.removeEventListener('ended', onDirectEnded);
        video.removeEventListener('error', onDirectError);
      };
      video.addEventListener('loadedmetadata', onDirectLoaded);
      video.addEventListener('loadeddata', onDirectReadyAnchor);
      video.addEventListener('playing', onDirectReadyAnchor);
      video.addEventListener('waiting', onDirectWaiting);
      video.addEventListener('stalled', onDirectWaiting);
      video.addEventListener('timeupdate', onDirectProgress);
      video.addEventListener('seeking', onDirectSeeking);
      video.addEventListener('ended', onDirectEnded);
      video.addEventListener('error', onDirectError);
      video.src = initialDirectUrl;
      try {
        video.load();
      } catch {
        // ignore
      }
      if (latestVideoStateRef.current.isPlaying && video.dataset.riffanUserPaused !== '1') {
        void startPlaybackSafely();
      }
    }

    return () => {
      cancelled = true;
      clearTimeout(switchTimer);
      clearTimeout(waitingTimer);
      continuity.dispose();
      stopObservation();
      video.removeEventListener('loadstart', onSourceLoadStart);
      video.removeEventListener('riffan-corrupt-presentation', onCorruptPresentation);
      if (rvfcId !== null && typeof videoWithRvfc.cancelVideoFrameCallback === 'function') {
        try {
          videoWithRvfc.cancelVideoFrameCallback(rvfcId);
        } catch {
          // ignore
        }
        rvfcId = null;
      }
      video.removeEventListener('waiting', onQoeWaiting);
      video.removeEventListener('loadeddata', onQoePlayingOrData);
      video.removeEventListener('playing', onQoePlayingOrData);
      video.removeEventListener('playing', recordPlaying);
      clearStartupBufferingTimer();
      effectAbortCtrl.abort();
      video.removeEventListener('timeupdate', onVodTimeTrack);
      video.removeEventListener('seeking', onVodSeekingTrack);
      cleanupUnmuteListener?.();
      cleanupDirectListeners?.();
      if (videoWatchdogTimer) clearTimeout(videoWatchdogTimer);
      if (frameHealthInterval) clearInterval(frameHealthInterval);
      if (liveAutoReconnectTimer) clearTimeout(liveAutoReconnectTimer);
      if (networkRetryTimer) clearTimeout(networkRetryTimer);
      if (nativeRetryTimer) clearTimeout(nativeRetryTimer);
      setStreamRefreshPhase('idle');
      if (hlsDvrBufferRef?.current) {
        hlsDvrBufferRef.current.dispose();
        hlsDvrBufferRef.current = null;
      }
      if (hlsRef.current) {
        if (hlsRef.current.bandwidthEstimate > 0) {
          saveAbrBw(hlsRef.current.bandwidthEstimate);
        }
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      setQualityLevels([]);
      setSelectedQuality(-1);
      setAutoActiveHeight(null);
      setHlsAudioTracks([]);
      setSelectedHlsAudioTrack(-1);
      setActiveHudMenu(null);
      releaseDecoderSlot();
    };
  }, [videoState.mode, videoState.url]);

  // React dynamically to Live DVR (10 min) & Ultra Low Latency toggles without restarting playback
  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls || !videoState.isLive) return;
    const isDvbLiveUrl = /\/api\/(?:dvb-live|belix\/stream)\//i.test(videoState.url || '');
    const useLowLatency = Boolean(!liveDvrEnabled && ultraLowLatencyEnabled);
    // Keep the separate segment recorder opt-in. Ordinary live playback uses
    // HLS/MSE buffering only, without recording or copying every fragment.
    if (hlsDvrBufferRef) {
      if (!liveDvrEnabled && hlsDvrBufferRef.current) {
        hlsDvrBufferRef.current.dispose();
        hlsDvrBufferRef.current = null;
      } else if (liveDvrEnabled && !hlsDvrBufferRef.current) {
        const dvr = new HlsSegmentDvrBuffer(videoState.url || '', 600);
        dvr.attachToHls(hls);
        hlsDvrBufferRef.current = dvr;
      }
    }
    try {
      hls.config.backBufferLength = liveDvrEnabled ? 600 : 30;
      hls.config.lowLatencyMode = useLowLatency && !isDvbLiveUrl;
      hls.config.liveSyncDurationCount = useLowLatency ? 2 : isDvbLiveUrl ? 3 : 4;
      hls.config.liveMaxLatencyDurationCount = liveDvrEnabled
        ? Infinity
        : useLowLatency ? 5 : 12;
      hls.config.maxLiveSyncPlaybackRate = 1;
    } catch {
      // ignore read-only config edge cases
    }
  }, [liveDvrEnabled, ultraLowLatencyEnabled, videoState.isLive, videoState.url, hlsRef]);

  // Apply local playback speed without re-running remote seek drift sync
  useEffect(() => {
    const video = videoRef.current;
    if (!video || (videoState.mode !== 'hls' && videoState.mode !== 'direct')) return;
    const nextRate = playbackSpeed || 1;
    if (Math.abs((video.playbackRate || 1) - nextRate) > 0.005) {
      try {
        video.playbackRate = nextRate;
      } catch {
        // ignore
      }
    }
  }, [playbackSpeed, videoState.mode, videoRef]);

  // Apply manual sync offset delta relative to current position instead of resetting to stale videoState.currentTime
  useEffect(() => {
    const deltaMs = syncOffsetMs - prevSyncOffsetMsRef.current;
    prevSyncOffsetMsRef.current = syncOffsetMs;
    if (deltaMs === 0) return;
    const video = videoRef.current;
    if (!video || videoState.isLive || (videoState.mode !== 'hls' && videoState.mode !== 'direct')) {
      return;
    }
    if (video.readyState >= 1) {
      try {
        video.currentTime = Math.max(0, (video.currentTime || 0) + deltaMs / 1000);
      } catch {
        // ignore
      }
    }
  }, [syncOffsetMs, videoState.isLive, videoState.mode, videoRef]);

  // Synchronize remote Play / Pause / Smooth Clock-Offset Drift Compensation
  useEffect(() => {
    if (videoState.mode !== 'hls' && videoState.mode !== 'direct') return;
    const video = videoRef.current;
    if (!video || !videoState.url) return;

    const eventKey = `${videoState.url}|${videoState.isPlaying ? 1 : 0}|${videoState.currentTime}|${videoState.lastUpdated}`;
    const isNewSyncEvent = lastSyncedEventKeyRef.current !== eventKey;
    lastSyncedEventKeyRef.current = eventKey;
    if (!isNewSyncEvent) return;

    isApplyingRemoteRef.current = true;
    if (smoothDriftTimerRef.current) {
      clearTimeout(smoothDriftTimerRef.current);
      smoothDriftTimerRef.current = null;
    }

    const baseRate = playbackSpeedRef.current || 1;

    const activeSrcForSync = String(video.currentSrc || video.src || '');
    const isRemuxedSeekStream =
      /[?&]remux=1\b/i.test(activeSrcForSync) && /[?&]t=\d+/i.test(activeSrcForSync);

    if (!videoState.isLive && !isRemuxedSeekStream && Number.isFinite(videoState.currentTime) && video.readyState >= 1) {
      const now = Date.now();
      const rawElapsedSec =
        videoState.isPlaying && Number.isFinite(videoState.lastUpdated) && videoState.lastUpdated > 0
          ? Math.max(0, (now - videoState.lastUpdated) / 1000)
          : 0;
      const elapsedSec = rawElapsedSec < 12 * 3600 ? rawElapsedSec * baseRate : 0;
      const expectedTime = videoState.currentTime + elapsedSec + prevSyncOffsetMsRef.current / 1000;
      const signedDrift = expectedTime - (video.currentTime || 0); // >0 means local client is behind
      const absDrift = Math.abs(signedDrift);

      if (absDrift > 3.8) {
        // Hard seek only when significant drift exceeds 3.8s
        try {
          video.playbackRate = baseRate;
          video.currentTime = Math.max(0, expectedTime);
        } catch {
          // ignore
        }
      } else if (videoState.isPlaying && absDrift >= 0.25 && absDrift <= 3.8) {
        // Gentle micro-adjustment without triggering MSE pipeline stalls or audio pops
        const nudgeFactor = signedDrift > 0 ? (absDrift > 2.0 ? 1.03 : 1.015) : (absDrift > 2.0 ? 0.97 : 0.985);
        const nudgeRate = Math.max(0.92, Math.min(1.08, baseRate * nudgeFactor));
        try {
          video.playbackRate = nudgeRate;
          smoothDriftTimerRef.current = setTimeout(() => {
            if (videoRef.current) {
              videoRef.current.playbackRate = playbackSpeedRef.current || 1;
            }
          }, 2400);
        } catch {
          // ignore
        }
      } else if (Math.abs((video.playbackRate || 1) - baseRate) > 0.005) {
        try {
          video.playbackRate = baseRate;
        } catch {
          // ignore
        }
      }
    }

    if (videoState.isPlaying && video.paused) {
      delete video.dataset.riffanUserPaused;
      if (video.dataset.riffanVodPrebuffering !== '1') {
        video.play().catch(() => {
          video.muted = true;
          setIsMuted(true);
          video.play().catch(() => {});
        });
        setLocalPlaying(true);
      }
    } else if (!videoState.isPlaying && !video.paused) {
      video.dataset.riffanUserPaused = '1';
      video.pause();
      setLocalPlaying(false);
    }

    const timer = setTimeout(() => {
      isApplyingRemoteRef.current = false;
    }, 350);

    return () => {
      clearTimeout(timer);
      if (smoothDriftTimerRef.current) {
        clearTimeout(smoothDriftTimerRef.current);
        smoothDriftTimerRef.current = null;
      }
    };
  }, [
    videoState.isPlaying,
    videoState.currentTime,
    videoState.lastUpdated,
    videoState.mode,
    videoState.url,
    videoState.isLive,
    isApplyingRemoteRef,
    setIsMuted,
    setLocalPlaying,
    smoothDriftTimerRef,
    videoRef,
  ]);
}
