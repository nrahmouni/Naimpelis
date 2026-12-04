import React, { memo } from 'react';
import type {
  BootcampActivityRecord,
  BootcampSessionRecord,
} from '../../../../shared/reactLabMerge';
import { AcademyButton, AcademyCard, StatusLabel } from '../../components/ui';
import type { BootcampActivitySpec } from '../../data/bootcampCurriculum';
import { EvaluationResultBox, type BootcampStageId } from './bootcampShared';

interface BootcampPracticeStageProps {
  practiceActivities: BootcampActivitySpec[];
  sessionRecord: BootcampSessionRecord;
  activeActivity: BootcampActivitySpec;
  currentActivityState: BootcampActivityRecord | undefined;
  strictNoSpoilerActive: boolean;
  hintsShown: number;
  localError: string | null;
  codeFiles: Record<string, string>;
  activeCodeFile: string;
  runningSandbox: boolean;
  writtenAnswer: string;
  quizAnswers: Record<string, string>;
  sandboxHostRef: React.RefObject<HTMLDivElement | null>;
  onSelectActivity: (activityId: string) => void;
  onRevealNextHint: () => void;
  onSelectCodeFile: (filename: string) => void;
  onUpdateCodeFile: (filename: string, content: string) => void;
  onResetStarterCode: () => void;
  onLoadReferenceAndRun: (refFiles: Record<string, string>) => void;
  onRunCoding: () => void;
  onSetWrittenAnswer: (val: string) => void;
  onSubmitWritten: () => void;
  onSelectQuizOption: (questionId: string, optionId: string) => void;
  onSubmitQuiz: () => void;
  onSwitchStage: (stage: BootcampStageId) => void;
}

