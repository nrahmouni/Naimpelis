import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createEmptyBootcampState,
  type BootcampActivityRecord,
  type BootcampSessionRecord,
  type ReactLabPersistedState,
} from '../../../shared/reactLabMerge';
import { AcademyButton } from '../components/ui';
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
import { computeBootcampDayStages } from '../engine/guidanceEngine';
import { stripBootcampSessionPrefix } from '../engine/navigationModel';
import type { LabExecutionController } from '../engine/sandboxRunner';
import type { CompilerDiagnostic, ConsoleLogEntry, TestCaseResult } from '../types';
import { withLearningActivity, withStudyTimeAdded } from '../hooks/useReactLabSync';
import { BootcampExamStage } from './bootcamp/BootcampExamStage';
import { BootcampOverview } from './bootcamp/BootcampOverview';
import { BootcampPracticeStage } from './bootcamp/BootcampPracticeStage';
import { BootcampReportView, BootcampReviewStage } from './bootcamp/BootcampReviewStage';
import { BootcampSessionHeader } from './bootcamp/BootcampSessionHeader';
import type { BootcampStageId } from './bootcamp/bootcampShared';
import { BootcampTheoryStage } from './bootcamp/BootcampTheoryStage';

interface BootcampViewProps {
  labState: ReactLabPersistedState;
  updateLabState: (
    updater: (prev: ReactLabPersistedState) => ReactLabPersistedState,
    opts?: { syncCloud?: boolean; immediate?: boolean }
  ) => void;
  executionController: LabExecutionController | null;
}

export const BootcampView: React.FC<BootcampViewProps> = memo(
  ({ labState, updateLabState, executionController }) => {
    const bootcamp = labState.bootcamp || createEmptyBootcampState();
    const [viewMode, setViewMode] = useState<'overview' | 'session' | 'report'>(() =>
      bootcamp.enrolled ? 'session' : 'overview'
    );
    const [selectedDay, setSelectedDay] = useState<1 | 2 | 3 | 4 | 5 | 6>(
      bootcamp.activeSessionDay || 1
    );
    const [activeStage, setActiveStage] = useState<BootcampStageId>('theory');
    const [showObjectives, setShowObjectives] = useState<boolean>(false);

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
      [bootcamp.enrolled, bootcamp.sessions, selectedDay]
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
      },
      [updateLabState]
    );

    const handleOpenDaySession = useCallback(
      (day: 1 | 2 | 3 | 4 | 5 | 6, recommendedStage: BootcampStageId) => {
        setSelectedDay(day);
        setSelectedActivityId(null);
        setActiveStage(recommendedStage);
        setViewMode('session');
      },
      []
    );

    const handleSelectDay = useCallback((day: 1 | 2 | 3 | 4 | 5 | 6) => {
      setSelectedDay(day);
      setSelectedActivityId(null);
    }, []);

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
    }, [bootcamp.sessions, updateLabState]);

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
      },
      [examActivities, practiceActivities, theoryActivities]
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

    const handleResolveActivity = useCallback((activityId: string, phase: BootcampStageId) => {
      setSelectedActivityId(activityId);
      setActiveStage(phase);
      if (phase === 'theory') setShowTheoryCheckpoint(true);
    }, []);

    const handleAdvanceNextDay = useCallback((nextDay: 1 | 2 | 3 | 4 | 5 | 6) => {
      setSelectedDay(nextDay);
      setSelectedActivityId(null);
      setActiveStage('theory');
    }, []);

    const currentActivityState = sessionRecord.activities?.[activeActivity.id];
    const strictNoSpoilerActive =
      Boolean(activeActivity.noSpoilerUntilSubmit || sessionSpec.noSpoilerExam) &&
      currentActivityState?.status !== 'passed';

    const completedSessionsCount = useMemo(
      () =>
        BOOTCAMP_SESSIONS.filter((s) => bootcamp.sessions?.[String(s.day)]?.passed).length,
      [bootcamp.sessions]
    );

    const latestReport = bootcamp.finalReports?.[0] || null;
    const cleanTitle = stripBootcampSessionPrefix(sessionSpec.title);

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

        {viewMode === 'overview' && (
          <BootcampOverview
            bootcamp={bootcamp}
            onEnrollOrRestart={handleEnrollOrRestart}
            onOpenDaySession={handleOpenDaySession}
          />
        )}

        {viewMode === 'session' && (
          <div className="space-y-5">
            <BootcampSessionHeader
              bootcampSessions={bootcamp.sessions}
              selectedDay={selectedDay}
              cleanTitle={cleanTitle}
              sessionSpec={sessionSpec}
              sessionRecord={sessionRecord}
              dayStages={dayStages}
              activeStage={activeStage}
              showObjectives={showObjectives}
              onTogglePause={togglePauseSession}
              onToggleObjectives={() => setShowObjectives((v) => !v)}
              onSelectDay={handleSelectDay}
              onSwitchStage={switchToStage}
            />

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
