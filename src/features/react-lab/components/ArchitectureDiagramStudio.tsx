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
  correctSequence: string[];
  availableNodes: ArchitectureNode[];
  explanation: string;
  asciiSolution: string;
}

export const ARCHITECTURE_CHALLENGES: ArchitectureChallenge[] = [
  {
    id: 'arch-c1',
    title: 'Desafío 1: Flujo Unidireccional de React 19 (Render Loop)',
    mission:
      'Ordena la secuencia exacta que sigue React 19 desde que el usuario interactúa hasta que el navegador actualiza los píxeles.',
    correctSequence: ['evt', 'setter', 'reexec', 'fiber', 'commit'],
    availableNodes: [
      { id: 'evt', label: '1. Evento de Usuario (onClick)', category: 'ui', description: 'El usuario presiona un botón en el navegador.' },
      { id: 'setter', label: '2. Invocación de setState()', category: 'state', description: 'Encola una actualización en el Fiber reconciler.' },
      { id: 'reexec', label: '3. Re-ejecución de Componente', category: 'state', description: 'La función se invoca de nuevo retornando nuevo VDOM.' },
      { id: 'fiber', label: '4. Diffing Heurístico (Fiber)', category: 'effect', description: 'Compara el nuevo árbol VDOM con el anterior en memoria.' },
      { id: 'commit', label: '5. Commit Phase (Mutación DOM)', category: 'ui', description: 'React aplica el mínimo parche al DOM real del navegador.' },
      { id: 'zone', label: 'X. Zone.js Dirty Checking', category: 'angular', description: 'Antipatrón / Inexistente en React.' },
    ],
    explanation:
      'En React 19, el flujo es estrictamente unidireccional y se divide en Render Phase (pura, sin efectos) y Commit Phase (síncrona).',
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
    explanation:
      'AbortController en cleanup + debounce + in-memory cache previene race conditions y reduce el 80% de llamadas al servidor.',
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
    explanation:
      'Las dependencias solo apuntan hacia el interior. El dominio es 100% independiente de React, HTTP y librerías externas.',
    asciiSolution: `[React UI] --> [Custom Hook UseCase] --> [IRepository Port] --> [Entidad de Dominio Pura]`,
  },
];

const INITIAL_FREEFORM_NODES: Array<{ id: string; title: string; type: ArchitectureNode['category'] }> = [
  { id: 'f1', title: 'Componente React', type: 'ui' },
  { id: 'f2', title: 'Custom Hook useCart', type: 'state' },
  { id: 'f3', title: 'Zustand Store', type: 'cache' },
  { id: 'f4', title: 'REST API Backend', type: 'backend' },
];

