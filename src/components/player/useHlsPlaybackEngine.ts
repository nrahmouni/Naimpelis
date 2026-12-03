import { useEffect, useRef, type MutableRefObject } from 'react';
import Hls from 'hls.js';
import { pickLang } from '../../utils/i18n';
import { isAppleSafariEngine } from '../../utils/appleSafari';
import { computeNetworkAdaptationProfile } from '../../utils/networkAdaptation';
import type { AppLanguage, VideoState } from '../../types';
import { formatTimecode, type StreamRefreshPhase } from './playerTypes';
import { useAppStore } from '../../store/useAppStore';
import {
  createLivePlaybackHealthMonitor,
  createVodPlaybackHealthMonitor,
  isAndroidChromeBrowser,
} from './hlsHealthWatchdog';
import { HlsSegmentDvrBuffer } from '../../utils/hlsSegmentDvrBuffer';
import { saveTvGoodTrackIndex } from '../../utils/tvTrackPreferences';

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

  const lastSyncedEventKeyRef = useRef<string>('');
  const prevSyncOffsetMsRef = useRef<number>(syncOffsetMs);
  const playbackSpeedRef = useRef<number>(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;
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

    setStreamError(null);
    setQualityLevels([]);
    setSelectedQuality(-1);

    if (videoState.mode !== 'hls' && videoState.mode !== 'direct') {
      video.removeAttribute('src');
      video.load();
      return;
    }

    if (!videoState.url) {
      video.removeAttribute('src');
      video.load();
      return;
    }

    let cancelled = false;
    let videoWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
    let frameHealthInterval: ReturnType<typeof setInterval> | null = null;
    let liveAutoReconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let cleanupUnmuteListener: (() => void) | null = null;
    let didTriggerBackupSwitch = false;
    let lastBackupSwitchAt = 0;
    let manifestHasAudioCodec = false;
    let liveAudioGuardTriggered = false;
    const isAndroidChrome = isAndroidChromeBrowser();
    const liveHealthMonitor = createLivePlaybackHealthMonitor();
    const vodHealthMonitor = createVodPlaybackHealthMonitor();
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
      try {
        void fetch('/api/metrics/qoe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceUrl: target,
            startupMs: 0,
            stallFailoverUsed: true,
            failed: true,
            requestId: reason.slice(0, 64),
          }),
          keepalive: true,
        }).catch(() => {});
      } catch {
        // ignore
      }
    };

    const triggerBackupSwitch = (reason: string, onExhausted?: () => void) => {
      const now = Date.now();
      const isBlackScreen = !video || video.videoWidth === 0 || (video.currentTime || 0) < 0.1;
      const minCooldown = isBlackScreen ? 1_500 : 3_500;
      if (cancelled || (didTriggerBackupSwitch && now - lastBackupSwitchAt < minCooldown)) {
        return false;
      }
      if (onAutoSwitchBackupTrack && (videoState.tracks?.length || 0) > 1) {
        didTriggerBackupSwitch = true;
        lastBackupSwitchAt = now;
        setStreamRefreshPhase('switching');
        setIsBuffering(true);
        const liveOrCurrentSec = videoState.isLive
          ? 0
          : Math.max(targetResumeSec, Math.floor(video.currentTime || 0));
        const res = onAutoSwitchBackupTrack(reason, liveOrCurrentSec);
        if (res && typeof (res as Promise<boolean>).then === 'function') {
          void (res as Promise<boolean>)
            .then((switched) => {
              if (!cancelled && switched === false) {
                setIsBuffering(false);
                setStreamRefreshPhase('idle');
                onExhausted?.();
              }
            })
            .catch(() => {
              if (!cancelled) {
                setIsBuffering(false);
                setStreamRefreshPhase('idle');
                onExhausted?.();
              }
            });
        } else if (res === false) {
          setIsBuffering(false);
          setStreamRefreshPhase('idle');
          onExhausted?.();
          return false;
        }
        return true;
      }
      if (videoState.backupStreamUrl && videoState.backupStreamUrl !== videoState.url) {
        didTriggerBackupSwitch = true;
        lastBackupSwitchAt = now;
        setStreamRefreshPhase('switching');
        setIsBuffering(true);
        if (hlsRef.current) {
          try {
            hlsRef.current.loadSource(videoState.backupStreamUrl);
            hlsRef.current.startLoad(-1);
            video.play().catch(() => {});
            return true;
          } catch {
            // fallback to direct src below
          }
        }
        try {
          video.src = videoState.backupStreamUrl;
          video.play().catch(() => {});
          return true;
        } catch {
          // exhausted
        }
      }
      return false;
    };
    streamLoadStartRef.current = Date.now();
    rebufferCountRef.current = 0;
    qoeStartupSentForUrlRef.current = '';
    setStreamRefreshPhase('idle');
    setIsBuffering(true);

    const startPlaybackSafely = async () => {
      if (!video || cancelled) return;
      if (targetResumeSec > 3) {
        try {
          if (Math.abs((video.currentTime || 0) - targetResumeSec) > 2) {
            video.currentTime = targetResumeSec;
          }
          showTransientToast(
            `${pickLang(lang, {
              es: 'Reanudando en',
              ca: 'Reprenent a',
              en: 'Resuming at',
            })} ${formatTimecode(targetResumeSec)}`
          );
        } catch {
          // ignore
        }
      }
      if (!videoState.isPlaying) {
        video.pause();
        setLocalPlaying(false);
        return;
      }

      try {
        video.muted = Boolean(isCastingToTv || userMuted);
        await video.play();
        if (cancelled) {
          video.pause();
          return;
        }
        setIsMuted(video.muted);
        if (!video.muted) {
          onClearAutoplayBlockedMute?.();
        }
        setLocalPlaying(true);
        scheduleHideControls();
      } catch {
        if (cancelled) return;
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
          setLocalPlaying(true);
          scheduleHideControls();
        } catch {
          setLocalPlaying(false);
        }
      }
    };

    const attachHlsJs = () => {
      if (!Hls.isSupported() || cancelled) return false;
      const isDvbLiveUrl = /\/api\/(?:dvb-live|belix\/stream)\//i.test(videoState.url);
      const isSmartTvUa =
        typeof navigator !== 'undefined' &&
        /Tizen|SMART-TV|Web0S|webOS|BRAVIA|VIDAA|NetCast|AFT[A-Z]|GoogleTV|Android TV/i.test(
          navigator.userAgent || ''
        );
      const isTvClient = isTvMode || isSmartTvUa;
      const netProfile = computeNetworkAdaptationProfile();
      const savedAbr = readSavedAbrBw();
      const adaptiveAbrEstimate =
        netProfile.tier === 'saver' || netProfile.tier === 'congested'
          ? Math.min(savedAbr, netProfile.defaultAbrEstimate)
          : savedAbr;
      const useLowLatency = Boolean(videoState.isLive && !liveDvrNow && ultraLowNow);
      const tvMaxBuf =
        videoState.isLive && liveDvrNow
          ? Math.max(30, netProfile.maxBufferLength)
          : isTvClient
          ? Math.min(netProfile.maxBufferLength, 12)
          : videoState.isLive && liveDvrNow
          ? Math.max(45, netProfile.maxBufferLength)
          : netProfile.maxBufferLength;
      const tvMaxMaxBuf = isTvClient
        ? Math.min(netProfile.maxMaxBufferLength, 24)
        : netProfile.maxMaxBufferLength;
      const hls = new Hls({
        enableWorker: !isTvClient,
        lowLatencyMode: useLowLatency && !isDvbLiveUrl,
        startFragPrefetch: isTvClient ? true : netProfile.allowPrefetch,
        capLevelToPlayerSize: netProfile.capLevelToPlayerSize,
        startPosition: targetResumeSec > 3 ? targetResumeSec : -1,
        liveSyncDurationCount: videoState.isLive ? (isTvClient || useLowLatency ? 2 : 3) : 3,
        liveMaxLatencyDurationCount:
          videoState.isLive && liveDvrNow
            ? Infinity
            : useLowLatency
            ? isDvbLiveUrl
              ? 5
              : 4
            : isTvClient
            ? 7
            : 8,
        maxLiveSyncPlaybackRate: liveDvrNow ? 1.0 : useLowLatency ? 1.12 : 1.05,
        backBufferLength: videoState.isLive && liveDvrNow ? 600 : netProfile.tier === 'saver' ? 15 : 30,
        maxBufferLength: tvMaxBuf,
        maxMaxBufferLength: tvMaxMaxBuf,
        ...(videoState.isLive && liveDvrNow ? { maxBufferSize: 165 * 1000 * 1000 } : {}),
        maxBufferHole: 0.5,
        maxFragLookUpTolerance: 0.3,
        highBufferWatchdogPeriod: 2,
        nudgeOffset: 0.1,
        nudgeMaxRetry: 10,
        stretchShortVideoTrack: !videoState.isLive,
        maxAudioFramesDrift: videoState.isLive ? 3 : 4,
        abrEwmaDefaultEstimate: adaptiveAbrEstimate,
        manifestLoadingTimeOut: isDvbLiveUrl ? 9000 : 12000,
        manifestLoadingMaxRetry: isDvbLiveUrl ? 4 : 6,
        manifestLoadingRetryDelay: 200,
        levelLoadingTimeOut: 11000,
        levelLoadingMaxRetry: 5,
        levelLoadingRetryDelay: 200,
        fragLoadingTimeOut: 15000,
        fragLoadingMaxRetry: 6,
        fragLoadingRetryDelay: 250,
      });
      hlsRef.current = hls;

      if (videoState.isLive && hlsDvrBufferRef) {
        if (hlsDvrBufferRef.current) {
          hlsDvrBufferRef.current.dispose();
        }
        const dvrBuf = new HlsSegmentDvrBuffer(videoState.url, 600);
        dvrBuf.attachToHls(hls);
        hlsDvrBufferRef.current = dvrBuf;
      }

      hls.loadSource(videoState.url);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        clearBufferingIndicator();
        manifestHasAudioCodec =
          (data.levels || []).some((lvl) =>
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
          name: tr.name || tr.lang || `Audio ${idx + 1}`,
          lang: (tr.lang || '').toUpperCase(),
          default: Boolean(tr.default),
        }));
        setHlsAudioTracks(initialAudio);
        setSelectedHlsAudioTrack(typeof hls.audioTrack === 'number' ? hls.audioTrack : 0);

        startPlaybackSafely();

        // Watchdog: detect green/flat corrupt H.264 frames or audio-only videoWidth===0 hangs
        // after initial buffering has settled so slow-starting HD feeds are never falsely abandoned.
        if (videoWatchdogTimer) clearTimeout(videoWatchdogTimer);
        videoWatchdogTimer = setTimeout(() => {
          if (cancelled || !video) return;
          if (!video.paused && video.readyState >= 2 && video.currentTime > 1.5 && video.videoWidth === 0) {
            if (triggerBackupSwitch('black_screen_video_width_zero')) {
              return;
            }
            try {
              hls.recoverMediaError();
            } catch {
              // ignore
            }
          }
        }, 5500);

        if (videoState.isLive) {
          if (frameHealthInterval) clearInterval(frameHealthInterval);
          liveHealthMonitor.reset();
          let consecutiveZeroAudioTicks = 0;
          frameHealthInterval = setInterval(() => {
            if (cancelled || !video || video.paused || hlsRef.current !== hls) return;
            const mediaAudioInfo = video as HTMLVideoElement & {
              webkitAudioDecodedByteCount?: number;
            };
            const hasExplicitZeroWebkitAudio =
              typeof mediaAudioInfo.webkitAudioDecodedByteCount === 'number' &&
              mediaAudioInfo.webkitAudioDecodedByteCount === 0;
            if (
              !liveAudioGuardTriggered &&
              !video.muted &&
              !userMuted &&
              video.currentTime > 8 &&
              video.readyState >= 3 &&
              hls.audioTracks.length === 0 &&
              !manifestHasAudioCodec &&
              hasExplicitZeroWebkitAudio
            ) {
              consecutiveZeroAudioTicks += 1;
              if (consecutiveZeroAudioTicks >= 2) {
                liveAudioGuardTriggered = true;
                reportQoeLiveFailover('live_no_audio_decoded');
                if (triggerBackupSwitch('live_no_audio_decoded')) {
                  return;
                }
              }
            } else {
              consecutiveZeroAudioTicks = 0;
            }
            const res = liveHealthMonitor.check(video, Date.now());
            if (res.isStalled) {
              setIsBuffering(true);
            }
            if (res.action === 'recover_signal') {
              setStreamRefreshPhase('recovering');
              setIsBuffering(true);
              try {
                // Jump real gap >= 80ms if buffered ahead, otherwise gently pull edge only if buffer ran dry
                let nudged = false;
                let bufferedAhead = 0;
                for (let i = 0; i < video.buffered.length; i++) {
                  const bStart = video.buffered.start(i);
                  const bEnd = video.buffered.end(i);
                  if (video.currentTime >= bStart && video.currentTime <= bEnd) {
                    bufferedAhead = Math.max(bufferedAhead, bEnd - video.currentTime);
                  }
                  if (bStart > video.currentTime + 0.08 && bStart - video.currentTime <= 4 && bEnd - bStart >= 0.3) {
                    video.currentTime = bStart + 0.05;
                    video.play().catch(() => {});
                    nudged = true;
                    break;
                  }
                }
                if (!nudged && bufferedAhead < 1.5) {
                  hls.startLoad(-1);
                }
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
              const isBlackScreen = video.videoWidth === 0 || (video.currentTime || 0) < 0.1;
              if (isBlackScreen && (videoState.tracks?.length || 0) > 1) {
                reportQoeLiveFailover('live_black_screen_soft_reconnect');
                if (triggerBackupSwitch('live_black_screen_soft_reconnect')) {
                  return;
                }
              }
              setStreamRefreshPhase('reconnecting');
              setIsBuffering(true);
              try {
                hls.stopLoad();
                hls.loadSource(videoState.url);
                hls.startLoad(-1);
                video.play().catch(() => {});
              } catch {
                // ignore
              }
            } else if (res.action === 'switch_backup') {
              reportQoeLiveFailover(res.reason || 'live_corruption');
              const switched = triggerBackupSwitch(res.reason || 'live_corruption');
              if (!switched) {
                // Single-track live stream: softly reconnect instead of dying
                setStreamRefreshPhase('reconnecting');
                setIsBuffering(true);
                try {
                  hls.stopLoad();
                  hls.loadSource(videoState.url);
                  hls.startLoad(-1);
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
          if (frameHealthInterval) clearInterval(frameHealthInterval);
          vodHealthMonitor.reset();
          frameHealthInterval = setInterval(() => {
            if (cancelled || !video || video.paused || hlsRef.current !== hls) return;
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            if (vodHealthMonitor.checkDroppedFrames(video)) {
              reportQoeLiveFailover('vod_dropped_frames');
              triggerBackupSwitch('vod_dropped_frames');
            }
          }, 10_000);

          const onVisibilityVodReset = () => {
            if (document.visibilityState === 'visible') {
              vodHealthMonitor.reset();
            }
          };
          document.addEventListener('visibilitychange', onVisibilityVodReset);
          const prevCleanups = cleanupDirectListeners;
          cleanupDirectListeners = () => {
            document.removeEventListener('visibilitychange', onVisibilityVodReset);
            prevCleanups?.();
          };
        }
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
        const lvl = hls.levels?.[data.level];
        if (lvl?.height) {
          setAutoActiveHeight(lvl.height);
        }
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_evt, data) => {
        const mapped = (data.audioTracks || []).map((tr, idx) => ({
          id: typeof tr.id === 'number' ? tr.id : idx,
          name: tr.name || tr.lang || `Audio ${idx + 1}`,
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
      let parsingBurstErrors = 0;
      let liveNetworkStallBurst = 0;
      let lastNonFatalRecoverAt = 0;

      hls.on(Hls.Events.FRAG_BUFFERED, () => {
        networkRecoveries = 0;
        parsingBurstErrors = 0;
        liveNetworkStallBurst = 0;
        setStreamError(null);
        clearBufferingIndicator();
        if (hls.bandwidthEstimate > 0) {
          saveAbrBw(hls.bandwidthEstimate);
        }
        if (isTvClient && videoState.isLive && videoState.title && videoState.activeTrackIndex >= 0) {
          saveTvGoodTrackIndex(videoState.title, videoState.activeTrackIndex);
        }
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (!data.fatal) {
          if (
            videoState.isLive &&
            (data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR ||
              data.details === Hls.ErrorDetails.FRAG_LOAD_ERROR ||
              data.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT ||
              data.details === Hls.ErrorDetails.LEVEL_LOAD_ERROR ||
              data.details === Hls.ErrorDetails.LEVEL_LOAD_TIMEOUT ||
              data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR)
          ) {
            const isActuallyStarving =
              data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR || video.readyState < 3;
            if (!isActuallyStarving) {
              // Healthy playback from existing buffer: retry segment silently without interrupting
              try {
                hls.startLoad(-1);
              } catch {
                // ignore
              }
              return;
            }
            liveNetworkStallBurst += 1;
            setStreamRefreshPhase(liveNetworkStallBurst >= 2 ? 'reconnecting' : 'recovering');
            setIsBuffering(true);
            const isZeroFrame = video.videoWidth === 0 || (video.currentTime || 0) < 0.1;
            const threshold = isZeroFrame ? 2 : 4;
            if (liveNetworkStallBurst >= threshold && Date.now() - lastNonFatalRecoverAt > 2_500) {
              lastNonFatalRecoverAt = Date.now();
              if (!triggerBackupSwitch(`live_${data.details}`)) {
                try {
                  hls.startLoad(-1);
                } catch {
                  // ignore
                }
              }
            }
            return;
          }
          if (
            !videoState.isLive &&
            (data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR ||
              data.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT)
          ) {
            if (vodHealthMonitor.recordBufferStall(Date.now()) && (videoState.tracks?.length || 0) > 1) {
              reportQoeLiveFailover(`vod_${data.details}`);
              if (triggerBackupSwitch(`vod_${data.details}`)) {
                return;
              }
            }
          }
          if (
            data.type === Hls.ErrorTypes.MEDIA_ERROR &&
            (data.details === Hls.ErrorDetails.FRAG_PARSING_ERROR ||
              data.details === Hls.ErrorDetails.BUFFER_APPEND_ERROR)
          ) {
            parsingBurstErrors += 1;
            const threshold = isAndroidChrome ? 3 : 5;
            if (parsingBurstErrors === 2 && Date.now() - lastNonFatalRecoverAt > 15_000) {
              lastNonFatalRecoverAt = Date.now();
              setStreamRefreshPhase('recovering');
              try {
                hls.recoverMediaError();
              } catch {
                // ignore
              }
            } else if (parsingBurstErrors >= threshold) {
              triggerBackupSwitch(`hls_${data.details}`);
            }
          }
          return;
        }
        const uaErr = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
        const isRealAppleHls =
          Boolean(video.canPlayType('application/vnd.apple.mpegurl')) &&
          /iPhone|iPad|iPod|Macintosh|AppleTV/i.test(uaErr) &&
          !/Chrome|CriOS|FxiOS|EdgiOS|Android/i.test(uaErr);
        const maxMediaRecoveries = isAndroidChrome ? 1 : 3;

        const maxNetRecoveries = videoState.isLive ? (video.videoWidth === 0 ? 1 : 2) : 5;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRecoveries < maxNetRecoveries) {
          networkRecoveries += 1;
          setStreamRefreshPhase(networkRecoveries >= 2 ? 'reconnecting' : 'recovering');
          setIsBuffering(true);
          setTimeout(() => {
            if (!cancelled && hlsRef.current === hls) {
              hls.startLoad(-1);
            }
          }, 800);
        } else if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          if (videoState.isLive && triggerBackupSwitch('live_fatal_network_error')) {
            return;
          }
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveries < maxMediaRecoveries) {
          mediaRecoveries += 1;
          setStreamRefreshPhase('recovering');
          setIsBuffering(true);
          hls.recoverMediaError();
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
          video.src = videoState.url;
          video.addEventListener(
            'loadedmetadata',
            () => {
              clearBufferingIndicator();
              if (preservedTimeSec > 3) {
                try {
                  video.currentTime = preservedTimeSec;
                } catch {
                  // ignore
                }
              }
              if (videoState.isPlaying) {
                video.play().catch(() => {
                  video.muted = true;
                  setIsMuted(true);
                  video.play().catch(() => {});
                });
                setLocalPlaying(true);
              }
            },
            { once: true }
          );
        } else if (videoState.isLive) {
          // Keep live match alive even on single-track network drops: auto-reconnect softly instead of halting
          setStreamError(null);
          setStreamRefreshPhase('reconnecting');
          setIsBuffering(true);
          if (liveAutoReconnectTimer) clearTimeout(liveAutoReconnectTimer);
          liveAutoReconnectTimer = setTimeout(() => {
            if (cancelled || hlsRef.current !== hls) return;
            networkRecoveries = 0;
            mediaRecoveries = 0;
            try {
              hls.stopLoad();
              hls.loadSource(videoState.url);
              hls.startLoad(-1);
              video.play().catch(() => {});
            } catch {
              // ignore
            }
          }, 2800);
        } else {
          if (!video.paused && video.readyState >= 3) return;
          clearBufferingIndicator();
          setStreamError(
            pickLang(lang, {
              es: 'Esta señal no responde ahora mismo. Pulsa Reintentar o elige tú otra señal debajo del reproductor.',
              ca: 'Aquest senyal no respon ara mateix. Prem Reintentar o tria un altre senyal sota el reproductor.',
              en: 'This stream is not responding right now. Press Retry or choose another signal below.',
            })
          );
        }
      });
      return true;
    };

    let cleanupDirectListeners: (() => void) | null = null;
    if (videoState.mode === 'hls') {
      // On iOS / iPadOS / macOS Safari & iOS WebKit browsers, prefer Native Apple HLS first so AirPlay 2
      // always sends full 1080p Video + Audio to TV and live streams run on native AVFoundation.
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
      const touchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
      const canPlayNativeHls = Boolean(video.canPlayType('application/vnd.apple.mpegurl'));
      const isAppleSafariOrIos =
        canPlayNativeHls && (isAppleSafariEngine(ua, touchPoints) || !Hls.isSupported());
      const isSmartTvBrowser =
        isTvMode ||
        /Tizen|SamsungBrowser.*TV|SMART-TV|Web0S|webOS|NetCast|VIDAA|GoogleTV|Android TV|BRAVIA/i.test(
          ua
        );
      const isNativeFirstTvHls =
        canPlayNativeHls &&
        isSmartTvBrowser &&
        (/\/api\/(?:iptv\/live|dvb-live|belix\/stream)\//i.test(videoState.url) ||
          /[?&]abs=1\b/i.test(videoState.url) ||
          /^https:\/\/([^/]*\.)?(rtvelivestream\.rtve\.es|3catdirectes\.cat|eitb\.eus)\//i.test(
            videoState.url
          ));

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
            if (video.paused || video.readyState < 1) {
              nativeFrozenSince = 0;
              nativeLastTime = video.currentTime;
              return;
            }
            const cur = video.currentTime;
            if (Math.abs(cur - nativeLastTime) < 0.05) {
              if (!nativeFrozenSince) nativeFrozenSince = Date.now();
              const frozenMs = Date.now() - nativeFrozenSince;
              if (frozenMs > 7_500 && nativeRetryCount < 1) {
                nativeRetryCount += 1;
                nativeFrozenSince = Date.now();
                setStreamRefreshPhase('reconnecting');
                setIsBuffering(true);
                try {
                  video.src = videoState.url;
                  video.load();
                  startPlaybackSafely();
                } catch {
                  // ignore
                }
              } else if (frozenMs > 15_000) {
                stopNativeMonitor();
                if (!triggerBackupSwitch('native_hls_frozen_stall')) {
                  setStreamRefreshPhase('reconnecting');
                  setIsBuffering(true);
                  video.src = videoState.url;
                  video.load();
                  startPlaybackSafely();
                }
              }
            } else {
              nativeLastTime = cur;
              nativeFrozenSince = 0;
            }
          }, 4000);
        };

        const onNativeLoaded = () => {
          if (cancelled) return;
          nativeLoaded = true;
          if (nativeStartupFallbackTimer) {
            clearTimeout(nativeStartupFallbackTimer);
            nativeStartupFallbackTimer = null;
          }
          clearBufferingIndicator();
          startPlaybackSafely();
          armNativeLiveMonitor();
        };

        const onNativePlaying = () => {
          if (cancelled) return;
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

        const onNativeError = () => {
          if (cancelled) return;
          stopNativeMonitor();
          if (!attachHlsJs()) {
            if (videoState.isLive && nativeRetryCount < 1) {
              nativeRetryCount += 1;
              setStreamRefreshPhase('reconnecting');
              setIsBuffering(true);
              setTimeout(() => {
                if (cancelled) return;
                video.src = videoState.url;
                video.load();
                startPlaybackSafely();
              }, 1200);
              return;
            }
            if (!triggerBackupSwitch('native_hls_error')) {
              clearBufferingIndicator();
              setStreamError(
                pickLang(lang, {
                  es: 'Esta señal no responde ahora mismo en tu pantalla. Pulsa Reintentar o elige otro servidor.',
                  ca: 'Aquest senyal no respon ara mateix a la teva pantalla. Prem Reintentar o tria un altre servidor.',
                  en: 'This stream is not responding right now. Press Retry or select another signal.',
                })
              );
            }
          }
        };

        if (isNativeFirstTvHls && Hls.isSupported()) {
          nativeStartupFallbackTimer = setTimeout(() => {
            if (cancelled || nativeLoaded || video.readyState >= 2) return;
            cleanupDirectListeners?.();
            video.removeAttribute('src');
            video.load();
            if (!attachHlsJs()) {
              triggerBackupSwitch('native_tv_hls_timeout');
            }
          }, 6500);
        }

        video.src = videoState.url;
        video.addEventListener('loadedmetadata', onNativeLoaded);
        video.addEventListener('playing', onNativePlaying);
        video.addEventListener('error', onNativeError);

        cleanupDirectListeners = () => {
          stopNativeMonitor();
          video.removeEventListener('loadedmetadata', onNativeLoaded);
          video.removeEventListener('playing', onNativePlaying);
          video.removeEventListener('error', onNativeError);
        };
      };

      if (isAppleSafariOrIos || isNativeFirstTvHls || (isCastingToTv && canPlayNativeHls)) {
        attachNativeAppleHls();
      } else if (!attachHlsJs()) {
        if (canPlayNativeHls) {
          attachNativeAppleHls();
        } else {
          setIsBuffering(false);
          setStreamError('HLS not supported on this browser');
        }
      }
    } else if (videoState.mode === 'direct') {
      const isMatroskaOrAvi = /\.(?:mkv|avi)(?:$|[?#])/i.test(videoState.url);
      const isProviderDirectUrl = /\/api\/providers\/(?:vod|series-stream)\//i.test(videoState.url);
      const canUpgradeToRemux =
        isProviderDirectUrl && !/[?&]remux=1\b/i.test(videoState.url);
      let remuxRetryAttempted = false;
      const stallMs = isMatroskaOrAvi ? 10_500 : isProviderDirectUrl ? 10_000 : 8_500;
      let directStalledTimer: ReturnType<typeof setTimeout> | null = null;

      const clearDirectTimer = () => {
        if (directStalledTimer) {
          clearTimeout(directStalledTimer);
          directStalledTimer = null;
        }
      };

      const directUnavailableMsg = pickLang(lang, {
        es: 'Esta señal directa no responde o usa un formato incompatible. Pulsa Reintentar o elige otro servidor.',
        ca: 'Aquest senyal directe no respon o fa servir un format incompatible. Prem Reintentar o tria un altre servidor.',
        en: 'This direct stream failed to start or uses an unsupported codec. Press Retry or choose another server.',
      });

      const armDirectStallTimer = (ms: number, stallReason: string) => {
        clearDirectTimer();
        directStalledTimer = setTimeout(() => {
          if (cancelled) return;
          if (video.readyState < 2 && video.currentTime <= 0.1) {
            handleDirectFailure(stallReason);
          }
        }, ms);
      };

      const handleDirectFailure = (reason: string) => {
        if (cancelled) return;
        if (canUpgradeToRemux && !remuxRetryAttempted) {
          remuxRetryAttempted = true;
          const sep = videoState.url.includes('?') ? '&' : '?';
          const seekParam = targetResumeSec > 3 ? `&t=${targetResumeSec}` : '';
          setStreamError(null);
          setStreamRefreshPhase('recovering');
          setIsBuffering(true);
          armDirectStallTimer(11_500, 'direct_remux_stall');
          try {
            video.src = `${videoState.url}${sep}remux=1${seekParam}`;
            video.load();
            video.play().catch(() => {});
          } catch {
            // ignore
          }
          return;
        }
        if (
          triggerBackupSwitch(reason, () => {
            setStreamError(directUnavailableMsg);
          })
        ) {
          setIsBuffering(true);
          return;
        }
        setStreamRefreshPhase('idle');
        setIsBuffering(false);
        setStreamError(directUnavailableMsg);
      };

      armDirectStallTimer(stallMs, isMatroskaOrAvi ? 'direct_mkv_stall' : 'direct_mp4_stall');
      const onDirectLoaded = () => {
        clearDirectTimer();
        setStreamRefreshPhase('idle');
        setIsBuffering(false);
        startPlaybackSafely();
      };
      const onDirectPlaying = () => {
        clearDirectTimer();
        setStreamRefreshPhase('idle');
        setIsBuffering(false);
      };
      const onDirectError = () => {
        clearDirectTimer();
        handleDirectFailure(isMatroskaOrAvi ? 'direct_mkv_error' : 'direct_mp4_error');
      };
      cleanupDirectListeners = () => {
        clearDirectTimer();
        video.removeEventListener('loadedmetadata', onDirectLoaded);
        video.removeEventListener('playing', onDirectPlaying);
        video.removeEventListener('canplay', onDirectPlaying);
        video.removeEventListener('error', onDirectError);
      };
      video.addEventListener('loadedmetadata', onDirectLoaded, { once: true });
      video.addEventListener('playing', onDirectPlaying, { once: true });
      video.addEventListener('canplay', onDirectPlaying, { once: true });
      video.addEventListener('error', onDirectError, { once: true });
      video.src = videoState.url;
    }

    return () => {
      cancelled = true;
      cleanupUnmuteListener?.();
      cleanupDirectListeners?.();
      if (videoWatchdogTimer) clearTimeout(videoWatchdogTimer);
      if (frameHealthInterval) clearInterval(frameHealthInterval);
      if (liveAutoReconnectTimer) clearTimeout(liveAutoReconnectTimer);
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
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [videoState.mode, videoState.url]);

  // React dynamically to Live DVR (10 min) & Ultra Low Latency toggles without restarting playback
  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls || !videoState.isLive) return;
    const isDvbLiveUrl = /\/api\/(?:dvb-live|belix\/stream)\//i.test(videoState.url || '');
    const useLowLatency = Boolean(!liveDvrEnabled && ultraLowLatencyEnabled);
    try {
      hls.config.backBufferLength = liveDvrEnabled ? 600 : 30;
      hls.config.lowLatencyMode = useLowLatency && !isDvbLiveUrl;
      hls.config.liveSyncDurationCount = useLowLatency ? 2 : 3;
      hls.config.liveMaxLatencyDurationCount = liveDvrEnabled
        ? Infinity
        : useLowLatency
        ? isDvbLiveUrl
          ? 5
          : 4
        : 8;
      hls.config.maxLiveSyncPlaybackRate = liveDvrEnabled ? 1.0 : useLowLatency ? 1.12 : 1.05;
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

    if (!videoState.isLive && Number.isFinite(videoState.currentTime) && video.readyState >= 1) {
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
      video.play().catch(() => {
        video.muted = true;
        setIsMuted(true);
        video.play().catch(() => {});
      });
      setLocalPlaying(true);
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
