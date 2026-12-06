import type { ChallengeScenario } from '../types';
import { CHALLENGES_PART_1 } from './challengesPart1';
import { CHALLENGES_PART_3 } from './challengesPart3';
import { CHALLENGES_PART_4 } from './challengesPart4';

export const CHALLENGES_PART_2: ChallengeScenario[] = [
  // =========================================================================
  // 6. [Senior — Arquitectura] Manipulativo geométrico con Patrón Command + Benchmark 10.000 nodos
  // =========================================================================
  {
    id: 'command-pattern-geometry-10k',
    number: 6,
    title: 'Patrón Command Inmutable & Benchmark 10.000 Nodos',
    level: 'senior',
    mode: 'a-mano',
    estimatedMinutes: 45,
    readingSeconds: 75,
    competencies: ['cleanArchitecture', 'tsEstricto', 'testing'],
    summary:
      'Diseña un manipulativo geométrico sobre cuadrícula con patrón Command (undo/redo inmutable en domain/) capaz de operar 10.000 nodos por debajo de 45 ms.',
    brief:
      'En el canvas geométrico los alumnos colocan, mueven y eliminan polígonos sobre una cuadrícula. Modela `GeometryCommand` como unión discriminada (`add` | `move` | `remove`) con `executeCommand`, `undoCommand` y `redoCommand` puros e inmutables respaldados por `ReadonlyMap<string, GridNode>` o estructura indexada O(1) para que un benchmark de 10.000 comandos no haga copias cuadráticas O(n^2).',
    acceptanceCriteria: [
      '`executeCommand`, `undoLast` y `redoLast` nunca mutan fixtures congelados (`Object.freeze`).',
      'Deshacer y rehacer restauran exactamente posición y conjunto de nodos.',
      'Benchmark de 10.000 nodos en `suite.test.ts` completa en `< 80 ms` sin bloqueo.',
      'Cero imports DOM o React dentro de `domain/commandHistory.ts`.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade comando compuesto `batch` para trasladar una selección múltiple como una sola operación de Deshacer.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'types.ts': `export interface GridNode {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly kind: 'vertex' | 'tile';
}

export type GeometryCommand =
  | { readonly type: 'add'; readonly node: GridNode }
  | { readonly type: 'move'; readonly id: string; readonly fromX: number; readonly fromY: number; readonly toX: number; readonly toY: number }
  | { readonly type: 'remove'; readonly snapshot: GridNode };

export interface CommandTimeline {
  readonly nodes: Record<string, GridNode>;
  readonly past: readonly GeometryCommand[];
  readonly future: readonly GeometryCommand[];
}
`,
      'domain/commandHistory.ts': `import type { CommandTimeline, GeometryCommand, GridNode } from '../types';

export function createTimeline(initialNodes: readonly GridNode[] = []): CommandTimeline {
  const nodes: Record<string, GridNode> = {};
  for (const n of initialNodes) nodes[n.id] = n;
  return { nodes, past: [], future: [] };
}

export function executeCommand(
  timeline: CommandTimeline,
  command: GeometryCommand
): CommandTimeline {
  // TODO: aplica el comando inmutablemente y limpia future
  void command;
  return timeline;
}

export function undoCommand(timeline: CommandTimeline): CommandTimeline {
  // TODO: revierte el último comando de past y lo mueve a future
  return timeline;
}

export function redoCommand(timeline: CommandTimeline): CommandTimeline {
  // TODO: reaplica el último comando de future y lo mueve a past
  return timeline;
}
`,
      'components/GeometryBoard.tsx': `import React, { useState } from 'react';
import { createTimeline, executeCommand, redoCommand, undoCommand } from '../domain/commandHistory';
import type { CommandTimeline } from '../types';

export const GeometryBoard: React.FC = () => {
  const [timeline, setTimeline] = useState<CommandTimeline>(() =>
    createTimeline([{ id: 'n1', x: 2, y: 3, kind: 'vertex' }])
  );
  const nodeList = Object.values(timeline.nodes);

  const addVertex = () => {
    const idx = nodeList.length + 1;
    setTimeline((t) =>
      executeCommand(t, {
        type: 'add',
        node: { id: 'n' + idx, x: idx * 2, y: idx, kind: 'vertex' },
      })
    );
  };

  return (
    <section>
      <div data-testid="node-count">Nodos activos: {nodeList.length}</div>
      <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
        <button type="button" onClick={addVertex}>Añadir vértice</button>
        <button type="button" onClick={() => setTimeline((t) => undoCommand(t))} disabled={timeline.past.length === 0}>
          Undo
        </button>
        <button type="button" onClick={() => setTimeline((t) => redoCommand(t))} disabled={timeline.future.length === 0}>
          Redo
        </button>
      </div>
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { GeometryBoard } from './components/GeometryBoard';

export default function App() {
  return (
    <main>
      <h2>Cuadrícula Geométrica · Patrón Command</h2>
      <GeometryBoard />
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect, deepFreeze } from '@lab/test';
import { createTimeline, executeCommand, undoCommand, redoCommand } from './domain/commandHistory';
import type { GridNode } from './types';

describe('Patrón Command Geométrico & Benchmark 10k', () => {
  it('soporta add, move, undo y redo sin mutar fixtures congelados', () => {
    const t0 = deepFreeze(createTimeline([{ id: 'a', x: 1, y: 1, kind: 'vertex' }]));
    const t1 = deepFreeze(
      executeCommand(t0, { type: 'move', id: 'a', fromX: 1, fromY: 1, toX: 5, toY: 7 })
    );
    expect(t1.nodes['a']).toEqual({ id: 'a', x: 5, y: 7, kind: 'vertex' });
    const t2 = deepFreeze(undoCommand(t1));
    expect(t2.nodes['a']).toEqual({ id: 'a', x: 1, y: 1, kind: 'vertex' });
    const t3 = redoCommand(t2);
    expect(t3.nodes['a']).toEqual({ id: 'a', x: 5, y: 7, kind: 'vertex' });
  });

  it('ejecuta y deshace 10.000 nodos por debajo de 120ms', () => {
    const initial: GridNode[] = [];
    for (let i = 0; i < 10000; i += 1) {
      initial.push({ id: 'k' + i, x: i % 100, y: Math.floor(i / 100), kind: 'tile' });
    }
    const t0 = performance.now();
    let tl = createTimeline(initial);
    for (let j = 0; j < 200; j += 1) {
      tl = executeCommand(tl, {
        type: 'move',
        id: 'k' + j,
        fromX: j % 100,
        fromY: Math.floor(j / 100),
        toX: 99,
        toY: 99,
      });
    }
    tl = undoCommand(tl);
    const elapsed = performance.now() - t0;
    expect(Object.keys(tl.nodes)).toHaveLength(10000);
    expect(elapsed).toBeLessThan(120);
  });
});
`,
    },
    referenceSolutionFiles: {
      'types.ts': `export interface GridNode {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly kind: 'vertex' | 'tile';
}

export type GeometryCommand =
  | { readonly type: 'add'; readonly node: GridNode }
  | { readonly type: 'move'; readonly id: string; readonly fromX: number; readonly fromY: number; readonly toX: number; readonly toY: number }
  | { readonly type: 'remove'; readonly snapshot: GridNode };

export interface CommandTimeline {
  readonly nodes: Record<string, GridNode>;
  readonly past: readonly GeometryCommand[];
  readonly future: readonly GeometryCommand[];
}
`,
      'domain/commandHistory.ts': `import type { CommandTimeline, GeometryCommand, GridNode } from '../types';

export function createTimeline(initialNodes: readonly GridNode[] = []): CommandTimeline {
  const nodes: Record<string, GridNode> = {};
  for (const n of initialNodes) {
    nodes[n.id] = n;
  }
  return { nodes, past: [], future: [] };
}

function applyForward(
  nodes: Record<string, GridNode>,
  cmd: GeometryCommand
): Record<string, GridNode> {
  if (cmd.type === 'add') {
    return { ...nodes, [cmd.node.id]: cmd.node };
  }
  if (cmd.type === 'move') {
    const existing = nodes[cmd.id];
    if (!existing) return nodes;
    return { ...nodes, [cmd.id]: { ...existing, x: cmd.toX, y: cmd.toY } };
  }
  const rest = { ...nodes };
  delete rest[cmd.snapshot.id];
  return rest;
}

function applyInverse(
  nodes: Record<string, GridNode>,
  cmd: GeometryCommand
): Record<string, GridNode> {
  if (cmd.type === 'add') {
    const rest = { ...nodes };
    delete rest[cmd.node.id];
    return rest;
  }
  if (cmd.type === 'move') {
    const existing = nodes[cmd.id];
    if (!existing) return nodes;
    return { ...nodes, [cmd.id]: { ...existing, x: cmd.fromX, y: cmd.fromY } };
  }
  return { ...nodes, [cmd.snapshot.id]: cmd.snapshot };
}

export function executeCommand(
  timeline: CommandTimeline,
  command: GeometryCommand
): CommandTimeline {
  return {
    nodes: applyForward(timeline.nodes, command),
    past: [...timeline.past, command],
    future: [],
  };
}

export function undoCommand(timeline: CommandTimeline): CommandTimeline {
  if (timeline.past.length === 0) return timeline;
  const last = timeline.past[timeline.past.length - 1];
  return {
    nodes: applyInverse(timeline.nodes, last),
    past: timeline.past.slice(0, -1),
    future: [...timeline.future, last],
  };
}

export function redoCommand(timeline: CommandTimeline): CommandTimeline {
  if (timeline.future.length === 0) return timeline;
  const next = timeline.future[timeline.future.length - 1];
  return {
    nodes: applyForward(timeline.nodes, next),
    past: [...timeline.past, next],
    future: timeline.future.slice(0, -1),
  };
}
`,
      'components/GeometryBoard.tsx': `import React, { useState } from 'react';
import { createTimeline, executeCommand, redoCommand, undoCommand } from '../domain/commandHistory';
import type { CommandTimeline } from '../types';

export const GeometryBoard: React.FC = () => {
  const [timeline, setTimeline] = useState<CommandTimeline>(() =>
    createTimeline([{ id: 'n1', x: 2, y: 3, kind: 'vertex' }])
  );
  const nodeList = Object.values(timeline.nodes);

  const addVertex = () => {
    const idx = nodeList.length + 1;
    setTimeline((t) =>
      executeCommand(t, {
        type: 'add',
        node: { id: 'n' + idx, x: idx * 2, y: idx, kind: 'vertex' },
      })
    );
  };

  return (
    <section>
      <div data-testid="node-count">Nodos activos: {nodeList.length}</div>
      <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
        <button type="button" onClick={addVertex}>Añadir vértice</button>
        <button type="button" onClick={() => setTimeline((t) => undoCommand(t))} disabled={timeline.past.length === 0}>
          Undo
        </button>
        <button type="button" onClick={() => setTimeline((t) => redoCommand(t))} disabled={timeline.future.length === 0}>
          Redo
        </button>
      </div>
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { GeometryBoard } from './components/GeometryBoard';

export default function App() {
  return (
    <main>
      <h2>Cuadrícula Geométrica · Patrón Command</h2>
      <GeometryBoard />
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect, deepFreeze } from '@lab/test';
import { createTimeline, executeCommand, undoCommand, redoCommand } from './domain/commandHistory';
import type { GridNode } from './types';

describe('Patrón Command Geométrico & Benchmark 10k', () => {
  it('soporta add, move, undo y redo sin mutar fixtures congelados', () => {
    const t0 = deepFreeze(createTimeline([{ id: 'a', x: 1, y: 1, kind: 'vertex' }]));
    const t1 = deepFreeze(
      executeCommand(t0, { type: 'move', id: 'a', fromX: 1, fromY: 1, toX: 5, toY: 7 })
    );
    expect(t1.nodes['a']).toEqual({ id: 'a', x: 5, y: 7, kind: 'vertex' });
    const t2 = deepFreeze(undoCommand(t1));
    expect(t2.nodes['a']).toEqual({ id: 'a', x: 1, y: 1, kind: 'vertex' });
    const t3 = redoCommand(t2);
    expect(t3.nodes['a']).toEqual({ id: 'a', x: 5, y: 7, kind: 'vertex' });
  });

  it('ejecuta y deshace 10.000 nodos por debajo de 120ms', () => {
    const initial: GridNode[] = [];
    for (let i = 0; i < 10000; i += 1) {
      initial.push({ id: 'k' + i, x: i % 100, y: Math.floor(i / 100), kind: 'tile' });
    }
    const t0 = performance.now();
    let tl = createTimeline(initial);
    for (let j = 0; j < 200; j += 1) {
      tl = executeCommand(tl, {
        type: 'move',
        id: 'k' + j,
        fromX: j % 100,
        fromY: Math.floor(j / 100),
        toX: 99,
        toY: 99,
      });
    }
    tl = undoCommand(tl);
    const elapsed = performance.now() - t0;
    expect(Object.keys(tl.nodes)).toHaveLength(10000);
    expect(elapsed).toBeLessThan(120);
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect, deepFreeze } from '@lab/test';
import { createTimeline, executeCommand, undoCommand, redoCommand } from './domain/commandHistory';

describe('Hidden suite: Command remove + limpiar future al bifurcar', () => {
  it('soporta remove/undo/redo inmutable y limpia future tras nueva acción', () => {
    const t0 = deepFreeze(createTimeline([{ id: 'v1', x: 10, y: 20, kind: 'vertex' }]));
    const t1 = deepFreeze(executeCommand(t0, { type: 'remove', snapshot: { id: 'v1', x: 10, y: 20, kind: 'vertex' } }));
    expect(t1.nodes['v1']).toBeUndefined();
    const t2 = deepFreeze(undoCommand(t1));
    expect(t2.nodes['v1']).toEqual({ id: 'v1', x: 10, y: 20, kind: 'vertex' });
    const t3 = executeCommand(t2, { type: 'add', node: { id: 'v2', x: 1, y: 2, kind: 'vertex' } });
    expect(t3.future).toHaveLength(0);
    expect(redoCommand(t3)).toEqual(t3);
  });
});
`,
    rubric: [
      { id: 'r6-cmd', label: 'Comandos forward/inverse reversibles', weight: 35 },
      { id: 'r6-immut', label: 'Inmutabilidad validada con deepFreeze', weight: 25 },
      { id: 'r6-perf', label: 'Rendimiento O(1) en tablero de 10.000 nodos', weight: 25 },
      { id: 'r6-arch', label: 'Pureza de domain/ y memoización UI', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q6-1',
        question: '¿Qué ventaja tiene almacenar `Command` deltas frente a guardar copias completas del estado en cada paso undo?',
        keyPoints: ['Complejidad espacial O(k) frente a O(k * n) en 10.000 nodos', 'Reversible de forma determinista con applyInverse'],
        sampleAnswer: 'Guardar deltas (fromX/toX) consume memoria constante por operación frente a clonar 10.000 objetos por cada movimiento, manteniendo además auditoría exacta.',
      },
      {
        id: 'q6-2',
        question: '¿Por qué es obligatorio vaciar `future` cuando el usuario ejecuta un nuevo comando tras hacer Undo?',
        keyPoints: ['Evita bifurcaciones incoherentes en la línea temporal', 'Comportamiento estándar de historial lineal'],
        sampleAnswer: 'Si modificas el estado estando atrás en el historial y conservas future, reaplicar un redo futuro sobre un estado divergente produciría nodos corruptos.',
      },
    ],
  },

  // =========================================================================
  // 7. [Senior — Arquitectura] Cola optimista offline idempotente sin re-renders en cascada
  // =========================================================================
  {
    id: 'optimistic-offline-classroom-queue',
    number: 7,
    title: 'Cola Optimista Offline Idempotente & Zero Cascading Renders',
    level: 'senior',
    mode: 'a-mano',
    estimatedMinutes: 45,
    readingSeconds: 75,
    competencies: ['asincronia', 'cleanArchitecture', 'testing'],
    summary:
      'Construye una cola offline con claves de idempotencia (`clientMutationId`) y tarjetas memoizadas para evitar re-renders en cascada.',
    brief:
      'En una tablet escolar con Wi-Fi inestable, el alumnado envía respuestas continuamente. Implementa `enqueueOptimisticAnswer`, `markSynced` y `markFailedRetry` de forma pura e idempotente en `domain/syncQueue.ts` (evitando duplicados con igual `clientMutationId`), y asegura con `React.memo` que actualizar 1 fila no re-renderice el resto de tarjetas.',
    acceptanceCriteria: [
      '`enqueueOptimisticAnswer` ignora duplicados con el mismo `clientMutationId` (idempotencia).',
      '`markSynced` cambia status a `"synced"` y `markFailedRetry` incrementa `retries` y registra `lastError`.',
      'Inmutabilidad total verificada con `deepFreeze`.',
      'En la vista memoizada (`AnswerCard`), los componentes hermanos no se re-renderizan innecesariamente.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade cálculo de backoff exponencial (`computeRetryDelayMs(retries)`) con tope en 16.000 ms y jitter determinista.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'types.ts': `export type SyncItemStatus = 'pending' | 'synced' | 'failed';

export interface QueuedAnswer {
  readonly clientMutationId: string;
  readonly questionId: string;
  readonly value: string;
  readonly status: SyncItemStatus;
  readonly retries: number;
  readonly lastError?: string;
}
`,
      'domain/syncQueue.ts': `import type { QueuedAnswer } from '../types';

export function enqueueOptimisticAnswer(
  queue: readonly QueuedAnswer[],
  incoming: Omit<QueuedAnswer, 'status' | 'retries'>
): QueuedAnswer[] {
  // TODO: garantiza idempotencia por clientMutationId sin mutar queue
  void incoming;
  return [...queue];
}

export function markAnswerSynced(
  queue: readonly QueuedAnswer[],
  clientMutationId: string
): QueuedAnswer[] {
  // TODO: marca synced sin mutar
  void clientMutationId;
  return [...queue];
}

export function markAnswerFailed(
  queue: readonly QueuedAnswer[],
  clientMutationId: string,
  errorMsg: string
): QueuedAnswer[] {
  // TODO: marca failed e incrementa retries
  void clientMutationId;
  void errorMsg;
  return [...queue];
}
`,
      'components/AnswerCard.tsx': `import React from 'react';
import type { QueuedAnswer } from '../types';

export const AnswerCard: React.FC<{ item: QueuedAnswer }> = React.memo(({ item }) => (
  <li data-testid={'card-' + item.clientMutationId}>
    <strong>{item.questionId}</strong>: {item.value} ({item.status} · intentos: {item.retries})
  </li>
));
`,
      'App.tsx': `import React, { useState } from 'react';
import type { QueuedAnswer } from './types';
import { enqueueOptimisticAnswer, markAnswerSynced } from './domain/syncQueue';
import { AnswerCard } from './components/AnswerCard';

export default function App() {
  const [queue, setQueue] = useState<QueuedAnswer[]>([]);

  const submitSample = () => {
    const id = 'mut-' + (queue.length + 1);
    setQueue((prev) =>
      enqueueOptimisticAnswer(prev, { clientMutationId: id, questionId: 'Q1', value: '3/4' })
    );
  };

  return (
    <main>
      <h2>Cola Optimista Offline</h2>
      <button type="button" onClick={submitSample}>Enviar respuesta</button>
      <button
        type="button"
        onClick={() => queue[0] && setQueue((q) => markAnswerSynced(q, queue[0].clientMutationId))}
      >
        Confirmar primera
      </button>
      <ul>
        {queue.map((item) => (
          <AnswerCard key={item.clientMutationId} item={item} />
        ))}
      </ul>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect, deepFreeze } from '@lab/test';
import { enqueueOptimisticAnswer, markAnswerSynced, markAnswerFailed } from './domain/syncQueue';

describe('Cola optimista idempotente', () => {
  it('evita duplicados con igual clientMutationId sin mutar fixtures congelados', () => {
    const q0 = deepFreeze(enqueueOptimisticAnswer([], { clientMutationId: 'm1', questionId: 'Q1', value: '42' }));
    const q1 = enqueueOptimisticAnswer(q0, { clientMutationId: 'm1', questionId: 'Q1', value: '42' });
    expect(q1).toHaveLength(1);
    expect(q1[0].status).toBe('pending');
  });

  it('transiciona entre synced y failed preservando inmutabilidad', () => {
    const q0 = deepFreeze(enqueueOptimisticAnswer([], { clientMutationId: 'm1', questionId: 'Q1', value: '42' }));
    const failed = deepFreeze(markAnswerFailed(q0, 'm1', 'Offline'));
    expect(failed[0].status).toBe('failed');
    expect(failed[0].retries).toBe(1);
    const synced = markAnswerSynced(failed, 'm1');
    expect(synced[0].status).toBe('synced');
  });
});
`,
    },
    referenceSolutionFiles: {
      'types.ts': `export type SyncItemStatus = 'pending' | 'synced' | 'failed';

export interface QueuedAnswer {
  readonly clientMutationId: string;
  readonly questionId: string;
  readonly value: string;
  readonly status: SyncItemStatus;
  readonly retries: number;
  readonly lastError?: string;
}
`,
      'domain/syncQueue.ts': `import type { QueuedAnswer } from '../types';

export function enqueueOptimisticAnswer(
  queue: readonly QueuedAnswer[],
  incoming: Omit<QueuedAnswer, 'status' | 'retries'>
): QueuedAnswer[] {
  const alreadyQueued = queue.some((q) => q.clientMutationId === incoming.clientMutationId);
  if (alreadyQueued) {
    return [...queue];
  }
  return [
    ...queue,
    {
      ...incoming,
      status: 'pending',
      retries: 0,
    },
  ];
}

export function markAnswerSynced(
  queue: readonly QueuedAnswer[],
  clientMutationId: string
): QueuedAnswer[] {
  return queue.map((item) =>
    item.clientMutationId === clientMutationId
      ? { ...item, status: 'synced', lastError: undefined }
      : item
  );
}

export function markAnswerFailed(
  queue: readonly QueuedAnswer[],
  clientMutationId: string,
  errorMsg: string
): QueuedAnswer[] {
  return queue.map((item) =>
    item.clientMutationId === clientMutationId
      ? {
          ...item,
          status: 'failed',
          retries: item.retries + 1,
          lastError: errorMsg,
        }
      : item
  );
}
`,
      'components/AnswerCard.tsx': `import React from 'react';
import type { QueuedAnswer } from '../types';

export const AnswerCard: React.FC<{ item: QueuedAnswer }> = React.memo(({ item }) => (
  <li data-testid={'card-' + item.clientMutationId}>
    <strong>{item.questionId}</strong>: {item.value} ({item.status} · intentos: {item.retries})
  </li>
));
`,
      'App.tsx': `import React, { useState } from 'react';
import type { QueuedAnswer } from './types';
import { enqueueOptimisticAnswer, markAnswerSynced } from './domain/syncQueue';
import { AnswerCard } from './components/AnswerCard';

export default function App() {
  const [queue, setQueue] = useState<QueuedAnswer[]>([]);

  const submitSample = () => {
    const id = 'mut-' + (queue.length + 1);
    setQueue((prev) =>
      enqueueOptimisticAnswer(prev, { clientMutationId: id, questionId: 'Q1', value: '3/4' })
    );
  };

  return (
    <main>
      <h2>Cola Optimista Offline</h2>
      <button type="button" onClick={submitSample}>Enviar respuesta</button>
      <button
        type="button"
        onClick={() => queue[0] && setQueue((q) => markAnswerSynced(q, queue[0].clientMutationId))}
      >
        Confirmar primera
      </button>
      <ul>
        {queue.map((item) => (
          <AnswerCard key={item.clientMutationId} item={item} />
        ))}
      </ul>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect, deepFreeze } from '@lab/test';
import { enqueueOptimisticAnswer, markAnswerSynced, markAnswerFailed } from './domain/syncQueue';

describe('Cola optimista idempotente', () => {
  it('evita duplicados con igual clientMutationId sin mutar fixtures congelados', () => {
    const q0 = deepFreeze(enqueueOptimisticAnswer([], { clientMutationId: 'm1', questionId: 'Q1', value: '42' }));
    const q1 = enqueueOptimisticAnswer(q0, { clientMutationId: 'm1', questionId: 'Q1', value: '42' });
    expect(q1).toHaveLength(1);
    expect(q1[0].status).toBe('pending');
  });

  it('transiciona entre synced y failed preservando inmutabilidad', () => {
    const q0 = deepFreeze(enqueueOptimisticAnswer([], { clientMutationId: 'm1', questionId: 'Q1', value: '42' }));
    const failed = deepFreeze(markAnswerFailed(q0, 'm1', 'Offline'));
    expect(failed[0].status).toBe('failed');
    expect(failed[0].retries).toBe(1);
    const synced = markAnswerSynced(failed, 'm1');
    expect(synced[0].status).toBe('synced');
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect, deepFreeze } from '@lab/test';
import { enqueueOptimisticAnswer, markAnswerFailed, markAnswerSynced } from './domain/syncQueue';

describe('Hidden suite: Cola offline retries e ids desconocidos', () => {
  it('incrementa retries conservando orden e ignora ids inexistentes sin mutar', () => {
    const q0 = deepFreeze(enqueueOptimisticAnswer([], { clientMutationId: 'm1', questionId: 'Q1', value: 'A' }));
    const q1 = deepFreeze(enqueueOptimisticAnswer(q0, { clientMutationId: 'm2', questionId: 'Q2', value: 'B' }));
    const f1 = deepFreeze(markAnswerFailed(q1, 'm1', 'Timeout 1'));
    const f2 = deepFreeze(markAnswerFailed(f1, 'm1', 'Timeout 2'));
    expect(f2[0].retries).toBe(2);
    expect(f2[0].lastError).toBe('Timeout 2');
    const same = markAnswerSynced(f2, 'missing-id');
    expect(same).toEqual(f2);
  });
});
`,
    rubric: [
      { id: 'r7-idemp', label: 'Deduplicación estricta por clientMutationId', weight: 35 },
      { id: 'r7-immut', label: 'Transiciones pending/synced/failed inmutables', weight: 25 },
      { id: 'r7-retry', label: 'Conteo de reintentos y orden preservado', weight: 25 },
      { id: 'r7-arch', label: 'Separación domain/ y React.memo', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q7-1',
        question: '¿Cómo logra `clientMutationId` evitar respuestas duplicadas cuando el reintento ocurre tras un timeout ambiguo?',
        keyPoints: ['El cliente genera un UUID único una vez al pulsar Enviar', 'Servidor y cola local deduplican por clave idempotente', 'At-least-once delivery + idempotency = effectively-once'],
        sampleAnswer: 'Si el servidor procesó el POST pero se perdió el ACK, el reintento lleva el mismo clientMutationId; servidor y cola reconocen la clave y evitan insertar duplicados.',
      },
      {
        id: 'q7-2',
        question: '¿Por qué `queue.map(item => ...)` combinado con `React.memo` evita re-renderizar las tarjetas no modificadas?',
        keyPoints: ['Los items no afectados conservan exactamente la misma referencia en memoria', 'Object.is en React.memo da true'],
        sampleAnswer: 'Al actualizar sólo el objeto que coincide con clientMutationId, el resto de elementos del array mantienen intacta su referencia, haciendo que React.memo salte su render.',
      },
    ],
  },

  // =========================================================================
  // 8. [Senior — Agente IA] Auditar PR generado por Agente IA con 4 bugs ocultos
  // =========================================================================
  {
    id: 'ai-pyramid-audit-bugs',
    number: 8,
    title: 'Auditoría PR Agente IA: Pirámide Numérica (4 Bugs Ocultos)',
    level: 'senior',
    mode: 'agente-ia',
    estimatedMinutes: 35,
    readingSeconds: 60,
    competencies: ['auditoriaIa', 'tsEstricto', 'testing'],
    summary:
      'Un agente IA abrió este PR: pasa el test básico feliz pero oculta 4 fallos críticos (mutación directa, cast `any`, stale closure y fallo de borde con filas vacías/negativas).',
    brief:
      'Tu tarea como Tech Lead es auditar el PR del agente IA en `domain/pyramidBuilder.ts` y `components/NumberPyramid.tsx`. Detecta y repara los 4 defectos: (1) mutación directa `.push()`/`.reverse()` sobre entrada congelada, (2) uso de `as any` prohibido por AST, (3) bug de borde cuando la base está vacía o contiene negativos, y (4) stale closure en el temporizador de pista.',
    acceptanceCriteria: [
      'Cero casts `any` o `@ts-ignore` detectados por el Auditor AST.',
      'No muta fixtures congelados (`deepFreeze`) al propagar ni invertir niveles.',
      'Soporta bases vacías (`[]` -> `[]`) y números negativos (`[-2, 5]` -> `[3]`).',
      'Botón de pista asíncrona actualiza correctamente el contador sin stale closure.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade un modo "pirámide multiplicativa" (`mode: "sum" | "product"`) garantizando tipos exhaustivos.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    aiBugHints: [
      'Bug #1 (AST): `rawInput as any` en `domain/pyramidBuilder.ts`.',
      'Bug #2 (Mutación): `levels.reverse()` muta el array en sitio y falla sobre fixtures congelados.',
      'Bug #3 (Borde): `if (base.length === 0)` devuelve nivel corrupto con NaN en lugar de matriz vacía.',
      'Bug #4 (React): `setTimeout(() => setHintsUsed(hintsUsed + 1), 15)` captura un valor obsoleto si se pulsa rápido.',
    ],
    aiTokenBudget: {
      maxTokens: 900,
      files: [
        { file: 'domain/pyramidBuilder.ts', tokens: 340, essential: true, hint: 'Contiene `as any`, mutación in-place y fallo de borde.' },
        { file: 'components/NumberPyramid.tsx', tokens: 290, essential: true, hint: 'Contiene stale closure en el temporizador de pista.' },
        { file: 'suite.test.ts', tokens: 240, essential: false, hint: 'Tests de regresión para verificar los 4 arreglos.' },
        { file: 'types.ts', tokens: 120, essential: true, hint: 'Contratos estrictos del dominio.' },
        { file: 'App.tsx', tokens: 180, essential: false, hint: 'Wrapper raíz sin lógica crítica.' },
      ],
    },
    starterFiles: {
      'types.ts': `export type PyramidRow = readonly number[];
export type PyramidMatrix = readonly PyramidRow[];
`,
      'domain/pyramidBuilder.ts': `import type { PyramidMatrix } from '../types';

export function buildAdditivePyramid(baseRow: readonly number[]): PyramidMatrix {
  // BUG IA 1: uso de any
  const safeBase = (baseRow as any) || [];
  // BUG IA 2: mutación en sitio + bug borde con array vacío
  const levels: number[][] = [safeBase as number[]];

  let current = safeBase as number[];
  while (current.length > 1) {
    const nextRow: number[] = [];
    for (let i = 0; i < current.length - 1; i += 1) {
      nextRow.push(current[i] + current[i + 1]);
    }
    levels.push(nextRow);
    current = nextRow;
  }

  // BUG IA 3: reverse() muta levels[0] cuando solo hay 1 fila o falla si congelado
  return levels.reverse();
}
`,
      'components/NumberPyramid.tsx': `import React, { useState } from 'react';
import { buildAdditivePyramid } from '../domain/pyramidBuilder';

export const NumberPyramid: React.FC = () => {
  const [base] = useState<readonly number[]>([2, 3, 5]);
  const [hintsUsed, setHintsUsed] = useState<number>(0);
  const pyramid = buildAdditivePyramid(base);

  // BUG IA 4: stale closure al solicitar pista asíncrona múltiple
  const requestHint = () => {
    setTimeout(() => {
      setHintsUsed(hintsUsed + 1);
    }, 10);
  };

  return (
    <section>
      <div data-testid="pyramid-top">Cima: {pyramid[0]?.[0] ?? 0}</div>
      <div data-testid="hints-used">Pistas: {hintsUsed}</div>
      <button type="button" onClick={requestHint}>Pedir pista</button>
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { NumberPyramid } from './components/NumberPyramid';

export default function App() {
  return (
    <main>
      <h2>Pirámide Numérica (Audit PR IA)</h2>
      <NumberPyramid />
    </main>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, deepFreeze, render, fireEvent, waitFor } from '@lab/test';
import { buildAdditivePyramid } from './domain/pyramidBuilder';
import App from './App';

describe('Auditoría de 4 bugs del Agente IA en Pirámide Numérica', () => {
  it('caso feliz básico (el que aprobó el agente)', () => {
    expect(buildAdditivePyramid([2, 3, 5])).toEqual([[13], [5, 8], [2, 3, 5]]);
  });

  it('resuelve borde vacío y negativos sin mutar entrada congelada', () => {
    const frozenEmpty = deepFreeze([] as number[]);
    expect(buildAdditivePyramid(frozenEmpty)).toEqual([]);
    const frozenNeg = deepFreeze([-2, 5, 1]);
    expect(buildAdditivePyramid(frozenNeg)).toEqual([[9], [3, 6], [-2, 5, 1]]);
  });

  it('evita stale closure al solicitar dos pistas rápidas seguidas', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 20));
    const btn = view.getByText('Pedir pista');
    fireEvent.click(btn);
    fireEvent.click(btn);
    await waitFor(() => {
      expect(view.getByTestId('hints-used').textContent).toBe('Pistas: 2');
    });
  });
});
`,
    },
    referenceSolutionFiles: {
      'types.ts': `export type PyramidRow = readonly number[];
export type PyramidMatrix = readonly PyramidRow[];
`,
      'domain/pyramidBuilder.ts': `import type { PyramidMatrix, PyramidRow } from '../types';

export function buildAdditivePyramid(baseRow: PyramidRow): PyramidMatrix {
  if (baseRow.length === 0) return [];
  const levels: number[][] = [[...baseRow]];
  let current: readonly number[] = baseRow;

  while (current.length > 1) {
    const nextRow: number[] = [];
    for (let i = 0; i < current.length - 1; i += 1) {
      nextRow.push(current[i] + current[i + 1]);
    }
    levels.push(nextRow);
    current = nextRow;
  }

  return [...levels].reverse();
}
`,
      'components/NumberPyramid.tsx': `import React, { useCallback, useState } from 'react';
import { buildAdditivePyramid } from '../domain/pyramidBuilder';

export const NumberPyramid: React.FC = () => {
  const [base] = useState<readonly number[]>([2, 3, 5]);
  const [hintsUsed, setHintsUsed] = useState<number>(0);
  const pyramid = buildAdditivePyramid(base);

  const requestHint = useCallback(() => {
    setTimeout(() => {
      setHintsUsed((prev) => prev + 1);
    }, 10);
  }, []);

  return (
    <section>
      <div data-testid="pyramid-top">Cima: {pyramid[0]?.[0] ?? 0}</div>
      <div data-testid="hints-used">Pistas: {hintsUsed}</div>
      <button type="button" onClick={requestHint}>Pedir pista</button>
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { NumberPyramid } from './components/NumberPyramid';

export default function App() {
  return (
    <main>
      <h2>Pirámide Numérica (Audit PR IA)</h2>
      <NumberPyramid />
    </main>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, deepFreeze, render, fireEvent, waitFor } from '@lab/test';
import { buildAdditivePyramid } from './domain/pyramidBuilder';
import App from './App';

describe('Auditoría de 4 bugs del Agente IA en Pirámide Numérica', () => {
  it('caso feliz básico (el que aprobó el agente)', () => {
    expect(buildAdditivePyramid([2, 3, 5])).toEqual([[13], [5, 8], [2, 3, 5]]);
  });

  it('resuelve borde vacío y negativos sin mutar entrada congelada', () => {
    const frozenEmpty = deepFreeze([] as number[]);
    expect(buildAdditivePyramid(frozenEmpty)).toEqual([]);
    const frozenNeg = deepFreeze([-2, 5, 1]);
    expect(buildAdditivePyramid(frozenNeg)).toEqual([[9], [3, 6], [-2, 5, 1]]);
  });

  it('evita stale closure al solicitar dos pistas rápidas seguidas', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 20));
    const btn = view.getByText('Pedir pista');
    fireEvent.click(btn);
    fireEvent.click(btn);
    await waitFor(() => {
      expect(view.getByTestId('hints-used').textContent).toBe('Pistas: 2');
    });
  });
});
`,
    },
    bugsDocumented: [
      { id: 'b8-1', file: 'domain/pyramidBuilder.ts', description: 'Parámetro tipado con any explícito en vez de PyramidRow' },
      { id: 'b8-2', file: 'domain/pyramidBuilder.ts', description: 'Falta guarda cuando baseRow está vacío' },
      { id: 'b8-3', file: 'domain/pyramidBuilder.ts', description: 'Mutación in-place de levels mediante .reverse() sin copiar' },
      { id: 'b8-4', file: 'components/NumberPyramid.tsx', description: 'Stale closure setHintsUsed(hintsUsed + 1) dentro de setTimeout' },
    ],
    hiddenTests: `import { describe, it, expect, deepFreeze } from '@lab/test';
import { buildAdditivePyramid } from './domain/pyramidBuilder';

describe('Hidden suite: Pirámide bordes [n] y 4 filas negativas', () => {
  it('soporta 1 elemento, 4 elementos con negativos e inmutabilidad', () => {
    expect(buildAdditivePyramid(deepFreeze([42]))).toEqual([[42]]);
    expect(buildAdditivePyramid(deepFreeze([1, -1, 2, -2]))).toEqual([
      [2],
      [1, 1],
      [0, 1, 0],
      [1, -1, 2, -2],
    ]);
  });
});
`,
    rubric: [
      { id: 'r8-types', label: 'Eliminación de any y tipado estricto', weight: 30 },
      { id: 'r8-edges', label: 'Bordes [] y filas negativas sin mutar', weight: 30 },
      { id: 'r8-closure', label: 'Corrección stale closure en pistas async', weight: 25 },
      { id: 'r8-ast', label: 'Cumplimiento AST Clean Architecture', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q8-1',
        question: '¿Por qué los agentes IA suelen pasar el test feliz (`[2,3,5]`) dejando bugs en producción?',
        keyPoints: ['Optimizan para el primer assertion sin cubrir entradas vacías/inmutabilidad', 'Usan as any para silenciar al compilador en vez de modelar contratos'],
        sampleAnswer: 'Los LLM tienden a generar código optimista que satisface el caso ejemplo. Sin pruebas con Object.freeze, casos borde ([], negativos) y auditoría AST de `any`, los fallos pasan desapercibidos.',
      },
      {
        id: 'q8-2',
        question: '¿Cómo decides qué archivos incluir al darle contexto a un asistente IA bajo presupuesto de tokens?',
        keyPoints: ['Priorizar types.ts + módulo de dominio + test contrato', 'Omitir wrappers triviales y boilerplate UI'],
        sampleAnswer: 'Incluyo primero interfaces estrictas (`types.ts`), el módulo con el bug y el test que falla; omito componentes envoltorio sin lógica para maximizar señal por token.',
      },
    ],
  },

  // =========================================================================
  // 9. [Senior — Refactoring] Desacoplar Analytics y Recuperar localStorage Corrupto
  // =========================================================================
  {
    id: 'decouple-analytics-corrupt-storage',
    number: 9,
    title: 'Inversión de Dependencias Analytics & Recuperación Storage Corrupto',
    level: 'senior',
    mode: 'refactoring',
    estimatedMinutes: 35,
    readingSeconds: 60,
    competencies: ['cleanArchitecture', 'refactoring', 'tsEstricto'],
    summary:
      'Desacopla `window.trackEvent` de la UI mediante un puerto inyectable y protege la lectura de sesión con type guards estrictos ante JSON corrupto.',
    brief:
      'El componente inicial lee `JSON.parse(localStorage.getItem(...)) as UserProgress` sin validar (rompiendo cuando el storage tiene JSON malformado o tipos erróneos) y llama directamente a `window.trackEvent`. Extrae `parseSafeProgress` usando type guards reales (`unknown` -> narrowing sin `as`) en `domain/sessionSchema.ts` e inyecta un puerto `AnalyticsTracker` limpio.',
    acceptanceCriteria: [
      '`parseSafeProgress` acepta `string | null` y siempre devuelve un `UserProgress` válido aunque reciba basura `"{broken"`.',
      'Cero accesos directos a `localStorage` o `window` en `domain/`.',
      'Puerto `AnalyticsPort` inyectable con callback probado en tests sin depender de globales del navegador.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade migración automática de esquema `v1 -> v2` dentro de `parseSafeProgress` sin perder `points`.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    seniorDiffs: [
      {
        id: 'diff-9-1',
        file: 'domain/sessionSchema.ts',
        title: 'Reemplazar `JSON.parse(...) as Type` por narrowing `unknown` + Type Guard',
        beforeSnippet: `const data = JSON.parse(raw) as UserProgress; // Explota si JSON inválido o faltan campos`,
        afterSnippet: `export function isUserProgress(val: unknown): val is UserProgress {\n  if (typeof val !== 'object' || val === null) return false;\n  ...\n}`,
        rationale:
          'Los casts `as` desaparecen en runtime. Validar estructuralmente `unknown` en el borde garantiza invariantes de dominio ante datos corruptos.',
      },
    ],
    starterFiles: {
      'types.ts': `export interface UserProgress {
  readonly level: number;
  readonly points: number;
}

export interface AnalyticsPort {
  track(event: string, payload: Record<string, string | number>): void;
}
`,
      'domain/sessionSchema.ts': `import type { UserProgress } from '../types';

export const DEFAULT_PROGRESS: UserProgress = { level: 1, points: 0 };

export function parseSafeProgress(raw: string | null): UserProgress {
  // ANTI-PATRÓN: lanza excepción con JSON corrupto y no valida estructura
  if (!raw) return DEFAULT_PROGRESS;
  const parsed = JSON.parse(raw) as UserProgress;
  return parsed;
}
`,
      'App.tsx': `import React, { useState } from 'react';
import { parseSafeProgress } from './domain/sessionSchema';
import type { UserProgress } from './types';

export default function App() {
  const [progress, setProgress] = useState<UserProgress>(() =>
    parseSafeProgress(localStorage.getItem('rtv_edtech_progress'))
  );

  const completeLesson = () => {
    const next = { level: progress.level, points: progress.points + 10 };
    setProgress(next);
    window.trackEvent?.('lesson_completed', { points: next.points });
  };

  return (
    <main>
      <div data-testid="progress-points">Puntos: {progress.points}</div>
      <button type="button" onClick={completeLesson}>Completar lección</button>
    </main>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent } from '@lab/test';
import { parseSafeProgress, DEFAULT_PROGRESS } from './domain/sessionSchema';
import App from './App';

describe('Recuperación de storage corrupto y puerto Analytics', () => {
  it('recupera con fallback seguro ante JSON roto o esquema inválido', () => {
    expect(parseSafeProgress('{corrupt_json')).toEqual(DEFAULT_PROGRESS);
    expect(parseSafeProgress('{"level":"bad","points":null}')).toEqual(DEFAULT_PROGRESS);
    expect(parseSafeProgress('{"level":3,"points":120}')).toEqual({ level: 3, points: 120 });
  });

  it('notifica al puerto analytics inyectado al completar lección', async () => {
    const events: Array<{ name: string; points: number }> = [];
    const view = render(
      React.createElement(App, {
        analytics: {
          track(name: string, payload: Record<string, string | number>) {
            events.push({ name, points: Number(payload.points) });
          },
        },
      } as Record<string, unknown>)
    );
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByText('Completar lección'));
    await new Promise((r) => setTimeout(r, 20));
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ name: 'lesson_completed', points: 10 });
  });
});
`,
    },
    referenceSolutionFiles: {
      'types.ts': `export interface UserProgress {
  readonly level: number;
  readonly points: number;
}

export interface AnalyticsPort {
  track(event: string, payload: Record<string, string | number>): void;
}
`,
      'domain/sessionSchema.ts': `import type { UserProgress } from '../types';

export const DEFAULT_PROGRESS: UserProgress = { level: 1, points: 0 };

export function isUserProgress(value: unknown): value is UserProgress {
  if (typeof value !== 'object' || value === null) return false;
  const rec = value as { level?: unknown; points?: unknown };
  return (
    typeof rec.level === 'number' &&
    Number.isFinite(rec.level) &&
    rec.level >= 1 &&
    typeof rec.points === 'number' &&
    Number.isFinite(rec.points) &&
    rec.points >= 0
  );
}

export function parseSafeProgress(raw: string | null): UserProgress {
  if (!raw) return DEFAULT_PROGRESS;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isUserProgress(parsed) ? parsed : DEFAULT_PROGRESS;
  } catch {
    return DEFAULT_PROGRESS;
  }
}
`,
      'App.tsx': `import React, { useState } from 'react';
import { parseSafeProgress } from './domain/sessionSchema';
import type { AnalyticsPort, UserProgress } from './types';

const NOOP_ANALYTICS: AnalyticsPort = {
  track: () => {},
};

export default function App({ analytics = NOOP_ANALYTICS }: { analytics?: AnalyticsPort }) {
  const [progress, setProgress] = useState<UserProgress>(() =>
    parseSafeProgress(
      typeof window !== 'undefined' ? window.localStorage.getItem('rtv_edtech_progress') : null
    )
  );

  const completeLesson = () => {
    const next = { level: progress.level, points: progress.points + 10 };
    setProgress(next);
    analytics.track('lesson_completed', { points: next.points });
  };

  return (
    <main>
      <div data-testid="progress-points">Puntos: {progress.points}</div>
      <button type="button" onClick={completeLesson}>Completar lección</button>
    </main>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent } from '@lab/test';
import { parseSafeProgress, DEFAULT_PROGRESS } from './domain/sessionSchema';
import App from './App';

describe('Recuperación de storage corrupto y puerto Analytics', () => {
  it('recupera con fallback seguro ante JSON roto o esquema inválido', () => {
    expect(parseSafeProgress('{corrupt_json')).toEqual(DEFAULT_PROGRESS);
    expect(parseSafeProgress('{"level":"bad","points":null}')).toEqual(DEFAULT_PROGRESS);
    expect(parseSafeProgress('{"level":3,"points":120}')).toEqual({ level: 3, points: 120 });
  });

  it('notifica al puerto analytics inyectado al completar lección', async () => {
    const events: Array<{ name: string; points: number }> = [];
    const view = render(
      React.createElement(App, {
        analytics: {
          track(name: string, payload: Record<string, string | number>) {
            events.push({ name, points: Number(payload.points) });
          },
        },
      })
    );
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByText('Completar lección'));
    await new Promise((r) => setTimeout(r, 20));
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ name: 'lesson_completed', points: 10 });
  });
});
`,
    },
    hiddenTests: `import React from 'react';
import { describe, it, expect, fn, render, fireEvent } from '@lab/test';
import { parseSafeProgress, DEFAULT_PROGRESS } from './domain/sessionSchema';
import App from './App';

describe('Hidden suite: Storage corrupto avanzado y spy de AnalyticsPort', () => {
  it('rechaza números inválidos y objetos parciales', () => {
    expect(parseSafeProgress('{"level":0,"points":-5}')).toEqual(DEFAULT_PROGRESS);
    expect(parseSafeProgress('[]')).toEqual(DEFAULT_PROGRESS);
    expect(parseSafeProgress(null)).toEqual(DEFAULT_PROGRESS);
  });

  it('invoca analytics.track exactamente una vez por acción con spy fn()', async () => {
    const trackSpy = fn();
    const view = render(React.createElement(App, { analytics: { track: trackSpy } } as Record<string, unknown>));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByText('Completar lección'));
    await new Promise((r) => setTimeout(r, 20));
    expect(trackSpy).toHaveBeenCalledTimes(1);
    expect(trackSpy).toHaveBeenCalledWith('lesson_completed', { points: 10 });
  });
});
`,
    rubric: [
      { id: 'r9-guard', label: 'Type guard unknown ante JSON corrupto', weight: 35 },
      { id: 'r9-port', label: 'Desacoplamiento mediante puerto AnalyticsPort', weight: 30 },
      { id: 'r9-edge', label: 'Validación numérica estricta (level >= 1, points >= 0)', weight: 20 },
      { id: 'r9-ast', label: 'Cumplimiento AST y cero any', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q9-1',
        question: '¿Qué diferencia fundamental hay entre `JSON.parse(x) as MyType` y un type guard sobre `unknown`?',
        keyPoints: ['as es borrado en compilación y miente al compilador', 'unknown obliga a verificar tipos en tiempo de ejecución'],
        sampleAnswer: 'Un cast `as` solo silencia a TypeScript en compilación; si localStorage fue editado o corrupto, el runtime falla con TypeError. `unknown` + predicado de tipo valida cada campo en ejecución.',
      },
      {
        id: 'q9-2',
        question: '¿Cómo beneficia a los tests inyectar `AnalyticsPort` frente a espiar `window.trackEvent`?',
        keyPoints: ['Cero contaminación de estado global entre tests paralelos', 'Desacoplamiento hexagonal explícito en firma del componente'],
        sampleAnswer: 'Permite pasar un espía local en cada test sin mutar globals del navegador ni sufrir fugas de estado entre suites.',
      },
    ],
  },

  // =========================================================================
  // 10. [Solo Tipos] Retos de Sistema de Tipos TypeScript Puro
  // =========================================================================
  {
    id: 'typescript-only-challenges',
    number: 10,
    title: 'Solo Tipos: Uniones Discriminadas, Genéricos, Predicados & satisfies',
    level: 'tipos',
    mode: 'a-mano',
    estimatedMinutes: 30,
    readingSeconds: 45,
    competencies: ['tsEstricto', 'cleanArchitecture', 'testing'],
    isTypeOnly: true,
    summary:
      'Domina el sistema de tipos de TypeScript sin `any`: Uniones discriminadas exhaustivas (`never`), genéricos restringidos (`keyof`), type predicates y `satisfies`.',
    brief:
      'Completa `domain/typeChallenges.ts` cumpliendo las restricciones estrictas del compilador (`tsc`): función exhaustiva `formatLabEvent` sobre una unión discriminada usando `assertNever`, utilidad genérica `pluckProperty<T, K extends keyof T>`, type predicate `isFractionShape`, y mapa de configuración tipado con `satisfies Record<DifficultyTier, ...>` preservando literales.',
    acceptanceCriteria: [
      'Cero errores del compilador TypeScript (`ts.createProgram`) y cero `any` en AST.',
      '`assertNever(x: never)` garantiza exhaustividad real en compile-time.',
      '`pluckProperty` infiere el tipo exacto de la propiedad seleccionada sin pérdida de tipos.',
      '`TIER_CONFIG satisfies Record<DifficultyTier, TierMeta>` preserva literales exactos.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade un variante `"hint_requested"` a `LabEvent` y comprueba que TypeScript exige manejarlo antes de compilar.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/typeChallenges.ts': `export type DifficultyTier = 'basico' | 'medium' | 'senior';

export type LabEvent =
  | { readonly kind: 'started'; readonly timestamp: number }
  | { readonly kind: 'submitted'; readonly score: number };

export interface FractionShape {
  readonly numerator: number;
  readonly denominator: number;
}

export function assertNever(x: never): never {
  throw new Error('Unhandled variant: ' + String(x));
}

export function formatLabEvent(event: LabEvent): string {
  // TODO: switch exhaustivo usando assertNever
  void event;
  return '';
}

export function pluckProperty<T, K extends keyof T>(items: readonly T[], key: K): T[K][] {
  // TODO: extrae key preservando el tipo exacto T[K][]
  void items;
  void key;
  return [];
}

export function isFractionShape(input: unknown): input is FractionShape {
  // TODO: type guard estricto sin casts inseguros
  void input;
  return false;
}

export interface TierMeta {
  readonly maxMinutes: number;
  readonly label: string;
}

export const TIER_CONFIG = {
  basico: { maxMinutes: 25, label: 'Fundamentos' },
  medium: { maxMinutes: 35, label: 'Intermedio' },
  senior: { maxMinutes: 45, label: 'Arquitectura' },
} satisfies Record<DifficultyTier, TierMeta>;
`,
      'App.tsx': `import React from 'react';
import { TIER_CONFIG, formatLabEvent } from './domain/typeChallenges';

export default function App() {
  const sample = formatLabEvent({ kind: 'submitted', score: 98 });
  return (
    <main>
      <h2>Solo Tipos · Reto TypeScript</h2>
      <div data-testid="event-label">{sample}</div>
      <div data-testid="tier-label">{TIER_CONFIG.senior.label}</div>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import {
  formatLabEvent,
  pluckProperty,
  isFractionShape,
  TIER_CONFIG,
} from './domain/typeChallenges';

describe('Sistema de Tipos TypeScript Estricto', () => {
  it('formatea eventos mediante switch exhaustivo', () => {
    expect(formatLabEvent({ kind: 'started', timestamp: 100 })).toBe('started:100');
    expect(formatLabEvent({ kind: 'submitted', score: 95 })).toBe('submitted:95');
  });

  it('extrae propiedades con genéricos restringidos', () => {
    const users = [
      { id: 'u1', score: 90 },
      { id: 'u2', score: 80 },
    ];
    expect(pluckProperty(users, 'id')).toEqual(['u1', 'u2']);
    expect(pluckProperty(users, 'score')).toEqual([90, 80]);
  });

  it('valida formas con type predicates y preserva satisfies', () => {
    expect(isFractionShape({ numerator: 1, denominator: 2 })).toBe(true);
    expect(isFractionShape({ numerator: '1', denominator: 2 })).toBe(false);
    expect(isFractionShape(null)).toBe(false);
    expect(TIER_CONFIG.senior.maxMinutes).toBe(45);
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/typeChallenges.ts': `export type DifficultyTier = 'basico' | 'medium' | 'senior';

export type LabEvent =
  | { readonly kind: 'started'; readonly timestamp: number }
  | { readonly kind: 'submitted'; readonly score: number };

export interface FractionShape {
  readonly numerator: number;
  readonly denominator: number;
}

export function assertNever(x: never): never {
  throw new Error('Unhandled variant: ' + String(x));
}

export function formatLabEvent(event: LabEvent): string {
  switch (event.kind) {
    case 'started':
      return \`started:\${event.timestamp}\`;
    case 'submitted':
      return \`submitted:\${event.score}\`;
    default:
      return assertNever(event);
  }
}

export function pluckProperty<T, K extends keyof T>(items: readonly T[], key: K): T[K][] {
  return items.map((item) => item[key]);
}

export function isFractionShape(input: unknown): input is FractionShape {
  if (typeof input !== 'object' || input === null) return false;
  const candidate = input as { numerator?: unknown; denominator?: unknown };
  return (
    typeof candidate.numerator === 'number' &&
    Number.isFinite(candidate.numerator) &&
    typeof candidate.denominator === 'number' &&
    Number.isFinite(candidate.denominator)
  );
}

export interface TierMeta {
  readonly maxMinutes: number;
  readonly label: string;
}

export const TIER_CONFIG = {
  basico: { maxMinutes: 25, label: 'Fundamentos' },
  medium: { maxMinutes: 35, label: 'Intermedio' },
  senior: { maxMinutes: 45, label: 'Arquitectura' },
} satisfies Record<DifficultyTier, TierMeta>;
`,
      'App.tsx': `import React from 'react';
import { TIER_CONFIG, formatLabEvent } from './domain/typeChallenges';

export default function App() {
  const sample = formatLabEvent({ kind: 'submitted', score: 98 });
  return (
    <main>
      <h2>Solo Tipos · Reto TypeScript</h2>
      <div data-testid="event-label">{sample}</div>
      <div data-testid="tier-label">{TIER_CONFIG.senior.label}</div>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import {
  formatLabEvent,
  pluckProperty,
  isFractionShape,
  TIER_CONFIG,
} from './domain/typeChallenges';

describe('Sistema de Tipos TypeScript Estricto', () => {
  it('formatea eventos mediante switch exhaustivo', () => {
    expect(formatLabEvent({ kind: 'started', timestamp: 100 })).toBe('started:100');
    expect(formatLabEvent({ kind: 'submitted', score: 95 })).toBe('submitted:95');
  });

  it('extrae propiedades con genéricos restringidos', () => {
    const users = [
      { id: 'u1', score: 90 },
      { id: 'u2', score: 80 },
    ];
    expect(pluckProperty(users, 'id')).toEqual(['u1', 'u2']);
    expect(pluckProperty(users, 'score')).toEqual([90, 80]);
  });

  it('valida formas con type predicates y preserva satisfies', () => {
    expect(isFractionShape({ numerator: 1, denominator: 2 })).toBe(true);
    expect(isFractionShape({ numerator: '1', denominator: 2 })).toBe(false);
    expect(isFractionShape(null)).toBe(false);
    expect(TIER_CONFIG.senior.maxMinutes).toBe(45);
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { assertNever, formatLabEvent, isFractionShape, pluckProperty } from './domain/typeChallenges';

describe('Hidden suite: Genéricos vacíos, NaN y assertNever', () => {
  it('maneja colecciones vacías, NaN en runtime y lanza en assertNever', () => {
    expect(pluckProperty([], 'id')).toEqual([]);
    expect(isFractionShape({ numerator: NaN, denominator: 2 })).toBe(false);
    expect(isFractionShape({ numerator: 1, denominator: '2' })).toBe(false);
    expect(formatLabEvent({ kind: 'started', timestamp: 0 })).toBe('started:0');
    expect(() => assertNever('unexpected' as never)).toThrow();
  });
});
`,
    rubric: [
      { id: 'r10-union', label: 'Switch exhaustivo con assertNever', weight: 35 },
      { id: 'r10-gen', label: 'Genérico restringido K extends keyof T', weight: 25 },
      { id: 'r10-guard', label: 'Type predicate unknown + Number.isFinite', weight: 25 },
      { id: 'r10-sat', label: 'Uso estricto de satisfies sin pérdida literal', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q10-1',
        question: '¿Qué aporta `satisfies` frente a anotar `: Record<DifficultyTier, TierMeta>` en una constante?',
        keyPoints: ['Valida el contrato sin ensanchar el tipo inferido', 'Mantiene autocompletado estricto de claves y literales exactos'],
        sampleAnswer: 'Una anotación `: Record<K, V>` borra las claves concretas y tipos literales; `satisfies` verifica que cumple el contrato pero conserva exactamente qué propiedades existen.',
      },
      {
        id: 'q10-2',
        question: '¿Cómo ayuda `assertNever` en refactorings largos de aplicaciones reales?',
        keyPoints: ['Convierte futuras variantes olvidadas en errores inmediatos de compilación', 'Evita ramas silenciosas en producción'],
        sampleAnswer: 'Cuando alguien añade una nueva acción o estado a una unión discriminada meses después, el compilador falla en todos los switch que no la contemplen.',
      },
    ],
  },
];

export const CHALLENGES_CATALOG: ChallengeScenario[] = [
  ...CHALLENGES_PART_1,
  ...CHALLENGES_PART_2,
  ...CHALLENGES_PART_3,
  ...CHALLENGES_PART_4,
];
