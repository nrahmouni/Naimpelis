export type ReelsContentMode = 'all' | 'scenes' | 'trailers';

export type ReelsMoodFilter =
  | 'para_ti'
  | 'estrenos'
  | 'accion'
  | 'thriller'
  | 'scifi'
  | 'comedia'
  | 'series'
  | string;

export interface MovieReelClip {
  id: string;
  kind: 'pro_scene' | 'trailer' | string;
  label: string;
  videoUrl: string;
  posterUrl?: string;
  durationSec?: number;
  videoId?: string;
  startSec?: number;
  durationLabel?: string;
}

export interface MovieReelHostComment {
  hook: string;
  whyForYou: string;
  moodMatchScore?: number;
  proMoment?: string;
}

export interface MovieReelItem {
  id: string;
  title: string;
  originalTitle?: string;
  year?: string;
  rating?: string;
  overview?: string;
  poster?: string;
  backdrop?: string;
  genres: string[];
  mediaType: 'movie' | 'tv';
  clips: MovieReelClip[];
  defaultClipIndex: number;
  hostComment: MovieReelHostComment;
  tmdbId?: number;
  durationMinutes?: number;
}

export interface ReelsTasteProfile {
  likedIds: string[];
  dislikedIds: string[];
  seenIds: string[];
  likedTitles: string[];
  likedSeeds: string[];
  likedGenres: Record<string, number>;
  dislikedGenres: Record<string, number>;
  genreScores?: Record<string, number>;
  seenDwellMs: Record<string, number>;
  muted: boolean;
  voiceEnabled: boolean;
  autoAdvance: boolean;
}
