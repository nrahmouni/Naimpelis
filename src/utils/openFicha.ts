import { useAppStore } from '../store/useAppStore';
import type { CatalogMovie, WatchHistoryItem } from '../types';

export function openMovieFicha(movie: CatalogMovie): void {
  const store = useAppStore.getState();
  store.setRequestedSeriesModal(null);
  store.setRequestedMovieModal(movie);
}

export function openSeriesFicha(series: CatalogMovie, season = 1): void {
  const store = useAppStore.getState();
  store.setRequestedMovieModal(null);
  store.setRequestedSeriesModal({
    series: {
      ...series,
      mediaType: 'tv',
      id: series.id || (series.tmdbId ? `tv-${series.tmdbId}` : `tv-${Date.now()}`),
    },
    season,
    forceSpanish: true,
  });
}

export function openFichaForHistoryItem(item: WatchHistoryItem): void {
  const store = useAppStore.getState();
  if (item.mediaType === 'tv') {
    store.setRequestedMovieModal(null);
    store.setRequestedSeriesModal({
      series: {
        id: item.id,
        tmdbId: item.tmdbId,
        title: item.title,
        poster: item.poster,
        backdrop: item.backdrop || item.poster,
        year: item.year || '',
        rating: '',
        overview: item.subtitle || '',
        languages: item.preferLang ? [item.preferLang] : ['ES'],
        mediaType: 'tv',
        seasonNumber: item.season,
        episodeNumber: item.episode,
        movidyUrl: item.movidyUrl,
        gnulaUrl: item.gnulaUrl,
        vestUrl: item.vestUrl,
        bingetrixUrl: item.bingetrixUrl,
      },
      season: item.season || 1,
      forceSpanish: item.preferLang === 'ES',
    });
  } else {
    store.setRequestedSeriesModal(null);
    store.setRequestedMovieModal({
      id: item.id,
      tmdbId: item.tmdbId,
      title: item.title,
      poster: item.poster,
      backdrop: item.backdrop || item.poster,
      year: item.year || '',
      rating: '',
      overview: item.subtitle || '',
      languages: item.preferLang ? [item.preferLang] : ['ES'],
      mediaType: 'movie',
      movidyUrl: item.movidyUrl,
      gnulaUrl: item.gnulaUrl,
      vestUrl: item.vestUrl,
      bingetrixUrl: item.bingetrixUrl,
    });
  }
}
