/**
 * @module artworkUrl
 * @description High-resolution responsive artwork helpers (T-04).
 * Ensures hero banners never upscale thumbnails (<1280px) and provides clean srcset/sizes
 * plus true-backdrop detection so poster-only titles fall back to a poster-left + blurred backdrop layout.
 */

const TMDB_PATH_RE = /image\.tmdb\.org\/t\/p\/(?:w\d+|original)\//i;

export function upgradeTmdbArtwork(
  url: string | undefined,
  targetSize: 'w342' | 'w500' | 'w780' | 'w1280' | 'original' = 'w1280'
): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (TMDB_PATH_RE.test(trimmed)) {
    return trimmed.replace(/\/t\/p\/(?:w\d+|original)\//i, `/t/p/${targetSize}/`);
  }
  return trimmed;
}

export function buildTmdbBackdropSrcSet(url: string | undefined): string | undefined {
  if (!url || !TMDB_PATH_RE.test(url)) return undefined;
  const w780 = upgradeTmdbArtwork(url, 'w780');
  const w1280 = upgradeTmdbArtwork(url, 'w1280');
  if (!w780 || !w1280) return undefined;
  return `${w780} 780w, ${w1280} 1280w`;
}

export function buildTmdbPosterSrcSet(url: string | undefined): string | undefined {
  if (!url || !TMDB_PATH_RE.test(url)) return undefined;
  const w342 = upgradeTmdbArtwork(url, 'w342');
  const w500 = upgradeTmdbArtwork(url, 'w500');
  const w780 = upgradeTmdbArtwork(url, 'w780');
  if (!w342 || !w500 || !w780) return undefined;
  return `${w342} 342w, ${w500} 500w, ${w780} 780w`;
}

export function hasReliableArtwork(url?: string): boolean {
  return Boolean(url && /image\.tmdb\.org\/t\/p\//i.test(url));
}

export function hasDistinctBackdrop(backdrop?: string, poster?: string): boolean {
  const b = (backdrop || '').trim();
  const p = (poster || '').trim();
  if (!b) return false;
  if (!p) return true;
  const normB = b.replace(/\/t\/p\/(?:w\d+|original)\//i, '/t/p/SIZE/');
  const normP = p.replace(/\/t\/p\/(?:w\d+|original)\//i, '/t/p/SIZE/');
  return normB !== normP;
}
