/**
 * Crowd & Narrator Audio Roar Spike Detector
 * Aligns LiveScore / SSE goal notifications (real-world clock) with the user's
 * delayed IPTV/HLS video clock by detecting sustained broadcast audio energy jumps.
 */

export interface AudioEnergySample {
  rms: number;
  timestampMs: number;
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
}

export interface GoalMomentMatch {
  task: PendingGoalSyncTask;
  momentTimestampMs: number;
  detectedVia: 'audio_roar' | 'fallback_timeout';
  peakRms: number;
}

export function computeAudioBaselineStats(samples: AudioEnergySample[]): AudioBaselineStats {
  if (samples.length === 0) {
    return { mean: 0, stdDev: 0, count: 0 };
  }
  let sum = 0;
  for (const s of samples) sum += s.rms;
  const mean = sum / samples.length;

  let sqDiff = 0;
  for (const s of samples) {
    const d = s.rms - mean;
    sqDiff += d * d;
  }
  const stdDev = Math.sqrt(sqDiff / samples.length);
  return { mean, stdDev, count: samples.length };
}

export function isRoarEnergySpike(
  recentSamples: AudioEnergySample[],
  baseline: AudioBaselineStats
): { matched: boolean; peakRms: number; triggerTimestampMs: number } {
  if (baseline.count < 12 || recentSamples.length < 3 || baseline.mean < 0.004) {
    return { matched: false, peakRms: 0, triggerTimestampMs: 0 };
  }

  const threshold = Math.max(
    0.065,
    baseline.mean * 1.78,
    baseline.mean + baseline.stdDev * 2.15
  );

  // Require at least 3 of the last 5 samples (~0.75s - 1.25s) above threshold
  const window = recentSamples.slice(-5);
  let hits = 0;
  let peakRms = 0;
  let peakTs = 0;
  for (const s of window) {
    if (s.rms >= threshold) {
      hits += 1;
    }
    if (s.rms > peakRms) {
      peakRms = s.rms;
      peakTs = s.timestampMs;
    }
  }

  return {
    matched: hits >= 3,
    peakRms,
    triggerTimestampMs: peakTs || window[window.length - 1].timestampMs,
  };
}

export class GoalAudioSyncController {
  private readonly rollingBaseline: AudioEnergySample[] = [];
  private readonly recentTriggerWindow: AudioEnergySample[] = [];
  private readonly baselineWindowMs: number;
  private readonly maxWaitMs: number;
  private readonly fallbackCaptureDelayMs: number;
  private pendingTask: PendingGoalSyncTask | null = null;
  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private postRoarCaptureTimer: ReturnType<typeof setTimeout> | null = null;
  private onGoalMoment: (match: GoalMomentMatch) => void;

  constructor(opts: {
    baselineWindowMs?: number;
    maxWaitMs?: number;
    fallbackCaptureDelayMs?: number;
    onGoalMoment: (match: GoalMomentMatch) => void;
  }) {
    this.baselineWindowMs = opts.baselineWindowMs ?? 40_000;
    this.maxWaitMs = opts.maxWaitMs ?? 50_000;
    this.fallbackCaptureDelayMs = opts.fallbackCaptureDelayMs ?? 24_000;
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

  public pushAudioSample(rms: number, timestampMs = Date.now()): void {
    if (!Number.isFinite(rms) || rms < 0) return;
    const sample: AudioEnergySample = { rms, timestampMs };

    // Freeze baseline updates once a goal alert is pending so celebration noise doesn't inflate threshold
    if (!this.pendingTask) {
      this.rollingBaseline.push(sample);
      const cutoff = timestampMs - this.baselineWindowMs;
      while (this.rollingBaseline.length > 0 && this.rollingBaseline[0].timestampMs < cutoff) {
        this.rollingBaseline.shift();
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
      // Wait 9.5s after roar peak so celebration & replay angles land inside the clip!
      if (this.fallbackTimer) {
        clearTimeout(this.fallbackTimer);
        this.fallbackTimer = null;
      }
      this.postRoarCaptureTimer = setTimeout(() => {
        if (!this.pendingTask || this.pendingTask.goalKey !== task.goalKey) return;
        this.pendingTask = null;
        this.postRoarCaptureTimer = null;
        this.recentTriggerWindow.length = 0;
        this.onGoalMoment({
          task,
          momentTimestampMs,
          detectedVia: 'audio_roar',
          peakRms,
        });
      }, 9_500);
    }
  }

  public queuePendingGoal(task: PendingGoalSyncTask, isStreamAudible: boolean): void {
    this.clearTimers();
    this.recentTriggerWindow.length = 0;
    this.pendingTask = task;

    // Wait shorter when muted/silent, longer when audio roar detection is active
    const timeoutMs = isStreamAudible ? this.maxWaitMs : Math.min(20_000, this.fallbackCaptureDelayMs);
    const delayToFire = isStreamAudible ? this.fallbackCaptureDelayMs : Math.min(18_000, timeoutMs);

    this.fallbackTimer = setTimeout(() => {
      if (!this.pendingTask || this.pendingTask.goalKey !== task.goalKey) return;
      this.pendingTask = null;
      this.fallbackTimer = null;
      this.recentTriggerWindow.length = 0;
      this.onGoalMoment({
        task,
        momentTimestampMs: Date.now() - 10_000,
        detectedVia: 'fallback_timeout',
        peakRms: 0,
      });
    }, delayToFire);
  }

  public cancelPendingGoalByVar(): boolean {
    if (!this.pendingTask) return false;
    this.clearTimers();
    this.pendingTask = null;
    this.recentTriggerWindow.length = 0;
    return true;
  }

  public getPendingGoal(): PendingGoalSyncTask | null {
    return this.pendingTask;
  }

  public dispose(): void {
    this.clearTimers();
    this.pendingTask = null;
    this.rollingBaseline.length = 0;
    this.recentTriggerWindow.length = 0;
  }
}
