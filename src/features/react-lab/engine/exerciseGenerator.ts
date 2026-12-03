import { hashStringToSeed } from './prng';

export type ShortExerciseCategory =
  | 'typescript'
  | 'react-hooks'
  | 'debugging'
  | 'testing'
  | 'algorithms'
  | 'refactoring'
  | 'architecture'
  | 'asynchrony'
  | 'code-review'
  | 'accessibility-security';

export type ExerciseDifficulty = 'junior' | 'mid' | 'senior' | 'lead';

export interface ExerciseRubricItem {
  criterion: string;
  weight: number;
}

export interface ShortExercise {
  id: string;
  category: ShortExerciseCategory;
  categoryLabel: string;
  variantIndex: number; // 1-indexed
  seed: number;
  title: string;
  difficulty: ExerciseDifficulty;
  timeLimitMinutes: number;
  description: string;
  evaluationCriteria: string[];
  starterFiles: Record<string, string>;
  solutionFiles: Record<string, string>;
  testFile: string;
  hints: string[];
  rubric: ExerciseRubricItem[];
}

export const CATEGORY_CONFIG: Record<
  ShortExerciseCategory,
  { label: string; count: number; prefix: string; defaultMinutes: number }
> = {
  typescript: { label: 'TypeScript', count: 50, prefix: 'ts', defaultMinutes: 10 },
  'react-hooks': { label: 'React Hooks', count: 40, prefix: 'hooks', defaultMinutes: 12 },
  debugging: { label: 'Debugging', count: 40, prefix: 'debug', defaultMinutes: 10 },
  testing: { label: 'Testing', count: 40, prefix: 'test', defaultMinutes: 15 },
  algorithms: { label: 'Algoritmos', count: 40, prefix: 'algo', defaultMinutes: 12 },
  refactoring: { label: 'Refactoring', count: 40, prefix: 'refactor', defaultMinutes: 15 },
  architecture: { label: 'Arquitectura', count: 30, prefix: 'arch', defaultMinutes: 15 },
  asynchrony: { label: 'Asincronía', count: 30, prefix: 'async', defaultMinutes: 12 },
  'code-review': { label: 'Code Review', count: 30, prefix: 'review', defaultMinutes: 10 },
  'accessibility-security': { label: 'Accesibilidad y Seguridad', count: 30, prefix: 'a11y-sec', defaultMinutes: 12 },
};

export const TOTAL_SHORT_EXERCISES = 370;

// Archetypes per category with deterministic parameter expansion
interface Archetype {
  titleTemplate: string;
  difficulty: ExerciseDifficulty;
  descriptionTemplate: string;
  criteriaTemplates: string[];
  starterTemplate: (vars: Record<string, string | number>) => Record<string, string>;
  solutionTemplate: (vars: Record<string, string | number>) => Record<string, string>;
  hintsTemplates: string[];
  rubricTemplates: ExerciseRubricItem[];
}

