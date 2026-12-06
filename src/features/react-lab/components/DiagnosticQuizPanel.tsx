import React, { useMemo, useState } from 'react';
import { DIAGNOSTIC_QUIZ_10, PLAYBOOKS } from '../data/learnContent';
import type { CompetencyAxis } from '../types';

interface DiagnosticQuizPanelProps {
  onOpenLabChallenge: (challengeId: string) => void;
  onOpenPlaybook: (playbookId: string) => void;
}

const AXIS_RECOMMENDATIONS: Record<
  CompetencyAxis,
  { label: string; playbookId: string; challengeId: string; challengeTitle: string }
> = {
  tsEstricto: {
    label: 'TypeScript Estricto & Narrowing',
    playbookId: PLAYBOOKS[0].id,
    challengeId: 'fractions-number-line',
    challengeTitle: 'Recta Numérica y Fracciones Equivalentes',
  },
  cleanArchitecture: {
    label: 'Clean Architecture & Dominio Puro',
    playbookId: PLAYBOOKS[1].id,
    challengeId: 'god-component-refactoring',
    challengeTitle: 'Descomposición de God Component',
  },
  asincronia: {
    label: 'Asincronía & Cancelación Segura',
    playbookId: PLAYBOOKS[2].id,
    challengeId: 'race-condition-abort-controller',
    challengeTitle: 'Race Conditions y AbortController',
  },
  testing: {
    label: 'Testing & Contratos Inmutables',
    playbookId: PLAYBOOKS[3].id,
    challengeId: 'geometry-undo-redo-command',
    challengeTitle: 'Undo / Redo con Patrón Command',
  },
  refactoring: {
    label: 'Refactoring & Algoritmia Frontend',
    playbookId: PLAYBOOKS[4].id,
    challengeId: 'adaptive-algebra-evaluator',
    challengeTitle: 'Evaluador Algebraico (Shunting-Yard)',
  },
  auditoriaIa: {
    label: 'Auditoría de Código IA & Seguridad',
    playbookId: PLAYBOOKS[5].id,
    challengeId: 'ai-pyramid-audit-bugs',
    challengeTitle: 'Auditoría Crítica de PR Generado por IA',
  },
};

