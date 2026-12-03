import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactLabPersistedState, StateLabScenarioRecord } from '../../../shared/reactLabMerge';
import {
  STATE_LAB_10_QUESTIONS,
  STATE_LAB_LEARNING_PATHS,
  STATE_LAB_SCENARIOS,
} from '../data/stateLabCurriculum';
import { evaluateCodeExecutionOutcome, evaluateWrittenRubric } from '../engine/evaluationEngine';
import type { LabExecutionController } from '../engine/sandboxRunner';
import { withLearningActivity, withStudyTimeAdded } from '../hooks/useReactLabSync';

interface StateManagementLabViewProps {
  labState: ReactLabPersistedState;
  updateLabState: (
    updater: (prev: ReactLabPersistedState) => ReactLabPersistedState,
    opts?: { syncCloud?: boolean; immediate?: boolean }
  ) => void;
  executionController: LabExecutionController | null;
}

export const StateManagementLabView: React.FC<StateManagementLabViewProps> = ({
  labState,
  updateLabState,
  executionController,
}) => {
  const [activeMode, setActiveMode] = useState<'paths' | 'scenarios'>('scenarios');
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(STATE_LAB_SCENARIOS[0]!.id);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [codeFiles, setCodeFiles] = useState<Record<string, string>>({});
  const [activeFile, setActiveFile] = useState<string>('');
  const [hintsShown, setHintsShown] = useState<number>(0);
  const [runningTests, setRunningTests] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const sandboxRef = useRef<HTMLDivElement | null>(null);

  const scenario = useMemo(
    () => STATE_LAB_SCENARIOS.find((s) => s.id === selectedScenarioId) || STATE_LAB_SCENARIOS[0]!,
    [selectedScenarioId]
  );

  const savedRecord: StateLabScenarioRecord | undefined = labState.stateLab?.scenarios?.[scenario.id];

  useEffect(() => {
    setAnswers(savedRecord?.answers || {});
    const files =
      savedRecord?.codeFiles && Object.keys(savedRecord.codeFiles).length > 0
        ? savedRecord.codeFiles
        : scenario.starterFiles;
    setCodeFiles(files);
    const first =
      Object.keys(files).find((k) => k.startsWith('domain/')) ||
      Object.keys(files)[0] ||
      'App.tsx';
    setActiveFile(first);
    setHintsShown(savedRecord?.hintsRevealed || 0);
    setErrorMsg(null);
  }, [scenario, savedRecord?.answers, savedRecord?.codeFiles, savedRecord?.hintsRevealed]);

  // Active study timer inside State Lab scenarios
  useEffect(() => {
    if (activeMode !== 'scenarios') return undefined;
    const id = setInterval(() => {
      updateLabState((prev) => withStudyTimeAdded(prev, 15, `state-lab:${scenario.id}`), {
        syncCloud: false,
      });
    }, 15_000);
    return () => clearInterval(id);
  }, [activeMode, scenario.id, updateLabState]);

  const handleToggleLearningPath = (pathId: string) => {
    const now = Date.now();
    updateLabState(
      (prev) => {
        const current = prev.stateLab?.learningPathsCompleted || {};
        const nextMap = { ...current };
        if (nextMap[pathId]) delete nextMap[pathId];
        else nextMap[pathId] = now;
        return {
          ...prev,
          stateLab: {
            ...prev.stateLab,
            learningPathsCompleted: nextMap,
            updatedAt: now,
          },
        };
      },
      { immediate: true }
    );
  };

  const handleRevealHint = () => {
    const nextCount = Math.min(scenario.hints.length, hintsShown + 1);
    setHintsShown(nextCount);
    const now = Date.now();
    updateLabState((prev) => {
      const prevRec = prev.stateLab?.scenarios?.[scenario.id] || {
        scenarioId: scenario.id,
        status: 'in_progress' as const,
        attempts: 0,
        hintsRevealed: 0,
        bestScore: 0,
        passed: false,
        answers,
        codeFiles,
        testPassed: false,
        timeSpentSec: 0,
        updatedAt: now,
      };
      return {
        ...prev,
        stateLab: {
          ...prev.stateLab,
          scenarios: {
            ...prev.stateLab?.scenarios,
            [scenario.id]: {
              ...prevRec,
              hintsRevealed: Math.max(prevRec.hintsRevealed || 0, nextCount),
              updatedAt: now,
            },
          },
          updatedAt: now,
        },
      };
    });
  };

  const handleEvaluateScenario = async (filesOverride?: Record<string, string>) => {
    setRunningTests(true);
    setErrorMsg(null);
    const targetFiles = filesOverride || codeFiles;

    try {
      const combinedWritten = STATE_LAB_10_QUESTIONS.map(
        (q) => `${q.label}\n${answers[q.key] || ''}`
      ).join('\n\n');
      const writtenEval = evaluateWrittenRubric(combinedWritten, scenario.writtenRubric);

      let testEval = evaluateCodeExecutionOutcome({
        ok: false,
        tests: [],
        audit: null,
        errorMessage: 'Sin ejecutar',
      });

      if (executionController && sandboxRef.current) {
        const outcome = await executionController.execute({
          runId: `sl-${scenario.id}-${Date.now()}`,
          files: new Map(Object.entries(targetFiles)),
          entryFile: 'App.tsx',
          testFile: scenario.testFile,
          networkMode: 'fast',
          iframeContainer: sandboxRef.current,
        });
        testEval = evaluateCodeExecutionOutcome({
          ok: outcome.ok,
          tests: outcome.tests,
          audit: outcome.audit,
          errorMessage: outcome.errorMessage,
        });
      }

      const combinedScore = Math.round(writtenEval.score * 0.55 + testEval.score * 0.45);
      const passed = writtenEval.passed && testEval.passed && combinedScore >= 65;
      const now = Date.now();

      const combinedEvaluation = {
        score: combinedScore,
        passed,
        dimensions: [...writtenEval.dimensions, ...testEval.dimensions],
        passedCriteria: [...writtenEval.passedCriteria, ...testEval.passedCriteria],
        failedCriteria: [...writtenEval.failedCriteria, ...testEval.failedCriteria],
        explanation: `Arquitectura de estado (${writtenEval.score}/100) + Sandbox código (${testEval.score}/100) = Global ${combinedScore}/100.`,
        suggestions: Array.from(new Set([...writtenEval.suggestions, ...testEval.suggestions])).slice(0, 5),
        evaluatedAt: now,
        source: 'hybrid' as const,
      };

      updateLabState(
        (prev) => {
          const prevRec = prev.stateLab?.scenarios?.[scenario.id];
          const best = Math.max(prevRec?.bestScore || 0, combinedScore);
          const everPassed = Boolean(prevRec?.passed || passed);
          const nextRec: StateLabScenarioRecord = {
            scenarioId: scenario.id,
            status: everPassed ? 'passed' : 'needs_review',
            attempts: (prevRec?.attempts || 0) + 1,
            hintsRevealed: Math.max(prevRec?.hintsRevealed || 0, hintsShown),
            bestScore: best,
            passed: everPassed,
            answers: { ...answers },
            codeFiles: { ...targetFiles },
            testPassed: Boolean(prevRec?.testPassed || testEval.passed),
            lastEvaluation: combinedEvaluation,
            timeSpentSec: (prevRec?.timeSpentSec || 0) + 120,
            updatedAt: now,
          };

          const withAct = withLearningActivity(prev, {
            kind: 'state_lab',
            targetId: scenario.id,
            title: `State Lab · ${scenario.title}`,
            score: combinedScore,
            durationSec: 600,
            passed,
            detail: combinedEvaluation.explanation,
          });

          return {
            ...withAct,
            stateLab: {
              ...withAct.stateLab,
              scenarios: {
                ...withAct.stateLab?.scenarios,
                [scenario.id]: nextRec,
              },
              updatedAt: now,
            },
          };
        },
        { immediate: true }
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error evaluando escenario');
    } finally {
      setRunningTests(false);
    }
  };

  const completedPathsCount = Object.keys(labState.stateLab?.learningPathsCompleted || {}).length;
  const passedScenariosCount = STATE_LAB_SCENARIOS.filter(
    (s) => labState.stateLab?.scenarios?.[s.id]?.passed
  ).length;

  return (
    <div className="space-y-6" data-testid="state-lab-view">
      {/* Banner */}
      <div className="rl-card rounded-2xl p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-0.5 font-semibold text-cyan-300">
                STATE MANAGEMENT LAB
              </span>
              <span className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-slate-300">
                {completedPathsCount}/15 rutas revisadas · {passedScenariosCount}/10 escenarios aprobados
              </span>
            </div>
            <h1 className="mt-2 text-xl font-bold tracking-tight text-slate-50">
              Laboratorio de Gestión de Estado y Decisiones de Arquitectura UI
            </h1>
            <p className="mt-1 max-w-3xl text-xs text-slate-400">
              Domina los 15 patrones esenciales de estado y resuelve 10 escenarios reales respondiendo ownership,
              estado derivado, race conditions, rollback optimista y tests ejecutables en sandbox.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveMode('scenarios')}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
                activeMode === 'scenarios'
                  ? 'bg-cyan-600 text-white'
                  : 'border border-slate-700 bg-slate-900 text-slate-200'
              }`}
            >
              10 Escenarios Prácticos
            </button>
            <button
              type="button"
              onClick={() => setActiveMode('paths')}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
                activeMode === 'paths'
                  ? 'bg-cyan-600 text-white'
                  : 'border border-slate-700 bg-slate-900 text-slate-200'
              }`}
            >
              15 Rutas de Aprendizaje
            </button>
          </div>
        </div>
      </div>

      {/* 15 LEARNING PATHS */}
      {activeMode === 'paths' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {STATE_LAB_LEARNING_PATHS.map((path) => {
            const done = Boolean(labState.stateLab?.learningPathsCompleted?.[path.id]);
            return (
              <article key={path.id} className="rl-card rounded-2xl p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-cyan-300">
                      RUTA #{String(path.number).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleLearningPath(path.id)}
                      className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                        done
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/50'
                          : 'bg-slate-900 text-slate-400 border border-slate-700'
                      }`}
                    >
                      {done ? 'Dominada ✓' : 'Marcar estudiada'}
                    </button>
                  </div>
                  <h2 className="text-sm font-bold text-slate-100">{path.title}</h2>
                  <p className="text-xs text-slate-300">{path.problemSolved}</p>
                  <div className="rounded-lg border border-red-900/40 bg-red-950/20 p-2 font-mono text-[11px] text-red-200">
                    ✗ Evita: {path.antiPattern}
                  </div>
                  <div className="rounded-lg border border-emerald-900/40 bg-emerald-950/20 p-2 font-mono text-[11px] text-emerald-200">
                    ✓ Limpio: {path.cleanExample}
                  </div>
                </div>
                <div className="border-t border-slate-800 pt-2 text-[11px] text-slate-400 space-y-1">
                  <div>
                    <strong className="text-slate-200">Cuándo usar:</strong> {path.whenToUse}
                  </div>
                  <div>
                    <strong className="text-slate-200">Cuándo evitar:</strong> {path.avoidWhen}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 10 PRACTICAL SCENARIOS */}
      {activeMode === 'scenarios' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <aside className="lg:col-span-4 space-y-2">
            {STATE_LAB_SCENARIOS.map((sc) => {
              const rec = labState.stateLab?.scenarios?.[sc.id];
              const isSelected = sc.id === scenario.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setSelectedScenarioId(sc.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    isSelected
                      ? 'border-cyan-500 bg-cyan-950/25'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-cyan-300">{sc.category}</span>
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                        rec?.passed
                          ? 'bg-emerald-950 text-emerald-300'
                          : rec?.bestScore
                            ? 'bg-amber-950 text-amber-300'
                            : 'bg-slate-900 text-slate-400'
                      }`}
                    >
                      {rec?.bestScore ? `${rec.bestScore}/100` : 'Pendiente'}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-semibold text-slate-100">{sc.title}</div>
                </button>
              );
            })}
          </aside>

          <section className="lg:col-span-8 rl-card rounded-2xl p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <div className="font-mono text-[11px] text-cyan-300">{scenario.category}</div>
                <h2 className="mt-1 text-base font-bold text-slate-50">{scenario.title}</h2>
                <p className="mt-1 text-xs text-slate-300">{scenario.context}</p>
              </div>
              <button
                type="button"
                onClick={handleRevealHint}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
              >
                Pista ({hintsShown}/{scenario.hints.length})
              </button>
            </div>

            {hintsShown > 0 && (
              <div className="rounded-xl border border-amber-700/40 bg-amber-950/25 p-3 text-xs text-amber-200 space-y-1">
                {scenario.hints.slice(0, hintsShown).map((h, i) => (
                  <div key={i}>Pista {i + 1}: {h}</div>
                ))}
              </div>
            )}

            {/* 10 Architecture Questions */}
            <div className="space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Análisis Arquitectónico de Estado (10 Preguntas Clave)
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {scenario.questions.map((q) => (
                  <div key={q.key} className="space-y-1">
                    <label className="block text-[11px] font-medium text-slate-200">
                      {q.label}
                    </label>
                    <textarea
                      rows={2}
                      value={answers[q.key] || ''}
                      onChange={(e) =>
                        setAnswers((prev) => ({ ...prev, [q.key]: e.target.value }))
                      }
                      placeholder={q.placeholder}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Real Code & Tests Sandbox */}
            <div className="space-y-2 border-t border-slate-800 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Implementación Pura + Tests en Sandbox
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(codeFiles).map((fname) => (
                    <button
                      key={fname}
                      type="button"
                      onClick={() => setActiveFile(fname)}
                      className={`rounded px-2 py-1 font-mono text-[11px] ${
                        activeFile === fname
                          ? 'bg-slate-100 text-slate-950 font-semibold'
                          : 'border border-slate-800 bg-slate-900 text-slate-300'
                      }`}
                    >
                      {fname}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setCodeFiles(scenario.referenceFiles);
                      void handleEvaluateScenario(scenario.referenceFiles);
                    }}
                    className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:border-slate-500"
                  >
                    Cargar Código Referencia
                  </button>
                </div>
              </div>

              <textarea
                rows={11}
                spellCheck={false}
                value={codeFiles[activeFile] || ''}
                onChange={(e) =>
                  setCodeFiles((prev) => ({ ...prev, [activeFile]: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-700 bg-[#070A0F] p-3 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-700/60 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={runningTests}
                onClick={() => void handleEvaluateScenario()}
                className="rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-60"
              >
                {runningTests ? 'Evaluando Código y Rúbrica...' : 'Evaluar Decisiones + Ejecutar Sandbox'}
              </button>
              <button
                type="button"
                onClick={() => setCodeFiles(scenario.starterFiles)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300"
              >
                Reiniciar Código
              </button>
            </div>
            <div ref={sandboxRef} className="hidden" aria-hidden="true" />

            {savedRecord?.lastEvaluation && (
              <div
                className={`rounded-xl border p-4 space-y-2.5 ${
                  savedRecord.lastEvaluation.passed
                    ? 'border-emerald-700/60 bg-emerald-950/25'
                    : 'border-amber-700/60 bg-amber-950/25'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold text-slate-100">Evaluación Integrada</span>
                  <span className="font-mono text-xs font-bold text-cyan-300">
                    {savedRecord.lastEvaluation.score}/100 ·{' '}
                    {savedRecord.lastEvaluation.passed ? 'APROBADO' : 'MEJORABLE'}
                  </span>
                </div>
                <p className="text-xs text-slate-200">{savedRecord.lastEvaluation.explanation}</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {savedRecord.lastEvaluation.dimensions.map((d) => (
                    <div key={d.dimension} className="rounded-lg border border-slate-800 bg-slate-950/80 p-2 text-[11px]">
                      <div className="flex justify-between font-semibold text-slate-200">
                        <span>{d.dimension}</span>
                        <span className="font-mono">{d.score}/100</span>
                      </div>
                      <div className="mt-1 text-slate-400">{d.feedback}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
