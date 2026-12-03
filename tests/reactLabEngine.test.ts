import { describe, expect, it } from 'vitest';
import { CHALLENGES_CATALOG } from '../src/features/react-lab/data/challengesPart2';
import { PLAYBOOKS } from '../src/features/react-lab/data/learnContent';
import { auditProjectAst } from '../src/features/react-lab/engine/astAuditor';
import { compileVirtualProjectSync } from '../src/features/react-lab/engine/labCompilerWorker';
import { createInitialLabState, labExecutionReducer } from '../src/features/react-lab/engine/labReducer';
import { reviewFlashcardSm2 } from '../src/features/react-lab/utils/sm2';
import { validateReactLabContent } from '../src/features/react-lab/data/validateContent';
import {
  createEmptyLabState,
  mergeReactLabStates,
} from '../src/shared/reactLabMerge';

describe('React & TS Architecture Lab Engine', () => {
  it('validates entire curriculum integrity (6 playbooks, 30 flashcards, 20 smells, 10 diagnostic, 10 challenges with rubrics & hiddenTests)', () => {
    const result = validateReactLabContent();
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.counts).toEqual({
      playbooks: 6,
      flashcards: 30,
      smells: 20,
      decisionTrees: 2,
      glossary: result.counts.glossary,
      diagnosticQuiz: 10,
      challenges: 10,
    });
  });

  it('all 10 challenge reference solutions + hiddenTests pass TS compiler diagnostics AND AST architecture audit', () => {
    expect(CHALLENGES_CATALOG).toHaveLength(10);
    for (const challenge of CHALLENGES_CATALOG) {
      const compileResult = compileVirtualProjectSync(challenge.id, {
        ...challenge.referenceSolutionFiles,
        '__hidden_suite.test.ts': challenge.hiddenTests,
      });
      const errors = compileResult.diagnostics.filter((d) => d.category === 'error');
      expect(errors, `TS compile errors in ${challenge.id}`).toEqual([]);
      expect(
        compileResult.audit.blockers,
        `AST blockers in ${challenge.id}`
      ).toEqual([]);
      expect(compileResult.audit.passed).toBe(true);
    }
  });

  it('all 6 playbook break-and-fix solutions compile cleanly and pass AST audit', () => {
    expect(PLAYBOOKS).toHaveLength(6);
    for (const pb of PLAYBOOKS) {
      const compileResult = compileVirtualProjectSync(pb.id, pb.breakAndFixSolution);
      const errors = compileResult.diagnostics.filter((d) => d.category === 'error');
      expect(errors, `TS compile errors in ${pb.id}`).toEqual([]);
      expect(compileResult.audit.passed, `AST failed in ${pb.id}`).toBe(true);
    }
  });

  it('AST auditor rejects any, @ts-ignore, domain React/DOM imports (static, dynamic, re-exports), >130-line views, derived useEffect, high complexity, and cycles without false positives on strings/import type', () => {
    // 1. Explicit any + @ts-ignore
    const anyAudit = auditProjectAst({
      'domain/bad.ts': `// @ts-ignore\nexport const x: any = 1;`,
    });
    expect(anyAudit.passed).toBe(false);
    expect(anyAudit.blockers.some((b) => b.rule === 'no-explicit-any')).toBe(true);
    expect(anyAudit.blockers.some((b) => b.rule === 'no-ts-ignore')).toBe(true);

    // 1b. False positive check: "any" inside string/comment and import type in domain
    const cleanCommentAudit = auditProjectAst({
      'domain/clean.ts': `import type { ReactNode } from 'react';\n// never use any here\nexport const note = "any window document alert";\nexport type NodeAlias = ReactNode;`,
    });
    expect(cleanCommentAudit.blockers).toEqual([]);
    expect(cleanCommentAudit.passed).toBe(true);

    // 2. Domain importing React (static, dynamic, re-export) and using window
    const boundaryAudit = auditProjectAst({
      'domain/leak.ts': `import React from 'react';\nexport const r = React;\nexport function getW() { return window.innerWidth; }`,
      'domain/dyn.ts': `export async function load() { return import('react-dom'); }`,
      'domain/reexp.ts': `export { useState } from 'react';`,
    });
    expect(boundaryAudit.blockers.filter((b) => b.rule === 'domain-layer-boundary').length).toBeGreaterThanOrEqual(3);
    expect(boundaryAudit.blockers.some((b) => b.rule === 'domain-dom-boundary')).toBe(true);

    // 3. Monolithic TSX > 130 lines + derived useEffect + cyclomatic complexity > 6
    const fillerLines = Array.from({ length: 132 }, (_, i) => `const _v${i} = ${i};`).join('\n');
    const viewAudit = auditProjectAst({
      'components/Mono.tsx': `import React, { useEffect, useState } from 'react';
export function Mono({ a, b, c, d, e, f }: { a: boolean; b: boolean; c: boolean; d: boolean; e: boolean; f: boolean }) {
  const [x, setX] = useState(0);
  useEffect(() => { setX(a ? 1 : 0); }, [a]);
  if (a) return <div>{x}</div>;
  if (b) return <div>b</div>;
  if (c) return <div>c</div>;
  if (d) return <div>d</div>;
  if (e) return <div>e</div>;
  if (f) return <div>f</div>;
  ${fillerLines}
  return <div />;
}`,
    });
    expect(viewAudit.blockers.some((b) => b.rule === 'monolithic-component')).toBe(true);
    expect(viewAudit.blockers.some((b) => b.rule === 'derived-state-useeffect')).toBe(true);
    expect(viewAudit.blockers.some((b) => b.rule === 'cyclomatic-complexity')).toBe(true);

    // 4. Dependency cycle
    const cycleAudit = auditProjectAst({
      'domain/a.ts': `import { b } from './b'; export const a = b + 1;`,
      'domain/b.ts': `import { a } from './a'; export const b = a + 1;`,
    });
    expect(cycleAudit.blockers.some((b) => b.rule === 'cyclic-dependencies')).toBe(true);
  });

  it('FSM reducer ignores stale runId completions cleanly', () => {
    const init = createInitialLabState('c1', { 'App.tsx': 'export default function App(){return null;}' }, 'App.tsx');
    const s1 = labExecutionReducer(init, { type: 'START_COMPILE', runId: 'run-2', startedAt: 100 });
    expect(s1.status).toBe('compiling');
    const sStale = labExecutionReducer(s1, {
      type: 'FINISH_PASSED',
      runId: 'run-1',
      audit: { passed: true, blockers: [], warnings: [], graph: { nodes: [], edges: [], cycles: [] }, metrics: { fileLineCounts: {}, maxViewComplexity: 1, durationMs: 1 } },
      diagnostics: [],
      tests: [],
      logs: [],
      telemetry: { compileMs: 1, testMs: 1, totalMs: 2, renderCounts: {}, networkMode: 'fast' },
      score: 100,
    });
    expect(sStale.status).toBe('compiling');
  });

  it('mergeReactLabStates preserves passed challenges across offline edits without losing progress', () => {
    const local = createEmptyLabState('RTV-ABCD-1234');
    local.challengeProgress['fractions-number-line'] = {
      challengeId: 'fractions-number-line',
      passed: true,
      bestScore: 100,
      bestTimeMs: 42,
      attempts: 1,
      astWarnings: 0,
      astBlockers: 0,
      lastFiles: { 'App.tsx': 'a' },
      commits: [],
      updatedAt: 1000,
    };

    const remote = createEmptyLabState('RTV-ABCD-1234');
    remote.challengeProgress['fractions-number-line'] = {
      challengeId: 'fractions-number-line',
      passed: false,
      bestScore: 0,
      bestTimeMs: null,
      attempts: 2,
      astWarnings: 0,
      astBlockers: 1,
      lastFiles: { 'App.tsx': 'newer-wip' },
      commits: [],
      updatedAt: 2000,
    };

    const merged = mergeReactLabStates(local, remote);
    expect(merged.challengeProgress['fractions-number-line'].passed).toBe(true);
    expect(merged.challengeProgress['fractions-number-line'].bestScore).toBe(100);
    expect(merged.challengeProgress['fractions-number-line'].lastFiles['App.tsx']).toBe('newer-wip');

    const sm2Next = reviewFlashcardSm2(undefined, 'fc-01', 5, 1000);
    expect(sm2Next.repetitions).toBe(1);
    expect(sm2Next.intervalDays).toBe(1);
  });
});
