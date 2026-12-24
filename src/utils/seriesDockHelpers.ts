import type {
  ActiveSeriesContext,
  TvEpisodeItem,
  TvSeasonSummary,
  TvSeriesDetails,
} from '../types';
import type { ProviderSeriesEpisodeItem, ProviderSeriesInfoResult } from '../types/providers';

export function sortSeasonEpisodesAscending(episodes: TvEpisodeItem[]): TvEpisodeItem[] {
  if (!Array.isArray(episodes) || episodes.length === 0) return [];
  return [...episodes].sort((a, b) => {
    const seasonDiff = (a.seasonNumber || 0) - (b.seasonNumber || 0);
    if (seasonDiff !== 0) return seasonDiff;
    return (a.episodeNumber || 0) - (b.episodeNumber || 0);
  });
}

export function computeEpisodeRailScrollLeft(params: {
  railClientWidth: number;
  activeOffsetLeft: number;
  activeOffsetWidth: number;
  railScrollWidth?: number;
}): number {
  const { railClientWidth, activeOffsetLeft, activeOffsetWidth, railScrollWidth } = params;
  if (railClientWidth <= 0 || activeOffsetLeft <= 0) return 0;

  // Frame the previous chapter immediately to the left of the currently playing chapter
  const prevLeadSpace = Math.max(
    Math.min(230, Math.round(railClientWidth * 0.3)),
    Math.round((activeOffsetWidth || 190) * 0.95)
  );
  const rawLeft = Math.max(0, Math.round(activeOffsetLeft - prevLeadSpace));
  if (typeof railScrollWidth === 'number' && railScrollWidth > railClientWidth) {
    return Math.min(rawLeft, railScrollWidth - railClientWidth);
  }
  return rawLeft;
}

export function parsePositiveTmdbId(value: string | number | null | undefined): number {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : 0;
  }
  if (typeof value === 'string') {
    const digits = value.replace(/\D/g, '');
    if (!digits) return 0;
    const parsed = Number(digits);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
  }
  return 0;
}

export function parseProviderDurationMinutes(raw?: string): number | undefined {
  if (!raw) return undefined;
  const text = raw.trim();
  if (!text) return undefined;
  const hhmmss = text.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (hhmmss) {
    const first = Number(hhmmss[1]);
    const second = Number(hhmmss[2]);
    if (hhmmss[3] !== undefined) {
      return Math.max(1, first * 60 + second);
    }
    return Math.max(1, first);
  }
  const minsMatch = text.match(/(\d+)\s*(?:m|min)/i);
  if (minsMatch) {
    const mins = Number(minsMatch[1]);
    return mins > 0 ? mins : undefined;
  }
  return undefined;
}

export function buildTvSeriesDetailsFromProviderInfo(
  info: ProviderSeriesInfoResult,
  selectedSeason: number,
  seriesMeta: ActiveSeriesContext
): { details: TvSeriesDetails; episodeLookup: Map<string, ProviderSeriesEpisodeItem> } {
  const seasonsNums = Array.isArray(info.seasons)
    ? [...info.seasons].filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b)
    : [];
  const seasons: TvSeasonSummary[] = seasonsNums.map((sNum) => {
    const eps = info.episodesBySeason[String(sNum)] || [];
    return {
      seasonNumber: sNum,
      name: `Temporada ${sNum}`,
      episodeCount: eps.length,
    };
  });
  const activeSeason =
    seasonsNums.includes(selectedSeason) ? selectedSeason : seasonsNums[0] ?? selectedSeason;
  const rawEpisodes = info.episodesBySeason[String(activeSeason)] || [];
  const episodeLookup = new Map<string, ProviderSeriesEpisodeItem>();
  const episodes: TvEpisodeItem[] = rawEpisodes.map((ep) => {
    const key = `${ep.season}x${ep.episodeNum}`;
    episodeLookup.set(key, ep);
    return {
      id: ep.id || `${info.providerId}-${info.seriesId}-${ep.season}-${ep.episodeNum}`,
      episodeNumber: ep.episodeNum,
      seasonNumber: ep.season,
      title: ep.title || `Episodio ${ep.episodeNum}`,
      overview: ep.plot || '',
      still: ep.poster || info.backdrop || info.poster || seriesMeta.backdrop || seriesMeta.poster || '',
      runtime: parseProviderDurationMinutes(ep.duration),
    };
  });

  return {
    details: {
      tmdbId: seriesMeta.tmdbId > 0 ? seriesMeta.tmdbId : 0,
      title: info.title || info.name || seriesMeta.seriesTitle,
      originalTitle: info.name || info.title || seriesMeta.seriesTitle,
      year: seriesMeta.providerYear || '',
      rating: '',
      overview: info.plot || '',
      poster: info.poster || seriesMeta.poster || '',
      backdrop: info.backdrop || info.poster || seriesMeta.backdrop || seriesMeta.poster || '',
      seasons,
      activeSeason,
      episodes,
    },
    episodeLookup,
  };
}