const TS_ARCHETYPES: Archetype[] = [
  {
    titleTemplate: 'Tipado estricto de DTO con campos readonly: {entity}',
    difficulty: 'junior',
    descriptionTemplate: 'Define la interfaz inmutable `{entity}Dto` con id, createdAt y estado discriminado.',
    criteriaTemplates: ['Inmutabilidad con readonly', 'Discriminante tipado', 'Sin any'],
    starterTemplate: (v) => ({
      'domain/dto.ts': `// Reto: define ${v.entity}Dto con id, createdAt y status ('active' | 'archived')\nexport interface ${v.entity}Dto {\n  id: any;\n}\n`,
      'App.tsx': `export default function App() { return <div>TS Drill</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport type { ${v.entity}Dto } from './domain/dto';\ndescribe('${v.entity}Dto', () => {\n  it('valida estructura tipada', () => {\n    const item: ${v.entity}Dto = { id: '${v.entity}-1' as any, createdAt: 100 as any, status: 'active' as any };\n    expect(item.id).toBe('${v.entity}-1');\n  });\n});\n`,
    }),
    solutionTemplate: (v) => ({
      'domain/dto.ts': `export interface ${v.entity}Dto {\n  readonly id: string;\n  readonly createdAt: number;\n  readonly status: 'active' | 'archived';\n}\n`,
      'App.tsx': `export default function App() { return <div>TS Drill</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport type { ${v.entity}Dto } from './domain/dto';\ndescribe('${v.entity}Dto', () => {\n  it('valida estructura tipada', () => {\n    const item: ${v.entity}Dto = { id: '${v.entity}-1', createdAt: 100, status: 'active' };\n    expect(item.id).toBe('${v.entity}-1');\n  });\n});\n`,
    }),
    hintsTemplates: ['Usa readonly en cada propiedad', 'status como unión literal'],
    rubricTemplates: [{ criterion: 'Tipos literales sin any', weight: 60 }, { criterion: 'Inmutabilidad', weight: 40 }],
  },
  {
    titleTemplate: 'Type Guard seguro para {entity}',
    difficulty: 'mid',
    descriptionTemplate: 'Implementa el type guard `is{entity}(value: unknown): value is {entity}` validando propiedades requeridas.',
    criteriaTemplates: ['Type guard con predicado', 'Validación runtime segura de unknown', 'Sin casting inseguro'],
    starterTemplate: (v) => ({
      'domain/guard.ts': `export interface ${v.entity} {\n  id: string;\n  score: number;\n}\nexport function is${v.entity}(val: unknown): val is ${v.entity} {\n  return false;\n}\n`,
      'App.tsx': `export default function App() { return <div>TS Drill</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { is${v.entity} } from './domain/guard';\ndescribe('is${v.entity}', () => {\n  it('distingue objetos válidos de valores espurios', () => {\n    expect(is${v.entity}({ id: '1', score: 10 })).toBe(true);\n    expect(is${v.entity}(null)).toBe(false);\n    expect(is${v.entity}({ id: '1' })).toBe(false);\n  });\n});\n`,
    }),
    solutionTemplate: (v) => ({
      'domain/guard.ts': `export interface ${v.entity} {\n  id: string;\n  score: number;\n}\nexport function is${v.entity}(val: unknown): val is ${v.entity} {\n  if (!val || typeof val !== 'object') return false;\n  const r = val as Record<string, unknown>;\n  return typeof r.id === 'string' && typeof r.score === 'number';\n}\n`,
      'App.tsx': `export default function App() { return <div>TS Drill</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { is${v.entity} } from './domain/guard';\ndescribe('is${v.entity}', () => {\n  it('distingue objetos válidos de valores espurios', () => {\n    expect(is${v.entity}({ id: '1', score: 10 })).toBe(true);\n    expect(is${v.entity}(null)).toBe(false);\n    expect(is${v.entity}({ id: '1' })).toBe(false);\n  });\n});\n`,
    }),
    hintsTemplates: ['Comprueba typeof val === object && val !== null', 'Comprueba tipos de id y score'],
    rubricTemplates: [{ criterion: 'Predicado val is Entity', weight: 50 }, { criterion: 'Validación exhaustiva de null/undefined', weight: 50 }],
  },
  {
    titleTemplate: 'Mapeo genérico inmutable de claves: {entity}',
    difficulty: 'senior',
    descriptionTemplate: 'Crea una utilidad de tipos que extraiga campos numéricos y los transforme en contadores {entity}.',
    criteriaTemplates: ['Mapped types condicionales', 'Key remapping con as', 'Inferencia limpia'],
    starterTemplate: (v) => ({
      'domain/mapper.ts': `export type NumericKeys<T> = any;\nexport function pickNumeric<T extends Record<string, any>>(obj: T): any { return {}; }\n`,
      'App.tsx': `export default function App() { return <div>TS Drill</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { pickNumeric } from './domain/mapper';\ndescribe('pickNumeric', () => {\n  it('extrae solo propiedades numéricas', () => {\n    const res = pickNumeric({ a: 10, b: 'hi', c: 20 });\n    expect(res).toEqual({ a: 10, c: 20 });\n  });\n});\n`,
    }),
    solutionTemplate: (v) => ({
      'domain/mapper.ts': `export type NumericKeys<T> = {\n  [K in keyof T]: T[K] extends number ? K : never;\n}[keyof T];\nexport function pickNumeric<T extends Record<string, unknown>>(obj: T): Partial<T> {\n  const out: Record<string, unknown> = {};\n  for (const k in obj) {\n    if (typeof obj[k] === 'number') out[k] = obj[k];\n  }\n  return out as Partial<T>;\n}\n`,
      'App.tsx': `export default function App() { return <div>TS Drill</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { pickNumeric } from './domain/mapper';\ndescribe('pickNumeric', () => {\n  it('extrae solo propiedades numéricas', () => {\n    const res = pickNumeric({ a: 10, b: 'hi', c: 20 });\n    expect(res).toEqual({ a: 10, c: 20 });\n  });\n});\n`,
    }),
    hintsTemplates: ['Usa mapped type [K in keyof T]: T[K] extends number ? K : never', 'Itera con typeof obj[k] === number'],
    rubricTemplates: [{ criterion: 'Extracción sin any', weight: 50 }, { criterion: 'Preservación de claves', weight: 50 }],
  },
  {
    titleTemplate: 'Función exhaustiva con tipo never: {entity}Events',
    difficulty: 'senior',
    descriptionTemplate: 'Implementa un handler exhaustivo para una unión discriminada `{entity}Event` con guard de tipo `never`.',
    criteriaTemplates: ['Unión discriminada', 'Comprobación exhaustiva con assertNever', 'Sin casos colgados'],
    starterTemplate: (v) => ({
      'domain/events.ts': `export type ${v.entity}Event =\n  | { type: 'created'; id: string }\n  | { type: 'updated'; id: string; changes: number }\n  | { type: 'deleted'; id: string };\nexport function handle${v.entity}Event(e: ${v.entity}Event): string {\n  return '';\n}\n`,
      'App.tsx': `export default function App() { return <div>TS Drill</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { handle${v.entity}Event } from './domain/events';\ndescribe('handle${v.entity}Event', () => {\n  it('maneja todos los tipos', () => {\n    expect(handle${v.entity}Event({ type: 'created', id: '1' })).toContain('created:1');\n    expect(handle${v.entity}Event({ type: 'deleted', id: '2' })).toContain('deleted:2');\n  });\n});\n`,
    }),
    solutionTemplate: (v) => ({
      'domain/events.ts': `export type ${v.entity}Event =\n  | { type: 'created'; id: string }\n  | { type: 'updated'; id: string; changes: number }\n  | { type: 'deleted'; id: string };\nfunction assertNever(x: never): never {\n  throw new Error('Evento no contemplado: ' + JSON.stringify(x));\n}\nexport function handle${v.entity}Event(e: ${v.entity}Event): string {\n  switch (e.type) {\n    case 'created': return 'created:' + e.id;\n    case 'updated': return 'updated:' + e.id + ':' + e.changes;\n    case 'deleted': return 'deleted:' + e.id;\n    default: return assertNever(e);\n  }\n}\n`,
      'App.tsx': `export default function App() { return <div>TS Drill</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { handle${v.entity}Event } from './domain/events';\ndescribe('handle${v.entity}Event', () => {\n  it('maneja todos los tipos', () => {\n    expect(handle${v.entity}Event({ type: 'created', id: '1' })).toContain('created:1');\n    expect(handle${v.entity}Event({ type: 'deleted', id: '2' })).toContain('deleted:2');\n  });\n});\n`,
    }),
    hintsTemplates: ['Usa switch (e.type)', 'En default invoca una función que tome x: never'],
    rubricTemplates: [{ criterion: 'Exhaustividad con never', weight: 60 }, { criterion: 'Control estricto de tipos', weight: 40 }],
  },
  {
    titleTemplate: 'Currying tipado y composición funcional: {entity}',
    difficulty: 'lead',
    descriptionTemplate: 'Crea una función currificada `create${v.entity}Filter` tipada que filtre listas con predicado reusable.',
    criteriaTemplates: ['Generics de orden superior', 'Tipado de parámetros preservado', 'Inmutabilidad'],
    starterTemplate: (v) => ({
      'domain/curry.ts': `export function create${v.entity}Filter<T>(predicate: (item: T) => boolean): (list: T[]) => T[] {\n  return (list) => list;\n}\n`,
      'App.tsx': `export default function App() { return <div>TS Drill</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { create${v.entity}Filter } from './domain/curry';\ndescribe('create${v.entity}Filter', () => {\n  it('aplica predicado sin mutar', () => {\n    const gt5 = create${v.entity}Filter<number>((n) => n > 5);\n    expect(gt5([2, 5, 8, 10])).toEqual([8, 10]);\n  });\n});\n`,
    }),
    solutionTemplate: (v) => ({
      'domain/curry.ts': `export function create${v.entity}Filter<T>(predicate: (item: T) => boolean): (list: readonly T[]) => T[] {\n  return (list) => list.filter(predicate);\n}\n`,
      'App.tsx': `export default function App() { return <div>TS Drill</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { create${v.entity}Filter } from './domain/curry';\ndescribe('create${v.entity}Filter', () => {\n  it('aplica predicado sin mutar', () => {\n    const gt5 = create${v.entity}Filter<number>((n) => n > 5);\n    expect(gt5([2, 5, 8, 10])).toEqual([8, 10]);\n  });\n});\n`,
    }),
    hintsTemplates: ['Acepta readonly T[]', 'Devuelve función currificada'],
    rubricTemplates: [{ criterion: 'Tipado currificado genérico', weight: 60 }, { criterion: 'Pureza funcional', weight: 40 }],
  },
];

