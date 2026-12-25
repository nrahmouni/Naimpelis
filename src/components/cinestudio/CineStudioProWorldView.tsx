import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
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
  Flame,
  Image as ImageIcon,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Split,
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
  normalizeDubbingVariant,
  type CineStudioColorGrade,
  type CineStudioDubbingVariant,
  type CineStudioExportProfile,
  type CineStudioMusicMood,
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
import { StudioTranscriberStatusCard } from './StudioTranscriberStatusCard';
import { StudioSubtitleWorkbench } from './StudioSubtitleWorkbench';
import { ViralStudioWorkspace } from './ViralStudioWorkspace';
import {
  CAPTION_STUDIO_PRESETS,
  getViralEditingProfile,
  VIRAL_EDITING_PROFILES,
  type TrendingMovieOrSeriesItem,
  type ViralEditingProfileId,
  type ViralTrendRegion,
} from '../../../shared/cineStudioViralStudio';
import type { CineStudioEndingMode } from '../../../shared/cineStudioTypes';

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
  ...CAPTION_STUDIO_PRESETS.map((p) => ({
    id: p.id,
    label: `${p.name} (${p.shortTag})`,
  })),
  { id: 'bold_yellow', label: 'Amarillo Alto Contraste' },
  { id: 'neon_pop', label: 'Cian Editorial' },
  { id: 'none', label: 'Sin subtítulos' },
];

const REFRAME_MODES: Array<{ id: CineStudioReframeMode; label: string }> = [
  { id: 'letterbox_blur', label: 'Cine Panorámico + Fondo Difuminado (Recomendado TikTok)' },
  { id: 'cinematic_hybrid', label: 'Cinematic Hybrid (Espacio arriba y abajo)' },
  { id: 'letterbox_black', label: 'Original Cinema (Barras negras)' },
  { id: 'smart_pan', label: 'Smart Pan (Recorte vertical)' },
  { id: 'full_vertical', label: 'Full Vertical 9:16' },
];

const PART_BANNER_STYLES: Array<{ id: CineStudioPartBannerStyle; label: string }> = [
  { id: 'floating_pill', label: 'Etiqueta Limpia PARTE X/Y' },
  { id: 'top_bar_part_badge', label: 'Cabecera Discreta Superior' },
  { id: 'white_pov_header', label: 'Barra Clara Superior' },
  { id: 'none', label: 'Sin cabecera (Limpio)' },
];

const DUBBING_VARIANTS: Array<{ id: CineStudioDubbingVariant; label: string }> = [
  { id: 'es-ES', label: 'Español (España / Castellano)' },
  { id: 'es-LAT', label: 'Español (Latinoamérica)' },
  { id: 'en-US', label: 'English (US)' },
  { id: 'en-GB', label: 'English (UK)' },
];

