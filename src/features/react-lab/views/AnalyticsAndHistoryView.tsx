import React, { memo, useMemo, useState } from 'react';
import type { ReactLabPersistedState } from '../../../shared/reactLabMerge';
import { CompetencyMatrixList, ImprovementAreaCallout } from '../components/AcademyWidgets';
import { AcademyButton, AcademyCard, EmptyStatePanel, StatusLabel } from '../components/ui';
import { BOOTCAMP_SESSIONS } from '../data/bootcampCurriculum';
import { FLASHCARDS_30 } from '../data/learnContent';
import { computeRealAnalyticsSummary } from '../engine/analyticsAggregator';
import { buildHomeGuidance } from '../engine/guidanceEngine';
import { stripBootcampSessionPrefix } from '../engine/navigationModel';
import type { ChallengeScenario, LabTabId } from '../types';

interface AnalyticsAndHistoryViewProps {
  mode: 'analytics' | 'history';
  labState: ReactLabPersistedState;
  challenges: ChallengeScenario[];
  onNavigateTab: (tab: LabTabId) => void;
}

const HistoryViewContent: React.FC<{
  labState: ReactLabPersistedState;
  onNavigateTab: (tab: LabTabId) => void;
}> = memo(({ labState, onNavigateTab }) => {
  const [kindFilter, setKindFilter] = useState<string>('all');

  const historyEvents = useMemo(() => {
    const base = labState.learningHistory || [];
    return kindFilter === 'all' ? base : base.filter((e) => e.kind === kindFilter);
  }, [kindFilter, labState.learningHistory]);

  return (
    <div className="mx-auto max-w-[1160px] space-y-5" data-testid="view-history">
      <AcademyCard className="p-5 md:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-medium rl-text-secondary">Historial verificable</div>
          <h1 className="mt-0.5 text-xl font-bold rl-text-primary">
            Actividad e Intentos Registrados
          </h1>
          <p className="mt-1 text-xs rl-text-secondary">
            Registro cronológico de exámenes del Bootcamp, retos, escenarios y simulacros reales.
          </p>
        </div>
        <select
          aria-label="Filtrar historial por tipo"
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value)}
          className="rl-input rounded-lg px-3 py-2 text-xs"
        >
          <option value="all">Todas las actividades</option>
          <option value="bootcamp">Bootcamp 6 Días</option>
          <option value="challenge">Retos Sandbox</option>
          <option value="state_lab">State Management Lab</option>
          <option value="architecture_lab">Architecture Lab</option>
          <option value="mock_interview">Mock Interviews</option>
          <option value="drill">Ejercicios Cortos</option>
          <option value="quiz">Quiz Adaptativo</option>
        </select>
      </AcademyCard>

      {historyEvents.length === 0 ? (
        <EmptyStatePanel
          title="Aún no hay eventos registrados"
          description="Tus envíos en el Bootcamp, Laboratorio o Mock Interviews aparecerán aquí con nota real y fecha."
          actionLabel="Ir al Bootcamp 6 Días"
          onAction={() => onNavigateTab('bootcamp')}
        />
      ) : (
        <AcademyCard className="overflow-hidden">
          <div className="rl-divide-y">
            {historyEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] uppercase" style={{ color: 'var(--rl-accent-text)' }}>
                      {ev.kind.replace('_', ' ')}
                    </span>
                    <span className="font-semibold rl-text-primary truncate">{ev.title}</span>
                  </div>
                  <div className="rl-text-secondary truncate">{ev.detail}</div>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs shrink-0">
                  <span className="rl-text-secondary">
                    {new Date(ev.timestamp).toLocaleString()}
                  </span>
                  <span className="font-bold rl-text-primary tabular-nums">{ev.score}/100</span>
                  <StatusLabel tone={ev.passed ? 'success' : 'warning'}>
                    {ev.passed ? 'Aprobado' : 'A mejorar'}
                  </StatusLabel>
                </div>
              </div>
            ))}
          </div>
        </AcademyCard>
      )}
    </div>
  );
});
HistoryViewContent.displayName = 'HistoryViewContent';

