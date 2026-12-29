import { mergeColabSrt } from './colabBatch';
import { ColabSubtitles } from './ColabSubtitles';
import { buildAuthHeaders } from '../../firebase';
import { DEFAULT_CINESTUDIO_CONTENT_PLAN } from '../../../shared/cineStudioViralStudio';
import { isCineStudioV3ViralIssue } from '../../../shared/cineStudioV3';
import { StudioV4Panel } from './StudioV4Panel';
import { useCineStudioV4 } from './useCineStudioV4';
import type { MusicMood } from '../../../server/services/cineStudioV4/types';
import { StudioTokenLabReview } from './StudioTokenLabReview';
import { buildSceneBrief } from '../../../shared/cineStudioTokenLabPrompt';
import { requestTokenLabScript } from './requestTokenLabScript';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileJson,
  FileText,
  Film,
  Flame,
  FolderOpen,
  Loader2,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Subtitles,
  Trash2,
  Upload,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import type { AppLanguage, CatalogMovie } from '../../types';
import {
  CINE_STUDIO_VOICES,
  defaultVoiceForLang,
  getCineStudioVoiceLabel,
  type CineStudioColorGrade,
  type CineStudioDubbingVariant,
  type CineStudioMusicMood,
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
import { triggerHaptic } from '../../utils/haptics';
import {
  convertSubtitleToSrt,
  parseExternalRecapScriptJson,
  type RemoteSubtitleTrack,
} from '../../../shared/studioChatPrompt';
import {
  buildCineStudioV3MasterPrompt,
  formatMsToTimestamp,
  resolveExternalSourceVideoUrl,
} from '../../../shared/cineStudioV3';
import { estimateSceneRenderedDurationSec } from '../../../shared/cineStudioDurationReconciler';
import { StudioSubtitleWorkbench } from './StudioSubtitleWorkbench';
import { StudioHookSoundPicker } from './StudioHookSoundPicker';
import { CineStudioLangProvider, cineStudioText } from './cineStudioLangContext';
import {
  DEFAULT_HOOK_SOUND_ID,
  type CineStudioHookSoundId,
} from '../../../shared/cineStudioHookSounds';
import './cineStudioRedesign.css';

interface CineStudioProWorldViewProps {
  lang: AppLanguage;
  roomId?: string;
  hasConnectedSmartTv?: boolean;
  onPlayVideo: (
    rawUrl: string,
    meta?: { title?: string; subtitle?: string; poster?: string }
  ) => void;
}

type StudioStep = 'movie' | 'script' | 'videos';
type ContentPresetId =
  | 'express'
  | 'pack_viral'
  | 'clips_only'
  | 'recap_only'
  | 'recap_2_parts'
  | 'recap_4_parts'
  | 'recap_5_parts'
  | 'pack_5_parts'
  | 'marathon_5x90'
  | 'creator_90_pack'
  | 'clips_5'
  | 'clips_mega_5';

interface ProbedMovieMeta {
  sourceRef?: string;
  movieKey: string;
  durationMs?: number;
  durationFormatted?: string;
  fps?: number;
  width?: number;
  height?: number;
  probedFromVideo?: boolean;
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
}

interface TranscriberStatusBrief {
  available: boolean;
  engine: string;
  modelName: string | null;
  reachable: boolean;
}

interface LocalizedLabel {
  es: string;
  en: string;
}

const PRESETS: Array<{
  id: ContentPresetId;
  label: LocalizedLabel;
  desc: LocalizedLabel;
  badge?: LocalizedLabel;
  includeRecap: boolean;
  includeClips: boolean;
  partCount: 1 | 2 | 3 | 4 | 5 | 6;
  partDurationSec: number;
  clipCount: 1 | 2 | 3 | 4 | 5;
  clipDurationSec: 40 | 45 | 55 | 60 | 75;
  exportProfile: 'viral_growth_55s' | 'viral_standard_75s' | 'classic';
}> = [
  {
    id: 'express',
    label: { es: 'Express 1+1', en: 'Express 1+1' },
    desc: { es: '1 parte (≥55s) + 1 clip (≥40s)', en: '1 part (≥55s) + 1 clip (≥40s)' },
    includeRecap: true,
    includeClips: true,
    partCount: 1,
    partDurationSec: 55,
    clipCount: 1,
    clipDurationSec: DEFAULT_CINESTUDIO_CONTENT_PLAN.viralClipDurationSec,
    exportProfile: 'viral_growth_55s',
  },
  {
    id: 'pack_viral',
    label: { es: 'Pack Viral', en: 'Viral Pack' },
    desc: { es: '3 partes (≥55s) + 3 clips (≥40s)', en: '3 parts (≥55s) + 3 clips (≥40s)' },
    includeRecap: true,
    includeClips: true,
    partCount: DEFAULT_CINESTUDIO_CONTENT_PLAN.partCount,
    partDurationSec: DEFAULT_CINESTUDIO_CONTENT_PLAN.targetPartDurationSec,
    clipCount: 3,
    clipDurationSec: DEFAULT_CINESTUDIO_CONTENT_PLAN.viralClipDurationSec,
    exportProfile: 'viral_growth_55s',
  },
  {
    id: 'clips_only',
    label: { es: 'Solo Clips', en: 'Clips Only' },
    desc: {
      es: 'Top 3 escenas virales (≥' + DEFAULT_CINESTUDIO_CONTENT_PLAN.viralClipDurationSec + 's)',
      en: 'Top 3 viral scenes (≥' + DEFAULT_CINESTUDIO_CONTENT_PLAN.viralClipDurationSec + 's)',
    },
    includeRecap: false,
    includeClips: true,
    partCount: 1,
    partDurationSec: 55,
    clipCount: 3,
    clipDurationSec: DEFAULT_CINESTUDIO_CONTENT_PLAN.viralClipDurationSec,
    exportProfile: 'viral_growth_55s',
  },
  {
    id: 'recap_only',
    label: { es: 'Solo Resumen', en: 'Recap Only' },
    desc: { es: '3 partes narradas (≥55s)', en: '3 narrated parts (≥55s)' },
    includeRecap: true,
    includeClips: false,
    partCount: 3,
    partDurationSec: 55,
    clipCount: 1,
    clipDurationSec: DEFAULT_CINESTUDIO_CONTENT_PLAN.viralClipDurationSec,
    exportProfile: 'viral_growth_55s',
  },
  {
    id: 'recap_2_parts',
    label: { es: 'Resumen 2 Partes', en: '2-Part Recap' },
    desc: { es: '2 partes narradas (≥55s c/u)', en: '2 narrated parts (≥55s each)' },
    includeRecap: true,
    includeClips: false,
    partCount: 2,
    partDurationSec: 55,
    clipCount: 1,
    clipDurationSec: DEFAULT_CINESTUDIO_CONTENT_PLAN.viralClipDurationSec,
    exportProfile: 'viral_growth_55s',
  },
  {
    id: 'recap_4_parts',
    label: { es: 'Resumen 4 Partes', en: '4-Part Recap' },
    desc: { es: '4 partes narradas (≥55s c/u)', en: '4 narrated parts (≥55s each)' },
    includeRecap: true,
    includeClips: false,
    partCount: 4,
    partDurationSec: 55,
    clipCount: 1,
    clipDurationSec: DEFAULT_CINESTUDIO_CONTENT_PLAN.viralClipDurationSec,
    exportProfile: 'viral_growth_55s',
  },
  {
    id: 'recap_5_parts',
    label: { es: 'Resumen 5 Partes', en: '5-Part Recap' },
    desc: { es: '5 partes narradas (≥55s c/u)', en: '5 narrated parts (≥55s each)' },
    badge: { es: '5×55s', en: '5×55s' },
    includeRecap: true,
    includeClips: false,
    partCount: 5,
    partDurationSec: 55,
    clipCount: 1,
    clipDurationSec: DEFAULT_CINESTUDIO_CONTENT_PLAN.viralClipDurationSec,
    exportProfile: 'viral_standard_75s',
  },
  {
    id: 'pack_5_parts',
    label: { es: 'Pack 5 Partes', en: '5-Part Pack' },
    desc: { es: '5 partes (≥55s) + 3 clips (≥40s)', en: '5 parts (≥55s) + 3 clips (≥40s)' },
    badge: { es: '5+3', en: '5+3' },
    includeRecap: true,
    includeClips: true,
    partCount: 5,
    partDurationSec: 55,
    clipCount: 3,
    clipDurationSec: 40,
    exportProfile: 'viral_growth_55s',
  },
  {
    id: 'marathon_5x90',
    label: { es: 'Resumen 5×90s Pro', en: '5×90s Pro Recap' },
    desc: { es: '5 partes largas (≥90s c/u)', en: '5 long parts (≥90s each)' },
    badge: { es: '90s · RPM', en: '90s · RPM' },
    includeRecap: true,
    includeClips: false,
    partCount: 5,
    partDurationSec: 90,
    clipCount: 1,
    clipDurationSec: 60,
    exportProfile: 'classic',
  },
  {
    id: 'creator_90_pack',
    label: { es: 'Pack 90s + Clips', en: '90s Pack + Clips' },
    desc: { es: '3 partes (≥90s) + 3 clips (>55s)', en: '3 parts (≥90s) + 3 clips (>55s)' },
    badge: { es: 'Creator', en: 'Creator' },
    includeRecap: true,
    includeClips: true,
    partCount: 3,
    partDurationSec: 90,
    clipCount: 3,
    clipDurationSec: 60,
    exportProfile: 'classic',
  },
  {
    id: 'clips_5',
    label: { es: '5 Clips', en: '5 Clips' },
    desc: { es: '5 clips virales (≥40s c/u)', en: '5 viral clips (≥40s each)' },
    includeRecap: false,
    includeClips: true,
    partCount: 1,
    partDurationSec: 55,
    clipCount: 5,
    clipDurationSec: 40,
    exportProfile: 'viral_growth_55s',
  },
  {
    id: 'clips_mega_5',
    label: { es: 'Mega Clips 5×60s', en: 'Mega Clips 5×60s' },
    desc: { es: '5 escenas virales largas (≥60s)', en: '5 long viral scenes (≥60s)' },
    badge: { es: '5 clips', en: '5 clips' },
    includeRecap: false,
    includeClips: true,
    partCount: 1,
    partDurationSec: 55,
    clipCount: 5,
    clipDurationSec: 60,
    exportProfile: 'viral_standard_75s',
  },
];

const REFRAME_OPTIONS: Array<{ id: CineStudioReframeMode; label: LocalizedLabel }> = [
  { id: 'cinematic_hybrid', label: { es: 'Cine Híbrido 9:16 (Recomendado)', en: 'Cinematic Hybrid 9:16 (Recommended)' } },
  { id: 'full_vertical', label: { es: 'Vertical Pantalla Completa', en: 'Full-Screen Vertical' } },
  { id: 'letterbox_blur', label: { es: 'Horizontal con Fondo Difuminado', en: 'Landscape with Blurred Background' } },
  { id: 'letterbox_black', label: { es: 'Horizontal con Barras Negras', en: 'Landscape with Black Bars' } },
];

const SUBTITLE_OPTIONS: Array<{ id: CineStudioSubtitlePreset; label: LocalizedLabel }> = [
  { id: 'viral_karaoke', label: { es: 'Karaoke Viral (Amarillo Pop)', en: 'Viral Karaoke (Yellow Pop)' } },
  { id: 'mrbeast_style', label: { es: 'MrBeast Bold (Mayúsculas)', en: 'MrBeast Bold (Uppercase)' } },
  { id: 'word_pop', label: { es: 'Word Pop Eléctrico', en: 'Electric Word Pop' } },
  { id: 'clean_white', label: { es: 'Blanco Limpio Cine', en: 'Clean Cinema White' } },
  { id: 'none', label: { es: 'Sin subtítulos', en: 'No subtitles' } },
];

const COLOR_OPTIONS: Array<{ id: CineStudioColorGrade; label: LocalizedLabel }> = [
  { id: 'topaz_4k_crisp', label: { es: 'Nitidez HDR 4K', en: 'HDR 4K Crisp' } },
  { id: 'none', label: { es: 'Original limpio', en: 'Clean original' } },
  { id: 'teal_orange', label: { es: 'Cine Teal & Orange', en: 'Cinema Teal & Orange' } },
  { id: 'vibrant_hdr', label: { es: 'HDR Vivo', en: 'Vibrant HDR' } },
  { id: 'dark_thriller', label: { es: 'Thriller Oscuro', en: 'Dark Thriller' } },
];

const MUSIC_OPTIONS: Array<{ id: CineStudioMusicMood; label: LocalizedLabel }> = [
  { id: 'none', label: { es: 'Sin música de fondo', en: 'No background music' } },
  { id: 'dark_tension', label: { es: 'Tensión / Suspense', en: 'Tension / Suspense' } },
  { id: 'dark_thriller', label: { es: 'Thriller Oscuro', en: 'Dark Thriller' } },
  { id: 'epic_orchestral', label: { es: 'Cine Épico', en: 'Epic Cinema' } },
  { id: 'emotional_drama', label: { es: 'Emotiva / Drama', en: 'Emotional / Drama' } },
];

function formatClock(sec: number | undefined): string {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function formatMb(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function tryAutoRepairJson(raw: string): string {
  let cleaned = raw.trim();
  // Strip markdown code fences if the AI wrapped JSON
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  // Extract outermost JSON object
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  // Replace curly quotes & trailing commas before } or ]
  cleaned = cleaned
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/,\s*([}\]])/g, '$1');
  try {
    return JSON.stringify(JSON.parse(cleaned), null, 2);
  } catch {
    return cleaned;
  }
}

