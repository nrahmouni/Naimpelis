# EXERCISE_COVERAGE_MATRIX.md — Cobertura Completa de Retos (1–30), Ejercicios ZIP y Variantes

## 1. Matriz de los 30 Retos Completos (`CHALLENGES_CATALOG`)

| # | ID | Título | Origen / Requisito | Nivel | Modo | Archivo Fuente |
|---|---|---|---|---|---|---|
| 1 | `fractions-number-line` | Recta Numérica de Fracciones Equivalentes & Undo | Core Lab #1 | básico | a-mano | `challengesPart1.ts` |
| 2 | `base-ten-a11y-i18n` | Tablero Base-10 Accesible (A11y) & Decimal i18n | Core Lab #2 | básico | a-mano | `challengesPart1.ts` |
| 3 | `adaptive-algebra-evaluator` | Motor Adaptativo & Evaluador Algebraico sin eval | Core Lab #3 | medium | a-mano | `challengesPart1.ts` |
| 4 | `classroom-god-refactoring` | Refactoring Clean Architecture: God Component | Core Lab #4 | senior | refactoring | `challengesPart1.ts` |
| 5 | `race-condition-abort-controller` | Race Conditions & Stale Closures con AbortController | Core Lab #5 | senior | agente-ia | `challengesPart1.ts` |
| 6 | `command-pattern-geometry-10k` | Patrón Command Inmutable & Benchmark 10.000 Nodos | Core Lab #6 | senior | a-mano | `challengesPart2.ts` |
| 7 | `optimistic-offline-classroom-queue` | Cola Optimista Offline Idempotente | Core Lab #7 | senior | refactoring | `challengesPart2.ts` |
| 8 | `ai-pyramid-audit-bugs` | Auditoría PR Agente IA: Pirámide Numérica | Core Lab #8 | senior | agente-ia | `challengesPart2.ts` |
| 9 | `decouple-analytics-corrupt-storage` | Inversión de Dependencias Analytics & Storage Corrupto | Core Lab #9 | medium | refactoring | `challengesPart2.ts` |
| 10 | `typescript-only-challenges` | Solo Tipos: Uniones, Genéricos, Predicados & satisfies | Core Lab #10 | tipos | a-mano | `challengesPart2.ts` |
| 11 | `zip-student-filter-derived` | Filtro de Alumnos & Estado Derivado | ZIP Ej. 01 (`StudentList.tsx`) | básico | a-mano | `challengesPart3.ts` |
| 12 | `zip-huge-dashboard-refactor` | Refactoring HugeDashboard & Insignias Derivadas | ZIP Ej. 02 (`HugeDashboard.tsx`) | medium | refactoring | `challengesPart3.ts` |
| 13 | `zip-activity-cart-reducer` | Carrito de Actividades: Reducer Exhaustivo & Reglas | ZIP Ej. 03 + `guia-agentes-ia.md` | medium | a-mano | `challengesPart3.ts` |
| 14 | `zip-testable-students-api` | Capa de Datos Testeable: Puerto StudentsApi & DI | ZIP Ej. 04 (`services/api.ts`) | medium | refactoring | `challengesPart3.ts` |
| 15 | `zip-broken-counter-regression` | Depuración de Test Roto: Regla Counter >= 0 | ZIP Ej. 05 (`CounterBuggy.tsx`) | básico | a-mano | `challengesPart3.ts` |
| 16 | `typed-rest-api-layer` | API REST Tipada: DTO, Generics, Guards, unknown & Paginación | EXTENSIÓN B · RETO 16 | medium | a-mano | `challengesPart3.ts` |
| 17 | `dynamic-form-builder` | Dynamic Form Builder: Campos Discriminados, Deps & A11y | EXTENSIÓN B · RETO 17 | medium | a-mano | `challengesPart3.ts` |
| 18 | `role-permission-engine` | Role & Permission Engine (Admin/Teacher/Student/Observer) | EXTENSIÓN B · RETO 18 | medium | a-mano | `challengesPart3.ts` |
| 19 | `lru-cache-ttl` | Caché LRU O(1) con Expiración Opcional (TTL) | EXTENSIÓN B · RETO 19 | senior | a-mano | `challengesPart3.ts` |
| 20 | `advanced-search-concurrency` | Buscador Avanzado: Debounce, AbortController, Caché & Filtros | EXTENSIÓN B · RETO 20 | senior | a-mano | `challengesPart3.ts` |
| 21 | `notification-center-context` | Centro de Notificaciones: Reducer, Context, Prioridades & A11y | EXTENSIÓN B · RETO 21 | medium | a-mano | `challengesPart4.ts` |
| 22 | `infinite-scroll-cursor` | Infinite Scroll: Cursor, IntersectionObserver & Deduplicación | EXTENSIÓN B · RETO 22 | senior | a-mano | `challengesPart4.ts` |
| 23 | `memory-leak-investigation` | Memory Leak Investigation (Listeners, Timers, Subs, Fetch, Retención) | EXTENSIÓN B · RETO 23 | senior | agente-ia | `challengesPart4.ts` |
| 24 | `performance-engineering-10k` | Performance Engineering: Virtualización 10.000 Registros | EXTENSIÓN B · RETO 24 | senior | refactoring | `challengesPart4.ts` |
| 25 | `advanced-testing-suite` | Advanced Testing: Suite Completa, Spies, Timers & Negativos | EXTENSIÓN B · RETO 25 | senior | refactoring | `challengesPart4.ts` |
| 26 | `plugin-architecture-core` | Arquitectura de Plugins Extensible: Toposort & Aislamiento | EXTENSIÓN B · RETO 26 | senior | a-mano | `challengesPart4.ts` |
| 27 | `offline-first-sync-engine` | Offline-First Sync: Cola Idempotente, Conflictos & Recuperación | EXTENSIÓN B · RETO 27 | senior | a-mano | `challengesPart4.ts` |
| 28 | `frontend-security-audit` | Auditoría Seguridad Frontend (XSS, URLs, postMessage, Secrets) | EXTENSIÓN B · RETO 28 | senior | agente-ia | `challengesPart4.ts` |
| 29 | `accessibility-engineering-dialog` | Accessibility Engineering: Diálogo, Focus, Teclado & ARIA | EXTENSIÓN B · RETO 29 | medium | refactoring | `challengesPart4.ts` |
| 30 | `educational-platform-architecture` | Plataforma Educativa Modular por Funcionalidades + Arquitectura | EXTENSIÓN B · RETO 30 | senior | refactoring | `challengesPart4.ts` |

