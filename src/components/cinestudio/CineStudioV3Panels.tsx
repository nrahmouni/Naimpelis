import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crosshair,
  Download,
  Eye,
  FileArchive,
  FileText,
  Loader2,
  SlidersHorizontal,
  Square,
  Upload,
  Wrench,
} from 'lucide-react';
import type {
  CineStudioDubbingVariant,
  CineStudioProject,
  CineStudioReframeMode,
  CineStudioSceneClip,
} from '../../../shared/cineStudioTypes';
import {
  detectCineStudioJsonSchemaVersion,
  isVerifiedShotStatus,
  resolveFocusCenterX,
  CINESTUDIO_V3_REFPACK_PROFILES,
  normalizeRefPackProfile,
  type CineStudioV3RefPackManifest,
  type CineStudioV3RefPackProfile,
} from '../../../shared/cineStudioV3';
import { useCineStudioLang } from './cineStudioLangContext';

interface SrtPreviewCheckpoint {
  label: string;
  originalStart: string;
  alignedStart: string;
  alignedEnd: string;
  text: string;
}

interface SrtOffsetPreviewResult {
  totalCues: number;
  offsetMs: number;
  driftRatio: number;
  syncDiscrepancies: string[];
  checkpoints: SrtPreviewCheckpoint[];
}

const FPS_DRIFT_PRESETS = [
  { es: '1.000 (Exacto)', en: '1.000 (Exact)', ratio: 1.0 },
  { es: '23.976→24 (1.001)', en: '23.976→24 (1.001)', ratio: 1.001 },
  { es: '24→23.976 (0.999)', en: '24→23.976 (0.999)', ratio: 0.998999 },
  { es: '23.976→25 (0.959)', en: '23.976→25 (0.959)', ratio: 0.95904 },
] as const;

