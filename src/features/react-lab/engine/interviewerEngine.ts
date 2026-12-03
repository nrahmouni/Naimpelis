export type InterviewerPersonaId =
  | 'friendly-mid'
  | 'strict-senior'
  | 'staff-engineer'
  | 'architecture-reviewer';

export interface InterviewerPersona {
  id: InterviewerPersonaId;
  name: string;
  role: string;
  tone: string;
  description: string;
  avatarColor: string;
  strictness: number; // 1 to 5
}

export const INTERVIEWER_PERSONAS: Record<InterviewerPersonaId, InterviewerPersona> = {
  'friendly-mid': {
    id: 'friendly-mid',
    name: 'Sofía Martínez',
    role: 'Friendly Mid Interviewer',
    tone: 'Empático, constructivo y formativo',
    description: 'Valora la intención, los fundamentos claros y la comunicación fluida. Ofrece guía sin juzgar los bloqueos.',
    avatarColor: 'bg-emerald-600',
    strictness: 2,
  },
  'strict-senior': {
    id: 'strict-senior',
    name: 'Carlos Mendoza',
    role: 'Strict Senior Interviewer',
    tone: 'Riguroso, técnico y enfocado en invariantes',
    description: 'No tolera tipos any, race conditions, closures desactualizados ni mutaciones encubiertas. Exige precisión.',
    avatarColor: 'bg-amber-600',
    strictness: 4,
  },
  'staff-engineer': {
    id: 'staff-engineer',
    name: 'Elena Vega',
    role: 'Staff Engineer',
    tone: 'Sistémico, pragmático y orientado a impacto',
    description: 'Pregunta por trade-offs a largo plazo, escalabilidad, costos de mantenimiento y simplicidad operativa.',
    avatarColor: 'bg-purple-600',
    strictness: 5,
  },
  'architecture-reviewer': {
    id: 'architecture-reviewer',
    name: 'Marcos Soler',
    role: 'Architecture Reviewer',
    tone: 'Analítico, modular y purista de capas',
    description: 'Exige separación estricta de dominio y presentación, inversión de dependencias y contratos inmutables.',
    avatarColor: 'bg-blue-600',
    strictness: 4,
  },
};

export type EvaluationVerdict =
  | 'correct'
  | 'partial'
  | 'incorrect'
  | 'overengineered';

export interface EvaluationResult {
  verdict: EvaluationVerdict;
  verdictLabel: string;
  score: number; // 0 to 100
  feedback: string;
  missingPoints: string[];
  strengths: string[];
  suggestedFollowUp: string;
}

export type InterviewStage =
  | 'initial-problem'
  | 'evaluation'
  | 'justification'
  | 'extra-constraint'
  | 'complexity-analysis'
  | 'testing-challenge'
  | 'completed';

export interface InterviewTurnMessage {
  id: string;
  sender: 'interviewer' | 'candidate';
  stage: InterviewStage;
  timestamp: number;
  text: string;
  codeSnippet?: string;
  evaluation?: EvaluationResult;
}

export interface InterviewScenario {
  id: string;
  title: string;
  topic: string;
  brief: string;
  initialCode?: string;
  requiredConcepts: string[];
  forbiddenPatterns: string[];
  overengineeringSignals: string[];
  decisionJustificationPrompt: string;
  extraConstraintPrompt: string;
  complexityPrompt: string;
  testingChallengePrompt: string;
  referenceSummaryDebrief: string;
}

