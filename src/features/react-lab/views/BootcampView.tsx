import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  createEmptyBootcampState,
  type BootcampActivityRecord,
  type BootcampSessionRecord,
  type ReactLabPersistedState,
} from '../../../shared/reactLabMerge';
import {
  AcademyButton,
  AcademyCard,
  ProgressBar,
  StatusLabel,
} from '../components/ui';
import {
  BOOTCAMP_SESSIONS,
  type BootcampActivitySpec,
  type BootcampSessionSpec,
  type BootcampTopicLesson,
} from '../data/bootcampCurriculum';
import {
  buildBootcampFinalReport,
  computeBootcampSessionScores,
  evaluateCodeExecutionOutcome,
  evaluateFormalQuiz,
  evaluateWrittenRubric,
} from '../engine/evaluationEngine';
import {
  computeBootcampDayStages,
  type StageCompletionStatus,
} from '../engine/guidanceEngine';
import type { LabExecutionController } from '../engine/sandboxRunner';
import { withLearningActivity, withStudyTimeAdded } from '../hooks/useReactLabSync';

interface BootcampViewProps {
  labState: ReactLabPersistedState;
  updateLabState: (
    updater: (prev: ReactLabPersistedState) => ReactLabPersistedState,
    opts?: { syncCloud?: boolean; immediate?: boolean }
  ) => void;
  executionController: LabExecutionController | null;
}

