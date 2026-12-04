# PROPUESTA DE REDISEÑO INTEGRAL DE LEARNING REACT (RIFFANTV REACT LAB)
## Plan Maestro de Arquitectura UX, Currículo de Dominio y Modelo de Práctica Deliberada en 20 Puntos

---

## 1. Resumen Ejecutivo (Executive Summary)

* **QUÉ (What)**: Rediseño estratégico y pedagógico de **Learning React** (`src/features/react-lab/`) dentro del ecosistema RiffanTV. Transforma una interfaz previamente fragmentada (con múltiples submódulos, pestañas solapadas y sobrecarga cognitiva) en una plataforma EdTech de alto rendimiento orientada a la práctica guiada (*practice-first*), al nivel de referentes mundiales como Epic React, Scrimba y Frontend Masters, sin perder la identidad de marca, el soporte multidispositivo (Desktop, TV y Móvil) ni el progreso histórico del estudiante.
* **POR QUÉ (Why)**: Los estudiantes de React necesitan retención activa y transferencia real de habilidades, no teoría pasiva ni memorización de cuestionarios descontextualizados. La experiencia actual atesora contenido de ingeniería de primer nivel (AST Auditor, simulador de 3 horas, puente mental Angular-React, Web Workers aislados), pero la navegación dispersa y la falta de una jerarquía de acción única dificultaban saber *"¿qué hago ahora?"* y generaban fricción en viewports móviles.
* **DÓNDE (Where)**: Afecta estrictamente al submódulo de aprendizaje React:
  * Rutas: `/react`, `/react/bootcamp`, `/react/simulacro`, `/react/practica`, `/react/progreso`.
  * Archivos core: `src/features/react-lab/ReactLabPage.tsx`, `engine/navigationModel.ts`, `views/BootcampView.tsx`, `views/Simulacro3hView.tsx`, `components/VsCodeIdeWorkspace.tsx`, y estructuras de datos asociadas en `src/features/react-lab/data/`.
* **CÓMO (How)**: 
  1. Consolidación de la navegación en 4 pilares limpios: **Inicio (Dashboard de Acción)**, **Bootcamp 6D (Ruta Guiada)**, **Simulacro 3h (Examen HackerRank/Codility)** y **Biblioteca/Progreso (Práctica Libre)**.
  2. Implementación de la regla de oro de interacción: **Una sola acción primaria destacada por pantalla** y botón persistente *"Continuar exactamente donde lo dejaste"*.
  3. Modelo de práctica deliberada basado en código ejecutable con feedback multinivel (diagnóstico en tiempo real, AST guard, tests Vitest en sandbox y pistas progresivas no intrusivas).
  4. Preservación del 100% de los datos de progreso previos (`labStorageKey = 'riffan_react_lab_state_v4'`), retrocompatibilidad total con los retos existentes y cero afectación a los módulos de streaming, IPTV o juegos de RiffanTV.
* **CÓMO VERIFICAR (How to verify)**:
  1. El estudiante tarda menos de 3 segundos en identificar y activar su siguiente lección tras aterrizar en `/react`.
  2. La suite de pruebas de validación automatizada (`npm test` y compilación virtual) pasa con 100% de éxito en Desktop y Móvil (viewport 390px).
  3. Cero regresiones en la persistencia local de `localStorage` tras recargar la página.

---

## 2. Auditoría del Repositorio con Evidencias (Repository Audit with Evidence)

* **QUÉ (What)**: Diagnóstico exhaustivo del estado técnico y pedagógico actual de los archivos de `src/features/react-lab/`.
* **POR QUÉ (Why)**: Para evitar reconstrucciones innecesarias de lo que ya funciona bien y erradicar con precisión quirúrgica los puntos de fricción reales.
* **DÓNDE (Where)**: Código base en `src/features/react-lab/`.
* **CÓMO (How)**: Clasificación formal de hallazgos verificados en el código:

| Componente / Archivo | Estado | Evidencia en Repositorio | Diagnóstico Técnico |
| :--- | :--- | :--- | :--- |
| **`engine/sandboxRunner.ts`** | **VERIFIED** | Líneas 13-15, 370-525 (`SANDBOX_WATCHDOG_MS = 12000`, watchdog adaptativo por latidos de 4.000 ms). | Sandbox aislado en iframe con Web Workers para AST y TypeScript Language Service funcional y estabilizado. |
| **`engine/sandboxRuntimeSource.ts`** | **VERIFIED** | Líneas 527-550 (Polyfill determinista de `window.crypto.randomUUID` y `@lab/test`). | Entorno de ejecución Vitest en navegador capaz de renderizar componentes React 19 y evaluar expectativas DOM sin lanzar fallos de origen opaco. |
| **`views/BootcampView.tsx`** | **VERIFIED** | Líneas 640-685 (`handleRunCodingActivity`), contenedor offscreen `fixed -left-[9999px]`. | El ejecutor de código no se bloquea por throttling en background en Chrome móvil. |
| **`data/angularBridgeCurriculum.ts`** | **VERIFIED** | 6 días estructurados, 18 retos progresivos (Calentamiento, Producción, Optimización), mini-juegos de depuración. | Contenido formativo de alto valor pedagógico; todas las soluciones compilan al 100% con 0 errores TypeScript y 0 bloqueos AST. |
| **`views/Simulacro3hView.tsx`** | **VERIFIED** | 3 fases cronometradas (Fase 1 Fundamentos, Fase 2 Feature Completa, Fase 3 Debugging de Producción). | Simulador realista tipo HackerRank con temporizador inmutable y bloqueo anti-spoilers. |
| **`engine/navigationModel.ts`** | **DEFECTIVE / DUPLICATED** | Líneas 3-25 (`PrimarySectionId`, `LearningSubViewId`, `LabSubViewId`, `ProgressSubViewId`). | Excesiva multiplicidad de sub-vistas heredadas (`state-lab`, `architecture-lab`, `drills`, `exams`, `interviews`) que competían con las 4 rutas principales. |
| **`views/DashboardView.tsx`** | **DEFECTIVE** | Líneas 100-350. Múltiples tarjetas de métricas, accesos directos cruzados y 4 botones CTA equivalentes en la misma pantalla. | Ausencia de una jerarquía visual dominante; el usuario novel no sabe si empezar por el quiz diagnóstico, el bootcamp, o un reto aleatorio. |
| **`views/LearnTabView.tsx`** | **INCOMPLETE** | Lecciones en formato lista plana de texto y mini-playbooks sin integración directa con el editor en pantalla dividida. | Desconexión entre la lectura de teoría y la ejecución inmediata de código en el sandbox. |
| **`utils/ideCodeAssistant.ts`** | **VERIFIED** | Detección de bucles infinitos, análisis de `useEffect` sin dependencias y consejos contextuales. | Motor heurístico de análisis estático rápido y ligero sin sobrecarga de dependencias pesadas. |

