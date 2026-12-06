import type { CatalogMovie, WatchHistoryItem } from '../../types';
import type { MovieReelItem, ReelsTasteProfile } from './reelsTypes';

const STORAGE_KEY = 'riffantv_reels_taste_v1';

export function getDefaultTasteProfile(): ReelsTasteProfile {
  return {
    likedIds: [],
    dislikedIds: [],
    seenIds: [],
    likedTitles: [],
    likedSeeds: [],
    likedGenres: {},
    dislikedGenres: {},
    genreScores: {},
    seenDwellMs: {},
    muted: false,
    voiceEnabled: false,
    autoAdvance: true,
  };
}

export function loadReelsTasteProfile(
  watchlist: CatalogMovie[] = [],
  watchHistory: WatchHistoryItem[] = []
): ReelsTasteProfile {
  const profile = getDefaultTasteProfile();
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            ...profile,
            ...parsed,
          };
        }
      }
    } catch {
      // ignore JSON parse error
    }
  }

  for (const item of watchlist.slice(0, 10)) {
    for (const g of item.genres || []) {
      profile.likedGenres[g] = (profile.likedGenres[g] || 0) + 2;
    }
  }
  for (const hist of watchHistory.slice(0, 10)) {
    if (hist.title) {
      profile.likedTitles.push(hist.title);
      profile.likedIds.push(hist.title);
    }
  }

  return profile;
}

export function saveReelsTasteProfile(profile: ReelsTasteProfile): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore quota error
  }
}

export function resetReelsTasteProfile(): ReelsTasteProfile {
  const fresh = getDefaultTasteProfile();
  saveReelsTasteProfile(fresh);
  return fresh;
}

export function applyReelLike(
  profile: ReelsTasteProfile,
  reel: MovieReelItem,
  isLiked: boolean
): ReelsTasteProfile {
  const nextLiked = isLiked
    ? Array.from(new Set([...profile.likedIds, reel.id]))
    : profile.likedIds.filter((id) => id !== reel.id);

  const nextTitles = isLiked
    ? Array.from(new Set([...profile.likedTitles, reel.title]))
    : profile.likedTitles.filter((t) => t !== reel.title);

  const nextDisliked = profile.dislikedIds.filter((id) => id !== reel.id);
  const nextGenres = { ...profile.likedGenres };

  for (const g of reel.genres) {
    nextGenres[g] = Math.max(0, (nextGenres[g] || 0) + (isLiked ? 2 : -2));
  }

  const updated: ReelsTasteProfile = {
    ...profile,
    likedIds: nextLiked,
    likedTitles: nextTitles,
    dislikedIds: nextDisliked,
    likedGenres: nextGenres,
    genreScores: nextGenres,
  };
  saveReelsTasteProfile(updated);
  return updated;
}

export function applyReelDislike(
  profile: ReelsTasteProfile,
  reel: MovieReelItem
): ReelsTasteProfile {
  const nextDisliked = Array.from(new Set([...profile.dislikedIds, reel.id]));
  const nextLiked = profile.likedIds.filter((id) => id !== reel.id);
  const nextTitles = profile.likedTitles.filter((t) => t !== reel.title);
  const nextDislikedGenres = { ...profile.dislikedGenres };

  for (const g of reel.genres) {
    nextDislikedGenres[g] = (nextDislikedGenres[g] || 0) + 2;
  }

  const updated: ReelsTasteProfile = {
    ...profile,
    likedIds: nextLiked,
    likedTitles: nextTitles,
    dislikedIds: nextDisliked,
    dislikedGenres: nextDislikedGenres,
  };
  saveReelsTasteProfile(updated);
  return updated;
}

export function markReelSeen(
  profile: ReelsTasteProfile,
  reel: MovieReelItem,
  dwellMs: number
): ReelsTasteProfile {
  const prevDwell = profile.seenDwellMs[reel.id] || 0;
  const nextSeenIds = Array.from(new Set([...profile.seenIds, reel.id]));
  const updated: ReelsTasteProfile = {
    ...profile,
    seenIds: nextSeenIds,
    seenDwellMs: {
      ...profile.seenDwellMs,
      [reel.id]: prevDwell + dwellMs,
    },
  };
  saveReelsTasteProfile(updated);
  return updated;
}

export function getSortedTasteGenres(profile: ReelsTasteProfile): {
  likedGenres: string[];
  dislikedGenres: string[];
} {
  const liked = Object.entries(profile.likedGenres)
    .sort((a, b) => b[1] - a[1])
    .filter(([, v]) => v > 0)
    .map(([g]) => g);

  const disliked = Object.entries(profile.dislikedGenres)
    .sort((a, b) => b[1] - a[1])
    .filter(([, v]) => v > 0)
    .map(([g]) => g);

  return { likedGenres: liked, dislikedGenres: disliked };
}

export function getTopTasteGenreLabels(profile: ReelsTasteProfile): string[] {
  return getSortedTasteGenres(profile).likedGenres.slice(0, 5);
}

export function toCatalogMovieFromReel(reel: MovieReelItem): CatalogMovie {
  return {
    id: reel.tmdbId ? `tmdb-${reel.tmdbId}` : reel.id,
    tmdbId: reel.tmdbId,
    title: reel.title,
    originalTitle: reel.originalTitle,
    year: reel.year || 'HD',
    rating: reel.rating || '',
    overview: reel.overview || '',
    poster: reel.poster || '',
    backdrop: reel.backdrop || '',
    mediaType: reel.mediaType || 'movie',
    genres: reel.genres || ['Cine'],
    languages: ['ES'],
  };
}
