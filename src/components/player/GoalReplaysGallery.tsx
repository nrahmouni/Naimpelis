import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clapperboard,
  CloudUpload,
  Download,
  Film,
  Link,
  Loader2,
  MessageCircle,
  Play,
  Radio,
  RotateCcw,
  RotateCw,
  Scissors,
  Send,
  X,
} from 'lucide-react';
import type { AppLanguage, FootballMatchTimelineEvent } from '../../types';
import {
  fetchClipTimelinePreview,
  shareClipToSocial,
  type ClipAspectRatio,
  type ClipCropMode,
  type GeneratedClipResult,
} from '../../utils/instantClipRecorder';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { useSportsAntiSpoiler } from '../../utils/sportsAntiSpoiler';
import {
  acquireSingleHardwareDecoder,
  classifyHttpOrMediaFailure,
  normalizeAndValidateVideoSource,
  releaseHtmlVideoElement,
  type VideoModuleState,
} from '../../utils/videoPlaybackStateMachine';

export interface GoalReplayItem {
  id: string;
  title: string;
  minuteLabel: string;
  scoreLabel: string;
  createdAt: number;
  clip: GeneratedClipResult;
  source: 'auto_goal' | 'manual_goal' | 'server_auto';
  isDisallowedVar?: boolean;
  captureCenterMs?: number;
}

export interface ActiveGoalSyncStatus {
  goalKey: string;
  minuteLabel: string;
  scorerLabel?: string;
  homeScore?: string;
  awayScore?: string;
  statusLabel?: string;
  stage: 'audio_sync' | 'rendering' | 'saved' | 'var_cancelled';
  timestamp: number;
}

interface GoalReplaysGalleryProps {
  lang: AppLanguage;
  matchTitle: string;
  homeScore?: string;
  awayScore?: string;
  statusLabel?: string;
  replays: GoalReplayItem[];
  officialGoalEvents?: FootballMatchTimelineEvent[];
  isCapturingGoal: boolean;
  shiftingReplayId?: string | null;
  canFineTrim?: boolean;
  isBackgroundMonitoredMatch?: boolean;
  preferredAspect: ClipAspectRatio;
  cropMode?: ClipCropMode;
  trimmingReplayId?: string | null;
  isCompilingHighlights?: boolean;
  bufferedSeconds: number;
  activeGoalSync?: ActiveGoalSyncStatus | null;
  onCaptureGoalReplay: (hint?: { minuteLabel?: string; scorerLabel?: string }) => void;
  onChangeAspectRatio?: (aspect: ClipAspectRatio) => void;
  onChangeCropMode?: (mode: ClipCropMode) => void;
  onShiftReplay?: (id: string, deltaSec: number) => void;
  onTrimReplay?: (id: string, startSec: number, endSec: number) => Promise<void>;
  onCompileHighlights?: () => Promise<void>;
  onDeleteReplay?: (id: string) => void;
  onSaveToDrive?: (item: GoalReplayItem) => Promise<void>;
}

