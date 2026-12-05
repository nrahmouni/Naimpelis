export var USER_CODE_REGEX = /^RTV-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
export var UNSAFE_KEYS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
export function stripPrototypePollution(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripPrototypePollution(item));
  }
  const clean = {};
  for (const [k, v] of Object.entries(value)) {
    if (UNSAFE_KEYS.has(k)) continue;
    clean[k] = stripPrototypePollution(v);
  }
  return clean;
}
export function normalizeReactLabUserCode(raw) {
  const clean = String(raw || "").toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (USER_CODE_REGEX.test(clean)) return clean;
  const compact = clean.replace(/-/g, "");
  if (compact.startsWith("RTV") && compact.length >= 11) {
    return `RTV-${compact.slice(3, 7)}-${compact.slice(7, 11)}`;
  }
  if (/^[A-Z0-9]{8,}$/.test(compact)) {
    return `RTV-${compact.slice(0, 4)}-${compact.slice(4, 8)}`;
  }
  return "";
}
export function deriveUserCodeFromSeed(seed) {
  const clean = String(seed || "").trim();
  let h1 = 2166136261;
  let h2 = 374761393;
  for (let i = 0; i < clean.length; i += 1) {
    const c = clean.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822519);
  }
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const encodeBlock = (val) => {
    let v = val >>> 0;
    let out = "";
    for (let i = 0; i < 4; i += 1) {
      const idx = (v >>> 0) % alphabet.length;
      out += alphabet[idx];
      v = (Math.floor(v / alphabet.length) ^ v << 3 >>> 0) >>> 0;
    }
    return out;
  };
  return `RTV-${encodeBlock(h1)}-${encodeBlock(h2)}`;
}
export function getCryptoBytes(length) {
  const bytes = new Uint8Array(length);
  const cryptoObj = typeof globalThis !== "undefined" ? globalThis.crypto : void 0;
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    cryptoObj.getRandomValues(bytes);
    return bytes;
  }
  for (let i = 0; i < length; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}
export function generateDeviceId(): string {
  const bytes = getCryptoBytes(6);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function generateRandomUserCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = getCryptoBytes(8);
  let part1 = "";
  let part2 = "";
  for (let i = 0; i < 4; i += 1) {
    part1 += alphabet[bytes[i] % alphabet.length];
    part2 += alphabet[bytes[i + 4] % alphabet.length];
  }
  return `RTV-${part1}-${part2}`;
}

