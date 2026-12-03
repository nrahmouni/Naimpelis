# Ejercicio 4 — Haz testeable la capa de datos

**Archivo:** `codebase/src/services/api.ts`

## Enunciado
> "Queremos testear los componentes que usan este servicio sin hacer llamadas reales. Refactoriza para permitirlo."

## Qué evalúan
- Definir un PUERTO: `interface StudentsApi { list(): Promise<Student[]>; updateScore(id, score): Promise<void> }`
- `createHttpStudentsApi(fetcher)` como adaptador (inyecta fetch o wrapper)
- El hook/componente recibe la dependencia (prop o contexto) -> inversión de dependencias
- Tests con mock del puerto: éxito, error, loading

## Anti-patrón a evitar
- Llamar `vi.mock` en cada test sin abstraer: funciona pero no es arquitectura
