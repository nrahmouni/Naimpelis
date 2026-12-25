import { indexSeason } from '../../db/episodeIndex.ts';
import {
  indexedSeriesDetails,
  resolveSeriesDetailsWithoutTmdb,
} from './indexedSeriesDetails.ts';
import { ENV } from '../../config/env.ts';
import type express from 'express';
import { logger } from '../../utils/logger.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { fetchTmdbJson } from '../../services/tmdbService.ts';
import { redisGetJson, redisSetJson } from '../../db/redisClient.ts';
import { isPostgresReady, pgQuery } from '../../db/postgresClient.ts';
import { upsertMasterSeries } from '../../db/masterCatalogRepository.ts';
import { loadPersistedVodOptionTree } from '../../services/vodSourceMapService.ts';

const TV_DETAILS_REDIS_TTL_SEC = 30 * 60;

export const tvDetailsFastCache = new LruTtlCache<string, { details: Record<string, unknown>; ts: number }>(
  350,
  20 * 60 * 1000
);
export const tvLangProbeCache = new LruTtlCache<
  string,
  { availableLanguages: ('ES' | 'LAT' | 'VOSE' | 'EN')[]; ts: number }
>(400, 30 * 60 * 1000);

export function filterTmdbValidSeasons(
  rawSeasons: any[],
  opts?: { lastAiredSeason?: number; nextAirSeason?: number; todayMs?: number }
): any[] {
  const todayMs = opts?.todayMs ?? Date.now();
  const lastAiredSeason = Number(opts?.lastAiredSeason || 0);
  const nextAirSeason = Number(opts?.nextAirSeason || 0);
  return (Array.isArray(rawSeasons) ? rawSeasons : [])
    .filter((s: any) => {
      if (!s || typeof s.season_number !== 'number' || s.season_number < 1) return false;
      if (Number(s.episode_count) <= 0 && s.season_number !== 1) return false;
      // Filter distant future placeholder seasons (e.g., TMDB Season 18 air_date 2027-11-16)
      if (
        s.season_number > 1 &&
        typeof s.air_date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(s.air_date)
      ) {
        const airMs = new Date(`${s.air_date}T00:00:00Z`).getTime();
        const isDistantFuture = airMs - todayMs > 45 * 24 * 60 * 60 * 1000;
        if (isDistantFuture && s.season_number > lastAiredSeason && s.season_number !== nextAirSeason) {
          return false;
        }
      }
      return true;
    })
    .sort((a: any, b: any) => a.season_number - b.season_number);
}

