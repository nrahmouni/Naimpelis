import type {
  CodeSmellItem,
  DecisionTreeSpec,
  DiagnosticQuizQuestion,
  FlashcardItem,
  PlaybookItem,
} from '../types';
import type { GlossaryCustomTerm } from '../../../shared/reactLabMerge';

export const PLAYBOOKS: PlaybookItem[] = [
  {
    id: 'pb-fsm',
    title: 'Máquina de Estados Cerrada vs Boolean Soup',
    subtitle: 'Elimina estados imposibles modelando flujos asíncronos con Uniones Discriminadas y useReducer.',
    estimatedMin: 10,
    competency: 'tsEstricto',
    principles: [
      'Sustituye múltiples booleanos (`isLoading`, `isError`, `isSuccess`, `hasData`) por una sola unión discriminada cerrada `status`.',
      'Usa `switch (state.status)` con `assertNever` para garantizar manejo exhaustivo en cada vista y transición.',
      'Solo un `runId` activo puede cerrar el estado actual, bloqueando transiciones obsoletas de ejecuciones canceladas.',
    ],
    antiPatternTitle: 'Anti-patrón: Boolean Soup contradictorio',
    antiPatternCode: `const [loading, setLoading] = useState(false);
const [error, setError] = useState<string | null>(null);
const [data, setData] = useState<Item[] | null>(null);
// ¿Qué significa loading=true y error="Timeout" a la vez?`,
    cleanPatternTitle: 'Arquitectura Limpia: Discriminated Union FSM',
    cleanPatternCode: `type FetchState =
  | { status: 'idle' }
  | { status: 'loading'; reqId: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: readonly Item[] };`,
    breakAndFixTitle: 'Rompe y Arregla: Descarta respuestas de peticiones previas',
    breakAndFixPrompt:
      'El reducer actual permite que un `FINISH` antiguo sobrescriba al estado cuando ya empezó otro `runId`. Corrige `fsmReducer` para rechazar `runId` distintos al activo.',
    breakAndFixStarter: {
      'domain/fsm.ts': `export type State =
  | { status: 'idle' }
  | { status: 'loading'; runId: string }
  | { status: 'ready'; runId: string; value: number };

export type Action =
  | { type: 'START'; runId: string }
  | { type: 'FINISH'; runId: string; value: number };

export function fsmReducer(state: State, action: Action): State {
  if (action.type === 'START') return { status: 'loading', runId: action.runId };
  // BUG: no comprueba si state.status === 'loading' && state.runId === action.runId
  return { status: 'ready', runId: action.runId, value: action.value };
}
`,
      'App.tsx': `import React from 'react';
export default function App() {
  return <div>Playbook FSM · Ejecuta tests en consola</div>;
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { fsmReducer } from './domain/fsm';

describe('FSM runId guard', () => {
  it('ignora FINISH obsoleto con runId antiguo', () => {
    const s1 = fsmReducer({ status: 'idle' }, { type: 'START', runId: 'r2' });
    const s2 = fsmReducer(s1, { type: 'FINISH', runId: 'r1', value: 99 });
    expect(s2).toEqual({ status: 'loading', runId: 'r2' });
    const s3 = fsmReducer(s2, { type: 'FINISH', runId: 'r2', value: 42 });
    expect(s3).toEqual({ status: 'ready', runId: 'r2', value: 42 });
  });
});
`,
    },
    breakAndFixSolution: {
      'domain/fsm.ts': `export type State =
  | { status: 'idle' }
  | { status: 'loading'; runId: string }
  | { status: 'ready'; runId: string; value: number };

export type Action =
  | { type: 'START'; runId: string }
  | { type: 'FINISH'; runId: string; value: number };

export function fsmReducer(state: State, action: Action): State {
  if (action.type === 'START') {
    return { status: 'loading', runId: action.runId };
  }
  if (state.status !== 'loading' || state.runId !== action.runId) {
    return state;
  }
  return { status: 'ready', runId: action.runId, value: action.value };
}
`,
      'App.tsx': `import React from 'react';
export default function App() {
  return <div>Playbook FSM · Validado</div>;
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { fsmReducer } from './domain/fsm';

describe('FSM runId guard', () => {
  it('ignora FINISH obsoleto con runId antiguo', () => {
    const s1 = fsmReducer({ status: 'idle' }, { type: 'START', runId: 'r2' });
    const s2 = fsmReducer(s1, { type: 'FINISH', runId: 'r1', value: 99 });
    expect(s2).toEqual({ status: 'loading', runId: 'r2' });
    const s3 = fsmReducer(s2, { type: 'FINISH', runId: 'r2', value: 42 });
    expect(s3).toEqual({ status: 'ready', runId: 'r2', value: 42 });
  });
});
`,
    },
    breakAndFixTestFile: 'suite.test.ts',
  },
  {
    id: 'pb-clean-arch',
    title: 'Clean Architecture en Frontend (domain / hooks / components)',
    subtitle: 'Aísla reglas matemáticas y de negocio en TypeScript puro sin React ni globales del DOM.',
    estimatedMin: 12,
    competency: 'cleanArchitecture',
    principles: [
      'La capa `domain/` solo importa tipos y funciones puras TS: 0 React, 0 window, 0 document.',
      'La capa `hooks/` adapta ciclo de vida React (useReducer, AbortController, memoización) sobre `domain/`.',
      'La capa `components/` se mantiene por debajo de 130 líneas y complejidad ciclomática <= 6.',
    ],
    antiPatternTitle: 'Anti-patrón: Cálculo + DOM dentro del componente',
    antiPatternCode: `function NotaAlumno({ raw }: { raw: any }) {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    setTotal(raw.items.reduce((a: any, b: any) => a + b.score, 0));
  }, [raw]);
  return <span>{total}</span>;
}`,
    cleanPatternTitle: 'Arquitectura Limpia: Dominio puro + cálculo derivado directo',
    cleanPatternCode: `// domain/grading.ts (0 React)
export const sumScores = (items: readonly { score: number }[]): number =>
  items.reduce((acc, item) => acc + item.score, 0);

// components/NotaAlumno.tsx
export const NotaAlumno: React.FC<{ items: readonly ScoreItem[] }> = ({ items }) => (
  <span>{sumScores(items)}</span>
);`,
    breakAndFixTitle: 'Rompe y Arregla: Elimina el import prohibido en domain/',
    breakAndFixPrompt:
      'El módulo `domain/score.ts` intenta importar React para calcular estadísticas. Extrae una función pura para que el Auditor AST la apruebe.',
    breakAndFixStarter: {
      'domain/score.ts': `import { useMemo } from 'react';

export function computeAverage(scores: readonly number[]): number {
  void useMemo;
  if (scores.length === 0) return 0;
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}
`,
      'App.tsx': `import React from 'react';
import { computeAverage } from './domain/score';
export default function App() {
  return <div>Media: {computeAverage([80, 90])}</div>;
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { computeAverage } from './domain/score';
describe('Clean domain average', () => {
  it('calcula media sin dependencias React', () => {
    expect(computeAverage([80, 100])).toBe(90);
    expect(computeAverage([])).toBe(0);
  });
});
`,
    },
    breakAndFixSolution: {
      'domain/score.ts': `export function computeAverage(scores: readonly number[]): number {
  if (scores.length === 0) return 0;
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}
`,
      'App.tsx': `import React from 'react';
import { computeAverage } from './domain/score';
export default function App() {
  return <div>Media: {computeAverage([80, 90])}</div>;
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { computeAverage } from './domain/score';
describe('Clean domain average', () => {
  it('calcula media sin dependencias React', () => {
    expect(computeAverage([80, 100])).toBe(90);
    expect(computeAverage([])).toBe(0);
  });
});
`,
    },
    breakAndFixTestFile: 'suite.test.ts',
  },
  {
    id: 'pb-async-race',
    title: 'Asincronía Determinista: AbortController y Stale Closures',
    subtitle: 'Evita carreras de red, fugas en desmontaje y valores capturados obsoletos.',
    estimatedMin: 12,
    competency: 'asincronia',
    principles: [
      'Todo efecto que lance `fetch` debe crear un `AbortController` y abortarlo en el return de cleanup.',
      'Filtra `err.name === "AbortError"` para no pintar banners de error cuando la cancelación es intencional.',
      'Para incrementos o merges dependientes del estado previo en timers, usa siempre `setState(prev => ...)`.',
    ],
    antiPatternTitle: 'Anti-patrón: Fetch sin cancelación ni updater funcional',
    antiPatternCode: `useEffect(() => {
  fetch('/api/topic/' + id).then(r => r.json()).then(setTopic);
}, [id]); // Si id=A tarda 500ms e id=B tarda 50ms, A gana al final.`,
    cleanPatternTitle: 'Arquitectura Limpia: AbortController + guarda de vigencia',
    cleanPatternCode: `useEffect(() => {
  const ctrl = new AbortController();
  fetch('/api/topic/' + id, { signal: ctrl.signal })
    .then(r => r.json())
    .then(data => { if (!ctrl.signal.aborted) setTopic(data); })
    .catch(e => { if (e.name !== 'AbortError') setError(e.message); });
  return () => ctrl.abort();
}, [id]);`,
    breakAndFixTitle: 'Rompe y Arregla: Corrige stale closure en acumulador',
    breakAndFixPrompt:
      'Haz que `bumpScore` acumule el delta correctamente usando actualización funcional aunque se invoque varias veces seguidas.',
    breakAndFixStarter: {
      'domain/accumulator.ts': `export function applyBonus(current: number, bonus: number): number {
  return current + bonus;
}
`,
      'App.tsx': `import React, { useState } from 'react';
import { applyBonus } from './domain/accumulator';

export default function App() {
  const [pts, setPts] = useState(0);
  const bumpTwice = () => {
    setPts(applyBonus(pts, 5));
    setPts(applyBonus(pts, 5));
  };
  return <button type="button" onClick={bumpTwice}>Puntos: {pts}</button>;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import App from './App';
describe('Updater funcional', () => {
  it('suma +10 al pulsar una vez', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByText('Puntos: 0'));
    await waitFor(() => {
      expect(view.getByText('Puntos: 10')).toBeTruthy();
    });
  });
});
`,
    },
    breakAndFixSolution: {
      'domain/accumulator.ts': `export function applyBonus(current: number, bonus: number): number {
  return current + bonus;
}
`,
      'App.tsx': `import React, { useState } from 'react';
import { applyBonus } from './domain/accumulator';

export default function App() {
  const [pts, setPts] = useState(0);
  const bumpTwice = () => {
    setPts((prev) => applyBonus(prev, 5));
    setPts((prev) => applyBonus(prev, 5));
  };
  return <button type="button" onClick={bumpTwice}>Puntos: {pts}</button>;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import App from './App';
describe('Updater funcional', () => {
  it('suma +10 al pulsar una vez', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByText('Puntos: 0'));
    await waitFor(() => {
      expect(view.getByText('Puntos: 10')).toBeTruthy();
    });
  });
});
`,
    },
    breakAndFixTestFile: 'suite.test.ts',
  },
  {
    id: 'pb-strict-ts',
    title: 'TypeScript Estricto: Zero `any`, Type Guards & `satisfies`',
    subtitle: 'Valida fronteras externas en runtime y mantén inferencia exacta sin silenciar al compilador.',
    estimatedMin: 10,
    competency: 'tsEstricto',
    principles: [
      'Cualquier dato externo (`JSON.parse`, respuestas HTTP, `postMessage`) entra como `unknown`, nunca `any`.',
      'Escribe predicados de tipo (`val is MyType`) reutilizables y probados unitariamente.',
      'Prefiere `satisfies` para validar diccionarios sin perder tipos literales específicos.',
    ],
    antiPatternTitle: 'Anti-patrón: Cast ciego o parámetro any',
    antiPatternCode: `function readScore(raw: any): number {
  return raw.score; // Explota si raw es null o string
}`,
    cleanPatternTitle: 'Arquitectura Limpia: unknown + Type Predicate',
    cleanPatternCode: `function hasScore(v: unknown): v is { score: number } {
  return typeof v === 'object' && v !== null && typeof (v as { score?: unknown }).score === 'number';
}`,
    breakAndFixTitle: 'Rompe y Arregla: Elimina `any` en validador de respuesta',
    breakAndFixPrompt:
      'Reemplaza el tipo `any` de `extractScore` por `unknown` y narrowing seguro.',
    breakAndFixStarter: {
      'domain/validator.ts': `export function extractScore(raw: any): number {
  if (typeof raw?.score === 'number') return raw.score;
  return 0;
}
`,
      'App.tsx': `import React from 'react';
import { extractScore } from './domain/validator';
export default function App() {
  return <div>Score: {extractScore({ score: 100 })}</div>;
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { extractScore } from './domain/validator';
describe('Zero any validator', () => {
  it('extrae score de payload válido e inválido', () => {
    expect(extractScore({ score: 88 })).toBe(88);
    expect(extractScore(null)).toBe(0);
    expect(extractScore({ score: '88' })).toBe(0);
  });
});
`,
    },
    breakAndFixSolution: {
      'domain/validator.ts': `export function extractScore(raw: unknown): number {
  if (typeof raw !== 'object' || raw === null) return 0;
  const candidate = (raw as { score?: unknown }).score;
  return typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : 0;
}
`,
      'App.tsx': `import React from 'react';
import { extractScore } from './domain/validator';
export default function App() {
  return <div>Score: {extractScore({ score: 100 })}</div>;
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { extractScore } from './domain/validator';
describe('Zero any validator', () => {
  it('extrae score de payload válido e inválido', () => {
    expect(extractScore({ score: 88 })).toBe(88);
    expect(extractScore(null)).toBe(0);
    expect(extractScore({ score: '88' })).toBe(0);
  });
});
`,
    },
    breakAndFixTestFile: 'suite.test.ts',
  },
  {
    id: 'pb-command-perf',
    title: 'Inmutabilidad, Patrón Command y Render Performance',
    subtitle: 'Cómo evitar mutaciones accidentales y re-renders masivos en tableros de miles de nodos.',
    estimatedMin: 12,
    competency: 'cleanArchitecture',
    principles: [
      'Aplica `deepFreeze` en tus tests para descubrir cualquier `.push()`, `.sort()` o `.splice()` mutante.',
      'En colecciones grandes (10.000 nodos), indexa por `Record<string, Node>` o `Map` para evitar búsquedas `O(n)`.',
      'Envuelve filas individuales en `React.memo` y pasa referencias estables.',
    ],
    antiPatternTitle: 'Anti-patrón: sort() in-place sobre props',
    antiPatternCode: `function TopStudents({ list }: { list: Student[] }) {
  const ordered = list.sort((a, b) => b.score - a.score); // Muta props y rompe con Object.freeze!
}`,
    cleanPatternTitle: 'Arquitectura Limpia: Copia superficial antes de ordenar',
    cleanPatternCode: `function TopStudents({ list }: { list: readonly Student[] }) {
  const ordered = useMemo(() => [...list].sort((a, b) => b.score - a.score), [list]);
}`,
    breakAndFixTitle: 'Rompe y Arregla: Evita sort in-place sobre fixture congelado',
    breakAndFixPrompt:
      'Haz que `sortNumbersDesc` no mute el array de entrada congelado con `deepFreeze`.',
    breakAndFixStarter: {
      'domain/sorter.ts': `export function sortNumbersDesc(values: readonly number[]): number[] {
  return (values as number[]).sort((a, b) => b - a);
}
`,
      'App.tsx': `import React from 'react';
import { sortNumbersDesc } from './domain/sorter';
export default function App() {
  return <div>{sortNumbersDesc([3, 1, 9]).join(', ')}</div>;
}
`,
      'suite.test.ts': `import { describe, it, expect, deepFreeze } from '@lab/test';
import { sortNumbersDesc } from './domain/sorter';
describe('Immutable sort', () => {
  it('ordena sin mutar entrada congelada', () => {
    const src = deepFreeze([2, 8, 5]);
    expect(sortNumbersDesc(src)).toEqual([8, 5, 2]);
  });
});
`,
    },
    breakAndFixSolution: {
      'domain/sorter.ts': `export function sortNumbersDesc(values: readonly number[]): number[] {
  return [...values].sort((a, b) => b - a);
}
`,
      'App.tsx': `import React from 'react';
import { sortNumbersDesc } from './domain/sorter';
export default function App() {
  return <div>{sortNumbersDesc([3, 1, 9]).join(', ')}</div>;
}
`,
      'suite.test.ts': `import { describe, it, expect, deepFreeze } from '@lab/test';
import { sortNumbersDesc } from './domain/sorter';
describe('Immutable sort', () => {
  it('ordena sin mutar entrada congelada', () => {
    const src = deepFreeze([2, 8, 5]);
    expect(sortNumbersDesc(src)).toEqual([8, 5, 2]);
  });
});
`,
    },
    breakAndFixTestFile: 'suite.test.ts',
  },
  {
    id: 'pb-ai-audit',
    title: 'Auditoría Crítica de PRs Generados por Agentes IA',
    subtitle: 'Checklist profesional para cazar mutaciones, supresiones de tipos y fallos de borde en código LLM.',
    estimatedMin: 10,
    competency: 'auditoriaIa',
    principles: [
      'Desconfía de los PRs donde el único test añadido es el caso feliz literal del enunciado.',
      'Inspecciona siempre el AST buscando `as any`, `@ts-ignore`, mutaciones en `.reverse()` / `.splice()` y dependencias omitidas en hooks.',
      'Cuando uses agentes bajo presupuesto de tokens, aporta primero `types.ts` + contrato del test + módulo concreto.',
    ],
    antiPatternTitle: 'Anti-patrón: Aceptar código IA sin validar bordes',
    antiPatternCode: `export function average(nums: number[]) {
  return nums.reduce((a, b) => a + b) / nums.length; // Explota con [] (Reduce of empty array)
}`,
    cleanPatternTitle: 'Arquitectura Limpia: Guardas explícitas y contrato seguro',
    cleanPatternCode: `export function average(nums: readonly number[]): number {
  if (nums.length === 0) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}`,
    breakAndFixTitle: 'Rompe y Arregla: Blindar average generado por IA',
    breakAndFixPrompt:
      'El snippet IA falla cuando recibe `[]`. Protégelo con valor inicial `0` y guarda de longitud.',
    breakAndFixStarter: {
      'domain/mathAi.ts': `export function safeAverage(nums: readonly number[]): number {
  return nums.reduce((a, b) => a + b) / nums.length;
}
`,
      'App.tsx': `import React from 'react';
import { safeAverage } from './domain/mathAi';
export default function App() {
  return <div>Media: {safeAverage([10, 20])}</div>;
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { safeAverage } from './domain/mathAi';
describe('Edge-case audit', () => {
  it('soporta array vacío sin lanzar TypeError', () => {
    expect(safeAverage([])).toBe(0);
    expect(safeAverage([10, 20])).toBe(15);
  });
});
`,
    },
    breakAndFixSolution: {
      'domain/mathAi.ts': `export function safeAverage(nums: readonly number[]): number {
  if (nums.length === 0) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}
`,
      'App.tsx': `import React from 'react';
import { safeAverage } from './domain/mathAi';
export default function App() {
  return <div>Media: {safeAverage([10, 20])}</div>;
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { safeAverage } from './domain/mathAi';
describe('Edge-case audit', () => {
  it('soporta array vacío sin lanzar TypeError', () => {
    expect(safeAverage([])).toBe(0);
    expect(safeAverage([10, 20])).toBe(15);
  });
});
`,
    },
    breakAndFixTestFile: 'suite.test.ts',
  },
];

