/**
 * @module utils/fuzzySearch
 * @description Dependency-free fuzzy ranking used by the global search surfaces
 * (MEJORA 61). Ranks catalog items with a diacritic-insensitive subsequence
 * matcher so "in tm" still finds "In Time" and a single typo ("in tiem") can
 * fall back to Damerau-Levenshtein scoring. No external dependencies.
 */

import {
  damerauLevenshteinDistance,
  normalizeSearchText,
} from '../shared/universalSearch';

export interface FuzzyResult<T> {
  item: T;
  score: number;
  /** Indices (on the normalized key) where the query characters matched. */
  matchedIndices?: number[];
}

export interface FuzzySearchOptions<T> {
  /** Optional popularity signal (higher = ranked first on ties). */
  getPopularity?: (item: T) => number | undefined;
  /** Hard minimum score. Non-matching items are dropped. Default 25. */
  minScore?: number;
}

interface MatchOutcome {
  score: number;
  matchedIndices: number[];
}

/**
 * Greedy subsequence match with word-boundary bonus and a full-token
 * Damerau-Levenshtein fallback so a 1-char typo still produces a match.
 */
function scoreSubsequenceMatch(normQuery: string, normKey: string): MatchOutcome | null {
  const compactKey = normKey.replace(/\s+/g, '');
  const compactQ = normQuery.replace(/\s+/g, '');

  // Fast path: the normalized query is an exact substring of the key.
  const subIdx = normKey.indexOf(normQuery);
  if (subIdx >= 0) {
    const atWordStart = subIdx === 0 || normKey[subIdx - 1] === ' ';
    const startsWith = subIdx === 0;
    let score = 1000 / (subIdx + 1) * (normKey.length / normQuery.length);
    if (startsWith) score += 250;
    if (atWordStart) score += 60;
    const matchedIndices: number[] = [];
    for (let i = 0; i < normQuery.length; i++) matchedIndices.push(subIdx + i);
    return { score, matchedIndices };
  }

  // Subsequence path: all query chars appear in order (skip whitespace in key).
  let qi = 0;
  let firstMatch = -1;
  let lastMatch = -1;
  const matchedIndices: number[] = [];
  for (let ki = 0; ki < normKey.length && qi < normQuery.length; ki++) {
    if (normKey[ki] === ' ') continue;
    if (normKey[ki] === normQuery[qi]) {
      if (firstMatch < 0) firstMatch = ki;
      lastMatch = ki;
      matchedIndices.push(ki);
      qi++;
    }
  }

  if (qi < normQuery.length) {
    // Typo fallback: one insertion/deletion/substitution/transposition.
    if (compactKey.length >= 3 && compactQ.length >= 3) {
      const maxDist = Math.max(1, Math.min(2, Math.floor(compactQ.length / 6)));
      const dist = damerauLevenshteinDistance(compactQ, compactKey, maxDist);
      if (dist <= maxDist) {
        const score = 520 - dist * 120 + (normKey.length / Math.max(compactQ.length, 1));
        return { score, matchedIndices };
      }
    }
    return null;
  }

  // Every query char matched. Reward compactness and word-boundary starts.
  const span = Math.max(1, lastMatch - firstMatch + 1);
  let score = (1000 / (firstMatch + 1)) * (normKey.length / span);
  if (firstMatch === 0) score += 250;
  const startsCompactWord = normKey
    .split(' ')
    .some((w) => w.startsWith(compactQ) || compactKey.startsWith(compactQ));
  if (startsCompactWord) score += 40;

  return { score, matchedIndices };
}

/**
 * Ranks `items` against `query` using diacritic-insensitive subsequence
 * matching. Score formula (MEJORA 61 spec):
 *   1000 / (posInKey + 1) * (keyLength / matchLength) + popularity * 0.1
 * plus word-boundary bonuses; typo queries fall back to Damerau-Levenshtein.
 * Results are sorted by descending score. Items that do not match at all are
 * excluded. An empty/whitespace query returns an empty list (callers decide
 * what to show), and an empty input array returns an empty array.
 */
export function fuzzySearch<T>(
  items: T[],
  query: string,
  getKey: (item: T) => string,
  options?: FuzzySearchOptions<T>
): FuzzyResult<T>[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const rawQuery = String(query || '').trim();
  if (!rawQuery) return [];

  const normQuery = normalizeSearchText(rawQuery);
  if (!normQuery) return [];
  const compactQuery = normQuery.replace(/\s+/g, '');

  const getPopularity = options?.getPopularity;
  const minScore = options?.minScore ?? 25;

  const out: FuzzyResult<T>[] = [];
  for (const item of items) {
    const rawKey = String(getKey(item) || '');
    const normKey = normalizeSearchText(rawKey);
    if (!normKey) continue;

    const match = scoreSubsequenceMatch(normQuery, normKey);
    if (!match || match.score < minScore) continue;

    const popularity = Number(getPopularity?.(item) || 0);
    const score = match.score + (Number.isFinite(popularity) && popularity > 0 ? popularity * 0.1 : 0);

    out.push({
      item,
      score,
      matchedIndices: match.matchedIndices.length > 0 ? match.matchedIndices : undefined,
    });
  }

  out.sort((a, b) => b.score - a.score);
  return out;
}

export default fuzzySearch;