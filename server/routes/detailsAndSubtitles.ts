import { loadPersistedVodOptionTree } from '../services/vodSourceMapService.ts';
/**
 * @module server/routes/detailsAndSubtitles
 * @description Rich TMDB media details (trailer, cast, watch providers, language probe) and cloud subtitle search/proxy endpoints.
 */
import type { Express } from 'express';
import { logger } from '../utils/logger.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import { assertSafeProxyUrl } from '../utils/ssrfGuard.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import { CHROME_UA, curlGetBuffer, decodeBasicHtmlEntities } from '../extractors/httpHelpers.ts';
import {
  fetchMovidyPageMetadata,
  findMovidyUrlByTitle,
  probeAvailableLanguages,
  resolveIndexedVodUrls,
  type MovidyPageMetadata,
} from '../extractors/bingetrixMovidy.ts';
import {
  fetchGnulaPageMetadata,
  findGnulaHdUrlByTitle,
  type GnulaPageMetadata,
} from '../extractors/gnulaHdExtractor.ts';
import { fetchTmdbJson, fetchTmdbTitleLogo, resolveLocalizedTmdbTitle } from '../services/tmdbService.ts';
import { getIndexedCatalogEntriesSnapshot } from '../services/catalogRefreshService.ts';
import type { IndexedCatalogEntry } from '../services/catalogRefreshHelpers/catalogIndexAndScoring.ts';
import { filterTmdbValidSeasons } from './catalog/tvDetailsHandler.ts';

import {
  decodeSubtitleBufferAsync,
  searchAggregatedSubtitles,
  type NormalizedSubtitleTrack,
} from '../services/subtitleAggregator.ts';
import { extractClipboxDirectStreams } from '../extractors/clipboxDirectExtractor.ts';

const subtitleSearchCache = new LruTtlCache<string, { tracks: NormalizedSubtitleTrack[]; ts: number }>(
  250,
  15 * 60 * 1000
);
const richDetailsCache = new LruTtlCache<string, { details: Record<string, unknown>; ts: number }>(
  350,
  30 * 60 * 1000
);

export async function fetchAndCacheSubtitles(
  tmdbId: string,
  season = 0,
  episode = 0,
  timeoutMs = 5500,
  extraOpts?: {
    imdbId?: string;
    title?: string;
    origTitle?: string;
    year?: string;
    mediaType?: 'movie' | 'tv';
  }
): Promise<NormalizedSubtitleTrack[]> {
  const cleanId = String(tmdbId || '').replace(/\D/g, '');
  const cleanImdb = /^tt\d{5,}$/i.test(String(extraOpts?.imdbId || '').trim())
    ? String(extraOpts?.imdbId || '').trim()
    : '';
  const cleanTitle = String(extraOpts?.title || '').trim();
  const cleanOrigTitle = String(extraOpts?.origTitle || '').trim();
  const cleanYear = String(extraOpts?.year || '').replace(/\D/g, '').slice(0, 4);
  if (!cleanId && !cleanImdb && !cleanTitle && !cleanOrigTitle) return [];

  const mediaType: 'movie' | 'tv' =
    extraOpts?.mediaType === 'tv' || (season > 0 && episode > 0) ? 'tv' : 'movie';
  const cacheKey = `${
    cleanId || cleanImdb || (cleanOrigTitle || cleanTitle).toLowerCase()
  }|${mediaType}|${season}|${episode}|${cleanYear}`;
  const cached = subtitleSearchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 15 * 60 * 1000) {
    return cached.tracks;
  }

  try {
    const clipboxCapTask = cleanId
      ? Promise.race([
          extractClipboxDirectStreams({
            tmdbId: cleanId,
            mediaType,
            season: season || 1,
            episode: episode || 1,
            skipStreamProbe: true,
          })
            .then((r) => r.subtitles)
            .catch((): NormalizedSubtitleTrack[] => []),
          new Promise<NormalizedSubtitleTrack[]>((resolve) => setTimeout(() => resolve([]), 2200)),
        ])
      : Promise.resolve<NormalizedSubtitleTrack[]>([]);

    const [clipboxSubs, aggregatedSubs] = await Promise.all([
      clipboxCapTask,
      searchAggregatedSubtitles({
        tmdbId: cleanId || undefined,
        imdbId: cleanImdb || undefined,
        title: cleanTitle || undefined,
        origTitle: cleanOrigTitle || undefined,
        year: cleanYear || undefined,
        mediaType,
        season,
        episode,
        timeoutMs,
      }),
    ]);

    const merged: NormalizedSubtitleTrack[] = [];
    const seen = new Set<string>();
    for (const track of [...clipboxSubs, ...aggregatedSubs]) {
      if (!track?.url || seen.has(track.url)) continue;
      seen.add(track.url);
      merged.push(track);
      if (merged.length >= 16) break;
    }

    if (merged.length > 0) {
      subtitleSearchCache.set(cacheKey, { tracks: merged, ts: Date.now() });
    }
    return merged;
  } catch {
    return [];
  }
}

export interface DetailsAndSubtitlesDeps {
  resolveTmdbIdByTitle: (
    title: string,
    mediaType: 'movie' | 'tv',
    expectedYear?: string
  ) => Promise<number | null>;
  extractLocalizedTmdbTitleHints: (tmJson: any) => string[];
}

