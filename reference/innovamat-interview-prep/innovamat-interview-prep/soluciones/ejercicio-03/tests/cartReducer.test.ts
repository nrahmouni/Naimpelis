import { cartReducer, MAX_ITEMS, type CartItem, type CartState } from '../src/cartReducer';
import { getTotal } from '../src/getTotal';

const item = (id: string, points = 10): CartItem => ({ id, name: id, points });
const initial: CartState = { items: [], coupon: null };

describe('cartReducer (puro, sin React)', () => {
  it('añade un ítem', () => {
    const s = cartReducer(initial, { type: 'add', item: item('a') });
    expect(s.items).toHaveLength(1);
  });

  it('respeta el límite de ' + MAX_ITEMS + ' ítems', () => {
    let s = initial;
    for (let i = 0; i < MAX_ITEMS + 2; i++) {
      s = cartReducer(s, { type: 'add', item: item(String(i)) });
    }
    expect(s.items).toHaveLength(MAX_ITEMS);
  });

  it('no añade duplicados', () => {
    let s = cartReducer(initial, { type: 'add', item: item('a') });
    s = cartReducer(s, { type: 'add', item: item('a') });
    expect(s.items).toHaveLength(1);
  });

  it('ignora cupones inválidos', () => {
    const s = cartReducer(initial, { type: 'applyCoupon', code: 'FAKE' });
    expect(s.coupon).toBeNull();
  });
});

describe('getTotal (reglas de negocio)', () => {
  it('sin descuento por debajo de 100', () => {
    expect(getTotal({ items: [item('a', 50), item('b', 40)], coupon: null })).toBe(90);
  });

  it('aplica 10% al superar 100', () => {
    expect(getTotal({ items: [item('a', 60), item('b', 60)], coupon: null })).toBe(108);
  });

  it('cupón MATH10 resta 10 y nunca baja de 0', () => {
    expect(getTotal({ items: [item('a', 5)], coupon: 'MATH10' })).toBe(0);
  });
});
