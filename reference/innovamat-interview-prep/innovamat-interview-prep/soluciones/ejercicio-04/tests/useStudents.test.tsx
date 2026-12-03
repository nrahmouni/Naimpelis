import { renderHook, waitFor } from '@testing-library/react';
import { useStudents } from '../src/useStudents';
import { createFakeStudentsApi } from '../src/api';
import type { Student } from '../types';

const data: Student[] = [{ id: 1, name: 'Martina', grade: '1st', score: 82, hasSpecialNeeds: false }];

describe('useStudents con puerto inyectado', () => {
  it('carga alumnos (success)', async () => {
    const api = createFakeStudentsApi(data);
    const { result } = renderHook(() => useStudents(api));
    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.students).toHaveLength(1);
  });

  it('maneja errores del servicio', async () => {
    const api = {
      list: () => Promise.reject(new Error('red caída')),
      updateScore: () => Promise.resolve(),
    };
    const { result } = renderHook(() => useStudents(api));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toBe('red caída');
  });
});
