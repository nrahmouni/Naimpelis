import { useReducer } from 'react';
import { cartReducer, type CartItem } from './cartReducer';
import { getTotal } from './getTotal';

const catalog: CartItem[] = [
  { id: 'a1', name: 'Sumas', points: 30 },
  { id: 'a2', name: 'Fracciones', points: 60 },
  { id: 'a3', name: 'Geometría', points: 50 },
];

export function Cart() {
  const [state, dispatch] = useReducer(cartReducer, { items: [], coupon: null });

  return (
    <div>
      <h2>Carrito de actividades</h2>
      {catalog.map((item) => (
        <button key={item.id} onClick={() => dispatch({ type: 'add', item })}>
          Añadir {item.name}
        </button>
      ))}
      <ul>
        {state.items.map((i) => (
          <li key={i.id}>
            {i.name} ({i.points})
            <button onClick={() => dispatch({ type: 'remove', id: i.id })}>Quitar</button>
          </li>
        ))}
      </ul>
      <button onClick={() => dispatch({ type: 'applyCoupon', code: 'MATH10' })}>
        Aplicar MATH10
      </button>
      <p>Total: {getTotal(state)} pts</p>
    </div>
  );
}
