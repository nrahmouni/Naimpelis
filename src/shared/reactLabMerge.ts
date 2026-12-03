export type LabLevel = 'basico' | 'medium' | 'senior' | 'tipos';
export type LabMode = 'a-mano' | 'refactoring' | 'agente-ia';
export type CompetencyAxis =
  | 'tsEstricto'
  | 'cleanArchitecture'
  | 'asincronia'
  | 'testing'
  | 'refactoring'
  | 'auditoriaIa';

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
      out += alphabet[v % alphabet.length];
      v = Math.floor(v / alphabet.length) ^ ((v << 3) >>> 0);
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

export function createEmptyLabState(userCode: string, timestamp = Date.now()): ReactLabPersistedState {
  return {
    version: 2,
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
    tombstones: {},
  };
}

export function migrateReactLabState(
  raw: unknown,
  fallbackUserCode: string
): ReactLabPersistedState {
  const base = createEmptyLabState(fallbackUserCode);
  if (!raw || typeof raw !== 'object') return base;
  const sanitized = stripPrototypePollution(raw as Partial<ReactLabPersistedState>);
  const resolvedCode =
    (typeof sanitized.userCode === 'string' && normalizeReactLabUserCode(sanitized.userCode)) ||
    fallbackUserCode;

  return {
    ...base,
    ...sanitized,
    version: 2,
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

  return {
    version: Math.max(local.version || 2, remote.version || 2, 2),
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
    tombstones,
  };
}
