/**
 * @module src/components/cinestudio/ViralStudioWorkspace
 * @description Optional complementary Viral Engine & TikTok Studio suite inside CineStudio Pro.
 * ZERO internal generative AI, ZERO fabricated trends, ZERO invented virality probabilities.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Film,
  Flame,
  Gauge,
  Loader2,
  Music,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Trash2,
  TrendingUp,
  Upload,
  Volume2,
} from 'lucide-react';
import type {
  CineStudioEndingMode,
  CineStudioHookSoundId,
  CineStudioMusicMood,
  CineStudioProject,
  CineStudioReframeMode,
  CineStudioResolution,
  CineStudioSubtitlePreset,
} from '../../../shared/cineStudioTypes';
import { DEFAULT_HOOK_SOUND_ID } from '../../../shared/cineStudioHookSounds';
import { StudioHookSoundPicker } from './StudioHookSoundPicker';
import { useCineStudioLang } from './cineStudioLangContext';
import {
  AUDITED_REFERENCE_REPOS,
  buildSeoStudioPackage,
  CAPTION_STUDIO_PRESETS,
  DEFAULT_CINESTUDIO_CONTENT_PLAN,
  evaluateHookWindow,
  evaluateRetentionMetrics,
  evaluateSafeZoneAndQualityReport,
  getCaptionStudioPresetSpec,
  getViralEditingProfile,
  VIRAL_EDITING_PROFILES,
  type CineStudioReferenceProfile,
  type PerformanceInsightsReport,
  type PublishedVideoMetricEntry,
  type TrendingMovieOrSeriesItem,
  type ViralEditingProfileId,
  type ViralPlatformSafeZone,
  type ViralTrendRegion,
  type ViralTrendSnapshot,
} from '../../../shared/cineStudioViralStudio';

type ViralTabId =
  | 'trends'
  | 'analyzer'
  | 'captions'
  | 'retention'
  | 'seo'
  | 'audio'
  | 'qa'
  | 'performance';

export interface ViralStudioWorkspaceProps {
  activeProject: CineStudioProject | null;
  selectedEditingProfileId: ViralEditingProfileId;
  selectedCaptionPreset: CineStudioSubtitlePreset;
  selectedReframeMode: CineStudioReframeMode;
  selectedResolution: CineStudioResolution;
  selectedMusicMood: CineStudioMusicMood;
  selectedHookSoundId?: CineStudioHookSoundId;
  selectedHookSoundVolume?: number;
  selectedEndingMode: CineStudioEndingMode;
  hideMovieTitleInSeo: boolean;
  trendRegion: ViralTrendRegion;
  onChangeTrendRegion: (region: ViralTrendRegion) => void;
  onApplyEditingProfile: (profileId: ViralEditingProfileId) => void;
  onApplyCaptionPreset: (preset: CineStudioSubtitlePreset) => void;
  onApplyMusicMood: (mood: CineStudioMusicMood) => void;
  onApplyHookSound?: (hookSoundId: CineStudioHookSoundId) => void;
  onApplyHookSoundVolume?: (volume: number) => void;
  onSelectTrendingMovie: (item: TrendingMovieOrSeriesItem) => void;
  onNotify: (msg: string) => void;
}

const TABS: Array<{ id: ViralTabId; es: string; en: string; icon: React.FC<{ size?: number; className?: string }> }> = [
  { id: 'trends', es: 'Tendencias', en: 'Trends', icon: TrendingUp },
  { id: 'analyzer', es: 'Analizador', en: 'Analyzer', icon: Activity },
  { id: 'captions', es: 'Subtítulos', en: 'Captions', icon: Subtitles },
  { id: 'retention', es: 'Gancho y Ritmo', en: 'Hook & Pacing', icon: Gauge },
  { id: 'seo', es: 'SEO Studio', en: 'SEO Studio', icon: Search },
  { id: 'audio', es: 'Audio Studio', en: 'Audio Studio', icon: Volume2 },
  { id: 'qa', es: 'Safe Zone y QA', en: 'Safe Zone & QA', icon: ShieldCheck },
  { id: 'performance', es: 'Rendimiento', en: 'Performance', icon: BarChart3 },
];

const REGIONS: Array<{ id: ViralTrendRegion; es: string; en: string }> = [
  { id: 'ES', es: 'España (ES)', en: 'Spain (ES)' },
  { id: 'MX', es: 'México (MX)', en: 'Mexico (MX)' },
  { id: 'AR', es: 'Argentina (AR)', en: 'Argentina (AR)' },
  { id: 'CO', es: 'Colombia (CO)', en: 'Colombia (CO)' },
  { id: 'US', es: 'EE. UU. (US)', en: 'USA (US)' },
];

const AUDIO_MOOD_OPTIONS: Array<{ id: CineStudioMusicMood; es: string; en: string; descEs: string; descEn: string }> = [
  { id: 'none', es: 'Sin música adicional', en: 'No extra music', descEs: 'Solo voz neuronal + audio original con ducking', descEn: 'Neural voice + original audio with ducking only' },
  { id: 'epic_tension', es: 'Tensión Épica', en: 'Epic Tension', descEs: 'Atmósfera rítmica sutil para giros y acción', descEn: 'Subtle rhythmic bed for twists and action' },
  { id: 'dark_thriller', es: 'Thriller Oscuro', en: 'Dark Thriller', descEs: 'Subgraves contenidos para suspense y misterio', descEn: 'Restrained sub-bass for suspense and mystery' },
  { id: 'emotional_drama', es: 'Drama Emocional', en: 'Emotional Drama', descEs: 'Fondo cálido y mínimo que deja respirar el diálogo', descEn: 'Warm, minimal bed that lets dialogue breathe' },
];

export const ViralStudioWorkspace: React.FC<ViralStudioWorkspaceProps> = ({
  activeProject,
  selectedEditingProfileId,
  selectedCaptionPreset,
  selectedReframeMode,
  selectedResolution,
  selectedMusicMood,
  selectedHookSoundId,
  selectedHookSoundVolume,
  selectedEndingMode,
  hideMovieTitleInSeo,
  trendRegion,
  onChangeTrendRegion,
  onApplyEditingProfile,
  onApplyCaptionPreset,
  onApplyMusicMood,
  onApplyHookSound,
  onApplyHookSoundVolume,
  onSelectTrendingMovie,
  onNotify,
}) => {
  const { isEn, t } = useCineStudioLang();
  const [activeTab, setActiveTab] = useState<ViralTabId>('trends');
  const [localHookSoundId, setLocalHookSoundId] = useState<CineStudioHookSoundId>(
    selectedHookSoundId ?? activeProject?.hookSoundId ?? DEFAULT_HOOK_SOUND_ID,
  );
  const [localHookVolume, setLocalHookVolume] = useState<number>(
    selectedHookSoundVolume ?? activeProject?.sfxVolume ?? 0.42,
  );

  // Trend Radar state
  const [trends, setTrends] = useState<ViralTrendSnapshot | null>(null);
  const [trendsLoading, setTrendsLoading] = useState(false);
  const [trendsError, setTrendsError] = useState<string | null>(null);
  const [manualHashtags, setManualHashtags] = useState('');
  const [manualAudios, setManualAudios] = useState('');
  const [manualSaving, setManualSaving] = useState(false);

  // Analyzer & Profiles state
  const [savedProfiles, setSavedProfiles] = useState<CineStudioReferenceProfile[]>([]);
  const [analyzerBusy, setAnalyzerBusy] = useState(false);
  const [analyzerError, setAnalyzerError] = useState<string | null>(null);
  const [analyzerName, setAnalyzerName] = useState('');
  const [selectedRefProfile, setSelectedRefProfile] = useState<CineStudioReferenceProfile | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Caption Studio preview state
  const [previewWordIdx, setPreviewWordIdx] = useState(0);
  const [previewSafeZone, setPreviewSafeZone] = useState<ViralPlatformSafeZone>('tiktok');
  const [captionAnimating, setCaptionAnimating] = useState(true);

  // SEO Studio state
  const [seoTargetPartIdx, setSeoTargetPartIdx] = useState(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Performance Tracker state
  const [perfEntries, setPerfEntries] = useState<PublishedVideoMetricEntry[]>([]);
  const [perfInsights, setPerfInsights] = useState<PerformanceInsightsReport | null>(null);
  const [perfLoading, setPerfLoading] = useState(false);
  const [perfForm, setPerfForm] = useState({
    movieTitle: '',
    platform: 'tiktok' as 'tiktok' | 'reels' | 'shorts',
    formatType: 'recap_part' as 'recap_part' | 'viral_clip',
    durationSec: '55',
    editingProfileId: selectedEditingProfileId,
    captionPreset: selectedCaptionPreset,
    hookText: '',
    hashtags: '',
    views: '',
    likes: '',
    comments: '',
    shares: '',
    saves: '',
    avgWatchTimeSec: '',
    completionRatePct: '',
    followersGained: '',
  });
  const [importCsvText, setImportCsvText] = useState('');
  const [showRepoAudit, setShowRepoAudit] = useState(false);

  // Audio Studio preferences (UI reference aligned with engine defaults)
  const [audioDucking, setAudioDucking] = useState(true);
  const [audioTrimSilences, setAudioTrimSilences] = useState(true);
  const [audioSmoothFades, setAudioSmoothFades] = useState(true);
  const [audioBeatSync, setAudioBeatSync] = useState(true);

  const trendsAbortRef = useRef<AbortController | null>(null);

  const loadTrends = useCallback(async (region: ViralTrendRegion, refresh = false) => {
    trendsAbortRef.current?.abort();
    const ctrl = new AbortController();
    trendsAbortRef.current = ctrl;
    setTrendsLoading(true);
    setTrendsError(null);
    try {
      const res = await fetch(
        `/api/cinestudio/viral-studio/trends?region=${encodeURIComponent(region)}${refresh ? '&refresh=1' : ''}`,
        { signal: ctrl.signal }
      );
      const data = (await res.json()) as { ok?: boolean; snapshot?: ViralTrendSnapshot; error?: string };
      if (!res.ok || !data.ok || !data.snapshot) {
        throw new Error(data.error || t('No se pudieron consultar las tendencias.', 'Could not fetch trends.'));
      }
      setTrends(data.snapshot);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setTrendsError((err as Error).message || t('Error cargando tendencias reales.', 'Error loading live trends.'));
      }
    } finally {
      if (trendsAbortRef.current === ctrl) {
        setTrendsLoading(false);
      }
    }
  }, [t]);

  const loadProfiles = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/cinestudio/viral-studio/profiles', { signal });
      const data = (await res.json()) as { ok?: boolean; savedProfiles?: CineStudioReferenceProfile[] };
      if (res.ok && data.ok && Array.isArray(data.savedProfiles)) {
        setSavedProfiles(data.savedProfiles);
        setSelectedRefProfile((prev) => prev || data.savedProfiles?.[0] || null);
      }
    } catch {
      // Non-blocking
    }
  }, []);

  const loadPerformance = useCallback(async (signal?: AbortSignal) => {
    setPerfLoading(true);
    try {
      const res = await fetch('/api/cinestudio/viral-studio/performance', { signal });
      const data = (await res.json()) as {
        ok?: boolean;
        entries?: PublishedVideoMetricEntry[];
        insights?: PerformanceInsightsReport;
      };
      if (res.ok && data.ok) {
        setPerfEntries(data.entries || []);
        setPerfInsights(data.insights || null);
      }
    } catch {
      // Non-blocking
    } finally {
      setPerfLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTrends(trendRegion, false);
    return () => {
      trendsAbortRef.current?.abort();
    };
  }, [trendRegion, loadTrends]);

  useEffect(() => {
    const ctrl = new AbortController();
    void loadProfiles(ctrl.signal);
    void loadPerformance(ctrl.signal);
    return () => ctrl.abort();
  }, [loadProfiles, loadPerformance]);

  useEffect(() => {
    if (activeTab !== 'captions' || !captionAnimating) return;
    const id = window.setInterval(() => {
      setPreviewWordIdx((prev) => (prev + 1) % 6);
    }, 520);
    return () => window.clearInterval(id);
  }, [activeTab, captionAnimating]);

  const copyText = useCallback(
    async (key: string, value: string, label: string) => {
      try {
        await navigator.clipboard.writeText(value);
        setCopiedKey(key);
        onNotify(t(`${label} copiado.`, `${label} copied.`));
        window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1600);
      } catch {
        onNotify(t('No se pudo copiar automáticamente.', 'Could not copy automatically.'));
      }
    },
    [onNotify, t]
  );

  const handleSaveManualTrends = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualHashtags.trim() && !manualAudios.trim()) return;
    setManualSaving(true);
    try {
      const res = await fetch('/api/cinestudio/viral-studio/trends/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          region: trendRegion,
          hashtagsText: manualHashtags,
          audiosText: manualAudios,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; snapshot?: ViralTrendSnapshot; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || t('Error guardando tendencias manuales', 'Error saving manual trends'));
      if (data.snapshot) setTrends(data.snapshot);
      setManualHashtags('');
      setManualAudios('');
      onNotify(t('Tendencias de Creative Center añadidas.', 'Creative Center trends added.'));
    } catch (err) {
      onNotify((err as Error).message || t('Error al guardar.', 'Failed to save.'));
    } finally {
      setManualSaving(false);
    }
  };

  const handleUploadAnalyzeVideo = async (file: File) => {
    setAnalyzerBusy(true);
    setAnalyzerError(null);
    try {
      const res = await fetch('/api/cinestudio/viral-studio/analyze-video', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'video/mp4',
          'X-File-Name': encodeURIComponent(file.name),
          'X-Profile-Name': encodeURIComponent(analyzerName.trim() || file.name.replace(/\.[^.]+$/, '')),
          'X-Save-Profile': '1',
        },
        body: file,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        profile?: CineStudioReferenceProfile;
        savedProfiles?: CineStudioReferenceProfile[];
        error?: string;
      };
      if (!res.ok || !data.ok || !data.profile) {
        throw new Error(data.error || t('FFmpeg no pudo analizar este vídeo.', 'FFmpeg could not analyze this video.'));
      }
      setSelectedRefProfile(data.profile);
      if (data.savedProfiles) setSavedProfiles(data.savedProfiles);
      setAnalyzerName('');
      onNotify(t(
        `Perfil técnico "${data.profile.name}" creado. Archivo temporal eliminado.`,
        `Technical profile "${data.profile.name}" created. Temp file deleted.`
      ));
    } catch (err) {
      setAnalyzerError((err as Error).message || t('Error analizando el vídeo.', 'Error analyzing video.'));
    } finally {
      setAnalyzerBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAnalyzeActiveProjectPart = async (fileKey: string) => {
    if (!activeProject) return;
    setAnalyzerBusy(true);
    setAnalyzerError(null);
    try {
      const res = await fetch('/api/cinestudio/viral-studio/analyze-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeProject.id,
          fileKey,
          profileName: `${activeProject.title} · ${fileKey.replace(/\.mp4$/i, '')}`,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        profile?: CineStudioReferenceProfile;
        savedProfiles?: CineStudioReferenceProfile[];
        error?: string;
      };
      if (!res.ok || !data.ok || !data.profile) {
        throw new Error(data.error || t('No se pudo analizar el MP4 del proyecto.', 'Could not analyze project MP4.'));
      }
      setSelectedRefProfile(data.profile);
      if (data.savedProfiles) setSavedProfiles(data.savedProfiles);
      onNotify(t(`Perfil "${data.profile.name}" extraído del proyecto.`, `Profile "${data.profile.name}" extracted from project.`));
    } catch (err) {
      setAnalyzerError((err as Error).message || t('Error al analizar.', 'Analysis failed.'));
    } finally {
      setAnalyzerBusy(false);
    }
  };

  const handleDeleteProfile = async (id: string) => {
    const res = await fetch(`/api/cinestudio/viral-studio/profiles/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const data = (await res.json()) as { ok?: boolean; savedProfiles?: CineStudioReferenceProfile[] };
    if (res.ok && data.ok) {
      const next = data.savedProfiles || [];
      setSavedProfiles(next);
      setSelectedRefProfile((cur) => (cur?.id === id ? next[0] || null : cur));
      onNotify(t('Perfil eliminado.', 'Profile deleted.'));
    }
  };

  const handleDownloadProfileJson = (profile: CineStudioReferenceProfile) => {
    const blob = new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `editing_profile_${profile.name.replace(/[^a-zA-Z0-9_-]+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddPerformance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!perfForm.movieTitle.trim()) return;
    try {
      const res = await fetch('/api/cinestudio/viral-studio/performance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movieTitle: perfForm.movieTitle.trim(),
          platform: perfForm.platform,
          formatType: perfForm.formatType,
          durationSec: Number(perfForm.durationSec) || 55,
          editingProfileId: perfForm.editingProfileId,
          captionPreset: perfForm.captionPreset,
          hookText: perfForm.hookText,
          hashtags: perfForm.hashtags,
          views: Number(perfForm.views) || 0,
          likes: Number(perfForm.likes) || 0,
          comments: Number(perfForm.comments) || 0,
          shares: Number(perfForm.shares) || 0,
          saves: Number(perfForm.saves) || 0,
          avgWatchTimeSec: Number(perfForm.avgWatchTimeSec) || 0,
          completionRatePct: Number(perfForm.completionRatePct) || 0,
          followersGained: Number(perfForm.followersGained) || 0,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        entries?: PublishedVideoMetricEntry[];
        insights?: PerformanceInsightsReport;
        error?: string;
      };
      if (!res.ok || !data.ok) throw new Error(data.error || t('Error guardando estadística.', 'Error saving metric.'));
      setPerfEntries(data.entries || []);
      setPerfInsights(data.insights || null);
      setPerfForm((prev) => ({
        ...prev,
        movieTitle: '',
        hookText: '',
        hashtags: '',
        views: '',
        likes: '',
        comments: '',
        shares: '',
        saves: '',
        avgWatchTimeSec: '',
        completionRatePct: '',
        followersGained: '',
      }));
      onNotify(t('Estadística real guardada.', 'Live metric saved.'));
    } catch (err) {
      onNotify((err as Error).message || t('Error al guardar.', 'Failed to save.'));
    }
  };

  const handleImportCsv = async () => {
    if (!importCsvText.trim()) return;
    try {
      const res = await fetch('/api/cinestudio/viral-studio/performance/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText: importCsvText }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        importedCount?: number;
        entries?: PublishedVideoMetricEntry[];
        insights?: PerformanceInsightsReport;
        error?: string;
      };
      if (!res.ok || !data.ok) throw new Error(data.error || t('CSV inválido.', 'Invalid CSV.'));
      setPerfEntries(data.entries || []);
      setPerfInsights(data.insights || null);
      setImportCsvText('');
      onNotify(t(`${data.importedCount || 0} registros importados.`, `${data.importedCount || 0} entries imported.`));
    } catch (err) {
      onNotify((err as Error).message || t('Error importando CSV.', 'Error importing CSV.'));
    }
  };

  const handleDeletePerfEntry = async (id: string) => {
    const res = await fetch(`/api/cinestudio/viral-studio/performance/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const data = (await res.json()) as {
      ok?: boolean;
      entries?: PublishedVideoMetricEntry[];
      insights?: PerformanceInsightsReport;
    };
    if (res.ok && data.ok) {
      setPerfEntries(data.entries || []);
      setPerfInsights(data.insights || null);
      onNotify(t('Registro eliminado.', 'Entry deleted.'));
    }
  };

  const activeCaptionSpec = useMemo(
    () => getCaptionStudioPresetSpec(selectedCaptionPreset),
    [selectedCaptionPreset]
  );

  const activeProfileSpec = useMemo(
    () => getViralEditingProfile(selectedEditingProfileId),
    [selectedEditingProfileId]
  );

  const hookAudit = useMemo(() => {
    return evaluateHookWindow({
      scenes: activeProject?.scenes || [],
      partIndex: 0,
      subtitlePreset: selectedCaptionPreset,
      coldOpenNoSubsSec: activeProject?.coldOpenNoSubsSec,
      postRenderQc: activeProject?.errorReport?.postRenderQc?.[0],
      analyzedMetrics: selectedRefProfile?.metrics,
    });
  }, [activeProject, selectedCaptionPreset, selectedRefProfile]);

  const retentionAudit = useMemo(() => {
    return evaluateRetentionMetrics({
      scenes: activeProject?.scenes || [],
      profileId: selectedEditingProfileId,
      syncConfidence: activeProject?.syncConfidence,
      srtOffsetMs: activeProject?.srtOffsetMs,
    });
  }, [activeProject, selectedEditingProfileId]);

  const qaAudit = useMemo(() => {
    return evaluateSafeZoneAndQualityReport({
      platform: previewSafeZone,
      resolution: selectedResolution,
      reframeMode: selectedReframeMode,
      subtitlePreset: selectedCaptionPreset,
      captionPosition:
        activeCaptionSpec.safeZonePosition === 'upper_middle'
          ? 'upper_middle'
          : activeCaptionSpec.safeZonePosition,
      respectSafeZone: true,
      targetPartDurationSec: activeProfileSpec.targetPartDurationSec,
      actualPartDurationSec: activeProject?.outputs?.parts?.[0]?.durationSec,
      syncConfidence: activeProject?.syncConfidence,
      postRenderQc: activeProject?.errorReport?.postRenderQc?.[0],
    });
  }, [
    previewSafeZone,
    selectedResolution,
    selectedReframeMode,
    selectedCaptionPreset,
    activeCaptionSpec.safeZonePosition,
    activeProfileSpec.targetPartDurationSec,
    activeProject,
  ]);

  const seoTargets = useMemo(() => {
    const parts = (activeProject?.partMeta || []).map((pm, idx) => ({
      label: t(`Parte ${pm.partNumber || idx + 1}`, `Part ${pm.partNumber || idx + 1}`),
      isViralClip: false,
      partNumber: pm.partNumber || idx + 1,
      hookTitle: pm.hookTitle,
      description: pm.tiktokDescription,
      hashtags: pm.tiktokHashtags,
      pinnedComment: pm.tiktokPinnedComment,
      revealComment: pm.tiktokRevealComment,
    }));
    const clips = (activeProject?.viralClips || []).map((vc, idx) => ({
      label: t(`Clip Viral #${vc.rank || idx + 1}`, `Viral Clip #${vc.rank || idx + 1}`),
      isViralClip: true,
      partNumber: vc.rank || idx + 1,
      hookTitle: vc.hookTitle || vc.title,
      description: vc.tiktok?.description,
      hashtags: vc.tiktok?.hashtags,
      pinnedComment: vc.tiktok?.pinnedComment,
      revealComment: vc.tiktok?.revealComment,
    }));
    if (parts.length === 0 && clips.length === 0) {
      return [
        {
          label: t('Plantilla Parte 1', 'Part 1 Template'),
          isViralClip: false,
          partNumber: 1,
          hookTitle: '',
          description: '',
          hashtags: [] as string[],
          pinnedComment: '',
          revealComment: '',
        },
      ];
    }
    return [...parts, ...clips];
  }, [activeProject, t]);

  const seoPackage = useMemo(() => {
    const chosen = seoTargets[Math.min(seoTargetPartIdx, seoTargets.length - 1)];
    return buildSeoStudioPackage({
      movieTitle: activeProject?.title || t('Tu película', 'Your movie'),
      year: activeProject?.year,
      partNumber: chosen.partNumber,
      totalParts: activeProject?.partCount || DEFAULT_CINESTUDIO_CONTENT_PLAN.partCount,
      isViralClip: chosen.isViralClip,
      hookTitle: chosen.hookTitle,
      description: chosen.description,
      hashtags: chosen.hashtags,
      pinnedComment: chosen.pinnedComment,
      revealComment: chosen.revealComment,
      hideMovieTitleInSeo,
      trends,
    });
  }, [seoTargets, seoTargetPartIdx, activeProject, hideMovieTitleInSeo, trends, t]);

  const sampleWords = isEn
    ? ['Nobody', 'expected', 'this', 'plot', 'twist', 'here']
    : ['Nadie', 'esperaba', 'este', 'giro', 'al', 'final'];
  const groupLen = Math.min(activeCaptionSpec.maxWordsPerBlock, 4);
  const startIdx = Math.floor(previewWordIdx / groupLen) * groupLen;
  const visiblePreviewWords = sampleWords.slice(startIdx, startIdx + groupLen);
  const activeRelIdx = previewWordIdx - startIdx;

  return (
    <section className="rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-4 sm:p-6 space-y-5 overflow-x-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h2 className="font-display font-bold text-lg sm:text-xl text-white flex items-center gap-2">
            <Flame className="w-5 h-5 text-rose-400 shrink-0" />
            <span>Viral Studio</span>
          </h2>
          <p className="text-xs sm:text-sm text-zinc-400">
            {t(
              'Herramientas técnicas reales para TikTok, Reels y Shorts. Cero IA generativa interna, cero métricas inventadas.',
              'Real technical tools for TikTok, Reels & Shorts. Zero internal generative AI, zero fake metrics.'
            )}
          </p>
        </div>
        <div className="text-xs text-zinc-400 tabular-nums shrink-0">
          {t('Perfil activo:', 'Active profile:')} <strong className="text-white">{activeProfileSpec.name}</strong> · {t('Subtítulos:', 'Captions:')}{' '}
          <strong className="text-white">{activeCaptionSpec.name}</strong>
        </div>
      </div>

      {/* Scrollable clean tab bar */}
      <nav
        aria-label={t('Secciones de Viral Studio', 'Viral Studio sections')}
        className="flex gap-1.5 overflow-x-auto pb-1 border-b border-white/[0.08]"
      >
        {TABS.map(({ id, es, en, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'bg-emerald-500/18 text-emerald-100 border border-emerald-400/45'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.05] border border-transparent'
              }`}
            >
              <Icon size={15} className="shrink-0" />
              <span>{t(es, en)}</span>
            </button>
          );
        })}
      </nav>

      {/* 1. TREND RADAR */}
      {activeTab === 'trends' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-medium text-zinc-400 flex items-center gap-2">
                {t('Región', 'Region')}
                <select
                  value={trendRegion}
                  onChange={(e) => onChangeTrendRegion(e.target.value as ViralTrendRegion)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#101018] border border-white/[0.1] text-xs font-semibold text-white"
                >
                  {REGIONS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {t(r.es, r.en)}
                    </option>
                  ))}
                </select>
              </label>
              {trends && (
                <span className="text-[11px] text-zinc-400 tabular-nums">
                  {trends.fromCache ? t('En caché', 'Cached') : t('Actualizado', 'Updated')} · {trends.fetchedAt.slice(11, 16)} UTC
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={trendsLoading}
              onClick={() => void loadTrends(trendRegion, true)}
              className="min-h-[42px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {trendsLoading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              <span>{t('Actualizar tendencias', 'Refresh trends')}</span>
            </button>
          </div>

          {trendsError && (
            <div role="alert" className="rounded-xl bg-rose-500/12 border border-rose-400/35 p-3 text-xs text-rose-100">
              {trendsError}
            </div>
          )}

          {trends && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {trends.sources.map((src) => (
                <div
                  key={src.id}
                  className="rounded-xl bg-[#101018] border border-white/[0.07] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-xs font-semibold text-white truncate">{src.name}</strong>
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                        src.mode === 'live'
                          ? 'text-emerald-300'
                          : src.mode === 'protected_portal'
                            ? 'text-amber-300'
                            : 'text-zinc-500'
                      }`}
                    >
                      {src.mode === 'live'
                        ? t(`${src.itemCount} reales`, `${src.itemCount} live`)
                        : src.mode === 'protected_portal'
                          ? t('Manual', 'Manual')
                          : t('No disp.', 'Unavail.')}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-snug">{src.note}</p>
                  {src.officialUrl && (
                    <a
                      href={src.officialUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300 hover:underline pt-0.5"
                    >
                      <span>{t('Abrir fuente oficial', 'Open official source')}</span>
                      <ExternalLink size={11} />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}

          {trends && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Movies & Series */}
              <div className="lg:col-span-2 rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Film size={15} className="text-rose-400" />
                    <span>{t(`Películas y series en tendencia (${trendRegion})`, `Trending movies & series (${trendRegion})`)}</span>
                  </h3>
                  <span className="text-[11px] text-zinc-400 tabular-nums">
                    {trends.moviesAndSeries.length} {t('títulos', 'titles')}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {trends.moviesAndSeries.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl bg-[#0A0B11] border border-white/[0.06] p-2.5 flex items-center gap-3"
                    >
                      {item.poster && (
                        <img
                          src={item.poster}
                          alt=""
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-11 h-16 rounded-lg object-cover shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-xs font-bold text-white truncate">{item.title}</p>
                        <p className="text-[11px] text-zinc-400 tabular-nums truncate">
                          {item.mediaType === 'tv' ? t('Serie', 'Series') : t('Película', 'Movie')}
                          {item.year ? ` · ${item.year}` : ''} · Pop. {Math.round(item.popularity)}
                        </p>
                        {item.genres.length > 0 && (
                          <p className="text-[10px] text-zinc-500 truncate">{item.genres.join(', ')}</p>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectTrendingMovie(item)}
                          className="mt-1 min-h-[30px] px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-[11px] font-semibold text-emerald-100 cursor-pointer"
                        >
                          {t('Usar en Paso 1', 'Use in Step 1')}
                        </button>
                      </div>
                    </div>
                  ))}
                  {trends.moviesAndSeries.length === 0 && (
                    <p className="text-xs text-zinc-400 col-span-2 py-6 text-center">
                      {t('Sin títulos disponibles desde TMDB en este momento.', 'No titles available from TMDB right now.')}
                    </p>
                  )}
                </div>
              </div>

              {/* Keywords, Hashtags & Audio Reference */}
              <div className="space-y-4">
                <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-3">
                  <h3 className="text-sm font-bold text-white">{t('Hashtags y keywords reales', 'Live hashtags & keywords')}</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {trends.hashtags.slice(0, 14).map((h) => (
                      <button
                        key={h.tag}
                        type="button"
                        onClick={() => void copyText(h.tag, h.tag, h.tag)}
                        className="px-2.5 py-1 rounded-lg bg-[#0A0B11] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] text-zinc-200 cursor-pointer"
                        title={t(`Fuente: ${h.source}`, `Source: ${h.source}`)}
                      >
                        {h.tag}
                      </button>
                    ))}
                  </div>
                  <div className="border-t border-white/[0.06] pt-2.5 space-y-1.5 max-h-[150px] overflow-y-auto">
                    {trends.keywords.slice(0, 10).map((kw, i) => (
                      <div key={`${kw.keyword}-${i}`} className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-zinc-200 truncate">{kw.keyword}</span>
                        <span className="text-[10px] text-zinc-500 tabular-nums shrink-0">
                          {kw.trafficLabel || kw.source}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-2.5">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Music size={14} className="text-sky-400" />
                    <span>{t('Audios en tendencia (referencia)', 'Trending sounds (reference)')}</span>
                  </h3>
                  <p className="text-[10px] text-amber-200/80 leading-snug">
                    {t(
                      'Informativo únicamente. No se descarga música protegida; usa pistas libres o la biblioteca comercial de TikTok.',
                      'Informational only. No copyrighted music is downloaded; use royalty-free tracks or TikTok’s commercial library.'
                    )}
                  </p>
                  <div className="space-y-1.5 max-h-[170px] overflow-y-auto">
                    {trends.audios.slice(0, 10).map((a) => (
                      <div key={a.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-zinc-200 truncate">
                          <span className="text-zinc-500 font-mono mr-1.5 tabular-nums">{a.rank}.</span>
                          {a.title}
                        </span>
                        <span className="text-[10px] text-zinc-500 truncate max-w-[110px]">{a.artist}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Manual import from TikTok Creative Center */}
          <form
            onSubmit={handleSaveManualTrends}
            className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {t(`Importación manual desde TikTok Creative Center (${trendRegion})`, `Manual import from TikTok Creative Center (${trendRegion})`)}
                </h3>
                <p className="text-xs text-zinc-400">
                  {t(
                    'Pega hashtags o audios reales copiados del portal oficial para incluirlos automáticamente en el Prompt Maestro y SEO Studio.',
                    'Paste real hashtags or sounds copied from the official portal to include them automatically in the Master Prompt and SEO Studio.'
                  )}
                </p>
              </div>
              <a
                href={`https://ads.tiktok.com/business/creativecenter/inspiration/popular/hashtag/pc/${trendRegion === 'US' ? 'en' : 'es'}`}
                target="_blank"
                rel="noreferrer"
                className="min-h-[38px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5"
              >
                <span>{t('Abrir Creative Center', 'Open Creative Center')}</span>
                <ExternalLink size={12} />
              </a>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <textarea
                rows={2}
                value={manualHashtags}
                onChange={(e) => setManualHashtags(e.target.value)}
                placeholder={t('#cine #peliculas2026 #suspense (separados por comas o líneas)', '#movies #films2026 #thriller (comma or line separated)')}
                className="w-full rounded-xl bg-[#090A10] border border-white/[0.1] px-3 py-2 text-xs text-white placeholder:text-zinc-500"
              />
              <textarea
                rows={2}
                value={manualAudios}
                onChange={(e) => setManualAudios(e.target.value)}
                placeholder={t('Título del audio - Artista (uno por línea, opcional)', 'Sound title - Artist (one per line, optional)')}
                className="w-full rounded-xl bg-[#090A10] border border-white/[0.1] px-3 py-2 text-xs text-white placeholder:text-zinc-500"
              />
            </div>
            <button
              type="submit"
              disabled={manualSaving || (!manualHashtags.trim() && !manualAudios.trim())}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-xs font-semibold text-white cursor-pointer"
            >
              {manualSaving ? t('Guardando...', 'Saving...') : t('Guardar en Trend Radar', 'Save to Trend Radar')}
            </button>
          </form>
        </div>
      )}

      {/* 2. VIRAL ANALYZER (FFmpeg reverse engineering) */}
      {activeTab === 'analyzer' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">
              {t('Ingeniería inversa técnica de vídeos autorizados (FFmpeg)', 'Technical reverse engineering for authorized videos (FFmpeg)')}
            </h3>
            <p className="text-xs text-zinc-400">
              {t(
                'Extrae únicamente patrones numéricos de montaje (cortes/min, planos en 0–3s, silencios, fotogramas negros, LUFS y True Peak). El archivo subido se elimina automáticamente al terminar.',
                'Extracts only numerical editing patterns (cuts/min, 0–3s shots, silences, black frames, LUFS & True Peak). Uploaded files are deleted automatically when done.'
              )}
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={analyzerName}
                onChange={(e) => setAnalyzerName(e.target.value)}
                placeholder={t('Nombre del perfil (ej. Thriller rápido 55s)', 'Profile name (e.g. Fast Thriller 55s)')}
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#090A10] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500"
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,video/x-matroska"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUploadAnalyzeVideo(file);
                }}
              />
              <button
                type="button"
                disabled={analyzerBusy}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
              >
                {analyzerBusy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                <span>{analyzerBusy ? t('Analizando con FFmpeg...', 'Analyzing with FFmpeg...') : t('Subir vídeo autorizado (≤80 MB)', 'Upload authorized video (≤80 MB)')}</span>
              </button>
            </div>

            {activeProject && (activeProject.outputs?.parts?.length || 0) > 0 && (
              <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-zinc-400">{t('O analiza una parte ya renderizada:', 'Or analyze a rendered part:')}</span>
                {activeProject.outputs.parts.map((part) => {
                  const fileKey = part.partKey.endsWith('.mp4') ? part.partKey : `${part.partKey}.mp4`;
                  return (
                    <button
                      key={fileKey}
                      type="button"
                      disabled={analyzerBusy}
                      onClick={() => void handleAnalyzeActiveProjectPart(fileKey)}
                      className="min-h-[34px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs text-zinc-200 cursor-pointer disabled:opacity-45"
                    >
                      {t('Parte', 'Part')} {part.partIndex + 1}
                    </button>
                  );
                })}
              </div>
            )}

            {analyzerError && (
              <div role="alert" className="rounded-xl bg-rose-500/12 border border-rose-400/35 p-3 text-xs text-rose-100">
                {analyzerError}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                {t(`Perfiles guardados (${savedProfiles.length})`, `Saved profiles (${savedProfiles.length})`)}
              </h4>
              {savedProfiles.length === 0 && (
                <p className="text-xs text-zinc-500 py-4">{t('Aún no has analizado ningún vídeo.', 'No videos analyzed yet.')}</p>
              )}
              <div className="space-y-2 max-h-[320px] overflow-y-auto">
                {savedProfiles.map((prof) => {
                  const selected = selectedRefProfile?.id === prof.id;
                  return (
                    <div
                      key={prof.id}
                      onClick={() => setSelectedRefProfile(prof)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') setSelectedRefProfile(prof);
                      }}
                      className={`rounded-xl border p-3 cursor-pointer transition-colors ${
                        selected
                          ? 'bg-emerald-500/12 border-emerald-400/45'
                          : 'bg-[#090A10] border-white/[0.07] hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{prof.name}</p>
                          <p className="text-[11px] text-zinc-400 tabular-nums">
                            {prof.metrics.cutsPerMinute} {t('cortes/min', 'cuts/min')} · {prof.metrics.avgShotDurationSec}{t('s/plano', 's/shot')}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={t(`Eliminar perfil ${prof.name}`, `Delete profile ${prof.name}`)}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteProfile(prof.id);
                          }}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-2 rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-4">
              {selectedRefProfile ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-base font-bold text-white">{selectedRefProfile.name}</h4>
                      <p className="text-xs text-zinc-400">
                        {selectedRefProfile.metrics.aspectRatio} · {selectedRefProfile.metrics.width}×
                        {selectedRefProfile.metrics.height} · {selectedRefProfile.metrics.fps} fps ·{' '}
                        {selectedRefProfile.metrics.durationSec}s
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleDownloadProfileJson(selectedRefProfile)}
                        className="min-h-[38px] px-3 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download size={14} />
                        <span>JSON</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyEditingProfile(selectedRefProfile.recommendedProfileId);
                          onApplyCaptionPreset(selectedRefProfile.recommendedSettings.recommendedCaptionPreset);
                          onNotify(t(
                            `Perfil recomendado "${getViralEditingProfile(selectedRefProfile.recommendedProfileId).name}" aplicado.`,
                            `Recommended profile "${getViralEditingProfile(selectedRefProfile.recommendedProfileId).name}" applied.`
                          ));
                        }}
                        className="min-h-[38px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
                      >
                        {t('Aplicar en CineStudio', 'Apply in CineStudio')}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {[
                      { k: t('Cortes / min', 'Cuts / min'), v: String(selectedRefProfile.metrics.cutsPerMinute) },
                      { k: t('Plano medio', 'Avg. shot'), v: `${selectedRefProfile.metrics.avgShotDurationSec} s` },
                      { k: t('Cortes en 0–3 s', 'Cuts in 0–3 s'), v: String(selectedRefProfile.metrics.first3SecCutCount) },
                      { k: t('Silencio inicial', 'Initial silence'), v: `${selectedRefProfile.metrics.initialSilenceSec} s` },
                      { k: t('Silencio total', 'Total silence'), v: `${selectedRefProfile.metrics.silenceRatioPct}%` },
                      { k: t('Fotogramas negros', 'Black frames'), v: String(selectedRefProfile.metrics.blackFrameCount) },
                      {
                        k: t('Sonoridad', 'Loudness'),
                        v:
                          selectedRefProfile.metrics.integratedLufs !== null
                            ? `${selectedRefProfile.metrics.integratedLufs} LUFS`
                            : t('N/D', 'N/A'),
                      },
                      {
                        k: 'True Peak',
                        v:
                          selectedRefProfile.metrics.truePeakDb !== null
                            ? `${selectedRefProfile.metrics.truePeakDb} dBTP`
                            : t('N/D', 'N/A'),
                      },
                      {
                        k: t('BPM estimado', 'Est. BPM'),
                        v:
                          typeof selectedRefProfile.metrics.estimatedBpm === 'number'
                            ? `${selectedRefProfile.metrics.estimatedBpm} BPM`
                            : t('N/D', 'N/A'),
                      },
                      {
                        k: t('Ahorro jump-cut', 'Jump-cut savings'),
                        v: selectedRefProfile.metrics.silenceTrimPlan
                          ? `-${selectedRefProfile.metrics.silenceTrimPlan.removedSilenceSec}s (${selectedRefProfile.metrics.silenceTrimPlan.savedPct}%)`
                          : t('N/D', 'N/A'),
                      },
                    ].map((stat) => (
                      <div key={stat.k} className="rounded-lg bg-[#090A10] border border-white/[0.06] p-2.5">
                        <p className="text-[10px] text-zinc-500">{stat.k}</p>
                        <p className="text-sm font-bold text-white tabular-nums mt-0.5">{stat.v}</p>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    {selectedRefProfile.notes.map((n, idx) => (
                      <p key={idx} className="text-xs text-zinc-300 flex items-start gap-2">
                        <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                        <span>{n}</span>
                      </p>
                    ))}
                  </div>
                </>
              ) : (
                <div className="py-10 text-center text-xs text-zinc-500">
                  {t(
                    'Sube un vídeo de referencia autorizado o analiza una parte renderizada para generar un perfil reutilizable en JSON.',
                    'Upload an authorized reference video or analyze a rendered part to generate a reusable JSON profile.'
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. CAPTION STUDIO (10 presets + animated 9:16 preview) */}
      {activeTab === 'captions' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {CAPTION_STUDIO_PRESETS.map((preset) => {
              const selected = selectedCaptionPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onApplyCaptionPreset(preset.id);
                    onNotify(t(`Estilo "${preset.name}" seleccionado.`, `Style "${preset.name}" selected.`));
                  }}
                  className={`rounded-xl border p-3.5 text-left space-y-1.5 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-emerald-500/14 border-emerald-400/55'
                      : 'bg-[#101018] border-white/[0.07] hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm font-bold text-white">{preset.name}</strong>
                    <span className="text-[10px] font-semibold text-zinc-400 shrink-0">
                      {preset.shortTag}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 leading-snug">{preset.description}</p>
                  <div className="flex items-center justify-between pt-1 text-[10px] text-zinc-500">
                    <span>{preset.maxWordsPerBlock} {t('pal./bloque', 'wds/block')} · {preset.animation}</span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-3 h-3 rounded-full border border-white/20"
                        style={{ backgroundColor: preset.activeColor }}
                      />
                      <span>{preset.activeColor}</span>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Live 9:16 preview */}
          <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 flex flex-col items-center gap-3">
            <div className="w-full flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white">{t('Vista previa 9:16', '9:16 Preview')}</span>
              <button
                type="button"
                onClick={() => setCaptionAnimating((v) => !v)}
                className="min-h-[32px] px-2.5 rounded-lg bg-white/[0.07] text-[11px] font-semibold text-zinc-200 cursor-pointer"
              >
                {captionAnimating ? t('Pausar', 'Pause') : t('Animar', 'Animate')}
              </button>
            </div>
            <div className="relative w-full max-w-[230px] aspect-[9/16] rounded-2xl overflow-hidden border border-white/[0.12] bg-gradient-to-b from-[#1A1C2A] via-[#0F111A] to-[#08090D]">
              {/* Simulated safe zone overlay */}
              <div className="absolute right-2 bottom-20 w-7 flex flex-col items-center gap-2.5 opacity-45 pointer-events-none">
                <div className="w-5 h-5 rounded-full bg-white/40" />
                <div className="w-5 h-5 rounded-full bg-white/40" />
                <div className="w-5 h-5 rounded-full bg-white/40" />
              </div>
              <div className="absolute inset-x-3 bottom-3 h-10 rounded-lg border border-dashed border-amber-400/40 pointer-events-none" />
              {/* Caption block */}
              <div
                className={`absolute inset-x-4 flex justify-center text-center pointer-events-none ${
                  activeCaptionSpec.safeZonePosition === 'center' ? 'top-1/2 -translate-y-1/2' : 'bottom-[28%]'
                }`}
              >
                <div
                  className={`inline-flex flex-wrap justify-center gap-x-1.5 gap-y-0.5 px-3 py-1.5 rounded-lg font-black leading-tight ${
                    activeCaptionSpec.uppercase ? 'uppercase tracking-wide' : ''
                  } ${activeCaptionSpec.backgroundPillColor ? 'bg-[#080A10]/85 border border-white/10' : ''}`}
                  style={{
                    fontSize: activeCaptionSpec.maxWordsPerBlock <= 2 ? '19px' : '15px',
                    textShadow: activeCaptionSpec.backgroundPillColor
                      ? '0 1px 2px rgba(0,0,0,0.85)'
                      : '0 2px 3px #000,0 -1px 3px #000,2px 0 3px #000,-2px 0 3px #000',
                  }}
                >
                  {visiblePreviewWords.map((w, idx) => {
                    const isActive = idx === activeRelIdx;
                    const isUpcoming = activeCaptionSpec.animation === 'progressive' && idx > activeRelIdx;
                    return (
                      <span
                        key={`${w}-${idx}`}
                        style={{
                          color: isActive
                            ? activeCaptionSpec.activeColor
                            : isUpcoming
                              ? activeCaptionSpec.dimmedColor || '#94A3B8'
                              : activeCaptionSpec.primaryColor,
                          transform:
                            isActive && activeCaptionSpec.animation === 'bounce'
                              ? 'translateY(-3px) scale(1.08)'
                              : isActive
                                ? 'scale(1.06)'
                                : 'scale(1)',
                          transition: 'transform 110ms ease, color 110ms ease',
                          display: 'inline-block',
                        }}
                      >
                        {w}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
            <p className="text-[11px] text-zinc-400 text-center">
              {t(`Inspirado en ${activeCaptionSpec.inspiration}. Render nativo FFmpeg ASS.`, `Inspired by ${activeCaptionSpec.inspiration}. Native FFmpeg ASS render.`)}
            </p>
          </div>
        </div>
      )}

      {/* 4. HOOK CHECKER & RETENTION ENGINE */}
      {activeTab === 'retention' && (
        <div className="space-y-5">
          <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">{t('7 Perfiles de edición y retención', '7 Editing & retention profiles')}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {VIRAL_EDITING_PROFILES.map((prof) => {
                const selected = selectedEditingProfileId === prof.id;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => {
                      onApplyEditingProfile(prof.id);
                      onNotify(t(`Perfil "${prof.name}" aplicado.`, `Profile "${prof.name}" applied.`));
                    }}
                    className={`rounded-xl border p-3 text-left space-y-1 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-emerald-500/14 border-emerald-400/55'
                        : 'bg-[#090A10] border-white/[0.07] hover:bg-white/[0.04]'
                    }`}
                  >
                    <p className="text-xs font-bold text-white">{prof.name}</p>
                    <p className="text-[11px] text-zinc-400 tabular-nums">
                      ~{prof.targetPartDurationSec}s · {prof.cutsPerMinuteTarget} {t('cortes/min', 'cuts/min')} ·{' '}
                      {Math.round(prof.targetNarrationRatio * 100)}/{Math.round(prof.targetClipRatio * 100)}
                    </p>
                    <p className="text-[11px] text-zinc-500 line-clamp-2">{prof.summary}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Hook Checker */}
            <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">{t('Hook Checker (0–3 s técnicos)', 'Hook Checker (0–3 s technical)')}</h3>
                <span className="text-xs text-zinc-400 tabular-nums">
                  {hookAudit.passedCount} OK · {hookAudit.warnCount} {t('avisos', 'warns')} · {hookAudit.failCount} {t('fallos', 'fails')}
                </span>
              </div>
              <div className="space-y-2">
                {hookAudit.checks.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg bg-[#090A10] border border-white/[0.06] p-2.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">{c.label}</p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">{c.recommendation}</p>
                    </div>
                    <span
                      className={`text-[11px] font-bold shrink-0 tabular-nums ${
                        c.status === 'pass'
                          ? 'text-emerald-300'
                          : c.status === 'warn'
                            ? 'text-amber-300'
                            : 'text-rose-300'
                      }`}
                    >
                      {c.measuredValue}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-zinc-500">{hookAudit.semanticNote}</p>
            </div>

            {/* Retention Engine */}
            <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">Retention Engine ({retentionAudit.profileName})</h3>
                <span className="text-xs text-zinc-400 tabular-nums">
                  {retentionAudit.cutsPerMinute} {t('cortes/min', 'cuts/min')}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg bg-[#090A10] border border-white/[0.06] p-2.5">
                  <p className="text-[10px] text-zinc-500">{t('Plano medio', 'Avg. shot')}</p>
                  <p className="text-sm font-bold text-white tabular-nums">{retentionAudit.avgShotDurationSec} s</p>
                </div>
                <div className="rounded-lg bg-[#090A10] border border-white/[0.06] p-2.5">
                  <p className="text-[10px] text-zinc-500">{t('Narr. / Clip', 'Narr. / Clip')}</p>
                  <p className="text-sm font-bold text-white tabular-nums">
                    {retentionAudit.narrationRatioPct}/{retentionAudit.clipRatioPct}%
                  </p>
                </div>
                <div className="rounded-lg bg-[#090A10] border border-white/[0.06] p-2.5">
                  <p className="text-[10px] text-zinc-500">{t('Planos estáticos', 'Static shots')}</p>
                  <p className="text-sm font-bold text-white tabular-nums">{retentionAudit.staticShotsCount}</p>
                </div>
              </div>
              <div className="space-y-2 max-h-[260px] overflow-y-auto">
                {retentionAudit.issues.length === 0 ? (
                  <p className="text-xs text-emerald-300 flex items-center gap-2 py-2">
                    <Check size={15} />
                    <span>
                      {activeProject
                        ? t('Sin alertas técnicas de ritmo en este proyecto.', 'No technical pacing alerts in this project.')
                        : t('Importa un JSON V3 para auditar escena por escena.', 'Import a V3 JSON to audit scene by scene.')}
                    </span>
                  </p>
                ) : (
                  retentionAudit.issues.map((issue, i) => (
                    <div key={`${issue.code}-${i}`} className="rounded-lg bg-[#090A10] border border-white/[0.06] p-2.5 space-y-1">
                      <p className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
                        <AlertTriangle size={13} className="shrink-0" />
                        <span>{issue.message}</span>
                      </p>
                      <p className="text-[11px] text-zinc-400">{issue.suggestedAction}</p>
                    </div>
                  ))
                )}
              </div>
              <p className="text-[11px] text-zinc-500">{retentionAudit.disclaimer}</p>
            </div>
          </div>
        </div>
      )}

      {/* 5. SEO STUDIO */}
      {activeTab === 'seo' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="text-xs font-medium text-zinc-400 flex items-center gap-2">
              {t('Elemento', 'Item')}
              <select
                value={seoTargetPartIdx}
                onChange={(e) => setSeoTargetPartIdx(Number(e.target.value))}
                className="min-h-[42px] px-3 rounded-xl bg-[#101018] border border-white/[0.1] text-xs font-semibold text-white"
              >
                {seoTargets.map((item, i) => (
                  <option key={`${item.label}-${i}`} value={i}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <span className="text-xs text-zinc-400">
              {hideMovieTitleInSeo ? t('Modo título oculto (comentarios)', 'Hidden title mode (comments)') : t('Modo SEO directo', 'Direct SEO mode')}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              { key: 'title', label: t('Título / Gancho', 'Title / Hook'), value: seoPackage.title },
              { key: 'cover', label: t('Texto para portada', 'Cover text'), value: seoPackage.coverText },
              { key: 'part', label: t('Número de parte', 'Part number'), value: seoPackage.partNumberLabel },
              { key: 'desc', label: t('Descripción optimizada', 'Optimized description'), value: seoPackage.description },
              { key: 'tags', label: t('Hashtags relevantes', 'Relevant hashtags'), value: seoPackage.hashtags.join(' ') },
              { key: 'kw', label: t('Palabras clave', 'Keywords'), value: seoPackage.keywords.join(', ') },
              { key: 'pin', label: t('Comentario fijado', 'Pinned comment'), value: seoPackage.pinnedComment },
              ...(seoPackage.revealComment
                ? [{ key: 'rev', label: t('Comentario de revelación', 'Reveal comment'), value: seoPackage.revealComment }]
                : []),
            ].map((field) => (
              <div
                key={field.key}
                className="rounded-xl bg-[#101018] border border-white/[0.07] p-3.5 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    {field.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText(field.key, field.value, field.label)}
                    className="min-h-[32px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === field.key ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    <span>{copiedKey === field.key ? t('Copiado', 'Copied') : t('Copiar', 'Copy')}</span>
                  </button>
                </div>
                <p className="text-xs text-white leading-relaxed break-words">{field.value}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              {t('Sugerencias basadas en datos disponibles', 'Suggestions based on available data')}
            </h4>
            {seoPackage.publishSuggestions.map((s, idx) => (
              <p key={idx} className="text-xs text-zinc-300 flex items-start gap-2">
                <Sparkles size={13} className="text-emerald-400 shrink-0 mt-0.5" />
                <span>{s}</span>
              </p>
            ))}
          </div>
        </div>
      )}

      {/* 6. AUDIO STUDIO */}
      {activeTab === 'audio' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-4">
            <div className="flex items-center gap-2">
              <SlidersHorizontal size={16} className="text-emerald-400" />
              <h3 className="text-sm font-bold text-white">{t('Pipeline de masterización FFmpeg', 'FFmpeg mastering pipeline')}</h3>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { k: t('Normalización', 'Normalization'), v: '-14 LUFS' },
                { k: t('True Peak máx.', 'Max True Peak'), v: '-1.0 dBTP' },
                { k: t('Compresión', 'Compression'), v: t('Moderada', 'Moderate') },
              ].map((m) => (
                <div key={m.k} className="rounded-lg bg-[#090A10] border border-white/[0.06] p-2.5">
                  <p className="text-[10px] text-zinc-500">{m.k}</p>
                  <p className="text-sm font-bold text-white tabular-nums mt-0.5">{m.v}</p>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              {[
                { label: t('Ducking automático (narrador sobre película)', 'Auto ducking (narrator over movie)'), value: audioDucking, toggle: () => setAudioDucking((v) => !v) },
                { label: t('Recorte de silencios muertos', 'Dead silence trimming'), value: audioTrimSilences, toggle: () => setAudioTrimSilences((v) => !v) },
                { label: t('Transiciones y fundidos suaves', 'Smooth transitions & fades'), value: audioSmoothFades, toggle: () => setAudioSmoothFades((v) => !v) },
                { label: t('Sincronía opcional de cortes con beat', 'Optional beat-synced cuts'), value: audioBeatSync, toggle: () => setAudioBeatSync((v) => !v) },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  aria-pressed={opt.value}
                  onClick={opt.toggle}
                  className={`w-full min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    opt.value
                      ? 'bg-emerald-500/12 border-emerald-400/40 text-emerald-100'
                      : 'bg-[#090A10] border-white/[0.08] text-zinc-400'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span>{opt.value ? t('Activo', 'On') : t('Inactivo', 'Off')}</span>
                </button>
              ))}
            </div>
            <div className="space-y-2 pt-2 border-t border-white/[0.06]">
              <p className="text-xs font-semibold text-white">{t('Música ambiental autorizada', 'Authorized background music')}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {AUDIO_MOOD_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onApplyMusicMood(m.id);
                      onNotify(t(`Música ambiental: ${m.es}.`, `Background music: ${m.en}.`));
                    }}
                    className={`rounded-xl border p-2.5 text-left cursor-pointer ${
                      selectedMusicMood === m.id
                        ? 'bg-emerald-500/14 border-emerald-400/50 text-white'
                        : 'bg-[#090A10] border-white/[0.07] text-zinc-300'
                    }`}
                  >
                    <p className="text-xs font-bold">{t(m.es, m.en)}</p>
                    <p className="text-[10px] text-zinc-400 mt-0.5">{t(m.descEs, m.descEn)}</p>
                  </button>
                ))}
              </div>
            </div>
            <div className="pt-2 border-t border-white/[0.06]">
              <StudioHookSoundPicker
                compact
                value={selectedHookSoundId ?? localHookSoundId}
                volume={selectedHookSoundVolume ?? localHookVolume}
                onChange={(nextId) => {
                  setLocalHookSoundId(nextId);
                  onApplyHookSound?.(nextId);
                }}
                onVolumeChange={(nextVol) => {
                  setLocalHookVolume(nextVol);
                  onApplyHookSoundVolume?.(nextVol);
                }}
                onNotify={onNotify}
              />
            </div>
          </div>

          <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Music size={15} className="text-sky-400" />
              <span>{t(`Referencia de audios en tendencia (${trendRegion})`, `Trending sounds reference (${trendRegion})`)}</span>
            </h3>
            <p className="text-xs text-amber-200/85">
              {t(
                'Cumplimiento de derechos: no descargamos música protegida. Añade estos sonidos manualmente desde el selector oficial de TikTok/Reels al publicar.',
                'Rights compliance: we do not download copyrighted music. Add these sounds manually from the official TikTok/Reels picker when posting.'
              )}
            </p>
            <div className="space-y-2 max-h-[340px] overflow-y-auto">
              {(trends?.audios || []).map((a) => (
                <div
                  key={a.id}
                  className="rounded-lg bg-[#090A10] border border-white/[0.06] p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">
                      #{a.rank} · {a.title}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {a.artist} {a.genre ? `· ${a.genre}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(a.id, `${a.title} ${a.artist}`, 'Audio')}
                    className="min-h-[32px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-zinc-200 cursor-pointer shrink-0"
                  >
                    {t('Copiar', 'Copy')}
                  </button>
                </div>
              ))}
              {(!trends || trends.audios.length === 0) && (
                <p className="text-xs text-zinc-500 py-6 text-center">
                  {t(
                    'Pulsa Actualizar en la pestaña Tendencias para cargar la lista de referencia.',
                    'Press Refresh on the Trends tab to load the reference list.'
                  )}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 7. SAFE ZONE & QUALITY CONTROL */}
      {activeTab === 'qa' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 flex flex-col items-center gap-3">
            <div className="w-full flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Eye size={14} className="text-emerald-400" />
                <span>{t('Zona Segura 9:16', '9:16 Safe Zone')}</span>
              </span>
              <select
                value={previewSafeZone}
                onChange={(e) => setPreviewSafeZone(e.target.value as ViralPlatformSafeZone)}
                className="min-h-[34px] px-2 rounded-lg bg-[#090A10] border border-white/[0.1] text-[11px] text-white"
              >
                <option value="tiktok">TikTok</option>
                <option value="reels">Reels</option>
                <option value="shorts">Shorts</option>
                <option value="universal">Universal</option>
              </select>
            </div>
            <div className="relative w-full max-w-[220px] aspect-[9/16] rounded-2xl border border-white/[0.12] bg-[#07080D] overflow-hidden">
              <div className="absolute inset-x-0 top-0 h-[10%] bg-rose-500/18 border-b border-dashed border-rose-400/50 flex items-center justify-center text-[9px] text-rose-200">
                {t('Barra superior UI', 'Top UI bar')}
              </div>
              <div className="absolute right-0 top-[25%] bottom-[22%] w-[16%] bg-rose-500/18 border-l border-dashed border-rose-400/50 flex items-center justify-center text-[8px] text-rose-200 [writing-mode:vertical-rl]">
                {t('Iconos', 'Icons')}
              </div>
              <div className="absolute inset-x-0 bottom-0 h-[22%] bg-rose-500/18 border-t border-dashed border-rose-400/50 flex items-center justify-center text-[9px] text-rose-200">
                {t('Descripción y título', 'Caption & title')}
              </div>
              <div className="absolute left-[6%] right-[18%] top-[12%] bottom-[24%] rounded-lg border border-emerald-400/50 bg-emerald-500/8 flex items-center justify-center text-center p-2">
                <span className="text-[10px] font-semibold text-emerald-200">
                  {t('Área segura para subtítulos y rostro principal', 'Safe area for captions and main face')}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-zinc-400 text-center tabular-nums">
              {selectedResolution === '1080p' ? '1080×1920' : '720×1280'} · {selectedReframeMode} · {selectedEndingMode}
            </p>
          </div>

          <div className="lg:col-span-2 rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">{t('Informe de calidad antes de publicar', 'Pre-publish quality report')}</h3>
              <span
                className={`text-xs font-bold ${
                  qaAudit.readyToPublish ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {qaAudit.readyToPublish ? t('Listo para publicar', 'Ready to publish') : t(`${qaAudit.failCount} bloqueo(s) técnico(s)`, `${qaAudit.failCount} technical blocker(s)`)}
              </span>
            </div>
            <div className="space-y-2">
              {qaAudit.checks.map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg bg-[#090A10] border border-white/[0.06] p-3 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">{c.label}</p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">{c.recommendation}</p>
                  </div>
                  <span
                    className={`text-[11px] font-bold shrink-0 tabular-nums ${
                      c.status === 'pass'
                        ? 'text-emerald-300'
                        : c.status === 'warn'
                          ? 'text-amber-300'
                          : 'text-rose-300'
                    }`}
                  >
                    {c.measuredValue}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 8. PERFORMANCE TRACKER & REPO AUDIT */}
      {activeTab === 'performance' && (
        <div className="space-y-5">
          {perfInsights && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              {[
                { k: t('Vídeos registrados', 'Logged videos'), v: String(perfInsights.totalVideos) },
                { k: t('Vistas reales', 'Real views'), v: perfInsights.totals.views.toLocaleString(isEn ? 'en-US' : 'es-ES') },
                { k: t('Finalización media', 'Avg. completion'), v: `${perfInsights.totals.avgCompletionRatePct}%` },
                { k: t('Seguidores ganados', 'Followers gained'), v: perfInsights.totals.followersGained.toLocaleString(isEn ? 'en-US' : 'es-ES') },
              ].map((s) => (
                <div key={s.k} className="rounded-xl bg-[#101018] border border-white/[0.07] p-3.5">
                  <p className="text-[11px] text-zinc-400">{s.k}</p>
                  <p className="text-lg font-bold text-white tabular-nums mt-0.5">{s.v}</p>
                </div>
              ))}
            </div>
          )}

          {perfInsights && perfInsights.topWinningPatterns.length > 0 && (
            <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                {t('Conclusiones con datos reales de tu cuenta', 'Insights from your real account data')}
              </h3>
              {perfInsights.topWinningPatterns.map((p, idx) => (
                <p key={idx} className="text-xs text-zinc-200">
                  {p}
                </p>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form
              onSubmit={handleAddPerformance}
              className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-3"
            >
              <h3 className="text-sm font-bold text-white">{t('Registrar rendimiento real', 'Log real performance')}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  required
                  type="text"
                  value={perfForm.movieTitle}
                  onChange={(e) => setPerfForm((p) => ({ ...p, movieTitle: e.target.value }))}
                  placeholder={t('Película / Vídeo', 'Movie / Video')}
                  className="min-h-[42px] px-3 rounded-xl bg-[#090A10] border border-white/[0.1] text-xs text-white"
                />
                <select
                  value={perfForm.platform}
                  onChange={(e) =>
                    setPerfForm((p) => ({ ...p, platform: e.target.value as 'tiktok' | 'reels' | 'shorts' }))
                  }
                  className="min-h-[42px] px-3 rounded-xl bg-[#090A10] border border-white/[0.1] text-xs text-white"
                >
                  <option value="tiktok">TikTok</option>
                  <option value="reels">Instagram Reels</option>
                  <option value="shorts">YouTube Shorts</option>
                </select>
                <select
                  value={perfForm.formatType}
                  onChange={(e) =>
                    setPerfForm((p) => ({ ...p, formatType: e.target.value as 'recap_part' | 'viral_clip' }))
                  }
                  className="min-h-[42px] px-3 rounded-xl bg-[#090A10] border border-white/[0.1] text-xs text-white"
                >
                  <option value="recap_part">{t('Resumen por partes', 'Multi-part recap')}</option>
                  <option value="viral_clip">{t('Clip viral corto', 'Short viral clip')}</option>
                </select>
                <input
                  type="number"
                  value={perfForm.durationSec}
                  onChange={(e) => setPerfForm((p) => ({ ...p, durationSec: e.target.value }))}
                  placeholder={t('Duración (s)', 'Duration (s)')}
                  className="min-h-[42px] px-3 rounded-xl bg-[#090A10] border border-white/[0.1] text-xs text-white tabular-nums"
                />
                <input
                  type="number"
                  value={perfForm.views}
                  onChange={(e) => setPerfForm((p) => ({ ...p, views: e.target.value }))}
                  placeholder={t('Visualizaciones', 'Views')}
                  className="min-h-[42px] px-3 rounded-xl bg-[#090A10] border border-white/[0.1] text-xs text-white tabular-nums"
                />
                <input
                  type="number"
                  value={perfForm.likes}
                  onChange={(e) => setPerfForm((p) => ({ ...p, likes: e.target.value }))}
                  placeholder="Likes"
                  className="min-h-[42px] px-3 rounded-xl bg-[#090A10] border border-white/[0.1] text-xs text-white tabular-nums"
                />
                <input
                  type="number"
                  value={perfForm.comments}
                  onChange={(e) => setPerfForm((p) => ({ ...p, comments: e.target.value }))}
                  placeholder={t('Comentarios', 'Comments')}
                  className="min-h-[42px] px-3 rounded-xl bg-[#090A10] border border-white/[0.1] text-xs text-white tabular-nums"
                />
                <input
                  type="number"
                  value={perfForm.shares}
                  onChange={(e) => setPerfForm((p) => ({ ...p, shares: e.target.value }))}
                  placeholder={t('Compartidos', 'Shares')}
                  className="min-h-[42px] px-3 rounded-xl bg-[#090A10] border border-white/[0.1] text-xs text-white tabular-nums"
                />
                <input
                  type="number"
                  value={perfForm.saves}
                  onChange={(e) => setPerfForm((p) => ({ ...p, saves: e.target.value }))}
                  placeholder={t('Guardados', 'Saves')}
                  className="min-h-[42px] px-3 rounded-xl bg-[#090A10] border border-white/[0.1] text-xs text-white tabular-nums"
                />
                <input
                  type="number"
                  step="0.1"
                  value={perfForm.completionRatePct}
                  onChange={(e) => setPerfForm((p) => ({ ...p, completionRatePct: e.target.value }))}
                  placeholder={t('% Finalización', 'Completion %')}
                  className="min-h-[42px] px-3 rounded-xl bg-[#090A10] border border-white/[0.1] text-xs text-white tabular-nums"
                />
                <input
                  type="number"
                  step="0.1"
                  value={perfForm.avgWatchTimeSec}
                  onChange={(e) => setPerfForm((p) => ({ ...p, avgWatchTimeSec: e.target.value }))}
                  placeholder={t('Tiempo medio (s)', 'Avg. watch time (s)')}
                  className="min-h-[42px] px-3 rounded-xl bg-[#090A10] border border-white/[0.1] text-xs text-white tabular-nums"
                />
                <input
                  type="number"
                  value={perfForm.followersGained}
                  onChange={(e) => setPerfForm((p) => ({ ...p, followersGained: e.target.value }))}
                  placeholder={t('Seguidores ganados', 'Followers gained')}
                  className="min-h-[42px] px-3 rounded-xl bg-[#090A10] border border-white/[0.1] text-xs text-white tabular-nums"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
              >
                {t('Guardar estadística', 'Save metric')}
              </button>
            </form>

            <div className="space-y-4">
              <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-2.5">
                <h3 className="text-sm font-bold text-white">{t('Importación masiva CSV', 'Bulk CSV import')}</h3>
                <p className="text-[11px] text-zinc-400">
                  {t('Encabezados:', 'Headers:')} movieTitle, platform, durationSec, views, likes, comments, shares, saves, completionRatePct, followersGained
                </p>
                <textarea
                  rows={4}
                  value={importCsvText}
                  onChange={(e) => setImportCsvText(e.target.value)}
                  placeholder="movieTitle,platform,durationSec,views,likes,completionRatePct"
                  className="w-full rounded-xl bg-[#090A10] border border-white/[0.1] px-3 py-2 text-xs text-white font-mono"
                />
                <button
                  type="button"
                  disabled={!importCsvText.trim()}
                  onClick={() => void handleImportCsv()}
                  className="min-h-[40px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
                >
                  {t('Importar CSV', 'Import CSV')}
                </button>
              </div>

              <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    {t(`Histórico real (${perfEntries.length})`, `Live history (${perfEntries.length})`)}
                  </h4>
                  {perfLoading && <Loader2 size={14} className="animate-spin text-zinc-400" />}
                </div>
                <div className="space-y-2 max-h-[240px] overflow-y-auto">
                  {perfEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-lg bg-[#090A10] border border-white/[0.06] p-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {entry.movieTitle} · {entry.platform.toUpperCase()}
                        </p>
                        <p className="text-[11px] text-zinc-400 tabular-nums">
                          {entry.views.toLocaleString(isEn ? 'en-US' : 'es-ES')} {t('vistas', 'views')} · {entry.completionRatePct}% {t('fin.', 'comp.')} · +{entry.followersGained} {t('seg.', 'fol.')}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={t(`Eliminar ${entry.movieTitle}`, `Delete ${entry.movieTitle}`)}
                        onClick={() => void handleDeletePerfEntry(entry.id)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  {perfEntries.length === 0 && (
                    <p className="text-xs text-zinc-500 py-4 text-center">{t('Sin publicaciones registradas aún.', 'No published videos logged yet.')}</p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Transparent Repo Audit */}
          <div className="rounded-xl bg-[#101018] border border-white/[0.07] p-4">
            <button
              type="button"
              onClick={() => setShowRepoAudit((v) => !v)}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <span className="text-xs font-bold text-white">
                {t(
                  `Auditoría de repositorios de referencia (${AUDITED_REFERENCE_REPOS.length} verificados)`,
                  `Reference repository audit (${AUDITED_REFERENCE_REPOS.length} verified)`
                )}
              </span>
              <span className="text-[11px] text-zinc-400">{showRepoAudit ? t('Ocultar', 'Hide') : t('Ver detalle', 'View details')}</span>
            </button>
            {showRepoAudit && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 mt-3 pt-3 border-t border-white/[0.06]">
                {AUDITED_REFERENCE_REPOS.map((repo) => (
                  <div key={repo.repo} className="rounded-lg bg-[#090A10] border border-white/[0.06] p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <a
                        href={repo.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-bold text-sky-300 hover:underline truncate"
                      >
                        {repo.repo}
                      </a>
                      <span
                        className={`text-[10px] font-bold shrink-0 ${
                          repo.status === 'adopted_pattern' ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {repo.license}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-snug">{repo.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
