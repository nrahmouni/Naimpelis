# Ejercicio 1 — Filtro/buscador sobre código existente

**Archivo:** `codebase/src/components/StudentList.tsx`

## Enunciado (tal como te lo pueden dar)
> "Añade un buscador por nombre a la lista de alumnos. No rompas nada existente."

## Qué evalúan
- Lees el componente ANTES de escribir
- El estado `items`/`setItems` es innecesario: los datos no cambian -> solo estado derivado
- Filtrado derivado de `useState<string>('')`, NO duplicando arrays
- Keys correctas, caso insensible (`toLowerCase`)

## Entregable mínimo
- Input controlado + lista filtrada
- (Extra) filtro por grado
- (Extra) `useMemo` si justificas por qué

## Pistas
- Pregunta en voz alta: "¿este estado es fuente de verdad o derivado?"
- Frase ganadora: "voy a derivar el filtro del estado en lugar de copiar el array"
