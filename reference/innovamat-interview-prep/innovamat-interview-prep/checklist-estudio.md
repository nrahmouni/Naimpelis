# Checklist de estudio (React + TS senior)

## React
- [ ] Hooks: useState, useEffect, useMemo, useCallback, useRef
- [ ] Reglas de los hooks (por qué no en condicionales)
- [ ] Por qué se re-renderiza: estado, props, contexto padre
- [ ] memo / useMemo / useCallback: cuándo SÍ y cuándo NO
- [ ] useReducer vs useState (estados complejos, transiciones)
- [ ] Context vs Zustand/Redux: cuándo cuál
- [ ] Data fetching: estados idle/loading/error/success
- [ ] Custom hooks como capa de lógica reutilizable
- [ ] Compound components, Render Props, children como API

## TypeScript
- [ ] Generics: <T>, restricciones, inferencia
- [ ] Discriminated unions + narrowing (switch sobre un tag)
- [ ] Utility types: Pick, Omit, Partial, Record, Exclude, ReturnType
- [ ] Type guards (typeof, in, instanceof, predicados `x is T`)
- [ ] satisfies, as const
- [ ] Tipar props: PropsWithChildren, ComponentProps
- [ ] Nunca `any`; unknown + narrowing si toca

## Arquitectura
- [ ] Feature-based folders vs por tipo de archivo
- [ ] SOLID en React: una responsabilidad por componente/hook
- [ ] Separación: UI (componentes) / lógica (hooks, funciones puras) / datos (servicios)
- [ ] Inversión de dependencias: servicios detrás de interfaces
- [ ] Clean/Hexagonal ligero: domain / application / infrastructure / ui
- [ ] Funciones puras = fáciles de testear

## Testing (Vitest + React Testing Library)
- [ ] AAA: Arrange, Act, Assert
- [ ] Testear comportamiento, no implementación
- [ ] renderHook para hooks
- [ ] vi.mock / jest.mock para módulos y fetch
- [ ] user-event sobre fireEvent
- [ ] Qué NO testear: estilos, internals

## Agentes de IA (parte diferenciadora)
- [ ] Prompt con contexto: archivo + regla de negocio + restricciones
- [ ] Iterar por pasos pequeños
- [ ] Pedir tests junto al código
- [ ] Revisar SIEMPRE la salida; ejecutar tests antes de aceptar
- [ ] Frase ganadora: "lo valido con los tests existentes"

## Plan 5 días
- Día 1: ejercicios 1-2 + temario React de re-renders
- Día 2: ejercicio 3 + useReducer + unions discriminadas
- Día 3: ejercicio 4 + testing (mocks, DI)
- Día 4: ejercicio 5 + arquitectura (SOLID, clean)
- Día 5: simulacro de 3h: ejercicios 1-3 cronometrados, luego refactor