* **CÓMO VERIFICAR (How to verify)**:
  * Ejecución de pruebas unitarias: `npx tsx qa/tests/angularBridgeCurriculum.test.ts` (5/5 tests pasan).
  * Inspección de imports en `src/features/react-lab/ReactLabPage.tsx` demostrando modularidad desacoplada.

---

## 3. Benchmark de Competidores con Fuentes (Competitor Benchmark with Sources)

* **QUÉ (What)**: Análisis comparativo de los 6 máximos referentes en educación técnica interactiva para extraer patrones ganadores aplicables a Learning React.
* **POR QUÉ (Why)**: Para adoptar convenciones de interacción consolidadas en la industria y no inventar patrones UX que desorienten al aprendiz.
* **DÓNDE (Where)**: Análisis externo contrastado con la arquitectura interna de RiffanTV.
* **CÓMO (How)**:

| Plataforma | Enfoque Principal | Patrón UX de Alto Valor Extraído | Diferenciador para RiffanTV Learning React |
| :--- | :--- | :--- | :--- |
| **Scrimba** *(Ref: scrimba.com, acceso: Dic 2026)* | Lecciones interactivas donde el vídeo se pausa y se convierte en código editable. | **Edición inmediata en el punto de fallo**: no hay cambio de contexto entre teoría y código. | En RiffanTV no usamos vídeo pesado: integramos diagramas conceptuales interactivos sincronizados con el editor. |
| **Codecademy** *(Ref: codecademy.com, acceso: Dic 2026)* | Disposición en 3 columnas: Instrucciones/Teoría (Izq) + Editor (Centro) + Salida/Tests (Der). | **Listas de requisitos con casillas de verificación que se activan en verde** conforme el test pasa. | Adopción de la lista de aceptación viva: cada criterio del reto tiene feedback visual individual. |
| **React.dev** *(Ref: react.dev/learn, acceso: Dic 2026)* | Documentación oficial basada en modelos mentales, *"Desafíos"* y *"Deep Dives"*. | **Cajas de aviso de trampas comunes (Pitfalls)** y visualización del árbol de render. | Incorporación de las advertencias de antipatrones directamente en el encabezado del editor. |
| **freeCodeCamp** *(Ref: freecodecamp.org, acceso: Dic 2026)* | Currículo lineal guiado por proyectos acumulativos paso a paso. | **Preservación estricta de la posición del estudiante** con barra de avance global continua. | Persistencia atómica de la lección activa para volver instantáneamente con un solo clic. |
| **Frontend Mentor** *(Ref: frontendmentor.io, acceso: Dic 2026)* | Retos basados en briefs realistas con diseño Figma y criterios de aceptación. | **Desafíos sin solución visible de entrada**: promueve autonomía y pensamiento crítico. | Aplicado a los retos de *Nivel 3: Optimización* y al *Simulacro de 3 Horas*. |
| **Epic React** *(Kent C. Dodds, epicreact.dev, acceso: Dic 2026)* | Práctica deliberada: Test suite inicial en rojo -> implementación -> Test en verde -> Ejercicios extra. | **Enfoque Test-Driven Learning (TDD)** con pistas numeradas (`// 1. Define el estado...`). | Es el núcleo del IDE de RiffanTV: suite Vitest integrada que valida contratos de inmutabilidad y Fiber reconciler. |

* **CÓMO VERIFICAR (How to verify)**:
  * Revisar que cada pantalla clave de Learning React refleje la simplicidad de Scrimba/Codecademy y la solidez pedagógica TDD de Epic React.

---

## 4. Diagnóstico UX (UX Diagnosis & Friction Removal)

* **QUÉ (What)**: Auditoría de heurísticas de Nielsen y eliminación sistemática de fricción, ruido visual y elementos redundantes en Learning React.
* **POR QUÉ (Why)**: La sobrecarga de opciones produce parálisis por análisis (*Ley de Hick*). Si hay más de un botón primario visible, el estudiante duda; si hay 14 pestañas, abandona el flujo formativo.
* **DÓNDE (Where)**: `src/features/react-lab/views/DashboardView.tsx`, `ReactLabPage.tsx` y sub-barras de herramientas.
* **CÓMO (How)**: Aplicación de la matriz de decisiones de saneamiento UX:

```
[ACCIONES UX RADICALES]
├── 1. ELIMINAR (REMOVE):
│   ├── Sub-pestañas duplicadas de "Playbooks", "Smells" y "Flashcards" en navegación principal (se integran en lecciones).
│   ├── Métricas de vanidad ("XP", "Racha de días de fuego") que no representan competencia técnica.
│   └── Formularios de feedback o modales flotantes que interrumpen la sesión de codificación.
├── 2. FUSIONAR (MERGE):
│   ├── Fusionar "Laboratorio de Estado (30)" y "Laboratorio de Arquitectura (24)" en el catálogo unificado de la Biblioteca.
│   └── Consolidar la consola, los tests Vitest y los diagnósticos AST en un único dock inferior con pestañas limpias.
├── 3. SIMPLIFICAR (SIMPLIFY):
│   ├── Barra superior unificada: Logo RiffanTV + Indicador de Día/Tema + Interruptor Claro/Oscuro + Botón Salir.
│   └── Selector de archivos móvil: Pestañas horizontales con scroll táctil suave y distintivo visual de archivo activo.
└── 4. CONTEXTUALIZAR (CONTEXTUALIZE):
    ├── Las pistas no aparecen todas juntas: se revelan escalonadamente (Pista 1: Concepto -> Pista 2: Estructura -> Pista 3: Solución).
    └── El diagrama de arquitectura solo se muestra cuando el reto exige diseño modular complejo.
```

