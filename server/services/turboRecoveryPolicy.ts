/**
 * Per-route adaptive circuit breaker with atomic Redis cross-container sync.
 * - Exponential backoff: 30s -> 60s -> 120s -> 240s -> 300s (15 min stale decay).
 * - Uses atomic Redis trip operations when available to prevent Node/Edge race conditions.
 * - Strict bounded timeouts on Redis lookups (fail-open to local memory if slow/offline).
 * - Periodic stale-state pruning keeps memory strictly bounded over long uptimes.
 * - Only actual upstream/media failures penalize a route; client cancellations,
 *   local capacity limits, and valid 416 range responses never poison a route.
 */

export interface TurboBreakerState {
  count: number;
  until: number;
  lastFailure: number;
}

export interface TurboRecoverySyncAdapter {
  read(routeId: string): Promise<TurboBreakerState | null>;
  tripAtomic?(
    routeId: string,
    params: { now: number; decayMs: number; baseMs: number; maxMs: number }
  ): Promise<TurboBreakerState | null>;
  write(routeId: string, state: TurboBreakerState, ttlSec: number): Promise<boolean>;
  clear(routeId: string): Promise<void>;
}

const DECAY_WINDOW_MS = 15 * 60_000;
const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 5 * 60_000;
const REDIS_SYNC_MIN_REFRESH_MS = 4_000;
const REDIS_READ_TIMEOUT_MS = 120;
const MAX_TRACKED_ENTRIES = 1024;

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
   * Non-blocking check for initial route entry (never called per media segment).
   * Hydrates cross-container cooldown state from Redis with strict bounded timeout
   * and refresh rate limiting so Redis latency can never stall media startup.
   */
  async isCoolingDistributed(id: string, now = Date.now()): Promise<boolean> {
    if (this.isCooling(id, now)) return true;
    const adapter = this.syncAdapter;
    if (!adapter) return false;
    const lastSync = this.lastRemoteSyncAt.get(id) ?? 0;
    if (now - lastSync < REDIS_SYNC_MIN_REFRESH_MS) return false;
    this.lastRemoteSyncAt.set(id, now);
    this.pruneStale(now);

    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const remote = await Promise.race([
        adapter.read(id),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), REDIS_READ_TIMEOUT_MS);
          timer.unref?.();
        }),
      ]);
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
    } finally {
      if (timer) clearTimeout(timer);
    }
    return false;
  }

  fail(id: string, now = Date.now()): void {
    if (this.isCooling(id, now)) return;
    this.pruneStale(now);
    const prev = this.failures.get(id);
    const count = Math.min(5, (prev?.count || 0) + 1);
    const delay = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (count - 1));
    const nextState: TurboBreakerState = { count, until: now + delay, lastFailure: now };
    this.failures.set(id, nextState);
    this.lastRemoteSyncAt.set(id, now);

    const adapter = this.syncAdapter;
    if (!adapter) {
      this.onTripCallback?.(false);
      return;
    }

    if (typeof adapter.tripAtomic === 'function') {
      void adapter
        .tripAtomic(id, {
          now,
          decayMs: DECAY_WINDOW_MS,
          baseMs: BASE_BACKOFF_MS,
          maxMs: MAX_BACKOFF_MS,
        })
        .then((atomicState) => {
          if (
            atomicState &&
            Number.isFinite(atomicState.until) &&
            atomicState.until > nextState.until
          ) {
            this.failures.set(id, {
              count: Math.min(5, Math.max(1, Math.round(atomicState.count))),
              until: atomicState.until,
              lastFailure: atomicState.lastFailure,
            });
          }
          this.onTripCallback?.(atomicState !== null);
        })
        .catch(() => this.onTripCallback?.(false));
      return;
    }

    const ttlSec = Math.max(30, Math.ceil(DECAY_WINDOW_MS / 1000));
    void adapter
      .write(id, nextState, ttlSec)
      .then((synced) => this.onTripCallback?.(synced))
      .catch(() => this.onTripCallback?.(false));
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

  pruneStale(now = Date.now()): void {
    if (this.failures.size > MAX_TRACKED_ENTRIES) {
      for (const [key, state] of this.failures.entries()) {
        if (now - state.lastFailure >= DECAY_WINDOW_MS) {
          this.failures.delete(key);
        }
      }
      while (this.failures.size > MAX_TRACKED_ENTRIES) {
        const oldest = this.failures.keys().next().value;
        if (!oldest) break;
        this.failures.delete(oldest);
      }
    }
    if (this.lastRemoteSyncAt.size > MAX_TRACKED_ENTRIES) {
      for (const [key, ts] of this.lastRemoteSyncAt.entries()) {
        if (now - ts >= DECAY_WINDOW_MS) {
          this.lastRemoteSyncAt.delete(key);
        }
      }
      while (this.lastRemoteSyncAt.size > MAX_TRACKED_ENTRIES) {
        const oldest = this.lastRemoteSyncAt.keys().next().value;
        if (!oldest) break;
        this.lastRemoteSyncAt.delete(oldest);
      }
    }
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
    'Range not satisfiable',
  ].includes(message);
}
