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

type ReelsFolder = 'Videos' | 'Referencias' | 'Exportar';
type StudioStep = 1 | 2 | 3 | 4;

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

export function ReelsStudioWorldView() {
  const [activeStep, setActiveStep] = useState<StudioStep>(1);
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
  const [styleTransitions, setStyleTransitions] = useState('Cortes rápidos al golpe de ritmo cada 2.0–2.8 segundos.');
  const [styleAnimations, setStyleAnimations] = useState('Todo entra con rebote expresivo (pop/spring) y zoom suave.');
  const [styleSound, setStyleSound] = useState('Efecto whoosh sutil en cada transición y voz limpia al frente.');

  // Step 4: Generator & Render
  const [audioMode, setAudioMode] = useState<'tts' | 'upload'>('tts');
  const [reelTitle, setReelTitle] = useState('');
  const [scriptText, setScriptText] = useState('');
  const [selectedVoice, setSelectedVoice] = useState('es-ES-AlvaroNeural');
  const [selectedLanguage, setSelectedLanguage] = useState('es');
  const [selectedAudioFile, setSelectedAudioFile] = useState('');
  const [selectedVideoFile, setSelectedVideoFile] = useState('');
  const [useStyleGuide, setUseStyleGuide] = useState(true);
  const [enableWhoosh, setEnableWhoosh] = useState(true);
  const [activeJob, setActiveJob] = useState<ReelsRenderJob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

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
      notify('err', 'No se pudo cargar el estado de ReelsStudio.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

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
      if (!json.ok) throw new Error(json.error || 'Error creando carpetas');
      setWorkspace(json.workspace);
      setStyleDraft(json.workspace.styleGuideContent || '');
      notify('ok', 'Workspace reels-studio/ inicializado correctamente.');
    } catch (err) {
      notify('err', (err as Error)?.message || 'Error inicializando workspace.');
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
      if (!json.ok) throw new Error(json.error || 'Error subiendo archivo');
      if (json.workspace) setWorkspace(json.workspace);
      notify('ok', `Archivo "${json.file?.name || file.name}" guardado en ${folder}/.`);
    } catch (err) {
      notify('err', (err as Error)?.message || 'No se pudo subir el archivo.');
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
      if (!json.ok) throw new Error(json.error || 'No se pudo eliminar');
      if (json.workspace) setWorkspace(json.workspace);
      notify('ok', `Eliminado ${folder}/${name}.`);
    } catch (err) {
      notify('err', (err as Error)?.message || 'Error eliminando archivo.');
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
        notify('ok', `Motor verificado: ${json.dependencies.installedCount}/${json.dependencies.totalCount} herramientas listas.`);
      }
    } catch {
      notify('err', 'Error verificando dependencias.');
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
      notify('err', 'No se pudo copiar el comando.');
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
      if (!json.ok) throw new Error(json.error || 'Error analizando referencias');
      setStyleDraft(json.styleGuideContent || '');
      notify(
        'ok',
        json.analyzedCount > 0
          ? `estilo.md generado analizando ${json.analyzedCount} referencia(s).`
          : 'Plantilla asistida guardada en reglas/estilo.md.'
      );
      await loadWorkspaceAndDeps();
    } catch (err) {
      notify('err', (err as Error)?.message || 'No se pudo generar estilo.md.');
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
      if (!json.ok) throw new Error(json.error || 'Error guardando estilo.md');
      setStyleDraft(json.styleGuideContent || styleDraft);
      notify('ok', 'reglas/estilo.md guardado correctamente.');
    } catch (err) {
      notify('err', (err as Error)?.message || 'Error guardando reglas/estilo.md.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartRender = async () => {
    if (audioMode === 'tts' && !scriptText.trim()) {
      notify('err', 'Escribe un guion para generar la voz con Edge TTS.');
      return;
    }
    if (audioMode === 'upload' && !selectedAudioFile) {
      notify('err', 'Selecciona un archivo de audio subido en Videos/.');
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
      if (!json.ok || !json.job) throw new Error(json.error || 'No se pudo iniciar el render');
      setActiveJob(json.job);
      setPreviewUrl(null);

      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
      const jobId = json.job.id;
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
                notify('ok', `Reel listo en Exportar/${jJson.job.outputFileName}`);
                void loadWorkspaceAndDeps();
              } else if (jJson.job.status === 'failed') {
                notify('err', jJson.job.error || 'Error durante el renderizado.');
              }
            }
          }
        } catch {
          // ignore transient poll error
        }
      }, 900);
    } catch (err) {
      notify('err', (err as Error)?.message || 'Error iniciando renderizado.');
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

  const steps: Array<{ id: StudioStep; title: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 1, title: 'Workspace', subtitle: 'Carpetas y assets', icon: FolderOpen },
    { id: 2, title: 'Motor 4/4', subtitle: 'Dependencias', icon: Cpu },
    { id: 3, title: 'estilo.md', subtitle: 'Referencias', icon: FileCode2 },
    { id: 4, title: 'Render', subtitle: 'Generador 9:16', icon: Clapperboard },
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
                  100 % Local y Gratuito
                </span>
                <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-xs font-medium text-white/80 tabular-nums">
                  Motor {depsRatio}
                </span>
              </div>
              <p className="mt-1 text-sm text-white/70">
                Estudio vertical 9:16 con HyperFrames, FFmpeg, Whisper y Edge TTS. Independiente de CineStudio.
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
              Actualizar
            </button>
          </div>
        </div>

        {/* Subtle internet notice for Edge TTS */}
        <div className="mt-4 flex items-center gap-2 rounded-2xl border border-sky-400/20 bg-sky-500/10 px-3.5 py-2 text-xs text-sky-100/90">
          <Wifi className="h-3.5 w-3.5 shrink-0 text-sky-300" />
          <span>
            <strong>Nota de conectividad:</strong> FFmpeg, Whisper y HyperFrames trabajan en local;{' '}
            <code className="rounded bg-white/10 px-1">edge-tts</code> requiere conexión a internet para sintetizar la voz neuronal de Microsoft.
          </span>
        </div>

        {/* 4-Step Tabs */}
        <div className="rtv-segmented mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {steps.map((step) => {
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
                  <span className="block truncate text-xs font-bold">
                    {step.id}. {step.title}
                  </span>
                  <span className="block truncate text-[11px] text-white/55">{step.subtitle}</span>
                </span>
              </button>
            );
          })}
        </div>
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

      {/* STEP 1: Workspace & Folders */}
      {activeStep === 1 && (
        <section className="space-y-4">
          <div className="mg-glass rounded-3xl p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-bold text-white">1. Workspace y Estructura de Carpetas</h2>
                <p className="mt-0.5 text-xs text-white/65">
                  Ruta activa: <code className="rounded bg-white/10 px-1.5 py-0.5 text-white/90">{workspace?.rootDir || 'reels-studio/'}</code>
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
                {workspace?.initialized ? 'Verificar / Reparar Carpetas' : 'Crear Estructura reels-studio/'}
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
                            ? 'Vídeos base y audios (.mp4, .mp3, .wav)'
                            : folder === 'Referencias'
                            ? '2–3 reels virales para estilo.md'
                            : 'Reels finales (reel_01.mp4…)'}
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
                        <span>Subir a {folder}/</span>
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
                        <p className="py-4 text-center text-xs text-white/45">Carpeta vacía</p>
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
                                  title="Descargar"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDeleteFile(folder, item.name)}
                                className="rounded-lg p-1.5 text-white/55 hover:bg-rose-500/20 hover:text-rose-200"
                                title="Eliminar"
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
      {activeStep === 2 && (
        <section className="mg-glass rounded-3xl p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-white">
                2. Motor de Vídeo · {depsRatio} Herramientas Instaladas
              </h2>
              <p className="mt-0.5 text-xs text-white/65">
                Sistema detectado: <code className="rounded bg-white/10 px-1.5 py-0.5">{deps?.platform || 'linux'}</code>. Comandos listos para copiar y aprobar en terminal.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRefreshDeps()}
              disabled={busyAction === 'deps'}
              className="mg-glass-pill inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'deps' ? 'animate-spin' : ''}`} />
              Re-verificar Motor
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
                        <CheckCircle2 className="h-3 w-3" /> Lista
                      </>
                    ) : (
                      'Pendiente'
                    )}
                  </span>
                </div>

                {tool.installed && (tool.version || tool.source) && (
                  <p className="mt-2 text-[11px] text-white/55">
                    Detectado: <span className="text-white/85">{tool.version || 'OK'}</span>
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
                    {copiedCmdId === tool.id ? 'Copiado' : 'Copiar'}
                  </button>
                </div>

                {tool.note && <p className="mt-2 text-[11px] text-white/55">{tool.note}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* STEP 3: References -> reglas/estilo.md */}
      {activeStep === 3 && (
        <section className="grid gap-4 lg:grid-cols-12">
          <div className="mg-glass rounded-3xl p-4 sm:p-5 lg:col-span-5">
            <h2 className="text-base font-bold text-white">3. Analizar Referencias</h2>
            <p className="mt-1 text-xs text-white/65">
              Tienes <strong>{workspace?.folders.Referencias.length || 0}</strong> archivo(s) en{' '}
              <code>Referencias/</code>. Ajusta el estilo y genera <code>reglas/estilo.md</code>.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">Ritmo de corte</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    { id: 'fast', label: 'Rápido' },
                    { id: 'medium', label: 'Medio' },
                    { id: 'cinematic', label: 'Cine' },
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
                <label className="mb-1 block text-xs font-semibold text-white/80">Transiciones</label>
                <input
                  type="text"
                  value={styleTransitions}
                  onChange={(e) => setStyleTransitions(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/45 px-3 py-2 text-xs text-white outline-none focus:border-white/35"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">Animaciones</label>
                <input
                  type="text"
                  value={styleAnimations}
                  onChange={(e) => setStyleAnimations(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/45 px-3 py-2 text-xs text-white outline-none focus:border-white/35"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">Sonido</label>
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
                Analizar Referencias → Generar estilo.md
              </button>
            </div>
          </div>

          <div className="mg-glass flex flex-col rounded-3xl p-4 sm:p-5 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">reglas/estilo.md</h3>
                <p className="text-[11px] text-white/55">
                  Regla persistente heredada por todos los futuros reels.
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
                Guardar
              </button>
            </div>

            <textarea
              value={styleDraft}
              onChange={(e) => setStyleDraft(e.target.value)}
              rows={15}
              className="mt-3 w-full flex-1 rounded-2xl border border-white/12 bg-black/55 p-3.5 font-mono text-xs leading-relaxed text-white/90 outline-none focus:border-white/30"
              placeholder="# Reglas de Estilo..."
            />
          </div>
        </section>
      )}

      {/* STEP 4: Generator & Render Pipeline */}
      {activeStep === 4 && (
        <section className="grid gap-4 lg:grid-cols-12">
          <div className="mg-glass space-y-4 rounded-3xl p-4 sm:p-5 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">4. Generador y Renderizado 9:16</h2>
              <div className="rtv-segmented flex gap-1">
                <button
                  type="button"
                  aria-pressed={audioMode === 'tts'}
                  onClick={() => setAudioMode('tts')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Guion (Edge TTS)
                </button>
                <button
                  type="button"
                  aria-pressed={audioMode === 'upload'}
                  onClick={() => setAudioMode('upload')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Mic className="h-3.5 w-3.5" />
                  Audio propio
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">Título (opcional)</label>
                <input
                  type="text"
                  value={reelTitle}
                  onChange={(e) => setReelTitle(e.target.value)}
                  placeholder="Ej. Top 3 trucos virales"
                  className="w-full rounded-xl border border-white/15 bg-black/45 px-3 py-2 text-xs text-white outline-none focus:border-white/35"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">
                  Vídeo base en Videos/ (opcional)
                </label>
                <select
                  value={selectedVideoFile}
                  onChange={(e) => setSelectedVideoFile(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="">Automático (primer vídeo o fondo oscuro 9:16)</option>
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
                      Voz neuronal (Edge TTS)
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
                      Idioma subtítulos (Whisper)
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
                    Guion narrado
                  </label>
                  <textarea
                    value={scriptText}
                    onChange={(e) => setScriptText(e.target.value)}
                    rows={5}
                    placeholder="Escribe aquí el guion del reel. Edge TTS generará la voz, Whisper sincronizará los subtítulos y FFmpeg + HyperFrames aplicarán estilo.md…"
                    className="w-full rounded-2xl border border-white/15 bg-black/45 p-3 text-sm text-white outline-none focus:border-white/35"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-semibold text-white/80">
                  Seleccionar audio subido en Videos/
                </label>
                <select
                  value={selectedAudioFile}
                  onChange={(e) => setSelectedAudioFile(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="">-- Elige un .mp3 / .wav / .m4a --</option>
                  {audioFiles.map((f) => (
                    <option key={f.name} value={f.name}>
                      {f.name} ({formatBytes(f.sizeBytes)})
                    </option>
                  ))}
                </select>
                {audioFiles.length === 0 && (
                  <p className="mt-1.5 text-xs text-amber-200/80">
                    Sube primero tu archivo de audio en el Paso 1 (carpeta <code>Videos/</code>).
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
                Aplicar reglas de <code>reglas/estilo.md</code>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={enableWhoosh}
                  onChange={(e) => setEnableWhoosh(e.target.checked)}
                  className="rounded border-white/30 bg-black"
                />
                <Volume2 className="h-3.5 w-3.5 text-white/60" />
                Transiciones con whoosh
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
              {activeJob?.status === 'running' ? 'Renderizando Reel…' : 'Renderizar Reel (9:16)'}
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
            <h3 className="text-sm font-bold text-white">Vista Previa y Exportar/</h3>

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
                  Descargar MP4
                </a>
              </div>
            ) : (
              <div className="flex aspect-[9/16] max-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-black/35 p-6 text-center">
                <Clapperboard className="h-8 w-8 text-white/35" />
                <p className="mt-2 text-xs text-white/55">
                  Aquí aparecerá la vista previa vertical 9:16 al finalizar el renderizado.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-white/75">
                Últimos renders en Exportar/ ({workspace?.folders.Exportar.length || 0})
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
                      title="Descargar"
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
