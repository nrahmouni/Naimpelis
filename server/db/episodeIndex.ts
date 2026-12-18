import { pgQuery } from './postgresClient.ts';

type Episode = {
  seasonNumber: number; episodeNumber: number; title: string; overview?: string;
  still?: string; runtime?: number; airDate?: string;
};

// One atomic statement per season. Never replace playback IDs, language observations or admin flags.
export async function indexSeason(seriesId: string, season: number, episodes: Episode[]) {
  if (!Number.isSafeInteger(season) || season < 1 || !Array.isArray(episodes)) return 0;
  const rows = new Map<number, Episode>();
  for (const ep of episodes) {
    if (ep?.seasonNumber === season && Number.isSafeInteger(ep.episodeNumber) &&
        ep.episodeNumber > 0 && ep.title?.trim()) rows.set(ep.episodeNumber, ep);
  }
  if (!rows.size) return 0;
  const result = await pgQuery<{ id: string }>(
    `WITH batch AS (
       SELECT * FROM jsonb_to_recordset($3::jsonb) AS x(
         "episodeNumber" int, title text, overview text, still text, runtime int, "airDate" text)
     ), saved AS (
       INSERT INTO seasons(id,series_id,season_number,title,episode_count,created_at,updated_at)
       VALUES ('season_' || md5($1::text || ':' || ($2::int)::text), $1, $2,
               'Temporada ' || ($2::int)::text, (SELECT count(*) FROM batch), $4, $4)
       ON CONFLICT(series_id,season_number) DO UPDATE SET
         episode_count = GREATEST(seasons.episode_count,EXCLUDED.episode_count),
         updated_at = EXCLUDED.updated_at RETURNING id
     )
     INSERT INTO episodes(id,series_id,season_id,season_number,episode_number,title,
                          overview,still_url,runtime_min,air_date,created_at,updated_at)
     SELECT 'episode_' || md5(saved.id || ':' || b."episodeNumber"::text),
            $1,saved.id,$2,b."episodeNumber",b.title,COALESCE(b.overview,''),
            NULLIF(b.still,''),b.runtime,NULLIF(b."airDate",''),$4,$4
     FROM batch b CROSS JOIN saved
     ON CONFLICT(series_id,season_number,episode_number) DO UPDATE SET
       overview = COALESCE(NULLIF(episodes.overview,''), EXCLUDED.overview),
       still_url = COALESCE(episodes.still_url,EXCLUDED.still_url),
       runtime_min = COALESCE(episodes.runtime_min,EXCLUDED.runtime_min),
       air_date = COALESCE(episodes.air_date,EXCLUDED.air_date),
       updated_at = EXCLUDED.updated_at
     RETURNING id`,
    [seriesId, season, JSON.stringify([...rows.values()]), Date.now()], 'index_season'
  );
  return result?.rows.length ?? 0;
}
