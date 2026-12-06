import React, { memo, useEffect, useState } from 'react';
import type { BootcampActivityRecord } from '../../../../shared/reactLabMerge';
import { AcademyButton, AcademyCard, StatusLabel } from '../../components/ui';
import type { BootcampActivitySpec } from '../../data/bootcampCurriculum';
import {
  EvaluationResultBox,
  formatCountdown,
  type BootcampStageId,
} from './bootcampShared';
import { FloatingYouTubeHelper } from '../../components/FloatingYouTubeHelper';
import { AssessmentModeToggle } from '../../components/AssessmentSlideListViewer';

/**
 * Isolated 1-second exam countdown badge so timer ticks never re-render the question/editor form.
 */
const ExamCountdownBadge: React.FC<{
  initialSeconds: number;
  paused: boolean;
  resetKey: string;
}> = memo(({ initialSeconds, paused, resetKey }) => {
  const [remainingSec, setRemainingSec] = useState<number>(initialSeconds);

  useEffect(() => {
    setRemainingSec(initialSeconds);
  }, [initialSeconds, resetKey]);

  useEffect(() => {
    if (paused) return undefined;
    const id = setInterval(() => {
      setRemainingSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [paused, resetKey]);

  return (
    <div
      className="rl-surface-elevated rounded-lg px-3 py-1.5 font-mono text-xs font-semibold tabular-nums"
      style={{
        color: remainingSec < 300 ? 'var(--rl-warning-text)' : 'var(--rl-text-primary)',
      }}
    >
      Tiempo restante: {formatCountdown(remainingSec)}
    </div>
  );
});
ExamCountdownBadge.displayName = 'ExamCountdownBadge';

interface BootcampExamStageProps {
  selectedDay: 1 | 2 | 3 | 4 | 5 | 6;
  examDurationMinutes: number;
  sessionPaused: boolean;
  activeActivity: BootcampActivitySpec;
  currentActivityState: BootcampActivityRecord | undefined;
  strictNoSpoilerActive: boolean;
  examQuestionIdx: number;
  quizAnswers: Record<string, string>;
  writtenAnswer: string;
  codeFiles: Record<string, string>;
  activeCodeFile: string;
  runningSandbox: boolean;
  localError: string | null;
  sandboxHostRef: React.RefObject<HTMLDivElement | null>;
  onSetExamQuestionIdx: React.Dispatch<React.SetStateAction<number>>;
  onSelectQuizOption: (questionId: string, optionId: string) => void;
  onSubmitQuiz: () => void;
  onSetWrittenAnswer: (val: string) => void;
  onSubmitWritten: () => void;
  onSelectCodeFile: (filename: string) => void;
  onUpdateCodeFile: (filename: string, content: string) => void;
  onRunCoding: () => void;
  onSwitchStage: (stage: BootcampStageId) => void;
}

export const BootcampExamStage: React.FC<BootcampExamStageProps> = memo(
  ({
    selectedDay,
    examDurationMinutes,
    sessionPaused,
    activeActivity,
    currentActivityState,
    strictNoSpoilerActive,
    examQuestionIdx,
    quizAnswers,
    writtenAnswer,
    codeFiles,
    activeCodeFile,
    runningSandbox,
    localError,
    sandboxHostRef,
    onSetExamQuestionIdx,
    onSelectQuizOption,
    onSubmitQuiz,
    onSetWrittenAnswer,
    onSubmitWritten,
    onSelectCodeFile,
    onUpdateCodeFile,
    onRunCoding,
    onSwitchStage,
  }) => {
    const [examViewMode, setExamViewMode] = useState<'slide' | 'list'>('slide');
    const wordCount = writtenAnswer.trim() ? writtenAnswer.trim().split(/\s+/).length : 0;

    return (
      <AcademyCard className="mx-auto max-w-3xl p-6 md:p-7 space-y-5">
        <div className="rl-border-b flex flex-wrap items-center justify-between gap-3 pb-4">
          <div>
            <div className="text-xs font-medium rl-text-secondary">
              Etapa C · Examen Formal Día {selectedDay}
              {strictNoSpoilerActive ? ' · Modo sin spoilers' : ''}
            </div>
            <h3 className="text-base font-bold rl-text-primary">{activeActivity.title}</h3>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <FloatingYouTubeHelper day={selectedDay} topicKeyword={activeActivity.title} />
            <ExamCountdownBadge
              initialSeconds={(examDurationMinutes || 30) * 60}
              paused={sessionPaused || Boolean(currentActivityState?.lastEvaluation)}
              resetKey={`${selectedDay}:${activeActivity.id}`}
            />
            <StatusLabel tone={currentActivityState?.status === 'passed' ? 'success' : 'accent'}>
              {currentActivityState?.score !== null && currentActivityState?.score !== undefined
                ? `Última nota: ${currentActivityState.score}/100`
                : 'En examen'}
            </StatusLabel>
          </div>
        </div>

        {localError && (
          <div className="rl-tone-danger rounded-lg border px-3 py-2 text-xs">{localError}</div>
        )}

        {activeActivity.kind === 'quiz' &&
          activeActivity.quizQuestions &&
          (() => {
            const questions = activeActivity.quizQuestions;
            const safeIdx = Math.min(examQuestionIdx, Math.max(0, questions.length - 1));
            const q = questions[safeIdx]!;
            let answeredCount = 0;
            for (let i = 0; i < questions.length; i += 1) {
              if (quizAnswers[questions[i]!.id]) answeredCount += 1;
            }
            return (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs rl-text-secondary">
                      {examViewMode === 'slide'
                        ? `Pregunta ${safeIdx + 1} de ${questions.length}`
                        : `Todas las preguntas (${questions.length})`}{' '}
                      · {answeredCount}/{questions.length} respondidas
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <AssessmentModeToggle
                      mode={examViewMode}
                      onChangeMode={setExamViewMode}
                      compact
                    />
                    {examViewMode === 'slide' && (
                      <div className="flex flex-wrap gap-1.5">
                        {questions.map((item, idx) => {
                          const answered = Boolean(quizAnswers[item.id]);
                          const current = idx === safeIdx;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => onSetExamQuestionIdx(idx)}
                              className={`h-8 w-8 rounded-lg border font-mono text-xs font-semibold ${
                                current
                                  ? 'rl-pill-btn-active'
                                  : answered
                                    ? 'rl-tone-success'
                                    : 'rl-pill-btn rl-text-primary'
                              }`}
                              aria-label={`Ir a pregunta ${idx + 1}`}
                            >
                              {idx + 1}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {examViewMode === 'slide' ? (
                  <div className="rl-surface-elevated rounded-xl p-5 space-y-3">
                    <div className="text-sm font-semibold rl-text-primary leading-relaxed">
                      {safeIdx + 1}. {q.prompt}
                    </div>
                    <div className="space-y-2">
                      {q.options.map((opt) => {
                        const selected = quizAnswers[q.id] === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => onSelectQuizOption(q.id, opt.id)}
                            className={`w-full rounded-lg border px-4 py-2.5 text-left text-xs rl-text-primary transition-colors ${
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
                  </div>
                ) : (
                  <div className="space-y-4">
                    {questions.map((item, idx) => (
                      <div key={item.id} className="rl-surface-elevated rounded-xl p-4 space-y-2.5">
                        <div className="text-sm font-semibold rl-text-primary leading-relaxed">
                          {idx + 1}. {item.prompt}
                        </div>
                        <div className="space-y-2">
                          {item.options.map((opt) => {
                            const selected = quizAnswers[item.id] === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => onSelectQuizOption(item.id, opt.id)}
                                className={`w-full rounded-lg border px-4 py-2 text-left text-xs rl-text-primary transition-colors ${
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
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {examViewMode === 'slide' && (
                      <>
                        <AcademyButton
                          variant="secondary"
                          size="sm"
                          disabled={safeIdx === 0}
                          onClick={() => onSetExamQuestionIdx((i) => Math.max(0, i - 1))}
                        >
                          ← Anterior
                        </AcademyButton>
                        <AcademyButton
                          variant="secondary"
                          size="sm"
                          disabled={safeIdx >= questions.length - 1}
                          onClick={() =>
                            onSetExamQuestionIdx((i) => Math.min(questions.length - 1, i + 1))
                          }
                        >
                          Siguiente →
                        </AcademyButton>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <AcademyButton variant="primary" size="md" onClick={onSubmitQuiz}>
                      Enviar Examen Formal
                    </AcademyButton>
                    {currentActivityState?.lastEvaluation && (
                      <AcademyButton
                        variant="secondary"
                        size="sm"
                        onClick={() => onSwitchStage('review')}
                      >
                        Ver Revisión (Etapa D) →
                      </AcademyButton>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

        {(activeActivity.kind === 'written' ||
          activeActivity.kind === 'state-decision' ||
          activeActivity.kind === 'architecture') && (
          <div className="space-y-4">
            <p className="text-xs rl-text-primary leading-relaxed">{activeActivity.prompt}</p>
            <textarea
              value={writtenAnswer}
              onChange={(e) => onSetWrittenAnswer(e.target.value)}
              rows={10}
              placeholder={
                activeActivity.writtenPlaceholder || 'Redacta tu respuesta de examen...'
              }
              className="rl-input w-full rounded-xl p-3.5 text-xs"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-xs rl-text-secondary">{wordCount} palabras</span>
              <div className="flex items-center gap-2">
                <AcademyButton variant="primary" size="md" onClick={onSubmitWritten}>
                  Enviar Examen Formal
                </AcademyButton>
                {currentActivityState?.lastEvaluation && (
                  <AcademyButton
                    variant="secondary"
                    size="sm"
                    onClick={() => onSwitchStage('review')}
                  >
                    Ver Revisión (Etapa D) →
                  </AcademyButton>
                )}
              </div>
            </div>
          </div>
        )}

        {activeActivity.kind === 'coding' && (
          <div className="space-y-3">
            <p className="text-xs rl-text-primary leading-relaxed">{activeActivity.prompt}</p>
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
            <textarea
              aria-label={`Editor examen ${activeCodeFile}`}
              value={codeFiles[activeCodeFile] || ''}
              onChange={(e) => onUpdateCodeFile(activeCodeFile, e.target.value)}
              rows={12}
              spellCheck={false}
              className="rl-code-surface w-full rounded-xl p-3 font-mono text-xs focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <AcademyButton
                variant="primary"
                size="md"
                disabled={runningSandbox}
                onClick={onRunCoding}
              >
                {runningSandbox ? 'Evaluando...' : 'Enviar y Ejecutar Examen'}
              </AcademyButton>
              {currentActivityState?.lastEvaluation && (
                <AcademyButton
                  variant="secondary"
                  size="sm"
                  onClick={() => onSwitchStage('review')}
                >
                  Ver Revisión (Etapa D) →
                </AcademyButton>
              )}
            </div>
            <div
              ref={sandboxHostRef}
              className="fixed -left-[9999px] -top-[9999px] w-1 h-1 opacity-0 pointer-events-none"
              aria-hidden="true"
            />
          </div>
        )}

        <EvaluationResultBox activityState={currentActivityState} />
      </AcademyCard>
    );
  }
);
BootcampExamStage.displayName = 'BootcampExamStage';
