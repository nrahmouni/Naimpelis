import { StudioTokenLabReview } from './StudioTokenLabReview';
import { buildTokenLabStudioPrompt } from '../../../shared/cineStudioTokenLabPrompt';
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
  | 'recap_5_parts'
  | 'marathon_5x90'
  | 'creator_90_pack'
  | 'clips_mega_5';

interface ProbedMovieMeta {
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

const PRESETS: Array<{
  id: ContentPresetId;
  label: string;
  desc: string;
  badge?: string;
  includeRecap: boolean;
  includeClips: boolean;
  partCount: 1 | 2 | 3 | 4 | 5 | 6;
  partDurationSec: number;
  clipCount: 1 | 2 | 3 | 4 | 5;
  clipDurationSec: 25 | 35 | 45 | 60;
  exportProfile: 'viral_growth_55s' | 'viral_standard_75s' | 'classic';
}> = [
  {
    id: 'express',
    label: 'Express 1+1',
    desc: '1 parte (≥55s) + 1 clip viral',
    includeRecap: true,
    includeClips: true,
    partCount: 1,
    partDurationSec: 55,
    clipCount: 1,
    clipDurationSec: 35,
    exportProfile: 'viral_growth_55s',
  },
  {
    id: 'pack_viral',
    label: 'Pack Viral',
    desc: '3 partes (≥55s) + 3 clips virales',
    includeRecap: true,
    includeClips: true,
    partCount: 3,
    partDurationSec: 55,
    clipCount: 3,
    clipDurationSec: 35,
    exportProfile: 'viral_growth_55s',
  },
  {
    id: 'clips_only',
    label: 'Solo Clips',
    desc: 'Top 3 escenas virales (≥35s)',
    includeRecap: false,
    includeClips: true,
    partCount: 1,
    partDurationSec: 55,
    clipCount: 3,
    clipDurationSec: 35,
    exportProfile: 'viral_growth_55s',
  },
  {
    id: 'recap_only',
    label: 'Solo Resumen',
    desc: '3 partes narradas (≥55s)',
    includeRecap: true,
    includeClips: false,
    partCount: 3,
    partDurationSec: 55,
    clipCount: 1,
    clipDurationSec: 35,
    exportProfile: 'viral_growth_55s',
  },
  {
    id: 'recap_5_parts',
    label: 'Resumen 5 Partes',
    desc: '5 partes narradas (≥65s c/u)',
    badge: '+1 min',
    includeRecap: true,
    includeClips: false,
    partCount: 5,
    partDurationSec: 65,
    clipCount: 1,
    clipDurationSec: 35,
    exportProfile: 'viral_standard_75s',
  },
  {
    id: 'marathon_5x90',
    label: 'Resumen 5×90s Pro',
    desc: '5 partes largas (≥90s c/u)',
    badge: '90s · RPM',
    includeRecap: true,
    includeClips: false,
    partCount: 5,
    partDurationSec: 90,
    clipCount: 1,
    clipDurationSec: 45,
    exportProfile: 'classic',
  },
  {
    id: 'creator_90_pack',
    label: 'Pack 90s + Clips',
    desc: '3 partes (≥90s) + 3 clips (≥45s)',
    badge: 'Creator',
    includeRecap: true,
    includeClips: true,
    partCount: 3,
    partDurationSec: 90,
    clipCount: 3,
    clipDurationSec: 45,
    exportProfile: 'classic',
  },
  {
    id: 'clips_mega_5',
    label: 'Mega Clips 5×60s',
    desc: '5 escenas virales largas (≥60s)',
    badge: '5 clips',
    includeRecap: false,
    includeClips: true,
    partCount: 1,
    partDurationSec: 65,
    clipCount: 5,
    clipDurationSec: 60,
    exportProfile: 'viral_standard_75s',
  },
];

const REFRAME_OPTIONS: Array<{ id: CineStudioReframeMode; label: string }> = [
  { id: 'cinematic_hybrid', label: 'Cine Híbrido 9:16 (Recomendado)' },
  { id: 'full_vertical', label: 'Vertical Pantalla Completa' },
  { id: 'letterbox_blur', label: 'Horizontal con Fondo Difuminado' },
  { id: 'letterbox_black', label: 'Horizontal con Barras Negras' },
];

const SUBTITLE_OPTIONS: Array<{ id: CineStudioSubtitlePreset; label: string }> = [
  { id: 'viral_karaoke', label: 'Karaoke Viral (Amarillo Pop)' },
  { id: 'mrbeast_style', label: 'MrBeast Bold (Mayúsculas)' },
  { id: 'word_pop', label: 'Word Pop Eléctrico' },
  { id: 'clean_white', label: 'Blanco Limpio Cine' },
  { id: 'none', label: 'Sin subtítulos' },
];

const COLOR_OPTIONS: Array<{ id: CineStudioColorGrade; label: string }> = [
  { id: 'topaz_4k_crisp', label: 'Nitidez HDR 4K' },
  { id: 'none', label: 'Original limpio' },
  { id: 'teal_orange', label: 'Cine Teal & Orange' },
  { id: 'vibrant_hdr', label: 'HDR Vivo' },
  { id: 'dark_thriller', label: 'Thriller Oscuro' },
];

const MUSIC_OPTIONS: Array<{ id: CineStudioMusicMood; label: string }> = [
  { id: 'none', label: 'Sin música de fondo' },
  { id: 'dark_tension', label: 'Tensión / Suspense' },
  { id: 'dark_thriller', label: 'Thriller Oscuro' },
  { id: 'epic_orchestral', label: 'Cine Épico' },
  { id: 'emotional_drama', label: 'Emotiva / Drama' },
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
  onPlayVideo,
}) => {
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

  // Navigation & UI state
  const [step, setStep] = useState<StudioStep>('movie');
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

  const [presetId, setPresetId] = useState<ContentPresetId>('express');
  const [preferLang, setPreferLang] = useState<'ES' | 'LAT' | 'EN'>('ES');
  const [voiceId, setVoiceId] = useState<string>(() => defaultVoiceForLang('ES', 'es-ES'));
  const [reframeMode, setReframeMode] = useState<CineStudioReframeMode>('cinematic_hybrid');
  const [subtitlePreset, setSubtitlePreset] = useState<CineStudioSubtitlePreset>('viral_karaoke');
  const [musicMood, setMusicMood] = useState<CineStudioMusicMood>('dark_tension');
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [hookSoundId, setHookSoundId] = useState<CineStudioHookSoundId>(DEFAULT_HOOK_SOUND_ID);
  const [sfxVolume, setSfxVolume] = useState<number>(0.42);
  const [resolution, setResolution] = useState<CineStudioResolution>('720p');
  const [hideMovieTitleInSeo, setHideMovieTitleInSeo] = useState(true);
  const [spoilerFree, setSpoilerFree] = useState(false);

  // Probed metadata & SRT
  const [probing, setProbing] = useState(false);
  const [probedMeta, setProbedMeta] = useState<ProbedMovieMeta | null>(null);
  const [selectedSourceUrl, setSelectedSourceUrl] = useState('');
  const [customDirectUrl, setCustomDirectUrl] = useState('');
  const [srtStatus, setSrtStatus] = useState<'idle' | 'loading' | 'ready' | 'none'>('idle');
  const [srtFile, setSrtFile] = useState<{ movieKey: string; name: string; content: string } | null>(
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
        notify('No se pudo copiar al portapapeles.', true);
      }
    },
    [notify]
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

  // Keep voice synced to language
  useEffect(() => {
    setVoiceId(defaultVoiceForLang(preferLang, dubbingVariant));
  }, [preferLang, dubbingVariant]);

  // Auto-probe video metadata + auto-load SRT when movie changes
  useEffect(() => {
    if (!chosenMovie || !movieKey) return;
    let cancelled = false;

    // 1) Probe video sources & duration
    probeAbortRef.current?.abort();
    const pCtrl = new AbortController();
    probeAbortRef.current = pCtrl;
    setProbing(true);
    void (async () => {
      try {
        const res = await fetch('/api/cinestudio/lightweight-probe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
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
            preferLang,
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
        if (cancelled || !res.ok) {
          if (!cancelled) setSrtStatus('none');
          return;
        }
        const data = (await res.json()) as { tracks?: RemoteSubtitleTrack[] };
        const tracks = Array.isArray(data.tracks)
          ? data.tracks.filter((t) => t && typeof t.url === 'string' && t.url.trim().length > 0)
          : [];
        if (tracks.length === 0) {
          if (!cancelled) setSrtStatus('none');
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
              if (!cancelled) {
                setSrtFile({
                  movieKey,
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
        if (!cancelled) setSrtStatus('none');
      } catch {
        if (!cancelled) setSrtStatus('none');
      }
    })();

    return () => {
      cancelled = true;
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
        notify('No se pudo reproducir la muestra de voz.', true);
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
      notify('Error reproduciendo la muestra de voz.', true);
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
          message: 'El JSON no contiene partes ni clips virales válidos.',
        };
      }
      return { kind: 'valid' as const, parsed };
    } catch (err) {
      return {
        kind: 'error' as const,
        message: err instanceof Error ? err.message : 'JSON inválido. Revisa la respuesta de tu IA.',
      };
    }
  }, [scriptJson]);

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
        notify(err.error || 'No se pudo generar el paquete.', true);
        return;
      }
      const blob = await res.blob();
      const safeBase =
        chosenMovie.title
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9_-]+/g, '_')
          .slice(0, 40) || 'pelicula';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `CineStudio_${safeBase}.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      triggerHaptic('light');
      notify(`Paquete .${format.toUpperCase()} descargado. Súbelo a tu IA externa y pega aquí el JSON.`);
    } catch {
      notify('Error de red generando el paquete.', true);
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
    await copyText('prompt', prompt, 'Prompt Maestro copiado al portapapeles.');
  };

  useEffect(() => () => amdRequest.current?.abort(), [movieKey]);

  const handleGenerateWithAmd = async () => {
    const options = buildCurrentPromptOptions();
    if (!options || amdRequest.current) return;
    const prompt = buildTokenLabStudioPrompt({
      ...options,
      partCount: options.partCount || 0,
      viralClipCount: options.viralClipCount || 0,
      viralClipDurationSec: options.viralClipDurationSec || 30,
      spoilerFree: Boolean(options.spoilerFree),
    }, currentSrt?.content || '');
    const controller = new AbortController();
    amdRequest.current = controller;
    setGeneratingWithAmd(true);
    try {
      const script = await requestTokenLabScript(prompt, controller.signal);
      if (!controller.signal.aborted) {
        if (latestScript.current !== scriptJson) {
          notify('Editaste el JSON durante la generación. Se conservó tu borrador.');
          return;
        }
        setScriptJson(script);
        notify('Guion AMD generado. Revisa el borrador antes de importarlo.');
      }
    } catch (error) {
      if (!controller.signal.aborted) notify(error instanceof Error ? error.message : 'Error de red con AMD.', true);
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
          : 'Genera, pega o sube primero un guion JSON.',
        true
      );
      return;
    }
    if (!chosenMovie && !activeProject) {
      notify('Selecciona primero una película en el Paso 1.', true);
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
          setStep('videos');
          notify('Guion JSON importado. Ya puedes renderizar tus vídeos.');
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
        setStep('videos');
        notify('Proyecto montado desde tu JSON. Pulsa Renderizar para generar los MP4.');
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
      notify(`Archivo "${file.name}" cargado.`);
    } catch {
      notify('No se pudo leer el archivo JSON.', true);
    }
  };

  // Load manual .srt file
  const handleSrtUpload = async (file: File | undefined) => {
    if (!file || !movieKey) return;
    try {
      const raw = await file.text();
      const converted = convertSubtitleToSrt(raw) || raw;
      setSrtFile({ movieKey, name: file.name, content: converted });
      setSrtStatus('ready');
      notify(`Subtítulos "${file.name}" cargados.`);
    } catch {
      notify('No se pudo leer el archivo de subtítulos.', true);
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
      const hook = rendered?.tiktokHook || meta?.hookTitle || social?.tiktokHook || `Parte ${partNumber}`;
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
  }, [activeProject]);

  const viralClips = useMemo(() => activeProject?.viralClips || [], [activeProject]);

  // Active video URL in the 9:16 monitor
  const activeMonitorVideo = useMemo(() => {
    if (!activeProject) return null;
    if (monitorSelection.kind === 'part') {
      const p = partItems.find((x) => x.partNumber === monitorSelection.partNumber) || partItems[0];
      if (!p) return null;
      return {
        title: `Parte ${p.partNumber} · ${p.hook}`,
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
      durationSec: out?.durationSec || 35,
    };
  }, [activeProject, monitorSelection, partItems, viralClips]);

  const isRendering =
    activeProject?.status === 'rendering' || activeProject?.status === 'analyzing';

  const hasOutputs =
    Boolean(activeProject) && (partItems.length > 0 || viralClips.length > 0);

  return (
    <div className="cs-studio">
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
              title="Comprobar estado del servidor Whisper"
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
                    ? 'Whisper'
                    : 'SRT'}
              </span>
            </button>
          </div>

          <button
            type="button"
            className="cs-btn cs-btn-sm"
            onClick={() => setProjectsOpen(true)}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Proyectos ({projects.length})</span>
          </button>
        </div>

        <nav className="cs-stepper" aria-label="Pasos de CineStudio">
          <button
            type="button"
            className={`cs-step-btn ${step === 'movie' ? 'is-active' : ''}`}
            onClick={() => setStep('movie')}
          >
            <span className="cs-step-num">1</span>
            <span>Película</span>
          </button>
          <button
            type="button"
            disabled={!chosenMovie && !activeProject}
            className={`cs-step-btn ${step === 'script' ? 'is-active' : ''}`}
            onClick={() => setStep('script')}
          >
            <span className="cs-step-num">2</span>
            <span>Guion IA</span>
          </button>
          <button
            type="button"
            disabled={!hasOutputs && !isRendering}
            className={`cs-step-btn ${step === 'videos' ? 'is-active' : ''}`}
            onClick={() => setStep('videos')}
          >
            <span className="cs-step-num">3</span>
            <span>Vídeos</span>
          </button>
        </nav>
      </header>

      {/* PROJECTS BOTTOM SHEET (Mobile) / MODAL (Desktop) */}
      {projectsOpen && (
        <div className="cs-sheet-backdrop" onClick={() => setProjectsOpen(false)}>
          <div className="cs-sheet space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">Tus proyectos ({projects.length})</h3>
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
              <span>Nuevo proyecto</span>
            </button>
            {projects.length === 0 ? (
              <p className="py-6 text-xs text-zinc-500 text-center">
                Aún no tienes proyectos guardados.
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
                          setStep('videos');
                        }}
                      >
                        <div className="text-sm font-semibold text-white truncate">{p.title}</div>
                        <div className="text-xs text-zinc-400">
                          {p.outputs.parts.length} partes · {p.outputs.viralClips?.length || 0}{' '}
                          clips · {p.status === 'completed' ? 'Listo' : p.status}
                        </div>
                      </button>
                      <button
                        type="button"
                        title="Eliminar proyecto"
                        onClick={() => void deleteProject(p.id)}
                        className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-white/[0.06] cursor-pointer"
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
            Cerrar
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
              <h1 className="cs-heading">Elige una película o serie</h1>
              <p className="cs-sub">
                Detectamos automáticamente la fuente de vídeo y los subtítulos para tu IA externa.
              </p>
            </div>
            <div className="cs-stepper cs-stepper-2">
              <button
                type="button"
                className={`cs-step-btn ${mediaKind === 'movie' ? 'is-active' : ''}`}
                onClick={() => {
                  setMediaKind('movie');
                  if (query.trim().length >= 2) void runSearch(query, 'movie');
                }}
              >
                Películas
              </button>
              <button
                type="button"
                className={`cs-step-btn ${mediaKind === 'tv' ? 'is-active' : ''}`}
                onClick={() => {
                  setMediaKind('tv');
                  if (query.trim().length >= 2) void runSearch(query, 'tv');
                }}
              >
                Series
              </button>
            </div>
          </div>

          {/* Search input */}
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                scheduleSearch(e.target.value);
              }}
              placeholder={
                mediaKind === 'tv'
                  ? 'Buscar serie (ej. Breaking Bad, Stranger Things)...'
                  : 'Buscar película (ej. Matrix, Interstellar, Origen)...'
              }
              className="cs-input"
              style={{ paddingLeft: 40, minHeight: 48 }}
            />
            {searching && (
              <Loader2 className="w-4 h-4 animate-spin text-zinc-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            )}
          </div>

          {/* Search results or trending suggestions */}
          {!chosenMovie && (hits.length > 0 || (query.trim().length < 2 && trendingHits.length > 0)) && (
            <div className="space-y-2.5">
              {hits.length === 0 && (
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  Populares ahora · desliza o toca para empezar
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
                      <img src={m.poster} alt={m.title} className="cs-movie-poster" loading="lazy" />
                    ) : (
                      <div className="cs-movie-poster flex items-center justify-center text-zinc-600">
                        <Film className="w-6 h-6" />
                      </div>
                    )}
                    <div className="p-2.5">
                      <div className="text-xs font-semibold text-white truncate">{m.title}</div>
                      <div className="text-[11px] text-zinc-500">{m.year || '—'}</div>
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
                className="flex flex-wrap items-center gap-4 p-4 rounded-2xl border"
                style={{ background: 'var(--cs-bg)', borderColor: 'var(--cs-border)' }}
              >
                {chosenMovie.poster && (
                  <img
                    src={chosenMovie.poster}
                    alt={chosenMovie.title}
                    className="w-14 h-20 object-cover rounded-lg shrink-0"
                  />
                )}
                <div className="flex-1 min-w-[200px] space-y-1.5">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-white truncate">
                      {chosenMovie.title}
                    </h2>
                    {chosenMovie.year && (
                      <span className="text-xs text-zinc-500">{chosenMovie.year}</span>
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
                        ? 'Detectando vídeo…'
                        : currentMeta?.durationMs
                          ? `${currentMeta.durationFormatted || formatMsToTimestamp(currentMeta.durationMs)} · ${currentMeta.fps || 24} fps`
                          : 'Fuente pendiente'}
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
                        ? 'Buscando .SRT…'
                        : currentSrt
                          ? 'Subtítulos .SRT listos'
                          : 'Sin .SRT (usará Whisper)'}
                    </span>
                  </div>

                  {mediaKind === 'tv' && (
                    <div className="flex items-center gap-2 pt-1">
                      <label className="text-xs text-zinc-400">Temporada</label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={season}
                        onChange={(e) => setSeason(Math.max(1, Number(e.target.value) || 1))}
                        className="cs-input"
                        style={{ width: 68, padding: '4px 8px', fontSize: 12 }}
                      />
                      <label className="text-xs text-zinc-400">Episodio</label>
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

                <div className="flex items-center gap-2">
                  <input
                    ref={srtFileInputRef}
                    type="file"
                    accept=".srt,.vtt"
                    className="hidden"
                    onChange={(e) => void handleSrtUpload(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    className="cs-btn cs-btn-sm"
                    onClick={() => srtFileInputRef.current?.click()}
                  >
                    <Subtitles className="w-3.5 h-3.5" />
                    <span>{currentSrt ? 'Cambiar .SRT' : 'Subir .SRT'}</span>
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
                            `SRT calibrado: offset ${res.srtOffsetMs ?? 0}ms · confianza ${Math.round((res.syncConfidence ?? 0) * 100)}%.`
                          );
                        } else {
                          notify(res.error || 'No se pudo calibrar el SRT automáticamente.', true);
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
                          ? 'Calibrando…'
                          : typeof syncConfidence === 'number'
                            ? `Sync ${Math.round(syncConfidence * 100)}%`
                            : 'Calibrar .SRT'}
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
                    Cambiar
                  </button>
                </div>
              </div>

              {/* Format presets */}
              <div className="space-y-2.5">
                <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                  Formato TikTok
                </label>
                <div className="cs-preset-grid">
                  {PRESETS.map((p) => (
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
                        <div className="text-sm font-bold text-white leading-tight">{p.label}</div>
                        {p.badge && (
                          <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30 shrink-0">
                            {p.badge}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-zinc-400 mt-1">{p.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Language & Voice */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-400">Idioma</label>
                  <select
                    className="cs-select"
                    value={preferLang}
                    onChange={(e) => setPreferLang(e.target.value as 'ES' | 'LAT' | 'EN')}
                  >
                    <option value="ES">Español (España)</option>
                    <option value="LAT">Español (Latino)</option>
                    <option value="EN">English</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-400">Voz del narrador</label>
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
                          {v.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      title="Escuchar muestra de voz"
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

              {/* Optional advanced drawer */}
              <div>
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white cursor-pointer"
                  onClick={() => setShowAdvancedStep1((v) => !v)}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{showAdvancedStep1 ? 'Ocultar ajustes' : 'Ajustes de vídeo, música y fuente'}</span>
                </button>

                {showAdvancedStep1 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4">
                    {currentMeta?.availableSources && currentMeta.availableSources.length > 1 && (
                      <div className="space-y-1.5 sm:col-span-2">
                        <label className="text-xs font-semibold text-zinc-400">
                          Fuente de vídeo ({currentMeta.availableSources.length})
                        </label>
                        <select
                          className="cs-select"
                          value={selectedSourceUrl}
                          onChange={(e) => setSelectedSourceUrl(e.target.value)}
                        >
                          {currentMeta.availableSources.map((src, i) => (
                            <option key={`${src.streamUrl}-${i}`} value={src.streamUrl}>
                              {src.label || src.providerName || `Fuente ${i + 1}`}{' '}
                              {src.lang ? `· ${src.lang}` : ''} {src.quality ? `· ${src.quality}` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="text-xs font-semibold text-zinc-400">
                        URL directa de vídeo (MP4 / MKV / M3U8 — opcional)
                      </label>
                      <input
                        type="url"
                        className="cs-input"
                        value={customDirectUrl}
                        onChange={(e) => setCustomDirectUrl(e.target.value)}
                        placeholder="https://.../pelicula.mp4 o .m3u8 (sobrescribe la fuente del catálogo)"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-zinc-400">Encuadre 9:16</label>
                      <select
                        className="cs-select"
                        value={reframeMode}
                        onChange={(e) => setReframeMode(e.target.value as CineStudioReframeMode)}
                      >
                        {REFRAME_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-zinc-400">Subtítulos</label>
                      <select
                        className="cs-select"
                        value={subtitlePreset}
                        onChange={(e) =>
                          setSubtitlePreset(e.target.value as CineStudioSubtitlePreset)
                        }
                      >
                        {SUBTITLE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-zinc-400">Música ambiental</label>
                      <select
                        className="cs-select"
                        value={musicMood}
                        onChange={(e) => setMusicMood(e.target.value as CineStudioMusicMood)}
                      >
                        {MUSIC_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-zinc-400">Resolución</label>
                      <select
                        className="cs-select"
                        value={resolution}
                        onChange={(e) => setResolution(e.target.value as CineStudioResolution)}
                      >
                        <option value="720p">720×1280 (Rápido · Recomendado)</option>
                        <option value="1080p">1080×1920 (Full HD)</option>
                      </select>
                    </div>
                    <div className="flex flex-col justify-end gap-2 pb-1 sm:col-span-2">
                      <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sfxEnabled}
                          onChange={(e) => setSfxEnabled(e.target.checked)}
                        />
                        <span>Efectos de sonido (impactos y transiciones SFX)</span>
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hideMovieTitleInSeo}
                          onChange={(e) => setHideMovieTitleInSeo(e.target.checked)}
                        />
                        <span>Ocultar título en descripción (gancho comentarios)</span>
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={spoilerFree}
                          onChange={(e) => setSpoilerFree(e.target.checked)}
                        />
                        <span>Sin spoilers del final</span>
                      </label>
                    </div>
                    <div className="sm:col-span-2 pt-1">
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
                  </div>
                )}
              </div>

              {/* Primary CTA */}
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  className="cs-btn cs-btn-primary"
                  onClick={() => {
                    triggerHaptic('light');
                    setStep('script');
                  }}
                >
                  <span>Continuar a Guion IA</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ============================================================
          STEP 2: GUION IA (EXPORT .MD + IMPORT .JSON IN ONE SCREEN)
      ============================================================ */}
      {step === 'script' && (
        <section className="cs-split-2">
          {/* Left: Export to External AI */}
          <div className="cs-panel space-y-5">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                Paso 2A
              </span>
              <h2 className="cs-heading mt-1">Genera tu guion</h2>
              <p className="cs-sub">
                Genera el JSON V3 aquí con AMD Token Lab y revísalo antes de importar. También puedes exportar el paquete.
              </p>
            </div>

            <button type="button" className="cs-btn cs-btn-primary w-full"
              disabled={!chosenMovie || generatingWithAmd || importing}
              onClick={() => void handleGenerateWithAmd()}>
              {generatingWithAmd && <Loader2 className="w-4 h-4 animate-spin" />}
              {generatingWithAmd ? 'Generando guion con AMD…' : 'Generar guion con AMD'}
            </button>
            {generatingWithAmd && <button type="button" className="cs-btn w-full"
              onClick={() => amdRequest.current?.abort()}>Cancelar generación</button>}

            {chosenMovie && (
              <div
                className="flex items-center gap-3 p-3 rounded-xl border"
                style={{ background: 'var(--cs-bg)', borderColor: 'var(--cs-border)' }}
              >
                {chosenMovie.poster && (
                  <img
                    src={chosenMovie.poster}
                    alt={chosenMovie.title}
                    className="w-10 h-14 object-cover rounded-md shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">{chosenMovie.title}</div>
                  <div className="text-xs text-zinc-400">
                    {activePreset.label} · {preferLang} ·{' '}
                    {currentSrt ? 'Con .SRT' : 'Sin .SRT'}
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={!chosenMovie || downloadingPack !== null}
                onClick={() => void handleDownloadPack('md')}
                className="cs-btn cs-btn-primary w-full"
              >
                {downloadingPack === 'md' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileText className="w-4 h-4" />
                )}
                <span>
                  {downloadingPack === 'md'
                    ? 'Generando paquete .MD…'
                    : 'Descargar Paquete .MD (Recomendado)'}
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
                  <span>{copiedKey === 'prompt' ? 'Copiado' : 'Copiar Prompt'}</span>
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
                  <span>Descargar .ZIP</span>
                </button>
              </div>
            </div>

            <ol className="text-xs text-zinc-400 space-y-1.5 list-decimal list-inside pt-1">
              <li>Sube el archivo .MD a tu IA y escribe “Ejecuta”.</li>
              <li>Copia el JSON V3 que te devuelva (o descárgalo como .json).</li>
              <li>Pégalo o arrástralo en el panel de la derecha.</li>
            </ol>
          </div>

          {/* Right: Import JSON from External AI */}
          <div className="cs-panel space-y-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                Paso 2B
              </span>
              <h2 className="cs-heading mt-1">Pega o sube el JSON V3</h2>
              <p className="cs-sub">
                CineStudio validará los tiempos, montará el proyecto y usará Whisper para sincronizar
                subtítulos.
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
                <span>Subir archivo .JSON o arrastrarlo aquí</span>
              </div>
            </div>

            <textarea
              rows={8}
              value={scriptJson}
              onChange={(e) => setScriptJson(e.target.value)}
              placeholder='Pega aquí el JSON V3 devuelto por tu IA (empieza por {"schemaVersion": "3.0"...})'
              className="cs-textarea"
            />

            {/* Instant validation feedback */}
            {parsedJsonState.kind === 'valid' && (
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                <Check className="w-4 h-4 shrink-0" />
                <span>
                  JSON válido · {parsedJsonState.parsed.parts.length} parte(s) ·{' '}
                  {parsedJsonState.parsed.viralClips?.length || 0} clip(s) viral(es)
                </span>
              </div>
            )}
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
                      notify('Limpieza automática aplicada al JSON.');
                    }}
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>Auto-reparar JSON</span>
                  </button>
                  <button
                    type="button"
                    className="cs-btn cs-btn-sm"
                    onClick={() =>
                      void copyText(
                        'fix-json',
                        `El JSON V3 que generaste tiene este error al validarlo: "${parsedJsonState.message}". Corrígelo y entrégamelo de nuevo como archivo .json descargable válido.`,
                        'Prompt de corrección copiado para tu IA.'
                      )
                    }
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar prompt de corrección</span>
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={parsedJsonState.kind !== 'valid' || importing || analyzing}
              onClick={() => void handleImportAndBuild()}
              className="cs-btn cs-btn-primary w-full"
            >
              {importing || analyzing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileJson className="w-4 h-4" />
              )}
              <span>
                {importing || analyzing
                  ? 'Montando proyecto…'
                  : 'Montar Proyecto y Pasar a Vídeos →'}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* ============================================================
          STEP 3: VÍDEOS & TIKTOK
      ============================================================ */}
      {step === 'videos' && activeProject && (
        <section className="cs-studio-grid">
          {/* Left Sticky 9:16 Monitor */}
          <div className="space-y-3 lg:sticky lg:top-4">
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
                  <Film className="w-8 h-8 text-zinc-600 mx-auto" />
                  <p className="text-xs font-semibold text-zinc-300">
                    {activeMonitorVideo?.title || activeProject.title}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Pulsa “Renderizar” para generar este vídeo 9:16 con subtítulos karaoke.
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
                    <span className="text-[9px] font-bold uppercase tracking-wider text-rose-200">
                      Barra superior TikTok
                    </span>
                  </div>
                  <div
                    className="absolute right-0 top-[11%] bottom-[24%] bg-rose-500/20 border-l border-dashed border-rose-400/70 flex items-center justify-center"
                    style={{ width: '16%' }}
                  >
                    <span className="text-[9px] font-bold uppercase text-rose-200 -rotate-90 whitespace-nowrap">
                      Iconos
                    </span>
                  </div>
                  <div
                    className="absolute inset-x-0 bottom-0 bg-rose-500/20 border-t border-dashed border-rose-400/70 flex items-start justify-center pt-1"
                    style={{ height: '24%' }}
                  >
                    <span className="text-[9px] font-bold uppercase tracking-wider text-rose-200">
                      Descripción TikTok
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={`cs-btn cs-btn-sm ${showSafeZone ? 'cs-btn-primary' : ''}`}
                onClick={() => setShowSafeZone((v) => !v)}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Zona TikTok</span>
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
                  <span>QR móvil</span>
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
                  <span>Pantalla llena</span>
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
                    {partItems.length} parte(s) · {viralClips.length} clip(s) viral(es) ·{' '}
                    {activeProject.reframeMode === 'cinematic_hybrid'
                      ? 'Cine Híbrido 9:16'
                      : activeProject.reframeMode}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isRendering ? (
                    <button
                      type="button"
                      className="cs-btn cs-btn-danger"
                      onClick={() => void cancelRender()}
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>Cancelar</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={renderStarting}
                      className="cs-btn cs-btn-primary"
                      onClick={() => void startRender({ renderScope: 'all' })}
                    >
                      {renderStarting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Play className="w-4 h-4" />
                      )}
                      <span>Renderizar todo</span>
                    </button>
                  )}

                  {activeProject.outputs.zipUrl && (
                    <a
                      href={activeProject.outputs.zipUrl}
                      download
                      className="cs-btn"
                    >
                      <Download className="w-4 h-4" />
                      <span>ZIP completo</span>
                    </a>
                  )}
                </div>
              </div>

              {isRendering && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300 truncate">
                      {activeProject.statusMessage || 'Renderizando vídeo y sincronizando Whisper…'}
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

            {/* Recap Parts */}
            {partItems.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 px-1">
                  Partes del resumen ({partItems.length})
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
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white">
                              Parte {item.partNumber}
                            </span>
                            <span className="text-xs text-zinc-500 tabular-nums">
                              {formatClock(item.rendered?.durationSec || item.estSec)}
                            </span>
                            {item.rendered ? (
                              <span className="text-[11px] font-semibold text-emerald-400">
                                Listo{item.rendered.sizeBytes ? ` · ${formatMb(item.rendered.sizeBytes)}` : ''}
                              </span>
                            ) : (
                              <span className="text-[11px] text-zinc-500">Sin renderizar</span>
                            )}
                          </div>
                          <div className="text-sm font-semibold text-zinc-200 truncate mt-0.5">
                            {item.hook}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            className="cs-btn cs-btn-sm"
                            onClick={() =>
                              setMonitorSelection({ kind: 'part', partNumber: item.partNumber })
                            }
                          >
                            <Play className="w-3 h-3" />
                            <span>Ver</span>
                          </button>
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
                            <span>{item.rendered ? 'Re-render' : 'Renderizar'}</span>
                          </button>
                          {item.rendered?.videoUrl && (
                            <>
                              <a
                                href={item.rendered.videoUrl}
                                download={`Parte_${item.partNumber}.mp4`}
                                className="cs-btn cs-btn-primary cs-btn-sm"
                              >
                                <Download className="w-3 h-3" />
                                <span>MP4</span>
                              </a>
                              <button
                                type="button"
                                disabled={isRendering || hookBRenderingPart === item.partNumber}
                                className="cs-btn cs-btn-sm"
                                title="Generar variante Gancho B (reutiliza el cuerpo renderizado en ~8s)"
                                onClick={async () => {
                                  const res = await renderPartHookB(item.partNumber);
                                  if (res.ok) {
                                    notify(`Gancho B de Parte ${item.partNumber} listo.`);
                                  } else {
                                    notify(res.error || 'No se pudo generar Gancho B.', true);
                                  }
                                }}
                              >
                                {hookBRenderingPart === item.partNumber ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Wand2 className="w-3 h-3" />
                                )}
                                <span>Gancho B</span>
                              </button>
                              {item.rendered.hookBVideoUrl && (
                                <a
                                  href={item.rendered.hookBVideoUrl}
                                  download={`Parte_${item.partNumber}_GanchoB.mp4`}
                                  className="cs-btn cs-btn-accent cs-btn-sm"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>MP4 B</span>
                                </a>
                              )}
                              <button
                                type="button"
                                disabled={coverExportingPart === item.partNumber}
                                className="cs-btn cs-btn-sm"
                                title="Exportar portada 9:16 PNG lista para TikTok"
                                onClick={async () => {
                                  const res = await exportPartCoverPng(item.partNumber);
                                  if (res.ok && res.coverPngUrl) {
                                    const a = document.createElement('a');
                                    a.href = res.coverPngUrl;
                                    a.download = res.coverPngFileName || `Portada_Parte_${item.partNumber}.png`;
                                    document.body.appendChild(a);
                                    a.click();
                                    document.body.removeChild(a);
                                    notify(`Portada PNG de Parte ${item.partNumber} descargada.`);
                                  } else {
                                    notify(res.error || 'No se pudo generar la portada PNG.', true);
                                  }
                                }}
                              >
                                {coverExportingPart === item.partNumber ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Download className="w-3 h-3" />
                                )}
                                <span>Portada PNG</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* 1-Click TikTok SEO Copy Strip */}
                      {(seoBody || item.pinnedComment || item.revealComment) && (
                        <div className="pt-2.5 border-t border-white/[0.06] space-y-2">
                          {item.description && (
                            <p className="text-xs text-zinc-400 leading-relaxed">
                              {item.description}{' '}
                              <span className="text-zinc-500">{item.hashtags.join(' ')}</span>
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
                                    'Descripción y hashtags copiados.'
                                  )
                                }
                              >
                                {copiedKey === `p-seo-${item.partNumber}` ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>Copiar descripción + #</span>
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
                                    'Comentario fijado copiado.'
                                  )
                                }
                              >
                                {copiedKey === `p-pin-${item.partNumber}` ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>Comentario fijado</span>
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
                                    'Comentario revelación copiado.'
                                  )
                                }
                              >
                                {copiedKey === `p-rev-${item.partNumber}` ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>Revelar título</span>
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

            {/* Standalone Viral Clips */}
            {viralClips.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 px-1 flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5" />
                  <span>Clips Virales Independientes ({viralClips.length})</span>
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
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-amber-400">
                              Clip #{clip.rank}
                            </span>
                            <span className="text-xs text-zinc-500 tabular-nums">
                              {formatClock(out?.durationSec || 35)}
                            </span>
                            {out ? (
                              <span className="text-[11px] font-semibold text-emerald-400">
                                Listo
                              </span>
                            ) : (
                              <span className="text-[11px] text-zinc-500">Sin renderizar</span>
                            )}
                          </div>
                          <div className="text-sm font-semibold text-zinc-100 truncate mt-0.5">
                            {clip.hookTitle || clip.title}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            className="cs-btn cs-btn-sm"
                            onClick={() =>
                              setMonitorSelection({ kind: 'clip', clipId: clip.id })
                            }
                          >
                            <Play className="w-3 h-3" />
                            <span>Ver</span>
                          </button>
                          <button
                            type="button"
                            disabled={isRendering || isThisBusy}
                            className="cs-btn cs-btn-accent cs-btn-sm"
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
                            <span>{out ? 'Re-render' : 'Renderizar'}</span>
                          </button>
                          {out?.videoUrl && (
                            <a
                              href={out.videoUrl}
                              download={`Clip_Viral_${clip.rank}.mp4`}
                              className="cs-btn cs-btn-primary cs-btn-sm"
                            >
                              <Download className="w-3 h-3" />
                              <span>MP4</span>
                            </a>
                          )}
                        </div>
                      </div>

                      {(seoBody || pin || rev) && (
                        <div className="pt-2.5 border-t border-white/[0.06] space-y-2">
                          {desc && (
                            <p className="text-xs text-zinc-400 leading-relaxed">
                              {desc} <span className="text-zinc-500">{tags.join(' ')}</span>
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
                                    'Descripción y hashtags del clip copiados.'
                                  )
                                }
                              >
                                {copiedKey === `c-seo-${clip.id}` ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>Copiar descripción + #</span>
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
                                    'Comentario fijado copiado.'
                                  )
                                }
                              >
                                {copiedKey === `c-pin-${clip.id}` ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>Comentario fijado</span>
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
                                    'Comentario revelación copiado.'
                                  )
                                }
                              >
                                {copiedKey === `c-rev-${clip.id}` ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>Revelar título</span>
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

            {/* Editable Mini-Timeline (Step 3) */}
            {activeProject.scenes.length > 0 && (
              <details className="cs-panel">
                <summary className="text-xs font-semibold text-zinc-200 hover:text-white cursor-pointer flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2">
                    <Film className="w-3.5 h-3.5 text-amber-400" />
                    <span>Mini-timeline editable ({activeProject.scenes.length} escenas)</span>
                  </span>
                  <span className="text-[11px] text-zinc-500">Toca para ajustar texto o cortes</span>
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
                          <div className="flex items-center gap-2 text-[11px]">
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold ${
                                isClip
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : 'bg-white/10 text-zinc-200'
                              }`}
                            >
                              {isClip ? 'CLIP' : 'VOZ'} · #{sIdx + 1}
                            </span>
                            <span className="font-mono text-zinc-400 tabular-nums">
                              {formatClock(sc.sourceStartSec)} ({sc.sourceDurationSec.toFixed(1)}s)
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              title="Adelantar inicio 0.5s"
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
                              title="Retrasar inicio 0.5s"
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
                              title="Subir escena"
                              disabled={sIdx === 0}
                              className="cs-btn cs-btn-sm"
                              style={{ minHeight: 30, padding: '0 8px' }}
                              onClick={() => void moveScene(sc.id, 'left')}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              title="Bajar escena"
                              disabled={sIdx === activeProject.scenes.length - 1}
                              className="cs-btn cs-btn-sm"
                              style={{ minHeight: 30, padding: '0 8px' }}
                              onClick={() => void moveScene(sc.id, 'right')}
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              title="Eliminar escena"
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 cursor-pointer"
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
                            notify('Escena actualizada. Pulsa Re-render para aplicar.');
                          }}
                          placeholder={isClip ? 'Subtítulo de respaldo del clip…' : 'Texto del narrador…'}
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
                <span>Ajustes rápidos de estilo y banco de subtítulos Whisper</span>
              </summary>
              <div className="pt-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-zinc-400">Encuadre</label>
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
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-zinc-400">Subtítulos</label>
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
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-zinc-400">Color</label>
                    <select
                      className="cs-select"
                      value={activeProject.colorGrade}
                      onChange={(e) =>
                        void patchProject({ colorGrade: e.target.value as CineStudioColorGrade })
                      }
                    >
                      {COLOR_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-zinc-400">Música</label>
                    <select
                      className="cs-select"
                      value={activeProject.musicMood || 'none'}
                      onChange={(e) =>
                        void patchProject({ musicMood: e.target.value as CineStudioMusicMood })
                      }
                    >
                      {MUSIC_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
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

      {/* STICKY MOBILE THUMB DOCK (< 960px) */}
      <div className="cs-mobile-dock">
        {step === 'movie' && (
          <button
            type="button"
            disabled={!chosenMovie}
            className="cs-btn cs-btn-primary w-full"
            onClick={() => {
              triggerHaptic('light');
              setStep('script');
            }}
          >
            <span>{chosenMovie ? `Continuar con ${chosenMovie.title}` : 'Elige una película arriba'}</span>
            {chosenMovie && <ArrowRight className="w-4 h-4 shrink-0" />}
          </button>
        )}
        {step === 'script' && (
          <>
            <button
              type="button"
              disabled={!chosenMovie || downloadingPack !== null}
              className="cs-btn shrink-0"
              onClick={() => void handleDownloadPack('md')}
            >
              {downloadingPack === 'md' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
              <span>.MD</span>
            </button>
            <button
              type="button"
              disabled={parsedJsonState.kind !== 'valid' || importing || analyzing}
              className="cs-btn cs-btn-primary flex-1"
              onClick={() => void handleImportAndBuild()}
            >
              {importing || analyzing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileJson className="w-4 h-4" />
              )}
              <span>{importing || analyzing ? 'Montando…' : 'Montar y Vídeos →'}</span>
            </button>
          </>
        )}
        {step === 'videos' && activeProject && (
          isRendering ? (
            <button
              type="button"
              className="cs-btn cs-btn-danger w-full"
              onClick={() => void cancelRender()}
            >
              <Square className="w-3.5 h-3.5" />
              <span>Cancelar ({Math.round(activeProject.progressPct || 0)}%)</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={renderStarting}
                className="cs-btn cs-btn-primary flex-1"
                onClick={() => void startRender({ renderScope: 'all' })}
              >
                {renderStarting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
                <span>Renderizar todo</span>
              </button>
              {activeProject.outputs.zipUrl && (
                <a href={activeProject.outputs.zipUrl} download className="cs-btn shrink-0">
                  <Download className="w-4 h-4" />
                  <span>ZIP</span>
                </a>
              )}
            </>
          )
        )}
      </div>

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
                alt="Código QR para descargar en el móvil"
                width={220}
                height={220}
                className="block"
              />
            </div>
            <p className="text-xs text-zinc-400">
              Escanea con la cámara de tu móvil para descargar el MP4 directamente y subirlo a TikTok.
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                className="cs-btn cs-btn-sm"
                onClick={() => void copyText('qr-link', qrModal.url, 'Enlace de descarga copiado.')}
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copiar enlace</span>
              </button>
              <a href={qrModal.url} download className="cs-btn cs-btn-primary cs-btn-sm">
                <Download className="w-3.5 h-3.5" />
                <span>Descargar</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
