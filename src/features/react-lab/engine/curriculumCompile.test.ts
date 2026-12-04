import { describe, expect, it } from 'vitest';
import { ANGULAR_REACT_6_DAYS_CURRICULUM } from '../data/angularBridgeCurriculum';
import { BOOTCAMP_SESSIONS } from '../data/bootcampCurriculum';
import { CHALLENGES_CATALOG } from '../data/challengesPart2';
import { PLAYBOOKS } from '../data/learnContent';
import { compileVirtualProjectSync } from './labCompilerWorker';

describe('React Lab Curriculum & Sandbox Compiler Verification', () => {
  it('compiles every 6-day Bootcamp tiered reference solution without TS errors or AST blockers', () => {
    expect(ANGULAR_REACT_6_DAYS_CURRICULUM).toHaveLength(6);
    for (const day of ANGULAR_REACT_6_DAYS_CURRICULUM) {
      expect(day.tieredChallenges).toHaveLength(3);
      for (const tc of day.tieredChallenges) {
        const res = compileVirtualProjectSync(`d${day.day}-p${tc.tier}`, {
          'App.tsx': tc.solutionCode,
          'suite.test.ts': tc.testCode,
        });
        const tsErrors = res.diagnostics.filter((d) => d.category === 'error');
        expect(tsErrors, `d${day.day}-p${tc.tier} TS errors`).toEqual([]);
        expect(res.audit.blockers, `d${day.day}-p${tc.tier} AST blockers`).toEqual([]);
        expect(Object.keys(res.emittedModules).length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('wires all 6 BOOTCAMP_SESSIONS starter & reference suites cleanly', () => {
    expect(BOOTCAMP_SESSIONS).toHaveLength(6);
    for (const ses of BOOTCAMP_SESSIONS) {
      const practices = ses.activities.filter((a) => a.phase === 'practice');
      expect(practices).toHaveLength(3);
      for (const p of practices) {
        expect(p.starterFiles?.['App.tsx']).toBeTruthy();
        expect(p.starterFiles?.['suite.test.ts']).toBeTruthy();
        expect(p.referenceFiles?.['App.tsx']).toBeTruthy();
        expect(p.referenceFiles?.['suite.test.ts']).toBeTruthy();
      }
    }
  });

  it('compiles all CHALLENGES_CATALOG (including Simulacro 3h phases) & PLAYBOOKS cleanly', () => {
    for (const ch of CHALLENGES_CATALOG) {
      const refRes = compileVirtualProjectSync(ch.id, ch.referenceSolutionFiles);
      const refErrors = refRes.diagnostics.filter((d) => d.category === 'error');
      expect(refErrors, `Challenge ${ch.id} ref TS errors`).toEqual([]);
      expect(refRes.audit.blockers, `Challenge ${ch.id} AST blockers`).toEqual([]);

      if (ch.hiddenTests) {
        const hiddenRes = compileVirtualProjectSync(`${ch.id}-hidden`, {
          ...ch.referenceSolutionFiles,
          '__hidden_suite.test.ts': ch.hiddenTests,
        });
        const hiddenErrors = hiddenRes.diagnostics.filter((d) => d.category === 'error');
        expect(hiddenErrors, `Challenge ${ch.id} hiddenTests TS errors`).toEqual([]);
      }
    }

    for (const pb of PLAYBOOKS) {
      const pbRes = compileVirtualProjectSync(pb.id, pb.breakAndFixSolution);
      const pbErrors = pbRes.diagnostics.filter((d) => d.category === 'error');
      expect(pbErrors, `Playbook ${pb.id} TS errors`).toEqual([]);
    }
  });
});
