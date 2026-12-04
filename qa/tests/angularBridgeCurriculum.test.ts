import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ANGULAR_REACT_6_DAYS_CURRICULUM } from '../../src/features/react-lab/data/angularBridgeCurriculum';
import { BOOTCAMP_SESSIONS } from '../../src/features/react-lab/data/bootcampCurriculum';

describe('Angular-to-React 6-Day Curriculum & Mental Bridge Verification', () => {
  it('defines strictly 6 structured days with durations between 60 and 120 minutes', () => {
    assert.equal(ANGULAR_REACT_6_DAYS_CURRICULUM.length, 6);
    ANGULAR_REACT_6_DAYS_CURRICULUM.forEach((dayBridge, idx) => {
      assert.equal(dayBridge.day, idx + 1);
      assert.ok(
        dayBridge.targetMinutes >= 60 && dayBridge.targetMinutes <= 120,
        `Day ${dayBridge.day} targetMinutes (${dayBridge.targetMinutes}) out of 60-120 range`
      );
      assert.ok(dayBridge.title.length > 10);
      assert.ok(dayBridge.subtitle.length > 10);
    });
  });

  it('guarantees 5 distinct timed blocks per day', () => {
    ANGULAR_REACT_6_DAYS_CURRICULUM.forEach((dayBridge) => {
      const { theory, bridge, practice, miniGame, exam } = dayBridge.blockTimes;
      assert.ok(theory >= 15, `Day ${dayBridge.day} theory time too short`);
      assert.ok(bridge >= 10, `Day ${dayBridge.day} bridge time too short`);
      assert.ok(practice >= 30, `Day ${dayBridge.day} practice time too short`);
      assert.ok(miniGame >= 5, `Day ${dayBridge.day} miniGame time too short`);
      assert.ok(exam >= 10, `Day ${dayBridge.day} exam time too short`);
      const sum = theory + bridge + practice + miniGame + exam;
      assert.equal(sum, dayBridge.targetMinutes);
    });
  });

  it('provides 3 progressive practice tiers per day (Calentamiento, Producción, Optimización)', () => {
    ANGULAR_REACT_6_DAYS_CURRICULUM.forEach((dayBridge) => {
      assert.equal(dayBridge.tieredChallenges.length, 3);
      const [t1, t2, t3] = dayBridge.tieredChallenges;
      assert.equal(t1?.tier, 1);
      assert.equal(t1?.tierName, 'Calentamiento');
      assert.equal(t2?.tier, 2);
      assert.equal(t2?.tierName, 'Producción');
      assert.equal(t3?.tier, 3);
      assert.equal(t3?.tierName, 'Optimización');

      dayBridge.tieredChallenges.forEach((tc) => {
        assert.ok(tc.angularPerspective.length > 20);
        assert.equal(tc.hints.length, 3);
        assert.ok(tc.starterCode.length > 20);
        assert.ok(tc.solutionCode.length > 20);
      });
    });
  });

  it('equips each day with an interactive cognitive fixation mini-game', () => {
    ANGULAR_REACT_6_DAYS_CURRICULUM.forEach((dayBridge) => {
      const mg = dayBridge.miniGame;
      assert.ok(mg.id.startsWith('mg-d'));
      assert.ok(mg.scenario.length > 20);
      assert.ok(mg.buggyCode.length > 20);
      assert.ok(mg.fixedCode.length > 20);
      assert.ok(mg.options.length >= 2);
      assert.ok(mg.options.some((o) => o.isCorrect));
      assert.ok(mg.architecturalTakeaway.length > 20);
    });
  });

  it('populates BOOTCAMP_SESSIONS with 6 unlocked days and matching activities', () => {
    assert.equal(BOOTCAMP_SESSIONS.length, 6);
    BOOTCAMP_SESSIONS.forEach((ses, idx) => {
      assert.equal(ses.day, idx + 1);
      assert.ok(ses.activities.some((a) => a.phase === 'theory'));
      assert.ok(ses.activities.some((a) => a.phase === 'practice'));
      assert.ok(ses.activities.some((a) => a.phase === 'exam'));
      assert.equal(ses.formalExamActivityId, `d${idx + 1}-exam`);
    });
  });
});
