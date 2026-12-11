import type { SpanishTdtChannel } from '../typesMediaAndSports';

export type ProviderMediaTab = 'live' | 'movies' | 'series' | 'china_sport';

export type ChinaSportRegionFilter = 'ALL' | 'HK' | 'TW' | 'CN';

export interface ProviderCategoryItem {
  id: string;
  name: string;
  count?: number;
}

export interface ProviderStreamAlternative {
  id: string;
  providerId: string;
  providerName: string;
  streamId?: string;
  name: string;
  playbackUrl: string;
  qualityTag?: string;
  qualityScore?: number;
  langTag?: string;
  categoryName?: string;
  ext?: string;
  seriesId?: string;
  healthStatus?: 'healthy' | 'degraded' | 'down' | 'unknown';
}

export interface ProviderLiveItem {
  id: string;
  providerId: string;
  providerName: string;
  streamId: string;
  name: string;
  logo?: string;
  categoryId: string;
  categoryName: string;
  epgChannelId?: string;
  langTag?: string;
  qualityTag?: string;
  qualityScore?: number;
  playbackUrl: string;
  tsUrl?: string;
  alternatives?: ProviderStreamAlternative[];
  streamType?: string;
  added?: string;
  isAdult?: boolean;
}

export interface ProviderMovieItem {
  id: string;
  providerId: string;
  providerName: string;
  streamId: string;
  name: string;
  poster?: string;
  backdrop?: string;
  categoryId: string;
  categoryName: string;
  ext: string;
  year?: string;
  rating?: string;
  plot?: string;
  langTag?: string;
  qualityTag?: string;
  qualityScore?: number;
  playbackUrl: string;
  added?: string;
  tmdbId?: string;
}

export interface ProviderSeriesItem {
  id: string;
  providerId: string;
  providerName: string;
  seriesId: string;
  name: string;
  poster?: string;
  backdrop?: string;
  categoryId: string;
  categoryName: string;
  year?: string;
  rating?: string;
  plot?: string;
  genre?: string;
  langTag?: string;
  qualityTag?: string;
  qualityScore?: number;
  lastModified?: string;
  tmdbId?: string;
}

export interface ProviderSeriesEpisodeItem {
  id: string;
  episodeId: string;
  season: number;
  episodeNum: number;
  title: string;
  plot?: string;
  poster?: string;
  duration?: string;
  ext: string;
  playbackUrl: string;
  subtitles?: Array<{ lang: string; label: string; url: string }>;
}

export interface ProviderSeriesInfoResult {
  providerId: string;
  providerName?: string;
  seriesId: string;
  title?: string;
  name?: string;
  plot?: string;
  poster?: string;
  backdrop?: string;
  seasons: number[];
  episodesBySeason: Record<string, ProviderSeriesEpisodeItem[]>;
}

export interface ProviderCatalogData {
  providerId: string;
  providerName: string;
  status?: 'ready' | 'syncing' | 'error' | 'idle' | 'partial' | (string & {});
  syncedAt: number;
  liveCategories: ProviderCategoryItem[];
  vodCategories: ProviderCategoryItem[];
  seriesCategories: ProviderCategoryItem[];
  liveStreams: ProviderLiveItem[];
  vodStreams: ProviderMovieItem[];
  seriesList: ProviderSeriesItem[];
  counts: {
    live: number;
    movies: number;
    series: number;
  };
  stale?: boolean;
  error?: string;
  errorMessage?: string;
}

export interface ChinaSportCatalogResponse {
  success: boolean;
  total: number;
  counts: {
    all: number;
    hk: number;
    tw: number;
    cn: number;
  };
  channels: SpanishTdtChannel[];
  hk: SpanishTdtChannel[];
  tw: SpanishTdtChannel[];
  cn: SpanishTdtChannel[];
}
