import React, { useEffect, useMemo, useState } from 'react';
import type { ActiveSimulacroState, ReactLabPersistedState } from '../../../shared/reactLabMerge';
import type { ChallengeScenario } from '../types';

interface Simulacro3hViewProps {
  challenges: ChallengeScenario[];
  labState: ReactLabPersistedState;
  updateLabState: (
    updater: (prev: ReactLabPersistedState) => ReactLabPersistedState,
    opts?: { syncCloud?: boolean }
  ) => void;
  onJumpToChallenge: (challengeId: string) => void;
}

const TOTAL_EXAM_SECONDS = 180 * 60;
const PIVOT_TRIGGER_ELAPSED_SECONDS = 35 * 60;
const ORAL_DEFENSE_SECONDS = 5 * 60;

const DEFAULT_ARCH_NOTES = `# ARCHITECTURE_NOTES.md\n\n- Capa domain/ aislada (TS puro sin React/DOM)\n- Estado asíncrono modelado con FSM y AbortController\n- Complejidad ciclomática <= 6 en vistas`;

const EXAM_PHASES = [
  {
    key: 'aMano' as const,
    title: 'Bloque 1 · Código A Mano (Sin IA)',
    durationMin: 60,
    challengeId: 'adaptive-algebra-evaluator',
    focus: 'Algoritmo puro + tests de precedencia/borde sin pistas ni autocompletado IA.',
  },
  {
    key: 'refactoring' as const,
    title: 'Bloque 2 · Refactoring Clean Architecture',
    durationMin: 60,
    challengeId: 'classroom-god-refactoring',
    focus: 'Separar monolito de 220 líneas en domain/, hooks/ y UI < 130 líneas.',
  },
  {
    key: 'agenteIa' as const,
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
  updateLabState,
  onJumpToChallenge,
}) => {
  const persistedSim = labState.activeSimulacro || createDefaultSimulacroState();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [manualPivotInjected, setManualPivotInjected] = useState<boolean>(false);
  const [revealedOral, setRevealedOral] = useState<Record<string, boolean>>({});
  const [oralSelfChecks, setOralSelfChecks] = useState<Record<string, boolean>>({});

  const patchActiveSimulacro = (
    patcher: (cur: ActiveSimulacroState) => ActiveSimulacroState
  ) => {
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
  };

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistedSim.running, persistedSim.defenseRunning]);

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

  const currentPhase = EXAM_PHASES[persistedSim.phaseIndex] || EXAM_PHASES[0];
  const currentChallenge = useMemo(
    () => challenges.find((c) => c.id === currentPhase.challengeId) || challenges[0],
    [challenges, currentPhase.challengeId]
  );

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
    updateLabState((prev) => ({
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
    }));
    setManualPivotInjected(false);
  };

  return (
    <div className="space-y-6">
      {/* Header Exam Clock (Persisted across reloads) */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-5">
        <div>
          <div className="text-xs text-[#A3A3A3]">
            Simulacro Oficial Presencial 3 Horas · Persistencia Activa
          </div>
          <h2 className="mt-1 text-lg font-semibold text-[#F5F5F5]">
            3 Bloques Cronometrados (A Mano · Refactoring · Auditoría IA) + Defensa Oral
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            data-testid="simulacro-clock"
            className="rounded-md border border-[#1F1F1F] bg-[#000000] px-4 py-2 font-mono text-xl font-semibold tabular-nums text-[#F5F5F5]"
          >
            {formatCountdown(remainingSeconds)}
          </div>
          {!hasStarted ? (
            <button
              type="button"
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
              className="rounded-md bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#000000]"
            >
              Iniciar Simulacro 3h
            </button>
          ) : (
            <>
              <button
                type="button"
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
                className="rounded-md border border-[#1F1F1F] bg-[#000000] px-3 py-2 text-xs text-[#F5F5F5]"
              >
                {persistedSim.running ? 'Pausar' : 'Reanudar'}
              </button>
              <button
                type="button"
                onClick={finalizeSimulacro}
                className="rounded-md bg-[#F5F5F5] px-4 py-2 text-xs font-semibold text-[#000000]"
              >
                Finalizar & Guardar (/100)
              </button>
            </>
          )}
        </div>
      </section>

      {/* Phase Stepper */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {EXAM_PHASES.map((phase, idx) => {
          const prog = labState.challengeProgress[phase.challengeId];
          const isCurrent = persistedSim.phaseIndex === idx;
          return (
            <div
              key={phase.key}
              className={`rounded-lg border p-4 transition-colors ${
                isCurrent ? 'border-[#F5F5F5] bg-[#111111]' : 'border-[#1F1F1F] bg-[#0A0A0A]'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono text-[#A3A3A3]">
                  Fase 0{idx + 1} · {phase.durationMin} min
                </span>
                <span className={prog?.passed ? 'text-[#10B981]' : 'text-[#F59E0B]'}>
                  {prog?.passed ? 'Aprobado' : 'Pendiente'}
                </span>
              </div>
              <h3 className="mt-1.5 text-sm font-semibold text-[#F5F5F5]">{phase.title}</h3>
              <p className="mt-1 text-xs text-[#A3A3A3]">{phase.focus}</p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => patchActiveSimulacro((cur) => ({ ...cur, phaseIndex: idx }))}
                  className="rounded border border-[#1F1F1F] bg-[#000000] px-2.5 py-1.5 text-xs text-[#F5F5F5]"
                >
                  Seleccionar fase
                </button>
                <button
                  type="button"
                  onClick={() => onJumpToChallenge(phase.challengeId)}
                  className="rounded bg-[#F5F5F5] px-2.5 py-1.5 text-xs font-medium text-[#000000]"
                >
                  Abrir en IDE →
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Surprise Minute-35 Requirement Pivot + Pre-Submit Checklist */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="space-y-4 rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-5 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#F5F5F5]">
              Pivote Sorpresa de Entrevistador (Minuto 35)
            </h3>
            {!pivotInjected && (
              <button
                type="button"
                onClick={() => setManualPivotInjected(true)}
                className="rounded border border-[#1F1F1F] bg-[#000000] px-2.5 py-1 text-xs text-[#F59E0B]"
              >
                Inyectar pivote ahora
              </button>
            )}
          </div>

          {pivotInjected ? (
            <div className="space-y-3 rounded-md border border-[#F59E0B]/50 bg-[#000000] p-4 text-xs">
              <div className="font-semibold text-[#F59E0B]">
                Nuevo Requisito sobre {currentChallenge.title}
              </div>
              <p className="text-[#F5F5F5]">{currentChallenge.pivotRequirement}</p>
              <label className="flex items-center gap-2 pt-2 text-[#E5E5E5]">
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
                <span>He adaptado dominio, tipos y tests al pivote sin romper contratos previos.</span>
              </label>
            </div>
          ) : (
            <div className="rounded-md border border-[#1F1F1F] bg-[#000000] p-4 text-xs text-[#A3A3A3]">
              El entrevistador revelará un cambio de requisito inesperado al llegar al minuto 35 (o pulsa &ldquo;Inyectar pivote ahora&rdquo; para practicarlo).
            </div>
          )}

          <div className="border-t border-[#1F1F1F] pt-4">
            <h4 className="text-sm font-semibold text-[#F5F5F5]">Checklist Pre-Entrega</h4>
            <div className="mt-2 space-y-2 text-xs text-[#E5E5E5]">
              {(
                [
                  { key: 'noAny', label: '0 casts any, 0 @ts-ignore y tipos exhaustivos' },
                  { key: 'edgeTests', label: 'Tests unitarios + casos límite ([], negativos, frozen)' },
                  { key: 'thinViews', label: 'Vistas .tsx < 130 líneas y complejidad ciclomática <= 6' },
                  { key: 'cleanAsync', label: 'AbortController y manejo explícito de errores de red' },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-center gap-2 rounded border border-[#1F1F1F] bg-[#000000] p-2.5"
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
        </section>

        {/* Architecture Notes + 5-min Oral Defense Timer */}
        <section className="space-y-4 rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-5 lg:col-span-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#F5F5F5]">
                Bloque Final (5 min): ARCHITECTURE_NOTES.md & Defensa Oral
              </h3>
              <p className="mt-1 text-xs text-[#A3A3A3]">
                Redacta tus decisiones técnicas y defiende las 2 preguntas en 5 minutos cronometrados.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded border border-[#1F1F1F] bg-[#000000] px-2.5 py-1 font-mono text-xs tabular-nums text-[#F5F5F5]">
                {formatShortClock(persistedSim.defenseCountdownSec)}
              </span>
              <button
                type="button"
                onClick={() =>
                  patchActiveSimulacro((cur) => ({
                    ...cur,
                    defenseRunning: !cur.defenseRunning,
                  }))
                }
                className="rounded border border-[#1F1F1F] bg-[#000000] px-2.5 py-1 text-xs text-[#F5F5F5]"
              >
                {persistedSim.defenseRunning ? 'Pausar 5m' : 'Iniciar 5m'}
              </button>
              <button
                type="button"
                onClick={() =>
                  patchActiveSimulacro((cur) => ({
                    ...cur,
                    defenseRunning: false,
                    defenseCountdownSec: ORAL_DEFENSE_SECONDS,
                  }))
                }
                className="rounded border border-[#1F1F1F] bg-[#000000] px-2 py-1 text-xs text-[#A3A3A3]"
              >
                Reset
              </button>
            </div>
          </div>

          <textarea
            aria-label="ARCHITECTURE_NOTES.md"
            value={persistedSim.defenseNotes}
            onChange={(e) =>
              patchActiveSimulacro((cur) => ({ ...cur, defenseNotes: e.target.value }))
            }
            rows={5}
            className="w-full rounded-md border border-[#1F1F1F] bg-[#000000] p-3 font-mono text-xs text-[#F5F5F5]"
          />

          <div className="space-y-3">
            {currentChallenge.oralQuestions.map((q) => (
              <div key={q.id} className="rounded-md border border-[#1F1F1F] bg-[#000000] p-3">
                <div className="text-xs font-medium text-[#F5F5F5]">{q.question}</div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs text-[#A3A3A3]">
                    <input
                      type="checkbox"
                      checked={Boolean(oralSelfChecks[q.id])}
                      onChange={(e) =>
                        setOralSelfChecks((prev) => ({ ...prev, [q.id]: e.target.checked }))
                      }
                    />
                    <span>Defensa verbal respondida con criterios clave</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedOral((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                    }
                    className="text-xs text-[#A3A3A3] underline hover:text-[#F5F5F5]"
                  >
                    {revealedOral[q.id] ? 'Ocultar guía' : 'Ver respuesta modelo'}
                  </button>
                </div>
                {revealedOral[q.id] && (
                  <p className="mt-2 border-t border-[#1F1F1F] pt-2 text-xs text-[#10B981]">
                    {q.sampleAnswer}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-[#1F1F1F] pt-3 text-xs">
            <span className="text-[#A3A3A3]">Puntuación proyectada del simulacro</span>
            <span className="font-mono text-base font-semibold tabular-nums text-[#10B981]">
              {projectedTotalScore} / 100
            </span>
          </div>
        </section>
      </div>

      {/* History */}
      {labState.simulacroHistory.length > 0 && (
        <section className="rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-5">
          <h3 className="text-sm font-semibold text-[#F5F5F5]">Historial de Simulacros</h3>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
            {labState.simulacroHistory.slice(0, 6).map((h) => (
              <div key={h.id} className="rounded border border-[#1F1F1F] bg-[#000000] p-3 text-xs">
                <div className="flex items-center justify-between font-mono">
                  <span className="text-[#A3A3A3]">{new Date(h.completedAt).toLocaleDateString()}</span>
                  <span className="font-semibold tabular-nums text-[#10B981]">{h.totalScore}/100</span>
                </div>
                <div className="mt-1 text-[11px] text-[#A3A3A3]">
                  A Mano: {h.phaseScores.aMano} · Refactor: {h.phaseScores.refactoring} · IA: {h.phaseScores.agenteIa}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
