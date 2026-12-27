import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, AudioLines, Check, Loader2, RefreshCw, Server } from 'lucide-react';
import { useCineStudioLang } from './cineStudioLangContext';

interface WhisperHttpHealth {
  configured: boolean;
  enabled: boolean;
  reachable: boolean;
  provider: 'http' | 'local' | 'auto';
  model: string;
  language: string;
  endpoint: string;
  timeoutMs: number;
  maxConcurrent: number;
  fallback: 'srt' | 'none';
  baseUrlHost: string | null;
  checkedAt: number;
  latencyMs: number | null;
  errorReason: string | null;
}

interface WhisperQueueSummary {
  maxConcurrent: number;
  activeCount: number;
  queuedCount: number;
  cacheHits: number;
  cacheMisses: number;
}

interface TranscriberStatusResponse {
  available: boolean;
  engine: 'whisper_http' | 'whisper_cpp' | 'ffmpeg_whisper' | 'audio_aligner_only';
  binaryFound: boolean;
  modelFound: boolean;
  modelName: string | null;
  provider?: 'http' | 'local' | 'auto';
  configuredLanguage?: string;
  fallbackPolicy?: 'srt' | 'none';
  httpStatus?: WhisperHttpHealth;
  queue?: WhisperQueueSummary;
  installHint: string | null;
}

interface StudioTranscriberStatusCardProps {
  notify: (msg: string) => void;
  onStatusChange?: (status: TranscriberStatusResponse) => void;
}

export type { TranscriberStatusResponse };

