import type { CartState } from './cartReducer';

export function getSubtotal(state: CartState): number {
  return state.items.reduce((acc, i) => acc + i.points, 0);
}

// Reglas: >100 pts => 10% descuento; cupón MATH10 => -10 pts (mínimo 0)
export function getTotal(state: CartState): number {
  const subtotal = getSubtotal(state);
  const withDiscount = subtotal > 100 ? subtotal * 0.9 : subtotal;
  const withCoupon = state.coupon === 'MATH10' ? withDiscount - 10 : withDiscount;
  return Math.max(0, withCoupon);
}
