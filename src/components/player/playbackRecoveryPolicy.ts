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
// For temporary upstream failures give a lone manifest one fresh attempt.
export function singleSourceRetryMs(status: number | undefined, attempts: number,
  tracks: readonly StreamTrack[], backup?: string): number | null {
  if (attempts > 0 || !status || ![408,424,500,502,503,504].includes(status)) return null;
  const urls = new Set(tracks.map(track => track.sourceUrl).filter(Boolean));
  if (urls.size > 1 || (backup && !urls.has(backup))) return null;
  return 2200;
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

export interface VodBufferBudget {
  maxBufferLength: number;
  maxMaxBufferLength: number;
  maxBufferSize: number;
  backBufferLength: number;
}

/** Balance forward cushion vs MSE SourceBuffer quota so mobile Chrome avoids QuotaExceededError loops. */
export function computeVodBufferBudget(input: {
  isTvClient: boolean;
  isMobileClient: boolean;
}): VodBufferBudget {
  if (input.isTvClient) {
    return {
      maxBufferLength: 45,
      maxMaxBufferLength: 90,
      maxBufferSize: 64 * 1000 * 1000,
      backBufferLength: 30,
    };
  }
  if (input.isMobileClient) {
    return {
      maxBufferLength: 60,
      maxMaxBufferLength: 120,
      maxBufferSize: 75 * 1000 * 1000,
      backBufferLength: 15,
    };
  }
  return {
    maxBufferLength: 120,
    maxMaxBufferLength: 240,
    maxBufferSize: 150 * 1000 * 1000,
    backBufferLength: 45,
  };
}

/**
 * Resolve effective HLS.js maxBufferLength / maxMaxBufferLength without letting
 * Chrome's 10 Mbps navigator.connection.downlink cap (netMaxBufferLength=36) or
 * the low-latency TV live branch clamp VOD forward buffering.
 */
export function computeEffectiveHlsBufferLimits(input: {
  isLive: boolean;
  liveDvrEnabled: boolean;
  useLowLatency: boolean;
  isTvClient: boolean;
  saveData: boolean;
  netMaxBufferLength: number;
  netMaxMaxBufferLength: number;
  vodBudget: VodBufferBudget;
}): { maxBufferLength: number; maxMaxBufferLength: number } {
  if (!input.isLive) {
    const maxBufferLength = input.saveData
      ? Math.min(input.vodBudget.maxBufferLength, 30)
      : input.vodBudget.maxBufferLength;
    const rawMaxMax = input.saveData
      ? Math.min(input.vodBudget.maxMaxBufferLength, 60)
      : input.vodBudget.maxMaxBufferLength;
    return {
      maxBufferLength,
      maxMaxBufferLength: Math.max(maxBufferLength, rawMaxMax),
    };
  }
  const maxBufferLength = input.liveDvrEnabled
    ? Math.max(30, input.netMaxBufferLength)
    : !input.useLowLatency
    ? Math.max(input.isTvClient ? 35 : 100, input.netMaxBufferLength)
    : input.isTvClient
    ? Math.min(input.netMaxBufferLength, 10)
    : Math.min(input.vodBudget.maxBufferLength, Math.max(30, input.netMaxBufferLength));
  const maxMaxBufferLength = !input.useLowLatency && !input.liveDvrEnabled
    ? Math.max(maxBufferLength, input.isTvClient ? 60 : 120)
    : input.isTvClient
    ? Math.min(input.netMaxMaxBufferLength, 18)
    : Math.max(maxBufferLength, input.vodBudget.maxMaxBufferLength);
  return { maxBufferLength, maxMaxBufferLength };
}

/**
 * Release the initial VOD pre-buffer hold once a healthy multi-segment cushion is ready,
 * near the end of the stream, or once the bounded post-first-fragment wait expires.
 */
export function shouldReleaseVodInitialPrebuffer(input: {
  bufferedAheadSec: number;
  currentPosSec: number;
  durationSec: number;
  elapsedSinceFirstFragMs: number;
  targetBufferSec?: number;
  maxWaitAfterFirstFragMs?: number;
}): boolean {
  const targetSec = input.targetBufferSec ?? 8.0;
  const maxWaitMs = input.maxWaitAfterFirstFragMs ?? 3_500;
  const ahead = Number.isFinite(input.bufferedAheadSec) ? Math.max(0, input.bufferedAheadSec) : 0;
  if (ahead >= targetSec) return true;
  if (
    Number.isFinite(input.durationSec) &&
    input.durationSec > 0 &&
    Number.isFinite(input.currentPosSec) &&
    input.currentPosSec + ahead >= input.durationSec - 1.5
  ) {
    return true;
  }
  if (
    ahead >= 0.5 &&
    Number.isFinite(input.elapsedSinceFirstFragMs) &&
    input.elapsedSinceFirstFragMs >= maxWaitMs
  ) {
    return true;
  }
  return false;
}

/**
 * Release the post-seek VOD buffer hold (HLS.js #5887 pattern) once enough buffer has
 * accumulated ahead of the seek target to prevent immediate post-seek micro-stutters,
 * or once the bounded post-first-fragment wait expires.
 */
export function shouldReleaseVodSeekPrebuffer(input: {
  bufferedAheadSec: number;
  currentPosSec: number;
  durationSec: number;
  elapsedSinceFirstSeekFragMs: number;
  targetBufferSec?: number;
  maxWaitAfterFirstFragMs?: number;
}): boolean {
  const targetSec = input.targetBufferSec ?? 5.5;
  const maxWaitMs = input.maxWaitAfterFirstFragMs ?? 2_800;
  const ahead = Number.isFinite(input.bufferedAheadSec) ? Math.max(0, input.bufferedAheadSec) : 0;
  if (ahead >= targetSec) return true;
  if (
    Number.isFinite(input.durationSec) &&
    input.durationSec > 0 &&
    Number.isFinite(input.currentPosSec) &&
    input.currentPosSec + ahead >= input.durationSec - 1.5
  ) {
    return true;
  }
  if (
    ahead >= 0.8 &&
    Number.isFinite(input.elapsedSinceFirstSeekFragMs) &&
    input.elapsedSinceFirstSeekFragMs >= maxWaitMs
  ) {
    return true;
  }
  return false;
}

/** Trim back-buffer first and step forward buffer down smoothly instead of clamping straight to 8s. */
export function computeQuotaStepDownConfig(input: {
  currentMaxBufferLength: number;
  currentBackBufferLength: number;
}): { maxBufferLength: number; backBufferLength: number } {
  const curBack = Number.isFinite(input.currentBackBufferLength) ? input.currentBackBufferLength : 15;
  const curMax = Number.isFinite(input.currentMaxBufferLength) ? input.currentMaxBufferLength : 45;
  const nextBack = curBack > 4 ? Math.max(4, Math.floor(curBack / 2)) : 2;
  const nextMax =
    curMax > 24
      ? Math.max(20, Math.floor(curMax * 0.6))
      : curMax > 14
      ? 12
      : Math.max(10, Math.floor(curMax));
  return { maxBufferLength: nextMax, backBufferLength: nextBack };
}

/**
 * Preserve the last valid VOD position when bouncing off a remuxed stream whose fragmented
 * MP4 pipe lacks total duration metadata (e.g. 00:01 / 00:05) or a failed track stuck at < 3s.
 */
export function pickVodTrackSwitchResumeSec(input: {
  currentTime: number;
  duration?: number;
  lastValidVodTimeSec: number;
  isRemuxOrIncomplete?: boolean;
}): number {
  const cur = Number.isFinite(input.currentTime) && input.currentTime > 0 ? input.currentTime : 0;
  const lastValid =
    Number.isFinite(input.lastValidVodTimeSec) && input.lastValidVodTimeSec > 0
      ? input.lastValidVodTimeSec
      : 0;
  const dur =
    typeof input.duration === 'number' && Number.isFinite(input.duration) && input.duration > 0
      ? input.duration
      : 0;
  const hasSuspiciousDuration = Boolean(input.isRemuxOrIncomplete) || (dur > 0 && dur < 30 && lastValid > 5);
  if ((cur < 3 || hasSuspiciousDuration) && lastValid > 3 && cur < lastValid) {
    return lastValid;
  }
  return cur;
}

/**
 * Avoid aborting hls.js's initial startPosition download with an early DOM seek
 * before metadata/fragments arrive. Native/direct playback still seeks immediately.
 */
export function shouldForceVodDomSeek(input: {
  currentTime: number;
  resumeSec: number;
  hlsOwnsStartPosition: boolean;
  didShowInitialResumeToast: boolean;
  hasBufferedOrFrag: boolean;
}): boolean {
  const resumeSec = Number.isFinite(input.resumeSec) ? input.resumeSec : 0;
  if (resumeSec <= 3) return false;
  const curSec = Number.isFinite(input.currentTime) ? input.currentTime : 0;
  if (input.hlsOwnsStartPosition && !input.didShowInitialResumeToast) {
    if (!input.hasBufferedOrFrag) return false;
    return Math.abs(curSec - resumeSec) > 4;
  }
  return input.didShowInitialResumeToast
    ? Math.abs(curSec - resumeSec) > 2
    : curSec < resumeSec - 2;
}

/**
 * Detect a VOD stream stuck on its resumed keyframe (e.g. currentTime=105, videoWidth=1920,
 * readyState=2, bufferedAhead=0) where startup checks keyed solely on currentTime<=0.1 stay blind.
 */
export function isVodStartupOrResumeFrozen(input: {
  isLive: boolean;
  paused: boolean;
  seeking: boolean;
  ended: boolean;
  readyState: number;
  videoWidth: number;
  currentTime: number;
  bufferedAheadSec: number;
  clockAdvanced: boolean;
}): boolean {
  if (input.isLive || input.paused || input.seeking || input.ended) return false;
  if (input.readyState < 2 || input.videoWidth === 0) return true;
  if (!input.clockAdvanced && input.readyState <= 2 && input.bufferedAheadSec < 0.2) {
    return true;
  }
  return false;
}

/** Confirm real media readiness before reporting a track as actively playing in UI badges. */
export function isPlaybackActivelyAdvancing(input: {
  isPlaying: boolean;
  isBuffering: boolean;
  hasError: boolean;
  readyState: number;
  videoWidth: number;
}): boolean {
  return (
    input.isPlaying &&
    !input.isBuffering &&
    !input.hasError &&
    input.readyState >= 3 &&
    input.videoWidth > 0
  );
}

/**
 * Keep the active track marked as verified once it has already presented decoded frames in
 * the current playback session, so a transient mid-stream rebuffer never reverts its badge
 * back to "Not recently checked".
 */
export function isTrackSessionVerified(input: {
  isPlaying: boolean;
  isBuffering: boolean;
  hasError: boolean;
  hasActiveVideoFrames: boolean;
  hasPresentedFramesInSession: boolean;
}): boolean {
  if (input.hasError || !input.isPlaying) return false;
  if (input.hasActiveVideoFrames && !input.isBuffering) return true;
  return input.hasPresentedFramesInSession;
}
