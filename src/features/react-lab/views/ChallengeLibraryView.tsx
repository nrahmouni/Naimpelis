import React, { useMemo, useState } from 'react';
import type {
  CompetencyAxis,
  LabLevel,
  LabMode,
  ReactLabPersistedState,
} from '../../../shared/reactLabMerge';
import { AcademyButton, AcademyCard, ProgressBar, StatusLabel } from '../reactLabCoreBundle';
import { resolveChallengeMasteryState } from '../engine/evaluationEngine';
import type { ChallengeScenario } from '../types';

interface ChallengeLibraryViewProps {
  challenges: ChallengeScenario[];
  labState: ReactLabPersistedState;
  onOpenChallenge: (challengeId: string) => void;
}

const LEVEL_LABELS: Record<'all' | LabLevel, string> = {
  all: 'Todas las dificultades',
  basico: 'Básico / Fundamentals',
  medium: 'Intermediate / Medium',
  senior: 'Senior / Advanced',
  tipos: 'TypeScript Core',
};

const MODE_LABELS: Record<'all' | LabMode, string> = {
  all: 'Todos los modos',
  'a-mano': 'A Mano (Sin andamiaje)',
  refactoring: 'Refactoring Clean',
  'agente-ia': 'Auditoría Agente IA',
};

const COMPETENCY_LABELS: Record<'all' | CompetencyAxis, string> = {
  all: 'Todas las competencias',
  tsEstricto: 'TypeScript Estricto',
  cleanArchitecture: 'Clean Architecture',
  asincronia: 'Asincronía',
  testing: 'Testing',
  refactoring: 'Refactoring',
  auditoriaIa: 'Auditoría IA',
};

interface ProgressiveProjectTrackItem {
  step: number;
  title: string;
  stackFocus: string;
  description: string;
  level: LabLevel;
  challengeIndex: number;
}

const PROGRESSIVE_PROJECTS_TRACK: readonly ProgressiveProjectTrackItem[] = [
  {
    step: 1,
    title: 'Mini-Dashboard de Métricas y Fracciones',
    stackFocus: 'Componentes Puros · Props · Tailwind',
    description: 'Componentes desacoplados con estado local predecible y props estrictas.',
    level: 'basico',
    challengeIndex: 0,
  },
  {
    step: 2,
    title: 'Editor con Pila Undo/Redo Inmutable',
    stackFocus: 'useState · Patrón Command · Inmutabilidad',
    description: 'Gestión de historial de acciones sin mutar referencias congeladas.',
    level: 'senior',
    challengeIndex: 5,
  },
  {
    step: 3,
    title: 'Catálogo Async con Caché y Cancelación',
    stackFocus: 'AbortController · useRef · useMemo',
    description: 'Peticiones sin race conditions, cancelación automática y cálculo derivado.',
    level: 'medium',
    challengeIndex: 2,
  },
  {
    step: 4,
    title: 'Flujo Multidivisa / FSM con Uniones Discriminadas',
    stackFocus: 'useReducer · TypeScript Estricto',
    description: 'Máquina de estados finita imposible de llevar a estados contradictorios.',
    level: 'tipos',
    challengeIndex: 3,
  },
  {
    step: 5,
    title: 'Arquitectura Modular con Context y Hooks',
    stackFocus: 'Context API · Custom Hooks · Rendimiento',
    description: 'Separación de dominio puro y componentes presentacionales sin prop drilling.',
    level: 'senior',
    challengeIndex: 6,
  },
  {
    step: 6,
    title: 'Capstone Integrador con Testing RTL y Auditoría AST',
    stackFocus: 'Vitest · Accesibilidad ARIA · Cero Any',
    description: 'Entrega final verificada por criterios de aceptación y auditor AST.',
    level: 'senior',
    challengeIndex: 7,
  },
];

