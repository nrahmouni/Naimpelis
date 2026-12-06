import React, { memo, useMemo, useState } from 'react';
import type { BootcampActivityRecord } from '../../../../shared/reactLabMerge';
import { CodeViewer } from '../../components/CodeViewer';
import { FloatingYouTubeHelper } from '../../components/FloatingYouTubeHelper';
import { AcademyButton, AcademyCard, ProgressBar, StatusLabel } from '../../components/ui';
import { ANGULAR_REACT_6_DAYS_CURRICULUM } from '../../data/angularBridgeCurriculum';
import type {
  BootcampActivitySpec,
  BootcampTopicLesson,
} from '../../data/bootcampCurriculum';
import { AngularReactBridge } from './AngularReactBridge';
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
  onSubmitQuiz: () => void;
  onSubmitWritten: () => void;
  onSwitchStage: (stage: BootcampStageId) => void;
}

const DAY_MENTAL_SVG_NODES: Record<
  number,
  { title: string; angularBoxes: [string, string, string]; reactBoxes: [string, string, string] }
> = {
  1: {
    title: 'Render Loop: Zone / Signal Graph vs React Re-Execution + Fiber Diffing',
    angularBoxes: ['signal() Update', 'Graph Notification', 'Targeted DOM Patch'],
    reactBoxes: ['setState(next)', 'Re-Run Function -> VDOM', 'Fiber Diff -> Commit'],
  },
  2: {
    title: 'Reactividad y Efectos: computed() & RxJS switchMap vs Render Sync & AbortController',
    angularBoxes: ['computed() / effect()', 'RxJS switchMap', 'Automatic Unsubscribe'],
    reactBoxes: ['useMemo / Const in Render', 'useEffect(..., [deps])', 'return () => abort()'],
  },
  3: {
    title: 'Formularios y Control: [(ngModel)] & @Output vs Controlled Props & Compound Trees',
    angularBoxes: ['Two-Way [(ngModel)]', '@Input / @Output', 'Reactive FormGroup'],
    reactBoxes: ['value + onChange', 'Props + Callbacks', 'Shared Context Children'],
  },
  4: {
    title: 'Estado Global sin DI: @Injectable Service vs Context / Reducer / External Store',
    angularBoxes: ['@Injectable(root)', 'inject(Service)', 'BehaviorSubject / Store'],
    reactBoxes: ['<Provider value>', 'useReducer Dispatch', 'useSyncExternalStore'],
  },
  5: {
    title: 'Rendimiento: OnPush + TrackBy vs State Colocation + React.memo + Virtualization',
    angularBoxes: ['ChangeDetection.OnPush', 'trackBy Function', 'CDK Virtual Scroll'],
    reactBoxes: ['State Colocation', 'React.memo + useCallback', 'Windowed Slice Math'],
  },
  6: {
    title: 'Arquitectura y TDD: TestBed Implementation Tests vs Custom Hooks & User-Centric RTL',
    angularBoxes: ['Injectable Services', 'TestBed Component Spy', 'Zone Async FakeTimer'],
    reactBoxes: ['Composable useHooks', 'RTL getByRole / Actions', 'User Behavior Assertions'],
  },
};

