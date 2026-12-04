import type {
  ArchitectureWorkspaceRecord,
  BootcampFinalReportRecord,
  BootcampSessionRecord,
  ChallengeProgressRecord,
  RubricDimensionScore,
  RubricEvaluationResult,
} from '../../../shared/reactLabMerge';
import type { AstAuditReport, TestCaseResult } from '../types';

export type CompetencyMasteryState = 'VISTO' | 'PRACTICADO' | 'APROBADO' | 'DOMINADO';

export interface MasteryBadgeMeta {
  state: CompetencyMasteryState;
  label: string;
  tone: 'neutral' | 'warning' | 'accent' | 'success';
}

export function resolveChallengeMasteryState(
  record?: Pick<ChallengeProgressRecord, 'passed' | 'bestScore' | 'astBlockers' | 'attempts' | 'lastFiles'>
): MasteryBadgeMeta {
  if (!record) {
    return { state: 'VISTO', label: 'Visto / Pendiente', tone: 'neutral' };
  }
  if (record.passed && record.bestScore >= 80 && record.astBlockers === 0) {
    return { state: 'DOMINADO', label: 'Dominado', tone: 'success' };
  }
  if (record.passed) {
    return { state: 'APROBADO', label: 'Aprobado', tone: 'accent' };
  }
  if (record.attempts > 0 || Object.keys(record.lastFiles || {}).length > 0) {
    return { state: 'PRACTICADO', label: 'En práctica', tone: 'warning' };
  }
  return { state: 'VISTO', label: 'Visto / Pendiente', tone: 'neutral' };
}

export function resolveBootcampSessionMasteryState(
  record?: Pick<BootcampSessionRecord, 'passed' | 'overallScore' | 'startedAt' | 'activities'>
): MasteryBadgeMeta {
  if (!record) {
    return { state: 'VISTO', label: 'Disponible', tone: 'neutral' };
  }
  if (record.passed && (record.overallScore ?? 0) >= 80) {
    return { state: 'DOMINADO', label: 'Dominado', tone: 'success' };
  }
  if (record.passed) {
    return { state: 'APROBADO', label: 'Aprobado', tone: 'accent' };
  }
  const hasAttempt =
    Boolean(record.startedAt) ||
    Object.values(record.activities || {}).some((a) => a.attempts > 0);
  if (hasAttempt) {
    return { state: 'PRACTICADO', label: 'En curso', tone: 'warning' };
  }
  return { state: 'VISTO', label: 'Disponible', tone: 'neutral' };
}

export interface WrittenRubricSpec {
  minWords: number;
  passThreshold: number; // default 65
  dimensions: Array<{
    name: string;
    weight: number;
    expectedSignals: string[];
    rationaleSignals?: string[];
    failureHint: string;
  }>;
}

export interface QuizQuestionItem {
  id: string;
  prompt: string;
  options: Array<{ id: string; label: string }>;
  correctOptionId: string;
  explanation: string;
}

function normalizeText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const GENERIC_PATTERNS_RE = /\b(redux|zustand|context|clean architecture|hexagonal|microservices|cqrs|event[- ]driven|cache|redis|kafka|ddd)\b/i;
const RATIONALE_RE = /\b(porque|debido a|ya que|para evitar|trade-off|tradeoff|latencia|consistencia|acoplamiento|cohesion|complejidad|escala|fallo|rollback|owner|propiedad|ciclo de vida|mutacion|inmutable|limite|frontera|contrato|throughput|p95|sla|idempoten|reintento|backoff)\b/i;