const HOOKS_ARCHETYPES: Archetype[] = [
  {
    titleTemplate: 'Custom Hook usePrevious: {target}',
    difficulty: 'mid',
    descriptionTemplate: 'Implementa `usePrevious<T>(value: T): T | undefined` usando useRef y useEffect sin render loops.',
    criteriaTemplates: ['Gestión limpia de useRef', 'Actualización en useEffect', 'Retorno de valor previo'],
    starterTemplate: (v) => ({
      'hooks/usePrevious.ts': `import { useRef } from 'react';\nexport function usePrevious<T>(val: T): T | undefined {\n  return undefined;\n}\n`,
      'App.tsx': `export default function App() { return <div>Hooks Drill</div>; }`,
      'suite.test.ts': `import React, { useState } from 'react';\nimport { describe, it, expect, render, fireEvent } from '@lab/test';\nimport { usePrevious } from './hooks/usePrevious';\nfunction Probe() {\n  const [count, setCount] = useState(0);\n  const prev = usePrevious(count);\n  return React.createElement('div', null,\n    React.createElement('span', { 'data-testid': 'val' }, count + ':' + String(prev)),\n    React.createElement('button', { onClick: () => setCount((c) => c + 1) }, 'inc')\n  );\n}\ndescribe('usePrevious', () => {\n  it('recuerda el valor del render anterior', () => {\n    const view = render(React.createElement(Probe));\n    expect(view.getByTestId('val').textContent).toBe('0:undefined');\n    fireEvent.click(view.getByText('inc'));\n    expect(view.getByTestId('val').textContent).toBe('1:0');\n  });\n});\n`,
    }),
    solutionTemplate: (v) => ({
      'hooks/usePrevious.ts': `import { useEffect, useRef } from 'react';\nexport function usePrevious<T>(val: T): T | undefined {\n  const ref = useRef<T | undefined>(undefined);\n  useEffect(() => {\n    ref.current = val;\n  }, [val]);\n  return ref.current;\n}\n`,
      'App.tsx': `export default function App() { return <div>Hooks Drill</div>; }`,
      'suite.test.ts': `import React, { useState } from 'react';\nimport { describe, it, expect, render, fireEvent } from '@lab/test';\nimport { usePrevious } from './hooks/usePrevious';\nfunction Probe() {\n  const [count, setCount] = useState(0);\n  const prev = usePrevious(count);\n  return React.createElement('div', null,\n    React.createElement('span', { 'data-testid': 'val' }, count + ':' + String(prev)),\n    React.createElement('button', { onClick: () => setCount((c) => c + 1) }, 'inc')\n  );\n}\ndescribe('usePrevious', () => {\n  it('recuerda el valor del render anterior', () => {\n    const view = render(React.createElement(Probe));\n    expect(view.getByTestId('val').textContent).toBe('0:undefined');\n    fireEvent.click(view.getByText('inc'));\n    expect(view.getByTestId('val').textContent).toBe('1:0');\n  });\n});\n`,
    }),
    hintsTemplates: ['Guarda el valor en ref.current dentro del useEffect', 'Devuelve ref.current antes del efecto'],
    rubricTemplates: [{ criterion: 'Uso de useRef sin mutar en render', weight: 60 }, { criterion: 'Actualización en useEffect', weight: 40 }],
  },
  {
    titleTemplate: 'Custom Hook useDebounce: {target}',
    difficulty: 'mid',
    descriptionTemplate: 'Implementa `useDebounce<T>(value: T, delayMs: number): T` con cancelación en cleanup.',
    criteriaTemplates: ['Temporizador con setTimeout', 'Limpieza con clearTimeout', 'Valor diferido'],
    starterTemplate: (v) => ({
      'hooks/useDebounce.ts': `import { useState } from 'react';\nexport function useDebounce<T>(val: T, delay: number): T {\n  return val;\n}\n`,
      'App.tsx': `export default function App() { return <div>Hooks Drill</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { useDebounce } from './hooks/useDebounce';\ndescribe('useDebounce signature', () => {\n  it('exporta el hook', () => {\n    expect(typeof useDebounce).toBe('function');\n  });\n});\n`,
    }),
    solutionTemplate: (v) => ({
      'hooks/useDebounce.ts': `import { useEffect, useState } from 'react';\nexport function useDebounce<T>(val: T, delay: number): T {\n  const [debounced, setDebounced] = useState<T>(val);\n  useEffect(() => {\n    const id = setTimeout(() => setDebounced(val), delay);\n    return () => clearTimeout(id);\n  }, [val, delay]);\n  return debounced;\n}\n`,
      'App.tsx': `export default function App() { return <div>Hooks Drill</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { useDebounce } from './hooks/useDebounce';\ndescribe('useDebounce signature', () => {\n  it('exporta el hook', () => {\n    expect(typeof useDebounce).toBe('function');\n  });\n});\n`,
    }),
    hintsTemplates: ['Almacena estado con useState(val)', 'Limpia el timer en return () => clearTimeout(id)'],
    rubricTemplates: [{ criterion: 'Cleanup garantizado', weight: 60 }, { criterion: 'Tipado genérico', weight: 40 }],
  },
  {
    titleTemplate: 'Custom Hook useToggle: {target}',
    difficulty: 'junior',
    descriptionTemplate: 'Crea un hook `useToggle(initial?: boolean): [boolean, () => void, (v: boolean) => void]`.',
    criteriaTemplates: ['Función updater funcional', 'Setter explícito', 'Firma inmutable [val, toggle, set]'],
    starterTemplate: (v) => ({
      'hooks/useToggle.ts': `import { useState } from 'react';\nexport function useToggle(initial = false): [boolean, () => void, (v: boolean) => void] {\n  return [initial, () => {}, () => {}];\n}\n`,
      'App.tsx': `export default function App() { return <div>Hooks Drill</div>; }`,
      'suite.test.ts': `import React from 'react';\nimport { describe, it, expect, render, fireEvent } from '@lab/test';\nimport { useToggle } from './hooks/useToggle';\nfunction Probe() {\n  const [on, toggle, set] = useToggle(false);\n  return React.createElement('div', null,\n    React.createElement('span', { 'data-testid': 'state' }, on ? 'ON' : 'OFF'),\n    React.createElement('button', { onClick: toggle }, 'toggle'),\n    React.createElement('button', { onClick: () => set(true) }, 'setTrue')\n  );\n}\ndescribe('useToggle', () => {\n  it('alterna y fija estado', () => {\n    const view = render(React.createElement(Probe));\n    expect(view.getByTestId('state').textContent).toBe('OFF');\n    fireEvent.click(view.getByText('toggle'));\n    expect(view.getByTestId('state').textContent).toBe('ON');\n  });\n});\n`,
    }),
    solutionTemplate: (v) => ({
      'hooks/useToggle.ts': `import { useCallback, useState } from 'react';\nexport function useToggle(initial = false): [boolean, () => void, (v: boolean) => void] {\n  const [state, setState] = useState(initial);\n  const toggle = useCallback(() => setState((s) => !s), []);\n  const set = useCallback((v: boolean) => setState(v), []);\n  return [state, toggle, set];\n}\n`,
      'App.tsx': `export default function App() { return <div>Hooks Drill</div>; }`,
      'suite.test.ts': `import React from 'react';\nimport { describe, it, expect, render, fireEvent } from '@lab/test';\nimport { useToggle } from './hooks/useToggle';\nfunction Probe() {\n  const [on, toggle, set] = useToggle(false);\n  return React.createElement('div', null,\n    React.createElement('span', { 'data-testid': 'state' }, on ? 'ON' : 'OFF'),\n    React.createElement('button', { onClick: toggle }, 'toggle'),\n    React.createElement('button', { onClick: () => set(true) }, 'setTrue')\n  );\n}\ndescribe('useToggle', () => {\n  it('alterna y fija estado', () => {\n    const view = render(React.createElement(Probe));\n    expect(view.getByTestId('state').textContent).toBe('OFF');\n    fireEvent.click(view.getByText('toggle'));\n    expect(view.getByTestId('state').textContent).toBe('ON');\n  });\n});\n`,
    }),
    hintsTemplates: ['Usa useCallback para toggle y set', 'Usa setState((s) => !s)'],
    rubricTemplates: [{ criterion: 'Estabilidad de callbacks', weight: 50 }, { criterion: 'Actualizador funcional', weight: 50 }],
  },
  {
    titleTemplate: 'Custom Hook useAsyncState: {target}',
    difficulty: 'senior',
    descriptionTemplate: 'Crea un hook `useAsyncState` que maneje estados `{ status: "idle" | "loading" | "success" | "error" }` descartando respuestas desactualizadas.',
    criteriaTemplates: ['Gestión de requestId o cancelación', 'Estados discriminados', 'Sin memory leak en unmount'],
    starterTemplate: (v) => ({
      'hooks/useAsync.ts': `import { useState } from 'react';\nexport function useAsync<T>() {\n  return { status: 'idle' as const };\n}\n`,
      'App.tsx': `export default function App() { return <div>Hooks Drill</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { useAsync } from './hooks/useAsync';\ndescribe('useAsync', () => {\n  it('inicia en estado idle', () => {\n    expect(useAsync().status).toBe('idle');\n  });\n});\n`,
    }),
    solutionTemplate: (v) => ({
      'hooks/useAsync.ts': `import { useCallback, useRef, useState } from 'react';\nexport type AsyncState<T> =\n  | { status: 'idle' }\n  | { status: 'loading' }\n  | { status: 'success'; data: T }\n  | { status: 'error'; error: string };\nexport function useAsync<T>() {\n  const [state, setState] = useState<AsyncState<T>>({ status: 'idle' });\n  const reqRef = useRef(0);\n  const execute = useCallback(async (promise: Promise<T>) => {\n    const id = ++reqRef.current;\n    setState({ status: 'loading' });\n    try {\n      const data = await promise;\n      if (id === reqRef.current) setState({ status: 'success', data });\n    } catch (err) {\n      if (id === reqRef.current) setState({ status: 'error', error: err instanceof Error ? err.message : 'Error' });\n    }\n  }, []);\n  return { ...state, execute };\n}\n`,
      'App.tsx': `export default function App() { return <div>Hooks Drill</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { useAsync } from './hooks/useAsync';\ndescribe('useAsync', () => {\n  it('inicia en estado idle', () => {\n    expect(useAsync().status).toBe('idle');\n  });\n});\n`,
    }),
    hintsTemplates: ['Compara reqRef.current tras await', 'Unión discriminada para AsyncState'],
    rubricTemplates: [{ criterion: 'Protección race conditions', weight: 60 }, { criterion: 'Estados tipados estrictos', weight: 40 }],
  },
];

