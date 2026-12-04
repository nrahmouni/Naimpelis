import React, { memo, useMemo } from 'react';
import type { BootcampActivityRecord } from '../../../../shared/reactLabMerge';
import { AcademyButton, AcademyCard, ProgressBar, StatusLabel } from '../../components/ui';
import type {
  BootcampActivitySpec,
  BootcampTopicLesson,
} from '../../data/bootcampCurriculum';
import { EvaluationResultBox, type BootcampStageId } from './bootcampShared';

interface BootcampTheoryStageProps {
  selectedDay: 1 | 2 | 3 | 4 | 5 | 6;
  allLessons: BootcampTopicLesson[];
  lessonIndex: number;
  readLessonIds: Record<string, boolean>;
  topicFilter: string;
  showAllTopicsDrawer: boolean;
  showTheoryCheckpoint: boolean;
  theoryActivities: BootcampActivitySpec[];
  activeActivity: BootcampActivitySpec;
  currentActivityState: BootcampActivityRecord | undefined;
  quizAnswers: Record<string, string>;
  writtenAnswer: string;
  localError: string | null;
  onSetLessonIndex: React.Dispatch<React.SetStateAction<number>>;
  onSetTopicFilter: (val: string) => void;
  onToggleTopicsDrawer: () => void;
  onSetShowTopicsDrawer: (open: boolean) => void;
  onToggleTheoryCheckpoint: () => void;
  onSetShowTheoryCheckpoint: (open: boolean) => void;
  onSelectQuizOption: (questionId: string, optionId: string) => void;
  onSetWrittenAnswer: (val: string) => void;
  onSubmitQuiz: (goToReviewOnExam: boolean) => void;
  onSubmitWritten: () => void;
  onSwitchStage: (stage: BootcampStageId) => void;
}

