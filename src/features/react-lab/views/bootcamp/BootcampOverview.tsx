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
          return {
            ses,
            rec,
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
          <div className="max-w-2xl space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-cyan-400">
                Bootcamp de Élite · React 19 para Expertos en Angular
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950/40 text-emerald-300 border border-emerald-500/30">
                Acceso 100% Abierto
              </span>
            </div>
            <h2 className="text-base font-bold text-[var(--rl-text-primary)]">
              Ruta Guiada de 6 Días (60 - 120 min por Día)
            </h2>
            <p className="text-xs text-[var(--rl-text-secondary)] leading-relaxed">
              Estructura diaria en 5 bloques: 1. Teoría & Modelos Mentales → 2. El Puente Angular ➔ React → 3. Práctica Progresiva en 3 Niveles (IDE VS Code) → 4. Mini-Juego de Depuración → 5. Examen de Certificación. Sin bloqueos forzados: explora cualquier día a tu ritmo.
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
                  Continuar Día {bootcamp.activeSessionDay || 1}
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

        {/* 6 Unlocked Day Cards */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {dayCards.map(({ ses, rec, passed, stages: st, cleanTitle }) => {
            return (
              <AcademyCard
                key={ses.day}
                className="p-5 flex flex-col justify-between gap-4 border-[var(--rl-border)] hover:border-[var(--rl-border-strong)] transition-all shadow-md"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-cyan-400">
                      Día {ses.day} · 60-120 min
                    </span>
                    <StatusLabel tone={passed ? 'success' : st.overallStatus === 'in_progress' ? 'accent' : 'neutral'}>
                      {passed ? 'Aprobado ✓' : st.overallStatus === 'in_progress' ? 'En curso' : 'Disponible'}
                    </StatusLabel>
                  </div>
                  <h3 className="text-sm font-bold text-[var(--rl-text-primary)]">{cleanTitle}</h3>
                  <p className="text-xs text-[var(--rl-text-secondary)] leading-relaxed">{ses.subtitle}</p>
                  <ProgressBar value={st.completionPct} heightClass="h-1.5" />
                </div>

                <div className="border-t border-[var(--rl-border)] space-y-3 pt-3">
                  <div className="grid grid-cols-3 gap-2 text-center font-mono text-[11px]">
                    <div className="bg-[var(--rl-bg-elevated)] rounded-lg p-1.5">
                      <div className="text-[var(--rl-text-secondary)]">Teoría</div>
                      <div className="font-semibold text-[var(--rl-text-primary)]">
                        {rec?.theoryScore ?? '—'}
                      </div>
                    </div>
                    <div className="bg-[var(--rl-bg-elevated)] rounded-lg p-1.5">
                      <div className="text-[var(--rl-text-secondary)]">Práctica</div>
                      <div className="font-semibold text-[var(--rl-text-primary)]">
                        {rec?.practiceScore ?? '—'}
                      </div>
                    </div>
                    <div className="bg-[var(--rl-bg-elevated)] rounded-lg p-1.5">
                      <div className="text-[var(--rl-text-secondary)]">Examen</div>
                      <div className="font-semibold text-[var(--rl-text-primary)]">
                        {rec?.examScore ?? '—'}
                      </div>
                    </div>
                  </div>

                  <AcademyButton
                    variant={st.overallStatus === 'in_progress' ? 'primary' : 'secondary'}
                    size="sm"
                    className="w-full"
                    aria-label={`${
                      passed
                        ? 'Repasar Día'
                        : st.overallStatus === 'in_progress'
                          ? 'Continuar Día'
                          : 'Iniciar Día'
                    } ${ses.day}: ${cleanTitle}`}
                    onClick={() => onOpenDaySession(ses.day, st.recommendedStage)}
                  >
                    {passed
                      ? 'Repasar Día'
                      : st.overallStatus === 'in_progress'
                        ? 'Continuar Día'
                        : 'Iniciar Día'}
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
