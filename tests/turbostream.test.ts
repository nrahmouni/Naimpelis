import {describe,it,expect} from 'vitest';
import {summarizeStartupTimes} from '../src/utils/uxQualityMetrics';
import {BoundedWarmupQueue} from '../server/services/boundedWarmupQueue';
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