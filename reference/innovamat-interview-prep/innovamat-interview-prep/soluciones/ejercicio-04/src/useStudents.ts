import { useEffect, useState } from 'react';
import type { StudentsApi } from './api';
import type { Student } from '../types';

type Status = 'idle' | 'loading' | 'error' | 'success';

// La dependencia (StudentsApi) se INYECTA: el hook no sabe de fetch.
export function useStudents(api: StudentsApi) {
  const [status, setStatus] = useState<Status>('idle');
  const [students, setStudents] = useState<Student[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    api.list()
      .then((data) => {
        if (cancelled) return;
        setStudents(data);
        setStatus('success');
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setError(e.message);
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  return { status, students, error };
}
