/**
 * HLS health watchdog (improvement 11, wave 2).
 *
 * Lightweight in-memory watchdog that tracks every active HLS session
 * (stream URL -> { lastActivityAt, failureCount, lastReconnectAt }) and
 * detects stalled streams: sessions with no activity for longer than a
 * configurable threshold (default 90s).
 *
 * Design rules:
 * - The watchdog only reports + counts. Reconnect decisions are made by the
 *   caller through the `onStalled` callback.
 * - Every public method is fire-and-forget safe: it never throws.
 * - `stop()` always clears the internal timer to prevent leaks.
 */

import { logger } from '../utils/logger.ts';

export interface HlsSessionState {
  /** Stream URL (normalized) identifying the session. */
  url: string;
  /** Epoch ms of the last observed activity (segment, data or health tick). */
  lastActivityAt: number;
  /** Consecutive failure counter (reset by touch()). */
  failureCount: number;
  /** Epoch ms of the last reconnect attempt, 0 if never. */
  lastReconnectAt: number;
}

export interface HlsStalledReport {
  url: string;
  lastActivityAt: number;
  failureCount: number;
  lastReconnectAt: number;
  /** How long the session has been silent, in ms. */
  stalledMs: number;
}

export interface HlsHealthWatchdogOptions {
  /** Silence threshold that marks a stream as stalled (default 90s). */
  stallThresholdMs?: number;
  /** Cap on tracked sessions to avoid unbounded growth (default 2000). */
  maxTrackedSessions?: number;
  /**
   * Invoked for each stalled session on every sweep. Wrap in try/catch or
   * keep it cheap: errors inside the callback are swallowed (fire-and-forget).
   */
  onStalled?: (report: HlsStalledReport) => void;
}

const DEFAULT_STALL_THRESHOLD_MS = 90_000;
const DEFAULT_MAX_TRACKED_SESSIONS = 2_000;
const DEFAULT_SWEEP_INTERVAL_MS = 15_000;

/**
 * Exponential backoff with +-20% jitter.
 *
 * delay = baseMs * 2^(failures - 1), clamped to maxMs, then jittered.
 * Returns null (give up) when failures exceeds maxAttempts.
 */
export function nextRetryDelay(
  failures: number,
  baseMs = 1_000,
  maxMs = 60_000,
  maxAttempts = 8
): number | null {
  if (!Number.isFinite(failures) || failures < 1) return null;
  if (failures > maxAttempts) return null;
  if (!Number.isFinite(baseMs) || baseMs <= 0) baseMs = 1_000;
  if (!Number.isFinite(maxMs) || maxMs <= 0) maxMs = 60_000;

  const exp = Math.min(failures - 1, 30); // guard against 2^x overflow
  const raw = Math.min(baseMs * 2 ** exp, maxMs);
  const jittered = raw * (0.8 + Math.random() * 0.4); // +-20%
  return Math.max(1, Math.round(Math.min(jittered, maxMs * 1.2)));
}

export class HlsHealthWatchdog {
  private readonly sessions = new Map<string, HlsSessionState>();
  private readonly stallThresholdMs: number;
  private readonly maxTrackedSessions: number;
  private readonly onStalled?: (report: HlsStalledReport) => void;
  private timer: NodeJS.Timeout | null = null;

  constructor(options: HlsHealthWatchdogOptions = {}) {
    const threshold = Number(options.stallThresholdMs);
    this.stallThresholdMs = Number.isFinite(threshold) && threshold > 0
      ? threshold
      : DEFAULT_STALL_THRESHOLD_MS;
    const maxSessions = Number(options.maxTrackedSessions);
    this.maxTrackedSessions = Number.isFinite(maxSessions) && maxSessions > 0
      ? maxSessions
      : DEFAULT_MAX_TRACKED_SESSIONS;
    this.onStalled = options.onStalled;
  }

  /** Start (or restart) tracking a session; also marks it active now. */
  track(url: string): void {
    try {
      const clean = String(url || '').trim();
      if (!clean) return;
      const now = Date.now();
      const existing = this.sessions.get(clean);
      if (existing) {
        existing.lastActivityAt = now;
        return;
      }
      if (this.sessions.size >= this.maxTrackedSessions) {
        // Evict the least recently active session (scan by lastActivityAt).
        let oldestKey: string | null = null;
        let oldestTs = Number.POSITIVE_INFINITY;
        for (const [key, state] of this.sessions) {
          if (state.lastActivityAt < oldestTs) {
            oldestTs = state.lastActivityAt;
            oldestKey = key;
          }
        }
        if (oldestKey !== null) this.sessions.delete(oldestKey);
      }
      this.sessions.set(clean, {
        url: clean,
        lastActivityAt: now,
        failureCount: 0,
        lastReconnectAt: 0,
      });
    } catch {
      // fire-and-forget: never throw from the watchdog
    }
  }

