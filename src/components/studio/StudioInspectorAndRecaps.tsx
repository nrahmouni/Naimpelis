import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  CloudUpload,
  Download,
  Film,
  Link2,
  Loader2,
  RotateCcw,
  Share2,
  Sliders,
  Sparkles,
  Square,
  Trophy,
  Wand2,
} from 'lucide-react';
import {
  buildMp4DownloadUrl,
  useDriveStore,
  type MovieRecapFailedStage,
  type MovieRecapJobClient,
} from '../../store/useDriveStore';
import {
  formatBytesCompact,
  formatTimecode,
  type AiDirectorPlan,
  type MonitorLiveSource,
  type StudioAiDirectorCategory,
  type StudioAiDirectorTone,
  type StudioAsset,
  type StudioColorGrade,
  type StudioExportSettings,
  type TimelineClipItem,
  type VodRecapSeed,
} from './studioTypes';

export type InspectorTab = 'clip' | 'director' | 'recaps' | 'export';

interface StudioInspectorAndRecapsProps {
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  selectedClip: TimelineClipItem | null;
  clipsCount: number;
  onUpdateSelectedClip: (patch: Partial<TimelineClipItem>) => void;
  onApplyGradeToAllClips: (grade: StudioColorGrade) => void;

  // AI Director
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
  lastExportedAsset: StudioAsset | null;
  onRenderMaster: () => Promise<void>;
  buildAssetUrl: (assetId: string, kind: 'video' | 'poster', download?: boolean) => string;
  onPublishShareLink: (asset: StudioAsset) => Promise<void>;
  onUploadAssetToDrive: (asset: StudioAsset) => Promise<void>;
  publishedShareUrl: string | null;
  hasMissingClips?: boolean;
}

