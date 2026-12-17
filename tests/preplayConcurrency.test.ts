import { describe, it, expect } from 'vitest';
import { createPreplayLimiter } from '../server/services/preplayConcurrency';
describe('foreground preplay concurrency', () => {
  it('does not release a slot while the underlying probe still runs', async () => {
    const limiter = createPreplayLimiter(1);
    let finish!: (value: string) => void;
    const pending = limiter.tryRun(() => new Promise<string>(resolve => { finish = resolve; }));
    expect(limiter.active).toBe(1);
    expect(await limiter.tryRun(async () => 'second')).toBeNull();
    finish('first');
    expect(await pending).toBe('first');
    expect(await limiter.tryRun(async () => 'next')).toBe('next');
    expect(limiter.active).toBe(0);
  });
  it('releases the slot after rejection', async () => {
    const limiter = createPreplayLimiter(1);
    await expect(limiter.tryRun(async () => { throw new Error('probe'); })).rejects.toThrow('probe');
    expect(limiter.active).toBe(0);
  });
});
