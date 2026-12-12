export interface GoalSyncTask {
  goalKey: string;
  homeScore: string;
  awayScore: string;
  minuteLabel: string;
  scorerLabel?: string;
  detectedAtMs: number;
}

export interface GoalMomentMatch {
  task: GoalSyncTask;
  spikeTsMs: number;
  mediaTimeSec: number;
  confidence: number;
}

export interface GoalAudioSyncOptions {
  onGoalMoment: (match: GoalMomentMatch) => void;
  spikeThresholdMultiplier?: number;
  fallbackDelayMs?: number;
}

export class GoalAudioSyncController {
  private readonly onGoalMoment: (match: GoalMomentMatch) => void;
  private readonly spikeMultiplier: number;
  private readonly fallbackDelayMs: number;
  private baselineRms = 0.05;
  private pendingTasks: Array<{ task: GoalSyncTask; timer: ReturnType<typeof setTimeout> }> = [];
  private disposed = false;

  constructor(options: GoalAudioSyncOptions) {
    this.onGoalMoment = options.onGoalMoment;
    this.spikeMultiplier = options.spikeThresholdMultiplier ?? 1.85;
    this.fallbackDelayMs = options.fallbackDelayMs ?? 12_000;
  }

  public enqueueGoalTask(task: GoalSyncTask): void {
    if (this.disposed) return;
    const timer = setTimeout(() => {
      this.triggerTask(task, Date.now(), 0, 0.5);
    }, this.fallbackDelayMs);
    this.pendingTasks.push({ task, timer });
  }

  public cancelGoalTask(goalKey: string): void {
    this.pendingTasks = this.pendingTasks.filter((entry) => {
      if (entry.task.goalKey === goalKey) {
        clearTimeout(entry.timer);
        return false;
      }
      return true;
    });
  }

  public pushAudioSample(rms: number, tsMs: number, mediaTimeSec: number): void {
    if (this.disposed || !Number.isFinite(rms)) return;
    this.baselineRms = this.baselineRms * 0.92 + rms * 0.08;
    if (this.pendingTasks.length === 0) return;

    if (rms >= Math.max(0.12, this.baselineRms * this.spikeMultiplier)) {
      const next = this.pendingTasks.shift();
      if (next) {
        clearTimeout(next.timer);
        this.onGoalMoment({
          task: next.task,
          spikeTsMs: tsMs,
          mediaTimeSec,
          confidence: Math.min(1, rms / Math.max(0.05, this.baselineRms * this.spikeMultiplier)),
        });
      }
    }
  }

  private triggerTask(task: GoalSyncTask, tsMs: number, mediaTimeSec: number, confidence: number): void {
    this.pendingTasks = this.pendingTasks.filter((entry) => entry.task.goalKey !== task.goalKey);
    if (!this.disposed) {
      this.onGoalMoment({ task, spikeTsMs: tsMs, mediaTimeSec, confidence });
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const entry of this.pendingTasks) {
      clearTimeout(entry.timer);
    }
    this.pendingTasks = [];
  }
}
