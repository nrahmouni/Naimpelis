import type { WrittenRubricSpec } from '../engine/evaluationEngine';

export interface StateLabLearningPath {
  id: string;
  number: number;
  title: string;
  problemSolved: string;
  antiPattern: string;
  cleanExample: string;
  whenToUse: string;
  avoidWhen: string;
}

export interface StateLabScenarioSpec {
  id: string;
  number: number;
  title: string;
  category: string;
  context: string;
  hints: string[];
  questions: Array<{
    key: string;
    label: string;
    placeholder: string;
  }>;
  writtenRubric: WrittenRubricSpec;
  starterFiles: Record<string, string>;
  referenceFiles: Record<string, string>;
  testFile: string;
}

export const STATE_LAB_10_QUESTIONS: Array<{ key: string; label: string; placeholder: string }> = [
  { key: 'stateTypes', label: '1. ¿Qué tipos de estado existen aquí (local, compartido, server cache, URL, persistido)?', placeholder: 'Clasifica cada dato según su ciclo de vida...' },
  { key: 'ownership', label: '2. ¿Qué módulo o componente posee cada estado (ownership)?', placeholder: 'Define quién escribe y quién solo lee...' },
  { key: 'derived', label: '3. ¿Qué datos deben derivarse en lugar de almacenarse?', placeholder: 'Totales, contadores, filtros aplicados...' },
  { key: 'asyncStates', label: '4. ¿Qué estados asíncronos debes modelar explícitamente?', placeholder: 'idle / loading / success / error / retrying / stale...' },
  { key: 'rerenders', label: '5. ¿Cómo evitas re-renders innecesarios?', placeholder: 'Colocation, selectores, separar contextos...' },
  { key: 'stale', label: '6. ¿Cómo evitas respuestas obsoletas (stale responses) y race conditions?', placeholder: 'AbortController, tokens secuenciales, cache keys...' },
  { key: 'concurrent', label: '7. ¿Cómo manejas actualizaciones concurrentes?', placeholder: 'Serialización por ítem, revisiones, debounce/cola...' },
  { key: 'failures', label: '8. ¿Qué ocurre cuando falla una petición?', placeholder: 'Rollback atómico, mensaje claro, reintento seguro...' },
  { key: 'tests', label: '9. ¿Cómo pruebas estas transiciones de estado?', placeholder: 'Reducers puros, tests de integración, fakes temporales...' },
  { key: 'overengineering', label: '10. ¿Qué sobre-ingeniería (overengineering) evitarías aquí?', placeholder: 'No meter Redux/saga para estado local trivial...' },
];

