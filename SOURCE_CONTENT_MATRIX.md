# SOURCE_CONTENT_MATRIX.md — Inventario & Auditoría de `innovamat-interview-prep.zip`

## 1. Verificación del Archivo Adjunto
- **Ruta original (conservada intacta)**: `/innovamat-interview-prep.zip` (21,968 bytes, 35 entradas internas).
- **Extracción de referencia**: `/reference/innovamat-interview-prep/innovamat-interview-prep/` (excluida de Cloud deploy vía `.gcloudignore` y `.dockerignore` y fuera de `src/` para preservar el presupuesto `< 200 MB`).
- **Estado de inspección**: Los 35 archivos internos han sido extraídos y leídos íntegramente antes de implementar la extensión.

---

## 2. Inventario Completo de los 35 Archivos del ZIP

| # | Ruta interna dentro del ZIP | Tipo | Rol / Contenido real observado | Integración en React & TS Architecture Lab |
|---|---|---|---|---|
| 1 | `innovamat-interview-prep/README.md` | Doc | Guía de uso del repo de práctica 3h y tabla de los 5 ejercicios | Integrado en `README.md`, `LearnTabView`, `Simulacro3hView` |
| 2 | `innovamat-interview-prep/checklist-estudio.md` | Doc | Checklist senior React, TS, Arquitectura, Testing, Agentes IA y plan 5 días | Integrado en `LearnTabView` (Playbooks/Flashcards) y `ProgressSyncView` |
| 3 | `innovamat-interview-prep/guia-agentes-ia.md` | Doc | Estructura prompt (Contexto/Regla/Restricciones/Formato), ejemplo `clear` en `cartReducer.ts` y checklist anti-`any` | Integrado en `LabWorkspaceView` (`mode-helper`), Reto #13 y Fase 3 AI Review |
| 4 | `innovamat-interview-prep/codebase/index.html` | Config | Shell HTML Vite `<div id="root">` (`Prep Innovamat`) | Referencia de entorno base para `ExamScenarios` |
| 5 | `innovamat-interview-prep/codebase/package.json` | Config | React `^18.3.1`, Vitest `^2.0.3`, Testing Library + user-event + jsdom + TS `^5.5.3` | Referencia (adaptado a React 19 + `@lab/test` + `virtualLibs.ts`) |
| 6 | `innovamat-interview-prep/codebase/tsconfig.json` | Config | `strict: true`, `noUncheckedIndexedAccess: true`, `ES2020` | Reglas adoptadas en compilador virtual y retos #11–#30 |
| 7 | `innovamat-interview-prep/codebase/vitest.config.ts` | Config | Config Vite + Vitest `environment: 'jsdom'`, `globals: true` | Referencia QA |
| 8 | `innovamat-interview-prep/codebase/src/App.tsx` | Código | Composición de `<StudentList />` + `<HugeDashboard />` | Punto de partida de Escenario 1 y Retos #11–#12 |
| 9 | `innovamat-interview-prep/codebase/src/main.tsx` | Código | Entrada `ReactDOM.createRoot` con `StrictMode` | Referencia |
| 10 | `innovamat-interview-prep/codebase/src/types.ts` | Código | Tipos `Student` (`id`, `name`, `grade`, `score`, `hasSpecialNeeds`) y `ActivityStatus` | Reutilizado en Retos #11 y #14 |
| 11 | `innovamat-interview-prep/codebase/src/vitest.d.ts` | Config | `/// <reference types="vitest/globals" />` | Referencia |
| 12 | `innovamat-interview-prep/codebase/src/components/HugeDashboard.tsx` | Starter Buggy | Monolito 66 líneas con 6 `useState`, `useEffect` frágil `[points, badges]` y reglas incrustadas | Starter base de **Reto #12** (`zip-huge-dashboard-refactor`) |
| 13 | `innovamat-interview-prep/codebase/src/components/StudentList.tsx` | Starter Buggy | Lista de 5 alumnos con estado redundante `const [items, setItems] = useState(students)` sin buscador | Starter base de **Reto #11** (`zip-student-filter-derived`) |
| 14 | `innovamat-interview-prep/codebase/src/services/api.ts` | Starter Buggy | Singleton con `BASE_URL` y `fetch` acoplado sin puerto ni `AbortSignal` | Starter base de **Reto #14** (`zip-testable-students-api`) |
| 15 | `innovamat-interview-prep/ejercicios/ejercicio-01-filtro.md` | Enunciado | Añadir buscador por nombre sin romper lista + filtro grado extra | Especificación de **Reto #11** |
| 16 | `innovamat-interview-prep/ejercicios/ejercicio-02-refactor.md` | Enunciado | Refactorizar `HugeDashboard` en hook + puras + 4 subcomponentes | Especificación de **Reto #12** |
| 17 | `innovamat-interview-prep/ejercicios/ejercicio-03-carrito.md` | Enunciado | Carrito máx 5 ítems, >100 pts = 10% dto, cupón `MATH10` = -10 pts, `useReducer` | Especificación de **Reto #13** (`zip-activity-cart-reducer`) |
| 18 | `innovamat-interview-prep/ejercicios/ejercicio-04-testeable.md` | Enunciado | Puerto `StudentsApi` + adaptador `createHttpStudentsApi(fetcher)` + DI | Especificación de **Reto #14** |
| 19 | `innovamat-interview-prep/ejercicios/ejercicio-05-test-roto.md` | Enunciado | Arreglar componente que rompe test sin debilitar aserciones (`>= 0`) | Especificación de **Reto #15** (`zip-broken-counter-regression`) |
| 20 | `innovamat-interview-prep/soluciones/ejercicio-01/src/StudentList.tsx` | Solución | `useState(query)` + `useMemo` derivado + `<input aria-label="Buscar alumno">` | Base de `referenceSolutionFiles` de Reto #11 (reconciliado con filtro de grado) |
| 21 | `innovamat-interview-prep/soluciones/ejercicio-01/tests/studentList.test.tsx` | Tests | 3 tests RTL (`getByText`, `userEvent.type`, `Sin resultados`) | Adaptado a `@lab/test` en Reto #11 |
| 22 | `innovamat-interview-prep/soluciones/ejercicio-02/LEEME.md` | Nota Sol. | Explica por qué eliminar el `useEffect` de insignias y derivarlas | Incorporado en rúbrica y preguntas orales de Reto #12 |
| 23 | `innovamat-interview-prep/soluciones/ejercicio-02/src/useStudentDashboard.ts` | Solución | Funciones puras `pointsFor`, `badgesFor` + hook `useStudentDashboard` | Base de solución Reto #12 (completado con `ProfileForm`, `Stats`, `BadgeList`, `ActivityButtons`) |
| 24 | `innovamat-interview-prep/soluciones/ejercicio-02/tests/dashboard.test.ts` | Tests | Tests de reglas puras y `renderHook` del hook | Portado y ampliado con tests UI en Reto #12 |
| 25 | `innovamat-interview-prep/soluciones/ejercicio-03/src/Cart.tsx` | Solución | UI catálogo + lista carrito + cupón `MATH10` | Base de solución UI Reto #13 (+ botón `clear` de `guia-agentes-ia.md`) |
| 26 | `innovamat-interview-prep/soluciones/ejercicio-03/src/cartReducer.ts` | Solución | `cartReducer` exhaustivo (`never`), `MAX_ITEMS = 5`, sin duplicados | Base de `domain/cartReducer.ts` Reto #13 |
| 27 | `innovamat-interview-prep/soluciones/ejercicio-03/src/getTotal.ts` | Solución | `getSubtotal` + `getTotal` (>100 => `*0.9`, `MATH10` => `-10`, min `0`) | Base de `domain/getTotal.ts` Reto #13 |
| 28 | `innovamat-interview-prep/soluciones/ejercicio-03/tests/cartReducer.test.ts` | Tests | 7 unit tests puros (límite 5, sin duplicados, cupón fake, >100, floor 0) | Portado a `@lab/test` + tests UI en Reto #13 |
| 29 | `innovamat-interview-prep/soluciones/ejercicio-04/src/api.ts` | Solución | Puerto `StudentsApi`, `createHttpStudentsApi` y `createFakeStudentsApi` | Base de Reto #14 (+ soporte `AbortSignal`) |
| 30 | `innovamat-interview-prep/soluciones/ejercicio-04/src/useStudents.ts` | Solución | Hook con estados `idle/loading/error/success` y cancelación cleanup | Portado a Reto #14 (+ `AbortController` y `reload`) |
| 31 | `innovamat-interview-prep/soluciones/ejercicio-04/tests/useStudents.test.tsx` | Tests | Test de carga y error con fake inyectado | Ampliado con transición `loading` explícita en Reto #14 |
| 32 | `innovamat-interview-prep/soluciones/ejercicio-05/LEEME.md` | Nota Sol. | Explica "Arreglo el código, no el test" y forma funcional `setCount(c => ...)` | Incorporado en preguntas orales y pistas de Reto #15 |
| 33 | `innovamat-interview-prep/soluciones/ejercicio-05/src/Counter.tsx` | Solución | `Math.max(0, c - 1)` con actualizador funcional | Solución de referencia en Reto #15 |
| 34 | `innovamat-interview-prep/soluciones/ejercicio-05/src/CounterBuggy.tsx` | Starter Buggy | `setCount(count - 1)` permite negativos y sufre stale closures | Starter de Reto #15 (renombrado a `Counter` para coincidir con el test) |
| 35 | `innovamat-interview-prep/soluciones/ejercicio-05/tests/counter.test.ts` | Tests | Protege incremento y regla crítica "NUNCA baja de 0" | Suite fija del Reto #15 (+ prueba de múltiples clics) |

