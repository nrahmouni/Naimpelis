export type QuizQuestionType = 'single' | 'multiple';

export type QuizCompetency =
  | 'react-hooks'
  | 'typescript'
  | 'architecture'
  | 'async-concurrency'
  | 'performance'
  | 'testing-security';

export interface QuizOption {
  id: string;
  text: string;
  isCorrect: boolean;
  explanation: string;
}

export interface QuizQuestion {
  id: string;
  type: QuizQuestionType;
  competency: QuizCompetency;
  difficulty: 'junior' | 'mid' | 'senior' | 'staff';
  title: string;
  codeSnippet?: string;
  options: QuizOption[];
  seniorTakeaway: string;
}

export const COMPETENCY_LABELS: Record<QuizCompetency, string> = {
  'react-hooks': 'React 19 & Hooks',
  typescript: 'TypeScript Estricto',
  architecture: 'Clean Architecture & DDD',
  'async-concurrency': 'Asincronía & Concurrencia',
  performance: 'Rendimiento & Memoria',
  'testing-security': 'Testing & Seguridad',
};

export const ADAPTIVE_QUIZ_BANK: QuizQuestion[] = [
  {
    id: 'qz-01',
    type: 'single',
    competency: 'react-hooks',
    difficulty: 'senior',
    title: 'Tienes un estado `cartItems` y necesitas mostrar `totalAmount` con un descuento `discountRate`. ¿Cuál es la forma arquitectónicamente correcta en React?',
    options: [
      {
        id: 'opt-a',
        text: 'Almacenar `totalAmount` en un `useState` y actualizarlo dentro de un `useEffect` con dependencias `[cartItems, discountRate]`.',
        isCorrect: false,
        explanation: 'Anti-patrón de estado redundante: provoca doble render en cascada y bugs de desincronización.',
      },
      {
        id: 'opt-b',
        text: 'Guardar `totalAmount` en una variable global fuera del componente para que persista.',
        isCorrect: false,
        explanation: 'Rompe el aislamiento de instancias y provoca concurrencia rota entre usuarios o pestañas.',
      },
      {
        id: 'opt-c',
        text: 'Calcular `totalAmount` directamente durante el render o con `useMemo` si el cálculo supera miles de elementos.',
        isCorrect: true,
        explanation: 'El estado derivado debe calcularse siempre en el ciclo de render para garantizar consistencia pura.',
      },
      {
        id: 'opt-d',
        text: 'Crear un `useRef` mutable y mutarlo en el callback de onClick del botón.',
        isCorrect: false,
        explanation: 'Mutar un ref no avisa a React de la necesidad de re-renderizar, por lo que la vista se queda obsoleta.',
      },
    ],
    seniorTakeaway: 'Regla de oro: si un valor puede calcularse a partir de props o estado existente, nunca debe convertirse en useState.',
  },
  {
    id: 'qz-02',
    type: 'multiple',
    competency: 'typescript',
    difficulty: 'senior',
    title: '¿Cuáles de las siguientes afirmaciones sobre el tipo `unknown` frente a `any` son VERDADERAS? (Selecciona todas las correctas)',
    options: [
      {
        id: 'opt-a',
        text: '`unknown` es el tipo seguro complementario a `any`: puedes asignarle cualquier valor, pero no puedes acceder a sus propiedades sin antes verificar su forma con type guards.',
        isCorrect: true,
        explanation: '`unknown` fuerza la verificación en tiempo de ejecución (narrowing) con typeof, instanceof o type predicates.',
      },
      {
        id: 'opt-b',
        text: '`any` desactiva por completo el analizador de tipos de TypeScript y propaga su inseguridad a cualquier variable con la que interactúe.',
        isCorrect: true,
        explanation: '`any` es viral: cualquier operación sobre `any` genera más `any`, anulando la seguridad estática.',
      },
      {
        id: 'opt-c',
        text: 'Puedes llamar directamente métodos como `val.trim()` sobre un valor `unknown` si compilas con `--strict`.',
        isCorrect: false,
        explanation: 'Falso: TypeScript genera error de compilación inmediato si intentas llamar métodos sobre `unknown`.',
      },
      {
        id: 'opt-d',
        text: 'Un JSON recibido por `fetch` o `postMessage` debería tiparse como `unknown` en la frontera de entrada.',
        isCorrect: true,
        explanation: 'En las fronteras de red el dato no es de confianza: tiparlo como unknown obliga a validar DTO con zod, guard o parsing.',
      },
    ],
    seniorTakeaway: 'Usa unknown en todas las fronteras de I/O externas y estrecha con predicados puros. Nunca permitas any.',
  },
  {
    id: 'qz-03',
    type: 'single',
    competency: 'async-concurrency',
    difficulty: 'senior',
    title: 'En un buscador en tiempo real, el usuario teclea rápido y lanza búsquedas asíncronas sucesivas. ¿Cómo se evita con certeza que una respuesta lenta antigua sobreescriba a una reciente?',
    options: [
      {
        id: 'opt-a',
        text: 'Pasar `AbortController.signal` a la llamada `fetch` y llamar `controller.abort()` en la función de limpieza (cleanup) del `useEffect`.',
        isCorrect: true,
        explanation: 'AbortController cancela la conexión HTTP a nivel de red y previene race conditions de forma idiomática.',
      },
      {
        id: 'opt-b',
        text: 'Usar `setTimeout(..., 1000)` antes de cada llamada a `setResults` para esperar que lleguen todas.',
        isCorrect: false,
        explanation: 'No soluciona la carrera: si la primera tarda 1200ms y la segunda 200ms, la primera seguirá ganando y sobrescribiendo.',
      },
      {
        id: 'opt-c',
        text: 'Poner una variable booleana `let isCancelled = false` fuera del componente.',
        isCorrect: false,
        explanation: 'Una variable global colisiona si el componente se monta más de una vez en pantalla.',
      },
      {
        id: 'opt-d',
        text: 'Desactivar el input del usuario mientras haya una petición en vuelo.',
        isCorrect: false,
        explanation: 'Destruye la experiencia de usuario y no es una solución de concurrencia.',
      },
    ],
    seniorTakeaway: 'AbortController + cleanup en useEffect es el estándar moderno en React para cancelar peticiones obsoletas.',
  },
  {
    id: 'qz-04',
    type: 'multiple',
    competency: 'architecture',
    difficulty: 'staff',
    title: 'Según Clean Architecture en Frontend y Domain-Driven Design (DDD), ¿cuáles de estos elementos están PROHIBIDOS dentro de la capa `domain/`? (Selecciona todas las opciones correctas)',
    options: [
      {
        id: 'opt-a',
        text: 'Imports de React (`import React from "react"` o hooks como `useState`, `useEffect`).',
        isCorrect: true,
        explanation: 'El dominio de negocio debe ser TypeScript puro agnóstico de frameworks para poder reutilizarse en Node, Workers o CLI.',
      },
      {
        id: 'opt-b',
        text: 'Acceso directo a variables globales del navegador (`window`, `document`, `localStorage`).',
        isCorrect: true,
        explanation: 'La infraestructura y el DOM son detalles volátiles que deben residir en adapters y pasar como puertos/interfaces.',
      },
      {
        id: 'opt-c',
        text: 'Tipos inmutables con `readonly` y funciones puras que calculan reglas de negocio.',
        isCorrect: false,
        explanation: 'Esto está completamente PERMITIDO y fomentado: es exactamente lo que debe vivir en domain/.',
      },
      {
        id: 'opt-d',
        text: 'Llamadas directas acopladas a endpoints HTTP con `fetch("https://api.empresa.com/...")` sin puerto abstracto.',
        isCorrect: true,
        explanation: 'El dominio no debe conocer URLs ni protocolos concretos; debe definir interfaces de repositorio.',
      },
    ],
    seniorTakeaway: 'La capa domain/ debe ser 100% testeable sin jsdom, sin mocks de React y sin navegador.',
  },
  {
    id: 'qz-05',
    type: 'single',
    competency: 'react-hooks',
    difficulty: 'mid',
    title: 'Un botón ejecuta `setCount(count + 1)` dos veces consecutivas dentro del mismo manejador de evento. Inicialmente `count = 0`. ¿Cuál será el valor tras el clic y por qué?',
    codeSnippet: `const handleClick = () => {\n  setCount(count + 1);\n  setCount(count + 1);\n};`,
    options: [
      {
        id: 'opt-a',
        text: 'El valor será 2 porque React 19 ejecuta las llamadas sincrónicamente.',
        isCorrect: false,
        explanation: 'Falso: los setState dentro de un render cierran sobre la misma captura del valor count.',
      },
      {
        id: 'opt-b',
        text: 'Dará un error en consola porque no se puede invocar setState dos veces en el mismo tick.',
        isCorrect: false,
        explanation: 'Falso: se pueden invocar múltiples setState; React los agrupa en batch.',
      },
      {
        id: 'opt-c',
        text: 'El valor será 1 porque ambas llamadas leen el valor capturado de `count` en ese render (`0 + 1`).',
        isCorrect: true,
        explanation: 'Stale closure: ambas llamadas operan sobre count=0. Para sumar 2 se requiere updater funcional `setCount(c => c + 1)`.',
      },
      {
        id: 'opt-d',
        text: 'El valor será `undefined` por el batching automático.',
        isCorrect: false,
        explanation: 'Incorrecto: React almacena los deltas o el último valor asignado.',
      },
    ],
    seniorTakeaway: 'Usa siempre la forma funcional setCount(prev => prev + 1) cuando el nuevo estado dependa del valor anterior.',
  },
  {
    id: 'qz-06',
    type: 'multiple',
    competency: 'performance',
    difficulty: 'senior',
    title: 'Una tabla renderiza 10.000 filas y se congela al hacer scroll. ¿Cuáles son optimizaciones EFECTIVAS basadas en evidencia para este problema? (Selecciona todas las correctas)',
    options: [
      {
        id: 'opt-a',
        text: 'Virtualización de lista (renderizar únicamente los ~20 nodos visibles en el viewport + un buffer pequeño).',
        isCorrect: true,
        explanation: 'Reduce drásticamente el coste de commit DOM de 10.000 elementos a solo 20-30 nodos.',
      },
      {
        id: 'opt-b',
        text: 'Envolver cada una de las 10.000 celdas en `React.memo` sin virtualizar.',
        isCorrect: false,
        explanation: 'No soluciona el problema: el DOM sigue teniendo 10.000 nodos pesados y la comparación de props añade sobrecoste.',
      },
      {
        id: 'opt-c',
        text: 'Evitar recalcular ordenaciones `sort` O(N log N) en cada evento de scroll utilizando `useMemo` o manteniendo el índice ordenado.',
        isCorrect: true,
        explanation: 'Ordenar 10.000 registros en cada pixel de scroll satura el hilo principal a 60 fps.',
      },
      {
        id: 'opt-d',
        text: 'Convertir todos los datos a strings base64 para que pesen menos en memoria.',
        isCorrect: false,
        explanation: 'Absurdo: base64 incrementa el consumo de memoria un 33% y ralentiza el parseo.',
      },
    ],
    seniorTakeaway: 'Para listas > 500 elementos, la virtualización de ventana (windowing) es la única técnica que garantiza 60 fps constantes.',
  },
  {
    id: 'qz-07',
    type: 'single',
    competency: 'typescript',
    difficulty: 'staff',
    title: 'Tienes una unión discriminada `{ type: "success"; data: User } | { type: "error"; msg: string }`. ¿Cómo garantizas en tiempo de compilación que una función cubre TODOS los casos si mañana añades `{ type: "loading" }`?',
    options: [
      {
        id: 'opt-a',
        text: 'Usando un `try/catch` alrededor de la función.',
        isCorrect: false,
        explanation: 'try/catch opera en tiempo de ejecución, no previene errores en compilación.',
      },
      {
        id: 'opt-b',
        text: 'Añadiendo un bloque `default: return assertNever(state)` donde `assertNever(x: never): never`.',
        isCorrect: true,
        explanation: 'Comprobación de exhaustividad: si añades un caso no contemplado, TypeScript emitirá un error de tipo al no poder asignar el caso nuevo a `never`.',
      },
      {
        id: 'opt-c',
        text: 'Usando `as any` en el switch para evitar que el compilador se queje.',
        isCorrect: false,
        explanation: 'Anula por completo la seguridad de tipos.',
      },
      {
        id: 'opt-d',
        text: 'Poniendo comentarios `// TODO: revisar tipos` en cada archivo.',
        isCorrect: false,
        explanation: 'No tiene efecto en tiempo de compilación.',
      },
    ],
    seniorTakeaway: 'El patrón assertNever en uniones discriminadas transforma omisiones de casos en errores de compilación instantáneos.',
  },
  {
    id: 'qz-08',
    type: 'multiple',
    competency: 'testing-security',
    difficulty: 'senior',
    title: '¿Cuáles de las siguientes prácticas son CRÍTICAS para evitar vulnerabilidades XSS en una aplicación React? (Selecciona todas las correctas)',
    options: [
      {
        id: 'opt-a',
        text: 'Evitar el uso de `dangerouslySetInnerHTML` con datos provistos por usuarios o sanitizar con librerías formales de árbol AST (como DOMPurify) con whitelist estricta.',
        isCorrect: true,
        explanation: 'Inyectar HTML crudo no sanitizado es el vector #1 de XSS en aplicaciones frontend.',
      },
      {
        id: 'opt-b',
        text: 'Validar y sanitizar atributos `href` de enlaces para rechazar esquemas maliciosos como `javascript:...` o `data:text/html,...`.',
        isCorrect: true,
        explanation: '<a href="javascript:alert(1)"> ejecuta script sin necesidad de dangerouslySetInnerHTML si la URL no se valida.',
      },
      {
        id: 'opt-c',
        text: 'Guardar tokens JWT de sesión con permisos de administrador en `localStorage` sin flags HttpOnly.',
        isCorrect: false,
        explanation: 'Al contrario: localStorage es accesible por cualquier script XSS inyectado; las cookies HttpOnly son más seguras.',
      },
      {
        id: 'opt-d',
        text: 'Validar el origen (`event.origin`) en listeners de `window.addEventListener("message", ...)` antes de procesar payloads.',
        isCorrect: true,
        explanation: 'Sin validar origin, cualquier iframe o pestaña maliciosa puede inyectar mensajes arbitrarios.',
      },
    ],
    seniorTakeaway: 'En frontend la seguridad requiere defensas en profundidad: desinfección de URLs, validación de event.origin y evitar HTML no confiable.',
  },
  {
    id: 'qz-09',
    type: 'single',
    competency: 'architecture',
    difficulty: 'senior',
    title: 'Un desarrollador propone importar `StudentService` (con llamadas a base de datos de producción) directamente en un componente `<StudentCard />`. ¿Qué principio arquitectónico se está vulnerando?',
    options: [
      {
        id: 'opt-a',
        text: 'El principio de Sustitución de Liskov.',
        isCorrect: false,
        explanation: 'Liskov trata sobre la jerarquía de subtipos y contratos de clases derivadas.',
      },
      {
        id: 'opt-b',
        text: 'Inversión de Dependencias (DIP) y Separación de Responsabilidades: la vista de presentación queda acoplada a infraestructura sin posibilidad de testeo unitario ni mocks limpios.',
        isCorrect: true,
        explanation: 'Un componente visual debe recibir datos o depender de un puerto/hook inyectable, nunca importar infraestructura directa.',
      },
      {
        id: 'opt-c',
        text: 'La regla de oro de CSS Grid.',
        isCorrect: false,
        explanation: 'No tiene relación con arquitectura de software.',
      },
      {
        id: 'opt-d',
        text: 'El patrón Singleton de JavaScript.',
        isCorrect: false,
        explanation: 'No es el principio fundamental vulnerado.',
      },
    ],
    seniorTakeaway: 'Mantén los componentes de presentación puros ("tontos") y desacoplados de infraestructura para tests rápidos y reusabilidad.',
  },
  {
    id: 'qz-10',
    type: 'single',
    competency: 'react-hooks',
    difficulty: 'staff',
    title: '¿Por qué `useRef` es seguro para mantener un identificador de timeout o AbortController entre renders, mientras que una variable global en el módulo NO lo es?',
    options: [
      {
        id: 'opt-a',
        text: 'Porque `useRef` encripta los datos en memoria con clave simétrica.',
        isCorrect: false,
        explanation: 'useRef es simplemente un contenedor de referencia { current: T }, no aplica cifrado.',
      },
      {
        id: 'opt-b',
        text: 'Porque una variable a nivel de módulo es compartida entre TODAS las instancias del componente y concurrencias de SSR, provocando colisiones cuando dos componentes se montan a la vez.',
        isCorrect: true,
        explanation: 'useRef está aislado por instancia de componente dentro del Fiber de React; variables globales cruzan fronteras de instancia.',
      },
      {
        id: 'opt-c',
        text: 'Porque las variables de módulo no soportan TypeScript.',
        isCorrect: false,
        explanation: 'TypeScript soporta variables de módulo sin inconvenientes.',
      },
      {
        id: 'opt-d',
        text: 'Porque `useRef` fuerza un re-renderizado automático cada vez que se muta `current`.',
        isCorrect: false,
        explanation: 'Falso: mutar ref.current expresamente NO provoca re-renderizado.',
      },
    ],
    seniorTakeaway: 'useRef proporciona identidad mutable aislada por instancia de componente; nunca uses variables globales para estado de instancia.',
  },
  {
    id: 'qz-11',
    type: 'multiple',
    competency: 'performance',
    difficulty: 'senior',
    title: '¿Cuáles de los siguientes son orígenes comunes de FUGAS DE MEMORIA (Memory Leaks) en aplicaciones React? (Selecciona todas las correctas)',
    options: [
      {
        id: 'opt-a',
        text: 'Suscripciones a `window.addEventListener("resize", ...)` o WebSockets en un `useEffect` sin la correspondiente función de limpieza `removeEventListener` / `disconnect`.',
        isCorrect: true,
        explanation: 'El listener sigue vivo en window reteniendo el closure y el árbol de componentes del componente desmontado.',
      },
      {
        id: 'opt-b',
        text: 'Timers activos con `setInterval` creados en un efecto sin llamar a `clearInterval` al desmontar.',
        isCorrect: true,
        explanation: 'El callback del timer se ejecuta indefinidamente en segundo plano acumulando memoria.',
      },
      {
        id: 'opt-c',
        text: 'Uso de funciones puras auxiliares que reciben strings inmutables.',
        isCorrect: false,
        explanation: 'Las funciones puras son recolectadas por el Garbage Collector de JavaScript de manera inmediata.',
      },
      {
        id: 'opt-d',
        text: 'Promesas en vuelo que al resolverse ejecutan `setState` sobre un componente ya desmontado sin comprobación ni AbortSignal.',
        isCorrect: true,
        explanation: 'Retiene referencias al contexto y genera warnings de unmount en consolas y tests.',
      },
    ],
    seniorTakeaway: 'Todo recurso con ciclo de vida (eventos, sockets, timers, peticiones) debe tener su contraparte exacta en el return de cleanup.',
  },
  {
    id: 'qz-12',
    type: 'single',
    competency: 'testing-security',
    difficulty: 'senior',
    title: 'Al testear un custom hook como `useDebounce`, ¿cuál es la mejor práctica para probar el avance de tiempo sin hacer que la suite sea lenta?',
    options: [
      {
        id: 'opt-a',
        text: 'Usar `await new Promise(r => setTimeout(r, 1000))` en cada test para esperar el tiempo real.',
        isCorrect: false,
        explanation: 'Hace que la suite tarde minutos en CI y produce tests frágiles (flaky) dependientes de la CPU.',
      },
      {
        id: 'opt-b',
        text: 'Usar fake timers (`vi.useFakeTimers()` o motor de tiempo simulado) y avanzar el reloj de forma sincrónica con `vi.advanceTimersByTime(delay)`.',
        isCorrect: true,
        explanation: 'Permite probar retardos de minutos o segundos en menos de 1 milisegundo de CPU de forma 100% determinista.',
      },
      {
        id: 'opt-c',
        text: 'Eliminar el debounce del hook durante los tests cambiando el código de producción.',
        isCorrect: false,
        explanation: 'Nunca alteres el código de producción para ajustarlo a un test deficitario.',
      },
      {
        id: 'opt-d',
        text: 'No testear asincronía en frontend porque "solo se debe testear en backend".',
        isCorrect: false,
        explanation: 'Antipatrón de calidad: los hooks asíncronos son el núcleo del comportamiento del cliente.',
      },
    ],
    seniorTakeaway: 'Los fake timers son esenciales para suites de testing instantáneas, deterministas y resistentes a condiciones de carrera.',
  },
];