export function createEmptyBootcampState(timestamp2 = Date.now()) {
  const sessions = {};
  for (const day of [1, 2, 3, 4, 5, 6]) {
    sessions[String(day)] = {
      day,
      unlocked: true,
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
      updatedAt: timestamp2
    };
  }
  return {
    enrolled: false,
    activeEnrollmentId: null,
    enrollments: [],
    activeSessionDay: 1,
    sessions,
    finalReports: [],
    updatedAt: timestamp2
  };
}
export function createEmptyLabState(userCode, timestamp2 = Date.now()) {
  return {
    version: 3,
    userCode,
    deviceId: generateDeviceId(),
    revision: 1,
    updatedAt: timestamp2,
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
      updatedAt: timestamp2
    },
    bootcamp: createEmptyBootcampState(timestamp2),
    stateLab: {
      learningPathsCompleted: {},
      scenarios: {},
      updatedAt: timestamp2
    },
    architectureLab: {
      modulesCompleted: {},
      workspaces: {},
      updatedAt: timestamp2
    },
    mockInterviews: [],
    activeMockInterview: null,
    adaptiveQuiz: {
      answeredQuestions: {},
      failedQueue: [],
      streak: 0,
      bestStreak: 0,
      totalScore: 0,
      updatedAt: timestamp2
    },
    drillProgress: {},
    learningHistory: [],
    studyTimeByDay: {},
    challengeStudyTimeSec: {},
    achievements: {},
    settings: {
      dailyGoalMinutes: 90,
      targetLevel: "senior",
      strictNoAiMode: false,
      compactEditor: false,
      updatedAt: timestamp2
    },
    tombstones: {}
  };
}
export function migrateReactLabState(raw, fallbackUserCode) {
  const baseTs = raw && typeof raw === "object" && typeof raw.updatedAt === "number" ? raw.updatedAt : Date.now();
  const base = createEmptyLabState(fallbackUserCode, baseTs);
  if (!raw || typeof raw !== "object") return base;
  const sanitized = stripPrototypePollution(raw);
  const rawCandidate = typeof sanitized.userCode === "string" && !sanitized.userCode.toLowerCase().includes("undefined") ? normalizeReactLabUserCode(sanitized.userCode) : "";
  const resolvedCode = USER_CODE_REGEX.test(rawCandidate) && rawCandidate || fallbackUserCode;
  const mergedSessions = { ...base.bootcamp.sessions };
  if (sanitized.bootcamp?.sessions) {
    for (const [k, v] of Object.entries(sanitized.bootcamp.sessions)) {
      if (v && typeof v === "object") {
        mergedSessions[k] = {
          ...mergedSessions[k] || base.bootcamp.sessions["1"],
          ...v,
          activities: v.activities || {}
        };
      }
    }
  }
  return {
    ...base,
    ...sanitized,
    version: 3,
    userCode: resolvedCode,
    deviceId: typeof sanitized.deviceId === "string" && sanitized.deviceId ? sanitized.deviceId : base.deviceId,
    revision: typeof sanitized.revision === "number" && sanitized.revision >= 0 ? sanitized.revision : 1,
    updatedAt: typeof sanitized.updatedAt === "number" && sanitized.updatedAt >= 0 ? sanitized.updatedAt : base.updatedAt,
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
      ...sanitized.bootcamp || {},
      enrollments: Array.isArray(sanitized.bootcamp?.enrollments) ? sanitized.bootcamp.enrollments : [],
      finalReports: Array.isArray(sanitized.bootcamp?.finalReports) ? sanitized.bootcamp.finalReports : [],
      sessions: mergedSessions
    },
    stateLab: {
      ...base.stateLab,
      ...sanitized.stateLab || {},
      learningPathsCompleted: sanitized.stateLab?.learningPathsCompleted || {},
      scenarios: sanitized.stateLab?.scenarios || {}
    },
    architectureLab: {
      ...base.architectureLab,
      ...sanitized.architectureLab || {},
      modulesCompleted: sanitized.architectureLab?.modulesCompleted || {},
      workspaces: sanitized.architectureLab?.workspaces || {}
    },
    mockInterviews: Array.isArray(sanitized.mockInterviews) ? sanitized.mockInterviews : [],
    activeMockInterview: sanitized.activeMockInterview ?? null,
    adaptiveQuiz: {
      ...base.adaptiveQuiz,
      ...sanitized.adaptiveQuiz || {},
      answeredQuestions: sanitized.adaptiveQuiz?.answeredQuestions || {},
      failedQueue: Array.isArray(sanitized.adaptiveQuiz?.failedQueue) ? sanitized.adaptiveQuiz.failedQueue : []
    },
    drillProgress: sanitized.drillProgress || {},
    learningHistory: Array.isArray(sanitized.learningHistory) ? sanitized.learningHistory : [],
    studyTimeByDay: sanitized.studyTimeByDay || {},
    challengeStudyTimeSec: sanitized.challengeStudyTimeSec || {},
    achievements: sanitized.achievements || {},
    settings: {
      ...base.settings,
      ...sanitized.settings || {}
    },
    tombstones: sanitized.tombstones || {}
  };
}
export function canonicalString(value, depth = 0) {
  if (value === null) return "null";
  const t = typeof value;
  if (t === "string" || t === "number" || t === "boolean") return JSON.stringify(value);
  if (t !== "object") return "null";
  if (depth > 24) return '"[depth]"';
  if (Array.isArray(value)) {
    const parts2 = new Array(value.length);
    for (let i = 0; i < value.length; i += 1) {
      parts2[i] = canonicalString(value[i], depth + 1);
    }
    return `[${parts2.join(",")}]`;
  }
  const rec = value;
  const keys = Object.keys(rec).sort();
  const parts = [];
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    const v = rec[k];
    if (v === void 0) continue;
    parts.push(`${JSON.stringify(k)}:${canonicalString(v, depth + 1)}`);
  }
  return `{${parts.join(",")}}`;
}
export function pickWinnerByTimestamp(a, b, tsA, tsB) {
  if (tsA > tsB) return { winner: a, loser: b };
  if (tsB > tsA) return { winner: b, loser: a };
  if (a === b) return { winner: a, loser: b };
  return canonicalString(a) >= canonicalString(b) ? { winner: a, loser: b } : { winner: b, loser: a };
}
export function unionSortedKeys(a, b, extraKeys) {
  const seen = /* @__PURE__ */ new Set();
  if (a) {
    for (const k in a) {
      if (Object.prototype.hasOwnProperty.call(a, k)) seen.add(k);
    }
  }
  if (b) {
    for (const k in b) {
      if (Object.prototype.hasOwnProperty.call(b, k)) seen.add(k);
    }
  }
  if (extraKeys) {
    for (let i = 0; i < extraKeys.length; i += 1) {
      seen.add(extraKeys[i]);
    }
  }
  return Array.from(seen).sort();
}
export function mergeRecordMap(a, b, mergeBoth) {
  const keys = unionSortedKeys(a, b);
  const out = {};
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    const left = a?.[k];
    const right = b?.[k];
    if (left === void 0) {
      if (right !== void 0) out[k] = right;
    } else if (right === void 0) {
      out[k] = left;
    } else {
      out[k] = mergeBoth(left, right, k);
    }
  }
  return out;
}
export function ingestUniqueById(map, items, getId, getTs) {
  if (!items) return;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (!item) continue;
    const id = getId(item);
    if (typeof id !== "string") continue;
    const prev = map.get(id);
    map.set(
      id,
      prev ? pickWinnerByTimestamp(item, prev, getTs(item) || 0, getTs(prev) || 0).winner : item
    );
  }
}
export function maxNullableNumber(a, b) {
  const aOk = typeof a === "number" && Number.isFinite(a);
  const bOk = typeof b === "number" && Number.isFinite(b);
  if (aOk && bOk) return Math.max(a, b);
  if (aOk) return a;
  if (bOk) return b;
  return null;
}
export function minNullableNumber(a, b) {
  const aOk = typeof a === "number" && Number.isFinite(a);
  const bOk = typeof b === "number" && Number.isFinite(b);
  if (aOk && bOk) return Math.min(a, b);
  if (aOk) return a;
  if (bOk) return b;
  return null;
}
export function minPositiveNumber(a, b) {
  const aOk = typeof a === "number" && Number.isFinite(a) && a > 0;
  const bOk = typeof b === "number" && Number.isFinite(b) && b > 0;
  if (aOk && bOk) return Math.min(a, b);
  if (aOk) return a;
  if (bOk) return b;
  return null;
}
export function mergeCommits(a = [], b = []) {
  const map = /* @__PURE__ */ new Map();
  const getId = (x) => x.id;
  const getTs = (x) => x.createdAt || 0;
  ingestUniqueById(map, a, getId, getTs);
  ingestUniqueById(map, b, getId, getTs);
  return Array.from(map.values()).sort((x, y) => y.createdAt - x.createdAt || x.id.localeCompare(y.id)).slice(0, 30);
}
export function mergeChallengeProgress(a, b) {
  return mergeRecordMap(a, b, (left, right, key) => {
    const { winner: newer, loser: older } = pickWinnerByTimestamp(
      left,
      right,
      left.updatedAt || 0,
      right.updatedAt || 0
    );
    const newerFiles = newer.lastFiles || {};
    const olderFiles = older.lastFiles || {};
    return {
      challengeId: key,
      passed: Boolean(left.passed || right.passed),
      bestScore: Math.max(left.bestScore || 0, right.bestScore || 0),
      bestTimeMs: minPositiveNumber(left.bestTimeMs, right.bestTimeMs),
      attempts: Math.max(left.attempts || 0, right.attempts || 0),
      astWarnings: newer.astWarnings ?? older.astWarnings ?? 0,
      astBlockers: newer.astBlockers ?? older.astBlockers ?? 0,
      lastFiles: Object.keys(newerFiles).length > 0 ? newerFiles : olderFiles,
      commits: mergeCommits(left.commits, right.commits),
      updatedAt: Math.max(left.updatedAt || 0, right.updatedAt || 0)
    };
  });
}
export function mergeByUpdatedAt(a, b) {
  return mergeRecordMap(
    a,
    b,
    (left, right) => pickWinnerByTimestamp(left, right, left.updatedAt || 0, right.updatedAt || 0).winner
  );
}
export function mergeNumberMaxMap(a, b) {
  const keys = unionSortedKeys(a, b);
  const out = {};
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    out[k] = Math.max(a[k] || 0, b[k] || 0);
  }
  return out;
}
export function applyTombstones(map, tombstones, prefix) {
  const out = {};
  for (const [k, v] of Object.entries(map)) {
    const deletedAt = tombstones[`${prefix}:${k}`] || 0;
    if (deletedAt > (v.updatedAt || 0)) continue;
    out[k] = v;
  }
  return out;
}
export function mergeActiveSimulacro(a, b) {
  if (!a && !b) return null;
  if (!a) return b || null;
  if (!b) return a;
  const { winner, loser } = pickWinnerByTimestamp(a, b, a.updatedAt || 0, b.updatedAt || 0);
  const checkKeys = unionSortedKeys(a.checks, b.checks);
  const mergedChecks = {};
  for (let i = 0; i < checkKeys.length; i += 1) {
    const k = checkKeys[i];
    mergedChecks[k] = Boolean(winner.checks?.[k] ?? loser.checks?.[k]);
  }
  return {
    ...winner,
    checks: mergedChecks,
    pivotResolved: Boolean(a.pivotResolved || b.pivotResolved),
    updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0)
  };
}
export function mergeArrayById(a = [], b = [], sortFn, cap = 50) {
  const map = /* @__PURE__ */ new Map();
  const getId = (x) => x.id;
  const getTs = (x) => x.updatedAt || 0;
  ingestUniqueById(map, a, getId, getTs);
  ingestUniqueById(map, b, getId, getTs);
  return Array.from(map.values()).sort(sortFn).slice(0, cap);
}
export function mergeBootcampActivities(a = {}, b = {}) {
  return mergeRecordMap(a, b, (left, right) => {
    const { winner: newer } = pickWinnerByTimestamp(left, right, left.updatedAt || 0, right.updatedAt || 0);
    const attemptMap = /* @__PURE__ */ new Map();
    const getAttId = (att) => att.id;
    const getAttTs = (att) => att.timestamp || 0;
    ingestUniqueById(attemptMap, left.attemptHistory, getAttId, getAttTs);
    ingestUniqueById(attemptMap, right.attemptHistory, getAttId, getAttTs);
    const passedAnywhere = left.status === "passed" || right.status === "passed";
    return {
      ...newer,
      status: passedAnywhere ? "passed" : newer.status,
      score: maxNullableNumber(left.score, right.score),
      attempts: Math.max(left.attempts || 0, right.attempts || 0),
      timeSpentSec: Math.max(left.timeSpentSec || 0, right.timeSpentSec || 0),
      attemptHistory: Array.from(attemptMap.values()).sort((x, y) => y.timestamp - x.timestamp || x.id.localeCompare(y.id)).slice(0, 12),
      updatedAt: Math.max(left.updatedAt || 0, right.updatedAt || 0)
    };
  });
}
export var BOOTCAMP_DAY_KEYS = ["1", "2", "3", "4", "5", "6"];
export function mergeBootcampState(a, b) {
  const left = a || createEmptyBootcampState(0);
  const right = b || createEmptyBootcampState(0);
  const newer = pickWinnerByTimestamp(left, right, left.updatedAt || 0, right.updatedAt || 0).winner;
  const sessionKeys = unionSortedKeys(left.sessions, right.sessions, BOOTCAMP_DAY_KEYS);
  const sessions = {};
  for (let i = 0; i < sessionKeys.length; i += 1) {
    const key = sessionKeys[i];
    const ls = left.sessions?.[key];
    const rs = right.sessions?.[key];
    if (!ls && !rs) continue;
    if (!ls) {
      sessions[key] = rs;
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
      updatedAt: Math.max(ls.updatedAt || 0, rs.updatedAt || 0)
    };
  }
  return {
    enrolled: Boolean(left.enrolled || right.enrolled),
    activeEnrollmentId: newer.activeEnrollmentId ?? left.activeEnrollmentId ?? right.activeEnrollmentId,
    enrollments: mergeArrayById(
      left.enrollments,
      right.enrollments,
      (x, y) => y.enrolledAt - x.enrolledAt || x.id.localeCompare(y.id),
      20
    ),
    activeSessionDay: newer.activeSessionDay || 1,
    sessions,
    finalReports: mergeArrayById(
      left.finalReports,
      right.finalReports,
      (x, y) => y.generatedAt - x.generatedAt || x.id.localeCompare(y.id),
      20
    ),
    updatedAt: Math.max(left.updatedAt || 0, right.updatedAt || 0)
  };
}
export function mergeStateLab(a, b) {
  const left = a || { learningPathsCompleted: {}, scenarios: {}, updatedAt: 0 };
  const right = b || { learningPathsCompleted: {}, scenarios: {}, updatedAt: 0 };
  return {
    learningPathsCompleted: mergeNumberMaxMap(
      left.learningPathsCompleted || {},
      right.learningPathsCompleted || {}
    ),
    scenarios: mergeRecordMap(left.scenarios, right.scenarios, (ls, rs) => {
      const win = pickWinnerByTimestamp(ls, rs, ls.updatedAt || 0, rs.updatedAt || 0).winner;
      return {
        ...win,
        passed: Boolean(ls.passed || rs.passed),
        testPassed: Boolean(ls.testPassed || rs.testPassed),
        status: ls.passed || rs.passed ? "passed" : win.status,
        bestScore: Math.max(ls.bestScore || 0, rs.bestScore || 0),
        attempts: Math.max(ls.attempts || 0, rs.attempts || 0),
        hintsRevealed: Math.max(ls.hintsRevealed || 0, rs.hintsRevealed || 0),
        timeSpentSec: Math.max(ls.timeSpentSec || 0, rs.timeSpentSec || 0),
        updatedAt: Math.max(ls.updatedAt || 0, rs.updatedAt || 0)
      };
    }),
    updatedAt: Math.max(left.updatedAt || 0, right.updatedAt || 0)
  };
}
export function mergeArchitectureLab(a, b) {
  const left = a || { modulesCompleted: {}, workspaces: {}, updatedAt: 0 };
  const right = b || { modulesCompleted: {}, workspaces: {}, updatedAt: 0 };
  return {
    modulesCompleted: mergeNumberMaxMap(left.modulesCompleted || {}, right.modulesCompleted || {}),
    workspaces: mergeRecordMap(left.workspaces, right.workspaces, (lw, rw) => {
      const win = pickWinnerByTimestamp(lw, rw, lw.updatedAt || 0, rw.updatedAt || 0).winner;
      return {
        ...win,
        passed: Boolean(lw.passed || rw.passed),
        status: lw.passed || rw.passed ? "passed" : win.status,
        bestScore: Math.max(lw.bestScore || 0, rw.bestScore || 0),
        attempts: Math.max(lw.attempts || 0, rw.attempts || 0),
        timeSpentSec: Math.max(lw.timeSpentSec || 0, rw.timeSpentSec || 0),
        updatedAt: Math.max(lw.updatedAt || 0, rw.updatedAt || 0)
      };
    }),
    updatedAt: Math.max(left.updatedAt || 0, right.updatedAt || 0)
  };
}
export function mergeAdaptiveQuiz(a, b) {
  const left = a || { answeredQuestions: {}, failedQueue: [], streak: 0, bestStreak: 0, totalScore: 0, updatedAt: 0 };
  const right = b || { answeredQuestions: {}, failedQueue: [], streak: 0, bestStreak: 0, totalScore: 0, updatedAt: 0 };
  const newer = pickWinnerByTimestamp(left, right, left.updatedAt || 0, right.updatedAt || 0).winner;
  const answeredQuestions = mergeRecordMap(
    left.answeredQuestions,
    right.answeredQuestions,
    (lq, rq) => pickWinnerByTimestamp(lq, rq, lq.timestamp || 0, rq.timestamp || 0).winner
  );
  return {
    answeredQuestions,
    failedQueue: newer.failedQueue || [],
    streak: newer.streak || 0,
    bestStreak: Math.max(left.bestStreak || 0, right.bestStreak || 0),
    totalScore: Math.max(left.totalScore || 0, right.totalScore || 0),
    updatedAt: Math.max(left.updatedAt || 0, right.updatedAt || 0)
  };
}
export function mergeActiveMockInterview(a, b, tombstones = {}) {
  const aCleared = a && (tombstones[`mock:${a.id}`] || 0) >= (a.updatedAt || 0) ? null : a || null;
  const bCleared = b && (tombstones[`mock:${b.id}`] || 0) >= (b.updatedAt || 0) ? null : b || null;
  if (!aCleared && !bCleared) return null;
  if (!aCleared) return bCleared;
  if (!bCleared) return aCleared;
  return pickWinnerByTimestamp(aCleared, bCleared, aCleared.updatedAt || 0, bCleared.updatedAt || 0).winner;
}
export var DEFAULT_MERGED_SETTINGS = {
  dailyGoalMinutes: 90,
  targetLevel: "senior",
  strictNoAiMode: false,
  compactEditor: false,
  updatedAt: 0
};
export var EMPTY_STUDY_PLAN = {
  horizonDays: 14,
  completedTaskIds: [],
  updatedAt: 0
};
export function mergeReactLabStates(localRaw, remoteRaw) {
  const local = stripPrototypePollution(localRaw);
  const remote = stripPrototypePollution(remoteRaw);
  const { winner: newer, loser: older } = pickWinnerByTimestamp(
    local,
    remote,
    local.updatedAt || 0,
    remote.updatedAt || 0
  );
  const tombstones = mergeNumberMaxMap(local.tombstones || {}, remote.tombstones || {});
  const playbookProgress = mergeRecordMap(
    local.playbookProgress,
    remote.playbookProgress,
    (l, r, key) => ({
      playbookId: key,
      completed: Boolean(l.completed || r.completed),
      fixSolved: Boolean(l.fixSolved || r.fixSolved),
      updatedAt: Math.max(l.updatedAt || 0, r.updatedAt || 0)
    })
  );
  const drillProgress = mergeRecordMap(local.drillProgress, remote.drillProgress, (l, r) => {
    const win = pickWinnerByTimestamp(l, r, l.updatedAt || 0, r.updatedAt || 0).winner;
    return {
      ...win,
      passed: Boolean(l.passed || r.passed),
      attempts: Math.max(l.attempts || 0, r.attempts || 0),
      lastScore: Math.max(l.lastScore || 0, r.lastScore || 0),
      updatedAt: Math.max(l.updatedAt || 0, r.updatedAt || 0)
    };
  });
  const simMap = /* @__PURE__ */ new Map();
  const getSimId = (e) => e.id;
  const getSimTs = (e) => e.updatedAt || 0;
  ingestUniqueById(simMap, local.simulacroHistory, getSimId, getSimTs);
  ingestUniqueById(simMap, remote.simulacroHistory, getSimId, getSimTs);
  const historyMap = /* @__PURE__ */ new Map();
  const getHistId = (e) => e.id;
  const getHistTs = (e) => e.timestamp || 0;
  ingestUniqueById(historyMap, local.learningHistory, getHistId, getHistTs);
  ingestUniqueById(historyMap, remote.learningHistory, getHistId, getHistTs);
  const taskSet = new Set(local.studyPlan?.completedTaskIds || []);
  for (const tid of remote.studyPlan?.completedTaskIds || []) {
    taskSet.add(tid);
  }
  const mergedCompletedTasks = Array.from(taskSet).sort();
  const localPlan = local.studyPlan || EMPTY_STUDY_PLAN;
  const remotePlan = remote.studyPlan || EMPTY_STUDY_PLAN;
  const newerStudyPlan = pickWinnerByTimestamp(
    localPlan,
    remotePlan,
    localPlan.updatedAt || 0,
    remotePlan.updatedAt || 0
  ).winner;
  const resolvedUserCode = local.userCode === remote.userCode ? local.userCode : newer.userCode || older.userCode;
  const mergedNotes = applyTombstones(
    mergeByUpdatedAt(local.notes || {}, remote.notes || {}),
    tombstones,
    "note"
  );
  const mergedGlossary = applyTombstones(
    mergeByUpdatedAt(local.glossaryTerms || {}, remote.glossaryTerms || {}),
    tombstones,
    "glossary"
  );
  const winSettings = pickWinnerByTimestamp(
    local.settings || DEFAULT_MERGED_SETTINGS,
    remote.settings || DEFAULT_MERGED_SETTINGS,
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
    simulacroHistory: Array.from(simMap.values()).sort((x, y) => y.completedAt - x.completedAt || x.id.localeCompare(y.id)).slice(0, 20),
    activeSimulacro: mergeActiveSimulacro(local.activeSimulacro, remote.activeSimulacro),
    studyPlan: {
      horizonDays: newerStudyPlan.horizonDays || 14,
      completedTaskIds: mergedCompletedTasks,
      updatedAt: Math.max(local.studyPlan?.updatedAt || 0, remote.studyPlan?.updatedAt || 0)
    },
    bootcamp: mergeBootcampState(local.bootcamp, remote.bootcamp),
    stateLab: mergeStateLab(local.stateLab, remote.stateLab),
    architectureLab: mergeArchitectureLab(local.architectureLab, remote.architectureLab),
    mockInterviews: mergeArrayById(
      local.mockInterviews,
      remote.mockInterviews,
      (x, y) => y.completedAt - x.completedAt || x.id.localeCompare(y.id),
      40
    ),
    activeMockInterview: mergeActiveMockInterview(
      local.activeMockInterview,
      remote.activeMockInterview,
      tombstones
    ),
    adaptiveQuiz: mergeAdaptiveQuiz(local.adaptiveQuiz, remote.adaptiveQuiz),
    drillProgress,
    learningHistory: Array.from(historyMap.values()).sort((x, y) => y.timestamp - x.timestamp || x.id.localeCompare(y.id)).slice(0, 200),
    studyTimeByDay: mergeNumberMaxMap(local.studyTimeByDay || {}, remote.studyTimeByDay || {}),
    challengeStudyTimeSec: mergeNumberMaxMap(
      local.challengeStudyTimeSec || {},
      remote.challengeStudyTimeSec || {}
    ),
    achievements: mergeNumberMaxMap(local.achievements || {}, remote.achievements || {}),
    settings: {
      ...DEFAULT_MERGED_SETTINGS,
      ...winSettings,
      updatedAt: Math.max(local.settings?.updatedAt || 0, remote.settings?.updatedAt || 0)
    },
    tombstones
  };
}

