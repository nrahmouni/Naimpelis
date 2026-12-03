import type { ChallengeScenario } from '../types';

export const CHALLENGES_PART_3: ChallengeScenario[] = [
  // =========================================================================
  // 11. [ZIP 01 — A Mano] Filtro/Buscador & Estado Derivado (StudentList)
  // =========================================================================
  {
    id: 'zip-student-filter-derived',
    number: 11,
    title: 'Filtro de Alumnos & Estado Derivado (ZIP Ej. 01)',
    level: 'basico',
    mode: 'a-mano',
    estimatedMinutes: 20,
    readingSeconds: 45,
    competencies: ['cleanArchitecture', 'tsEstricto', 'testing'],
    summary:
      'Elimina el estado duplicado innecesario en StudentList y añade filtrado case-insensitive por nombre y grado como estado derivado puro.',
    brief:
      'Adaptación reconciliada del Ejercicio 01 del pack Innovamat: `StudentList` guarda los alumnos estáticos en `useState` sin usar el setter. Debes extraer `filterStudents` a `domain/filterStudents.ts`, eliminar la copia en estado, añadir búsqueda por nombre (insensible a mayúsculas/espacios) y filtro opcional por curso (`all | 1st | 2nd | 3rd`) mostrando "Sin resultados" cuando corresponda.',
    acceptanceCriteria: [
      'Cero estados redundantes duplicando el array fuente de alumnos.',
      '`filterStudents(students, query, grade)` es pura, inmutable y case-insensitive con `.trim()`.',
      'Input accesible (`aria-label="Buscar alumno"`) y selector de grado (`aria-label="Filtrar grado"`).',
      'Muestra mensaje explícito "Sin resultados" cuando no hay coincidencias.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade toggle accesible "Solo necesidades especiales" (`hasSpecialNeeds`) en `filterStudents` sin romper la firma anterior (parámetro opcional).',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'types.ts': `export interface Student {
  readonly id: number;
  readonly name: string;
  readonly grade: '1st' | '2nd' | '3rd';
  readonly score: number;
  readonly hasSpecialNeeds: boolean;
}
`,
      'domain/filterStudents.ts': `import type { Student } from '../types';

export function filterStudents(
  students: readonly Student[],
  query: string,
  grade: 'all' | Student['grade'] = 'all'
): Student[] {
  // TODO: implementa filtrado puro por nombre (.trim().toLowerCase()) y grado
  void query;
  void grade;
  return [...students];
}
`,
      'components/StudentList.tsx': `import React, { useState } from 'react';
import type { Student } from '../types';

export const INITIAL_STUDENTS: readonly Student[] = [
  { id: 1, name: 'Martina', grade: '1st', score: 82, hasSpecialNeeds: false },
  { id: 2, name: 'Pol', grade: '1st', score: 45, hasSpecialNeeds: true },
  { id: 3, name: 'Jana', grade: '2nd', score: 91, hasSpecialNeeds: false },
  { id: 4, name: 'Nil', grade: '2nd', score: 67, hasSpecialNeeds: false },
  { id: 5, name: 'Bruna', grade: '3rd', score: 73, hasSpecialNeeds: true },
];

export function StudentList() {
  // BUG: estado duplicado innecesario y sin buscador ni filtro por grado
  const [items] = useState<readonly Student[]>(INITIAL_STUDENTS);

  return (
    <div>
      <h2>Alumnos</h2>
      <ul>
        {items.map((s) => (
          <li key={s.id}>
            {s.name} — {s.grade} — {s.score} pts
          </li>
        ))}
      </ul>
    </div>
  );
}
`,
      'App.tsx': `import React from 'react';
import { StudentList } from './components/StudentList';

export default function App() {
  return (
    <main>
      <StudentList />
    </main>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent, deepFreeze } from '@lab/test';
import { filterStudents } from './domain/filterStudents';
import { INITIAL_STUDENTS, StudentList } from './components/StudentList';

describe('StudentList & filterStudents (ZIP Ej. 01)', () => {
  it('filtra por nombre ignorando mayúsculas y espacios sin mutar entrada', () => {
    const frozen = deepFreeze([...INITIAL_STUDENTS]);
    const res = filterStudents(frozen, '  MAR ');
    expect(res.map((s) => s.name)).toEqual(['Martina']);
  });

  it('filtra combinando nombre y grado en UI', async () => {
    const view = render(React.createElement(StudentList));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.change(view.getByLabelText('Buscar alumno'), { target: { value: 'a' } });
    fireEvent.change(view.getByLabelText('Filtrar grado'), { target: { value: '3rd' } });
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByText(/Bruna/)).toBeTruthy();
    expect(view.queryByText(/Martina/)).toBeNull();
  });

  it('muestra Sin resultados cuando no hay coincidencias', async () => {
    const view = render(React.createElement(StudentList));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.change(view.getByLabelText('Buscar alumno'), { target: { value: 'zzz' } });
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByText('Sin resultados')).toBeTruthy();
  });
});
`,
    },
    referenceSolutionFiles: {
      'types.ts': `export interface Student {
  readonly id: number;
  readonly name: string;
  readonly grade: '1st' | '2nd' | '3rd';
  readonly score: number;
  readonly hasSpecialNeeds: boolean;
}
`,
      'domain/filterStudents.ts': `import type { Student } from '../types';

export function filterStudents(
  students: readonly Student[],
  query: string,
  grade: 'all' | Student['grade'] = 'all'
): Student[] {
  const q = query.trim().toLowerCase();
  return students.filter((s) => {
    const matchesGrade = grade === 'all' || s.grade === grade;
    const matchesName = !q || s.name.toLowerCase().includes(q);
    return matchesGrade && matchesName;
  });
}
`,
      'components/StudentList.tsx': `import React, { useMemo, useState } from 'react';
import { filterStudents } from '../domain/filterStudents';
import type { Student } from '../types';

export const INITIAL_STUDENTS: readonly Student[] = [
  { id: 1, name: 'Martina', grade: '1st', score: 82, hasSpecialNeeds: false },
  { id: 2, name: 'Pol', grade: '1st', score: 45, hasSpecialNeeds: true },
  { id: 3, name: 'Jana', grade: '2nd', score: 91, hasSpecialNeeds: false },
  { id: 4, name: 'Nil', grade: '2nd', score: 67, hasSpecialNeeds: false },
  { id: 5, name: 'Bruna', grade: '3rd', score: 73, hasSpecialNeeds: true },
];

export function StudentList() {
  const [query, setQuery] = useState('');
  const [grade, setGrade] = useState<'all' | Student['grade']>('all');

  const visible = useMemo(
    () => filterStudents(INITIAL_STUDENTS, query, grade),
    [query, grade]
  );

  return (
    <section>
      <h2>Alumnos</h2>
      <div style={{ display: 'flex', gap: '8px' }}>
        <input
          aria-label="Buscar alumno"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre..."
        />
        <select
          aria-label="Filtrar grado"
          value={grade}
          onChange={(e) => setGrade(e.target.value as 'all' | Student['grade'])}
        >
          <option value="all">Todos</option>
          <option value="1st">1st</option>
          <option value="2nd">2nd</option>
          <option value="3rd">3rd</option>
        </select>
      </div>
      <ul>
        {visible.map((s) => (
          <li key={s.id}>
            {s.name} — {s.grade} — {s.score} pts
          </li>
        ))}
      </ul>
      {visible.length === 0 && <p>Sin resultados</p>}
    </section>
  );
}
`,
      'App.tsx': `import React from 'react';
import { StudentList } from './components/StudentList';

export default function App() {
  return (
    <main>
      <StudentList />
    </main>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent, deepFreeze } from '@lab/test';
import { filterStudents } from './domain/filterStudents';
import { INITIAL_STUDENTS, StudentList } from './components/StudentList';

describe('StudentList & filterStudents (ZIP Ej. 01)', () => {
  it('filtra por nombre ignorando mayúsculas y espacios sin mutar entrada', () => {
    const frozen = deepFreeze([...INITIAL_STUDENTS]);
    const res = filterStudents(frozen, '  MAR ');
    expect(res.map((s) => s.name)).toEqual(['Martina']);
  });

  it('filtra combinando nombre y grado en UI', async () => {
    const view = render(React.createElement(StudentList));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.change(view.getByLabelText('Buscar alumno'), { target: { value: 'a' } });
    fireEvent.change(view.getByLabelText('Filtrar grado'), { target: { value: '3rd' } });
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByText(/Bruna/)).toBeTruthy();
    expect(view.queryByText(/Martina/)).toBeNull();
  });

  it('muestra Sin resultados cuando no hay coincidencias', async () => {
    const view = render(React.createElement(StudentList));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.change(view.getByLabelText('Buscar alumno'), { target: { value: 'zzz' } });
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByText('Sin resultados')).toBeTruthy();
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { filterStudents } from './domain/filterStudents';
import { INITIAL_STUDENTS } from './components/StudentList';

describe('Hidden Checks Reto 11', () => {
  it('devuelve todos con query vacío y grado all', () => {
    expect(filterStudents(INITIAL_STUDENTS, '   ', 'all')).toHaveLength(5);
  });
  it('filtra solo por grado 2nd', () => {
    expect(filterStudents(INITIAL_STUDENTS, '', '2nd').map((s) => s.name)).toEqual(['Jana', 'Nil']);
  });
});`,
    rubric: [
      { id: 'r11-derived', label: 'Estado derivado sin copiar array en useState', weight: 35 },
      { id: 'r11-pure', label: 'filterStudents puro e insensible a mayúsculas', weight: 30 },
      { id: 'r11-ui', label: 'Inputs accesibles + estado vacío', weight: 20 },
      { id: 'r11-arch', label: 'Separación domain/ y cero any', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q11-1',
        question: '¿Por qué es un anti-patrón copiar la lista de alumnos en un `useState` para filtrarla?',
        keyPoints: ['Fuente única de verdad', 'Evita desincronización si cambian props', 'Se calcula en render/useMemo'],
        sampleAnswer: 'Duplicar props o constantes en estado crea dos fuentes de verdad; derivarlo en render o con useMemo garantiza consistencia sin efectos ni copias mutables.',
      },
      {
        id: 'q11-2',
        question: '¿Cuándo se justifica `useMemo` al filtrar y cuándo añade sobrecoste innecesario?',
        keyPoints: ['Complejidad lista O(n) grande', 'Estabilidad referencial a hijos memoizados', 'Evitar en arrays de 5 items salvo prop estable'],
        sampleAnswer: 'Para 5 ítems el coste es ínfimo, pero si se pasa a hijos envueltos en React.memo o la lista escala a miles de filas, useMemo estabiliza referencia y evita trabajo repetido.',
      },
    ],
  },

  // =========================================================================
  // 12. [ZIP 02 — Refactoring] Refactorizar HugeDashboard
  // =========================================================================
  {
    id: 'zip-huge-dashboard-refactor',
    number: 12,
    title: 'Refactoring HugeDashboard & Insignias Derivadas (ZIP Ej. 02)',
    level: 'medium',
    mode: 'refactoring',
    estimatedMinutes: 35,
    readingSeconds: 60,
    competencies: ['refactoring', 'cleanArchitecture', 'testing'],
    summary:
      'Descompón HugeDashboard en dominio puro (`pointsFor`, `badgesFor`, `averagePoints`), custom hook `useStudentDashboard` y subcomponentes eliminando el useEffect frágil.',
    brief:
      'En el ZIP original (`codebase/src/components/HugeDashboard.tsx`), un componente monolítico acumula 6 `useState`, un `useEffect` que depende y muta `badges`, cálculos en línea y todo el JSX. Extrae `domain/studentMetrics.ts`, `hooks/useStudentDashboard.ts` y los subcomponentes (`ProfileForm`, `Stats`, `BadgeList`, `ActivityButtons`) garantizando 0 efectos de sincronización.',
    acceptanceCriteria: [
      '`domain/studentMetrics.ts` exporta `pointsFor`, `badgesFor` y `averagePoints` puras.',
      '`hooks/useStudentDashboard.ts` encapsula estado y acciones con actualización funcional.',
      'Cero `useEffect` para sincronizar `badges` o `avg` (ambos son derivados).',
      'Cada archivo `.tsx` separado (`ProfileForm`, `Stats`, `BadgeList`, `ActivityButtons`) con complejidad <= 6.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade la insignia `"streak-5"` cuando `activities >= 5` en `badgesFor(points, activities)` con parámetro opcional retrocompatible.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'types.ts': `export type ActivityDifficulty = 'easy' | 'medium' | 'hard';
export type StudentGrade = '1st' | '2nd' | '3rd';
`,
      'domain/studentMetrics.ts': `import type { ActivityDifficulty } from '../types';

export function pointsFor(difficulty: ActivityDifficulty): number {
  void difficulty;
  return 0;
}

export function badgesFor(points: number): string[] {
  void points;
  return [];
}

export function averagePoints(history: readonly number[]): number {
  void history;
  return 0;
}
`,
      'hooks/useStudentDashboard.ts': `export function useStudentDashboard() {
  // TODO: mover estado y acciones del monolito aquí
  return {
    points: 0,
    activities: 0,
    history: [] as number[],
    badges: [] as string[],
    avg: 0,
    name: '',
    grade: '1st' as const,
    setName: (_v: string) => {},
    setGrade: (_g: '1st' | '2nd' | '3rd') => {},
    addActivity: (_d: 'easy' | 'medium' | 'hard') => {},
    reset: () => {},
  };
}
`,
      'components/HugeDashboard.tsx': `import React, { useEffect, useState } from 'react';
import type { ActivityDifficulty, StudentGrade } from '../types';

export function HugeDashboard() {
  const [points, setPoints] = useState(0);
  const [activities, setActivities] = useState(0);
  const [badges, setBadges] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [grade, setGrade] = useState<StudentGrade>('1st');
  const [history, setHistory] = useState<number[]>([]);

  useEffect(() => {
    if (points >= 100 && !badges.includes('centurion')) {
      setBadges([...badges, 'centurion']);
    }
    if (points >= 500 && !badges.includes('half-thousand')) {
      setBadges([...badges, 'half-thousand']);
    }
  }, [points, badges]);

  const addActivity = (difficulty: ActivityDifficulty) => {
    let gained = 5;
    if (difficulty === 'medium') gained = 12;
    if (difficulty === 'hard') gained = 25;
    setPoints(points + gained);
    setActivities(activities + 1);
    setHistory([...history, gained]);
  };

  const reset = () => {
    setPoints(0);
    setActivities(0);
    setBadges([]);
    setHistory([]);
  };

  const avg = history.length > 0 ? history.reduce((a, b) => a + b, 0) / history.length : 0;

  return (
    <div>
      <h1>Dashboard alumno</h1>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre" />
      <select value={grade} onChange={(e) => setGrade(e.target.value as StudentGrade)}>
        <option value="1st">1st</option>
        <option value="2nd">2nd</option>
        <option value="3rd">3rd</option>
      </select>
      <p>Nombre: {name} ({grade})</p>
      <p data-testid="stats">Puntos: {points} | Actividades: {activities} | Media: {avg.toFixed(1)}</p>
      <button onClick={() => addActivity('easy')}>Fácil (+5)</button>
      <button onClick={() => addActivity('medium')}>Media (+12)</button>
      <button onClick={() => addActivity('hard')}>Difícil (+25)</button>
      <button onClick={reset}>Reset</button>
      <p data-testid="badges">Insignias: {badges.join(', ') || 'ninguna'}</p>
    </div>
  );
}
`,
      'App.tsx': `import React from 'react';
import { HugeDashboard } from './components/HugeDashboard';

export default function App() {
  return <HugeDashboard />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent } from '@lab/test';
import { pointsFor, badgesFor, averagePoints } from './domain/studentMetrics';
import App from './App';

describe('HugeDashboard Refactoring (ZIP Ej. 02)', () => {
  it('calcula reglas puras pointsFor, badgesFor y averagePoints', () => {
    expect(pointsFor('easy')).toBe(5);
    expect(pointsFor('medium')).toBe(12);
    expect(pointsFor('hard')).toBe(25);
    expect(badgesFor(50)).toEqual([]);
    expect(badgesFor(120)).toEqual(['centurion']);
    expect(badgesFor(550)).toEqual(['centurion', 'half-thousand']);
    expect(averagePoints([10, 20])).toBe(15);
    expect(averagePoints([])).toBe(0);
  });

  it('suma puntos, otorga insignia centurion al llegar a 100 y permite reset', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 20));
    const hardBtn = view.getByText('Difícil (+25)');
    for (let i = 0; i < 4; i += 1) {
      fireEvent.click(hardBtn);
    }
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('stats').textContent).toContain('Puntos: 100');
    expect(view.getByTestId('badges').textContent).toContain('centurion');
    fireEvent.click(view.getByText('Reset'));
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('stats').textContent).toContain('Puntos: 0');
  });
});
`,
    },
    referenceSolutionFiles: {
      'types.ts': `export type ActivityDifficulty = 'easy' | 'medium' | 'hard';
