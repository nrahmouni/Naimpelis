import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clapperboard,
  CloudUpload,
  Download,
  Film,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Tv,
  X,
  Zap,
} from 'lucide-react';
import type { AppLanguage, CatalogMovie } from '../../types';
import { pickLang } from '../../utils/i18n';
import {
  buildMp4DownloadUrl,
  useDriveStore,
  type MovieRecapDurationOption,
  type MovieRecapJobClient,
  type MovieRecapLayoutOption,
  type MovieRecapStageKey,
} from '../../store/useDriveStore';
import { useAppStore } from '../../store/useAppStore';
import { useCineStudioStore } from '../../store/useCineStudioStore';
import { GoogleSignInButton } from './GoogleSignInButton';
import { castMediaUrlToPairedTv } from '../../utils/tvCastHelper';
import { triggerHaptic } from '../../utils/haptics';
import {
  acquireSingleHardwareDecoder,
  classifyHttpOrMediaFailure,
  normalizeAndValidateVideoSource,
  releaseHtmlVideoElement,
  type VideoModuleState,
} from '../../utils/videoPlaybackStateMachine';

interface MovieRecapStudioModalProps {
  lang?: AppLanguage;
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

const PART_LAYOUT_OPTIONS: Array<{ id: MovieRecapLayoutOption; label: string; labelEn: string; count: number }> = [
  { id: '2_parts', label: '2 Actos', labelEn: '2 Acts', count: 2 },
  { id: '3_parts', label: '3 Actos', labelEn: '3 Acts', count: 3 },
  { id: '4_parts', label: '4 Actos', labelEn: '4 Acts', count: 4 },
  { id: '5_parts', label: '5 Actos', labelEn: '5 Acts', count: 5 },
];

const RECAP_STAGE_STEPS: Array<{ key: Exclude<MovieRecapStageKey, 'completed'>; num: number; label: string; labelEn: string }> = [
  { key: 'narrative_analysis', num: 1, label: 'Análisis narrativo', labelEn: 'Story analysis' },
  { key: 'key_moments', num: 2, label: 'Momentos cumbre', labelEn: 'Key moments' },
  { key: 'subtitles', num: 3, label: 'Subtítulos guía', labelEn: 'Guide subtitles' },
  { key: 'rendering_mp4', num: 4, label: 'Renderizado MP4', labelEn: 'MP4 render' },
];

function resolveStageRank(job: MovieRecapJobClient): number {
  if (job.status === 'completed' || job.stageKey === 'completed') return 5;
  switch (job.stageKey) {
    case 'key_moments':
      return 2;
    case 'subtitles':
      return 3;
    case 'rendering_mp4':
      return 4;
    case 'narrative_analysis':
      return 1;
    default:
      if (job.progressPct >= 90 || job.status === 'rendering' || job.status === 'stitching') return 4;
      if (job.progressPct >= 16) return 3;
      if (job.progressPct >= 12) return 2;
      return 1;
  }
}

function formatChapterTimestamp(sec: number): string {
  const clean = Math.max(0, Math.round(sec));
  const m = Math.floor(clean / 60);
  const s = clean % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function ensureMp4Filename(rawName?: string, fallbackName = 'resumen_riffantv.mp4'): string {
  const base = (rawName || fallbackName)
    .replace(/[^\w\s.-]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  const safe = base || 'resumen_riffantv.mp4';
  return /\.mp4$/i.test(safe) ? safe : `${safe}.mp4`;
}

export const MovieRecapStudioModal: React.FC<MovieRecapStudioModalProps> = ({
  lang = 'es',
  roomId,
  hasConnectedSmartTv = false,
  onPlayVideo,
}) => {
  const isEn = lang === 'en';
  const t = useCallback((es: string, en: string) => pickLang(lang, { es, ca: es, en }), [lang]);
  const isOpen = useDriveStore((s) => s.movieRecapModalOpen);
  const seedMovie = useDriveStore((s) => s.movieRecapSeed);
  const closeModal = useDriveStore((s) => s.closeMovieRecapModal);
  const isDriveConnected = useDriveStore((s) => s.isConnected);
  const isConnectingDrive = useDriveStore((s) => s.isConnecting);
  const autoSaveToDrive = useDriveStore((s) => s.autoSaveToDrive);
  const connectDrive = useDriveStore((s) => s.connectDrive);
  const startMovieRecap = useDriveStore((s) => s.startMovieRecap);
  const cancelMovieRecap = useDriveStore((s) => s.cancelMovieRecap);
  const retryMovieRecapPart = useDriveStore((s) => s.retryMovieRecapPart);
  const subscribeMovieRecapStream = useDriveStore((s) => s.subscribeMovieRecapStream);
  const refreshMovieRecapJobs = useDriveStore((s) => s.refreshMovieRecapJobs);
  const movieRecapJobs = useDriveStore((s) => s.movieRecapJobs);
  const deleteMovieRecap = useDriveStore((s) => s.deleteMovieRecap);
  const uploadUrlToDrive = useDriveStore((s) => s.uploadUrlToDrive);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<CatalogMovie[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedMovie, setSelectedMovie] = useState<CatalogMovie | null>(null);
  const [audioLang, setAudioLang] = useState(() => (lang === 'en' ? 'EN' : 'ES'));
  const [partLayout, setPartLayout] = useState<MovieRecapLayoutOption>('4_parts');
  const [speedMode, setSpeedMode] = useState<'turbo' | 'hd'>('turbo');
  const [targetDurationMin, setTargetDurationMin] = useState<MovieRecapDurationOption>(5);
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [spoilerFree, setSpoilerFree] = useState(false);
  const [narrationEnabled, setNarrationEnabled] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [retryingPartKey, setRetryingPartKey] = useState<string | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [activeJobSnapshot, setActiveJobSnapshot] = useState<MovieRecapJobClient | null>(null);
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState<string>('');
  const [previewVideoState, setPreviewVideoState] = useState<VideoModuleState>({ status: 'idle' });
  const [previewRetryNonce, setPreviewRetryNonce] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [uploadingKeys, setUploadingKeys] = useState<Record<string, boolean>>({});
  const [uploadedKeys, setUploadedKeys] = useState<Record<string, boolean>>({});
  const searchTimeoutRef = useRef<number | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const autoUploadTriggeredRef = useRef<Set<string>>(new Set());
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const pendingSeekSecRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) {
      searchAbortRef.current?.abort();
      searchAbortRef.current = null;
      if (previewVideoRef.current) releaseHtmlVideoElement(previewVideoRef.current);
      setPreviewVideoUrl(null);
      setPreviewVideoState({ status: 'idle' });
      return;
    }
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
    setSearchError(null);
  }, [isOpen, seedMovie, refreshMovieRecapJobs]);

