import { useEffect, useRef, type MutableRefObject } from 'react';
import Hls from 'hls.js';
import { pickLang } from '../../utils/i18n';
import type { AppLanguage, VideoState } from '../../types';
import { formatTimecode, type StreamRefreshPhase } from './playerTypes';
import {
  createLivePlaybackHealthMonitor,
  isAndroidChromeBrowser,
  isRenderedFrameGreenOrCorrupt,
} from './hlsHealthWatchdog';

const FIRST_FRAME_WATCHDOG_MS = 3_500;
const LIVE_FIRST_FRAME_WATCHDOG_MS = 3_500;
const MAX_GLOBAL_LIVE_CONNECT_MS = 15_000;
const LIVE_DRIFT_MONITOR_INTERVAL_MS = 3_000;

interface UseHlsPlaybackEngineOptions {
  lang: AppLanguage;
  videoState: VideoState;
  isExtracting?: boolean;
  videoRef: MutableRefObject<HTMLVideoElement | null>;
  hlsRef: MutableRefObject<Hls | null>;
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
  setActiveHudMenu: (menu: 'quality' | 'audio' | null) => void;
  setIsMuted: (muted: boolean) => void;
  setLocalPlaying: (playing: boolean) => void;
  scheduleHideControls: () => void;
  showTransientToast: (msg: string) => void;
  onAutoSwitchBackupTrack?: (reason?: string, atSec?: number) => void | boolean | Promise<boolean>;
}