export const CONTROLLED_INTERVIEW_SCENARIOS: InterviewScenario[] = [
  {
    id: 'concurrency-race-search',
    title: 'Búsqueda en Vivo con Concurrencia y Carrera de Peticiones',
    topic: 'React Concurrency & Async Hooks',
    brief: 'Diseña e implementa un hook `useLiveSearch(query)` que consulte un endpoint asíncrono. Debes evitar respuestas fuera de orden (race conditions), manejar cancelación con AbortController, debounce y estados de carga discriminados.',
    initialCode: `function useLiveSearch(query: string) {\n  const [data, setData] = useState([]);\n  useEffect(() => {\n    fetch('/api/search?q=' + query).then(r => r.json()).then(setData);\n  }, [query]);\n  return data;\n}`,
    requiredConcepts: ['abortcontroller', 'cleanup', 'signal', 'debounce', 'loading', 'error', 'status'],
    forbiddenPatterns: ['any', 'sin cleanup', 'sin abort', 'setstate en unmount'],
    overengineeringSignals: ['redux', 'xstate', 'rxjs', 'microfrontend', 'workers innecesarios'],
    decisionJustificationPrompt: '¿Por qué decidiste abortar la petición HTTP en lugar de limitarte a ignorar la respuesta con una bandera booleana `isMounted`?',
    extraConstraintPrompt: 'Requisito imprevisto: El usuario escribe en una conexión 3G lenta y las peticiones tardan 2 segundos. Si el usuario borra la query a cadena vacía, ¿cómo garantizas que no se muestren resultados de la búsqueda anterior?',
    complexityPrompt: '¿Cuál es la complejidad temporal y el número máximo de peticiones en vuelo concurrentes permitidas con tu implementación?',
    testingChallengePrompt: 'Propón 2 casos de prueba críticos para verificar que una respuesta demorada no sobreescribe una búsqueda reciente más rápida.',
    referenceSummaryDebrief: 'La solución óptima utiliza AbortController en el cleanup del useEffect junto con un timer de debounce y un estado discriminado { status: "idle" | "loading" | "success" | "error" }.',
  },
  {
    id: 'state-normalization-comments',
    title: 'Normalización de Estado para Árbol de Comentarios Anidado',
    topic: 'Data Modeling & Immutability',
    brief: 'Una aplicación educativa recibe un árbol anidado de comentarios con profundidad indefinida. El renderizado es lento y actualizar un voto o editar una respuesta clona todo el árbol. Diseña un esquema de estado normalizado y las funciones puras para votar o añadir respuestas.',
    initialCode: `interface Comment {\n  id: string;\n  text: string;\n  votes: number;\n  replies: Comment[];\n}`,
    requiredConcepts: ['byid', 'allids', 'normaliz', 'record<string', 'map', 'inmutable', 'parentid'],
    forbiddenPatterns: ['mutación directa', 'recorrido recursivo en cada voto', 'any'],
    overengineeringSignals: ['indexeddb', 'base de datos sql en cliente', 'librería externa de normalr'],
    decisionJustificationPrompt: '¿Por qué separar `byId` (diccionario) de `allIds` / `childIds` en lugar de indexar todo por arrays planos?',
    extraConstraintPrompt: 'Nuevo requisito: Ahora el usuario puede borrar un comentario padre con 50 respuestas. ¿Cómo evitas dejar registros huérfanos en `byId`?',
    complexityPrompt: '¿Cuál es la complejidad de actualizar los votos de un comentario en tu modelo normalizado frente al árbol recursivo original?',
    testingChallengePrompt: 'Escribe un test que garantice que al votar un comentario hijo profundo, la referencia de los demás comentarios hermanos no cambie.',
    referenceSummaryDebrief: 'Normalizar en byId (Record<string, CommentNode>) con parentId y childIds permite actualización O(1) de votos sin clonar el árbol.',
  },
  {
    id: 'lru-cache-with-ttl',
    title: 'Caché LRU con Invalidation por TTL y O(1)',
    topic: 'Algoritmos & Estructuras de Datos',
    brief: 'Construye una clase o módulo `LruCache<K, V>` con capacidad máxima N y expiración opcional por TTL. Los métodos `get`, `set` y `delete` deben tener complejidad O(1).',
    requiredConcepts: ['map', 'orden', 'o(1)', 'ttl', 'expire', 'capacity', 'delete', 'set'],
    forbiddenPatterns: ['array.findindex en get', 'o(n)', 'any'],
    overengineeringSignals: ['base de datos local', 'web worker dedicado para una cache', 'threads'],
    decisionJustificationPrompt: '¿Por qué el Map nativo de JavaScript de orden de inserción es suficiente para implementar O(1) en LRU sin crear una lista doblemente enlazada manual?',
    extraConstraintPrompt: '¿Qué estrategia usas para la expiración por TTL: comprobación perezosa (lazy on get) o barrido proactivo con setInterval?',
    complexityPrompt: 'Demuestra matemáticamente por qué re-insertar la clave con `delete(k)` y `set(k, v)` en JavaScript Map es estrictamente O(1).',
    testingChallengePrompt: 'Diseña un test con fake timers que demuestre que un elemento no expirado se preserva y que al superar la capacidad se desaloja el más antiguo.',
    referenceSummaryDebrief: 'Map preserva orden de inserción: delete y re-set al acceder actualiza la posición al final en O(1), y el primer elemento de map.keys().next() es la víctima LRU.',
  },
  {
    id: 'monolith-god-component-refactor',
    title: 'Refactorización de Monolito React con 6 useState y useEffect',
    topic: 'Architecture & Clean Code',
    brief: 'Te entregan un componente de 250 líneas que mezcla formulario, llamadas HTTP, lógica de cálculo de descuentos, renderizado de tablas y validación. Explica paso a paso tu plan de refactorización y qué responsabilidades extraerías a qué capas.',
    requiredConcepts: ['hook', 'dominio', 'pura', 'separ', 'responsabilidad', 'subcomponent', 'puerto'],
    forbiddenPatterns: ['dejar logica de negocio en jsx', 'any', 'useeffect para derivar'],
    overengineeringSignals: ['microfrontends', '50 archivos para 20 líneas', 'clases abstractas excesivas'],
    decisionJustificationPrompt: '¿Cuál es el criterio para decidir si una función va a `domain/` (pura) o a un custom hook `hooks/`?',
    extraConstraintPrompt: 'El Product Manager exige no romper la UI actual ni alterar los IDs accesibles mientras se hace el refactoring. ¿Cómo garantizas cero regresiones?',
    complexityPrompt: '¿Cómo afecta separar subcomponentes memoizados a la cantidad de re-renderizados cuando el usuario teclea en el formulario?',
    testingChallengePrompt: '¿Qué nivel de pruebas priorizas durante el refactor: tests de unidad de la lógica de dominio o tests de integración del componente global?',
    referenceSummaryDebrief: 'Extraer cálculos a funciones puras en domain/, la orquestación asíncrona a un custom hook, y la vista a 3-4 subcomponentes pequeños < 100 líneas.',
  },
];

