import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Camera,
  Loader2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  RotateCw,
  Scissors,
  Square,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  COLOR_GRADE_CSS,
  formatBytesCompact,
  formatTimecode,
  type MonitorLiveSource,
  type StudioActiveRecording,
  type StudioAspectRatio,
  type TimelineClipItem,
} from './studioTypes';

interface StudioProgramMonitorProps {
  aspectRatio: StudioAspectRatio;
  selectedClip: TimelineClipItem | null;
  previewAsset: {
    label: string;
    videoUrl: string;
    posterUrl?: string;
    durationSec: number;
  } | null;
  liveSource: MonitorLiveSource | null;
  resolvingLive?: boolean;
  liveResolveError?: string | null;
  monitorMode: 'timeline' | 'live';
  onChangeMonitorMode: (mode: 'timeline' | 'live') => void;
  activeRecordings: StudioActiveRecording[];
  currentTimeSec: number;
  onTimeUpdateSec: (sec: number) => void;
  onMarkIn: (sec: number) => void;
  onMarkOut: (sec: number) => void;
  onSplitAtPlayhead: (sec: number) => void;
  onStartRecordingFromLive: (source: MonitorLiveSource) => void;
  onStopRecording: (recId: string) => void;
  onCaptureMomentFromLive: (source: MonitorLiveSource) => void;
  bgmAudioUrl?: string | null;
  audioMixVolume?: number;
  seekRequest?: { sec: number; seq: number } | null;
  onClipEndedAdvance?: () => void;
}

