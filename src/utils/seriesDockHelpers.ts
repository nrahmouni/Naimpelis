import type { TvEpisodeItem } from '../types';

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
