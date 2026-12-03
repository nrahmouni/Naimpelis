import type { Student } from '../types';

// PUERTO: lo que la app necesita (contrato de negocio)
export interface StudentsApi {
  list(): Promise<Student[]>;
  updateScore(id: number, score: number): Promise<void>;
}

// ADAPTADOR HTTP: implementa el puerto con fetch
export function createHttpStudentsApi(baseUrl: string, fetcher: typeof fetch = fetch): StudentsApi {
  return {
    async list() {
      const res = await fetcher(baseUrl + '/students');
      if (!res.ok) throw new Error('Failed to fetch students: ' + res.status);
      return res.json() as Promise<Student[]>;
    },
    async updateScore(id, score) {
      const res = await fetcher(baseUrl + '/students/' + id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score }),
      });
      if (!res.ok) throw new Error('Failed to update score');
    },
  };
}

// FAKE para tests/desarrollo: misma interfaz, sin red
export function createFakeStudentsApi(data: Student[]): StudentsApi {
  let students = data;
  return {
    async list() {
      return students;
    },
    async updateScore(id, score) {
      students = students.map((s) => (s.id === id ? { ...s, score } : s));
    },
  };
}
