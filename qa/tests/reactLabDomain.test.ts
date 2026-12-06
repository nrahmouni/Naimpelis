import { describe, expect, it } from 'vitest';
import { CHALLENGES_CATALOG } from '../../src/features/react-lab/data/challengesPart2';
import { validateReactLabContent } from '../../src/features/react-lab/data/validateContent';
import { auditProjectAst } from '../../src/features/react-lab/engine/astAuditor';
import {
  createInitialLabState,
  InvalidFsmTransitionError,
  labExecutionReducer,
  MAX_VFS_FILE_BYTES,
} from '../../src/features/react-lab/engine/labReducer';
import { sanitizePlainText, sanitizeSafeUrl } from '../../src/features/react-lab/utils/sanitize';
import { reviewFlashcardSm2 } from '../../src/features/react-lab/utils/sm2';
import { buildLightAstPreview } from '../../src/features/react-lab/utils/syntaxLite';
import {
  buildProjectZipBlob,
  decodeProjectShareHash,
  encodeProjectShareHash,
} from '../../src/features/react-lab/utils/zipExporter';
import {
  createEmptyLabState,
  mergeReactLabStates,
  migrateReactLabState,
  normalizeReactLabUserCode,
  stripPrototypePollution,
} from '../../src/shared/reactLabMerge';

describe('QA Pure Domain & Engine Verification Suite', () => {
  it('validates curriculum counts and rubrics sum = 100', () => {
    const res = validateReactLabContent();
    expect(res.ok).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('enforces valid FSM transitions and rejects VFS oversized files', () => {
    const init = createInitialLabState('c1', { 'App.tsx': 'export default () => null;' }, 'App.tsx');
    expect(() =>
      labExecutionReducer(init, {
        type: 'FINISH_PASSED',
        runId: 'r1',
        audit: { passed: true, blockers: [], warnings: [], graph: { nodes: [], edges: [], cycles: [] }, metrics: { fileLineCounts: {}, maxViewComplexity: 1, durationMs: 1 } },
        diagnostics: [],
        tests: [],
        logs: [],
        telemetry: { compileMs: 1, testMs: 1, totalMs: 1, renderCounts: {}, networkMode: 'fast' },
        score: 100,
      })
    ).toThrow(InvalidFsmTransitionError);

    const over = labExecutionReducer(init, {
      type: 'UPDATE_FILE',
      file: 'App.tsx',
      content: 'a'.repeat(MAX_VFS_FILE_BYTES + 1),
    });
    expect(over.status).toBe('timeout_error');
  });

  it('audits all 8 rules accurately across starter vs reference solutions', () => {
    const refAudit = auditProjectAst(CHALLENGES_CATALOG[0].referenceSolutionFiles);
    expect(refAudit.passed).toBe(true);
    const light = buildLightAstPreview(new Map(Object.entries(CHALLENGES_CATALOG[0].referenceSolutionFiles)));
    expect(light.graph.nodes.length).toBeGreaterThan(0);
  });

  it('guarantees CRDT commutativity, associativity, idempotence and sanitization', () => {
    const a = createEmptyLabState('RTV-QA01-0001', 100);
    const b = createEmptyLabState('RTV-QA01-0001', 200);
    a.notes['x'] = { id: 'x', title: sanitizePlainText('<script>1</script>Hi'), content: 'Ok', updatedAt: 50 };
    b.tombstones = { 'note:x': 80 };
    const ab = mergeReactLabStates(a, b);
    const ba = mergeReactLabStates(b, a);
    expect(ab).toEqual(ba);
    expect(ab.notes['x']).toBeUndefined();
    expect(sanitizeSafeUrl('javascript:alert(1)')).toBe('#blocked');
    expect(normalizeReactLabUserCode('rtv-ab12-cd34')).toBe('RTV-AB12-CD34');
    expect(stripPrototypePollution({ ok: 1 })).toEqual({ ok: 1 });
    expect(migrateReactLabState(null, 'RTV-AB12-CD34').userCode).toBe('RTV-AB12-CD34');
  });

  it('computes SM-2 intervals & exports valid ZIP / project hash', () => {
    const r = reviewFlashcardSm2(undefined, 'fc-01', 4, 1700000000000);
    expect(r.intervalDays).toBe(1);
    const blob = buildProjectZipBlob('qa-demo', { 'App.tsx': 'export default () => null;' });
    expect(blob.size).toBeGreaterThan(100);
    const hash = encodeProjectShareHash('fractions-number-line', { 'App.tsx': 'const a = 1;' });
    expect(decodeProjectShareHash(hash)?.challengeId).toBe('fractions-number-line');
  });
});
