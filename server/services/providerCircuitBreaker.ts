/**
 * @module server/services/providerCircuitBreaker
 * @description Real per-provider Circuit Breaker, Bulkhead, Retry & EWMA latency scoring
 * powered by `cockatiel` (connor4312/cockatiel) for resilient upstream media/API isolation.
 */
import {
  BrokenCircuitError,
  BulkheadRejectedError,
  ConsecutiveBreaker,
  ExponentialBackoff,
  TaskCancelledError,
  TimeoutStrategy,
  bulkhead,
  circuitBreaker,
  handleAll,
  retry,
  timeout,
  wrap,
  type IPolicy,
} from 'cockatiel';

export { BrokenCircuitError, BulkheadRejectedError, TaskCancelledError };

export interface ProviderCircuitBucket {
  bucket: string;
  state: 'closed' | 'open' | 'half_open';
  consecutiveFailures: number;
  successCount: number;
  failureCount: number;
  ewmaLatencyMs: number;
  lastOutcomeAt: number;
  openUntil: number;
  halfOpenProbing: boolean;
  lastError?: string;
}

export interface ResilienceExecutionOptions {
  maxAttempts?: number;
  timeoutMs?: number;
  maxConcurrent?: number;
  maxQueue?: number;
  breakerThreshold?: number;
  halfOpenAfterMs?: number;
  enableRetry?: boolean;
}

interface CockatielHostPolicy {
  bucket: string;
  policy: IPolicy;
  retriesTriggered: number;
  breakerTrips: number;
  bulkheadRejections: number;
  lastState: 'closed' | 'open' | 'half_open';
  updatedAt: number;
}

const DEFAULT_OPEN_COOLDOWN_MS = 5 * 60 * 1000;
const FAILURE_THRESHOLD = 3;
const EWMA_ALPHA = 0.25;
const MAX_COCKATIEL_POLICIES = 250;

const circuitStore = new Map<string, ProviderCircuitBucket>();
const cockatielPolicies = new Map<string, CockatielHostPolicy>();

function getOrCreateBucket(bucketName: string): ProviderCircuitBucket {
  const norm = String(bucketName || 'default').trim().toLowerCase();
  let b = circuitStore.get(norm);
  if (!b) {
    b = {
      bucket: norm,
      state: 'closed',
      consecutiveFailures: 0,
      successCount: 0,
      failureCount: 0,
      ewmaLatencyMs: 120,
      lastOutcomeAt: Date.now(),
      openUntil: 0,
      halfOpenProbing: false,
    };
    circuitStore.set(norm, b);
  }
  return b;
}

export function getProviderResiliencePolicy(
  bucketName: string,
  opts: ResilienceExecutionOptions = {}
): CockatielHostPolicy {
  const norm = String(bucketName || 'default').trim().toLowerCase();
  const existing = cockatielPolicies.get(norm);
  if (existing) {
    existing.updatedAt = Date.now();
    return existing;
  }

  // Bound memory for dynamic upstream hosts
  if (cockatielPolicies.size >= MAX_COCKATIEL_POLICIES) {
    const oldestKey = cockatielPolicies.keys().next().value;
    if (oldestKey) cockatielPolicies.delete(oldestKey);
  }

  const breakerPolicy = circuitBreaker(handleAll, {
    halfOpenAfter: opts.halfOpenAfterMs ?? 30_000,
    breaker: new ConsecutiveBreaker(opts.breakerThreshold ?? 5),
  });

  const bulkheadPolicy = bulkhead(opts.maxConcurrent ?? 16, opts.maxQueue ?? 24);
  const timeoutPolicy = timeout(opts.timeoutMs ?? 15_000, TimeoutStrategy.Cooperative);

  const entry: CockatielHostPolicy = {
    bucket: norm,
    policy: breakerPolicy,
    retriesTriggered: 0,
    breakerTrips: 0,
    bulkheadRejections: 0,
    lastState: 'closed',
    updatedAt: Date.now(),
  };

  breakerPolicy.onBreak(() => {
    entry.breakerTrips += 1;
    entry.lastState = 'open';
    const b = getOrCreateBucket(norm);
    b.state = 'open';
    b.openUntil = Date.now() + (opts.halfOpenAfterMs ?? 30_000);
  });
  breakerPolicy.onHalfOpen(() => {
    entry.lastState = 'half_open';
    const b = getOrCreateBucket(norm);
    b.state = 'half_open';
  });
  breakerPolicy.onReset(() => {
    entry.lastState = 'closed';
    const b = getOrCreateBucket(norm);
    b.state = 'closed';
    b.consecutiveFailures = 0;
  });
  bulkheadPolicy.onReject(() => {
    entry.bulkheadRejections += 1;
  });

  if (opts.enableRetry !== false && (opts.maxAttempts ?? 2) > 1) {
    const retryPolicy = retry(handleAll, {
      maxAttempts: Math.min(4, Math.max(1, opts.maxAttempts ?? 2)),
      backoff: new ExponentialBackoff({ initialDelay: 180, maxDelay: 2_500 }),
    });
    retryPolicy.onRetry(() => {
      entry.retriesTriggered += 1;
    });
    entry.policy = wrap(retryPolicy, breakerPolicy, bulkheadPolicy, timeoutPolicy);
  } else {
    entry.policy = wrap(breakerPolicy, bulkheadPolicy, timeoutPolicy);
  }

  cockatielPolicies.set(norm, entry);
  return entry;
}