export const ChallengeLibraryView: React.FC<ChallengeLibraryViewProps> = ({
  challenges,
  labState,
  onOpenChallenge,
}) => {
  const [search, setSearch] = useState<string>('');
  const [level, setLevel] = useState<'all' | LabLevel>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'mastered' | 'passed' | 'in_progress' | 'pending'>('all');
  const [modeFilter, setModeFilter] = useState<'all' | LabMode>('all');
  const [competencyFilter, setCompetencyFilter] = useState<'all' | CompetencyAxis>('all');
  const [durationFilter, setDurationFilter] = useState<'all' | 'short' | 'medium' | 'long'>('all');
  const [sortBy, setSortBy] = useState<'number' | 'difficulty' | 'duration' | 'score'>('number');
  const [showProjectsTrack, setShowProjectsTrack] = useState<boolean>(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = challenges.filter((c) => {
      if (level !== 'all' && c.level !== level) return false;
      if (modeFilter !== 'all' && c.mode !== modeFilter) return false;
      if (competencyFilter !== 'all' && !c.competencies.includes(competencyFilter)) return false;
      if (durationFilter === 'short' && c.estimatedMinutes > 18) return false;
      if (durationFilter === 'medium' && (c.estimatedMinutes <= 18 || c.estimatedMinutes > 25)) return false;
      if (durationFilter === 'long' && c.estimatedMinutes <= 25) return false;

      const mastery = resolveChallengeMasteryState(labState.challengeProgress?.[c.id]);
      if (statusFilter === 'mastered' && mastery.state !== 'DOMINADO') return false;
      if (statusFilter === 'passed' && mastery.state !== 'APROBADO' && mastery.state !== 'DOMINADO') return false;
      if (statusFilter === 'in_progress' && mastery.state !== 'PRACTICADO') return false;
      if (statusFilter === 'pending' && mastery.state !== 'VISTO') return false;

      if (q) {
        return (
          c.title.toLowerCase().includes(q) ||
          c.summary.toLowerCase().includes(q) ||
          String(c.number).includes(q) ||
          c.competencies.some((ax) => ax.toLowerCase().includes(q))
        );
      }
      return true;
    });

    const levelOrder: Record<LabLevel, number> = { basico: 1, tipos: 2, medium: 3, senior: 4 };
    return [...list].sort((a, b) => {
      if (sortBy === 'difficulty') return levelOrder[a.level] - levelOrder[b.level] || a.number - b.number;
      if (sortBy === 'duration') return a.estimatedMinutes - b.estimatedMinutes || a.number - b.number;
      if (sortBy === 'score') {
        const sa = labState.challengeProgress?.[a.id]?.bestScore || 0;
        const sb = labState.challengeProgress?.[b.id]?.bestScore || 0;
        return sb - sa || a.number - b.number;
      }
      return a.number - b.number;
    });
  }, [
    challenges,
    competencyFilter,
    durationFilter,
    labState.challengeProgress,
    level,
    modeFilter,
    search,
    sortBy,
    statusFilter,
  ]);

  const masteryStats = useMemo(() => {
    let mastered = 0;
    let passed = 0;
    for (const c of challenges) {
      const m = resolveChallengeMasteryState(labState.challengeProgress?.[c.id]);
      if (m.state === 'DOMINADO') mastered += 1;
      if (m.state === 'APROBADO' || m.state === 'DOMINADO') passed += 1;
    }
    return { mastered, passed };
  }, [challenges, labState.challengeProgress]);

  const resetFilters = () => {
    setSearch('');
    setLevel('all');
    setStatusFilter('all');
    setModeFilter('all');
    setCompetencyFilter('all');
    setDurationFilter('all');
    setSortBy('number');
  };

  return (
    <div className="space-y-5" data-testid="challenge-library-view">
      <AcademyCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono text-[11px] rl-text-secondary">
              Biblioteca de Práctica · {challenges.length} retos · {masteryStats.mastered} dominados · {masteryStats.passed} aprobados
            </div>
            <h1 className="mt-1 text-xl font-bold rl-text-primary">
              Retos de Ingeniería y Proyectos Integradores
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AcademyButton
              variant={showProjectsTrack ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setShowProjectsTrack((v) => !v)}
            >
              {showProjectsTrack ? 'Ver todos los retos' : 'Ruta 6 Proyectos Integradores'}
            </AcademyButton>
            <AcademyButton
              variant={modeFilter === 'a-mano' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setModeFilter((m) => (m === 'a-mano' ? 'all' : 'a-mano'))}
            >
              Solo A Mano (Sin pistas)
            </AcademyButton>
            <button
              type="button"
              onClick={resetFilters}
              className="rl-btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium"
            >
              Limpiar Filtros
            </button>
          </div>
        </div>

        {/* Progressive 6-Project Track Drawer */}
        {showProjectsTrack && (
          <div className="rl-border-t pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold rl-text-primary">
                Secuencia Progresiva de Proyectos Integradores (6 pasos)
              </div>
              <span className="font-mono text-[11px] rl-text-secondary">
                Cada proyecto se valida en sandbox + exportación .zip a GitHub
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {PROGRESSIVE_PROJECTS_TRACK.map((proj) => {
                const targetChallenge =
                  challenges[Math.min(proj.challengeIndex, challenges.length - 1)] || challenges[0]!;
                const mastery = resolveChallengeMasteryState(
                  labState.challengeProgress?.[targetChallenge.id]
                );
                return (
                  <div
                    key={proj.step}
                    className="rl-surface-elevated rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="font-mono text-[11px] font-semibold"
                          style={{ color: 'var(--rl-accent-text)' }}
                        >
                          Proyecto {proj.step}/6
                        </span>
                        <StatusLabel tone={mastery.tone}>{mastery.label}</StatusLabel>
                      </div>
                      <div className="text-sm font-bold rl-text-primary">{proj.title}</div>
                      <div className="font-mono text-[11px] rl-text-secondary">{proj.stackFocus}</div>
                      <p className="text-xs rl-text-secondary leading-relaxed">{proj.description}</p>
                    </div>
                    <AcademyButton
                      variant="primary"
                      size="sm"
                      className="w-full"
                      onClick={() => onOpenChallenge(targetChallenge.id)}
                    >
                      Abrir Proyecto {proj.step} en IDE →
                    </AcademyButton>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar reto o tema..."
            aria-label="Buscar retos"
            className="rl-input rounded-lg px-3 py-2 text-xs"
          />
          <select
            aria-label="Filtrar por dificultad"
            value={level}
            onChange={(e) => setLevel(e.target.value as 'all' | LabLevel)}
            className="rl-input rounded-lg px-2.5 py-2 text-xs"
          >
            {(Object.keys(LEVEL_LABELS) as Array<'all' | LabLevel>).map((k) => (
              <option key={k} value={k}>
                {LEVEL_LABELS[k]}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrar por estado"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as 'all' | 'mastered' | 'passed' | 'in_progress' | 'pending'
              )
            }
            className="rl-input rounded-lg px-2.5 py-2 text-xs"
          >
            <option value="all">Todos los estados</option>
            <option value="mastered">Dominados (≥80 + AST OK)</option>
            <option value="passed">Aprobados</option>
            <option value="in_progress">En práctica</option>
            <option value="pending">Pendientes</option>
          </select>
          <select
            aria-label="Filtrar por modo"
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as 'all' | LabMode)}
            className="rl-input rounded-lg px-2.5 py-2 text-xs"
          >
            {(Object.keys(MODE_LABELS) as Array<'all' | LabMode>).map((k) => (
              <option key={k} value={k}>
                {MODE_LABELS[k]}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrar por competencia"
            value={competencyFilter}
            onChange={(e) => setCompetencyFilter(e.target.value as 'all' | CompetencyAxis)}
            className="rl-input rounded-lg px-2.5 py-2 text-xs"
          >
            {(Object.keys(COMPETENCY_LABELS) as Array<'all' | CompetencyAxis>).map((k) => (
              <option key={k} value={k}>
                {COMPETENCY_LABELS[k]}
              </option>
            ))}
          </select>
          <select
            aria-label="Ordenar retos"
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'number' | 'difficulty' | 'duration' | 'score')
            }
            className="rl-input rounded-lg px-2.5 py-2 text-xs"
          >
            <option value="number">Orden: #01 – #{challenges.length}</option>
            <option value="difficulty">Orden: Dificultad</option>
            <option value="duration">Orden: Duración</option>
            <option value="score">Orden: Mejor Puntuación</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'Duración: Cualquiera' },
                { id: 'short', label: 'Cortos (<= 18m)' },
                { id: 'medium', label: 'Medios (19–25m)' },
                { id: 'long', label: 'Extensos (> 25m)' },
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDurationFilter(d.id)}
                className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                  durationFilter === d.id ? 'rl-pill-btn-active' : 'rl-pill-btn'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
          <span className="font-mono text-xs tabular-nums rl-text-secondary">
            Mostrando {filtered.length} de {challenges.length}
          </span>
        </div>
      </AcademyCard>

      {/* Empty Filter State */}
      {filtered.length === 0 ? (
        <AcademyCard className="p-8 text-center space-y-3">
          <div className="text-sm font-semibold rl-text-primary">
            Ningún reto coincide con los filtros seleccionados.
          </div>
          <AcademyButton variant="primary" size="sm" onClick={resetFilters}>
            Restablecer Filtros
          </AcademyButton>
        </AcademyCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((ch) => {
            const rec = labState.challengeProgress?.[ch.id];
            const mastery = resolveChallengeMasteryState(rec);
            const bestScore = rec?.bestScore || 0;
            return (
              <article
                key={ch.id}
                className="rl-card rounded-2xl p-4 flex flex-col justify-between gap-4 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="font-semibold rl-text-secondary">
                      #{String(ch.number).padStart(2, '0')} · {ch.level.toUpperCase()} · {ch.estimatedMinutes}m
                    </span>
                    <StatusLabel tone={mastery.tone}>{mastery.label}</StatusLabel>
                  </div>
                  <h2 className="text-sm font-bold rl-text-primary">{ch.title}</h2>
                  <p className="text-xs rl-text-secondary leading-relaxed">{ch.summary}</p>
                  <div className="text-[11px] font-mono rl-text-muted">
                    {ch.mode === 'a-mano' ? 'Sin andamiaje (A Mano)' : ch.mode === 'refactoring' ? 'Refactoring' : 'Auditoría IA'} ·{' '}
                    {ch.competencies.join(' · ')}
                  </div>
                </div>

                <div className="rl-border-t space-y-2.5 pt-3">
                  <div className="flex justify-between font-mono text-[11px] rl-text-secondary tabular-nums">
                    <span>Intentos: {rec?.attempts || 0}</span>
                    <span>Mejor: {bestScore}/100</span>
                  </div>
                  <ProgressBar
                    value={bestScore}
                    heightClass="h-1.5"
                    tone={
                      mastery.state === 'DOMINADO'
                        ? 'success'
                        : mastery.state === 'APROBADO'
                          ? 'accent'
                          : 'neutral'
                    }
                  />
                  <AcademyButton
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    onClick={() => onOpenChallenge(ch.id)}
                  >
                    Abrir en Workspace →
                  </AcademyButton>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
