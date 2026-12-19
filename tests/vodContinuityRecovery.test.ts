// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPlaybackContinuity } from '../src/components/player/playbackContinuity';

describe('VOD playback continuity stall recovery', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('triggers VOD loader resume at 7s, re-arms after 12s smooth playback, and escalates at 24s', async () => {
    vi.useFakeTimers();
    const video = document.createElement('video');
    Object.defineProperty(video, 'videoWidth', { value: 1920, configurable: true });
    Object.defineProperty(video, 'paused', { value: false, configurable: true });
    let time = 10;
    Object.defineProperty(video, 'currentTime', {
      get: () => time,
      set: (v: number) => {
        time = v;
      },
      configurable: true,
    });

    const actions: string[] = [];
    const continuity = createPlaybackContinuity(video, 1, false);
    continuity.onVodStop((action) => actions.push(action));

    // Initial playback advances so presented becomes true.
    await vi.advanceTimersByTimeAsync(1000);
    time = 12;
    await vi.advanceTimersByTimeAsync(1000);

    // Freeze at 12s -> should emit 'resume' around 7s of stall.
    await vi.advanceTimersByTimeAsync(7500);
    expect(actions).toEqual(['resume']);

    // Smooth playback for 13s should re-arm 'resume' for subsequent stalls.
    for (let s = 0; s < 13; s += 1) {
      time += 1;
      await vi.advanceTimersByTimeAsync(1000);
    }

    // Second freeze -> triggers 'resume' again at 7s, then 'fallback' at 24s.
    await vi.advanceTimersByTimeAsync(7500);
    expect(actions).toEqual(['resume', 'resume']);

    await vi.advanceTimersByTimeAsync(17500);
    expect(actions).toEqual(['resume', 'resume', 'fallback']);

    continuity.dispose();
  });
});