export const BootcampTheoryStage: React.FC<BootcampTheoryStageProps> = memo(
  ({
    selectedDay,
    allLessons,
    lessonIndex,
    readLessonIds,
    topicFilter,
    showAllTopicsDrawer,
    showTheoryCheckpoint,
    theoryActivities,
    activeActivity,
    currentActivityState,
    quizAnswers,
    writtenAnswer,
    localError,
    onSetLessonIndex,
    onSetTopicFilter,
    onToggleTopicsDrawer,
    onSetShowTopicsDrawer,
    onToggleTheoryCheckpoint,
    onSetShowTheoryCheckpoint,
    onSelectQuizOption,
    onSetWrittenAnswer,
    onSubmitQuiz,
    onSubmitWritten,
    onSwitchStage,
  }) => {
    const lessonIndexById = useMemo(() => {
      const map = new Map<string, number>();
      for (let i = 0; i < allLessons.length; i += 1) {
        map.set(allLessons[i]!.id, i);
      }
      return map;
    }, [allLessons]);

    const filteredLessons = useMemo(() => {
      if (!topicFilter.trim()) return allLessons;
      const q = topicFilter.toLowerCase();
      return allLessons.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.summary.toLowerCase().includes(q) ||
          String(t.number || '').includes(q)
      );
    }, [allLessons, topicFilter]);

    const lessonsReadCount = useMemo(() => {
      let count = 0;
      for (let i = 0; i < allLessons.length; i += 1) {
        if (readLessonIds[allLessons[i]!.id]) count += 1;
      }
      return count;
    }, [allLessons, readLessonIds]);

    const currentLesson = allLessons[Math.min(lessonIndex, Math.max(0, allLessons.length - 1))];
    const lessonReadingPct =
      allLessons.length > 0 ? Math.round((lessonsReadCount / allLessons.length) * 100) : 100;

    return (
      <div className="space-y-5">
        <AcademyCard className="p-5 md:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium rl-text-secondary">
                Etapa A · Lección {lessonIndex + 1} de {allLessons.length} · {lessonsReadCount}/
                {allLessons.length} leídas
              </div>
              <h3 className="mt-0.5 text-base font-bold rl-text-primary">
                {currentLesson?.number
                  ? `#${String(currentLesson.number).padStart(2, '0')} `
                  : ''}
                {currentLesson?.title}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <AcademyButton variant="secondary" size="sm" onClick={onToggleTopicsDrawer}>
                {showAllTopicsDrawer
                  ? 'Cerrar índice de temas'
                  : `Índice (${allLessons.length} temas)`}
              </AcademyButton>
              {theoryActivities.length > 0 && (
                <AcademyButton
                  variant={showTheoryCheckpoint ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={onToggleTheoryCheckpoint}
                >
                  {showTheoryCheckpoint ? 'Volver a la lectura' : 'Evaluar comprensión teórica'}
                </AcademyButton>
              )}
            </div>
          </div>

          <ProgressBar value={lessonReadingPct} heightClass="h-1.5" />

          {showAllTopicsDrawer && (
            <div className="rl-surface-elevated rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold rl-text-primary">
                  Explorar índice de lecciones del Día {selectedDay}
                </span>
                <input
                  type="search"
                  value={topicFilter}
                  onChange={(e) => onSetTopicFilter(e.target.value)}
                  placeholder="Filtrar por título o concepto..."
                  className="rl-input rounded-lg px-3 py-1.5 text-xs w-full sm:w-64"
                />
              </div>
              <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                {filteredLessons.map((lesson) => {
                  const realIdx = lessonIndexById.get(lesson.id) ?? -1;
                  const selected = realIdx === lessonIndex;
                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      onClick={() => {
                        if (realIdx >= 0) onSetLessonIndex(realIdx);
                        onSetShowTopicsDrawer(false);
                        onSetShowTheoryCheckpoint(false);
                      }}
                      className={`rounded-lg border p-2.5 text-left text-xs transition-colors ${
                        selected ? 'rl-tab-btn-active' : 'rl-interactive-tile bg-transparent'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium rl-text-primary truncate">
                          {lesson.number ? `#${lesson.number} ` : ''}
                          {lesson.title}
                        </span>
                        <span className="text-[11px] rl-text-secondary">
                          {readLessonIds[lesson.id] ? 'Leída' : ''}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!showTheoryCheckpoint && currentLesson && (
            <div className="space-y-5">
              <p className="text-sm leading-relaxed rl-text-primary">{currentLesson.summary}</p>

              {currentLesson.codeExample && (
                <pre className="rl-code-surface overflow-x-auto rounded-xl p-4 font-mono text-xs leading-relaxed">
                  {currentLesson.codeExample}
                </pre>
              )}

              <div className="rl-surface-elevated rounded-xl p-4 space-y-2">
                <div className="text-xs font-semibold rl-text-primary">
                  Puntos clave para entrevista técnica
                </div>
                <ul className="space-y-1.5 text-xs rl-text-secondary">
                  {currentLesson.keyTakeaways.map((tip, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span style={{ color: 'var(--rl-success-text)' }}>✓</span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rl-border-t flex flex-wrap items-center justify-between gap-3 pt-4">
                <AcademyButton
                  variant="secondary"
                  size="sm"
                  disabled={lessonIndex === 0}
                  onClick={() => onSetLessonIndex((i) => Math.max(0, i - 1))}
                >
                  ← Lección anterior
                </AcademyButton>

                <div className="flex flex-wrap items-center gap-2">
                  {lessonIndex < allLessons.length - 1 ? (
                    <AcademyButton
                      variant="primary"
                      size="md"
                      onClick={() =>
                        onSetLessonIndex((i) => Math.min(allLessons.length - 1, i + 1))
                      }
                    >
                      Siguiente lección →
                    </AcademyButton>
                  ) : theoryActivities.length > 0 ? (
                    <AcademyButton
                      variant="primary"
                      size="md"
                      onClick={() => onSetShowTheoryCheckpoint(true)}
                    >
                      Completar verificación teórica →
                    </AcademyButton>
                  ) : (
                    <AcademyButton
                      variant="primary"
                      size="md"
                      onClick={() => onSwitchStage('practice')}
                    >
                      Continuar a Etapa B · Práctica →
                    </AcademyButton>
                  )}
                </div>
              </div>
            </div>
          )}

          {showTheoryCheckpoint && activeActivity.phase === 'theory' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium" style={{ color: 'var(--rl-accent-text)' }}>
                    Verificación de conocimiento teórico · {activeActivity.estimatedMinutes} min
                  </div>
                  <h4 className="text-sm font-bold rl-text-primary">{activeActivity.title}</h4>
                </div>
                <StatusLabel tone={currentActivityState?.status === 'passed' ? 'success' : 'neutral'}>
                  {currentActivityState?.score !== null && currentActivityState?.score !== undefined
                    ? `Mejor nota: ${currentActivityState.score}/100`
                    : 'Pendiente'}
                </StatusLabel>
              </div>

              <p className="text-xs rl-text-secondary">{activeActivity.prompt}</p>

              {localError && (
                <div className="rl-tone-danger rounded-lg border px-3 py-2 text-xs">
                  {localError}
                </div>
              )}

              {activeActivity.kind === 'quiz' && activeActivity.quizQuestions && (
                <div className="space-y-3">
                  {activeActivity.quizQuestions.map((q, qIdx) => (
                    <div key={q.id} className="rl-surface-elevated rounded-xl p-4 space-y-2.5">
                      <div className="text-xs font-semibold rl-text-primary">
                        {qIdx + 1}. {q.prompt}
                      </div>
                      <div className="space-y-1.5">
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
                    </div>
                  ))}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <AcademyButton
                      variant="primary"
                      size="md"
                      onClick={() => onSubmitQuiz(false)}
                    >
                      Evaluar verificación teórica
                    </AcademyButton>
                    <AcademyButton
                      variant="secondary"
                      size="sm"
                      onClick={() => onSwitchStage('practice')}
                    >
                      Ir a Etapa B · Práctica →
                    </AcademyButton>
                  </div>
                </div>
              )}

              {(activeActivity.kind === 'written' ||
                activeActivity.kind === 'state-decision' ||
                activeActivity.kind === 'architecture') && (
                <div className="space-y-3">
                  <textarea
                    value={writtenAnswer}
                    onChange={(e) => onSetWrittenAnswer(e.target.value)}
                    rows={7}
                    placeholder={
                      activeActivity.writtenPlaceholder || 'Redacta tu justificación técnica...'
                    }
                    className="rl-input w-full rounded-xl p-3 text-xs"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <AcademyButton variant="primary" size="md" onClick={onSubmitWritten}>
                      Evaluar respuesta
                    </AcademyButton>
                    <AcademyButton
                      variant="secondary"
                      size="sm"
                      onClick={() => onSwitchStage('practice')}
                    >
                      Ir a Etapa B · Práctica →
                    </AcademyButton>
                  </div>
                </div>
              )}

              <EvaluationResultBox activityState={currentActivityState} />
            </div>
          )}
        </AcademyCard>
      </div>
    );
  }
);
BootcampTheoryStage.displayName = 'BootcampTheoryStage';
