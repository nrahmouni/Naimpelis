export function sortSeasonEpisodesAscending<
  T extends { episode_number?: number; episodeNumber?: number; episode?: number }
>(episodes: T[]): T[] {
  if (!Array.isArray(episodes)) return [];
  return [...episodes].sort((a, b) => {
    const numA = a.episode_number ?? a.episodeNumber ?? a.episode ?? 0;
    const numB = b.episode_number ?? b.episodeNumber ?? b.episode ?? 0;
    return numA - numB;
  });
}

export function computeEpisodeRailScrollLeft(params: {
  railClientWidth: number;
  activeOffsetLeft: number;
  activeOffsetWidth: number;
  railScrollWidth: number;
}): number {
  const maxScroll = Math.max(0, params.railScrollWidth - params.railClientWidth);
  const centered =
    params.activeOffsetLeft - params.railClientWidth / 2 + params.activeOffsetWidth / 2;
  return Math.max(0, Math.min(maxScroll, Math.round(centered)));
}
