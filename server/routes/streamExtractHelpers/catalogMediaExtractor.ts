import { discoveryGate } from './discoveryGate.ts';
import type express from 'express';
import { ENV } from '../../config/env.ts';
import { logger } from '../../utils/logger.ts';
import { fetchAndCacheSubtitles } from '../detailsAndSubtitles.ts';
import {
  buildHlsProxyUrl,
  type ExtractedStreamResult,
  type TrackRecord,
} from '../../extractors/httpHelpers.ts';
import { extractEmbed69SpanishTracks } from '../../extractors/vidhideEmbed69.ts';
import { inferProviderTrackLang } from '../../services/providers/xtreamMetadataHelpers.ts';
import {
  extractBingetrixEnglishTracks,
  isMovidyVerUrl,
  resolveIndexedVodUrls,
} from '../../extractors/bingetrixMovidy.ts';
import { isGnulaHdUrl } from '../../extractors/gnulaHdExtractor.ts';
import { extractDailymotionSeriesTracks } from '../../extractors/dailymotionExtractor.ts';
import { extractArchiveOrgTracks } from '../../extractors/archiveOrgExtractor.ts';
import { extractSpanishSeriesTracks } from '../../extractors/spanishSeriesExtractor.ts';
import {
  extractComunidadMontepinarLqsaTracks,
  type MontepinarSubtitleItem,
} from '../../extractors/comunidadMontepinarExtractor.ts';
import {
  extractVestStreamsAndSubtitles,
  isVestMirrorUrl,
} from '../../services/vestMirrorService.ts';
import {
  extractClipboxDirectStreams,
  type ClipboxDirectExtractResult,
} from '../../extractors/clipboxDirectExtractor.ts';
import { extractVidRockHlsTracks } from '../../extractors/bingetrixHelpers/vidBuzzAndRockExtractors.ts';
import { channelHealthMonitor } from '../../services/channelHealthMonitor.ts';
import { prewarmVodHlsProxyUrl } from '../proxies/liveManifestWarmCache.ts';
import { recordVerifiedPlayableMedia } from '../../services/verifiedCatalogService.ts';
import { findBestWarmProviderStreams } from '../../services/providers/xtreamMultiProviderService.ts';
import {
  buildFallbackCatalogResult,
  resolveCatalogMediaMetadata,
} from './catalogMediaMetadataAndFallback.ts';
import {
  buildResolvedCatalogStreamResult,
  resolveGnulaTracksForCatalog,
  resolveMovidyTracksForCatalog,
  resolveOrderedCandidateTracks,
} from './catalogTrackResolver.ts';
import type { RankCandidateTracksFn } from '../streamExtractRoutes.ts';
import { getAuthorizedVodFeed } from '../../services/providers/authorizedVodFeed.ts';
import {
  isVodSourceUrlQuarantined,
  loadPersistedVodSourceTracks,
  persistVodSourceMap,
} from '../../services/vodSourceMapService.ts';
import { isPostgresReady, pgQuery } from '../../db/postgresClient.ts';
import {
  getVodSourceTier,
  getSeriesProviderPriority,
  isCoreVodIntegrationTrack,
} from '../../services/trackRankingService.ts';
import {
  getAdaptiveExtractorBudgetMs,
  recordSignalOutcome,
} from '../../services/signalLearningEngine.ts';

const TMDB_API_KEY = ENV.tmdbApiKey;

export interface CatalogMediaExtractParams {
  rawInput: string;
  movidyUrlParam: string;
  gnulaUrlParam: string;
  vestUrlParam: string;
  directPlaybackUrlParam?: string;
  resolverType: string;
  preferLang: string;
  sourceLangParam?: string;
  sourceCategoryParam?: string;
  titleHint: string;
  origTitleHint: string;
  yearParam: string;
  mediaTypeParam: string;
  tmdbIdParam: string;
  seasonParam?: number;
  episodeParam?: number;
  episodeTitleHint: string;
  isSandboxedFrame: boolean;
  forceExtract: boolean;
  moreSources?: boolean;
  excludeUrls?: string[];
  directOnly?: boolean;
  skipSubtitlesWait?: boolean;
  cacheKey: string;
  rankCandidateTracks: RankCandidateTracksFn;
  setCache: (key: string, val: ExtractedStreamResult) => void;
  sendOk: (payload: ExtractedStreamResult) => express.Response;
  sendUnavailable?: (status: number, body: Record<string, any>) => express.Response;
}

const FORBIDDEN_EMBED_OR_VID_RE =
  /(?:vidrock|vidlink|vidsrc|vidbolt|vidnest|vidfast|videm|2embed|ghostflix|vsembed|moviesapi|videasy|vidzee|vixsrc|primesrc|embed69)/i;