export async function fetchTvSeriesDetailsPayload(opts: {
  cleanId: string;
  season?: number;
  lang?: string;
  force?: boolean;
  backgroundIndex?: boolean;
}): Promise<any | null> {
  const cleanId = String(opts.cleanId || '').trim();
  if (!/^[1-9]\d{0,9}$/.test(cleanId)) return null;

  const requestedSeason = Math.max(1, Number(opts.season) || 1);
  const isEn = String(opts.lang || 'es').toLowerCase() === 'en';
  const force = Boolean(opts.force);
  const langParam = isEn ? 'en-US' : 'es-ES';
  const cacheKey = `${cleanId}:${requestedSeason}:${langParam}`;
  const redisDetailsKey = `riffantv:v2:tv:details:${cleanId}:s${requestedSeason}:${langParam}`;
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

  const attachWarmLanguages = async (
    baseDetails: Record<string, unknown>
  ): Promise<Record<string, unknown>> => {
    if (opts.backgroundIndex) return baseDetails;
    const activeSeasonNum = Number(baseDetails.activeSeason || requestedSeason) || 1;
    const cachedLangs = !force
      ? tvLangProbeCache.get(`v2|${cleanId}:${activeSeasonNum}:1`)
      : undefined;
    if (cachedLangs && cachedLangs.availableLanguages.length > 0) {
      return {
        ...baseDetails,
        availableLanguages: cachedLangs.availableLanguages,
      };
    }
    if (!force) {
      const optionTree = await loadPersistedVodOptionTree({
        mediaType: 'tv',
        tmdbId: cleanId,
        title: typeof baseDetails.title === 'string' ? baseDetails.title : undefined,
        season: activeSeasonNum,
        episode: 1,
      }).catch(() => null);
      if (optionTree && optionTree.availableLanguages.length > 0) {
        return {
          ...baseDetails,
          availableLanguages: optionTree.availableLanguages,
        };
      }
    }
    return baseDetails;
  };

  const cached = !force ? tvDetailsFastCache.get(cacheKey) : undefined;
  if (cached && Date.now() - cached.ts < 15 * 60 * 1000) {
    return attachWarmLanguages(cached.details);
  }

  if (!force && !isTestEnv) {
    const redisHit = await redisGetJson<{ details?: Record<string, unknown>; ts?: number }>(
      redisDetailsKey
    ).catch(() => null);
    if (redisHit?.details && typeof redisHit.details === 'object') {
      tvDetailsFastCache.set(cacheKey, {
        details: redisHit.details,
        ts: redisHit.ts || Date.now(),
      });
      return attachWarmLanguages(redisHit.details);
    }
  }

  const fromIndex = async (): Promise<any | null> => {
    const details = await indexedSeriesDetails(cleanId, requestedSeason, isEn).catch(() => null);
    if (!details) return null;
    if (details.episodes.length) {
      const snapshot = { details, ts: Date.now() };
      tvDetailsFastCache.set(cacheKey, snapshot);
      if (!isTestEnv) {
        void redisSetJson(redisDetailsKey, snapshot, ENV.tmdbApiKey ? 300 : 21600).catch(() => {});
        if (!opts.backgroundIndex && isPostgresReady()) {
          // Link only an existing exact identity. Never create a new series from a fallback.
          void pgQuery<{id: string}>(
            `SELECT id FROM series WHERE tmdb_id = $1 AND is_active AND merged_into_id IS NULL
              ORDER BY updated_at DESC LIMIT 1`, [Number(cleanId)], 'indexed_season_owner'
          ).then(result => {
            const id = result?.rows[0]?.id;
            return id ? indexSeason(id, requestedSeason, details.episodes) : 0;
          }).catch(() => {});
        }
      }
    }
    return attachWarmLanguages(details);
  };
  if (!ENV.tmdbApiKey && !isTestEnv) return fromIndex();

  // Fetch show metadata AND the requested season in parallel to halve cold TV sheet latency.
  const preSeasonNum = cleanId === '95479' ? 1 : requestedSeason;
  const [showJson, preSeasonEsRaw, preSeasonEnRaw] = await Promise.all([
    fetchTmdbJson<any>(`/tv/${cleanId}`, { language: langParam }, 15 * 60 * 1000).catch(() => null),
    fetchTmdbJson<any>(
      `/tv/${cleanId}/season/${preSeasonNum}`,
      { language: langParam },
      15 * 60 * 1000
    ).catch(() => null),
    !isEn
      ? fetchTmdbJson<any>(
          `/tv/${cleanId}/season/${preSeasonNum}`,
          { language: 'en-US' },
          15 * 60 * 1000
        ).catch(() => null)
      : Promise.resolve(null),
  ]);

  if (!showJson) return fromIndex();

    const baseSeasons = filterTmdbValidSeasons(showJson?.seasons, {
      lastAiredSeason: Number(showJson?.last_episode_to_air?.season_number || 0),
      nextAirSeason: Number(showJson?.next_episode_to_air?.season_number || 0),
    })
      .map((s: any) => ({
        seasonNumber: s.season_number,
        name:
          s.name && !/^season\s+\d+$/i.test(s.name)
            ? s.name
            : isEn
            ? `Season ${s.season_number}`
            : `Temporada ${s.season_number}`,
        episodeCount: Number(s.episode_count) || 0,
        poster: s.poster_path ? `https://image.tmdb.org/t/p/w342${s.poster_path}` : '',
      }));

    const isJjkSplit =
      cleanId === '95479' &&
      baseSeasons.length === 1 &&
      (baseSeasons[0]?.episodeCount || 0) >= 48;

    let seasons = baseSeasons;
    if (isJjkSplit) {
      const basePoster = baseSeasons[0]?.poster || '';
      seasons = [
        {
          seasonNumber: 1,
          name: isEn ? 'Season 1' : 'Temporada 1',
          episodeCount: 24,
          poster: basePoster,
        },
        {
          seasonNumber: 2,
          name: isEn ? 'Season 2 · Shibuya Incident' : 'Temporada 2 · Shibuya',
          episodeCount: 23,
          poster: basePoster,
        },
        {
          seasonNumber: 3,
          name: isEn ? 'Season 3 · The Culling Game' : 'Temporada 3 · Culling Game',
          episodeCount: baseSeasons[0].episodeCount - 47,
          poster: basePoster,
        },
      ];
    }

    const effectiveSeason =
      seasons.length > 0 && !seasons.some((s: any) => s.seasonNumber === requestedSeason)
        ? seasons[0].seasonNumber
        : requestedSeason;

    const tmdbSeasonToFetch = isJjkSplit ? 1 : effectiveSeason;

    let seasonJsonRaw: any = preSeasonEsRaw;
    let seasonEnJsonRaw: any = preSeasonEnRaw;
    if (tmdbSeasonToFetch !== preSeasonNum) {
      const seasonRequests: Promise<any>[] = [
        fetchTmdbJson<any>(
          `/tv/${cleanId}/season/${tmdbSeasonToFetch}`,
          { language: langParam },
          15 * 60 * 1000
        ).catch(() => null),
      ];
      if (!isEn) {
        seasonRequests.push(
          fetchTmdbJson<any>(
            `/tv/${cleanId}/season/${tmdbSeasonToFetch}`,
            { language: 'en-US' },
            15 * 60 * 1000
          ).catch(() => null)
        );
      }
      [seasonJsonRaw, seasonEnJsonRaw] = await Promise.all(seasonRequests);
    }
    const seasonJson: any = seasonJsonRaw || { episodes: [] };
    const seasonEnJson: any = seasonEnJsonRaw || { episodes: [] };

    const enEpisodesByNum = new Map<number, any>();
    if (Array.isArray(seasonEnJson?.episodes)) {
      for (const epEn of seasonEnJson.episodes) {
        if (epEn && typeof epEn.episode_number === 'number') {
          enEpisodesByNum.set(epEn.episode_number, epEn);
        }
      }
    }

    const rawEpisodes =
      Array.isArray(seasonJson?.episodes) && seasonJson.episodes.length > 0
        ? seasonJson.episodes
        : Array.isArray(seasonEnJson?.episodes)
        ? seasonEnJson.episodes
        : [];

    const episodes = rawEpisodes
      .filter((ep: any) => ep && typeof ep.episode_number === 'number' && ep.episode_number >= 1)
      .sort((a: any, b: any) => a.episode_number - b.episode_number)
      .filter((ep: any) => {
        if (!isJjkSplit) return true;
        if (effectiveSeason === 1) return ep.episode_number >= 1 && ep.episode_number <= 24;
        if (effectiveSeason === 2) return ep.episode_number >= 25 && ep.episode_number <= 47;
        return ep.episode_number >= 48;
      })
      .map((ep: any) => {
        const origEpNum = ep.episode_number;
        const epNum = isJjkSplit
          ? effectiveSeason === 2
            ? origEpNum - 24
            : effectiveSeason === 3
            ? origEpNum - 47
            : origEpNum
          : origEpNum;
        const enFallback = enEpisodesByNum.get(origEpNum);
        const rawName = String(ep.name || '').trim();
        const isGenericEsName =
          !rawName || /^(episodio|episode|cap[ií]tulo)\s*\d+$/i.test(rawName);
        const enName = String(enFallback?.name || '').trim();
        const finalTitle =
          !isGenericEsName
            ? rawName
            : enName && !/^(episode|episodio)\s*\d+$/i.test(enName)
            ? enName
            : isEn
            ? `Episode ${epNum}`
            : `Capítulo ${epNum}`;
        const stillPath = ep.still_path || enFallback?.still_path || '';

        return {
          id: `ep-${cleanId}-${effectiveSeason}-${epNum}`,
          episodeNumber: epNum,
          seasonNumber: effectiveSeason,
          title: finalTitle,
          overview: ep.overview || enFallback?.overview || '',
          still: stillPath ? `https://image.tmdb.org/t/p/w500${stillPath}` : '',
          runtime: ep.runtime || enFallback?.runtime || undefined,
          airDate: ep.air_date || enFallback?.air_date || undefined,
          rating: ep.vote_average ? Number(ep.vote_average).toFixed(1) : undefined,
        };
      });

    const normalizedSeasons =
      seasons.length > 0
        ? seasons.map((s: any) =>
            s.seasonNumber === effectiveSeason && episodes.length > s.episodeCount
              ? { ...s, episodeCount: episodes.length }
              : s
          )
        : [
            {
              seasonNumber: 1,
              name: isEn ? 'Season 1' : 'Temporada 1',
              episodeCount: episodes.length,
            },
          ];

    const showTitle = showJson.name || showJson.original_name || 'Serie';
    const origTitle = showJson.original_name || showJson.name || '';

    const detailsPayload: any = {
      tmdbId: Number(cleanId),
      title: showTitle,
      originalTitle: origTitle,
      year: showJson.first_air_date ? String(showJson.first_air_date).split('-')[0] : 'TV',
      rating: showJson.vote_average ? Number(showJson.vote_average).toFixed(1) : '',
      overview: showJson.overview || '',
      poster: showJson.poster_path ? `https://image.tmdb.org/t/p/w500${showJson.poster_path}` : '',
      backdrop: showJson.backdrop_path
        ? `https://image.tmdb.org/t/p/w1280${showJson.backdrop_path}`
        : '',
      seasons: normalizedSeasons,
      activeSeason: effectiveSeason,
      episodes,
      episodeLoadFailed: !Array.isArray(seasonJsonRaw?.episodes) &&
        !Array.isArray(seasonEnJsonRaw?.episodes),
    };

  // Empty seasons can change or reflect a failed upstream request.
  if (!episodes.length) {
    const fallback = await fromIndex();
    return fallback?.episodes?.length ? fallback : attachWarmLanguages(detailsPayload);
  }

  tvDetailsFastCache.set(cacheKey, { details: detailsPayload, ts: Date.now() });

  if (!isTestEnv) {
    void redisSetJson(
      redisDetailsKey,
      { details: detailsPayload, ts: Date.now() },
      TV_DETAILS_REDIS_TTL_SEC
    ).catch(() => {});
    if (!opts.backgroundIndex && isPostgresReady()) {
      setImmediate(() => {
        const parsedYear = parseInt(String(detailsPayload.year || ''), 10);
        const parsedRating = parseFloat(String(detailsPayload.rating || ''));
        void upsertMasterSeries({
          tmdbId: Number(cleanId),
          title: showTitle,
          originalTitle: origTitle,
          year: Number.isFinite(parsedYear) ? parsedYear : null,
          rating: Number.isFinite(parsedRating) ? parsedRating : undefined,
          overview: String(detailsPayload.overview || ''),
          posterUrl: String(detailsPayload.poster || '') || null,
          backdropUrl: String(detailsPayload.backdrop || '') || null,
          languages: [],
        }).then(id => id ? indexSeason(id, effectiveSeason, episodes) : 0).catch(() => {});
      });
    }
  }

  return attachWarmLanguages(detailsPayload);
}

