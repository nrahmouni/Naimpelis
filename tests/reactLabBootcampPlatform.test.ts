import { describe, expect, it } from 'vitest';
import {
  ARCHITECTURE_10_PROMPTS,
  ARCHITECTURE_18_MODULES,
} from '../src/features/react-lab/data/architectureLabCurriculum';
import {
  BOOTCAMP_SESSIONS,
  SOFTWARE_ARCHITECTURE_24_CURRICULUM,
  STATE_MANAGEMENT_30_CURRICULUM,
} from '../src/features/react-lab/data/bootcampCurriculum';
import { CHALLENGES_CATALOG } from '../src/features/react-lab/data/challengesPart2';
import {
  STATE_LAB_10_QUESTIONS,
  STATE_LAB_LEARNING_PATHS,
  STATE_LAB_SCENARIOS,
} from '../src/features/react-lab/data/stateLabCurriculum';
import { computeRealAnalyticsSummary } from '../src/features/react-lab/engine/analyticsAggregator';
import {
  buildBootcampFinalReport,
  computeBootcampSessionScores,
  evaluateArchitectureWorkspace,
  evaluateFormalQuiz,
  evaluateWrittenRubric,
} from '../src/features/react-lab/engine/evaluationEngine';
import {
  INTERVIEWER_PERSONAS,
  MOCK_INTERVIEW_TRACKS,
  evaluateMockInterviewAttempt,
} from '../src/features/react-lab/engine/interviewerEngine';
import { compileVirtualProjectSync } from '../src/features/react-lab/engine/labCompilerWorker';
import {
  createEmptyLabState,
  mergeReactLabStates,
  migrateReactLabState,
} from '../src/shared/reactLabMerge';

