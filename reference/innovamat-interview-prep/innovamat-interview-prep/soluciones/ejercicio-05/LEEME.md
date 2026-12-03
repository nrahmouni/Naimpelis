# Ejercicio 5 — Cómo se resuelve

1. Ejecuta el test: falla en "NUNCA baja de 0".
2. Lee el fallo ANTES de tocar nada: el test protege una REGLA DE NEGOCIO.
3. Conclusión: el bug está en el componente (CounterBuggy permite -1), NO en el test.
4. Fix: clamp con `Math.max(0, c - 1)` y forma funcional del setter.

## En la entrevista, di esto en voz alta
- "El test documenta una regla de negocio; debilitarlo sería perder esa protección."
- "Arreglo el código, no el test."
- "Además aprovecho para usar la forma funcional de setState (evita stale closures)."
