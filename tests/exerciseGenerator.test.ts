import { describe, it, expect } from 'vitest';
import {
  CATEGORY_CONFIG,
  TOTAL_SHORT_EXERCISES,
  generateShortExercise,
  getAllShortExercises,
  getAllShortExercisesForCategory,
  getShortExerciseById,
  type ShortExerciseCategory,
} from '../src/features/react-lab/engine/exerciseGenerator';

describe('Deterministic Seeded Short-Exercise Generator', () => {
  it('genera exactamente 370 variantes deterministas distribuidas en 10 categorías', () => {
    const categories = Object.keys(CATEGORY_CONFIG) as ShortExerciseCategory[];
    expect(categories).toHaveLength(10);

    const expectedCounts: Record<ShortExerciseCategory, number> = {
      typescript: 50,
      'react-hooks': 40,
      debugging: 40,
      testing: 40,
      algorithms: 40,
      refactoring: 40,
      architecture: 30,
      asynchrony: 30,
      'code-review': 30,
      'accessibility-security': 30,
    };

    let calculatedTotal = 0;
    for (const cat of categories) {
      expect(CATEGORY_CONFIG[cat].count).toBe(expectedCounts[cat]);
      const list = getAllShortExercisesForCategory(cat);
      expect(list).toHaveLength(expectedCounts[cat]);
      calculatedTotal += list.length;
    }

    expect(calculatedTotal).toBe(TOTAL_SHORT_EXERCISES);
    expect(calculatedTotal).toBe(370);
  });

  it('garantiza unicidad absoluta de IDs en las 370 variantes', () => {
    const all = getAllShortExercises();
    expect(all).toHaveLength(370);

    const seenIds = new Set<string>();
    for (const ex of all) {
      expect(seenIds.has(ex.id)).toBe(false);
      seenIds.add(ex.id);

      expect(ex.title).toBeTruthy();
      expect(ex.description).toBeTruthy();
      expect(ex.testFile).toBe('suite.test.ts');
      expect(Object.keys(ex.starterFiles).length).toBeGreaterThan(0);
      expect(Object.keys(ex.solutionFiles).length).toBeGreaterThan(0);
      expect(ex.evaluationCriteria.length).toBeGreaterThan(0);
      expect(ex.hints.length).toBeGreaterThan(0);
      expect(ex.rubric.length).toBeGreaterThan(0);
    }
  });

  it('reproduce idénticos ejercicios para la misma semilla (determinismo estricto)', () => {
    const run1 = generateShortExercise('typescript', 12);
    const run2 = generateShortExercise('typescript', 12);

    expect(run1.seed).toBe(run2.seed);
    expect(run1.id).toBe(run2.id);
    expect(run1.title).toBe(run2.title);
    expect(run1.starterFiles).toEqual(run2.starterFiles);
    expect(run1.solutionFiles).toEqual(run2.solutionFiles);
  });

  it('resuelve ejercicios por ID con getShortExerciseById', () => {
    const found = getShortExerciseById('hooks-v5');
    expect(found).toBeDefined();
    expect(found?.category).toBe('react-hooks');
    expect(found?.variantIndex).toBe(5);

    const invalid = getShortExerciseById('unknown-v999');
    expect(invalid).toBeUndefined();
  });
});
