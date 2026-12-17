import { indexedCatalogCache } from '../../services/catalogRefreshHelpers/catalogIndexAndScoring.ts';
import { isPostgresReady, pgQuery } from '../../db/postgresClient.ts';
import { fetchGnulaPageMetadata, GNULA_MIRRORS, verifyGnulaMetaMatch } from '../../extractors/gnulaHelpers/gnulaMirrorsAndParser.ts';

type Seed = {
  title: string;
  originalTitle: string;
  year: string;
  overview: string;
  poster: string;
  backdrop: string;
  gnulaUrl: string;
};

async function findSeed(id: string): Promise<Seed | undefined> {
  const entry = indexedCatalogCache.get('tv:' + id);
  if (entry?.gnulaUrl) return { ...entry, gnulaUrl: entry.gnulaUrl };
  if (!isPostgresReady()) return;
  const result = await pgQuery<Seed>(
    `SELECT title, original_title AS "originalTitle", year::text, overview,
            poster_url AS poster, backdrop_url AS backdrop, metadata->>'gnulaUrl' AS "gnulaUrl"
       FROM series WHERE tmdb_id = $1 AND is_active AND merged_into_id IS NULL
         AND metadata->>'gnulaUrl' IS NOT NULL ORDER BY updated_at DESC LIMIT 1`,
    [Number(id)], 'series_episode_seed'
  );
  return result?.rows[0];
}

// Only server-indexed references. A series page is metadata, never a playback URL.
export async function indexedSeriesDetails(id: string, season: number, en: boolean) {
  const seed = await findSeed(id);
  if (!seed?.gnulaUrl) return null;
  const url = new URL(seed.gnulaUrl);
  if (!GNULA_MIRRORS.includes(url.origin) || url.username || url.password) return null;
  const meta = await fetchGnulaPageMetadata(url.href);
  if (!meta?.isTvShow || !verifyGnulaMetaMatch(meta, {
    titleHints: [seed.title, seed.originalTitle].filter(Boolean),
    expectedMediaType: 'tv', expectedYear: seed.year,
  }).ok) return null;

  const numbers = new Map<number, number[]>();
  for (const key of Object.keys(meta.episodeUrls)) {
    const match = /^(\d{1,3})x([1-9]\d{0,4})$/.exec(key);
    if (!match) continue;
    const n = Number(match[1]);
    if (!numbers.has(n)) numbers.set(n, []);
    numbers.get(n)!.push(Number(match[2]));
  }
  if (!numbers.size) return null;
  const seasons = [...numbers.keys()].sort((a,b) => a-b).map(seasonNumber => ({
    seasonNumber, name: (en ? 'Season ' : 'Temporada ') + seasonNumber,
    episodeCount: numbers.get(seasonNumber)!.length,
  }));
  const episodes = (numbers.get(season) || []).sort((a,b) => a-b).map(episodeNumber => ({
    id: `ep-${id}-${season}-${episodeNumber}`, seasonNumber: season, episodeNumber,
    title: (en ? 'Episode ' : 'Capítulo ') + episodeNumber, overview: '', still: '',
  }));
  return {
    tmdbId: Number(id), title: seed.title, originalTitle: seed.originalTitle || seed.title,
    year: seed.year || meta.year, overview: seed.overview || meta.overview,
    poster: seed.poster || '', backdrop: seed.backdrop || '', rating: meta.rating || '',
    seasons, activeSeason: season, episodes, gnulaUrl: url.href,
  };
}
