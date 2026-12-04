import React, { memo, useMemo } from 'react';
import type { BootcampPersistedState } from '../../../../shared/reactLabMerge';
import { STAGE_STATUS_META } from '../../components/AcademyWidgets';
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
          return {
            ses,
            rec,
            unlocked: Boolean(rec?.unlocked),
            passed: Boolean(rec?.passed),
            stages: computeBootcampDayStages(ses, rec),
            cleanTitle: stripBootcampSessionPrefix(ses.title),
          };
        }),
      [bootcamp.sessions]
    );

    return (
      <div className="space-y-5">
        <AcademyCard className="p-5 md:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl space-y-1">
            <div className="text-sm font-semibold rl-text-primary">
              {bootcamp.enrolled
                ? `Curso activo · Sesión recomendada: Día ${bootcamp.activeSessionDay || 1}`
                : 'Empieza tu itinerario guiado de 6 días'}
            </div>
            <p className="text-xs rl-text-secondary leading-relaxed">
              Cada día guía tu progreso por 4 etapas claras: Teoría (60m) → Práctica en Sandbox (120m) → Examen cronometrado (30m) → Revisión y siguiente paso. Supera 65/100 para desbloquear el siguiente día.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!bootcamp.enrolled ? (
              <AcademyButton
                variant="primary"
                size="md"
                data-testid="bootcamp-enroll-btn"
                onClick={() => onEnrollOrRestart(false)}
              >
                Comenzar Día 1
              </AcademyButton>
            ) : (
              <>
                <AcademyButton
                  variant="primary"
                  size="md"
                  onClick={() => {
                    const activeDay = bootcamp.activeSessionDay || 1;
                    const card = dayCards.find((d) => d.ses.day === activeDay);
                    onOpenDaySession(activeDay, card?.stages.recommendedStage || 'theory');
                  }}
                >
                  Reanudar Día {bootcamp.activeSessionDay || 1}
                </AcademyButton>
                <AcademyButton
                  variant="ghost"
                  size="sm"
                  onClick={() => onEnrollOrRestart(true)}
                >
                  Nueva convocatoria
                </AcademyButton>
              </>
            )}
          </div>
        </AcademyCard>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {dayCards.map(({ ses, rec, unlocked, passed, stages: st, cleanTitle }) => {
            const stMeta = STAGE_STATUS_META[st.overallStatus];
            return (
              <AcademyCard
                key={ses.day}
                className={`p-5 flex flex-col justify-between gap-4 ${
                  !unlocked ? 'opacity-75' : ''
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold rl-text-secondary">
                      Día {ses.day} · {ses.targetMinutes} min
                    </span>
                    <StatusLabel tone={passed ? 'success' : unlocked ? stMeta.tone : 'neutral'}>
                      {passed ? 'Aprobado' : unlocked ? stMeta.label : 'Bloqueado'}
                    </StatusLabel>
                  </div>
                  <h2 className="text-sm font-bold rl-text-primary">{cleanTitle}</h2>
                  <p className="text-xs rl-text-secondary leading-relaxed">{ses.subtitle}</p>
                  <ProgressBar value={st.completionPct} heightClass="h-1.5" />
                </div>

                <div className="rl-border-t space-y-3 pt-3">
                  <div className="grid grid-cols-3 gap-2 text-center font-mono text-[11px]">
                    <div className="rl-surface-elevated rounded-lg p-1.5">
                      <div className="rl-text-secondary">Teoría</div>
                      <div className="font-semibold rl-text-primary">
                        {rec?.theoryScore ?? '—'}
                      </div>
                    </div>
                    <div className="rl-surface-elevated rounded-lg p-1.5">
                      <div className="rl-text-secondary">Práctica</div>
                      <div className="font-semibold rl-text-primary">
                        {rec?.practiceScore ?? '—'}
                      </div>
                    </div>
                    <div className="rl-surface-elevated rounded-lg p-1.5">
                      <div className="rl-text-secondary">Examen</div>
                      <div className="font-semibold rl-text-primary">
                        {rec?.examScore ?? '—'}
                      </div>
                    </div>
                  </div>

                  <AcademyButton
                    variant={unlocked ? 'primary' : 'secondary'}
                    size="sm"
                    disabled={!unlocked}
                    className="w-full"
                    onClick={() => onOpenDaySession(ses.day, st.recommendedStage)}
                  >
                    {unlocked
                      ? passed
                        ? 'Revisar Día'
                        : st.overallStatus === 'in_progress'
                          ? 'Continuar Día'
                          : 'Iniciar Día'
                      : `Completa Día ${ses.day - 1} (≥ 65/100)`}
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
