import React, { memo, useState } from 'react';
import { AcademyButton, AcademyCard, StatusLabel } from './ui';
import { CodeViewer } from './CodeViewer';

export interface ArchitectureNode {
  id: string;
  label: string;
  category: 'ui' | 'state' | 'effect' | 'async' | 'cache' | 'backend' | 'angular';
  description: string;
}

export interface ArchitectureChallenge {
  id: string;
  title: string;
  mission: string;
  correctSequence: string[]; // Node IDs in correct architectural order
  availableNodes: ArchitectureNode[];
  explanation: string;
  asciiSolution: string;
}

export const ARCHITECTURE_CHALLENGES: ArchitectureChallenge[] = [
  {
    id: 'arch-c1',
    title: 'Desafío 1: Flujo Unidireccional de React 19 (Render Loop)',
    mission: 'Ordena la secuencia exacta que sigue React 19 desde que el usuario interactúa hasta que el navegador actualiza los píxeles.',
    correctSequence: ['evt', 'setter', 'reexec', 'fiber', 'commit'],
    availableNodes: [
      { id: 'evt', label: '1. Evento de Usuario (onClick)', category: 'ui', description: 'El usuario presiona un botón en el navegador.' },
      { id: 'setter', label: '2. Invocación de setState()', category: 'state', description: 'Encola una actualización en el Fiber reconciler.' },
      { id: 'reexec', label: '3. Re-ejecución de Componente', category: 'state', description: 'La función se invoca de nuevo retornando nuevo VDOM.' },
      { id: 'fiber', label: '4. Diffing Heurístico (Fiber)', category: 'effect', description: 'Compara el nuevo árbol VDOM con el anterior en memoria.' },
      { id: 'commit', label: '5. Commit Phase (Mutación DOM)', category: 'ui', description: 'React aplica el mínimo parche al DOM real del navegador.' },
      { id: 'zone', label: 'X. Zone.js Dirty Checking', category: 'angular', description: 'Antipatrón / Inexistente en React.' },
    ],
    explanation: 'En React 19, el flujo es estrictamente unidireccional y se divide en Render Phase (pura, sin efectos) y Commit Phase (síncrona).',
    asciiSolution: `[Usuario: Click] --> [setState()] --> [Re-ejecuta Función] --> [Diffing Fiber O(N)] --> [Commit al DOM]`,
  },
  {
    id: 'arch-c2',
    title: 'Desafío 2: Pipeline Asíncrono Resiliente con AbortController',
    mission: 'Construye el flujo defensivo para evitar race conditions en un buscador en tiempo real.',
    correctSequence: ['keyin', 'debounce', 'abort', 'cache', 'fetch'],
    availableNodes: [
      { id: 'keyin', label: '1. Pulsación de Tecla (Input)', category: 'ui', description: 'Dispara cambio en el texto.' },
      { id: 'debounce', label: '2. Temporizador Debounce (300ms)', category: 'async', description: 'Frena ráfagas de tecleo rápido.' },
      { id: 'abort', label: '3. AbortController.abort() Previo', category: 'effect', description: 'Cancela la petición HTTP anterior que quedó en vuelo.' },
      { id: 'cache', label: '4. Verificación en Caché (Map)', category: 'cache', description: 'Si la query ya existe en memoria, devuelve instantáneo.' },
      { id: 'fetch', label: '5. Petición fetch(signal) al Backend', category: 'backend', description: 'Lanza llamada de red vinculada al signal de aborto.' },
    ],
    explanation: 'AbortController en cleanup + debounce + in-memory cache previene race conditions y reduce el 80% de llamadas al servidor.',
    asciiSolution: `[Tecla] --> [Debounce 300ms] --> [Abort Prev Request] --> [Check Map Cache] --> [fetch(url, {signal})]`,
  },
  {
    id: 'arch-c3',
    title: 'Desafío 3: Clean Architecture en Frontend (Dependency Inversion)',
    mission: 'Ordena las capas de Clean Architecture desde la capa más externa hasta el núcleo de negocio.',
    correctSequence: ['view', 'usecase', 'repo_port', 'domain_entity'],
    availableNodes: [
      { id: 'view', label: '1. Vista UI / React Component', category: 'ui', description: 'Capa externa de presentación JSX.' },
      { id: 'usecase', label: '2. Caso de Uso (Custom Hook / Orchestrator)', category: 'state', description: 'Orquesta reglas de aplicación y flujos de usuario.' },
      { id: 'repo_port', label: '3. Puerto Repositorio (Interface IRepository)', category: 'async', description: 'Contrato abstracto desacoplado de HTTP o BD.' },
      { id: 'domain_entity', label: '4. Entidad de Dominio Pura (Value Objects)', category: 'backend', description: 'Núcleo inmutable que no conoce frameworks.' },
      { id: 'sql_direct', label: 'X. Query SQL Directa en JSX', category: 'backend', description: 'Violación crítica de Clean Architecture.' },
    ],
    explanation: 'Las dependencias solo apuntan hacia el interior. El dominio es 100% independiente de React, HTTP y librerías externas.',
    asciiSolution: `[React UI] --> [Custom Hook UseCase] --> [IRepository Port] --> [Entidad de Dominio Pura]`,
  },
];

