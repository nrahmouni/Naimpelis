import { expect, test, vi } from 'vitest';
import { collectVisualRound } from '../server/services/visualStartup';
import { movieRequest } from '../src/utils/movieRequest';
import type { CatalogMovie } from '../src/types';

test('confirmed leader releases playback while a backup is pending', async () => {
  const best = {status:'live_match'};
  expect(await collectVisualRound([Promise.resolve(best), new Promise<null>(()=>{})], 100)).toEqual([best]);
});
test('a slate still waits for backup evidence and honours the deadline', async () => {
  vi.useFakeTimers();
  try {
    const slate = Promise.resolve({status:'slate_waiting'});
    const round = collectVisualRound([slate, new Promise<null>(()=>{})], 3000);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await round).toBeNull();
    expect(await collectVisualRound([slate, Promise.resolve({status:'live_match'})], 3000)).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});
test('movie lookups distinguish remakes, language, sandbox and explicit retries', () => {
  const film = {title:'Dune', year:'2021'} as CatalogMovie;
  const normal = movieRequest(film,'ES',false).toString();
  for (const other of [movieRequest({...film,year:'1984'},'ES',false), movieRequest(film,'EN',false),
    movieRequest(film,'ES',true), movieRequest(film,'ES',false,true)]) {
    expect(other.toString()).not.toBe(normal);
  }
});