export async function handleCatalogMediaExtract(
  params: CatalogMediaExtractParams
): Promise<express.Response | null> {
  const {
    rawInput,
    movidyUrlParam,
    gnulaUrlParam,
    vestUrlParam,
    directPlaybackUrlParam = '',
    resolverType,
    preferLang,
    sourceLangParam = '',
    sourceCategoryParam = '',
    titleHint,
    origTitleHint,
    yearParam,
    mediaTypeParam,
    tmdbIdParam,
    seasonParam,
    episodeParam,
    episodeTitleHint,
    isSandboxedFrame,
    forceExtract,
    excludeUrls = [],
    directOnly = false,
    skipSubtitlesWait = false,
    cacheKey,
    rankCandidateTracks,
    setCache,
    sendOk,
    sendUnavailable,
  } = params;

  const bingetrixTvMatch = rawInput.match(/bingetrix\.[a-z]+\/(?:watch\/)?tv\/(\d+)\/(\d+)\/(\d+)/i);
  const bingetrixMovieMatch = rawInput.match(/bingetrix\.[a-z]+\/(?:watch|movie)\/(\d+)/i);
  const externalEmbedTvMatch =
    rawInput.match(/(?:vidfast|vidlink|vidsrc|videm|vidrock|vidnest|vsembed|ghostflix|vidbolt)\.[a-z.]+\/(?:v2\/)?(?:embed\/)?tv\/(tt\d+|\d+)\/(\d+)[/-](\d+)/i) ||
    rawInput.match(/2embed\.[a-z]+\/(?:embedtv|tv)\/(tt\d+|\d+)(?:&s=|\/)(\d+)(?:&e=|\/)(\d+)/i) ||
    rawInput.match(/[?&]tmdb=(\d+).*?[?&]season=(\d+).*?[?&]episode=(\d+)/i);
  const externalEmbedMovieMatch = !externalEmbedTvMatch
    ? rawInput.match(/(?:vidfast|vidlink|vidsrc|videm|vidrock|vidnest|vsembed|2embed|ghostflix|vidbolt)\.[a-z.]+\/(?:v2\/)?(?:embed\/)?(?:(?:movies?|watch)\/)?(tt\d+|\d+)/i) ||
      rawInput.match(/[?&]tmdb=(\d+)/i)
    : null;

  const isMovidyLink = isMovidyVerUrl(rawInput) || isMovidyVerUrl(movidyUrlParam);
  const isGnulaLink = isGnulaHdUrl(rawInput) || isGnulaHdUrl(gnulaUrlParam);
  const isVestLink = isVestMirrorUrl(rawInput) || isVestMirrorUrl(vestUrlParam);

  const isCatalogMediaRequest =
    mediaTypeParam === 'movie' ||
    mediaTypeParam === 'tv' ||
    Boolean(tmdbIdParam) ||
    Boolean(bingetrixTvMatch) ||
    Boolean(bingetrixMovieMatch) ||
    Boolean(externalEmbedTvMatch) ||
    Boolean(externalEmbedMovieMatch) ||
    Boolean(directPlaybackUrlParam) ||
    isMovidyLink ||
    isGnulaLink ||
    isVestLink ||
    (!rawInput && Boolean(titleHint));

  if (!isCatalogMediaRequest || resolverType === 'sports_channel') {
    return null;
  }

  const excludedUrlSet = new Set<string>(
    excludeUrls.map((u) => String(u || '').trim()).filter(Boolean)
  );
  // Overlap the exact episode lookup with optional metadata, never a title-only match.
  const earlyMap = /^[1-9]\d*$/.test(tmdbIdParam) &&
    (mediaTypeParam === 'movie' || (mediaTypeParam === 'tv' && seasonParam && episodeParam)) &&
    !bingetrixTvMatch && !externalEmbedTvMatch && !bingetrixMovieMatch && !externalEmbedMovieMatch
    ? loadPersistedVodSourceTracks({
        mediaType: mediaTypeParam, tmdbId: tmdbIdParam, season: seasonParam, episode: episodeParam,
        excludeUrls: excludedUrlSet, preferLang,
      }).catch(() => [] as TrackRecord[])
    : undefined;
  const extractStartedAt = Date.now();

  const {
    effectiveMediaType,
    effectiveSeason,
    effectiveEpisode,
    resolvedTmdbId,
    hasExplicitMovidyUrl,
    effectiveMovidyUrl,
    hasExplicitGnulaUrl,
    effectiveGnulaUrl,
    effectiveVestUrl,
    extractedMovidyCleanTitle,
    extractedGnulaCleanTitle,
    extractedVestDetail,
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
  } = await resolveCatalogMediaMetadata({
    readySource: !forceExtract && earlyMap ? earlyMap.then(tracks => tracks.some(tr =>
      getSeriesProviderPriority(tr) < 3 && tr.lang === preferLang && Boolean(tr.resolvedStreamUrl) &&
      (tr.resolverType === 'direct_hls' || tr.resolverType === 'direct_mp4')
    )) : undefined,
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
    tmdbApiKey: TMDB_API_KEY,
    bingetrixTvMatch,
    bingetrixMovieMatch,
    externalEmbedTvMatch,
    externalEmbedMovieMatch,
  });

  if (isUnreleasedEpisode || isUnreleasedMovie) {
    if (sendUnavailable) {
      const targetDate = isUnreleasedEpisode ? episodeAirDate : movieReleaseDate;
      const [y, m, d] = targetDate.split('-');
      const formattedDate = y && m && d ? `${d}/${m}/${y}` : targetDate;
      return sendUnavailable(404, {
        success: false,
        unreleased: true,
        airDate: targetDate,
        canUseCloudBrowser: false,
        error: isUnreleasedEpisode
          ? `Este capítulo aún no se ha estrenado (estreno previsto: ${formattedDate}).`
          : `Esta película aún no se ha estrenado (estreno previsto: ${formattedDate}).`,
      });
    }
    return null;
  }

  const effectiveEpisodeTitleHint = resolvedEpisodeTitle || episodeTitleHint;
  const withExtractTimeout = async <T>(p: Promise<T>, ms: number, fallback: T): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([p.catch(()=>fallback),new Promise<T>(resolve=>{timer=setTimeout(()=>resolve(fallback),ms);})]);
    } finally { if(timer)clearTimeout(timer); }
  };
  // Optional licensed metadata must never block all other playback work.
  const authorizedVodPromise = resolvedTmdbId ? withExtractTimeout(getAuthorizedVodFeed({ mediaType: effectiveMediaType, tmdbId: String(resolvedTmdbId), ...(effectiveMediaType === 'tv' ? { season: effectiveSeason, episode: effectiveEpisode } : {}) }), 1400, {tracks: [], subtitles: [], expiresAt: 0}) : Promise.resolve({tracks: [], subtitles: [], expiresAt: 0});

  let movidyTracks: TrackRecord[] = [];
  let gnulaTracks: TrackRecord[] = [];
  let providerTracks: TrackRecord[] = [];
  let dailymotionTracks: TrackRecord[] = [];
  let archiveOrgTracks: TrackRecord[] = [];
  let spanishSeriesTracks: TrackRecord[] = [];
  let montepinarExtracted: { tracks: TrackRecord[]; subtitles: MontepinarSubtitleItem[] } = {
    tracks: [],
    subtitles: [],
  };
  let esTracks: TrackRecord[] = [];
  let bingetrixTracks: TrackRecord[] = [];
  let clipboxExtracted: ClipboxDirectExtractResult = { tracks: [], subtitles: [] };
  let vidrockTracks: TrackRecord[] = [];
  const vestExtractedHolder: {
    value: Awaited<ReturnType<typeof extractVestStreamsAndSubtitles>>;
  } = { value: null };

  const isVerifiedClipboxNativeTrack = (t: TrackRecord): boolean =>
    ((t.id.startsWith('clipbox-') || t.id.startsWith('vidrock-') || t.id.startsWith('bingetrix-')) &&
      (t.resolverType === 'direct_hls' || t.resolverType === 'direct_mp4') &&
      /^\/api\//.test(String(t.resolvedStreamUrl || ''))) ||
    (t.resolverType === 'vidhide_hls' && Boolean(t.sourceUrl));

  let persistedSourceTracks: TrackRecord[] = [];
  const sameIdentity = String(resolvedTmdbId) === tmdbIdParam && effectiveMediaType === mediaTypeParam &&
    (effectiveMediaType === 'movie' || (effectiveSeason === seasonParam && effectiveEpisode === episodeParam));
  const persistedSourceP = withExtractTimeout(
    sameIdentity && earlyMap ? earlyMap : loadPersistedVodSourceTracks({
      mediaType: effectiveMediaType,
      tmdbId: resolvedTmdbId,
      title: tmdbResolvedTitle || titleHint || combinedTitleHints[0] || '',
      season: effectiveMediaType === 'tv' ? effectiveSeason : undefined,
      episode: effectiveMediaType === 'tv' ? effectiveEpisode : undefined,
      excludeUrls: excludedUrlSet,
      preferLang,
    }),
    260,
    [] as TrackRecord[]
  ).then((res) => {
    persistedSourceTracks = res;
  });

  // Enrich missing direct Movidy/Gnula URLs from learned identity memory & warm indexed catalog (0ms RAM).
  const ramVodUrls = resolveIndexedVodUrls({
    mediaType: effectiveMediaType,
    tmdbId: resolvedTmdbId || undefined,
    titleHints: tmdbResolvedTitle
      ? [tmdbResolvedTitle, ...combinedTitleHints]
      : combinedTitleHints,
    movidyUrl: effectiveMovidyUrl,
    gnulaUrl: effectiveGnulaUrl,
  });
  let resolvedMovidyUrl = ramVodUrls.movidyUrl;
  let resolvedGnulaUrl = ramVodUrls.gnulaUrl;

  // Optional PG master catalog URL lookup runs in parallel so Embed69/Providers/SeriesMetro/Bingetrix/ClipBox/Vest start at t=0ms.
  const numericTmdbForPg = Number(resolvedTmdbId);
  const pgMetaUrlsP: Promise<{ movidyUrl: string; gnulaUrl: string }> =
    (!resolvedMovidyUrl || !resolvedGnulaUrl) &&
    Number.isFinite(numericTmdbForPg) &&
    numericTmdbForPg > 0 &&
    isPostgresReady()
      ? withExtractTimeout(
          pgQuery<{ metadata: Record<string, unknown> | null }>(
            `SELECT metadata FROM ${effectiveMediaType === 'tv' ? 'series' : 'movies'} WHERE tmdb_id = $1 ORDER BY updated_at DESC LIMIT 1`,
            [Math.trunc(numericTmdbForPg)],
            'vod_extract_pg_meta_urls'
          ),
          110,
          null
        ).then((pgRow) => {
          const metaObj = pgRow?.rows?.[0]?.metadata;
          if (!metaObj || typeof metaObj !== 'object') return { movidyUrl: '', gnulaUrl: '' };
          const dbMovidy = typeof metaObj.movidyUrl === 'string' ? metaObj.movidyUrl.trim() : '';
          const dbGnula = typeof metaObj.gnulaUrl === 'string' ? metaObj.gnulaUrl.trim() : '';
          if (!resolvedMovidyUrl && dbMovidy) resolvedMovidyUrl = dbMovidy;
          if (!resolvedGnulaUrl && dbGnula) resolvedGnulaUrl = dbGnula;
          return { movidyUrl: dbMovidy, gnulaUrl: dbGnula };
        })
      : Promise.resolve({ movidyUrl: '', gnulaUrl: '' });

  // Tier 1 (Fast Primary): run Embed69, Movidy, Gnula, SeriesMetro (TV), ClipBox & Warm Providers in parallel at t=0ms
  const embed69P =
    !directOnly && (resolvedTmdbId || combinedTitleHints.length > 0)
      ? withExtractTimeout(
          extractEmbed69SpanishTracks({
            tmdbId: resolvedTmdbId || undefined,
            imdbId: tmdbImdbId,
            mediaType: effectiveMediaType,
            season: effectiveSeason,
            episode: effectiveEpisode,
            titleHints: combinedTitleHints,
            yearHint: effectiveYearForExtract,
            directorHint: tmdbDirector || undefined,
            runtimeMinHint: tmdbRuntimeMin || undefined,
            isLikelyAnimeHint: tmdbIsLikelyAnime,
            skipTmdbFetch: true,
            force: forceExtract,
            skipGnula: true,
          }),
          5000,
          [] as TrackRecord[]
        ).then((res) => {
          esTracks = res;
        })
      : Promise.resolve();

  const movidyBudgetMs = getAdaptiveExtractorBudgetMs('movidy', 6_500, 3_500, 8_000);
  const movidyStartAt = Date.now();
  const movidyP = withExtractTimeout(
    (async () => {
      const mvUrl = resolvedMovidyUrl || (await pgMetaUrlsP).movidyUrl || '';
      return resolveMovidyTracksForCatalog({
        effectiveMovidyUrl: mvUrl,
        combinedTitleHints,
        effectiveYearForExtract,
        effectiveMediaType,
        resolvedTmdbId,
        tmdbDirector,
        tmdbRuntimeMin,
        season: effectiveSeason,
        episode: effectiveEpisode,
        preferLang,
      });
    })(),
    movidyBudgetMs,
    [] as TrackRecord[]
  ).then((res) => {
    movidyTracks = res;
    recordSignalOutcome({
      domain: 'vod',
      entityType: 'vod_extractor',
      entityKey: 'movidy',
      ok: res.length > 0,
      latencyMs: Date.now() - movidyStartAt,
      errorClass: res.length > 0 ? 'none' : 'item_not_found_404',
      source: 'runtime',
    });
  });

  const providerP =
    combinedTitleHints.length > 0
      ? withExtractTimeout(
          findBestWarmProviderStreams({
            titleHints: combinedTitleHints,
            year: effectiveYearForExtract,
            mediaType: effectiveMediaType,
            season: effectiveSeason,
            episode: effectiveEpisode,
            preferLang,
            limit: 12,
          }),
          effectiveMediaType === 'tv' ? 3000 : 1800,
          [] as TrackRecord[]
        ).then((res) => {
          providerTracks = res;
        })
      : Promise.resolve();

  const gnulaBudgetMs = getAdaptiveExtractorBudgetMs('gnula', 8_500, 3_500, 9_500);
  const gnulaStartAt = Date.now();
  const gnulaExplicitP =
    resolvedGnulaUrl || combinedTitleHints.length > 0
      ? withExtractTimeout(
          (async () => {
            const gnUrl = resolvedGnulaUrl || (await pgMetaUrlsP).gnulaUrl || '';
            return resolveGnulaTracksForCatalog({
              effectiveGnulaUrl: gnUrl,
              combinedTitleHints,
              effectiveYearForExtract,
              effectiveMediaType,
              resolvedTmdbId,
              tmdbDirector,
              tmdbRuntimeMin,
              effectiveSeason,
              effectiveEpisode,
              preferLang,
            });
          })(),
          gnulaBudgetMs,
          [] as TrackRecord[]
        ).then((res) => {
          gnulaTracks = res;
          recordSignalOutcome({
            domain: 'vod',
            entityType: 'vod_extractor',
            entityKey: 'gnula',
            ok: res.length > 0,
            latencyMs: Date.now() - gnulaStartAt,
            errorClass: res.length > 0 ? 'none' : 'item_not_found_404',
            source: 'runtime',
          });
        })
      : Promise.resolve();

  const seriesMetroBudgetMs = getAdaptiveExtractorBudgetMs('seriesmetro', 9_200, 9_000, 9_350);
  const seriesMetroStartAt = Date.now();
  const seriesMetroP =
    effectiveMediaType === 'tv' && combinedTitleHints.length > 0
      ? withExtractTimeout(
          extractSpanishSeriesTracks({
            tmdbId: resolvedTmdbId,
            mediaType: effectiveMediaType,
            season: effectiveSeason,
            episode: effectiveEpisode,
            preferLang,
            titleHints: combinedTitleHints,
          }),
          seriesMetroBudgetMs,
          [] as TrackRecord[]
        ).then((res) => {
          spanishSeriesTracks = res;
          recordSignalOutcome({
            domain: 'vod',
            entityType: 'vod_extractor',
            entityKey: 'seriesmetro',
            ok: res.length > 0,
            latencyMs: Date.now() - seriesMetroStartAt,
            errorClass: res.length > 0 ? 'none' : 'item_not_found_404',
            source: 'runtime',
          });
        })
      : Promise.resolve();

  const clipboxTier1P = resolvedTmdbId
    ? withExtractTimeout(
        extractClipboxDirectStreams({
          tmdbId: resolvedTmdbId,
          mediaType: effectiveMediaType,
          season: effectiveSeason,
          episode: effectiveEpisode,
          originalLanguage: tmdbOriginalLanguage,
          skipStreamProbe: true,
        }),
        3200,
        { tracks: [], subtitles: [] } as ClipboxDirectExtractResult
      ).then((res) => {
        if (res.tracks.length > 0) {
          clipboxExtracted = {
            tracks: res.tracks.map((tr) => ({
              ...tr,
              label: /^clipbox\b/i.test(tr.label || '')
                ? tr.label
                : `ClipBox · ${String(tr.label || 'Original HD').replace(/\s*·\s*ClipBox\s*(?:HLS|MP4)?/gi, '').trim()}`,
            })),
            subtitles: res.subtitles.length > 0 ? res.subtitles : clipboxExtracted.subtitles,
          };
        }
      })
    : Promise.resolve();

  const montepinarP =
    effectiveMediaType === 'tv' &&
    combinedTitleHints.length > 0 &&
    (String(resolvedTmdbId || '') === '35338' ||
      combinedTitleHints.some((h) => h.toLowerCase().includes('la que se avecina')))
      ? withExtractTimeout(
          extractComunidadMontepinarLqsaTracks({
            tmdbId: resolvedTmdbId,
            mediaType: effectiveMediaType,
            season: effectiveSeason,
            episode: effectiveEpisode,
            titleHints: combinedTitleHints,
          }),
          3000,
          { tracks: [] as TrackRecord[], subtitles: [] as MontepinarSubtitleItem[] }
        ).then((res) => {
          montepinarExtracted = res;
        })
      : Promise.resolve();

  const vestP = shouldQueryVest
    ? withExtractTimeout(
        extractVestStreamsAndSubtitles({
          vestUrl: effectiveVestUrl || undefined,
          tmdbId: resolvedTmdbId,
          mediaType: effectiveMediaType,
          yearHint: effectiveYearForExtract,
          season: effectiveSeason,
          episode: effectiveEpisode,
          preferLang,
          titleHints: combinedTitleHints,
          tmdbApiKey: TMDB_API_KEY,
          buildHlsProxyUrl: (m3u8Url, referer) => buildHlsProxyUrl(m3u8Url, referer),
        }),
        3000,
        null
      ).then((res) => {
        vestExtractedHolder.value = res;
      })
    : Promise.resolve();

  let allDiscoverySettled = false;
  let authorizedVod: { tracks: TrackRecord[]; subtitles: any[]; expiresAt: number } = {
    tracks: [],
    subtitles: [],
    expiresAt: 0,
  };
  const trackedAuthorizedVodP = authorizedVodPromise
    .then((res) => {
      authorizedVod = res;
    })
    .catch(() => {});

  const bingetrixBudgetMs = getAdaptiveExtractorBudgetMs('bingetrix', 6_500, 3_500, 8_000);
  const bingetrixStartAt = Date.now();
  const bingetrixP = resolvedTmdbId
    ? withExtractTimeout(
        extractBingetrixEnglishTracks({
          tmdbId: resolvedTmdbId,
          mediaType: effectiveMediaType,
          season: effectiveMediaType === 'tv' ? effectiveSeason : undefined,
          episode: effectiveMediaType === 'tv' ? effectiveEpisode : undefined,
        }),
        bingetrixBudgetMs,
        [] as TrackRecord[]
      ).then((res) => {
        bingetrixTracks = res;
        recordSignalOutcome({
          domain: 'vod',
          entityType: 'vod_extractor',
          entityKey: 'bingetrix',
          ok: res.length > 0,
          latencyMs: Date.now() - bingetrixStartAt,
          errorClass: res.length > 0 ? 'none' : 'item_not_found_404',
          source: 'runtime',
        });
      })
    : Promise.resolve();

  const discoveryJobs = [
    persistedSourceP,
    embed69P,
    movidyP,
    providerP,
    gnulaExplicitP,
    seriesMetroP,
    bingetrixP,
    clipboxTier1P,
    montepinarP,
    vestP,
    trackedAuthorizedVodP,
  ];

  const buildRankedSnapshot = () => {
    const alreadyHasClickedProvider =
      Boolean(directPlaybackUrlParam) &&
      providerTracks.some(
        (pt) =>
          pt.resolvedStreamUrl === directPlaybackUrlParam || pt.sourceUrl === directPlaybackUrlParam
      );
    const normalizedSourceLang = String(sourceLangParam || '').trim().toUpperCase();
    const inferredClickedLang =
      normalizedSourceLang === 'ES' ||
      normalizedSourceLang === 'LAT' ||
      normalizedSourceLang === 'VOSE' ||
      normalizedSourceLang === 'EN'
        ? normalizedSourceLang
        : sourceCategoryParam
        ? inferProviderTrackLang(sourceCategoryParam, titleHint, { strictSpanish: true })
        : 'OTHER';
    const clickedHasExplicitSpanishHint =
      /\b(?:castellano|españa|espana|espanol|español|dual\s*es|es\s*[|:\-])\b/i.test(titleHint);
    const resolvedClickedLang =
      inferredClickedLang === 'ES' ||
      inferredClickedLang === 'LAT' ||
      inferredClickedLang === 'VOSE' ||
      inferredClickedLang === 'EN'
        ? inferredClickedLang
        : clickedHasExplicitSpanishHint
        ? 'ES'
        : 'OTHER';
    const clickedLangLabel =
      resolvedClickedLang === 'ES'
        ? 'Castellano'
        : resolvedClickedLang === 'LAT'
        ? 'Latino'
        : resolvedClickedLang === 'VOSE'
        ? 'VOSE'
        : resolvedClickedLang === 'EN'
        ? 'EN'
        : 'VO / Multi';
    const clickedProviderTracks: TrackRecord[] =
      !alreadyHasClickedProvider &&
      /^\/api\/providers\/(?:vod|series-stream)\//i.test(directPlaybackUrlParam) &&
      !FORBIDDEN_EMBED_OR_VID_RE.test(directPlaybackUrlParam)
        ? [
            {
              id: `provider-clicked-${resolvedClickedLang.toLowerCase()}`,
              label: `Servidor Directo · ${clickedLangLabel}`,
              lang: resolvedClickedLang,
              quality: /4k|2160/i.test(titleHint) ? '4K UHD' : '1080p FHD',
              sourceUrl: directPlaybackUrlParam,
              resolvedStreamUrl: directPlaybackUrlParam,
              resolverType: /\.m3u8(\?|$)/i.test(directPlaybackUrlParam) ? 'direct_hls' : 'direct_mp4',
            },
          ]
        : [];

    const montepinarTracks: TrackRecord[] = montepinarExtracted?.tracks || [];
    const vestTracks: TrackRecord[] = vestExtractedHolder.value?.tracks || [];

    const rawDiscovered: TrackRecord[] = isVestLink
      ? [
          ...persistedSourceTracks,
          ...vestTracks,
          ...spanishSeriesTracks,
          ...movidyTracks,
          ...gnulaTracks,
          ...bingetrixTracks,
          ...montepinarTracks,
          ...esTracks,
          ...providerTracks,
          ...clickedProviderTracks,
          ...dailymotionTracks,
          ...archiveOrgTracks,
          ...clipboxExtracted.tracks,
          ...vidrockTracks,
        ]
      : !hasExplicitMovidyUrl && hasExplicitGnulaUrl
      ? [
          ...persistedSourceTracks,
          ...gnulaTracks,
          ...spanishSeriesTracks,
          ...movidyTracks,
          ...bingetrixTracks,
          ...montepinarTracks,
          ...esTracks,
          ...providerTracks,
          ...clickedProviderTracks,
          ...dailymotionTracks,
          ...archiveOrgTracks,
          ...vestTracks,
          ...clipboxExtracted.tracks,
          ...vidrockTracks,
        ]
      : [
          ...persistedSourceTracks,
          ...spanishSeriesTracks,
          ...movidyTracks,
          ...gnulaTracks,
          ...bingetrixTracks,
          ...montepinarTracks,
          ...esTracks,
          ...providerTracks,
          ...clickedProviderTracks,
          ...dailymotionTracks,
          ...archiveOrgTracks,
          ...vestTracks,
          ...clipboxExtracted.tracks,
          ...vidrockTracks,
        ];

    rawDiscovered.push(...authorizedVod.tracks);
    const seenTrackKeys = new Set<string>();
    const seenTrackIds = new Set<string>();
    const allDiscovered: TrackRecord[] = rawDiscovered
      .filter((tr) => {
        if (tr.resolverType === 'web_embed') {
          return false;
        }
        if (tr.resolverType === 'bingetrix_en' && !/^\/api\//.test(String(tr.resolvedStreamUrl || ''))) {
          return false;
        }
        if (
          !isVerifiedClipboxNativeTrack(tr) &&
          (FORBIDDEN_EMBED_OR_VID_RE.test(tr.id || '') ||
            FORBIDDEN_EMBED_OR_VID_RE.test(tr.sourceUrl || '') ||
            FORBIDDEN_EMBED_OR_VID_RE.test(tr.resolvedStreamUrl || ''))
        ) {
          return false;
        }
        const rawU = String(tr.resolvedStreamUrl || tr.sourceUrl || '').trim();
        if (
          excludedUrlSet.size > 0 &&
          ((tr.resolvedStreamUrl && excludedUrlSet.has(tr.resolvedStreamUrl.trim())) ||
            (tr.sourceUrl && excludedUrlSet.has(tr.sourceUrl.trim())))
        ) {
          return false;
        }
        const quarantineOpts = forceExtract ? { ignoreSoftProbe: true } : undefined;
        if (
          (tr.resolvedStreamUrl && isVodSourceUrlQuarantined(tr.resolvedStreamUrl, quarantineOpts)) ||
          (tr.sourceUrl && isVodSourceUrlQuarantined(tr.sourceUrl, quarantineOpts))
        ) {
          return false;
        }
        const archiveNorm = rawU.match(/archive\.org\/(?:\d+\/items|download)\/([^?#]+)/i)?.[1];
        const cleanRawUrl = rawU.split('#')[0];
        let normalizedAssetKey = cleanRawUrl;
        if (cleanRawUrl.startsWith('/api/hls-proxy/')) {
          try {
            const outer = new URL(cleanRawUrl, 'http://localhost');
            const inner = outer.searchParams.get('url');
            if (inner && /^https?:\/\//i.test(inner)) {
              const innerUrl = new URL(inner);
              normalizedAssetKey = `hls:${innerUrl.host.toLowerCase()}${innerUrl.pathname}`;
            }
          } catch {
            // keep cleanRawUrl fallback
          }
        }
        const dedupeKey = archiveNorm
          ? `ia:${decodeURIComponent(archiveNorm).toLowerCase()}`
          : normalizedAssetKey;
        if (!dedupeKey) return true;
        const languageKey = `${dedupeKey}|${String(tr.lang || '').toUpperCase()}`;
        if (seenTrackKeys.has(languageKey)) return false;
        seenTrackKeys.add(languageKey);
        return true;
      })
      .map((tr, idx) => {
        const baseId = String(tr.id || `track-${idx}`).trim();
        if (!seenTrackIds.has(baseId)) {
          seenTrackIds.add(baseId);
          return tr.id ? tr : { ...tr, id: baseId };
        }
        let suffix = idx;
        while (seenTrackIds.has(`${baseId}-${suffix}`)) suffix += 1;
        const uniqueId = `${baseId}-${suffix}`;
        seenTrackIds.add(uniqueId);
        return { ...tr, id: uniqueId };
      });

    return rankCandidateTracks({
      allDiscovered,
      preferLang,
      isVestLink,
      hasExplicitMovidyUrl,
      hasExplicitGnulaUrl,
      healthMap: channelHealthMonitor.getAllTrackStatuses(),
    });
  };

  const isBrowserSafeHlsTrack = (track: TrackRecord): boolean =>
    Boolean(track.resolvedStreamUrl) && track.resolverType === 'direct_hls';

  const getTrackSourceGroup = (track: TrackRecord): string => {
    const id = String(track.id || '').toLowerCase();
    const url = String(track.resolvedStreamUrl || track.sourceUrl || '').toLowerCase();
    const provMatch = url.match(/^\/api\/providers\/(?:vod|series-stream)\/([^/]+)/i);
    if (provMatch) return `prov:${provMatch[1]}`;
    if (id.startsWith('movidy')) return 'movidy';
    if (id.startsWith('gnula')) return 'gnula';
    if (id.startsWith('clipbox')) return 'clipbox';
    if (id.startsWith('spanish') || id.startsWith('seriesmetro')) return 'seriesmetro';
    if (id.startsWith('embed69') || track.resolverType === 'vidhide_hls') return 'embed69';
    return id.split('-')[0] || 'other';
  };

  // The chosen language already has playable media. Attach known alternatives
  // without delaying first frame to wait for unrelated discovery or an upgrade.
  const attachReadyBackups = (
    baseSelection: NonNullable<Awaited<ReturnType<typeof resolveOrderedCandidateTracks>>>
  ) => {
    const enrichedSnap = buildRankedSnapshot();
    const existingUrls = new Set<string>(
      baseSelection.validTracks
        .map((t) => String(t.resolvedStreamUrl || t.sourceUrl || '').trim())
        .filter(Boolean)
    );
    const existingIds = new Set<string>(baseSelection.validTracks.map((t) => t.id));
    const extraBackups = enrichedSnap.orderedTracks.filter((tr) => {
      const u = String(tr.resolvedStreamUrl || tr.sourceUrl || '').trim();
      if (!u || deadUrls.has(u) || existingUrls.has(u) || existingIds.has(tr.id)) {
        return false;
      }
      if (tr.resolverType === 'web_embed') return false;
      if (tr.resolverType === 'bingetrix_en' && !/^\/api\//.test(String(tr.resolvedStreamUrl || ''))) {
        return false;
      }
      return true;
    });
    if (extraBackups.length === 0) return baseSelection;
    orderedTracks = enrichedSnap.orderedTracks;

    const mergedSimple = [...baseSelection.validTracks, ...extraBackups].sort(
      (a, b) => getVodSourceTier(a) - getVodSourceTier(b)
    );
    return {
      ...baseSelection,
      validTracks: mergedSimple,
    };
  };

  const { early, all } = discoveryGate(discoveryJobs, () => {
    const { orderedTracks: snapTracks } = buildRankedSnapshot();
    if (snapTracks.length === 0) return false;
    const preferredTracks = snapTracks.filter((track) => track.lang === preferLang);
    const hasCoreIntegration = snapTracks.some(isCoreVodIntegrationTrack);
    const hasPreferredHls = preferredTracks.some(isBrowserSafeHlsTrack);
    const elapsedMs = Date.now() - extractStartedAt;
    if (hasPreferredHls) return true;
    const distinctPreferredSources = new Set(
      preferredTracks
        .filter((t) => t.resolvedStreamUrl || t.resolverType === 'vidhide_hls' || t.resolverType === 'movidy_embed')
        .map(getTrackSourceGroup)
    );
    if (
      distinctPreferredSources.size >= 2 &&
      hasCoreIntegration &&
      preferredTracks.some((t) => Boolean(t.resolvedStreamUrl))
    ) {
      return true;
    }
    const hasPreferredDirect = preferredTracks.some(
      (track) =>
        track.resolvedStreamUrl &&
        (track.resolverType === 'direct_hls' || track.resolverType === 'direct_mp4')
    );
    if (hasPreferredDirect) return true;
    return hasCoreIntegration && elapsedMs >= 1600 && snapTracks.length >= 2;
  });
  const fullDiscoveryPromise = all.then(() => { allDiscoverySettled = true; });

  // Manual refresh gives slow providers a chance before accepting the first playable result.
  if (params.moreSources) {
    const remaining = extractStartedAt + 9_500 - Date.now();
    if (remaining > 0) await withExtractTimeout(Promise.allSettled([movidyP, gnulaExplicitP, seriesMetroP]).then(() => undefined), remaining, undefined);
  }

  const deadUrls = new Set<string>(excludedUrlSet);
  let orderedTracks: TrackRecord[] = [];
  let resolvedSelection: Awaited<ReturnType<typeof resolveOrderedCandidateTracks>> = null;
  let wave1FallbackSelection: Awaited<ReturnType<typeof resolveOrderedCandidateTracks>> = null;

  // Wave 0 (Instant Persisted Source Fast-Path): reuse warm L1/Redis/PG verified tracks in <500ms
  // while still attaching live Movidy/Gnula/SeriesMetro/BingeTrix language mirrors if missing.
  await persistedSourceP;
  const preferSeriesProviders = effectiveMediaType === 'tv' && !directOnly && !isVestLink;
  const hasPreferredMovidy = (tracks: TrackRecord[]) => tracks.some(
    (track) => track.lang === preferLang && getSeriesProviderPriority(track) === 0
  );
  if (preferSeriesProviders && !hasPreferredMovidy(buildRankedSnapshot().orderedTracks)) {
    // Let SeriesMetro finish when Movidy is missing, even if Gnula responded first.
    const preferredDiscovery = discoveryGate(
      [movidyP, seriesMetroP],
      () => hasPreferredMovidy(buildRankedSnapshot().orderedTracks)
    );
    const waitMs = Math.max(0, extractStartedAt + 9_350 - Date.now());
    if (waitMs > 0) await withExtractTimeout(preferredDiscovery.early, waitMs, undefined);
  }
  const canTryPersistedFirst = !preferSeriesProviders || Date.now() - extractStartedAt < 8_000;
  if (canTryPersistedFirst && (!forceExtract || excludedUrlSet.size > 0) && persistedSourceTracks.length > 0) {
    const snap0 = buildRankedSnapshot();
    const hasPreferredPersistedReady = snap0.orderedTracks.some((tr) => {
      if (!tr.resolvedStreamUrl) return false;
      const rawHost = `${tr.resolvedStreamUrl || ''} ${tr.sourceUrl || ''} ${tr.label || ''}`.toLowerCase();
      if (/vidaraa?\.[a-z]+|97bf1\.com|\bvidara\b/i.test(rawHost)) return false;
      const trackLang = String(tr.lang || '').toUpperCase();
      return (
        trackLang === preferLang ||
        (preferLang === 'EN' && (trackLang === 'VOSE' || trackLang === 'EN'))
      );
    });
    if (hasPreferredPersistedReady) {
      const wave0Result = await resolveOrderedCandidateTracks({
        orderedTracks: snap0.orderedTracks,
        getLangScore: snap0.getLangScore,
        sourcePriority: snap0.sourcePriority,
        preferSeriesProviders,
        getTrackHealthScore: snap0.getTrackHealthScore,
        isSandboxedFrame,
        directOnly: true,
        maxResolveBudgetMs: 1600,
        deadUrls,
      });
      if (wave0Result) {
        const resolvedLang0 = String(wave0Result.resolvedTrack?.lang || '').toUpperCase();
        const matchesPreferred0 =
          resolvedLang0 === preferLang;
        if (matchesPreferred0) {
          orderedTracks = snap0.orderedTracks;
          resolvedSelection = attachReadyBackups(wave0Result);
        } else {
          wave1FallbackSelection = wave0Result;
        }
      }
    }
  }

  if (!resolvedSelection && !preferSeriesProviders) {
    await withExtractTimeout(early, 2800, undefined);
  }

  if (!resolvedSelection && !allDiscoverySettled && !preferSeriesProviders) {
    const snap1 = buildRankedSnapshot();
    const wave1HasCoreVod = snap1.orderedTracks.some(isCoreVodIntegrationTrack);
    const wave1HasUsefulLang = snap1.orderedTracks.some((tr) => {
      const l = String(tr.lang || '').toUpperCase();
      return l === preferLang || ((preferLang === 'ES' || preferLang === 'LAT') && (l === 'ES' || l === 'LAT' || l === 'VOSE'));
    });
    // Only run Wave 1 probing now if Core VOD arrived OR we already have a useful language track;
    // never burn 2.5s probing foreign Xtream MKVs while Movidy/Gnula/BingeTrix are still discovering!
    if (snap1.orderedTracks.length > 0 && (wave1HasCoreVod || wave1HasUsefulLang)) {
      const wave1Result = await resolveOrderedCandidateTracks({
        orderedTracks: snap1.orderedTracks,
        getLangScore: snap1.getLangScore,
        sourcePriority: snap1.sourcePriority,
        preferSeriesProviders,
        getTrackHealthScore: snap1.getTrackHealthScore,
        isSandboxedFrame,
        directOnly: true,
        maxResolveBudgetMs: Math.max(1200, Math.min(3400, 8_400 - (Date.now() - extractStartedAt))),
        deadUrls,
      });
      if (wave1Result) {
        const resolvedLang = String(wave1Result.resolvedTrack?.lang || '').toUpperCase();
        const matchesPreferred =
          resolvedLang === preferLang;
        if (matchesPreferred) {
          orderedTracks = snap1.orderedTracks;
          resolvedSelection = attachReadyBackups(wave1Result);
        } else {
          // Keep as guaranteed fallback while Wave 2 waits briefly for preferred-language providers
          wave1FallbackSelection = wave1Result;
        }
      }
    }
  }

  // Wave 2 (Bounded Rescue): stay strictly within the 12s server budget so valid streams never hit false 504s.
  // Hard stop ceiling leaves >=2.2s headroom for buildResolvedCatalogStreamResult + subtitles + response flush.
  const fallbackLang = String(wave1FallbackSelection?.resolvedTrack?.lang || '').toUpperCase();
  const fallbackIsForeignForSpanish =
    Boolean(wave1FallbackSelection) &&
    (preferLang === 'ES' || preferLang === 'LAT') &&
    fallbackLang !== 'ES' &&
    fallbackLang !== 'LAT' &&
    fallbackLang !== 'VOSE';
  const fallbackMissingPreferredSpanish =
    Boolean(wave1FallbackSelection) &&
    preferLang === 'ES' &&
    fallbackLang !== 'ES';
  const shouldWaitForPreferredUpgrade =
    fallbackIsForeignForSpanish || fallbackMissingPreferredSpanish;
  const isPreferredUpgradeTrack = (tr: TrackRecord): boolean => {
    const l = String(tr.lang || '').toUpperCase();
    if (fallbackMissingPreferredSpanish && !fallbackIsForeignForSpanish) {
      return l === 'ES';
    }
    if (!fallbackIsForeignForSpanish) return true;
    return l === 'ES' || l === 'LAT' || l === 'VOSE' || l === 'EN';
  };
  const hardResolveStopAt =
    extractStartedAt + (preferSeriesProviders ? 11_300 : !wave1FallbackSelection ? 9_800 : shouldWaitForPreferredUpgrade ? 9_600 : 8_400);
  if (!resolvedSelection) {
    const wave2WaitCeiling = !wave1FallbackSelection || shouldWaitForPreferredUpgrade ? 7_500 : 5_400;
    const wave2RemainingForWait = Math.max(200, wave2WaitCeiling - (Date.now() - extractStartedAt));
    const wave2WaitCap = !wave1FallbackSelection
      ? 4_200
      : fallbackIsForeignForSpanish
      ? 3_600
      : fallbackMissingPreferredSpanish
      ? 3_000
      : 900;
    const wave2WaitMs = Math.min(wave2WaitCap, wave2RemainingForWait);
    const wave2PreferredReady = discoveryGate(
      [movidyP, gnulaExplicitP, seriesMetroP, embed69P, bingetrixP, fullDiscoveryPromise],
      () => {
        const snapNow = buildRankedSnapshot();
        return snapNow.orderedTracks.some((tr) => {
          const langCode = String(tr.lang || '').toUpperCase();
          return (
            langCode === preferLang ||
            (preferLang === 'EN' && (langCode === 'VOSE' || langCode === 'EN'))
          );
        });
      }
    );
    if (!preferSeriesProviders) await withExtractTimeout(wave2PreferredReady.early, wave2WaitMs, undefined);
    const snap2 = buildRankedSnapshot();
    orderedTracks = snap2.orderedTracks;
    const wave2Candidates = shouldWaitForPreferredUpgrade
      ? snap2.orderedTracks.filter(isPreferredUpgradeTrack)
      : snap2.orderedTracks;

    const wave2BudgetRemaining = hardResolveStopAt - Date.now();
    if (wave2Candidates.length > 0 && wave2BudgetRemaining >= 600) {
      resolvedSelection = await resolveOrderedCandidateTracks({
        orderedTracks: wave2Candidates,
        getLangScore: snap2.getLangScore,
        sourcePriority: snap2.sourcePriority,
        preferSeriesProviders,
        getTrackHealthScore: snap2.getTrackHealthScore,
        isSandboxedFrame,
        directOnly: true,
        maxResolveBudgetMs: Math.min(shouldWaitForPreferredUpgrade ? 3_800 : 3_200, wave2BudgetRemaining),
        hardStopAt: hardResolveStopAt,
        deadUrls,
      });
    }

    // Late-arrival harvest: if Gnula / Movidy / SeriesMetro / Xtream settled while Wave 2 was resolving,
    // harvest and resolve them strictly inside hardResolveStopAt before giving up or falling back to LAT/foreign audio!
    if (
      !resolvedSelection &&
      (!wave1FallbackSelection || shouldWaitForPreferredUpgrade) &&
      hardResolveStopAt - Date.now() >= 900
    ) {
      if (!allDiscoverySettled) {
        const lateWaitMs = Math.max(0, Math.min(1_400, hardResolveStopAt - Date.now() - 1_200));
        if (lateWaitMs > 120) {
          await withExtractTimeout(fullDiscoveryPromise, lateWaitMs, undefined);
        }
      }
      const snapLate = buildRankedSnapshot();
      const lateCandidates = shouldWaitForPreferredUpgrade
        ? snapLate.orderedTracks.filter(isPreferredUpgradeTrack)
        : snapLate.orderedTracks;
      const hasUntriedLateTracks = lateCandidates.some((tr) => {
        const key = String(tr.resolvedStreamUrl || tr.sourceUrl || '').trim();
        return Boolean(key) && !deadUrls.has(key);
      });
      const lateBudgetRemaining = hardResolveStopAt - Date.now();
      if (hasUntriedLateTracks && lateBudgetRemaining >= 600) {
        orderedTracks = snapLate.orderedTracks;
        resolvedSelection = await resolveOrderedCandidateTracks({
          orderedTracks: lateCandidates,
          getLangScore: snapLate.getLangScore,
          sourcePriority: snapLate.sourcePriority,
          preferSeriesProviders,
          getTrackHealthScore: snapLate.getTrackHealthScore,
          isSandboxedFrame,
          directOnly: true,
          maxResolveBudgetMs: lateBudgetRemaining,
          hardStopAt: hardResolveStopAt,
          deadUrls,
        });
      }
    }

    // If Wave 2 didn't find a better link, use the valid Wave 1 stream rather than delaying/503
    if (!resolvedSelection && wave1FallbackSelection) {
      resolvedSelection = wave1FallbackSelection;
    }

    // Last-chance fast rescue only if plenty of wall-clock budget remains (< 6.0s elapsed)
    if (!resolvedSelection && Date.now() - extractStartedAt < 6_000) {
      const retryTasks: Array<Promise<void>> = [];
      if (resolvedTmdbId && clipboxExtracted.tracks.length === 0) {
        retryTasks.push(
          withExtractTimeout(
            extractClipboxDirectStreams({
              tmdbId: resolvedTmdbId,
              mediaType: effectiveMediaType,
              season: effectiveSeason,
              episode: effectiveEpisode,
              originalLanguage: tmdbOriginalLanguage,
              skipStreamProbe: true,
            }),
            2200,
            { tracks: [], subtitles: [] } as ClipboxDirectExtractResult
          ).then((res) => {
            if (res.tracks.length > 0) {
              clipboxExtracted = {
                tracks: res.tracks.map((tr) => ({
                  ...tr,
                  label: /^clipbox\b/i.test(tr.label || '')
                    ? tr.label
                    : `ClipBox · ${String(tr.label || 'Original HD').replace(/\s*·\s*ClipBox\s*(?:HLS|MP4)?/gi, '').trim()}`,
                })),
                subtitles: res.subtitles.length > 0 ? res.subtitles : clipboxExtracted.subtitles,
              };
            }
          })
        );
      }
      if (gnulaTracks.length === 0 && combinedTitleHints.length > 0) {
        retryTasks.push(
          withExtractTimeout(
            resolveGnulaTracksForCatalog({
              effectiveGnulaUrl: resolvedGnulaUrl || effectiveGnulaUrl,
              combinedTitleHints,
              effectiveYearForExtract,
              effectiveMediaType,
              resolvedTmdbId,
              tmdbDirector,
              tmdbRuntimeMin,
              effectiveSeason,
              effectiveEpisode,
              preferLang,
            }),
            2200,
            [] as TrackRecord[]
          ).then((res) => {
            if (res.length > 0) gnulaTracks = res;
          })
        );
      }
      if (movidyTracks.length === 0 && combinedTitleHints.length > 0) {
        retryTasks.push(
          withExtractTimeout(
            resolveMovidyTracksForCatalog({
              effectiveMovidyUrl: resolvedMovidyUrl || effectiveMovidyUrl,
              combinedTitleHints,
              effectiveYearForExtract,
              effectiveMediaType,
              resolvedTmdbId,
              tmdbDirector,
              tmdbRuntimeMin,
              season: effectiveSeason,
              episode: effectiveEpisode,
              preferLang,
            }),
            2200,
            [] as TrackRecord[]
          ).then((res) => {
            if (res.length > 0) movidyTracks = res;
          })
        );
      }
      if (retryTasks.length > 0 || !allDiscoverySettled || orderedTracks.length > 0) {
        // Original jobs can finish after the second snapshot. Re-read them
        // even when there were no providers eligible for a forced retry.
        await withExtractTimeout(
          Promise.allSettled([...retryTasks, fullDiscoveryPromise]).then(() => undefined),
          Math.max(100, Math.min(2200, 8_200 - (Date.now() - extractStartedAt))),
          undefined
        );
        const snap3 = buildRankedSnapshot();
        orderedTracks = snap3.orderedTracks;
        if (snap3.orderedTracks.length > 0) {
          resolvedSelection = await resolveOrderedCandidateTracks({
            orderedTracks: snap3.orderedTracks,
            getLangScore: snap3.getLangScore,
            sourcePriority: snap3.sourcePriority,
            preferSeriesProviders,
            getTrackHealthScore: snap3.getTrackHealthScore,
            isSandboxedFrame,
            directOnly: true,
            maxResolveBudgetMs: Math.max(1500, 9_800 - (Date.now() - extractStartedAt)),
            deadUrls,
          });
        }
      }
    }
  }

  const montepinarTracks: TrackRecord[] = montepinarExtracted?.tracks || [];
  const montepinarSubtitles = montepinarExtracted?.subtitles || [];
  const vestSubtitles = vestExtractedHolder.value?.subtitles || [];
  const vestDetailMeta = vestExtractedHolder.value?.detail || extractedVestDetail;

  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    logger.info(
      {
        tmdbId: resolvedTmdbId || null,
        mediaType: effectiveMediaType,
        season: effectiveMediaType === 'tv' ? effectiveSeason : undefined,
        episode: effectiveMediaType === 'tv' ? effectiveEpisode : undefined,
        preferLang,
        titleHints: combinedTitleHints.slice(0, 4),
        gnulaUrl: resolvedGnulaUrl || null,
        movidyUrl: resolvedMovidyUrl || null,
        sourceCounts: {
          gnula: gnulaTracks.length,
          seriesMetro: spanishSeriesTracks.length,
          movidy: movidyTracks.length,
          bingetrix: bingetrixTracks.length,
          providers: providerTracks.length,
          montepinar: montepinarTracks.length,
          embed69: esTracks.length,
          clipbox: clipboxExtracted.tracks.length,
          vidrock: vidrockTracks.length,
          totalCandidateTracks: orderedTracks.length,
        },
        resolved: Boolean(resolvedSelection),
        selectedTrackId: resolvedSelection?.resolvedTrack?.id || null,
        selectedResolver: resolvedSelection?.resolvedTrack?.resolverType || null,
      },
      resolvedSelection ? 'catalog_extract_sources_summary' : 'catalog_extract_sources_empty'
    );
  }

  if (resolvedSelection) {
    resolvedSelection = attachReadyBackups(resolvedSelection);
    if (resolvedSelection.primaryMode === 'hls' && resolvedSelection.primaryStreamUrl) {
      void prewarmVodHlsProxyUrl(resolvedSelection.primaryStreamUrl).catch(() => {});
    }
    if (resolvedTmdbId) {
      recordVerifiedPlayableMedia({
        mediaType: effectiveMediaType,
        tmdbId: Number(resolvedTmdbId),
        lang: resolvedSelection.resolvedTrack?.lang || preferLang,
        mode: resolvedSelection.primaryMode,
        quality: resolvedSelection.resolvedTrack?.quality || '1080p',
      });
    }
    const subtitleSyncBudgetMs = preferLang === 'ES' || preferLang === 'LAT' ? 150 : 550;
    const subtitlesPromise =
      !skipSubtitlesWait && (resolvedTmdbId || titleHint)
        ? fetchAndCacheSubtitles(
            String(resolvedTmdbId || ''),
            effectiveMediaType === 'tv' ? effectiveSeason : 0,
            effectiveMediaType === 'tv' ? effectiveEpisode : 0,
            subtitleSyncBudgetMs,
            {
              title: tmdbResolvedTitle || titleHint || undefined,
              mediaType: effectiveMediaType,
            }
          ).catch(() => [] as any[])
        : Promise.resolve([] as any[]);

    const result = await buildResolvedCatalogStreamResult({
      resolvedSelection,
      preferLang,
      titleHint,
      extractedMovidyCleanTitle,
      extractedGnulaCleanTitle,
      tmdbResolvedTitle,
      effectiveMediaType,
      effectiveSeason,
      effectiveEpisode,
      vestDetailMeta,
      vestSubtitles,
      clipboxSubtitles: clipboxExtracted.subtitles || [],
      ghostflixSubtitles: [],
      extraSubtitles: [...montepinarSubtitles, ...authorizedVod.subtitles],
      resolvedTmdbId,
      movidyUrl: resolvedMovidyUrl || undefined,
      gnulaUrl: resolvedGnulaUrl || undefined,
      subtitlesPromise,
    });
    if (authorizedVod.expiresAt > 0) result.expiresAt = Math.min(result.expiresAt, authorizedVod.expiresAt);
    const hasCoreVodTrack = resolvedSelection.validTracks.some(isCoreVodIntegrationTrack);
    if (!hasCoreVodTrack) {
      result.expiresAt = Math.min(result.expiresAt, Date.now() + 60_000);
    }
    const shouldPersistSourceMap =
      hasCoreVodTrack ||
      !persistedSourceTracks.some(isCoreVodIntegrationTrack);
    if (shouldPersistSourceMap && !excludedUrlSet.size) {
      void persistVodSourceMap({
        mediaType: effectiveMediaType,
        tmdbId: resolvedTmdbId,
        title: tmdbResolvedTitle || extractedMovidyCleanTitle || extractedGnulaCleanTitle || titleHint,
        season: effectiveMediaType === 'tv' ? effectiveSeason : undefined,
        episode: effectiveMediaType === 'tv' ? effectiveEpisode : undefined,
        tracks: resolvedSelection.validTracks,
      }).catch(() => {});
    }
    setCache(cacheKey, result);
    return sendOk(result);
  }

  const fallbackResult = await buildFallbackCatalogResult({
    titleHint,
    extractedMovidyCleanTitle,
    extractedGnulaCleanTitle,
    tmdbResolvedTitle,
    tmdbOriginalLanguage,
    isUnreleasedEpisode,
    effectiveMediaType,
    effectiveSeason,
    effectiveEpisode,
    episodeTitleHint: effectiveEpisodeTitleHint,
    preferLang,
    resolvedTmdbId,
    rawInput,
    isSandboxedFrame,
    directOnly,
  });
  if (fallbackResult) {
    setCache(cacheKey, fallbackResult);
    return sendOk(fallbackResult);
  }

  if (sendUnavailable) {
    if (isUnreleasedEpisode) {
      const [y, m, d] = episodeAirDate.split('-');
      const formattedDate = y && m && d ? `${d}/${m}/${y}` : episodeAirDate;
      return sendUnavailable(404, {
        success: false,
        unreleased: true,
        airDate: episodeAirDate,
        canUseCloudBrowser: false,
        error: `Este capítulo aún no se ha estrenado (estreno previsto: ${formattedDate}).`,
      });
    }
    if (effectiveMediaType === 'movie' && /^\d{4}-\d{2}-\d{2}$/.test(movieReleaseDate)) {
      const releaseTs = Date.parse(`${movieReleaseDate}T00:00:00Z`);
      const twentyOneDaysMs = 21 * 24 * 60 * 60 * 1000;
      if (Number.isFinite(releaseTs) && releaseTs >= Date.now() - twentyOneDaysMs) {
        const [y, m, d] = movieReleaseDate.split('-');
        const formattedDate = y && m && d ? `${d}/${m}/${y}` : movieReleaseDate;
        return sendUnavailable(404, {
          success: false,
          unreleased: true,
          airDate: movieReleaseDate,
          canUseCloudBrowser: false,
          error: `Esta película acaba de estrenarse en cines (${formattedDate}) y aún no tiene enlace HD disponible.`,
        });
      }
    }
    if (tmdbOriginalLanguage === 'es' && preferLang === 'ES') {
      return sendUnavailable(503, {
        success: false,
        code: 'LANGUAGE_SOURCE_UNCONFIRMED',
        retryable: true,
        canUseCloudBrowser: false,
        error:
          'No hemos encontrado enlace en castellano ahora mismo. Prueba VOSE o inténtalo en unos segundos.',
      });
    }
  }

  return null;
}