export const STATE_LAB_LEARNING_PATHS: StateLabLearningPath[] = [
  {
    id: 'slp-01',
    number: 1,
    title: 'Local State y State Colocation',
    problemSolved: 'Aislar estado efímero (tooltip abierto, input temporal) dentro de la hoja del árbol que lo usa.',
    antiPattern: 'Guardar `isModalOpen` de un row en el Store global de toda la aplicación.',
    cleanExample: 'const [isOpen, setIsOpen] = useState(false); // vive junto al botón/modal que lo usa',
    whenToUse: 'Cuando el estado muere al desmontar el componente y nadie fuera necesita leerlo.',
    avoidWhen: 'Cuando debe sobrevivir navegación o compartirse por URL.',
  },
  {
    id: 'slp-02',
    number: 2,
    title: 'Lifting State Up & Composición vs Prop Drilling',
    problemSolved: 'Compartir estado entre hermanos próximos sin recurrir a un Context global prematuro.',
    antiPattern: 'Pasar 8 props a través de 5 componentes intermedios que no las usan.',
    cleanExample: '<Layout sidebar={<FilterSidebar filter={f} />} content={<Results filter={f} />} />',
    whenToUse: 'Cuando el propietario común está a 1–3 niveles y puedes pasar JSX ya compuesto.',
    avoidWhen: 'Cuando decenas de ramas profundas leen un estado global cambiante.',
  },
  {
    id: 'slp-03',
    number: 3,
    title: 'Derived State vs Stored State',
    problemSolved: 'Eliminar bugs de desincronización calculando proyecciones en render o selectores puros.',
    antiPattern: 'useEffect(() => setTotal(items.reduce(...)), [items]);',
    cleanExample: 'const total = items.reduce((sum, i) => sum + i.price * i.qty, 0);',
    whenToUse: 'Siempre que un dato sea función determinista de props o estado existente.',
    avoidWhen: 'Nunca almacenes un derivado salvo snapshot histórico inmutable (ej. precio congelado de factura).',
  },
  {
    id: 'slp-04',
    number: 4,
    title: 'Controlled vs Uncontrolled Form Inputs',
    problemSolved: 'Elegir entre validación en vivo por tecla o lectura al enviar con FormData/Refs.',
    antiPattern: 'Re-renderizar 500 inputs controlados en cada pulsación por estado en el padre.',
    cleanExample: 'Inputs locales con validación onBlur/onSubmit o estado aislado por campo.',
    whenToUse: 'Controlado cuando otro elemento reacciona en vivo; no controlado en formularios largos sencillos.',
    avoidWhen: 'No mezcles value={x} con defaultValue ni mutes DOM manualmente sobre estado controlado.',
  },
  {
    id: 'slp-05',
    number: 5,
    title: 'Server State vs Client State',
    problemSolved: 'Diferenciar caché remota (con TTL, invalidación, errores de red) del estado síncrono de UI.',
    antiPattern: 'Copiar respuestas REST a un Redux manual sin revalidación ni limpieza de caché.',
    cleanExample: 'Cache key determinista [endpoint, filters] + stale-while-revalidate + invalidación tras mutación.',
    whenToUse: 'Todo dato cuyo propietario autoritativo vive en servidor/BD.',
    avoidWhen: 'Estado puramente efímero del navegador (ej. pestaña UI o borrador local sin guardar).',
  },
  {
    id: 'slp-06',
    number: 6,
    title: 'URL / Route State',
    problemSolved: 'Permitir compartir filtros, búsquedas y paginación mediante enlaces y respetar el historial del navegador.',
    antiPattern: 'Guardar página y filtros solo en useState haciendo que F5 pierda la vista.',
    cleanExample: 'const params = new URLSearchParams(location.search); const page = Number(params.get("page") || 1);',
    whenToUse: 'Filtros, búsqueda, pestañas principales, ordenación y selección de entidad navegable.',
    avoidWhen: 'Tokens secretos, PII sensible o texto de contraseña.',
  },
  {
    id: 'slp-07',
    number: 7,
    title: 'Form State Lifecycle (dirty, touched, submitting)',
    problemSolved: 'Prevenir envíos duplicados, mostrar errores en momento oportuno y advertir pérdida de cambios.',
    antiPattern: 'Permitir 4 POST seguidos haciendo doble clic sobre Guardar mientras carga.',
    cleanExample: 'status: "idle" | "validating" | "submitting" | "submitted" | "error";',
    whenToUse: 'Formularios multi-paso o críticos (pagos, ajustes, creación de recursos).',
    avoidWhen: 'Filtros instantáneos de lectura donde basta un input controlado o debounced.',
  },
  {
    id: 'slp-08',
    number: 8,
    title: 'Reducers y Finite State Machines (FSM)',
    problemSolved: 'Imposibilitar combinaciones ilegales (loading=true y error!=null a la vez).',
    antiPattern: 'const [loading, setLoading] = useState(false); const [error, setError] = useState(null); const [ok, setOk] = useState(false);',
    cleanExample: 'type AsyncState<T> = { status: "idle" } | { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: T };',
    whenToUse: 'Flujos con 3+ transiciones dependientes o reglas estrictas de habilitación.',
    avoidWhen: 'Un simple checkbox booleano independiente.',
  },
  {
    id: 'slp-09',
    number: 9,
    title: 'Estado Normalizado (byId + order)',
    problemSolved: 'Actualizar cualquier entidad en O(1) sin duplicar datos ni clonar árboles profundos.',
    antiPattern: 'Guardar los mismos usuarios repetidos en 4 arrays distintos y desincronizarlos al editar uno.',
    cleanExample: '{ byId: Record<string, Entity>, ids: string[] }',
    whenToUse: 'Listas grandes mutables, árboles de comentarios, tableros Kanban y notificaciones.',
    avoidWhen: 'Listas estáticas pequeñas de solo lectura de < 20 ítems.',
  },
  {
    id: 'slp-10',
    number: 10,
    title: 'Optimistic Updates y Rollback Seguro',
    problemSolved: 'Latencia percibida cero en likes, reordenaciones o checks manteniendo integridad si falla red.',
    antiPattern: 'Actualizar la UI sin guardar copia previa y dejar datos fantasma tras un HTTP 500.',
    cleanExample: 'Guardar snapshot previo + aplicar cambio + en error restaurar snapshot y mostrar reintento.',
    whenToUse: 'Mutaciones frecuentes de alta probabilidad de éxito.',
    avoidWhen: 'Operaciones irreversibles o financieras críticas sin confirmación servidor.',
  },
  {
    id: 'slp-11',
    number: 11,
    title: 'React Context Trade-offs y Split Contexts',
    problemSolved: 'Evitar cascadas de render separando valores estables (dispatch) de slices frecuentes.',
    antiPattern: 'Meter todo el estado de la app en un único Context Provider con value={{ a, b, c, fn }}.',
    cleanExample: 'StateContext + DispatchContext separados + useMemo solo si estabiliza referencias compartidas.',
    whenToUse: 'Inyección de dependencias, tema, auth session o subárboles de UI.',
    avoidWhen: 'Streaming de estado a 60fps o stores muy volátiles (usa store por selector).',
  },
  {
    id: 'slp-12',
    number: 12,
    title: 'Store-based & Atomic State Concepts',
    problemSolved: 'Suscripción granular: el componente solo re-renderiza cuando cambia exactamente el campo que lee.',
    antiPattern: 'Suscribirse al objeto store raíz completo en cada tarjeta de una lista de 200 items.',
    cleanExample: 'const count = useStore(s => s.unreadCount);',
    whenToUse: 'Workspaces complejos, editores, tableros y múltiples widgets desacoplados.',
    avoidWhen: 'Páginas informativas sencillas donde bastan props + hooks locales.',
  },
  {
    id: 'slp-13',
    number: 13,
    title: 'Asincronía, AbortController y Stale Responses',
    problemSolved: 'Garantizar que una respuesta lenta vieja nunca pise una búsqueda nueva.',
    antiPattern: 'fetch(url).then(setResults) sin signal ni cleanup.',
    cleanExample: 'const ac = new AbortController(); fetch(url, { signal: ac.signal }); return () => ac.abort();',
    whenToUse: 'Búsquedas incrementales, cambios rápidos de pestaña y peticiones dependientes de params.',
    avoidWhen: 'Mutaciones explícitas que el usuario espera completar aunque cambie de ruta (usa cola/persistencia).',
  },
  {
    id: 'slp-14',
    number: 14,
    title: 'Persistencia Cliente, Cross-Tab Sync y Conflictos',
    problemSolved: 'Recuperar borradores tras recarga, offline y resolver escrituras entre dos pestañas.',
    antiPattern: 'Sobrescribir localStorage al abrir una pestaña nueva borrando progreso reciente de otra.',
    cleanExample: 'BroadcastChannel + storage event + merge determinista por updatedAt preservando aprobados.',
    whenToUse: 'Apps de productividad, formularios largos, labs de estudio y modo offline.',
    avoidWhen: 'No guardes credenciales secretas ni PII sensible en localStorage.',
  },
  {
    id: 'slp-15',
    number: 15,
    title: 'Testing de Transiciones y Diagnóstico de Performance',
    problemSolved: 'Detectar re-renders excesivos con Profiler y validar reglas de estado sin montar todo el DOM.',
    antiPattern: 'Llenar todo de useMemo/useCallback sin medir mientras un useEffect en cadena causa 4 renders por clic.',
    cleanExample: 'Testea reducers puros + verifica con React Profiler cuántas veces monta cada hoja.',
    whenToUse: 'Siempre antes de escalar complejidad o tras detectar lag en interacción.',
    avoidWhen: 'Optimizaciones ciegas sin evidencia medible.',
  },
];

