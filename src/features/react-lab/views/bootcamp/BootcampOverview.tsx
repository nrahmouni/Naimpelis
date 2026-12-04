import React, { memo, useMemo } from 'react';
import type { BootcampPersistedState } from '../../../../shared/reactLabMerge';
import { AcademyButton, AcademyCard, ProgressBar, StatusLabel } from '../../components/ui';
import { BOOTCAMP_SESSIONS } from '../../data/bootcampCurriculum';
import { computeBootcampDayStages } from '../../engine/guidanceEngine';
import { stripBootcampSessionPrefix } from '../../engine/navigationModel';
import type { BootcampStageId } from './bootcampShared';

interface BootcampOverviewProps {
  bootcamp: BootcampPersistedState;
  onEnrollOrRestart: (newAttempt: boolean) => void;
  onOpenDaySession: (day: 1 | 2 | 3 | 4 | 5 | 6, recommendedStage: BootcampStageId) => void;
}

export const BootcampOverview: React.FC<BootcampOverviewProps> = memo(
  ({ bootcamp, onEnrollOrRestart, onOpenDaySession }) => {
    const dayCards = useMemo(
      () =>
        BOOTCAMP_SESSIONS.map((ses) => {
          const rec = bootcamp.sessions?.[String(ses.day)];
          const stages = computeBootcampDayStages(ses, rec);
          const lessonCount =
            ses.topics.length +
            (ses.stateManagement30Topics?.length || 0) +
            (ses.softwareArchitecture24Topics?.length || 0);
          return {
            ses,
            rec,
            passed: Boolean(rec?.passed),
            stages,
            lessonCount,
            cleanTitle: stripBootcampSessionPrefix(ses.title),
          };
        }),
      [bootcamp.sessions]
    );

    const completedCount = dayCards.filter((d) => d.passed).length;
    const avgPct = Math.round(
      dayCards.reduce((acc, d) => acc + d.stages.completionPct, 0) / Math.max(1, dayCards.length)
    );
    const activeDay = bootcamp.activeSessionDay || 1;
    const activeCard = dayCards.find((d) => d.ses.day === activeDay) || dayCards[0]!;

    return (
      <div className="space-y-6">
        {/* Hero Course Header (Udemy / Frontend Masters Syllabus Banner) */}
        <AcademyCard className="p-6 md:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs rl-text-secondary">
                <span className="font-semibold" style={{ color: 'var(--rl-accent-text)' }}>
                  Campus React 19 + TypeScript
                </span>
                <span aria-hidden="true">·</span>
                <span>Para perfiles Angular Senior</span>
                <span aria-hidden="true">·</span>
                <span>{completedCount}/6 días aprobados</span>
              </div>

              <h1 className="text-2xl font-bold tracking-tight rl-text-primary md:text-3xl">
                Bootcamp Intensivo de 6 Días
              </h1>

              <p className="text-sm leading-relaxed rl-text-secondary">
                Cada sesión sigue un flujo ordenado sin distracciones: Teoría y Puente Angular ➔ React,
                3 niveles de práctica real en IDE con tests Vitest, examen formal cronometrado y revisión final.
              </p>

              <div className="pt-1 max-w-md">
                <ProgressBar
                  value={avgPct}
                  label="Progreso global del programa"
                  tone={completedCount === 6 ? 'success' : 'accent'}
                />
              </div>
            </div>

            <div className="flex flex-col items-stretch gap-2.5 sm:items-end shrink-0">
              {!bootcamp.enrolled ? (
                <AcademyButton
                  variant="primary"
                  size="lg"
                  data-testid="bootcamp-enroll-btn"
                  onClick={() => onEnrollOrRestart(false)}
                >
                  Comenzar Día 1 →
                </AcademyButton>
              ) : (
                <>
                  <AcademyButton
                    variant="primary"
                    size="lg"
                    onClick={() =>
                      onOpenDaySession(activeDay, activeCard.stages.recommendedStage)
                    }
                  >
                    Continuar Día {activeDay} →
                  </AcademyButton>
                  <button
                    type="button"
                    onClick={() => onEnrollOrRestart(true)}
                    className="text-xs font-medium rl-text-secondary hover:underline"
                  >
                    Reiniciar convocatoria
                  </button>
                </>
              )}
            </div>
          </div>
        </AcademyCard>

        {/* 6-Day Course Grid — Spacious, Unboxed Metadata, Single CTA per Card */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {dayCards.map(({ ses, rec, passed, stages: st, lessonCount, cleanTitle }) => {
            const isActiveDay = ses.day === activeDay && bootcamp.enrolled;
            return (
              <AcademyCard
                key={ses.day}
                className={`p-5 md:p-6 flex flex-col justify-between gap-5 transition-colors ${
                  isActiveDay ? 'border-[var(--rl-accent)]' : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="font-mono text-xs font-semibold tabular-nums"
                      style={{ color: 'var(--rl-accent-text)' }}
                    >
                      Día {ses.day} · {ses.targetMinutes} min
                    </span>
                    <StatusLabel
                      tone={
                        passed
                          ? 'success'
                          : st.overallStatus === 'in_progress'
                            ? 'accent'
                            : 'neutral'
                      }
                    >
                      {passed
                        ? 'Aprobado'
                        : st.overallStatus === 'in_progress'
                          ? 'En curso'
                          : 'Disponible'}
                    </StatusLabel>
                  </div>

                  <div className="space-y-1.5">
                    <h2 className="text-base font-bold rl-text-primary leading-snug">
                      {cleanTitle}
                    </h2>
                    <p className="text-xs rl-text-secondary leading-relaxed">{ses.subtitle}</p>
                  </div>

                  <div className="text-[11px] rl-text-muted flex items-center gap-2 font-mono">
                    <span>{lessonCount} lecciones</span>
                    <span aria-hidden="true">·</span>
                    <span>{ses.activities.length} actividades</span>
                  </div>

                  <ProgressBar
                    value={st.completionPct}
                    heightClass="h-1.5"
                    tone={passed ? 'success' : 'accent'}
                  />
                </div>

                <div className="rl-border-t space-y-4 pt-4">
                  <div className="grid grid-cols-3 gap-2 text-center font-mono text-[11px] tabular-nums">
                    <div>
                      <div className="rl-text-muted">Teoría</div>
                      <div className="font-semibold rl-text-primary mt-0.5">
                        {rec?.theoryScore ?? '—'}
                      </div>
                    </div>
                    <div>
                      <div className="rl-text-muted">Práctica</div>
                      <div className="font-semibold rl-text-primary mt-0.5">
                        {rec?.practiceScore ?? '—'}
                      </div>
                    </div>
                    <div>
                      <div className="rl-text-muted">Examen</div>
                      <div className="font-semibold rl-text-primary mt-0.5">
                        {rec?.examScore ?? '—'}
                      </div>
                    </div>
                  </div>

                  <AcademyButton
                    variant={isActiveDay || st.overallStatus === 'in_progress' ? 'primary' : 'secondary'}
                    size="md"
                    className="w-full"
                    aria-label={`${
                      passed
                        ? 'Repasar Día'
                        : st.overallStatus === 'in_progress'
                          ? 'Continuar Día'
                          : 'Abrir Día'
                    } ${ses.day}: ${cleanTitle}`}
                    onClick={() => onOpenDaySession(ses.day, st.recommendedStage)}
                  >
                    {passed
                      ? 'Repasar Día'
                      : st.overallStatus === 'in_progress'
                        ? 'Continuar Día →'
                        : 'Abrir Día →'}
                  </AcademyButton>
                </div>
              </AcademyCard>
            );
          })}
        </div>
      </div>
    );
  }
);
BootcampOverview.displayName = 'BootcampOverview';