export type StudentGrade = '1st' | '2nd' | '3rd';
`,
      'domain/studentMetrics.ts': `import type { ActivityDifficulty } from '../types';

export function pointsFor(difficulty: ActivityDifficulty): number {
  switch (difficulty) {
    case 'easy':
      return 5;
    case 'medium':
      return 12;
    case 'hard':
      return 25;
  }
}

export function badgesFor(points: number): string[] {
  const badges: string[] = [];
  if (points >= 100) badges.push('centurion');
  if (points >= 500) badges.push('half-thousand');
  return badges;
}

export function averagePoints(history: readonly number[]): number {
  if (history.length === 0) return 0;
  return history.reduce((acc, n) => acc + n, 0) / history.length;
}
`,
      'hooks/useStudentDashboard.ts': `import { useCallback, useMemo, useState } from 'react';
import { averagePoints, badgesFor, pointsFor } from '../domain/studentMetrics';
import type { ActivityDifficulty, StudentGrade } from '../types';

export function useStudentDashboard() {
  const [points, setPoints] = useState(0);
  const [activities, setActivities] = useState(0);
  const [history, setHistory] = useState<number[]>([]);
  const [name, setName] = useState('');
  const [grade, setGrade] = useState<StudentGrade>('1st');

  const badges = useMemo(() => badgesFor(points), [points]);
  const avg = useMemo(() => averagePoints(history), [history]);

  const addActivity = useCallback((difficulty: ActivityDifficulty) => {
    const gained = pointsFor(difficulty);
    setPoints((p) => p + gained);
    setActivities((a) => a + 1);
    setHistory((h) => [...h, gained]);
  }, []);

  const reset = useCallback(() => {
    setPoints(0);
    setActivities(0);
    setHistory([]);
  }, []);

  return {
    points,
    activities,
    history,
    badges,
    avg,
    name,
    grade,
    setName,
    setGrade,
    addActivity,
    reset,
  };
}
`,
      'components/ProfileForm.tsx': `import React from 'react';
import type { StudentGrade } from '../types';

interface ProfileFormProps {
  name: string;
  grade: StudentGrade;
  onNameChange: (val: string) => void;
  onGradeChange: (val: StudentGrade) => void;
}

export const ProfileForm: React.FC<ProfileFormProps> = ({
  name,
  grade,
  onNameChange,
  onGradeChange,
}) => (
  <div>
    <input
      aria-label="Nombre del alumno"
      value={name}
      onChange={(e) => onNameChange(e.target.value)}
      placeholder="Nombre"
    />
    <select
      aria-label="Grado del alumno"
      value={grade}
      onChange={(e) => onGradeChange(e.target.value as StudentGrade)}
    >
      <option value="1st">1st</option>
      <option value="2nd">2nd</option>
      <option value="3rd">3rd</option>
    </select>
    <p>
      Nombre: {name} ({grade})
    </p>
  </div>
);
`,
      'components/Stats.tsx': `import React from 'react';

interface StatsProps {
  points: number;
  activities: number;
  avg: number;
}

export const Stats: React.FC<StatsProps> = ({ points, activities, avg }) => (
  <p data-testid="stats">
    Puntos: {points} | Actividades: {activities} | Media: {avg.toFixed(1)}
  </p>
);
`,
      'components/BadgeList.tsx': `import React from 'react';

export const BadgeList: React.FC<{ badges: readonly string[] }> = ({ badges }) => (
  <p data-testid="badges">Insignias: {badges.join(', ') || 'ninguna'}</p>
);
`,
      'components/ActivityButtons.tsx': `import React from 'react';
import type { ActivityDifficulty } from '../types';

interface ActivityButtonsProps {
  onAdd: (difficulty: ActivityDifficulty) => void;
  onReset: () => void;
}

export const ActivityButtons: React.FC<ActivityButtonsProps> = ({ onAdd, onReset }) => (
  <div style={{ display: 'flex', gap: '8px' }}>
    <button type="button" onClick={() => onAdd('easy')}>
      Fácil (+5)
    </button>
    <button type="button" onClick={() => onAdd('medium')}>
      Media (+12)
    </button>
    <button type="button" onClick={() => onAdd('hard')}>
      Difícil (+25)
    </button>
    <button type="button" onClick={onReset}>
      Reset
    </button>
  </div>
);
`,
      'components/HugeDashboard.tsx': `import React from 'react';
import { useStudentDashboard } from '../hooks/useStudentDashboard';
import { ActivityButtons } from './ActivityButtons';
import { BadgeList } from './BadgeList';
import { ProfileForm } from './ProfileForm';
import { Stats } from './Stats';

export function HugeDashboard() {
  const vm = useStudentDashboard();
  return (
    <section>
      <h1>Dashboard alumno</h1>
      <ProfileForm
        name={vm.name}
        grade={vm.grade}
        onNameChange={vm.setName}
        onGradeChange={vm.setGrade}
      />
      <Stats points={vm.points} activities={vm.activities} avg={vm.avg} />
      <ActivityButtons onAdd={vm.addActivity} onReset={vm.reset} />
      <BadgeList badges={vm.badges} />
    </section>
  );
}
`,
      'App.tsx': `import React from 'react';
import { HugeDashboard } from './components/HugeDashboard';

export default function App() {
  return <HugeDashboard />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent } from '@lab/test';
import { pointsFor, badgesFor, averagePoints } from './domain/studentMetrics';
import App from './App';

describe('HugeDashboard Refactoring (ZIP Ej. 02)', () => {
  it('calcula reglas puras pointsFor, badgesFor y averagePoints', () => {
    expect(pointsFor('easy')).toBe(5);
    expect(pointsFor('medium')).toBe(12);
    expect(pointsFor('hard')).toBe(25);
    expect(badgesFor(50)).toEqual([]);
    expect(badgesFor(120)).toEqual(['centurion']);
    expect(badgesFor(550)).toEqual(['centurion', 'half-thousand']);
    expect(averagePoints([10, 20])).toBe(15);
    expect(averagePoints([])).toBe(0);
  });

  it('suma puntos, otorga insignia centurion al llegar a 100 y permite reset', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 20));
    const hardBtn = view.getByText('Difícil (+25)');
    for (let i = 0; i < 4; i += 1) {
      fireEvent.click(hardBtn);
    }
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('stats').textContent).toContain('Puntos: 100');
    expect(view.getByTestId('badges').textContent).toContain('centurion');
    fireEvent.click(view.getByText('Reset'));
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('stats').textContent).toContain('Puntos: 0');
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { badgesFor, pointsFor } from './domain/studentMetrics';

describe('Hidden Checks Reto 12', () => {
  it('otorga centurion exactamente a 100 y half-thousand a 500', () => {
    expect(badgesFor(99)).toEqual([]);
    expect(badgesFor(100)).toEqual(['centurion']);
    expect(badgesFor(500)).toEqual(['centurion', 'half-thousand']);
  });
  it('mapea todas las dificultades sin NaN', () => {
    expect(pointsFor('easy') + pointsFor('medium') + pointsFor('hard')).toBe(42);
  });
});`,
    rubric: [
      { id: 'r12-pure', label: 'Reglas puras extraídas (pointsFor, badgesFor, averagePoints)', weight: 30 },
      { id: 'r12-hook', label: 'Custom hook useStudentDashboard con actualizaciones funcionales', weight: 25 },
      { id: 'r12-effect', label: 'Eliminación completa de useEffect derivado', weight: 25 },
      { id: 'r12-ui', label: 'Descomposición en subcomponentes < 130 líneas y CC <= 6', weight: 20 },
    ],
    oralQuestions: [
      {
        id: 'q12-1',
        question: '¿Qué riesgos introduce sincronizar `badges` dentro de `useEffect([points, badges])`?',
        keyPoints: ['Render adicional innecesario', 'Desincronización tras reset', 'Riesgo de bucle si se muta referencia'],
        sampleAnswer: 'Fuerza un segundo ciclo de render tras cada cambio de points, requiere incluir badges en deps y puede quedar inconsistente al resetear si el efecto corre tarde.',
      },
      {
        id: 'q12-2',
        question: '¿Por qué separar funciones puras en `domain/` además del custom hook?',
        keyPoints: ['Testing unitario sin DOM ni renderHook', 'Portabilidad a Workers/SSR', 'Documenta invariantes del negocio'],
        sampleAnswer: 'Las funciones puras se testean en milisegundos sin montar React, son deterministas y permiten reutilizar las reglas en cualquier plataforma o Worker.',
      },
    ],
  },

  // =========================================================================
  // 13. [ZIP 03 — A Mano] Carrito con useReducer, Unión Discriminada y getTotal
  // =========================================================================
  {
    id: 'zip-activity-cart-reducer',
    number: 13,
    title: 'Carrito de Actividades: Reducer Exhaustivo & Reglas (ZIP Ej. 03)',
    level: 'medium',
    mode: 'a-mano',
    estimatedMinutes: 30,
    readingSeconds: 45,
    competencies: ['tsEstricto', 'cleanArchitecture', 'testing'],
    summary:
      'Modela un carrito escolar con `useReducer`, unión discriminada exhaustiva (`add`, `remove`, `applyCoupon`, `clear`), máximo 5 ítems y cálculo puro `getTotal`.',
    brief:
      'Versión reconciliada del Ejercicio 03 + `guia-agentes-ia.md` del ZIP: implementa `domain/cartReducer.ts` (máximo 5 ítems únicos, acciones `add`, `remove`, `applyCoupon`, `clear` con comprobación exhaustiva `never`) y `domain/getTotal.ts` (si subtotal > 100 aplica 10% descuento; cupón `MATH10` resta 10 pts adicionales; mínimo 0).',
    acceptanceCriteria: [
      'Reducer puro e inmutable en `domain/cartReducer.ts` con exhaustividad `never`.',
      'Límite estricto de `MAX_ITEMS = 5` y prevención de ítems duplicados por `id`.',
      '`getTotal` aplica 10% solo si subtotal > 100, luego resta 10 si cupón === `MATH10`, clamp >= 0.',
      'Soporta acción `clear` (vacía carrito y limpia cupón) y cupones inválidos no alteran estado.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade cupón `FIRST20` que aplica 20% de descuento antes del clamp >= 0 sin romper `MATH10`.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/cartReducer.ts': `export interface CartItem {
  readonly id: string;
  readonly name: string;
  readonly points: number;
}

export type Coupon = 'MATH10' | null;

export interface CartState {
  readonly items: readonly CartItem[];
  readonly coupon: Coupon;
}

export type CartAction =
  | { type: 'add'; item: CartItem }
  | { type: 'remove'; id: string }
  | { type: 'applyCoupon'; code: string }
  | { type: 'clear' };

export const MAX_ITEMS = 5;

export function cartReducer(state: CartState, action: CartAction): CartState {
  // TODO: implementa add (max 5 y sin duplicados), remove, applyCoupon ('MATH10') y clear
  void action;
  return state;
}
`,
      'domain/getTotal.ts': `import type { CartState } from './cartReducer';

export function getSubtotal(state: CartState): number {
  return state.items.reduce((acc, i) => acc + i.points, 0);
}

export function getTotal(state: CartState): number {
  // TODO: >100 => 10% descuento; cupón MATH10 => -10 pts; mínimo 0
  return getSubtotal(state);
}
`,
      'components/Cart.tsx': `import React, { useReducer } from 'react';
import { cartReducer, type CartItem } from '../domain/cartReducer';
import { getTotal } from '../domain/getTotal';

const CATALOG: readonly CartItem[] = [
  { id: 'a1', name: 'Sumas', points: 30 },
  { id: 'a2', name: 'Fracciones', points: 60 },
  { id: 'a3', name: 'Geometría', points: 50 },
];

export function Cart() {
  const [state, dispatch] = useReducer(cartReducer, { items: [], coupon: null });

  return (
    <section>
      <h2>Carrito de actividades</h2>
      <div style={{ display: 'flex', gap: '6px' }}>
        {CATALOG.map((item) => (
          <button key={item.id} type="button" onClick={() => dispatch({ type: 'add', item })}>
            Añadir {item.name}
          </button>
        ))}
        <button type="button" onClick={() => dispatch({ type: 'applyCoupon', code: 'MATH10' })}>
          Aplicar MATH10
        </button>
        <button type="button" onClick={() => dispatch({ type: 'clear' })}>
          Vaciar
        </button>
      </div>
      <ul>
        {state.items.map((i) => (
          <li key={i.id}>
            {i.name} ({i.points}){' '}
            <button type="button" onClick={() => dispatch({ type: 'remove', id: i.id })}>
              Quitar
            </button>
          </li>
        ))}
      </ul>
      <p data-testid="cart-total">Total: {getTotal(state)} pts</p>
    </section>
  );
}
`,
      'App.tsx': `import React from 'react';
import { Cart } from './components/Cart';

export default function App() {
  return <Cart />;
}
`,
      'suite.test.ts': `import { describe, it, expect, deepFreeze } from '@lab/test';
import { cartReducer, MAX_ITEMS, type CartItem, type CartState } from './domain/cartReducer';
import { getTotal } from './domain/getTotal';

const item = (id: string, points = 10): CartItem => ({ id, name: id, points });
const initial: CartState = deepFreeze({ items: [], coupon: null });