export const DiagnosticQuizPanel: React.FC<DiagnosticQuizPanelProps> = ({
  onOpenLabChallenge,
  onOpenPlaybook,
}) => {
  const [answers, setAnswers] = useState<Record<string, number>>({});

  const answeredCount = Object.keys(answers).length;
  const totalCount = DIAGNOSTIC_QUIZ_10.length;

  const summary = useMemo(() => {
    let correct = 0;
    const perAxis: Record<CompetencyAxis, { total: number; correct: number }> = {
      tsEstricto: { total: 0, correct: 0 },
      cleanArchitecture: { total: 0, correct: 0 },
      asincronia: { total: 0, correct: 0 },
      testing: { total: 0, correct: 0 },
      refactoring: { total: 0, correct: 0 },
      auditoriaIa: { total: 0, correct: 0 },
    };

    for (const q of DIAGNOSTIC_QUIZ_10) {
      perAxis[q.competency].total += 1;
      const chosen = answers[q.id];
      if (chosen === q.correctIndex) {
        correct += 1;
        perAxis[q.competency].correct += 1;
      }
    }

    let weakestAxis: CompetencyAxis = 'cleanArchitecture';
    let lowestRatio = 2;
    for (const axis of Object.keys(perAxis) as CompetencyAxis[]) {
      const bucket = perAxis[axis];
      if (bucket.total === 0) continue;
      const ratio = bucket.correct / bucket.total;
      if (ratio < lowestRatio) {
        lowestRatio = ratio;
        weakestAxis = axis;
      }
    }

    return { correct, perAxis, weakestAxis };
  }, [answers]);

  const weakestRec = AXIS_RECOMMENDATIONS[summary.weakestAxis];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-800/40 bg-emerald-950/20 p-3 text-xs">
        <div>
          <span className="font-semibold text-emerald-300">🎯 Nuevo: Quiz con Autoaprendizaje y Selección Múltiple</span>
          <span className="text-zinc-400 block mt-0.5">Practica con 1 o varias respuestas correctas, racha 🔥 y repetición adaptativa de fallos.</span>
        </div>
        <a
          href="/react?tab=quiz"
          className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 font-semibold text-zinc-950 text-xs transition-colors shrink-0"
        >
          Abrir Quiz con Autoaprendizaje →
        </a>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-4">
        <div>
          <h2 className="text-base font-semibold text-[#F5F5F5]">
            Diagnóstico Inicial de 10 Preguntas (6 Competencias)
          </h2>
          <p className="text-xs text-[#A3A3A3]">
            Evaluación rápida para detectar tu eje prioritario antes del simulacro de 3 horas.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs tabular-nums text-[#F5F5F5]">
            {answeredCount}/{totalCount} respondidas · {summary.correct}/{totalCount} aciertos
          </span>
          <button
            type="button"
            onClick={() => setAnswers({})}
            className="rounded-md border border-[#1F1F1F] bg-[#000000] px-3 py-1.5 text-xs text-[#A3A3A3] hover:text-[#F5F5F5]"
          >
            Reiniciar diagnóstico
          </button>
        </div>
      </div>

      {answeredCount === totalCount && (
        <section className="rounded-lg border border-[#10B981]/40 bg-[#0A0A0A] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-[#10B981]">
                Diagnóstico completado · {summary.correct}/{totalCount} ({Math.round((summary.correct / totalCount) * 100)}%)
              </div>
              <h3 className="mt-1 text-base font-semibold text-[#F5F5F5]">
                Eje prioritario a reforzar: {weakestRec.label}
              </h3>
              <p className="mt-1 text-xs text-[#A3A3A3]">
                Empieza repasando el playbook asignado y valida la arquitectura directamente en el laboratorio práctico.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenPlaybook(weakestRec.playbookId)}
                className="rounded-md border border-[#1F1F1F] bg-[#000000] px-3 py-1.5 text-xs font-medium text-[#F5F5F5] hover:border-[#404040]"
              >
                Abrir Playbook recomendado
              </button>
              <button
                type="button"
                onClick={() => onOpenLabChallenge(weakestRec.challengeId)}
                className="rounded-md bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#000000]"
              >
                Practicar: {weakestRec.challengeTitle} →
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {(Object.keys(summary.perAxis) as CompetencyAxis[]).map((axis) => {
              const bucket = summary.perAxis[axis];
              const pct = bucket.total > 0 ? Math.round((bucket.correct / bucket.total) * 100) : 100;
              return (
                <div key={axis} className="rounded border border-[#1F1F1F] bg-[#000000] p-2.5">
                  <div className="truncate text-[11px] text-[#A3A3A3]">
                    {AXIS_RECOMMENDATIONS[axis].label}
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#F5F5F5]">
                    {bucket.correct}/{bucket.total} ({pct}%)
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {DIAGNOSTIC_QUIZ_10.map((q, idx) => {
          const picked = answers[q.id];
          const isAnswered = typeof picked === 'number';
          const isCorrect = picked === q.correctIndex;
          return (
            <article key={q.id} className="rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-4">
              <div className="flex items-center justify-between gap-2 text-xs text-[#A3A3A3]">
                <span className="font-mono">
                  {String(idx + 1).padStart(2, '0')} · {AXIS_RECOMMENDATIONS[q.competency].label}
                </span>
                {isAnswered && (
                  <span className={isCorrect ? 'font-medium text-[#10B981]' : 'font-medium text-[#EF4444]'}>
                    {isCorrect ? 'Correcto' : 'Incorrecto'}
                  </span>
                )}
              </div>
              <h3 className="mt-2 text-sm font-medium text-[#F5F5F5]">{q.question}</h3>

              <div className="mt-3 space-y-1.5">
                {q.options.map((opt, optIdx) => {
                  const chosen = picked === optIdx;
                  const rightOption = q.correctIndex === optIdx;
                  let cls = 'border-[#1F1F1F] bg-[#000000] text-[#D4D4D4] hover:border-[#404040]';
                  if (isAnswered) {
                    if (rightOption) {
                      cls = 'border-[#10B981]/60 bg-[#051B14] text-[#6EE7B7]';
                    } else if (chosen) {
                      cls = 'border-[#EF4444]/60 bg-[#1B0707] text-[#FCA5A5]';
                    }
                  }
                  return (
                    <button
                      key={optIdx}
                      type="button"
                      onClick={() =>
                        setAnswers((prev) => ({
                          ...prev,
                          [q.id]: optIdx,
                        }))
                      }
                      className={`w-full rounded-md border px-3 py-2 text-left text-xs transition-colors ${cls}`}
                    >
                      <span className="mr-2 font-mono text-[#737373]">
                        {String.fromCharCode(65 + optIdx)}.
                      </span>
                      {opt}
                    </button>
                  );
                })}
              </div>

              {isAnswered && (
                <div className="mt-3 rounded border border-[#1F1F1F] bg-[#000000] p-2.5 text-xs text-[#A3A3A3]">
                  <span className="font-semibold text-[#F5F5F5]">Criterio: </span>
                  {q.explanation}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
};