export const FLASHCARDS_30: FlashcardItem[] = [
  { id: 'fc-01', category: 'TS Estricto', competency: 'tsEstricto', scenario: 'Un webhook externo envía un payload JSON variable.', question: '¿Qué tipo raíz debes asignar tras `JSON.parse()`?', answer: '`unknown` combinado con un type predicate (`v is Expected`) antes de leer propiedades.', codeHint: 'const data: unknown = JSON.parse(raw);' },
  { id: 'fc-02', category: 'TS Estricto', competency: 'tsEstricto', scenario: 'Necesitas validar las claves de un diccionario de temas sin perder literales exactos.', question: '¿Qué operador de TS 4.9+ eliges frente a `: Record<K, V>`?', answer: '`satisfies Record<K, V>` valida el contrato manteniendo la inferencia literal de cada clave.' },
  { id: 'fc-03', category: 'TS Estricto', competency: 'tsEstricto', scenario: 'Un switch sobre una unión discriminada crece en el futuro.', question: '¿Cómo fuerzas error de compilación si falta un caso?', answer: 'Añade rama `default: return assertNever(x)` con parámetro `never`.' },
  { id: 'fc-04', category: 'TS Estricto', competency: 'tsEstricto', scenario: 'Un compañero propone usar `@ts-ignore` por una librería sin tipos.', question: '¿Qué alternativa profesional aplicas?', answer: 'Declarar módulo ambiental `.d.ts` o usar `@ts-expect-error` solo con ticket si es bug de librería, evitando `@ts-ignore` silencioso.' },
  { id: 'fc-05', category: 'TS Estricto', competency: 'tsEstricto', scenario: 'Función genérica para leer una clave arbitraria de un objeto.', question: '¿Qué firma garantiza seguridad total en compilación?', answer: '`function pick<T, K extends keyof T>(obj: T, key: K): T[K]`' },
  { id: 'fc-06', category: 'Clean Architecture', competency: 'cleanArchitecture', scenario: 'Un archivo en `domain/` necesita persistir preferencias de usuario.', question: '¿Debe llamar directamente a `localStorage`?', answer: 'No. Define una interfaz puerto `StoragePort` en `domain/` e inyéctala desde infraestructura/hooks.' },
  { id: 'fc-07', category: 'Clean Architecture', competency: 'cleanArchitecture', scenario: 'Un componente visual acumula 240 líneas con 6 filtros y cálculos.', question: '¿Cómo lo divides en capas limpias?', answer: 'Lógica pura a `domain/`, estado/efectos a `hooks/`, y subcomponentes `.tsx` presentacionales <130 líneas.' },
  { id: 'fc-08', category: 'Clean Architecture', competency: 'cleanArchitecture', scenario: 'Tienes estado `items` y necesitas `totalCount`.', question: '¿Guardas `totalCount` en `useState` + `useEffect`?', answer: 'No. Calcúlalo directamente en render (`const totalCount = items.length`) o con `useMemo` si es costoso.' },
  { id: 'fc-09', category: 'Clean Architecture', competency: 'cleanArchitecture', scenario: 'Módulo A en `domain/` importa `hooks/` y `hooks/` importa `domain/`.', question: '¿Qué fallo arquitectónico produce?', answer: 'Ciclo de dependencias e inversión rota de límites. La flecha siempre apunta hacia `domain/`, nunca al revés.' },
  { id: 'fc-10', category: 'Clean Architecture', competency: 'cleanArchitecture', scenario: 'Manipulativo educativo con Undo/Redo de acciones complejas.', question: '¿Qué patrón de diseño resuelve mejor el historial?', answer: 'Patrón Command inmutable: almacenar acciones reversibles (`execute` / `undo`) sin clonar todo el árbol en cada paso.' },
  { id: 'fc-11', category: 'Asincronía', competency: 'asincronia', scenario: 'El usuario pulsa A y luego B muy rápido en un buscador.', question: '¿Cómo evitas que la respuesta tardía de A sobrescriba B?', answer: 'Usa `AbortController` en `useEffect` y ejecuta `controller.abort()` en la función cleanup.' },
  { id: 'fc-12', category: 'Asincronía', competency: 'asincronia', scenario: 'Tu catch de `fetch` muestra error rojo al abortar una petición obsoleta.', question: '¿Qué comprobación te falta?', answer: 'Ignorar el error cuando `err instanceof Error && err.name === "AbortError"` o `signal.aborted` es true.' },
  { id: 'fc-13', category: 'Asincronía', competency: 'asincronia', scenario: 'Un `setInterval` dentro de `useEffect(..., [])` lee `count` siempre como 0.', question: '¿Cómo se llama este problema y cómo lo resuelves?', answer: 'Stale closure. Se corrige usando updater funcional `setCount(c => c + 1)` o `useReducer`.' },
  { id: 'fc-14', category: 'Asincronía', competency: 'asincronia', scenario: 'Una tablet escolar reenvía una respuesta tras perder conexión.', question: '¿Qué evita registros duplicados en backend?', answer: 'Enviar una clave de idempotencia única (`clientMutationId`) generada en cliente antes del primer intento.' },
  { id: 'fc-15', category: 'Asincronía', competency: 'asincronia', scenario: 'Necesitas reintentar peticiones fallidas en red 3G inestable.', question: '¿Qué estrategia evita saturar el servidor?', answer: 'Backoff exponencial con tope máximo (cap) y jitter aleatorio.' },
  { id: 'fc-16', category: 'Testing', competency: 'testing', scenario: 'Un test pasa hoy pero un cambio futuro muta un array pasado por props.', question: '¿Cómo detectas mutaciones accidentales en tests?', answer: 'Congelar fixtures de entrada con `Object.freeze` profundo (`deepFreeze`), forzando `TypeError` en modo estricto.' },
  { id: 'fc-17', category: 'Testing', competency: 'testing', scenario: 'Test de componente React busca elementos por clases CSS frágiles.', question: '¿Qué selectores recomienda Testing Library para resiliencia y A11y?', answer: 'Consultas centradas en usuario: `getByRole`, `getByLabelText`, `getByText`.' },
  { id: 'fc-18', category: 'Testing', competency: 'testing', scenario: 'Quieres verificar que un evaluador rechaza expresiones malformadas.', question: '¿Qué aserción corresponde?', answer: '`expect(() => evaluate("10 / 0")).toThrow()` pasando siempre una función envolvente.' },
  { id: 'fc-19', category: 'Testing', competency: 'testing', scenario: '¿Cómo testeas que una lista de 50 alumnos no re-renderiza todos al editar uno?', question: '¿Qué herramienta mide renders en tests?', answer: 'Contar invocaciones de render del componente fila o usar `React.Profiler` tras `React.memo`.' },
  { id: 'fc-20', category: 'Testing', competency: 'testing', scenario: 'Diseñas la estrategia de testing para una aplicación EdTech compleja.', question: '¿Cuál es el orden ideal de pruebas en la pirámide frontend?', answer: 'Base amplia de tests unitarios puros en `domain/` (milisegundos) + integración de componentes con mocks de red + E2E críticos.' },
  { id: 'fc-21', category: 'Refactoring', competency: 'refactoring', scenario: 'Encuentras `Array.prototype.sort()` aplicado directamente sobre un prop.', question: '¿Cómo lo refactorizas de forma segura?', answer: '`[...items].sort(...)` o `toSorted()` para crear copia superficial antes de ordenar.' },
  { id: 'fc-22', category: 'Refactoring', competency: 'refactoring', scenario: 'Cuatro booleanos describen un diálogo/proceso paso a paso.', question: '¿Cuál es el primer paso del refactor?', answer: 'Introducir `useReducer` con una unión discriminada de estados cerrados y migrar los handlers a acciones tipadas.' },
  { id: 'fc-23', category: 'Refactoring', competency: 'refactoring', scenario: 'Una vista calcula un árbol complejo en cada tecla del input.', question: '¿Cuándo conviene usar `useMemo`?', answer: 'Cuando la operación supera varios milisegundos o produce objetos pasados a hijos `React.memo`, midiendo antes con Profiler.' },
  { id: 'fc-24', category: 'Refactoring', competency: 'refactoring', scenario: 'Las llamadas `analytics.track()` están dispersas en 12 botones.', question: '¿Cómo reduces acoplamiento sin perder trazabilidad?', answer: 'Centralizar un puerto `AnalyticsPort` en `hooks/` o capa de aplicación e inyectarlo para testear sin mocks globales.' },
  { id: 'fc-25', category: 'Refactoring', competency: 'refactoring', scenario: 'Componentes condicionales anidados superan complejidad ciclomática 8.', question: '¿Cómo simplificas el componente?', answer: 'Extrae mapa de estrategias por tipo (lookup table) o subcomponentes especializados con retornos tempranos (early return).' },
  { id: 'fc-26', category: 'Auditoría IA', competency: 'auditoriaIa', scenario: 'Un agente IA entregó código que pasa su único test de ejemplo `[2, 3, 5]`.', question: '¿Qué pruebas agregas inmediatamente en Code Review?', answer: 'Array vacío `[]`, 1 elemento, negativos/decimales, entrada congelada con `Object.freeze` y verificación de complejidad/AST.' },
  { id: 'fc-27', category: 'Auditoría IA', competency: 'auditoriaIa', scenario: 'La IA usó `as any` para resolver un error de unión discriminada.', question: '¿Cómo respondes en la revisión del PR?', answer: 'Rechazar cambio: exigir narrowing por propiedad discriminante o type guard para restaurar la garantía de tipos.' },
  { id: 'fc-28', category: 'Auditoría IA', competency: 'auditoriaIa', scenario: 'Tienes un presupuesto estricto de 900 tokens para pedir ayuda a un LLM.', question: '¿Qué archivos envías al prompt?', answer: '`types.ts` (contratos), el archivo de dominio afectado y el test que falla; excluye boilerplate CSS o layouts no relacionados.' },
  { id: 'fc-29', category: 'Auditoría IA', competency: 'auditoriaIa', scenario: 'El agente generó `useEffect` sin array de dependencias para "mantener actualizado el título".', question: '¿Cuál es el riesgo inmediato?', answer: 'Ejecución en cada render; si actualiza estado dentro del efecto provoca bucle infinito de renders hasta colgar la pestaña.' },
  { id: 'fc-30', category: 'Auditoría IA', competency: 'auditoriaIa', scenario: 'Un LLM genera una calculadora rápida usando eval() sobre input de alumno.', question: '¿Por qué los manipulativos matemáticos nunca deben fiarse de `eval()` sugerido en prompts?', answer: 'Permite ejecución arbitraria XSS, no controla precedencia personalizada ni protege frente a acceso al scope global.' },
];

