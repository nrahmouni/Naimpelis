import { describe, expect, it } from 'vitest';
import { fuzzySearch } from '../src/utils/fuzzySearch';

interface TitleItem {
  id: string;
  title: string;
  popularity?: number;
}

const TITLES: TitleItem[] = [
  { id: 'in-time', title: 'In Time', popularity: 62 },
  { id: 'batalla-en-el-oksigeno', title: 'Batalla en el Oxygeno', popularity: 40 },
  { id: 'el-caballero-oscuro', title: 'El Caballero Oscuro', popularity: 90 },
  { id: 'interestelar', title: 'Interestelar', popularity: 95 },
];

describe('fuzzySearch (MEJORA 61)', () => {
  it('ranks an exact (normalized) match first', () => {
    const results = fuzzySearch(TITLES, 'In Time', (t) => t.title);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].item.id).toBe('in-time');
    expect(results[0].score).toBeGreaterThan(0);
  });

  it('matches diacritic-insensitive subsequences with early positions winning', () => {
    const results = fuzzySearch(TITLES, 'btlo', (t) => t.title);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].item.id).toBe('batalla-en-el-oksigeno');
    // Accents/diacritics are normalized away on both sides.
    const accented = fuzzySearch(
      [{ id: 'acc', title: 'Ciència de Datos', popularity: 0 }],
      'ciencia',
      (t) => t.title
    );
    expect(accented.length).toBeGreaterThan(0);
    const accentedKey = fuzzySearch(
      [{ id: 'acc', title: 'Amélie', popularity: 0 }],
      'amelie',
      (t) => t.title
    );
    expect(accentedKey.length).toBeGreaterThan(0);
    // Subsequence across word boundaries only matches that title.
    const spread = fuzzySearch(TITLES, 'bato', (t) => t.title);
    expect(spread.some((r) => r.item.id === 'batalla-en-el-oksigeno')).toBe(true);
    expect(spread[0].item.id).toBe('batalla-en-el-oksigeno');
    // "batalla" is the first word: earlier match position must outrank later ones.
    const early = fuzzySearch(
      [{ id: 'x', title: 'Batalla', popularity: 0 }, { id: 'y', title: 'La Batalla', popularity: 0 }],
      'batalla',
      (t) => t.title
    );
    expect(early[0].item.id).toBe('x');
  });

  it('tolerates a single-char typo via Damerau-Levenshtein fallback', () => {
    // "interestelae" is one transposition away from "interestelar".
    const typo = fuzzySearch([{ id: 'int', title: 'Interestelar', popularity: 10 }], 'interestelae', (t) => t.title);
    expect(typo.some((r) => r.item.id === 'int')).toBe(true);
    // A far-away title never matches a short typo query.
    const unrelated = fuzzySearch(TITLES, 'interestelaa', (t) => t.title);
    expect(unrelated.some((r) => r.item.id === 'el-caballero-oscuro')).toBe(false);
  });

  it('returns an empty list for an empty/whitespace query', () => {
    expect(fuzzySearch(TITLES, '', (t) => t.title)).toEqual([]);
    expect(fuzzySearch(TITLES, '   ', (t) => t.title)).toEqual([]);
  });

  it('returns an empty list for an empty item array and sorts by descending score', () => {
    expect(fuzzySearch([], 'in time', (t) => t.title)).toEqual([]);
    const results = fuzzySearch(TITLES, 'el', (t) => t.title);
    expect(results.length).toBeGreaterThan(1);
    for (let i = 1; i < results.length; i++) {
      expect(results[i - 1].score).toBeGreaterThanOrEqual(results[i].score);
    }
  });

  it('applies the popularity tie-breaker (* 0.1) and reports matchedIndices', () => {
    const items = [
      { id: 'a', title: 'El Origen', popularity: 0 },
      { id: 'b', title: 'El Origen', popularity: 500 },
    ];
    const results = fuzzySearch(items, 'el origen', (t) => t.title, {
      getPopularity: (t) => t.popularity,
    });
    expect(results).toHaveLength(2);
    expect(results[0].item.id).toBe('b');
    expect(results[0].score - results[1].score).toBeCloseTo(50, 0);
    expect(results[0].matchedIndices).toBeDefined();
    expect(results[0].matchedIndices!.length).toBeGreaterThan(0);
  });
});