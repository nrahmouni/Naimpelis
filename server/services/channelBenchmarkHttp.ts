/**
 * Benchmark HTTP concurrency helpers (improvement 13, wave 2).
 *
 * - Shared keep-alive agents (http + https) so repeated channel benchmark
 *   probes reuse warm TLS/TCP sockets instead of handshaking per request.
 * - A tiny semaphore (`withConcurrencyLimit`) to cap concurrent probe HTTP
 *   work (default 4) and avoid hammering upstream panels/CDNs.
 *
 * Minimal by design: existing benchmark logic keeps working as-is and can
 * opt into these helpers (`getBenchmarkHttpAgent`, `withConcurrencyLimit`).
 */

import http from 'http';
import https from 'https';

const BENCHMARK_MAX_SOCKETS = 8;
const BENCHMARK_KEEP_ALIVE_MSECS = 15_000;
const DEFAULT_BENCHMARK_CONCURRENCY = 4;

let sharedHttpsAgent: https.Agent | null = null;
let sharedHttpAgent: http.Agent | null = null;

/** Shared keep-alive https agent for benchmark probes (lazy, process-wide). */
export function getBenchmarkHttpsAgent(): https.Agent {
  if (!sharedHttpsAgent) {
    sharedHttpsAgent = new https.Agent({
      keepAlive: true,
      keepAliveMsecs: BENCHMARK_KEEP_ALIVE_MSECS,
      maxSockets: BENCHMARK_MAX_SOCKETS,
    });
  }
  return sharedHttpsAgent;
}

/** Shared keep-alive http agent for benchmark probes (lazy, process-wide). */
export function getBenchmarkHttpAgent(): http.Agent {
  if (!sharedHttpAgent) {
    sharedHttpAgent = new http.Agent({
      keepAlive: true,
      keepAliveMsecs: BENCHMARK_KEEP_ALIVE_MSECS,
      maxSockets: BENCHMARK_MAX_SOCKETS,
    });
  }
  return sharedHttpAgent;
}

/**
 * Classic semaphore: run `task` waiting for a free slot.
 * Slots are always released (finally), even when the task throws.
 */
export class ConcurrencyLimiter {
  private active = 0;
  private readonly limit: number;
  private readonly waiters: Array<() => void> = [];

  constructor(limit = DEFAULT_BENCHMARK_CONCURRENCY) {
    const n = Number(limit);
    this.limit = Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_BENCHMARK_CONCURRENCY;
  }

  get pending(): number {
    return this.waiters.length;
  }

  get running(): number {
    return this.active;
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await task();
    } finally {
      this.release();
    }
  }

  private acquire(): Promise<void> {
    if (this.active < this.limit) {
      this.active += 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.waiters.push(() => {
        this.active += 1;
        resolve();
      });
    });
  }

  private release(): void {
    this.active -= 1;
    const next = this.waiters.shift();
    if (next) next();
  }
}

/** Process-wide limiter shared by benchmark probe HTTP work (default: 4). */
export const benchmarkConcurrencyLimiter = new ConcurrencyLimiter(
  DEFAULT_BENCHMARK_CONCURRENCY
);

/** Convenience wrapper around the shared benchmark limiter. */
export function withConcurrencyLimit<T>(task: () => Promise<T>): Promise<T> {
  return benchmarkConcurrencyLimiter.run(task);
}

/** Destroy both shared agents (process shutdown / tests). */
export function destroyBenchmarkAgents(): void {
  try {
    sharedHttpsAgent?.destroy();
  } catch {
    // ignore
  }
  try {
    sharedHttpAgent?.destroy();
  } catch {
    // ignore
  }
  sharedHttpsAgent = null;
  sharedHttpAgent = null;
}