  useEffect(() => {
    const videoEl = previewVideoRef.current;
    if (!previewVideoUrl) {
      setPreviewVideoState({ status: 'idle' });
      return () => {
        if (videoEl) releaseHtmlVideoElement(videoEl);
      };
    }
    const validation = normalizeAndValidateVideoSource(previewVideoUrl, 'direct');
    if (!validation.valid) {
      setPreviewVideoState({
        status: 'error',
        kind: 'codec_unsupported',
        message: t('La fuente de vídeo del resumen no es válida.', 'The recap video source is invalid.'),
        retryable: true,
      });
      return () => {
        if (videoEl) releaseHtmlVideoElement(videoEl);
      };
    }
    const releaseDecoderSlot = acquireSingleHardwareDecoder('recap-preview', () => {
      if (previewVideoRef.current) releaseHtmlVideoElement(previewVideoRef.current);
    });
    setPreviewVideoState({ status: 'loading', label: t('Cargando resumen MP4...', 'Loading MP4 recap...') });
    return () => {
      releaseDecoderSlot();
      if (videoEl) releaseHtmlVideoElement(videoEl);
    };
  }, [previewVideoUrl, previewRetryNonce]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewVideoUrl) {
          setPreviewVideoUrl(null);
        } else {
          closeModal();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, previewVideoUrl, closeModal]);

  const runMovieSearch = useCallback(async (q: string) => {
    const trimmed = q.trim();
    searchAbortRef.current?.abort();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearchError(null);
      setSearching(false);
      return;
    }
    const ctrl = new AbortController();
    searchAbortRef.current = ctrl;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch(
        `/api/catalog/movies?provider=all&category=trending&page=1&query=${encodeURIComponent(trimmed)}`,
        { signal: ctrl.signal }
      );
      if (ctrl.signal.aborted) return;
      if (!res.ok) {
        setSearchError(t('No se pudo buscar en el catálogo. Inténtalo de nuevo.', 'Could not search the catalog. Please try again.'));
        return;
      }
      const data = (await res.json()) as {
        movies?: CatalogMovie[];
        results?: CatalogMovie[];
        items?: CatalogMovie[];
      };
      if (ctrl.signal.aborted) return;
      const items = Array.isArray(data.movies)
        ? data.movies
        : Array.isArray(data.results)
          ? data.results
          : Array.isArray(data.items)
            ? data.items
            : [];
      setSearchResults(items.filter((m) => m.mediaType !== 'tv').slice(0, 12));
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || ctrl.signal.aborted) return;
      setSearchError(t('Error de red al buscar películas.', 'Network error while searching movies.'));
    } finally {
      if (!ctrl.signal.aborted) {
        setSearching(false);
      }
    }
  }, [t]);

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
      searchAbortRef.current?.abort();
    };
  }, [isOpen, searchQuery, selectedMovie, runMovieSearch]);

  const currentJob: MovieRecapJobClient | null =
    movieRecapJobs.find((j) => j.id === activeJobId) || activeJobSnapshot || null;

  useEffect(() => {
    if (!isOpen || !activeJobId) return;
    return subscribeMovieRecapStream(activeJobId, (job) => {
      setActiveJobSnapshot(job);
    });
  }, [isOpen, activeJobId, subscribeMovieRecapStream]);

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
        targetDurationMin,
        aspectRatio,
        spoilerFree,
        narrationEnabled,
        movidyUrl: selectedMovie.movidyUrl,
        gnulaUrl: selectedMovie.gnulaUrl,
        vestUrl: selectedMovie.vestUrl,
        directUrl: selectedMovie.directPlaybackUrl,
      });
      setActiveJobId(job.id);
      setActiveJobSnapshot(job);
      setStatusMessage(
        speedMode === 'turbo'
          ? t(
              `⚡ Generando en Modo Turbo (${targetDurationMin} min · ${aspectRatio}) para "${job.title}". La Parte 1 aparecerá en segundos.`,
              `⚡ Generating in Turbo Mode (${targetDurationMin} min · ${aspectRatio}) for "${job.title}". Part 1 will appear shortly.`
            )
          : t(
              `🎬 Generando en Cine HD (${targetDurationMin} min · ${aspectRatio}) para "${job.title}". Cada parte aparecerá lista en cuanto termine.`,
              `🎬 Generating in Cinema HD (${targetDurationMin} min · ${aspectRatio}) for "${job.title}". Each part will appear as soon as it finishes.`
            )
      );
    } catch (err) {
      setStatusMessage(
        (err as Error)?.message || t('No se pudo iniciar el resumen. Inténtalo de nuevo en unos segundos.', 'Could not start the recap. Please try again in a few seconds.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelJob = async (jobId: string) => {
    triggerHaptic('medium');
    setCancelling(true);
    try {
      const updated = await cancelMovieRecap(jobId);
      if (updated) {
        setActiveJobSnapshot(updated);
        setStatusMessage(t('Resumen cancelado.', 'Recap cancelled.'));
      }
    } finally {
      setCancelling(false);
    }
  };

  const handleRetryPart = async (jobId: string, partKey: string) => {
    triggerHaptic('medium');
    setRetryingPartKey(partKey);
    try {
      const updated = await retryMovieRecapPart(jobId, partKey);
      if (updated) {
        setActiveJobSnapshot(updated);
      }
    } finally {
      setRetryingPartKey(null);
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
      setStatusMessage(t(`✓ "${fileName}" guardado en Mi Drive (RiffanTV / Resúmenes de Películas).`, `✓ "${fileName}" saved to My Drive (RiffanTV / Movie Recaps).`));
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
        `Resumen Completo ${job.targetDurationMin || 5}min`,
        job.masterUrl
      );
    }
  };

  const handleCastPartToTv = async (url: string, title: string) => {
    triggerHaptic('medium');
    if (roomId && hasConnectedSmartTv) {
      const ok = await castMediaUrlToPairedTv({ roomId, url, title });
      if (ok) {
        setStatusMessage(t(`📺 Enviado a tu Smart TV: ${title}`, `📺 Sent to your Smart TV: ${title}`));
        return;
      }
    }
    if (onPlayVideo) {
      onPlayVideo(url, { title, subtitle: t('Resumen Guiado · RiffanTV', 'Guided Recap · RiffanTV') });
      closeModal();
    } else {
      setPreviewVideoUrl(url);
      setPreviewTitle(title);
    }
  };

  const handleSeekToChapter = (job: MovieRecapJobClient, startSec: number, actTitle: string) => {
    if (!job.masterUrl) return;
    triggerHaptic('light');
    const masterTitle = t(
      `${job.title} · Resumen Guiado (${job.targetDurationMin || 5}:00)`,
      `${job.title} · Guided Recap (${job.targetDurationMin || 5}:00)`
    );
    if (previewVideoUrl === job.masterUrl && previewVideoRef.current) {
      previewVideoRef.current.currentTime = Math.max(0, startSec);
      void previewVideoRef.current.play().catch(() => {});
      setStatusMessage(t(`▶ Capítulo "${actTitle}" (${formatChapterTimestamp(startSec)})`, `▶ Chapter "${actTitle}" (${formatChapterTimestamp(startSec)})`));
      return;
    }
    pendingSeekSecRef.current = Math.max(0, startSec);
    setPreviewVideoUrl(job.masterUrl);
    setPreviewTitle(masterTitle);
    setStatusMessage(t(`▶ Capítulo "${actTitle}" (${formatChapterTimestamp(startSec)})`, `▶ Chapter "${actTitle}" (${formatChapterTimestamp(startSec)})`));
  };

  return (
    <div
      className="fixed inset-0 z-[140] flex items-end sm:items-center justify-center sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={t('Estudio de Resumen Guiado de Películas', 'Guided Movie Recap Studio')}
    >
      <div className="w-full sm:max-w-3xl max-h-[92dvh] rounded-t-3xl sm:rounded-3xl bg-[#000000] border border-white/15 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#9146FF] to-[#38BDF8] flex items-center justify-center text-white shrink-0 shadow-lg">
              <Clapperboard className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                {t(`Estudio de Resumen Guiado · ${targetDurationMin} Minutos`, `Guided Recap Studio · ${targetDurationMin} Minutes`)}
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {t(
                  `4 actos narrativos, subtítulos explicativos sincronizados (${aspectRatio}) y copia en Drive`,
                  `4 narrative acts, synced guide subtitles (${aspectRatio}) & Drive backup`
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                const targetSeed = selectedMovie || seedMovie || null;
                useCineStudioStore.getState().setSeedMovie(targetSeed);
                closeModal();
                useAppStore.getState().setActiveWorld('cinestudio');
              }}
              className="h-9 px-3 rounded-xl bg-[#9146FF]/20 hover:bg-[#9146FF]/35 border border-[#A78BFA]/45 text-xs font-bold text-[#E9D5FF] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>{t('Editor Pro NLE', 'Pro NLE Editor')}</span>
            </button>
            <button
              type="button"
              onClick={closeModal}
              aria-label={t('Cerrar estudio', 'Close studio')}
              className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-5">
          <section className="space-y-3">
            <label className="block text-xs font-bold text-zinc-300">
              {t('1. Elige la película a resumir', '1. Choose the movie to recap')}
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
                placeholder={t(
                  'Busca cualquier película (ej. Gladiator, Oppenheimer, Spider-Man...)',
                  'Search any movie (e.g. Gladiator, Oppenheimer, Spider-Man...)'
                )}
                className="w-full h-11 pl-10 pr-10 rounded-xl bg-[#05060A] border border-white/15 focus:border-[#9146FF] outline-none text-sm text-white placeholder:text-zinc-500"
              />
              {searching && (
                <Loader2 className="w-4 h-4 animate-spin text-[#A78BFA] absolute right-3.5 top-1/2 -translate-y-1/2" />
              )}
            </div>

            {searchError && (
              <div
                role="alert"
                className="px-3 py-2 rounded-xl bg-[#000000] border border-amber-400/40 text-xs text-amber-200 flex items-center justify-between gap-2"
              >
                <span>{searchError}</span>
                <button
                  type="button"
                  onClick={() => void runMovieSearch(searchQuery)}
                  className="px-2.5 py-1 rounded-lg bg-white text-black text-[11px] font-bold cursor-pointer shrink-0"
                >
                  Reintentar
                </button>
              </div>
            )}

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
                        {movie.year || 'HD'} · {t('Película', 'Movie')}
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
                      {t('Película seleccionada', 'Selected movie')}
                    </span>
                    <h3 className="text-sm font-extrabold text-white truncate">
                      {selectedMovie.title}
                    </h3>
                    <p className="text-[11px] text-zinc-300 tabular-nums">
                      {selectedMovie.year || 'HD'} · {t(`Resumen de ${targetDurationMin}:00 min (${aspectRatio})`, `${targetDurationMin}:00 min recap (${aspectRatio})`)}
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
                  {t('Cambiar', 'Change')}
                </button>
              </div>
            )}
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-zinc-300">
                {t(`2. Estructura (${targetDurationMin} min)`, `2. Structure (${targetDurationMin} min)`)}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {PART_LAYOUT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPartLayout(opt.id)}
                    className={`p-2 rounded-xl border text-left cursor-pointer transition-colors ${
                      partLayout === opt.id
                        ? 'bg-[#9146FF]/20 border-[#A78BFA] text-white'
                        : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    <p className="text-xs font-bold">{isEn ? opt.labelEn : opt.label}</p>
                    <p className="text-[10px] text-zinc-400 tabular-nums">
                      {Math.round((targetDurationMin * 60) / opt.count)}{t('s c/u', 's each')}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-zinc-300">
                {t('3. Velocidad de creación', '3. Render speed')}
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
                  <p className="text-[10px] text-zinc-400">{t('Corte directo', 'Direct cut')}</p>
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
                  <p className="text-xs font-bold">{t('Cine HD', 'Cinema HD')}</p>
                  <p className="text-[10px] text-zinc-400">{t('Con marca TV', 'With TV bug')}</p>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-zinc-300">
                {t('4. Idioma del audio', '4. Audio language')}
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

          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-zinc-300">
                {t('5. Duración guiada (4-6 min)', '5. Guided length (4-6 min)')}
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {([4, 5, 6] as const).map((minVal) => (
                  <button
                    key={minVal}
                    type="button"
                    onClick={() => {
                      setTargetDurationMin(minVal);
                    }}
                    className={`h-10 rounded-xl border text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                      targetDurationMin === minVal
                        ? 'bg-[#9146FF]/25 border-[#A78BFA] text-white'
                        : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {minVal} min
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-zinc-300">
                {t('6. Formato vídeo', '6. Video format')}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setAspectRatio('16:9')}
                  className={`h-10 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                    aspectRatio === '16:9'
                      ? 'bg-white text-black border-white'
                      : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                  }`}
                >
                  {t('16:9 Cine', '16:9 Cinema')}
                </button>
                <button
                  type="button"
                  onClick={() => setAspectRatio('9:16')}
                  className={`h-10 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                    aspectRatio === '9:16'
                      ? 'bg-white text-black border-white'
                      : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                  }`}
                >
                  9:16 Reels
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-zinc-300">
                {t('7. Opciones extra', '7. Extra options')}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  aria-pressed={spoilerFree}
                  onClick={() => setSpoilerFree((v) => !v)}
                  className={`h-10 px-2 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    spoilerFree
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                      : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t('Sin Spoilers', 'Spoiler-Free')}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={narrationEnabled}
                  onClick={() => setNarrationEnabled((v) => !v)}
                  className={`h-10 px-2 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    narrationEnabled
                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                      : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t('Narración', 'Narration')}</span>
                </button>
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
                {submitting
                  ? t('Analizando película...', 'Analyzing movie...')
                  : t(`Generar Resumen Guiado (${targetDurationMin} min)`, `Generate Guided Recap (${targetDurationMin} min)`)}
              </span>
            </button>

            {!isDriveConnected ? (
              <GoogleSignInButton
                onClick={() => void connectDrive()}
                disabled={isConnectingDrive}
                label={isConnectingDrive ? t('Conectando...', 'Connecting...') : t('Conectar Mi Drive', 'Connect My Drive')}
              />
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-xs font-bold text-emerald-300">
                <Check className="w-3.5 h-3.5" />
                {t('Google Drive conectado', 'Google Drive connected')}
              </span>
            )}
          </div>

          {statusMessage && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[#9146FF]/15 border border-[#9146FF]/35 text-xs text-zinc-100">
              {statusMessage}
            </div>
          )}

          {previewVideoUrl && (
            <div className="rounded-2xl bg-[#000000] border border-white/15 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white truncate">{previewTitle}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onPlayVideo && (
                    <button
                      type="button"
                      onClick={() => {
                        onPlayVideo(previewVideoUrl, {
                          title: previewTitle,
                          subtitle: t(
                            `Resumen Guiado (${currentJob?.targetDurationMin || targetDurationMin} min) · RiffanTV`,
                            `Guided Recap (${currentJob?.targetDurationMin || targetDurationMin} min) · RiffanTV`
                          ),
                          poster: currentJob?.posterUrl,
                        });
                        closeModal();
                      }}
                      className="h-7 px-2.5 rounded-lg bg-[#9146FF]/30 hover:bg-[#9146FF]/50 border border-[#A78BFA]/50 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      title={t(
                        'Abrir en el reproductor principal RiffanTV con pantalla completa y ajustes',
                        'Open in main RiffanTV player with fullscreen and settings'
                      )}
                    >
                      <Tv className="w-3 h-3 text-sky-400" />
                      <span>{t('Cine / TV', 'Cinema / TV')}</span>
                    </button>
                  )}
                  <a
                    href={buildMp4DownloadUrl(previewVideoUrl)}
                    download={ensureMp4Filename(
                      previewTitle.includes('Completo') || previewTitle.includes('Full')
                        ? currentJob?.masterFileName
                        : previewTitle,
                      `${currentJob?.title || 'Recap'}_RiffanTV.mp4`
                    )}
                    className="h-7 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-100 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    title={t('Descargar vídeo MP4', 'Download MP4 video')}
                  >
                    <Download className="w-3.5 h-3.5 text-sky-400" />
                    <span>MP4</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setPreviewVideoUrl(null)}
                    aria-label={t('Cerrar vista previa', 'Close preview')}
                    className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="relative w-full bg-[#000000] rounded-xl overflow-hidden border border-white/10">
                {(() => {
                  const validated = normalizeAndValidateVideoSource(previewVideoUrl, 'direct');
                  if (!validated.valid || previewVideoState.status === 'error') {
                    return (
                      <div
                        role="alert"
                        className="w-full min-h-[190px] bg-[#000000] flex flex-col items-center justify-center gap-3 p-5 text-center"
                      >
                        <AlertTriangle className="w-6 h-6 text-amber-400" />
                        <p className="text-xs font-semibold text-white max-w-sm">
                          {previewVideoState.status === 'error'
                            ? previewVideoState.message
                            : t('No se pudo cargar el archivo MP4 del resumen.', 'Could not load the recap MP4 file.')}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            setPreviewVideoState({ status: 'loading', label: t('Reintentando...', 'Retrying...') });
                            setPreviewRetryNonce((n) => n + 1);
                          }}
                          className="min-h-9 px-3.5 rounded-lg bg-white text-black hover:bg-zinc-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{t('Reintentar', 'Retry')}</span>
                        </button>
                      </div>
                    );
                  }
                  return (
                    <video
                      ref={previewVideoRef}
                      key={`${validated.normalizedUrl}-${previewRetryNonce}`}
                      src={validated.normalizedUrl}
                      poster={currentJob?.posterUrl}
                      controls
                      playsInline
                      preload="metadata"
                      onLoadStart={() =>
                        setPreviewVideoState({ status: 'loading', label: t('Cargando resumen MP4...', 'Loading MP4 recap...') })
                      }
                      onWaiting={() => setPreviewVideoState({ status: 'buffering' })}
                      onStalled={() => setPreviewVideoState({ status: 'buffering' })}
                      onCanPlay={() => setPreviewVideoState({ status: 'playing' })}
                      onPlaying={() => setPreviewVideoState({ status: 'playing' })}
                      onError={(e) => {
                        const mediaCode = e.currentTarget.error?.code;
                        const mediaMsg = e.currentTarget.error?.message;
                        const isCrossOrigin =
                          typeof window !== 'undefined' &&
                          /^https?:\/\//i.test(validated.normalizedUrl) &&
                          !validated.normalizedUrl.startsWith(window.location.origin);
                        const classified = classifyHttpOrMediaFailure({
                          mediaErrorCode: mediaCode,
                          mediaErrorMessage: mediaMsg,
                          isCrossOrigin,
                        });
                        setPreviewVideoState({
                          status: 'error',
                          kind: classified.kind,
                          message:
                            classified.kind === 'network'
                              ? t(
                                  'No se pudo reproducir el archivo MP4 del resumen. Puede haber caducado o fallado la conexión.',
                                  'Could not play the recap MP4 file. It may have expired or the connection failed.'
                                )
                              : classified.message,
                          retryable: classified.retryable,
                        });
                      }}
                      onLoadedMetadata={(e) => {
                        setPreviewVideoState({ status: 'playing' });
                        const seekTo = pendingSeekSecRef.current;
                        if (seekTo !== null) {
                          pendingSeekSecRef.current = null;
                          e.currentTarget.currentTime = seekTo;
                          void e.currentTarget.play().catch(() => {});
                        }
                      }}
                      className="w-full max-h-64 rounded-xl bg-[#000000] object-contain"
                    />
                  );
                })()}
                {(previewVideoState.status === 'loading' ||
                  previewVideoState.status === 'buffering') && (
                  <div
                    role="status"
                    className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#000000] border border-white/20 text-[11px] font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A78BFA]" />
                    <span>
                      {previewVideoState.status === 'loading'
                        ? previewVideoState.label
                        : t('Almacenando búfer...', 'Buffering...')}
                    </span>
                  </div>
                )}
              </div>
              {currentJob?.chapters && currentJob.chapters.length > 0 && currentJob.masterUrl && (
                <div className="space-y-1.5 pt-1">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    {t('Capítulos interactivos del resumen completo', 'Interactive chapters for the full recap')}
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {currentJob.chapters.map((ch, idx) => (
                      <button
                        key={ch.partKey}
                        type="button"
                        onClick={() => handleSeekToChapter(currentJob, ch.startSec, ch.actTitle)}
                        className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-[#9146FF]/25 border border-white/10 hover:border-[#A78BFA]/50 text-left cursor-pointer transition-colors"
                        title={ch.summary || ch.actTitle}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-mono text-[#C4B5FD] tabular-nums">
                            {idx + 1}. {formatChapterTimestamp(ch.startSec)}
                          </span>
                        </div>
                        <p className="text-[11px] font-bold text-white truncate">{ch.actTitle}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {currentJob && (
            <section className="rounded-2xl bg-black/50 border border-white/12 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-zinc-300">
                    <span className="font-bold uppercase text-[#E9D5FF]">
                      {currentJob.status === 'completed'
                        ? t('Resumen Listo', 'Recap Ready')
                        : currentJob.status === 'failed'
                          ? t('Error', 'Error')
                          : currentJob.status === 'cancelled'
                            ? t('Cancelado', 'Cancelled')
                            : t('Procesando', 'Processing')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <h4 className="text-sm font-bold text-white truncate">{currentJob.title}</h4>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                    {currentJob.statusMessage} · {currentJob.progressPct}%
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {(currentJob.status === 'queued' ||
                    currentJob.status === 'resolving' ||
                    currentJob.status === 'rendering' ||
                    currentJob.status === 'stitching') && (
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={() => void handleCancelJob(currentJob.id)}
                      className="h-9 px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 disabled:opacity-50 border border-rose-400/45 text-rose-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {cancelling ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Square className="w-3 h-3 fill-current" />
                      )}
                      <span>{t('Cancelar', 'Cancel')}</span>
                    </button>
                  )}

                  {currentJob.parts.some((p) => p.status === 'ready') && (
                    <button
                      type="button"
                      onClick={() => void handleUploadAllPartsToDrive(currentJob)}
                      className="h-9 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/45 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CloudUpload className="w-3.5 h-3.5" />
                      <span>{t('Guardar todo en Mi Drive', 'Save all to My Drive')}</span>
                    </button>
                  )}
                </div>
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

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {RECAP_STAGE_STEPS.map((st) => {
                  const activeRank = resolveStageRank(currentJob);
                  const isDone = activeRank > st.num;
                  const isActive =
                    activeRank === st.num &&
                    currentJob.status !== 'failed' &&
                    currentJob.status !== 'cancelled';
                  return (
                    <div
                      key={st.key}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 ${
                        isDone
                          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                          : isActive
                            ? 'bg-[#9146FF]/20 border-[#A78BFA]/60 text-white'
                            : 'bg-white/[0.03] border-white/10 text-zinc-500'
                      }`}
                    >
                      {isDone ? (
                        <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                      ) : isActive ? (
                        <Loader2 className="w-3 h-3 animate-spin text-[#C4B5FD] shrink-0" />
                      ) : (
                        <span className="w-3 h-3 text-[10px] font-mono text-center shrink-0">
                          {st.num}
                        </span>
                      )}
                      <span className="truncate">{isEn ? st.labelEn : st.label}</span>
                    </div>
                  );
                })}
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
                            {t(`PARTE ${part.partNumber}`, `PART ${part.partNumber}`)} · {durLabel}s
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
                            ? t('Listo', 'Ready')
                            : part.status === 'rendering'
                              ? t('Creando...', 'Rendering...')
                              : part.status === 'error'
                                ? t('Error', 'Error')
                                : t('En cola', 'Queued')}
                        </span>
                      </div>

                      {part.status === 'error' && (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] text-rose-300 truncate">
                            {part.error || t('Fallo al renderizar esta parte', 'Failed to render this part')}
                          </span>
                          <button
                            type="button"
                            disabled={retryingPartKey === part.partKey}
                            onClick={() => void handleRetryPart(currentJob.id, part.partKey)}
                            className="h-8 px-2.5 rounded-lg bg-white/[0.1] hover:bg-white/[0.18] disabled:opacity-50 text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            {retryingPartKey === part.partKey ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3 h-3 text-amber-300" />
                            )}
                            <span>{t('Reintentar', 'Retry')}</span>
                          </button>
                        </div>
                      )}

                      {part.status === 'ready' && part.videoUrl && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewVideoUrl(part.videoUrl || null);
                              setPreviewTitle(
                                t(
                                  `${currentJob.title} · Parte ${part.partNumber}: ${part.actTitle}`,
                                  `${currentJob.title} · Part ${part.partNumber}: ${part.actTitle}`
                                )
                              );
                            }}
                            className="h-8 px-2.5 rounded-lg bg-white text-black hover:bg-zinc-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>{t('Ver', 'Watch')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              part.videoUrl &&
                              void handleCastPartToTv(
                                part.videoUrl,
                                t(
                                  `${currentJob.title} · Parte ${part.partNumber}`,
                                  `${currentJob.title} · Part ${part.partNumber}`
                                )
                              )
                            }
                            className="h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Tv className="w-3 h-3 text-sky-400" />
                            <span>TV / App</span>
                          </button>
                          <a
                            href={buildMp4DownloadUrl(part.videoUrl)}
                            download={ensureMp4Filename(
                              part.fileName,
                              `${currentJob.title} - ${isEn ? 'Part' : 'Parte'} ${part.partNumber}.mp4`
                            )}
                            className="h-8 px-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-zinc-100 text-[11px] font-bold inline-flex items-center gap-1"
                            title={t('Descargar MP4', 'Download MP4')}
                          >
                            <Download className="w-3.5 h-3.5 text-sky-400" />
                            <span>MP4</span>
                          </a>
                          <button
                            type="button"
                            disabled={isUploading}
                            onClick={() =>
                              part.videoUrl &&
                              void handleUploadPartToDrive(
                                currentJob,
                                part.partKey,
                                `${isEn ? 'Part' : 'Parte'} ${part.partNumber} - ${part.actTitle}`,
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
                            <span>{isUploaded ? t('En Drive', 'In Drive') : 'Drive'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {currentJob.masterUrl && (
                <div className="rounded-xl bg-gradient-to-r from-[#9146FF]/15 to-emerald-500/15 border border-white/15 p-3.5 space-y-2.5">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-white flex items-center gap-2">
                        <span className="tabular-nums">
                          {t(
                            `Resumen Completo Guiado (${currentJob.targetDurationMin || 5}:00 min)`,
                            `Full Guided Recap (${currentJob.targetDurationMin || 5}:00 min)`
                          )}
                        </span>
                        {currentJob.masterSizeBytes && (
                          <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                            · {Math.round(currentJob.masterSizeBytes / (1024 * 1024))} MB
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-zinc-300">
                        {t(
                          `${currentJob.parts.length} actos unidos con subtítulos explicativos y capítulos`,
                          `${currentJob.parts.length} acts merged with guide subtitles and chapters`
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => {
                          const mins = currentJob.targetDurationMin || 5;
                          setPreviewVideoUrl(currentJob.masterUrl || null);
                          setPreviewTitle(t(`${currentJob.title} · Resumen Completo ${mins}:00`, `${currentJob.title} · Full Recap ${mins}:00`));
                        }}
                        className="h-8 px-3 rounded-lg bg-white text-black hover:bg-zinc-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span className="tabular-nums">{t('Ver', 'Watch')} {currentJob.targetDurationMin || 5}:00</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const mins = currentJob.targetDurationMin || 5;
                          if (currentJob.masterUrl) {
                            void handleCastPartToTv(
                              currentJob.masterUrl,
                              t(`${currentJob.title} · Resumen Completo ${mins}:00`, `${currentJob.title} · Full Recap ${mins}:00`)
                            );
                          }
                        }}
                        className="h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Tv className="w-3 h-3 text-sky-400" />
                        <span>TV / App</span>
                      </button>
                      <a
                        href={buildMp4DownloadUrl(currentJob.masterUrl)}
                        download={ensureMp4Filename(
                          currentJob.masterFileName,
                          `${currentJob.title} - ${isEn ? 'Full Recap' : 'Resumen Completo'} ${currentJob.targetDurationMin || 5}min.mp4`
                        )}
                        className="h-8 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.18] border border-white/15 text-zinc-100 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        title={t('Descargar el vídeo completo en MP4', 'Download the full video as MP4')}
                      >
                        <Download className="w-3.5 h-3.5 text-sky-400" />
                        <span>{t('Descargar MP4', 'Download MP4')}</span>
                      </a>
                      <button
                        type="button"
                        disabled={Boolean(uploadingKeys[`${currentJob.id}:master`])}
                        onClick={() =>
                          currentJob.masterUrl &&
                          void handleUploadPartToDrive(
                            currentJob,
                            'master',
                            `${isEn ? 'Full Recap' : 'Resumen Completo'} ${currentJob.targetDurationMin || 5}min`,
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
                        <span>{t('Guardar en Google Drive', 'Save to Google Drive')}</span>
                      </button>
                    </div>
                  </div>
                  {currentJob.chapters && currentJob.chapters.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/10">
                      {currentJob.chapters.map((ch, idx) => (
                        <button
                          key={ch.partKey}
                          type="button"
                          onClick={() => handleSeekToChapter(currentJob, ch.startSec, ch.actTitle)}
                          className="h-7 px-2.5 rounded-lg bg-black/45 hover:bg-[#9146FF]/30 border border-white/10 text-[10px] font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <span className="font-mono text-[#C4B5FD] tabular-nums">
                            {formatChapterTimestamp(ch.startSec)}
                          </span>
                          <span>
                            {idx + 1}. {ch.actTitle}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {movieRecapJobs.length > 0 && (
            <section className="space-y-2.5 pt-2 border-t border-white/[0.08]">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                {t(`Resúmenes creados (${movieRecapJobs.length})`, `Created recaps (${movieRecapJobs.length})`)}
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
                        {job.layout.replace('_parts', isEn ? ' parts' : ' partes')} · {job.preferLang} ·{' '}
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
                      aria-label={t('Eliminar resumen local', 'Delete local recap')}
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
