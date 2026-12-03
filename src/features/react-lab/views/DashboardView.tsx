import React, { useMemo } from 'react';
import type { ReactLabPersistedState } from '../../../shared/reactLabMerge';
import {
  AcademyButton,
  AcademyCard,
  EmptyStatePanel,
  ProgressBar,
  StatusLabel,
} from '../components/ui';
import { BOOTCAMP_SESSIONS } from '../data/bootcampCurriculum';
import { computeRealAnalyticsSummary } from '../engine/analyticsAggregator';
import { buildHomeGuidance, type StageCompletionStatus } from '../engine/guidanceEngine';
import type { ChallengeScenario, LabTabId } from '../types';

interface DashboardViewProps {
  labState: ReactLabPersistedState;
  challenges: ChallengeScenario[];
  onNavigateTab: (tab: LabTabId) => void;
  onOpenChallenge: (challengeId: string) => void;
}

const STAGE_STATUS_META: Record<
  StageCompletionStatus,
  { label: string; tone: 'neutral' | 'accent' | 'success' }
> = {
  completed: { label: 'Completado', tone: 'success' },
  in_progress: { label: 'En progreso', tone: 'accent' },
  incomplete: { label: 'Pendiente', tone: 'neutral' },
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  labState,
  challenges,
  onNavigateTab,
  onOpenChallenge,
}) => {
  const analytics = useMemo(
    () => computeRealAnalyticsSummary(labState, challenges),
    [challenges, labState]
  );

  const guidance = useMemo(
    () => buildHomeGuidance(labState, challenges, analytics),
    [analytics, challenges, labState]
  );

  const recentEvents = useMemo(
    () => (labState.learningHistory || []).slice(0, 4),
    [labState.learningHistory]
  );

  const handlePrimaryCta = () => {
    if (guidance.primaryAction.challengeId) {
      onOpenChallenge(guidance.primaryAction.challengeId);
      return;
    }
    onNavigateTab(guidance.primaryAction.targetTab);
  };

  const dailyGoalPct = Math.min(
    100,
    Math.round((analytics.todayStudyMinutes / Math.max(1, analytics.dailyGoalMinutes)) * 100)
  );

  return (
    <div className="mx-auto max-w-[1160px] space-y-6" data-testid="dashboard-view">
      {/* 1. PROMINENT CONTINUE LEARNING CARD */}
      <AcademyCard className="p-6 md:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <div className="text-xs font-medium rl-text-secondary">
              {guidance.whereAmI} · {guidance.overallCompletionPct}% progreso global
            </div>
            <h1 className="text-2xl font-bold tracking-tight rl-text-primary md:text-3xl">
              {guidance.primaryAction.title}
            </h1>
            <p className="text-sm leading-relaxed rl-text-secondary">
              {guidance.primaryAction.explanation}
            </p>
          </div>

          <div className="flex flex-col items-stretch gap-2.5 sm:items-end shrink-0">
            <AcademyButton variant="primary" size="lg" onClick={handlePrimaryCta}>
              {guidance.primaryAction.ctaLabel}
            </AcademyButton>
            <button
              type="button"
              onClick={() => onNavigateTab('bootcamp')}
              className="text-xs font-medium rl-text-secondary underline-offset-4 hover:underline"
            >
              Explorar ruta Bootcamp 6D →
            </button>
          </div>
        </div>
      </AcademyCard>

      {/* 2. CURRENT BOOTCAMP DAY & PROGRESS */}
      <AcademyCard className="p-5 md:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium rl-text-secondary">
              Tu aprendizaje actual · {guidance.bootcampDaysPassed}/6 días completados
            </div>
            <h2 className="text-lg font-semibold rl-text-primary">
              Día {guidance.activeBootcampDay} de 6: {guidance.activeSessionTitle}
            </h2>
            <p className="text-xs rl-text-secondary">{guidance.activeSessionSubtitle}</p>
          </div>

          <div className="w-full sm:w-56">
            <ProgressBar
              value={guidance.activeDayBreakdown.completionPct}
              label={`Avance del Día ${guidance.activeBootcampDay}`}
              tone={guidance.activeDayBreakdown.overallStatus === 'completed' ? 'success' : 'accent'}
            />
          </div>
        </div>

        {/* 4 Stages inside Current Day */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {guidance.activeDayBreakdown.stages.map((stage) => {
            const meta = STAGE_STATUS_META[stage.status];
            const isRecommended = guidance.activeDayBreakdown.recommendedStage === stage.id;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => onNavigateTab('bootcamp')}
                style={{
                  borderColor: isRecommended ? 'var(--rl-accent)' : 'var(--rl-border)',
                  backgroundColor: 'var(--rl-bg-elevated)',
                }}
                className="rounded-xl border p-3.5 text-left transition-colors hover:opacity-95 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold rl-text-primary">
                    Etapa {stage.code} · {stage.title}
                  </span>
                  <StatusLabel tone={meta.tone}>{meta.label}</StatusLabel>
                </div>
                <div className="text-xs rl-text-secondary">
                  {stage.targetMinutes} min ·{' '}
                  {stage.score !== null ? `Nota ${stage.score}/100` : stage.description}
                </div>
              </button>
            );
          })}
        </div>

        {/* Compact 6-Day Step Strip */}
        <div
          style={{ borderTop: '1px solid var(--rl-border)' }}
          className="pt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
        >
          {BOOTCAMP_SESSIONS.map((ses) => {
            const rec = labState.bootcamp?.sessions?.[String(ses.day)];
            const passed = Boolean(rec?.passed);
            const active = ses.day === guidance.activeBootcampDay;
            const unlocked = Boolean(rec?.unlocked) || ses.day === 1;
            const shortTitle = ses.title.replace(/^Sesión \d+\s*·\s*/i, '');
            return (
              <button
                key={ses.day}
                type="button"
                onClick={() => onNavigateTab('bootcamp')}
                style={{
                  borderColor: active ? 'var(--rl-accent)' : 'var(--rl-border)',
                  backgroundColor: active ? 'var(--rl-accent-soft)' : 'transparent',
                }}
                className="rounded-lg border px-3 py-2 text-left transition-colors hover:opacity-95"
              >
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="font-semibold rl-text-primary">Día {ses.day}</span>
                  <span
                    style={{
                      color: passed
                        ? 'var(--rl-success-text)'
                        : unlocked
                          ? 'var(--rl-accent-text)'
                          : 'var(--rl-text-muted)',
                    }}
                  >
                    {passed ? 'Aprobado' : unlocked ? 'Activo' : 'Pendiente'}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-[11px] rl-text-secondary">{shortTitle}</div>
              </button>
            );
          })}
        </div>
      </AcademyCard>

      {/* 3. DAILY OBJECTIVES + 4. COMPETENCY OVERVIEW & WHAT TO IMPROVE */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* THIRD: Daily Learning Objectives */}
        <AcademyCard className="p-5 md:p-6 space-y-4 lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold rl-text-primary">Objetivos de hoy</h2>
              <p className="mt-0.5 text-xs rl-text-secondary">
                Ritmo diario para mantener preparación constante
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums rl-text-primary">
              {analytics.todayStudyMinutes} / {analytics.dailyGoalMinutes} min
            </span>
          </div>

          <ProgressBar
            value={dailyGoalPct}
            tone={dailyGoalPct >= 100 ? 'success' : 'accent'}
            heightClass="h-2"
          />

          <div className="space-y-2.5 pt-1">
            {guidance.dailyObjectives.map((obj) => (
              <button
                key={obj.id}
                type="button"
                onClick={() => onNavigateTab(obj.targetTab)}
                style={{
                  borderColor: 'var(--rl-border)',
                  backgroundColor: 'var(--rl-bg-elevated)',
                }}
                className="flex w-full items-start justify-between gap-3 rounded-lg border p-3 text-left transition-colors hover:opacity-95"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-medium rl-text-primary">{obj.label}</div>
                  <div className="text-[11px] rl-text-secondary">{obj.detail}</div>
                </div>
                <StatusLabel tone={obj.done ? 'success' : 'neutral'}>
                  {obj.done ? 'Hecho' : 'Pendiente'}
                </StatusLabel>
              </button>
            ))}
          </div>
        </AcademyCard>

        {/* FOURTH: Competency Overview & Priority Improvement */}
        <AcademyCard className="p-5 md:p-6 space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold rl-text-primary">
                Competencias y qué mejorar
              </h2>
              <p className="mt-0.5 text-xs rl-text-secondary">
                Nivel actual: {analytics.estimatedLevelLabel} ·{' '}
                {analytics.challengesCompleted}/{analytics.challengesTotal} retos completados
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('analytics')}
              className="text-xs font-medium underline-offset-4 hover:underline"
              style={{ color: 'var(--rl-accent-text)' }}
            >
              Ver detalle en Mi Progreso →
            </button>
          </div>

          {/* Highlighted Area to Improve */}
          <div
            style={{
              backgroundColor: 'var(--rl-bg-elevated)',
              borderColor: 'var(--rl-border-strong)',
            }}
            className="flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="space-y-1">
              <div className="text-[11px] font-medium" style={{ color: 'var(--rl-warning-text)' }}>
                {guidance.improvementArea.focusTag}
              </div>
              <div className="text-xs font-semibold rl-text-primary">
                {guidance.improvementArea.title}
              </div>
              <p className="text-[11px] rl-text-secondary">
                {guidance.improvementArea.explanation}
              </p>
            </div>
            <AcademyButton
              variant="secondary"
              size="sm"
              onClick={() => onNavigateTab(guidance.improvementArea.targetTab)}
            >
              {guidance.improvementArea.ctaLabel}
            </AcademyButton>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
            {analytics.competencyBreakdown.map((comp) => (
              <ProgressBar
                key={comp.axis}
                label={comp.label}
                value={comp.score}
                tone={comp.score >= 70 ? 'success' : comp.score >= 40 ? 'accent' : 'neutral'}
                heightClass="h-1.5"
              />
            ))}
          </div>
        </AcademyCard>
      </div>

      {/* 5. RECENT LEARNING ACTIVITY */}
      <AcademyCard className="p-5 md:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold rl-text-primary">Actividad reciente</h2>
            <p className="mt-0.5 text-xs rl-text-secondary">
              Últimos ejercicios, exámenes y prácticas evaluadas
            </p>
          </div>
          {recentEvents.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('history')}
              className="text-xs font-medium rl-text-secondary hover:underline"
            >
              Ver historial completo →
            </button>
          )}
        </div>

        {recentEvents.length === 0 ? (
          <EmptyStatePanel
            title="Aún no hay actividad registrada"
            description="Cuando completes tu primera lección, diagnóstico o reto en sandbox verás aquí tus puntuaciones reales y tu evolución."
            actionLabel="Ir al Bootcamp Día 1"
            onAction={() => onNavigateTab('bootcamp')}
          />
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--rl-border)' }}>
            {recentEvents.map((ev) => (
              <div
                key={ev.id}
                style={{ borderColor: 'var(--rl-border)' }}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="truncate text-xs font-semibold rl-text-primary">{ev.title}</div>
                  <div className="truncate text-[11px] rl-text-secondary">
                    {ev.detail} · {new Date(ev.timestamp).toLocaleDateString()}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="font-mono text-xs font-semibold tabular-nums rl-text-primary">
                    {ev.score}/100
                  </span>
                  <StatusLabel tone={ev.passed ? 'success' : 'warning'}>
                    {ev.passed ? 'Aprobado' : 'A mejorar'}
                  </StatusLabel>
                </div>
              </div>
            ))}
          </div>
        )}
      </AcademyCard>
    </div>
  );
};
