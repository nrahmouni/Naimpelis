import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { sleep, withRetry } from './async';

describe('async utilities', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('sleep', () => {
    it('resolves after the given milliseconds', async () => {
      const promise = sleep(1000);
      await vi.advanceTimersByTimeAsync(1000);
      await expect(promise).resolves.toBeUndefined();
    });

    it('rejects with AbortError if signal is already aborted', async () => {
      const controller = new AbortController();
      controller.abort();

      await expect(sleep(1000, controller.signal)).rejects.toMatchObject({
        name: 'AbortError',
      });
    });

    it('rejects with AbortError if aborted while waiting', async () => {
      const controller = new AbortController();
      const promise = sleep(1000, controller.signal);

      await vi.advanceTimersByTimeAsync(500);
      controller.abort();

      await expect(promise).rejects.toMatchObject({
        name: 'AbortError',
      });
    });

    it('cleans up timer on abort (no leak)', async () => {
      const controller = new AbortController();
      const promise = sleep(1000, controller.signal);

      await vi.advanceTimersByTimeAsync(100);
      controller.abort();

      await expect(promise).rejects.toMatchObject({ name: 'AbortError' });

      // Advance further - should not throw or cause issues
      await vi.advanceTimersByTimeAsync(1000);
    });

    it('returns immediately for ms <= 0', async () => {
      await expect(sleep(0)).resolves.toBeUndefined();
      await expect(sleep(-100)).resolves.toBeUndefined();
    });
  });

  describe('withRetry', () => {
    it('returns successfully on first attempt', async () => {
      const fn = vi.fn().mockResolvedValue('success');

      const result = await withRetry(fn, { attempts: 3, baseMs: 100 });

      expect(result).toBe('success');
      expect(fn).toHaveBeenCalledTimes(1);
      expect(fn).toHaveBeenCalledWith(1);
    });

    it('retries on failure and succeeds on later attempt', async () => {
      const fn = vi
        .fn()
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockRejectedValueOnce(new Error('fail 2'))
        .mockResolvedValue('success');

      const promise = withRetry(fn, { attempts: 3, baseMs: 100, jitter: false });

      // First retry delay: baseMs * 2^0 = 100ms
      await vi.advanceTimersByTimeAsync(100);
      // Second retry delay: baseMs * 2^1 = 200ms
      await vi.advanceTimersByTimeAsync(200);

      const result = await promise;

      expect(result).toBe('success');
      expect(fn).toHaveBeenCalledTimes(3);
      expect(fn).toHaveBeenNthCalledWith(1, 1);
      expect(fn).toHaveBeenNthCalledWith(2, 2);
      expect(fn).toHaveBeenNthCalledWith(3, 3);
    });

    it('uses exponential backoff with default maxDelayMs', async () => {
      const fn = vi
        .fn()
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockRejectedValueOnce(new Error('fail 2'))
        .mockResolvedValue('success');

      const promise = withRetry(fn, { attempts: 3, baseMs: 100, jitter: false });

      // First retry: 100ms
      await vi.advanceTimersByTimeAsync(100);
      // Second retry: 200ms
      await vi.advanceTimersByTimeAsync(200);

      await expect(promise).resolves.toBe('success');
    });

    it('respects maxDelayMs cap', async () => {
      const fn = vi
        .fn()
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockRejectedValueOnce(new Error('fail 2'))
        .mockRejectedValueOnce(new Error('fail 3'))
        .mockResolvedValue('success');

      const promise = withRetry(fn, {
        attempts: 4,
        baseMs: 100,
        maxDelayMs: 150,
        jitter: false,
      });

      // First retry: 100ms (baseMs * 2^0)
      await vi.advanceTimersByTimeAsync(100);
      // Second retry: 150ms (capped at maxDelayMs)
      await vi.advanceTimersByTimeAsync(150);
      // Third retry: 150ms (capped)
      await vi.advanceTimersByTimeAsync(150);

      await expect(promise).resolves.toBe('success');
    });

    it('applies jitter when enabled (default)', async () => {
      const fn = vi.fn().mockRejectedValueOnce(new Error('fail')).mockResolvedValue('ok');

      const promise = withRetry(fn, { attempts: 2, baseMs: 100, jitter: true });

      // With jitter, delay is between 50ms and 100ms
      // Advance enough to cover max possible jitter delay (100ms)
      await vi.advanceTimersByTimeAsync(100);

      await expect(promise).resolves.toBe('ok');
    });

    it('does not apply jitter when jitter: false', async () => {
      const fn = vi.fn().mockRejectedValueOnce(new Error('fail')).mockResolvedValue('ok');

      const promise = withRetry(fn, { attempts: 2, baseMs: 100, jitter: false });

      // Exact 100ms delay
      await vi.advanceTimersByTimeAsync(100);

      await expect(promise).resolves.toBe('ok');
    });

    it('calls onRetry on each retry', async () => {
      const onRetry = vi.fn();
      const fn = vi
        .fn()
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockRejectedValueOnce(new Error('fail 2'))
        .mockResolvedValue('success');

      const promise = withRetry(fn, { attempts: 3, baseMs: 10, jitter: false, onRetry });

      // First retry: 10ms
      await vi.advanceTimersByTimeAsync(10);
      // Second retry: 20ms
      await vi.advanceTimersByTimeAsync(20);

      await promise;

      expect(onRetry).toHaveBeenCalledTimes(2);
      expect(onRetry).toHaveBeenNthCalledWith(1, new Error('fail 1'), 1);
      expect(onRetry).toHaveBeenNthCalledWith(2, new Error('fail 2'), 2);
    });

    it('stops retrying when retryOn returns false', async () => {
      const fn = vi.fn().mockRejectedValue(new Error('non-retryable'));
      const retryOn = vi.fn().mockReturnValue(false);

      await expect(
        withRetry(fn, { attempts: 3, baseMs: 10, retryOn })
      ).rejects.toThrow('non-retryable');

      expect(fn).toHaveBeenCalledTimes(1);
      expect(retryOn).toHaveBeenCalledTimes(1);
    });

    it('continues retrying when retryOn returns true', async () => {
      const fn = vi
        .fn()
        .mockRejectedValueOnce(new Error('retryable'))
        .mockResolvedValue('success');
      const retryOn = vi.fn().mockReturnValue(true);

      const promise = withRetry(fn, { attempts: 3, baseMs: 10, jitter: false, retryOn });

      // First retry: 10ms
      await vi.advanceTimersByTimeAsync(10);

      const result = await promise;

      expect(result).toBe('success');
      expect(fn).toHaveBeenCalledTimes(2);
      expect(retryOn).toHaveBeenCalledTimes(1);
    });

    it('throws after all attempts exhausted', async () => {
      let attempt = 0;
      const fn = async () => {
        attempt++;
        throw new Error('always fails');
      };

      const promise = withRetry(fn, { attempts: 3, baseMs: 10, jitter: false });

      // Let the whole retry chain settle while the promise is already observed, so no
      // unhandled rejection can escape between fake-timer advances.
      const settled = promise.then(
        () => undefined,
        (e: unknown) => e
      );
      await vi.runAllTimersAsync();
      await settled;

      let caughtError: unknown;
      try {
        await promise;
      } catch (e) {
        caughtError = e;
      }

      expect(caughtError).toBeInstanceOf(Error);
      expect((caughtError as Error).message).toBe('always fails');
      expect(attempt).toBe(3);
    });

    it('respects AbortSignal before starting', async () => {
      const controller = new AbortController();
      controller.abort();
      const fn = vi.fn().mockResolvedValue('success');

      await expect(withRetry(fn, { attempts: 3, baseMs: 10, signal: controller.signal })).rejects.toMatchObject({
        name: 'AbortError',
      });

      expect(fn).not.toHaveBeenCalled();
    });

    it('respects AbortSignal during retry wait', async () => {
      const controller = new AbortController();
      const fn = vi
        .fn()
        .mockRejectedValueOnce(new Error('fail'))
        .mockResolvedValue('success');

      const promise = withRetry(fn, { attempts: 3, baseMs: 100, jitter: false, signal: controller.signal });

      await vi.advanceTimersByTimeAsync(50);
      controller.abort();

      await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    });

    it('throws if attempts <= 0', async () => {
      const fn = vi.fn().mockResolvedValue('success');

      await expect(withRetry(fn, { attempts: 0, baseMs: 10 })).rejects.toThrow(
        'attempts must be positive'
      );
      await expect(withRetry(fn, { attempts: -1, baseMs: 10 })).rejects.toThrow(
        'attempts must be positive'
      );
    });
  });
});