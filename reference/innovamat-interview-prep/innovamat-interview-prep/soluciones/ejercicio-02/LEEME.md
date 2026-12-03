# Ejercicio 2 — Cómo se resuelve

## Pasos en la entrevista
1. Lee el componente entero y enumera responsabilidades (voz alta):
   estado, reglas de negocio (puntos/insignias/media), formulario, render.
2. Extrae reglas de negocio a funciones puras (`pointsFor`, `badgesFor`) -> testeables.
3. Extrae lógica de estado a `useStudentDashboard`.
4. **Elimina el useEffect de insignias**: se calculan derivadas (menos bugs, menos renders).
5. El componente queda: formulario + llamadas al hook + JSX con subcomponentes.

## Gancho arquitectónico que valorarán
- "Las insignias son un estado derivado de `points`; guardarlas en estado me crea un efecto
de sincronización, que es una fuente clásica de bugs."
- "La media ya la calculaba derivada: consistente con el mismo criterio."

## Antes / después
| Antes | Después |
|-------|---------|
| 1 componente ~90 líneas, 5 useState, 1 useEffect frágil | hook tipado + funciones puras + JSX delegado |
| Lógica imposible de testear sin DOM | Reglas testeadas sin renderizar nada |
