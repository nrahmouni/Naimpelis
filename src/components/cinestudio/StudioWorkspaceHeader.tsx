import { buildAuthHeaders } from '../../firebase';
import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  FileJson,
  Film,
  Flame,
  Package,
  PlayCircle,
  Trash2,
} from 'lucide-react';
import type { CineStudioProject } from '../../../shared/cineStudioTypes';
import {
  buildNarrativeArcPlan,
  evaluateExportReadiness,
  filterVerifiedCandidates,
} from '../../../shared/cineStudioEditorialAudit';
import { RiffanSubBrandLockup } from '../ui/RiffanIcons';

export type StudioStep = 'create' | 'pack' | 'import' | 'parts' | 'edit';
export type StudioViewMode = 'wizard' | 'viral_studio';

interface Props {
  projects: CineStudioProject[];
  project: CineStudioProject | null;
  step: StudioStep;
  viewMode?: StudioViewMode;
  onViewMode?: (mode: StudioViewMode) => void;
  onStep: (step: StudioStep) => void;
  onProject: (id: string) => void;
  onDelete: (id: string) => void;
  dirty: boolean;
}

const steps = [
  { id: 'create', icon: Film, title: 'Plan y Película', description: 'Resumen, clips y SRT' },
  { id: 'pack', icon: Package, title: 'Paquete IA', description: '.MD o .ZIP + Viral Pack' },
  { id: 'import', icon: FileJson, title: 'Importar guion', description: 'Pegar o subir JSON V3' },
  { id: 'parts', icon: PlayCircle, title: 'Revisar y exportar', description: 'Vista previa y MP4' },
] as const;

const clock = (value: number) => {
  const sec = Math.max(0, Math.floor(value));
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
};

