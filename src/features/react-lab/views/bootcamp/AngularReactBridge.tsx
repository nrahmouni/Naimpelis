import React, { memo, useState } from 'react';
import { AcademyButton, AcademyCard, StatusLabel } from '../../components/ui';
import { CodeViewer } from '../../components/CodeViewer';
import type { DayCurriculumBridge } from '../../data/angularBridgeCurriculum';

interface AngularReactBridgeProps {
  dayBridge: DayCurriculumBridge;
  onOpenSafetyNet?: () => void;
  className?: string;
}

export const AngularReactBridge: React.FC<AngularReactBridgeProps> = memo(
  ({ dayBridge, className = '' }) => {
    const [selectedTab, setSelectedTab] = useState<'concepts' | 'code' | 'pitfalls' | 'diagram'>('concepts');
    const [codeViewMode, setCodeViewMode] = useState<'sideBySide' | 'angular' | 'react'>('sideBySide');
    const [showSafetyNetModal, setShowSafetyNetModal] = useState<boolean>(false);
    const [activeSafetyNetKey, setActiveSafetyNetKey] = useState<string>(
      Object.keys(dayBridge.safetyNets)[0] || ''
    );

    const activeSafetyNet = dayBridge.safetyNets[activeSafetyNetKey] || Object.values(dayBridge.safetyNets)[0];

    return (
      <div className={`space-y-4 ${className}`}>
        {/* Header Strip with Safety Net CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--rl-bg-elevated)] border border-[var(--rl-border)] rounded-xl p-4">
          <div className="flex items-center gap-3">
            <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-red-500/10 text-red-400 font-bold text-sm border border-red-500/30">
              NG
            </span>
            <span className="text-gray-400 text-xs">➔</span>
            <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-cyan-500/10 text-cyan-400 font-bold text-sm border border-cyan-500/30">
              RE
            </span>
            <div>
              <div className="text-xs font-semibold text-[var(--rl-text-primary)]">
                El Puente Angular ➔ React (Decodificador Mental)
              </div>
              <div className="text-[11px] text-[var(--rl-text-secondary)]">
                Traductor conceptual para expertos en Angular migrando a React 19
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <AcademyButton
              variant="secondary"
              size="sm"
              onClick={() => setShowSafetyNetModal(true)}
              className="text-xs border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
            >
              🛡️ ¿Atascado? Red de Seguridad Angular
            </AcademyButton>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-1.5 border-b border-[var(--rl-border)] pb-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedTab('concepts')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              selectedTab === 'concepts'
                ? 'rl-pill-btn-active'
                : 'rl-pill-btn'
            }`}
          >
            Mapeo Conceptual ({dayBridge.conceptMappings.length})
          </button>
          <button
            type="button"
            onClick={() => setSelectedTab('code')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              selectedTab === 'code'
                ? 'rl-pill-btn-active'
                : 'rl-pill-btn'
            }`}
          >
            Código Lado a Lado
          </button>
          <button
            type="button"
            onClick={() => setSelectedTab('diagram')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              selectedTab === 'diagram'
                ? 'rl-pill-btn-active'
                : 'rl-pill-btn'
            }`}
          >
            Diagrama Arquitectónico
          </button>
          <button
            type="button"
            onClick={() => setSelectedTab('pitfalls')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              selectedTab === 'pitfalls'
                ? 'rl-pill-btn-active'
                : 'rl-pill-btn'
            }`}
          >
            Trampas Habituales ({dayBridge.pitfalls.length})
          </button>
        </div>

        {/* Tab 1: Conceptual Mapping */}
        {selectedTab === 'concepts' && (
          <div className="grid grid-cols-1 gap-3">
            {dayBridge.conceptMappings.map((map, idx) => (
              <AcademyCard key={idx} className="p-4 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-2 border-b border-[var(--rl-border)]">
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-red-400">
                      En Angular
                    </span>
                    <div className="font-mono text-xs text-[var(--rl-text-primary)] font-semibold bg-red-950/20 p-2 rounded border border-red-500/20">
                      {map.angularConcept}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-cyan-400">
                      En React 19
                    </span>
                    <div className="font-mono text-xs text-[var(--rl-text-primary)] font-semibold bg-cyan-950/20 p-2 rounded border border-cyan-500/20">
                      {map.reactConcept}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <span className="font-semibold text-gray-300">Cambio de mentalidad: </span>
                    <span className="text-[var(--rl-text-secondary)]">{map.mentalShift}</span>
                  </div>
                  <div className="flex items-start gap-2 bg-amber-950/20 p-2 rounded border border-amber-500/20 text-amber-300">
                    <span className="font-bold">⚠️ Trampa común:</span>
                    <span className="text-amber-200/90">{map.pitfall}</span>
                  </div>
                  <div className="text-[11px] text-emerald-400 font-medium">
                    💡 Regla de oro: {map.ruleOfThumb}
                  </div>
                </div>
              </AcademyCard>
            ))}
          </div>
        )}

        {/* Tab 2: Code Side-by-Side */}
        {selectedTab === 'code' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--rl-text-primary)]">
                {dayBridge.codeComparisons[0]?.title}
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setCodeViewMode('sideBySide')}
                  className={`px-2.5 py-1 text-[11px] rounded ${
                    codeViewMode === 'sideBySide' ? 'bg-blue-600 text-white' : 'border text-gray-400'
                  }`}
                >
                  Comparativa Dividida
                </button>
                <button
                  type="button"
                  onClick={() => setCodeViewMode('angular')}
                  className={`px-2.5 py-1 text-[11px] rounded ${
                    codeViewMode === 'angular' ? 'bg-red-600 text-white' : 'border text-gray-400'
                  }`}
                >
                  Solo Angular
                </button>
                <button
                  type="button"
                  onClick={() => setCodeViewMode('react')}
                  className={`px-2.5 py-1 text-[11px] rounded ${
                    codeViewMode === 'react' ? 'bg-cyan-600 text-white' : 'border text-gray-400'
                  }`}
                >
                  Solo React 19
                </button>
              </div>
            </div>

            {dayBridge.codeComparisons.map((pair, idx) => (
              <div key={idx} className="space-y-3">
                {codeViewMode === 'sideBySide' ? (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <CodeViewer
                      code={pair.angularCode}
                      language="angular"
                      title="Angular 18+ (Signals / Standalone)"
                      badge="Angular"
                      maxHeight="max-h-[420px]"
                    />
                    <CodeViewer
                      code={pair.reactCode}
                      language="tsx"
                      title="React 19 (Idiomático)"
                      badge="React"
                      maxHeight="max-h-[420px]"
                    />
                  </div>
                ) : codeViewMode === 'angular' ? (
                  <CodeViewer
                    code={pair.angularCode}
                    language="angular"
                    title="Angular 18+ (Signals)"
                    badge="Angular"
                    maxHeight="max-h-[500px]"
                  />
                ) : (
                  <CodeViewer
                    code={pair.reactCode}
                    language="tsx"
                    title="React 19 (Idiomático)"
                    badge="React"
                    maxHeight="max-h-[500px]"
                  />
                )}

                <div className="bg-[var(--rl-bg-elevated)] p-3 rounded-xl border border-[var(--rl-border)] space-y-1.5">
                  <div className="text-xs font-semibold text-gray-300">
                    Notas de arquitectura y diferencias clave:
                  </div>
                  <ul className="text-xs text-[var(--rl-text-secondary)] space-y-1">
                    {pair.architecturalNotes.map((note, nIdx) => (
                      <li key={nIdx} className="flex items-start gap-2">
                        <span className="text-blue-400 font-bold">→</span>
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tab 3: Architecture Diagram */}
        {selectedTab === 'diagram' && (
          <AcademyCard className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--rl-text-primary)]">
                Diagrama de Flujo y Reconciliación del Día {dayBridge.day}
              </span>
              <StatusLabel tone="accent">ASCII Architecture</StatusLabel>
            </div>
            <CodeViewer
              code={dayBridge.asciiDiagram}
              language="ascii"
              showLineNumbers={false}
              maxHeight="max-h-[450px]"
            />
          </AcademyCard>
        )}

        {/* Tab 4: Pitfalls */}
        {selectedTab === 'pitfalls' && (
          <AcademyCard className="p-4 space-y-3">
            <div className="text-xs font-semibold text-[var(--rl-text-primary)]">
              Trampas y Errores Típicos para Desarrolladores de Angular
            </div>
            <div className="space-y-2.5">
              {dayBridge.pitfalls.map((pitfall, pIdx) => (
                <div
                  key={pIdx}
                  className="p-3 rounded-lg border border-red-500/20 bg-red-950/10 text-xs space-y-1"
                >
                  <div className="font-semibold text-red-300 flex items-center gap-2">
                    <span>⚠️</span>
                    <span>Punto Crítico #{pIdx + 1}</span>
                  </div>
                  <p className="text-[var(--rl-text-secondary)] leading-relaxed">{pitfall}</p>
                </div>
              ))}
            </div>
          </AcademyCard>
        )}

        {/* Interactive Safety Net Modal */}
        {showSafetyNetModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-fadeIn">
            <div className="bg-[var(--rl-bg-surface)] border border-[var(--rl-border-strong)] rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5 md:p-6 space-y-5 shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-[var(--rl-border)] pb-3">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
                    <span>🛡️</span>
                    <span>Red de Seguridad: Piensa en Angular, Resuelve en React</span>
                  </div>
                  <h3 className="text-base font-bold text-[var(--rl-text-primary)] mt-0.5">
                    Transpilación Mental Paso a Paso
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSafetyNetModal(false)}
                  className="text-gray-400 hover:text-white p-1 rounded-lg text-sm"
                >
                  ✕
                </button>
              </div>

              {activeSafetyNet ? (
                <div className="space-y-4">
                  <div>
                    <span className="text-xs font-semibold text-red-400 block mb-1">
                      1. Cómo lo pensarías en Angular (Signals / TS):
                    </span>
                    <CodeViewer
                      code={activeSafetyNet.angularSolution}
                      language="angular"
                      badge="Angular Solution"
                      maxHeight="max-h-[200px]"
                    />
                  </div>

                  <div className="bg-[var(--rl-bg-elevated)] p-4 rounded-xl border border-[var(--rl-border)] space-y-2">
                    <span className="text-xs font-semibold text-amber-300 block">
                      2. El Puente de Transpilación Mental:
                    </span>
                    <ol className="text-xs text-[var(--rl-text-secondary)] space-y-1.5 list-decimal list-inside">
                      {activeSafetyNet.mentalTranspilationSteps.map((step, sIdx) => (
                        <li key={sIdx} className="leading-relaxed">
                          <strong className="text-[var(--rl-text-primary)]">
                            {step.split(':')[0]}:
                          </strong>{' '}
                          {step.split(':')[1] || ''}
                        </li>
                      ))}
                    </ol>
                  </div>

                  <div>
                    <span className="text-xs font-semibold text-cyan-400 block mb-1">
                      3. Equivalente Idiomático en React 19:
                    </span>
                    <CodeViewer
                      code={activeSafetyNet.reactIdiomaticSolution}
                      language="tsx"
                      badge="React Idiomatic"
                      maxHeight="max-h-[220px]"
                    />
                  </div>

                  <div className="text-xs text-gray-400 space-y-1 border-t border-[var(--rl-border)] pt-3">
                    <span className="font-semibold text-gray-300">Por qué funciona:</span>
                    <ul className="list-disc list-inside space-y-0.5">
                      {activeSafetyNet.keyDifferencesExplained.map((diff, dIdx) => (
                        <li key={dIdx}>{diff}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-gray-400 py-6 text-center">
                  Esta lección cubre conceptos transversales de arquitectura.
                </div>
              )}

              <div className="flex justify-end pt-2 border-t border-[var(--rl-border)]">
                <AcademyButton
                  variant="primary"
                  size="md"
                  onClick={() => setShowSafetyNetModal(false)}
                >
                  Entendido, volver al código →
                </AcademyButton>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
AngularReactBridge.displayName = 'AngularReactBridge';
