import { armAndroidPip } from './androidAutoPip';
import React, { useCallback, useEffect, useRef } from 'react';
import type { AppLanguage, VideoState } from '../../types';
import { pickLang } from '../../utils/i18n';
import { useAppStore } from '../../store/useAppStore';
import { getOrCreateVideoAudioTap } from '../../utils/videoAudioTap';
import { detectNativeApkContext } from '../../utils/versionSync';
import { isCompactAndroidPipViewport, setAndroidPipPresentation } from './androidPipPresentation';
import type { YouTubePlayerInstance, WakeLockSentinelLike, WebKitVideoElement } from './playerTypes';

interface UseCinemaPlatformApisParams {
  lang: AppLanguage;
  videoState: VideoState;
  stageWrapperRef: React.RefObject<HTMLDivElement | null>;
  ytPlayerRef: React.RefObject<YouTubePlayerInstance | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  ambilightEnabled: boolean;
  vocalBoostEnabled: boolean;
  setVocalBoostEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  isMinimized: boolean;
  isCompressed: boolean;
  isTvMode: boolean;
  isStageFullscreen: boolean;
  isCinemaMode: boolean;
  localPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackSpeed: number;
  setIsInPiP: React.Dispatch<React.SetStateAction<boolean>>;
  showTransientToast: (msg: string) => void;
  onNextEpisode?: () => void;
  onSyncAction: (
    action: 'play' | 'pause' | 'seek' | 'change_url',
    patch: Partial<VideoState>
  ) => void;
}