export function evaluateWrittenRubric(
  answerText: string,
  spec: WrittenRubricSpec
): RubricEvaluationResult {
  const clean = answerText.trim();
  const norm = normalizeText(clean);
  const words = clean ? clean.split(/\s+/).filter(Boolean).length : 0;

  if (words === 0) {
    return {
      score: 0,
      passed: false,
      dimensions: spec.dimensions.map((d) => ({
        dimension: d.name,
        weight: d.weight,
        score: 0,
        maxScore: 100,
        passed: false,
        feedback: `Sin respuesta. ${d.failureHint}`,
      })),
      passedCriteria: [],
      failedCriteria: spec.dimensions.map((d) => d.name),
      explanation: 'No se envió contenido evaluable. Una respuesta vacía o un clic sin contenido nunca aprueba.',
      suggestions: ['Desarrolla tus supuestos, arquitectura elegida y justificación técnica antes de evaluar.'],
      evaluatedAt: Date.now(),
      source: 'explicit-rubric',
    };
  }

  const totalWeight = spec.dimensions.reduce((acc, d) => acc + d.weight, 0) || 1;
  const hasRationale = RATIONALE_RE.test(norm);
  const mentionsPatternOnly = GENERIC_PATTERNS_RE.test(norm) && !hasRationale && words < 25;

  const dimensions: RubricDimensionScore[] = [];
  const passedCriteria: string[] = [];
  const failedCriteria: string[] = [];
  const suggestions: string[] = [];
  let weightedSum = 0;

  for (const dim of spec.dimensions) {
    const expected = dim.expectedSignals.map((s) => normalizeText(s));
    const matched = expected.filter((sig) => norm.includes(sig));
    const coverage = expected.length > 0 ? matched.length / expected.length : 1;

    let dimScore = Math.round(coverage * 75);
    if (words >= spec.minWords) dimScore += 15;
    else dimScore += Math.round((words / Math.max(1, spec.minWords)) * 15);

    if (dim.rationaleSignals && dim.rationaleSignals.length > 0) {
      const ratHits = dim.rationaleSignals.filter((r) => norm.includes(normalizeText(r))).length;
      dimScore += Math.min(10, ratHits * 5);
    } else if (hasRationale) {
      dimScore += 10;
    }

    if (mentionsPatternOnly) {
      dimScore = Math.min(dimScore, 42);
    }
    dimScore = Math.max(0, Math.min(100, dimScore));
    const passed = dimScore >= 60;

    if (passed) {
      passedCriteria.push(dim.name);
    } else {
      failedCriteria.push(dim.name);
      suggestions.push(dim.failureHint);
    }

    weightedSum += dimScore * (dim.weight / totalWeight);
    dimensions.push({
      dimension: dim.name,
      weight: dim.weight,
      score: dimScore,
      maxScore: 100,
      passed,
      feedback: passed
        ? `Criterio cubierto (${matched.length}/${expected.length} conceptos clave detectados).`
        : mentionsPatternOnly
          ? `Mencionar nombres de patrones sin justificar por qué ni analizar trade-offs limita esta dimensión. ${dim.failureHint}`
          : `Faltan señales clave (${expected.filter((e) => !matched.includes(e)).slice(0, 3).join(', ')}). ${dim.failureHint}`,
    });
  }

  let finalScore = Math.round(weightedSum);
  if (words < Math.max(8, Math.floor(spec.minWords * 0.45))) {
    finalScore = Math.min(finalScore, 48);
    suggestions.unshift(`Amplía la explicación (mínimo orientativo ${spec.minWords} palabras; enviadas ${words}).`);
  }
  const threshold = spec.passThreshold ?? 65;
  const passed = finalScore >= threshold && failedCriteria.length <= Math.floor(spec.dimensions.length / 2);

  return {
    score: finalScore,
    passed,
    dimensions,
    passedCriteria,
    failedCriteria,
    explanation: passed
      ? `Evaluación superada (${finalScore}/100). Se detectaron fundamentos sólidos y justificación técnica en ${passedCriteria.length}/${spec.dimensions.length} dimensiones.`
      : `Evaluación insuficiente (${finalScore}/100, mínimo ${threshold}). Refuerza las dimensiones pendientes con justificación explícita y manejo de errores/trade-offs.`,
    suggestions: Array.from(new Set(suggestions)).slice(0, 4),
    evaluatedAt: Date.now(),
    source: 'explicit-rubric',
  };
}

export function evaluateFormalQuiz(
  questions: QuizQuestionItem[],
  selectedAnswers: Record<string, string>,
  passThreshold = 65
): RubricEvaluationResult {
  let correctCount = 0;
  const passedCriteria: string[] = [];
  const failedCriteria: string[] = [];
  const suggestions: string[] = [];

  for (const q of questions) {
    const chosen = selectedAnswers[q.id];
    if (chosen && chosen === q.correctOptionId) {
      correctCount += 1;
      passedCriteria.push(q.id);
    } else {
      failedCriteria.push(q.id);
      suggestions.push(`${q.prompt.slice(0, 68)}...: ${q.explanation}`);
    }
  }

  const total = Math.max(1, questions.length);
  const score = Math.round((correctCount / total) * 100);
  const passed = score >= passThreshold;

  return {
    score,
    passed,
    dimensions: [
      {
        dimension: 'Precisión teórica y diagnóstico',
        weight: 100,
        score,
        maxScore: 100,
        passed,
        feedback: `${correctCount} de ${questions.length} preguntas correctas (${score}%).`,
      },
    ],
    passedCriteria,
    failedCriteria,
    explanation: passed
      ? `Test formal aprobado con ${score}/100 (${correctCount}/${questions.length} aciertos).`
      : `Test formal no superado (${score}/100, mínimo ${passThreshold}%). Revisa las explicaciones de cada pregunta fallada.`,
    suggestions: suggestions.slice(0, 5),
    evaluatedAt: Date.now(),
    source: 'deterministic-tests',
  };
}

