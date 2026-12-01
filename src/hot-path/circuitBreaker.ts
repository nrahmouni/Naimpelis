export type CircuitStatus = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitRecord {
  readonly key: string;
  readonly status: CircuitStatus;
  readonly consecutiveFailures: number;
  readonly openedAtMs: number | null;
  readonly cooldownUntilMs: number;
  readonly lastReason?: string;
}

const DEFAULT_FAILURE_THRESHOLD = 2;
const DEFAULT_COOLDOWN_MS = 45_000;

export function getCircuitKeyForUrl(rawUrl: string): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) return 'unknown';

  const provMatch = clean.match(/^\/api\/providers\/(?:live|vod|series-stream|stream)\/([^/?#]+)/i);
  if (provMatch?.[1]) {
    return `provider:${decodeURIComponent(provMatch[1]).toLowerCase()}`;
  }
  if (clean.startsWith('/api/belix/')) return 'provider:belix';
  if (clean.startsWith('/api/dvb-live')) return 'provider:dvb';
  if (clean.startsWith('/api/hls-proxy')) {
    try {
      const inner = new URL(clean, 'http://localhost').searchParams.get('url');
      if (inner) return getCircuitKeyForUrl(inner);
    } catch {
      return 'proxy:hls';
    }
  }
  try {
    const u = new URL(clean, 'http://localhost');
    return `host:${u.hostname.toLowerCase()}`;
  } catch {
    return `raw:${clean.slice(0, 32).toLowerCase()}`;
  }
}

export class ClientCircuitBreaker {
  private readonly records = new Map<
    string,
    {
      status: CircuitStatus;
      consecutiveFailures: number;
      openedAtMs: number | null;
      cooldownUntilMs: number;
      halfOpenInFlight: boolean;
      lastReason?: string;
    }
  >();
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;

  constructor(opts?: { failureThreshold?: number; cooldownMs?: number }) {
    this.failureThreshold = opts?.failureThreshold ?? DEFAULT_FAILURE_THRESHOLD;
    this.cooldownMs = opts?.cooldownMs ?? DEFAULT_COOLDOWN_MS;
  }

  public canAttempt(urlOrKey: string, nowMs: number = Date.now()): boolean {
    const key = urlOrKey.includes(':') && !urlOrKey.includes('/') ? urlOrKey : getCircuitKeyForUrl(urlOrKey);
    const rec = this.records.get(key);
    if (!rec) return true;
    if (rec.status === 'CLOSED') return true;
    if (rec.status === 'OPEN') {
      if (nowMs >= rec.cooldownUntilMs) {
        rec.status = 'HALF_OPEN';
        rec.halfOpenInFlight = true;
        return true;
      }
      return false;
    }
    if (!rec.halfOpenInFlight) {
      rec.halfOpenInFlight = true;
      return true;
    }
    return false;
  }

  public getStatus(urlOrKey: string, nowMs: number = Date.now()): CircuitStatus {
    const key = urlOrKey.includes(':') && !urlOrKey.includes('/') ? urlOrKey : getCircuitKeyForUrl(urlOrKey);
    const rec = this.records.get(key);
    if (!rec) return 'CLOSED';
    if (rec.status === 'OPEN' && nowMs >= rec.cooldownUntilMs) {
      rec.status = 'HALF_OPEN';
      rec.halfOpenInFlight = false;
    }
    return rec.status;
  }

  public recordSuccess(urlOrKey: string): CircuitRecord {
    const key = urlOrKey.includes(':') && !urlOrKey.includes('/') ? urlOrKey : getCircuitKeyForUrl(urlOrKey);
    const next = {
      status: 'CLOSED' as const,
      consecutiveFailures: 0,
      openedAtMs: null,
      cooldownUntilMs: 0,
      halfOpenInFlight: false,
      lastReason: undefined,
    };
    this.records.set(key, next);
    return { key, ...next };
  }

  public recordFailure(
    urlOrKey: string,
    reason = 'network_error',
    nowMs: number = Date.now()
  ): CircuitRecord {
    const key = urlOrKey.includes(':') && !urlOrKey.includes('/') ? urlOrKey : getCircuitKeyForUrl(urlOrKey);
    const prev = this.records.get(key);
    const failures = (prev?.consecutiveFailures ?? 0) + 1;
    const shouldTrip = prev?.status === 'HALF_OPEN' || failures >= this.failureThreshold;
    const next = {
      status: (shouldTrip ? 'OPEN' : 'CLOSED') as CircuitStatus,
      consecutiveFailures: failures,
      openedAtMs: shouldTrip ? nowMs : prev?.openedAtMs ?? null,
      cooldownUntilMs: shouldTrip ? nowMs + this.cooldownMs : 0,
      halfOpenInFlight: false,
      lastReason: reason,
    };
    this.records.set(key, next);
    return { key, ...next };
  }

  public getSnapshot(nowMs: number = Date.now()): CircuitRecord[] {
    const out: CircuitRecord[] = [];
    for (const [key, rec] of this.records.entries()) {
      const status =
        rec.status === 'OPEN' && nowMs >= rec.cooldownUntilMs ? 'HALF_OPEN' : rec.status;
      out.push({
        key,
        status,
        consecutiveFailures: rec.consecutiveFailures,
        openedAtMs: rec.openedAtMs,
        cooldownUntilMs: rec.cooldownUntilMs,
        lastReason: rec.lastReason,
      });
    }
    return out;
  }

  public reset(): void {
    this.records.clear();
  }
}

export const clientCircuitBreaker = new ClientCircuitBreaker();
