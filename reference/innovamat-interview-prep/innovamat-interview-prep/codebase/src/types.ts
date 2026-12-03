export type Student = {
  id: number;
  name: string;
  grade: string; // ej: "1st", "2nd" (grado en primaria)
  score: number; // 0-100
  hasSpecialNeeds: boolean;
};

export type ActivityStatus = 'idle' | 'loading' | 'error' | 'success';
