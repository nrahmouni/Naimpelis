export interface ArchitectureLearningModule {
  id: string;
  number: number;
  title: string;
  summary: string;
  keyPrinciples: string[];
  tradeOffs: string;
  whenToAvoid: string;
}

export interface ArchitecturePromptScenario {
  id: string;
  number: number;
  title: string;
  category: string;
  brief: string;
  guidingPrompts: string[];
  expectedSignals: {
    domainKeywords: string[];
    nfrKeywords: string[];
    failureKeywords: string[];
  };
}

export const ARCHITECTURE_18_MODULES: ArchitectureLearningModule[] = [
  { id: 'am-01', number: 1, title: 'Architecture Fundamentals', summary: 'Decisiones estructurales difíciles de cambiar que determinan acoplamiento, mantenibilidad y fiabilidad.', keyPrinciples: ['Separar dominio volátil de detalles técnicos', 'Disminuir el radio de impacto ante cambios'], tradeOffs: 'Más estructura inicial a cambio de sostenibilidad a medio plazo.', whenToAvoid: 'Prototipos descartables de 1 día.' },
  { id: 'am-02', number: 2, title: 'Layered Architecture', summary: 'Presentación -> Aplicación -> Dominio -> Infraestructura en capas horizontales.', keyPrinciples: ['Flujo descendente claro', 'Fácil onboarding para equipos'], tradeOffs: 'Riesgo de capas anémicas tipo "pasamanos" al ORM.', whenToAvoid: 'Cuando hay múltiples adaptadores externos simétricos (usa Hexagonal).' },
  { id: 'am-03', number: 3, title: 'Clean Architecture', summary: 'Regla de dependencia hacia el centro: entidades y casos de uso no importan frameworks ni bases de datos.', keyPrinciples: ['Casos de uso independientes de Express/React/SQL', 'Mappers en fronteras'], tradeOffs: 'Mayor boilerplate en DTOs a cambio de testabilidad extrema.', whenToAvoid: 'CRUD triviales donde la indirección no aporta valor.' },
  { id: 'am-04', number: 4, title: 'Hexagonal Architecture (Ports & Adapters)', summary: 'El núcleo expone puertos (interfaces) consumidos por adaptadores primarios (HTTP/CLI) y secundarios (BD/colas).', keyPrinciples: ['Adaptadores intercambiables', 'Tests rápidos con repositorios en memoria'], tradeOffs: 'Exige disciplina para no filtrar tipos del ORM al dominio.', whenToAvoid: 'Scripts simples sin reglas de dominio.' },
  { id: 'am-05', number: 5, title: 'Domain-Driven Design (DDD)', summary: 'Bounded contexts, agregados que protegen invariantes y lenguaje ubicuo compartido con negocio.', keyPrinciples: ['Cada agregado es unidad de consistencia transaccional', 'Value Objects inmutables'], tradeOffs: 'Curva de aprendizaje alta si el equipo no domina el negocio.', whenToAvoid: 'Dominios puramente administrativos sin invariantes complejos.' },
  { id: 'am-06', number: 6, title: 'Modular Monolith', summary: 'Un único artefacto desplegable dividido en módulos estrictamente aislados con contratos explícitos.', keyPrinciples: ['Llamadas en memoria entre módulos vía interfaces públicas', 'Propiedad de tablas por módulo'], tradeOffs: 'Despliegue único, evita latencia de red pero exige gobernanza de límites.', whenToAvoid: 'Cuando sub-sistemas requieren escalado/runtime completamente incompatibles.' },
  { id: 'am-07', number: 7, title: 'Microservices & Trade-offs', summary: 'Servicios independientes con despliegue, ciclo y base de datos propios.', keyPrinciples: ['Autonomía organizacional y aislamiento de fallos', 'Contratos versionados'], tradeOffs: 'Consistencia eventual, latencia de red, trazabilidad distribuida y complejidad operativa.', whenToAvoid: 'Equipos pequeños (<15 devs) o fronteras de dominio aún inestables.' },
  { id: 'am-08', number: 8, title: 'Event-Driven Architecture', summary: 'Productores publican eventos inmutables; consumidores reaccionan asincrónicamente.', keyPrinciples: ['Desacoplamiento temporal', 'Idempotencia y Dead-Letter Queues'], tradeOffs: 'Depuración distribuida y entrega al-menos-una-vez.', whenToAvoid: 'Operaciones que requieren confirmación síncrona inmediata.' },
  { id: 'am-09', number: 9, title: 'API & Contract Design', summary: 'REST/RPC bien versionados, validación estricta en bordes, códigos HTTP precisos e idempotencia.', keyPrinciples: ['Esquemas explícitos (Zod/OpenAPI)', 'Cursor pagination y rate limiting'], tradeOffs: 'Compatibilidad hacia atrás requiere disciplina en deprecaciones.', whenToAvoid: 'No rompas contratos cambiando campos silenciosamente.' },
  { id: 'am-10', number: 10, title: 'Database Architecture', summary: 'Normalización 3NF, índices compuestos, transacciones ACID y prevención de N+1.', keyPrinciples: ['Diseña índices según queries reales', 'Particiona o cachea solo tras medir'], tradeOffs: 'Más índices aceleran lecturas pero frenan escrituras.', whenToAvoid: 'Desnormalización prematura antes de detectar cuello real.' },
  { id: 'am-11', number: 11, title: 'Distributed Systems Concepts', summary: 'CAP, consistencia eventual, relojes no sincronizados, retries con jitter e idempotencia.', keyPrinciples: ['La red falla siempre', 'Diseña contra entregas duplicadas y orden alterado'], tradeOffs: 'Consistencia fuerte cuesta latencia/disponibilidad bajo partición.', whenToAvoid: 'Asumir transacciones distribuidas 2PC en alta escala.' },
  { id: 'am-12', number: 12, title: 'Scalability & Reliability', summary: 'Escalado horizontal stateless, límites de recursos, timeouts, bulkheads y graceful degradation.', keyPrinciples: ['Sin timeout no hay resiliencia', 'Circuit breakers protegen dependencias saturadas'], tradeOffs: 'Cachés y réplicas añaden ventanas de datos ligeramente obsoletos.', whenToAvoid: 'Añadir réplicas antes de corregir queries sin índice.' },
  { id: 'am-13', number: 13, title: 'Caching, Queues & Async Processing', summary: 'Cache-aside/write-through para lecturas intensivas y colas con workers para tareas lentas.', keyPrinciples: ['TTL + invalidación determinista', 'Colas con backoff + DLQ'], tradeOffs: 'Cache stampede e invalidación son fuentes clásicas de bugs.', whenToAvoid: 'Cachear datos altamente mutables sin clave versionada.' },
  { id: 'am-14', number: 14, title: 'Observability & Diagnostics', summary: 'Logs estructurados con correlation-id, métricas RED (Rate/Errors/Duration) y trazas.', keyPrinciples: ['Medir p95/p99, no solo promedios', 'Nunca loggear secretos o PII cruda'], tradeOffs: 'Exceso de cardinalidad dispara costes de telemetría.', whenToAvoid: 'Logs sin contexto o consola no estructurada en producción.' },
  { id: 'am-15', number: 15, title: 'Security Boundaries', summary: 'AuthN/AuthZ en servidor, mínimo privilegio, sanitización, aislamiento de sandboxes y protección SSRF/XSS.', keyPrinciples: ['Zero trust hacia el payload cliente', 'Rate limits por usuario e IP'], tradeOffs: 'Controles estrictos deben diseñarse sin degradar UX válida.', whenToAvoid: 'Ocultar endpoints o botones en cliente como única defensa.' },
  { id: 'am-16', number: 16, title: 'ADRs & Decision Documentation', summary: 'Registrar Contexto, Decisión, Alternativas consideradas y Consecuencias asumidas.', keyPrinciples: ['Inmutables una vez aceptados (si cambia, nuevo ADR)', 'Explicar por qué NO se eligió la otra opción'], tradeOffs: 'Requiere 15 minutos de escritura que ahorran meses de confusión.', whenToAvoid: 'Micro-decisiones triviales reversibles en 5 minutos.' },
  { id: 'am-17', number: 17, title: 'C4 Modeling & Diagramming', summary: 'Context -> Containers -> Components -> Code para comunicar sin ambigüedad.', keyPrinciples: ['Etiqueta protocolos (HTTPS, SQL, Queue)', 'Muestra direcciones claras de dependencia'], tradeOffs: 'Diagramas demasiado detallados caducan rápido.', whenToAvoid: 'Cajas sin responsabilidad ni contratos.' },
  { id: 'am-18', number: 18, title: 'Evolutionary Design & Technical Debt', summary: 'Fitness functions, feature flags, strangler fig pattern y pago planificado de deuda técnica.', keyPrinciples: ['Aísla deuda detrás de interfaces', 'Migra incrementando seguridad con tests de contrato'], tradeOffs: 'Reescribir desde cero (Big Bang) suele duplicar bugs y retrasar entregas.', whenToAvoid: 'Big-bang rewrites sin paridad verificada.' },
];

