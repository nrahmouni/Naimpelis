import { describe, expect, it, beforeEach } from 'vitest';
import { getTheatricalReleaseState } from '../src/utils/theatricalRelease';
import {
  isVodHostInCooldown,
  recordVodHostOutcome,
  resetVodHostCircuitBreakerForTest,
} from '../server/services/vodHostCircuitBreaker';
import { rankCandidateTracks } from '../server/services/trackRankingService';
import { isUnstreamableCatalogNoise } from '../server/db/masterCatalogRepository';

describe('theatricalRelease helper', () => {
  const fixedToday = new Date('2026-12-15T10:00:00Z');

  it('flags a movie premiering today in theaters with exact ES notice and badge', () => {
    const state = getTheatricalReleaseState(
      { mediaType: 'movie', releaseDate: '2026-12-15' },
      'es',
      { now: fixedToday }
    );
    expect(state?.isTheatricalOnly).toBe(true);
    expect(state?.isUpcoming).toBe(false);
    expect(state?.badgeText).toBe('En cines · 15/12/2026');
    expect(state?.noticeText).toContain('Esta película acaba de estrenarse en cines (15/12/2026)');
  });

  it('flags an upcoming movie with Estreno badge', () => {
    const state = getTheatricalReleaseState(
      { mediaType: 'movie', releaseDate: '2026-12-18' },
      'es',
      { now: fixedToday }
    );
    expect(state?.isTheatricalOnly).toBe(true);
    expect(state?.isUpcoming).toBe(true);
    expect(state?.badgeText).toBe('Estreno · 18/12/2026');
  });

  it('allows playback when movie already has a scraped stream or availableLanguages', () => {
    expect(
      getTheatricalReleaseState(
        { mediaType: 'movie', releaseDate: '2026-12-15', movidyUrl: 'https://movidy.ink/x' },
        'es',
        { now: fixedToday }
      )
    ).toBeNull();
    expect(
      getTheatricalReleaseState(
        { mediaType: 'movie', releaseDate: '2026-12-15' },
        'es',
        { now: fixedToday, availableLanguages: ['ES'] }
      )
    ).toBeNull();
  });

  it('ignores TV series and movies older than 21 days', () => {
    expect(
      getTheatricalReleaseState({ mediaType: 'tv', releaseDate: '2026-12-15' }, 'es', { now: fixedToday })
    ).toBeNull();
    expect(
      getTheatricalReleaseState({ mediaType: 'movie', releaseDate: '2026-10-01' }, 'es', { now: fixedToday })
    ).toBeNull();
  });
});

describe('vodHostCircuitBreaker & rankCandidateTracks integration', () => {
  beforeEach(() => {
    resetVodHostCircuitBreakerForTest();
  });

  it('opens cooldown after 3 failures and demotes tripped host behind healthy host', () => {
    const badUrl = 'https://dead-host.example/embed/123';
    const goodUrl = 'https://fast-host.example/embed/456';
    recordVodHostOutcome(badUrl, false, 3000);
    recordVodHostOutcome(badUrl, false, 3000);
    expect(isVodHostInCooldown(badUrl)).toBe(false);
    recordVodHostOutcome(badUrl, false, 3000);
    expect(isVodHostInCooldown(badUrl)).toBe(true);

    recordVodHostOutcome(goodUrl, true, 180);

    const { orderedTracks } = rankCandidateTracks({
      allDiscovered: [
        { id: 'gnula-a', label: 'A', lang: 'ES', quality: '1080p', resolverType: 'vidhide_hls', sourceUrl: badUrl },
        { id: 'gnula-b', label: 'B', lang: 'ES', quality: '1080p', resolverType: 'vidhide_hls', sourceUrl: goodUrl },
      ],
      preferLang: 'ES',
      isVestLink: false,
      hasExplicitMovidyUrl: false,
      hasExplicitGnulaUrl: false,
      healthMap: {},
    });
    expect(orderedTracks[0].id).toBe('gnula-b');
    expect(orderedTracks[1].id).toBe('gnula-a');
  });

  it('prefers lower EWMA latency host among equivalent healthy tracks', () => {
    const slowUrl = 'https://slow.example/embed/1';
    const fastUrl = 'https://fast.example/embed/2';
    recordVodHostOutcome(slowUrl, true, 3200);
    recordVodHostOutcome(fastUrl, true, 140);

    const { orderedTracks } = rankCandidateTracks({
      allDiscovered: [
        { id: 'gnula-a', label: 'A', lang: 'ES', quality: '1080p', resolverType: 'vidhide_hls', sourceUrl: slowUrl },
        { id: 'gnula-b', label: 'B', lang: 'ES', quality: '1080p', resolverType: 'vidhide_hls', sourceUrl: fastUrl },
      ],
      preferLang: 'ES',
      isVestLink: false,
      hasExplicitMovidyUrl: false,
      hasExplicitGnulaUrl: false,
      healthMap: {},
    });
    expect(orderedTracks[0].id).toBe('gnula-b');
  });
});

describe('isUnstreamableCatalogNoise guard', () => {
  it('blocks nightly news, talk shows, soaps, and obscure parodies without sources', () => {
    expect(isUnstreamableCatalogNoise({ mediaType: 'tv', title: 'Tagesschau', year: 1952, rating: 6.2 })).toBe(true);
    expect(isUnstreamableCatalogNoise({ mediaType: 'tv', title: 'The Tonight Show Starring Jimmy Fallon', year: 2014, rating: 5.9 })).toBe(true);
    expect(isUnstreamableCatalogNoise({ mediaType: 'tv', title: 'Daily Show', genres: ['Talk', 'News'], year: 1996, rating: 7.4 })).toBe(true);
    expect(isUnstreamableCatalogNoise({ mediaType: 'movie', title: 'Outception: A Parody Of Inception', year: 2024, rating: 5.5 })).toBe(true);
  });

  it('preserves high-rated classics, modern titles, and any title with playable URLs', () => {
    expect(isUnstreamableCatalogNoise({ mediaType: 'movie', title: 'El Padrino', year: 1972, rating: 8.7 })).toBe(false);
    expect(isUnstreamableCatalogNoise({ mediaType: 'tv', title: 'Breaking Bad', year: 2008, rating: 8.9 })).toBe(false);
    expect(
      isUnstreamableCatalogNoise({
        mediaType: 'movie',
        title: 'Obscure Short Film',
        year: 1970,
        rating: 4.0,
        metadata: { movidyUrl: 'https://movidy.ink/x' },
      })
    ).toBe(false);
  });
});
