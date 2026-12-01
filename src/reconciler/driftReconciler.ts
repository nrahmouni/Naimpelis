import {
  nowUtcMs,
  type ConvergenceCheckpoint,
  type ConvergenceTrigger,
  type PlaybackState,
} from '../core';
import { persistenceAdapter } from '../cold-path';
import { hotMemoryStore } from '../hot-path';

export const RECONCILER_TICK_INTERVAL_MS = 10_000;

export interface StateDriftReport {
  readonly isZeroDrift: boolean;
  readonly positionDeltaSec: number;
  readonly itemChanged: boolean;
  readonly favoritesChanged: boolean;
}

function sameStringList(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function computeChecksum(
  itemId: string | null,
  positionSec: number,
  favorites: readonly string[]
): string {
  const payload = `${itemId || 'idle'}|${Math.floor(positionSec)}|${favorites.join(',')}`;
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function computeStateDrift(
  playback: PlaybackState,
  favoriteChannelIds: readonly string[],
  lastCheckpoint: ConvergenceCheckpoint | null
): StateDriftReport {
  if (!lastCheckpoint) {
    const hasState = Boolean(playback.itemId) || favoriteChannelIds.length > 0;
    return {
      isZeroDrift: !hasState,
      positionDeltaSec: Math.round(playback.positionSec),
      itemChanged: Boolean(playback.itemId),
      favoritesChanged: favoriteChannelIds.length > 0,
    };
  }

  const itemChanged = (playback.itemId ?? null) !== (lastCheckpoint.playbackItemId ?? null);
  const positionDeltaSec = Math.abs(
    Math.floor(playback.positionSec) - Math.floor(lastCheckpoint.positionSec)
  );
  const favoritesChanged = !sameStringList(favoriteChannelIds, lastCheckpoint.favoriteChannelIds);
  const isZeroDrift = !itemChanged && positionDeltaSec < 2 && !favoritesChanged;

  return {
    isZeroDrift,
    positionDeltaSec,
    itemChanged,
    favoritesChanged,
  };
}

class DriftReconciler {
  private lastCheckpoint: ConvergenceCheckpoint | null = null;
  private timerId: ReturnType<typeof setInterval> | null = null;
  private inflightAbort: AbortController | null = null;
  private consecutiveFailures = 0;
  private nextAllowedTickMs = 0;
  private tickCounter = 0;

  public getLastCheckpoint(): ConvergenceCheckpoint | null {
    return this.lastCheckpoint;
  }

  public async hydrateOnBoot(): Promise<void> {
    try {
      const hydrated = await persistenceAdapter.loadHydrationSnapshot();
      if (hydrated.favoriteChannelIds.length > 0) {
        hotMemoryStore.hydrateFavorites(hydrated.favoriteChannelIds);
      }
      if (hydrated.progressEntries.length > 0) {
        hotMemoryStore.hydrateWatchProgress(hydrated.progressEntries);
      }
      if (hydrated.checkpoint) {
        this.lastCheckpoint = hydrated.checkpoint;
      }
    } catch {
      // non-fatal hydration failure
    }
  }

  public start(): void {
    if (this.timerId !== null || typeof window === 'undefined') return;
    this.timerId = setInterval(() => {
      void this.runPeriodicTick();
    }, RECONCILER_TICK_INTERVAL_MS);
  }

  public stop(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.inflightAbort) {
      this.inflightAbort.abort();
      this.inflightAbort = null;
    }
  }

  private async runPeriodicTick(): Promise<void> {
    const now = Date.now();
    if (now < this.nextAllowedTickMs) return;

    const snap = hotMemoryStore.getSnapshot();
    const drift = computeStateDrift(
      snap.playback,
      snap.favoriteChannelIds,
      this.lastCheckpoint
    );

    if (drift.isZeroDrift && snap.telemetry.length === 0) {
      return;
    }

    this.tickCounter += 1;
    if (snap.playback.active || !drift.isZeroDrift || this.tickCounter % 3 === 0) {
      await this.sealCheckpoint('periodicTick');
    }
  }

  public async sealCheckpoint(
    trigger: ConvergenceTrigger
  ): Promise<ConvergenceCheckpoint | null> {
    if (this.inflightAbort) {
      this.inflightAbort.abort();
    }
    const ctrl = new AbortController();
    this.inflightAbort = ctrl;

    try {
      const snap = hotMemoryStore.getSnapshot();
      const posSec = Math.floor(snap.playback.positionSec);
      const favs = [...snap.favoriteChannelIds];
      const itemId = snap.playback.itemId;
      const now = nowUtcMs();

      const checkpoint: ConvergenceCheckpoint = {
        checkpointId: `cp-${now}-${Math.random().toString(36).slice(2, 7)}`,
        sealedAtUtcMs: now,
        trigger,
        playbackItemId: itemId,
        positionSec: posSec,
        favoriteChannelIds: favs,
        checksum: computeChecksum(itemId, posSec, favs),
      };

      const progressEntries = Object.values(snap.progressById);
      await persistenceAdapter.saveCheckpoint(checkpoint, progressEntries);

      if (ctrl.signal.aborted) {
        return null;
      }

      this.lastCheckpoint = checkpoint;
      this.consecutiveFailures = 0;
      this.nextAllowedTickMs = 0;
      hotMemoryStore.drainTelemetry();
      return checkpoint;
    } catch {
      this.consecutiveFailures += 1;
      const backoffMs = Math.min(60_000, 1_500 * Math.pow(2, this.consecutiveFailures - 1));
      this.nextAllowedTickMs = Date.now() + backoffMs;
      return null;
    } finally {
      if (this.inflightAbort === ctrl) {
        this.inflightAbort = null;
      }
    }
  }

  public resetForTests(): void {
    this.stop();
    this.lastCheckpoint = null;
    this.consecutiveFailures = 0;
    this.nextAllowedTickMs = 0;
    this.tickCounter = 0;
    void persistenceAdapter.resetForTests();
  }
}

export const driftReconciler = new DriftReconciler();
