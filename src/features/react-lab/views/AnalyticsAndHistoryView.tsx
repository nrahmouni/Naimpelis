import React, { useMemo, useState } from 'react';
import type { LearningActivityEvent, ReactLabPersistedState } from '../../../shared/reactLabMerge';
import { computeRealAnalyticsSummary } from '../engine/analyticsAggregator';
import type { ChallengeScenario } from '../types';

interface AnalyticsAndHistoryViewProps {
  mode: 'analytics' | 'history';
  labState: ReactLabPersistedState;
  challenges: ChallengeScenario[];
  onNavigateTab: (tab: 'bootcamp' | 'state-lab' | 'architecture-lab' | 'interviewer' | 'challenges') => void;
}

const KIND_LABELS: Record<LearningActivityEvent['kind'], string> = {
  challenge: 'Reto Código',
  bootcamp: 'Bootcamp 6D',
  state_lab: 'State Lab',
  architecture_lab: 'Architecture Lab',
  mock_interview: 'Mock Interview',
  drill: 'Ejercicio Corto',
  quiz: 'Quiz Adaptativo',
  playbook: 'Playbook',
};

export const AnalyticsAndHistoryView: React.FC<AnalyticsAndHistoryViewProps> = ({
  mode,
  labState,
  challenges,
  onNavigateTab,
}) => {
  const [kindFilter, setKindFilter] = useState<'all' | LearningActivityEvent['kind']>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'passed' | 'failed'>('all');

  const summary = useMemo(
    () => computeRealAnalyticsSummary(labState, challenges),
    [challenges, labState]
  );

  const filteredHistory = useMemo(() => {
    return (labState.learningHistory || []).filter((ev) => {
      if (kindFilter !== 'all' && ev.kind !== kindFilter) return false;
      if (statusFilter === 'passed' && !ev.passed) return false;
      if (statusFilter === 'failed' && ev.passed) return false;
      return true;
    });
  }, [kindFilter, labState.learningHistory, statusFilter]);

  const maxDailyMinutes = Math.max(
    1,
    summary.dailyGoalMinutes,
    ...summary.last7DaysStudy.map((d) => d.minutes)
  );

  return (
    <div className="space-y-6" data-testid={`view-${mode}`}>
      <div className="rl-card rounded-2xl p-5 md:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="font-mono text-[11px] text-cyan-300">
            {mode === 'analytics' ? 'PERFORMANCE ANALYTICS' : 'LEARNING HISTORY'} · 100% DATOS REALES
          </div>
          <h1 className="mt-1 text-xl font-bold text-slate-50">
            {mode === 'analytics'
              ? 'Analítica Real de Rendimiento y Competencias'
              : 'Historial Cronológico de Aprendizaje e Intentos'}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Todas las métricas se calculan exclusivamente sobre tus ejecuciones, evaluaciones, simulacros y tiempo activo guardados.
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-2 font-mono text-xs text-slate-200">
          Nivel estimado: <strong className="text-cyan-300">{summary.estimatedLevelLabel}</strong>
        </div>
      </div>

      {mode === 'analytics' && (
        <>
          {/* KPI Grid */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rl-card rounded-2xl p-4">
              <div className="text-xs text-slate-400">Tiempo de Estudio Total</div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-50 tabular-nums">
                {summary.totalStudyMinutes} min
              </div>
              <div className="mt-1 text-[11px] text-cyan-300 font-mono">
                Hoy: {summary.todayStudyMinutes} / {summary.dailyGoalMinutes} min
              </div>
            </div>
            <div className="rl-card rounded-2xl p-4">
              <div className="text-xs text-slate-400">Retos Aprobados</div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                {summary.challengesCompleted}/{summary.challengesTotal}
              </div>
              <div className="mt-1 text-[11px] text-slate-400 font-mono">
                Tasa: {summary.completionRatePct}% · En curso: {summary.challengesInProgress}
              </div>
            </div>
            <div className="rl-card rounded-2xl p-4">
              <div className="text-xs text-slate-400">State Lab & Arch Lab</div>
              <div className="mt-1 font-mono text-2xl font-bold text-violet-300 tabular-nums">
                {summary.stateLabAvgScore !== null ? `${summary.stateLabAvgScore}%` : '—'} /{' '}
                {summary.architectureLabAvgScore !== null ? `${summary.architectureLabAvgScore}%` : '—'}
              </div>
              <div className="mt-1 text-[11px] text-slate-400 font-mono">
                {summary.stateLabPassed}/10 State · {summary.architectureLabPassed}/10 Arch
              </div>
            </div>
            <div className="rl-card rounded-2xl p-4">
              <div className="text-xs text-slate-400">Bootcamp y Mock Interviews</div>
              <div className="mt-1 font-mono text-2xl font-bold text-amber-300 tabular-nums">
                {summary.bootcampDaysPassed}/6 días · {summary.mockInterviewsCount} mocks
              </div>
              <div className="mt-1 text-[11px] text-slate-400 font-mono">
                Media Mocks:{' '}
                {summary.mockInterviewsAvgScore !== null ? `${summary.mockInterviewsAvgScore}/100` : 'Sin datos'}
              </div>
            </div>
          </div>

          {/* 7-Day Study Chart & Competency Breakdown */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="lg:col-span-6 rl-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-100">Tiempo de Estudio Últimos 7 Días</h2>
                <span className="font-mono text-[11px] text-slate-400">
                  Meta diaria: {summary.dailyGoalMinutes}m
                </span>
              </div>
              <div className="grid grid-cols-7 gap-2 items-end h-36 pt-4">
                {summary.last7DaysStudy.map((d) => {
                  const pct = Math.min(100, Math.round((d.minutes / maxDailyMinutes) * 100));
                  return (
                    <div key={d.dateKey} className="flex flex-col items-center gap-1.5 h-full justify-end">
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {d.minutes}m
                      </span>
                      <div className="w-full max-w-[34px] flex-1 flex items-end rounded-md bg-slate-900/90 overflow-hidden">
                        <div
                          className={`w-full rounded-t-md transition-all ${
                            d.minutes >= summary.dailyGoalMinutes ? 'bg-emerald-500' : 'bg-cyan-500'
                          }`}
                          style={{ height: `${Math.max(d.minutes > 0 ? 6 : 0, pct)}%` }}
                        />
                      </div>
                      <span className="font-mono text-[10px] text-slate-500">{d.label}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="lg:col-span-6 rl-card rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-100">Desglose por Competencia</h2>
              <div className="space-y-2.5">
                {summary.competencyBreakdown.map((c) => (
                  <div key={c.axis} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-300">{c.label}</span>
                      <span className="font-mono font-semibold text-cyan-300 tabular-nums">
                        {c.score}/100
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
                      <div
                        className="h-full bg-violet-500"
                        style={{ width: `${c.score}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Difficulty Distribution, Improvement Trend, Common Mistakes */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <section className="rl-card rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-100">Distribución por Dificultad</h2>
              {summary.difficultyDistribution.map((d) => (
                <div key={d.level} className="flex items-center justify-between text-xs border-b border-slate-800/70 pb-2">
                  <span className="capitalize text-slate-300">{d.level}</span>
                  <span className="font-mono text-slate-100 tabular-nums">
                    {d.solved}/{d.total} aprobados
                  </span>
                </div>
              ))}
              {summary.improvementDeltaAvg !== null && (
                <div className="pt-1 font-mono text-xs text-emerald-300">
                  Mejora media entre intentos: {summary.improvementDeltaAvg >= 0 ? '+' : ''}
                  {summary.improvementDeltaAvg} pts
                </div>
              )}
            </section>

            <section className="rl-card rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-100">Tendencia de Evaluaciones Recientes</h2>
              {summary.recentTrend.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Sin evaluaciones registradas todavía. Ejecuta un reto, quiz o práctica del bootcamp.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {summary.recentTrend.map((pt) => (
                    <div key={pt.label} className="flex items-center gap-2 text-xs">
                      <span className="font-mono w-8 text-slate-400">{pt.label}</span>
                      <div className="flex-1 h-2 rounded bg-slate-900 overflow-hidden">
                        <div
                          className={`h-full ${pt.score >= 65 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                          style={{ width: `${pt.score}%` }}
                        />
                      </div>
                      <span className="font-mono w-10 text-right text-slate-200">{pt.score}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rl-card rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-100">Errores Recurrentes y Puntos Débiles</h2>
              {summary.commonMistakes.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No se detectan fallos recurrentes aún. Cuando falles tests o preguntas aparecerán aquí.
                </p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {summary.commonMistakes.map((m) => (
                    <li key={m.label} className="flex justify-between gap-2 text-amber-200">
                      <span className="truncate">{m.label}</span>
                      <span className="font-mono shrink-0">×{m.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}

      {/* LEARNING HISTORY TIMELINE */}
      <div className="rl-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-100">
            Registro de Intentos y Sesiones ({filteredHistory.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filtrar historial por categoría"
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as 'all' | LearningActivityEvent['kind'])}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
            >
              <option value="all">Todas las áreas</option>
              {(Object.keys(KIND_LABELS) as LearningActivityEvent['kind'][]).map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </select>
            <select
              aria-label="Filtrar historial por resultado"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'passed' | 'failed')}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
            >
              <option value="all">Todos los resultados</option>
              <option value="passed">Aprobados</option>
              <option value="failed">Pendientes / Mejorables</option>
            </select>
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center space-y-3">
            <p className="text-xs text-slate-400">
              No hay registros de actividad con los filtros actuales. Completa un reto, módulo del Bootcamp o práctica de State/Architecture Lab para construir tu historial real.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => onNavigateTab('bootcamp')}
                className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Ir al Bootcamp 6 Días
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('challenges')}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200"
              >
                Explorar Retos
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2 max-h-[520px] overflow-y-auto">
            {filteredHistory.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                      {KIND_LABELS[ev.kind]}
                    </span>
                    <span className="text-xs font-semibold text-slate-100">{ev.title}</span>
                  </div>
                  <div className="text-[11px] text-slate-400">{ev.detail}</div>
                </div>
                <div className="text-right font-mono text-xs">
                  <div className={ev.passed ? 'text-emerald-400 font-bold' : 'text-amber-300 font-bold'}>
                    {ev.score}/100 · {ev.passed ? 'Aprobado' : 'Mejorar'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {new Date(ev.timestamp).toLocaleString()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
