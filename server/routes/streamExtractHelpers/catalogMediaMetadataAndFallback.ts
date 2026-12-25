import {
  generateSpanishTitleHints,
  normalizeTitleForMatch,
  type ExtractedStreamResult,
} from '../../extractors/httpHelpers.ts';
import {
  fetchMovidyPageMetadata,
  isMovidyVerUrl,
  normalizeMovidyUrl,
  verifyMovidyMetaMatch,
  type MovidyPageMetadata,
} from '../../extractors/bingetrixMovidy.ts';
import {
  fetchGnulaPageMetadata,
  isGnulaHdUrl,
  normalizeGnulaUrl,
  verifyGnulaMetaMatch,
  type GnulaPageMetadata,
} from '../../extractors/gnulaHdExtractor.ts';
import { fetchTmdbJson } from '../../services/tmdbService.ts';
import {
  fetchVestDetailPage,
  findVestSeedForMedia,
  isVestMirrorUrl,
  type VestParsedDetail,
} from '../../services/vestMirrorService.ts';
import {
  extractLocalizedTmdbTitleHints,
  resolveTmdbIdByTitle,
} from '../../services/tmdbCatalogHelpers.ts';
import { resolveOriginalTitleAndImdbFallback } from '../../services/crossLanguageTitleResolver.ts';

export interface ResolvedCatalogMetadata {
  effectiveMediaType: 'movie' | 'tv';
  effectiveSeason: number;
  effectiveEpisode: number;
  resolvedTmdbId: string | number | null;
  hasExplicitMovidyUrl: boolean;
  effectiveMovidyUrl: string;
  hasExplicitGnulaUrl: boolean;
  effectiveGnulaUrl: string;
  effectiveVestUrl: string;
  extractedMovidyMeta: MovidyPageMetadata | null;
  extractedMovidyCleanTitle: string;
  extractedMovidyYear: string;
  extractedGnulaMeta: GnulaPageMetadata | null;
  extractedGnulaCleanTitle: string;
  extractedGnulaYear: string;
  extractedVestDetail: VestParsedDetail | null;
  tmdbVerifiedYear: string;
  tmdbDirector: string;
  tmdbRuntimeMin: number;
  tmdbImdbId: string | null;
  tmdbResolvedTitle: string;
  tmdbOriginalLanguage: string;
  tmdbIsLikelyAnime: boolean;
  episodeAirDate: string;
  resolvedEpisodeTitle: string;
  isUnreleasedEpisode: boolean;
  movieReleaseDate: string;
  isUnreleasedMovie: boolean;
  combinedTitleHints: string[];
  effectiveYearForExtract: string | undefined;
  shouldQueryVest: boolean;
}