* **CÓMO VERIFICAR (How to verify)**:
  * Prueba de usuario en frío: Cualquier pantalla presenta exactamente **1 acción primaria principal** (estilo violeta de alto contraste `#7C3AED`) y acciones secundarias sutilmente delimitadas.

---

## 5. Arquitectura de Información Simplificada (Simplified Information Architecture)

* **QUÉ (What)**: Estructuración canónica de la plataforma en **4 niveles jerárquicos claros y navegables** mediante rutas semánticas limpias.
* **POR QUÉ (Why)**: Facilita el enrutamiento directo desde la barra de direcciones o favoritos, soporta el historial del navegador (`atrás / adelante`) sin estados rotos y optimiza la indexación interna.
* **DÓNDE (Where)**: `src/features/react-lab/engine/navigationModel.ts` y enrutador React SPA.
* **CÓMO (How)**: Estructura de navegación y mapa de URLs:

```
/react                                ➔ [Pilar 1] Inicio / Dashboard del Estudiante
├── /react/bootcamp                   ➔ [Pilar 2] Campus Bootcamp 6 Días (Experiencia Troncal)
│   ├── /react/bootcamp/dia/:day      ➔ Sesión diaria (1 a 6)
│   │   ├── ?stage=theory             ➔ Etapa A: Teoría & Modelos Mentales
│   │   ├── ?stage=practice           ➔ Etapa B: Retos de Código en IDE (Niveles 1, 2, 3)
│   │   ├── ?stage=exam               ➔ Etapa C: Examen Formal Cronometrado
│   │   └── ?stage=review             ➔ Etapa D: Informe & Diagnóstico de Errores
│   └── /react/bootcamp/reporte       ➔ Certificado y Reporte Final de Competencias
├── /react/simulacro                  ➔ [Pilar 3] Simulador de Entrevista Técnica (3 Horas)
│   ├── ?fase=1                       ➔ Bloque 1: Fundamentos & TypeScript (45 min)
│   ├── ?fase=2                       ➔ Bloque 2: Feature Completa con Estado & API (90 min)
│   └── ?fase=3                       ➔ Bloque 3: Debugging Crítico & Rendimiento (45 min)
└── /react/practica                   ➔ [Pilar 4] Biblioteca de Retos Libres & Progreso
    ├── /react/practica/retos         ➔ Catálogo de 50+ ejercicios independientes
    ├── /react/practica/proyectos     ➔ Proyectos de portafolio integradores
    └── /react/progreso               ➔ Matriz de Dominio, Repaso Espaciado y Ajustes
```

* **CÓMO VERIFICAR (How to verify)**:
  * Cada URL es copiable y recargable en el navegador, devolviendo al estudiante al mismo componente con su estado intacto.

---

## 6. Recorrido del Estudiante (Learner Journey & Onboarding)

* **QUÉ (What)**: Mapeo de la experiencia del estudiante desde su primer contacto hasta la graduación y preparación de entrevistas laborales.
* **POR QUÉ (Why)**: Garantiza que un desarrollador (ya sea júnior, o un perfil sénior en transición desde Angular/Vue) encuentre valor tangible en menos de 5 minutos y sepa cómo avanzar progresivamente.
* **DÓNDE (Where)**: Flujo de interacción en `views/DashboardView.tsx` y `views/BootcampView.tsx`.
* **CÓMO (How)**: Las 4 fases del viaje del estudiante:

```
[FASE 1: DIAGNÓSTICO & CALIBRACIÓN (5 min)]
  • Al ingresar a /react, si no hay progreso previo, se ofrece un "Check-in Rápido de 3 Preguntas".
  • Resultado: Recomendación personalizada (ej. "Recomendado: Empezar en Día 1" o "Saltar a Simulacro").
  • Un solo CTA principal: "Comenzar mi ruta".

[FASE 2: INMERSIÓN EN EL BOOTCAMP (Días 1 a 6)]
  • Cada día sigue el ciclo virtuoso de 4 etapas:
    1. Concepto Mental (15-20 min): Diagrama ASCII, comparación de paradigmas y trampas evitadas.
    2. Práctica Deliberada (45 min): 3 niveles de código (Calentamiento -> Producción -> Optimización).
    3. Mini-Juego de Caza de Bugs (10 min): Identificar stale closures, mutaciones o renders infinitos.
    4. Examen de Certificación (20 min): 5 preguntas de alto calibre con justificación técnica.

[FASE 3: SIMULACRO PROFESIONAL DE 3 HORAS]
  • Entorno de alta presión cronometrado que reproduce una prueba real de contratación técnica.
  • Modo estricto sin spoilers: evalúa código limpio, cobertura de tests y arquitectura desacoplada.

[FASE 4: MANTENIMIENTO DEL DOMINIO & PORTAFOLIO]
  • Algoritmo de Repaso Espaciado (SM-2): programa revisión de conceptos donde el usuario cometió errores.
  • Exportación de proyectos terminados en formato ZIP listo para desplegar en GitHub.
```

* **CÓMO VERIFICAR (How to verify)**:
  * Trazabilidad completa: el evento `withLearningActivity` registra cada paso en el historial cronológico del estudiante.

---

## 7. Currículo de Competencias React (React Competency Curriculum)

* **QUÉ (What)**: Mapa de competencias profesionales dividido en **18 módulos técnicos** que cubren desde los fundamentos declarativos hasta el despliegue en producción con React 19.
* **POR QUÉ (Why)**: Evita currículos desactualizados que enseñan patrones obsoletos (como componentes de clase como estándar o abuso de `useEffect` para sincronizar estado derivado).
* **DÓNDE (Where)**: `src/features/react-lab/data/curriculumTopics.ts` y `angularBridgeCurriculum.ts`.
* **CÓMO (How)**: Matriz de competencias auditadas:

