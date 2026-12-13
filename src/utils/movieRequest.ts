import type { CatalogMovie } from '../types';

export function movieRequest(movie: CatalogMovie, preferLang: string, isNestedSandboxFrame: boolean, forceSpanish = false) {
  return new URLSearchParams({
    mediaType: 'movie',
    tmdbId: movie.tmdbId ? String(movie.tmdbId) : '',
    url: movie.movidyUrl || movie.gnulaUrl || movie.vestUrl || '',
    directUrl: movie.directPlaybackUrl || '',
    movidyUrl: movie.movidyUrl || '',
    gnulaUrl: movie.gnulaUrl || '',
    vestUrl: movie.vestUrl || '',
    preferLang,
    title: movie.title,
    ...(movie.originalTitle ? { origTitle: movie.originalTitle } : {}),
    ...(movie.year && /^\d{4}$/.test(movie.year) ? { year: movie.year } : {}),
    ...(isNestedSandboxFrame ? { sandboxed: '1' } : {}),
    ...(forceSpanish ? { force: '1', forceSpanish: '1' } : {}),
  });
}
