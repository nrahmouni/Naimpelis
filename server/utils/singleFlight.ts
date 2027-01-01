/**
 * @module server/utils/singleFlight
 * @description Generic key-coalescing (single-flight) helper for async loads.
 * Concurrent calls sharing a key await one shared in-flight promise instead of
 * issuing duplicate upstream work (TMDB / EPG / subtitle / catalog providers).
 *
 * Guarantees:
 * - Coalescing: only one factory runs per key at a time; late waiters reuse it.
 * - Cleanup: the key entry is removed as soon as the flight settles, so a new
 *   call after completion starts a fresh load (no stale results retained unless
 *   `retentionMs` is set).
 * - Rejection safety: the shared promise always has an internal catch attached,
 *   so an orphaned rejection (a coalesced waiter already gone) can never trigger
 *   Node's unhandledRejection. Reject rejections reach every waiter attached
 *   before the settle.
 * - TTL retention: optionally keeps the last resolved value for `retentionMs`,
 *   serving subsequent calls from it without re-running the factory. Rejections
 *   are either not retained (default) or retained per `retainRejections`.
 */

export interface SingleFlightOptions {
  /**
   * Milliseconds to keep the last successful result after the flight settles.
   * While the entry is fresh, `run` resolves from the retained value without
   * invoking the factory. `0` or negative disables retention (default).
   */
  retentionMs?: number;
  /**
   * Whether a rejected flight is retained as a negative-cache entry for
   * `retentionMs` and replayed to subsequent callers. Default `false`
   * (rejections are never retained, so the next call retries).
   */
  retainRejections?: boolean;
  /**
   * Injectable clock for tests (defaults to `Date.now`).
   */
  now?: () => number;
}

interface Entry<T> {
  promise: Promise<T>;
  settledAt: number | null;
  /** Present once the flight settled. */
  value?: T;
  error?: unknown;
  failed: boolean;
}

export class SingleFlight<T> {
  private readonly entries = new Map<string, Entry<T>>();
  private readonly retentionMs: number;
  private readonly retainRejections: boolean;
  private readonly now: () => number;

  constructor(options: SingleFlightOptions = {}) {
    this.retentionMs =
      typeof options.retentionMs === 'number' && Number.isFinite(options.retentionMs) && options.retentionMs > 0
        ? options.retentionMs
        : 0;
    this.retainRejections = options.retainRejections === true;
    this.now = options.now ?? Date.now;
  }

  /**
   * Runs `factory` unless a flight for `key` is already in progress (or a fresh
   * retained result exists), in which case the shared promise is returned.
   */
  run(key: string, factory: () => Promise<T>): Promise<T> {
    const existing = this.entries.get(key);
    if (existing) {
      if (existing.settledAt === null) return existing.promise;
      // Settled entry: serve from retention while fresh, otherwise drop it.
      const age = this.now() - existing.settledAt;
      if (age < this.retentionMs) {
        if (existing.failed && this.retainRejections) {
          return Promise.reject(existing.error);
        }
        return Promise.resolve(existing.value as T);
      }
      this.entries.delete(key);
    }

    const entry: Entry<T> = {
      promise: undefined as unknown as Promise<T>,
      settledAt: null,
      failed: false,
    };

    // La factory se invoca de forma síncrona (como en el contrato original
    // Map+Promise del patrón) para que el llamador pueda decidir ANTES del
    // siguiente tick si esta llamada es la líder de la carga.
    const flight = (async () => factory())();
    entry.promise = flight;

    flight.then(
      (value) => {
        entry.settledAt = this.now();
        entry.value = value;
        this.retire(key, entry);
      },
      (error: unknown) => {
        entry.settledAt = this.now();
        entry.error = error;
        entry.failed = true;
        this.retire(key, entry);
      }
    );

    // Safety net: the shared promise may be observed only by waiters that can
    // disappear (aborted callers). Attach a no-op catch so an orphan rejection
    // never surfaces as an unhandledRejection. Callers still receive the
    // rejection through the promise they were handed.
    flight.catch(() => undefined);

    this.entries.set(key, entry);
    return flight;
  }

  /** Number of tracked entries (in-flight plus retained settled ones). */
  get size(): number {
    return this.entries.size;
  }

  /** Whether a flight for `key` is currently running. */
  hasInFlight(key: string): boolean {
    return this.entries.get(key)?.settledAt === null;
  }

  /** Drops a specific key (in-flight entry stays running but is no longer shared). */
  invalidate(key: string): void {
    this.entries.delete(key);
  }

  /** Drops every entry. In-flight factories keep running but their results are unshared. */
  clear(): void {
    this.entries.clear();
  }

  private retire(key: string, entry: Entry<T>): void {
    if (this.entries.get(key) !== entry) return;
    if (this.retentionMs <= 0) {
      this.entries.delete(key);
      return;
    }
    if (entry.failed && !this.retainRejections) {
      this.entries.delete(key);
      return;
    }
    // Keep the settled entry until a later call observes it as stale.
  }
}

/** Convenience factory matching the `SingleFlightRegistry.run(key, fn)` shape. */
export function createSingleFlight<T>(options?: SingleFlightOptions): SingleFlight<T> {
  return new SingleFlight<T>(options);
}