---

## 3. Contradicciones e Inconsistencias Detectadas en el ZIP (Auditoría Pre-Código)

| ID | Contradicción detectada | Evidencia exacta en el ZIP | Resolución adoptada en React Lab |
|---|---|---|---|
| **C1** | **Imports rotos en soluciones aisladas** | `soluciones/ejercicio-01/src/StudentList.tsx` y `soluciones/ejercicio-04/src/api.ts` importan `from '../types'`, archivo inexistente dentro de `soluciones/` (solo existe en `codebase/src/types.ts`). | Cada reto empaqueta `types.ts` en su proyecto virtual Autocontenido (`starterFiles` y `referenceSolutionFiles`). |
| **C2** | **Ejercicio 2 incompleto respecto a su enunciado** | `ejercicio-02-refactor.md` exige extraer 4 subcomponentes (`ProfileForm`, `Stats`, `BadgeList`, `ActivityButtons`), pero `soluciones/ejercicio-02/` omitió esos componentes y el estado `name`/`grade`. | Reto #12 incluye el monolito completo como starter y exige `domain/studentMetrics.ts`, `hooks/useStudentDashboard.ts` y los 4 subcomponentes reales (< 130 líneas y complejidad <= 6 por archivo `.tsx`). |
| **C3** | **Triple divergencia de contrato en Ejercicio 3** | (a) El enunciado dice `{ type: 'add'; id: string }` y `getTotal(cart, coupon)` en `src/cart/*`; (b) la solución usa `{ type: 'add'; item: CartItem }` y `getTotal(state)`; (c) la solución añade regla "sin duplicados" ausente en el enunciado; (d) `guia-agentes-ia.md` referencia acción `clear` que falta en `CartAction`. | Reto #13 unifica la API pública con `domain/cartReducer.ts` (`add`, `remove`, `applyCoupon`, `clear`), regla explícita sin duplicados y `getTotal(state)` documentados en criterios de aceptación desde el inicio. |
| **C4** | **Gap de testing y cancelación en Ejercicio 4** | El enunciado pide probar `éxito, error, loading` y `updateScore`, pero `useStudents.test.tsx` solo aserta `success` y `error`, y `useStudents.ts` no utiliza `AbortController` ni expone `updateScore`. | Reto #14 inyecta `AbortSignal` en `StudentsApi.list`, expone acción `saveScore` en el hook y añade verificación de transición `loading -> success/error` + abort en desmontaje. |
| **C5** | **Test del Ejercicio 5 no apunta al componente roto** | `ejercicio-05-test-roto.md` afirma que el test falla contra el código modificado, pero `counter.test.ts` importa `Counter` (ya corregido), mientras `CounterBuggy.tsx` exporta otro identificador (`CounterBuggy`) y tampoco prueba stale closures en clics seguidos. | Reto #15 entrega el starter exportando `Counter` con el bug real (`setCount(count - 1)`) para que `suite.test.ts` falle inicialmente y deba arreglarse sin tocar los tests. |
| **C6** | **Falta de `@testing-library/jest-dom` en `codebase/`** | `studentList.test.tsx` usa `.toBeInTheDocument()`, ausente en `codebase/package.json` y `vitest.config.ts`. | En el Lab se emplea el runtime tipado `@lab/test` (`expect`, `render`, `fireEvent`, `waitFor`, `deepFreeze`, `fn`), garantizando 0 errores de tipos y ejecución real en sandbox. |
| **C7** | **Diferencia entre 10 retos previos y 30 retos requeridos** | La base previa de `/react` tenía 10 retos (`#1..#10`), mientras la extensión pide conservar 15 base + añadir Retos 16–30 (30 totales). | Se preservan intactos `#1..#10`, los 5 ejercicios reconciliados del ZIP conforman `#11..#15` y se añaden `#16..#30` alcanzando los 30 retos completos. |

