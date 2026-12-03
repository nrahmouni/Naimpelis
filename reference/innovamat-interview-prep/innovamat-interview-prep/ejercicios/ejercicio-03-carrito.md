# Ejercicio 3 — Carrito / puntos con reglas de negocio

## Enunciado
> "Implementa un carrito de actividades con reglas: máx. 5 ítems; si el total supera 100 pts aplica un 10% de descuento; cupón 'MATH10' resta 10 pts. Usa useReducer y modela el estado con tipos."

## Qué evalúan
- `useReducer` + acciones como UNION DISCRIMINADA:
  `{ type: 'add'; id: string } | { type: 'remove'; id: string } | { type: 'applyCoupon'; code: string }`
- El reducer puro y testeable SIN React
- Cálculo del total como función pura `getTotal(cart, coupon)`
- Tests: añadir, límite 5, descuento, cupón inválido

## Entregable
- `src/cart/cartReducer.ts` (puro, sin React)
- `src/cart/getTotal.ts` (puro)
- `src/components/Cart.tsx`
- `tests/cartReducer.test.ts` (sin renderizar nada: pura lógica)

## Frase ganadora
- "El reducer es puro: lo testeo sin montar componentes"
