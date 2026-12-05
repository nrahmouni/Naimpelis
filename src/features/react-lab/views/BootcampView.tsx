import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createEmptyBootcampState,
  type BootcampActivityRecord,
  type BootcampSessionRecord,
  type ReactLabPersistedState,
} from '../../../shared/reactLabMerge';
import {
  BOOTCAMP_SESSIONS,
  type BootcampActivitySpec,
  type BootcampSessionSpec,
  type BootcampTopicLesson,
} from '../reactLabCoreBundle';
import {
  buildBootcampFinalReport,
  computeBootcampSessionScores,
  evaluateCodeExecutionOutcome,
  evaluateFormalQuiz,
  evaluateWrittenRubric,
} from '../engine/evaluationEngine';
import { computeBootcampDayStages } from '../engine/guidanceEngine';
import { stripBootcampSessionPrefix } from '../engine/navigationModel';
import type { LabExecutionController } from '../engine/sandboxRunner';
import type { CompilerDiagnostic, ConsoleLogEntry, TestCaseResult } from '../types';
import { withLearningActivity, withStudyTimeAdded } from '../hooks/useReactLabSync';
type BootcampStageId = 'theory' | 'practice' | 'exam' | 'review';

const BootcampOverview: React.FC<Record<string, unknown>> = ({ onSelectDay }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
    {BOOTCAMP_SESSIONS.map((s) => (
      <button
        key={s.day}
        type="button"
        onClick={() => typeof onSelectDay === 'function' && (onSelectDay as (d: 1 | 2 | 3 | 4 | 5 | 6) => void)(s.day)}
        className="rl-card rounded-xl p-4 text-left hover:border-cyan-400/50 transition-colors cursor-pointer space-y-1.5"
      >
        <p className="font-mono text-[11px] text-cyan-300">DÍA {s.day}</p>
        <h3 className="text-sm font-bold text-white">{s.title}</h3>
        <p className="text-xs text-zinc-400 line-clamp-2">{s.objective}</p>
      </button>
    ))}
  </div>
);

const BootcampSessionHeader: React.FC<Record<string, unknown>> = ({ sessionSpec, onBackOverview }) => {
  const spec = sessionSpec as BootcampSessionSpec | undefined;
  return (
    <div className="rl-card rounded-xl p-4 flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="font-mono text-[11px] text-cyan-300">BOOTCAMP · DÍA {spec?.day ?? 1}</p>
        <h2 className="text-base font-bold text-white">{spec?.title || 'Sesión Bootcamp'}</h2>
      </div>
      {typeof onBackOverview === 'function' && (
        <button
          type="button"
          onClick={() => (onBackOverview as () => void)()}
          className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs text-zinc-200 cursor-pointer"
        >
          Ver todos los días
        </button>
      )}
    </div>
  );
};

const BootcampTheoryStage: React.FC<Record<string, unknown>> = ({ allLessons, lessonIndex, onSetLessonIndex, onSwitchStage }) => {
  const lessons = (Array.isArray(allLessons) ? allLessons : []) as BootcampTopicLesson[];
  const idx = typeof lessonIndex === 'number' ? lessonIndex : 0;
  const lesson = lessons[idx] || lessons[0];
  return (
    <div className="rl-card rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold text-white">{lesson?.title || 'Lección teórica'}</h3>
        <span className="font-mono text-xs text-zinc-400">{idx + 1}/{Math.max(1, lessons.length)}</span>
      </div>
      <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap">
        {lesson?.summary || 'Revisa los fundamentos clave antes de pasar al laboratorio práctico.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {typeof onSetLessonIndex === 'function' && idx > 0 && (
          <button type="button" onClick={() => (onSetLessonIndex as (n: number) => void)(idx - 1)} className="h-8 px-3 rounded-lg bg-white/[0.06] text-xs text-zinc-200 cursor-pointer">
            Anterior
          </button>
        )}
        {typeof onSetLessonIndex === 'function' && idx < lessons.length - 1 && (
          <button type="button" onClick={() => (onSetLessonIndex as (n: number) => void)(idx + 1)} className="h-8 px-3 rounded-lg bg-violet-600 text-xs font-semibold text-white cursor-pointer">
            Siguiente lección
          </button>
        )}
        {typeof onSwitchStage === 'function' && (
          <button type="button" onClick={() => (onSwitchStage as (s: BootcampStageId) => void)('practice')} className="h-8 px-3 rounded-lg bg-cyan-500 text-zinc-950 text-xs font-bold cursor-pointer">
            Ir a Práctica
          </button>
        )}
      </div>
    </div>
  );
};

const BootcampPracticeStage: React.FC<Record<string, unknown>> = ({ activeActivity, onRunCoding, onSwitchStage }) => {
  const act = activeActivity as BootcampActivitySpec | undefined;
  return (
    <div className="rl-card rounded-2xl p-5 space-y-3">
      <h3 className="text-base font-bold text-white">{act?.title || 'Práctica guiada'}</h3>
      <p className="text-xs text-zinc-300">{act?.prompt || 'Completa el ejercicio y ejecuta el validador.'}</p>
      <div className="flex gap-2">
        {typeof onRunCoding === 'function' && (
          <button type="button" onClick={() => (onRunCoding as () => void)()} className="h-8 px-3.5 rounded-lg bg-cyan-500 text-zinc-950 text-xs font-bold cursor-pointer">
            Ejecutar Sandbox
          </button>
        )}
        {typeof onSwitchStage === 'function' && (
          <button type="button" onClick={() => (onSwitchStage as (s: BootcampStageId) => void)('exam')} className="h-8 px-3 rounded-lg bg-white/[0.08] text-xs text-white cursor-pointer">
            Pasar a Examen
          </button>
        )}
      </div>
    </div>
  );
};

