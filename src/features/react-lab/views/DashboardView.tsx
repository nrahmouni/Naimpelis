import React, { memo, useCallback, useMemo, useState } from 'react';
import type { ReactLabPersistedState } from '../../../shared/reactLabMerge';
import {
  CompetencyMatrixList,
  ImprovementAreaCallout,
  STAGE_STATUS_META,
} from '../components/AcademyWidgets';
import {
  AcademyButton,
  AcademyCard,
  EmptyStatePanel,
  ProgressBar,
  StatusLabel,
} from '../components/ui';
import { BOOTCAMP_SESSIONS } from '../data/bootcampCurriculum';
import { FLASHCARDS_30 } from '../data/learnContent';
import { computeRealAnalyticsSummary } from '../engine/analyticsAggregator';
import { buildHomeGuidance } from '../engine/guidanceEngine';
import { stripBootcampSessionPrefix, type BootcampStageSlug } from '../engine/navigationModel';
import type { ChallengeScenario, LabTabId } from '../types';

interface DashboardViewProps {
  labState: ReactLabPersistedState;
  challenges: ChallengeScenario[];
  onNavigateTab: (tab: LabTabId) => void;
  onOpenChallenge: (challengeId: string) => void;
  onOpenBootcampDay?: (day: 1 | 2 | 3 | 4 | 5 | 6, stage?: BootcampStageSlug) => void;
  onOpenSimulacro?: () => void;
}

const CALIBRATION_DISMISSED_KEY = 'rtv_rl_onboarding_dismissed';

