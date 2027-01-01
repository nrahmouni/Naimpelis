import type { CatalogMovie } from '../types';
import { extractValidTmdbId } from '../shared/universalSearch';
import { useAppStore } from '../store/useAppStore';

// Provider identifiers may coexist with a TMDB match. Always try the shared
// episode picker first, including title-based resolution for unlinked hits.
export function openCatalogSeries(item: CatalogMovie) {
  const tmdbId = extractValidTmdbId(item);
  useAppStore.setState({
    requestedMovieModal: null,
    requestedProviderSeriesModal: null,
    requestedSeriesModal: {
      series: { ...item, tmdbId, mediaType: 'tv' },
      season: item.seasonNumber || 1,
    },
  });
}

export function openDirectProvider(item: Partial<CatalogMovie>) {
  if (!item.xtreamProviderId || !item.xtreamSeriesId || !item.title || !item.id) return false;
  useAppStore.setState({
    requestedMovieModal: null,
    requestedSeriesModal: null,
    requestedProviderSeriesModal: {
      id: item.id, seriesId: item.xtreamSeriesId, providerId: item.xtreamProviderId,
      name: item.title, providerName: item.platform || 'Servidor VIP',
      categoryId: '', categoryName: item.genres?.[0] || 'Series',
      poster: item.poster || '', rating: item.rating || '', year: item.year || '',
      plot: item.overview || '',
      ...(item.tmdbId ? { tmdbId: String(item.tmdbId) } : {}),
    },
  });
  return true;
}
