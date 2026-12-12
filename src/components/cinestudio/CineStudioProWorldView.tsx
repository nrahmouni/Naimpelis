import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  Film,
  Flame,
  Loader2,
  Mic,
  Play,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Tv,
  Volume2,
} from 'lucide-react';
import type { AppLanguage, CatalogMovie } from '../../types';
import {
  CINE_STUDIO_VOICES,
  type CineStudioAiAssistAction,
  type CineStudioColorGrade,
  type CineStudioPartBannerStyle,
  type CineStudioSubtitlePreset,
  type CineStudioViralAudioMode,
  type CineStudioViralTemplate,
} from '../../../shared/cineStudioTypes';
import { useCineStudioStore } from '../../store/useCineStudioStore';
import { useDriveStore } from '../../store/useDriveStore';
import { castMediaUrlToPairedTv } from '../../utils/tvCastHelper';
import { triggerHaptic } from '../../utils/haptics';
import {
  CineStudioTimeline,
  computeEffectiveSceneDuration,
} from './CineStudioTimeline';
import { MarketingStudioDeck } from './MarketingStudioDeck';
import {
  buildNarrativeArcPlan,
  evaluateExportReadiness,
  filterVerifiedCandidates,
  type NarrativeArcBeat,
} from '../../../shared/cineStudioEditorialAudit';

interface CineStudioProWorldViewProps {
  lang: AppLanguage;
  roomId?: string;
  hasConnectedSmartTv?: boolean;
  onPlayVideo: (
    rawUrl: string,
    meta?: { title?: string; subtitle?: string; poster?: string }
  ) => void;
}

const VIRAL_TEMPLATES: Array<{
  id: CineStudioViralTemplate;
  shortTitle: string;
  label: string;
  desc: string;
}> = [
  {
    id: 'part_series_original',
    shortTitle: 'Serie Episódica (Parte 1..6)',
    label: 'Cabecera fija con título y número de parte + cierre abierto',
    desc: 'Banner superior limpio con título y PARTE X, mezcla equilibrada de diálogo real y cierre en tensión.',
  },
  {
    id: 'sigma_bio_funnel',
    shortTitle: 'Editorial Sin Título + Marca Central',
    label: 'Rótulo central discreto + modo sin título en pantalla',
    desc: 'Oculta el título en la cabecera, aplica censura automática en subtítulos y mantiene encuadre limpio.',
  },
  {
    id: 'pov_rhythm_edit',
    shortTitle: 'POV · Cabecera Blanca',
    label: 'Barra blanca superior "POV: ..." + subtítulo centrado',
    desc: 'Cabecera editorial blanca, subtítulos centrados con contraste alto y composición vertical 9:16.',
  },
  {
    id: 'dreamfilm_cold_open',
    shortTitle: 'Cold Open 7s + Encuadre Espejo',
    label: 'Primeros 7 s limpios sin texto + espejo horizontal + corte ágil',
    desc: 'Arranque puramente visual durante 7 segundos, inversión horizontal opcional y subtítulos concisos.',
  },
  {
    id: 'flash_1word_cliffhanger',
    shortTitle: 'Subtítulos Palabra a Palabra',
    label: 'Resaltado rápido de una palabra por golpe de ritmo',
    desc: 'Enfatiza términos clave sincronizados con el ritmo del montaje y remata con un corte limpio.',
  },
];

const AUDIO_MODES: Array<{
  id: CineStudioViralAudioMode;
  shortTitle: string;
  desc: string;
}> = [
  {
    id: 'interleaved_hybrid',
    shortTitle: 'Híbrido Intercalado (Diálogo Original + Voz Guiada)',
    desc: 'Abre con el diálogo original de la escena al 100%, inserta una frase breve de narración y devuelve el plano al sonido original.',
  },
  {
    id: 'original_only',
    shortTitle: 'Solo Audio Original de la Película',
    desc: 'Sin narrador. Mantiene únicamente las voces y el diseño sonoro originales en todas las partes.',
  },
  {
    id: 'guided_narration',
    shortTitle: 'Voz Guiada Continua + Ambiente de Fondo',
    desc: 'Narración continua durante la secuencia con el audio original atenuado automáticamente de fondo.',
  },
];

const COLOR_GRADES: Array<{ id: CineStudioColorGrade; label: string }> = [
  { id: 'topaz_4k_crisp', label: 'Nitidez HDR 4K (Microcontraste)' },
  { id: 'teal_orange', label: 'Cine Teal & Orange' },
  { id: 'vibrant_hdr', label: 'HDR Contraste Vivo' },
  { id: 'dark_thriller', label: 'Thriller Oscuro' },
  { id: 'retro_vhs', label: 'Película 35mm Retro' },
  { id: 'none', label: 'Original sin etalonaje' },
];

const SUBTITLE_PRESETS: Array<{ id: CineStudioSubtitlePreset; label: string }> = [
  { id: 'viral_karaoke', label: 'Karaoke Dinámico (3-4 palabras destacadas)' },
  { id: 'kinetic_glow_center', label: 'Cinético Centrado (Estilo POV)' },
  { id: 'single_word_flash', label: 'Palabra a Palabra en Cursiva' },
  { id: 'cinema_minimal', label: 'Cine Minimalista (Limpio)' },
  { id: 'bold_yellow', label: 'Amarillo Alto Contraste' },
  { id: 'neon_pop', label: 'Cian Editorial' },
  { id: 'none', label: 'Sin subtítulos' },
];

const PART_BANNER_STYLES: Array<{ id: CineStudioPartBannerStyle; label: string }> = [
  { id: 'top_bar_part_badge', label: 'Cabecera Oscura Fija (Título + PARTE X)' },
  { id: 'white_pov_header', label: 'Barra Blanca Superior ("POV: ..." + PARTE X)' },
  { id: 'center_bio_cta', label: 'Rótulo Central Discreto' },
  { id: 'floating_pill', label: 'Etiqueta Superior Compacta (PARTE X DE Y)' },
  { id: 'none', label: 'Sin cartel de parte' },
];

const GLOBAL_GEO_HASHTAGS_CLIENT = [
  '#USA',
  '#UnitedStates',
  '#UK',
  '#London',
  '#Germany',
  '#Deutschland',
  '#Romania',
  '#Africa',
  '#SouthAfrica',
  '#Europe',
  '#America',
  '#WorldWide',
  '#fyp',
  '#foryou',
  '#foryoupage',
  '#Viral',
  '#trending',
  '#explore',
  '#HollywoodClips',
];

function censorPreviewTextForTikTok(rawText: string, enabled?: boolean): string {
  if (!rawText || !enabled) return rawText;
  return rawText.replace(
    /\b(idiota|idiotas|imbecil|imbécil|retrasado|retrasada|estupido|estúpido|mierda|puta|puto|cabron|cabrón|joder|carajo|matar|mato|mató|muerto|muerta|muerte|sangre|droga|drogas|suicidio|arma|armas|fuck|fucking|shit|bitch|bastard|kill|killed|dead|murder)\b/gi,
    (match) => (match.length <= 2 ? match : `${match[0]}${'*'.repeat(Math.min(3, match.length - 1))}`)
  );
}

