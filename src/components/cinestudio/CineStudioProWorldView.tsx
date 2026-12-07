import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  CloudUpload,
  Download,
  FileArchive,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Tv,
  Wand2,
} from 'lucide-react';
import type { AppLanguage, CatalogMovie } from '../../types';
import {
  CINE_STUDIO_VOICES,
  type CineStudioAspectRatio,
  type CineStudioColorGrade,
  type CineStudioMusicMood,
  type CineStudioNarrativeStyle,
  type CineStudioResolution,
  type CineStudioSubtitlePreset,
} from '../../../shared/cineStudioTypes';
import { useCineStudioStore } from '../../store/useCineStudioStore';
import { useDriveStore } from '../../store/useDriveStore';
import { castMediaUrlToPairedTv } from '../../utils/tvCastHelper';
import { triggerHaptic } from '../../utils/haptics';
import {
  CineStudioTimeline,
  computeEffectiveSceneDuration,
} from './CineStudioTimeline';

interface CineStudioProWorldViewProps {
  lang: AppLanguage;
  roomId?: string;
  hasConnectedSmartTv?: boolean;
  onPlayVideo: (
    rawUrl: string,
    meta?: { title?: string; subtitle?: string; poster?: string }
  ) => void;
}

const COLOR_GRADES: Array<{ id: CineStudioColorGrade; label: string }> = [
  { id: 'teal_orange', label: 'Cine Teal & Orange' },
  { id: 'dark_thriller', label: 'Thriller Oscuro' },
  { id: 'vibrant_hdr', label: 'HDR Vibrante' },
  { id: 'retro_vhs', label: 'Retro Película' },
  { id: 'none', label: 'Original sin LUT' },
];

const SUBTITLE_PRESETS: Array<{ id: CineStudioSubtitlePreset; label: string }> = [
  { id: 'viral_karaoke', label: 'Karaoke Viral (Palabra a palabra)' },
  { id: 'neon_pop', label: 'Neón Cian Pop' },
  { id: 'cinema_minimal', label: 'Cine Minimalista' },
  { id: 'bold_yellow', label: 'Amarillo Impacto' },
  { id: 'none', label: 'Sin subtítulos' },
];

const MUSIC_MOODS: Array<{ id: CineStudioMusicMood; label: string }> = [
  { id: 'epic_orchestral', label: 'Orquesta Épica' },
  { id: 'dark_tension', label: 'Tensión / Suspense' },
  { id: 'action_synth', label: 'Pulso de Acción' },
  { id: 'emotional_piano', label: 'Piano Emotivo' },
  { id: 'none', label: 'Sin música' },
];

const NARRATIVE_STYLES: Array<{ id: CineStudioNarrativeStyle; label: string }> = [
  { id: 'epic', label: 'Narrador Épico' },
  { id: 'viral_fast', label: 'Viral Ágil' },
  { id: 'trailer', label: 'Tráiler Suspense' },
  { id: 'critic_ending', label: 'Análisis Profundo' },
  { id: 'no_narrator', label: 'Solo Escenas + Subs' },
];

function previewFilterForColorGrade(grade: CineStudioColorGrade): string {
  switch (grade) {
    case 'teal_orange':
      return 'contrast(1.08) saturate(1.18)';
    case 'dark_thriller':
      return 'contrast(1.16) brightness(0.92) saturate(0.78)';
    case 'vibrant_hdr':
      return 'contrast(1.1) saturate(1.26) brightness(1.03)';
    case 'retro_vhs':
      return 'contrast(1.04) saturate(0.84) sepia(0.18)';
    default:
      return 'none';
  }
}

function formatSecClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export const CineStudioProWorldView: React.FC<CineStudioProWorldViewProps> = ({
  roomId,
  hasConnectedSmartTv = false,
  onPlayVideo,
}) => {
  const projects = useCineStudioStore((s) => s.projects);
  const activeProject = useCineStudioStore((s) => s.activeProject);
  const selectedSceneId = useCineStudioStore((s) => s.selectedSceneId);
  const seedMovie = useCineStudioStore((s) => s.seedMovie);
  const analyzing = useCineStudioStore((s) => s.analyzing);
  const copilotLoading = useCineStudioStore((s) => s.copilotLoading);
  const ttsLoadingSceneId = useCineStudioStore((s) => s.ttsLoadingSceneId);
  const storeError = useCineStudioStore((s) => s.error);
  const copilotSummary = useCineStudioStore((s) => s.copilotSummary);
  const historyPast = useCineStudioStore((s) => s.historyPast);
  const historyFuture = useCineStudioStore((s) => s.historyFuture);

  const setSeedMovie = useCineStudioStore((s) => s.setSeedMovie);
  const loadProjects = useCineStudioStore((s) => s.loadProjects);
  const selectProject = useCineStudioStore((s) => s.selectProject);
  const selectScene = useCineStudioStore((s) => s.selectScene);
  const analyzeMovie = useCineStudioStore((s) => s.analyzeMovie);
  const patchProject = useCineStudioStore((s) => s.patchProject);
  const undo = useCineStudioStore((s) => s.undo);
  const redo = useCineStudioStore((s) => s.redo);
  const swapSceneCandidate = useCineStudioStore((s) => s.swapSceneCandidate);
  const moveScene = useCineStudioStore((s) => s.moveScene);
  const duplicateScene = useCineStudioStore((s) => s.duplicateScene);
  const splitScene = useCineStudioStore((s) => s.splitScene);
  const deleteScene = useCineStudioStore((s) => s.deleteScene);
  const regenerateSceneTts = useCineStudioStore((s) => s.regenerateSceneTts);
  const runCopilotEdit = useCineStudioStore((s) => s.runCopilotEdit);
  const startRender = useCineStudioStore((s) => s.startRender);
  const cancelRender = useCineStudioStore((s) => s.cancelRender);
  const deleteProject = useCineStudioStore((s) => s.deleteProject);

  const isDriveConnected = useDriveStore((s) => s.isConnected);
  const connectDrive = useDriveStore((s) => s.connectDrive);
  const uploadUrlToDrive = useDriveStore((s) => s.uploadUrlToDrive);

  const [movieQuery, setMovieQuery] = useState('');
  const [searchHits, setSearchHits] = useState<CatalogMovie[]>([]);
  const [searchingCatalog, setSearchingCatalog] = useState(false);
  const [chosenMovie, setChosenMovie] = useState<CatalogMovie | null>(null);

  const [newPreferLang, setNewPreferLang] = useState<'ES' | 'LAT' | 'VOSE' | 'EN'>('ES');
  const [newPartCount, setNewPartCount] = useState<2 | 3 | 4 | 5>(4);
  const [newDurationMin, setNewDurationMin] = useState<1 | 2 | 3 | 4 | 5 | 6 | 10>(3);
  const [newAspectRatio, setNewAspectRatio] = useState<CineStudioAspectRatio>('16:9');
  const [newStyle, setNewStyle] = useState<CineStudioNarrativeStyle>('epic');
  const [newSpoilerFree, setNewSpoilerFree] = useState(true);

  const [leftTab, setLeftTab] = useState<'candidates' | 'analysis' | 'projects'>('candidates');
  const [inspectorTab, setInspectorTab] = useState<'scene' | 'master'>('scene');
  const [copilotPrompt, setCopilotPrompt] = useState('');
  const [playheadSec, setPlayheadSec] = useState(0);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [monitorMode, setMonitorMode] = useState<'storyboard' | 'rendered'>('storyboard');
  const [activeAudioTimeSec, setActiveAudioTimeSec] = useState(0);
  const [driveUploadingKey, setDriveUploadingKey] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const draftNarrationRef = useRef<{ id: string; nar: string; sub: string }>({
    id: '',
    nar: '',
    sub: '',
  });
  const [narrationDraft, setNarrationDraft] = useState('');
  const [subtitleDraft, setSubtitleDraft] = useState('');

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (seedMovie) {
      setChosenMovie(seedMovie);
      setMovieQuery(seedMovie.title);
      setSearchHits([]);
    }
  }, [seedMovie]);

  const selectedScene = useMemo(() => {
    if (!activeProject) return null;
    return (
      activeProject.scenes.find((s) => s.id === selectedSceneId) ||
      activeProject.scenes[0] ||
      null
    );
  }, [activeProject, selectedSceneId]);

  useEffect(() => {
    if (selectedScene && draftNarrationRef.current.id !== selectedScene.id) {
      draftNarrationRef.current = {
        id: selectedScene.id,
        nar: selectedScene.narrationText,
        sub: selectedScene.subtitleText,
      };
      setNarrationDraft(selectedScene.narrationText);
      setSubtitleDraft(selectedScene.subtitleText);
    }
  }, [selectedScene]);

  const notify = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((curr) => (curr === msg ? null : curr)), 4200);
  };

  const searchAbortRef = useRef<AbortController | null>(null);
  const searchDebounceRef = useRef<number | null>(null);

  const runCatalogSearch = async (q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      searchAbortRef.current?.abort();
      setSearchHits([]);
      setSearchingCatalog(false);
      return;
    }
    searchAbortRef.current?.abort();
    const ctrl = new AbortController();
    searchAbortRef.current = ctrl;
    setSearchingCatalog(true);
    try {
      const res = await fetch(
        `/api/catalog/movies?provider=all&category=trending&page=1&query=${encodeURIComponent(trimmed)}`,
        { signal: ctrl.signal }
      );
      if (ctrl.signal.aborted) return;
      if (!res.ok) {
        setSearchHits([]);
        return;
      }
      const json = (await res.json()) as { items?: CatalogMovie[]; movies?: CatalogMovie[]; results?: CatalogMovie[] };
      if (ctrl.signal.aborted) return;
      const list = Array.isArray(json.movies)
        ? json.movies
        : Array.isArray(json.items)
          ? json.items
          : Array.isArray(json.results)
            ? json.results
            : [];
      setSearchHits(list.filter((m) => m.mediaType !== 'tv').slice(0, 10));
    } catch {
      if (!ctrl.signal.aborted) setSearchHits([]);
    } finally {
      if (!ctrl.signal.aborted) setSearchingCatalog(false);
    }
  };

  const handleCatalogSearch = (q: string) => {
    setMovieQuery(q);
    if (searchDebounceRef.current) window.clearTimeout(searchDebounceRef.current);
    if (q.trim().length < 2) {
      searchAbortRef.current?.abort();
      setSearchHits([]);
      setSearchingCatalog(false);
      return;
    }
    searchDebounceRef.current = window.setTimeout(() => {
      void runCatalogSearch(q);
    }, 240);
  };

  const handleAnalyzeSelected = async () => {
    const movie = chosenMovie;
    const title = movie?.title || movieQuery.trim();
    if (!title) {
      notify('Escribe o selecciona una película del catálogo primero.');
      return;
    }
    triggerHaptic('medium');
    const created = await analyzeMovie({
      title,
      origTitle: movie?.originalTitle,
      year: movie?.year,
      tmdbId: movie?.tmdbId,
      poster: movie?.poster,
      preferLang: newPreferLang,
      partCount: newPartCount,
      targetDurationMin: newDurationMin,
      aspectRatio: newAspectRatio,
      narrativeStyle: newStyle,
      spoilerFree: newSpoilerFree,
      movidyUrl: movie?.movidyUrl,
      gnulaUrl: movie?.gnulaUrl,
      vestUrl: movie?.vestUrl,
      directUrl: movie?.directPlaybackUrl,
    });
    if (created) {
      setSeedMovie(null);
      setSearchHits([]);
      setMonitorMode('storyboard');
      if (created.status === 'ready') {
        notify(`Proyecto "${created.title}" analizado y listo para editar.`);
      }
    }
  };

  const handlePlayPreviewToggle = () => {
    if (!selectedScene) return;
    const audioEl = audioRef.current;
    if (isPreviewPlaying) {
      audioEl?.pause();
      setIsPreviewPlaying(false);
      return;
    }
    if (selectedScene.narrationAudioUrl && audioEl) {
      audioEl.src = selectedScene.narrationAudioUrl;
      audioEl.currentTime = 0;
      void audioEl.play().catch(() => {});
      setIsPreviewPlaying(true);
    } else {
      notify('Esta escena usa diálogo original o aún no tiene voz TTS generada.');
    }
  };

  const activeWordHighlightIndex = useMemo(() => {
    if (!selectedScene?.wordTimestamps?.length || !isPreviewPlaying) return -1;
    return selectedScene.wordTimestamps.findIndex(
      (w) => activeAudioTimeSec >= w.startSec && activeAudioTimeSec <= w.endSec + 0.15
    );
  }, [selectedScene, activeAudioTimeSec, isPreviewPlaying]);

  const totalEstimatedSec = useMemo(() => {
    if (!activeProject) return 0;
    const intro = activeProject.introCardEnabled ? 2.4 : 0;
    return Math.round(
      intro +
        activeProject.scenes.reduce(
          (sum, sc) => sum + computeEffectiveSceneDuration(sc, activeProject),
          0
        )
    );
  }, [activeProject]);

  const handleUploadMasterToDrive = async (url: string, fileName: string, label: string) => {
    if (!activeProject) return;
    if (!isDriveConnected) {
      await connectDrive();
      if (!useDriveStore.getState().isConnected) return;
    }
    setDriveUploadingKey(label);
    const ok = await uploadUrlToDrive({
      videoUrl: url,
      title: `${activeProject.title} · ${label}`,
      fileName,
      folderKind: 'movie_recaps',
      subfolderName: activeProject.title,
      riffanRefId: `${activeProject.id}:${label}`,
    });
    setDriveUploadingKey(null);
    if (ok) {
      notify(`"${fileName}" subido correctamente a Google Drive.`);
    }
  };

  const isRendering = activeProject?.status === 'rendering' || activeProject?.status === 'analyzing';

  return (
    <div className="space-y-4 pb-8 font-sans">
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setActiveAudioTimeSec(e.currentTarget.currentTime)}
        onEnded={() => {
          setIsPreviewPlaying(false);
          setActiveAudioTimeSec(0);
        }}
        className="hidden"
      />

      {/* TOP STUDIO BAR: Movie Source Picker & Real Analysis Trigger */}
      <section className="rounded-xl bg-[#0B0C13] border border-white/[0.08] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#9146FF]/20 border border-[#9146FF]/40 text-[#C4B5FD] flex items-center justify-center shrink-0">
              <Clapperboard className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight truncate">
                Riffan CineStudio Pro · Editor NLE de Resúmenes
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                Analiza películas de tus servidores, ajusta escenas y subtítulos karaoke y descarga MP4 sin fallos
              </p>
            </div>
          </div>

          {projects.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="cinestudio-project-switch" className="text-xs text-zinc-400 whitespace-nowrap">
                Proyecto activo:
              </label>
              <select
                id="cinestudio-project-switch"
                value={activeProject?.id || ''}
                onChange={(e) => {
                  if (e.target.value) void selectProject(e.target.value);
                }}
                className="h-9 px-2.5 rounded-lg bg-[#07080D] border border-white/[0.1] text-xs font-medium text-white max-w-[220px]"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.targetDurationMin}m · {p.aspectRatio})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Search & Analyze Form */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start">
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={movieQuery}
              onChange={(e) => handleCatalogSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && movieQuery.trim().length >= 2 && !analyzing) {
                  setSearchHits([]);
                  void handleAnalyzeSelected();
                }
              }}
              placeholder="Busca una película (ej. Dune, Gladiator, Batman)..."
              className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#07080D] border border-white/[0.1] focus:border-[#9146FF] text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
            />
            {searchingCatalog && (
              <Loader2 className="w-4 h-4 animate-spin text-[#A78BFA] absolute right-3 top-1/2 -translate-y-1/2" />
            )}

            {searchHits.length > 0 && (
              <div className="absolute left-0 right-0 mt-1.5 rounded-xl bg-[#0C0D15] border border-white/[0.12] shadow-2xl z-30 max-h-64 overflow-y-auto divide-y divide-white/[0.06]">
                {searchHits.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setChosenMovie(m);
                      setMovieQuery(m.title);
                      setSearchHits([]);
                    }}
                    className="w-full p-2.5 hover:bg-white/[0.06] flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    {m.poster ? (
                      <img src={m.poster} alt="" className="w-8 h-11 rounded object-cover shrink-0" />
                    ) : (
                      <div className="w-8 h-11 rounded bg-white/[0.05] shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate">{m.title}</p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {m.year || 'HD'} · {(m.languages || ['ES']).join('/')}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 flex flex-wrap items-center gap-2">
            <select
              value={newPreferLang}
              onChange={(e) => setNewPreferLang(e.target.value as 'ES' | 'LAT' | 'VOSE' | 'EN')}
              aria-label="Idioma"
              className="h-10 px-2.5 rounded-lg bg-[#07080D] border border-white/[0.1] text-xs text-white"
            >
              <option value="ES">Castellano</option>
              <option value="LAT">Latino</option>
              <option value="VOSE">VOSE</option>
              <option value="EN">English</option>
            </select>

            <select
              value={newDurationMin}
              onChange={(e) => setNewDurationMin(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 | 10)}
              aria-label="Duración"
              className="h-10 px-2.5 rounded-lg bg-[#07080D] border border-white/[0.1] text-xs text-white font-mono tabular-nums"
            >
              <option value={1}>1 min (Short)</option>
              <option value={2}>2 min</option>
              <option value={3}>3 min</option>
              <option value={5}>5 min</option>
              <option value={10}>10 min (Full)</option>
            </select>

            <select
              value={newPartCount}
              onChange={(e) => setNewPartCount(Number(e.target.value) as 2 | 3 | 4 | 5)}
              aria-label="Actos"
              className="h-10 px-2.5 rounded-lg bg-[#07080D] border border-white/[0.1] text-xs text-white font-mono tabular-nums"
            >
              <option value={2}>2 actos</option>
              <option value={3}>3 actos</option>
              <option value={4}>4 actos</option>
              <option value={5}>5 actos</option>
            </select>

            <select
              value={newAspectRatio}
              onChange={(e) => setNewAspectRatio(e.target.value as CineStudioAspectRatio)}
              aria-label="Formato"
              className="h-10 px-2.5 rounded-lg bg-[#07080D] border border-white/[0.1] text-xs text-white font-mono"
            >
              <option value="16:9">16:9 YouTube</option>
              <option value="9:16">9:16 TikTok</option>
              <option value="1:1">1:1 Feed</option>
            </select>

            <select
              value={newStyle}
              onChange={(e) => setNewStyle(e.target.value as CineStudioNarrativeStyle)}
              aria-label="Estilo narrativo"
              className="h-10 px-2.5 rounded-lg bg-[#07080D] border border-white/[0.1] text-xs text-white"
            >
              {NARRATIVE_STYLES.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setNewSpoilerFree((v) => !v)}
              aria-pressed={newSpoilerFree}
              className={`h-10 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                newSpoilerFree
                  ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                  : 'bg-[#07080D] border-white/[0.1] text-zinc-400'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Anti-Spoiler</span>
            </button>

            <button
              type="button"
              onClick={() => void handleAnalyzeSelected()}
              disabled={analyzing || (!movieQuery.trim() && !chosenMovie)}
              className="h-10 px-4 rounded-lg bg-[#9146FF] hover:bg-[#7C3AED] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{analyzing ? 'Analizando película...' : 'Analizar y Abrir NLE'}</span>
            </button>
          </div>
        </div>
      </section>

      {(storeError || toastMsg || copilotSummary) && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
            storeError
              ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
              : 'bg-sky-950/45 border-sky-400/35 text-sky-100'
          }`}
        >
          <span>{storeError || toastMsg || `Copiloto IA: ${copilotSummary}`}</span>
        </div>
      )}

      {/* EMPTY ONBOARDING STATE OR LIVE STREAMING ANALYSIS PROGRESS */}
      {!activeProject ? (
        <section className="rounded-xl bg-[#0B0C13] border border-white/[0.08] p-8 text-center space-y-3">
          <Film className="w-10 h-10 text-[#A78BFA] mx-auto" />
          <h3 className="font-display font-bold text-lg text-white">
            Selecciona una película arriba para abrir tu montaje multipista
          </h3>
          <p className="text-xs sm:text-sm text-zinc-400 max-w-xl mx-auto">
            CineStudio Pro detecta cortes reales con FFmpeg, analiza fotogramas y subtítulos con Gemini Vision, genera locución neural palabra a palabra y renderiza MP4 listos para descargar o subir a Drive.
          </p>
        </section>
      ) : activeProject.status === 'analyzing' ? (
        <section className="rounded-xl bg-[#0B0C13] border border-[#9146FF]/35 p-6 sm:p-8 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Loader2 className="w-6 h-6 animate-spin text-[#A78BFA] shrink-0" />
              <div className="min-w-0">
                <h3 className="font-display font-bold text-base sm:text-lg text-white truncate">
                  Analizando "{activeProject.title}" en CineStudio Pro...
                </h3>
                <p className="text-xs text-zinc-300 truncate">{activeProject.statusMessage}</p>
              </div>
            </div>
            <span className="font-mono text-sm font-bold text-[#C4B5FD] tabular-nums shrink-0">
              {activeProject.progressPct}%
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-white/[0.07] overflow-hidden">
            <div
              style={{ width: `${Math.max(8, activeProject.progressPct)}%` }}
              className="h-full bg-gradient-to-r from-[#9146FF] to-[#38BDF8] transition-all duration-300"
            />
          </div>
          <p className="text-[11px] text-zinc-400">
            Extrayendo fotogramas reales, picos de audio, guión cronológico sin spoilers y voz neural...
          </p>
        </section>
      ) : (
        <>
          {/* 3-PANE PROFESSIONAL NLE STUDIO WORKSPACE */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
            {/* LEFT PANE: Candidates / Analysis Report / Saved Projects */}
            <aside className="lg:col-span-3 rounded-xl bg-[#0B0C13] border border-white/[0.08] overflow-hidden flex flex-col max-h-[560px]">
              <div className="grid grid-cols-3 border-b border-white/[0.08] bg-[#0E0F18] text-xs font-semibold">
                {(
                  [
                    { id: 'candidates', label: `Escenas (${activeProject.candidatePool.length})` },
                    { id: 'analysis', label: 'Análisis' },
                    { id: 'projects', label: `Proyectos (${projects.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLeftTab(tab.id)}
                    className={`py-2.5 px-2 text-center cursor-pointer transition-colors border-b-2 ${
                      leftTab === tab.id
                        ? 'border-[#9146FF] text-white bg-white/[0.04]'
                        : 'border-transparent text-zinc-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar p-2.5 space-y-2">
                {leftTab === 'candidates' && (
                  <>
                    <p className="text-[11px] text-zinc-400 px-1">
                      Pulsa cualquier escena candidata para reemplazar la toma seleccionada en V1:
                    </p>
                    {activeProject.candidatePool.map((cand) => {
                      const usedBySelected =
                        selectedScene && Math.abs(selectedScene.sourceStartSec - cand.startSec) < 3;
                      return (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => {
                            if (selectedScene) {
                              triggerHaptic('light');
                              void swapSceneCandidate(selectedScene.id, cand.id);
                              notify(`Escena reemplazada por toma @ ${formatSecClock(cand.startSec)}`);
                            }
                          }}
                          className={`w-full rounded-lg border p-2 flex items-center gap-2.5 text-left cursor-pointer transition-colors ${
                            usedBySelected
                              ? 'border-[#9146FF]/60 bg-[#9146FF]/12'
                              : 'border-white/[0.07] bg-[#07080D] hover:border-white/25'
                          }`}
                        >
                          {cand.thumbnailDataUrl ? (
                            <img
                              src={cand.thumbnailDataUrl}
                              alt=""
                              className="w-16 h-10 rounded object-cover shrink-0 bg-black"
                            />
                          ) : (
                            <div className="w-16 h-10 rounded bg-white/[0.05] flex items-center justify-center shrink-0">
                              <Film className="w-4 h-4 text-zinc-500" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="font-mono text-xs font-semibold text-white tabular-nums">
                              {formatSecClock(cand.startSec)} · {cand.durationSec}s
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              Pico {Math.round(cand.audioPeakScore * 100)}% · Pan{' '}
                              {Math.round(cand.focalPanRatio * 100)}% · {cand.sceneTag}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </>
                )}

                {leftTab === 'analysis' && activeProject.analysis && (
                  <div className="space-y-2.5 text-xs p-1">
                    <div className="flex justify-between py-1 border-b border-white/[0.06]">
                      <span className="text-zinc-400">Fuente resuelta</span>
                      <span className="font-mono text-white">
                        {activeProject.analysis.streamResolved
                          ? activeProject.analysis.sourceKind.toUpperCase()
                          : 'Plan heurístico'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/[0.06]">
                      <span className="text-zinc-400">Duración fuente</span>
                      <span className="font-mono tabular-nums text-white">
                        {formatSecClock(activeProject.analysis.sourceDurationSec)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/[0.06]">
                      <span className="text-zinc-400">Fotogramas analizados</span>
                      <span className="font-mono tabular-nums text-white">
                        {activeProject.analysis.visualSamplesAnalyzed}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/[0.06]">
                      <span className="text-zinc-400">Subtítulos extraídos</span>
                      <span className="font-mono tabular-nums text-white">
                        {activeProject.analysis.extractedSubtitleCuesCount}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/[0.06]">
                      <span className="text-zinc-400">Cortes de escena FFmpeg</span>
                      <span className="font-mono tabular-nums text-white">
                        {activeProject.analysis.detectedSceneCutsSec.length}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/[0.06]">
                      <span className="text-zinc-400">Límite Anti-Spoiler</span>
                      <span className="font-mono tabular-nums text-emerald-300">
                        {activeProject.analysis.antiSpoilerMaxSec
                          ? `<= ${formatSecClock(activeProject.analysis.antiSpoilerMaxSec)}`
                          : 'Desactivado'}
                      </span>
                    </div>
                    <div className="pt-1 text-[11px] text-zinc-400">
                      Motor: <span className="font-mono text-zinc-200">{activeProject.analysis.strategyUsed}</span>
                    </div>
                  </div>
                )}

                {leftTab === 'projects' && (
                  <div className="space-y-2">
                    {projects.map((p) => (
                      <div
                        key={p.id}
                        className={`rounded-lg border p-2.5 flex items-center justify-between gap-2 ${
                          p.id === activeProject.id
                            ? 'border-[#9146FF] bg-[#9146FF]/12'
                            : 'border-white/[0.08] bg-[#07080D]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void selectProject(p.id)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <p className="text-xs font-semibold text-white truncate">{p.title}</p>
                          <p className="text-[11px] font-mono text-zinc-400 tabular-nums">
                            {p.targetDurationMin}m · {p.aspectRatio} · {p.status}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteProject(p.id)}
                          title="Eliminar proyecto"
                          className="p-1.5 rounded-md hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>

            {/* CENTER PANE: Monitor Preview + AI Copilot Bar */}
            <div className="lg:col-span-5 space-y-3">
              <div className="rounded-xl bg-[#0B0C13] border border-white/[0.08] overflow-hidden">
                <div className="px-3 py-2 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#0E0F18]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-semibold text-white truncate">
                      {activeProject.title}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400 tabular-nums shrink-0">
                      {activeProject.aspectRatio} · {activeProject.resolution} · ~{formatSecClock(totalEstimatedSec)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setMonitorMode('storyboard')}
                      className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        monitorMode === 'storyboard'
                          ? 'bg-[#9146FF] text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Escena
                    </button>
                    {activeProject.outputs.masterUrl && (
                      <button
                        type="button"
                        onClick={() => setMonitorMode('rendered')}
                        className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                          monitorMode === 'rendered'
                            ? 'bg-emerald-600 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        MP4 Final
                      </button>
                    )}
                  </div>
                </div>

                {/* Aspect-Matched Preview Frame */}
                <div className="p-3 bg-[#05060A] flex items-center justify-center min-h-[300px]">
                  {monitorMode === 'rendered' && activeProject.outputs.masterUrl ? (
                    <video
                      key={activeProject.outputs.masterUrl}
                      src={activeProject.outputs.masterUrl}
                      poster={activeProject.outputs.thumbnailUrl}
                      controls
                      playsInline
                      className={`rounded-lg bg-black max-h-[340px] ${
                        activeProject.aspectRatio === '9:16'
                          ? 'aspect-[9/16] h-[330px]'
                          : activeProject.aspectRatio === '1:1'
                            ? 'aspect-square h-[310px]'
                            : 'w-full aspect-video'
                      }`}
                    />
                  ) : (
                    <div
                      className={`relative rounded-lg overflow-hidden bg-black border border-white/[0.08] flex items-center justify-center ${
                        activeProject.aspectRatio === '9:16'
                          ? 'aspect-[9/16] h-[320px]'
                          : activeProject.aspectRatio === '1:1'
                            ? 'aspect-square h-[300px]'
                            : 'w-full aspect-video'
                      }`}
                    >
                      {selectedScene?.thumbnailDataUrl || activeProject.poster ? (
                        <img
                          src={selectedScene?.thumbnailDataUrl || activeProject.poster}
                          alt={selectedScene?.actTitle || activeProject.title}
                          style={{ filter: previewFilterForColorGrade(activeProject.colorGrade) }}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Film className="w-10 h-10 text-zinc-700" />
                      )}

                      {activeProject.watermarkEnabled && activeProject.watermarkText && (
                        <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/65 font-mono text-[10px] font-bold text-white/85">
                          {activeProject.watermarkText}
                        </div>
                      )}

                      <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-black/70 font-mono text-[10px] text-zinc-200 tabular-nums">
                        {selectedScene?.actTitle} · @{formatSecClock(selectedScene?.sourceStartSec || 0)}
                      </div>

                      {/* Synchronized ASS Subtitle Overlay Preview */}
                      {activeProject.subtitlePreset !== 'none' && selectedScene && (
                        <div className="absolute inset-x-3 bottom-4 text-center pointer-events-none">
                          <div
                            className={`inline-block px-3 py-1 rounded-md text-xs sm:text-sm font-bold leading-snug ${
                              activeProject.subtitlePreset === 'cinema_minimal'
                                ? 'bg-black/80 text-white'
                                : activeProject.subtitlePreset === 'neon_pop'
                                  ? 'bg-black/65 text-[#38BDF8]'
                                  : 'bg-black/65 text-white'
                            }`}
                          >
                            {selectedScene.wordTimestamps &&
                            selectedScene.wordTimestamps.length > 0 &&
                            !selectedScene.keepOriginalDialogue ? (
                              selectedScene.wordTimestamps.slice(0, 14).map((w, wi) => (
                                <span
                                  key={`${w.text}-${wi}`}
                                  className={
                                    wi === activeWordHighlightIndex
                                      ? 'text-amber-300 underline decoration-amber-300'
                                      : activeProject.subtitlePreset === 'bold_yellow'
                                        ? 'text-amber-300'
                                        : 'text-white'
                                  }
                                >
                                  {w.text}{' '}
                                </span>
                              ))
                            ) : (
                              <span>{selectedScene.subtitleText || selectedScene.narrationText}</span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Monitor Playback Controls */}
                <div className="px-3 py-2 border-t border-white/[0.08] flex items-center justify-between gap-2 bg-[#0E0F18]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const idx = activeProject.scenes.findIndex((s) => s.id === selectedScene?.id);
                        if (idx > 0) selectScene(activeProject.scenes[idx - 1].id);
                      }}
                      className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-zinc-200 cursor-pointer"
                      aria-label="Escena anterior"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handlePlayPreviewToggle}
                      className="h-8 px-3 rounded-lg bg-[#9146FF] hover:bg-[#7C3AED] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {isPreviewPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isPreviewPlaying ? 'Pausar Voz' : 'Escuchar Voz'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const idx = activeProject.scenes.findIndex((s) => s.id === selectedScene?.id);
                        if (idx >= 0 && idx < activeProject.scenes.length - 1) {
                          selectScene(activeProject.scenes[idx + 1].id);
                        }
                      }}
                      className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-zinc-200 cursor-pointer"
                      aria-label="Siguiente escena"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                    {activeProject.scenes.length} escenas · {activeProject.partCount} actos
                  </span>
                </div>
              </div>

              {/* AI COPILOT EDITOR COMMAND BAR */}
              <div className="rounded-xl bg-[#0B0C13] border border-white/[0.08] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                    <Wand2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Copiloto IA de Montaje
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void runCopilotEdit('Hazlo vertical 9:16 de 90s para TikTok con subtítulos virales')}
                      className="text-[11px] text-[#38BDF8] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      9:16 Viral
                    </button>
                    <span className="text-zinc-600">·</span>
                    <button
                      type="button"
                      onClick={() => void runCopilotEdit('Modo thriller oscuro sin spoilers con tensión')}
                      className="text-[11px] text-[#C4B5FD] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Thriller Sin Spoilers
                    </button>
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={copilotPrompt}
                    onChange={(e) => setCopilotPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && copilotPrompt.trim()) {
                        void runCopilotEdit(copilotPrompt).then(() => setCopilotPrompt(''));
                      }
                    }}
                    placeholder='Ej: "Hazlo épico en 1080p", "Cambia a 9:16 TikTok sin spoilers"...'
                    className="flex-1 h-9 px-3 rounded-lg bg-[#07080D] border border-white/[0.1] focus:border-[#38BDF8] text-xs text-white placeholder:text-zinc-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={copilotLoading || !copilotPrompt.trim()}
                    onClick={() => void runCopilotEdit(copilotPrompt).then(() => setCopilotPrompt(''))}
                    className="h-9 px-3.5 rounded-lg bg-[#38BDF8]/18 hover:bg-[#38BDF8]/30 disabled:opacity-45 border border-[#38BDF8]/40 text-xs font-bold text-sky-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copilotLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                    <span>Aplicar</span>
                  </button>
                </div>
              </div>
            </div>

            {/* RIGHT PANE: Scene Inspector & Master Styling */}
            <aside className="lg:col-span-4 rounded-xl bg-[#0B0C13] border border-white/[0.08] overflow-hidden flex flex-col max-h-[560px]">
              <div className="grid grid-cols-2 border-b border-white/[0.08] bg-[#0E0F18] text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setInspectorTab('scene')}
                  className={`py-2.5 px-3 cursor-pointer border-b-2 ${
                    inspectorTab === 'scene'
                      ? 'border-[#9146FF] text-white bg-white/[0.04]'
                      : 'border-transparent text-zinc-400 hover:text-white'
                  }`}
                >
                  Inspector Escena
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorTab('master')}
                  className={`py-2.5 px-3 cursor-pointer border-b-2 ${
                    inspectorTab === 'master'
                      ? 'border-[#9146FF] text-white bg-white/[0.04]'
                      : 'border-transparent text-zinc-400 hover:text-white'
                  }`}
                >
                  Estilo & Export
                </button>
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar p-3.5 space-y-3.5 text-xs">
                {inspectorTab === 'scene' && selectedScene ? (
                  <>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-zinc-300">Título del acto</label>
                      <input
                        type="text"
                        value={selectedScene.actTitle}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          const nextScenes = activeProject.scenes.map((sc) =>
                            sc.id === selectedScene.id ? { ...sc, actTitle: nextVal } : sc
                          );
                          void patchProject({ scenes: nextScenes }, false);
                        }}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#07080D] border border-white/[0.1] text-white"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] text-zinc-400 block mb-1">
                          Trim In (<span className="font-mono">{selectedScene.trimInSec}s</span>)
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0, Math.floor(selectedScene.sourceDurationSec / 2) - 1)}
                          step={1}
                          value={selectedScene.trimInSec}
                          onChange={(e) => {
                            const trimInSec = Number(e.target.value);
                            const nextScenes = activeProject.scenes.map((sc) =>
                              sc.id === selectedScene.id ? { ...sc, trimInSec } : sc
                            );
                            void patchProject({ scenes: nextScenes }, false);
                          }}
                          className="w-full accent-[#9146FF]"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] text-zinc-400 block mb-1">
                          Trim Out (<span className="font-mono">{selectedScene.trimOutSec}s</span>)
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0, Math.floor(selectedScene.sourceDurationSec / 2) - 1)}
                          step={1}
                          value={selectedScene.trimOutSec}
                          onChange={(e) => {
                            const trimOutSec = Number(e.target.value);
                            const nextScenes = activeProject.scenes.map((sc) =>
                              sc.id === selectedScene.id ? { ...sc, trimOutSec } : sc
                            );
                            void patchProject({ scenes: nextScenes }, false);
                          }}
                          className="w-full accent-[#9146FF]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] text-zinc-400 block mb-1">
                          Velocidad (<span className="font-mono">{selectedScene.speed.toFixed(2)}x</span>)
                        </label>
                        <input
                          type="range"
                          min={0.75}
                          max={1.5}
                          step={0.05}
                          value={selectedScene.speed}
                          onChange={(e) => {
                            const speed = Number(e.target.value);
                            const nextScenes = activeProject.scenes.map((sc) =>
                              sc.id === selectedScene.id ? { ...sc, speed } : sc
                            );
                            void patchProject({ scenes: nextScenes }, false);
                          }}
                          className="w-full accent-[#38BDF8]"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] text-zinc-400 block mb-1">
                          Encuadre 9:16 (<span className="font-mono">{Math.round(selectedScene.focalPanRatio * 100)}%</span>)
                        </label>
                        <input
                          type="range"
                          min={0.14}
                          max={0.86}
                          step={0.02}
                          value={selectedScene.focalPanRatio}
                          onChange={(e) => {
                            const focalPanRatio = Number(e.target.value);
                            const nextScenes = activeProject.scenes.map((sc) =>
                              sc.id === selectedScene.id ? { ...sc, focalPanRatio } : sc
                            );
                            void patchProject({ scenes: nextScenes }, false);
                          }}
                          className="w-full accent-[#38BDF8]"
                        />
                      </div>
                    </div>

                    <label className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg bg-[#07080D] border border-white/[0.08] cursor-pointer">
                      <span className="text-zinc-200 font-medium">
                        Diálogo original al 100% (pausa narrador)
                      </span>
                      <input
                        type="checkbox"
                        checked={selectedScene.keepOriginalDialogue}
                        onChange={(e) => {
                          const keepOriginalDialogue = e.target.checked;
                          const nextScenes = activeProject.scenes.map((sc) =>
                            sc.id === selectedScene.id ? { ...sc, keepOriginalDialogue } : sc
                          );
                          void patchProject({ scenes: nextScenes }, true);
                        }}
                        className="accent-emerald-500 w-4 h-4"
                      />
                    </label>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-semibold text-zinc-300">
                        Guión de voz IA (TTS Neural)
                      </label>
                      <textarea
                        rows={3}
                        value={narrationDraft}
                        onChange={(e) => setNarrationDraft(e.target.value)}
                        className="w-full p-2.5 rounded-lg bg-[#07080D] border border-white/[0.1] focus:border-[#9146FF] text-xs text-white focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-semibold text-zinc-300">
                        Texto de subtítulo
                      </label>
                      <input
                        type="text"
                        value={subtitleDraft}
                        onChange={(e) => setSubtitleDraft(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#07080D] border border-white/[0.1] text-white"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={ttsLoadingSceneId === selectedScene.id}
                      onClick={() =>
                        void regenerateSceneTts(selectedScene.id, {
                          narrationText: narrationDraft,
                          subtitleText: subtitleDraft,
                          voiceId: activeProject.voiceId,
                          voiceRate: activeProject.voiceRate,
                        }).then((ok) => {
                          if (ok) notify('Voz neural y timestamps palabra a palabra regenerados.');
                        })
                      }
                      className="w-full h-9 rounded-lg bg-[#9146FF]/20 hover:bg-[#9146FF]/35 border border-[#9146FF]/50 text-xs font-bold text-[#E9D5FF] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {ttsLoadingSceneId === selectedScene.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Mic className="w-3.5 h-3.5 text-[#38BDF8]" />
                      )}
                      <span>Guardar Guión y Regenerar Voz</span>
                    </button>
                  </>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] text-zinc-400 block mb-1">Formato</label>
                        <select
                          value={activeProject.aspectRatio}
                          onChange={(e) =>
                            void patchProject({ aspectRatio: e.target.value as CineStudioAspectRatio })
                          }
                          className="w-full h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.1] text-white"
                        >
                          <option value="16:9">16:9 Horizontal</option>
                          <option value="9:16">9:16 Vertical</option>
                          <option value="1:1">1:1 Cuadrado</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] text-zinc-400 block mb-1">Calidad MP4</label>
                        <select
                          value={activeProject.resolution}
                          onChange={(e) =>
                            void patchProject({ resolution: e.target.value as CineStudioResolution })
                          }
                          className="w-full h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.1] text-white"
                        >
                          <option value="576p">576p Ligero</option>
                          <option value="720p">720p HD</option>
                          <option value="1080p">1080p Full HD</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] text-zinc-400 block mb-1">Voz Neural</label>
                      <select
                        value={activeProject.voiceId}
                        onChange={(e) => void patchProject({ voiceId: e.target.value })}
                        className="w-full h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.1] text-white"
                      >
                        {CINE_STUDIO_VOICES.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] text-zinc-400 block mb-1">Estilo de Subtítulos (.ASS)</label>
                      <select
                        value={activeProject.subtitlePreset}
                        onChange={(e) =>
                          void patchProject({ subtitlePreset: e.target.value as CineStudioSubtitlePreset })
                        }
                        className="w-full h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.1] text-white"
                      >
                        {SUBTITLE_PRESETS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] text-zinc-400 block mb-1">Etalonaje LUT de Color</label>
                      <select
                        value={activeProject.colorGrade}
                        onChange={(e) =>
                          void patchProject({ colorGrade: e.target.value as CineStudioColorGrade })
                        }
                        className="w-full h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.1] text-white"
                      >
                        {COLOR_GRADES.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] text-zinc-400 block mb-1">Banda Sonora Adaptativa</label>
                      <select
                        value={activeProject.musicMood}
                        onChange={(e) =>
                          void patchProject({ musicMood: e.target.value as CineStudioMusicMood })
                        }
                        className="w-full h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.1] text-white"
                      >
                        {MUSIC_MOODS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <label className="flex items-center justify-between text-zinc-200 cursor-pointer">
                        <span>Sidechain Ducking (baja música al hablar)</span>
                        <input
                          type="checkbox"
                          checked={activeProject.duckingEnabled}
                          onChange={(e) => void patchProject({ duckingEnabled: e.target.checked })}
                          className="accent-[#9146FF] w-4 h-4"
                        />
                      </label>
                      <label className="flex items-center justify-between text-zinc-200 cursor-pointer">
                        <span>Portada Intro animada</span>
                        <input
                          type="checkbox"
                          checked={activeProject.introCardEnabled}
                          onChange={(e) => void patchProject({ introCardEnabled: e.target.checked })}
                          className="accent-[#9146FF] w-4 h-4"
                        />
                      </label>
                      <label className="flex items-center justify-between text-zinc-200 cursor-pointer">
                        <span>Doble exportación automática (16:9 + 9:16)</span>
                        <input
                          type="checkbox"
                          checked={activeProject.exportDualVertical}
                          onChange={(e) => void patchProject({ exportDualVertical: e.target.checked })}
                          className="accent-[#38BDF8] w-4 h-4"
                        />
                      </label>
                      <label className="flex items-center justify-between text-zinc-200 cursor-pointer">
                        <span>Modo Anti-Spoiler estricto (68%)</span>
                        <input
                          type="checkbox"
                          checked={activeProject.spoilerFree}
                          onChange={(e) => void patchProject({ spoilerFree: e.target.checked })}
                          className="accent-emerald-500 w-4 h-4"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </aside>
          </div>

          {/* BOTTOM INTERACTIVE MULTI-TRACK TIMELINE */}
          <CineStudioTimeline
            project={activeProject}
            selectedSceneId={selectedScene?.id || null}
            playheadSec={playheadSec}
            canUndo={historyPast.length > 0}
            canRedo={historyFuture.length > 0}
            onSelectScene={(sceneId, startSec) => {
              selectScene(sceneId);
              setPlayheadSec(startSec);
            }}
            onScrubTimeline={(sec, sceneId) => {
              setPlayheadSec(sec);
              selectScene(sceneId);
            }}
            onUndo={() => void undo()}
            onRedo={() => void redo()}
            onSplitScene={(id) => void splitScene(id)}
            onDuplicateScene={(id) => void duplicateScene(id)}
            onMoveScene={(id, dir) => void moveScene(id, dir)}
            onDeleteScene={(id) => void deleteScene(id)}
          />

          {/* EXPORT ENGINE, VERIFICATION & DOWNLOAD DECK */}
          <section className="rounded-xl bg-[#0B0C13] border border-white/[0.08] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-white flex items-center gap-2">
                  <span>Exportar y Descargar Resumen Verificado</span>
                  {activeProject.status === 'completed' && (
                    <span className="inline-flex items-center gap-1 text-xs text-emerald-300 font-semibold">
                      <Check className="w-3.5 h-3.5" /> Integridad MP4 verificada
                    </span>
                  )}
                </p>
                <p className="text-xs text-zinc-400 truncate mt-0.5">
                  {activeProject.statusMessage}
                  {activeProject.outputs.masterSha256
                    ? ` · SHA256: ${activeProject.outputs.masterSha256.slice(0, 12)}...`
                    : ''}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isRendering ? (
                  <button
                    type="button"
                    onClick={() => void cancelRender()}
                    className="h-10 px-4 rounded-lg bg-rose-500/18 hover:bg-rose-500/28 border border-rose-500/45 text-xs font-bold text-rose-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Cancelar Render ({activeProject.progressPct}%)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startRender()}
                    className="h-10 px-5 rounded-lg bg-[#9146FF] hover:bg-[#7C3AED] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-lg"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>
                      {activeProject.status === 'completed'
                        ? 'Re-Renderizar Master HD'
                        : 'Renderizar y Preparar Descarga'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {isRendering && (
              <div className="w-full h-2 rounded-full bg-white/[0.06] overflow-hidden">
                <div
                  style={{ width: `${Math.max(4, activeProject.progressPct)}%` }}
                  className="h-full bg-gradient-to-r from-[#9146FF] to-[#38BDF8] transition-all duration-300"
                />
              </div>
            )}

            {activeProject.status === 'completed' && activeProject.outputs.masterUrl && (
              <div className="space-y-3 pt-1 border-t border-white/[0.08]">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`${activeProject.outputs.masterUrl}?download=1`}
                    download={activeProject.outputs.masterFileName || 'resumen.mp4'}
                    className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      Descargar Master MP4 (
                      {((activeProject.outputs.masterSizeBytes || 0) / (1024 * 1024)).toFixed(1)} MB)
                    </span>
                  </a>

                  {activeProject.outputs.verticalMasterUrl && (
                    <a
                      href={`${activeProject.outputs.verticalMasterUrl}?download=1`}
                      download={activeProject.outputs.verticalFileName || 'resumen_9_16.mp4'}
                      className="h-10 px-3.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
                      <span>Descargar 9:16 Vertical</span>
                    </a>
                  )}

                  {activeProject.outputs.zipUrl && (
                    <a
                      href={activeProject.outputs.zipUrl}
                      download
                      className="h-10 px-3.5 rounded-lg bg-[#9146FF]/20 hover:bg-[#9146FF]/35 border border-[#9146FF]/45 text-[#E9D5FF] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <FileArchive className="w-3.5 h-3.5" />
                      <span>Pack Completo .ZIP</span>
                    </a>
                  )}

                  {activeProject.outputs.srtUrl && (
                    <a
                      href={`${activeProject.outputs.srtUrl}?download=1`}
                      download="subtitulos.srt"
                      className="h-10 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>.SRT</span>
                    </a>
                  )}

                  {activeProject.outputs.thumbnailUrl && (
                    <a
                      href={`${activeProject.outputs.thumbnailUrl}?download=1`}
                      download="portada.jpg"
                      className="h-10 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Portada .JPG</span>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      onPlayVideo(activeProject.outputs.masterUrl!, {
                        title: `${activeProject.title} · Resumen CineStudio Pro`,
                        poster: activeProject.outputs.thumbnailUrl,
                      })
                    }
                    className="h-10 px-3.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Abrir en Reproductor</span>
                  </button>

                  {hasConnectedSmartTv && (
                    <button
                      type="button"
                      onClick={() =>
                        void castMediaUrlToPairedTv({
                          url: activeProject.outputs.masterUrl!,
                          title: `${activeProject.title} · CineStudio Pro`,
                          roomId,
                        })
                      }
                      className="h-10 px-3.5 rounded-lg bg-sky-500/18 hover:bg-sky-500/28 border border-sky-400/40 text-sky-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Tv className="w-3.5 h-3.5" />
                      <span>Proyectar en TV</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={driveUploadingKey === 'Master'}
                    onClick={() =>
                      void handleUploadMasterToDrive(
                        activeProject.outputs.masterUrl!,
                        activeProject.outputs.masterFileName || `${activeProject.title}.mp4`,
                        'Master'
                      )
                    }
                    className="h-10 px-3.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {driveUploadingKey === 'Master' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5 text-sky-300" />
                    )}
                    <span>Subir a Drive</span>
                  </button>
                </div>

                {activeProject.outputs.parts.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {activeProject.outputs.parts.map((pt) => (
                      <div
                        key={pt.partKey}
                        className="rounded-lg bg-[#07080D] border border-white/[0.08] p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            Parte {pt.partIndex + 1} · {pt.actTitle}
                          </p>
                          <p className="text-[11px] font-mono text-zinc-400 tabular-nums">
                            {formatSecClock(pt.durationSec)} ·{' '}
                            {(pt.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                          </p>
                        </div>
                        <a
                          href={`${pt.videoUrl}?download=1`}
                          download={pt.fileName}
                          title={`Descargar ${pt.fileName}`}
                          className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-emerald-600 text-zinc-200 hover:text-white flex items-center justify-center shrink-0 transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