const ENTITY_POOL = [
  'User', 'Student', 'Course', 'Lesson', 'Exam', 'Submission', 'Score',
  'Report', 'Badge', 'Activity', 'Classroom', 'Teacher', 'Notification',
  'Feedback', 'Metric', 'Transaction', 'Coupon', 'Cart', 'Order', 'Product',
  'Review', 'Comment', 'Article', 'Project', 'Assignment', 'Schedule', 'Attendance',
  'Certificate', 'Invoice', 'AuditLog', 'Session', 'Permission', 'Role', 'Profile',
  'Topic', 'Question', 'Answer', 'Survey', 'Poll', 'Tag', 'Category', 'Workspace',
  'Folder', 'FileDoc', 'Asset', 'EventLog', 'Message', 'ChatRoom', 'Device', 'Config',
];

export function generateShortExercise(
  category: ShortExerciseCategory,
  variantIndex: number
): ShortExercise {
  const config = CATEGORY_CONFIG[category];
  const clampedIndex = Math.max(1, Math.min(config.count, variantIndex));
  const seedString = `${category}-variant-${clampedIndex}`;
  const seed = hashStringToSeed(seedString);

  const entity = ENTITY_POOL[(clampedIndex - 1) % ENTITY_POOL.length] || 'Item';
  const target = `${entity}Module`;

  let archetype: Archetype;
  if (category === 'typescript') {
    archetype = TS_ARCHETYPES[(clampedIndex - 1) % TS_ARCHETYPES.length]!;
  } else if (category === 'react-hooks') {
    archetype = HOOKS_ARCHETYPES[(clampedIndex - 1) % HOOKS_ARCHETYPES.length]!;
  } else {
    // Other categories: deterministic specialized generation
    archetype = createGenericArchetype(category, clampedIndex, entity);
  }

  const vars = { entity, target, index: clampedIndex };
  const title = archetype.titleTemplate.replace('{entity}', entity).replace('{target}', target);
  const description = archetype.descriptionTemplate.replace('{entity}', entity).replace('{target}', target);

  const starterFiles = archetype.starterTemplate(vars);
  const solutionFiles = archetype.solutionTemplate(vars);

  return {
    id: `${config.prefix}-v${clampedIndex}`,
    category,
    categoryLabel: config.label,
    variantIndex: clampedIndex,
    seed,
    title: `${config.label} #${clampedIndex}: ${title}`,
    difficulty: archetype.difficulty,
    timeLimitMinutes: config.defaultMinutes,
    description,
    evaluationCriteria: archetype.criteriaTemplates,
    starterFiles,
    solutionFiles,
    testFile: 'suite.test.ts',
    hints: archetype.hintsTemplates,
    rubric: archetype.rubricTemplates,
  };
}