export function evaluateCodeExecutionOutcome(outcome: {
  ok: boolean;
  tests: TestCaseResult[];
  audit: AstAuditReport | null;
  errorMessage?: string;
}): RubricEvaluationResult {
  const totalTests = outcome.tests.length;
  const passedTests = outcome.tests.filter((t) => t.passed).length;
  const blockers = outcome.audit?.blockers.length || 0;
  const warnings = outcome.audit?.warnings.length || 0;

  const testScore =
    totalTests > 0 ? Math.round((passedTests / totalTests) * 100) : outcome.ok ? 100 : 0;
  const astScore = blockers > 0 ? Math.max(0, 45 - blockers * 15) : Math.max(60, 100 - warnings * 8);
  const overall = outcome.ok
    ? Math.max(70, Math.round(testScore * 0.75 + astScore * 0.25))
    : Math.min(60, Math.round(testScore * 0.7 + astScore * 0.3));

  const passedCriteria: string[] = [];
  const failedCriteria: string[] = [];
  for (const t of outcome.tests) {
    if (t.passed) passedCriteria.push(t.name);
    else failedCriteria.push(t.name);
  }
  if (blockers > 0) failedCriteria.push(`${blockers} bloqueo(s) AST`);

  return {
    score: overall,
    passed: outcome.ok && blockers === 0,
    dimensions: [
      {
        dimension: 'Tests de comportamiento (Sandbox)',
        weight: 70,
        score: testScore,
        maxScore: 100,
        passed: totalTests > 0 ? passedTests === totalTests : outcome.ok,
        feedback:
          totalTests > 0
            ? `${passedTests}/${totalTests} casos de prueba superados.`
            : outcome.errorMessage || 'Sin resultados de prueba.',
      },
      {
        dimension: 'Calidad TypeScript y Arquitectura (AST)',
        weight: 30,
        score: astScore,
        maxScore: 100,
        passed: blockers === 0,
        feedback: `Bloqueos AST: ${blockers}, advertencias: ${warnings}.`,
      },
    ],
    passedCriteria,
    failedCriteria,
    explanation: outcome.ok
      ? `Solución verificada en sandbox real (${passedTests}/${totalTests} tests OK, ${warnings} advertencias AST).`
      : outcome.errorMessage || `Fallaron ${totalTests - passedTests} tests o existen errores AST/compilación.`,
    suggestions: outcome.ok
      ? warnings > 0
        ? ['Reduce las advertencias AST para alcanzar 100/100 en calidad estructural.']
        : []
      : outcome.tests
          .filter((t) => !t.passed)
          .slice(0, 3)
          .map((t) => `Corrige "${t.name}": ${t.error || 'aserciones no cumplidas'}`),
    evaluatedAt: Date.now(),
    source: 'deterministic-tests',
  };
}

