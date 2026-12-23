import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crosshair,
  Download,
  FileArchive,
  FileText,
  Loader2,
  SlidersHorizontal,
  Square,
  Upload,
  Wrench,
} from 'lucide-react';
import type { CineStudioProject, CineStudioSceneClip } from '../../../shared/cineStudioTypes';
import {
  detectCineStudioJsonSchemaVersion,
  resolveFocusCenterX,
  CINESTUDIO_V3_REFPACK_PROFILES,
  normalizeRefPackProfile,
  type CineStudioV3RefPackManifest,
  type CineStudioV3RefPackProfile,
} from '../../../shared/cineStudioV3';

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

export function CineStudioSrtOffsetPanel(props: {
  srtText?: string;
  offsetMs: number;
  driftRatio: number;
  onChangeOffsetMs: (val: number) => void;
  onChangeDriftRatio: (val: number) => void;
  videoDurationMs?: number;
}) {
  const { srtText, offsetMs, driftRatio, onChangeOffsetMs, onChangeDriftRatio, videoDurationMs } =
    props;
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<SrtOffsetPreviewResult | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!srtText || !srtText.trim()) return null;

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
        setErrMsg(data.error || 'No se pudo previsualizar la alineación SRT.');
        return;
      }
      setPreview(data.preview);
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') {
        setErrMsg('Error consultando la alineación SRT.');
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
        <span className="inline-flex items-center gap-1.5">
          <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
          <span>Alineación SRT (Offset: {offsetMs >= 0 ? `+${offsetMs}` : offsetMs} ms)</span>
        </span>
        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>

      {open && (
        <div className="space-y-2 pt-1 border-t border-white/[0.06]">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="srt-offset-ms">
                Offset (ms)
              </label>
              <input
                id="srt-offset-ms"
                type="number"
                step={100}
                min={-600000}
                max={600000}
                value={offsetMs}
                onChange={(e) => onChangeOffsetMs(Math.round(Number(e.target.value) || 0))}
                className="w-full min-h-8 px-2 rounded-lg bg-[#07080D] border border-white/[0.12] text-xs font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="srt-drift-ratio">
                Deriva (1.0 = sin deriva)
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
                  onChangeDriftRatio(Number.isFinite(val) && val > 0 ? val : 1.0);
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
                <span>Comprobar puntos</span>
              </button>
            </div>
          </div>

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
  const [profile, setProfile] = useState<CineStudioV3RefPackProfile>('balanced');
  const [budgetMb, setBudgetMb] = useState<number>(30);
  const [rangeStartSec, setRangeStartSec] = useState<string>('');
  const [rangeEndSec, setRangeEndSec] = useState<string>('');
  const [refineStartSec, setRefineStartSec] = useState<string>('');
  const [refineEndSec, setRefineEndSec] = useState<string>('');
  const [refineStepSec, setRefineStepSec] = useState<number>(0.75);
  const [busy, setBusy] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressMsg, setProgressMsg] = useState('');
  const [generated, setGenerated] = useState<GeneratedRefPackPayload | null>(null);
  const [showIndividualFiles, setShowIndividualFiles] = useState(false);
  const pollTimerRef = useRef<number | null>(null);
  const genAbortRef = useRef<AbortController | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const existingInfo = project.referencePackInfo;
  const encodedId = encodeURIComponent(project.id);
  const buildFileUrl = (file: string) =>
    `/api/cinestudio/projects/${encodedId}/reference-pack/file?file=${encodeURIComponent(file)}&download=1`;

  type RefPackStatusResponse = {
    status?: 'idle' | 'generating' | 'completed' | 'failed' | 'cancelled';
    progressPct?: number;
    message?: string;
    error?: string;
    manifest?: GeneratedRefPackPayload['manifest'];
    primaryZipUrl?: string;
    volumes?: GeneratedRefPackPayload['volumes'];
    individualFiles?: GeneratedRefPackPayload['individualFiles'];
  };

  const attachStatusPolling = (notifyOnComplete: boolean) => {
    stopPolling();
    pollTimerRef.current = window.setInterval(() => {
      void fetch(`/api/cinestudio/projects/${encodedId}/reference-pack/status`, {
        cache: 'no-store',
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: RefPackStatusResponse | null) => {
          if (!d) return;
          if (typeof d.progressPct === 'number') setProgressPct(d.progressPct);
          if (d.message) setProgressMsg(d.message);

          if (d.status === 'completed' && d.manifest && d.primaryZipUrl) {
            stopPolling();
            setGenerated({
              manifest: d.manifest,
              primaryZipUrl: d.primaryZipUrl,
              volumes: d.volumes || [],
              individualFiles: d.individualFiles || [],
            });
            setProgressPct(100);
            setProgressMsg(
              `Paquete V3 listo: ${d.manifest.counts.frames} frames · ${d.manifest.counts.sheets} contact sheets (${(d.manifest.totalSizeBytes / (1024 * 1024)).toFixed(1)} MB)`
            );
            setBusy(false);
            if (notifyOnComplete) {
              notify(
                'Paquete Visual de Referencia V3 listo para descargar y adjuntar a tu IA externa.'
              );
            }
          } else if (d.status === 'failed') {
            stopPolling();
            setBusy(false);
            notify(d.error || d.message || 'No se pudo generar el Paquete Visual V3.');
          } else if (d.status === 'cancelled') {
            stopPolling();
            setBusy(false);
            setProgressMsg('Generación cancelada.');
          }
        })
        .catch(() => {});
    }, 1000);
  };

  useEffect(() => {
    genAbortRef.current?.abort();
    stopPolling();
    setGenerated(null);
    setBusy(false);
    setProgressPct(0);
    setProgressMsg('');
    setShowIndividualFiles(false);

    let active = true;
    void fetch(`/api/cinestudio/projects/${encodedId}/reference-pack/status`, {
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: RefPackStatusResponse | null) => {
        if (!active || !d) return;
        if (d.status === 'generating') {
          setBusy(true);
          setProgressPct(typeof d.progressPct === 'number' ? d.progressPct : 10);
          setProgressMsg(d.message || 'Generando paquete visual de referencia V3...');
          attachStatusPolling(true);
        } else if (d.status === 'completed' && d.manifest && d.primaryZipUrl) {
          setGenerated({
            manifest: d.manifest,
            primaryZipUrl: d.primaryZipUrl,
            volumes: d.volumes || [],
            individualFiles: d.individualFiles || [],
          });
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, encodedId]);

  useEffect(() => {
    return () => {
      stopPolling();
      genAbortRef.current?.abort();
    };
  }, []);

  const volumes =
    generated?.volumes ||
    (existingInfo?.splitVolumes || []).map((v) => ({
      ...v,
      downloadUrl: buildFileUrl(v.fileName),
    }));

  const individualFiles =
    generated?.individualFiles ||
    (existingInfo?.files || []).map((f) => ({
      file: f,
      downloadUrl: buildFileUrl(f),
    }));

  const handleGenerate = async () => {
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
      notify('El segundo final ("Hasta") debe ser mayor que el inicial ("Desde").');
      return;
    }
    if ((refineStartNum !== undefined) !== (refineEndNum !== undefined)) {
      notify('Indica tanto inicio como fin para el refinamiento puntual.');
      return;
    }
    if (
      refineStartNum !== undefined &&
      refineEndNum !== undefined &&
      Number.isFinite(refineStartNum) &&
      Number.isFinite(refineEndNum) &&
      refineEndNum <= refineStartNum
    ) {
      notify('El fin del refinamiento debe ser mayor que su inicio.');
      return;
    }

    genAbortRef.current?.abort();
    const ctrl = new AbortController();
    genAbortRef.current = ctrl;
    setBusy(true);
    setProgressPct(4);
    setProgressMsg('Iniciando paquete visual de referencia V3...');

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
      };
      if (!res.ok) {
        stopPolling();
        setBusy(false);
        notify(data.error || 'No se pudo iniciar el Paquete Visual V3.');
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
        setProgressPct(100);
        setProgressMsg(
          `Paquete V3 listo: ${data.manifest.counts.frames} frames · ${data.manifest.counts.sheets} contact sheets (${(data.manifest.totalSizeBytes / (1024 * 1024)).toFixed(1)} MB)`
        );
        setBusy(false);
        notify('Paquete Visual de Referencia V3 listo para descargar y adjuntar a tu IA externa.');
        return;
      }
      attachStatusPolling(true);
    } catch (e) {
      stopPolling();
      setBusy(false);
      if ((e as Error)?.name !== 'AbortError') {
        notify('Error iniciando el Paquete Visual V3.');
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
    setProgressMsg('Generación cancelada.');
    notify('Generación de paquete visual cancelada.');
  };

  const priorityFiles = individualFiles.filter((f) =>
    [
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

  return (
    <div className="pt-3 border-t border-white/[0.08] space-y-3">
      <div className="space-y-1">
        <span className="text-xs font-bold text-white block">
          Paquete para IA externa (CineStudio V3)
        </span>
        <span className="text-[11px] text-zinc-300 block">
          Adjunta el paquete descargado a tu IA externa y descarga el JSON que te devuelva.
        </span>
      </div>

      <details className="rounded-xl bg-[#07080D]/70 border border-white/[0.08] px-3 py-2">
        <summary className="text-[11px] font-semibold text-zinc-300 hover:text-white cursor-pointer">
          Opciones avanzadas del paquete (perfil, presupuesto, rangos y refinamiento)
        </summary>
        <div className="space-y-2.5 pt-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="refpack-profile">
                Perfil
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
                <option value="compact">Compacto (10–20 MB)</option>
                <option value="balanced">Equilibrado (recomendado · 20–40 MB)</option>
                <option value="detailed">Detallado (40–80 MB)</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="refpack-budget">
                Límite por ZIP (MB)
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
                Desde (s, opcional)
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
                Hasta (s, opcional)
              </label>
              <input
                id="refpack-range-end"
                type="number"
                min={1}
                placeholder="Final"
                value={rangeEndSec}
                onChange={(e) => setRangeEndSec(e.target.value)}
                className="w-full min-h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.12] text-[11px] font-mono text-white placeholder:text-zinc-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-white/[0.06]">
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="refpack-refine-start">
                Inicio refinamiento (s)
              </label>
              <input
                id="refpack-refine-start"
                type="number"
                min={0}
                placeholder="Ej: 120"
                value={refineStartSec}
                onChange={(e) => setRefineStartSec(e.target.value)}
                className="w-full min-h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.12] text-[11px] font-mono text-white placeholder:text-zinc-600"
              />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="refpack-refine-end">
                Fin refinamiento (s)
              </label>
              <input
                id="refpack-refine-end"
                type="number"
                min={1}
                placeholder="Ej: 145"
                value={refineEndSec}
                onChange={(e) => setRefineEndSec(e.target.value)}
                className="w-full min-h-9 px-2 rounded-lg bg-[#07080D] border border-white/[0.12] text-[11px] font-mono text-white placeholder:text-zinc-600"
              />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1" htmlFor="refpack-refine-step">
                Paso refinamiento (s)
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
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-2">
        {!busy ? (
          <button
            type="button"
            onClick={() => void handleGenerate()}
            className="min-h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <FileArchive className="w-4 h-4" />
            <span>
              {volumes.length > 0
                ? 'Regenerar paquete para IA externa'
                : 'Generar paquete para IA externa'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleCancel()}
            className="min-h-9 px-3.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-bold text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
            <span>Cancelar ({progressPct}%)</span>
          </button>
        )}

        {volumes.map((v) => (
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
                : 'Descargar Pack .ZIP'}{' '}
              ({(v.sizeBytes / (1024 * 1024)).toFixed(1)} MB)
            </span>
          </button>
        ))}

        {individualFiles.length > 0 && (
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
            <span>Archivos sueltos ({individualFiles.length})</span>
          </button>
        )}
      </div>

      {busy && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-zinc-300">
            <span className="truncate">{progressMsg}</span>
            <span className="font-mono text-emerald-300 shrink-0">{progressPct}%</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
            <div
              style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
              className="h-full bg-emerald-400 transition-all duration-300"
            />
          </div>
        </div>
      )}

      {!busy && existingInfo && (
        <p className="text-[11px] font-mono text-zinc-300">
          Último pack V3 ({existingInfo.profile}): {existingInfo.scenesCount} escenas ·{' '}
          {existingInfo.framesCount} frames · {existingInfo.sheetsCount} mosaicos
          {typeof existingInfo.coveragePct === 'number' ? ` · cobertura ${existingInfo.coveragePct}%` : ''}
          {typeof existingInfo.maxGapSec === 'number' ? ` (brecha máx. ${existingInfo.maxGapSec}s)` : ''} ·{' '}
          {(existingInfo.totalSizeBytes / (1024 * 1024)).toFixed(1)} MB
        </p>
      )}

      {showIndividualFiles && individualFiles.length > 0 && (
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
  notify: (msg: string) => void;
}) {
  const { project, reimportingJson, onReimportJson, onCopyText, onVerifiedDownload, notify } =
    props;
  const report = project.errorReport;
  const [showDetails, setShowDetails] = useState(false);
  const [showReimport, setShowReimport] = useState(false);
  const [reimportText, setReimportText] = useState('');
  const [reportCopied, setReportCopied] = useState(false);
  const [repairCopied, setRepairCopied] = useState(false);
  const [repairBusy, setRepairBusy] = useState(false);

  if (!report) return null;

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
      notify('Informe QA JSON copiado.');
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
        notify(data.error || 'No se pudo construir el Prompt de Reparación.');
        return;
      }
      const ok = await onCopyText(data.prompt);
      if (ok) {
        setRepairCopied(true);
        window.setTimeout(() => setRepairCopied(false), 2400);
        notify('Prompt de Reparación V3 copiado. Pégalo en tu IA externa para corregir los errores.');
      }
    } catch {
      notify('Error obteniendo el Prompt de Reparación.');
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
      notify('JSON corregido aplicado (voces válidas reutilizadas).');
    }
  };

  const safeBase = project.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24) || 'proyecto';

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
                ? 'Avisos'
                : 'Bloqueado QA'}
          </span>
          <h4 className="text-xs sm:text-sm font-bold text-white truncate">
            Quality Gate V{report.reportVersion} (Esquema V{report.schemaVersion})
          </h4>
        </div>
        <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
          {report.summary.errorsCount} err · {report.summary.warningsCount} avisos
          {typeof report.summary.infoCount === 'number' ? ` · ${report.summary.infoCount} info` : ''}
        </span>
      </div>

      {report.srtOnlyLimitedMode && (
        <div className="px-3 py-2 rounded-xl bg-amber-950/35 border border-amber-500/35 text-[11px] text-amber-100 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            Modo limitado sin paquete visual: las tomas no tienen verificación de fotogramas
            (unverified). Genera el Paquete Visual V3 arriba para máxima precisión.
          </span>
        </div>
      )}

      {report.storyCoverage && (
        <div className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.08] text-[11px] text-zinc-300 space-y-0.5">
          <p className="font-semibold text-zinc-200">
            Cobertura declarada ({report.storyCoverage.declaredBeatsCount} storyBeats ·{' '}
            {report.storyCoverage.hasResolutionInLastPart ? 'resolución declarada' : 'sin resolución final'}):
          </p>
          <p className="text-[10px] text-zinc-400">{report.storyCoverage.note}</p>
        </div>
      )}

      {report.reframingMetrics && report.reframingMetrics.totalShots > 0 && (
        <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-zinc-300">
          <span className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.08]">
            Focus explícito: {report.reframingMetrics.explicitFocusCount}/{report.reframingMetrics.totalShots}
          </span>
          <span className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.08]">
            Fallback híbrido: {report.reframingMetrics.hybridFallbackCount}
          </span>
          <span className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.08]">
            Ocupación media: {Math.round(report.reframingMetrics.averageImageOccupancyRatio * 100)}%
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
                {qc.blackFrameDetected ? ' · Negro' : ''}
                {qc.freezeDetected ? ' · Freeze' : ''}
                {qc.silenceDetected ? ' · Silencio' : ''}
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
          <span>{repairCopied ? 'Prompt reparación copiado' : 'Copiar Prompt de Reparación'}</span>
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
          <span>Reparación (.md)</span>
        </button>

        <button
          type="button"
          onClick={() => void handleCopyQaJson()}
          className="min-h-9 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          {reportCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{reportCopied ? 'QA copiado' : 'QA JSON'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowReimport((v) => !v)}
          className="min-h-9 px-3 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-400/40 text-xs font-bold text-emerald-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Reimportar JSON</span>
        </button>

        {report.issues.length > 0 && (
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="min-h-9 px-2.5 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{showDetails ? 'Ocultar' : `Ver ${report.issues.length} incidencias`}</span>
          </button>
        )}
      </div>

      {showDetails && report.issues.length > 0 && (
        <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
          {report.issues.map((issue, idx) => (
            <div
              key={`${issue.segmentId}-${issue.code}-${idx}`}
              className={`p-2.5 rounded-lg border text-[11px] space-y-0.5 ${
                issue.severity === 'error'
                  ? 'bg-rose-950/35 border-rose-500/35 text-rose-100'
                  : issue.severity === 'warning'
                    ? 'bg-amber-950/25 border-amber-500/30 text-amber-100'
                    : 'bg-sky-950/25 border-sky-500/30 text-sky-100'
              }`}
            >
              <p className="font-mono font-bold">
                P{issue.part} · {issue.segmentId} · {issue.code}
                {issue.timestamp ? ` · ${issue.timestamp}` : ''}
              </p>
              <p>{issue.message}</p>
              <p className="text-zinc-300">Sugerencia: {issue.suggestedAction}</p>
            </div>
          ))}
        </div>
      )}

      {showReimport && (
        <div className="pt-2 border-t border-white/[0.08] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-2">
              <span>Pega o sube JSON V1/V2/V3 corregido</span>
              {detectedReimportVersion && (
                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 font-mono text-[10px] text-sky-200">
                  Detectado V{detectedReimportVersion}
                </span>
              )}
            </span>
            <label className="min-h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Cargar .json</span>
              <input
                type="file"
                accept=".json,.txt,application/json"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    if (file.size > 520_000) {
                      notify('Archivo JSON demasiado grande (máximo 520 KB).');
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
            placeholder='Pega aquí el JSON V3 (o V1/V2) corregido...'
            className="w-full rounded-xl bg-black/50 border border-white/[0.12] focus:border-emerald-400/60 p-3 text-xs font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowReimport(false)}
              className="min-h-9 px-3 rounded-lg bg-white/[0.05] text-xs font-semibold text-zinc-300 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={reimportingJson || !reimportText.trim()}
              onClick={() => void handleSubmitReimport()}
              className="min-h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              {reimportingJson && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{reimportingJson ? 'Aplicando…' : 'Aplicar JSON corregido'}</span>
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
