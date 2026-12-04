import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyLabState, deriveUserCodeFromSeed, USER_CODE_REGEX } from '../../../shared/reactLabMerge';
import { BOOTCAMP_SESSIONS } from '../data/bootcampCurriculum';
import { CHALLENGES_CATALOG } from '../data/challengesPart2';
import { computeRealAnalyticsSummary } from './analyticsAggregator';
import {
  buildHomeGuidance,
  computeBootcampDayStages,
  computeNextStepRecommendation,
} from './guidanceEngine';
import {
  resolveBootcampSessionMasteryState,
  resolveChallengeMasteryState,
} from './evaluationEngine';
import {
  LAB_SUBVIEWS,
  LEARNING_SUBVIEWS,
  LIBRARY_PRACTICE_ITEMS,
  parseReactLabPath,
  PRIMARY_NAV_SECTIONS,
  PROGRESS_SUBVIEWS,
  resolveInitialTabFromSearch,
  resolveNavigationDestination,
} from './navigationModel';

describe('Navigation Model (Four-Section Consolidated Architecture)', () => {
  it('always derives valid RTV-XXXX-XXXX user codes without undefined tokens', () => {
    for (const seed of ['user-1', 'rtv-demo', '123456', 'friendCode-abc-999']) {
      const code = deriveUserCodeFromSeed(seed);
      assert.ok(USER_CODE_REGEX.test(code), `Invalid code: ${code}`);
    }
  });
  it('defines strictly four primary destinations with non-empty labels', () => {
    assert.equal(PRIMARY_NAV_SECTIONS.length, 4);
    assert.deepEqual(
      PRIMARY_NAV_SECTIONS.map((s) => s.id),
      ['home', 'learning', 'lab', 'progress']
    );
    assert.ok(LEARNING_SUBVIEWS.some((v) => v.id === 'bootcamp'));
    assert.ok(LAB_SUBVIEWS.some((v) => v.id === 'workspace'));
    assert.ok(PROGRESS_SUBVIEWS.some((v) => v.id === 'settings'));
  });

  it('maps every legacy tab and selfcheck route accurately without losing capabilities', () => {
    assert.equal(resolveNavigationDestination('dashboard').section, 'home');
    assert.equal(resolveNavigationDestination('bootcamp').section, 'learning');
    assert.equal(resolveNavigationDestination('learn').subView, 'curriculum');
    assert.equal(resolveNavigationDestination('drills').subView, 'drills');
    assert.equal(resolveNavigationDestination('quiz').subView, 'exams');
    assert.equal(resolveNavigationDestination('interviewer').subView, 'interviews');
    assert.equal(resolveNavigationDestination('simulacro').subView, 'assessment');

    assert.equal(resolveNavigationDestination('lab').section, 'lab');
    assert.equal(resolveNavigationDestination('challenges').subView, 'challenges');
    assert.equal(resolveNavigationDestination('state-lab').subView, 'state-lab');
    assert.equal(resolveNavigationDestination('architecture-lab').subView, 'architecture-lab');
    assert.equal(resolveNavigationDestination('lab', 'selfcheck').subView, 'selfcheck');

    assert.equal(resolveNavigationDestination('analytics').section, 'progress');
    assert.equal(resolveNavigationDestination('history').subView, 'history');
    assert.equal(resolveNavigationDestination('settings').subView, 'settings');
    assert.equal(resolveNavigationDestination('progress').subView, 'settings');
  });

  it('resolves initial tab cleanly from URL search params and deep links', () => {
    assert.equal(resolveInitialTabFromSearch(''), 'dashboard');
    assert.equal(resolveInitialTabFromSearch('?tab=bootcamp'), 'bootcamp');
    assert.equal(resolveInitialTabFromSearch('?tab=state-lab'), 'state-lab');
    assert.equal(resolveInitialTabFromSearch('?challenge=fractions-number-line'), 'lab');
    assert.equal(resolveInitialTabFromSearch('', 'fractions-number-line'), 'lab');
  });
});