export function registerDetailsAndSubtitlesRoutes(
  app: Express,
  deps: DetailsAndSubtitlesDeps
): void {
  const { resolveTmdbIdByTitle, extractLocalizedTmdbTitleHints } = deps;

  app.get('/api/catalog/details/:mediaType/:tmdbId', async (req, res) => {
    try {
      let effectiveMediaType: 'movie' | 'tv' = req.params.mediaType === 'tv' ? 'tv' : 'movie';
      let cleanId = String(req.params.tmdbId || '').replace(/\D/g, '');
      const titleHint = String(req.query.title || '').trim();
      const movidyUrlHint = String(req.query.movidyUrl || '').trim();
      const gnulaUrlHint = String(req.query.gnulaUrl || '').trim();
      const force = String(req.query.force || req.query.forceSpanish || '') === '1';

      const rawYearQuery = String(req.query.year || '').trim();
      const parenYearMatch = titleHint.match(/\(((?:19|20)\d{2})\)/);
      const explicitYearHint = /^(?:19|20)\d{2}$/.test(rawYearQuery)
        ? rawYearQuery
        : parenYearMatch
        ? parenYearMatch[1]
        : '';
      const cleanTitleHint = titleHint.replace(/\s*\((?:19|20)\d{2}\)\s*/g, ' ').replace(/\s+/g, ' ').trim();

      let movidyMeta: MovidyPageMetadata | null = null;
      if ((!cleanId || cleanId === '0') && movidyUrlHint) {
        movidyMeta = await fetchMovidyPageMetadata(movidyUrlHint);
      }
      let gnulaMeta: GnulaPageMetadata | null = null;
      if ((!cleanId || cleanId === '0') && gnulaUrlHint) {
        gnulaMeta = await fetchGnulaPageMetadata(gnulaUrlHint);
      }

      if (!cleanId || cleanId === '0') {
        if (movidyMeta || gnulaMeta) {
          if (movidyMeta?.isTvShow || gnulaMeta?.isTvShow) {
            effectiveMediaType = 'tv';
          } else if ((gnulaMeta && !gnulaMeta.isTvShow) || (movidyMeta && !movidyMeta.isTvShow)) {
            effectiveMediaType = 'movie';
          }
        }
        const lookupTitles = Array.from(
          new Set(
            [movidyMeta?.cleanTitle, gnulaMeta?.cleanTitle, gnulaMeta?.origTitle, cleanTitleHint, titleHint]
              .map((t) => String(t || '').trim())
              .filter(Boolean)
          )
        );
        const lookupYear = movidyMeta?.year || gnulaMeta?.year || explicitYearHint || undefined;
        for (const candidateTitle of lookupTitles) {
          const resolved = await resolveTmdbIdByTitle(candidateTitle, effectiveMediaType, lookupYear);
          if (resolved) {
            cleanId = String(resolved);
            break;
          }
          const altType: 'movie' | 'tv' = effectiveMediaType === 'tv' ? 'movie' : 'tv';
          const altResolved = await resolveTmdbIdByTitle(candidateTitle, altType, lookupYear);
          if (altResolved) {
            cleanId = String(altResolved);
            effectiveMediaType = altType;
            break;
          }
        }
      }

      const withDetailsTimeout = async <T>(p: Promise<T>, ms: number, fallback: T): Promise<T> => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          return await Promise.race([
            p.catch(() => fallback),
            new Promise<T>((resolve) => {
              timer = setTimeout(() => resolve(fallback), Math.max(1, ms));
              timer.unref?.();
            }),
          ]);
        } finally {
          if (timer) clearTimeout(timer);
        }
      };

      const buildIntegrationFallbackDetails = async (targetCacheKey?: string) => {
        const lookupTitle = cleanTitleHint || titleHint;
        const seededUrls = resolveIndexedVodUrls({
          mediaType: effectiveMediaType,
          tmdbId: cleanId && cleanId !== '0' ? cleanId : undefined,
          titleHints: [lookupTitle, titleHint].filter(Boolean),
          movidyUrl: movidyUrlHint || undefined,
          gnulaUrl: gnulaUrlHint || undefined,
        });
        let resolvedMovidyUrl = seededUrls.movidyUrl || movidyUrlHint;
        let resolvedGnulaUrl = seededUrls.gnulaUrl || gnulaUrlHint;

        if (lookupTitle && (!resolvedMovidyUrl || !resolvedGnulaUrl)) {
          const [foundMv, foundGn] = await Promise.all([
            resolvedMovidyUrl
              ? Promise.resolve(resolvedMovidyUrl)
              : withDetailsTimeout(
                  findMovidyUrlByTitle(lookupTitle, explicitYearHint || undefined, {
                    titleHints: [lookupTitle, titleHint].filter(Boolean),
                    expectedMediaType: effectiveMediaType,
                  }),
                  1800,
                  ''
                ),
            resolvedGnulaUrl
              ? Promise.resolve(resolvedGnulaUrl)
              : withDetailsTimeout(
                  findGnulaHdUrlByTitle([lookupTitle, titleHint].filter(Boolean), explicitYearHint || undefined, {
                    titleHints: [lookupTitle, titleHint].filter(Boolean),
                    expectedMediaType: effectiveMediaType,
                  }),
                  1800,
                  ''
                ),
          ]);
          if (!resolvedMovidyUrl && foundMv) resolvedMovidyUrl = foundMv;
          if (!resolvedGnulaUrl && foundGn) resolvedGnulaUrl = foundGn;
        }

        const initialHints = Array.from(
          new Set(
            [movidyMeta?.cleanTitle, gnulaMeta?.cleanTitle, gnulaMeta?.origTitle, cleanTitleHint, titleHint]
              .map((t) => String(t || '').trim())
              .filter(Boolean)
          )
        );
        const [fetchedMvMeta, fetchedGnMeta, availableLanguages] = await Promise.all([
          !movidyMeta && resolvedMovidyUrl
            ? withDetailsTimeout(fetchMovidyPageMetadata(resolvedMovidyUrl), 2000, null)
            : Promise.resolve(movidyMeta),
          !gnulaMeta && resolvedGnulaUrl
            ? withDetailsTimeout(fetchGnulaPageMetadata(resolvedGnulaUrl), 2000, null)
            : Promise.resolve(gnulaMeta),
          withDetailsTimeout(
            probeAvailableLanguages({
              tmdbId: cleanId && cleanId !== '0' ? cleanId : '',
              mediaType: effectiveMediaType,
              season: effectiveMediaType === 'tv' ? 1 : undefined,
              episode: effectiveMediaType === 'tv' ? 1 : undefined,
              titleHints: initialHints,
              movidyUrl: resolvedMovidyUrl || undefined,
              gnulaUrl: resolvedGnulaUrl || undefined,
              yearHint: movidyMeta?.year || gnulaMeta?.year || explicitYearHint || undefined,
              force,
            }),
            force ? 4000 : 3200,
            [] as ('ES' | 'LAT' | 'VOSE' | 'EN')[]
          ),
        ]);
        movidyMeta = fetchedMvMeta;
        gnulaMeta = fetchedGnMeta;
        if (movidyMeta?.isTvShow || gnulaMeta?.isTvShow) {
          effectiveMediaType = 'tv';
        }
        const metaYear = movidyMeta?.year || gnulaMeta?.year || explicitYearHint || '';
        const metaTitle = movidyMeta?.cleanTitle || gnulaMeta?.cleanTitle || titleHint;
        const numericTmdb = cleanId && cleanId !== '0' ? Number(cleanId) : undefined;
        const fallbackDetailsPayload = {
          tmdbId: numericTmdb,
          mediaType: effectiveMediaType,
          title: decodeBasicHtmlEntities(titleHint || metaTitle || 'Película'),
          originalTitle: decodeBasicHtmlEntities(gnulaMeta?.origTitle || metaTitle || '') || undefined,
          year: metaYear || 'HD',
          rating: gnulaMeta?.rating || '',
          runtimeText: movidyMeta?.durationText || gnulaMeta?.durationText || undefined,
          genres: (gnulaMeta?.genres || []).map((g) => decodeBasicHtmlEntities(g)),
          overview: decodeBasicHtmlEntities(movidyMeta?.overview || gnulaMeta?.overview || ''),
          poster: gnulaMeta?.poster
            ? gnulaMeta.poster.startsWith('/api/img-proxy')
              ? gnulaMeta.poster
              : `/api/img-proxy?url=${encodeURIComponent(gnulaMeta.poster)}`
            : '',
          backdrop: gnulaMeta?.backdrop
            ? gnulaMeta.backdrop.startsWith('/api/img-proxy')
              ? gnulaMeta.backdrop
              : `/api/img-proxy?url=${encodeURIComponent(gnulaMeta.backdrop)}`
            : '',
          directorOrCreator: decodeBasicHtmlEntities(movidyMeta?.director || gnulaMeta?.director || '') || undefined,
          watchProviders: [],
          availableLanguages,
          cast: movidyMeta?.cast || [],
          similar: [],
          ...(resolvedMovidyUrl ? { movidyUrl: resolvedMovidyUrl } : {}),
          ...(resolvedGnulaUrl ? { gnulaUrl: resolvedGnulaUrl } : {}),
        };
        if (
          targetCacheKey &&
          (availableLanguages.length > 0 || resolvedMovidyUrl || resolvedGnulaUrl || movidyMeta || gnulaMeta)
        ) {
          richDetailsCache.set(targetCacheKey, { details: fallbackDetailsPayload, ts: Date.now() });
        }
        return fallbackDetailsPayload;
      };

      const langParam = String(req.query.lang || 'es').toLowerCase() === 'en' ? 'en-US' : 'es-ES';
      if ((!cleanId || cleanId === '0') && (movidyMeta || gnulaMeta || cleanTitleHint)) {
        const fbKey = `v9-fb|${effectiveMediaType}|${(cleanTitleHint || movidyUrlHint || gnulaUrlHint).toLowerCase()}|${explicitYearHint}|${langParam}`;
        const cachedFb = !force ? richDetailsCache.get(fbKey) : undefined;
        if (cachedFb && Date.now() - cachedFb.ts < 10 * 60 * 1000) {
          return res.json({ success: true, details: cachedFb.details });
        }
        const details = await buildIntegrationFallbackDetails(fbKey);
        return res.json({ success: true, details });
      }

      if (!cleanId || cleanId === '0') return res.status(400).json({ success: false });

      const cacheKey = `v9|${effectiveMediaType}|${cleanId}|${langParam}`;
      const cached = !force ? richDetailsCache.get(cacheKey) : undefined;
      if (cached && Date.now() - cached.ts < 10 * 60 * 1000) {
        return res.json({ success: true, details: cached.details });
      }

      // Look up indexed audio for both movies and TV while metadata is in flight.
      const indexedAudioPromise = !force
        ? new Promise<('ES' | 'LAT' | 'VOSE' | 'EN')[]>((resolve) => {
            const timer = setTimeout(() => resolve([]), 220);
            loadPersistedVodOptionTree({
              mediaType: effectiveMediaType,
              tmdbId: cleanId,
              ...(effectiveMediaType === 'tv' ? { season: 1, episode: 1 } : {}),
            })
              .then((tree) => {
                const langs = tree.availableLanguages.filter(
                  (code): code is 'ES' | 'LAT' | 'VOSE' | 'EN' =>
                    (code === 'ES' || code === 'LAT' || code === 'VOSE' || code === 'EN') &&
                    tree.optionsByLanguage[code].some(
                      (opt) => opt.healthy && !opt.quarantined && Date.now() - opt.updatedAt < 5 * 60_000
                    )
                );
                clearTimeout(timer);
                resolve(langs);
              })
              .catch(() => {
                clearTimeout(timer);
                resolve([]);
              });
          })
        : Promise.resolve([] as ('ES' | 'LAT' | 'VOSE' | 'EN')[]);

      const preIndexedUrls = resolveIndexedVodUrls({
        mediaType: effectiveMediaType,
        tmdbId: cleanId,
        titleHints: [cleanTitleHint, titleHint].filter(Boolean),
        movidyUrl: movidyUrlHint || undefined,
        gnulaUrl: gnulaUrlHint || undefined,
      });

      const titleLogoEarlyPromise = fetchTmdbTitleLogo(
        Number(cleanId),
        effectiveMediaType,
        req.query.lang === 'en' ? 'en' : 'es'
      ).catch(() => null);

      const data = await fetchTmdbJson<any>(
        `/${effectiveMediaType}/${cleanId}`,
        {
          language: langParam,
          append_to_response:
            'videos,credits,recommendations,watch/providers,external_ids,translations,alternative_titles',
        },
        15 * 60 * 1000
      ).catch(() => null);
      if (!data) {
        if (cleanTitleHint || movidyUrlHint || gnulaUrlHint) {
          const fallbackDetails = await buildIntegrationFallbackDetails(cacheKey);
          return res.json({ success: true, details: fallbackDetails });
        }
        return res.status(404).json({ success: false });
      }

      const esWp = data?.['watch/providers']?.results?.ES;
      const rawProviderEntries: any[] = [
        ...(Array.isArray(esWp?.flatrate) ? esWp.flatrate : []),
        ...(Array.isArray(esWp?.ads) ? esWp.ads : []),
        ...(Array.isArray(esWp?.free) ? esWp.free : []),
      ];
      const watchProviders = Array.from(
        new Set(
          rawProviderEntries
            .map((p) => {
              const n = String(p?.provider_name || '').trim();
              if (/netflix/i.test(n)) return 'Netflix';
              if (/hbo|max/i.test(n)) return 'HBO Max';
              if (/disney/i.test(n)) return 'Disney+';
              if (/prime video|amazon/i.test(n)) return 'Prime Video';
              if (/apple tv/i.test(n)) return 'Apple TV+';
              if (/movistar/i.test(n)) return 'Movistar+';
              if (/skyshowtime/i.test(n)) return 'SkyShowtime';
              if (/filmin/i.test(n)) return 'Filmin';
              if (/crunchyroll/i.test(n)) return 'Crunchyroll';
              if (/animebox/i.test(n)) return 'AnimeBox';
              return '';
            })
            .filter(Boolean)
        )
      );

      const originalTitle = data.original_title || data.original_name || '';
      const rawReleaseDate = String(data.release_date || data.first_air_date || '').trim();
      const tmdbYear = rawReleaseDate.split('-')[0] || '';

      const rawCast: any[] = Array.isArray(data?.credits?.cast) ? data.credits.cast : [];
      const rawCrew: any[] = Array.isArray(data?.credits?.crew) ? data.credits.crew : [];
      const director =
        effectiveMediaType === 'movie'
          ? rawCrew.find((c) => c.job === 'Director')?.name
          : Array.isArray(data?.created_by) && data.created_by[0]?.name
          ? data.created_by[0].name
          : undefined;

      const runtimeMin =
        effectiveMediaType === 'movie'
          ? Number(data?.runtime || 0)
          : Number(data?.episode_run_time?.[0] || 0);
      const validSeasonsCount =
        effectiveMediaType === 'tv' && Array.isArray(data?.seasons)
          ? filterTmdbValidSeasons(data.seasons, {
              lastAiredSeason: Number(data?.last_episode_to_air?.season_number || 0),
              nextAirSeason: Number(data?.next_episode_to_air?.season_number || 0),
            }).length
          : Number(data?.number_of_seasons || 1);
      const runtimeText =
        effectiveMediaType === 'tv'
          ? `${validSeasonsCount || Number(data?.number_of_seasons || 1)} temp · ${Number(data?.number_of_episodes || 0)} eps`
          : runtimeMin > 0
          ? `${Math.floor(runtimeMin / 60)}h ${runtimeMin % 60}m`
          : undefined;

      const tmdbImdbId = data?.imdb_id || data?.external_ids?.imdb_id || null;
      const altLocalizedTitles = extractLocalizedTmdbTitleHints(data);
      const allTitleHints = Array.from(
        new Set([data.title || data.name || '', originalTitle, titleHint, ...altLocalizedTitles].filter(Boolean))
      );
      const resolvedIndexedUrls = resolveIndexedVodUrls({
        mediaType: effectiveMediaType,
        tmdbId: cleanId,
        titleHints: allTitleHints,
        movidyUrl: preIndexedUrls.movidyUrl || movidyUrlHint || undefined,
        gnulaUrl: preIndexedUrls.gnulaUrl || gnulaUrlHint || undefined,
      });

      const knownAudio = await indexedAudioPromise;
      const localizedTitlePromise = resolveLocalizedTmdbTitle({
        tmdbId: Number(cleanId),
        mediaType: effectiveMediaType,
        currentTitle: data.title || data.name || '',
        originalTitle,
        lang: langParam,
      }).catch(() => ({
        title: data.title || data.name || '',
        overview: data.overview || '',
      }));

      const probeWithCleanup = () =>
        new Promise<('ES' | 'LAT' | 'VOSE' | 'EN')[]>((resolve) => {
          const timer = setTimeout(() => resolve([]), force ? 5200 : 4500);
          probeAvailableLanguages({
            tmdbId: cleanId,
            imdbId: tmdbImdbId,
            mediaType: effectiveMediaType,
            season: effectiveMediaType === 'tv' ? 1 : undefined,
            episode: effectiveMediaType === 'tv' ? 1 : undefined,
            titleHints: allTitleHints,
            movidyUrl: resolvedIndexedUrls.movidyUrl || undefined,
            gnulaUrl: resolvedIndexedUrls.gnulaUrl || undefined,
            vestUrl: String(req.query.vestUrl || '').trim() || undefined,
            yearHint: tmdbYear || undefined,
            directorHint: director || undefined,
            runtimeMinHint: runtimeMin || undefined,
            force,
          })
            .then((langs) => {
              clearTimeout(timer);
              resolve(langs);
            })
            .catch(() => {
              clearTimeout(timer);
              resolve([]);
            });
        });

      const [localizedTitleData, allVideosResolved, probedLanguages, titleLogoUrl] = await Promise.all([
        localizedTitlePromise,
        (async () => {
          let vids: any[] = Array.isArray(data?.videos?.results) ? data.videos.results : [];
          if (vids.length === 0 && langParam !== 'en-US') {
            const enJson = await fetchTmdbJson<any>(
              `/${effectiveMediaType}/${cleanId}/videos`,
              { language: 'en-US' },
              15 * 60 * 1000
            ).catch(() => null);
            vids = Array.isArray(enJson?.results) ? enJson.results : [];
          }
          return vids;
        })(),
        knownAudio.length ? Promise.resolve(knownAudio) : probeWithCleanup(),
        titleLogoEarlyPromise,
      ]);
      const primaryTitle = localizedTitleData.title || titleHint || 'Título';

      const origLang = String(data?.original_language || '').toLowerCase();
      const origCountries: string[] = Array.isArray(data?.origin_country)
        ? data.origin_country
        : [];
      const isSpanishNative = origLang === 'es' || origCountries.includes('ES');

      // Catalog metadata alone is not evidence that an audio option exists.
      const availableLanguages: ('ES' | 'LAT' | 'VOSE' | 'EN')[] = probedLanguages;

      const ytVideos = allVideosResolved.filter((v) => v && v.site === 'YouTube' && v.key);
      const officialTrailer =
        ytVideos.find((v) => v.type === 'Trailer' && v.official) ||
        ytVideos.find((v) => v.type === 'Trailer') ||
        ytVideos.find((v) => v.type === 'Teaser') ||
        ytVideos[0];

      const recs: any[] = Array.isArray(data?.recommendations?.results)
        ? data.recommendations.results
        : [];

      const details = {
        tmdbId: Number(cleanId),
        mediaType: effectiveMediaType,
        title: decodeBasicHtmlEntities(primaryTitle),
        originalTitle: decodeBasicHtmlEntities(originalTitle),
        tagline: data.tagline ? decodeBasicHtmlEntities(String(data.tagline)) : undefined,
        year: tmdbYear || 'HD',
        releaseDate: rawReleaseDate || undefined,
        rating: data.vote_average ? Number(data.vote_average).toFixed(1) : '',
        runtimeText,
        genres: (Array.isArray(data?.genres) ? data.genres : [])
          .map((g: any) => decodeBasicHtmlEntities(String(g?.name || '')))
          .filter(Boolean)
          .slice(0, 4),
        overview: decodeBasicHtmlEntities(localizedTitleData.overview || data.overview || ''),
        poster: data.poster_path ? `https://image.tmdb.org/t/p/w500${data.poster_path}` : '',
        backdrop: data.backdrop_path ? `https://image.tmdb.org/t/p/w1280${data.backdrop_path}` : '',
        logoUrl: titleLogoUrl || undefined,
        trailerKey: officialTrailer?.key || undefined,
        directorOrCreator: director ? decodeBasicHtmlEntities(String(director)) : undefined,
        cast: rawCast.slice(0, 10).map((c) => ({
          id: c.id,
          name: decodeBasicHtmlEntities(String(c.name || '')),
          character: decodeBasicHtmlEntities(String(c.character || '')),
          photo: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : undefined,
        })),
        similar: recs
          .filter((item) => item && item.id && (item.poster_path || item.backdrop_path))
          .slice(0, 8)
          .map((item) => ({
            id: `${effectiveMediaType}-${item.id}`,
            tmdbId: item.id,
            mediaType: effectiveMediaType,
            title: decodeBasicHtmlEntities(item.title || item.name || 'Título'),
            originalTitle: decodeBasicHtmlEntities(item.original_title || item.original_name || ''),
            year: String(item.release_date || item.first_air_date || '').split('-')[0] || 'HD',
            releaseDate: String(item.release_date || item.first_air_date || '').trim() || undefined,
            rating: item.vote_average ? Number(item.vote_average).toFixed(1) : '',
            overview: decodeBasicHtmlEntities(item.overview || ''),
            poster: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : '',
            backdrop: item.backdrop_path ? `https://image.tmdb.org/t/p/w780${item.backdrop_path}` : '',
            bingetrixUrl: effectiveMediaType === 'movie' ? `https://bingetrix.sc/watch/${item.id}` : undefined,
            languages: ['Español', 'VOSE'],
          })),
        availableLanguages,
        watchProviders,
        ...(resolvedIndexedUrls.movidyUrl ? { movidyUrl: resolvedIndexedUrls.movidyUrl } : {}),
        ...(resolvedIndexedUrls.gnulaUrl ? { gnulaUrl: resolvedIndexedUrls.gnulaUrl } : {}),
      };

      if (availableLanguages.length > 0 && !knownAudio.length) {
        richDetailsCache.set(cacheKey, { details, ts: Date.now() });
      }
      res.json({ success: true, details });
    } catch (err) {
      logger.warn({ err, mediaType: req.params.mediaType, tmdbId: req.params.tmdbId }, 'rich_details_error');
      res.status(500).json({ success: false });
    }
  });

  app.get('/api/subtitles/search', async (req, res) => {
    try {
      const tmdbId = String(req.query.tmdbId || '').replace(/\D/g, '');
      const rawImdb = String(req.query.imdbId || '').trim();
      const imdbId = /^tt\d{5,}$/i.test(rawImdb) ? rawImdb : '';
      const title = String(req.query.title || '').trim();
      const origTitle = String(req.query.origTitle || '').trim();
      const year = String(req.query.year || '').replace(/\D/g, '').slice(0, 4);
      const mediaType =
        String(req.query.mediaType || '').toLowerCase() === 'tv' ? 'tv' : 'movie';
      if (!tmdbId && !imdbId && !title && !origTitle) return res.json({ success: true, tracks: [] });
      const season = parseInt(String(req.query.season || '0'), 10) || 0;
      const episode = parseInt(String(req.query.episode || '0'), 10) || 0;

      const prioritized = await fetchAndCacheSubtitles(tmdbId, season, episode, 5800, {
        imdbId: imdbId || undefined,
        title: title || undefined,
        origTitle: origTitle || undefined,
        year: year || undefined,
        mediaType,
      });
      res.json({ success: true, tracks: prioritized });
    } catch {
      res.json({ success: true, tracks: [] });
    }
  });

  app.get('/api/subtitles/proxy', async (req, res) => {
    const rawUrl = String(req.query.url || '');
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return res.status(400).send('');
    try {
      await assertSafeProxyUrl(rawUrl);
    } catch {
      return res.status(403).send('');
    }
    try {
      let rawBuf: Buffer | null = null;
      try {
        const r = await streamingFetch(rawUrl, {
          headers: { 'User-Agent': CHROME_UA, Accept: '*/*' },
          timeoutMs: 5500,
        });
        if (r.ok) {
          const ab = await r.arrayBuffer();
          if (ab.byteLength > 0 && ab.byteLength <= 5 * 1024 * 1024) {
            rawBuf = Buffer.from(ab);
          }
        }
      } catch {
        // fallback to curl binary fetch below
      }
      if (!rawBuf || rawBuf.length === 0) {
        const curled = await curlGetBuffer(rawUrl, { 'User-Agent': CHROME_UA }, 7).catch(() =>
          Buffer.alloc(0)
        );
        if (curled.length > 0 && curled.length <= 5 * 1024 * 1024) {
          rawBuf = curled;
        }
      }
      if (!rawBuf || rawBuf.length === 0) return res.status(404).send('');
      const txt = await decodeSubtitleBufferAsync(rawBuf, rawUrl);
      if (!txt || /^<!doctype|^<html/i.test(txt)) return res.status(404).send('');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(txt);
    } catch {
      res.status(502).send('');
    }
  });

  const subtitleTranslationCache = new LruTtlCache<string, string[]>(600, 6 * 60 * 60 * 1000);

  app.post('/api/subtitles/translate', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      lines?: unknown;
      targetLang?: unknown;
    };
    const rawLines = Array.isArray(body.lines)
      ? body.lines
          .slice(0, 120)
          .map((l) => String(l ?? '').trim().slice(0, 420))
      : [];
    const targetLangRaw = String(body.targetLang || 'es').trim().toLowerCase();
    const tl = targetLangRaw === 'ca' ? 'ca' : targetLangRaw === 'en' ? 'en' : 'es';

    if (rawLines.length === 0) {
      return res.status(400).json({ success: false, error: 'lines required' });
    }

    const cacheKey = `${tl}:${rawLines.join('\u241e').slice(0, 1800)}`;
    const cached = subtitleTranslationCache.get(cacheKey);
    if (cached) {
      return res.json({ success: true, translatedLines: cached, cached: true });
    }

    try {
      const SEP = ' ||| ';
      const chunks: string[][] = [];
      for (let i = 0; i < rawLines.length; i += 20) {
        chunks.push(rawLines.slice(i, i + 20));
      }

      const translatedAll: string[] = [];
      for (const chunk of chunks) {
        const joined = chunk.map((l) => l.replace(/\|\|\|/g, '/')).join(SEP);
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
          tl
        )}&dt=t&q=${encodeURIComponent(joined)}`;
        const resp = await streamingFetch(url, {
          headers: { 'User-Agent': CHROME_UA },
          timeoutMs: 6500,
        }).catch(() => null);

        if (!resp || !resp.ok) {
          translatedAll.push(...chunk);
          continue;
        }
        const json = (await resp.json().catch(() => null)) as unknown;
        const segments = Array.isArray(json) && Array.isArray(json[0]) ? (json[0] as unknown[]) : [];
        const rebuilt = segments
          .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
          .join('');
        const split = rebuilt.split(/\s*\|\|\|\s*/);
        for (let idx = 0; idx < chunk.length; idx++) {
          translatedAll.push((split[idx] || chunk[idx]).trim());
        }
      }

      subtitleTranslationCache.set(cacheKey, translatedAll);
      return res.json({ success: true, translatedLines: translatedAll, cached: false });
    } catch (err) {
      logger.debug({ err }, 'subtitle_translate_error');
      return res.json({ success: true, translatedLines: rawLines, fallback: true });
    }
  });

  // Fast, dedicated trailers feed for the TikTok-style vertical reel player.
  // Never triggers Movidy/Gnula/Vest audio probing; fetches only lightweight TMDB /videos lists.
  const trailersPageCache = new LruTtlCache<string, { items: Array<Record<string, unknown>>; hasMore: boolean; page: number }>(
    120,
    20 * 60 * 1000
  );
  const trailersVideoCache = new LruTtlCache<string, string[]>(600, 60 * 60 * 1000);

  const TMDB_MOVIE_GENRES: Record<number, string> = {
    28: 'Acción',
    12: 'Aventura',
    16: 'Animación',
    35: 'Comedia',
    80: 'Crimen',
    99: 'Documental',
    18: 'Drama',
    10751: 'Familia',
    14: 'Fantasía',
    36: 'Historia',
    27: 'Terror',
    10402: 'Música',
    9648: 'Misterio',
    10749: 'Romance',
    878: 'Sci-Fi',
    53: 'Suspense',
    10752: 'Bélica',
    37: 'Western',
  };
  const TMDB_TV_GENRES: Record<number, string> = {
    10759: 'Acción y Aventura',
    16: 'Animación',
    35: 'Comedia',
    80: 'Crimen',
    99: 'Documental',
    18: 'Drama',
    10751: 'Familia',
    10762: 'Infantil',
    9648: 'Misterio',
    10765: 'Sci-Fi y Fantasía',
    10768: 'Guerra',
    37: 'Western',
  };
  const TMDB_EN_GENRES: Record<number, string> = {
    28: 'Action',
    12: 'Adventure',
    16: 'Animation',
    35: 'Comedy',
    80: 'Crime',
    99: 'Documentary',
    18: 'Drama',
    10751: 'Family',
    14: 'Fantasy',
    36: 'History',
    27: 'Horror',
    9648: 'Mystery',
    10749: 'Romance',
    878: 'Sci-Fi',
    53: 'Thriller',
    10752: 'War',
    37: 'Western',
    10759: 'Action & Adventure',
    10765: 'Sci-Fi & Fantasy',
  };

  interface TmdbListEntry {
    id?: number;
    media_type?: string;
    title?: string;
    name?: string;
    original_title?: string;
    original_name?: string;
    overview?: string;
    poster_path?: string | null;
    backdrop_path?: string | null;
    release_date?: string;
    first_air_date?: string;
    vote_average?: number;
    genre_ids?: number[];
  }

  interface TmdbVideoEntry {
    site?: string;
    key?: string;
    type?: string;
    official?: boolean;
    iso_639_1?: string;
  }

  const pickOrderedYoutubeKeys = (videos: TmdbVideoEntry[]): string[] => {
    const valid = videos.filter(
      (v) => v && v.site === 'YouTube' && typeof v.key === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(v.key)
    );
    const score = (v: TmdbVideoEntry): number => {
      const typeScore =
        v.type === 'Trailer' ? 40 : v.type === 'Teaser' ? 28 : v.type === 'Clip' ? 14 : 4;
      const officialScore = v.official ? 10 : 0;
      const langScore = v.iso_639_1 === 'es' ? 6 : v.iso_639_1 === 'en' ? 3 : 0;
      return typeScore + officialScore + langScore;
    };
    const seen = new Set<string>();
    return [...valid]
      .sort((a, b) => score(b) - score(a))
      .map((v) => String(v.key))
      .filter((key) => {
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 4);
  };

  const fetchYoutubeKeysForItem = async (
    mediaType: 'movie' | 'tv',
    tmdbId: number,
    tmdbLang: string
  ): Promise<string[]> => {
    const cacheKey = `${mediaType}:${tmdbId}:${tmdbLang}`;
    const cached = trailersVideoCache.get(cacheKey);
    if (cached) return cached;

    let keys: string[] = [];
    const primary = await fetchTmdbJson<{ results?: TmdbVideoEntry[] }>(
      `/${mediaType}/${tmdbId}/videos`,
      { language: tmdbLang },
      60 * 60 * 1000
    ).catch(() => null);
    if (Array.isArray(primary?.results)) {
      keys = pickOrderedYoutubeKeys(primary.results);
    }

    if (keys.length < 2 && tmdbLang !== 'en-US') {
      const english = await fetchTmdbJson<{ results?: TmdbVideoEntry[] }>(
        `/${mediaType}/${tmdbId}/videos`,
        { language: 'en-US' },
        60 * 60 * 1000
      ).catch(() => null);
      if (Array.isArray(english?.results)) {
        const merged = new Set([...keys, ...pickOrderedYoutubeKeys(english.results)]);
        keys = Array.from(merged).slice(0, 4);
      }
    }

    trailersVideoCache.set(cacheKey, keys);
    return keys;
  };

  const YOUTUBE_TRAILER_REJECT_RE =
    /\b(reaction|reaccion|reacción|review|reseña|critica|crítica|explained|explicado|ending explained|final explicado|resumen|recap|full movie|pelicula completa|película completa|gameplay|walkthrough|soundtrack|ost\b|album|parody|parodia|podcast|interview|entrevista|behind the scenes|detras de camaras|detrás de cámaras|making of|breakdown|easter eggs|pitch meeting|honest trailer|shorts|#shorts|edits?|amv|fan\s*made|concept trailer|fake trailer)\b/i;

  const OFFICIAL_CHANNEL_RE =
    /\b(marvel|warner|sony|universal|disney|netflix|hbo|max|prime video|amazon|paramount|a24|lionsgate|apple tv|20th century|pixar|dreamworks|focus features|searchlight|mgm|peacock|hulu|star\+|movistar|atresmedia|rtve|sensacine|rotten tomatoes|ign|trailers|pictures|studios|entertainment)\b/i;

  const parseYtDurationSec = (raw: string): number => {
    const parts = String(raw || '')
      .trim()
      .split(':')
      .map((p) => Number.parseInt(p, 10))
      .filter((n) => Number.isFinite(n) && n >= 0);
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 0;
  };

  const normalizeSearchToken = (value: string): string =>
    String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const scoreYoutubeTrailerCandidate = (
    videoTitle: string,
    queryTitle: string,
    channel: string,
    durationSec: number
  ): number => {
    if (YOUTUBE_TRAILER_REJECT_RE.test(videoTitle)) return -1;
    if (durationSec > 0 && (durationSec < 20 || durationSec > 390)) return -1;
    let score = 10;
    const lowerTitle = videoTitle.toLowerCase();
    if (/\b(official trailer|tráiler oficial|trailer oficial|final trailer)\b/i.test(lowerTitle)) {
      score += 40;
    } else if (/\b(trailer|tráiler)\b/i.test(lowerTitle)) {
      score += 28;
    } else if (/\b(teaser|avance|promo)\b/i.test(lowerTitle)) {
      score += 18;
    }
    if (/\b(official|oficial|hd|4k)\b/i.test(lowerTitle)) score += 8;
    if (OFFICIAL_CHANNEL_RE.test(channel)) score += 16;
    if (durationSec >= 40 && durationSec <= 250) score += 10;

    const queryTokens = normalizeSearchToken(queryTitle)
      .split(' ')
      .filter((tok) => tok.length >= 3);
    if (queryTokens.length > 0) {
      const normVid = normalizeSearchToken(videoTitle);
      let matched = 0;
      for (const tok of queryTokens) {
        if (normVid.includes(tok)) matched += 1;
      }
      const ratio = matched / queryTokens.length;
      if (ratio === 0) return -1;
      score += Math.round(ratio * 25);
    }
    return score;
  };

  interface YtSearchRenderer {
    videoRenderer?: {
      videoId?: string;
      title?: { runs?: Array<{ text?: string }> };
      ownerText?: { runs?: Array<{ text?: string }> };
      longBylineText?: { runs?: Array<{ text?: string }> };
      lengthText?: { simpleText?: string };
    };
  }

  interface YtSearchPayload {
    contents?: {
      twoColumnSearchResultsRenderer?: {
        primaryContents?: {
          sectionListRenderer?: {
            contents?: Array<{
              itemSectionRenderer?: {
                contents?: YtSearchRenderer[];
              };
            }>;
          };
        };
      };
    };
  }

  const searchOfficialYoutubeTrailerKeys = async (opts: {
    title: string;
    originalTitle?: string;
    year?: string;
    mediaType: 'movie' | 'tv';
    lang: string;
  }): Promise<string[]> => {
    const cleanTitle = String(opts.title || opts.originalTitle || '').trim();
    if (!cleanTitle) return [];
    const normKey = normalizeSearchToken(cleanTitle);
    const cacheKey = `ytsearch:${opts.mediaType}:${normKey}:${opts.year || ''}:${opts.lang}`;
    const cached = trailersVideoCache.get(cacheKey);
    if (cached) return cached;

    const yearHint = /^\d{4}$/.test(String(opts.year || '')) ? ` ${opts.year}` : '';
    const mediaHint = opts.mediaType === 'tv' ? 'serie' : '';
    const trailerWord = opts.lang === 'en' ? 'official trailer' : 'trailer oficial';
    const query = `${cleanTitle}${yearHint} ${mediaHint} ${trailerWord}`.replace(/\s+/g, ' ').trim();

    try {
      const ytRes = await fetch(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=${opts.lang === 'en' ? 'en' : 'es'}`,
        {
          headers: {
            'User-Agent': CHROME_UA,
            'Accept-Language': opts.lang === 'en' ? 'en-US,en;q=0.9' : 'es-ES,es;q=0.9,en;q=0.8',
          },
          signal: AbortSignal.timeout(4500),
        }
      );
      if (!ytRes.ok) return [];
      const html = await ytRes.text();
      const initMatch = html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]+?\});<\/script>/);
      if (!initMatch) return [];
      const parsed = JSON.parse(initMatch[1]) as YtSearchPayload;
      const sections =
        parsed?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
          ?.contents || [];

      const scored: Array<{ id: string; score: number }> = [];
      const seen = new Set<string>();
      for (const sec of sections) {
        const items = sec?.itemSectionRenderer?.contents || [];
        for (const item of items) {
          const vr = item?.videoRenderer;
          const vid = String(vr?.videoId || '').trim();
          if (!/^[a-zA-Z0-9_-]{11}$/.test(vid) || seen.has(vid)) continue;
          seen.add(vid);
          const vTitle = vr?.title?.runs?.map((r) => r.text || '').join('') || '';
          const channel =
            vr?.ownerText?.runs?.[0]?.text || vr?.longBylineText?.runs?.[0]?.text || '';
          const durSec = parseYtDurationSec(vr?.lengthText?.simpleText || '');
          const sc = scoreYoutubeTrailerCandidate(vTitle, cleanTitle, channel, durSec);
          if (sc > 0) {
            scored.push({ id: vid, score: sc });
          }
          if (scored.length >= 12) break;
        }
        if (scored.length >= 12) break;
      }

      scored.sort((a, b) => b.score - a.score);
      const keys = scored.slice(0, 3).map((s) => s.id);
      if (keys.length > 0) {
        trailersVideoCache.set(cacheKey, keys);
      }
      return keys;
    } catch {
      return [];
    }
  };

  const CATEGORY_GENRE_PATTERNS: Record<string, RegExp> = {
    action: /\b(accion|action|aventura|adventure|belica|war|superhero)\b/i,
    thriller: /\b(suspense|thriller|misterio|mystery|crimen|crime|terror|horror)\b/i,
    scifi: /\b(ciencia\s*ficc|sci[\s-]*fi|fantas|science\s*fiction)\b/i,
    comedy: /\b(comedia|comedy)\b/i,
    animation: /\b(animaci|animation|anime|infantil)\b/i,
    horror: /\b(terror|horror|suspense|thriller)\b/i,
  };

  const selectFallbackCatalogEntries = (
    snapshot: IndexedCatalogEntry[],
    opts: { category: string; mediaFilter: 'all' | 'movie' | 'tv'; page: number; pageSize: number }
  ): { slice: IndexedCatalogEntry[]; hasMore: boolean } => {
    const withArt = snapshot.filter(
      (e) =>
        e &&
        Boolean(e.title) &&
        Boolean(e.poster || e.backdrop) &&
        (opts.mediaFilter === 'all' || e.mediaType === opts.mediaFilter)
    );

    const scoreEntry = (e: IndexedCatalogEntry): number => {
      const ratingNum = Number.parseFloat(String(e.rating || '0')) || 0;
      const yearNum = Number.parseInt(String(e.year || '0'), 10) || 0;
      const pop = Number(e.popularity || 0);
      return pop * 0.6 + ratingNum * 12 + (yearNum >= 2024 ? 15 : 0) + (e.backdrop ? 8 : 0);
    };

    let ordered: IndexedCatalogEntry[];
    if (opts.category === 'upcoming') {
      ordered = [...withArt].sort((a, b) => {
        const ya = Number.parseInt(String(a.year || '0'), 10) || 0;
        const yb = Number.parseInt(String(b.year || '0'), 10) || 0;
        return yb - ya || scoreEntry(b) - scoreEntry(a);
      });
    } else if (opts.category in CATEGORY_GENRE_PATTERNS) {
      const re = CATEGORY_GENRE_PATTERNS[opts.category];
      const matched: IndexedCatalogEntry[] = [];
      const rest: IndexedCatalogEntry[] = [];
      for (const e of withArt) {
        const genreText = normalizeSearchToken(
          `${(e.genres || []).join(' ')} ${e.overview || ''}`
        );
        if (re.test(genreText)) {
          matched.push(e);
        } else {
          rest.push(e);
        }
      }
      matched.sort((a, b) => scoreEntry(b) - scoreEntry(a));
      rest.sort((a, b) => scoreEntry(b) - scoreEntry(a));
      ordered = matched.length >= opts.pageSize ? matched : [...matched, ...rest];
    } else if (opts.mediaFilter === 'all') {
      const movies = withArt.filter((e) => e.mediaType === 'movie').sort((a, b) => scoreEntry(b) - scoreEntry(a));
      const series = withArt.filter((e) => e.mediaType === 'tv').sort((a, b) => scoreEntry(b) - scoreEntry(a));
      ordered = [];
      const maxLen = Math.max(movies.length, series.length);
      for (let i = 0; i < maxLen; i += 1) {
        if (movies[i]) ordered.push(movies[i]);
        if (series[i]) ordered.push(series[i]);
      }
    } else {
      ordered = [...withArt].sort((a, b) => scoreEntry(b) - scoreEntry(a));
    }

    const start = (opts.page - 1) * opts.pageSize;
    const slice = ordered.slice(start, start + opts.pageSize);
    return {
      slice,
      hasMore: start + opts.pageSize < ordered.length && opts.page < 15,
    };
  };

  app.get('/api/catalog/trailers-feed', async (req, res) => {
    try {
      const rawCategory = String(req.query.category || 'trending').toLowerCase();
      const rawMediaType = String(req.query.mediaType || 'all').toLowerCase();
      const mediaFilter: 'all' | 'movie' | 'tv' =
        rawMediaType === 'movie' || rawMediaType === 'tv' ? rawMediaType : 'all';
      const rawLang = String(req.query.lang || 'es').toLowerCase();
      const tmdbLang = rawLang === 'en' ? 'en-US' : 'es-ES';
      const page = Math.max(1, Math.min(15, Number.parseInt(String(req.query.page || '1'), 10) || 1));

      const cacheKey = `${rawCategory}|${mediaFilter}|${page}|${tmdbLang}`;
      const cached = trailersPageCache.get(cacheKey);
      if (cached) {
        return res.json({ success: true, ...cached, cached: true });
      }

      const genreMapMovie: Record<string, string> = {
        action: '28',
        thriller: '53',
        scifi: '878',
        comedy: '35',
        animation: '16',
        horror: '27',
      };
      const genreMapTv: Record<string, string> = {
        action: '10759',
        thriller: '9648',
        scifi: '10765',
        comedy: '35',
        animation: '16',
        horror: '9648',
      };

      const fetchCandidateList = async (): Promise<{ entries: TmdbListEntry[]; totalPages: number }> => {
        if (rawCategory === 'upcoming') {
          const data = await fetchTmdbJson<{ results?: TmdbListEntry[]; total_pages?: number }>(
            '/movie/upcoming',
            { language: tmdbLang, page: String(page), region: 'ES' },
            20 * 60 * 1000
          ).catch(() => null);
          return {
            entries: (Array.isArray(data?.results) ? data.results : []).map((e) => ({ ...e, media_type: 'movie' })),
            totalPages: Number(data?.total_pages || 1),
          };
        }

        if (rawCategory in genreMapMovie) {
          const useTv = mediaFilter === 'tv';
          const endpoint = useTv ? '/discover/tv' : '/discover/movie';
          const genreId = useTv ? genreMapTv[rawCategory] : genreMapMovie[rawCategory];
          const primary = await fetchTmdbJson<{ results?: TmdbListEntry[]; total_pages?: number }>(
            endpoint,
            {
              language: tmdbLang,
              sort_by: 'popularity.desc',
              with_genres: genreId,
              page: String(page),
              'vote_count.gte': useTv ? '40' : '80',
            },
            20 * 60 * 1000
          ).catch(() => null);
          const list = (Array.isArray(primary?.results) ? primary.results : []).map((e) => ({
            ...e,
            media_type: useTv ? 'tv' : 'movie',
          }));
          if (mediaFilter === 'all' && page <= 10) {
            const tvRes = await fetchTmdbJson<{ results?: TmdbListEntry[]; total_pages?: number }>(
              '/discover/tv',
              {
                language: tmdbLang,
                sort_by: 'popularity.desc',
                with_genres: genreMapTv[rawCategory],
                page: String(page),
                'vote_count.gte': '40',
              },
              20 * 60 * 1000
            ).catch(() => null);
            const tvList = (Array.isArray(tvRes?.results) ? tvRes.results : []).map((e) => ({
              ...e,
              media_type: 'tv',
            }));
            const mixed: TmdbListEntry[] = [];
            const maxLen = Math.max(list.length, tvList.length);
            for (let i = 0; i < maxLen; i += 1) {
              if (list[i]) mixed.push(list[i]);
              if (tvList[i]) mixed.push(tvList[i]);
            }
            return {
              entries: mixed,
              totalPages: Math.max(Number(primary?.total_pages || 1), Number(tvRes?.total_pages || 1)),
            };
          }
          return { entries: list, totalPages: Number(primary?.total_pages || 1) };
        }

        const path =
          mediaFilter === 'movie'
            ? '/trending/movie/week'
            : mediaFilter === 'tv'
            ? '/trending/tv/week'
            : '/trending/all/week';
        const data = await fetchTmdbJson<{ results?: TmdbListEntry[]; total_pages?: number }>(
          path,
          { language: tmdbLang, page: String(page) },
          15 * 60 * 1000
        ).catch(() => null);
        return {
          entries: (Array.isArray(data?.results) ? data.results : []).filter(
            (e) => e && (e.media_type === 'movie' || e.media_type === 'tv' || mediaFilter !== 'all')
          ),
          totalPages: Number(data?.total_pages || 1),
        };
      };

      const { entries, totalPages } = await fetchCandidateList();
      const filtered = entries
        .filter((e) => e && Number(e.id) > 0 && (e.poster_path || e.backdrop_path))
        .slice(0, 14);

      const items: Array<Record<string, unknown>> = [];
      const seenKeys = new Set<string>();
      let computedHasMore = page < Math.min(totalPages, 15);

      if (filtered.length > 0) {
        const chunkSize = 6;
        for (let i = 0; i < filtered.length; i += chunkSize) {
          const chunk = filtered.slice(i, i + chunkSize);
          const resolved = await Promise.all(
            chunk.map(async (entry) => {
              const id = Number(entry.id);
              const mt: 'movie' | 'tv' =
                entry.media_type === 'tv' || mediaFilter === 'tv' ? 'tv' : 'movie';
              const title = decodeBasicHtmlEntities(
                String(entry.title || entry.name || entry.original_title || entry.original_name || 'Título')
              );
              const release = String(entry.release_date || entry.first_air_date || '').trim();
              const year = release.split('-')[0] || '';
              let keys = await fetchYoutubeKeysForItem(mt, id, tmdbLang);
              if (!keys.length) {
                keys = await searchOfficialYoutubeTrailerKeys({
                  title,
                  originalTitle: String(entry.original_title || entry.original_name || ''),
                  year,
                  mediaType: mt,
                  lang: rawLang,
                });
              }
              if (!keys.length) return null;

              const genreDict =
                tmdbLang === 'en-US'
                  ? TMDB_EN_GENRES
                  : mt === 'tv'
                  ? TMDB_TV_GENRES
                  : TMDB_MOVIE_GENRES;
              const genres = (Array.isArray(entry.genre_ids) ? entry.genre_ids : [])
                .map((gid) => genreDict[gid] || '')
                .filter(Boolean)
                .slice(0, 3);
              return {
                id: `${mt}-${id}`,
                tmdbId: id,
                mediaType: mt,
                title,
                originalTitle: decodeBasicHtmlEntities(
                  String(entry.original_title || entry.original_name || '')
                ),
                year,
                rating:
                  typeof entry.vote_average === 'number' && entry.vote_average > 0
                    ? entry.vote_average.toFixed(1)
                    : '',
                overview: decodeBasicHtmlEntities(String(entry.overview || '')),
                poster: entry.poster_path ? `https://image.tmdb.org/t/p/w500${entry.poster_path}` : '',
                backdrop: entry.backdrop_path
                  ? `https://image.tmdb.org/t/p/w1280${entry.backdrop_path}`
                  : entry.poster_path
                  ? `https://image.tmdb.org/t/p/w780${entry.poster_path}`
                  : '',
                genres,
                videoId: keys[0],
                backupVideoIds: keys.slice(1),
              };
            })
          );
          for (const item of resolved) {
            if (!item) continue;
            const uid = String(item.id);
            if (seenKeys.has(uid)) continue;
            seenKeys.add(uid);
            items.push(item);
          }
        }
      } else {
        // Fallback when TMDB_API_KEY is unset or TMDB is unreachable: build live feed from RiffanTV's indexed catalog + official YouTube trailers
        const snapshot = getIndexedCatalogEntriesSnapshot(600);
        const { slice, hasMore } = selectFallbackCatalogEntries(snapshot, {
          category: rawCategory,
          mediaFilter,
          page,
          pageSize: 8,
        });
        computedHasMore = hasMore;

        const chunkSize = 4;
        for (let i = 0; i < slice.length; i += chunkSize) {
          const chunk = slice.slice(i, i + chunkSize);
          const resolved = await Promise.all(
            chunk.map(async (entry) => {
              const mt: 'movie' | 'tv' = entry.mediaType === 'tv' ? 'tv' : 'movie';
              const keys = await searchOfficialYoutubeTrailerKeys({
                title: entry.title,
                originalTitle: entry.originalTitle,
                year: entry.year,
                mediaType: mt,
                lang: rawLang,
              });
              if (!keys.length) return null;
              const numericTmdb = Number(entry.tmdbId || 0);
              const uid = numericTmdb > 0 ? `${mt}-${numericTmdb}` : String(entry.id || `${mt}-${normalizeSearchToken(entry.title)}`);
              return {
                id: uid,
                tmdbId: numericTmdb,
                mediaType: mt,
                title: decodeBasicHtmlEntities(entry.title),
                originalTitle: decodeBasicHtmlEntities(entry.originalTitle || ''),
                year: entry.year || '',
                rating: entry.rating || '',
                overview: decodeBasicHtmlEntities(entry.overview || ''),
                poster: entry.poster || '',
                backdrop: entry.backdrop || entry.poster || '',
                genres: Array.isArray(entry.genres) ? entry.genres.slice(0, 3) : [],
                videoId: keys[0],
                backupVideoIds: keys.slice(1),
              };
            })
          );
          for (const item of resolved) {
            if (!item) continue;
            const uid = String(item.id);
            if (seenKeys.has(uid)) continue;
            seenKeys.add(uid);
            items.push(item);
          }
        }
      }

      const payload = {
        items,
        hasMore: computedHasMore && items.length > 0,
        page,
      };
      if (items.length > 0) {
        trailersPageCache.set(cacheKey, payload);
      }
      return res.json({ success: true, ...payload, cached: false });
    } catch (err) {
      logger.warn({ err }, 'trailers_feed_error');
      return res.status(502).json({ success: false, items: [], hasMore: false, error: 'trailers_feed_failed' });
    }
  });
}