export const BootcampPracticeStage: React.FC<BootcampPracticeStageProps> = memo(
  ({
    practiceActivities,
    sessionRecord,
    activeActivity,
    currentActivityState,
    strictNoSpoilerActive,
    hintsShown,
    localError,
    codeFiles,
    activeCodeFile,
    runningSandbox,
    writtenAnswer,
    quizAnswers,
    sandboxHostRef,
    onSelectActivity,
    onRevealNextHint,
    onSelectCodeFile,
    onUpdateCodeFile,
    onResetStarterCode,
    onLoadReferenceAndRun,
    onRunCoding,
    onSetWrittenAnswer,
    onSubmitWritten,
    onSelectQuizOption,
    onSubmitQuiz,
    onSwitchStage,
  }) => {
    const wordCount = writtenAnswer.trim() ? writtenAnswer.trim().split(/\s+/).length : 0;

    return (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <aside className="lg:col-span-4 space-y-2.5">
          <div className="text-xs font-semibold rl-text-secondary px-1">
            Actividades prácticas ({practiceActivities.length})
          </div>
          {practiceActivities.map((act, idx) => {
            const rec = sessionRecord.activities?.[act.id];
            const isActive = act.id === activeActivity.id;
            return (
              <button
                key={act.id}
                type="button"
                onClick={() => onSelectActivity(act.id)}
                className={`w-full rounded-xl border p-3.5 text-left transition-colors space-y-1.5 ${
                  isActive ? 'rl-interactive-tile-active' : 'rl-interactive-tile'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] rl-text-secondary">
                    Práctica {idx + 1} · {act.estimatedMinutes}m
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
                      : 'Pendiente'}
                  </StatusLabel>
                </div>
                <div className="text-xs font-semibold rl-text-primary">{act.title}</div>
                <div className="text-[11px] rl-text-secondary">{act.competencyTag}</div>
              </button>
            );
          })}
        </aside>

        <section className="lg:col-span-8">
          <AcademyCard className="p-5 md:p-6 space-y-4">
            <div className="rl-border-b flex flex-wrap items-start justify-between gap-3 pb-3">
              <div>
                <div className="font-mono text-xs" style={{ color: 'var(--rl-accent-text)' }}>
                  {activeActivity.competencyTag} · {activeActivity.estimatedMinutes} min
                  {strictNoSpoilerActive ? ' · Sin spoilers' : ''}
                </div>
                <h3 className="mt-0.5 text-base font-bold rl-text-primary">
                  {activeActivity.title}
                </h3>
              </div>

              {!strictNoSpoilerActive && activeActivity.hints.length > 0 && (
                <AcademyButton variant="secondary" size="sm" onClick={onRevealNextHint}>
                  Pista ({hintsShown}/{activeActivity.hints.length})
                </AcademyButton>
              )}
            </div>

            <p className="text-xs rl-text-primary leading-relaxed">{activeActivity.prompt}</p>
            <ul className="space-y-1 text-xs rl-text-secondary">
              {activeActivity.instructions.map((ins, i) => (
                <li key={i}>• {ins}</li>
              ))}
            </ul>

            {!strictNoSpoilerActive && hintsShown > 0 && (
              <div className="rl-tone-warning rounded-xl border p-3 space-y-1 text-xs">
                {activeActivity.hints.slice(0, hintsShown).map((hint, idx) => (
                  <div key={idx}>
                    Pista {idx + 1}: {hint}
                  </div>
                ))}
              </div>
            )}

            {localError && (
              <div className="rl-tone-danger rounded-lg border px-3 py-2 text-xs">{localError}</div>
            )}

            {activeActivity.kind === 'coding' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {Object.keys(codeFiles).map((fname) => (
                      <button
                        key={fname}
                        type="button"
                        onClick={() => onSelectCodeFile(fname)}
                        className={`rounded-md border px-2.5 py-1 font-mono text-[11px] ${
                          activeCodeFile === fname ? 'rl-pill-btn-active' : 'rl-pill-btn'
                        }`}
                      >
                        {fname}
                      </button>
                    ))}
                  </div>
                  {!strictNoSpoilerActive && activeActivity.referenceFiles && (
                    <AcademyButton
                      variant="ghost"
                      size="sm"
                      onClick={() => onLoadReferenceAndRun(activeActivity.referenceFiles!)}
                    >
                      Cargar solución ref.
                    </AcademyButton>
                  )}
                </div>

                <textarea
                  aria-label={`Editor ${activeCodeFile}`}
                  value={codeFiles[activeCodeFile] || ''}
                  onChange={(e) => onUpdateCodeFile(activeCodeFile, e.target.value)}
                  rows={13}
                  spellCheck={false}
                  className="rl-code-surface w-full rounded-xl p-3 font-mono text-xs focus:outline-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <AcademyButton
                      variant="primary"
                      size="md"
                      disabled={runningSandbox}
                      onClick={onRunCoding}
                    >
                      {runningSandbox ? 'Ejecutando tests...' : 'Ejecutar tests en sandbox'}
                    </AcademyButton>
                    <AcademyButton variant="secondary" size="sm" onClick={onResetStarterCode}>
                      Reiniciar código
                    </AcademyButton>
                  </div>

                  <AcademyButton
                    variant="ghost"
                    size="sm"
                    onClick={() => onSwitchStage('exam')}
                  >
                    Pasar a Etapa C · Examen →
                  </AcademyButton>
                </div>
                <div ref={sandboxHostRef} className="hidden" aria-hidden="true" />
              </div>
            )}

            {(activeActivity.kind === 'written' ||
              activeActivity.kind === 'state-decision' ||
              activeActivity.kind === 'architecture') && (
              <div className="space-y-3">
                <textarea
                  value={writtenAnswer}
                  onChange={(e) => onSetWrittenAnswer(e.target.value)}
                  rows={8}
                  placeholder={
                    activeActivity.writtenPlaceholder ||
                    'Redacta tu decisión técnica, invariantes y trade-offs...'
                  }
                  className="rl-input w-full rounded-xl p-3 text-xs"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <AcademyButton variant="primary" size="md" onClick={onSubmitWritten}>
                      Evaluar respuesta
                    </AcademyButton>
                    <span className="font-mono text-[11px] rl-text-secondary">
                      {wordCount} palabras
                    </span>
                  </div>
                  <AcademyButton
                    variant="ghost"
                    size="sm"
                    onClick={() => onSwitchStage('exam')}
                  >
                    Pasar a Etapa C · Examen →
                  </AcademyButton>
                </div>
              </div>
            )}

            {activeActivity.kind === 'quiz' && activeActivity.quizQuestions && (
              <div className="space-y-3">
                {activeActivity.quizQuestions.map((q, qIdx) => (
                  <div key={q.id} className="rl-surface-elevated rounded-xl p-4 space-y-2">
                    <div className="text-xs font-semibold rl-text-primary">
                      {qIdx + 1}. {q.prompt}
                    </div>
                    {q.options.map((opt) => {
                      const selected = quizAnswers[q.id] === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onSelectQuizOption(q.id, opt.id)}
                          className={`w-full rounded-lg border px-3 py-2 text-left text-xs rl-text-primary transition-colors ${
                            selected ? 'rl-interactive-tile-active' : 'rl-interactive-tile'
                          }`}
                        >
                          <span className="font-mono font-bold mr-2">
                            {opt.id.toUpperCase()}.
                          </span>
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                ))}
                <AcademyButton variant="primary" size="md" onClick={onSubmitQuiz}>
                  Evaluar práctica
                </AcademyButton>
              </div>
            )}

            <EvaluationResultBox activityState={currentActivityState} />
          </AcademyCard>
        </section>
      </div>
    );
  }
);
BootcampPracticeStage.displayName = 'BootcampPracticeStage';
