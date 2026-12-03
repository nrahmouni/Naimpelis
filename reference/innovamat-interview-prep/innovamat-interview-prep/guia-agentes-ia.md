# Guía rápida: usar agentes de IA en la prueba (y que note que sabes)

## Estructura de prompt ganadora
1. CONTEXTO: pega el archivo exacto que vas a modificar
2. REGLA DE NEGOCIO: qué debe hacer, con ejemplos de entrada/salida
3. RESTRICCIONES: "no cambies la firma pública", "no añadas dependencias",
   "respeta el estilo existente (hooks, tipos)"
4. FORMATO: "devuélveme solo el código + 2 tests con Vitest"

## Ejemplo real
> Aquí está src/cart/cartReducer.ts. Necesito añadir la acción `clear`
> que vacía el carrito. No cambies las acciones existentes ni sus tipos.
> Dame el reducer actualizado y un test que añada ítems, ejecute `clear`
> y verifique que items queda vacío.

## Errores típicos (no los cometas)
- Pegar TODO el repo: el agente alucina más. Contexto mínimo + preciso.
- Aceptar código sin correr tests
- Pedir "refactoriza todo" en un prompt: pide pasos pequeños
- No revisar tipos: `any` es tu enemigo en esta empresa (sede TS dura)

## Frases que suman puntos (dílas en voz alta)
- "Lo valido con los tests existentes antes de integrarlo"
- "Le pido los tests junto al código para poder verificarlo"
- "Si el agente se equivoca, reduzco el scope del prompt"

## Checklist de validación del output del agente
- [ ] Compila (`tsc --noEmit`)
- [ ] Tests existentes siguen verdes
- [ ] Sin `any` / `@ts-ignore` nuevos
- [ ] Tipos públicos sin cambios incompatibles
- [ ] Entiendo CADA línea que acepto (te pueden preguntar)
