import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Loader2, RefreshCw, Save, Trash2 } from 'lucide-react';
import type {
  CineStudioProject,
  CineStudioSceneClip,
  CineStudioWhisperMode,
  CineStudioWordTimestamp,
} from '../../../shared/cineStudioTypes';
import { StudioTranscriberStatusCard } from './StudioTranscriberStatusCard';
import { useCineStudioLang } from './cineStudioLangContext';

interface WhisperJobRecord {
  id: string;
  label: string;
  status:
    | 'queued'
    | 'extracting_audio'
    | 'transcribing'
    | 'completed'
    | 'fallback_srt'
    | 'failed'
    | 'cancelled';
  language: string;
  model: string;
  cacheHit: boolean;
  fallbackUsed: boolean;
  fallbackReason?: string;
  detectedLanguage?: string;
  detectedLanguageProbability?: number;
  wordCount?: number;
  lowConfidenceCount?: number;
  error?: string;
}

interface WhisperJobsSnapshot {
  maxConcurrent: number;
  activeCount: number;
  queuedCount: number;
  cacheHits: number;
  cacheMisses: number;
  jobs: WhisperJobRecord[];
}

interface StudioSubtitleWorkbenchProps {
  project: CineStudioProject;
  selectedScene: CineStudioSceneClip | null;
  onPatchProject: (patch: Partial<CineStudioProject>, silent?: boolean) => Promise<void> | void;
  onProjectReplaced: (project: CineStudioProject) => void;
  notify: (msg: string) => void;
}

