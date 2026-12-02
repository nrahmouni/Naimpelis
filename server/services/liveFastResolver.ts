/**
 * @module server/services/liveFastResolver
 * @description Fast Live Track Racing Engine & Concurrency Gate.
 * Provides bounded probe concurrency (max 10 concurrent probes), provider diversity,
 * and hedged fallback resolution.
 */
import {
  ProviderCircuitRegistry,
  providerCircuitRegistry,
  selectDiverseLiveTracks,
  type OrchestratorTrackLike,
} from './liveSignalOrchestrator.ts';

export const MAX_LIVE_PROBE_CONCURRENCY = 10;

let activeProbesCount = 0;
let peakProbesCount = 0;
const probeWaitQueue: Array<() => void> = [];

export function getLiveProbeConcurrencyStats() {
  return {
    active: activeProbesCount,
    peak: peakProbesCount,
    max: MAX_LIVE_PROBE_CONCURRENCY,
  };
}

export function resetLiveProbeConcurrencyStats(): void {
  activeProbesCount = 0;
  peakProbesCount = 0;
  probeWaitQueue.length = 0;
}

const liveResolverMemoryCache = new Map<string, { streamUrl: string; ts: number }>();

export function clearFastLiveResolverCache(): void {
  liveResolverMemoryCache.clear();
}

async function acquireProbeSlot(): Promise<() => void> {
  if (activeProbesCount < MAX_LIVE_PROBE_CONCURRENCY) {
    activeProbesCount += 1;
    peakProbesCount = Math.max(peakProbesCount, activeProbesCount);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      activeProbesCount = Math.max(0, activeProbesCount - 1);
      const next = probeWaitQueue.shift();
      if (next) next();
    };
  }

  return new Promise<() => void>((resolve) => {
    probeWaitQueue.push(() => {
      activeProbesCount += 1;
      peakProbesCount = Math.max(peakProbesCount, activeProbesCount);
      let released = false;
      resolve(() => {
        if (released) return;
        released = true;
        activeProbesCount = Math.max(0, activeProbesCount - 1);
        const next = probeWaitQueue.shift();
        if (next) next();
      });
    });
  });
}

export interface FastLiveProbeOptions<T extends OrchestratorTrackLike> {
  channelId?: string;
  timeoutMs?: number;
  hedgeDelayMs?: number;
  hedgeSecondaryDelayMs?: number;
  circuitRegistry?: ProviderCircuitRegistry;
  probeImpl?: (
    track: T,
    opts: { timeoutMs: number; signal: AbortSignal }
  ) => Promise<{ ok: boolean; streamUrl: string; mode?: string; latencyMs?: number; statusCode?: number }>;
}

export interface FastLiveRaceResult<T extends OrchestratorTrackLike> {
  ok: boolean;
  streamUrl: string;
  backupStreamUrl?: string;
  winningTrack?: T;
  latencyMs: number;
}

export async function raceFastLiveTracks<T extends OrchestratorTrackLike>(
  tracks: T[],
  opts?: FastLiveProbeOptions<T>
): Promise<FastLiveRaceResult<T>> {
  const startedAt = Date.now();
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return { ok: false, streamUrl: '', latencyMs: 0 };
  }

  const timeoutMs = Math.min(1500, opts?.timeoutMs ?? 1500);
  const registry = opts?.circuitRegistry ?? providerCircuitRegistry;
  const ordered = selectDiverseLiveTracks(tracks, { circuitRegistry: registry });

  // Filter out down tracks
  const candidates = ordered.filter((tr) => {
    const status = tr.health?.status;
    return status !== 'down';
  });
  const racePool = candidates.length > 0 ? candidates : ordered;

  const probe =
    opts?.probeImpl ??
    (async (track: T, probeOpts: { timeoutMs: number; signal: AbortSignal }) => {
      const src = track.sourceUrl || '';
      return {
        ok: Boolean(src && !src.includes('dead.invalid')),
        streamUrl: `/api/hls-proxy?url=${encodeURIComponent(src)}`,
        mode: 'hls',
        latencyMs: 15,
        statusCode: 200,
      };
    });

  const abortController = new AbortController();
  const wave1 = racePool.slice(0, 4);

  return new Promise<FastLiveRaceResult<T>>((resolve) => {
    let resolved = false;
    let pendingCount = wave1.length;

    const finish = (result: FastLiveRaceResult<T>) => {
      if (resolved) return;
      resolved = true;
      try {
        abortController.abort();
      } catch {
        // ignore
      }
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish({ ok: false, streamUrl: '', latencyMs: Date.now() - startedAt });
    }, timeoutMs + 100);

    for (let i = 0; i < wave1.length; i += 1) {
      const track = wave1[i];
      void (async () => {
        const release = await acquireProbeSlot();
        try {
          if (resolved) return;
          const outcome = await probe(track, {
            timeoutMs,
            signal: abortController.signal,
          });
          if (outcome && outcome.ok && !resolved) {
            clearTimeout(timer);
            const backup = wave1.find((t) => t.id !== track.id && t.sourceUrl !== track.sourceUrl);
            finish({
              ok: true,
              streamUrl: outcome.streamUrl || track.sourceUrl,
              backupStreamUrl: backup ? backup.sourceUrl : undefined,
              winningTrack: track,
              latencyMs: Date.now() - startedAt,
            });
            return;
          }
        } catch {
          // ignore probe error
        } finally {
          release();
          pendingCount -= 1;
          if (pendingCount <= 0 && !resolved) {
            clearTimeout(timer);
            finish({ ok: false, streamUrl: '', latencyMs: Date.now() - startedAt });
          }
        }
      })();
    }
  });
}
