/**
 * Pure Transparent Auto-Failover & Predictive Zapping Engine.
 * Evaluates stream stalls, ranks verified backup signals, and computes adjacent
 * channels for zero-black-frame pre-buffering.
 */

export interface FailoverTrackCandidate {
  id: string;
  label: string;
  lang?: string;
  quality?: string;
  healthy?: boolean;
  latencyMs?: number;
  isHd?: boolean;
}

export interface FailoverDecision {
  shouldFailover: boolean;
  nextTrackIndex: number;
  nextTrackId: string | null;
  reason: 'stall_timeout' | 'http_error' | 'no_healthy_backup' | 'within_tolerance';
}

export interface AdjacentZapChannel {
  id: string;
  dial?: number;
}

export const DEFAULT_STALL_FAILOVER_MS = 3500;

function scoreBackupTrack(track: FailoverTrackCandidate): number {
  let score = 0;
  if (track.healthy !== false) score += 400;
  if (track.isHd || /\b(1080|4k|uhd|fhd|hd)\b/i.test(track.quality ?? '')) score += 160;
  if (/^(es|spa|castellano)/i.test(track.lang ?? '')) score += 90;
  if (typeof track.latencyMs === 'number' && Number.isFinite(track.latencyMs) && track.latencyMs > 0) {
    score += Math.max(0, 120 - Math.round(track.latencyMs / 25));
  }
  return score;
}

export function selectBestFailoverTrack(
  tracks: ReadonlyArray<FailoverTrackCandidate>,
  currentIndex: number,
  failedTrackIds: ReadonlySet<string>
): { index: number; track: FailoverTrackCandidate } | null {
  let best: { index: number; track: FailoverTrackCandidate; score: number } | null = null;

  for (let i = 0; i < tracks.length; i += 1) {
    if (i === currentIndex) continue;
    const candidate = tracks[i];
    if (!candidate || failedTrackIds.has(candidate.id)) continue;
    const score = scoreBackupTrack(candidate);
    if (!best || score > best.score) {
      best = { index: i, track: candidate, score };
    }
  }

  return best ? { index: best.index, track: best.track } : null;
}

export function evaluatePlaybackFailover(params: {
  tracks: ReadonlyArray<FailoverTrackCandidate>;
  currentIndex: number;
  failedTrackIds: ReadonlySet<string>;
  stallDurationMs: number;
  fatalHttpError?: boolean;
  stallThresholdMs?: number;
}): FailoverDecision {
  const threshold = params.stallThresholdMs ?? DEFAULT_STALL_FAILOVER_MS;
  const triggered = Boolean(params.fatalHttpError) || params.stallDurationMs >= threshold;

  if (!triggered) {
    return {
      shouldFailover: false,
      nextTrackIndex: params.currentIndex,
      nextTrackId: null,
      reason: 'within_tolerance',
    };
  }

  const backup = selectBestFailoverTrack(
    params.tracks,
    params.currentIndex,
    params.failedTrackIds
  );
  if (!backup) {
    return {
      shouldFailover: false,
      nextTrackIndex: params.currentIndex,
      nextTrackId: null,
      reason: 'no_healthy_backup',
    };
  }

  return {
    shouldFailover: true,
    nextTrackIndex: backup.index,
    nextTrackId: backup.track.id,
    reason: params.fatalHttpError ? 'http_error' : 'stall_timeout',
  };
}

/**
 * Returns up to 3 channel IDs to pre-buffer for sub-second zapping:
 * immediate next channel, immediate previous channel, and DIAL 54 if present.
 */
export function computePredictiveZapTargets(
  channels: ReadonlyArray<AdjacentZapChannel>,
  activeChannelId: string
): string[] {
  if (channels.length <= 1) return [];
  const idx = channels.findIndex((c) => c.id === activeChannelId);
  const targets: string[] = [];
  const pushUnique = (id?: string) => {
    if (!id || id === activeChannelId || targets.includes(id)) return;
    targets.push(id);
  };

  if (idx >= 0) {
    pushUnique(channels[(idx + 1) % channels.length]?.id);
    pushUnique(channels[(idx - 1 + channels.length) % channels.length]?.id);
  }
  const dial54 = channels.find((c) => c.id === 'mplus-laliga' || c.dial === 54);
  if (dial54) pushUnique(dial54.id);

  return targets.slice(0, 3);
}