export interface InterviewSession {
  id: string;
  persona: InterviewerPersona;
  scenario: InterviewScenario;
  stage: InterviewStage;
  startTime: number;
  endTime?: number;
  transcript: InterviewTurnMessage[];
  overallVerdict?: EvaluationVerdict;
  finalScore?: number;
}

export function createInterviewSession(
  personaId: InterviewerPersonaId,
  scenarioId: string
): InterviewSession {
  const persona = INTERVIEWER_PERSONAS[personaId] || INTERVIEWER_PERSONAS['friendly-mid'];
  const scenario =
    CONTROLLED_INTERVIEW_SCENARIOS.find((s) => s.id === scenarioId) ||
    CONTROLLED_INTERVIEW_SCENARIOS[0]!;

  const initialMessage: InterviewTurnMessage = {
    id: `msg-${Date.now()}-0`,
    sender: 'interviewer',
    stage: 'initial-problem',
    timestamp: Date.now(),
    text: `¡Hola! Soy ${persona.name}, ${persona.role}. Hoy abordaremos el reto: "${scenario.title}".\n\n${scenario.brief}\n\nPor favor, describe tu enfoque arquitectónico, las estructuras de datos que usarías y propón una solución en código.`,
    codeSnippet: scenario.initialCode,
  };

  return {
    id: `session-${Date.now()}`,
    persona,
    scenario,
    stage: 'initial-problem',
    startTime: Date.now(),
    transcript: [initialMessage],
  };
}