export function StudioWorkspaceHeader({
  projects,
  project,
  step,
  viewMode = 'wizard',
  onViewMode,
  onStep,
  onProject,
  onDelete,
  dirty,
}: Props) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const target = projects.find((p) => p.id === confirmId);
  const currentStepForNav: StudioStep = step === 'edit' ? 'parts' : step;
  const currentIdx = steps.findIndex((s) => s.id === currentStepForNav);
  const progressPct = currentIdx >= 0 ? Math.round(((currentIdx + 1) / steps.length) * 100) : 25;

  return (
    <header className="rtv-studio-header rounded-2xl bg-[#101018] border border-white/[0.06] p-4 sm:p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <RiffanSubBrandLockup brand="cinestudio" size="md" />
          <p className="text-xs sm:text-sm text-[#A8ACBC]">
            Flujo de 4 pasos · Resumen por partes y clips virales · Vertical 9:16
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
          {onViewMode && (
            <div
              role="tablist"
              aria-label="Modo de CineStudio Pro"
              className="inline-flex rounded-xl bg-[#090A10] border border-white/[0.08] p-1 self-start sm:self-end shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'wizard'}
                onClick={() => onViewMode('wizard')}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  viewMode === 'wizard'
                    ? 'bg-emerald-500/20 text-emerald-100 border border-emerald-400/40'
                    : 'text-zinc-400 hover:text-white border border-transparent'
                }`}
              >
                <Film size={14} className="shrink-0" />
                <span>Crear (4 pasos)</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'viral_studio'}
                onClick={() => onViewMode('viral_studio')}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  viewMode === 'viral_studio'
                    ? 'bg-rose-500/20 text-rose-100 border border-rose-400/45'
                    : 'text-zinc-400 hover:text-white border border-transparent'
                }`}
              >
                <Flame size={14} className="shrink-0" />
                <span>Viral Studio</span>
              </button>
            </div>
          )}

          {projects.length > 0 && (
            <div className="flex items-end gap-2 sm:min-w-[260px]">
              <label className="min-w-0 flex-1 text-xs font-medium text-[#A4A8B8]">
                Proyecto activo
                <select
                  value={project?.id || ''}
                  onChange={(e) => {
                    setConfirmId(null);
                    if (e.target.value) onProject(e.target.value);
                  }}
                  className="block w-full min-h-[44px] mt-1 rounded-xl bg-[#181824] border border-white/[0.08] px-3 text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
                >
                  <option value="" disabled>
                    Selecciona un proyecto
                  </option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} · {p.partCount > 0 ? `${p.partCount}p` : '0p'}
                      {p.viralClips?.length ? ` + ${p.viralClips.length} clips` : ''}
                    </option>
                  ))}
                </select>
              </label>
              {project && (
                <button
                  type="button"
                  aria-label="Eliminar proyecto"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#181824] border border-white/[0.08] hover:bg-rose-500/20 text-zinc-300 hover:text-rose-300 inline-flex items-center justify-center cursor-pointer transition-colors"
                  onClick={() => setConfirmId(project.id)}
                >
                  <Trash2 size={18} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {target && (
        <div
          role="alert"
          className="rtv-studio-confirm rounded-xl bg-[#1C1218] p-3.5 flex items-start gap-3"
        >
          <AlertTriangle size={20} className="text-rose-400 shrink-0 mt-0.5" />
          <div className="flex-1">
            <strong className="text-sm text-white">¿Eliminar {target.title}?</strong>
            <p className="text-xs text-zinc-300 mt-0.5">
              Se eliminará este proyecto. Esta acción no se puede deshacer desde esta pantalla.
            </p>
            <div className="flex flex-wrap gap-2 mt-3">
              <button
                type="button"
                className="min-h-[44px] px-4 rounded-xl bg-[#222230] hover:bg-[#2A2A3B] text-xs font-semibold text-white cursor-pointer"
                onClick={() => setConfirmId(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs text-white font-semibold cursor-pointer"
                onClick={() => {
                  onDelete(target.id);
                  setConfirmId(null);
                }}
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {viewMode === 'wizard' && (
        <div className="space-y-2">
          <nav className="grid grid-cols-2 lg:grid-cols-4 gap-2" aria-label="Flujo de edición">
            {steps.map(({ id, icon: Icon, title, description }, i) => {
              const isCurrent = currentStepForNav === id;
              const isCompleted = currentIdx > i;
              const isDisabled = id === 'parts' && !project;
              const StepIcon = isCompleted ? Check : Icon;
              return (
                <button
                  type="button"
                  key={id}
                  aria-current={isCurrent ? 'step' : undefined}
                  disabled={isDisabled}
                  onClick={() => onStep(id)}
                  className={`min-h-[60px] px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    isCurrent
                      ? 'bg-emerald-500/15 border-emerald-400/55 text-white'
                      : isCompleted
                        ? 'bg-[#151A1C] border-emerald-400/20 text-zinc-200 hover:bg-[#192226]'
                        : 'bg-[#161722] border-white/[0.08] text-zinc-300 hover:bg-[#1E2030]'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${
                      isCurrent
                        ? 'bg-emerald-500/25 text-emerald-200'
                        : isCompleted
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-white/[0.06] text-zinc-400'
                    }`}
                  >
                    <StepIcon size={16} />
                  </span>
                  <span className="min-w-0">
                    <strong className="block text-xs font-bold leading-tight whitespace-nowrap truncate">
                      {i + 1}. {title}
                    </strong>
                    <small
                      className={`block text-[11px] leading-tight truncate mt-0.5 ${
                        isCurrent ? 'text-emerald-100/80' : 'text-zinc-400'
                      }`}
                    >
                      {description}
                    </small>
                  </span>
                </button>
              );
            })}
          </nav>
          <div
            className="h-[2px] w-full rounded-full bg-white/[0.06] overflow-hidden"
            aria-hidden="true"
          >
            <div
              className="h-full bg-emerald-400/80 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {project &&
        project.status !== 'analyzing' &&
        project.aiEngineMeta?.fallbackUsed &&
        project.aiEngineMeta.fallbackReason && (
          <p role="status" className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-200">
            {project.aiEngineMeta.fallbackReason}
          </p>
        )}
      {project && dirty && (
        <p role="status" className="text-xs font-medium text-amber-300">
          Hay cambios sin renderizar. Revisa y exporta la versión actual antes de compartir.
        </p>
      )}
    </header>
  );
}

export function StudioEditorialReview({
  project,
  dirty,
}: {
  project: CineStudioProject;
  dirty: boolean;
}) {
  const [visionBusy, setVisionBusy] = useState(false);
  const [visionReview, setVisionReview] = useState<{ id: string; updatedAt: number; text: string } | null>(null);
  const reviewFrames = async () => {
    setVisionBusy(true);
    setVisionReview(null);
    try {
      const response = await fetch('/api/cinestudio/ai/tokenlab-frames', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ projectId: project.id }),
      });
      const data = await response.json();
      setVisionReview({ id: project.id, updatedAt: project.updatedAt, text: response.ok ? data.review : data.error });
    } catch {
      setVisionReview({ id: project.id, updatedAt: project.updatedAt, text: 'No se pudo completar la revisión visual.' });
    } finally { setVisionBusy(false); }
  };
  const gate = evaluateExportReadiness(project, { hasUnrenderedChanges: dirty });
  const candidates = React.useMemo(
    () => filterVerifiedCandidates(project.candidatePool || []),
    [project.candidatePool]
  );
  const count = Math.min(
    5,
    Math.max(2, project.partCount, candidates.length >= 4 ? 4 : candidates.length),
    candidates.length
  );
  const beats = React.useMemo(() => {
    try {
      return count >= 2 ? buildNarrativeArcPlan(candidates, count) : [];
    } catch {
      return [];
    }
  }, [candidates, count]);
  return (
    <details className="rtv-studio-review">
      <summary>
        <div className="flex items-center gap-3 min-w-0">
          {gate.readyForExport ? (
            <Check className="text-emerald-400 shrink-0" size={22} />
          ) : (
            <AlertTriangle className="text-amber-400 shrink-0" size={22} />
          )}
          <div>
            <strong>Revisión editorial</strong>
            <p className="text-xs text-[var(--text-secondary)]">
              {gate.readyForExport
                ? 'Comprobaciones técnicas superadas'
                : 'Hay comprobaciones pendientes'}
            </p>
          </div>
        </div>
        <span className="ml-auto font-semibold tabular-nums">{gate.scorePct}%</span>
        <ChevronDown size={20} />
      </summary>
      <div className="rtv-studio-review-body">
        <p className="text-sm text-[var(--text-secondary)]">
          {project.editorialEvidence
            ? 'Montaje basado en muestras reales. Verifica los cortes y el audio antes de publicar.'
            : 'Proyecto del editor clásico. Crea un proyecto nuevo para utilizar el análisis de tomas verificadas.'}
        </p>
        {project.analysis && (
          <p className="text-sm">
            {project.analysis.visualSamplesAnalyzed} fotogramas ·{' '}
            {project.analysis.extractedSubtitleCuesCount} líneas de subtítulos ·{' '}
            {project.analysis.strategyUsed === 'heuristic_scene_detect'
              ? 'Análisis local'
              : 'Análisis multimodal'}
          </p>
        )}
        {project.scenes.some(scene => scene.thumbnailDataUrl?.startsWith('data:image/')) && (
          <button type="button" className="cs-btn cs-btn-sm" disabled={visionBusy || dirty} onClick={() => void reviewFrames()}>
            {visionBusy ? 'Revisando tomas…' : 'Revisar encuadres con AMD'}
          </button>
        )}
        {visionReview?.id === project.id && visionReview.updatedAt === project.updatedAt &&
          <p role="status" className="whitespace-pre-wrap text-sm">{visionReview.text}</p>}
        <div className="rtv-studio-checks">
          {gate.checks.map((check) => (
            <article key={check.id} data-status={check.status}>
              <strong>{check.label}</strong>
              <span>{check.detail}</span>
            </article>
          ))}
        </div>
        {beats.length > 0 && (
          <section>
            <h3 className="font-semibold mb-3">
              Arco narrativo · {candidates.length} tomas válidas
            </h3>
            <div className="rtv-studio-beats">
              {beats.map((beat) => (
                <article key={beat.candidate.id}>
                  <strong>{beat.roleLabel}</strong>
                  <span>
                    {clock(beat.candidate.startSec)} · {Math.round(beat.intensityScore * 100)}%
                  </span>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    </details>
  );
}
