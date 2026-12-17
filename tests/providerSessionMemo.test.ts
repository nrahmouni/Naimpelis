import { describe, expect, it, vi } from 'vitest';
import { createProviderSessionMemo, createProviderSingleFlight } from '../server/services/providers/providerSessionMemo';

describe('provider account metadata reuse', () => {
  it('coalesces requests, expires and separates accounts', async () => {
    vi.useFakeTimers();
    try {
      const memo = createProviderSessionMemo<string>(8, 30_000);
      const load = vi.fn(async () => 'active');
      const valid = () => true;
      await Promise.all([memo.get('a',load,valid),memo.get('a',load,valid)]);
      await memo.get('a',load,valid);
      expect(load).toHaveBeenCalledTimes(1);
      await memo.get('b',load,valid);
      expect(load).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(30_001);
      await memo.get('a',load,valid);
      expect(load).toHaveBeenCalledTimes(3);
    } finally { vi.useRealTimers(); }
  });
  it('does not cache rejected or invalidated account data', async () => {
    const memo = createProviderSessionMemo<string>(8,30_000);
    const load = vi.fn(async () => 'denied');
    await memo.get('a',load,() => false);
    await memo.get('a',load,() => false);
    expect(load).toHaveBeenCalledTimes(2);
    let resolve!: (v:string)=>void;
    const pending = memo.get('b',()=>new Promise<string>(r=>{resolve=r;}),()=>true);
    await Promise.resolve();
    memo.invalidate('b');
    resolve('old');
    await pending;
    expect(await memo.get('b',async ()=>'new',()=>true)).toBe('new');
  });
  it('shares an active probe but releases it after completion or error', async () => {
    const flights = createProviderSingleFlight<number>();
    const load = vi.fn(async ()=>1);
    await Promise.all([flights.run('a',load),flights.run('a',load)]);
    expect(load).toHaveBeenCalledTimes(1);
    await expect(flights.run('a',async()=>{throw new Error('test');})).rejects.toThrow('test');
    expect(await flights.run('a',async()=>2)).toBe(2);
  });
});