| # | Módulo de Competencia | Conceptos Clave Modernos | Evidencia Observable de Dominio |
| :-: | :--- | :--- | :--- |
| **1** | **Modelo Declarativo & JSX** | Fiber tree, reconciliación, JSX transpilation, inmutabilidad. | Escribe JSX limpio sin manipular directamente el DOM del navegador. |
| **2** | **Composición & Props Children** | Inversión de control, Props vs Slots, Container/Presenter. | Evita el *prop drilling* componiendo hijos mediante `{children}`. |
| **3** | **Listas, Keys & Reconciliador** | Identidad referencial de keys, bugs por índices en listas dinámicas. | Utiliza IDs estables y previene la pérdida de foco en inputs iterados. |
| **4** | **Estado Local con useState** | Actualizaciones funcionales `setState(prev => ...)`, closures. | Maneja estado sin caer en lecturas obsoletas en callbacks asíncronos. |
| **5** | **Estado Derivado vs useEffect** | Cálculos síncronos en render, `useMemo` con justificación de coste. | **Cero llamadas a useEffect para calcular totales o filtros de listas**. |
| **6** | **Efectos Secundarios & Cleanup** | Ciclo de vida, función de retorno de limpieza, `AbortController`. | Cancela suscripciones y peticiones de red evitando fugas de memoria. |
| **7** | **Formularios: Controlados & Actions** | React 19 Server Actions / client actions, validación en tiempo real. | Construye formularios accesibles con estados de validación inmutables. |
| **8** | **Referencias con useRef** | Persistencia mutable sin re-render, acceso a nodos del DOM nativo. | Mide dimensiones del DOM y almacena temporizadores sin disparar re-renders. |
| **9** | **Reductores con useReducer** | Máquinas de estado finitas (FSM), uniones discriminadas en TypeScript. | Modela flujos complejos eliminando combinaciones de estado contradictorias. |
| **10** | **React Context & State Colocation** | División de contextos de estado y despacho, aislamiento de renders. | Coloca el estado cerca de donde se usa para no re-renderizar la raíz. |
| **11** | **Custom Hooks Componibles** | Extracción de lógica con estado (`useDebounce`, `useAsyncState`). | Reutiliza lógica compleja manteniendo los componentes visuales puros. |
| **12** | **Optimización & Memoización** | `React.memo`, `useCallback`, igualdad referencial superficial. | Aplica memoización solo donde las mediciones de rendimiento lo justifican. |
| **13** | **Enrutamiento del Lado del Cliente** | URLs semánticas, preservación de query params, layouts anidados. | Mantiene la sincronización bidireccional entre la vista y la barra de navegación. |
| **14** | **TypeScript Estricto para React** | Tipado de props, eventos sintéticos, genéricos en hooks y componentes. | Código 100% libre de `any` con chequeo estático estricto. |
| **15** | **Testing Automatizado en el DOM** | `@testing-library/react`, queries accesibles por rol, `waitFor`. | Escribe tests orientados al comportamiento del usuario, no a la implementación. |
| **16** | **Accesibilidad (a11y) & ARIA** | Roles ARIA, navegación por teclado, contraste y lectores de pantalla. | Formularios e interfaces 100% operables mediante teclado y etiquetas válidas. |
| **17** | **Manejo de Errores & Fallbacks** | Error Boundaries declarativos, estados de carga y error elegantes. | La app no se cuelga en blanco ante una excepción no controlada en un hijo. |
| **18** | **Arquitectura Limpia & Modularidad** | Separación de Dominio Puro (TypeScript puro) e Interfaz (React). | Lógica de negocio testeable de forma aislada sin levantar componentes React. |

* **CÓMO VERIFICAR (How to verify)**:
  * El AST Auditor (`engine/astAuditor.ts`) valida automáticamente que el código no viole ninguna de las reglas de oro de la tabla.

---

## 8. Plantilla Estándar de Lección (Lesson Template Specification)

* **QUÉ (What)**: Estructura homogénea para todas las lecciones del campus, garantizando consistencia y previsibilidad.
* **POR QUÉ (Why)**: La variabilidad arbitraria en la estructura de las pantallas confunde al estudiante. Saber exactamente qué viene a continuación reduce la fatiga mental.
* **DÓNDE (Where)**: `src/features/react-lab/views/bootcamp/BootcampTheoryStage.tsx` y `BootcampPracticeStage.tsx`.
* **CÓMO (How)**: La lección se divide en 5 bloques secuenciales bien delimitados:

```
┌────────────────────────────────────────────────────────────────────────┐
│                      PLANTILLA ESTÁNDAR DE LECCIÓN                     │
├────────────────────────────────────────────────────────────────────────┤
│ 1. ENCABEZADO DE OBJETIVO (Objetivo pedagógico medible en 1 frase)      │
│    • Tiempo estimado de la lección (ej: 15 minutos).                   │
│    • Etiqueta de competencia asociada (ej: "Estado Inmutable").        │
├────────────────────────────────────────────────────────────────────────┤
│ 2. MODELO MENTAL CONTRAPUESTO (Diagrama conceptual o ASCII)            │
│    • Cómo lo pensabas antes (ej: Two-way binding / Signals).           │
│    • Cómo funciona en React (Render loop unidireccional / Fiber).      │
├────────────────────────────────────────────────────────────────────────┤
│ 3. CASO REAL & ANTIPATRÓN FRECUENTE (El error que todos cometen)       │
│    • Fragmento de código defectuoso (rojo).                            │
│    • Explicación de la causa técnica del fallo.                        │
├────────────────────────────────────────────────────────────────────────┤
│ 4. PATRÓN IDIOMÁTICO LIMPIO (La solución recomendada por la industria) │
│    • Fragmento de código limpio en TypeScript (verde).                 │
│    • Regla de oro para recordar en entrevistas.                        │
├────────────────────────────────────────────────────────────────────────┤
│ 5. PASO A LA ACCIÓN INMEDIATO (Botón CTA directo)                      │
│    • [▶ Abrir Reto de Código en Sandbox] ➔ Transición sin recarga.     │
└────────────────────────────────────────────────────────────────────────┘
```

* **CÓMO VERIFICAR (How to verify)**:
  * Toda lección teórica concluye con un enlace operativo directo a su reto de práctica asociado en el IDE.

---

## 9. Variedad y Tipología de Ejercicios (Exercise Variety & Active Recall)

