import { describe, expect, it } from 'vitest';
import {
  ConcurrencyLimiter,
  benchmarkConcurrencyLimiter,
  withConcurrencyLimit,
} from './channelBenchmarkHttp.ts';

describe('ConcurrencyLimiter (benchmark probe cap)', () => {
  it('never lets more than `limit` tasks run at once', async () => {
    const limiter = new ConcurrencyLimiter(2);
    let active = 0;
    let peak = 0;

    const task = () =>
      limiter.run(async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 15));
        active -= 1;
        return active;
      });

    await Promise.all(Array.from({ length: 10 }, task));
    expect(peak).toBeLessThanOrEqual(2);
    expect(limiter.running).toBe(0);
    expect(limiter.pending).toBe(0);
  });

  it('releases slots even when the task throws', async () => {
    const limiter = new ConcurrencyLimiter(1);
    await expect(
      limiter.run(async () => {
        throw new Error('probe failed');
      })
    ).rejects.toThrow('probe failed');
    expect(limiter.running).toBe(0);

    // Limiter is still usable afterwards.
    const value = await limiter.run(async () => 'ok');
    expect(value).toBe('ok');
  });

  it('runs FIFO: earlier waiters acquire before later ones', async () => {
    const limiter = new ConcurrencyLimiter(1);
    const order: number[] = [];

    const make = (id: number) =>
      limiter.run(async () => {
        order.push(id);
        await new Promise((r) => setTimeout(r, 5));
      });

    const first = make(1);
    await new Promise((r) => setTimeout(r, 1)); // let task 1 occupy the slot
    const rest = Promise.all([make(2), make(3), make(4)]);
    await Promise.all([first, rest]);
    expect(order).toEqual([1, 2, 3, 4]);
  });

  it('falls back to default concurrency on invalid limits', async () => {
    const limiter = new ConcurrencyLimiter(0);
    await expect(limiter.run(async () => 'x')).resolves.toBe('x');
  });

  it('shared withConcurrencyLimit helper resolves and counts down', async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => withConcurrencyLimit(async () => i * 2))
    );
    expect(results).toEqual([0, 2, 4, 6, 8, 10]);
    expect(benchmarkConcurrencyLimiter.running).toBe(0);
  });
});