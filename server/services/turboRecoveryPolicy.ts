/**
 * Per-route adaptive circuit breaker with optional Redis cross-container sync.
 * - Exponential backoff: 30s -> 60s -> 120s -> 240s -> 300s (15 min stale decay).
 * - Only actual upstream/media failures penalize a route; client cancellations
 *   and local capacity limits must never poison other viewers.
 * - Synchronizes cooldown state across Node (riffan-riffan-8hyrnl) and Edge
 *   (riffan-turbo-edge) via Redis using opaque SHA-256 route IDs (zero URLs/secrets),
 *   degrading transparently to local memory if Redis is unavailable.
 */

export interface TurboBreakerState {
  count: number;
  until: number;
  lastFailure: number;
}

export interface TurboRecoverySyncAdapter {
  read(routeId: string): Promise<TurboBreakerState | null>;
  write(routeId: string, state: TurboBreakerState, ttlSec: number): Promise<boolean>;
  clear(routeId: string): Promise<void>;
}

const DECAY_WINDOW_MS = 15 * 60_000;
const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 5 * 60_000;
const REDIS_SYNC_MIN_REFRESH_MS = 1_500;

export class TurboRecoveryPolicy {
  private readonly failures = new Map<string, TurboBreakerState>();
  private readonly lastRemoteSyncAt = new Map<string, number>();
  private syncAdapter: TurboRecoverySyncAdapter | null;
  private onTripCallback?: (redisSynced: boolean) => void;
  private onRecoverCallback?: () => void;

  constructor(options?: {
    syncAdapter?: TurboRecoverySyncAdapter | null;
    onTrip?: (redisSynced: boolean) => void;
    onRecover?: () => void;
  }) {
    this.syncAdapter = options?.syncAdapter ?? null;
    this.onTripCallback = options?.onTrip;
    this.onRecoverCallback = options?.onRecover;
  }

  attachSyncAdapter(adapter: TurboRecoverySyncAdapter | null): void {
    this.syncAdapter = adapter;
  }

  isCooling(id: string, now = Date.now()): boolean {
    const state = this.failures.get(id);
    if (!state) return false;
    if (now - state.lastFailure >= DECAY_WINDOW_MS) {
      this.failures.delete(id);
      return false;
    }
    return state.until > now;
  }

  /**
   * Non-blocking check that also hydrates cross-container cooldown state from Redis
   * (bounded rate per routeId so hot paths never spam Redis).
   */
  async isCoolingDistributed(id: string, now = Date.now()): Promise<boolean> {
    if (this.isCooling(id, now)) return true;
    const adapter = this.syncAdapter;
    if (!adapter) return false;
    const lastSync = this.lastRemoteSyncAt.get(id) ?? 0;
    if (now - lastSync < REDIS_SYNC_MIN_REFRESH_MS) return false;
    this.lastRemoteSyncAt.set(id, now);
    try {
      const remote = await adapter.read(id);
      if (
        remote &&
        Number.isFinite(remote.until) &&
        Number.isFinite(remote.lastFailure) &&
        Number.isFinite(remote.count) &&
        remote.until > now &&
        now - remote.lastFailure < DECAY_WINDOW_MS
      ) {
        this.failures.set(id, {
          count: Math.min(5, Math.max(1, Math.round(remote.count))),
          until: remote.until,
          lastFailure: remote.lastFailure,
        });
        return true;
      }
    } catch {
      // Fail open to local memory when Redis is unavailable
    }
    return false;
  }

  fail(id: string, now = Date.now()): void {
    // Concurrent segment failures during the same outage count once.
    if (this.isCooling(id, now)) return;
    const prev = this.failures.get(id);
    const count = Math.min(5, (prev?.count || 0) + 1);
    const delay = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (count - 1));
    const nextState: TurboBreakerState = { count, until: now + delay, lastFailure: now };
    this.failures.set(id, nextState);
    this.lastRemoteSyncAt.set(id, now);

    const adapter = this.syncAdapter;
    if (adapter) {
      const ttlSec = Math.max(30, Math.ceil(DECAY_WINDOW_MS / 1000));
      void adapter
        .write(id, nextState, ttlSec)
        .then((synced) => this.onTripCallback?.(synced))
        .catch(() => this.onTripCallback?.(false));
    } else {
      this.onTripCallback?.(false);
    }
  }

  recover(id: string): void {
    const hadState = this.failures.delete(id);
    this.lastRemoteSyncAt.delete(id);
    if (hadState) {
      this.onRecoverCallback?.();
    }
    const adapter = this.syncAdapter;
    if (adapter && hadState) {
      void adapter.clear(id).catch(() => undefined);
    }
  }

  getState(id: string, now = Date.now()): TurboBreakerState | null {
    const state = this.failures.get(id);
    if (!state) return null;
    if (now - state.lastFailure >= DECAY_WINDOW_MS) {
      this.failures.delete(id);
      return null;
    }
    return { ...state };
  }

  coolingCount(now = Date.now()): number {
    let count = 0;
    for (const id of this.failures.keys()) {
      if (this.isCooling(id, now)) count++;
    }
    return count;
  }
}

export function shouldPenalizeTurboFailure(error: unknown, clientClosed: boolean): boolean {
  if (clientClosed) return false;
  const message = error instanceof Error ? error.message : '';
  return ![
    'Closed',
    'Gateway capacity',
    'Gateway cooling',
    'Unsupported range',
    'Unsupported manifest request',
  ].includes(message);
}
