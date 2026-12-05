import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActiveSimulacroState, ReactLabPersistedState } from '../../../shared/reactLabMerge';
import { AcademyButton, AcademyCard, StatusLabel } from '../reactLabCoreBundle';
import { VsCodeIdeWorkspace } from '../components/VsCodeIdeWorkspace';
import type { LabExecutionController } from '../engine/sandboxRunner';
import { withLearningActivity } from '../hooks/useReactLabSync';
import type {
  ChallengeScenario,
  CompilerDiagnostic,
  ConsoleLogEntry,
  TestCaseResult,
} from '../types';

interface Simulacro3hViewProps {
  challenges: ChallengeScenario[];
  labState: ReactLabPersistedState;
  executionController: LabExecutionController | null;
  updateLabState: (
    updater: (prev: ReactLabPersistedState) => ReactLabPersistedState,
    opts?: { syncCloud?: boolean; immediate?: boolean }
  ) => void;
  onExitSimulacro?: () => void;
}

const TOTAL_EXAM_SECONDS = 180 * 60;
const PIVOT_TRIGGER_ELAPSED_SECONDS = 35 * 60;
const ORAL_DEFENSE_SECONDS = 5 * 60;

const DEFAULT_ARCH_NOTES = `# ARCHITECTURE_NOTES.md\n\n- Capa domain/ aislada (TS puro sin React/DOM)\n- Estado asíncrono modelado con FSM y AbortController\n- Complejidad ciclomática <= 6 en vistas`;

const EXAM_PHASES = [
  {
    key: 'aMano' as const,
    shortTitle: '1. A Mano (Sin IA)',
    title: 'Bloque 1 · Código A Mano (Sin IA)',
    durationMin: 60,
    challengeId: 'adaptive-algebra-evaluator',
    focus: 'Algoritmo puro + tests de precedencia/borde sin pistas ni autocompletado IA.',
  },
  {
    key: 'refactoring' as const,
    shortTitle: '2. Refactoring',
    title: 'Bloque 2 · Refactoring Clean Architecture',
    durationMin: 60,
    challengeId: 'classroom-god-refactoring',
    focus: 'Separar monolito de 220 líneas en domain/, hooks/ y UI < 130 líneas.',
  },
  {
    key: 'agenteIa' as const,
    shortTitle: '3. Auditoría PR IA',
    title: 'Bloque 3 · Auditoría PR Agente IA',
    durationMin: 60,
    challengeId: 'ai-pyramid-audit-bugs',
    focus: 'Cazar mutaciones, casts any, bordes vacíos/negativos y stale closures.',
  },
];

function createDefaultSimulacroState(): ActiveSimulacroState {
  return {
    running: false,
    startedAt: null,
    accumulatedElapsedSec: 0,
    phaseIndex: 0,
    checks: {
      noAny: false,
      edgeTests: false,
      thinViews: false,
      cleanAsync: false,
    },
    pivotResolved: false,
    defenseNotes: DEFAULT_ARCH_NOTES,
    defenseCountdownSec: ORAL_DEFENSE_SECONDS,
    defenseRunning: false,
    updatedAt: Date.now(),
  };
}