export const GoalReplaysGallery: React.FC<GoalReplaysGalleryProps> = ({
  lang,
  matchTitle,
  homeScore,
  awayScore,
  statusLabel,
  replays,
  officialGoalEvents = [],
  isCapturingGoal,
  shiftingReplayId = null,
  canFineTrim = false,
  isBackgroundMonitoredMatch = false,
  preferredAspect,
  cropMode = 'letterbox',
  trimmingReplayId = null,
  isCompilingHighlights = false,
  bufferedSeconds,
  activeGoalSync = null,
  onCaptureGoalReplay,
  onChangeAspectRatio,
  onChangeCropMode,
  onShiftReplay,
  onTrimReplay,
  onCompileHighlights,
  onDeleteReplay,
  onSaveToDrive,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [actionHint, setActionHint] = useState<string | null>(null);
  const [timelineData, setTimelineData] = useState<{
    thumbnails: string[];
    audioPeaks: number[];
    peakSec: number | null;
    durationSec: number;
  } | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineError, setTimelineError] = useState(false);
  const [trimStartSec, setTrimStartSec] = useState(0);
  const [trimEndSec, setTrimEndSec] = useState(28);
  const [previewAttemptNonce, setPreviewAttemptNonce] = useState(0);
  const [previewVideoState, setPreviewVideoState] = useState<VideoModuleState>({ status: 'idle' });
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const [antiSpoilerEnabled] = useSportsAntiSpoiler();

  const visibleGoalSync =
    activeGoalSync &&
    (!antiSpoilerEnabled || activeGoalSync.stage === 'var_cancelled')
      ? activeGoalSync
      : null;

  const activePreview = replays.find((r) => r.id === previewId) || null;
  const validatedPreviewSource = activePreview
    ? normalizeAndValidateVideoSource(activePreview.clip.blobUrl, 'direct')
    : null;
  const totalItemsCount = replays.length;
  const validGoalsCount = replays.filter((r) => !r.isDisallowedVar).length;

  const previewProbeAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const videoEl = previewVideoRef.current;
    previewProbeAbortRef.current?.abort();
    previewProbeAbortRef.current = null;
    if (!activePreview) {
      setPreviewVideoState({ status: 'idle' });
      return () => {
        if (videoEl) releaseHtmlVideoElement(videoEl);
      };
    }

    const validation = normalizeAndValidateVideoSource(activePreview.clip.blobUrl, 'direct');
    if (!validation.valid) {
      setPreviewVideoState({
        status: 'error',
        kind: 'codec_unsupported',
        message: 'La fuente del clip de gol no es válida o está dañada.',
        retryable: true,
      });
      return () => {
        if (videoEl) releaseHtmlVideoElement(videoEl);
      };
    }

    const releaseDecoderSlot = acquireSingleHardwareDecoder('goal-replay-preview', () => {
      if (previewVideoRef.current) releaseHtmlVideoElement(previewVideoRef.current);
    });
    setPreviewVideoState({
      status: 'loading',
      label: 'Cargando repetición MP4...',
    });

    return () => {
      previewProbeAbortRef.current?.abort();
      previewProbeAbortRef.current = null;
      releaseDecoderSlot();
      if (videoEl) releaseHtmlVideoElement(videoEl);
    };
  }, [activePreview?.id, activePreview?.clip.blobUrl, previewAttemptNonce]);

  useEffect(() => {
    if (!activePreview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setPreviewId(null);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (replays.length <= 1) return;
        const idx = replays.findIndex((r) => r.id === activePreview.id);
        if (idx === -1) return;
        e.preventDefault();
        const nextIdx =
          e.key === 'ArrowRight'
            ? (idx + 1) % replays.length
            : (idx - 1 + replays.length) % replays.length;
        setPreviewId(replays[nextIdx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePreview, replays]);

  useEffect(() => {
    if (!activePreview) {
      setTimelineData(null);
      setTimelineError(false);
      return;
    }
    const baseDuration = Math.max(4, activePreview.clip.durationSec || 28);
    setTrimStartSec(0);
    setTrimEndSec(baseDuration);

    const hasSource = Boolean(activePreview.clip.sharedId || (activePreview.clip.blob && activePreview.clip.blob.size > 1024));
    if (!hasSource || !onTrimReplay) {
      setTimelineData(null);
      setTimelineError(false);
      return;
    }

    const ctrl = new AbortController();
    setTimelineLoading(true);
    setTimelineError(false);
    void fetchClipTimelinePreview({
      clipId: activePreview.clip.sharedId,
      blob: activePreview.clip.sharedId ? undefined : activePreview.clip.blob,
      signal: ctrl.signal,
    })
      .then((res) => {
        if (ctrl.signal.aborted || !res) return;
        setTimelineData(res);
        setTrimStartSec(0);
        setTrimEndSec(Math.max(4, Number(res.durationSec.toFixed(1))));
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          setTimelineError(true);
        }
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setTimelineLoading(false);
      });

    return () => ctrl.abort();
  }, [activePreview?.id, activePreview?.clip.durationSec, activePreview?.clip.sharedId]);

  const handleShare = async (
    replay: GoalReplayItem,
    platform?: 'whatsapp' | 'telegram' | 'native'
  ) => {
    triggerHaptic('medium');
    const result = await shareClipToSocial({
      clip: replay.clip,
      title: `${matchTitle} · ${replay.title}`,
      targetUrl: typeof window !== 'undefined' ? window.location.href : undefined,
      platform,
    });
    if (result.method === 'download_and_link') {
      setActionHint(
        platform === 'whatsapp'
          ? 'MP4 descargado con logo RiffanTV. Adjúntalo en WhatsApp.'
          : 'MP4 descargado con logo RiffanTV. Adjúntalo en Telegram.'
      );
      setTimeout(() => setActionHint(null), 4000);
    } else if (result.method === 'download') {
      setActionHint(`Guardado: ${replay.clip.fileName}`);
      setTimeout(() => setActionHint(null), 3500);
    }
  };

  const handleCopyGoalLink = (item: GoalReplayItem) => {
    triggerHaptic('light');
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://tvriffan.ai.studio';
    const targetId = item.clip.sharedId || item.id;
    const link = `${origin}/gol/${encodeURIComponent(targetId)}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(link);
    }
    setActionHint(`Enlace del gol copiado: ${link}`);
    setTimeout(() => setActionHint(null), 3500);
  };

  return (
    <div className="w-full max-w-6xl mx-auto mt-2 px-2.5 sm:px-3">
      <div className="rounded-2xl bg-[#000000] border border-white/[0.1] overflow-hidden">
        {/* Compact Header Strip */}
        <div
          className={`px-3 py-2 flex items-center justify-between gap-2 ${
            expanded ? 'border-b border-white/[0.06]' : ''
          }`}
        >
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="min-h-9 flex-1 flex items-center gap-2 min-w-0 text-left cursor-pointer"
          >
            <img
              src="/logo-mark.png"
              alt="RiffanTV"
              className="w-5 h-5 rounded-md border border-white/15 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-white truncate">
                <span>
                  {pickLang(lang, {
                    es: 'Galería de Goles',
                    ca: 'Galeria de Gols',
                    en: 'Goal Replays',
                  })}
                </span>
                <span className="font-mono text-[11px] text-[#A78BFA] tabular-nums">
                  ({totalItemsCount})
                </span>
                {visibleGoalSync && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black inline-flex items-center gap-1.5 shrink-0 transition-all ${
                      visibleGoalSync.stage === 'var_cancelled'
                        ? 'bg-amber-500/20 border border-amber-400/50 text-amber-300'
                        : visibleGoalSync.stage === 'saved'
                        ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                        : visibleGoalSync.stage === 'rendering'
                        ? 'bg-[#9146FF]/20 border border-[#9146FF]/50 text-[#C4B5FD]'
                        : 'bg-emerald-500/25 border border-emerald-400/60 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                    }`}
                  >
                    {visibleGoalSync.stage === 'audio_sync' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                    )}
                    {visibleGoalSync.stage === 'rendering' && (
                      <Loader2 className="w-3 h-3 animate-spin text-[#A78BFA]" />
                    )}
                    {visibleGoalSync.stage === 'saved' && (
                      <Check className="w-3 h-3 text-emerald-400" />
                    )}
                    {visibleGoalSync.stage === 'var_cancelled' && (
                      <AlertTriangle className="w-3 h-3 text-amber-400" />
                    )}
                    <span>
                      {visibleGoalSync.stage === 'var_cancelled'
                        ? 'VAR Anulado'
                        : visibleGoalSync.stage === 'saved'
                        ? '✓ ¡Gol guardado!'
                        : visibleGoalSync.stage === 'rendering'
                        ? 'Guardando MP4...'
                        : '⚽ ¡GOL! Sincronizando...'}
                    </span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-400 truncate tabular-nums">
                {matchTitle}
                {!antiSpoilerEnabled && homeScore !== undefined && awayScore !== undefined
                  ? ` · ${homeScore}-${awayScore}`
                  : ''}
                {!antiSpoilerEnabled && statusLabel ? ` · ${statusLabel}` : ''}
                {` · ${preferredAspect}`}
              </p>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400 bg-emerald-950/40 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              {isBackgroundMonitoredMatch ? 'DVR 24/7 FCB · RMA' : 'Captura manual'}
            </span>

            <button
              type="button"
              disabled={isCapturingGoal}
              onClick={() => {
                triggerHaptic('medium');
                onCaptureGoalReplay();
              }}
              className="h-9 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-55 border border-emerald-400/45 text-emerald-300 text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
            >
              {isCapturingGoal ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Scissors className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {isCapturingGoal
                  ? pickLang(lang, { es: 'Creando MP4...', ca: 'Creant MP4...', en: 'Rendering...' })
                  : bufferedSeconds >= 5
                  ? pickLang(lang, {
                      es: 'Capturar gol (-30s)',
                      ca: 'Capturar gol (-30s)',
                      en: 'Capture goal (-30s)',
                    })
                  : pickLang(lang, {
                      es: 'Capturar gol',
                      ca: 'Capturar gol',
                      en: 'Capture goal',
                    })}
              </span>
            </button>
          </div>
        </div>

        {expanded && (
          <div className="p-2.5 sm:p-3 space-y-2.5 bg-[#000000]">
            {/* Format + Smart Crop Selector & Highlights Compiler */}
            {(onChangeAspectRatio || onChangeCropMode || (onCompileHighlights && validGoalsCount >= 2)) && (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-white/[0.06]">
                <div className="flex flex-wrap items-center gap-1.5">
                  {onChangeAspectRatio && onChangeCropMode && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          onChangeAspectRatio('16:9');
                        }}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                          preferredAspect === '16:9'
                            ? 'bg-white text-black border-white'
                            : 'bg-white/[0.05] text-zinc-300 border-white/[0.08] hover:bg-white/[0.1]'
                        }`}
                      >
                        16:9 TV
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          onChangeAspectRatio('9:16');
                          onChangeCropMode('letterbox');
                        }}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                          preferredAspect === '9:16' && cropMode === 'letterbox'
                            ? 'bg-white text-black border-white'
                            : 'bg-white/[0.05] text-zinc-300 border-white/[0.08] hover:bg-white/[0.1]'
                        }`}
                      >
                        9:16 Completo
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          onChangeAspectRatio('9:16');
                          onChangeCropMode('smart_pan');
                        }}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                          preferredAspect === '9:16' && cropMode === 'smart_pan'
                            ? 'bg-[#9146FF] text-white border-[#A78BFA]'
                            : 'bg-white/[0.05] text-zinc-300 border-white/[0.08] hover:bg-white/[0.1]'
                        }`}
                      >
                        9:16 Acción
                      </button>
                    </>
                  )}
                </div>

                {onCompileHighlights && validGoalsCount >= 2 && (
                  <button
                    type="button"
                    disabled={isCompilingHighlights}
                    onClick={() => {
                      triggerHaptic('medium');
                      void onCompileHighlights();
                    }}
                    className="h-8 px-3 rounded-lg bg-[#9146FF]/25 hover:bg-[#9146FF]/40 disabled:opacity-55 border border-[#A78BFA]/50 text-[#E9D5FF] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {isCompilingHighlights ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Clapperboard className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isCompilingHighlights
                        ? 'Compilando resumen...'
                        : `Resumen (${validGoalsCount})`}
                    </span>
                  </button>
                )}
              </div>
            )}
            {/* Live Goal Notification & Sync Status Box */}
            {visibleGoalSync && (
              <div
                className={`p-2.5 sm:p-3 rounded-xl border flex items-center justify-between gap-3 transition-all ${
                  visibleGoalSync.stage === 'var_cancelled'
                    ? 'bg-amber-950/35 border-amber-500/40 text-amber-200'
                    : visibleGoalSync.stage === 'saved'
                    ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                    : 'bg-[#000000] border-emerald-500/60 shadow-[0_0_24px_rgba(16,185,129,0.18)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      visibleGoalSync.stage === 'var_cancelled'
                        ? 'bg-amber-500/20 border border-amber-400/40 text-amber-300'
                        : visibleGoalSync.stage === 'saved'
                        ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-300'
                        : 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                    }`}
                  >
                    {visibleGoalSync.stage === 'audio_sync' ? (
                      <span className="relative flex h-4 w-4 items-center justify-center">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <Radio className="relative w-4 h-4 text-emerald-400" />
                      </span>
                    ) : visibleGoalSync.stage === 'rendering' ? (
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                    ) : visibleGoalSync.stage === 'var_cancelled' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-400" />
                    ) : (
                      <Check className="w-4 h-4 text-emerald-400" />
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-black tracking-wide text-white uppercase">
                        {visibleGoalSync.stage === 'var_cancelled'
                          ? '⚠️ VAR: Gol Anulado'
                          : visibleGoalSync.stage === 'saved'
                          ? '✓ Gol Guardado en la Galería'
                          : visibleGoalSync.scorerLabel
                          ? `⚽ ¡GOL! ${visibleGoalSync.scorerLabel}`
                          : '⚽ ¡GOL EN DIRECTO!'}
                      </span>
                      {visibleGoalSync.minuteLabel && (
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/30 text-emerald-300">
                          {visibleGoalSync.minuteLabel}
                        </span>
                      )}
                      {visibleGoalSync.homeScore && visibleGoalSync.awayScore && (
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-white">
                          {visibleGoalSync.homeScore} - {visibleGoalSync.awayScore}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-300 truncate mt-0.5">
                      {visibleGoalSync.stage === 'audio_sync'
                        ? 'Sincronizando el estruendo del público con tu retransmisión para fijar el segundo exacto. Se guardará solo sin pulsar nada.'
                        : visibleGoalSync.stage === 'rendering'
                        ? 'Generando repetición oficial MP4 con marcador y logo oficial...'
                        : visibleGoalSync.stage === 'var_cancelled'
                        ? 'El gol fue invalidado en la revisión oficial del VAR. Repetición descartada.'
                        : 'Clip MP4 listo para reproducir, descargar o compartir en WhatsApp y Telegram.'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {actionHint && (
              <div className="px-3 py-1.5 rounded-xl bg-emerald-950/50 border border-emerald-500/30 text-[11px] text-emerald-200 font-medium">
                {actionHint}
              </div>
            )}

            {/* Inline Replay Preview with ±10s Fine-Trim Controls */}
            {activePreview && (
              <div className="rounded-xl bg-[#000000] border border-white/15 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="text-xs font-bold text-white truncate">
                      {activePreview.title} · {activePreview.minuteLabel} ({activePreview.scoreLabel})
                    </span>
                    {activePreview.isDisallowedVar && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] font-bold text-amber-300 inline-flex items-center gap-1 shrink-0">
                        <AlertTriangle className="w-3 h-3" />
                        VAR Anulado
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewId(null)}
                    aria-label="Cerrar vista previa"
                    className="min-w-8 min-h-8 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="relative w-full flex justify-center bg-[#000000] rounded-lg overflow-hidden border border-white/10">
                  {validatedPreviewSource?.valid && previewVideoState.status !== 'error' && (
                    <video
                      ref={previewVideoRef}
                      key={`${activePreview.id}-${validatedPreviewSource.normalizedUrl}-${previewAttemptNonce}`}
                      src={validatedPreviewSource.normalizedUrl}
                      poster={activePreview.clip.posterUrl}
                      controls
                      autoPlay
                      loop
                      playsInline
                      onLoadStart={() =>
                        setPreviewVideoState({ status: 'loading', label: 'Cargando repetición...' })
                      }
                      onWaiting={() =>
                        setPreviewVideoState({ status: 'buffering' })
                      }
                      onStalled={() =>
                        setPreviewVideoState({ status: 'buffering' })
                      }
                      onCanPlay={() => setPreviewVideoState({ status: 'playing' })}
                      onPlaying={() => setPreviewVideoState({ status: 'playing' })}
                      onError={(e) => {
                        const mediaCode = e.currentTarget.error?.code;
                        const mediaMsg = e.currentTarget.error?.message;
                        const srcUrl = validatedPreviewSource.normalizedUrl;
                        const isCrossOrigin =
                          typeof window !== 'undefined' &&
                          /^https?:\/\//i.test(srcUrl) &&
                          !srcUrl.startsWith(window.location.origin);
                        const initial = classifyHttpOrMediaFailure({
                          mediaErrorCode: mediaCode,
                          mediaErrorMessage: mediaMsg,
                          isCrossOrigin,
                        });
                        setPreviewVideoState({
                          status: 'error',
                          kind: initial.kind,
                          message:
                            initial.kind === 'network'
                              ? 'No se pudo reproducir el clip MP4. Puede haber expirado o fallado la descarga.'
                              : initial.message,
                          retryable: initial.retryable,
                        });
                        if (/^https?:\/\//i.test(srcUrl) || srcUrl.startsWith('/')) {
                          previewProbeAbortRef.current?.abort();
                          const ctrl = new AbortController();
                          previewProbeAbortRef.current = ctrl;
                          void fetch(srcUrl, {
                            method: 'GET',
                            headers: { Range: 'bytes=0-1' },
                            signal: ctrl.signal,
                          })
                            .then((res) => {
                              if (ctrl.signal.aborted) return;
                              const refined = classifyHttpOrMediaFailure({
                                httpStatus: res.status,
                                mediaErrorCode: mediaCode,
                                mediaErrorMessage: mediaMsg,
                                isCrossOrigin,
                                acceptRangesHeader: res.headers.get('accept-ranges'),
                                isRangeRequest: true,
                              });
                              if (refined.kind !== initial.kind) {
                                setPreviewVideoState({
                                  status: 'error',
                                  kind: refined.kind,
                                  message: refined.message,
                                  retryable: refined.retryable,
                                });
                              }
                            })
                            .catch((err: unknown) => {
                              if ((err as Error)?.name === 'AbortError' || ctrl.signal.aborted) {
                                return;
                              }
                              if (isCrossOrigin) {
                                const corsClassified = classifyHttpOrMediaFailure({
                                  httpStatus: 0,
                                  isCrossOrigin: true,
                                });
                                setPreviewVideoState({
                                  status: 'error',
                                  kind: corsClassified.kind,
                                  message: corsClassified.message,
                                  retryable: corsClassified.retryable,
                                });
                              }
                            });
                        }
                      }}
                      className={`bg-[#000000] object-contain rounded-lg ${
                        activePreview.clip.aspectRatio === '9:16'
                          ? 'aspect-[9/16] max-h-[300px] w-auto'
                          : 'aspect-video w-full max-h-[260px]'
                      }`}
                    />
                  )}

                  {(previewVideoState.status === 'loading' ||
                    previewVideoState.status === 'buffering') && (
                    <div
                      role="status"
                      className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-[#000000] border border-white/20 text-[11px] font-semibold text-white inline-flex items-center gap-1.5"
                    >
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                      <span>
                        {previewVideoState.status === 'loading'
                          ? previewVideoState.label
                          : 'Almacenando búfer...'}
                      </span>
                    </div>
                  )}

                  {previewVideoState.status === 'error' && (
                    <div
                      role="alert"
                      className="w-full min-h-[180px] bg-[#000000] flex flex-col items-center justify-center gap-3 p-4 text-center"
                    >
                      <AlertTriangle className="w-6 h-6 text-amber-400" />
                      <p className="text-xs font-semibold text-white max-w-sm">
                        {previewVideoState.message}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            setPreviewAttemptNonce((n) => n + 1);
                          }}
                          className="min-h-9 px-3.5 rounded-lg bg-white text-black hover:bg-zinc-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reintentar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewId(null)}
                          className="min-h-9 px-3.5 rounded-lg bg-[#000000] border border-white/20 text-zinc-200 hover:bg-white/10 text-xs font-semibold cursor-pointer"
                        >
                          Cerrar
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Visual Filmstrip + Audio Roar Trim Timeline */}
                {onTrimReplay && (
                  <div className="pt-2 border-t border-white/[0.08] space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-zinc-300 font-semibold">
                        Recorte visual · {trimStartSec.toFixed(1)}s a {trimEndSec.toFixed(1)}s (
                        {Math.max(0, trimEndSec - trimStartSec).toFixed(1)}s)
                      </span>
                      {timelineLoading ? (
                        <span className="text-zinc-400 inline-flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" /> Analizando pista...
                        </span>
                      ) : timelineError ? (
                        <span className="text-zinc-400 font-mono">
                          Recorte por tiempo listo
                        </span>
                      ) : timelineData?.peakSec !== null && timelineData?.peakSec !== undefined ? (
                        <span className="text-emerald-400 font-mono tabular-nums">
                          Clímax audio: {timelineData.peakSec.toFixed(1)}s
                        </span>
                      ) : null}
                    </div>

                    {timelineData && timelineData.thumbnails.length > 0 && (
                      <div className="rounded-lg overflow-hidden border border-white/10 bg-black">
                        <div className="grid grid-cols-7 gap-px bg-black">
                          {timelineData.thumbnails.map((thumb, idx) => (
                            <img
                              key={idx}
                              src={thumb}
                              alt=""
                              className="w-full h-11 object-cover opacity-85"
                            />
                          ))}
                        </div>
                        {timelineData.audioPeaks.length > 0 && (
                          <div className="h-5 px-1 bg-[#080A10] flex items-end gap-[2px]">
                            {timelineData.audioPeaks.map((p, idx) => (
                              <div
                                key={idx}
                                className="flex-1 rounded-t-sm bg-emerald-400/75"
                                style={{ height: `${Math.max(12, Math.round(p * 100))}%` }}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex-1 min-w-[110px] flex items-center gap-2 text-[11px] text-zinc-400 font-mono">
                        <span>Ini</span>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(1, trimEndSec - 3)}
                          step={0.5}
                          value={trimStartSec}
                          onChange={(e) => setTrimStartSec(Number(e.target.value))}
                          className="w-full accent-emerald-400 cursor-pointer"
                        />
                      </label>
                      <label className="flex-1 min-w-[110px] flex items-center gap-2 text-[11px] text-zinc-400 font-mono">
                        <span>Fin</span>
                        <input
                          type="range"
                          min={Math.min(timelineData?.durationSec || activePreview.clip.durationSec || 28, trimStartSec + 3)}
                          max={Math.max(4, timelineData?.durationSec || activePreview.clip.durationSec || 28)}
                          step={0.5}
                          value={trimEndSec}
                          onChange={(e) => setTrimEndSec(Number(e.target.value))}
                          className="w-full accent-[#9146FF] cursor-pointer"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={
                          trimmingReplayId === activePreview.id ||
                          trimEndSec - trimStartSec < 3
                        }
                        onClick={() => {
                          triggerHaptic('medium');
                          void onTrimReplay(activePreview.id, trimStartSec, trimEndSec);
                        }}
                        className="h-8 px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 disabled:opacity-50 border border-emerald-400/45 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {trimmingReplayId === activePreview.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Scissors className="w-3.5 h-3.5" />
                        )}
                        <span>Aplicar recorte</span>
                      </button>
                    </div>
                  </div>
                )}

                {canFineTrim && activePreview.captureCenterMs && onShiftReplay && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                    <span className="text-[11px] text-zinc-400">
                      Ajustar ventana exacta (buffer 10 min):
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={shiftingReplayId === activePreview.id}
                        onClick={() => {
                          triggerHaptic('light');
                          onShiftReplay(activePreview.id, -10);
                        }}
                        className="h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-50 text-xs font-bold text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {shiftingReplayId === activePreview.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3 h-3 text-[#A78BFA]" />
                        )}
                        <span>-10s antes</span>
                      </button>
                      <button
                        type="button"
                        disabled={shiftingReplayId === activePreview.id}
                        onClick={() => {
                          triggerHaptic('light');
                          onShiftReplay(activePreview.id, 10);
                        }}
                        className="h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-50 text-xs font-bold text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>+10s después</span>
                        {shiftingReplayId === activePreview.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RotateCw className="w-3 h-3 text-emerald-400" />
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Captured Goal MP4 Cards */}
            {replays.length > 0 ||
            (visibleGoalSync &&
              (visibleGoalSync.stage === 'audio_sync' || visibleGoalSync.stage === 'rendering')) ? (
              <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
                {/* Live Syncing Ghost Card */}
                {visibleGoalSync &&
                  (visibleGoalSync.stage === 'audio_sync' || visibleGoalSync.stage === 'rendering') && (
                    <div className="min-w-[238px] max-w-[268px] shrink-0 rounded-xl bg-[#000000] border-2 border-emerald-500/50 p-2.5 flex flex-col justify-between gap-2 shadow-[0_0_24px_rgba(16,185,129,0.22)] animate-pulse">
                      <div className="relative w-full h-24 rounded-lg overflow-hidden bg-[#000000] border border-emerald-500/30 flex flex-col items-center justify-center p-2 text-center">
                        <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center mb-1.5">
                          {visibleGoalSync.stage === 'audio_sync' ? (
                            <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
                          ) : (
                            <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
                          )}
                        </div>
                        <span className="text-[11px] font-bold text-emerald-300 truncate max-w-[90%]">
                          {visibleGoalSync.stage === 'audio_sync'
                            ? 'Sincronizando gol...'
                            : 'Generando clip MP4...'}
                        </span>
                        <span className="text-[10px] text-zinc-400 font-mono mt-0.5">
                          {visibleGoalSync.minuteLabel} · {preferredAspect}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                          <p className="text-xs font-bold text-white truncate">
                            {visibleGoalSync.scorerLabel || 'Guardando gol automáticamente'}
                          </p>
                        </div>
                        <p className="text-[11px] text-emerald-400/90 font-mono mt-0.5">
                          {visibleGoalSync.homeScore && visibleGoalSync.awayScore
                            ? `${visibleGoalSync.homeScore}-${visibleGoalSync.awayScore} · Sin pulsar nada`
                            : 'Auto-guardado activo'}
                        </p>
                      </div>

                      <div className="h-9 px-2.5 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-bold flex items-center justify-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>
                          {visibleGoalSync.stage === 'audio_sync'
                            ? 'Alineando jugada...'
                            : 'Guardando MP4...'}
                        </span>
                      </div>
                    </div>
                  )}
                {replays.map((item, idx) => {
                  const isPreviewOpen = previewId === item.id;
                  const isShifting = shiftingReplayId === item.id;
                  const isFreshAuto =
                    idx === 0 &&
                    item.source === 'auto_goal' &&
                    activeGoalSync?.stage === 'saved' &&
                    !item.isDisallowedVar;
                  return (
                    <div
                      key={item.id}
                      className={`min-w-[238px] max-w-[268px] shrink-0 rounded-xl bg-[#000000] p-2.5 flex flex-col justify-between gap-2 transition-all ${
                        isFreshAuto
                          ? 'border-2 border-emerald-400/75 shadow-[0_0_20px_rgba(16,185,129,0.22)]'
                          : 'border border-white/[0.12]'
                      }`}
                    >
                      {/* Real JPEG Video Frame Thumbnail */}
                      {item.clip.posterUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            setPreviewId((curr) => (curr === item.id ? null : item.id));
                          }}
                          className="relative w-full h-24 rounded-lg overflow-hidden bg-black border border-white/[0.08] group cursor-pointer"
                        >
                          <img
                            src={item.clip.posterUrl}
                            alt={item.title}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30 flex items-center justify-center">
                            <span className="w-8 h-8 rounded-full bg-black/70 border border-white/25 flex items-center justify-center text-white">
                              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                            </span>
                          </div>
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-white tabular-nums">
                            {item.clip.durationSec}s · {item.clip.aspectRatio}
                          </span>
                          {item.isDisallowedVar ? (
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-amber-500/90 text-[10px] font-extrabold text-black">
                              VAR Anulado
                            </span>
                          ) : item.source === 'server_auto' ? (
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-emerald-500/90 text-[10px] font-extrabold text-black">
                              24/7 AUTO
                            </span>
                          ) : item.source === 'auto_goal' ? (
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-emerald-500/90 text-[10px] font-extrabold text-black">
                              AUTO
                            </span>
                          ) : null}
                        </button>
                      )}

                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs font-bold text-white truncate">{item.title}</p>
                            {!item.clip.posterUrl && item.isDisallowedVar && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] font-bold text-amber-300 shrink-0">
                                VAR
                              </span>
                            )}
                            {!item.clip.posterUrl &&
                              !item.isDisallowedVar &&
                              (item.source === 'auto_goal' || item.source === 'server_auto') && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-bold text-emerald-300 shrink-0">
                                  {item.source === 'server_auto' ? '24/7' : 'AUTO'}
                                </span>
                              )}
                          </div>
                          <p className="text-[11px] text-zinc-400 font-mono tabular-nums truncate">
                            {item.minuteLabel} · {item.scoreLabel} · {item.clip.aspectRatio} ·{' '}
                            {item.clip.durationSec}s
                          </p>
                        </div>
                        {onDeleteReplay && (
                          <button
                            type="button"
                            onClick={() => {
                              if (previewId === item.id) setPreviewId(null);
                              onDeleteReplay(item.id);
                            }}
                            aria-label="Eliminar clip"
                            className="w-7 h-7 rounded-lg hover:bg-white/10 text-zinc-500 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            setPreviewId((curr) => (curr === item.id ? null : item.id));
                          }}
                          className={`h-9 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                            isPreviewOpen
                              ? 'bg-[#9146FF] text-white'
                              : 'bg-white/[0.08] hover:bg-white/[0.15] text-white'
                          }`}
                        >
                          {isShifting ? (
                            <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                          ) : (
                            <Play className="w-3 h-3 shrink-0" />
                          )}
                          <span>{isPreviewOpen ? 'Ocultar' : 'Ver'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleShare(item)}
                          title="Descargar MP4 RiffanTV"
                          className="h-9 px-2.5 rounded-lg bg-white text-black hover:bg-zinc-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 shrink-0" />
                          <span>MP4</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleShare(item, 'whatsapp')}
                          aria-label="Compartir en WhatsApp"
                          title="Compartir en WhatsApp"
                          className="h-9 w-9 rounded-lg bg-[#25D366]/20 hover:bg-[#25D366]/35 border border-[#25D366]/45 text-[#25D366] flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleShare(item, 'telegram')}
                          aria-label="Compartir en Telegram"
                          title="Compartir en Telegram"
                          className="h-9 w-9 rounded-lg bg-[#0088cc]/20 hover:bg-[#0088cc]/35 border border-[#0088cc]/45 text-[#38BDF8] flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopyGoalLink(item)}
                          aria-label="Copiar enlace directo del gol"
                          title="Copiar enlace universal /gol/:clipId"
                          className="h-9 w-9 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <Link className="w-3.5 h-3.5" />
                        </button>

                        {onSaveToDrive && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('medium');
                              setActionHint('Subiendo a tu Google Drive...');
                              void onSaveToDrive(item).then(() => {
                                setActionHint(`✓ Guardado en Google Drive: ${item.clip.fileName}`);
                                setTimeout(() => setActionHint(null), 3500);
                              });
                            }}
                            aria-label="Guardar en Google Drive"
                            title="Guardar en Google Drive"
                            className="h-9 w-9 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/45 text-sky-300 flex items-center justify-center cursor-pointer shrink-0"
                          >
                            <CloudUpload className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 py-1 text-[11px] text-zinc-400">
                <div className="flex items-center gap-2 min-w-0">
                  <Film className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="leading-snug">
                    ⚡{' '}
                    <strong className="text-zinc-200">
                      {isBackgroundMonitoredMatch
                        ? 'Grabación automática 24/7 (FCB y Real Madrid):'
                        : 'Auto-guardado activo:'}
                    </strong>{' '}
                    {isBackgroundMonitoredMatch
                      ? 'los goles de este partido se guardan automáticamente en el servidor aunque cierres la app, y aparecerán aquí en MP4 al entrar.'
                      : `cuando haya un gol en el partido se sincronizará automáticamente con tu retransmisión y se guardará aquí en MP4 (${preferredAspect}) con marcador y logo oficial, sin que tengas que pulsar ningún botón.`}
                  </span>
                </div>
              </div>
            )}

            {/* Official Timeline Goals Quick-Reference */}
            {!antiSpoilerEnabled && officialGoalEvents.length > 0 && (
              <div className="pt-1.5 border-t border-white/[0.06] flex items-center gap-2 overflow-x-auto no-scrollbar">
                <span className="text-[11px] font-semibold text-zinc-400 whitespace-nowrap shrink-0">
                  Goles oficiales:
                </span>
                {officialGoalEvents.map((ev, idx) => (
                  <button
                    key={ev.id || `${ev.clock}-${idx}`}
                    type="button"
                    disabled={isCapturingGoal}
                    onClick={() => {
                      triggerHaptic('light');
                      onCaptureGoalReplay({
                        minuteLabel: ev.clock,
                        scorerLabel: ev.playerName || (ev.side === 'home' ? 'Local' : 'Visitante'),
                      });
                    }}
                    className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-[11px] text-zinc-200 whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <span className="font-mono text-emerald-400 font-bold tabular-nums">
                      {ev.clock}
                    </span>
                    <span className="truncate max-w-[140px]">
                      {ev.playerName || 'Gol'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
