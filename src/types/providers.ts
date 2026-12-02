import type { SpanishTdtChannel } from '../typesMediaAndSports';

export type ProviderMediaTab = 'live' | 'movies' | 'series' | 'china_sport';
export type ChinaSportRegionFilter = 'ALL' | 'HK' | 'TW' | 'CN';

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

export interface ProviderCategoryItem {
  id: string;
  name: string;
  count?: number;
}

export interface ProviderStreamAlternative {
  id: string;
  providerId: string;
  providerName: string;
  name: string;
  categoryName: string;
  playbackUrl: string;
  langTag?: string;
  qualityTag?: string;
  qualityScore?: number;
  ext?: string;
  seriesId?: string;
}

export interface ProviderLiveItem {
  id: string;
  streamId: string;
  providerId: string;
  providerName: string;
  name: string;
  categoryId: string;
  categoryName: string;
  logo: string;
  playbackUrl: string;
  langTag?: string;
  qualityTag?: string;
  qualityScore?: number;
  alternatives?: ProviderStreamAlternative[];
}

export interface ProviderMovieItem {
  id: string;
  streamId: string;
  providerId: string;
  providerName: string;
  name: string;
  categoryId: string;
  categoryName: string;
  poster: string;
  rating: string;
  year: string;
  ext: string;
  playbackUrl: string;
  langTag?: string;
  qualityTag?: string;
  qualityScore?: number;
  alternatives?: ProviderStreamAlternative[];
}

export interface ProviderSeriesItem {
  id: string;
  seriesId: string;
  providerId: string;
  providerName: string;
  name: string;
  categoryId: string;
  categoryName: string;
  poster: string;
  rating: string;
  year: string;
  plot: string;
  langTag?: string;
  qualityTag?: string;
  qualityScore?: number;
  alternatives?: ProviderStreamAlternative[];
}

export interface ProviderSeriesEpisodeItem {
  id: string;
  episodeId: string;
  season: number;
  episodeNum: number;
  title: string;
  duration: string;
  poster: string;
  ext: string;
  playbackUrl: string;
  subtitles?: Array<{ lang: string; label: string; url: string }>;
}

export interface ProviderSeriesInfoResult {
  providerId: string;
  providerName: string;
  seriesId: string;
  title: string;
  poster: string;
  plot: string;
  seasons: number[];
  episodesBySeason: Record<string, ProviderSeriesEpisodeItem[]>;
}

export interface ProviderCatalogCounts {
  live: number;
  movies: number;
  series: number;
}

export interface ProviderCatalogSummary {
  id?: string;
  providerId: string;
  name?: string;
  providerName: string;
  accentColor?: string;
  status?: 'loading' | 'ready' | 'error';
  syncedAt: number | null;
  counts: ProviderCatalogCounts;
  liveCount?: number;
  movieCount?: number;
  seriesCount?: number;
}

export interface ProviderCatalogData {
  providerId: string;
  providerName: string;
  syncedAt: number;
  status: 'ready' | 'error';
  errorMessage?: string;
  counts: ProviderCatalogCounts;
  liveCategories: ProviderCategoryItem[];
  vodCategories: ProviderCategoryItem[];
  seriesCategories: ProviderCategoryItem[];
  liveStreams: ProviderLiveItem[];
  vodStreams: ProviderMovieItem[];
  seriesList: ProviderSeriesItem[];
}