export const Simulacro3hView: React.FC<Simulacro3hViewProps> = ({
  challenges,
  labState,
  executionController,
  updateLabState,
  onExitSimulacro,
}) => {
  const persistedSim = labState.activeSimulacro || createDefaultSimulacroState();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [manualPivotInjected, setManualPivotInjected] = useState<boolean>(false);
  const [revealedOral, setRevealedOral] = useState<Record<string, boolean>>({});
  const [oralSelfChecks, setOralSelfChecks] = useState<Record<string, boolean>>({});

  // Responsive navigation inside simulator (desktop split vs mobile exclusive tabs)
  const [leftSubTab, setLeftSubTab] = useState<'brief' | 'pivot' | 'defense'>('brief');
  const [mobilePane, setMobilePane] = useState<'brief' | 'ide' | 'defense'>('ide');

  // Embedded per-phase IDE state & sandbox execution results
  const [phaseFiles, setPhaseFiles] = useState<Record<string, Record<string, string>>>({});
  const [activeFileByChallenge, setActiveFileByChallenge] = useState<Record<string, string>>({});
  const [runningPhaseTests, setRunningPhaseTests] = useState<boolean>(false);
  const [phaseResults, setPhaseResults] = useState<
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
  const sandboxHostRef = useRef<HTMLDivElement | null>(null);

  const patchActiveSimulacro = useCallback(
    (patcher: (cur: ActiveSimulacroState) => ActiveSimulacroState) => {
      updateLabState((prev) => {
        const base = prev.activeSimulacro || createDefaultSimulacroState();
        return {
          ...prev,
          activeSimulacro: {
            ...patcher(base),
            updatedAt: Date.now(),
          },
        };
      });
    },
    [updateLabState]
  );

  useEffect(() => {
    if (!persistedSim.running && !persistedSim.defenseRunning) return undefined;
    const id = setInterval(() => {
      setNowMs(Date.now());
      if (persistedSim.defenseRunning) {
        patchActiveSimulacro((cur) => {
          const nextSec = Math.max(0, cur.defenseCountdownSec - 1);
          return {
            ...cur,
            defenseCountdownSec: nextSec,
            defenseRunning: nextSec > 0 ? cur.defenseRunning : false,
          };
        });
      }
    }, 1000);
    return () => clearInterval(id);
  }, [patchActiveSimulacro, persistedSim.defenseRunning, persistedSim.running]);

  const elapsedSec = useMemo(() => {
    const runningExtra =
      persistedSim.running && persistedSim.startedAt
        ? Math.max(0, Math.floor((nowMs - persistedSim.startedAt) / 1000))
        : 0;
    return Math.min(TOTAL_EXAM_SECONDS, persistedSim.accumulatedElapsedSec + runningExtra);
  }, [nowMs, persistedSim.accumulatedElapsedSec, persistedSim.running, persistedSim.startedAt]);

  const remainingSeconds = Math.max(0, TOTAL_EXAM_SECONDS - elapsedSec);
  const hasStarted = persistedSim.running || persistedSim.accumulatedElapsedSec > 0;
  const pivotInjected =
    manualPivotInjected || elapsedSec >= PIVOT_TRIGGER_ELAPSED_SECONDS || persistedSim.pivotResolved;

  const currentPhase = EXAM_PHASES[persistedSim.phaseIndex] || EXAM_PHASES[0]!;
  const currentChallenge = useMemo(
    () => challenges.find((c) => c.id === currentPhase.challengeId) || challenges[0]!,
    [challenges, currentPhase.challengeId]
  );

  const currentFiles = useMemo(() => {
    const local = phaseFiles[currentChallenge.id];
    if (local && Object.keys(local).length > 0) return local;
    const saved = labState.challengeProgress[currentChallenge.id]?.lastFiles;
    if (saved && Object.keys(saved).length > 0) return saved;
    return currentChallenge.starterFiles;
  }, [currentChallenge.id, currentChallenge.starterFiles, labState.challengeProgress, phaseFiles]);

  const currentActiveFile = useMemo(() => {
    const chosen = activeFileByChallenge[currentChallenge.id];
    if (chosen && currentFiles[chosen] !== undefined) return chosen;
    return (
      Object.keys(currentFiles).find((k) => k.startsWith('domain/')) ||
      Object.keys(currentFiles)[0] ||
      'App.tsx'
    );
  }, [activeFileByChallenge, currentChallenge.id, currentFiles]);

  // Debounced persistence of IDE edits inside Simulacro
  const draftSigRef = useRef<string>('');
  useEffect(() => {
    const local = phaseFiles[currentChallenge.id];
    if (!local) return undefined;
    const sig = `${currentChallenge.id}:${JSON.stringify(local)}`;
    if (sig === draftSigRef.current) return undefined;
    draftSigRef.current = sig;

    const timer = setTimeout(() => {
      updateLabState(
        (prev) => {
          const existing = prev.challengeProgress[currentChallenge.id] || {
            challengeId: currentChallenge.id,
            passed: false,
            bestScore: 0,
            bestTimeMs: null,
            attempts: 0,
            astWarnings: 0,
            astBlockers: 0,
            lastFiles: {},
            commits: [],
            updatedAt: Date.now(),
          };
          return {
            ...prev,
            challengeProgress: {
              ...prev.challengeProgress,
              [currentChallenge.id]: {
                ...existing,
                lastFiles: { ...local },
                updatedAt: Date.now(),
              },
            },
          };
        },
        { syncCloud: false }
      );
    }, 450);
    return () => clearTimeout(timer);
  }, [currentChallenge.id, phaseFiles, updateLabState]);

  const handleUpdateFile = useCallback(
    (filename: string, content: string) => {
      setPhaseFiles((prev) => ({
        ...prev,
        [currentChallenge.id]: {
          ...currentFiles,
          [filename]: content,
        },
      }));
    },
    [currentChallenge.id, currentFiles]
  );

  const handleSelectFile = useCallback(
    (filename: string) => {
      setActiveFileByChallenge((prev) => ({
        ...prev,
        [currentChallenge.id]: filename,
      }));
    },
    [currentChallenge.id]
  );

  const handleResetStarter = useCallback(() => {
    setPhaseFiles((prev) => ({
      ...prev,
      [currentChallenge.id]: { ...currentChallenge.starterFiles },
    }));
    setPhaseResults((prev) => {
      const next = { ...prev };
      delete next[currentChallenge.id];
      return next;
    });
  }, [currentChallenge.id, currentChallenge.starterFiles]);

  const handleRunInSimulacro = useCallback(
    async (overrideFiles?: Record<string, string>) => {
      if (!executionController || !sandboxHostRef.current) return;
      const targetFiles = overrideFiles || currentFiles;
      setRunningPhaseTests(true);
      try {
        const outcome = await executionController.execute({
          runId: `sim-${currentChallenge.id}-${Date.now()}`,
          files: new Map(Object.entries(targetFiles)),
          entryFile: currentChallenge.entryFile,
          testFile: currentChallenge.testFile,
          hiddenTestCode: currentChallenge.hiddenTests,
          networkMode: 'fast',
          iframeContainer: sandboxHostRef.current,
        });
        setPhaseResults((prev) => ({
          ...prev,
          [currentChallenge.id]: {
            passed: outcome.ok,
            tests: outcome.tests,
            logs: outcome.logs,
            diagnostics: outcome.diagnostics,
            errorMessage: outcome.errorMessage,
          },
        }));

        const score = outcome.ok
          ? Math.max(75, 100 - outcome.audit.warnings.length * 5)
          : outcome.tests.length > 0
            ? Math.round(
                (outcome.tests.filter((t) => t.passed).length / outcome.tests.length) * 60
              )
            : 0;

        updateLabState(
          (prev) => {
            const existing = prev.challengeProgress[currentChallenge.id] || {
              challengeId: currentChallenge.id,
              passed: false,
              bestScore: 0,
              bestTimeMs: null,
              attempts: 0,
              astWarnings: 0,
              astBlockers: 0,
              lastFiles: {},
              commits: [],
              updatedAt: Date.now(),
            };
            const withEvent = withLearningActivity(prev, {
              kind: 'challenge',
              targetId: currentChallenge.id,
              title: `Simulacro · ${currentChallenge.title}`,
              score,
              durationSec: Math.max(5, Math.round(outcome.telemetry.totalMs / 1000)),
              passed: outcome.ok,
              detail: outcome.ok
                ? `${outcome.tests.length} tests OK · ${outcome.audit.warnings.length} advertencias AST`
                : outcome.errorMessage || 'Tests pendientes',
            });
            return {
              ...withEvent,
              challengeProgress: {
                ...withEvent.challengeProgress,
                [currentChallenge.id]: {
                  ...existing,
                  passed: existing.passed || outcome.ok,
                  bestScore: Math.max(existing.bestScore, score),
                  bestTimeMs:
                    outcome.ok && outcome.telemetry.totalMs > 0
                      ? existing.bestTimeMs === null
                        ? outcome.telemetry.totalMs
                        : Math.min(existing.bestTimeMs, outcome.telemetry.totalMs)
                      : existing.bestTimeMs,
                  attempts: existing.attempts + 1,
                  astWarnings: outcome.audit?.warnings.length || 0,
                  astBlockers: outcome.audit?.blockers.length || 0,
                  lastFiles: { ...targetFiles },
                  updatedAt: Date.now(),
                },
              },
            };
          },
          { immediate: true }
        );
      } finally {
        setRunningPhaseTests(false);
      }
    },
    [currentChallenge, currentFiles, executionController, updateLabState]
  );

  const currentPhaseTestOutput = useMemo(() => {
    const res = phaseResults[currentChallenge.id];
    if (!res) return null;
    const realTests = res.tests.map((t) => ({
      name: t.name,
      passed: t.passed,
      message: t.error,
    }));
    if (realTests.length === 0 && res.errorMessage) {
      return {
        passed: false,
        count: 1,
        passedCount: 0,
        failedCount: 1,
        tests: [
          {
            name: 'Compilación & Auditoría Sandbox',
            passed: false,
            message: res.errorMessage,
          },
        ],
      };
    }
    const passedCount = realTests.filter((t) => t.passed).length;
    return {
      passed: res.passed && realTests.every((t) => t.passed),
      count: realTests.length,
      passedCount,
      failedCount: realTests.length - passedCount,
      tests: realTests,
    };
  }, [currentChallenge.id, phaseResults]);

  const phaseScores = useMemo(() => {
    const scoreOf = (id: string) => {
      const rec = labState.challengeProgress[id];
      if (!rec) return 0;
      return rec.passed ? Math.max(20, Math.round((rec.bestScore || 100) * 0.25)) : 8;
    };
    return {
      aMano: scoreOf(EXAM_PHASES[0].challengeId),
      refactoring: scoreOf(EXAM_PHASES[1].challengeId),
      agenteIa: scoreOf(EXAM_PHASES[2].challengeId),
    };
  }, [labState.challengeProgress]);

  const checklistScore = Object.values(persistedSim.checks).filter(Boolean).length * 3;
  const defenseScore =
    (persistedSim.pivotResolved ? 5 : 0) +
    (persistedSim.defenseNotes.trim().length >= 80 ? 4 : 0) +
    Math.min(4, Object.values(oralSelfChecks).filter(Boolean).length * 2);
  const projectedTotalScore = Math.min(
    100,
    phaseScores.aMano + phaseScores.refactoring + phaseScores.agenteIa + checklistScore + defenseScore
  );

  const formatCountdown = (secs: number): string => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const formatShortClock = (secs: number): string => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const finalizeSimulacro = () => {
    const now = Date.now();
    updateLabState(
      (prev) => ({
        ...prev,
        activeSimulacro: createDefaultSimulacroState(),
        simulacroHistory: [
          {
            id: `sim-${now}`,
            startedAt: now - elapsedSec * 1000,
            completedAt: now,
            totalScore: projectedTotalScore,
            phaseScores,
            pivotResolved: persistedSim.pivotResolved,
            defenseNotes: persistedSim.defenseNotes,
            updatedAt: now,
          },
          ...prev.simulacroHistory,
        ].slice(0, 20),
      }),
      { immediate: true }
    );
    setManualPivotInjected(false);
  };

  const strictNoSpoilerAMano =
    persistedSim.phaseIndex === 0 && !labState.challengeProgress[currentChallenge.id]?.passed;

  return (
    <div className="mx-auto max-w-[1440px] space-y-4" data-testid="simulacro-3h-view">
      {/* HackerRank / Codility Sticky Exam Top Bar */}
      <AcademyCard className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onExitSimulacro && (
              <AcademyButton variant="ghost" size="sm" onClick={onExitSimulacro}>
                ← Salir
              </AcademyButton>
            )}
            <div className="min-w-0">
              <div className="text-[11px] font-medium rl-text-secondary truncate">
                Simulacro Técnico 3 Horas · Entorno Cerrado con Sandbox en vivo
              </div>
              <h1 className="text-base sm:text-lg font-bold rl-text-primary truncate">
                {currentPhase.title}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="rl-surface-elevated rounded-lg px-3 py-1.5 font-mono text-xs tabular-nums rl-text-secondary">
              Nota: <strong className="rl-text-primary">{projectedTotalScore}/100</strong>
            </div>
            <div
              data-testid="simulacro-clock"
              className="rl-code-surface rounded-lg border px-3.5 py-1.5 font-mono text-base sm:text-lg font-bold tabular-nums"
              style={{
                color:
                  remainingSeconds < 900 ? 'var(--rl-warning-text)' : 'var(--rl-text-primary)',
              }}
            >
              {formatCountdown(remainingSeconds)}
            </div>

            {!hasStarted ? (
              <AcademyButton
                variant="primary"
                size="md"
                onClick={() => {
                  const startTs = Date.now();
                  setNowMs(startTs);
                  patchActiveSimulacro((cur) => ({
                    ...cur,
                    running: true,
                    startedAt: startTs,
                    accumulatedElapsedSec: 0,
                  }));
                }}
              >
                Iniciar Examen 3h
              </AcademyButton>
            ) : (
              <>
                <AcademyButton
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const now = Date.now();
                    setNowMs(now);
                    patchActiveSimulacro((cur) =>
                      cur.running
                        ? {
                            ...cur,
                            running: false,
                            startedAt: null,
                            accumulatedElapsedSec: elapsedSec,
                          }
                        : {
                            ...cur,
                            running: true,
                            startedAt: now,
                          }
                    );
                  }}
                >
                  {persistedSim.running ? 'Pausar' : 'Reanudar'}
                </AcademyButton>
                <AcademyButton variant="primary" size="sm" onClick={finalizeSimulacro}>
                  Finalizar (/100)
                </AcademyButton>
              </>
            )}
          </div>
        </div>

        {/* 3-Block Switcher Tabs */}
        <div
          role="tablist"
          aria-label="Bloques del simulacro"
          className="rl-border-t flex items-center gap-2 overflow-x-auto no-scrollbar pt-3"
        >
          {EXAM_PHASES.map((phase, idx) => {
            const prog = labState.challengeProgress[phase.challengeId];
            const isCurrent = persistedSim.phaseIndex === idx;
            return (
              <button
                key={phase.key}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                onClick={() => patchActiveSimulacro((cur) => ({ ...cur, phaseIndex: idx }))}
                className={`rounded-lg border px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-2 transition-colors ${
                  isCurrent ? 'rl-tab-btn-active' : 'rl-tab-btn'
                }`}
              >
                <span>{phase.shortTitle}</span>
                <span className="font-mono text-[11px] opacity-80">
                  {prog?.passed ? 'Aprobado ✓' : prog?.bestScore ? `${prog.bestScore}%` : '60m'}
                </span>
              </button>
            );
          })}
        </div>
      </AcademyCard>

      {/* Mobile Exclusive Workspace Switcher */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane('brief')}
          className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap ${
            mobilePane === 'brief' ? 'rl-tab-btn-active' : 'rl-pill-btn'
          }`}
        >
          Enunciado
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('ide')}
          className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap ${
            mobilePane === 'ide' ? 'rl-tab-btn-active' : 'rl-pill-btn'
          }`}
        >
          Editor IDE{' '}
          {currentPhaseTestOutput
            ? `(${currentPhaseTestOutput.passedCount}/${currentPhaseTestOutput.count})`
            : ''}
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('defense')}
          className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap ${
            mobilePane === 'defense' ? 'rl-tab-btn-active' : 'rl-pill-btn'
          }`}
        >
          Pivote y Defensa
        </button>
      </div>

      {/* Main Split Workstation: Left Spec/Pivot/Defense + Right Embedded VS Code IDE */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* Left Column: Brief, Pivot Min-35 & Oral Defense */}
        <div
          className={`lg:col-span-5 space-y-4 ${
            mobilePane === 'ide' ? 'hidden lg:block' : 'block'
          }`}
        >
          <AcademyCard className="p-4 sm:p-5 space-y-4">
            {/* Desktop Sub-Tabs on Left Panel */}
            <div className="hidden lg:flex items-center gap-1.5 rl-border-b pb-3 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setLeftSubTab('brief')}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  leftSubTab === 'brief' ? 'rl-tab-btn-active' : 'rl-tab-btn'
                }`}
              >
                Enunciado y Criterios
              </button>
              <button
                type="button"
                onClick={() => setLeftSubTab('pivot')}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  leftSubTab === 'pivot' ? 'rl-tab-btn-active' : 'rl-tab-btn'
                }`}
              >
                Pivote Min-35
              </button>
              <button
                type="button"
                onClick={() => setLeftSubTab('defense')}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  leftSubTab === 'defense' ? 'rl-tab-btn-active' : 'rl-tab-btn'
                }`}
              >
                Defensa Oral (5m)
              </button>
            </div>

            {/* Brief / Statement View */}
            {(mobilePane === 'brief' || leftSubTab === 'brief') && (
              <div className={mobilePane === 'defense' ? 'hidden lg:block space-y-4' : 'space-y-4'}>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono text-xs font-semibold"
                    style={{ color: 'var(--rl-accent-text)' }}
                  >
                    Fase 0{persistedSim.phaseIndex + 1} · {currentChallenge.estimatedMinutes} min
                  </span>
                  <StatusLabel
                    tone={
                      labState.challengeProgress[currentChallenge.id]?.passed
                        ? 'success'
                        : 'neutral'
                    }
                  >
                    {labState.challengeProgress[currentChallenge.id]?.passed
                      ? 'Superado'
                      : 'En progreso'}
                  </StatusLabel>
                </div>

                <h2 className="text-base font-bold rl-text-primary">{currentChallenge.title}</h2>
                <p className="text-xs rl-text-secondary leading-relaxed">
                  {currentChallenge.brief}
                </p>

                <div className="rl-surface-elevated rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold rl-text-primary">
                    Criterios de evaluación en sandbox
                  </div>
                  <ul className="space-y-1.5 text-xs rl-text-secondary">
                    {currentChallenge.acceptanceCriteria.map((crit, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span style={{ color: 'var(--rl-accent-text)' }}>•</span>
                        <span>{crit}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
                  <AcademyButton
                    variant="primary"
                    size="sm"
                    onClick={() => setMobilePane('ide')}
                  >
                    Ir al Editor IDE →
                  </AcademyButton>
                </div>
              </div>
            )}

            {/* Pivot Min-35 & Pre-Submit Checklist */}
            {(mobilePane === 'defense' || leftSubTab === 'pivot') && (
              <div className={mobilePane === 'brief' ? 'hidden lg:block space-y-4' : 'space-y-4'}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold rl-text-primary">
                    Pivote Sorpresa (Minuto 35)
                  </h3>
                  {!pivotInjected && (
                    <AcademyButton
                      variant="secondary"
                      size="sm"
                      onClick={() => setManualPivotInjected(true)}
                    >
                      Inyectar pivote
                    </AcademyButton>
                  )}
                </div>

                {pivotInjected ? (
                  <div className="rl-tone-warning rounded-xl border p-4 space-y-3 text-xs">
                    <div className="font-bold">
                      Nuevo requisito sobre {currentChallenge.title}
                    </div>
                    <p className="rl-text-primary leading-relaxed">
                      {currentChallenge.pivotRequirement}
                    </p>
                    <label className="flex items-center gap-2 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={persistedSim.pivotResolved}
                        onChange={(e) =>
                          patchActiveSimulacro((cur) => ({
                            ...cur,
                            pivotResolved: e.target.checked,
                          }))
                        }
                      />
                      <span className="rl-text-primary">
                        Dominio, tipos y tests adaptados sin romper contratos previos.
                      </span>
                    </label>
                  </div>
                ) : (
                  <div className="rl-surface-elevated rounded-xl p-4 text-xs rl-text-secondary leading-relaxed">
                    El cambio de requisito se desbloquea automáticamente al minuto 35 o al pulsar
                    &ldquo;Inyectar pivote&rdquo;.
                  </div>
                )}

                <div className="rl-border-t pt-4 space-y-2.5">
                  <div className="text-xs font-bold rl-text-primary">Checklist Pre-Entrega</div>
                  <div className="space-y-2 text-xs">
                    {(
                      [
                        { key: 'noAny', label: '0 casts any, 0 @ts-ignore y tipos exhaustivos' },
                        {
                          key: 'edgeTests',
                          label: 'Tests unitarios + casos límite ([], negativos, frozen)',
                        },
                        {
                          key: 'thinViews',
                          label: 'Vistas .tsx < 130 líneas y complejidad ciclomática <= 6',
                        },
                        {
                          key: 'cleanAsync',
                          label: 'AbortController y manejo explícito de errores de red',
                        },
                      ] as const
                    ).map((item) => (
                      <label
                        key={item.key}
                        className="rl-surface-elevated flex cursor-pointer items-center gap-2.5 rounded-lg p-2.5 rl-text-primary"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(persistedSim.checks[item.key])}
                          onChange={(e) =>
                            patchActiveSimulacro((cur) => ({
                              ...cur,
                              checks: { ...cur.checks, [item.key]: e.target.checked },
                            }))
                          }
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Oral Defense & ARCHITECTURE_NOTES.md */}
            {(mobilePane === 'defense' || leftSubTab === 'defense') && (
              <div className={mobilePane === 'brief' ? 'hidden lg:block space-y-4' : 'space-y-4'}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold rl-text-primary">
                      ARCHITECTURE_NOTES.md & Defensa Oral
                    </h3>
                    <p className="text-xs rl-text-secondary">
                      Redacta tus decisiones y defiende las 2 preguntas en 5 minutos.
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="rl-code-surface rounded border px-2.5 py-1 font-mono text-xs tabular-nums">
                      {formatShortClock(persistedSim.defenseCountdownSec)}
                    </span>
                    <AcademyButton
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        patchActiveSimulacro((cur) => ({
                          ...cur,
                          defenseRunning: !cur.defenseRunning,
                        }))
                      }
                    >
                      {persistedSim.defenseRunning ? 'Pausar' : 'Iniciar 5m'}
                    </AcademyButton>
                    <AcademyButton
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        patchActiveSimulacro((cur) => ({
                          ...cur,
                          defenseRunning: false,
                          defenseCountdownSec: ORAL_DEFENSE_SECONDS,
                        }))
                      }
                    >
                      Reset
                    </AcademyButton>
                  </div>
                </div>

                <textarea
                  aria-label="ARCHITECTURE_NOTES.md"
                  value={persistedSim.defenseNotes}
                  onChange={(e) =>
                    patchActiveSimulacro((cur) => ({ ...cur, defenseNotes: e.target.value }))
                  }
                  rows={5}
                  className="rl-input w-full rounded-xl p-3 font-mono text-xs"
                />

                <div className="space-y-2.5">
                  {currentChallenge.oralQuestions.map((q) => (
                    <div key={q.id} className="rl-surface-elevated rounded-xl p-3 space-y-2">
                      <div className="text-xs font-semibold rl-text-primary">{q.question}</div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs rl-text-secondary cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(oralSelfChecks[q.id])}
                            onChange={(e) =>
                              setOralSelfChecks((prev) => ({ ...prev, [q.id]: e.target.checked }))
                            }
                          />
                          <span>Defensa respondida con criterios clave</span>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedOral((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                          }
                          className="text-xs underline rl-text-secondary hover:rl-text-primary"
                        >
                          {revealedOral[q.id] ? 'Ocultar guía' : 'Ver guía'}
                        </button>
                      </div>
                      {revealedOral[q.id] && (
                        <p
                          className="rl-border-t pt-2 text-xs leading-relaxed"
                          style={{ color: 'var(--rl-success-text)' }}
                        >
                          {q.sampleAnswer}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </AcademyCard>

          {/* Compact History Card when available */}
          {labState.simulacroHistory.length > 0 && (
            <AcademyCard className="p-4 space-y-2.5">
              <div className="text-xs font-bold rl-text-primary">Simulacros guardados</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
                {labState.simulacroHistory.slice(0, 3).map((h) => (
                  <div
                    key={h.id}
                    className="rl-surface-elevated rounded-lg p-2.5 flex items-center justify-between text-xs"
                  >
                    <span className="font-mono rl-text-secondary">
                      {new Date(h.completedAt).toLocaleDateString()}
                    </span>
                    <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--rl-success-text)' }}>
                      {h.totalScore}/100
                    </span>
                  </div>
                ))}
              </div>
            </AcademyCard>
          )}
        </div>

        {/* Right Column: Embedded Distraction-Free VS Code IDE + Real Sandbox Test Runner */}
        <div
          className={`lg:col-span-7 min-w-0 ${
            mobilePane === 'ide' ? 'block' : 'hidden lg:block'
          }`}
        >
          <VsCodeIdeWorkspace
            files={currentFiles}
            activeFile={currentActiveFile}
            onSelectFile={handleSelectFile}
            onUpdateFile={handleUpdateFile}
            onResetStarter={handleResetStarter}
            onLoadReference={
              !strictNoSpoilerAMano
                ? () => {
                    const ref = { ...currentChallenge.referenceSolutionFiles };
                    setPhaseFiles((prev) => ({ ...prev, [currentChallenge.id]: ref }));
                    void handleRunInSimulacro(ref);
                  }
                : undefined
            }
            onRunTests={() => void handleRunInSimulacro()}
            runningTests={runningPhaseTests}
            referenceFilesAvailable={!strictNoSpoilerAMano}
            testOutput={currentPhaseTestOutput}
            logs={phaseResults[currentChallenge.id]?.logs}
            diagnostics={phaseResults[currentChallenge.id]?.diagnostics}
          />
          <div
            ref={sandboxHostRef}
            className="fixed -left-[9999px] -top-[9999px] w-1 h-1 opacity-0 pointer-events-none"
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  );
};
