export interface EpgSlotAlignment {
  readonly progressPct: number;
  readonly remainingMin: number;
  readonly isCurrent: boolean;
}

export interface MatchClockState {
  readonly phase: 'pre' | 'live' | 'fulltime';
  readonly minutesUntilKickoff: number;
  readonly elapsedSinceKickoffMin: number;
}

let clockSkewMs = 0;
let lastCalibratedAtMs = 0;

/**
 * Calibrates local client clock against server UTC timestamp using round-trip half-latency.
 */
export function calibrateClock(
  serverUtcMs: number,
  clientSendMs: number,
  clientReceiveMs: number
): number {
  if (!Number.isFinite(serverUtcMs) || serverUtcMs <= 0) {
    return clockSkewMs;
  }
  const rtt = Math.max(0, clientReceiveMs - clientSendMs);
  const estimatedServerAtReceive = serverUtcMs + Math.round(rtt / 2);
  clockSkewMs = Math.round(estimatedServerAtReceive - clientReceiveMs);
  lastCalibratedAtMs = clientReceiveMs;
  return clockSkewMs;
}

export function getClockSkewMs(): number {
  return clockSkewMs;
}

export function getLastCalibratedUtcMs(): number {
  return lastCalibratedAtMs > 0 ? lastCalibratedAtMs + clockSkewMs : 0;
}

export function resetMasterClock(): void {
  clockSkewMs = 0;
  lastCalibratedAtMs = 0;
}

export function nowUtcMs(localNowMs: number = Date.now()): number {
  return Math.round(localNowMs + clockSkewMs);
}

/**
 * Computes effective end-to-end live stream latency in milliseconds.
 */
export function computeStreamLatencyMs(
  edgeProgramUtcMs: number,
  referenceNowUtcMs: number = nowUtcMs()
): number {
  if (!Number.isFinite(edgeProgramUtcMs) || edgeProgramUtcMs <= 0) return 0;
  return Math.max(0, Math.round(referenceNowUtcMs - edgeProgramUtcMs));
}

/**
 * Aligns an EPG program interval against synchronized master UTC time.
 */
export function alignEpgSlot(
  startUtcMs: number,
  stopUtcMs: number,
  referenceNowUtcMs: number = nowUtcMs()
): EpgSlotAlignment {
  if (
    !Number.isFinite(startUtcMs) ||
    !Number.isFinite(stopUtcMs) ||
    stopUtcMs <= startUtcMs
  ) {
    return { progressPct: 0, remainingMin: 0, isCurrent: false };
  }
  const isCurrent = referenceNowUtcMs >= startUtcMs && referenceNowUtcMs < stopUtcMs;
  if (referenceNowUtcMs < startUtcMs) {
    const remainingMin = Math.max(0, Math.ceil((stopUtcMs - startUtcMs) / 60_000));
    return { progressPct: 0, remainingMin, isCurrent: false };
  }
  if (referenceNowUtcMs >= stopUtcMs) {
    return { progressPct: 100, remainingMin: 0, isCurrent: false };
  }
  const elapsed = referenceNowUtcMs - startUtcMs;
  const duration = stopUtcMs - startUtcMs;
  const progressPct = Math.min(100, Math.max(0, Math.round((elapsed / duration) * 100)));
  const remainingMin = Math.max(0, Math.ceil((stopUtcMs - referenceNowUtcMs) / 60_000));
  return { progressPct, remainingMin, isCurrent };
}

/**
 * Computes synchronized match timer status aligned to master UTC clock.
 */
export function computeMatchClock(
  kickoffUtcMs: number,
  statusState: 'live' | 'upcoming' | 'finished',
  referenceNowUtcMs: number = nowUtcMs()
): MatchClockState {
  if (statusState === 'finished') {
    return { phase: 'fulltime', minutesUntilKickoff: 0, elapsedSinceKickoffMin: 90 };
  }
  if (statusState === 'upcoming' && kickoffUtcMs > referenceNowUtcMs) {
    return {
      phase: 'pre',
      minutesUntilKickoff: Math.max(1, Math.ceil((kickoffUtcMs - referenceNowUtcMs) / 60_000)),
      elapsedSinceKickoffMin: 0,
    };
  }
  const elapsedMin = Math.max(0, Math.floor((referenceNowUtcMs - kickoffUtcMs) / 60_000));
  return {
    phase: 'live',
    minutesUntilKickoff: 0,
    elapsedSinceKickoffMin: elapsedMin,
  };
}