describe('Carrito de actividades (ZIP Ej. 03)', () => {
  it('añade ítems hasta MAX_ITEMS=5 sin duplicar', () => {
    let s = initial;
    for (let i = 0; i < MAX_ITEMS + 2; i += 1) {
      s = deepFreeze(cartReducer(s, { type: 'add', item: item(String(i)) }));
    }
    expect(s.items).toHaveLength(5);
    const dup = cartReducer(s, { type: 'add', item: item('0') });
    expect(dup.items).toHaveLength(5);
  });

  it('soporta remove, applyCoupon válido/inválido y clear', () => {
    let s = cartReducer(initial, { type: 'add', item: item('x', 40) });
    s = cartReducer(s, { type: 'applyCoupon', code: 'FAKE' });
    expect(s.coupon).toBeNull();
    s = cartReducer(s, { type: 'applyCoupon', code: 'MATH10' });
    expect(s.coupon).toBe('MATH10');
    s = cartReducer(s, { type: 'clear' });
    expect(s.items).toHaveLength(0);
    expect(s.coupon).toBeNull();
  });

  it('calcula getTotal con descuento >100, cupón MATH10 y suelo 0', () => {
    expect(getTotal({ items: [item('a', 50), item('b', 50)], coupon: null })).toBe(100);
    expect(getTotal({ items: [item('a', 60), item('b', 60)], coupon: null })).toBe(108);
    expect(getTotal({ items: [item('a', 5)], coupon: 'MATH10' })).toBe(0);
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/cartReducer.ts': `export interface CartItem {
  readonly id: string;
  readonly name: string;
  readonly points: number;
}

export type Coupon = 'MATH10' | null;

export interface CartState {
  readonly items: readonly CartItem[];
  readonly coupon: Coupon;
}

export type CartAction =
  | { type: 'add'; item: CartItem }
  | { type: 'remove'; id: string }
  | { type: 'applyCoupon'; code: string }
  | { type: 'clear' };

export const MAX_ITEMS = 5;

function assertNever(value: never): never {
  throw new Error('Acción no soportada: ' + String(value));
}

export function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'add': {
      if (state.items.length >= MAX_ITEMS) return state;
      if (state.items.some((i) => i.id === action.item.id)) return state;
      return { ...state, items: [...state.items, action.item] };
    }
    case 'remove':
      return { ...state, items: state.items.filter((i) => i.id !== action.id) };
    case 'applyCoupon':
      return { ...state, coupon: action.code === 'MATH10' ? 'MATH10' : state.coupon };
    case 'clear':
      return { items: [], coupon: null };
    default:
      return assertNever(action);
  }
}
`,
      'domain/getTotal.ts': `import type { CartState } from './cartReducer';

export function getSubtotal(state: CartState): number {
  return state.items.reduce((acc, i) => acc + i.points, 0);
}

export function getTotal(state: CartState): number {
  const subtotal = getSubtotal(state);
  const withDiscount = subtotal > 100 ? subtotal * 0.9 : subtotal;
  const withCoupon = state.coupon === 'MATH10' ? withDiscount - 10 : withDiscount;
  return Math.max(0, withCoupon);
}
`,
      'components/Cart.tsx': `import React, { useReducer } from 'react';
import { cartReducer, type CartItem } from '../domain/cartReducer';
import { getTotal } from '../domain/getTotal';

const CATALOG: readonly CartItem[] = [
  { id: 'a1', name: 'Sumas', points: 30 },
  { id: 'a2', name: 'Fracciones', points: 60 },
  { id: 'a3', name: 'Geometría', points: 50 },
];

export function Cart() {
  const [state, dispatch] = useReducer(cartReducer, { items: [], coupon: null });

  return (
    <section>
      <h2>Carrito de actividades</h2>
      <div style={{ display: 'flex', gap: '6px' }}>
        {CATALOG.map((item) => (
          <button key={item.id} type="button" onClick={() => dispatch({ type: 'add', item })}>
            Añadir {item.name}
          </button>
        ))}
        <button type="button" onClick={() => dispatch({ type: 'applyCoupon', code: 'MATH10' })}>
          Aplicar MATH10
        </button>
        <button type="button" onClick={() => dispatch({ type: 'clear' })}>
          Vaciar
        </button>
      </div>
      <ul>
        {state.items.map((i) => (
          <li key={i.id}>
            {i.name} ({i.points}){' '}
            <button type="button" onClick={() => dispatch({ type: 'remove', id: i.id })}>
              Quitar
            </button>
          </li>
        ))}
      </ul>
      <p data-testid="cart-total">Total: {getTotal(state)} pts</p>
    </section>
  );
}
`,
      'App.tsx': `import React from 'react';
import { Cart } from './components/Cart';

export default function App() {
  return <Cart />;
}
`,
      'suite.test.ts': `import { describe, it, expect, deepFreeze } from '@lab/test';
import { cartReducer, MAX_ITEMS, type CartItem, type CartState } from './domain/cartReducer';
import { getTotal } from './domain/getTotal';

const item = (id: string, points = 10): CartItem => ({ id, name: id, points });
const initial: CartState = deepFreeze({ items: [], coupon: null });

describe('Carrito de actividades (ZIP Ej. 03)', () => {
  it('añade ítems hasta MAX_ITEMS=5 sin duplicar', () => {
    let s = initial;
    for (let i = 0; i < MAX_ITEMS + 2; i += 1) {
      s = deepFreeze(cartReducer(s, { type: 'add', item: item(String(i)) }));
    }
    expect(s.items).toHaveLength(5);
    const dup = cartReducer(s, { type: 'add', item: item('0') });
    expect(dup.items).toHaveLength(5);
  });

  it('soporta remove, applyCoupon válido/inválido y clear', () => {
    let s = cartReducer(initial, { type: 'add', item: item('x', 40) });
    s = cartReducer(s, { type: 'applyCoupon', code: 'FAKE' });
    expect(s.coupon).toBeNull();
    s = cartReducer(s, { type: 'applyCoupon', code: 'MATH10' });
    expect(s.coupon).toBe('MATH10');
    s = cartReducer(s, { type: 'clear' });
    expect(s.items).toHaveLength(0);
    expect(s.coupon).toBeNull();
  });

  it('calcula getTotal con descuento >100, cupón MATH10 y suelo 0', () => {
    expect(getTotal({ items: [item('a', 50), item('b', 50)], coupon: null })).toBe(100);
    expect(getTotal({ items: [item('a', 60), item('b', 60)], coupon: null })).toBe(108);
    expect(getTotal({ items: [item('a', 5)], coupon: 'MATH10' })).toBe(0);
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { cartReducer } from './domain/cartReducer';
import { getTotal } from './domain/getTotal';

describe('Hidden Checks Reto 13', () => {
  it('combina 10% sobre >100 y después resta 10 del cupón', () => {
    expect(getTotal({ items: [{ id: '1', name: 'x', points: 120 }], coupon: 'MATH10' })).toBe(98);
  });
  it('remove en id inexistente mantiene la lista intacta', () => {
    const s = cartReducer({ items: [{ id: '1', name: 'a', points: 20 }], coupon: null }, { type: 'remove', id: 'nope' });
    expect(s.items).toHaveLength(1);
  });
});`,
    rubric: [
      { id: 'r13-union', label: 'Unión discriminada exhaustiva con never', weight: 30 },
      { id: 'r13-rules', label: 'Límite 5 ítems, unicidad y clear', weight: 30 },
      { id: 'r13-total', label: 'Cálculo puro getTotal (>100 y MATH10 y suelo 0)', weight: 25 },
      { id: 'r13-arch', label: 'Dominio puro sin React ni any', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q13-1',
        question: '¿Qué aporta la comprobación exhaustiva `const _: never = action` en un reducer?',
        keyPoints: ['Error en tiempo de compilación al olvidar un case', 'Mantenibilidad al crecer acciones'],
        sampleAnswer: 'Si mañana añadimos una acción a CartAction y olvidamos su branch en switch, TypeScript falla al compilar evitando bugs silenciosos en producción.',
      },
      {
        id: 'q13-2',
        question: '¿Por qué no guardar `total` ni `subtotal` dentro del estado de `cartReducer`?',
        keyPoints: ['Estado derivado', 'Imposible desincronizar tras remove o applyCoupon'],
        sampleAnswer: 'Son funciones deterministas de items y coupon; guardarlos en estado duplicaría la fuente de verdad y arriesgaría totales obsoletos al quitar elementos.',
      },
    ],
  },

  // =========================================================================
  // 14. [ZIP 04 — Refactoring] Capa de Datos Testeable & Inversión de Dependencias
  // =========================================================================
  {
    id: 'zip-testable-students-api',
    number: 14,
    title: 'Capa de Datos Testeable: Puerto StudentsApi & DI (ZIP Ej. 04)',
    level: 'medium',
    mode: 'refactoring',
    estimatedMinutes: 30,
    readingSeconds: 45,
    competencies: ['cleanArchitecture', 'asincronia', 'testing'],
    summary:
      'Desacopla llamadas `fetch` incrustadas detrás del puerto `StudentsApi` con soporte `AbortSignal`, adaptador HTTP inyectable y fake determinista.',
    brief:
      'Versión enriquecida del Ejercicio 04: `services/api.ts` usa `fetch` global directo sin interfaz ni cancelación. Define el contrato `StudentsApi` en `domain/studentsPort.ts` (`list(signal?)`, `updateScore(id, score)`), implementa `createHttpStudentsApi` y `createFakeStudentsApi` en `services/api.ts` y conecta `hooks/useStudents.ts` con estados `idle | loading | error | success` y cancelación con `AbortController`.',
    acceptanceCriteria: [
      '`domain/studentsPort.ts` define `StudentsApi` e `AsyncStudentsState` sin importar `fetch` ni `React`.',
      '`createHttpStudentsApi(baseUrl, fetcher)` inyecta `fetcher` y pasa `signal` al solicitar.',
      '`useStudents(api)` expone transición completa `loading -> success/error` y aborta en cleanup.',
      'Tests cubren explícitamente `loading`, `success`, `error` y `updateScore` sin red real.',
    ],
    pivotRequirement:
      'Pivote min 35: Expón `saveScore(id, score)` en `useStudents` que actualice la API y recargue/sincronice la nota en memoria.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/studentsPort.ts': `export interface Student {
  readonly id: number;
  readonly name: string;
  readonly grade: string;
  readonly score: number;
}

export interface StudentsApi {
  list(signal?: AbortSignal): Promise<Student[]>;
  updateScore(id: number, score: number): Promise<void>;
}

export type AsyncStudentsState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'success'; students: readonly Student[] };
`,
      'services/api.ts': `import type { Student, StudentsApi } from '../domain/studentsPort';

const BASE_URL = 'https://api.example.com';

export async function fetchStudents(): Promise<Student[]> {
  const res = await fetch(BASE_URL + '/students');
  if (!res.ok) throw new Error('Failed: ' + res.status);
  return res.json() as Promise<Student[]>;
}

export function createHttpStudentsApi(
  baseUrl: string,
  fetcher: typeof fetch = fetch
): StudentsApi {
  void baseUrl;
  void fetcher;
  throw new Error('TODO: implementar createHttpStudentsApi');
}

export function createFakeStudentsApi(initial: readonly Student[]): StudentsApi {
  void initial;
  throw new Error('TODO: implementar createFakeStudentsApi');
}
`,
      'hooks/useStudents.ts': `import { useState } from 'react';
import type { AsyncStudentsState, StudentsApi } from '../domain/studentsPort';

export function useStudents(api: StudentsApi): AsyncStudentsState {
  void api;
  const [state] = useState<AsyncStudentsState>({ status: 'idle' });
  return state;
}
`,
      'App.tsx': `import React, { useMemo } from 'react';
import { createFakeStudentsApi } from './services/api';
import { useStudents } from './hooks/useStudents';

export default function App() {
  const api = useMemo(
    () =>
      createFakeStudentsApi([
        { id: 1, name: 'Martina', grade: '1st', score: 82 },
      ]),
    []
  );
  const state = useStudents(api);
  if (state.status === 'loading' || state.status === 'idle') return <p>Cargando...</p>;
  if (state.status === 'error') return <p role="alert">{state.error}</p>;
  return (
    <ul>
      {state.students.map((s) => (
        <li key={s.id}>{s.name} ({s.score})</li>
      ))}
    </ul>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, waitFor } from '@lab/test';
import { createFakeStudentsApi, createHttpStudentsApi } from './services/api';
import { useStudents } from './hooks/useStudents';
import type { StudentsApi } from './domain/studentsPort';

function Harness({ api }: { api: StudentsApi }) {
  const state = useStudents(api);
  if (state.status === 'loading' || state.status === 'idle') return React.createElement('p', null, 'Cargando...');
  if (state.status === 'error') return React.createElement('p', { role: 'alert' }, state.error);
  return React.createElement('ul', null, state.students.map((s) => React.createElement('li', { key: s.id }, s.name)));
}

describe('Puerto StudentsApi & useStudents (ZIP Ej. 04)', () => {
  it('muestra loading y luego success con fake inyectado', async () => {
    const fake = createFakeStudentsApi([{ id: 1, name: 'Martina', grade: '1st', score: 82 }]);
    const slowApi: StudentsApi = {
      list: () => new Promise((res) => setTimeout(() => void fake.list().then(res), 25)),
      updateScore: fake.updateScore,
    };
    const view = render(React.createElement(Harness, { api: slowApi }));
    await new Promise((r) => setTimeout(r, 5));
    expect(view.getByText('Cargando...')).toBeTruthy();
    await waitFor(() => expect(view.getByText('Martina')).toBeTruthy());
  });

  it('maneja errores de red sin romper UI', async () => {
    const failingApi: StudentsApi = {
      list: () => Promise.reject(new Error('red caída')),
      updateScore: () => Promise.resolve(),
    };
    const view = render(React.createElement(Harness, { api: failingApi }));
    await waitFor(() => expect(view.getByText('red caída')).toBeTruthy());
  });

  it('createHttpStudentsApi propaga URL, método PATCH y AbortSignal al fetcher', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const mockFetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return { ok: true, status: 200, json: async () => [] } as unknown as Response;
    }) as typeof fetch;
    const http = createHttpStudentsApi('https://edu.test', mockFetch);
    await http.list();
    await http.updateScore(7, 99);
    expect(calls[0].url).toBe('https://edu.test/students');
    expect(calls[1].url).toBe('https://edu.test/students/7');
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/studentsPort.ts': `export interface Student {
  readonly id: number;
  readonly name: string;
  readonly grade: string;
  readonly score: number;
}

export interface StudentsApi {
  list(signal?: AbortSignal): Promise<Student[]>;
  updateScore(id: number, score: number): Promise<void>;
}

export type AsyncStudentsState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'success'; students: readonly Student[] };
`,
      'services/api.ts': `import type { Student, StudentsApi } from '../domain/studentsPort';

export function createHttpStudentsApi(
  baseUrl: string,
  fetcher: typeof fetch = fetch
): StudentsApi {
  return {
    async list(signal?: AbortSignal) {
      const res = await fetcher(baseUrl + '/students', { signal });
      if (!res.ok) throw new Error('Failed to fetch students: ' + res.status);
      return res.json() as Promise<Student[]>;
    },
    async updateScore(id: number, score: number) {
      const res = await fetcher(baseUrl + '/students/' + id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score }),
      });
      if (!res.ok) throw new Error('Failed to update score');
    },
  };
}

export function createFakeStudentsApi(initial: readonly Student[]): StudentsApi {
  let students: Student[] = initial.map((s) => ({ ...s }));
  return {
    async list(signal?: AbortSignal) {
      if (signal?.aborted) throw new Error('Aborted');
      return students.map((s) => ({ ...s }));
    },
    async updateScore(id: number, score: number) {
      students = students.map((s) => (s.id === id ? { ...s, score } : s));
    },
  };
}
`,
      'hooks/useStudents.ts': `import { useEffect, useState } from 'react';
import type { AsyncStudentsState, StudentsApi } from '../domain/studentsPort';

export function useStudents(api: StudentsApi): AsyncStudentsState {
  const [state, setState] = useState<AsyncStudentsState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    api
      .list(controller.signal)
      .then((students) => {
        if (!controller.signal.aborted) {
          setState({ status: 'success', students });
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const msg = err instanceof Error ? err.message : 'Error desconocido';
        setState({ status: 'error', error: msg });
      });
    return () => controller.abort();
  }, [api]);

  return state;
}
`,
      'App.tsx': `import React, { useMemo } from 'react';
