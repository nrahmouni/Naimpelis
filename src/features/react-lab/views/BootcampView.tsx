import React, { useEffect, useMemo, useRef, useState } from 'react';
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
} from '../data/bootcampCurriculum';
import {
  buildBootcampFinalReport,
  computeBootcampSessionScores,
  evaluateCodeExecutionOutcome,
  evaluateFormalQuiz,
  evaluateWrittenRubric,
} from '../engine/evaluationEngine';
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

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${String(m).padStart(2, '0')}m ${String(r).padStart(2, '0')}s`;
}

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
  const [sectionTab, setSectionTab] = useState<'theory' | 'activities'>('theory');
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [topicFilter, setTopicFilter] = useState<string>('');
  const [hintsShown, setHintsShown] = useState<number>(0);

  // Local working inputs for the selected activity
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [writtenAnswer, setWrittenAnswer] = useState<string>('');
  const [codeFiles, setCodeFiles] = useState<Record<string, string>>({});
  const [activeCodeFile, setActiveCodeFile] = useState<string>('domain/orders.ts');
  const [runningSandbox, setRunningSandbox] = useState<boolean>(false);
  const [localError, setLocalError] = useState<string | null>(null);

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

  const activeActivity: BootcampActivitySpec = useMemo(() => {
    const preferred =
      selectedActivityId ||
      sessionRecord.currentActivityId ||
      sessionSpec.activities[0]?.id;
    return (
      sessionSpec.activities.find((a) => a.id === preferred) ||
      sessionSpec.activities[0]!
    );
  }, [selectedActivityId, sessionRecord.currentActivityId, sessionSpec.activities]);

  // Load saved work when switching activity
  useEffect(() => {
    const saved = sessionRecord.activities?.[activeActivity.id];
    setHintsShown(0);
    setLocalError(null);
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
              { id: enrollmentId, enrolledAt: now, completedAt: null, active: true, finalScore: null, updatedAt: now },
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

  const handleSubmitQuizActivity = () => {
    if (!activeActivity.quizQuestions) return;
    if (Object.keys(quizAnswers).length < activeActivity.quizQuestions.length) {
      setLocalError('Responde todas las preguntas antes de enviar la evaluación.');
      return;
    }
    setLocalError(null);
    const evaluation = evaluateFormalQuiz(activeActivity.quizQuestions, quizAnswers, 65);
    recordActivityOutcome(activeActivity, evaluation, {
      lastSelectedOptions: { ...quizAnswers },
    });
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
            ? { ...e, completedAt: report.generatedAt, finalScore: report.overallScore, updatedAt: report.generatedAt }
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

  const visibleLessons: BootcampTopicLesson[] = useMemo(() => {
    const base = [
      ...sessionSpec.topics,
      ...(sessionSpec.stateManagement30Topics || []),
      ...(sessionSpec.softwareArchitecture24Topics || []),
    ];
    if (!topicFilter.trim()) return base;
    const q = topicFilter.toLowerCase();
    return base.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        String(t.number || '').includes(q)
    );
  }, [sessionSpec, topicFilter]);

  const completedSessionsCount = BOOTCAMP_SESSIONS.filter(
    (s) => bootcamp.sessions?.[String(s.day)]?.passed
  ).length;

  const latestReport = bootcamp.finalReports?.[0] || null;

  return (
    <div className="space-y-6" data-testid="bootcamp-view">
      {/* Header Bar */}
      <div className="rl-card rounded-2xl p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-violet-500/40 bg-violet-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-violet-300">
                BOOTCAMP INTENSIVO · 6 SESIONES (21H)
              </span>
              <span className="rounded-md border border-slate-700/60 bg-slate-900/80 px-2.5 py-0.5 font-mono text-[11px] text-slate-300">
                {completedSessionsCount}/6 sesiones aprobadas
              </span>
            </div>
            <h1 className="mt-2 text-xl font-bold tracking-tight text-slate-50 md:text-2xl">
              Bootcamp de Entrevistas Técnicas — De Fundamentos a Arquitectura Senior
            </h1>
            <p className="mt-1 max-w-3xl text-xs text-slate-400">
              Cada sesión exige ~3h 30m (60m teoría + 120m práctica en sandbox/diseño + 30m examen formal + revisión).
              Teoría y práctica se evalúan por separado y nada se marca completado sin superar rúbrica o tests reales.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('overview')}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                viewMode === 'overview'
                  ? 'bg-violet-600 text-white'
                  : 'border border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'
              }`}
            >
              Roadmap 6 Días
            </button>
            {bootcamp.enrolled && (
              <button
                type="button"
                onClick={() => setViewMode('session')}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  viewMode === 'session'
                    ? 'bg-violet-600 text-white'
                    : 'border border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'
                }`}
              >
                Sesión {selectedDay} Activa
              </button>
            )}
            {latestReport && (
              <button
                type="button"
                onClick={() => setViewMode('report')}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  viewMode === 'report'
                    ? 'bg-emerald-600 text-white'
                    : 'border border-emerald-700/60 bg-emerald-950/50 text-emerald-300'
                }`}
              >
                Informe Final ({latestReport.overallScore}/100)
              </button>
            )}
          </div>
        </div>
      </div>

      {/* OVERVIEW / ROADMAP */}
      {viewMode === 'overview' && (
        <div className="space-y-5">
          <div className="rl-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-100">
                {bootcamp.enrolled
                  ? `Inscripción activa · Sesión actual: Día ${bootcamp.activeSessionDay || 1}`
                  : 'Listo para inscribirte al Bootcamp de 6 días'}
              </div>
              <p className="text-xs text-slate-400">
                Regla de avance transparente: completa cada sesión con puntuación global &ge; 65/100 (teoría, práctica en sandbox y examen formal &ge; 60) para desbloquear la siguiente.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!bootcamp.enrolled ? (
                <button
                  type="button"
                  data-testid="bootcamp-enroll-btn"
                  onClick={() => handleEnrollOrRestart(false)}
                  className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500"
                >
                  Comenzar Bootcamp (Desbloquear Día 1)
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDay(bootcamp.activeSessionDay || 1);
                      setViewMode('session');
                    }}
                    className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500"
                  >
                    Reanudar Sesión {bootcamp.activeSessionDay || 1}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEnrollOrRestart(true)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
                  >
                    Nueva Convocatoria (Conserva Historial)
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {BOOTCAMP_SESSIONS.map((ses) => {
              const rec = bootcamp.sessions?.[String(ses.day)];
              const unlocked = Boolean(rec?.unlocked);
              const passed = Boolean(rec?.passed);
              return (
                <article
                  key={ses.day}
                  className={`rl-card rounded-2xl p-5 flex flex-col justify-between gap-4 ${
                    unlocked ? 'border-slate-700/80' : 'opacity-80'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-cyan-300">
                        SESIÓN {ses.day} · {ses.targetMinutes}m
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-mono ${
                          passed
                            ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-700/50'
                            : unlocked
                              ? 'bg-violet-950/70 text-violet-300 border border-violet-700/50'
                              : 'bg-slate-900 text-slate-400 border border-slate-800'
                        }`}
                      >
                        {passed ? 'Aprobada' : unlocked ? 'Desbloqueada' : 'Bloqueada'}
                      </span>
                    </div>
                    <h2 className="mt-2 text-sm font-bold text-slate-100">{ses.title}</h2>
                    <p className="mt-1 text-xs text-slate-400">{ses.subtitle}</p>
                    <ul className="mt-3 space-y-1 text-[11px] text-slate-300">
                      {ses.objectives.slice(0, 3).map((obj, idx) => (
                        <li key={idx} className="flex gap-1.5">
                          <span className="text-cyan-400">•</span>
                          <span>{obj}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-3 border-t border-slate-800/80 pt-3">
                    <div className="grid grid-cols-3 gap-2 text-center font-mono text-[11px]">
                      <div className="rounded bg-slate-900/90 p-1.5">
                        <div className="text-slate-400">Teoría</div>
                        <div className="text-slate-100 font-semibold">
                          {rec?.theoryScore ?? '—'}
                        </div>
                      </div>
                      <div className="rounded bg-slate-900/90 p-1.5">
                        <div className="text-slate-400">Práctica</div>
                        <div className="text-slate-100 font-semibold">
                          {rec?.practiceScore ?? '—'}
                        </div>
                      </div>
                      <div className="rounded bg-slate-900/90 p-1.5">
                        <div className="text-slate-400">Examen</div>
                        <div className="text-slate-100 font-semibold">
                          {rec?.examScore ?? '—'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!unlocked}
                      onClick={() => {
                        setSelectedDay(ses.day);
                        setViewMode('session');
                      }}
                      className={`w-full rounded-lg px-3 py-2 text-xs font-semibold transition ${
                        unlocked
                          ? 'bg-slate-100 text-slate-950 hover:bg-white'
                          : 'cursor-not-allowed border border-slate-800 bg-slate-900 text-slate-500'
                      }`}
                    >
                      {unlocked
                        ? passed
                          ? 'Repasar / Mejorar Nota'
                          : 'Entrar a la Sesión'
                        : ses.unlockRuleText}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* ACTIVE SESSION WORKSPACE */}
      {viewMode === 'session' && (
        <div className="space-y-5">
          {/* Day Switcher & Session Metrics Strip */}
          <div className="rl-card rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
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
                      className={`rounded-lg px-3 py-1.5 font-mono text-xs font-semibold transition ${
                        isCurrent
                          ? 'bg-violet-600 text-white'
                          : isUnlocked
                            ? 'border border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'
                            : 'cursor-not-allowed border border-slate-800/80 bg-slate-950 text-slate-600'
                      }`}
                    >
                      Día {s.day} {rec?.passed ? '✓' : isUnlocked ? '' : '🔒'}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
                <span className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 tabular-nums">
                  Tiempo sesión: {formatDuration(sessionRecord.timeSpentSec || 0)} / {sessionSpec.targetMinutes}m
                </span>
                <button
                  type="button"
                  onClick={togglePauseSession}
                  className="rounded border border-amber-600/50 bg-amber-950/40 px-3 py-1 text-amber-200 hover:bg-amber-900/50"
                >
                  {sessionRecord.paused ? 'Reanudar Temporizador' : 'Pausar Sesión'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-xs">
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                <div className="text-[11px] text-slate-400">Conocimiento Teórico</div>
                <div className="mt-1 text-lg font-bold text-cyan-300 tabular-nums">
                  {sessionRecord.theoryScore !== null ? `${sessionRecord.theoryScore}/100` : 'Pendiente'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                <div className="text-[11px] text-slate-400">Desempeño Práctico</div>
                <div className="mt-1 text-lg font-bold text-violet-300 tabular-nums">
                  {sessionRecord.practiceScore !== null ? `${sessionRecord.practiceScore}/100` : 'Pendiente'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                <div className="text-[11px] text-slate-400">Examen Formal</div>
                <div className="mt-1 text-lg font-bold text-amber-300 tabular-nums">
                  {sessionRecord.examScore !== null ? `${sessionRecord.examScore}/100` : 'Pendiente'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                <div className="text-[11px] text-slate-400">Nota Global Sesión</div>
                <div
                  className={`mt-1 text-lg font-bold tabular-nums ${
                    sessionRecord.passed ? 'text-emerald-400' : 'text-slate-100'
                  }`}
                >
                  {sessionRecord.overallScore !== null ? `${sessionRecord.overallScore}/100` : '—'}
                </div>
              </div>
            </div>

            {/* Session sub-navigation: Theory Curriculum vs Practice & Formal Exam */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSectionTab('theory')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                    sectionTab === 'theory'
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Teoría y Currículo ({visibleLessons.length} módulos)
                </button>
                <button
                  type="button"
                  onClick={() => setSectionTab('activities')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                    sectionTab === 'activities'
                      ? 'bg-violet-500/20 text-violet-200 border border-violet-500/50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Prácticas y Examen Formal ({sessionSpec.activities.length})
                </button>
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                Distribución: {sessionSpec.breakdown.theoryMin}m teoría · {sessionSpec.breakdown.practiceMin}m práctica · {sessionSpec.breakdown.examMin}m examen
              </div>
            </div>
          </div>

          {/* THEORY CURRICULUM PANEL */}
          {sectionTab === 'theory' && (
            <div className="space-y-4">
              <div className="rl-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-300">
                  {sessionSpec.day === 3 && 'Incluye el currículo obligatorio de 30 temas de Gestión de Estado.'}
                  {sessionSpec.day === 4 && 'Incluye el currículo obligatorio de 24 temas de Arquitectura de Software.'}
                  {sessionSpec.day !== 3 && sessionSpec.day !== 4 && sessionSpec.subtitle}
                </div>
                <input
                  type="search"
                  value={topicFilter}
                  onChange={(e) => setTopicFilter(e.target.value)}
                  placeholder="Filtrar temas..."
                  aria-label="Filtrar temas de la sesión"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {visibleLessons.map((lesson) => (
                  <article
                    key={lesson.id}
                    className="rl-card rounded-xl p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-bold text-slate-100">
                        {lesson.number ? `#${String(lesson.number).padStart(2, '0')} ` : ''}
                        {lesson.title}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{lesson.summary}</p>
                    <ul className="space-y-1 pt-1">
                      {lesson.keyTakeaways.map((tip, idx) => (
                        <li key={idx} className="text-[11px] text-cyan-300/90 flex gap-1.5">
                          <span>✓</span>
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* PRACTICE + EXAM WORKSPACE */}
          {sectionTab === 'activities' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left Sidebar: Activities list */}
              <aside className="lg:col-span-4 space-y-2">
                {sessionSpec.activities.map((act) => {
                  const rec = sessionRecord.activities?.[act.id];
                  const isActive = act.id === activeActivity.id;
                  return (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => setSelectedActivityId(act.id)}
                      className={`w-full rounded-xl border p-3.5 text-left transition ${
                        isActive
                          ? 'border-violet-500 bg-violet-950/30'
                          : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                          {act.phase === 'exam' ? 'EXAMEN FORMAL' : act.phase === 'theory' ? 'TEORÍA' : 'PRÁCTICA'} · {act.estimatedMinutes}m
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                            rec?.status === 'passed'
                              ? 'bg-emerald-950 text-emerald-300'
                              : rec?.status === 'needs_review'
                                ? 'bg-amber-950 text-amber-300'
                                : 'bg-slate-900 text-slate-400'
                          }`}
                        >
                          {rec?.score !== null && rec?.score !== undefined
                            ? `${rec.score}/100`
                            : 'Pendiente'}
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-slate-100">{act.title}</div>
                      <div className="mt-1 text-[11px] text-slate-400">{act.competencyTag}</div>
                    </button>
                  );
                })}

                {selectedDay === 6 && (
                  <div className="rl-card rounded-xl p-4 space-y-2 border-emerald-700/40">
                    <div className="text-xs font-bold text-emerald-300">Informe Final de Graduación</div>
                    <p className="text-[11px] text-slate-400">
                      Calcula tu informe de 14 dimensiones combinando el rendimiento real de las 6 sesiones.
                    </p>
                    <button
                      type="button"
                      onClick={handleGenerateFinalReport}
                      className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      Emitir Informe Final (14 Dimensiones)
                    </button>
                  </div>
                )}
              </aside>

              {/* Main Activity Interactive Area */}
              <section className="lg:col-span-8 rl-card rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
                  <div>
                    <div className="font-mono text-[11px] text-cyan-300">
                      {activeActivity.competencyTag} · {activeActivity.estimatedMinutes} min estimados
                      {strictNoSpoilerActive ? ' · MODO SIN SPOILERS' : ''}
                    </div>
                    <h2 className="mt-1 text-base font-bold text-slate-50">{activeActivity.title}</h2>
                  </div>
                  {!strictNoSpoilerActive && activeActivity.hints.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setHintsShown((h) => Math.min(activeActivity.hints.length, h + 1))
                      }
                      className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
                    >
                      Pista ({hintsShown}/{activeActivity.hints.length})
                    </button>
                  )}
                </div>

                <p className="text-xs text-slate-200 leading-relaxed">{activeActivity.prompt}</p>
                <ul className="space-y-1 text-xs text-slate-400">
                  {activeActivity.instructions.map((ins, i) => (
                    <li key={i}>• {ins}</li>
                  ))}
                </ul>

                {!strictNoSpoilerActive && hintsShown > 0 && (
                  <div className="rounded-xl border border-amber-700/40 bg-amber-950/30 p-3 space-y-1 text-xs text-amber-200">
                    {activeActivity.hints.slice(0, hintsShown).map((hint, idx) => (
                      <div key={idx}>Pista {idx + 1}: {hint}</div>
                    ))}
                  </div>
                )}

                {localError && (
                  <div className="rounded-lg border border-red-700/60 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                    {localError}
                  </div>
                )}

                {/* KIND: QUIZ */}
                {activeActivity.kind === 'quiz' && activeActivity.quizQuestions && (
                  <div className="space-y-4">
                    {activeActivity.quizQuestions.map((q, qIdx) => (
                      <div key={q.id} className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 space-y-2.5">
                        <div className="text-xs font-semibold text-slate-100">
                          {qIdx + 1}. {q.prompt}
                        </div>
                        <div className="space-y-1.5">
                          {q.options.map((opt) => {
                            const selected = quizAnswers[q.id] === opt.id;
                            const showResult = Boolean(currentActivityState?.lastEvaluation) && !strictNoSpoilerActive;
                            const isCorrect = opt.id === q.correctOptionId;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  setQuizAnswers((prev) => ({ ...prev, [q.id]: opt.id }))
                                }
                                className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition ${
                                  showResult && isCorrect
                                    ? 'border-emerald-600 bg-emerald-950/50 text-emerald-200'
                                    : selected
                                      ? 'border-violet-500 bg-violet-950/50 text-slate-100'
                                      : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-600'
                                }`}
                              >
                                <span className="font-mono font-bold mr-2">{opt.id.toUpperCase()}.</span>
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={handleSubmitQuizActivity}
                      className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500"
                    >
                      Enviar Evaluación
                    </button>
                  </div>
                )}

                {/* KIND: WRITTEN / STATE DECISION / ARCHITECTURE */}
                {(activeActivity.kind === 'written' ||
                  activeActivity.kind === 'state-decision' ||
                  activeActivity.kind === 'architecture') && (
                  <div className="space-y-3">
                    <textarea
                      value={writtenAnswer}
                      onChange={(e) => setWrittenAnswer(e.target.value)}
                      rows={9}
                      placeholder={activeActivity.writtenPlaceholder || 'Redacta tu respuesta técnica justificada...'}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-sans text-xs text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="font-mono text-[11px] text-slate-400">
                        Palabras escritas: {writtenAnswer.trim() ? writtenAnswer.trim().split(/\s+/).length : 0}
                      </span>
                      <button
                        type="button"
                        onClick={handleSubmitWrittenActivity}
                        className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500"
                      >
                        Evaluar Respuesta según Rúbrica
                      </button>
                    </div>
                  </div>
                )}

                {/* KIND: CODING SANDBOX */}
                {activeActivity.kind === 'coding' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        {Object.keys(codeFiles).map((fname) => (
                          <button
                            key={fname}
                            type="button"
                            onClick={() => setActiveCodeFile(fname)}
                            className={`rounded-md px-2.5 py-1 font-mono text-[11px] ${
                              activeCodeFile === fname
                                ? 'bg-slate-100 text-slate-950 font-semibold'
                                : 'border border-slate-800 bg-slate-900 text-slate-300'
                            }`}
                          >
                            {fname}
                          </button>
                        ))}
                      </div>
                      {!strictNoSpoilerActive && activeActivity.referenceFiles && (
                        <button
                          type="button"
                          onClick={() => {
                            const ref = activeActivity.referenceFiles!;
                            setCodeFiles(ref);
                            void handleRunCodingActivity(ref);
                          }}
                          className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:border-slate-500"
                        >
                          Cargar Referencia y Verificar
                        </button>
                      )}
                    </div>

                    <textarea
                      value={codeFiles[activeCodeFile] || ''}
                      onChange={(e) =>
                        setCodeFiles((prev) => ({ ...prev, [activeCodeFile]: e.target.value }))
                      }
                      rows={13}
                      spellCheck={false}
                      className="w-full rounded-xl border border-slate-700 bg-[#070A0F] p-3 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                    />

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={runningSandbox}
                        onClick={() => void handleRunCodingActivity()}
                        className="rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-60"
                      >
                        {runningSandbox ? 'Ejecutando Sandbox...' : 'Ejecutar Tests en Sandbox'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCodeFiles(activeActivity.starterFiles || {})}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300"
                      >
                        Reiniciar Código Inicial
                      </button>
                    </div>
                    <div ref={sandboxHostRef} className="hidden" aria-hidden="true" />
                  </div>
                )}

                {/* Evaluation Feedback Panel */}
                {currentActivityState?.lastEvaluation && (
                  <div
                    className={`rounded-xl border p-4 space-y-3 ${
                      currentActivityState.lastEvaluation.passed
                        ? 'border-emerald-700/60 bg-emerald-950/25'
                        : 'border-amber-700/60 bg-amber-950/25'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-100">
                        Resultado de Evaluación ({currentActivityState.lastEvaluation.source})
                      </div>
                      <span
                        className={`font-mono text-xs font-bold ${
                          currentActivityState.lastEvaluation.passed
                            ? 'text-emerald-300'
                            : 'text-amber-300'
                        }`}
                      >
                        {currentActivityState.lastEvaluation.score}/100 ·{' '}
                        {currentActivityState.lastEvaluation.passed ? 'APROBADO' : 'MEJORABLE'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-200">
                      {currentActivityState.lastEvaluation.explanation}
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {currentActivityState.lastEvaluation.dimensions.map((d) => (
                        <div
                          key={d.dimension}
                          className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 text-[11px]"
                        >
                          <div className="flex justify-between font-semibold text-slate-200">
                            <span>{d.dimension}</span>
                            <span className="font-mono">{d.score}/100</span>
                          </div>
                          <div className="mt-1 text-slate-400">{d.feedback}</div>
                        </div>
                      ))}
                    </div>
                    {currentActivityState.lastEvaluation.suggestions.length > 0 && (
                      <ul className="space-y-1 text-[11px] text-amber-200">
                        {currentActivityState.lastEvaluation.suggestions.map((s, i) => (
                          <li key={i}>→ {s}</li>
                        ))}
                      </ul>
                    )}
                    {(currentActivityState.attemptHistory?.length || 0) > 0 && (
                      <div className="border-t border-slate-800/80 pt-2 text-[11px] text-slate-400 font-mono">
                        Últimos intentos:{' '}
                        {currentActivityState.attemptHistory!
                          .slice(0, 4)
                          .map((a) => `${a.score}/100`)
                          .join(' · ')}
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      {/* FINAL REPORT VIEW (14 COMPETENCIES) */}
      {viewMode === 'report' && (
        <div className="rl-card rounded-2xl p-6 space-y-5">
          {!latestReport ? (
            <div className="text-center py-8 space-y-3">
              <div className="text-sm font-semibold text-slate-200">
                Aún no has generado el Informe Final del Bootcamp.
              </div>
              <p className="text-xs text-slate-400">
                Completa el Examen Final de la Sesión 6 para calcular tu evaluación en 14 dimensiones.
              </p>
              <button
                type="button"
                onClick={handleGenerateFinalReport}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Generar Informe con Progreso Actual
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <div className="font-mono text-xs text-cyan-300">INFORME FINAL DEL BOOTCAMP</div>
                  <h2 className="mt-1 text-xl font-bold text-slate-50">
                    Puntuación Global: {latestReport.overallScore}/100 ·{' '}
                    {latestReport.passed ? 'APTO NIVEL ENTREVISTA' : 'EN PROGRESO DE REFUERZO'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Tiempo total registrado: {formatDuration(latestReport.timeSpentSec)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => typeof window !== 'undefined' && window.print()}
                  className="rtv-no-print rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-100 hover:border-slate-500"
                >
                  Imprimir / Guardar PDF
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {Object.entries(latestReport.competencyScores).map(([label, score]) => (
                  <div
                    key={label}
                    className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-1.5"
                  >
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-200">{label}</span>
                      <span className="font-mono font-bold text-cyan-300">{score}/100</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
                      <div
                        className={`h-full ${
                          score >= 75 ? 'bg-emerald-500' : score >= 60 ? 'bg-amber-500' : 'bg-red-500'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-emerald-800/40 bg-emerald-950/20 p-4 space-y-2">
                  <div className="text-xs font-bold text-emerald-300">Fortalezas Detectadas</div>
                  <ul className="space-y-1 text-xs text-slate-200">
                    {latestReport.strengths.map((s, i) => (
                      <li key={i}>• {s}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-amber-800/40 bg-amber-950/20 p-4 space-y-2">
                  <div className="text-xs font-bold text-amber-300">Áreas de Mejora</div>
                  <ul className="space-y-1 text-xs text-slate-200">
                    {latestReport.weaknesses.map((w, i) => (
                      <li key={i}>• {w}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-cyan-800/40 bg-cyan-950/20 p-4 space-y-2">
                  <div className="text-xs font-bold text-cyan-300">Próximos Pasos Recomendados</div>
                  <ul className="space-y-1 text-xs text-slate-200">
                    {latestReport.nextSteps.map((n, i) => (
                      <li key={i}>• {n}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
