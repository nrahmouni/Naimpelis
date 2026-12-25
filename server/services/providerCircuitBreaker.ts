/**
 * @module server/services/providerCircuitBreaker
 * @description Real per-provider Circuit Breaker & EWMA latency scoring
 * - 3 consecutive failures -> OPEN (5 min cooldown)
 * - HALF_OPEN probe on expiry
 * - EWMA latency tracking for dynamic health-based steering
 */

import { emitStructuredLog } from '../utils/logger.ts';

export interface ProviderCircuitBucket {
  bucket: string;
  state: 'closed' | 'open' | 'half_open';
  consecutiveFailures: number;
  tripCount?: number;
  successCount: number;
  failureCount: number;
  ewmaLatencyMs: number;
  lastOutcomeAt: number;
  openUntil: number;
  halfOpenProbing: boolean;
  halfOpenStartedAt?: number;
  lastError?: string;
}

const DEFAULT_OPEN_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_OPEN_COOLDOWN_MS = 15 * 60 * 1000;
const LIVE_OPEN_COOLDOWN_MS = 60 * 1000;
const LIVE_MAX_OPEN_COOLDOWN_MS = 3 * 60 * 1000;
const HALF_OPEN_LEASE_MS = 15_000;
const FAILURE_THRESHOLD = 3;
const EWMA_ALPHA = 0.25;

const circuitStore = new Map<string, ProviderCircuitBucket>();

function getOrCreateBucket(bucketName: string): ProviderCircuitBucket {
  const norm = String(bucketName || 'default').trim().toLowerCase();
  let b = circuitStore.get(norm);
  if (!b) {
    b = {
      bucket: norm,
      state: 'closed',
      consecutiveFailures: 0,
      tripCount: 0,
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

export function recordProviderOutcome(
  bucketName: string,
  success: boolean,
  latencyMs = 150,
  errorReason?: string,
  now = Date.now()
): ProviderCircuitBucket {
  const b = getOrCreateBucket(bucketName);
  const previousState = b.state;
  b.lastOutcomeAt = now;

  if (success) {
    b.successCount += 1;
    b.consecutiveFailures = 0;
    b.tripCount = 0;
    b.state = 'closed';
    b.openUntil = 0;
    b.halfOpenProbing = false;
    b.halfOpenStartedAt = undefined;
    b.lastError = undefined;
    if (latencyMs > 0) {
      b.ewmaLatencyMs = Math.round(b.ewmaLatencyMs * (1 - EWMA_ALPHA) + latencyMs * EWMA_ALPHA);
    }
    if (previousState === 'open' || previousState === 'half_open') {
      emitStructuredLog({
        level: 'info',
        component: 'stream',
        durationMs: latencyMs,
        message: 'provider_circuit_released',
        context: {
          bucket: b.bucket,
          previousState,
          ewmaLatencyMs: b.ewmaLatencyMs,
        },
      });
    }
  } else {
    b.failureCount += 1;
    b.consecutiveFailures += 1;
    b.lastError = errorReason;
    if (b.state === 'half_open' || b.consecutiveFailures >= FAILURE_THRESHOLD) {
      const nextTrips = (b.tripCount || 0) + 1;
      const isLiveBucket = b.bucket.endsWith(':live');
      const baseCooldownMs = isLiveBucket ? LIVE_OPEN_COOLDOWN_MS : DEFAULT_OPEN_COOLDOWN_MS;
      const maxCooldownMs = isLiveBucket ? LIVE_MAX_OPEN_COOLDOWN_MS : MAX_OPEN_COOLDOWN_MS;
      const backoffMs = Math.min(
        maxCooldownMs,
        baseCooldownMs * Math.pow(2, Math.max(0, nextTrips - 1))
      );
      b.tripCount = nextTrips;
      b.state = 'open';
      b.openUntil = now + backoffMs;
      b.halfOpenProbing = false;
      b.halfOpenStartedAt = undefined;
      if (previousState !== 'open') {
        emitStructuredLog({
          level: 'warn',
          component: 'stream',
          durationMs: latencyMs,
          message: 'provider_circuit_quarantined',
          context: {
            bucket: b.bucket,
            previousState,
            consecutiveFailures: b.consecutiveFailures,
            tripCount: nextTrips,
            backoffMs,
            openUntil: b.openUntil,
            reason: errorReason || 'consecutive_failures',
          },
        });
      }
    }
  }

  return { ...b };
}

function tryAcquireHalfOpenProbe(b: ProviderCircuitBucket, now: number): boolean {
  if (b.state === 'open') {
    if (now < b.openUntil) return false;
    b.state = 'half_open';
    b.halfOpenProbing = true;
    b.halfOpenStartedAt = now;
    emitStructuredLog({
      level: 'info',
      component: 'stream',
      message: 'provider_circuit_half_open_probe',
      context: { bucket: b.bucket, lastError: b.lastError },
    });
    return true;
  }
  if (b.state === 'half_open') {
    const leaseExpired =
      b.halfOpenProbing &&
      typeof b.halfOpenStartedAt === 'number' &&
      now - b.halfOpenStartedAt >= HALF_OPEN_LEASE_MS;
    if (!b.halfOpenProbing || leaseExpired) {
      b.halfOpenProbing = true;
      b.halfOpenStartedAt = now;
      return true;
    }
    return false;
  }
  return true;
}

export function isProviderCircuitOpen(bucketName: string, now = Date.now()): boolean {
  const norm = String(bucketName || 'default').trim().toLowerCase();
  const b = circuitStore.get(norm);
  if (!b || b.state === 'closed') return false;
  return !tryAcquireHalfOpenProbe(b, now);
}

export function canAttemptProvider(bucketName: string, now = Date.now()): boolean {
  const norm = String(bucketName || 'default').trim().toLowerCase();
  const b = circuitStore.get(norm);
  if (!b || b.state === 'closed') return true;
  return tryAcquireHalfOpenProbe(b, now);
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
  now = Date.now(),
  options?: { skipCircuitUpdate?: boolean }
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
  if (!options?.skipCircuitUpdate) {
    recordProviderOutcome(`${normId}:${mode}`, success, latencyMs, undefined, now);
  }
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