const MUSIC_MOODS: Array<{ id: CineStudioMusicMood; label: string }> = [
  { id: 'none', label: 'Sin música de fondo' },
  { id: 'epic_tension', label: 'Tensión Épica' },
  { id: 'dark_thriller', label: 'Thriller Oscuro' },
  { id: 'emotional_drama', label: 'Drama Emocional' },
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
  const s = Number.isFinite(sec) ? Math.max(0, Math.round(sec)) : 0;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function formatCaptionSourceLabel(src: string): string {
  switch (src) {
    case 'whisper_http':
      return 'Whisper HTTP';
    case 'whisper_cpp':
      return 'Whisper.cpp';
    case 'ffmpeg_whisper':
      return 'FFmpeg Whisper';
    case 'srt_aligned':
      return 'SRT + voz';
    case 'audio_onset_fallback':
      return 'Auto-audio';
    case 'tts_word_boundary':
      return 'TTS';
    default:
      return src;
  }
}

function findRenderedViralClipOutput<T extends { id: string; rank: number }>(
  outputs: T[] | undefined,
  clip: { id: string; rank: number }
): T | undefined {
  if (!outputs || outputs.length === 0) return undefined;
  return outputs.find((o) => o.id === clip.id) ?? outputs.find((o) => o.rank === clip.rank);
}

function estimateViralClipDurationSec(
  cuts: Array<{ startSec: number; endSec: number }>,
  playbackRate: number | undefined
): number {
  const safeRate =
    typeof playbackRate === 'number' && Number.isFinite(playbackRate) && playbackRate > 0
      ? playbackRate
      : 1.04;
  const rawTotal = cuts.reduce((sum, cut) => {
    const start = Number.isFinite(cut.startSec) ? cut.startSec : 0;
    const end = Number.isFinite(cut.endSec) ? cut.endSec : start;
    return sum + Math.max(0.5, end - start);
  }, 0);
  return Math.max(1, Math.round(rawTotal / safeRate));
}

function mapReframeToV3Framing(
  mode: CineStudioReframeMode
): 'smart_crop' | 'full_vertical' | 'cinematic_hybrid' | 'blurred_background' | 'original_cinema' {
  switch (mode) {
    case 'smart_pan':
      return 'smart_crop';
    case 'letterbox_blur':
      return 'blurred_background';
    case 'letterbox_black':
      return 'original_cinema';
    case 'full_vertical':
      return 'full_vertical';
    case 'cinematic_hybrid':
    default:
      return 'cinematic_hybrid';
  }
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
  const checkSyncTwoPoint = useCineStudioStore((s) => s.checkSyncTwoPoint);
  const clearSyncCheckResult = useCineStudioStore((s) => s.clearSyncCheckResult);
  const syncCheckLoading = useCineStudioStore((s) => s.syncCheckLoading);
  const syncCheckResult = useCineStudioStore((s) => s.syncCheckResult);
  const normalizeFraming = useCineStudioStore((s) => s.normalizeFraming);
  const normalizingFraming = useCineStudioStore((s) => s.normalizingFraming);
  const adaptVoiceAccent = useCineStudioStore((s) => s.adaptVoiceAccent);
  const adaptingVoiceAccent = useCineStudioStore((s) => s.adaptingVoiceAccent);
  const hookBRenderingPart = useCineStudioStore((s) => s.hookBRenderingPart);
  const coverExportingPart = useCineStudioStore((s) => s.coverExportingPart);
  const renderingViralClipId = useCineStudioStore((s) => s.renderingViralClipId);
  const renderPartHookB = useCineStudioStore((s) => s.renderPartHookB);
  const exportPartCoverPng = useCineStudioStore((s) => s.exportPartCoverPng);
  const renderViralClip = useCineStudioStore((s) => s.renderViralClip);
  const startRender = useCineStudioStore((s) => s.startRender);
  const cancelRender = useCineStudioStore((s) => s.cancelRender);
  const deleteProject = useCineStudioStore((s) => s.deleteProject);

  const isDriveConnected = useDriveStore((s) => s.isConnected);
  const connectDrive = useDriveStore((s) => s.connectDrive);
  const uploadUrlToDrive = useDriveStore((s) => s.uploadUrlToDrive);

  const [mobileStep, setMobileStep] = useState<'create' | 'pack' | 'import' | 'parts' | 'edit'>('create');
  const [step4ExportTab, setStep4ExportTab] = useState<'parts' | 'viral_clips'>('parts');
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
  const [newDubbingVariant, setNewDubbingVariant] = useState<CineStudioDubbingVariant>('es-ES');
  const [newMusicMood, setNewMusicMood] = useState<CineStudioMusicMood>('none');
  const [newAvoidHardsubs, setNewAvoidHardsubs] = useState<boolean>(true);
  const [studioViewMode, setStudioViewMode] = useState<'wizard' | 'viral_studio'>('wizard');
  const [trendRegion, setTrendRegion] = useState<ViralTrendRegion>('ES');
  const [editingProfileId, setEditingProfileId] = useState<ViralEditingProfileId>('viral_fast');
  const [endingMode, setEndingMode] = useState<CineStudioEndingMode>('cliffhanger_cut');
  const [includeRecapParts, setIncludeRecapParts] = useState<boolean>(true);
  const [includeViralClips, setIncludeViralClips] = useState<boolean>(true);
  const [viralClipCount, setViralClipCount] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [viralClipDurationSec, setViralClipDurationSec] = useState<25 | 35 | 45>(35);
  const [includeViralContextInPack, setIncludeViralContextInPack] = useState<boolean>(true);
  const [exportProfile, setExportProfile] = useState<CineStudioExportProfile>('viral_growth_55s');
  const [includeHookB, setIncludeHookB] = useState<boolean>(true);
  const [hideMovieTitleInSeo, setHideMovieTitleInSeo] = useState<boolean>(true);
  const [newPartCount, setNewPartCount] = useState<1 | 2 | 3 | 4 | 5 | 6>(3);
  const [newDurationMin, setNewDurationMin] = useState<1 | 2 | 3 | 4 | 5 | 6 | 10>(4);
  const [newSpoilerFree, setNewSpoilerFree] = useState(true);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(defaultVoiceForLang('ES', 'es-ES'));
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
  const [newSyncConfidence, setNewSyncConfidence] = useState<number | undefined>(undefined);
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
  const manualSrtMovieKeyRef = useRef<string | null>(null);
  const subFetchSeqRef = useRef<number>(0);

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
      useCineStudioStore.getState().cleanup();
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
      const hasScenes = activeProject.scenes.length > 0;
      const hasViralClips = (activeProject.viralClips?.length ?? 0) > 0;
      const firstViralUrl = activeProject.outputs.viralClips?.find((vc) => Boolean(vc.videoUrl))?.videoUrl || null;
      if (!hasScenes && hasViralClips) {
        setStep4ExportTab('viral_clips');
        setActiveRenderedPartUrl(firstViralUrl);
        setMonitorMode(firstViralUrl ? 'rendered' : 'storyboard');
      } else {
        setStep4ExportTab('parts');
        setActiveRenderedPartUrl(activeProject.outputs.parts[0]?.videoUrl || null);
        setMonitorMode(
          activeProject.status === 'completed' && activeProject.outputs.parts[0]?.videoUrl
            ? 'rendered'
            : 'storyboard'
        );
      }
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

  const MAX_STUDIO_SRT_BYTES = 2 * 1024 * 1024;

  const loadSubtitleFile = async (file: File | undefined) => {
    if (!file || !storyMovieKey) return;
    if (file.size > MAX_STUDIO_SRT_BYTES) {
      notify('Archivo demasiado grande. Máximo 2 MB.');
      return;
    }
    try {
      const value = await file.text();
      if (value.length > MAX_STUDIO_SRT_BYTES) {
        notify('Archivo demasiado grande. Máximo 2 MB.');
        return;
      }
      subAutoLoadAbortRef.current?.abort();
      manualSrtMovieKeyRef.current = storyMovieKey;
      setSubtitleFile({ movieKey: storyMovieKey, content: value, name: file.name });
      setSubAutoLoadedLabel(null);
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
    const mySeq = ++subFetchSeqRef.current;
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
      if (ctrl.signal.aborted || mySeq !== subFetchSeqRef.current) return;
      if (!res.ok) {
        setSubSearchStatus('error');
        return;
      }
      const json = (await res.json()) as { tracks?: unknown };
      if (ctrl.signal.aborted || mySeq !== subFetchSeqRef.current) return;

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

      // Automatically load the best available .SRT into Studio Pro in the background
      // unless the user already uploaded a manual .SRT for this movie.
      if (parsed.length > 0 && manualSrtMovieKeyRef.current !== targetMovieKey) {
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
          if (
            autoCtrl.signal.aborted ||
            mySeq !== subFetchSeqRef.current ||
            manualSrtMovieKeyRef.current === targetMovieKey
          ) {
            break;
          }
          try {
            const subRes = await fetch(cand.url, { signal: autoCtrl.signal });
            if (autoCtrl.signal.aborted || mySeq !== subFetchSeqRef.current || !subRes.ok) continue;
            const rawText = await subRes.text();
            if (
              autoCtrl.signal.aborted ||
              mySeq !== subFetchSeqRef.current ||
              manualSrtMovieKeyRef.current === targetMovieKey
            ) {
              break;
            }
            const srtContent = convertSubtitleToSrt(rawText);
            if (!srtContent || srtContent.length < 40 || srtContent.length > MAX_STUDIO_SRT_BYTES) {
              continue;
            }
            const autoFileName = suggestSrtFileName(
              movie.title,
              movie.year,
              cand.lang,
              isSeries ? { season: effSeason, episode: effEpisode } : undefined
            );
            setSubtitleFile((prev) =>
              (prev.movieKey === targetMovieKey && prev.content) ||
              manualSrtMovieKeyRef.current === targetMovieKey
                ? prev
                : {
                    movieKey: targetMovieKey,
                    content: srtContent,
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
      if (!ctrl.signal.aborted && mySeq === subFetchSeqRef.current) {
        setSubSearchStatus('error');
      }
    }
  };

  useEffect(() => {
    subAutoLoadAbortRef.current?.abort();
    subDownloadAbortRef.current?.abort();
    manualSrtMovieKeyRef.current = null;
    setSubBusyId(null);
    setSubAutoLoadedLabel(null);
    setPromptCopied(false);
    setLastDownloadedSubName(null);
    setNewSrtOffsetMs(0);
    setNewSrtDriftRatio(1.0);
    setNewSyncConfidence(undefined);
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
    const nextVariant = normalizeDubbingVariant(undefined, nextLang);
    setNewDubbingVariant(nextVariant);
    if (!isVoiceCompatibleWithLang(selectedVoiceId, nextLang)) {
      setSelectedVoiceId(defaultVoiceForLang(nextLang, nextVariant));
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
            if (
              ctrl.signal.aborted ||
              manualSrtMovieKeyRef.current === storyMovieKey
            ) {
              return;
            }
            const srtContent = convertSubtitleToSrt(rawText);
            if (!srtContent || srtContent.length < 40 || srtContent.length > MAX_STUDIO_SRT_BYTES) return;
            const autoFileName = suggestSrtFileName(
              chosenMovie.title,
              chosenMovie.year,
              bestMatch.lang,
              isChosenSeries ? { season: seriesSeason, episode: seriesEpisode } : undefined
            );
            setSubtitleFile({
              movieKey: storyMovieKey,
              content: srtContent,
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
    if (exportProfile === 'viral_growth_55s' && newDurationMin <= 4) return 55;
    if (newDurationMin <= 4) return 60;
    if (newDurationMin === 5) return 75;
    if (newDurationMin === 6) return 80;
    return 90;
  }, [exportProfile, newDurationMin]);

  const handleExportProfileChange = (nextProfile: CineStudioExportProfile) => {
    setExportProfile(nextProfile);
    if (nextProfile === 'viral_growth_55s') {
      setNewPartCount(4);
      setNewDurationMin(4);
    } else if (nextProfile === 'viral_standard_75s') {
      setNewPartCount(3);
      setNewDurationMin(5);
    } else {
      setNewPartCount(3);
      setNewDurationMin(5);
    }
  };

  const chatPromptText = useMemo(() => {
    if (!chosenMovie) return '';
    return buildCineStudioV3MasterPrompt({
      title: chosenMovie.title,
      year: chosenMovie.year,
      mediaType: isChosenSeries ? 'tv' : 'movie',
      season: isChosenSeries ? seriesSeason : undefined,
      episode: isChosenSeries ? seriesEpisode : undefined,
      partCount: includeRecapParts ? newPartCount : 0,
      includeRecapParts,
      exportProfile,
      editingProfileId,
      endingMode,
      captionPreset: newSubtitlePreset,
      includeViralClips,
      viralClipCount: includeViralClips ? viralClipCount : 0,
      viralClipDurationSec,
      includeHookB: includeRecapParts ? includeHookB : false,
      hideMovieTitleInSeo,
      framing: mapReframeToV3Framing(newReframeMode),
      targetPartDurationSec,
      targetDurationMin: newDurationMin,
      lang: newPreferLang,
      dubbingVariant: newDubbingVariant,
      voiceId: selectedVoiceId,
      spoilerFree: newSpoilerFree,
      resolution: newResolution === '1080p' ? '1080x1920' : '720x1280',
      durationMs: activeProbedMeta?.durationMs,
      fps: activeProbedMeta?.fps,
      srtOffsetMs: newSrtOffsetMs,
      srtDriftRatio: newSrtDriftRatio,
      syncConfidence: newSyncConfidence,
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
    includeRecapParts,
    exportProfile,
    editingProfileId,
    endingMode,
    newSubtitlePreset,
    includeViralClips,
    viralClipCount,
    viralClipDurationSec,
    includeHookB,
    hideMovieTitleInSeo,
    newReframeMode,
    targetPartDurationSec,
    newDurationMin,
    newPreferLang,
    newDubbingVariant,
    selectedVoiceId,
    newSpoilerFree,
    newResolution,
    activeProbedMeta,
    selectedStep1SourceUrl,
    newSrtOffsetMs,
    newSrtDriftRatio,
    newSyncConfidence,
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
          dubbingVariant: newDubbingVariant,
          voiceId: selectedVoiceId,
          reframeMode: newReframeMode,
          exportProfile,
          includeRecapParts,
          includeViralClips,
          viralClipCount: includeViralClips ? viralClipCount : 0,
          viralClipDurationSec,
          editingProfileId,
          endingMode,
          captionPreset: newSubtitlePreset,
          includeViralContext: includeViralContextInPack,
          viralRegion: trendRegion,
          includeHookB: includeRecapParts ? includeHookB : false,
          hideMovieTitleInSeo,
          partCount: includeRecapParts ? newPartCount : 0,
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
      setRightsConfirmed(true);
    } catch {
      notify('No se pudo leer el archivo JSON.');
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
        notify('La API del portapapeles no está disponible en este navegador. Pega el JSON en el cuadro de texto.');
        return;
      }
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        notify('El portapapeles está vacío.');
        return;
      }
      setExternalScriptJson(text.trim());
      setRightsConfirmed(true);
      triggerHaptic('light');
      notify('Guion JSON pegado desde el portapapeles.');
    } catch {
      notify('No se pudo acceder al portapapeles. Pega el texto con Ctrl+V o pulsa "Subir .json".');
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
          partCount: includeRecapParts ? newPartCount : 0,
          includeRecapParts,
          exportProfile,
          editingProfileId,
          endingMode,
          captionPreset: newSubtitlePreset,
          includeViralClips,
          viralClipCount: includeViralClips ? viralClipCount : 0,
          viralClipDurationSec,
          includeHookB: includeRecapParts ? includeHookB : false,
          hideMovieTitleInSeo,
          framing: mapReframeToV3Framing(newReframeMode),
          targetPartDurationSec,
          targetDurationMin: newDurationMin,
          lang: newPreferLang,
          dubbingVariant: newDubbingVariant,
          voiceId: selectedVoiceId,
          spoilerFree: newSpoilerFree,
          resolution: newResolution === '1080p' ? '1080x1920' : '720x1280',
          durationMs: activeProbedMeta?.durationMs,
          fps: activeProbedMeta?.fps,
          srtOffsetMs: newSrtOffsetMs,
          srtDriftRatio: newSrtDriftRatio,
          syncConfidence: newSyncConfidence,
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

      const loadedInStudio = srtContent.length <= MAX_STUDIO_SRT_BYTES;
      if (loadedInStudio) {
        manualSrtMovieKeyRef.current = storyMovieKey;
        setSubtitleFile({ movieKey: storyMovieKey, content: srtContent, name: fileName });
      }

      if (options.copyPrompt) {
        await handleCopyChatPrompt(fileName);
        notify(
          loadedInStudio
            ? `Descargado ${fileName}, cargado en Studio y prompt copiado.`
            : `Descargado ${fileName} y prompt copiado (supera 2 MB para precarga interna).`
        );
      } else if (options.saveFile) {
        notify(
          loadedInStudio
            ? `Descargado ${fileName} y cargado para el montaje.`
            : `Descargado ${fileName} listo para adjuntar al chat (supera 2 MB para precarga interna).`
        );
      } else {
        notify(
          loadedInStudio
            ? `Subtítulo ${fileName} cargado para el montaje.`
            : 'Este subtítulo supera los 2 MB para precarga interna; puedes descargarlo para el chat.'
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
        dubbingVariant: newDubbingVariant,
        avoidHardsubs: newAvoidHardsubs,
        musicMood: newMusicMood,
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
        syncConfidence: newSyncConfidence,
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
        showProgressBar: exportProfile !== 'classic',
        exportProfile,
        endingMode,
        hideMovieTitleInSeo,
        sfxEnabled: false,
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
          syncConfidence: newSyncConfidence,
          reframeMode: newReframeMode,
          subtitlePreset: newSubtitlePreset,
          voiceId: selectedVoiceId,
          dubbingVariant: newDubbingVariant,
          avoidHardsubs: newAvoidHardsubs,
          musicMood: newMusicMood,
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
      dubbingVariant: newDubbingVariant,
      avoidHardsubs: newAvoidHardsubs,
      musicMood: newMusicMood,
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
      syncConfidence: newSyncConfidence,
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
      showProgressBar: exportProfile !== 'classic',
      exportProfile,
      endingMode,
      hideMovieTitleInSeo,
      sfxEnabled: false,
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
      const partMetaItem = activeProject.partMeta?.find((pm) => pm.partNumber === p + 1);
      const hook =
        renderedPart?.tiktokHook ||
        copyItem?.tiktokHook ||
        partMetaItem?.hookTitle ||
        `${activeProject.title} · Parte ${p + 1}/${totalParts}`;
      const hookBTitle =
        partMetaItem?.alternateHook?.hookTitle || copyItem?.hookBText || '';
      const caption =
        renderedPart?.tiktokCaption ||
        copyItem?.tiktokCaption ||
        partMetaItem?.tiktokDescription ||
        `${activeProject.title} — Parte ${p + 1} de ${totalParts}.`;
      const hashtags =
        renderedPart?.tiktokHashtags ||
        copyItem?.tiktokHashtags ||
        partMetaItem?.tiktokHashtags || ['#cine', '#peliculas', `#parte${p + 1}`];
      const pinnedComment =
        renderedPart?.pinnedSearchComment ||
        copyItem?.pinnedSearchComment ||
        partMetaItem?.tiktokPinnedComment ||
        '';
      const revealComment =
        renderedPart?.revealComment ||
        copyItem?.revealComment ||
        partMetaItem?.tiktokRevealComment ||
        '';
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
        hookBTitle,
        alternateHook: partMetaItem?.alternateHook,
        caption,
        hashtags,
        pinnedComment,
        revealComment,
      };
    });
  }, [activeProject, hasUnrenderedChanges]);

  const renderedViralClipsCount = useMemo(() => {
    if (!activeProject?.outputs?.viralClips) return 0;
    return activeProject.outputs.viralClips.filter((vc) => Boolean(vc.videoUrl)).length;
  }, [activeProject?.outputs?.viralClips]);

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
        viewMode={studioViewMode}
        onViewMode={(mode) => {
          triggerHaptic('light');
          setStudioViewMode(mode);
        }}
        onStep={(step) => {
          triggerHaptic('light');
          setStudioViewMode('wizard');
          setMobileStep(step);
        }}
        onProject={(id) => {
          void selectProject(id);
          setStudioViewMode('wizard');
          setMobileStep('parts');
        }}
        onDelete={(id) => void deleteProject(id)}
        dirty={hasUnrenderedChanges}
      />

      {studioViewMode === 'viral_studio' && (
        <ViralStudioWorkspace
          activeProject={activeProject}
          selectedEditingProfileId={editingProfileId}
          selectedCaptionPreset={newSubtitlePreset}
          selectedReframeMode={newReframeMode}
          selectedResolution={newResolution}
          selectedMusicMood={newMusicMood}
          selectedEndingMode={endingMode}
          hideMovieTitleInSeo={hideMovieTitleInSeo}
          trendRegion={trendRegion}
          onChangeTrendRegion={setTrendRegion}
          onApplyEditingProfile={(profileId) => {
            const prof = getViralEditingProfile(profileId);
            setEditingProfileId(profileId);
            setEndingMode(prof.recommendedEndingMode);
            setNewSubtitlePreset(prof.recommendedCaptionPreset);
            setNewDurationMin(prof.targetPartDurationSec <= 55 ? 4 : prof.targetPartDurationSec === 75 ? 5 : 10);
            handleExportProfileChange(
              prof.targetPartDurationSec <= 55
                ? 'viral_growth_55s'
                : profileId === 'documentary'
                  ? 'classic'
                  : 'viral_standard_75s'
            );
          }}
          onApplyCaptionPreset={(preset) => setNewSubtitlePreset(preset)}
          onApplyMusicMood={(mood) => setNewMusicMood(mood)}
          onSelectTrendingMovie={(item: TrendingMovieOrSeriesItem) => {
            setSearchMediaKind(item.mediaType);
            setMovieQuery(item.title);
            setStudioViewMode('wizard');
            setMobileStep('create');
            void runCatalogSearch(item.title, item.mediaType);
            notify(`Buscando "${item.title}" en el catálogo para preparar el Paso 1.`);
          }}
          onNotify={notify}
        />
      )}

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
        !(activeProject.viralClips && activeProject.viralClips.length > 0) &&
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
      {studioViewMode === 'wizard' &&
        (mobileStep === 'create' || mobileStep === 'pack' || mobileStep === 'import' || !activeProject) &&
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

            {!chosenMovie && !movieQuery.trim() && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-zinc-500 font-medium mr-1">Populares:</span>
                {(searchMediaKind === 'tv'
                  ? ['Breaking Bad', 'Stranger Things', 'La Casa de Papel', 'The Last of Us']
                  : ['In Time', 'Matrix', 'Dune', 'Oppenheimer', 'Interstellar', 'Batman']
                ).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setMovieQuery(tag);
                      void runCatalogSearch(tag, searchMediaKind);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-300 hover:text-white cursor-pointer transition-colors"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}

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
                      triggerHaptic('light');
                      setMobileStep('pack');
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
                  >
                    <span>Paso 2: Generar Paquete →</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setChosenMovie(null);
                      setMovieQuery('');
                    }}
                    className="min-h-[40px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-zinc-300 cursor-pointer shrink-0 transition-colors"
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
                        · Calidad:{' '}
                        <span className="text-zinc-200">{newResolution}</span>{' '}
                        · SRT:{' '}
                        <span className={currentSubName ? 'text-emerald-300 font-semibold' : 'text-amber-200'}>
                          {currentSubName ? 'Cargado' : 'Pendiente'}
                        </span>
                        {(typeof newSyncConfidence === 'number' ||
                          (matchingStep1Project?.analysis?.detectedAudioStreams?.length ?? 0) > 0) && (
                          <>
                            {typeof newSyncConfidence === 'number' && (
                              <>
                                {' '}
                                · Sync:{' '}
                                <span className="text-emerald-300 font-semibold">
                                  {Math.round(newSyncConfidence * 100)}%
                                </span>
                              </>
                            )}
                            {(matchingStep1Project?.analysis?.detectedAudioStreams?.length ?? 0) > 0 && (
                              <>
                                {' '}
                                ·{' '}
                                <span className="text-zinc-300">
                                  {matchingStep1Project?.analysis?.detectedAudioStreams.length} pistas audio
                                </span>
                              </>
                            )}
                          </>
                        )}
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

                  {!probingLightweightMeta &&
                    activeProbedMeta &&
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

              {/* PLAN DE CONTENIDO TIKTOK UNIFICADO (Resumen por partes + Clips virales) */}
              <div className="rounded-2xl bg-[#0E1018] border border-white/[0.09] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-white">Plan de contenido TikTok</h4>
                    <p className="text-xs text-zinc-400">
                      Elige si quieres resumen por partes, clips virales sueltos o ambos. Todo se configura aquí una sola vez.
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-emerald-300 tabular-nums">
                    {(includeRecapParts ? newPartCount : 0) + (includeViralClips ? viralClipCount : 0)} vídeos 9:16
                  </span>
                </div>

                {/* Mode selector */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'both', label: 'Pack Viral', sub: '3 partes + 3 clips' },
                      { id: 'clips_only', label: 'Solo clips', sub: 'Top 3 escenas' },
                      { id: 'recap_only', label: 'Solo resumen', sub: 'Historia por partes' },
                      { id: 'express', label: 'Express 1+1', sub: '1 parte + 1 clip' },
                    ] as const
                  ).map((mode) => {
                    const active =
                      (mode.id === 'express' &&
                        includeRecapParts &&
                        includeViralClips &&
                        newPartCount === 1 &&
                        viralClipCount === 1) ||
                      (mode.id === 'both' &&
                        includeRecapParts &&
                        includeViralClips &&
                        !(newPartCount === 1 && viralClipCount === 1)) ||
                      (mode.id === 'recap_only' && includeRecapParts && !includeViralClips) ||
                      (mode.id === 'clips_only' && !includeRecapParts && includeViralClips);
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          if (mode.id === 'both') {
                            setIncludeRecapParts(true);
                            setIncludeViralClips(true);
                            if (newPartCount === 1) setNewPartCount(3);
                            if (viralClipCount === 1) setViralClipCount(3);
                            setNewReframeMode('cinematic_hybrid');
                          } else if (mode.id === 'express') {
                            setIncludeRecapParts(true);
                            setIncludeViralClips(true);
                            setNewPartCount(1);
                            setViralClipCount(1);
                            setNewReframeMode('cinematic_hybrid');
                          } else if (mode.id === 'recap_only') {
                            setIncludeRecapParts(true);
                            setIncludeViralClips(false);
                          } else {
                            setIncludeRecapParts(false);
                            setIncludeViralClips(true);
                            setNewReframeMode('cinematic_hybrid');
                          }
                        }}
                        className={`min-h-[52px] px-3 py-2 rounded-xl border text-left cursor-pointer transition-colors ${
                          active
                            ? 'bg-emerald-500/15 border-emerald-400/55 text-white'
                            : 'bg-[#08090F] border-white/[0.08] text-zinc-400 hover:text-white'
                        }`}
                      >
                        <span className="block text-xs font-bold">{mode.label}</span>
                        <span className="block text-[11px] opacity-75">{mode.sub}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {includeRecapParts && (
                    <div className="rounded-xl bg-[#08090F] border border-white/[0.08] p-3 grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                          Partes de resumen
                        </label>
                        <select
                          value={newPartCount}
                          onChange={(e) => setNewPartCount(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6)}
                          className="w-full min-h-[42px] px-2.5 rounded-lg bg-[#10121C] border border-white/[0.1] text-xs font-semibold text-white tabular-nums"
                        >
                          {[1, 2, 3, 4, 5, 6].map((n) => (
                            <option key={n} value={n}>
                              {n} {n === 1 ? 'parte' : 'partes'}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                          Duración / parte
                        </label>
                        <select
                          value={newDurationMin}
                          onChange={(e) => setNewDurationMin(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 | 10)}
                          className="w-full min-h-[42px] px-2.5 rounded-lg bg-[#10121C] border border-white/[0.1] text-xs font-semibold text-white tabular-nums"
                        >
                          <option value={4}>~55 s (Viral)</option>
                          <option value={5}>~75 s (Estándar)</option>
                          <option value={6}>~80 s</option>
                          <option value={10}>~90 s (Largo)</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {includeViralClips && (
                    <div className="rounded-xl bg-[#08090F] border border-white/[0.08] p-3 grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                          Clips virales cortos
                        </label>
                        <select
                          value={viralClipCount}
                          onChange={(e) => setViralClipCount(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                          className="w-full min-h-[42px] px-2.5 rounded-lg bg-[#10121C] border border-white/[0.1] text-xs font-semibold text-white tabular-nums"
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              {n} {n === 1 ? 'clip viral' : 'clips virales'}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                          Duración / clip
                        </label>
                        <select
                          value={viralClipDurationSec}
                          onChange={(e) => setViralClipDurationSec(Number(e.target.value) as 25 | 35 | 45)}
                          className="w-full min-h-[42px] px-2.5 rounded-lg bg-[#10121C] border border-white/[0.1] text-xs font-semibold text-white tabular-nums"
                        >
                          <option value={25}>~25 s (Ultra rápido)</option>
                          <option value={35}>~35 s (Óptimo)</option>
                          <option value={45}>~45 s (Escena completa)</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                {/* Essential controls: Voice + Language */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                      Idioma del contenido
                    </label>
                    <select
                      value={newPreferLang}
                      onChange={(e) =>
                        handlePreferLangChange(e.target.value as 'ES' | 'LAT' | 'VOSE' | 'EN')
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[#08090F] border border-white/[0.12] text-xs sm:text-sm font-semibold text-white"
                    >
                      <option value="ES">Español (Castellano)</option>
                      <option value="LAT">Español Latino</option>
                      <option value="VOSE">VOSE (Subtítulos ES)</option>
                      <option value="EN">English (US / UK)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                      Voz neuronal del narrador
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        value={selectedVoiceId}
                        onChange={(e) => setSelectedVoiceId(e.target.value)}
                        className="min-w-0 w-full flex-1 min-h-[44px] px-3 rounded-xl bg-[#08090F] border border-white/[0.12] text-xs sm:text-sm font-semibold text-white"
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
                        className="min-h-[44px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-50 border border-white/[0.12] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                      >
                        {voicePreviewBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Volume2 className="w-4 h-4 text-emerald-400" />
                        )}
                        <span className="hidden sm:inline">Probar</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* All fine-tuning knobs cleanly tucked inside ONE collapsible section */}
              <details className="rounded-xl bg-[#07080D] border border-white/[0.08] p-3.5">
                <summary className="text-xs font-semibold text-zinc-200 cursor-pointer flex items-center justify-between gap-2">
                  <span>
                    Ajustes Pro avanzados ({getViralEditingProfile(editingProfileId).name} ·{' '}
                    {newResolution === '1080p' ? '1080×1920' : '720×1280'} · {newTargetFps} fps)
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
                      <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                        Ritmo / Perfil viral
                      </label>
                      <select
                        value={editingProfileId}
                        onChange={(e) => {
                          const nextId = e.target.value as ViralEditingProfileId;
                          const prof = getViralEditingProfile(nextId);
                          setEditingProfileId(nextId);
                          setEndingMode(prof.recommendedEndingMode);
                          setNewSubtitlePreset(prof.recommendedCaptionPreset);
                          setExportProfile(
                            prof.targetPartDurationSec <= 55
                              ? 'viral_growth_55s'
                              : nextId === 'documentary'
                                ? 'classic'
                                : 'viral_standard_75s'
                          );
                        }}
                        className="w-full min-h-[42px] px-2.5 rounded-lg bg-[#0D0F18] border border-white/[0.1] text-xs font-semibold text-white"
                      >
                        {VIRAL_EDITING_PROFILES.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                        Cierre del vídeo
                      </label>
                      <select
                        value={endingMode}
                        onChange={(e) => setEndingMode(e.target.value as CineStudioEndingMode)}
                        className="w-full min-h-[42px] px-2.5 rounded-lg bg-[#0D0F18] border border-white/[0.1] text-xs font-semibold text-white"
                      >
                        <option value="cliffhanger_cut">Corte en tensión (Cliffhanger)</option>
                        <option value="seamless_loop">Loop continuo (Rewatch)</option>
                        <option value="fade_black">Cierre limpio (Fade)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-zinc-400 block mb-1" htmlFor="step1-dubbing-variant">
                        Variante de doblaje / acento
                      </label>
                      <select
                        id="step1-dubbing-variant"
                        value={newDubbingVariant}
                        onChange={(e) => {
                          const nextVar = e.target.value as CineStudioDubbingVariant;
                          setNewDubbingVariant(nextVar);
                          setSelectedVoiceId(defaultVoiceForLang(newPreferLang, nextVar));
                        }}
                        className="w-full min-h-[42px] px-2.5 rounded-lg bg-[#0D0F18] border border-white/[0.1] text-xs font-semibold text-white"
                      >
                        {DUBBING_VARIANTS.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-semibold text-zinc-400 block mb-1" htmlFor="step1-music-mood">
                        Música de fondo (Ducking)
                      </label>
                      <select
                        id="step1-music-mood"
                        value={newMusicMood}
                        onChange={(e) => setNewMusicMood(e.target.value as CineStudioMusicMood)}
                        className="w-full min-h-[42px] px-2.5 rounded-lg bg-[#0D0F18] border border-white/[0.1] text-xs font-semibold text-white"
                      >
                        {MUSIC_MOODS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={() => setNewAvoidHardsubs((v) => !v)}
                        aria-pressed={newAvoidHardsubs}
                        className={`w-full min-h-[42px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                          newAvoidHardsubs
                            ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                            : 'bg-[#0D0F18] border-white/[0.1] text-zinc-400'
                        }`}
                      >
                        <Subtitles className="w-4 h-4 shrink-0" />
                        <span>{newAvoidHardsubs ? 'Evitar hardsubs: Sí' : 'Evitar hardsubs: No'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      aria-pressed={hideMovieTitleInSeo}
                      onClick={() => setHideMovieTitleInSeo((v) => !v)}
                      className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                        hideMovieTitleInSeo
                          ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-100'
                          : 'bg-[#0D0F18] border-white/[0.08] text-zinc-400'
                      }`}
                    >
                      Ocultar título en SEO: {hideMovieTitleInSeo ? 'Sí' : 'No'}
                    </button>
                    {includeRecapParts && (
                      <button
                        type="button"
                        aria-pressed={includeHookB}
                        onClick={() => setIncludeHookB((v) => !v)}
                        className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                          includeHookB
                            ? 'bg-sky-500/15 border-sky-400/45 text-sky-100'
                            : 'bg-[#0D0F18] border-white/[0.08] text-zinc-400'
                        }`}
                      >
                        Gancho A/B: {includeHookB ? 'Sí' : 'No'}
                      </button>
                    )}
                    <button
                      type="button"
                      aria-pressed={includeViralContextInPack}
                      onClick={() => setIncludeViralContextInPack((v) => !v)}
                      className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                        includeViralContextInPack
                          ? 'bg-rose-500/15 border-rose-400/45 text-rose-100'
                          : 'bg-[#0D0F18] border-white/[0.08] text-zinc-400'
                      }`}
                    >
                      Datos Viral Studio: {includeViralContextInPack ? 'Sí' : 'No'}
                    </button>
                  </div>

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
                        Referencia .SRT (opcional · los clips se alinean al audio real)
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
                        syncConfidence={newSyncConfidence}
                        projectId={matchingStep1Project?.id}
                        sourceUrl={
                          selectedStep1SourceUrl ||
                          activeProbedMeta?.activeSource?.streamUrl ||
                          undefined
                        }
                        preferLang={newPreferLang}
                        onAutoCalibrateResult={(res) => {
                          setNewSyncConfidence(res.syncConfidence);
                          notify(
                            `SRT auto-calibrado (${res.srtOffsetMs >= 0 ? `+${res.srtOffsetMs}` : res.srtOffsetMs} ms · deriva ${res.srtDriftRatio.toFixed(4)} · confianza ${Math.round(res.syncConfidence * 100)}%).`
                          );
                        }}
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

          {/* STEP 2 ONLY: ONE clean Pro action flow for External AI + Direct Audio Subtitle Engine status */}
          {mobileStep === 'pack' && chosenMovie && (
            <div className="space-y-4">
              {/* Dominant single-flow card */}
              <div className="rounded-2xl bg-gradient-to-br from-emerald-950/45 via-[#0B0D14] to-[#0B0C14] border border-emerald-400/40 p-5 space-y-4 shadow-xl">
                <div className="space-y-1">
                  <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 font-bold text-[11px] uppercase tracking-wide">
                    Paso único · Máxima calidad
                  </span>
                  <h3 className="text-base sm:text-lg font-bold text-white">
                    Envía el Paquete Maestro a tu IA (ChatGPT / Claude / DeepSeek)
                  </h3>
                  <p className="text-xs text-zinc-300 max-w-2xl leading-relaxed">
                    Descarga <code className="text-emerald-300 font-mono">.MD</code> todo-en-uno y súbelo al chat (o copia el prompt directo). Tu IA te devolverá un único JSON V3 listo para pegar en el Paso 3.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={downloadingLightFormat !== null}
                    onClick={() => void handleDownloadLightweightPack('md')}
                    className="min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 border border-emerald-400/40 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-md"
                  >
                    {downloadingLightFormat === 'md' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileText className="w-4 h-4" />
                    )}
                    <span>
                      {downloadingLightFormat === 'md'
                        ? 'Generando .MD…'
                        : '1. Descargar Paquete .MD'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyChatPrompt()}
                    className={`min-h-[48px] px-4 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                      promptCopied
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        : 'bg-white/[0.08] hover:bg-white/[0.14] border-white/[0.14] text-white'
                    }`}
                  >
                    {promptCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{promptCopied ? 'Prompt copiado' : 'Copiar Prompt'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setMobileStep('import');
                    }}
                    className="min-h-[48px] px-5 rounded-xl bg-purple-600/85 hover:bg-purple-500 border border-purple-400/40 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <span>2. Ir a importar JSON →</span>
                  </button>
                </div>
              </div>

              {/* Compact plan summary + live honest audio subtitling engine card */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#07080D] border border-white/[0.08] px-4 py-3 flex items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-xs font-bold text-white tabular-nums">
                      {includeRecapParts ? `${newPartCount} partes (~${targetPartDurationSec}s)` : 'Solo clips virales'}
                      {includeViralClips ? ` + ${viralClipCount} clips (~${viralClipDurationSec}s)` : ''}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate">
                      Perfil {getViralEditingProfile(editingProfileId).name} · {newPreferLang}
                      {currentSubName ? ` · SRT activo` : ' · Sin SRT (auto-audio)'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileStep('create')}
                    className="min-h-[38px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-zinc-200 cursor-pointer shrink-0"
                  >
                    Cambiar
                  </button>
                </div>

                <StudioTranscriberStatusCard notify={notify} />
              </div>

              {/* Everything secondary neatly tucked away */}
              <details className="rounded-xl bg-[#07080D] border border-white/[0.08] p-3.5 space-y-3">
                <summary className="text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer min-h-[28px] flex items-center">
                  Más formatos, guion de cine y opciones avanzadas (.ZIP, prompt, esquema, mosaicos)
                </summary>
                <div className="mt-3 pt-3 border-t border-white/[0.06] space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={downloadingLightFormat !== null}
                      onClick={() => void handleDownloadLightweightPack('zip')}
                      className="min-h-[42px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      {downloadingLightFormat === 'zip' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileArchive className="w-4 h-4" />
                      )}
                      <span>Descargar paquete .ZIP</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowPromptPreview((v) => !v)}
                      className="min-h-[42px] px-3.5 rounded-xl border border-white/[0.1] hover:bg-white/[0.06] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{showPromptPreview ? 'Ocultar prompt' : 'Ver prompt'}</span>
                    </button>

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
                      className="min-h-[42px] px-3 rounded-xl border border-white/[0.08] hover:bg-white/[0.05] text-xs text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Prompt .md</span>
                    </button>

                    <a
                      href="/api/cinestudio/schema-v3.json?download=1"
                      download="JSON_V3_SCHEMA.json"
                      className="min-h-[42px] px-3 rounded-xl border border-white/[0.08] hover:bg-white/[0.05] text-xs text-zinc-300 inline-flex items-center gap-1.5"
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
                      className="min-h-[42px] px-3 rounded-xl border border-white/[0.08] hover:bg-white/[0.05] text-xs text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Ejemplo .json</span>
                    </button>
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
                    hideFooterActions
                    notify={notify}
                  />

                  <div className="pt-2 border-t border-white/[0.06] space-y-2">
                    <p className="text-xs text-zinc-400">
                      Motor visual avanzado (opcional): extrae mosaicos de fotogramas de la película completa si necesitas verificación visual `frame_verified`.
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
                        className="min-h-[42px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] disabled:opacity-50 text-xs font-semibold text-zinc-200 inline-flex items-center gap-2 cursor-pointer transition-colors"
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
                </div>
              </details>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setMobileStep('create')}
                  className="min-h-[46px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-zinc-300 inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span>← Volver a Película y SRT</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setMobileStep('import');
                  }}
                  className="w-full sm:w-auto min-h-[48px] px-6 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-lg"
                >
                  <span>Siguiente: Importar guion JSON →</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 3 ONLY: Import & Validate JSON V3 */}
          {mobileStep === 'import' && chosenMovie && (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#07080D] border border-white/[0.1] p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="space-y-0.5">
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <span>Guion JSON V3 de tu IA externa</span>
                      {parsedExternalScriptState.kind === 'valid' && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold">
                          ✓ Válido
                        </span>
                      )}
                    </h4>
                    <p className="text-xs text-zinc-400">
                      Pega la respuesta JSON V3 o sube el archivo .json. Los subtítulos de los clips se sincronizan con el audio real al renderizar.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePasteFromClipboard()}
                      className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/40 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors shadow-md"
                    >
                      <Copy className="w-4 h-4" />
                      <span>1-Clic: Pegar portapapeles</span>
                    </button>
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

                {parsedExternalScriptState.kind === 'valid' && (() => {
                  const pData = parsedExternalScriptState.parsed;
                  const hookBCount = pData.parts.filter((p) => Boolean(p.alternateHook)).length;
                  const viralClipCount = pData.viralClips?.length ?? 0;
                  const effectiveProfile = pData.exportProfile || exportProfile;
                  const qaErrors = (pData.v3Issues || []).filter((i) => i.severity === 'error').length;
                  const qaWarnings = (pData.v3Issues || []).filter((i) => i.severity === 'warning').length;
                  return (
                    <div className="p-4 rounded-xl bg-gradient-to-r from-emerald-950/40 via-[#0C1210] to-[#0A0E18] border border-emerald-400/40 text-xs text-emerald-100 space-y-3 shadow-lg">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-emerald-500 text-black flex items-center justify-center font-bold text-xs shrink-0">✓</span>
                          <span className="font-bold text-white text-sm">
                            Guion JSON {pData.migratedFrom ? `V${pData.migratedFrom} → V3` : `V${pData.schemaVersion}`} Válido y Verificado
                          </span>
                        </div>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">
                          Perfil: {effectiveProfile}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                        <div className="p-2.5 rounded-lg bg-black/40 border border-white/[0.08] text-center">
                          <p className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold">Partes</p>
                          <p className="text-base font-extrabold text-white mt-0.5">{pData.parts.length}</p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-black/40 border border-white/[0.08] text-center">
                          <p className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold">Duración Total</p>
                          <p className="text-base font-extrabold text-emerald-300 font-mono mt-0.5">~{formatSecClock(pData.estimatedDurationSec)}</p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-black/40 border border-white/[0.08] text-center">
                          <p className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold">Clips Virales</p>
                          <p className="text-base font-extrabold text-amber-300 mt-0.5">{viralClipCount}</p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-black/40 border border-white/[0.08] text-center">
                          <p className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold">Gancho A/B</p>
                          <p className="text-base font-extrabold text-sky-300 mt-0.5">{hookBCount}</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 pt-1 border-t border-white/[0.06]">
                        <span>{pData.narratorCount} narraciones · {pData.clipCount} clips de película</span>
                        <span>Planos verificados: <strong className="text-emerald-300">{pData.verifiedShotsCount ?? 0}</strong></span>
                      </div>

                      {(qaErrors > 0 || qaWarnings > 0) && (
                        <p className="text-xs text-amber-200 tabular-nums">
                          QA V3: {qaErrors} {qaErrors === 1 ? 'error' : 'errores'} · {qaWarnings}{' '}
                          {qaWarnings === 1 ? 'aviso' : 'avisos'}
                        </p>
                      )}
                      {pData.warnings.length > 0 && (
                        <p className="text-xs text-amber-200 pt-0.5">
                          {pData.warnings[0]}
                        </p>
                      )}
                    </div>
                  );
                })()}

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

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setMobileStep('pack')}
                  className="min-h-[48px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-zinc-300 inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span>← Volver al Paquete / Prompt</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCreateStudioProject()}
                  disabled={
                    analyzing ||
                    !chosenMovie ||
                    !rightsConfirmed ||
                    parsedExternalScriptState.kind === 'error'
                  }
                  className="min-h-[50px] px-7 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-sm font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer transition-all shadow-lg hover:scale-[1.01]"
                >
                  {analyzing ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Zap className="w-5 h-5 fill-white" />
                  )}
                  <span>
                    {analyzing
                      ? 'Preparando montaje…'
                      : parsedExternalScriptState.kind === 'valid'
                        ? `🚀 Importar y Pasar a Renderizar (${parsedExternalScriptState.parsed.parts.length} partes${parsedExternalScriptState.parsed.viralClips?.length ? ` + ${parsedExternalScriptState.parsed.viralClips.length} clips virales` : ''})`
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
        (activeProject.scenes.length > 0 || (activeProject.viralClips?.length ?? 0) > 0) &&
        mobileStep === 'parts' && (
          <div className="rtv-studio-edit-grid grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="rtv-studio-preview lg:col-span-5 rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-3.5 space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setMobileStep('import');
                      }}
                      title="Volver a importar o ajustar el guion JSON"
                      className="min-h-[28px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[11px] font-semibold text-zinc-300 shrink-0 cursor-pointer transition-colors"
                    >
                      ← Guion
                    </button>
                    <span className="text-xs font-bold text-white truncate">
                      Vista previa 9:16 · {activeProject.title}
                    </span>
                  </div>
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
                    const isCurrent = step4ExportTab === 'parts' && c.partIndex === activePartTab;
                    return (
                      <button
                        key={`tab-part-${c.partNumber}`}
                        type="button"
                        aria-pressed={isCurrent}
                        onClick={() => {
                          setStep4ExportTab('parts');
                          handleSelectPartTab(c.partIndex);
                        }}
                        className={`min-h-10 px-3 rounded-lg font-mono text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          isCurrent
                            ? 'bg-rose-600 text-white shadow'
                            : 'bg-[#07080D] border border-white/[0.1] text-zinc-300 hover:text-white'
                        }`}
                      >
                        Parte {c.partNumber} ({formatSecClock(c.renderedPart?.durationSec || c.estimatedSec)})
                      </button>
                    );
                  })}
                  {activeProject.viralClips && activeProject.viralClips.length > 0 && (
                    <>
                      <span className="text-zinc-600 px-1 font-mono text-xs select-none" aria-hidden="true">|</span>
                      {activeProject.viralClips.map((clip) => {
                        const vcOut = findRenderedViralClipOutput(
                          activeProject.outputs.viralClips,
                          clip
                        );
                        const isCurrent =
                          step4ExportTab === 'viral_clips' &&
                          Boolean(vcOut?.videoUrl) &&
                          activeRenderedPartUrl === vcOut?.videoUrl;
                        const estSec = estimateViralClipDurationSec(
                          clip.cuts,
                          activeProject.clipPlaybackRate
                        );
                        return (
                          <button
                            key={`tab-clip-${clip.id}`}
                            type="button"
                            aria-pressed={isCurrent}
                            onClick={() => {
                              setStep4ExportTab('viral_clips');
                              if (vcOut?.videoUrl) {
                                setActiveRenderedPartUrl(vcOut.videoUrl);
                                setMonitorMode('rendered');
                              }
                            }}
                            className={`min-h-10 px-3 rounded-lg font-mono text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                              isCurrent
                                ? 'bg-amber-600 text-white shadow-md'
                                : 'bg-[#07080D] border border-amber-500/35 text-amber-300 hover:text-white hover:border-amber-400'
                            }`}
                          >
                            <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>Clip #{clip.rank}</span>
                            {vcOut ? (
                              <span className="text-[10px] text-emerald-300 font-normal">
                                ({formatSecClock(vcOut.durationSec)})
                              </span>
                            ) : (
                              <span className="text-[10px] opacity-70 font-normal">
                                (~{estSec}s)
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </>
                  )}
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

                {activeProject.analysis?.detectedAudioStreams &&
                  activeProject.analysis.detectedAudioStreams.length > 1 && (
                    <div className="pt-1 border-t border-white/[0.06]">
                      <label
                        className="text-[10px] font-semibold text-zinc-400 block mb-1"
                        htmlFor="step4-audio-stream"
                      >
                        Pista de audio del vídeo ({activeProject.analysis.detectedAudioStreams.length} detectadas)
                      </label>
                      <select
                        id="step4-audio-stream"
                        value={
                          activeProject.selectedAudioStreamIndex ??
                          activeProject.analysis.detectedAudioStreams[0].index
                        }
                        disabled={isRendering}
                        onChange={(e) => {
                          const idx = Number(e.target.value);
                          if (Number.isFinite(idx)) {
                            void patchProject({ selectedAudioStreamIndex: idx }, false);
                            notify(`Pista de audio #${idx} seleccionada.`);
                          }
                        }}
                        className="w-full min-h-8 px-2 rounded-lg bg-[#0B0D14] border border-white/[0.12] text-[11px] font-semibold text-zinc-100 disabled:opacity-50"
                      >
                        {activeProject.analysis.detectedAudioStreams.map((stream) => (
                          <option key={stream.index} value={stream.index}>
                            Pista #{stream.index} · {stream.lang.toUpperCase()} ({stream.codec})
                            {'title' in stream && typeof (stream as { title?: string }).title === 'string' && (stream as { title?: string }).title
                              ? ` — ${(stream as { title?: string }).title}`
                              : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                <div className="pt-1.5 border-t border-white/[0.06] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] text-zinc-400 font-mono">
                      SRT: {(activeProject.srtOffsetMs ?? 0) >= 0 ? `+${activeProject.srtOffsetMs ?? 0}` : activeProject.srtOffsetMs} ms · deriva {(activeProject.srtDriftRatio ?? 1).toFixed(4)}
                      {typeof activeProject.syncConfidence === 'number'
                        ? ` · conf ${Math.round(activeProject.syncConfidence * 100)}%`
                        : ''}
                    </span>
                    <button
                      type="button"
                      disabled={syncCheckLoading || isRendering}
                      onClick={() =>
                        void checkSyncTwoPoint().then((r) => {
                          if (!r.ok && r.error) notify(r.error);
                        })
                      }
                      className="min-h-8 px-2.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/40 text-[11px] font-bold text-sky-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {syncCheckLoading ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Play className="w-3 h-3" />
                      )}
                      <span>{syncCheckLoading ? 'Generando 2 puntos…' : 'Comprobar sync (2 puntos)'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="block text-[10px] text-zinc-500 mb-0.5" htmlFor="step4-srt-offset">
                        Offset SRT (ms)
                      </label>
                      <input
                        id="step4-srt-offset"
                        type="number"
                        step={100}
                        min={-600000}
                        max={600000}
                        value={activeProject.srtOffsetMs ?? 0}
                        disabled={isRendering}
                        onChange={(e) => {
                          const v = Math.round(Number(e.target.value) || 0);
                          void patchProject({ srtOffsetMs: v }, false);
                        }}
                        className="w-full min-h-7 px-2 rounded bg-[#0B0D14] border border-white/[0.1] text-[11px] font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-500 mb-0.5" htmlFor="step4-srt-drift">
                        Deriva FPS
                      </label>
                      <input
                        id="step4-srt-drift"
                        type="number"
                        step={0.0005}
                        min={0.94}
                        max={1.06}
                        value={activeProject.srtDriftRatio ?? 1.0}
                        disabled={isRendering}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v > 0) {
                            void patchProject({ srtDriftRatio: v }, false);
                          }
                        }}
                        className="w-full min-h-7 px-2 rounded bg-[#0B0D14] border border-white/[0.1] text-[11px] font-mono text-white"
                      />
                    </div>
                  </div>

                  {syncCheckResult && (
                    <div
                      className="rounded-lg bg-black/45 border border-sky-400/35 p-2 space-y-2"
                      data-testid="sync-check-2pt-panel"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-sky-200 uppercase">
                          Verificación audiovisual (Inicio + Final)
                        </span>
                        <button
                          type="button"
                          onClick={clearSyncCheckResult}
                          className="text-[10px] text-zinc-400 hover:text-white cursor-pointer"
                        >
                          Cerrar
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <p className="text-[10px] font-mono text-zinc-300 truncate">
                            Punto 1 ({formatSecClock(syncCheckResult.earlySec)}): {syncCheckResult.earlyLine}
                          </p>
                          <video
                            key={syncCheckResult.earlyUrl}
                            src={syncCheckResult.earlyUrl}
                            controls
                            playsInline
                            preload="metadata"
                            className="w-full rounded-lg bg-black aspect-[9/16] max-h-48 object-contain"
                          />
                        </div>
                        <div className="space-y-1">
                          <p className="text-[10px] font-mono text-zinc-300 truncate">
                            Punto 2 ({formatSecClock(syncCheckResult.lateSec)}): {syncCheckResult.lateLine}
                          </p>
                          <video
                            key={syncCheckResult.lateUrl}
                            src={syncCheckResult.lateUrl}
                            controls
                            playsInline
                            preload="metadata"
                            className="w-full rounded-lg bg-black aspect-[9/16] max-h-48 object-contain"
                          />
                        </div>
                      </div>
                    </div>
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
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      disabled={
                        (!activeProject.scenes.length && !(activeProject.viralClips?.length ?? 0)) ||
                        renderStarting
                      }
                      onClick={() =>
                        void startRender({
                          renderScope:
                            activeProject.viralClips && activeProject.viralClips.length > 0
                              ? step4ExportTab === 'viral_clips' || !activeProject.scenes.length
                                ? 'viral_clips'
                                : 'all'
                              : 'parts',
                        })
                      }
                      className={`w-full min-h-[50px] px-4 rounded-xl text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-colors disabled:opacity-50 ${
                        step4ExportTab === 'viral_clips' && activeProject.viralClips && activeProject.viralClips.length > 0
                          ? 'bg-amber-600 hover:bg-amber-500'
                          : hasUnrenderedChanges && activeProject.status === 'completed'
                            ? 'bg-amber-600 hover:bg-amber-500'
                            : 'bg-rose-600 hover:bg-rose-500'
                      }`}
                    >
                      {renderStarting ? (
                        <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                      ) : step4ExportTab === 'viral_clips' && activeProject.viralClips && activeProject.viralClips.length > 0 ? (
                        <Flame className="w-4 h-4 shrink-0 text-amber-300" />
                      ) : (
                        <RefreshCw className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {renderStarting
                          ? renderRequestedPart
                            ? `Iniciando Parte ${renderRequestedPart}…`
                            : step4ExportTab === 'viral_clips' && activeProject.viralClips?.length
                              ? `Iniciando ${activeProject.viralClips.length} clips virales…`
                              : activeProject.viralClips && activeProject.viralClips.length > 0
                                ? `Iniciando exportación (${activeProject.partCount} partes + ${activeProject.viralClips.length} clips)…`
                                : `Iniciando exportación (${activeProject.partCount} partes)…`
                          : step4ExportTab === 'viral_clips' && activeProject.viralClips && activeProject.viralClips.length > 0
                            ? `Renderizar los ${activeProject.viralClips.length} Clips Virales MP4`
                            : activeProject.status === 'failed'
                              ? activeProject.viralClips && activeProject.viralClips.length > 0
                                ? `Reintentar exportación (Partes + Clips Virales)`
                                : `Reintentar exportación (${activeProject.partCount} partes MP4)`
                              : activeProject.status === 'completed'
                                ? hasUnrenderedChanges
                                  ? activeProject.viralClips && activeProject.viralClips.length > 0
                                    ? `Re-exportar Todo (${activeProject.partCount} partes + ${activeProject.viralClips.length} clips)`
                                    : `Re-exportar ${activeProject.partCount} partes MP4`
                                  : activeProject.viralClips && activeProject.viralClips.length > 0
                                    ? `Actualizar Todo (${activeProject.partCount} partes + ${activeProject.viralClips.length} clips)`
                                    : `Actualizar ${activeProject.partCount} partes MP4`
                                : activeProject.viralClips && activeProject.viralClips.length > 0
                                  ? `Exportar Todo (${activeProject.partCount} partes + ${activeProject.viralClips.length} clips virales)`
                                  : `Exportar ${activeProject.partCount} partes MP4`}
                      </span>
                    </button>

                    {activeProject.viralClips && activeProject.viralClips.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-1.5 px-1 pt-0.5 text-[11px]">
                        {step4ExportTab === 'viral_clips' ? (
                          <button
                            type="button"
                            disabled={!activeProject.scenes.length || renderStarting || isRendering}
                            onClick={() => void startRender({ renderScope: 'all' })}
                            className="text-zinc-400 hover:text-white underline cursor-pointer"
                          >
                            Exportar Todo (Partes + Clips)
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!activeProject.scenes.length || renderStarting || isRendering}
                            onClick={() => void startRender({ renderScope: 'parts' })}
                            className="text-zinc-400 hover:text-white underline cursor-pointer"
                          >
                            Exportar solo las {activeProject.partCount} partes
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setStep4ExportTab((curr) => (curr === 'parts' ? 'viral_clips' : 'parts'))}
                          className="text-amber-400 hover:text-amber-300 font-medium inline-flex items-center gap-1 cursor-pointer ml-auto"
                        >
                          {step4ExportTab === 'parts' ? (
                            <>
                              <Flame className="w-3 h-3" />
                              <span>Ver Top 3 Clips Virales ({renderedViralClipsCount}/{activeProject.viralClips.length})</span>
                            </>
                          ) : (
                            <>
                              <Film className="w-3 h-3" />
                              <span>Ver Partes del Resumen ({activeProject.partCount})</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 space-y-3">
              <div className="rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-base text-white tabular-nums">
                      {step4ExportTab === 'parts'
                        ? `${activeProject.partCount} partes listas · 9:16`
                        : `Top ${activeProject.viralClips?.length || 0} clips virales · 9:16`}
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
                      className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-bold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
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

                {/* Accessible Step 4 Product Tabs */}
                <div
                  role="tablist"
                  aria-label="Productos exportables de CineStudio Pro"
                  className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#07080D] border border-white/[0.08]"
                >
                  <button
                    id="step4-tab-parts"
                    type="button"
                    role="tab"
                    aria-selected={step4ExportTab === 'parts'}
                    onClick={() => setStep4ExportTab('parts')}
                    className={`min-h-[40px] px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                      step4ExportTab === 'parts'
                        ? 'bg-rose-600 text-white'
                        : 'text-zinc-300 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    <Film className="w-3.5 h-3.5 shrink-0" />
                    <span className="tabular-nums">
                      Partes del Resumen ({activeProject.partCount})
                    </span>
                  </button>
                  <button
                    id="step4-tab-viral-clips"
                    type="button"
                    role="tab"
                    aria-selected={step4ExportTab === 'viral_clips'}
                    onClick={() => setStep4ExportTab('viral_clips')}
                    className={`min-h-[40px] px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                      step4ExportTab === 'viral_clips'
                        ? 'bg-amber-600 text-white shadow'
                        : activeProject.viralClips && activeProject.viralClips.length > 0
                          ? 'text-amber-300 hover:text-white hover:bg-amber-500/10 border border-amber-500/30'
                          : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    <Flame className={`w-3.5 h-3.5 shrink-0 ${activeProject.viralClips?.length ? 'text-amber-400' : ''}`} />
                    <span className="tabular-nums">
                      Top 3 Clips Virales ({activeProject.viralClips?.length ? `${renderedViralClipsCount}/${activeProject.viralClips.length}` : '0'})
                    </span>
                    {activeProject.viralClips && activeProject.viralClips.length > 0 && renderedViralClipsCount === activeProject.viralClips.length && (
                      <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" title="Todos los clips listos" />
                    )}
                  </button>
                </div>

                {step4ExportTab === 'parts' ? (
                  <div className="space-y-2.5" role="tabpanel" aria-labelledby="step4-tab-parts">
                    {activeProject.scenes.length === 0 && (activeProject.viralClips?.length ?? 0) > 0 ? (
                      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-3">
                        <p className="text-xs sm:text-sm font-semibold text-amber-100">
                          Este proyecto solo contiene {activeProject.viralClips?.length || 0} clips virales independientes (sin escenas de resumen por partes).
                        </p>
                        <button
                          type="button"
                          onClick={() => setStep4ExportTab('viral_clips')}
                          className="min-h-[40px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-bold text-white cursor-pointer transition-colors"
                        >
                          Ver y renderizar Clips Virales
                        </button>
                      </div>
                    ) : null}
                    {(activeProject.scenes.length > 0 ? partCards : []).map((card) => {
                      const pKey = `part-${card.partNumber}`;
                      const isCopied = copiedPartKey === pKey;
                      const isSharing = sharingPartKey === pKey;
                      const rendered = card.renderedPart;
                      const durationSec = rendered?.durationSec || card.estimatedSec;
                      const isHookBBusy = hookBRenderingPart === card.partNumber;
                      const isCoverBusy = coverExportingPart === card.partNumber;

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
                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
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
                                <span className="text-[11px] text-zinc-400 whitespace-nowrap tabular-nums">
                                  {card.sceneCount} tomas
                                </span>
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

                          {/* Hook A & Hook B summary */}
                          <div className="space-y-0.5 text-xs">
                            <p className="text-white font-semibold leading-snug">
                              Gancho A: {card.hook}
                            </p>
                            {card.hookBTitle && (
                              <p className="text-sky-200/90 text-[11px] leading-snug">
                                Gancho B (A/B): {card.hookBTitle}
                              </p>
                            )}
                          </div>

                          {/* Hook B fast render & PNG Cover controls */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={hookBRenderingPart !== null || isRendering}
                              onClick={() =>
                                void renderPartHookB(card.partNumber).then((res) => {
                                  if (!res.ok) {
                                    notify(res.error || 'No se pudo generar Hook B.');
                                    return;
                                  }
                                  notify(
                                    res.usedCachedTail
                                      ? 'Hook B listo en segundos (reutilizó cola en caché).'
                                      : 'Hook B generado.'
                                  );
                                })
                              }
                              className="min-h-[34px] px-2.5 rounded-lg bg-sky-500/12 hover:bg-sky-500/20 disabled:opacity-40 border border-sky-400/30 text-[11px] font-semibold text-sky-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {isHookBBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              ) : (
                                <Split className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                              )}
                              <span>
                                {isHookBBusy ? 'Generando Hook B…' : 'Renderizar Hook B (rápido)'}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={coverExportingPart !== null || isRendering}
                              onClick={() =>
                                void exportPartCoverPng(card.partNumber).then((res) => {
                                  if (!res.ok) {
                                    notify(res.error || 'No se pudo exportar la portada PNG.');
                                    return;
                                  }
                                  notify(`Portada PNG lista para Parte ${card.partNumber}.`);
                                })
                              }
                              className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] disabled:opacity-40 border border-white/[0.1] text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {isCoverBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              ) : (
                                <ImageIcon className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                              )}
                              <span>
                                {isCoverBusy ? 'Exportando PNG…' : 'Exportar portada PNG'}
                              </span>
                            </button>

                            {rendered?.hookBVideoUrl && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActivePartTab(card.partIndex);
                                    setActiveRenderedPartUrl(rendered.hookBVideoUrl || null);
                                    setMonitorMode('rendered');
                                  }}
                                  className="min-h-[34px] px-2.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-400/40 text-[11px] font-semibold text-sky-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <Play className="w-3 h-3 shrink-0" />
                                  <span>Ver B</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={downloadingKey === `${pKey}-hookb`}
                                  onClick={() =>
                                    void handleVerifiedDownload(
                                      rendered.hookBVideoUrl || '',
                                      rendered.hookBFileName || `Parte_${card.partNumber}_HookB.mp4`,
                                      `${pKey}-hookb`
                                    )
                                  }
                                  className="min-h-[34px] px-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-400/40 text-[11px] font-semibold text-emerald-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <Download className="w-3 h-3 shrink-0" />
                                  <span>MP4 Hook B</span>
                                </button>
                              </>
                            )}

                            {rendered?.coverPngUrl && (
                              <button
                                type="button"
                                disabled={downloadingKey === `${pKey}-cover`}
                                onClick={() =>
                                  void handleVerifiedDownload(
                                    rendered.coverPngUrl || '',
                                    rendered.coverPngFileName || `Portada_${card.partNumber}.png`,
                                    `${pKey}-cover`
                                  )
                                }
                                className="min-h-[34px] px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-[11px] font-semibold text-amber-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Download className="w-3 h-3 shrink-0" />
                                <span>Portada PNG</span>
                              </button>
                            )}
                          </div>

                          {rendered?.coverPngUrl && (
                            <div className="flex items-center gap-3 rounded-lg bg-black/35 border border-white/[0.06] p-2">
                              <img
                                src={rendered.coverPngUrl}
                                alt={`Portada Parte ${card.partNumber}`}
                                className="w-11 h-20 object-cover rounded border border-white/10 shrink-0 bg-black"
                              />
                              <div className="min-w-0 text-[11px] text-zinc-300 space-y-0.5">
                                <p className="font-semibold text-white truncate">
                                  {rendered.coverPngFileName || `Portada_${card.partNumber}.png`}
                                </p>
                                <p className="text-zinc-400">
                                  Miniatura vertical 9:16 con banner lista para TikTok / Reels.
                                </p>
                              </div>
                            </div>
                          )}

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

                            {card.revealComment && (
                              <div className="pt-1.5 border-t border-white/[0.06] flex items-start justify-between gap-2">
                                <p className="text-[11px] text-emerald-200/90 leading-snug min-w-0">
                                  <span className="font-bold text-emerald-300">Comentario revelación: </span>
                                  {card.revealComment}
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyRawText(
                                      `${pKey}-reveal`,
                                      card.revealComment,
                                      'Comentario revelación copiado.'
                                    )
                                  }
                                  className={`shrink-0 px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border ${
                                    copiedPartKey === `${pKey}-reveal`
                                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                                      : 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-400/25 text-emerald-200'
                                  }`}
                                >
                                  {copiedPartKey === `${pKey}-reveal` ? (
                                    <Check className="w-3 h-3" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  <span>{copiedPartKey === `${pKey}-reveal` ? 'Copiado' : 'Copiar'}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-3" role="tabpanel" aria-labelledby="step4-tab-viral-clips">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#07080D] border border-white/[0.08] p-3">
                      <p className="text-xs text-zinc-300">
                        Escenas explosivas independientes (18–45 s) con audio original, micro-gancho y subtítulos.
                      </p>
                      <button
                        type="button"
                        disabled={
                          !activeProject.viralClips?.length ||
                          renderingViralClipId !== null ||
                          isRendering
                        }
                        onClick={() =>
                          void renderViralClip('all').then((res) => {
                            if (!res.ok) {
                              notify(res.error || 'No se pudieron renderizar los clips virales.');
                              return;
                            }
                            notify(`${res.renderedCount || 3} clips virales renderizados.`);
                          })
                        }
                        className="min-h-[38px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {renderingViralClipId === 'all' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <Flame className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {renderingViralClipId === 'all'
                            ? 'Renderizando los 3 clips…'
                            : 'Renderizar los 3 clips'}
                        </span>
                      </button>
                    </div>

                    {!activeProject.viralClips || activeProject.viralClips.length === 0 ? (
                      <div className="rounded-xl bg-[#07080D] border border-white/[0.08] p-4 space-y-3">
                        <p className="text-xs text-zinc-300 leading-relaxed">
                          Este proyecto aún no contiene bloques <span className="font-mono text-white">viralClips[]</span> en su JSON V3. Genera un LightPack con «Incluir Top 3 Escenas Virales» activado e importa el JSON actualizado.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setMobileStep('import')}
                            className="min-h-[36px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-semibold text-white cursor-pointer"
                          >
                            Paso 3 · Importar JSON
                          </button>
                          <button
                            type="button"
                            onClick={() => setMobileStep('pack')}
                            className="min-h-[36px] px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-semibold text-zinc-300 cursor-pointer"
                          >
                            Paso 2 · Paquete ligero
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-amber-200 inline-flex items-center gap-1.5">
                              <Flame className="w-3.5 h-3.5 text-amber-400" />
                              <span>Top {activeProject.viralClips.length} Clips Virales Independientes</span>
                            </p>
                            <p className="text-[11px] text-zinc-400">
                              Formato 9:16 vertical con micro-ganchos de 2.5s y cortes dinámicos listos para TikTok.
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isRendering || renderStarting || renderingViralClipId !== null}
                              onClick={() => void startRender({ renderScope: 'viral_clips' })}
                              className="min-h-[36px] px-3.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer shadow transition-colors"
                            >
                              {isRendering || renderingViralClipId !== null ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <RefreshCw className="w-3.5 h-3.5" />
                              )}
                              <span>Renderizar todos los clips ({activeProject.viralClips.length})</span>
                            </button>
                          </div>
                        </div>
                        {activeProject.viralClips.map((clip) => {
                          const vcOut = findRenderedViralClipOutput(
                            activeProject.outputs.viralClips,
                            clip
                          );
                          const estSec = estimateViralClipDurationSec(
                            clip.cuts,
                            activeProject.clipPlaybackRate
                          );
                          const durationSec = vcOut?.durationSec || estSec;
                          const isClipBusy =
                            renderingViralClipId === clip.id || renderingViralClipId === 'all';
                          const descText =
                            vcOut?.tiktokDescription || clip.tiktok?.description || clip.dialogueSummary || '';
                          const tags = vcOut?.tiktokHashtags || clip.tiktok?.hashtags || [];
                          const pinText = vcOut?.pinnedComment || clip.tiktok?.pinnedComment || '';
                          const revText = vcOut?.revealComment || clip.tiktok?.revealComment || '';
                          const vcKey = `vc-${clip.id}`;

                          return (
                            <div
                              key={clip.id}
                              className="rounded-2xl border border-white/[0.08] bg-[#07080D] p-3.5 space-y-2.5"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0 space-y-0.5">
                                  <p className="font-mono text-xs font-black text-rose-400 tabular-nums">
                                    #{clip.rank} · {clip.title}
                                  </p>
                                  <p className="text-xs font-semibold text-white">
                                    Hook: {clip.hookTitle}
                                  </p>
                                  <p className="text-[11px] text-zinc-400 tabular-nums">
                                    {clip.viralAngle ? `${clip.viralAngle} · ` : ''}
                                    {clip.cuts.length} cortes · {vcOut ? '' : '~'}
                                    {formatSecClock(durationSec)}
                                    {vcOut
                                      ? ` · ${(vcOut.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                                      : ''}
                                  </p>
                                  {(vcOut?.captionSources && vcOut.captionSources.length > 0) ||
                                  (vcOut?.skippedCutsCount && vcOut.skippedCutsCount > 0) ? (
                                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                      {vcOut?.captionSources?.map((src) => (
                                        <span
                                          key={src}
                                          className="inline-flex items-center gap-1 rounded-md border border-emerald-400/25 bg-emerald-950/30 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-200"
                                        >
                                          <Subtitles className="w-3 h-3 shrink-0" />
                                          <span>{formatCaptionSourceLabel(src)}</span>
                                        </span>
                                      ))}
                                      {vcOut?.skippedCutsCount && vcOut.skippedCutsCount > 0 ? (
                                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/30 bg-amber-950/30 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                                          <AlertTriangle className="w-3 h-3 shrink-0" />
                                          <span>
                                            {vcOut.skippedCutsCount} corte(s) omitido(s)
                                          </span>
                                        </span>
                                      ) : null}
                                    </div>
                                  ) : null}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  {vcOut?.videoUrl && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveRenderedPartUrl(vcOut.videoUrl);
                                          setMonitorMode('rendered');
                                        }}
                                        className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                                      >
                                        <Play className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                        <span>Ver</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={downloadingKey === vcKey}
                                        onClick={() =>
                                          void handleVerifiedDownload(
                                            vcOut.videoUrl,
                                            vcOut.fileName,
                                            vcKey
                                          )
                                        }
                                        className="min-h-[34px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                                      >
                                        {downloadingKey === vcKey ? (
                                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                        ) : (
                                          <Download className="w-3.5 h-3.5 shrink-0" />
                                        )}
                                        <span>Descargar MP4</span>
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    disabled={renderingViralClipId !== null || isRendering}
                                    onClick={() =>
                                      void renderViralClip(clip.id).then((res) => {
                                        if (!res.ok) {
                                          notify(res.error || 'No se pudo renderizar el clip.');
                                          return;
                                        }
                                        notify(`Clip viral #${clip.rank} listo.`);
                                      })
                                    }
                                    className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] disabled:opacity-40 border border-white/[0.1] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    {isClipBusy ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-400 shrink-0" />
                                    ) : (
                                      <RefreshCw className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                    )}
                                    <span>{vcOut ? 'Re-renderizar' : 'Renderizar Clip'}</span>
                                  </button>
                                </div>
                              </div>

                              {(descText || tags.length > 0 || pinText || revText) && (
                                <div className="rounded-xl bg-black/35 border border-white/[0.06] p-2.5 space-y-1.5 text-[11px]">
                                  {descText && <p className="text-zinc-200">{descText}</p>}
                                  {tags.length > 0 && (
                                    <p className="text-sky-300/90 break-words">{tags.join(' ')}</p>
                                  )}
                                  <div className="flex flex-wrap gap-1.5 pt-1">
                                    {(descText || tags.length > 0) && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleCopyRawText(
                                            `${vcKey}-desc`,
                                            [descText, tags.join(' ')].filter(Boolean).join('\n\n'),
                                            'Descripción y hashtags copiados.'
                                          )
                                        }
                                        className="px-2 py-1 rounded-md bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Copy className="w-3 h-3" />
                                        <span>
                                          {copiedPartKey === `${vcKey}-desc`
                                            ? 'Copiado'
                                            : 'Descripción + Hashtags'}
                                        </span>
                                      </button>
                                    )}
                                    {pinText && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleCopyRawText(
                                            `${vcKey}-pin`,
                                            pinText,
                                            'Comentario fijado copiado.'
                                          )
                                        }
                                        className="px-2 py-1 rounded-md bg-amber-500/10 hover:bg-amber-500/20 border border-amber-400/25 text-amber-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Copy className="w-3 h-3" />
                                        <span>
                                          {copiedPartKey === `${vcKey}-pin`
                                            ? 'Copiado'
                                            : 'Comentario fijado'}
                                        </span>
                                      </button>
                                    )}
                                    {revText && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleCopyRawText(
                                            `${vcKey}-rev`,
                                            revText,
                                            'Comentario revelación copiado.'
                                          )
                                        }
                                        className="px-2 py-1 rounded-md bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-400/25 text-emerald-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Copy className="w-3 h-3" />
                                        <span>
                                          {copiedPartKey === `${vcKey}-rev`
                                            ? 'Copiado'
                                            : 'Comentario revelación'}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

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
                onNormalizeFraming={normalizeFraming}
                onAdaptVoiceAccent={adaptVoiceAccent}
                normalizingFraming={normalizingFraming}
                adaptingVoiceAccent={adaptingVoiceAccent}
                notify={notify}
              />
            </div>
          </div>
        )}

      {/* STEP 3: STREAMLINED LOCAL EDITOR */}
      {activeProject &&
        activeProject.status !== 'analyzing' &&
        (activeProject.scenes.length > 0 || (activeProject.viralClips?.length ?? 0) > 0) &&
        mobileStep === 'edit' && (
          <div className="space-y-4">
            {activeProject.viralClips && activeProject.viralClips.length > 0 && (
              <div className="rounded-2xl bg-gradient-to-r from-amber-500/15 via-rose-500/10 to-transparent border border-amber-500/35 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
                    <Flame className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-amber-200">
                      Top {activeProject.viralClips.length} Clips Virales Independientes incluidos en este proyecto
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Escenas independientes con gancho y audio dinámico. Puedes verlos y renderizarlos en el Paso 4.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStep4ExportTab('viral_clips');
                    setMobileStep('parts');
                  }}
                  className="min-h-[34px] px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow transition-colors ml-auto"
                >
                  <span>Ver clips en Exportación</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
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

                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Música de fondo</label>
                  <select
                    value={activeProject.musicMood}
                    onChange={(e) =>
                      void patchProject({ musicMood: e.target.value as CineStudioMusicMood })
                    }
                    className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs text-white"
                  >
                    {MUSIC_MOODS.map((m) => (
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
                      key: 'avoidHardsubs',
                      label: 'Evitar hardsubs',
                      active: activeProject.avoidHardsubs !== false,
                      patch: { avoidHardsubs: activeProject.avoidHardsubs === false },
                    },
                    {
                      key: 'combinedVideo',
                      label: 'Exportar vídeo combinado',
                      active: Boolean(activeProject.combinedVideo),
                      patch: { combinedVideo: !activeProject.combinedVideo },
                    },
                    {
                      key: 'sfxEnabled',
                      label: 'Sonidos artificiales (SFX)',
                      active: Boolean(activeProject.sfxEnabled),
                      patch: { sfxEnabled: !activeProject.sfxEnabled },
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

              <StudioSubtitleWorkbench
                project={activeProject}
                selectedScene={selectedScene}
                onPatchProject={patchProject}
                onProjectReplaced={(nextProj) => {
                  useCineStudioStore.setState((s) => ({
                    activeProject: nextProj,
                    projects: s.projects.map((p) => (p.id === nextProj.id ? nextProj : p)),
                  }));
                }}
                notify={notify}
              />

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
