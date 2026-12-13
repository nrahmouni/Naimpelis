// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCanonicalRoute, parseAppRoute } from '../src/shared/dedicatedRoutes';
import { RbtvWorldView } from '../src/components/rbtv/RbtvWorldView';
import { ClipboxDrawer } from '../src/components/AppClipboxNav';

vi.mock('../src/utils/haptics', () => ({ triggerHaptic: vi.fn() }));

describe('RBTV+ personalized section', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    window.localStorage.clear();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/rbtv/inventory')) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              actualCounts: {
                hosts: 47,
                categories: 5,
                coreAppHosts: 1,
                totalEndpoints: 10,
              },
              categoryCounts: {
                api_core: 1,
                media_delivery: 0,
                discovery_nodes: 0,
                app_config: 0,
                tracking: 0,
              },
              hosts: [
                {
                  host: 'apis-live.ta2mnt200stayr2.cfd',
                  category: 'api_core',
                  categoryTitle: 'Core',
                  urls: ['https://apis-live.ta2mnt200stayr2.cfd'],
                  role: 'Core live node',
                  isCoreAppDomain: true,
                },
              ],
              architectureNodes: [],
              pathsByHost: [],
              mediaFormats: [],
            }),
          } as Response;
        }
        return {
          ok: true,
          json: async () => ({
            success: true,
            coreStatuses: [],
            liveMatches: [
              {
                id: 'm-rm',
                title: 'Real Madrid vs Osasuna',
                competition: 'LaLiga EA Sports',
                time: "65'",
                isLive: true,
                channels: [
                  {
                    id: 'rm-rbtv-1',
                    label: 'RBTV+ · DSports',
                    lang: 'ES',
                    quality: '1080p',
                    sourceUrl: 'https://streamxhd1.com/live1.php?stream=dsports',
                    resolverType: 'sports_channel',
                  },
                ],
              },
            ],
            sports247Channels: [],
            curatedChannels: [
              {
                id: 'rbtv-dazn',
                name: 'DAZN LaLiga FHD',
                shortMark: 'DAZN',
                network: 'RBTV+ Deportes',
                category: 'rbtv_sports',
                dial: 55,
                channels: [
                  {
                    id: 'ch-1',
                    label: 'HD Directo',
                    lang: 'ES',
                    quality: '1080p',
                    sourceUrl: '/api/providers/live/vod-4k/397519.m3u8',
                    resolverType: 'tdt_hls',
                  },
                  {
                    id: 'ch-2',
                    label: 'Backup Server 2',
                    lang: 'ES',
                    quality: '720p',
                    sourceUrl: 'https://streamxhd1.com/live1.php?stream=daznlaliga',
                    resolverType: 'sports_channel',
                  },
                ],
              },
            ],
          }),
        } as Response;
      })
    );
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    vi.unstubAllGlobals();
  });

  it('parses and builds /deportes/rbtv and /rbtv-live routes cleanly', () => {
    expect(parseAppRoute('/deportes/rbtv', '')).toEqual({
      kind: 'world',
      world: 'futbol',
      futbolTab: 'rbtv',
      roomId: undefined,
    });
    expect(parseAppRoute('/rbtv-live', '')).toEqual({
      kind: 'world',
      world: 'futbol',
      futbolTab: 'rbtv',
      roomId: undefined,
    });
    expect(
      buildCanonicalRoute({ kind: 'world', world: 'futbol', futbolTab: 'rbtv' })
    ).toBe('/deportes/rbtv');
  });

  it('renders personalized hero spotlight, team customization drawer, and launches matches & channel mirrors', async () => {
    const onPlaySportsMatch = vi.fn();
    const onPlayTdtChannel = vi.fn();

    await act(async () => {
      root.render(
        <RbtvWorldView
          lang="es"
          onPlaySportsMatch={onPlaySportsMatch}
          onPlayTdtChannel={onPlayTdtChannel}
        />
      );
    });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(host.textContent).toContain('Real Madrid vs Osasuna');
    expect(host.textContent).toContain('DAZN LaLiga FHD');

    const personalizeBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Personalizar')
    );
    expect(personalizeBtn).toBeTruthy();

    await act(async () => {
      personalizeBtn!.click();
    });

    expect(host.textContent).toContain('Tus equipos y ligas prioritarias');

    const watchHeroBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Ver en directo')
    );
    expect(watchHeroBtn).toBeTruthy();
    await act(async () => {
      watchHeroBtn!.click();
    });
    expect(onPlaySportsMatch).toHaveBeenCalledTimes(1);

    const mirrorBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Backup Server 2')
    );
    expect(mirrorBtn).toBeTruthy();
    await act(async () => {
      mirrorBtn!.click();
    });
    expect(onPlayTdtChannel).toHaveBeenCalledTimes(1);
    expect(onPlayTdtChannel.mock.calls[0][1]).toBe(1);
  });

  it('highlights RBTV+ Deportes in ClipboxDrawer when futbolTab is rbtv', async () => {
    await act(async () => {
      root.render(
        <ClipboxDrawer
          open={true}
          lang="es"
          activeTab="futbol"
          activeWorld="futbol"
          futbolTab="rbtv"
          onClose={() => {}}
          onSelectMainTab={() => {}}
          onSelectWorld={() => {}}
          onChangeLang={() => {}}
          onOpenSettings={() => {}}
        />
      );
    });

    const rbtvBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('RBTV+ Deportes')
    );
    expect(rbtvBtn).toBeTruthy();
    expect(rbtvBtn?.getAttribute('aria-current')).toBe('page');
  });
});
