import type {
  BootcampSessionRecord,
  ReactLabPersistedState,
} from '../../../shared/reactLabMerge';
import {
  BOOTCAMP_SESSIONS,
  type BootcampActivitySpec,
  type BootcampSessionSpec,
} from '../data/bootcampCurriculum';
import type { ChallengeScenario, LabTabId } from '../types';
import type { AnalyticsSummary } from './analyticsAggregator';

export type StageCompletionStatus = 'incomplete' | 'in_progress' | 'completed';

export interface BootcampStageSummary {
  id: 'theory' | 'practice' | 'exam' | 'review';
  code: 'A' | 'B' | 'C' | 'D';
  title: string;
  targetMinutes: number;
  status: StageCompletionStatus;
  completedActivities: number;
  totalActivities: number;
  score: number | null;
  description: string;
}

export interface BootcampDayStageBreakdown {
  day: 1 | 2 | 3 | 4 | 5 | 6;
  overallStatus: StageCompletionStatus;
  completionPct: number;
  recommendedStage: 'theory' | 'practice' | 'exam' | 'review';
  stages: BootcampStageSummary[];
}

export interface GuidedRecommendation {
  title: string;
  explanation: string;
  ctaLabel: string;
  targetTab: LabTabId;
  challengeId?: string;
  focusTag: string;
}

export interface DailyObjectiveItem {
  id: string;
  label: string;
  detail: string;
  done: boolean;
  targetTab: LabTabId;
}

export interface HomeGuidanceSummary {
  whereAmI: string;
  whatAmILearning: string;
  overallCompletionPct: number;
  bootcampDaysPassed: number;
  activeBootcampDay: 1 | 2 | 3 | 4 | 5 | 6;
  activeSessionTitle: string;
  activeSessionSubtitle: string;
  activeDayBreakdown: BootcampDayStageBreakdown;
  primaryAction: GuidedRecommendation;
  improvementArea: GuidedRecommendation;
  dailyObjectives: DailyObjectiveItem[];
}

function summarizeActivityStageStatus(
  specs: BootcampActivitySpec[],
  session: BootcampSessionRecord | undefined
): { status: StageCompletionStatus; passedCount: number; attemptedCount: number } {
  if (specs.length === 0) {
    return { status: 'completed', passedCount: 0, attemptedCount: 0 };
  }
  let passedCount = 0;
  let attemptedCount = 0;
  for (const spec of specs) {
    const rec = session?.activities?.[spec.id];
    if (rec?.status === 'passed') {
      passedCount += 1;
      attemptedCount += 1;
    } else if (rec && rec.attempts > 0) {
      attemptedCount += 1;
    }
  }
  if (passedCount === specs.length) {
    return { status: 'completed', passedCount, attemptedCount };
  }
  if (attemptedCount > 0) {
    return { status: 'in_progress', passedCount, attemptedCount };
  }
  return { status: 'incomplete', passedCount, attemptedCount };
}