---

## 2. Cobertura del Generador Determinista de Variantes (`LOTE 8` — 370 Variantes + Quiz Autoaprendizaje)

| Categoría | Variantes Requeridas | Semilla Determinista | Estado |
|---|---:|---|---|
| TypeScript | 50 | `ts-v1..50` | `IMPLEMENTADO + VERIFICADO` |
| React Hooks | 40 | `hooks-v1..40` | `IMPLEMENTADO + VERIFICADO` |
| Debugging | 40 | `debug-v1..40` | `IMPLEMENTADO + VERIFICADO` |
| Testing | 40 | `test-v1..40` | `IMPLEMENTADO + VERIFICADO` |
| Algoritmos | 40 | `algo-v1..40` | `IMPLEMENTADO + VERIFICADO` |
| Refactoring | 40 | `refactor-v1..40` | `IMPLEMENTADO + VERIFICADO` |
| Arquitectura | 30 | `arch-v1..30` | `IMPLEMENTADO + VERIFICADO` |
| Asincronía | 30 | `async-v1..30` | `IMPLEMENTADO + VERIFICADO` |
| Code Review | 30 | `review-v1..30` | `IMPLEMENTADO + VERIFICADO` |
| Accesibilidad y Seguridad | 30 | `a11y-sec-v1..30` | `IMPLEMENTADO + VERIFICADO` |
| **TOTAL VARIANTES** | **370** | Determinista (PRNG) | **370 variantes verificadas** |
| **INTERVIEWER MODE** | 4 personas (Sofía, Carlos, Elena, Marcos) + 4 veredictos + turnos offline | `interviewerEngine.ts` | `IMPLEMENTADO + VERIFICADO` |
| **QUIZ AUTOAPRENDIZAJE** | 12+ preguntas senior con single/multi-select, racha 🔥, memoria de fallos y respuestas balanceadas | `AdaptiveAutoLearningQuizView.tsx` | `IMPLEMENTADO + VERIFICADO` |