  /** Mark activity for a session (resets the stall clock, keeps counters). */
  touch(url: string): void {
    try {
      const clean = String(url || '').trim();
      if (!clean) return;
      const existing = this.sessions.get(clean);
      if (existing) existing.lastActivityAt = Date.now();
    } catch {
      // never throw
    }
  }

  /** Record a failure for a session and stamp it as the last activity. */
  recordFailure(url: string): void {
    try {
      const clean = String(url || '').trim();
      if (!clean) return;
      const existing = this.sessions.get(clean);
      if (existing) {
        existing.failureCount += 1;
        existing.lastActivityAt = Date.now();
        return;
      }
      this.track(clean);
      const created = this.sessions.get(clean);
      if (created) created.failureCount = 1;
    } catch {
      // never throw
    }
  }

  /** Mark that the caller is about to reconnect this session. */
  markReconnectAttempt(url: string): void {
    try {
      const clean = String(url || '').trim();
      if (!clean) return;
      const existing = this.sessions.get(clean);
      if (existing) existing.lastReconnectAt = Date.now();
    } catch {
      // never throw
    }
  }

  /** Reset a session's failure counter (e.g. after a successful reconnect). */
  resetFailures(url: string): void {
    try {
      const clean = String(url || '').trim();
      if (!clean) return;
      const existing = this.sessions.get(clean);
      if (existing) existing.failureCount = 0;
    } catch {
      // never throw
    }
  }

  /** Stop tracking a session entirely. */
  untrack(url: string): void {
    try {
      const clean = String(url || '').trim();
      if (!clean) return;
      this.sessions.delete(clean);
    } catch {
      // never throw
    }
  }

  /** Read a snapshot of a tracked session (or null). */
  getSession(url: string): HlsSessionState | null {
    try {
      const clean = String(url || '').trim();
      if (!clean) return null;
      const existing = this.sessions.get(clean);
      return existing ? { ...existing } : null;
    } catch {
      return null;
    }
  }

  /** Number of currently tracked sessions. */
  get trackedCount(): number {
    return this.sessions.size;
  }

  /**
   * Run one sweep: fires `onStalled` for every session silent longer than the
   * threshold. Safe to call from a timer or manually; never throws.
   */
  sweep(): void {
    try {
      const now = Date.now();
      const stalled: HlsStalledReport[] = [];
      for (const state of this.sessions.values()) {
        const stalledMs = now - state.lastActivityAt;
        if (stalledMs > this.stallThresholdMs) {
          stalled.push({
            url: state.url,
            lastActivityAt: state.lastActivityAt,
            failureCount: state.failureCount,
            lastReconnectAt: state.lastReconnectAt,
            stalledMs,
          });
        }
      }
      if (stalled.length === 0) return;
      logger.debug({ count: stalled.length }, 'hls_watchdog_stalled_streams');
      for (const report of stalled) {
        try {
          this.onStalled?.(report);
        } catch {
          // caller callback errors must not break the sweep
        }
      }
    } catch {
      // never throw from a sweep
    }
  }

  /** Start an internal periodic sweep. Idempotent; restarts if already running. */
  start(intervalMs = DEFAULT_SWEEP_INTERVAL_MS): void {
    try {
      this.stop();
      const interval = Number.isFinite(Number(intervalMs)) && Number(intervalMs) > 0
        ? Number(intervalMs)
        : DEFAULT_SWEEP_INTERVAL_MS;
      this.timer = setInterval(() => this.sweep(), interval);
      // Do not keep the process alive just for the watchdog.
      this.timer.unref?.();
    } catch {
      // never throw
    }
  }

  /** Stop the internal timer and release resources. Idempotent. */
  stop(): void {
    try {
      if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    } catch {
      // never throw
    }
  }

  /** Full reset (sessions + timer). Handy for tests. */
  reset(): void {
    try {
      this.stop();
      this.sessions.clear();
    } catch {
      // never throw
    }
  }
}

/** Shared process-wide watchdog instance. */
export const hlsHealthWatchdog = new HlsHealthWatchdog({
  onStalled: (report) => {
    logger.warn(
      {
        url: report.url,
        stalledMs: report.stalledMs,
        failureCount: report.failureCount,
      },
      'hls_stream_stalled'
    );
  },
});