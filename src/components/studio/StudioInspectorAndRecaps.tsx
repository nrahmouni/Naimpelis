import React, { useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  CloudUpload,
  Download,
  FileText,
  Film,
  FolderOpen,
  HardDrive,
  Layers,
  Link2,
  Loader2,
  Mic,
  Music,
  RotateCcw,
  Save,
  Search,
  Share2,
  Sliders,
  Sparkles,
  Square,
  Trophy,
  Wand2,
  Zap,
} from 'lucide-react';
import {
  buildMp4DownloadUrl,
  useDriveStore,
  type MovieRecapFailedStage,
  type MovieRecapJobClient,
} from '../../store/useDriveStore';
import {
  COLOR_GRADE_LABELS,
  TRANSITION_LABELS,
  formatBytesCompact,
  formatTimecode,
  type AiDirectorPlan,
  type DriveQuotaInfo,
  type MonitorLiveSource,
  type StudioAiDirectorCategory,
  type StudioAiDirectorTone,
  type StudioAsset,
  type StudioAudioCleanPreset,
  type StudioColorGrade,
  type StudioExportSettings,
  type SubtitleCue,
  type TimelineClipItem,
  type VodRecapSeed,
  type ZeroAiHighlightCandidate,
} from './studioCoreBundle';
import {
  PLATFORM_EXPORT_PRESETS,
  ZERO_AI_MONTAGE_TEMPLATES,
  detectAudioBpmAndBeats,
  estimateExportSizeMb,
  parseSubtitleText,
  searchSubtitleCues,
  type ZeroAiMontageTemplate,
} from './studioCoreBundle';
import {
  analyzeChatterboxProsody,
  burnConcatCaptionsOnAsset,
  enhanceStudioAssetLufs,
  generateOpenMontageWorkflow,
  type ChatterboxProsodyResponse,
  type OpenMontagePlanResponse,
} from './studioApi';

import { WaveSurferTimelinePanel } from './WaveSurferTimelinePanel';
import { MediabunnyClientTools } from './MediabunnyClientTools';
import { CapAndCinemaStudioPanel } from './CapAndCinemaStudioPanel';
import { VivoraAndVideo3DPanel } from './VivoraAndVideo3DPanel';
import { VoiceDictationRagSeoPanel } from './VoiceDictationRagSeoPanel';

export type InspectorTab = 'clip' | 'director' | 'recaps' | 'export';

interface StudioInspectorAndRecapsProps {
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  selectedClip: TimelineClipItem | null;
  clipsCount: number;
  totalTimelineSec?: number;
  onUpdateSelectedClip: (patch: Partial<TimelineClipItem>) => void;
  onApplyGradeToAllClips: (grade: StudioColorGrade) => void;

  // Legacy AI Director (kept compatible, zero paid AI by default)
  aiPlan: AiDirectorPlan | null;
  aiLoading: boolean;
  aiSeedTitle: string;
  onGenerateAiDirector: (opts: {
    prompt: string;
    category: StudioAiDirectorCategory;
    tone: StudioAiDirectorTone;
    targetDurationSec: number;
  }) => Promise<void>;
  onApplyAiPlanToTimeline: (plan: AiDirectorPlan, opts?: { preserveManualText?: boolean }) => void;
  onSynthesizeAiVoiceover?: (text: string, title?: string) => Promise<void>;
  aiVoiceoverBusy?: boolean;

  // Zero-AI Pro Tools (0€ cost)
  zeroAiHighlights?: ZeroAiHighlightCandidate[];
  zeroAiDetectBusy?: boolean;
  onDetectZeroAiHighlights?: (mode: 'football' | 'movie' | 'viral', clipDurationSec: number, maxHighlights: number) => Promise<void>;
  onAddZeroAiHighlightToTimeline?: (hl: ZeroAiHighlightCandidate) => void;
  onAddAllZeroAiHighlights?: (hls: ZeroAiHighlightCandidate[]) => void;
  onApplyZeroAiTemplate?: (tpl: ZeroAiMontageTemplate) => void;
  onSeekToTime?: (sec: number) => void;
  onAddBeatMarkers?: (beats: number[], bpm: number) => void;
  onUploadVoiceRecording?: (file: File) => Promise<void>;
  onBatchExportShorts?: () => Promise<void>;
  batchShortsBusy?: boolean;
  onExportSelectedClipGif?: () => Promise<{ gifUrl: string; fileName: string; sizeBytes: number } | null>;
  gifExportBusy?: boolean;

  // Drive Cloud Projects & Quota
  driveQuota?: DriveQuotaInfo | null;
  onRefreshDriveQuota?: () => Promise<void>;
  onSaveCloudProject?: () => Promise<void>;
  onOpenCloudProjects?: () => void;
  savingProject?: boolean;

  // Recaps
  vodRecapSeed: VodRecapSeed | null;
  activeMonitorLiveSource?: MonitorLiveSource | null;
  activeMovieRecapJob: MovieRecapJobClient | null;
  onLaunchMovieRecap: (opts: {
    title: string;
    tmdbId?: number;
    origTitle?: string;
    year?: string;
    poster?: string;
    runtimeMin?: number;
    movidyUrl?: string;
    gnulaUrl?: string;
    vestUrl?: string;
    directUrl?: string;
    force?: boolean;
    targetDurationMin: 3 | 4 | 5 | 6 | 10;
    layout: '2_parts' | '3_parts' | '4_parts' | '5_parts';
    aspectRatio: '16:9' | '9:16';
    speedMode: 'turbo' | 'hd';
    spoilerFree: boolean;
    narrationEnabled: boolean;
  }) => Promise<void>;
  onCancelMovieRecap?: (jobId: string) => Promise<void>;
  onAddMovieRecapMasterToTimeline?: (job: MovieRecapJobClient) => void;

  matchRecapSeed: {
    matchKey: string;
    homeTeam: string;
    awayTeam: string;
    scoreLabel?: string;
    streamUrl?: string;
  } | null;
  matchRecapBusy: boolean;
  onLaunchMatchRecap: (opts: {
    matchKey?: string;
    homeTeam: string;
    awayTeam: string;
    scoreLabel?: string;
    streamUrl?: string;
    recapKind: 'goals_reel' | 'full_match';
    aspectRatio: '16:9' | '9:16';
    resolution: '576p' | '720p' | '1080p';
    targetDurationSec: number;
  }) => Promise<void>;

  // Export & Master Output
  exportSettings: StudioExportSettings;
  onUpdateExportSettings: (patch: Partial<StudioExportSettings>) => void;
  audioAssets: StudioAsset[];
  renderBusy: boolean;
  renderProgress?: { pct: number; message: string } | null;
  lastExportedAsset: StudioAsset | null;
  onRenderMaster: () => Promise<void>;
  buildAssetUrl: (assetId: string, kind: 'video' | 'poster', download?: boolean) => string;
  onPublishShareLink: (asset: StudioAsset) => Promise<void>;
  onUploadAssetToDrive: (asset: StudioAsset) => Promise<void>;
  publishedShareUrl: string | null;
  hasMissingClips?: boolean;
  studioToken?: string;
  onBroadcastAssetCreated?: (asset: StudioAsset, notice: string) => void;
}