function previewFilterForColorGrade(grade: CineStudioColorGrade): string {
  switch (grade) {
    case 'topaz_4k_crisp':
      return 'contrast(1.16) saturate(1.24) brightness(1.03)';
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
  const aiAssistAction = useCineStudioStore((s) => s.aiAssistAction);
  const aiCapabilities = useCineStudioStore((s) => s.aiCapabilities);
  const lastAiResult = useCineStudioStore((s) => s.lastAiResult);
  const ttsLoadingSceneId = useCineStudioStore((s) => s.ttsLoadingSceneId);
  const hasUnrenderedChanges = useCineStudioStore((s) => s.hasUnrenderedChanges);
  const storeError = useCineStudioStore((s) => s.error);
  const copilotSummary = useCineStudioStore((s) => s.copilotSummary);
  const historyPast = useCineStudioStore((s) => s.historyPast);
  const historyFuture = useCineStudioStore((s) => s.historyFuture);

  const setSeedMovie = useCineStudioStore((s) => s.setSeedMovie);
  const loadProjects = useCineStudioStore((s) => s.loadProjects);
  const loadAiCapabilities = useCineStudioStore((s) => s.loadAiCapabilities);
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
  const runAiAssist = useCineStudioStore((s) => s.runAiAssist);
  const startRender = useCineStudioStore((s) => s.startRender);
  const cancelRender = useCineStudioStore((s) => s.cancelRender);
  const deleteProject = useCineStudioStore((s) => s.deleteProject);

  const isDriveConnected = useDriveStore((s) => s.isConnected);
  const connectDrive = useDriveStore((s) => s.connectDrive);
  const uploadUrlToDrive = useDriveStore((s) => s.uploadUrlToDrive);

  // Mobile-First 3-Step Navigation:
  // 'create' -> Step 1: Choose movie, template & audio mode
  // 'parts'  -> Step 2: Preview 9:16, Render & Share directly to TikTok (Default once project exists!)
  // 'edit'   -> Step 3: Simple adjustments, interleaved voice & scenes
  const [mobileStep, setMobileStep] = useState<'create' | 'parts' | 'edit'>('create');
  const [activePartTab, setActivePartTab] = useState<number>(0);
  const [showAdvancedTimeline, setShowAdvancedTimeline] = useState(false);
  const [showRadarModalForSceneId, setShowRadarModalForSceneId] = useState<string | null>(null);

  const [movieQuery, setMovieQuery] = useState('');
  const [searchHits, setSearchHits] = useState<CatalogMovie[]>([]);
  const [searchingCatalog, setSearchingCatalog] = useState(false);
  const [chosenMovie, setChosenMovie] = useState<CatalogMovie | null>(null);

  // Creation form defaults: 5 parts of ~60-75s each (always >= 50s/part), Interleaved Movie + Guided Voice
  const [newPreferLang, setNewPreferLang] = useState<'ES' | 'LAT' | 'VOSE' | 'EN'>('ES');
  const [newPartCount, setNewPartCount] = useState<2 | 3 | 4 | 5 | 6>(3);
  const [newDurationMin, setNewDurationMin] = useState<1 | 2 | 3 | 4 | 5 | 6 | 10>(4);
  const [newViralTemplate, setNewViralTemplate] = useState<CineStudioViralTemplate>('part_series_original');
  const [newViralAudioMode, setNewViralAudioMode] = useState<CineStudioViralAudioMode>('original_only');
  const [newSpoilerFree, setNewSpoilerFree] = useState(true);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);

  const [playheadSec, setPlayheadSec] = useState(0);
  const [monitorMode, setMonitorMode] = useState<'storyboard' | 'clip_preview' | 'rendered'>('storyboard');
  const [activeRenderedPartUrl, setActiveRenderedPartUrl] = useState<string | null>(null);
  const [clipPreviewNonce, setClipPreviewNonce] = useState<number>(0);
  const [clipPreviewLoading, setClipPreviewLoading] = useState(false);
  const [playingVoiceSceneId, setPlayingVoiceSceneId] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [sharingPartKey, setSharingPartKey] = useState<string | null>(null);
  const [copiedPartKey, setCopiedPartKey] = useState<string | null>(null);
  const [driveUploadingKey, setDriveUploadingKey] = useState<string | null>(null);
  const [copilotInput, setCopilotInput] = useState('');
  const [showAiCapabilities, setShowAiCapabilities] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [tiktokDesktopHelperPart, setTiktokDesktopHelperPart] = useState<{
    partNumber: number;
    fileName: string;
  } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    void loadProjects();
    void loadAiCapabilities();
  }, [loadProjects, loadAiCapabilities]);

  // Automatically jump to Step 2 ('parts') when an active project is loaded and ready
  const prevProjectIdRef = useRef<string | null>(null);
  const prevProjectStatusRef = useRef<string | null>(null);
  useEffect(() => {
    if (activeProject && activeProject.id !== prevProjectIdRef.current) {
      prevProjectIdRef.current = activeProject.id;
      prevProjectStatusRef.current = activeProject.status;
      setMobileStep('parts');
      setActivePartTab(0);
      setClipPreviewLoading(false);
      return;
    }
    if (activeProject) {
      if (
        prevProjectStatusRef.current === 'rendering' &&
        activeProject.status === 'completed'
      ) {
        const firstPart = activeProject.outputs.parts[0];
        if (firstPart?.videoUrl) {
          setActivePartTab(firstPart.partIndex);
          setActiveRenderedPartUrl(firstPart.videoUrl);
          setMonitorMode('rendered');
        }
        setToastMsg(
          `¡Listo! Tus ${activeProject.outputs.parts.length || activeProject.partCount} Partes MP4 están listas para compartir en TikTok.`
        );
      }
      prevProjectStatusRef.current = activeProject.status;
    }
  }, [activeProject]);

  useEffect(() => {
    if (seedMovie) {
      setChosenMovie(seedMovie);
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

  const notify = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((curr) => (curr === msg ? null : curr)), 4500);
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
      const json = (await res.json()) as {
        items?: CatalogMovie[];
        movies?: CatalogMovie[];
        results?: CatalogMovie[];
      };
      if (ctrl.signal.aborted) return;
      const list = Array.isArray(json.movies)
        ? json.movies
        : Array.isArray(json.items)
          ? json.items
          : Array.isArray(json.results)
            ? json.results
            : [];
      setSearchHits(list.filter((m) => m.mediaType !== 'tv').slice(0, 8));
    } catch {
      if (!ctrl.signal.aborted) setSearchHits([]);
    } finally {
      if (!ctrl.signal.aborted) setSearchingCatalog(false);
    }
  };

  const handleCatalogSearch = (q: string) => {
    setMovieQuery(q);
    setChosenMovie(null);
    setRightsConfirmed(false);
    if (searchDebounceRef.current) window.clearTimeout(searchDebounceRef.current);
    if (q.trim().length < 2) {
      searchAbortRef.current?.abort();
      setSearchHits([]);
      setSearchingCatalog(false);
      return;
    }
    searchDebounceRef.current = window.setTimeout(() => {
      void runCatalogSearch(q);
    }, 220);
  };

  const handleAnalyzeSelected = async () => {
    const movie = chosenMovie;
    const title = movie?.title || movieQuery.trim();
    if (!movie || !title || !rightsConfirmed) {
      notify('Selecciona el título exacto y confirma que tienes derechos para editar y publicar el material.');
      return;
    }
    triggerHaptic('medium');
    setMobileStep('parts');
    const created = await analyzeMovie({
      title,
      origTitle: movie?.originalTitle,
      year: movie?.year,
      tmdbId: movie?.tmdbId,
      poster: movie?.poster,
      preferLang: newPreferLang,
      partCount: newPartCount,
      targetDurationMin: newDurationMin,
      aspectRatio: '9:16',
      narrativeStyle: newViralAudioMode === 'original_only' ? 'no_narrator' : 'viral_fast',
      narrationEnabled: newViralAudioMode !== 'original_only',
      viralFactoryMode: true,
      editorialEvidence: true,
      viralTemplate: newViralTemplate,
      viralAudioMode: newViralAudioMode,
      interleaveLeadInSec: 2.4,
      colorGrade: 'none',
      partBannerStyle:
        newViralTemplate === 'pov_rhythm_edit'
          ? 'white_pov_header'
          : newViralTemplate === 'sigma_bio_funnel'
            ? 'center_bio_cta'
            : newViralTemplate === 'dreamfilm_cold_open'
              ? 'floating_pill'
              : 'top_bar_part_badge',
      subtitlePreset:
        newViralTemplate === 'pov_rhythm_edit'
          ? 'kinetic_glow_center'
          : newViralTemplate === 'flash_1word_cliffhanger' || newViralTemplate === 'dreamfilm_cold_open'
            ? 'single_word_flash'
            : newViralTemplate === 'sigma_bio_funnel'
              ? 'cinema_minimal'
              : 'viral_karaoke',
      cliffhangerOutroBadge: newViralTemplate !== 'sigma_bio_funnel',
      antiCopyrightConfig: {
        dynamicZoom: false,
        subtleSpeedBoost: false,
        horizontalFlip: false,
      },
      tiktokCensorSubtitles: false,
      mysteryNoTitleMode: false,
      coldOpenNoSubsSec: 0,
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
      setActiveRenderedPartUrl(null);
      setActivePartTab(0);
      if (created.status === 'ready') {
        notify(`Montaje de ${created.title} preparado. Revisa las tomas antes de exportar.`);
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

  // Per-part summary cards combining planned scenes + social copy + rendered MP4 outputs
  const viralPartCards = useMemo(() => {
    if (!activeProject) return [];
    const totalParts = activeProject.partCount;
    const cards: Array<{
      partIndex: number;
      partNumber: number;
      totalParts: typeof totalParts;
      sceneCount: number;
      scenes: typeof activeProject.scenes;
      leadScene: (typeof activeProject.scenes)[number] | null;
      estimatedSec: number;
      renderedPart: (typeof activeProject.outputs.parts)[number] | null;
      hook: string;
      caption: string;
      pinnedSearchComment: string;
      hashtags: string[];
    }> = [];
    for (let p = 0; p < totalParts; p += 1) {
      const partScenes = activeProject.scenes.filter((s) => s.partIndex === p);
      const rawEstSec = Math.round(
        partScenes.reduce((acc, s) => acc + computeEffectiveSceneDuration(s, activeProject), 0)
      );
      // Display the actual planned duration, never pad the estimate to a marketing target.
      const estSec = Math.max(0, rawEstSec);
      const renderedPart = hasUnrenderedChanges || activeProject.status !== 'completed' ? undefined : activeProject.outputs.parts.find((rp) => rp.partIndex === p);
      const copyItem = activeProject.outputs.partSocialCopy?.find((pc) => pc.partIndex === p);
      const hasNext = p + 1 < totalParts;
      const baseHook =
        renderedPart?.tiktokHook ||
        copyItem?.tiktokHook ||
        (activeProject.editorialEvidence ? `${activeProject.title} · Parte ${p+1}/${totalParts}` : hasNext
          ? `Nadie esperaba lo que pasa en "${activeProject.title}" 😱 (PARTE ${p + 1}/${totalParts}) · Sigue para la Parte ${p + 2}`
          : `El desenlace de "${activeProject.title}" que dejó a todos en shock 🔥 (PARTE FINAL ${p + 1}/${totalParts})`);
      const baseCaption =
        renderedPart?.tiktokCaption ||
        copyItem?.tiktokCaption ||
        `${activeProject.title} — Parte ${p + 1} de ${totalParts}. ${
          activeProject.editorialEvidence ? '' : hasNext ? `La Parte ${p + 2} ya está en el perfil.` : '¿Qué película resumimos ahora?'
        }`;
      const mysteryCaption =
        copyItem?.mysteryCaption ||
        `Una pequeña acción puede cambiar muchas cosas 👀 | Películas completas en el enlace de nuestra BIO 🔥`;
      const pinnedSearchComment =
        copyItem?.pinnedSearchComment ||
        `🔍 Película: ${activeProject.title.toUpperCase()}${activeProject.year ? ` (${activeProject.year})` : ''} · Parte ${p + 1}/${totalParts} completa en el enlace de la BIO`;
      const baseHashtags = renderedPart?.tiktokHashtags ||
        copyItem?.tiktokHashtags || [
          '#peliculas',
          '#clipsdepeliculas',
          '#tiktokcine',
          `#parte${p + 1}`,
          '#escenasdepeliculas',
          '#fyp',
          '#parati',
        ];
      const finalHashtags = !activeProject.editorialEvidence && activeProject.globalGeoHashtagsMode
        ? Array.from(
            new Set([
              ...baseHashtags.filter(
                (t) =>
                  !activeProject.mysteryNoTitleMode ||
                  !t
                    .toLowerCase()
                    .includes(activeProject.title.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 6))
              ),
              ...(copyItem?.globalGeoHashtags || GLOBAL_GEO_HASHTAGS_CLIENT),
            ])
          )
        : baseHashtags;

      cards.push({
        partIndex: p,
        partNumber: p + 1,
        totalParts,
        sceneCount: partScenes.length,
        scenes: partScenes,
        leadScene: partScenes[0] || null,
        estimatedSec: estSec,
        renderedPart: renderedPart || null,
        hook: activeProject.mysteryNoTitleMode
          ? `PARTE ${p + 1}/${totalParts} · Modo Misterio ("¿Qué peli es?")`
          : baseHook,
        caption: activeProject.mysteryNoTitleMode ? mysteryCaption : baseCaption,
        pinnedSearchComment,
        hashtags: finalHashtags,
      });
    }
    return cards;
  }, [activeProject, hasUnrenderedChanges]);

  const handleCopyPartViralText = async (
    partKey: string,
    hook: string,
    caption: string,
    hashtags: string[]
  ) => {
    const fullText = `${hook}\n\n${caption}\n\n${hashtags.join(' ')}`;
    try {
      await navigator.clipboard.writeText(fullText);
      triggerHaptic('light');
      setCopiedPartKey(partKey);
      notify('Texto viral y hashtags copiados. Solo pega en TikTok.');
      window.setTimeout(() => setCopiedPartKey((curr) => (curr === partKey ? null : curr)), 2600);
    } catch {
      notify('No se pudo copiar automáticamente.');
    }
  };

  const handleOpenClipPreview = () => {
    if (!activeProject || !selectedScene) return;
    audioRef.current?.pause();
    setPlayingVoiceSceneId(null);
    setClipPreviewLoading(true);
    setClipPreviewNonce(Date.now());
    setMonitorMode('clip_preview');
  };

  const handleToggleVoiceSample = (sceneId: string, audioUrl?: string) => {
    if (!audioUrl || !audioRef.current) return;
    if (playingVoiceSceneId === sceneId && !audioRef.current.paused) {
      audioRef.current.pause();
      setPlayingVoiceSceneId(null);
      return;
    }
    audioRef.current.src = audioUrl;
    audioRef.current.onended = () => setPlayingVoiceSceneId(null);
    audioRef.current.onerror = () => {
      setPlayingVoiceSceneId(null);
      notify('Pulsa "Voz" para regenerar este audio guiado.');
    };
    setPlayingVoiceSceneId(sceneId);
    void audioRef.current.play().catch(() => {
      setPlayingVoiceSceneId(null);
    });
  };

  const handleVerifiedDownload = async (rawUrl: string, fileName: string, key: string) => {
    if (!activeProject) return;
    const dlUrl = rawUrl.includes('?') ? `${rawUrl}&download=1` : `${rawUrl}?download=1`;
    setDownloadingKey(key);
    try {
      const head = await fetch(rawUrl, { method: 'HEAD' }).catch(() => null);
      if (!head || !head.ok) {
        notify('Pulsa "Renderizar las Partes MP4" primero para generar el archivo.');
        void selectProject(activeProject.id);
        return;
      }
      const len = Number(head.headers.get('content-length') || '0');
      if (len > 0 && len <= 35 * 1024 * 1024) {
        const res = await fetch(dlUrl);
        if (!res.ok) {
          notify('No se pudo descargar el archivo. Re-renderiza las partes.');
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

  // DIRECT TIKTOK SHARE:
  // 1) Auto-copies Hook + Caption + Hashtags to clipboard so it's ready to paste inside TikTok.
  // 2) On Mobile (Android/iOS): uses Web Share API Level 2 with the actual MP4 video File so the native share sheet opens TikTok directly with the video loaded!
  // 3) On Desktop: downloads the MP4 + offers 1-tap TikTok Studio Web Upload launcher.
  const handleShareDirectToTikTok = async (card: (typeof viralPartCards)[number]) => {
    if (!activeProject) return;
    if (!card.renderedPart || hasUnrenderedChanges || activeProject.status !== 'completed') { notify('Exporta y revisa el MP4 actualizado antes de compartir.'); return; }
    const pKey = `part-${card.partNumber}`;
    const fullText = `${card.hook}\n\n${card.caption}\n\n${card.hashtags.join(' ')}`;

    try {
      await navigator.clipboard.writeText(fullText);
    } catch {
      // ignore clipboard permissions if blocked
    }

    setSharingPartKey(pKey);
    triggerHaptic('medium');
    try {
      const videoUrl = card.renderedPart.videoUrl;
      const res = await fetch(videoUrl);
      if (!res.ok) {
        notify('El MP4 expiró. Pulsa Renderizar para regenerarlo.');
        return;
      }
      const blob = await res.blob();
      const fileName = card.renderedPart.fileName || `Parte_${card.partNumber}.mp4`;
      const videoFile = new File([blob], fileName, { type: 'video/mp4' });

      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };

      if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [videoFile] })) {
        await nav.share({
          files: [videoFile],
          title: card.hook,
          text: fullText,
        });
        notify('Archivo compartido mediante el menú del dispositivo. Comprueba el destino y confirma la publicación en la app elegida.');
        return;
      }

      // Desktop / browser fallback: trigger instant local download + show 1-tap TikTok Studio Web Upload banner
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = fileName;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);

      setTiktokDesktopHelperPart({
        partNumber: card.partNumber,
        fileName,
      });
      notify(
        `MP4 descargado y texto copiado al portapapeles. Pulsa "Abrir TikTok Studio" para subirlo en 1 clic.`
      );
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        notify('Texto copiado. Descargando MP4 para subir a TikTok...');
        void handleVerifiedDownload(
          card.renderedPart.videoUrl,
          card.renderedPart.fileName,
          pKey
        );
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
      notify(`"${fileName}" subido correctamente a Google Drive.`);
    }
  };

  const isRendering = activeProject?.status === 'rendering' || activeProject?.status === 'analyzing';
  const currentBannerStyle = activeProject?.partBannerStyle || 'top_bar_part_badge';
  const currentAntiCopy = activeProject?.antiCopyrightConfig || {
    dynamicZoom: true,
    subtleSpeedBoost: false,
    horizontalFlip: false,
  };
  const currentAudioMode: CineStudioViralAudioMode =
    activeProject?.viralAudioMode ||
    (activeProject?.narrationEnabled ? 'interleaved_hybrid' : 'original_only');

  const activePartCard = viralPartCards[activePartTab] || viralPartCards[0] || null;

  return (
    <div className="rtv-creator max-w-[1600px] mx-auto space-y-7 pb-12 font-sans">
      <audio ref={audioRef} className="hidden" />

      {/* COMPACT MOBILE-FIRST HEADER + 3-STEP WORKFLOW TABS */}
      <header className="rtv-creator-header rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-300 flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display font-black text-2xl sm:text-4xl text-white tracking-tight">
                Riffan Creator Studio
              </h2>
              <p className="text-xs sm:text-sm text-zinc-300">
                Montaje vertical · Revisión de tomas · Exportación MP4
              </p>
            </div>
          </div>

          {projects.length > 0 && (
            <div className="flex items-center gap-1.5 shrink-0">
              <select
                aria-label="Cambiar película activa"
                value={activeProject?.id || ''}
                onChange={(e) => {
                  if (e.target.value) {
                    void selectProject(e.target.value);
                    setMobileStep('parts');
                  }
                }}
                className="min-h-[44px] px-3 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs font-semibold text-white max-w-[165px] sm:max-w-[230px]"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.partCount} partes)
                  </option>
                ))}
              </select>
              {activeProject && (
                <button
                  type="button"
                  onClick={() => void deleteProject(activeProject.id)}
                  title="Eliminar este lote"
                  aria-label="Eliminar este lote"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#07080D] hover:bg-rose-500/20 border border-white/[0.08] text-zinc-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* 3 SIMPLE MOBILE-FIRST STEPS (48px Touch Targets) */}
        <div className="rtv-creator-steps grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#07080D] border border-white/[0.07]">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setMobileStep('create');
            }}
            aria-pressed={mobileStep === 'create'}
            className={`min-h-[46px] px-2.5 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              mobileStep === 'create'
                ? 'bg-rose-600 text-white shadow'
                : 'text-zinc-300 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="truncate">1. Crear</span>
          </button>

          <button
            type="button"
            disabled={!activeProject}
            onClick={() => {
              triggerHaptic('light');
              setMobileStep('parts');
            }}
            aria-pressed={mobileStep === 'parts'}
            className={`min-h-[46px] px-2.5 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors whitespace-nowrap ${
              mobileStep === 'parts'
                ? 'bg-rose-600 text-white shadow'
                : 'text-zinc-300 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span className="truncate">
              2. Revisar {activeProject ? `(${activeProject.partCount})` : ''}
            </span>
          </button>

          <button
            type="button"
            disabled={!activeProject}
            onClick={() => {
              triggerHaptic('light');
              setMobileStep('edit');
            }}
            aria-pressed={mobileStep === 'edit'}
            className={`min-h-[46px] px-2.5 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors whitespace-nowrap ${
              mobileStep === 'edit'
                ? 'bg-rose-600 text-white shadow'
                : 'text-zinc-300 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Sliders className="w-4 h-4 shrink-0" />
            <span className="truncate">3. Editar</span>
          </button>
        </div>
      </header>

      {activeProject && (() => {
        const qualityGate = evaluateExportReadiness(activeProject, { hasUnrenderedChanges });
        return (
          <section className="rounded-2xl border border-white/10 bg-[#101014] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#C4B5FD]">
                  Control editorial y revisión pre-exportación
                </p>
                <p className="text-xs sm:text-sm text-zinc-200">
                  {activeProject.editorialEvidence
                    ? 'Montaje basado en muestras reales. Verifica los cortes y el audio en la vista previa antes de publicar.'
                    : 'Proyecto del editor clásico. Crea un proyecto nuevo para usar el análisis basado en tomas verificadas.'}
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold tabular-nums border ${
                  qualityGate.readyForExport
                    ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35'
                    : 'bg-amber-500/15 text-amber-200 border-amber-400/35'
                }`}
              >
                Calidad técnica {qualityGate.scorePct}%
              </span>
            </div>

            {activeProject.analysis && (
              <p className="text-xs text-zinc-400">
                {activeProject.analysis.visualSamplesAnalyzed} fotogramas muestreados ·{' '}
                {activeProject.analysis.extractedSubtitleCuesCount} líneas de subtítulos reales ·{' '}
                {activeProject.analysis.strategyUsed === 'heuristic_scene_detect'
                  ? 'Análisis local de cortes'
                  : 'Análisis multimodal de escenas'}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {qualityGate.checks.map((check) => {
                const tone =
                  check.status === 'pass'
                    ? 'border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-200'
                    : check.status === 'warn'
                      ? 'border-amber-500/25 bg-amber-500/[0.06] text-amber-200'
                      : 'border-rose-500/35 bg-rose-500/[0.08] text-rose-200';
                const dot =
                  check.status === 'pass'
                    ? 'bg-emerald-400'
                    : check.status === 'warn'
                      ? 'bg-amber-400'
                      : 'bg-rose-400';
                return (
                  <div
                    key={check.id}
                    className={`rounded-xl border px-3 py-2 space-y-0.5 ${tone}`}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide">
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} />
                      <span className="truncate">{check.label}</span>
                    </div>
                    <p className="text-[11px] text-zinc-300 leading-snug">{check.detail}</p>
                  </div>
                );
              })}
            </div>

            {(() => {
              const verifiedPool = filterVerifiedCandidates(activeProject.candidatePool || []);
              if (verifiedPool.length < 2) return null;
              const targetBeats = Math.min(5, Math.max(2, activeProject.partCount, verifiedPool.length >= 4 ? 4 : verifiedPool.length), verifiedPool.length);
              let arcBeats: NarrativeArcBeat[] = [];
              try {
                arcBeats = buildNarrativeArcPlan(verifiedPool, targetBeats);
              } catch {
                arcBeats = [];
              }
              if (arcBeats.length === 0) return null;
              return (
                <div className="pt-2 border-t border-white/[0.07] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                      Arco narrativo 9:16 ({arcBeats.length} golpes verificados del catálogo)
                    </p>
                    <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                      {verifiedPool.length} tomas válidas
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2">
                    {arcBeats.map((beat) => (
                      <div
                        key={beat.candidate.id}
                        className="rounded-xl bg-[#07080D] border border-white/[0.08] p-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider">
                          <span className="text-[#C4B5FD] truncate">{beat.roleLabel}</span>
                          <span className="font-mono text-zinc-400 tabular-nums shrink-0">
                            {formatSecClock(beat.candidate.startSec)}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-300 truncate">
                          Intensidad {Math.round(beat.intensityScore * 100)}%
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </section>
        );
      })()}
      {/* TOAST / ERROR / DESKTOP TIKTOK STUDIO HELPER BANNER */}
      {(storeError || toastMsg || copilotSummary) && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-2 ${
            storeError
              ? 'bg-rose-950/60 border-rose-500/45 text-rose-200'
              : 'bg-emerald-950/55 border-emerald-400/40 text-emerald-100'
          }`}
        >
          <span>{storeError || toastMsg || `Copiloto: ${copilotSummary}`}</span>
        </div>
      )}

      {tiktokDesktopHelperPart && (
        <div className="p-3.5 rounded-2xl bg-[#0B0C13] border border-rose-500/45 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs sm:text-sm font-bold text-white">
              Parte {tiktokDesktopHelperPart.partNumber} descargada ({tiktokDesktopHelperPart.fileName}) · Texto y Hashtags copiados al portapapeles
            </p>
            <p className="text-xs text-zinc-400">
              En móvil el botón envía el vídeo directo a la app de TikTok. En ordenador, abre TikTok Studio Web, arrastra el MP4 y pulsa Pegar (Ctrl+V).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="https://www.tiktok.com/tiktokstudio/upload"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Abrir TikTok Studio Web</span>
            </a>
            <button
              type="button"
              onClick={() => setTiktokDesktopHelperPart(null)}
              className="min-h-[44px] px-3 rounded-xl bg-white/[0.06] text-xs text-zinc-300 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {/* LIVE PROGRESS BAR WHEN ANALYZING A NEW MOVIE */}
      {activeProject?.status === 'analyzing' && (
        <section className="rounded-2xl bg-[#0B0C13] border border-rose-500/40 p-5 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Loader2 className="w-6 h-6 animate-spin text-rose-400 shrink-0" />
              <div className="min-w-0">
                <h3 className="font-display font-bold text-base text-white truncate">
                  Creando {activeProject.partCount} Partes de ~1 min para "{activeProject.title}"...
                </h3>
                <p className="text-xs text-zinc-300 truncate">{activeProject.statusMessage}</p>
              </div>
            </div>
            <span className="font-mono text-sm font-bold text-rose-300 tabular-nums shrink-0">
              {activeProject.progressPct}%
            </span>
          </div>
          <div role="progressbar" aria-label="Progreso del análisis" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, activeProject.progressPct))} className="w-full h-3 rounded-full bg-white/[0.07] overflow-hidden">
            <div
              style={{ width: `${Math.max(0, Math.min(100, activeProject.progressPct))}%` }}
              className="h-full bg-gradient-to-r from-rose-500 via-[#9146FF] to-[#38BDF8] transition-all duration-300"
            />
          </div>
        </section>
      )}

      {/* =====================================================================
          STEP 1: NUEVA PELÍCULA Y ESTILO VIRAL (MOBILE-FIRST WIZARD)
      ===================================================================== */}
      {(mobileStep === 'create' || !activeProject) && activeProject?.status !== 'analyzing' && (
        <section className="rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-4 sm:p-6 space-y-5">
          <div className="space-y-1">
            <h3 className="font-display font-bold text-base sm:text-lg text-white">
              Edición vertical 9:16 desde el catálogo disponible
            </h3>
            <p className="text-xs sm:text-sm text-zinc-400">
              Elige una película o serie del material ya disponible en tu catálogo, define el ritmo y revisa las tomas reales. La duración final depende de la fuente y nunca se rellenan partes con escenas repetidas.
            </p>
          </div>

          {/* 1. Buscador de Película con Pósters */}
          <div className="space-y-2 relative">
            <label className="text-xs font-semibold text-zinc-200 block">
              1. Busca la película del catálogo
            </label>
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
                placeholder="Escribe el nombre (ej. Dune, Intouchables, Batman, John Wick)..."
                className="w-full min-h-[50px] pl-11 pr-10 rounded-xl bg-[#07080D] border border-white/[0.14] focus:border-rose-500 text-sm text-white placeholder:text-zinc-500 focus:outline-none"
              />
              {searchingCatalog && (
                <Loader2 className="w-5 h-5 animate-spin text-rose-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
              )}
            </div>

            {chosenMovie && (
              <div className="p-2.5 rounded-xl bg-rose-500/12 border border-rose-500/35 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {chosenMovie.poster && (
                    <img
                      src={chosenMovie.poster}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-9 h-12 rounded-lg object-cover shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-white truncate">
                      Película seleccionada: {chosenMovie.title}
                    </p>
                    <p className="text-xs text-rose-200">
                      {chosenMovie.year || 'HD'} · Lista para dividir en partes de ~1 minuto
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setChosenMovie(null);
                    setMovieQuery('');
                  }}
                  className="min-h-[40px] px-3 rounded-lg bg-white/[0.08] text-xs font-semibold text-zinc-200 cursor-pointer shrink-0"
                >
                  Cambiar
                </button>
              </div>
            )}

            {searchHits.length > 0 && (
              <div className="rounded-xl bg-[#0C0D15] border border-white/[0.15] shadow-2xl max-h-72 overflow-y-auto divide-y divide-white/[0.07]">
                {searchHits.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setChosenMovie(m);
                      setRightsConfirmed(false);
                      setMovieQuery(m.title);
                      setSearchHits([]);
                    }}
                    className="w-full min-h-[58px] p-2.5 hover:bg-white/[0.07] flex items-center gap-3 text-left cursor-pointer"
                  >
                    {m.poster ? (
                      <img
                        src={m.poster}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-9 h-12 rounded-lg object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-12 rounded-lg bg-white/[0.05] shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white truncate">{m.title}</p>
                      <p className="text-xs text-zinc-400 truncate">
                        {m.year || 'HD'} · {(m.languages || ['ES']).join(' / ')}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 2. Modo de Audio Realista (Intercalado Película + Voz Guiada) */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-zinc-200 block">
              2. ¿Cómo quieres las voces del vídeo?
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {AUDIO_MODES.map((m) => {
                const active = newViralAudioMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setNewViralAudioMode(m.id);
                    }}
                    className={`p-3.5 rounded-xl border text-left cursor-pointer transition-colors flex flex-col justify-between gap-1.5 ${
                      active
                        ? 'bg-emerald-500/15 border-emerald-400 text-white'
                        : 'bg-[#07080D] border-white/[0.09] text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs sm:text-sm text-white">{m.shortTitle}</span>
                      {active && (
                        <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">{m.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Plantilla Visual de TikTok */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-zinc-200 block">
              3. Estilo visual
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {VIRAL_TEMPLATES.filter(tpl => tpl.id !== 'sigma_bio_funnel' && tpl.id !== 'dreamfilm_cold_open').map((tpl) => {
                const active = newViralTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setNewViralTemplate(tpl.id);
                    }}
                    className={`p-3.5 rounded-xl border text-left cursor-pointer transition-colors flex flex-col justify-between gap-1 ${
                      active
                        ? 'bg-rose-500/18 border-rose-500 text-white'
                        : 'bg-[#07080D] border-white/[0.09] text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs sm:text-sm text-white">{tpl.shortTitle}</span>
                      {active && <Check className="w-4 h-4 text-rose-300 shrink-0" />}
                    </div>
                    <p className="text-xs text-zinc-400 leading-snug">{tpl.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Partes y Duración por Parte (Siempre >= 50s / 1 Minuto) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                Número de Partes
              </label>
              <select
                value={newPartCount}
                onChange={(e) => setNewPartCount(Number(e.target.value) as 2 | 3 | 4 | 5 | 6)}
                className="w-full min-h-[48px] px-3 rounded-xl bg-[#07080D] border border-white/[0.12] text-sm font-semibold text-white font-mono tabular-nums"
              >
                <option value={4}>4 Partes con Cliffhanger</option>
                <option value={5}>5 Partes (Ideal TikTok)</option>
                <option value={6}>6 Partes (Serie Completa)</option>
                <option value={3}>3 Partes</option>
                <option value={2}>2 Partes</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                Duración objetivo por parte
              </label>
              <select
                value={newDurationMin}
                onChange={(e) =>
                  setNewDurationMin(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 | 10)
                }
                className="w-full min-h-[48px] px-3 rounded-xl bg-[#07080D] border border-white/[0.12] text-sm font-semibold text-white font-mono tabular-nums"
              >
                <option value={5}>~1 minuto</option>
                <option value={6}>~1 min 15 s</option>
                <option value={4}>~54 segundos</option>
                <option value={10}>~1 Min 35s por Parte (Resumen Extendido)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                Idioma de Película y Voz
              </label>
              <select
                value={newPreferLang}
                onChange={(e) => setNewPreferLang(e.target.value as 'ES' | 'LAT' | 'VOSE' | 'EN')}
                className="w-full min-h-[48px] px-3 rounded-xl bg-[#07080D] border border-white/[0.12] text-sm font-semibold text-white"
              >
                <option value="ES">Español (Castellano)</option>
                <option value="LAT">Español Latino</option>
                <option value="VOSE">VOSE (Subtitulado)</option>
                <option value="EN">English</option>
              </select>
            </div>
          </div>

          <label className="flex items-start gap-3 p-4 rounded-xl border border-white/10 bg-black/30 text-sm text-zinc-300"><input type="checkbox" checked={rightsConfirmed} onChange={e=>setRightsConfirmed(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-violet-500" /><span>Tengo autorización para editar y publicar el material seleccionado. Revisaré el montaje y sus derechos antes de compartirlo.</span></label>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setNewSpoilerFree((v) => !v)}
              aria-pressed={newSpoilerFree}
              className={`min-h-[48px] px-4 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                newSpoilerFree
                  ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                  : 'bg-[#07080D] border-white/[0.1] text-zinc-400'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Cortar en Cliffhanger sin destripar el final</span>
            </button>

            <button
              type="button"
              onClick={() => void handleAnalyzeSelected()}
              disabled={analyzing || !chosenMovie || !rightsConfirmed}
              className="min-h-[52px] px-6 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer transition-colors shadow-lg"
            >
              {analyzing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Sparkles className="w-5 h-5" />
              )}
              <span>
                {analyzing
                  ? 'Analizando tomas reales…'
                  : `Preparar ${newPartCount} partes para revisar`}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* =====================================================================
          STEP 2: TUS PARTES LISTAS PARA TIKTOK (MOBILE-FIRST PREVIEW + 1-TAP SHARE)
      ===================================================================== */}
      {activeProject && activeProject.status !== 'analyzing' && mobileStep === 'parts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LEFT / TOP ON MOBILE: 9:16 VERTICAL PHONE MONITOR + RENDER BUTTON */}
          <div className="lg:col-span-5 rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-3.5 space-y-3">
            {/* Part Switcher Tabs right above the 9:16 monitor */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white truncate">
                  Vista previa 9:16 · {activeProject.title}
                </span>
                <span className="font-mono text-xs text-emerald-300 tabular-nums shrink-0">
                  {activePartCard ? `${activePartCard.renderedPart ? '' : '~'}${formatSecClock(activePartCard.renderedPart?.durationSec ?? activePartCard.estimatedSec)}` : ''}
                </span>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {viralPartCards.map((c) => {
                  const isCurrent = c.partIndex === activePartTab;
                  return (
                    <button
                      key={`tab-part-${c.partNumber}`}
                      type="button"
                      onClick={() => handleSelectPartTab(c.partIndex)}
                      className={`min-h-[40px] px-3 rounded-lg font-mono text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        isCurrent
                          ? 'bg-rose-600 text-white shadow'
                          : 'bg-[#07080D] border border-white/[0.1] text-zinc-300 hover:text-white'
                      }`}
                    >
                      Parte {c.partNumber} ({formatSecClock(c.renderedPart?.durationSec || c.estimatedSec)})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 9:16 Phone Preview Frame */}
            <div className="rtv-creator-monitor p-3 sm:p-5 rounded-2xl bg-[#05060A] flex items-center justify-center">
              {monitorMode === 'clip_preview' && selectedScene ? (
                <div className="relative rounded-xl overflow-hidden bg-black aspect-[9/16] h-[360px] sm:h-[390px]">
                  <video
                    key={`${activeProject.id}-${selectedScene.id}-${clipPreviewNonce}`}
                    src={`/api/cinestudio/projects/${encodeURIComponent(activeProject.id)}/scenes/${encodeURIComponent(selectedScene.id)}/preview.mp4?t=${clipPreviewNonce || activeProject.updatedAt}`}
                    poster={selectedScene.thumbnailDataUrl || activeProject.poster}
                    controls
                    autoPlay
                    playsInline
                    onLoadStart={() => setClipPreviewLoading(true)}
                    onCanPlay={() => setClipPreviewLoading(false)}
                    onPlaying={() => setClipPreviewLoading(false)}
                    onError={() => {
                      setClipPreviewLoading(false);
                      notify('No se pudo cargar la toma previa. Prueba otra toma o pulsa Generar Partes MP4.');
                    }}
                    className="w-full h-full object-contain bg-black"
                  />
                  {clipPreviewLoading && (
                    <div className="absolute inset-0 bg-black/65 flex flex-col items-center justify-center gap-2 px-4 text-center pointer-events-none">
                      <Loader2 className="w-6 h-6 animate-spin text-rose-400" />
                      <span className="text-xs font-semibold text-white">
                        Preparando la muestra de vídeo y audio…
                      </span>
                    </div>
                  )}
                </div>
              ) : monitorMode === 'rendered' &&
                (activeRenderedPartUrl || activeProject.outputs.masterUrl) ? (
                <video
                  key={activeRenderedPartUrl || activeProject.outputs.masterUrl}
                  src={activeRenderedPartUrl || activeProject.outputs.masterUrl}
                  poster={activeProject.outputs.thumbnailUrl}
                  controls
                  autoPlay
                  playsInline
                  className="rounded-xl bg-black aspect-[9/16] h-[360px] sm:h-[390px]"
                />
              ) : (
                <div className="relative rounded-xl overflow-hidden bg-black border border-white/[0.12] flex items-center justify-center aspect-[9/16] h-[360px] sm:h-[390px]">
                  {selectedScene?.thumbnailDataUrl || activeProject.poster ? (
                    <img
                      src={selectedScene?.thumbnailDataUrl || activeProject.poster}
                      alt={selectedScene?.actTitle || activeProject.title}
                      referrerPolicy="no-referrer"
                      style={{
                        filter: previewFilterForColorGrade(activeProject.colorGrade),
                        transform: `${currentAntiCopy.horizontalFlip ? 'scaleX(-1) ' : ''}${
                          currentAntiCopy.dynamicZoom ? 'scale(1.05)' : 'scale(1)'
                        }`,
                      }}
                      className="w-full h-full object-cover transition-transform duration-200"
                    />
                  ) : (
                    <Film className="w-10 h-10 text-zinc-700" />
                  )}

                  {/* LIVE TIKTOK TOP BANNER OVERLAY */}
                  {currentBannerStyle === 'white_pov_header' && selectedScene && (
                    <div className="absolute inset-x-0 top-0 bg-white border-b-2 border-black px-2.5 py-2 text-center space-y-0.5 pointer-events-none shadow-md">
                      <p className="text-[11px] font-black text-black tracking-tight uppercase leading-tight line-clamp-2">
                        {activeProject.povHeaderText ||
                          `POV: NADIE ESPERABA ESTA ESCENA DE ${activeProject.title.toUpperCase()}`}
                      </p>
                      <p className="font-mono text-[10px] font-black text-rose-600 tracking-wider uppercase">
                        {activeProject.title} · PARTE {(selectedScene.partIndex ?? 0) + 1} DE{' '}
                        {activeProject.partCount}
                      </p>
                    </div>
                  )}

                  {currentBannerStyle === 'top_bar_part_badge' && selectedScene && (
                    <div className="absolute inset-x-0 top-0 bg-black/80 border-b border-white/15 px-2.5 py-2 text-center space-y-1 pointer-events-none">
                      <p className="text-[11px] font-extrabold text-white tracking-wide uppercase truncate">
                        {activeProject.title}
                      </p>
                      <div className="inline-block px-2.5 py-0.5 rounded bg-rose-600 text-amber-300 font-mono text-[11px] font-black tracking-wider shadow">
                        PARTE {(selectedScene.partIndex ?? 0) + 1} DE {activeProject.partCount}
                      </div>
                    </div>
                  )}

                  {currentBannerStyle === 'floating_pill' && selectedScene && (
                    <div className="absolute top-3 inset-x-0 text-center pointer-events-none">
                      <span className="inline-block px-3 py-1 rounded-md bg-rose-600/95 text-white font-mono text-xs font-black tracking-wide shadow-lg">
                        PARTE {(selectedScene.partIndex ?? 0) + 1} DE {activeProject.partCount}
                      </span>
                    </div>
                  )}

                  {currentBannerStyle === 'center_bio_cta' && selectedScene && (
                    <div className="absolute inset-x-2 bottom-20 text-center pointer-events-none space-y-0.5">
                      <p className="font-mono text-[9px] font-bold tracking-wider uppercase text-white/85 drop-shadow-[0_2px_3px_rgba(0,0,0,0.95)]">
                        PELÍCULAS COMPLETAS:
                      </p>
                      <p className="font-sans text-xs font-extrabold tracking-wide text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.98)]">
                        {activeProject.watermarkText || 'CineAlquimista.com'}
                      </p>
                    </div>
                  )}

                  {/* Audio Interleaving Indicator on Preview */}
                  {selectedScene && (
                    <div className="absolute top-14 left-2 pointer-events-none">
                      <span className="px-2 py-0.5 rounded bg-black/75 border border-white/15 font-mono text-[10px] font-semibold text-emerald-300">
                        {selectedScene.keepOriginalDialogue || currentAudioMode === 'original_only'
                          ? '100% Diálogo Película'
                          : `Intercalado: ${(selectedScene.narrationDelaySec ?? activeProject.interleaveLeadInSec ?? 2.4).toFixed(1)}s Peli → Voz Guiada → Peli`}
                      </span>
                    </div>
                  )}

                  {/* Dynamic Subtitle Preview */}
                  {activeProject.subtitlePreset !== 'none' && selectedScene && (
                    <div
                      className={`absolute inset-x-2.5 text-center pointer-events-none ${
                        activeProject.subtitlePreset === 'kinetic_glow_center'
                          ? 'top-1/2 -translate-y-1/2'
                          : activeProject.subtitlePreset === 'single_word_flash'
                            ? 'bottom-24'
                            : 'bottom-4'
                      }`}
                    >
                      <div className="inline-block px-2.5 py-1 rounded-md bg-black/80 text-xs font-extrabold text-amber-300 leading-snug shadow-lg">
                        {censorPreviewTextForTikTok(
                          selectedScene.subtitleText || selectedScene.narrationText,
                          activeProject.tiktokCensorSubtitles
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Quick Monitor Mode Buttons (44px Touch Targets) */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleOpenClipPreview}
                disabled={!selectedScene || clipPreviewLoading}
                className="min-h-[44px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Reproducir toma real</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMonitorMode('storyboard');
                  setActiveRenderedPartUrl(null);
                }}
                className="min-h-[44px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-zinc-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Film className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Ver storyboard</span>
              </button>
            </div>

            {/* PRIMARY RENDER CTA BUTTON RIGHT BELOW PREVIEW */}
            {isRendering ? (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-300 truncate">{activeProject.statusMessage}</span>
                  <span className="font-mono font-bold text-rose-300 tabular-nums shrink-0">
                    {activeProject.progressPct}%
                  </span>
                </div>
                <div className="w-full h-3 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    style={{ width: `${Math.min(100, Math.max(0, activeProject.progressPct))}%` }}
                    className="h-full bg-gradient-to-r from-rose-500 via-[#9146FF] to-[#38BDF8] transition-all duration-300"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void cancelRender()}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-rose-500/20 border border-rose-500/45 text-xs sm:text-sm font-bold text-rose-200 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Square className="w-4 h-4" />
                  <span>
                    Renderizando ({activeProject.progressPct}%) · Pulsa para cancelar
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {hasUnrenderedChanges && activeProject.status === 'completed' && (
                  <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-medium">
                    Has editado el proyecto tras el último render. Pulsa abajo para regenerar los MP4 con tus cambios.
                  </div>
                )}
                <button
                  type="button"
                  disabled={!activeProject.scenes.length}
                  onClick={() => void startRender()}
                  className={`w-full min-h-[52px] px-4 rounded-xl text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                    hasUnrenderedChanges && activeProject.status === 'completed'
                      ? 'bg-amber-600 hover:bg-amber-500'
                      : 'bg-rose-600 hover:bg-rose-500'
                  }`}
                >
                  <RefreshCw className="w-4 h-4 shrink-0" />
                  <span>
                    {activeProject.status === 'completed'
                      ? hasUnrenderedChanges
                        ? `Aplicar Cambios y Regenerar ${activeProject.partCount} Partes MP4`
                        : `Actualizar las ${activeProject.partCount} Partes MP4`
                      : `Exportar ${activeProject.partCount} partes MP4`}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* RIGHT / BOTTOM ON MOBILE: CLEAN PART CARDS WITH 1-TAP DIRECT TIKTOK SHARE */}
          <div className="lg:col-span-7 space-y-3">
            <div className="rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-base text-white">
                    {activeProject.partCount} partes · Proyecto vertical
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Revisa las tomas, exporta los archivos MP4 y comprueba el vídeo final. Después podrás compartirlo desde el menú del dispositivo o descargarlo.
                  </p>
                </div>

                {activeProject.outputs.zipUrl && activeProject.status === 'completed' && !hasUnrenderedChanges && (
                  <button
                    type="button"
                    disabled={downloadingKey === 'zip'}
                    onClick={() =>
                      void handleVerifiedDownload(
                        activeProject.outputs.zipUrl!,
                        `TikTokPack_${activeProject.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24)}.zip`,
                        'zip'
                      )
                    }
                    className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {downloadingKey === 'zip' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileArchive className="w-4 h-4 text-rose-400" />
                    )}
                    <span>Descargar Pack .ZIP</span>
                  </button>
                )}
              </div>

              {/* Clean Mobile-First List of Parts */}
              <div className="space-y-3">
                {viralPartCards.map((card) => {
                  const pKey = `part-${card.partNumber}`;
                  const isCopied = copiedPartKey === pKey;
                  const isSharing = sharingPartKey === pKey;
                  const durationSec = card.renderedPart?.durationSec || card.estimatedSec;
                  const isReadyMp4 = Boolean(card.renderedPart);

                  return (
                    <div
                      key={pKey}
                      className={`rounded-2xl border p-3.5 space-y-3 transition-colors ${
                        card.partIndex === activePartTab
                          ? 'bg-[#0E101A] border-rose-500/45'
                          : 'bg-[#07080D] border-white/[0.08]'
                      }`}
                    >
                      {/* Part Title & Duration Header */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-xs sm:text-sm font-black text-rose-400 tracking-wide">
                            PARTE {card.partNumber} DE {card.totalParts}
                          </span>
                          <span className="text-zinc-600">·</span>
                          <span className="font-mono text-xs text-emerald-300 font-semibold tabular-nums">
                            {card.renderedPart ? '' : '~'}{formatSecClock(durationSec)}
                          </span>
                          {card.renderedPart && (
                            <>
                              <span className="text-zinc-600">·</span>
                              <span className="font-mono text-xs text-zinc-400 tabular-nums">
                                {(card.renderedPart.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                              </span>
                            </>
                          )}
                        </div>

                        {isReadyMp4 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setActivePartTab(card.partIndex);
                              setActiveRenderedPartUrl(card.renderedPart!.videoUrl);
                              setMonitorMode('rendered');
                            }}
                            className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 text-rose-400" />
                            <span>Ver MP4</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-zinc-400 font-medium">
                            {card.sceneCount} escenas listas
                          </span>
                        )}
                      </div>

                      {/* Viral Hook + Caption + Hashtags Box */}
                      <div className="p-2.5 rounded-xl bg-[#05060A] border border-white/[0.06] space-y-1">
                        <p className="text-xs sm:text-sm font-bold text-white leading-snug">
                          {card.hook}
                        </p>
                        <p className="text-xs text-zinc-400 line-clamp-2">{card.caption}</p>
                        <p className="text-[11px] font-mono text-rose-300 truncate pt-0.5">
                          {card.hashtags.join(' ')}
                        </p>
                      </div>

                      {/* Mobile-First Action Buttons (Minimum 46px height for effortless thumb tapping) */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <button
                          type="button"
                          disabled={isSharing || isRendering || !isReadyMp4}
                          onClick={() => void handleShareDirectToTikTok(card)}
                          className="sm:col-span-6 min-h-[48px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow transition-colors"
                        >
                          {isSharing ? (
                            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          ) : (
                            <Share2 className="w-4 h-4 shrink-0" />
                          )}
                          <span>
                            {isReadyMp4
                              ? `Compartir parte ${card.partNumber}`
                              : `Exportación pendiente`}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyPartViralText(
                              pKey,
                              card.hook,
                              card.caption,
                              card.hashtags
                            )
                          }
                          className={`sm:col-span-3 min-h-[48px] px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                            isCopied
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                              : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.1] text-zinc-200'
                          }`}
                        >
                          {isCopied ? (
                            <Check className="w-4 h-4 shrink-0" />
                          ) : (
                            <Copy className="w-4 h-4 shrink-0" />
                          )}
                          <span>{isCopied ? 'Copiado' : 'Copiar Texto'}</span>
                        </button>

                        {isReadyMp4 ? (
                          <button
                            type="button"
                            disabled={downloadingKey === pKey}
                            onClick={() =>
                              void handleVerifiedDownload(
                                card.renderedPart!.videoUrl,
                                card.renderedPart!.fileName,
                                pKey
                              )
                            }
                            className="sm:col-span-3 min-h-[48px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            {downloadingKey === pKey ? (
                              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                            ) : (
                              <Download className="w-4 h-4 shrink-0" />
                            )}
                            <span>Bajar MP4</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard
                                .writeText(card.pinnedSearchComment)
                                .then(() => {
                                  triggerHaptic('light');
                                  notify('Comentario Lupa SEO copiado al portapapeles.');
                                })
                                .catch(() => {});
                            }}
                            className="sm:col-span-3 min-h-[48px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Search className="w-3.5 h-3.5 shrink-0" />
                            <span>Lupa SEO</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Extra Master Export Actions when Completed */}
              {activeProject.status === 'completed' && activeProject.outputs.masterUrl && (
                <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={downloadingKey === 'master'}
                    onClick={() =>
                      void handleVerifiedDownload(
                        activeProject.outputs.masterUrl!,
                        activeProject.outputs.masterFileName || 'resumen_completo.mp4',
                        'master'
                      )
                    }
                    className="min-h-[44px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-emerald-400" />
                    <span>
                      Película Unida Master MP4 (
                      {((activeProject.outputs.masterSizeBytes || 0) / (1024 * 1024)).toFixed(1)} MB)
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onPlayVideo(activeProject.outputs.masterUrl!, {
                        title: `${activeProject.title} · CineStudio Pro`,
                        poster: activeProject.outputs.thumbnailUrl,
                      })
                    }
                    className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Pantalla Completa</span>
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
                      className="min-h-[44px] px-3.5 rounded-xl bg-sky-500/18 border border-sky-400/40 text-sky-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Tv className="w-3.5 h-3.5" />
                      <span>Enviar a TV</span>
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
                    className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {driveUploadingKey === 'Master' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5 text-sky-300" />
                    )}
                    <span>Guardar en Drive</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          STEP 3: AJUSTAR AUDIO INTERCALADO, ESTILO Y ESCENAS (SIMPLE MOBILE CARDS)
      ===================================================================== */}
      {activeProject && activeProject.status !== 'analyzing' && mobileStep === 'edit' && (
        <div className="space-y-4">
          {/* COPILOTO IA: EDICIÓN RÁPIDA POR INSTRUCCIÓN */}
          <section className="rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-sm sm:text-base text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#A78BFA]" />
                <span>Copiloto IA · Edición en 1 toque</span>
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: 'Thriller Oscuro', cmd: 'Hazlo más tenso y oscuro estilo thriller' },
                  { label: 'Ritmo Rápido HDR', cmd: 'Hazlo más épico, rápido y con color HDR' },
                  { label: '100% Solo Diálogo', cmd: 'Sin narrador, solo escenas y diálogo original' },
                  { label: 'Escudo Espejo', cmd: 'Activa escudo anti-copyright con espejo y zoom' },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={copilotLoading}
                    onClick={() => {
                      triggerHaptic('light');
                      void runCopilotEdit(preset.cmd).then((sum) => {
                        if (sum) notify(`Copiloto: ${sum}`);
                      });
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-[#9146FF]/25 border border-white/[0.1] hover:border-[#9146FF]/50 text-xs font-semibold text-zinc-200 cursor-pointer disabled:opacity-45 transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = copilotInput.trim();
                if (!q || copilotLoading) return;
                triggerHaptic('medium');
                void runCopilotEdit(q).then((sum) => {
                  if (sum) {
                    setCopilotInput('');
                    notify(`Copiloto: ${sum}`);
                  }
                });
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                value={copilotInput}
                onChange={(e) => setCopilotInput(e.target.value)}
                placeholder='Ej. "Haz los subtítulos más dramáticos y quita spoilers del final"...'
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#07080D] border border-white/[0.12] focus:border-[#9146FF] text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={copilotLoading || !copilotInput.trim()}
                className="min-h-[44px] px-4 rounded-xl bg-[#9146FF] hover:bg-[#7C3AED] disabled:opacity-45 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copilotLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>{copilotLoading ? 'Aplicando...' : 'Aplicar con IA'}</span>
              </button>
            </form>

            {/* OLLAMA (qwen2.5:1.5b) STUDIO CREATIVE ACTIONS & TRANSPARENCY */}
            <div className="pt-2.5 border-t border-white/[0.07] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-zinc-300 flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-white">
                    Motor Creativo: {activeProject.aiEngineMeta?.engine || aiCapabilities?.model || 'qwen2.5:1.5b'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-[11px] border ${
                      activeProject.aiEngineMeta?.usedOllama
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                        : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                    }`}
                  >
                    {activeProject.aiEngineMeta?.usedOllama
                      ? `Ollama activo${typeof activeProject.aiEngineMeta.durationMs === 'number' ? ` · ${activeProject.aiEngineMeta.durationMs}ms` : ''}`
                      : `Fallback determinista${activeProject.aiEngineMeta?.fallbackReason ? ` (${activeProject.aiEngineMeta.fallbackReason})` : ''}`}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAiCapabilities((v) => !v)}
                  className="min-h-[32px] px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] font-semibold text-zinc-300 cursor-pointer"
                >
                  {showAiCapabilities ? 'Ocultar matriz IA / Fallback' : 'Ver qué usa qwen2.5:1.5b vs Fallback'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { action: 'generate_script', label: 'Guión Escena IA' },
                    { action: 'synopsis', label: 'Sinopsis Anti-Spoiler' },
                    { action: 'scene_ideas', label: 'Ideas de Escenas' },
                    { action: 'shot_prompts', label: 'Prompts Plano/Luz' },
                    { action: 'polish_dialogue', label: 'Pulir Diálogo' },
                    { action: 'titles_tags', label: 'Títulos y Tags' },
                    { action: 'structure_sequences', label: 'Estructurar Secuencias' },
                  ] as Array<{ action: CineStudioAiAssistAction; label: string }>
                ).map((tool) => {
                  const busy = aiAssistAction === tool.action;
                  return (
                    <button
                      key={tool.action}
                      type="button"
                      disabled={Boolean(aiAssistAction) || copilotLoading}
                      onClick={() => {
                        triggerHaptic('light');
                        void runAiAssist(tool.action, {
                          sceneId: selectedScene?.id,
                        }).then((res) => {
                          if (res) notify(res.summary);
                        });
                      }}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#07080D] hover:bg-[#9146FF]/20 border border-white/[0.1] hover:border-[#9146FF]/50 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors"
                    >
                      {busy && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span>{tool.label}</span>
                    </button>
                  );
                })}
              </div>

              {(activeProject.synopsis || (activeProject.sceneIdeas && activeProject.sceneIdeas.length > 0) || lastAiResult?.items) && (
                <div className="p-2.5 rounded-xl bg-[#07080D] border border-white/[0.07] space-y-1.5 text-xs">
                  {activeProject.synopsis && (
                    <p className="text-zinc-200">
                      <span className="font-semibold text-[#A78BFA]">Sinopsis: </span>
                      {activeProject.synopsis}
                    </p>
                  )}
                  {(lastAiResult?.items || activeProject.sceneIdeas) && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {(lastAiResult?.items || activeProject.sceneIdeas || []).slice(0, 5).map((item) => (
                        <span
                          key={item}
                          className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.07] text-[11px] text-zinc-300"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {showAiCapabilities && aiCapabilities && (
                <div className="p-3 rounded-xl bg-[#07080D] border border-white/[0.09] space-y-2 text-xs">
                  <div className="font-mono text-[11px] text-zinc-400">
                    Modelo: {aiCapabilities.model} · keep_alive={String(aiCapabilities.keepAlive)} · num_ctx={aiCapabilities.numCtx} · timeout={aiCapabilities.timeoutMs}ms · {aiCapabilities.healthy ? 'Conectado' : 'Modo Fallback activo'}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <div className="font-bold text-[#A78BFA]">Ejecutado por {aiCapabilities.model}:</div>
                      {aiCapabilities.ollamaFunctions.map((fn) => (
                        <div key={fn.action} className="text-[11px] text-zinc-300">
                          <span className="font-semibold text-white">{fn.label}:</span> {fn.description}{' '}
                          <span className="text-amber-300/90">(Fallback: {fn.fallbackBehavior})</span>
                        </div>
                      ))}
                    </div>
                    <div className="space-y-1">
                      <div className="font-bold text-emerald-300">Determinista / Aislado de CPU IA:</div>
                      {aiCapabilities.deterministicFunctions.map((det) => (
                        <div key={det.feature} className="text-[11px] text-zinc-300">
                          <span className="font-semibold text-white">{det.feature}:</span> {det.description}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {/* CARD A: AUDIO INTERCALADO REALISTA (PELÍCULA + VOZ GUIADA) */}
            <section className="rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-sm sm:text-base text-white flex items-center gap-2">
                    <Mic className="w-4 h-4 text-emerald-400" />
                    <span>Audio Realista: Voz Película + Voz Guiada</span>
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Intercala el diálogo original de los actores con frases cortas de voz guiada.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {AUDIO_MODES.map((opt) => {
                  const active = currentAudioMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        void patchProject({ viralAudioMode: opt.id });
                        notify(`Modo de audio cambiado a: ${opt.shortTitle}`);
                      }}
                      className={`w-full p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                        active
                          ? 'bg-emerald-500/16 border-emerald-400 text-white'
                          : 'bg-[#07080D] border-white/[0.08] text-zinc-300 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs sm:text-sm text-white">
                          {opt.shortTitle}
                        </span>
                        {active && <Check className="w-4 h-4 text-emerald-300 shrink-0" />}
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5 leading-snug">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

              {currentAudioMode !== 'original_only' && (
                <div className="pt-2 border-t border-white/[0.08] space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                      Voz Guiada Neural
                    </label>
                    <select
                      value={activeProject.voiceId}
                      onChange={(e) => void patchProject({ voiceId: e.target.value })}
                      className="w-full min-h-[46px] px-3 rounded-xl bg-[#07080D] border border-white/[0.12] text-white text-xs sm:text-sm"
                    >
                      {CINE_STUDIO_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} ({v.lang})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-zinc-300 flex items-center justify-between mb-1">
                      <span>Velocidad de la voz guiada</span>
                      <span className="font-mono font-bold text-sky-300 tabular-nums">
                        {(activeProject.voiceRate || 1.04).toFixed(2)}x
                      </span>
                    </label>
                    <input
                      type="range"
                      min={0.85}
                      max={1.3}
                      step={0.05}
                      value={activeProject.voiceRate || 1.04}
                      onChange={(e) =>
                        void patchProject({
                          voiceRate: Number(e.target.value),
                        })
                      }
                      className="w-full accent-sky-400 h-2 cursor-pointer"
                    />
                  </div>

                  {currentAudioMode === 'interleaved_hybrid' && (
                    <div>
                      <label className="text-xs font-semibold text-zinc-300 flex items-center justify-between mb-1">
                        <span>Segundos de diálogo real al 100% antes de la voz guiada</span>
                        <span className="font-mono font-bold text-emerald-300">
                          {(activeProject.interleaveLeadInSec ?? 2.4).toFixed(1)}s
                        </span>
                      </label>
                      <input
                        type="range"
                        min={1.0}
                        max={5.5}
                        step={0.2}
                        value={activeProject.interleaveLeadInSec ?? 2.4}
                        onChange={(e) =>
                          void patchProject({
                            interleaveLeadInSec: Number(e.target.value),
                          })
                        }
                        className="w-full accent-emerald-400 h-2"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Duración garantizada por Parte */}
              <div className="pt-2 border-t border-white/[0.08] grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Número de Partes</label>
                  <select
                    value={activeProject.partCount}
                    onChange={(e) =>
                      void patchProject({
                        partCount: Number(e.target.value) as 2 | 3 | 4 | 5 | 6,
                      })
                    }
                    className="w-full min-h-[44px] px-2.5 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs font-semibold text-white font-mono"
                  >
                    <option value={4}>4 Partes</option>
                    <option value={5}>5 Partes</option>
                    <option value={6}>6 Partes</option>
                    <option value={3}>3 Partes</option>
                <option value={2}>2 Partes</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Duración por Parte</label>
                  <select
                    value={activeProject.targetDurationMin}
                    onChange={(e) =>
                      void patchProject({
                        targetDurationMin: Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 | 10,
                      })
                    }
                    className="w-full min-h-[44px] px-2.5 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs font-semibold text-white font-mono"
                  >
                    <option value={5}>~1 Min / parte (60s)</option>
                    <option value={6}>~1m 15s / parte (75s)</option>
                    <option value={4}>~52s / parte (&gt;45s)</option>
                    <option value={10}>~1m 35s / parte (95s)</option>
                  </select>
                </div>
              </div>
            </section>

            {/* CARD B: CARTEL PARTE X, SUBTÍTULOS Y TRUCOS 2.5M LIKES */}
            <section className="rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-4 space-y-3.5">
              <h3 className="font-display font-bold text-sm sm:text-base text-white flex items-center gap-2">
                <Flame className="w-4 h-4 text-rose-400" />
                <span>Cartel Parte X, Subtítulos y Trucos Virales</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Estilo Cartel PARTE X</label>
                  <select
                    value={currentBannerStyle}
                    onChange={(e) =>
                      void patchProject({
                        partBannerStyle: e.target.value as CineStudioPartBannerStyle,
                      })
                    }
                    className="w-full min-h-[44px] px-2.5 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs text-white"
                  >
                    {PART_BANNER_STYLES.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Estilo de Subtítulos</label>
                  <select
                    value={activeProject.subtitlePreset}
                    onChange={(e) =>
                      void patchProject({
                        subtitlePreset: e.target.value as CineStudioSubtitlePreset,
                      })
                    }
                    className="w-full min-h-[44px] px-2.5 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs text-white"
                  >
                    {SUBTITLE_PRESETS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs text-zinc-400 block mb-1">
                    {currentBannerStyle === 'center_bio_cta'
                      ? 'Tu Web / Bio ("PELÍCULAS COMPLETAS:")'
                      : 'Marca del Canal (ej. RIZER-EDITS)'}
                  </label>
                  <input
                    type="text"
                    value={activeProject.watermarkText}
                    onChange={(e) => void patchProject({ watermarkText: e.target.value }, false)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs text-white font-mono"
                  />
                </div>

                <div>
                  <label className="text-xs text-zinc-400 block mb-1">Filtro Nitidez / Color</label>
                  <select
                    value={activeProject.colorGrade}
                    onChange={(e) =>
                      void patchProject({ colorGrade: e.target.value as CineStudioColorGrade })
                    }
                    className="w-full min-h-[44px] px-2.5 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs text-white"
                  >
                    {COLOR_GRADES.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {currentBannerStyle === 'white_pov_header' && (
                <div>
                  <label className="text-xs text-zinc-400 block mb-1">
                    Texto Barra Blanca POV Superior
                  </label>
                  <input
                    type="text"
                    maxLength={48}
                    value={
                      activeProject.povHeaderText ||
                      `POV: NADIE ESPERABA ESTA ESCENA DE ${activeProject.title.toUpperCase()}`
                    }
                    onChange={(e) => void patchProject({ povHeaderText: e.target.value }, false)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#07080D] border border-white/[0.12] text-xs text-white font-semibold"
                  />
                </div>
              )}

              {/* Touch Checkboxes for 2.5M Likes Tricks & Anti-Copyright */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                <label className="min-h-[44px] px-3 rounded-xl bg-[#07080D] border border-white/[0.08] flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-zinc-200">Auto-censura TikTok (i***)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(activeProject.tiktokCensorSubtitles)}
                    onChange={(e) =>
                      void patchProject({ tiktokCensorSubtitles: e.target.checked })
                    }
                    className="accent-rose-500 w-4 h-4"
                  />
                </label>

                <label className="min-h-[44px] px-3 rounded-xl bg-[#07080D] border border-white/[0.08] flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-zinc-200">Misterio "¿Qué peli es?"</span>
                  <input
                    type="checkbox"
                    checked={Boolean(activeProject.mysteryNoTitleMode)}
                    onChange={(e) =>
                      void patchProject({ mysteryNoTitleMode: e.target.checked })
                    }
                    className="accent-rose-500 w-4 h-4"
                  />
                </label>

                <label className="min-h-[44px] px-3 rounded-xl bg-[#07080D] border border-white/[0.08] flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-zinc-200">Zoom + Anti-Copyright</span>
                  <input
                    type="checkbox"
                    checked={currentAntiCopy.dynamicZoom}
                    onChange={(e) =>
                      void patchProject({
                        antiCopyrightConfig: {
                          ...currentAntiCopy,
                          dynamicZoom: e.target.checked,
                        },
                      })
                    }
                    className="accent-sky-400 w-4 h-4"
                  />
                </label>

                <label className="min-h-[44px] px-3 rounded-xl bg-[#07080D] border border-white/[0.08] flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-zinc-200">Modo Espejo Horizontal</span>
                  <input
                    type="checkbox"
                    checked={currentAntiCopy.horizontalFlip}
                    onChange={(e) =>
                      void patchProject({
                        antiCopyrightConfig: {
                          ...currentAntiCopy,
                          horizontalFlip: e.target.checked,
                        },
                      })
                    }
                    className="accent-sky-400 w-4 h-4"
                  />
                </label>
              </div>
            </section>
          </div>

          {/* CARD C: ESCENAS DE CADA PARTE (EDICIÓN TÁCTIL RÁPIDA EN MÓVIL) */}
          <section className="rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-sm sm:text-base text-white">
                  Escenas de la Parte {activePartTab + 1} (Pulsa para cambiar entre Voz Película o Intercalado)
                </h3>
                <p className="text-xs text-zinc-400">
                  Puedes alternar qué escenas llevan solo la voz real de la película y cuáles intercalan voz guiada.
                </p>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto">
                {viralPartCards.map((c) => (
                  <button
                    key={`edit-part-${c.partNumber}`}
                    type="button"
                    onClick={() => handleSelectPartTab(c.partIndex)}
                    className={`min-h-[40px] px-3 rounded-lg font-mono text-xs font-bold cursor-pointer ${
                      c.partIndex === activePartTab
                        ? 'bg-rose-600 text-white'
                        : 'bg-[#07080D] border border-white/[0.1] text-zinc-300'
                    }`}
                  >
                    Parte {c.partNumber}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(activePartCard?.scenes || []).map((sc, sIdx) => {
                const isInterleaved = !sc.keepOriginalDialogue && activeProject.narrationEnabled;
                return (
                  <div
                    key={sc.id}
                    className="rounded-xl bg-[#07080D] border border-white/[0.1] p-3 space-y-2.5 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center gap-2.5">
                        {sc.thumbnailDataUrl ? (
                          <img
                            src={sc.thumbnailDataUrl}
                            alt=""
                            className="w-16 h-11 rounded-lg object-cover shrink-0 bg-black"
                          />
                        ) : (
                          <div className="w-16 h-11 rounded-lg bg-white/[0.05] shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white truncate">
                            Escena {sIdx + 1} · @{formatSecClock(sc.sourceStartSec)}
                          </p>
                          <p className="font-mono text-[11px] text-emerald-300 tabular-nums">
                            Duración: {Math.round(computeEffectiveSceneDuration(sc, activeProject))}s
                          </p>
                        </div>
                      </div>

                      {/* 1-Tap Switch: Interleaved vs 100% Movie Audio */}
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const nextScenes = activeProject.scenes.map((item) =>
                              item.id === sc.id
                                ? {
                                    ...item,
                                    keepOriginalDialogue: false,
                                    narrationDelaySec: activeProject.interleaveLeadInSec ?? 2.4,
                                    originalVolume: 0.96,
                                  }
                                : item
                            );
                            void patchProject(
                              {
                                narrationEnabled: true,
                                viralAudioMode:
                                  activeProject.viralAudioMode === 'original_only'
                                    ? 'interleaved_hybrid'
                                    : activeProject.viralAudioMode,
                                scenes: nextScenes,
                              },
                              true
                            );
                            notify('Escena en modo Intercalado (Diálogo Película + Voz Guiada).');
                          }}
                          className={`min-h-[40px] px-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                            isInterleaved
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                              : 'bg-[#0B0C13] border-white/[0.08] text-zinc-400'
                          }`}
                        >
                          Intercalado
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const nextScenes = activeProject.scenes.map((item) =>
                              item.id === sc.id
                                ? {
                                    ...item,
                                    keepOriginalDialogue: true,
                                    narrationDelaySec: 0,
                                    originalVolume: 1,
                                  }
                                : item
                            );
                            void patchProject({ scenes: nextScenes }, true);
                            notify('Escena en modo 100% Solo Voz Original de la Película.');
                          }}
                          className={`min-h-[40px] px-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                            !isInterleaved
                              ? 'bg-rose-500/20 border-rose-400 text-rose-100'
                              : 'bg-[#0B0C13] border-white/[0.08] text-zinc-400'
                          }`}
                        >
                          100% Voz Peli
                        </button>
                      </div>

                      <textarea
                        key={`${sc.id}-${sc.subtitleText || sc.narrationText}`}
                        rows={2}
                        defaultValue={sc.subtitleText || sc.narrationText}
                        onBlur={(e) => {
                          const val = e.target.value.trim();
                          if (val && val !== (sc.subtitleText || sc.narrationText)) {
                            const nextScenes = activeProject.scenes.map((item) =>
                              item.id === sc.id
                                ? {
                                    ...item,
                                    subtitleText: val,
                                    narrationText: val,
                                    wordTimestamps: [],
                                  }
                                : item
                            );
                            void patchProject({ scenes: nextScenes }, true);
                            notify('Texto actualizado y voz guiada sincronizada.');
                          }
                        }}
                        placeholder="Subtítulo o frase de voz guiada..."
                        className="w-full p-2 rounded-lg bg-[#0B0C13] border border-white/[0.1] text-xs text-white"
                      />

                      {sc.shotPrompt && (
                        <div className="p-2 rounded-lg bg-[#0B0C13] border border-white/[0.07] space-y-0.5 text-[11px] text-zinc-300">
                          <span className="font-mono text-[10px] text-[#A78BFA] uppercase">
                            Plano / Cámara / Luz:
                          </span>
                          <p className="leading-snug line-clamp-2">{sc.shotPrompt}</p>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setShowRadarModalForSceneId((curr) => (curr === sc.id ? null : sc.id))
                        }
                        className="flex-1 min-h-[40px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-semibold text-zinc-200 cursor-pointer"
                      >
                        Cambiar Toma
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(aiAssistAction)}
                        onClick={() => {
                          triggerHaptic('light');
                          void runAiAssist('shot_prompts', { sceneId: sc.id }).then((res) => {
                            if (res) notify(res.summary);
                          });
                        }}
                        title="Generar prompt de plano, cámara e iluminación con Ollama"
                        className="min-h-[40px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-[#9146FF]/20 border border-white/[0.1] text-xs font-semibold text-[#C4B5FD] inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Plano IA</span>
                      </button>

                      {isInterleaved && sc.narrationAudioUrl && (
                        <button
                          type="button"
                          onClick={() => handleToggleVoiceSample(sc.id, sc.narrationAudioUrl)}
                          title="Escuchar voz guiada de esta escena"
                          className={`min-h-[40px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                            playingVoiceSceneId === sc.id
                              ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                              : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.1] text-zinc-200'
                          }`}
                        >
                          {playingVoiceSceneId === sc.id ? (
                            <Square className="w-3.5 h-3.5" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                          <span>{playingVoiceSceneId === sc.id ? 'Parar' : 'Oír'}</span>
                        </button>
                      )}

                      {isInterleaved && (
                        <button
                          type="button"
                          disabled={ttsLoadingSceneId === sc.id}
                          onClick={() =>
                            void regenerateSceneTts(sc.id, {
                              narrationText: sc.narrationText,
                              subtitleText: sc.subtitleText,
                              voiceId: activeProject.voiceId,
                              voiceRate: activeProject.voiceRate,
                            }).then((ok) => {
                              if (ok) notify('Voz guiada regenerada.');
                            })
                          }
                          className="min-h-[40px] px-2.5 rounded-lg bg-[#9146FF]/25 border border-[#9146FF]/50 text-xs font-bold text-[#E9D5FF] inline-flex items-center gap-1 cursor-pointer"
                        >
                          {ttsLoadingSceneId === sc.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Mic className="w-3.5 h-3.5" />
                          )}
                          <span>Voz</span>
                        </button>
                      )}
                    </div>

                    {showRadarModalForSceneId === sc.id && (
                      <div className="pt-2 border-t border-white/[0.08] space-y-1.5 max-h-44 overflow-y-auto">
                        <p className="text-[11px] font-bold text-rose-300">
                          Elige otro momento viral de la película:
                        </p>
                        {activeProject.candidatePool.slice(0, 8).map((cand) => (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => {
                              void swapSceneCandidate(sc.id, cand.id);
                              setShowRadarModalForSceneId(null);
                              notify(`Toma cambiada a @${formatSecClock(cand.startSec)}`);
                            }}
                            className="w-full p-1.5 rounded-lg bg-[#0B0C13] hover:bg-white/[0.08] flex items-center justify-between text-left text-xs text-zinc-200 cursor-pointer"
                          >
                            <span>@{formatSecClock(cand.startSec)}</span>
                            <span className="font-mono text-[11px] text-rose-300">
                              Impacto {Math.round(((cand.audioPeakScore + cand.motionScore) / 2) * 100)}%
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Optional Advanced NLE Multi-Track Timeline Toggle */}
            <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowAdvancedTimeline((v) => !v)}
                className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {showAdvancedTimeline ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
                <span>
                  {showAdvancedTimeline
                    ? 'Ocultar Línea de Tiempo Multipista Avanzada'
                    : 'Mostrar Línea de Tiempo Multipista Avanzada (Opcional)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMobileStep('parts')}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Volver a Partes y Compartir en TikTok</span>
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

      <MarketingStudioDeck
        activeProject={activeProject}
        onProjectUpdated={(updated) => {
          void patchProject({ scenes: updated.scenes }, true);
        }}
        onPlayVideo={onPlayVideo}
        onNotify={notify}
      />
    </div>
  );
};