* **QUÉ (What)**: Diversificación de los métodos de práctica práctica, superando el límite del simple "escribe código desde cero".
* **POR QUÉ (Why)**: Los ingenieros en la vida real pasan más tiempo leyendo, depurando y refactorizando código ajeno que escribiendo archivos vacíos.
* **DÓNDE (Where)**: `src/features/react-lab/views/bootcamp/BootcampPracticeStage.tsx` y `BootcampMiniGame.tsx`.
* **CÓMO (How)**: Catálogo de 6 tipologías de retos activos:

```
[TIPOLOGÍAS DE EJERCICIOS EN LEARNING REACT]
├── 1. CONSTRUCCIÓN DESDE ESQUELETO (Build Component):
│      Implementar una especificación funcional a partir de un starter tipado.
├── 2. ROMPE Y ARREGLA (Bug Hunting & Debugging):
│      Se entrega un componente funcionalmente roto (ej: contador que no suma por stale closure).
│      El usuario debe localizar el bug y corregirlo en menos de 5 minutos.
├── 3. PREDICCIÓN DE RENDER (Mental Execution Quiz):
│      Dado un fragmento con 3 setState seguidos, el alumno predice cuántas veces renderiza el hijo.
├── 4. REFACTORIZACIÓN ARQUITECTÓNICA (Clean Code Refactor):
│      Transformar un componente monolítico de 120 líneas con boolean soup en un reducer FSM desacoplado.
├── 5. ELIMINACIÓN DE EFECTOS INNECESARIOS (Effect Detox):
│      Identificar y eliminar un useEffect redundante, transformándolo en un cálculo derivado síncrono.
└── 6. AUDITORÍA DE ACCESIBILIDAD & TESTS (TDD Challenge):
       Escribir la suite de pruebas unitarias con getByRole y fireEvent para asegurar un modal accesible.
```

* **CÓMO VERIFICAR (How to verify)**:
  * El motor de validación en `engine/evaluationEngine.ts` evalúa y otorga puntuación diferenciada para cada tipología.

---

## 10. Especificación del Editor e IDE Sandbox (IDE Workspace Specification)

* **QUÉ (What)**: Entorno de codificación en el navegador (`VsCodeIdeWorkspace.tsx`) con diseño inspirado en VS Code, ejecución instantánea y ergonomía máxima tanto en monitores panorámicos como en pantallas móviles.
* **POR QUÉ (Why)**: Un editor incómodo o lento destruye la concentración. El estudiante debe sentir que programa en su propio entorno local.
* **DÓNDE (Where)**: `src/features/react-lab/components/VsCodeIdeWorkspace.tsx`.
* **CÓMO (How)**: Especificaciones de diseño e interactividad:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                        ARQUITECTURA DEL IDE VS CODE SANDBOX                            │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ BARRA SUPERIOR:                                                                        │
│ [Pestañas de Archivos: App.tsx | types.ts | suite.test.ts]    [Format] [Copiar] [▶ Run]│
├──────────────────────────────────────────────────────┬─────────────────────────────────┤
│ ÁREA DE CÓDIGO (Monaco Editor / Textarea Pro):       │ PANEL INFERIOR DOCK MULTI-TAB:  │
│ • Numeración de líneas correlativa.                  │ • TESTS (X/Y pasadas con color) │
│ • Coloreado sintáctico con tokens legibles.          │ • TERMINAL (Logs de consola)    │
│ • Autocierre de llaves y etiquetas JSX.              │ • PROBLEMAS (Errores de tipos)  │
│ • Atajos de teclado: Ctrl+Enter (Ejecutar tests).    │ • MODO SLIDE / LISTA COMPLETA   │
├──────────────────────────────────────────────────────┴─────────────────────────────────┤
│ BARRA DE ESTADO INFERIOR:                                                              │
│  main  ⊗ 0 errores   △ 0 avisos   Ln 12, Col 24   UTF-8   TypeScript 5.8   React 19    │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

* **Optimización Móvil (390px - 768px)**:
  * Selector de archivo en píldoras con scroll horizontal sin barras feas.
  * Dock inferior colapsable con botón táctil *"▲ Expandir / ▼ Compactar"*.
  * Ocultación del explorador lateral en pantallas estrechas para maximizar la superficie de escritura.
* **CÓMO VERIFICAR (How to verify)**:
  * Al pulsar `Ctrl+Enter` (o `Cmd+Enter`), la suite de pruebas se dispara y los resultados se actualizan en menos de 300 ms en local.

---

## 11. Sistema de Feedback Progresivo y Multinivel (Multi-layered Feedback System)

* **QUÉ (What)**: Mecanismo de asistencia inteligente que diagnostica los errores del alumno y ofrece ayuda graduada sin arruinar el reto dándole la solución de golpe.
* **POR QUÉ (Why)**: Revelar la solución completa de inmediato bloquea el aprendizaje; no dar ninguna ayuda genera frustración y abandono.
* **DÓNDE (Where)**: `src/features/react-lab/engine/guidanceEngine.ts` y componentes de feedback en el IDE.
* **CÓMO (How)**: Los 5 niveles escalonados de feedback:

```
[NIVELES DE FEEDBACK PROGRESIVO]
├── NIVEL 1: RESULTADO GENERAL (Estado inmediato)
│   • Indicador visual claro: "✓ PASS (3/3)" o "✗ FAIL (1/3)".
├── NIVEL 2: LISTA DE CRITERIOS DE ACEPTACIÓN
│   • Casillas dinámicas con el requerimiento que falló (ej: "✗ Debe limpiar el input al hacer submit").
├── NIVEL 3: PISTA CONCEPTUAL (Sin código)
│   • Recuerda el modelo mental: "Recuerda que en un formulario controlado, el input lee su valor de state".
├── NIVEL 4: PISTA ESTRUCTURAL (Snippet orientativo)
│   • Muestra el esqueleto: "Dentro de handleAddTask, ejecuta setText('') justo después de actualizar tareas".
└── NIVEL 5: SOLUCIÓN DE REFERENCIA & EXPLICACIÓN ARQUITECTÓNICA
    • Solo disponible tras varios intentos fallidos o pulsando explícitamente "Cargar Solución de Referencia".
    • Incluye el porqué técnico y la comparativa de paradigmas.
```