---

## 4. Plan de Ejecución Actualizado (9 Lotes · `LOTE 1..9`)

| Lote | Alcance | Estado |
|---|---|---|
| **LOTE 1** | Aislamiento arquitectura (`/react`, `/react/selfcheck`, CSS `#000000`, `ts.LanguageService` Worker, AST Auditor base) | `COMPLETADO (Baseline)` |
| **LOTE 2** | Motor de ejecución seguro (Sandbox iframe, watchdog 1500ms, `domainWorker.ts`, FSM `labReducer`, `PanelErrorBoundary`) | `COMPLETADO (Baseline)` |
| **LOTE 3** | Catálogo inicial 1–10 retos, `hiddenTests`, `LearnTabView` (6 playbooks, 30 flashcards SM-2, 20 smells, diagnóstico) | `COMPLETADO (Baseline)` |
| **LOTE 4** | Persistencia, CRDT `mergeReactLabStates`, Sync Cloud PostgreSQL + ownership secret, exportación `.zip` CRC-32 | `COMPLETADO (Baseline)` |
| **LOTE 5** | UX IDE (`Ctrl/Cmd+K`, Undo/Redo por archivo, Shortcuts), Cache offline y telemetría de rendimiento | `COMPLETADO (Baseline)` |
| **LOTE 6** | QA automatizado (`vitest`, `/react/selfcheck` SC-01..SC-10, Playwright/axe suite, `size-budget.mjs`) | `COMPLETADO (Baseline)` |
| **LOTE 7** | **Auditoría ZIP + Retos #11–#30 (ZIP #11–#15 + Avanzados #16–#30), `EXERCISE_COVERAGE_MATRIX.md`, `SOURCE_CONTENT_MATRIX.md` y verificación TS+AST de los 30 retos** | `COMPLETADO + VERIFICADO` |
| **LOTE 8** | **Generador determinista de 370 variantes (10 categorías) + Módulo `INTERVIEWER MODE` interactivo (4 personalidades, evaluación 4 niveles, sin spoilers) + Quiz Autoaprendizaje (single/multi-select, racha 🔥, opciones balanceadas)** | `COMPLETADO + VERIFICADO` |
| **LOTE 9** | **Real Interview Simulator 180m (3 fases, 5 escenarios completos, Modo Examen "Sin ayuda", Defensa Oral, Motor Adaptativo, Acta) + Documentación final (`INTERVIEW_SIMULATOR_SPEC.md`, `INTERVIEW_SCENARIOS.md`, `SCORING_RUBRIC.md`, `REQUIREMENTS_MATRIX.md`, `README.md`) + QA integral** | `PENDIENTE` |
