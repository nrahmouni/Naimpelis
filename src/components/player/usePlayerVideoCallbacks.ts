import React from 'react';
import { socketService } from '../../services/socket';
import { useAppStore } from '../../store/useAppStore';
import type { VideoState } from '../../types';
import type { StreamRefreshPhase } from './playerTypes';
import { shouldAdvanceEpisodeOnEnded } from './playerAutoNextGuard';
import { findSmallBufferGap, hasActualLiveStall } from './playbackRecoveryPolicy';
import { recordStartupTtffMetric, recordPresentedFrameMetric } from '../../utils/uxQualityMetrics';
import {
  markPlaybackTraceEvent,
  markPlaybackTracePlaying,
  markPlaybackTracePresentedFrame,
  markPlaybackTraceRebuffer,
} from '../../utils/playbackDiagnosticTracer';
import { computeBufferedRatio, useCineStore } from '../../core/cine/useCineStore';

function hasReserve(video: HTMLVideoElement, seconds: number) {
  const ranges = video.buffered;
  for (let i = 0; i < ranges.length; i++) {
    if (ranges.start(i) <= video.currentTime && ranges.end(i) >= video.currentTime + seconds) return true;
  }
  return false;
}

interface UsePlayerVideoCallbacksParams {
  videoState: VideoState;
  isTvMode: boolean;
  isExtracting: boolean;
  playbackSpeed: number;
  currentTime: number;
  activeSubId: string;
  autoNextCancelledForUrl: string;
  cloudUrlInput: string;
  videoRef: React.MutableRefObject<HTMLVideoElement | null>;
  autoNextTriggeredUrlRef: React.MutableRefObject<string>;
  latestCurrentTimeRef: React.MutableRefObject<number>;
  showControlsRef: React.MutableRefObject<boolean>;
  lastProgressEmitRef: React.MutableRefObject<number>;
  bufferingDelayTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  controlsTimeoutRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  qoeStartupSentForUrlRef: React.MutableRefObject<string>;
  streamLoadStartRef: React.MutableRefObject<number>;
  rebufferCountRef: React.MutableRefObject<number>;
  setAutoNextCountdown: (n: number | null) => void;
  setCurrentTime: (t: number) => void;
  setDuration: (d: number) => void;
  setIsBuffering: (b: boolean) => void;
  setStreamRefreshPhase?: (phase: StreamRefreshPhase) => void;
  setLocalPlaying: (p: boolean) => void;
  setStreamError: (err: string | null) => void;
  setShowControls: (s: boolean) => void;
  setIsMuted: (m: boolean) => void;
  setVolume: (v: number) => void;
  clearBufferingIndicator: () => void;
  scheduleHideControls: () => void;
  onVideoEnded?: () => void;
  onNextEpisode?: () => void;
  canControlRoom: boolean;
  onProgressUpdate?: (currentTime: number, duration: number) => void;
}