export const STATE_LAB_SCENARIOS: StateLabScenarioSpec[] = [
  {
    id: 'sc-01-cart',
    number: 1,
    title: '1. Carrito de Compras con Descuentos, Stock y Persistencia',
    category: 'E-Commerce / Domain + Persistent State',
    context: 'Un usuario añade productos, cambia cantidades en vivo, aplica un cupón y recarga la página antes de pagar. El stock definitivo lo valida el servidor.',
    hints: ['Usa byId para ítems y deriva subtotal/ahorro en selector.', 'Persiste items+cupón en localStorage pero revalida precio/stock al confirmar en servidor.'],
    questions: STATE_LAB_10_QUESTIONS,
    writtenRubric: {
      minWords: 45,
      passThreshold: 65,
      dimensions: [
        { name: 'Ownership y Persistencia', weight: 35, expectedSignals: ['local', 'servidor', 'persist', 'deriv'], failureHint: 'Distingue qué persiste en cliente y qué revalida el servidor; deriva totales.' },
        { name: 'Concurrencia y Fallos', weight: 35, expectedSignals: ['stock', 'fallo', 'rollback', 'concurr'], failureHint: 'Explica qué pasa si cambia stock en servidor o falla el checkout.' },
        { name: 'Testing y Simplicidad', weight: 30, expectedSignals: ['test', 'reducer', 'overengineering'], failureHint: 'Propón tests puros del reducer y evita complejidad accidental.' },
      ],
    },
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/cartState.ts': `export interface CartLine { readonly sku: string; readonly qty: number; readonly unitPrice: number; }\nexport interface CartDomainState { readonly bySku: Record<string, CartLine>; readonly discountPct: number; }\nexport function upsertCartQty(state: CartDomainState, sku: string, qty: number, unitPrice: number): CartDomainState {\n  return state;\n}\nexport function computeCartNetTotal(state: CartDomainState): number {\n  return 0;\n}\n`,
      'App.tsx': `export default function App() { return <div>Cart State Lab</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { upsertCartQty, computeCartNetTotal } from './domain/cartState';\ndescribe('cartState', () => {\n  it('actualiza inmutablemente, elimina qty<=0 y deriva neto con descuento', () => {\n    const s0 = { bySku: {}, discountPct: 20 };\n    const s1 = upsertCartQty(s0, 'A', 2, 50);\n    expect(computeCartNetTotal(s1)).toBe(80);\n    const s2 = upsertCartQty(s1, 'A', 0, 50);\n    expect(computeCartNetTotal(s2)).toBe(0);\n  });\n});\n`,
    },
    referenceFiles: {
      'domain/cartState.ts': `export interface CartLine { readonly sku: string; readonly qty: number; readonly unitPrice: number; }\nexport interface CartDomainState { readonly bySku: Record<string, CartLine>; readonly discountPct: number; }\nexport function upsertCartQty(state: CartDomainState, sku: string, qty: number, unitPrice: number): CartDomainState {\n  const next = { ...state.bySku };\n  if (qty <= 0) delete next[sku];\n  else next[sku] = { sku, qty, unitPrice };\n  return { ...state, bySku: next };\n}\nexport function computeCartNetTotal(state: CartDomainState): number {\n  const gross = Object.values(state.bySku).reduce((s, l) => s + l.qty * l.unitPrice, 0);\n  return Math.round((gross * (100 - Math.min(100, Math.max(0, state.discountPct)))) / 100);\n}\n`,
      'App.tsx': `export default function App() { return <div>Cart State Lab</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { upsertCartQty, computeCartNetTotal } from './domain/cartState';\ndescribe('cartState', () => {\n  it('actualiza inmutablemente, elimina qty<=0 y deriva neto con descuento', () => {\n    const s0 = { bySku: {}, discountPct: 20 };\n    const s1 = upsertCartQty(s0, 'A', 2, 50);\n    expect(computeCartNetTotal(s1)).toBe(80);\n    const s2 = upsertCartQty(s1, 'A', 0, 50);\n    expect(computeCartNetTotal(s2)).toBe(0);\n  });\n});\n`,
    },
  },
  {
    id: 'sc-02-multistep',
    number: 2,
    title: '2. Formulario Multi-Paso con Borrador, Validación por Paso y Submit Seguro',
    category: 'Forms & State Machine',
    context: 'Un onboarding de 4 pasos guarda borrador en localStorage, valida cada paso antes de avanzar y bloquea envíos duplicados ante clics rápidos o errores 500.',
    hints: ['Modela status explícito: editing | validating | submitting | error | completed.', 'Usa guard de transición por paso y guarda borrador con schema versionado.'],
    questions: STATE_LAB_10_QUESTIONS,
    writtenRubric: {
      minWords: 45,
      passThreshold: 65,
      dimensions: [
        { name: 'Ciclo de Vida y FSM', weight: 40, expectedSignals: ['paso', 'dirty', 'submit', 'valid'], failureHint: 'Define estados del formulario y prevención de doble envío.' },
        { name: 'Borrador y Recuperación', weight: 30, expectedSignals: ['borrador', 'local', 'error'], failureHint: 'Explica qué ocurre si falla la red en el último paso sin perder datos.' },
        { name: 'Aislamiento y Testing', weight: 30, expectedSignals: ['render', 'test', 'deriv'], failureHint: 'Evita re-renderizar pasos inactivos y valida transiciones puras.' },
      ],
    },
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/wizard.ts': `export interface WizardState { readonly step: number; readonly submitting: boolean; readonly company: string; readonly acceptedTerms: boolean; }\nexport function canAdvanceStep(state: WizardState): boolean { return false; }\nexport function tryBeginSubmit(state: WizardState): WizardState { return state; }\n`,
      'App.tsx': `export default function App() { return <div>Wizard State</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { canAdvanceStep, tryBeginSubmit } from './domain/wizard';\ndescribe('wizard', () => {\n  it('valida paso actual y evita doble submit concurrente', () => {\n    expect(canAdvanceStep({ step: 1, submitting: false, company: '', acceptedTerms: false })).toBe(false);\n    expect(canAdvanceStep({ step: 1, submitting: false, company: 'Acme', acceptedTerms: false })).toBe(true);\n    const s1 = tryBeginSubmit({ step: 2, submitting: false, company: 'Acme', acceptedTerms: true });\n    expect(s1.submitting).toBe(true);\n  });\n});\n`,
    },
    referenceFiles: {
      'domain/wizard.ts': `export interface WizardState { readonly step: number; readonly submitting: boolean; readonly company: string; readonly acceptedTerms: boolean; }\nexport function canAdvanceStep(state: WizardState): boolean {\n  if (state.step === 1) return state.company.trim().length > 0;\n  if (state.step === 2) return state.acceptedTerms;\n  return false;\n}\nexport function tryBeginSubmit(state: WizardState): WizardState {\n  if (state.submitting || !state.company.trim() || !state.acceptedTerms) return state;\n  return { ...state, submitting: true };\n}\n`,
      'App.tsx': `export default function App() { return <div>Wizard State</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { canAdvanceStep, tryBeginSubmit } from './domain/wizard';\ndescribe('wizard', () => {\n  it('valida paso actual y evita doble submit concurrente', () => {\n    expect(canAdvanceStep({ step: 1, submitting: false, company: '', acceptedTerms: false })).toBe(false);\n    expect(canAdvanceStep({ step: 1, submitting: false, company: 'Acme', acceptedTerms: false })).toBe(true);\n    const s1 = tryBeginSubmit({ step: 2, submitting: false, company: 'Acme', acceptedTerms: true });\n    expect(s1.submitting).toBe(true);\n  });\n});\n`,
    },
  },
  {
    id: 'sc-03-url-search',
    number: 3,
    title: '3. Búsqueda + Filtros + Sincronización con URL y AbortController',
    category: 'URL State + Async Race Control',
    context: 'Una pantalla de búsqueda filtra por texto, categoría y página compartibles por URL. Las búsquedas en 3G lento pueden llegar desordenadas.',
    hints: ['La URL es fuente de verdad para filtros/página; el input local puede usar debounce antes de actualizar la URL.', 'Aborta el fetch anterior al cambiar parámetros.'],
    questions: STATE_LAB_10_QUESTIONS,
    writtenRubric: {
      minWords: 45,
      passThreshold: 65,
      dimensions: [
        { name: 'URL vs Local Input', weight: 35, expectedSignals: ['url', 'searchparams', 'debounce'], failureHint: 'Explica la relación entre el input inmediato y la query serializada en URL.' },
        { name: 'Cancelación y Race Conditions', weight: 35, expectedSignals: ['abort', 'stale', 'carrera'], failureHint: 'Detalla cómo impedir que respuestas viejas sobrescriban resultados nuevos.' },
        { name: 'Server Cache y Reset de Página', weight: 30, expectedSignals: ['pagina', 'cache', 'error'], failureHint: 'Al cambiar filtro o query, resetea page=1.' },
      ],
    },
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/urlFilter.ts': `export interface SearchParamsModel { readonly q: string; readonly category: string; readonly page: number; }\nexport function serializeSearchParams(model: SearchParamsModel): string { return ''; }\nexport function updateFilterResetPage(prev: SearchParamsModel, patch: Partial<Omit<SearchParamsModel, 'page'>>): SearchParamsModel { return prev; }\n`,
      'App.tsx': `export default function App() { return <div>URL Filter</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { serializeSearchParams, updateFilterResetPage } from './domain/urlFilter';\ndescribe('urlFilter', () => {\n  it('serializa filtros y reinicia página a 1 al cambiar criterio', () => {\n    const next = updateFilterResetPage({ q: 'react', category: 'all', page: 4 }, { category: 'state' });\n    expect(next.page).toBe(1);\n    expect(serializeSearchParams(next)).toBe('q=react&category=state&page=1');\n  });\n});\n`,
    },
    referenceFiles: {
      'domain/urlFilter.ts': `export interface SearchParamsModel { readonly q: string; readonly category: string; readonly page: number; }\nexport function serializeSearchParams(model: SearchParamsModel): string {\n  const parts: string[] = [];\n  if (model.q.trim()) parts.push('q=' + encodeURIComponent(model.q.trim()));\n  if (model.category) parts.push('category=' + encodeURIComponent(model.category));\n  parts.push('page=' + Math.max(1, model.page));\n  return parts.join('&');\n}\nexport function updateFilterResetPage(prev: SearchParamsModel, patch: Partial<Omit<SearchParamsModel, 'page'>>): SearchParamsModel {\n  return { ...prev, ...patch, page: 1 };\n}\n`,
      'App.tsx': `export default function App() { return <div>URL Filter</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { serializeSearchParams, updateFilterResetPage } from './domain/urlFilter';\ndescribe('urlFilter', () => {\n  it('serializa filtros y reinicia página a 1 al cambiar criterio', () => {\n    const next = updateFilterResetPage({ q: 'react', category: 'all', page: 4 }, { category: 'state' });\n    expect(next.page).toBe(1);\n    expect(serializeSearchParams(next)).toBe('q=react&category=state&page=1');\n  });\n});\n`,
    },
  },
  {
    id: 'sc-04-dashboard-server',
    number: 4,
    title: '4. Dashboard con Datos del Servidor, Caché e Invalidación Selectiva',
    category: 'Server State & Cache Stale-While-Revalidate',
    context: 'Un dashboard muestra métricas en 4 tarjetas independientes, filtros temporales y botón de actualización con política staleTime y revalidación.',
    hints: ['Cada widget suscribe por su cache key; no bloquees todo el dashboard por el endpoint más lento.', 'Reutiliza caché fresca dentro de staleTime.'],
    questions: STATE_LAB_10_QUESTIONS,
    writtenRubric: {
      minWords: 45,
      passThreshold: 65,
      dimensions: [
        { name: 'Política de Caché y SWR', weight: 40, expectedSignals: ['cache', 'stale', 'invalid'], failureHint: 'Define clave de caché, staleTime y cuándo revalidar en segundo plano.' },
        { name: 'Aislamiento de Errores y Renders', weight: 30, expectedSignals: ['tarjeta', 'error', 'render'], failureHint: 'Cada tarjeta maneja loading/error independiente sin tumbar el resto.' },
        { name: 'Simplicidad', weight: 30, expectedSignals: ['local', 'overengineering', 'test'], failureHint: 'Evita duplicar server state en reducers manuales redundantes.' },
      ],
    },
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/swrCache.ts': `export interface CacheRecord<T> { readonly data: T; readonly fetchedAt: number; }\nexport function isCacheStale<T>(entry: CacheRecord<T> | undefined, staleTimeMs: number, now: number): boolean {\n  return true;\n}\n`,
      'App.tsx': `export default function App() { return <div>SWR Dashboard</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { isCacheStale } from './domain/swrCache';\ndescribe('swrCache', () => {\n  it('detecta caché fresca vs expirada determinísticamente', () => {\n    expect(isCacheStale(undefined, 5000, 10000)).toBe(true);\n    expect(isCacheStale({ data: 1, fetchedAt: 8000 }, 5000, 10000)).toBe(false);\n    expect(isCacheStale({ data: 1, fetchedAt: 4000 }, 5000, 10000)).toBe(true);\n  });\n});\n`,
    },
    referenceFiles: {
      'domain/swrCache.ts': `export interface CacheRecord<T> { readonly data: T; readonly fetchedAt: number; }\nexport function isCacheStale<T>(entry: CacheRecord<T> | undefined, staleTimeMs: number, now: number): boolean {\n  if (!entry) return true;\n  return now - entry.fetchedAt > staleTimeMs;\n}\n`,
      'App.tsx': `export default function App() { return <div>SWR Dashboard</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { isCacheStale } from './domain/swrCache';\ndescribe('swrCache', () => {\n  it('detecta caché fresca vs expirada determinísticamente', () => {\n    expect(isCacheStale(undefined, 5000, 10000)).toBe(true);\n    expect(isCacheStale({ data: 1, fetchedAt: 8000 }, 5000, 10000)).toBe(false);\n    expect(isCacheStale({ data: 1, fetchedAt: 4000 }, 5000, 10000)).toBe(true);\n  });\n});\n`,
    },
  },
  {
    id: 'sc-05-notifications',
    number: 5,
    title: '5. Centro de Notificaciones Normalizado con Contador Derivado',
    category: 'Normalized State + Real-Time',
    context: 'Recibes eventos de notificación en vivo, el usuario marca como leídas (individual o "todas") optimísticamente y el header solo debe mostrar el contador no leído.',
    hints: ['Normaliza en byId + ids para evitar duplicados cuando llega un evento repetido.', 'Deriva unreadCount del slice o selector.'],
    questions: STATE_LAB_10_QUESTIONS,
    writtenRubric: {
      minWords: 45,
      passThreshold: 65,
      dimensions: [
        { name: 'Normalización y Deduplicación', weight: 35, expectedSignals: ['byid', 'duplicad', 'deriv'], failureHint: 'Usa byId para deduplicar y deriva unreadCount sin almacenarlo.' },
        { name: 'Optimismo y Selectores', weight: 35, expectedSignals: ['optimist', 'rollback', 'selector'], failureHint: 'Aplica actualización optimista con reversión y selector fino para el badge.' },
        { name: 'Testing', weight: 30, expectedSignals: ['test', 'inmutab', 'overengineering'], failureHint: 'Prueba deduplicación y marcado masivo.' },
      ],
    },
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/notifCenter.ts': `export interface NotifItem { readonly id: string; readonly read: boolean; readonly createdAt: number; }\nexport interface NotifState { readonly byId: Record<string, NotifItem>; }\nexport function receiveNotification(state: NotifState, item: NotifItem): NotifState { return state; }\nexport function countUnread(state: NotifState): number { return 0; }\n`,
      'App.tsx': `export default function App() { return <div>Notif Center</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { receiveNotification, countUnread } from './domain/notifCenter';\ndescribe('notifCenter', () => {\n  it('deduplica por id y deriva contador no leídas', () => {\n    const s1 = receiveNotification({ byId: {} }, { id: 'n1', read: false, createdAt: 1 });\n    const s2 = receiveNotification(s1, { id: 'n1', read: true, createdAt: 2 });\n    expect(Object.keys(s2.byId).length).toBe(1);\n    expect(countUnread(s2)).toBe(0);\n  });\n});\n`,
    },
    referenceFiles: {
      'domain/notifCenter.ts': `export interface NotifItem { readonly id: string; readonly read: boolean; readonly createdAt: number; }\nexport interface NotifState { readonly byId: Record<string, NotifItem>; }\nexport function receiveNotification(state: NotifState, item: NotifItem): NotifState {\n  return { byId: { ...state.byId, [item.id]: item } };\n}\nexport function countUnread(state: NotifState): number {\n  return Object.values(state.byId).filter((x) => !x.read).length;\n}\n`,
      'App.tsx': `export default function App() { return <div>Notif Center</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { receiveNotification, countUnread } from './domain/notifCenter';\ndescribe('notifCenter', () => {\n  it('deduplica por id y deriva contador no leídas', () => {\n    const s1 = receiveNotification({ byId: {} }, { id: 'n1', read: false, createdAt: 1 });\n    const s2 = receiveNotification(s1, { id: 'n1', read: true, createdAt: 2 });\n    expect(Object.keys(s2.byId).length).toBe(1);\n    expect(countUnread(s2)).toBe(0);\n  });\n});\n`,
    },
  },
  {
    id: 'sc-06-auth-session',
    number: 6,
    title: '6. Autenticación y Estado UI de Sesión entre Pestañas',
    category: 'Global Session State + Security Boundaries',
    context: 'La aplicación maneja estado inicial `checking`, `authenticated`, `unauthenticated` o `expired`, cerrando sesión limpiamente en todas las pestañas cuando expira o el usuario hace logout.',
    hints: ['No muestres vistas privadas ni flasheos antes de resolver `checking`.', 'Al cerrar sesión limpia caches sensibles de usuario y avisa vía BroadcastChannel.'],
    questions: STATE_LAB_10_QUESTIONS,
    writtenRubric: {
      minWords: 45,
      passThreshold: 65,
      dimensions: [
        { name: 'Estados de Sesión Explícitos', weight: 35, expectedSignals: ['checking', 'expir', 'unauth'], failureHint: 'Modela checking/authenticated/expired/unauthenticated sin booleanos ambiguos.' },
        { name: 'Limpieza y Cross-Tab', weight: 35, expectedSignals: ['limp', 'pestana', 'broadcast'], failureHint: 'Limpia caché privada en logout y sincroniza pestañas.' },
        { name: 'Seguridad Frontera', weight: 30, expectedSignals: ['servidor', 'token', 'autoriz'], failureHint: 'Aclara que el backend autoriza siempre.' },
      ],
    },
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/authMachine.ts': `export type AuthSessionState =\n  | { readonly status: 'checking' }\n  | { readonly status: 'unauthenticated' }\n  | { readonly status: 'authenticated'; readonly userId: string }\n  | { readonly status: 'expired'; readonly reason: string };\nexport function reduceAuth(state: AuthSessionState, event: { type: 'LOGIN_OK'; userId: string } | { type: 'SESSION_EXPIRED' } | { type: 'LOGOUT' }): AuthSessionState {\n  return state;\n}\n`,
      'App.tsx': `export default function App() { return <div>Auth Machine</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { reduceAuth } from './domain/authMachine';\ndescribe('authMachine', () => {\n  it('transiciona explícitamente sin estados imposibles', () => {\n    const s1 = reduceAuth({ status: 'checking' }, { type: 'LOGIN_OK', userId: 'u9' });\n    expect(s1).toEqual({ status: 'authenticated', userId: 'u9' });\n    const s2 = reduceAuth(s1, { type: 'SESSION_EXPIRED' });\n    expect(s2.status).toBe('expired');\n    expect(reduceAuth(s2, { type: 'LOGOUT' })).toEqual({ status: 'unauthenticated' });\n  });\n});\n`,
    },
    referenceFiles: {
      'domain/authMachine.ts': `export type AuthSessionState =\n  | { readonly status: 'checking' }\n  | { readonly status: 'unauthenticated' }\n  | { readonly status: 'authenticated'; readonly userId: string }\n  | { readonly status: 'expired'; readonly reason: string };\nexport function reduceAuth(state: AuthSessionState, event: { type: 'LOGIN_OK'; userId: string } | { type: 'SESSION_EXPIRED' } | { type: 'LOGOUT' }): AuthSessionState {\n  switch (event.type) {\n    case 'LOGIN_OK':\n      return { status: 'authenticated', userId: event.userId };\n    case 'SESSION_EXPIRED':\n      return { status: 'expired', reason: 'Token expirado' };\n    case 'LOGOUT':\n      return { status: 'unauthenticated' };\n  }\n}\n`,
      'App.tsx': `export default function App() { return <div>Auth Machine</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { reduceAuth } from './domain/authMachine';\ndescribe('authMachine', () => {\n  it('transiciona explícitamente sin estados imposibles', () => {\n    const s1 = reduceAuth({ status: 'checking' }, { type: 'LOGIN_OK', userId: 'u9' });\n    expect(s1).toEqual({ status: 'authenticated', userId: 'u9' });\n    const s2 = reduceAuth(s1, { type: 'SESSION_EXPIRED' });\n    expect(s2.status).toBe('expired');\n    expect(reduceAuth(s2, { type: 'LOGOUT' })).toEqual({ status: 'unauthenticated' });\n  });\n});\n`,
    },
  },
  {
    id: 'sc-07-collab',
    number: 7,
    title: '7. Edición Colaborativa en Vivo y Resolución de Conflictos',
    category: 'Concurrency, Presencia & CRDT/LWW',
    context: 'Dos usuarios o dos pestañas editan el mismo documento/workspace simultáneamente. Debes distinguir cursor/presencia efímera del estado de documento fusionable.',
    hints: ['Separa presencia efímera de alta frecuencia del documento persistente.', 'Usa versiones/LWW por campo o CRDT determinista para no perder datos.'],
    questions: STATE_LAB_10_QUESTIONS,
    writtenRubric: {
      minWords: 45,
      passThreshold: 65,
      dimensions: [
        { name: 'Separación Documento vs Presencia', weight: 35, expectedSignals: ['presenc', 'documento', 'frecuencia'], failureHint: 'Evita persistir cursores de 30Hz junto al modelo de documento.' },
        { name: 'Merge Determinista y Conflictos', weight: 35, expectedSignals: ['crdt', 'lww', 'conflicto', 'version'], failureHint: 'Define cómo se resuelven ediciones concurrentes sin sobrescritura ciega.' },
        { name: 'Re-renders y Testing', weight: 30, expectedSignals: ['render', 'test', 'idempoten'], failureHint: 'Prueba propiedades de conmutatividad/idempotencia.' },
      ],
    },
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/lwwMerge.ts': `export interface FieldValue<T> { readonly value: T; readonly updatedAt: number; readonly actor: string; }\nexport function mergeLwwField<T>(a: FieldValue<T>, b: FieldValue<T>): FieldValue<T> {\n  return a;\n}\n`,
      'App.tsx': `export default function App() { return <div>Collab LWW</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { mergeLwwField } from './domain/lwwMerge';\ndescribe('mergeLwwField', () => {\n  it('es determinista y conmutativo incluso con empate de timestamp', () => {\n    const a = { value: 'alpha', updatedAt: 100, actor: 'dev-a' };\n    const b = { value: 'beta', updatedAt: 100, actor: 'dev-b' };\n    expect(mergeLwwField(a, b)).toEqual(mergeLwwField(b, a));\n  });\n});\n`,
    },
    referenceFiles: {
      'domain/lwwMerge.ts': `export interface FieldValue<T> { readonly value: T; readonly updatedAt: number; readonly actor: string; }\nexport function mergeLwwField<T>(a: FieldValue<T>, b: FieldValue<T>): FieldValue<T> {\n  if (a.updatedAt > b.updatedAt) return a;\n  if (b.updatedAt > a.updatedAt) return b;\n  return a.actor >= b.actor ? a : b;\n}\n`,
      'App.tsx': `export default function App() { return <div>Collab LWW</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { mergeLwwField } from './domain/lwwMerge';\ndescribe('mergeLwwField', () => {\n  it('es determinista y conmutativo incluso con empate de timestamp', () => {\n    const a = { value: 'alpha', updatedAt: 100, actor: 'dev-a' };\n    const b = { value: 'beta', updatedAt: 100, actor: 'dev-b' };\n    expect(mergeLwwField(a, b)).toEqual(mergeLwwField(b, a));\n  });\n});\n`,
    },
  },
  {
    id: 'sc-08-optimistic',
    number: 8,
    title: '8. Mutaciones Optimistas Concurrentes en Lista con Rollback Parcial',
    category: 'Optimistic Queue & Compensation',
    context: 'El usuario hace toggle rápido en 3 tareas seguidas mientras la petición #2 falla pero #1 y #3 triunfan. Un rollback global rompería #1 y #3.',
    hints: ['No restaures todo el store global al fallar la petición #2; revierte solo el campo/ítem afectado usando su mutationId.', 'Lleva tracking por itemId para mutaciones en vuelo.'],
    questions: STATE_LAB_10_QUESTIONS,
    writtenRubric: {
      minWords: 45,
      passThreshold: 65,
      dimensions: [
        { name: 'Granularidad de Rollback', weight: 40, expectedSignals: ['por item', 'parcial', 'concurr', 'mutation'], failureHint: 'Explica por qué rollback por ítem/mutación evita deshacer éxitos vecinos.' },
        { name: 'Errores y Reintento', weight: 30, expectedSignals: ['error', 'reintent', 'rollback'], failureHint: 'Señala qué feedback ve el usuario en la fila fallida.' },
        { name: 'Testing Temporal', weight: 30, expectedSignals: ['test', 'orden', 'estado'], failureHint: 'Propón test con respuestas asíncronas invertidas.' },
      ],
    },
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/itemOptimistic.ts': `export interface TaskItem { readonly id: string; readonly done: boolean; readonly error?: string; }\nexport type TaskMap = Record<string, TaskItem>;\nexport function revertSingleTask(tasks: TaskMap, id: string, previousDone: boolean, err: string): TaskMap {\n  return tasks;\n}\n`,
      'App.tsx': `export default function App() { return <div>Partial Rollback</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { revertSingleTask } from './domain/itemOptimistic';\ndescribe('revertSingleTask', () => {\n  it('revierte solo la tarea fallida preservando cambios en vecinas', () => {\n    const current = { t1: { id: 't1', done: true }, t2: { id: 't2', done: true } };\n    const next = revertSingleTask(current, 't2', false, 'Timeout 504');\n    expect(next.t1.done).toBe(true);\n    expect(next.t2.done).toBe(false);\n    expect(next.t2.error).toBe('Timeout 504');\n  });\n});\n`,
    },
    referenceFiles: {
      'domain/itemOptimistic.ts': `export interface TaskItem { readonly id: string; readonly done: boolean; readonly error?: string; }\nexport type TaskMap = Record<string, TaskItem>;\nexport function revertSingleTask(tasks: TaskMap, id: string, previousDone: boolean, err: string): TaskMap {\n  const existing = tasks[id];\n  if (!existing) return tasks;\n  return { ...tasks, [id]: { ...existing, done: previousDone, error: err } };\n}\n`,
      'App.tsx': `export default function App() { return <div>Partial Rollback</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { revertSingleTask } from './domain/itemOptimistic';\ndescribe('revertSingleTask', () => {\n  it('revierte solo la tarea fallida preservando cambios en vecinas', () => {\n    const current = { t1: { id: 't1', done: true }, t2: { id: 't2', done: true } };\n    const next = revertSingleTask(current, 't2', false, 'Timeout 504');\n    expect(next.t1.done).toBe(true);\n    expect(next.t2.done).toBe(false);\n    expect(next.t2.error).toBe('Timeout 504');\n  });\n});\n`,
    },
  },
  {
    id: 'sc-09-pagination',
    number: 9,
    title: '9. Datos Paginados con Caché por Cursor e Invalidación tras Crear',
    category: 'Pagination & Cache Coherency',
    context: 'Un feed infinito carga páginas por cursor, preserva scroll y debe reflejar inmediatamente un nuevo post creado sin duplicar filas.',
    hints: ['Indexa páginas por cursor key + keepPreviousData mientras carga la siguiente página.', 'Al crear un elemento inserta o invalida la primera página y deduplica por id.'],
    questions: STATE_LAB_10_QUESTIONS,
    writtenRubric: {
      minWords: 45,
      passThreshold: 65,
      dimensions: [
        { name: 'Modelo de Caché Paginada', weight: 35, expectedSignals: ['cursor', 'cache', 'duplicad'], failureHint: 'Evita duplicados al desplazarse cursores entre páginas.' },
        { name: 'Invalidación tras Mutación', weight: 35, expectedSignals: ['invalid', 'crear', 'pagina'], failureHint: 'Describe cómo actualizar o invalidar páginas tras POST.' },
        { name: 'UX de Transición', weight: 30, expectedSignals: ['prev', 'loading', 'error'], failureHint: 'Diferencia loading inicial de loading siguiente página.' },
      ],
    },
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/cursorMerge.ts': `export interface FeedRow { readonly id: string; readonly title: string; }\nexport function appendPageUnique(existing: readonly FeedRow[], incoming: readonly FeedRow[]): FeedRow[] {\n  return [...existing];\n}\n`,
      'App.tsx': `export default function App() { return <div>Cursor Pagination</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { appendPageUnique } from './domain/cursorMerge';\ndescribe('appendPageUnique', () => {\n  it('concatena páginas sin duplicar ids', () => {\n    const merged = appendPageUnique([{ id: '1', title: 'A' }, { id: '2', title: 'B' }], [{ id: '2', title: 'B2' }, { id: '3', title: 'C' }]);\n    expect(merged.map((x) => x.id)).toEqual(['1', '2', '3']);\n  });\n});\n`,
    },
    referenceFiles: {
      'domain/cursorMerge.ts': `export interface FeedRow { readonly id: string; readonly title: string; }\nexport function appendPageUnique(existing: readonly FeedRow[], incoming: readonly FeedRow[]): FeedRow[] {\n  const seen = new Set(existing.map((r) => r.id));\n  const out = [...existing];\n  for (const row of incoming) {\n    if (!seen.has(row.id)) {\n      seen.add(row.id);\n      out.push(row);\n    }\n  }\n  return out;\n}\n`,
      'App.tsx': `export default function App() { return <div>Cursor Pagination</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { appendPageUnique } from './domain/cursorMerge';\ndescribe('appendPageUnique', () => {\n  it('concatena páginas sin duplicar ids', () => {\n    const merged = appendPageUnique([{ id: '1', title: 'A' }, { id: '2', title: 'B' }], [{ id: '2', title: 'B2' }, { id: '3', title: 'C' }]);\n    expect(merged.map((x) => x.id)).toEqual(['1', '2', '3']);\n  });\n});\n`,
    },
  },
  {
    id: 'sc-10-submission',
    number: 10,
    title: '10. Flujo Multi-Etapa de Envío y Evaluación Técnica en Sandbox',
    category: 'FSM + Async Execution Pipeline + Autosave',
    context: 'Un candidato edita código, lanza compilación -> AST audit -> tests -> envío final. Si edita un archivo mientras compila una ejecución vieja, ese resultado obsoleto no puede pisar el estado actual.',
    hints: ['Usa FSM cerrada con `runId` en cada etapa para ignorar callbacks de ejecuciones canceladas.', 'Distingue dirty local de guardado confirmado en servidor.'],
    questions: STATE_LAB_10_QUESTIONS,
    writtenRubric: {
      minWords: 45,
      passThreshold: 65,
      dimensions: [
        { name: 'FSM Cerrada y RunId', weight: 40, expectedSignals: ['fsm', 'maquina', 'runid', 'cancel'], failureHint: 'Usa uniones discriminadas y runId para impedir resultados obsoletos.' },
        { name: 'Autosave Honesto', weight: 30, expectedSignals: ['guarda', 'offline', 'local'], failureHint: 'Muestra Guardando -> Guardado solo tras ACK.' },
        { name: 'Separación Editor vs Ejecutor', weight: 30, expectedSignals: ['worker', 'puro', 'test'], failureHint: 'Aísla ejecución en sandbox y testea transiciones FSM.' },
      ],
    },
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/pipelineFsm.ts': `export type PipelineState =\n  | { readonly phase: 'editing'; readonly runId: null }\n  | { readonly phase: 'running'; readonly runId: string }\n  | { readonly phase: 'passed'; readonly runId: string; readonly score: number };\nexport function acceptRunResult(state: PipelineState, runId: string, score: number): PipelineState {\n  return state;\n}\n`,
      'App.tsx': `export default function App() { return <div>Submission FSM</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { acceptRunResult } from './domain/pipelineFsm';\ndescribe('pipelineFsm', () => {\n  it('ignora resultados cuyo runId no coincide con la ejecución activa', () => {\n    const stale = acceptRunResult({ phase: 'running', runId: 'run-2' }, 'run-1', 100);\n    expect(stale.phase).toBe('running');\n    const ok = acceptRunResult({ phase: 'running', runId: 'run-2' }, 'run-2', 95);\n    expect(ok).toEqual({ phase: 'passed', runId: 'run-2', score: 95 });\n  });\n});\n`,
    },
    referenceFiles: {
      'domain/pipelineFsm.ts': `export type PipelineState =\n  | { readonly phase: 'editing'; readonly runId: null }\n  | { readonly phase: 'running'; readonly runId: string }\n  | { readonly phase: 'passed'; readonly runId: string; readonly score: number };\nexport function acceptRunResult(state: PipelineState, runId: string, score: number): PipelineState {\n  if (state.phase !== 'running' || state.runId !== runId) return state;\n  return { phase: 'passed', runId, score };\n}\n`,
      'App.tsx': `export default function App() { return <div>Submission FSM</div>; }`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';\nimport { acceptRunResult } from './domain/pipelineFsm';\ndescribe('pipelineFsm', () => {\n  it('ignora resultados cuyo runId no coincide con la ejecución activa', () => {\n    const stale = acceptRunResult({ phase: 'running', runId: 'run-2' }, 'run-1', 100);\n    expect(stale.phase).toBe('running');\n    const ok = acceptRunResult({ phase: 'running', runId: 'run-2' }, 'run-2', 95);\n    expect(ok).toEqual({ phase: 'passed', runId: 'run-2', score: 95 });\n  });\n});\n`,
    },
  },
];
