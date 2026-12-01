import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Globe,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  Server,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { LiveChannel, MediaItem, StreamSource } from '../core';
import {
  resolveLiveStreamViaServer,
  resolveVodStreamViaServer,
} from '../cold-path';
import {
  detectStreamProtocol,
  HlsEngineController,
  hotMemoryStore,
  probeServerMirrorsParallel,
  selectNextHealthySourceIndex,
  toBrowserPlayableUrl,
  type HlsAudioTrackOption,
} from '../hot-path';
import { driftReconciler } from '../reconciler';

export interface PlayerLaunchTarget {
  readonly item: MediaItem;
  readonly channel?: LiveChannel;
  readonly season?: number;
  readonly episode?: number;
}

interface VideoPlayerStageProps {
  readonly target: PlayerLaunchTarget;
  readonly onClose: () => void;
  readonly onZapChannel?: (direction: 1 | -1) => void;
}

function formatClockSec(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec < 0) return '0:00';
  const s = Math.floor(totalSec);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function VideoPlayerStage({
  target,
  onClose,
  onZapChannel,
}: VideoPlayerStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<HlsEngineController | null>(null);
  const failedIndicesRef = useRef<Set<number>>(new Set());
  const hideTimerRef = useRef<number | null>(null);

  const [hudVisible, setHudVisible] = useState(true);
  const [statusPhase, setStatusPhase] = useState<'connecting' | 'playing' | 'error'>('connecting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sources, setSources] = useState<readonly StreamSource[]>(target.item.sources);
  const [activeIndex, setActiveIndex] = useState(0);
  const [embedUrl, setEmbedUrl] = useState<string | null>(null);
  const [audioTracks, setAudioTracks] = useState<readonly HlsAudioTrackOption[]>([]);
  const [selectedAudioId, setSelectedAudioId] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [openMenu, setOpenMenu] = useState<'none' | 'mirrors' | 'audio'>('none');
  const [reloadNonce, setReloadNonce] = useState(0);

  const hotSnapshot = useSyncExternalStore(
    hotMemoryStore.subscribe,
    hotMemoryStore.getSnapshot
  );

  const isLive = target.item.kind === 'live_channel' || target.item.kind === 'live_match';
  const effectiveMuted = hotSnapshot.playback.userMuted || hotSnapshot.playback.autoplayBlockedMute;

  const scheduleHudHide = useCallback(() => {
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
    }
    setHudVisible(true);
    if (openMenu !== 'none') return;
    hideTimerRef.current = window.setTimeout(() => {
      setHudVisible(false);
    }, 3000);
  }, [openMenu]);

  useEffect(() => {
    scheduleHudHide();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [scheduleHudHide, target.item.id, activeIndex]);

  const attachSourceIndex = useCallback(
    (
      pool: readonly StreamSource[],
      idx: number,
      abortSignal: AbortSignal
    ) => {
      const video = videoRef.current;
      const candidate = pool[idx];
      if (!video || !candidate || abortSignal.aborted) {
        setStatusPhase('error');
        setErrorMessage('No quedan servidores disponibles para este contenido.');
        return;
      }

      if (!hlsRef.current) {
        hlsRef.current = new HlsEngineController();
      }
      const controller = hlsRef.current;

      const rawUrl = candidate.resolvedStreamUrl || candidate.sourceUrl;
      const playableUrl = toBrowserPlayableUrl(rawUrl, candidate.referer);
      const protocol = detectStreamProtocol(playableUrl);

      setEmbedUrl(null);
      setActiveIndex(idx);
      setStatusPhase('connecting');
      setErrorMessage(null);
      setAudioTracks([]);

      const resumeEntry = hotMemoryStore.getSnapshot().progressById[target.item.id];
      const resumeSec = !isLive && resumeEntry && resumeEntry.positionSec > 5 ? resumeEntry.positionSec : 0;

      hotMemoryStore.startPlaybackSession({
        itemId: target.item.id,
        kind: target.item.kind,
        title: target.item.title,
        subtitle: target.item.subtitle,
        poster: target.item.poster,
        streamUrl: playableUrl,
        activeSourceIndex: idx,
        protocol,
        isLive,
        positionSec: resumeSec,
      });

      video.muted = hotMemoryStore.isEffectiveMuted();
      video.volume = hotMemoryStore.getPlaybackSnapshot().volume;

      controller.attach(video, rawUrl, {
        isLive,
        resumeTimeSec: resumeSec,
        referer: candidate.referer,
        onManifestReady: ({ audioTracks: tracks }) => {
          if (abortSignal.aborted) return;
          setAudioTracks(tracks);
          const currentAudio = controller.getInstance()?.audioTrack ?? 0;
          setSelectedAudioId(currentAudio);
        },
        onPlaying: () => {
          if (abortSignal.aborted) return;
          setStatusPhase('playing');
          setIsPlaying(true);
        },
        onRebuffer: () => {
          if (abortSignal.aborted) return;
          hotMemoryStore.pushTelemetry({
            kind: 'rebuffer',
            itemId: target.item.id,
            detail: candidate.label,
          });
        },
        onFatalError: () => {
          if (abortSignal.aborted) return;
          failedIndicesRef.current.add(idx);
          const nextIdx = selectNextHealthySourceIndex(pool, idx, failedIndicesRef.current);
          if (nextIdx !== null) {
            hotMemoryStore.pushTelemetry({
              kind: 'failover',
              itemId: target.item.id,
              detail: `${candidate.label}->${pool[nextIdx]?.label ?? nextIdx}`,
            });
            void driftReconciler.sealCheckpoint('onServerFailover');
            attachSourceIndex(pool, nextIdx, abortSignal);
          } else {
            setStatusPhase('error');
            setErrorMessage('Todos los servidores de respaldo fallaron.');
          }
        },
      });

      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          if (abortSignal.aborted) return;
          video.muted = true;
          hotMemoryStore.markAutoplayBlockedMute();
          void video.play().catch(() => undefined);
        });
      }
    },
    [isLive, target.item]
  );

  useEffect(() => {
    const ctrl = new AbortController();
    failedIndicesRef.current = new Set();
    setStatusPhase('connecting');
    setErrorMessage(null);
    setEmbedUrl(null);
    setOpenMenu('none');

    const bootPlayback = async () => {
      try {
        if (isLive) {
          const initialPool = target.item.sources;
          setSources(initialPool);

          const probePromise = probeServerMirrorsParallel(initialPool.slice(0, 4), {
            timeoutMs: 1400,
            parentSignal: ctrl.signal,
          }).catch(() => []);

          const serverRes = await resolveLiveStreamViaServer({
            channelId: target.channel?.id || target.item.id,
            title: target.item.title,
            sources: initialPool,
            signal: ctrl.signal,
          }).catch(() => null);

          if (ctrl.signal.aborted) return;

          const resolvedSources =
            serverRes && serverRes.sources.length > 0 ? serverRes.sources : initialPool;
          setSources(resolvedSources);

          let chosenIdx = 0;
          if (serverRes?.ok && serverRes.primaryUrl) {
            const matchIdx = resolvedSources.findIndex(
              (s) => (s.resolvedStreamUrl || s.sourceUrl) === serverRes.primaryUrl
            );
            if (matchIdx >= 0) chosenIdx = matchIdx;
          } else {
            const parallelProbes = await probePromise;
            if (ctrl.signal.aborted) return;
            const fastestProbe = parallelProbes.find((p) => p.ok);
            if (fastestProbe) {
              chosenIdx = Math.min(fastestProbe.index, Math.max(0, resolvedSources.length - 1));
            }
          }

          if (resolvedSources.length > 0) {
            attachSourceIndex(resolvedSources, chosenIdx, ctrl.signal);
          } else {
            setStatusPhase('error');
            setErrorMessage('Este canal no tiene fuentes activas.');
          }
          return;
        }

        const vodRes = await resolveVodStreamViaServer({
          item: target.item,
          season: target.season,
          episode: target.episode,
          preferLang: 'ES',
          signal: ctrl.signal,
        });

        if (ctrl.signal.aborted) return;

        if (!vodRes.ok) {
          setStatusPhase('error');
          setErrorMessage(vodRes.error || 'No se encontró un servidor válido para este título.');
          return;
        }

        const pool: StreamSource[] =
          vodRes.sources.length > 0
            ? [...vodRes.sources]
            : [
                {
                  id: `${target.item.id}-primary`,
                  label: 'Servidor Principal',
                  lang: 'ES',
                  quality: target.item.quality || 'HD',
                  sourceUrl: vodRes.primaryUrl,
                  resolvedStreamUrl: vodRes.primaryUrl,
                  protocol: vodRes.mode === 'direct' ? 'direct_mp4' : 'hls_vod',
                  health: 'up',
                },
              ];
        setSources(pool);

        if (vodRes.mode === 'embed') {
          setEmbedUrl(vodRes.primaryUrl);
          setStatusPhase('playing');
          setIsPlaying(true);
          return;
        }

        attachSourceIndex(pool, 0, ctrl.signal);
      } catch (err: unknown) {
        if (ctrl.signal.aborted) return;
        setStatusPhase('error');
        setErrorMessage(err instanceof Error ? err.message : 'Fallo de reproducción');
      }
    };

    void bootPlayback();

    return () => {
      ctrl.abort();
      hlsRef.current?.destroy();
    };
  }, [attachSourceIndex, isLive, reloadNonce, target]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlayPause = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => undefined);
    } else {
      video.pause();
      void driftReconciler.sealCheckpoint('onPause');
    }
    scheduleHudHide();
  };

  const toggleMute = () => {
    const video = videoRef.current;
    const nextMuted = !effectiveMuted;
    hotMemoryStore.setUserMutePreference(nextMuted);
    if (video) {
      video.muted = nextMuted;
      if (!nextMuted && video.volume === 0) {
        video.volume = 1;
      }
    }
    scheduleHudHide();
  };

  const handleSeek = (nextSec: number) => {
    const video = videoRef.current;
    if (!video || isLive) return;
    video.currentTime = nextSec;
    setCurrentTime(nextSec);
    hotMemoryStore.updatePlayback({ currentTimeSec: nextSec });
    scheduleHudHide();
  };

  const handleSwitchMirror = (idx: number) => {
    setOpenMenu('none');
    if (idx === activeIndex || !sources[idx]) return;
    const ctrl = new AbortController();
    failedIndicesRef.current.clear();
    attachSourceIndex(sources, idx, ctrl.signal);
    void driftReconciler.sealCheckpoint('onChannelSwitch');
  };

  const handleSelectAudio = (trackId: number) => {
    const hls = hlsRef.current?.getInstance();
    if (hls) {
      hls.audioTrack = trackId;
      setSelectedAudioId(trackId);
      hotMemoryStore.pushTelemetry({
        kind: 'audio_pick',
        itemId: target.item.id,
        detail: `track:${trackId}`,
      });
    }
    setOpenMenu('none');
  };

  const toggleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.().catch(() => undefined);
    } else {
      void document.exitFullscreen?.().catch(() => undefined);
    }
    scheduleHudHide();
  };

  const headerSubtitle = useMemo(() => {
    if (target.season && target.episode) {
      return `T${target.season} · E${target.episode} · ${target.item.subtitle || ''}`.replace(/\s·\s$/, '');
    }
    return target.item.subtitle || sources[activeIndex]?.label || '';
  }, [activeIndex, sources, target]);

  return (
    <div
      ref={stageRef}
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
      onMouseMove={scheduleHudHide}
      onClick={scheduleHudHide}
      role="region"
      aria-label={`Reproductor: ${target.item.title}`}
    >
      {/* Optimistic 0ms Backdrop while connecting */}
      {statusPhase === 'connecting' && (target.item.backdrop || target.item.poster) ? (
        <img
          src={target.item.backdrop || target.item.poster}
          alt=""
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      ) : null}

      {/* Top thin indeterminate loading bar */}
      {statusPhase === 'connecting' && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 h-0.5 overflow-hidden bg-white/15">
          <div className="rtv-loading-bar h-full w-1/3 bg-white" />
        </div>
      )}

      {/* Video Surface or Embed Fallback */}
      {embedUrl ? (
        <iframe
          src={embedUrl}
          title={target.item.title}
          className="h-full w-full border-0 bg-black"
          allow="autoplay; fullscreen; encrypted-media"
          allowFullScreen
        />
      ) : (
        <video
          ref={videoRef}
          className="h-full w-full bg-black object-contain"
          playsInline
          autoPlay
          onClick={(e) => {
            e.stopPropagation();
            if (hudVisible) {
              togglePlayPause();
            } else {
              scheduleHudHide();
            }
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            void driftReconciler.sealCheckpoint('onEnded');
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            setCurrentTime(v.currentTime);
            const dur = Number.isFinite(v.duration) ? v.duration : 0;
            setDuration(dur);
            if (!isLive && Math.floor(v.currentTime) % 5 === 0) {
              hotMemoryStore.updatePlayback({
                currentTimeSec: v.currentTime,
                durationSec: dur,
              });
              hotMemoryStore.recordWatchProgress({
                itemId: target.item.id,
                kind: target.item.kind,
                title: target.item.title,
                poster: target.item.poster,
                positionSec: v.currentTime,
                durationSec: dur,
                season: target.season,
                episode: target.episode,
                updatedUtcMs: Date.now(),
              });
            }
          }}
        />
      )}

      {/* Center Connecting / Error Overlay */}
      {statusPhase === 'error' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/80 px-6 text-center">
          <p className="max-w-md text-sm font-medium text-zinc-200">
            {errorMessage || 'No se pudo iniciar la reproducción.'}
          </p>
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              data-focusable="true"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex items-center gap-2 rounded-md bg-white px-4 py-2 text-xs font-semibold text-black"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Reintentar
            </button>
            <button
              type="button"
              data-focusable="true"
              onClick={onClose}
              className="rounded-md border border-white/20 bg-black px-4 py-2 text-xs font-semibold text-white"
            >
              Volver
            </button>
          </div>
        </div>
      )}

      {/* Auto-hiding HUD */}
      <div
        className={`pointer-events-none absolute inset-0 z-30 flex flex-col justify-between transition-opacity duration-200 ${
          hudVisible || statusPhase === 'error' ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Top Bar */}
        <div className="pointer-events-auto flex items-center justify-between gap-4 bg-gradient-to-b from-black/90 via-black/55 to-transparent px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              {isLive && (
                <span className="inline-flex items-center gap-1.5 font-mono-num text-xs font-semibold text-rose-400">
                  <span className="h-2 w-2 rounded-full bg-rose-500" aria-hidden="true" />
                  EN DIRECTO
                </span>
              )}
              <h2 className="truncate text-base font-bold text-white sm:text-lg">
                {target.item.title}
              </h2>
            </div>
            {headerSubtitle && (
              <p className="mt-0.5 truncate text-xs text-zinc-300">{headerSubtitle}</p>
            )}
          </div>

          <button
            type="button"
            data-focusable="true"
            aria-label="Cerrar reproductor"
            onClick={() => {
              void driftReconciler.sealCheckpoint('onChannelSwitch');
              hotMemoryStore.stopPlayback();
              onClose();
            }}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-white/15 bg-black/80 text-white hover:border-white/40"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Bottom Controls */}
        {!embedUrl && (
          <div
            className="pointer-events-auto bg-gradient-to-t from-black/95 via-black/75 to-transparent px-4 pb-5 pt-8 sm:px-6"
            onClick={(e) => e.stopPropagation()}
          >
            {!isLive && duration > 0 && (
              <div className="mb-3 flex items-center gap-3">
                <span className="font-mono-num text-xs text-zinc-300">
                  {formatClockSec(currentTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.floor(duration)}
                  value={Math.floor(currentTime)}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  aria-label="Progreso de reproducción"
                  className="h-1 flex-1 cursor-pointer accent-white"
                />
                <span className="font-mono-num text-xs text-zinc-400">
                  {formatClockSec(duration)}
                </span>
              </div>
            )}

            <div className="relative flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-focusable="true"
                  aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                  onClick={togglePlayPause}
                  className="flex h-10 w-10 items-center justify-center rounded-md bg-white text-black hover:bg-zinc-200"
                >
                  {isPlaying ? (
                    <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  data-focusable="true"
                  aria-label={effectiveMuted ? 'Activar sonido' : 'Silenciar'}
                  onClick={toggleMute}
                  className="flex h-10 w-10 items-center justify-center rounded-md border border-white/15 bg-black/80 text-white hover:border-white/40"
                >
                  {effectiveMuted ? (
                    <VolumeX className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>

                {onZapChannel && target.channel && (
                  <div className="ml-1 flex items-center gap-1">
                    <button
                      type="button"
                      data-focusable="true"
                      aria-label="Canal anterior"
                      onClick={() => onZapChannel(-1)}
                      className="flex h-10 w-9 items-center justify-center rounded-md border border-white/15 bg-black/80 text-zinc-200 hover:border-white/40 hover:text-white"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      data-focusable="true"
                      aria-label="Siguiente canal"
                      onClick={() => onZapChannel(1)}
                      className="flex h-10 w-9 items-center justify-center rounded-md border border-white/15 bg-black/80 text-zinc-200 hover:border-white/40 hover:text-white"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {statusPhase === 'connecting' && (
                  <span className="ml-2 text-xs text-zinc-300">
                    Conectando servidor {activeIndex + 1}/{Math.max(1, sources.length)}...
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {audioTracks.length > 1 && (
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => setOpenMenu((m) => (m === 'audio' ? 'none' : 'audio'))}
                    className="inline-flex h-10 items-center gap-1.5 rounded-md border border-white/15 bg-black/80 px-3 text-xs font-medium text-white hover:border-white/40"
                  >
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    Audio
                  </button>
                )}

                {sources.length > 0 && (
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => setOpenMenu((m) => (m === 'mirrors' ? 'none' : 'mirrors'))}
                    className="inline-flex h-10 items-center gap-1.5 rounded-md border border-white/15 bg-black/80 px-3 text-xs font-medium text-white hover:border-white/40"
                  >
                    <Server className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="max-w-[120px] truncate">
                      {sources[activeIndex]?.label || `Servidor ${activeIndex + 1}`}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  data-focusable="true"
                  aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
                  onClick={toggleFullscreen}
                  className="flex h-10 w-10 items-center justify-center rounded-md border border-white/15 bg-black/80 text-white hover:border-white/40"
                >
                  {isFullscreen ? (
                    <Minimize className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Maximize className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              {/* Mirror Popover */}
              {openMenu === 'mirrors' && (
                <div className="absolute bottom-14 right-0 z-40 w-72 rounded-lg border border-white/15 bg-[#0a0a0a] p-2 shadow-2xl">
                  <div className="mb-1 px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Servidores ({sources.length})
                  </div>
                  <div className="max-h-56 space-y-1 overflow-y-auto">
                    {sources.map((src, idx) => (
                      <button
                        key={`${src.id}-${idx}`}
                        type="button"
                        onClick={() => handleSwitchMirror(idx)}
                        className={`flex w-full items-center justify-between rounded px-2.5 py-2 text-left text-xs ${
                          idx === activeIndex
                            ? 'bg-white font-semibold text-black'
                            : 'text-zinc-200 hover:bg-white/10'
                        }`}
                      >
                        <span className="truncate">{src.label}</span>
                        <span className="ml-2 shrink-0 font-mono-num text-[11px] opacity-75">
                          {src.quality} · {src.lang}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Audio Track Popover */}
              {openMenu === 'audio' && (
                <div className="absolute bottom-14 right-12 z-40 w-60 rounded-lg border border-white/15 bg-[#0a0a0a] p-2 shadow-2xl">
                  <div className="mb-1 px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Pista de audio
                  </div>
                  <div className="max-h-48 space-y-1 overflow-y-auto">
                    {audioTracks.map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => handleSelectAudio(tr.id)}
                        className={`flex w-full items-center justify-between rounded px-2.5 py-2 text-left text-xs ${
                          tr.id === selectedAudioId
                            ? 'bg-white font-semibold text-black'
                            : 'text-zinc-200 hover:bg-white/10'
                        }`}
                      >
                        <span className="truncate">{tr.name}</span>
                        <span className="ml-2 font-mono-num text-[11px] uppercase opacity-75">
                          {tr.lang || 'UND'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
