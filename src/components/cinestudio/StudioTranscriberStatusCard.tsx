import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, AudioLines, Check, Download, Loader2, RefreshCw } from 'lucide-react';

interface AllowlistedModel {
  id: 'base-q5_1' | 'small-q5_1' | 'large-v3-turbo-q5_0';
  fileName: string;
  label: string;
  approxSizeMb: number;
  recommended: boolean;
}

interface TranscriberStatusResponse {
  available: boolean;
  engine: 'whisper_cpp' | 'ffmpeg_whisper' | 'audio_aligner_only';
  binaryFound: boolean;
  modelFound: boolean;
  modelName: string | null;
  ffmpegWhisperSupported: boolean;
  allowlistedModels: AllowlistedModel[];
  installHint: string | null;
}

interface StudioTranscriberStatusCardProps {
  notify: (msg: string) => void;
}

function getModelShortLabel(model: AllowlistedModel): string {
  if (model.id === 'base-q5_1') return 'Base';
  if (model.id === 'small-q5_1') return 'Small';
  return 'Large-v3 Turbo (RAM/CPU alto)';
}

export const StudioTranscriberStatusCard: React.FC<StudioTranscriberStatusCardProps> = ({
  notify,
}) => {
  const [status, setStatus] = useState<TranscriberStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const statusAbortRef = useRef<AbortController | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      statusAbortRef.current?.abort();
      downloadAbortRef.current?.abort();
    };
  }, []);

  const loadStatus = useCallback(async () => {
    statusAbortRef.current?.abort();
    const ac = new AbortController();
    statusAbortRef.current = ac;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/cinestudio/transcriber/status', {
        cache: 'no-store',
        signal: ac.signal,
      });
      if (!res.ok) {
        if (mountedRef.current) {
          setErrorMsg(`No se pudo comprobar el estado (HTTP ${res.status}).`);
        }
        return;
      }
      const data = (await res.json()) as TranscriberStatusResponse;
      if (mountedRef.current) {
        setStatus(data);
        setErrorMsg(null);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      if (mountedRef.current) {
        setErrorMsg('Error de red al comprobar el motor de subtítulos.');
      }
    } finally {
      if (mountedRef.current && statusAbortRef.current === ac) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleDownloadModel = useCallback(
    async (modelId: AllowlistedModel['id']) => {
      downloadAbortRef.current?.abort();
      const ac = new AbortController();
      downloadAbortRef.current = ac;
      setDownloadingId(modelId);
      try {
        const res = await fetch('/api/cinestudio/transcriber/download-model', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ modelId }),
          signal: ac.signal,
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          status?: TranscriberStatusResponse;
        };
        if (!mountedRef.current) return;
        if (!res.ok || !data.ok) {
          notify(data.error || 'No se pudo descargar el modelo Whisper.');
          return;
        }
        if (data.status) setStatus(data.status);
        setErrorMsg(null);
        notify('Modelo Whisper descargado y activado.');
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (mountedRef.current) {
          notify('Error de red al descargar el modelo Whisper.');
        }
      } finally {
        if (mountedRef.current && downloadAbortRef.current === ac) {
          setDownloadingId(null);
        }
      }
    },
    [notify]
  );

  if (loading && !status) {
    return (
      <div className="rounded-xl bg-[#08090F] border border-white/[0.08] px-3.5 py-2.5 flex items-center gap-2 text-xs text-zinc-400">
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        <span>Comprobando motor de subtitulado directo desde el audio…</span>
      </div>
    );
  }

  if (!status && errorMsg) {
    return (
      <div className="rounded-xl bg-amber-950/25 border border-amber-400/30 px-3.5 py-2.5 flex items-center justify-between gap-2.5">
        <div className="flex items-start gap-2 min-w-0">
          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-100 leading-snug">{errorMsg}</p>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading}
          className="min-h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>Reintentar</span>
        </button>
      </div>
    );
  }

  if (!status) return null;

  const isWhisperReady = status.available;
  const needsModelOnly = !status.available && (status.binaryFound || status.ffmpegWhisperSupported);
  const engineTitle =
    status.engine === 'whisper_cpp'
      ? `Whisper.cpp activo (${status.modelName || 'modelo cargado'})`
      : status.engine === 'ffmpeg_whisper'
        ? `FFmpeg Whisper activo (${status.modelName || 'modelo cargado'})`
        : 'Alineación de audio FFmpeg activa (sin Whisper.cpp en este servidor)';

  const engineDesc = isWhisperReady
    ? 'Los clips virales se transcriben directamente desde el audio real con subtítulos dinámicos palabra a palabra.'
    : needsModelOnly
      ? 'Binario detectado. Descarga un modelo oficial para activar transcripción directa palabra a palabra.'
      : 'Los subtítulos se sincronizan automáticamente con las ventanas reales de voz del clip (silencedetect). Para transcripción directa añade whisper-cli al servidor.';

  return (
    <div
      className={`rounded-xl border px-3.5 py-3 flex flex-col gap-2.5 ${
        isWhisperReady
          ? 'bg-emerald-950/25 border-emerald-400/30'
          : 'bg-[#08090F] border-white/[0.09]'
      }`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
              isWhisperReady ? 'bg-emerald-500/20 text-emerald-300' : 'bg-sky-500/15 text-sky-300'
            }`}
          >
            {isWhisperReady ? <Check className="w-4 h-4" /> : <AudioLines className="w-4 h-4" />}
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-bold text-white leading-snug">{engineTitle}</p>
            <p className="text-[11px] text-zinc-400 leading-relaxed">{engineDesc}</p>
            {errorMsg && (
              <p className="text-[11px] text-amber-300 leading-snug">{errorMsg}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading}
          aria-label="Actualizar estado del motor de subtítulos"
          className="min-h-8 min-w-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-zinc-300 cursor-pointer shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {needsModelOnly && status.allowlistedModels.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-0.5">
          {status.allowlistedModels.map((model) => {
            const busy = downloadingId === model.id;
            return (
              <button
                key={model.id}
                type="button"
                disabled={downloadingId !== null}
                onClick={() => void handleDownloadModel(model.id)}
                className={`min-h-9 px-3 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  model.recommended
                    ? 'bg-emerald-600/90 hover:bg-emerald-500 border-emerald-400/50 text-white'
                    : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.12] text-zinc-200'
                }`}
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>
                  {busy
                    ? `Descargando ${model.approxSizeMb} MB…`
                    : `${getModelShortLabel(model)} (~${model.approxSizeMb} MB)`}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
