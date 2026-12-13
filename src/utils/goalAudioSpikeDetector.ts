/**
 * Crowd & Narrator Audio Roar Spike Detector
 * Aligns LiveScore / SSE goal notifications (real-world clock) with the user's
 * delayed IPTV/HLS video clock by detecting sustained broadcast audio energy jumps.
 */

export interface AudioEnergySample {
  rms: number;
  timestampMs: number;
  mediaTimeSec?: number;
}

export interface AudioBaselineStats {
  mean: number;
  stdDev: number;
  count: number;
}

export interface PendingGoalSyncTask {
  goalKey: string;
  minuteLabel: string;
  scorerLabel?: string;
  homeScore: string;
  awayScore: string;
  notifiedAtMs: number;
  isStreamAudible?: boolean;
}

export interface GoalMomentMatch {
  task: PendingGoalSyncTask;
  momentTimestampMs: number;
  momentMediaTimeSec?: number;
  detectedVia: 'audio_roar' | 'retrospective_roar' | 'fallback_timeout';
  peakRms: number;
}

interface RecentRoarPeak {
  timestampMs: number;
  mediaTimeSec?: number;
  peakRms: number;
}

export function computeAudioBaselineStats(samples: AudioEnergySample[]): AudioBaselineStats {
  if (samples.length === 0) {
    return { mean: 0, stdDev: 0, count: 0 };
  }
  const sorted = samples.map((s) => s.rms).sort((a, b) => a - b);
  // Use quietest 70% of baseline samples so brief ambient spikes do not inflate threshold
  const keepCount = Math.max(1, Math.ceil(sorted.length * 0.7));
  let sum = 0;
  for (let i = 0; i < keepCount; i += 1) sum += sorted[i];
  const mean = sum / keepCount;

  let sqDiff = 0;
  for (let i = 0; i < keepCount; i += 1) {
    const d = sorted[i] - mean;
    sqDiff += d * d;
  }
  const stdDev = Math.sqrt(sqDiff / keepCount);
  return { mean, stdDev, count: samples.length };
}

export function isRoarEnergySpike(
  recentSamples: AudioEnergySample[],
  baseline: AudioBaselineStats
): { matched: boolean; peakRms: number; triggerTimestampMs: number; triggerMediaTimeSec?: number } {
  if (baseline.count < 12 || recentSamples.length < 3 || baseline.mean < 0.004) {
    return { matched: false, peakRms: 0, triggerTimestampMs: 0 };
  }

  const threshold = Math.max(
    0.055,
    baseline.mean * 1.72,
    baseline.mean + baseline.stdDev * 2.1
  );

  // Require at least 3 of the last 5 samples (~0.75s - 1.25s) above threshold
  const window = recentSamples.slice(-5);
  let hits = 0;
  let peakRms = 0;
  let peakTs = 0;
  let peakMediaSec: number | undefined;
  for (const s of window) {
    if (s.rms >= threshold) {
      hits += 1;
    }
    if (s.rms > peakRms) {
      peakRms = s.rms;
      peakTs = s.timestampMs;
      peakMediaSec = s.mediaTimeSec;
    }
  }

  return {
    matched: hits >= 3,
    peakRms,
    triggerTimestampMs: peakTs || window[window.length - 1].timestampMs,
    triggerMediaTimeSec: peakMediaSec ?? window[window.length - 1].mediaTimeSec,
  };
}

export class GoalAudioSyncController {
  private readonly rollingBaseline: AudioEnergySample[] = [];
  private readonly recentTriggerWindow: AudioEnergySample[] = [];
  private readonly recentRoarPeaks: RecentRoarPeak[] = [];
  private readonly pendingQueue: PendingGoalSyncTask[] = [];
  private readonly baselineWindowMs: number;
  private readonly maxWaitMs: number;
  private readonly fallbackCaptureDelayMs: number;
  private readonly postRoarDelayMs: number;
  private pendingTask: PendingGoalSyncTask | null = null;
  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private postRoarCaptureTimer: ReturnType<typeof setTimeout> | null = null;
  private lastKnownMediaTimeSec: number | undefined;
  private lastMediaSampleAtMs = 0;
  private onGoalMoment: (match: GoalMomentMatch) => void;

  constructor(opts: {
    baselineWindowMs?: number;
    maxWaitMs?: number;
    fallbackCaptureDelayMs?: number;
    postRoarDelayMs?: number;
    onGoalMoment: (match: GoalMomentMatch) => void;
  }) {
    this.baselineWindowMs = opts.baselineWindowMs ?? 55_000;
    this.maxWaitMs = opts.maxWaitMs ?? 155_000;
    this.fallbackCaptureDelayMs = opts.fallbackCaptureDelayMs ?? 115_000;
    this.postRoarDelayMs = opts.postRoarDelayMs ?? 10_000;
    this.onGoalMoment = opts.onGoalMoment;
  }

