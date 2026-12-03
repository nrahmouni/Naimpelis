import { useMemo, useState } from 'react';
import type { Student } from '../types';

const students: Student[] = [
  { id: 1, name: 'Martina', grade: '1st', score: 82, hasSpecialNeeds: false },
  { id: 2, name: 'Pol', grade: '1st', score: 45, hasSpecialNeeds: true },
  { id: 3, name: 'Jana', grade: '2nd', score: 91, hasSpecialNeeds: false },
  { id: 4, name: 'Nil', grade: '2nd', score: 67, hasSpecialNeeds: false },
  { id: 5, name: 'Bruna', grade: '3rd', score: 73, hasSpecialNeeds: true },
];

export function StudentList() {
  const [query, setQuery] = useState('');

  // Estado DERIVADO: no se guarda, se calcula.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => s.name.toLowerCase().includes(q));
  }, [query]);

  return (
    <div>
      <h2>Alumnos</h2>
      <input
        aria-label="Buscar alumno"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar por nombre..."
      />
      <ul>
        {visible.map((s) => (
          <li key={s.id}>
            {s.name} — {s.grade} — {s.score} pts
          </li>
        ))}
      </ul>
      {visible.length === 0 && <p>Sin resultados</p>}
    </div>
  );
}