export function usePlayerVideoCallbacks(p: UsePlayerVideoCallbacksParams) {
  const prefetchedNextEpForUrlRef = React.useRef<string>('');
  const quality = React.useRef({ url: '', startupMs: 0, clock: 0, played: 0, waitingSince: 0, rebufferMs: 0, sent: false });
  const speculative = React.useRef<AbortController | null>(null);
  const activeUrlRef = React.useRef(p.videoState.url);
  activeUrlRef.current = p.videoState.url;
  const latestParams = React.useRef(p);
  latestParams.current = p;
  React.useEffect(() => {
    useCineStore.getState().setPlayerBufferRatio(0);
    const timer = p.bufferingDelayTimerRef;
    return () => {
      speculative.current?.abort();
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      useCineStore.getState().setPlayerBufferRatio(0);
    };
  }, [p.videoState.url, p.bufferingDelayTimerRef]);

  const onLoadedMetadata = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    markPlaybackTraceEvent('video_loadedmetadata', {
      w: e.currentTarget.videoWidth || 0,
      h: e.currentTarget.videoHeight || 0,
      readyState: e.currentTarget.readyState,
    });
    if (p.playbackSpeed !== 1) {
      e.currentTarget.playbackRate = p.playbackSpeed;
    }
  };

  const onEnded = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const vid = e.currentTarget || p.videoRef.current;
    if (!vid?.ended || vid.error || vid.seeking || vid !== p.videoRef.current) return;
    if (vid.dataset.riffanRemuxRecovering === '1') return;
    const domCurrentTime = vid && Number.isFinite(vid.currentTime) ? vid.currentTime : 0;
    const domDuration = vid && Number.isFinite(vid.duration) ? vid.duration : 0;
    if (p.videoState.url && domDuration >= 10 && domCurrentTime >= domDuration - 10) {
      p.onVideoEnded?.();
    }
    if (
      shouldAdvanceEpisodeOnEnded({
        hasSeriesMeta: Boolean(p.videoState.seriesMeta),
        hasNextEpisode: Boolean(p.onNextEpisode),
        isLive: Boolean(p.videoState.isLive),
        isExtracting: p.isExtracting,
        canControlRoom: p.canControlRoom,
        videoMode: p.videoState.mode,
        videoUrl: p.videoState.url,
        autoNextCancelledForUrl: p.autoNextCancelledForUrl,
        autoNextTriggeredForUrl: p.autoNextTriggeredUrlRef.current,
        domCurrentTime,
        domDuration,
      })
    ) {
      p.autoNextTriggeredUrlRef.current = p.videoState.url;
      p.setAutoNextCountdown(null);
      p.onNextEpisode?.();
    }
  };

  const onTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const ct = e.currentTarget.currentTime;
    const dur = e.currentTarget.duration || 0;
    // Score a source only after 30 seconds actually watched. Ignore timeline jumps,
    // autoplay blocks and repeated playing events. Send once per tune.
    const sample = quality.current;
    const video = e.currentTarget;
    if (sample.url && sample.url === p.videoState.url && !sample.sent) {
      const delta = ct - sample.clock;
      sample.clock = ct;
      if (!video.paused && !video.seeking && video.videoWidth > 0 && delta > 0 && delta < 1.5) {
        sample.played += delta / Math.max(0.25, video.playbackRate || 1);
        if (sample.waitingSince) {
          sample.rebufferMs += Math.max(0, Date.now() - sample.waitingSince);
          sample.waitingSince = 0;
        }
        if (sample.played >= 30) {
          sample.sent = true;
          const track = p.videoState.tracks?.[p.videoState.activeTrackIndex];
          const raw = track?.sourceUrl || p.videoState.url;
          void fetch('/api/metrics/qoe', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              platform: p.isTvMode ? 'smart-tv' : 'web',
              vertical: p.videoState.isLive ? 'tv' : 'cine',
              startupMs: sample.startupMs,
              resolution: video.videoHeight ? video.videoHeight + 'p' : undefined,
              rebufferCount: Math.min(100, p.rebufferCountRef.current),
              rebufferMs: Math.min(600000, sample.rebufferMs),
              sourceUrl: raw.length <= 600 ? raw : undefined,
            }),
          }).catch(() => {});
        }
      }
    }
    if (!p.videoState.isLive && dur > 0) {
      useCineStore.getState().setPlayerBufferRatio(computeBufferedRatio(video.buffered, ct, dur));
    }
    const advanced = Math.abs(ct - p.latestCurrentTimeRef.current) >= 0.03;
    p.latestCurrentTimeRef.current = ct;
    if (!p.isExtracting && !e.currentTarget.paused && !e.currentTarget.seeking && advanced && e.currentTarget.videoWidth > 0) {
      p.clearBufferingIndicator();
    }
    const liveDvrActive = Boolean(p.videoState.isLive && useAppStore.getState().liveDvrEnabled);
    if (
      p.activeSubId !== 'off' ||
      (liveDvrActive && Math.abs(ct - p.currentTime) >= 0.8) ||
      (!p.videoState.isLive && (p.showControlsRef.current || Math.abs(ct - p.currentTime) >= 1))
    ) {
      p.setCurrentTime(ct);
    }
    if (
      !p.videoState.isLive &&
      p.videoState.seriesMeta &&
      p.videoState.url &&
      dur > 60 &&
      ct / dur >= 0.8 && dur - ct > 2 &&
      !e.currentTarget.paused && !e.currentTarget.seeking && !p.isTvMode &&
      e.currentTarget.readyState >= 4 &&
      hasReserve(e.currentTarget, Math.min(12, dur - ct - 0.5)) &&
      prefetchedNextEpForUrlRef.current !== p.videoState.url
    ) {
      prefetchedNextEpForUrlRef.current = p.videoState.url;
      const meta = p.videoState.seriesMeta;
      let nextSeason = meta.season;
      let nextEp = meta.episode + 1;
      if (meta.totalEpisodesInSeason && nextEp > meta.totalEpisodesInSeason) {
        if (!meta.totalSeasons || meta.season < meta.totalSeasons) {
          nextSeason = meta.season + 1;
          nextEp = 1;
        } else {
          nextEp = 0;
        }
      }
      if (nextEp > 0 && meta.tmdbId) {
        const activeTrack = p.videoState.tracks?.[p.videoState.activeTrackIndex];
        const rawLang = String(activeTrack?.lang || 'ES').toUpperCase();
        const preferLang =
          rawLang === 'LAT' || rawLang === 'VOSE' || rawLang === 'EN' ? rawLang : 'ES';
        const q = new URLSearchParams({
          mediaType: 'tv',
          tmdbId: String(meta.tmdbId),
          season: String(nextSeason),
          episode: String(nextEp),
          preferLang,
          title: meta.seriesTitle || '',
          prefetch: '1',
        });
        speculative.current?.abort();
        speculative.current = new AbortController();
        fetch(`/api/extract/stream?${q.toString()}`, { signal: speculative.current.signal, priority: 'low' as RequestInit['priority'] }).catch(
          () => {}
        );
      }
    }
    if (
      p.onProgressUpdate &&
      !p.videoState.isLive &&
      ct > 4 &&
      Date.now() - p.lastProgressEmitRef.current > 5000
    ) {
      p.lastProgressEmitRef.current = Date.now();
      p.onProgressUpdate(ct, dur);
    }
  };

  const handleStallSignal = (kind: 'waiting' | 'stalled') => {
    const originalVideo = p.videoRef.current;
    if (!originalVideo || originalVideo.paused || originalVideo.seeking || originalVideo.ended) return;
    // Repeated waiting/stalled events must not postpone recovery indefinitely.
    if (p.bufferingDelayTimerRef.current) return;
    const url = p.videoState.url;
    const waitAtTime = originalVideo.currentTime;
    const waitStartedAt = Date.now();
    const delayMs = p.videoState.isLive ? 2200 : 1500;
    p.bufferingDelayTimerRef.current = setTimeout(() => {
      p.bufferingDelayTimerRef.current = null;
      const latest = latestParams.current;
      const v = latest.videoRef.current;
      if (activeUrlRef.current !== url || v !== originalVideo || !v || v.paused || v.seeking || v.ended) return;
      // Network stalled/waiting events can occur while buffered video plays.
      // Check the actual clock before attempting any seek or showing recovery.
      if (Math.abs(v.currentTime - waitAtTime) >= 0.08 ||
          (latest.videoState.isLive && !hasActualLiveStall(waitAtTime, v.currentTime, Date.now() - waitStartedAt))) {
        latest.clearBufferingIndicator();
        return;
      }
      speculative.current?.abort();
      const gap = findSmallBufferGap(v.buffered, v.currentTime, latest.videoState.isLive ? 4.5 : 2.5);
      if (gap !== null) {
        try {
          v.currentTime = gap;
          void v.play().catch(() => {});
          return;
        } catch {
          /* leave buffering visible */
        }
      }
      if (Math.abs(v.currentTime - waitAtTime) < 0.08 && v.readyState < 3) {
        const sample = quality.current;
        if (sample.url === url && !sample.waitingSince && !sample.sent) {
          sample.waitingSince = waitStartedAt;
          latest.rebufferCountRef.current++;
        }
        markPlaybackTraceRebuffer(kind, { readyState: v.readyState, netState: v.networkState, ct: v.currentTime });
        if (latest.videoState.isLive && (v.currentTime > 0.25 || v.readyState >= 2)) latest.setStreamRefreshPhase?.('recovering');
        latest.setIsBuffering(true);
      } else if (!latest.videoState.isLive && v.readyState < 2) latest.setIsBuffering(true);
    }, delayMs);
  };

  const onWaiting = () => handleStallSignal('waiting');
  const onStalled = () => handleStallSignal('stalled');

  const onPlaying = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const v = e.currentTarget;
    // playing can fire before the media clock advances; do not clear a startup error here.
    if (v.readyState >= 2 && v.videoWidth > 0 && !v.paused) p.setLocalPlaying(true);
    let bufferedAheadSec = 0;
    try {
      if (v.buffered && v.buffered.length > 0) {
        bufferedAheadSec = Math.max(0, v.buffered.end(v.buffered.length - 1) - (v.currentTime || 0));
      }
    } catch {
      // ignore buffered range read error
    }
    markPlaybackTracePlaying({
      videoWidth: v.videoWidth,
      videoHeight: v.videoHeight,
      readyState: v.readyState,
      bufferedAheadSec,
      videoElement: v,
    });
    if (p.videoState.url && v.videoWidth > 0 && v.readyState >= 2 && p.qoeStartupSentForUrlRef.current !== p.videoState.url) {
      p.qoeStartupSentForUrlRef.current = p.videoState.url;
      const startupMs = Math.max(0, Math.min(60_000, Date.now() - p.streamLoadStartRef.current));
      recordStartupTtffMetric(startupMs, Boolean(p.videoState.isLive));
      const startedAt=p.streamLoadStartRef.current;
      const measuredUrl=p.videoState.url;
      const isLive=Boolean(p.videoState.isLive);
      // The playing event is not itself proof of a displayed frame. Keep the two metrics distinct.
      if(typeof v.requestVideoFrameCallback==='function'&&startedAt>0){
        v.requestVideoFrameCallback(()=>{
          if(activeUrlRef.current!==measuredUrl||latestParams.current.videoRef.current!==v||
             latestParams.current.streamLoadStartRef.current!==startedAt)return;
          recordPresentedFrameMetric(Date.now()-startedAt,isLive);
          markPlaybackTracePresentedFrame();
        });
      }
      quality.current = { url: measuredUrl, startupMs, clock: v.currentTime, played: 0,
        waitingSince: 0, rebufferMs: 0, sent: false };
    }
    if (p.showControlsRef.current) {
      p.scheduleHideControls();
    }
  };

  const onPause = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    if (e.currentTarget.dataset.riffanVodSeekHold === '1') return;
    quality.current.waitingSince = 0;
    p.clearBufferingIndicator();
    p.setLocalPlaying(false);
    if (p.controlsTimeoutRef.current) {
      clearTimeout(p.controlsTimeoutRef.current);
      p.controlsTimeoutRef.current = null;
    }
    p.showControlsRef.current = true;
    p.setShowControls(true);
    if (p.onProgressUpdate && !p.videoState.isLive && e.currentTarget.currentTime > 4) {
      p.lastProgressEmitRef.current = Date.now();
      p.onProgressUpdate(e.currentTarget.currentTime, e.currentTarget.duration || 0);
    }
  };

  const onVolumeChange = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    p.setIsMuted(e.currentTarget.muted || e.currentTarget.volume === 0);
    p.setVolume(e.currentTarget.volume);
  };

  const handleCloudCanvasClick = (e: React.MouseEvent<HTMLImageElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 1280);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 720);
    socketService.sendCloudBrowserInput({ type: 'click', x, y });
  };

  const handleCloudWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    socketService.sendCloudBrowserInput({ type: 'scroll', deltaY: Math.round(e.deltaY) });
  };

  const handleCloudNavigate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!p.cloudUrlInput.trim()) return;
    socketService.sendCloudBrowserInput({ type: 'navigate', url: p.cloudUrlInput.trim() });
  };

  const onProgress = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    if (p.videoState.isLive) return;
    const v = e.currentTarget;
    if (v.duration > 0) {
      useCineStore.getState().setPlayerBufferRatio(computeBufferedRatio(v.buffered, v.currentTime, v.duration));
    }
  };

  return {
    onLoadedMetadata,
    onEnded,
    onTimeUpdate,
    onProgress,
    onWaiting,
    onStalled,
    onPlaying,
    onPause,
    onVolumeChange,
    handleCloudCanvasClick,
    handleCloudWheel,
    handleCloudNavigate,
  };
}