export const DashboardView: React.FC<DashboardViewProps> = memo(({
  labState,
  challenges,
  onNavigateTab,
  onOpenChallenge,
  onOpenBootcampDay,
  onOpenSimulacro,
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

  const isBrandNewLearner =
    !labState.bootcamp?.enrolled &&
    (labState.learningHistory || []).length === 0 &&
    analytics.challengesCompleted === 0;

  const [calibrationDismissed, setCalibrationDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(CALIBRATION_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [calibExperience, setCalibExperience] = useState<'angular' | 'react-mid' | 'interview'>('angular');
  const [calibGoal, setCalibGoal] = useState<'architecture' | 'practice' | 'exam'>('architecture');
  const [calibStyle, setCalibStyle] = useState<'guided' | 'independent'>('guided');

  const dueFlashcardsCount = useMemo(() => {
    const now = Date.now();
    return FLASHCARDS_30.filter((card) => {
      const rec = labState.flashcards?.[card.id];
      return rec && rec.lastReviewedAt > 0 && rec.dueAt <= now;
    }).length;
  }, [labState.flashcards]);

  const failedQuizCount = labState.adaptiveQuiz?.failedQueue?.length || 0;
  const pendingSm2Total = dueFlashcardsCount + failedQuizCount;

  const handlePrimaryCta = useCallback(() => {
    if (guidance.primaryAction.challengeId) {
      onOpenChallenge(guidance.primaryAction.challengeId);
      return;
    }
    if (guidance.primaryAction.targetTab === 'bootcamp' && onOpenBootcampDay) {
      onOpenBootcampDay(guidance.activeBootcampDay, guidance.activeDayBreakdown.recommendedStage);
      return;
    }
    onNavigateTab(guidance.primaryAction.targetTab);
  }, [guidance, onNavigateTab, onOpenBootcampDay, onOpenChallenge]);

  const handleApplyCalibration = useCallback(() => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(CALIBRATION_DISMISSED_KEY, '1');
      } catch {
        // ignore storage errors
      }
    }
    setCalibrationDismissed(true);

    if (calibExperience === 'interview' || calibGoal === 'exam') {
      if (onOpenSimulacro) onOpenSimulacro();
      else onNavigateTab('simulacro');
      return;
    }
    if (calibStyle === 'independent') {
      onNavigateTab('challenges');
      return;
    }
    if (calibExperience === 'react-mid') {
      if (onOpenBootcampDay) onOpenBootcampDay(3, 'practice');
      else onNavigateTab('bootcamp');
      return;
    }
    if (onOpenBootcampDay) onOpenBootcampDay(1, 'theory');
    else onNavigateTab('bootcamp');
  }, [calibExperience, calibGoal, calibStyle, onNavigateTab, onOpenBootcampDay, onOpenSimulacro]);

  const handleDismissCalibration = useCallback(() => {
    setCalibrationDismissed(true);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(CALIBRATION_DISMISSED_KEY, '1');
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const handleOpenBootcamp = useCallback(() => {
    onNavigateTab('bootcamp');
  }, [onNavigateTab]);

  const handleOpenBootcampDay = useCallback(
    (day: 1 | 2 | 3 | 4 | 5 | 6, stage?: BootcampStageSlug) => {
      if (onOpenBootcampDay) {
        onOpenBootcampDay(day, stage);
        return;
      }
      onNavigateTab('bootcamp');
    },
    [onNavigateTab, onOpenBootcampDay]
  );

  const handleOpenSimulacro = useCallback(() => {
    if (onOpenSimulacro) {
      onOpenSimulacro();
      return;
    }
    onNavigateTab('simulacro');
  }, [onNavigateTab, onOpenSimulacro]);

  const dailyGoalPct = Math.min(
    100,
    Math.round((analytics.todayStudyMinutes / Math.max(1, analytics.dailyGoalMinutes)) * 100)
  );

  const simulacroHistoryCount = useMemo(
    () => (labState.simulacroHistory || []).length,
    [labState.simulacroHistory]
  );

  const activeStageMeta = guidance.activeDayBreakdown.stages.find(
    (s) => s.id === guidance.activeDayBreakdown.recommendedStage
  );

  return (
    <div className="mx-auto max-w-[1160px] space-y-6" data-testid="dashboard-view">
      {/* 1. SINGLE FOCAL CONTINUE HERO (Strict 1 Primary Action + Exact Resume State) */}
      <AcademyCard className="p-6 md:p-8 relative overflow-hidden">
        <div
          aria-hidden="true"
          style={{ background: 'var(--rl-accent-soft)' }}
          className="pointer-events-none absolute -top-20 -right-20 h-64 w-64 rounded-full blur-3xl opacity-70"
        />
        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium rl-text-secondary">
              <span className="font-semibold" style={{ color: 'var(--rl-accent-text)' }}>
                {guidance.primaryAction.focusTag}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {guidance.overallCompletionPct}% maestría global
              </span>
              {activeStageMeta && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Día {guidance.activeBootcampDay} · Etapa {activeStageMeta.code} ({activeStageMeta.title})
                  </span>
                </>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight rl-text-primary md:text-3xl text-balance">
              {guidance.primaryAction.title}
            </h1>
            <p className="text-sm leading-relaxed rl-text-secondary">
              {guidance.primaryAction.explanation}
            </p>
          </div>

          <div className="flex flex-col items-stretch gap-2.5 sm:items-end shrink-0">
            <AcademyButton
              variant="primary"
              size="lg"
              data-testid="dashboard-primary-cta"
              onClick={handlePrimaryCta}
            >
              <span>{guidance.primaryAction.ctaLabel}</span>
              <span aria-hidden="true">→</span>
            </AcademyButton>
            <button
              type="button"
              onClick={handleOpenBootcamp}
              className="text-xs font-medium rl-text-secondary hover:underline underline-offset-4 text-center sm:text-right"
            >
              Ver programa Bootcamp 6D ({guidance.bootcampDaysPassed}/6 días) →
            </button>
          </div>
        </div>
      </AcademyCard>

      {/* 1A. QUICK 3-QUESTION ONBOARDING CALIBRATION (Only shown to brand-new learners until dismissed) */}
      {isBrandNewLearner && !calibrationDismissed && (
        <AcademyCard className="p-5 md:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold" style={{ color: 'var(--rl-accent-text)' }}>
                Calibración inicial (30 segundos)
              </div>
              <h2 className="mt-0.5 text-base font-bold rl-text-primary">
                Ajusta tu punto de entrada recomendado
              </h2>
            </div>
            <button
              type="button"
              onClick={handleDismissCalibration}
              className="text-xs rl-text-secondary hover:underline"
            >
              Omitir
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <label className="rl-surface-elevated rounded-xl p-3 space-y-1.5 text-xs">
              <span className="font-semibold rl-text-primary block">1. Tu perfil actual</span>
              <select
                value={calibExperience}
                onChange={(e) =>
                  setCalibExperience(e.target.value as 'angular' | 'react-mid' | 'interview')
                }
                className="rl-input w-full rounded-lg px-2.5 py-1.5 text-xs"
              >
                <option value="angular">Vengo de Angular / Otro framework</option>
                <option value="react-mid">Ya programo en React (Mid)</option>
                <option value="interview">Tengo entrevista técnica pronto</option>
              </select>
            </label>

            <label className="rl-surface-elevated rounded-xl p-3 space-y-1.5 text-xs">
              <span className="font-semibold rl-text-primary block">2. Prioridad principal</span>
              <select
                value={calibGoal}
                onChange={(e) =>
                  setCalibGoal(e.target.value as 'architecture' | 'practice' | 'exam')
                }
                className="rl-input w-full rounded-lg px-2.5 py-1.5 text-xs"
              >
                <option value="architecture">Dominar modelos mentales y arquitectura</option>
                <option value="practice">Práctica intensiva en código TypeScript</option>
                <option value="exam">Simulacro cronometrado de contratación</option>
              </select>
            </label>

            <label className="rl-surface-elevated rounded-xl p-3 space-y-1.5 text-xs">
              <span className="font-semibold rl-text-primary block">3. Estilo de práctica</span>
              <select
                value={calibStyle}
                onChange={(e) => setCalibStyle(e.target.value as 'guided' | 'independent')}
                className="rl-input w-full rounded-lg px-2.5 py-1.5 text-xs"
              >
                <option value="guided">Guiado por etapas con pistas progresivas</option>
                <option value="independent">A Mano (retos sin andamiaje)</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs rl-text-secondary">
              Recomendación:{' '}
              <strong className="rl-text-primary">
                {calibExperience === 'interview' || calibGoal === 'exam'
                  ? 'Simulacro Técnico de 3 Horas'
                  : calibStyle === 'independent'
                    ? 'Biblioteca de Retos · Modo A Mano'
                    : calibExperience === 'react-mid'
                      ? 'Bootcamp Día 3 · Formularios y Hooks en Práctica'
                      : 'Bootcamp Día 1 · Puente Angular a React'}
              </strong>
            </span>
            <AcademyButton variant="secondary" size="sm" onClick={handleApplyCalibration}>
              Ir a mi ruta calibrada →
            </AcademyButton>
          </div>
        </AcademyCard>
      )}

      {/* 1B. SM-2 SPACED REVIEW DUE CALLOUT (Shown when flashcards or quiz errors are due) */}
      {pendingSm2Total > 0 && (
        <AcademyCard className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold" style={{ color: 'var(--rl-warning-text)' }}>
              Repaso Espaciado SM-2 Pendiente
            </div>
            <div className="text-xs rl-text-secondary">
              Tienes{' '}
              <span className="font-mono font-semibold tabular-nums rl-text-primary">
                {dueFlashcardsCount}
              </span>{' '}
              tarjetas vencidas y{' '}
              <span className="font-mono font-semibold tabular-nums rl-text-primary">
                {failedQuizCount}
              </span>{' '}
              fallos previos programados para consolidar retención.
            </div>
          </div>
          <AcademyButton
            variant="secondary"
            size="sm"
            onClick={() => onNavigateTab(failedQuizCount > 0 ? 'quiz' : 'learn')}
          >
            Repasar ahora →
          </AcademyButton>
        </AcademyCard>
      )}

      {/* 2. THREE CORE FLAGSHIP PILLARS */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <AcademyCard className="p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold">
              <span style={{ color: 'var(--rl-accent-text)' }}>Pilar 1 · Campus 6 Días</span>
              <span className="font-mono tabular-nums rl-text-secondary">
                {guidance.bootcampDaysPassed}/6 días
              </span>
            </div>
            <h2 className="text-base font-bold rl-text-primary">Campus Bootcamp 6D</h2>
            <p className="text-xs leading-relaxed rl-text-secondary">
              Teoría en 5 bloques, puente Angular a React, 3 niveles de código en sandbox y examen diario.
            </p>
          </div>
          <div className="rl-border-t flex items-center justify-between gap-2 pt-3">
            <AcademyButton
              variant="secondary"
              size="sm"
              onClick={() => handleOpenBootcampDay(guidance.activeBootcampDay)}
            >
              Abrir Día {guidance.activeBootcampDay} →
            </AcademyButton>
            <button
              type="button"
              onClick={handleOpenBootcamp}
              className="text-xs font-medium rl-text-secondary hover:underline"
            >
              Temario 6D
            </button>
          </div>
        </AcademyCard>

        <AcademyCard className="p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold">
              <span style={{ color: 'var(--rl-cyan)' }}>Pilar 2 · Examen 180 min</span>
              <span className="font-mono tabular-nums rl-text-secondary">
                {simulacroHistoryCount > 0 ? `${simulacroHistoryCount} intento(s)` : '3 bloques'}
              </span>
            </div>
            <h2 className="text-base font-bold rl-text-primary">Simulador Entrevista 3h</h2>
            <p className="text-xs leading-relaxed rl-text-secondary">
              Estación de examen cerrada: fundamentos TypeScript, feature completa, pivote y debugging.
            </p>
          </div>
          <div className="rl-border-t flex items-center justify-between gap-2 pt-3">
            <AcademyButton variant="secondary" size="sm" onClick={handleOpenSimulacro}>
              Iniciar Simulacro →
            </AcademyButton>
            <span className="font-mono text-[11px] rl-text-muted">Anti-spoilers</span>
          </div>
        </AcademyCard>

        <AcademyCard className="p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold">
              <span style={{ color: 'var(--rl-success-text)' }}>Pilar 3 · Práctica Libre</span>
              <span className="font-mono tabular-nums rl-text-secondary">
                {challenges.length} retos
              </span>
            </div>
            <h2 className="text-base font-bold rl-text-primary">Biblioteca y Proyectos</h2>
            <p className="text-xs leading-relaxed rl-text-secondary">
              Retos A Mano sin pistas, proyectos integradores en 6 pasos, drills y cola de repaso SM-2.
            </p>
          </div>
          <div className="rl-border-t flex items-center justify-between gap-2 pt-3">
            <AcademyButton
              variant="secondary"
              size="sm"
              onClick={() => onNavigateTab('challenges')}
            >
              Explorar Retos →
            </AcademyButton>
            <button
              type="button"
              onClick={() => onNavigateTab('analytics')}
              className="text-xs font-medium rl-text-secondary hover:underline"
            >
              Mi Progreso
            </button>
          </div>
        </AcademyCard>
      </div>

      {/* 3. CURRENT BOOTCAMP DAY & STAGES */}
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {guidance.activeDayBreakdown.stages.map((stage) => {
            const meta = STAGE_STATUS_META[stage.status];
            const isRecommended = guidance.activeDayBreakdown.recommendedStage === stage.id;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => handleOpenBootcampDay(guidance.activeBootcampDay, stage.id)}
                style={{ borderColor: isRecommended ? 'var(--rl-accent)' : 'var(--rl-border)' }}
                className="rl-interactive-tile rounded-xl border p-3.5 text-left space-y-2"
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

        <div className="rl-border-t pt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {BOOTCAMP_SESSIONS.map((ses) => {
            const rec = labState.bootcamp?.sessions?.[String(ses.day)];
            const passed = Boolean(rec?.passed);
            const active = ses.day === guidance.activeBootcampDay;
            const unlocked = Boolean(rec?.unlocked) || ses.day === 1;
            const shortTitle = stripBootcampSessionPrefix(ses.title);
            return (
              <button
                key={ses.day}
                type="button"
                onClick={() => handleOpenBootcampDay(ses.day)}
                className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                  active ? 'rl-tab-btn-active' : 'rl-interactive-tile bg-transparent'
                }`}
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

      {/* 4. DAILY OBJECTIVES + COMPETENCY OVERVIEW */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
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
                className="rl-interactive-tile flex w-full items-start justify-between gap-3 rounded-lg border p-3 text-left"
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

          <ImprovementAreaCallout
            recommendation={guidance.improvementArea}
            onNavigateTab={onNavigateTab}
          />

          <CompetencyMatrixList
            breakdown={analytics.competencyBreakdown}
            heightClass="h-1.5"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1"
          />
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
            onAction={handleOpenBootcamp}
          />
        ) : (
          <div className="rl-divide-y">
            {recentEvents.map((ev) => (
              <div
                key={ev.id}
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
});
DashboardView.displayName = 'DashboardView';
