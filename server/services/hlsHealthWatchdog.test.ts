import { describe, expect, it } from 'vitest';
import { HlsHealthWatchdog, nextRetryDelay } from './hlsHealthWatchdog.ts';

describe('nextRetryDelay (HLS watchdog backoff)', () => {
  it('returns null for invalid / zero / negative attempt counters', () => {
    expect(nextRetryDelay(0)).toBeNull();
    expect(nextRetryDelay(-3)).toBeNull();
    expect(nextRetryDelay(Number.NaN)).toBeNull();
  });

  it('returns null beyond maxAttempts (give up)', () => {
    expect(nextRetryDelay(8)).not.toBeNull();
    expect(nextRetryDelay(9)).toBeNull();
    expect(nextRetryDelay(12, 1000, 60000, 3)).toBeNull();
  });

  it('grows exponentially with jitter within +-20% of the base curve', () => {
    for (let attempt = 1; attempt <= 8; attempt += 1) {
      const base = 1000 * 2 ** (attempt - 1);
      for (let i = 0; i < 50; i += 1) {
        const delay = nextRetryDelay(attempt, 1000, 60000);
        expect(delay).not.toBeNull();
        const capped = Math.min(base, 60000);
        expect(delay!).toBeGreaterThanOrEqual(Math.floor(capped * 0.8) - 1);
        expect(delay!).toBeLessThanOrEqual(Math.ceil(capped * 1.2) + 1);
      }
    }
  });

  it('clamps to maxMs even at high attempt counts', () => {
    for (let i = 0; i < 30; i += 1) {
      const delay = nextRetryDelay(8, 1000, 5000)!;
      expect(delay).toBeLessThanOrEqual(6000); // maxMs * 1.2 hard ceiling
    }
  });

  it('applies custom base/max parameters', () => {
    const delay = nextRetryDelay(1, 500, 900)!;
    expect(delay).toBeGreaterThanOrEqual(400);
    expect(delay).toBeLessThanOrEqual(600);
  });
});

describe('HlsHealthWatchdog', () => {
  it('tracks sessions, counts failures and reports null for unknown urls', () => {
    const watchdog = new HlsHealthWatchdog();
    const url = 'https://cdn.example/live/chan1/index.m3u8';
    expect(watchdog.getSession(url)).toBeNull();

    watchdog.track(url);
    watchdog.recordFailure(url);
    watchdog.recordFailure(url);
    watchdog.markReconnectAttempt(url);

    const session = watchdog.getSession(url)!;
    expect(session.failureCount).toBe(2);
    expect(session.lastReconnectAt).toBeGreaterThan(0);

    watchdog.resetFailures(url);
    expect(watchdog.getSession(url)!.failureCount).toBe(0);

    watchdog.untrack(url);
    expect(watchdog.getSession(url)).toBeNull();
    watchdog.reset();
  });

  it('fires onStalled once activity goes stale (real timer-free sweep)', async () => {
    const reports: string[] = [];
    const watchdog = new HlsHealthWatchdog({
      stallThresholdMs: 10,
      onStalled: (r) => reports.push(r.url),
    });
    const url = 'https://cdn.example/live/stale.m3u8';
    watchdog.track(url);
    await new Promise((r) => setTimeout(r, 30));
    watchdog.sweep();
    expect(reports).toContain(url);

    // Touched session is no longer reported.
    reports.length = 0;
    watchdog.touch(url);
    watchdog.sweep();
    expect(reports).toHaveLength(0);
    watchdog.reset();
  });

  it('evicts least-recently-active sessions beyond the cap', async () => {
    const watchdog = new HlsHealthWatchdog({ maxTrackedSessions: 2 });
    watchdog.track('a');
    await new Promise((r) => setTimeout(r, 5)); // ensure distinct timestamps
    watchdog.track('b');
    await new Promise((r) => setTimeout(r, 5));
    watchdog.track('a'); // touch 'a' -> 'b' becomes the LRU candidate
    watchdog.track('c'); // evicts 'b'
    expect(watchdog.trackedCount).toBe(2);
    expect(watchdog.getSession('b')).toBeNull();
    expect(watchdog.getSession('a')).not.toBeNull();
    expect(watchdog.getSession('c')).not.toBeNull();
    watchdog.reset();
  });

  it('never throws on garbage input and stop() clears timers', () => {
    const watchdog = new HlsHealthWatchdog();
    expect(() => watchdog.track('')).not.toThrow();
    expect(() => watchdog.track(null as unknown as string)).not.toThrow();
    expect(() => watchdog.touch(undefined as unknown as string)).not.toThrow();
    expect(() => watchdog.recordFailure('  ')).not.toThrow();
    expect(() => watchdog.markReconnectAttempt('')).not.toThrow();
    expect(() => watchdog.sweep()).not.toThrow();

    watchdog.start(50);
    watchdog.start(50); // restart is idempotent (no double timer)
    expect(() => watchdog.stop()).not.toThrow();
    expect(() => watchdog.stop()).not.toThrow(); // idempotent
    watchdog.reset();
  });

  it('survives an onStalled callback that throws', async () => {
    const watchdog = new HlsHealthWatchdog({
      stallThresholdMs: 5,
      onStalled: () => {
        throw new Error('caller bug');
      },
    });
    watchdog.track('https://x.example/y.m3u8');
    await new Promise((r) => setTimeout(r, 20));
    expect(() => watchdog.sweep()).not.toThrow();
    watchdog.reset();
  });
});