export const StudioProgramMonitor: React.FC<StudioProgramMonitorProps> = ({
  aspectRatio,
  selectedClip,
  previewAsset,
  liveSource,
  resolvingLive = false,
  liveResolveError = null,
  monitorMode,
  onChangeMonitorMode,
  activeRecordings,
  currentTimeSec,
  onTimeUpdateSec,
  onMarkIn,
  onMarkOut,
  onSplitAtPlayhead,
  onStartRecordingFromLive,
  onStopRecording,
  onCaptureMomentFromLive,
  bgmAudioUrl = null,
  audioMixVolume = 0.25,
  seekRequest = null,
  onClipEndedAdvance,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const autoAdvancePlayRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [needsTapToPlay, setNeedsTapToPlay] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);

  const isLiveMode = monitorMode === 'live' && Boolean(liveSource);
  const activeUrl = isLiveMode
    ? resolvingLive
      ? ''
      : liveSource?.streamUrl || ''
    : previewAsset?.videoUrl || selectedClip?.previewVideoUrl || '';

  const activePoster = isLiveMode
    ? undefined
    : previewAsset?.posterUrl || selectedClip?.posterUrl;

  const activeGrade = !isLiveMode && selectedClip ? selectedClip.colorGrade : 'natural';
  const activeOverlayTitle = !isLiveMode && selectedClip ? selectedClip.overlayTitle : '';
  const activeSubtitleText = !isLiveMode && selectedClip ? selectedClip.subtitleText : '';

  const runningRecording = activeRecordings.find((r) => r.status === 'recording') || null;
  const effectiveError = isLiveMode ? liveResolveError || liveError : liveError;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    setLiveError(null);
    setIsPlaying(false);
    setNeedsTapToPlay(false);

    if (!activeUrl) {
      setIsBuffering(false);
      video.removeAttribute('src');
      video.load();
      return;
    }

    const looksLikePlayableDirectFile = /\.(?:mp4|m4v|webm|mov)(\?|$)/i.test(activeUrl);
    const looksLikeHls =
      !looksLikePlayableDirectFile &&
      (liveSource?.streamMode === 'hls' ||
        /\.m3u8(\?|$)/i.test(activeUrl) ||
        /^\/api\/(?:hls-proxy|dvb-live|iptv\/live|providers\/live|belix\/stream|vod-manifest)\b/i.test(
          activeUrl
        ));

    let proxiedFallbackAttempted = false;
    let backupFallbackAttempted = false;
    let cancelled = false;

    const tryAutoPlay = () => {
      if (cancelled) return;
      void video
        .play()
        .then(() => {
          if (!cancelled) setNeedsTapToPlay(false);
        })
        .catch(() => {
          if (cancelled) return;
          // Mobile browsers block unmuted autoplay — retry muted automatically
          video.muted = true;
          setIsMuted(true);
          void video.play().catch(() => {
            if (!cancelled) {
              setNeedsTapToPlay(true);
              setIsBuffering(false);
            }
          });
        });
    };

    const handleFatalStreamFailure = (failedSrc: string) => {
      if (cancelled) return;
      const backupUrl = isLiveMode ? liveSource?.backupStreamUrl : null;
      if (!backupFallbackAttempted && backupUrl && backupUrl !== failedSrc) {
        backupFallbackAttempted = true;
        const backupHls =
          !/\.(?:mp4|m4v|webm|mov)(\?|$)/i.test(backupUrl);
        attachMedia(backupUrl, backupHls);
        return;
      }
      if (
        !proxiedFallbackAttempted &&
        /^https?:\/\//i.test(failedSrc) &&
        !failedSrc.includes('/api/hls-proxy') &&
        !/\.(?:mp4|m4v|webm|mov)(?:[?#]|$)/i.test(failedSrc)
      ) {
        proxiedFallbackAttempted = true;
        attachMedia(`/api/hls-proxy?url=${encodeURIComponent(failedSrc)}`, true);
        return;
      }
      setIsBuffering(false);
      setLiveError(
        isLiveMode
          ? 'No se pudo reproducir esta señal directa en el navegador. Prueba otro canal o graba con DVR.'
          : 'No se pudo cargar este vídeo en el monitor.'
      );
    };

    const attachMedia = (srcUrl: string, forceHls: boolean) => {
      if (cancelled) return;
      setIsBuffering(true);
      setLiveError(null);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (forceHls && Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 30,
        });
        hlsRef.current = hls;
        hls.loadSource(srcUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          tryAutoPlay();
        });
        hls.on(Hls.Events.ERROR, (_ev, data) => {
          if (!data.fatal) return;
          handleFatalStreamFailure(srcUrl);
        });
      } else {
        video.src = srcUrl;
        video.load();
        if (isLiveMode) {
          tryAutoPlay();
        }
      }
    };

    attachMedia(activeUrl, looksLikeHls);

    return () => {
      cancelled = true;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [activeUrl, isLiveMode, liveSource?.backupStreamUrl, liveSource?.streamMode]);

  // Apply playbackRate & volume on timeline clip change
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (isLiveMode) {
      video.playbackRate = 1;
      video.volume = 1;
      return;
    }
    if (selectedClip) {
      video.playbackRate = selectedClip.speed || 1;
      video.volume = Math.min(1, Math.max(0, selectedClip.volume ?? 1));
    }
  }, [isLiveMode, selectedClip]);

  // Seek to inSec when switching timeline clip (and auto-play if advancing sequence)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || isLiveMode || !selectedClip) return;
    const targetIn = Math.max(0, selectedClip.inSec || 0);
    if (Math.abs(video.currentTime - targetIn) > 0.35 && video.readyState >= 1) {
      video.currentTime = targetIn;
      onTimeUpdateSec(targetIn);
    }
    if (autoAdvancePlayRef.current && video.readyState >= 1) {
      autoAdvancePlayRef.current = false;
      void video.play().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClip?.uid, isLiveMode]);

  // Clamp paused playhead inside [inSec, outSec] when user adjusts trim sliders
  useEffect(() => {
    const video = videoRef.current;
    if (!video || isLiveMode || previewAsset || !selectedClip || isPlaying || video.readyState < 1) {
      return;
    }
    const minIn = Math.max(0, selectedClip.inSec || 0);
    const maxOut = Math.max(minIn + 0.1, selectedClip.outSec || selectedClip.durationSec || minIn + 0.1);
    if (video.currentTime < minIn - 0.1) {
      video.currentTime = minIn;
      onTimeUpdateSec(minIn);
    } else if (video.currentTime > maxOut + 0.1) {
      video.currentTime = maxOut;
      onTimeUpdateSec(maxOut);
    }
  }, [selectedClip?.inSec, selectedClip?.outSec, selectedClip?.durationSec, isLiveMode, previewAsset, isPlaying, onTimeUpdateSec]);

  // External seek requests (e.g. clicking filmstrip thumbnail in Timeline)
  useEffect(() => {
    if (!seekRequest || isLiveMode) return;
    const video = videoRef.current;
    if (!video || video.readyState < 1) return;
    const target = Math.max(0, seekRequest.sec);
    video.currentTime = target;
    onTimeUpdateSec(target);
  }, [seekRequest, isLiveMode, onTimeUpdateSec]);

  // Sync A1 BGM audio element volume, mute & pause state
  useEffect(() => {
    const bgm = bgmAudioRef.current;
    if (!bgm) return;
    bgm.volume = Math.max(0, Math.min(1, audioMixVolume ?? 0.25));
    bgm.muted = isMuted;
    if (isLiveMode || previewAsset || !bgmAudioUrl || !isPlaying) {
      bgm.pause();
    }
  }, [audioMixVolume, isMuted, isLiveMode, previewAsset, bgmAudioUrl, isPlaying]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video || !activeUrl) return;
    if (video.paused) {
      if (!isLiveMode && selectedClip && video.currentTime >= selectedClip.outSec - 0.1) {
        video.currentTime = selectedClip.inSec || 0;
      }
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const seekDelta = (delta: number) => {
    const video = videoRef.current;
    if (!video || !activeUrl) return;
    const next = Math.max(0, (video.currentTime || 0) + delta);
    video.currentTime = next;
    onTimeUpdateSec(next);
  };

  const shortcutCtxRef = useRef({
    togglePlay,
    seekDelta,
    onMarkIn,
    onMarkOut,
    isLiveMode,
    selectedClip,
    currentTimeSec,
  });
  shortcutCtxRef.current = {
    togglePlay,
    seekDelta,
    onMarkIn,
    onMarkOut,
    isLiveMode,
    selectedClip,
    currentTimeSec,
  };

  // NLE Keyboard Shortcuts (Space, J/K/L, I/O) bound once to avoid listener churn
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      const ctx = shortcutCtxRef.current;
      if (e.code === 'Space') {
        e.preventDefault();
        ctx.togglePlay();
      } else if (e.key.toLowerCase() === 'j') {
        ctx.seekDelta(-5);
      } else if (e.key.toLowerCase() === 'l') {
        ctx.seekDelta(5);
      } else if (e.key.toLowerCase() === 'k') {
        videoRef.current?.pause();
      } else if (e.key.toLowerCase() === 'i' && !ctx.isLiveMode && ctx.selectedClip) {
        ctx.onMarkIn(videoRef.current?.currentTime || ctx.currentTimeSec);
      } else if (e.key.toLowerCase() === 'o' && !ctx.isLiveMode && ctx.selectedClip) {
        ctx.onMarkOut(videoRef.current?.currentTime || ctx.currentTimeSec);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const frameBoxClass =
    aspectRatio === '9:16'
      ? 'aspect-[9/16] max-h-[340px] sm:max-h-[380px] mx-auto'
      : aspectRatio === '1:1'
      ? 'aspect-square max-h-[340px] sm:max-h-[380px] mx-auto'
      : 'aspect-video w-full max-h-[380px] mx-auto';

  return (
    <section className="bg-[#11131C] border border-white/[0.08] rounded-xl flex flex-col overflow-hidden">
      {/* Monitor Header */}
      <div className="px-3 py-2 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="inline-flex bg-[#090A0F] p-0.5 rounded-lg border border-white/[0.07] shrink-0">
            <button
              type="button"
              onClick={() => onChangeMonitorMode('timeline')}
              className={`h-7 px-2.5 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                !isLiveMode ? 'bg-violet-600 text-white font-semibold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Monitor
            </button>
            <button
              type="button"
              disabled={!liveSource}
              onClick={() => onChangeMonitorMode('live')}
              className={`h-7 px-2.5 rounded text-[11px] font-medium whitespace-nowrap inline-flex items-center gap-1 cursor-pointer disabled:opacity-35 ${
                isLiveMode ? 'bg-red-600 text-white font-semibold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Radio className="w-3 h-3 shrink-0" />
              <span>Directo</span>
            </button>
          </div>
          <span className="text-xs text-zinc-300 truncate max-w-[260px]">
            {isLiveMode
              ? liveSource?.title
              : previewAsset?.label || selectedClip?.label || 'Sin clip seleccionado'}
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
          <span className="text-zinc-100">{formatTimecode(currentTimeSec)}</span>
          {!isLiveMode && (durationSec > 0 || (selectedClip?.durationSec || 0) > 0) && (
            <span className="text-zinc-500">
              / {formatTimecode(durationSec || selectedClip?.durationSec || 0)}
            </span>
          )}
        </div>
      </div>

      {/* Active Recording Live Banner */}
      {runningRecording && (
        <div className="px-3 py-2 bg-red-950/55 border-b border-red-500/35 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-red-100 truncate">
                Grabando: {runningRecording.title}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-red-200/80">
                {formatTimecode(runningRecording.elapsedSec, false)} ·{' '}
                {formatBytesCompact(runningRecording.bytesWritten)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onStopRecording(runningRecording.id)}
            className="h-7 px-3 rounded-md bg-red-600 hover:bg-red-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Square className="w-3 h-3 fill-current" />
            <span>Detener y Guardar MP4</span>
          </button>
        </div>
      )}

      {/* Viewport */}
      <div className="bg-[#06070B] p-3 flex items-center justify-center min-h-[240px] sm:min-h-[300px]">
        <div
          className={`relative bg-black border border-white/[0.1] rounded-lg overflow-hidden flex items-center justify-center ${frameBoxClass}`}
        >
          {resolvingLive ? (
            <div className="text-center px-6 py-10 space-y-2">
              <Loader2 className="w-6 h-6 text-violet-400 animate-spin mx-auto" />
              <p className="text-xs font-medium text-zinc-200">
                Conectando señal en directo...
              </p>
              <p className="text-[11px] text-zinc-500 max-w-xs truncate">
                {liveSource?.title}
              </p>
            </div>
          ) : activeUrl ? (
            <video
              ref={videoRef}
              poster={activePoster}
              playsInline
              muted={isMuted}
              onLoadStart={() => setIsBuffering(true)}
              onWaiting={() => {
                setIsBuffering(true);
                bgmAudioRef.current?.pause();
              }}
              onCanPlay={() => setIsBuffering(false)}
              onPlaying={() => {
                setIsBuffering(false);
                setIsPlaying(true);
                setNeedsTapToPlay(false);
                if (!isLiveMode && !previewAsset && bgmAudioUrl && bgmAudioRef.current) {
                  void bgmAudioRef.current.play().catch(() => {});
                }
              }}
              onPlay={() => {
                setIsPlaying(true);
                setNeedsTapToPlay(false);
                if (!isLiveMode && !previewAsset && bgmAudioUrl && bgmAudioRef.current) {
                  void bgmAudioRef.current.play().catch(() => {});
                }
              }}
              onPause={() => {
                setIsPlaying(false);
                bgmAudioRef.current?.pause();
              }}
              onError={() => {
                setIsBuffering(false);
                bgmAudioRef.current?.pause();
                if (!liveError) {
                  setLiveError(
                    isLiveMode
                      ? 'Esta señal no responde en el navegador. Prueba otro canal o usa Grabar Directo (DVR).'
                      : 'No se pudo cargar este vídeo en el monitor.'
                  );
                }
              }}
              onLoadedMetadata={(e) => {
                const vid = e.currentTarget;
                setIsBuffering(false);
                setDurationSec(vid.duration || selectedClip?.durationSec || 0);
                if (!isLiveMode && !previewAsset && selectedClip && selectedClip.inSec > 0) {
                  vid.currentTime = selectedClip.inSec;
                }
                if (autoAdvancePlayRef.current) {
                  autoAdvancePlayRef.current = false;
                  void vid.play().catch(() => {});
                }
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime || 0;
                onTimeUpdateSec(t);
                if (!isLiveMode && !previewAsset && selectedClip && selectedClip.outSec > 0 && t >= selectedClip.outSec) {
                  e.currentTarget.pause();
                  bgmAudioRef.current?.pause();
                  if (onClipEndedAdvance) {
                    autoAdvancePlayRef.current = true;
                    onClipEndedAdvance();
                  }
                }
              }}
              style={{ filter: COLOR_GRADE_CSS[activeGrade] }}
              className="w-full h-full object-contain"
            />
          ) : (
            <div className="text-center px-6 py-10 space-y-2">
              <p className="text-sm font-medium text-zinc-300">
                Monitor preparado
              </p>
              <p className="text-xs text-zinc-500 max-w-sm">
                Carga un partido en directo, una película/serie o añade clips a la línea de tiempo para editar y exportar en MP4.
              </p>
            </div>
          )}

          <audio
            ref={bgmAudioRef}
            src={!isLiveMode && !previewAsset && bgmAudioUrl ? bgmAudioUrl : undefined}
            loop
            muted={isMuted}
            className="hidden"
          />

          {activeUrl && !resolvingLive && isBuffering && !effectiveError && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45">
              <div className="px-3 py-1.5 rounded-lg bg-black/80 border border-white/10 inline-flex items-center gap-2 text-xs text-zinc-200">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-400" />
                <span>Cargando vídeo...</span>
              </div>
            </div>
          )}

          {activeUrl && !resolvingLive && needsTapToPlay && !isPlaying && !effectiveError && (
            <button
              type="button"
              onClick={togglePlay}
              className="absolute inset-0 flex items-center justify-center bg-black/45 cursor-pointer"
            >
              <span className="h-11 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white inline-flex items-center gap-2 shadow-lg">
                <Play className="w-4 h-4 fill-current" />
                <span>Reproducir señal</span>
              </span>
            </button>
          )}

          {activeUrl && isPlaying && isMuted && (
            <button
              type="button"
              onClick={() => {
                const v = videoRef.current;
                setIsMuted(false);
                if (v) v.muted = false;
              }}
              className="absolute top-2.5 right-2.5 h-7 px-2.5 rounded-md bg-black/80 hover:bg-black border border-white/20 text-[11px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5 text-amber-300" />
              <span>Activar audio</span>
            </button>
          )}

          {/* Live Aspect Safe Frame & Lower-Third Preview */}
          {activeUrl && activeOverlayTitle && !isLiveMode && (
            <div className="pointer-events-none absolute top-3 left-3 max-w-[78%] px-2.5 py-1 rounded bg-black/75 border border-white/15 text-[11px] font-semibold text-white">
              {activeOverlayTitle}
            </div>
          )}
          {activeUrl && activeSubtitleText && !isLiveMode && (
            <div className="pointer-events-none absolute bottom-4 inset-x-4 flex justify-center">
              <span className="px-3 py-1 rounded bg-black/80 text-xs font-medium text-white text-center max-w-[90%] leading-snug">
                {activeSubtitleText}
              </span>
            </div>
          )}
          {effectiveError && (
            <div className="absolute inset-x-3 bottom-3 px-3 py-2 rounded-lg bg-amber-950/90 border border-amber-500/40 text-[11px] text-amber-100">
              {effectiveError}
            </div>
          )}
        </div>
      </div>

      {/* Hardware Transport Deck */}
      <div className="px-3 py-2 border-t border-white/[0.08] bg-[#0D0F17] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!activeUrl}
            onClick={() => seekDelta(-5)}
            title="Retroceder 5s (J)"
            className="h-8 px-2.5 rounded-md bg-white/[0.05] hover:bg-white/[0.11] disabled:opacity-35 text-xs font-mono text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>5s</span>
          </button>
          <button
            type="button"
            disabled={!activeUrl}
            onClick={togglePlay}
            title="Reproducir / Pausar (Espacio)"
            className="h-8 w-10 rounded-md bg-violet-600 hover:bg-violet-500 disabled:opacity-35 text-white flex items-center justify-center cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
          <button
            type="button"
            disabled={!activeUrl}
            onClick={() => seekDelta(5)}
            title="Avanzar 5s (L)"
            className="h-8 px-2.5 rounded-md bg-white/[0.05] hover:bg-white/[0.11] disabled:opacity-35 text-xs font-mono text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>5s</span>
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const v = videoRef.current;
              const next = !isMuted;
              setIsMuted(next);
              if (v) v.muted = next;
            }}
            aria-label={isMuted ? 'Activar audio' : 'Silenciar monitor'}
            className="h-8 w-8 rounded-md bg-white/[0.05] hover:bg-white/[0.11] text-zinc-300 flex items-center justify-center cursor-pointer"
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        {isLiveMode && liveSource ? (
          <div className="flex items-center gap-1.5">
            {!runningRecording && (
              <button
                type="button"
                onClick={() => onStartRecordingFromLive(liveSource)}
                className="h-8 px-3 rounded-md bg-red-600 hover:bg-red-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Video className="w-3.5 h-3.5" />
                <span>Grabar Directo (DVR)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onCaptureMomentFromLive(liveSource)}
              className="h-8 px-3 rounded-md bg-violet-600/25 hover:bg-violet-600/40 border border-violet-400/40 text-xs font-semibold text-violet-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Capturar Gol / Momento (28s)</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!selectedClip}
              onClick={() => onMarkIn(currentTimeSec)}
              title="Marcar Entrada [I]"
              className="h-8 px-2.5 rounded-md bg-white/[0.05] hover:bg-white/[0.11] disabled:opacity-35 text-xs font-mono text-zinc-200 cursor-pointer"
            >
              [I] Entrada
            </button>
            <button
              type="button"
              disabled={!selectedClip}
              onClick={() => onMarkOut(currentTimeSec)}
              title="Marcar Salida [O]"
              className="h-8 px-2.5 rounded-md bg-white/[0.05] hover:bg-white/[0.11] disabled:opacity-35 text-xs font-mono text-zinc-200 cursor-pointer"
            >
              [O] Salida
            </button>
            <button
              type="button"
              disabled={!selectedClip}
              onClick={() => onSplitAtPlayhead(currentTimeSec)}
              title="Dividir clip en el punto actual"
              className="h-8 px-2.5 rounded-md bg-white/[0.05] hover:bg-white/[0.11] disabled:opacity-35 text-xs text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5 text-violet-300" />
              <span>Cortar aquí</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