export const CineStudioProWorldView: React.FC<CineStudioProWorldViewProps> = ({
  lang,
  onPlayVideo,
}) => {
  const isEn = lang === 'en';
  const t = useCallback((es: string, en: string) => cineStudioText(lang, es, en), [lang]);
  const {
    projects,
    activeProject,
    seedMovie,
    analyzing,
    renderStarting,
    renderingViralClipId,
    calibratingSrt,
    hookBRenderingPart,
    coverExportingPart,
    error: storeError,
    setSeedMovie,
    setError,
    loadProjects,
    selectProject,
    analyzeMovie,
    reimportScriptJson,
    patchProject,
    startRender,
    cancelRender,
    renderViralClip,
    autoCalibrateSrt,
    renderPartHookB,
    exportPartCoverPng,
    moveScene,
    deleteScene,
    deleteProject,
    cleanup,
  } = useCineStudioStore();

  const studioV4 = useCineStudioV4();
  const [vose, setVose] = useState(false);
  const [smartCrop, setSmartCrop] = useState(false);
  const [v4MusicMood, setV4MusicMood] = useState<MusicMood>('auto');

  // Navigation & UI state
  const [step, setStep] = useState<StudioStep>('movie');
  const [videosView, setVideosView] = useState<'auto' | 'manual' | null>(null);
  const studioRoot = useRef<HTMLDivElement>(null);
  const previousStep = useRef<StudioStep>('movie');

  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    studioRoot.current?.scrollIntoView?.({ block: 'start', behavior: 'auto' });
  }, [step]);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [showAdvancedStep1, setShowAdvancedStep1] = useState(false);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [qrModal, setQrModal] = useState<{ title: string; url: string } | null>(null);
  const [voicePreviewing, setVoicePreviewing] = useState(false);

  // Whisper live status
  const [whisperStatus, setWhisperStatus] = useState<TranscriberStatusBrief | null>(null);
  const [whisperChecking, setWhisperChecking] = useState(false);

  // Step 1: Movie, Source, SRT & Format
  const [mediaKind, setMediaKind] = useState<'movie' | 'tv'>('movie');
  const [season, setSeason] = useState(1);
  const [episode, setEpisode] = useState(1);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<CatalogMovie[]>([]);
  const [trendingHits, setTrendingHits] = useState<CatalogMovie[]>([]);
  const [chosenMovie, setChosenMovie] = useState<CatalogMovie | null>(null);

  const [presetId, setPresetId] = useState<ContentPresetId>('pack_viral');
  const [preferLang, setPreferLang] = useState<'ES' | 'LAT' | 'EN'>(() =>
    lang === 'en' ? 'EN' : 'ES'
  );
  const manualPreferLangRef = useRef(false);
  const [voiceId, setVoiceId] = useState<string>(() =>
    lang === 'en' ? defaultVoiceForLang('EN', 'en-US') : defaultVoiceForLang('ES', 'es-ES')
  );
  const [reframeMode, setReframeMode] = useState<CineStudioReframeMode>('cinematic_hybrid');
  const [subtitlePreset, setSubtitlePreset] = useState<CineStudioSubtitlePreset>('viral_karaoke');
  const [musicMood, setMusicMood] = useState<CineStudioMusicMood>('dark_tension');
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [hookSoundId, setHookSoundId] = useState<CineStudioHookSoundId>(DEFAULT_HOOK_SOUND_ID);
  const [sfxVolume, setSfxVolume] = useState<number>(0.42);
  const [resolution, setResolution] = useState<CineStudioResolution>('720p');
  const [hideMovieTitleInSeo, setHideMovieTitleInSeo] = useState(DEFAULT_CINESTUDIO_CONTENT_PLAN.hideMovieTitleInSeo);
  const [spoilerFree, setSpoilerFree] = useState(false);

  // Probed metadata & SRT
  const [probing, setProbing] = useState(false);
  const [probedMeta, setProbedMeta] = useState<ProbedMovieMeta | null>(null);
  const [sourceIndex, setSourceIndex] = useState<number>();
  const [selectedSourceUrl, setSelectedSourceUrl] = useState('');
  const [customDirectUrl, setCustomDirectUrl] = useState('');
  const [srtStatus, setSrtStatus] = useState<'idle' | 'loading' | 'ready' | 'none'>('idle');
  const [srtFile, setSrtFile] = useState<{ movieKey: string; name: string; content: string; lang?: string } | null>(
    null
  );
  const [srtOffsetMs, setSrtOffsetMs] = useState<number>(0);
  const [srtDriftRatio, setSrtDriftRatio] = useState<number>(1.0);
  const [syncConfidence, setSyncConfidence] = useState<number | undefined>(undefined);

  // Step 2: External AI Pack & JSON Import
  const [downloadingPack, setDownloadingPack] = useState<'md' | 'zip' | null>(null);
  const [scriptJson, setScriptJson] = useState('');
  const latestScript = useRef(scriptJson);
  latestScript.current = scriptJson;
  const [generatingWithAmd, setGeneratingWithAmd] = useState(false);
  const [amdScriptModel, setAmdScriptModel] = useState('auto');
  const [scriptModels,setScriptModels]=useState<{id:string;label:string}[]>([]);
  const [scriptProgress,setScriptProgress]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/cinestudio/ai/tokenlab-script/models',{headers:buildAuthHeaders(),signal:controller.signal})
      .then(r=>r.ok?r.json():null).then(data=>{if(Array.isArray(data?.models))setScriptModels(data.models)}).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  const amdRequest = useRef<AbortController | null>(null);
  const [importing, setImporting] = useState(false);

  // Step 3: Monitor Selection
  const [monitorSelection, setMonitorSelection] = useState<
    { kind: 'part'; partNumber: number } | { kind: 'clip'; clipId: string }
  >({ kind: 'part', partNumber: 1 });

  const searchAbortRef = useRef<AbortController | null>(null);
  const searchDebounceRef = useRef<number | null>(null);
  const probeAbortRef = useRef<AbortController | null>(null);
  const subAbortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const srtFileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const activePreset = useMemo(
    () => PRESETS.find((p) => p.id === presetId) || PRESETS[0],
    [presetId]
  );

  const dubbingVariant: CineStudioDubbingVariant =
    preferLang === 'LAT' ? 'es-LAT' : preferLang === 'EN' ? 'en-US' : 'es-ES';

  const movieKey = chosenMovie
    ? `${chosenMovie.tmdbId || chosenMovie.id}:${mediaKind === 'tv' ? `s${season}e${episode}` : 'm'}`
    : '';

  const currentSrt = srtFile && srtFile.movieKey === movieKey ? srtFile : null;
  const currentMeta = probedMeta && probedMeta.movieKey === movieKey ? probedMeta : null;

  const notify = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4500);
  }, []);

  const copyText = useCallback(
    async (key: string, value: string, label: string) => {
      if (!value.trim()) return;
      try {
        await navigator.clipboard.writeText(value);
        triggerHaptic('light');
        setCopiedKey(key);
        notify(label);
        window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
      } catch {
        notify(t('No se pudo copiar al portapapeles.', 'Could not copy to clipboard.'), true);
      }
    },
    [notify, t]
  );

  const fetchWhisperStatus = useCallback(async (refresh = false) => {
    setWhisperChecking(true);
    try {
      const res = await fetch(
        refresh ? '/api/cinestudio/transcriber/status?refresh=1' : '/api/cinestudio/transcriber/status',
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        available?: boolean;
        engine?: string;
        modelName?: string | null;
        httpStatus?: { reachable?: boolean };
      };
      setWhisperStatus({
        available: Boolean(data.available),
        engine: String(data.engine || 'srt'),
        modelName: data.modelName ?? null,
        reachable: Boolean(data.httpStatus?.reachable ?? data.available),
      });
    } catch {
      // ignore transient error
    } finally {
      setWhisperChecking(false);
    }
  }, []);

  // Init on mount
  useEffect(() => {
    void loadProjects();
    void fetchWhisperStatus(false);
    return () => {
      cleanup();
      searchAbortRef.current?.abort();
      probeAbortRef.current?.abort();
      subAbortRef.current?.abort();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, [loadProjects, fetchWhisperStatus, cleanup]);

  // Handle seed movie passed from catalog
  useEffect(() => {
    if (!seedMovie) return;
    setChosenMovie(seedMovie);
    setMediaKind(seedMovie.mediaType === 'tv' ? 'tv' : 'movie');
    setQuery(seedMovie.title);
    setStep('movie');
    setSeedMovie(null);
  }, [seedMovie, setSeedMovie]);

  // Sync default script language when app language changes (unless user overrode it manually)
  useEffect(() => {
    if (manualPreferLangRef.current) return;
    setPreferLang(lang === 'en' ? 'EN' : 'ES');
  }, [lang]);

  // Keep voice synced to language
  useEffect(() => {
    setVoiceId(defaultVoiceForLang(preferLang, dubbingVariant));
  }, [preferLang, dubbingVariant]);

  // Auto-probe video metadata + auto-load SRT when movie changes
  useEffect(() => {
    if (!chosenMovie || !movieKey) return;
    let cancelled = false;

    setSrtOffsetMs(0);
    setSrtDriftRatio(1);
    setSyncConfidence(undefined);
    // 1) Probe video sources & duration
    probeAbortRef.current?.abort();
    const pCtrl = new AbortController();
    probeAbortRef.current = pCtrl;
    setProbedMeta(null);
    setSourceIndex(undefined);
    setSelectedSourceUrl('');
    setProbing(true);
    void (async () => {
      try {
        const res = await fetch('/api/cinestudio/lightweight-probe', {
          method: 'POST',
          headers: studioV4.enabled
            ? buildAuthHeaders({ 'Content-Type': 'application/json', 'X-CineStudio-Version': '4' })
            : { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: chosenMovie.title,
            origTitle: chosenMovie.originalTitle,
            year: chosenMovie.year,
            tmdbId: extractSafeTmdbId(chosenMovie.tmdbId, chosenMovie.id),
            catalogId: chosenMovie.id,
            imdbId: chosenMovie.imdbId,
            releaseDate: chosenMovie.releaseDate,
            providerId: chosenMovie.providerId || chosenMovie.xtreamProviderId,
            xtreamProviderId: chosenMovie.xtreamProviderId,
            platform: chosenMovie.platform,
            mediaType: mediaKind,
            season: mediaKind === 'tv' ? season : undefined,
            episode: mediaKind === 'tv' ? episode : undefined,
            preferLang: studioV4.enabled && vose && preferLang === 'ES' ? 'VOSE' : preferLang,
            movidyUrl: chosenMovie.movidyUrl,
            gnulaUrl: chosenMovie.gnulaUrl,
            vestUrl: chosenMovie.vestUrl,
            directUrl: chosenMovie.directPlaybackUrl || undefined,
          }),
          signal: pCtrl.signal,
        });
        if (cancelled || !res.ok) return;
        const json = (await res.json().catch(() => ({}))) as { metadata?: Omit<ProbedMovieMeta, 'movieKey'> };
        if (cancelled || !json.metadata) return;
        setProbedMeta({ movieKey, ...json.metadata });
        const firstUrl =
          json.metadata.activeSource?.streamUrl ||
          json.metadata.availableSources?.[0]?.streamUrl ||
          chosenMovie.directPlaybackUrl ||
          '';
        setSelectedSourceUrl(firstUrl);
      } catch {
        // ignore abort
      } finally {
        if (!cancelled) setProbing(false);
      }
    })();

    return () => {
      cancelled = true;
      pCtrl.abort();
    };
  }, [chosenMovie, movieKey, mediaKind, season, episode, preferLang, studioV4.enabled, vose]);

  // VOSE changes the audio source, but must preserve a manually uploaded Spanish SRT.
  useEffect(() => {
    if (!chosenMovie || !movieKey) return;
    let cancelled = false;
    setSrtFile(null);
    // 2) Auto-fetch best SRT subtitle
    subAbortRef.current?.abort();
    const sCtrl = new AbortController();
    subAbortRef.current = sCtrl;
    setSrtStatus('loading');
    void (async () => {
      try {
        const qs = new URLSearchParams();
        const tmdbNum = chosenMovie.tmdbId ? String(chosenMovie.tmdbId).replace(/\D/g, '') : '';
        if (tmdbNum) qs.set('tmdbId', tmdbNum);
        if (chosenMovie.imdbId && /^tt\d{5,}$/i.test(chosenMovie.imdbId)) {
          qs.set('imdbId', chosenMovie.imdbId);
        }
        qs.set('title', chosenMovie.title.trim());
        if (chosenMovie.year) qs.set('year', String(chosenMovie.year).replace(/\D/g, '').slice(0, 4));
        qs.set('mediaType', mediaKind);
        if (mediaKind === 'tv') {
          qs.set('season', String(season));
          qs.set('episode', String(episode));
        }
        const res = await fetch(`/api/subtitles/search?${qs.toString()}`, { signal: sCtrl.signal });
        if (cancelled || !res.ok || sCtrl.signal.aborted) {
          if (!cancelled && !sCtrl.signal.aborted) setSrtStatus('none');
          return;
        }
        const data = (await res.json()) as { tracks?: RemoteSubtitleTrack[] };
        const tracks = Array.isArray(data.tracks)
          ? data.tracks.filter((t) => t && typeof t.url === 'string' && t.url.trim().length > 0)
          : [];
        if (tracks.length === 0) {
          if (!cancelled && !sCtrl.signal.aborted) setSrtStatus('none');
          return;
        }
        const order =
          preferLang === 'LAT'
            ? ['LAT', 'ES', 'EN']
            : preferLang === 'EN'
              ? ['EN', 'ES', 'LAT']
              : ['ES', 'LAT', 'EN'];
        const ranked = [...tracks].sort((a, b) => {
          const ia = order.indexOf(String(a.lang || '').toUpperCase());
          const ib = order.indexOf(String(b.lang || '').toUpperCase());
          return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        });
        for (const cand of ranked.slice(0, 3)) {
          if (cancelled) break;
          try {
            const subRes = await fetch(cand.url, { signal: sCtrl.signal });
            if (!subRes.ok) continue;
            const raw = await subRes.text();
            const converted = convertSubtitleToSrt(raw);
            if (converted && converted.includes('-->')) {
              if (!cancelled && !sCtrl.signal.aborted) {
                setSrtFile({
                  movieKey,
                  lang: cand.lang,
                  name: `${chosenMovie.title}_${cand.lang || preferLang}.srt`,
                  content: converted,
                });
                setSrtStatus('ready');
              }
              return;
            }
          } catch {
            // try next candidate
          }
        }
        if (!cancelled && !sCtrl.signal.aborted) setSrtStatus('none');
      } catch {
        if (!cancelled && !sCtrl.signal.aborted) setSrtStatus('none');
      }
    })();

    return () => {
      cancelled = true;
      sCtrl.abort();
    };
  }, [chosenMovie, movieKey, mediaKind, season, episode, preferLang]);

  // Load trending suggestions when Step 1 has no search query yet
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const endpoint =
          mediaKind === 'tv'
            ? '/api/catalog/series?provider=all&category=trending&page=1'
            : '/api/catalog/movies?provider=all&category=trending&page=1';
        const res = await fetch(endpoint);
        if (cancelled || !res.ok) return;
        const json = (await res.json()) as {
          movies?: CatalogMovie[];
          series?: CatalogMovie[];
          items?: CatalogMovie[];
          results?: CatalogMovie[];
        };
        const list = json.movies || json.series || json.items || json.results || [];
        if (!cancelled) {
          setTrendingHits(list.map((m) => ({ ...m, mediaType: mediaKind })).slice(0, 6));
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mediaKind]);

  // Catalog search
  const runSearch = useCallback(
    async (q: string, kindOverride?: 'movie' | 'tv') => {
      const trimmed = q.trim();
      const kind = kindOverride || mediaKind;
      if (trimmed.length < 2) {
        searchAbortRef.current?.abort();
        setHits([]);
        setSearching(false);
        return;
      }
      searchAbortRef.current?.abort();
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;
      setSearching(true);
      try {
        const endpoint =
          kind === 'tv'
            ? `/api/catalog/series?provider=all&category=trending&page=1&query=${encodeURIComponent(trimmed)}`
            : `/api/catalog/movies?provider=all&category=trending&page=1&query=${encodeURIComponent(trimmed)}`;
        const res = await fetch(endpoint, { signal: ctrl.signal });
        if (ctrl.signal.aborted || !res.ok) return;
        const json = (await res.json()) as {
          movies?: CatalogMovie[];
          series?: CatalogMovie[];
          items?: CatalogMovie[];
          results?: CatalogMovie[];
        };
        const list = json.movies || json.series || json.items || json.results || [];
        setHits(list.map((m) => ({ ...m, mediaType: kind })).slice(0, 8));
      } catch {
        // ignore abort
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    },
    [mediaKind]
  );

  const scheduleSearch = useCallback(
    (q: string) => {
      if (searchDebounceRef.current !== null) window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = window.setTimeout(() => {
        void runSearch(q);
      }, 320);
    },
    [runSearch]
  );

  const handleVoicePreview = async () => {
    if (voicePreviewing) return;
    setVoicePreviewing(true);
    try {
      const res = await fetch('/api/cinestudio/voice-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voiceId,
          text:
            preferLang === 'EN'
              ? 'He thought his life was real, until he woke up inside a simulation.'
              : 'Creía que su vida era real, hasta que despertó dentro de una simulación.',
        }),
      });
      if (!res.ok) {
        notify(t('No se pudo reproducir la muestra de voz.', 'Could not play the voice sample.'), true);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      const audio = new Audio(url);
      previewAudioRef.current = audio;
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch {
      notify(t('Error reproduciendo la muestra de voz.', 'Error playing the voice sample.'), true);
    } finally {
      setVoicePreviewing(false);
    }
  };

  // Live JSON validation for Step 2
  const parsedJsonState = useMemo(() => {
    const trimmed = scriptJson.trim();
    if (!trimmed) return { kind: 'empty' as const };
    try {
      const parsed = parseExternalRecapScriptJson(trimmed);
      if (!parsed || (parsed.parts.length === 0 && (parsed.viralClips?.length ?? 0) === 0)) {
        return {
          kind: 'error' as const,
          message: t(
            'El JSON no contiene partes ni clips virales válidos.',
            'The JSON does not contain valid parts or viral clips.'
          ),
        };
      }
      const durationIssues = (parsed.v3Issues ?? []).filter(
        (issue) =>
          issue.code === 'PART_DURATION_UNDER_TARGET' || issue.code === 'VIRAL_CLIP_DURATION_OUTLIER'
      );
      if (durationIssues.length) {
        return {
          kind: 'error' as const,
          message: durationIssues
            .slice(0, 3)
            .map((issue) => issue.message)
            .join(' '),
        };
      }
      return { kind: 'valid' as const, parsed };
    } catch (err) {
      return {
        kind: 'error' as const,
        message:
          err instanceof Error
            ? err.message
            : t('JSON inválido. Revisa la respuesta de tu IA.', 'Invalid JSON. Check your AI response.'),
      };
    }
  }, [scriptJson, t]);

  // Download .MD or .ZIP Pack for External AI
  const handleDownloadPack = async (format: 'md' | 'zip') => {
    if (!chosenMovie || downloadingPack) return;
    setDownloadingPack(format);
    try {
      const selectedOpt = currentMeta?.availableSources?.find(
        (s) => s.streamUrl === selectedSourceUrl
      );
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
          mediaType: mediaKind,
          season: mediaKind === 'tv' ? season : undefined,
          episode: mediaKind === 'tv' ? episode : undefined,
          lang: preferLang,
          dubbingVariant,
          voiceId,
          reframeMode,
          exportProfile: activePreset.exportProfile,
          includeRecapParts: activePreset.includeRecap,
          includeViralClips: activePreset.includeClips,
          viralClipCount: activePreset.includeClips ? activePreset.clipCount : 0,
          viralClipDurationSec: activePreset.clipDurationSec,
          editingProfileId: 'viral_fast',
          endingMode: 'cliffhanger_cut',
          captionPreset: subtitlePreset,
          includeViralContext: true,
          viralRegion: preferLang === 'EN' ? 'US' : 'ES',
          includeHookB: activePreset.includeRecap,
          hideMovieTitleInSeo,
          partCount: activePreset.includeRecap ? activePreset.partCount : 0,
          targetPartDurationSec: activePreset.partDurationSec,
          resolution: resolution === '1080p' ? '1080x1920' : '720x1280',
          spoilerFree,
          durationMs: currentMeta?.durationMs,
          fps: currentMeta?.fps,
          width: currentMeta?.width,
          height: currentMeta?.height,
          srtText: currentSrt?.content,
          srtFileName: currentSrt?.name || null,
          srtOffsetMs,
          srtDriftRatio,
          includeScreenplay: true,
          includeVisualRefs: false,
          videoId: chosenMovie.tmdbId || chosenMovie.id,
          sourceVideoUrl:
            resolveExternalSourceVideoUrl(
              customDirectUrl.trim() || selectedSourceUrl || currentMeta?.activeSource?.streamUrl || undefined,
              {
                pageUrl: selectedOpt?.pageUrl,
                sourceUrl: selectedOpt?.sourceUrl,
                movidyUrl: chosenMovie.movidyUrl,
                gnulaUrl: chosenMovie.gnulaUrl,
                vestUrl: chosenMovie.vestUrl,
                publicOrigin: typeof window !== 'undefined' ? window.location.origin : null,
              }
            ) || undefined,
          movidyUrl: chosenMovie.movidyUrl || undefined,
          gnulaUrl: chosenMovie.gnulaUrl || undefined,
          vestUrl: chosenMovie.vestUrl || undefined,
          publicBaseUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        notify(err.error || t('No se pudo generar el paquete.', 'Could not generate the pack.'), true);
        return;
      }
      const blob = await res.blob();
      const safeBase =
        chosenMovie.title
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9_-]+/g, '_')
          .slice(0, 40) || 'movie';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `CineStudio_${safeBase}.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      triggerHaptic('light');
      notify(
        t(
          `Paquete .${format.toUpperCase()} descargado. Súbelo a tu IA externa y pega aquí el JSON.`,
          `Pack .${format.toUpperCase()} downloaded. Upload it to your external AI and paste the JSON here.`
        )
      );
    } catch {
      notify(t('Error de red generando el paquete.', 'Network error generating the pack.'), true);
    } finally {
      setDownloadingPack(null);
    }
  };

  const buildCurrentPromptOptions = (): Parameters<typeof buildCineStudioV3MasterPrompt>[0] | null => {
    if (!chosenMovie) return null;
    return {
      title: chosenMovie.title,
      year: chosenMovie.year,
      mediaType: mediaKind,
      season: mediaKind === 'tv' ? season : undefined,
      episode: mediaKind === 'tv' ? episode : undefined,
      lang: preferLang,
      dubbingVariant,
      voiceId,
      framing:
        reframeMode === 'letterbox_black'
          ? 'blurred_background'
          : reframeMode === 'letterbox_blur'
            ? 'blurred_background'
            : reframeMode === 'smart_pan'
              ? 'smart_crop'
              : reframeMode,
      resolution: resolution === '1080p' ? '1080x1920' : '720x1280',
      exportProfile: activePreset.exportProfile,
      partCount: activePreset.includeRecap ? activePreset.partCount : 0,
      targetPartDurationSec: activePreset.partDurationSec,
      includeRecapParts: activePreset.includeRecap,
      includeViralClips: activePreset.includeClips,
      viralClipCount: activePreset.includeClips ? activePreset.clipCount : 0,
      viralClipDurationSec: activePreset.clipDurationSec,
      captionPreset: subtitlePreset,
      hideMovieTitleInSeo,
      spoilerFree,
      durationMs: currentMeta?.durationMs,
      fps: currentMeta?.fps,
      transcriberReady: whisperStatus?.available,
      transcriberEngine:
        whisperStatus?.engine === 'whisper_http' ? 'whisper_http' : undefined,
      transcriberModel: whisperStatus?.modelName || undefined,
    };
  };

  const handleCopyPrompt = async () => {
    const options = buildCurrentPromptOptions();
    if (!options) return;
    const prompt = buildCineStudioV3MasterPrompt(options);
    await copyText(
      'prompt',
      prompt,
      t('Prompt Maestro copiado al portapapeles.', 'Master Prompt copied to clipboard.')
    );
  };

  useEffect(() => () => amdRequest.current?.abort(), [movieKey]);

  const handleGenerateWithAmd = async () => {
    const options = buildCurrentPromptOptions();
    if (!options || amdRequest.current) return;
    const prompt = buildSceneBrief({
      ...options,
      partCount: options.partCount || 0,
      viralClipCount: options.viralClipCount || 0,
      viralClipDurationSec: options.viralClipDurationSec || DEFAULT_CINESTUDIO_CONTENT_PLAN.viralClipDurationSec,
      spoilerFree: Boolean(options.spoilerFree),
    }, currentSrt?.content || '');
    const controller = new AbortController();
    amdRequest.current = controller;
    setScriptProgress('');
    setGeneratingWithAmd(true);
    try {
      const script = await requestTokenLabScript(prompt, controller.signal, isEn, amdScriptModel,false,p=>{
        setScriptProgress(p.step+'/'+p.total+' · '+p.provider+' · '+p.model);
      });
      if (!controller.signal.aborted) {
        if (latestScript.current !== scriptJson) {
          notify(
            t(
              'Editaste el JSON durante la generación. Se conservó tu borrador.',
              'You edited the JSON during generation. Your draft was kept.'
            )
          );
          return;
        }
        setScriptJson(script);
        notify(
          t(
            'Guion generado con IA. Revisa el borrador antes de importarlo.',
            'AI script generated. Review the draft before importing it.'
          )
        );
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        notify(
          error instanceof Error ? error.message : t('Error de conexión al generar el guion.', 'Connection error while generating the script.'),
          true
        );
      }
    } finally {
      amdRequest.current = null;
      setGeneratingWithAmd(false);
    }
  };

  // Import JSON & create/update project → jump straight to Step 3
  const handleImportAndBuild = async () => {
    if (parsedJsonState.kind !== 'valid') {
      notify(
        parsedJsonState.kind === 'error'
          ? parsedJsonState.message
          : t('Genera, pega o sube primero un guion JSON.', 'Generate, paste, or upload a JSON script first.'),
        true
      );
      return;
    }
    if (!chosenMovie && !activeProject) {
      notify(t('Selecciona primero una película en el Paso 1.', 'Select a movie in Step 1 first.'), true);
      setStep('movie');
      return;
    }
    setImporting(true);
    setError(null);
    triggerHaptic('medium');
    try {
      const trimmedJson = scriptJson.trim();
      // If user already has an active project matching the chosen movie, re-import cleanly
      if (
        activeProject &&
        (!chosenMovie ||
          activeProject.title.toLowerCase().startsWith(chosenMovie.title.toLowerCase()))
      ) {
        const ok = await reimportScriptJson(trimmedJson);
        if (ok) {
          setVideosView('manual');
          setStep('videos');
          notify(
            t(
              'Guion JSON importado. Ya puedes renderizar tus vídeos.',
              'JSON script imported. You can now render your videos.'
            )
          );
        }
        return;
      }

      if (!chosenMovie) return;
      const selectedOpt = currentMeta?.availableSources?.find(
        (s) => s.streamUrl === selectedSourceUrl
      );
      const parsed = parsedJsonState.parsed;
      const created = await analyzeMovie({
        title:
          mediaKind === 'tv'
            ? `${chosenMovie.title} · T${season}E${episode}`
            : chosenMovie.title,
        origTitle: chosenMovie.originalTitle || chosenMovie.title,
        year: chosenMovie.year,
        tmdbId: extractSafeTmdbId(chosenMovie.tmdbId, chosenMovie.id),
        catalogId: chosenMovie.id,
        imdbId: chosenMovie.imdbId,
        releaseDate: chosenMovie.releaseDate,
        providerId: chosenMovie.providerId || chosenMovie.xtreamProviderId,
        xtreamProviderId: chosenMovie.xtreamProviderId,
        platform: chosenMovie.platform,
        mediaType: mediaKind,
        season: mediaKind === 'tv' ? season : undefined,
        episode: mediaKind === 'tv' ? episode : undefined,
        poster: chosenMovie.poster,
        preferLang,
        dubbingVariant,
        avoidHardsubs: true,
        musicMood,
        partCount: Math.max(1, Math.min(6, parsed.parts.length || 1)) as 1 | 2 | 3 | 4 | 5 | 6,
        targetDurationMin: ((): 1 | 2 | 3 | 4 | 5 | 6 | 10 => {
          const mins = Math.ceil(
            (Math.max(1, parsed.parts.length || activePreset.partCount) * activePreset.partDurationSec) / 60
          );
          if (mins <= 1) return 1;
          if (mins === 2) return 2;
          if (mins === 3) return 3;
          if (mins === 4) return 4;
          if (mins === 5) return 5;
          if (mins === 6) return 6;
          return 10;
        })(),
        timedSubtitlesText: currentSrt?.content,
        externalScriptJson: trimmedJson,
        aspectRatio: '9:16',
        resolution,
        exportQualityProfile: 'balanced',
        targetFps: 30,
        srtOffsetMs,
        srtDriftRatio,
        syncConfidence,
        reframeMode,
        narrativeStyle: 'viral_fast',
        narrationEnabled: parsed.narratorCount > 0,
        voiceProvider: 'edge',
        voiceId,
        viralFactoryMode: true,
        editorialEvidence: true,
        viralTemplate: 'flash_1word_cliffhanger',
        viralAudioMode: 'interleaved_hybrid',
        colorGrade: 'topaz_4k_crisp',
        partBannerStyle: 'floating_pill',
        subtitlePreset,
        cliffhangerOutroBadge: false,
        showMovieTitle: false,
        showPartNumber: true,
        showProgressBar: true,
        exportProfile: activePreset.exportProfile,
        endingMode: 'cliffhanger_cut',
        hideMovieTitleInSeo,
        sfxEnabled: sfxEnabled && hookSoundId !== 'none',
        sfxVolume,
        hookSoundId: sfxEnabled ? hookSoundId : 'none',
        optimizeRepeatedCamera: true,
        separateParts: true,
        combinedVideo: false,
        spoilerFree,
        movidyUrl: chosenMovie.movidyUrl,
        gnulaUrl: chosenMovie.gnulaUrl,
        vestUrl: chosenMovie.vestUrl,
        directUrl: customDirectUrl.trim() || selectedSourceUrl || chosenMovie.directPlaybackUrl,
        activeSourceLabel: selectedOpt?.label || currentMeta?.activeSource?.label,
        activeSourceProvider:
          selectedOpt?.providerName || currentMeta?.activeSource?.providerName,
      });
      if (created) {
        if (parsed.parts.length > 0) {
          setMonitorSelection({ kind: 'part', partNumber: 1 });
        } else if (parsed.viralClips && parsed.viralClips.length > 0) {
          setMonitorSelection({ kind: 'clip', clipId: parsed.viralClips[0].id });
        }
        setVideosView('manual');
        setStep('videos');
        notify(
          t(
            'Proyecto montado desde tu JSON. Pulsa Renderizar para generar los MP4.',
            'Project assembled from your JSON. Click Render to generate the MP4s.'
          )
        );
      }
    } finally {
      setImporting(false);
    }
  };

  // Load .json file from drop or file picker
  const handleJsonFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      setScriptJson(text);
      notify(t(`Archivo "${file.name}" cargado.`, `File "${file.name}" loaded.`));
    } catch {
      notify(t('No se pudo leer el archivo JSON.', 'Could not read the JSON file.'), true);
    }
  };

  // Load manual .srt file
  const handleSrtUpload = async (files: File[]) => {
    const [file] = files;
    if (!file || !movieKey) return;
    try {
      if (files.length > 32 || files.reduce((total, f) => total + f.size, 0) > 4 * 1024 * 1024 ||
          files.some(f => !/\.(srt|vtt)$/i.test(f.name))) {
        notify(t('Selecciona hasta 32 SRT o VTT y 4 MiB en total.', 'Select up to 32 SRT or VTT files totaling 4 MiB or less.'), true);
        return;
      }
      const parts = await Promise.all(files.map(f => f.text()));
      const converted = parts.length === 1 ? convertSubtitleToSrt(parts[0]) : mergeColabSrt(parts);
      const name = parts.length === 1 ? file.name : 'RiffanTV-' + parts.length + '.srt';
      if (!converted) {
        notify(t('Selecciona un archivo SRT o VTT con subtítulos.', 'Select an SRT or VTT file with subtitles.'), true);
        return;
      }
      subAbortRef.current?.abort();
      setSrtOffsetMs(0);
      setSrtDriftRatio(1);
      setSyncConfidence(undefined);
      setSrtFile({ movieKey, name, content: converted });
      setSrtStatus('ready');
      notify(t(`Subtítulos "${name}" cargados.`, `Subtitles "${name}" loaded.`));
    } catch (error) {
      if (error instanceof Error && error.message === 'overlap') {
        notify(t('Hay tiempos solapados. Revisa el inicio de cada fragmento.', 'Overlapping cues. Check the start time of each clip.'), true);
        return;
      }
      notify(t('No se pudo leer el archivo de subtítulos.', 'Could not read the subtitle file.'), true);
    }
  };

  // Build clean Step 3 part list from activeProject
  const partItems = useMemo(() => {
    if (!activeProject) return [];
    const maxPartIdx = activeProject.scenes.reduce((m, s) => Math.max(m, s.partIndex), -1);
    const total = Math.max(
      maxPartIdx + 1,
      activeProject.outputs.parts.length,
      activeProject.partMeta?.length || 0
    );
    if (total <= 0) return [];
    return Array.from({ length: total }, (_, idx) => {
      const partNumber = idx + 1;
      const meta = activeProject.partMeta?.find((m) => m.partNumber === partNumber);
      const rendered = activeProject.outputs.parts.find((p) => p.partIndex === idx);
      const social = activeProject.outputs.partSocialCopy?.find((c) => c.partIndex === idx);
      const scenes = activeProject.scenes.filter((s) => s.partIndex === idx);
      const estSec = Math.round(
        scenes.reduce(
          (acc, s) =>
            acc +
            estimateSceneRenderedDurationSec(s, {
              voiceRate: activeProject.voiceRate,
              clipPlaybackRate: activeProject.clipPlaybackRate,
              language: activeProject.dubbingVariant || activeProject.preferLang,
              narrationEnabled: activeProject.narrationEnabled,
            }),
          0
        )
      );
      const hook =
        rendered?.tiktokHook ||
        meta?.hookTitle ||
        social?.tiktokHook ||
        t(`Parte ${partNumber}`, `Part ${partNumber}`);
      const description = rendered?.tiktokCaption || social?.tiktokCaption || '';
      const hashtags = rendered?.tiktokHashtags || social?.tiktokHashtags || [];
      const pinnedComment = rendered?.pinnedSearchComment || social?.pinnedSearchComment || '';
      const revealComment = rendered?.revealComment || social?.revealComment || '';
      return {
        partNumber,
        hook,
        description,
        hashtags,
        pinnedComment,
        revealComment,
        rendered,
        estSec,
        sceneCount: scenes.length,
      };
    });
  }, [activeProject, t]);

  const viralClips = useMemo(() => activeProject?.viralClips || [], [activeProject]);

  // Active video URL in the 9:16 monitor
  const activeMonitorVideo = useMemo(() => {
    if (!activeProject) return null;
    if (monitorSelection.kind === 'part') {
      const p = partItems.find((x) => x.partNumber === monitorSelection.partNumber) || partItems[0];
      if (!p) return null;
      return {
        title: t(`Parte ${p.partNumber} · ${p.hook}`, `Part ${p.partNumber} · ${p.hook}`),
        videoUrl: p.rendered?.videoUrl || null,
        durationSec: p.rendered?.durationSec || p.estSec,
      };
    }
    const vc = viralClips.find((c) => c.id === monitorSelection.clipId) || viralClips[0];
    if (!vc) return null;
    const out = activeProject.outputs.viralClips?.find((o) => o.id === vc.id || o.rank === vc.rank);
    return {
      title: `Clip #${vc.rank} · ${vc.title}`,
      videoUrl: out?.videoUrl || null,
      durationSec: out?.durationSec || DEFAULT_CINESTUDIO_CONTENT_PLAN.viralClipDurationSec,
    };
  }, [activeProject, monitorSelection, partItems, viralClips, t]);

  const isRendering =
    activeProject?.status === 'rendering' || activeProject?.status === 'analyzing';

  const srtLang = currentSrt?.lang?.toUpperCase();
  const matchingSrt = !srtLang || (preferLang === 'EN' ? srtLang === 'EN' : ['ES', 'LAT'].includes(srtLang));
  const v4Srt = matchingSrt ? currentSrt?.content : undefined;
  const openV4 = () => {
    setVideosView('auto');
    setStep('videos');
  };
  const startV4 = async (analysis?: {srt:string;cuts:number[];keepTrack:boolean}) => {
    const useClip = analysis && !analysis.keepTrack;
    const subtitles = useClip ? analysis.srt : v4Srt;
    if (studioV4.running) return openV4();
    if (!chosenMovie || studioV4.pending) return;
    if (preferLang === 'ES' && vose && !subtitles) {
      notify(t('Añade un SRT en español para VOSE.', 'Upload Spanish subtitles for VOSE.'), true);
      return;
    }
    if (subtitles && new Blob([subtitles]).size > 1_000_000) {
      notify(t('El archivo SRT supera el límite de 1 MB.', 'The SRT file exceeds the 1 MB limit.'), true);
      return;
    }
    triggerHaptic('medium');
    openV4();
    await studioV4.run({
      sourceRef: currentMeta?.sourceRef,
      sourceIndex: currentMeta?.sourceRef ? sourceIndex : undefined,
      title: chosenMovie.title,
      origTitle: chosenMovie.originalTitle,
      year: Number.parseInt(chosenMovie.year, 10) || undefined,
      tmdbId: extractSafeTmdbId(chosenMovie.tmdbId, chosenMovie.id),
      catalogId: chosenMovie.id,
      imdbId: /^tt\d{6,10}$/.test(chosenMovie.imdbId || '') ? chosenMovie.imdbId : undefined,
      mediaType: mediaKind,
      season: mediaKind === 'tv' ? season : undefined,
      episode: mediaKind === 'tv' ? episode : undefined,
      preferLang: preferLang === 'EN' ? 'en' : preferLang === 'LAT' ? 'lat' : vose ? 'vose' : 'es',
      voiceId,
      timedSubtitlesText: subtitles,
      colabCutsMs: analysis?.cuts,
      framing: smartCrop ? 'smart' : 'cinema',
      musicMood: activePreset.includeRecap ? v4MusicMood : 'none',
      srtOffsetMs: useClip ? 0 : srtOffsetMs,
      srtDriftRatio: useClip ? 1 : srtDriftRatio,
      spoilerFree,
      partCount: activePreset.includeRecap ? activePreset.partCount : 0,
      partDurationSec: activePreset.partDurationSec,
      clipCount: activePreset.includeClips ? activePreset.clipCount : 0,
      clipDurationSec: activePreset.clipDurationSec,
    });
  };
  const v4Button = (
    <button type="button" className="cs-btn cs-btn-primary w-full" onClick={() => void startV4()}
      disabled={studioV4.pending || (!studioV4.running && srtStatus === 'loading')}>
      {studioV4.pending || (!studioV4.running && srtStatus === 'loading')
        ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 size={16} />}
      <span className="cs-btn-label">
        {studioV4.running ? t('Ver progreso', 'View progress')
          : studioV4.pending ? t('Procesando…', 'Working…')
          : srtStatus === 'loading' ? t('Buscando subtítulos…', 'Finding subtitles…')
          : t('Generar contenido con IA', 'Generate with AI')}
      </span>
    </button>
  );

  const hasOutputs =
    Boolean(activeProject) && (partItems.length > 0 || viralClips.length > 0);

  const renderPreset = (p: (typeof PRESETS)[number]) => (
    <button
      key={p.id}
      type="button"
      aria-pressed={presetId === p.id}
      className={`cs-preset-card ${presetId === p.id ? 'is-selected' : ''}`}
      onClick={() => {
        triggerHaptic('light');
        setPresetId(p.id);
      }}
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="text-sm font-bold text-white leading-tight">
          {isEn ? p.label.en : p.label.es}
        </div>
      </div>
      <div className="text-xs text-zinc-400 mt-1">
        {studioV4.enabled && p.includeClips
          ? [
              p.includeRecap && `${p.partCount} × ≥${p.partDurationSec} s`,
              `${p.clipCount} ${p.clipCount === 1 ? 'clip' : 'clips'} · ≥${p.clipDurationSec} s`,
            ].filter(Boolean).join(' + ')
          : isEn ? p.desc.en : p.desc.es}
      </div>
    </button>
  );

  const essentialPresetIds: ContentPresetId[] = [
    'express',
    'pack_viral',
    'clips_only',
    'recap_only',
    'recap_2_parts',
    'recap_4_parts',
    'recap_5_parts',
    'pack_5_parts',
    'clips_5',
  ];
  const selectedExtraPreset = !essentialPresetIds.includes(presetId);

  const hasV4View =
    studioV4.enabled &&
    Boolean(studioV4.project || studioV4.error || videosView === 'auto');
  const showAutoVideos =
    hasV4View && (videosView === 'auto' || !activeProject);

  const outputTab: 'part' | 'clip' =
    monitorSelection.kind === 'clip'
      ? viralClips.length > 0 || partItems.length === 0
        ? 'clip'
        : 'part'
      : partItems.length > 0 || viralClips.length === 0
        ? 'part'
        : 'clip';

  const mobileDockAction =
    step === 'movie' ? (
      studioV4.enabled ? (
        chosenMovie || studioV4.running ? v4Button : null
      ) : chosenMovie ? (
        <button
          type="button"
          className="cs-btn cs-btn-primary w-full"
          title={t('Continuar con ' + chosenMovie.title, 'Continue with ' + chosenMovie.title)}
          onClick={() => {
            triggerHaptic('light');
            setStep('script');
          }}
        >
          <span className="truncate">{t('Continuar con ' + chosenMovie.title, 'Continue with ' + chosenMovie.title)}</span>
          <ArrowRight className="w-4 h-4 shrink-0" />
        </button>
      ) : null
    ) : step === 'script' ? (
      parsedJsonState.kind === 'valid' ? (
        <button
          type="button"
          disabled={importing || analyzing}
          className="cs-btn cs-btn-primary w-full"
          onClick={() => void handleImportAndBuild()}
        >
          {importing || analyzing ? <Loader2 className="w-4 h-4 shrink-0 animate-spin" /> : <FileJson className="w-4 h-4 shrink-0" />}
          <span className="truncate">{importing || analyzing ? t('Montando…', 'Building…') : t('Crear vídeos', 'Create videos')}</span>
        </button>
      ) : generatingWithAmd ? (
        <button type="button" className="cs-btn w-full" onClick={() => amdRequest.current?.abort()}>
          <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
          <span className="truncate">{t('Cancelar generación', 'Cancel generation')}</span>
        </button>
      ) : chosenMovie ? (
        <div className="cs-amd-model-row">
          <select
            className="cs-select"
            aria-label={t('Modelo preferido', 'Preferred model')}
            value={amdScriptModel}
            disabled={importing}
            onChange={(e) => setAmdScriptModel(e.target.value)}
          >
            <option value="auto">{t('Auto · Gratis','Auto · Free')}</option>
            {scriptModels.map((model) => (
              <option key={model.id} value={model.id}>{model.label}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={importing}
            className="cs-btn cs-btn-primary flex-1"
            onClick={() => void handleGenerateWithAmd()}
          >
            <Wand2 className="w-4 h-4 shrink-0" />
            <span className="truncate">{t('Generar guion', 'Generate script')}</span>
          </button>
        </div>
      ) : null
    ) : step === 'videos' && showAutoVideos ? (
      studioV4.project?.zipUrl && !studioV4.running ? (
        <a href={studioV4.project.zipUrl} download className="cs-btn cs-btn-primary w-full">
          <Download className="w-4 h-4 shrink-0" />
          <span className="truncate">{t('Descargar todos los vídeos', 'Download all videos')}</span>
        </a>
      ) : studioV4.running ? (
        <button
          type="button"
          className="cs-btn cs-btn-danger w-full"
          disabled={studioV4.pending}
          onClick={() => void studioV4.update('cancel')}
        >
          <Square className="w-3.5 h-3.5 shrink-0" />
          <span>{t('Cancelar generación', 'Cancel generation')}</span>
        </button>
      ) : null
    ) : step === 'videos' && activeProject ? (
      isRendering ? (
        <div className="cs-mobile-dock-render">
          <div className="cs-mobile-dock-progress">
            <span className="cs-btn-label">
              {t('Renderizando', 'Rendering')} · {Math.round(activeProject.progressPct || 0)}%
            </span>
            <div
              className="cs-progress-track"
              role="progressbar"
              aria-label={t('Progreso del render', 'Render progress')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.max(0, Math.min(100, Math.round(activeProject.progressPct || 0)))}
            >
              <div
                className="cs-progress-fill"
                style={{ width: Math.max(0, Math.min(100, activeProject.progressPct || 0)) + '%' }}
              />
            </div>
          </div>
          <button type="button" className="cs-btn cs-btn-danger" onClick={() => void cancelRender()}>
            <Square className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Cancelar', 'Cancel')}</span>
          </button>
        </div>
      ) : activeProject.outputs.zipUrl ? (
        <a href={activeProject.outputs.zipUrl} download className="cs-btn cs-btn-primary w-full">
          <Download className="w-4 h-4 shrink-0" />
          <span className="truncate">{t('Descargar todos los vídeos', 'Download all videos')}</span>
        </a>
      ) : (
        <button
          type="button"
          disabled={renderStarting}
          className="cs-btn cs-btn-primary w-full"
          onClick={() => void startRender({ renderScope: 'all' })}
        >
          {renderStarting ? <Loader2 className="w-4 h-4 shrink-0 animate-spin" /> : <Play className="w-4 h-4 shrink-0" />}
          <span className="truncate">{t('Renderizar todo', 'Render all')}</span>
        </button>
      )
    ) : null;

  return (
    <CineStudioLangProvider lang={lang}>
    <div ref={studioRoot} className={['cs-studio', mobileDockAction ? 'has-mobile-dock' : '', chosenMovie ? 'cs-has-movie' : ''].filter(Boolean).join(' ')}>
      {/* TOP BAR (Mobile-First 2-row -> Desktop 1-row) */}
      <header className="cs-topbar">
        <div className="cs-topbar-row">
          <div className="cs-brand">
            <div className="cs-brand-mark" aria-hidden="true">
              <Film className="w-4 h-4" />
            </div>
            <div className="cs-brand-title">CineStudio</div>
            <button
              type="button"
              onClick={() => void fetchWhisperStatus(true)}
              title={t('Comprobar el servicio de subtítulos', 'Check subtitle service')}
              className="cs-whisper-pill"
            >
              <span
                className={`cs-whisper-dot ${
                  whisperStatus?.available ? 'is-live' : whisperStatus ? 'is-fallback' : ''
                }`}
              />
              <span>
                {whisperChecking
                  ? '…'
                  : whisperStatus?.available
                    ? t('Subtítulos', 'Subtitles')
                    : 'SRT'}
              </span>
            </button>
          </div>

          <button
            type="button"
            className="cs-btn cs-btn-sm cs-projects-btn"
            onClick={() => setProjectsOpen(true)}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>{t(`Proyectos (${projects.length})`, `Projects (${projects.length})`)}</span>
          </button>
        </div>

        <nav className="cs-stepper" aria-label={t('Pasos de CineStudio', 'CineStudio steps')}>
          <button
            type="button"
            className={`cs-step-btn ${step === 'movie' ? 'is-active' : ''}`}
            aria-current={step === 'movie' ? 'step' : undefined}
            onClick={() => setStep('movie')}
          >
            <span className="cs-step-num">{step !== 'movie' && Boolean(chosenMovie || activeProject || studioV4.project) ? <Check size={12} aria-hidden="true" /> : 1}</span>
            <span>{t('Película', 'Movie')}</span>
          </button>
          <button
            type="button"
            disabled={!chosenMovie && !activeProject}
            className={`cs-step-btn ${step === 'script' ? 'is-active' : ''}`}
            aria-current={step === 'script' ? 'step' : undefined}
            onClick={() => setStep('script')}
          >
            <span className="cs-step-num">{step === 'videos' && Boolean(activeProject || studioV4.project) ? <Check size={12} aria-hidden="true" /> : 2}</span>
            <span>{t('Guion IA', 'AI Script')}</span>
          </button>
          <button
            type="button"
            disabled={!hasOutputs && !isRendering && !hasV4View}
            className={`cs-step-btn ${step === 'videos' ? 'is-active' : ''}`}
            aria-current={step === 'videos' ? 'step' : undefined}
            onClick={() => setStep('videos')}
          >
            <span className="cs-step-num">3</span>
            <span>{t('Vídeos', 'Videos')}</span>
          </button>
        </nav>
      </header>

      {/* PROJECTS BOTTOM SHEET (Mobile) / MODAL (Desktop) */}
      {projectsOpen && (
        <div className="cs-sheet-backdrop" onClick={() => setProjectsOpen(false)}>
          <div className="cs-sheet space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">
                {t(`Tus proyectos (${projects.length})`, `Your projects (${projects.length})`)}
              </h3>
              <button
                type="button"
                onClick={() => setProjectsOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              className="cs-btn cs-btn-primary w-full"
              onClick={() => {
                setProjectsOpen(false);
                setChosenMovie(null);
                setQuery('');
                setScriptJson('');
                setStep('movie');
              }}
            >
              <Plus className="w-4 h-4" />
              <span>{t('Nuevo proyecto', 'New project')}</span>
            </button>
            {projects.length === 0 ? (
              <p className="py-6 text-xs cs-muted text-center">
                {t('Aún no tienes proyectos guardados.', 'You do not have any saved projects yet.')}
              </p>
            ) : (
              <div className="space-y-1.5">
                {projects.map((p: CineStudioProject) => {
                  const isActive = activeProject?.id === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border ${
                        isActive
                          ? 'bg-white/[0.08] border-white/20'
                          : 'bg-white/[0.02] border-white/[0.06]'
                      }`}
                    >
                      <button
                        type="button"
                        className="flex-1 min-w-0 text-left cursor-pointer"
                        onClick={() => {
                          setProjectsOpen(false);
                          void selectProject(p.id);
                          setVideosView('manual');
                          setStep('videos');
                        }}
                      >
                        <div className="text-sm font-semibold text-white truncate">{p.title}</div>
                        <div className="text-xs text-zinc-400">
                          {t(
                            `${p.outputs.parts.length} partes · ${p.outputs.viralClips?.length || 0} clips`,
                            `${p.outputs.parts.length} parts · ${p.outputs.viralClips?.length || 0} clips`
                          )}{' '}
                          · {p.status === 'completed' ? t('Listo', 'Ready') : p.status}
                        </div>
                      </button>
                      <button
                        type="button"
                        title={t('Eliminar proyecto', 'Delete project')}
                        onClick={() => void deleteProject(p.id)}
                        className="p-2 rounded-lg cs-muted hover:text-rose-400 hover:bg-white/[0.06] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TOAST / ERROR */}
      {(toast || storeError) && (
        <div
          role="status"
          className={`cs-toast ${toast?.isError || storeError ? 'is-error' : ''}`}
        >
          <span>{storeError || toast?.text}</span>
          <button
            type="button"
            onClick={() => {
              setToast(null);
              setError(null);
            }}
            className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
          >
            {t('Cerrar', 'Close')}
          </button>
        </div>
      )}

      {/* ============================================================
          STEP 1: PELÍCULA
      ============================================================ */}
      {step === 'movie' && (
        <section className="cs-panel space-y-6" style={{ maxWidth: 880, margin: '0 auto' }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="cs-heading">{t('Elige una película o serie', 'Choose a movie or series')}</h1>
              <p className="cs-sub">
                {t(
                  'Buscamos la fuente de vídeo y los subtítulos para tu montaje.',
                  'We find the video source and subtitles for your edit.'
                )}
              </p>
            </div>
            {!chosenMovie && (
            <div className="cs-stepper cs-stepper-2">
              <button
                type="button"
                className={`cs-step-btn ${mediaKind === 'movie' ? 'is-active' : ''}`}
                onClick={() => {
                  setMediaKind('movie');
                  if (query.trim().length >= 2) void runSearch(query, 'movie');
                }}
              >
                {t('Películas', 'Movies')}
              </button>
              <button
                type="button"
                className={`cs-step-btn ${mediaKind === 'tv' ? 'is-active' : ''}`}
                onClick={() => {
                  setMediaKind('tv');
                  if (query.trim().length >= 2) void runSearch(query, 'tv');
                }}
              >
                {t('Series', 'Series')}
              </button>
            </div>
            )}
          </div>

          {/* Search input */}
          {!chosenMovie && (
          <div className="relative">
            <Search className="w-4 h-4 cs-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                scheduleSearch(e.target.value);
              }}
              placeholder={
                mediaKind === 'tv'
                  ? t('Buscar serie (ej. Breaking Bad, Stranger Things)...', 'Search series (e.g. Breaking Bad, Stranger Things)...')
                  : t('Buscar película (ej. Matrix, Interstellar, Origen)...', 'Search movie (e.g. The Matrix, Interstellar, Inception)...')
              }
              className="cs-input"
              style={{ paddingLeft: 40, minHeight: 48 }}
            />
            {searching && (
              <Loader2 className="w-4 h-4 animate-spin text-zinc-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            )}
          </div>

          )}
          {/* Search results or trending suggestions */}
          {!chosenMovie && (hits.length > 0 || (query.trim().length < 2 && trendingHits.length > 0)) && (
            <div className="space-y-2.5">
              {hits.length === 0 && (
                <p className="text-xs font-semibold uppercase tracking-wider cs-muted">
                  {t('Populares ahora · desliza o toca para empezar', 'Trending now · swipe or tap to start')}
                </p>
              )}
              <div className="cs-poster-rail">
                {(hits.length > 0 ? hits : trendingHits).map((m) => (
                  <button
                    key={`${m.id}-${m.title}`}
                    type="button"
                    className="cs-movie-tile"
                    onClick={() => {
                      triggerHaptic('light');
                      setChosenMovie(m);
                      setHits([]);
                    }}
                  >
                    {m.poster ? (
                      <img
                        src={m.poster}
                        alt=""
                        className="cs-movie-poster"
                        loading="lazy"
                        onError={(event) => {
                          event.currentTarget.style.display = 'none';
                          const fallback = event.currentTarget.nextElementSibling;
                          if (fallback instanceof HTMLElement) fallback.hidden = false;
                        }}
                      />
                    ) : null}
                    <div
                      className="cs-movie-poster flex items-center justify-center cs-muted"
                      hidden={Boolean(m.poster)}
                    >
                      <Film className="w-6 h-6" />
                    </div>
                    <div className="p-2.5">
                      <div className="text-xs font-semibold text-white truncate">{m.title}</div>
                      <div className="text-xs cs-muted">{m.year || '—'}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Chosen movie configuration */}
          {chosenMovie && (
            <div className="space-y-6 pt-2">
              {/* Movie summary strip */}
              <div
                className="cs-movie-summary flex flex-wrap items-center gap-4 pb-6 border-b"
              >
                {chosenMovie.poster && (
                  <img
                    src={chosenMovie.poster}
                    alt=""
                    className="w-14 h-20 object-cover rounded-lg shrink-0 bg-[#151822]"
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                  />
                )}
                <div className="flex-1 min-w-[200px] space-y-1.5">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-white truncate">
                      {chosenMovie.title}
                    </h2>
                    {chosenMovie.year && (
                      <span className="text-xs cs-muted">{chosenMovie.year}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                    <span className="inline-flex items-center gap-1.5">
                      {probing ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <span
                          className={`cs-whisper-dot ${
                            currentMeta?.durationMs ? 'is-live' : 'is-fallback'
                          }`}
                        />
                      )}
                      {probing
                        ? t('Detectando vídeo…', 'Detecting video…')
                        : currentMeta?.durationMs
                          ? `${currentMeta.durationFormatted || formatMsToTimestamp(currentMeta.durationMs)} · ${currentMeta.fps || 24} fps`
                          : studioV4.enabled
                            ? t('Se comprobarán las fuentes al generar', 'Sources will be checked during generation')
                            : t('Fuente pendiente', 'Source pending')}
                    </span>
                    <span className="opacity-30">•</span>
                    <span className="inline-flex items-center gap-1.5">
                      {srtStatus === 'loading' ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <span
                          className={`cs-whisper-dot ${
                            currentSrt ? 'is-live' : 'is-fallback'
                          }`}
                        />
                      )}
                      {srtStatus === 'loading'
                        ? t('Buscando .SRT…', 'Searching .SRT…')
                        : currentSrt
                          ? t('Subtítulos .SRT listos', '.SRT subtitles ready')
                          : t('Sin .SRT (subtítulos automáticos)', 'No .SRT (automatic subtitles)')}
                    </span>
                  </div>

                  {mediaKind === 'tv' && (
                    <div className="flex items-center gap-2 pt-1">
                      <label className="text-xs text-zinc-400">{t('Temporada', 'Season')}</label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={season}
                        onChange={(e) => setSeason(Math.max(1, Number(e.target.value) || 1))}
                        className="cs-input"
                        style={{ width: 68, padding: '4px 8px', fontSize: 12 }}
                      />
                      <label className="text-xs text-zinc-400">{t('Episodio', 'Episode')}</label>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={episode}
                        onChange={(e) => setEpisode(Math.max(1, Number(e.target.value) || 1))}
                        className="cs-input"
                        style={{ width: 68, padding: '4px 8px', fontSize: 12 }}
                      />
                    </div>
                  )}
                </div>

                <div className="cs-movie-actions flex flex-wrap items-center gap-2">
                  <input
                    ref={srtFileInputRef}
                    type="file"
                    accept=".srt,.vtt"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      void handleSrtUpload(Array.from(e.currentTarget.files ?? []));
                      e.currentTarget.value = '';
                    }}
                  />
                  <button
                    type="button"
                    className="cs-btn cs-btn-sm"
                    onClick={() => srtFileInputRef.current?.click()}
                  >
                    <Subtitles className="w-3.5 h-3.5" />
                    <span>{currentSrt ? t('Cambiar .SRT', 'Change .SRT') : t('Subir .SRT', 'Upload .SRT')}</span>
                  </button>
                  {currentSrt && (customDirectUrl.trim() || selectedSourceUrl || currentMeta?.activeSource?.streamUrl) && (
                    <button
                      type="button"
                      disabled={calibratingSrt}
                      className="cs-btn cs-btn-sm"
                      onClick={async () => {
                        const res = await autoCalibrateSrt({
                          srtText: currentSrt.content,
                          directUrl: customDirectUrl.trim() || selectedSourceUrl || currentMeta?.activeSource?.streamUrl,
                          preferLang,
                          videoDurationSec: currentMeta?.durationMs ? currentMeta.durationMs / 1000 : undefined,
                        });
                        if (res.ok) {
                          setSrtOffsetMs(res.srtOffsetMs ?? 0);
                          setSrtDriftRatio(res.srtDriftRatio ?? 1.0);
                          setSyncConfidence(res.syncConfidence);
                          notify(
                            t(
                              `SRT calibrado: offset ${res.srtOffsetMs ?? 0}ms · confianza ${Math.round((res.syncConfidence ?? 0) * 100)}%.`,
                              `SRT calibrated: offset ${res.srtOffsetMs ?? 0}ms · confidence ${Math.round((res.syncConfidence ?? 0) * 100)}%.`
                            )
                          );
                        } else {
                          notify(
                            res.error ||
                              t(
                                'No se pudo calibrar el SRT automáticamente.',
                                'Could not auto-calibrate the SRT.'
                              ),
                            true
                          );
                        }
                      }}
                    >
                      {calibratingSrt ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {calibratingSrt
                          ? t('Calibrando…', 'Calibrating…')
                          : typeof syncConfidence === 'number'
                            ? `Sync ${Math.round(syncConfidence * 100)}%`
                            : t('Calibrar .SRT', 'Calibrate .SRT')}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="cs-btn cs-btn-sm"
                    onClick={() => {
                      setChosenMovie(null);
                      setQuery('');
                      setHits([]);
                    }}
                  >
                    {t('Cambiar', 'Change')}
                  </button>
                </div>
              </div>

              <ColabSubtitles hasTrack={Boolean(v4Srt)} generate={studioV4.enabled && !studioV4.running && !studioV4.pending ? (srt,cuts,keepTrack)=>startV4({srt,cuts,keepTrack}) : undefined} movie={movieKey} apply={handleSrtUpload} isEn={isEn} onImport={() => srtFileInputRef.current?.click()} />

              {/* Format presets */}
              <div className="space-y-3">
                <label className="cs-section-label">
                  {t('Formato TikTok', 'TikTok Format')}
                </label>
                <div className="cs-preset-grid">
                  {PRESETS.filter((p) => essentialPresetIds.includes(p.id)).map(renderPreset)}
                </div>
                <details className="cs-disclosure" open={selectedExtraPreset || undefined}>
                  <summary>
                    <span>
                      {t('Más formatos', 'More formats')}
                      {selectedExtraPreset && (
                        <span className="cs-disclosure-note">
                          {' · '}{t('Seleccionado', 'Selected')}: {isEn ? activePreset.label.en : activePreset.label.es}
                        </span>
                      )}
                    </span>
                    <ChevronDown className="cs-disclosure-icon" size={16} aria-hidden="true" />
                  </summary>
                  <div className="cs-preset-grid pt-3">
                    {PRESETS.filter((p) => !essentialPresetIds.includes(p.id)).map(renderPreset)}
                  </div>
                </details>
              </div>

              {/* Language & Voice */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-400">{t('Idioma', 'Language')}</label>
                  <select
                    className="cs-select"
                    value={preferLang}
                    onChange={(e) => {
                      manualPreferLangRef.current = true;
                      setPreferLang(e.target.value as 'ES' | 'LAT' | 'EN');
                    }}
                  >
                    <option value="ES">{t('Español (España)', 'Spanish (Spain)')}</option>
                    <option value="LAT">{t('Español (Latino)', 'Spanish (Latin America)')}</option>
                    <option value="EN">English</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-400">{t('Voz del narrador', 'Narrator voice')}</label>
                  <div className="flex items-center gap-2">
                    <select
                      className="cs-select"
                      value={voiceId}
                      onChange={(e) => setVoiceId(e.target.value)}
                    >
                      {CINE_STUDIO_VOICES.filter((v) => {
                        if (v.lang === 'MULTI') return true;
                        if (preferLang === 'EN') return v.lang === 'EN';
                        return v.lang === 'ES' || v.lang === 'LAT';
                      }).map((v) => (
                        <option key={v.id} value={v.id}>
                          {getCineStudioVoiceLabel(v, isEn)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      title={t('Escuchar muestra de voz', 'Play voice sample')}
                      disabled={voicePreviewing}
                      onClick={() => void handleVoicePreview()}
                      className="cs-btn shrink-0"
                      style={{ padding: '0 12px' }}
                    >
                      {voicePreviewing ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {studioV4.enabled && (
                <div className="cs-options space-y-3 pt-6">
                  <div className="flex flex-wrap gap-2 items-center justify-between">
                    <strong className="cs-section-label">{t('Opciones de generación', 'Generation options')}</strong>
                    <span className="text-xs text-zinc-300">{smartCrop ? 'Smart Vertical' : 'Cinema Frame'} · 1080 × 1920</span>
                  </div>
                  <p className="cs-sub">
                    {t(
                      'CineStudio prepara el guion, los subtítulos y el montaje automáticamente.',
                      'CineStudio automatically prepares the script, subtitles, and edit.'
                    )}
                  </p>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={smartCrop} onChange={event => setSmartCrop(event.target.checked)} />
                    {t('Adaptar el encuadre al sujeto', 'Reframe around the subject')}
                  </label>
                  {preferLang === 'ES' && (
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={vose} onChange={event => setVose(event.target.checked)} />
                      {t('Audio original con subtítulos en español', 'Original audio with Spanish subtitles')}
                    </label>
                  )}
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={spoilerFree} onChange={event => setSpoilerFree(event.target.checked)} />
                    {t('Sin spoilers del final', 'No ending spoilers')}
                  </label>
                  {activePreset.includeRecap && (
                    <label className="block text-sm space-y-1">
                      <span className="text-zinc-200">
                        {t('Música de fondo (resúmenes narrados)', 'Background music (narrated recaps)')}
                      </span>
                      <select
                        className="cs-select"
                        aria-label={t('Música de fondo', 'Background music')}
                        value={v4MusicMood}
                        onChange={(event) => setV4MusicMood(event.target.value as MusicMood)}
                      >
                        <option value="auto">{t('Automática (según el género)', 'Auto (by genre)')}</option>
                        <option value="dark_thriller">{t('Thriller oscuro', 'Dark thriller')}</option>
                        <option value="emotional_drama">{t('Drama emocional', 'Emotional drama')}</option>
                        <option value="epic_tension">{t('Tensión épica', 'Epic tension')}</option>
                        <option value="none">{t('Sin música', 'No music')}</option>
                      </select>
                      <span className="block text-xs text-zinc-400">
                        {t('Los clips virales mantienen siempre el audio original puro.', 'Viral clips always keep pure original movie audio.')}
                      </span>
                    </label>
                  )}
                  {!v4Srt && srtStatus !== 'loading' && (
                    <p className="text-xs text-amber-200">
                      {t('Sube un SRT del idioma seleccionado para mejorar la precisión del montaje.', 'Upload an SRT in your selected language to improve timing.')}
                    </p>
                  )}
                  <div className="cs-desktop-action">{v4Button}</div>
                </div>
              )}

              {/* Optional advanced drawer */}
              <div className="cs-advanced">
                <button
                  type="button"
                  className="cs-disclosure-button"
                  aria-expanded={showAdvancedStep1}
                  aria-controls="cinestudio-advanced-settings"
                  onClick={() => setShowAdvancedStep1((v) => !v)}
                >
                  <span className="inline-flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4" />
                    <span>
                      {showAdvancedStep1
                        ? t('Ocultar ajustes', 'Hide settings')
                        : t('Ajustes avanzados', 'Advanced settings')}
                    </span>
                  </span>
                  <ChevronDown className={showAdvancedStep1 ? 'cs-disclosure-icon is-open' : 'cs-disclosure-icon'} size={16} aria-hidden="true" />
                </button>

                {showAdvancedStep1 && (
                  <div id="cinestudio-advanced-settings" className="cs-advanced-content">
                    {studioV4.enabled && (
                      <p className="cs-sub">
                        {t(
                          'La fuente de vídeo se aplica a ambas opciones. Los ajustes de estilo, audio y publicación se usan al editar el guion manualmente.',
                          'The video source applies to both options. Style, audio, and publishing settings are used when editing the script manually.'
                        )}
                      </p>
                    )}
                    <fieldset className="cs-settings-group">
                      <legend>{t('Fuente de vídeo', 'Video source')}</legend>
                    {currentMeta?.availableSources && currentMeta.availableSources.length > 1 && (
                      <div className="space-y-1.5 sm:col-span-2">
                        <label className="text-xs font-semibold text-zinc-400">
                          {t(
                            `Fuente de vídeo (${currentMeta.availableSources.length})`,
                            `Video source (${currentMeta.availableSources.length})`
                          )}
                        </label>
                        <select
                          className="cs-select"
                          value={studioV4.enabled && sourceIndex === undefined ? '' : selectedSourceUrl}
                          onChange={(e) => {
                            const url = e.target.value;
                            const index = currentMeta.availableSources?.findIndex(src => src.streamUrl === url);
                            setSourceIndex(url && index !== undefined && index >= 0 ? index : undefined);
                            setSelectedSourceUrl(url || currentMeta.activeSource?.streamUrl || '');
                          }}
                        >
                          {studioV4.enabled && <option value="">{t('Automática por idioma y proveedor', 'Automatic by language and provider')}</option>}
                          {currentMeta.availableSources.map((src, i) => (
                            <option key={`${src.streamUrl}-${i}`} value={src.streamUrl}>
                              {src.label || src.providerName || t(`Fuente ${i + 1}`, `Source ${i + 1}`)}{' '}
                              {src.lang ? `· ${src.lang}` : ''} {src.quality ? `· ${src.quality}` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="text-xs font-semibold text-zinc-400">
                        {t(
                          'URL directa de vídeo (MP4 / MKV / M3U8 — opcional)',
                          'Direct video URL (MP4 / MKV / M3U8 — optional)'
                        )}
                      </label>
                      <input
                        type="url"
                        className="cs-input"
                        value={customDirectUrl}
                        onChange={(e) => setCustomDirectUrl(e.target.value)}
                        placeholder={t(
                          'https://.../pelicula.mp4 o .m3u8 (sobrescribe la fuente del catálogo)',
                          'https://.../movie.mp4 or .m3u8 (overrides catalog source)'
                        )}
                      />
                    </div>
                    </fieldset>
                    <fieldset className="cs-settings-group cs-style-settings">
                      <legend>{t('Vídeo y audio', 'Video and audio')}</legend>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-zinc-400">{t('Encuadre 9:16', '9:16 Framing')}</label>
                      <select
                        className="cs-select"
                        value={reframeMode}
                        onChange={(e) => setReframeMode(e.target.value as CineStudioReframeMode)}
                        disabled={studioV4.enabled && videosView !== 'manual'}
                      >
                        {REFRAME_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {isEn ? opt.label.en : opt.label.es}
                          </option>
                        ))}
                      </select>
                      <span className="block text-xs text-zinc-400">
                        {t('Disponible en edición manual', 'Available in manual editing')}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-zinc-400">{t('Subtítulos', 'Subtitles')}</label>
                      <select
                        className="cs-select"
                        value={subtitlePreset}
                        onChange={(e) =>
                          setSubtitlePreset(e.target.value as CineStudioSubtitlePreset)
                        }
                        disabled={studioV4.enabled && videosView !== 'manual'}
                      >
                        {SUBTITLE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {isEn ? opt.label.en : opt.label.es}
                          </option>
                        ))}
                      </select>
                      <span className="block text-xs text-zinc-400">
                        {t('Disponible en edición manual', 'Available in manual editing')}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-zinc-400">{t('Música ambiental', 'Background music')}</label>
                      <select
                        className="cs-select"
                        value={musicMood}
                        onChange={(e) => setMusicMood(e.target.value as CineStudioMusicMood)}
                        disabled={studioV4.enabled && videosView !== 'manual'}
                      >
                        {MUSIC_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {isEn ? opt.label.en : opt.label.es}
                          </option>
                        ))}
                      </select>
                      <span className="block text-xs text-zinc-400">
                        {t('Disponible en edición manual', 'Available in manual editing')}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-zinc-400">{t('Resolución', 'Resolution')}</label>
                      <select
                        className="cs-select"
                        value={resolution}
                        onChange={(e) => setResolution(e.target.value as CineStudioResolution)}
                        disabled={studioV4.enabled && videosView !== 'manual'}
                      >
                        <option value="720p">{t('720×1280 (Rápido · Recomendado)', '720×1280 (Fast · Recommended)')}</option>
                        <option value="1080p">1080×1920 (Full HD)</option>
                      </select>
                      <span className="block text-xs text-zinc-400">
                        {t('Disponible en edición manual', 'Available in manual editing')}
                      </span>
                    </div>
                      <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sfxEnabled}
                          onChange={(e) => setSfxEnabled(e.target.checked)}
                          disabled={studioV4.enabled && videosView !== 'manual'}
                        />
                        <span>{t('Efectos de sonido (impactos y transiciones SFX)', 'Sound effects (impacts & SFX transitions)')}</span>
                      </label>
                    <div className="sm:col-span-2 pt-1 cs-settings-full">
                      <StudioHookSoundPicker
                        value={sfxEnabled ? hookSoundId : 'none'}
                        volume={sfxVolume}
                        onChange={(nextId) => {
                          setHookSoundId(nextId);
                          setSfxEnabled(nextId !== 'none');
                        }}
                        onVolumeChange={setSfxVolume}
                        onNotify={notify}
                      />
                    </div>
                    <span className="block text-xs text-zinc-400 mt-1">
                      {t('Disponible en edición manual', 'Available in manual editing')}
                    </span>
                    </fieldset>
                    <fieldset className="cs-settings-group">
                      <legend>{t('Publicación', 'Publishing')}</legend>
                      <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hideMovieTitleInSeo}
                          onChange={(e) => setHideMovieTitleInSeo(e.target.checked)}
                        />
                        <span>{t('Ocultar título en descripción (gancho comentarios)', 'Hide title in caption (comment hook)')}</span>
                      </label>
                      {!studioV4.enabled && (
                        <>
                      <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={spoilerFree}
                          onChange={(e) => setSpoilerFree(e.target.checked)}
                        />
                        <span>{t('Sin spoilers del final', 'No ending spoilers')}</span>
                      </label>
                        </>
                      )}
                    </fieldset>
                  </div>
                )}
              </div>

              {/* Primary CTA */}
              <div className={studioV4.enabled ? 'flex justify-end pt-2' : 'flex justify-end pt-2 cs-desktop-action'}>
                <button
                  type="button"
                  className={studioV4.enabled ? 'cs-btn cs-btn-tertiary' : 'cs-btn cs-btn-primary'}
                  onClick={() => {
                    triggerHaptic('light');
                    setStep('script');
                  }}
                >
                  <span>{studioV4.enabled ? t('Editar guion manualmente', 'Edit script manually') : t('Continuar a Guion IA', 'Continue to AI Script')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {step === 'movie' && studioV4.enabled && (studioV4.project || studioV4.error) && (
        <button type="button" className="cs-v4-recent" onClick={openV4}>
          <Film size={16} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">
            {studioV4.project
              ? (studioV4.running ? t('Generación en curso', 'Generation in progress') : t('Proyecto anterior', 'Previous project')) + ' · ' + studioV4.project.title
              : t('Ver detalles de la última generación', 'View details of the last generation')}
          </span>
          <span className="cs-v4-recent-action">{t('Abrir', 'Open')}</span>
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      )}

      {/* ============================================================
          STEP 2: GUION IA (EXPORT .MD + IMPORT .JSON IN ONE SCREEN)
      ============================================================ */}
      {step === 'script' && (
        <section className="cs-split-2">
          {/* Left: Export to External AI */}
          <div className="cs-panel space-y-5">
            {chosenMovie && (
              <div
                className="flex items-center gap-3 pb-4 border-b"
                style={{ borderColor: 'var(--cs-border)' }}
              >
                {chosenMovie.poster && (
                  <img
                    src={chosenMovie.poster}
                    alt=""
                    className="w-10 h-14 object-cover rounded-md shrink-0 bg-[#151822]"
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-white truncate">{chosenMovie.title}</div>
                  <div className="text-xs text-zinc-400">
                    {isEn ? activePreset.label.en : activePreset.label.es} · {preferLang} ·{' '}
                    {currentSrt ? t('Con .SRT', 'With .SRT') : t('Sin .SRT', 'No .SRT')}
                  </div>
                </div>
                <button type="button" className="cs-btn cs-btn-sm cs-btn-tertiary" onClick={() => setStep('movie')}>
                  {t('Cambiar', 'Change')}
                </button>
              </div>
            )}

            <div>
              <h2 className="cs-heading mt-1">{t('Genera tu guion', 'Generate your script')}</h2>
              <p className="cs-sub">
                {t(
                  'Genera un borrador y revísalo antes de crear los vídeos.',
                  'Generate a draft and review it before creating the videos.'
                )}
              </p>
            </div>

            <div className="cs-amd-model-row">
              <select
                className="cs-select"
                aria-label={t('Modelo preferido', 'Preferred model')}
                value={amdScriptModel}
                disabled={!chosenMovie || generatingWithAmd || importing}
                onChange={(e) => setAmdScriptModel(e.target.value)}
              >
                <option value="auto">{t('Auto · Gratis','Auto · Free')}</option>
            {scriptModels.map((model) => (
                  <option key={model.id} value={model.id}>{model.label}</option>
                ))}
              </select>
              <button type="button" className={parsedJsonState.kind === 'valid' ? 'cs-btn w-full' : 'cs-btn w-full cs-btn-primary cs-desktop-action'}
                disabled={!chosenMovie || generatingWithAmd || importing}
                onClick={() => void handleGenerateWithAmd()}>
                {generatingWithAmd && <Loader2 className="w-4 h-4 animate-spin" />}
                {generatingWithAmd
                  ? t('Generando guion con IA…', 'Generating script with AI…')
                  : t('Generar guion', 'Generate script')}
              </button>
            </div>
            {generatingWithAmd && scriptProgress && <p className="text-sm break-words text-zinc-300" role="status">{t('Bloque','Batch')} {scriptProgress}</p>}
            {generatingWithAmd && <button type="button" className={parsedJsonState.kind === 'valid' ? 'cs-btn w-full' : 'cs-btn w-full cs-desktop-action'}
              onClick={() => amdRequest.current?.abort()}>{t('Cancelar generación', 'Cancel generation')}</button>}

            <details className="cs-disclosure">
              <summary>
                <span>{t('Usar otra IA', 'Use another AI')}</span>
                <ChevronDown className="cs-disclosure-icon" size={16} aria-hidden="true" />
              </summary>
              <div className="space-y-4 pt-3">
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={!chosenMovie || downloadingPack !== null}
                    onClick={() => void handleDownloadPack('md')}
                    className="cs-btn w-full"
                  >
                    {downloadingPack === 'md' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileText className="w-4 h-4" />
                    )}
                    <span>
                      {downloadingPack === 'md'
                        ? t('Generando paquete .MD…', 'Generating .MD pack…')
                        : t('Descargar paquete .MD', 'Download .MD Pack')}
                    </span>
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={!chosenMovie}
                      onClick={() => void handleCopyPrompt()}
                      className="cs-btn w-full"
                    >
                      {copiedKey === 'prompt' ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                      <span>{copiedKey === 'prompt' ? t('Copiado', 'Copied') : t('Copiar Prompt', 'Copy Prompt')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!chosenMovie || downloadingPack !== null}
                      onClick={() => void handleDownloadPack('zip')}
                      className="cs-btn w-full"
                    >
                      {downloadingPack === 'zip' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileArchive className="w-4 h-4" />
                      )}
                      <span>{t('Descargar .ZIP', 'Download .ZIP')}</span>
                    </button>
                  </div>
                </div>

                <ol className="text-xs text-zinc-400 space-y-1.5 list-decimal list-inside pt-1">
                  <li>{t('Sube el archivo .MD a tu IA y escribe “Ejecuta”.', 'Upload the .MD file to your AI and type “Run”.')}</li>
                  <li>{t('Copia el guion que te devuelva (o descárgalo como archivo .json).', 'Copy the script it returns (or download it as a .json file).')}</li>
                  <li>{t('Pégalo o súbelo en la sección de revisión.', 'Paste or upload it in the review section.')}</li>
                </ol>
              </div>
            </details>
          </div>

          {/* Right: Import JSON from External AI */}
          <div className="cs-panel space-y-4">
            <div>
              <h2 className="cs-heading mt-1">{t('Revisa tu guion', 'Review your script')}</h2>
              <p className="cs-sub">
                {t(
                  'CineStudio validará los tiempos, montará el proyecto y sincronizará los subtítulos automáticamente.',
                  'CineStudio will validate timings, assemble the project, and sync subtitles automatically.'
                )}
              </p>
            </div>

            <input
              ref={jsonFileInputRef}
              type="file"
              accept=".json,application/json,text/plain"
              className="hidden"
              onChange={(e) => void handleJsonFile(e.target.files?.[0])}
            />
            <div
              className={`cs-dropzone ${dragActive ? 'is-drag' : ''}`}
              onClick={() => jsonFileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                void handleJsonFile(e.dataTransfer.files?.[0]);
              }}
            >
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200">
                <Upload className="w-4 h-4" />
                <span>{t('Subir archivo .JSON o arrastrarlo aquí', 'Upload .JSON file or drag it here')}</span>
              </div>
            </div>

            <textarea
              rows={8}
              value={scriptJson}
              onChange={(e) => setScriptJson(e.target.value)}
              placeholder={t(
                'Pega aquí el guion en formato JSON devuelto por tu IA (empieza por {"schemaVersion": "3.0"...})',
                'Paste the JSON script returned by your AI here (starts with {"schemaVersion": "3.0"...})'
              )}
              className="cs-textarea"
            />

            {/* Instant validation feedback */}
            {parsedJsonState.kind === 'valid' && (
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                <Check className="w-4 h-4 shrink-0" />
                <span>
                  {t(
                    `JSON válido · ${parsedJsonState.parsed.parts.length} parte(s) · ${parsedJsonState.parsed.viralClips?.length || 0} clip(s) viral(es)`,
                    `Valid JSON · ${parsedJsonState.parsed.parts.length} part(s) · ${parsedJsonState.parsed.viralClips?.length || 0} viral clip(s)`
                  )}
                </span>
              </div>
            )}
            {parsedJsonState.kind === 'valid' && (() => {
              const viralIssues = (parsedJsonState.parsed.v3Issues ?? []).filter(isCineStudioV3ViralIssue);
              if (viralIssues.length === 0) return null;
              return (
                <div role="status" className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200">
                  <p className="font-semibold">
                    {t(
                      'Avisos de montaje viral (' + viralIssues.length + '): puedes importar el guion, pero revisa estas reglas.',
                      'Viral editing warnings (' + viralIssues.length + '): you can import the script, but review these rules.'
                    )}
                  </p>
                  <ul className="mt-2 max-h-48 list-disc space-y-1 overflow-y-auto pl-4">
                    {viralIssues.map((issue, index) => (
                      <li key={issue.code + '-' + index}>{issue.message}</li>
                    ))}
                  </ul>
                </div>
              );
            })()}
            {parsedJsonState.kind === 'valid' && <StudioTokenLabReview script={scriptJson} />}
            {parsedJsonState.kind === 'error' && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-rose-400">{parsedJsonState.message}</div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="cs-btn cs-btn-sm"
                    onClick={() => {
                      const repaired = tryAutoRepairJson(scriptJson);
                      setScriptJson(repaired);
                      notify(t('Limpieza automática aplicada al JSON.', 'Auto-cleanup applied to JSON.'));
                    }}
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>{t('Auto-reparar JSON', 'Auto-repair JSON')}</span>
                  </button>
                  <button
                    type="button"
                    className="cs-btn cs-btn-sm"
                    onClick={() =>
                      void copyText(
                        'fix-json',
                        t(
                          `El guion JSON que generaste tiene este error al validarlo: "${parsedJsonState.message}". Corrígelo y entrégamelo de nuevo como archivo .json descargable válido.`,
                          `The JSON script you generated failed validation with this error: "${parsedJsonState.message}". Fix it and return a valid downloadable .json file.`
                        ),
                        t('Prompt de corrección copiado para tu IA.', 'Fix prompt copied for your AI.')
                      )
                    }
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t('Copiar prompt de corrección', 'Copy fix prompt')}</span>
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={parsedJsonState.kind !== 'valid' || importing || analyzing}
              onClick={() => void handleImportAndBuild()}
              className={parsedJsonState.kind === 'valid' ? 'cs-btn cs-btn-primary w-full cs-desktop-action' : 'cs-btn w-full'}
            >
              {importing || analyzing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileJson className="w-4 h-4" />
              )}
              <span>
                {importing || analyzing
                  ? t('Montando proyecto…', 'Assembling project…')
                  : t('Montar Proyecto y Pasar a Vídeos →', 'Build Project & Go to Videos →')}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* ============================================================
          STEP 3: VÍDEOS & TIKTOK
      ============================================================ */}
      {step === 'videos' && hasV4View && activeProject && (
        <div className="cs-pill-strip cs-video-source-switch" role="group" aria-label={t('Tipo de proyecto', 'Project type')}>
          <button
            type="button"
            className={'cs-pill ' + (showAutoVideos ? 'is-active' : '')}
            aria-pressed={showAutoVideos}
            onClick={() => setVideosView('auto')}
          >
            {t('Generación automática', 'Automatic generation')}
          </button>
          <button
            type="button"
            className={'cs-pill ' + (!showAutoVideos ? 'is-active' : '')}
            aria-pressed={!showAutoVideos}
            onClick={() => setVideosView('manual')}
          >
            {t('Edición manual', 'Manual edit')}
          </button>
        </div>
      )}
      {step === 'videos' && showAutoVideos && (
        <div className="cs-v4-panel scroll-mt-24">
          {studioV4.pending && !studioV4.project ? (
            <section className="cs-panel cs-v4-loading" role="status">
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              <span>{t('Preparando tus vídeos…', 'Preparing your videos…')}</span>
            </section>
          ) : (
            <>
              {studioV4.pending && studioV4.project && !studioV4.running && (
                <p className="cs-v4-loading" role="status">
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>{t('Procesando…', 'Working…')}</span>
                </p>
              )}
              <StudioV4Panel studio={studioV4} defaultOpen hideDuplicateActions={Boolean(mobileDockAction)} />
            </>
          )}
          {!studioV4.pending && !studioV4.project && (
            <button type="button" className="cs-btn" onClick={() => setStep('movie')}>
              {t('Volver a Película', 'Back to Movie')}
            </button>
          )}
        </div>
      )}
      {step === 'videos' && activeProject && !showAutoVideos && (
        <section className="cs-studio-grid">
          {/* Left Sticky 9:16 Monitor */}
          <div className="space-y-3 cs-monitor">
            <div className="cs-monitor-frame">
              {activeMonitorVideo?.videoUrl ? (
                <video
                  key={activeMonitorVideo.videoUrl}
                  src={activeMonitorVideo.videoUrl}
                  controls
                  playsInline
                />
              ) : (
                <div className="p-6 text-center space-y-2">
                  <Film className="w-8 h-8 cs-muted mx-auto" />
                  <p className="text-xs font-semibold text-zinc-300">
                    {activeMonitorVideo?.title || activeProject.title}
                  </p>
                  <p className="text-xs cs-muted">
                    {t(
                      'Pulsa “Renderizar” para generar este vídeo 9:16 con subtítulos karaoke.',
                      'Click “Render” to generate this 9:16 video with karaoke subtitles.'
                    )}
                  </p>
                </div>
              )}

              {/* TikTok Safe Zone Overlay */}
              {showSafeZone && (
                <div className="pointer-events-none absolute inset-0 z-10">
                  <div
                    className="absolute inset-x-0 top-0 bg-rose-500/20 border-b border-dashed border-rose-400/70 flex items-end justify-center pb-1"
                    style={{ height: '11%' }}
                  >
                    <span className="text-xs font-bold uppercase tracking-wider text-rose-200">
                      {t('Barra superior TikTok', 'TikTok top bar')}
                    </span>
                  </div>
                  <div
                    className="absolute right-0 top-[11%] bottom-[24%] bg-rose-500/20 border-l border-dashed border-rose-400/70 flex items-center justify-center"
                    style={{ width: '16%' }}
                  >
                    <span className="text-xs font-bold uppercase text-rose-200 -rotate-90 whitespace-nowrap">
                      {t('Iconos', 'Icons')}
                    </span>
                  </div>
                  <div
                    className="absolute inset-x-0 bottom-0 bg-rose-500/20 border-t border-dashed border-rose-400/70 flex items-start justify-center pt-1"
                    style={{ height: '24%' }}
                  >
                    <span className="text-xs font-bold uppercase tracking-wider text-rose-200">
                      {t('Descripción TikTok', 'TikTok caption')}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={`cs-btn cs-btn-sm ${showSafeZone ? 'cs-btn-toggle' : ''}`}
                onClick={() => setShowSafeZone((v) => !v)}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{t('Zona TikTok', 'TikTok Zone')}</span>
              </button>
              {activeMonitorVideo?.videoUrl ? (
                <button
                  type="button"
                  className="cs-btn cs-btn-sm"
                  onClick={() =>
                    setQrModal({
                      title: activeMonitorVideo.title,
                      url: `${window.location.origin}${activeMonitorVideo.videoUrl}`,
                    })
                  }
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>{t('QR móvil', 'Mobile QR')}</span>
                </button>
              ) : (
                <a
                  href="https://www.tiktok.com/tiktokstudio/upload"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="cs-btn cs-btn-sm"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>TikTok Studio</span>
                </a>
              )}
            </div>

            {activeMonitorVideo?.videoUrl && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="cs-btn cs-btn-sm"
                  onClick={() =>
                    onPlayVideo(activeMonitorVideo.videoUrl!, {
                      title: activeMonitorVideo.title,
                      poster: activeProject.poster,
                    })
                  }
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{t('Pantalla llena', 'Fullscreen')}</span>
                </button>
                <a
                  href="https://www.tiktok.com/tiktokstudio/upload"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="cs-btn cs-btn-sm"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>TikTok Studio</span>
                </a>
              </div>
            )}
          </div>

          {/* Right Publishing & Render Deck */}
          <div className="space-y-5">
            {/* Master Render Header */}
            <div className="cs-panel space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="cs-heading truncate">{activeProject.title}</h2>
                  <p className="cs-sub">
                    {t(
                      `${partItems.length} parte(s) · ${viralClips.length} clip(s) viral(es)`,
                      `${partItems.length} part(s) · ${viralClips.length} viral clip(s)`
                    )}{' '}
                    ·{' '}
                    {activeProject.reframeMode === 'cinematic_hybrid'
                      ? t('Cine Híbrido 9:16', 'Cinematic Hybrid 9:16')
                      : activeProject.reframeMode}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isRendering ? (
                    <button
                      type="button"
                      className="cs-btn cs-btn-danger cs-desktop-action"
                      onClick={() => void cancelRender()}
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>{t('Cancelar', 'Cancel')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={renderStarting}
                      className={activeProject.outputs.zipUrl ? 'cs-btn' : 'cs-btn cs-btn-primary cs-desktop-action'}
                      onClick={() => void startRender({ renderScope: 'all' })}
                    >
                      {renderStarting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Play className="w-4 h-4" />
                      )}
                      <span>{t('Renderizar todo', 'Render all')}</span>
                    </button>
                  )}

                  {activeProject.outputs.zipUrl && (
                    <a
                      href={activeProject.outputs.zipUrl}
                      download
                      className={isRendering ? 'cs-btn' : 'cs-btn cs-btn-primary cs-desktop-action'}
                    >
                      <Download className="w-4 h-4" />
                      <span>{t('ZIP completo', 'Full ZIP')}</span>
                    </a>
                  )}
                </div>
              </div>

              {isRendering && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300 truncate">
                      {activeProject.statusMessage ||
                        t(
                          'Renderizando vídeo y sincronizando subtítulos…',
                          'Rendering video and syncing subtitles…'
                        )}
                    </span>
                    <span className="font-mono font-bold text-white tabular-nums">
                      {Math.round(activeProject.progressPct || 0)}%
                    </span>
                  </div>
                  <div className="cs-progress-track">
                    <div
                      className="cs-progress-fill"
                      style={{
                        width: `${Math.max(4, Math.min(100, activeProject.progressPct || 0))}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {(partItems.length > 0 || viralClips.length > 0) && (
              <div className="cs-pill-strip cs-output-tabs" role="group" aria-label={t('Tipo de vídeo', 'Video type')}>
                <button
                  type="button"
                  className={'cs-pill ' + (outputTab === 'part' ? 'is-active' : '')}
                  aria-pressed={outputTab === 'part'}
                  aria-controls="cs-output-recap"
                  disabled={partItems.length === 0}
                  onClick={() => {
                    if (outputTab !== 'part' || monitorSelection.kind !== 'part') {
                      setMonitorSelection({ kind: 'part', partNumber: partItems[0].partNumber });
                    }
                  }}
                >
                  {t('Resumen', 'Recap')} <span className="cs-pill-count">{partItems.length}</span>
                </button>
                <button
                  type="button"
                  className={'cs-pill ' + (outputTab === 'clip' ? 'is-active' : '')}
                  aria-pressed={outputTab === 'clip'}
                  aria-controls="cs-output-clips"
                  disabled={viralClips.length === 0}
                  onClick={() => {
                    if (outputTab !== 'clip' || monitorSelection.kind !== 'clip') {
                      setMonitorSelection({ kind: 'clip', clipId: viralClips[0].id });
                    }
                  }}
                >
                  Clips <span className="cs-pill-count">{viralClips.length}</span>
                </button>
              </div>
            )}

            {/* Recap Parts */}
            {partItems.length > 0 && outputTab === 'part' && (
              <div id="cs-output-recap" className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 px-1">
                  {t(`Partes del resumen (${partItems.length})`, `Recap parts (${partItems.length})`)}
                </h3>
                {partItems.map((item) => {
                  const isSelected =
                    monitorSelection.kind === 'part' &&
                    monitorSelection.partNumber === item.partNumber;
                  const seoBody = [item.description, item.hashtags.join(' ')]
                    .filter(Boolean)
                    .join('\n\n');
                  return (
                    <div
                      key={`part-${item.partNumber}`}
                      className={`cs-output-card space-y-3 ${isSelected ? 'is-selected' : ''}`}
                    >
                      <div className="cs-output-main">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white">
                              {t(`Parte ${item.partNumber}`, `Part ${item.partNumber}`)}
                            </span>
                            <span className="text-xs cs-muted tabular-nums">
                              {formatClock(item.rendered?.durationSec || item.estSec)}
                            </span>
                            {item.rendered ? (
                              <span className="text-xs font-semibold text-emerald-400">
                                {t('Listo', 'Ready')}{item.rendered.sizeBytes ? ` · ${formatMb(item.rendered.sizeBytes)}` : ''}
                              </span>
                            ) : (
                              <span className="text-xs cs-muted">{t('Sin renderizar', 'Not rendered')}</span>
                            )}
                          </div>
                          <div className="text-sm font-semibold text-zinc-200 truncate mt-0.5">
                            {item.hook}
                          </div>
                        </div>
                        <div className="cs-output-actions">
                          <button
                            type="button"
                            className="cs-btn cs-btn-sm"
                            onClick={() =>
                              setMonitorSelection({ kind: 'part', partNumber: item.partNumber })
                            }
                          >
                            <Play className="w-3 h-3" />
                            <span>{t('Ver', 'Preview')}</span>
                          </button>
                          {item.rendered?.videoUrl ? (
                              <a
                                href={item.rendered.videoUrl}
                                download={isEn ? `Part_${item.partNumber}.mp4` : `Parte_${item.partNumber}.mp4`}
                                className="cs-btn cs-btn-sm"
                              >
                                <Download className="w-3 h-3" />
                                <span>MP4</span>
                              </a>
                          ) : (
                            <button type="button" className="cs-btn cs-btn-sm" disabled>
                              <Download className="w-3 h-3" />
                              <span>MP4</span>
                            </button>
                          )}
                          {!item.rendered && (
                          <button
                            type="button"
                            disabled={isRendering || renderStarting}
                            className="cs-btn cs-btn-sm"
                            onClick={() =>
                              void startRender({
                                partNumber: item.partNumber,
                                renderScope: 'parts',
                              })
                            }
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>{item.rendered ? t('Re-render', 'Re-render') : t('Renderizar', 'Render')}</span>
                          </button>
                          )}
                        </div>
                      </div>
                      <details
                        className="cs-disclosure cs-output-details"
                        onToggle={(event) => {
                          if (event.currentTarget.open && !isSelected) setMonitorSelection({ kind: 'part', partNumber: item.partNumber });
                        }}
                      >
                        <summary>
                          <span className="inline-flex items-center gap-2">
                            {(hookBRenderingPart === item.partNumber || coverExportingPart === item.partNumber) && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                            {t('Más opciones y publicación', 'More options and publishing')}
                          </span>
                          <ChevronDown className="cs-disclosure-icon" size={16} aria-hidden="true" />
                        </summary>
                        <div className="cs-output-secondary">
                          {item.rendered && (
                                                    <button
                                                      type="button"
                                                      disabled={isRendering || renderStarting}
                                                      className="cs-btn cs-btn-sm"
                                                      onClick={() =>
                                                        void startRender({
                                                          partNumber: item.partNumber,
                                                          renderScope: 'parts',
                                                        })
                                                      }
                                                    >
                                                      <RefreshCw className="w-3 h-3" />
                                                      <span>{item.rendered ? t('Re-render', 'Re-render') : t('Renderizar', 'Render')}</span>
                                                    </button>
                          )}
                          {item.rendered?.videoUrl && (
                          <>
                          <button
                            type="button"
                            disabled={isRendering || hookBRenderingPart === item.partNumber}
                            className="cs-btn cs-btn-sm"
                            title={t(
                              'Generar variante Gancho B (reutiliza el cuerpo renderizado en ~8s)',
                              'Generate Hook B variant (reuses rendered body in ~8s)'
                            )}
                            onClick={async () => {
                              const res = await renderPartHookB(item.partNumber);
                              if (res.ok) {
                                notify(t(`Gancho B de Parte ${item.partNumber} listo.`, `Part ${item.partNumber} Hook B ready.`));
                              } else {
                                notify(res.error || t('No se pudo generar Gancho B.', 'Could not generate Hook B.'), true);
                              }
                            }}
                          >
                            {hookBRenderingPart === item.partNumber ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Wand2 className="w-3 h-3" />
                            )}
                            <span>{t('Gancho B', 'Hook B')}</span>
                          </button>
                          {item.rendered.hookBVideoUrl && (
                            <a
                              href={item.rendered.hookBVideoUrl}
                              download={isEn ? `Part_${item.partNumber}_HookB.mp4` : `Parte_${item.partNumber}_GanchoB.mp4`}
                              className="cs-btn cs-btn-sm"
                            >
                              <Download className="w-3 h-3" />
                              <span>MP4 B</span>
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={coverExportingPart === item.partNumber}
                            className="cs-btn cs-btn-sm"
                            title={t('Exportar portada 9:16 PNG lista para TikTok', 'Export TikTok-ready 9:16 PNG cover')}
                            onClick={async () => {
                              const res = await exportPartCoverPng(item.partNumber);
                              if (res.ok && res.coverPngUrl) {
                                const a = document.createElement('a');
                                a.href = res.coverPngUrl;
                                a.download =
                                  res.coverPngFileName ||
                                  (isEn ? `Cover_Part_${item.partNumber}.png` : `Portada_Parte_${item.partNumber}.png`);
                                document.body.appendChild(a);
                                a.click();
                                document.body.removeChild(a);
                                notify(
                                  t(
                                    `Portada PNG de Parte ${item.partNumber} descargada.`,
                                    `Part ${item.partNumber} PNG cover downloaded.`
                                  )
                                );
                              } else {
                                notify(
                                  res.error || t('No se pudo generar la portada PNG.', 'Could not generate the PNG cover.'),
                                  true
                                );
                              }
                            }}
                          >
                            {coverExportingPart === item.partNumber ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Download className="w-3 h-3" />
                            )}
                            <span>{t('Portada PNG', 'Cover PNG')}</span>
                          </button>
                          </>
                          )}
                        </div>
                        {isSelected && (
                          (seoBody || item.pinnedComment || item.revealComment) && (
                                                  <div className="pt-2.5 border-t border-white/[0.06] space-y-2">
                                                    {item.description && (
                                                      <p className="text-xs text-zinc-400 leading-relaxed">
                                                        {item.description}{' '}
                                                        <span className="cs-muted">{item.hashtags.join(' ')}</span>
                                                      </p>
                                                    )}
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                      {seoBody && (
                                                        <button
                                                          type="button"
                                                          className="cs-btn cs-btn-sm"
                                                          onClick={() =>
                                                            void copyText(
                                                              `p-seo-${item.partNumber}`,
                                                              seoBody,
                                                              t('Descripción y hashtags copiados.', 'Caption and hashtags copied.')
                                                            )
                                                          }
                                                        >
                                                          {copiedKey === `p-seo-${item.partNumber}` ? (
                                                            <Check className="w-3 h-3 text-emerald-400" />
                                                          ) : (
                                                            <Copy className="w-3 h-3" />
                                                          )}
                                                          <span>{t('Copiar descripción + #', 'Copy caption + #')}</span>
                                                        </button>
                                                      )}
                                                      {item.pinnedComment && (
                                                        <button
                                                          type="button"
                                                          className="cs-btn cs-btn-sm"
                                                          onClick={() =>
                                                            void copyText(
                                                              `p-pin-${item.partNumber}`,
                                                              item.pinnedComment,
                                                              t('Comentario fijado copiado.', 'Pinned comment copied.')
                                                            )
                                                          }
                                                        >
                                                          {copiedKey === `p-pin-${item.partNumber}` ? (
                                                            <Check className="w-3 h-3 text-emerald-400" />
                                                          ) : (
                                                            <Copy className="w-3 h-3" />
                                                          )}
                                                          <span>{t('Comentario fijado', 'Pinned comment')}</span>
                                                        </button>
                                                      )}
                                                      {item.revealComment && (
                                                        <button
                                                          type="button"
                                                          className="cs-btn cs-btn-sm"
                                                          onClick={() =>
                                                            void copyText(
                                                              `p-rev-${item.partNumber}`,
                                                              item.revealComment,
                                                              t('Comentario revelación copiado.', 'Reveal comment copied.')
                                                            )
                                                          }
                                                        >
                                                          {copiedKey === `p-rev-${item.partNumber}` ? (
                                                            <Check className="w-3 h-3 text-emerald-400" />
                                                          ) : (
                                                            <Copy className="w-3 h-3" />
                                                          )}
                                                          <span>{t('Revelar título', 'Reveal title')}</span>
                                                        </button>
                                                      )}
                                                    </div>
                                                  </div>
                                                )
                        )}
                      </details>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Standalone Viral Clips */}
            {viralClips.length > 0 && outputTab === 'clip' && (
              <div id="cs-output-clips" className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider cs-muted px-1 flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5" />
                  <span>{t(`Clips Virales Independientes (${viralClips.length})`, `Standalone Viral Clips (${viralClips.length})`)}</span>
                </h3>
                {viralClips.map((clip) => {
                  const out = activeProject.outputs.viralClips?.find(
                    (o) => o.id === clip.id || o.rank === clip.rank
                  );
                  const isSelected =
                    monitorSelection.kind === 'clip' && monitorSelection.clipId === clip.id;
                  const isThisBusy = renderingViralClipId === clip.id;
                  const desc = out?.tiktokDescription || clip.tiktok?.description || '';
                  const tags = out?.tiktokHashtags || clip.tiktok?.hashtags || [];
                  const pin = out?.pinnedComment || clip.tiktok?.pinnedComment || '';
                  const rev = out?.revealComment || clip.tiktok?.revealComment || '';
                  const seoBody = [desc, tags.join(' ')].filter(Boolean).join('\n\n');

                  return (
                    <div
                      key={clip.id}
                      className={`cs-output-card space-y-3 ${isSelected ? 'is-selected' : ''}`}
                    >
                      <div className="cs-output-main">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white">
                              Clip #{clip.rank}
                            </span>
                            <span className="text-xs cs-muted tabular-nums">
                              {formatClock(out?.durationSec || DEFAULT_CINESTUDIO_CONTENT_PLAN.viralClipDurationSec)}
                            </span>
                            {out ? (
                              <span className="text-xs font-semibold text-emerald-400">
                                {t('Listo', 'Ready')}
                              </span>
                            ) : (
                              <span className="text-xs cs-muted">{t('Sin renderizar', 'Not rendered')}</span>
                            )}
                          </div>
                          <div className="text-sm font-semibold text-zinc-100 truncate mt-0.5">
                            {clip.hookTitle || clip.title}
                          </div>
                        </div>
                        <div className="cs-output-actions">
                          <button
                            type="button"
                            className="cs-btn cs-btn-sm"
                            onClick={() =>
                              setMonitorSelection({ kind: 'clip', clipId: clip.id })
                            }
                          >
                            <Play className="w-3 h-3" />
                            <span>{t('Ver', 'Preview')}</span>
                          </button>
                          {out?.videoUrl ? (
                            <a
                              href={out.videoUrl}
                              download={isEn ? `Viral_Clip_${clip.rank}.mp4` : `Clip_Viral_${clip.rank}.mp4`}
                              className="cs-btn cs-btn-sm"
                            >
                              <Download className="w-3 h-3" />
                              <span>MP4</span>
                            </a>
                          ) : (
                            <button type="button" className="cs-btn cs-btn-sm" disabled>
                              <Download className="w-3 h-3" />
                              <span>MP4</span>
                            </button>
                          )}
                          {!out && (
                          <button
                            type="button"
                            disabled={isRendering || isThisBusy}
                            className="cs-btn cs-btn-sm"
                            onClick={() => {
                              setMonitorSelection({ kind: 'clip', clipId: clip.id });
                              void renderViralClip(clip.id);
                            }}
                          >
                            {isThisBusy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Flame className="w-3 h-3" />
                            )}
                            <span>{out ? t('Re-render', 'Re-render') : t('Renderizar', 'Render')}</span>
                          </button>
                          )}
                        </div>
                      </div>
                      <details
                        className="cs-disclosure cs-output-details"
                        onToggle={(event) => {
                          if (event.currentTarget.open && !isSelected) setMonitorSelection({ kind: 'clip', clipId: clip.id });
                        }}
                      >
                        <summary>
                          <span className="inline-flex items-center gap-2">
                            {isThisBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                            {t('Más opciones y publicación', 'More options and publishing')}
                          </span>
                          <ChevronDown className="cs-disclosure-icon" size={16} aria-hidden="true" />
                        </summary>
                        <div className="cs-output-secondary">
                          {out && (
                                                    <button
                                                      type="button"
                                                      disabled={isRendering || isThisBusy}
                                                      className="cs-btn cs-btn-sm"
                                                      onClick={() => {
                                                        setMonitorSelection({ kind: 'clip', clipId: clip.id });
                                                        void renderViralClip(clip.id);
                                                      }}
                                                    >
                                                      {isThisBusy ? (
                                                        <Loader2 className="w-3 h-3 animate-spin" />
                                                      ) : (
                                                        <Flame className="w-3 h-3" />
                                                      )}
                                                      <span>{out ? t('Re-render', 'Re-render') : t('Renderizar', 'Render')}</span>
                                                    </button>
                          )}
                        </div>
                        {isSelected && (
                          (seoBody || pin || rev) && (
                                                  <div className="pt-2.5 border-t border-white/[0.06] space-y-2">
                                                    {desc && (
                                                      <p className="text-xs text-zinc-400 leading-relaxed">
                                                        {desc} <span className="cs-muted">{tags.join(' ')}</span>
                                                      </p>
                                                    )}
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                      {seoBody && (
                                                        <button
                                                          type="button"
                                                          className="cs-btn cs-btn-sm"
                                                          onClick={() =>
                                                            void copyText(
                                                              `c-seo-${clip.id}`,
                                                              seoBody,
                                                              t('Descripción y hashtags del clip copiados.', 'Clip caption and hashtags copied.')
                                                            )
                                                          }
                                                        >
                                                          {copiedKey === `c-seo-${clip.id}` ? (
                                                            <Check className="w-3 h-3 text-emerald-400" />
                                                          ) : (
                                                            <Copy className="w-3 h-3" />
                                                          )}
                                                          <span>{t('Copiar descripción + #', 'Copy caption + #')}</span>
                                                        </button>
                                                      )}
                                                      {pin && (
                                                        <button
                                                          type="button"
                                                          className="cs-btn cs-btn-sm"
                                                          onClick={() =>
                                                            void copyText(
                                                              `c-pin-${clip.id}`,
                                                              pin,
                                                              t('Comentario fijado copiado.', 'Pinned comment copied.')
                                                            )
                                                          }
                                                        >
                                                          {copiedKey === `c-pin-${clip.id}` ? (
                                                            <Check className="w-3 h-3 text-emerald-400" />
                                                          ) : (
                                                            <Copy className="w-3 h-3" />
                                                          )}
                                                          <span>{t('Comentario fijado', 'Pinned comment')}</span>
                                                        </button>
                                                      )}
                                                      {rev && (
                                                        <button
                                                          type="button"
                                                          className="cs-btn cs-btn-sm"
                                                          onClick={() =>
                                                            void copyText(
                                                              `c-rev-${clip.id}`,
                                                              rev,
                                                              t('Comentario revelación copiado.', 'Reveal comment copied.')
                                                            )
                                                          }
                                                        >
                                                          {copiedKey === `c-rev-${clip.id}` ? (
                                                            <Check className="w-3 h-3 text-emerald-400" />
                                                          ) : (
                                                            <Copy className="w-3 h-3" />
                                                          )}
                                                          <span>{t('Revelar título', 'Reveal title')}</span>
                                                        </button>
                                                      )}
                                                    </div>
                                                  </div>
                                                )
                        )}
                      </details>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Editable Mini-Timeline (Step 3) */}
            {activeProject.scenes.length > 0 && (
              <details className="cs-panel">
                <summary className="text-xs font-semibold text-zinc-200 hover:text-white cursor-pointer flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2">
                    <Film className="w-3.5 h-3.5 cs-muted" />
                    <span>{t(`Mini-timeline editable (${activeProject.scenes.length} escenas)`, `Editable mini-timeline (${activeProject.scenes.length} scenes)`)}</span>
                  </span>
                  <span className="text-xs cs-muted">{t('Toca para ajustar texto o cortes', 'Tap to adjust text or cuts')}</span>
                </summary>
                <div className="pt-4 space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {activeProject.scenes.map((sc, sIdx) => {
                    const isClip = Boolean(sc.keepOriginalDialogue && !sc.narrationText?.trim());
                    return (
                      <div
                        key={sc.id}
                        className="p-3 rounded-xl border space-y-2"
                        style={{ background: 'var(--cs-bg)', borderColor: 'var(--cs-border)' }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs">
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold ${
                                isClip
                                  ? 'bg-white/10 text-zinc-200'
                                  : 'bg-white/10 text-zinc-200'
                              }`}
                            >
                              {isClip ? 'CLIP' : t('VOZ', 'VOICE')} · #{sIdx + 1}
                            </span>
                            <span className="font-mono text-zinc-400 tabular-nums">
                              {formatClock(sc.sourceStartSec)} ({sc.sourceDurationSec.toFixed(1)}s)
                            </span>
                          </div>
                          <div className="cs-timeline-controls flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              title={t('Adelantar inicio 0.5s', 'Shift start 0.5s earlier')}
                              className="cs-btn cs-btn-sm"
                              style={{ minHeight: 30, padding: '0 8px' }}
                              onClick={() => {
                                const updated = activeProject.scenes.map((item) =>
                                  item.id === sc.id
                                    ? {
                                        ...item,
                                        sourceStartSec: Math.max(0, Number((item.sourceStartSec - 0.5).toFixed(2))),
                                      }
                                    : item
                                );
                                void patchProject({ scenes: updated });
                              }}
                            >
                              -0.5s
                            </button>
                            <button
                              type="button"
                              title={t('Retrasar inicio 0.5s', 'Shift start 0.5s later')}
                              className="cs-btn cs-btn-sm"
                              style={{ minHeight: 30, padding: '0 8px' }}
                              onClick={() => {
                                const updated = activeProject.scenes.map((item) =>
                                  item.id === sc.id
                                    ? {
                                        ...item,
                                        sourceStartSec: Number((item.sourceStartSec + 0.5).toFixed(2)),
                                      }
                                    : item
                                );
                                void patchProject({ scenes: updated });
                              }}
                            >
                              +0.5s
                            </button>
                            <button
                              type="button"
                              title={t('Subir escena', 'Move scene up')}
                              disabled={sIdx === 0}
                              className="cs-btn cs-btn-sm"
                              style={{ minHeight: 30, padding: '0 8px' }}
                              onClick={() => void moveScene(sc.id, 'left')}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              title={t('Bajar escena', 'Move scene down')}
                              disabled={sIdx === activeProject.scenes.length - 1}
                              className="cs-btn cs-btn-sm"
                              style={{ minHeight: 30, padding: '0 8px' }}
                              onClick={() => void moveScene(sc.id, 'right')}
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              title={t('Eliminar escena', 'Delete scene')}
                              className="p-1.5 rounded-lg cs-muted hover:text-rose-400 cursor-pointer"
                              onClick={() => void deleteScene(sc.id)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <input
                          type="text"
                          defaultValue={isClip ? sc.subtitleText || sc.dialogueLine || '' : sc.narrationText || ''}
                          onBlur={(e) => {
                            const nextVal = e.target.value.trim();
                            const curVal = isClip
                              ? (sc.subtitleText || sc.dialogueLine || '').trim()
                              : (sc.narrationText || '').trim();
                            if (nextVal === curVal) return;
                            const updated = activeProject.scenes.map((item) =>
                              item.id === sc.id
                                ? isClip
                                  ? { ...item, subtitleText: nextVal, dialogueLine: nextVal }
                                  : { ...item, narrationText: nextVal, subtitleText: nextVal }
                                : item
                            );
                            void patchProject({ scenes: updated });
                            notify(
                              t(
                                'Escena actualizada. Pulsa Re-render para aplicar.',
                                'Scene updated. Click Re-render to apply.'
                              )
                            );
                          }}
                          placeholder={
                            isClip
                              ? t('Subtítulo de respaldo del clip…', 'Fallback clip subtitle…')
                              : t('Texto del narrador…', 'Narrator script…')
                          }
                          className="cs-input"
                          style={{ padding: '7px 10px', fontSize: 13 }}
                        />
                      </div>
                    );
                  })}
                </div>
              </details>
            )}

            {/* Optional Advanced Drawer: Visual Style & Whisper Subtitle Workbench */}
            <details className="cs-panel">
              <summary className="text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>
                  {t(
                    'Ajustes rápidos de estilo y subtítulos',
                    'Quick style and subtitle settings'
                  )}
                </span>
              </summary>
              <div className="pt-4 space-y-4">
                <div className="cs-style-grid">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-zinc-400">{t('Encuadre', 'Framing')}</label>
                    <select
                      className="cs-select"
                      value={activeProject.reframeMode}
                      onChange={(e) =>
                        void patchProject({
                          reframeMode: e.target.value as CineStudioReframeMode,
                        })
                      }
                    >
                      {REFRAME_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {isEn ? o.label.en : o.label.es}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-zinc-400">{t('Subtítulos', 'Subtitles')}</label>
                    <select
                      className="cs-select"
                      value={activeProject.subtitlePreset}
                      onChange={(e) =>
                        void patchProject({
                          subtitlePreset: e.target.value as CineStudioSubtitlePreset,
                        })
                      }
                    >
                      {SUBTITLE_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {isEn ? o.label.en : o.label.es}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-zinc-400">{t('Color', 'Color')}</label>
                    <select
                      className="cs-select"
                      value={activeProject.colorGrade}
                      onChange={(e) =>
                        void patchProject({ colorGrade: e.target.value as CineStudioColorGrade })
                      }
                    >
                      {COLOR_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {isEn ? o.label.en : o.label.es}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-zinc-400">{t('Música', 'Music')}</label>
                    <select
                      className="cs-select"
                      value={activeProject.musicMood || 'none'}
                      onChange={(e) =>
                        void patchProject({ musicMood: e.target.value as CineStudioMusicMood })
                      }
                    >
                      {MUSIC_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {isEn ? o.label.en : o.label.es}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <StudioHookSoundPicker
                  value={activeProject.sfxEnabled === false ? 'none' : activeProject.hookSoundId}
                  volume={activeProject.sfxVolume ?? 0.42}
                  onChange={(nextId) =>
                    void patchProject({
                      hookSoundId: nextId,
                      sfxEnabled: nextId !== 'none',
                    })
                  }
                  onVolumeChange={(nextVolume) => void patchProject({ sfxVolume: nextVolume })}
                  onNotify={notify}
                />

                <StudioSubtitleWorkbench
                  project={activeProject}
                  selectedScene={activeProject.scenes[0] || null}
                  onPatchProject={(patch) => void patchProject(patch)}
                  onProjectReplaced={() => void selectProject(activeProject.id)}
                  notify={(msg) => notify(msg)}
                />
              </div>
            </details>
          </div>
        </section>
      )}

      {/* STICKY MOBILE THUMB DOCK (< 960px only) */}
      {mobileDockAction && (
        <div className="cs-mobile-dock">
          {mobileDockAction}
        </div>
      )}

      {/* QR Mobile Download Modal */}
      {qrModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setQrModal(null)}
        >
          <div
            className="cs-panel w-full max-w-sm space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white truncate">{qrModal.title}</h3>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-white p-3 rounded-xl inline-block mx-auto">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(qrModal.url)}`}
                alt={t('Código QR para descargar en el móvil', 'QR code to download on mobile')}
                width={220}
                height={220}
                className="block"
              />
            </div>
            <p className="text-xs text-zinc-400">
              {t(
                'Escanea con la cámara de tu móvil para descargar el MP4 directamente y subirlo a TikTok.',
                'Scan with your phone camera to download the MP4 directly and upload it to TikTok.'
              )}
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                className="cs-btn cs-btn-sm"
                onClick={() =>
                  void copyText(
                    'qr-link',
                    qrModal.url,
                    t('Enlace de descarga copiado.', 'Download link copied.')
                  )
                }
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{t('Copiar enlace', 'Copy link')}</span>
              </button>
              <a href={qrModal.url} download className="cs-btn cs-btn-primary cs-btn-sm">
                <Download className="w-3.5 h-3.5" />
                <span>{t('Descargar', 'Download')}</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
    </CineStudioLangProvider>
  );
};
