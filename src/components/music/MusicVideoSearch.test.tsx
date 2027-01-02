// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { MusicVideoSearch } from './MusicVideoSearch';

const pause = vi.hoisted(() => vi.fn());
vi.mock('../../store/useMusicStore', () => ({ useMusicStore: { getState: () => ({ setIsPlaying: pause }) } }));
vi.mock('../ui/PosterImage', () => ({ PosterImage: () => null }));
vi.mock('../ui/RiffanIcons', () => ({ RiffanSubBrandLockup: () => null }));
it('routes video and queue actions independently', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  const video = {id:'yt-a', videoId:'a', title:'Demo', channel:'Test', thumbnail:'', duration:'1:00'};
  const fetcher = vi.fn(async () => Response.json({ videos:[video] }));
  vi.stubGlobal('fetch', fetcher);
  const el = document.createElement('div');
  const root = createRoot(el);
  const play = vi.fn(), queue = vi.fn();
  try {
    await act(async () => root.render(<MusicVideoSearch lang="es" query="a & b" onPlayVideo={play} onAddToQueue={queue} onSelectTopic={vi.fn()} />));
    await act(async () => { await vi.advanceTimersByTimeAsync(350); });
    expect(fetcher).toHaveBeenCalledWith('/api/catalog/youtube?q=a%20%26%20b', expect.anything());
    el.querySelector<HTMLButtonElement>('article button[aria-label]')!.click();
    expect(queue).toHaveBeenCalledWith(expect.objectContaining({kind:'youtube', youtubeId:'a'}));
    expect(pause).not.toHaveBeenCalled();
    el.querySelector<HTMLButtonElement>('article button')!.click();
    expect(pause).toHaveBeenCalledWith(false);
    expect(play).toHaveBeenCalledWith(video);
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