export const CODE_SMELLS_20: CodeSmellItem[] = [
  { id: 'cs-01', title: 'Uso explícito de `any`', category: 'TypeScript', severity: 'Alta', symptom: 'Desactiva el compilador en toda la cadena de llamadas.', badCode: 'function parse(x: any) { return x.a.b; }', cleanFix: 'function parse(x: unknown): number { ... }', ruleDetectedByAst: 'no-explicit-any' },
  { id: 'cs-02', title: 'Supresión `@ts-ignore`', category: 'TypeScript', severity: 'Alta', symptom: 'Oculta errores reales de refactorizaciones futuras.', badCode: '// @ts-ignore\nsetValue(raw);', cleanFix: 'Validar tipo o estrechar con narrowing explícito.', ruleDetectedByAst: 'no-ts-ignore' },
  { id: 'cs-03', title: 'Import React en `domain/`', category: 'Architecture', severity: 'Alta', symptom: 'Ata la lógica matemática al framework UI.', badCode: "import { useState } from 'react'; // en domain/", cleanFix: 'Funciones puras TS en domain/ sin dependencias React.', ruleDetectedByAst: 'domain-layer-boundary' },
  { id: 'cs-04', title: 'Acceso DOM en `domain/`', category: 'Architecture', severity: 'Alta', symptom: 'Impide SSR, Web Workers y tests puros.', badCode: 'window.localStorage.getItem("k") // en domain/', cleanFix: 'Inyectar puerto StoragePort desde hooks/ o app.', ruleDetectedByAst: 'domain-dom-boundary' },
  { id: 'cs-05', title: 'God Component >130 líneas', category: 'Architecture', severity: 'Alta', symptom: 'Mezcla UI, fetch, filtros y formato en un solo archivo.', badCode: 'ClassroomGod.tsx (220 líneas)', cleanFix: 'Dividir en domain/ + hooks/ + subcomponentes <90 líneas.', ruleDetectedByAst: 'monolithic-component' },
  { id: 'cs-06', title: 'useEffect para estado derivado', category: 'React', severity: 'Alta', symptom: 'Provoca doble render innecesario y desincronización.', badCode: 'useEffect(() => setTotal(items.length), [items]);', cleanFix: 'const total = items.length;', ruleDetectedByAst: 'derived-state-useeffect' },
  { id: 'cs-07', title: 'Complejidad ciclomática >6 en vista', category: 'React', severity: 'Media', symptom: 'JSX ilegible lleno de ternarios e ifs anidados.', badCode: '{a ? (b ? (c ? ... : ...) : ...) : ...}', cleanFix: 'Mover lógica de decisión a domain/ y usar lookup tables.', ruleDetectedByAst: 'cyclomatic-complexity' },
  { id: 'cs-08', title: 'Dependencias cíclicas entre módulos', category: 'Architecture', severity: 'Alta', symptom: 'Valores `undefined` en inicialización ESM.', badCode: 'a.ts -> b.ts -> a.ts', cleanFix: 'Extraer contratos compartidos a types.ts unidireccional.', ruleDetectedByAst: 'cyclic-dependencies' },
  { id: 'cs-09', title: 'Boolean Soup en flujos async', category: 'TypeScript', severity: 'Alta', symptom: '`isLoading && isError` posibles a la vez.', badCode: '{ loading: true, error: "Fail", data: [...] }', cleanFix: 'Unión discriminada cerrada { status: ... }.' },
  { id: 'cs-10', title: 'Mutación in-place con `.sort()` / `.reverse()`', category: 'React', severity: 'Alta', symptom: 'Altera referencias originales y rompe React.memo.', badCode: 'props.items.sort(...)', cleanFix: '[...props.items].sort(...)' },
  { id: 'cs-11', title: 'Fetch en useEffect sin AbortController', category: 'Async', severity: 'Alta', symptom: 'Race condition al cambiar filtros rápido.', badCode: 'fetch(url).then(setData) sin cleanup', cleanFix: 'new AbortController() + controller.abort() en return.' },
  { id: 'cs-12', title: 'Stale closure en timers/callbacks', category: 'React', severity: 'Alta', symptom: 'setCount(count + 1) lee versión congelada.', badCode: 'setTimeout(() => setCount(count + 1), 50)', cleanFix: 'setTimeout(() => setCount(c => c + 1), 50)' },
  { id: 'cs-13', title: 'Índice de array como `key` en listas mutables', category: 'React', severity: 'Media', symptom: 'Estado de inputs intercambiable al reordenar.', badCode: '{items.map((x, idx) => <Row key={idx} />)}', cleanFix: 'Usar clave estable única (`key={x.id}`).' },
  { id: 'cs-14', title: 'JSON.parse(...) as Tipo sin validar', category: 'TypeScript', severity: 'Alta', symptom: 'Crash fatal en runtime si storage está corrupto.', badCode: 'JSON.parse(raw) as Session', cleanFix: 'try/catch + Type Guard sobre unknown.' },
  { id: 'cs-15', title: 'Uso de `eval()` en fórmulas matemáticas', category: 'Architecture', severity: 'Alta', symptom: 'Riesgo crítico XSS e inyección de código.', badCode: 'eval(userFormula)', cleanFix: 'Parser Shunting-Yard o AST whitelist.' },
  { id: 'cs-16', title: 'Coma flotante sin redondeo en dinero/décimas', category: 'TypeScript', severity: 'Media', symptom: '0.1 + 0.2 === 0.30000000000000004', badCode: 'a.num / a.den === b.num / b.den', cleanFix: 'Operar en enteros (producto cruzado / décimas).' },
  { id: 'cs-17', title: 'Cola offline sin clave idempotente', category: 'Async', severity: 'Alta', symptom: 'Respuestas duplicadas tras reintento 3G.', badCode: 'POST sin clientMutationId', cleanFix: 'Incluir UUID clientMutationId deduplicado.' },
  { id: 'cs-18', title: 'Inline callbacks creando props nuevas en 1000 filas', category: 'Performance', severity: 'Media', symptom: 'Anula React.memo en listas masivas.', badCode: '<Row onSelect={() => handle(item.id)} />', cleanFix: 'useCallback con id en Row o memo selector.' },
  { id: 'cs-19', title: 'Divs clickables sin rol ni teclado (A11y)', category: 'React', severity: 'Media', symptom: 'Inaccesible con Tab / lectores de pantalla.', badCode: '<div onClick={run}>Pulsar</div>', cleanFix: '<button type="button"> o role + onKeyDown.' },
  { id: 'cs-20', title: 'Over-fetching de contexto IA fuera de presupuesto', category: 'Architecture', severity: 'Media', symptom: 'Prompts lentos y alucinaciones por ruido.', badCode: 'Pegar 25 archivos CSS e iconos en el prompt', cleanFix: 'Solo types.ts + módulo dominio + suite fallida.' },
];

