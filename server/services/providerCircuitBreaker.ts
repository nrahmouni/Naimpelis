/**
 * @module server/services/providerCircuitBreaker
 * @description Real per-provider Circuit Breaker & EWMA latency scoring
 * - 3 consecutive failures -> OPEN (5 min cooldown)
 * - HALF_OPEN probe on expiry
 * - EWMA latency tracking for dynamic health-based steering
 */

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

const DEFAULT_OPEN_COOLDOWN_MS = 5 * 60 * 1000;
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

export function getProviderCircuitSnapshot(): ProviderCircuitBucket[] {
  return exportProviderCircuitBuckets();
}

export function clearProviderCircuits(): void {
  circuitStore.clear();
}