describe('Guided Six-Day Bootcamp Stages & Explainable Home Guidance', () => {
  it('guides a brand new user directly to Bootcamp Day 1 with clear rationale', () => {
    const state = createEmptyLabState('RTV-NEWU-0001', 1000);
    const analytics = computeRealAnalyticsSummary(state, CHALLENGES_CATALOG, 1000);
    const home = buildHomeGuidance(state, CHALLENGES_CATALOG, analytics);

    assert.equal(home.activeBootcampDay, 1);
    assert.equal(home.primaryAction.targetTab, 'bootcamp');
    assert.match(home.primaryAction.ctaLabel, /Día 1/i);
    assert.ok(home.primaryAction.explanation.length > 20);
    assert.equal(home.overallCompletionPct, 0);
    assert.equal(home.dailyObjectives.length, 3);
  });

  it('tracks incomplete -> in_progress -> completed transitions across Stages A, B, C, D', () => {
    const day1Spec = BOOTCAMP_SESSIONS[0]!;
    const emptyStages = computeBootcampDayStages(day1Spec, undefined);
    assert.equal(emptyStages.overallStatus, 'incomplete');
    assert.equal(emptyStages.recommendedStage, 'theory');
    assert.equal(emptyStages.completionPct, 0);

    const theoryAct = day1Spec.activities.find((a) => a.phase === 'theory')!;
    const partialStages = computeBootcampDayStages(day1Spec, {
      day: 1,
      unlocked: true,
      startedAt: 1000,
      completedAt: null,
      paused: false,
      timeSpentSec: 900,
      theoryScore: 90,
      practiceScore: null,
      examScore: null,
      overallScore: null,
      passed: false,
      currentActivityId: theoryAct.id,
      activities: {
        [theoryAct.id]: {
          activityId: theoryAct.id,
          phase: 'theory',
          status: 'passed',
          score: 90,
          attempts: 1,
          timeSpentSec: 600,
          updatedAt: 1000,
        },
      },
      updatedAt: 1000,
    });

    assert.equal(partialStages.overallStatus, 'in_progress');
    assert.equal(partialStages.stages[0]!.status, 'completed');
    assert.equal(partialStages.stages[1]!.status, 'incomplete');
    assert.equal(partialStages.recommendedStage, 'practice');
    assert.ok(partialStages.completionPct > 0 && partialStages.completionPct < 100);
  });

  it('recommends resuming current unfinished stage for enrolled learners and surfaces adaptive quiz errors first when passed', () => {
    const state = createEmptyLabState('RTV-ENRL-0002', 2000);
    state.bootcamp.enrolled = true;
    state.bootcamp.activeSessionDay = 2;
    state.bootcamp.sessions['1']!.unlocked = true;
    state.bootcamp.sessions['1']!.passed = true;
    state.bootcamp.sessions['2']!.unlocked = true;
    state.bootcamp.sessions['2']!.startedAt = 2000;

    const analytics1 = computeRealAnalyticsSummary(state, CHALLENGES_CATALOG, 2000);
    const rec1 = computeNextStepRecommendation(state, CHALLENGES_CATALOG, analytics1);
    assert.equal(rec1.targetTab, 'bootcamp');
    assert.match(rec1.title, /Día 2/);

    // Now mark Day 2 passed and introduce failed adaptive quiz items
    state.bootcamp.sessions['2']!.passed = true;
    state.adaptiveQuiz.failedQueue = ['qz-01', 'qz-02'];
    const analytics2 = computeRealAnalyticsSummary(state, CHALLENGES_CATALOG, 2000);
    const rec2 = computeNextStepRecommendation(state, CHALLENGES_CATALOG, analytics2);
    assert.equal(rec2.targetTab, 'quiz');
    assert.match(rec2.title, /2 pregunta/);
  });

  it('targets weakest competency when suggesting Engineering Lab challenges', () => {
    const state = createEmptyLabState('RTV-CHAL-0003', 3000);
    state.bootcamp.enrolled = true;
    state.bootcamp.activeSessionDay = 6;
    state.bootcamp.sessions['6']!.unlocked = true;
    state.bootcamp.sessions['6']!.passed = true;

    // Pass all challenges except cleanArchitecture-only ones
    for (const ch of CHALLENGES_CATALOG) {
      if (!ch.competencies.includes('cleanArchitecture')) {
        state.challengeProgress[ch.id] = {
          challengeId: ch.id,
          passed: true,
          bestScore: 95,
          bestTimeMs: 400,
          attempts: 1,
          astWarnings: 0,
          astBlockers: 0,
          lastFiles: {},
          commits: [],
          updatedAt: 3000,
        };
      }
    }
    const archChallenge = CHALLENGES_CATALOG.find((c) => c.competencies.includes('cleanArchitecture'))!;
    state.challengeProgress[archChallenge.id] = {
      challengeId: archChallenge.id,
      passed: false,
      bestScore: 25,
      bestTimeMs: null,
      attempts: 1,
      astWarnings: 2,
      astBlockers: 1,
      lastFiles: {},
      commits: [],
      updatedAt: 3000,
    };

    const analytics = computeRealAnalyticsSummary(state, CHALLENGES_CATALOG, 3000);
    const home = buildHomeGuidance(state, CHALLENGES_CATALOG, analytics);
    assert.equal(home.improvementArea.targetTab, 'architecture-lab');
    assert.equal(home.primaryAction.targetTab, 'lab');
    assert.ok(home.primaryAction.challengeId);
  });
});

