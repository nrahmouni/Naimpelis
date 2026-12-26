import type { HlsConfig } from 'hls.js';
import type { CleanVodTrack } from './types';

export function buildCleanHlsConfig(): Partial<HlsConfig> {
  return {
    enableWorker: true,
    lowLatencyMode: false,
    autoStartLoad: true,
    startPosition: -1,
    maxBufferLength: 60,
    maxMaxBufferLength: 90,
    backBufferLength: 30,
    maxBufferHole: 0.5,
    highBufferWatchdogPeriod: 2,
    nudgeOffset: 0.2,
    nudgeMaxRetry: 5,
    startFragPrefetch: true,
    testBandwidth: false,
    manifestLoadPolicy: {
      default: {
        maxTimeToFirstByteMs: 12_000,
        maxLoadTimeMs: 18_000,
        timeoutRetry: { maxNumRetry: 3, retryDelayMs: 600, maxRetryDelayMs: 4_000 },
        errorRetry: { maxNumRetry: 3, retryDelayMs: 800, maxRetryDelayMs: 5_000 },
      },
    },
    playlistLoadPolicy: {
      default: {
        maxTimeToFirstByteMs: 12_000,
        maxLoadTimeMs: 18_000,
        timeoutRetry: { maxNumRetry: 3, retryDelayMs: 600, maxRetryDelayMs: 4_000 },
        errorRetry: { maxNumRetry: 3, retryDelayMs: 800, maxRetryDelayMs: 5_000 },
      },
    },
    fragLoadPolicy: {
      default: {
        maxTimeToFirstByteMs: 20_000,
        maxLoadTimeMs: 45_000,
        timeoutRetry: { maxNumRetry: 4, retryDelayMs: 500, maxRetryDelayMs: 4_000 },
        errorRetry: { maxNumRetry: 4, retryDelayMs: 700, maxRetryDelayMs: 5_000 },
      },
    },
  };
}

export function selectNextFailoverTrackIndex(
  tracks: CleanVodTrack[],
  currentIndex: number,
  failedIndices: Set<number>
): number | null {
  const currentHost = tracks[currentIndex]?.host;
  const candidates: number[] = [];
  for (let i = 0; i < tracks.length; i++) {
    if (i === currentIndex || failedIndices.has(i)) continue;
    candidates.push(i);
  }
  if (candidates.length === 0) return null;

  const distinctHost = candidates.find((idx) => tracks[idx]?.host !== currentHost);
  return distinctHost !== undefined ? distinctHost : candidates[0];
}

export function formatTimeSec(rawSec: number): string {
  if (!Number.isFinite(rawSec) || rawSec < 0) return '0:00';
  const total = Math.floor(rawSec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function computeBufferedAheadSec(video: HTMLVideoElement): number {
  const t = video.currentTime;
  const ranges = video.buffered;
  for (let i = 0; i < ranges.length; i++) {
    const start = ranges.start(i);
    const end = ranges.end(i);
    if (t >= start - 0.15 && t <= end) {
      return Math.max(0, end - t);
    }
  }
  return 0;
}

export function shouldFailoverOnStallBurst(
  stallTimestampsMs: number[],
  nowMs: number,
  windowMs = 45_000,
  threshold = 3
): { shouldFailover: boolean; pruned: number[] } {
  const pruned = stallTimestampsMs.filter((ts) => nowMs - ts <= windowMs);
  return {
    shouldFailover: pruned.length >= threshold,
    pruned,
  };
}

export function shouldFailoverOnTimeoutBurst(
  timeoutTimestampsMs: number[],
  nowMs: number,
  windowMs = 60_000,
  threshold = 2
): { shouldFailover: boolean; pruned: number[] } {
  const pruned = timeoutTimestampsMs.filter((ts) => nowMs - ts <= windowMs);
  return {
    shouldFailover: pruned.length >= threshold,
    pruned,
  };
}