export const ArchitectureDiagramStudio: React.FC<{ className?: string }> = memo(({ className = '' }) => {
  const [activeChallengeIdx, setActiveChallengeIdx] = useState(0);
  const [selectedSequence, setSelectedSequence] = useState<string[]>([]);
  const [evaluation, setEvaluation] = useState<{ evaluated: boolean; passed: boolean; message: string } | null>(null);
  const [studioMode, setStudioMode] = useState<'challenge' | 'freeform'>('challenge');

  // Freeform canvas state
  const [freeformNodes, setFreeformNodes] = useState(INITIAL_FREEFORM_NODES);
  const [newNodeTitle, setNewNodeTitle] = useState('');
  const [newNodeType, setNewNodeType] = useState<ArchitectureNode['category']>('state');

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
        message:
          'La secuencia no coincide con el orden arquitectónico óptimo o incluye nodos antipatrón. Revisa el flujo y vuelve a intentarlo.',
      });
    }
  };

  const handleAddFreeformNode = () => {
    if (!newNodeTitle.trim()) return;
    setFreeformNodes(prev => [...prev, { id: `fn-${Date.now()}`, title: newNodeTitle.trim(), type: newNodeType }]);
    setNewNodeTitle('');
  };

  const handleRemoveFreeformNode = (id: string) => {
    setFreeformNodes(prev => prev.filter(n => n.id !== id));
  };

  const handleMoveFreeformNode = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= freeformNodes.length) return;
    setFreeformNodes(prev => {
      const copy = [...prev];
      const item = copy[index]!;
      copy[index] = copy[targetIdx]!;
      copy[targetIdx] = item;
      return copy;
    });
  };

  return (
    <div className={`space-y-4 ${className}`}>
      <AcademyCard className="p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rl-border)] pb-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl rl-tone-accent font-bold text-base border">
              📐
            </span>
            <div>
              <h3 className="text-base font-bold text-[var(--rl-text-primary)]">
                Architecture & Diagram Studio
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
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                studioMode === 'challenge' ? 'rl-pill-btn-active' : 'rl-pill-btn hover:text-[var(--rl-text-primary)]'
              }`}
            >
              Retos de Arquitectura ({ARCHITECTURE_CHALLENGES.length})
            </button>
            <button
              type="button"
              onClick={() => setStudioMode('freeform')}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                studioMode === 'freeform' ? 'rl-pill-btn-active' : 'rl-pill-btn hover:text-[var(--rl-text-primary)]'
              }`}
            >
              Creador Libre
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
                      ? 'rl-tone-accent font-semibold'
                      : 'rl-pill-btn hover:text-[var(--rl-text-primary)]'
                  }`}
                >
                  {ch.title.split(':')[0]}
                </button>
              ))}
            </div>

            {/* Active Challenge Mission */}
            <div className="rl-surface-elevated p-4 rounded-xl space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--rl-text-primary)]">{currentChallenge.title}</span>
                <StatusLabel tone={evaluation?.passed ? 'success' : 'accent'}>
                  {evaluation?.passed ? 'Reto Superado ✓' : 'En Construcción'}
                </StatusLabel>
              </div>
              <p className="text-xs text-[var(--rl-text-secondary)] leading-relaxed">{currentChallenge.mission}</p>
            </div>

            {/* Sequence Builder Box */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--rl-text-primary)]">
                <span>Tu Diagrama Arquitectónico ({selectedSequence.length} nodos conectados):</span>
                {selectedSequence.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedSequence([])}
                    className="text-[11px] rl-tone-danger border px-2 py-0.5 rounded hover:opacity-80"
                  >
                    Reiniciar secuencia
                  </button>
                )}
              </div>

              {selectedSequence.length === 0 ? (
                <div className="border border-dashed border-[var(--rl-border-strong)] rounded-xl p-6 text-center text-xs text-[var(--rl-text-muted)]">
                  Haz click en los bloques de abajo en el orden arquitectónico correcto para conectarlos.
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 p-3 rl-surface-elevated rounded-xl">
                  {selectedSequence.map((id, sIdx) => {
                    const node = currentChallenge.availableNodes.find(n => n.id === id);
                    return (
                      <React.Fragment key={id}>
                        <div className="flex items-center gap-1.5 rl-tone-accent border px-3 py-1.5 rounded-lg text-xs font-mono shadow-sm">
                          <span>{node?.label}</span>
                          <button
                            type="button"
                            aria-label={`Quitar ${node?.label}`}
                            onClick={() => handleToggleNode(id)}
                            className="opacity-75 hover:opacity-100 ml-1 text-xs"
                          >
                            ✕
                          </button>
                        </div>
                        {sIdx < selectedSequence.length - 1 && (
                          <span className="text-[var(--rl-text-muted)] font-bold text-sm">➔</span>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Available Building Blocks */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-[var(--rl-text-primary)] block">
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
                        isSelected ? 'rl-interactive-tile-active opacity-65' : 'rl-interactive-tile'
                      }`}
                    >
                      <div className="font-semibold text-[var(--rl-text-primary)] truncate">{node.label}</div>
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
                    evaluation.passed ? 'rl-tone-success' : 'rl-tone-danger'
                  }`}
                >
                  {evaluation.message}
                </div>
              )}
            </div>

            {evaluation?.passed && (
              <div className="space-y-2 pt-2">
                <span className="text-xs font-semibold text-[var(--rl-success-text)] block">
                  Diagrama Oficial de Referencia:
                </span>
                <CodeViewer code={currentChallenge.asciiSolution} language="ascii" showLineNumbers={false} />
              </div>
            )}
          </div>
        ) : (
          /* Freeform Diagram Mode */
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                aria-label="Nombre del nodo libre"
                value={newNodeTitle}
                onChange={e => setNewNodeTitle(e.target.value)}
                placeholder="Nombre del componente o módulo (ej: useUserQuery)..."
                className="flex-1 min-w-[200px] rounded-lg rl-input px-3 py-1.5 text-xs focus:outline-none"
                onKeyDown={e => e.key === 'Enter' && handleAddFreeformNode()}
              />
              <select
                aria-label="Capa arquitectónica del nodo"
                value={newNodeType}
                onChange={e => setNewNodeType(e.target.value as ArchitectureNode['category'])}
                className="rounded-lg rl-input px-2.5 py-1.5 text-xs focus:outline-none"
              >
                <option value="ui">UI</option>
                <option value="state">State</option>
                <option value="effect">Effect</option>
                <option value="async">Async</option>
                <option value="cache">Cache</option>
                <option value="backend">Backend</option>
                <option value="angular">Angular</option>
              </select>
              <AcademyButton variant="primary" size="sm" onClick={handleAddFreeformNode}>
                + Añadir Nodo
              </AcademyButton>
              <AcademyButton variant="secondary" size="sm" onClick={() => setFreeformNodes(INITIAL_FREEFORM_NODES)}>
                Restaurar plantilla
              </AcademyButton>
              <AcademyButton variant="ghost" size="sm" onClick={() => setFreeformNodes([])}>
                Limpiar
              </AcademyButton>
            </div>

            {/* Freeform Canvas View */}
            <div className="rl-surface-elevated rounded-xl p-4 min-h-[200px] flex flex-wrap items-center gap-3">
              {freeformNodes.length === 0 ? (
                <div className="w-full text-center text-xs text-[var(--rl-text-muted)] py-8">
                  Lienzo vacío. Añade nodos arriba para diseñar tu pipeline React 19.
                </div>
              ) : (
                freeformNodes.map((fn, idx) => (
                  <React.Fragment key={fn.id}>
                    <div className="rl-card rounded-xl p-3 space-y-2 min-w-[155px] text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded rl-tone-accent border">
                          {fn.type}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Mover ${fn.title} a la izquierda`}
                            disabled={idx === 0}
                            onClick={() => handleMoveFreeformNode(idx, -1)}
                            className="px-1 text-[var(--rl-text-muted)] hover:text-[var(--rl-text-primary)] disabled:opacity-30"
                          >
                            ←
                          </button>
                          <button
                            type="button"
                            aria-label={`Mover ${fn.title} a la derecha`}
                            disabled={idx === freeformNodes.length - 1}
                            onClick={() => handleMoveFreeformNode(idx, 1)}
                            className="px-1 text-[var(--rl-text-muted)] hover:text-[var(--rl-text-primary)] disabled:opacity-30"
                          >
                            →
                          </button>
                          <button
                            type="button"
                            aria-label={`Eliminar nodo ${fn.title}`}
                            onClick={() => handleRemoveFreeformNode(fn.id)}
                            className="px-1 text-[var(--rl-text-muted)] hover:text-[var(--rl-danger-text)]"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                      <div className="font-semibold text-[var(--rl-text-primary)]">{fn.title}</div>
                    </div>
                    {idx < freeformNodes.length - 1 && (
                      <span className="text-[var(--rl-text-muted)] font-bold text-base">➔</span>
                    )}
                  </React.Fragment>
                ))
              )}
            </div>

            <div className="text-[11px] text-[var(--rl-text-secondary)]">
              Usa este generador para bocetar y reordenar la arquitectura de tu solución antes de programar en el editor.
            </div>
          </div>
        )}
      </AcademyCard>
    </div>
  );
});
ArchitectureDiagramStudio.displayName = 'ArchitectureDiagramStudio';