describe('20-Point Redesign: Consolidated Routes, 4-State Mastery & SM-2 Metrics', () => {
  it('consolidates LIBRARY_PRACTICE_ITEMS into 6 tabs and resolves proyectos & reporte aliases', () => {
    assert.equal(LIBRARY_PRACTICE_ITEMS.length, 6);
    assert.equal(parseReactLabPath('/react/practica/proyectos').tab, 'challenges');
    const reportRoute = parseReactLabPath('/react/bootcamp/reporte');
    assert.equal(reportRoute.tab, 'bootcamp');
    assert.equal(reportRoute.bootcampMode, 'report');
  });

  it('resolves 4-state mastery across challenge and bootcamp records', () => {
    assert.equal(resolveChallengeMasteryState(undefined).state, 'VISTO');
    assert.equal(
      resolveChallengeMasteryState({
        passed: false,
        bestScore: 40,
        astBlockers: 0,
        attempts: 1,
        lastFiles: {},
      }).state,
      'PRACTICADO'
    );
    assert.equal(
      resolveChallengeMasteryState({
        passed: true,
        bestScore: 72,
        astBlockers: 1,
        attempts: 2,
        lastFiles: {},
      }).state,
      'APROBADO'
    );
    assert.equal(
      resolveChallengeMasteryState({
        passed: true,
        bestScore: 92,
        astBlockers: 0,
        attempts: 2,
        lastFiles: {},
      }).state,
      'DOMINADO'
    );

    assert.equal(resolveBootcampSessionMasteryState(undefined).state, 'VISTO');
    assert.equal(
      resolveBootcampSessionMasteryState({
        passed: true,
        overallScore: 88,
        startedAt: 1000,
        activities: {},
      }).state,
      'DOMINADO'
    );
  });

  it('computes 4-state mastery breakdown and due SM-2 review counts in analytics', () => {
    const state = createEmptyLabState('RTV-SM2T-0009', 5000);
    state.flashcards['fc-01'] = {
      cardId: 'fc-01',
      easeFactor: 2.5,
      intervalDays: 1,
      repetitions: 1,
      dueAt: 4000,
      lastReviewedAt: 1000,
      updatedAt: 1000,
    };
    state.adaptiveQuiz.failedQueue = ['q-1'];
    const summary = computeRealAnalyticsSummary(state, CHALLENGES_CATALOG, 5000);
    assert.equal(summary.dueSm2ReviewsCount, 2);
    assert.equal(summary.masteryBreakdown.seen, CHALLENGES_CATALOG.length);
  });
});

