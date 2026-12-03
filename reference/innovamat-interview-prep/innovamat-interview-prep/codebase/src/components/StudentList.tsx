import { useState } from 'react';
import type { Student } from '../types';

const students: Student[] = [
  { id: 1, name: 'Martina', grade: '1st', score: 82, hasSpecialNeeds: false },
  { id: 2, name: 'Pol', grade: '1st', score: 45, hasSpecialNeeds: true },
  { id: 3, name: 'Jana', grade: '2nd', score: 91, hasSpecialNeeds: false },
  { id: 4, name: 'Nil', grade: '2nd', score: 67, hasSpecialNeeds: false },
  { id: 5, name: 'Bruna', grade: '3rd', score: 73, hasSpecialNeeds: true },
];

// EJERCICIO 1: añade un buscador por nombre.
// El estado actual "items" es innecesario (los datos no cambian).
export function StudentList() {
  const [items, setItems] = useState<Student[]>(students);

  return (
    <div>
      <h2>Alumnos</h2>
      <ul>
        {items.map((s) => (
          <li key={s.id}>
            {s.name} — {s.grade} — {s.score} pts
          </li>
        ))}
      </ul>
    </div>
  );
}