export function useCinemaPlatformApis({
  lang,
  videoState,
  stageWrapperRef,
  ytPlayerRef,
  videoRef,
  ambilightEnabled,
  vocalBoostEnabled,
  setVocalBoostEnabled,
  isMinimized,
  isCompressed,
  isTvMode,
  isStageFullscreen,
  isCinemaMode,
  localPlaying,
  currentTime,
  duration,
  playbackSpeed,
  setIsInPiP,
  showTransientToast,
  onNextEpisode,
  onSyncAction,
}: UseCinemaPlatformApisParams) {
  const audioGraphRef = useRef<{
    ctx: AudioContext;
    source: MediaElementAudioSourceNode;
    captureDest: MediaStreamAudioDestinationNode;
    delayNode: DelayNode;
    speechFilter: BiquadFilterNode;
    crowdLowShelf: BiquadFilterNode;
    stadiumAirShelf: BiquadFilterNode;
    splitter: ChannelSplitterNode;
    merger: ChannelMergerNode;
    haasDelayL: DelayNode;
    haasDelayR: DelayNode;
    haasWetL: GainNode;
    haasWetR: GainNode;
    compressor: DynamicsCompressorNode;
    makeupGain: GainNode;
  } | null>(null);
  const audioDelaySec = useAppStore((s) => s.audioDelaySec);
  const vocalPreset = useAppStore((s) => s.vocalPreset);
  const setVocalPreset = useAppStore((s) => s.setVocalPreset);

  // Real-time Ambilight Halo Sampler (desktop Cinema/TV/Fullscreen only)
  useEffect(() => {
    const stageEl = stageWrapperRef.current;
    if (!stageEl) return;

    const shouldGlow =
      ambilightEnabled &&
      !isMinimized &&
      !isCompressed &&
      (isCinemaMode || isTvMode || isStageFullscreen) &&
      localPlaying &&
      (videoState.mode === 'hls' || videoState.mode === 'direct');

    if (!shouldGlow) {
      stageEl.style.boxShadow = '';
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 6;
    canvas.height = 4;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    let cancelled = false;
    let intervalTimer: ReturnType<typeof setInterval> | null = null;

    const sampleFrame = () => {
      if (cancelled) return;
      const video = videoRef.current;
      if (!video || video.paused || video.readyState < 2 || !stageWrapperRef.current) return;
      try {
        const readStartAt = typeof performance !== 'undefined' ? performance.now() : 0;
        ctx.drawImage(video, 0, 0, 6, 4);
        const data = ctx.getImageData(0, 0, 6, 4).data;
        if (readStartAt > 0 && performance.now() - readStartAt > 14) {
          cancelled = true;
          if (intervalTimer) {
            clearInterval(intervalTimer);
            intervalTimer = null;
          }
          if (stageWrapperRef.current) {
            stageWrapperRef.current.style.boxShadow = '';
          }
          return;
        }
        let rL = 0,
          gL = 0,
          bL = 0,
          nL = 0;
        let rR = 0,
          gR = 0,
          bR = 0,
          nR = 0;
        for (let y = 0; y < 4; y++) {
          for (let x = 0; x < 6; x++) {
            const idx = (y * 6 + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            if (x < 3) {
              rL += r;
              gL += g;
              bL += b;
              nL++;
            } else {
              rR += r;
              gR += g;
              bR += b;
              nR++;
            }
          }
        }
        const boost = (v: number) => Math.min(255, Math.max(24, Math.round(v * 1.22)));
        const leftRgb = `${boost(rL / nL)}, ${boost(gL / nL)}, ${boost(bL / nL)}`;
        const rightRgb = `${boost(rR / nR)}, ${boost(gR / nR)}, ${boost(bR / nR)}`;
        const alpha = isCinemaMode ? 0.56 : 0.38;
        stageWrapperRef.current.style.boxShadow = `-24px 0 70px -12px rgba(${leftRgb}, ${alpha}), 24px 0 70px -12px rgba(${rightRgb}, ${alpha})`;
      } catch {
        // ignore if frame unavailable
      }
    };

    const initialDelayTimer = setTimeout(() => {
      if (cancelled) return;
      sampleFrame();
      if (!cancelled) {
        intervalTimer = setInterval(sampleFrame, 750);
      }
    }, 1500);

    return () => {
      cancelled = true;
      clearTimeout(initialDelayTimer);
      if (intervalTimer) {
        clearInterval(intervalTimer);
        intervalTimer = null;
      }
      if (stageWrapperRef.current) {
        stageWrapperRef.current.style.boxShadow = '';
      }
    };
  }, [
    ambilightEnabled,
    isMinimized,
    isCompressed,
    isTvMode,
    isStageFullscreen,
    localPlaying,
    videoState.mode,
    isCinemaMode,
  ]);

  const syncAudioGraph = useCallback(
    (preset: 'off' | 'vocal' | 'night' | 'stadium', delaySec: number) => {
      const video = videoRef.current;
      if (!video) return;
      const needsGraph = preset !== 'off' || delaySec > 0.05;
      if (!needsGraph && !audioGraphRef.current) return;
      try {
        if (!audioGraphRef.current) {
          const tap = getOrCreateVideoAudioTap(video);
          if (!tap) return;
          const { ctx, source, captureDest } = tap;
          const delayNode = ctx.createDelay(45);
          const speechFilter = ctx.createBiquadFilter();
          speechFilter.type = 'peaking';
          speechFilter.frequency.value = 2400;
          speechFilter.Q.value = 1.0;

          const crowdLowShelf = ctx.createBiquadFilter();
          crowdLowShelf.type = 'lowshelf';
          crowdLowShelf.frequency.value = 135;

          const stadiumAirShelf = ctx.createBiquadFilter();
          stadiumAirShelf.type = 'highshelf';
          stadiumAirShelf.frequency.value = 6500;

          const splitter = ctx.createChannelSplitter(2);
          const merger = ctx.createChannelMerger(2);
          const haasDelayL = ctx.createDelay(0.1);
          haasDelayL.delayTime.value = 0.013;
          const haasDelayR = ctx.createDelay(0.1);
          haasDelayR.delayTime.value = 0.018;
          const haasWetL = ctx.createGain();
          haasWetL.gain.value = 0.24;
          const haasWetR = ctx.createGain();
          haasWetR.gain.value = 0.24;

          const compressor = ctx.createDynamicsCompressor();
          const makeupGain = ctx.createGain();
          audioGraphRef.current = {
            ctx,
            source,
            captureDest,
            delayNode,
            speechFilter,
            crowdLowShelf,
            stadiumAirShelf,
            splitter,
            merger,
            haasDelayL,
            haasDelayR,
            haasWetL,
            haasWetR,
            compressor,
            makeupGain,
          };
        }

        const g = audioGraphRef.current;
        if (g.ctx.state === 'suspended') {
          g.ctx.resume().catch(() => {});
        }
        g.delayNode.delayTime.setTargetAtTime(
          Math.max(0, Math.min(45, delaySec)),
          g.ctx.currentTime,
          0.04
        );

        if (preset === 'stadium') {
          // Stereo Haas widening + crowd bass/air ambience + commentator mid-notch
          g.speechFilter.type = 'notch';
          g.speechFilter.frequency.value = 1550;
          g.speechFilter.Q.value = 2.2;
          g.crowdLowShelf.gain.value = 4.2;
          g.stadiumAirShelf.gain.value = 3.2;
          g.compressor.threshold.value = -24;
          g.compressor.knee.value = 18;
          g.compressor.ratio.value = 3.5;
          g.compressor.attack.value = 0.006;
          g.compressor.release.value = 0.22;
          g.makeupGain.gain.value = 1.28;
        } else {
          g.speechFilter.type = 'peaking';
          g.speechFilter.frequency.value = 2400;
          g.speechFilter.Q.value = 1.0;
          g.speechFilter.gain.value = preset === 'vocal' ? 5.2 : preset === 'night' ? 3.5 : 0;
          g.crowdLowShelf.gain.value = 0;
          g.stadiumAirShelf.gain.value = 0;
          g.compressor.threshold.value = preset === 'night' ? -36 : -26;
          g.compressor.knee.value = preset === 'night' ? 28 : 22;
          g.compressor.ratio.value = preset === 'night' ? 10 : 5;
          g.compressor.attack.value = 0.004;
          g.compressor.release.value = preset === 'night' ? 0.28 : 0.2;
          g.makeupGain.gain.value = preset === 'night' ? 1.55 : preset === 'vocal' ? 1.35 : 1.0;
        }

        g.source.disconnect();
        g.delayNode.disconnect();
        g.speechFilter.disconnect();
        g.crowdLowShelf.disconnect();
        g.stadiumAirShelf.disconnect();
        g.splitter.disconnect();
        g.haasDelayL.disconnect();
        g.haasDelayR.disconnect();
        g.haasWetL.disconnect();
        g.haasWetR.disconnect();
        g.merger.disconnect();
        g.compressor.disconnect();
        g.makeupGain.disconnect();

        if (needsGraph) {
          g.source.connect(g.delayNode);
          if (preset === 'stadium') {
            g.delayNode.connect(g.speechFilter);
            g.speechFilter.connect(g.crowdLowShelf);
            g.crowdLowShelf.connect(g.stadiumAirShelf);
            g.stadiumAirShelf.connect(g.splitter);
            // Dry stereo pass-through
            g.splitter.connect(g.merger, 0, 0);
            g.splitter.connect(g.merger, 1, 1);
            // Haas cross-channel ambience
            g.splitter.connect(g.haasDelayL, 0);
            g.haasDelayL.connect(g.haasWetL);
            g.haasWetL.connect(g.merger, 0, 1);
            g.splitter.connect(g.haasDelayR, 1);
            g.haasDelayR.connect(g.haasWetR);
            g.haasWetR.connect(g.merger, 0, 0);
            g.merger.connect(g.compressor);
            g.compressor.connect(g.makeupGain);
            g.makeupGain.connect(g.ctx.destination);
            g.makeupGain.connect(g.captureDest);
          } else if (preset !== 'off') {
            g.delayNode.connect(g.speechFilter);
            g.speechFilter.connect(g.compressor);
            g.compressor.connect(g.makeupGain);
            g.makeupGain.connect(g.ctx.destination);
            g.makeupGain.connect(g.captureDest);
          } else {
            g.delayNode.connect(g.ctx.destination);
            g.delayNode.connect(g.captureDest);
          }
        } else {
          g.source.connect(g.ctx.destination);
          g.source.connect(g.captureDest);
        }
      } catch {
        // ignore audio graph errors on cross-origin restricted elements
      }
    },
    [videoRef]
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (videoState.mode !== 'hls' && videoState.mode !== 'direct') return;
    const src = video.currentSrc || video.src || '';
    const isSameOriginOrBlob =
      !src ||
      src.startsWith('blob:') ||
      src.startsWith('/') ||
      (typeof window !== 'undefined' && src.startsWith(window.location.origin));
    if (!isSameOriginOrBlob && !audioGraphRef.current) return;
    if (!localPlaying && !audioGraphRef.current) return;

    const activePreset: 'off' | 'vocal' | 'night' | 'stadium' =
      vocalPreset !== 'off' ? vocalPreset : vocalBoostEnabled ? 'vocal' : 'off';
    syncAudioGraph(activePreset, audioDelaySec);
  }, [audioDelaySec, vocalPreset, vocalBoostEnabled, localPlaying, videoState.mode, videoRef, syncAudioGraph]);

  // Web Audio Vocal Boost / Night Compressor
  const toggleVocalBoost = useCallback(() => {
    const next = !vocalBoostEnabled;
    const nextPreset: 'off' | 'vocal' = next ? 'vocal' : 'off';
    setVocalPreset(nextPreset);
    setVocalBoostEnabled(next);
    syncAudioGraph(nextPreset, audioDelaySec);
    try {
      localStorage.setItem('naim_vocal_boost_v1', String(next));
    } catch {
      // ignore
    }
    showTransientToast(
      next
        ? pickLang(lang, {
            es: 'Realce de Voces y Modo Noche activado',
            ca: 'Realç de Veus i Mode Nit activat',
            en: 'Vocal Boost & Night Mode enabled',
          })
        : pickLang(lang, {
            es: 'Audio original restaurado',
            ca: 'Àudio original restaurat',
            en: 'Original audio restored',
          })
    );
  }, [vocalBoostEnabled, audioDelaySec, lang, showTransientToast, setVocalBoostEnabled, setVocalPreset, syncAudioGraph]);

  // Screen Wake Lock while actively playing
  useEffect(() => {
    let wakeLock: WakeLockSentinelLike | null = null;
    const requestLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
        };
        if (localPlaying && nav.wakeLock?.request) {
          wakeLock = await nav.wakeLock.request('screen');
        }
      } catch {
        // ignore unsupported or battery-saver restrictions
      }
    };
    requestLock();

    const onVisChange = () => {
      if (document.visibilityState === 'visible' && localPlaying) {
        requestLock();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
      wakeLock?.release?.().catch(() => {});
    };
  }, [localPlaying]);

  // Picture-in-Picture event listeners
  useEffect(() => {
    const video = videoRef.current as WebKitVideoElement | null;
    if (!video) return;

    const onEnterPiP = () => setIsInPiP(true);
    const onLeavePiP = () => setIsInPiP(false);
    const onWebkitModeChange = () => {
      setIsInPiP(video.webkitPresentationMode === 'picture-in-picture');
    };

    video.addEventListener('enterpictureinpicture', onEnterPiP);
    video.addEventListener('leavepictureinpicture', onLeavePiP);
    video.addEventListener('webkitpresentationmodechanged', onWebkitModeChange);

    return () => {
      video.removeEventListener('enterpictureinpicture', onEnterPiP);
      video.removeEventListener('leavepictureinpicture', onLeavePiP);
      video.removeEventListener('webkitpresentationmodechanged', onWebkitModeChange);
    };
  }, []);

  // Android's Activity-level PiP shrinks the entire WebView, not only the video.
  // Keep the existing video element mounted and present it alone in the small window.
  useEffect(() => {
    const native = detectNativeApkContext();
    if (!native.isNativeApkShell || !native.isAndroidMobileApk ||
        (videoState.mode !== 'hls' && videoState.mode !== 'direct' && videoState.mode !== 'youtube')) return;

    const sync = () => {
      const viewport = window.visualViewport;
      const compact = isCompactAndroidPipViewport(
        viewport?.width ?? window.innerWidth,
        viewport?.height ?? window.innerHeight
      );
      const video = videoState.mode === 'youtube' ? ytPlayerRef.current?.getIframe?.() : videoRef.current;
      if (!video) return;
      if (compact) {
        setAndroidPipPresentation(video, true);
        setIsInPiP(true);
      } else if (document.visibilityState === 'visible' &&
                 document.documentElement.hasAttribute('data-riffan-native-pip')) {
        setAndroidPipPresentation(video, false);
        setIsInPiP(false);
      }
    };
    window.addEventListener('resize', sync);
    window.addEventListener('focus', sync);
    window.visualViewport?.addEventListener('resize', sync);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('focus', sync);
      window.visualViewport?.removeEventListener('resize', sync);
      document.removeEventListener('visibilitychange', sync);
      setAndroidPipPresentation(videoRef.current, false);
    };
  }, [videoState.mode, videoRef, ytPlayerRef, localPlaying, setIsInPiP]);

  // The Activity also owns PiP when the web player is already docked.
  useEffect(() => {
    if (!localPlaying || isTvMode || !['hls','direct','youtube'].includes(videoState.mode)) return;
    return armAndroidPip();
  }, [localPlaying, isTvMode, videoState.mode]);

  // Browser video PiP
  useEffect(() => {
    const armed =
      Boolean(localPlaying) &&
      !isMinimized &&
      (videoState.mode === 'hls' || videoState.mode === 'direct');
    const video = videoRef.current as WebKitVideoElement | null;
    if (video) {
      try {
        video.autoPictureInPicture = armed;
      } catch {
        // ignore unsupported browser attribute
      }
    }
    return () => {
      // cleanup
    };
  }, [localPlaying, isMinimized, videoState.mode, videoRef]);

  const wasPlayingBeforeHideRef = useRef(false);
  const bgResumeTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const bgRetryCountRef = useRef(0);

  // Keep OS MediaSession playbackState in sync for background & PiP hardware controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const v = videoRef.current;
    const isHiddenBgPlaying =
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden' &&
      wasPlayingBeforeHideRef.current &&
      v?.dataset.riffanUserPaused !== '1';
    try {
      navigator.mediaSession.playbackState =
        videoState.mode === 'idle'
          ? 'none'
          : localPlaying || isHiddenBgPlaying
          ? 'playing'
          : 'paused';
    } catch {
      // ignore unsupported browsers
    }
  }, [localPlaying, videoState.mode, videoRef]);

  // Background Audio Continuity when leaving Chrome / mobile browser to another app
  useEffect(() => {
    const video = videoRef.current;
    if (!video || (videoState.mode !== 'hls' && videoState.mode !== 'direct')) {
      wasPlayingBeforeHideRef.current = false;
      return;
    }

    const clearBgTimers = () => {
      for (const t of bgRetryTimersRefHelper(bgResumeTimersRef.current)) {
        clearTimeout(t);
      }
      bgResumeTimersRef.current = [];
    };

    const resumeAudioIfBrowserPaused = () => {
      const v = videoRef.current;
      if (!v || v.ended) return;
      if (v.dataset.riffanUserPaused === '1') return;
      if (!videoState.isPlaying) return;
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') return;
      if (!wasPlayingBeforeHideRef.current) return;
      if (bgRetryCountRef.current >= 6) return;

      if (audioGraphRef.current?.ctx?.state === 'suspended') {
        audioGraphRef.current.ctx.resume().catch(() => {});
      }

      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.playbackState = 'playing';
        } catch {
          // ignore
        }
      }

      if (v.paused) {
        bgRetryCountRef.current += 1;
        v.play().catch(() => {
          // If browser paused both audio+video strictly, do not mute; keep retry queued
        });
      }
    };

    const onPlayingOrTime = () => {
      if (!video.paused && !video.ended) {
        delete video.dataset.riffanUserPaused;
        wasPlayingBeforeHideRef.current = true;
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          bgRetryCountRef.current = 0;
        }
      }
    };

    const onPause = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden' &&
        video.dataset.riffanUserPaused !== '1' &&
        wasPlayingBeforeHideRef.current &&
        videoState.isPlaying
      ) {
        clearBgTimers();
        resumeAudioIfBrowserPaused();
        for (const delayMs of [80, 260, 700, 1400]) {
          bgResumeTimersRef.current.push(setTimeout(resumeAudioIfBrowserPaused, delayMs));
        }
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (!video.paused || localPlaying) {
          wasPlayingBeforeHideRef.current = video.dataset.riffanUserPaused !== '1';
        }
        if (wasPlayingBeforeHideRef.current && video.dataset.riffanUserPaused !== '1' && videoState.isPlaying) {
          clearBgTimers();
          resumeAudioIfBrowserPaused();
          for (const delayMs of [60, 220, 600, 1200]) {
            bgResumeTimersRef.current.push(setTimeout(resumeAudioIfBrowserPaused, delayMs));
          }
        }
      } else {
        clearBgTimers();
        bgRetryCountRef.current = 0;
        if (
          wasPlayingBeforeHideRef.current &&
          video.dataset.riffanUserPaused !== '1' &&
          videoState.isPlaying &&
          video.paused
        ) {
          video.play().catch(() => {});
        }
      }
    };

    if (!video.paused) {
      wasPlayingBeforeHideRef.current = true;
    }

    video.addEventListener('playing', onPlayingOrTime);
    video.addEventListener('timeupdate', onPlayingOrTime);
    video.addEventListener('pause', onPause);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onVisibilityChange);

    return () => {
      clearBgTimers();
      video.removeEventListener('playing', onPlayingOrTime);
      video.removeEventListener('timeupdate', onPlayingOrTime);
      video.removeEventListener('pause', onPause);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onVisibilityChange);
    };
  }, [videoRef, videoState.mode, videoState.url, videoState.isPlaying, localPlaying]);

  // OS MediaSession metadata & hardware controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (videoState.mode === 'idle') {
      navigator.mediaSession.metadata = null;
      return;
    }

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: videoState.title || 'RiffanTV',
        artist: videoState.subtitle || 'RiffanTV Sala Sincronizada',
        album: 'RiffanTV',
        artwork: videoState.poster
          ? [{ src: videoState.poster, sizes: '512x512', type: 'image/jpeg' }]
          : [{ src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' }],
      });

      navigator.mediaSession.setActionHandler('play', () => {
        if (videoState.mode === 'youtube') {
          ytPlayerRef.current?.playVideo();
          return;
        }
        const v = videoRef.current;
        if (v) {
          delete v.dataset.riffanUserPaused;
          wasPlayingBeforeHideRef.current = true;
          v.play().catch(() => {});
          onSyncAction('play', { isPlaying: true, currentTime: v.currentTime || 0 });
        }
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (videoState.mode === 'youtube') {
          ytPlayerRef.current?.pauseVideo();
          return;
        }
        const v = videoRef.current;
        if (v) {
          v.dataset.riffanUserPaused = '1';
          wasPlayingBeforeHideRef.current = false;
          v.pause();
          onSyncAction('pause', { isPlaying: false, currentTime: v.currentTime || 0 });
        }
      });
      if (!videoState.isLive) {
        navigator.mediaSession.setActionHandler('seekbackward', () => {
          if (videoState.mode === 'youtube') {
            const yt = ytPlayerRef.current;
            yt?.seekTo?.(Math.max(0, (yt.getCurrentTime?.() || 0) - 10), true);
            return;
          }
          const v = videoRef.current;
          if (!v) return;
          const next = Math.max(0, (v.currentTime || 0) - 10);
          v.currentTime = next;
          onSyncAction('seek', { currentTime: next, isPlaying: !v.paused });
        });
        navigator.mediaSession.setActionHandler('seekforward', () => {
          if (videoState.mode === 'youtube') {
            const yt = ytPlayerRef.current;
            yt?.seekTo?.(Math.max(0, (yt.getCurrentTime?.() || 0) + 10), true);
            return;
          }
          const v = videoRef.current;
          if (!v) return;
          const next = (v.currentTime || 0) + 10;
          v.currentTime = next;
          onSyncAction('seek', { currentTime: next, isPlaying: !v.paused });
        });
      }
      if (videoState.seriesMeta && onNextEpisode) {
        navigator.mediaSession.setActionHandler('nexttrack', () => {
          onNextEpisode();
        });
      }
      try {
        const ms = navigator.mediaSession as MediaSession & {
          setActionHandler: (action: string, handler: (() => void) | null) => void;
        };
        ms.setActionHandler('enterpictureinpicture', videoState.mode === 'youtube' ? null : async () => {
          const v = videoRef.current as WebKitVideoElement | null;
          if (v?.requestPictureInPicture && !document.pictureInPictureElement) {
            await v.requestPictureInPicture();
          }
        });
      } catch {
        // ignore if action unsupported in browser
      }
    } catch {
      // ignore
    }
    return () => {
      for (const action of ['play','pause','seekbackward','seekforward','nexttrack'] as const) {
        try { navigator.mediaSession.setActionHandler(action, null); } catch { /* Optional OS action. */ }
      }
    };
  }, [
    ytPlayerRef,
    videoState.mode,
    videoState.title,
    videoState.subtitle,
    videoState.poster,
    videoState.isLive,
    videoState.seriesMeta,
    onNextEpisode,
    onSyncAction,
  ]);

  // OS lock-screen MediaSession timeline position state
  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof navigator.mediaSession.setPositionState !== 'function'
    ) {
      return;
    }
    if (videoState.mode === 'idle' || videoState.isLive || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: Math.max(duration, currentTime),
        playbackRate: playbackSpeed || 1,
        position: Math.max(0, Math.min(duration, currentTime)),
      });
    } catch {
      // ignore invalid position state
    }
  }, [currentTime, duration, playbackSpeed, videoState.mode, videoState.isLive]);

  return { toggleVocalBoost };
}

function bgRetryTimersRefHelper(timers: Array<ReturnType<typeof setTimeout>>) {
  return timers;
}
