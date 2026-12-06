import React, { memo, useEffect, useState } from 'react';
import { AcademyButton, AcademyCard, StatusLabel } from '../../components/ui';
import { CodeViewer } from '../../components/CodeViewer';
import type { CognitiveMiniGame } from '../../data/angularBridgeCurriculum';

interface BootcampMiniGameProps {
  game: CognitiveMiniGame;
  initialPassed?: boolean;
  onCompleted?: (passed: boolean) => void;
  className?: string;
}

export const BootcampMiniGame: React.FC<BootcampMiniGameProps> = memo(
  ({ game, initialPassed = false, onCompleted, className = '' }) => {
    const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
    const [submitted, setSubmitted] = useState<boolean>(false);

    useEffect(() => {
      setSelectedOptionId(null);
      setSubmitted(false);
    }, [game.id]);

    const selectedOption = game.options.find(o => o.id === selectedOptionId);
    const isPassed = Boolean((submitted && selectedOption?.isCorrect) || initialPassed);

    const handleSelectOption = (id: string) => {
      if (submitted) return;
      setSelectedOptionId(id);
    };

    const handleSubmit = () => {
      if (!selectedOptionId) return;
      setSubmitted(true);
      const passedNow = Boolean(selectedOption?.isCorrect);
      onCompleted?.(passedNow);
    };

    const handleReset = () => {
      setSelectedOptionId(null);
      setSubmitted(false);
    };

    return (
      <div className={`space-y-4 ${className}`}>
        <AcademyCard className="p-5 md:p-6 space-y-4">
          <div className="rl-border-b flex flex-wrap items-center justify-between gap-2 pb-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--rl-accent-text)' }}>
                <span>🎮 Bloque 4 · Mini-Juego de Fijación Cognitiva</span>
                <span>·</span>
                <span className="font-mono">{game.category}</span>
              </div>
              <h3 className="text-base font-bold rl-text-primary mt-0.5">
                {game.title}
              </h3>
            </div>

            <StatusLabel tone={isPassed ? 'success' : submitted ? 'warning' : 'neutral'}>
              {isPassed ? 'Superado ✓' : submitted ? 'Respuesta Incorrecta' : 'En curso'}
            </StatusLabel>
          </div>

          <p className="text-xs rl-text-primary leading-relaxed">
            {game.scenario}
          </p>

          <div>
            <span className="text-[11px] font-semibold block mb-1" style={{ color: 'var(--rl-danger-text)' }}>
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
            <span className="text-xs font-semibold rl-text-primary block">
              {game.question}
            </span>

            <div className="space-y-2">
              {game.options.map(opt => {
                const isSelected = selectedOptionId === opt.id;
                let optionClasses = 'rl-interactive-tile rl-text-primary';

                if (submitted) {
                  if (opt.isCorrect) {
                    optionClasses = 'rl-tone-success';
                  } else if (isSelected && !opt.isCorrect) {
                    optionClasses = 'rl-tone-danger';
                  }
                } else if (isSelected) {
                  optionClasses = 'rl-interactive-tile-active rl-text-primary';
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
                          className="text-[11px] font-medium"
                          style={{ color: opt.isCorrect ? 'var(--rl-success-text)' : 'var(--rl-danger-text)' }}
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
                <div className="rl-tone-success rounded-xl border p-4 space-y-3">
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <span>🎉</span> ¡Diagnóstico Correcto! Has cazado el bug.
                  </div>
                  <p className="text-xs rl-text-primary">
                    {game.architecturalTakeaway}
                  </p>
                  <div>
                    <span className="text-[11px] font-semibold block mb-1" style={{ color: 'var(--rl-success-text)' }}>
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
                <div className="rl-tone-danger rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs">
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