export function evaluateCandidateTurn(
  session: InterviewSession,
  candidateText: string,
  candidateCode?: string
): { session: InterviewSession; evaluation: EvaluationResult; nextInterviewerMessage: InterviewTurnMessage } {
  const fullText = `${candidateText} ${candidateCode || ''}`.toLowerCase();
  const { scenario, persona, stage } = session;

  let matchedConcepts = 0;
  for (const c of scenario.requiredConcepts) {
    if (fullText.includes(c.toLowerCase())) matchedConcepts++;
  }
  const conceptRatio = matchedConcepts / Math.max(1, scenario.requiredConcepts.length);

  let hasForbidden = false;
  for (const f of scenario.forbiddenPatterns) {
    if (fullText.includes(f.toLowerCase())) hasForbidden = true;
  }

  let hasOverengineering = false;
  for (const o of scenario.overengineeringSignals) {
    if (fullText.includes(o.toLowerCase())) hasOverengineering = true;
  }

  // Classification algorithm
  let verdict: EvaluationVerdict = 'incorrect';
  let score = 30;

  if (hasOverengineering && conceptRatio >= 0.5) {
    verdict = 'overengineered';
    score = Math.max(50, 75 - persona.strictness * 3);
  } else if (conceptRatio >= 0.7 && !hasForbidden) {
    verdict = 'correct';
    score = Math.min(100, Math.round(80 + conceptRatio * 20 - persona.strictness * 2));
  } else if (conceptRatio >= 0.35 || (conceptRatio >= 0.25 && !hasForbidden)) {
    verdict = 'partial';
    score = Math.round(50 + conceptRatio * 25 - persona.strictness * 3);
  } else {
    verdict = 'incorrect';
    score = Math.max(10, Math.round(35 - persona.strictness * 4));
  }

  const missingPoints = scenario.requiredConcepts
    .filter((c) => !fullText.includes(c.toLowerCase()))
    .slice(0, 3);
  const strengths = scenario.requiredConcepts
    .filter((c) => fullText.includes(c.toLowerCase()))
    .slice(0, 3);

  let feedback = '';
  let nextStage: InterviewStage = 'justification';
  let nextPrompt = '';

  if (stage === 'initial-problem') {
    nextStage = 'justification';
    nextPrompt = scenario.decisionJustificationPrompt;
    if (verdict === 'correct') {
      feedback = persona.id === 'strict-senior'
        ? 'Propuesta sólida. Cubres los invariantes de concurrencia y limpieza requeridos.'
        : '¡Muy bien planteado! La base es clara y ataca los problemas reales.';
    } else if (verdict === 'partial') {
      feedback = 'El planteamiento va en la dirección correcta, pero te faltan aspectos críticos como cancelación o control exhaustivo de errores.';
    } else if (verdict === 'overengineered') {
      feedback = 'La solución funciona pero añade demasiada complejidad accidental y capas superfluas para la escala solicitada.';
    } else {
      feedback = 'Detecto fallos importantes en la gestión de estado o asincronía. Revisa las carreras de peticiones y la mutabilidad.';
    }
  } else if (stage === 'justification') {
    nextStage = 'extra-constraint';
    nextPrompt = scenario.extraConstraintPrompt;
    feedback = 'Buena justificación técnica. Veamos cómo reacciona tu diseño ante un cambio de requisitos imprevisto.';
  } else if (stage === 'extra-constraint') {
    nextStage = 'complexity-analysis';
    nextPrompt = scenario.complexityPrompt;
    feedback = 'Bien adaptado al cambio. Ahora analicemos la eficiencia.';
  } else if (stage === 'complexity-analysis') {
    nextStage = 'testing-challenge';
    nextPrompt = scenario.testingChallengePrompt;
    feedback = 'Análisis de complejidad registrado. Pasemos a la validación mediante pruebas.';
  } else {
    nextStage = 'completed';
    nextPrompt = `Hemos finalizado la entrevista técnica. En breve podrás revisar el acta completa con la puntuación y el informe de evaluación sin spoilers.`;
    feedback = 'Entrevista concluida con éxito.';
  }

  const verdictLabel =
    verdict === 'correct'
      ? 'Respuesta Correcta'
      : verdict === 'partial'
        ? 'Respuesta Parcialmente Correcta'
        : verdict === 'overengineered'
          ? 'Técnicamente Válida pero Innecesariamente Compleja'
          : 'Respuesta Incorrecta';

  const evaluation: EvaluationResult = {
    verdict,
    verdictLabel,
    score,
    feedback,
    missingPoints,
    strengths,
    suggestedFollowUp: nextPrompt,
  };

  const candidateMessage: InterviewTurnMessage = {
    id: `msg-${Date.now()}-c`,
    sender: 'candidate',
    stage,
    timestamp: Date.now(),
    text: candidateText,
    codeSnippet: candidateCode,
    evaluation,
  };

  const interviewerResponse: InterviewTurnMessage = {
    id: `msg-${Date.now()}-i`,
    sender: 'interviewer',
    stage: nextStage,
    timestamp: Date.now() + 100,
    text: `${feedback}\n\n${nextPrompt}`,
  };

  const updatedSession: InterviewSession = {
    ...session,
    stage: nextStage,
    endTime: nextStage === 'completed' ? Date.now() : undefined,
    transcript: [...session.transcript, candidateMessage, interviewerResponse],
    overallVerdict: verdict,
    finalScore: score,
  };

  return { session: updatedSession, evaluation, nextInterviewerMessage: interviewerResponse };
}

