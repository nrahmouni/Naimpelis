/**
 * Per-route circuit breaker. Only actual upstream failures penalize a route;
 * client cancellations and local capacity limits must not poison other viewers.
 */
export class TurboRecoveryPolicy {
  private readonly failures = new Map<string, { count: number; until: number; lastFailure: number }>();

  isCooling(id: string, now = Date.now()): boolean {
    const state = this.failures.get(id);
    if (!state) return false;
    if (now - state.lastFailure >= 15 * 60_000) {
      this.failures.delete(id);
      return false;
    }
    return state.until > now;
  }

  fail(id: string, now = Date.now()): void {
    // Concurrent segment failures during the same outage count once.
    if (this.isCooling(id, now)) return;
    const count = Math.min(5, (this.failures.get(id)?.count || 0) + 1);
    const delay = Math.min(5 * 60_000, 30_000 * 2 ** (count - 1));
    this.failures.set(id, { count, until: now + delay, lastFailure: now });
  }

  recover(id: string): void {
    this.failures.delete(id);
  }

  coolingCount(now = Date.now()): number {
    let count = 0;
    for (const id of this.failures.keys()) if (this.isCooling(id, now)) count++;
    return count;
  }
}

export function shouldPenalizeTurboFailure(error: unknown, clientClosed: boolean): boolean {
  if (clientClosed) return false;
  const message = error instanceof Error ? error.message : '';
  return !['Closed', 'Gateway capacity', 'Gateway cooling', 'Unsupported range', 'Unsupported manifest request'].includes(message);
}
