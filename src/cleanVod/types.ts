export interface CleanVodTrack {
  id: string;
  label: string;
  lang: string;
  quality?: string;
  host: string;
  kind: 'hls' | 'mp4';
  proxyUrl: string;
  directProxyUrl?: string;
  isPrimary: boolean;
}

export interface CleanVodSubtitle {
  id: string;
  label: string;
  lang: string;
  proxyUrl: string;
}

export interface CleanVodSessionResponse {
  success: boolean;
  sessionId?: string;
  title?: string;
  poster?: string;
  backdrop?: string;
  tracks?: CleanVodTrack[];
  subtitles?: CleanVodSubtitle[];
  error?: string;
}

export interface CleanVodSearchItem {
  tmdbId: string;
  mediaType: 'movie' | 'tv';
  title: string;
  origTitle: string;
  year: string;
  poster: string | null;
  backdrop: string | null;
  overview: string;
  rating: number | null;
}

export interface CleanVodSeasonSummary {
  season_number: number;
  name?: string;
  episode_count?: number;
}

export interface CleanVodEpisode {
  episode_number: number;
  name?: string;
  overview?: string;
  still_path?: string | null;
  runtime?: number | null;
}

export interface CleanVodSeriesDetails {
  tmdbId?: number;
  title?: string;
  name?: string;
  poster?: string | null;
  backdrop?: string | null;
  overview?: string;
  seasons?: CleanVodSeasonSummary[];
  activeSeason?: number;
  episodes?: CleanVodEpisode[];
}

export interface CleanVodLogEntry {
  id: number;
  time: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface CleanVodLiveStats {
  state: 'idle' | 'loading' | 'playing' | 'paused' | 'buffering' | 'error';
  resolution: string;
  bufferedSec: number;
  ttffMs: number | null;
  lastFragMs: number | null;
  lastFragCache: string;
  errorsCount: number;
  lastError: string;
  currentTimeSec: number;
  durationSec: number;
}
