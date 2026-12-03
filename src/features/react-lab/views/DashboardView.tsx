import React, { useMemo } from 'react';
import type { ReactLabPersistedState } from '../../../shared/reactLabMerge';
import { computeRealAnalyticsSummary } from '../engine/analyticsAggregator';
import type { ChallengeScenario, LabTabId } from '../types';

interface DashboardViewProps {
  labState: ReactLabPersistedState;
  challenges: ChallengeScenario[];
  onNavigateTab: (tab: LabTabId) => void;
  onOpenChallenge: (challengeId: string) => void;
}

const ACHIEVEMENT_CATALOG: Record<string, { title: string; desc: string }> = {
  'first-challenge': { title: 'Primer Reto Aprobado', desc: 'Superaste tests reales y auditoría AST' },
  'five-challenges': { title: '5 Retos Completados', desc: 'Consistencia práctica en código' },
  'fifteen-challenges': { title: 'Mitad del Catálogo', desc: '15 de 30 retos superados' },
  'all-thirty-challenges': { title: '30/30 Retos Maestría', desc: 'Catálogo completo aprobado' },
  'bootcamp-starter': { title: 'Iniciado en Bootcamp', desc: 'Bootcamp 6 Días activado' },
  'bootcamp-halfway': { title: 'Ecuador del Bootcamp', desc: 'Sesiones 1–3 aprobadas' },
  'bootcamp-graduate': { title: 'Graduado Bootcamp', desc: '6 días + Informe Final generado' },
  'state-architect': { title: 'Arquitecto de Estado', desc: '5+ escenarios State Lab aprobados' },
  'system-designer': { title: 'System Designer', desc: '4+ diseños Architecture Lab aprobados' },
  'mock-veteran': { title: 'Veterano de Simulacros', desc: '2+ Mock Interviews completadas' },
  'deep-work-5h': { title: '5 Horas Deep Work', desc: '300+ minutos reales acumulados' },
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  labState,
  challenges,
  onNavigateTab,
  onOpenChallenge,
}) => {
  const summary = useMemo(
    () => computeRealAnalyticsSummary(labState, challenges),
    [challenges, labState]
  );

  const recommendedChallenge = useMemo(
    () => challenges.find((c) => !labState.challengeProgress?.[c.id]?.passed) || challenges[0]!,
    [challenges, labState.challengeProgress]
  );

  const bootcamp = labState.bootcamp;
  const activeDay = bootcamp?.activeSessionDay || 1;
  const activeSession = bootcamp?.sessions?.[String(activeDay)];
  const unlockedAchievementKeys = Object.keys(labState.achievements || {});
  const dailyGoalPct = Math.min(
    100,
    Math.round((summary.todayStudyMinutes / Math.max(1, summary.dailyGoalMinutes)) * 100)
  );
  const maxWeekMin = Math.max(
    1,
    summary.dailyGoalMinutes,
    ...summary.last7DaysStudy.map((d) => d.minutes)
  );

  return (
    <div className="space-y-6" data-testid="dashboard-view">
      {/* Hero Summary */}
      <section className="rl-card rounded-2xl p-6 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <span className="rounded-md border border-violet-500/40 bg-violet-500/15 px-2.5 py-0.5 font-semibold text-violet-300">
              INTERVIEW PREP PLATFORM
            </span>
            <span className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-slate-300">
              Nivel: {summary.estimatedLevelLabel}
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">
            Centro de Preparación para Entrevistas Técnicas
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            Todo tu progreso es medido con tests ejecutables en sandbox y rúbricas explícitas:
            Bootcamp de 6 días, 30 retos de código, State Management Lab, Architecture &amp; System Design Lab y Simulacros Timed.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateTab('bootcamp')}
            className="rounded-lg bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-500"
          >
            {bootcamp?.enrolled
              ? `Continuar Bootcamp (Día ${activeDay})`
              : 'Iniciar Bootcamp 6 Días'}
          </button>
          <button
            type="button"
            onClick={() => onOpenChallenge(recommendedChallenge.id)}
            className="rounded-lg border border-cyan-500/50 bg-cyan-950/30 px-4 py-2.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/40"
          >
            Abrir Workspace (#{recommendedChallenge.number})
          </button>
        </div>
      </section>

      {/* Primary KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rl-card rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Progreso en 30 Retos</span>
            <span className="font-mono text-emerald-400">{summary.completionRatePct}%</span>
          </div>
          <div className="font-mono text-2xl font-bold text-slate-50 tabular-nums">
            {summary.challengesCompleted}{' '}
            <span className="text-sm font-normal text-slate-400">/ {summary.challengesTotal}</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
            <div
              className="h-full bg-emerald-500"
              style={{ width: `${summary.completionRatePct}%` }}
            />
          </div>
          <div className="text-[11px] text-slate-400">
            En progreso: {summary.challengesInProgress} · Pendientes:{' '}
            {summary.challengesTotal - summary.challengesCompleted - summary.challengesInProgress}
          </div>
        </div>

        <div className="rl-card rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Bootcamp 6 Días</span>
            <span className="font-mono text-violet-300">Día {activeDay}/6</span>
          </div>
          <div className="font-mono text-2xl font-bold text-slate-50 tabular-nums">
            {summary.bootcampDaysPassed}{' '}
            <span className="text-sm font-normal text-slate-400">/ 6 sesiones</span>
          </div>
          <div className="text-[11px] text-slate-400">
            {bootcamp?.enrolled
              ? activeSession?.overallScore !== null && activeSession?.overallScore !== undefined
                ? `Nota Día ${activeDay}: ${activeSession.overallScore}/100`
                : `Sesión ${activeDay} en marcha`
              : 'Inscripción disponible gratis al instante'}
          </div>
        </div>

        <div className="rl-card rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Meta Diaria ({summary.dailyGoalMinutes}m)</span>
            <span className="font-mono text-cyan-300">{dailyGoalPct}%</span>
          </div>
          <div className="font-mono text-2xl font-bold text-slate-50 tabular-nums">
            {summary.todayStudyMinutes} min{' '}
            <span className="text-sm font-normal text-slate-400">hoy</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
            <div className="h-full bg-cyan-500" style={{ width: `${dailyGoalPct}%` }} />
          </div>
          <div className="text-[11px] text-slate-400">
            Acumulado histórico: {summary.totalStudyMinutes} min reales
          </div>
        </div>

        <div className="rl-card rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Labs Especializados</span>
            <span className="font-mono text-amber-300">Mocks: {summary.mockInterviewsCount}</span>
          </div>
          <div className="font-mono text-lg font-bold text-slate-50 tabular-nums">
            State {summary.stateLabPassed}/10 · Arch {summary.architectureLabPassed}/10
          </div>
          <div className="text-[11px] text-slate-400">
            Media Mock:{' '}
            {summary.mockInterviewsAvgScore !== null
              ? `${summary.mockInterviewsAvgScore}/100`
              : 'Sin simulacro completado'}
          </div>
        </div>
      </div>

      {/* Middle Row: 7-Day Activity + Strengths/Weaknesses & Recommended Next */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="lg:col-span-5 rl-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-100">Actividad Real Últimos 7 Días</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('analytics')}
              className="text-xs text-cyan-300 hover:underline"
            >
              Ver Analítica →
            </button>
          </div>
          <div className="grid grid-cols-7 gap-2 items-end h-32 pt-2">
            {summary.last7DaysStudy.map((pt) => {
              const hPct = Math.min(100, Math.round((pt.minutes / maxWeekMin) * 100));
              return (
                <div key={pt.dateKey} className="flex flex-col items-center gap-1 h-full justify-end">
                  <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                    {pt.minutes}m
                  </span>
                  <div className="w-full max-w-[30px] flex-1 flex items-end rounded bg-slate-900 overflow-hidden">
                    <div
                      className="w-full bg-cyan-500 rounded-t"
                      style={{ height: `${Math.max(pt.minutes > 0 ? 8 : 0, hPct)}%` }}
                    />
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">{pt.label}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-4 rl-card rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-100">Competencias y Recomendación</h2>
          {!summary.strongestCompetency ? (
            <p className="text-xs text-slate-400 leading-relaxed">
              Aún no hay evaluaciones suficientes para detectar fortalezas y puntos débiles reales.
              Completa el primer reto o inicia la Sesión 1 del Bootcamp.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              <div className="rounded-lg border border-emerald-800/40 bg-emerald-950/20 p-2.5">
                <div className="text-[11px] text-emerald-300 font-semibold">Área Más Fuerte</div>
                <div className="text-slate-100 font-medium">
                  {summary.strongestCompetency.label} ({summary.strongestCompetency.score}/100)
                </div>
              </div>
              {summary.weakestCompetency && (
                <div className="rounded-lg border border-amber-800/40 bg-amber-950/20 p-2.5">
                  <div className="text-[11px] text-amber-300 font-semibold">Área Prioritaria a Reforzar</div>
                  <div className="text-slate-100 font-medium">
                    {summary.weakestCompetency.label} ({summary.weakestCompetency.score}/100)
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="border-t border-slate-800 pt-3">
            <div className="text-[11px] font-mono text-cyan-300">SIGUIENTE PASO SUGERIDO</div>
            <div className="mt-1 text-xs font-semibold text-slate-100">
              Reto #{recommendedChallenge.number}: {recommendedChallenge.title}
            </div>
            <button
              type="button"
              onClick={() => onOpenChallenge(recommendedChallenge.id)}
              className="mt-2 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-white"
            >
              Practicar Reto Ahora
            </button>
          </div>
        </section>

        <section className="lg:col-span-3 rl-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-100">Logros Reales</h2>
            <span className="font-mono text-xs text-slate-400">
              {unlockedAchievementKeys.length}/{Object.keys(ACHIEVEMENT_CATALOG).length}
            </span>
          </div>
          {unlockedAchievementKeys.length === 0 ? (
            <p className="text-xs text-slate-500">
              Los logros se desbloquean automáticamente al aprobar retos, sesiones o escenarios reales.
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {unlockedAchievementKeys.slice(0, 4).map((key) => (
                <li
                  key={key}
                  className="rounded-lg border border-emerald-800/40 bg-emerald-950/20 px-2.5 py-2"
                >
                  <div className="font-semibold text-emerald-300">
                    {ACHIEVEMENT_CATALOG[key]?.title || key}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {ACHIEVEMENT_CATALOG[key]?.desc || 'Desbloqueado'}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Quick Module Shortcuts */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            { tab: 'challenges' as const, title: 'Biblioteca de 30 Retos', sub: 'Filtra por dificultad, duración y estado', accent: 'text-emerald-300' },
            { tab: 'state-lab' as const, title: 'State Management Lab', sub: '15 rutas + 10 escenarios prácticos + código', accent: 'text-cyan-300' },
            { tab: 'architecture-lab' as const, title: 'Architecture & System Design', sub: '18 módulos + 10 diseños con SVG y ADR', accent: 'text-violet-300' },
            { tab: 'interviewer' as const, title: 'Mock Interviews (30/45/60m)', sub: '8 tracks especializados y evaluación por rúbrica', accent: 'text-amber-300' },
          ]
        ).map((item) => (
          <button
            key={item.tab}
            type="button"
            onClick={() => onNavigateTab(item.tab)}
            className="rl-card rounded-xl p-4 text-left hover:border-slate-500 transition"
          >
            <div className={`text-xs font-bold ${item.accent}`}>{item.title}</div>
            <div className="mt-1 text-[11px] text-slate-400">{item.sub}</div>
          </button>
        ))}
      </div>
    </div>
  );
};