/**
 * Executes an async upstream operation protected by Cockatiel's
 * Retry + Circuit Breaker + Bulkhead + Timeout pipeline and records EWMA telemetry.
 */
export async function executeWithResilience<T>(
  bucketName: string,
  fn: (ctx: { signal: AbortSignal }) => Promise<T>,
  opts: ResilienceExecutionOptions = {}
): Promise<T> {
  const hostPolicy = getProviderResiliencePolicy(bucketName, opts);
  const startedAt = Date.now();
  try {
    const result = await hostPolicy.policy.execute(({ signal }) => fn({ signal }));
    recordProviderOutcome(bucketName, true, Math.max(1, Date.now() - startedAt));
    return result;
  } catch (err) {
    const reason = err instanceof Error ? err.message.slice(0, 140) : String(err);
    recordProviderOutcome(bucketName, false, Math.max(1, Date.now() - startedAt), reason);
    throw err;
  }
}

export function getCockatielResilienceSnapshot(): Array<{
  bucket: string;
  state: 'closed' | 'open' | 'half_open';
  retriesTriggered: number;
  breakerTrips: number;
  bulkheadRejections: number;
  ewmaLatencyMs: number;
}> {
  return Array.from(cockatielPolicies.values()).map((entry) => ({
    bucket: entry.bucket,
    state: entry.lastState,
    retriesTriggered: entry.retriesTriggered,
    breakerTrips: entry.breakerTrips,
    bulkheadRejections: entry.bulkheadRejections,
    ewmaLatencyMs: getProviderEwmaLatency(entry.bucket),
  }));
}

export function recordProviderOutcome(
  bucketName: string,
  success: boolean,
  latencyMs = 150,
  errorReason?: string,
  now = Date.now()
): ProviderCircuitBucket {
  const b = getOrCreateBucket(bucketName);
  b.lastOutcomeAt = now;

  if (success) {
    b.successCount += 1;
    b.consecutiveFailures = 0;
    b.state = 'closed';
    b.openUntil = 0;
    b.halfOpenProbing = false;
    b.lastError = undefined;
    if (latencyMs > 0) {
      b.ewmaLatencyMs = Math.round(b.ewmaLatencyMs * (1 - EWMA_ALPHA) + latencyMs * EWMA_ALPHA);
    }
  } else {
    b.failureCount += 1;
    b.consecutiveFailures += 1;
    b.lastError = errorReason;
    if (b.state === 'half_open' || b.consecutiveFailures >= FAILURE_THRESHOLD) {
      b.state = 'open';
      b.openUntil = now + DEFAULT_OPEN_COOLDOWN_MS;
      b.halfOpenProbing = false;
    }
  }

  return { ...b };
}

export function isProviderCircuitOpen(bucketName: string, now = Date.now()): boolean {
  const norm = String(bucketName || 'default').trim().toLowerCase();
  const b = circuitStore.get(norm);
  if (!b) return false;
  if (b.state === 'open') {
    if (now >= b.openUntil) {
      b.state = 'half_open';
      b.halfOpenProbing = false;
      return false;
    }
    return true;
  }
  return false;
}

