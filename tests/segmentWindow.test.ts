import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { SegmentCollector, SegmentWindow } from '../server/services/providers/segmentWindow';

it('never caches just the tail after exceeding capacity or an incomplete response', () => {
  const sink = new SegmentCollector(5);
  sink.append(Buffer.from('abc'));
  expect(sink.finish(4)).toBeNull();
  sink.append(Buffer.from('de'));
  expect(sink.finish(5)?.toString()).toBe('abcde');
  sink.append(Buffer.from('f'));
  sink.append(Buffer.from('g'));
  expect(sink.finish(null)).toBeNull();
});

it('serializes cold misses by token without blocking unrelated streams', async () => {
  const window = new SegmentWindow();
  let requests = 0;
  let cache = '';
  const serve = async () => {
    if (!cache) { requests++; await Promise.resolve(); cache = 'ready'; }
    return cache;
  };
  const batch = Array.from({length: 50}, () => window.run('a', serve));
  expect(await window.run('b', async () => 'other')).toBe('other');
  expect((await Promise.all(batch)).every(v => v === 'ready')).toBe(true);
  expect(requests).toBe(1);
});

it('releases failed owners and keeps timed-out followers from unlocking the leader', async () => {
  vi.useFakeTimers();
  try {
    const window = new SegmentWindow();
    let finish!: () => void;
    const owner = window.run('a', () => new Promise<void>(resolve => { finish = resolve; }));
    const follower = window.run('a', async () => 'fallback', 50);
    await vi.advanceTimersByTimeAsync(51);
    expect(await follower).toBe('fallback');
    const load = vi.fn(async () => 'ok');
    const next = window.run('a', load);
    expect(load).not.toHaveBeenCalled();
    finish();
    await owner;
    expect(await next).toBe('ok');
    await expect(window.run('a', async () => { throw Error('offline'); })).rejects.toThrow();
    expect(await window.run('a', load)).toBe('ok');
  } finally { vi.useRealTimers(); }
});

it('TV bounds buffered retries and leaves permanent errors to failover', () => {
  const js = readFileSync('public/tv/tv-player-core.js', 'utf8');
  const canResume = runInNewContext(js.slice(js.indexOf('function tvCanResumeBuffered'), js.indexOf('function tvBufferedAhead')) + 'tvCanResumeBuffered');
  expect(canResume(424, 16000)).toBe(true);
  expect(canResume(503, 1000)).toBe(false);
  expect(canResume(403, 20000)).toBe(false);
});