type StageId = 'theory' | 'practice' | 'exam' | 'review';

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${String(m).padStart(2, '0')}m ${String(r).padStart(2, '0')}s`;
}

function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

const STAGE_BADGE_MAP: Record<
  StageCompletionStatus,
  { label: string; tone: 'neutral' | 'accent' | 'success' }
> = {
  completed: { label: 'Completado', tone: 'success' },
  in_progress: { label: 'En progreso', tone: 'accent' },
  incomplete: { label: 'Pendiente', tone: 'neutral' },
};

export const BootcampView: React.FC<BootcampViewProps> = ({
  labState,
  updateLabState,
  executionController,
}) => {
  const bootcamp = labState.bootcamp || createEmptyBootcampState();
  const [viewMode, setViewMode] = useState<'overview' | 'session' | 'report'>(() =>
    bootcamp.enrolled ? 'session' : 'overview'
  );
  const [selectedDay, setSelectedDay] = useState<1 | 2 | 3 | 4 | 5 | 6>(
    bootcamp.activeSessionDay || 1
  );
  const [activeStage, setActiveStage] = useState<StageId>('theory');
  const [showObjectives, setShowObjectives] = useState<boolean>(false);

  // Stage A (Theory) Stepped Lesson Reader State
  const [lessonIndex, setLessonIndex] = useState<number>(0);
  const [readLessonIds, setReadLessonIds] = useState<Record<string, boolean>>({});
  const [topicFilter, setTopicFilter] = useState<string>('');
  const [showAllTopicsDrawer, setShowAllTopicsDrawer] = useState<boolean>(false);
  const [showTheoryCheckpoint, setShowTheoryCheckpoint] = useState<boolean>(false);

  // Stage B (Practice) & Stage C (Exam) Working State
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [hintsShown, setHintsShown] = useState<number>(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [writtenAnswer, setWrittenAnswer] = useState<string>('');
  const [codeFiles, setCodeFiles] = useState<Record<string, string>>({});
  const [activeCodeFile, setActiveCodeFile] = useState<string>('domain/orders.ts');
  const [runningSandbox, setRunningSandbox] = useState<boolean>(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Stage C Dedicated Timed Exam State
  const [examQuestionIdx, setExamQuestionIdx] = useState<number>(0);
  const [examRemainingSec, setExamRemainingSec] = useState<number>(30 * 60);
  const [examTimerActive, setExamTimerActive] = useState<boolean>(false);

  const sandboxHostRef = useRef<HTMLDivElement | null>(null);

  const sessionSpec: BootcampSessionSpec = useMemo(
    () => BOOTCAMP_SESSIONS.find((s) => s.day === selectedDay) || BOOTCAMP_SESSIONS[0]!,
    [selectedDay]
  );

  const sessionRecord: BootcampSessionRecord = useMemo(
    () =>
      bootcamp.sessions?.[String(selectedDay)] || {
        day: selectedDay,
        unlocked: selectedDay === 1 && bootcamp.enrolled,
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
        updatedAt: Date.now(),
      },
    [bootcamp.enrolled, bootcamp.sessions, selectedDay]
  );

  const dayStages = useMemo(
    () => computeBootcampDayStages(sessionSpec, sessionRecord),
    [sessionRecord, sessionSpec]
  );

  // All lessons for this day (preserving 30 State topics on Day 3 and 24 Arch topics on Day 4)
  const allLessons: BootcampTopicLesson[] = useMemo(
    () => [
      ...sessionSpec.topics,
      ...(sessionSpec.stateManagement30Topics || []),
      ...(sessionSpec.softwareArchitecture24Topics || []),
    ],
    [sessionSpec]
  );

  const filteredLessons: BootcampTopicLesson[] = useMemo(() => {
    if (!topicFilter.trim()) return allLessons;
    const q = topicFilter.toLowerCase();
    return allLessons.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        String(t.number || '').includes(q)
    );
  }, [allLessons, topicFilter]);

  const currentLesson: BootcampTopicLesson | undefined =
    allLessons[Math.min(lessonIndex, Math.max(0, allLessons.length - 1))];

  const lessonsReadCount = allLessons.filter((l) => readLessonIds[l.id]).length;
  const lessonReadingPct =
    allLessons.length > 0 ? Math.round((lessonsReadCount / allLessons.length) * 100) : 100;

  const theoryActivities = useMemo(
    () => sessionSpec.activities.filter((a) => a.phase === 'theory'),
    [sessionSpec.activities]
  );
  const practiceActivities = useMemo(
    () => sessionSpec.activities.filter((a) => a.phase === 'practice'),
    [sessionSpec.activities]
  );
  const examActivities = useMemo(
    () => sessionSpec.activities.filter((a) => a.phase === 'exam'),
    [sessionSpec.activities]
  );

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

  // Mark current lesson as read when viewed and reset lesson/exam defaults cleanly on day change
  useEffect(() => {
    setLessonIndex(0);
    setShowAllTopicsDrawer(false);
    setShowTheoryCheckpoint(false);
    setTopicFilter('');
    setExamQuestionIdx(0);
    setExamRemainingSec((sessionSpec.breakdown.examMin || 30) * 60);
    setExamTimerActive(false);
  }, [selectedDay, sessionSpec.breakdown.examMin]);

  useEffect(() => {
    if (activeStage === 'theory' && currentLesson && !readLessonIds[currentLesson.id]) {
      setReadLessonIds((prev) => ({ ...prev, [currentLesson.id]: true }));
    }
  }, [activeStage, currentLesson, readLessonIds]);

  // Restore saved work when switching activity
  useEffect(() => {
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
        Object.keys(files).find((k) => k.startsWith('domain/')) ||
        Object.keys(files)[0] ||
        'App.tsx';
      setActiveCodeFile(first);
    } else {
      setWrittenAnswer(saved?.lastAnswerText || '');
    }
  }, [activeActivity, sessionRecord.activities]);

  // Persistent session active study timer
  useEffect(() => {
    if (viewMode !== 'session' || !bootcamp.enrolled || !sessionRecord.unlocked || sessionRecord.paused) {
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
  }, [bootcamp.enrolled, selectedDay, sessionRecord.paused, sessionRecord.unlocked, updateLabState, viewMode]);

  // Stage C Exam Countdown Timer
  useEffect(() => {
    if (viewMode === 'session' && activeStage === 'exam') {
      setExamTimerActive(true);
    } else {
      setExamTimerActive(false);
    }
  }, [activeStage, viewMode]);

  useEffect(() => {
    if (!examTimerActive || sessionRecord.paused) return undefined;
    const id = setInterval(() => {
      setExamRemainingSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [examTimerActive, sessionRecord.paused]);

  const handleEnrollOrRestart = (newAttempt = false) => {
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
        const sessions = newAttempt ? base.sessions : { ...base.sessions, ...prev.bootcamp?.sessions };
        sessions['1'] = {
          ...sessions['1']!,
          unlocked: true,
          startedAt: sessions['1']?.startedAt ?? now,
          paused: false,
          updatedAt: now,
        };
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
    setActiveStage('theory');
    setViewMode('session');
  };

  const togglePauseSession = () => {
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
  };

  const recordActivityOutcome = (
    activity: BootcampActivitySpec,
    evaluation: ReturnType<typeof evaluateWrittenRubric>,
    extra: Partial<BootcampActivityRecord>
  ) => {
    const now = Date.now();
    updateLabState(
      (prev) => {
        const curSession = prev.bootcamp.sessions[String(selectedDay)]!;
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

        const nextActivities = {
          ...curSession.activities,
          [activity.id]: nextAct,
        };

        const updatedSession: BootcampSessionRecord = {
          ...curSession,
          startedAt: curSession.startedAt ?? now,
          currentActivityId: activity.id,
          activities: nextActivities,
          updatedAt: now,
        };

        const expectedTheory = sessionSpec.activities.filter((a) => a.phase === 'theory').length;
        const expectedPractice = sessionSpec.activities.filter((a) => a.phase === 'practice').length;
        const computed = computeBootcampSessionScores(
          updatedSession,
          expectedTheory,
          expectedPractice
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
  };

  const handleSubmitQuizActivity = (goToReviewOnExam = false) => {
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
    if (goToReviewOnExam) {
      setExamTimerActive(false);
    }
  };

  const handleSubmitWrittenActivity = () => {
    if (!activeActivity.writtenRubric) return;
    setLocalError(null);
    const evaluation = evaluateWrittenRubric(writtenAnswer, activeActivity.writtenRubric);
    recordActivityOutcome(activeActivity, evaluation, {
      lastAnswerText: writtenAnswer,
    });
  };

  const handleRunCodingActivity = async (filesOverride?: Record<string, string>) => {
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
  };

  const handleGenerateFinalReport = () => {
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
  };

  const currentActivityState = sessionRecord.activities?.[activeActivity.id];
  const strictNoSpoilerActive =
    Boolean(activeActivity.noSpoilerUntilSubmit || sessionSpec.noSpoilerExam) &&
    currentActivityState?.status !== 'passed';

  const completedSessionsCount = BOOTCAMP_SESSIONS.filter(
    (s) => bootcamp.sessions?.[String(s.day)]?.passed
  ).length;
  const latestReport = bootcamp.finalReports?.[0] || null;
  const cleanTitle = sessionSpec.title.replace(/^Sesión \d+\s*·\s*/i, '');

  const switchToStage = (stage: StageId) => {
    setActiveStage(stage);
    if (stage === 'theory' && theoryActivities[0]) {
      setSelectedActivityId(theoryActivities[0].id);
    } else if (stage === 'practice' && practiceActivities[0]) {
      setSelectedActivityId(practiceActivities[0].id);
    } else if (stage === 'exam' && examActivities[0]) {
      setSelectedActivityId(examActivities[0].id);
    }
  };

  const renderEvaluationBox = (actState: BootcampActivityRecord | undefined) => {
    if (!actState?.lastEvaluation) return null;
    const ev = actState.lastEvaluation;
    return (
      <div
        style={{
          borderColor: ev.passed ? 'var(--rl-success)' : 'var(--rl-warning)',
          backgroundColor: ev.passed ? 'var(--rl-success-soft)' : 'var(--rl-warning-soft)',
        }}
        className="rounded-xl border p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold rl-text-primary">
            Resultado de evaluación ({ev.source})
          </div>
          <StatusLabel tone={ev.passed ? 'success' : 'warning'}>
            {ev.score}/100 · {ev.passed ? 'Aprobado' : 'Mejorable'}
          </StatusLabel>
        </div>
        <p className="text-xs rl-text-primary leading-relaxed">{ev.explanation}</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {ev.dimensions.map((d) => (
            <div
              key={d.dimension}
              className="rl-card rounded-lg p-2.5 text-[11px] space-y-1"
            >
              <div className="flex justify-between font-semibold rl-text-primary">
                <span>{d.dimension}</span>
                <span className="font-mono tabular-nums">{d.score}/100</span>
              </div>
              <div className="rl-text-secondary">{d.feedback}</div>
            </div>
          ))}
        </div>
        {ev.suggestions.length > 0 && (
          <ul className="space-y-1 text-[11px] rl-text-primary">
            {ev.suggestions.map((s, i) => (
              <li key={i}>• {s}</li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-[1160px] space-y-5" data-testid="bootcamp-view">
      {/* Compact Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs rl-text-secondary">
            Bootcamp intensivo de 6 días · {completedSessionsCount}/6 días aprobados
          </div>
          <h1 className="text-xl font-bold tracking-tight rl-text-primary">
            Ruta Guiada de Preparación Senior
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AcademyButton
            variant={viewMode === 'overview' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setViewMode('overview')}
          >
            Roadmap 6 Días
          </AcademyButton>
          {bootcamp.enrolled && (
            <AcademyButton
              variant={viewMode === 'session' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setViewMode('session')}
            >
              Día {selectedDay} Activo
            </AcademyButton>
          )}
          {latestReport && (
            <AcademyButton
              variant={viewMode === 'report' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setViewMode('report')}
            >
              Informe Final ({latestReport.overallScore}/100)
            </AcademyButton>
          )}
        </div>
      </div>

      {/* OVERVIEW / ROADMAP */}
      {viewMode === 'overview' && (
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
                  onClick={() => handleEnrollOrRestart(false)}
                >
                  Comenzar Día 1
                </AcademyButton>
              ) : (
                <>
                  <AcademyButton
                    variant="primary"
                    size="md"
                    onClick={() => {
                      setSelectedDay(bootcamp.activeSessionDay || 1);
                      setViewMode('session');
                    }}
                  >
                    Reanudar Día {bootcamp.activeSessionDay || 1}
                  </AcademyButton>
                  <AcademyButton
                    variant="ghost"
                    size="sm"
                    onClick={() => handleEnrollOrRestart(true)}
                  >
                    Nueva convocatoria
                  </AcademyButton>
                </>
              )}
            </div>
          </AcademyCard>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {BOOTCAMP_SESSIONS.map((ses) => {
              const rec = bootcamp.sessions?.[String(ses.day)];
              const unlocked = Boolean(rec?.unlocked);
              const passed = Boolean(rec?.passed);
              const st = computeBootcampDayStages(ses, rec);
              const stMeta = STAGE_BADGE_MAP[st.overallStatus];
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
                    <h2 className="text-sm font-bold rl-text-primary">
                      {ses.title.replace(/^Sesión \d+\s*·\s*/i, '')}
                    </h2>
                    <p className="text-xs rl-text-secondary leading-relaxed">{ses.subtitle}</p>
                    <ProgressBar value={st.completionPct} heightClass="h-1.5" />
                  </div>

                  <div
                    style={{ borderTop: '1px solid var(--rl-border)' }}
                    className="space-y-3 pt-3"
                  >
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
                      onClick={() => {
                        setSelectedDay(ses.day);
                        switchToStage(st.recommendedStage);
                        setViewMode('session');
                      }}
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
      )}

      {/* ACTIVE GUIDED SESSION WORKSPACE */}
      {viewMode === 'session' && (
        <div className="space-y-5">
          {/* Guided Day Header */}
          <AcademyCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2 text-xs rl-text-secondary">
                  <span className="font-mono font-semibold" style={{ color: 'var(--rl-accent-text)' }}>
                    Día {sessionSpec.day} de 6
                  </span>
                  <span>·</span>
                  <span>Duración estimada {Math.round(sessionSpec.targetMinutes / 60 * 10) / 10}h</span>
                  <span>·</span>
                  <StatusLabel tone={STAGE_BADGE_MAP[dayStages.overallStatus].tone}>
                    {STAGE_BADGE_MAP[dayStages.overallStatus].label}
                  </StatusLabel>
                </div>
                <h2 className="text-lg font-bold rl-text-primary">{cleanTitle}</h2>
                <p className="text-xs rl-text-secondary">{sessionSpec.subtitle}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs rl-text-secondary tabular-nums">
                  {formatDuration(sessionRecord.timeSpentSec || 0)}
                </span>
                <AcademyButton variant="secondary" size="sm" onClick={togglePauseSession}>
                  {sessionRecord.paused ? 'Reanudar reloj' : 'Pausar reloj'}
                </AcademyButton>
                <AcademyButton
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowObjectives((v) => !v)}
                >
                  {showObjectives ? 'Ocultar objetivos' : 'Ver objetivos'}
                </AcademyButton>
              </div>
            </div>

            {showObjectives && (
              <div className="rl-surface-elevated rounded-xl p-3.5 space-y-1.5 text-xs">
                <div className="font-semibold rl-text-primary">Objetivos de aprendizaje del Día {selectedDay}</div>
                <ul className="space-y-1 rl-text-secondary">
                  {sessionSpec.objectives.map((obj, idx) => (
                    <li key={idx}>• {obj}</li>
                  ))}
                </ul>
              </div>
            )}

            <ProgressBar
              value={dayStages.completionPct}
              label="Progreso del día"
              tone={dayStages.overallStatus === 'completed' ? 'success' : 'accent'}
            />

            {/* Compact Day Selector (1..6) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {BOOTCAMP_SESSIONS.map((s) => {
                  const rec = bootcamp.sessions?.[String(s.day)];
                  const isUnlocked = Boolean(rec?.unlocked);
                  const isCurrent = s.day === selectedDay;
                  return (
                    <button
                      key={s.day}
                      type="button"
                      disabled={!isUnlocked}
                      onClick={() => {
                        setSelectedDay(s.day);
                        setSelectedActivityId(null);
                      }}
                      style={
                        isCurrent
                          ? {
                              backgroundColor: 'var(--rl-accent)',
                              color: 'var(--rl-accent-contrast)',
                              borderColor: 'var(--rl-accent)',
                            }
                          : {
                              backgroundColor: 'var(--rl-bg-elevated)',
                              color: isUnlocked ? 'var(--rl-text-primary)' : 'var(--rl-text-muted)',
                              borderColor: 'var(--rl-border)',
                            }
                      }
                      className="rounded-lg border px-2.5 py-1 font-mono text-xs font-medium disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      Día {s.day}
                      {rec?.passed ? ' ✓' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4-Stage Progressive Stepper */}
            <div
              role="tablist"
              aria-label="Etapas del día del Bootcamp"
              style={{ borderTop: '1px solid var(--rl-border)' }}
              className="grid grid-cols-2 gap-2 pt-4 lg:grid-cols-4"
            >
              {dayStages.stages.map((st) => {
                const isActive = activeStage === st.id;
                const badge = STAGE_BADGE_MAP[st.status];
                return (
                  <button
                    key={st.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => switchToStage(st.id)}
                    style={{
                      borderColor: isActive ? 'var(--rl-accent)' : 'var(--rl-border)',
                      backgroundColor: isActive ? 'var(--rl-accent-soft)' : 'var(--rl-bg-elevated)',
                    }}
                    className="rounded-xl border p-3 text-left transition-colors hover:opacity-95 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold rl-text-primary">
                        {st.code}. {st.title}
                      </span>
                      <StatusLabel tone={badge.tone}>{badge.label}</StatusLabel>
                    </div>
                    <div className="text-[11px] rl-text-secondary">
                      {st.targetMinutes}m {st.score !== null ? `· ${st.score}/100` : ''}
                    </div>
                  </button>
                );
              })}
            </div>
          </AcademyCard>

          {/* ==========================================================
              STAGE A — THEORY (Stepped Clean Lesson Reader + Checkpoint)
             ========================================================== */}
          {activeStage === 'theory' && (
            <div className="space-y-5">
              {/* Reading Progress + Stepped Navigation */}
              <AcademyCard className="p-5 md:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium rl-text-secondary">
                      Etapa A · Lección {lessonIndex + 1} de {allLessons.length} ·{' '}
                      {lessonsReadCount}/{allLessons.length} leídas
                    </div>
                    <h3 className="mt-0.5 text-base font-bold rl-text-primary">
                      {currentLesson?.number
                        ? `#${String(currentLesson.number).padStart(2, '0')} `
                        : ''}
                      {currentLesson?.title}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <AcademyButton
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowAllTopicsDrawer((v) => !v)}
                    >
                      {showAllTopicsDrawer
                        ? 'Cerrar índice de temas'
                        : `Índice (${allLessons.length} temas)`}
                    </AcademyButton>
                    {theoryActivities.length > 0 && (
                      <AcademyButton
                        variant={showTheoryCheckpoint ? 'primary' : 'secondary'}
                        size="sm"
                        onClick={() => setShowTheoryCheckpoint((v) => !v)}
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
                        onChange={(e) => setTopicFilter(e.target.value)}
                        placeholder="Filtrar por título o concepto..."
                        className="rl-input rounded-lg px-3 py-1.5 text-xs w-full sm:w-64"
                      />
                    </div>
                    <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                      {filteredLessons.map((lesson) => {
                        const realIdx = allLessons.findIndex((x) => x.id === lesson.id);
                        const selected = realIdx === lessonIndex;
                        return (
                          <button
                            key={lesson.id}
                            type="button"
                            onClick={() => {
                              if (realIdx >= 0) setLessonIndex(realIdx);
                              setShowAllTopicsDrawer(false);
                              setShowTheoryCheckpoint(false);
                            }}
                            style={{
                              borderColor: selected ? 'var(--rl-accent)' : 'var(--rl-border)',
                              backgroundColor: selected ? 'var(--rl-accent-soft)' : 'var(--rl-bg-surface)',
                            }}
                            className="rounded-lg border p-2.5 text-left text-xs transition-colors"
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
                    <p className="text-sm leading-relaxed rl-text-primary">
                      {currentLesson.summary}
                    </p>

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

                    <div
                      style={{ borderTop: '1px solid var(--rl-border)' }}
                      className="flex flex-wrap items-center justify-between gap-3 pt-4"
                    >
                      <AcademyButton
                        variant="secondary"
                        size="sm"
                        disabled={lessonIndex === 0}
                        onClick={() => setLessonIndex((i) => Math.max(0, i - 1))}
                      >
                        ← Lección anterior
                      </AcademyButton>

                      <div className="flex flex-wrap items-center gap-2">
                        {lessonIndex < allLessons.length - 1 ? (
                          <AcademyButton
                            variant="primary"
                            size="md"
                            onClick={() =>
                              setLessonIndex((i) => Math.min(allLessons.length - 1, i + 1))
                            }
                          >
                            Siguiente lección →
                          </AcademyButton>
                        ) : theoryActivities.length > 0 ? (
                          <AcademyButton
                            variant="primary"
                            size="md"
                            onClick={() => setShowTheoryCheckpoint(true)}
                          >
                            Completar verificación teórica →
                          </AcademyButton>
                        ) : (
                          <AcademyButton
                            variant="primary"
                            size="md"
                            onClick={() => switchToStage('practice')}
                          >
                            Continuar a Etapa B · Práctica →
                          </AcademyButton>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Inline Theory Knowledge Checkpoint */}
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
                      <div
                        style={{ borderColor: 'var(--rl-danger)', backgroundColor: 'var(--rl-danger-soft)', color: 'var(--rl-danger-text)' }}
                        className="rounded-lg border px-3 py-2 text-xs"
                      >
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
                                    onClick={() =>
                                      setQuizAnswers((prev) => ({ ...prev, [q.id]: opt.id }))
                                    }
                                    style={{
                                      borderColor: selected ? 'var(--rl-accent)' : 'var(--rl-border)',
                                      backgroundColor: selected ? 'var(--rl-accent-soft)' : 'var(--rl-bg-surface)',
                                    }}
                                    className="w-full rounded-lg border px-3 py-2 text-left text-xs rl-text-primary transition-colors"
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
                            onClick={() => handleSubmitQuizActivity(false)}
                          >
                            Evaluar verificación teórica
                          </AcademyButton>
                          <AcademyButton
                            variant="secondary"
                            size="sm"
                            onClick={() => switchToStage('practice')}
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
                          onChange={(e) => setWrittenAnswer(e.target.value)}
                          rows={7}
                          placeholder={
                            activeActivity.writtenPlaceholder ||
                            'Redacta tu justificación técnica...'
                          }
                          className="rl-input w-full rounded-xl p-3 text-xs"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <AcademyButton
                            variant="primary"
                            size="md"
                            onClick={handleSubmitWrittenActivity}
                          >
                            Evaluar respuesta
                          </AcademyButton>
                          <AcademyButton
                            variant="secondary"
                            size="sm"
                            onClick={() => switchToStage('practice')}
                          >
                            Ir a Etapa B · Práctica →
                          </AcademyButton>
                        </div>
                      </div>
                    )}

                    {renderEvaluationBox(currentActivityState)}
                  </div>
                )}
              </AcademyCard>
            </div>
          )}

          {/* ==========================================================
              STAGE B — PRACTICE (Exercises, Hints, Code Sandbox & Results)
             ========================================================== */}
          {activeStage === 'practice' && (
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
                      onClick={() => setSelectedActivityId(act.id)}
                      style={{
                        borderColor: isActive ? 'var(--rl-accent)' : 'var(--rl-border)',
                        backgroundColor: isActive ? 'var(--rl-accent-soft)' : 'var(--rl-bg-surface)',
                      }}
                      className="w-full rounded-xl border p-3.5 text-left transition-colors space-y-1.5"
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
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3" style={{ borderColor: 'var(--rl-border)' }}>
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
                      <AcademyButton
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          setHintsShown((h) => Math.min(activeActivity.hints.length, h + 1))
                        }
                      >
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
                    <div
                      style={{
                        borderColor: 'var(--rl-warning)',
                        backgroundColor: 'var(--rl-warning-soft)',
                        color: 'var(--rl-warning-text)',
                      }}
                      className="rounded-xl border p-3 space-y-1 text-xs"
                    >
                      {activeActivity.hints.slice(0, hintsShown).map((hint, idx) => (
                        <div key={idx}>Pista {idx + 1}: {hint}</div>
                      ))}
                    </div>
                  )}

                  {localError && (
                    <div
                      style={{
                        borderColor: 'var(--rl-danger)',
                        backgroundColor: 'var(--rl-danger-soft)',
                        color: 'var(--rl-danger-text)',
                      }}
                      className="rounded-lg border px-3 py-2 text-xs"
                    >
                      {localError}
                    </div>
                  )}

                  {activeActivity.kind === 'coding' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                          {Object.keys(codeFiles).map((fname) => (
                            <button
                              key={fname}
                              type="button"
                              onClick={() => setActiveCodeFile(fname)}
                              style={{
                                backgroundColor:
                                  activeCodeFile === fname
                                    ? 'var(--rl-accent)'
                                    : 'var(--rl-bg-elevated)',
                                color:
                                  activeCodeFile === fname
                                    ? 'var(--rl-accent-contrast)'
                                    : 'var(--rl-text-secondary)',
                                borderColor: 'var(--rl-border)',
                              }}
                              className="rounded-md border px-2.5 py-1 font-mono text-[11px]"
                            >
                              {fname}
                            </button>
                          ))}
                        </div>
                        {!strictNoSpoilerActive && activeActivity.referenceFiles && (
                          <AcademyButton
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              const ref = activeActivity.referenceFiles!;
                              setCodeFiles(ref);
                              void handleRunCodingActivity(ref);
                            }}
                          >
                            Cargar solución ref.
                          </AcademyButton>
                        )}
                      </div>

                      <textarea
                        value={codeFiles[activeCodeFile] || ''}
                        onChange={(e) =>
                          setCodeFiles((prev) => ({ ...prev, [activeCodeFile]: e.target.value }))
                        }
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
                            onClick={() => void handleRunCodingActivity()}
                          >
                            {runningSandbox ? 'Ejecutando tests...' : 'Ejecutar tests en sandbox'}
                          </AcademyButton>
                          <AcademyButton
                            variant="secondary"
                            size="sm"
                            onClick={() => setCodeFiles(activeActivity.starterFiles || {})}
                          >
                            Reiniciar código
                          </AcademyButton>
                        </div>

                        <AcademyButton
                          variant="ghost"
                          size="sm"
                          onClick={() => switchToStage('exam')}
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
                        onChange={(e) => setWrittenAnswer(e.target.value)}
                        rows={8}
                        placeholder={
                          activeActivity.writtenPlaceholder ||
                          'Redacta tu decisión técnica, invariantes y trade-offs...'
                        }
                        className="rl-input w-full rounded-xl p-3 text-xs"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <AcademyButton
                            variant="primary"
                            size="md"
                            onClick={handleSubmitWrittenActivity}
                          >
                            Evaluar respuesta
                          </AcademyButton>
                          <span className="font-mono text-[11px] rl-text-secondary">
                            {writtenAnswer.trim() ? writtenAnswer.trim().split(/\s+/).length : 0} palabras
                          </span>
                        </div>
                        <AcademyButton
                          variant="ghost"
                          size="sm"
                          onClick={() => switchToStage('exam')}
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
                                onClick={() =>
                                  setQuizAnswers((prev) => ({ ...prev, [q.id]: opt.id }))
                                }
                                style={{
                                  borderColor: selected ? 'var(--rl-accent)' : 'var(--rl-border)',
                                  backgroundColor: selected ? 'var(--rl-accent-soft)' : 'var(--rl-bg-surface)',
                                }}
                                className="w-full rounded-lg border px-3 py-2 text-left text-xs rl-text-primary"
                              >
                                <span className="font-mono font-bold mr-2">{opt.id.toUpperCase()}.</span>
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                      <AcademyButton
                        variant="primary"
                        size="md"
                        onClick={() => handleSubmitQuizActivity(false)}
                      >
                        Evaluar práctica
                      </AcademyButton>
                    </div>
                  )}

                  {renderEvaluationBox(currentActivityState)}
                </AcademyCard>
              </section>
            </div>
          )}

          {/* ==========================================================
              STAGE C — FORMAL EXAM (Distraction-Free Timed Interface)
             ========================================================== */}
          {activeStage === 'exam' && (
            <AcademyCard className="mx-auto max-w-3xl p-6 md:p-7 space-y-5">
              {/* Exam Top Status Bar: Timer, Question Counter, Answer Status */}
              <div
                style={{ borderBottom: '1px solid var(--rl-border)' }}
                className="flex flex-wrap items-center justify-between gap-3 pb-4"
              >
                <div>
                  <div className="text-xs font-medium rl-text-secondary">
                    Etapa C · Examen Formal Día {selectedDay}
                    {strictNoSpoilerActive ? ' · Modo sin spoilers' : ''}
                  </div>
                  <h3 className="text-base font-bold rl-text-primary">{activeActivity.title}</h3>
                </div>

                <div className="flex items-center gap-3">
                  <div
                    className="rl-surface-elevated rounded-lg px-3 py-1.5 font-mono text-xs font-semibold tabular-nums"
                    style={{
                      color:
                        examRemainingSec < 300 ? 'var(--rl-warning-text)' : 'var(--rl-text-primary)',
                    }}
                  >
                    Tiempo restante: {formatCountdown(examRemainingSec)}
                  </div>
                  <StatusLabel tone={currentActivityState?.status === 'passed' ? 'success' : 'accent'}>
                    {currentActivityState?.score !== null && currentActivityState?.score !== undefined
                      ? `Última nota: ${currentActivityState.score}/100`
                      : 'En examen'}
                  </StatusLabel>
                </div>
              </div>

              {localError && (
                <div
                  style={{
                    borderColor: 'var(--rl-danger)',
                    backgroundColor: 'var(--rl-danger-soft)',
                    color: 'var(--rl-danger-text)',
                  }}
                  className="rounded-lg border px-3 py-2 text-xs"
                >
                  {localError}
                </div>
              )}

              {activeActivity.kind === 'quiz' && activeActivity.quizQuestions && (() => {
                const questions = activeActivity.quizQuestions;
                const safeIdx = Math.min(examQuestionIdx, Math.max(0, questions.length - 1));
                const q = questions[safeIdx]!;
                const answeredCount = questions.filter((item) => Boolean(quizAnswers[item.id])).length;
                return (
                  <div className="space-y-5">
                    {/* Question Navigation Stepper */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="font-mono text-xs rl-text-secondary">
                        Pregunta {safeIdx + 1} de {questions.length} · {answeredCount}/{questions.length} respondidas
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {questions.map((item, idx) => {
                          const answered = Boolean(quizAnswers[item.id]);
                          const current = idx === safeIdx;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setExamQuestionIdx(idx)}
                              style={{
                                borderColor: current
                                  ? 'var(--rl-accent)'
                                  : answered
                                    ? 'var(--rl-success)'
                                    : 'var(--rl-border)',
                                backgroundColor: current
                                  ? 'var(--rl-accent)'
                                  : answered
                                    ? 'var(--rl-success-soft)'
                                    : 'var(--rl-bg-elevated)',
                                color: current
                                  ? 'var(--rl-accent-contrast)'
                                  : 'var(--rl-text-primary)',
                              }}
                              className="h-8 w-8 rounded-lg border font-mono text-xs font-semibold"
                              aria-label={`Ir a pregunta ${idx + 1}`}
                            >
                              {idx + 1}
                            </button>
                          );
                        })}
                      </div>
                    </div>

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
                              onClick={() =>
                                setQuizAnswers((prev) => ({ ...prev, [q.id]: opt.id }))
                              }
                              style={{
                                borderColor: selected ? 'var(--rl-accent)' : 'var(--rl-border)',
                                backgroundColor: selected ? 'var(--rl-accent-soft)' : 'var(--rl-bg-surface)',
                              }}
                              className="w-full rounded-lg border px-4 py-2.5 text-left text-xs rl-text-primary transition-colors"
                            >
                              <span className="font-mono font-bold mr-2">{opt.id.toUpperCase()}.</span>
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <AcademyButton
                          variant="secondary"
                          size="sm"
                          disabled={safeIdx === 0}
                          onClick={() => setExamQuestionIdx((i) => Math.max(0, i - 1))}
                        >
                          ← Anterior
                        </AcademyButton>
                        <AcademyButton
                          variant="secondary"
                          size="sm"
                          disabled={safeIdx >= questions.length - 1}
                          onClick={() =>
                            setExamQuestionIdx((i) => Math.min(questions.length - 1, i + 1))
                          }
                        >
                          Siguiente →
                        </AcademyButton>
                      </div>

                      <div className="flex items-center gap-2">
                        <AcademyButton
                          variant="primary"
                          size="md"
                          onClick={() => handleSubmitQuizActivity(true)}
                        >
                          Enviar Examen Formal
                        </AcademyButton>
                        {currentActivityState?.lastEvaluation && (
                          <AcademyButton
                            variant="secondary"
                            size="sm"
                            onClick={() => switchToStage('review')}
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
                    onChange={(e) => setWrittenAnswer(e.target.value)}
                    rows={10}
                    placeholder={activeActivity.writtenPlaceholder || 'Redacta tu respuesta de examen...'}
                    className="rl-input w-full rounded-xl p-3.5 text-xs"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-mono text-xs rl-text-secondary">
                      {writtenAnswer.trim() ? writtenAnswer.trim().split(/\s+/).length : 0} palabras
                    </span>
                    <div className="flex items-center gap-2">
                      <AcademyButton
                        variant="primary"
                        size="md"
                        onClick={handleSubmitWrittenActivity}
                      >
                        Enviar Examen Formal
                      </AcademyButton>
                      {currentActivityState?.lastEvaluation && (
                        <AcademyButton
                          variant="secondary"
                          size="sm"
                          onClick={() => switchToStage('review')}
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
                        onClick={() => setActiveCodeFile(fname)}
                        style={{
                          backgroundColor:
                            activeCodeFile === fname ? 'var(--rl-accent)' : 'var(--rl-bg-elevated)',
                          color:
                            activeCodeFile === fname
                              ? 'var(--rl-accent-contrast)'
                              : 'var(--rl-text-secondary)',
                          borderColor: 'var(--rl-border)',
                        }}
                        className="rounded-md border px-2.5 py-1 font-mono text-[11px]"
                      >
                        {fname}
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={codeFiles[activeCodeFile] || ''}
                    onChange={(e) =>
                      setCodeFiles((prev) => ({ ...prev, [activeCodeFile]: e.target.value }))
                    }
                    rows={12}
                    spellCheck={false}
                    className="rl-code-surface w-full rounded-xl p-3 font-mono text-xs focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <AcademyButton
                      variant="primary"
                      size="md"
                      disabled={runningSandbox}
                      onClick={() => void handleRunCodingActivity()}
                    >
                      {runningSandbox ? 'Evaluando...' : 'Enviar y Ejecutar Examen'}
                    </AcademyButton>
                    {currentActivityState?.lastEvaluation && (
                      <AcademyButton
                        variant="secondary"
                        size="sm"
                        onClick={() => switchToStage('review')}
                      >
                        Ver Revisión (Etapa D) →
                      </AcademyButton>
                    )}
                  </div>
                  <div ref={sandboxHostRef} className="hidden" aria-hidden="true" />
                </div>
              )}

              {renderEvaluationBox(currentActivityState)}
            </AcademyCard>
          )}

          {/* ==========================================================
              STAGE D — REVIEW (Scores, Errors, Gaps & Next Recommendation)
             ========================================================== */}
          {activeStage === 'review' && (
            <div className="space-y-5">
              <AcademyCard className="p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--rl-border)' }}>
                  <div>
                    <div className="text-xs font-medium rl-text-secondary">
                      Etapa D · Revisión integral del Día {selectedDay}
                    </div>
                    <h3 className="mt-1 text-xl font-bold rl-text-primary">
                      Puntuación global: {sessionRecord.overallScore !== null ? `${sessionRecord.overallScore}/100` : 'Pendiente'}
                    </h3>
                    <p className="mt-1 text-xs rl-text-secondary">
                      {sessionRecord.passed
                        ? 'Has superado el umbral mínimo (≥ 65/100) en todas las áreas del día.'
                        : 'Completa las etapas pendientes con una media ≥ 65/100 para desbloquear el siguiente día.'}
                    </p>
                  </div>

                  <StatusLabel tone={sessionRecord.passed ? 'success' : 'warning'}>
                    {sessionRecord.passed ? 'Día aprobado' : 'Requiere completar etapas'}
                  </StatusLabel>
                </div>

                {/* Theory / Practice / Exam Breakdown */}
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

                {/* Errors & Explanations Across Activities */}
                <div className="space-y-3">
                  <div className="text-sm font-semibold rl-text-primary">
                    Desglose de resultados y errores detectados
                  </div>
                  {sessionSpec.activities.map((spec) => {
                    const rec = sessionRecord.activities?.[spec.id];
                    return (
                      <div
                        key={spec.id}
                        style={{ borderColor: 'var(--rl-border)' }}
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
                            <p className="text-xs rl-text-secondary">
                              {rec.lastEvaluation.explanation}
                            </p>
                            {rec.lastEvaluation.suggestions.length > 0 && (
                              <ul className="space-y-1 text-[11px]" style={{ color: 'var(--rl-warning-text)' }}>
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
                              onClick={() => {
                                setSelectedActivityId(spec.id);
                                switchToStage(
                                  spec.phase === 'exam'
                                    ? 'exam'
                                    : spec.phase === 'theory'
                                      ? 'theory'
                                      : 'practice'
                                );
                                if (spec.phase === 'theory') setShowTheoryCheckpoint(true);
                              }}
                            >
                              Ir a resolver
                            </AcademyButton>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Next Step Action Footer */}
                <div
                  style={{ borderTop: '1px solid var(--rl-border)' }}
                  className="flex flex-wrap items-center justify-between gap-3 pt-4"
                >
                  <div className="text-xs rl-text-secondary">
                    {sessionRecord.passed && selectedDay < 6
                      ? `Siguiente paso recomendado: iniciar el Día ${selectedDay + 1}.`
                      : selectedDay === 6
                        ? 'Puedes emitir el Informe Final con tus puntuaciones reales de las 6 sesiones.'
                        : 'Refuerza las actividades con puntuación < 65 antes de avanzar.'}
                  </div>

                  {selectedDay === 6 ? (
                    <AcademyButton variant="primary" size="md" onClick={handleGenerateFinalReport}>
                      Emitir Informe Final (14 Dimensiones)
                    </AcademyButton>
                  ) : sessionRecord.passed ? (
                    <AcademyButton
                      variant="primary"
                      size="md"
                      onClick={() => {
                        const next = (selectedDay + 1) as 1 | 2 | 3 | 4 | 5 | 6;
                        setSelectedDay(next);
                        setSelectedActivityId(null);
                        switchToStage('theory');
                      }}
                    >
                      Continuar al Día {selectedDay + 1} →
                    </AcademyButton>
                  ) : (
                    <AcademyButton
                      variant="primary"
                      size="md"
                      onClick={() => switchToStage(dayStages.recommendedStage)}
                    >
                      Volver a etapa recomendada
                    </AcademyButton>
                  )}
                </div>
              </AcademyCard>
            </div>
          )}
        </div>
      )}

      {/* FINAL REPORT VIEW (14 COMPETENCIES) */}
      {viewMode === 'report' && (
        <AcademyCard className="p-6 space-y-5">
          {!latestReport ? (
            <div className="text-center py-8 space-y-3">
              <div className="text-sm font-semibold rl-text-primary">
                Aún no has generado el Informe Final del Bootcamp.
              </div>
              <p className="text-xs rl-text-secondary">
                Completa el Examen Final del Día 6 para calcular tu evaluación en 14 dimensiones.
              </p>
              <AcademyButton variant="primary" size="md" onClick={handleGenerateFinalReport}>
                Generar Informe con Progreso Actual
              </AcademyButton>
            </div>
          ) : (
            <>
              <div
                style={{ borderBottom: '1px solid var(--rl-border)' }}
                className="flex flex-wrap items-center justify-between gap-4 pb-4"
              >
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
                <AcademyButton
                  variant="secondary"
                  size="sm"
                  className="rtv-no-print"
                  onClick={() => typeof window !== 'undefined' && window.print()}
                >
                  Imprimir / Guardar PDF
                </AcademyButton>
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
      )}
    </div>
  );
};