export async function handleTvDetailsRequest(req: express.Request, res: express.Response) {
  try {
    const cleanId = String(req.params.tmdbId || '').trim();
    const requestedSeason = Math.max(1, parseInt(String(req.query.season || '1'), 10) || 1);
    const lang = String(req.query.lang || 'es').toLowerCase() === 'en' ? 'en' : 'es';
    const force = String(req.query.force || req.query.forceSpanish || '') === '1';
    const titleHint = String(req.query.title || '').trim();
    const origTitleHint = String(req.query.origTitle || '').trim();
    const yearHint = String(req.query.year || '').trim();
    const gnulaUrlHint = String(req.query.gnulaUrl || '').trim();
    const movidyUrlHint = String(req.query.movidyUrl || '').trim();

    if (/^[1-9]\d{0,9}$/.test(cleanId)) {
      const details = await fetchTvSeriesDetailsPayload({
        cleanId,
        season: requestedSeason,
        lang,
        force,
      });
      if (details && Array.isArray(details.episodes) && details.episodes.length > 0) {
        return res.json({ success: true, details });
      }
      if (titleHint || gnulaUrlHint || movidyUrlHint || details?.title) {
        const fallbackDetails = await resolveSeriesDetailsWithoutTmdb({
          tmdbId: Number(cleanId),
          title: titleHint || String(details?.title || ''),
          originalTitle: origTitleHint || String(details?.originalTitle || ''),
          year: yearHint || String(details?.year || ''),
          gnulaUrl: gnulaUrlHint,
          movidyUrl: movidyUrlHint,
          season: requestedSeason,
          en: lang === 'en',
        });
        if (
          fallbackDetails &&
          Array.isArray(fallbackDetails.episodes) &&
          fallbackDetails.episodes.length > 0
        ) {
          return res.json({
            success: true,
            details: details
              ? {
                  ...details,
                  seasons:
                    Array.isArray(fallbackDetails.seasons) && fallbackDetails.seasons.length > 0
                      ? fallbackDetails.seasons
                      : details.seasons,
                  episodes: fallbackDetails.episodes,
                  episodeLoadFailed: false,
                }
              : fallbackDetails,
          });
        }
      }
      if (details) return res.json({ success: true, details });
    } else if (cleanId !== '0') {
      return res.status(400).json({ success: false });
    }

    if (titleHint || gnulaUrlHint || movidyUrlHint) {
      const fallbackDetails = await resolveSeriesDetailsWithoutTmdb({
        tmdbId: /^[1-9]\d{0,9}$/.test(cleanId) ? Number(cleanId) : 0,
        title: titleHint,
        originalTitle: origTitleHint,
        year: yearHint,
        gnulaUrl: gnulaUrlHint,
        movidyUrl: movidyUrlHint,
        season: requestedSeason,
        en: lang === 'en',
      });
      if (fallbackDetails) {
        return res.json({ success: true, details: fallbackDetails });
      }
    }

    return res.status(404).json({ success: false });
  } catch (err) {
    logger.error({ err, tmdbId: req.params.tmdbId }, 'tv_details_fetch_error');
    return res.status(500).json({ success: false });
  }
}