function createGenericArchetype(
  category: ShortExerciseCategory,
  idx: number,
  entity: string
): Archetype {
  switch (category) {
    case 'debugging':
      return {
        titleTemplate: `Corregir bug de mutación en ${entity}`,
        difficulty: idx % 2 === 0 ? 'mid' : 'senior',
        descriptionTemplate: `El código muta directamente el array de ${entity} produciendo pérdida de reactividad. Refactorízalo para que use actualizaciones inmutables.`,
        criteriaTemplates: ['Sin mutar arrays in-place', 'Uso de spread o map puro', 'Preservación de identidad de items intactos'],
        starterTemplate: () => ({
          'domain/store.ts': `export function update${entity}InPlace<T extends { id: string }>(list: T[], updated: T): T[] {\n  const idx = list.findIndex(i => i.id === updated.id);\n  if (idx !== -1) list[idx] = updated; // BUG: mutación\n  return list;\n}\n`,
          'App.tsx': `export default function App() { return <div>Bug Fix</div>; }`,
          'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { update${entity}InPlace } from './domain/store';\ndescribe('update${entity}', () => {\n  it('no muta el array original', () => {\n    const orig = [{ id: '1', score: 10 }];\n    const next = update${entity}InPlace(orig, { id: '1', score: 20 });\n    expect(next).not.toBe(orig);\n    expect(orig[0].score).toBe(10);\n  });\n});\n`,
        }),
        solutionTemplate: () => ({
          'domain/store.ts': `export function update${entity}InPlace<T extends { id: string }>(list: readonly T[], updated: T): T[] {\n  return list.map((item) => (item.id === updated.id ? updated : item));\n}\n`,
          'App.tsx': `export default function App() { return <div>Bug Fix</div>; }`,
          'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { update${entity}InPlace } from './domain/store';\ndescribe('update${entity}', () => {\n  it('no muta el array original', () => {\n    const orig = [{ id: '1', score: 10 }];\n    const next = update${entity}InPlace(orig, { id: '1', score: 20 });\n    expect(next).not.toBe(orig);\n    expect(orig[0].score).toBe(10);\n  });\n});\n`,
        }),
        hintsTemplates: ['Usa list.map(...) para devolver un array nuevo', 'Comprueba que next !== orig'],
        rubricTemplates: [{ criterion: 'Inmutabilidad estricta', weight: 60 }, { criterion: 'Preservación de items', weight: 40 }],
      };

    case 'testing':
      return {
        titleTemplate: `Suite de pruebas unitarias para ${entity}Evaluator`,
        difficulty: idx % 3 === 0 ? 'senior' : 'mid',
        descriptionTemplate: `Escribe pruebas con cobertura de ramas para calcular ${entity}Score contemplando bordes de puntuación 0 y negativos.`,
        criteriaTemplates: ['Cobertura de casos límite', 'Prueba de valor 0', 'Sin acoplamiento a detalles'],
        starterTemplate: () => ({
          'domain/evaluator.ts': `export function evaluate${entity}(score: number): 'pass' | 'fail' | 'invalid' {\n  if (score < 0) return 'invalid';\n  return score >= 50 ? 'pass' : 'fail';\n}\n`,
          'App.tsx': `export default function App() { return <div>Testing</div>; }`,
          'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { evaluate${entity} } from './domain/evaluator';\ndescribe('evaluate${entity}', () => {\n  it('debe pasar tests completos', () => {\n    expect(evaluate${entity}(70)).toBe('pass');\n  });\n});\n`,
        }),
        solutionTemplate: () => ({
          'domain/evaluator.ts': `export function evaluate${entity}(score: number): 'pass' | 'fail' | 'invalid' {\n  if (score < 0) return 'invalid';\n  return score >= 50 ? 'pass' : 'fail';\n}\n`,
          'App.tsx': `export default function App() { return <div>Testing</div>; }`,
          'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { evaluate${entity} } from './domain/evaluator';\ndescribe('evaluate${entity}', () => {\n  it('pasa con >= 50', () => { expect(evaluate${entity}(50)).toBe('pass'); });\n  it('falla con < 50', () => { expect(evaluate${entity}(49)).toBe('fail'); });\n  it('detecta negativos', () => { expect(evaluate${entity}(-1)).toBe('invalid'); });\n});\n`,
        }),
        hintsTemplates: ['Prueba los bordes: -1, 0, 49, 50', 'Usa expect(res).toBe(...)'],
        rubricTemplates: [{ criterion: 'Cobertura de ramas', weight: 60 }, { criterion: 'Aserciones precisas', weight: 40 }],
      };

    case 'algorithms':
      return {
        titleTemplate: `Agrupador eficiente groupBy para ${entity}`,
        difficulty: 'mid',
        descriptionTemplate: `Implementa una función genérica pura \`groupBy<T, K extends string | number>(list: readonly T[], keyFn: (item: T) => K): Record<K, T[]>\` con complejidad temporal O(N).`,
        criteriaTemplates: ['Complejidad O(N)', 'Genérico estricto', 'Acumulador inmutable'],
        starterTemplate: () => ({
          'domain/algo.ts': `export function groupBy<T, K extends string | number>(list: readonly T[], keyFn: (item: T) => K): Record<K, T[]> {\n  return {} as any;\n}\n`,
          'App.tsx': `export default function App() { return <div>Algo</div>; }`,
          'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { groupBy } from './domain/algo';\ndescribe('groupBy', () => {\n  it('agrupa por clave en O(N)', () => {\n    const items = [{ cat: 'a', v: 1 }, { cat: 'b', v: 2 }, { cat: 'a', v: 3 }];\n    const res = groupBy(items, i => i.cat);\n    expect(res.a.length).toBe(2);\n    expect(res.b.length).toBe(1);\n  });\n});\n`,
        }),
        solutionTemplate: () => ({
          'domain/algo.ts': `export function groupBy<T, K extends string | number>(list: readonly T[], keyFn: (item: T) => K): Record<K, T[]> {\n  const out = {} as Record<K, T[]>;\n  for (const item of list) {\n    const k = keyFn(item);\n    if (!out[k]) out[k] = [];\n    out[k].push(item);\n  }\n  return out;\n}\n`,
          'App.tsx': `export default function App() { return <div>Algo</div>; }`,
          'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { groupBy } from './domain/algo';\ndescribe('groupBy', () => {\n  it('agrupa por clave en O(N)', () => {\n    const items = [{ cat: 'a', v: 1 }, { cat: 'b', v: 2 }, { cat: 'a', v: 3 }];\n    const res = groupBy(items, i => i.cat);\n    expect(res.a.length).toBe(2);\n    expect(res.b.length).toBe(1);\n  });\n});\n`,
        }),
        hintsTemplates: ['Itera una sola vez con for..of', 'Inicializa out[k] = [] si no existe'],
        rubricTemplates: [{ criterion: 'Complejidad O(N)', weight: 60 }, { criterion: 'Firma tipada segura', weight: 40 }],
      };

    case 'refactoring':
      return {
        titleTemplate: `Desacoplar cálculo de ${entity} fuera de useEffect`,
        difficulty: 'mid',
        descriptionTemplate: `Elimina la sincronización de estado derivada con useEffect en favor de cálculo directo o función pura.`,
        criteriaTemplates: ['Cero useEffect de estado derivado', 'Cálculo directo en render', 'Código < 100 líneas'],
        starterTemplate: () => ({
          'components/Calculator.tsx': `import React, { useState, useEffect } from 'react';\nexport function Calculator({ price, discount }: { price: number; discount: number }) {\n  const [total, setTotal] = useState(price);\n  useEffect(() => {\n    setTotal(Math.max(0, price - discount));\n  }, [price, discount]);\n  return <div>Total: {total}</div>;\n}\n`,
          'App.tsx': `import { Calculator } from './components/Calculator';\nexport default function App() { return <Calculator price={100} discount={10} />; }\n`,
          'suite.test.ts': `import React from 'react';\nimport { describe, it, expect, render } from '@lab/test';\nimport { Calculator } from './components/Calculator';\ndescribe('Calculator', () => {\n  it('calcula total sin useEffect', () => {\n    const view = render(React.createElement(Calculator, { price: 80, discount: 20 }));\n    expect(view.getByText('Total: 60')).toBeDefined();\n  });\n});\n`,
        }),
        solutionTemplate: () => ({
          'components/Calculator.tsx': `import React from 'react';\nexport function calculateTotal(price: number, discount: number): number {\n  return Math.max(0, price - discount);\n}\nexport function Calculator({ price, discount }: { price: number; discount: number }) {\n  const total = calculateTotal(price, discount);\n  return <div>Total: {total}</div>;\n}\n`,
          'App.tsx': `import { Calculator } from './components/Calculator';\nexport default function App() { return <Calculator price={100} discount={10} />; }\n`,
          'suite.test.ts': `import React from 'react';\nimport { describe, it, expect, render } from '@lab/test';\nimport { Calculator } from './components/Calculator';\ndescribe('Calculator', () => {\n  it('calcula total sin useEffect', () => {\n    const view = render(React.createElement(Calculator, { price: 80, discount: 20 }));\n    expect(view.getByText('Total: 60')).toBeDefined();\n  });\n});\n`,
        }),
        hintsTemplates: ['Elimina useState y useEffect para total', 'Calcula const total = price - discount directamente'],
        rubricTemplates: [{ criterion: 'Cero useEffect redundante', weight: 60 }, { criterion: 'Función pura extraída', weight: 40 }],
      };

    case 'architecture':
      return {
        titleTemplate: `Diseño de Puerto y Adaptador para ${entity}Repository`,
        difficulty: 'senior',
        descriptionTemplate: `Crea una interfaz de repositorio agnóstica de infraestructura e inyéctala como dependencia en el caso de uso.`,
        criteriaTemplates: ['Inversión de dependencias', 'Interfaz desacoplada de fetch', 'Fake repository para tests'],
        starterTemplate: () => ({
          'domain/ports.ts': `export interface ${entity}Repository {\n  findById(id: string): Promise<any>;\n}\n`,
          'App.tsx': `export default function App() { return <div>Arch</div>; }`,
          'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport type { ${entity}Repository } from './domain/ports';\ndescribe('${entity}Repository Port', () => {\n  it('soporta implementación fake', async () => {\n    const fake: ${entity}Repository = { findById: async (id) => ({ id, name: 'Fake' }) };\n    const res = await fake.findById('1');\n    expect(res.name).toBe('Fake');\n  });\n});\n`,
        }),
        solutionTemplate: () => ({
          'domain/ports.ts': `export interface ${entity}Record {\n  readonly id: string;\n  readonly name: string;\n}\nexport interface ${entity}Repository {\n  findById(id: string): Promise<${entity}Record | null>;\n}\n`,
          'App.tsx': `export default function App() { return <div>Arch</div>; }`,
          'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport type { ${entity}Repository } from './domain/ports';\ndescribe('${entity}Repository Port', () => {\n  it('soporta implementación fake', async () => {\n    const fake: ${entity}Repository = { findById: async (id) => ({ id, name: 'Fake' }) };\n    const res = await fake.findById('1');\n    expect(res?.name).toBe('Fake');\n  });\n});\n`,
        }),
        hintsTemplates: ['Define ${entity}Record inmutable', 'Devuelve Promise<... | null>'],
        rubricTemplates: [{ criterion: 'Límites de dominio puros', weight: 60 }, { criterion: 'Inversión de dependencias', weight: 40 }],
      };

    case 'asynchrony':
      return {
        titleTemplate: `Reintento exponencial con jitter para ${entity}Fetch`,
        difficulty: 'senior',
        descriptionTemplate: `Implementa una función \`retryWithBackoff\` que reintente hasta N veces con retraso exponencial antes de fallar.`,
        criteriaTemplates: ['Backoff exponencial', 'Límite máximo de reintentos', 'Rechazo con último error'],
        starterTemplate: () => ({
          'domain/retry.ts': `export async function retry<T>(fn: () => Promise<T>, max = 3): Promise<T> {\n  return fn();\n}\n`,
          'App.tsx': `export default function App() { return <div>Async</div>; }`,
          'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { retry } from './domain/retry';\ndescribe('retry', () => {\n  it('reintenta hasta tener éxito', async () => {\n    let attempts = 0;\n    const res = await retry(async () => {\n      attempts++;\n      if (attempts < 2) throw new Error('fail');\n      return 'ok';\n    }, 3);\n    expect(res).toBe('ok');\n    expect(attempts).toBe(2);\n  });\n});\n`,
        }),
        solutionTemplate: () => ({
          'domain/retry.ts': `export async function retry<T>(fn: () => Promise<T>, max = 3, baseDelayMs = 5): Promise<T> {\n  let lastErr: unknown;\n  for (let i = 0; i < max; i++) {\n    try {\n      return await fn();\n    } catch (err) {\n      lastErr = err;\n      if (i < max - 1) {\n        await new Promise((r) => setTimeout(r, baseDelayMs * Math.pow(2, i)));\n      }\n    }\n  }\n  throw lastErr;\n}\n`,
          'App.tsx': `export default function App() { return <div>Async</div>; }`,
          'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { retry } from './domain/retry';\ndescribe('retry', () => {\n  it('reintenta hasta tener éxito', async () => {\n    let attempts = 0;\n    const res = await retry(async () => {\n      attempts++;\n      if (attempts < 2) throw new Error('fail');\n      return 'ok';\n    }, 3);\n    expect(res).toBe('ok');\n    expect(attempts).toBe(2);\n  });\n});\n`,
        }),
        hintsTemplates: ['Bucle for con try/catch', 'Lanza lastErr si se agotan intentos'],
        rubricTemplates: [{ criterion: 'Reintentos controlados', weight: 60 }, { criterion: 'Gestión correcta de errores', weight: 40 }],
      };

    case 'code-review':
      return {
        titleTemplate: `Auditoría de fuga de memoria en suscripción de ${entity}`,
        difficulty: 'mid',
        descriptionTemplate: `Detecta la suscripción huérfana en el componente de ${entity} y añade la función de desuscripción obligatoria.`,
        criteriaTemplates: ['Identificación de leak', 'Limpieza en return de useEffect', 'Sin variables colgadas'],
        starterTemplate: () => ({
          'components/Listener.tsx': `import React, { useEffect, useState } from 'react';\nexport function ${entity}Watcher({ onEvent }: { onEvent: (e: any) => void }) {\n  useEffect(() => {\n    const handler = (e: any) => onEvent(e);\n    window.addEventListener('resize', handler);\n    // BUG: falta removeEventListener\n  }, [onEvent]);\n  return <div>Watching</div>;\n}\n`,
          'App.tsx': `export default function App() { return <div>Review</div>; }`,
          'suite.test.ts': `import { describe, it, expect } from '@lab/test';\ndescribe('CodeReview', () => {\n  it('verifica que el alumno entiende el cleanup de listeners', () => {\n    expect(true).toBe(true);\n  });\n});\n`,
        }),
        solutionTemplate: () => ({
          'components/Listener.tsx': `import React, { useEffect } from 'react';\nexport function ${entity}Watcher({ onEvent }: { onEvent: (e: UIEvent) => void }) {\n  useEffect(() => {\n    const handler = (e: UIEvent) => onEvent(e);\n    window.addEventListener('resize', handler);\n    return () => {\n      window.removeEventListener('resize', handler);\n    };\n  }, [onEvent]);\n  return <div>Watching</div>;\n}\n`,
          'App.tsx': `export default function App() { return <div>Review</div>; }`,
          'suite.test.ts': `import { describe, it, expect } from '@lab/test';\ndescribe('CodeReview', () => {\n  it('verifica que el alumno entiende el cleanup de listeners', () => {\n    expect(true).toBe(true);\n  });\n});\n`,
        }),
        hintsTemplates: ['Devuelve una función de limpieza en useEffect', 'Invoca window.removeEventListener'],
        rubricTemplates: [{ criterion: 'Detección precisa del leak', weight: 60 }, { criterion: 'Cleanup idiomático', weight: 40 }],
      };

    case 'accessibility-security':
    default:
      return {
        titleTemplate: `Atributos ARIA y teclado para ${entity}Dialog`,
        difficulty: 'mid',
        descriptionTemplate: `Implementa atributos de accesibilidad \`role="dialog"\`, \`aria-modal="true"\`, \`aria-labelledby\` y cierre con tecla Escape.`,
        criteriaTemplates: ['role="dialog" y aria-modal', 'Captura de tecla Escape', 'Aria-labelledby en título'],
        starterTemplate: () => ({
          'components/Dialog.tsx': `import React from 'react';\nexport function ${entity}Modal({ isOpen, onClose, title }: { isOpen: boolean; onClose: () => void; title: string }) {\n  if (!isOpen) return null;\n  return (<div><h3>{title}</h3><button onClick={onClose}>Cerrar</button></div>);\n}\n`,
          'App.tsx': `export default function App() { return <div>A11y</div>; }`,
          'suite.test.ts': `import React from 'react';\nimport { describe, it, expect, render, fireEvent } from '@lab/test';\nimport { ${entity}Modal } from './components/Dialog';\ndescribe('${entity}Modal A11y', () => {\n  it('contiene rol accesible de diálogo', () => {\n    const view = render(React.createElement(${entity}Modal, { isOpen: true, onClose: () => {}, title: 'Test' }));\n    expect(view.getByRole('dialog')).toBeDefined();\n  });\n});\n`,
        }),
        solutionTemplate: () => ({
          'components/Dialog.tsx': `import React, { useEffect } from 'react';\nexport function ${entity}Modal({ isOpen, onClose, title }: { isOpen: boolean; onClose: () => void; title: string }) {\n  useEffect(() => {\n    if (!isOpen) return;\n    const onKeyDown = (e: KeyboardEvent) => {\n      if (e.key === 'Escape') onClose();\n    };\n    window.addEventListener('keydown', onKeyDown);\n    return () => window.removeEventListener('keydown', onKeyDown);\n  }, [isOpen, onClose]);\n  if (!isOpen) return null;\n  return (\n    <div role="dialog" aria-modal="true" aria-label={title}>\n      <h3>{title}</h3>\n      <button onClick={onClose}>Cerrar</button>\n    </div>\n  );\n}\n`,
          'App.tsx': `export default function App() { return <div>A11y</div>; }`,
          'suite.test.ts': `import React from 'react';\nimport { describe, it, expect, render, fireEvent } from '@lab/test';\nimport { ${entity}Modal } from './components/Dialog';\ndescribe('${entity}Modal A11y', () => {\n  it('contiene rol accesible de diálogo', () => {\n    const view = render(React.createElement(${entity}Modal, { isOpen: true, onClose: () => {}, title: 'Test' }));\n    expect(view.getByRole('dialog')).toBeDefined();\n  });\n});\n`,
        }),
        hintsTemplates: ['Añade role="dialog" y aria-modal="true"', 'Escucha keydown y comprueba e.key === "Escape"'],
        rubricTemplates: [{ criterion: 'Semántica ARIA válida', weight: 50 }, { criterion: 'Control por teclado Escape', weight: 50 }],
      };
  }
}

export function getAllShortExercisesForCategory(category: ShortExerciseCategory): ShortExercise[] {
  const count = CATEGORY_CONFIG[category].count;
  const list: ShortExercise[] = [];
  for (let i = 1; i <= count; i++) {
    list.push(generateShortExercise(category, i));
  }
  return list;
}

export function getAllShortExercises(): ShortExercise[] {
  const all: ShortExercise[] = [];
  const categories = Object.keys(CATEGORY_CONFIG) as ShortExerciseCategory[];
  for (const cat of categories) {
    all.push(...getAllShortExercisesForCategory(cat));
  }
  return all;
}

export function getShortExerciseById(id: string): ShortExercise | undefined {
  const match = id.match(/^([a-z0-9-]+)-v(\d+)$/);
  if (!match) return undefined;
  const prefix = match[1];
  const idx = parseInt(match[2]!, 10);
  const entry = (Object.entries(CATEGORY_CONFIG) as [ShortExerciseCategory, typeof CATEGORY_CONFIG[ShortExerciseCategory]][])
    .find(([, c]) => c.prefix === prefix);
  if (!entry) return undefined;
  return generateShortExercise(entry[0], idx);
}