export const StudioTranscriberStatusCard: React.FC<StudioTranscriberStatusCardProps> = ({
  notify: _notify,
  onStatusChange,
}) => {
  const { t } = useCineStudioLang();
  const [status, setStatus] = useState<TranscriberStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const statusAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      statusAbortRef.current?.abort();
    };
  }, []);

  const loadStatus = useCallback(
    async (forceRefresh = false) => {
      statusAbortRef.current?.abort();
      const ac = new AbortController();
      statusAbortRef.current = ac;
      setLoading(true);
      setErrorMsg(null);
      try {
        const url = forceRefresh
          ? '/api/cinestudio/transcriber/status?refresh=1'
          : '/api/cinestudio/transcriber/status';
        const res = await fetch(url, {
          cache: 'no-store',
          signal: ac.signal,
        });
        if (!res.ok) {
          if (mountedRef.current) {
            setErrorMsg(t(`No se pudo comprobar el estado (HTTP ${res.status}).`, `Could not check status (HTTP ${res.status}).`));
          }
          return;
        }
        const data = (await res.json()) as TranscriberStatusResponse;
        if (mountedRef.current) {
          setStatus(data);
          setErrorMsg(null);
          onStatusChange?.(data);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (mountedRef.current) {
          setErrorMsg(t('Error de red al comprobar el motor Whisper.', 'Network error while checking the Whisper engine.'));
        }
      } finally {
        if (mountedRef.current && statusAbortRef.current === ac) {
          setLoading(false);
        }
      }
    },
    [onStatusChange, t]
  );

  useEffect(() => {
    void loadStatus(false);
  }, [loadStatus]);

  if (loading && !status) {
    return (
      <div className="rounded-xl bg-[#08090F] border border-white/[0.08] px-3.5 py-2.5 flex items-center gap-2 text-xs text-zinc-400">
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        <span>{t('Comprobando estado real de Whisper…', 'Checking Whisper status…')}</span>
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
          onClick={() => void loadStatus(true)}
          disabled={loading}
          className="min-h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>{t('Reintentar', 'Retry')}</span>
        </button>
      </div>
    );
  }

  if (!status) return null;

  const isWhisperReady = status.available;
  const httpStatus = status.httpStatus;
  const queue = status.queue;

  const engineLabel =
    status.engine === 'whisper_http'
      ? t('Whisper HTTP conectado', 'Whisper HTTP connected')
      : status.engine === 'whisper_cpp'
        ? t('Whisper.cpp local activo', 'Local Whisper.cpp active')
        : status.engine === 'ffmpeg_whisper'
          ? t('FFmpeg Whisper local activo', 'Local FFmpeg Whisper active')
          : httpStatus?.enabled
            ? t('Whisper HTTP no accesible (fallback SRT)', 'Whisper HTTP unreachable (SRT fallback)')
            : t('Whisper HTTP desactivado (modo SRT/alineación)', 'Whisper HTTP disabled (SRT/alignment mode)');

  const modelLabel = status.modelName || httpStatus?.model || 'small';
  const langLabel = (status.configuredLanguage || httpStatus?.language || 'es').toUpperCase();
  const fallbackLabel =
    (status.fallbackPolicy || httpStatus?.fallback || 'srt') === 'srt'
      ? t('SRT calibrado', 'Calibrated SRT')
      : t('Sin fallback', 'No fallback');

  return (
    <div
      className={`rounded-xl border px-3.5 py-3 flex flex-col gap-2.5 ${
        isWhisperReady
          ? 'bg-emerald-950/25 border-emerald-400/30'
          : httpStatus?.enabled
            ? 'bg-amber-950/20 border-amber-400/30'
            : 'bg-[#08090F] border-white/[0.09]'
      }`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
              isWhisperReady
                ? 'bg-emerald-500/20 text-emerald-300'
                : httpStatus?.enabled
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-sky-500/15 text-sky-300'
            }`}
          >
            {isWhisperReady ? (
              <Check className="w-4 h-4" />
            ) : httpStatus?.enabled ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <AudioLines className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-bold text-white leading-snug flex flex-wrap items-center gap-1.5">
              <span>{engineLabel}</span>
              {httpStatus?.latencyMs !== null && httpStatus?.latencyMs !== undefined && isWhisperReady && (
                <span className="font-mono text-[10px] font-medium text-emerald-300">
                  {httpStatus.latencyMs} ms
                </span>
              )}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-300">
              <span>
                {t('Motor:', 'Engine:')} <strong className="text-white">{status.engine}</strong>
              </span>
              <span>
                {t('Modelo:', 'Model:')} <strong className="text-white">{modelLabel}</strong>
              </span>
              <span>
                {t('Idioma env:', 'Env language:')} <strong className="text-white">{langLabel}</strong>
              </span>
              <span>
                Fallback: <strong className="text-white">{fallbackLabel}</strong>
              </span>
              {httpStatus?.baseUrlHost && (
                <span className="inline-flex items-center gap-1 text-zinc-400 font-mono text-[10px]">
                  <Server className="w-3 h-3" />
                  {httpStatus.baseUrlHost}
                </span>
              )}
            </div>
            {queue && (queue.activeCount > 0 || queue.queuedCount > 0 || queue.cacheHits > 0) && (
              <p className="text-[11px] text-zinc-400 font-mono">
                {t('Cola:', 'Queue:')} {queue.activeCount}/{queue.maxConcurrent} {t('activo', 'active')} · {queue.queuedCount} {t('en espera', 'queued')} · {t('caché:', 'cache:')}{' '}
                {queue.cacheHits} hits
              </p>
            )}
            {!isWhisperReady && (httpStatus?.errorReason || status.installHint) && (
              <p className="text-[11px] text-amber-200/90 leading-relaxed">
                {httpStatus?.errorReason && httpStatus.enabled
                  ? `${t('Motivo:', 'Reason:')} ${httpStatus.errorReason}. ${status.installHint || ''}`
                  : status.installHint}
              </p>
            )}
            {errorMsg && <p className="text-[11px] text-amber-300 leading-snug">{errorMsg}</p>}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus(true)}
          disabled={loading}
          aria-label={t('Comprobar conexión real con Whisper', 'Check Whisper connection')}
          className="min-h-8 min-w-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-zinc-300 cursor-pointer shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
    </div>
  );
};
