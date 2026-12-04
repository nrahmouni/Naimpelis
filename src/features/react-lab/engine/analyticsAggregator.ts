import type {
  CompetencyAxis,
  LearningActivityEvent,
  ReactLabPersistedState,
} from '../../../shared/reactLabMerge';
import type { ChallengeScenario } from '../types';

export interface DailyStudyPoint {
  dateKey: string;
  label: string;
  minutes: number;
}

export interface AnalyticsSummary {
  totalStudyMinutes: number;
  todayStudyMinutes: number;
  dailyGoalMinutes: number;
  last7DaysStudy: DailyStudyPoint[];
  challengesCompleted: number;
  challengesInProgress: number;
  challengesTotal: number;
  completionRatePct: number;
  bootcampDaysPassed: number;
  stateLabAvgScore: number | null;
  stateLabPassed: number;
  architectureLabAvgScore: number | null;
  architectureLabPassed: number;
  mockInterviewsCount: number;
  mockInterviewsAvgScore: number | null;
  competencyBreakdown: Array<{ axis: CompetencyAxis; label: string; score: number }>;
  difficultyDistribution: Array<{ level: string; solved: number; total: number }>;
  improvementDeltaAvg: number | null;
  commonMistakes: Array<{ label: string; count: number }>;
  recentTrend: Array<{ label: string; score: number }>;
  strongestCompetency: { label: string; score: number } | null;
  weakestCompetency: { label: string; score: number } | null;
  estimatedLevelLabel: string;
  masteryBreakdown: {
    seen: number;
    practiced: number;
    passed: number;
    mastered: number;
  };
  dueSm2ReviewsCount: number;
}

const AXIS_LABELS: Record<CompetencyAxis, string> = {
  tsEstricto: 'TypeScript Estricto',
  cleanArchitecture: 'Arquitectura Limpia',
  asincronia: 'Asincronía & Concurrencia',
  testing: 'Testing y Calidad',
  refactoring: 'Refactoring',
  auditoriaIa: 'Auditoría & Criterio Senior',
};