export async function resolveCatalogMediaMetadata(opts: {
  readySource?: Promise<boolean>;
  rawInput: string;
  movidyUrlParam: string;
  gnulaUrlParam: string;
  vestUrlParam: string;
  preferLang: string;
  titleHint: string;
  origTitleHint: string;
  yearParam: string;
  mediaTypeParam: string;
  tmdbIdParam: string;
  seasonParam?: number;
  episodeParam?: number;
  tmdbApiKey: string;
  bingetrixTvMatch: RegExpMatchArray | null;
  bingetrixMovieMatch: RegExpMatchArray | null;
  externalEmbedTvMatch: RegExpMatchArray | null;
  externalEmbedMovieMatch: RegExpMatchArray | null;
}): Promise<ResolvedCatalogMetadata> {
  const {
    rawInput,
    movidyUrlParam,
    gnulaUrlParam,
    vestUrlParam,
    preferLang,
    titleHint,
    origTitleHint,
    yearParam,
    mediaTypeParam,
    tmdbIdParam,
    seasonParam,
    episodeParam,
    bingetrixTvMatch,
    bingetrixMovieMatch,
    externalEmbedTvMatch,
    externalEmbedMovieMatch,
  } = opts;

  let effectiveMediaType: 'movie' | 'tv' =
    mediaTypeParam === 'tv' || Boolean(bingetrixTvMatch) || Boolean(externalEmbedTvMatch)
      ? 'tv'
      : 'movie';

  const effectiveSeason = bingetrixTvMatch
    ? parseInt(bingetrixTvMatch[2], 10)
    : externalEmbedTvMatch
    ? parseInt(externalEmbedTvMatch[2], 10)
    : seasonParam || 1;
  let effectiveEpisode = bingetrixTvMatch
    ? parseInt(bingetrixTvMatch[3], 10)
    : externalEmbedTvMatch
    ? parseInt(externalEmbedTvMatch[3], 10)
    : episodeParam || 1;

  let resolvedTmdbId: string | number | null =
    tmdbIdParam ||
    (bingetrixTvMatch ? bingetrixTvMatch[1] : null) ||
    (bingetrixMovieMatch ? bingetrixMovieMatch[1] : null) ||
    (externalEmbedTvMatch ? externalEmbedTvMatch[1] : null) ||
    (externalEmbedMovieMatch ? externalEmbedMovieMatch[1] : null);

  if (resolvedTmdbId && /^tt\d+$/i.test(String(resolvedTmdbId))) {
    try {
      const findJson = await fetchTmdbJson<any>(
        `/find/${encodeURIComponent(String(resolvedTmdbId))}`,
        { external_source: 'imdb_id' },
        15 * 60 * 1000
      ).catch(() => null);
      if (findJson) {
        const hit =
          effectiveMediaType === 'tv'
            ? findJson?.tv_results?.[0] || findJson?.movie_results?.[0]
            : findJson?.movie_results?.[0] || findJson?.tv_results?.[0];
        if (hit?.id) resolvedTmdbId = hit.id;
      }
    } catch {
      // keep original id fallback
    }
  }

  let hasExplicitMovidyUrl = isMovidyVerUrl(movidyUrlParam) || isMovidyVerUrl(rawInput);
  let effectiveMovidyUrl = isMovidyVerUrl(movidyUrlParam)
    ? normalizeMovidyUrl(movidyUrlParam)
    : isMovidyVerUrl(rawInput)
    ? normalizeMovidyUrl(rawInput)
    : '';

  let hasExplicitGnulaUrl = isGnulaHdUrl(gnulaUrlParam) || isGnulaHdUrl(rawInput);
  let effectiveGnulaUrl = isGnulaHdUrl(gnulaUrlParam)
    ? normalizeGnulaUrl(gnulaUrlParam)
    : isGnulaHdUrl(rawInput)
    ? normalizeGnulaUrl(rawInput)
    : '';

  const effectiveVestUrl = isVestMirrorUrl(vestUrlParam)
    ? vestUrlParam
    : isVestMirrorUrl(rawInput)
    ? rawInput
    : '';

  let extractedMovidyMeta: MovidyPageMetadata | null = null;
  let extractedMovidyCleanTitle = '';
  let extractedMovidyYear = '';
  let extractedGnulaMeta: GnulaPageMetadata | null = null;
  let extractedGnulaCleanTitle = '';
  let extractedGnulaOrigTitle = '';
  let extractedGnulaYear = '';
  let extractedVestDetail: VestParsedDetail | null = null;
  let tmdbVerifiedYear = '';
  let tmdbDirector = '';
  let tmdbRuntimeMin = 0;
  let tmdbImdbId: string | null = null;
  let tmdbOriginalLanguage = '';
  let tmdbIsLikelyAnime = false;
  let episodeAirDate = '';
  let resolvedEpisodeTitle = '';
  let isUnreleasedEpisode = false;
  let movieReleaseDate = '';
  let isUnreleasedMovie = false;
  const tmdbAltTitles: string[] = [];

  const metaPreFetchBudgetMs =
    !resolvedTmdbId && (effectiveGnulaUrl || effectiveMovidyUrl)
      ? 3_600
      : resolvedTmdbId || titleHint
        ? 2_200
        : 4_800;
  const raceMetaFetch = <T>(p: Promise<T>, fallback: T): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const jobs: Promise<T>[] = [p.catch(() => fallback)];
    if (opts.readySource) {
      // A miss must leave the normal provider lookup running.
      jobs.push(opts.readySource.then(hit => hit ? fallback : p).catch(() => fallback));
    }
    return Promise.race([
      ...jobs,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), metaPreFetchBudgetMs);
      }),
    ]).finally(() => {
      if (timer) clearTimeout(timer);
    });
  };

  const needScrapedPageMeta = !resolvedTmdbId || !titleHint || !mediaTypeParam;
  await Promise.all([
    (async () => {
      if (!effectiveMovidyUrl || !needScrapedPageMeta) return;
      extractedMovidyMeta = await raceMetaFetch(fetchMovidyPageMetadata(effectiveMovidyUrl), null);
      if (extractedMovidyMeta) {
        if (!mediaTypeParam && extractedMovidyMeta.isTvShow) {
          effectiveMediaType = 'tv';
        }
        extractedMovidyCleanTitle = extractedMovidyMeta.cleanTitle;
        extractedMovidyYear = extractedMovidyMeta.year;
      }
    })(),
    (async () => {
      if (!effectiveGnulaUrl || !needScrapedPageMeta) return;
      extractedGnulaMeta = await raceMetaFetch(fetchGnulaPageMetadata(effectiveGnulaUrl), null);
      if (extractedGnulaMeta) {
        if (!mediaTypeParam && extractedGnulaMeta.isTvShow) {
          effectiveMediaType = 'tv';
        }
        extractedGnulaCleanTitle = extractedGnulaMeta.cleanTitle;
        extractedGnulaOrigTitle = extractedGnulaMeta.origTitle || '';
        extractedGnulaYear = extractedGnulaMeta.year;
      }
    })(),
    (async () => {
      if (!effectiveVestUrl) return;
      extractedVestDetail = await raceMetaFetch(
        fetchVestDetailPage(
          effectiveVestUrl,
          episodeParam && episodeParam > 0 ? episodeParam : undefined
        ),
        null
      );
      if (extractedVestDetail) {
        if (!mediaTypeParam) effectiveMediaType = extractedVestDetail.mediaType;
        if (!episodeParam && extractedVestDetail.currentEpisodeNumber > 0) {
          effectiveEpisode = extractedVestDetail.currentEpisodeNumber;
        }
        if (!extractedMovidyCleanTitle) extractedMovidyCleanTitle = extractedVestDetail.cleanTitle;
        const vestSeed = findVestSeedForMedia({ titleHints: [extractedVestDetail.cleanTitle] });
        if (!resolvedTmdbId && vestSeed?.tmdbId) resolvedTmdbId = vestSeed.tmdbId;
      }
    })(),
  ]);

  const knownYearBeforeLookup = extractedMovidyYear || extractedGnulaYear || yearParam || undefined;
  let imdbFallbackOrigTitle = '';
  const primaryTitleForLookup =
    titleHint || extractedGnulaCleanTitle || extractedMovidyCleanTitle || '';
  const hasDistinctOrigTitleAlready = Boolean(
    (origTitleHint &&
      primaryTitleForLookup &&
      normalizeTitleForMatch(origTitleHint) !== normalizeTitleForMatch(primaryTitleForLookup)) ||
      (extractedGnulaOrigTitle &&
        primaryTitleForLookup &&
        normalizeTitleForMatch(extractedGnulaOrigTitle) !==
          normalizeTitleForMatch(primaryTitleForLookup))
  );

  if (!resolvedTmdbId && (titleHint || origTitleHint || extractedGnulaOrigTitle)) {
    const queries = Array.from(
      new Set([titleHint, origTitleHint, extractedGnulaOrigTitle].filter(Boolean))
    );
    const idCandidates = await Promise.all(
      queries.map((qTitle) => resolveTmdbIdByTitle(qTitle, effectiveMediaType, knownYearBeforeLookup))
    );
    resolvedTmdbId = idCandidates.find(Boolean) || null;
  }

  if (!resolvedTmdbId && (extractedMovidyCleanTitle || extractedGnulaCleanTitle)) {
    const pageTitle = extractedMovidyCleanTitle || extractedGnulaCleanTitle;
    const pageYear = extractedMovidyYear || extractedGnulaYear;
    if (pageYear) {
      resolvedTmdbId = await resolveTmdbIdByTitle(pageTitle, effectiveMediaType, pageYear);
    }
  }

  if (!resolvedTmdbId && effectiveMovidyUrl && extractedMovidyYear) {
    const slug =
      effectiveMovidyUrl
        .split('/ver/')[1]
        ?.replace(/\//g, '')
        .replace(/-\d+$/, '')
        .replace(/-/g, ' ') || '';
    if (slug) {
      resolvedTmdbId = await resolveTmdbIdByTitle(slug, effectiveMediaType, extractedMovidyYear);
    }
  }

  // Zero-API-key cross-language original title & IMDb fallback (e.g. "Vértigo" 2022 -> "Fall", tt15325794)
  if (!resolvedTmdbId && primaryTitleForLookup && !hasDistinctOrigTitleAlready) {
    const fallbackMatch = await resolveOriginalTitleAndImdbFallback({
      title: primaryTitleForLookup,
      year: knownYearBeforeLookup,
      mediaType: effectiveMediaType,
      timeoutMs: 2_200,
    });
    if (fallbackMatch) {
      imdbFallbackOrigTitle = fallbackMatch.originalTitle;
      if (!tmdbImdbId) tmdbImdbId = fallbackMatch.imdbId;
      if (opts.tmdbApiKey && fallbackMatch.imdbId) {
        const findJson = await fetchTmdbJson<any>(
          `/find/${encodeURIComponent(fallbackMatch.imdbId)}`,
          { external_source: 'imdb_id' },
          15 * 60 * 1000
        ).catch(() => null);
        const hit =
          effectiveMediaType === 'tv'
            ? findJson?.tv_results?.[0] || findJson?.movie_results?.[0]
            : findJson?.movie_results?.[0] || findJson?.tv_results?.[0];
        if (hit?.id) resolvedTmdbId = hit.id;
      }
    }
  }

  let tmdbResolvedTitle = '';
  if (resolvedTmdbId) {
    try {
      const appendFields =
        effectiveMediaType === 'tv'
          ? `credits,translations,alternative_titles,external_ids,season/${effectiveSeason}`
          : 'credits,translations,alternative_titles,external_ids';
      const tmJson = await fetchTmdbJson<any>(
        `/${effectiveMediaType}/${resolvedTmdbId}`,
        {
          language: 'es-ES',
          append_to_response: appendFields,
        },
        15 * 60 * 1000
      ).catch(() => null);
      if (tmJson) {
        const esTitle = String(tmJson?.title || tmJson?.name || '').trim();
        const origTitle = String(tmJson?.original_title || tmJson?.original_name || '').trim();
        tmdbResolvedTitle = esTitle || origTitle;
        tmdbOriginalLanguage = String(tmJson?.original_language || '').trim().toLowerCase();
        tmdbVerifiedYear =
          String(tmJson?.release_date || tmJson?.first_air_date || '').split('-')[0] || '';
        tmdbImdbId = tmJson?.imdb_id || tmJson?.external_ids?.imdb_id || null;
        const genres: any[] = Array.isArray(tmJson?.genres) ? tmJson.genres : [];
        const hasAnimGenre = genres.some((g) => Number(g?.id) === 16);
        const origCountries: string[] = Array.isArray(tmJson?.origin_country)
          ? tmJson.origin_country
          : [];
        tmdbIsLikelyAnime =
          hasAnimGenre && (tmdbOriginalLanguage === 'ja' || origCountries.includes('JP'));
        if (effectiveMediaType === 'tv') {
          const seasonEps: any[] = Array.isArray(tmJson?.[`season/${effectiveSeason}`]?.episodes)
            ? tmJson[`season/${effectiveSeason}`].episodes
            : [];
          const epMatch = seasonEps.find((ep: any) => Number(ep?.episode_number) === effectiveEpisode);
          episodeAirDate = String(epMatch?.air_date || '').trim();
          resolvedEpisodeTitle = String(epMatch?.name || '').trim();
          if (
            !episodeAirDate &&
            tmJson?.next_episode_to_air &&
            Number(tmJson.next_episode_to_air.season_number) === effectiveSeason &&
            Number(tmJson.next_episode_to_air.episode_number) === effectiveEpisode
          ) {
            episodeAirDate = String(tmJson.next_episode_to_air.air_date || '').trim();
            if (!resolvedEpisodeTitle) {
              resolvedEpisodeTitle = String(tmJson.next_episode_to_air.name || '').trim();
            }
          }
          if (/^\d{4}-\d{2}-\d{2}$/.test(episodeAirDate)) {
            const todayIso = new Date().toISOString().slice(0, 10);
            isUnreleasedEpisode = episodeAirDate > todayIso;
          }
        }
        if (effectiveMediaType === 'movie') {
          const crew: any[] = Array.isArray(tmJson?.credits?.crew) ? tmJson.credits.crew : [];
          tmdbDirector = String(crew.find((c) => c?.job === 'Director')?.name || '').trim();
          tmdbRuntimeMin = Number(tmJson?.runtime || 0) || 0;
          movieReleaseDate = String(tmJson?.release_date || '').trim();
          if (/^\d{4}-\d{2}-\d{2}$/.test(movieReleaseDate)) {
            const todayIso = new Date().toISOString().slice(0, 10);
            isUnreleasedMovie = movieReleaseDate > todayIso;
          }
        }
        for (const hint of extractLocalizedTmdbTitleHints(tmJson)) {
          if (hint && !tmdbAltTitles.includes(hint)) tmdbAltTitles.push(hint);
        }

        if (effectiveMovidyUrl && extractedMovidyMeta) {
          const mvCheck = verifyMovidyMetaMatch(extractedMovidyMeta, {
            titleHints: [titleHint, ...tmdbAltTitles].filter(Boolean),
            expectedYear: tmdbVerifiedYear || undefined,
            expectedDirector: tmdbDirector || undefined,
            expectedRuntimeMin: tmdbRuntimeMin || undefined,
            expectedMediaType: effectiveMediaType,
          });
          if (!mvCheck.ok) {
            effectiveMovidyUrl = '';
            hasExplicitMovidyUrl = false;
          }
        }
        if (effectiveGnulaUrl && extractedGnulaMeta) {
          const gnCheck = verifyGnulaMetaMatch(extractedGnulaMeta, {
            titleHints: [titleHint, ...tmdbAltTitles].filter(Boolean),
            expectedYear: tmdbVerifiedYear || undefined,
            expectedDirector: tmdbDirector || undefined,
            expectedRuntimeMin: tmdbRuntimeMin || undefined,
            expectedMediaType: effectiveMediaType,
          });
          if (!gnCheck.ok) {
            effectiveGnulaUrl = '';
            hasExplicitGnulaUrl = false;
          }
        }
      }
    } catch {
      // ignore
    }
  }

  const rawHints = [
    titleHint,
    origTitleHint,
    extractedGnulaOrigTitle,
    imdbFallbackOrigTitle,
    ...tmdbAltTitles,
    extractedMovidyCleanTitle,
    extractedGnulaCleanTitle,
    tmdbResolvedTitle,
  ].filter(Boolean);
  // Keep every distinct primary/original title at the front BEFORE accent/article variants so
  // Movidy, Belix, and Gnula probe both localized Spanish and original titles in the first pass.
  const expandedHints: string[] = [...rawHints];
  for (const h of rawHints) {
    for (const v of generateSpanishTitleHints(h)) expandedHints.push(v);
  }
  const combinedTitleHints = Array.from(new Set(expandedHints));
  const effectiveYearForExtract =
    tmdbVerifiedYear || extractedMovidyYear || extractedGnulaYear || yearParam || undefined;

  const shouldQueryVest =
    Boolean(effectiveVestUrl) ||
    Boolean(
      findVestSeedForMedia({
        tmdbId: resolvedTmdbId,
        mediaType: effectiveMediaType,
        yearHint: effectiveYearForExtract,
        titleHints: combinedTitleHints,
        preferLang,
        season: effectiveSeason,
        episode: effectiveEpisode,
      })
    );

  return {
    effectiveMediaType,
    effectiveSeason,
    effectiveEpisode,
    resolvedTmdbId,
    hasExplicitMovidyUrl,
    effectiveMovidyUrl,
    hasExplicitGnulaUrl,
    effectiveGnulaUrl,
    effectiveVestUrl,
    extractedMovidyMeta,
    extractedMovidyCleanTitle,
    extractedMovidyYear,
    extractedGnulaMeta,
    extractedGnulaCleanTitle,
    extractedGnulaYear,
    extractedVestDetail,
    tmdbVerifiedYear,
    tmdbDirector,
    tmdbRuntimeMin,
    tmdbImdbId,
    tmdbResolvedTitle,
    tmdbOriginalLanguage,
    tmdbIsLikelyAnime,
    episodeAirDate,
    resolvedEpisodeTitle,
    isUnreleasedEpisode,
    movieReleaseDate,
    isUnreleasedMovie,
    combinedTitleHints,
    effectiveYearForExtract,
    shouldQueryVest,
  };
}

export async function buildFallbackCatalogResult(_opts: {
  titleHint: string;
  extractedMovidyCleanTitle: string;
  extractedGnulaCleanTitle: string;
  tmdbResolvedTitle: string;
  tmdbOriginalLanguage?: string;
  isUnreleasedEpisode?: boolean;
  effectiveMediaType: 'movie' | 'tv';
  effectiveSeason: number;
  effectiveEpisode: number;
  episodeTitleHint: string;
  preferLang: string;
  resolvedTmdbId: string | number | null;
  rawInput: string;
  isSandboxedFrame: boolean;
  directOnly?: boolean;
}): Promise<ExtractedStreamResult | null> {
  // Never fall back to web embeds (vidrock, vidbolt, vidsrc, 2embed) or unrelated YouTube results.
  return null;
}
