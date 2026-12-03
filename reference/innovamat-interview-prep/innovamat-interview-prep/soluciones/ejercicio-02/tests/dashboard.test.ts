import { renderHook, act } from '@testing-library/react';
import { pointsFor, badgesFor, useStudentDashboard } from '../src/useStudentDashboard';

describe('reglas de negocio (puras)', () => {
  it('puntos por dificultad', () => {
    expect(pointsFor('easy')).toBe(5);
    expect(pointsFor('medium')).toBe(12);
    expect(pointsFor('hard')).toBe(25);
  });

  it('insignias derivadas de puntos', () => {
    expect(badgesFor(50)).toEqual([]);
    expect(badgesFor(120)).toEqual(['centurion']);
    expect(badgesFor(600)).toEqual(['centurion', 'half-thousand']);
  });
});

describe('useStudentDashboard (hook)', () => {
  it('suma puntos y actividades', () => {
    const { result } = renderHook(() => useStudentDashboard());
    act(() => result.current.addActivity('medium'));
    expect(result.current.points).toBe(12);
    expect(result.current.activities).toBe(1);
    expect(result.current.avg).toBe(12);
  });

  it('reset vuelve a cero', () => {
    const { result } = renderHook(() => useStudentDashboard());
    act(() => {
      result.current.addActivity('hard');
      result.current.reset();
    });
    expect(result.current.points).toBe(0);
  });
});
