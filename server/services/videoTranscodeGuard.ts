/**
 * @module server/services/videoTranscodeGuard
 * @description Server OOM guard & concurrency controller for heavy video transcoding (libx264).
 * - Light remuxing (`-c:v copy`) runs without holding full transcode slots.
 * - Full video transcodes (`libx264`) are capped strictly at MAX_CONCURRENT_VIDEO_TRANSCODES = 2.
 * - Any transcode session without client activity for >= 20s is killed automatically to reclaim CPU/RAM.
 */

export const MAX_CONCURRENT_VIDEO_TRANSCODES = 2;
export const TRANSCODE_INACTIVITY_TTL_MS = 20_000;

export interface ActiveVideoTranscodeSlot {
  key: string;
  label?: string;
  startedAt: number;
  lastActiveAt: number;
  kill: () => void;
}

export class VideoTranscodeGuardRegistry {
  private readonly slots = new Map<string, ActiveVideoTranscodeSlot>();
  private readonly maxConcurrent: number;
  private readonly inactivityTtlMs: number;

  constructor(opts?: { maxConcurrent?: number; inactivityTtlMs?: number }) {
    this.maxConcurrent = opts?.maxConcurrent ?? MAX_CONCURRENT_VIDEO_TRANSCODES;
    this.inactivityTtlMs = opts?.inactivityTtlMs ?? TRANSCODE_INACTIVITY_TTL_MS;
  }

  acquireSlot(
    key: string,
    killFn: () => void,
    opts?: { label?: string; now?: number; evictStale?: boolean }
  ): { granted: boolean; evictedKey?: string } {
    const cleanKey = String(key || '').trim();
    if (!cleanKey) return { granted: false };
    const now = opts?.now ?? Date.now();

    if (opts?.evictStale !== false) {
      this.sweepStale(now);
    }

    const existing = this.slots.get(cleanKey);
    if (existing) {
      existing.lastActiveAt = now;
      existing.kill = killFn;
      return { granted: true };
    }

    let evictedKey: string | undefined;
    if (this.slots.size >= this.maxConcurrent) {
      // Only evict a session if it is already idle or stale; if all slots are actively streaming, reject to protect server RAM/CPU.
      let oldestIdleKey = '';
      let oldestLastActive = Infinity;
      for (const [k, s] of this.slots.entries()) {
        if (s.lastActiveAt < oldestLastActive) {
          oldestLastActive = s.lastActiveAt;
          oldestIdleKey = k;
        }
      }
      if (oldestIdleKey && now - oldestLastActive >= Math.floor(this.inactivityTtlMs * 0.5)) {
        const victim = this.slots.get(oldestIdleKey);
        this.slots.delete(oldestIdleKey);
        evictedKey = oldestIdleKey;
        try {
          victim?.kill();
        } catch {
          // ignore
        }
      } else {
        return { granted: false };
      }
    }

    this.slots.set(cleanKey, {
      key: cleanKey,
      label: opts?.label,
      startedAt: now,
      lastActiveAt: now,
      kill: killFn,
    });
    return { granted: true, evictedKey };
  }

  touchSlot(key: string, now = Date.now()): boolean {
    const cleanKey = String(key || '').trim();
    const slot = this.slots.get(cleanKey);
    if (!slot) return false;
    slot.lastActiveAt = now;
    return true;
  }

  releaseSlot(key: string): boolean {
    const cleanKey = String(key || '').trim();
    return this.slots.delete(cleanKey);
  }

  sweepStale(now = Date.now()): string[] {
    const killedKeys: string[] = [];
    for (const [k, slot] of this.slots.entries()) {
      if (now - slot.lastActiveAt >= this.inactivityTtlMs) {
        this.slots.delete(k);
        killedKeys.push(k);
        try {
          slot.kill();
        } catch {
          // ignore
        }
      }
    }
    return killedKeys;
  }

  getActiveCount(): number {
    return this.slots.size;
  }

  hasSlot(key: string): boolean {
    return this.slots.has(String(key || '').trim());
  }

  clear(): void {
    for (const slot of this.slots.values()) {
      try {
        slot.kill();
      } catch {
        // ignore
      }
    }
    this.slots.clear();
  }
}

export const videoTranscodeGuard = new VideoTranscodeGuardRegistry();
