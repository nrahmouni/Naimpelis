import { useMemo, useState } from 'react';

// Reglas de negocio como funciones PURAS (testeables sin React)
export function pointsFor(difficulty: 'easy' | 'medium' | 'hard'): number {
  switch (difficulty) {
    case 'easy': return 5;
    case 'medium': return 12;
    case 'hard': return 25;
  }
}

export function badgesFor(points: number): string[] {
  const badges: string[] = [];
  if (points >= 100) badges.push('centurion');
  if (points >= 500) badges.push('half-thousand');
  return badges;
}

export function useStudentDashboard() {
  const [points, setPoints] = useState(0);
  const [activities, setActivities] = useState(0);
  const [history, setHistory] = useState<number[]>([]);

  // Insignias y media DERIVADAS: sin useEffect, sin estado extra
  const badges = useMemo(() => badgesFor(points), [points]);
  const avg = history.length > 0 ? history.reduce((a, b) => a + b, 0) / history.length : 0;

  const addActivity = (difficulty: 'easy' | 'medium' | 'hard') => {
    const gained = pointsFor(difficulty);
    setPoints((p) => p + gained);
    setActivities((a) => a + 1);
    setHistory((h) => [...h, gained]);
  };

  const reset = () => {
    setPoints(0);
    setActivities(0);
    setHistory([]);
  };

  return { points, activities, history, badges, avg, addActivity, reset };
}
