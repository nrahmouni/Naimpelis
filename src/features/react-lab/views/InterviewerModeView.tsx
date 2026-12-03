import React, { useEffect, useMemo, useState } from 'react';
import type {
  ActiveMockInterviewState,
  MockInterviewAttemptRecord,
  ReactLabPersistedState,
} from '../../../shared/reactLabMerge';
import {
  CONTROLLED_INTERVIEW_SCENARIOS,
  INTERVIEWER_PERSONAS,
  MOCK_INTERVIEW_TRACKS,
  createInterviewSession,
  evaluateCandidateTurn,
  evaluateMockInterviewAttempt,
  type EvaluationVerdict,
  type InterviewSession,
  type InterviewerPersonaId,
  type MockInterviewTrackId,
} from '../engine/interviewerEngine';
import { withLearningActivity, withStudyTimeAdded } from '../hooks/useReactLabSync';

interface InterviewerModeViewProps {
  labState?: ReactLabPersistedState;
  updateLabState?: (
    updater: (prev: ReactLabPersistedState) => ReactLabPersistedState,
    opts?: { syncCloud?: boolean; immediate?: boolean }
  ) => void;
}

const VERDICT_BADGES: Record<EvaluationVerdict, { label: string; bg: string; text: string }> = {
  correct: {
    label: 'Respuesta Correcta',
    bg: 'bg-emerald-950/70 border-emerald-700/50',
    text: 'text-emerald-300',
  },
  partial: {
    label: 'Parcialmente Correcta',
    bg: 'bg-amber-950/70 border-amber-700/50',
    text: 'text-amber-300',
  },
  incorrect: {
    label: 'Respuesta Incorrecta',
    bg: 'bg-red-950/70 border-red-700/50',
    text: 'text-red-300',
  },
  overengineered: {
    label: 'Técnicamente Válida pero Innecesariamente Compleja',
    bg: 'bg-purple-950/70 border-purple-700/50',
    text: 'text-purple-300',
  },
};

