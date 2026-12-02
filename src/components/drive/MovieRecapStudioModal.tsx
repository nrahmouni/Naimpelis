import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Clapperboard,
  CloudUpload,
  Download,
  Film,
  Loader2,
  Play,
  Search,
  Sparkles,
  Trash2,
  Tv,
  X,
  Zap,
} from 'lucide-react';
import type { CatalogMovie } from '../../types';
import {
  useDriveStore,
  type MovieRecapJobClient,
} from '../../store/useDriveStore';
import { GoogleSignInButton } from './GoogleSignInButton';
import { castMediaUrlToPairedTv } from '../../utils/tvCastHelper';
import { triggerHaptic } from '../../utils/haptics';

interface MovieRecapStudioModalProps {
  roomId?: string;
  hasConnectedSmartTv?: boolean;
  onPlayVideo?: (
    rawUrl: string,
    meta?: { title?: string; subtitle?: string; poster?: string }
  ) => void;
}

const AUDIO_OPTIONS = [
  { id: 'ES', label: 'Castellano (ES)' },
  { id: 'LAT', label: 'Latino (LAT)' },
  { id: 'VOSE', label: 'VOSE (Subtitulado)' },
  { id: 'EN', label: 'English (EN)' },
];

export const MovieRecapStudioModal: React.FC<MovieRecapStudioModalProps> = ({
  roomId,
  hasConnectedSmartTv = false,
  onPlayVideo,
}) => {
  const isOpen = useDriveStore((s) => s.movieRecapModalOpen);
  const seedMovie = useDriveStore((s) => s.movieRecapSeed);
  const closeModal = useDriveStore((s) => s.closeMovieRecapModal);
  const isDriveConnected = useDriveStore((s) => s.isConnected);
  const isConnectingDrive = useDriveStore((s) => s.isConnecting);
  const autoSaveToDrive = useDriveStore((s) => s.autoSaveToDrive);
  const connectDrive = useDriveStore((s) => s.connectDrive);
  const startMovieRecap = useDriveStore((s) => s.startMovieRecap);
  const refreshMovieRecapJobs = useDriveStore((s) => s.refreshMovieRecapJobs);
  const movieRecapJobs = useDriveStore((s) => s.movieRecapJobs);
  const deleteMovieRecap = useDriveStore((s) => s.deleteMovieRecap);
  const uploadUrlToDrive = useDriveStore((s) => s.uploadUrlToDrive);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<CatalogMovie[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedMovie, setSelectedMovie] = useState<CatalogMovie | null>(null);
  const [audioLang, setAudioLang] = useState('ES');
  const [partLayout, setPartLayout] = useState<'4_parts' | '5_parts'>('4_parts');
  const [speedMode, setSpeedMode] = useState<'turbo' | 'hd'>('turbo');
  const [submitting, setSubmitting] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [activeJobSnapshot, setActiveJobSnapshot] = useState<MovieRecapJobClient | null>(null);
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [uploadingKeys, setUploadingKeys] = useState<Record<string, boolean>>({});
  const [uploadedKeys, setUploadedKeys] = useState<Record<string, boolean>>({});
  const searchTimeoutRef = useRef<number | null>(null);
  const autoUploadTriggeredRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!isOpen) return;
    void refreshMovieRecapJobs();
    if (seedMovie) {
      setSelectedMovie(seedMovie);
      setSearchQuery(seedMovie.title || '');
      if (activeJobSnapshot && activeJobSnapshot.title !== seedMovie.title) {
        setActiveJobId(null);
        setActiveJobSnapshot(null);
        setPreviewVideoUrl(null);
      }
    }
    setStatusMessage(null);
  }, [isOpen, seedMovie, refreshMovieRecapJobs]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, closeModal]);

  const runMovieSearch = useCallback(async (q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    try {
      const res = await fetch(
        `/api/catalog/search?query=${encodeURIComponent(trimmed)}&mediaType=movie&lang=es`
      );
      if (res.ok) {
        const data = (await res.json()) as { results?: CatalogMovie[]; items?: CatalogMovie[] };
        const items = Array.isArray(data.results)
          ? data.results
          : Array.isArray(data.items)
            ? data.items
            : [];
        setSearchResults(items.filter((m) => m.mediaType !== 'tv').slice(0, 12));
      }
    } catch {
      // ignore transient errors
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    if (searchTimeoutRef.current) window.clearTimeout(searchTimeoutRef.current);
    if (selectedMovie && searchQuery.trim() === selectedMovie.title.trim()) {
      return;
    }
    searchTimeoutRef.current = window.setTimeout(() => {
      void runMovieSearch(searchQuery);
    }, 320);
    return () => {
      if (searchTimeoutRef.current) window.clearTimeout(searchTimeoutRef.current);
    };
  }, [isOpen, searchQuery, selectedMovie, runMovieSearch]);

  const currentJob: MovieRecapJobClient | null =
    movieRecapJobs.find((j) => j.id === activeJobId) || activeJobSnapshot || null;

  useEffect(() => {
    if (!isOpen || !activeJobId) return;
    let cancelled = false;

    const pollOnce = async () => {
      try {
        const res = await fetch(`/api/clips/movie-recap/${encodeURIComponent(activeJobId)}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { job?: MovieRecapJobClient };
        if (data?.job && !cancelled) {
          setActiveJobSnapshot(data.job);
          void refreshMovieRecapJobs();
        }
      } catch {
        // ignore polling error
      }
    };

    void pollOnce();
    const timer = window.setInterval(() => {
      void pollOnce();
    }, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isOpen, activeJobId, refreshMovieRecapJobs]);

  // Progressive parallel upload: as soon as each part finishes rendering, upload immediately to Drive when autoSaveToDrive is on
  useEffect(() => {
    if (!isOpen || !currentJob || !isDriveConnected || !autoSaveToDrive) return;
    for (const part of currentJob.parts) {
      if (part.status !== 'ready' || !part.videoUrl) continue;
      const key = `${currentJob.id}:${part.partKey}`;
      if (autoUploadTriggeredRef.current.has(key)) continue;
      autoUploadTriggeredRef.current.add(key);
      const fileName = `${currentJob.title.replace(/[^\w\s-]/g, '').trim() || 'Pelicula'} - Parte ${part.partNumber} - ${part.actTitle}.mp4`;
      setUploadingKeys((prev) => ({ ...prev, [key]: true }));
      void uploadUrlToDrive({
        videoUrl: part.videoUrl,
        title: `${currentJob.title} · Parte ${part.partNumber}`,
        fileName,
        folderKind: 'movie_recaps',
        subfolderName: currentJob.title,
        riffanRefId: key,
        silent: true,
      }).then((ok) => {
        setUploadingKeys((prev) => ({ ...prev, [key]: false }));
        if (ok) {
          setUploadedKeys((prev) => ({ ...prev, [key]: true }));
        }
      });
    }
  }, [isOpen, currentJob, isDriveConnected, autoSaveToDrive, uploadUrlToDrive]);

  if (!isOpen) return null;

  const handleStartRecap = async () => {
    if (!selectedMovie) return;
    triggerHaptic('medium');
    setSubmitting(true);
    setStatusMessage(null);
    setPreviewVideoUrl(null);
    try {
      const job = await startMovieRecap({
        title: selectedMovie.title,
        origTitle: selectedMovie.originalTitle,
        year: selectedMovie.year,
        tmdbId: selectedMovie.tmdbId,
        poster: selectedMovie.poster,
        preferLang: audioLang,
        layout: partLayout,
        speedMode,
        movidyUrl: selectedMovie.movidyUrl,
        gnulaUrl: selectedMovie.gnulaUrl,
        vestUrl: selectedMovie.vestUrl,
        directUrl: selectedMovie.directPlaybackUrl,
      });
      setActiveJobId(job.id);
      setActiveJobSnapshot(job);
      setStatusMessage(
        speedMode === 'turbo'
          ? `⚡ Generando en Modo Turbo por partes para "${job.title}". La Parte 1 aparecerá en segundos.`
          : `🎬 Generando en Cine HD para "${job.title}". Cada parte aparecerá lista en cuanto termine.`
      );
    } catch (err) {
      setStatusMessage(
        (err as Error)?.message || 'No se pudo iniciar el resumen. Inténtalo de nuevo en unos segundos.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadPartToDrive = async (
    job: MovieRecapJobClient,
    partKey: string,
    label: string,
    videoUrl: string
  ) => {
    if (!isDriveConnected) {
      await connectDrive();
      if (!useDriveStore.getState().isConnected) return;
    }
    const key = `${job.id}:${partKey}`;
    setUploadingKeys((prev) => ({ ...prev, [key]: true }));
    const fileName = `${job.title.replace(/[^\w\s-]/g, '').trim() || 'Pelicula'} - ${label}.mp4`;
    const uploaded = await uploadUrlToDrive({
      videoUrl,
      title: `${job.title} · ${label}`,
      fileName,
      folderKind: 'movie_recaps',
      subfolderName: job.title,
      riffanRefId: key,
    });
    setUploadingKeys((prev) => ({ ...prev, [key]: false }));
    if (uploaded) {
      setUploadedKeys((prev) => ({ ...prev, [key]: true }));
      setStatusMessage(`✓ "${fileName}" guardado en Mi Drive (RiffanTV / Resúmenes de Películas).`);
    }
  };

  const handleUploadAllPartsToDrive = async (job: MovieRecapJobClient) => {
    if (!isDriveConnected) {
      await connectDrive();
      if (!useDriveStore.getState().isConnected) return;
    }
    const readyParts = job.parts.filter((p) => p.status === 'ready' && p.videoUrl);
    for (const part of readyParts) {
      if (!part.videoUrl) continue;
      await handleUploadPartToDrive(
        job,
        part.partKey,
        `Parte ${part.partNumber} - ${part.actTitle}`,
        part.videoUrl
      );
    }
    if (job.masterUrl) {
      await handleUploadPartToDrive(
        job,
        'master',
        'Resumen Completo 10min',
        job.masterUrl
      );
    }
  };

  const handleCastPartToTv = async (url: string, title: string) => {
    triggerHaptic('medium');
    if (roomId && hasConnectedSmartTv) {
      const ok = await castMediaUrlToPairedTv({ roomId, url, title });
      if (ok) {
        setStatusMessage(`📺 Enviado a tu Smart TV: ${title}`);
        return;
      }
    }
    if (onPlayVideo) {
      onPlayVideo(url, { title, subtitle: 'Resumen 10 min · RiffanTV' });
      closeModal();
    } else {
      setPreviewVideoUrl(url);
      setPreviewTitle(title);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[140] flex items-end sm:items-center justify-center sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Estudio de Resumen de Películas 10 min"
    >
      <div className="w-full sm:max-w-3xl max-h-[92dvh] rounded-t-3xl sm:rounded-3xl bg-[#0B0D14] border border-white/15 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#9146FF] to-[#38BDF8] flex items-center justify-center text-white shrink-0 shadow-lg">
              <Clapperboard className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                Resumen de Película · 10 Minutos por Partes
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Elige cualquier película, divídela en capítulos y guárdala en tu Google Drive
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="Cerrar estudio"
            className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-5">
          <section className="space-y-3">
            <label className="block text-xs font-bold text-zinc-300">
              1. Elige la película a resumir
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (selectedMovie && e.target.value.trim() !== selectedMovie.title.trim()) {
                    setSelectedMovie(null);
                  }
                }}
                placeholder="Busca cualquier película (ej. Gladiator, Oppenheimer, Spider-Man...)"
                className="w-full h-11 pl-10 pr-10 rounded-xl bg-[#05060A] border border-white/15 focus:border-[#9146FF] outline-none text-sm text-white placeholder:text-zinc-500"
              />
              {searching && (
                <Loader2 className="w-4 h-4 animate-spin text-[#A78BFA] absolute right-3.5 top-1/2 -translate-y-1/2" />
              )}
            </div>

            {!selectedMovie && searchResults.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                {searchResults.map((movie) => (
                  <button
                    key={movie.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setSelectedMovie(movie);
                      setSearchQuery(movie.title);
                      setSearchResults([]);
                    }}
                    className="flex items-center gap-3 p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-left cursor-pointer transition-colors"
                  >
                    {movie.poster ? (
                      <img
                        src={movie.poster}
                        alt={movie.title}
                        className="w-10 h-14 rounded-lg object-cover shrink-0 bg-zinc-900"
                      />
                    ) : (
                      <div className="w-10 h-14 rounded-lg bg-zinc-900 flex items-center justify-center shrink-0">
                        <Film className="w-4 h-4 text-zinc-500" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{movie.title}</p>
                      <p className="text-[11px] text-zinc-400">
                        {movie.year || 'HD'} · Película
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {selectedMovie && (
              <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#9146FF]/12 border border-[#9146FF]/40">
                <div className="flex items-center gap-3 min-w-0">
                  {selectedMovie.poster ? (
                    <img
                      src={selectedMovie.poster}
                      alt={selectedMovie.title}
                      className="w-11 h-16 rounded-lg object-cover shrink-0 border border-white/15"
                    />
                  ) : (
                    <div className="w-11 h-16 rounded-lg bg-zinc-900 flex items-center justify-center shrink-0">
                      <Film className="w-5 h-5 text-[#A78BFA]" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#C4B5FD]">
                      Película seleccionada
                    </span>
                    <h3 className="text-sm font-extrabold text-white truncate">
                      {selectedMovie.title}
                    </h3>
                    <p className="text-[11px] text-zinc-300">
                      {selectedMovie.year || 'HD'} · Resumen de 10:00 min en capítulos MP4
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMovie(null);
                    setSearchQuery('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-zinc-200 cursor-pointer shrink-0"
                >
                  Cambiar
                </button>
              </div>
            )}
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-zinc-300">
                2. Estructura (10 min exactos)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPartLayout('4_parts')}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                    partLayout === '4_parts'
                      ? 'bg-[#9146FF]/20 border-[#A78BFA] text-white'
                      : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                  }`}
                >
                  <p className="text-xs font-bold">4 Partes</p>
                  <p className="text-[10px] text-zinc-400">2m 30s c/u</p>
                </button>
                <button
                  type="button"
                  onClick={() => setPartLayout('5_parts')}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                    partLayout === '5_parts'
                      ? 'bg-[#9146FF]/20 border-[#A78BFA] text-white'
                      : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                  }`}
                >
                  <p className="text-xs font-bold">5 Partes</p>
                  <p className="text-[10px] text-zinc-400">2m 00s c/u</p>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-zinc-300">
                3. Velocidad de creación
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSpeedMode('turbo')}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                    speedMode === 'turbo'
                      ? 'bg-amber-500/20 border-amber-400/70 text-amber-100'
                      : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                  }`}
                >
                  <p className="text-xs font-bold flex items-center gap-1">
                    <Zap className="w-3 h-3 text-amber-400" />
                    <span>Turbo</span>
                  </p>
                  <p className="text-[10px] text-zinc-400">Corte directo</p>
                </button>
                <button
                  type="button"
                  onClick={() => setSpeedMode('hd')}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                    speedMode === 'hd'
                      ? 'bg-[#9146FF]/20 border-[#A78BFA] text-white'
                      : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                  }`}
                >
                  <p className="text-xs font-bold">Cine HD</p>
                  <p className="text-[10px] text-zinc-400">Con marca TV</p>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-zinc-300">
                4. Idioma del audio
              </label>
              <div className="grid grid-cols-2 gap-2">
                {AUDIO_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAudioLang(opt.id)}
                    className={`h-10 px-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      audioLang === opt.id
                        ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                        : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {opt.id}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              disabled={!selectedMovie || submitting}
              onClick={() => void handleStartRecap()}
              className="flex-1 sm:flex-initial min-h-11 px-5 rounded-xl bg-gradient-to-r from-[#9146FF] to-[#38BDF8] hover:opacity-95 disabled:opacity-45 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-all active:scale-95"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {submitting ? 'Iniciando motor FFmpeg...' : 'Crear Resumen 10 Min (Por Partes)'}
              </span>
            </button>

            {!isDriveConnected ? (
              <GoogleSignInButton
                onClick={() => void connectDrive()}
                disabled={isConnectingDrive}
                label={isConnectingDrive ? 'Conectando...' : 'Conectar Mi Drive'}
              />
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-xs font-bold text-emerald-300">
                <Check className="w-3.5 h-3.5" />
                Google Drive conectado
              </span>
            )}
          </div>

          {statusMessage && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[#9146FF]/15 border border-[#9146FF]/35 text-xs text-zinc-100">
              {statusMessage}
            </div>
          )}

          {previewVideoUrl && (
            <div className="rounded-2xl bg-black border border-white/15 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white truncate">{previewTitle}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onPlayVideo && (
                    <button
                      type="button"
                      onClick={() => {
                        onPlayVideo(previewVideoUrl, {
                          title: previewTitle,
                          subtitle: 'Resumen 10 min · RiffanTV',
                          poster: currentJob?.posterUrl,
                        });
                        closeModal();
                      }}
                      className="h-7 px-2.5 rounded-lg bg-[#9146FF]/30 hover:bg-[#9146FF]/50 border border-[#A78BFA]/50 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      title="Abrir en el reproductor principal RiffanTV con pantalla completa y ajustes"
                    >
                      <Tv className="w-3 h-3 text-sky-400" />
                      <span>Cine / TV</span>
                    </button>
                  )}
                  <a
                    href={previewVideoUrl}
                    download={
                      previewTitle.includes('Completo')
                        ? currentJob?.masterFileName || `${currentJob?.title || 'Resumen'}_10min.mp4`
                        : undefined
                    }
                    className="h-7 w-7 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 flex items-center justify-center cursor-pointer"
                    title="Descargar vídeo MP4"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setPreviewVideoUrl(null)}
                    aria-label="Cerrar vista previa"
                    className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <video
                key={previewVideoUrl}
                src={previewVideoUrl}
                poster={currentJob?.posterUrl}
                controls
                playsInline
                preload="metadata"
                className="w-full max-h-64 rounded-xl bg-black object-contain border border-white/10"
              />
            </div>
          )}

          {currentJob && (
            <section className="rounded-2xl bg-black/50 border border-white/12 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#9146FF]/25 border border-[#A78BFA]/40 text-[10px] font-bold text-[#E9D5FF] uppercase">
                      {currentJob.status === 'completed'
                        ? 'Resumen Listo'
                        : currentJob.status === 'failed'
                          ? 'Error'
                          : 'Procesando'}
                    </span>
                    <h4 className="text-sm font-bold text-white truncate">{currentJob.title}</h4>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {currentJob.statusMessage} · {currentJob.progressPct}%
                  </p>
                </div>

                {currentJob.parts.some((p) => p.status === 'ready') && (
                  <button
                    type="button"
                    onClick={() => void handleUploadAllPartsToDrive(currentJob)}
                    className="h-9 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/45 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    <span>Guardar todo en Mi Drive</span>
                  </button>
                )}
              </div>

              <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ${
                    currentJob.status === 'failed'
                      ? 'bg-rose-500'
                      : currentJob.status === 'completed'
                        ? 'bg-emerald-400'
                        : 'bg-gradient-to-r from-[#9146FF] to-[#38BDF8]'
                  }`}
                  style={{ width: `${Math.max(4, currentJob.progressPct)}%` }}
                />
              </div>

              {currentJob.error && (
                <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/35 rounded-xl px-3 py-2">
                  {currentJob.error}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {currentJob.parts.map((part) => {
                  const uKey = `${currentJob.id}:${part.partKey}`;
                  const isUploading = Boolean(uploadingKeys[uKey]);
                  const isUploaded = Boolean(uploadedKeys[uKey]);
                  const durLabel = Math.round(
                    part.actualDurationSec || part.targetDurationSec || 0
                  );
                  return (
                    <div
                      key={part.partKey}
                      className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-3 flex flex-col justify-between gap-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10px] font-mono font-bold text-[#A78BFA]">
                            PARTE {part.partNumber} · {durLabel}s
                          </span>
                          <h5 className="text-xs font-bold text-white truncate">{part.actTitle}</h5>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            part.status === 'ready'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : part.status === 'rendering'
                                ? 'bg-[#9146FF]/20 text-[#C4B5FD]'
                                : part.status === 'error'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-white/10 text-zinc-400'
                          }`}
                        >
                          {part.status === 'ready'
                            ? 'Listo'
                            : part.status === 'rendering'
                              ? 'Creando...'
                              : part.status === 'error'
                                ? 'Error'
                                : 'En cola'}
                        </span>
                      </div>

                      {part.status === 'ready' && part.videoUrl && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewVideoUrl(part.videoUrl || null);
                              setPreviewTitle(
                                `${currentJob.title} · Parte ${part.partNumber}: ${part.actTitle}`
                              );
                            }}
                            className="h-8 px-2.5 rounded-lg bg-white text-black hover:bg-zinc-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Ver</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              part.videoUrl &&
                              void handleCastPartToTv(
                                part.videoUrl,
                                `${currentJob.title} · Parte ${part.partNumber}`
                              )
                            }
                            className="h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Tv className="w-3 h-3 text-sky-400" />
                            <span>TV / App</span>
                          </button>
                          <a
                            href={part.videoUrl}
                            download={part.fileName || `${currentJob.title} - Parte ${part.partNumber}.mp4`}
                            className="h-8 w-8 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200 flex items-center justify-center"
                            title="Descargar MP4"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            disabled={isUploading}
                            onClick={() =>
                              part.videoUrl &&
                              void handleUploadPartToDrive(
                                currentJob,
                                part.partKey,
                                `Parte ${part.partNumber} - ${part.actTitle}`,
                                part.videoUrl
                              )
                            }
                            className="h-8 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ml-auto"
                          >
                            {isUploading ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : isUploaded ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <CloudUpload className="w-3 h-3" />
                            )}
                            <span>{isUploaded ? 'En Drive' : 'Drive'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {currentJob.masterUrl && (
                <div className="rounded-xl bg-gradient-to-r from-[#9146FF]/15 to-emerald-500/15 border border-white/15 p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-white flex items-center gap-2">
                      <span>Resumen Completo Unido (10:00 min)</span>
                      {currentJob.masterSizeBytes && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/10 text-zinc-300">
                          {Math.round(currentJob.masterSizeBytes / (1024 * 1024))} MB
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-zinc-300">
                      Todas las partes unidas en un único MP4 continuo
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewVideoUrl(currentJob.masterUrl || null);
                        setPreviewTitle(`${currentJob.title} · Resumen Completo 10:00`);
                      }}
                      className="h-8 px-3 rounded-lg bg-white text-black hover:bg-zinc-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Ver 10:00</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        currentJob.masterUrl &&
                        void handleCastPartToTv(
                          currentJob.masterUrl,
                          `${currentJob.title} · Resumen Completo 10:00`
                        )
                      }
                      className="h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Tv className="w-3 h-3 text-sky-400" />
                      <span>TV / App</span>
                    </button>
                    <a
                      href={currentJob.masterUrl}
                      download={
                        currentJob.masterFileName ||
                        `${currentJob.title.replace(/[^\w\s-]/g, '').trim()} - Resumen Completo 10min.mp4`
                      }
                      className="h-8 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.18] border border-white/15 text-zinc-100 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      title="Descargar el vídeo completo de 10 minutos en MP4"
                    >
                      <Download className="w-3.5 h-3.5 text-sky-400" />
                      <span>Descargar MP4</span>
                    </a>
                    <button
                      type="button"
                      disabled={Boolean(uploadingKeys[`${currentJob.id}:master`])}
                      onClick={() =>
                        currentJob.masterUrl &&
                        void handleUploadPartToDrive(
                          currentJob,
                          'master',
                          'Resumen Completo 10min',
                          currentJob.masterUrl
                        )
                      }
                      className="h-8 px-3 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/50 text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {uploadingKeys[`${currentJob.id}:master`] ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : uploadedKeys[`${currentJob.id}:master`] ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <CloudUpload className="w-3 h-3" />
                      )}
                      <span>Subir a Drive</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {movieRecapJobs.length > 0 && (
            <section className="space-y-2.5 pt-2 border-t border-white/[0.08]">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Resúmenes creados ({movieRecapJobs.length})
              </h4>
              <div className="space-y-2">
                {movieRecapJobs.map((job) => (
                  <div
                    key={job.id}
                    className={`rounded-xl border p-2.5 flex items-center justify-between gap-2.5 ${
                      currentJob?.id === job.id
                        ? 'bg-[#9146FF]/15 border-[#9146FF]/45'
                        : 'bg-white/[0.03] border-white/[0.08]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveJobId(job.id);
                        setActiveJobSnapshot(job);
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <p className="text-xs font-bold text-white truncate">{job.title}</p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {job.layout === '5_parts' ? '5 partes' : '4 partes'} · {job.preferLang} ·{' '}
                        {job.progressPct}% ({job.statusMessage})
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeJobId === job.id) {
                          setActiveJobId(null);
                          setActiveJobSnapshot(null);
                        }
                        void deleteMovieRecap(job.id);
                      }}
                      aria-label="Eliminar resumen local"
                      className="w-8 h-8 rounded-lg hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