describe('Technical Interview Bootcamp & Platform Integrity', () => {
  it('verifies complete 6-day bootcamp curriculum including 30 State topics, 24 Architecture topics, and no-spoiler Day 6', () => {
    expect(BOOTCAMP_SESSIONS).toHaveLength(6);
    expect(STATE_MANAGEMENT_30_CURRICULUM).toHaveLength(30);
    expect(STATE_MANAGEMENT_30_CURRICULUM.map((t) => t.number)).toEqual(
      Array.from({ length: 30 }, (_, i) => i + 1)
    );
    expect(SOFTWARE_ARCHITECTURE_24_CURRICULUM).toHaveLength(24);
    expect(SOFTWARE_ARCHITECTURE_24_CURRICULUM.map((t) => t.number)).toEqual(
      Array.from({ length: 24 }, (_, i) => i + 1)
    );

    const day6 = BOOTCAMP_SESSIONS.find((s) => s.day === 6)!;
    expect(day6.noSpoilerExam).toBe(true);
    for (const act of day6.activities) {
      expect(act.noSpoilerUntilSubmit).toBe(true);
      expect(act.hints).toEqual([]);
    }
  });

  it('compiles and AST-audits ALL Bootcamp coding reference solutions & ALL 10 State Lab reference solutions with zero TS/AST errors', () => {
    for (const session of BOOTCAMP_SESSIONS) {
      for (const act of session.activities) {
        if (act.kind === 'coding' && act.referenceFiles) {
          const res = compileVirtualProjectSync(`bootcamp-${act.id}`, act.referenceFiles);
          const errors = res.diagnostics.filter((d) => d.category === 'error');
          expect(errors, `TS compile errors in bootcamp ${act.id}`).toEqual([]);
          expect(res.audit.blockers, `AST blockers in bootcamp ${act.id}`).toEqual([]);
          expect(res.audit.passed).toBe(true);
        }
      }
    }

    expect(STATE_LAB_LEARNING_PATHS).toHaveLength(15);
    expect(STATE_LAB_SCENARIOS).toHaveLength(10);
    expect(STATE_LAB_10_QUESTIONS).toHaveLength(10);

    for (const sc of STATE_LAB_SCENARIOS) {
      const res = compileVirtualProjectSync(`statelab-${sc.id}`, sc.referenceFiles);
      const errors = res.diagnostics.filter((d) => d.category === 'error');
      expect(errors, `TS compile errors in state-lab ${sc.id}`).toEqual([]);
      expect(res.audit.blockers, `AST blockers in state-lab ${sc.id}`).toEqual([]);
      expect(res.audit.passed).toBe(true);
    }
  });

  it('enforces honest rubric evaluation (rejects empty submissions & pattern buzzwords without rationale)', () => {
    const sampleSpec = BOOTCAMP_SESSIONS[2]!.activities[0]!.writtenRubric!;
    const emptyEval = evaluateWrittenRubric('', sampleSpec);
    expect(emptyEval.score).toBe(0);
    expect(emptyEval.passed).toBe(false);

    const buzzwordOnly = evaluateWrittenRubric('Redux Zustand Context Microservices', sampleSpec);
    expect(buzzwordOnly.passed).toBe(false);
    expect(buzzwordOnly.score).toBeLessThan(65);

    const strongAnswer = evaluateWrittenRubric(
      'Los filtros y página deben vivir en URL searchParams para compartir enlaces. Los items de la lista pertenecen a server cache con staleTime e invalidación tras mutar. La selección vive en estado local con ownership del contenedor, y el total filtrado debe derivarse en render porque usar useEffect genera doble render y riesgo de desincronización. Así reducimos re-renders innecesarios.',
      sampleSpec
    );
    expect(strongAnswer.passed).toBe(true);
    expect(strongAnswer.score).toBeGreaterThanOrEqual(65);
  });

  it('evaluates Architecture Lab 18 modules & 10 prompts rejecting pattern-only answers and approving reasoned designs', () => {
    expect(ARCHITECTURE_18_MODULES).toHaveLength(18);
    expect(ARCHITECTURE_10_PROMPTS).toHaveLength(10);

    const p = ARCHITECTURE_10_PROMPTS[0]!;
    const weak = evaluateArchitectureWorkspace(
      {
        assumptions: 'Clean architecture',
        functionalReqs: 'Redux microservices',
        nonFunctionalReqs: '',
        components: [{ id: '1', name: 'A', layer: 'domain', responsibility: 'x', dependencies: '' }],
        contracts: '',
        entities: [],
        dataFlow: '',
        failureModes: '',
        scalingStrategy: '',
        alternatives: '',
        tradeoffs: '',
        adrTitle: '',
        adrDecision: '',
        adrConsequences: '',
      },
      p.expectedSignals
    );
    expect(weak.passed).toBe(false);

    const strong = evaluateArchitectureWorkspace(
      {
        assumptions: '50k DAU, 1.5k RPS pico, equipo de 6 ingenieros buscando latencia p95 < 120ms.',
        functionalReqs: 'Crear workspace, tableros, tareas, asignar permisos por rol e historial.',
        nonFunctionalReqs: 'Disponibilidad 99.9%, latencia < 120ms, control de concurrencia optimista.',
        components: [
          { id: 'c1', name: 'API Gateway', layer: 'presentation', responsibility: 'Auth y rate limit', dependencies: 'TaskUseCase' },
          { id: 'c2', name: 'TaskUseCase', layer: 'application', responsibility: 'Orquesta permisos e idempotencia', dependencies: 'TaskDomain' },
          { id: 'c3', name: 'TaskRepo', layer: 'infrastructure', responsibility: 'Persistencia Postgres con índices', dependencies: 'Postgres' },
        ],
        contracts: 'POST /api/tasks con Idempotency-Key y validación Zod + PATCH /api/tasks/:id con version ETag',
        entities: [
          { id: 'e1', name: 'Workspace', fields: 'id, owner_id', relations: '1:N Boards' },
          { id: 'e2', name: 'Task', fields: 'id, board_id, version, updated_at', relations: 'Índice compuesto board_id, updated_at' },
        ],
        dataFlow: 'Cliente envía comando con versión -> API valida permiso -> UseCase verifica dominio en workspace/tablero -> guarda tarea -> invalida cache.',
        failureModes: 'Si hay conflicto concurrente devuelve 409; ante caída temporal aplicamos timeout 2s, rollback transaccional y cola de notificaciones.',
        scalingStrategy: 'Cache por workspace y tablero con TTL + réplicas de lectura y particionado por workspace_id si crece.',
        alternatives: 'Descartamos microservicios separados por complejidad distribuida y latencia innecesaria.',
        tradeoffs: 'Elegimos monolito modular porque reduce complejidad operativa manteniendo límites claros.',
        adrTitle: 'ADR-001 Monolito Modular con Optimistic Locking',
        adrDecision: 'Adoptar monolito modular con versionado de filas porque evita joins distribuidos.',
        adrConsequences: 'Requiere disciplina en fronteras de módulo y migración sencilla futura.',
      },
      p.expectedSignals
    );
    expect(strong.passed).toBe(true);
    expect(strong.score).toBeGreaterThanOrEqual(65);
  });

  it('keeps bootcamp Theory, Practice & Exam scores separated and unlocks Session 2 cleanly upon passing', () => {
    const sesSpec = BOOTCAMP_SESSIONS[0]!;
    const quizAct = sesSpec.activities.find((a) => a.phase === 'exam')!;
    const quizRes = evaluateFormalQuiz(quizAct.quizQuestions!, {
      d1e1: 'b',
      d1e2: 'b',
      d1e3: 'a',
      d1e4: 'b',
    });
    expect(quizRes.score).toBe(100);
    expect(quizRes.passed).toBe(true);

    const scores = computeBootcampSessionScores(
      {
        day: 1,
        unlocked: true,
        startedAt: 1000,
        completedAt: 2000,
        paused: false,
        timeSpentSec: 3600,
        theoryScore: null,
        practiceScore: null,
        examScore: null,
        overallScore: null,
        passed: false,
        currentActivityId: null,
        activities: {
          'd1-diag': { activityId: 'd1-diag', phase: 'theory', status: 'passed', score: 90, attempts: 1, timeSpentSec: 600, updatedAt: 1000 },
          'd1-array-transform': { activityId: 'd1-array-transform', phase: 'practice', status: 'passed', score: 95, attempts: 1, timeSpentSec: 1200, updatedAt: 1000 },
          'd1-timed-sliding': { activityId: 'd1-timed-sliding', phase: 'practice', status: 'passed', score: 85, attempts: 1, timeSpentSec: 1200, updatedAt: 1000 },
          'd1-explain': { activityId: 'd1-explain', phase: 'practice', status: 'passed', score: 80, attempts: 1, timeSpentSec: 600, updatedAt: 1000 },
          'd1-exam': { activityId: 'd1-exam', phase: 'exam', status: 'passed', score: 100, attempts: 1, timeSpentSec: 600, updatedAt: 1000 },
        },
        updatedAt: 2000,
      },
      1,
      3
    );
    expect(scores.theoryScore).toBe(90);
    expect(scores.practiceScore).toBe(87);
    expect(scores.examScore).toBe(100);
    expect(scores.passed).toBe(true);

    const base = createEmptyLabState('RTV-TEST-1111', 1000);
    const report = buildBootcampFinalReport(base.bootcamp.sessions);
    expect(Object.keys(report.competencyScores)).toHaveLength(12);
  });

  it('evaluates all 8 Mock Interview tracks & computes real Analytics strictly without fabricated numbers', () => {
    expect(MOCK_INTERVIEW_TRACKS).toHaveLength(8);
    const mixed = MOCK_INTERVIEW_TRACKS.find((t) => t.id === 'mixed-senior')!;
    const persona = INTERVIEWER_PERSONAS['strict-senior'];
    const mockRes = evaluateMockInterviewAttempt(mixed, persona, {
      'mx-1': {
        text: 'Uso un Map para lookup O(1) en memoria y una estructura de ventana deslizante inmutable sin mutar el array de entrada, validando siempre límites negativos, tamaño máximo de caché, entrada vacía y cubriendo cada invariante con tests unitarios deterministas.',
        code: 'export function solve(xs: number[]) { const m = new Map<number, number>(); return m.size + xs.length; }',
      },
      'mx-2': {
        text: 'Separamos el estado de servidor en caché optimista con rollback explícito ante fallos, definimos puertos e interfaces en la frontera de arquitectura limpia, índices compuestos en base de datos, cola idempotente para picos y autorización en servidor asumiendo el trade-off de mayor latencia inicial.',
        code: '',
      },
    });
    expect(mockRes.overallScore).toBeGreaterThanOrEqual(65);
    expect(mockRes.answersSummary).toHaveLength(2);

    const sparseRes = evaluateMockInterviewAttempt(mixed, persona, {
      'mx-1': { text: 'No sé', code: '' },
      'mx-2': { text: '', code: '' },
    });
    expect(sparseRes.overallScore).toBeLessThan(20);

    const empty = createEmptyLabState('RTV-ZERO-0001', 1000);
    const emptyAnalytics = computeRealAnalyticsSummary(empty, CHALLENGES_CATALOG, 1000);
    expect(emptyAnalytics.totalStudyMinutes).toBe(0);
    expect(emptyAnalytics.challengesCompleted).toBe(0);
    expect(emptyAnalytics.strongestCompetency).toBeNull();
    expect(emptyAnalytics.mockInterviewsAvgScore).toBeNull();
  });

  it('verifies CRDT merge commutativity, idempotency, and v1->v3 migration across bootcamp/labs/history', () => {
    const migrated = migrateReactLabState({ userCode: 'RTV-ABCD-1234', version: 1, challengeProgress: {} }, 'RTV-FALL-BACK');
    expect(migrated.version).toBe(3);
    expect(migrated.userCode).toBe('RTV-ABCD-1234');
    expect(Object.keys(migrated.bootcamp.sessions)).toHaveLength(6);

    const a = createEmptyLabState('RTV-CRDT-0001', 1000);
    a.bootcamp.enrolled = true;
    a.bootcamp.sessions['1']!.unlocked = true;
    a.bootcamp.sessions['1']!.passed = true;
    a.bootcamp.sessions['1']!.overallScore = 88;
    a.studyTimeByDay['2026-12-03'] = 1800;

    const b = createEmptyLabState('RTV-CRDT-0001', 1200);
    b.stateLab.learningPathsCompleted['slp-01'] = 1200;
    b.studyTimeByDay['2026-12-03'] = 2400;
    b.mockInterviews.push({
      id: 'm-1',
      trackId: 'frontend',
      durationMin: 30,
      personaId: 'friendly-mid',
      startedAt: 1000,
      completedAt: 1200,
      timeSpentSec: 900,
      score: 82,
      dimensions: { 'Diagnóstico de Render': 82 },
      strengths: ['ok'],
      gaps: [],
      answersSummary: [],
      updatedAt: 1200,
    });

    const ab = mergeReactLabStates(a, b);
    const ba = mergeReactLabStates(b, a);
    expect(ab).toEqual(ba);
    expect(mergeReactLabStates(ab, ab)).toEqual(ab);
    expect(ab.bootcamp.sessions['1']!.passed).toBe(true);
    expect(ab.studyTimeByDay['2026-12-03']).toBe(2400);
    expect(ab.mockInterviews).toHaveLength(1);
    expect(ab.stateLab.learningPathsCompleted['slp-01']).toBe(1200);
  });
});
