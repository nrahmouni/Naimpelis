# Prep Entrevista Innovamat — React + TypeScript

Repo de práctica para la prueba técnica (3h presencial): implementar una funcionalidad
sobre código existente, refactorizar aplicando arquitectura, y usar agentes de IA.

## Cómo usarlo

1. `cd codebase && npm install`
2. Lee `codebase/src` SIN mirar soluciones. Es código "de entrevista": funciona pero está mal organizado.
3. Resuelve los 5 ejercicios de `ejercicios/` en orden.
4. Compara con `soluciones/` (cada una incluye tests de ejemplo).
5. Estudia con `checklist-estudio.md`.

## Los 5 ejercicios

| # | Ejercicio | Qué evalúa |
|---|-----------|------------|
| 1 | Añadir filtro/buscador a una lista | Leer código ajeno, estado derivado, performance |
| 2 | Refactorizar un componente gigante | SOLID, separación UI/lógica, custom hooks |
| 3 | Carrito con reglas de negocio | useReducer, unión discriminada, tests |
| 4 | Hacer testeable una llamada a API | Inyección de dependencias, mocks |
| 5 | Arreglar un test roto | Depuración, qué protege el test |

## Regla de oro durante la prueba real

Lee primero el código y los tests existentes. No rompas contratos públicos.