export const StudioInspectorAndRecaps: React.FC<StudioInspectorAndRecapsProps> = ({
  activeTab,
  onChangeTab,
  selectedClip,
  clipsCount,
  totalTimelineSec = 0,
  onUpdateSelectedClip,
  onApplyGradeToAllClips,
  onApplyAiPlanToTimeline,
  onSynthesizeAiVoiceover,
  aiVoiceoverBusy = false,
  zeroAiHighlights = [],
  zeroAiDetectBusy = false,
  onDetectZeroAiHighlights,
  onAddZeroAiHighlightToTimeline,
  onAddAllZeroAiHighlights,
  onApplyZeroAiTemplate,
  onSeekToTime,
  onAddBeatMarkers,
  onUploadVoiceRecording,
  onBatchExportShorts,
  batchShortsBusy = false,
  onExportSelectedClipGif,
  gifExportBusy = false,
  driveQuota = null,
  onRefreshDriveQuota,
  onSaveCloudProject,
  onOpenCloudProjects,
  savingProject = false,
  vodRecapSeed,
  activeMonitorLiveSource = null,
  activeMovieRecapJob,
  onLaunchMovieRecap,
  onCancelMovieRecap,
  onAddMovieRecapMasterToTimeline,
  matchRecapSeed,
  matchRecapBusy,
  onLaunchMatchRecap,
  exportSettings,
  onUpdateExportSettings,
  audioAssets,
  renderBusy,
  renderProgress = null,
  lastExportedAsset,
  onRenderMaster,
  buildAssetUrl,
  onPublishShareLink,
  onUploadAssetToDrive,
  publishedShareUrl,
  hasMissingClips = false,
  studioToken = '',
  onBroadcastAssetCreated,
}) => {
  // Pro Broadcast Suite state (OpenMontage, Chatterbox, -14 LUFS, Concat Captions)
  const [omPrompt, setOmPrompt] = useState('Resumen táctico de la jornada con ritmo viral');
  const [omPlan, setOmPlan] = useState<OpenMontagePlanResponse | null>(null);
  const [omBusy, setOmBusy] = useState(false);

  const [cbText, setCbText] = useState('[gasp] Qué jugada increíble [cheer] directo a la escuadra.');
  const [cbExaggeration, setCbExaggeration] = useState(0.75);
  const [cbCfgWeight, setCbCfgWeight] = useState(0.55);
  const [cbResult, setCbResult] = useState<ChatterboxProsodyResponse | null>(null);
  const [cbBusy, setCbBusy] = useState(false);

  const [lufsBusy, setLufsBusy] = useState(false);
  const [concatText, setConcatText] = useState('GOLAZO EN DIRECTO · RIFFAN TV');
  const [concatPos, setConcatPos] = useState<'bottom' | 'center'>('bottom');
  const [concatBusy, setConcatBusy] = useState(false);
  const [suiteNotice, setSuiteNotice] = useState<string | null>(null);
  const [waveRegion, setWaveRegion] = useState<{ startSec: number; endSec: number } | null>(null);
  const serverSyncStatus = useDriveStore((s) => s.serverSyncStatus);
  const syncingOutbox = useDriveStore((s) => s.syncingOutbox);
  const isDriveConnected = useDriveStore((s) => s.isConnected);
  const connectDrive = useDriveStore((s) => s.connectDrive);
  const flushServerOutbox = useDriveStore((s) => s.flushServerOutbox);
  const refreshServerSyncStatus = useDriveStore((s) => s.refreshServerSyncStatus);

  React.useEffect(() => {
    void refreshServerSyncStatus();
  }, [refreshServerSyncStatus]);

  // Zero-AI Highlight detector local state
  const [hlMode, setHlMode] = useState<'football' | 'movie' | 'viral'>('football');
  const [hlDuration, setHlDuration] = useState(16);
  const [hlMaxCount, setHlMaxCount] = useState(5);

  // .SRT / .VTT Dialogue Search state
  const [srtCues, setSrtCues] = useState<SubtitleCue[]>([]);
  const [srtQuery, setSrtQuery] = useState('');
  const [srtOpen, setSrtOpen] = useState(false);

  // Local Free Microphone Voiceover Recorder state
  const [recordingMic, setRecordingMic] = useState(false);
  const [micSec, setMicSec] = useState(0);
  const [micUploading, setMicUploading] = useState(false);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const micChunksRef = useRef<Blob[]>([]);
  const micTimerRef = useRef<number | null>(null);

  // Web Audio BPM Detector state
  const [bpmBusy, setBpmBusy] = useState(false);
  const [detectedBpm, setDetectedBpm] = useState<number | null>(null);

  // GIF result state
  const [lastGif, setLastGif] = useState<{ gifUrl: string; fileName: string; sizeBytes: number } | null>(null);

  // Movie/Series recap form state
  const [recapTitle, setRecapTitle] = useState(vodRecapSeed?.title || '');
  const [recapDurationMin, setRecapDurationMin] = useState<3 | 4 | 5 | 6 | 10>(4);
  const [recapLayout, setRecapLayout] = useState<'2_parts' | '3_parts' | '4_parts' | '5_parts'>('3_parts');
  const [recapAspect, setRecapAspect] = useState<'16:9' | '9:16'>('16:9');
  const [recapSpeed, setRecapSpeed] = useState<'turbo' | 'hd'>('turbo');
  const [recapSpoilerFree, setRecapSpoilerFree] = useState(true);
  const [recapSubmitting, setRecapSubmitting] = useState(false);
  const [recapDetailsOpen, setRecapDetailsOpen] = useState(false);
  const [showSourceOverride, setShowSourceOverride] = useState(false);
  const [customDirectUrl, setCustomDirectUrl] = useState(vodRecapSeed?.directUrl || '');

  // Match recap form state
  const [homeTeam, setHomeTeam] = useState(matchRecapSeed?.homeTeam || 'FC Barcelona');
  const [awayTeam, setAwayTeam] = useState(matchRecapSeed?.awayTeam || 'Real Madrid');
  const [scoreLabel, setScoreLabel] = useState(matchRecapSeed?.scoreLabel || '');
  const [matchKind, setMatchKind] = useState<'goals_reel' | 'full_match'>('goals_reel');
  const [matchAspect, setMatchAspect] = useState<'16:9' | '9:16'>('16:9');
  const [matchRes, setMatchRes] = useState<'576p' | '720p' | '1080p'>('720p');
  const [copiedShare, setCopiedShare] = useState(false);

  React.useEffect(() => {
    if (!vodRecapSeed) return;
    setRecapTitle(vodRecapSeed.title || '');
    setCustomDirectUrl(vodRecapSeed.directUrl || '');
    setRecapDetailsOpen(false);
    setShowSourceOverride(false);
  }, [vodRecapSeed?.tmdbId, vodRecapSeed?.title, vodRecapSeed?.directUrl]);

  React.useEffect(() => {
    if (matchRecapSeed?.homeTeam) setHomeTeam(matchRecapSeed.homeTeam);
    if (matchRecapSeed?.awayTeam) setAwayTeam(matchRecapSeed.awayTeam);
    if (matchRecapSeed?.scoreLabel !== undefined) setScoreLabel(matchRecapSeed.scoreLabel);
  }, [matchRecapSeed?.homeTeam, matchRecapSeed?.awayTeam, matchRecapSeed?.scoreLabel]);

  const startMicVoiceover = async () => {
    if (recordingMic || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      micChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) micChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (micTimerRef.current) window.clearInterval(micTimerRef.current);
        setRecordingMic(false);
        const blob = new Blob(micChunksRef.current, { type: mimeType || 'audio/webm' });
        if (blob.size > 512 && onUploadVoiceRecording) {
          setMicUploading(true);
          try {
            const file = new File([blob], `voz_studio_${Date.now().toString(36)}.webm`, {
              type: blob.type,
            });
            await onUploadVoiceRecording(file);
          } finally {
            setMicUploading(false);
          }
        }
      };
      mediaRecRef.current = rec;
      setMicSec(0);
      setRecordingMic(true);
      rec.start(250);
      micTimerRef.current = window.setInterval(() => setMicSec((s) => s + 1), 1000);
    } catch {
      setRecordingMic(false);
    }
  };

  const stopMicVoiceover = () => {
    mediaRecRef.current?.stop();
  };

  const handleAnalyzeBpm = async () => {
    if (!exportSettings.audioTrackAssetId || bpmBusy) return;
    setBpmBusy(true);
    try {
      const url = buildAssetUrl(exportSettings.audioTrackAssetId, 'video');
      const res = await detectAudioBpmAndBeats(url);
      setDetectedBpm(res.bpm);
      onAddBeatMarkers?.(res.beats, res.bpm);
    } catch {
      setDetectedBpm(null);
    } finally {
      setBpmBusy(false);
    }
  };

  const formatStageBadge = (stage?: MovieRecapFailedStage): string | null => {
    if (!stage) return null;
    const labels: Record<MovieRecapFailedStage, string> = {
      resolving: 'Búsqueda',
      probe: 'Sonda señal',
      keyframe_snap: 'Keyframes',
      hls_prefetch: 'Segmentos HLS',
      scene_copy: 'Copia rápida',
      scene_transcode: 'Render escena',
      concat_part: 'Unión acto',
      concat_master: 'Unión final',
      unknown: 'Proceso',
    };
    return labels[stage] || stage;
  };

  const triggerMovieRecap = async (opts?: { force?: boolean; directUrlOverride?: string }) => {
    const cleanTitle = recapTitle.trim();
    if (!cleanTitle || recapSubmitting) return;
    setRecapSubmitting(true);
    try {
      const normTitle = (v?: string) => String(v || '').trim().toLowerCase();
      const monitorTitle = normTitle(activeMonitorLiveSource?.title);
      const cleanLower = normTitle(cleanTitle);
      const matchingMonitorUrl =
        activeMonitorLiveSource?.streamUrl &&
        monitorTitle &&
        cleanLower &&
        (monitorTitle === cleanLower ||
          monitorTitle.startsWith(`${cleanLower} ·`) ||
          monitorTitle.includes(cleanLower))
          ? activeMonitorLiveSource.streamUrl
          : undefined;
      const urlCandidate =
        (opts?.directUrlOverride ?? customDirectUrl).trim() ||
        vodRecapSeed?.directUrl ||
        matchingMonitorUrl;
      await onLaunchMovieRecap({
        tmdbId: vodRecapSeed?.tmdbId,
        title: cleanTitle,
        origTitle: vodRecapSeed?.origTitle,
        year: vodRecapSeed?.year,
        poster: vodRecapSeed?.poster,
        runtimeMin: vodRecapSeed?.runtimeMin,
        movidyUrl: vodRecapSeed?.movidyUrl,
        gnulaUrl: vodRecapSeed?.gnulaUrl,
        vestUrl: vodRecapSeed?.vestUrl,
        directUrl: urlCandidate || undefined,
        force: opts?.force,
        targetDurationMin: recapDurationMin,
        layout: recapLayout,
        aspectRatio: recapAspect,
        speedMode: recapSpeed,
        spoilerFree: recapSpoilerFree,
        narrationEnabled: false,
      });
    } finally {
      setRecapSubmitting(false);
    }
  };

  const filteredSrtCues = searchSubtitleCues(srtCues, srtQuery);
  const estMb = estimateExportSizeMb(
    totalTimelineSec || 30,
    exportSettings.resolution,
    exportSettings.smartCopy
  );

  const scorebug = exportSettings.scorebug || {
    enabled: false,
    homeTeam: homeTeam.slice(0, 12),
    awayTeam: awayTeam.slice(0, 12),
    score: scoreLabel || '1-0',
    minute: "74'",
  };

  return (
    <aside className="bg-[#11131C] border border-white/[0.08] rounded-xl flex flex-col min-h-0 overflow-hidden">
      <div className="px-2.5 sm:px-3 pt-2.5 pb-2 border-b border-white/[0.08] shrink-0">
        <div
          role="tablist"
          aria-label="Herramientas del Inspector"
          className="grid grid-cols-4 gap-1 bg-[#090A0F] p-1 rounded-lg border border-white/[0.06]"
        >
          {(
            [
              { id: 'clip', label: 'Edición', Icon: Sliders },
              { id: 'director', label: 'Auto-Clips', Icon: Zap },
              { id: 'recaps', label: 'Resúmenes', Icon: Sparkles },
              { id: 'export', label: 'Exportar', Icon: Download },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeTab(id)}
                className={`min-h-[42px] sm:h-8 py-1 sm:py-0 px-1 rounded-md text-[10px] sm:text-[11px] font-medium flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 cursor-pointer transition-colors ${
                  active ? 'bg-violet-600 text-white font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="leading-none whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 custom-scrollbar">
        {/* ══ TAB 1: EDICIÓN PRO (8 LUTs, Ken Burns, Fades, Scorebug, SRT, Voz Local) ══ */}
        {activeTab === 'clip' && (
          <>
            {!selectedClip ? (
              <div className="p-4 rounded-lg bg-[#090A0F] border border-white/[0.07] text-xs text-zinc-400">
                Selecciona un clip en la línea de tiempo V1 para ajustar velocidad, 8 LUTs de color,
                Ken Burns, marcador de fútbol, buscador .SRT y voz en off gratis.
              </div>
            ) : (
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-zinc-400">Nombre del Clip</span>
                  <input
                    type="text"
                    value={selectedClip.label}
                    onChange={(e) => onUpdateSelectedClip({ label: e.target.value })}
                    className="w-full h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white outline-none focus:border-violet-500/60"
                  />
                </label>

                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-zinc-400">Velocidad</span>
                  <div className="grid grid-cols-6 gap-1">
                    {([0.5, 0.75, 1, 1.25, 1.5, 2] as const).map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => onUpdateSelectedClip({ speed: spd })}
                        className={`h-7 rounded text-[11px] font-mono tabular-nums cursor-pointer ${
                          selectedClip.speed === spd
                            ? 'bg-violet-600 text-white font-bold'
                            : 'bg-[#090A0F] border border-white/[0.08] text-zinc-300'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>

                {/* 8 Cinematic LUTs */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-zinc-400">
                      Gradación LUT (8 Estilos)
                    </span>
                    <button
                      type="button"
                      onClick={() => onApplyGradeToAllClips(selectedClip.colorGrade)}
                      className="text-[10px] text-violet-300 hover:text-violet-200 cursor-pointer"
                    >
                      Aplicar a todos
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(Object.keys(COLOR_GRADE_LABELS) as StudioColorGrade[]).map((grade) => (
                      <button
                        key={grade}
                        type="button"
                        onClick={() => onUpdateSelectedClip({ colorGrade: grade })}
                        className={`h-7.5 px-2 rounded-md text-[11px] font-medium text-left cursor-pointer border truncate ${
                          selectedClip.colorGrade === grade
                            ? 'bg-violet-600/25 border-violet-400 text-white'
                            : 'bg-[#090A0F] border-white/[0.08] text-zinc-300'
                        }`}
                      >
                        {COLOR_GRADE_LABELS[grade]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Motion & Audio Fades */}
                <div className="p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.07] space-y-2">
                  <label className="flex items-center justify-between text-xs text-zinc-200 cursor-pointer">
                    <span>Efecto Ken Burns (Zoom Cine Suave)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(selectedClip.kenBurns)}
                      onChange={(e) => onUpdateSelectedClip({ kenBurns: e.target.checked })}
                      className="accent-violet-500"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-0.5">
                      <span className="flex justify-between text-[10px] text-zinc-400">
                        <span>Fade In Audio</span>
                        <span className="font-mono">{(selectedClip.fadeInSec || 0).toFixed(1)}s</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={3}
                        step={0.2}
                        value={selectedClip.fadeInSec || 0}
                        onChange={(e) =>
                          onUpdateSelectedClip({ fadeInSec: Number(e.target.value) })
                        }
                        className="w-full accent-violet-500 cursor-pointer"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="flex justify-between text-[10px] text-zinc-400">
                        <span>Fade Out Audio</span>
                        <span className="font-mono">{(selectedClip.fadeOutSec || 0).toFixed(1)}s</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={3}
                        step={0.2}
                        value={selectedClip.fadeOutSec || 0}
                        onChange={(e) =>
                          onUpdateSelectedClip({ fadeOutSec: Number(e.target.value) })
                        }
                        className="w-full accent-violet-500 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Rótulo Superior (Burn-in MP4)
                  </span>
                  <input
                    type="text"
                    maxLength={44}
                    value={selectedClip.overlayTitle}
                    onChange={(e) => onUpdateSelectedClip({ overlayTitle: e.target.value })}
                    placeholder="Ej: GOL DE LAMINE YAMAL · MIN 74"
                    className="w-full h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white placeholder:text-zinc-600 outline-none focus:border-violet-500/60"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Subtítulo / Texto Inferior (Burn-in MP4)
                  </span>
                  <textarea
                    rows={2}
                    maxLength={140}
                    value={selectedClip.subtitleText}
                    onChange={(e) => onUpdateSelectedClip({ subtitleText: e.target.value })}
                    placeholder="Frase o diálogo incrustado en pantalla..."
                    className="w-full p-2 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white placeholder:text-zinc-600 outline-none focus:border-violet-500/60 resize-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="flex justify-between text-[11px] text-zinc-400">
                    <span>Volumen del Clip</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(selectedClip.volume * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={selectedClip.volume}
                    onChange={(e) => onUpdateSelectedClip({ volume: Number(e.target.value) })}
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                </label>

                {/* Broadcast Football Scorebug Overlay */}
                <div className="p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.07] space-y-2">
                  <label className="flex items-center justify-between text-xs font-semibold text-zinc-200 cursor-pointer">
                    <span className="inline-flex items-center gap-1.5">
                      <Trophy className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Marcador TV Fútbol (Scorebug)</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(scorebug.enabled)}
                      onChange={(e) =>
                        onUpdateExportSettings({
                          scorebug: { ...scorebug, enabled: e.target.checked },
                        })
                      }
                      className="accent-emerald-500"
                    />
                  </label>
                  {scorebug.enabled && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        maxLength={12}
                        value={scorebug.homeTeam}
                        onChange={(e) =>
                          onUpdateExportSettings({
                            scorebug: { ...scorebug, homeTeam: e.target.value },
                          })
                        }
                        placeholder="Local (BAR)"
                        className="h-7 px-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
                      />
                      <input
                        type="text"
                        maxLength={12}
                        value={scorebug.awayTeam}
                        onChange={(e) =>
                          onUpdateExportSettings({
                            scorebug: { ...scorebug, awayTeam: e.target.value },
                          })
                        }
                        placeholder="Visit. (RMA)"
                        className="h-7 px-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
                      />
                      <input
                        type="text"
                        maxLength={8}
                        value={scorebug.score}
                        onChange={(e) =>
                          onUpdateExportSettings({
                            scorebug: { ...scorebug, score: e.target.value },
                          })
                        }
                        placeholder="2-1"
                        className="h-7 px-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
                      />
                      <input
                        type="text"
                        maxLength={8}
                        value={scorebug.minute}
                        onChange={(e) =>
                          onUpdateExportSettings({
                            scorebug: { ...scorebug, minute: e.target.value },
                          })
                        }
                        placeholder="74'"
                        className="h-7 px-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
                      />
                    </div>
                  )}
                </div>

                {/* Buscador de Escenas por .SRT / .VTT (0% AI) */}
                <div className="p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.07] space-y-2">
                  <button
                    type="button"
                    onClick={() => setSrtOpen((v) => !v)}
                    className="w-full flex items-center justify-between text-xs font-semibold text-zinc-200 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Buscador Escenas .SRT / .VTT (Gratis)</span>
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${
                        srtOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {srtOpen && (
                    <div className="space-y-2 pt-1">
                      <label className="block">
                        <span className="text-[10px] text-zinc-400 block mb-1">
                          Sube un archivo .srt o .vtt de la película para buscar diálogos exactos:
                        </span>
                        <input
                          type="file"
                          accept=".srt,.vtt,text/plain"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const txt = await f.text();
                            setSrtCues(parseSubtitleText(txt));
                          }}
                          className="w-full text-[10px] text-zinc-300 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:bg-violet-600/30 file:text-violet-100 file:cursor-pointer"
                        />
                      </label>
                      {srtCues.length > 0 && (
                        <>
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2 top-2" />
                            <input
                              type="text"
                              value={srtQuery}
                              onChange={(e) => setSrtQuery(e.target.value)}
                              placeholder={`Buscar frase en ${srtCues.length} líneas...`}
                              className="w-full h-7.5 pl-7 pr-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
                            />
                          </div>
                          <div className="max-h-36 overflow-y-auto space-y-1 custom-scrollbar">
                            {filteredSrtCues.map((cue) => (
                              <button
                                key={cue.index}
                                type="button"
                                onClick={() => {
                                  onSeekToTime?.(cue.startSec);
                                  onUpdateSelectedClip({
                                    inSec: Math.max(0, Number((cue.startSec - 1).toFixed(1))),
                                    outSec: Math.min(
                                      selectedClip.durationSec,
                                      Number((cue.endSec + 2).toFixed(1))
                                    ),
                                    subtitleText: cue.text.slice(0, 120),
                                  });
                                }}
                                className="w-full text-left p-1.5 rounded bg-[#11131C] hover:bg-violet-600/20 border border-white/[0.06] cursor-pointer"
                              >
                                <span className="text-[9px] font-mono text-cyan-300 block">
                                  {formatTimecode(cue.startSec, false)} → {formatTimecode(cue.endSec, false)}
                                </span>
                                <span className="text-[11px] text-zinc-200 line-clamp-2">
                                  {cue.text}
                                </span>
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Grabador de Voz Local Gratis (MediaRecorder -> A1 & Drive) */}
                {onUploadVoiceRecording && (
                  <div className="p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.07] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5">
                        <Mic className="w-3.5 h-3.5 text-rose-400" />
                        <span>Grabador de Voz Local (0 €)</span>
                      </span>
                      {recordingMic && (
                        <span className="text-[10px] font-mono text-rose-300 animate-pulse">
                          REC {formatTimecode(micSec, false)}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-zinc-400">
                      Graba tu narración desde el micrófono: se añade a la pista A1 y se respalda en Drive.
                    </p>
                    <button
                      type="button"
                      disabled={micUploading}
                      onClick={() => (recordingMic ? stopMicVoiceover() : void startMicVoiceover())}
                      className={`w-full h-8 rounded-md text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                        recordingMic
                          ? 'bg-rose-600 hover:bg-rose-500'
                          : 'bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1]'
                      }`}
                    >
                      {micUploading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : recordingMic ? (
                        <Square className="w-3 h-3 fill-current" />
                      ) : (
                        <Mic className="w-3.5 h-3.5 text-rose-300" />
                      )}
                      <span>
                        {micUploading
                          ? 'Subiendo locución a A1 + Drive...'
                          : recordingMic
                            ? 'Detener y añadir a Pista A1'
                            : 'Grabar mi Voz en Off'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* ══ TAB 2: AUTO-CLIPS, OPENMONTAGE, CHATTERBOX & MASTERING ══ */}
        {activeTab === 'director' && (
          <div className="space-y-3.5">
            {/* Broadcast Pro Suite: OpenMontage + Chatterbox + -14 LUFS + Concat Captions */}
            <div className="p-3 rounded-lg bg-[#090A0F] border border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                  <span>OpenMontage · Chatterbox · FFmpeg Pro</span>
                </span>
                <span className="text-[10px] font-mono text-zinc-400">6 Agentes · -14 LUFS</span>
              </div>

              {/* OpenMontage 7-Phase NLE Planner */}
              <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
                <p className="text-[11px] font-semibold text-zinc-300">OpenMontage (7 Fases → Timeline)</p>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={omPrompt}
                    onChange={(e) => setOmPrompt(e.target.value)}
                    placeholder="Idea del montaje..."
                    className="flex-1 h-8 px-2.5 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
                  />
                  <button
                    type="button"
                    disabled={omBusy || !omPrompt.trim()}
                    onClick={async () => {
                      setOmBusy(true);
                      setSuiteNotice(null);
                      try {
                        const plan = await generateOpenMontageWorkflow(studioToken, {
                          prompt: omPrompt,
                          aspectRatio: exportSettings.aspectRatio,
                          durationSec: 45,
                        });
                        setOmPlan(plan);
                      } catch (err) {
                        setSuiteNotice((err as Error)?.message || 'Error generando OpenMontage.');
                      } finally {
                        setOmBusy(false);
                      }
                    }}
                    className="h-8 px-2.5 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-[11px] font-semibold text-white cursor-pointer shrink-0"
                  >
                    {omBusy ? '...' : 'Plan 7F'}
                  </button>
                </div>
                {omPlan && (
                  <div className="p-2 rounded bg-[#11131C] border border-white/[0.06] space-y-1.5">
                    <p className="text-[10px] text-zinc-300">
                      {omPlan.projectTitle} · {omPlan.scenes.length} escenas · {omPlan.agents.length} agentes
                      {omPlan.piiRedactedCount > 0 ? ` · ${omPlan.piiRedactedCount} PII redactados` : ''}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        onApplyAiPlanToTimeline({
                          projectTitle: omPlan.projectTitle,
                          hookLine: omPlan.scenes[0]?.subtitleLine || '',
                          introTitleCard: omPlan.projectTitle,
                          aspectRatio: omPlan.aspectRatio,
                          recommendedTransition: 'cut',
                          scenes: omPlan.scenes,
                          hashtags: ['#RiffanStudio'],
                        })
                      }
                      className="w-full h-7 rounded bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-semibold text-white cursor-pointer"
                    >
                      Aplicar 4 escenas al Timeline
                    </button>
                  </div>
                )}
              </div>

              {/* Chatterbox Expressive TTS Prosody + Perth Watermark */}
              <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold text-zinc-300">Chatterbox TTS Expresivo</p>
                  {cbResult && (
                    <span className="text-[10px] font-mono text-emerald-300 tabular-nums">
                      {cbResult.perthWatermarkId}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {(['[laugh]', '[sigh]', '[gasp]', '[whisper]', '[cheer]'] as const).map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setCbText((prev) => `${prev} ${tag}`.trim())}
                      className="px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[10px] font-mono text-zinc-200 cursor-pointer"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={cbText}
                  onChange={(e) => setCbText(e.target.value)}
                  className="w-full p-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
                />
                <div className="grid grid-cols-2 gap-2 text-[10px] text-zinc-400 tabular-nums">
                  <label>
                    <span className="flex justify-between"><span>Exaggeration</span><span>{cbExaggeration.toFixed(2)}</span></span>
                    <input type="range" min={0.1} max={1.5} step={0.05} value={cbExaggeration} onChange={(e) => setCbExaggeration(Number(e.target.value))} className="w-full accent-sky-500" />
                  </label>
                  <label>
                    <span className="flex justify-between"><span>CFG Weight</span><span>{cbCfgWeight.toFixed(2)}</span></span>
                    <input type="range" min={0.1} max={1.0} step={0.05} value={cbCfgWeight} onChange={(e) => setCbCfgWeight(Number(e.target.value))} className="w-full accent-sky-500" />
                  </label>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={cbBusy || !cbText.trim()}
                    onClick={async () => {
                      setCbBusy(true);
                      setSuiteNotice(null);
                      try {
                        const res = await analyzeChatterboxProsody(studioToken, {
                          text: cbText,
                          exaggeration: cbExaggeration,
                          cfgWeight: cbCfgWeight,
                        });
                        setCbResult(res);
                      } catch (err) {
                        setSuiteNotice((err as Error)?.message || 'Error analizando prosodia.');
                      } finally {
                        setCbBusy(false);
                      }
                    }}
                    className="flex-1 h-7 rounded bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-semibold text-white cursor-pointer"
                  >
                    {cbBusy ? 'Calculando...' : 'Calcular Prosodia + Perth-WM'}
                  </button>
                  {onSynthesizeAiVoiceover && (
                    <button
                      type="button"
                      disabled={aiVoiceoverBusy || !cbText.trim()}
                      onClick={() => void onSynthesizeAiVoiceover(cbResult?.cleanScript || cbText, 'Locución Expresiva')}
                      className="h-7 px-2.5 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      A Pista A1
                    </button>
                  )}
                </div>
              </div>

              {/* Real FFmpeg: Adobe Podcast -14 LUFS & Concat Caption Burn-In */}
              <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                <p className="text-[11px] font-semibold text-zinc-300">
                  Mastering Real FFmpeg (Clip seleccionado)
                </p>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={lufsBusy || !selectedClip || selectedClip.sourceKind !== 'studio'}
                    onClick={async () => {
                      if (!selectedClip) return;
                      setLufsBusy(true);
                      setSuiteNotice(null);
                      try {
                        const res = await enhanceStudioAssetLufs(studioToken, selectedClip.sourceId);
                        onBroadcastAssetCreated?.(res.asset, `Audio masterizado a ${res.targetLufs} LUFS guardado en Biblioteca.`);
                        setSuiteNotice(`Masterizado -14 LUFS listo: ${res.asset.title}`);
                      } catch (err) {
                        setSuiteNotice((err as Error)?.message || 'Error en masterizado -14 LUFS.');
                      } finally {
                        setLufsBusy(false);
                      }
                    }}
                    className="flex-1 h-8 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/35 disabled:opacity-40 text-[11px] font-semibold text-emerald-100 cursor-pointer"
                  >
                    {lufsBusy ? 'Masterizando...' : 'Adobe Podcast -14 LUFS'}
                  </button>
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={concatText}
                    onChange={(e) => setConcatText(e.target.value)}
                    placeholder="Texto subtítulo Concat..."
                    className="flex-1 h-7.5 px-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
                  />
                  <select
                    value={concatPos}
                    onChange={(e) => setConcatPos(e.target.value === 'center' ? 'center' : 'bottom')}
                    className="h-7.5 px-1.5 rounded bg-[#11131C] border border-white/[0.08] text-[10px] text-zinc-200"
                  >
                    <option value="bottom">Abajo</option>
                    <option value="center">Centro</option>
                  </select>
                  <button
                    type="button"
                    disabled={concatBusy || !selectedClip || selectedClip.sourceKind !== 'studio' || !concatText.trim()}
                    onClick={async () => {
                      if (!selectedClip) return;
                      setConcatBusy(true);
                      setSuiteNotice(null);
                      try {
                        const res = await burnConcatCaptionsOnAsset(studioToken, {
                          assetId: selectedClip.sourceId,
                          captionText: concatText,
                          position: concatPos,
                        });
                        onBroadcastAssetCreated?.(res.asset, `Subtítulo Concat quemado en MP4: "${res.caption}".`);
                        setSuiteNotice(`Concat Captions listo: ${res.asset.title}`);
                      } catch (err) {
                        setSuiteNotice((err as Error)?.message || 'Error quemando subtítulos.');
                      } finally {
                        setConcatBusy(false);
                      }
                    }}
                    className="h-7.5 px-2.5 rounded bg-amber-600/30 hover:bg-amber-600/45 border border-amber-400/35 disabled:opacity-40 text-[11px] font-semibold text-amber-100 cursor-pointer shrink-0"
                  >
                    {concatBusy ? '...' : 'Concat'}
                  </button>
                </div>
                {suiteNotice && (
                  <p className="text-[10px] text-sky-300">{suiteNotice}</p>
                )}
              </div>
            </div>

            {/* FFmpeg Zero-AI Highlight Detector */}
            <div className="p-3 rounded-lg bg-[#090A0F] border border-emerald-500/30 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-emerald-400" />
                  <span>Detector Auto-Clips FFmpeg</span>
                </span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold">
                  0 € SIN IA
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 leading-snug">
                Analiza picos de volumen (grada/explosiones) y cortes de escena reales del clip
                seleccionado para sacar los mejores momentos automáticamente.
              </p>

              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['football', '⚽ Fútbol'],
                    ['movie', '🎬 Película'],
                    ['viral', '🔥 Viral'],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setHlMode(m)}
                    className={`h-7 rounded text-[11px] font-medium cursor-pointer border ${
                      hlMode === m
                        ? 'bg-emerald-600/25 border-emerald-400 text-emerald-100'
                        : 'bg-[#11131C] border-white/[0.08] text-zinc-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5">
                  <span className="flex justify-between text-[10px] text-zinc-400">
                    <span>Duración clip</span>
                    <span className="font-mono">{hlDuration}s</span>
                  </span>
                  <input
                    type="range"
                    min={8}
                    max={30}
                    step={2}
                    value={hlDuration}
                    onChange={(e) => setHlDuration(Number(e.target.value))}
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="flex justify-between text-[10px] text-zinc-400">
                    <span>Máx. clips</span>
                    <span className="font-mono">{hlMaxCount}</span>
                  </span>
                  <input
                    type="range"
                    min={2}
                    max={8}
                    step={1}
                    value={hlMaxCount}
                    onChange={(e) => setHlMaxCount(Number(e.target.value))}
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                </label>
              </div>

              <button
                type="button"
                disabled={!selectedClip || zeroAiDetectBusy || !onDetectZeroAiHighlights}
                onClick={() => void onDetectZeroAiHighlights?.(hlMode, hlDuration, hlMaxCount)}
                className="w-full h-9 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {zeroAiDetectBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Zap className="w-4 h-4" />
                )}
                <span>
                  {zeroAiDetectBusy
                    ? 'Escaneando audio y escenas...'
                    : selectedClip
                      ? 'Detectar Mejores Momentos'
                      : 'Selecciona un clip primero'}
                </span>
              </button>

              {zeroAiHighlights.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {onAddAllZeroAiHighlights && (
                    <button
                      type="button"
                      onClick={() => onAddAllZeroAiHighlights(zeroAiHighlights)}
                      className="w-full h-8 rounded-md bg-violet-600 hover:bg-violet-500 text-[11px] font-bold text-white cursor-pointer"
                    >
                      + Añadir los {zeroAiHighlights.length} momentos al Timeline
                    </button>
                  )}
                  <div className="space-y-1 max-h-44 overflow-y-auto custom-scrollbar">
                    {zeroAiHighlights.map((hl) => (
                      <div
                        key={hl.id}
                        className="p-2 rounded bg-[#11131C] border border-white/[0.07] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-white truncate">
                            {hl.label}
                          </p>
                          <p className="text-[10px] font-mono text-zinc-400">
                            {formatTimecode(hl.inSec, false)} → {formatTimecode(hl.outSec, false)} ·
                            Energía {hl.score}%
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onAddZeroAiHighlightToTimeline?.(hl)}
                          className="h-7 px-2 rounded bg-white/[0.08] hover:bg-emerald-600/35 text-[10px] font-semibold text-white shrink-0 cursor-pointer"
                        >
                          + Clip
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Zero-AI Pro Montage Templates */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5">
                  <Wand2 className="w-3.5 h-3.5 text-violet-400" />
                  <span>Plantillas Pro Express (Sin IA)</span>
                </h4>
              </div>
              <div className="space-y-1.5">
                {ZERO_AI_MONTAGE_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => onApplyZeroAiTemplate?.(tpl)}
                    className="w-full text-left p-2.5 rounded-lg bg-[#090A0F] hover:bg-[#141726] border border-white/[0.08] hover:border-violet-400/50 transition-colors cursor-pointer space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">{tpl.name}</span>
                      <span className="px-1.5 py-0.5 rounded bg-violet-600/25 text-violet-200 text-[9px] font-semibold shrink-0">
                        {tpl.badge}
                      </span>
                    </div>
                    <p className="text-[10px] text-zinc-400 leading-snug">{tpl.description}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ══ TAB 3: RESÚMENES AUTOMÁTICOS + PACK BATCH SHORTS ══ */}
        {activeTab === 'recaps' && (
          <div className="space-y-4">
            {/* Batch Shorts Pack Exporter */}
            {onBatchExportShorts && (
              <div className="p-3 rounded-lg bg-gradient-to-br from-violet-950/45 to-[#090A0F] border border-violet-500/35 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-violet-300" />
                    <h4 className="text-xs font-semibold text-white">Pack Shorts en Lote → Drive</h4>
                  </div>
                  <span className="text-[9px] font-mono text-violet-200">
                    {Math.min(6, clipsCount)} clips
                  </span>
                </div>
                <p className="text-[10px] text-zinc-300 leading-snug">
                  Exporta cada clip de tu Timeline como un Short 9:16 Blur-Fill independiente y sube
                  todos automáticamente a Google Drive.
                </p>
                <button
                  type="button"
                  disabled={batchShortsBusy || clipsCount === 0}
                  onClick={() => void onBatchExportShorts()}
                  className="w-full h-8 rounded-md bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {batchShortsBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Layers className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {batchShortsBusy
                      ? 'Renderizando Shorts + Drive...'
                      : `Exportar ${Math.min(6, clipsCount)} Shorts a Drive`}
                  </span>
                </button>
              </div>
            )}

            {/* Movie & Series Auto Recap Generator */}
            <div className="p-3 rounded-lg bg-[#090A0F] border border-white/[0.08] space-y-2.5">
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 text-violet-300" />
                <h4 className="text-xs font-semibold text-white">Resumen de Película o Serie</h4>
              </div>
              <input
                type="text"
                value={recapTitle}
                onChange={(e) => setRecapTitle(e.target.value)}
                placeholder="Título exacto de película o serie..."
                className="w-full h-8 px-2.5 rounded bg-[#11131C] border border-white/[0.08] text-xs text-white placeholder:text-zinc-500 outline-none"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={recapDurationMin}
                  onChange={(e) => setRecapDurationMin(Number(e.target.value) as 3 | 4 | 5 | 6 | 10)}
                  className="h-8 px-2 rounded bg-[#11131C] border border-white/[0.08] text-xs text-white outline-none"
                >
                  <option value={3}>3 min</option>
                  <option value={4}>4 min</option>
                  <option value={5}>5 min</option>
                  <option value={6}>6 min</option>
                  <option value={10}>10 min</option>
                </select>
                <select
                  value={recapLayout}
                  onChange={(e) =>
                    setRecapLayout(e.target.value as '2_parts' | '3_parts' | '4_parts' | '5_parts')
                  }
                  className="h-8 px-2 rounded bg-[#11131C] border border-white/[0.08] text-xs text-white outline-none"
                >
                  <option value="2_parts">2 partes</option>
                  <option value="3_parts">3 partes</option>
                  <option value="4_parts">4 partes</option>
                  <option value="5_parts">5 partes</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={recapAspect}
                  onChange={(e) => setRecapAspect(e.target.value as '16:9' | '9:16')}
                  className="h-8 px-2 rounded bg-[#11131C] border border-white/[0.08] text-xs text-white outline-none"
                >
                  <option value="16:9">16:9 Horizontal</option>
                  <option value="9:16">9:16 Vertical</option>
                </select>
                <select
                  value={recapSpeed}
                  onChange={(e) => setRecapSpeed(e.target.value as 'turbo' | 'hd')}
                  className="h-8 px-2 rounded bg-[#11131C] border border-white/[0.08] text-xs text-white outline-none"
                >
                  <option value="turbo">Turbo Rápido</option>
                  <option value="hd">HD Master</option>
                </select>
              </div>
              <div className="flex items-center justify-between text-[11px] text-zinc-300">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recapSpoilerFree}
                    onChange={(e) => setRecapSpoilerFree(e.target.checked)}
                    className="accent-violet-500"
                  />
                  <span>Sin Spoilers</span>
                </label>
                <span className="text-[10px] font-medium text-emerald-300">
                  Audio original (0 €)
                </span>
              </div>
              {activeMonitorLiveSource?.streamUrl &&
                customDirectUrl.trim() !== activeMonitorLiveSource.streamUrl && (
                  <button
                    type="button"
                    onClick={() => setCustomDirectUrl(activeMonitorLiveSource.streamUrl)}
                    className="w-full h-7 px-2 rounded bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[10px] font-medium text-violet-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Link2 className="w-3 h-3 shrink-0" />
                    <span>Usar señal activa del Monitor</span>
                  </button>
                )}
              <button
                type="button"
                disabled={!recapTitle.trim() || recapSubmitting}
                onClick={() => void triggerMovieRecap({ force: false })}
                className="w-full h-8 rounded-md bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {recapSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{recapSubmitting ? 'Iniciando resumen...' : 'Generar Resumen MP4'}</span>
              </button>

              {activeMovieRecapJob && (
                <div className="pt-1.5">
                  {activeMovieRecapJob.status === 'failed' ||
                  activeMovieRecapJob.status === 'cancelled' ? (
                    <div
                      role="alert"
                      data-testid="movie-recap-failed-panel"
                      className={`p-2.5 rounded-lg border space-y-2 ${
                        activeMovieRecapJob.status === 'failed'
                          ? 'bg-rose-950/35 border-rose-500/45'
                          : 'bg-[#141724] border-white/15'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-rose-200">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          <span>
                            {activeMovieRecapJob.status === 'failed'
                              ? 'Error en resumen MP4'
                              : 'Generación cancelada'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {formatStageBadge(activeMovieRecapJob.failedStage) && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200 text-[10px] font-mono">
                              {formatStageBadge(activeMovieRecapJob.failedStage)}
                            </span>
                          )}
                        </div>
                      </div>
                      <p
                        data-testid="movie-recap-error-message"
                        className="text-[11px] leading-relaxed text-rose-100 break-words"
                      >
                        {activeMovieRecapJob.error || activeMovieRecapJob.statusMessage}
                      </p>
                      {(activeMovieRecapJob.failureDetail ||
                        activeMovieRecapJob.failureCandidateLabel ||
                        activeMovieRecapJob.failedStage) && (
                        <div className="space-y-1">
                          <button
                            type="button"
                            onClick={() => setRecapDetailsOpen((v) => !v)}
                            className="inline-flex items-center gap-1 text-[10px] font-medium text-rose-200/80 hover:text-white cursor-pointer"
                          >
                            <ChevronDown
                              className={`w-3 h-3 transition-transform ${
                                recapDetailsOpen ? 'rotate-180' : ''
                              }`}
                            />
                            <span>Detalles técnicos</span>
                          </button>
                          {recapDetailsOpen && (
                            <div className="p-2 rounded bg-black/40 border border-white/10 text-[10px] font-mono text-zinc-300 space-y-0.5 break-words">
                              {activeMovieRecapJob.failureCandidateLabel && (
                                <div>Servidor: {activeMovieRecapJob.failureCandidateLabel}</div>
                              )}
                              {activeMovieRecapJob.failedStage && (
                                <div>Etapa: {activeMovieRecapJob.failedStage}</div>
                              )}
                              {activeMovieRecapJob.failureDetail && (
                                <div>Detalle: {activeMovieRecapJob.failureDetail}</div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        <button
                          type="button"
                          disabled={!recapTitle.trim() || recapSubmitting}
                          onClick={() => void triggerMovieRecap({ force: true })}
                          className="flex-1 min-w-[110px] h-8 px-2.5 rounded-md bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-[11px] font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reintentar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowSourceOverride((v) => !v)}
                          className="flex-1 min-w-[120px] h-8 px-2.5 rounded-md bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-[11px] font-semibold text-zinc-100 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Link2 className="w-3 h-3" />
                          <span>Cambiar fuente</span>
                        </button>
                      </div>
                      {showSourceOverride && (
                        <div className="pt-1 space-y-1.5">
                          <input
                            type="url"
                            value={customDirectUrl}
                            onChange={(e) => setCustomDirectUrl(e.target.value)}
                            placeholder="Pega enlace directo .mp4 o .m3u8..."
                            className="w-full h-8 px-2 rounded bg-[#11131C] border border-white/15 text-[11px] text-white placeholder:text-zinc-500 outline-none focus:border-violet-400"
                          />
                          <button
                            type="button"
                            disabled={!recapTitle.trim() || !customDirectUrl.trim() || recapSubmitting}
                            onClick={() =>
                              void triggerMovieRecap({
                                force: true,
                                directUrlOverride: customDirectUrl,
                              })
                            }
                            className="w-full h-8 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            Usar esta fuente y reintentar
                          </button>
                        </div>
                      )}
                    </div>
                  ) : activeMovieRecapJob.status === 'completed' ? (
                    <div className="p-2.5 rounded-lg bg-emerald-950/35 border border-emerald-500/35 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-emerald-200 break-words">
                          {activeMovieRecapJob.statusMessage}
                        </span>
                        <span className="font-mono text-emerald-300 shrink-0">100%</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeMovieRecapJob.masterUrl && (
                          <a
                            href={buildMp4DownloadUrl(activeMovieRecapJob.masterUrl)}
                            download={activeMovieRecapJob.masterFileName || `${activeMovieRecapJob.title}.mp4`}
                            className="flex-1 h-8 px-2.5 rounded bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold text-white inline-flex items-center justify-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            <span>Descargar MP4</span>
                          </a>
                        )}
                        {onAddMovieRecapMasterToTimeline && activeMovieRecapJob.masterUrl && (
                          <button
                            type="button"
                            onClick={() => onAddMovieRecapMasterToTimeline(activeMovieRecapJob)}
                            className="flex-1 h-8 px-2.5 rounded bg-white/[0.1] hover:bg-white/[0.18] text-[11px] font-semibold text-white cursor-pointer"
                          >
                            Añadir al Timeline
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg bg-[#11131C] border border-violet-500/30 space-y-1.5">
                      <div className="flex items-start justify-between gap-2 text-[11px] font-mono text-zinc-200">
                        <span className="leading-snug break-words min-w-0">
                          {activeMovieRecapJob.statusMessage}
                        </span>
                        <span className="shrink-0 text-violet-300 font-bold tabular-nums">
                          {activeMovieRecapJob.progressPct}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded bg-white/[0.08] overflow-hidden">
                        <div
                          style={{ width: `${Math.max(2, activeMovieRecapJob.progressPct)}%` }}
                          className="h-full bg-violet-500 transition-all"
                        />
                      </div>
                      {onCancelMovieRecap && (
                        <button
                          type="button"
                          onClick={() => void onCancelMovieRecap(activeMovieRecapJob.id)}
                          className="h-7 px-2 rounded bg-white/[0.06] hover:bg-rose-500/25 border border-white/10 text-[10px] font-medium text-zinc-300 hover:text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Square className="w-2.5 h-2.5 fill-current" />
                          <span>Cancelar</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Match & Goals Recap Generator */}
            <div className="p-3 rounded-lg bg-[#090A0F] border border-white/[0.08] space-y-2.5">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-emerald-300" />
                <h4 className="text-xs font-semibold text-white">Resumen Partido / Goles</h4>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={homeTeam}
                  onChange={(e) => setHomeTeam(e.target.value)}
                  placeholder="Equipo Local"
                  className="h-8 px-2 rounded bg-[#11131C] border border-white/[0.08] text-xs text-white outline-none"
                />
                <input
                  type="text"
                  value={awayTeam}
                  onChange={(e) => setAwayTeam(e.target.value)}
                  placeholder="Equipo Visitante"
                  className="h-8 px-2 rounded bg-[#11131C] border border-white/[0.08] text-xs text-white outline-none"
                />
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <input
                  type="text"
                  value={scoreLabel}
                  onChange={(e) => setScoreLabel(e.target.value)}
                  placeholder="Marcador 2-1"
                  className="h-8 px-2 rounded bg-[#11131C] border border-white/[0.08] text-xs text-white outline-none"
                />
                <select
                  value={matchKind}
                  onChange={(e) => setMatchKind(e.target.value as 'goals_reel' | 'full_match')}
                  className="h-8 px-1.5 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
                >
                  <option value="goals_reel">Goles</option>
                  <option value="full_match">Partido</option>
                </select>
                <select
                  value={matchAspect}
                  onChange={(e) => setMatchAspect(e.target.value as '16:9' | '9:16')}
                  className="h-8 px-1.5 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
                >
                  <option value="16:9">16:9</option>
                  <option value="9:16">9:16</option>
                </select>
              </div>
              <select
                value={matchRes}
                onChange={(e) => setMatchRes(e.target.value as '576p' | '720p' | '1080p')}
                className="w-full h-8 px-2 rounded bg-[#11131C] border border-white/[0.08] text-xs text-white outline-none"
              >
                <option value="720p">720p HD</option>
                <option value="1080p">1080p Full HD</option>
                <option value="576p">576p Ligero</option>
              </select>
              <button
                type="button"
                disabled={matchRecapBusy || !homeTeam.trim() || !awayTeam.trim()}
                onClick={() =>
                  void onLaunchMatchRecap({
                    matchKey: matchRecapSeed?.matchKey,
                    homeTeam: homeTeam.trim(),
                    awayTeam: awayTeam.trim(),
                    scoreLabel: scoreLabel.trim() || undefined,
                    streamUrl: matchRecapSeed?.streamUrl,
                    recapKind: matchKind,
                    aspectRatio: matchAspect,
                    resolution: matchRes,
                    targetDurationSec: matchKind === 'full_match' ? 240 : 120,
                  })
                }
                className="w-full h-8 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {matchRecapBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{matchRecapBusy ? 'Compilando...' : 'Compilar Resumen Partido'}</span>
              </button>
            </div>
          </div>
        )}

        {/* ══ TAB 4: EXPORTAR PRO + GOOGLE DRIVE OBLIGATORIO ══ */}
        {activeTab === 'export' && (
          <div className="space-y-3">
            {/* 1-Click Platform Presets */}
            <div className="space-y-1">
              <span className="text-[11px] font-medium text-zinc-400">Presets 1-Clic</span>
              <div className="grid grid-cols-2 gap-1.5">
                {PLATFORM_EXPORT_PRESETS.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => onUpdateExportSettings(pr.patch)}
                    className="p-2 rounded-lg bg-[#090A0F] hover:bg-violet-600/20 border border-white/[0.08] hover:border-violet-400/50 text-left cursor-pointer transition-colors"
                  >
                    <span className="text-[11px] font-semibold text-white block">{pr.label}</span>
                    <span className="text-[9px] font-mono text-violet-300">{pr.badge}</span>
                  </button>
                ))}
              </div>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-400">Título del Master MP4</span>
              <input
                type="text"
                value={exportSettings.title}
                onChange={(e) => onUpdateExportSettings({ title: e.target.value })}
                className="w-full h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-400">Cartela Intro (Opcional 2.2s)</span>
              <input
                type="text"
                maxLength={56}
                value={exportSettings.introTitleCard}
                onChange={(e) => onUpdateExportSettings({ introTitleCard: e.target.value })}
                placeholder="Ej: RESUMEN FINAL · LA LIGA"
                className="w-full h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white placeholder:text-zinc-600 outline-none"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Relación</span>
                <select
                  value={exportSettings.aspectRatio}
                  onChange={(e) =>
                    onUpdateExportSettings({
                      aspectRatio: e.target.value as StudioExportSettings['aspectRatio'],
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white outline-none"
                >
                  <option value="16:9">16:9 YouTube / TV</option>
                  <option value="9:16">9:16 Reels / TikTok</option>
                  <option value="1:1">1:1 Cuadrado</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Resolución</span>
                <select
                  value={exportSettings.resolution}
                  onChange={(e) =>
                    onUpdateExportSettings({
                      resolution: e.target.value as StudioExportSettings['resolution'],
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white outline-none"
                >
                  <option value="1080p">1080p Full HD</option>
                  <option value="720p">720p HD</option>
                  <option value="576p">576p Ligero</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Encuadre</span>
                <select
                  value={exportSettings.cropMode}
                  onChange={(e) =>
                    onUpdateExportSettings({
                      cropMode: e.target.value as StudioExportSettings['cropMode'],
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white outline-none"
                >
                  <option value="blur_fill">Blur-Fill 9:16 (Sin recorte)</option>
                  <option value="letterbox">Ajustar sin recortar</option>
                  <option value="smart_pan">Seguimiento Acción</option>
                  <option value="fill">Llenar Pantalla</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Transición (8 Pro)</span>
                <select
                  value={exportSettings.transition}
                  onChange={(e) =>
                    onUpdateExportSettings({
                      transition: e.target.value as StudioExportSettings['transition'],
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white outline-none"
                >
                  {(Object.keys(TRANSITION_LABELS) as StudioExportSettings['transition'][]).map((tr) => (
                    <option key={tr} value={tr}>
                      {TRANSITION_LABELS[tr]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Audio Master</span>
                <select
                  value={exportSettings.audioPreset || 'none'}
                  onChange={(e) =>
                    onUpdateExportSettings({
                      audioPreset: e.target.value as StudioAudioCleanPreset,
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white outline-none"
                >
                  <option value="none">Original</option>
                  <option value="voice_clarity">Claridad Voz / Cine</option>
                  <option value="stadium_epic">Estadio Épico</option>
                  <option value="denoise">Reducir Ruido Fondo</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Auto-Partes Reels</span>
                <select
                  value={exportSettings.splitPartSec || 0}
                  onChange={(e) =>
                    onUpdateExportSettings({
                      splitPartSec: Number(e.target.value) as 0 | 30 | 60,
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white outline-none"
                >
                  <option value={0}>Vídeo único</option>
                  <option value={60}>Partes de 60s → Drive</option>
                  <option value={30}>Partes de 30s → Drive</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-400">Pista de Audio / Música / Voz (A1)</span>
              <select
                value={exportSettings.audioTrackAssetId}
                onChange={(e) => onUpdateExportSettings({ audioTrackAssetId: e.target.value })}
                className="w-full h-8 px-2 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white outline-none"
              >
                <option value="">Sin pista secundaria</option>
                {audioAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title} ({formatTimecode(a.durationSec, false)})
                  </option>
                ))}
              </select>
            </label>

            {exportSettings.audioTrackAssetId && (
              <div className="p-2 rounded-lg bg-[#090A0F] border border-white/[0.07] space-y-2">
                <label className="block space-y-1">
                  <span className="flex justify-between text-[11px] text-zinc-400">
                    <span>Nivel Música A1</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(exportSettings.audioMixVolume * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={exportSettings.audioMixVolume}
                    onChange={(e) =>
                      onUpdateExportSettings({ audioMixVolume: Number(e.target.value) })
                    }
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                </label>
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(exportSettings.audioDucking)}
                      onChange={(e) => onUpdateExportSettings({ audioDucking: e.target.checked })}
                      className="accent-emerald-500"
                    />
                    <span>Auto-Ducking (Bajar música al hablar)</span>
                  </label>
                </div>
                <button
                  type="button"
                  disabled={bpmBusy}
                  onClick={() => void handleAnalyzeBpm()}
                  className="w-full h-7 rounded bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[10px] font-semibold text-emerald-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {bpmBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Music className="w-3 h-3" />}
                  <span>
                    {bpmBusy
                      ? 'Detectando ritmo BPM...'
                      : detectedBpm
                        ? `Ritmo: ${detectedBpm} BPM · Marcadores añadidos`
                        : 'Detectar BPM y marcar golpes en Timeline'}
                  </span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-y-1.5 gap-x-2 text-[11px] text-zinc-300 pt-0.5">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportSettings.watermark}
                  onChange={(e) => onUpdateExportSettings({ watermark: e.target.checked })}
                  className="accent-violet-500"
                />
                <span>Marca RIFFAN</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportSettings.loudnorm}
                  onChange={(e) => onUpdateExportSettings({ loudnorm: e.target.checked })}
                  className="accent-violet-500"
                />
                <span>Loudnorm Broadcast</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer col-span-2">
                <input
                  type="checkbox"
                  checked={Boolean(exportSettings.smartCopy)}
                  onChange={(e) => onUpdateExportSettings({ smartCopy: e.target.checked })}
                  className="accent-cyan-500"
                />
                <span>Smart Copy Sin Pérdida (10x rápido si no hay filtros)</span>
              </label>
            </div>

            {hasMissingClips && (
              <div className="p-2.5 rounded-lg bg-amber-950/40 border border-amber-500/40 text-[11px] text-amber-100">
                Uno o más clips ya no existen en la Biblioteca (posible reinicio del servidor). Elimínalos antes de exportar.
              </div>
            )}

            <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 px-1">
              <span>Peso estimado: ~{estMb} MB</span>
              <span className="text-emerald-300">Auto-Backup Drive ON</span>
            </div>

            <div className="grid grid-cols-1 gap-1.5">
              {renderBusy && (
                <div className="p-2.5 rounded-lg bg-[#11131C] border border-violet-500/35 space-y-1.5">
                  <div className="flex items-start justify-between gap-2 text-[11px] font-mono text-zinc-200">
                    <span className="leading-snug break-words min-w-0">
                      {renderProgress?.message || 'Renderizando vídeo MP4...'}
                    </span>
                    <span className="shrink-0 text-violet-300 font-bold tabular-nums">
                      {renderProgress?.pct ?? 5}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded bg-white/[0.08] overflow-hidden">
                    <div
                      style={{ width: `${Math.max(4, Math.min(100, renderProgress?.pct ?? 5))}%` }}
                      className="h-full bg-violet-500 transition-all duration-300"
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={renderBusy || clipsCount === 0 || hasMissingClips}
                onClick={() => void onRenderMaster()}
                className="w-full h-10 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-bold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {renderBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>
                  {renderBusy
                    ? `Renderizando (${renderProgress?.pct ?? 5}%)...`
                    : 'Exportar MP4 y Guardar en Drive'}
                </span>
              </button>

              {onExportSelectedClipGif && (
                <button
                  type="button"
                  disabled={gifExportBusy || !selectedClip}
                  onClick={async () => {
                    const res = await onExportSelectedClipGif();
                    if (res) setLastGif(res);
                  }}
                  className="w-full h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-40 border border-white/[0.1] text-[11px] font-semibold text-zinc-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {gifExportBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  )}
                  <span>
                    {gifExportBusy ? 'Creando GIF 2-Pass...' : 'Exportar Clip Seleccionado a GIF → Drive'}
                  </span>
                </button>
              )}
            </div>

            {lastGif && (
              <div className="p-2 rounded-lg bg-amber-950/30 border border-amber-500/35 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-amber-100 truncate">
                    GIF listo y enviado a Drive
                  </p>
                  <p className="text-[10px] font-mono text-amber-300/80">
                    {formatBytesCompact(lastGif.sizeBytes)}
                  </p>
                </div>
                <a
                  href={lastGif.gifUrl}
                  download={lastGif.fileName}
                  className="h-7 px-2.5 rounded bg-amber-600 hover:bg-amber-500 text-[11px] font-semibold text-white inline-flex items-center gap-1 shrink-0"
                >
                  <Download className="w-3 h-3" />
                  <span>GIF</span>
                </a>
              </div>
            )}

            {lastExportedAsset && (
              <div className="p-2.5 rounded-lg bg-emerald-950/35 border border-emerald-500/35 space-y-2">
                <div>
                  <p className="text-xs font-semibold text-emerald-100 truncate">
                    {lastExportedAsset.title}
                  </p>
                  <p className="text-[10px] font-mono tabular-nums text-emerald-300/80">
                    {formatTimecode(lastExportedAsset.durationSec, false)} ·{' '}
                    {lastExportedAsset.resolutionLabel} ·{' '}
                    {formatBytesCompact(lastExportedAsset.sizeBytes)}
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <a
                    href={buildAssetUrl(lastExportedAsset.id, 'video', true)}
                    download={lastExportedAsset.fileName}
                    className="h-7 rounded bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold text-white inline-flex items-center justify-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    <span>MP4</span>
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      await onPublishShareLink(lastExportedAsset);
                      setCopiedShare(true);
                      window.setTimeout(() => setCopiedShare(false), 2200);
                    }}
                    className="h-7 rounded bg-white/[0.1] hover:bg-white/[0.18] text-[11px] font-medium text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {copiedShare ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
                    <span>{copiedShare ? 'Copiado' : 'Enlace'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onUploadAssetToDrive(lastExportedAsset)}
                    className="h-7 rounded bg-sky-600/35 hover:bg-sky-600/55 border border-sky-400/40 text-[11px] font-medium text-sky-100 inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <CloudUpload className="w-3 h-3" />
                    <span>Drive</span>
                  </button>
                </div>
                {publishedShareUrl && (
                  <p className="text-[10px] font-mono text-emerald-200 truncate">
                    {publishedShareUrl}
                  </p>
                )}
              </div>
            )}

            {/* Google Drive Obligatorio + Cuota + Proyectos JSON + Telegram Mirror */}
            <div className="p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-sky-400" />
                  <span>Google Drive Obligatorio 24/7</span>
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                    serverSyncStatus?.mode === 'permanent_refresh_token'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : serverSyncStatus?.mode === 'live_session'
                        ? 'bg-sky-500/20 text-sky-300'
                        : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {serverSyncStatus?.mode === 'permanent_refresh_token'
                    ? 'Permanente'
                    : serverSyncStatus?.mode === 'live_session'
                      ? 'Sincronizado'
                      : `${serverSyncStatus?.pendingOutboxCount || 0} en cola`}
                </span>
              </div>

              {/* Live Drive Quota Meter */}
              {driveQuota && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                    <span>
                      Espacio Drive: {formatBytesCompact(driveQuota.usedBytes)} /{' '}
                      {formatBytesCompact(driveQuota.limitBytes)}
                    </span>
                    <span className={driveQuota.nearLimit ? 'text-amber-300 font-bold' : 'text-emerald-300'}>
                      {driveQuota.usedPct}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded bg-white/[0.08] overflow-hidden">
                    <div
                      style={{ width: `${Math.max(3, driveQuota.usedPct)}%` }}
                      className={`h-full transition-all ${
                        driveQuota.nearLimit ? 'bg-amber-400' : 'bg-sky-400'
                      }`}
                    />
                  </div>
                  {driveQuota.telegramMirrorEnabled && (
                    <p className="text-[9px] text-emerald-300">
                      ✓ Espejo gratis de Telegram activo (backup ilimitado adicional).
                    </p>
                  )}
                </div>
              )}

              {/* Cloud Project Save/Load */}
              {(onSaveCloudProject || onOpenCloudProjects) && (
                <div className="grid grid-cols-2 gap-1.5">
                  {onSaveCloudProject && (
                    <button
                      type="button"
                      disabled={savingProject}
                      onClick={() => void onSaveCloudProject()}
                      className="h-7.5 rounded bg-sky-600/25 hover:bg-sky-600/40 border border-sky-400/35 text-[10px] font-semibold text-sky-100 inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {savingProject ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Save className="w-3 h-3" />
                      )}
                      <span>Guardar Proyecto</span>
                    </button>
                  )}
                  {onOpenCloudProjects && (
                    <button
                      type="button"
                      onClick={onOpenCloudProjects}
                      className="h-7.5 rounded bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[10px] font-semibold text-zinc-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3 h-3" />
                      <span>Abrir de Drive</span>
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={syncingOutbox}
                onClick={async () => {
                  if (!isDriveConnected && serverSyncStatus?.mode === 'queued_offline') {
                    const ok = await connectDrive();
                    if (!ok) return;
                  }
                  await flushServerOutbox();
                  await onRefreshDriveQuota?.();
                }}
                className="w-full h-8 rounded bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.1] text-[11px] font-semibold text-zinc-100 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {syncingOutbox ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5" />
                )}
                <span>
                  {isDriveConnected || serverSyncStatus?.mode !== 'queued_offline'
                    ? `Sincronizar cola (${serverSyncStatus?.pendingOutboxCount || 0})`
                    : 'Conectar y sincronizar servidor'}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* WaveSurfer.js Waveform/Regions + Mediabunny Client-Side WebCodecs Toolkit */}
        <div className="space-y-3 pt-2 border-t border-white/[0.08]">
          <WaveSurferTimelinePanel
            mediaUrl={
              selectedClip?.sourceId
                ? buildAssetUrl(selectedClip.sourceId, 'video')
                : lastExportedAsset?.id
                  ? buildAssetUrl(lastExportedAsset.id, 'video')
                  : audioAssets[0]?.id
                    ? buildAssetUrl(audioAssets[0].id, 'video')
                    : null
            }
            mediaLabel={selectedClip?.label || lastExportedAsset?.title || audioAssets[0]?.title}
            onRegionChange={setWaveRegion}
          />
          <MediabunnyClientTools suggestedRange={waveRegion} />
          <CapAndCinemaStudioPanel
            onSendRecordingToStudio={onUploadVoiceRecording}
            onApplyCinemaAspectRatio={(ratio) => onUpdateExportSettings({ aspectRatio: ratio })}
            onEnableKenBurns={() => {
              if (selectedClip) onUpdateSelectedClip({ kenBurns: true });
            }}
          />
          <VivoraAndVideo3DPanel />
          <VoiceDictationRagSeoPanel
            defaultTopic={selectedClip?.label || recapTitle || `${homeTeam} vs ${awayTeam}`}
            onApplySubtitleToClip={
              selectedClip
                ? (text) => onUpdateSelectedClip({ subtitleText: text })
                : undefined
            }
            onSynthesizeScript={onSynthesizeAiVoiceover}
          />
        </div>
      </div>
    </aside>
  );
};
