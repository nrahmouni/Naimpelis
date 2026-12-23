import type { StreamTrack } from '../../types';

export type FeedHealth = 'available' | 'degraded' | 'unavailable' | 'unchecked';
export function getFeedHealth(track?: StreamTrack, now = Date.now()): FeedHealth {
  const health = track?.health;
  if (!health) return 'unchecked';
  const checkedAt = health.checkedAt ?? health.lastCheckedAt;
  // Old checks are not evidence of present availability.
  if (!Number.isFinite(checkedAt) || now - checkedAt! > 5 * 60_000 || checkedAt! > now + 60_000) return 'unchecked';
  if (health.status === 'up' || health.status === 'healthy') return 'available';
  if (health.status === 'degraded') return 'degraded';
  if (health.status === 'down') return 'unavailable';
  return 'unchecked';
}

/** Merge only newer observations of the exact source, preserving playback identity and index. */
export function mergeFeedHealth(
  track: StreamTrack,
  observation: StreamTrack['health'] | null | undefined,
  now = Date.now()
): StreamTrack {
  const checkedAt = observation?.checkedAt ?? observation?.lastCheckedAt;
  if (!observation || typeof checkedAt !== 'number' || !Number.isFinite(checkedAt) ||
      checkedAt > now + 60_000 || !['up', 'healthy', 'degraded', 'down', 'unknown'].includes(observation.status)) return track;
  const previousAt = track.health?.checkedAt ?? track.health?.lastCheckedAt;
  if (typeof previousAt === 'number' && Number.isFinite(previousAt) &&
      previousAt <= now + 60_000 && previousAt > checkedAt) return track;
  // Do not carry old status/error details over to a new observation.
  return { ...track, health: { ...observation, checkedAt } };
}

/** Count real, recent status observations, including failed checks. */
export function summarizeFeedHealth(tracks: readonly StreamTrack[], now = Date.now()) {
  const counts: Record<FeedHealth, number> = { available: 0, degraded: 0, unavailable: 0, unchecked: 0 };
  for (const track of tracks) counts[getFeedHealth(track, now)] += 1;
  return { ...counts, checked: tracks.length - counts.unchecked, total: tracks.length };
}

export function chooseRecoveryTrack(tracks: readonly StreamTrack[], currentIndex: number, now = Date.now()): number | null {
  const current = tracks[currentIndex];
  const priority: Record<FeedHealth, number> = { available: 0, degraded: 1, unchecked: 2, unavailable: 3 };
  const native = (track: StreamTrack) => ['direct_hls', 'direct_mp4', 'tdt_hls'].includes(track.resolverType);
  const candidates = tracks.map((track, index) => ({ track, index, health: getFeedHealth(track, now) }))
    .filter(({track,index,health}) => index !== currentIndex && track.sourceUrl && track.sourceUrl !== current?.sourceUrl &&
      health !== 'unavailable' && track.health?.failureReason !== 'promo_trap_1001');
  candidates.sort((a,b) => priority[a.health]-priority[b.health] ||
    Number(b.track.lang === current?.lang)-Number(a.track.lang === current?.lang) ||
    Number(native(b.track))-Number(native(a.track)) || a.index-b.index);
  return candidates[0]?.index ?? null;
}

export function computeBufferedAheadSeconds(
  buffered: Pick<TimeRanges, 'length' | 'start' | 'end'> | null | undefined,
  currentTime: number,
  toleranceSec = 0.25
): number {
  if (!buffered || !Number.isFinite(currentTime)) return 0;
  let maxEnd = currentTime;
  for (let i = 0; i < buffered.length; i++) {
    const start = buffered.start(i);
    const end = buffered.end(i);
    if (start <= currentTime + toleranceSec && end > maxEnd) {
      maxEnd = end;
    }
  }
  return Math.max(0, maxEnd - currentTime);
}

export function findSmallBufferGap(ranges: TimeRanges, currentTime: number, maxGap = 3.5): number | null {
  if (!Number.isFinite(currentTime)) return null;
  // Never jump over playable media just because another range starts nearby.
  for (let i = 0; i < ranges.length; i++) {
    if (ranges.start(i) <= currentTime && ranges.end(i) - currentTime > 0.1) return null;
  }
  for (let i = 0; i < ranges.length; i++) {
    const start = ranges.start(i);
    const end = ranges.end(i);
    if (start > currentTime && start - currentTime <= maxGap && end > currentTime + 0.2 && end - start >= 0.35) {
      return Math.min(end - 0.05, Math.max(start + 0.06, currentTime + 0.08));
    }
  }
  return null;
}

export function hasActualLiveStall(previousTime: number, currentTime: number, elapsedMs: number): boolean {
  return Number.isFinite(previousTime) && Number.isFinite(currentTime) &&
    elapsedMs >= 2000 && Math.abs(currentTime - previousTime) < 0.08;
}

// A missing channel or a rejected token needs a new source, not a retry loop.
// For temporary upstream failures allow a second delayed attempt on lone live feeds.
export function singleSourceRetryMs(status: number | undefined, attempts: number,
  tracks: readonly StreamTrack[], backup?: string, live = false): number | null {
  if (attempts >= (live ? 2 : 1) || !status || ![408,424,500,502,503,504].includes(status)) return null;
  const urls = new Set(tracks.map(track => track.sourceUrl).filter(Boolean));
  if (urls.size > 1 || (backup && !urls.has(backup))) return null;
  return attempts === 0 ? 2200 : 5000;
}

/** HLS owns nonfatal retries. Give a running session one loader restart per incident. */
export function playlistRecoveryAction(input: {
  details: string; status?: number; started: boolean; fatal: boolean;
  buffered: number; pausedOrSeeking: boolean; sinceRetryMs: number;
}): 'keep' | 'resume' | 'normal' {
  if (!input.started || !/^(levelParsingError|levelEmptyError|levelLoadError|levelLoadTimeOut|manifestLoadTimeOut|manifestLoadError|manifestParsingError)$/i.test(input.details)) return 'normal';
  if (!input.fatal) return input.pausedOrSeeking || input.buffered > 0 ? 'keep' : 'normal';
  if (input.buffered < 0.5 || input.sinceRetryMs < 15000) return 'normal';
  const status = input.status || 0;
  if (status >= 400 && status < 500 && ![408, 424, 429].includes(status)) return 'normal';
  return 'resume';
}

export function shouldEscalateDirectVodToTranscode(input: {
  isProviderDirectUrl: boolean;
  isRemuxStream: boolean;
  transcodeRetryAttempted: boolean;
  failureKind: string;
  videoWidth: number;
  mediaErrorCode?: number;
}): boolean {
  if (!input.isProviderDirectUrl || !input.isRemuxStream || input.transcodeRetryAttempted) {
    return false;
  }
  if (
    input.failureKind === 'signed_url_expired' ||
    input.failureKind === 'range_unsupported' ||
    input.failureKind === 'cors_blocked'
  ) {
    return false;
  }
  return input.videoWidth <= 0 || input.mediaErrorCode === 3;
}