export function useHlsPlaybackEngine(opts: UseHlsPlaybackEngineOptions) {
  const {
    lang,
    videoState,
    isExtracting = false,
    videoRef,
    hlsRef,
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
    setIsMuted,
    setLocalPlaying,
    scheduleHideControls,
    showTransientToast,
    onAutoSwitchBackupTrack,
  } = opts;

  const lastSyncedEventKeyRef = useRef<string>('');
  const prevSyncOffsetMsRef = useRef<number>(syncOffsetMs);
  const playbackSpeedRef = useRef<number>(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;
  const isExtractingRef = useRef<boolean>(Boolean(isExtracting));
  isExtractingRef.current = Boolean(isExtracting);
  const liveConnectClockRef = useRef<{ channelKey: string; startedAt: number; hadFrame: boolean }>({
    channelKey: '',
    startedAt: 0,
    hadFrame: false,
  });

  useEffect(() => {
    if (!isExtracting) return;
    clearBufferingIndicator();
    setStreamError(null);
    liveConnectClockRef.current = {
      channelKey: '',
      startedAt: 0,
      hadFrame: false,
    };
  }, [isExtracting, clearBufferingIndicator, setStreamError]);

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
    let firstFrameWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
    let earlyFrameCheckTimer: ReturnType<typeof setTimeout> | null = null;
    let frameHealthInterval: ReturnType<typeof setInterval> | null = null;
    let liveAutoReconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let didTriggerBackupSwitch = false;
    let lastBackupSwitchAt = 0;
    const isAndroidChrome = isAndroidChromeBrowser();
    const liveHealthMonitor = createLivePlaybackHealthMonitor();
    const targetResumeSec =
      !videoState.isLive && Number.isFinite(videoState.currentTime) && videoState.currentTime > 3
        ? Math.floor(videoState.currentTime)
        : 0;

    const liveChannelKey = String(videoState.rawSourceUrl || videoState.title || videoState.url || '');
    const nowInit = Date.now();
    if (
      !videoState.isLive ||
      liveConnectClockRef.current.channelKey !== liveChannelKey ||
      liveConnectClockRef.current.hadFrame ||
      nowInit - liveConnectClockRef.current.startedAt > MAX_GLOBAL_LIVE_CONNECT_MS + 3_000
    ) {
      liveConnectClockRef.current = {
        channelKey: liveChannelKey,
        startedAt: nowInit,
        hadFrame: false,
      };
    }

    const getLiveTimeoutMessage = () =>
      pickLang(lang, {
        es: 'No se pudo recibir vídeo de ninguna fuente en 15s. Pulsa Reintentar o elige otra señal.',
        ca: 'No s’ha pogut rebre vídeo de cap font en 15s. Prem Reintentar o tria un altre senyal.',
        en: 'No live signal responded within 15s. Press Retry or pick another feed.',
      });

    const clearFirstFrameWatchdog = () => {
      if (firstFrameWatchdogTimer) {
        clearTimeout(firstFrameWatchdogTimer);
        firstFrameWatchdogTimer = null;
      }
    };

    const reportQoeLiveFailover = (sourceUrl: string) => {
      if (!sourceUrl) return;
      fetch('/api/metrics/qoe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: 'web',
          startupMs: 0,
          rebufferCount: rebufferCountRef.current,
          rebufferMs: 0,
          stallFailoverUsed: true,
          sourceUrl,
          failed: true,
        }),
      }).catch(() => {});
    };

    const markFirstFrameRendered = () => {
      if (video.videoWidth > 0 || video.readyState >= 2) {
        if (videoState.isLive && video.videoWidth >= 16) {
          const immediateFrame = isRenderedFrameGreenOrCorrupt(video);
          if (immediateFrame.corrupt) {
            reportQoeLiveFailover(videoState.rawSourceUrl || videoState.url);
            triggerBackupSwitch(immediateFrame.reason || 'green_frame_detected');
            return;
          }
          if (!earlyFrameCheckTimer) {
            earlyFrameCheckTimer = setTimeout(() => {
              earlyFrameCheckTimer = null;
              if (cancelled || !video || video.paused) return;
              const delayedFrame = isRenderedFrameGreenOrCorrupt(video);
              if (delayedFrame.corrupt) {
                reportQoeLiveFailover(videoState.rawSourceUrl || videoState.url);
                triggerBackupSwitch(delayedFrame.reason || 'early_green_frame_detected');
              }
            }, 350);
          }
        }
        clearFirstFrameWatchdog();
        liveConnectClockRef.current.hadFrame = true;
        clearBufferingIndicator();
        setStreamRefreshPhase('idle');
        setStreamError(null);
      }
    };

    const triggerBackupSwitch = (reason: string, onExhausted?: () => void) => {
      if (cancelled || isExtractingRef.current) {
        return false;
      }
      const now = Date.now();
      if (
        videoState.isLive &&
        !liveConnectClockRef.current.hadFrame &&
        now - liveConnectClockRef.current.startedAt >= MAX_GLOBAL_LIVE_CONNECT_MS
      ) {
        clearFirstFrameWatchdog();
        setIsBuffering(false);
        setStreamRefreshPhase('idle');
        setStreamError(getLiveTimeoutMessage());
        onExhausted?.();
        return false;
      }
      if (
        cancelled ||
        isExtractingRef.current ||
        !onAutoSwitchBackupTrack ||
        (videoState.tracks?.length || 0) <= 1 ||
        (didTriggerBackupSwitch && now - lastBackupSwitchAt < 3_000)
      ) {
        if (
          !cancelled &&
          !isExtractingRef.current &&
          videoState.backupStreamUrl &&
          videoState.backupStreamUrl !== videoState.url &&
          hlsRef.current &&
          (!didTriggerBackupSwitch || now - lastBackupSwitchAt >= 3_000)
        ) {
          didTriggerBackupSwitch = true;
          lastBackupSwitchAt = now;
          setStreamRefreshPhase('idle');
          setIsBuffering(true);
          try {
            hlsRef.current.loadSource(videoState.backupStreamUrl);
            hlsRef.current.startLoad(-1);
            video.play().catch(() => {});
            return true;
          } catch {
            // ignore
          }
        }
        return false;
      }
      didTriggerBackupSwitch = true;
      lastBackupSwitchAt = now;
      setStreamRefreshPhase('idle');
      setIsBuffering(true);
      const liveOrCurrentSec = videoState.isLive
        ? 0
        : Math.max(targetResumeSec, Math.floor(video.currentTime || 0));
      const res = onAutoSwitchBackupTrack(reason, liveOrCurrentSec);
      if (res && typeof (res as Promise<boolean>).then === 'function') {
        void (res as Promise<boolean>)
          .then((switched) => {
            if (!cancelled && !isExtractingRef.current && switched === false) {
              setIsBuffering(false);
              setStreamRefreshPhase('idle');
              onExhausted?.();
              if (
                videoState.isLive &&
                !liveConnectClockRef.current.hadFrame &&
                video.readyState < 2
              ) {
                setStreamError(getLiveTimeoutMessage());
              }
            }
          })
          .catch(() => {
            if (!cancelled && !isExtractingRef.current) {
              setIsBuffering(false);
              setStreamRefreshPhase('idle');
              onExhausted?.();
              if (
                videoState.isLive &&
                !liveConnectClockRef.current.hadFrame &&
                video.readyState < 2
              ) {
                setStreamError(getLiveTimeoutMessage());
              }
            }
          });
      } else if (res === false) {
        setIsBuffering(false);
        setStreamRefreshPhase('idle');
        onExhausted?.();
        if (videoState.isLive && !liveConnectClockRef.current.hadFrame && video.readyState < 2) {
          setStreamError(getLiveTimeoutMessage());
        }
        return false;
      }
      return true;
    };

    if (videoState.isLive) {
      video.addEventListener('loadeddata', markFirstFrameRendered);
      video.addEventListener('playing', markFirstFrameRendered);
      firstFrameWatchdogTimer = setTimeout(() => {
        if (cancelled || isExtractingRef.current || !video) return;
        const hasRenderedFrame = video.videoWidth > 0 && (video.readyState >= 2 || video.currentTime > 0.05);
        if (hasRenderedFrame) {
          markFirstFrameRendered();
          return;
        }
        const elapsedGlobal = Date.now() - liveConnectClockRef.current.startedAt;
        if (elapsedGlobal >= MAX_GLOBAL_LIVE_CONNECT_MS) {
          setIsBuffering(false);
          setStreamRefreshPhase('idle');
          setStreamError(getLiveTimeoutMessage());
          return;
        }
        const switched = triggerBackupSwitch('first_frame_live_timeout', () => {
          if (Date.now() - liveConnectClockRef.current.startedAt >= MAX_GLOBAL_LIVE_CONNECT_MS) {
            setStreamError(getLiveTimeoutMessage());
          }
        });
        if (!switched && elapsedGlobal >= MAX_GLOBAL_LIVE_CONNECT_MS) {
          setIsBuffering(false);
          setStreamRefreshPhase('idle');
          setStreamError(getLiveTimeoutMessage());
        }
      }, videoState.isLive ? LIVE_FIRST_FRAME_WATCHDOG_MS : FIRST_FRAME_WATCHDOG_MS);
    }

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
        video.muted = isCastingToTv ? true : false;
        await video.play();
        if (cancelled) {
          video.pause();
          return;
        }
        setIsMuted(video.muted);
        setLocalPlaying(true);
        scheduleHideControls();
      } catch {
        if (cancelled) return;
        video.muted = true;
        setIsMuted(true);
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
        /Tizen|SMART-TV|Web0S|webOS|BRAVIA|VIDAA|NetCast|AFT[A-Z]/i.test(
          navigator.userAgent || ''
        );
      const persistedAbrBw = (() => {
        try {
          const stored = localStorage.getItem('riffan_abr_bw_bps');
          if (stored) {
            const parsed = parseInt(stored, 10);
            if (Number.isFinite(parsed) && parsed >= 300_000 && parsed <= 120_000_000) {
              return parsed;
            }
          }
        } catch {
          // ignore
        }
        return 7_500_000;
      })();
      const hls = new Hls({
        enableWorker: !isSmartTvUa,
        lowLatencyMode: false,
        startFragPrefetch: true,
        startPosition: targetResumeSec > 3 ? targetResumeSec : -1,
        liveSyncDurationCount: videoState.isLive ? 2 : 3,
        liveMaxLatencyDurationCount: 8,
        maxLiveSyncPlaybackRate: 1,
        backBufferLength: 20,
        maxBufferLength: 35,
        maxMaxBufferLength: 75,
        maxBufferHole: videoState.isLive ? (isDvbLiveUrl ? 0.25 : 0.3) : 0.5,
        maxFragLookUpTolerance: 0.25,
        highBufferWatchdogPeriod: 2,
        nudgeOffset: videoState.isLive ? 0.05 : 0.1,
        nudgeMaxRetry: videoState.isLive ? 8 : 10,
        stretchShortVideoTrack: !videoState.isLive,
        maxAudioFramesDrift: videoState.isLive ? 3 : 4,
        abrEwmaDefaultEstimate: persistedAbrBw,
        manifestLoadingTimeOut: isDvbLiveUrl ? 9000 : 12000,
        manifestLoadingMaxRetry: isDvbLiveUrl ? 4 : 6,
        manifestLoadingRetryDelay: 200,
        levelLoadingTimeOut: 11000,
        levelLoadingMaxRetry: 5,
        levelLoadingRetryDelay: 200,
        fragLoadingTimeOut: 15000,
        fragLoadingMaxRetry: 8,
        fragLoadingRetryDelay: 250,
      });
      hlsRef.current = hls;

      hls.loadSource(videoState.url);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        clearBufferingIndicator();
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
        // (extra fast threshold on Android Chrome to switch to a clean 1080p satellite track).
        if (videoWatchdogTimer) clearTimeout(videoWatchdogTimer);
        videoWatchdogTimer = setTimeout(() => {
          if (cancelled || isExtractingRef.current || !video) return;
          if (!video.paused && video.currentTime > 0.5 && video.videoWidth === 0) {
            const uaWatch = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
            const isRealAppleHls =
              Boolean(video.canPlayType('application/vnd.apple.mpegurl')) &&
              /iPhone|iPad|iPod|Macintosh|AppleTV/i.test(uaWatch) &&
              !/Chrome|CriOS|FxiOS|EdgiOS|Android/i.test(uaWatch);
            if (isAndroidChrome && triggerBackupSwitch('android_no_video_frame')) {
              return;
            }
            if (isRealAppleHls) {
              const savedT = video.currentTime;
              hls.destroy();
              hlsRef.current = null;
              video.src = videoState.url;
              video.addEventListener(
                'loadedmetadata',
                () => {
                  if (savedT > 1) {
                    try {
                      video.currentTime = savedT;
                    } catch {
                      // ignore
                    }
                  }
                  video.play().catch(() => {});
                },
                { once: true }
              );
            } else {
              hls.recoverMediaError();
              setTimeout(() => {
                if (!cancelled && !video.paused && video.videoWidth === 0) {
                  triggerBackupSwitch('persistent_no_video_frame');
                }
              }, 2200);
            }
          }
        }, isAndroidChrome ? 2600 : 4000);

        if (videoState.isLive) {
          if (frameHealthInterval) clearInterval(frameHealthInterval);
          liveHealthMonitor.reset();
          frameHealthInterval = setInterval(() => {
            if (cancelled || isExtractingRef.current || !video || video.paused || hlsRef.current !== hls) return;
            const res = liveHealthMonitor.check(video, Date.now());
            if (res.isStalled) {
              setIsBuffering(true);
            }
            if (res.action === 'recover_signal') {
              setStreamRefreshPhase('idle');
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
              setStreamRefreshPhase('idle');
              try {
                hls.recoverMediaError();
              } catch {
                // ignore
              }
            } else if (res.action === 'soft_reconnect') {
              setStreamRefreshPhase('idle');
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
              const switched = triggerBackupSwitch(res.reason || 'live_corruption');
              if (!switched) {
                // Single-track live stream: softly reconnect silently without stall banners
                setStreamRefreshPhase('idle');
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
          }, 1000);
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
        if (hls.bandwidthEstimate && hls.bandwidthEstimate > 200_000) {
          try {
            localStorage.setItem('riffan_abr_bw_bps', String(Math.round(hls.bandwidthEstimate)));
          } catch {
            // ignore
          }
        }
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (cancelled || isExtractingRef.current) return;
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
            liveNetworkStallBurst += 1;
            setStreamRefreshPhase('idle');
            if (liveNetworkStallBurst >= 3 && Date.now() - lastNonFatalRecoverAt > 5000) {
              lastNonFatalRecoverAt = Date.now();
              setIsBuffering(true);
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
            data.type === Hls.ErrorTypes.MEDIA_ERROR &&
            (data.details === Hls.ErrorDetails.FRAG_PARSING_ERROR ||
              data.details === Hls.ErrorDetails.BUFFER_APPEND_ERROR)
          ) {
            parsingBurstErrors += 1;
            const threshold = isAndroidChrome ? 3 : 5;
            if (parsingBurstErrors === 2 && Date.now() - lastNonFatalRecoverAt > 15_000) {
              lastNonFatalRecoverAt = Date.now();
              setStreamRefreshPhase('idle');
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

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRecoveries < 6) {
          networkRecoveries += 1;
          setStreamRefreshPhase('idle');
          setIsBuffering(true);
          setTimeout(() => {
            if (!cancelled && hlsRef.current === hls) {
              hls.startLoad(-1);
            }
          }, 900);
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveries < maxMediaRecoveries) {
          mediaRecoveries += 1;
          setStreamRefreshPhase('idle');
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
          setStreamRefreshPhase('idle');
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
      // On iOS / iPadOS / macOS Safari, prefer Native Apple HLS first so AirPlay 2 always sends
      // full 1080p Video + Audio to the TV (Hls.js blob: MediaSource only sends audio over AirPlay!).
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
      const isAppleSafariOrIos =
        Boolean(video.canPlayType('application/vnd.apple.mpegurl')) &&
        /iPhone|iPad|iPod|Macintosh|AppleTV/i.test(ua) &&
        !/Chrome|CriOS|FxiOS|EdgiOS|Android/i.test(ua);

      if (
        isAppleSafariOrIos ||
        (isCastingToTv && Boolean(video.canPlayType('application/vnd.apple.mpegurl')))
      ) {
        video.src = videoState.url;
        const onNativeLoaded = () => {
          setIsBuffering(false);
          startPlaybackSafely();
        };
        const onNativeError = () => {
          video.removeEventListener('loadedmetadata', onNativeLoaded);
          if (!attachHlsJs()) {
            setIsBuffering(false);
          }
        };
        video.addEventListener('loadedmetadata', onNativeLoaded, { once: true });
        video.addEventListener('error', onNativeError, { once: true });
      } else if (!attachHlsJs()) {
        if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = videoState.url;
          video.addEventListener(
            'loadedmetadata',
            () => {
              setIsBuffering(false);
              startPlaybackSafely();
            },
            { once: true }
          );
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
      cleanupDirectListeners?.();
      clearFirstFrameWatchdog();
      if (earlyFrameCheckTimer) clearTimeout(earlyFrameCheckTimer);
      video.removeEventListener('loadeddata', markFirstFrameRendered);
      video.removeEventListener('playing', markFirstFrameRendered);
      if (videoWatchdogTimer) clearTimeout(videoWatchdogTimer);
      if (frameHealthInterval) clearInterval(frameHealthInterval);
      if (liveAutoReconnectTimer) clearTimeout(liveAutoReconnectTimer);
      setStreamRefreshPhase('idle');
      if (hlsRef.current) {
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

      if (absDrift > 2.5) {
        try {
          video.playbackRate = baseRate;
          video.currentTime = Math.max(0, expectedTime);
        } catch {
          // ignore
        }
      } else if (videoState.isPlaying && absDrift >= 0.35 && absDrift <= 2.0) {
        // Gentle catch-up without triggering MSE seeks or buffering stalls
        const nudgeRate =
          signedDrift > 0 ? Math.min(1.04, baseRate * 1.02) : Math.max(0.96, baseRate * 0.98);
        try {
          video.playbackRate = nudgeRate;
          smoothDriftTimerRef.current = setTimeout(() => {
            if (videoRef.current) {
              videoRef.current.playbackRate = playbackSpeedRef.current || 1;
            }
          }, Math.min(2600, LIVE_DRIFT_MONITOR_INTERVAL_MS));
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
      video.play().catch(() => {
        video.muted = true;
        setIsMuted(true);
        video.play().catch(() => {});
      });
      setLocalPlaying(true);
    } else if (!videoState.isPlaying && !video.paused) {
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
