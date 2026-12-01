interface ActiveTranscodeSlot {
  id: string;
  label: string;
  startedAt: number;
  lastTouchedAt: number;
  onEvict: () => void;
}

export const MAX_CONCURRENT_VIDEO_TRANSCODES = 4;
export const TRANSCODE_INACTIVITY_TTL_MS = 95_000;
const DEFAULT_MAX_SLOTS = MAX_CONCURRENT_VIDEO_TRANSCODES;
const STALE_SLOT_TTL_MS = TRANSCODE_INACTIVITY_TTL_MS;

class VideoTranscodeGuard {
  private readonly slots = new Map<string, ActiveTranscodeSlot>();
  private readonly maxSlots: number;

  constructor(maxSlots = DEFAULT_MAX_SLOTS) {
    this.maxSlots = Math.max(1, maxSlots);
  }

  sweepStale(now = Date.now()): void {
    for (const [id, slot] of Array.from(this.slots.entries())) {
      if (now - slot.lastTouchedAt > STALE_SLOT_TTL_MS) {
        this.slots.delete(id);
        try {
          slot.onEvict();
        } catch {
          // ignore eviction callback failure
        }
      }
    }
  }

  acquireSlot(
    id: string,
    onEvict: () => void,
    meta?: { label?: string }
  ): { granted: boolean } {
    const cleanId = String(id || '').trim();
    if (!cleanId) return { granted: false };

    const now = Date.now();
    this.sweepStale(now);

    const existing = this.slots.get(cleanId);
    if (existing) {
      existing.lastTouchedAt = now;
      existing.onEvict = onEvict;
      if (meta?.label) existing.label = meta.label;
      return { granted: true };
    }

    while (this.slots.size >= this.maxSlots) {
      let oldestId: string | null = null;
      let oldestTouchedAt = Infinity;
      for (const [slotId, slot] of this.slots.entries()) {
        if (slot.lastTouchedAt < oldestTouchedAt) {
          oldestTouchedAt = slot.lastTouchedAt;
          oldestId = slotId;
        }
      }
      if (!oldestId) break;
      const evicted = this.slots.get(oldestId);
      this.slots.delete(oldestId);
      if (evicted) {
        try {
          evicted.onEvict();
        } catch {
          // ignore eviction callback failure
        }
      }
    }

    this.slots.set(cleanId, {
      id: cleanId,
      label: meta?.label || cleanId,
      startedAt: now,
      lastTouchedAt: now,
      onEvict,
    });
    return { granted: true };
  }

  touchSlot(id: string, ts = Date.now()): void {
    const slot = this.slots.get(id);
    if (slot) {
      slot.lastTouchedAt = ts;
    }
  }

  releaseSlot(id: string): void {
    this.slots.delete(id);
  }

  getActiveCount(): number {
    return this.slots.size;
  }
}

export const videoTranscodeGuard = new VideoTranscodeGuard(DEFAULT_MAX_SLOTS);
