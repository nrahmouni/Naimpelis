/**
 * Frontend Engineering Academy - 6-Day Deep Bootcamp
 * Specialized Angular-to-React 19 Curriculum, Mental Bridges, Safety Nets & Mini-Games
 */

export interface ConceptBridgeMapping {
  angularConcept: string;
  reactConcept: string;
  mentalShift: string;
  pitfall: string;
  ruleOfThumb: string;
}

export interface CodeComparisonPair {
  title: string;
  angularCode: string;
  reactCode: string;
  architecturalNotes: string[];
}

export interface AngularSafetyNetGuide {
  challengeId: string;
  angularSolution: string;
  mentalTranspilationSteps: string[];
  reactIdiomaticSolution: string;
  keyDifferencesExplained: string[];
}

export interface CognitiveMiniGame {
  id: string;
  day: 1 | 2 | 3 | 4 | 5 | 6;
  title: string;
  subtitle: string;
  category: 'ghost_rerender' | 'stale_closure' | 'two_way_binding' | 'service_vs_context' | 'memory_leak' | 'custom_hook';
  scenario: string;
  buggyCode: string;
  question: string;
  options: {
    id: string;
    text: string;
    isCorrect: boolean;
    explanation: string;
  }[];
  fixedCode: string;
  architecturalTakeaway: string;
}

export interface TieredChallengeSpec {
  tier: 1 | 2 | 3;
  tierName: 'Calentamiento' | 'Producción' | 'Optimización';
  title: string;
  estimatedMinutes: number;
  description: string;
  instructions: string[];
  angularPerspective: string;
  hints: [string, string, string]; // Hint 1: Concept, Hint 2: Skeleton, Hint 3: Full Annotated Code
  starterCode: string;
  solutionCode: string;
  testCode: string;
  testCases: { name: string; assertion: string }[];
}

export interface DayCurriculumBridge {
  day: 1 | 2 | 3 | 4 | 5 | 6;
  title: string;
  subtitle: string;
  targetMinutes: number; // 60-120 min
  blockTimes: {
    theory: number;
    bridge: number;
    practice: number;
    miniGame: number;
    exam: number;
  };
  asciiDiagram: string;
  conceptMappings: ConceptBridgeMapping[];
  codeComparisons: CodeComparisonPair[];
  pitfalls: string[];
  miniGame: CognitiveMiniGame;
  safetyNets: Record<string, AngularSafetyNetGuide>;
  tieredChallenges: TieredChallengeSpec[];
}