const BootcampExamStage: React.FC<Record<string, unknown>> = ({ activeActivity, onSwitchStage }) => {
  const act = activeActivity as BootcampActivitySpec | undefined;
  return (
    <div className="rl-card rounded-2xl p-5 space-y-3">
      <h3 className="text-base font-bold text-white">{act?.title || 'Evaluación de sesión'}</h3>
      <p className="text-xs text-zinc-300">{act?.prompt || 'Responde las preguntas de cierre del módulo.'}</p>
      {typeof onSwitchStage === 'function' && (
        <button type="button" onClick={() => (onSwitchStage as (s: BootcampStageId) => void)('review')} className="h-8 px-3.5 rounded-lg bg-violet-600 text-xs font-semibold text-white cursor-pointer">
          Ir a Revisión
        </button>
      )}
    </div>
  );
};

const BootcampReviewStage: React.FC<Record<string, unknown>> = ({ onAdvanceNextDay, onGenerateFinalReport }) => (
  <div className="rl-card rounded-2xl p-5 space-y-3">
    <h3 className="text-base font-bold text-white">Revisión y Cierre</h3>
    <div className="flex gap-2">
      {typeof onAdvanceNextDay === 'function' && (
        <button type="button" onClick={() => (onAdvanceNextDay as () => void)()} className="h-8 px-3.5 rounded-lg bg-cyan-500 text-zinc-950 text-xs font-bold cursor-pointer">
          Avanzar al siguiente día
        </button>
      )}
      {typeof onGenerateFinalReport === 'function' && (
        <button type="button" onClick={() => (onGenerateFinalReport as () => void)()} className="h-8 px-3.5 rounded-lg bg-white/[0.08] text-xs text-white cursor-pointer">
          Generar informe
        </button>
      )}
    </div>
  </div>
);

const BootcampReportView: React.FC<Record<string, unknown>> = ({ onGenerateFinalReport }) => (
  <div className="rl-card rounded-2xl p-5 space-y-3">
    <h3 className="text-base font-bold text-white">Informe del Bootcamp</h3>
    {typeof onGenerateFinalReport === 'function' && (
      <button type="button" onClick={() => (onGenerateFinalReport as () => void)()} className="h-8 px-3.5 rounded-lg bg-violet-600 text-xs font-semibold text-white cursor-pointer">
        Actualizar informe
      </button>
    )}
  </div>
);

export interface BootcampViewRouteProps {
  routeMode?: 'overview' | 'session' | 'report';
  routeDay?: 1 | 2 | 3 | 4 | 5 | 6;
  routeStage?: BootcampStageId;
  onRouteChange?: (next: {
    mode: 'overview' | 'session' | 'report';
    day?: 1 | 2 | 3 | 4 | 5 | 6;
    stage?: BootcampStageId;
  }) => void;
}

interface BootcampViewProps extends BootcampViewRouteProps {
  labState: ReactLabPersistedState;
  updateLabState: (
    updater: (prev: ReactLabPersistedState) => ReactLabPersistedState,
    opts?: { syncCloud?: boolean; immediate?: boolean }
  ) => void;
  executionController: LabExecutionController | null;
}