export function evaluateArchitectureWorkspace(
  ws: Pick<
    ArchitectureWorkspaceRecord,
    | 'assumptions'
    | 'functionalReqs'
    | 'nonFunctionalReqs'
    | 'components'
    | 'contracts'
    | 'entities'
    | 'dataFlow'
    | 'failureModes'
    | 'scalingStrategy'
    | 'alternatives'
    | 'tradeoffs'
    | 'adrTitle'
    | 'adrDecision'
    | 'adrConsequences'
  >,
  expectedSignals: {
    domainKeywords: string[];
    nfrKeywords: string[];
    failureKeywords: string[];
  }
): RubricEvaluationResult {
  const assumptionsLen = ws.assumptions.trim().length;
  const reqsLen = ws.functionalReqs.trim().length + ws.nonFunctionalReqs.trim().length;
  const compCount = ws.components.filter((c) => c.name.trim() && c.responsibility.trim()).length;
  const entityCount = ws.entities.filter((e) => e.name.trim() && e.fields.trim()).length;
  const contractLen = ws.contracts.trim().length;
  const flowLen = ws.dataFlow.trim().length;
  const failureLen = ws.failureModes.trim().length;
  const scaleLen = ws.scalingStrategy.trim().length;
  const tradeLen = ws.alternatives.trim().length + ws.tradeoffs.trim().length;
  const adrLen = ws.adrTitle.trim().length + ws.adrDecision.trim().length + ws.adrConsequences.trim().length;

  const fullText = normalizeText(
    [
      ws.assumptions,
      ws.functionalReqs,
      ws.nonFunctionalReqs,
      ws.components.map((c) => `${c.name} ${c.layer} ${c.responsibility} ${c.dependencies}`).join(' '),
      ws.contracts,
      ws.entities.map((e) => `${e.name} ${e.fields} ${e.relations}`).join(' '),
      ws.dataFlow,
      ws.failureModes,
      ws.scalingStrategy,
      ws.alternatives,
      ws.tradeoffs,
      ws.adrDecision,
      ws.adrConsequences,
    ].join(' ')
  );

  const hasRationale = RATIONALE_RE.test(fullText);

  const dim1 = Math.min(
    100,
    (assumptionsLen >= 30 ? 45 : Math.round((assumptionsLen / 30) * 45)) +
      (reqsLen >= 60 ? 55 : Math.round((reqsLen / 60) * 55))
  );
  const dim2 = Math.min(
    100,
    Math.min(50, compCount * 15) + Math.min(25, entityCount * 12) + (contractLen >= 30 ? 25 : Math.round((contractLen / 30) * 25))
  );
  const flowKeywordsHit = expectedSignals.domainKeywords.filter((k) => fullText.includes(normalizeText(k))).length;
  const dim3 = Math.min(
    100,
    (flowLen >= 40 ? 60 : Math.round((flowLen / 40) * 60)) +
      Math.round((flowKeywordsHit / Math.max(1, expectedSignals.domainKeywords.length)) * 40)
  );
  const failHit = expectedSignals.failureKeywords.filter((k) => fullText.includes(normalizeText(k))).length;
  const dim4 = Math.min(
    100,
    (failureLen >= 35 ? 40 : Math.round((failureLen / 35) * 40)) +
      (scaleLen >= 35 ? 35 : Math.round((scaleLen / 35) * 35)) +
      Math.round((failHit / Math.max(1, expectedSignals.failureKeywords.length)) * 25)
  );
  const dim5 = Math.min(
    100,
    (tradeLen >= 45 ? 45 : Math.round((tradeLen / 45) * 45)) +
      (adrLen >= 40 ? 30 : Math.round((adrLen / 40) * 30)) +
      (hasRationale ? 25 : 0)
  );

  const rawDims: RubricDimensionScore[] = [
    {
      dimension: 'Supuestos y Requisitos FR/NFR',
      weight: 20,
      score: dim1,
      maxScore: 100,
      passed: dim1 >= 60,
      feedback: dim1 >= 60 ? 'Supuestos y requisitos claros.' : 'Define supuestos cuantitativos y distingue FR de NFR.',
    },
    {
      dimension: 'Fronteras de Componentes, Entidades y Contratos',
      weight: 25,
      score: dim2,
      maxScore: 100,
      passed: dim2 >= 60,
      feedback:
        dim2 >= 60
          ? `${compCount} componentes y ${entityCount} entidades modeladas con contratos explícitos.`
          : 'Añade al menos 3 componentes con responsabilidades claras, 2 entidades y contratos API/DB.',
    },
    {
      dimension: 'Flujo de Datos End-to-End y Cobertura del Dominio',
      weight: 20,
      score: dim3,
      maxScore: 100,
      passed: dim3 >= 60,
      feedback: dim3 >= 60 ? 'Flujo de lectura/escritura bien trazado.' : 'Describe el flujo paso a paso cubriendo conceptos propios del dominio.',
    },
    {
      dimension: 'Modos de Fallo, Resiliencia y Escalabilidad',
      weight: 20,
      score: dim4,
      maxScore: 100,
      passed: dim4 >= 60,
      feedback: dim4 >= 60 ? 'Estrategia ante caídas y cuellos de botella sólida.' : 'Especifica timeouts/colas/idempotencia/particionado ante fallos y picos de tráfico.',
    },
    {
      dimension: 'Trade-offs, Alternativas y ADR Justificado',
      weight: 15,
      score: dim5,
      maxScore: 100,
      passed: dim5 >= 60,
      feedback:
        dim5 >= 60
          ? 'Decisiones argumentadas con alternativas y consecuencias explícitas.'
          : 'Documenta alternativas descartadas, trade-offs reales y un ADR completo (no basta con citar nombres de patrones).',
    },
  ];

  let score = Math.round(rawDims.reduce((acc, d) => acc + d.score * (d.weight / 100), 0));
  if (!hasRationale) {
    score = Math.min(score, 58);
  }
  const passedCriteria = rawDims.filter((d) => d.passed).map((d) => d.dimension);
  const failedCriteria = rawDims.filter((d) => !d.passed).map((d) => d.dimension);
  const passed = score >= 65 && compCount >= 2 && hasRationale;

  return {
    score,
    passed,
    dimensions: rawDims,
    passedCriteria,
    failedCriteria,
    explanation: passed
      ? `Diseño arquitectónico aprobado (${score}/100). Separas responsabilidades, contratos, fallos y trade-offs.`
      : `Diseño incompleto (${score}/100, mínimo 65). Revisa componentes, contratos, escenarios de fallo y justificación de trade-offs.`,
    suggestions: rawDims.filter((d) => !d.passed).map((d) => d.feedback),
    evaluatedAt: Date.now(),
    source: 'explicit-rubric',
  };
}