export const ANGULAR_REACT_6_DAYS_CURRICULUM: DayCurriculumBridge[] = [
  // ==========================================
  // DÍA 1: Fundamentos React vs Angular
  // ==========================================
  {
    day: 1,
    title: 'Día 1: Fundamentos React vs Angular · JSX, Modelos Mentales, VDOM y Render Loop',
    subtitle: 'De Clases Decoradas y Plantillas HTML a Funciones Puras, Inmutabilidad y Reconciliación Fiber',
    targetMinutes: 115,
    blockTimes: { theory: 25, bridge: 20, practice: 45, miniGame: 10, exam: 15 },
    asciiDiagram: `
+-----------------------------------------------------------------------------------------+
|                                    EL BUCLE DE RENDER                                   |
|                                                                                         |
|   ANGULAR (Signals / Zone.js):                                                          |
|   [Signal update / Event] --> [Grafo de Dependencias] --> [Actualización Quirúrgica DOM]|
|                                                                                         |
|   REACT 19 (Functional / Virtual DOM):                                                  |
|   [setState(newVal)]                                                                    |
|           |                                                                             |
|           v                                                                             |
|   +---------------------------------------+                                             |
|   | 1. RENDER PHASE (Pura, sin efectos):  |                                             |
|   |    Toda la función componente corre   |                                             |
|   |    Genera nuevo árbol de Virtual DOM  |                                             |
|   +---------------------------------------+                                             |
|           |                                                                             |
|           v                                                                             |
|   +---------------------------------------+                                             |
|   | 2. RECONCILIATION / DIFFING (Fiber):  |                                             |
|   |    Compara VDOM nuevo vs anterior     |                                             |
|   |    Calcula el mínimo parche mutacional|                                             |
|   +---------------------------------------+                                             |
|           |                                                                             |
|           v                                                                             |
|   +---------------------------------------+                                             |
|   | 3. COMMIT PHASE (Mutación síncrona):  |                                             |
|   |    Aplica cambios al DOM real         |                                             |
|   |    Ejecuta useLayoutEffect / useEffect|                                             |
|   +---------------------------------------+                                             |
+-----------------------------------------------------------------------------------------+`,
    conceptMappings: [
      {
        angularConcept: '@Component({ template: `...` }) + clase TypeScript',
        reactConcept: 'Función pura de JavaScript que retorna JSX (React.FC)',
        mentalShift: 'En Angular la plantilla es HTML compilado con sintaxis propia. En React, JSX es azúcar sintáctico sobre llamadas puras a React.createElement().',
        pitfall: 'Intentar usar directivas como *ngIf o @if. En React se usa JavaScript puro (&&, ternarios, .map()).',
        ruleOfThumb: 'Todo lo que hagas en JSX es JavaScript estándar ejecutable.',
      },
      {
        angularConcept: 'Signals: count = signal(0); count.set(1)',
        reactConcept: 'useState: const [count, setCount] = useState(0); setCount(1)',
        mentalShift: 'Un Signal actualiza solo la expresión suscrita en la plantilla. En React, setCount() desencadena la re-ejecución de TODO el componente funcional.',
        pitfall: 'Mutar variables locales esperando que el DOM cambie sin llamar al setter de useState.',
        ruleOfThumb: 'En React, el estado es inmutable. Si mutas el objeto original, React no detecta el cambio (Object.is) y no re-renderiza.',
      },
      {
        angularConcept: '@for (item of items(); track item.id)',
        reactConcept: 'items.map(item => <Item key={item.id} {...item} />)',
        mentalShift: 'En React no hay trackBy separado; la prop `key` en el nodo raíz de la iteración le indica al reconciliador la identidad estable del elemento.',
        pitfall: 'Usar el índice del array como `key` cuando la lista puede ordenarse, filtrarse o eliminarse (rompe el estado interno de los hijos).',
        ruleOfThumb: 'Usa siempre identificadores únicos de negocio (id, uuid, sku) como key.',
      },
    ],
    codeComparisons: [
      {
        title: 'Componente Contador con Historial y Condicionales',
        angularCode: `// Angular 18+ (Signals & Standalone Component)
@Component({
  standalone: true,
  selector: 'app-counter',
  template: \`
    <div class="card">
      <h3>Contador: {{ count() }}</h3>
      @if (count() > 10) {
        <span class="badge">¡Alcanzaste el límite!</span>
      }
      <button (click)="increment()">+1</button>
      <ul>
        @for (entry of history(); track entry.id) {
          <li>{{ entry.label }}</li>
        }
      </ul>
    </div>
  \`
})
export class CounterComponent {
  count = signal<number>(0);
  history = signal<{ id: string; label: string }[]>([]);

  increment() {
    this.count.update(n => n + 1);
    this.history.update(prev => [
      ...prev,
      { id: crypto.randomUUID(), label: \`Incremento a \${this.count()}\` }
    ]);
  }
}`,
        reactCode: `// React 19 (Idiomático, Funcional & Inmutable)
import React, { useState } from 'react';

interface HistoryEntry {
  id: string;
  label: string;
}

export const Counter: React.FC = () => {
  const [count, setCount] = useState<number>(0);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const handleIncrement = () => {
    // Actualización funcional para evitar stale closures
    setCount(prevCount => {
      const nextCount = prevCount + 1;
      setHistory(prevHistory => [
        ...prevHistory,
        { id: crypto.randomUUID(), label: \`Incremento a \${nextCount}\` }
      ]);
      return nextCount;
    });
  };

  return (
    <div className="card">
      <h3>Contador: {count}</h3>
      {count > 10 && <span className="badge">¡Alcanzaste el límite!</span>}
      <button type="button" onClick={handleIncrement}>+1</button>
      <ul>
        {history.map(entry => (
          <li key={entry.id}>{entry.label}</li>
        ))}
      </ul>
    </div>
  );
};`,
        architecturalNotes: [
          'En React no existen decorators (@Component, @Input). Toda la configuración reside en la firma de la función.',
          'El condicional @if se convierte en la expresión booleana {count > 10 && ...}.',
          'El bucle @for se sustituye por la función nativa .map() con la prop obligatoria `key`.',
        ],
      },
    ],
    pitfalls: [
      'Trampa 1: "Muté el array con push() y React no hizo nada". En Angular Zone.js podía detectar el click y refrescar. React compara por identidad (Object.is); si la referencia no cambia, asume que nada cambió.',
      'Trampa 2: Pensar que las variables locales dentro del componente conservan su valor entre renders. Todo lo que no esté en useState, useMemo o useRef se recalcula desde cero en cada ejecución.',
      'Trampa 3: Usar `class="algo"` en JSX en lugar de `className="algo"`.',
    ],
    miniGame: {
      id: 'mg-d1',
      day: 1,
      title: 'Mini-Juego: Encuentra el Re-render Fantasma',
      subtitle: 'Diagnóstico de ciclo de render y estabilidad referencial',
      category: 'ghost_rerender',
      scenario: 'Un desarrollador que viene de Angular tiene una lista con 100 elementos. Nota que al escribir en un input de búsqueda simple, toda la lista se vuelve a pintar de forma lenta, a pesar de que los elementos de la lista no han cambiado.',
      buggyCode: `export const SearchPage = () => {
  const [search, setSearch] = useState('');
  const [users] = useState(['Ana', 'Carlos', 'Beatriz', ...]);

  // BUG: Objeto creado en cada render con nueva referencia en memoria
  const themeConfig = { highlight: true };

  return (
    <div>
      <input value={search} onChange={e => setSearch(e.target.value)} />
      {/* HeavyList está envuelto en React.memo, pero aun así se re-renderiza */}
      <HeavyList users={users} config={themeConfig} />
    </div>
  );
};`,
      question: '¿Por qué `HeavyList` se vuelve a renderizar en cada pulsación del teclado si sus datos (`users`) no cambiaron y está envuelto en `React.memo`?',
      options: [
        {
          id: 'opt1',
          text: 'Porque React no soporta memoización en componentes con listas grandes.',
          isCorrect: false,
          explanation: 'Falso. React.memo funciona con listas de cualquier tamaño siempre que las props sean referencialmente iguales.',
        },
        {
          id: 'opt2',
          text: 'Porque `themeConfig` se declara como un objeto literal dentro de la función y genera una nueva referencia en cada render, rompiendo la comparación superficial de React.memo.',
          isCorrect: true,
          explanation: '¡Exacto! React.memo compara props con Object.is(). Como { highlight: true } !== { highlight: true } (distinta posición en memoria), React asume que las props cambiaron y re-ejecuta HeavyList.',
        },
        {
          id: 'opt3',
          text: 'Porque el input no tiene atributo name.',
          isCorrect: false,
          explanation: 'Completamente irrelevante para el ciclo de renderizado.',
        },
      ],
      fixedCode: `// Solución: Mover el objeto fuera del componente si es estático, o usar useMemo
const STATIC_THEME_CONFIG = { highlight: true };

export const SearchPage = () => {
  const [search, setSearch] = useState('');
  const [users] = useState(['Ana', 'Carlos', 'Beatriz']);

  return (
    <div>
      <input value={search} onChange={e => setSearch(e.target.value)} />
      <HeavyList users={users} config={STATIC_THEME_CONFIG} />
    </div>
  );
};`,
      architecturalTakeaway: 'En React, cualquier objeto o función literal dentro de la función componente es una NUEVA instancia en cada render. Si pasas props a hijos optimizados, asegúrate de que tengan estabilidad referencial.',
    },
    safetyNets: {
      'd1-p1': {
        challengeId: 'd1-p1',
        angularSolution: `// Solución Mental en Angular (Signals)
@Component({
  standalone: true,
  template: \`
    <div>Total tareas: {{ tasks().length }}</div>
    <input [value]="text()" (input)="text.set($any($event.target).value)" />
    <button (click)="addTask()">Añadir</button>
    @for (t of tasks(); track t.id) { <li>{{ t.title }}</li> }
  \`
})
export class TaskListComp {
  tasks = signal<{ id: string; title: string }[]>([]);
  text = signal('');
  addTask() {
    this.tasks.update(prev => [...prev, { id: crypto.randomUUID(), title: this.text().trim() }]);
    this.text.set('');
  }
}`,
        mentalTranspilationSteps: [
          'Paso 1: Reemplazar los signals `tasks` y `text` por `useState<Task[]>([])` y `useState("")`',
          'Paso 2: Convertir `@for (...; track t.id)` en `tasks.map(t => <li key={t.id}>{t.title}</li>)`',
          'Paso 3: En el submit del formulario usar `e.preventDefault()` y actualización inmutable `[...prev, nuevo]`',
        ],
        reactIdiomaticSolution: `const [tasks, setTasks] = useState<Task[]>([]);
const [text, setText] = useState('');
const handleAddTask = (e: React.FormEvent) => {
  e.preventDefault();
  if (!text.trim()) return;
  setTasks(prev => [...prev, { id: crypto.randomUUID(), title: text.trim() }]);
  setText('');
};`,
        keyDifferencesExplained: [
          'No existe `this.` ni decoradores `@Component`; la función retorna JSX directamente.',
          'Cada mutación de array debe crear una nueva referencia para que React reconcilie la lista.',
        ],
      },
      'd1-p2': {
        challengeId: 'd1-p2',
        angularSolution: `// Angular Signals + computed()
export class CatalogComp {
  search = signal('');
  category = signal('ALL');
  sortBy = signal<'name' | 'price'>('name');
  filtered = computed(() =>
    this.products().filter(p => p.name.toLowerCase().includes(this.search().toLowerCase()))
  );
}`,
        mentalTranspilationSteps: [
          'Paso 1: Sustituir los tres `signal(...)` por tres `useState(...)`',
          'Paso 2: Sustituir `computed(...)` por `useMemo(() => ..., [initialProducts, search, category, sortBy])`',
          'Paso 3: Renderizar estado vacío con operador ternario `filteredProducts.length === 0 ? ... : ...`',
        ],
        reactIdiomaticSolution: `const filteredProducts = useMemo(() => {
  const q = search.toLowerCase().trim();
  return initialProducts
    .filter(p => p.name.toLowerCase().includes(q) && (category === 'ALL' || p.category === category))
    .sort((a, b) => sortBy === 'name' ? a.name.localeCompare(b.name) : a.price - b.price);
}, [initialProducts, search, category, sortBy]);`,
        keyDifferencesExplained: [
          'Jamás sincronices una lista filtrada dentro de un `useEffect`; calcúlala siempre durante el render.',
        ],
      },
      'd1-p3': {
        challengeId: 'd1-p3',
        angularSolution: `// Angular OnPush TreeNode
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<input type="checkbox" [checked]="isSelected()" (change)="toggle.emit(node.id)" />'
})
export class TreeNodeComp { ... }`,
        mentalTranspilationSteps: [
          'Paso 1: Envolver `TreeNode` en `React.memo(...)` (homólogo de `OnPush`)',
          'Paso 2: Estabilizar `handleToggle` con `useCallback(..., [])` usando actualización funcional',
          'Paso 3: Devolver siempre un `new Set(prev)` inmutable para que `React.memo` compare referencias correctamente',
        ],
        reactIdiomaticSolution: `const handleToggle = useCallback((id: string) => {
  setSelectedIds(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
}, []);`,
        keyDifferencesExplained: [
          '`useCallback(..., [])` conserva la misma identidad de función entre renders.',
        ],
      },
    },
    tieredChallenges: [
      {
        tier: 1,
        tierName: 'Calentamiento',
        title: 'Nivel 1: Lista Inmutable con Filtro Rápido',
        estimatedMinutes: 15,
        description: 'Crea un componente con una lista de tareas que permita agregar nuevas entradas sin mutar el array original y muestre el total de tareas activas.',
        instructions: [
          'Usa `useState` para almacenar la lista de strings.',
          'Añade elementos usando el operador spread ([...prev, nuevo]).',
          'Muestra el conteo de elementos en la cabecera.',
          'Cada elemento en la lista debe tener una key única.',
        ],
        angularPerspective: 'En Angular harías: this.todos.update(t => [...t, nuevo]). En React la sintaxis es prácticamente idéntica: setTodos(prev => [...prev, nuevo]).',
        hints: [
          'No hagas `todos.push(newItem)`. Eso muta la referencia y React ignorará el cambio.',
          'Usa un campo de texto controlado con su propio useState para el valor del nuevo elemento.',
          'Al hacer submit, limpia el input y añade la nueva tarea con un id único generado con crypto.randomUUID().',
        ],
        starterCode: `import React, { useState } from 'react';

export const TaskList: React.FC = () => {
  // Paso 1: Define el estado para la lista de tareas y para el texto actual
  return (
    <div className="p-4">
      {/* Implementa el input, botón y lista */}
    </div>
  );
};`,
        solutionCode: `import React, { useState } from 'react';

interface Task {
  id: string;
  title: string;
}

export const TaskList: React.FC = () => {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [text, setText] = useState('');

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const newId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : 'task-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
    setTasks(prev => [...prev, { id: newId, title: text.trim() }]);
    setText('');
  };

  return (
    <div className="p-4 space-y-3">
      <div className="text-sm font-semibold">Total tareas: {tasks.length}</div>
      <form onSubmit={handleAddTask} className="flex gap-2">
        <input
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Nueva tarea..."
          className="border rounded px-2 py-1 text-sm"
        />
        <button type="submit" className="bg-blue-600 text-white px-3 py-1 rounded text-sm">
          Añadir
        </button>
      </form>
      <ul className="space-y-1">
        {tasks.map(t => (
          <li key={t.id} className="text-sm">{t.title}</li>
        ))}
      </ul>
    </div>
  );
};`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { TaskList } from './App';

describe('Día 1 Nivel 1 · TaskList Inmutable', () => {
  it('renderiza el contador inicial en 0 y añade una tarea sin mutar', async () => {
    const view = render(React.createElement(TaskList));
    await waitFor(() => {
      expect(view.container.textContent).toContain('0');
    });
    const input = view.container.querySelector('input');
    const form = view.container.querySelector('form');
    if (!input || !form) throw new Error('Input o form no encontrado');
    fireEvent.change(input, { target: { value: 'Dominar JSX' } });
    fireEvent.submit(form);
    await waitFor(() => {
      expect(view.container.textContent).toContain('Dominar JSX');
      expect(view.container.textContent).toContain('1');
    });
  });

  it('ignora envíos vacíos y limpia el input tras añadir', async () => {
    const view = render(React.createElement(TaskList));
    await waitFor(() => expect(view.container.querySelector('input')).toBeTruthy());
    const input = view.container.querySelector('input');
    const form = view.container.querySelector('form');
    if (!input || !form) throw new Error('Input o form no encontrado');
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.submit(form);
    await waitFor(() => {
      expect(view.container.querySelectorAll('li').length).toBe(0);
    });
    fireEvent.change(input, { target: { value: 'Repasar keys' } });
    fireEvent.submit(form);
    await waitFor(() => {
      expect(view.container.querySelectorAll('li').length).toBe(1);
      expect(input.value).toBe('');
    });
  });
});`,
        testCases: [
          { name: 'Añade nueva tarea sin mutar array', assertion: 'tasks.length incrementa en 1 y no comparte referencia previa' },
          { name: 'Keys estables', assertion: 'Cada li cuenta con id único determinista' },
        ],
      },
      {
        tier: 2,
        tierName: 'Producción',
        title: 'Nivel 2: Buscador y Filtro Multicriterio con Estado Derivado',
        estimatedMinutes: 20,
        description: 'Construye un catálogo de productos con búsqueda en tiempo real, filtro por categoría y ordenación, calculando la lista visible puramente en tiempo de render sin usar useEffect.',
        instructions: [
          'Gestiona el texto de búsqueda, categoría activa y criterio de orden.',
          'Calcula `filteredProducts` directamente en el cuerpo de la función.',
          'Muestra un mensaje de "Sin resultados" si el filtro no coincide con ningún producto.',
        ],
        angularPerspective: 'En Angular usarías un computed() que dependa de search(), category() y sort(). En React, si el coste computacional es bajo, simplemente hazlo en el cuerpo del componente; si la lista tiene miles de registros, usa useMemo.',
        hints: [
          '¡Prohibido usar useEffect para actualizar una lista filtrada! El estado derivado debe calcularse en render.',
          'Usa useMemo(() => { ... }, [products, search, category, sort]) para memoizar la lista resultante.',
          'Asegúrate de manejar búsquedas insensibles a mayúsculas y minúsculas.',
        ],
        starterCode: `import React, { useState, useMemo } from 'react';

export interface Product { id: string; name: string; category: string; price: number; }

export const ProductCatalog: React.FC<{ initialProducts: Product[] }> = ({ initialProducts }) => {
  // Paso 1: Implementar filtros y estado derivado
  return <div>Catálogo</div>;
};`,
        solutionCode: `import React, { useState, useMemo } from 'react';

export interface Product { id: string; name: string; category: string; price: number; }

export const ProductCatalog: React.FC<{ initialProducts: Product[] }> = ({ initialProducts }) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [sortBy, setSortBy] = useState<'name' | 'price'>('name');

  const filteredProducts = useMemo(() => {
    const q = search.toLowerCase().trim();
    return initialProducts
      .filter(p => {
        const matchesQuery = p.name.toLowerCase().includes(q);
        const matchesCategory = category === 'ALL' || p.category === category;
        return matchesQuery && matchesCategory;
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        return a.price - b.price;
      });
  }, [initialProducts, search, category, sortBy]);

  return (
    <div className="space-y-3 p-4">
      <div className="flex gap-2">
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Buscar producto..."
          className="border rounded px-2 py-1 text-sm flex-1"
        />
        <select value={category} onChange={e => setCategory(e.target.value)} className="border rounded px-2 py-1 text-sm">
          <option value="ALL">Todas las categorías</option>
          <option value="TECH">Tecnología</option>
          <option value="HOME">Hogar</option>
        </select>
        <select value={sortBy} onChange={e => setSortBy(e.target.value as 'name' | 'price')} className="border rounded px-2 py-1 text-sm">
          <option value="name">Ordenar por Nombre</option>
          <option value="price">Ordenar por Precio</option>
        </select>
      </div>

      <div className="text-xs text-gray-500">Mostrando {filteredProducts.length} productos</div>

      {filteredProducts.length === 0 ? (
        <div className="text-sm text-gray-500 py-4">No se encontraron productos coincidentes.</div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {filteredProducts.map(p => (
            <div key={p.id} className="border p-2 rounded text-xs flex justify-between">
              <span>{p.name}</span>
              <span className="font-semibold">\${p.price}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { ProductCatalog } from './App';

const SAMPLE = [
  { id: '1', name: 'Teclado Mecánico', category: 'TECH', price: 120 },
  { id: '2', name: 'Lámpara Escritorio', category: 'HOME', price: 45 },
  { id: '3', name: 'Monitor 4K', category: 'TECH', price: 320 },
];

describe('Día 1 Nivel 2 · ProductCatalog Derivado', () => {
  it('filtra en vivo por texto y actualiza el conteo mostrado', async () => {
    const view = render(React.createElement(ProductCatalog, { initialProducts: SAMPLE }));
    await waitFor(() => expect(view.container.textContent).toContain('3'));
    const input = view.container.querySelector('input');
    if (!input) throw new Error('Input no encontrado');
    fireEvent.change(input, { target: { value: 'monitor' } });
    await waitFor(() => {
      expect(view.container.textContent).toContain('Monitor 4K');
      expect(view.container.textContent).not.toContain('Teclado Mecánico');
    });
  });

  it('filtra por categoría y muestra estado vacío si no hay coincidencias', async () => {
    const view = render(React.createElement(ProductCatalog, { initialProducts: SAMPLE }));
    await waitFor(() => expect(view.container.querySelector('select')).toBeTruthy());
    const select = view.container.querySelectorAll('select')[0];
    if (!select) throw new Error('Select no encontrado');
    fireEvent.change(select, { target: { value: 'HOME' } });
    await waitFor(() => {
      expect(view.container.textContent).toContain('Lámpara Escritorio');
      expect(view.container.textContent).not.toContain('Monitor 4K');
    });
    const input = view.container.querySelector('input');
    if (!input) throw new Error('Input no encontrado');
    fireEvent.change(input, { target: { value: 'inexistente-xyz' } });
    await waitFor(() => {
      expect(view.container.textContent).toContain('0');
    });
  });
});`,
        testCases: [
          { name: 'Filtrado en render sin re-renders fantasma', assertion: 'Cálculo reactivo instantáneo vía useMemo' },
          { name: 'Comportamiento ante lista vacía', assertion: 'Renderiza estado de vacío amigable' },
        ],
      },
      {
        tier: 3,
        tierName: 'Optimización',
        title: 'Nivel 3: Árbol de Categorías Recursivo con Selección Estable',
        estimatedMinutes: 25,
        description: 'Implementa un árbol jerárquico de categorías con selección múltiple donde los nodos intermedios se actualicen de forma eficiente y los nodos no afectados no sufran re-renders innecesarios.',
        instructions: [
          'Componente TreeNode recursivo envuelto en `React.memo`.',
          'Los callbacks de selección deben memoizarse con `useCallback` o usar un despachador referencialmente estable.',
          'Soporta selección de padres que alternan todos sus hijos de forma recursiva inmutable.',
        ],
        angularPerspective: 'En Angular, un árbol recursivo con ChangeDetectionStrategy.OnPush comprueba referencias en inputs. En React.memo, la regla es exactamente idéntica: si TreeNode recibe el mismo id y los mismos callbacks memoizados, no se re-ejecuta.',
        hints: [
          'Asegúrate de que `onToggle` no se recree como una nueva función flecha inline en cada render del padre.',
          'Pasa un Set de IDs seleccionados o un mapa inmutable.',
          'Usa la técnica de actualización funcional en useState (`setSelected(prev => ...)`) para que los callbacks no dependan del estado en sus dependencias.',
        ],
        starterCode: `import React, { memo, useCallback, useState } from 'react';

export interface CategoryNode {
  id: string;
  name: string;
  children?: CategoryNode[];
}

export const CategoryTree: React.FC<{ data: CategoryNode[] }> = ({ data }) => {
  // Paso 1: Implementar árbol optimizado
  return <div>Árbol</div>;
};`,
        solutionCode: `import React, { memo, useCallback, useState } from 'react';

export interface CategoryNode {
  id: string;
  name: string;
  children?: CategoryNode[];
}

interface TreeNodeProps {
  node: CategoryNode;
  selectedIds: Set<string>;
  onToggle: (id: string) => void;
}

const TreeNode: React.FC<TreeNodeProps> = memo(({ node, selectedIds, onToggle }) => {
  const isSelected = selectedIds.has(node.id);

  return (
    <div className="pl-4 border-l border-gray-200 my-1">
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggle(node.id)}
          className="rounded"
        />
        <span className="text-xs font-medium">{node.name}</span>
      </div>
      {node.children && node.children.length > 0 && (
        <div className="space-y-1 mt-1">
          {node.children.map(child => (
            <TreeNode
              key={child.id}
              node={child}
              selectedIds={selectedIds}
              onToggle={onToggle}
            />
          ))}
        </div>
      )}
    </div>
  );
});
TreeNode.displayName = 'TreeNode';

export const CategoryTree: React.FC<{ data: CategoryNode[] }> = ({ data }) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Callback 100% estable referencialmente: no depende de selectedIds
  const handleToggle = useCallback((id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  return (
    <div className="p-4 space-y-2">
      <div className="text-xs text-gray-500">Seleccionados: {selectedIds.size}</div>
      {data.map(root => (
        <TreeNode
          key={root.id}
          node={root}
          selectedIds={selectedIds}
          onToggle={handleToggle}
        />
      ))}
    </div>
  );
};`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { CategoryTree } from './App';

const TREE = [
  {
    id: 'fe',
    name: 'Frontend',
    children: [
      { id: 'react', name: 'React 19' },
      { id: 'angular', name: 'Angular Signals' },
    ],
  },
];

describe('Día 1 Nivel 3 · CategoryTree Recursivo', () => {
  it('renderiza nodos raíz y descendientes recursivamente', async () => {
    const view = render(React.createElement(CategoryTree, { data: TREE }));
    await waitFor(() => {
      expect(view.container.textContent).toContain('Frontend');
      expect(view.container.textContent).toContain('React 19');
      expect(view.container.textContent).toContain('Angular Signals');
    });
  });

  it('alterna selección de nodos y actualiza el contador inmutable', async () => {
    const view = render(React.createElement(CategoryTree, { data: TREE }));
    await waitFor(() => expect(view.container.querySelectorAll('input[type="checkbox"]').length).toBe(3));
    const boxes = view.container.querySelectorAll('input[type="checkbox"]');
    fireEvent.click(boxes[1]);
    await waitFor(() => {
      expect(view.container.textContent).toContain('1');
    });
    fireEvent.click(boxes[1]);
    await waitFor(() => {
      expect(view.container.textContent).toContain('0');
    });
  });
});`,
        testCases: [
          { name: 'Memoización recursiva', assertion: 'Hijos no modificados conservan render' },
          { name: 'Estabilidad de callbacks', assertion: 'handleToggle no cambia entre renders' },
        ],
      },
    ],
  },

  // ==========================================
  // DÍA 2: Reactividad, Estado Derivado y Efectos
  // ==========================================
  {
    day: 2,
    title: 'Día 2: Reactividad, Estado Derivado y Gestión de Efectos · useState, useMemo vs computed(), useEffect vs effect()',
    subtitle: 'El Pecado de Sincronizar Estado en useEffect, Closures Estables y Cancelación Asíncrona con AbortController',
    targetMinutes: 115,
    blockTimes: { theory: 25, bridge: 20, practice: 45, miniGame: 10, exam: 15 },
    asciiDiagram: `
+-----------------------------------------------------------------------------------------+
|                        ANGULAR SIGNALS vs REACT HOOKS: FLUJO MENTAL                     |
|                                                                                         |
|   ANGULAR 18+ SIGNALS:                                                                  |
|   +---------------+         +-----------------------+         +----------------------+  |
|   |  signal(10)   | ------> |  computed(() => s*2)  | ------> |  effect(() => log)   |  |
|   +---------------+         +-----------------------+         +----------------------+  |
|      (Push/Pull)               (Memoizado automático)            (Auto-desuscribe)      |
|                                                                                         |
|   REACT 19 HOOKS:                                                                       |
|   +---------------+         +-----------------------+         +----------------------+  |
|   |  useState(10) | ------> |  useMemo(() => s*2)   | ------> | useEffect(() => ...) |  |
|   +---------------+         +-----------------------+         +----------------------+  |
|   (Vuelve a correr           (Exige array de deps    )          (Exige cleanup explícito|
|    la función entera)        ([s])                              return () => void )     |
+-----------------------------------------------------------------------------------------+`,
    conceptMappings: [
      {
        angularConcept: 'computed(() => price() * qty())',
        reactConcept: 'const total = price * qty; // O useMemo(() => price * qty, [price, qty])',
        mentalShift: 'En Angular siempre usas computed() para valores derivados. En React, si el cálculo es O(1), se calcula directamente en el cuerpo de la función; no hace falta useMemo a menos que sea una operación costosa o se pase como prop a un componente memoizado.',
        pitfall: 'Crear un useEffect para recalcular una variable y guardarla en otro useState. Eso provoca un doble render innecesario y bugs de desincronización.',
        ruleOfThumb: 'Nunca almacenes en estado lo que puedas calcular durante el render.',
      },
      {
        angularConcept: 'effect((onCleanup) => { ... onCleanup(() => sub.unsubscribe()) })',
        reactConcept: 'useEffect(() => { ... return () => sub.unsubscribe(); }, [deps])',
        mentalShift: 'Ambos gestionan efectos secundarios con funciones de limpieza (cleanup). Pero en React DEBES declarar de forma exhaustiva todas las variables que uses dentro en el array de dependencias para evitar stale closures.',
        pitfall: 'Omitir dependencias en el array [] para simular "ngOnInit". Si el efecto lee props o estado cambiante, quedará atrapado con el valor de la primera ejecución (stale closure).',
        ruleOfThumb: 'Trata el array de dependencias como una verdad matemática: toda variable no reactiva o externa debe estar en la lista.',
      },
    ],
    codeComparisons: [
      {
        title: 'Buscador Asíncrono con Cancelación de Peticiones y Debounce',
        angularCode: `// Angular con RxJS / Signals
@Component({ ... })
export class SearchService {
  search = signal('');

  // Enfoque clásico con RxJS
  results$ = toObservable(this.search).pipe(
    debounceTime(300),
    distinctUntilChanged(),
    switchMap(query => this.http.get(\`/api/users?q=\${query}\`))
  );
}`,
        reactCode: `// React 19 con useEffect y AbortController nativo
export const UserSearch: React.FC = () => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(\`/api/users?q=\${encodeURIComponent(query)}\`, {
          signal: controller.signal,
        });
        const data = await res.json();
        setResults(data);
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          console.error(err);
        }
      } finally {
        setLoading(false);
      }
    }, 300);

    // Función de limpieza: cancela el debounce y la petición en curso
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  return (/* JSX */);
};`,
        architecturalNotes: [
          'En React, switchMap se emula de forma elegante cancelando la petición anterior con `controller.abort()` en la función de limpieza de useEffect.',
          'Si el usuario sigue escribiendo, React desmonta el efecto anterior, ejecuta el return () => { ... } y dispara el nuevo.',
        ],
      },
    ],
    pitfalls: [
      'Stale Closures: Una función dentro de un useEffect o callback que no lista sus dependencias captura el valor viejo de una variable.',
      'Cascadas de useEffect: useEffect que actualiza un estado A, el cual dispara otro useEffect que actualiza B. Rediseña siempre a estado derivado síncrono.',
    ],
    miniGame: {
      id: 'mg-d2',
      day: 2,
      title: 'Mini-Juego: Caza el Stale Closure',
      subtitle: 'Depuración de temporizadores e intervalos con variables desincronizadas',
      category: 'stale_closure',
      scenario: 'Un desarrollador implementa un temporizador que debe sumar +1 cada segundo. Sin embargo, en pantalla el contador se queda congelado en 1 y nunca sube a 2, 3 o 4.',
      buggyCode: `export const BrokenTimer = () => {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      // BUG: Captura 'seconds' en el momento del montaje (0).
      // Cada segundo ejecuta setCount(0 + 1) = 1 eternamente.
      setSeconds(seconds + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, []); // Array vacío = nunca se actualiza el closure

  return <div>Segundos: {seconds}</div>;
};`,
      question: '¿Por qué el contador no pasa de 1 a pesar de que el setInterval sigue ejecutándose?',
      options: [
        {
          id: 'opt1',
          text: 'Porque setInterval no es compatible con React 19.',
          isCorrect: false,
          explanation: 'Falso. Las APIs del navegador son 100% compatibles.',
        },
        {
          id: 'opt2',
          text: 'Porque la función del callback capturó `seconds = 0` en el closure inicial al montarse, por lo que cada tick evalúa `setSeconds(0 + 1)`.',
          isCorrect: true,
          explanation: '¡Excelente! Es el clásico Stale Closure. La solución es usar la forma funcional: `setSeconds(prev => prev + 1)`.',
        },
        {
          id: 'opt3',
          text: 'Porque falta importar useState desde React Native.',
          isCorrect: false,
          explanation: 'No tiene sentido.',
        },
      ],
      fixedCode: `export const FixedTimer = () => {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      // Solución: Actualización funcional. Siempre recibe el valor más fresco del heap.
      setSeconds(prev => prev + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  return <div>Segundos: {seconds}</div>;
};`,
      architecturalTakeaway: 'Cuando el nuevo estado dependa del estado anterior y se actualice dentro de callbacks o efectos con dependencias vacías, usa SIEMPRE la forma funcional `setState(prev => ...)`.',
    },
    safetyNets: {
      'd2-p1': {
        challengeId: 'd2-p1',
        angularSolution: `// Angular con computed()
export class CartComp {
  items = signal<CartItem[]>([]);
  coupon = signal('');
  subtotal = computed(() => this.items().reduce((acc, i) => acc + i.price * i.qty, 0));
  total = computed(() => (this.subtotal() * (this.coupon() === 'VIP20' ? 0.8 : 1)) * 1.21);
}`,
        mentalTranspilationSteps: [
          'Paso 1: `coupon` pasa a `const [coupon, setCoupon] = useState("")`',
          'Paso 2: Sustituir los `computed()` por constantes síncronas derivadas en el render',
          'Paso 3: Evitar `useEffect` para recalcular subtotal/IVA; el cálculo ocurre al vuelo en cada render',
        ],
        reactIdiomaticSolution: `const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
const discountRate = coupon.toUpperCase() === 'VIP20' ? 0.2 : 0;
const taxableAmount = subtotal * (1 - discountRate);
const grandTotal = taxableAmount * 1.21;`,
        keyDifferencesExplained: [
          'No dupliques totales en `useState` ni los sincronices con `useEffect`.',
        ],
      },
      'd2-p2': {
        challengeId: 'd2-p2',
        angularSolution: `// Angular RxJS timer + takeUntilDestroyed
effect((onCleanup) => {
  if (!this.isRunning()) return;
  const id = setInterval(() => this.ms.update(v => v + 50), 50);
  onCleanup(() => clearInterval(id));
});`,
        mentalTranspilationSteps: [
          'Paso 1: Convertir `effect(onCleanup)` en `useEffect(() => { ... return () => clearInterval(id); }, [isRunning])`',
          'Paso 2: Usar `setMs(prev => prev + 50)` para evitar stale closures sobre `ms`',
          'Paso 3: Retornar `undefined` de forma temprana si `!isRunning`',
        ],
        reactIdiomaticSolution: `useEffect(() => {
  if (!isRunning) return undefined;
  const interval = setInterval(() => setMs(prev => prev + 50), 50);
  return () => clearInterval(interval);
}, [isRunning]);`,
        keyDifferencesExplained: [
          'El retorno de `useEffect` actúa como `ngOnDestroy` cada vez que cambia `isRunning` o se desmonta el componente.',
        ],
      },
      'd2-p3': {
        challengeId: 'd2-p3',
        angularSolution: `// Angular switchMap + shareReplay
results$ = toObservable(this.query).pipe(
  debounceTime(250),
  switchMap(q => of(cache.get(q) ?? fetchSuggestions(q)))
);`,
        mentalTranspilationSteps: [
          'Paso 1: Guardar la caché en `useRef(new Map())` para que sobreviva entre renders sin provocar re-renders',
          'Paso 2: Usar `AbortController` y `clearTimeout` en el cleanup de `useEffect` para emular `switchMap`',
        ],
        reactIdiomaticSolution: `useEffect(() => {
  if (cacheRef.current.has(q)) { setResults(cacheRef.current.get(q)!); return undefined; }
  const controller = new AbortController();
  const timer = setTimeout(() => { /* fetch({ signal: controller.signal }) */ }, 250);
  return () => { clearTimeout(timer); controller.abort(); };
}, [query]);`,
        keyDifferencesExplained: [
          '`useRef` equivale a una propiedad privada mutable de instancia en Angular que no dispara detección de cambios.',
        ],
      },
    },
    tieredChallenges: [
      {
        tier: 1,
        tierName: 'Calentamiento',
        title: 'Nivel 1: Carrito con Subtotal, Descuentos e IVA Derivados',
        estimatedMinutes: 15,
        description: 'Construye un desglose de facturación donde subtotal, descuento (si aplica cupón) e IVA se calculen como estado derivado puro.',
        instructions: [
          'Estado para lista de items y código de cupón.',
          'Cálculo derivado de: subtotal, descuentoAplicado, baseImponible, iva (21%) y total.',
          'Cero llamadas a useEffect para sincronizar los totales.',
        ],
        angularPerspective: 'En Angular tendrías 4 computeds encadenados. En React basta con 4 líneas de constantes en el cuerpo de la función.',
        hints: [
          'Calcula directamente: const subtotal = items.reduce(...)',
          'const descuento = cupon === "PROMO10" ? subtotal * 0.1 : 0;',
          'const iva = (subtotal - descuento) * 0.21;',
        ],
        starterCode: `import React, { useState } from 'react';

export const InvoiceBreakdown: React.FC = () => {
  // Paso 1: Implementar estado derivado
  return <div>Factura</div>;
};`,
        solutionCode: `import React, { useState } from 'react';

interface LineItem { id: string; name: string; price: number; qty: number; }

export const InvoiceBreakdown: React.FC = () => {
  const [items] = useState<LineItem[]>([
    { id: '1', name: 'Curso React', price: 100, qty: 1 },
    { id: '2', name: 'Libro TS', price: 40, qty: 2 },
  ]);
  const [coupon, setCoupon] = useState('');

  // Estado derivado puramente en render
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const discountRate = coupon.toUpperCase() === 'VIP20' ? 0.2 : 0;
  const discountAmount = subtotal * discountRate;
  const taxableAmount = subtotal - discountAmount;
  const vat = taxableAmount * 0.21;
  const grandTotal = taxableAmount + vat;

  return (
    <div className="p-4 border rounded space-y-2 text-xs">
      <div className="font-semibold text-sm">Resumen de Compra</div>
      <div>Subtotal: \${subtotal.toFixed(2)}</div>
      <div className="flex gap-2 items-center">
        <span>Cupón:</span>
        <input
          value={coupon}
          onChange={e => setCoupon(e.target.value)}
          placeholder="Ej: VIP20"
          className="border rounded px-2 py-0.5 text-xs"
        />
        {discountRate > 0 && <span className="text-green-600 font-semibold">-20%</span>}
      </div>
      <div>Descuento: -\${discountAmount.toFixed(2)}</div>
      <div>IVA (21%): \${vat.toFixed(2)}</div>
      <div className="font-bold text-sm border-t pt-1">Total: \${grandTotal.toFixed(2)}</div>
    </div>
  );
};`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { InvoiceBreakdown } from './App';

describe('Día 2 Nivel 1 · InvoiceBreakdown Derivado', () => {
  it('calcula subtotal, IVA 21% y total inicial sin cupón', async () => {
    const view = render(React.createElement(InvoiceBreakdown));
    await waitFor(() => {
      expect(view.container.textContent).toContain('180.00');
      expect(view.container.textContent).toContain('37.80');
      expect(view.container.textContent).toContain('217.80');
    });
  });

  it('aplica 20% de descuento al introducir VIP20 y recalcula IVA al vuelo', async () => {
    const view = render(React.createElement(InvoiceBreakdown));
    await waitFor(() => expect(view.container.querySelector('input')).toBeTruthy());
    const input = view.container.querySelector('input');
    if (!input) throw new Error('Input de cupón no encontrado');
    fireEvent.change(input, { target: { value: 'vip20' } });
    await waitFor(() => {
      expect(view.container.textContent).toContain('36.00');
      expect(view.container.textContent).toContain('174.24');
    });
  });
});`,
        testCases: [
          { name: 'Cálculo derivado instantáneo', assertion: 'grandTotal refleja cambios de cupón sin useEffect' },
        ],
      },
      {
        tier: 2,
        tierName: 'Producción',
        title: 'Nivel 2: Cronómetro con Registro de Vueltas y Cleanup Seguro',
        estimatedMinutes: 20,
        description: 'Crea un cronómetro con inicio, pausa, reinicio y registro de vueltas que garantice limpieza de intervalos y evite pérdidas de precisión.',
        instructions: [
          'Maneja tiempo transcurrido en milisegundos.',
          'Limpia adecuadamente los intervalos al pausar o desmontar.',
          'Permite marcar vueltas (laps) en una lista inmutable.',
        ],
        angularPerspective: 'En Angular usarías interval(10).pipe(takeUntil(this.destroy$)). En React, usas un useEffect con return () => clearInterval(id).',
        hints: [
          'Guarda en un useRef el timestamp de inicio para evitar desincronizaciones de timers de navegador.',
          'Recuerda limpiar el intervalo en la función de cleanup de useEffect.',
          'Usa el callback funcional en setState para las vueltas.',
        ],
        starterCode: `import React, { useState, useEffect, useRef } from 'react';

export const Stopwatch: React.FC = () => {
  // Paso 1: Implementar cronómetro con cleanup
  return <div>Stopwatch</div>;
};`,
        solutionCode: `import React, { useState, useEffect } from 'react';

export const Stopwatch: React.FC = () => {
  const [ms, setMs] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [laps, setLaps] = useState<number[]>([]);

  useEffect(() => {
    if (!isRunning) return undefined;

    const interval = setInterval(() => {
      setMs(prev => prev + 50);
    }, 50);

    return () => clearInterval(interval);
  }, [isRunning]);

  const handleLap = () => {
    setLaps(prev => [ms, ...prev]);
  };

  const handleReset = () => {
    setIsRunning(false);
    setMs(0);
    setLaps([]);
  };

  const format = (t: number) => {
    const s = Math.floor(t / 1000);
    const fraction = Math.floor((t % 1000) / 10);
    return \`\${s}.\${String(fraction).padStart(2, '0')}s\`;
  };

  return (
    <div className="p-4 space-y-3 border rounded text-xs">
      <div className="font-mono text-xl font-bold">{format(ms)}</div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setIsRunning(r => !r)}
          className="bg-blue-600 text-white px-3 py-1 rounded"
        >
          {isRunning ? 'Pausar' : 'Iniciar'}
        </button>
        <button
          type="button"
          disabled={!isRunning}
          onClick={handleLap}
          className="bg-gray-700 text-white px-3 py-1 rounded disabled:opacity-50"
        >
          Vuelta
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="border px-3 py-1 rounded"
        >
          Reiniciar
        </button>
      </div>

      {laps.length > 0 && (
        <div className="space-y-1">
          <div className="font-semibold text-gray-400">Vueltas:</div>
          <div className="max-h-32 overflow-y-auto space-y-0.5 font-mono">
            {laps.map((lap, i) => (
              <div key={i} className="flex justify-between border-b pb-0.5">
                <span>Vuelta #{laps.length - i}</span>
                <span>{format(lap)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { Stopwatch } from './App';

describe('Día 2 Nivel 2 · Stopwatch con Cleanup', () => {
  it('inicia el conteo, registra vueltas y reinicia limpio a 0.00s', async () => {
    const view = render(React.createElement(Stopwatch));
    await waitFor(() => expect(view.container.textContent).toContain('0.00s'));
    const startBtn = view.getByText('Iniciar');
    fireEvent.click(startBtn);
    await waitFor(() => {
      expect(view.container.textContent).not.toContain('0.00s');
    });
    const lapBtn = view.getByText('Vuelta');
    fireEvent.click(lapBtn);
    await waitFor(() => {
      expect(view.container.textContent).toContain('Vuelta #1');
    });
    fireEvent.click(view.getByText('Reiniciar'));
    await waitFor(() => {
      expect(view.container.textContent).toContain('0.00s');
      expect(view.container.textContent).not.toContain('Vuelta #1');
    });
  });
});`,
        testCases: [
          { name: 'Cleanup al pausar', assertion: 'El intervalo se destruye inmediatamente al pausar' },
        ],
      },
      {
        tier: 3,
        tierName: 'Optimización',
        title: 'Nivel 3: Autocomplete con Debounce, Cache en Memoria y AbortController',
        estimatedMinutes: 25,
        description: 'Diseña un buscador con autocompletado que combine debounce, control de peticiones en vuelo con AbortController y una caché en memoria basada en Map para no repetir llamadas a endpoints ya resueltos.',
        instructions: [
          'Usa una referencia `useRef<Map<string, string[]>>` para la caché.',
          'Si la query ya existe en caché, devuelve el resultado sincrónicamente sin llamar a fetch.',
          'Cancela peticiones obsoletas cuando el usuario teclea rápido.',
        ],
        angularPerspective: 'En Angular usas switchMap + shareReplay(1). En React gestionas la cancelación en useEffect con AbortController y la caché con un ref.',
        hints: [
          'const cacheRef = useRef<Map<string, any>>(new Map());',
          'En useEffect, primero comprueba if (cacheRef.current.has(trimmedQuery)) { setResults(...) }',
          'Recuerda ignorar los errores cuyo err.name sea "AbortError".',
        ],
        starterCode: `import React, { useState, useEffect, useRef } from 'react';

export const CachedAutocomplete: React.FC = () => {
  // Paso 1: Autocomplete con cache y AbortController
  return <div>Autocomplete</div>;
};`,
        solutionCode: `import React, { useState, useEffect, useRef } from 'react';

export const CachedAutocomplete: React.FC = () => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const cacheRef = useRef<Map<string, string[]>>(new Map());

  useEffect(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      setResults([]);
      return undefined;
    }

    // 1. Verificación de caché síncrona
    if (cacheRef.current.has(q)) {
      setResults(cacheRef.current.get(q)!);
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);

    const timer = setTimeout(async () => {
      try {
        // Simulación de endpoint
        const mockData = ['React 19', 'React Router', 'Redux Toolkit', 'Zustand']
          .filter(item => item.toLowerCase().includes(q));

        cacheRef.current.set(q, mockData);
        setResults(mockData);
      } catch (err: unknown) {
        if (err instanceof Error && err.name !== 'AbortError') {
          console.error(err);
        }
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  return (
    <div className="p-4 border rounded space-y-2 text-xs">
      <div className="flex gap-2 items-center">
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Buscar librería..."
          className="border rounded px-2 py-1 text-xs flex-1"
        />
        {loading && <span className="text-blue-500">Buscando...</span>}
      </div>
      <ul className="border rounded divide-y">
        {results.map((r, i) => (
          <li key={i} className="p-1.5 hover:bg-gray-800">{r}</li>
        ))}
        {results.length === 0 && query && !loading && (
          <li className="p-1.5 text-gray-500">Sin coincidencias.</li>
        )}
      </ul>
    </div>
  );
};`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { CachedAutocomplete } from './App';

describe('Día 2 Nivel 3 · CachedAutocomplete', () => {
  it('filtra tras el debounce y reutiliza la caché en búsquedas repetidas', async () => {
    const view = render(React.createElement(CachedAutocomplete));
    await waitFor(() => expect(view.container.querySelector('input')).toBeTruthy());
    const input = view.container.querySelector('input');
    if (!input) throw new Error('Input no encontrado');
    fireEvent.change(input, { target: { value: 'react' } });
    await waitFor(() => {
      expect(view.container.textContent).toContain('React 19');
      expect(view.container.textContent).toContain('React Router');
    });
    // Limpiar y consultar de nuevo 'react' debe resolver al instante desde Map cacheRef
    fireEvent.change(input, { target: { value: '' } });
    await waitFor(() => expect(view.container.textContent).not.toContain('React 19'));
    fireEvent.change(input, { target: { value: 'react' } });
    await waitFor(() => {
      expect(view.container.textContent).toContain('React 19');
    }, { timeout: 120 });
  });
});`,
        testCases: [
          { name: 'Caché en memoria', assertion: 'Queries repetidas no re-disparan temporizadores de red' },
          { name: 'Cancelación limpia', assertion: 'AbortController aborta peticiones intermedias' },
        ],
      },
    ],
  },

  // ==========================================
  // DÍA 3: Formularios y Comunicación de Componentes
  // ==========================================
  {
    day: 3,
    title: 'Día 3: Formularios, Comunicación entre Componentes e Inversión de Control · @Input/@Output vs Props/Callbacks, Controlados vs Incontrolados',
    subtitle: 'De [(ngModel)] y Reactive Forms a Componentes Controlados, Compound Components y Elevación de Estado',
    targetMinutes: 115,
    blockTimes: { theory: 25, bridge: 20, practice: 45, miniGame: 10, exam: 15 },
    asciiDiagram: `
+-----------------------------------------------------------------------------------------+
|                  COMUNICACIÓN ENTRE COMPONENTES: ANGULAR vs REACT                       |
|                                                                                         |
|   ANGULAR:                                                                              |
|   [Padre]                                                                               |
|      |                                                                                  |
|      +-- [data]="padreVal" (@Input / input() signal) ---> [Hijo]                        |
|      |                                                      |                           |
|      <-- (onChange)="padreHandler($event)" (@Output) -------+                           |
|                                                                                         |
|   REACT 19:                                                                             |
|   [ParentComponent]                                                                     |
|      |                                                                                  |
|      +-- props: { value: state, onChange: setState } ---> [ChildComponent]             |
|                                                                                         |
|   INVERSIÓN DE CONTROL (Compound Components):                                           |
|   <Tabs defaultValue="account">                                                         |
|     <TabsList>                                                                          |
|       <TabsTrigger value="account">Cuenta</TabsTrigger>                                 |
|     </TabsList>                                                                         |
|     <TabsContent value="account">Contenido</TabsContent>                                |
|   </Tabs>                                                                               |
+-----------------------------------------------------------------------------------------+`,
    conceptMappings: [
      {
        angularConcept: '@Input() title: string; @Output() changed = new EventEmitter()',
        reactConcept: 'interface Props { title: string; onChanged: (val: string) => void }',
        mentalShift: 'En React todo viaja por el mismo objeto `props`. No hay diferencia sintáctica entre datos y eventos: un evento es simplemente una función callback que el padre le pasa al hijo.',
        pitfall: 'Intentar mutar una prop dentro del hijo: `props.title = "nuevo"`. En React las props son de solo lectura; para modificarlas, el hijo debe invocar el callback que le pasó el padre.',
        ruleOfThumb: 'Los datos bajan (props), las acciones suben (callbacks). Unidirectional data flow.',
      },
      {
        angularConcept: '[(ngModel)]="username" / FormGroup / FormControl',
        reactConcept: 'Componentes Controlados: <input value={username} onChange={e => setUsername(e.target.value)} />',
        mentalShift: 'En React el estado del input no vive en el DOM ni en un enlace bidireccional; React es la única fuente de la verdad (Single Source of Truth).',
        pitfall: 'Dejar el input sin prop `onChange` cuando se especifica `value` (se convertirá en un input de solo lectura bloqueado).',
        ruleOfThumb: 'Si pasas `value`, debes pasar `onChange`. Si prefieres que el DOM gestione el estado, usa `defaultValue` o `useRef`.',
      },
    ],
    codeComparisons: [
      {
        title: 'Formulario con Validación y Manejo de Errores por Campo',
        angularCode: `// Angular Reactive Forms
this.form = this.fb.group({
  email: ['', [Validators.required, Validators.email]],
  password: ['', [Validators.required, Validators.minLength(8)]]
});`,
        reactCode: `// React 19 con Estado Tipado y Validación Pura
interface FormValues { email: string; pass: string; }
interface FormErrors { email?: string; pass?: string; }

export const LoginForm: React.FC = () => {
  const [values, setValues] = useState<FormValues>({ email: '', pass: '' });
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  // Errores calculados como estado derivado puro
  const errors = useMemo<FormErrors>(() => {
    const errs: FormErrors = {};
    if (!values.email.includes('@')) errs.email = 'Email inválido';
    if (values.pass.length < 8) errs.pass = 'Mínimo 8 caracteres';
    return errs;
  }, [values]);

  const isValid = Object.keys(errors).length === 0;

  return (
    <form onSubmit={/* ... */}>
      <input
        value={values.email}
        onChange={e => setValues(v => ({ ...v, email: e.target.value }))}
        onBlur={() => setTouched(t => ({ ...t, email: true }))}
      />
      {touched.email && errors.email && <span className="error">{errors.email}</span>}
    </form>
  );
};`,
        architecturalNotes: [
          'No requiere librerías complejas para formularios de tamaño medio; el estado derivado calcula los errores de forma declarativa.',
          'El concepto de `touched` evita asustar al usuario antes de que interactúe con el campo.',
        ],
      },
    ],
    pitfalls: [
      'Mutar el objeto de formulario: `values.email = e.target.value` (¡rompe inmutabilidad!).',
      'Pasar `undefined` como `value` inicial y luego una cadena (aviso de React: "A component is changing an uncontrolled input to be controlled").',
    ],
    miniGame: {
      id: 'mg-d3',
      day: 3,
      title: 'Mini-Juego: Refactoriza el Bindeo Bidireccional',
      subtitle: 'Eliminación de mutación directa en props y conversión a flujo unidireccional',
      category: 'two_way_binding',
      scenario: 'Un desarrollador creó un componente modal hijo e intenta cerrar el modal modificando directamente la prop que le pasó el padre.',
      buggyCode: `export const ChildModal = ({ isOpen }: { isOpen: boolean }) => {
  if (!isOpen) return null;

  const handleClose = () => {
    // BUG TÍPICO DE DEV ANGULAR: Intentar reasignar la prop
    // isOpen = false; // Error en TypeScript / No re-renderiza el padre
  };

  return (
    <div className="modal">
      <button onClick={handleClose}>Cerrar</button>
    </div>
  );
};`,
      question: '¿Cuál es la forma canónica en React para permitir que el hijo solicite el cierre del modal?',
      options: [
        {
          id: 'opt1',
          text: 'Crear un Subject de RxJS dentro del modal y emitir en handleClose.',
          isCorrect: false,
          explanation: 'Sobreingeniería innecesaria en React.',
        },
        {
          id: 'opt2',
          text: 'Hacer que el padre pase una prop `onClose: () => void` y que el hijo la invoque en el botón.',
          isCorrect: true,
          explanation: '¡Exacto! El padre es el dueño de la verdad del estado (`isOpen`) y le proporciona al hijo un canal de comunicación seguro.',
        },
        {
          id: 'opt3',
          text: 'Modificar el objeto window.location.',
          isCorrect: false,
          explanation: 'Incorrecto.',
        },
      ],
      fixedCode: `// Solución idiomática
export const ChildModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;
  return (
    <div className="modal">
      <button type="button" onClick={onClose}>Cerrar</button>
    </div>
  );
};`,
      architecturalTakeaway: 'En React, los componentes son cajas puras: reciben datos por props y notifican intenciones mediante callbacks. Jamás intentes escribir sobre las props recibidas.',
    },
    safetyNets: {
      'd3-p1': {
        challengeId: 'd3-p1',
        angularSolution: `// Angular Two-way binding / CVA
@Component({
  template: '<label>{{ label }}</label><input [value]="value" (input)="onChange.emit($any($event.target).value)" />'
})
export class TextInputComp { @Input() label = ''; @Input() value = ''; @Output() onChange = new EventEmitter<string>(); }`,
        mentalTranspilationSteps: [
          'Paso 1: Unificar `@Input()` y `@Output()` en una única interfaz `TextInputProps`',
          'Paso 2: Usar `React.useId()` para vincular `<label htmlFor={id}>` y `<input id={id}>` de forma accesible',
          'Paso 3: Exponer `aria-invalid={Boolean(error)}` y mostrar `<p>` cuando exista error',
        ],
        reactIdiomaticSolution: `const id = React.useId();
return (
  <div>
    <label htmlFor={id}>{label}</label>
    <input id={id} value={value} onChange={e => onChange(e.target.value)} aria-invalid={Boolean(error)} />
    {error && <p>{error}</p>}
  </div>
);`,
        keyDifferencesExplained: [
          'Sin boilerplate de ControlValueAccessor: un input controlado en React es solo `value` + `onChange`.',
        ],
      },
      'd3-p2': {
        challengeId: 'd3-p2',
        angularSolution: `// Angular Stepper + FormGroup
step = signal<1 | 2 | 3>(1);
form = this.fb.group({ name: ['', Validators.required], email: ['', Validators.email] });`,
        mentalTranspilationSteps: [
          'Paso 1: Elevar `step` y `data` al componente padre `MultiStepWizard`',
          'Paso 2: Derivar `isStep1Valid` puramente sin `useEffect`',
          'Paso 3: Dividir cada paso en subcomponentes puros (`WizardStep1..3`) manteniendo funciones pequeñas',
        ],
        reactIdiomaticSolution: `const [step, setStep] = useState<1 | 2 | 3>(1);
const [data, setData] = useState<WizardData>({ name: '', email: '', plan: 'free' });
const isStep1Valid = data.name.trim().length > 0 && data.email.includes('@');`,
        keyDifferencesExplained: [
          'Como el estado `data` reside en el padre, retroceder de paso preserva el borrador automáticamente.',
        ],
      },
      'd3-p3': {
        challengeId: 'd3-p3',
        angularSolution: `// Angular @ContentChildren + TabPanel
@Component({ selector: 'app-tabs', template: '<ng-content></ng-content>' })
export class TabsComp { activeTab = signal('general'); }`,
        mentalTranspilationSteps: [
          'Paso 1: Reemplazar la inyección jerárquica de `@ContentChildren` por `createContext<TabsContextValue | null>(null)`',
          'Paso 2: Exponer un custom hook `useTabs()` que lance error descriptivo si falta `<Tabs>`',
          'Paso 3: Asignar roles WAI-ARIA `tablist`, `tab` (`aria-selected`) y `tabpanel`',
        ],
        reactIdiomaticSolution: `const TabsContext = createContext<TabsContextValue | null>(null);
export const Tabs: React.FC<{ defaultTab: string; children: React.ReactNode }> = ({ defaultTab, children }) => {
  const [activeTab, setActiveTab] = useState(defaultTab);
  return <TabsContext.Provider value={{ activeTab, setActiveTab }}>{children}</TabsContext.Provider>;
};`,
        keyDifferencesExplained: [
          'Los Compound Components logran inversión de control sin acoplar el markup hijo.',
        ],
      },
    },
    tieredChallenges: [
      {
        tier: 1,
        tierName: 'Calentamiento',
        title: 'Nivel 1: Input Tipado Reutilizable con Validación Visual',
        estimatedMinutes: 15,
        description: 'Crea un componente `TextInput` que reciba label, value, onChange, error opcional y maneje estados visuales de foco y error.',
        instructions: [
          'Props con TypeScript estricto.',
          'Accesibilidad: atributos id y aria-invalid sincronizados.',
          'Muestra el mensaje de error si está presente.',
        ],
        angularPerspective: 'En Angular crearías un ControlValueAccessor (CVA). En React un input reutilizable es simplemente un componente de 15 líneas con props estándar.',
        hints: [
          'Asocia siempre el `<label htmlFor={id}>` con `<input id={id}>` usando `React.useId()` para accesibilidad real.',
          'Pasa `value` y `onChange={e => onChange(e.target.value)}` al `<input />` nativo y marca `aria-invalid={Boolean(error)}`.',
          'Renderiza `{error && <p role="alert">{error}</p>}` debajo del input solo cuando exista mensaje de error.',
        ],
        starterCode: `import React from 'react';

export interface TextInputProps {
  label: string;
  value: string;
  onChange: (val: string) => void;
  error?: string;
}

export const TextInput: React.FC<TextInputProps> = () => {
  return <div>Input</div>;
};`,
        solutionCode: `import React from 'react';

export interface TextInputProps {
  label: string;
  value: string;
  onChange: (val: string) => void;
  error?: string;
  placeholder?: string;
}

export const TextInput: React.FC<TextInputProps> = ({
  label,
  value,
  onChange,
  error,
  placeholder,
}) => {
  const id = React.useId();

  return (
    <div className="space-y-1 text-xs">
      <label htmlFor={id} className="block font-medium text-gray-300">
        {label}
      </label>
      <input
        id={id}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        className={\`w-full border rounded px-2.5 py-1.5 text-xs bg-transparent \${
          error ? 'border-red-500' : 'border-gray-700 focus:border-blue-500'
        }\`}
      />
      {error && <p className="text-[11px] text-red-400">{error}</p>}
    </div>
  );
};`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { TextInput } from './App';

describe('Día 3 Nivel 1 · TextInput Controlado', () => {
  it('asocia label con input y propaga cambios hacia el padre', async () => {
    let lastVal = '';
    const view = render(React.createElement(TextInput, {
      label: 'Correo',
      value: 'ana@dev.es',
      onChange: (v: string) => { lastVal = v; },
    }));
    await waitFor(() => expect(view.getByLabelText('Correo')).toBeTruthy());
    const input = view.getByLabelText('Correo');
    expect(input.value).toBe('ana@dev.es');
    expect(input.getAttribute('aria-invalid')).toBe('false');
    fireEvent.change(input, { target: { value: 'nuevo@dev.es' } });
    expect(lastVal).toBe('nuevo@dev.es');
  });

  it('marca aria-invalid="true" y muestra el mensaje de error', async () => {
    const view = render(React.createElement(TextInput, {
      label: 'Nombre',
      value: '',
      onChange: () => {},
      error: 'Campo obligatorio',
    }));
    await waitFor(() => {
      const input = view.getByLabelText('Nombre');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(view.container.textContent).toContain('Campo obligatorio');
    });
  });
});`,
        testCases: [
          { name: 'Flujo de valor unidireccional', assertion: 'onChange notifica cada pulsación de tecla al padre' },
        ],
      },
      {
        tier: 2,
        tierName: 'Producción',
        title: 'Nivel 2: Asistente Multi-paso (Wizard) con Preservación de Borrador',
        estimatedMinutes: 20,
        description: 'Implementa un formulario de 3 pasos (Datos Personales -> Preferencias -> Confirmación) con validación por paso y navegación adelante/atrás.',
        instructions: [
          'Estado centralizado en el componente padre.',
          'No permitir avanzar al siguiente paso si el paso actual tiene campos requeridos vacíos.',
          'Preservar datos si el usuario retrocede al paso anterior.',
        ],
        angularPerspective: 'En Angular tendrías un stepper con formGroups anidados. En React, el padre gestiona `{ step, formData }` y renderiza condicionalmente el sub-formulario.',
        hints: [
          'Usa una unión discriminada o type para el paso: `1 | 2 | 3` y estado compartido `{ name, email, plan }`.',
          'Deriva `isStep1Valid = data.name.trim().length > 0 && data.email.includes("@")` para deshabilitar "Siguiente".',
          'Divide cada paso en subcomponentes puros (`WizardStep1`, `WizardStep2`, `WizardStep3`) manteniendo la verdad en el padre.',
        ],
        starterCode: `import React, { useState } from 'react';

export const MultiStepWizard: React.FC = () => {
  // Paso 1: Implementar wizard de 3 pasos
  return <div>Wizard</div>;
};`,
        solutionCode: `import React, { useState } from 'react';

interface WizardData {
  name: string;
  email: string;
  plan: 'free' | 'pro';
}

const WizardStep1: React.FC<{
  data: WizardData;
  isValid: boolean;
  onChange: (patch: Partial<WizardData>) => void;
  onNext: () => void;
}> = ({ data, isValid, onChange, onNext }) => (
  <div className="space-y-2">
    <input
      value={data.name}
      onChange={e => onChange({ name: e.target.value })}
      placeholder="Nombre completo"
      className="w-full border rounded px-2 py-1 text-xs"
    />
    <input
      value={data.email}
      onChange={e => onChange({ email: e.target.value })}
      placeholder="Correo electrónico"
      className="w-full border rounded px-2 py-1 text-xs"
    />
    <button
      type="button"
      disabled={!isValid}
      onClick={onNext}
      className="bg-blue-600 text-white px-3 py-1 rounded disabled:opacity-50"
    >
      Siguiente →
    </button>
  </div>
);

const WizardStep2: React.FC<{
  plan: 'free' | 'pro';
  onChangePlan: (plan: 'free' | 'pro') => void;
  onBack: () => void;
  onNext: () => void;
}> = ({ plan, onChangePlan, onBack, onNext }) => (
  <div className="space-y-2">
    <label className="block">Elige tu plan:</label>
    <select
      value={plan}
      onChange={e => onChangePlan(e.target.value as 'free' | 'pro')}
      className="w-full border rounded px-2 py-1 text-xs"
    >
      <option value="free">Gratuito (0€/mes)</option>
      <option value="pro">Profesional (29€/mes)</option>
    </select>
    <div className="flex gap-2">
      <button type="button" onClick={onBack} className="border px-3 py-1 rounded">
        ← Atrás
      </button>
      <button type="button" onClick={onNext} className="bg-blue-600 text-white px-3 py-1 rounded">
        Revisar →
      </button>
    </div>
  </div>
);

const WizardStep3: React.FC<{
  data: WizardData;
  completed: boolean;
  onBack: () => void;
  onComplete: () => void;
}> = ({ data, completed, onBack, onComplete }) => (
  <div className="space-y-2">
    <div className="bg-gray-800 p-2 rounded space-y-1">
      <div><strong>Nombre:</strong> {data.name}</div>
      <div><strong>Email:</strong> {data.email}</div>
      <div><strong>Plan:</strong> {data.plan.toUpperCase()}</div>
    </div>
    {completed && (
      <div className="text-emerald-400 font-semibold">¡Inscripción completada!</div>
    )}
    <div className="flex gap-2">
      <button type="button" onClick={onBack} className="border px-3 py-1 rounded">
        ← Atrás
      </button>
      <button
        type="button"
        onClick={onComplete}
        className="bg-green-600 text-white px-3 py-1 rounded font-semibold"
      >
        Completar Inscripción ✓
      </button>
    </div>
  </div>
);

const STEP_LABELS: Array<{ num: 1 | 2 | 3; label: string }> = [
  { num: 1, label: '1. Datos' },
  { num: 2, label: '2. Plan' },
  { num: 3, label: '3. Confirmar' },
];

const WizardHeader: React.FC<{ step: 1 | 2 | 3 }> = ({ step }) => (
  <div className="flex justify-between border-b pb-2">
    {STEP_LABELS.map(item => (
      <span key={item.num} className={step === item.num ? 'font-bold text-blue-400' : 'text-gray-500'}>
        {item.label}
      </span>
    ))}
  </div>
);

export const MultiStepWizard: React.FC = () => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [completed, setCompleted] = useState(false);
  const [data, setData] = useState<WizardData>({ name: '', email: '', plan: 'free' });

  const isStep1Valid = Boolean(data.name.trim()) && data.email.includes('@');
  const patchData = (patch: Partial<WizardData>) => setData(prev => ({ ...prev, ...patch }));

  return (
    <div className="p-4 border rounded space-y-4 max-w-md text-xs">
      <WizardHeader step={step} />
      {step === 1 && <WizardStep1 data={data} isValid={isStep1Valid} onChange={patchData} onNext={() => setStep(2)} />}
      {step === 2 && <WizardStep2 plan={data.plan} onChangePlan={plan => patchData({ plan })} onBack={() => setStep(1)} onNext={() => setStep(3)} />}
      {step === 3 && <WizardStep3 data={data} completed={completed} onBack={() => setStep(2)} onComplete={() => setCompleted(true)} />}
    </div>
  );
};`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { MultiStepWizard } from './App';

describe('Día 3 Nivel 2 · MultiStepWizard', () => {
  it('bloquea avanzar en Paso 1 sin datos válidos y preserva borrador al navegar', async () => {
    const view = render(React.createElement(MultiStepWizard));
    await waitFor(() => expect(view.getByPlaceholderText('Nombre completo')).toBeTruthy());
    const nextBtn = view.getByText('Siguiente');
    expect(nextBtn.disabled).toBe(true);

    fireEvent.change(view.getByPlaceholderText('Nombre completo'), { target: { value: 'Laura' } });
    fireEvent.change(view.getByPlaceholderText('Correo electrónico'), { target: { value: 'laura@acme.dev' } });
    await waitFor(() => expect(nextBtn.disabled).toBe(false));

    fireEvent.click(nextBtn);
    await waitFor(() => expect(view.container.querySelector('select')).toBeTruthy());
    const select = view.container.querySelector('select');
    if (!select) throw new Error('Select de plan no encontrado');
    fireEvent.change(select, { target: { value: 'pro' } });
    fireEvent.click(view.getByText('Revisar'));

    await waitFor(() => {
      expect(view.container.textContent).toContain('Laura');
      expect(view.container.textContent).toContain('PRO');
    });

    fireEvent.click(view.getByText('Atrás'));
    await waitFor(() => {
      const selectBack = view.container.querySelector('select');
      expect(selectBack?.value).toBe('pro');
    });
  });
});`,
        testCases: [
          { name: 'Navegación multi-paso', assertion: 'Permite avanzar y retroceder sin perder información' },
        ],
      },
      {
        tier: 3,
        tierName: 'Optimización',
        title: 'Nivel 3: Patrón Compound Components con Inversión de Control',
        estimatedMinutes: 25,
        description: 'Construye un sistema de pestañas flexibles (`Tabs`, `TabsList`, `Tab`, `TabPanel`) que comparta el estado activo mediante un contexto acotado sin acoplar la estructura del DOM.',
        instructions: [
          'Usa React.createContext para coordinar activeTab y setActiveTab.',
          'El usuario debe poder colocar cualquier elemento HTML entre las pestañas.',
          'Soporta accesibilidad con teclado (roles tab, tablist y tabpanel).',
        ],
        angularPerspective: 'En Angular usarías @ContentChildren() y QueryList. En React, el patrón Compound Components con Context interno es el estándar de librerías como Radix UI o Headless UI.',
        hints: [
          'Crea un `TabsContext` con `{ activeTab, setActiveTab }` sin acoplar la posición de los hijos.',
          'Los subcomponentes (`Tab`, `TabPanel`) consumen el contexto mediante un custom hook `useTabs()` con guarda de error.',
          'Añade roles `tablist`, `tab` con `aria-selected={activeTab === id}` y `tabpanel` para accesibilidad.',
        ],
        starterCode: `import React, { createContext, useContext, useState } from 'react';

export const TabsExample: React.FC = () => {
  return <div>Tabs</div>;
};`,
        solutionCode: `import React, { createContext, useContext, useState } from 'react';

interface TabsContextValue {
  activeTab: string;
  setActiveTab: (id: string) => void;
}

const TabsContext = createContext<TabsContextValue | null>(null);

const useTabs = () => {
  const ctx = useContext(TabsContext);
  if (!ctx) throw new Error('Los subcomponentes de Tabs deben usarse dentro de <Tabs />');
  return ctx;
};

export const Tabs: React.FC<{ defaultTab: string; children: React.ReactNode }> = ({
  defaultTab,
  children,
}) => {
  const [activeTab, setActiveTab] = useState(defaultTab);
  return (
    <TabsContext.Provider value={{ activeTab, setActiveTab }}>
      <div className="space-y-2">{children}</div>
    </TabsContext.Provider>
  );
};

export const TabList: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div role="tablist" className="flex gap-1 border-b border-gray-700 pb-1">
    {children}
  </div>
);

export const Tab: React.FC<{ id: string; children: React.ReactNode }> = ({ id, children }) => {
  const { activeTab, setActiveTab } = useTabs();
  const isActive = activeTab === id;

  return (
    <button
      role="tab"
      type="button"
      aria-selected={isActive}
      onClick={() => setActiveTab(id)}
      className={\`px-3 py-1 text-xs rounded-t font-medium transition-colors \${
        isActive
          ? 'bg-blue-600 text-white'
          : 'text-gray-400 hover:text-white hover:bg-gray-800'
      }\`}
    >
      {children}
    </button>
  );
};

export const TabPanel: React.FC<{ id: string; children: React.ReactNode }> = ({
  id,
  children,
}) => {
  const { activeTab } = useTabs();
  if (activeTab !== id) return null;
  return (
    <div role="tabpanel" className="p-3 text-xs bg-gray-900 rounded">
      {children}
    </div>
  );
};

export const TabsExample: React.FC = () => (
  <Tabs defaultTab="general">
    <TabList>
      <Tab id="general">General</Tab>
      <Tab id="security">Seguridad</Tab>
    </TabList>
    <TabPanel id="general">Contenido de configuración general</TabPanel>
    <TabPanel id="security">Configuración de contraseñas y 2FA</TabPanel>
  </Tabs>
);`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { TabsExample } from './App';

describe('Día 3 Nivel 3 · Compound Tabs', () => {
  it('muestra el panel por defecto y cambia al hacer clic en otra pestaña', async () => {
    const view = render(React.createElement(TabsExample));
    await waitFor(() => {
      expect(view.container.textContent).toContain('configuración general');
      expect(view.container.textContent).not.toContain('2FA');
    });
    const secTab = view.getByText('Seguridad');
    expect(secTab.getAttribute('aria-selected')).toBe('false');
    fireEvent.click(secTab);
    await waitFor(() => {
      expect(secTab.getAttribute('aria-selected')).toBe('true');
      expect(view.container.textContent).toContain('2FA');
      expect(view.container.textContent).not.toContain('configuración general');
    });
  });
});`,
        testCases: [
          { name: 'Inversión de control', assertion: 'Permite componer pestañas con marcado libre' },
        ],
      },
    ],
  },

  // ==========================================
  // DÍA 4: Estado Global y Arquitectura sin DI
  // ==========================================
  {
    day: 4,
    title: 'Día 4: Estado Global y Arquitectura sin Inyección de Dependencias (DI) · De Servicios Injectables a Context API, Reducers y Zustand',
    subtitle: 'La Trampa de Context como State Manager, Máquinas de Estado Predecibles y Suscripciones Atómicas',
    targetMinutes: 115,
    blockTimes: { theory: 25, bridge: 20, practice: 45, miniGame: 10, exam: 15 },
    asciiDiagram: `
+-----------------------------------------------------------------------------------------+
|                    ESTADO GLOBAL: SERVICIOS DI vs CONTEXT vs STORES                     |
|                                                                                         |
|   ANGULAR (Singleton Service DI):                                                       |
|   @Injectable({ providedIn: 'root' })                                                   |
|   export class AuthService {                                                            |
|     user$ = new BehaviorSubject(null);                                                  |
|   }                                                                                     |
|   Cualquier componente hace: inject(AuthService) y lee síncronamente.                   |
|                                                                                         |
|   REACT CONTEXT (Inyección de Dependencias en el Árbol):                                |
|   <AuthContext.Provider value={auth}>                                                   |
|     <App /> ---> ¡OJO! Cada cambio en 'value' re-renderiza a TODOS los useContext()!    |
|   </AuthContext.Provider>                                                               |
|                                                                                         |
|   REACT MODERNO (Zustand / Redux con Suscripción Fina por Selector):                    |
|   const useAuthStore = create((set) => ({ user: null, login: ... }));                   |
|   // Componente A solo escucha el username:                                             |
|   const username = useAuthStore(state => state.user?.name);                             |
|   // Si el token o permisos cambian, ¡Componente A NO se re-renderiza!                  |
+-----------------------------------------------------------------------------------------+`,
    conceptMappings: [
      {
        angularConcept: '@Injectable({ providedIn: \'root\' })',
        reactConcept: 'Zustand Store externo o React Context con Provider en la raíz',
        mentalShift: 'Angular tiene un motor jerárquico de Inyección de Dependencias en tiempo de compilación/ejecución. React no tiene inyector; los datos fluyen por el árbol de componentes (Context) o mediante un store observable externo (Zustand).',
        pitfall: 'Usar React Context para datos que cambian a alta frecuencia (timers, posiciones del ratón, inputs). Context no tiene selectores atómicos nativos; si el valor cambia, todos los consumidores se re-renderizan.',
        ruleOfThumb: 'Context para datos que cambian poco (tema, sesión de usuario, idioma). Zustand o reducers para estado complejo o de alta frecuencia.',
      },
      {
        angularConcept: 'BehaviorSubject<T> / Signals en Servicios',
        reactConcept: 'useReducer con acciones tipadas (Uniones Discriminadas)',
        mentalShift: 'En React, modelar el estado mediante un reducer garantiza que las transiciones sean funciones puras (State + Action => NewState), facilitando auditoría, tests y reversión optimista.',
        pitfall: 'Tener 8 useState individuales en un componente que se actualizan juntos creando inconsistencias intermedias.',
        ruleOfThumb: 'Si tienes estados interdependientes (isLoading, data, error), unifica en useReducer.',
      },
    ],
    codeComparisons: [
      {
        title: 'Gestor de Carrito de Compras: Service vs useReducer / Store',
        angularCode: `// Angular Service con Signal
@Injectable({ providedIn: 'root' })
export class CartService {
  items = signal<CartItem[]>([]);

  addItem(item: CartItem) {
    this.items.update(list => [...list, item]);
  }
}`,
        reactCode: `// React 19 con useReducer / Store Tipado
type CartAction =
  | { type: 'ADD_ITEM'; payload: CartItem }
  | { type: 'REMOVE_ITEM'; payload: string }
  | { type: 'CLEAR' };

export function cartReducer(state: CartItem[], action: CartAction): CartItem[] {
  switch (action.type) {
    case 'ADD_ITEM':
      return [...state, action.payload];
    case 'REMOVE_ITEM':
      return state.filter(i => i.id !== action.payload);
    case 'CLEAR':
      return [];
    default:
      return state;
  }
}

// O usando un micro-store estilo Zustand:
// const useCart = create((set) => ({ ... }))`,
        architecturalNotes: [
          'El reducer es 100% puro y testable sin necesidad de montar DOM ni inicializar frameworks.',
          'Las acciones expresan "intenciones del usuario", no mutaciones crudas.',
        ],
      },
    ],
    pitfalls: [
      'Poner todo el estado de la aplicación en un único Context monolítico.',
      'No separar el Contexto de Datos del Contexto de Despacho (StateContext vs DispatchContext).',
    ],
    miniGame: {
      id: 'mg-d4',
      day: 4,
      title: 'Mini-Juego: El Dilema del Service vs Context',
      subtitle: 'Separación de State y Dispatch para aislar renders masivos',
      category: 'service_vs_context',
      scenario: 'Una aplicación tiene un contexto global con `user` y una función `logout`. Un componente Navbar solo necesita invocar `logout()`, pero se re-renderiza innecesariamente cada vez que el perfil del usuario se actualiza en segundo plano.',
      buggyCode: `const AuthContext = createContext<{ user: User; logout: () => void } | null>(null);

export const Navbar = () => {
  // BUG: Solo necesita la función 'logout', pero como user cambia,
  // este componente se re-renderiza siempre.
  const { logout } = useContext(AuthContext)!;
  return <button onClick={logout}>Salir</button>;
};`,
      question: '¿Cómo evitas que `Navbar` se vuelva a renderizar cuando el `user` cambia en el contexto?',
      options: [
        {
          id: 'opt1',
          text: 'Poner React.memo en el botón.',
          isCorrect: false,
          explanation: 'useContext se ejecuta antes de cualquier comparación de memoización en el componente.',
        },
        {
          id: 'opt2',
          text: 'Dividir en dos contextos: AuthStateContext (para `user`) y AuthDispatchContext (para `logout`), o usar un selector con Zustand.',
          isCorrect: true,
          explanation: '¡Exacto! Como las funciones de despacho son estables, AuthDispatchContext nunca cambia su valor, evitando re-renders en componentes que solo ejecutan acciones.',
        },
        {
          id: 'opt3',
          text: 'Eliminar el contexto y guardar el usuario en una cookie.',
          isCorrect: false,
          explanation: 'No soluciona la reactividad.',
        },
      ],
      fixedCode: `// Solución: Contextos separados
const AuthStateContext = createContext<User | null>(null);
const AuthDispatchContext = createContext<(() => void) | null>(null);

export const Navbar = () => {
  const logout = useContext(AuthDispatchContext)!;
  return <button type="button" onClick={logout}>Salir</button>;
};`,
      architecturalTakeaway: 'Separa el estado que cambia frecuentemente de las acciones estables cuando uses React Context.',
    },
    safetyNets: {
      'd4-p1': {
        challengeId: 'd4-p1',
        angularSolution: `// Angular Service inyectable con Signals
@Injectable({ providedIn: 'root' })
export class PreferencesService {
  theme = signal<'light' | 'dark'>('dark');
  fontSize = signal<'sm' | 'md' | 'lg'>('md');
  setTheme(t: 'light' | 'dark') { this.theme.set(t); }
  setFontSize(s: 'sm' | 'md' | 'lg') { this.fontSize.set(s); }
}`,
        mentalTranspilationSteps: [
          'Paso 1: Crear PreferencesContext = createContext<PreferencesContextValue | null>(null)',
          'Paso 2: Envolver el árbol con PreferencesProvider y memoizar `value` con useMemo',
          'Paso 3: Exponer usePreferences() validando que `ctx !== null` dentro del Provider',
        ],
        reactIdiomaticSolution: `export const usePreferences = () => {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences must be used within PreferencesProvider');
  return ctx;
};`,
        keyDifferencesExplained: [
          'El Provider delimita el alcance del servicio en el árbol React sin contenedor DI global.',
          'Memoizar `value` evita re-renders innecesarios de consumidores cuando el padre re-renderiza por otro motivo.',
        ],
      },
      'd4-p2': {
        challengeId: 'd4-p2',
        angularSolution: `// Angular NgRx ComponentStore / Signal Store
addOrIncrement(item: { id: string; name: string; price: number }) {
  this.items.update(list => list.some(i => i.id === item.id)
    ? list.map(i => i.id === item.id ? { ...i, quantity: i.quantity + 1 } : i)
    : [...list, { ...item, quantity: 1 }]);
}`,
        mentalTranspilationSteps: [
          'Paso 1: Modelar CartAction como Unión Discriminada TypeScript',
          'Paso 2: Extraer funciones puras addCartItem / setCartItemQty para mantener baja complejidad',
          'Paso 3: Conectar `useReducer(cartReducer, [])` dentro de ShoppingCartReducerDemo',
        ],
        reactIdiomaticSolution: `const [items, dispatch] = useReducer(cartReducer, []);
// Despacho declarativo:
dispatch({ type: 'ADD', payload: { id: 'p1', name: 'Teclado', price: 50 } });`,
        keyDifferencesExplained: [
          'useReducer centraliza invariantes de dominio en funciones puras sin depender de librerías externas.',
        ],
      },
      'd4-p3': {
        challengeId: 'd4-p3',
        angularSolution: `// Angular BehaviorSubject / Signal Store con selectores
private state$ = new BehaviorSubject<T>(initialState);
select<S>(selector: (s: T) => S) {
  return this.state$.pipe(map(selector), distinctUntilChanged());
}`,
        mentalTranspilationSteps: [
          'Paso 1: Mantener `state` en closure y un `Set<() => void>` de listeners',
          'Paso 2: Soportar `Partial<T>` o función updater tipada sin usar `any`',
          'Paso 3: Conectar `useSimpleStore` con `useSyncExternalStore(store.subscribe, () => selector(store.getState()))`',
        ],
        reactIdiomaticSolution: `export function useSimpleStore<T, S>(
  store: ReturnType<typeof createSimpleStore<T>>,
  selector: (state: T) => S
): S {
  return useSyncExternalStore(store.subscribe, () => selector(store.getState()), () => selector(store.getState()));
}`,
        keyDifferencesExplained: [
          'useSyncExternalStore suscribe el componente al store externo evitando Context waterfall y tearing concurrente.',
        ],
      },
    },
    tieredChallenges: [
      {
        tier: 1,
        tierName: 'Calentamiento',
        title: 'Nivel 1: Proveedor de Tema y Preferencias con Context',
        estimatedMinutes: 15,
        description: 'Construye un `PreferencesContext` que exponga tema (claro/oscuro), tamaño de fuente y funciones para actualizar preferencias, montado en `PreferencesTest`.',
        instructions: [
          'Define la interfaz de preferencias (`theme` y `fontSize`).',
          'Implementa `PreferencesProvider` y `usePreferences` con validación fuera del Provider.',
          'Conecta dos componentes hermanos dentro de `PreferencesTest` que compartan el estado.',
        ],
        angularPerspective: 'En Angular inyectarías un PreferencesService. En React usas un Provider envolvente + useContext.',
        hints: [
          'Crea `PreferencesContext = createContext<PreferencesContextValue | null>(null)` y verifica `if (!ctx) throw new Error(...)` dentro de `usePreferences`.',
          'Envuelve los setters y `preferences` en `useMemo` dentro de `PreferencesProvider` para estabilizar la referencia de `value`.',
          'Angular `@Injectable({ providedIn: "root" })` -> React `<PreferencesProvider>{children}</PreferencesProvider>` + `usePreferences()`.',
        ],
        starterCode: `import React, { createContext, useContext, useState } from 'react';

export const PreferencesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <>{children}</>
);

export function usePreferences() {
  return {
    preferences: { theme: 'dark' as const, fontSize: 'md' as const },
    setTheme: (_t: 'light' | 'dark') => {},
    setFontSize: (_s: 'sm' | 'md' | 'lg') => {},
  };
}

export const PreferencesTest: React.FC = () => {
  return <div>Preferences</div>;
};`,
        solutionCode: `import React, { createContext, useContext, useMemo, useState } from 'react';

interface Preferences {
  theme: 'light' | 'dark';
  fontSize: 'sm' | 'md' | 'lg';
}

interface PreferencesContextValue {
  preferences: Preferences;
  setTheme: (t: 'light' | 'dark') => void;
  setFontSize: (s: 'sm' | 'md' | 'lg') => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export const PreferencesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preferences, setPreferences] = useState<Preferences>({
    theme: 'dark',
    fontSize: 'md',
  });

  const value = useMemo(
    () => ({
      preferences,
      setTheme: (theme: 'light' | 'dark') => setPreferences(p => ({ ...p, theme })),
      setFontSize: (fontSize: 'sm' | 'md' | 'lg') => setPreferences(p => ({ ...p, fontSize })),
    }),
    [preferences]
  );

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
};

export const usePreferences = () => {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences must be used within PreferencesProvider');
  return ctx;
};

const PreferencesControls: React.FC = () => {
  const { preferences, setTheme, setFontSize } = usePreferences();
  return (
    <div className="flex gap-2">
      <button
        type="button"
        onClick={() => setTheme(preferences.theme === 'dark' ? 'light' : 'dark')}
        className="border px-2 py-1 rounded"
      >
        Cambiar tema
      </button>
      <button
        type="button"
        onClick={() => setFontSize(preferences.fontSize === 'md' ? 'lg' : 'md')}
        className="border px-2 py-1 rounded"
      >
        Cambiar fuente
      </button>
    </div>
  );
};

const PreferencesSummary: React.FC = () => {
  const { preferences } = usePreferences();
  return (
    <div data-testid="prefs-summary">
      Tema: {preferences.theme} | Fuente: {preferences.fontSize}
    </div>
  );
};

export const PreferencesTest: React.FC = () => (
  <PreferencesProvider>
    <div className="p-4 border rounded space-y-2 text-xs">
      <PreferencesSummary />
      <PreferencesControls />
    </div>
  </PreferencesProvider>
);`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { PreferencesProvider, usePreferences, PreferencesTest } from './App';

describe('Día 4 Nivel 1 · PreferencesContext', () => {
  it('sincroniza preferencias entre componentes hermanos dentro del Provider', async () => {
    const view = render(React.createElement(PreferencesTest));
    await waitFor(() => {
      expect(view.container.textContent).toContain('dark');
      expect(view.container.textContent).toContain('md');
    });
    fireEvent.click(view.getByText('Cambiar tema'));
    fireEvent.click(view.getByText('Cambiar fuente'));
    await waitFor(() => {
      expect(view.container.textContent).toContain('light');
      expect(view.container.textContent).toContain('lg');
    });
  });

  it('comparte el mismo estado cuando se usa PreferencesProvider personalizado', async () => {
    const Probe: React.FC = () => {
      const ctx = usePreferences();
      return React.createElement(
        'button',
        { type: 'button', onClick: () => ctx.setTheme('light') },
        'Tema actual: ' + ctx.preferences.theme
      );
    };
    const view = render(
      React.createElement(PreferencesProvider, null, React.createElement(Probe))
    );
    await waitFor(() => expect(view.container.textContent).toContain('Tema actual: dark'));
    fireEvent.click(view.getByRole('button'));
    await waitFor(() => expect(view.container.textContent).toContain('Tema actual: light'));
  });
});`,
        testCases: [
          { name: 'Provider Context', assertion: 'Expone estado y setters a cualquier profundidad' },
        ],
      },
      {
        tier: 2,
        tierName: 'Producción',
        title: 'Nivel 2: Carrito con useReducer y Transiciones Atómicas',
        estimatedMinutes: 20,
        description: 'Diseña una máquina de estado completa para un carrito de compras usando `useReducer` con acciones estrictas: ADD, REMOVE, SET_QTY y CLEAR.',
        instructions: [
          'Acciones modeladas como Unión Discriminada en TypeScript.',
          'Invariante: La cantidad nunca puede ser inferior a 1; si llega a 0, se elimina.',
          'Evita duplicar items: si se añade un item que ya existe, incrementa su `quantity`.',
        ],
        angularPerspective: 'En Angular se suele hacer en un servicio NgRx ComponentStore. En React, useReducer es nativo del core sin librerías externas.',
        hints: [
          'Escribe la función pura `cartReducer(state, action)` fuera del componente con helpers puros para ADD y SET_QTY.',
          'Comprueba si el item ya existe con `state.some(i => i.id === payload.id)` antes de mapear o anexar.',
          'NgRx Reducer -> `export function cartReducer(state: CartItem[], action: CartAction): CartItem[]` + `useReducer(cartReducer, [])`.',
        ],
        starterCode: `import React, { useReducer } from 'react';

export interface CartItem { id: string; name: string; price: number; quantity: number; }
export type CartAction =
  | { type: 'ADD'; payload: { id: string; name: string; price: number } }
  | { type: 'REMOVE'; payload: { id: string } }
  | { type: 'SET_QTY'; payload: { id: string; quantity: number } }
  | { type: 'CLEAR' };

export function cartReducer(state: CartItem[], _action: CartAction): CartItem[] {
  return state;
}

export const ShoppingCartReducerDemo: React.FC = () => {
  const [items] = useReducer(cartReducer, []);
  return <div>Cart ({items.length})</div>;
};`,
        solutionCode: `import React, { useReducer } from 'react';

export interface CartItem { id: string; name: string; price: number; quantity: number; }

export type CartAction =
  | { type: 'ADD'; payload: { id: string; name: string; price: number } }
  | { type: 'REMOVE'; payload: { id: string } }
  | { type: 'SET_QTY'; payload: { id: string; quantity: number } }
  | { type: 'CLEAR' };

function addCartItem(state: CartItem[], payload: { id: string; name: string; price: number }): CartItem[] {
  const exists = state.some(i => i.id === payload.id);
  if (exists) {
    return state.map(item => (item.id === payload.id ? { ...item, quantity: item.quantity + 1 } : item));
  }
  return [...state, { ...payload, quantity: 1 }];
}

function setCartItemQty(state: CartItem[], payload: { id: string; quantity: number }): CartItem[] {
  if (payload.quantity <= 0) {
    return state.filter(i => i.id !== payload.id);
  }
  return state.map(item => (item.id === payload.id ? { ...item, quantity: payload.quantity } : item));
}

export function cartReducer(state: CartItem[], action: CartAction): CartItem[] {
  if (action.type === 'ADD') return addCartItem(state, action.payload);
  if (action.type === 'REMOVE') return state.filter(i => i.id !== action.payload.id);
  if (action.type === 'SET_QTY') return setCartItemQty(state, action.payload);
  if (action.type === 'CLEAR') return [];
  return state;
}

export const ShoppingCartReducerDemo: React.FC = () => {
  const [items, dispatch] = useReducer(cartReducer, []);

  return (
    <div className="p-4 border rounded space-y-3 text-xs">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => dispatch({ type: 'ADD', payload: { id: 'p1', name: 'Teclado', price: 50 } })}
          className="bg-blue-600 text-white px-2.5 py-1 rounded"
        >
          + Teclado (50€)
        </button>
        <button
          type="button"
          onClick={() => dispatch({ type: 'CLEAR' })}
          className="border px-2.5 py-1 rounded"
        >
          Vaciar
        </button>
      </div>

      <div className="space-y-1">
        {items.map(item => (
          <div key={item.id} className="flex justify-between items-center border-b pb-1">
            <span>{item.name} x {item.quantity}</span>
            <div className="flex gap-1 items-center">
              <span>\${item.price * item.quantity}</span>
              <button
                type="button"
                onClick={() => dispatch({ type: 'REMOVE', payload: { id: item.id } })}
                className="text-red-400 px-1"
              >
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { cartReducer, ShoppingCartReducerDemo } from './App';

describe('Día 4 Nivel 2 · ShoppingCart useReducer', () => {
  it('incrementa cantidad en ADD repetido y elimina si SET_QTY <= 0', () => {
    const s1 = cartReducer([], { type: 'ADD', payload: { id: 'a', name: 'Mouse', price: 30 } });
    const s2 = cartReducer(s1, { type: 'ADD', payload: { id: 'a', name: 'Mouse', price: 30 } });
    expect(s2).toHaveLength(1);
    expect(s2[0]?.quantity).toBe(2);
    const s3 = cartReducer(s2, { type: 'SET_QTY', payload: { id: 'a', quantity: 0 } });
    expect(s3).toHaveLength(0);
  });

  it('permite añadir y vaciar productos en el componente interactivo', async () => {
    const view = render(React.createElement(ShoppingCartReducerDemo));
    await waitFor(() => expect(view.getByText('Vaciar')).toBeTruthy());
    fireEvent.click(view.getByText('+ Teclado (50€)'));
    fireEvent.click(view.getByText('+ Teclado (50€)'));
    await waitFor(() => {
      expect(view.container.textContent).toContain('Teclado x 2');
      expect(view.container.textContent).toContain('$100');
    });
    fireEvent.click(view.getByText('Vaciar'));
    await waitFor(() => {
      expect(view.container.textContent).not.toContain('Teclado x');
      expect(view.container.textContent).not.toContain('$100');
    });
  });
});`,
        testCases: [
          { name: 'Transiciones puras de reducer', assertion: 'cartReducer no tiene efectos secundarios y es determinista' },
        ],
      },
      {
        tier: 3,
        tierName: 'Optimización',
        title: 'Nivel 3: Micro-Store Observable con Suscripción Fina (Patrón Zustand)',
        estimatedMinutes: 25,
        description: 'Construye desde cero un micro-store pub/sub con suscripción por selector, lectura síncrona sin React Context y actualización sin re-renders fantasma.',
        instructions: [
          'Implementa `createSimpleStore<T>(initialState)`.',
          'Expón los métodos `getState()`, `setState(updater)` y `subscribe(listener)`.',
          'Hook `useSimpleStore(store, selector)` usando `React.useSyncExternalStore`.',
        ],
        angularPerspective: 'Es exactamente la arquitectura detrás de NgRx ComponentStore y Zustand: un store desacoplado del árbol de componentes.',
        hints: [
          'Mantén `let state = initialState` y `const listeners = new Set<() => void>()` dentro del closure de `createSimpleStore`.',
          'En `setState`, comprueba `typeof updater === "function"` y notifica a cada listener registrado en el Set.',
          'Usa `useSyncExternalStore(store.subscribe, () => selector(store.getState()), () => selector(store.getState()))` como puente React 19.',
        ],
        starterCode: `import { useSyncExternalStore } from 'react';

export function createSimpleStore<T>(initialState: T) {
  return {
    getState: () => initialState,
    setState: (_updater: Partial<T> | ((prev: T) => T)) => {},
    subscribe: (_listener: () => void) => () => false,
  };
}

export function useSimpleStore<T, S>(
  store: ReturnType<typeof createSimpleStore<T>>,
  selector: (state: T) => S
): S {
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(store.getState())
  );
}`,
        solutionCode: `import { useSyncExternalStore } from 'react';

export function createSimpleStore<T>(initialState: T) {
  let state = initialState;
  const listeners = new Set<() => void>();

  const getState = () => state;

  const setState = (updater: Partial<T> | ((prev: T) => T)) => {
    state =
      typeof updater === 'function'
        ? (updater as (prev: T) => T)(state)
        : { ...state, ...updater };
    listeners.forEach(fn => fn());
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return { getState, setState, subscribe };
}

export function useSimpleStore<T, S>(
  store: ReturnType<typeof createSimpleStore<T>>,
  selector: (state: T) => S
): S {
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(store.getState())
  );
}`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { createSimpleStore, useSimpleStore } from './App';

describe('Día 4 Nivel 3 · Micro-Store Observable (Zustand Pattern)', () => {
  it('actualiza estado inmutablemente y notifica a los suscriptores por selector', async () => {
    const store = createSimpleStore({ count: 0, label: 'Alpha' });
    let countRenders = 0;

    const CounterBadge: React.FC = () => {
      countRenders += 1;
      const count = useSimpleStore(store, s => s.count);
      return React.createElement(
        'button',
        { type: 'button', onClick: () => store.setState(p => ({ ...p, count: p.count + 1 })) },
        'Count: ' + count
      );
    };

    const view = render(React.createElement(CounterBadge));
    await waitFor(() => expect(view.container.textContent).toContain('Count: 0'));
    const rendersBefore = countRenders;

    store.setState({ label: 'Beta' });
    await waitFor(() => expect(store.getState().label).toBe('Beta'));
    expect(countRenders).toBe(rendersBefore);

    fireEvent.click(view.getByRole('button'));
    await waitFor(() => expect(view.container.textContent).toContain('Count: 1'));
  });
});`,
        testCases: [
          { name: 'Suscripción fina', assertion: 'Solo se re-renderiza cuando el valor derivado por selector cambia' },
        ],
      },
    ],
  },

  // ==========================================
  // DÍA 5: Rendimiento, Reconciliación y Profiling
  // ==========================================
  {
    day: 5,
    title: 'Día 5: Rendimiento, Reconciliación y Profiling · OnPush vs React.memo, useCallback, Profiler y Eliminación de Re-renders',
    subtitle: 'Coste Real de la Memoización, Comparación Referencial Superficial y Optimización de Listas Masivas',
    targetMinutes: 115,
    blockTimes: { theory: 25, bridge: 20, practice: 45, miniGame: 10, exam: 15 },
    asciiDiagram: `
+-----------------------------------------------------------------------------------------+
|                    ESTRATEGIAS DE DETECCIÓN Y RECONCILIACIÓN                            |
|                                                                                         |
|   ANGULAR ChangeDetectionStrategy.OnPush:                                               |
|   Solo comprueba la vista si:                                                           |
|   1. Una referencia de @Input() cambia (Object.is)                                      |
|   2. Se dispara un evento dentro del componente (click)                                 |
|   3. Un Signal consumido en la plantilla emite un nuevo valor                          |
|   4. Llamada explícita a markForCheck()                                                 |
|                                                                                         |
|   REACT React.memo(Component):                                                          |
|   Solo re-ejecuta la función del componente si:                                         |
|   1. Alguna prop es referencialmente distinta: prevProps[key] !== nextProps[key]       |
|   2. ¡OJO! Si el componente consume un useState o useContext interno,                   |
|      React.memo NO lo protege; ¡se re-renderizará de todos modos!                       |
|                                                                                         |
|   LA REGLA DE ORO DE REACT PERFORMANCE:                                                |
|   "Colocation beats memoization"                                                        |
|   (Mover el estado volátil al nodo hoja más cercano es 10x más efectivo                 |
|    que llenar el código de useCallback y useMemo preventivos).                          |
+-----------------------------------------------------------------------------------------+`,
    conceptMappings: [
      {
        angularConcept: 'ChangeDetectionStrategy.OnPush',
        reactConcept: 'React.memo(Component, arePropsEqual?)',
        mentalShift: 'Ambos previenen verificaciones si las props entrantes no cambian. Sin embargo, en React los componentes funcionales recrean funciones internas en cada render por defecto, por lo que React.memo exige estabilidad en callbacks con `useCallback`.',
        pitfall: 'Envolver todo en useCallback y useMemo sin medir. Ambas funciones tienen coste en memoria y cálculo en cada render.',
        ruleOfThumb: 'Memoiza solo si el hijo es pesado (lista de miles de nodos, cálculos matemáticos) o si sus props participan en dependencias de useEffect.',
      },
      {
        angularConcept: 'trackBy: (index, item) => item.id',
        reactConcept: 'key={item.id}',
        mentalShift: 'El reconciliador de React usa la key para saber si un nodo se movió, se insertó o se destruyó. Si cambias la key de un componente, React destruye su estado interno por completo.',
        pitfall: 'Usar Math.random() como key (fuerza a React a destruir y crear el DOM en cada render).',
        ruleOfThumb: 'La key debe ser estable, única y predecible.',
      },
    ],
    codeComparisons: [
      {
        title: 'Estabilización de Callbacks para Lista Memoizada',
        angularCode: `// Angular OnPush Component
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<button (click)="onAction.emit(item.id)">Borrar</button>'
})
export class RowItem {
  @Input() item!: Item;
  @Output() onAction = new EventEmitter<string>();
}`,
        reactCode: `// React 19 con React.memo y useCallback estable
interface RowItemProps {
  item: Item;
  onDelete: (id: string) => void;
}

export const RowItem: React.FC<RowItemProps> = React.memo(({ item, onDelete }) => {
  return (
    <div className="flex justify-between p-2">
      <span>{item.name}</span>
      <button type="button" onClick={() => onDelete(item.id)}>Borrar</button>
    </div>
  );
});
RowItem.displayName = 'RowItem';

export const ListParent: React.FC<{ items: Item[] }> = ({ items }) => {
  const [list, setList] = useState(items);

  // useCallback evita que la prop onDelete cambie en cada render
  const handleDelete = useCallback((id: string) => {
    setList(prev => prev.filter(i => i.id !== id));
  }, []); // Sin dependencias gracias a la actualización funcional

  return (
    <div>
      {list.map(item => (
        <RowItem key={item.id} item={item} onDelete={handleDelete} />
      ))}
    </div>
  );
};`,
        architecturalNotes: [
          'La actualización funcional `setList(prev => ...)` permite dejar el array de dependencias de `useCallback` vacío `[]`.',
          'Esto garantiza que `handleDelete` tenga identidad de memoria idéntica de por vida.',
        ],
      },
    ],
    pitfalls: [
      'Funciones flecha inline en JSX pasadas a hijos con React.memo: `<Child onClick={() => doSomething(id)} />` anula React.memo por completo.',
      'Ignorar el coste de renders padre: si el padre cambia, todos sus hijos se ejecutan salvo que estén memoizados.',
    ],
    miniGame: {
      id: 'mg-d5',
      day: 5,
      title: 'Mini-Juego: Detecta la Fuga de Memoria & OnPush',
      subtitle: 'Eliminación de listeners zombi y prop mismatches',
      category: 'memory_leak',
      scenario: 'Un componente añade un listener al evento de scroll de la ventana para mostrar un botón de "Volver arriba", pero tras cambiar de ruta varias veces, la aplicación consume 800MB de RAM y se congela.',
      buggyCode: `export const ScrollTopButton = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setVisible(window.scrollY > 300);
    };

    window.addEventListener('scroll', handleScroll);
    // BUG CRÍTICO: ¡Falta la función de cleanup!
    // Cada vez que se monta/desmonta, el listener anterior sigue en memoria.
  }, []);

  return visible ? <button>Subir</button> : null;
};`,
      question: '¿Cuál es la corrección indispensable para prevenir la fuga de memoria en este componente?',
      options: [
        {
          id: 'opt1',
          text: 'Poner useMemo alrededor de visible.',
          isCorrect: false,
          explanation: 'useMemo no destruye listeners del DOM.',
        },
        {
          id: 'opt2',
          text: 'Retornar una función en useEffect que ejecute `window.removeEventListener(\'scroll\', handleScroll)`.',
          isCorrect: true,
          explanation: '¡Correcto! En React, el retorno de useEffect es el homólogo exacto de ngOnDestroy() en Angular.',
        },
        {
          id: 'opt3',
          text: 'Cambiar el evento a mousemove.',
          isCorrect: false,
          explanation: 'Empeoraría el rendimiento aún más.',
        },
      ],
      fixedCode: `export const ScrollTopButton = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setVisible(window.scrollY > 300);
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return visible ? <button type="button">Subir</button> : null;
};`,
      architecturalTakeaway: 'Todo efecto secundario que cree suscripciones, WebSockets, timeouts o listeners de DOM DEBE retornar una función de limpieza para evitar fugas de memoria.',
    },
    safetyNets: {
      'd5-p1': {
        challengeId: 'd5-p1',
        angularSolution: `// Angular OnPush List
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<button (click)="toggle.emit(item.id)">{{ item.fav }}</button>'
})
export class Row { @Input() item!: ListItem; @Output() toggle = new EventEmitter<string>(); }`,
        mentalTranspilationSteps: [
          'Paso 1: Envolver `Row` con `memo(...)` para que solo re-renderice si `item` o `onToggle` cambian',
          'Paso 2: Estabilizar `handleToggle` en el padre con `useCallback(..., [])`',
          'Paso 3: Usar `setItems(prev => prev.map(...))` para mantener el array de dependencias vacío',
        ],
        reactIdiomaticSolution: `const handleToggle = useCallback((id: string) => {
  setItems(prev => prev.map(item => (item.id === id ? { ...item, fav: !item.fav } : item)));
}, []);`,
        keyDifferencesExplained: [
          'Sin `useCallback`, cada click en una fila recrearía la prop `onToggle` y anularía `React.memo` en las 49 filas restantes.',
        ],
      },
      'd5-p2': {
        challengeId: 'd5-p2',
        angularSolution: `// Angular: mover el control reactivo a un subcomponente OnPush aislado
@Component({ selector: 'app-search-box', changeDetection: ChangeDetectionStrategy.OnPush })
export class SearchBoxComponent { query = ''; }`,
        mentalTranspilationSteps: [
          'Paso 1: Mover el estado volátil del `<input>` a un hijo `SearchInputBox`',
          'Paso 2: Envolver el gráfico pesado `HeavyChart` en `React.memo`',
          'Paso 3: Solo propagar `activeQuery` al padre al pulsar Buscar (colocación de estado)',
        ],
        reactIdiomaticSolution: `// SearchInputBox maneja su propio useState(val)
// HeavyDashboardColocation solo actualiza activeQuery en submit`,
        keyDifferencesExplained: [
          'La colocación de estado reduce el radio de render sin añadir memoización innecesaria al input.',
        ],
      },
      'd5-p3': {
        challengeId: 'd5-p3',
        angularSolution: `// Angular CDK Virtual Scroll
<cdk-virtual-scroll-viewport itemSize="35" style="height: 280px">
  <div *cdkVirtualFor="let row of items">{{ row }}</div>
</cdk-virtual-scroll-viewport>`,
        mentalTranspilationSteps: [
          'Paso 1: Guardar `scrollTop` en estado vía evento `onScroll`',
          'Paso 2: Calcular `startIndex`, `visibleCount` y `endIndex` según `itemHeight` y `viewportHeight`',
          'Paso 3: Desplazar la ventana visible usando `translateY(startIndex * itemHeight)`',
        ],
        reactIdiomaticSolution: `const startIndex = Math.max(0, Math.floor(scrollTop / itemHeight) - buffer);
const visibleCount = Math.ceil(viewportHeight / itemHeight) + 2 * buffer;
const endIndex = Math.min(totalItems, startIndex + visibleCount);`,
        keyDifferencesExplained: [
          'Solo se montan en el DOM ~14 filas visibles en vez de los 1,000 nodos totales.',
        ],
      },
    },
    tieredChallenges: [
      {
        tier: 1,
        tierName: 'Calentamiento',
        title: 'Nivel 1: Lista Memoizada con Callback Estable',
        estimatedMinutes: 15,
        description: 'Optimiza una lista de elementos para que hacer click en el botón de favorito solo actualice la fila seleccionada sin recrear el callback del padre.',
        instructions: [
          'Usa `React.memo` en el componente `Row`.',
          'Usa `useCallback` con `setItems(prev => ...)` en `FastListDemo`.',
          'Muestra `★ Favorito` cuando esté marcado y `☆ Marcar` cuando no.',
        ],
        angularPerspective: 'Es el homólogo de tener una lista OnPush en Angular con trackBy estable.',
        hints: [
          'El callback `handleToggle` no debe incluir `items` en sus dependencias: usa `setItems(prev => ...)`.',
          'Envuelve `Row` en `memo(...)` asignando `Row.displayName = "Row"` para facilitar el profiling.',
          'Angular `ChangeDetectionStrategy.OnPush` -> React `memo(Row)` + `useCallback(fn, [])`.',
        ],
        starterCode: `import React, { useState, memo, useCallback } from 'react';

export const FastListDemo: React.FC = () => {
  return <div>Lista</div>;
};`,
        solutionCode: `import React, { useState, memo, useCallback } from 'react';

interface ListItem { id: string; title: string; fav: boolean; }

const Row = memo<{ item: ListItem; onToggle: (id: string) => void }>(({ item, onToggle }) => {
  return (
    <div className="flex justify-between items-center p-1.5 border-b text-xs">
      <span>{item.title}</span>
      <button
        type="button"
        onClick={() => onToggle(item.id)}
        className={\`px-2 py-0.5 rounded text-[11px] \${item.fav ? 'bg-amber-600 text-white' : 'border'}\`}
      >
        {item.fav ? '★ Favorito' : '☆ Marcar'}
      </button>
    </div>
  );
});
Row.displayName = 'Row';

export const FastListDemo: React.FC = () => {
  const [items, setItems] = useState<ListItem[]>(() =>
    Array.from({ length: 50 }, (_, i) => ({ id: String(i), title: \`Elemento \${i + 1}\`, fav: false }))
  );

  const handleToggle = useCallback((id: string) => {
    setItems(prev => prev.map(item => (item.id === id ? { ...item, fav: !item.fav } : item)));
  }, []);

  return (
    <div className="p-4 border rounded max-h-64 overflow-y-auto">
      {items.map(item => (
        <Row key={item.id} item={item} onToggle={handleToggle} />
      ))}
    </div>
  );
};`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { FastListDemo } from './App';

describe('Día 5 Nivel 1 · FastListDemo Memoizada', () => {
  it('renderiza filas y alterna favorito de forma aislada', async () => {
    const view = render(React.createElement(FastListDemo));
    await waitFor(() => expect(view.container.textContent).toContain('Elemento 1'));
    const buttons = view.container.querySelectorAll('button');
    expect(buttons.length).toBeGreaterThan(10);
    fireEvent.click(buttons[0]);
    await waitFor(() => {
      expect(buttons[0].textContent).toContain('★ Favorito');
      expect(buttons[1].textContent).toContain('☆ Marcar');
    });
  });
});`,
        testCases: [
          { name: 'Memoización de fila', assertion: 'Solo la fila modificada se re-renderiza' },
        ],
      },
      {
        tier: 2,
        tierName: 'Producción',
        title: 'Nivel 2: Colocación de Estado para Aislar Inputs Volátiles',
        estimatedMinutes: 20,
        description: 'Refactoriza una vista donde un input de texto tecleado a alta velocidad causaba lag porque estaba ubicado en el componente raíz junto a gráficos pesados.',
        instructions: [
          'Aplica el principio de "State Colocation" creando `SearchInputBox`.',
          'Aísla el texto temporal del input en el subcomponente y notifica con `onSearchSubmit`.',
          'Mantén `HeavyChart` envuelto en `React.memo`.',
        ],
        angularPerspective: 'En Angular OnPush a veces maquilla este problema. En React, la colocación de estado es la solución más limpia y con cero sobrecarga.',
        hints: [
          'Si un componente solo gestiona lo que el usuario escribe antes de confirmar, mueve ese `useState("")` dentro de `SearchInputBox`.',
          'Envuelve `HeavyChart` en `React.memo` para blindarlo ante actualizaciones de `activeQuery`.',
          'Angular child FormControl + `@Output() submitted` -> `SearchInputBox` con estado local + callback `onSearchSubmit(val)`.',
        ],
        starterCode: `import React from 'react';

export const HeavyDashboardColocation: React.FC = () => {
  return <div>Dashboard</div>;
};`,
        solutionCode: `import React, { useState } from 'react';

const HeavyChart: React.FC = React.memo(() => {
  return (
    <div className="p-4 bg-gray-900 border rounded text-xs">
      <div className="font-semibold text-gray-300">Gráfico de Rendimiento (Pesado)</div>
      <div className="h-24 flex items-center justify-center text-gray-500">
        [Renderizado de 5,000 puntos de datos]
      </div>
    </div>
  );
});
HeavyChart.displayName = 'HeavyChart';

const SearchInputBox: React.FC<{ onSearchSubmit: (q: string) => void }> = ({ onSearchSubmit }) => {
  const [val, setVal] = useState('');

  return (
    <div className="flex gap-2">
      <input
        value={val}
        onChange={e => setVal(e.target.value)}
        placeholder="Escribe tu consulta..."
        className="border rounded px-2 py-1 text-xs flex-1"
      />
      <button
        type="button"
        onClick={() => onSearchSubmit(val)}
        className="bg-blue-600 text-white px-3 py-1 rounded text-xs"
      >
        Buscar
      </button>
    </div>
  );
};

export const HeavyDashboardColocation: React.FC = () => {
  const [activeQuery, setActiveQuery] = useState('');

  return (
    <div className="space-y-4 p-4">
      <SearchInputBox onSearchSubmit={setActiveQuery} />
      {activeQuery && <div className="text-xs text-blue-400">Filtrando por: {activeQuery}</div>}
      <HeavyChart />
    </div>
  );
};`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { HeavyDashboardColocation } from './App';

describe('Día 5 Nivel 2 · State Colocation Dashboard', () => {
  it('mantiene aislamiento al teclear y actualiza filtro al confirmar búsqueda', async () => {
    const view = render(React.createElement(HeavyDashboardColocation));
    await waitFor(() => expect(view.container.querySelector('input')).toBeTruthy());
    const input = view.container.querySelector('input');
    if (!input) throw new Error('Input no encontrado');
    fireEvent.change(input, { target: { value: 'latencia p99' } });
    expect(view.container.textContent).not.toContain('Filtrando por:');
    fireEvent.click(view.getByText('Buscar'));
    await waitFor(() => {
      expect(view.container.textContent).toContain('Filtrando por: latencia p99');
    });
  });
});`,
        testCases: [
          { name: 'Aislamiento de render', assertion: 'Escribir en el input no re-renderiza HeavyChart' },
        ],
      },
      {
        tier: 3,
        tierName: 'Optimización',
        title: 'Nivel 3: Virtualización de Ventana y Renderizado en Lotes',
        estimatedMinutes: 25,
        description: 'Crea una lista virtualizada que solo renderice en el DOM los elementos visibles en el viewport más un buffer de seguridad de 3 elementos superior e inferior.',
        instructions: [
          'Calcula `startIndex` y `endIndex` a partir de `scrollTop`, `itemHeight` y `viewportHeight`.',
          'Aplica `translateY(offsetY)` dentro de un contenedor de altura `totalItems * itemHeight`.',
        ],
        angularPerspective: 'En Angular usarías el CDK Virtual Scroll. Aquí aprenderás el modelo matemático interno de virtualización.',
        hints: [
          '`startIndex = Math.max(0, Math.floor(scrollTop / itemHeight) - buffer)`',
          '`visibleCount = Math.ceil(viewportHeight / itemHeight) + 2 * buffer` y `endIndex = Math.min(totalItems, startIndex + visibleCount)`',
          'Angular `<cdk-virtual-scroll-viewport itemSize="35">` -> React `onScroll` + ventana calculada en render con `translateY`.',
        ],
        starterCode: `import React from 'react';

interface VirtualProps {
  totalItems?: number;
  itemHeight?: number;
  viewportHeight?: number;
}

export const VirtualListMathDemo: React.FC<VirtualProps> = () => {
  return <div>Virtual List</div>;
};`,
        solutionCode: `import React, { useState } from 'react';

interface VirtualProps {
  totalItems?: number;
  itemHeight?: number;
  viewportHeight?: number;
}

export const VirtualListMathDemo: React.FC<VirtualProps> = ({
  totalItems = 1000,
  itemHeight = 35,
  viewportHeight = 280,
}) => {
  const [scrollTop, setScrollTop] = useState(0);

  const buffer = 3;
  const startIndex = Math.max(0, Math.floor(scrollTop / itemHeight) - buffer);
  const visibleCount = Math.ceil(viewportHeight / itemHeight) + 2 * buffer;
  const endIndex = Math.min(totalItems, startIndex + visibleCount);

  const visibleItems: number[] = [];
  for (let i = startIndex; i < endIndex; i += 1) {
    visibleItems.push(i);
  }

  const totalHeight = totalItems * itemHeight;
  const offsetY = startIndex * itemHeight;

  return (
    <div
      data-testid="virtual-scroller"
      onScroll={e => setScrollTop((e.target as HTMLDivElement).scrollTop)}
      style={{ height: viewportHeight }}
      className="overflow-y-auto border rounded relative font-mono text-xs"
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        <div style={{ transform: \`translateY(\${offsetY}px)\` }}>
          {visibleItems.map(idx => (
            <div
              key={idx}
              data-virtual-row="true"
              style={{ height: itemHeight }}
              className="flex items-center px-3 border-b border-gray-800"
            >
              Fila #{idx + 1} (Virtualizada en RAM)
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { VirtualListMathDemo } from './App';

describe('Día 5 Nivel 3 · VirtualListMathDemo', () => {
  it('renderiza solo una ventana acotada del DOM para 1000 elementos y actualiza al hacer scroll', async () => {
    const view = render(
      React.createElement(VirtualListMathDemo, {
        totalItems: 1000,
        itemHeight: 35,
        viewportHeight: 280,
      })
    );
    await waitFor(() => expect(view.container.textContent).toContain('Fila #1'));
    const rowsInitial = view.container.querySelectorAll('[data-virtual-row]');
    expect(rowsInitial.length).toBeGreaterThan(5);
    expect(rowsInitial.length).toBeLessThan(25);

    const scroller = view.getByTestId('virtual-scroller');
    fireEvent.scroll(scroller, { target: { scrollTop: 700 } });
    await waitFor(() => {
      expect(view.container.textContent).toContain('Fila #20');
      expect(view.container.textContent).not.toContain('Fila #1 ');
    });
  });
});`,
        testCases: [
          { name: 'Cálculo de slice virtual', assertion: 'Solo mantiene ~15 nodos en el DOM para 1,000 elementos' },
        ],
      },
    ],
  },

  // ==========================================
  // DÍA 6: Patrones Avanzados, Testing y Mock Interview
  // ==========================================
  {
    day: 6,
    title: 'Día 6: Patrones Avanzados, Testing y Mock Interview de Élite · Custom Hooks, Composición, TDD con React Testing Library',
    subtitle: 'Simulacro de Entrevista Técnica Senior, Principios de RTL y Certificación Frontend Architect',
    targetMinutes: 115,
    blockTimes: { theory: 25, bridge: 20, practice: 45, miniGame: 10, exam: 15 },
    asciiDiagram: `
+-----------------------------------------------------------------------------------------+
|                    FILOSOFÍA DE TESTING: JEST / JASMINE vs RTL                          |
|                                                                                         |
|   ANGULAR TestBed / Jasmine (Test de Implementación):                                   |
|   const comp = fixture.componentInstance;                                              |
|   expect(comp.mySignal()).toBe(42); // Prueba detalles internos                         |
|                                                                                         |
|   REACT TESTING LIBRARY (Test de Comportamiento del Usuario):                           |
|   "The more your tests resemble the way your software is used,                          |
|    the more confidence they can give you." -- Kent C. Dodds                             |
|                                                                                         |
|   1. Renderiza el componente: render(<LoginForm />)                                     |
|   2. Interactúa con accesibilidad semántica:                                            |
|      await userEvent.type(screen.getByRole('textbox', { name: /email/i }), 'user@a.com')|
|      await userEvent.click(screen.getByRole('button', { name: /enviar/i }))             |
|   3. Aserta lo que el usuario ve:                                                       |
|      expect(screen.getByText(/bienvenido/i)).toBeInTheDocument();                       |
+-----------------------------------------------------------------------------------------+`,
    conceptMappings: [
      {
        angularConcept: 'Servicio reutilizable inyectable',
        reactConcept: 'Custom Hook (useFeatureName)',
        mentalShift: 'Un Custom Hook es una función pura de JavaScript cuyo nombre empieza por "use" y que encapsula hooks nativos (useState, useEffect, useMemo). Permite compartir LÓGICA CON ESTADO entre componentes sin compartir la misma instancia de estado.',
        pitfall: 'Creer que llamar a `useCounter()` en dos componentes comparte el mismo contador. Cada invocación crea un estado aislado e independiente.',
        ruleOfThumb: 'Custom Hooks para compartir lógica; Context o Stores para compartir datos.',
      },
      {
        angularConcept: 'TestBed.configureTestingModule() con mocks de servicios',
        reactConcept: 'render(<Component />) con MSW (Mock Service Worker) y React Testing Library',
        mentalShift: 'En RTL no testeas métodos privados de clases; interactúas con botones, inputs y roles semánticos tal como lo haría una persona o un lector de pantalla.',
        pitfall: 'Buscar elementos por clases CSS (.btn-primary) o IDs en tests (rompe ante refactors visuales).',
        ruleOfThumb: 'Usa `getByRole`, `getByLabelText` o `getByText` por defecto.',
      },
    ],
    codeComparisons: [
      {
        title: 'Custom Hook de Peticiones Asíncronas con Reintentos',
        angularCode: `// Angular con RxJS retryWhen
return this.http.get('/api/data').pipe(
  retry({ count: 3, delay: 1000 }),
  catchError(this.handleError)
);`,
        reactCode: `// React 19 Custom Hook con TypeScript
export function useFetchWithRetry<T>(url: string, maxRetries = 3) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let isCancelled = false;
    let attempt = 0;

    const execute = async () => {
      setLoading(true);
      setError(null);

      while (attempt < maxRetries && !isCancelled) {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(\`HTTP \${res.status}\`);
          const json = await res.json();
          if (!isCancelled) {
            setData(json);
            setLoading(false);
          }
          return;
        } catch (err: any) {
          attempt += 1;
          if (attempt >= maxRetries && !isCancelled) {
            setError(err);
            setLoading(false);
          } else {
            await new Promise(r => setTimeout(r, 500 * attempt));
          }
        }
      }
    };

    void execute();
    return () => { isCancelled = true; };
  }, [url, maxRetries]);

  return { data, loading, error };
}`,
        architecturalNotes: [
          'Encapsula reintentos con exponential backoff.',
          'La flag `isCancelled` evita actualizar estado si el componente se desmonta durante la espera.',
        ],
      },
    ],
    pitfalls: [
      'Llamar a un hook dentro de un condicional `if (cond) { useState() }` (¡Violación fatal de las Reglas de Hooks!).',
      'Testear valores internos de useState en vez de lo que se proyecta en el DOM.',
    ],
    miniGame: {
      id: 'mg-d6',
      day: 6,
      title: 'Mini-Juego: Refactoriza el Custom Hook & Mock Test',
      subtitle: 'Cumplimiento estricto de las Reglas de Hooks y aserciones semánticas',
      category: 'custom_hook',
      scenario: 'Un desarrollador intentó optimizar un componente llamando a useEffect solo si una prop estaba activa, rompiendo el orden del array de hooks.',
      buggyCode: `export const BadComponent = ({ shouldFetch }: { shouldFetch: boolean }) => {
  // BUG FATAL: Violación de la regla de Hooks (llamada condicional)
  if (shouldFetch) {
    useEffect(() => {
      fetch('/api/data');
    }, []);
  }

  const [count, setCount] = useState(0);
  return <div>{count}</div>;
};`,
      question: '¿Por qué React lanza un error en tiempo de ejecución si llamas a un hook dentro de un if?',
      options: [
        {
          id: 'opt1',
          text: 'Porque React usa la posición indexada de la llamada a cada Hook dentro del componente para saber a qué estado corresponde en el siguiente render.',
          isCorrect: true,
          explanation: '¡Exacto! React almacena los hooks como una lista enlazada. Si el número u orden de hooks varía entre dos renders consecutivos, los punteros se desincronizan y la app crashea.',
        },
        {
          id: 'opt2',
          text: 'Porque los condicionales son incompatibles con Babel.',
          isCorrect: false,
          explanation: 'No tiene sentido.',
        },
        {
          id: 'opt3',
          text: 'Porque shouldFetch debe ser un Signal.',
          isCorrect: false,
          explanation: 'Incorrecto.',
        },
      ],
      fixedCode: `export const GoodComponent = ({ shouldFetch }: { shouldFetch: boolean }) => {
  const [count, setCount] = useState(0);

  // Solución: El Hook se llama SIEMPRE; el condicional va DENTRO del efecto
  useEffect(() => {
    if (!shouldFetch) return;
    fetch('/api/data');
  }, [shouldFetch]);

  return <div>{count}</div>;
};`,
      architecturalTakeaway: 'Los Hooks de React se ejecutan siempre en el nivel superior de la función. Jamás los anides en condicionales, bucles ni funciones anidadas.',
    },
    safetyNets: {
      'd6-p1': {
        challengeId: 'd6-p1',
        angularSolution: `// Angular Service con fromEvent(window, 'storage')
@Injectable({ providedIn: 'root' })
export class StorageService {
  watch(key: string) {
    return fromEvent<StorageEvent>(window, 'storage').pipe(filter(e => e.key === key));
  }
}`,
        mentalTranspilationSteps: [
          'Paso 1: Inicializar `useState` con función perezosa leyendo `localStorage.getItem(key)`',
          'Paso 2: Suscribirse al evento `storage` en `useEffect` filtrando `e.key === key && e.newValue`',
          'Paso 3: Devolver `() => window.removeEventListener("storage", handleStorage)` como cleanup',
        ],
        reactIdiomaticSolution: `export function useSyncedLocalStorage<T>(key: string, fallback: T): [T, (val: T) => void] {
  // Inicialización perezosa + useEffect listener "storage" + cleanup
}`,
        keyDifferencesExplained: [
          'La inicialización perezosa (() => ...) solo lee localStorage en el primer montaje, no en cada render.',
        ],
      },
      'd6-p2': {
        challengeId: 'd6-p2',
        angularSolution: `// Angular RxJS switchMap con cancelación automática
private trigger$ = new Subject<() => Observable<T>>();
data$ = this.trigger$.pipe(switchMap(fn => fn()));`,
        mentalTranspilationSteps: [
          'Paso 1: Incrementar un contador `activeId.current` en cada `run()` y `cancel()`',
          'Paso 2: Verificar `if (currentId === activeId.current)` antes de hacer `setData` o `setError`',
          'Paso 3: Capturar `catch (err: unknown)` y normalizar con `err instanceof Error`',
        ],
        reactIdiomaticSolution: `const currentId = ++activeId.current;
const res = await asyncFn();
if (currentId === activeId.current) { setData(res); setLoading(false); }`,
        keyDifferencesExplained: [
          '`activeId.current` (useRef) actúa igual que `switchMap`: invalida respuestas de promesas anteriores obsoletas.',
        ],
      },
      'd6-p3': {
        challengeId: 'd6-p3',
        angularSolution: `// Angular Material MatTable + SelectionModel + MatPaginator
selection = new SelectionModel<RowData>(true, []);`,
        mentalTranspilationSteps: [
          'Paso 1: Derivar `filtered`, `totalPages` y `paginated` con `useMemo` sin efectos secundarios',
          'Paso 2: Usar un `Set<string>` inmutable para la selección múltiple de filas visibles',
          'Paso 3: Garantizar atributos semánticos `aria-label` en todos los checkboxes para RTL/WCAG',
        ],
        reactIdiomaticSolution: `const toggleSelect = (id: string) => setSelectedIds(prev => {
  const next = new Set(prev);
  next.has(id) ? next.delete(id) : next.add(id);
  return next;
});`,
        keyDifferencesExplained: [
          'Los tests RTL buscan controles por accesibilidad real (`getByRole`, `getByLabelText`) igual que un usuario.',
        ],
      },
    },
    tieredChallenges: [
      {
        tier: 1,
        tierName: 'Calentamiento',
        title: 'Nivel 1: useLocalStorage con Sincronización entre Pestañas',
        estimatedMinutes: 15,
        description: 'Construye un hook `useSyncedLocalStorage` que escuche el evento `window.addEventListener("storage", ...)` para actualizar el estado cuando otra pestaña modifique la clave.',
        instructions: [
          'Inicialización perezosa segura leyendo `localStorage.getItem(key)`.',
          'Listener de "storage" con cleanup en `useEffect`.',
          'Setter `update` que actualiza el estado y persiste JSON en `localStorage`.',
        ],
        angularPerspective: 'En Angular tendrías un servicio singleton con BehaviorSubject y StorageEvent.',
        hints: [
          'Usa `useState<T>(() => { ... })` para leer `localStorage` solo al montar el hook.',
          'Dentro de `useEffect`, comprueba `e.key === key && e.newValue` antes de parsear e invocar `setValue`.',
          'Angular `fromEvent(window, "storage")` -> React `useEffect` con `addEventListener("storage", ...)` y cleanup `removeEventListener`.',
        ],
        starterCode: `import { useState, useCallback } from 'react';

export function useSyncedLocalStorage<T>(_key: string, fallback: T): [T, (val: T) => void] {
  const [value] = useState<T>(fallback);
  const update = useCallback((_next: T) => {}, []);
  return [value, update];
}`,
        solutionCode: `import { useState, useEffect, useCallback } from 'react';

export function useSyncedLocalStorage<T>(key: string, fallback: T): [T, (val: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved ? JSON.parse(saved) : fallback;
    } catch {
      return fallback;
    }
  });

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === key && e.newValue) {
        try {
          setValue(JSON.parse(e.newValue));
        } catch {
          // Ignore malformed JSON
        }
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [key]);

  const update = useCallback((next: T) => {
    setValue(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch (e) {
      console.error(e);
    }
  }, [key]);

  return [value, update];
}`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { useSyncedLocalStorage } from './App';

describe('Día 6 Nivel 1 · useSyncedLocalStorage', () => {
  it('persiste cambios en localStorage y reacciona a StorageEvent externo', async () => {
    localStorage.removeItem('lab-sync-key');
    const Host: React.FC = () => {
      const [theme, setTheme] = useSyncedLocalStorage('lab-sync-key', 'dark');
      return React.createElement(
        'button',
        { type: 'button', onClick: () => setTheme('light') },
        'Tema: ' + theme
      );
    };
    const view = render(React.createElement(Host));
    await waitFor(() => expect(view.container.textContent).toContain('Tema: dark'));
    fireEvent.click(view.getByRole('button'));
    await waitFor(() => {
      expect(view.container.textContent).toContain('Tema: light');
      expect(localStorage.getItem('lab-sync-key')).toContain('light');
    });
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'lab-sync-key', newValue: JSON.stringify('system') })
    );
    await waitFor(() => expect(view.container.textContent).toContain('Tema: system'));
  });
});`,
        testCases: [
          { name: 'Sincronización multi-tab', assertion: 'Reacciona al evento storage de ventana' },
        ],
      },
      {
        tier: 2,
        tierName: 'Producción',
        title: 'Nivel 2: Hook useAsyncState con Cancelación y Race Protection',
        estimatedMinutes: 20,
        description: 'Desarrolla un hook `useAsyncState` que gestione `{ data, loading, error, run, cancel }` descartando resultados de promesas obsoletas.',
        instructions: [
          'Permite ejecutar una función asíncrona bajo demanda mediante `run(asyncFn)`.',
          'Si se vuelve a ejecutar antes de que termine o se llama a `cancel()`, la anterior se descarta.',
          'Tipado estricto en `catch (err: unknown)` sin usar `any`.',
        ],
        angularPerspective: 'Equivalente a una suscripción RxJS con switchMap.',
        hints: [
          'Usa un contador `const activeId = useRef(0)` para identificar el último request válido.',
          'Al entrar en `run`, incrementa `const currentId = ++activeId.current` y comprueba `currentId === activeId.current` tras el `await`.',
          'Angular `switchMap` -> React `useRef` con ID incremental o `AbortController` en `useCallback`.',
        ],
        starterCode: `import { useState, useCallback } from 'react';

export function useAsyncState<T>() {
  const [data] = useState<T | null>(null);
  const [loading] = useState(false);
  const [error] = useState<Error | null>(null);
  const run = useCallback(async (_asyncFn: () => Promise<T>) => {}, []);
  const cancel = useCallback(() => {}, []);
  return { data, loading, error, run, cancel };
}`,
        solutionCode: `import { useState, useRef, useCallback } from 'react';

export function useAsyncState<T>() {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const activeId = useRef(0);

  const run = useCallback(async (asyncFn: () => Promise<T>) => {
    const currentId = ++activeId.current;
    setLoading(true);
    setError(null);

    try {
      const res = await asyncFn();
      if (currentId === activeId.current) {
        setData(res);
        setLoading(false);
      }
    } catch (err: unknown) {
      if (currentId === activeId.current) {
        setError(err instanceof Error ? err : new Error(String(err)));
        setLoading(false);
      }
    }
  }, []);

  const cancel = useCallback(() => {
    activeId.current += 1;
    setLoading(false);
  }, []);

  return { data, loading, error, run, cancel };
}`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { useAsyncState } from './App';

describe('Día 6 Nivel 2 · useAsyncState con Cancelación', () => {
  it('descarta respuestas obsoletas y preserva únicamente la última llamada', async () => {
    const Harness: React.FC = () => {
      const state = useAsyncState<string>();
      return React.createElement(
        'div',
        null,
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () =>
              void state.run(() => new Promise(r => setTimeout(() => r('Lenta'), 35))),
          },
          'Lanzar Lenta'
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () =>
              void state.run(() => new Promise(r => setTimeout(() => r('Rápida'), 5))),
          },
          'Lanzar Rápida'
        ),
        React.createElement('span', { 'data-testid': 'out' }, state.data || (state.loading ? 'loading' : 'idle'))
      );
    };
    const view = render(React.createElement(Harness));
    await waitFor(() => expect(view.getByText('Lanzar Lenta')).toBeTruthy());
    fireEvent.click(view.getByText('Lanzar Lenta'));
    fireEvent.click(view.getByText('Lanzar Rápida'));
    await waitFor(() => {
      expect(view.getByTestId('out').textContent).toBe('Rápida');
    });
    await new Promise(r => setTimeout(r, 45));
    expect(view.getByTestId('out').textContent).toBe('Rápida');
  });
});`,
        testCases: [
          { name: 'Control de peticiones concurrentes', assertion: 'Solo la última ejecución exitosa actualiza el estado' },
        ],
      },
      {
        tier: 3,
        tierName: 'Optimización',
        title: 'Nivel 3: Simulacro de Entrevista Técnica Senior (Live Coding Test Suite)',
        estimatedMinutes: 25,
        description: 'Supera el simulacro de entrevista técnica sénior implementando `SeniorInterviewTable` con selección múltiple accesible, paginación y filtrado derivado.',
        instructions: [
          'Roles y checkboxes accesibles (`aria-label`) para seleccionar fila o todas las visibles.',
          'Reinicia a página 0 cuando cambie el texto de búsqueda y evita páginas fuera de rango.',
          'Calcula `filtered` y `paginated` con `useMemo` sin efectos secundarios.',
        ],
        angularPerspective: 'En una entrevista sénior para React, los evaluadores se fijan en cómo piensas en componentes, inmutabilidad y accesibilidad, valorando tu trasfondo sólido en Angular.',
        hints: [
          'Al cambiar el filtro de búsqueda, llama también a `setPage(0)` para no quedar en una página vacía.',
          'Guarda `selectedIds` en un `Set<string>` inmutable creando `new Set(prev)` en cada actualización.',
          'Angular `MatTable + SelectionModel` -> React `useMemo` (filtro + slice) + `Set<string>` inmutable con `aria-label` en cada checkbox.',
        ],
        starterCode: `import React from 'react';

export interface RowData { id: string; name: string; role: string; department: string; }

export const SeniorInterviewTable: React.FC<{ rows?: RowData[] }> = () => {
  return <div>Table</div>;
};`,
        solutionCode: `import React, { useState, useMemo } from 'react';

export interface RowData { id: string; name: string; role: string; department: string; }

export const SeniorInterviewTable: React.FC<{ rows?: RowData[] }> = ({ rows = [] }) => {
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const pageSize = 5;

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return rows.filter(r => r.name.toLowerCase().includes(q) || r.role.toLowerCase().includes(q));
  }, [rows, search]);

  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  const currentPage = Math.min(page, totalPages - 1);

  const paginated = useMemo(() => {
    const start = currentPage * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage]);

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllVisible = () => {
    const allSelected = paginated.every(r => selectedIds.has(r.id));
    setSelectedIds(prev => {
      const next = new Set(prev);
      paginated.forEach(r => {
        if (allSelected) next.delete(r.id);
        else next.add(r.id);
      });
      return next;
    });
  };

  return (
    <div className="space-y-3 p-4 border rounded text-xs">
      <div className="flex justify-between items-center gap-2">
        <input
          value={search}
          onChange={e => { setSearch(e.target.value); setPage(0); }}
          placeholder="Buscar empleado o rol..."
          className="border rounded px-2.5 py-1 text-xs w-64"
        />
        <div className="text-gray-400">
          Seleccionados: {selectedIds.size} de {rows.length}
        </div>
      </div>

      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-gray-700 bg-gray-900">
            <th className="p-2 w-8">
              <input
                type="checkbox"
                aria-label="Seleccionar todos visibles"
                checked={paginated.length > 0 && paginated.every(r => selectedIds.has(r.id))}
                onChange={toggleAllVisible}
              />
            </th>
            <th className="p-2">Nombre</th>
            <th className="p-2">Rol</th>
            <th className="p-2">Departamento</th>
          </tr>
        </thead>
        <tbody>
          {paginated.map(r => (
            <tr key={r.id} className="border-b border-gray-800 hover:bg-gray-800">
              <td className="p-2">
                <input
                  type="checkbox"
                  aria-label={\`Seleccionar \${r.name}\`}
                  checked={selectedIds.has(r.id)}
                  onChange={() => toggleSelect(r.id)}
                />
              </td>
              <td className="p-2 font-medium">{r.name}</td>
              <td className="p-2 text-gray-400">{r.role}</td>
              <td className="p-2 text-gray-400">{r.department}</td>
            </tr>
          ))}
          {paginated.length === 0 && (
            <tr>
              <td colSpan={4} className="p-4 text-center text-gray-500">
                Sin resultados.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="flex justify-between items-center pt-2">
        <button
          type="button"
          disabled={currentPage === 0}
          onClick={() => setPage(p => Math.max(0, p - 1))}
          className="border px-3 py-1 rounded disabled:opacity-40"
        >
          ← Anterior
        </button>
        <span>Página {currentPage + 1} de {totalPages}</span>
        <button
          type="button"
          disabled={currentPage >= totalPages - 1}
          onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
          className="border px-3 py-1 rounded disabled:opacity-40"
        >
          Siguiente →
        </button>
      </div>
    </div>
  );
};`,
        testCode: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import { SeniorInterviewTable } from './App';

const ROWS = Array.from({ length: 7 }, (_, i) => ({
  id: String(i + 1),
  name: 'Persona ' + (i + 1),
  role: i % 2 === 0 ? 'Staff Engineer' : 'UI Architect',
  department: 'Core',
}));

describe('Día 6 Nivel 3 · SeniorInterviewTable Accesible', () => {
  it('pagina en lotes de 5, filtra por búsqueda y soporta selección accesible', async () => {
    const view = render(React.createElement(SeniorInterviewTable, { rows: ROWS }));
    await waitFor(() => expect(view.container.textContent).toContain('Página 1 de 2'));
    fireEvent.click(view.getByLabelText('Seleccionar todos visibles'));
    await waitFor(() => expect(view.container.textContent).toContain('Seleccionados: 5 de 7'));
    fireEvent.click(view.getByText('Siguiente →'));
    await waitFor(() => expect(view.container.textContent).toContain('Persona 7'));
    const input = view.getByPlaceholderText('Buscar empleado o rol...');
    fireEvent.change(input, { target: { value: 'Persona 6' } });
    await waitFor(() => {
      expect(view.container.textContent).toContain('Página 1 de 1');
      expect(view.container.textContent).toContain('Persona 6');
    });
  });
});`,
        testCases: [
          { name: 'Simulacro sénior completo', assertion: 'Cumple criterios de rendimiento, paginación y accesibilidad' },
        ],
      },
    ],
  },
];
