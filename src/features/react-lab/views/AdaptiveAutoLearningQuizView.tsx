import React, { useMemo, useState } from 'react';
import {
  ADAPTIVE_QUIZ_BANK,
  COMPETENCY_LABELS,
  type QuizCompetency,
  type QuizQuestion,
} from '../reactLabCoreBundle';

import type { ReactLabPersistedState } from '../../../shared/reactLabMerge';
import { withLearningActivity } from '../hooks/useReactLabSync';

interface UserQuizState {
  answeredQuestions: Record<string, { selectedOptionIds: string[]; isCorrect: boolean; timestamp: number }>;
  failedQueue: string[]; // IDs of questions failed for auto-learning repeat
  streak: number;
  bestStreak: number;
  totalScore: number;
}

interface AdaptiveQuizProps {
  labState?: ReactLabPersistedState;
  updateLabState?: (
    updater: (prev: ReactLabPersistedState) => ReactLabPersistedState,
    opts?: { syncCloud?: boolean; immediate?: boolean }
  ) => void;
}

export const AdaptiveAutoLearningQuizView: React.FC<AdaptiveQuizProps> = ({
  labState,
  updateLabState,
}) => {
  const [quizState, setQuizState] = useState<UserQuizState>(() => {
    if (labState?.adaptiveQuiz) {
      return {
        answeredQuestions: labState.adaptiveQuiz.answeredQuestions || {},
        failedQueue: labState.adaptiveQuiz.failedQueue || [],
        streak: labState.adaptiveQuiz.streak || 0,
        bestStreak: labState.adaptiveQuiz.bestStreak || 0,
        totalScore: labState.adaptiveQuiz.totalScore || 0,
      };
    }
    if (typeof window === 'undefined') {
      return { answeredQuestions: {}, failedQueue: [], streak: 0, bestStreak: 0, totalScore: 0 };
    }
    try {
      const saved = localStorage.getItem('rtv_quiz_adaptive_state');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return { answeredQuestions: {}, failedQueue: [], streak: 0, bestStreak: 0, totalScore: 0 };
  });

  const [activeMode, setActiveMode] = useState<'all' | 'quick5' | 'mistakes'>('all');
  const [selectedCompetency, setSelectedCompetency] = useState<'all' | QuizCompetency>('all');
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>([]);
  const [hasSubmitted, setHasSubmitted] = useState<boolean>(false);

  // Filter questions based on mode and competency
  const activeQuestions: QuizQuestion[] = useMemo(() => {
    let pool = [...ADAPTIVE_QUIZ_BANK];

    if (activeMode === 'mistakes') {
      pool = pool.filter((q) => quizState.failedQueue.includes(q.id));
      if (pool.length === 0) pool = [...ADAPTIVE_QUIZ_BANK]; // fallback if no mistakes
    } else if (activeMode === 'quick5') {
      pool = pool.slice(0, 5);
    }

    if (selectedCompetency !== 'all') {
      const filtered = pool.filter((q) => q.competency === selectedCompetency);
      if (filtered.length > 0) pool = filtered;
    }

    return pool;
  }, [activeMode, selectedCompetency, quizState.failedQueue]);

  const currentQuestion: QuizQuestion | undefined = activeQuestions[currentIndex] || activeQuestions[0];

  const persistState = (next: UserQuizState, historyTitle?: { qId: string; title: string; ok: boolean }) => {
    setQuizState(next);
    try {
      localStorage.setItem('rtv_quiz_adaptive_state', JSON.stringify(next));
    } catch {
      // ignore
    }
    if (updateLabState) {
      const now = Date.now();
      updateLabState(
        (prev) => {
          const base = historyTitle
            ? withLearningActivity(prev, {
                kind: 'quiz',
                targetId: historyTitle.qId,
                title: `Quiz Adaptativo · ${historyTitle.title}`,
                score: historyTitle.ok ? 100 : 0,
                durationSec: 60,
                passed: historyTitle.ok,
                detail: historyTitle.ok ? 'Respuesta correcta' : 'Agregada a cola de repaso',
              })
            : prev;
          return {
            ...base,
            adaptiveQuiz: {
              ...next,
              updatedAt: now,
            },
          };
        },
        { immediate: Boolean(historyTitle) }
      );
    }
  };

  const handleToggleOption = (optId: string) => {
    if (hasSubmitted || !currentQuestion) return;
    if (currentQuestion.type === 'single') {
      setSelectedOptionIds([optId]);
    } else {
      setSelectedOptionIds((prev) =>
        prev.includes(optId) ? prev.filter((id) => id !== optId) : [...prev, optId]
      );
    }
  };

  const handleSubmit = () => {
    if (!currentQuestion || selectedOptionIds.length === 0 || hasSubmitted) return;
    setHasSubmitted(true);

    const correctOptionIds = currentQuestion.options.filter((o) => o.isCorrect).map((o) => o.id);
    const isSuccess =
      selectedOptionIds.length === correctOptionIds.length &&
      selectedOptionIds.every((id) => correctOptionIds.includes(id));

    const nextStreak = isSuccess ? quizState.streak + 1 : 0;
    const nextBest = Math.max(quizState.bestStreak, nextStreak);
    const pointsGained = isSuccess ? 100 + nextStreak * 10 : 0;

    const nextFailedQueue = isSuccess
      ? quizState.failedQueue.filter((id) => id !== currentQuestion.id)
      : Array.from(new Set([...quizState.failedQueue, currentQuestion.id]));

    const nextState: UserQuizState = {
      answeredQuestions: {
        ...quizState.answeredQuestions,
        [currentQuestion.id]: {
          selectedOptionIds,
          isCorrect: isSuccess,
          timestamp: Date.now(),
        },
      },
      failedQueue: nextFailedQueue,
      streak: nextStreak,
      bestStreak: nextBest,
      totalScore: quizState.totalScore + pointsGained,
    };

    persistState(nextState, {
      qId: currentQuestion.id,
      title: currentQuestion.title.slice(0, 60),
      ok: isSuccess,
    });
  };

  const handleNext = () => {
    setSelectedOptionIds([]);
    setHasSubmitted(false);
    if (currentIndex < activeQuestions.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else {
      setCurrentIndex(0);
    }
  };

  const handleResetProgress = () => {
    const empty: UserQuizState = {
      answeredQuestions: {},
      failedQueue: [],
      streak: 0,
      bestStreak: 0,
      totalScore: 0,
    };
    persistState(empty);
    setSelectedOptionIds([]);
    setHasSubmitted(false);
    setCurrentIndex(0);
  };

  if (!currentQuestion) return null;

  const currentResult = hasSubmitted
    ? (() => {
        const correctOptionIds = currentQuestion.options.filter((o) => o.isCorrect).map((o) => o.id);
        return (
          selectedOptionIds.length === correctOptionIds.length &&
          selectedOptionIds.every((id) => correctOptionIds.includes(id))
        );
      })()
    : null;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Top Banner & Mastery Progress */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-5 md:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
              <h1 className="text-lg md:text-xl font-bold tracking-tight text-zinc-100">
                Quiz con Autoaprendizaje Interactivo
              </h1>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Preguntas de entrevistas reales Senior/Staff. Algoritmo adaptativo que repite tus fallos hasta dominarlos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {quizState.streak > 0 && (
              <span className="rounded-lg border border-amber-800/40 bg-amber-950/40 px-3 py-1.5 font-semibold text-amber-300 flex items-center gap-1.5">
                <span>🔥</span> Racha: {quizState.streak} (Mejor: {quizState.bestStreak})
              </span>
            )}
            <span className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 font-mono text-zinc-300">
              Puntos: {quizState.totalScore} XP
            </span>
            {quizState.failedQueue.length > 0 && (
              <span className="rounded-lg border border-rose-800/40 bg-rose-950/40 px-3 py-1.5 font-mono text-rose-300">
                {quizState.failedQueue.length} para repasar
              </span>
            )}
          </div>
        </div>

        {/* Mode Selector Strip */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-850 pt-4">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => {
                setActiveMode('all');
                setCurrentIndex(0);
                setHasSubmitted(false);
                setSelectedOptionIds([]);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                activeMode === 'all'
                  ? 'bg-zinc-100 text-zinc-950 font-semibold'
                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Todas ({ADAPTIVE_QUIZ_BANK.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveMode('quick5');
                setCurrentIndex(0);
                setHasSubmitted(false);
                setSelectedOptionIds([]);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                activeMode === 'quick5'
                  ? 'bg-zinc-100 text-zinc-950 font-semibold'
                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              ⚡ Ráfaga Rápida (5)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveMode('mistakes');
                setCurrentIndex(0);
                setHasSubmitted(false);
                setSelectedOptionIds([]);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                activeMode === 'mistakes'
                  ? 'bg-rose-950 text-rose-300 border border-rose-800/50 font-semibold'
                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              🔁 Repasar Fallos ({quizState.failedQueue.length})
            </button>

            <span className="text-zinc-700 px-1">|</span>

            <select
              value={selectedCompetency}
              onChange={(e) => {
                setSelectedCompetency(e.target.value as any);
                setCurrentIndex(0);
                setHasSubmitted(false);
                setSelectedOptionIds([]);
              }}
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 focus:outline-none"
            >
              <option value="all">Todas las materias</option>
              {Object.entries(COMPETENCY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleResetProgress}
            className="text-[11px] text-zinc-500 hover:text-zinc-300 underline"
          >
            Reiniciar estadísticas
          </button>
        </div>
      </div>

      {/* Active Question Card */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 md:p-8 space-y-6 shadow-sm">
        {/* Question Header & Tags */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-mono text-zinc-400 font-semibold">
              Pregunta {currentIndex + 1} de {activeQuestions.length}
            </span>
            <span className="text-zinc-600">·</span>
            <span className="text-zinc-300 font-medium">
              {COMPETENCY_LABELS[currentQuestion.competency]}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-[11px] font-mono text-zinc-300 uppercase">
              {currentQuestion.difficulty}
            </span>
            <span className="rounded border border-blue-900/50 bg-blue-950/40 px-2.5 py-0.5 text-[11px] text-blue-300">
              {currentQuestion.type === 'single' ? '1 Respuesta Correcta' : 'Selecciona las Correctas'}
            </span>
          </div>
        </div>

        {/* Question Title */}
        <h2 className="text-base md:text-lg font-semibold leading-snug text-zinc-100">
          {currentQuestion.title}
        </h2>

        {/* Optional code snippet */}
        {currentQuestion.codeSnippet && (
          <pre className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/90 p-4 font-mono text-xs text-zinc-200">
            <code>{currentQuestion.codeSnippet}</code>
          </pre>
        )}

        {/* Options List */}
        <div className="space-y-3">
          {currentQuestion.options.map((opt, idx) => {
            const letter = String.fromCharCode(65 + idx); // A, B, C, D
            const isSelected = selectedOptionIds.includes(opt.id);

            let borderClass = 'border-zinc-800 hover:border-zinc-700 bg-zinc-900/50';
            let letterBg = 'bg-zinc-850 text-zinc-300';

            if (hasSubmitted) {
              if (opt.isCorrect) {
                borderClass = 'border-emerald-700 bg-emerald-950/40 text-emerald-100';
                letterBg = 'bg-emerald-600 text-white font-bold';
              } else if (isSelected && !opt.isCorrect) {
                borderClass = 'border-rose-700 bg-rose-950/40 text-rose-100';
                letterBg = 'bg-rose-600 text-white font-bold';
              } else {
                borderClass = 'border-zinc-850 bg-zinc-950/40 opacity-60';
              }
            } else if (isSelected) {
              borderClass = 'border-zinc-200 bg-zinc-900 shadow-sm ring-1 ring-zinc-300/30';
              letterBg = 'bg-zinc-100 text-zinc-950 font-bold';
            }

            return (
              <div
                key={opt.id}
                onClick={() => handleToggleOption(opt.id)}
                className={`w-full rounded-xl border p-4 text-left transition-all cursor-pointer ${borderClass}`}
              >
                <div className="flex items-start gap-3.5">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-mono transition-colors ${letterBg}`}
                  >
                    {letter}
                  </span>
                  <div className="flex-1 space-y-1">
                    <p className="text-xs md:text-sm leading-relaxed text-zinc-200">
                      {opt.text}
                    </p>

                    {/* Explanations shown after submit */}
                    {hasSubmitted && (
                      <div className="pt-2 text-[11px] leading-relaxed">
                        <span className={opt.isCorrect ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-medium'}>
                          {opt.isCorrect ? '✓ Correcta: ' : '✗ Incorrecta: '}
                        </span>
                        <span className="text-zinc-400">{opt.explanation}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-850 pt-5">
          <div className="text-xs text-zinc-400">
            {!hasSubmitted ? (
              <span>
                {currentQuestion.type === 'single'
                  ? 'Selecciona una respuesta y pulsa Comprobar.'
                  : 'Puede haber múltiples respuestas válidas.'}
              </span>
            ) : currentResult ? (
              <span className="font-semibold text-emerald-400 flex items-center gap-1.5">
                <span>✓</span> ¡Excelente! Respuesta correcta (+100 XP)
              </span>
            ) : (
              <span className="font-semibold text-rose-400 flex items-center gap-1.5">
                <span>✗</span> Respuesta incorrecta. Añadida a la cola de repetición.
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {!hasSubmitted ? (
              <button
                type="button"
                disabled={selectedOptionIds.length === 0}
                onClick={handleSubmit}
                className="rounded-xl bg-zinc-100 px-6 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-white disabled:opacity-40 transition-all shadow-sm"
              >
                Comprobar Respuesta
              </button>
            ) : (
              <button
                type="button"
                onClick={handleNext}
                className="rounded-xl bg-zinc-100 px-6 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-white transition-all shadow-sm"
              >
                {currentIndex < activeQuestions.length - 1 ? 'Siguiente Pregunta →' : 'Reiniciar Lista ↻'}
              </button>
            )}
          </div>
        </div>

        {/* Senior Takeaway card after submit */}
        {hasSubmitted && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-xs">
            <span className="font-semibold text-zinc-200">Consejo Senior de Entrevista:</span>
            <p className="mt-1 leading-relaxed text-zinc-400">
              {currentQuestion.seniorTakeaway}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
