import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileText,
  Film,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Square,
  Subtitles,
  Tv,
  Upload,
  Volume2,
  Zap,
} from 'lucide-react';
import type { AppLanguage, CatalogMovie } from '../../types';
import {
  CINE_STUDIO_VOICES,
  defaultVoiceForLang,
  isVoiceCompatibleWithLang,
  type CineStudioColorGrade,
  type CineStudioPartBannerStyle,
  type CineStudioProject,
  type CineStudioReframeMode,
  type CineStudioResolution,
  type CineStudioSubtitlePreset,
} from '../../../shared/cineStudioTypes';
import {
  extractSafeTmdbId,
  type CineStudioSourceOption,
} from '../../../shared/cineStudioSourceResolver';
import { useCineStudioStore } from '../../store/useCineStudioStore';
import { useDriveStore } from '../../store/useDriveStore';
import { castMediaUrlToPairedTv } from '../../utils/tvCastHelper';
import { triggerHaptic } from '../../utils/haptics';
import {
  CineStudioTimeline,
  computeEffectiveSceneDuration,
} from './CineStudioTimeline';
import { StudioWorkspaceHeader } from './StudioWorkspaceHeader';
import { StudioMotionCaptionPreview } from './StudioMotionCaptionPreview';
import { MotionProgressRing } from '../../design-system/primitives/MotionProgressRing';
import { StudioMotionLayerEditor } from './StudioMotionLayerEditor';
import { normalizeMotionLayers } from '../../../shared/studioMotionLayers';
import {
  convertSubtitleToSrt,
  formatSubtitleSourceLabel,
  parseExternalRecapScriptJson,
  suggestSrtFileName,
  type RemoteSubtitleTrack,
} from '../../../shared/studioChatPrompt';
import {
  buildCineStudioV3MasterPrompt,
  buildCineStudioV3MinimalExample,
  CINESTUDIO_V3_EXPORT_PROFILES,
  formatMsToTimestamp,
  resolveExternalSourceVideoUrl,
  type CineStudioV3ExportQualityProfile,
} from '../../../shared/cineStudioV3';
import {
  CineStudioQaAndRepairV3Panel,
  CineStudioReferencePackV3Panel,
  CineStudioSafeZoneOverlay,
  CineStudioSelectivePreviewPanel,
  CineStudioSrtOffsetPanel,
} from './CineStudioV3Panels';
import {
  ScreenplayContextPanel,
  type ScreenplaySelectionState,
} from './ScreenplayContextPanel';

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
  { id: 'none', label: 'Original limpio' },
  { id: 'topaz_4k_crisp', label: 'Nitidez HDR 4K' },
  { id: 'teal_orange', label: 'Cine Teal & Orange' },
  { id: 'vibrant_hdr', label: 'HDR Vivo' },
  { id: 'dark_thriller', label: 'Thriller Oscuro' },
  { id: 'retro_vhs', label: 'Película 35mm' },
];

const SUBTITLE_PRESETS: Array<{ id: CineStudioSubtitlePreset; label: string }> = [
  { id: 'viral_karaoke', label: 'Karaoke Dinámico (2-3 palabras)' },
  { id: 'cinematic_bold', label: 'Cinematic Bold' },
  { id: 'single_word_flash', label: 'Palabra a Palabra (1 palabra)' },
  { id: 'cinema_minimal', label: 'Minimal Clean' },
  { id: 'bold_yellow', label: 'Amarillo Alto Contraste' },
  { id: 'neon_pop', label: 'Cian Editorial' },
  { id: 'none', label: 'Sin subtítulos' },
];

const REFRAME_MODES: Array<{ id: CineStudioReframeMode; label: string }> = [
  { id: 'cinematic_hybrid', label: 'Cinematic Hybrid (Recomendado)' },
  { id: 'smart_pan', label: 'Smart Crop (Seguimiento)' },
  { id: 'full_vertical', label: 'Full Vertical 9:16' },
  { id: 'letterbox_blur', label: 'Blurred Background' },
  { id: 'letterbox_black', label: 'Original Cinema (Barras negras)' },
];

const PART_BANNER_STYLES: Array<{ id: CineStudioPartBannerStyle; label: string }> = [
  { id: 'floating_pill', label: 'Etiqueta Limpia PARTE X/Y' },
  { id: 'top_bar_part_badge', label: 'Cabecera Discreta Superior' },
  { id: 'white_pov_header', label: 'Barra Clara Superior' },
  { id: 'none', label: 'Sin cabecera (Limpio)' },
];

const MULTI_VOICES = CINE_STUDIO_VOICES.filter((v) => v.lang === 'MULTI');
const EN_VOICES = CINE_STUDIO_VOICES.filter((v) => v.lang === 'EN');
const ES_VOICES = CINE_STUDIO_VOICES.filter((v) => v.lang === 'ES' || v.lang === 'LAT');