export function computeBootcampDayStages(
  spec: BootcampSessionSpec,
  record?: BootcampSessionRecord
): BootcampDayStageBreakdown {
  const theoryActs = spec.activities.filter((a) => a.phase === 'theory');
  const practiceActs = spec.activities.filter((a) => a.phase === 'practice');
  const examActs = spec.activities.filter((a) => a.phase === 'exam');

  const theoryStat = summarizeActivityStageStatus(theoryActs, record);
  const practiceStat = summarizeActivityStageStatus(practiceActs, record);
  const examStat = summarizeActivityStageStatus(examActs, record);

  const reviewReady =
    Boolean(record?.passed) ||
    examStat.attemptedCount > 0 ||
    (theoryStat.status === 'completed' && practiceStat.status === 'completed');

  const reviewStatus: StageCompletionStatus = record?.passed
    ? 'completed'
    : reviewReady
      ? 'in_progress'
      : 'incomplete';

  const stages: BootcampStageSummary[] = [
    {
      id: 'theory',
      code: 'A',
      title: 'Teoría',
      targetMinutes: spec.breakdown.theoryMin,
      status: theoryStat.status,
      completedActivities: theoryStat.passedCount,
      totalActivities: theoryActs.length,
      score: record?.theoryScore ?? null,
      description: 'Lecciones guiadas paso a paso y verificación diagnóstica.',
    },
    {
      id: 'practice',
      code: 'B',
      title: 'Práctica',
      targetMinutes: spec.breakdown.practiceMin,
      status: practiceStat.status,
      completedActivities: practiceStat.passedCount,
      totalActivities: practiceActs.length,
      score: record?.practiceScore ?? null,
      description: 'Ejercicios prácticos en sandbox y justificación técnica.',
    },
    {
      id: 'exam',
      code: 'C',
      title: 'Examen',
      targetMinutes: spec.breakdown.examMin,
      status: examStat.status,
      completedActivities: examStat.passedCount,
      totalActivities: examActs.length,
      score: record?.examScore ?? null,
      description: 'Evaluación formal cronometrada sin distracciones.',
    },
    {
      id: 'review',
      code: 'D',
      title: 'Revisión',
      targetMinutes: spec.breakdown.reviewMin,
      status: reviewStatus,
      completedActivities: record?.passed ? 1 : 0,
      totalActivities: 1,
      score: record?.overallScore ?? null,
      description: 'Desglose de puntuación, errores y siguiente paso recomendado.',
    },
  ];

  const totalUnits = Math.max(1, theoryActs.length + practiceActs.length + examActs.length);
  const completedUnits = theoryStat.passedCount + practiceStat.passedCount + examStat.passedCount;
  const completionPct = record?.passed
    ? 100
    : Math.round((completedUnits / totalUnits) * 100);

  let recommendedStage: 'theory' | 'practice' | 'exam' | 'review' = 'theory';
  if (theoryStat.status !== 'completed') {
    recommendedStage = 'theory';
  } else if (practiceStat.status !== 'completed') {
    recommendedStage = 'practice';
  } else if (examStat.status !== 'completed') {
    recommendedStage = 'exam';
  } else {
    recommendedStage = 'review';
  }

  const overallStatus: StageCompletionStatus = record?.passed
    ? 'completed'
    : completedUnits > 0 || theoryStat.attemptedCount > 0 || practiceStat.attemptedCount > 0 || examStat.attemptedCount > 0 || Boolean(record?.startedAt)
      ? 'in_progress'
      : 'incomplete';

  return {
    day: spec.day,
    overallStatus,
    completionPct,
    recommendedStage,
    stages,
  };
}