export type MockInterviewTrackId =
  | 'frontend'
  | 'react'
  | 'js-ts'
  | 'state-management'
  | 'backend'
  | 'system-design'
  | 'software-architecture'
  | 'mixed-senior';

export interface MockInterviewQuestionSpec {
  id: string;
  title: string;
  category: string;
  prompt: string;
  requiresCode: boolean;
  expectedSignals: string[];
  rubricDimensions: Array<{ name: string; weight: number; signals: string[] }>;
}

export interface MockInterviewTrackSpec {
  id: MockInterviewTrackId;
  label: string;
  description: string;
  questions: MockInterviewQuestionSpec[];
}

export const MOCK_INTERVIEW_TRACKS: MockInterviewTrackSpec[] = [
  {
    id: 'frontend',
    label: 'Frontend Engineer',
    description: 'DOM, rendering, accesibilidad, rendimiento web y separación UI/dominio.',
    questions: [
      {
        id: 'fe-1',
        title: 'Optimización de Tabla con 5.000 Filas y Filtros en Vivo',
        category: 'Frontend Performance',
        prompt: 'Una tabla de auditoría laggea al teclear en el buscador y cada fila re-renderiza aunque no cambie. Diagnostica causas y propón arquitectura + código de solución.',
        requiresCode: true,
        expectedSignals: ['virtual', 'debounce', 'colocation', 'memo', 'derived'],
        rubricDimensions: [
          { name: 'Diagnóstico de Render', weight: 35, signals: ['render', 'colocation', 'derived'] },
          { name: 'Solución Escala UI', weight: 35, signals: ['virtual', 'debounce', 'pagin'] },
          { name: 'Accesibilidad y Edge Cases', weight: 30, signals: ['teclado', 'aria', 'vacio'] },
        ],
      },
      {
        id: 'fe-2',
        title: 'Arquitectura de Formularios Complejos y Accesibilidad',
        category: 'UI Architecture & A11y',
        prompt: 'Diseña validación accesible, anuncios para lectores de pantalla y prevención de envíos duplicados en un checkout multi-paso.',
        requiresCode: false,
        expectedSignals: ['aria', 'focus', 'submitting', 'error', 'teclado'],
        rubricDimensions: [
          { name: 'Accesibilidad WCAG', weight: 40, signals: ['aria', 'focus', 'teclado'] },
          { name: 'Máquina de Estados UI', weight: 35, signals: ['submitting', 'error', 'valid'] },
          { name: 'Trade-offs', weight: 25, signals: ['trade', 'complejidad'] },
        ],
      },
    ],
  },
  {
    id: 'react',
    label: 'React Specialist',
    description: 'Reconciliación, hooks concurrentes, closures, Error Boundaries y custom hooks.',
    questions: [
      {
        id: 're-1',
        title: 'Custom Hook `useAbortableFetch` sin Race Conditions',
        category: 'React Hooks & Async',
        prompt: 'Implementa y defiende un hook que gestione cancelación con AbortController, estados discriminados y limpieza al desmontar.',
        requiresCode: true,
        expectedSignals: ['abortcontroller', 'cleanup', 'signal', 'status', 'error'],
        rubricDimensions: [
          { name: 'Cancelación y Cleanup', weight: 40, signals: ['abort', 'cleanup', 'signal'] },
          { name: 'Estados Discriminados', weight: 35, signals: ['idle', 'loading', 'error'] },
          { name: 'Testing y Explicación', weight: 25, signals: ['test', 'porque'] },
        ],
      },
      {
        id: 're-2',
        title: 'Eliminar Cascada de useEffect y Estado Derivado',
        category: 'React Render Model',
        prompt: 'Te entregan un componente con 4 useEffect sincronizando props y totales. Explica paso a paso cómo eliminas los efectos innecesarios.',
        requiresCode: false,
        expectedSignals: ['deriv', 'render', 'key', 'puro'],
        rubricDimensions: [
          { name: 'Modelo de Render Puro', weight: 50, signals: ['deriv', 'render', 'useeffect'] },
          { name: 'Identidad y Keys', weight: 50, signals: ['key', 'inmutab'] },
        ],
      },
    ],
  },
  {
    id: 'js-ts',
    label: 'JavaScript / TypeScript',
    description: 'Event Loop, closures, prototipos, narrowing, generics y validación runtime.',
    questions: [
      {
        id: 'jt-1',
        title: 'Event Loop, Microtasks y Type Guards en Fronteras',
        category: 'JS Runtime & TS Strict',
        prompt: 'Explica por qué `as MyType` es peligroso en JSON.parse/fetch e implementa un type guard seguro con narrowing sobre `unknown`.',
        requiresCode: true,
        expectedSignals: ['unknown', 'runtime', 'guard', 'microtask', 'narrow'],
        rubricDimensions: [
          { name: 'Type Safety Runtime', weight: 45, signals: ['unknown', 'guard', 'runtime'] },
          { name: 'Event Loop & Closures', weight: 30, signals: ['microtask', 'closure'] },
          { name: 'Generics sin any', weight: 25, signals: ['generic', 'inmutab'] },
        ],
      },
    ],
  },
  {
    id: 'state-management',
    label: 'State Management',
    description: 'Ownership, server vs client cache, URL state, normalización y optimistic rollback.',
    questions: [
      {
        id: 'sm-1',
        title: 'Diseño Completo: Tablero Colaborativo + Optimistic Rollback + URL Sync',
        category: 'State Architecture',
        prompt: 'Clasifica cada dato (local, compartido, URL, server cache), diseña estructura normalizada byId y explica cómo manejas fallos concurrentes sin romper cambios vecinos.',
        requiresCode: true,
        expectedSignals: ['byid', 'url', 'server', 'optimist', 'rollback'],
        rubricDimensions: [
          { name: 'Clasificación y Ownership', weight: 35, signals: ['local', 'url', 'server'] },
          { name: 'Normalización y Derivación', weight: 35, signals: ['byid', 'deriv', 'selector'] },
          { name: 'Rollback y Race Control', weight: 30, signals: ['rollback', 'concurr', 'error'] },
        ],
      },
    ],
  },
  {
    id: 'backend',
    label: 'Backend Engineer',
    description: 'Contratos API, idempotencia, índices SQL, transacciones, rate limit y AuthZ.',
    questions: [
      {
        id: 'be-1',
        title: 'Endpoint de Pagos/Envíos con Idempotency-Key e Índices',
        category: 'Backend & Databases',
        prompt: 'Diseña endpoint HTTP, tabla relacional e índices, protección AuthZ por propietario y manejo de reintentos de clientes móviles.',
        requiresCode: true,
        expectedSignals: ['idempoten', 'indice', 'transaccion', 'autoriz', 'rate'],
        rubricDimensions: [
          { name: 'Idempotencia y Transacciones', weight: 40, signals: ['idempoten', 'transac', 'atomic'] },
          { name: 'Índices y Cursor Pagination', weight: 30, signals: ['indice', 'cursor'] },
          { name: 'Seguridad y Validación', weight: 30, signals: ['autoriz', 'valid', 'rate'] },
        ],
      },
    ],
  },
  {
    id: 'system-design',
    label: 'System Design',
    description: 'Supuestos cuantitativos, FR/NFR, colas, caching, fallos y escalabilidad.',
    questions: [
      {
        id: 'sd-1',
        title: 'Sistema de Ejecución de Evaluaciones Técnicas a Escala',
        category: 'System Design',
        prompt: 'Diseña supuestos, FR/NFR, ingesta, cola de workers, almacenamiento de resultados, prevención de bucles infinitos y fallos.',
        requiresCode: false,
        expectedSignals: ['supuesto', 'nfr', 'cola', 'worker', 'timeout'],
        rubricDimensions: [
          { name: 'Supuestos y FR/NFR', weight: 25, signals: ['supuesto', 'fr', 'nfr'] },
          { name: 'Topología y Colas', weight: 40, signals: ['cola', 'worker', 'cache'] },
          { name: 'Fallos y Trade-offs', weight: 35, signals: ['timeout', 'reintento', 'trade'] },
        ],
      },
    ],
  },
  {
    id: 'software-architecture',
    label: 'Software Architecture',
    description: 'Clean/Hexagonal, DDD, Monolito Modular vs Microservicios, ADRs y evolución.',
    questions: [
      {
        id: 'sa-1',
        title: 'Desacoplamiento de Monolito y Estrategia ADR',
        category: 'Software Architecture',
        prompt: 'Define fronteras con Ports & Adapters, propiedad de datos, justifica por qué evitar microservicios prematuros y redacta un ADR.',
        requiresCode: false,
        expectedSignals: ['puerto', 'adaptador', 'monolito', 'adr', 'trade'],
        rubricDimensions: [
          { name: 'Fronteras y DIP', weight: 40, signals: ['puerto', 'adaptador', 'dominio'] },
          { name: 'Monolito Modular vs Microservicios', weight: 35, signals: ['monolito', 'trade'] },
          { name: 'ADRs y Evolución', weight: 25, signals: ['adr', 'contrato'] },
        ],
      },
    ],
  },
  {
    id: 'mixed-senior',
    label: 'Mixed Senior Interview',
    description: 'Ronda completa combinando Coding, React/State, System Design, Arquitectura y Code Review.',
    questions: [
      {
        id: 'mx-1',
        title: 'Ronda 1 · Algoritmo Puro / Concurrencia TypeScript',
        category: 'Coding & Algorithms',
        prompt: 'Implementa una caché o limitador de tasa con invariantes claros, sin mutar entradas y explicando complejidad Big O.',
        requiresCode: true,
        expectedSignals: ['map', 'o(1)', 'o(n)', 'inmutab', 'edge'],
        rubricDimensions: [
          { name: 'Algoritmo y Complejidad', weight: 50, signals: ['map', 'o(', 'inmutab'] },
          { name: 'Casos Borde y Tests', weight: 50, signals: ['vacio', 'test', 'limite'] },
        ],
      },
      {
        id: 'mx-2',
        title: 'Ronda 2 · Arquitectura End-to-End (Frontend State + Backend/DB)',
        category: 'System Design & State',
        prompt: 'Diseña estado cliente/servidor, fronteras arquitectónicas, fallos ante caídas y revisión de seguridad para una plataforma de evaluación real.',
        requiresCode: false,
        expectedSignals: ['estado', 'puerto', 'indice', 'autoriz', 'trade'],
        rubricDimensions: [
          { name: 'Estado Cliente/Servidor', weight: 35, signals: ['estado', 'cache', 'rollback'] },
          { name: 'Arquitectura y BD', weight: 35, signals: ['indice', 'cola', 'frontera'] },
          { name: 'Seguridad y Trade-offs', weight: 30, signals: ['autoriz', 'trade', 'fallo'] },
        ],
      },
    ],
  },
];