* **CÓMO VERIFICAR (How to verify)**:
  * El botón de pistas avanza en orden estricto (1 -> 2 -> 3) y el sistema registra cuántas pistas fueron necesarias para ponderar la calificación de maestría.

---

## 12. Proyectos Progresivos e Integradores (Progressive Projects & Portfolio)

* **QUÉ (What)**: Serie de proyectos prácticos de complejidad creciente donde el estudiante conecta múltiples conceptos en una aplicación real.
* **POR QUÉ (Why)**: Los ejercicios aislados enseñan sintaxis; solo los proyectos integradores desarrollan el criterio arquitectónico necesario para trabajar en una empresa.
* **DÓNDE (Where)**: `src/features/react-lab/views/ChallengeLibraryView.tsx` y carpeta de proyectos.
* **CÓMO (How)**: Secuencia de los 6 proyectos integradores:

```
1. Mini-Dashboard de Métricas Escolares (Componentes puros, Props & Tailwind)
2. Lista Interactiva de Tareas con Pila Undo/Redo Inmutable (useState & Inmutabilidad profunda)
3. Catálogo de Productos con Búsqueda, Filtros y Caché en Memoria (useMemo, AbortController & useRef)
4. Facturador Multidivisa con Máquina de Estados Finita (useReducer & Uniones Discriminadas)
5. Gestor de Tareas Colaborativo con Context Dividido y Custom Hooks (Context API & Performance)
6. Aplicación Completa con Router, Autenticación y Tests de Integración en Vitest (Capstone Project)
```

* **CÓMO VERIFICAR (How to verify)**:
  * Cada proyecto cuenta con un archivo `definition-of-done.json` con tests automatizados que certifican su finalización al 100%.

---

## 13. Modo Desafío Independiente (Independent Challenge Mode)

* **QUÉ (What)**: Modalidad de resolución sin andamiaje (*scaffolding*) donde el estudiante se enfrenta a un problema con requerimientos formales pero sin pistas iniciales ni código predefinido.
* **POR QUÉ (Why)**: Fomenta la autonomía real del programador y mide su capacidad de enfrentarse a la pantalla en blanco antes de una entrevista técnica.
* **DÓNDE (Where)**: Ruta `/react/practica` con filtro `mode: 'a-mano'`.
* **CÓMO (How)**:
  * El editor se inicializa únicamente con los tipos de datos requeridos (`types.ts`) y la suite de pruebas de aceptación (`suite.test.ts`).
  * Las pistas están bloqueadas por defecto durante los primeros 10 minutos para estimular el razonamiento propio.
  * Si el alumno se bloquea, puede solicitar un *"Consejo de Arquitectura"* que le orienta sobre la estructura de archivos recomendada sin escribir el código por él.
* **CÓMO VERIFICAR (How to verify)**:
  * El resultado queda registrado en la matriz de competencias con el distintivo de *"Superado de forma autónoma (A Mano)"*.

---

## 14. Evaluación y Medición de Dominio Real (Competency Assessment & Mastery)

* **QUÉ (What)**: Sistema de evaluación basado en evidencias demostradas en código, distinguiendo tajantemente entre *"lección leída"* y *"competencia dominada"*.
* **POR QUÉ (Why)**: Las métricas tradicionales de cursos online ("100% completado") engañan al estudiante si solo ha visto vídeos sin retener nada.
* **DÓNDE (Where)**: `src/features/react-lab/engine/evaluationEngine.ts`.
* **CÓMO (How)**: Los 4 estados de competencia:

```
┌────────────────────────────────────────────────────────────────────────┐
│                   ESTADOS DEL MODELO DE COMPETENCIA                   │
├────────────────────────────────────────────────────────────────────────┤
│ 1. VISTO (Seen):                                                       │
│    El estudiante leyó la teoría o visualizó el diagrama explicativo.   │
├────────────────────────────────────────────────────────────────────────┤
│ 2. PRACTICADO (Practiced):                                             │
│    Completó el reto asistido por pistas o cargando solución parcial.   │
├────────────────────────────────────────────────────────────────────────┤
│ 3. APROBADO (Passed):                                                  │
│    Superó la suite de tests en el editor cumpliendo los requisitos.    │
├────────────────────────────────────────────────────────────────────────┤
│ 4. DOMINADO (Mastered):                                                │
│    Superó un reto de transferencia inédito o el examen formal de día  │
│    con calificación >= 80% y 0 violaciones de arquitectura en AST.     │
└────────────────────────────────────────────────────────────────────────┘
```

* **CÓMO VERIFICAR (How to verify)**:
  * La matriz de progreso solo pinta la casilla en verde esmeralda brillante cuando el estado es `MASTERED`.

---

## 15. Progreso, Persistencia y Repaso Espaciado (Progress, Persistence & Spaced Review)

* **QUÉ (What)**: Mecanismo de guardado automático atómico en `localStorage` y programación inteligente de repasos mediante el algoritmo SM-2.
* **POR QUÉ (Why)**: Perder el código escrito tras cerrar el navegador o reiniciar el móvil es la experiencia más frustrante para un estudiante.
* **DÓNDE (Where)**: `src/features/react-lab/utils/sm2.ts` y hook `useReactLabSync.ts`.
* **CÓMO (How)**:
  * Guardado automático en cada cambio de texto en el editor (con debounce de 500 ms) bajo la clave `riffan_react_lab_state_v4`.
  * Preservación del archivo exacto, línea del cursor y pestaña abierta.
  * Algoritmo de Repaso Espaciado (SM-2):
    * Si el estudiante comete errores en *Stale Closures* en el Día 2, el sistema programa automáticamente un micro-reto de repaso 48 horas después.
    * Al superar el repaso, el intervalo se duplica (4 días -> 8 días -> 16 días).
* **CÓMO VERIFICAR (How to verify)**:
  * Escribir código en `App.tsx`, recargar forzadamente el navegador (`Ctrl+Shift+R` o F5); el código debe reaparecer intacto.

---

## 16. Motivación Responsable y Gamificación Pedagógica (Responsible Motivation)

