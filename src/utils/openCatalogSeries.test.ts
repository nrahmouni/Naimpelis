import { expect, it, vi } from 'vitest';
import type { CatalogMovie } from '../types';
import { mergeAndRankCatalogResults } from './catalogSearchRank';
import { openCatalogSeries, openDirectProvider } from './openCatalogSeries';

const setState = vi.hoisted(() => vi.fn());
vi.mock('../store/useAppStore', () => ({ useAppStore: { setState } }));

const dark: CatalogMovie = {
  id: 'xtream-belix-dark', title: 'Dark', year: '2017', mediaType: 'tv',
  poster: '', backdrop: '', rating: '', overview: '', languages: [],
  xtreamProviderId: 'belix', xtreamSeriesId: '234',
};

it('opens the unified picker even when a provider hit also carries an external ID', () => {
  openCatalogSeries({ ...dark, tmdbId: 70523, seasonNumber: 2 });
  expect(setState).toHaveBeenLastCalledWith({
    requestedMovieModal: null, requestedProviderSeriesModal: null,
    requestedSeriesModal: { series: { ...dark, tmdbId: 70523, seasonNumber: 2 }, season: 2 },
  });
});

it('supports title lookup first and retains the original provider for manual selection', () => {
  openCatalogSeries(dark);
  expect(setState.mock.lastCall?.[0].requestedSeriesModal.series.tmdbId).toBe(0);
  expect(openDirectProvider(dark)).toBe(true);
  expect(setState.mock.lastCall?.[0].requestedProviderSeriesModal.seriesId).toBe('234');
  expect(openDirectProvider({ title: 'Dark' })).toBe(false);
});

it('ranks cached Dark ahead of Dark Winds before the remote response', () => {
  const hits = mergeAndRankCatalogResults([], [
    { ...dark, id: 'tv-128', title: 'Dark Winds', year: '2022' }, dark,
  ], 'Dark', { minLocalScore: 40, expectedMediaType: 'tv' });
  expect(hits[0].title).toBe('Dark');
});