function dateKeyForOffsetDays(offsetFromToday: number, refTs: number): string {
  const d = new Date(refTs);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - offsetFromToday);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeRealAnalyticsSummary(
  state: ReactLabPersistedState,
  challenges: ChallengeScenario[],
  refTimestamp = Date.now()
): AnalyticsSummary {
  const studyMap = state.studyTimeByDay || {};
  const todayKey = dateKeyForOffsetDays(0, refTimestamp);
  const totalStudySec = Object.values(studyMap).reduce((a, b) => a + (b || 0), 0);
  const todayStudySec = studyMap[todayKey] || 0;
  const totalStudyMinutes = Math.round(totalStudySec / 60);
  const todayStudyMinutes = Math.round(todayStudySec / 60);
  const dailyGoalMinutes = state.settings?.dailyGoalMinutes || 90;

  const last7DaysStudy: DailyStudyPoint[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const dk = dateKeyForOffsetDays(i, refTimestamp);
    last7DaysStudy.push({
      dateKey: dk,
      label: dk.slice(5),
      minutes: Math.round((studyMap[dk] || 0) / 60),
    });
  }

  let challengesCompleted = 0;
  let challengesInProgress = 0;
  let seenCount = 0;
  let practicedCount = 0;
  let passedOnlyCount = 0;
  let masteredCount = 0;
  for (const ch of challenges) {
    const rec = state.challengeProgress?.[ch.id];
    if (rec?.passed) {
      challengesCompleted += 1;
      if (rec.bestScore >= 80 && rec.astBlockers === 0) masteredCount += 1;
      else passedOnlyCount += 1;
    } else if (rec && (rec.attempts > 0 || Object.keys(rec.lastFiles || {}).length > 0)) {
      challengesInProgress += 1;
      practicedCount += 1;
    } else {
      seenCount += 1;
    }
  }
  const dueFlashcardsCount = Object.values(state.flashcards || {}).filter(
    (fc) => fc && fc.lastReviewedAt > 0 && fc.dueAt <= refTimestamp
  ).length;
  const dueSm2ReviewsCount = dueFlashcardsCount + (state.adaptiveQuiz?.failedQueue?.length || 0);
  const challengesTotal = challenges.length;
  const completionRatePct =
    challengesTotal > 0 ? Math.round((challengesCompleted / challengesTotal) * 100) : 0;

  const bootcampDaysPassed = Object.values(state.bootcamp?.sessions || {}).filter((s) => s.passed).length;

  const stateScenarios = Object.values(state.stateLab?.scenarios || {}).filter(
    (s) => s.attempts > 0
  );
  const stateLabAvgScore =
    stateScenarios.length > 0
      ? Math.round(stateScenarios.reduce((a, s) => a + (s.bestScore || 0), 0) / stateScenarios.length)
      : null;
  const stateLabPassed = stateScenarios.filter((s) => s.passed).length;

  const archWorkspaces = Object.values(state.architectureLab?.workspaces || {}).filter(
    (w) => w.attempts > 0
  );
  const architectureLabAvgScore =
    archWorkspaces.length > 0
      ? Math.round(archWorkspaces.reduce((a, w) => a + (w.bestScore || 0), 0) / archWorkspaces.length)
      : null;
  const architectureLabPassed = archWorkspaces.filter((w) => w.passed).length;

  const mocks = state.mockInterviews || [];
  const mockInterviewsCount = mocks.length;
  const mockInterviewsAvgScore =
    mocks.length > 0
      ? Math.round(mocks.reduce((a, m) => a + (m.score || 0), 0) / mocks.length)
      : null;

  // Competency scores derived strictly from real completed records (0 when nothing completed)
  const competencyBreakdown = (Object.keys(AXIS_LABELS) as CompetencyAxis[]).map((axis) => {
    const relevant = challenges.filter((c) => c.competencies.includes(axis));
    const attempted = relevant.filter((c) => {
      const p = state.challengeProgress?.[c.id];
      return p && (p.passed || p.attempts > 0);
    });
    const avgChallengeScore =
      attempted.length > 0
        ? attempted.reduce((acc, c) => acc + (state.challengeProgress?.[c.id]?.bestScore || 0), 0) /
          relevant.length
        : 0;
    const bonusArch =
      axis === 'cleanArchitecture' && architectureLabAvgScore !== null
        ? architectureLabAvgScore * 0.35
        : 0;
    const bonusAsync =
      axis === 'asincronia' && stateLabAvgScore !== null ? stateLabAvgScore * 0.35 : 0;
    const score = Math.min(100, Math.round(avgChallengeScore + bonusArch + bonusAsync));
    return { axis, label: AXIS_LABELS[axis], score };
  });

  const nonZeroCompetencies = competencyBreakdown.filter((c) => c.score > 0);
  const sortedComp = [...nonZeroCompetencies].sort((a, b) => b.score - a.score);
  const strongestCompetency = sortedComp.length > 0 ? sortedComp[0]! : null;
  const weakestCompetency = sortedComp.length > 1 ? sortedComp[sortedComp.length - 1]! : null;

  const difficultyDistribution = (['basico', 'medium', 'senior', 'tipos'] as const).map((lvl) => {
    const bucket = challenges.filter((c) => c.level === lvl);
    const solved = bucket.filter((c) => state.challengeProgress?.[c.id]?.passed).length;
    return { level: lvl, solved, total: bucket.length };
  });

  // Improvement delta across repeated attempts in learningHistory
  const byTarget = new Map<string, LearningActivityEvent[]>();
  for (const ev of [...(state.learningHistory || [])].sort((a, b) => a.timestamp - b.timestamp)) {
    const arr = byTarget.get(ev.targetId) || [];
    arr.push(ev);
    byTarget.set(ev.targetId, arr);
  }
  const deltas: number[] = [];
  for (const arr of byTarget.values()) {
    if (arr.length >= 2) {
      deltas.push(arr[arr.length - 1]!.score - arr[0]!.score);
    }
  }
  const improvementDeltaAvg =
    deltas.length > 0 ? Math.round(deltas.reduce((a, b) => a + b, 0) / deltas.length) : null;

  // Common mistakes from failed history events + failed adaptive quiz + AST blockers
  const mistakeCounter = new Map<string, number>();
  for (const ev of state.learningHistory || []) {
    if (!ev.passed) {
      const key = `${ev.kind}: ${ev.title.slice(0, 48)}`;
      mistakeCounter.set(key, (mistakeCounter.get(key) || 0) + 1);
    }
  }
  const failedQuizCount = state.adaptiveQuiz?.failedQueue?.length || 0;
  if (failedQuizCount > 0) {
    mistakeCounter.set(`Preguntas pendientes en Quiz Adaptativo`, failedQuizCount);
  }
  const commonMistakes = Array.from(mistakeCounter.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([label, count]) => ({ label, count }));

  const recentTrend = [...(state.learningHistory || [])]
    .slice(0, 10)
    .reverse()
    .map((ev, idx) => ({ label: `#${idx + 1}`, score: ev.score }));

  const overallProgress =
    challengesCompleted + bootcampDaysPassed * 2 + stateLabPassed + architectureLabPassed + mockInterviewsCount;
  const estimatedLevelLabel =
    overallProgress >= 30
      ? 'Senior Listo para Entrevista'
      : overallProgress >= 14
        ? 'Mid-Senior en Progresión'
        : overallProgress >= 4
          ? 'Fundamentos en Marcha'
          : 'Inicial (Sin historial suficiente)';

  return {
    totalStudyMinutes,
    todayStudyMinutes,
    dailyGoalMinutes,
    last7DaysStudy,
    challengesCompleted,
    challengesInProgress,
    challengesTotal,
    completionRatePct,
    bootcampDaysPassed,
    stateLabAvgScore,
    stateLabPassed,
    architectureLabAvgScore,
    architectureLabPassed,
    mockInterviewsCount,
    mockInterviewsAvgScore,
    competencyBreakdown,
    difficultyDistribution,
    improvementDeltaAvg,
    commonMistakes,
    recentTrend,
    strongestCompetency,
    weakestCompetency,
    estimatedLevelLabel,
    masteryBreakdown: {
      seen: seenCount,
      practiced: practicedCount,
      passed: passedOnlyCount,
      mastered: masteredCount,
    },
    dueSm2ReviewsCount,
  };
}