import { createFakeStudentsApi } from './services/api';
import { useStudents } from './hooks/useStudents';

export default function App() {
  const api = useMemo(
    () =>
      createFakeStudentsApi([
        { id: 1, name: 'Martina', grade: '1st', score: 82 },
      ]),
    []
  );
  const state = useStudents(api);
  if (state.status === 'loading' || state.status === 'idle') return <p>Cargando...</p>;
  if (state.status === 'error') return <p role="alert">{state.error}</p>;
  return (
    <ul>
      {state.students.map((s) => (
        <li key={s.id}>{s.name} ({s.score})</li>
      ))}
    </ul>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, waitFor } from '@lab/test';
import { createFakeStudentsApi, createHttpStudentsApi } from './services/api';
import { useStudents } from './hooks/useStudents';
import type { StudentsApi } from './domain/studentsPort';

function Harness({ api }: { api: StudentsApi }) {
  const state = useStudents(api);
  if (state.status === 'loading' || state.status === 'idle') return React.createElement('p', null, 'Cargando...');
  if (state.status === 'error') return React.createElement('p', { role: 'alert' }, state.error);
  return React.createElement('ul', null, state.students.map((s) => React.createElement('li', { key: s.id }, s.name)));
}

describe('Puerto StudentsApi & useStudents (ZIP Ej. 04)', () => {
  it('muestra loading y luego success con fake inyectado', async () => {
    const fake = createFakeStudentsApi([{ id: 1, name: 'Martina', grade: '1st', score: 82 }]);
    const slowApi: StudentsApi = {
      list: () => new Promise((res) => setTimeout(() => void fake.list().then(res), 25)),
      updateScore: fake.updateScore,
    };
    const view = render(React.createElement(Harness, { api: slowApi }));
    await new Promise((r) => setTimeout(r, 5));
    expect(view.getByText('Cargando...')).toBeTruthy();
    await waitFor(() => expect(view.getByText('Martina')).toBeTruthy());
  });

  it('maneja errores de red sin romper UI', async () => {
    const failingApi: StudentsApi = {
      list: () => Promise.reject(new Error('red caída')),
      updateScore: () => Promise.resolve(),
    };
    const view = render(React.createElement(Harness, { api: failingApi }));
    await waitFor(() => expect(view.getByText('red caída')).toBeTruthy());
  });

  it('createHttpStudentsApi propaga URL, método PATCH y AbortSignal al fetcher', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const mockFetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return { ok: true, status: 200, json: async () => [] } as unknown as Response;
    }) as typeof fetch;
    const http = createHttpStudentsApi('https://edu.test', mockFetch);
    await http.list();
    await http.updateScore(7, 99);
    expect(calls[0].url).toBe('https://edu.test/students');
    expect(calls[1].url).toBe('https://edu.test/students/7');
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { createFakeStudentsApi } from './services/api';

describe('Hidden Checks Reto 14', () => {
  it('createFakeStudentsApi actualiza nota y no comparte referencia mutable', async () => {
    const api = createFakeStudentsApi([{ id: 1, name: 'Pol', grade: '1st', score: 40 }]);
    await api.updateScore(1, 95);
    const list = await api.list();
    expect(list[0].score).toBe(95);
  });
});`,
    rubric: [
      { id: 'r14-port', label: 'Puerto StudentsApi e inversión de dependencias limpia', weight: 35 },
      { id: 'r14-abort', label: 'Cancelación AbortController y estado discriminado', weight: 30 },
      { id: 'r14-fake', label: 'Adaptador HTTP + Fake para tests sin red', weight: 20 },
      { id: 'r14-arch', label: 'Frontera domain/ y cero any', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q14-1',
        question: '¿Por qué es mejor invertir la dependencia con una interfaz `StudentsApi` que abusar de `vi.mock`?',
        keyPoints: ['Acoplamiento bajo', 'Contratos verificados por TS', 'Mismo fake sirve para Storybook/offline/tests'],
        sampleAnswer: 'Invertir dependencias evita acoplar tests a rutas internas de módulos; TS valida el contrato del fake y permite intercambiar HTTP por memoria en tests o modo offline.',
      },
      {
        id: 'q14-2',
        question: '¿Qué ventaja tiene pasar `AbortSignal` frente a solo usar un flag `cancelled = true`?',
        keyPoints: ['Cancela realmente la petición en vuelo', 'Ahorra ancho de banda y evita parseo JSON inútil'],
        sampleAnswer: 'El flag booleano solo ignora el resultado en memoria; AbortController además aborta la conexión HTTP en curso liberando sockets y CPU.',
      },
    ],
  },

  // =========================================================================
  // 15. [ZIP 05 — Debugging] Test Roto sin Debilitar Aserciones
  // =========================================================================
  {
    id: 'zip-broken-counter-regression',
    number: 15,
    title: 'Depuración de Test Roto: Regla de Negocio Counter >= 0 (ZIP Ej. 05)',
    level: 'basico',
    mode: 'a-mano',
    estimatedMinutes: 15,
    readingSeconds: 30,
    competencies: ['testing', 'tsEstricto', 'cleanArchitecture'],
    summary:
      'Un compañero rompió `Counter.tsx` permitiendo valores negativos y causando stale closures. Corrige el componente sin debilitar el test.',
    brief:
      'Reconciliación directa del Ejercicio 05 del ZIP (donde `CounterBuggy` tenía otro nombre distinto al test): el componente `components/Counter.tsx` usa `setCount(count - 1)` y permite bajar a `-1`, rompiendo el test de regresión que protege la regla "el contador NUNCA baja de 0". Corrige la lógica usando `clampCounter` puro en `domain/counterRules.ts` y actualizadores funcionales `setCount((c) => ...)` sin modificar `suite.test.ts`.',
    acceptanceCriteria: [
      'Regla de negocio inviolable: el contador nunca baja de 0.',
      'Actualizadores funcionales `setCount((c) => ...)` para resistir múltiples clics en el mismo batch.',
      'Lógica pura extraída en `domain/counterRules.ts` (`incrementCount`, `decrementCount`).',
      'No debilitar ninguna aserción en `suite.test.ts`.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade tope máximo configurable `max = 10` sin romper el mínimo 0.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    bugsDocumented: [
      { id: 'b15-1', file: 'components/Counter.tsx', description: 'Permite valores negativos por debajo de 0 al decrementar.' },
      { id: 'b15-2', file: 'components/Counter.tsx', description: 'Usa `setCount(count + 1)` en lugar de forma funcional `(c) => ...`, fallando ante actualizaciones en lote.' },
    ],
    starterFiles: {
      'domain/counterRules.ts': `export function incrementCount(current: number): number {
  return current + 1;
}

export function decrementCount(current: number): number {
  // BUG: permite negativos
  return current - 1;
}
`,
      'components/Counter.tsx': `import React, { useState } from 'react';

// BUG: permite bajar de 0 y sufre stale closures en múltiples clics en batch
export function Counter() {
  const [count, setCount] = useState(0);
  return (
    <div>
      <span data-testid="count">{count}</span>
      <button type="button" onClick={() => setCount(count + 1)}>
        +
      </button>
      <button type="button" onClick={() => setCount(count - 1)}>
        -
      </button>
    </div>
  );
}
`,
      'App.tsx': `import React from 'react';
import { Counter } from './components/Counter';

export default function App() {
  return <Counter />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent } from '@lab/test';
import { Counter } from './components/Counter';

describe('Counter Regresión (ZIP Ej. 05)', () => {
  it('incrementa de forma fiable incluso con clics en el mismo ciclo', async () => {
    const view = render(React.createElement(Counter));
    await new Promise((r) => setTimeout(r, 20));
    const plus = view.getByText('+');
    fireEvent.click(plus);
    fireEvent.click(plus);
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('count').textContent).toBe('2');
  });

  it('NUNCA baja de 0 (regla de negocio protegida)', async () => {
    const view = render(React.createElement(Counter));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByText('-'));
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('count').textContent).toBe('0');
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/counterRules.ts': `export function incrementCount(current: number): number {
  return current + 1;
}

export function decrementCount(current: number): number {
  return Math.max(0, current - 1);
}
`,
      'components/Counter.tsx': `import React, { useState } from 'react';
import { decrementCount, incrementCount } from '../domain/counterRules';

export function Counter() {
  const [count, setCount] = useState(0);
  return (
    <div>
      <span data-testid="count">{count}</span>
      <button type="button" onClick={() => setCount((c) => incrementCount(c))}>
        +
      </button>
      <button type="button" onClick={() => setCount((c) => decrementCount(c))}>
        -
      </button>
    </div>
  );
}
`,
      'App.tsx': `import React from 'react';
import { Counter } from './components/Counter';

export default function App() {
  return <Counter />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent } from '@lab/test';
import { Counter } from './components/Counter';

describe('Counter Regresión (ZIP Ej. 05)', () => {
  it('incrementa de forma fiable incluso con clics en el mismo ciclo', async () => {
    const view = render(React.createElement(Counter));
    await new Promise((r) => setTimeout(r, 20));
    const plus = view.getByText('+');
    fireEvent.click(plus);
    fireEvent.click(plus);
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('count').textContent).toBe('2');
  });

  it('NUNCA baja de 0 (regla de negocio protegida)', async () => {
    const view = render(React.createElement(Counter));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByText('-'));
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('count').textContent).toBe('0');
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { decrementCount, incrementCount } from './domain/counterRules';

describe('Hidden Checks Reto 15', () => {
  it('decrementCount nunca devuelve negativo aunque reciba 0 o negativo', () => {
    expect(decrementCount(0)).toBe(0);
    expect(decrementCount(-4)).toBe(0);
    expect(incrementCount(2)).toBe(3);
  });
});`,
    rubric: [
      { id: 'r15-clamp', label: 'Regla de negocio >= 0 respetada sin tocar el test', weight: 45 },
      { id: 'r15-fn', label: 'Actualización funcional setCount(c => ...)', weight: 35 },
      { id: 'r15-pure', label: 'Extracción pura a domain/counterRules.ts', weight: 20 },
    ],
    oralQuestions: [
      {
        id: 'q15-1',
        question: 'Si un test empieza a fallar tras cambiar un componente, ¿cuál es el criterio para decidir si cambiar el código o el test?',
        keyPoints: ['Leer qué invariante o regla de negocio protege', 'Solo actualizar tests si cambió el requisito explícito'],
        sampleAnswer: 'El test documenta un contrato de negocio. Si no hubo cambio de requisito sino una regresión introducida en el componente, se corrige el código sin debilitar el test.',
      },
      {
        id: 'q15-2',
        question: '¿Por qué falla `setCount(count + 1)` si se invoca dos veces en el mismo tick?',
        keyPoints: ['Batching automático en React 18/19', 'Closure captura el mismo valor de count durante el render'],
        sampleAnswer: 'Ambas llamadas leen el mismo `count` del closure del render actual antes de re-renderizar; usar `(c) => c + 1` encola transformaciones sobre el valor más reciente.',
      },
    ],
  },

  // =========================================================================
  // 16. [Básico/Medium] API REST Tipada (DTO, Generics, Guards, unknown, Paginación)
  // =========================================================================
  {
    id: 'typed-rest-api-layer',
    number: 16,
    title: 'API REST Tipada: DTO, Validación Runtime & Respuestas Parciales',
    level: 'medium',
    mode: 'a-mano',
    estimatedMinutes: 35,
    readingSeconds: 60,
    competencies: ['tsEstricto', 'cleanArchitecture', 'asincronia', 'testing'],
    summary:
      'Construye una capa tipada de consumo API REST con genéricos, type guards en runtime, gestión de errores `unknown`, paginación y respuestas parciales tolerantes a fallos.',
    brief:
      'En entornos con backends heterogéneos no puedes confiar en `res.json() as T`. Modela `ApiResult<T>`, `PaginatedResponse<T>` y `PartialBatch<T>` en `domain/apiContract.ts`, implementa validación runtime con type guards sin `any`, normaliza errores `unknown` en `normalizeApiError(err)` y crea `services/restClient.ts` con tests para DTO válido, corrupto, error HTTP y respuestas parciales.',
    acceptanceCriteria: [
      'Genéricos `parsePaginatedResponse<T>(raw, itemGuard)` validan estructura y elementos en runtime.',
      'Errores `unknown` convertidos a unión discriminada `ApiError` (`network` | `http` | `validation` | `unknown`).',
      '`parsePartialBatch<T>` separa registros válidos de corruptos sin abortar toda la página.',
      'Cero `any` y cobertura de casos negativos en `suite.test.ts`.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade parámetro `retryCount` con política que reintente solo errores `network` o `http >= 500`, nunca `400/validation`.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/apiContract.ts': `export interface StudentDto {
  readonly id: string;
  readonly fullName: string;
  readonly grade: number;
}

export interface PaginatedResponse<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
  readonly total: number;
}

export interface PartialBatch<T> {
  readonly valid: readonly T[];
  readonly rejectedCount: number;
}

export type ApiError =
  | { readonly kind: 'http'; readonly status: number; readonly message: string }
  | { readonly kind: 'validation'; readonly message: string }
  | { readonly kind: 'network'; readonly message: string }
  | { readonly kind: 'unknown'; readonly message: string };

export type ApiResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: ApiError };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isStudentDto(value: unknown): value is StudentDto {
  // TODO: valida en runtime id string no vacío, fullName string, grade number finito
  void value;
  return false;
}

export function normalizeUnknownError(err: unknown): ApiError {
  // TODO: convierte unknown sin usar any
  void err;
  return { kind: 'unknown', message: 'Error' };
}

export function parsePartialBatch<T>(
  rawList: unknown,
  guard: (item: unknown) => item is T
): ApiResult<PartialBatch<T>> {
  // TODO: valida que rawList sea array y separa válidos de rechazados
  void guard;
  void rawList;
  return { ok: false, error: { kind: 'validation', message: 'No implementado' } };
}
`,
      'services/restClient.ts': `import {
  isRecord,
  normalizeUnknownError,
  parsePartialBatch,
  type ApiResult,
  type PaginatedResponse,
  type PartialBatch,
} from '../domain/apiContract';

export interface HttpFetcher {
  getJson(url: string, signal?: AbortSignal): Promise<{ ok: boolean; status: number; body: unknown }>;
}

export async function fetchPaginatedPartial<T>(
  client: HttpFetcher,
  url: string,
  guard: (item: unknown) => item is T,
  signal?: AbortSignal
): Promise<ApiResult<PaginatedResponse<T> & { rejectedCount: number }>> {
  // TODO: invoca client.getJson, maneja status !ok, valida respuesta y retorna PartialBatch paginado
  void client;
  void url;
  void guard;
  void signal;
  void isRecord;
  void normalizeUnknownError;
  void parsePartialBatch;
  return { ok: false, error: { kind: 'unknown', message: 'TODO' } };
}

export type { PartialBatch };
`,
      'App.tsx': `import React from 'react';
import { isStudentDto, parsePartialBatch } from './domain/apiContract';

export default function App() {
  const sample = parsePartialBatch(
    [{ id: '1', fullName: 'Ada', grade: 4 }, { id: 99, fullName: 'Corrupt' }],
    isStudentDto
  );
  return (
    <main>
      <h2>API REST Tipada</h2>
      <div data-testid="summary">
        {sample.ok
          ? 'Válidos: ' + sample.data.valid.length + ' / Rechazados: ' + sample.data.rejectedCount
          : sample.error.message}
      </div>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { isStudentDto, normalizeUnknownError, parsePartialBatch } from './domain/apiContract';
import { fetchPaginatedPartial } from './services/restClient';

describe('API REST Tipada (Reto 16)', () => {
  it('valida DTO y separa respuestas parciales sin abortar', () => {
    const parsed = parsePartialBatch(
      [{ id: 's1', fullName: 'Lia', grade: 5 }, { id: '', fullName: 'Bad', grade: 2 }, null],
      isStudentDto
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.valid).toHaveLength(1);
      expect(parsed.data.rejectedCount).toBe(2);
    }
  });

  it('normaliza errores unknown de red o HTTP 500', async () => {
    expect(normalizeUnknownError(new Error('timeout')).kind).toBe('network');
    const res = await fetchPaginatedPartial(
      { getJson: async () => ({ ok: false, status: 503, body: null }) },
      '/students',
      isStudentDto
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.kind).toBe('http');
  });

  it('decodifica página válida con cursor siguiente', async () => {
    const res = await fetchPaginatedPartial(
      {
        getJson: async () => ({
          ok: true,
          status: 200,
          body: { items: [{ id: 's2', fullName: 'Marc', grade: 3 }], nextCursor: 'c2', total: 10 },
        }),
      },
      '/students?cursor=c1',
      isStudentDto
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.nextCursor).toBe('c2');
      expect(res.data.items).toHaveLength(1);
    }
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/apiContract.ts': `export interface StudentDto {
  readonly id: string;
  readonly fullName: string;
  readonly grade: number;
}

export interface PaginatedResponse<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
  readonly total: number;
}

export interface PartialBatch<T> {
  readonly valid: readonly T[];
  readonly rejectedCount: number;
}

export type ApiError =
  | { readonly kind: 'http'; readonly status: number; readonly message: string }
  | { readonly kind: 'validation'; readonly message: string }
  | { readonly kind: 'network'; readonly message: string }
  | { readonly kind: 'unknown'; readonly message: string };

export type ApiResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: ApiError };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isStudentDto(value: unknown): value is StudentDto {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id.trim().length > 0 &&
    typeof value.fullName === 'string' &&
    value.fullName.trim().length > 0 &&
    typeof value.grade === 'number' &&
    Number.isFinite(value.grade)
  );
}

export function normalizeUnknownError(err: unknown): ApiError {
  if (err instanceof Error) {
    return { kind: 'network', message: err.message };
  }
  if (typeof err === 'string' && err.trim().length > 0) {
    return { kind: 'unknown', message: err };
  }
  return { kind: 'unknown', message: 'Error desconocido en petición API' };
}

export function parsePartialBatch<T>(
  rawList: unknown,
  guard: (item: unknown) => item is T
): ApiResult<PartialBatch<T>> {
  if (!Array.isArray(rawList)) {
    return {
      ok: false,
      error: { kind: 'validation', message: 'Se esperaba un array de registros' },
    };
  }
  const valid: T[] = [];
  let rejectedCount = 0;
  for (const item of rawList) {
    if (guard(item)) valid.push(item);
    else rejectedCount += 1;
  }
  return { ok: true, data: { valid, rejectedCount } };
}
`,
      'services/restClient.ts': `import {
  isRecord,
  normalizeUnknownError,
  parsePartialBatch,
  type ApiResult,
  type PaginatedResponse,
  type PartialBatch,
} from '../domain/apiContract';

export interface HttpFetcher {
  getJson(url: string, signal?: AbortSignal): Promise<{ ok: boolean; status: number; body: unknown }>;
}

export async function fetchPaginatedPartial<T>(
  client: HttpFetcher,
  url: string,
  guard: (item: unknown) => item is T,
  signal?: AbortSignal
): Promise<ApiResult<PaginatedResponse<T> & { rejectedCount: number }>> {
  try {
    const res = await client.getJson(url, signal);
    if (!res.ok) {
      return {
        ok: false,
        error: { kind: 'http', status: res.status, message: 'HTTP ' + res.status },
      };
    }
    if (!isRecord(res.body)) {
      return {
        ok: false,
        error: { kind: 'validation', message: 'Payload JSON inválido' },
      };
    }
    const batch = parsePartialBatch(res.body.items, guard);
    if (!batch.ok) return batch;
    const nextCursor =
      typeof res.body.nextCursor === 'string' ? res.body.nextCursor : null;
    const total =
      typeof res.body.total === 'number' && Number.isFinite(res.body.total)
        ? res.body.total
        : batch.data.valid.length;

    return {
      ok: true,
      data: {
        items: batch.data.valid,
        nextCursor,
        total,
        rejectedCount: batch.data.rejectedCount,
      },
    };
  } catch (err: unknown) {
    return { ok: false, error: normalizeUnknownError(err) };
  }
}

export type { PartialBatch };
`,
      'App.tsx': `import React from 'react';
import { isStudentDto, parsePartialBatch } from './domain/apiContract';

export default function App() {
  const sample = parsePartialBatch(
    [{ id: '1', fullName: 'Ada', grade: 4 }, { id: 99, fullName: 'Corrupt' }],
    isStudentDto
  );
  return (
    <main>
      <h2>API REST Tipada</h2>
      <div data-testid="summary">
        {sample.ok
          ? 'Válidos: ' + sample.data.valid.length + ' / Rechazados: ' + sample.data.rejectedCount
          : sample.error.message}
      </div>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { isStudentDto, normalizeUnknownError, parsePartialBatch } from './domain/apiContract';
import { fetchPaginatedPartial } from './services/restClient';

describe('API REST Tipada (Reto 16)', () => {
  it('valida DTO y separa respuestas parciales sin abortar', () => {
    const parsed = parsePartialBatch(
      [{ id: 's1', fullName: 'Lia', grade: 5 }, { id: '', fullName: 'Bad', grade: 2 }, null],
      isStudentDto
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.valid).toHaveLength(1);
      expect(parsed.data.rejectedCount).toBe(2);
    }
  });

  it('normaliza errores unknown de red o HTTP 500', async () => {
    expect(normalizeUnknownError(new Error('timeout')).kind).toBe('network');
    const res = await fetchPaginatedPartial(
      { getJson: async () => ({ ok: false, status: 503, body: null }) },
      '/students',
      isStudentDto
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.kind).toBe('http');
  });

  it('decodifica página válida con cursor siguiente', async () => {
    const res = await fetchPaginatedPartial(
      {
        getJson: async () => ({
          ok: true,
          status: 200,
          body: { items: [{ id: 's2', fullName: 'Marc', grade: 3 }], nextCursor: 'c2', total: 10 },
        }),
      },
      '/students?cursor=c1',
      isStudentDto
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.nextCursor).toBe('c2');
      expect(res.data.items).toHaveLength(1);
    }
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { isStudentDto, parsePartialBatch } from './domain/apiContract';
import { fetchPaginatedPartial } from './services/restClient';

describe('Hidden Checks Reto 16', () => {
  it('rechaza body no-array con validation', () => {
    const res = parsePartialBatch({ oops: true }, isStudentDto);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.kind).toBe('validation');
  });
  it('captura excepciones lanzadas por fetcher', async () => {
    const res = await fetchPaginatedPartial(
      { getJson: async () => { throw 'string-err'; } },
      '/x',
      isStudentDto
    );
    expect(res.ok).toBe(false);
  });
});`,
    rubric: [
      { id: 'r16-guards', label: 'Type guards runtime sin casts any', weight: 30 },
      { id: 'r16-err', label: 'Normalización exhaustiva de errores unknown', weight: 25 },
      { id: 'r16-partial', label: 'Paginación y tolerancia a respuestas parciales', weight: 30 },
      { id: 'r16-arch', label: 'Separación domain/services y tests', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q16-1',
        question: '¿Por qué `res.json() as Promise<Student[]>` es peligroso en TypeScript de producción?',
        keyPoints: ['TS borra tipos en runtime', 'Campos renombrados o null provocan crashes tardíos en UI'],
        sampleAnswer: 'Un cast no valida nada en tiempo de ejecución. Un type guard en la frontera detecta contratos rotos del backend antes de propagar `undefined` al árbol React.',
      },
      {
        id: 'q16-2',
        question: '¿Cómo decides si descartar elementos corruptos (`PartialBatch`) o fallar toda la petición?',
        keyPoints: ['Criticidad financiera vs catálogo', 'Observabilidad/telemetría sobre rejectedCount'],
        sampleAnswer: 'En listados no críticos aislar ítems inválidos con telemetría evita dejar la pantalla en blanco; en transacciones contables o permisos se exige fallo atómico.',
      },
    ],
  },

  // =========================================================================
  // 17. [Medium] Dynamic Form Builder (Discriminated Fields, Dependencias, A11y)
  // =========================================================================
  {
    id: 'dynamic-form-builder',
    number: 17,
    title: 'Dynamic Form Builder: Campos Discriminados, Dependencias & A11y',
    level: 'medium',
    mode: 'a-mano',
    estimatedMinutes: 40,
    readingSeconds: 60,
    competencies: ['tsEstricto', 'cleanArchitecture', 'testing'],
    summary:
      'Construye un motor de formularios dinámicos con tipos discriminados (`text`, `number`, `select`, `checkbox`), reglas dependientes entre campos, errores tipados, accesibilidad y persistencia.',
    brief:
      'Implementa en `domain/formSchema.ts` los tipos discriminados `FieldDescriptor`, el cálculo de campos visibles (`getVisibleFields(schema, values)`), la validación por campo (`validateFormValues(schema, values)`) excluyendo campos ocultos por dependencias, y renderiza controles accesibles (`label`/`htmlFor`, `aria-invalid`, `role="alert"`) en `components/DynamicForm.tsx`.',
    acceptanceCriteria: [
      'Unión discriminada `FieldDescriptor` (`text | number | select | checkbox`) con `visibleWhen` opcional.',
      'Solo se validan campos visibles según dependencias activas.',
      'Valores iniciales tipados (`FormValues`) y errores tipados por id (`FormErrors`).',
      'Asociación `htmlFor`/`id`, `aria-invalid` y mensajes de error accesibles + persistencia serializable.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade método `serializeDraft` / `hydrateDraft` que ignore claves obsoletas fuera del schema actual.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/formSchema.ts': `export type FormFieldValue = string | number | boolean;
export type FormValues = Record<string, FormFieldValue>;
export type FormErrors = Record<string, string>;

export interface FieldVisibilityRule {
  readonly dependsOn: string;
  readonly equals: FormFieldValue;
}

interface BaseField {
  readonly id: string;
  readonly label: string;
  readonly required?: boolean;
  readonly visibleWhen?: FieldVisibilityRule;
}

export type FieldDescriptor =
  | (BaseField & { readonly kind: 'text'; readonly minLength?: number })
  | (BaseField & { readonly kind: 'number'; readonly min?: number; readonly max?: number })
  | (BaseField & { readonly kind: 'select'; readonly options: readonly string[] })
  | (BaseField & { readonly kind: 'checkbox' });

export function buildInitialValues(schema: readonly FieldDescriptor[]): FormValues {
  // TODO: valores por defecto según kind
  void schema;
  return {};
}

export function getVisibleFields(
  schema: readonly FieldDescriptor[],
  values: FormValues
): FieldDescriptor[] {
  // TODO: filtra por visibleWhen
  void values;
  return [...schema];
}

export function validateFormValues(
  schema: readonly FieldDescriptor[],
  values: FormValues
): FormErrors {
  // TODO: valida solo campos visibles según tipo y reglas
  void schema;
  void values;
  return {};
}
`,
      'components/DynamicForm.tsx': `import React, { useState } from 'react';
import {
  buildInitialValues,
  getVisibleFields,
  validateFormValues,
  type FieldDescriptor,
  type FormErrors,
  type FormValues,
} from '../domain/formSchema';

interface DynamicFormProps {
  schema: readonly FieldDescriptor[];
  onSubmitValid: (values: FormValues) => void;
}

export const DynamicForm: React.FC<DynamicFormProps> = ({ schema, onSubmitValid }) => {
  const [values, setValues] = useState<FormValues>(() => buildInitialValues(schema));
  const [errors, setErrors] = useState<FormErrors>({});
  const visible = getVisibleFields(schema, values);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors = validateFormValues(schema, values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) onSubmitValid(values);
  };

  return (
    <form onSubmit={handleSubmit}>
      {visible.map((field) => (
        <div key={field.id}>
          <label htmlFor={field.id}>{field.label}</label>
          <input
            id={field.id}
            aria-invalid={Boolean(errors[field.id])}
            value={String(values[field.id] ?? '')}
            onChange={(ev) => setValues((v) => ({ ...v, [field.id]: ev.target.value }))}
          />
          {errors[field.id] && <span role="alert">{errors[field.id]}</span>}
        </div>
      ))}
      <button type="submit">Guardar</button>
    </form>
  );
};
`,
      'App.tsx': `import React, { useState } from 'react';
import { DynamicForm } from './components/DynamicForm';
import type { FieldDescriptor, FormValues } from './domain/formSchema';

const SCHEMA: readonly FieldDescriptor[] = [
  { id: 'name', label: 'Nombre', kind: 'text', required: true, minLength: 2 },
  { id: 'hasNeeds', label: 'Adaptación curricular', kind: 'checkbox' },
  {
    id: 'supportNotes',
    label: 'Detalle de apoyo',
    kind: 'text',
    required: true,
    visibleWhen: { dependsOn: 'hasNeeds', equals: true },
  },
];

export default function App() {
  const [saved, setSaved] = useState<FormValues | null>(null);
  return (
    <main>
      <DynamicForm schema={SCHEMA} onSubmitValid={setSaved} />
      {saved && <pre data-testid="saved">{JSON.stringify(saved)}</pre>}
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import {
  buildInitialValues,
  getVisibleFields,
  validateFormValues,
  type FieldDescriptor,
} from './domain/formSchema';

const SCHEMA: readonly FieldDescriptor[] = [
  { id: 'name', label: 'Nombre', kind: 'text', required: true, minLength: 3 },
  { id: 'age', label: 'Edad', kind: 'number', min: 6, max: 12 },
  { id: 'needs', label: 'Apoyo', kind: 'checkbox' },
  { id: 'plan', label: 'Plan', kind: 'text', required: true, visibleWhen: { dependsOn: 'needs', equals: true } },
];

describe('Dynamic Form Builder (Reto 17)', () => {
  it('calcula valores iniciales y visibilidad condicional', () => {
    const init = buildInitialValues(SCHEMA);
    expect(init.needs).toBe(false);
    expect(getVisibleFields(SCHEMA, init).map((f) => f.id)).toEqual(['name', 'age', 'needs']);
    expect(getVisibleFields(SCHEMA, { ...init, needs: true }).map((f) => f.id)).toContain('plan');
  });

  it('no exige campos ocultos por dependencia y valida rangos numéricos', () => {
    const errsHidden = validateFormValues(SCHEMA, { name: 'Ana', age: 8, needs: false, plan: '' });
    expect(errsHidden.plan).toBeUndefined();
    expect(Object.keys(errsHidden)).toHaveLength(0);

    const errsVisible = validateFormValues(SCHEMA, { name: 'A', age: 20, needs: true, plan: '' });
    expect(errsVisible.name).toBeDefined();
    expect(errsVisible.age).toBeDefined();
    expect(errsVisible.plan).toBeDefined();
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/formSchema.ts': `export type FormFieldValue = string | number | boolean;
export type FormValues = Record<string, FormFieldValue>;
export type FormErrors = Record<string, string>;

export interface FieldVisibilityRule {
  readonly dependsOn: string;
  readonly equals: FormFieldValue;
}

interface BaseField {
  readonly id: string;
  readonly label: string;
  readonly required?: boolean;
  readonly visibleWhen?: FieldVisibilityRule;
}

export type FieldDescriptor =
  | (BaseField & { readonly kind: 'text'; readonly minLength?: number })
  | (BaseField & { readonly kind: 'number'; readonly min?: number; readonly max?: number })
  | (BaseField & { readonly kind: 'select'; readonly options: readonly string[] })
  | (BaseField & { readonly kind: 'checkbox' });

export function buildInitialValues(schema: readonly FieldDescriptor[]): FormValues {
  const out: FormValues = {};
  for (const field of schema) {
    switch (field.kind) {
      case 'checkbox':
        out[field.id] = false;
        break;
      case 'number':
        out[field.id] = field.min ?? 0;
        break;
      case 'select':
        out[field.id] = field.options[0] ?? '';
        break;
      case 'text':
        out[field.id] = '';
        break;
    }
  }
  return out;
}

export function getVisibleFields(
  schema: readonly FieldDescriptor[],
  values: FormValues
): FieldDescriptor[] {
  return schema.filter((f) => {
    if (!f.visibleWhen) return true;
    return values[f.visibleWhen.dependsOn] === f.visibleWhen.equals;
  });
}

function validateSingleField(field: FieldDescriptor, val: FormFieldValue | undefined): string | null {
  if (field.kind === 'checkbox') {
    if (field.required && val !== true) return 'Obligatorio';
    return null;
  }
  if (field.kind === 'number') {
    const num = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(num)) return 'Número inválido';
    if (field.min !== undefined && num < field.min) return 'Mínimo ' + field.min;
    if (field.max !== undefined && num > field.max) return 'Máximo ' + field.max;
    return null;
  }
  const str = String(val ?? '').trim();
  if (field.required && str.length === 0) return 'Campo obligatorio';
  if (field.kind === 'text' && field.minLength && str.length < field.minLength) {
    return 'Mínimo ' + field.minLength + ' caracteres';
  }
  return null;
}

export function validateFormValues(
  schema: readonly FieldDescriptor[],
  values: FormValues
): FormErrors {
  const errors: FormErrors = {};
  for (const field of getVisibleFields(schema, values)) {
    const err = validateSingleField(field, values[field.id]);
    if (err) errors[field.id] = err;
  }
  return errors;
}
`,
      'components/DynamicFieldControl.tsx': `import React from 'react';
import type { FieldDescriptor, FormFieldValue } from '../domain/formSchema';

interface ControlProps {
  field: FieldDescriptor;
  value: FormFieldValue | undefined;
  error?: string;
  onChange: (val: FormFieldValue) => void;
}

export const DynamicFieldControl: React.FC<ControlProps> = ({ field, value, error, onChange }) => {
  if (field.kind === 'checkbox') {
    return (
      <input
        id={field.id}
        type="checkbox"
        aria-invalid={Boolean(error)}
        checked={Boolean(value)}
        onChange={(e) => onChange(e.target.checked)}
      />
    );
  }
  if (field.kind === 'select') {
    return (
      <select
        id={field.id}
        aria-invalid={Boolean(error)}
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value)}
      >
        {field.options.map((o) => (
          <option key={o} value={o}>{o}</option>
        ))}
      </select>
    );
  }
  return (
    <input
      id={field.id}
      type={field.kind === 'number' ? 'number' : 'text'}
      aria-invalid={Boolean(error)}
      value={String(value ?? '')}
      onChange={(e) => onChange(field.kind === 'number' ? Number(e.target.value) : e.target.value)}
    />
  );
};
`,
      'components/DynamicForm.tsx': `import React, { useState } from 'react';
import {
  buildInitialValues,
  getVisibleFields,
  validateFormValues,
  type FieldDescriptor,
  type FormErrors,
  type FormValues,
} from '../domain/formSchema';
import { DynamicFieldControl } from './DynamicFieldControl';

interface DynamicFormProps {
  schema: readonly FieldDescriptor[];
  onSubmitValid: (values: FormValues) => void;
}

export const DynamicForm: React.FC<DynamicFormProps> = ({ schema, onSubmitValid }) => {
  const [values, setValues] = useState<FormValues>(() => buildInitialValues(schema));
  const [errors, setErrors] = useState<FormErrors>({});
  const visible = getVisibleFields(schema, values);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors = validateFormValues(schema, values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) onSubmitValid(values);
  };

  return (
    <form onSubmit={handleSubmit}>
      {visible.map((field) => (
        <div key={field.id}>
          <label htmlFor={field.id}>{field.label}</label>
          <DynamicFieldControl
            field={field}
            value={values[field.id]}
            error={errors[field.id]}
            onChange={(val) => setValues((v) => ({ ...v, [field.id]: val }))}
          />
          {errors[field.id] && <span role="alert">{errors[field.id]}</span>}
        </div>
      ))}
      <button type="submit">Guardar</button>
    </form>
  );
};
`,
      'App.tsx': `import React, { useState } from 'react';
import { DynamicForm } from './components/DynamicForm';
import type { FieldDescriptor, FormValues } from './domain/formSchema';

const SCHEMA: readonly FieldDescriptor[] = [
  { id: 'name', label: 'Nombre', kind: 'text', required: true, minLength: 2 },
  { id: 'hasNeeds', label: 'Adaptación curricular', kind: 'checkbox' },
  {
    id: 'supportNotes',
    label: 'Detalle de apoyo',
    kind: 'text',
    required: true,
    visibleWhen: { dependsOn: 'hasNeeds', equals: true },
  },
];

export default function App() {
  const [saved, setSaved] = useState<FormValues | null>(null);
  return (
    <main>
      <DynamicForm schema={SCHEMA} onSubmitValid={setSaved} />
      {saved && <pre data-testid="saved">{JSON.stringify(saved)}</pre>}
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import {
  buildInitialValues,
  getVisibleFields,
  validateFormValues,
  type FieldDescriptor,
} from './domain/formSchema';

const SCHEMA: readonly FieldDescriptor[] = [
  { id: 'name', label: 'Nombre', kind: 'text', required: true, minLength: 3 },
  { id: 'age', label: 'Edad', kind: 'number', min: 6, max: 12 },
  { id: 'needs', label: 'Apoyo', kind: 'checkbox' },
  { id: 'plan', label: 'Plan', kind: 'text', required: true, visibleWhen: { dependsOn: 'needs', equals: true } },
];

describe('Dynamic Form Builder (Reto 17)', () => {
  it('calcula valores iniciales y visibilidad condicional', () => {
    const init = buildInitialValues(SCHEMA);
    expect(init.needs).toBe(false);
    expect(getVisibleFields(SCHEMA, init).map((f) => f.id)).toEqual(['name', 'age', 'needs']);
    expect(getVisibleFields(SCHEMA, { ...init, needs: true }).map((f) => f.id)).toContain('plan');
  });

  it('no exige campos ocultos por dependencia y valida rangos numéricos', () => {
    const errsHidden = validateFormValues(SCHEMA, { name: 'Ana', age: 8, needs: false, plan: '' });
    expect(errsHidden.plan).toBeUndefined();
    expect(Object.keys(errsHidden)).toHaveLength(0);

    const errsVisible = validateFormValues(SCHEMA, { name: 'A', age: 20, needs: true, plan: '' });
    expect(errsVisible.name).toBeDefined();
    expect(errsVisible.age).toBeDefined();
    expect(errsVisible.plan).toBeDefined();
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { buildInitialValues, validateFormValues, type FieldDescriptor } from './domain/formSchema';

describe('Hidden Checks Reto 17', () => {
  it('inicializa select al primer option y valida checkbox requerido', () => {
    const s: FieldDescriptor[] = [
      { id: 'grade', label: 'Curso', kind: 'select', options: ['1st', '2nd'] },
      { id: 'terms', label: 'Acepto', kind: 'checkbox', required: true },
    ];
    const v = buildInitialValues(s);
    expect(v.grade).toBe('1st');
    expect(validateFormValues(s, v).terms).toBeDefined();
  });
});`,
    rubric: [
      { id: 'r17-types', label: 'Unión discriminada de campos y errores tipados', weight: 30 },
      { id: 'r17-deps', label: 'Dependencias visibles/ocultas sin validar ocultos', weight: 30 },
      { id: 'r17-a11y', label: 'Controles accesibles con label, aria-invalid y alert', weight: 25 },
      { id: 'r17-arch', label: 'Separación domain/components y complejidad <= 6', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q17-1',
        question: '¿Cómo evitas mantener estado duplicado cuando un campo condicional pasa de visible a oculto?',
        keyPoints: ['Conservar borrador o limpiar en submit', 'Validar únicamente getVisibleFields'],
        sampleAnswer: 'Calculamos getVisibleFields y validateFormValues de forma pura sobre values; así ocultarlo desactiva su validación inmediatamente y opcionalmente limpiamos campos ocultos justo al serializar el envío.',
      },
      {
        id: 'q17-2',
        question: '¿Qué atributos ARIA mínimos necesita un campo inválido accesible?',
        keyPoints: ['label asociado con htmlFor/id', 'aria-invalid', 'role="alert" o aria-describedby'],
        sampleAnswer: 'Necesita etiqueta programática, aria-invalid=true y el mensaje vinculado mediante aria-describedby o un contenedor role="alert" para que el lector lo anuncie sin mover el foco.',
      },
    ],
  },

  // =========================================================================
  // 18. [Medium/Senior] Role & Permission Engine (RBAC + ABAC puro)
  // =========================================================================
  {
    id: 'role-permission-engine',
    number: 18,
    title: 'Role & Permission Engine: Reglas Puras & Frontera Cliente-Servidor',
    level: 'medium',
    mode: 'a-mano',
    estimatedMinutes: 30,
    readingSeconds: 45,
    competencies: ['tsEstricto', 'cleanArchitecture', 'testing'],
    summary:
      'Diseña un motor RBAC/ABAC puro para `admin`, `teacher`, `student` y `observer` mediante uniones discriminadas, reglas centralizadas y zero-trust frente a claims manipulables en cliente.',
    brief:
      'Crea `domain/permissions.ts` modelando `Actor` (`admin`, `teacher`, `student`, `observer`) y `PermissionRequest` como unión discriminada (`classroom:grade`, `classroom:view`, `analytics:export`, `billing:manage`). La comprobación `authorize(actor, req)` debe verificar propiedad/cohorte (un profesor solo califica su propia clase) y el sistema debe exponer explicación de por qué el servidor revalida todo token.',
    acceptanceCriteria: [
      'Roles exactos: `admin`, `teacher`, `student`, `observer` modelados con tipos literales.',
      'Comprobación centralizada pura `authorize(actor, req)` retornando `{ allowed: true } | { allowed: false; reason: string }`.',
      'ABAC real: `teacher` solo califica alumnos de sus `classroomIds`, `observer` solo lectura sin exportar ni editar.',
      'Tests cubren todos los roles y escaladas de privilegio.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade flag `actor.tokenVerifiedByServer: boolean`; si es false en acciones de escritura, deniega siempre aunque `role === "admin"`.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/permissions.ts': `export type Role = 'admin' | 'teacher' | 'student' | 'observer';

export interface Actor {
  readonly userId: string;
  readonly role: Role;
  readonly classroomIds: readonly string[];
}

export type PermissionRequest =
  | { readonly action: 'classroom:view'; readonly classroomId: string }
  | { readonly action: 'classroom:grade'; readonly classroomId: string; readonly studentId: string }
  | { readonly action: 'analytics:export' }
  | { readonly action: 'billing:manage' };

export type AuthDecision =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: string };

export function authorize(actor: Actor, req: PermissionRequest): AuthDecision {
  // TODO: implementa matriz RBAC/ABAC pura y exhaustiva
  void actor;
  void req;
  return { allowed: false, reason: 'No implementado' };
}

export function can(actor: Actor, req: PermissionRequest): boolean {
  return authorize(actor, req).allowed;
}
`,
      'App.tsx': `import React from 'react';
import { authorize, type Actor } from './domain/permissions';

const SAMPLE_TEACHER: Actor = { userId: 't1', role: 'teacher', classroomIds: ['5A'] };

export default function App() {
  const decision = authorize(SAMPLE_TEACHER, {
    action: 'classroom:grade',
    classroomId: '5B',
    studentId: 's1',
  });
  return (
    <main>
      <h2>Role & Permission Engine</h2>
      <p data-testid="auth-status">
        {decision.allowed ? 'Permitido' : 'Denegado: ' + decision.reason}
      </p>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { authorize, can, type Actor } from './domain/permissions';

const admin: Actor = { userId: 'a1', role: 'admin', classroomIds: [] };
const teacher: Actor = { userId: 't1', role: 'teacher', classroomIds: ['5A'] };
const student: Actor = { userId: 's1', role: 'student', classroomIds: ['5A'] };
const observer: Actor = { userId: 'o1', role: 'observer', classroomIds: ['5A'] };

describe('Role & Permission Engine (Reto 18)', () => {
  it('admin tiene acceso completo excepto reglas específicas inexistentes', () => {
    expect(can(admin, { action: 'billing:manage' })).toBe(true);
    expect(can(admin, { action: 'analytics:export' })).toBe(true);
  });

  it('teacher solo califica sus aulas asignadas', () => {
    expect(can(teacher, { action: 'classroom:grade', classroomId: '5A', studentId: 's1' })).toBe(true);
    expect(can(teacher, { action: 'classroom:grade', classroomId: '5B', studentId: 's1' })).toBe(false);
    expect(can(teacher, { action: 'billing:manage' })).toBe(false);
  });

  it('student solo ve su propia aula y no puede calificar ni exportar', () => {
    expect(can(student, { action: 'classroom:view', classroomId: '5A' })).toBe(true);
    expect(can(student, { action: 'classroom:grade', classroomId: '5A', studentId: 's1' })).toBe(false);
    expect(can(student, { action: 'analytics:export' })).toBe(false);
  });

  it('observer es estrictamente solo lectura', () => {
    expect(can(observer, { action: 'classroom:view', classroomId: '5A' })).toBe(true);
    const d = authorize(observer, { action: 'classroom:grade', classroomId: '5A', studentId: 's1' });
    expect(d.allowed).toBe(false);
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/permissions.ts': `export type Role = 'admin' | 'teacher' | 'student' | 'observer';

export interface Actor {
  readonly userId: string;
  readonly role: Role;
  readonly classroomIds: readonly string[];
}

export type PermissionRequest =
  | { readonly action: 'classroom:view'; readonly classroomId: string }
  | { readonly action: 'classroom:grade'; readonly classroomId: string; readonly studentId: string }
  | { readonly action: 'analytics:export' }
  | { readonly action: 'billing:manage' };

export type AuthDecision =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: string };

const deny = (reason: string): AuthDecision => ({ allowed: false, reason });
const allow = (): AuthDecision => ({ allowed: true });

export function authorize(actor: Actor, req: PermissionRequest): AuthDecision {
  if (actor.role === 'admin') return allow();

  switch (req.action) {
    case 'billing:manage':
      return deny('Solo administrador puede gestionar facturación');
    case 'analytics:export':
      return actor.role === 'teacher'
        ? allow()
        : deny('Solo profesor o administrador exportan analíticas');
    case 'classroom:view':
      return actor.classroomIds.includes(req.classroomId)
        ? allow()
        : deny('Aula fuera del ámbito del usuario');
    case 'classroom:grade':
      return actor.role === 'teacher' && actor.classroomIds.includes(req.classroomId)
        ? allow()
        : deny('Sin permiso para calificar esta aula');
  }
}

export function can(actor: Actor, req: PermissionRequest): boolean {
  return authorize(actor, req).allowed;
}
`,
      'App.tsx': `import React from 'react';
import { authorize, type Actor } from './domain/permissions';

const SAMPLE_TEACHER: Actor = { userId: 't1', role: 'teacher', classroomIds: ['5A'] };

export default function App() {
  const decision = authorize(SAMPLE_TEACHER, {
    action: 'classroom:grade',
    classroomId: '5B',
    studentId: 's1',
  });
  return (
    <main>
      <h2>Role & Permission Engine</h2>
      <p data-testid="auth-status">
        {decision.allowed ? 'Permitido' : 'Denegado: ' + decision.reason}
      </p>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { authorize, can, type Actor } from './domain/permissions';

const admin: Actor = { userId: 'a1', role: 'admin', classroomIds: [] };
const teacher: Actor = { userId: 't1', role: 'teacher', classroomIds: ['5A'] };
const student: Actor = { userId: 's1', role: 'student', classroomIds: ['5A'] };
const observer: Actor = { userId: 'o1', role: 'observer', classroomIds: ['5A'] };

describe('Role & Permission Engine (Reto 18)', () => {
  it('admin tiene acceso completo excepto reglas específicas inexistentes', () => {
    expect(can(admin, { action: 'billing:manage' })).toBe(true);
    expect(can(admin, { action: 'analytics:export' })).toBe(true);
  });

  it('teacher solo califica sus aulas asignadas', () => {
    expect(can(teacher, { action: 'classroom:grade', classroomId: '5A', studentId: 's1' })).toBe(true);
    expect(can(teacher, { action: 'classroom:grade', classroomId: '5B', studentId: 's1' })).toBe(false);
    expect(can(teacher, { action: 'billing:manage' })).toBe(false);
  });

  it('student solo ve su propia aula y no puede calificar ni exportar', () => {
    expect(can(student, { action: 'classroom:view', classroomId: '5A' })).toBe(true);
    expect(can(student, { action: 'classroom:grade', classroomId: '5A', studentId: 's1' })).toBe(false);
    expect(can(student, { action: 'analytics:export' })).toBe(false);
  });

  it('observer es estrictamente solo lectura', () => {
    expect(can(observer, { action: 'classroom:view', classroomId: '5A' })).toBe(true);
    const d = authorize(observer, { action: 'classroom:grade', classroomId: '5A', studentId: 's1' });
    expect(d.allowed).toBe(false);
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { can } from './domain/permissions';

describe('Hidden Checks Reto 18', () => {
  it('deniega classroom:view si classroomId no pertenece al alumno ni observador', () => {
    expect(can({ userId: 's1', role: 'student', classroomIds: ['5A'] }, { action: 'classroom:view', classroomId: '9Z' })).toBe(false);
    expect(can({ userId: 'o1', role: 'observer', classroomIds: [] }, { action: 'classroom:view', classroomId: '5A' })).toBe(false);
  });
});`,
    rubric: [
      { id: 'r18-rbac', label: 'Reglas puras por rol (admin, teacher, student, observer)', weight: 35 },
      { id: 'r18-abac', label: 'Validación de ámbito classroomIds y unión discriminada', weight: 35 },
      { id: 'r18-center', label: 'Comprobación centralizada sin checks dispersos', weight: 15 },
      { id: 'r18-sec', label: 'Conciencia de seguridad cliente vs servidor', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q18-1',
        question: '¿Por qué un sistema de permisos en React es solo UX y nunca seguridad real?',
        keyPoints: ['DevTools / localStorage manipulable', 'Llamadas HTTP directas fuera del cliente', 'Backend debe revalidar JWT/sesión'],
        sampleAnswer: 'Cualquier estado en el navegador (Redux, Context, localStorage) es modificable por el usuario; ocultar botones mejora la UX pero toda autorización real debe cumplirse en el servidor.',
      },
      {
        id: 'q18-2',
        question: '¿Qué ventaja aporta modelar `PermissionRequest` como unión discriminada frente a strings planos tipo `"edit_grade"`?',
        keyPoints: ['Contexto tipado obligatorio por acción', 'Imposible preguntar classroom:grade sin classroomId'],
        sampleAnswer: 'Obliga en compilación a aportar exactamente los datos de contexto que cada acción requiere (por ejemplo classroomId), impidiendo comprobaciones ambiguas o sin alcance.',
      },
    ],
  },

  // =========================================================================
  // 19. [Senior] LRU Cache (get, set, delete, clear, maxCapacity, TTL, O(1))
  // =========================================================================
  {
    id: 'lru-cache-ttl',
    number: 19,
    title: 'Caché LRU O(1) con Expiración Opcional (TTL) & Casos Límite',
    level: 'senior',
    mode: 'a-mano',
    estimatedMinutes: 35,
    readingSeconds: 45,
    competencies: ['tsEstricto', 'cleanArchitecture', 'testing'],
    summary:
      'Implementa una caché LRU genérica `LruCache<K, V>` en O(1) garantizado para `get`, `set`, `delete` y `clear`, con capacidad máxima, TTL opcional y clock inyectable.',
    brief:
      'En `domain/lruCache.ts` implementa `LruCache<K, V>` apoyada en el orden de inserción de `Map` en JS (O(1) amortizado) para lograr `get`, `set`, `delete`, `clear`, `size`. Debe aceptar `ttlMs?: number` opcional y `now?: () => number` para testear expiración sin `setTimeout`. Documenta la complejidad y valida capacidad <= 0, actualización de clave existente y promoción LRU en `get`.',
    acceptanceCriteria: [
      '`get`, `set`, `delete`, `clear` y `size` funcionando en O(1) usando `Map`.',
      'Actualizar o leer (`get`) una clave existente la promueve como más reciente.',
      'Expiración opcional por TTL sin depender de temporizadores reales.',
      'Rechaza `maxCapacity < 1` con error explícito y maneja entradas expiradas limpiamente.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade callback opcional `onEvict(key, value, reason: "capacity" | "expired")` al expulsar o expirar una entrada.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/lruCache.ts': `export interface LruCacheOptions {
  readonly maxCapacity: number;
  readonly ttlMs?: number;
  readonly now?: () => number;
}

export class LruCache<K, V> {
  private readonly maxCapacity: number;
  private readonly ttlMs: number | undefined;
  private readonly now: () => number;

  constructor(options: LruCacheOptions) {
    if (options.maxCapacity < 1 || !Number.isInteger(options.maxCapacity)) {
      throw new Error('maxCapacity debe ser entero >= 1');
    }
    this.maxCapacity = options.maxCapacity;
    this.ttlMs = options.ttlMs;
    this.now = options.now ?? (() => Date.now());
  }

  get size(): number {
    return 0;
  }

  get(key: K): V | undefined {
    void key;
    return undefined;
  }

  set(key: K, value: V, customTtlMs?: number): void {
    void key;
    void value;
    void customTtlMs;
  }

  delete(key: K): boolean {
    void key;
    return false;
  }

  clear(): void {}
}
`,
      'App.tsx': `import React from 'react';
import { LruCache } from './domain/lruCache';

export default function App() {
  const cache = new LruCache<string, number>({ maxCapacity: 2 });
  cache.set('a', 1);
  cache.set('b', 2);
  cache.get('a');
  cache.set('c', 3);
  return (
    <main>
      <h2>LRU Cache O(1)</h2>
      <div data-testid="lru-state">
        a={String(cache.get('a'))}, b={String(cache.get('b'))}, c={String(cache.get('c'))}
      </div>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { LruCache } from './domain/lruCache';

describe('LruCache O(1) & TTL (Reto 19)', () => {
  it('expulsa la clave menos usada recientemente y promueve en get', () => {
    const cache = new LruCache<string, number>({ maxCapacity: 2 });
    cache.set('a', 1);
    cache.set('b', 2);
    expect(cache.get('a')).toBe(1); // 'b' pasa a ser la más antigua
    cache.set('c', 3);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    expect(cache.get('c')).toBe(3);
  });

  it('soporta expiración TTL determinista con clock inyectado', () => {
    let clock = 1000;
    const cache = new LruCache<string, string>({ maxCapacity: 3, ttlMs: 500, now: () => clock });
    cache.set('k1', 'v1');
    clock = 1499;
    expect(cache.get('k1')).toBe('v1');
    clock = 1500;
    expect(cache.get('k1')).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  it('soporta delete, clear y rechaza capacidad inválida', () => {
    expect(() => new LruCache({ maxCapacity: 0 })).toThrow();
    const cache = new LruCache<string, number>({ maxCapacity: 2 });
    cache.set('x', 10);
    expect(cache.delete('x')).toBe(true);
    expect(cache.delete('x')).toBe(false);
    cache.set('y', 20);
    cache.clear();
    expect(cache.size).toBe(0);
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/lruCache.ts': `export interface LruCacheOptions {
  readonly maxCapacity: number;
  readonly ttlMs?: number;
  readonly now?: () => number;
}

interface CacheEntry<V> {
  readonly value: V;
  readonly expiresAt: number | null;
}

/**
 * Caché LRU genérica respaldada por Map (orden de inserción ES2015).
 * Complejidad temporal:
 * - get(k): O(1) amortizado (delete + set en Map mueve al final).
 * - set(k, v): O(1) amortizado (expulsión de map.keys().next() en O(1)).
 * - delete(k): O(1).
 * - clear(): O(1).
 */
export class LruCache<K, V> {
  private readonly maxCapacity: number;
  private readonly ttlMs: number | undefined;
  private readonly now: () => number;
  private readonly map = new Map<K, CacheEntry<V>>();

  constructor(options: LruCacheOptions) {
    if (options.maxCapacity < 1 || !Number.isInteger(options.maxCapacity)) {
      throw new Error('maxCapacity debe ser entero >= 1');
    }
    this.maxCapacity = options.maxCapacity;
    this.ttlMs = options.ttlMs;
    this.now = options.now ?? (() => Date.now());
  }

  get size(): number {
    return this.map.size;
  }

  private isExpired(entry: CacheEntry<V>): boolean {
    return entry.expiresAt !== null && this.now() >= entry.expiresAt;
  }

  get(key: K): V | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (this.isExpired(entry)) {
      this.map.delete(key);
      return undefined;
    }
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.value;
  }

  set(key: K, value: V, customTtlMs?: number): void {
    const ttl = customTtlMs ?? this.ttlMs;
    const expiresAt = ttl !== undefined ? this.now() + ttl : null;
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxCapacity) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
      }
    }
    this.map.set(key, { value, expiresAt });
  }

  delete(key: K): boolean {
    return this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }
}
`,
      'App.tsx': `import React from 'react';
import { LruCache } from './domain/lruCache';

export default function App() {
  const cache = new LruCache<string, number>({ maxCapacity: 2 });
  cache.set('a', 1);
  cache.set('b', 2);
  cache.get('a');
  cache.set('c', 3);
  return (
    <main>
      <h2>LRU Cache O(1)</h2>
      <div data-testid="lru-state">
        a={String(cache.get('a'))}, b={String(cache.get('b'))}, c={String(cache.get('c'))}
      </div>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { LruCache } from './domain/lruCache';

describe('LruCache O(1) & TTL (Reto 19)', () => {
  it('expulsa la clave menos usada recientemente y promueve en get', () => {
    const cache = new LruCache<string, number>({ maxCapacity: 2 });
    cache.set('a', 1);
    cache.set('b', 2);
    expect(cache.get('a')).toBe(1);
    cache.set('c', 3);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    expect(cache.get('c')).toBe(3);
  });

  it('soporta expiración TTL determinista con clock inyectado', () => {
    let clock = 1000;
    const cache = new LruCache<string, string>({ maxCapacity: 3, ttlMs: 500, now: () => clock });
    cache.set('k1', 'v1');
    clock = 1499;
    expect(cache.get('k1')).toBe('v1');
    clock = 1500;
    expect(cache.get('k1')).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  it('soporta delete, clear y rechaza capacidad inválida', () => {
    expect(() => new LruCache({ maxCapacity: 0 })).toThrow();
    const cache = new LruCache<string, number>({ maxCapacity: 2 });
    cache.set('x', 10);
    expect(cache.delete('x')).toBe(true);
    expect(cache.delete('x')).toBe(false);
    cache.set('y', 20);
    cache.clear();
    expect(cache.size).toBe(0);
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { LruCache } from './domain/lruCache';

describe('Hidden Checks Reto 19', () => {
  it('actualizar clave existente no expulsa otra ni supera maxCapacity', () => {
    const c = new LruCache<string, number>({ maxCapacity: 2 });
    c.set('a', 1);
    c.set('b', 2);
    c.set('a', 10);
    c.set('c', 3);
    expect(c.get('a')).toBe(10);
    expect(c.get('b')).toBeUndefined();
  });
});`,
    rubric: [
      { id: 'r19-o1', label: 'Complejidad O(1) en get/set/delete/clear con Map', weight: 35 },
      { id: 'r19-ttl', label: 'TTL opcional con clock inyectable determinista', weight: 25 },
      { id: 'r19-edge', label: 'Casos límite (capacidad 1, actualización, borrado)', weight: 25 },
      { id: 'r19-types', label: 'Generics <K, V> sin any ni casts', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q19-1',
        question: '¿Por qué `Map` en JavaScript permite O(1) en LRU sin implementar una lista doblemente enlazada manual?',
        keyPoints: ['ES2015 garantiza orden de inserción en Map', 'delete + set mueve al final en O(1)', 'keys().next() obtiene el más antiguo en O(1)'],
        sampleAnswer: 'Map mantiene una tabla hash junto al orden de inserción. Borrar y reinsertar una clave la recoloca al final en O(1) amortizado y map.keys().next() devuelve la más antigua directamente.',
      },
      {
        id: 'q19-2',
        question: '¿Qué ocurre si un parámetro `ttlMs` es pasado sin `now()` inyectable en los tests?',
        keyPoints: ['Flaky tests con Date.now() y timers reales', 'Inyección de clock permite tests instantáneos y deterministas'],
        sampleAnswer: 'Depender de Date.now() y setTimeout acopla los tests al reloj real y provoca lentitud o flakiness; inyectar `now` hace las pruebas deterministas y síncronas.',
      },
    ],
  },

  // =========================================================================
  // 20. [Senior] Advanced Search (Debounce, Abort, Out-of-order, Cache, Filtros)
  // =========================================================================
  {
    id: 'advanced-search-concurrency',
    number: 20,
    title: 'Buscador Avanzado: Debounce, AbortController, Caché & Concurrencia',
    level: 'senior',
    mode: 'a-mano',
    estimatedMinutes: 45,
    readingSeconds: 60,
    competencies: ['asincronia', 'cleanArchitecture', 'tsEstricto', 'testing'],
    summary:
      'Construye un motor de búsqueda concurrente con debounce, `AbortController`, protección ante respuestas fuera de orden, caché por clave compuesta y estados discriminados.',
    brief:
      'El usuario escribe rápido y cambia filtros (`grade`, `minScore`) mientras peticiones lentas siguen volando. Modela `buildSearchCacheKey` y `SearchState<T>` en `domain/searchTypes.ts`, implementa el hook `hooks/useAdvancedSearch.ts` (debounce configurable, cancelación previa por `AbortController`, guarda por `requestIdRef` y caché en memoria) y verifícalo con tests de concurrencia.',
    acceptanceCriteria: [
      'Clave de caché determinista normalizada (`trim`, `toLowerCase`, filtros ordenados).',
      'Cada nueva búsqueda cancela la petición en vuelo anterior vía `AbortController`.',
      'Protección `requestIdRef` para que una respuesta tardía de un fetcher que ignore `signal` jamás pise la actual.',
      'Estados discriminados `idle | loading | success | error` con flag `fromCache`.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade método `invalidateCache()` y límite máximo de 25 entradas en caché FIFO/LRU.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/searchTypes.ts': `export interface SearchFilters {
  readonly query: string;
  readonly grade: 'all' | '1st' | '2nd' | '3rd';
  readonly minScore: number;
}

export interface SearchHit {
  readonly id: string;
  readonly name: string;
  readonly grade: string;
  readonly score: number;
}

export type SearchState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'success'; readonly items: readonly SearchHit[]; readonly fromCache: boolean };

export function buildSearchCacheKey(filters: SearchFilters): string {
  // TODO: normaliza query y serializa filtros de forma determinista
  void filters;
  return '';
}
`,
      'hooks/useAdvancedSearch.ts': `import { useState } from 'react';
import type { SearchFilters, SearchHit, SearchState } from '../domain/searchTypes';

export type SearchFetcher = (filters: SearchFilters, signal: AbortSignal) => Promise<SearchHit[]>;

export function useAdvancedSearch(
  filters: SearchFilters,
  fetcher: SearchFetcher,
  debounceMs = 80
): SearchState {
  void filters;
  void fetcher;
  void debounceMs;
  const [state] = useState<SearchState>({ status: 'idle' });
  return state;
}
`,
      'App.tsx': `import React, { useState } from 'react';
import { useAdvancedSearch, type SearchFetcher } from './hooks/useAdvancedSearch';
import type { SearchFilters } from './domain/searchTypes';

const DEMO_FETCH: SearchFetcher = async (filters) => {
  return [{ id: '1', name: filters.query || 'Martina', grade: '1st', score: 90 }];
};

export default function App() {
  const [query, setQuery] = useState('mar');
  const filters: SearchFilters = { query, grade: 'all', minScore: 0 };
  const state = useAdvancedSearch(filters, DEMO_FETCH, 20);
  return (
    <main>
      <input aria-label="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} />
      <p data-testid="search-status">{state.status}</p>
    </main>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, waitFor } from '@lab/test';
import { buildSearchCacheKey, type SearchFilters, type SearchHit } from './domain/searchTypes';
import { useAdvancedSearch, type SearchFetcher } from './hooks/useAdvancedSearch';

function Probe({ filters, fetcher }: { filters: SearchFilters; fetcher: SearchFetcher }) {
  const s = useAdvancedSearch(filters, fetcher, 15);
  if (s.status === 'success') {
    return React.createElement('div', { 'data-testid': 'out' }, s.items.map((i) => i.name).join(',') + '|cache:' + String(s.fromCache));
  }
  return React.createElement('div', { 'data-testid': 'out' }, s.status);
}

describe('Buscador Avanzado (Reto 20)', () => {
  it('genera claves de caché normalizadas', () => {
    expect(buildSearchCacheKey({ query: '  ANA ', grade: '2nd', minScore: 50 }))
      .toBe(buildSearchCacheKey({ query: 'ana', grade: '2nd', minScore: 50 }));
  });

  it('descarta respuestas fuera de orden y aborta previas', async () => {
    const abortedSignals: boolean[] = [];
    const fetcher: SearchFetcher = (filters, signal) =>
      new Promise((resolve) => {
        const delay = filters.query === 'slow' ? 90 : 10;
        signal.addEventListener('abort', () => abortedSignals.push(true));
        setTimeout(() => {
          const hit: SearchHit = { id: filters.query, name: filters.query, grade: '1st', score: 80 };
          resolve([hit]);
        }, delay);
      });

    const f1: SearchFilters = { query: 'slow', grade: 'all', minScore: 0 };
    const f2: SearchFilters = { query: 'fast', grade: 'all', minScore: 0 };
    const view = render(React.createElement(Probe, { filters: f1, fetcher }));
    await new Promise((r) => setTimeout(r, 30));
    view.rerender(React.createElement(Probe, { filters: f2, fetcher }));
    await waitFor(() => expect(view.getByTestId('out').textContent).toContain('fast'));
    await new Promise((r) => setTimeout(r, 100));
    expect(view.getByTestId('out').textContent).toContain('fast');
    expect(abortedSignals.length).toBeGreaterThan(0);
  });

  it('reutiliza caché en consultas repetidas', async () => {
    let calls = 0;
    const fetcher: SearchFetcher = async (f) => {
      calls += 1;
      return [{ id: '1', name: f.query, grade: '1st', score: 90 }];
    };
    const fA: SearchFilters = { query: 'pol', grade: '1st', minScore: 0 };
    const fB: SearchFilters = { query: 'nil', grade: '1st', minScore: 0 };
    const view = render(React.createElement(Probe, { filters: fA, fetcher }));
    await waitFor(() => expect(view.getByTestId('out').textContent).toContain('pol|cache:false'));
    view.rerender(React.createElement(Probe, { filters: fB, fetcher }));
    await waitFor(() => expect(view.getByTestId('out').textContent).toContain('nil|cache:false'));
    view.rerender(React.createElement(Probe, { filters: fA, fetcher }));
    await waitFor(() => expect(view.getByTestId('out').textContent).toContain('pol|cache:true'));
    expect(calls).toBe(2);
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/searchTypes.ts': `export interface SearchFilters {
  readonly query: string;
  readonly grade: 'all' | '1st' | '2nd' | '3rd';
  readonly minScore: number;
}

export interface SearchHit {
  readonly id: string;
  readonly name: string;
  readonly grade: string;
  readonly score: number;
}

export type SearchState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'success'; readonly items: readonly SearchHit[]; readonly fromCache: boolean };

export function buildSearchCacheKey(filters: SearchFilters): string {
  return \`\${filters.grade}|\${filters.minScore}|\${filters.query.trim().toLowerCase()}\`;
}
`,
      'hooks/useAdvancedSearch.ts': `import { useEffect, useRef, useState } from 'react';
import {
  buildSearchCacheKey,
  type SearchFilters,
  type SearchHit,
  type SearchState,
} from '../domain/searchTypes';

export type SearchFetcher = (filters: SearchFilters, signal: AbortSignal) => Promise<SearchHit[]>;

export function useAdvancedSearch(
  filters: SearchFilters,
  fetcher: SearchFetcher,
  debounceMs = 80
): SearchState {
  const [state, setState] = useState<SearchState>({ status: 'idle' });
  const cacheRef = useRef<Map<string, SearchHit[]>>(new Map());
  const requestIdRef = useRef(0);
  const key = buildSearchCacheKey(filters);

  useEffect(() => {
    const cached = cacheRef.current.get(key);
    if (cached) {
      setState({ status: 'success', items: cached, fromCache: true });
      return undefined;
    }

    const reqId = requestIdRef.current + 1;
    requestIdRef.current = reqId;
    const controller = new AbortController();
    setState({ status: 'loading' });

    const timer = setTimeout(() => {
      fetcher(filters, controller.signal)
        .then((items) => {
          if (controller.signal.aborted || reqId !== requestIdRef.current) return;
          cacheRef.current.set(key, items);
          setState({ status: 'success', items, fromCache: false });
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || reqId !== requestIdRef.current) return;
          const msg = err instanceof Error ? err.message : 'Error en búsqueda';
          setState({ status: 'error', message: msg });
        });
    }, debounceMs);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, fetcher, debounceMs, filters]);

  return state;
}
`,
      'App.tsx': `import React, { useState } from 'react';
import { useAdvancedSearch, type SearchFetcher } from './hooks/useAdvancedSearch';
import type { SearchFilters } from './domain/searchTypes';

const DEMO_FETCH: SearchFetcher = async (filters) => {
  return [{ id: '1', name: filters.query || 'Martina', grade: '1st', score: 90 }];
};

export default function App() {
  const [query, setQuery] = useState('mar');
  const filters: SearchFilters = { query, grade: 'all', minScore: 0 };
  const state = useAdvancedSearch(filters, DEMO_FETCH, 20);
  return (
    <main>
      <input aria-label="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} />
      <p data-testid="search-status">{state.status}</p>
    </main>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, waitFor } from '@lab/test';
import { buildSearchCacheKey, type SearchFilters, type SearchHit } from './domain/searchTypes';
import { useAdvancedSearch, type SearchFetcher } from './hooks/useAdvancedSearch';

function Probe({ filters, fetcher }: { filters: SearchFilters; fetcher: SearchFetcher }) {
  const s = useAdvancedSearch(filters, fetcher, 15);
  if (s.status === 'success') {
    return React.createElement('div', { 'data-testid': 'out' }, s.items.map((i) => i.name).join(',') + '|cache:' + String(s.fromCache));
  }
  return React.createElement('div', { 'data-testid': 'out' }, s.status);
}

describe('Buscador Avanzado (Reto 20)', () => {
  it('genera claves de caché normalizadas', () => {
    expect(buildSearchCacheKey({ query: '  ANA ', grade: '2nd', minScore: 50 }))
      .toBe(buildSearchCacheKey({ query: 'ana', grade: '2nd', minScore: 50 }));
  });

  it('descarta respuestas fuera de orden y aborta previas', async () => {
    const abortedSignals: boolean[] = [];
    const fetcher: SearchFetcher = (filters, signal) =>
      new Promise((resolve) => {
        const delay = filters.query === 'slow' ? 90 : 10;
        signal.addEventListener('abort', () => abortedSignals.push(true));
        setTimeout(() => {
          const hit: SearchHit = { id: filters.query, name: filters.query, grade: '1st', score: 80 };
          resolve([hit]);
        }, delay);
      });

    const f1: SearchFilters = { query: 'slow', grade: 'all', minScore: 0 };
    const f2: SearchFilters = { query: 'fast', grade: 'all', minScore: 0 };
    const view = render(React.createElement(Probe, { filters: f1, fetcher }));
    await new Promise((r) => setTimeout(r, 30));
    view.rerender(React.createElement(Probe, { filters: f2, fetcher }));
    await waitFor(() => expect(view.getByTestId('out').textContent).toContain('fast'));
    await new Promise((r) => setTimeout(r, 100));
    expect(view.getByTestId('out').textContent).toContain('fast');
    expect(abortedSignals.length).toBeGreaterThan(0);
  });

  it('reutiliza caché en consultas repetidas', async () => {
    let calls = 0;
    const fetcher: SearchFetcher = async (f) => {
      calls += 1;
      return [{ id: '1', name: f.query, grade: '1st', score: 90 }];
    };
    const fA: SearchFilters = { query: 'pol', grade: '1st', minScore: 0 };
    const fB: SearchFilters = { query: 'nil', grade: '1st', minScore: 0 };
    const view = render(React.createElement(Probe, { filters: fA, fetcher }));
    await waitFor(() => expect(view.getByTestId('out').textContent).toContain('pol|cache:false'));
    view.rerender(React.createElement(Probe, { filters: fB, fetcher }));
    await waitFor(() => expect(view.getByTestId('out').textContent).toContain('nil|cache:false'));
    view.rerender(React.createElement(Probe, { filters: fA, fetcher }));
    await waitFor(() => expect(view.getByTestId('out').textContent).toContain('pol|cache:true'));
    expect(calls).toBe(2);
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { buildSearchCacheKey } from './domain/searchTypes';

describe('Hidden Checks Reto 20', () => {
  it('distingue claves si cambia minScore o grade', () => {
    const k1 = buildSearchCacheKey({ query: 'ana', grade: '1st', minScore: 50 });
    const k2 = buildSearchCacheKey({ query: 'ana', grade: '2nd', minScore: 50 });
    const k3 = buildSearchCacheKey({ query: 'ana', grade: '1st', minScore: 70 });
    expect(k1 === k2).toBe(false);
    expect(k1 === k3).toBe(false);
  });
});`,
    rubric: [
      { id: 'r20-abort', label: 'Debounce + AbortController con limpieza en cleanup', weight: 30 },
      { id: 'r20-ooo', label: 'Protección ante respuestas fuera de orden (requestId)', weight: 30 },
      { id: 'r20-cache', label: 'Caché determinista por clave de filtros', weight: 25 },
      { id: 'r20-state', label: 'Estados discriminados y cero any', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q20-1',
        question: '¿Por qué necesitas TANTO `AbortController` como `requestIdRef` si ya cancelas la petición anterior?',
        keyPoints: ['Fetchers/mocks que ignoran signal', 'Promesas ya resueltas justo en la microtask queue'],
        sampleAnswer: 'Si la promesa ya resolvió justo antes del cleanup o un servicio envuelto no observa `signal.aborted`, el contador `requestIdRef` garantiza descartar resultados obsoletos.',
      },
      {
        id: 'q20-2',
        question: '¿Por qué usar `key = buildSearchCacheKey(filters)` en las dependencias del efecto en lugar del objeto `filters` literal?',
        keyPoints: ['Identidad referencial nueva en cada render', 'Evita disparos duplicados si los valores no cambiaron'],
        sampleAnswer: 'Un objeto `filters` creado en el cuerpo del componente cambia de referencia cada render aunque sus valores sean idénticos; la clave string serializada estabiliza el efecto.',
      },
    ],
  },
];