export const StudioSubtitleWorkbench: React.FC<StudioSubtitleWorkbenchProps> = ({
  project,
  selectedScene,
  onPatchProject,
  onProjectReplaced,
  notify,
}) => {
  const { t } = useCineStudioLang();
  const jobStatusLabel: Record<WhisperJobRecord['status'], string> = {
    queued: t('En cola', 'Queued'),
    extracting_audio: t('Extrayendo WAV 16kHz', 'Extracting 16kHz WAV'),
    transcribing: t('Transcribiendo en Whisper HTTP', 'Transcribing on Whisper HTTP'),
    completed: t('Completado', 'Completed'),
    fallback_srt: t('Fallback SRT usado', 'SRT fallback used'),
    failed: t('Error', 'Failed'),
    cancelled: t('Cancelado', 'Cancelled'),
  };
  const [whisperMode, setWhisperMode] = useState<CineStudioWhisperMode>(project.whisperMode || 'hybrid');
  const [whisperLang, setWhisperLang] = useState<string>(project.whisperLanguage || 'auto');
  const [regenerating, setRegenerating] = useState<'scene' | 'all' | null>(null);
  const [savingWords, setSavingWords] = useState(false);
  const [jobsSnapshot, setJobsSnapshot] = useState<WhisperJobsSnapshot | null>(null);
  const [draftWords, setDraftWords] = useState<CineStudioWordTimestamp[]>([]);
  const mountedRef = useRef(true);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setWhisperMode(project.whisperMode || 'hybrid');
  }, [project.whisperMode]);

  useEffect(() => {
    setWhisperLang(project.whisperLanguage || 'auto');
  }, [project.whisperLanguage]);

  useEffect(() => {
    setDraftWords(
      (selectedScene?.wordTimestamps || []).map((w) => ({
        text: w.text,
        startSec: Number(w.startSec.toFixed(3)),
        endSec: Number(w.endSec.toFixed(3)),
        ...(typeof w.probability === 'number' ? { probability: w.probability } : {}),
        ...(w.lowConfidence ? { lowConfidence: true } : {}),
      }))
    );
  }, [selectedScene?.id, selectedScene?.wordTimestamps]);

  const fetchJobs = useCallback(async () => {
    try {
      const res = await fetch('/api/cinestudio/transcriber/jobs', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as WhisperJobsSnapshot;
      if (mountedRef.current) setJobsSnapshot(data);
    } catch {
      // silent polling failure
    }
  }, []);

  useEffect(() => {
    void fetchJobs();
  }, [fetchJobs]);

  useEffect(() => {
    if (!regenerating) {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }
    pollTimerRef.current = setInterval(() => {
      void fetchJobs();
    }, 1500);
    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [regenerating, fetchJobs]);

  const handleModeChange = (next: CineStudioWhisperMode) => {
    setWhisperMode(next);
    void onPatchProject({ whisperMode: next }, true);
  };

  const handleLangChange = (next: string) => {
    setWhisperLang(next);
    void onPatchProject({ whisperLanguage: next }, true);
  };

  const handleRegenerate = async (scope: 'scene' | 'all') => {
    if (scope === 'scene' && !selectedScene) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setRegenerating(scope);
    try {
      const res = await fetch(
        `/api/cinestudio/projects/${encodeURIComponent(project.id)}/subtitles/regenerate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(scope === 'scene' && selectedScene ? { sceneId: selectedScene.id } : {}),
            mode: whisperMode,
            language: whisperLang,
          }),
          signal: ac.signal,
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        project?: CineStudioProject;
        updatedCount?: number;
        fallbackCount?: number;
      };
      if (!mountedRef.current) return;
      if (!res.ok || !data.ok || !data.project) {
        notify(data.error || t('No se pudieron regenerar los subtítulos.', 'Could not regenerate subtitles.'));
        return;
      }
      onProjectReplaced(data.project);
      await fetchJobs();
      const fb = data.fallbackCount ?? 0;
      notify(
        fb > 0
          ? t(
              `Subtítulos actualizados (${data.updatedCount || 0} toma(s), ${fb} con fallback SRT).`,
              `Subtitles updated (${data.updatedCount || 0} shot(s), ${fb} using SRT fallback).`
            )
          : t(
              `Subtítulos regenerados (${data.updatedCount || 0} toma(s)) sin re-renderizar vídeo.`,
              `Subtitles regenerated (${data.updatedCount || 0} shot(s)) without re-rendering video.`
            )
      );
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      if (mountedRef.current) notify(t('Error de red regenerando subtítulos.', 'Network error while regenerating subtitles.'));
    } finally {
      if (mountedRef.current && abortRef.current === ac) {
        setRegenerating(null);
      }
    }
  };

  const handleSaveWords = async () => {
    if (!selectedScene) return;
    setSavingWords(true);
    try {
      const res = await fetch(
        `/api/cinestudio/projects/${encodeURIComponent(project.id)}/scenes/${encodeURIComponent(selectedScene.id)}/words`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ words: draftWords }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        project?: CineStudioProject;
      };
      if (!mountedRef.current) return;
      if (!res.ok || !data.ok || !data.project) {
        notify(data.error || t('No se pudieron guardar los timestamps.', 'Could not save timestamps.'));
        return;
      }
      onProjectReplaced(data.project);
      notify(t('Palabras y timestamps guardados.', 'Words and timestamps saved.'));
    } catch {
      if (mountedRef.current) notify(t('Error de red guardando palabras.', 'Network error while saving words.'));
    } finally {
      if (mountedRef.current) setSavingWords(false);
    }
  };

  const recentJobs = jobsSnapshot?.jobs.slice(0, 4) || [];

  return (
    <div className="space-y-3 pt-3 border-t border-white/[0.08]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
          {t('Sincronización Whisper & Subtítulos', 'Whisper & Subtitle Sync')}
        </h3>
        {selectedScene?.captionFallbackUsed && (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 border border-amber-400/35 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
            <AlertTriangle className="w-3 h-3" />
            {t('Fallback SRT activo', 'SRT fallback active')}
          </span>
        )}
      </div>

      <StudioTranscriberStatusCard notify={notify} />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div>
          <label htmlFor="whisper-mode-select" className="text-[11px] text-zinc-400 block mb-1">
            {t('Modo de subtítulos', 'Subtitle mode')}
          </label>
          <select
            id="whisper-mode-select"
            value={whisperMode}
            onChange={(e) => handleModeChange(e.target.value as CineStudioWhisperMode)}
            className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#07080D] border border-white/[0.12] text-xs text-white"
          >
            <option value="hybrid">{t('Híbrido (Whisper → SRT)', 'Hybrid (Whisper → SRT)')}</option>
            <option value="whisper">{t('Solo Whisper HTTP', 'Whisper HTTP only')}</option>
            <option value="srt">{t('Solo SRT calibrado', 'Calibrated SRT only')}</option>
          </select>
        </div>

        <div>
          <label htmlFor="whisper-lang-select" className="text-[11px] text-zinc-400 block mb-1">
            {t('Idioma de audio', 'Audio language')}
          </label>
          <select
            id="whisper-lang-select"
            value={whisperLang}
            onChange={(e) => handleLangChange(e.target.value)}
            className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#07080D] border border-white/[0.12] text-xs text-white"
          >
            <option value="auto">{t('Automático (detectar)', 'Auto-detect')}</option>
            <option value="es">Español (es)</option>
            <option value="en">English (en)</option>
            <option value="fr">Français (fr)</option>
            <option value="pt">Português (pt)</option>
            <option value="it">Italiano (it)</option>
            <option value="de">Deutsch (de)</option>
          </select>
        </div>

        <button
          type="button"
          disabled={regenerating !== null || !selectedScene}
          onClick={() => void handleRegenerate('scene')}
          className="self-end min-h-[38px] px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {regenerating === 'scene' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          <span>{regenerating === 'scene' ? t('Procesando toma…', 'Processing shot…') : t('Regenerar toma', 'Regenerate shot')}</span>
        </button>

        <button
          type="button"
          disabled={regenerating !== null || project.scenes.length === 0}
          onClick={() => void handleRegenerate('all')}
          className="self-end min-h-[38px] px-3 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-400/40 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {regenerating === 'all' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          <span>{regenerating === 'all' ? t('Sincronizando…', 'Syncing…') : t('Regenerar todo', 'Regenerate all')}</span>
        </button>
      </div>

      {selectedScene?.captionFallbackReason && (
        <p className="text-[11px] text-amber-200/90 bg-amber-950/20 border border-amber-400/20 rounded-lg px-3 py-1.5">
          {t('Motivo del fallback en esta toma:', 'Fallback reason for this shot:')} {selectedScene.captionFallbackReason}
        </p>
      )}

      {selectedScene && (
        <div className="rounded-xl bg-[#07080D] border border-white/[0.08] p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-zinc-300">
              {t('Editor de palabras y timestamps', 'Words & timestamps editor')} ({draftWords.length})
              {selectedScene.captionSource && (
                <span className="ml-2 font-mono text-[10px] text-emerald-300">
                  {t('fuente:', 'source:')} {selectedScene.captionSource}
                </span>
              )}
              {selectedScene.detectedLanguage && (
                <span className="ml-2 font-mono text-[10px] text-sky-300">
                  {t('idioma:', 'language:')} {selectedScene.detectedLanguage}
                  {typeof selectedScene.detectedLanguageProbability === 'number'
                    ? ` (${Math.round(selectedScene.detectedLanguageProbability * 100)}%)`
                    : ''}
                </span>
              )}
            </p>
            <button
              type="button"
              disabled={savingWords || draftWords.length === 0}
              onClick={() => void handleSaveWords()}
              className="min-h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              {savingWords ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              <span>{t('Guardar cambios', 'Save changes')}</span>
            </button>
          </div>

          {draftWords.length === 0 ? (
            <p className="text-[11px] text-zinc-500">
              {t(
                'Esta toma aún no tiene timestamps por palabra. Pulsa «Regenerar toma» para transcribir con Whisper o alinear con SRT.',
                'This shot has no word-level timestamps yet. Click "Regenerate shot" to transcribe with Whisper or align with SRT.'
              )}
            </p>
          ) : (
            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {draftWords.map((w, idx) => (
                <div
                  key={`${selectedScene.id}-w-${idx}`}
                  className={`grid grid-cols-[1fr_76px_76px_auto_auto] items-center gap-1.5 rounded-lg px-2 py-1 border ${
                    w.lowConfidence
                      ? 'bg-amber-950/25 border-amber-400/35'
                      : 'bg-[#0B0C13] border-white/[0.06]'
                  }`}
                >
                  <input
                    type="text"
                    aria-label={t(`Palabra ${idx + 1}`, `Word ${idx + 1}`)}
                    value={w.text}
                    onChange={(e) => {
                      const next = [...draftWords];
                      next[idx] = { ...next[idx], text: e.target.value };
                      setDraftWords(next);
                    }}
                    className="min-w-0 bg-transparent text-xs text-white focus:outline-none"
                  />
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    aria-label={t(`Inicio palabra ${idx + 1} en segundos`, `Word ${idx + 1} start in seconds`)}
                    value={w.startSec}
                    onChange={(e) => {
                      const next = [...draftWords];
                      next[idx] = { ...next[idx], startSec: Number(e.target.value) || 0 };
                      setDraftWords(next);
                    }}
                    className="bg-[#07080D] border border-white/[0.1] rounded px-1.5 py-0.5 font-mono text-[11px] text-zinc-200"
                  />
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    aria-label={t(`Fin palabra ${idx + 1} en segundos`, `Word ${idx + 1} end in seconds`)}
                    value={w.endSec}
                    onChange={(e) => {
                      const next = [...draftWords];
                      next[idx] = { ...next[idx], endSec: Number(e.target.value) || 0 };
                      setDraftWords(next);
                    }}
                    className="bg-[#07080D] border border-white/[0.1] rounded px-1.5 py-0.5 font-mono text-[11px] text-zinc-200"
                  />
                  <span
                    className={`font-mono text-[10px] tabular-nums w-9 text-right ${
                      w.lowConfidence ? 'text-amber-300' : 'text-zinc-500'
                    }`}
                    title={w.lowConfidence ? t('Probabilidad baja — revisar', 'Low probability — review') : t('Confianza Whisper', 'Whisper confidence')}
                  >
                    {typeof w.probability === 'number' ? `${Math.round(w.probability * 100)}%` : '—'}
                  </span>
                  <button
                    type="button"
                    aria-label={t(`Eliminar palabra ${w.text}`, `Delete word ${w.text}`)}
                    onClick={() => setDraftWords((curr) => curr.filter((_, i) => i !== idx))}
                    className="p-1 text-zinc-500 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {recentJobs.length > 0 && (
        <div className="rounded-xl bg-[#07080D] border border-white/[0.08] p-2.5 space-y-1.5">
          <p className="text-[11px] font-semibold text-zinc-400">
            {t('Cola y trabajos recientes de Whisper', 'Whisper queue & recent jobs')} ({jobsSnapshot?.activeCount || 0} {t('activo', 'active')} ·{' '}
            {jobsSnapshot?.queuedCount || 0} {t('en espera', 'queued')})
          </p>
          <div className="space-y-1">
            {recentJobs.map((job) => (
              <div
                key={job.id}
                className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-2 py-1 rounded bg-[#0B0C13] border border-white/[0.05]"
              >
                <span className="text-zinc-200 truncate max-w-[45%]">{job.label}</span>
                <span className="inline-flex items-center gap-1.5 text-zinc-400 font-mono text-[10px]">
                  {job.status === 'transcribing' || job.status === 'extracting_audio' ? (
                    <Loader2 className="w-3 h-3 animate-spin text-sky-300" />
                  ) : job.status === 'completed' ? (
                    <Check className="w-3 h-3 text-emerald-300" />
                  ) : job.status === 'fallback_srt' || job.status === 'failed' ? (
                    <AlertTriangle className="w-3 h-3 text-amber-300" />
                  ) : null}
                  <span>{jobStatusLabel[job.status]}</span>
                  {job.cacheHit && <span className="text-emerald-300">{t('caché', 'cache')}</span>}
                  {typeof job.wordCount === 'number' && <span>{job.wordCount} {t('pal.', 'w')}</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