export const StudioInspectorAndRecaps: React.FC<StudioInspectorAndRecapsProps> = ({
  activeTab,
  onChangeTab,
  selectedClip,
  clipsCount,
  onUpdateSelectedClip,
  onApplyGradeToAllClips,
  aiPlan,
  aiLoading,
  aiSeedTitle,
  onGenerateAiDirector,
  onApplyAiPlanToTimeline,
  onSynthesizeAiVoiceover,
  aiVoiceoverBusy = false,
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
  lastExportedAsset,
  onRenderMaster,
  buildAssetUrl,
  onPublishShareLink,
  onUploadAssetToDrive,
  publishedShareUrl,
  hasMissingClips = false,
}) => {
  const serverSyncStatus = useDriveStore((s) => s.serverSyncStatus);
  const syncingOutbox = useDriveStore((s) => s.syncingOutbox);
  const isDriveConnected = useDriveStore((s) => s.isConnected);
  const connectDrive = useDriveStore((s) => s.connectDrive);
  const flushServerOutbox = useDriveStore((s) => s.flushServerOutbox);
  const refreshServerSyncStatus = useDriveStore((s) => s.refreshServerSyncStatus);

  React.useEffect(() => {
    void refreshServerSyncStatus();
  }, [refreshServerSyncStatus]);
  // AI Director local state
  const [aiCategory, setAiCategory] = useState<StudioAiDirectorCategory>('custom_video');
  const [aiTone, setAiTone] = useState<StudioAiDirectorTone>('epic');
  const [aiDuration, setAiDuration] = useState(60);
  const [aiPrompt, setAiPrompt] = useState('');
  const [preserveManualText, setPreserveManualText] = useState(true);

  // Movie/Series recap form state
  const [recapTitle, setRecapTitle] = useState(vodRecapSeed?.title || '');
  const [recapDurationMin, setRecapDurationMin] = useState<3 | 4 | 5 | 6 | 10>(4);
  const [recapLayout, setRecapLayout] = useState<'2_parts' | '3_parts' | '4_parts' | '5_parts'>('3_parts');
  const [recapAspect, setRecapAspect] = useState<'16:9' | '9:16'>('16:9');
  const [recapSpeed, setRecapSpeed] = useState<'turbo' | 'hd'>('turbo');
  const [recapSpoilerFree, setRecapSpoilerFree] = useState(true);
  const [recapNarration, setRecapNarration] = useState(true);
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
        narrationEnabled: recapNarration,
      });
    } finally {
      setRecapSubmitting(false);
    }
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
              { id: 'director', label: 'Director IA', Icon: Wand2 },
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
        {activeTab === 'clip' && (
          <>
            {!selectedClip ? (
              <div className="p-4 rounded-lg bg-[#090A0F] border border-white/[0.07] text-xs text-zinc-400">
                Selecciona un clip en la línea de tiempo V1 para ajustar velocidad, colorimetría, rótulos, subtítulos y volumen.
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

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-zinc-400">Gradación de Color</span>
                    <button
                      type="button"
                      onClick={() => onApplyGradeToAllClips(selectedClip.colorGrade)}
                      className="text-[10px] text-violet-300 hover:text-violet-200 cursor-pointer"
                    >
                      Aplicar a todos
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['natural', 'Natural'],
                        ['cinema', 'Cine / Film'],
                        ['vivid_sport', 'Deporte Vivo'],
                        ['noir', 'Blanco y Negro'],
                      ] as const
                    ).map(([grade, label]) => (
                      <button
                        key={grade}
                        type="button"
                        onClick={() => onUpdateSelectedClip({ colorGrade: grade })}
                        className={`h-8 px-2.5 rounded-md text-xs font-medium text-left cursor-pointer border ${
                          selectedClip.colorGrade === grade
                            ? 'bg-violet-600/25 border-violet-400 text-white'
                            : 'bg-[#090A0F] border-white/[0.08] text-zinc-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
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
                    placeholder="Frase o narración incrustada en pantalla..."
                    className="w-full p-2 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white placeholder:text-zinc-600 outline-none focus:border-violet-500/60 resize-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="flex justify-between text-[11px] text-zinc-400">
                    <span>Volumen del Clip</span>
                    <span className="font-mono tabular-nums">{Math.round(selectedClip.volume * 100)}%</span>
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
              </div>
            )}
          </>
        )}

        {activeTab === 'director' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Formato IA</span>
                <select
                  value={aiCategory}
                  onChange={(e) => setAiCategory(e.target.value as StudioAiDirectorCategory)}
                  className="w-full h-8 px-2 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white outline-none"
                >
                  <option value="custom_video">Vídeo Libre / Todo</option>
                  <option value="movie_recap">Resumen Película</option>
                  <option value="series_recap">Resumen Serie</option>
                  <option value="football_highlights">Goles y Partido</option>
                  <option value="viral_reel">Reel / TikTok / Short</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Tono</span>
                <select
                  value={aiTone}
                  onChange={(e) => setAiTone(e.target.value as StudioAiDirectorTone)}
                  className="w-full h-8 px-2 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white outline-none"
                >
                  <option value="epic">Épico / Cine</option>
                  <option value="fast_reel">Ritmo Viral Rápido</option>
                  <option value="analytical">Análisis Táctico</option>
                  <option value="entertaining">Entretenido</option>
                  <option value="documentary">Documental</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="flex justify-between text-[11px] text-zinc-400">
                <span>Duración Objetivo</span>
                <span className="font-mono tabular-nums">{aiDuration}s</span>
              </span>
              <input
                type="range"
                min={15}
                max={300}
                step={15}
                value={aiDuration}
                onChange={(e) => setAiDuration(Number(e.target.value))}
                className="w-full accent-violet-500 cursor-pointer"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-400">
                Describe exactamente qué vídeo quieres crear
              </span>
              <textarea
                rows={4}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder={
                  aiSeedTitle
                    ? `Ej: Hazme un montaje brutal de "${aiSeedTitle}" con gancho de 3 segundos, rótulos de momentos clave y cierre épico...`
                    : 'Ej: Montaje vertical con los 3 goles de ayer, ritmo rápido, subtítulos grandes y título de portada...'
                }
                className="w-full p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/60 resize-none"
              />
            </label>

            <button
              type="button"
              disabled={aiLoading || aiPrompt.trim().length < 3}
              onClick={() =>
                void onGenerateAiDirector({
                  prompt: aiPrompt,
                  category: aiCategory,
                  tone: aiTone,
                  targetDurationSec: aiDuration,
                })
              }
              className="w-full h-9 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              <span>{aiLoading ? 'Generando guion técnico...' : 'Generar Guion y Montaje IA'}</span>
            </button>

            {aiPlan && (
              <div className="p-2.5 rounded-lg bg-[#090A0F] border border-violet-500/35 space-y-2.5">
                <div className="space-y-1">
                  <p className="text-xs font-bold text-white">{aiPlan.projectTitle}</p>
                  <p className="text-[11px] text-violet-300">Gancho: {aiPlan.hookLine}</p>
                </div>

                {clipsCount > 0 && (
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preserveManualText}
                        onChange={(e) => setPreserveManualText(e.target.checked)}
                        className="accent-violet-500"
                      />
                      <span>Conservar rótulos/subtítulos manuales existentes</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => onApplyAiPlanToTimeline(aiPlan, { preserveManualText })}
                      className="w-full h-8 rounded-md bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
                    >
                      Aplicar Rótulos, Color y Ritmo a Timeline ({clipsCount})
                    </button>
                  </div>
                )}

                {onSynthesizeAiVoiceover &&
                  aiPlan.scenes.some((s) => Boolean(s.voiceoverScript?.trim())) && (
                    <button
                      type="button"
                      disabled={aiVoiceoverBusy}
                      onClick={() => {
                        const script = aiPlan.scenes
                          .map((s) => s.voiceoverScript?.trim())
                          .filter(Boolean)
                          .join('. ');
                        if (script) {
                          void onSynthesizeAiVoiceover(script, aiPlan.projectTitle);
                        }
                      }}
                      className="w-full h-8 rounded-md bg-violet-600/25 hover:bg-violet-600/40 border border-violet-500/35 disabled:opacity-45 text-xs font-semibold text-violet-100 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {aiVoiceoverBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>
                        {aiVoiceoverBusy ? 'Sintetizando voz IA...' : '+ Sintetizar Locución IA (A1)'}
                      </span>
                    </button>
                  )}

                <div className="space-y-1.5 max-h-64 overflow-y-auto custom-scrollbar">
                  {aiPlan.scenes.map((sc) => (
                    <div
                      key={sc.order}
                      className="p-2 rounded bg-[#11131C] border border-white/[0.06] space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-white">
                          #{sc.order} {sc.label}
                        </span>
                        <span className="font-mono text-zinc-400">
                          {sc.durationSec}s · {sc.suggestedSpeed}x
                        </span>
                      </div>
                      <p className="text-[10px] text-amber-200">{sc.overlayTitle}</p>
                      <p className="text-[11px] text-zinc-300">{sc.subtitleLine}</p>
                      <p className="text-[10px] text-zinc-500">Locución: {sc.voiceoverScript}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'recaps' && (
          <div className="space-y-4">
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
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recapNarration}
                    onChange={(e) => setRecapNarration(e.target.checked)}
                    className="accent-violet-500"
                  />
                  <span>Voz Narradora IA</span>
                </label>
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
                          {typeof activeMovieRecapJob.failureHttpStatus === 'number' &&
                            activeMovieRecapJob.failureHttpStatus > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 text-[10px] font-mono">
                                HTTP {activeMovieRecapJob.failureHttpStatus}
                              </span>
                            )}
                          {typeof activeMovieRecapJob.failureFfmpegCode === 'number' && (
                            <span className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-200 text-[10px] font-mono">
                              FFmpeg #{activeMovieRecapJob.failureFfmpegCode}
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

        {activeTab === 'export' && (
          <div className="space-y-3">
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
                  <option value="letterbox">Ajustar sin recortar</option>
                  <option value="smart_pan">Seguimiento Inteligente</option>
                  <option value="fill">Llenar Pantalla</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Transición</span>
                <select
                  value={exportSettings.transition}
                  onChange={(e) =>
                    onUpdateExportSettings({
                      transition: e.target.value as StudioExportSettings['transition'],
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white outline-none"
                >
                  <option value="cut">Corte Directo</option>
                  <option value="fade">Fundido Cruzado</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-400">Pista de Audio / Música (A1)</span>
              <select
                value={exportSettings.audioTrackAssetId}
                onChange={(e) => onUpdateExportSettings({ audioTrackAssetId: e.target.value })}
                className="w-full h-8 px-2 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-white outline-none"
              >
                <option value="">Sin música de fondo</option>
                {audioAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title} ({formatTimecode(a.durationSec, false)})
                  </option>
                ))}
              </select>
            </label>

            {exportSettings.audioTrackAssetId && (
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
            )}

            <div className="flex items-center justify-between text-xs text-zinc-300 pt-1">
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
            </div>

            {hasMissingClips && (
              <div className="p-2.5 rounded-lg bg-amber-950/40 border border-amber-500/40 text-[11px] text-amber-100">
                Uno o más clips ya no existen en la Biblioteca (posible reinicio del servidor). Elimínalos antes de exportar.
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
                {renderBusy ? 'Renderizando Master FFmpeg...' : 'Renderizar y Exportar MP4'}
              </span>
            </button>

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

            <div className="p-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-zinc-200">
                  Google Drive Servidor 24/7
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
              <p className="text-[10px] text-zinc-400 leading-relaxed">
                {serverSyncStatus?.mode === 'permanent_refresh_token'
                  ? 'El servidor sube automáticamente goles, resúmenes y exportaciones aunque no abras la app.'
                  : serverSyncStatus?.mode === 'live_session'
                    ? 'Sesión activa en servidor: las capturas y exportaciones se sincronizan en segundo plano.'
                    : 'Conecta Drive para enviar tu sesión al servidor y vaciar la cola pendiente automáticamente.'}
              </p>
              <button
                type="button"
                disabled={syncingOutbox}
                onClick={async () => {
                  if (!isDriveConnected && serverSyncStatus?.mode === 'queued_offline') {
                    const ok = await connectDrive();
                    if (!ok) return;
                  }
                  await flushServerOutbox();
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
      </div>
    </aside>
  );
};