export function evaluateMockInterviewAttempt(
  track: MockInterviewTrackSpec,
  persona: InterviewerPersona,
  answers: Record<string, { text: string; code: string }>
): {
  overallScore: number;
  dimensions: Record<string, number>;
  strengths: string[];
  gaps: string[];
  answersSummary: Array<{ questionId: string; title: string; score: number; answerText: string; hasCode: boolean }>;
} {
  const dimensionsAccum: Record<string, number[]> = {};
  const answersSummary: Array<{ questionId: string; title: string; score: number; answerText: string; hasCode: boolean }> = [];
  const strengths: string[] = [];
  const gaps: string[] = [];

  for (const q of track.questions) {
    const ans = answers[q.id] || { text: '', code: '' };
    const full = `${ans.text} ${ans.code}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const wordCount = ans.text.trim() ? ans.text.trim().split(/\s+/).length : 0;
    const hasCode = ans.code.trim().length >= 20;

    let qScoreAcc = 0;
    let totalWeight = 0;
    for (const dim of q.rubricDimensions) {
      totalWeight += dim.weight;
      const hits = dim.signals.filter((s) => full.includes(s)).length;
      const ratio = dim.signals.length > 0 ? hits / dim.signals.length : 1;
      let dScore = Math.round(ratio * 70) + Math.min(20, Math.round((wordCount / 35) * 20));
      if (q.requiresCode && hasCode) dScore += 10;
      if (wordCount === 0 && !hasCode) dScore = 0;
      dScore = Math.max(0, Math.min(100, dScore - Math.max(0, persona.strictness - 3) * 3));
      qScoreAcc += dScore * dim.weight;
      dimensionsAccum[dim.name] = [...(dimensionsAccum[dim.name] || []), dScore];
      if (dScore >= 70) strengths.push(`${dim.name}: cobertura sólida en "${q.title}"`);
      else gaps.push(`${dim.name}: profundiza en ${dim.signals.join(', ')} (${q.title})`);
    }
    const qScore = totalWeight > 0 ? Math.round(qScoreAcc / totalWeight) : 0;
    answersSummary.push({
      questionId: q.id,
      title: q.title,
      score: qScore,
      answerText: ans.text,
      hasCode,
    });
  }

  const dimensions: Record<string, number> = {};
  for (const [k, list] of Object.entries(dimensionsAccum)) {
    dimensions[k] = Math.round(list.reduce((a, b) => a + b, 0) / Math.max(1, list.length));
  }
  const overallScore =
    answersSummary.length > 0
      ? Math.round(answersSummary.reduce((a, x) => a + x.score, 0) / answersSummary.length)
      : 0;

  return {
    overallScore,
    dimensions,
    strengths: Array.from(new Set(strengths)).slice(0, 5),
    gaps: Array.from(new Set(gaps)).slice(0, 5),
    answersSummary,
  };
}

