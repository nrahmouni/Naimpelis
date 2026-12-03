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
