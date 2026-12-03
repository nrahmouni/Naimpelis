export type CartItem = { id: string; name: string; points: number };
export type Coupon = 'MATH10' | null;
export type CartState = { items: CartItem[]; coupon: Coupon };

export type CartAction =
  | { type: 'add'; item: CartItem }
  | { type: 'remove'; id: string }
  | { type: 'applyCoupon'; code: string };

export const MAX_ITEMS = 5;

export function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'add': {
      if (state.items.length >= MAX_ITEMS) return state; // regla: límite
      if (state.items.some((i) => i.id === action.item.id)) return state; // sin duplicados
      return { ...state, items: [...state.items, action.item] };
    }
    case 'remove':
      return { ...state, items: state.items.filter((i) => i.id !== action.id) };
    case 'applyCoupon':
      return { ...state, coupon: action.code === 'MATH10' ? 'MATH10' : state.coupon };
    default: {
      // Exhaustividad: si añades una acción, TS fuerza tratarla aquí
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}