export const DECISION_TREES: DecisionTreeSpec[] = [
  {
    id: 'tree-state',
    title: 'Árbol 1: ¿Dónde debe vivir este estado?',
    subtitle: 'Decide en 15 segundos entre variable derivada, useState, useReducer o capa domain/.',
    rootId: 'n1',
    nodes: {
      n1: {
        id: 'n1',
        question: '¿Se puede calcular directamente a partir de props o de otro estado existente?',
        context: 'Ej.: total de alumnos filtrados, media de notas, si el botón undo está habilitado.',
        yesLabel: 'Sí, es calculable',
        noLabel: 'No, es fuente de verdad',
        yesRecommendation: 'Calcúlalo directo en render (`const total = ...`) o con `useMemo` si el coste es alto. NUNCA uses `useEffect` + `useState`.',
        noNextId: 'n2',
      },
      n2: {
        id: 'n2',
        question: '¿Tiene transiciones complejas, estados mutuamente excluyentes o historial undo/redo?',
        context: 'Ej.: idle -> compiling -> testing -> passed | timeout_error.',
        yesLabel: 'Sí, hay múltiples transiciones',
        noLabel: 'No, es un valor simple aislado',
        yesRecommendation: 'Modela una Unión Discriminada cerrada con función reductora pura en `domain/` + `useReducer` en `hooks/`.',
        noRecommendation: 'Usa `useState` local en el componente o custom hook más cercano donde se consuma.',
      },
    },
  },
  {
    id: 'tree-async',
    title: 'Árbol 2: Diagnóstico de Asincronía & Efectos',
    subtitle: 'Evita race conditions y fugas de memoria en peticiones y suscripciones.',
    rootId: 'a1',
    nodes: {
      a1: {
        id: 'a1',
        question: '¿El efecto depende de props/estado cambiante que dispara peticiones fetch o timers?',
        context: 'Ej.: selector de tema, búsqueda con debounce, cambio de filtro.',
        yesLabel: 'Sí, puede solaparse con cambios rápidos',
        noLabel: 'No, es suscripción única o evento de click',
        yesNextId: 'a2',
        noRecommendation: 'Si ocurre al pulsar un botón, ejecútalo directamente en el event handler (sin `useEffect`). Si es listener global, devuelve cleanup `removeEventListener`.',
      },
      a2: {
        id: 'a2',
        question: '¿Cancelas explícitamente la operación anterior al cambiar dependencias o desmontar?',
        context: 'Comprueba si hay `AbortController` o `clearTimeout` en el `return () => ...` del efecto.',
        yesLabel: 'Sí, paso signal y cleanup',
        noLabel: 'Todavía no',
        yesRecommendation: 'Excelente: verifica además ignorar `err.name === "AbortError"` para no contaminar el estado de error.',
        noRecommendation: 'RIESGO DE RACE CONDITION: Crea `const ctrl = new AbortController()`, pasa `{ signal: ctrl.signal }` a `fetch` y llama `ctrl.abort()` en el cleanup.',
      },
    },
  },
];

