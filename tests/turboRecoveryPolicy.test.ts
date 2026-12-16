import { describe, expect, it } from 'vitest';
import { TurboRecoveryPolicy, shouldPenalizeTurboFailure } from '../server/services/turboRecoveryPolicy';

describe('TurboRecoveryPolicy', () => {
  it('backs off repeated failures and isolates other routes', () => {
    const policy = new TurboRecoveryPolicy();
    policy.fail('a', 1000);
    expect(policy.isCooling('a', 30_999)).toBe(true);
    expect(policy.isCooling('a', 31_000)).toBe(false);
    expect(policy.isCooling('b', 1001)).toBe(false);
    policy.fail('a', 31_000);
    expect(policy.isCooling('a', 90_999)).toBe(true);
    expect(policy.isCooling('a', 91_000)).toBe(false);
  });

  it('does not extend cooldown during a burst of concurrent failures', () => {
    const policy = new TurboRecoveryPolicy();
    policy.fail('a', 0);
    policy.fail('a', 20_000);
    expect(policy.isCooling('a', 30_000)).toBe(false);
  });

  it('resets backoff on a successful startup', () => {
    const policy = new TurboRecoveryPolicy();
    policy.fail('a', 0);
    policy.fail('a', 30_000);
    policy.recover('a');
    expect(policy.coolingCount(30_001)).toBe(0);
    policy.fail('a', 30_002);
    expect(policy.isCooling('a', 60_002)).toBe(false);
  });

  it('caps backoff at five minutes and expires stale history', () => {
    const policy = new TurboRecoveryPolicy();
    let now = 0;
    for (const delay of [30_000, 60_000, 120_000, 240_000, 300_000, 300_000]) {
      policy.fail('a', now);
      expect(policy.isCooling('a', now + delay - 1)).toBe(true);
      expect(policy.isCooling('a', now + delay)).toBe(false);
      now += delay;
    }
    now += 900_000;
    policy.fail('a', now);
    expect(policy.isCooling('a', now + 30_000)).toBe(false);
  });

  it('does not penalize cancelled viewers or local capacity limits', () => {
    expect(shouldPenalizeTurboFailure(new Error('Gateway deadline'), true)).toBe(false);
    for (const reason of ['Closed', 'Gateway capacity', 'Gateway cooling', 'Unsupported range', 'Unsupported manifest request']) {
      expect(shouldPenalizeTurboFailure(new Error(reason), false)).toBe(false);
    }
    expect(shouldPenalizeTurboFailure(new Error('Gateway deadline'), false)).toBe(true);
  });
});
