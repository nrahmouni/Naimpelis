import React, { memo, useState } from 'react';
import { AcademyButton, AcademyCard, StatusLabel } from '../../components/ui';
import { CodeViewer } from '../../components/CodeViewer';
import type { CognitiveMiniGame } from '../../data/angularBridgeCurriculum';

interface BootcampMiniGameProps {
  game: CognitiveMiniGame;
  onCompleted?: (passed: boolean) => void;
  className?: string;
}

export const BootcampMiniGame: React.FC<BootcampMiniGameProps> = memo(
  ({ game, onCompleted, className = '' }) => {
    const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
    const [submitted, setSubmitted] = useState<boolean>(false);

    const selectedOption = game.options.find(o => o.id === selectedOptionId);
    const isPassed = Boolean(submitted && selectedOption?.isCorrect);

    const handleSelectOption = (id: string) => {
      if (submitted) return;
      setSelectedOptionId(id);
    };

    const handleSubmit = () => {
      if (!selectedOptionId) return;
      setSubmitted(true);
      if (selectedOption?.isCorrect && onCompleted) {
        onCompleted(true);
      }
    };

    const handleReset = () => {
      setSelectedOptionId(null);
      setSubmitted(false);
    };

    return (
      <div className={`space-y-4 ${className}`}>
        <AcademyCard className="p-5 md:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rl-border)] pb-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-purple-400">
                <span>🎮 Bloque 4 · Mini-Juego de Fijación Cognitiva</span>
                <span>·</span>
                <span className="font-mono">{game.category}</span>
              </div>
              <h3 className="text-base font-bold text-[var(--rl-text-primary)] mt-0.5">
                {game.title}
              </h3>
            </div>

            <StatusLabel tone={submitted ? (isPassed ? 'success' : 'warning') : 'neutral'}>
              {submitted ? (isPassed ? 'Superado ✓' : 'Respuesta Incorrecta') : 'En curso'}
            </StatusLabel>
          </div>

          <p className="text-xs text-[var(--rl-text-primary)] leading-relaxed">
            {game.scenario}
          </p>

          <div>
            <span className="text-[11px] font-semibold text-red-400 block mb-1">
              Código con Defecto Oculto:
            </span>
            <CodeViewer
              code={game.buggyCode}
              language="tsx"
              badge="Buggy Code"
              maxHeight="max-h-[300px]"
            />
          </div>

          <div className="space-y-2 pt-2">
            <span className="text-xs font-semibold text-[var(--rl-text-primary)] block">
              {game.question}
            </span>

            <div className="space-y-2">
              {game.options.map(opt => {
                const isSelected = selectedOptionId === opt.id;
                let optionClasses = 'border-[var(--rl-border)] hover:border-[var(--rl-border-strong)]';

                if (submitted) {
                  if (opt.isCorrect) {
                    optionClasses = 'border-emerald-500 bg-emerald-950/20 text-emerald-300';
                  } else if (isSelected && !opt.isCorrect) {
                    optionClasses = 'border-red-500 bg-red-950/20 text-red-300';
                  }
                } else if (isSelected) {
                  optionClasses = 'border-[var(--rl-accent)] bg-[var(--rl-accent-soft)] text-[var(--rl-accent-text)]';
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectOption(opt.id)}
                    disabled={submitted}
                    className={`w-full text-left p-3 rounded-xl border text-xs transition-colors flex items-start gap-2.5 ${optionClasses}`}
                  >
                    <span className="font-mono font-bold mt-0.5">
                      {opt.id.toUpperCase()}.
                    </span>
                    <div className="flex-1 space-y-1">
                      <div>{opt.text}</div>
                      {submitted && (isSelected || opt.isCorrect) && (
                        <div
                          className={`text-[11px] ${
                            opt.isCorrect ? 'text-emerald-400 font-medium' : 'text-red-400'
                          }`}
                        >
                          {opt.explanation}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {!submitted ? (
            <div className="flex justify-end pt-2">
              <AcademyButton
                variant="primary"
                size="md"
                disabled={!selectedOptionId}
                onClick={handleSubmit}
              >
                Comprobar Hipótesis de Depuración →
              </AcademyButton>
            </div>
          ) : (
            <div className="space-y-4 pt-2">
              {isPassed ? (
                <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-4 space-y-3">
                  <div className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                    <span>🎉</span> ¡Diagnóstico Correcto! Has cazado el bug.
                  </div>
                  <p className="text-xs text-gray-300">
                    {game.architecturalTakeaway}
                  </p>
                  <div>
                    <span className="text-[11px] font-semibold text-emerald-400 block mb-1">
                      Solución Refactorizada Canónica:
                    </span>
                    <CodeViewer
                      code={game.fixedCode}
                      language="tsx"
                      badge="Solución Corregida"
                      maxHeight="max-h-[250px]"
                    />
                  </div>
                </div>
              ) : (
                <div className="bg-red-950/20 border border-red-500/30 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-red-300">
                    No es la causa raíz del problema. Analiza el ciclo de render o estabilidad referencial e inténtalo de nuevo.
                  </div>
                  <AcademyButton variant="secondary" size="sm" onClick={handleReset}>
                    Reintentar Mini-Juego ↺
                  </AcademyButton>
                </div>
              )}
            </div>
          )}
        </AcademyCard>
      </div>
    );
  }
);
BootcampMiniGame.displayName = 'BootcampMiniGame';
