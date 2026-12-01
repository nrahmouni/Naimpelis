let clockOffsetMs = 0;

export function calibrateClock(
  serverUtcMs: number,
  clientSentMs: number,
  clientRecvMs: number
): number {
  const rttMs = Math.max(0, clientRecvMs - clientSentMs);
  const clientMidpointMs = clientSentMs + Math.round(rttMs / 2);
  clockOffsetMs = serverUtcMs - clientMidpointMs;
  return clockOffsetMs;
}

export function nowUtcMs(localNowMs: number = Date.now()): number {
  return localNowMs + clockOffsetMs;
}

export function resetMasterClock(): void {
  clockOffsetMs = 0;
}

export function alignEpgSlot(
  startMs: number,
  stopMs: number,
  nowMs: number = nowUtcMs()
): { progressPct: number; isCurrent: boolean; remainingSec: number } {
  if (!Number.isFinite(startMs) || !Number.isFinite(stopMs) || stopMs <= startMs) {
    return { progressPct: 0, isCurrent: false, remainingSec: 0 };
  }
  const durationMs = stopMs - startMs;
  const elapsedMs = nowMs - startMs;
  const isCurrent = nowMs >= startMs && nowMs < stopMs;
  const pct = Math.max(0, Math.min(100, Math.round((elapsedMs / durationMs) * 100)));
  const remainingSec = Math.max(0, Math.round((stopMs - nowMs) / 1000));
  return { progressPct: pct, isCurrent, remainingSec };
}

export function computeMatchClock(
  kickoffUtcMs: number,
  statusState: 'live' | 'upcoming' | 'finished',
  nowMs: number = nowUtcMs()
): { elapsedSinceKickoffMin: number; isLive: boolean } {
  const diffMin = Math.max(0, Math.floor((nowMs - kickoffUtcMs) / 60_000));
  return {
    elapsedSinceKickoffMin: statusState === 'upcoming' ? 0 : diffMin,
    isLive: statusState === 'live',
  };
}