export const DEFAULT_GLOSSARY: GlossaryCustomTerm[] = [
  { id: 'gl-1', term: 'Discriminated Union', definition: 'Unión de tipos que comparten una propiedad literal discriminante (`status` o `kind`) permitiendo narrowing exhaustivo.', example: `type Result = { status: 'ok'; data: number } | { status: 'err'; msg: string };`, updatedAt: 1700000000000 },
  { id: 'gl-2', term: 'Stale Closure', definition: 'Función (timer o callback) que captura un valor antiguo de estado de un render pasado.', example: 'setTimeout(() => setCount(c => c + 1), 100);', updatedAt: 1700000000000 },
  { id: 'gl-3', term: 'Type Predicate', definition: 'Firma de retorno `val is Tipo` que informa al compilador TS del estrechamiento verificado en runtime.', example: 'function isNum(x: unknown): x is number { return typeof x === "number"; }', updatedAt: 1700000000000 },
  { id: 'gl-4', term: 'Idempotencia', definition: 'Propiedad por la que aplicar múltiples veces una mutación con el mismo `clientMutationId` produce exactamente el mismo resultado.', example: 'if (queue.some(q => q.id === incoming.id)) return queue;', updatedAt: 1700000000000 },
];

export const DIAGNOSTIC_QUIZ_10: DiagnosticQuizQuestion[] = [
  {
    id: 'dq-01',
    competency: 'tsEstricto',
    question: 'Recibes JSON sin validar desde `postMessage`. ¿Cuál es la frontera más segura en TypeScript?',
    options: [
      'Parsear como `any` y comprobar `.type` con `if`',
      'Usar `// @ts-ignore` sobre la línea de lectura',
      'Tipar como `unknown` y aplicar un type predicate (`val is Payload`)',
      'Castear con `as Payload` para evitar ruido en el build',
    ],
    correctIndex: 2,
    explanation: '`unknown` obliga a verificar la forma real en runtime antes de acceder a cualquier propiedad.',
  },
  {
    id: 'dq-02',
    competency: 'tsEstricto',
    question: 'Tu máquina de estados combina `isLoading`, `hasError` y `data`. ¿Cómo eliminas estados imposibles?',
    options: [
      'Modelando una Unión Discriminada cerrada por `status` + `assertNever`',
      'Añadiendo un booleano `isIdle` extra',
      'Reseteando los 3 booleanos dentro de un `useEffect`',
      'Usando `Partial<State>` para todas las claves',
    ],
    correctIndex: 0,
    explanation: 'Una unión discriminada hace imposible estar en `loading` y `passed` simultáneamente.',
  },
  {
    id: 'dq-03',
    competency: 'cleanArchitecture',
    question: '¿Qué import está estrictamente prohibido dentro de `domain/` según Clean Architecture frontend?',
    options: [
      'Helpers matemáticos puros entre módulos `domain/`',
      '`import type { Student } from "../types"`',
      'Unidades testeadas con `deepFreeze`',
      '`import { useState } from "react"`',
    ],
    correctIndex: 3,
    explanation: '`domain/` debe ser TypeScript puro independiente de React y del DOM para ejecutarse en Workers y Node.',
  },
  {
    id: 'dq-04',
    competency: 'cleanArchitecture',
    question: 'Tienes `items` en estado y quieres mostrar `totalItems`. ¿Dónde lo calculas?',
    options: [
      'En otro `useState` sincronizado con `useEffect`',
      'En un `setInterval` cada 100ms',
      'Directamente durante el render (`const totalItems = items.length`)',
      'En `localStorage` antes de renderizar',
    ],
    correctIndex: 2,
    explanation: 'El estado derivado trivial nunca debe duplicarse en `useState` ni sincronizarse en `useEffect`.',
  },
  {
    id: 'dq-05',
    competency: 'asincronia',
    question: 'Al cambiar rápido entre 2 filtros en un buscador, la respuesta lenta del filtro 1 sobrescribe al filtro 2. ¿Solución?',
    options: [
      'Usar `setTimeout(..., 50)` antes de cada `setState`',
      'Pasar `AbortController.signal` a `fetch` y llamar `controller.abort()` en el cleanup del efecto',
      'Guardar `isMounted.current = true` únicamente',
      'Desactivar los botones del usuario durante 2 segundos',
    ],
    correctIndex: 1,
    explanation: '`AbortController` cancela tanto la petición de red real como el procesamiento posterior al desmontar o cambiar deps.',
  },
  {
    id: 'dq-06',
    competency: 'asincronia',
    question: 'Un botón ejecuta dos veces `setScore(score + 5)` en un evento y solo suma 5. ¿Por qué?',
    options: [
      'Bug de React 19 en batching',
      'Falta `useCallback` en el componente',
      'Hay que envolver la suma en `useEffect`',
      'Stale closure sobre `score`; debe usar updater funcional `setScore(prev => prev + 5)`',
    ],
    correctIndex: 3,
    explanation: 'Ambos llamados leen el mismo `score` del render actual; el updater funcional lee siempre el último valor en cola.',
  },
  {
    id: 'dq-07',
    competency: 'testing',
    question: '¿Cómo demuestras en un test unitario que una función no muta props o arrays de entrada?',
    options: [
      'Congelando el fixture con `deepFreeze` (`Object.freeze` recursivo) en modo estricto',
      'Usando `console.log` antes y después',
      'Haciendo una copia con `JSON.stringify` dentro del test sin pasar el original',
      'Comprobando `result.length > 0`',
    ],
    correctIndex: 0,
    explanation: '`deepFreeze` provoca un `TypeError` inmediato ante cualquier mutación `.push`, `.sort` o reasignación in-place.',
  },
  {
    id: 'dq-08',
    competency: 'refactoring',
    question: 'Un evaluador matemático creado por un alumno permite `2+2` y también `window.alert(1)`. ¿Cómo refactorizas?',
    options: [
      'Bloqueando la palabra `"alert"` con regex sobre `eval()`',
      'Ejecutando `eval()` dentro de `try/catch`',
      'Reemplazando `eval()`/`new Function()` por un tokenizer + parser Shunting-Yard con whitelist estricta',
      'Limpiando comillas simples únicamente',
    ],
    correctIndex: 2,
    explanation: 'Las blacklists regex son triviales de eludir (`constructor.constructor(...)`). Solo un parser formal whitelist es seguro.',
  },
  {
    id: 'dq-09',
    competency: 'refactoring',
    question: 'Un tablero de 10.000 nodos geométricos tarda en hacer undo/redo si clona el array entero en cada paso. ¿Mejor diseño?',
    options: [
      'Clonar con `structuredClone` en cada pulsación',
      'Patrón Command con deltas inversibles (`execute`/`undo`) + mapa indexado O(1) por ID',
      'Guardar capturas base64 del DOM',
      'Bajar el límite a 100 nodos',
    ],
    correctIndex: 1,
    explanation: 'Guardar comandos `{ id, from, to }` y lookup indexado mantiene tiempo O(1) y memoria mínima.',
  },
  {
    id: 'dq-10',
    competency: 'auditoriaIa',
    question: 'Tienes límite de tokens para pedir ayuda a un agente IA sobre un bug de un módulo. ¿Qué envías?',
    options: [
      '`types.ts` + el módulo afectado + el test que reproduce el fallo',
      'Todos los CSS y archivos del proyecto completo',
      'Solo un resumen en prosa sin código',
      'Un `@ts-ignore` pidiendo que compile',
    ],
    correctIndex: 0,
    explanation: 'Aportar contratos (`types.ts`), módulo bajo revisión y test fallido maximiza precisión y evita alucinaciones.',
  },
];


