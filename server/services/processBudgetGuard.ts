/**
 * @module server/services/processBudgetGuard
 * @description Unified concurrency & memory budget guard for child subprocesses (ffmpeg, ffprobe, curl).
 * Prevents unbounded subprocess storms and container OOM kills during live streaming & background probes.
 */

export type SubprocessKind = 'ffmpeg' | 'ffprobe' | 'curl';

export interface SubprocessAcquireOptions {
  label?: string;
  priority?: 'live' | 'background';
  signal?: AbortSignal;
  timeoutMs?: number;
}

interface QueuedWaiter {
  kind: SubprocessKind;
  priority: 'live' | 'background';
  resolve: (release: () => void) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
  onAbort: (() => void) | null;
  settled: boolean;
}

const DEFAULT_LIMITS: Record<SubprocessKind, number> = {
  ffmpeg: Math.max(2, Math.min(12, Number(process.env.SUBPROCESS_MAX_FFMPEG) || 6)),
  ffprobe: Math.max(2, Math.min(16, Number(process.env.SUBPROCESS_MAX_FFPROBE) || 8)),
  curl: Math.max(4, Math.min(48, Number(process.env.SUBPROCESS_MAX_CURL) || 20)),
};

const BACKGROUND_RSS_HARD_CAP_BYTES =
  Math.max(512, Number(process.env.SUBPROCESS_BG_RSS_CAP_MB) || 2300) * 1024 * 1024;

export class ProcessBudgetGuard {
  private readonly limits: Record<SubprocessKind, number>;
  private readonly activeCount: Record<SubprocessKind, number> = {
    ffmpeg: 0,
    ffprobe: 0,
    curl: 0,
  };
  private readonly queues: Record<SubprocessKind, QueuedWaiter[]> = {
    ffmpeg: [],
    ffprobe: [],
    curl: [],
  };
  private readonly backgroundRssCapBytes: number;
  private rejectedByMemoryCount = 0;

  constructor(
    customLimits?: Partial<Record<SubprocessKind, number>>,
    backgroundRssCapBytes = BACKGROUND_RSS_HARD_CAP_BYTES
  ) {
    this.limits = {
      ...DEFAULT_LIMITS,
      ...(customLimits || {}),
    };
    this.backgroundRssCapBytes = backgroundRssCapBytes;
  }

  private createReleaseFn(kind: SubprocessKind): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.activeCount[kind] = Math.max(0, this.activeCount[kind] - 1);
      this.pumpQueue(kind);
    };
  }

  private pumpQueue(kind: SubprocessKind): void {
    const queue = this.queues[kind];
    while (queue.length > 0 && this.activeCount[kind] < this.limits[kind]) {
      const next = queue.shift();
      if (!next || next.settled) continue;
      next.settled = true;
      if (next.timer) clearTimeout(next.timer);
      if (next.onAbort) {
        // abort listener cleaned up by caller's signal
      }
      this.activeCount[kind] += 1;
      next.resolve(this.createReleaseFn(kind));
    }
  }

  acquireSlot(
    kind: SubprocessKind,
    options: SubprocessAcquireOptions = {}
  ): Promise<() => void> {
    const priority = options.priority || 'live';
    if (options.signal?.aborted) {
      return Promise.reject(new Error(`Subprocess slot aborted (${kind})`));
    }

    if (priority === 'background') {
      const rss = process.memoryUsage().rss;
      if (rss > this.backgroundRssCapBytes) {
        this.rejectedByMemoryCount += 1;
        return Promise.reject(new Error(`Background subprocess rejected due to high RSS (${Math.round(rss / (1024 * 1024))}MB)`));
      }
    }

    if (this.activeCount[kind] < this.limits[kind]) {
      this.activeCount[kind] += 1;
      return Promise.resolve(this.createReleaseFn(kind));
    }

    const waitTimeoutMs = Math.max(250, options.timeoutMs ?? (priority === 'live' ? 12_000 : 25_000));

    return new Promise<() => void>((resolve, reject) => {
      const waiter: QueuedWaiter = {
        kind,
        priority,
        resolve,
        reject,
        timer: null,
        onAbort: null,
        settled: false,
      };

      const cleanupListeners = () => {
        if (waiter.timer) {
          clearTimeout(waiter.timer);
          waiter.timer = null;
        }
        if (waiter.onAbort && options.signal) {
          options.signal.removeEventListener('abort', waiter.onAbort);
          waiter.onAbort = null;
        }
      };

      waiter.timer = setTimeout(() => {
        if (waiter.settled) return;
        waiter.settled = true;
        cleanupListeners();
        const idx = this.queues[kind].indexOf(waiter);
        if (idx !== -1) this.queues[kind].splice(idx, 1);
        reject(new Error(`Subprocess slot timeout (${kind}, label=${options.label || 'unknown'})`));
      }, waitTimeoutMs);
      waiter.timer.unref?.();

      if (options.signal) {
        waiter.onAbort = () => {
          if (waiter.settled) return;
          waiter.settled = true;
          cleanupListeners();
          const idx = this.queues[kind].indexOf(waiter);
          if (idx !== -1) this.queues[kind].splice(idx, 1);
          reject(new Error(`Subprocess slot aborted (${kind})`));
        };
        options.signal.addEventListener('abort', waiter.onAbort, { once: true });
      }

      if (priority === 'live') {
        const firstBgIdx = this.queues[kind].findIndex((w) => w.priority === 'background');
        if (firstBgIdx === -1) {
          this.queues[kind].push(waiter);
        } else {
          this.queues[kind].splice(firstBgIdx, 0, waiter);
        }
      } else {
        this.queues[kind].push(waiter);
      }
    });
  }

  async runWithSlot<T>(
    kind: SubprocessKind,
    options: SubprocessAcquireOptions,
    fn: () => Promise<T>
  ): Promise<T> {
    const release = await this.acquireSlot(kind, options);
    try {
      return await fn();
    } finally {
      release();
    }
  }

  getSnapshot() {
    return {
      limits: { ...this.limits },
      active: { ...this.activeCount },
      queued: {
        ffmpeg: this.queues.ffmpeg.length,
        ffprobe: this.queues.ffprobe.length,
        curl: this.queues.curl.length,
      },
      rejectedByMemoryCount: this.rejectedByMemoryCount,
    };
  }
}

export const processBudgetGuard = new ProcessBudgetGuard();