export function computeNextStepRecommendation(
  state: ReactLabPersistedState,
  challenges: ChallengeScenario[],
  analytics: AnalyticsSummary
): GuidedRecommendation {
  const bootcamp = state.bootcamp;
  const activeDay = (bootcamp?.activeSessionDay || 1) as 1 | 2 | 3 | 4 | 5 | 6;
  const activeSpec = BOOTCAMP_SESSIONS.find((s) => s.day === activeDay) || BOOTCAMP_SESSIONS[0]!;
  const activeRecord = bootcamp?.sessions?.[String(activeDay)];
  const activeStages = computeBootcampDayStages(activeSpec, activeRecord);

  if (!bootcamp?.enrolled) {
    return {
      title: 'Empieza por el Día 1 del Bootcamp: Fundamentos y Big O',
      explanation:
        'Todavía no has iniciado una sesión guiada. La ruta de 6 días organiza teoría, práctica en sandbox y examen formal paso a paso.',
      ctaLabel: 'Comenzar Bootcamp Día 1',
      targetTab: 'bootcamp',
      focusTag: 'Ruta recomendada inicial',
    };
  }

  // If the current bootcamp day is still active and unfinished
  if (!activeRecord?.passed) {
    const stageMeta = activeStages.stages.find((st) => st.id === activeStages.recommendedStage)!;
    const isStarted = activeStages.overallStatus === 'in_progress';
    const cleanTitle = activeSpec.title.replace(/^Sesión \d+\s*·\s*/i, '');
    return {
      title: `${isStarted ? 'Continúa' : 'Inicia'} Día ${activeDay}: ${stageMeta.title}`,
      explanation: isStarted
        ? `Llevas un ${activeStages.completionPct}% del Día ${activeDay} (${cleanTitle}). Completar la etapa ${stageMeta.code} (${stageMeta.title}) desbloquea el siguiente tramo.`
        : `El Día ${activeDay} está desbloqueado y listo. Empieza con la etapa de ${stageMeta.title} (${stageMeta.targetMinutes} min estimados).`,
      ctaLabel: isStarted
        ? `Reanudar Día ${activeDay} · ${stageMeta.title}`
        : `Comenzar Día ${activeDay} · ${stageMeta.title}`,
      targetTab: 'bootcamp',
      focusTag: `Bootcamp Día ${activeDay}`,
    };
  }

  // All 6 days passed or current day passed -> inspect next challenge or weakest area
  if ((state.adaptiveQuiz?.failedQueue?.length || 0) > 0) {
    const n = state.adaptiveQuiz.failedQueue.length;
    return {
      title: `Refuerza ${n} pregunta${n > 1 ? 's' : ''} pendiente${n > 1 ? 's' : ''} en el Quiz Adaptativo`,
      explanation: `Tienes ${n} concepto${n > 1 ? 's' : ''} marcado${n > 1 ? 's' : ''} para repaso espaciado tras fallos anteriores.`,
      ctaLabel: 'Repasar Fallos Ahora',
      targetTab: 'quiz',
      focusTag: 'Corrección de errores',
    };
  }

  const nextChallenge = challenges.find((c) => !state.challengeProgress?.[c.id]?.passed);
  if (nextChallenge) {
    const weakest = analytics.weakestCompetency;
    const targetedChallenge = weakest
      ? challenges.find((c) => {
          const axisMatch =
            (weakest.label.includes('Arquitectura') && c.competencies.includes('cleanArchitecture')) ||
            (weakest.label.includes('Asincron') && c.competencies.includes('asincronia')) ||
            (weakest.label.includes('TypeScript') && c.competencies.includes('tsEstricto')) ||
            (weakest.label.includes('Testing') && c.competencies.includes('testing')) ||
            (weakest.label.includes('Refactoring') && c.competencies.includes('refactoring'));
          return axisMatch && !state.challengeProgress?.[c.id]?.passed;
        }) || nextChallenge
      : nextChallenge;

    return {
      title: `Resuelve el reto #${String(targetedChallenge.number).padStart(2, '0')}: ${targetedChallenge.title}`,
      explanation: weakest
        ? `Tu área más baja actualmente es ${weakest.label} (${weakest.score}/100). Este reto práctico trabaja esa competencia con tests reales.`
        : `Tu siguiente reto pendiente en el Laboratorio dura aprox. ${targetedChallenge.estimatedMinutes} min y valida arquitectura con AST real.`,
      ctaLabel: `Abrir Reto #${String(targetedChallenge.number).padStart(2, '0')}`,
      targetTab: 'lab',
      challengeId: targetedChallenge.id,
      focusTag: 'Práctica en Laboratorio',
    };
  }

  return {
    title: 'Realiza un Mock Interview completo cronometrado',
    explanation:
      'Has superado el Bootcamp y los retos principales. Pon a prueba tu defensa oral y diseño bajo presión de tiempo.',
    ctaLabel: 'Iniciar Mock Interview',
    targetTab: 'interviewer',
    focusTag: 'Preparación final',
  };
}

