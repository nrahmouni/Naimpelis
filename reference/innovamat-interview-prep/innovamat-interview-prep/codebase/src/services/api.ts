import type { Student } from '../types';

// EJERCICIO 4: este servicio es un singleton con fetch incrustado.
// Hazlo testeable: define una interfaz/puerto y permite inyectar
// el fetcher (o el servicio) en el hook/componente.
const BASE_URL = 'https://api.example.com';

export async function fetchStudents(): Promise<Student[]> {
  const res = await fetch(BASE_URL + '/students');
  if (!res.ok) throw new Error('Failed to fetch students: ' + res.status);
  return res.json();
}

export async function updateScore(id: number, score: number): Promise<void> {
  const res = await fetch(BASE_URL + '/students/' + id, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ score }),
  });
  if (!res.ok) throw new Error('Failed to update score');
}