export function CineStudioSrtOffsetPanel(props: {
  srtText?: string;
  offsetMs: number;
  driftRatio: number;
  onChangeOffsetMs: (val: number) => void;
  onChangeDriftRatio: (val: number) => void;
  videoDurationMs?: number;
  syncConfidence?: number;
  projectId?: string;
  sourceUrl?: string;
  preferLang?: string;
  audioStreamIndex?: number;
  onAutoCalibrateResult?: (result: {
    srtOffsetMs: number;
    srtDriftRatio: number;
    syncConfidence: number;
    warning?: string;
  }) => void;
}) {
  const {
    srtText,
    offsetMs,
    driftRatio,
    onChangeOffsetMs,
    onChangeDriftRatio,
    videoDurationMs,
    syncConfidence,
    projectId,
    sourceUrl,
    preferLang,
    audioStreamIndex,
    onAutoCalibrateResult,
  } = props;
  const { t } = useCineStudioLang();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [autoBusy, setAutoBusy] = useState(false);
  const [preview, setPreview] = useState<SrtOffsetPreviewResult | null>(null);
  const [autoStatus, setAutoStatus] = useState<{
    confidence: number;
    earlyOffsetMs: number;
    lateOffsetMs: number;
    warning?: string;
  } | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const autoAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      autoAbortRef.current?.abort();
    };
  }, []);

  if (!srtText || !srtText.trim()) return null;

  const effectiveConfidence =
    typeof autoStatus?.confidence === 'number'
      ? autoStatus.confidence
      : typeof syncConfidence === 'number'
        ? syncConfidence
        : undefined;

  const handleAutoCalibrate = async () => {
    if (autoBusy) return;
    if (!projectId && !sourceUrl) {
      setErrMsg(t('Selecciona o verifica primero una fuente de vídeo para calibrar en 2 puntos.', 'Select or verify a video source first for 2-point calibration.'));
      return;
    }
    autoAbortRef.current?.abort();
    const ctrl = new AbortController();
    autoAbortRef.current = ctrl;
    setAutoBusy(true);
    setErrMsg(null);
    try {
      const res = await fetch('/api/cinestudio/srt-auto-calibrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(projectId ? { projectId } : {}),
          srtText,
          ...(sourceUrl ? { directUrl: sourceUrl, sourceUrl } : {}),
          ...(preferLang ? { preferLang } : {}),
          ...(typeof audioStreamIndex === 'number' ? { audioStreamIndex } : {}),
          ...(videoDurationMs && videoDurationMs > 0
            ? { videoDurationSec: Math.round(videoDurationMs / 1000) }
            : {}),
        }),
        signal: ctrl.signal,
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        srtOffsetMs?: number;
        srtDriftRatio?: number;
        syncConfidence?: number;
        earlyOffsetMs?: number;
        lateOffsetMs?: number;
        warning?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || typeof data.srtOffsetMs !== 'number') {
        setErrMsg(data.error || t('No se pudo auto-calibrar la sincronía contra el audio.', 'Could not auto-calibrate sync against audio.'));
        return;
      }
      const nextOffset = Math.round(data.srtOffsetMs);
      const nextDrift = typeof data.srtDriftRatio === 'number' ? data.srtDriftRatio : 1.0;
      const nextConf = typeof data.syncConfidence === 'number' ? data.syncConfidence : 0.5;
      onChangeOffsetMs(nextOffset);
      onChangeDriftRatio(nextDrift);
      setAutoStatus({
        confidence: nextConf,
        earlyOffsetMs: data.earlyOffsetMs ?? nextOffset,
        lateOffsetMs: data.lateOffsetMs ?? nextOffset,
        warning: data.warning,
      });
      onAutoCalibrateResult?.({
        srtOffsetMs: nextOffset,
        srtDriftRatio: nextDrift,
        syncConfidence: nextConf,
        warning: data.warning,
      });
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') {
        setErrMsg(t('Error conectando con la calibración automática de 2 puntos.', 'Error connecting to 2-point auto-calibration.'));
      }
    } finally {
      setAutoBusy(false);
    }
  };

  const handlePreview = async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setErrMsg(null);
    try {
      const res = await fetch('/api/cinestudio/srt-offset-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          srtText,
          offsetMs,
          driftRatio,
          videoDurationMs,
        }),
        signal: ctrl.signal,
      });
      const data = (await res.json().catch(() => ({}))) as {
        preview?: SrtOffsetPreviewResult;
        error?: string;
      };
      if (!res.ok || !data.preview) {
        setErrMsg(data.error || t('No se pudo previsualizar la alineación SRT.', 'Could not preview SRT alignment.'));
        return;
      }
      setPreview(data.preview);
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') {
        setErrMsg(t('Error consultando la alineación SRT.', 'Error checking SRT alignment.'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl bg-black/30 border border-white/[0.08] p-2.5 space-y-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 text-left text-[11px] font-semibold text-zinc-300 hover:text-white cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5 flex-wrap">
          <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>
            {t('Alineación SRT', 'SRT Alignment')} (Offset: {offsetMs >= 0 ? `+${offsetMs}` : offsetMs} ms · {t('Deriva:', 'Drift:')}{' '}
            {driftRatio.toFixed(4)})
          </span>
          {typeof effectiveConfidence === 'number' && (
            <span
              className={`px-1.5 py-0.5 rounded font-mono text-[10px] border ${
                effectiveConfidence >= 0.7
                  ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                  : effectiveConfidence >= 0.4
                    ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                    : 'bg-rose-500/20 border-rose-400/40 text-rose-200'
              }`}
            >
              {t('Confianza', 'Confidence')} {Math.round(effectiveConfidence * 100)}%
            </span>
          )}
        </span>
        {open ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
      </button>

      {open && (
        <div className="space-y-2.5 pt-1.5 border-t border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={autoBusy || (!projectId && !sourceUrl)}
              onClick={() => void handleAutoCalibrate()}
              className="min-h-8 px-3 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-400/40 text-emerald-100 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              {autoBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{autoBusy ? t('Calibrando 2 puntos…', 'Calibrating 2 points…') : t('Auto-calibrar SRT (2 puntos)', 'Auto-calibrate SRT (2 points)')}</span>
            </button>
            <div className="flex flex-wrap items-center gap-1">
              {FPS_DRIFT_PRESETS.map((preset) => {
                const isActive = Math.abs(driftRatio - preset.ratio) < 0.0002;
                const label = t(preset.es, preset.en);
                return (
                  <button
                    key={preset.es}
                    type="button"
                    onClick={() => onChangeDriftRatio(preset.ratio)}
                    className={`min-h-7 px-2 rounded-md border text-[10px] font-mono cursor-pointer ${
                      isActive
                        ? 'bg-sky-500/25 border-sky-400/50 text-sky-100 font-bold'
                        : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.08] text-zinc-300'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="srt-offset-ms">
                Offset (ms)
              </label>
              <input
                id="srt-offset-ms"
                type="number"
                step={100}
                min={-300000}
                max={300000}
                value={offsetMs}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  const clamped = Number.isFinite(raw)
                    ? Math.max(-300000, Math.min(300000, Math.round(raw)))
                    : 0;
                  onChangeOffsetMs(clamped);
                }}
                className="w-full min-h-8 px-2 rounded-lg bg-[#07080D] border border-white/[0.12] text-xs font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="srt-drift-ratio">
                {t('Deriva (1.0 = sin deriva)', 'Drift (1.0 = no drift)')}
              </label>
              <input
                id="srt-drift-ratio"
                type="number"
                step={0.0005}
                min={0.95}
                max={1.05}
                value={driftRatio}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  const clamped =
                    Number.isFinite(val) && val > 0
                      ? Math.max(0.95, Math.min(1.05, val))
                      : 1.0;
                  onChangeDriftRatio(clamped);
                }}
                className="w-full min-h-8 px-2 rounded-lg bg-[#07080D] border border-white/[0.12] text-xs font-mono text-white"
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                disabled={loading}
                onClick={() => void handlePreview()}
                className="w-full min-h-8 px-2.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/40 text-sky-100 text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{t('Comprobar puntos', 'Check points')}</span>
              </button>
            </div>
          </div>

          {autoStatus && (
            <p className="text-[11px] text-emerald-200 bg-emerald-950/35 border border-emerald-500/30 rounded-lg px-2.5 py-1.5">
              {t('Calibrado: inicio', 'Calibrated: start')} {autoStatus.earlyOffsetMs >= 0 ? `+${autoStatus.earlyOffsetMs}` : autoStatus.earlyOffsetMs} ms · {t('final', 'end')}{' '}
              {autoStatus.lateOffsetMs >= 0 ? `+${autoStatus.lateOffsetMs}` : autoStatus.lateOffsetMs} ms · {t('confianza', 'confidence')}{' '}
              {Math.round(autoStatus.confidence * 100)}%{autoStatus.warning ? ` · ${autoStatus.warning}` : ''}
            </p>
          )}

          {errMsg && <p className="text-[11px] text-rose-300">{errMsg}</p>}

          {preview && (
            <div className="space-y-1.5 text-[11px]">
              {preview.syncDiscrepancies.length > 0 && (
                <div className="p-2 rounded-lg bg-amber-950/35 border border-amber-500/35 text-amber-200 space-y-0.5">
                  {preview.syncDiscrepancies.map((d, i) => (
                    <p key={i}>{d}</p>
                  ))}
                </div>
              )}
              <div className="space-y-1 max-h-36 overflow-y-auto">
                {preview.checkpoints.map((cp) => (
                  <div
                    key={cp.label}
                    className="flex items-start justify-between gap-2 px-2 py-1 rounded bg-white/[0.03] border border-white/[0.06]"
                  >
                    <span className="font-mono text-[10px] text-sky-300 shrink-0">
                      {cp.label} · {cp.alignedStart}
                    </span>
                    <span className="text-zinc-300 truncate">{cp.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface GeneratedRefPackPayload {
  manifest: CineStudioV3RefPackManifest;
  primaryZipUrl: string;
  volumes: Array<{
    volumeNumber: number;
    totalVolumes: number;
    fileName: string;
    startMs: number;
    endMs: number;
    sizeBytes: number;
    downloadUrl: string;
  }>;
  individualFiles: Array<{ file: string; downloadUrl: string }>;
}

function formatClockFromMs(ms: number): string {
  const safeSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(safeSec / 3600);
  const m = Math.floor((safeSec % 3600) / 60);
  const s = safeSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDurationShort(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  if (safe < 60) return `${safe}s`;
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

function getRefPackPhaseLabel(phase: string | undefined, t: (es: string, en: string) => string): string {
  switch (phase) {
    case 'queued':
      return t('En cola', 'Queued');
    case 'validation':
      return t('Validando fuente', 'Validating source');
    case 'ingestion':
      return t('Caché local', 'Local cache');
    case 'extraction':
      return t('Extrayendo frames', 'Extracting frames');
    case 'sheets':
      return t('Mosaicos', 'Contact sheets');
    case 'qa':
      return t('Control QA', 'QA check');
    case 'packaging':
      return t('Empaquetando ZIP', 'Packaging ZIP');
    case 'done':
      return t('Finalizado', 'Done');
    default:
      return t('Procesando', 'Processing');
  }
}

function getCacheBadgeLabel(cacheStatus: string | undefined, t: (es: string, en: string) => string): string | null {
  if (cacheStatus === 'frames_hit') return t('Caché frames', 'Frames cache');
  if (cacheStatus === 'media_hit') return t('Caché vídeo', 'Video cache');
  if (cacheStatus === 'cold') return t('Descarga inicial', 'Initial download');
  return null;
}

interface RefPackLiveMetrics {
  phase?: string;
  elapsedMs?: number;
  processedUpToMs?: number;
  totalDurationMs?: number;
  validFramesCount?: number;
  provisionalCoveragePct?: number;
  failedBlocksCount?: number;
  speedX?: number | null;
  etaSec?: number | null;
  cacheStatus?: 'cold' | 'media_hit' | 'frames_hit' | 'unknown';
}

interface RefPackGateState {
  passed: boolean;
  status: 'passed' | 'incomplete' | 'failed';
  reasons: string[];
  diagnosticZipUrl?: string;
  hasResumableCheckpoint: boolean;
}

export function CineStudioReferencePackV3Panel(props: {
  project: CineStudioProject;
  liveSrtText?: string;
  liveSrtOffsetMs?: number;
  liveSrtDriftRatio?: number;
  notify: (msg: string) => void;
  onVerifiedDownload: (url: string, fileName: string, key: string) => Promise<void>;
  downloadingKey: string | null;
}) {
  const {
    project,
    liveSrtText,
    liveSrtOffsetMs,
    liveSrtDriftRatio,
    notify,
    onVerifiedDownload,
    downloadingKey,
  } = props;
  const { t } = useCineStudioLang();
  const [profile, setProfile] = useState<CineStudioV3RefPackProfile>('balanced');
  const [budgetMb, setBudgetMb] = useState<number>(30);
  const [rangeStartSec, setRangeStartSec] = useState<string>('');
  const [rangeEndSec, setRangeEndSec] = useState<string>('');
  const [refineStartSec, setRefineStartSec] = useState<string>('');
  const [refineEndSec, setRefineEndSec] = useState<string>('');
  const [refineStepSec, setRefineStepSec] = useState<number>(0.75);
  const [alternateSourceUrl, setAlternateSourceUrl] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressMsg, setProgressMsg] = useState('');
  const [liveMetrics, setLiveMetrics] = useState<RefPackLiveMetrics>({});
  const [gateState, setGateState] = useState<RefPackGateState | null>(null);
  const [generated, setGenerated] = useState<GeneratedRefPackPayload | null>(null);
  const [showIndividualFiles, setShowIndividualFiles] = useState(false);
  const pollTimerRef = useRef<number | null>(null);
  const pollInFlightRef = useRef<boolean>(false);
  const pollAbortRef = useRef<AbortController | null>(null);
  const genAbortRef = useRef<AbortController | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    pollAbortRef.current?.abort();
    pollAbortRef.current = null;
    pollInFlightRef.current = false;
  };

  const existingInfo = project.referencePackInfo;
  const encodedId = encodeURIComponent(project.id);
  const buildFileUrl = (file: string) =>
    `/api/cinestudio/projects/${encodedId}/reference-pack/file?file=${encodeURIComponent(file)}&download=1`;

  type RefPackStatusResponse = {
    status?: 'idle' | 'queued' | 'generating' | 'completed' | 'incomplete' | 'failed' | 'cancelled';
    phase?: string;
    progressPct?: number;
    message?: string;
    error?: string;
    elapsedMs?: number;
    processedUpToMs?: number;
    totalDurationMs?: number;
    validFramesCount?: number;
    provisionalCoveragePct?: number;
    failedBlocksCount?: number;
    speedX?: number | null;
    etaSec?: number | null;
    cacheStatus?: 'cold' | 'media_hit' | 'frames_hit' | 'unknown';
    qualityGatePassed?: boolean;
    qualityGateStatus?: 'passed' | 'incomplete' | 'failed';
    qualityGateReasons?: string[];
    diagnosticZipUrl?: string;
    hasResumableCheckpoint?: boolean;
    manifest?: GeneratedRefPackPayload['manifest'];
    primaryZipUrl?: string;
    volumes?: GeneratedRefPackPayload['volumes'];
    individualFiles?: GeneratedRefPackPayload['individualFiles'];
  };

  const applyStatusResponse = (d: RefPackStatusResponse, notifyOnFinish: boolean) => {
    if (typeof d.progressPct === 'number') setProgressPct(d.progressPct);
    if (d.message) setProgressMsg(d.message);
    setLiveMetrics({
      phase: d.phase,
      elapsedMs: d.elapsedMs,
      processedUpToMs: d.processedUpToMs,
      totalDurationMs: d.totalDurationMs,
      validFramesCount: d.validFramesCount,
      provisionalCoveragePct: d.provisionalCoveragePct,
      failedBlocksCount: d.failedBlocksCount,
      speedX: d.speedX,
      etaSec: d.etaSec,
      cacheStatus: d.cacheStatus,
    });

    if (
      d.status === 'completed' &&
      d.qualityGatePassed !== false &&
      d.manifest &&
      d.primaryZipUrl
    ) {
      stopPolling();
      setGenerated({
        manifest: d.manifest,
        primaryZipUrl: d.primaryZipUrl,
        volumes: d.volumes || [],
        individualFiles: d.individualFiles || [],
      });
      setGateState({
        passed: true,
        status: 'passed',
        reasons: [],
        hasResumableCheckpoint: Boolean(d.hasResumableCheckpoint),
      });
      setProgressPct(100);
      setProgressMsg(t(
        `Paquete V3 verificado: ${d.manifest.counts.frames} frames · ${d.manifest.counts.sheets} contact sheets (${(d.manifest.totalSizeBytes / (1024 * 1024)).toFixed(1)} MB)`,
        `Verified V3 pack: ${d.manifest.counts.frames} frames · ${d.manifest.counts.sheets} contact sheets (${(d.manifest.totalSizeBytes / (1024 * 1024)).toFixed(1)} MB)`
      ));
      setBusy(false);
      if (notifyOnFinish) {
        notify(t('Paquete Visual de Referencia V3 verificado y listo para descargar.', 'Visual Reference Pack V3 verified and ready to download.'));
      }
    } else if (
      d.status === 'incomplete' ||
      d.status === 'failed' ||
      d.qualityGatePassed === false
    ) {
      stopPolling();
      setBusy(false);
      setGenerated(null);
      const reasons =
        Array.isArray(d.qualityGateReasons) && d.qualityGateReasons.length > 0
          ? d.qualityGateReasons
          : [d.error || d.message || t('El paquete no superó el control de calidad.', 'The pack did not pass the quality gate.')];
      setGateState({
        passed: false,
        status: d.status === 'incomplete' || d.qualityGateStatus === 'incomplete' ? 'incomplete' : 'failed',
        reasons,
        diagnosticZipUrl: d.diagnosticZipUrl,
        hasResumableCheckpoint: Boolean(d.hasResumableCheckpoint),
      });
      if (notifyOnFinish) {
        notify(t(`Paquete bloqueado por Quality Gate: ${reasons[0]}`, `Pack blocked by Quality Gate: ${reasons[0]}`));
      }
    } else if (d.status === 'cancelled') {
      stopPolling();
      setBusy(false);
      setProgressMsg(t('Generación cancelada.', 'Generation cancelled.'));
      setGateState((prev) =>
        prev
          ? { ...prev, hasResumableCheckpoint: Boolean(d.hasResumableCheckpoint) }
          : d.hasResumableCheckpoint
            ? {
                passed: false,
                status: 'incomplete',
                reasons: [t('Generación cancelada antes de completarse. Puedes reanudar desde el checkpoint.', 'Generation cancelled before completion. You can resume from the checkpoint.')],
                hasResumableCheckpoint: true,
              }
            : null
      );
    }
  };

  const attachStatusPolling = (notifyOnComplete: boolean) => {
    stopPolling();
    pollTimerRef.current = window.setInterval(() => {
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      const ctrl = new AbortController();
      pollAbortRef.current = ctrl;
      void fetch(`/api/cinestudio/projects/${encodedId}/reference-pack/status`, {
        cache: 'no-store',
        signal: ctrl.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: RefPackStatusResponse | null) => {
          if (ctrl.signal.aborted || !d) return;
          applyStatusResponse(d, notifyOnComplete);
        })
        .catch(() => {})
        .finally(() => {
          if (pollAbortRef.current === ctrl) {
            pollAbortRef.current = null;
          }
          pollInFlightRef.current = false;
        });
    }, 1000);
  };

  useEffect(() => {
    genAbortRef.current?.abort();
    stopPolling();
    setGenerated(null);
    setGateState(null);
    setLiveMetrics({});
    setBusy(false);
    setProgressPct(0);
    setProgressMsg('');
    setShowIndividualFiles(false);

    let active = true;
    const initAbort = new AbortController();
    void fetch(`/api/cinestudio/projects/${encodedId}/reference-pack/status`, {
      cache: 'no-store',
      signal: initAbort.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: RefPackStatusResponse | null) => {
        if (!active || initAbort.signal.aborted || !d) return;
        if (d.status === 'generating' || d.status === 'queued') {
          setBusy(true);
          applyStatusResponse(d, false);
          attachStatusPolling(true);
        } else if (
          d.status === 'completed' ||
          d.status === 'incomplete' ||
          d.status === 'failed' ||
          d.qualityGatePassed === false
        ) {
          applyStatusResponse(d, false);
        } else if (d.hasResumableCheckpoint) {
          setGateState({
            passed: false,
            status: 'incomplete',
            reasons: [t('Existe un progreso parcial guardado en disco listo para reanudar.', 'Partial progress is saved on disk and ready to resume.')],
            hasResumableCheckpoint: true,
          });
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      initAbort.abort();
      stopPolling();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, encodedId]);

  useEffect(() => {
    return () => {
      stopPolling();
      genAbortRef.current?.abort();
    };
  }, []);

  const isExistingBlocked = existingInfo?.qualityGatePassed === false;
  const effectiveGateBlocked =
    gateState !== null ? !gateState.passed : isExistingBlocked;
  const effectiveGateReasons =
    gateState && !gateState.passed
      ? gateState.reasons
      : isExistingBlocked && existingInfo?.qualityGateReasons?.length
        ? existingInfo.qualityGateReasons
        : [];
  const effectiveDiagnosticUrl =
    gateState?.diagnosticZipUrl ||
    (isExistingBlocked && existingInfo?.diagnosticZipFileName
      ? buildFileUrl(existingInfo.diagnosticZipFileName)
      : undefined);

  const volumes = effectiveGateBlocked
    ? []
    : generated?.volumes ||
      (existingInfo?.splitVolumes || []).map((v) => ({
        ...v,
        downloadUrl: buildFileUrl(v.fileName),
      }));

  const individualFiles = effectiveGateBlocked
    ? []
    : generated?.individualFiles ||
      (existingInfo?.files || []).map((f) => ({
        file: f,
        downloadUrl: buildFileUrl(f),
      }));

  const handleGenerate = async (opts?: { resumeFromCheckpoint?: boolean }) => {
    if (busy) return;
    const startNum = rangeStartSec.trim() ? Number(rangeStartSec) : undefined;
    const endNum = rangeEndSec.trim() ? Number(rangeEndSec) : undefined;
    const refineStartNum = refineStartSec.trim() ? Number(refineStartSec) : undefined;
    const refineEndNum = refineEndSec.trim() ? Number(refineEndSec) : undefined;

    if (
      startNum !== undefined &&
      endNum !== undefined &&
      Number.isFinite(startNum) &&
      Number.isFinite(endNum) &&
      endNum <= startNum
    ) {
      notify(t('El segundo final ("Hasta") debe ser mayor que el inicial ("Desde").', 'The end second ("To") must be greater than the start ("From").'));
      return;
    }
    if ((refineStartNum !== undefined) !== (refineEndNum !== undefined)) {
      notify(t('Indica tanto inicio como fin para el refinamiento puntual.', 'Specify both start and end for targeted refinement.'));
      return;
    }
    if (
      refineStartNum !== undefined &&
      refineEndNum !== undefined &&
      Number.isFinite(refineStartNum) &&
      Number.isFinite(refineEndNum) &&
      refineEndNum <= refineStartNum
    ) {
      notify(t('El fin del refinamiento debe ser mayor que su inicio.', 'Refinement end must be greater than its start.'));
      return;
    }

    genAbortRef.current?.abort();
    const ctrl = new AbortController();
    genAbortRef.current = ctrl;
    setBusy(true);
    setGateState(null);
    setLiveMetrics({ phase: 'queued' });
    setProgressPct(2);
    setProgressMsg(
      opts?.resumeFromCheckpoint
        ? t('Reanudando paquete visual desde el último checkpoint verificado…', 'Resuming visual pack from the last verified checkpoint…')
        : t('Iniciando paquete visual de referencia V3…', 'Starting Visual Reference Pack V3…')
    );

    try {
      const effectiveOffsetMs =
        typeof liveSrtOffsetMs === 'number' && Number.isFinite(liveSrtOffsetMs)
          ? liveSrtOffsetMs
          : (project.srtOffsetMs ?? 0);
      const effectiveDriftRatio =
        typeof liveSrtDriftRatio === 'number' && Number.isFinite(liveSrtDriftRatio)
          ? liveSrtDriftRatio
          : (project.srtDriftRatio ?? 1.0);
      const res = await fetch(`/api/cinestudio/projects/${encodedId}/reference-pack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          async: true,
          profile,
          budgetMb,
          resumeFromCheckpoint: opts?.resumeFromCheckpoint ?? true,
          ...(alternateSourceUrl.trim() ? { alternateSourceUrl: alternateSourceUrl.trim() } : {}),
          ...(liveSrtText && liveSrtText.trim() ? { srtText: liveSrtText } : {}),
          srtOffsetMs: effectiveOffsetMs,
          srtDriftRatio: effectiveDriftRatio,
          ...(typeof startNum === 'number' && Number.isFinite(startNum) && startNum >= 0
            ? { rangeStartSec: startNum }
            : {}),
          ...(typeof endNum === 'number' && Number.isFinite(endNum) && endNum > 0
            ? { rangeEndSec: endNum }
            : {}),
          ...(typeof refineStartNum === 'number' &&
          Number.isFinite(refineStartNum) &&
          refineStartNum >= 0
            ? { refineStartSec: refineStartNum }
            : {}),
          ...(typeof refineEndNum === 'number' &&
          Number.isFinite(refineEndNum) &&
          refineEndNum > 0
            ? { refineEndSec: refineEndNum }
            : {}),
          refineStepSec,
        }),
        signal: ctrl.signal,
      });
      const data = (await res.json().catch(() => ({}))) as Partial<GeneratedRefPackPayload> & {
        accepted?: boolean;
        error?: string;
        qualityGatePassed?: boolean;
        qualityGateReasons?: string[];
        diagnosticZipUrl?: string;
      };
      if (!res.ok) {
        stopPolling();
        setBusy(false);
        if (data.qualityGatePassed === false) {
          setGateState({
            passed: false,
            status: 'incomplete',
            reasons: data.qualityGateReasons || [data.error || t('Paquete bloqueado por Quality Gate.', 'Pack blocked by Quality Gate.')],
            diagnosticZipUrl: data.diagnosticZipUrl,
            hasResumableCheckpoint: true,
          });
        }
        notify(data.error || t('No se pudo iniciar el Paquete Visual V3.', 'Could not start Visual Pack V3.'));
        return;
      }
      if (data.accepted) {
        attachStatusPolling(true);
        return;
      }
      if (data.manifest && data.primaryZipUrl) {
        setGenerated({
          manifest: data.manifest,
          primaryZipUrl: data.primaryZipUrl,
          volumes: data.volumes || [],
          individualFiles: data.individualFiles || [],
        });
        setGateState({ passed: true, status: 'passed', reasons: [], hasResumableCheckpoint: false });
        setProgressPct(100);
        setProgressMsg(t(
          `Paquete V3 listo: ${data.manifest.counts.frames} frames · ${data.manifest.counts.sheets} contact sheets (${(data.manifest.totalSizeBytes / (1024 * 1024)).toFixed(1)} MB)`,
          `V3 pack ready: ${data.manifest.counts.frames} frames · ${data.manifest.counts.sheets} contact sheets (${(data.manifest.totalSizeBytes / (1024 * 1024)).toFixed(1)} MB)`
        ));
        setBusy(false);
        notify(t('Paquete Visual de Referencia V3 listo para descargar y adjuntar a tu IA externa.', 'Visual Reference Pack V3 ready to download and attach to your external AI.'));
        return;
      }
      attachStatusPolling(true);
    } catch (e) {
      stopPolling();
      setBusy(false);
      if ((e as Error)?.name !== 'AbortError') {
        notify(t('Error iniciando el Paquete Visual V3.', 'Error starting Visual Pack V3.'));
      }
    }
  };

  const handleCancel = async () => {
    genAbortRef.current?.abort();
    stopPolling();
    await fetch(`/api/cinestudio/projects/${encodedId}/reference-pack/cancel`, {
      method: 'POST',
    }).catch(() => {});
    setBusy(false);
    setProgressMsg(t('Generación cancelada.', 'Generation cancelled.'));
    notify(t('Generación de paquete visual cancelada.', 'Visual pack generation cancelled.'));
  };

  const priorityFiles = individualFiles.filter((f) =>
    [
      'README.md',
      'PROMPT_MAESTRO.md',
      'subtitles.srt',
      'subtitles_aligned.srt',
      'scene_index.json',
      'frame_index.json',
      'coverage_report.json',
      'manifest.json',
      'JSON_V3_SCHEMA.json',
      'example_v3.json',
    ].includes(f.file)
  );
  const sheetFiles = individualFiles.filter((f) => f.file.startsWith('contact_sheets/'));
  const cacheBadge = getCacheBadgeLabel(liveMetrics.cacheStatus, t);

  return (
    <div className="pt-3 border-t border-white/[0.08] space-y-3">
      <div className="space-y-1">
        <span className="text-xs font-bold text-white block">
          {t('Paquete para IA externa (CineStudio V3)', 'External AI Pack (CineStudio V3)')}
        </span>
        <span className="text-[11px] text-zinc-300 block">
          {t(
            'Extrae referencias visuales completas de toda la película en caché local y empaqueta el ZIP verificado para tu IA externa.',
            'Extracts complete visual references for the full movie in local cache and packages the verified ZIP for your external AI.'
          )}
        </span>
      </div>

      <details className="rounded-xl bg-[#07080D]/70 border border-white/[0.08] px-3 py-2">
        <summary className="text-[11px] font-semibold text-zinc-300 hover:text-white cursor-pointer">
          {t(
            'Opciones avanzadas del paquete (perfil, presupuesto, rangos, refinamiento y fuente alternativa)',
            'Advanced pack options (profile, size limit, ranges, refinement, and alternate source)'
          )}
        </summary>
        <div className="space-y-2.5 pt-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="refpack-profile">
                {t('Perfil', 'Profile')}
              </label>
              <select
                id="refpack-profile"
                value={normalizeRefPackProfile(profile)}
                onChange={(e) => {
                  const next = normalizeRefPackProfile(e.target.value);
                  setProfile(next);
                  setBudgetMb(CINESTUDIO_V3_REFPACK_PROFILES[next].defaultBudgetMb);
                }}
                className="w-full min-h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.12] text-[11px] text-white"
              >
                <option value="compact">{t('Compacto (10–20 MB)', 'Compact (10–20 MB)')}</option>
                <option value="balanced">{t('Equilibrado (recomendado · 30 MB)', 'Balanced (recommended · 30 MB)')}</option>
                <option value="detailed">{t('Detallado (40–80 MB)', 'Detailed (40–80 MB)')}</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="refpack-budget">
                {t('Límite por ZIP (MB)', 'Per-ZIP limit (MB)')}
              </label>
              <input
                id="refpack-budget"
                type="number"
                min={2}
                max={200}
                value={budgetMb}
                onChange={(e) => setBudgetMb(Math.max(2, Math.min(200, Number(e.target.value) || 30)))}
                className="w-full min-h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.12] text-[11px] font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="refpack-range-start">
                {t('Desde (s, opcional)', 'From (s, optional)')}
              </label>
              <input
                id="refpack-range-start"
                type="number"
                min={0}
                placeholder="0"
                value={rangeStartSec}
                onChange={(e) => setRangeStartSec(e.target.value)}
                className="w-full min-h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.12] text-[11px] font-mono text-white placeholder:text-zinc-600"
              />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="refpack-range-end">
                {t('Hasta (s, opcional)', 'To (s, optional)')}
              </label>
              <input
                id="refpack-range-end"
                type="number"
                min={1}
                placeholder={t('Final', 'End')}
                value={rangeEndSec}
                onChange={(e) => setRangeEndSec(e.target.value)}
                className="w-full min-h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.12] text-[11px] font-mono text-white placeholder:text-zinc-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-white/[0.06]">
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="refpack-refine-start">
                {t('Inicio refinamiento (s)', 'Refinement start (s)')}
              </label>
              <input
                id="refpack-refine-start"
                type="number"
                min={0}
                placeholder={t('Ej: 120', 'e.g. 120')}
                value={refineStartSec}
                onChange={(e) => setRefineStartSec(e.target.value)}
                className="w-full min-h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.12] text-[11px] font-mono text-white placeholder:text-zinc-600"
              />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="refpack-refine-end">
                {t('Fin refinamiento (s)', 'Refinement end (s)')}
              </label>
              <input
                id="refpack-refine-end"
                type="number"
                min={1}
                placeholder={t('Ej: 145', 'e.g. 145')}
                value={refineEndSec}
                onChange={(e) => setRefineEndSec(e.target.value)}
                className="w-full min-h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.12] text-[11px] font-mono text-white placeholder:text-zinc-600"
              />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="refpack-refine-step">
                {t('Paso refinamiento (s)', 'Refinement step (s)')}
              </label>
              <input
                id="refpack-refine-step"
                type="number"
                min={0.5}
                max={1.0}
                step={0.05}
                value={refineStepSec}
                onChange={(e) =>
                  setRefineStepSec(Math.max(0.5, Math.min(1.0, Number(e.target.value) || 0.75)))
                }
                className="w-full min-h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.12] text-[11px] font-mono text-white"
              />
            </div>
          </div>

          <div className="pt-1 border-t border-white/[0.06]">
            <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="refpack-alt-source">
              {t('Fuente alternativa autorizada (URL opcional si el servidor principal falla)', 'Authorized alternate source (optional URL if primary server fails)')}
            </label>
            <input
              id="refpack-alt-source"
              type="url"
              placeholder={t('https://... (opcional)', 'https://... (optional)')}
              value={alternateSourceUrl}
              onChange={(e) => setAlternateSourceUrl(e.target.value)}
              className="w-full min-h-9 px-2.5 rounded-lg bg-[#07080D] border border-white/[0.12] text-[11px] font-mono text-white placeholder:text-zinc-600"
            />
          </div>
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-2">
        {!busy ? (
          <>
            <button
              type="button"
              onClick={() => void handleGenerate({ resumeFromCheckpoint: true })}
              className="min-h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <FileArchive className="w-4 h-4" />
              <span>
                {gateState?.hasResumableCheckpoint && effectiveGateBlocked
                  ? t('Reanudar desde checkpoint', 'Resume from checkpoint')
                  : volumes.length > 0
                    ? t('Regenerar paquete para IA externa', 'Regenerate external AI pack')
                    : t('Generar paquete para IA externa', 'Generate external AI pack')}
              </span>
            </button>
            {gateState?.hasResumableCheckpoint && effectiveGateBlocked && (
              <button
                type="button"
                onClick={() => void handleGenerate({ resumeFromCheckpoint: false })}
                className="min-h-10 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-semibold text-zinc-200 cursor-pointer"
              >
                {t('Reintentar desde cero', 'Retry from scratch')}
              </button>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => void handleCancel()}
            className="min-h-9 px-3.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-bold text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
            <span>{t(`Cancelar (${progressPct}%)`, `Cancel (${progressPct}%)`)}</span>
          </button>
        )}

        {!effectiveGateBlocked &&
          volumes.map((v) => (
            <button
              key={v.fileName}
              type="button"
              disabled={downloadingKey === `refvol-${v.volumeNumber}`}
              onClick={() =>
                void onVerifiedDownload(v.downloadUrl, v.fileName, `refvol-${v.volumeNumber}`)
              }
              className="min-h-9 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.14] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              {downloadingKey === `refvol-${v.volumeNumber}` ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>
                {v.totalVolumes > 1
                  ? `ZIP Vol. ${v.volumeNumber}/${v.totalVolumes}`
                  : t('Descargar Pack .ZIP', 'Download .ZIP Pack')}{' '}
                ({(v.sizeBytes / (1024 * 1024)).toFixed(1)} MB)
              </span>
            </button>
          ))}

        {!effectiveGateBlocked && individualFiles.length > 0 && (
          <button
            type="button"
            onClick={() => setShowIndividualFiles((v) => !v)}
            className="min-h-9 px-2.5 rounded-lg text-[11px] font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            {showIndividualFiles ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            <span>{t(`Archivos sueltos (${individualFiles.length})`, `Individual files (${individualFiles.length})`)}</span>
          </button>
        )}
      </div>

      {busy && (
        <div
          className="rounded-xl bg-black/40 border border-emerald-500/25 p-3 space-y-2"
          data-testid="refpack-live-progress"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <Loader2 className="w-3.5 h-3.5 text-emerald-400 animate-spin shrink-0" />
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 font-mono text-[10px] font-bold text-emerald-200 shrink-0">
                {getRefPackPhaseLabel(liveMetrics.phase, t)}
              </span>
              {cacheBadge && (
                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/30 font-mono text-[10px] text-sky-200 shrink-0">
                  {cacheBadge}
                </span>
              )}
            </div>
            <span className="font-mono text-emerald-300 font-bold tabular-nums shrink-0">
              {progressPct}%
            </span>
          </div>

          <p className="text-[11px] text-zinc-200 leading-snug">{progressMsg}</p>

          <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
            <div
              style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
              className="h-full bg-emerald-400 transition-all duration-300"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5 text-[10px] font-mono text-zinc-300 tabular-nums">
            <div className="px-2 py-1 rounded bg-white/[0.03] border border-white/[0.06]">
              <span className="text-zinc-500 block">{t('Tiempo vídeo', 'Video time')}</span>
              <span>
                {typeof liveMetrics.processedUpToMs === 'number'
                  ? formatClockFromMs(liveMetrics.processedUpToMs)
                  : '00:00:00'}
                {typeof liveMetrics.totalDurationMs === 'number' && liveMetrics.totalDurationMs > 0
                  ? ` / ${formatClockFromMs(liveMetrics.totalDurationMs)}`
                  : ''}
              </span>
            </div>
            <div className="px-2 py-1 rounded bg-white/[0.03] border border-white/[0.06]">
              <span className="text-zinc-500 block">{t('Fotogramas', 'Frames')}</span>
              <span>
                {typeof liveMetrics.validFramesCount === 'number' ? liveMetrics.validFramesCount : 0}
                {typeof liveMetrics.failedBlocksCount === 'number' && liveMetrics.failedBlocksCount > 0
                  ? ` · ${liveMetrics.failedBlocksCount} err`
                  : ''}
              </span>
            </div>
            <div className="px-2 py-1 rounded bg-white/[0.03] border border-white/[0.06]">
              <span className="text-zinc-500 block">{t('Cobertura', 'Coverage')}</span>
              <span>
                {typeof liveMetrics.provisionalCoveragePct === 'number'
                  ? `${liveMetrics.provisionalCoveragePct.toFixed(1)}%`
                  : '—'}
              </span>
            </div>
            <div className="px-2 py-1 rounded bg-white/[0.03] border border-white/[0.06]">
              <span className="text-zinc-500 block">{t('Ritmo / ETA', 'Pace / ETA')}</span>
              <span>
                {typeof liveMetrics.elapsedMs === 'number'
                  ? formatDurationShort(liveMetrics.elapsedMs / 1000)
                  : '0s'}
                {typeof liveMetrics.speedX === 'number' && liveMetrics.speedX > 0
                  ? ` · ${liveMetrics.speedX.toFixed(1)}×`
                  : ''}
                {typeof liveMetrics.etaSec === 'number' && liveMetrics.etaSec >= 0
                  ? ` · ~${formatDurationShort(liveMetrics.etaSec)}`
                  : ''}
              </span>
            </div>
          </div>
        </div>
      )}

      {!busy && effectiveGateBlocked && effectiveGateReasons.length > 0 && (
        <div
          className="rounded-xl bg-rose-950/35 border border-rose-500/40 p-3 space-y-2"
          data-testid="refpack-quality-gate-blocked"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-bold text-rose-100">
                {t(
                  'Paquete bloqueado por Quality Gate (no apto para IA externa)',
                  'Pack blocked by Quality Gate (not ready for external AI)'
                )}
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-rose-200">
                {effectiveGateReasons.slice(0, 5).map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
            </div>
          </div>
          {effectiveDiagnosticUrl && (
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-rose-500/20">
              <button
                type="button"
                disabled={downloadingKey === 'refpack-diagnostic'}
                onClick={() =>
                  void onVerifiedDownload(
                    effectiveDiagnosticUrl,
                    'reference_pack_v3_DIAGNOSTIC_INCOMPLETE.zip',
                    'refpack-diagnostic'
                  )
                }
                className="min-h-8 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-[11px] font-semibold text-amber-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {downloadingKey === 'refpack-diagnostic' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-amber-300" />
                )}
                <span>{t('Descargar diagnóstico incompleto (.ZIP)', 'Download incomplete diagnostics (.ZIP)')}</span>
              </button>
              <span className="text-[10px] text-zinc-400">
                {t(
                  'Solo para depuración técnica; no adjuntar como paquete válido.',
                  'For technical debugging only; do not attach as a valid pack.'
                )}
              </span>
            </div>
          )}
        </div>
      )}

      {!busy && existingInfo && !effectiveGateBlocked && (
        <p className="text-[11px] font-mono text-zinc-300">
          {t(
            `Pack V3 verificado (${existingInfo.profile}): ${existingInfo.scenesCount} escenas · ${existingInfo.framesCount} frames · ${existingInfo.sheetsCount} mosaicos`,
            `Verified V3 pack (${existingInfo.profile}): ${existingInfo.scenesCount} scenes · ${existingInfo.framesCount} frames · ${existingInfo.sheetsCount} contact sheets`
          )}
          {typeof existingInfo.coveragePct === 'number'
            ? t(` · cobertura ${existingInfo.coveragePct}%`, ` · coverage ${existingInfo.coveragePct}%`)
            : ''}
          {typeof existingInfo.maxGapSec === 'number'
            ? t(` (brecha máx. ${existingInfo.maxGapSec}s)`, ` (max gap ${existingInfo.maxGapSec}s)`)
            : ''}{' '}
          · {(existingInfo.totalSizeBytes / (1024 * 1024)).toFixed(1)} MB
        </p>
      )}

      {!effectiveGateBlocked && showIndividualFiles && individualFiles.length > 0 && (
        <div className="p-2.5 rounded-xl bg-black/35 border border-white/[0.08] space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {priorityFiles.map((f) => (
              <button
                key={f.file}
                type="button"
                onClick={() => void onVerifiedDownload(f.downloadUrl, f.file, `rf-${f.file}`)}
                className="min-h-7 px-2 rounded-md bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.1] text-[10px] font-mono text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3 text-sky-400" />
                <span>{f.file}</span>
              </button>
            ))}
          </div>
          {sheetFiles.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/[0.06]">
              {sheetFiles.map((f) => {
                const label = f.file.replace('contact_sheets/', '');
                return (
                  <button
                    key={f.file}
                    type="button"
                    onClick={() => void onVerifiedDownload(f.downloadUrl, label, `rf-${f.file}`)}
                    className="min-h-7 px-2 rounded-md bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[10px] font-mono text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FileText className="w-3 h-3 text-emerald-400" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function CineStudioQaAndRepairV3Panel(props: {
  project: CineStudioProject;
  reimportingJson: boolean;
  onReimportJson: (rawJson: string) => Promise<boolean>;
  onCopyText: (text: string) => Promise<boolean>;
  onVerifiedDownload: (url: string, fileName: string, key: string) => Promise<void>;
  onNormalizeFraming?: (framingMode?: CineStudioReframeMode) => Promise<{ ok: boolean; error?: string }>;
  onAdaptVoiceAccent?: (targetVariant?: CineStudioDubbingVariant) => Promise<{ ok: boolean; error?: string }>;
  normalizingFraming?: boolean;
  adaptingVoiceAccent?: boolean;
  notify: (msg: string) => void;
}) {
  const {
    project,
    reimportingJson,
    onReimportJson,
    onCopyText,
    onVerifiedDownload,
    onNormalizeFraming,
    onAdaptVoiceAccent,
    normalizingFraming,
    adaptingVoiceAccent,
    notify,
  } = props;
  const { t } = useCineStudioLang();
  const report = project.errorReport;
  const [showDetails, setShowDetails] = useState(false);
  const [showReimport, setShowReimport] = useState(false);
  const [reimportText, setReimportText] = useState('');
  const [reportCopied, setReportCopied] = useState(false);
  const [repairCopied, setRepairCopied] = useState(false);
  const [repairBusy, setRepairBusy] = useState(false);

  if (!report) return null;

  const blockingIssues = report.issues.filter((i) => i.severity === 'error');
  const advisoryIssues = report.issues.filter((i) => i.severity !== 'error');
  const hasVoiceMismatch = report.issues.some((i) => i.code === 'VOICE_ACCENT_MISMATCH');
  const hasMixedFraming = report.issues.some((i) => i.code === 'MIXED_FRAMING_MODES');

  const detectedReimportVersion = (() => {
    const trimmed = reimportText.replace(/^\uFEFF/, '').trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      return detectCineStudioJsonSchemaVersion(parsed);
    } catch {
      return null;
    }
  })();

  const handleCopyQaJson = async () => {
    const ok = await onCopyText(JSON.stringify(report, null, 2));
    if (ok) {
      setReportCopied(true);
      window.setTimeout(() => setReportCopied(false), 2200);
      notify(t('Informe QA JSON copiado.', 'QA JSON report copied.'));
    }
  };

  const handleCopyRepairPrompt = async () => {
    if (repairBusy) return;
    setRepairBusy(true);
    try {
      const res = await fetch(
        `/api/cinestudio/projects/${encodeURIComponent(project.id)}/repair-prompt`,
        { cache: 'no-store' }
      );
      const data = (await res.json().catch(() => ({}))) as { prompt?: string; error?: string };
      if (!res.ok || !data.prompt) {
        notify(data.error || t('No se pudo construir el Prompt de Reparación.', 'Could not build the Repair Prompt.'));
        return;
      }
      const ok = await onCopyText(data.prompt);
      if (ok) {
        setRepairCopied(true);
        window.setTimeout(() => setRepairCopied(false), 2400);
        notify(
          t(
            'Prompt de Reparación V3 copiado. Pégalo en tu IA externa para corregir los errores.',
            'V3 Repair Prompt copied. Paste it into your external AI to fix the errors.'
          )
        );
      }
    } catch {
      notify(t('Error obteniendo el Prompt de Reparación.', 'Error fetching the Repair Prompt.'));
    } finally {
      setRepairBusy(false);
    }
  };

  const handleSubmitReimport = async () => {
    const trimmed = reimportText.trim();
    if (!trimmed) return;
    const ok = await onReimportJson(trimmed);
    if (ok) {
      setShowReimport(false);
      setReimportText('');
      notify(
        t(
          'JSON corregido aplicado (voces válidas reutilizadas).',
          'Corrected JSON applied (valid voices reused).'
        )
      );
    }
  };

  const safeBase = project.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24) || t('proyecto', 'project');

  return (
    <div className="rounded-2xl bg-[#0B0C13] border border-white/[0.08] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold uppercase ${
              report.status === 'ok'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                : report.status === 'warnings'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                  : 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
            }`}
          >
            {report.status === 'ok'
              ? 'QA OK'
              : report.status === 'warnings'
                ? t('Avisos', 'Warnings')
                : t('Bloqueado QA', 'QA Blocked')}
          </span>
          <h4 className="text-xs sm:text-sm font-bold text-white truncate">
            {t(
              `Quality Gate V${report.reportVersion} (Esquema V${report.schemaVersion})`,
              `Quality Gate V${report.reportVersion} (Schema V${report.schemaVersion})`
            )}
          </h4>
        </div>
        <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
          {report.summary.errorsCount} err · {report.summary.warningsCount}{' '}
          {t('avisos', 'warnings')}
          {typeof report.summary.infoCount === 'number' ? ` · ${report.summary.infoCount} info` : ''}
        </span>
      </div>

      {report.srtOnlyLimitedMode && (
        <div className="px-3 py-2 rounded-xl bg-amber-950/35 border border-amber-500/35 text-[11px] text-amber-100 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            {t(
              'Modo limitado sin paquete visual: las tomas no tienen verificación de fotogramas (unverified). Genera el Paquete Visual V3 arriba para máxima precisión.',
              'Limited mode without visual pack: shots have no frame verification (unverified). Generate the V3 Visual Pack above for maximum precision.'
            )}
          </span>
        </div>
      )}

      {report.storyCoverage && (
        <div className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.08] text-[11px] text-zinc-300 space-y-0.5">
          <p className="font-semibold text-zinc-200">
            {t(
              `Cobertura declarada (${report.storyCoverage.declaredBeatsCount} storyBeats · ${report.storyCoverage.hasResolutionInLastPart ? 'resolución declarada' : 'sin resolución final'}):`,
              `Declared coverage (${report.storyCoverage.declaredBeatsCount} storyBeats · ${report.storyCoverage.hasResolutionInLastPart ? 'resolution declared' : 'no final resolution'}):`
            )}
          </p>
          <p className="text-[10px] text-zinc-400">{report.storyCoverage.note}</p>
        </div>
      )}

      {report.reframingMetrics && report.reframingMetrics.totalShots > 0 && (
        <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-zinc-300">
          <span className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.08]">
            {t('Focus explícito', 'Explicit focus')}: {report.reframingMetrics.explicitFocusCount}/{report.reframingMetrics.totalShots}
          </span>
          <span className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.08]">
            {t('Fallback híbrido', 'Hybrid fallback')}: {report.reframingMetrics.hybridFallbackCount}
          </span>
          <span className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.08]">
            {t('Ocupación media', 'Avg occupancy')}: {Math.round(report.reframingMetrics.averageImageOccupancyRatio * 100)}%
          </span>
        </div>
      )}

      {report.postRenderQc && report.postRenderQc.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {report.postRenderQc.map((qc) => {
            const mbLabel =
              typeof qc.sizeBytes === 'number' && qc.sizeBytes > 0
                ? `${(qc.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                : '';
            const lufsLabel =
              typeof qc.measuredLufs === 'number'
                ? `${qc.measuredLufs.toFixed(1)} LUFS`
                : `${qc.targetLufs} LUFS`;
            const tpLabel =
              typeof qc.measuredTruePeakDb === 'number'
                ? ` · ${qc.measuredTruePeakDb.toFixed(1)} dBTP`
                : '';
            return (
              <span
                key={`qc-p-${qc.partNumber}`}
                className={`px-2 py-1 rounded-lg border font-mono text-[10px] ${
                  qc.passed
                    ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-200'
                    : 'bg-amber-500/10 border-amber-400/30 text-amber-200'
                }`}
              >
                P{qc.partNumber}: {qc.width}×{qc.height} · {Math.round(qc.durationSec)}s
                {mbLabel ? ` · ${mbLabel}` : ''} · {lufsLabel}
                {tpLabel}
                {qc.blackFrameDetected ? t(' · Negro', ' · Black') : ''}
                {qc.freezeDetected ? ' · Freeze' : ''}
                {qc.silenceDetected ? t(' · Silencio', ' · Silence') : ''}
              </span>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={repairBusy}
          onClick={() => void handleCopyRepairPrompt()}
          className={`min-h-9 px-3 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
            repairCopied
              ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
              : 'bg-sky-600/25 hover:bg-sky-600/35 border-sky-400/40 text-sky-100'
          }`}
        >
          {repairBusy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : repairCopied ? (
            <Check className="w-3.5 h-3.5" />
          ) : (
            <Wrench className="w-3.5 h-3.5" />
          )}
          <span>
            {repairCopied
              ? t('Prompt reparación copiado', 'Repair prompt copied')
              : t('Copiar Prompt de Reparación', 'Copy Repair Prompt')}
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            void onVerifiedDownload(
              `/api/cinestudio/projects/${encodeURIComponent(project.id)}/repair-prompt?download=1`,
              `PROMPT_REPARACION_${safeBase}.md`,
              'repair-md'
            )
          }
          className="min-h-9 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t('Reparación (.md)', 'Repair (.md)')}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleCopyQaJson()}
          className="min-h-9 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          {reportCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{reportCopied ? t('QA copiado', 'QA copied') : 'QA JSON'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowReimport((v) => !v)}
          className="min-h-9 px-3 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-400/40 text-xs font-bold text-emerald-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{t('Reimportar JSON', 'Reimport JSON')}</span>
        </button>

        {hasVoiceMismatch && onAdaptVoiceAccent && (
          <button
            type="button"
            disabled={adaptingVoiceAccent}
            onClick={() =>
              void onAdaptVoiceAccent(project.dubbingVariant).then((res) => {
                if (res.ok) notify(t('Voz adaptada al acento y locuciones actualizadas.', 'Voice adapted to accent and voiceovers updated.'));
                else if (res.error) notify(res.error);
              })
            }
            className="min-h-9 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-xs font-bold text-amber-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {adaptingVoiceAccent && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{t('Adaptar voz al acento', 'Adapt voice accent')}</span>
          </button>
        )}

        {hasMixedFraming && onNormalizeFraming && (
          <button
            type="button"
            disabled={normalizingFraming}
            onClick={() =>
              void onNormalizeFraming(project.reframeMode).then((res) => {
                if (res.ok) notify(t('Encuadre global normalizado en todas las escenas.', 'Global framing normalized across all scenes.'));
                else if (res.error) notify(res.error);
              })
            }
            className="min-h-9 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-xs font-bold text-amber-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {normalizingFraming && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{t('Normalizar encuadre global', 'Normalize global framing')}</span>
          </button>
        )}

        {report.issues.length > 0 && (
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="min-h-9 px-2.5 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>
              {showDetails
                ? t('Ocultar', 'Hide')
                : t(`Ver ${report.issues.length} incidencias`, `View ${report.issues.length} issues`)}
            </span>
          </button>
        )}
      </div>

      {blockingIssues.length > 0 && (
        <div
          className="rounded-xl bg-rose-950/35 border border-rose-500/40 p-3 space-y-2"
          data-testid="qa-blocking-errors"
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-200">
            {t(
              `Errores bloqueantes (${blockingIssues.length}) — impiden exportar hasta corregirse`,
              `Blocking errors (${blockingIssues.length}) — block export until fixed`
            )}
          </p>
          <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
            {blockingIssues.map((issue, idx) => (
              <div
                key={`block-${issue.segmentId}-${issue.code}-${idx}`}
                className="p-2 rounded-lg bg-black/35 border border-rose-500/35 text-[11px] text-rose-100 space-y-0.5"
              >
                <p className="font-mono font-bold">
                  P{issue.part} · {issue.segmentId} · {issue.code}
                  {issue.timestamp ? ` · ${issue.timestamp}` : ''}
                </p>
                <p>{issue.message}</p>
                <p className="text-rose-200/80">{t('Sugerencia', 'Suggestion')}: {issue.suggestedAction}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {showDetails && advisoryIssues.length > 0 && (
        <div className="space-y-1.5" data-testid="qa-advisory-warnings">
          <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            {t(
              `Avisos y recomendaciones (${advisoryIssues.length}) — no bloquean exportación`,
              `Warnings and recommendations (${advisoryIssues.length}) — do not block export`
            )}
          </p>
          <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
            {advisoryIssues.map((issue, idx) => (
              <div
                key={`adv-${issue.segmentId}-${issue.code}-${idx}`}
                className={`p-2.5 rounded-lg border text-[11px] space-y-0.5 ${
                  issue.severity === 'warning'
                    ? 'bg-amber-950/25 border-amber-500/30 text-amber-100'
                    : 'bg-sky-950/25 border-sky-500/30 text-sky-100'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono font-bold">
                    P{issue.part} · {issue.segmentId} · {issue.code}
                    {issue.timestamp ? ` · ${issue.timestamp}` : ''}
                  </p>
                  {issue.code === 'VOICE_ACCENT_MISMATCH' && onAdaptVoiceAccent && (
                    <button
                      type="button"
                      disabled={adaptingVoiceAccent}
                      onClick={() =>
                        void onAdaptVoiceAccent(project.dubbingVariant).then((res) => {
                          if (res.ok) notify(t('Voz adaptada al acento.', 'Voice adapted to accent.'));
                          else if (res.error) notify(res.error);
                        })
                      }
                      className="min-h-7 px-2 rounded bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/45 text-[10px] font-bold text-amber-100 cursor-pointer"
                    >
                      {t('Adaptar voz al acento', 'Adapt voice accent')}
                    </button>
                  )}
                  {issue.code === 'MIXED_FRAMING_MODES' && onNormalizeFraming && (
                    <button
                      type="button"
                      disabled={normalizingFraming}
                      onClick={() =>
                        void onNormalizeFraming(project.reframeMode).then((res) => {
                          if (res.ok) notify(t('Encuadre global normalizado.', 'Global framing normalized.'));
                          else if (res.error) notify(res.error);
                        })
                      }
                      className="min-h-7 px-2 rounded bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/45 text-[10px] font-bold text-amber-100 cursor-pointer"
                    >
                      {t('Normalizar encuadre global', 'Normalize global framing')}
                    </button>
                  )}
                </div>
                <p>{issue.message}</p>
                <p className="text-zinc-300">{t('Sugerencia', 'Suggestion')}: {issue.suggestedAction}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {showReimport && (
        <div className="pt-2 border-t border-white/[0.08] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-2">
              <span>{t('Pega o sube JSON V1/V2/V3 corregido', 'Paste or upload corrected V1/V2/V3 JSON')}</span>
              {detectedReimportVersion && (
                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 font-mono text-[10px] text-sky-200">
                  {t(`Detectado V${detectedReimportVersion}`, `Detected V${detectedReimportVersion}`)}
                </span>
              )}
            </span>
            <label className="min-h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{t('Cargar .json', 'Load .json')}</span>
              <input
                type="file"
                accept=".json,.txt,application/json"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    if (file.size > 520_000) {
                      notify(t('Archivo JSON demasiado grande (máximo 520 KB).', 'JSON file is too large (max 520 KB).'));
                    } else {
                      void file.text().then((txt) => setReimportText(txt));
                    }
                  }
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          <textarea
            value={reimportText}
            onChange={(e) => setReimportText(e.target.value)}
            rows={5}
            placeholder={t('Pega aquí el JSON V3 (o V1/V2) corregido...', 'Paste the corrected V3 (or V1/V2) JSON here...')}
            className="w-full rounded-xl bg-black/50 border border-white/[0.12] focus:border-emerald-400/60 p-3 text-xs font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowReimport(false)}
              className="min-h-9 px-3 rounded-lg bg-white/[0.05] text-xs font-semibold text-zinc-300 cursor-pointer"
            >
              {t('Cancelar', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={reimportingJson || !reimportText.trim()}
              onClick={() => void handleSubmitReimport()}
              className="min-h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              {reimportingJson && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{reimportingJson ? t('Aplicando…', 'Applying…') : t('Aplicar JSON corregido', 'Apply corrected JSON')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function CineStudioSafeZoneOverlay(props: {
  scene: CineStudioSceneClip | null;
  visible: boolean;
}) {
  const { scene, visible } = props;
  if (!visible) return null;

  const focus = scene?.focus;
  const resolved = resolveFocusCenterX(focus);
  const focusY = typeof focus?.y === 'number' ? Math.max(0.1, Math.min(0.9, focus.y)) : 0.45;

  return (
    <div
      className="absolute inset-0 pointer-events-none z-20"
      aria-hidden="true"
      data-testid="cinestudio-safezone-overlay"
    >
      {/* Top TikTok/Reels safe margin (12%) */}
      <div className="absolute inset-x-0 top-0 h-[12%] bg-rose-500/12 border-b border-dashed border-rose-400/50" />
      {/* Bottom TikTok/Reels HUD margin (22%) */}
      <div className="absolute inset-x-0 bottom-0 h-[22%] bg-rose-500/12 border-t border-dashed border-rose-400/50" />
      {/* Right TikTok action buttons column (16%) */}
      <div className="absolute right-0 top-[12%] bottom-[22%] w-[16%] bg-amber-500/10 border-l border-dashed border-amber-400/45" />
      {/* Focus target crosshair */}
      <div
        style={{ left: `${Math.round(resolved.x * 100)}%`, top: `${Math.round(focusY * 100)}%` }}
        className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5"
      >
        <Crosshair className="w-5 h-5 text-emerald-300 drop-shadow" />
        <span className="px-1.5 py-0.5 rounded bg-black/75 border border-emerald-400/50 font-mono text-[9px] text-emerald-200 whitespace-nowrap">
          {focus?.type || 'focus'} · x={resolved.x.toFixed(2)}
        </span>
      </div>
    </div>
  );
}

function formatSelectiveClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function CineStudioSelectivePreviewPanel(props: {
  project: CineStudioProject;
  activePartIndex?: number;
  notify: (msg: string) => void;
  onProjectUpdated: (project: CineStudioProject) => void;
}) {
  const { project, activePartIndex, notify, onProjectUpdated } = props;
  const { t } = useCineStudioLang();
  const [expanded, setExpanded] = useState(false);
  const [busyBatch, setBusyBatch] = useState(false);
  const [busySceneId, setBusySceneId] = useState<string | null>(null);
  const [verifyingSceneId, setVerifyingSceneId] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const allScenes = project.scenes || [];
  const visibleScenes =
    typeof activePartIndex === 'number'
      ? allScenes.filter((s) => s.partIndex === activePartIndex)
      : allScenes;
  const verifiedCount = allScenes.filter((s) => isVerifiedShotStatus(s.verification?.status)).length;
  const unverifiedCount = Math.max(0, allScenes.length - verifiedCount);

  const handleExtractPreviews = async (sceneIds?: string[]) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setErrMsg(null);
    if (sceneIds && sceneIds.length === 1) {
      setBusySceneId(sceneIds[0]);
    } else {
      setBusyBatch(true);
    }

    try {
      const res = await fetch(
        `/api/cinestudio/projects/${encodeURIComponent(project.id)}/selective-preview`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sceneIds }),
          signal: ctrl.signal,
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        project?: CineStudioProject;
        succeededCount?: number;
        failedCount?: number;
        error?: string;
      };
      if (!res.ok || !data.project) {
        const msg =
          data.error ||
          t(
            'No se pudieron previsualizar los segmentos seleccionados.',
            'Could not preview the selected segments.'
          );
        setErrMsg(msg);
        notify(msg);
        return;
      }
      onProjectUpdated(data.project);
      setExpanded(true);
      notify(
        t(
          `Vista selectiva lista: ${data.succeededCount ?? 0} fotogramas extraídos sin analizar toda la película.`,
          `Selective preview ready: ${data.succeededCount ?? 0} frames extracted without analyzing the whole movie.`
        )
      );
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') {
        setErrMsg(t('Error extrayendo fotogramas selectivos.', 'Error extracting selective frames.'));
      }
    } finally {
      setBusyBatch(false);
      setBusySceneId(null);
    }
  };

  const handleVerifyScene = async (
    scene: CineStudioSceneClip,
    payload: { verified: boolean; focalPanRatio?: number }
  ) => {
    setVerifyingSceneId(scene.id);
    setErrMsg(null);
    try {
      const res = await fetch(
        `/api/cinestudio/projects/${encodeURIComponent(project.id)}/scenes/${encodeURIComponent(scene.id)}/verify`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        project?: CineStudioProject;
        error?: string;
      };
      if (!res.ok || !data.project) {
        notify(
          data.error ||
            t(
              'No se pudo actualizar la verificación del segmento.',
              'Could not update segment verification.'
            )
        );
        return;
      }
      onProjectUpdated(data.project);
    } catch {
      notify(t('Error guardando la verificación selectiva.', 'Error saving selective verification.'));
    } finally {
      setVerifyingSceneId(null);
    }
  };

  const renderStatusLabel = (status?: string) => {
    if (status === 'frame_verified') return { label: t('Frame verificado', 'Frame verified'), cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40' };
    if (status === 'selective_verified') return { label: t('Verificado selectivo', 'Selectively verified'), cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40' };
    if (status === 'research_inferred') return { label: t('Investigación IA (sin verificar)', 'AI research (unverified)'), cls: 'bg-sky-500/15 text-sky-200 border-sky-400/35' };
    if (status === 'srt_inferred') return { label: t('Basado en SRT (sin verificar)', 'SRT-based (unverified)'), cls: 'bg-amber-500/15 text-amber-200 border-amber-400/35' };
    return { label: t('Sin verificar', 'Unverified'), cls: 'bg-zinc-500/15 text-zinc-300 border-white/15' };
  };

  return (
    <div
      className="rounded-xl bg-[#07080D] border border-white/[0.1] p-3.5 space-y-3"
      data-testid="cinestudio-selective-preview-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Eye className="w-4 h-4 text-emerald-400 shrink-0" />
            <h4 className="text-xs sm:text-sm font-bold text-white">
              {t(
                'Previsualización y verificación selectiva (opcional)',
                'Selective preview & verification (optional)'
              )}
            </h4>
          </div>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            {t(
              'Inspecciona solo los segmentos que elijas sin descargar ni analizar toda la película.',
              'Inspect only the segments you pick without downloading or analyzing the whole movie.'
            )}{' '}
            <span className="text-emerald-300 font-semibold">
              {t(`${verifiedCount} verificados`, `${verifiedCount} verified`)}
            </span>{' '}
            ·{' '}
            <span className="text-amber-200 font-semibold">
              {t(`${unverifiedCount} sin verificar`, `${unverifiedCount} unverified`)}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyBatch || visibleScenes.length === 0}
            onClick={() => void handleExtractPreviews(visibleScenes.map((s) => s.id))}
            className="min-h-9 px-3 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-400/40 disabled:opacity-45 text-xs font-bold text-emerald-100 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {busyBatch ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
            <span>
              {busyBatch
                ? t('Extrayendo fotogramas…', 'Extracting frames…')
                : t(
                    `Previsualizar ${visibleScenes.length} segmentos de esta parte`,
                    `Preview ${visibleScenes.length} segments in this part`
                  )}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="min-h-9 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>{expanded ? t('Ocultar lista', 'Hide list') : t('Ver segmentos', 'View segments')}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {errMsg && (
        <p className="px-3 py-2 rounded-lg bg-rose-500/12 border border-rose-400/35 text-xs text-rose-200">
          {errMsg}
        </p>
      )}

      {expanded && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {visibleScenes.map((sc) => {
            const isVerified = isVerifiedShotStatus(sc.verification?.status);
            const badge = renderStatusLabel(sc.verification?.status);
            const thumb = sc.selectivePreviewUrl || sc.thumbnailDataUrl;
            const isBusyOne = busySceneId === sc.id;
            const isVerifying = verifyingSceneId === sc.id;
            return (
              <div
                key={sc.id}
                className="rounded-xl bg-[#0D0F18] border border-white/[0.08] p-2.5 flex flex-col gap-2"
              >
                <div className="flex items-start gap-2.5">
                  <div className="w-24 h-14 rounded-lg bg-black/60 border border-white/[0.08] overflow-hidden shrink-0 flex items-center justify-center">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={t(`Fotograma ${sc.id}`, `Frame ${sc.id}`)}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-[10px] text-zinc-500 px-1 text-center">
                        {t('Sin vista previa', 'No preview')}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-mono text-[11px] font-bold text-white">
                        {formatSelectiveClock(sc.sourceStartSec)} · {sc.sourceDurationSec.toFixed(1)}s
                      </span>
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-300 line-clamp-2">
                      {sc.narrationText || sc.subtitleText || sc.visuals?.[0]?.visualIntent || sc.id}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-white/[0.06]">
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { label: t('Izq', 'Left'), ratio: 0.25 },
                        { label: t('Centro', 'Center'), ratio: 0.5 },
                        { label: t('Der', 'Right'), ratio: 0.75 },
                      ] as const
                    ).map((pos) => {
                      const activePos = Math.abs((sc.focalPanRatio ?? 0.5) - pos.ratio) < 0.14;
                      return (
                        <button
                          key={pos.ratio}
                          type="button"
                          disabled={isVerifying}
                          onClick={() =>
                            void handleVerifyScene(sc, {
                              verified: isVerified,
                              focalPanRatio: pos.ratio,
                            })
                          }
                          className={`min-h-7 px-2 rounded text-[10px] font-semibold cursor-pointer ${
                            activePos
                              ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                              : 'bg-white/[0.04] hover:bg-white/[0.1] text-zinc-300 border border-white/[0.08]'
                          }`}
                        >
                          {pos.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusyOne || busyBatch}
                      onClick={() => void handleExtractPreviews([sc.id])}
                      className="min-h-7 px-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[10px] font-semibold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {isBusyOne ? <Loader2 className="w-3 h-3 animate-spin" /> : <Eye className="w-3 h-3" />}
                      <span>{t('Fotograma', 'Frame')}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isVerifying}
                      onClick={() => void handleVerifyScene(sc, { verified: !isVerified })}
                      className={`min-h-7 px-2.5 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                        isVerified
                          ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                          : 'bg-white/[0.06] hover:bg-emerald-500/15 border-white/[0.12] text-zinc-100'
                      }`}
                    >
                      {isVerifying ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Check className="w-3 h-3" />
                      )}
                      <span>{isVerified ? t('Verificado', 'Verified') : t('Marcar verificado', 'Mark verified')}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