* **QUÉ (What)**: Sistema de incentivos ético centrado exclusivamente en el crecimiento técnico y la adquisición de maestría, libre de mecanismos adictivos o manipuladores.
* **POR QUÉ (Why)**: Las rachas punitivas (*streaks* que se pierden si no entras un sábado) y los puntos arbitrarios causan estrés y desvían el foco de lo verdaderamente importante: aprender ingeniería de software.
* **DÓNDE (Where)**: Componentes de celebración en `src/features/react-lab/components/AcademyWidgets.tsx`.
* **CÓMO (How)**:
  * **Sin rachas punitivas**: El progreso no se degrada ni se pierde si el usuario descansa el fin de semana.
  * **Hitos de competencia tangibles**: En lugar de "100 gemas", el alumno desbloquea *"Capacidad demostrada para depurar fugas de memoria con AbortController"*.
  * **Confetti funcional sutil**: Pequeña animación de confeti con `canvas-confetti` únicamente al superar un reto de nivel 3 o un examen formal de certificación.
  * **Exportación de Logros**: Generación de un informe PDF/Markdown con el historial de competencias acreditadas para adjuntar a currículums o perfiles de LinkedIn.
* **CÓMO VERIFICAR (How to verify)**:
  * La pantalla de ajustes permite silenciar cualquier animación o celebración para estudiantes que prefieran una experiencia 100% sobria y minimalista.

---

## 17. Especificaciones Visuales de Pantallas Clave (Screen Specifications)

* **QUÉ (What)**: Diseño visual, jerarquía tipográfica y paleta de colores para las 5 pantallas fundamentales de Learning React.
* **POR QUÉ (Why)**: Para garantizar que el desarrollo visual mantenga la elegancia de RiffanTV y no parezca un conglomerado de librerías heterogéneas.
* **DÓNDE (Where)**: `src/features/react-lab/reactLab.css` y componentes Tailwind.
* **CÓMO (How)**:

### Paleta Semántica Oficial
* **Fondo Principal**: `#06080F` (Dark ultra-profundo) y `#0B0F17` (Superficies de tarjeta).
* **Bordes & Separadores**: `#1E2538` (Sutil) y `#2D3748` (Activo).
* **Acentos de Marca**:
  * Púrpura RiffanTV: `#7C3AED` (Botones primarios y foco activo).
  * Azul Índigo: `#4F46E5` (Cabeceras de módulo y badges).
  * Cian Eléctrico: `#38BDF8` (Variables, hooks y enlaces interactivos).
* **Estados Semánticos**:
  * Éxito / Pass: `#10B981` (Verde esmeralda).
  * Error / Fail: `#EF4444` (Rojo carmesí).
  * Aviso / Pista: `#F59E0B` (Ámbar cálido).

### Pantalla 1: Dashboard Principal (`/react`)
* **Jerarquía**: 
  1. Banner superior: *"Bienvenido de vuelta, continúa con el Día 2: Reactividad y Estado Derivado"*.
  2. Gran Botón Primario: `[▶ Continuar Lección (Día 2 · Nivel 1)]` (100% ancho en móvil, prominente).
  3. Fila de 3 tarjetas compactas: *Bootcamp 6D*, *Simulacro 3h*, *Biblioteca de Retos*.
  4. Barra de progreso general: Barra fina de 4px en cian y púrpura con porcentaje de maestría real.

### Pantalla 2: Vista del Campus Bootcamp (`/react/bootcamp/dia/:day`)
* **Jerarquía**:
  1. Cabecera con selector de etapas: `[A. Teoría]  [B. Práctica IDE]  [C. Examen]  [D. Revisión]`.
  2. Área de trabajo central: En teoría, texto formateado con tipografía de lectura relajada (14px, interlineado 1.6); en práctica, pantalla dividida vertical en desktop o selector de panel en móvil.
  3. Botón de navegación inferior: Flecha *"Siguiente etapa"* fija en la base.

### Pantalla 3: Workspace IDE de Retos de Código
* **Jerarquía**:
  1. Panel superior de archivos y botón de ejecución.
  2. Editor central oscuro con soporte para fuentes monoespaciadas legibles (`JetBrains Mono` / `Fira Code`).
  3. Dock inferior de resultados con vista paso a paso (*Slide Deck*) o lista completa.

* **CÓMO VERIFICAR (How to verify)**:
  * Inspección en Chrome DevTools a 390px (iPhone 14) y a 1920px (Desktop): cero desbordamientos horizontales, contraste de texto cumple WCAG AAA (>7:1).

---

## 18. Impacto Técnico, Dependencias y Riesgos (Technical Guard & Risk Analysis)

* **QUÉ (What)**: Evaluación de impacto en la arquitectura de la aplicación RiffanTV, dependencias de software y mitigación de riesgos de producción.
* **POR QUÉ (Why)**: Modificar código sin prever el impacto en memoria, CPU o empaquetado puede provocar fallos en el despliegue de Cloud Run o degradar la experiencia en Smart TVs.
* **DÓNDE (Where)**: `package.json`, `vite.config.ts`, `server.ts` y Web Workers del sandbox.
* **CÓMO (How)**:

```
[MATRIZ DE EVALUACIÓN DE RIESGOS TÉCNICOS]
┌───────────────────────────┬───────────┬────────────────────────────────────────────────────────┐
│ RIESGO IDENTIFICADO       │ SEVERIDAD │ ESTRATEGIA DE MITIGACIÓN IMPLEMENTADA EN LA ARQUITECTURA│
├───────────────────────────┼───────────┼────────────────────────────────────────────────────────┤
│ 1. Bloqueo de hilo por    │ ALTA      │ Compilación TypeScript aislada en Web Worker           │
│    bucles infinitos       │           │ (`labCompilerWorker.ts`) con AST Loop Guard (120k ticks│
│                           │           │ y watchdog adaptativo de 4.000 ms).                   │
├───────────────────────────┼───────────┼────────────────────────────────────────────────────────┤
│ 2. Tamaño excesivo del    │ MEDIA     │ Cero dependencias NPM nuevas: se reutiliza esbuild,   │
│    bundle de producción   │           │ Tailwind CSS v4 y el vendor bundle existente          │
│                           │           │ (`public/vendor/react-lab-vendor.mjs`).                │
├───────────────────────────┼───────────┼────────────────────────────────────────────────────────┤
│ 3. Incompatibilidad de    │ CRÍTICA   │ Polyfill universal de crypto.randomUUID en sandbox     │
│    APIs en iframe móvil   │           │ y uso de identificadores deterministas en soluciones.  │
├───────────────────────────┼───────────┼────────────────────────────────────────────────────────┤
│ 4. Regresión en datos de  │ ALTA      │ Versión de esquema v4 retrocompatible; migración      │
│    usuario en navegador   │           │ automática de registros existentes en localStorage.   │
├───────────────────────────┼───────────┼────────────────────────────────────────────────────────┤
│ 5. Rendimiento en TV /    │ MEDIA     │ Sin animaciones pesadas; aceleración gráfica CSS       │
│    dispositivos lentos    │           │ (transform3d) y suspensión de Web Workers inactivos.   │
└───────────────────────────┴───────────┴────────────────────────────────────────────────────────┘
```

