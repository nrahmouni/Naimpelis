import { describe, it, expect, vi, afterEach } from 'vitest';
import { SingleFlight, createSingleFlight } from './singleFlight';

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('SingleFlight', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('coalescing', () => {
    it('runs the factory once for concurrent calls with the same key', async () => {
      const sf = new SingleFlight<string>();
      let resolveFn: (v: string) => void = () => {};
      const factory = vi.fn(
        () =>
          new Promise<string>((resolve) => {
            resolveFn = resolve;
          })
      );

      const p1 = sf.run('k', factory);
      const p2 = sf.run('k', factory);
      const p3 = sf.run('k', factory);

      expect(factory).toHaveBeenCalledTimes(1);
      expect(p1).toBe(p2);
      expect(p2).toBe(p3);

      resolveFn('done');
      await expect(p1).resolves.toBe('done');
      await expect(p2).resolves.toBe('done');
      await expect(p3).resolves.toBe('done');
    });

    it('does not coalesce across different keys', async () => {
      const sf = new SingleFlight<number>();
      const factoryA = vi.fn().mockResolvedValue(1);
      const factoryB = vi.fn().mockResolvedValue(2);

      const [a, b] = await Promise.all([sf.run('a', factoryA), sf.run('b', factoryB)]);

      expect(a).toBe(1);
      expect(b).toBe(2);
      expect(factoryA).toHaveBeenCalledTimes(1);
      expect(factoryB).toHaveBeenCalledTimes(1);
    });

    it('starts a fresh load after the previous flight settles', async () => {
      const sf = new SingleFlight<string>();
      const factory = vi
        .fn()
        .mockResolvedValueOnce('first')
        .mockResolvedValueOnce('second');

      await expect(sf.run('k', factory)).resolves.toBe('first');
      await expect(sf.run('k', factory)).resolves.toBe('second');

      expect(factory).toHaveBeenCalledTimes(2);
    });

    it('exposes hasInFlight only while a load is pending', async () => {
      const sf = new SingleFlight<string>();
      let resolveFn: (v: string) => void = () => {};
      const factory = () =>
        new Promise<string>((resolve) => {
          resolveFn = resolve;
        });

      const promise = sf.run('k', factory);
      expect(sf.hasInFlight('k')).toBe(true);
      expect(sf.size).toBe(1);

      resolveFn('v');
      await promise;
      await flush();
      expect(sf.hasInFlight('k')).toBe(false);
      expect(sf.size).toBe(0);
    });
  });

  describe('rejection', () => {
    it('propagates the rejection to all concurrent waiters', async () => {
      const sf = new SingleFlight<string>();
      let rejectFn: (e: Error) => void = () => {};
      const factory = vi.fn(
        () =>
          new Promise<string>((_resolve, reject) => {
            rejectFn = reject;
          })
      );

      const p1 = sf.run('k', factory);
      const p2 = sf.run('k', factory);
      rejectFn(new Error('boom'));

      await expect(p1).rejects.toThrow('boom');
      await expect(p2).rejects.toThrow('boom');
      expect(factory).toHaveBeenCalledTimes(1);
    });

    it('does not retain rejections by default (next call retries)', async () => {
      const sf = new SingleFlight<string>();
      const factory = vi
        .fn()
        .mockRejectedValueOnce(new Error('transient'))
        .mockResolvedValueOnce('recovered');

      await expect(sf.run('k', factory)).rejects.toThrow('transient');
      await expect(sf.run('k', factory)).resolves.toBe('recovered');

      expect(factory).toHaveBeenCalledTimes(2);
      expect(sf.size).toBe(0);
    });

    it('replays retained rejections when retainRejections is enabled', async () => {
      const sf = new SingleFlight<string>({ retentionMs: 1000, retainRejections: true });
      const factory = vi.fn().mockRejectedValue(new Error('persistent'));

      await expect(sf.run('k', factory)).rejects.toThrow('persistent');
      // Served from negative cache without re-running the factory.
      await expect(sf.run('k', factory)).rejects.toThrow('persistent');

      expect(factory).toHaveBeenCalledTimes(1);
      expect(sf.size).toBe(1);
    });

    it('never produces unhandledRejection when a coalesced waiter disappears', async () => {
      const onUnhandled = vi.fn();
      process.on('unhandledRejection', onUnhandled);
      try {
        const sf = new SingleFlight<string>();
        let rejectFn: (e: Error) => void = () => {};
        const factory = vi.fn(
          () =>
            new Promise<string>((_resolve, reject) => {
              rejectFn = reject;
            })
        );

        const leader = sf.run('k', factory);
        // Simulate a waiter that detaches and never awaits the rejection.
        void sf.run('k', factory).catch(() => undefined);
        const orphan = sf.run('k', factory);

        rejectFn(new Error('orphan-fail'));
        await expect(leader).rejects.toThrow('orphan-fail');
        await expect(orphan).rejects.toThrow('orphan-fail');

        await flush();
        await flush();
        expect(onUnhandled).not.toHaveBeenCalled();
      } finally {
        process.off('unhandledRejection', onUnhandled);
      }
    });
  });

  describe('cleanup', () => {
    it('clears the entry after settle without retention', async () => {
      const sf = new SingleFlight<string>();
      await sf.run('k', async () => 'v');
      expect(sf.size).toBe(0);
    });

    it('invalidate drops the entry so the next call reloads', async () => {
      const sf = new SingleFlight<string>({ retentionMs: 10_000 });
      const factory = vi
        .fn()
        .mockResolvedValueOnce('first')
        .mockResolvedValueOnce('second');

      await expect(sf.run('k', factory)).resolves.toBe('first');
      sf.invalidate('k');
      await expect(sf.run('k', factory)).resolves.toBe('second');
      expect(factory).toHaveBeenCalledTimes(2);
    });

    it('clear empties all entries', async () => {
      const sf = new SingleFlight<string>({ retentionMs: 10_000 });
      await sf.run('a', async () => '1');
      await sf.run('b', async () => '2');
      expect(sf.size).toBe(2);
      sf.clear();
      expect(sf.size).toBe(0);
    });
  });

  describe('TTL retention', () => {
    it('serves repeated calls from the retained result within TTL', async () => {
      const now = { t: 1000 };
      const sf = new SingleFlight<number>({
        retentionMs: 500,
        now: () => now.t,
      });
      const factory = vi.fn(async () => 42);

      await expect(sf.run('k', factory)).resolves.toBe(42);
      // Still fresh: no factory re-run.
      await expect(sf.run('k', factory)).resolves.toBe(42);
      expect(factory).toHaveBeenCalledTimes(1);

      // TTL expires: fresh load.
      now.t += 500;
      await expect(sf.run('k', factory)).resolves.toBe(42);
      expect(factory).toHaveBeenCalledTimes(2);
    });

    it('retention does not coalesce a new flight while the first is in flight', async () => {
      const sf = new SingleFlight<string>({ retentionMs: 1000 });
      let resolveFn: (v: string) => void = () => {};
      const factory = vi.fn(
        () =>
          new Promise<string>((resolve) => {
            resolveFn = resolve;
          })
      );

      const p1 = sf.run('k', factory);
      const p2 = sf.run('k', factory);
      expect(p1).toBe(p2);
      resolveFn('v');
      await p1;
      await flush();

      // Entry retained: a third call resolves without a new factory run.
      await expect(sf.run('k', factory)).resolves.toBe('v');
      expect(factory).toHaveBeenCalledTimes(1);
    });

    it('retentionMs <= 0 disables retention', async () => {
      const sf = new SingleFlight<string>({ retentionMs: 0 });
      const factory = vi.fn(async () => 'v');
      await sf.run('k', factory);
      await sf.run('k', factory);
      expect(factory).toHaveBeenCalledTimes(2);
    });

    it('createSingleFlight factory helper behaves like the class', async () => {
      const sf = createSingleFlight<string>({ retentionMs: 1000 });
      const factory = vi.fn(async () => 'ok');
      await expect(sf.run('k', factory)).resolves.toBe('ok');
      await expect(sf.run('k', factory)).resolves.toBe('ok');
      expect(factory).toHaveBeenCalledTimes(1);
    });
  });
});