import React, { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  buildCleanHlsConfig,
  computeBufferedAheadSec,
  formatTimeSec,
  selectNextFailoverTrackIndex,
  shouldFailoverOnStallBurst,
  shouldFailoverOnTimeoutBurst,
} from './hlsPlayerConfig';
import type {
  CleanVodLiveStats,
  CleanVodSubtitle,
  CleanVodTrack,
} from './types';

interface QualityOption {
  index: number;
  label: string;
}

interface CleanVodPlayerProps {
  title: string;
  tracks: CleanVodTrack[];
  subtitles: CleanVodSubtitle[];
  activeTrackIndex: number;
  onChangeTrack: (nextIndex: number) => void;
  onRequestAlternatives?: (excludeHost: string, reason: string) => void;
  loadingAlternatives?: boolean;
  onLog: (level: 'info' | 'warn' | 'error', message: string) => void;
}

const INITIAL_STATS: CleanVodLiveStats = {
  state: 'loading',
  resolution: '—',
  bufferedSec: 0,
  ttffMs: null,
  lastFragMs: null,
  lastFragCache: '—',
  errorsCount: 0,
  lastError: '',
  currentTimeSec: 0,
  durationSec: 0,
};

export const CleanVodPlayer: React.FC<CleanVodPlayerProps> = ({
  title,
  tracks,
  subtitles,
  activeTrackIndex,
  onChangeTrack,
  onRequestAlternatives,
  loadingAlternatives = false,
  onLog,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const failedIndicesRef = useRef<Set<number>>(new Set());
  const startTimeRef = useRef<number>(Date.now());
  const firstFrameLoggedRef = useRef<boolean>(false);
  const mediaRecoveriesRef = useRef<number>(0);
  const stallTimestampsRef = useRef<number[]>([]);
  const timeoutTimestampsRef = useRef<number[]>([]);
  const altRequestedForHostRef = useRef<string | null>(null);
  const resumeTimeRef = useRef<number>(0);
  const directFailedIdsRef = useRef<Set<string>>(new Set());
  const onRequestAlternativesRef = useRef(onRequestAlternatives);
  useEffect(() => {
    onRequestAlternativesRef.current = onRequestAlternatives;
  }, [onRequestAlternatives]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [qualities, setQualities] = useState<QualityOption[]>([]);
  const [activeQuality, setActiveQuality] = useState<number>(-1);
  const [activeSubtitleIdx, setActiveSubtitleIdx] = useState<number>(-1);
  const [bufferedPercent, setBufferedPercent] = useState(0);
  const [stats, setStats] = useState<CleanVodLiveStats>(INITIAL_STATS);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [transportMode, setTransportMode] = useState<'direct' | 'proxy'>('direct');

  const activeTrack = tracks[activeTrackIndex] || tracks[0] || null;
  const usingDirectSegs =
    Boolean(activeTrack?.kind === 'hls' && activeTrack.directProxyUrl) &&
    transportMode === 'direct' &&
    !directFailedIdsRef.current.has(activeTrack?.id || '');
  const activePlaybackUrl =
    usingDirectSegs && activeTrack?.directProxyUrl
      ? activeTrack.directProxyUrl
      : activeTrack?.proxyUrl || '';

  useEffect(() => {
    failedIndicesRef.current = new Set();
    directFailedIdsRef.current = new Set();
    resumeTimeRef.current = 0;
    setTransportMode('direct');
  }, [tracks]);

  const tryFailover = useCallback(
    (reason: string) => {
      failedIndicesRef.current.add(activeTrackIndex);
      const nextIdx = selectNextFailoverTrackIndex(
        tracks,
        activeTrackIndex,
        failedIndicesRef.current
      );
      if (nextIdx !== null) {
        const nextTrack = tracks[nextIdx];
        onLog('warn', `Fallo (${reason}). Cambiando a ${nextTrack.label} (${nextTrack.host}).`);
        onChangeTrack(nextIdx);
        return;
      }
      setFatalError(`No quedan servidores alternativos activos (${reason}).`);
      setStats((prev) => ({
        ...prev,
        state: 'error',
        errorsCount: prev.errorsCount + 1,
        lastError: reason,
      }));
      onLog('error', `Sin fuentes restantes tras error: ${reason}`);
    },
    [activeTrackIndex, onChangeTrack, onLog, tracks]
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeTrack) return;

    startTimeRef.current = Date.now();
    firstFrameLoggedRef.current = false;
    mediaRecoveriesRef.current = 0;
    stallTimestampsRef.current = [];
    timeoutTimestampsRef.current = [];
    altRequestedForHostRef.current = null;
    setFatalError(null);
    setQualities([]);
    setActiveQuality(-1);
    setStats({
      ...INITIAL_STATS,
      state: 'loading',
    });

    const modeLabel = usingDirectSegs ? 'DIRECTO' : 'PROXY';
    onLog(
      'info',
      `Cargando ${activeTrack.label} (${activeTrack.kind.toUpperCase()} · ${modeLabel} · ${activeTrack.host})`
    );

    const destroyCurrentHls = () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };

    const tryAutoPlay = () => {
      void video.play().catch(() => {
        setIsPlaying(false);
      });
    };

    if (activeTrack.kind === 'mp4') {
      destroyCurrentHls();
      video.src = activeTrack.proxyUrl;
      video.load();
      tryAutoPlay();
      return () => {
        video.removeAttribute('src');
        video.load();
      };
    }

    if (Hls.isSupported()) {
      destroyCurrentHls();
      const hls = new Hls(buildCleanHlsConfig());
      hlsRef.current = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        const levels: QualityOption[] = data.levels.map((lvl, idx) => ({
          index: idx,
          label: lvl.height ? `${lvl.height}p` : `Nivel ${idx + 1}`,
        }));
        setQualities(levels);
        setActiveQuality(-1);
        if (resumeTimeRef.current > 1) {
          const target = resumeTimeRef.current;
          resumeTimeRef.current = 0;
          video.currentTime = target;
        }
        onLog('info', `Manifiesto listo (${levels.length} calidades). Iniciando reproducción.`);
        tryAutoPlay();
      });

      hls.on(Hls.Events.FRAG_LOADED, (_evt, data) => {
        const loadStats = data.frag?.stats;
        const durationMs =
          loadStats && loadStats.loading.end >= loadStats.loading.start
            ? Math.round(loadStats.loading.end - loadStats.loading.start)
            : null;
        let cacheTag = usingDirectSegs ? 'DIR' : 'NET';
        if (!usingDirectSegs) {
          const resp = data.networkDetails as XMLHttpRequest | Response | undefined;
          if (resp && typeof (resp as XMLHttpRequest).getResponseHeader === 'function') {
            cacheTag = (resp as XMLHttpRequest).getResponseHeader('X-CleanVod-Cache') || 'MISS';
            const warn = (resp as XMLHttpRequest).getResponseHeader('X-CleanVod-Warning');
            if (warn) {
              onLog('warn', `Aviso origen en segmento #${data.frag.sn}: ${warn}`);
            }
          }
        }
        setStats((prev) => ({
          ...prev,
          lastFragMs: durationMs ?? prev.lastFragMs,
          lastFragCache: cacheTag,
        }));
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        const code = data.response?.code;
        const detail = code ? `${data.details} (HTTP ${code})` : data.details;

        if (!data.fatal) {
          if (
            usingDirectSegs &&
            (data.details === Hls.ErrorDetails.FRAG_LOAD_ERROR ||
              data.details === Hls.ErrorDetails.KEY_LOAD_ERROR) &&
            (!code || code === 0 || code === 403)
          ) {
            directFailedIdsRef.current.add(activeTrack.id);
            resumeTimeRef.current = video.currentTime || 0;
            onLog(
              'info',
              `El host ${activeTrack.host} requiere cabeceras de origen (${detail}). Cambiando al instante a Proxy.`
            );
            setTransportMode('proxy');
            return;
          }
          if (
            data.details === Hls.ErrorDetails.BUFFER_SEEK_OVER_HOLE ||
            data.details === Hls.ErrorDetails.BUFFER_NUDGE_ON_STALL
          ) {
            onLog('info', `Ajuste de búfer: ${detail}`);
            return;
          }
          if (data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR) {
            onLog('warn', `Rebúfer detectado: ${detail}`);
            setStats((prev) => ({
              ...prev,
              state: 'buffering',
              errorsCount: prev.errorsCount + 1,
              lastError: detail,
            }));
            const now = Date.now();
            const burst = shouldFailoverOnStallBurst([...stallTimestampsRef.current, now], now);
            stallTimestampsRef.current = burst.pruned;
            if (burst.shouldFailover) {
              const hasBackup =
                selectNextFailoverTrackIndex(
                  tracks,
                  activeTrackIndex,
                  new Set([...failedIndicesRef.current, activeTrackIndex])
                ) !== null;
              if (hasBackup) {
                stallTimestampsRef.current = [];
                tryFailover('rebúfer crónico (3 cortes)');
              } else if (
                onRequestAlternativesRef.current &&
                altRequestedForHostRef.current !== activeTrack.host
              ) {
                stallTimestampsRef.current = [];
                altRequestedForHostRef.current = activeTrack.host;
                onLog(
                  'warn',
                  `Rebúfer crónico en ${activeTrack.host}. Buscando otro servidor distinto…`
                );
                onRequestAlternativesRef.current(activeTrack.host, 'rebúfer crónico (3 cortes)');
              }
            }
          } else {
            onLog('warn', `Recuperando: ${detail}`);
            setStats((prev) => ({
              ...prev,
              errorsCount: prev.errorsCount + 1,
              lastError: detail,
            }));
            if (data.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT) {
              const now = Date.now();
              const burst = shouldFailoverOnTimeoutBurst(
                [...timeoutTimestampsRef.current, now],
                now
              );
              timeoutTimestampsRef.current = burst.pruned;
              if (burst.shouldFailover) {
                const hasBackup =
                  selectNextFailoverTrackIndex(
                    tracks,
                    activeTrackIndex,
                    new Set([...failedIndicesRef.current, activeTrackIndex])
                  ) !== null;
                if (hasBackup) {
                  timeoutTimestampsRef.current = [];
                  tryFailover('tiempos agotados repetidos (fragLoadTimeOut)');
                } else if (
                  onRequestAlternativesRef.current &&
                  altRequestedForHostRef.current !== activeTrack.host
                ) {
                  timeoutTimestampsRef.current = [];
                  altRequestedForHostRef.current = activeTrack.host;
                  onLog(
                    'warn',
                    `Tiempos agotados repetidos en ${activeTrack.host}. Buscando otro servidor distinto…`
                  );
                  onRequestAlternativesRef.current(activeTrack.host, 'fragLoadTimeOut repetido');
                }
              }
            }
          }
          return;
        }

        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveriesRef.current < 2) {
          mediaRecoveriesRef.current += 1;
          onLog('warn', `Error de decodificación (${detail}), recuperando (${mediaRecoveriesRef.current}/2).`);
          hls.recoverMediaError();
          return;
        }

        if (
          usingDirectSegs &&
          data.type === Hls.ErrorTypes.NETWORK_ERROR &&
          (data.details === Hls.ErrorDetails.FRAG_LOAD_ERROR ||
            data.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT ||
            data.details === Hls.ErrorDetails.KEY_LOAD_ERROR ||
            code === 0 ||
            code === 403)
        ) {
          directFailedIdsRef.current.add(activeTrack.id);
          resumeTimeRef.current = video.currentTime || 0;
          onLog(
            'warn',
            `Segmentos directos bloqueados o lentos (${detail}) en ${activeTrack.host}. Pasando a Proxy sin cambiar de servidor.`
          );
          setTransportMode('proxy');
          return;
        }

        onLog('error', `Error fatal HLS: ${detail}`);
        tryFailover(detail);
      });

      hls.loadSource(activePlaybackUrl);
      hls.attachMedia(video);

      return () => {
        destroyCurrentHls();
      };
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = activePlaybackUrl;
      video.load();
      tryAutoPlay();
      return () => {
        video.removeAttribute('src');
        video.load();
      };
    }

    setFatalError('Este navegador no soporta reproducción HLS.');
    setStats((prev) => ({ ...prev, state: 'error', lastError: 'HLS unsupported' }));
    return undefined;
  }, [activePlaybackUrl, activeTrack, activeTrackIndex, onLog, tracks, tryFailover, usingDirectSegs]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const updateProgress = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      const ahead = computeBufferedAheadSec(video);
      let bufPct = 0;
      if (dur > 0 && video.buffered.length > 0) {
        bufPct = Math.min(100, (video.buffered.end(video.buffered.length - 1) / dur) * 100);
      }
      setBufferedPercent(bufPct);
      const resText =
        video.videoWidth > 0 && video.videoHeight > 0
          ? `${video.videoWidth}×${video.videoHeight}`
          : '—';
      setStats((prev) => ({
        ...prev,
        resolution: resText,
        bufferedSec: Number(ahead.toFixed(1)),
        currentTimeSec: video.currentTime,
        durationSec: dur,
      }));
    };

    const onPlay = () => {
      setIsPlaying(true);
      setStats((prev) => ({ ...prev, state: 'playing' }));
    };
    const onPause = () => {
      setIsPlaying(false);
      setStats((prev) => (prev.state === 'error' ? prev : { ...prev, state: 'paused' }));
    };
    const onWaiting = () => {
      setStats((prev) => (prev.state === 'error' ? prev : { ...prev, state: 'buffering' }));
    };
    const onPlaying = () => {
      setIsPlaying(true);
      const ttff = firstFrameLoggedRef.current ? null : Date.now() - startTimeRef.current;
      if (!firstFrameLoggedRef.current) {
        firstFrameLoggedRef.current = true;
        onLog('info', `Primer fotograma en ${((ttff || 0) / 1000).toFixed(2)} s.`);
      }
      setStats((prev) => ({
        ...prev,
        state: 'playing',
        ttffMs: ttff !== null ? ttff : prev.ttffMs,
      }));
      updateProgress();
    };
    const onError = () => {
      const mediaErr = video.error?.message || `MediaError code ${video.error?.code || 'unknown'}`;
      if (activeTrack?.kind === 'mp4') {
        tryFailover(mediaErr);
      }
    };

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('timeupdate', updateProgress);
    video.addEventListener('progress', updateProgress);
    video.addEventListener('loadedmetadata', updateProgress);
    video.addEventListener('error', onError);

    return () => {
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('timeupdate', updateProgress);
      video.removeEventListener('progress', updateProgress);
      video.removeEventListener('loadedmetadata', updateProgress);
      video.removeEventListener('error', onError);
    };
  }, [activeTrack?.kind, onLog, tryFailover]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  }, []);

  const seekBy = useCallback((deltaSec: number) => {
    const video = videoRef.current;
    if (!video) return;
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
    video.currentTime = Math.max(0, Math.min(dur, video.currentTime + deltaSec));
  }, []);

  const handleScrub = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Number(e.target.value);
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  }, []);

  const handleVolume = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    const next = Number(e.target.value);
    setVolume(next);
    if (video) {
      video.volume = next;
      video.muted = next === 0;
      setIsMuted(next === 0);
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const handleQualityChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = Number(e.target.value);
    setActiveQuality(val);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = val;
    }
  }, []);

  const handleSubtitleChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    const idx = Number(e.target.value);
    setActiveSubtitleIdx(idx);
    const video = videoRef.current;
    if (!video) return;
    for (let i = 0; i < video.textTracks.length; i++) {
      video.textTracks[i].mode = i === idx ? 'showing' : 'disabled';
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekBy(10);
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [seekBy, toggleFullscreen, toggleMute, togglePlay]);

  const progressMax = stats.durationSec > 0 ? stats.durationSec : 1;
  const healthTone =
    stats.state === 'error'
      ? 'text-rose-400'
      : stats.state === 'buffering'
        ? 'text-amber-400'
        : stats.state === 'playing'
          ? 'text-emerald-400'
          : 'text-zinc-300';

  return (
    <div className="w-full space-y-3">
      <div
        ref={containerRef}
        className="relative aspect-video w-full overflow-hidden rounded-xl border border-zinc-800 bg-black shadow-2xl"
        data-testid="clean-vod-player-stage"
        data-player-state={stats.state}
      >
        <video
          ref={videoRef}
          className="h-full w-full bg-black object-contain"
          playsInline
          preload="auto"
          crossOrigin="anonymous"
          onClick={togglePlay}
          aria-label={`Vídeo: ${title}`}
        >
          {subtitles.map((sub, idx) => (
            <track
              key={sub.id}
              kind="subtitles"
              label={sub.label}
              srcLang={sub.lang}
              src={sub.proxyUrl}
              default={idx === activeSubtitleIdx}
            />
          ))}
        </video>

        {(stats.state === 'loading' || stats.state === 'buffering') && !fatalError && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
            <div className="flex items-center gap-2.5 rounded-lg border border-zinc-700/80 bg-zinc-950/90 px-4 py-2 text-xs font-medium text-zinc-100">
              <span className="h-2.5 w-2.5 animate-ping rounded-full bg-emerald-400" />
              {stats.state === 'loading' ? 'Cargando señal…' : 'Llenando búfer…'}
            </div>
          </div>
        )}

        {fatalError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-zinc-950/92 p-6 text-center">
            <p className="max-w-md text-sm font-medium text-rose-300">{fatalError}</p>
            <button
              type="button"
              onClick={() => {
                failedIndicesRef.current.clear();
                setFatalError(null);
                onChangeTrack(0);
              }}
              className="rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white"
            >
              Reintentar desde el inicio
            </button>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/80 p-3 space-y-2.5">
        <div className="flex items-center gap-3">
          <span className="w-12 text-right font-mono text-xs tabular-nums text-zinc-300">
            {formatTimeSec(stats.currentTimeSec)}
          </span>
          <div className="relative flex flex-1 items-center">
            <div className="pointer-events-none absolute h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full bg-zinc-600 transition-all duration-150"
                style={{ width: `${bufferedPercent}%` }}
              />
            </div>
            <input
              type="range"
              aria-label="Posición de reproducción"
              min={0}
              max={progressMax}
              step={0.5}
              value={Math.min(stats.currentTimeSec, progressMax)}
              onChange={handleScrub}
              className="relative z-10 h-4 w-full cursor-pointer appearance-none bg-transparent accent-emerald-400"
            />
          </div>
          <span className="w-12 font-mono text-xs tabular-nums text-zinc-400">
            {formatTimeSec(stats.durationSec)}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100 text-zinc-950 transition hover:bg-white"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => seekBy(-10)}
              aria-label="Retroceder 10 segundos"
              className="flex h-9 items-center gap-1 rounded-lg border border-zinc-700 px-2.5 text-xs text-zinc-200 transition hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>10s</span>
            </button>
            <button
              type="button"
              onClick={() => seekBy(10)}
              aria-label="Avanzar 10 segundos"
              className="flex h-9 items-center gap-1 rounded-lg border border-zinc-700 px-2.5 text-xs text-zinc-200 transition hover:bg-zinc-800"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>10s</span>
            </button>
            <div className="ml-1 flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 text-zinc-200 transition hover:bg-zinc-800"
              >
                {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <input
                type="range"
                aria-label="Volumen"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={handleVolume}
                className="hidden w-20 cursor-pointer accent-zinc-100 sm:block"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {qualities.length > 1 && (
              <label className="flex items-center gap-1.5 text-xs text-zinc-400">
                <span className="sr-only">Calidad</span>
                <select
                  aria-label="Calidad de vídeo"
                  value={activeQuality}
                  onChange={handleQualityChange}
                  className="h-9 rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-xs text-zinc-200"
                >
                  <option value={-1}>Auto</option>
                  {qualities.map((q) => (
                    <option key={q.index} value={q.index}>
                      {q.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {subtitles.length > 0 && (
              <label className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Subtitles className="h-3.5 w-3.5" />
                <select
                  aria-label="Subtítulos"
                  value={activeSubtitleIdx}
                  onChange={handleSubtitleChange}
                  className="h-9 rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-xs text-zinc-200"
                >
                  <option value={-1}>Sin subtítulos</option>
                  {subtitles.map((s, idx) => (
                    <option key={s.id} value={idx}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {activeTrack?.kind === 'hls' && activeTrack.directProxyUrl && (
              <button
                type="button"
                onClick={() => {
                  const v = videoRef.current;
                  resumeTimeRef.current = v ? v.currentTime : 0;
                  if (usingDirectSegs) {
                    directFailedIdsRef.current.add(activeTrack.id);
                    setTransportMode('proxy');
                  } else {
                    directFailedIdsRef.current.delete(activeTrack.id);
                    setTransportMode('direct');
                  }
                }}
                title="Directo descarga segmentos desde tu dispositivo; Proxy pasa por el servidor"
                className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition ${
                  usingDirectSegs
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                    : 'border-zinc-700 text-zinc-200 hover:bg-zinc-800'
                }`}
              >
                <span>{usingDirectSegs ? 'Modo: Directo' : 'Modo: Proxy'}</span>
              </button>
            )}

            {tracks.length > 1 && (
              <button
                type="button"
                onClick={() => tryFailover('cambio manual')}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-zinc-700 px-3 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
              >
                <SkipForward className="h-3.5 w-3.5" />
                <span>Siguiente servidor</span>
              </button>
            )}

            {tracks.length <= 1 && onRequestAlternatives && activeTrack && (
              <button
                type="button"
                disabled={loadingAlternatives}
                onClick={() => {
                  altRequestedForHostRef.current = activeTrack.host;
                  onRequestAlternatives(activeTrack.host, 'búsqueda manual');
                }}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-zinc-700 px-3 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-50"
              >
                <SkipForward className="h-3.5 w-3.5" />
                <span>{loadingAlternatives ? 'Buscando…' : 'Otro servidor'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 text-zinc-200 transition hover:bg-zinc-800"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div
          className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-zinc-800 pt-2 font-mono text-[11px] sm:grid-cols-6"
          data-testid="clean-vod-metrics"
        >
          <div>
            <span className="text-zinc-500">Estado </span>
            <span className={`font-semibold uppercase ${healthTone}`}>{stats.state}</span>
          </div>
          <div>
            <span className="text-zinc-500">Búfer </span>
            <span className="text-zinc-200 tabular-nums">{stats.bufferedSec.toFixed(1)} s</span>
          </div>
          <div>
            <span className="text-zinc-500">Res </span>
            <span className="text-zinc-200 tabular-nums">{stats.resolution}</span>
          </div>
          <div>
            <span className="text-zinc-500">TTFF </span>
            <span className="text-zinc-200 tabular-nums">
              {stats.ttffMs !== null ? `${(stats.ttffMs / 1000).toFixed(2)} s` : '—'}
            </span>
          </div>
          <div>
            <span className="text-zinc-500">Seg </span>
            <span className="text-zinc-200 tabular-nums">
              {stats.lastFragMs !== null ? `${stats.lastFragMs} ms` : '—'} · {stats.lastFragCache}
            </span>
          </div>
          <div>
            <span className="text-zinc-500">Errores </span>
            <span className={stats.errorsCount > 0 ? 'text-amber-400 tabular-nums' : 'text-zinc-200 tabular-nums'}>
              {stats.errorsCount}
            </span>
          </div>
        </div>
      </div>

      {tracks.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-zinc-400">Servidores ({tracks.length}):</span>
          {tracks.map((tr, idx) => {
            const active = idx === activeTrackIndex;
            return (
              <button
                key={tr.id}
                type="button"
                onClick={() => onChangeTrack(idx)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs transition ${
                  active
                    ? 'border-emerald-400/70 bg-emerald-500/15 font-semibold text-emerald-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-white'
                }`}
              >
                {tr.label} · {tr.lang} · <span className="font-mono text-[10px] opacity-80">{tr.host}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
