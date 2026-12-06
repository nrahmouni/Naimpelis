import React, { memo } from 'react';
import type {
  BootcampFinalReportRecord,
  BootcampSessionRecord,
} from '../../../../shared/reactLabMerge';
import { AcademyButton, AcademyCard, ProgressBar, StatusLabel } from '../../components/ui';
import type { BootcampSessionSpec } from '../../data/bootcampCurriculum';
import type { BootcampDayStageBreakdown } from '../../engine/guidanceEngine';
import { formatDuration, type BootcampStageId } from './bootcampShared';

interface BootcampReviewStageProps {
  selectedDay: 1 | 2 | 3 | 4 | 5 | 6;
  sessionSpec: BootcampSessionSpec;
  sessionRecord: BootcampSessionRecord;
  dayStages: BootcampDayStageBreakdown;
  onResolveActivity: (activityId: string, phase: BootcampStageId) => void;
  onAdvanceNextDay: (nextDay: 1 | 2 | 3 | 4 | 5 | 6) => void;
  onSwitchStage: (stage: BootcampStageId) => void;
  onGenerateFinalReport: () => void;
}

export const BootcampReviewStage: React.FC<BootcampReviewStageProps> = memo(
  ({
    selectedDay,
    sessionSpec,
    sessionRecord,
    dayStages,
    onResolveActivity,
    onAdvanceNextDay,
    onSwitchStage,
    onGenerateFinalReport,
  }) => (
    <div className="space-y-5">
      <AcademyCard className="p-6 space-y-5">
        <div className="rl-border-b flex flex-wrap items-start justify-between gap-4 pb-4">
          <div>
            <div className="text-xs font-medium rl-text-secondary">
              Etapa D · Revisión integral del Día {selectedDay}
            </div>
            <h3 className="mt-1 text-xl font-bold rl-text-primary">
              Puntuación global:{' '}
              {sessionRecord.overallScore !== null ? `${sessionRecord.overallScore}/100` : 'Pendiente'}
            </h3>
            <p className="mt-1 text-xs rl-text-secondary">
              {sessionRecord.passed
                ? 'Has superado el umbral mínimo (≥ 65/100) en todas las áreas del día.'
                : 'Completa las etapas pendientes con una media ≥ 65/100 (exploración abierta: puedes saltar a cualquier otro día cuando quieras).'}
            </p>
          </div>

          <StatusLabel tone={sessionRecord.passed ? 'success' : 'warning'}>
            {sessionRecord.passed ? 'Día aprobado' : 'Requiere completar etapas'}
          </StatusLabel>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rl-surface-elevated rounded-xl p-4 space-y-1">
            <div className="text-xs rl-text-secondary">Teoría (Etapa A)</div>
            <div className="font-mono text-2xl font-bold tabular-nums rl-text-primary">
              {sessionRecord.theoryScore !== null ? `${sessionRecord.theoryScore}/100` : '—'}
            </div>
          </div>
          <div className="rl-surface-elevated rounded-xl p-4 space-y-1">
            <div className="text-xs rl-text-secondary">Práctica (Etapa B)</div>
            <div className="font-mono text-2xl font-bold tabular-nums rl-text-primary">
              {sessionRecord.practiceScore !== null ? `${sessionRecord.practiceScore}/100` : '—'}
            </div>
          </div>
          <div className="rl-surface-elevated rounded-xl p-4 space-y-1">
            <div className="text-xs rl-text-secondary">Examen Formal (Etapa C)</div>
            <div className="font-mono text-2xl font-bold tabular-nums rl-text-primary">
              {sessionRecord.examScore !== null ? `${sessionRecord.examScore}/100` : '—'}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="text-sm font-semibold rl-text-primary">
            Desglose de resultados y errores detectados
          </div>
          {sessionSpec.activities.map((spec) => {
            const rec = sessionRecord.activities?.[spec.id];
            const targetStage: BootcampStageId =
              spec.phase === 'exam' ? 'exam' : spec.phase === 'theory' ? 'theory' : 'practice';
            return (
              <div
                key={spec.id}
                className="rl-surface-elevated rounded-xl border p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold rl-text-primary">
                    {spec.title} ({spec.phase})
                  </span>
                  <StatusLabel
                    tone={
                      rec?.status === 'passed'
                        ? 'success'
                        : rec?.status === 'needs_review'
                          ? 'warning'
                          : 'neutral'
                    }
                  >
                    {rec?.score !== null && rec?.score !== undefined
                      ? `${rec.score}/100`
                      : 'Sin intentar'}
                  </StatusLabel>
                </div>
                {rec?.lastEvaluation ? (
                  <>
                    <p className="text-xs rl-text-secondary">{rec.lastEvaluation.explanation}</p>
                    {rec.lastEvaluation.suggestions.length > 0 && (
                      <ul
                        className="space-y-1 text-[11px]"
                        style={{ color: 'var(--rl-warning-text)' }}
                      >
                        {rec.lastEvaluation.suggestions.map((sug, idx) => (
                          <li key={idx}>• {sug}</li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-2 text-xs rl-text-secondary">
                    <span>Aún no has completado esta actividad.</span>
                    <AcademyButton
                      variant="secondary"
                      size="sm"
                      onClick={() => onResolveActivity(spec.id, targetStage)}
                    >
                      Ir a resolver
                    </AcademyButton>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="rl-border-t flex flex-wrap items-center justify-between gap-3 pt-4">
          <div className="text-xs rl-text-secondary">
            {sessionRecord.passed && selectedDay < 6
              ? `Siguiente paso recomendado: iniciar el Día ${selectedDay + 1}.`
              : selectedDay === 6
                ? 'Puedes emitir el Informe Final con tus puntuaciones reales de las 6 sesiones.'
                : 'Refuerza las actividades con puntuación < 65 antes de avanzar.'}
          </div>

          {selectedDay === 6 ? (
            <AcademyButton variant="primary" size="md" onClick={onGenerateFinalReport}>
              Emitir Informe Final (14 Dimensiones)
            </AcademyButton>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {!sessionRecord.passed && (
                <AcademyButton
                  variant="secondary"
                  size="sm"
                  onClick={() => onSwitchStage(dayStages.recommendedStage)}
                >
                  Volver a etapa recomendada
                </AcademyButton>
              )}
              <AcademyButton
                variant="primary"
                size="md"
                onClick={() => onAdvanceNextDay((selectedDay + 1) as 1 | 2 | 3 | 4 | 5 | 6)}
              >
                Continuar al Día {selectedDay + 1} →
              </AcademyButton>
            </div>
          )}
        </div>
      </AcademyCard>
    </div>
  )
);
BootcampReviewStage.displayName = 'BootcampReviewStage';

export const BootcampReportView: React.FC<{
  latestReport: BootcampFinalReportRecord | null;
  onGenerateFinalReport: () => void;
}> = memo(({ latestReport, onGenerateFinalReport }) => {
  const handleDownloadMarkdown = () => {
    if (!latestReport) return;
    const lines = [
      `# Informe Final de Competencias · RiffanTV React Lab`,
      ``,
      `- **Fecha:** ${new Date(latestReport.generatedAt).toLocaleString()}`,
      `- **Puntuación Global:** ${latestReport.overallScore}/100 (${latestReport.passed ? 'APTO NIVEL ENTREVISTA' : 'EN PROGRESO DE REFUERZO'})`,
      `- **Tiempo Registrado:** ${formatDuration(latestReport.timeSpentSec)}`,
      ``,
      `## Competencias Evaluadas`,
      ...Object.entries(latestReport.competencyScores).map(([k, v]) => `- **${k}:** ${v}/100`),
      ``,
      `## Fortalezas Detectadas`,
      ...latestReport.strengths.map((s) => `- ${s}`),
      ``,
      `## Áreas de Mejora`,
      ...latestReport.weaknesses.map((w) => `- ${w}`),
      ``,
      `## Próximos Pasos Recomendados`,
      ...latestReport.nextSteps.map((n) => `- ${n}`),
    ].join('\n');
    const blob = new Blob([lines], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `riffantv-react-lab-report-${latestReport.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AcademyCard className="p-6 space-y-5">
      {!latestReport ? (
        <div className="text-center py-8 space-y-3">
          <div className="text-sm font-semibold rl-text-primary">
            Aún no has generado el Informe Final del Bootcamp.
          </div>
          <p className="text-xs rl-text-secondary">
            Completa el Examen Final del Día 6 para calcular tu evaluación en 14 dimensiones.
          </p>
          <AcademyButton variant="primary" size="md" onClick={onGenerateFinalReport}>
            Generar Informe con Progreso Actual
          </AcademyButton>
        </div>
      ) : (
        <>
          <div className="rl-border-b flex flex-wrap items-center justify-between gap-4 pb-4">
            <div>
              <div className="font-mono text-xs" style={{ color: 'var(--rl-accent-text)' }}>
                Informe Final del Bootcamp
              </div>
              <h2 className="mt-1 text-xl font-bold rl-text-primary">
                Puntuación Global: {latestReport.overallScore}/100 ·{' '}
                {latestReport.passed ? 'APTO NIVEL ENTREVISTA' : 'EN PROGRESO DE REFUERZO'}
              </h2>
              <p className="text-xs rl-text-secondary">
                Tiempo total registrado: {formatDuration(latestReport.timeSpentSec)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 rtv-no-print">
              <AcademyButton variant="secondary" size="sm" onClick={handleDownloadMarkdown}>
                Descargar Informe (.md)
              </AcademyButton>
              <AcademyButton
                variant="secondary"
                size="sm"
                onClick={() => typeof window !== 'undefined' && window.print()}
              >
                Imprimir / Guardar PDF
              </AcademyButton>
            </div>
          </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(latestReport.competencyScores).map(([label, score]) => (
            <div key={label} className="rl-surface-elevated rounded-xl p-3 space-y-1.5">
              <ProgressBar
                label={label}
                value={score}
                tone={score >= 75 ? 'success' : score >= 60 ? 'warning' : 'danger'}
                heightClass="h-1.5"
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rl-surface-elevated rounded-xl p-4 space-y-2">
            <div className="text-xs font-bold" style={{ color: 'var(--rl-success-text)' }}>
              Fortalezas Detectadas
            </div>
            <ul className="space-y-1 text-xs rl-text-primary">
              {latestReport.strengths.map((s, i) => (
                <li key={i}>• {s}</li>
              ))}
            </ul>
          </div>
          <div className="rl-surface-elevated rounded-xl p-4 space-y-2">
            <div className="text-xs font-bold" style={{ color: 'var(--rl-warning-text)' }}>
              Áreas de Mejora
            </div>
            <ul className="space-y-1 text-xs rl-text-primary">
              {latestReport.weaknesses.map((w, i) => (
                <li key={i}>• {w}</li>
              ))}
            </ul>
          </div>
          <div className="rl-surface-elevated rounded-xl p-4 space-y-2">
            <div className="text-xs font-bold" style={{ color: 'var(--rl-accent-text)' }}>
              Próximos Pasos Recomendados
            </div>
            <ul className="space-y-1 text-xs rl-text-primary">
              {latestReport.nextSteps.map((n, i) => (
                <li key={i}>• {n}</li>
              ))}
            </ul>
          </div>
        </div>
      </>
    )}
  </AcademyCard>
  );
});
BootcampReportView.displayName = 'BootcampReportView';
