import {
  nowUtcMs,
  type CheckpointTrigger,
  type ConvergenceCheckpoint,
  type DriftMetric,
  type PlaybackState,
} from '../core';
import { hotMemoryStore } from '../hot-path';
import { persistenceAdapter } from '../cold-path';

export const RECONCILER_TICK_INTERVAL_MS = 10_000;
export const RECONCILER_CHECKPOINT_TICK_CADENCE = 3;
const BACKOFF_SCHEDULE_MS = [1000, 2000, 4000, 8000] as const;

export function computeStateDrift(
  hotPlayback: PlaybackState,
  hotFavorites: readonly string[],
  sealed: ConvergenceCheckpoint | null
): DriftMetric {
  if (!sealed) {
    const hasActivity = Boolean(hotPlayback.streamUrl || hotFavorites.length > 0);
    return {
      progressDeltaSec: Math.max(0, Math.round(hotPlayback.currentTimeSec)),
      favoritesDeltaCount: hotFavorites.length,
      channelChanged: Boolean(hotPlayback.itemId),
      sourceChanged: Boolean(hotPlayback.streamUrl),
      isZeroDrift: !hasActivity,
    };
  }

  const progressDeltaSec = hotPlayback.isLive
    ? 0
    : Math.abs(Math.round(hotPlayback.currentTimeSec - sealed.positionSec));
  const sealedFavSet = new Set(sealed.favoriteChannelIds);
  const hotFavSet = new Set(hotFavorites);
  let favDelta = 0;
  hotFavSet.forEach((id) => {
    if (!sealedFavSet.has(id)) favDelta += 1;
  });
  sealedFavSet.forEach((id) => {
    if (!hotFavSet.has(id)) favDelta += 1;
  });

  const channelChanged = hotPlayback.itemId !== sealed.itemId;
  const sourceChanged =
    hotPlayback.streamUrl !== sealed.streamUrl ||
    hotPlayback.activeSourceIndex !== sealed.activeSourceIndex ||
    hotPlayback.userMuted !== sealed.userMuted;

  const isZeroDrift =
    progressDeltaSec < 2 && favDelta === 0 && !channelChanged && !sourceChanged;

  return {
    progressDeltaSec,
    favoritesDeltaCount: favDelta,
    channelChanged,
    sourceChanged,
    isZeroDrift,
  };
}

class DeterministicDriftReconciler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private activeAbortController: AbortController | null = null;
  private tickCounter = 0;
  private retryCount = 0;
  private sealedKeys = new Set<string>();
  private lastSealedCheckpoint: ConvergenceCheckpoint | null =
    persistenceAdapter.getLastCheckpoint();

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.onTick();
    }, RECONCILER_TICK_INTERVAL_MS);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.activeAbortController?.abort();
    this.activeAbortController = null;
  }

  public getCurrentDrift(): DriftMetric {
    return computeStateDrift(
      hotMemoryStore.getPlaybackSnapshot(),
      hotMemoryStore.getFavoriteChannelIds(),
      this.lastSealedCheckpoint
    );
  }

  public getLastSealedCheckpoint(): ConvergenceCheckpoint | null {
    return this.lastSealedCheckpoint;
  }

  public async onTick(): Promise<ConvergenceCheckpoint | null> {
    const playback = hotMemoryStore.getPlaybackSnapshot();
    const favorites = hotMemoryStore.getFavoriteChannelIds();
    const drift = computeStateDrift(playback, favorites, this.lastSealedCheckpoint);
    this.tickCounter += 1;

    if (drift.isZeroDrift && this.tickCounter % RECONCILER_CHECKPOINT_TICK_CADENCE !== 0) {
      return null;
    }

    const shouldForceSeal = this.tickCounter % RECONCILER_CHECKPOINT_TICK_CADENCE === 0;
    if (shouldForceSeal || !drift.isZeroDrift) {
      return this.sealCheckpoint('tickN');
    }
    return null;
  }

  /**
   * Seals an idempotent Convergence Checkpoint (drift -> 0) and purges
   * intermediate telemetry/buffer logs immediately upon verified flush.
   */
  public async sealCheckpoint(trigger: CheckpointTrigger): Promise<ConvergenceCheckpoint | null> {
    const hot = hotMemoryStore.getPlaybackSnapshot();
    const favs = hotMemoryStore.getFavoriteChannelIds();
    const drift = computeStateDrift(hot, favs, this.lastSealedCheckpoint);

    if (
      trigger === 'tickN' &&
      drift.isZeroDrift &&
      hotMemoryStore.peekTelemetry().length === 0
    ) {
      return null;
    }

    const idempotencyKey = `${trigger}|${hot.itemId}|${hot.streamUrl}|${hot.activeSourceIndex}|${Math.round(
      hot.currentTimeSec
    )}|${favs.join(',')}|${hot.userMuted ? 1 : 0}`;

    if (this.sealedKeys.has(idempotencyKey) && trigger !== 'onServerFailover') {
      return this.lastSealedCheckpoint;
    }

    this.activeAbortController?.abort();
    const ctrl = new AbortController();
    this.activeAbortController = ctrl;

    const purgedCount = hotMemoryStore.peekTelemetry().length;
    const candidate: ConvergenceCheckpoint = {
      checkpointId: `chk-${nowUtcMs()}-${trigger}`,
      trigger,
      sealedUtcMs: nowUtcMs(),
      itemId: hot.itemId,
      streamUrl: hot.streamUrl,
      activeSourceIndex: hot.activeSourceIndex,
      positionSec: hot.isLive ? 0 : Math.max(0, Math.round(hot.currentTimeSec)),
      durationSec: Math.max(0, Math.round(hot.durationSec)),
      isPlaying: hot.isPlaying,
      userMuted: hot.userMuted,
      volume: hot.volume,
      favoriteChannelIds: favs,
      driftBeforeSeal: drift,
      purgedTelemetryCount: purgedCount,
    };

    try {
      await persistenceAdapter.writeCheckpoint(candidate, ctrl.signal);
      this.retryCount = 0;
      this.sealedKeys.add(idempotencyKey);
      if (this.sealedKeys.size > 200) {
        this.sealedKeys.clear();
      }
      this.lastSealedCheckpoint = candidate;
      // Purge intermediate telemetry/buffer logs immediately after sealing
      hotMemoryStore.purgeTelemetryBuffer();
      return candidate;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return null;
      }
      const delay = BACKOFF_SCHEDULE_MS[Math.min(this.retryCount, BACKOFF_SCHEDULE_MS.length - 1)];
      this.retryCount += 1;
      setTimeout(() => {
        if (!ctrl.signal.aborted) {
          void this.sealCheckpoint(trigger);
        }
      }, delay);
      return null;
    }
  }

  public resetForTests(): void {
    this.stop();
    this.tickCounter = 0;
    this.retryCount = 0;
    this.sealedKeys.clear();
    this.lastSealedCheckpoint = null;
  }
}

export const driftReconciler = new DeterministicDriftReconciler();
