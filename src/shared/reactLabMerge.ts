export type LabLevel = 'basico' | 'medium' | 'senior' | 'tipos';
export type LabMode = 'a-mano' | 'refactoring' | 'agente-ia';
export type CompetencyAxis =
  | 'tsEstricto'
  | 'cleanArchitecture'
  | 'asincronia'
  | 'testing'
  | 'refactoring'
  | 'auditoriaIa';

export type BootcampPhase = 'theory' | 'practice' | 'exam' | 'review';
export type ActivityCompletionStatus = 'pending' | 'in_progress' | 'passed' | 'needs_review';

export interface RubricDimensionScore {
  dimension: string;
  weight: number;
  score: number;
  maxScore: number;
  passed: boolean;
  feedback: string;
}

export interface RubricEvaluationResult {
  score: number;
  passed: boolean;
  dimensions: RubricDimensionScore[];
  passedCriteria: string[];
  failedCriteria: string[];
  explanation: string;
  suggestions: string[];
  evaluatedAt: number;
  source: 'deterministic-tests' | 'explicit-rubric' | 'hybrid';
}

export interface BootcampAttemptEntry {
  id: string;
  timestamp: number;
  score: number;
  passed: boolean;
  feedback: string;
}

export interface BootcampActivityRecord {
  activityId: string;
  phase: BootcampPhase;
  status: ActivityCompletionStatus;
  score: number | null;
  attempts: number;
  lastAnswerText?: string;
  lastSelectedOptions?: Record<string, string | string[]>;
  lastFiles?: Record<string, string>;
  lastEvaluation?: RubricEvaluationResult | null;
  attemptHistory?: BootcampAttemptEntry[];
  timeSpentSec: number;
  updatedAt: number;
}

export interface BootcampSessionRecord {
  day: 1 | 2 | 3 | 4 | 5 | 6;
  unlocked: boolean;
  startedAt: number | null;
  completedAt: number | null;
  paused: boolean;
  timeSpentSec: number;
  theoryScore: number | null;
  practiceScore: number | null;
  examScore: number | null;
  overallScore: number | null;
  passed: boolean;
  currentActivityId: string | null;
  activities: Record<string, BootcampActivityRecord>;
  updatedAt: number;
}

export interface BootcampEnrollmentRecord {
  id: string;
  enrolledAt: number;
  completedAt: number | null;
  active: boolean;
  finalScore: number | null;
  updatedAt: number;
}

export interface BootcampFinalReportRecord {
  id: string;
  generatedAt: number;
  overallScore: number;
  passed: boolean;
  competencyScores: Record<string, number>;
  strengths: string[];
  weaknesses: string[];
  nextSteps: string[];
  timeSpentSec: number;
  updatedAt: number;
}

export interface BootcampPersistedState {
  enrolled: boolean;
  activeEnrollmentId: string | null;
  enrollments: BootcampEnrollmentRecord[];
  activeSessionDay: 1 | 2 | 3 | 4 | 5 | 6;
  sessions: Record<string, BootcampSessionRecord>;
  finalReports: BootcampFinalReportRecord[];
  updatedAt: number;
}

export interface StateLabScenarioRecord {
  scenarioId: string;
  status: ActivityCompletionStatus;
  attempts: number;
  hintsRevealed: number;
  bestScore: number;
  passed: boolean;
  answers: Record<string, string>;
  codeFiles: Record<string, string>;
  testPassed: boolean;
  lastEvaluation?: RubricEvaluationResult | null;
  timeSpentSec: number;
  updatedAt: number;
}

export interface StateLabPersistedState {
  learningPathsCompleted: Record<string, number>;
  scenarios: Record<string, StateLabScenarioRecord>;
  updatedAt: number;
}

export interface ArchitectureComponentNode {
  id: string;
  name: string;
  layer: 'presentation' | 'application' | 'domain' | 'infrastructure' | 'data' | 'async';
  responsibility: string;
  dependencies: string;
}

export interface ArchitectureEntityModel {
  id: string;
  name: string;
  fields: string;
  relations: string;
}

export interface ArchitectureWorkspaceRecord {
  scenarioId: string;
  status: ActivityCompletionStatus;
  attempts: number;
  bestScore: number;
  passed: boolean;
  assumptions: string;
  functionalReqs: string;
  nonFunctionalReqs: string;
  components: ArchitectureComponentNode[];
  contracts: string;
  entities: ArchitectureEntityModel[];
  dataFlow: string;
  failureModes: string;
  scalingStrategy: string;
  alternatives: string;
  tradeoffs: string;
  adrTitle: string;
  adrDecision: string;
  adrConsequences: string;
  lastEvaluation?: RubricEvaluationResult | null;
  timeSpentSec: number;
  updatedAt: number;
}

export interface ArchitectureLabPersistedState {
  modulesCompleted: Record<string, number>;
  workspaces: Record<string, ArchitectureWorkspaceRecord>;
  updatedAt: number;
}

export interface MockInterviewAttemptRecord {
  id: string;
  trackId: string;
  durationMin: 30 | 45 | 60;
  personaId: string;
  startedAt: number;
  completedAt: number;
  timeSpentSec: number;
  score: number;
  dimensions: Record<string, number>;
  strengths: string[];
  gaps: string[];
  answersSummary: Array<{
    questionId: string;
    title: string;
    score: number;
    answerText: string;
    hasCode: boolean;
  }>;
  updatedAt: number;
}