export const BootcampView: React.FC<BootcampViewProps> = memo(
  ({
    labState,
    updateLabState,
    executionController,
    routeMode,
    routeDay,
    routeStage,
    onRouteChange,
  }) => {
    const bootcamp = labState.bootcamp || createEmptyBootcampState();
    const [viewMode, setViewMode] = useState<'overview' | 'session' | 'report'>(() =>
      routeMode || (bootcamp.enrolled ? 'session' : 'overview')
    );
    const [selectedDay, setSelectedDay] = useState<1 | 2 | 3 | 4 | 5 | 6>(
      routeDay || bootcamp.activeSessionDay || 1
    );
    const [activeStage, setActiveStage] = useState<BootcampStageId>(routeStage || 'theory');
    const [syllabusOpen, setSyllabusOpen] = useState<boolean>(true);
    const [mobileSyllabusDrawerOpen, setMobileSyllabusDrawerOpen] = useState<boolean>(false);
    const [showObjectives, setShowObjectives] = useState<boolean>(false);

    // Sync from URL route props when browser Back/Forward or external link changes
    useEffect(() => {
      if (routeMode && routeMode !== viewMode) {
        setViewMode(routeMode);
      }
      if (routeDay && routeDay !== selectedDay) {
        setSelectedDay(routeDay);
        setSelectedActivityId(null);
      }
      if (routeStage && routeStage !== activeStage) {
        setActiveStage(routeStage);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [routeMode, routeDay, routeStage]);

    const pushBootcampRoute = useCallback(
      (
        nextMode: 'overview' | 'session' | 'report',
        nextDay?: 1 | 2 | 3 | 4 | 5 | 6,
        nextStage?: BootcampStageId
      ) => {
        onRouteChange?.({ mode: nextMode, day: nextDay, stage: nextStage });
      },
      [onRouteChange]
    );

    // Stage A (Theory) state
    const [lessonIndex, setLessonIndex] = useState<number>(0);
    const [readLessonIds, setReadLessonIds] = useState<Record<string, boolean>>({});
    const [topicFilter, setTopicFilter] = useState<string>('');
    const [showAllTopicsDrawer, setShowAllTopicsDrawer] = useState<boolean>(false);
    const [showTheoryCheckpoint, setShowTheoryCheckpoint] = useState<boolean>(false);

    // Stage B (Practice) & Stage C (Exam) working state
    const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
    const [hintsShown, setHintsShown] = useState<number>(0);
    const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
    const [writtenAnswer, setWrittenAnswer] = useState<string>('');
    const [codeFiles, setCodeFiles] = useState<Record<string, string>>({});
    const [activeCodeFile, setActiveCodeFile] = useState<string>('App.tsx');
    const [runningSandbox, setRunningSandbox] = useState<boolean>(false);
    const [sandboxResults, setSandboxResults] = useState<
      Record<
        string,
        {
          passed: boolean;
          tests: TestCaseResult[];
          logs: ConsoleLogEntry[];
          diagnostics: CompilerDiagnostic[];
          errorMessage?: string;
        }
      >
    >({});
    const [miniGameCompletedByDay, setMiniGameCompletedByDay] = useState<Record<number, boolean>>({});
    const [resetNonce, setResetNonce] = useState<number>(0);
    const loadedActivityKeyRef = useRef<string | null>(null);
    const [localError, setLocalError] = useState<string | null>(null);
    const [examQuestionIdx, setExamQuestionIdx] = useState<number>(0);

    const sandboxHostRef = useRef<HTMLDivElement | null>(null);

    const sessionSpec: BootcampSessionSpec = useMemo(
      () => BOOTCAMP_SESSIONS.find((s) => s.day === selectedDay) || BOOTCAMP_SESSIONS[0]!,
      [selectedDay]
    );

    const sessionRecord: BootcampSessionRecord = useMemo(
      () =>
        bootcamp.sessions?.[String(selectedDay)] || {
          day: selectedDay,
          unlocked: true,
          startedAt: null,
          completedAt: null,
          paused: false,
          timeSpentSec: 0,
          theoryScore: null,
          practiceScore: null,
          examScore: null,
          overallScore: null,
          passed: false,
          currentActivityId: null,
          activities: {},
          updatedAt: 0,
        },
      [bootcamp.sessions, selectedDay]
    );

    const dayStages = useMemo(
      () => computeBootcampDayStages(sessionSpec, sessionRecord),
      [sessionRecord, sessionSpec]
    );

    const allLessons: BootcampTopicLesson[] = useMemo(
      () => [
        ...sessionSpec.topics,
        ...(sessionSpec.stateManagement30Topics || []),
        ...(sessionSpec.softwareArchitecture24Topics || []),
      ],
      [sessionSpec]
    );

    const { theoryActivities, practiceActivities, examActivities } = useMemo(() => {
      const theory: BootcampActivitySpec[] = [];
      const practice: BootcampActivitySpec[] = [];
      const exam: BootcampActivitySpec[] = [];
      for (const act of sessionSpec.activities) {
        if (act.phase === 'theory') theory.push(act);
        else if (act.phase === 'practice') practice.push(act);
        else if (act.phase === 'exam') exam.push(act);
      }
      return { theoryActivities: theory, practiceActivities: practice, examActivities: exam };
    }, [sessionSpec.activities]);

    const activeActivity: BootcampActivitySpec = useMemo(() => {
      if (activeStage === 'theory') {
        return (
          theoryActivities.find((a) => a.id === selectedActivityId) ||
          theoryActivities[0] ||
          sessionSpec.activities[0]!
        );
      }
      if (activeStage === 'exam') {
        return (
          examActivities.find((a) => a.id === selectedActivityId) ||
          examActivities[0] ||
          sessionSpec.activities[0]!
        );
      }
      return (
        practiceActivities.find((a) => a.id === selectedActivityId) ||
        practiceActivities[0] ||
        sessionSpec.activities[0]!
      );
    }, [
      activeStage,
      examActivities,
      practiceActivities,
      selectedActivityId,
      sessionSpec.activities,
      theoryActivities,
    ]);

    const currentLesson = allLessons[Math.min(lessonIndex, Math.max(0, allLessons.length - 1))];

    useEffect(() => {
      setLessonIndex(0);
      setShowAllTopicsDrawer(false);
      setShowTheoryCheckpoint(false);
      setTopicFilter('');
      setExamQuestionIdx(0);
    }, [selectedDay]);

    useEffect(() => {
      if (activeStage === 'theory' && currentLesson && !readLessonIds[currentLesson.id]) {
        setReadLessonIds((prev) => ({ ...prev, [currentLesson.id]: true }));
      }
    }, [activeStage, currentLesson, readLessonIds]);

    useEffect(() => {
      const restoreKey = `${selectedDay}:${activeActivity.id}:${resetNonce}`;
      if (loadedActivityKeyRef.current === restoreKey) {
        return;
      }
      loadedActivityKeyRef.current = restoreKey;

      const saved = sessionRecord.activities?.[activeActivity.id];
      setHintsShown(0);
      setLocalError(null);
      setExamQuestionIdx(0);
      if (activeActivity.kind === 'quiz') {
        const restored: Record<string, string> = {};
        if (saved?.lastSelectedOptions) {
          for (const [k, v] of Object.entries(saved.lastSelectedOptions)) {
            if (typeof v === 'string') restored[k] = v;
          }
        }
        setQuizAnswers(restored);
      } else if (activeActivity.kind === 'coding') {
        const files =
          saved?.lastFiles && Object.keys(saved.lastFiles).length > 0
            ? saved.lastFiles
            : activeActivity.starterFiles || {};
        setCodeFiles(files);
        const first =
          (files['App.tsx'] ? 'App.tsx' : undefined) ||
          Object.keys(files).find((k) => k.startsWith('domain/')) ||
          Object.keys(files)[0] ||
          'App.tsx';
        setActiveCodeFile(first);
      } else {
        setWrittenAnswer(saved?.lastAnswerText || '');
      }
    }, [activeActivity, resetNonce, selectedDay, sessionRecord.activities]);

    // Persist active code drafts automatically so Browser Back never loses user edits
    const draftSignatureRef = useRef<string>('');
    useEffect(() => {
      if (viewMode !== 'session' || activeActivity.kind !== 'coding') return undefined;
      if (Object.keys(codeFiles).length === 0) return undefined;
      const sig = `${selectedDay}:${activeActivity.id}:${JSON.stringify(codeFiles)}`;
      if (sig === draftSignatureRef.current) return undefined;
      draftSignatureRef.current = sig;

      const timer = setTimeout(() => {
        updateLabState(
          (prev) => {
            const curSession = prev.bootcamp.sessions[String(selectedDay)];
            if (!curSession) return prev;
            const prevAct = curSession.activities?.[activeActivity.id] || {
              activityId: activeActivity.id,
              phase: activeActivity.phase,
              status: 'pending' as const,
              score: null,
              attempts: 0,
              timeSpentSec: 0,
              attemptHistory: [],
              updatedAt: Date.now(),
            };
            return {
              ...prev,
              bootcamp: {
                ...prev.bootcamp,
                activeSessionDay: selectedDay,
                sessions: {
                  ...prev.bootcamp.sessions,
                  [String(selectedDay)]: {
                    ...curSession,
                    activities: {
                      ...curSession.activities,
                      [activeActivity.id]: {
                        ...prevAct,
                        lastFiles: { ...codeFiles },
                        updatedAt: Date.now(),
                      },
                    },
                  },
                },
              },
            };
          },
          { syncCloud: false }
        );
      }, 450);
      return () => clearTimeout(timer);
    }, [activeActivity, codeFiles, selectedDay, updateLabState, viewMode]);

    useEffect(() => {
      if (
        viewMode !== 'session' ||
        !sessionRecord.unlocked ||
        sessionRecord.paused
      ) {
        return undefined;
      }
      const timer = setInterval(() => {
        updateLabState(
          (prev) => {
            const cur = prev.bootcamp.sessions[String(selectedDay)];
            if (!cur || !cur.unlocked || cur.paused) return prev;
            const now = Date.now();
            const withTime = withStudyTimeAdded(prev, 10, `bootcamp-day-${selectedDay}`, now);
            return {
              ...withTime,
              bootcamp: {
                ...withTime.bootcamp,
                sessions: {
                  ...withTime.bootcamp.sessions,
                  [String(selectedDay)]: {
                    ...cur,
                    startedAt: cur.startedAt ?? now,
                    timeSpentSec: (cur.timeSpentSec || 0) + 10,
                    updatedAt: now,
                  },
                },
                updatedAt: now,
              },
            };
          },
          { syncCloud: false }
        );
      }, 10_000);
      return () => clearInterval(timer);
    }, [
      selectedDay,
      sessionRecord.paused,
      sessionRecord.unlocked,
      updateLabState,
      viewMode,
    ]);

    const handleEnrollOrRestart = useCallback(
      (newAttempt = false) => {
        const now = Date.now();
        updateLabState(
          (prev) => {
            const base = createEmptyBootcampState(now);
            const enrollmentId = `enr-${now}`;
            const prevEnrollments = (prev.bootcamp?.enrollments || []).map((e) => ({
              ...e,
              active: false,
              updatedAt: now,
            }));
            if (!newAttempt && prev.bootcamp?.enrolled) {
              return {
                ...prev,
                bootcamp: {
                  ...prev.bootcamp,
                  sessions: {
                    ...prev.bootcamp.sessions,
                    '1': { ...prev.bootcamp.sessions['1']!, unlocked: true, updatedAt: now },
                  },
                },
              };
            }
            const sessions = newAttempt
              ? base.sessions
              : { ...base.sessions, ...prev.bootcamp?.sessions };
            (['1', '2', '3', '4', '5', '6'] as const).forEach((d) => {
              if (sessions[d]) {
                sessions[d] = {
                  ...sessions[d],
                  unlocked: true,
                  startedAt: d === '1' ? (sessions[d]?.startedAt ?? now) : sessions[d]?.startedAt,
                  paused: false,
                  updatedAt: now,
                };
              }
            });
            return {
              ...prev,
              bootcamp: {
                enrolled: true,
                activeEnrollmentId: enrollmentId,
                enrollments: [
                  {
                    id: enrollmentId,
                    enrolledAt: now,
                    completedAt: null,
                    active: true,
                    finalScore: null,
                    updatedAt: now,
                  },
                  ...prevEnrollments,
                ].slice(0, 20),
                activeSessionDay: 1,
                sessions,
                finalReports: prev.bootcamp?.finalReports || [],
                updatedAt: now,
              },
            };
          },
          { immediate: true }
        );
        setSelectedDay(1);
        setSelectedActivityId(null);
        setActiveStage('theory');
        setViewMode('session');
        pushBootcampRoute('session', 1, 'theory');
      },
      [pushBootcampRoute, updateLabState]
    );

    const handleOpenDaySession = useCallback(
      (day: 1 | 2 | 3 | 4 | 5 | 6, recommendedStage: BootcampStageId) => {
        setSelectedDay(day);
        setSelectedActivityId(null);
        setActiveStage(recommendedStage);
        setViewMode('session');
        pushBootcampRoute('session', day, recommendedStage);
      },
      [pushBootcampRoute]
    );

    const handleSelectDay = useCallback(
      (day: 1 | 2 | 3 | 4 | 5 | 6) => {
        setSelectedDay(day);
        setSelectedActivityId(null);
        pushBootcampRoute('session', day, activeStage);
      },
      [activeStage, pushBootcampRoute]
    );

    const togglePauseSession = useCallback(() => {
      const now = Date.now();
      updateLabState(
        (prev) => {
          const cur = prev.bootcamp.sessions[String(selectedDay)];
          if (!cur) return prev;
          return {
            ...prev,
            bootcamp: {
              ...prev.bootcamp,
              sessions: {
                ...prev.bootcamp.sessions,
                [String(selectedDay)]: {
                  ...cur,
                  paused: !cur.paused,
                  updatedAt: now,
                },
              },
              updatedAt: now,
            },
          };
        },
        { immediate: true }
      );
    }, [selectedDay, updateLabState]);

    const recordActivityOutcome = useCallback(
      (
        activity: BootcampActivitySpec,
        evaluation: ReturnType<typeof evaluateWrittenRubric>,
        extra: Partial<BootcampActivityRecord>
      ) => {
        const now = Date.now();
        updateLabState(
          (prev) => {
            const curSession: BootcampSessionRecord = prev.bootcamp.sessions[String(selectedDay)] || {
              day: selectedDay,
              unlocked: true,
              startedAt: now,
              completedAt: null,
              paused: false,
              timeSpentSec: 0,
              theoryScore: null,
              practiceScore: null,
              examScore: null,
              overallScore: null,
              passed: false,
              currentActivityId: activity.id,
              activities: {},
              updatedAt: now,
            };
            const prevAct = curSession.activities[activity.id] || {
              activityId: activity.id,
              phase: activity.phase,
              status: 'pending' as const,
              score: null,
              attempts: 0,
              timeSpentSec: 0,
              attemptHistory: [],
              updatedAt: now,
            };

            const bestScore =
              typeof prevAct.score === 'number'
                ? Math.max(prevAct.score, evaluation.score)
                : evaluation.score;
            const nextStatus =
              evaluation.passed || prevAct.status === 'passed'
                ? ('passed' as const)
                : ('needs_review' as const);

            const nextAct: BootcampActivityRecord = {
              ...prevAct,
              ...extra,
              phase: activity.phase,
              status: nextStatus,
              score: bestScore,
              attempts: (prevAct.attempts || 0) + 1,
              lastEvaluation: evaluation,
              attemptHistory: [
                {
                  id: `att-${now}-${Math.random().toString(36).slice(2, 5)}`,
                  timestamp: now,
                  score: evaluation.score,
                  passed: evaluation.passed,
                  feedback: evaluation.explanation,
                },
                ...(prevAct.attemptHistory || []),
              ].slice(0, 12),
              updatedAt: now,
            };

            const updatedSession: BootcampSessionRecord = {
              ...curSession,
              startedAt: curSession.startedAt ?? now,
              currentActivityId: activity.id,
              activities: {
                ...curSession.activities,
                [activity.id]: nextAct,
              },
              updatedAt: now,
            };

            const computed = computeBootcampSessionScores(
              updatedSession,
              theoryActivities.length,
              practiceActivities.length
            );
            updatedSession.theoryScore = computed.theoryScore;
            updatedSession.practiceScore = computed.practiceScore;
            updatedSession.examScore = computed.examScore;
            updatedSession.overallScore = computed.overallScore;
            updatedSession.passed = computed.passed;
            if (computed.passed && !updatedSession.completedAt) {
              updatedSession.completedAt = now;
            }

            const nextSessions: Record<string, BootcampSessionRecord> = {
              ...prev.bootcamp.sessions,
              [String(selectedDay)]: updatedSession,
            };

            if (computed.passed && selectedDay < 6) {
              const nextDayKey = String(selectedDay + 1);
              const nextSes = nextSessions[nextDayKey];
              if (nextSes && !nextSes.unlocked) {
                nextSessions[nextDayKey] = {
                  ...nextSes,
                  unlocked: true,
                  updatedAt: now,
                };
              }
            }

            const withEvent = withLearningActivity(prev, {
              kind: 'bootcamp',
              targetId: `day-${selectedDay}:${activity.id}`,
              title: `Bootcamp Día ${selectedDay} · ${activity.title}`,
              score: evaluation.score,
              durationSec: activity.estimatedMinutes * 60,
              passed: evaluation.passed,
              detail: evaluation.explanation,
            });

            return {
              ...withEvent,
              bootcamp: {
                ...withEvent.bootcamp,
                activeSessionDay: selectedDay,
                sessions: nextSessions,
                updatedAt: now,
              },
            };
          },
          { immediate: true }
        );
      },
      [practiceActivities.length, selectedDay, theoryActivities.length, updateLabState]
    );

    const handleSubmitQuizActivity = useCallback(() => {
      if (!activeActivity.quizQuestions) return;
      if (Object.keys(quizAnswers).length < activeActivity.quizQuestions.length) {
        setLocalError(
          `Responde las ${activeActivity.quizQuestions.length} preguntas (${Object.keys(quizAnswers).length}/${activeActivity.quizQuestions.length} respondidas).`
        );
        return;
      }
      setLocalError(null);
      const evaluation = evaluateFormalQuiz(activeActivity.quizQuestions, quizAnswers, 65);
      recordActivityOutcome(activeActivity, evaluation, {
        lastSelectedOptions: { ...quizAnswers },
      });
    }, [activeActivity, quizAnswers, recordActivityOutcome]);

    const handleSubmitWrittenActivity = useCallback(() => {
      if (!activeActivity.writtenRubric) return;
      setLocalError(null);
      const evaluation = evaluateWrittenRubric(writtenAnswer, activeActivity.writtenRubric);
      recordActivityOutcome(activeActivity, evaluation, {
        lastAnswerText: writtenAnswer,
      });
    }, [activeActivity, recordActivityOutcome, writtenAnswer]);

    const handleRunCodingActivity = useCallback(
      async (filesOverride?: Record<string, string>) => {
        if (!executionController || !sandboxHostRef.current) {
          setLocalError('Ejecutor de sandbox no inicializado en este viewport.');
          return;
        }
        setRunningSandbox(true);
        setLocalError(null);
        const targetFiles = filesOverride || codeFiles;
        try {
          const outcome = await executionController.execute({
            runId: `bc-${activeActivity.id}-${Date.now()}`,
            files: new Map(Object.entries(targetFiles)),
            entryFile: activeActivity.entryFile || 'App.tsx',
            testFile: activeActivity.testFile || 'suite.test.ts',
            networkMode: 'fast',
            iframeContainer: sandboxHostRef.current,
          });
          setSandboxResults((prev) => ({
            ...prev,
            [activeActivity.id]: {
              passed: outcome.ok,
              tests: outcome.tests,
              logs: outcome.logs,
              diagnostics: outcome.diagnostics,
              errorMessage: outcome.errorMessage,
            },
          }));
          const evaluation = evaluateCodeExecutionOutcome({
            ok: outcome.ok,
            tests: outcome.tests,
            audit: outcome.audit,
            errorMessage: outcome.errorMessage,
          });
          recordActivityOutcome(activeActivity, evaluation, {
            lastFiles: { ...targetFiles },
          });
        } catch (err) {
          setLocalError(err instanceof Error ? err.message : 'Fallo ejecutando tests');
        } finally {
          setRunningSandbox(false);
        }
      },
      [activeActivity, codeFiles, executionController, recordActivityOutcome]
    );

    const handleGenerateFinalReport = useCallback(() => {
      const report = buildBootcampFinalReport(bootcamp.sessions);
      updateLabState(
        (prev) => {
          const nextEnrollments = (prev.bootcamp.enrollments || []).map((e) =>
            e.id === prev.bootcamp.activeEnrollmentId
              ? {
                  ...e,
                  completedAt: report.generatedAt,
                  finalScore: report.overallScore,
                  updatedAt: report.generatedAt,
                }
              : e
          );
          return {
            ...prev,
            bootcamp: {
              ...prev.bootcamp,
              enrollments: nextEnrollments,
              finalReports: [report, ...(prev.bootcamp.finalReports || [])].slice(0, 20),
              updatedAt: report.generatedAt,
            },
          };
        },
        { immediate: true }
      );
      setViewMode('report');
      pushBootcampRoute('report');
    }, [bootcamp.sessions, pushBootcampRoute, updateLabState]);

    const switchToStage = useCallback(
      (stage: BootcampStageId) => {
        setActiveStage(stage);
        if (stage === 'theory' && theoryActivities[0]) {
          setSelectedActivityId(theoryActivities[0].id);
        } else if (stage === 'practice' && practiceActivities[0]) {
          setSelectedActivityId(practiceActivities[0].id);
        } else if (stage === 'exam' && examActivities[0]) {
          setSelectedActivityId(examActivities[0].id);
        }
        pushBootcampRoute('session', selectedDay, stage);
      },
      [examActivities, practiceActivities, pushBootcampRoute, selectedDay, theoryActivities]
    );

    const handleSelectQuizOption = useCallback((questionId: string, optionId: string) => {
      setQuizAnswers((prev) => ({ ...prev, [questionId]: optionId }));
    }, []);

    const handleUpdateCodeFile = useCallback((filename: string, content: string) => {
      setCodeFiles((prev) => ({ ...prev, [filename]: content }));
    }, []);

    const handleResetStarterCode = useCallback(() => {
      const starter = activeActivity.starterFiles || {};
      setCodeFiles(starter);
      setSandboxResults((prev) => {
        const next = { ...prev };
        delete next[activeActivity.id];
        return next;
      });
      setResetNonce((n) => n + 1);
    }, [activeActivity.id, activeActivity.starterFiles]);

    const handleCompleteMiniGame = useCallback((day: number, passed: boolean) => {
      if (passed) {
        setMiniGameCompletedByDay((prev) => ({ ...prev, [day]: true }));
      }
    }, []);

    const handleLoadReferenceAndRun = useCallback(
      (refFiles: Record<string, string>) => {
        setCodeFiles(refFiles);
        void handleRunCodingActivity(refFiles);
      },
      [handleRunCodingActivity]
    );

    const handleResolveActivity = useCallback(
      (activityId: string, phase: BootcampStageId) => {
        setSelectedActivityId(activityId);
        setActiveStage(phase);
        if (phase === 'theory') setShowTheoryCheckpoint(true);
        pushBootcampRoute('session', selectedDay, phase);
      },
      [pushBootcampRoute, selectedDay]
    );

    const handleAdvanceNextDay = useCallback(
      (nextDay: 1 | 2 | 3 | 4 | 5 | 6) => {
        setSelectedDay(nextDay);
        setSelectedActivityId(null);
        setActiveStage('theory');
        pushBootcampRoute('session', nextDay, 'theory');
      },
      [pushBootcampRoute]
    );

    const currentActivityState = sessionRecord.activities?.[activeActivity.id];
    const strictNoSpoilerActive =
      Boolean(activeActivity.noSpoilerUntilSubmit || sessionSpec.noSpoilerExam) &&
      currentActivityState?.status !== 'passed';

    const latestReport = bootcamp.finalReports?.[0] || null;
    const cleanTitle = stripBootcampSessionPrefix(sessionSpec.title);

    const renderSyllabusBody = () => (
      <div className="space-y-4">
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider rl-text-muted px-1">
            Etapa A · Lecciones ({allLessons.length})
          </div>
          <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
            {allLessons.map((lesson, idx) => {
              const isCurrent = activeStage === 'theory' && idx === lessonIndex;
              const isRead = Boolean(readLessonIds[lesson.id]);
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => {
                    setActiveStage('theory');
                    setShowTheoryCheckpoint(false);
                    setLessonIndex(idx);
                    setMobileSyllabusDrawerOpen(false);
                    pushBootcampRoute('session', selectedDay, 'theory');
                  }}
                  className={`w-full rounded-lg px-2.5 py-2 text-left text-xs transition-colors flex items-center justify-between gap-2 ${
                    isCurrent ? 'rl-tab-btn-active border' : 'rl-btn-ghost'
                  }`}
                >
                  <span className="truncate">
                    {idx + 1}. {lesson.title}
                  </span>
                  <span className="font-mono text-[10px] shrink-0 opacity-75">
                    {isRead ? '✓' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rl-border-t pt-3 space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider rl-text-muted px-1">
            Etapa B · Práctica IDE ({practiceActivities.length})
          </div>
          <div className="space-y-1">
            {practiceActivities.map((act, idx) => {
              const rec = sessionRecord.activities?.[act.id];
              const isCurrent = activeStage === 'practice' && activeActivity.id === act.id;
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => {
                    setActiveStage('practice');
                    setSelectedActivityId(act.id);
                    setMobileSyllabusDrawerOpen(false);
                    pushBootcampRoute('session', selectedDay, 'practice');
                  }}
                  className={`w-full rounded-lg px-2.5 py-2 text-left text-xs transition-colors flex items-center justify-between gap-2 ${
                    isCurrent ? 'rl-tab-btn-active border' : 'rl-btn-ghost'
                  }`}
                >
                  <span className="truncate">
                    N{idx + 1}. {act.title}
                  </span>
                  <span className="font-mono text-[10px] shrink-0 tabular-nums">
                    {typeof rec?.score === 'number' ? `${rec.score}` : '—'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rl-border-t pt-3 space-y-1">
          <button
            type="button"
            onClick={() => {
              switchToStage('exam');
              setMobileSyllabusDrawerOpen(false);
            }}
            className={`w-full rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors flex items-center justify-between ${
              activeStage === 'exam' ? 'rl-tab-btn-active border' : 'rl-btn-ghost'
            }`}
          >
            <span>Etapa C · Examen Día {selectedDay}</span>
            <span className="font-mono text-[10px] tabular-nums">
              {sessionRecord.examScore ?? '—'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              switchToStage('review');
              setMobileSyllabusDrawerOpen(false);
            }}
            className={`w-full rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors flex items-center justify-between ${
              activeStage === 'review' ? 'rl-tab-btn-active border' : 'rl-btn-ghost'
            }`}
          >
            <span>Etapa D · Revisión Final</span>
            <span className="font-mono text-[10px] tabular-nums">
              {sessionRecord.overallScore ?? '—'}
            </span>
          </button>
        </div>
      </div>
    );

    return (
      <div className="mx-auto max-w-[1320px] space-y-5" data-testid="bootcamp-view">
        {viewMode === 'overview' && (
          <BootcampOverview
            bootcamp={bootcamp}
            onEnrollOrRestart={handleEnrollOrRestart}
            onOpenDaySession={handleOpenDaySession}
          />
        )}

        {viewMode === 'session' && (
          <div className="space-y-4">
            <BootcampSessionHeader
              bootcampSessions={bootcamp.sessions}
              selectedDay={selectedDay}
              cleanTitle={cleanTitle}
              sessionSpec={sessionSpec}
              sessionRecord={sessionRecord}
              dayStages={dayStages}
              activeStage={activeStage}
              showObjectives={showObjectives}
              syllabusOpen={syllabusOpen}
              onToggleSyllabus={() => {
                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setMobileSyllabusDrawerOpen((v) => !v);
                } else {
                  setSyllabusOpen((v) => !v);
                }
              }}
              onBackToOverview={() => {
                setViewMode('overview');
                pushBootcampRoute('overview');
              }}
              onTogglePause={togglePauseSession}
              onToggleObjectives={() => setShowObjectives((v) => !v)}
              onSelectDay={handleSelectDay}
              onSwitchStage={switchToStage}
            />

            {/* Mobile Syllabus Slide-Over Drawer */}
            {mobileSyllabusDrawerOpen && (
              <div className="fixed inset-0 z-50 lg:hidden flex">
                <div
                  className="fixed inset-0 bg-black/60 backdrop-blur-sm"
                  onClick={() => setMobileSyllabusDrawerOpen(false)}
                />
                <aside
                  style={{
                    backgroundColor: 'var(--rl-bg-surface)',
                    borderRight: '1px solid var(--rl-border)',
                  }}
                  className="relative z-10 w-80 max-w-[85vw] h-full overflow-y-auto p-4 space-y-4 shadow-2xl"
                >
                  <div className="rl-border-b flex items-center justify-between pb-3">
                    <span className="text-sm font-bold rl-text-primary">
                      Temario · Día {selectedDay}
                    </span>
                    <button
                      type="button"
                      onClick={() => setMobileSyllabusDrawerOpen(false)}
                      className="rl-btn-ghost rounded-lg px-2.5 py-1 text-xs"
                    >
                      Cerrar ✕
                    </button>
                  </div>
                  {renderSyllabusBody()}
                </aside>
              </div>
            )}

            {/* 2-Column Udemy Course Player Workspace */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
              {syllabusOpen && (
                <aside className="hidden lg:block lg:col-span-3 rl-card rounded-2xl p-4 sticky top-20">
                  <div className="rl-border-b pb-2.5 mb-3 flex items-center justify-between">
                    <span className="text-xs font-bold rl-text-primary">
                      Temario · Día {selectedDay}
                    </span>
                    {latestReport && (
                      <button
                        type="button"
                        onClick={() => {
                          setViewMode('report');
                          pushBootcampRoute('report');
                        }}
                        className="text-[11px] font-medium hover:underline"
                        style={{ color: 'var(--rl-accent-text)' }}
                      >
                        Informe ({latestReport.overallScore})
                      </button>
                    )}
                  </div>
                  {renderSyllabusBody()}
                </aside>
              )}

              <div className={syllabusOpen ? 'lg:col-span-9 min-w-0' : 'lg:col-span-12 min-w-0'}>
                {activeStage === 'theory' && (
                  <BootcampTheoryStage
                    selectedDay={selectedDay}
                    allLessons={allLessons}
                    lessonIndex={lessonIndex}
                    readLessonIds={readLessonIds}
                    topicFilter={topicFilter}
                    showAllTopicsDrawer={showAllTopicsDrawer}
                    showTheoryCheckpoint={showTheoryCheckpoint}
                    theoryActivities={theoryActivities}
                    activeActivity={activeActivity}
                    currentActivityState={currentActivityState}
                    quizAnswers={quizAnswers}
                    writtenAnswer={writtenAnswer}
                    localError={localError}
                    onSetLessonIndex={setLessonIndex}
                    onSetTopicFilter={setTopicFilter}
                    onToggleTopicsDrawer={() => setShowAllTopicsDrawer((v) => !v)}
                    onSetShowTopicsDrawer={setShowAllTopicsDrawer}
                    onToggleTheoryCheckpoint={() => setShowTheoryCheckpoint((v) => !v)}
                    onSetShowTheoryCheckpoint={setShowTheoryCheckpoint}
                    onSelectQuizOption={handleSelectQuizOption}
                    onSetWrittenAnswer={setWrittenAnswer}
                    onSubmitQuiz={handleSubmitQuizActivity}
                    onSubmitWritten={handleSubmitWrittenActivity}
                    onSwitchStage={switchToStage}
                  />
                )}

                {activeStage === 'practice' && (
                  <BootcampPracticeStage
                    practiceActivities={practiceActivities}
                    sessionRecord={sessionRecord}
                    activeActivity={activeActivity}
                    currentActivityState={currentActivityState}
                    strictNoSpoilerActive={strictNoSpoilerActive}
                    hintsShown={hintsShown}
                    localError={localError}
                    codeFiles={codeFiles}
                    activeCodeFile={activeCodeFile}
                    runningSandbox={runningSandbox}
                    sandboxResult={sandboxResults[activeActivity.id] || null}
                    miniGameCompleted={Boolean(miniGameCompletedByDay[selectedDay])}
                    writtenAnswer={writtenAnswer}
                    quizAnswers={quizAnswers}
                    sandboxHostRef={sandboxHostRef}
                    onSelectActivity={setSelectedActivityId}
                    onRevealNextHint={() =>
                      setHintsShown((h) => Math.min(activeActivity.hints.length, h + 1))
                    }
                    onSelectCodeFile={setActiveCodeFile}
                    onUpdateCodeFile={handleUpdateCodeFile}
                    onResetStarterCode={handleResetStarterCode}
                    onLoadReferenceAndRun={handleLoadReferenceAndRun}
                    onRunCoding={() => void handleRunCodingActivity()}
                    onCompleteMiniGame={(passed) => handleCompleteMiniGame(selectedDay, passed)}
                    onSetWrittenAnswer={setWrittenAnswer}
                    onSubmitWritten={handleSubmitWrittenActivity}
                    onSelectQuizOption={handleSelectQuizOption}
                    onSubmitQuiz={handleSubmitQuizActivity}
                    onSwitchStage={switchToStage}
                  />
                )}

                {activeStage === 'exam' && (
                  <BootcampExamStage
                    selectedDay={selectedDay}
                    examDurationMinutes={sessionSpec.breakdown.examMin || 30}
                    sessionPaused={sessionRecord.paused}
                    activeActivity={activeActivity}
                    currentActivityState={currentActivityState}
                    strictNoSpoilerActive={strictNoSpoilerActive}
                    examQuestionIdx={examQuestionIdx}
                    quizAnswers={quizAnswers}
                    writtenAnswer={writtenAnswer}
                    codeFiles={codeFiles}
                    activeCodeFile={activeCodeFile}
                    runningSandbox={runningSandbox}
                    localError={localError}
                    sandboxHostRef={sandboxHostRef}
                    onSetExamQuestionIdx={setExamQuestionIdx}
                    onSelectQuizOption={handleSelectQuizOption}
                    onSubmitQuiz={handleSubmitQuizActivity}
                    onSetWrittenAnswer={setWrittenAnswer}
                    onSubmitWritten={handleSubmitWrittenActivity}
                    onSelectCodeFile={setActiveCodeFile}
                    onUpdateCodeFile={handleUpdateCodeFile}
                    onRunCoding={() => void handleRunCodingActivity()}
                    onSwitchStage={switchToStage}
                  />
                )}

                {activeStage === 'review' && (
                  <BootcampReviewStage
                    selectedDay={selectedDay}
                    sessionSpec={sessionSpec}
                    sessionRecord={sessionRecord}
                    dayStages={dayStages}
                    onResolveActivity={handleResolveActivity}
                    onAdvanceNextDay={handleAdvanceNextDay}
                    onSwitchStage={switchToStage}
                    onGenerateFinalReport={handleGenerateFinalReport}
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {viewMode === 'report' && (
          <BootcampReportView
            latestReport={latestReport}
            onGenerateFinalReport={handleGenerateFinalReport}
          />
        )}
      </div>
    );
  }
);
BootcampView.displayName = 'BootcampView';
