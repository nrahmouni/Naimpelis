import { useState } from 'react';

// VERSIÓN CORREGIDA: clamp en 0 (regla de negocio) + forma funcional del setter.
export function Counter() {
  const [count, setCount] = useState(0);
  return (
    <div>
      <span data-testid="count">{count}</span>
      <button onClick={() => setCount((c) => c + 1)}>+</button>
      <button onClick={() => setCount((c) => Math.max(0, c - 1))}>-</button>
    </div>
  );
}
