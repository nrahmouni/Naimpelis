// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TrailerVideo } from '../src/components/reels/TrailerVideo';
import type { YouTubePlayerEvent, YouTubePlayerInstance, YouTubeNamespace } from '../src/components/player/playerTypes';

describe('trailer playback recovery', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let originalYT: typeof window.YT;
  let events: NonNullable<ConstructorParameters<YouTubeNamespace['Player']>[1]['events']>;
  let player: YouTubePlayerInstance;
  let playerVars: Record<string, string | number> | undefined;
  const ended = vi.fn();
  const mute = vi.fn();
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    originalYT = window.YT;
    player = { playVideo: vi.fn(), pauseVideo: vi.fn(), mute: vi.fn(), unMute: vi.fn(), setVolume: vi.fn(), isMuted: () => false, destroy: vi.fn() };
    window.YT = { Player: function(_id: string, config: ConstructorParameters<YouTubeNamespace['Player']>[1]) {
      events = config.events!;
      playerVars = config.playerVars;
      return player;
    } as unknown as YouTubeNamespace['Player'] };
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    ended.mockClear();
    mute.mockClear();
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    window.YT = originalYT;
    vi.useRealTimers();
  });
  const render = (active = true, muted = false) => act(() => root.render(<TrailerVideo videoId="abcdefghijk" title="Test" lang="es" active={active} muted={muted} poster="/poster.jpg" onEnded={ended} onMuteChange={mute}/>));
  const emit = (key: 'onReady' | 'onStateChange' | 'onError', data: number) => act(() => events[key]?.({ target: player, data } as YouTubePlayerEvent));
  it('starts with audio enabled by default', () => {
    render();
    expect(playerVars?.mute).toBe(0);
    emit('onReady', 0);
    expect(player.unMute).toHaveBeenCalled();
    expect(player.setVolume).toHaveBeenCalledWith(100);
    expect(player.mute).not.toHaveBeenCalled();
  });
  it('respects an explicit muted preference', () => {
    render(true, true);
    expect(playerVars?.mute).toBe(1);
    emit('onReady', 0);
    expect(player.mute).toHaveBeenCalled();
    expect(player.unMute).not.toHaveBeenCalled();
  });
  it('keeps artwork visible until playback is confirmed', () => {
    render();
    expect(host.querySelector('.rtv-trailer-video-cover')).not.toBeNull();
    emit('onReady', 0);
    expect(player.playVideo).toHaveBeenCalled();
    expect(host.querySelector('.rtv-trailer-video-cover')).not.toBeNull();
    emit('onStateChange', 1);
    expect(host.querySelector('.rtv-trailer-video-cover')).toBeNull();
    emit('onStateChange', 0);
    expect(ended).toHaveBeenCalledOnce();
  });
  it('recovers when the embed never becomes ready', () => {
    render();
    act(() => vi.advanceTimersByTime(15001));
    expect(host.textContent).toContain('Reintentar tráiler');
    expect(host.querySelector('a[href="https://www.youtube.com/watch?v=abcdefghijk"]')).not.toBeNull();
    expect(player.destroy).toHaveBeenCalledOnce();
  });
  it('shows a real manual play action when autoplay is blocked', () => {
    render();
    emit('onReady', 0);
    act(() => vi.advanceTimersByTime(4501));
    expect(host.textContent).toContain('Reproducir tráiler');
    act(() => host.querySelector('button')!.click());
    expect(player.playVideo).toHaveBeenCalledTimes(2);
    act(() => vi.advanceTimersByTime(10001));
    expect(host.textContent).toContain('Reintentar tráiler');
  });
  it('destroys the player when the feed is suspended', () => {
    render();
    emit('onReady', 0);
    emit('onStateChange', 1);
    render(false);
    expect(player.destroy).toHaveBeenCalledOnce();
    expect(host.querySelector('.rtv-trailer-video-cover')).not.toBeNull();
  });
  it('rotates to backupVideoIds before showing an error state', () => {
    act(() =>
      root.render(
        <TrailerVideo
          videoId="abcdefghijk"
          backupVideoIds={['zzzzzzzzzzz']}
          title="Test"
          lang="es"
          active
          muted
          poster="/poster.jpg"
          onEnded={ended}
          onMuteChange={mute}
        />
      )
    );
    emit('onError', 150);
    expect(host.textContent).not.toContain('Reintentar tráiler');
    emit('onStateChange', 1);
    expect(host.querySelector('.rtv-trailer-video-cover')).toBeNull();
  });
  it('syncs mute prop changes live without remounting the player', () => {
    render(true, true);
    emit('onReady', 0);
    emit('onStateChange', 1);
    render(true, false);
    expect(player.unMute).toHaveBeenCalled();
    expect(player.setVolume).toHaveBeenCalledWith(100);
    expect(player.destroy).not.toHaveBeenCalled();
  });
});