function formatCountdown(remainingSec: number): string {
  const s = Math.max(0, Math.floor(remainingSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export const InterviewerModeView: React.FC<InterviewerModeViewProps> = ({
  labState,
  updateLabState,
}) => {
  const [subMode, setSubMode] = useState<'simulator' | 'conversational'>('simulator');

  // --- Structured Timed Mock Interview Simulator State ---
  const activeMock = labState?.activeMockInterview || null;
  const [selectedTrackId, setSelectedTrackId] = useState<MockInterviewTrackId>(
    (activeMock?.trackId as MockInterviewTrackId) || 'mixed-senior'
  );
  const [selectedDuration, setSelectedDuration] = useState<30 | 45 | 60>(
    activeMock?.durationMin || 45
  );
  const [simPersonaId, setSimPersonaId] = useState<InterviewerPersonaId>(
    (activeMock?.personaId as InterviewerPersonaId) || 'strict-senior'
  );
  const [localActiveMock, setLocalActiveMock] = useState<ActiveMockInterviewState | null>(activeMock);
  const [latestSubmittedReport, setLatestSubmittedReport] = useState<MockInterviewAttemptRecord | null>(
    labState?.mockInterviews?.[0] || null
  );

  useEffect(() => {
    if (activeMock) setLocalActiveMock(activeMock);
  }, [activeMock]);

  const currentTrack = useMemo(
    () =>
      MOCK_INTERVIEW_TRACKS.find(
        (t) => t.id === ((localActiveMock?.trackId as MockInterviewTrackId) || selectedTrackId)
      ) || MOCK_INTERVIEW_TRACKS[0]!,
    [localActiveMock?.trackId, selectedTrackId]
  );

  // Active Mock Timer
  useEffect(() => {
    if (!localActiveMock || localActiveMock.paused) return undefined;
    const id = setInterval(() => {
      const now = Date.now();
      setLocalActiveMock((prev) => {
        if (!prev || prev.paused) return prev;
        return {
          ...prev,
          accumulatedElapsedSec: prev.accumulatedElapsedSec + 1,
          updatedAt: now,
        };
      });
    }, 1000);
    return () => clearInterval(id);
  }, [localActiveMock?.id, localActiveMock?.paused]);

  // Periodically flush activeMock progress into persisted state
  useEffect(() => {
    if (!localActiveMock || !updateLabState) return undefined;
    const id = setInterval(() => {
      updateLabState(
        (prev) => ({
          ...withStudyTimeAdded(prev, 15, `mock:${localActiveMock.trackId}`),
          activeMockInterview: localActiveMock,
        }),
        { syncCloud: false }
      );
    }, 15_000);
    return () => clearInterval(id);
  }, [localActiveMock, updateLabState]);

  const handleStartTimedMock = () => {
    const now = Date.now();
    const fresh: ActiveMockInterviewState = {
      id: `mock-${now}`,
      trackId: selectedTrackId,
      durationMin: selectedDuration,
      personaId: simPersonaId,
      startedAt: now,
      accumulatedElapsedSec: 0,
      paused: false,
      currentIndex: 0,
      answers: {},
      updatedAt: now,
    };
    setLocalActiveMock(fresh);
    setLatestSubmittedReport(null);
    updateLabState?.(
      (prev) => ({
        ...prev,
        activeMockInterview: fresh,
      }),
      { immediate: true }
    );
  };

  const handleTogglePauseMock = () => {
    if (!localActiveMock) return;
    const next: ActiveMockInterviewState = {
      ...localActiveMock,
      paused: !localActiveMock.paused,
      updatedAt: Date.now(),
    };
    setLocalActiveMock(next);
    updateLabState?.((prev) => ({ ...prev, activeMockInterview: next }), { immediate: true });
  };

  const handleUpdateMockAnswer = (questionId: string, patch: { text?: string; code?: string }) => {
    if (!localActiveMock) return;
    const prevAns = localActiveMock.answers[questionId] || { text: '', code: '', updatedAt: Date.now() };
    const next: ActiveMockInterviewState = {
      ...localActiveMock,
      answers: {
        ...localActiveMock.answers,
        [questionId]: {
          text: patch.text ?? prevAns.text,
          code: patch.code ?? prevAns.code,
          updatedAt: Date.now(),
        },
      },
      updatedAt: Date.now(),
    };
    setLocalActiveMock(next);
  };

  const handleSubmitTimedMock = () => {
    if (!localActiveMock) return;
    const persona =
      INTERVIEWER_PERSONAS[localActiveMock.personaId as InterviewerPersonaId] ||
      INTERVIEWER_PERSONAS['strict-senior'];
    const evalResult = evaluateMockInterviewAttempt(
      currentTrack,
      persona,
      localActiveMock.answers
    );
    const now = Date.now();
    const report: MockInterviewAttemptRecord = {
      id: localActiveMock.id,
      trackId: localActiveMock.trackId,
      durationMin: localActiveMock.durationMin,
      personaId: localActiveMock.personaId,
      startedAt: localActiveMock.startedAt,
      completedAt: now,
      timeSpentSec: localActiveMock.accumulatedElapsedSec,
      score: evalResult.overallScore,
      dimensions: evalResult.dimensions,
      strengths: evalResult.strengths,
      gaps: evalResult.gaps,
      answersSummary: evalResult.answersSummary,
      updatedAt: now,
    };
    setLatestSubmittedReport(report);
    setLocalActiveMock(null);

    updateLabState?.(
      (prev) => {
        const withEvent = withLearningActivity(prev, {
          kind: 'mock_interview',
          targetId: report.trackId,
          title: `Mock Interview · ${currentTrack.label} (${report.durationMin}m)`,
          score: report.score,
          durationSec: report.timeSpentSec,
          passed: report.score >= 65,
          detail: `Evaluado con ${persona.name} · ${report.score}/100`,
        });
        return {
          ...withEvent,
          mockInterviews: [report, ...(withEvent.mockInterviews || [])].slice(0, 40),
          activeMockInterview: null,
          tombstones: {
            ...(withEvent.tombstones || {}),
            [`mock:${report.id}`]: now,
          },
        };
      },
      { immediate: true }
    );
  };

  // --- Conversational Dialogue State (Preserved) ---
  const [selectedPersonaId, setSelectedPersonaId] = useState<InterviewerPersonaId>('friendly-mid');
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    CONTROLLED_INTERVIEW_SCENARIOS[0]!.id
  );
  const [session, setSession] = useState<InterviewSession>(() =>
    createInterviewSession('friendly-mid', CONTROLLED_INTERVIEW_SCENARIOS[0]!.id)
  );
  const [candidateText, setCandidateText] = useState<string>('');
  const [candidateCode, setCandidateCode] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [showCodeInput, setShowCodeInput] = useState<boolean>(false);

  const handleStartNewSession = (personaId: InterviewerPersonaId, scenarioId: string) => {
    setSelectedPersonaId(personaId);
    setSelectedScenarioId(scenarioId);
    setSession(createInterviewSession(personaId, scenarioId));
    setCandidateText('');
    setCandidateCode('');
  };

  const handleSendResponse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!candidateText.trim() && !candidateCode.trim()) return;
    setIsSubmitting(true);
    try {
      const { session: nextSession } = evaluateCandidateTurn(session, candidateText, candidateCode);
      setSession(nextSession);
      setCandidateText('');
      setCandidateCode('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const completedHistory = labState?.mockInterviews || [];

  return (
    <div className="space-y-6" data-testid="mock-interview-view">
      {/* Header */}
      <div className="rl-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span className="rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-0.5 font-semibold text-cyan-300">
              MOCK INTERVIEW SIMULATOR
            </span>
            <span className="text-slate-400">
              Simulador estructurado autoevaluado · Sin spoilers antes del envío
            </span>
          </div>
          <h1 className="mt-1.5 text-lg font-bold tracking-tight text-slate-50">
            Simulador de Entrevistas Técnicas (30 / 45 / 60 min · 8 Especialidades)
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Entrena en modo simulacro cronometrado con pausa/reanudación persistente y reporte por rúbrica, o practica diálogo guiado por turnos.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSubMode('simulator')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
              subMode === 'simulator'
                ? 'bg-cyan-600 text-white'
                : 'border border-slate-700 bg-slate-900 text-slate-200'
            }`}
          >
            Simulacro Timed (8 Tracks)
          </button>
          <button
            type="button"
            onClick={() => setSubMode('conversational')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
              subMode === 'conversational'
                ? 'bg-cyan-600 text-white'
                : 'border border-slate-700 bg-slate-900 text-slate-200'
            }`}
          >
            Diálogo por Turnos (4 Casos)
          </button>
        </div>
      </div>

      {/* TIMED SIMULATOR MODE */}
      {subMode === 'simulator' && (
        <div className="space-y-5">
          {!localActiveMock ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-8 rl-card rounded-2xl p-5 space-y-5">
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    1. Selecciona Track de Entrevista
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {MOCK_INTERVIEW_TRACKS.map((track) => (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => setSelectedTrackId(track.id)}
                        className={`rounded-xl border p-3 text-left transition ${
                          selectedTrackId === track.id
                            ? 'border-cyan-500 bg-cyan-950/30'
                            : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-100">{track.label}</div>
                        <div className="mt-1 text-[11px] text-slate-400">{track.description}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-slate-800 pt-4">
                  <div className="space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      2. Duración Objetivo
                    </div>
                    <div className="flex gap-2">
                      {([30, 45, 60] as const).map((min) => (
                        <button
                          key={min}
                          type="button"
                          onClick={() => setSelectedDuration(min)}
                          className={`flex-1 rounded-lg border py-2 font-mono text-xs font-semibold ${
                            selectedDuration === min
                              ? 'border-cyan-500 bg-cyan-600 text-white'
                              : 'border-slate-700 bg-slate-900 text-slate-300'
                          }`}
                        >
                          {min} min
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      3. Estilo de Evaluador
                    </div>
                    <select
                      value={simPersonaId}
                      onChange={(e) => setSimPersonaId(e.target.value as InterviewerPersonaId)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                    >
                      {Object.values(INTERVIEWER_PERSONAS).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {p.role}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleStartTimedMock}
                  className="rounded-lg bg-cyan-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-cyan-500"
                >
                  Iniciar Simulacro ({selectedDuration} min · Sin Spoilers)
                </button>
              </div>

              <aside className="lg:col-span-4 rl-card rounded-2xl p-5 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Historial de Simulacros ({completedHistory.length})
                </div>
                {completedHistory.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Todavía no has completado ningún simulacro cronometrado. Inicia tu primera sesión para obtener métricas reales.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-[360px] overflow-y-auto">
                    {completedHistory.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setLatestSubmittedReport(item)}
                        className="w-full rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-left hover:border-slate-600"
                      >
                        <div className="flex justify-between font-mono text-[11px]">
                          <span className="text-cyan-300">{item.trackId}</span>
                          <span className={item.score >= 65 ? 'text-emerald-300' : 'text-amber-300'}>
                            {item.score}/100
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400">
                          {item.durationMin}m · {new Date(item.completedAt).toLocaleDateString()}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </aside>
            </div>
          ) : (
            <div className="rl-card rounded-2xl p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <span className="font-mono text-xs text-cyan-300">
                    SIMULACRO EN CURSO · {currentTrack.label}
                  </span>
                  <h2 className="text-base font-bold text-slate-50">
                    Pregunta {localActiveMock.currentIndex + 1} de {currentTrack.questions.length}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                  <span className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-amber-300 tabular-nums">
                    Restante:{' '}
                    {formatCountdown(
                      localActiveMock.durationMin * 60 - localActiveMock.accumulatedElapsedSec
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={handleTogglePauseMock}
                    className="rounded-lg border border-amber-700/50 bg-amber-950/30 px-3 py-1.5 text-amber-200"
                  >
                    {localActiveMock.paused ? 'Reanudar' : 'Pausar'}
                  </button>
                </div>
              </div>

              {currentTrack.questions.map((q, idx) => {
                const ans = localActiveMock.answers[q.id] || { text: '', code: '', updatedAt: 0 };
                return (
                  <div
                    key={q.id}
                    className={`space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 ${
                      idx === localActiveMock.currentIndex ? 'ring-1 ring-cyan-500/40' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] text-cyan-300">{q.category}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setLocalActiveMock((p) => (p ? { ...p, currentIndex: idx } : p))
                        }
                        className="text-[11px] text-slate-400 underline"
                      >
                        Enfocar sección
                      </button>
                    </div>
                    <h3 className="text-sm font-bold text-slate-100">{q.title}</h3>
                    <p className="text-xs text-slate-300">{q.prompt}</p>
                    <textarea
                      rows={4}
                      value={ans.text}
                      onChange={(e) => handleUpdateMockAnswer(q.id, { text: e.target.value })}
                      placeholder="Explica tu arquitectura, invariantes, complejidad y trade-offs..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-xs text-slate-100"
                    />
                    {q.requiresCode && (
                      <textarea
                        rows={6}
                        spellCheck={false}
                        value={ans.code}
                        onChange={(e) => handleUpdateMockAnswer(q.id, { code: e.target.value })}
                        placeholder="// Escribe tu implementación TypeScript/React aquí..."
                        className="w-full rounded-lg border border-slate-700 bg-[#070A0F] p-2.5 font-mono text-xs text-slate-100"
                      />
                    )}
                  </div>
                );
              })}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-400">
                  Evaluación sin spoilers: la rúbrica detallada y los puntos de mejora se muestran al enviar.
                </span>
                <button
                  type="button"
                  onClick={handleSubmitTimedMock}
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  Finalizar y Evaluar Entrevista
                </button>
              </div>
            </div>
          )}

          {latestSubmittedReport && !localActiveMock && (
            <div className="rl-card rounded-2xl p-5 space-y-4 border-emerald-700/40">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div>
                  <div className="font-mono text-[11px] text-emerald-300">REPORTE POST-ENTREVISTA</div>
                  <h3 className="text-base font-bold text-slate-50">
                    Track: {latestSubmittedReport.trackId} · Puntuación: {latestSubmittedReport.score}/100
                  </h3>
                </div>
                <span className="font-mono text-xs text-slate-400">
                  Tiempo invertido: {Math.round(latestSubmittedReport.timeSpentSec / 60)}m
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {Object.entries(latestSubmittedReport.dimensions).map(([dim, val]) => (
                  <div key={dim} className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-xs">
                    <div className="text-slate-400">{dim}</div>
                    <div className="mt-1 font-mono font-bold text-cyan-300">{val}/100</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
                <div className="rounded-xl border border-emerald-800/40 bg-emerald-950/20 p-3 space-y-1">
                  <div className="font-bold text-emerald-300">Fortalezas</div>
                  {latestSubmittedReport.strengths.map((s, i) => (
                    <div key={i} className="text-slate-200">• {s}</div>
                  ))}
                </div>
                <div className="rounded-xl border border-amber-800/40 bg-amber-950/20 p-3 space-y-1">
                  <div className="font-bold text-amber-300">Puntos a Reforzar</div>
                  {latestSubmittedReport.gaps.map((g, i) => (
                    <div key={i} className="text-slate-200">• {g}</div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* CONVERSATIONAL DIALOGUE MODE (Original Preserved) */}
      {subMode === 'conversational' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-950/80 p-5">
            <div>
              <h2 className="text-base font-semibold text-zinc-100">
                Diálogo Conversacional por Turnos
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                4 roles de evaluador con repreguntas de complejidad, restricciones extra y pruebas.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 font-mono text-xs text-zinc-300">
                Fase actual: {session.stage}
              </span>
              {session.finalScore !== undefined && (
                <span className="rounded-md border border-emerald-800/40 bg-emerald-950/50 px-3 py-1.5 font-mono text-xs font-semibold text-emerald-400">
                  Puntuación: {session.finalScore}/100
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Selecciona el Entrevistador:
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {(Object.keys(INTERVIEWER_PERSONAS) as InterviewerPersonaId[]).map((pid) => {
                  const p = INTERVIEWER_PERSONAS[pid];
                  const active = selectedPersonaId === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => handleStartNewSession(pid, selectedScenarioId)}
                      className={`rounded-lg border p-2.5 text-left transition-all ${
                        active
                          ? 'border-zinc-300 bg-zinc-900 shadow-sm'
                          : 'border-zinc-850 bg-zinc-950/60 hover:border-zinc-750'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${p.avatarColor}`} />
                        <span className="text-xs font-semibold text-zinc-200">{p.name}</span>
                      </div>
                      <div className="text-[11px] text-zinc-400">{p.role}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Escenario Técnico:
              </label>
              <div className="mt-2 space-y-2">
                {CONTROLLED_INTERVIEW_SCENARIOS.map((sc) => {
                  const active = selectedScenarioId === sc.id;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => handleStartNewSession(selectedPersonaId, sc.id)}
                      className={`w-full rounded-lg border p-2.5 text-left transition-all ${
                        active
                          ? 'border-zinc-300 bg-zinc-900'
                          : 'border-zinc-850 bg-zinc-950/60 hover:border-zinc-750'
                      }`}
                    >
                      <div className="text-xs font-semibold text-zinc-200">{sc.title}</div>
                      <div className="text-[11px] text-zinc-400">{sc.topic}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950 overflow-hidden">
            <div className="border-b border-zinc-800 bg-zinc-900/60 px-5 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${session.persona.avatarColor}`} />
                <span className="text-xs font-semibold text-zinc-200">{session.persona.name}</span>
              </div>
              <button
                type="button"
                onClick={() => handleStartNewSession(selectedPersonaId, selectedScenarioId)}
                className="text-xs text-zinc-400 hover:text-zinc-200 underline"
              >
                Reiniciar conversación
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[520px] overflow-y-auto">
              {session.transcript.map((msg) => {
                const isInterviewer = msg.sender === 'interviewer';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isInterviewer ? 'items-start' : 'items-end'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl p-4 text-xs leading-relaxed ${
                        isInterviewer
                          ? 'bg-zinc-900 text-zinc-200 border border-zinc-800'
                          : 'bg-zinc-100 text-zinc-950 font-medium'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-3 text-[10px] opacity-60">
                        <span>{isInterviewer ? session.persona.name : 'Tú (Candidato)'}</span>
                        <span>
                          {new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                      {msg.codeSnippet && (
                        <pre className="mt-3 overflow-x-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300 border border-zinc-800">
                          <code>{msg.codeSnippet}</code>
                        </pre>
                      )}
                      {msg.evaluation && (
                        <div className={`mt-3 rounded-lg border p-3 ${VERDICT_BADGES[msg.evaluation.verdict].bg}`}>
                          <div className="flex items-center justify-between">
                            <span className={`font-semibold text-[11px] ${VERDICT_BADGES[msg.evaluation.verdict].text}`}>
                              {VERDICT_BADGES[msg.evaluation.verdict].label}
                            </span>
                            <span className="font-mono text-[11px] text-zinc-300">
                              {msg.evaluation.score}/100 pts
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-zinc-300">{msg.evaluation.feedback}</p>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {session.stage !== 'completed' ? (
              <form onSubmit={handleSendResponse} className="border-t border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-300">Tu respuesta técnica:</span>
                  <button
                    type="button"
                    onClick={() => setShowCodeInput((s) => !s)}
                    className="text-xs text-zinc-400 hover:text-zinc-200 underline"
                  >
                    {showCodeInput ? 'Ocultar código' : '+ Añadir código'}
                  </button>
                </div>
                <textarea
                  value={candidateText}
                  onChange={(e) => setCandidateText(e.target.value)}
                  placeholder="Explica tu razonamiento..."
                  rows={3}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-200"
                />
                {showCodeInput && (
                  <textarea
                    value={candidateCode}
                    onChange={(e) => setCandidateCode(e.target.value)}
                    placeholder="// Código TypeScript / React..."
                    rows={4}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-200"
                  />
                )}
                <button
                  type="submit"
                  disabled={isSubmitting || (!candidateText.trim() && !candidateCode.trim())}
                  className="rounded-lg bg-zinc-100 px-5 py-2 text-xs font-semibold text-zinc-950 disabled:opacity-50"
                >
                  Enviar Respuesta
                </button>
              </form>
            ) : (
              <div className="border-t border-zinc-800 bg-zinc-900/80 p-5 text-center space-y-2">
                <div className="text-sm font-semibold text-zinc-100">
                  Entrevista Finalizada — {session.finalScore}/100
                </div>
                <p className="text-xs text-zinc-400">{session.scenario.referenceSummaryDebrief}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
