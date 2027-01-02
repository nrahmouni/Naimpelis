// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SectionErrorBoundary } from '../src/components/ui/SectionErrorBoundary';
import {
  ClipboxBottomNav,
  ClipboxTopBar,
  resolveActiveClipboxTab,
} from '../src/components/AppClipboxNav';
import { EntryHomeScreen } from '../src/components/EntryHomeScreen';
import type { CatalogMovie, SpanishTdtChannel, SportsMatch } from '../src/types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('Rebuilt App Shell Skeleton (v2)', () => {
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, servers: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    window.fetch = mockFetch as unknown as typeof fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
  });

  afterEach(() => {
    window.fetch = realFetch;
    globalThis.fetch = realFetch;
    vi.restoreAllMocks();
  });

  it('resolves active top-level navigation tabs cleanly including servidores', () => {
    expect(
      resolveActiveClipboxTab({ activeWorld: 'entry', cineTab: 'movies', showWatchlistOnly: false })
    ).toBe('inicio');
    expect(
      resolveActiveClipboxTab({ activeWorld: 'tv', cineTab: 'movies', showWatchlistOnly: false })
    ).toBe('tv');
    expect(
      resolveActiveClipboxTab({ activeWorld: 'futbol', cineTab: 'movies', showWatchlistOnly: false })
    ).toBe('futbol');
    expect(
      resolveActiveClipboxTab({ activeWorld: 'server', cineTab: 'movies', showWatchlistOnly: false })
    ).toBe('servidores');
    expect(
      resolveActiveClipboxTab({ activeWorld: 'cine', cineTab: 'series', showWatchlistOnly: false })
    ).toBe('series');
    expect(
      resolveActiveClipboxTab({ activeWorld: 'cine', cineTab: 'movies', showWatchlistOnly: true })
    ).toBe('mi_lista');
  });

  it('isolates crashing child sections inside SectionErrorBoundary and allows recovery', async () => {
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {});
    let shouldThrow = true;

    const UnstableWidget = () => {
      if (shouldThrow) throw new Error('Widget boom');
      return <div>Widget recovered</div>;
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(
        <div>
          <div>Sibling intact</div>
          <SectionErrorBoundary sectionName="Reproductor" lang="es">
            <UnstableWidget />
          </SectionErrorBoundary>
        </div>
      );
    });

    expect(host.textContent).toContain('Sibling intact');
    expect(host.textContent).toContain('Reproductor');

    shouldThrow = false;
    const retryBtn = host.querySelector('button');
    expect(retryBtn).not.toBeNull();

    await act(async () => {
      retryBtn!.click();
    });

    expect(host.textContent).toContain('Widget recovered');

    await act(async () => {
      root.unmount();
    });
    host.remove();
    consoleErr.mockRestore();
  });

  it('renders 3-zone ClipboxTopBar and 5-tab mobile ClipboxBottomNav cleanly', async () => {
    const onSelectTab = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(
        <>
          <ClipboxTopBar
            lang="es"
            activeWorld="entry"
            activeTab="inicio"
            profileName="Naim"
            unreadNotificationsCount={0}
            sessionMode="party"
            participantsCount={3}
            onSelectTab={onSelectTab}
            onOpenSala={vi.fn()}
            onOpenDrawer={vi.fn()}
            onBackStep={vi.fn()}
            onLogoClick={vi.fn()}
            onOpenSearch={vi.fn()}
            onOpenProfile={vi.fn()}
          />
          <ClipboxBottomNav lang="es" activeTab="inicio" onSelectTab={onSelectTab} />
        </>
      );
    });

    // El brand ahora es un SVG wordmark (NaimBrandLogo): el texto 'RiffanTV'
    // vive en el title/aria-label del enlace, no en textContent.
    const brandLink = host.querySelector('a[aria-label*="RiffanTV"]');
    expect(brandLink).not.toBeNull();
    expect(brandLink?.getAttribute('aria-label')).toContain('RiffanTV');
    // 'Servidores' ya no es un trigger de texto en el TopBar (vive en el tab
    // interno 'servidores' y en ServersPortalHub); se verifica el entrypoint real.
    expect(host.textContent).toContain('Sala · 3');

    // El tab de fútbol se renombró a 'Deportes' y el TopBar actual lo renderiza
    // como <a> (enlace con tabHref), no como <button>.
    const futbolButtons = Array.from(host.querySelectorAll('a, button')).filter(
      (b) => b.textContent?.trim() === 'Deportes'
    );
    expect(futbolButtons.length).toBeGreaterThanOrEqual(1);

    await act(async () => {
      futbolButtons[0].click();
    });
    expect(onSelectTab).toHaveBeenCalledWith('futbol');

    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  it('renders clean 4-section EntryHomeScreen without legacy 29N/Cadenas/Estudios clutter', async () => {
    const sampleChannel: SpanishTdtChannel = {
      id: 'tdt-la1',
      name: 'La 1',
      shortMark: 'LA1',
      network: 'RTVE',
      category: 'generalistas',
      brandTone: '#0066CC',
      quality: 'HD',
      channels: [{ label: 'Directo 1', sourceUrl: 'https://example.com/la1.m3u8' }],
    };

    const sampleMatch: SportsMatch = {
      id: 'match-1',
      title: 'Real Madrid vs FC Barcelona',
      time: '21:00',
      competition: 'LaLiga EA Sports',
      isLive: true,
      channels: [{ label: 'DAZN LaLiga HD', sourceUrl: 'https://example.com/dazn.m3u8' }],
    };

    const sampleMovie: CatalogMovie = {
      id: 'mov-1',
      tmdbId: 550,
      mediaType: 'movie',
      title: 'Dune: Part Two',
      poster: '/dune.jpg',
      backdrop: '/dune-bg.jpg',
      year: '2024',
      rating: '8.6',
      overview: 'Paul Atreides unites with the Fremen across the desert of Arrakis.',
      languages: ['CASTELLANO'],
    };

    const onPlayChannel = vi.fn();
    const onPlayMatch = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(
        <EntryHomeScreen
          lang="es"
          displayName="Naim"
          isGuestName={false}
          onUpdateDisplayName={vi.fn()}
          watchHistory={[
            {
              id: 'hist-1',
              title: 'Severance',
              poster: '/sev.jpg',
              mediaType: 'tv',
              season: 2,
              episode: 3,
              resumeTimeSec: 600,
              durationSec: 3000,
              watchedAt: Date.now(),
            },
          ]}
          onResumeHistoryItem={vi.fn()}
          onOpenContinueWatchingAll={vi.fn()}
          onOpenSurpriseMe={vi.fn()}
          onSelectWorld={vi.fn()}
          onOpenServerPortal={vi.fn()}
          lastUsedWorld="cine"
          liveMatchesCount={1}
          roomParticipantsCount={1}
          movies={[sampleMovie]}
          series={[]}
          tdtChannels={[sampleChannel]}
          liveMatches={[sampleMatch]}
          onPlayChannel={onPlayChannel}
          onPlayMatch={onPlayMatch}
        />
      );
    });

    // Core focused sections present
    expect(host.textContent).toContain('Seguir viendo');
    expect(host.textContent).toContain('En Directo');
    expect(host.textContent).toContain('La 1');
    // Secciones actuales de EntryHomeScreen: 'Imprescindibles de cine' /
    // 'Series del momento' (antes 'Cartelera y Series').
    expect(host.textContent).toContain('Imprescindibles de cine');
    expect(host.textContent).toContain('Dune: Part Two');
    // 'Servidores Precargados' se movió a ServersPortalHub (no al home).

    // Old noisy clutter removed from home screen
    expect(host.textContent).not.toContain('ESPECIAL 29N');
    expect(host.textContent).not.toContain('Pactómetro');
    expect(host.textContent).not.toContain('Warner Bros.');

    // Live TV click plays verified channel
    const la1Btn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('La 1')
    );
    expect(la1Btn).toBeTruthy();
    await act(async () => {
      la1Btn!.click();
    });
    expect(onPlayChannel).toHaveBeenCalledWith(sampleChannel);

    // Switch live section tab to Deportes (antes 'Fútbol') & play match
    const futbolTab = Array.from(host.querySelectorAll('[role="tab"]')).find(
      (b) => b.textContent?.trim() === 'Deportes'
    ) as HTMLButtonElement | undefined;
    expect(futbolTab).toBeTruthy();
    await act(async () => {
      futbolTab!.click();
    });

    expect(host.textContent).toContain('Real Madrid vs FC Barcelona');
    const matchBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Real Madrid vs FC Barcelona')
    );
    await act(async () => {
      matchBtn!.click();
    });
    expect(onPlayMatch).toHaveBeenCalledWith(sampleMatch, 0);

    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
});