const AnalyticsViewContent: React.FC<{
  labState: ReactLabPersistedState;
  challenges: ChallengeScenario[];
  onNavigateTab: (tab: LabTabId) => void;
}> = memo(({ labState, challenges, onNavigateTab }) => {
  const summary = useMemo(
    () => computeRealAnalyticsSummary(labState, challenges),
    [challenges, labState]
  );
  const guidance = useMemo(
    () => buildHomeGuidance(labState, challenges, summary),
    [challenges, labState, summary]
  );

  const dueFlashcards = useMemo(() => {
    const now = Date.now();
    return FLASHCARDS_30.filter((card) => {
      const rec = labState.flashcards?.[card.id];
      return rec && rec.lastReviewedAt > 0 && rec.dueAt <= now;
    });
  }, [labState.flashcards]);
  const failedQuizCount = labState.adaptiveQuiz?.failedQueue?.length || 0;

  return (
    <div className="mx-auto max-w-[1160px] space-y-6" data-testid="view-analytics">
      {/* Overview + Priority Improvement Recommendation */}
      <AcademyCard className="p-5 md:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="text-xs font-medium rl-text-secondary">
              Nivel estimado actual: {summary.estimatedLevelLabel}
            </div>
            <h1 className="text-xl font-bold rl-text-primary">
              Competencias, Exámenes y Recomendaciones
            </h1>
            <p className="text-xs rl-text-secondary">
              Métricas basadas únicamente en evaluaciones y tests reales ejecutados.
            </p>
          </div>

          <ImprovementAreaCallout
            recommendation={guidance.improvementArea}
            ctaVariant="primary"
            className="lg:max-w-lg"
            onNavigateTab={onNavigateTab}
          />
        </div>
      </AcademyCard>

      {/* Core Quantitative Summary */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <AcademyCard className="p-4 space-y-1">
          <div className="text-xs rl-text-secondary">Tiempo Total</div>
          <div className="font-mono text-2xl font-bold tabular-nums rl-text-primary">
            {summary.totalStudyMinutes} min
          </div>
          <div className="text-[11px] rl-text-secondary">
            Hoy: {summary.todayStudyMinutes}/{summary.dailyGoalMinutes} min
          </div>
        </AcademyCard>

        <AcademyCard className="p-4 space-y-1">
          <div className="text-xs rl-text-secondary">Bootcamp 6 Días</div>
          <div className="font-mono text-2xl font-bold tabular-nums rl-text-primary">
            {summary.bootcampDaysPassed}/6
          </div>
          <div className="text-[11px] rl-text-secondary">Sesiones aprobadas (≥ 65)</div>
        </AcademyCard>

        <AcademyCard className="p-4 space-y-1">
          <div className="text-xs rl-text-secondary">Retos Sandbox</div>
          <div className="font-mono text-2xl font-bold tabular-nums rl-text-primary">
            {summary.challengesCompleted}/{summary.challengesTotal}
          </div>
          <div className="text-[11px] rl-text-secondary">{summary.completionRatePct}% completado</div>
        </AcademyCard>

        <AcademyCard className="p-4 space-y-1">
          <div className="text-xs rl-text-secondary">Mock Interviews</div>
          <div className="font-mono text-2xl font-bold tabular-nums rl-text-primary">
            {summary.mockInterviewsAvgScore !== null ? `${summary.mockInterviewsAvgScore}/100` : '—'}
          </div>
          <div className="text-[11px] rl-text-secondary">
            {summary.mockInterviewsCount} simulacros completados
          </div>
        </AcademyCard>
      </div>

      {/* 4-State Mastery Breakdown & SM-2 Spaced Review Queue */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <AcademyCard className="p-5 space-y-4 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold rl-text-primary">
              Desglose de Maestría (4 Estados)
            </h2>
            <span className="font-mono text-xs rl-text-secondary tabular-nums">
              {summary.challengesTotal} retos totales
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rl-surface-elevated rounded-xl p-3 space-y-1">
              <StatusLabel tone="neutral">Visto</StatusLabel>
              <div className="font-mono text-xl font-bold tabular-nums rl-text-primary">
                {summary.masteryBreakdown.seen}
              </div>
              <div className="text-[11px] rl-text-secondary">Pendientes</div>
            </div>
            <div className="rl-surface-elevated rounded-xl p-3 space-y-1">
              <StatusLabel tone="accent">Practicado</StatusLabel>
              <div className="font-mono text-xl font-bold tabular-nums rl-text-primary">
                {summary.masteryBreakdown.practiced}
              </div>
              <div className="text-[11px] rl-text-secondary">Con intentos</div>
            </div>
            <div className="rl-surface-elevated rounded-xl p-3 space-y-1">
              <StatusLabel tone="warning">Aprobado</StatusLabel>
              <div className="font-mono text-xl font-bold tabular-nums rl-text-primary">
                {summary.masteryBreakdown.passed}
              </div>
              <div className="text-[11px] rl-text-secondary">Tests verdes</div>
            </div>
            <div className="rl-surface-elevated rounded-xl p-3 space-y-1">
              <StatusLabel tone="success">Dominado</StatusLabel>
              <div className="font-mono text-xl font-bold tabular-nums rl-text-primary">
                {summary.masteryBreakdown.mastered}
              </div>
              <div className="text-[11px] rl-text-secondary">≥80 y AST OK</div>
            </div>
          </div>
        </AcademyCard>

        <AcademyCard className="p-5 space-y-4 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold rl-text-primary">
                Cola de Repaso Espaciado (SM-2)
              </h2>
              <p className="text-[11px] rl-text-secondary">
                Tarjetas vencidas hoy y fallos pendientes para retención a largo plazo.
              </p>
            </div>
            <StatusLabel tone={summary.dueSm2ReviewsCount > 0 ? 'warning' : 'success'}>
              {summary.dueSm2ReviewsCount > 0
                ? `${summary.dueSm2ReviewsCount} pendientes`
                : 'Al día'}
            </StatusLabel>
          </div>

          {dueFlashcards.length === 0 && failedQuizCount === 0 ? (
            <div className="rl-surface-elevated rounded-xl px-4 py-3 text-xs rl-text-secondary">
              No tienes tarjetas SM-2 vencidas ni errores acumulados en Quiz Adaptativo.
            </div>
          ) : (
            <div className="space-y-2.5">
              {dueFlashcards.slice(0, 3).map((card) => (
                <div
                  key={card.id}
                  className="rl-surface-elevated flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-xs"
                >
                  <span className="truncate font-medium rl-text-primary">{card.question}</span>
                  <span className="font-mono text-[11px] shrink-0" style={{ color: 'var(--rl-warning-text)' }}>
                    Flashcard
                  </span>
                </div>
              ))}
              {failedQuizCount > 0 && (
                <div className="rl-surface-elevated flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-xs">
                  <span className="rl-text-primary font-medium">
                    Preguntas falladas en Quiz Adaptativo
                  </span>
                  <span className="font-mono text-[11px]" style={{ color: 'var(--rl-warning-text)' }}>
                    {failedQuizCount} en cola
                  </span>
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                {dueFlashcards.length > 0 && (
                  <AcademyButton variant="primary" size="sm" onClick={() => onNavigateTab('learn')}>
                    Repasar Flashcards ({dueFlashcards.length})
                  </AcademyButton>
                )}
                {failedQuizCount > 0 && (
                  <AcademyButton variant="secondary" size="sm" onClick={() => onNavigateTab('quiz')}>
                    Reforzar Quiz ({failedQuizCount})
                  </AcademyButton>
                )}
              </div>
            </div>
          )}
        </AcademyCard>
      </div>

      {/* Competency Matrix + Exam History Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <AcademyCard className="p-5 space-y-4 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold rl-text-primary">Matriz de Competencias</h2>
            <span className="text-xs rl-text-secondary">
              {summary.weakestCompetency ? `A mejorar: ${summary.weakestCompetency.label}` : ''}
            </span>
          </div>
          <CompetencyMatrixList breakdown={summary.competencyBreakdown} />
        </AcademyCard>

        <AcademyCard className="p-5 space-y-4 lg:col-span-6">
          <h2 className="text-sm font-semibold rl-text-primary">
            Notas del Bootcamp y Exámenes Diarios
          </h2>
          <div className="space-y-2.5">
            {BOOTCAMP_SESSIONS.map((ses) => {
              const rec = labState.bootcamp?.sessions?.[String(ses.day)];
              const hasOverall = rec?.overallScore !== null && rec?.overallScore !== undefined;
              return (
                <div
                  key={ses.day}
                  className="rl-surface-elevated flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold rl-text-primary truncate">
                      Día {ses.day} · {stripBootcampSessionPrefix(ses.title)}
                    </div>
                    <div className="font-mono text-[11px] rl-text-secondary">
                      Teoría {rec?.theoryScore ?? '—'} · Práctica {rec?.practiceScore ?? '—'} · Examen{' '}
                      {rec?.examScore ?? '—'}
                    </div>
                  </div>
                  <StatusLabel
                    className="shrink-0"
                    tone={rec?.passed ? 'success' : hasOverall ? 'warning' : 'neutral'}
                  >
                    {hasOverall ? `${rec!.overallScore}/100` : 'Pendiente'}
                  </StatusLabel>
                </div>
              );
            })}
          </div>
        </AcademyCard>
      </div>

      {/* Common Mistakes & Last 7 Days Study Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AcademyCard className="p-5 space-y-3">
          <h2 className="text-sm font-semibold rl-text-primary">
            Errores Frecuentes y Áreas de Refuerzo
          </h2>
          {summary.commonMistakes.length === 0 ? (
            <div className="text-xs rl-text-secondary">
              Sin errores repetidos detectados hasta el momento.
            </div>
          ) : (
            <div className="space-y-2">
              {summary.commonMistakes.map((m) => (
                <div
                  key={m.label}
                  className="rl-surface-elevated flex items-center justify-between rounded-lg px-3 py-2 text-xs"
                >
                  <span className="rl-text-primary">{m.label}</span>
                  <span className="font-mono" style={{ color: 'var(--rl-warning-text)' }}>
                    {m.count}x
                  </span>
                </div>
              ))}
            </div>
          )}
        </AcademyCard>

        <AcademyCard className="p-5 space-y-3">
          <h2 className="text-sm font-semibold rl-text-primary">Actividad últimos 7 días</h2>
          <div className="grid grid-cols-7 gap-2 items-end h-28 pt-2">
            {summary.last7DaysStudy.map((d) => {
              const hPct = Math.min(
                100,
                Math.round((d.minutes / Math.max(15, summary.dailyGoalMinutes)) * 100)
              );
              const metGoal = d.minutes >= summary.dailyGoalMinutes;
              return (
                <div key={d.dateKey} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <div className="font-mono text-[10px] rl-text-secondary tabular-nums">
                    {d.minutes > 0 ? `${d.minutes}m` : ''}
                  </div>
                  <div className="rl-progress-track w-full max-w-[28px] h-16 rounded-t overflow-hidden flex items-end">
                    <div
                      style={{ height: `${Math.max(d.minutes > 0 ? 12 : 4, hPct)}%` }}
                      className={`w-full rounded-t ${
                        metGoal ? 'rl-progress-fill-success' : 'rl-progress-fill-accent'
                      }`}
                    />
                  </div>
                  <span className="font-mono text-[10px] rl-text-secondary">{d.label}</span>
                </div>
              );
            })}
          </div>
        </AcademyCard>
      </div>
    </div>
  );
});
AnalyticsViewContent.displayName = 'AnalyticsViewContent';

export const AnalyticsAndHistoryView: React.FC<AnalyticsAndHistoryViewProps> = memo(
  ({ mode, labState, challenges, onNavigateTab }) =>
    mode === 'history' ? (
      <HistoryViewContent labState={labState} onNavigateTab={onNavigateTab} />
    ) : (
      <AnalyticsViewContent
        labState={labState}
        challenges={challenges}
        onNavigateTab={onNavigateTab}
      />
    )
);
AnalyticsAndHistoryView.displayName = 'AnalyticsAndHistoryView';