export function canAttemptProvider(bucketName: string, now = Date.now()): boolean {
  const norm = String(bucketName || 'default').trim().toLowerCase();
  const b = circuitStore.get(norm);
  if (!b) return true;
  if (b.state === 'closed') return true;
  if (b.state === 'open') {
    if (now >= b.openUntil) {
      b.state = 'half_open';
      b.halfOpenProbing = true;
      return true;
    }
    return false;
  }
  if (b.state === 'half_open') {
    if (!b.halfOpenProbing) {
      b.halfOpenProbing = true;
      return true;
    }
    return false;
  }
  return true;
}

export function getProviderEwmaLatency(bucketName: string): number {
  const norm = String(bucketName || 'default').trim().toLowerCase();
  return circuitStore.get(norm)?.ewmaLatencyMs ?? 120;
}

export function exportProviderCircuitBuckets(): ProviderCircuitBucket[] {
  return Array.from(circuitStore.values()).map((b) => ({ ...b }));
}

export function importProviderCircuitBuckets(buckets: ProviderCircuitBucket[]): void {
  if (!Array.isArray(buckets)) return;
  for (const b of buckets) {
    if (b && b.bucket) {
      circuitStore.set(String(b.bucket).trim().toLowerCase(), { ...b });
    }
  }
}

export function clearProviderCircuits(): void {
  circuitStore.clear();
  cockatielPolicies.clear();
  historicalModeScores.clear();
}

export type ProviderStreamMode = 'live' | 'vod' | 'series';

export interface ProviderTimeSlotBucket {
  providerId: string;
  mode: ProviderStreamMode;
  hourSlot: number; // 0..7 (3-hour UTC windows)
  successCount: number;
  failureCount: number;
  ewmaLatencyMs: number;
  updatedAt: number;
}

const historicalModeScores = new Map<string, ProviderTimeSlotBucket>();

export function getThreeHourSlot(now = Date.now()): number {
  return Math.floor(new Date(now).getUTCHours() / 3);
}

export function recordProviderModeOutcome(
  providerId: string,
  mode: ProviderStreamMode,
  success: boolean,
  latencyMs = 150,
  now = Date.now()
): ProviderTimeSlotBucket {
  const normId = String(providerId || 'default').trim().toLowerCase();
  const hourSlot = getThreeHourSlot(now);
  const key = `${normId}:${mode}:h${hourSlot}`;
  let entry = historicalModeScores.get(key);
  if (!entry) {
    entry = {
      providerId: normId,
      mode,
      hourSlot,
      successCount: 0,
      failureCount: 0,
      ewmaLatencyMs: 180,
      updatedAt: now,
    };
    historicalModeScores.set(key, entry);
  }
  entry.updatedAt = now;
  if (success) {
    entry.successCount += 1;
    if (latencyMs > 0) {
      entry.ewmaLatencyMs = Math.round(entry.ewmaLatencyMs * 0.75 + latencyMs * 0.25);
    }
  } else {
    entry.failureCount += 1;
  }
  recordProviderOutcome(`${normId}:${mode}`, success, latencyMs, undefined, now);
  return { ...entry };
}

export function getProviderHistoricalScore(
  providerId: string,
  mode: ProviderStreamMode,
  now = Date.now()
): number {
  const normId = String(providerId || 'default').trim().toLowerCase();
  if (isProviderCircuitOpen(`${normId}:${mode}`, now) || isProviderCircuitOpen(normId, now)) {
    return 0;
  }
  const hourSlot = getThreeHourSlot(now);
  const entry = historicalModeScores.get(`${normId}:${mode}:h${hourSlot}`);
  if (!entry) return 75; // neutral baseline when cold
  const total = entry.successCount + entry.failureCount;
  if (total === 0) return 75;
  const successRate = (entry.successCount + 1) / (total + 2); // Laplace smoothing
  const latencyPenalty = Math.min(35, Math.max(0, (entry.ewmaLatencyMs - 250) / 80));
  return Math.max(5, Math.min(100, Math.round(successRate * 100 - latencyPenalty)));
}

export function listProviderHistoricalScores(now = Date.now()): Array<
  ProviderTimeSlotBucket & { score: number }
> {
  return Array.from(historicalModeScores.values()).map((entry) => ({
    ...entry,
    score: getProviderHistoricalScore(entry.providerId, entry.mode, now),
  }));
}