export const ARCHITECTURE_10_PROMPTS: ArchitecturePromptScenario[] = [
  {
    id: 'arch-01-tasks',
    number: 1,
    title: '1. Plataforma Multi-Equipo de Gestión de Tareas y Tableros',
    category: 'System Design · Full-Stack SaaS',
    brief: 'Diseña una plataforma tipo Linear/Trello para 50.000 usuarios activos diarios con workspaces, permisos por rol, historial de cambios y actualizaciones fluidas.',
    guidingPrompts: ['Define supuestos de DAU/QPS y NFRs de latencia.', 'Modela Workspaces -> Boards -> Tasks e índices SQL.', 'Explica cómo resuelves edición concurrente y permisos en servidor.'],
    expectedSignals: {
      domainKeywords: ['workspace', 'tablero', 'tarea', 'permiso', 'indice'],
      nfrKeywords: ['latencia', 'disponibilidad', 'concurrencia'],
      failureKeywords: ['conflicto', 'timeout', 'cache', 'rollback'],
    },
  },
  {
    id: 'arch-02-notifications',
    number: 2,
    title: '2. Sistema de Notificaciones Multi-Canal (In-App + Email + Push)',
    category: 'Event-Driven & Reliability',
    brief: 'Diseña un servicio que procesa 2.000 eventos/seg y entrega notificaciones respetando preferencias de usuario, deduplicación, reintentos y orden.',
    guidingPrompts: ['Separa ingesta rápida de entrega asíncrona por canal.', 'Incluye Outbox/Cola, deduplicación idempotente y Dead-Letter Queue.'],
    expectedSignals: {
      domainKeywords: ['evento', 'cola', 'canal', 'preferencia', 'email'],
      nfrKeywords: ['throughput', 'latencia', 'entrega'],
      failureKeywords: ['reintento', 'dlq', 'idempoten', 'backoff'],
    },
  },
  {
    id: 'arch-03-judge',
    number: 3,
    title: '3. Servicio de Envío y Evaluación Segura de Código en Sandbox',
    category: 'Security & Isolation + Async Pipeline',
    brief: 'Diseña el backend + cliente para evaluar código TypeScript/React de candidatos evitando ataques de bucle infinito, acceso a red/sistema y picos en exámenes simultáneos.',
    guidingPrompts: ['Explica aislamiento (Worker/iframe/contenedores efímeros sin red).', 'Modela Submission, EvaluationResult, rate limits y watchdog de tiempo.'],
    expectedSignals: {
      domainKeywords: ['sandbox', 'worker', 'envio', 'evalua', 'cola'],
      nfrKeywords: ['aislamiento', 'seguridad', 'timeout'],
      failureKeywords: ['bucle', 'watchdog', 'rate', 'limite'],
    },
  },
  {
    id: 'arch-04-progress-sync',
    number: 4,
    title: '4. Tracker de Progreso Multi-Dispositivo (Offline-First + Cloud Sync)',
    category: 'Client-Server Sync & Consistency',
    brief: 'Miles de alumnos estudian en móvil offline y ordenador a la vez. Diseña la sincronización para no perder intentos aprobados ni mostrar "Guardado" falso.',
    guidingPrompts: ['Modela revisiones, timestamps y merge determinista (CRDT/LWW + max logros).', 'Detalla estados explícitos de guardado y manejo de conflictos entre pestañas.'],
    expectedSignals: {
      domainKeywords: ['sync', 'offline', 'merge', 'progreso', 'version'],
      nfrKeywords: ['consistencia', 'disponibilidad', 'offline'],
      failureKeywords: ['conflicto', 'cola', 'reintento', 'perdida'],
    },
  },
  {
    id: 'arch-05-rate-limited-api',
    number: 5,
    title: '5. API Pública con Rate Limiting, Claves de Acceso y Paginación Segura',
    category: 'API Gateway & Backend Protection',
    brief: 'Diseña una API pública consumida por integraciones externas donde un cliente mal configurado puede enviar 5.000 req/s.',
    guidingPrompts: ['Define estrategia Token Bucket / Sliding Window distribuido y headers 429 Retry-After.', 'Especifica paginación por cursor, validación en borde y trazabilidad.'],
    expectedSignals: {
      domainKeywords: ['api', 'rate', 'token', 'cursor', 'gateway'],
      nfrKeywords: ['latencia', 'proteccion', 'throughput'],
      failureKeywords: ['429', 'caida', 'redis', 'degrad'],
    },
  },
  {
    id: 'arch-06-decouple-monolith',
    number: 6,
    title: '6. Desacoplar Componente/Servicio Monolítico (Strangler + Hexagonal)',
    category: 'Refactoring & Clean Architecture',
    brief: 'Un módulo de facturación mezcla rutas HTTP, reglas fiscales complejas, PDFs y SQL directo en un único controlador de 900 líneas sin tests.',
    guidingPrompts: ['Aplica Ports & Adapters para aislar reglas fiscales puras.', 'Define tests de caracterización y migración por fases sin downtime.'],
    expectedSignals: {
      domainKeywords: ['puerto', 'adaptador', 'dominio', 'caso', 'capa'],
      nfrKeywords: ['testabilidad', 'mantenibilidad'],
      failureKeywords: ['regresion', 'rollback', 'flag', 'error'],
    },
  },
  {
    id: 'arch-07-monolith-vs-micro',
    number: 7,
    title: '7. Decisión Estratégica: Monolito Modular vs Microservicios para Startup',
    category: 'Architectural Trade-offs & ADRs',
    brief: 'Un equipo de 6 ingenieros quiere migrar ya a 10 microservicios porque "es más escalable". Evalúa el escenario y redacta un ADR defendiendo la topología óptima.',
    guidingPrompts: ['Analiza coste cognitivo, consistencia distribuida y fronteras organizacionales.', 'Propón Monolito Modular con bounded contexts listos para extraer solo el módulo cuello de botella si surge.'],
    expectedSignals: {
      domainKeywords: ['monolito', 'modular', 'modulo', 'contrato', 'equipo'],
      nfrKeywords: ['coste', 'latencia', 'complejidad'],
      failureKeywords: ['red', 'consistencia', 'observabilidad', 'sobreingenieria'],
    },
  },
  {
    id: 'arch-08-slow-endpoint',
    number: 8,
    title: '8. Diagnóstico y Rediseño de Endpoint Lento bajo Tráfico Alto (p95 = 4.2s)',
    category: 'Performance & Database Optimization',
    brief: 'Un endpoint `GET /api/analytics` tarda 4.2 segundos por N+1 queries, falta de índices, cálculos pesados síncronos y re-renders cliente al recibir 8 MB de JSON.',
    guidingPrompts: ['Ataca cada cuello de botella: índice compuesto + query agregada SQL + cache TTL + payload reducido.', 'Mide p50/p95/p99 antes y después.'],
    expectedSignals: {
      domainKeywords: ['indice', 'n+1', 'cache', 'pagin', 'query'],
      nfrKeywords: ['p95', 'latencia', 'memoria'],
      failureKeywords: ['stampede', 'timeout', 'invalidacion', 'stale'],
    },
  },
  {
    id: 'arch-09-background-jobs',
    number: 9,
    title: '9. Procesamiento Fiable en Segundo Plano (Exportaciones e Informes PDF)',
    category: 'Async Jobs, Outbox & Idempotency',
    brief: 'Generar informes tarda 25 segundos y antes bloqueaba peticiones HTTP causando timeouts 504. Diseña la arquitectura de jobs fiables.',
    guidingPrompts: ['POST crea job en estado `queued` (202 Accepted), worker consume cola, actualiza estado y expone polling/SSE seguro.', 'Garantiza idempotencia si el worker muere a mitad de ejecución.'],
    expectedSignals: {
      domainKeywords: ['cola', 'worker', 'job', '202', 'estado'],
      nfrKeywords: ['fiabilidad', 'latencia', 'concurrencia'],
      failureKeywords: ['timeout', 'reintento', 'dlq', 'idempoten'],
    },
  },
  {
    id: 'arch-10-evolution',
    number: 10,
    title: '10. Evolución Arquitectónica Sin Romper Clientes Antiguos (Versionado)',
    category: 'Evolutionary Architecture & Contracts',
    brief: 'Necesitas cambiar el esquema de evaluaciones y permisos mientras aplicaciones móviles antiguas siguen operando 6 meses sin actualizar.',
    guidingPrompts: ['Aplica patrón Expand-and-Contract en BD y versionado compatible en contratos API.', 'Usa feature flags, pruebas de contrato y plan de deprecación medido.'],
    expectedSignals: {
      domainKeywords: ['contrato', 'version', 'compatib', 'esquema', 'migr'],
      nfrKeywords: ['disponibilidad', 'compatibilidad'],
      failureKeywords: ['rollback', 'downtime', 'roto', 'deprec'],
    },
  },
];