export const ArchitectureDiagramStudio: React.FC<{ className?: string }> = memo(({ className = '' }) => {
  const [activeChallengeIdx, setActiveChallengeIdx] = useState(0);
  const [selectedSequence, setSelectedSequence] = useState<string[]>([]);
  const [evaluation, setEvaluation] = useState<{ evaluated: boolean; passed: boolean; message: string } | null>(null);
  const [studioMode, setStudioMode] = useState<'challenge' | 'freeform'>('challenge');

  // Freeform canvas state
  const [freeformNodes, setFreeformNodes] = useState<{ id: string; title: string; type: string }[]>([
    { id: 'f1', title: 'Componente React', type: 'ui' },
    { id: 'f2', title: 'Custom Hook useCart', type: 'state' },
    { id: 'f3', title: 'Zustand Store', type: 'cache' },
    { id: 'f4', title: 'REST API Backend', type: 'backend' },
  ]);
  const [newNodeTitle, setNewNodeTitle] = useState('');

  const currentChallenge = ARCHITECTURE_CHALLENGES[activeChallengeIdx]!;

  const handleToggleNode = (nodeId: string) => {
    if (evaluation?.evaluated) setEvaluation(null);
    if (selectedSequence.includes(nodeId)) {
      setSelectedSequence(prev => prev.filter(id => id !== nodeId));
    } else {
      setSelectedSequence(prev => [...prev, nodeId]);
    }
  };

  const handleValidateChallenge = () => {
    const isCorrect =
      selectedSequence.length === currentChallenge.correctSequence.length &&
      selectedSequence.every((id, idx) => id === currentChallenge.correctSequence[idx]);

    if (isCorrect) {
      setEvaluation({
        evaluated: true,
        passed: true,
        message: `¡Excelente arquitectura! ${currentChallenge.explanation}`,
      });
    } else {
      setEvaluation({
        evaluated: true,
        passed: false,
        message: 'La secuencia no coincide con el orden arquitectónico óptimo o incluye nodos antipatrón. Revisa el flujo y vuelve a intentarlo.',
      });
    }
  };

  const handleAddFreeformNode = () => {
    if (!newNodeTitle.trim()) return;
    setFreeformNodes(prev => [
      ...prev,
      { id: `fn-${Date.now()}`, title: newNodeTitle.trim(), type: 'state' },
    ]);
    setNewNodeTitle('');
  };

  const handleRemoveFreeformNode = (id: string) => {
    setFreeformNodes(prev => prev.filter(n => n.id !== id));
  };

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Studio Header */}
      <AcademyCard className="p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rl-border)] pb-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-600/20 text-violet-300 font-bold text-base border border-violet-500/30">
              📐
            </span>
            <div>
              <h3 className="text-base font-bold text-[var(--rl-text-primary)]">
                Architecture & Diagram Studio (Mini-App)
              </h3>
              <p className="text-xs text-[var(--rl-text-secondary)]">
                Diseña, conecta y valida pipelines arquitectónicos de frontend y clean architecture
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setStudioMode('challenge');
                setEvaluation(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                studioMode === 'challenge'
                  ? 'bg-blue-600 text-white'
                  : 'border border-[var(--rl-border)] text-gray-400 hover:text-white'
              }`}
            >
              🎯 Retos de Arquitectura ({ARCHITECTURE_CHALLENGES.length})
            </button>
            <button
              type="button"
              onClick={() => setStudioMode('freeform')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                studioMode === 'freeform'
                  ? 'bg-blue-600 text-white'
                  : 'border border-[var(--rl-border)] text-gray-400 hover:text-white'
              }`}
            >
              ✏️ Creador Libre de Diagramas
            </button>
          </div>
        </div>

        {studioMode === 'challenge' ? (
          <div className="space-y-4">
            {/* Challenge Selector */}
            <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
              {ARCHITECTURE_CHALLENGES.map((ch, idx) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setActiveChallengeIdx(idx);
                    setSelectedSequence([]);
                    setEvaluation(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border ${
                    activeChallengeIdx === idx
                      ? 'border-blue-500 bg-blue-950/20 text-blue-300'
                      : 'border-[var(--rl-border)] text-gray-400 hover:text-white'
                  }`}
                >
                  {ch.title.split(':')[0]}
                </button>
              ))}
            </div>

            {/* Active Challenge Mission */}
            <div className="bg-[var(--rl-bg-elevated)] p-4 rounded-xl border border-[var(--rl-border)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--rl-text-primary)]">
                  {currentChallenge.title}
                </span>
                <StatusLabel tone={evaluation?.passed ? 'success' : 'accent'}>
                  {evaluation?.passed ? 'Reto Superado ✓' : 'En Construcción'}
                </StatusLabel>
              </div>
              <p className="text-xs text-[var(--rl-text-secondary)] leading-relaxed">
                {currentChallenge.mission}
              </p>
            </div>

            {/* Sequence Builder Box (Current Flow) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-gray-300">
                <span>Tu Diagrama Arquitectónico ({selectedSequence.length} nodos conectados):</span>
                {selectedSequence.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedSequence([])}
                    className="text-[11px] text-red-400 hover:underline"
                  >
                    Reiniciar secuencia
                  </button>
                )}
              </div>

              {selectedSequence.length === 0 ? (
                <div className="border border-dashed border-[var(--rl-border-strong)] rounded-xl p-6 text-center text-xs text-gray-500">
                  Haz click en los bloques de abajo en el orden arquitectónico correcto para conectarlos.
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 p-3 bg-gray-950/40 border border-[var(--rl-border)] rounded-xl">
                  {selectedSequence.map((id, sIdx) => {
                    const node = currentChallenge.availableNodes.find(n => n.id === id);
                    return (
                      <React.Fragment key={id}>
                        <div className="flex items-center gap-1.5 bg-blue-900/30 border border-blue-500/40 px-3 py-1.5 rounded-lg text-xs font-mono text-blue-200 shadow-sm animate-fadeIn">
                          <span>{node?.label}</span>
                          <button
                            type="button"
                            onClick={() => handleToggleNode(id)}
                            className="text-gray-400 hover:text-red-300 ml-1 text-xs"
                          >
                            ✕
                          </button>
                        </div>
                        {sIdx < selectedSequence.length - 1 && (
                          <span className="text-gray-400 font-bold text-sm">➔</span>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Available Building Blocks */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-gray-300 block">
                Bloques Arquitectónicos Disponibles (Haz click para añadir):
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {currentChallenge.availableNodes.map(node => {
                  const isSelected = selectedSequence.includes(node.id);
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => handleToggleNode(node.id)}
                      className={`text-left p-2.5 rounded-xl border text-xs transition-all space-y-1 ${
                        isSelected
                          ? 'border-blue-500 bg-blue-950/20 opacity-60'
                          : 'border-[var(--rl-border)] bg-[var(--rl-bg-elevated)] hover:border-gray-500'
                      }`}
                    >
                      <div className="font-semibold text-[var(--rl-text-primary)] truncate">
                        {node.label}
                      </div>
                      <div className="text-[11px] text-[var(--rl-text-secondary)] line-clamp-2">
                        {node.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Validation & Feedback */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <AcademyButton
                variant="primary"
                size="md"
                disabled={selectedSequence.length === 0}
                onClick={handleValidateChallenge}
              >
                Validar Flujo Arquitectónico →
              </AcademyButton>

              {evaluation && (
                <div
                  className={`text-xs px-3 py-1.5 rounded-lg border flex-1 ${
                    evaluation.passed
                      ? 'border-emerald-500 bg-emerald-950/20 text-emerald-300'
                      : 'border-red-500 bg-red-950/20 text-red-300'
                  }`}
                >
                  {evaluation.message}
                </div>
              )}
            </div>

            {evaluation?.passed && (
              <div className="space-y-2 pt-2 animate-fadeIn">
                <span className="text-xs font-semibold text-emerald-400 block">
                  Diagrama Oficial de Referencia:
                </span>
                <CodeViewer
                  code={currentChallenge.asciiSolution}
                  language="ascii"
                  showLineNumbers={false}
                />
              </div>
            )}
          </div>
        ) : (
          /* Freeform Diagram Mode */
          <div className="space-y-4">
            <div className="flex gap-2">
              <input
                type="text"
                value={newNodeTitle}
                onChange={e => setNewNodeTitle(e.target.value)}
                placeholder="Nombre del componente o módulo (ej: useUserQuery)..."
                className="flex-1 rounded-lg border border-[var(--rl-border)] bg-[var(--rl-bg-elevated)] px-3 py-1.5 text-xs text-[var(--rl-text-primary)]"
                onKeyDown={e => e.key === 'Enter' && handleAddFreeformNode()}
              />
              <AcademyButton variant="primary" size="sm" onClick={handleAddFreeformNode}>
                + Añadir Nodo
              </AcademyButton>
            </div>

            {/* Freeform Canvas View */}
            <div className="border border-[var(--rl-border)] rounded-xl p-4 bg-gray-950/30 min-h-[220px] flex flex-wrap items-center gap-3">
              {freeformNodes.map((fn, idx) => (
                <React.Fragment key={fn.id}>
                  <div className="bg-[var(--rl-bg-elevated)] border border-[var(--rl-border-strong)] rounded-xl p-3 shadow-md space-y-1 min-w-[140px] text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono uppercase text-cyan-400">
                        {fn.type}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveFreeformNode(fn.id)}
                        className="text-gray-500 hover:text-red-400"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="font-semibold text-[var(--rl-text-primary)]">
                      {fn.title}
                    </div>
                  </div>
                  {idx < freeformNodes.length - 1 && (
                    <span className="text-gray-500 font-bold text-base">➔</span>
                  )}
                </React.Fragment>
              ))}
            </div>

            <div className="text-[11px] text-gray-400">
              💡 Puedes usar este generador para bocetar la arquitectura de tu solución antes de programar en el editor.
            </div>
          </div>
        )}
      </AcademyCard>
    </div>
  );
});
ArchitectureDiagramStudio.displayName = 'ArchitectureDiagramStudio';
