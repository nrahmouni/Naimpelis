import { describe, expect, it } from 'vitest';
import { TurboRecoveryPolicy, shouldPenalizeTurboFailure } from '../server/services/turboRecoveryPolicy';
import { hasCompleteTurboMediaTimeline } from '../server/services/turboStreamRouting.ts';
import { summarizeStartupTimes } from '../src/utils/uxQualityMetrics';
import { BoundedWarmupQueue } from '../server/services/boundedWarmupQueue';

// Previously turboRecoveryPolicy.test.ts
describe('turboRecoveryPolicy', () => {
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
});

// Previously turboMediaTimeline.test.ts
describe('turboMediaTimeline', () => {
  describe('Turbo media timeline qualification', () => {
    it('accepts a complete live playlist', () => {
      expect(hasCompleteTurboMediaTimeline('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:5.5,\nsegment1.ts\n#EXTINF:6,\nsegment2.ts\n')).toBe(true);
    });
    it('accepts a complete fragmented MP4 playlist with an init map', () => {
      expect(hasCompleteTurboMediaTimeline('#EXTM3U\r\n#EXT-X-MAP:URI="init.mp4"\r\n#EXTINF:4.000,\r\nseg.m4s\r\n#EXT-X-ENDLIST')).toBe(true);
    });
    it.each([
      '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=200000\nchild.m3u8',
      '#EXTM3U\n#EXTINF:6,\n',
      '#EXTM3U\n#EXTINF:6,\na.ts\nb.ts',
      '#EXTM3U\n#EXTINF:6,\n#EXTINF:5,\na.ts',
      '#EXTM3U\n#EXTINF:0,\na.ts',
      '#EXTM3U\n#EXTINF:bad,\na.ts',
      '#EXTM3U\n#EXT-X-PART:DURATION=0.5,URI="part.m4s"',
      '<html>error</html>',
    ])('rejects invalid or unsupported timeline %s', (body) => {
      expect(hasCompleteTurboMediaTimeline(body)).toBe(false);
    });
  });
});

// Previously turbostream.test.ts
describe('turbostream', () => {
  describe('TurboStream startup measurements',()=>{
   it('computes nearest rank percentiles without invalid samples',()=>{
    expect(summarizeStartupTimes([3000,1000,2000,NaN,-1,61000])).toEqual({count:3,p50Ms:2000,p95Ms:3000});
    expect(summarizeStartupTimes([])).toEqual({count:0,p50Ms:null,p95Ms:null});
   });
  });
  describe('TurboStream speculative work budget',()=>{
   it('bounds active and pending work, discards excess work and stale queued jobs',async()=>{
    let now=0;
    let finish!: (n:number)=>void;
    const gate=new Promise<number>(r=>{finish=r;});
    const queue=new BoundedWarmupQueue(1,1,100,()=>now);
    const a=queue.submit(()=>gate);
    const b=queue.submit(async()=>2);
    const c=queue.submit(async()=>3);
    expect(queue.stats).toEqual({active:1,pending:1});
    expect(await c).toBeNull();
    now=101;
    finish(1);
    expect(await a).toBe(1);
    expect(await b).toBeNull();
    expect(await queue.submit(async()=>4)).toBe(4);
   });
   it('releases the slot when a task rejects',async()=>{
    const queue=new BoundedWarmupQueue(1,2);
    const failed=queue.submit(async()=>{throw new Error('test');});
    const next=queue.submit(async()=>7);
    await expect(failed).rejects.toThrow('test');
    expect(await next).toBe(7);
   });
  });
});
