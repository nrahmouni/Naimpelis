import { describe, expect, it } from 'vitest';
import {
  sanitizePlainText,
  sanitizeSafeUrl,
} from '../src/features/react-lab/utils/sanitize';
import {
  buildZipUint8Array,
  decodeProjectShareHash,
  encodeProjectShareHash,
} from '../src/features/react-lab/utils/zipExporter';
import {
  createEmptyLabState,
  generateRandomUserCode,
  mergeReactLabStates,
  migrateReactLabState,
  stripPrototypePollution,
  USER_CODE_REGEX,
} from '../src/shared/reactLabMerge';

describe('React Lab Sync CRDT Algebra, Security & Zip Export', () => {
  it('generateRandomUserCode produces valid crypto RTV-XXXX-XXXX codes', () => {
    for (let i = 0; i < 15; i += 1) {
      expect(generateRandomUserCode()).toMatch(USER_CODE_REGEX);
    }
  });

  it('CRDT mergeReactLabStates satisfies commutativity, associativity, idempotence, and tombstones', () => {
    const a = createEmptyLabState('RTV-AA11-BB22', 1000);
    a.notes['n1'] = { id: 'n1', title: 'Alpha', content: 'body1', updatedAt: 100 };
    a.notes['n2'] = { id: 'n2', title: 'Keep', content: 'body2', updatedAt: 500 };
    a.challengeProgress['fractions-number-line'] = {
      challengeId: 'fractions-number-line',
      passed: true,
      bestScore: 95,
      bestTimeMs: 80,
      attempts: 2,
      astWarnings: 1,
      astBlockers: 0,
      lastFiles: { 'App.tsx': 'codeA' },
      commits: [],
      updatedAt: 200,
    };

    const b = createEmptyLabState('RTV-AA11-BB22', 2000);
    b.tombstones = { 'note:n1': 300 };
    b.notes['n2'] = { id: 'n2', title: 'Keep Updated', content: 'body2-new', updatedAt: 600 };
    b.challengeProgress['fractions-number-line'] = {
      challengeId: 'fractions-number-line',
      passed: false,
      bestScore: 40,
      bestTimeMs: null,
      attempts: 1,
      astWarnings: 0,
      astBlockers: 1,
      lastFiles: { 'App.tsx': 'codeB' },
      commits: [],
      updatedAt: 150,
    };

    const c = createEmptyLabState('RTV-AA11-BB22', 1500);
    c.codeSmellsReviewed['sm-01'] = 999;
    c.studyPlan = { horizonDays: 7, completedTaskIds: ['sp-1'], updatedAt: 400 };

    // Commutativity: merge(A, B) === merge(B, A)
    const ab = mergeReactLabStates(a, b);
    const ba = mergeReactLabStates(b, a);
    expect(ab).toEqual(ba);
    expect(ab.notes['n1']).toBeUndefined(); // tombstone deleted n1 deterministically
    expect(ab.notes['n2'].title).toBe('Keep Updated');
    expect(ab.challengeProgress['fractions-number-line'].passed).toBe(true);
    expect(ab.challengeProgress['fractions-number-line'].bestScore).toBe(95);

    // Associativity: merge(merge(A, B), C) === merge(A, merge(B, C))
    const leftAssoc = mergeReactLabStates(ab, c);
    const rightAssoc = mergeReactLabStates(a, mergeReactLabStates(b, c));
    expect(leftAssoc).toEqual(rightAssoc);

    // Idempotence: merge(X, X) === X
    expect(mergeReactLabStates(leftAssoc, leftAssoc)).toEqual(leftAssoc);
  });

  it('stripPrototypePollution and migrateReactLabState preserve legacy data while dropping dangerous keys', () => {
    const rawJson = JSON.parse(
      '{"userCode":"RTV-TEST-9999","__proto__":{"polluted":true},"notes":{"n1":{"id":"n1","title":"T","content":"C","updatedAt":10}}}'
    ) as unknown;
    const stripped = stripPrototypePollution(rawJson) as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(stripped, '__proto__')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    const migrated = migrateReactLabState(rawJson, 'RTV-FALL-BACK');
    expect(migrated.userCode).toBe('RTV-TEST-9999');
    expect(migrated.notes['n1'].title).toBe('T');
  });

  it('sanitizes XSS payloads in plain text and dangerous URL schemes', () => {
    expect(sanitizePlainText('<script>alert(1)</script>Hola <img src=x onerror=alert(1)>mundo')).toBe(
      'Hola mundo'
    );
    expect(sanitizeSafeUrl('javascript:alert(1)')).toBe('#blocked');
    expect(sanitizeSafeUrl('data:text/html,<script>alert(1)</script>')).toBe('#blocked');
    expect(sanitizeSafeUrl('https://example.com/docs')).toBe('https://example.com/docs');
  });

  it('builds valid PKZIP archive bytes and lossless #project= share hash', () => {
    const files = {
      'App.tsx': 'export default function App() { return null; }',
      'domain/calc.ts': 'export const add = (a: number, b: number) => a + b;',
    };
    const zipBytes = buildZipUint8Array([
      { path: 'src/App.tsx', content: files['App.tsx'] },
      { path: 'src/domain/calc.ts', content: files['domain/calc.ts'] },
    ]);
    // Local file header PK\x03\x04
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
    expect(zipBytes[2]).toBe(0x03);
    expect(zipBytes[3]).toBe(0x04);

    const hash = encodeProjectShareHash('fractions-number-line', files);
    expect(hash.startsWith('#project=')).toBe(true);
    const decoded = decodeProjectShareHash(hash);
    expect(decoded).toEqual({ challengeId: 'fractions-number-line', files });
  });
});
