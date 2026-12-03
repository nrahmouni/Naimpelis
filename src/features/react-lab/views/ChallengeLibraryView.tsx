import React, { useMemo, useState } from 'react';
import type {
  CompetencyAxis,
  LabLevel,
  LabMode,
  ReactLabPersistedState,
} from '../../../shared/reactLabMerge';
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
  'a-mano': 'A Mano (Sin IA)',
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

export const ChallengeLibraryView: React.FC<ChallengeLibraryViewProps> = ({
  challenges,
  labState,
  onOpenChallenge,
}) => {
  const [search, setSearch] = useState<string>('');
  const [level, setLevel] = useState<'all' | LabLevel>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'passed' | 'in_progress' | 'pending'>('all');
  const [modeFilter, setModeFilter] = useState<'all' | LabMode>('all');
  const [competencyFilter, setCompetencyFilter] = useState<'all' | CompetencyAxis>('all');
  const [durationFilter, setDurationFilter] = useState<'all' | 'short' | 'medium' | 'long'>('all');
  const [sortBy, setSortBy] = useState<'number' | 'difficulty' | 'duration' | 'score'>('number');

  const getChallengeStatus = (c: ChallengeScenario): 'passed' | 'in_progress' | 'pending' => {
    const rec = labState.challengeProgress?.[c.id];
    if (rec?.passed) return 'passed';
    if (rec && (rec.attempts > 0 || Object.keys(rec.lastFiles || {}).length > 0)) return 'in_progress';
    return 'pending';
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = challenges.filter((c) => {
      if (level !== 'all' && c.level !== level) return false;
      if (modeFilter !== 'all' && c.mode !== modeFilter) return false;
      if (competencyFilter !== 'all' && !c.competencies.includes(competencyFilter)) return false;
      if (durationFilter === 'short' && c.estimatedMinutes > 18) return false;
      if (durationFilter === 'medium' && (c.estimatedMinutes <= 18 || c.estimatedMinutes > 25)) return false;
      if (durationFilter === 'long' && c.estimatedMinutes <= 25) return false;
      const st = getChallengeStatus(c);
      if (statusFilter !== 'all' && st !== statusFilter) return false;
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
      <div className="rl-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono text-[11px] text-emerald-300">CHALLENGE LIBRARY · {challenges.length} RETOS REALES</div>
            <h1 className="mt-1 text-xl font-bold text-slate-50">
              Biblioteca de Retos de Código y Arquitectura
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-slate-400">
              Mostrando {filtered.length} de {challenges.length}
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
            >
              Limpiar Filtros
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar reto o tema..."
            aria-label="Buscar retos"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
          />
          <select
            aria-label="Filtrar por dificultad"
            value={level}
            onChange={(e) => setLevel(e.target.value as 'all' | LabLevel)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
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
              setStatusFilter(e.target.value as 'all' | 'passed' | 'in_progress' | 'pending')
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
          >
            <option value="all">Todos los estados</option>
            <option value="passed">Aprobados</option>
            <option value="in_progress">En progreso</option>
            <option value="pending">Pendientes</option>
          </select>
          <select
            aria-label="Filtrar por modo"
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as 'all' | LabMode)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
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
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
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
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
          >
            <option value="number">Orden: #01 – #30</option>
            <option value="difficulty">Orden: Dificultad</option>
            <option value="duration">Orden: Duración</option>
            <option value="score">Orden: Mejor Puntuación</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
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
              className={`rounded-md px-2.5 py-1 font-mono text-[11px] ${
                durationFilter === d.id
                  ? 'bg-cyan-600 text-white'
                  : 'border border-slate-800 bg-slate-900 text-slate-300'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      {/* Empty Filter State */}
      {filtered.length === 0 ? (
        <div className="rl-card rounded-2xl p-8 text-center space-y-3">
          <div className="text-sm font-semibold text-slate-200">
            Ningún reto coincide con los filtros seleccionados.
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-950"
          >
            Restablecer Filtros
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((ch) => {
            const st = getChallengeStatus(ch);
            const rec = labState.challengeProgress?.[ch.id];
            const bestScore = rec?.bestScore || 0;
            return (
              <article
                key={ch.id}
                className="rl-card rounded-2xl p-4 flex flex-col justify-between gap-4 hover:border-slate-600 transition"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="text-cyan-300 font-semibold">
                      #{String(ch.number).padStart(2, '0')} · {ch.level.toUpperCase()} · {ch.estimatedMinutes}m
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 ${
                        st === 'passed'
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/40'
                          : st === 'in_progress'
                            ? 'bg-amber-950 text-amber-300 border border-amber-700/40'
                            : 'bg-slate-900 text-slate-400 border border-slate-800'
                      }`}
                    >
                      {st === 'passed' ? 'Aprobado' : st === 'in_progress' ? 'En progreso' : 'Pendiente'}
                    </span>
                  </div>
                  <h2 className="text-sm font-bold text-slate-100">{ch.title}</h2>
                  <p className="text-xs text-slate-400 leading-relaxed">{ch.summary}</p>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {ch.competencies.map((ax) => (
                      <span
                        key={ax}
                        className="rounded border border-slate-800 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-300"
                      >
                        {ax}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 border-t border-slate-800 pt-3">
                  <div className="flex justify-between font-mono text-[11px] text-slate-400">
                    <span>Intentos: {rec?.attempts || 0}</span>
                    <span>Mejor: {bestScore}/100</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
                    <div
                      className={`h-full ${st === 'passed' ? 'bg-emerald-500' : 'bg-cyan-500'}`}
                      style={{ width: `${bestScore}%` }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenChallenge(ch.id)}
                    className="w-full rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-white"
                  >
                    Abrir en Workspace
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