const DayMentalModelSvg: React.FC<{ day: number }> = memo(({ day }) => {
  const spec = DAY_MENTAL_SVG_NODES[day] || DAY_MENTAL_SVG_NODES[1]!;
  return (
    <div className="rl-surface-elevated rounded-xl p-3.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold rl-text-primary">
          Diagrama Visual de Modelo Mental · Día {day}
        </span>
        <span className="font-mono text-[10px] rl-text-secondary">{spec.title}</span>
      </div>
      <svg
        viewBox="0 0 760 132"
        className="w-full h-auto"
        role="img"
        aria-label={`Diagrama arquitectónico Día ${day}: ${spec.title}`}
      >
        <text x="16" y="20" fill="var(--rl-danger-text)" fontSize="11" fontWeight="700" fontFamily="monospace">
          ANGULAR MODEL
        </text>
        {spec.angularBoxes.map((label, idx) => {
          const x = 16 + idx * 252;
          return (
            <g key={`ng-${idx}`}>
              <rect
                x={x}
                y="28"
                width="216"
                height="32"
                rx="8"
                fill="var(--rl-danger-soft)"
                stroke="var(--rl-danger)"
                strokeWidth="1.2"
              />
              <text
                x={x + 108}
                y="48"
                textAnchor="middle"
                fill="var(--rl-text-primary)"
                fontSize="11"
                fontFamily="monospace"
              >
                {label}
              </text>
              {idx < 2 && (
                <text
                  x={x + 234}
                  y="48"
                  textAnchor="middle"
                  fill="var(--rl-text-secondary)"
                  fontSize="13"
                >
                  ➔
                </text>
              )}
            </g>
          );
        })}

        <text x="16" y="84" fill="var(--rl-accent-text)" fontSize="11" fontWeight="700" fontFamily="monospace">
          REACT 19 MODEL
        </text>
        {spec.reactBoxes.map((label, idx) => {
          const x = 16 + idx * 252;
          return (
            <g key={`re-${idx}`}>
              <rect
                x={x}
                y="92"
                width="216"
                height="32"
                rx="8"
                fill="var(--rl-accent-soft)"
                stroke="var(--rl-accent)"
                strokeWidth="1.2"
              />
              <text
                x={x + 108}
                y="112"
                textAnchor="middle"
                fill="var(--rl-text-primary)"
                fontSize="11"
                fontFamily="monospace"
              >
                {label}
              </text>
              {idx < 2 && (
                <text
                  x={x + 234}
                  y="112"
                  textAnchor="middle"
                  fill="var(--rl-text-secondary)"
                  fontSize="13"
                >
                  ➔
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
});
DayMentalModelSvg.displayName = 'DayMentalModelSvg';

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
    onSetShowTheoryCheckpoint,
    onSelectQuizOption,
    onSetWrittenAnswer,
    onSubmitQuiz,
    onSubmitWritten,
    onSwitchStage,
  }) => {
    const [theorySubMode, setTheorySubMode] = useState<'lesson' | 'bridge'>('lesson');

    const dayBridge = useMemo(
      () =>
        ANGULAR_REACT_6_DAYS_CURRICULUM.find((d) => d.day === selectedDay) ||
        ANGULAR_REACT_6_DAYS_CURRICULUM[0]!,
      [selectedDay]
    );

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
    const matchedPitfall =
      dayBridge.pitfalls.length > 0
        ? dayBridge.pitfalls[lessonIndex % dayBridge.pitfalls.length]
        : undefined;
    const matchedMapping =
      dayBridge.conceptMappings.length > 0
        ? dayBridge.conceptMappings[lessonIndex % dayBridge.conceptMappings.length]
        : undefined;

    const activePane: 'lesson' | 'bridge' | 'checkpoint' = showTheoryCheckpoint
      ? 'checkpoint'
      : theorySubMode;

    return (
      <div className="space-y-4">
        {/* Focused Stage A Header & Exclusive Sub-View Switch */}
        <AcademyCard className="p-5 md:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-medium rl-text-secondary">
                Lección {lessonIndex + 1} de {allLessons.length} · {lessonsReadCount}/
                {allLessons.length} leídas · {dayBridge.blockTimes.theory} min
              </div>
              <h2 className="mt-0.5 text-lg font-bold rl-text-primary leading-snug">
                {currentLesson?.number
                  ? `#${String(currentLesson.number).padStart(2, '0')} `
                  : ''}
                {currentLesson?.title}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <FloatingYouTubeHelper day={selectedDay} topicKeyword={currentLesson?.title} />
              <AcademyButton variant="secondary" size="sm" onClick={onToggleTopicsDrawer}>
                {showAllTopicsDrawer ? 'Cerrar índice' : `Índice (${allLessons.length})`}
              </AcademyButton>
            </div>
          </div>

          {/* Clean Exclusive Segmented Bar (Separates Lesson vs Angular Bridge vs Checkpoint) */}
          <div className="rl-border-b flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-3">
            <button
              type="button"
              onClick={() => {
                setTheorySubMode('lesson');
                onSetShowTheoryCheckpoint(false);
              }}
              className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activePane === 'lesson' ? 'rl-tab-btn-active' : 'rl-tab-btn'
              }`}
            >
              Lectura y Diagrama
            </button>
            <button
              type="button"
              onClick={() => {
                setTheorySubMode('bridge');
                onSetShowTheoryCheckpoint(false);
              }}
              className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activePane === 'bridge' ? 'rl-tab-btn-active' : 'rl-tab-btn'
              }`}
            >
              Puente Angular ➔ React
            </button>
            {theoryActivities.length > 0 && (
              <button
                type="button"
                onClick={() => onSetShowTheoryCheckpoint(true)}
                className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  activePane === 'checkpoint' ? 'rl-tab-btn-active' : 'rl-tab-btn'
                }`}
              >
                Evaluar Comprensión
              </button>
            )}
          </div>

          <ProgressBar value={lessonReadingPct} heightClass="h-1.5" />

          {showAllTopicsDrawer && (
            <div className="rl-surface-elevated rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold rl-text-primary">
                  Índice de lecciones del Día {selectedDay}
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
                        setTheorySubMode('lesson');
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
                        <span className="text-[11px] rl-text-secondary shrink-0">
                          {readLessonIds[lesson.id] ? 'Leída' : ''}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activePane === 'lesson' && currentLesson && (
            <div className="space-y-6">
              {/* Bloque 1: Encabezado de Objetivo */}
              <div className="rl-surface-elevated rounded-xl p-4 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono rl-text-secondary">
                  <span className="font-semibold" style={{ color: 'var(--rl-accent-text)' }}>
                    1. Objetivo de la lección
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{dayBridge.blockTimes.theory} min lectura</span>
                  {matchedMapping && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {matchedMapping.angularConcept} → {matchedMapping.reactConcept}
                      </span>
                    </>
                  )}
                </div>
                <p className="text-xs leading-relaxed rl-text-primary">
                  Comprender y aplicar <strong>{currentLesson.title}</strong> evitando los vicios imperativos de Angular y dominando su patrón idiomático en React 19.
                </p>
              </div>

              {/* Bloque 2: Modelo Mental Contrapuesto */}
              <div className="space-y-3">
                <div className="text-xs font-semibold rl-text-primary">
                  2. Modelo Mental Contrapuesto
                </div>
                <DayMentalModelSvg day={selectedDay} />
                <div className="max-w-3xl text-sm leading-relaxed rl-text-primary whitespace-pre-line">
                  {currentLesson.summary}
                </div>
              </div>

              {/* Bloque 3: Caso Real y Antipatró Frecuente */}
              {(matchedPitfall || matchedMapping) && (
                <div className="rl-tone-warning rounded-xl border p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold">
                      3. Antipatró frecuente
                      {matchedMapping ? ` · ${matchedMapping.angularConcept}` : ''}
                    </span>
                    <span className="font-mono text-[11px]">Causa y corrección</span>
                  </div>
                  {matchedPitfall && (
                    <p className="text-xs leading-relaxed rl-text-primary">{matchedPitfall}</p>
                  )}
                  {matchedMapping && (
                    <p className="text-xs leading-relaxed rl-text-secondary">
                      <strong>Trampa habitual:</strong> {matchedMapping.pitfall}{' '}
                      <strong>Regla idiomática:</strong> {matchedMapping.ruleOfThumb}
                    </p>
                  )}
                </div>
              )}

              {/* Bloque 4: Patrón Idiomático Limpio y Regla de Oro */}
              <div className="space-y-4">
                <div className="text-xs font-semibold rl-text-primary">
                  4. Patrón Idiomático Limpio y Reglas de Oro
                </div>
                {currentLesson.codeExample && (
                  <CodeViewer
                    code={currentLesson.codeExample}
                    language="tsx"
                    title="Patrón de Referencia React 19"
                    badge="TSX"
                    maxHeight="max-h-[440px]"
                  />
                )}

                <div className="rl-surface-elevated rounded-xl p-4 space-y-2">
                  <div className="text-xs font-semibold rl-text-primary">
                    Reglas de oro para entrevista técnica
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
              </div>

              {/* Bloque 5: Paso a la Acción Inmediato */}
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
                  <AcademyButton
                    variant="secondary"
                    size="sm"
                    onClick={() => onSwitchStage('practice')}
                  >
                    Abrir Reto en Práctica IDE →
                  </AcademyButton>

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
                      Evaluar comprensión teórica →
                    </AcademyButton>
                  ) : (
                    <AcademyButton
                      variant="primary"
                      size="md"
                      onClick={() => onSwitchStage('practice')}
                    >
                      Ir a Etapa B · Práctica IDE →
                    </AcademyButton>
                  )}
                </div>
              </div>
            </div>
          )}

          {activePane === 'bridge' && <AngularReactBridge dayBridge={dayBridge} />}

          {activePane === 'checkpoint' && activeActivity.phase === 'theory' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium" style={{ color: 'var(--rl-accent-text)' }}>
                    Verificación teórica · {activeActivity.estimatedMinutes} min
                  </div>
                  <h3 className="text-base font-bold rl-text-primary">{activeActivity.title}</h3>
                </div>
                <StatusLabel tone={currentActivityState?.status === 'passed' ? 'success' : 'neutral'}>
                  {currentActivityState?.score !== null && currentActivityState?.score !== undefined
                    ? `Mejor nota: ${currentActivityState.score}/100`
                    : 'Pendiente'}
                </StatusLabel>
              </div>

              <p className="text-xs rl-text-secondary leading-relaxed">{activeActivity.prompt}</p>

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
                    <AcademyButton variant="primary" size="md" onClick={onSubmitQuiz}>
                      Evaluar verificación teórica
                    </AcademyButton>
                    <AcademyButton
                      variant="secondary"
                      size="sm"
                      onClick={() => onSwitchStage('practice')}
                    >
                      Pasar a Etapa B · Práctica IDE →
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
                      Pasar a Etapa B · Práctica IDE →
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
