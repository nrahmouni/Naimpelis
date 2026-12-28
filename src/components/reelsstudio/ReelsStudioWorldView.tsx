import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clapperboard,
  Copy,
  Cpu,
  Download,
  FileCode2,
  Film,
  FolderOpen,
  FolderPlus,
  Loader2,
  Mic,
  Play,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Wand2,
  Wifi,
  AlertTriangle,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';

type ReelsFolder = 'Videos' | 'Referencias' | 'Exportar';
type StudioStep = 0 | 1 | 2 | 3 | 4;
type AiCreateMode = 'prompt' | 'auto';
type AiReelStyle = 'viral' | 'educational' | 'story' | 'facts';

interface ReelsFileItem {
  name: string;
  folder: ReelsFolder;
  sizeBytes: number;
  modifiedAt: string;
  url: string;
  ext: string;
}

interface ReelsWorkspaceSnapshot {
  rootDir: string;
  initialized: boolean;
  folders: Record<ReelsFolder, ReelsFileItem[]>;
  styleGuideExists: boolean;
  styleGuidePath: string;
  styleGuideContent: string;
}

interface ReelsDependencyItem {
  id: 'hyperframes' | 'ffmpeg' | 'whisper' | 'edge_tts';
  name: string;
  role: string;
  installed: boolean;
  version?: string;
  source?: string;
  installCommand: string;
  note?: string;
}

interface ReelsDependenciesReport {
  platform: string;
  installedCount: number;
  totalCount: number;
  checkedAt: string;
  tools: ReelsDependencyItem[];
}

interface ReelsRenderJob {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: number;
  stage: string;
  logs: string[];
  outputFileName?: string;
  outputUrl?: string;
  subtitleCount?: number;
  durationSec?: number;
  error?: string;
  createdAt: string;
  updatedAt: string;
  kind?: 'classic' | 'ai';
  topic?: string;
  title?: string;
  scriptText?: string;
  providers?: Record<string, string>;
}

interface VoiceOption {
  id: string;
  label: string;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface ReelsStudioWorldViewProps {
  lang?: AppLanguage;
}

export function ReelsStudioWorldView({ lang = 'es' }: ReelsStudioWorldViewProps = {}) {
  const isEn = lang === 'en';
  const t = useCallback((es: string, en: string) => pickLang(lang, { es, ca: es, en }), [lang]);
  const [activeStep, setActiveStep] = useState<StudioStep>(0);
  const [showOptionalTools, setShowOptionalTools] = useState(false);
  const [workspace, setWorkspace] = useState<ReelsWorkspaceSnapshot | null>(null);
  const [deps, setDeps] = useState<ReelsDependenciesReport | null>(null);
  const [voices, setVoices] = useState<VoiceOption[]>([
    { id: 'es-ES-AlvaroNeural', label: 'Álvaro (España · Masculina)' },
    { id: 'es-ES-ElviraNeural', label: 'Elvira (España · Femenina)' },
    { id: 'es-MX-DaliaNeural', label: 'Dalia (México · Femenina)' },
    { id: 'en-US-AndrewNeural', label: 'Andrew (English US · Male)' },
  ]);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [copiedCmdId, setCopiedCmdId] = useState<string | null>(null);

  // Step 3: Reference analysis & estilo.md
  const [styleDraft, setStyleDraft] = useState('');
  const [stylePace, setStylePace] = useState<'fast' | 'medium' | 'cinematic'>('fast');
  const [styleTransitions, setStyleTransitions] = useState(() =>
    lang === 'en'
      ? 'Fast cuts on the beat every 2.0–2.8 seconds.'
      : 'Cortes rápidos al golpe de ritmo cada 2.0–2.8 segundos.'
  );
  const [styleAnimations, setStyleAnimations] = useState(() =>
    lang === 'en'
      ? 'Everything enters with an expressive pop/spring bounce and subtle zoom.'
      : 'Todo entra con rebote expresivo (pop/spring) y zoom suave.'
  );
  const [styleSound, setStyleSound] = useState(() =>
    lang === 'en'
      ? 'Subtle whoosh SFX on every transition and clean voice up front.'
      : 'Efecto whoosh sutil en cada transición y voz limpia al frente.'
  );

  // Step 4: Generator & Render
  const [audioMode, setAudioMode] = useState<'tts' | 'upload'>('tts');
  const [reelTitle, setReelTitle] = useState('');
  const [scriptText, setScriptText] = useState('');
  const [selectedVoice, setSelectedVoice] = useState(() =>
    lang === 'en' ? 'en-US-AndrewNeural' : 'es-ES-AlvaroNeural'
  );
  const [selectedLanguage, setSelectedLanguage] = useState(() => (lang === 'en' ? 'en' : 'es'));
  const [selectedAudioFile, setSelectedAudioFile] = useState('');
  const [selectedVideoFile, setSelectedVideoFile] = useState('');
  const [useStyleGuide, setUseStyleGuide] = useState(true);
  const [enableWhoosh, setEnableWhoosh] = useState(true);
  const [activeJob, setActiveJob] = useState<ReelsRenderJob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // AI from-scratch creator
  const [aiMode, setAiMode] = useState<AiCreateMode>('prompt');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLanguage, setAiLanguage] = useState(() => (lang === 'en' ? 'en' : lang === 'ca' ? 'ca' : 'es'));
  const [aiStyle, setAiStyle] = useState<AiReelStyle>('viral');
  const [aiDuration, setAiDuration] = useState(28);
  const [aiVoice, setAiVoice] = useState(() =>
    lang === 'en' ? 'en-US-AndrewNeural' : lang === 'ca' ? 'ca-ES-JoanaNeural' : 'es-ES-AlvaroNeural'
  );