  private clearTimers(): void {
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.postRoarCaptureTimer) {
      clearTimeout(this.postRoarCaptureTimer);
      this.postRoarCaptureTimer = null;
    }
  }

  private hasActiveAudioSignal(nowMs: number): boolean {
    if (this.rollingBaseline.length < 8) return false;
    const latest = this.rollingBaseline[this.rollingBaseline.length - 1];
    if (nowMs - latest.timestampMs > 5_000) return false;
    const stats = computeAudioBaselineStats(this.rollingBaseline.slice(-24));
    return stats.mean >= 0.004;
  }

  private advanceQueue(): void {
    if (this.pendingTask || this.pendingQueue.length === 0) return;
    const nextTask = this.pendingQueue.shift()!;
    this.activateTask(nextTask);
  }

  private finalizeMatch(match: GoalMomentMatch): void {
    this.clearTimers();
    this.pendingTask = null;
    this.recentTriggerWindow.length = 0;
    // Consume any stored peaks up through this matched goal moment so subsequent queued goals don't reuse it
    while (
      this.recentRoarPeaks.length > 0 &&
      this.recentRoarPeaks[0].timestampMs <= match.momentTimestampMs
    ) {
      this.recentRoarPeaks.shift();
    }
    this.onGoalMoment(match);
    this.advanceQueue();
  }

  private activateTask(task: PendingGoalSyncTask): void {
    this.clearTimers();
    this.recentTriggerWindow.length = 0;
    this.pendingTask = task;

    const nowMs = Date.now();
    // Check 20s retrospective roar history in case stream was ahead/in-sync with scoreboard
    const retroCutoff = task.notifiedAtMs - 20_000;
    let retroIdx = -1;
    for (let i = this.recentRoarPeaks.length - 1; i >= 0; i -= 1) {
      if (this.recentRoarPeaks[i].timestampMs >= retroCutoff) {
        retroIdx = i;
        break;
      }
    }
    const retroPeak = retroIdx >= 0 ? this.recentRoarPeaks[retroIdx] : undefined;

    if (retroPeak) {
      this.recentRoarPeaks.splice(0, retroIdx + 1);
      const elapsedSincePeak = nowMs - retroPeak.timestampMs;
      const waitMoreMs = Math.max(0, this.postRoarDelayMs - elapsedSincePeak);
      this.postRoarCaptureTimer = setTimeout(() => {
        if (!this.pendingTask || this.pendingTask.goalKey !== task.goalKey) return;
        this.finalizeMatch({
          task,
          momentTimestampMs: retroPeak.timestampMs,
          momentMediaTimeSec: retroPeak.mediaTimeSec,
          detectedVia: 'retrospective_roar',
          peakRms: retroPeak.peakRms,
        });
      }, waitMoreMs);
      return;
    }

    const audioAlive = Boolean(task.isStreamAudible) && this.hasActiveAudioSignal(nowMs);
    const delayToFire = audioAlive
      ? Math.min(this.maxWaitMs, this.fallbackCaptureDelayMs)
      : Math.min(12_000, this.fallbackCaptureDelayMs);

    this.fallbackTimer = setTimeout(() => {
      if (!this.pendingTask || this.pendingTask.goalKey !== task.goalKey) return;
      const fireAtMs = Date.now();
      const approxMediaSec =
        this.lastKnownMediaTimeSec !== undefined && fireAtMs - this.lastMediaSampleAtMs < 8_000
          ? Math.max(0, this.lastKnownMediaTimeSec - 10)
          : undefined;
      this.finalizeMatch({
        task,
        momentTimestampMs: fireAtMs - 10_000,
        momentMediaTimeSec: approxMediaSec,
        detectedVia: 'fallback_timeout',
        peakRms: 0,
      });
    }, delayToFire);
  }

  public pushAudioSample(rms: number, timestampMs = Date.now(), mediaTimeSec?: number): void {
    if (!Number.isFinite(rms) || rms < 0) return;
    const validMedia =
      typeof mediaTimeSec === 'number' && Number.isFinite(mediaTimeSec) && mediaTimeSec >= 0
        ? mediaTimeSec
        : undefined;
    if (validMedia !== undefined) {
      this.lastKnownMediaTimeSec = validMedia;
      this.lastMediaSampleAtMs = timestampMs;
    }

    const sample: AudioEnergySample = { rms, timestampMs, mediaTimeSec: validMedia };

    if (!this.pendingTask) {
      // Track pre-alert roar spikes in case the live score feed lags slightly behind broadcast
      this.recentTriggerWindow.push(sample);
      if (this.recentTriggerWindow.length > 8) this.recentTriggerWindow.shift();

      const baselinePool =
        this.rollingBaseline.length >= 12
          ? this.rollingBaseline.slice(0, Math.max(12, this.rollingBaseline.length - 4))
          : this.rollingBaseline;
      const baseline = computeAudioBaselineStats(baselinePool);
      const preCheck = isRoarEnergySpike(this.recentTriggerWindow, baseline);
      if (preCheck.matched) {
        const lastPeak = this.recentRoarPeaks[this.recentRoarPeaks.length - 1];
        if (!lastPeak || preCheck.triggerTimestampMs - lastPeak.timestampMs > 6_000) {
          this.recentRoarPeaks.push({
            timestampMs: preCheck.triggerTimestampMs,
            mediaTimeSec: preCheck.triggerMediaTimeSec,
            peakRms: preCheck.peakRms,
          });
        }
      } else {
        this.rollingBaseline.push(sample);
        const cutoff = timestampMs - this.baselineWindowMs;
        while (this.rollingBaseline.length > 0 && this.rollingBaseline[0].timestampMs < cutoff) {
          this.rollingBaseline.shift();
        }
      }
      const retroExpiry = timestampMs - 22_000;
      while (this.recentRoarPeaks.length > 0 && this.recentRoarPeaks[0].timestampMs < retroExpiry) {
        this.recentRoarPeaks.shift();
      }
      return;
    }

    this.recentTriggerWindow.push(sample);
    if (this.recentTriggerWindow.length > 8) {
      this.recentTriggerWindow.shift();
    }

    if (this.postRoarCaptureTimer) return;

    const baseline = computeAudioBaselineStats(this.rollingBaseline);
    const check = isRoarEnergySpike(this.recentTriggerWindow, baseline);
    if (check.matched) {
      const task = this.pendingTask;
      const peakRms = check.peakRms;
      const momentTimestampMs = check.triggerTimestampMs;
      const momentMediaTimeSec = check.triggerMediaTimeSec;

      if (this.fallbackTimer) {
        clearTimeout(this.fallbackTimer);
        this.fallbackTimer = null;
      }
      this.postRoarCaptureTimer = setTimeout(() => {
        if (!this.pendingTask || this.pendingTask.goalKey !== task.goalKey) return;
        this.finalizeMatch({
          task,
          momentTimestampMs,
          momentMediaTimeSec,
          detectedVia: 'audio_roar',
          peakRms,
        });
      }, this.postRoarDelayMs);
    }
  }

  public queuePendingGoal(task: PendingGoalSyncTask, isStreamAudible: boolean): void {
    const enriched: PendingGoalSyncTask = { ...task, isStreamAudible };
    if (this.pendingTask?.goalKey === task.goalKey) {
      this.pendingTask = { ...this.pendingTask, ...enriched };
      return;
    }
    const existingIdx = this.pendingQueue.findIndex((q) => q.goalKey === task.goalKey);
    if (existingIdx >= 0) {
      this.pendingQueue[existingIdx] = { ...this.pendingQueue[existingIdx], ...enriched };
      return;
    }

    if (this.pendingTask) {
      this.pendingQueue.push(enriched);
      return;
    }
    this.activateTask(enriched);
  }

  public updatePendingGoalMetadata(
    goalKey: string,
    patch: Partial<Pick<PendingGoalSyncTask, 'minuteLabel' | 'scorerLabel'>>
  ): void {
    if (this.pendingTask?.goalKey === goalKey) {
      this.pendingTask = { ...this.pendingTask, ...patch };
    }
    for (let i = 0; i < this.pendingQueue.length; i += 1) {
      if (this.pendingQueue[i].goalKey === goalKey) {
        this.pendingQueue[i] = { ...this.pendingQueue[i], ...patch };
      }
    }
  }

  public cancelPendingGoalByVar(): boolean {
    if (!this.pendingTask && this.pendingQueue.length === 0) return false;
    if (this.pendingQueue.length > 0) {
      this.pendingQueue.pop();
      return true;
    }
    this.clearTimers();
    this.pendingTask = null;
    this.recentTriggerWindow.length = 0;
    return true;
  }

  public cancelPendingGoal(): boolean {
    if (!this.pendingTask && this.pendingQueue.length === 0) return false;
    this.clearTimers();
    this.pendingTask = null;
    this.pendingQueue.length = 0;
    this.recentTriggerWindow.length = 0;
    return true;
  }

  public triggerImmediateCapture(): boolean {
    const task = this.pendingTask;
    if (!task) return false;
    const fireAtMs = Date.now();
    const approxMediaSec =
      this.lastKnownMediaTimeSec !== undefined && fireAtMs - this.lastMediaSampleAtMs < 8_000
        ? Math.max(0, this.lastKnownMediaTimeSec - 8)
        : undefined;
    this.finalizeMatch({
      task,
      momentTimestampMs: fireAtMs - 8_000,
      momentMediaTimeSec: approxMediaSec,
      detectedVia: 'fallback_timeout',
      peakRms: 0,
    });
    return true;
  }

  public getPendingGoal(): PendingGoalSyncTask | null {
    return this.pendingTask;
  }

  public getLatestSignificantRoarPeak(lookbackMs = 55_000): {
    timestampMs: number;
    mediaTimeSec?: number;
    peakRms: number;
  } | null {
    const cutoff = Date.now() - lookbackMs;
    for (let i = this.recentRoarPeaks.length - 1; i >= 0; i -= 1) {
      if (this.recentRoarPeaks[i].timestampMs >= cutoff) {
        return { ...this.recentRoarPeaks[i] };
      }
    }
    return null;
  }

  public dispose(): void {
    this.clearTimers();
    this.pendingTask = null;
    this.pendingQueue.length = 0;
    this.rollingBaseline.length = 0;
    this.recentTriggerWindow.length = 0;
    this.recentRoarPeaks.length = 0;
  }
}