export interface ActiveMockInterviewState {
  id: string;
  trackId: string;
  durationMin: 30 | 45 | 60;
  personaId: string;
  startedAt: number;
  accumulatedElapsedSec: number;
  paused: boolean;
  currentIndex: number;
  answers: Record<string, { text: string; code: string; updatedAt: number }>;
  updatedAt: number;
}

export interface AdaptiveQuizPersistedState {
  answeredQuestions: Record<
    string,
    { selectedOptionIds: string[]; isCorrect: boolean; timestamp: number }
  >;
  failedQueue: string[];
  streak: number;
  bestStreak: number;
  totalScore: number;
  updatedAt: number;
}

export interface DrillProgressRecord {
  drillId: string;
  category: string;
  passed: boolean;
  attempts: number;
  lastScore: number;
  lastFiles?: Record<string, string>;
  updatedAt: number;
}

export interface LearningActivityEvent {
  id: string;
  timestamp: number;
  kind:
    | 'challenge'
    | 'bootcamp'
    | 'state_lab'
    | 'architecture_lab'
    | 'mock_interview'
    | 'drill'
    | 'quiz'
    | 'playbook';
  targetId: string;
  title: string;
  score: number;
  durationSec: number;
  passed: boolean;
  detail: string;
}

export interface LabUserSettings {
  dailyGoalMinutes: number;
  targetLevel: 'mid' | 'senior' | 'staff';
  strictNoAiMode: boolean;
  compactEditor: boolean;
  updatedAt: number;
}

export interface LabCommitSnapshot {
  id: string;
  challengeId: string;
  message: string;
  createdAt: number;
  passed: boolean;
  score: number;
  files: Record<string, string>;
}

export interface ChallengeProgressRecord {
  challengeId: string;
  passed: boolean;
  bestScore: number;
  bestTimeMs: number | null;
  attempts: number;
  astWarnings: number;
  astBlockers: number;
  lastFiles: Record<string, string>;
  commits: LabCommitSnapshot[];
  updatedAt: number;
}

export interface FlashcardSm2Record {
  cardId: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  dueAt: number;
  lastReviewedAt: number;
  updatedAt: number;
}

export interface PersonalNoteRecord {
  id: string;
  title: string;
  content: string;
  challengeId?: string;
  updatedAt: number;
}

export interface PlaybookProgressRecord {
  playbookId: string;
  completed: boolean;
  fixSolved: boolean;
  updatedAt: number;
}

export interface GlossaryCustomTerm {
  id: string;
  term: string;
  definition: string;
  example: string;
  updatedAt: number;
}

export interface SimulacroAttemptRecord {
  id: string;
  startedAt: number;
  completedAt: number;
  totalScore: number;
  phaseScores: {
    aMano: number;
    refactoring: number;
    agenteIa: number;
  };
  pivotResolved: boolean;
  defenseNotes: string;
  updatedAt: number;
}

export interface ActiveSimulacroState {
  running: boolean;
  startedAt: number | null;
  accumulatedElapsedSec: number;
  phaseIndex: number;
  checks: Record<string, boolean>;
  pivotResolved: boolean;
  defenseNotes: string;
  defenseCountdownSec: number;
  defenseRunning: boolean;
  updatedAt: number;
}

export interface StudyPlanRecord {
  horizonDays: 7 | 14 | 30;
  completedTaskIds: string[];
  updatedAt: number;
}

export interface GoogleAccountBinding {
  sub: string;
  email: string;
  name: string;
  picture?: string;
}

export interface ReactLabPersistedState {
  version: number;
  userCode: string;
  deviceId?: string;
  revision: number;
  updatedAt: number;
  googleAccount?: GoogleAccountBinding | null;
  challengeProgress: Record<string, ChallengeProgressRecord>;
  flashcards: Record<string, FlashcardSm2Record>;
  notes: Record<string, PersonalNoteRecord>;
  playbookProgress: Record<string, PlaybookProgressRecord>;
  glossaryTerms: Record<string, GlossaryCustomTerm>;
  codeSmellsReviewed: Record<string, number>;
  dailyWarmupsCompleted: Record<string, number>;
  simulacroHistory: SimulacroAttemptRecord[];
  activeSimulacro?: ActiveSimulacroState | null;
  studyPlan: StudyPlanRecord;
  bootcamp: BootcampPersistedState;
  stateLab: StateLabPersistedState;
  architectureLab: ArchitectureLabPersistedState;
  mockInterviews: MockInterviewAttemptRecord[];
  activeMockInterview?: ActiveMockInterviewState | null;
  adaptiveQuiz: AdaptiveQuizPersistedState;
  drillProgress: Record<string, DrillProgressRecord>;
  learningHistory: LearningActivityEvent[];
  studyTimeByDay: Record<string, number>;
  challengeStudyTimeSec: Record<string, number>;
  achievements: Record<string, number>;
  settings: LabUserSettings;
  tombstones?: Record<string, number>;
}

export const USER_CODE_REGEX = /^RTV-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function stripPrototypePollution<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripPrototypePollution(item)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (UNSAFE_KEYS.has(k)) continue;
    clean[k] = stripPrototypePollution(v);
  }
  return clean as T;
}

export function normalizeReactLabUserCode(raw: string): string {
  const clean = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  if (USER_CODE_REGEX.test(clean)) return clean;
  const compact = clean.replace(/-/g, '');
  if (compact.startsWith('RTV') && compact.length >= 11) {
    return `RTV-${compact.slice(3, 7)}-${compact.slice(7, 11)}`;
  }
  if (/^[A-Z0-9]{8,}$/.test(compact)) {
    return `RTV-${compact.slice(0, 4)}-${compact.slice(4, 8)}`;
  }
  return '';
}