  const pollTimerRef = useRef<number | null>(null);

  const notify = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4200);
  }, []);

  const loadWorkspaceAndDeps = useCallback(async () => {
    setLoading(true);
    try {
      const [wsRes, depRes] = await Promise.all([
        fetch('/api/reelsstudio/workspace'),
        fetch('/api/reelsstudio/dependencies'),
      ]);
      const wsJson = await wsRes.json().catch(() => null);
      const depJson = await depRes.json().catch(() => null);
      if (wsJson?.ok && wsJson.workspace) {
        setWorkspace(wsJson.workspace);
        setStyleDraft((prev) => prev || wsJson.workspace.styleGuideContent || '');
        if (Array.isArray(wsJson.voices) && wsJson.voices.length > 0) {
          setVoices(wsJson.voices);
        }
      }
      if (depJson?.ok && depJson.dependencies) {
        setDeps(depJson.dependencies);
      }
    } catch {
      notify('err', t('No se pudo cargar el estado de ReelsStudio.', 'Could not load ReelsStudio status.'));
    } finally {
      setLoading(false);
    }
  }, [notify, t]);

  useEffect(() => {
    void loadWorkspaceAndDeps();
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, [loadWorkspaceAndDeps]);

  const handleInitWorkspace = async () => {
    setBusyAction('init');
    try {
      const res = await fetch('/api/reelsstudio/workspace/init', { method: 'POST' });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || t('Error creando carpetas', 'Error creating folders'));
      setWorkspace(json.workspace);
      setStyleDraft(json.workspace.styleGuideContent || '');
      notify('ok', t('Workspace reels-studio/ inicializado correctamente.', 'Workspace reels-studio/ initialized successfully.'));
    } catch (err) {
      notify('err', (err as Error)?.message || t('Error inicializando workspace.', 'Error initializing workspace.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadFile = async (folder: 'Videos' | 'Referencias', file: File) => {
    setBusyAction(`upload:${folder}`);
    try {
      const buf = await file.arrayBuffer();
      const res = await fetch(
        `/api/reelsstudio/upload/${folder}?filename=${encodeURIComponent(file.name)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          body: buf,
        }
      );
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || t('Error subiendo archivo', 'Error uploading file'));
      if (json.workspace) setWorkspace(json.workspace);
      notify('ok', t(`Archivo "${json.file?.name || file.name}" guardado en ${folder}/.`, `File "${json.file?.name || file.name}" saved to ${folder}/.`));
    } catch (err) {
      notify('err', (err as Error)?.message || t('No se pudo subir el archivo.', 'Could not upload the file.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteFile = async (folder: ReelsFolder, name: string) => {
    setBusyAction(`delete:${folder}:${name}`);
    try {
      const res = await fetch(`/api/reelsstudio/files/${folder}/${encodeURIComponent(name)}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || t('No se pudo eliminar', 'Could not delete'));
      if (json.workspace) setWorkspace(json.workspace);
      notify('ok', t(`Eliminado ${folder}/${name}.`, `Deleted ${folder}/${name}.`));
    } catch (err) {
      notify('err', (err as Error)?.message || t('Error eliminando archivo.', 'Error deleting file.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRefreshDeps = async () => {
    setBusyAction('deps');
    try {
      const res = await fetch('/api/reelsstudio/dependencies');
      const json = await res.json();
      if (json.ok && json.dependencies) {
        setDeps(json.dependencies);
        notify('ok', t(
          `Motor verificado: ${json.dependencies.installedCount}/${json.dependencies.totalCount} herramientas listas.`,
          `Engine checked: ${json.dependencies.installedCount}/${json.dependencies.totalCount} tools ready.`
        ));
      }
    } catch {
      notify('err', t('Error verificando dependencias.', 'Error checking dependencies.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyCommand = async (id: string, cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmdId(id);
      window.setTimeout(() => setCopiedCmdId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      notify('err', t('No se pudo copiar el comando.', 'Could not copy command.'));
    }
  };

  const handleAnalyzeReferences = async () => {
    setBusyAction('analyze');
    try {
      const res = await fetch('/api/reelsstudio/style/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pace: stylePace,
          transitions: styleTransitions,
          animations: styleAnimations,
          sound: styleSound,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || t('Error analizando referencias', 'Error analyzing references'));
      setStyleDraft(json.styleGuideContent || '');
      notify(
        'ok',
        json.analyzedCount > 0
          ? t(`estilo.md generado analizando ${json.analyzedCount} referencia(s).`, `estilo.md generated from ${json.analyzedCount} reference(s).`)
          : t('Plantilla asistida guardada en reglas/estilo.md.', 'Guided template saved to reglas/estilo.md.')
      );
      await loadWorkspaceAndDeps();
    } catch (err) {
      notify('err', (err as Error)?.message || t('No se pudo generar estilo.md.', 'Could not generate estilo.md.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveStyleGuide = async () => {
    setBusyAction('save-style');
    try {
      const res = await fetch('/api/reelsstudio/style', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: styleDraft }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || t('Error guardando estilo.md', 'Error saving estilo.md'));
      setStyleDraft(json.styleGuideContent || styleDraft);
      notify('ok', t('reglas/estilo.md guardado correctamente.', 'reglas/estilo.md saved successfully.'));
    } catch (err) {
      notify('err', (err as Error)?.message || t('Error guardando reglas/estilo.md.', 'Error saving reglas/estilo.md.'));
    } finally {
      setBusyAction(null);
    }
  };

  const pollJobUntilDone = (jobId: string) => {
    if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    pollTimerRef.current = window.setInterval(async () => {
      try {
        const jRes = await fetch(`/api/reelsstudio/jobs/${encodeURIComponent(jobId)}`);
        const jJson = await jRes.json();
        if (jJson?.ok && jJson.job) {
          setActiveJob(jJson.job);
          if (jJson.job.status === 'completed' || jJson.job.status === 'failed') {
            if (pollTimerRef.current) {
              window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            if (jJson.job.status === 'completed' && jJson.job.outputUrl) {
              setPreviewUrl(jJson.job.outputUrl);
              notify(
                'ok',
                t(`Reel listo en Exportar/${jJson.job.outputFileName}`, `Reel ready in Exportar/${jJson.job.outputFileName}`)
              );
              void loadWorkspaceAndDeps();
            } else if (jJson.job.status === 'failed') {
              notify('err', jJson.job.error || t('Error durante el renderizado.', 'Error during rendering.'));
            }
          }
        }
      } catch {
        // ignore transient poll error
      }
    }, 900);
  };

  const handleStartAiCreate = async () => {
    if (aiMode === 'prompt' && aiPrompt.trim().length < 3) {
      notify('err', t('Escribe un tema o activa Auto / IA elige tema.', 'Write a topic or enable Auto / AI picks the topic.'));
      return;
    }
    setBusyAction('ai-create');
    try {
      const res = await fetch('/api/reelsstudio/ai/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: aiMode,
          prompt: aiMode === 'prompt' ? aiPrompt.trim() : undefined,
          language: aiLanguage,
          style: aiStyle,
          durationSec: aiDuration,
          voice: aiVoice,
        }),
      });
      const json = await res.json();
      if (!json.ok || !json.job) throw new Error(json.error || t('No se pudo iniciar la IA', 'Could not start AI creation'));
      setActiveJob(json.job);
      setPreviewUrl(null);
      pollJobUntilDone(json.job.id);
    } catch (err) {
      notify('err', (err as Error)?.message || t('Error iniciando la creación con IA.', 'Error starting AI creation.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartRender = async () => {
    if (audioMode === 'tts' && !scriptText.trim()) {
      notify('err', t('Escribe un guion para generar la voz con Edge TTS.', 'Write a script to generate the voice with Edge TTS.'));
      return;
    }
    if (audioMode === 'upload' && !selectedAudioFile) {
      notify('err', t('Selecciona un archivo de audio subido en Videos/.', 'Select an audio file uploaded to Videos/.'));
      return;
    }
    setBusyAction('render');
    try {
      const res = await fetch('/api/reelsstudio/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: reelTitle.trim() || undefined,
          scriptText: audioMode === 'tts' ? scriptText.trim() : undefined,
          audioFileName: audioMode === 'upload' ? selectedAudioFile : undefined,
          voice: selectedVoice,
          language: selectedLanguage,
          videoFileNames: selectedVideoFile ? [selectedVideoFile] : undefined,
          useStyleGuide,
          enableWhoosh,
        }),
      });
      const json = await res.json();
      if (!json.ok || !json.job) throw new Error(json.error || t('No se pudo iniciar el render', 'Could not start render'));
      setActiveJob(json.job);
      setPreviewUrl(null);

      pollJobUntilDone(json.job.id);
    } catch (err) {
      notify('err', (err as Error)?.message || t('Error iniciando renderizado.', 'Error starting render.'));
    } finally {
      setBusyAction(null);
    }
  };

  const videoFiles = useMemo(
    () =>
      (workspace?.folders.Videos || []).filter((f) =>
        ['.mp4', '.mov', '.mkv', '.webm', '.m4v'].includes(f.ext)
      ),
    [workspace]
  );

  const audioFiles = useMemo(
    () =>
      (workspace?.folders.Videos || []).filter((f) =>
        ['.mp3', '.wav', '.m4a', '.aac', '.ogg'].includes(f.ext)
      ),
    [workspace]
  );

  const optionalSteps: Array<{ id: StudioStep; title: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 1, title: 'Workspace', subtitle: t('Carpetas opcionales', 'Optional folders'), icon: FolderOpen },
    { id: 2, title: t('Motor', 'Engine'), subtitle: t('Dependencias', 'Dependencies'), icon: Cpu },
    { id: 3, title: 'estilo.md', subtitle: t('Referencias opcionales', 'Optional references'), icon: FileCode2 },
    { id: 4, title: 'Render', subtitle: t('Flujo clásico', 'Classic flow'), icon: Clapperboard },
  ];

  const depsRatio = deps ? `${deps.installedCount}/${deps.totalCount}` : '…';

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-3 pb-24 pt-3 sm:px-5">
      {/* Header */}
      <header className="mg-glass rounded-3xl p-4 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10">
              <Film className="h-6 w-6 text-white" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                  ReelsStudio
                </h1>
                <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                  {t('100 % Local y Gratuito', '100% Local & Free')}
                </span>
                <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-xs font-medium text-white/80 tabular-nums">
                  {t('Motor', 'Engine')} {depsRatio}
                </span>
              </div>
              <p className="mt-1 text-sm text-white/70">
                {t(
                  'Escribe un prompt o deja que la IA elija el tema. Las carpetas, referencias y el render clásico son opcionales.',
                  'Write a prompt or let AI pick the topic. Folders, references, and the classic render flow are optional.'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadWorkspaceAndDeps()}
              disabled={loading}
              className="mg-glass-pill inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white/90 hover:text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {t('Actualizar', 'Refresh')}
            </button>
          </div>
        </div>

        {/* Subtle internet notice for Edge TTS */}
        <div className="mt-4 flex items-center gap-2 rounded-2xl border border-sky-400/20 bg-sky-500/10 px-3.5 py-2 text-xs text-sky-100/90">
          <Wifi className="h-3.5 w-3.5 shrink-0 text-sky-300" />
          <span>
            <strong>{t('Nota de conectividad:', 'Connectivity note:')}</strong>{' '}
            {t(
              'FFmpeg y los respaldos locales trabajan sin claves; la cascada gratuita de IA, Edge TTS y el stock remoto usan internet cuando están disponibles.',
              'FFmpeg and local fallbacks work without keys; the free AI cascade, Edge TTS, and remote stock use the internet when available.'
            )}
          </span>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-white/70">
            {t(
              'No hace falta subir vídeos ni reels de referencia para crear uno desde el prompt.',
              'You do not need to upload videos or reference reels to create one from a prompt.'
            )}
          </p>
          <button
            type="button"
            aria-expanded={showOptionalTools}
            onClick={() => {
              setShowOptionalTools((prev) => {
                const next = !prev;
                setActiveStep(next ? 1 : 0);
                return next;
              });
            }}
            className="mg-glass-pill inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-white/90 hover:text-white"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            {showOptionalTools
              ? t('Ocultar herramientas opcionales', 'Hide optional tools')
              : t('Herramientas opcionales', 'Optional tools')}
          </button>
        </div>

        {showOptionalTools && (
          <div className="rtv-segmented mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {optionalSteps.map((step) => {
              const Icon = step.icon;
              const active = activeStep === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  aria-selected={active}
                  onClick={() => setActiveStep(step.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 text-left transition ${
                    active ? 'text-white' : 'text-white/65 hover:text-white/90'
                  }`}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-xs font-bold">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-bold">{step.title}</span>
                    <span className="hidden truncate text-[11px] text-white/55 sm:block">{step.subtitle}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </header>

      {toast && (
        <div
          className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-medium ${
            toast.kind === 'ok'
              ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-100'
              : 'border-rose-400/30 bg-rose-500/15 text-rose-100'
          }`}
        >
          {toast.kind === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* STEP 0: Create reel from scratch with free AI */}
      {activeStep === 0 && (
        <section className="grid gap-4 lg:grid-cols-12">
          <div className="mg-glass space-y-4 rounded-3xl p-4 sm:p-5 lg:col-span-7">
            <div>
              <h2 className="text-base font-bold text-white">
                {t('Crear reel desde cero con IA', 'Create a reel from scratch with AI')}
              </h2>
              <p className="mt-1 text-xs text-white/65">
                {t(
                  'Escribe un tema. El estudio busca clips de stock gratuitos, pone voz, subtítulos y música, y exporta un MP4 9:16.',
                  'Write a topic. The studio finds free stock clips, adds voice, captions, and music, then exports a 9:16 MP4.'
                )}
              </p>
            </div>

            <div className="rtv-segmented grid grid-cols-2 gap-1.5">
              <button
                type="button"
                aria-pressed={aiMode === 'prompt'}
                onClick={() => setAiMode('prompt')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white"
              >
                <Wand2 className="h-3.5 w-3.5" />
                {t('Yo escribo el tema', 'I write the topic')}
              </button>
              <button
                type="button"
                aria-pressed={aiMode === 'auto'}
                onClick={() => setAiMode('auto')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t('Auto / IA elige tema', 'Auto / AI picks topic')}
              </button>
            </div>

            {aiMode === 'prompt' ? (
              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">
                  {t('Tema o prompt', 'Topic or prompt')}
                </label>
                <textarea
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  rows={4}
                  placeholder={t(
                    'Ej. 3 hábitos de 60 segundos para tener más energía por la mañana',
                    'e.g. 3 sixty-second habits for more morning energy'
                  )}
                  className="w-full rounded-2xl border border-white/15 bg-black/45 p-3 text-sm text-white outline-none focus:border-white/35"
                />
              </div>
            ) : (
              <div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/10 px-3.5 py-3 text-xs text-emerald-50/90">
                {t(
                  'La IA elegirá un tema viral, escribirá el guion y renderizará el reel completo sin que tengas que subir clips.',
                  'AI will pick a viral topic, write the script, and render the full reel without uploaded clips.'
                )}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">{t('Idioma', 'Language')}</label>
                <select
                  value={aiLanguage}
                  onChange={(e) => setAiLanguage(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="es">Español</option>
                  <option value="en">English</option>
                  <option value="ca">Català</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">{t('Estilo', 'Style')}</label>
                <select
                  value={aiStyle}
                  onChange={(e) => setAiStyle(e.target.value as AiReelStyle)}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="viral">{t('Viral / gancho', 'Viral / hook')}</option>
                  <option value="educational">{t('Educativo', 'Educational')}</option>
                  <option value="story">{t('Historia', 'Story')}</option>
                  <option value="facts">{t('Datos rápidos', 'Fast facts')}</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">
                  {t('Duración objetivo', 'Target duration')}
                </label>
                <select
                  value={aiDuration}
                  onChange={(e) => setAiDuration(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white outline-none"
                >
                  <option value={20}>20 s</option>
                  <option value={25}>25 s</option>
                  <option value={28}>28 s</option>
                  <option value={32}>32 s</option>
                  <option value={35}>35 s</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">{t('Voz', 'Voice')}</label>
                <select
                  value={aiVoice}
                  onChange={(e) => setAiVoice(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white outline-none"
                >
                  {voices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleStartAiCreate()}
              disabled={busyAction === 'ai-create' || activeJob?.status === 'running' || activeJob?.status === 'queued'}
              className="rtv-cta-primary flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold"
            >
              {busyAction === 'ai-create' || activeJob?.status === 'running' || activeJob?.status === 'queued' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              {activeJob?.status === 'running' || activeJob?.status === 'queued'
                ? t('Creando reel con IA…', 'Creating reel with AI…')
                : t('Crear reel con IA (9:16)', 'Create AI reel (9:16)')}
            </button>

            {activeJob && activeJob.kind === 'ai' && (
              <div className="rounded-2xl border border-white/12 bg-black/45 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">{activeJob.stage}</span>
                  <span className="font-mono font-bold text-white tabular-nums">{activeJob.progress}%</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      activeJob.status === 'failed'
                        ? 'bg-rose-500'
                        : activeJob.status === 'completed'
                          ? 'bg-emerald-400'
                          : 'bg-white'
                    }`}
                    style={{ width: `${Math.max(4, Math.min(100, activeJob.progress))}%` }}
                  />
                </div>
                {activeJob.topic && (
                  <p className="mt-2 text-xs text-white/80">
                    <strong>{t('Tema:', 'Topic:')}</strong> {activeJob.topic}
                  </p>
                )}
                {activeJob.scriptText && (
                  <p className="mt-1 text-[11px] leading-relaxed text-white/65">{activeJob.scriptText}</p>
                )}
                {activeJob.logs.length > 0 && (
                  <ul className="mt-2.5 max-h-36 space-y-1 overflow-y-auto font-mono text-[11px] text-white/65">
                    {activeJob.logs.map((line, i) => (
                      <li key={i}>• {line}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="mg-glass flex flex-col space-y-4 rounded-3xl p-4 sm:p-5 lg:col-span-5">
            <h3 className="text-sm font-bold text-white">{t('Vista previa TikTok 9:16', 'TikTok 9:16 preview')}</h3>
            {previewUrl ? (
              <div className="space-y-2.5">
                <div className="mx-auto aspect-[9/16] max-h-[420px] overflow-hidden rounded-2xl border border-white/15 bg-black">
                  <video src={previewUrl} controls playsInline className="h-full w-full object-contain" />
                </div>
                <a
                  href={`${previewUrl}?download=1`}
                  className="mg-glass-pill flex w-full items-center justify-center gap-2 py-2.5 text-xs font-bold text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('Descargar MP4', 'Download MP4')}
                </a>
              </div>
            ) : (
              <div className="flex aspect-[9/16] max-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-black/35 p-6 text-center">
                <Clapperboard className="h-8 w-8 text-white/35" />
                <p className="mt-2 text-xs text-white/55">
                  {t(
                    'Cuando termine el render verás aquí el MP4 vertical listo para TikTok.',
                    'When the render finishes, the vertical TikTok-ready MP4 will appear here.'
                  )}
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-white/75">
                {t(`Últimos renders (${workspace?.folders.Exportar.length || 0})`, `Recent renders (${workspace?.folders.Exportar.length || 0})`)}
              </p>
              <div className="max-h-40 space-y-1.5 overflow-y-auto custom-scrollbar">
                {(workspace?.folders.Exportar || []).map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewUrl(item.url)}
                      className="min-w-0 flex-1 text-left font-medium text-white/90 hover:text-white"
                    >
                      <span className="block truncate">{item.name}</span>
                      <span className="text-[10px] text-white/50">{formatBytes(item.sizeBytes)}</span>
                    </button>
                    <a
                      href={`${item.url}?download=1`}
                      className="rounded-lg p-1.5 text-white/75 hover:bg-white/10 hover:text-white"
                      title={t('Descargar', 'Download')}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* STEP 1: Workspace & Folders */}
      {showOptionalTools && activeStep === 1 && (
        <section className="space-y-4">
          <div className="mg-glass rounded-3xl p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-bold text-white">{t('Workspace opcional', 'Optional workspace')}</h2>
                <p className="mt-0.5 text-xs text-white/65">
                  {t(
                    'Estas carpetas solo hacen falta para el flujo clásico. El creador con prompt no las necesita.',
                    'These folders are only needed for the classic flow. The prompt creator does not need them.'
                  )}{' '}
                  {t('Ruta activa:', 'Active path:')} <code className="rounded bg-white/10 px-1.5 py-0.5 text-white/90">{workspace?.rootDir || 'reels-studio/'}</code>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleInitWorkspace()}
                disabled={busyAction === 'init'}
                className="rtv-cta-primary inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-bold"
              >
                {busyAction === 'init' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FolderPlus className="h-3.5 w-3.5" />
                )}
                {workspace?.initialized ? t('Verificar / Reparar Carpetas', 'Verify / Repair Folders') : t('Crear Estructura reels-studio/', 'Create reels-studio/ Structure')}
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {(['Videos', 'Referencias', 'Exportar'] as ReelsFolder[]).map((folder) => {
                const items = workspace?.folders[folder] || [];
                const canUpload = folder !== 'Exportar';
                return (
                  <div
                    key={folder}
                    className="flex flex-col rounded-2xl border border-white/10 bg-black/35 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-white">{folder}/</p>
                        <p className="text-[11px] text-white/55">
                          {folder === 'Videos'
                            ? t('Vídeos base y audios (.mp4, .mp3, .wav)', 'Source videos and audio (.mp4, .mp3, .wav)')
                            : folder === 'Referencias'
                            ? t('2–3 reels virales para estilo.md', '2–3 viral reels for estilo.md')
                            : t('Reels finales (reel_01.mp4…)', 'Final reels (reel_01.mp4…)')}
                        </p>
                      </div>
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white/80 tabular-nums">
                        {items.length}
                      </span>
                    </div>

                    {canUpload && (
                      <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-white/[0.04] px-3 py-2.5 text-xs font-semibold text-white/85 transition hover:border-white/35 hover:bg-white/[0.08]">
                        {busyAction === `upload:${folder}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        <span>{t(`Subir a ${folder}/`, `Upload to ${folder}/`)}</span>
                        <input
                          type="file"
                          accept={folder === 'Videos' ? 'video/*,audio/*' : 'video/*'}
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadFile(folder, f);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                    )}

                    <div className="mt-3 max-h-48 space-y-1.5 overflow-y-auto custom-scrollbar">
                      {items.length === 0 ? (
                        <p className="py-4 text-center text-xs text-white/45">{t('Carpeta vacía', 'Empty folder')}</p>
                      ) : (
                        items.map((item) => (
                          <div
                            key={item.name}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium text-white/90">{item.name}</p>
                              <p className="text-[10px] text-white/50 tabular-nums">
                                {formatBytes(item.sizeBytes)}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              {folder === 'Exportar' && (
                                <a
                                  href={`${item.url}?download=1`}
                                  className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white"
                                  title={t('Descargar', 'Download')}
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDeleteFile(folder, item.name)}
                                className="rounded-lg p-1.5 text-white/55 hover:bg-rose-500/20 hover:text-rose-200"
                                title={t('Eliminar', 'Delete')}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* STEP 2: Video Engine Dependencies (0/4 -> 4/4) */}
      {showOptionalTools && activeStep === 2 && (
        <section className="mg-glass rounded-3xl p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-white">
                {t(`2. Motor de Vídeo · ${depsRatio} Herramientas Instaladas`, `2. Video Engine · ${depsRatio} Tools Installed`)}
              </h2>
              <p className="mt-0.5 text-xs text-white/65">
                {t('Sistema detectado:', 'Detected OS:')} <code className="rounded bg-white/10 px-1.5 py-0.5">{deps?.platform || 'linux'}</code>.{' '}
                {t('Comandos listos para copiar y aprobar en terminal.', 'Commands ready to copy and run in terminal.')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRefreshDeps()}
              disabled={busyAction === 'deps'}
              className="mg-glass-pill inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'deps' ? 'animate-spin' : ''}`} />
              {t('Re-verificar Motor', 'Re-check Engine')}
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(deps?.tools || []).map((tool) => (
              <div
                key={tool.id}
                className="rounded-2xl border border-white/12 bg-black/35 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white">{tool.name}</h3>
                    <p className="text-xs text-white/60">{tool.role}</p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      tool.installed
                        ? 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                        : 'border border-amber-400/35 bg-amber-500/15 text-amber-200'
                    }`}
                  >
                    {tool.installed ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" /> {t('Lista', 'Ready')}
                      </>
                    ) : (
                      t('Pendiente', 'Pending')
                    )}
                  </span>
                </div>

                {tool.installed && (tool.version || tool.source) && (
                  <p className="mt-2 text-[11px] text-white/55">
                    {t('Detectado:', 'Detected:')} <span className="text-white/85">{tool.version || 'OK'}</span>
                    {tool.source ? ` (${tool.source})` : ''}
                  </p>
                )}

                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/55 px-3 py-2 font-mono text-xs text-white/90">
                  <span className="truncate">{tool.installCommand}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyCommand(tool.id, tool.installCommand)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-sans font-semibold text-white hover:bg-white/20"
                  >
                    <Copy className="h-3 w-3" />
                    {copiedCmdId === tool.id ? t('Copiado', 'Copied') : t('Copiar', 'Copy')}
                  </button>
                </div>

                {tool.note && <p className="mt-2 text-[11px] text-white/55">{tool.note}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* STEP 3: References -> reglas/estilo.md */}
      {showOptionalTools && activeStep === 3 && (
        <section className="grid gap-4 lg:grid-cols-12">
          <div className="mg-glass rounded-3xl p-4 sm:p-5 lg:col-span-5">
            <h2 className="text-base font-bold text-white">{t('Referencias opcionales', 'Optional references')}</h2>
            <p className="mt-1 text-xs text-white/65">
              {t(
                'Puedes crear el reel solo con un prompt. Sube referencias únicamente si quieres calibrar estilo.md para el flujo clásico.',
                'You can create the reel from a prompt alone. Upload references only if you want to calibrate estilo.md for the classic flow.'
              )}{' '}
              {t('Tienes', 'You have')} <strong>{workspace?.folders.Referencias.length || 0}</strong> {t('archivo(s) en', 'file(s) in')}{' '}
              <code>Referencias/</code>.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">{t('Ritmo de corte', 'Cut pace')}</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    { id: 'fast', label: isEn ? 'Fast' : 'Rápido' },
                    { id: 'medium', label: isEn ? 'Medium' : 'Medio' },
                    { id: 'cinematic', label: isEn ? 'Cinema' : 'Cine' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStylePace(opt.id)}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        stylePace === opt.id
                          ? 'border-white/30 bg-white/15 text-white'
                          : 'border-white/10 bg-black/30 text-white/65 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">{t('Transiciones', 'Transitions')}</label>
                <input
                  type="text"
                  value={styleTransitions}
                  onChange={(e) => setStyleTransitions(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/45 px-3 py-2 text-xs text-white outline-none focus:border-white/35"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">{t('Animaciones', 'Animations')}</label>
                <input
                  type="text"
                  value={styleAnimations}
                  onChange={(e) => setStyleAnimations(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/45 px-3 py-2 text-xs text-white outline-none focus:border-white/35"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">{t('Sonido', 'Sound')}</label>
                <input
                  type="text"
                  value={styleSound}
                  onChange={(e) => setStyleSound(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/45 px-3 py-2 text-xs text-white outline-none focus:border-white/35"
                />
              </div>

              <button
                type="button"
                onClick={() => void handleAnalyzeReferences()}
                disabled={busyAction === 'analyze'}
                className="rtv-cta-primary flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold"
              >
                {busyAction === 'analyze' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Wand2 className="h-4 w-4" />
                )}
                {t('Analizar Referencias → Generar estilo.md', 'Analyze References → Generate estilo.md')}
              </button>
            </div>
          </div>

          <div className="mg-glass flex flex-col rounded-3xl p-4 sm:p-5 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">reglas/estilo.md</h3>
                <p className="text-[11px] text-white/55">
                  {t('Regla persistente heredada por todos los futuros reels.', 'Persistent rule inherited by all future reels.')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveStyleGuide()}
                disabled={busyAction === 'save-style'}
                className="mg-glass-pill inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white"
              >
                {busyAction === 'save-style' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {t('Guardar', 'Save')}
              </button>
            </div>

            <textarea
              value={styleDraft}
              onChange={(e) => setStyleDraft(e.target.value)}
              rows={15}
              className="mt-3 w-full flex-1 rounded-2xl border border-white/12 bg-black/55 p-3.5 font-mono text-xs leading-relaxed text-white/90 outline-none focus:border-white/30"
              placeholder={t('# Reglas de Estilo...', '# Style Rules...')}
            />
          </div>
        </section>
      )}

      {/* STEP 4: Generator & Render Pipeline */}
      {showOptionalTools && activeStep === 4 && (
        <section className="grid gap-4 lg:grid-cols-12">
          <div className="mg-glass space-y-4 rounded-3xl p-4 sm:p-5 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">{t('Render clásico opcional', 'Optional classic render')}</h2>
              <div className="rtv-segmented flex gap-1">
                <button
                  type="button"
                  aria-pressed={audioMode === 'tts'}
                  onClick={() => setAudioMode('tts')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {t('Guion (Edge TTS)', 'Script (Edge TTS)')}
                </button>
                <button
                  type="button"
                  aria-pressed={audioMode === 'upload'}
                  onClick={() => setAudioMode('upload')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Mic className="h-3.5 w-3.5" />
                  {t('Audio propio', 'Own audio')}
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">{t('Título (opcional)', 'Title (optional)')}</label>
                <input
                  type="text"
                  value={reelTitle}
                  onChange={(e) => setReelTitle(e.target.value)}
                  placeholder={t('Ej. Top 3 trucos virales', 'e.g. Top 3 viral tricks')}
                  className="w-full rounded-xl border border-white/15 bg-black/45 px-3 py-2 text-xs text-white outline-none focus:border-white/35"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">
                  {t('Vídeo base en Videos/ (opcional)', 'Base video in Videos/ (optional)')}
                </label>
                <select
                  value={selectedVideoFile}
                  onChange={(e) => setSelectedVideoFile(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="">{t('Automático (primer vídeo o fondo oscuro 9:16)', 'Auto (first video or dark 9:16 backdrop)')}</option>
                  {videoFiles.map((f) => (
                    <option key={f.name} value={f.name}>
                      {f.name} ({formatBytes(f.sizeBytes)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {audioMode === 'tts' ? (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-white/80">
                      {t('Voz neuronal (Edge TTS)', 'Neural voice (Edge TTS)')}
                    </label>
                    <select
                      value={selectedVoice}
                      onChange={(e) => setSelectedVoice(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white outline-none"
                    >
                      {voices.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-white/80">
                      {t('Idioma subtítulos (Whisper)', 'Subtitle language (Whisper)')}
                    </label>
                    <select
                      value={selectedLanguage}
                      onChange={(e) => setSelectedLanguage(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white outline-none"
                    >
                      <option value="es">Español (es)</option>
                      <option value="en">English (en)</option>
                      <option value="ca">Català (ca)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-white/80">
                    {t('Guion narrado', 'Narrated script')}
                  </label>
                  <textarea
                    value={scriptText}
                    onChange={(e) => setScriptText(e.target.value)}
                    rows={5}
                    placeholder={t(
                      'Escribe aquí el guion del reel. Edge TTS generará la voz, Whisper sincronizará los subtítulos y FFmpeg + HyperFrames aplicarán estilo.md…',
                      'Write your reel script here. Edge TTS generates the voice, Whisper syncs subtitles, and FFmpeg + HyperFrames apply estilo.md…'
                    )}
                    className="w-full rounded-2xl border border-white/15 bg-black/45 p-3 text-sm text-white outline-none focus:border-white/35"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">
                  {t('Seleccionar audio subido en Videos/', 'Select audio uploaded to Videos/')}
                </label>
                <select
                  value={selectedAudioFile}
                  onChange={(e) => setSelectedAudioFile(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="">{t('-- Elige un .mp3 / .wav / .m4a --', '-- Choose an .mp3 / .wav / .m4a --')}</option>
                  {audioFiles.map((f) => (
                    <option key={f.name} value={f.name}>
                      {f.name} ({formatBytes(f.sizeBytes)})
                    </option>
                  ))}
                </select>
                {audioFiles.length === 0 && (
                  <p className="mt-1.5 text-xs text-amber-200/80">
                    {t('Sube primero tu archivo de audio en el Paso 1 (carpeta', 'Upload your audio file in Step 1 first (folder')} <code>Videos/</code>).
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 text-xs text-white/80">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={useStyleGuide}
                  onChange={(e) => setUseStyleGuide(e.target.checked)}
                  className="rounded border-white/30 bg-black"
                />
                {t('Aplicar reglas de', 'Apply rules from')} <code>reglas/estilo.md</code>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={enableWhoosh}
                  onChange={(e) => setEnableWhoosh(e.target.checked)}
                  className="rounded border-white/30 bg-black"
                />
                <Volume2 className="h-3.5 w-3.5 text-white/60" />
                {t('Transiciones con whoosh', 'Whoosh transitions')}
              </label>
            </div>

            <button
              type="button"
              onClick={() => void handleStartRender()}
              disabled={busyAction === 'render' || activeJob?.status === 'running'}
              className="rtv-cta-primary flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold"
            >
              {busyAction === 'render' || activeJob?.status === 'running' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              {activeJob?.status === 'running' ? t('Renderizando Reel…', 'Rendering Reel…') : t('Renderizar Reel (9:16)', 'Render Reel (9:16)')}
            </button>

            {/* Live Progress Bar 0% -> 100% */}
            {activeJob && (
              <div className="rounded-2xl border border-white/12 bg-black/45 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">{activeJob.stage}</span>
                  <span className="font-mono font-bold text-white tabular-nums">
                    {activeJob.progress}%
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      activeJob.status === 'failed'
                        ? 'bg-rose-500'
                        : activeJob.status === 'completed'
                        ? 'bg-emerald-400'
                        : 'bg-white'
                    }`}
                    style={{ width: `${Math.max(4, Math.min(100, activeJob.progress))}%` }}
                  />
                </div>
                {activeJob.logs.length > 0 && (
                  <ul className="mt-2.5 max-h-28 space-y-1 overflow-y-auto font-mono text-[11px] text-white/65">
                    {activeJob.logs.map((line, i) => (
                      <li key={i}>• {line}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Preview & Exportar/ gallery */}
          <div className="mg-glass flex flex-col space-y-4 rounded-3xl p-4 sm:p-5 lg:col-span-5">
            <h3 className="text-sm font-bold text-white">{t('Vista Previa y Exportar/', 'Preview & Exportar/')}</h3>

            {previewUrl ? (
              <div className="space-y-2.5">
                <div className="mx-auto aspect-[9/16] max-h-[420px] overflow-hidden rounded-2xl border border-white/15 bg-black">
                  <video
                    src={previewUrl}
                    controls
                    playsInline
                    className="h-full w-full object-contain"
                  />
                </div>
                <a
                  href={`${previewUrl}?download=1`}
                  className="mg-glass-pill flex w-full items-center justify-center gap-2 py-2.5 text-xs font-bold text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('Descargar MP4', 'Download MP4')}
                </a>
              </div>
            ) : (
              <div className="flex aspect-[9/16] max-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-black/35 p-6 text-center">
                <Clapperboard className="h-8 w-8 text-white/35" />
                <p className="mt-2 text-xs text-white/55">
                  {t(
                    'Aquí aparecerá la vista previa vertical 9:16 al finalizar el renderizado.',
                    'Your vertical 9:16 preview will appear here once rendering finishes.'
                  )}
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-white/75">
                {t(`Últimos renders en Exportar/ (${workspace?.folders.Exportar.length || 0})`, `Recent renders in Exportar/ (${workspace?.folders.Exportar.length || 0})`)}
              </p>
              <div className="max-h-40 space-y-1.5 overflow-y-auto custom-scrollbar">
                {(workspace?.folders.Exportar || []).map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewUrl(item.url)}
                      className="min-w-0 flex-1 text-left font-medium text-white/90 hover:text-white"
                    >
                      <span className="block truncate">{item.name}</span>
                      <span className="text-[10px] text-white/50">{formatBytes(item.sizeBytes)}</span>
                    </button>
                    <a
                      href={`${item.url}?download=1`}
                      className="rounded-lg p-1.5 text-white/75 hover:bg-white/10 hover:text-white"
                      title={t('Descargar', 'Download')}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

export default ReelsStudioWorldView;