export function buildHomeGuidance(
  state: ReactLabPersistedState,
  challenges: ChallengeScenario[],
  analytics: AnalyticsSummary
): HomeGuidanceSummary {
  const bootcamp = state.bootcamp;
  const activeDay = (bootcamp?.activeSessionDay || 1) as 1 | 2 | 3 | 4 | 5 | 6;
  const activeSpec = BOOTCAMP_SESSIONS.find((s) => s.day === activeDay) || BOOTCAMP_SESSIONS[0]!;
  const activeRecord = bootcamp?.sessions?.[String(activeDay)];
  const activeDayBreakdown = computeBootcampDayStages(activeSpec, activeRecord);

  const primaryAction = computeNextStepRecommendation(state, challenges, analytics);

  const weakest = analytics.weakestCompetency;
  let improvementArea: GuidedRecommendation;

  if ((state.adaptiveQuiz?.failedQueue?.length || 0) > 0) {
    const qCount = state.adaptiveQuiz.failedQueue.length;
    improvementArea = {
      title: `${qCount} concepto${qCount > 1 ? 's' : ''} por reforzar en Quiz`,
      explanation:
        'Repasar los fallos pendientes consolida el criterio antes de avanzar a retos complejos.',
      ctaLabel: 'Ir al Quiz de Repaso',
      targetTab: 'quiz',
      focusTag: 'Debilidad detectada',
    };
  } else if (weakest) {
    const isState = weakest.label.includes('Asincron');
    const isArch = weakest.label.includes('Arquitectura');
    improvementArea = {
      title: `${weakest.label} (${weakest.score}/100)`,
      explanation: isArch
        ? 'Refuerza fronteras de dominio, contratos y ADRs en el Architecture Lab.'
        : isState
          ? 'Practica propiedad del estado y flujos asíncronos en el State Management Lab.'
          : 'Dedica 20 minutos a ejercicios enfocados para equilibrar esta competencia.',
      ctaLabel: isArch
        ? 'Practicar en Architecture Lab'
        : isState
          ? 'Practicar en State Lab'
          : 'Practicar en Laboratorio',
      targetTab: isArch ? 'architecture-lab' : isState ? 'state-lab' : 'lab',
      focusTag: 'Competencia prioritaria',
    };
  } else if (analytics.commonMistakes.length > 0) {
    improvementArea = {
      title: analytics.commonMistakes[0]!.label,
      explanation: `Registrado ${analytics.commonMistakes[0]!.count} vez/veces en tu historial reciente.`,
      ctaLabel: 'Revisar historial y errores',
      targetTab: 'analytics',
      focusTag: 'Patrón a corregir',
    };
  } else {
    improvementArea = {
      title: 'Sin brechas críticas registradas',
      explanation:
        'Completa actividades prácticas del Bootcamp o del State/Architecture Lab para calibrar tu matriz real de competencias.',
      ctaLabel: 'Ver Matriz en Mi Progreso',
      targetTab: 'analytics',
      focusTag: 'Diagnóstico inicial',
    };
  }

  const dailyObjectives: DailyObjectiveItem[] = [
    {
      id: 'obj-study-time',
      label: `Estudiar ${analytics.dailyGoalMinutes} min hoy`,
      detail: `${analytics.todayStudyMinutes} / ${analytics.dailyGoalMinutes} min completados`,
      done: analytics.todayStudyMinutes >= analytics.dailyGoalMinutes,
      targetTab: 'bootcamp',
    },
    {
      id: 'obj-stage',
      label: `Avanzar Día ${activeDay}: etapa ${
        activeDayBreakdown.stages.find((s) => s.id === activeDayBreakdown.recommendedStage)?.title || 'Teoría'
      }`,
      detail: `${activeDayBreakdown.completionPct}% del Día ${activeDay} completado`,
      done: Boolean(activeRecord?.passed),
      targetTab: 'bootcamp',
    },
    {
      id: 'obj-practice',
      label: 'Superar 1 reto o escenario técnico con tests reales',
      detail: `${analytics.challengesCompleted}/${analytics.challengesTotal} retos aprobados`,
      done: analytics.challengesCompleted > 0 && analytics.todayStudyMinutes >= 20,
      targetTab: 'lab',
    },
  ];

  // Overall completion averages Bootcamp 6 days (50%) + 30 Challenges (50%)
  const bootcampPct = (analytics.bootcampDaysPassed / 6) * 50;
  const challengePct = (analytics.challengesCompleted / Math.max(1, analytics.challengesTotal)) * 50;
  const overallCompletionPct = Math.min(100, Math.round(bootcampPct + challengePct));

  const cleanSessionTitle = activeSpec.title.replace(/^Sesión \d+\s*·\s*/i, '');

  return {
    whereAmI: bootcamp?.enrolled
      ? `Bootcamp Día ${activeDay} de 6 · ${activeRecord?.passed ? 'Aprobado' : activeDayBreakdown.overallStatus === 'in_progress' ? 'En progreso' : 'Listo para iniciar'}`
      : 'Inicio · Bootcamp de 6 días sin comenzar',
    whatAmILearning: cleanSessionTitle,
    overallCompletionPct,
    bootcampDaysPassed: analytics.bootcampDaysPassed,
    activeBootcampDay: activeDay,
    activeSessionTitle: cleanSessionTitle,
    activeSessionSubtitle: activeSpec.subtitle,
    activeDayBreakdown,
    primaryAction,
    improvementArea,
    dailyObjectives,
  };
}
