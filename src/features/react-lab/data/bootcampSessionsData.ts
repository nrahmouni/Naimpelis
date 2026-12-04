import type { BootcampSessionSpec } from './bootcampCurriculum';
import {
  STATE_MANAGEMENT_30_CURRICULUM,
  SOFTWARE_ARCHITECTURE_24_CURRICULUM,
} from './curriculumTopics';
import { ANGULAR_REACT_6_DAYS_CURRICULUM } from './angularBridgeCurriculum';

export const BOOTCAMP_SESSIONS: BootcampSessionSpec[] = ANGULAR_REACT_6_DAYS_CURRICULUM.map((dayBridge) => {
  const day = dayBridge.day;

  // Map tiered challenges into practice activities
  const practiceActivities = dayBridge.tieredChallenges.map((tc, tcIdx) => {
    return {
      id: `d${day}-p${tc.tier}`,
      day: day as 1 | 2 | 3 | 4 | 5 | 6,
      phase: 'practice' as const,
      kind: 'coding' as const,
      title: `${tc.tierName} (Nivel ${tc.tier}) · ${tc.title}`,
      estimatedMinutes: tc.estimatedMinutes,
      competencyTag: tc.tier === 1 ? 'Calentamiento & Sintaxis' : tc.tier === 2 ? 'Lógica de Producción' : 'Optimización & Casos Borde',
      prompt: `${tc.description}\n\nPerspectiva Angular:\n${tc.angularPerspective}`,
      instructions: tc.instructions,
      hints: [
        `💡 Pista 1 (Concepto): ${tc.hints[0]}`,
        `🏗️ Pista 2 (Estructura): ${tc.hints[1]}`,
        `🚀 Pista 3 (Código & Comparativa Angular): ${tc.hints[2]}`,
      ],
      starterFiles: {
        'App.tsx': tc.starterCode,
        'suite.test.ts': tc.testCode,
      },
      referenceFiles: {
        'App.tsx': tc.solutionCode,
        'suite.test.ts': tc.testCode,
      },
      entryFile: 'App.tsx',
      testFile: 'suite.test.ts',
    };
  });

  // Theory diagnostic activity for each day
  const theoryActivity = {
    id: `d${day}-diag`,
    day: day as 1 | 2 | 3 | 4 | 5 | 6,
    phase: 'theory' as const,
    kind: 'quiz' as const,
    title: `Verificación Teórica · Modelos Mentales del Día ${day}`,
    estimatedMinutes: 20,
    competencyTag: `Fundamentos Día ${day}`,
    prompt: `Responde a las preguntas clave del Bloque 1 y Bloque 2 sobre contrastes entre Angular y React.`,
    instructions: [
      'Selecciona la respuesta técnicamente más precisa.',
      'Analiza el cambio de mentalidad de plantillas compiladas a JSX y de Signals a React Hooks.',
    ],
    hints: [
      'Recuerda que en React las props son inmutables y la función del componente se re-ejecuta al cambiar el estado.',
    ],
    quizQuestions: [
      {
        id: `d${day}tq1`,
        prompt: dayBridge.conceptMappings[0]?.mentalShift || '¿Cuál es la diferencia fundamental en el render loop entre Angular y React?',
        options: [
          { id: 'a', label: 'En React setState desencadena la re-ejecución del componente funcional y genera un nuevo Virtual DOM para diffing' },
          { id: 'b', label: 'En React solo se reevalúa la etiqueta HTML que cambió sin ejecutar la función de nuevo' },
          { id: 'c', label: 'React usa Zone.js para interceptar microtareas del navegador' },
          { id: 'd', label: 'No hay ninguna diferencia de ejecución' },
        ],
        correctOptionId: 'a',
        explanation: 'En React 19, llamar a un setter de useState vuelve a invocar la función componente completa para construir el árbol Fiber y reconciliar el VDOM.',
      },
      {
        id: `d${day}tq2`,
        prompt: `Sobre las trampas comunes detectadas para devs Angular en el Día ${day}:`,
        options: [
          { id: 'a', label: dayBridge.pitfalls[0] || 'Mutar arrays directamente en lugar de usar inmutabilidad' },
          { id: 'b', label: 'Usar TypeScript estricto en los tipos' },
          { id: 'c', label: 'Escribir CSS con Tailwind' },
          { id: 'd', label: 'Crear componentes modulares' },
        ],
        correctOptionId: 'a',
        explanation: 'La mutación de objetos o arrays es la trampa #1: React compara por identidad referencial (Object.is) y no detecta el cambio si se muta la instancia existente.',
      },
      {
        id: `d${day}tq3`,
        prompt: '¿Por qué la prop `key` en listas iteradas de React es crítica y no debe usarse el índice del array si la lista puede cambiar?',
        options: [
          { id: 'a', label: 'Porque el reconciliador usa la key para mantener la identidad del nodo y su estado interno ante inserciones o reordenaciones' },
          { id: 'b', label: 'Porque React no compila si no es un número correlativo' },
          { id: 'c', label: 'Porque el índice consume más memoria en la GPU' },
          { id: 'd', label: 'Por mera convención estética' },
        ],
        correctOptionId: 'a',
        explanation: 'Si usas índices y eliminas el primer elemento, todos los nodos restantes cambiarán de índice, provocando bugs con inputs o estados locales en los hijos.',
      },
    ],
  };

  // Exam activity for each day
  const examActivity = {
    id: `d${day}-exam`,
    day: day as 1 | 2 | 3 | 4 | 5 | 6,
    phase: 'exam' as const,
    kind: 'quiz' as const,
    title: `Examen Formal de Certificación · Día ${day}`,
    estimatedMinutes: 25,
    competencyTag: `Certificación Día ${day}`,
    prompt: `Examen formal cronometrado del Día ${day}. Evalúa tu comprensión en escenarios reales de producción.`,
    instructions: [
      '5 preguntas de nivel Senior / Lead Frontend Architect.',
      'Requiere >= 65% para aprobar la certificación del día.',
    ],
    hints: [
      'Razona el flujo de render, la estabilidad referencial y los contratos de inmutabilidad.',
    ],
    quizQuestions: [
      {
        id: `d${day}eq1`,
        prompt: `Escenario Día ${day}: Tienes un componente con estado frecuente y otro con cálculo costoso. ¿Cuál es la estrategia óptima?`,
        options: [
          { id: 'a', label: 'Aplicar State Colocation aislando el estado volátil en un subcomponente o usar useMemo para el cálculo costoso' },
          { id: 'b', label: 'Mover todo a window.globalState' },
          { id: 'c', label: 'Ejecutar forceUpdate() en un bucle' },
          { id: 'd', label: 'Desactivar el Virtual DOM de React' },
        ],
        correctOptionId: 'a',
        explanation: 'La colocación del estado minimiza el radio de render; memoizar cálculos pesados previene congelar el hilo principal.',
      },
      {
        id: `d${day}eq2`,
        prompt: `En una prueba técnica, te preguntan cómo emular el comportamiento de un RxJS switchMap en React. ¿Cuál es la respuesta idiomática?`,
        options: [
          { id: 'a', label: 'Usar useEffect con un AbortController local y llamar a controller.abort() en la función de limpieza (cleanup)' },
          { id: 'b', label: 'Instalar RxJS y forzar un observable en cada render' },
          { id: 'c', label: 'Usar una variable global let isPending' },
          { id: 'd', label: 'No es posible cancelar peticiones en React' },
        ],
        correctOptionId: 'a',
        explanation: 'El retorno de useEffect es el homólogo del cleanup/desuscripción, permitiendo abortar peticiones obsoletas de forma limpia.',
      },
      {
        id: `d${day}eq3`,
        prompt: `¿Cuál es el peligro de usar un React Context único para almacenar toda la sesión, el carrito y el texto que el usuario escribe en un buscador?`,
        options: [
          { id: 'a', label: 'Cada pulsación en el buscador actualizará el Context y re-renderizará a TODOS los componentes suscritos con useContext()' },
          { id: 'b', label: 'React Context no soporta strings' },
          { id: 'c', label: 'Se agota la memoria del servidor' },
          { id: 'd', label: 'Ninguno, es la práctica recomendada oficial' },
        ],
        correctOptionId: 'a',
        explanation: 'Context no tiene suscripciones por selector fino nativas. Si el value cambia por un input, todos los consumidores se ejecutan de nuevo.',
      },
      {
        id: `d${day}eq4`,
        prompt: `¿Qué diferencia hay entre usar '() => func(id)' inline en JSX vs un 'useCallback' al pasar callbacks a hijos con React.memo?`,
        options: [
          { id: 'a', label: 'La función inline crea una nueva referencia en memoria en cada render, rompiendo la comparación superficial de React.memo' },
          { id: 'b', label: 'No hay ninguna diferencia' },
          { id: 'c', label: 'useCallback hace que la función corra en Web Workers' },
          { id: 'd', label: 'React.memo ignora las funciones' },
        ],
        correctOptionId: 'a',
        explanation: 'React.memo compara props con Object.is(). Nuevas referencias de función fuerzan re-render en el hijo.',
      },
      {
        id: `d${day}eq5`,
        prompt: `En la arquitectura de frontend moderna, ¿cuál es la mejor forma de compartir lógica con estado entre componentes sin acoplar la UI?`,
        options: [
          { id: 'a', label: 'Crear un Custom Hook (ej: useCart, usePagination)' },
          { id: 'b', label: 'Herencia de clases con extends React.Component' },
          { id: 'c', label: 'Variables estáticas en el prototipo' },
          { id: 'd', label: 'Copiar y pegar la lógica en cada archivo' },
        ],
        correctOptionId: 'a',
        explanation: 'Los Custom Hooks son el estándar de oro en React para reutilizar lógica con estado de manera compositiva y pura.',
      },
    ],
  };

  // Convert topics for the day
  const topics = dayBridge.conceptMappings.map((cm, idx) => ({
    id: `d${day}-t${idx + 1}`,
    title: `${idx + 1}. ${cm.angularConcept.split(':')[0] || cm.angularConcept} ➔ ${cm.reactConcept.split(':')[0] || cm.reactConcept}`,
    summary: `${cm.mentalShift}\n\n💡 Regla de oro: ${cm.ruleOfThumb}`,
    keyTakeaways: [
      `Enfoque Angular: ${cm.angularConcept}`,
      `Enfoque React 19: ${cm.reactConcept}`,
      `Trampa evitada: ${cm.pitfall}`,
    ],
    codeExample: dayBridge.codeComparisons[0]?.reactCode || '',
  }));

  return {
    day: day as 1 | 2 | 3 | 4 | 5 | 6,
    title: `Sesión ${day} · ${dayBridge.title.replace(/^Día \d+:\s*/, '')}`,
    subtitle: dayBridge.subtitle,
    targetMinutes: dayBridge.targetMinutes,
    breakdown: {
      theoryMin: dayBridge.blockTimes.theory + dayBridge.blockTimes.bridge,
      practiceMin: dayBridge.blockTimes.practice + dayBridge.blockTimes.miniGame,
      examMin: dayBridge.blockTimes.exam,
      reviewMin: 15,
    },
    unlockRuleText: 'Acceso 100% abierto. Puedes navegar libremente por cualquier día o etapa del bootcamp.',
    objectives: [
      `Dominar los conceptos clave de ${dayBridge.title}.`,
      `Traducir patrones de Angular a código idiomático en React 19 con inmutabilidad y estabilidad referencial.`,
      `Superar los 3 niveles de retos prácticos (Calentamiento, Producción y Optimización) y el mini-juego de depuración.`,
    ],
    topics,
    stateManagement30Topics: (day === 2 || day === 4) ? STATE_MANAGEMENT_30_CURRICULUM : undefined,
    softwareArchitecture24Topics: (day === 4 || day === 5) ? SOFTWARE_ARCHITECTURE_24_CURRICULUM : undefined,
    formalExamActivityId: `d${day}-exam`,
    activities: [theoryActivity, ...practiceActivities, examActivity],
  };
});