export function deriveUserCodeFromSeed(seed: string): string {
  const clean = String(seed || '').trim();
  let h1 = 2166136261;
  let h2 = 374761393;
  for (let i = 0; i < clean.length; i += 1) {
    const c = clean.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822519);
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const encodeBlock = (val: number): string => {
    let v = val >>> 0;
    let out = '';
    for (let i = 0; i < 4; i += 1) {
      const idx = (v >>> 0) % alphabet.length;
      out += alphabet[idx]!;
      v = (Math.floor(v / alphabet.length) ^ ((v << 3) >>> 0)) >>> 0;
    }
    return out;
  };
  return `RTV-${encodeBlock(h1)}-${encodeBlock(h2)}`;
}

function getCryptoBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
    return bytes;
  }
  for (let i = 0; i < length; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

export function generateRandomUserCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = getCryptoBytes(8);
  const encodeSlice = (offset: number): string => {
    let out = '';
    for (let i = 0; i < 4; i += 1) {
      out += alphabet[bytes[offset + i] % alphabet.length];
    }
    return out;
  };
  return `RTV-${encodeSlice(0)}-${encodeSlice(4)}`;
}

export function generateDeviceId(): string {
  const bytes = getCryptoBytes(6);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function createEmptyBootcampState(timestamp = Date.now()): BootcampPersistedState {
  const sessions: Record<string, BootcampSessionRecord> = {};
  for (const day of [1, 2, 3, 4, 5, 6] as const) {
    sessions[String(day)] = {
      day,
      unlocked: false,
      startedAt: null,
      completedAt: null,
      paused: false,
      timeSpentSec: 0,
      theoryScore: null,
      practiceScore: null,
      examScore: null,
      overallScore: null,
      passed: false,
      currentActivityId: null,
      activities: {},
      updatedAt: timestamp,
    };
  }
  return {
    enrolled: false,
    activeEnrollmentId: null,
    enrollments: [],
    activeSessionDay: 1,
    sessions,
    finalReports: [],
    updatedAt: timestamp,
  };
}

export function createEmptyLabState(userCode: string, timestamp = Date.now()): ReactLabPersistedState {
  return {
    version: 3,
    userCode,
    deviceId: generateDeviceId(),
    revision: 1,
    updatedAt: timestamp,
    googleAccount: null,
    challengeProgress: {},
    flashcards: {},
    notes: {},
    playbookProgress: {},
    glossaryTerms: {},
    codeSmellsReviewed: {},
    dailyWarmupsCompleted: {},
    simulacroHistory: [],
    activeSimulacro: null,
    studyPlan: {
      horizonDays: 14,
      completedTaskIds: [],
      updatedAt: timestamp,
    },
    bootcamp: createEmptyBootcampState(timestamp),
    stateLab: {
      learningPathsCompleted: {},
      scenarios: {},
      updatedAt: timestamp,
    },
    architectureLab: {
      modulesCompleted: {},
      workspaces: {},
      updatedAt: timestamp,
    },
    mockInterviews: [],
    activeMockInterview: null,
    adaptiveQuiz: {
      answeredQuestions: {},
      failedQueue: [],
      streak: 0,
      bestStreak: 0,
      totalScore: 0,
      updatedAt: timestamp,
    },
    drillProgress: {},
    learningHistory: [],
    studyTimeByDay: {},
    challengeStudyTimeSec: {},
    achievements: {},
    settings: {
      dailyGoalMinutes: 90,
      targetLevel: 'senior',
      strictNoAiMode: false,
      compactEditor: false,
      updatedAt: timestamp,
    },
    tombstones: {},
  };
}

export function migrateReactLabState(
  raw: unknown,
  fallbackUserCode: string
): ReactLabPersistedState {
  const baseTs =
    raw && typeof raw === 'object' && typeof (raw as { updatedAt?: unknown }).updatedAt === 'number'
      ? (raw as { updatedAt: number }).updatedAt
      : Date.now();
  const base = createEmptyLabState(fallbackUserCode, baseTs);
  if (!raw || typeof raw !== 'object') return base;
  const sanitized = stripPrototypePollution(raw as Partial<ReactLabPersistedState>);
  const rawCandidate =
    typeof sanitized.userCode === 'string' && !sanitized.userCode.toLowerCase().includes('undefined')
      ? normalizeReactLabUserCode(sanitized.userCode)
      : '';
  const resolvedCode = (USER_CODE_REGEX.test(rawCandidate) && rawCandidate) || fallbackUserCode;

  const mergedSessions = { ...base.bootcamp.sessions };
  if (sanitized.bootcamp?.sessions) {
    for (const [k, v] of Object.entries(sanitized.bootcamp.sessions)) {
      if (v && typeof v === 'object') {
        mergedSessions[k] = {
          ...(mergedSessions[k] || base.bootcamp.sessions['1']),
          ...v,
          activities: v.activities || {},
        };
      }
    }
  }

  return {
    ...base,
    ...sanitized,
    version: 3,
    userCode: resolvedCode,
    deviceId: typeof sanitized.deviceId === 'string' && sanitized.deviceId ? sanitized.deviceId : base.deviceId,
    revision: typeof sanitized.revision === 'number' && sanitized.revision >= 0 ? sanitized.revision : 1,
    updatedAt: typeof sanitized.updatedAt === 'number' && sanitized.updatedAt >= 0 ? sanitized.updatedAt : base.updatedAt,
    challengeProgress: sanitized.challengeProgress || {},
    flashcards: sanitized.flashcards || {},
    notes: sanitized.notes || {},
    playbookProgress: sanitized.playbookProgress || {},
    glossaryTerms: sanitized.glossaryTerms || {},
    codeSmellsReviewed: sanitized.codeSmellsReviewed || {},
    dailyWarmupsCompleted: sanitized.dailyWarmupsCompleted || {},
    simulacroHistory: Array.isArray(sanitized.simulacroHistory) ? sanitized.simulacroHistory : [],
    activeSimulacro: sanitized.activeSimulacro ?? null,
    studyPlan: sanitized.studyPlan || base.studyPlan,
    bootcamp: {
      ...base.bootcamp,
      ...(sanitized.bootcamp || {}),
      enrollments: Array.isArray(sanitized.bootcamp?.enrollments) ? sanitized.bootcamp.enrollments : [],
      finalReports: Array.isArray(sanitized.bootcamp?.finalReports) ? sanitized.bootcamp.finalReports : [],
      sessions: mergedSessions,
    },
    stateLab: {
      ...base.stateLab,
      ...(sanitized.stateLab || {}),
      learningPathsCompleted: sanitized.stateLab?.learningPathsCompleted || {},
      scenarios: sanitized.stateLab?.scenarios || {},
    },
    architectureLab: {
      ...base.architectureLab,
      ...(sanitized.architectureLab || {}),
      modulesCompleted: sanitized.architectureLab?.modulesCompleted || {},
      workspaces: sanitized.architectureLab?.workspaces || {},
    },
    mockInterviews: Array.isArray(sanitized.mockInterviews) ? sanitized.mockInterviews : [],
    activeMockInterview: sanitized.activeMockInterview ?? null,
    adaptiveQuiz: {
      ...base.adaptiveQuiz,
      ...(sanitized.adaptiveQuiz || {}),
      answeredQuestions: sanitized.adaptiveQuiz?.answeredQuestions || {},
      failedQueue: Array.isArray(sanitized.adaptiveQuiz?.failedQueue)
        ? sanitized.adaptiveQuiz.failedQueue
        : [],
    },
    drillProgress: sanitized.drillProgress || {},
    learningHistory: Array.isArray(sanitized.learningHistory) ? sanitized.learningHistory : [],
    studyTimeByDay: sanitized.studyTimeByDay || {},
    challengeStudyTimeSec: sanitized.challengeStudyTimeSec || {},
    achievements: sanitized.achievements || {},
    settings: {
      ...base.settings,
      ...(sanitized.settings || {}),
    },
    tombstones: sanitized.tombstones || {},
  };
}

function canonicalString(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalString(v)).join(',')}]`;
  }
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalString((value as Record<string, unknown>)[k])}`).join(',')}}`;
}

/**
 * Total-order deterministic selector ensuring commutativity, associativity, and idempotency
 * even when two records share the exact same millisecond updatedAt timestamp.
 */
function pickWinnerByTimestamp<T>(
  a: T,
  b: T,
  tsA: number,
  tsB: number
): { winner: T; loser: T } {
  if (tsA > tsB) return { winner: a, loser: b };
  if (tsB > tsA) return { winner: b, loser: a };
  return canonicalString(a) >= canonicalString(b)
    ? { winner: a, loser: b }
    : { winner: b, loser: a };
}

function mergeCommits(
  a: LabCommitSnapshot[] = [],
  b: LabCommitSnapshot[] = []
): LabCommitSnapshot[] {
  const map = new Map<string, LabCommitSnapshot>();
  for (const item of [...a, ...b]) {
    if (!item || typeof item.id !== 'string') continue;
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
    } else {
      map.set(
        item.id,
        pickWinnerByTimestamp(item, prev, item.createdAt || 0, prev.createdAt || 0).winner
      );
    }
  }
  return Array.from(map.values())
    .sort((x, y) => (y.createdAt - x.createdAt) || x.id.localeCompare(y.id))
    .slice(0, 30);
}

function mergeChallengeProgress(
  a: Record<string, ChallengeProgressRecord>,
  b: Record<string, ChallengeProgressRecord>
): Record<string, ChallengeProgressRecord> {
  const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).sort();
  const out: Record<string, ChallengeProgressRecord> = {};
  for (const key of keys) {
    const left = a[key];
    const right = b[key];
    if (!left) {
      out[key] = right;
      continue;
    }
    if (!right) {
      out[key] = left;
      continue;
    }
    const { winner: newer, loser: older } = pickWinnerByTimestamp(
      left,
      right,
      left.updatedAt || 0,
      right.updatedAt || 0
    );
    const bestTimeCandidates = [left.bestTimeMs, right.bestTimeMs].filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
    );
    const newerFiles = newer.lastFiles || {};
    const olderFiles = older.lastFiles || {};
    out[key] = {
      challengeId: key,
      passed: Boolean(left.passed || right.passed),
      bestScore: Math.max(left.bestScore || 0, right.bestScore || 0),
      bestTimeMs: bestTimeCandidates.length > 0 ? Math.min(...bestTimeCandidates) : null,
      attempts: Math.max(left.attempts || 0, right.attempts || 0),
      astWarnings: newer.astWarnings ?? older.astWarnings ?? 0,
      astBlockers: newer.astBlockers ?? older.astBlockers ?? 0,
      lastFiles: Object.keys(newerFiles).length > 0 ? newerFiles : olderFiles,
      commits: mergeCommits(left.commits, right.commits),
      updatedAt: Math.max(left.updatedAt || 0, right.updatedAt || 0),
    };
  }
  return out;
}

function mergeByUpdatedAt<T extends { updatedAt: number }>(
  a: Record<string, T>,
  b: Record<string, T>
): Record<string, T> {
  const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).sort();
  const out: Record<string, T> = {};
  for (const k of keys) {
    const left = a[k];
    const right = b[k];
    if (!left) out[k] = right;
    else if (!right) out[k] = left;
    else out[k] = pickWinnerByTimestamp(left, right, left.updatedAt || 0, right.updatedAt || 0).winner;
  }
  return out;
}

function mergeNumberMaxMap(
  a: Record<string, number>,
  b: Record<string, number>
): Record<string, number> {
  const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).sort();
  const out: Record<string, number> = {};
  for (const k of keys) {
    out[k] = Math.max(a[k] || 0, b[k] || 0);
  }
  return out;
}

function applyTombstones<T extends { updatedAt: number }>(
  map: Record<string, T>,
  tombstones: Record<string, number>,
  prefix: string
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(map)) {
    const deletedAt = tombstones[`${prefix}:${k}`] || 0;
    if (deletedAt > (v.updatedAt || 0)) continue;
    out[k] = v;
  }
  return out;
}

function mergeActiveSimulacro(
  a?: ActiveSimulacroState | null,
  b?: ActiveSimulacroState | null
): ActiveSimulacroState | null {
  if (!a && !b) return null;
  if (!a) return b || null;
  if (!b) return a;
  const { winner, loser } = pickWinnerByTimestamp(a, b, a.updatedAt || 0, b.updatedAt || 0);
  const mergedChecks: Record<string, boolean> = {};
  for (const k of Array.from(new Set([...Object.keys(a.checks || {}), ...Object.keys(b.checks || {})])).sort()) {
    mergedChecks[k] = Boolean(winner.checks?.[k] ?? loser.checks?.[k]);
  }
  return {
    ...winner,
    checks: mergedChecks,
    pivotResolved: Boolean(a.pivotResolved || b.pivotResolved),
    updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0),
  };
}

function maxNullableNumber(a: number | null | undefined, b: number | null | undefined): number | null {
  const vals = [a, b].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return vals.length > 0 ? Math.max(...vals) : null;
}

function minNullableNumber(a: number | null | undefined, b: number | null | undefined): number | null {
  const vals = [a, b].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return vals.length > 0 ? Math.min(...vals) : null;
}

function mergeArrayById<T extends { id: string; updatedAt: number }>(
  a: T[] = [],
  b: T[] = [],
  sortFn: (x: T, y: T) => number,
  cap = 50
): T[] {
  const map = new Map<string, T>();
  for (const item of [...a, ...b]) {
    if (!item || typeof item.id !== 'string') continue;
    const prev = map.get(item.id);
    if (!prev) map.set(item.id, item);
    else map.set(item.id, pickWinnerByTimestamp(item, prev, item.updatedAt || 0, prev.updatedAt || 0).winner);
  }
  return Array.from(map.values()).sort(sortFn).slice(0, cap);
}

function mergeBootcampActivities(
  a: Record<string, BootcampActivityRecord> = {},
  b: Record<string, BootcampActivityRecord> = {}
): Record<string, BootcampActivityRecord> {
  const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).sort();
  const out: Record<string, BootcampActivityRecord> = {};
  for (const k of keys) {
    const left = a[k];
    const right = b[k];
    if (!left) {
      out[k] = right;
      continue;
    }
    if (!right) {
      out[k] = left;
      continue;
    }
    const { winner: newer } = pickWinnerByTimestamp(left, right, left.updatedAt || 0, right.updatedAt || 0);
    const attemptMap = new Map<string, BootcampAttemptEntry>();
    for (const att of [...(left.attemptHistory || []), ...(right.attemptHistory || [])]) {
      if (!att || typeof att.id !== 'string') continue;
      const prev = attemptMap.get(att.id);
      if (!prev) attemptMap.set(att.id, att);
      else attemptMap.set(att.id, pickWinnerByTimestamp(att, prev, att.timestamp || 0, prev.timestamp || 0).winner);
    }
    const passedAnywhere = left.status === 'passed' || right.status === 'passed';
    out[k] = {
      ...newer,
      status: passedAnywhere ? 'passed' : newer.status,
      score: maxNullableNumber(left.score, right.score),
      attempts: Math.max(left.attempts || 0, right.attempts || 0),
      timeSpentSec: Math.max(left.timeSpentSec || 0, right.timeSpentSec || 0),
      attemptHistory: Array.from(attemptMap.values())
        .sort((x, y) => (y.timestamp - x.timestamp) || x.id.localeCompare(y.id))
        .slice(0, 12),
      updatedAt: Math.max(left.updatedAt || 0, right.updatedAt || 0),
    };
  }
  return out;
}

function mergeBootcampState(
  a?: BootcampPersistedState,
  b?: BootcampPersistedState
): BootcampPersistedState {
  const left = a || createEmptyBootcampState(0);
  const right = b || createEmptyBootcampState(0);
  const newer = pickWinnerByTimestamp(left, right, left.updatedAt || 0, right.updatedAt || 0).winner;

  const sessionKeys = Array.from(
    new Set([...Object.keys(left.sessions || {}), ...Object.keys(right.sessions || {}), '1', '2', '3', '4', '5', '6'])
  ).sort();
  const sessions: Record<string, BootcampSessionRecord> = {};
  for (const key of sessionKeys) {
    const ls = left.sessions?.[key];
    const rs = right.sessions?.[key];
    if (!ls && !rs) continue;
    if (!ls) {
      sessions[key] = rs!;
      continue;
    }
    if (!rs) {
      sessions[key] = ls;
      continue;
    }
    const win = pickWinnerByTimestamp(ls, rs, ls.updatedAt || 0, rs.updatedAt || 0).winner;
    sessions[key] = {
      ...win,
      unlocked: Boolean(ls.unlocked || rs.unlocked),
      passed: Boolean(ls.passed || rs.passed),
      startedAt: minNullableNumber(ls.startedAt, rs.startedAt),
      completedAt: minNullableNumber(ls.completedAt, rs.completedAt),
      timeSpentSec: Math.max(ls.timeSpentSec || 0, rs.timeSpentSec || 0),
      theoryScore: maxNullableNumber(ls.theoryScore, rs.theoryScore),
      practiceScore: maxNullableNumber(ls.practiceScore, rs.practiceScore),
      examScore: maxNullableNumber(ls.examScore, rs.examScore),
      overallScore: maxNullableNumber(ls.overallScore, rs.overallScore),
      activities: mergeBootcampActivities(ls.activities, rs.activities),
      updatedAt: Math.max(ls.updatedAt || 0, rs.updatedAt || 0),
    };
  }

  return {
    enrolled: Boolean(left.enrolled || right.enrolled),
    activeEnrollmentId: newer.activeEnrollmentId ?? left.activeEnrollmentId ?? right.activeEnrollmentId,
    enrollments: mergeArrayById(
      left.enrollments,
      right.enrollments,
      (x, y) => (y.enrolledAt - x.enrolledAt) || x.id.localeCompare(y.id),
      20
    ),
    activeSessionDay: newer.activeSessionDay || 1,
    sessions,
    finalReports: mergeArrayById(
      left.finalReports,
      right.finalReports,
      (x, y) => (y.generatedAt - x.generatedAt) || x.id.localeCompare(y.id),
      20
    ),
    updatedAt: Math.max(left.updatedAt || 0, right.updatedAt || 0),
  };
}

function mergeStateLab(
  a?: StateLabPersistedState,
  b?: StateLabPersistedState
): StateLabPersistedState {
  const left = a || { learningPathsCompleted: {}, scenarios: {}, updatedAt: 0 };
  const right = b || { learningPathsCompleted: {}, scenarios: {}, updatedAt: 0 };
  const keys = Array.from(
    new Set([...Object.keys(left.scenarios || {}), ...Object.keys(right.scenarios || {})])
  ).sort();
  const scenarios: Record<string, StateLabScenarioRecord> = {};
  for (const k of keys) {
    const ls = left.scenarios?.[k];
    const rs = right.scenarios?.[k];
    if (!ls) {
      scenarios[k] = rs!;
      continue;
    }
    if (!rs) {
      scenarios[k] = ls;
      continue;
    }
    const win = pickWinnerByTimestamp(ls, rs, ls.updatedAt || 0, rs.updatedAt || 0).winner;
    scenarios[k] = {
      ...win,
      passed: Boolean(ls.passed || rs.passed),
      testPassed: Boolean(ls.testPassed || rs.testPassed),
      status: ls.passed || rs.passed ? 'passed' : win.status,
      bestScore: Math.max(ls.bestScore || 0, rs.bestScore || 0),
      attempts: Math.max(ls.attempts || 0, rs.attempts || 0),
      hintsRevealed: Math.max(ls.hintsRevealed || 0, rs.hintsRevealed || 0),
      timeSpentSec: Math.max(ls.timeSpentSec || 0, rs.timeSpentSec || 0),
      updatedAt: Math.max(ls.updatedAt || 0, rs.updatedAt || 0),
    };
  }
  return {
    learningPathsCompleted: mergeNumberMaxMap(
      left.learningPathsCompleted || {},
      right.learningPathsCompleted || {}
    ),
    scenarios,
    updatedAt: Math.max(left.updatedAt || 0, right.updatedAt || 0),
  };
}

function mergeArchitectureLab(
  a?: ArchitectureLabPersistedState,
  b?: ArchitectureLabPersistedState
): ArchitectureLabPersistedState {
  const left = a || { modulesCompleted: {}, workspaces: {}, updatedAt: 0 };
  const right = b || { modulesCompleted: {}, workspaces: {}, updatedAt: 0 };
  const keys = Array.from(
    new Set([...Object.keys(left.workspaces || {}), ...Object.keys(right.workspaces || {})])
  ).sort();
  const workspaces: Record<string, ArchitectureWorkspaceRecord> = {};
  for (const k of keys) {
    const lw = left.workspaces?.[k];
    const rw = right.workspaces?.[k];
    if (!lw) {
      workspaces[k] = rw!;
      continue;
    }
    if (!rw) {
      workspaces[k] = lw;
      continue;
    }
    const win = pickWinnerByTimestamp(lw, rw, lw.updatedAt || 0, rw.updatedAt || 0).winner;
    workspaces[k] = {
      ...win,
      passed: Boolean(lw.passed || rw.passed),
      status: lw.passed || rw.passed ? 'passed' : win.status,
      bestScore: Math.max(lw.bestScore || 0, rw.bestScore || 0),
      attempts: Math.max(lw.attempts || 0, rw.attempts || 0),
      timeSpentSec: Math.max(lw.timeSpentSec || 0, rw.timeSpentSec || 0),
      updatedAt: Math.max(lw.updatedAt || 0, rw.updatedAt || 0),
    };
  }
  return {
    modulesCompleted: mergeNumberMaxMap(left.modulesCompleted || {}, right.modulesCompleted || {}),
    workspaces,
    updatedAt: Math.max(left.updatedAt || 0, right.updatedAt || 0),
  };
}

function mergeAdaptiveQuiz(
  a?: AdaptiveQuizPersistedState,
  b?: AdaptiveQuizPersistedState
): AdaptiveQuizPersistedState {
  const left = a || { answeredQuestions: {}, failedQueue: [], streak: 0, bestStreak: 0, totalScore: 0, updatedAt: 0 };
  const right = b || { answeredQuestions: {}, failedQueue: [], streak: 0, bestStreak: 0, totalScore: 0, updatedAt: 0 };
  const newer = pickWinnerByTimestamp(left, right, left.updatedAt || 0, right.updatedAt || 0).winner;
  const qKeys = Array.from(
    new Set([...Object.keys(left.answeredQuestions || {}), ...Object.keys(right.answeredQuestions || {})])
  ).sort();
  const answeredQuestions: AdaptiveQuizPersistedState['answeredQuestions'] = {};
  for (const k of qKeys) {
    const lq = left.answeredQuestions?.[k];
    const rq = right.answeredQuestions?.[k];
    if (!lq) answeredQuestions[k] = rq!;
    else if (!rq) answeredQuestions[k] = lq;
    else answeredQuestions[k] = pickWinnerByTimestamp(lq, rq, lq.timestamp || 0, rq.timestamp || 0).winner;
  }
  return {
    answeredQuestions,
    failedQueue: newer.failedQueue || [],
    streak: newer.streak || 0,
    bestStreak: Math.max(left.bestStreak || 0, right.bestStreak || 0),
    totalScore: Math.max(left.totalScore || 0, right.totalScore || 0),
    updatedAt: Math.max(left.updatedAt || 0, right.updatedAt || 0),
  };
}

function mergeActiveMockInterview(
  a?: ActiveMockInterviewState | null,
  b?: ActiveMockInterviewState | null,
  tombstones: Record<string, number> = {}
): ActiveMockInterviewState | null {
  const aCleared = a && (tombstones[`mock:${a.id}`] || 0) >= (a.updatedAt || 0) ? null : a || null;
  const bCleared = b && (tombstones[`mock:${b.id}`] || 0) >= (b.updatedAt || 0) ? null : b || null;
  if (!aCleared && !bCleared) return null;
  if (!aCleared) return bCleared;
  if (!bCleared) return aCleared;
  return pickWinnerByTimestamp(aCleared, bCleared, aCleared.updatedAt || 0, bCleared.updatedAt || 0).winner;
}

/**
 * Pure algebraic CRDT-style LWW-Element-Set + Grow-Only-Max merge.
 * Strictly commutative, associative, and idempotent (zero clock reads / Date.now()).
 */
export function mergeReactLabStates(
  localRaw: ReactLabPersistedState,
  remoteRaw: ReactLabPersistedState
): ReactLabPersistedState {
  const local = stripPrototypePollution(localRaw);
  const remote = stripPrototypePollution(remoteRaw);
  const { winner: newer, loser: older } = pickWinnerByTimestamp(
    local,
    remote,
    local.updatedAt || 0,
    remote.updatedAt || 0
  );

  const tombstones = mergeNumberMaxMap(local.tombstones || {}, remote.tombstones || {});

  const playbookKeys = Array.from(
    new Set([
      ...Object.keys(local.playbookProgress || {}),
      ...Object.keys(remote.playbookProgress || {}),
    ])
  ).sort();
  const playbookProgress: Record<string, PlaybookProgressRecord> = {};
  for (const k of playbookKeys) {
    const l = local.playbookProgress?.[k];
    const r = remote.playbookProgress?.[k];
    if (!l) playbookProgress[k] = r;
    else if (!r) playbookProgress[k] = l;
    else {
      playbookProgress[k] = {
        playbookId: k,
        completed: Boolean(l.completed || r.completed),
        fixSolved: Boolean(l.fixSolved || r.fixSolved),
        updatedAt: Math.max(l.updatedAt || 0, r.updatedAt || 0),
      };
    }
  }

  const drillKeys = Array.from(
    new Set([...Object.keys(local.drillProgress || {}), ...Object.keys(remote.drillProgress || {})])
  ).sort();
  const drillProgress: Record<string, DrillProgressRecord> = {};
  for (const k of drillKeys) {
    const l = local.drillProgress?.[k];
    const r = remote.drillProgress?.[k];
    if (!l) drillProgress[k] = r;
    else if (!r) drillProgress[k] = l;
    else {
      const win = pickWinnerByTimestamp(l, r, l.updatedAt || 0, r.updatedAt || 0).winner;
      drillProgress[k] = {
        ...win,
        passed: Boolean(l.passed || r.passed),
        attempts: Math.max(l.attempts || 0, r.attempts || 0),
        lastScore: Math.max(l.lastScore || 0, r.lastScore || 0),
        updatedAt: Math.max(l.updatedAt || 0, r.updatedAt || 0),
      };
    }
  }

  const simMap = new Map<string, SimulacroAttemptRecord>();
  for (const entry of [...(local.simulacroHistory || []), ...(remote.simulacroHistory || [])]) {
    if (!entry || typeof entry.id !== 'string') continue;
    const prev = simMap.get(entry.id);
    if (!prev) {
      simMap.set(entry.id, entry);
    } else {
      simMap.set(
        entry.id,
        pickWinnerByTimestamp(entry, prev, entry.updatedAt || 0, prev.updatedAt || 0).winner
      );
    }
  }

  const historyMap = new Map<string, LearningActivityEvent>();
  for (const ev of [...(local.learningHistory || []), ...(remote.learningHistory || [])]) {
    if (!ev || typeof ev.id !== 'string') continue;
    const prev = historyMap.get(ev.id);
    if (!prev) historyMap.set(ev.id, ev);
    else historyMap.set(ev.id, pickWinnerByTimestamp(ev, prev, ev.timestamp || 0, prev.timestamp || 0).winner);
  }

  const mergedCompletedTasks = Array.from(
    new Set([
      ...(local.studyPlan?.completedTaskIds || []),
      ...(remote.studyPlan?.completedTaskIds || []),
    ])
  ).sort();
  const newerStudyPlan = pickWinnerByTimestamp(
    local.studyPlan || { horizonDays: 14 as const, completedTaskIds: [], updatedAt: 0 },
    remote.studyPlan || { horizonDays: 14 as const, completedTaskIds: [], updatedAt: 0 },
    local.studyPlan?.updatedAt || 0,
    remote.studyPlan?.updatedAt || 0
  ).winner;

  const resolvedUserCode =
    local.userCode === remote.userCode
      ? local.userCode
      : newer.userCode || older.userCode;

  const mergedNotes = applyTombstones(
    mergeByUpdatedAt(local.notes || {}, remote.notes || {}),
    tombstones,
    'note'
  );
  const mergedGlossary = applyTombstones(
    mergeByUpdatedAt(local.glossaryTerms || {}, remote.glossaryTerms || {}),
    tombstones,
    'glossary'
  );

  const defaultSettings: LabUserSettings = {
    dailyGoalMinutes: 90,
    targetLevel: 'senior',
    strictNoAiMode: false,
    compactEditor: false,
    updatedAt: 0,
  };
  const winSettings = pickWinnerByTimestamp(
    local.settings || defaultSettings,
    remote.settings || defaultSettings,
    local.settings?.updatedAt || 0,
    remote.settings?.updatedAt || 0
  ).winner;

  return {
    version: Math.max(local.version || 3, remote.version || 3, 3),
    userCode: resolvedUserCode,
    deviceId: newer.deviceId || older.deviceId,
    revision: Math.max(local.revision || 1, remote.revision || 1),
    updatedAt: Math.max(local.updatedAt || 0, remote.updatedAt || 0),
    googleAccount: newer.googleAccount || older.googleAccount || null,
    challengeProgress: mergeChallengeProgress(
      local.challengeProgress || {},
      remote.challengeProgress || {}
    ),
    flashcards: mergeByUpdatedAt(local.flashcards || {}, remote.flashcards || {}),
    notes: mergedNotes,
    playbookProgress,
    glossaryTerms: mergedGlossary,
    codeSmellsReviewed: mergeNumberMaxMap(
      local.codeSmellsReviewed || {},
      remote.codeSmellsReviewed || {}
    ),
    dailyWarmupsCompleted: mergeNumberMaxMap(
      local.dailyWarmupsCompleted || {},
      remote.dailyWarmupsCompleted || {}
    ),
    simulacroHistory: Array.from(simMap.values())
      .sort((x, y) => (y.completedAt - x.completedAt) || x.id.localeCompare(y.id))
      .slice(0, 20),
    activeSimulacro: mergeActiveSimulacro(local.activeSimulacro, remote.activeSimulacro),
    studyPlan: {
      horizonDays: newerStudyPlan.horizonDays || 14,
      completedTaskIds: mergedCompletedTasks,
      updatedAt: Math.max(local.studyPlan?.updatedAt || 0, remote.studyPlan?.updatedAt || 0),
    },
    bootcamp: mergeBootcampState(local.bootcamp, remote.bootcamp),
    stateLab: mergeStateLab(local.stateLab, remote.stateLab),
    architectureLab: mergeArchitectureLab(local.architectureLab, remote.architectureLab),
    mockInterviews: mergeArrayById(
      local.mockInterviews,
      remote.mockInterviews,
      (x, y) => (y.completedAt - x.completedAt) || x.id.localeCompare(y.id),
      40
    ),
    activeMockInterview: mergeActiveMockInterview(
      local.activeMockInterview,
      remote.activeMockInterview,
      tombstones
    ),
    adaptiveQuiz: mergeAdaptiveQuiz(local.adaptiveQuiz, remote.adaptiveQuiz),
    drillProgress,
    learningHistory: Array.from(historyMap.values())
      .sort((x, y) => (y.timestamp - x.timestamp) || x.id.localeCompare(y.id))
      .slice(0, 200),
    studyTimeByDay: mergeNumberMaxMap(local.studyTimeByDay || {}, remote.studyTimeByDay || {}),
    challengeStudyTimeSec: mergeNumberMaxMap(
      local.challengeStudyTimeSec || {},
      remote.challengeStudyTimeSec || {}
    ),
    achievements: mergeNumberMaxMap(local.achievements || {}, remote.achievements || {}),
    settings: {
      ...defaultSettings,
      ...winSettings,
      updatedAt: Math.max(local.settings?.updatedAt || 0, remote.settings?.updatedAt || 0),
    },
    tombstones,
  };
}