* **CÓMO VERIFICAR (How to verify)**:
  * El bundle de producción sigue compilando en menos de 12 segundos con `npm run build` y 0 errores de TypeScript (`npm run lint`).

---

## 19. Hoja de Ruta de Implementación por Fases (Phased Implementation Roadmap)

* **QUÉ (What)**: Plan secuencial de ejecución de cambios estructurado en 4 niveles de prioridad (P0 a P3) con definición precisa de tareas y complejidad.
* **POR QUÉ (Why)**: Permite implementar mejoras continuas de alto impacto sin romper la estabilidad del sistema ni generar bloqueos de entrega.
* **DÓNDE (Where)**: Todo el directorio `src/features/react-lab/`.
* **CÓMO (How)**:

### Fase P0: Navegación Crítica, Reducción de Fricción & Saneamiento (Esfuerzo: Corto / S)
* **P0.1**: Unificación de rutas en `engine/navigationModel.ts` eliminando sub-vistas obsoletas.
* **P0.2**: Rediseño del Dashboard inicial con un solo botón CTA *"Continuar última lección"*.
* **P0.3**: Ajuste definitivo del contenedor sandbox en el DOM (`fixed -left-[9999px]`).

### Fase P1: Ergonomía del IDE, Práctica Deliberada & Feedback (Esfuerzo: Medio / M)
* **P1.1**: Integración de la lista de criterios de aceptación con casillas dinámicas en el editor.
* **P1.2**: Sistema de pistas graduadas en 3 pasos (Concepto -> Estructura -> Solución).
* **P1.3**: Visualizador de resultados paso a paso (*Slide Deck*) con mensajes de error no truncados.

### Fase P2: Proyectos Integradores, Desafíos y Certificación (Esfuerzo: Medio / M)
* **P2.1**: Habilitación del modo *"A Mano"* en retos de la biblioteca para práctica sin andamios.
* **P2.2**: Reporte final de certificación descargable tras completar el Día 6 del Bootcamp.
* **P2.3**: Consolidación del Simulacro de 3 Horas en un layout inmersivo sin escapes accidentales.

### Fase P3: Repaso Espaciado Adaptativo & Refinamiento Visual (Esfuerzo: Grande / L)
* **P3.1**: Activación del algoritmo SM-2 para sugerir repasos de errores cometidos hace 48 horas.
* **P3.2**: Exportador de proyectos a archivo ZIP descargable con un solo clic.
* **P3.3**: Pulido de accesibilidad con navegación completa por tabulación y modo de alto contraste.

* **CÓMO VERIFICAR (How to verify)**:
  * Cada tarea P0-P3 cuenta con un test automatizado y verificación visual en móvil y desktop antes de darse por concluida.

---

## 20. Criterios de Aceptación y Métricas de Éxito (Acceptance Criteria & Success Metrics)

* **QUÉ (What)**: Indicadores cuantitativos y cualitativos que determinan el éxito inequívoco del rediseño de Learning React.
* **POR QUÉ (Why)**: Para que el equipo y los usuarios puedan auditar objetivamente si los objetivos de aprendizaje y usabilidad se han cumplido plenamente.
* **DÓNDE (Where)**: Métricas de telemetría local (`utils/perfTelemetry.ts`) y experiencia de usuario en producción.
* **CÓMO (How)**:

### Criterios de Aceptación Funcionales (Definición de Terminado / DoD)
1. **Identificación Inmediata de la Siguiente Acción**: Un estudiante nuevo o recurrente tarda **menos de 3 segundos** en iniciar la sesión de código desde que carga la URL.
2. **Reanudación Exacta**: Al volver tras cerrar la pestaña, el alumno reanuda en el mismo día, etapa, ejercicio, archivo y cursor en el que se encontraba.
3. **Cero Fallos en Sandbox**: El 100% de las soluciones de referencia de los 6 días y 18 niveles del Bootcamp compilan y superan sus pruebas en el sandbox con resultado `✓ PASS`.
4. **Respuesta Rápida**: El tiempo transcurrido entre pulsar *Correr Tests* y ver el resultado en pantalla es inferior a **400 ms** en ordenadores de sobremesa y a **1.200 ms** en dispositivos móviles 4G.
5. **Calidad de Código y Tipos**: Cero errores de compilación (`tsc --noEmit`), cero errores en el bundle del servidor y 0 dependencias añadidas que inflen el empaquetado.

### Métricas de Rendimiento y Aprendizaje (KPIs)
* **Tasa de Retención de Sesión**: Reducción del abandono en los primeros 10 minutos en más de un 40%.
* **Índice de Resolución Autónoma**: Más del 65% de los ejercicios superados sin requerir la revelación de la solución de referencia completa.
* **Aprobación de Simulacro**: Los estudiantes que completan los 6 días superan el examen del Simulacro de 3 horas con una calificación media superior al 75%.

* **CÓMO VERIFICAR (How to verify)**:
  * Ejecutar el script integral de auditoría de la plataforma:
    ```bash
    npm run lint && npm test && npx tsx qa/tests/angularBridgeCurriculum.test.ts
    ```
  * Confirmar que todos los indicadores retornen estado `PASS` con código de salida 0.
