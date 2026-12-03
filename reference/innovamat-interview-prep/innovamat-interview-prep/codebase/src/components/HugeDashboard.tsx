import { useEffect, useState } from 'react';

// EJERCICIO 2: este componente hace DE TODO.
// Refactoriza: separa lógica (custom hook), subcomponentes y
// extrae las reglas de negocio a funciones puras testeables.
export function HugeDashboard() {
  const [points, setPoints] = useState(0);
  const [activities, setActivities] = useState(0);
  const [badges, setBadges] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [grade, setGrade] = useState('1st');
  const [history, setHistory] = useState<number[]>([]);

  useEffect(() => {
    if (points >= 100 && !badges.includes('centurion')) {
      setBadges([...badges, 'centurion']);
    }
    if (points >= 500 && !badges.includes('half-thousand')) {
      setBadges([...badges, 'half-thousand']);
    }
  }, [points, badges]);

  const addActivity = (difficulty: 'easy' | 'medium' | 'hard') => {
    let gained = 0;
    if (difficulty === 'easy') gained = 5;
    if (difficulty === 'medium') gained = 12;
    if (difficulty === 'hard') gained = 25;
    setPoints(points + gained);
    setActivities(activities + 1);
    setHistory([...history, gained]);
  };

  const reset = () => {
    setPoints(0);
    setActivities(0);
    setBadges([]);
    setHistory([]);
  };

  const avg = history.length > 0
    ? history.reduce((a, b) => a + b, 0) / history.length
    : 0;

  return (
    <div>
      <h1>Dashboard alumno</h1>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre" />
      <select value={grade} onChange={(e) => setGrade(e.target.value)}>
        <option value="1st">1st</option>
        <option value="2nd">2nd</option>
        <option value="3rd">3rd</option>
      </select>
      <p>Nombre: {name} ({grade})</p>
      <p>Puntos: {points} | Actividades: {activities} | Media: {avg.toFixed(1)}</p>
      <button onClick={() => addActivity('easy')}>Fácil (+5)</button>
      <button onClick={() => addActivity('medium')}>Media (+12)</button>
      <button onClick={() => addActivity('hard')}>Difícil (+25)</button>
      <button onClick={reset}>Reset</button>
      <p>Insignias: {badges.join(', ') || 'ninguna'}</p>
      <ul>
        {history.map((h, i) => <li key={i}>Actividad {i + 1}: +{h}</li>)}
      </ul>
    </div>
  );
}