function previewFilterForColorGrade(grade: CineStudioColorGrade): string {
  switch (grade) {
    case 'topaz_4k_crisp':
      return 'contrast(1.14) saturate(1.2) brightness(1.02)';
    case 'teal_orange':
      return 'contrast(1.08) saturate(1.16)';
    case 'dark_thriller':
      return 'contrast(1.16) brightness(0.92) saturate(0.78)';
    case 'vibrant_hdr':
      return 'contrast(1.1) saturate(1.24) brightness(1.03)';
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
  const hasUnrenderedChanges = useCineStudioStore((s) => s.hasUnrenderedChanges);
  const renderStarting = useCineStudioStore((s) => s.renderStarting);
  const renderRequestedPart = useCineStudioStore((s) => s.renderRequestedPart);
  const renderError = useCineStudioStore((s) => s.renderError);
  const renderBlockedIssues = useCineStudioStore((s) => s.renderBlockedIssues);
  const renderCanOverride = useCineStudioStore((s) => s.renderCanOverride);
  const sourcesLoading = useCineStudioStore((s) => s.sourcesLoading);
  const switchingSource = useCineStudioStore((s) => s.switchingSource);
  const sourceSwitchError = useCineStudioStore((s) => s.sourceSwitchError);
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
  const runCopilotEdit = useCineStudioStore((s) => s.runCopilotEdit);
  const reimportScriptJson = useCineStudioStore((s) => s.reimportScriptJson);
  const reimportingJson = useCineStudioStore((s) => s.reimportingJson);
  const fetchProjectSources = useCineStudioStore((s) => s.fetchProjectSources);
  const switchProjectSource = useCineStudioStore((s) => s.switchProjectSource);
  const startRender = useCineStudioStore((s) => s.startRender);
  const cancelRender = useCineStudioStore((s) => s.cancelRender);
  const deleteProject = useCineStudioStore((s) => s.deleteProject);

  const isDriveConnected = useDriveStore((s) => s.isConnected);
  const connectDrive = useDriveStore((s) => s.connectDrive);
  const uploadUrlToDrive = useDriveStore((s) => s.uploadUrlToDrive);

  const [mobileStep, setMobileStep] = useState<'create' | 'pack' | 'import' | 'parts' | 'edit'>('create');
  const [activePartTab, setActivePartTab] = useState<number>(0);
  const [showAdvancedTimeline, setShowAdvancedTimeline] = useState(false);
  const [showRadarModalForSceneId, setShowRadarModalForSceneId] = useState<string | null>(null);

  const [movieQuery, setMovieQuery] = useState('');
  const [searchMediaKind, setSearchMediaKind] = useState<'movie' | 'tv'>('movie');
  const [seriesSeason, setSeriesSeason] = useState<number>(1);
  const [seriesEpisode, setSeriesEpisode] = useState<number>(1);
  const [searchHits, setSearchHits] = useState<CatalogMovie[]>([]);
  const [searchingCatalog, setSearchingCatalog] = useState(false);
  const [chosenMovie, setChosenMovie] = useState<CatalogMovie | null>(null);

  const [newPreferLang, setNewPreferLang] = useState<'ES' | 'LAT' | 'VOSE' | 'EN'>('ES');
  const [newPartCount, setNewPartCount] = useState<1 | 2 | 3 | 4 | 5 | 6>(3);
  const [newDurationMin, setNewDurationMin] = useState<1 | 2 | 3 | 4 | 5 | 6 | 10>(5);
  const [newSpoilerFree, setNewSpoilerFree] = useState(true);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(defaultVoiceForLang('ES'));
  const [voicePreviewBusy, setVoicePreviewBusy] = useState(false);
  const [newReframeMode, setNewReframeMode] = useState<CineStudioReframeMode>('cinematic_hybrid');
  const [newSubtitlePreset, setNewSubtitlePreset] = useState<CineStudioSubtitlePreset>('viral_karaoke');
  const [newResolution, setNewResolution] = useState<CineStudioResolution>('720p');
  const [newQualityProfile, setNewQualityProfile] = useState<CineStudioV3ExportQualityProfile>('light');
  const [newTargetFps, setNewTargetFps] = useState<24 | 25 | 30>(24);
  const [newMaxPartSizeMb, setNewMaxPartSizeMb] = useState<string>('');
  const [refPackStep1Busy, setRefPackStep1Busy] = useState(false);
  const [newSrtOffsetMs, setNewSrtOffsetMs] = useState<number>(0);
  const [newSrtDriftRatio, setNewSrtDriftRatio] = useState<number>(1.0);
  const [showSafeZoneGuides, setShowSafeZoneGuides] = useState<boolean>(false);
  const [externalScriptJson, setExternalScriptJson] = useState('');
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [subtitleFile, setSubtitleFile] = useState<{
    movieKey: string;
    content?: string;
    name?: string;
  }>({ movieKey: '' });
  const [subTracks, setSubTracks] = useState<RemoteSubtitleTrack[]>([]);
  const [subLangFilter, setSubLangFilter] = useState<'ALL' | 'ES' | 'EN'>('ALL');
  const [subSearchStatus, setSubSearchStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [subBusyId, setSubBusyId] = useState<string | null>(null);
  const [subAutoLoadedLabel, setSubAutoLoadedLabel] = useState<string | null>(null);
  const [lastDownloadedSubName, setLastDownloadedSubName] = useState<string | null>(null);
  const [promptCopied, setPromptCopied] = useState(false);
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [includeScreenplayInPack, setIncludeScreenplayInPack] = useState(true);
  const [includeVisualRefsInPack, setIncludeVisualRefsInPack] = useState(false);
  const [screenplayState, setScreenplayState] = useState<ScreenplaySelectionState | null>(null);
  const handleScreenplayStateChange = useCallback((next: ScreenplaySelectionState) => {
    setScreenplayState(next);
  }, []);
  const [lightweightProbeMeta, setLightweightProbeMeta] = useState<{
    movieKey: string;
    durationMs?: number;
    durationFormatted?: string;
    fps?: number;
    width?: number;
    height?: number;
    probedFromVideo?: boolean;
    probeNotice?: string;
    activeSource?: {
      label: string;
      providerName?: string;
      lang: string;
      quality?: string;
      streamUrl: string;
      sourceUrl?: string;
      pageUrl?: string;
    };
    availableSources?: CineStudioSourceOption[];
    failureCode?: string;
    unreleased?: boolean;
    releaseDate?: string;
    triedLanguages?: string[];
  } | null>(null);
  const [selectedStep1SourceUrl, setSelectedStep1SourceUrl] = useState<string>('');
  const [probingLightweightMeta, setProbingLightweightMeta] = useState(false);
  const [downloadingLightFormat, setDownloadingLightFormat] = useState<'zip' | 'md' | null>(null);

  const [playheadSec, setPlayheadSec] = useState(0);
  const [monitorMode, setMonitorMode] = useState<'storyboard' | 'clip_preview' | 'rendered'>('storyboard');
  const [activeRenderedPartUrl, setActiveRenderedPartUrl] = useState<string | null>(null);
  const [clipPreviewNonce, setClipPreviewNonce] = useState<number>(0);
  const [clipPreviewLoading, setClipPreviewLoading] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [sharingPartKey, setSharingPartKey] = useState<string | null>(null);
  const [copiedPartKey, setCopiedPartKey] = useState<string | null>(null);
  const [driveUploadingKey, setDriveUploadingKey] = useState<string | null>(null);
  const [beatSyncLoading, setBeatSyncLoading] = useState(false);
  const [quickCmd, setQuickCmd] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [tiktokDesktopHelperPart, setTiktokDesktopHelperPart] = useState<{
    partNumber: number;
    fileName: string;
  } | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const promptCopiedTimerRef = useRef<number | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const subSearchAbortRef = useRef<AbortController | null>(null);
  const subAutoLoadAbortRef = useRef<AbortController | null>(null);
  const subDownloadAbortRef = useRef<AbortController | null>(null);
  const voicePreviewAbortRef = useRef<AbortController | null>(null);
  const lightweightProbeAbortRef = useRef<AbortController | null>(null);
  const lightPackAbortRef = useRef<AbortController | null>(null);
  const voicePreviewAudioRef = useRef<HTMLAudioElement | null>(null);
  const voicePreviewUrlRef = useRef<string | null>(null);
  const searchDebounceRef = useRef<number | null>(null);
  const prevProjectIdRef = useRef<string | null>(null);
  const prevProjectStatusRef = useRef<string | null>(null);
  const keepCreateStepRef = useRef<boolean>(false);
  const autoProbedMovieKeyRef = useRef<string>('');

  const isChosenSeries = Boolean(chosenMovie && (chosenMovie.mediaType === 'tv' || searchMediaKind === 'tv'));
  const storyMovieKey = chosenMovie
    ? `${chosenMovie.tmdbId || chosenMovie.id}:${isChosenSeries ? `s${seriesSeason}e${seriesEpisode}` : 'm'}`
    : '';
  const currentSubContent = subtitleFile.movieKey === storyMovieKey ? subtitleFile.content : undefined;
  const currentSubName = subtitleFile.movieKey === storyMovieKey ? subtitleFile.name : undefined;

  const notify = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
      toastTimerRef.current = null;
    }, 4500);
  };

  useEffect(() => {
    void loadProjects();
    return () => {
      searchAbortRef.current?.abort();
      subSearchAbortRef.current?.abort();
      subAutoLoadAbortRef.current?.abort();
      subDownloadAbortRef.current?.abort();
      voicePreviewAbortRef.current?.abort();
      lightweightProbeAbortRef.current?.abort();
      lightPackAbortRef.current?.abort();
      if (voicePreviewAudioRef.current) {
        voicePreviewAudioRef.current.pause();
        voicePreviewAudioRef.current = null;
      }
      if (voicePreviewUrlRef.current) {
        URL.revokeObjectURL(voicePreviewUrlRef.current);
        voicePreviewUrlRef.current = null;
      }
      if (searchDebounceRef.current !== null) {
        window.clearTimeout(searchDebounceRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (promptCopiedTimerRef.current !== null) {
        window.clearTimeout(promptCopiedTimerRef.current);
      }
    };
  }, [loadProjects]);

  useEffect(() => {
    if (activeProject && activeProject.id !== prevProjectIdRef.current) {
      prevProjectIdRef.current = activeProject.id;
      prevProjectStatusRef.current = activeProject.status;
      if (keepCreateStepRef.current) {
        keepCreateStepRef.current = false;
      } else {
        setMobileStep('parts');
      }
      setActivePartTab(0);
      setClipPreviewLoading(false);
      setActiveRenderedPartUrl(activeProject.outputs.parts[0]?.videoUrl || null);
      setMonitorMode(
        activeProject.status === 'completed' && activeProject.outputs.parts[0]?.videoUrl
          ? 'rendered'
          : 'storyboard'
      );
      return;
    }
    if (activeProject) {
      if (prevProjectStatusRef.current === 'rendering' && activeProject.status === 'completed') {
        const firstPart = activeProject.outputs.parts[0];
        if (firstPart?.videoUrl) {
          setActivePartTab(firstPart.partIndex);
          setActiveRenderedPartUrl(firstPart.videoUrl);
          setMonitorMode('rendered');
        }
        notify(
          `Listo: ${activeProject.outputs.parts.length || activeProject.partCount} partes MP4 exportadas.`
        );
      }
      prevProjectStatusRef.current = activeProject.status;
    }
  }, [activeProject]);

  useEffect(() => {
    if (seedMovie) {
      setChosenMovie(seedMovie);
      setSearchMediaKind(seedMovie.mediaType === 'tv' ? 'tv' : 'movie');
      setMovieQuery(seedMovie.title);
      setSearchHits([]);
      setMobileStep('create');
    }
  }, [seedMovie]);

  const selectedScene = useMemo(() => {
    if (!activeProject) return null;
    return (
      activeProject.scenes.find((s) => s.id === selectedSceneId) ||
      activeProject.scenes.find((s) => s.partIndex === activePartTab) ||
      activeProject.scenes[0] ||
      null
    );
  }, [activeProject, selectedSceneId, activePartTab]);

  const loadSubtitleFile = async (file: File | undefined) => {
    if (!file || !storyMovieKey) return;
    if (file.size > 250_000) {
      notify('Archivo demasiado grande. Máximo 250 KB.');
      return;
    }
    try {
      const value = await file.text();
      if (value.length > 250_000) {
        notify('Archivo demasiado grande.');
        return;
      }
      setSubtitleFile({ movieKey: storyMovieKey, content: value, name: file.name });
      setLastDownloadedSubName(file.name);
    } catch {
      notify('No se pudo leer el archivo de subtítulos.');
    }
  };

  const fetchMovieSubtitles = async (
    movie: CatalogMovie,
    seriesOpts?: { isSeries: boolean; season: number; episode: number }
  ) => {
    const tmdbParam = movie.tmdbId ? String(movie.tmdbId).replace(/\D/g, '') : '';
    const imdbParam = String(movie.imdbId || '').trim();
    const titleParam = movie.title.trim();
    const origTitleParam = String(movie.originalTitle || movie.altTitle || '').trim();
    const yearParam = String(movie.year || '').replace(/\D/g, '').slice(0, 4);
    if (!tmdbParam && !imdbParam && !titleParam && !origTitleParam) return;
    const isSeries = seriesOpts ? seriesOpts.isSeries : movie.mediaType === 'tv';
    const effSeason = Math.max(1, seriesOpts?.season || seriesSeason);
    const effEpisode = Math.max(1, seriesOpts?.episode || seriesEpisode);
    const targetMovieKey = `${movie.tmdbId || movie.id}:${isSeries ? `s${effSeason}e${effEpisode}` : 'm'}`;

    subSearchAbortRef.current?.abort();
    subAutoLoadAbortRef.current?.abort();
    const ctrl = new AbortController();
    subSearchAbortRef.current = ctrl;
    setSubSearchStatus('loading');
    setSubAutoLoadedLabel(null);
    setSubTracks([]);

    try {
      const qs = new URLSearchParams();
      if (tmdbParam) qs.set('tmdbId', tmdbParam);
      if (/^tt\d{5,}$/i.test(imdbParam)) qs.set('imdbId', imdbParam);
      if (titleParam) qs.set('title', titleParam);
      if (origTitleParam && origTitleParam.toLowerCase() !== titleParam.toLowerCase()) {
        qs.set('origTitle', origTitleParam);
      }
      if (yearParam) qs.set('year', yearParam);
      qs.set('mediaType', isSeries ? 'tv' : 'movie');
      if (isSeries) {
        qs.set('season', String(effSeason));
        qs.set('episode', String(effEpisode));
      }

      const res = await fetch(`/api/subtitles/search?${qs.toString()}`, {
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      if (!res.ok) {
        setSubSearchStatus('error');
        return;
      }
      const json = (await res.json()) as { tracks?: unknown };
      if (ctrl.signal.aborted) return;

      const parsed: RemoteSubtitleTrack[] = Array.isArray(json.tracks)
        ? json.tracks
            .filter((item): item is RemoteSubtitleTrack => {
              if (!item || typeof item !== 'object') return false;
              const rec = item as Record<string, unknown>;
              return (
                typeof rec.id === 'string' &&
                typeof rec.label === 'string' &&
                typeof rec.lang === 'string' &&
                typeof rec.url === 'string' &&
                rec.url.trim().length > 0
              );
            })
            .map((t) => ({
              id: t.id,
              label: t.label,
              lang: t.lang,
              url: t.url,
              ...(typeof t.source === 'string' ? { source: t.source } : {}),
            }))
        : [];
      setSubTracks(parsed);
      setSubSearchStatus('done');

      // Automatically load the best available .SRT into Studio Pro in the background.
      if (parsed.length > 0) {
        const autoCtrl = new AbortController();
        subAutoLoadAbortRef.current = autoCtrl;
        const langOrder =
          newPreferLang === 'LAT'
            ? ['LAT', 'ES', 'EN']
            : newPreferLang === 'EN'
              ? ['EN', 'ES', 'LAT']
              : ['ES', 'LAT', 'CAT', 'EN'];
        const ranked = [...parsed].sort((a, b) => {
          const ia = langOrder.indexOf(a.lang.toUpperCase());
          const ib = langOrder.indexOf(b.lang.toUpperCase());
          return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        });
        for (const cand of ranked.slice(0, 3)) {
          if (autoCtrl.signal.aborted) break;
          try {
            const subRes = await fetch(cand.url, { signal: autoCtrl.signal });
            if (autoCtrl.signal.aborted || !subRes.ok) continue;
            const rawText = await subRes.text();
            if (autoCtrl.signal.aborted) break;
            const srtContent = convertSubtitleToSrt(rawText);
            if (!srtContent || srtContent.length < 40) continue;
            const autoFileName = suggestSrtFileName(
              movie.title,
              movie.year,
              cand.lang,
              isSeries ? { season: effSeason, episode: effEpisode } : undefined
            );
            setSubtitleFile((prev) =>
              prev.movieKey === targetMovieKey && prev.content
                ? prev
                : {
                    movieKey: targetMovieKey,
                    content: srtContent.slice(0, 250_000),
                    name: autoFileName,
                  }
            );
            setSubAutoLoadedLabel(`${cand.label} (${autoFileName})`);
            break;
          } catch {
            if (autoCtrl.signal.aborted) break;
          }
        }
      }
    } catch {
      if (!ctrl.signal.aborted) {
        setSubSearchStatus('error');
      }
    }
  };

  useEffect(() => {
    subAutoLoadAbortRef.current?.abort();
    subDownloadAbortRef.current?.abort();
    setSubBusyId(null);
    setSubAutoLoadedLabel(null);
    setPromptCopied(false);
    setLastDownloadedSubName(null);
    setNewSrtOffsetMs(0);
    setNewSrtDriftRatio(1.0);
    if (!chosenMovie) {
      subSearchAbortRef.current?.abort();
      setSubTracks([]);
      setSubSearchStatus('idle');
      return;
    }
    void fetchMovieSubtitles(chosenMovie, {
      isSeries: isChosenSeries,
      season: seriesSeason,
      episode: seriesEpisode,
    });
  }, [chosenMovie, isChosenSeries, seriesSeason, seriesEpisode]);

  const parsedExternalScriptState = useMemo(() => {
    const raw = externalScriptJson.trim();
    if (!raw) return { kind: 'empty' as const };
    try {
      const parsed = parseExternalRecapScriptJson(raw);
      return { kind: 'valid' as const, parsed };
    } catch (err) {
      return {
        kind: 'error' as const,
        message: err instanceof Error ? err.message : 'JSON no válido.',
      };
    }
  }, [externalScriptJson]);

  const preferredSubTrack = useMemo(() => {
    if (subTracks.length === 0) return null;
    const desired =
      newPreferLang === 'LAT'
        ? ['LAT', 'ES', 'EN']
        : newPreferLang === 'EN'
          ? ['EN', 'ES', 'LAT']
          : newPreferLang === 'VOSE'
            ? ['ES', 'LAT', 'EN']
            : ['ES', 'LAT', 'CAT', 'EN'];
    for (const code of desired) {
      const match = subTracks.find((t) => t.lang.toUpperCase() === code);
      if (match) return match;
    }
    return subTracks[0];
  }, [subTracks, newPreferLang]);

  const filteredSubTracks = useMemo(() => {
    if (subLangFilter === 'ALL') return subTracks;
    if (subLangFilter === 'EN') {
      return subTracks.filter((t) => t.lang.toUpperCase() === 'EN');
    }
    return subTracks.filter((t) => {
      const code = t.lang.toUpperCase();
      return code === 'ES' || code === 'LAT' || code === 'CAT';
    });
  }, [subTracks, subLangFilter]);

  const subLangCounts = useMemo(() => {
    let es = 0;
    let en = 0;
    for (const t of subTracks) {
      const code = t.lang.toUpperCase();
      if (code === 'EN') en += 1;
      else if (code === 'ES' || code === 'LAT' || code === 'CAT') es += 1;
    }
    return { es, en };
  }, [subTracks]);

  const handlePreferLangChange = (nextLang: 'ES' | 'LAT' | 'VOSE' | 'EN') => {
    setNewPreferLang(nextLang);
    if (!isVoiceCompatibleWithLang(selectedVoiceId, nextLang)) {
      setSelectedVoiceId(defaultVoiceForLang(nextLang));
    }
    if (subTracks.length > 0 && chosenMovie && storyMovieKey) {
      const desired =
        nextLang === 'LAT'
          ? ['LAT', 'ES', 'EN']
          : nextLang === 'EN'
            ? ['EN', 'ES', 'LAT']
            : ['ES', 'LAT', 'CAT', 'EN'];
      const bestMatch =
        desired
          .map((code) => subTracks.find((t) => t.lang.toUpperCase() === code))
          .find((t): t is RemoteSubtitleTrack => Boolean(t)) || subTracks[0];
      if (bestMatch) {
        subAutoLoadAbortRef.current?.abort();
        const ctrl = new AbortController();
        subAutoLoadAbortRef.current = ctrl;
        void (async () => {
          try {
            const subRes = await fetch(bestMatch.url, { signal: ctrl.signal });
            if (ctrl.signal.aborted || !subRes.ok) return;
            const rawText = await subRes.text();
            if (ctrl.signal.aborted) return;
            const srtContent = convertSubtitleToSrt(rawText);
            if (!srtContent || srtContent.length < 40) return;
            const autoFileName = suggestSrtFileName(
              chosenMovie.title,
              chosenMovie.year,
              bestMatch.lang,
              isChosenSeries ? { season: seriesSeason, episode: seriesEpisode } : undefined
            );
            setSubtitleFile({
              movieKey: storyMovieKey,
              content: srtContent.slice(0, 250_000),
              name: autoFileName,
            });
            setSubAutoLoadedLabel(`${bestMatch.label} (${autoFileName})`);
          } catch {
            // ignore abort or transient fetch errors when switching language
          }
        })();
      }
    }
  };

  const activeProbedMeta =
    lightweightProbeMeta && lightweightProbeMeta.movieKey === storyMovieKey
      ? lightweightProbeMeta
      : null;

  const targetPartDurationSec = useMemo(() => {
    if (newDurationMin <= 4) return 60;
    if (newDurationMin === 5) return 75;
    if (newDurationMin === 6) return 80;
    return 90;
  }, [newDurationMin]);

  const chatPromptText = useMemo(() => {
    if (!chosenMovie) return '';
    return buildCineStudioV3MasterPrompt({
      title: chosenMovie.title,
      year: chosenMovie.year,
      mediaType: isChosenSeries ? 'tv' : 'movie',
      season: isChosenSeries ? seriesSeason : undefined,
      episode: isChosenSeries ? seriesEpisode : undefined,
      partCount: newPartCount,
      targetPartDurationSec,
      targetDurationMin: newDurationMin,
      lang: newPreferLang,
      spoilerFree: newSpoilerFree,
      resolution: newResolution === '1080p' ? '1080x1920' : '720x1280',
      durationMs: activeProbedMeta?.durationMs,
      fps: activeProbedMeta?.fps,
      srtOffsetMs: newSrtOffsetMs,
      sourceVideoUrl: resolveExternalSourceVideoUrl(
        selectedStep1SourceUrl || activeProbedMeta?.activeSource?.streamUrl || null,
        (() => {
          const targetUrl =
            selectedStep1SourceUrl || activeProbedMeta?.activeSource?.streamUrl || '';
          const matched = activeProbedMeta?.availableSources?.find(
            (s) => s.streamUrl === targetUrl
          );
          const activeMatch =
            activeProbedMeta?.activeSource?.streamUrl === targetUrl
              ? activeProbedMeta?.activeSource
              : undefined;
          return {
            pageUrl: matched?.pageUrl || activeMatch?.pageUrl,
            sourceUrl: matched?.sourceUrl || activeMatch?.sourceUrl,
            movidyUrl: chosenMovie.movidyUrl,
            gnulaUrl: chosenMovie.gnulaUrl,
            vestUrl: chosenMovie.vestUrl,
            publicOrigin: typeof window !== 'undefined' ? window.location.origin : null,
          };
        })()
      ),
      hasVisualReferencePack: includeVisualRefsInPack,
      screenplayContext: screenplayState
        ? {
            mode: screenplayState.contextMode,
            hasScreenplay: Boolean(
              includeScreenplayInPack && screenplayState.doc && !screenplayState.doc.referenceOnly
            ),
            documentTypeLabel: screenplayState.doc?.documentTypeLabel,
            language: screenplayState.doc?.language,
            sceneCount: screenplayState.doc?.sceneCount,
            alignmentPercent: screenplayState.alignment?.alignmentPercent,
            deletedScenesCount: screenplayState.alignment?.deletedScenesCount,
            modifiedDialoguesCount: screenplayState.alignment?.modifiedDialoguesCount,
            reorderedScenesCount: screenplayState.alignment?.reorderedScenesCount,
            addedSequencesCount: screenplayState.alignment?.addedSequencesCount,
            relevanceScore: screenplayState.doc?.relevanceScore,
            sourceUrl: screenplayState.doc?.sourceUrl,
            referenceOnly: screenplayState.doc?.referenceOnly,
          }
        : undefined,
      srtFileName:
        lastDownloadedSubName ||
        currentSubName ||
        (preferredSubTrack
          ? suggestSrtFileName(
              chosenMovie.title,
              chosenMovie.year,
              preferredSubTrack.lang,
              isChosenSeries ? { season: seriesSeason, episode: seriesEpisode } : undefined
            )
          : null),
    });
  }, [
    chosenMovie,
    isChosenSeries,
    seriesSeason,
    seriesEpisode,
    newPartCount,
    targetPartDurationSec,
    newDurationMin,
    newPreferLang,
    newSpoilerFree,
    newResolution,
    activeProbedMeta,
    selectedStep1SourceUrl,
    newSrtOffsetMs,
    lastDownloadedSubName,
    currentSubName,
    preferredSubTrack,
    includeScreenplayInPack,
    includeVisualRefsInPack,
    screenplayState,
  ]);

  const readSavedStep1Source = (
    movieKey: string
  ): {
    streamUrl: string;
    sourceUrl?: string;
    pageUrl?: string;
    label?: string;
    providerName?: string;
    lang?: string;
    quality?: string;
  } | null => {
    if (!movieKey || typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(`cinestudio_selected_source_v1:${movieKey}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        streamUrl?: unknown;
        sourceUrl?: unknown;
        pageUrl?: unknown;
        label?: unknown;
        providerName?: unknown;
        lang?: unknown;
        quality?: unknown;
      };
      if (typeof parsed.streamUrl !== 'string' || !parsed.streamUrl.trim()) return null;
      return {
        streamUrl: parsed.streamUrl.trim(),
        sourceUrl: typeof parsed.sourceUrl === 'string' ? parsed.sourceUrl : undefined,
        pageUrl: typeof parsed.pageUrl === 'string' ? parsed.pageUrl : undefined,
        label: typeof parsed.label === 'string' ? parsed.label : undefined,
        providerName: typeof parsed.providerName === 'string' ? parsed.providerName : undefined,
        lang: typeof parsed.lang === 'string' ? parsed.lang : undefined,
        quality: typeof parsed.quality === 'string' ? parsed.quality : undefined,
      };
    } catch {
      return null;
    }
  };

  const saveStep1Source = (
    movieKey: string,
    src: {
      streamUrl: string;
      sourceUrl?: string;
      pageUrl?: string;
      label?: string;
      providerName?: string;
      lang?: string;
      quality?: string;
    }
  ): void => {
    if (!movieKey || !src.streamUrl || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        `cinestudio_selected_source_v1:${movieKey}`,
        JSON.stringify({
          streamUrl: src.streamUrl,
          sourceUrl: src.sourceUrl,
          pageUrl: src.pageUrl,
          label: src.label,
          providerName: src.providerName,
          lang: src.lang,
          quality: src.quality,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  };

  const mergeAvailableSources = (
    prevList: CineStudioSourceOption[] | undefined,
    nextList: CineStudioSourceOption[] | undefined
  ): CineStudioSourceOption[] => {
    const map = new Map<string, CineStudioSourceOption>();
    for (const item of prevList || []) {
      if (item.streamUrl) map.set(item.streamUrl, item);
    }
    for (const item of nextList || []) {
      if (!item.streamUrl) continue;
      const existing = map.get(item.streamUrl);
      if (!existing) {
        map.set(item.streamUrl, item);
      } else if (existing.id === 'direct_selected' && item.id !== 'direct_selected') {
        map.set(item.streamUrl, {
          ...existing,
          ...item,
          sourceUrl: item.sourceUrl ?? existing.sourceUrl,
          pageUrl: item.pageUrl ?? existing.pageUrl,
          healthy: item.healthy ?? existing.healthy,
        });
      } else if (item.id === 'direct_selected' && existing.id !== 'direct_selected') {
        map.set(item.streamUrl, {
          ...existing,
          sourceUrl: existing.sourceUrl ?? item.sourceUrl,
          pageUrl: existing.pageUrl ?? item.pageUrl,
          healthy: item.healthy ?? existing.healthy,
        });
      } else {
        map.set(item.streamUrl, {
          ...existing,
          ...item,
          sourceUrl: item.sourceUrl ?? existing.sourceUrl,
          pageUrl: item.pageUrl ?? existing.pageUrl,
          healthy: item.healthy ?? existing.healthy,
        });
      }
    }
    return Array.from(map.values());
  };

  const selectedStep1SourceOption = useMemo(() => {
    const url = selectedStep1SourceUrl || activeProbedMeta?.activeSource?.streamUrl || '';
    if (!url) return null;
    const fromList = activeProbedMeta?.availableSources?.find((s) => s.streamUrl === url);
    if (fromList) return fromList;
    if (activeProbedMeta?.activeSource?.streamUrl === url) {
      return {
        id: 'active_source',
        label: activeProbedMeta.activeSource.label,
        providerName: activeProbedMeta.activeSource.providerName,
        lang: activeProbedMeta.activeSource.lang,
        quality: activeProbedMeta.activeSource.quality,
        streamUrl: activeProbedMeta.activeSource.streamUrl,
        sourceUrl: activeProbedMeta.activeSource.sourceUrl,
        pageUrl: activeProbedMeta.activeSource.pageUrl,
      };
    }
    const saved = readSavedStep1Source(storyMovieKey);
    if (saved && saved.streamUrl === url) {
      return {
        id: 'saved_source',
        label: saved.label || 'Fuente seleccionada',
        providerName: saved.providerName,
        lang: saved.lang || newPreferLang,
        quality: saved.quality,
        streamUrl: saved.streamUrl,
        sourceUrl: saved.sourceUrl,
        pageUrl: saved.pageUrl,
      };
    }
    return null;
  }, [selectedStep1SourceUrl, activeProbedMeta, storyMovieKey, newPreferLang]);

  const handleSelectStep1Source = (src: CineStudioSourceOption) => {
    triggerHaptic('light');
    setSelectedStep1SourceUrl(src.streamUrl);
    saveStep1Source(storyMovieKey, {
      streamUrl: src.streamUrl,
      sourceUrl: src.sourceUrl,
      pageUrl: src.pageUrl,
      label: src.label,
      providerName: src.providerName || src.providerId,
      lang: src.lang,
      quality: src.quality,
    });
    notify(`Fuente seleccionada y guardada: ${src.label}`);
    void handleProbeLightweightMetadata(src.streamUrl, { silent: true, preserveList: true });
  };

  const handleProbeLightweightMetadata = async (
    overrideDirectUrl?: string,
    opts?: { silent?: boolean; preserveList?: boolean }
  ) => {
    if (!chosenMovie || !storyMovieKey) return;
    lightweightProbeAbortRef.current?.abort();
    const ctrl = new AbortController();
    lightweightProbeAbortRef.current = ctrl;
    const targetMovieKey = storyMovieKey;
    const savedSource = readSavedStep1Source(targetMovieKey);
    setProbingLightweightMeta(true);
    try {
      const safeTmdbId = extractSafeTmdbId(chosenMovie.tmdbId, chosenMovie.id);
      const effectiveDirectUrl =
        overrideDirectUrl !== undefined
          ? overrideDirectUrl
          : selectedStep1SourceUrl || savedSource?.streamUrl || chosenMovie.directPlaybackUrl;
      const res = await fetch('/api/cinestudio/lightweight-probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: chosenMovie.title,
          origTitle: chosenMovie.originalTitle,
          year: chosenMovie.year,
          tmdbId: safeTmdbId,
          catalogId: chosenMovie.id,
          imdbId: chosenMovie.imdbId,
          releaseDate: chosenMovie.releaseDate,
          providerId: chosenMovie.providerId || chosenMovie.xtreamProviderId,
          xtreamProviderId: chosenMovie.xtreamProviderId,
          platform: chosenMovie.platform,
          mediaType: isChosenSeries ? 'tv' : 'movie',
          season: isChosenSeries ? seriesSeason : undefined,
          episode: isChosenSeries ? seriesEpisode : undefined,
          preferLang: newPreferLang,
          movidyUrl: chosenMovie.movidyUrl,
          gnulaUrl: chosenMovie.gnulaUrl,
          vestUrl: chosenMovie.vestUrl,
          directUrl: effectiveDirectUrl || undefined,
        }),
        signal: ctrl.signal,
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        metadata?: {
          durationMs?: number;
          durationFormatted?: string;
          fps?: number;
          width?: number;
          height?: number;
          probedFromVideo?: boolean;
          probeNotice?: string;
          activeSource?: {
            label: string;
            providerName?: string;
            lang: string;
            quality?: string;
            streamUrl: string;
            sourceUrl?: string;
            pageUrl?: string;
          };
          availableSources?: CineStudioSourceOption[];
          failureCode?: string;
          unreleased?: boolean;
          releaseDate?: string;
          triedLanguages?: string[];
        };
        error?: string;
      };
      if (ctrl.signal.aborted) return;
      if (!res.ok || !data.metadata) {
        if (!opts?.silent) {
          notify(data.error || 'No se pudieron detectar duración y FPS desde la fuente.');
        }
        return;
      }
      const meta = data.metadata;
      setLightweightProbeMeta((prev) => {
        const sameMovie = prev && prev.movieKey === targetMovieKey;
        const mergedSources = opts?.preserveList && sameMovie
          ? mergeAvailableSources(prev.availableSources, meta.availableSources)
          : mergeAvailableSources(sameMovie ? prev.availableSources : undefined, meta.availableSources);
        return {
          movieKey: targetMovieKey,
          ...meta,
          availableSources: mergedSources,
        };
      });

      const resolvedUrl =
        overrideDirectUrl && overrideDirectUrl.trim()
          ? overrideDirectUrl.trim()
          : savedSource?.streamUrl &&
              (meta.availableSources?.some((s) => s.streamUrl === savedSource.streamUrl) ||
                meta.activeSource?.streamUrl === savedSource.streamUrl)
            ? savedSource.streamUrl
            : meta.activeSource?.streamUrl || meta.availableSources?.[0]?.streamUrl || '';
      if (resolvedUrl) {
        setSelectedStep1SourceUrl(resolvedUrl);
        const matched =
          meta.availableSources?.find((s) => s.streamUrl === resolvedUrl) ||
          (meta.activeSource?.streamUrl === resolvedUrl ? meta.activeSource : undefined);
        if (matched) {
          const matchedSourceUrl =
            'sourceUrl' in matched && typeof matched.sourceUrl === 'string'
              ? matched.sourceUrl
              : undefined;
          const matchedPageUrl =
            'pageUrl' in matched && typeof matched.pageUrl === 'string'
              ? matched.pageUrl
              : undefined;
          saveStep1Source(targetMovieKey, {
            streamUrl: resolvedUrl,
            sourceUrl: matchedSourceUrl,
            pageUrl: matchedPageUrl,
            label: matched.label,
            providerName: matched.providerName,
            lang: matched.lang,
            quality: matched.quality,
          });
        }
      }
      if (!opts?.silent) {
        if (meta.probedFromVideo) {
          notify(
            `Fuente verificada (${meta.activeSource?.label || newPreferLang}): ${
              meta.durationFormatted || 'duración OK'
            }${meta.fps ? ` · ${meta.fps} fps` : ''}.`
          );
        } else if (meta.probeNotice) {
          notify(meta.probeNotice);
        }
      }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError' && !opts?.silent) {
        notify('No se pudo inspeccionar la fuente de vídeo; revisa el diagnóstico.');
      }
    } finally {
      if (!ctrl.signal.aborted) {
        setProbingLightweightMeta(false);
      }
    }
  };

  useEffect(() => {
    if (!chosenMovie || !storyMovieKey) {
      autoProbedMovieKeyRef.current = '';
      return;
    }
    if (autoProbedMovieKeyRef.current === storyMovieKey) return;
    autoProbedMovieKeyRef.current = storyMovieKey;
    const saved = readSavedStep1Source(storyMovieKey);
    if (saved?.streamUrl) {
      setSelectedStep1SourceUrl(saved.streamUrl);
    } else {
      setSelectedStep1SourceUrl(chosenMovie.directPlaybackUrl || '');
    }
    void handleProbeLightweightMetadata(saved?.streamUrl || '', { silent: true });
  }, [chosenMovie, storyMovieKey]);

  const handleDownloadLightweightPack = async (format: 'zip' | 'md' = 'zip') => {
    if (!chosenMovie || downloadingLightFormat) return;
    lightPackAbortRef.current?.abort();
    const ctrl = new AbortController();
    lightPackAbortRef.current = ctrl;
    setDownloadingLightFormat(format);
    try {
      const res = await fetch('/api/cinestudio/lightweight-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format,
          title: chosenMovie.title,
          originalTitle: chosenMovie.originalTitle || chosenMovie.altTitle || undefined,
          year: chosenMovie.year,
          tmdbId: chosenMovie.tmdbId || undefined,
          imdbId: chosenMovie.imdbId || undefined,
          mediaType: isChosenSeries ? 'tv' : 'movie',
          season: isChosenSeries ? seriesSeason : undefined,
          episode: isChosenSeries ? seriesEpisode : undefined,
          lang: newPreferLang,
          partCount: newPartCount,
          targetPartDurationSec,
          resolution: newResolution === '1080p' ? '1080x1920' : '720x1280',
          spoilerFree: newSpoilerFree,
          durationMs: activeProbedMeta?.durationMs,
          fps: activeProbedMeta?.fps,
          width: activeProbedMeta?.width,
          height: activeProbedMeta?.height,
          srtText: currentSubContent,
          srtFileName: currentSubName || lastDownloadedSubName || null,
          srtOffsetMs: newSrtOffsetMs,
          srtDriftRatio: newSrtDriftRatio,
          includeScreenplay: includeScreenplayInPack,
          includeVisualRefs: includeVisualRefsInPack,
          screenplayDocId: screenplayState?.doc?.docId || null,
          videoId: chosenMovie.tmdbId || chosenMovie.id,
          sourceVideoUrl:
            resolveExternalSourceVideoUrl(
              selectedStep1SourceUrl || activeProbedMeta?.activeSource?.streamUrl || undefined,
              {
                pageUrl: selectedStep1SourceOption?.pageUrl,
                sourceUrl: selectedStep1SourceOption?.sourceUrl,
                movidyUrl: chosenMovie.movidyUrl,
                gnulaUrl: chosenMovie.gnulaUrl,
                vestUrl: chosenMovie.vestUrl,
                publicOrigin: typeof window !== 'undefined' ? window.location.origin : null,
              }
            ) || undefined,
          pageUrl: selectedStep1SourceOption?.pageUrl || undefined,
          sourcePageUrl: selectedStep1SourceOption?.sourceUrl || undefined,
          movidyUrl: chosenMovie.movidyUrl || undefined,
          gnulaUrl: chosenMovie.gnulaUrl || undefined,
          vestUrl: chosenMovie.vestUrl || undefined,
          publicBaseUrl:
            typeof window !== 'undefined' ? window.location.origin : undefined,
        }),
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
        notify(errPayload.error || 'No se pudo generar el paquete ligero.');
        return;
      }
      const modeHeader = res.headers.get('X-CineStudio-Context-Mode');
      const tokenHeader = res.headers.get('X-CineStudio-Token-Estimate');
      const blob = await res.blob();
      if (ctrl.signal.aborted) return;
      const safeBase =
        chosenMovie.title
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9_-]+/g, '_')
          .slice(0, 40) || 'pelicula';
      const fileName = `CineStudio_LightPack_${safeBase}.${format}`;
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      const metaSuffix = modeHeader
        ? ` (Modo ${modeHeader}${tokenHeader ? ` · ~${Math.round(Number(tokenHeader) / 1000)}k tokens` : ''})`
        : '';
      notify(
        format === 'md'
          ? `Archivo .MD descargado${metaSuffix}. Súbelo directamente a tu IA externa.`
          : `Paquete ligero (.ZIP) descargado${metaSuffix}. Sube el ZIP a tu IA externa.`
      );
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') {
        notify('Error descargando el paquete ligero.');
      }
    } finally {
      if (!ctrl.signal.aborted) {
        setDownloadingLightFormat(null);
      }
    }
  };

  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below for restricted iframe permissions.
    }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.left = '-9999px';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  };

  const triggerTextFileDownload = (
    content: string,
    fileName: string,
    mimeType = 'application/x-subrip;charset=utf-8'
  ) => {
    const blob = new Blob([content], { type: mimeType });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  };

  const handlePreviewVoice = async () => {
    if (voicePreviewBusy) return;
    voicePreviewAbortRef.current?.abort();
    const ctrl = new AbortController();
    voicePreviewAbortRef.current = ctrl;
    setVoicePreviewBusy(true);
    try {
      const res = await fetch('/api/cinestudio/voice-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voiceId: selectedVoiceId, lang: newPreferLang }),
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      if (!res.ok) {
        notify('No se pudo reproducir la muestra de voz neuronal.');
        return;
      }
      const blob = await res.blob();
      if (ctrl.signal.aborted) return;
      if (voicePreviewAudioRef.current) {
        voicePreviewAudioRef.current.pause();
      }
      if (voicePreviewUrlRef.current) {
        URL.revokeObjectURL(voicePreviewUrlRef.current);
      }
      const url = URL.createObjectURL(blob);
      voicePreviewUrlRef.current = url;
      const audio = new Audio(url);
      voicePreviewAudioRef.current = audio;
      await audio.play();
    } catch {
      if (!ctrl.signal.aborted) {
        notify('No se pudo reproducir la prueba de voz.');
      }
    } finally {
      if (!ctrl.signal.aborted) {
        setVoicePreviewBusy(false);
      }
    }
  };

  const handleLoadJsonFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 520_000) {
      notify('Archivo JSON demasiado grande (máximo 520 KB).');
      return;
    }
    try {
      const txt = await file.text();
      setExternalScriptJson(txt);
    } catch {
      notify('No se pudo leer el archivo JSON.');
    }
  };

  const handleCopyChatPrompt = async (customFileName?: string | null) => {
    if (!chosenMovie) return;
    const textToCopy = customFileName
      ? buildCineStudioV3MasterPrompt({
          title: chosenMovie.title,
          year: chosenMovie.year,
          mediaType: isChosenSeries ? 'tv' : 'movie',
          season: isChosenSeries ? seriesSeason : undefined,
          episode: isChosenSeries ? seriesEpisode : undefined,
          partCount: newPartCount,
          targetPartDurationSec,
          targetDurationMin: newDurationMin,
          lang: newPreferLang,
          spoilerFree: newSpoilerFree,
          resolution: newResolution === '1080p' ? '1080x1920' : '720x1280',
          durationMs: activeProbedMeta?.durationMs,
          fps: activeProbedMeta?.fps,
          srtOffsetMs: newSrtOffsetMs,
          sourceVideoUrl: resolveExternalSourceVideoUrl(
            selectedStep1SourceUrl || activeProbedMeta?.activeSource?.streamUrl || null,
            {
              pageUrl: selectedStep1SourceOption?.pageUrl,
              sourceUrl: selectedStep1SourceOption?.sourceUrl,
              movidyUrl: chosenMovie.movidyUrl,
              gnulaUrl: chosenMovie.gnulaUrl,
              vestUrl: chosenMovie.vestUrl,
              publicOrigin: typeof window !== 'undefined' ? window.location.origin : null,
            }
          ),
          hasVisualReferencePack: includeVisualRefsInPack,
          screenplayContext: screenplayState
            ? {
                mode: screenplayState.contextMode,
                hasScreenplay: Boolean(
                  includeScreenplayInPack &&
                    screenplayState.doc &&
                    !screenplayState.doc.referenceOnly
                ),
                documentTypeLabel: screenplayState.doc?.documentTypeLabel,
                language: screenplayState.doc?.language,
                sceneCount: screenplayState.doc?.sceneCount,
                alignmentPercent: screenplayState.alignment?.alignmentPercent,
                deletedScenesCount: screenplayState.alignment?.deletedScenesCount,
                modifiedDialoguesCount: screenplayState.alignment?.modifiedDialoguesCount,
                reorderedScenesCount: screenplayState.alignment?.reorderedScenesCount,
                addedSequencesCount: screenplayState.alignment?.addedSequencesCount,
                relevanceScore: screenplayState.doc?.relevanceScore,
                sourceUrl: screenplayState.doc?.sourceUrl,
                referenceOnly: screenplayState.doc?.referenceOnly,
              }
            : undefined,
          srtFileName: customFileName,
        })
      : chatPromptText;
    const ok = await copyTextToClipboard(textToCopy);
    if (!ok) {
      notify('No se pudo copiar automáticamente. Despliega el prompt y cópialo manualmente.');
      setShowPromptPreview(true);
      return;
    }
    setPromptCopied(true);
    if (promptCopiedTimerRef.current !== null) {
      window.clearTimeout(promptCopiedTimerRef.current);
    }
    promptCopiedTimerRef.current = window.setTimeout(() => {
      setPromptCopied(false);
      promptCopiedTimerRef.current = null;
    }, 2600);
    if (!customFileName) {
      notify('Prompt copiado. Pégalo en tu chat de Gemini o ChatGPT junto al archivo .SRT.');
    }
  };

  const downloadSubtitleTrack = async (
    track: RemoteSubtitleTrack,
    options: { saveFile: boolean; copyPrompt?: boolean }
  ) => {
    if (!chosenMovie || !storyMovieKey || subBusyId) return;
    subDownloadAbortRef.current?.abort();
    const ctrl = new AbortController();
    subDownloadAbortRef.current = ctrl;
    setSubBusyId(track.id);
    try {
      const res = await fetch(track.url, { signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      if (!res.ok) {
        notify('No se pudo descargar este subtítulo. Prueba otra opción.');
        return;
      }
      const rawText = await res.text();
      if (ctrl.signal.aborted) return;
      const srtContent = convertSubtitleToSrt(rawText);
      if (!srtContent) {
        notify('El archivo recibido no tiene formato de subtítulos válido.');
        return;
      }

      const fileName = suggestSrtFileName(
        chosenMovie.title,
        chosenMovie.year,
        track.lang,
        isChosenSeries ? { season: seriesSeason, episode: seriesEpisode } : undefined
      );
      if (options.saveFile) {
        triggerTextFileDownload(srtContent, fileName);
      }
      setLastDownloadedSubName(fileName);

      const loadedInStudio = srtContent.length <= 250_000;
      if (loadedInStudio) {
        setSubtitleFile({ movieKey: storyMovieKey, content: srtContent, name: fileName });
      }

      if (options.copyPrompt) {
        await handleCopyChatPrompt(fileName);
        notify(
          loadedInStudio
            ? `Descargado ${fileName}, cargado en Studio y prompt copiado.`
            : `Descargado ${fileName} y prompt copiado (supera 250 KB para precarga interna).`
        );
      } else if (options.saveFile) {
        notify(
          loadedInStudio
            ? `Descargado ${fileName} y cargado para el montaje.`
            : `Descargado ${fileName} listo para adjuntar al chat (supera 250 KB para precarga interna).`
        );
      } else {
        notify(
          loadedInStudio
            ? `Subtítulo ${fileName} cargado para el montaje.`
            : 'Este subtítulo supera los 250 KB para precarga interna; puedes descargarlo para el chat.'
        );
      }
    } catch {
      if (!ctrl.signal.aborted) {
        notify('Error al descargar el subtítulo. Prueba con otra pista.');
      }
    } finally {
      if (!ctrl.signal.aborted) {
        setSubBusyId(null);
      }
    }
  };

  const runCatalogSearch = async (q: string, kindOverride?: 'movie' | 'tv') => {
    const trimmed = q.trim();
    const kind = kindOverride || searchMediaKind;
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
      const endpoint =
        kind === 'tv'
          ? `/api/catalog/series?provider=all&category=trending&page=1&query=${encodeURIComponent(trimmed)}`
          : `/api/catalog/movies?provider=all&category=trending&page=1&query=${encodeURIComponent(trimmed)}`;
      const res = await fetch(endpoint, { signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      if (!res.ok) {
        setSearchHits([]);
        return;
      }
      const json = (await res.json()) as {
        items?: CatalogMovie[];
        movies?: CatalogMovie[];
        series?: CatalogMovie[];
        results?: CatalogMovie[];
      };
      if (ctrl.signal.aborted) return;
      const list = Array.isArray(json.movies)
        ? json.movies
        : Array.isArray(json.series)
          ? json.series
          : Array.isArray(json.items)
            ? json.items
            : Array.isArray(json.results)
              ? json.results
              : [];
      setSearchHits(
        list
          .map((m) => ({ ...m, mediaType: kind === 'tv' ? ('tv' as const) : ('movie' as const) }))
          .slice(0, 8)
      );
    } catch {
      if (!ctrl.signal.aborted) setSearchHits([]);
    } finally {
      if (!ctrl.signal.aborted) setSearchingCatalog(false);
    }
  };

  const handleCatalogSearch = (q: string) => {
    setMovieQuery(q);
    setChosenMovie(null);
    setSelectedStep1SourceUrl('');
    setRightsConfirmed(false);
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
    }
    if (q.trim().length < 2) {
      searchAbortRef.current?.abort();
      setSearchHits([]);
      setSearchingCatalog(false);
      return;
    }
    searchDebounceRef.current = window.setTimeout(() => {
      void runCatalogSearch(q);
    }, 180);
  };

  const expectedStep1Title = chosenMovie
    ? isChosenSeries
      ? `${chosenMovie.title} · T${seriesSeason}E${seriesEpisode}`
      : chosenMovie.title
    : '';
  const matchingStep1Project =
    activeProject &&
    chosenMovie &&
    ((chosenMovie.tmdbId &&
      activeProject.tmdbId === chosenMovie.tmdbId &&
      (!isChosenSeries ||
        (activeProject.season === seriesSeason && activeProject.episode === seriesEpisode))) ||
      activeProject.title.toLowerCase() === expectedStep1Title.toLowerCase())
      ? activeProject
      : null;

  const parsedMaxPartSizeMb = (() => {
    const trimmed = newMaxPartSizeMb.trim();
    if (!trimmed) return undefined;
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n < 5 || n > 250) return undefined;
    return Math.round(n);
  })();

  const handlePrepareStep1RefPackProject = async () => {
    if (!chosenMovie || refPackStep1Busy) return;
    setRefPackStep1Busy(true);
    keepCreateStepRef.current = true;
    try {
      const selectedStep1Option = activeProbedMeta?.availableSources?.find(
        (s) => s.streamUrl === selectedStep1SourceUrl
      );
      const created = await analyzeMovie({
        title: expectedStep1Title || chosenMovie.title,
        origTitle: chosenMovie.originalTitle || chosenMovie.title,
        year: chosenMovie.year,
        tmdbId: extractSafeTmdbId(chosenMovie.tmdbId, chosenMovie.id),
        catalogId: chosenMovie.id,
        imdbId: chosenMovie.imdbId,
        releaseDate: chosenMovie.releaseDate,
        providerId: chosenMovie.providerId || chosenMovie.xtreamProviderId,
        xtreamProviderId: chosenMovie.xtreamProviderId,
        platform: chosenMovie.platform,
        mediaType: isChosenSeries ? 'tv' : 'movie',
        season: isChosenSeries ? seriesSeason : undefined,
        episode: isChosenSeries ? seriesEpisode : undefined,
        poster: chosenMovie.poster,
        preferLang: newPreferLang,
        partCount: newPartCount,
        targetDurationMin: newDurationMin,
        timedSubtitlesText: currentSubContent,
        aspectRatio: '9:16',
        resolution: newResolution,
        exportQualityProfile: newQualityProfile,
        maxPartSizeMb: parsedMaxPartSizeMb,
        targetFps: newTargetFps,
        srtOffsetMs: newSrtOffsetMs,
        srtDriftRatio: newSrtDriftRatio,
        reframeMode: newReframeMode,
        narrativeStyle: 'no_narrator',
        narrationEnabled: false,
        voiceProvider: 'edge',
        voiceId: selectedVoiceId,
        viralFactoryMode: true,
        editorialEvidence: true,
        viralTemplate: 'part_series_original',
        viralAudioMode: 'original_only',
        colorGrade: 'topaz_4k_crisp',
        partBannerStyle: 'floating_pill',
        subtitlePreset: newSubtitlePreset,
        cliffhangerOutroBadge: false,
        showMovieTitle: false,
        showPartNumber: true,
        showProgressBar: false,
        optimizeRepeatedCamera: true,
        separateParts: true,
        combinedVideo: false,
        antiCopyrightConfig: {
          dynamicZoom: false,
          subtleSpeedBoost: false,
          horizontalFlip: false,
        },
        tiktokCensorSubtitles: false,
        mysteryNoTitleMode: false,
        coldOpenNoSubsSec: 0,
        spoilerFree: newSpoilerFree,
        movidyUrl: chosenMovie.movidyUrl,
        gnulaUrl: chosenMovie.gnulaUrl,
        vestUrl: chosenMovie.vestUrl,
        directUrl: selectedStep1SourceUrl || chosenMovie.directPlaybackUrl,
        activeSourceLabel:
          selectedStep1Option?.label || activeProbedMeta?.activeSource?.label,
        activeSourceProvider:
          selectedStep1Option?.providerName || activeProbedMeta?.activeSource?.providerName,
      });
      if (created) {
        notify('Base del proyecto lista. Pulsa "Generar Paquete Visual V3" aquí arriba.');
      } else {
        keepCreateStepRef.current = false;
      }
    } finally {
      setRefPackStep1Busy(false);
    }
  };

  // Unified Studio Pro pipeline:
  // Supports Movies + Series episodes, external Chat AI JSON scripts (human neural voice + real movie clips),
  // or fast automatic original-audio cuts. Zero native AI API calls.
  const handleCreateStudioProject = async () => {
    const movie = chosenMovie;
    const title = movie?.title || movieQuery.trim();
    if (!movie || !title || !rightsConfirmed) {
      notify('Selecciona una película o serie del catálogo y confirma la autorización para editar.');
      return;
    }
    if (parsedExternalScriptState.kind === 'error') {
      notify(parsedExternalScriptState.message);
      return;
    }
    const usingJsonScript = parsedExternalScriptState.kind === 'valid';
    triggerHaptic('medium');
    setMobileStep('parts');

    if (
      usingJsonScript &&
      matchingStep1Project &&
      matchingStep1Project.status !== 'analyzing' &&
      matchingStep1Project.referencePackInfo
    ) {
      if (
        selectedStep1SourceUrl &&
        selectedStep1SourceUrl !== matchingStep1Project.directUrl
      ) {
        const matchedOpt = activeProbedMeta?.availableSources?.find(
          (s) => s.streamUrl === selectedStep1SourceUrl
        );
        await switchProjectSource({
          preferLang: matchedOpt?.lang || newPreferLang,
          directUrl: selectedStep1SourceUrl,
          sourceLabel: matchedOpt?.label || selectedStep1SourceOption?.label,
          sourceProvider:
            matchedOpt?.providerName ||
            matchedOpt?.providerId ||
            selectedStep1SourceOption?.providerName,
        });
      }
      await patchProject(
        {
          resolution: newResolution,
          exportQualityProfile: newQualityProfile,
          maxPartSizeMb: parsedMaxPartSizeMb,
          targetFps: newTargetFps,
          srtOffsetMs: newSrtOffsetMs,
          srtDriftRatio: newSrtDriftRatio,
          reframeMode: newReframeMode,
          subtitlePreset: newSubtitlePreset,
          voiceId: selectedVoiceId,
        },
        false
      );
      const ok = await reimportScriptJson(externalScriptJson.trim());
      if (ok) {
        setSeedMovie(null);
        setSearchHits([]);
        setMonitorMode('storyboard');
        setActiveRenderedPartUrl(null);
        setActivePartTab(0);
        notify(`Guion JSON V3 importado sobre ${matchingStep1Project.title} con validación de Reference Pack.`);
      }
      return;
    }

    const selectedStep1Option = activeProbedMeta?.availableSources?.find(
      (s) => s.streamUrl === selectedStep1SourceUrl
    );
    const created = await analyzeMovie({
      title: isChosenSeries ? `${title} · T${seriesSeason}E${seriesEpisode}` : title,
      origTitle: movie.originalTitle || movie.title,
      year: movie.year,
      tmdbId: extractSafeTmdbId(movie.tmdbId, movie.id),
      catalogId: movie.id,
      imdbId: movie.imdbId,
      releaseDate: movie.releaseDate,
      providerId: movie.providerId || movie.xtreamProviderId,
      xtreamProviderId: movie.xtreamProviderId,
      platform: movie.platform,
      mediaType: isChosenSeries ? 'tv' : 'movie',
      season: isChosenSeries ? seriesSeason : undefined,
      episode: isChosenSeries ? seriesEpisode : undefined,
      poster: movie.poster,
      preferLang: newPreferLang,
      partCount: usingJsonScript
        ? (Math.max(1, Math.min(6, parsedExternalScriptState.parsed.parts.length)) as 1 | 2 | 3 | 4 | 5 | 6)
        : newPartCount,
      targetDurationMin: newDurationMin,
      timedSubtitlesText: currentSubContent,
      externalScriptJson: usingJsonScript ? externalScriptJson.trim() : undefined,
      aspectRatio: '9:16',
      resolution: newResolution,
      exportQualityProfile: newQualityProfile,
      maxPartSizeMb: parsedMaxPartSizeMb,
      targetFps: newTargetFps,
      srtOffsetMs: newSrtOffsetMs,
      srtDriftRatio: newSrtDriftRatio,
      reframeMode: newReframeMode,
      narrativeStyle: usingJsonScript ? 'viral_fast' : 'no_narrator',
      narrationEnabled: usingJsonScript ? parsedExternalScriptState.parsed.narratorCount > 0 : false,
      voiceProvider: 'edge',
      voiceId: selectedVoiceId,
      viralFactoryMode: true,
      editorialEvidence: true,
      viralTemplate: usingJsonScript ? 'flash_1word_cliffhanger' : 'part_series_original',
      viralAudioMode: usingJsonScript ? 'interleaved_hybrid' : 'original_only',
      colorGrade: 'topaz_4k_crisp',
      partBannerStyle: 'floating_pill',
      subtitlePreset: newSubtitlePreset,
      cliffhangerOutroBadge: false,
      showMovieTitle: false,
      showPartNumber: true,
      showProgressBar: false,
      optimizeRepeatedCamera: true,
      separateParts: true,
      combinedVideo: false,
      antiCopyrightConfig: {
        dynamicZoom: false,
        subtleSpeedBoost: false,
        horizontalFlip: false,
      },
      tiktokCensorSubtitles: false,
      mysteryNoTitleMode: false,
      coldOpenNoSubsSec: 0,
      spoilerFree: newSpoilerFree,
      movidyUrl: movie.movidyUrl,
      gnulaUrl: movie.gnulaUrl,
      vestUrl: movie.vestUrl,
      directUrl: selectedStep1SourceUrl || movie.directPlaybackUrl,
      activeSourceLabel:
        selectedStep1Option?.label || activeProbedMeta?.activeSource?.label,
      activeSourceProvider:
        selectedStep1Option?.providerName || activeProbedMeta?.activeSource?.providerName,
    });
    if (created) {
      setSeedMovie(null);
      setSearchHits([]);
      setMonitorMode('storyboard');
      setActiveRenderedPartUrl(null);
      setActivePartTab(0);
      if (created.status === 'ready') {
        notify(`Montaje de ${created.title} listo para revisar y exportar.`);
      }
    }
  };

  const handleSelectPartTab = (partIdx: number) => {
    triggerHaptic('light');
    setActivePartTab(partIdx);
    if (!activeProject) return;
    const firstSceneOfPart = activeProject.scenes.find((s) => s.partIndex === partIdx);
    if (firstSceneOfPart) {
      selectScene(firstSceneOfPart.id);
    }
    const renderedPart = activeProject.outputs.parts.find((rp) => rp.partIndex === partIdx);
    if (renderedPart && monitorMode === 'rendered') {
      setActiveRenderedPartUrl(renderedPart.videoUrl);
    }
  };

  const handleRunBeatSync = async () => {
    if (!activeProject || beatSyncLoading) return;
    setBeatSyncLoading(true);
    triggerHaptic('medium');
    try {
      const res = await fetch(
        `/api/cinestudio/projects/${encodeURIComponent(activeProject.id)}/beat-sync`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apply: true, preferDownbeats: true }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        project?: CineStudioProject;
        analysis?: { bpm?: number; engine?: string };
        plan?: { adjustments?: unknown[] };
        error?: string;
      };
      if (!res.ok || !json.project) {
        notify(json.error || 'No se pudo sincronizar el ritmo.');
        return;
      }
      await selectProject(json.project.id);
      const bpm = json.analysis?.bpm ? ` · ${Math.round(json.analysis.bpm)} BPM` : '';
      const count = Array.isArray(json.plan?.adjustments) ? json.plan.adjustments.length : 0;
      notify(`Cortes sincronizados al ritmo (${count} tomas ajustadas${bpm}).`);
    } catch {
      notify('Error ejecutando la sincronización rítmica local.');
    } finally {
      setBeatSyncLoading(false);
    }
  };

  const partCards = useMemo(() => {
    if (!activeProject) return [];
    const totalParts = activeProject.partCount;
    return Array.from({ length: totalParts }, (_, p) => {
      const partScenes = activeProject.scenes.filter((s) => s.partIndex === p);
      const estSec = Math.max(
        0,
        Math.round(
          partScenes.reduce((acc, s) => acc + computeEffectiveSceneDuration(s, activeProject), 0)
        )
      );
      const partProgress =
        activeProject.partRenderProgress?.find((pr) => pr.partIndex === p) || null;
      const isPartActivelyRendering =
        activeProject.status === 'rendering' &&
        partProgress !== null &&
        (partProgress.status === 'queued' ||
          partProgress.status === 'rendering_scenes' ||
          partProgress.status === 'assembling');
      const renderedPart =
        hasUnrenderedChanges || isPartActivelyRendering
          ? null
          : activeProject.outputs.parts.find((rp) => rp.partIndex === p) || null;
      const copyItem = activeProject.outputs.partSocialCopy?.find((pc) => pc.partIndex === p);
      const hook =
        renderedPart?.tiktokHook ||
        copyItem?.tiktokHook ||
        `${activeProject.title} · Parte ${p + 1}/${totalParts}`;
      const caption =
        renderedPart?.tiktokCaption ||
        copyItem?.tiktokCaption ||
        `${activeProject.title} — Parte ${p + 1} de ${totalParts}.`;
      const hashtags = renderedPart?.tiktokHashtags ||
        copyItem?.tiktokHashtags || ['#cine', '#peliculas', `#parte${p + 1}`];
      const pinnedComment =
        renderedPart?.pinnedSearchComment || copyItem?.pinnedSearchComment || '';
      return {
        partIndex: p,
        partNumber: p + 1,
        totalParts,
        sceneCount: partScenes.length,
        scenes: partScenes,
        estimatedSec: estSec,
        renderedPart,
        partProgress,
        isPartActivelyRendering,
        hook,
        caption,
        hashtags,
        pinnedComment,
      };
    });
  }, [activeProject, hasUnrenderedChanges]);

  const handleCopyRawText = async (copyKey: string, text: string, successMsg: string) => {
    const clean = text.trim();
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(clean);
      triggerHaptic('light');
      setCopiedPartKey(copyKey);
      notify(successMsg);
      window.setTimeout(() => setCopiedPartKey((curr) => (curr === copyKey ? null : curr)), 2400);
    } catch {
      notify('No se pudo copiar automáticamente.');
    }
  };

  const handleCopyPartText = async (
    partKey: string,
    hook: string,
    caption: string,
    hashtags: string[]
  ) => {
    const cleanHook = hook.trim();
    const cleanCaption = caption.trim();
    const tagsLine = hashtags.filter(Boolean).join(' ');
    const captionAlreadyHasHook =
      !cleanHook ||
      cleanCaption.toLowerCase().includes(cleanHook.toLowerCase()) ||
      cleanCaption.length >= 65;
    const body = captionAlreadyHasHook
      ? [cleanCaption || cleanHook, tagsLine].filter(Boolean).join('\n\n')
      : [cleanHook, cleanCaption, tagsLine].filter(Boolean).join('\n\n');
    await handleCopyRawText(partKey, body, 'Descripción y hashtags copiados para TikTok.');
  };

  const handleOpenClipPreview = () => {
    if (!activeProject || !selectedScene) return;
    setClipPreviewLoading(true);
    setClipPreviewNonce(Date.now());
    setMonitorMode('clip_preview');
  };

  const handleVerifiedDownload = async (rawUrl: string, fileName: string, key: string) => {
    if (!activeProject) return;
    const dlUrl = rawUrl.includes('?') ? `${rawUrl}&download=1` : `${rawUrl}?download=1`;
    setDownloadingKey(key);
    try {
      const head = await fetch(rawUrl, { method: 'HEAD' }).catch(() => null);
      if (!head || !head.ok) {
        notify('Exporta las partes MP4 primero para generar el archivo.');
        void selectProject(activeProject.id);
        return;
      }
      const len = Number(head.headers.get('content-length') || '0');
      if (len > 0 && len <= 35 * 1024 * 1024) {
        const res = await fetch(dlUrl);
        if (!res.ok) {
          notify('No se pudo descargar el archivo. Re-exporta las partes.');
          void selectProject(activeProject.id);
          return;
        }
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = fileName;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
        notify(`Descarga lista: ${fileName}`);
      } else {
        const link = document.createElement('a');
        link.href = dlUrl;
        link.download = fileName;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
        notify(`Descarga iniciada: ${fileName}`);
      }
    } catch {
      notify('Error descargando el archivo.');
    } finally {
      setDownloadingKey((curr) => (curr === key ? null : curr));
    }
  };

  const handleSharePart = async (card: (typeof partCards)[number]) => {
    if (!activeProject || !card.renderedPart || hasUnrenderedChanges || activeProject.status !== 'completed') {
      notify('Exporta el MP4 actualizado antes de compartir.');
      return;
    }
    const pKey = `part-${card.partNumber}`;
    const fullText = `${card.hook}\n\n${card.caption}\n\n${card.hashtags.join(' ')}`;
    try {
      await navigator.clipboard.writeText(fullText);
    } catch {
      // ignore clipboard permission errors
    }
    setSharingPartKey(pKey);
    triggerHaptic('medium');
    try {
      const res = await fetch(card.renderedPart.videoUrl);
      if (!res.ok) {
        notify('El MP4 expiró. Pulsa Exportar para regenerarlo.');
        return;
      }
      const blob = await res.blob();
      const fileName = card.renderedPart.fileName || `Parte_${card.partNumber}.mp4`;
      const videoFile = new File([blob], fileName, { type: 'video/mp4' });
      const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
      if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [videoFile] })) {
        await nav.share({ files: [videoFile], title: card.hook, text: fullText });
        notify('Compartido mediante el menú del dispositivo.');
        return;
      }
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = fileName;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
      setTiktokDesktopHelperPart({ partNumber: card.partNumber, fileName });
      notify('MP4 descargado y texto copiado.');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        void handleVerifiedDownload(card.renderedPart.videoUrl, card.renderedPart.fileName, pKey);
      }
    } finally {
      setSharingPartKey((curr) => (curr === pKey ? null : curr));
    }
  };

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
      notify(`"${fileName}" guardado en Google Drive.`);
    }
  };

  const isRendering = activeProject?.status === 'rendering' || activeProject?.status === 'analyzing';
  const currentBannerStyle = activeProject?.partBannerStyle || 'top_bar_part_badge';
  const activePartCard = partCards[activePartTab] || partCards[0] || null;

  return (
    <div className="rtv-creator max-w-[1440px] mx-auto space-y-5 pb-4 font-sans">
      <StudioWorkspaceHeader
        projects={projects}
        project={activeProject}
        step={mobileStep}
        onStep={(step) => {
          triggerHaptic('light');
          setMobileStep(step);
        }}
        onProject={(id) => {
          void selectProject(id);
          setMobileStep('parts');
        }}
        onDelete={(id) => void deleteProject(id)}
        dirty={hasUnrenderedChanges}
      />

      {(storeError || toastMsg || copilotSummary) && (
        <div
          role="status"
          className={`px-4 py-3 rounded-xl border text-xs sm:text-sm font-medium ${
            storeError
              ? 'bg-rose-950/60 border-rose-500/45 text-rose-200'
              : 'bg-emerald-950/55 border-emerald-400/40 text-emerald-100'
          }`}
        >
          {storeError || toastMsg || copilotSummary}
        </div>
      )}

      {tiktokDesktopHelperPart && (
        <div className="p-3.5 rounded-2xl bg-[#0B0C13] border border-rose-500/40 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs sm:text-sm font-bold text-white">
              Parte {tiktokDesktopHelperPart.partNumber} descargada ({tiktokDesktopHelperPart.fileName}) · Texto copiado
            </p>
            <p className="text-xs text-zinc-400">
              Arrastra el MP4 a TikTok Studio Web y pega el texto con Ctrl+V.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="https://www.tiktok.com/tiktokstudio/upload"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Abrir TikTok Studio</span>
            </a>
            <button
              type="button"
              onClick={() => setTiktokDesktopHelperPart(null)}
              className="min-h-[42px] px-3 rounded-xl bg-white/[0.06] text-xs text-zinc-300 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {activeProject &&
        activeProject.status !== 'analyzing' &&
        activeProject.scenes.length === 0 &&
        mobileStep !== 'create' && (
          <section role="alert" className="rounded-2xl bg-[#141018] border border-rose-500/30 p-4 space-y-3">
            <h3 className="font-bold text-white">No se completó el análisis de {activeProject.title}</h3>
            <p className="text-sm text-rose-200">
              {activeProject.error || activeProject.statusMessage || 'No se encontraron tomas disponibles.'}
            </p>
            <button
              type="button"
              className="min-h-11 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold cursor-pointer"
              onClick={() => {
                setMovieQuery(activeProject.title);
                setNewPartCount(activeProject.partCount);
                setRightsConfirmed(false);
                setMobileStep('create');
                void runCatalogSearch(activeProject.title);
              }}
            >
              Volver a crear
            </button>
          </section>
        )}

      {activeProject?.status === 'analyzing' && (
        <section className="rounded-2xl bg-[#0B0C13] border border-rose-500/40 p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Loader2 className="w-5 h-5 animate-spin text-rose-400 shrink-0" />
              <div className="min-w-0">
                <h3 className="font-display font-bold text-base text-white truncate">
                  Preparando {activeProject.title} · {activeProject.partCount} partes
                </h3>
                <p className="text-xs text-zinc-300 truncate" role="status" aria-live="polite">
                  {activeProject.statusMessage}
                </p>
              </div>
            </div>
            <MotionProgressRing value={activeProject.progressPct} label="Progreso" className="text-violet-300" size={44} />
          </div>
          <div aria-hidden="true" className="w-full h-2.5 rounded-full bg-white/[0.07] overflow-hidden">
            <div
              style={{ width: `${Math.max(0, Math.min(100, activeProject.progressPct))}%` }}
              className="h-full bg-gradient-to-r from-rose-500 via-[#9146FF] to-[#38BDF8] transition-all duration-300"
            />
          </div>
        </section>
      )}

      {/* STEPS 1–3: FOCUSED GUIDED CREATION FLOW */}
      {(mobileStep === 'create' || mobileStep === 'pack' || mobileStep === 'import' || !activeProject) &&
        activeProject?.status !== 'analyzing' &&
        mobileStep !== 'parts' &&
        mobileStep !== 'edit' && (
        <section className="rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-4 sm:p-6 space-y-5 overflow-x-hidden">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <h3 className="font-display font-bold text-lg text-white flex items-center gap-2">
                <Zap className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  {mobileStep === 'pack'
                    ? 'Paso 2 · Paquete para tu IA externa'
                    : mobileStep === 'import'
                      ? 'Paso 3 · Importar y validar JSON V3'
                      : 'Paso 1 · Película, metadatos y SRT'}
                </span>
              </h3>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed max-w-2xl">
                {mobileStep === 'pack'
                  ? 'Descarga un solo archivo .MD (recomendado para subir directo al chat) o el .ZIP clásico con archivos separados.'
                  : mobileStep === 'import'
                    ? 'Pega o sube el guion JSON V3 que te devolvió la IA externa para validarlo antes de montar.'
                    : 'Elige la película, detecta duración/FPS y carga el archivo .SRT.'}
              </p>
            </div>
            {(mobileStep === 'pack' || mobileStep === 'import') && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMobileStep(mobileStep === 'import' ? 'pack' : 'create')}
                  className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-zinc-200 whitespace-nowrap cursor-pointer transition-colors"
                >
                  ← Anterior
                </button>
                {mobileStep === 'pack' && (
                  <button
                    type="button"
                    onClick={() => setMobileStep('import')}
                    className="min-h-[44px] px-3.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-400/35 text-xs font-semibold text-emerald-100 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    Siguiente: Importar JSON →
                  </button>
                )}
              </div>
            )}
          </div>
          {(mobileStep === 'pack' || mobileStep === 'import') && !chosenMovie && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100">
              <span>Primero selecciona una película en el Paso 1 para preparar el paquete o validar tiempos.</span>
              <button
                type="button"
                onClick={() => setMobileStep('create')}
                className="min-h-[44px] px-4 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 font-semibold text-white whitespace-nowrap cursor-pointer transition-colors"
              >
                Ir a Paso 1
              </button>
            </div>
          )}

          {(mobileStep === 'pack' || mobileStep === 'import') && chosenMovie && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[#07080D] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-3">
                {chosenMovie.poster && (
                  <img
                    src={chosenMovie.poster}
                    alt=""
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-8 h-11 rounded-md object-cover shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">
                    {chosenMovie.title}
                    {chosenMovie.year ? ` (${chosenMovie.year})` : ''}
                    {isChosenSeries ? ` · T${seriesSeason}E${seriesEpisode}` : ''}
                  </p>
                  <p className="text-xs text-zinc-400 tabular-nums truncate">
                    {newPartCount} partes · ~{targetPartDurationSec}s ·{' '}
                    {activeProbedMeta?.durationFormatted || 'duración auto'} ·{' '}
                    {activeProbedMeta?.fps ? `${activeProbedMeta.fps} fps` : '24 fps'} ·{' '}
                    {currentSubName ? 'SRT listo' : 'sin SRT'}
                    {selectedStep1SourceOption ? ` · Fuente: ${selectedStep1SourceOption.label}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileStep('create')}
                className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-zinc-200 whitespace-nowrap cursor-pointer transition-colors"
              >
                Cambiar película
              </button>
            </div>
          )}

          {mobileStep === 'create' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-zinc-200">
                Película o Serie del catálogo
              </label>
              <div className="inline-flex rounded-lg bg-[#07080D] border border-white/[0.12] p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setSearchMediaKind('movie');
                    setChosenMovie(null);
                    setSearchHits([]);
                    if (movieQuery.trim().length >= 2) {
                      void runCatalogSearch(movieQuery, 'movie');
                    }
                  }}
                  className={`min-h-8 px-3 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    searchMediaKind === 'movie'
                      ? 'bg-rose-600 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Películas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSearchMediaKind('tv');
                    setChosenMovie(null);
                    setSearchHits([]);
                    if (movieQuery.trim().length >= 2) {
                      void runCatalogSearch(movieQuery, 'tv');
                    }
                  }}
                  className={`min-h-8 px-3 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    searchMediaKind === 'tv'
                      ? 'bg-rose-600 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Series
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-5 h-5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={movieQuery}
                onChange={(e) => handleCatalogSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && movieQuery.trim().length >= 2 && !analyzing) {
                    e.preventDefault();
                    void runCatalogSearch(movieQuery);
                  }
                }}
                placeholder={
                  searchMediaKind === 'tv'
                    ? 'Buscar serie (ej. Breaking Bad, Stranger Things, La Casa de Papel)...'
                    : 'Buscar película (ej. Matrix, Dune, Batman, John Wick)...'
                }
                className="w-full min-h-[50px] pl-11 pr-10 rounded-xl bg-[#07080D] border border-white/[0.14] focus:border-rose-500 text-sm text-white placeholder:text-zinc-500 focus:outline-none"
              />
              {searchingCatalog && (
                <Loader2 className="w-5 h-5 animate-spin text-rose-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
              )}
            </div>

            {chosenMovie && (
              <div className="p-2.5 rounded-xl bg-rose-500/12 border border-rose-500/35 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {chosenMovie.poster && (
                    <img
                      src={chosenMovie.poster}
                      alt=""
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-9 h-12 rounded-lg object-cover shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">
                      {chosenMovie.title}
                      {isChosenSeries ? ` · T${seriesSeason}E${seriesEpisode}` : ''}
                    </p>
                    <p className="text-xs text-rose-200">
                      {isChosenSeries ? 'Serie' : 'Película'} · {chosenMovie.year || 'HD'} · {newPartCount} partes 9:16
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {isChosenSeries && (
                    <div className="flex items-center gap-1.5">
                      <label className="text-[11px] font-semibold text-zinc-300">Temp.</label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={seriesSeason}
                        onChange={(e) => setSeriesSeason(Math.max(1, Number(e.target.value) || 1))}
                        className="w-14 min-h-9 px-2 rounded-lg bg-[#07080D] border border-white/15 text-xs font-mono font-bold text-white text-center"
                      />
                      <label className="text-[11px] font-semibold text-zinc-300">Ep.</label>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={seriesEpisode}
                        onChange={(e) => setSeriesEpisode(Math.max(1, Number(e.target.value) || 1))}
                        className="w-14 min-h-9 px-2 rounded-lg bg-[#07080D] border border-white/15 text-xs font-mono font-bold text-white text-center"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setChosenMovie(null);
                      setMovieQuery('');
                    }}
                    className="min-h-9 px-3 rounded-lg bg-white/[0.08] text-xs font-semibold text-zinc-200 cursor-pointer shrink-0"
                  >
                    Cambiar
                  </button>
                </div>
              </div>
            )}

            {searchHits.length > 0 && (
              <div className="rounded-xl bg-[#0C0D15] border border-white/[0.15] shadow-2xl max-h-64 overflow-y-auto divide-y divide-white/[0.07]">
                {searchHits.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setChosenMovie(m);
                      setSeriesSeason(1);
                      setSeriesEpisode(1);
                      setRightsConfirmed(false);
                      setMovieQuery(m.title);
                      setSearchHits([]);
                    }}
                    className="w-full min-h-[56px] p-2.5 hover:bg-white/[0.07] flex items-center gap-3 text-left cursor-pointer"
                  >
                    {m.poster ? (
                      <img
                        src={m.poster}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-9 h-12 rounded-lg object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-12 rounded-lg bg-white/[0.05] shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white truncate">{m.title}</p>
                      <p className="text-xs text-zinc-400 truncate">
                        {m.mediaType === 'tv' ? 'Serie' : 'Película'} · {m.year || 'HD'} · {(m.languages || ['ES']).join(' / ')}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
          )}

          {/* STEP 1 ONLY: Essential Movie Settings + Metadata Probe + SRT */}
          {mobileStep === 'create' && (
            <>
              {chosenMovie && (
                <div className="rounded-xl bg-[#07080D] border border-white/[0.1] p-3.5 sm:p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-bold text-white truncate">
                        {chosenMovie.title}
                        {chosenMovie.year ? ` (${chosenMovie.year})` : ''}
                      </p>
                      <p className="text-xs text-zinc-400 tabular-nums">
                        Duración:{' '}
                        <span className={activeProbedMeta?.probedFromVideo ? 'text-emerald-300 font-semibold' : 'text-zinc-200'}>
                          {activeProbedMeta?.durationFormatted ||
                            (activeProbedMeta?.durationMs
                              ? formatMsToTimestamp(activeProbedMeta.durationMs)
                              : 'Sin detectar')}
                        </span>{' '}
                        · FPS:{' '}
                        <span className="text-zinc-200">
                          {activeProbedMeta?.fps ? `${activeProbedMeta.fps} fps` : '24 fps (ref)'}
                        </span>{' '}
                        · SRT:{' '}
                        <span className={currentSubName ? 'text-emerald-300 font-semibold' : 'text-amber-200'}>
                          {currentSubName ? 'Cargado' : 'Pendiente'}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={probingLightweightMeta}
                      onClick={() => void handleProbeLightweightMetadata('')}
                      className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] disabled:opacity-50 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {probingLightweightMeta ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                      <span>
                        {probingLightweightMeta ? 'Buscando…' : 'Actualizar fuentes'}
                      </span>
                    </button>
                  </div>

                  {/* Tappable Video Source Picker */}
                  <div className="pt-2.5 border-t border-white/[0.07] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-zinc-200">
                        {activeProbedMeta?.availableSources && activeProbedMeta.availableSources.length > 0
                          ? `Elige la fuente de vídeo (${activeProbedMeta.availableSources.length})`
                          : probingLightweightMeta
                            ? 'Buscando fuentes de vídeo…'
                            : 'Fuentes de vídeo'}
                      </p>
                      {selectedStep1SourceOption && (
                        <span className="text-[11px] text-emerald-300 truncate max-w-[55%]">
                          Guardada para prompt y render
                        </span>
                      )}
                    </div>

                    {activeProbedMeta?.availableSources && activeProbedMeta.availableSources.length > 0 ? (
                      <div
                        role="radiogroup"
                        aria-label="Fuentes de vídeo disponibles"
                        className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5"
                      >
                        {activeProbedMeta.availableSources.map((src, idx) => {
                          const activeUrl =
                            selectedStep1SourceUrl ||
                            activeProbedMeta.activeSource?.streamUrl ||
                            activeProbedMeta.availableSources?.[0]?.streamUrl ||
                            '';
                          const isSelected = src.streamUrl === activeUrl;
                          const metaParts = [
                            src.providerName && src.providerName !== src.label ? src.providerName : null,
                            src.lang || null,
                            src.quality || null,
                            src.healthy === true
                              ? 'OK'
                              : src.healthy === false
                                ? 'Sin respuesta'
                                : null,
                          ].filter(Boolean);
                          return (
                            <button
                              key={`${src.id}-${src.streamUrl}-${idx}`}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              onClick={() => handleSelectStep1Source(src)}
                              className={`w-full min-h-[54px] px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-3 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                                isSelected
                                  ? 'bg-emerald-500/15 border-emerald-400/55 text-white'
                                  : 'bg-[#0B0D14] border-white/[0.08] hover:bg-white/[0.06] text-zinc-200'
                              }`}
                            >
                              <span
                                className={`w-5 h-5 rounded-full border inline-flex items-center justify-center shrink-0 ${
                                  isSelected
                                    ? 'bg-emerald-500 border-emerald-400 text-[#04110D]'
                                    : 'border-white/25 bg-transparent'
                                }`}
                              >
                                {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs sm:text-sm font-semibold truncate">
                                  {src.label}
                                </p>
                                {metaParts.length > 0 && (
                                  <p
                                    className={`text-[11px] truncate mt-0.5 ${
                                      src.healthy === false ? 'text-amber-300/90' : 'text-zinc-400'
                                    }`}
                                  >
                                    {metaParts.join(' · ')}
                                  </p>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : probingLightweightMeta ? (
                      <div className="rounded-xl bg-[#0B0D14] border border-white/[0.08] px-3.5 py-3 text-xs text-zinc-300 flex items-center gap-2.5">
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-400 shrink-0" />
                        <span>Consultando servidores disponibles para {chosenMovie.title}…</span>
                      </div>
                    ) : (
                      <p className="text-xs text-zinc-400">
                        Pulsa «Actualizar fuentes» para listar y elegir un servidor.
                      </p>
                    )}

                    {(() => {
                      const extUrl = resolveExternalSourceVideoUrl(
                        selectedStep1SourceUrl || activeProbedMeta?.activeSource?.streamUrl || null,
                        {
                          pageUrl: selectedStep1SourceOption?.pageUrl,
                          sourceUrl: selectedStep1SourceOption?.sourceUrl,
                          movidyUrl: chosenMovie.movidyUrl,
                          gnulaUrl: chosenMovie.gnulaUrl,
                          vestUrl: chosenMovie.vestUrl,
                          publicOrigin: typeof window !== 'undefined' ? window.location.origin : null,
                        }
                      );
                      if (!extUrl) return null;
                      let hostLabel = extUrl;
                      try {
                        hostLabel = new URL(extUrl).hostname.replace(/^www\./i, '');
                      } catch {
                        hostLabel = extUrl;
                      }
                      return (
                        <p className="text-[11px] text-zinc-400 truncate pt-0.5">
                          Enlace IA:{' '}
                          <span className="text-zinc-200 font-medium">{hostLabel}</span>
                        </p>
                      );
                    })()}
                  </div>

                  {activeProbedMeta &&
                    !activeProbedMeta.probedFromVideo &&
                    activeProbedMeta.probeNotice && (
                      <div
                        role="alert"
                        className="rounded-xl bg-amber-500/12 border border-amber-400/35 px-3 py-2.5 text-xs text-amber-100 flex items-start gap-2"
                      >
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span className="leading-snug break-words">{activeProbedMeta.probeNotice}</span>
                      </div>
                    )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-zinc-300 block mb-1.5">Partes</label>
                  <select
                    value={newPartCount}
                    onChange={(e) => setNewPartCount(Number(e.target.value) as 2 | 3 | 4 | 5 | 6)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#07080D] border border-white/[0.12] text-sm font-semibold text-white font-mono tabular-nums"
                  >
                    <option value={2}>2 Partes</option>
                    <option value={3}>3 Partes (Recomendado)</option>
                    <option value={4}>4 Partes</option>
                    <option value={5}>5 Partes</option>
                    <option value={6}>6 Partes</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                    Duración por parte (60–90s)
                  </label>
                  <select
                    value={newDurationMin}
                    onChange={(e) =>
                      setNewDurationMin(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 | 10)
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#07080D] border border-white/[0.12] text-sm font-semibold text-white font-mono tabular-nums"
                  >
                    <option value={4}>~60s / parte</option>
                    <option value={5}>~75s / parte (Recomendado)</option>
                    <option value={6}>~80s / parte</option>
                    <option value={10}>~90s / parte</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-zinc-300 block mb-1.5">Idioma</label>
                  <select
                    value={newPreferLang}
                    onChange={(e) =>
                      handlePreferLangChange(e.target.value as 'ES' | 'LAT' | 'VOSE' | 'EN')
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#07080D] border border-white/[0.12] text-sm font-semibold text-white"
                  >
                    <option value="ES">Español (Castellano)</option>
                    <option value="LAT">Español Latino</option>
                    <option value="VOSE">VOSE (Subtítulos ES)</option>
                    <option value="EN">English (US / UK)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                  Voz neuronal del narrador
                </label>
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <select
                    value={selectedVoiceId}
                    onChange={(e) => setSelectedVoiceId(e.target.value)}
                    className="min-w-0 w-full flex-1 min-h-[44px] px-3 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs sm:text-sm font-semibold text-white"
                  >
                    <optgroup label="Multilingüe (Español + English)">
                      {MULTI_VOICES.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="English (US / UK)">
                      {EN_VOICES.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Español (España / Latino)">
                      {ES_VOICES.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <button
                    type="button"
                    disabled={voicePreviewBusy}
                    onClick={() => void handlePreviewVoice()}
                    className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-50 border border-white/[0.12] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                  >
                    {voicePreviewBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-emerald-400" />
                    )}
                    <span>Probar voz</span>
                  </button>
                </div>
              </div>

              <details className="rounded-xl bg-[#07080D] border border-white/[0.08] p-3">
                <summary className="text-xs font-semibold text-zinc-300 cursor-pointer flex items-center justify-between gap-2">
                  <span>
                    Ajustes de exportación ({newResolution === '1080p' ? '1080×1920' : '720×1280'} ·{' '}
                    {newTargetFps} fps · -14 LUFS)
                  </span>
                  <span className="font-mono text-[11px] text-emerald-300">
                    ~
                    {newResolution === '1080p'
                      ? CINESTUDIO_V3_EXPORT_PROFILES[newQualityProfile].estimatedMbPerMin1080
                      : CINESTUDIO_V3_EXPORT_PROFILES[newQualityProfile].estimatedMbPerMin720}{' '}
                    MB/min
                  </span>
                </summary>
                <div className="mt-3 space-y-3 pt-3 border-t border-white/[0.06]">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                        Encuadre vertical 9:16
                      </label>
                      <select
                        value={newReframeMode}
                        onChange={(e) => setNewReframeMode(e.target.value as CineStudioReframeMode)}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0D0F18] border border-white/[0.12] text-xs font-semibold text-white"
                      >
                        {REFRAME_MODES.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                        Subtítulos dinámicos
                      </label>
                      <select
                        value={newSubtitlePreset}
                        onChange={(e) =>
                          setNewSubtitlePreset(e.target.value as CineStudioSubtitlePreset)
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0D0F18] border border-white/[0.12] text-xs font-semibold text-white"
                      >
                        {SUBTITLE_PRESETS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                        Resolución (9:16)
                      </label>
                      <select
                        aria-label="Resolución efectiva de exportación"
                        value={newResolution}
                        onChange={(e) => setNewResolution(e.target.value as CineStudioResolution)}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0D0F18] border border-white/[0.12] text-xs font-semibold text-white"
                      >
                        <option value="720p">720×1280 · Estándar rápido</option>
                        <option value="1080p">1080×1920 · Full HD</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                        Perfil de compresión
                      </label>
                      <select
                        aria-label="Perfil de calidad de exportación"
                        value={newQualityProfile}
                        onChange={(e) =>
                          setNewQualityProfile(e.target.value as CineStudioV3ExportQualityProfile)
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0D0F18] border border-white/[0.12] text-xs font-semibold text-white"
                      >
                        <option value="light">Ligero</option>
                        <option value="balanced">Equilibrado</option>
                        <option value="high">Alta calidad</option>
                      </select>
                    </div>
                    <div>
                      <label
                        className="text-xs font-semibold text-zinc-300 block mb-1.5"
                        htmlFor="cinestudio-target-fps"
                      >
                        FPS exportación
                      </label>
                      <select
                        id="cinestudio-target-fps"
                        aria-label="FPS de exportación"
                        value={newTargetFps}
                        onChange={(e) =>
                          setNewTargetFps((Number(e.target.value) as 24 | 25 | 30) || 24)
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0D0F18] border border-white/[0.12] text-xs font-semibold text-white"
                      >
                        <option value={24}>24 fps · Cine</option>
                        <option value={25}>25 fps · PAL</option>
                        <option value={30}>30 fps · Redes</option>
                      </select>
                    </div>
                    <div>
                      <label
                        className="text-xs font-semibold text-zinc-300 block mb-1.5"
                        htmlFor="cinestudio-max-part-mb"
                      >
                        Tope MB/parte (opcional)
                      </label>
                      <input
                        id="cinestudio-max-part-mb"
                        type="number"
                        min={5}
                        max={250}
                        placeholder="Auto"
                        value={newMaxPartSizeMb}
                        onChange={(e) => setNewMaxPartSizeMb(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0D0F18] border border-white/[0.12] text-xs font-mono text-white placeholder:text-zinc-500"
                      />
                    </div>
                  </div>
                </div>
              </details>

              {chosenMovie && (
                <div className="rounded-xl bg-[#07080D] border border-white/[0.1] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Subtitles className="w-4 h-4 text-emerald-400 shrink-0" />
                      <h4 className="text-xs sm:text-sm font-bold text-white truncate">
                        Subtítulos (.SRT) para el paquete ligero
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void fetchMovieSubtitles(chosenMovie, {
                          isSeries: isChosenSeries,
                          season: seriesSeason,
                          episode: seriesEpisode,
                        })
                      }
                      disabled={subSearchStatus === 'loading'}
                      className="min-h-8 px-2.5 rounded-lg border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-50 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {subSearchStatus === 'loading' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>{subSearchStatus === 'loading' ? 'Buscando…' : 'Buscar .SRT'}</span>
                    </button>
                  </div>

                  {subAutoLoadedLabel && currentSubContent && (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-500/12 border border-emerald-400/35 text-[11px] font-semibold text-emerald-200">
                      <Check className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                      <span className="truncate">SRT listo: {subAutoLoadedLabel}</span>
                    </div>
                  )}

                  {subSearchStatus === 'error' && (
                    <p className="text-xs text-amber-300">
                      No se pudo consultar el buscador ahora. Sube un archivo .SRT/.VTT propio abajo.
                    </p>
                  )}

                  {subTracks.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'ALL', label: `Todos (${subTracks.length})` },
                            { id: 'ES', label: `Español (${subLangCounts.es})` },
                            { id: 'EN', label: `English (${subLangCounts.en})` },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setSubLangFilter(tab.id)}
                            className={`min-h-7 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                              subLangFilter === tab.id
                                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                      <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                        {filteredSubTracks.map((track) => {
                          const isBusy = subBusyId === track.id;
                          return (
                            <div
                              key={track.id}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border bg-white/[0.03] border-white/[0.08]"
                            >
                              <div className="min-w-0 flex items-center gap-2">
                                <span className="px-1.5 py-0.5 rounded bg-white/[0.08] font-mono text-[10px] font-bold text-white shrink-0">
                                  {track.lang}
                                </span>
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-zinc-100 truncate">
                                    {track.label}
                                  </p>
                                  <p className="text-[10px] text-zinc-400 truncate">
                                    {formatSubtitleSourceLabel(track.source)}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={subBusyId !== null}
                                onClick={() => void downloadSubtitleTrack(track, { saveFile: false })}
                                className="min-h-8 px-2.5 rounded-lg border border-white/[0.12] bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-50 text-[11px] font-semibold text-zinc-100 inline-flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                                <span>Usar</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {currentSubName && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-400/25 text-xs text-emerald-200">
                        <span className="truncate">SRT activo: {currentSubName}</span>
                        <button
                          type="button"
                          className="underline text-zinc-300 shrink-0 cursor-pointer"
                          onClick={() => {
                            setSubtitleFile({ movieKey: storyMovieKey });
                            setLastDownloadedSubName(null);
                          }}
                        >
                          Quitar
                        </button>
                      </div>
                      <CineStudioSrtOffsetPanel
                        srtText={currentSubContent}
                        offsetMs={newSrtOffsetMs}
                        driftRatio={newSrtDriftRatio}
                        onChangeOffsetMs={setNewSrtOffsetMs}
                        onChangeDriftRatio={setNewSrtDriftRatio}
                        videoDurationMs={activeProbedMeta?.durationMs}
                      />
                    </div>
                  )}

                  <details className="pt-1 border-t border-white/[0.06]">
                    <summary className="text-[11px] font-semibold text-zinc-400 hover:text-zinc-200 cursor-pointer">
                      Subir archivo .SRT/.VTT propio
                    </summary>
                    <input
                      type="file"
                      accept=".srt,.vtt"
                      className="mt-2 block w-full text-xs text-zinc-300"
                      onChange={(e) => {
                        void loadSubtitleFile(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </details>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setNewSpoilerFree((v) => !v)}
                  aria-pressed={newSpoilerFree}
                  className={`min-h-[46px] px-4 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                    newSpoilerFree
                      ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                      : 'bg-[#07080D] border-white/[0.1] text-zinc-400'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Sin spoilers (corte en tensión)</span>
                </button>

                <button
                  type="button"
                  disabled={!chosenMovie}
                  onClick={() => setMobileStep('pack')}
                  className="min-h-[48px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span>Continuar al Paquete Ligero →</span>
                </button>
              </div>
            </>
          )}

          {/* STEP 2 ONLY: Instant Lightweight Script Pack (.MD todo-en-uno + .ZIP) + Optional Collapsed Visual Pack */}
          {mobileStep === 'pack' && chosenMovie && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Primary Recommended: single .MD file */}
                <div className="rounded-xl bg-[#070C0B] border border-emerald-400/35 p-4 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      Recomendado · 1 solo archivo
                    </p>
                    <h4 className="text-base font-bold text-white">
                      Paquete todo-en-uno (.MD)
                    </h4>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      Todo en un único archivo Markdown (prompt, metadatos, enlace del vídeo,
                      esquema, ejemplo y SRT) listo para subir directo al chat sin descomprimir.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={downloadingLightFormat !== null}
                    onClick={() => void handleDownloadLightweightPack('md')}
                    className="w-full min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    {downloadingLightFormat === 'md' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileText className="w-4 h-4" />
                    )}
                    <span>
                      {downloadingLightFormat === 'md'
                        ? 'Generando .MD…'
                        : 'Descargar todo-en-uno (.MD)'}
                    </span>
                  </button>
                </div>

                {/* Classic .ZIP */}
                <div className="rounded-xl bg-[#07080D] border border-white/[0.1] p-4 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Formato clásico · Archivos separados
                    </p>
                    <h4 className="text-base font-bold text-white">
                      Paquete completo (.ZIP)
                    </h4>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      El mismo contenido dividido en archivos independientes por si prefieres
                      descomprimirlo o subir solo el SRT y el prompt.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={downloadingLightFormat !== null}
                    onClick={() => void handleDownloadLightweightPack('zip')}
                    className="w-full min-h-[48px] px-5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.14] disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    {downloadingLightFormat === 'zip' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileArchive className="w-4 h-4" />
                    )}
                    <span>
                      {downloadingLightFormat === 'zip'
                        ? 'Generando .ZIP…'
                        : 'Descargar paquete (.ZIP)'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Screenplay Intelligence Engine panel */}
              <ScreenplayContextPanel
                title={chosenMovie.title}
                originalTitle={chosenMovie.originalTitle}
                altTitle={chosenMovie.altTitle}
                year={chosenMovie.year}
                tmdbId={chosenMovie.tmdbId}
                imdbId={chosenMovie.imdbId}
                preferredLang={newPreferLang}
                srtText={currentSubContent || ''}
                srtFileName={currentSubName || lastDownloadedSubName || null}
                durationMs={activeProbedMeta?.durationMs}
                includeScreenplay={includeScreenplayInPack}
                includeVisualRefs={includeVisualRefsInPack}
                onChangeIncludeScreenplay={setIncludeScreenplayInPack}
                onChangeIncludeVisualRefs={setIncludeVisualRefsInPack}
                onStateChange={handleScreenplayStateChange}
                onDownloadLightPack={(fmt) => void handleDownloadLightweightPack(fmt)}
                downloadingLightFormat={downloadingLightFormat}
                onCopyPrompt={() => void handleCopyChatPrompt()}
                promptCopied={promptCopied}
                onGoImportJson={() => setMobileStep('import')}
                notify={notify}
              />

              {/* Secondary prompt actions + individual file links */}
              <div className="rounded-xl bg-[#07080D] border border-white/[0.08] p-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyChatPrompt()}
                      className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                        promptCopied
                          ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.12] text-white'
                      }`}
                    >
                      {promptCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      <span>{promptCopied ? 'Prompt copiado' : 'Copiar Prompt'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowPromptPreview((v) => !v)}
                      className="min-h-[44px] px-3.5 rounded-xl border border-white/[0.1] bg-transparent hover:bg-white/[0.05] text-xs font-semibold text-zinc-300 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{showPromptPreview ? 'Ocultar prompt' : 'Ver prompt'}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                    <button
                      type="button"
                      onClick={() => {
                        const safeBase =
                          chosenMovie.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 28) ||
                          'pelicula';
                        triggerTextFileDownload(
                          chatPromptText,
                          `PROMPT_MAESTRO_V3_${safeBase}.md`,
                          'text/markdown;charset=utf-8'
                        );
                        notify('PROMPT_MAESTRO.md descargado.');
                      }}
                      className="min-h-[36px] inline-flex items-center gap-1 hover:text-white cursor-pointer transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Prompt .md</span>
                    </button>
                    <a
                      href="/api/cinestudio/schema-v3.json?download=1"
                      download="JSON_V3_SCHEMA.json"
                      className="min-h-[36px] inline-flex items-center gap-1 hover:text-white transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Esquema V3</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        const example = buildCineStudioV3MinimalExample({
                          title: chosenMovie.title,
                          year: chosenMovie.year,
                          lang: newPreferLang === 'EN' ? 'EN' : 'ES',
                          durationMs: activeProbedMeta?.durationMs,
                          fps: activeProbedMeta?.fps,
                          mode: 'lightweight_research',
                        });
                        triggerTextFileDownload(
                          JSON.stringify(example, null, 2),
                          'example_v3.json',
                          'application/json;charset=utf-8'
                        );
                        notify('Ejemplo JSON V3 descargado.');
                      }}
                      className="min-h-[36px] inline-flex items-center gap-1 hover:text-white cursor-pointer transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Ejemplo .json</span>
                    </button>
                  </div>
                </div>

                {showPromptPreview && (
                  <textarea
                    readOnly
                    value={chatPromptText}
                    rows={8}
                    aria-label="Prompt Maestro V3 para IA externa"
                    className="w-full rounded-xl bg-black/50 border border-white/[0.1] p-3 text-xs font-mono text-zinc-200 leading-relaxed focus:outline-none focus:border-emerald-400/50"
                  />
                )}
              </div>

              {/* Optional advanced tool (never required!) */}
              <details className="rounded-xl bg-[#07080D] border border-white/[0.08] p-3.5">
                <summary className="text-xs font-semibold text-zinc-400 hover:text-zinc-200 cursor-pointer min-h-[28px] flex items-center">
                  Avanzado (opcional): extraer paquete visual con mosaicos de toda la película
                </summary>
                <div className="mt-3 space-y-2.5 pt-3 border-t border-white/[0.06]">
                  <p className="text-xs text-zinc-400">
                    No es necesario para el flujo normal. Úsalo solo si quieres descargar el vídeo completo y extraer mosaicos de toda la película.
                  </p>
                  {matchingStep1Project && matchingStep1Project.status !== 'analyzing' ? (
                    <CineStudioReferencePackV3Panel
                      project={matchingStep1Project}
                      liveSrtText={currentSubContent}
                      liveSrtOffsetMs={newSrtOffsetMs}
                      liveSrtDriftRatio={newSrtDriftRatio}
                      notify={notify}
                      onVerifiedDownload={handleVerifiedDownload}
                      downloadingKey={downloadingKey}
                    />
                  ) : (
                    <button
                      type="button"
                      disabled={refPackStep1Busy || analyzing}
                      onClick={() => void handlePrepareStep1RefPackProject()}
                      className="min-h-[44px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] disabled:opacity-50 text-xs font-semibold text-zinc-200 inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      {refPackStep1Busy || matchingStep1Project?.status === 'analyzing' ? (
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-300" />
                      ) : (
                        <FileArchive className="w-4 h-4 text-zinc-300" />
                      )}
                      <span>
                        {refPackStep1Busy || matchingStep1Project?.status === 'analyzing'
                          ? 'Preparando fuente…'
                          : 'Activar motor visual avanzado'}
                      </span>
                    </button>
                  )}
                </div>
              </details>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setMobileStep('import')}
                  className="w-full sm:w-auto min-h-[48px] px-6 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span>Ya tengo el JSON → Importar guion</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 3 ONLY: Import & Validate JSON V3 */}
          {mobileStep === 'import' && chosenMovie && (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#07080D] border border-white/[0.1] p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <h4 className="text-sm font-bold text-white">
                    Guion JSON V3 de tu IA externa
                  </h4>
                  <div className="flex items-center gap-2">
                    <label className="min-h-[44px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap">
                      <Upload className="w-4 h-4" />
                      <span>Subir .json</span>
                      <input
                        type="file"
                        accept=".json,.txt,application/json"
                        className="sr-only"
                        onChange={(e) => {
                          void handleLoadJsonFile(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {externalScriptJson.trim() && (
                      <button
                        type="button"
                        onClick={() => setExternalScriptJson('')}
                        className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white hover:bg-white/[0.05] cursor-pointer transition-colors"
                      >
                        Limpiar
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  value={externalScriptJson}
                  onChange={(e) => setExternalScriptJson(e.target.value)}
                  rows={8}
                  placeholder='Pega aquí el JSON V3 { "schemaVersion": "3.0", "parts": [ ... ] }...'
                  className="w-full rounded-xl bg-black/50 border border-white/[0.12] focus:border-emerald-400/60 p-3.5 text-xs font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none leading-relaxed"
                />

                {parsedExternalScriptState.kind === 'valid' && (
                  <div className="px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-400/30 text-xs text-emerald-100 space-y-1">
                    <p className="font-semibold text-emerald-200">
                      ✓ Guion válido ·{' '}
                      {parsedExternalScriptState.parsed.migratedFrom
                        ? `V${parsedExternalScriptState.parsed.migratedFrom} → V3`
                        : `JSON V${parsedExternalScriptState.parsed.schemaVersion}`}{' '}
                      · {parsedExternalScriptState.parsed.parts.length}{' '}
                      {parsedExternalScriptState.parsed.parts.length === 1 ? 'parte' : 'partes'} ·{' '}
                      {parsedExternalScriptState.parsed.narratorCount} narraciones +{' '}
                      {parsedExternalScriptState.parsed.clipCount} clips (~
                      {formatSecClock(parsedExternalScriptState.parsed.estimatedDurationSec)})
                    </p>
                    <p className="text-xs text-zinc-300">
                      Planos verificados:{' '}
                      <strong className="text-emerald-300 tabular-nums">
                        {parsedExternalScriptState.parsed.verifiedShotsCount ?? 0}
                      </strong>{' '}
                      · Sin verificar:{' '}
                      <strong className="text-amber-200 tabular-nums">
                        {parsedExternalScriptState.parsed.unverifiedShotsCount ?? 0}
                      </strong>
                      . En el paso siguiente podrás previsualizarlos antes de exportar.
                    </p>
                    {parsedExternalScriptState.parsed.warnings.length > 0 && (
                      <p className="text-xs text-amber-200 pt-0.5">
                        {parsedExternalScriptState.parsed.warnings[0]}
                      </p>
                    )}
                  </div>
                )}

                {parsedExternalScriptState.kind === 'error' && (
                  <p className="px-4 py-3 rounded-xl bg-rose-500/12 border border-rose-400/35 text-xs text-rose-200 leading-relaxed">
                    {parsedExternalScriptState.message}
                  </p>
                )}
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-white/10 bg-black/30 text-xs sm:text-sm text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rightsConfirmed}
                  onChange={(e) => setRightsConfirmed(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-rose-500"
                />
                <span>Confirmo que tengo autorización para editar y publicar este material.</span>
              </label>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleCreateStudioProject()}
                  disabled={
                    analyzing ||
                    !chosenMovie ||
                    !rightsConfirmed ||
                    parsedExternalScriptState.kind === 'error'
                  }
                  className="min-h-[50px] px-6 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-lg"
                >
                  {analyzing ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Zap className="w-5 h-5" />
                  )}
                  <span>
                    {analyzing
                      ? 'Preparando montaje…'
                      : parsedExternalScriptState.kind === 'valid'
                        ? 'Importar guion y pasar a Revisar / Renderizar'
                        : `Crear ${newPartCount} partes (automático)`}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* STEP 2: REVIEW, BEAT-SYNC & EXPORT */}
      {activeProject &&
        activeProject.status !== 'analyzing' &&
        activeProject.scenes.length > 0 &&
        mobileStep === 'parts' && (
          <div className="rtv-studio-edit-grid grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="rtv-studio-preview lg:col-span-5 rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-3.5 space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white truncate">
                    Vista previa 9:16 · {activeProject.title}
                  </span>
                  <span className="font-mono text-xs text-emerald-300 tabular-nums shrink-0">
                    {activePartCard
                      ? `${activePartCard.renderedPart ? '' : '~'}${formatSecClock(
                          activePartCard.renderedPart?.durationSec ?? activePartCard.estimatedSec
                        )}`
                      : ''}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {partCards.map((c) => {
                    const isCurrent = c.partIndex === activePartTab;
                    return (
                      <button
                        key={`tab-part-${c.partNumber}`}
                        type="button"
                        aria-pressed={isCurrent}
                        onClick={() => handleSelectPartTab(c.partIndex)}
                        className={`min-h-10 px-3 rounded-lg font-mono text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          isCurrent
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#07080D] border border-white/[0.1] text-zinc-300 hover:text-white'
                        }`}
                      >
                        Parte {c.partNumber} ({formatSecClock(c.renderedPart?.durationSec || c.estimatedSec)})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rtv-creator-monitor p-3 sm:p-4 rounded-2xl bg-[#05060A] flex items-center justify-center">
                {monitorMode === 'clip_preview' && selectedScene ? (
                  <div className="relative rounded-xl overflow-hidden bg-black rtv-studio-portrait aspect-[9/16]">
                    <video
                      key={`${activeProject.id}-${selectedScene.id}-${clipPreviewNonce}`}
                      src={`/api/cinestudio/projects/${encodeURIComponent(
                        activeProject.id
                      )}/scenes/${encodeURIComponent(selectedScene.id)}/preview.mp4?t=${
                        clipPreviewNonce || activeProject.updatedAt
                      }`}
                      poster={selectedScene.thumbnailDataUrl || activeProject.poster}
                      preload="metadata"
                      controls
                      autoPlay
                      playsInline
                      onLoadStart={() => setClipPreviewLoading(true)}
                      onCanPlay={() => setClipPreviewLoading(false)}
                      onPlaying={() => setClipPreviewLoading(false)}
                      onError={() => {
                        setClipPreviewLoading(false);
                        notify('No se pudo cargar la toma previa. Prueba otra o exporta las partes MP4.');
                      }}
                      className="w-full h-full object-contain bg-black"
                    />
                    {clipPreviewLoading && (
                      <div className="absolute inset-0 bg-black/65 flex flex-col items-center justify-center gap-2 px-4 text-center pointer-events-none">
                        <Loader2 className="w-6 h-6 animate-spin text-rose-400" />
                        <span className="text-xs font-semibold text-white">Cargando muestra real…</span>
                      </div>
                    )}
                  </div>
                ) : monitorMode === 'rendered' && (activeRenderedPartUrl || activeProject.outputs.masterUrl) ? (
                  <video
                    key={activeRenderedPartUrl || activeProject.outputs.masterUrl}
                    src={activeRenderedPartUrl || activeProject.outputs.masterUrl}
                    poster={activeProject.outputs.thumbnailUrl}
                    preload="metadata"
                    controls
                    autoPlay
                    playsInline
                    className="rounded-xl bg-black rtv-studio-portrait aspect-[9/16]"
                  />
                ) : (
                  <div className="relative rounded-xl overflow-hidden bg-black border border-white/[0.12] flex items-center justify-center rtv-studio-portrait aspect-[9/16]">
                    {selectedScene?.thumbnailDataUrl || activeProject.poster ? (
                      <img
                        src={selectedScene?.thumbnailDataUrl || activeProject.poster}
                        alt={selectedScene?.actTitle || activeProject.title}
                        decoding="async"
                        referrerPolicy="no-referrer"
                        style={{ filter: previewFilterForColorGrade(activeProject.colorGrade) }}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Film className="w-10 h-10 text-zinc-700" />
                    )}

                    {currentBannerStyle === 'top_bar_part_badge' &&
                      selectedScene &&
                      (activeProject.showPartNumber !== false || activeProject.showMovieTitle) && (
                        <div className="absolute inset-x-0 top-0 bg-black/75 border-b border-white/10 px-2.5 py-2 text-center space-y-1 pointer-events-none">
                          {activeProject.showMovieTitle && (
                            <p className="text-[11px] font-extrabold text-white tracking-wide uppercase truncate">
                              {activeProject.title}
                            </p>
                          )}
                          {activeProject.showPartNumber !== false && (
                            <div className="inline-block px-2.5 py-0.5 rounded bg-white/10 border border-white/15 text-zinc-100 font-mono text-[11px] font-bold">
                              {activeProject.preferLang === 'EN'
                                ? `PART ${(selectedScene.partIndex ?? 0) + 1} / ${activeProject.partCount}`
                                : `PARTE ${(selectedScene.partIndex ?? 0) + 1} / ${activeProject.partCount}`}
                            </div>
                          )}
                        </div>
                      )}

                    {currentBannerStyle === 'floating_pill' &&
                      selectedScene &&
                      (activeProject.showPartNumber !== false || activeProject.showMovieTitle) && (
                        <div className="absolute top-3 inset-x-0 text-center pointer-events-none space-y-1">
                          {activeProject.showMovieTitle && (
                            <p className="text-[10px] font-bold text-white/90 tracking-wide uppercase drop-shadow truncate px-3">
                              {activeProject.title}
                            </p>
                          )}
                          {activeProject.showPartNumber !== false && (
                            <span className="inline-block px-3 py-1 rounded-md bg-black/75 border border-white/15 text-white font-mono text-[11px] font-bold backdrop-blur-sm">
                              {activeProject.preferLang === 'EN'
                                ? `PART ${(selectedScene.partIndex ?? 0) + 1} / ${activeProject.partCount}`
                                : `PARTE ${(selectedScene.partIndex ?? 0) + 1} / ${activeProject.partCount}`}
                            </span>
                          )}
                        </div>
                      )}

                    {currentBannerStyle === 'white_pov_header' &&
                      selectedScene &&
                      (activeProject.showPartNumber !== false || activeProject.showMovieTitle) && (
                        <div className="absolute inset-x-0 top-0 bg-white/95 border-b border-black/20 px-2.5 py-2 text-center pointer-events-none">
                          <p className="font-mono text-[10px] font-black text-zinc-900 tracking-wider uppercase">
                            {activeProject.showMovieTitle ? `${activeProject.title} · ` : ''}
                            {activeProject.preferLang === 'EN'
                              ? `PART ${(selectedScene.partIndex ?? 0) + 1} / ${activeProject.partCount}`
                              : `PARTE ${(selectedScene.partIndex ?? 0) + 1} / ${activeProject.partCount}`}
                          </p>
                        </div>
                      )}

                    {activeProject.subtitlePreset !== 'none' && selectedScene && (
                      <StudioMotionCaptionPreview
                        key={selectedScene.id}
                        scene={selectedScene}
                        preset={activeProject.subtitlePreset}
                        text={selectedScene.subtitleText || ''}
                      />
                    )}
                    <CineStudioSafeZoneOverlay
                      scene={selectedScene}
                      visible={showSafeZoneGuides}
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={handleOpenClipPreview}
                  disabled={!selectedScene || clipPreviewLoading}
                  className="min-h-[42px] px-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Probar</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleRunBeatSync()}
                  disabled={beatSyncLoading || isRendering}
                  className="min-h-[42px] px-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-sky-200 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45"
                >
                  {beatSyncLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Activity className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>Beats</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSafeZoneGuides((v) => !v)}
                  className={`min-h-[42px] px-2 rounded-xl border text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                    showSafeZoneGuides
                      ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                      : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.1] text-zinc-200'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Guías</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMonitorMode('storyboard');
                    setActiveRenderedPartUrl(null);
                  }}
                  className="min-h-[42px] px-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-zinc-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Film className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>Portada</span>
                </button>
              </div>

              {/* Compact Cinema Source & Language Switcher (preserves JSON + TTS narrations) */}
              <div className="rounded-xl bg-[#07080D] border border-white/[0.09] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-zinc-200 truncate">
                      Fuente Cinema:{' '}
                      <span className="text-emerald-300 font-normal">
                        {activeProject.activeSourceLabel ||
                          `${activeProject.activeSourceProvider || 'Automática'} (${activeProject.activeSourceLang || activeProject.preferLang})`}
                      </span>
                    </p>
                    <p className="text-[10px] text-zinc-400">
                      Cambiar servidor o idioma conserva el JSON y las locuciones.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={sourcesLoading || switchingSource || isRendering}
                    onClick={async () => {
                      const list = await fetchProjectSources({
                        preferLang: activeProject.preferLang,
                        forceRefresh: true,
                      });
                      if (list.length > 0) {
                        notify(`${list.length} servidor${list.length === 1 ? '' : 'es'} compatible${list.length === 1 ? '' : 's'} encontrados.`);
                      }
                    }}
                    className="min-h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-45 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {sourcesLoading ? (
                      <Loader2 className="w-3 h-3 animate-spin text-emerald-400" />
                    ) : (
                      <RefreshCw className="w-3 h-3 text-emerald-400" />
                    )}
                    <span>Servidores</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <select
                    aria-label="Cambiar idioma de fuente de vídeo"
                    value={activeProject.preferLang}
                    disabled={switchingSource || isRendering}
                    onChange={async (e) => {
                      const nextLang = e.target.value;
                      const res = await switchProjectSource({ preferLang: nextLang });
                      if (res.ok) {
                        notify(`Idioma de fuente cambiado a ${nextLang} (JSON y locuciones conservados).`);
                      } else if (res.error) {
                        notify(res.error);
                      }
                    }}
                    className="min-h-8 px-2 rounded-lg bg-[#0B0D14] border border-white/[0.12] text-[11px] font-semibold text-zinc-100 disabled:opacity-50"
                  >
                    <option value="ES">Idioma vídeo: ES</option>
                    <option value="LAT">Idioma vídeo: LAT</option>
                    <option value="VOSE">Idioma vídeo: VOSE</option>
                    <option value="EN">Idioma vídeo: EN</option>
                  </select>

                  {activeProject.availableSources && activeProject.availableSources.length > 0 && (
                    <select
                      aria-label="Cambiar servidor de vídeo"
                      value={activeProject.directUrl || activeProject.availableSources[0]?.streamUrl || ''}
                      disabled={switchingSource || isRendering}
                      onChange={async (e) => {
                        const targetUrl = e.target.value;
                        const match = activeProject.availableSources?.find(
                          (s) => s.streamUrl === targetUrl
                        );
                        if (!targetUrl) return;
                        const res = await switchProjectSource({
                          preferLang: match?.lang || activeProject.preferLang,
                          directUrl: targetUrl,
                          sourceLabel: match?.label,
                          sourceProvider: match?.providerName || match?.providerId,
                        });
                        if (res.ok) {
                          notify(`Servidor activo: ${res.label || match?.label || 'actualizado'} (JSON y locuciones conservados).`);
                        } else if (res.error) {
                          notify(res.error);
                        }
                      }}
                      className="min-h-8 px-2 rounded-lg bg-[#0B0D14] border border-white/[0.12] text-[11px] text-zinc-100 disabled:opacity-50 truncate"
                    >
                      {activeProject.availableSources.map((src) => (
                        <option key={src.id + src.streamUrl} value={src.streamUrl}>
                          {src.label}
                          {src.healthy === false ? ' · Sin respuesta' : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {switchingSource && (
                  <p className="text-[11px] text-emerald-300 inline-flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Validando nueva fuente en Cinema…</span>
                  </p>
                )}

                {(sourceSwitchError || activeProject.sourceDiagnostic) && (
                  <div
                    role="alert"
                    className="rounded-lg bg-amber-500/12 border border-amber-400/35 px-2.5 py-1.5 text-[11px] text-amber-100 flex items-start gap-1.5"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span className="leading-snug break-words">
                      {sourceSwitchError || activeProject.sourceDiagnostic}
                    </span>
                  </div>
                )}
              </div>

              {isRendering ? (
                <div className="space-y-2 pt-1">
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <span className="text-zinc-200 line-clamp-2 leading-snug">
                      {activeProject.statusMessage}
                    </span>
                    <span className="font-mono font-bold text-rose-300 tabular-nums shrink-0">
                      {activeProject.progressPct}%
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      style={{ width: `${Math.min(100, Math.max(0, activeProject.progressPct))}%` }}
                      className="h-full bg-gradient-to-r from-rose-500 via-[#9146FF] to-[#38BDF8] transition-all duration-300"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void cancelRender()}
                    className="w-full min-h-[46px] px-4 rounded-xl bg-rose-500/20 border border-rose-500/45 text-xs sm:text-sm font-bold text-rose-200 inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Square className="w-4 h-4" />
                    <span>Cancelar ({activeProject.progressPct}%)</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  {(activeProject.status === 'failed' || renderError || storeError) && (
                    <div
                      role="alert"
                      className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2.5 text-xs text-rose-100 flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-1.5 flex-1">
                        <p className="font-bold text-rose-200">Error al exportar MP4</p>
                        <p className="text-rose-100/95 leading-snug break-words">
                          {renderError ||
                            (activeProject.status === 'failed'
                              ? activeProject.error || activeProject.statusMessage
                              : null) ||
                            storeError ||
                            'El renderizado se detuvo inesperadamente. Pulsa reintentar.'}
                        </p>
                        {renderBlockedIssues.length > 0 && (
                          <ul className="space-y-1 pt-0.5 text-[11px] text-rose-200/90 list-disc pl-4">
                            {renderBlockedIssues.slice(0, 3).map((issue, idx) => (
                              <li key={`${issue.code}-${idx}`} className="break-words">
                                <span className="font-mono font-bold">[{issue.code}]</span>{' '}
                                {issue.part > 0 ? `Parte ${issue.part}: ` : ''}
                                {issue.message}
                              </li>
                            ))}
                          </ul>
                        )}
                        {renderCanOverride && (
                          <button
                            type="button"
                            disabled={renderStarting || isRendering}
                            onClick={() =>
                              void startRender({
                                ...(renderRequestedPart ? { partNumber: renderRequestedPart } : {}),
                                ignoreBlockingErrors: true,
                              })
                            }
                            className="mt-1 min-h-[34px] px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-[11px] font-bold text-amber-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>
                              {renderRequestedPart
                                ? `Exportar Parte ${renderRequestedPart} igualmente`
                                : `Exportar ${activeProject.partCount} partes igualmente`}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={!activeProject.scenes.length || renderStarting}
                    onClick={() => void startRender()}
                    className={`w-full min-h-[50px] px-4 rounded-xl text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-colors disabled:opacity-50 ${
                      hasUnrenderedChanges && activeProject.status === 'completed'
                        ? 'bg-amber-600 hover:bg-amber-500'
                        : 'bg-rose-600 hover:bg-rose-500'
                    }`}
                  >
                    {renderStarting ? (
                      <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {renderStarting
                        ? renderRequestedPart
                          ? `Iniciando Parte ${renderRequestedPart}…`
                          : `Iniciando exportación (${activeProject.partCount} partes)…`
                        : activeProject.status === 'failed'
                          ? `Reintentar exportación (${activeProject.partCount} partes MP4)`
                          : activeProject.status === 'completed'
                            ? hasUnrenderedChanges
                              ? `Re-exportar ${activeProject.partCount} partes MP4`
                              : `Actualizar ${activeProject.partCount} partes MP4`
                            : `Exportar ${activeProject.partCount} partes MP4`}
                    </span>
                  </button>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 space-y-3">
              <div className="rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-base text-white">
                      {activeProject.partCount} partes listas · 9:16
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Audio original preservado · Motor local FFmpeg + PCM Beat Sync
                    </p>
                  </div>
                  {activeProject.outputs.zipUrl && activeProject.status === 'completed' && !hasUnrenderedChanges && (
                    <button
                      type="button"
                      disabled={downloadingKey === 'zip'}
                      onClick={() =>
                        void handleVerifiedDownload(
                          activeProject.outputs.zipUrl || '',
                          `EstudioPro_${activeProject.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24)}.zip`,
                          'zip'
                        )
                      }
                      className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {downloadingKey === 'zip' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileArchive className="w-4 h-4 text-rose-400" />
                      )}
                      <span>Pack .ZIP</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2.5">
                  {partCards.map((card) => {
                    const pKey = `part-${card.partNumber}`;
                    const isCopied = copiedPartKey === pKey;
                    const isSharing = sharingPartKey === pKey;
                    const rendered = card.renderedPart;
                    const durationSec = rendered?.durationSec || card.estimatedSec;

                    return (
                      <div
                        key={pKey}
                        className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors ${
                          card.partIndex === activePartTab
                            ? 'bg-[#0E101A] border-rose-500/45'
                            : 'bg-[#07080D] border-white/[0.08]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                            <span className="font-mono text-xs sm:text-sm font-black text-rose-400 whitespace-nowrap">
                              PARTE {card.partNumber}/{card.totalParts}
                            </span>
                            <span className="text-zinc-600" aria-hidden="true">·</span>
                            <span className="font-mono text-xs text-emerald-300 font-semibold tabular-nums whitespace-nowrap">
                              {rendered ? '' : '~'}
                              {formatSecClock(durationSec)}
                            </span>
                            {rendered && (
                              <span className="font-mono text-xs text-zinc-400 tabular-nums whitespace-nowrap">
                                · {(rendered.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {rendered ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setActivePartTab(card.partIndex);
                                  setActiveRenderedPartUrl(rendered.videoUrl);
                                  setMonitorMode('rendered');
                                }}
                                className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Play className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                <span>Ver</span>
                              </button>
                            ) : (
                              <span className="text-[11px] text-zinc-400 whitespace-nowrap">{card.sceneCount} tomas</span>
                            )}
                            <button
                              type="button"
                              disabled={isRendering || renderStarting}
                              onClick={() => void startRender({ partNumber: card.partNumber })}
                              title={`Re-renderizar solo la Parte ${card.partNumber}`}
                              className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] disabled:opacity-40 border border-white/[0.1] text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {card.isPartActivelyRendering ||
                              (renderStarting && renderRequestedPart === card.partNumber) ? (
                                <Loader2 className="w-3 h-3 text-sky-400 shrink-0 animate-spin" />
                              ) : (
                                <RefreshCw className="w-3 h-3 text-sky-400 shrink-0" />
                              )}
                              <span>Re-render P{card.partNumber}</span>
                            </button>
                          </div>
                        </div>

                        {card.isPartActivelyRendering && card.partProgress && (
                          <div className="rounded-xl bg-white/[0.04] border border-sky-400/30 p-2.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="text-sky-100 truncate">
                                {card.partProgress.message}
                              </span>
                              <span className="font-mono font-bold text-sky-300 tabular-nums shrink-0">
                                {card.partProgress.progressPct}%
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                              <div
                                style={{
                                  width: `${Math.min(100, Math.max(2, card.partProgress.progressPct))}%`,
                                }}
                                className="h-full bg-gradient-to-r from-sky-400 via-[#9146FF] to-rose-400 transition-all duration-300"
                              />
                            </div>
                          </div>
                        )}

                        {card.partProgress?.status === 'failed' && !card.isPartActivelyRendering && (
                          <div
                            role="alert"
                            className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-2.5 py-2 text-[11px] text-rose-200 flex items-start gap-1.5"
                          >
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                            <span className="break-words leading-snug">
                              {card.partProgress.error || card.partProgress.message}
                            </span>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <button
                            type="button"
                            disabled={isSharing || card.isPartActivelyRendering || !rendered}
                            onClick={() => void handleSharePart(card)}
                            className="sm:col-span-6 min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                          >
                            {isSharing || card.isPartActivelyRendering ? (
                              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                            ) : (
                              <Share2 className="w-4 h-4 shrink-0" />
                            )}
                            <span>
                              {rendered
                                ? `Compartir parte ${card.partNumber}`
                                : card.isPartActivelyRendering
                                  ? `Renderizando P${card.partNumber} (${card.partProgress?.progressPct ?? 0}%)`
                                  : card.partProgress?.status === 'failed'
                                    ? `Error en parte ${card.partNumber}`
                                    : 'Exportación pendiente'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyPartText(pKey, card.hook, card.caption, card.hashtags)
                            }
                            className={`sm:col-span-3 min-h-[44px] px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                              isCopied
                                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.1] text-zinc-200'
                            }`}
                          >
                            {isCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                            <span>{isCopied ? 'Copiado' : 'Copiar TikTok'}</span>
                          </button>

                          {rendered ? (
                            <button
                              type="button"
                              disabled={downloadingKey === pKey}
                              onClick={() =>
                                void handleVerifiedDownload(rendered.videoUrl, rendered.fileName, pKey)
                              }
                              className="sm:col-span-3 min-h-[44px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              {downloadingKey === pKey ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <Download className="w-4 h-4" />
                              )}
                              <span>MP4</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setMobileStep('edit')}
                              className="sm:col-span-3 min-h-[44px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-zinc-200 text-xs font-semibold cursor-pointer"
                            >
                              Editar
                            </button>
                          )}
                        </div>

                        <div className="rounded-xl bg-black/35 border border-white/[0.06] p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                              SEO TikTok · Listo para pegar
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyRawText(
                                  `${pKey}-tags`,
                                  card.hashtags.join(' '),
                                  'Hashtags copiados.'
                                )
                              }
                              className={`px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border ${
                                copiedPartKey === `${pKey}-tags`
                                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                                  : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.08] text-zinc-300'
                              }`}
                            >
                              {copiedPartKey === `${pKey}-tags` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedPartKey === `${pKey}-tags` ? 'Copiado' : 'Hashtags'}</span>
                            </button>
                          </div>

                          <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-line">
                            {card.caption}
                          </p>

                          {card.hashtags.length > 0 && (
                            <p className="text-[11px] font-medium text-sky-300/90 leading-relaxed break-words">
                              {card.hashtags.join(' ')}
                            </p>
                          )}

                          {card.pinnedComment && (
                            <div className="pt-1.5 border-t border-white/[0.06] flex items-start justify-between gap-2">
                              <p className="text-[11px] text-amber-200/90 leading-snug min-w-0">
                                <span className="font-bold text-amber-300">Lupa / Comentario fijado: </span>
                                {card.pinnedComment}
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyRawText(
                                    `${pKey}-pin`,
                                    card.pinnedComment,
                                    'Comentario fijado copiado.'
                                  )
                                }
                                className={`shrink-0 px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border ${
                                  copiedPartKey === `${pKey}-pin`
                                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                                    : 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-400/25 text-amber-200'
                                }`}
                              >
                                {copiedPartKey === `${pKey}-pin` ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{copiedPartKey === `${pKey}-pin` ? 'Copiado' : 'Copiar'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {activeProject.status === 'completed' && activeProject.outputs.masterUrl && (
                  <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={downloadingKey === 'master'}
                      onClick={() =>
                        void handleVerifiedDownload(
                          activeProject.outputs.masterUrl || '',
                          activeProject.outputs.masterFileName || 'master.mp4',
                          'master'
                        )
                      }
                      className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-4 h-4 text-emerald-400" />
                      <span>
                        Master MP4 ({((activeProject.outputs.masterSizeBytes || 0) / (1024 * 1024)).toFixed(1)} MB)
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onPlayVideo(activeProject.outputs.masterUrl || '', {
                          title: `${activeProject.title} · Estudio Pro`,
                          poster: activeProject.outputs.thumbnailUrl,
                        })
                      }
                      className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Pantalla completa</span>
                    </button>

                    {hasConnectedSmartTv && (
                      <button
                        type="button"
                        onClick={() =>
                          void castMediaUrlToPairedTv({
                            url: activeProject.outputs.masterUrl || '',
                            title: `${activeProject.title} · Estudio Pro`,
                            roomId,
                          })
                        }
                        className="min-h-[42px] px-3.5 rounded-xl bg-sky-500/18 border border-sky-400/40 text-sky-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Tv className="w-3.5 h-3.5" />
                        <span>TV</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={driveUploadingKey === 'Master'}
                      onClick={() =>
                        void handleUploadMasterToDrive(
                          activeProject.outputs.masterUrl || '',
                          activeProject.outputs.masterFileName || `${activeProject.title}.mp4`,
                          'Master'
                        )
                      }
                      className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {driveUploadingKey === 'Master' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CloudUpload className="w-3.5 h-3.5 text-sky-300" />
                      )}
                      <span>Drive</span>
                    </button>
                  </div>
                )}

                {/* Optional Selective Segment Preview & Verification (no full-movie scan) */}
                <CineStudioSelectivePreviewPanel
                  project={activeProject}
                  activePartIndex={activePartTab}
                  notify={notify}
                  onProjectUpdated={(updated) => {
                    useCineStudioStore.setState((state) => ({
                      activeProject: updated,
                      projects: state.projects.map((p) => (p.id === updated.id ? updated : p)),
                    }));
                  }}
                />

                {/* Optional Advanced Full Visual Reference Pack (strictly collapsed, never required) */}
                <details className="rounded-xl bg-[#07080D] border border-white/[0.08] p-3">
                  <summary className="text-xs font-semibold text-zinc-400 hover:text-zinc-200 cursor-pointer">
                    Herramienta avanzada opcional: paquete visual completo (mosaicos de toda la película)
                  </summary>
                  <div className="mt-3 pt-2 border-t border-white/[0.06]">
                    <CineStudioReferencePackV3Panel
                      project={activeProject}
                      notify={notify}
                      onVerifiedDownload={handleVerifiedDownload}
                      downloadingKey={downloadingKey}
                    />
                  </div>
                </details>

                <div className="pt-2 flex flex-wrap items-center gap-1.5">
                  {activeProject.outputs.originalJsonUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleVerifiedDownload(
                          activeProject.outputs.originalJsonUrl || '',
                          'original_script.json',
                          'orig-json'
                        )
                      }
                      className="min-h-8 px-2.5 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-[11px] font-semibold text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>JSON Original</span>
                    </button>
                  )}
                  {activeProject.outputs.optimizedJsonUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleVerifiedDownload(
                          activeProject.outputs.optimizedJsonUrl || '',
                          activeProject.optimizedScriptV3
                            ? 'optimized_script_v3.json'
                            : 'optimized_script_v2.json',
                          'opt-json'
                        )
                      }
                      className="min-h-8 px-2.5 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-[11px] font-semibold text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>{activeProject.optimizedScriptV3 ? 'JSON V3' : 'JSON V2'}</span>
                    </button>
                  )}
                  {activeProject.outputs.srtUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleVerifiedDownload(
                          activeProject.outputs.srtUrl || '',
                          `${activeProject.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24)}.srt`,
                          'srt'
                        )
                      }
                      className="min-h-8 px-2.5 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-[11px] font-semibold text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>.SRT</span>
                    </button>
                  )}
                  {activeProject.outputs.assUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleVerifiedDownload(
                          activeProject.outputs.assUrl || '',
                          `${activeProject.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24)}.ass`,
                          'ass'
                        )
                      }
                      className="min-h-8 px-2.5 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-[11px] font-semibold text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>.ASS</span>
                    </button>
                  )}
                </div>
              </div>

              {/* V3 Quality Gate, Post-Render QC & Repair Prompt Card */}
              <CineStudioQaAndRepairV3Panel
                project={activeProject}
                reimportingJson={reimportingJson}
                onReimportJson={reimportScriptJson}
                onCopyText={copyTextToClipboard}
                onVerifiedDownload={handleVerifiedDownload}
                notify={notify}
              />
            </div>
          </div>
        )}

      {/* STEP 3: STREAMLINED LOCAL EDITOR */}
      {activeProject &&
        activeProject.status !== 'analyzing' &&
        activeProject.scenes.length > 0 &&
        mobileStep === 'edit' && (
          <div className="space-y-4">
            <section className="rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Color</label>
                  <select
                    value={activeProject.colorGrade}
                    onChange={(e) =>
                      void patchProject({ colorGrade: e.target.value as CineStudioColorGrade })
                    }
                    className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs text-white"
                  >
                    {COLOR_GRADES.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Subtítulos</label>
                  <select
                    value={activeProject.subtitlePreset}
                    onChange={(e) =>
                      void patchProject({ subtitlePreset: e.target.value as CineStudioSubtitlePreset })
                    }
                    className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs text-white"
                  >
                    {SUBTITLE_PRESETS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Cabecera de parte</label>
                  <select
                    value={currentBannerStyle}
                    onChange={(e) =>
                      void patchProject({ partBannerStyle: e.target.value as CineStudioPartBannerStyle })
                    }
                    className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs text-white"
                  >
                    {PART_BANNER_STYLES.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Idioma</label>
                  <select
                    value={activeProject.preferLang}
                    onChange={(e) => {
                      const nextLang = e.target.value as 'ES' | 'LAT' | 'VOSE' | 'EN';
                      const nextVoice = isVoiceCompatibleWithLang(activeProject.voiceId, nextLang)
                        ? activeProject.voiceId
                        : defaultVoiceForLang(nextLang);
                      void patchProject({ preferLang: nextLang, voiceId: nextVoice });
                    }}
                    className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs text-white"
                  >
                    <option value="ES">Español (Castellano)</option>
                    <option value="LAT">Español Latino</option>
                    <option value="VOSE">VOSE</option>
                    <option value="EN">English (US / UK)</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Voz del narrador</label>
                  <select
                    value={activeProject.voiceId}
                    onChange={(e) => void patchProject({ voiceId: e.target.value })}
                    className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs text-white"
                  >
                    <optgroup label="Multilingüe (Español + English)">
                      {MULTI_VOICES.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="English (US / UK)">
                      {EN_VOICES.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Español (España / Latino)">
                      {ES_VOICES.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Partes</label>
                  <select
                    value={activeProject.partCount}
                    onChange={(e) =>
                      void patchProject({ partCount: Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 })
                    }
                    className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs font-mono text-white"
                  >
                    <option value={1}>1 Parte</option>
                    <option value={2}>2 Partes</option>
                    <option value={3}>3 Partes</option>
                    <option value={4}>4 Partes</option>
                    <option value={5}>5 Partes</option>
                    <option value={6}>6 Partes</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Encuadre vertical 9:16</label>
                  <select
                    value={activeProject.reframeMode}
                    onChange={(e) =>
                      void patchProject({ reframeMode: e.target.value as CineStudioReframeMode })
                    }
                    className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs text-white"
                  >
                    {REFRAME_MODES.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {(
                  [
                    {
                      key: 'showPartNumber',
                      label: 'Mostrar Nº de parte',
                      active: activeProject.showPartNumber !== false,
                      patch: { showPartNumber: activeProject.showPartNumber === false },
                    },
                    {
                      key: 'showMovieTitle',
                      label: 'Mostrar título',
                      active: Boolean(activeProject.showMovieTitle),
                      patch: { showMovieTitle: !activeProject.showMovieTitle },
                    },
                    {
                      key: 'showProgressBar',
                      label: 'Barra de progreso',
                      active: Boolean(activeProject.showProgressBar),
                      patch: { showProgressBar: !activeProject.showProgressBar },
                    },
                    {
                      key: 'optimizeRepeatedCamera',
                      label: 'Variar cámara repetida',
                      active: activeProject.optimizeRepeatedCamera !== false,
                      patch: {
                        optimizeRepeatedCamera: activeProject.optimizeRepeatedCamera === false,
                      },
                    },
                    {
                      key: 'combinedVideo',
                      label: 'Exportar vídeo combinado',
                      active: Boolean(activeProject.combinedVideo),
                      patch: { combinedVideo: !activeProject.combinedVideo },
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={item.active}
                    onClick={() => void patchProject(item.patch)}
                    className={`min-h-8 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                      item.active
                        ? 'bg-emerald-500/18 border-emerald-400/45 text-emerald-200'
                        : 'bg-[#07080D] border-white/[0.1] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {item.active ? '✓ ' : ''}
                    {item.label}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const q = quickCmd.trim();
                  if (!q || copilotLoading) return;
                  triggerHaptic('light');
                  void runCopilotEdit(q).then((sum) => {
                    if (sum) {
                      setQuickCmd('');
                      notify(sum);
                    }
                  });
                }}
                className="flex flex-col sm:flex-row gap-2 pt-1"
              >
                <input
                  type="text"
                  value={quickCmd}
                  onChange={(e) => setQuickCmd(e.target.value)}
                  placeholder='Orden rápida local (ej. "thriller oscuro", "16:9 1080p", "sin spoilers")...'
                  className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                />
                <button
                  type="submit"
                  disabled={copilotLoading || !quickCmd.trim()}
                  className="min-h-[42px] px-4 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] disabled:opacity-45 text-white text-xs font-bold cursor-pointer"
                >
                  {copilotLoading ? 'Aplicando…' : 'Aplicar'}
                </button>
                <button
                  type="button"
                  disabled={beatSyncLoading || isRendering}
                  onClick={() => void handleRunBeatSync()}
                  className="min-h-[42px] px-4 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  {beatSyncLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
                  <span>Beat Sync DSP</span>
                </button>
              </form>
            </section>

            {selectedScene && (
              <StudioMotionLayerEditor
                key={`${activeProject.id}:${selectedScene.id}`}
                scene={selectedScene}
                aspectRatio={activeProject.aspectRatio}
                disabled={isRendering}
                onSave={async (layers) => {
                  const current = useCineStudioStore.getState().activeProject;
                  if (
                    !current ||
                    current.id !== activeProject.id ||
                    current.status === 'rendering' ||
                    current.status === 'analyzing' ||
                    !current.scenes.some((s) => s.id === selectedScene.id)
                  ) {
                    throw new Error('El proyecto no está disponible para editar.');
                  }
                  await patchProject(
                    {
                      scenes: current.scenes.map((s) =>
                        s.id === selectedScene.id ? { ...s, motionLayers: layers } : s
                      ),
                    },
                    true
                  );
                  const response = await fetch(
                    `/api/cinestudio/projects/${encodeURIComponent(current.id)}`,
                    { cache: 'no-store' }
                  );
                  if (!response.ok) throw new Error('No se pudo confirmar el guardado.');
                  const result = (await response.json()) as {
                    project?: { scenes?: Array<{ id: string; motionLayers?: unknown }> };
                  };
                  const saved = result.project?.scenes?.find((s) => s.id === selectedScene.id);
                  if (
                    !saved ||
                    JSON.stringify(normalizeMotionLayers(saved.motionLayers)) !==
                      JSON.stringify(normalizeMotionLayers(layers))
                  ) {
                    throw new Error('El servidor no confirmó las capas.');
                  }
                }}
              />
            )}

            <section className="rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-sm sm:text-base text-white">
                  Tomas de la Parte {activePartTab + 1}
                </h3>
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {partCards.map((c) => (
                    <button
                      key={`edit-part-${c.partNumber}`}
                      type="button"
                      onClick={() => handleSelectPartTab(c.partIndex)}
                      className={`min-h-9 px-3 rounded-lg font-mono text-xs font-bold cursor-pointer ${
                        c.partIndex === activePartTab
                          ? 'bg-rose-600 text-white'
                          : 'bg-[#07080D] border border-white/[0.1] text-zinc-300'
                      }`}
                    >
                      P{c.partNumber}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(activePartCard?.scenes || []).map((sc, sIdx) => (
                  <div
                    key={sc.id}
                    className={`rounded-xl bg-[#07080D] border p-3 space-y-2.5 flex flex-col justify-between ${
                      selectedScene?.id === sc.id ? 'border-rose-500/60' : 'border-white/[0.08]'
                    }`}
                  >
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => selectScene(sc.id)}
                        className="w-full flex items-center gap-2.5 text-left cursor-pointer"
                      >
                        {sc.thumbnailDataUrl ? (
                          <img
                            src={sc.thumbnailDataUrl}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="w-16 h-11 rounded-lg object-cover shrink-0 bg-black"
                          />
                        ) : (
                          <div className="w-16 h-11 rounded-lg bg-white/[0.05] shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white truncate">
                            Toma {sIdx + 1} · @{formatSecClock(sc.sourceStartSec)}
                          </p>
                          <p className="font-mono text-[11px] text-emerald-300 tabular-nums">
                            {Math.round(computeEffectiveSceneDuration(sc, activeProject))}s
                          </p>
                        </div>
                      </button>

                      <textarea
                        key={`${sc.id}-${sc.subtitleText || ''}`}
                        rows={2}
                        defaultValue={sc.subtitleText || ''}
                        onBlur={(e) => {
                          const val = e.target.value.trim();
                          if (val !== (sc.subtitleText || '')) {
                            const nextScenes = activeProject.scenes.map((item) =>
                              item.id === sc.id
                                ? { ...item, subtitleText: val, wordTimestamps: [] }
                                : item
                            );
                            void patchProject({ scenes: nextScenes }, true);
                            notify('Subtítulo actualizado.');
                          }
                        }}
                        placeholder="Subtítulo de la toma (opcional)..."
                        className="w-full p-2 rounded-lg bg-[#0B0C13] border border-white/[0.1] text-xs text-white"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setShowRadarModalForSceneId((curr) => (curr === sc.id ? null : sc.id))
                        }
                        className="flex-1 min-h-10 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-semibold text-zinc-200 cursor-pointer"
                      >
                        Cambiar toma
                      </button>
                    </div>

                    {showRadarModalForSceneId === sc.id && (
                      <div className="pt-2 border-t border-white/[0.08] space-y-1 max-h-40 overflow-y-auto">
                        {activeProject.candidatePool.slice(0, 8).map((cand) => (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => {
                              void swapSceneCandidate(sc.id, cand.id);
                              setShowRadarModalForSceneId(null);
                              notify(`Toma cambiada a @${formatSecClock(cand.startSec)}`);
                            }}
                            className="w-full p-1.5 rounded-lg bg-[#0B0C13] hover:bg-white/[0.08] flex items-center justify-between text-xs text-zinc-200 cursor-pointer"
                          >
                            <span>@{formatSecClock(cand.startSec)}</span>
                            <span className="font-mono text-[11px] text-rose-300">
                              {Math.round(((cand.audioPeakScore + cand.motionScore) / 2) * 100)}%
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdvancedTimeline((v) => !v)}
                  className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {showAdvancedTimeline ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                  <span>{showAdvancedTimeline ? 'Ocultar timeline' : 'Timeline multipista'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMobileStep('parts')}
                  className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Ir a exportar</span>
                </button>
              </div>

              {showAdvancedTimeline && (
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
              )}
            </section>
          </div>
        )}
    </div>
  );
};
