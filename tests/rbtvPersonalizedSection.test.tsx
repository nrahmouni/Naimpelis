// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCanonicalRoute, parseAppRoute } from '../src/shared/dedicatedRoutes';
import { RbtvWorldView } from '../src/components/rbtv/RbtvWorldView';
import { ClipboxDrawer } from '../src/components/AppClipboxNav';
import type { MultiScreenSourceInput } from '../src/types';

vi.mock('../src/utils/haptics', () => ({ triggerHaptic: vi.fn() }));

// Mock del payload nuevo de la API (schema RbtvLiveCatalogResponse / RbtvMatchStreamsResponse
// tras la reconstrucción de RBTV+ en d768fecf: RbtvLiveFeedBoard consume
// /api/rbtv/live-matches con matches[] y /api/rbtv/match-streams por partido).
const liveMatchItem = {
  matchId: 77,
  sportType: 1,
  sportSlug: 'football',
  kickoffMs: Date.now() - 65 * 60 * 1000,
  statusCode: 120,
  phase: 'live',
  statusLabel: 'En directo',
  minuteText: "65'",
  title: 'Real Madrid vs Osasuna',
  competitionId: 1,
  competitionName: 'LaLiga EA Sports',
  competitionLogoUrl: '',
  countryName: 'España',
  countryFlagUrl: '',
  homeTeam: { id: 1, name: 'Real Madrid', logoUrl: '' },
  awayTeam: { id: 2, name: 'Osasuna', logoUrl: '' },
  homeScore: 1,
  awayScore: 0,
  hasStream: true,
  streamCount: 2,
  relativePath: '/laliga/real-madrid-osasuna.html',
};

const streamsResponse = {
  success: true,
  matchId: 77,
  sportType: 1,
  channels: [
    {
      streamId: 11,
      siteType: 1,
      label: 'DSports',
      status: 1,
      signedPrimaryUrl: 'https://streamxhd1.com/live1.php?stream=dsports',
      signedBackupUrls: [],
      referer: 'https://streamxhd1.com/',
    },
    {
      streamId: 12,
      siteType: 1,
      label: 'Backup Server 2',
      status: 1,
      signedPrimaryUrl: 'https://streamxhd1.com/live2.php?stream=daznlaliga',
      signedBackupUrls: [],
      referer: 'https://streamxhd1.com/',
    },
  ],
  embedFallbacks: [],
};

const catalogResponse = {
  success: true,
  sportType: 1,
  lang: 'es',
  fetchedAt: Date.now(),
  sourceHost: 'apis-live.example',
  counts: [
    { id: 0, slug: 'all', labelEs: 'Todos', labelEn: 'All', labelCa: 'Tots', count: 1 },
    { id: 1, slug: 'football', labelEs: 'Fútbol', labelEn: 'Football', labelCa: 'Futbol', count: 1 },
  ],
  totalLiveAcrossSports: 1,
  matches: [liveMatchItem],
};

const flushPromises = async () => {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
};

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
        if (url.includes('/api/rbtv/live-matches')) {
          return { ok: true, json: async () => catalogResponse } as Response;
        }
        if (url.includes('/api/rbtv/match-streams')) {
          return { ok: true, json: async () => streamsResponse } as Response;
        }
        if (url.includes('/api/sports/football-board')) {
          return { ok: true, json: async () => ({ success: true, matches: [] }) } as Response;
        }
        return { ok: true, json: async () => ({ success: true }) } as Response;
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

  it('renders the live matchboard and launches matches & secondary feeds from resolved streams', async () => {
    const onPlaySportsMatch = vi.fn();
    const onPlayTdtChannel = vi.fn();
    const onPlaySecondaryChannel = vi.fn<(opts: MultiScreenSourceInput) => void>();

    await act(async () => {
      root.render(
        <RbtvWorldView
          lang="es"
          onPlaySportsMatch={onPlaySportsMatch}
          onPlayTdtChannel={onPlayTdtChannel}
          onPlaySecondaryChannel={onPlaySecondaryChannel}
        />
      );
    });
    await flushPromises();

    // La tarjeta BentoMatchCard del partido en directo se renderiza con los equipos.
    const card = Array.from(host.querySelectorAll('[aria-label]')).find((el) =>
      (el.getAttribute('aria-label') || '').startsWith('Real Madrid vs Osasuna')
    );
    expect(card).toBeTruthy();
    expect(host.textContent).toContain("65'");

    // 1) Tarjeta del partido en directo → play directo (handleQuickPlayMatch:
    //    resuelve match-streams y lanza onPlaySportsMatch con las señales priorizadas).
    const liveBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Ver')
    );
    expect(liveBtn).toBeTruthy();
    await act(async () => {
      liveBtn!.click();
    });
    await flushPromises();
    expect(onPlaySportsMatch).toHaveBeenCalledTimes(1);
    const [launchedMatch] = onPlaySportsMatch.mock.calls[0];
    expect(launchedMatch.title).toBe('Real Madrid vs Osasuna');
    expect(launchedMatch.isLive).toBe(true);
    expect(launchedMatch.channels.length).toBe(2);

    // 2) Drawer de señales del partido: botones por canal + multipantalla por canal.
    onPlaySportsMatch.mockClear();
    onPlaySecondaryChannel.mockClear();
    const signalsBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('2')
    );
    expect(signalsBtn).toBeTruthy();
    await act(async () => {
      signalsBtn!.click();
    });
    await flushPromises();

    const dSportsBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('DSports')
    );
    expect(dSportsBtn).toBeTruthy();
    await act(async () => {
      dSportsBtn!.click();
    });
    expect(onPlaySportsMatch).toHaveBeenCalledTimes(1);

    const multiScreenBtn = Array.from(host.querySelectorAll('button[aria-label]')).find((b) =>
      b.getAttribute('aria-label')?.includes('multipantalla')
    );
    expect(multiScreenBtn).toBeTruthy();
    await act(async () => {
      multiScreenBtn!.click();
    });
    expect(onPlaySecondaryChannel).toHaveBeenCalledTimes(1);
    const secondary = onPlaySecondaryChannel.mock.calls[0][0];
    expect(secondary.title).toBe('Real Madrid vs Osasuna');
    expect(secondary.matchId).toBe('rbtv-live-77');
    // onPlayTdtChannel ya no forma parte del flujo RBTV+ (la TDT vive en el mundo fútbol).
    expect(onPlayTdtChannel).not.toHaveBeenCalled();
  });

  it('keeps the RBTV+ football tab marked as current and drops the standalone RBTV+ drawer button', async () => {
    // d768fecf eliminó el botón "RBTV+ Deportes" del ClipboxDrawer: RBTV+ se
    // accede desde la pestaña Deportes → tab rbtv. El tab Deportes debe marcarse
    // como activo (aria-current) y el botón antiguo no debe volver.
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

    const deportesBtn = Array.from(host.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Deportes')
    );
    expect(deportesBtn).toBeTruthy();
    expect(deportesBtn?.getAttribute('aria-current')).toBe('page');

    const rbtvBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('RBTV+ Deportes')
    );
    expect(rbtvBtn).toBeUndefined();
  });
});