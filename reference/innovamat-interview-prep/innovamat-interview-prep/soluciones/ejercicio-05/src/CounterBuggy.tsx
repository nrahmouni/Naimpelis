import { useState } from 'react';

// VERSIÓN CON BUG: permite bajar de 0, rompiendo la regla de negocio.
export function CounterBuggy() {
  const [count, setCount] = useState(0);
  return (
    <div>
      <span data-testid="count">{count}</span>
      <button onClick={() => setCount(count + 1)}>+</button>
      <button onClick={() => setCount(count - 1)}>-</button>
    </div>
  );
}