export function computeBootcampSessionScores(
  session: BootcampSessionRecord,
  expectedTheoryCount: number,
  expectedPracticeCount: number
): {
  theoryScore: number | null;
  practiceScore: number | null;
  examScore: number | null;
  overallScore: number | null;
  passed: boolean;
} {
  const activities = Object.values(session.activities || {});
  const theoryActs = activities.filter((a) => a.phase === 'theory' && typeof a.score === 'number');
  const practiceActs = activities.filter((a) => a.phase === 'practice' && typeof a.score === 'number');
  const examAct = activities.find((a) => a.phase === 'exam' && typeof a.score === 'number');

  const theoryScore =
    theoryActs.length > 0
      ? Math.round(
          theoryActs.reduce((acc, a) => acc + (a.score || 0), 0) /
            Math.max(theoryActs.length, expectedTheoryCount)
        )
      : null;

  const practiceScore =
    practiceActs.length > 0
      ? Math.round(
          practiceActs.reduce((acc, a) => acc + (a.score || 0), 0) /
            Math.max(practiceActs.length, expectedPracticeCount)
        )
      : null;

  const examScore = examAct && typeof examAct.score === 'number' ? Math.round(examAct.score) : null;

  const components: Array<{ val: number; weight: number }> = [];
  if (theoryScore !== null) components.push({ val: theoryScore, weight: 0.25 });
  if (practiceScore !== null) components.push({ val: practiceScore, weight: 0.45 });
  if (examScore !== null) components.push({ val: examScore, weight: 0.3 });

  const weightSum = components.reduce((acc, c) => acc + c.weight, 0);
  const overallScore =
    weightSum > 0
      ? Math.round(components.reduce((acc, c) => acc + c.val * (c.weight / weightSum), 0))
      : null;

  const passed =
    overallScore !== null &&
    overallScore >= 65 &&
    theoryActs.length >= Math.max(1, expectedTheoryCount) &&
    practiceActs.length >= Math.max(1, expectedPracticeCount) &&
    examScore !== null &&
    examScore >= 60;

  return {
    theoryScore,
    practiceScore,
    examScore,
    overallScore,
    passed,
  };
}

