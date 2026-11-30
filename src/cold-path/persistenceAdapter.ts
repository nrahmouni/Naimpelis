import type { ConvergenceCheckpoint } from '../core';

export interface ColdPersistenceSnapshot {
  readonly lastCheckpoint: ConvergenceCheckpoint | null;
  readonly userMuted: boolean;
  readonly volume: number;
  readonly favoriteChannelIds: readonly string[];
  readonly updatedUtcMs: number;
}

const CHECKPOINT_STORAGE_KEY = 'riffantv_convergence_checkpoint_v6';
const PLAYER_MUTED_KEY = 'riffantv_player_muted_v1';
const PLAYER_VOLUME_KEY = 'riffantv_player_volume_v1';

class ColdPersistenceAdapter {
  private lastSealed: ConvergenceCheckpoint | null = null;
  private flushEndpoint = '/api/metrics/qoe';
  private remoteSyncEnabled = false;

  constructor() {
    this.lastSealed = this.readStoredCheckpoint();
  }

  public configure(opts: { flushEndpoint?: string; remoteSyncEnabled?: boolean }): void {
    if (opts.flushEndpoint) this.flushEndpoint = opts.flushEndpoint;
    if (typeof opts.remoteSyncEnabled === 'boolean') {
      this.remoteSyncEnabled = opts.remoteSyncEnabled;
    }
  }

  public getLastCheckpoint(): ConvergenceCheckpoint | null {
    return this.lastSealed;
  }

  public readAudioPreferences(): { userMuted: boolean; volume: number } {
    try {
      const muted = localStorage.getItem(PLAYER_MUTED_KEY) === 'true';
      const rawVol = Number(localStorage.getItem(PLAYER_VOLUME_KEY));
      const volume = Number.isFinite(rawVol) ? Math.min(1, Math.max(0, rawVol)) : 1;
      return { userMuted: muted, volume };
    } catch {
      return { userMuted: false, volume: 1 };
    }
  }

  public saveUserAudioPreferences(userMuted: boolean, volume: number): void {
    try {
      localStorage.setItem(PLAYER_MUTED_KEY, String(userMuted));
      localStorage.setItem(PLAYER_VOLUME_KEY, String(Math.min(1, Math.max(0, volume))));
    } catch {
      // ignore storage unavailability
    }
  }

  public async writeCheckpoint(
    checkpoint: ConvergenceCheckpoint,
    signal: AbortSignal
  ): Promise<void> {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    // Persist durable audio preference & latest verified snapshot locally
    this.saveUserAudioPreferences(checkpoint.userMuted, checkpoint.volume);
    try {
      localStorage.setItem(CHECKPOINT_STORAGE_KEY, JSON.stringify(checkpoint));
    } catch {
      // ignore quota/private-mode errors
    }

    // Optional durable telemetry batch flush protected by AbortController
    if (this.remoteSyncEnabled && typeof fetch === 'function') {
      const res = await fetch(this.flushEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          platform: 'web',
          startupMs: 0,
          rebufferCount: 0,
          rebufferMs: 0,
          sourceUrl: checkpoint.streamUrl || undefined,
          requestId: checkpoint.checkpointId,
        }),
      });
      if (!res.ok) {
        throw new Error(`Cold checkpoint HTTP ${res.status}`);
      }
    }

    this.lastSealed = checkpoint;
  }

  public resetForTests(): void {
    this.lastSealed = null;
    this.remoteSyncEnabled = false;
  }

  private readStoredCheckpoint(): ConvergenceCheckpoint | null {
    try {
      const raw = localStorage.getItem(CHECKPOINT_STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as ConvergenceCheckpoint;
    } catch {
      return null;
    }
  }
}

export const persistenceAdapter = new ColdPersistenceAdapter();
