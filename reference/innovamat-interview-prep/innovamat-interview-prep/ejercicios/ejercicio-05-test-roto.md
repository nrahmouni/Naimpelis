# Ejercicio 5 — El test roto

## Enunciado
> "Un compañero cambió el componente y ahora este test falla. Explícalo y arréglalo SIN debilitar el test."

**Archivo:** `soluciones/ejercicio-05/tests/counter.test.ts` (y el componente que describe)

## Qué evalúan
- Leer el fallo y entender QUÉ protegía el test
- No cambiar el test a "lo que pasa ahora" sin más
- Explicar en voz alta el comportamiento esperado

## Pistas
- El test espera que el contador NUNCA baje de 0 (regla de negocio)
- Si el código rompe esa regla, se arregla el CÓDIGO, no el test