export function buildBootcampFinalReport(
  sessions: Record<string, BootcampSessionRecord>
): BootcampFinalReportRecord {
  const s1 = sessions['1'];
  const s2 = sessions['2'];
  const s3 = sessions['3'];
  const s4 = sessions['4'];
  const s5 = sessions['5'];
  const s6 = sessions['6'];

  const scoreOf = (s?: BootcampSessionRecord, fallback = 0): number =>
    typeof s?.overallScore === 'number' ? s.overallScore : fallback;

  const actScore = (s: BootcampSessionRecord | undefined, idPart: string, def: number): number => {
    if (!s) return def;
    const hit = Object.values(s.activities || {}).find((a) => a.activityId.includes(idPart));
    return typeof hit?.score === 'number' ? hit.score : def;
  };

  const s1Avg = scoreOf(s1);
  const s2Avg = scoreOf(s2);
  const s3Avg = scoreOf(s3);
  const s4Avg = scoreOf(s4);
  const s5Avg = scoreOf(s5);
  const s6Avg = scoreOf(s6);

  const competencyScores: Record<string, number> = {
    'Resolución de Problemas': Math.round((s1Avg * 0.6 + actScore(s6, 'algo', s6Avg) * 0.4)),
    'JavaScript y TypeScript': Math.round((s2Avg * 0.6 + actScore(s6, 'js-ts', s6Avg) * 0.4)),
    React: Math.round((s3Avg * 0.55 + actScore(s6, 'react', s6Avg) * 0.45)),
    'Gestión de Estado': Math.round(
      (actScore(s3, 'state', s3Avg) * 0.6 + actScore(s6, 'state', s6Avg) * 0.4)
    ),
    'Backend y APIs': Math.round(
      (actScore(s4, 'api', s4Avg) * 0.6 + actScore(s6, 'api', s6Avg) * 0.4)
    ),
    'Bases de Datos': Math.round(
      (actScore(s4, 'db', s4Avg) * 0.6 + actScore(s6, 'db', s6Avg) * 0.4)
    ),
    'System Design': Math.round(
      (actScore(s4, 'system', s4Avg) * 0.55 + actScore(s6, 'system', s6Avg) * 0.45)
    ),
    'Arquitectura de Software': Math.round(
      (actScore(s4, 'arch', s4Avg) * 0.55 + actScore(s6, 'arch', s6Avg) * 0.45)
    ),
    'Testing y Calidad': Math.round((s5Avg * 0.6 + actScore(s6, 'testing', s6Avg) * 0.4)),
    Seguridad: Math.round(
      (actScore(s5, 'sec', s5Avg) * 0.6 + actScore(s6, 'review', s6Avg) * 0.4)
    ),
    Comunicación: Math.round(
      (actScore(s1, 'explain', s1Avg) * 0.4 + actScore(s6, 'oral', s6Avg) * 0.6)
    ),
    'Gestión del Tiempo': Math.min(
      100,
      Math.max(
        40,
        Math.round(
          ((Object.values(sessions).filter((s) => (s.timeSpentSec || 0) >= 60).length / 6) * 50) +
            (s6Avg * 0.5)
        )
      )
    ),
  };

  const entries = Object.entries(competencyScores).sort((a, b) => b[1] - a[1]);
  const overallScore = Math.round(
    entries.reduce((acc, [, v]) => acc + v, 0) / Math.max(1, entries.length)
  );
  const strengths = entries
    .filter(([, v]) => v >= 70)
    .slice(0, 4)
    .map(([k, v]) => `${k} (${v}/100)`);
  const weaknesses = [...entries]
    .reverse()
    .filter(([, v]) => v < 75)
    .slice(0, 4)
    .map(([k, v]) => `${k} (${v}/100)`);

  const nextSteps =
    weaknesses.length > 0
      ? [
          `Reforzar prioritariamente: ${weaknesses.map((w) => w.split(' (')[0]).join(', ')}.`,
          'Repetir escenarios prácticos de State Management Lab y Architecture Lab hasta superar 80/100.',
          'Completar 2 Mock Interviews de 45 min en modo Senior/Staff antes de la entrevista real.',
        ]
      : [
          'Realizar 1 Mock Interview Mixed Senior de 60 min manteniendo consistencia de tiempos.',
          'Revisar ADRs propios en el Architecture Lab y practicar defensa oral en < 3 minutos.',
        ];

  const totalSec = Object.values(sessions).reduce((acc, s) => acc + (s.timeSpentSec || 0), 0);
  const now = Date.now();
  return {
    id: `report-${now}`,
    generatedAt: now,
    overallScore,
    passed: overallScore >= 65 && s6Avg >= 60,
    competencyScores,
    strengths: strengths.length > 0 ? strengths : ['Constancia en la evaluación integral'],
    weaknesses: weaknesses.length > 0 ? weaknesses : ['Sin brechas críticas detectadas'],
    nextSteps,
    timeSpentSec: totalSec,
    updatedAt: now,
  };
}
