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
import {
  extractBingetrixEnglishTracks,
  isMovidyVerUrl,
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

const TMDB_API_KEY = ENV.tmdbApiKey;

export interface CatalogMediaExtractParams {
  rawInput: string;
  movidyUrlParam: string;
  gnulaUrlParam: string;
  vestUrlParam: string;
  directPlaybackUrlParam?: string;
  resolverType: string;
  preferLang: string;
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
    combinedTitleHints,
    effectiveYearForExtract,
    shouldQueryVest,
  } = await resolveCatalogMediaMetadata({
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

  if (isUnreleasedEpisode) {
    if (sendUnavailable) {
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
    return null;
  }

  const effectiveEpisodeTitleHint = resolvedEpisodeTitle || episodeTitleHint;
  const authorizedVodPromise = resolvedTmdbId ? getAuthorizedVodFeed({ mediaType: effectiveMediaType, tmdbId: String(resolvedTmdbId), ...(effectiveMediaType === 'tv' ? { season: effectiveSeason, episode: effectiveEpisode } : {}) }) : Promise.resolve({tracks: [], subtitles: [], expiresAt: 0});

  const withExtractTimeout = <T>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
    Promise.race([
      p.catch(() => fallback),
      new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
    ]);

  const subtitlesPromise =
    !skipSubtitlesWait && (resolvedTmdbId || titleHint)
      ? fetchAndCacheSubtitles(
          String(resolvedTmdbId || ''),
          effectiveMediaType === 'tv' ? effectiveSeason : 0,
          effectiveMediaType === 'tv' ? effectiveEpisode : 0,
          2200,
          {
            title: tmdbResolvedTitle || titleHint || undefined,
            mediaType: effectiveMediaType,
          }
        ).catch(() => [] as any[])
      : Promise.resolve([] as any[]);

  const isSpanishNativePreferred = tmdbOriginalLanguage === 'es' && preferLang === 'ES';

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
    (t.id.startsWith('clipbox-') || t.id.startsWith('vidrock-') || t.id.startsWith('bingetrix-')) &&
    (t.resolverType === 'direct_hls' || t.resolverType === 'direct_mp4') &&
    /^\/api\//.test(String(t.resolvedStreamUrl || ''));

  let bestFastDirectScore = 0;
  let movidySettled = false;
  let gnulaSettled = false;
  let spanishSeriesSettled = effectiveMediaType !== 'tv' || preferLang === 'EN';
  let bingetrixSettled = !resolvedTmdbId;
  let fastDirectReadyResolve: (() => void) | null = null;
  let fastDirectReadyFired = false;
  const fastDirectReadyPromise = new Promise<void>((resolve) => {
    fastDirectReadyResolve = resolve;
  });
  const signalFastDirectEsIfReady = (
    tracks: TrackRecord[],
    sourceKind: 'movidy' | 'gnula' | 'provider' | 'spanish_series' | 'bingetrix' | 'clipbox' | 'other' = 'other'
  ) => {
    if (!Array.isArray(tracks) || tracks.length === 0) return;
    // Never let Xtream RAM cache or ClipBox preempt Movidy, GnulaHD, SeriesMetro, or Bingetrix before they settle
    if (
      sourceKind !== 'spanish_series' &&
      sourceKind !== 'gnula' &&
      sourceKind !== 'movidy' &&
      sourceKind !== 'bingetrix'
    ) {
      if (!movidySettled || !gnulaSettled || !spanishSeriesSettled || !bingetrixSettled) {
        return;
      }
    }
    if (sourceKind === 'clipbox' && (preferLang === 'ES' || preferLang === 'LAT')) {
      return;
    }
    const coreHlsSourcesReady = movidySettled && gnulaSettled && spanishSeriesSettled && bingetrixSettled;
    for (const t of tracks) {
      const isMovidyTrack = sourceKind === 'movidy' && t.resolverType === 'movidy_embed';
      const isSeriesMetroPreferredTrack =
        t.id.startsWith('seriesmetro-') &&
        (t.resolverType === 'vidhide_hls' ||
          t.resolverType === 'direct_hls' ||
          t.resolverType === 'direct_mp4');
      const isGnulaHlsTrack =
        t.id.startsWith('gnula-') &&
        (t.resolverType === 'direct_hls' || t.resolverType === 'vidhide_hls');
      const isBingetrixNative = sourceKind === 'bingetrix' && isVerifiedClipboxNativeTrack(t);
      const isClipboxNative = isVerifiedClipboxNativeTrack(t);
      const rawUrlStr = String(t.resolvedStreamUrl || t.sourceUrl || '').toLowerCase();
      const isRemuxContainer = /\.(?:mkv|avi)(?:$|[?#])/.test(rawUrlStr);
      if (isRemuxContainer) {
        continue;
      }
      if (
        !isMovidyTrack &&
        !isSeriesMetroPreferredTrack &&
        !isGnulaHlsTrack &&
        !isBingetrixNative &&
        !isClipboxNative &&
        ((t.resolverType !== 'direct_hls' && t.resolverType !== 'direct_mp4') ||
          !t.resolvedStreamUrl ||
          FORBIDDEN_EMBED_OR_VID_RE.test(String(t.resolvedStreamUrl || t.sourceUrl || '')))
      ) {
        continue;
      }
      const langUp = String(t.lang || '').toUpperCase();
      const qRaw = `${t.quality || ''} ${t.label || ''}`.toUpperCase();
      const qScore = isSeriesMetroPreferredTrack
        ? 395
        : isGnulaHlsTrack
        ? 390
        : isMovidyTrack
        ? 385
        : isBingetrixNative
        ? 370
        : /4K|2160|UHD/.test(qRaw)
        ? 400
        : /1080|FHD/.test(qRaw)
        ? 300
        : /720/.test(qRaw)
        ? 200
        : 160;
      const isPreferredLang = langUp === preferLang || (preferLang === 'ES' && langUp === 'ES');
      if (isPreferredLang && qScore >= 300) {
        bestFastDirectScore = Math.max(bestFastDirectScore, qScore);
        if (coreHlsSourcesReady && !fastDirectReadyFired) {
          fastDirectReadyFired = true;
          fastDirectReadyResolve?.();
        }
        return;
      }
      if (isPreferredLang || !fastDirectReadyFired) {
        bestFastDirectScore = Math.max(bestFastDirectScore, isPreferredLang ? qScore : qScore - 50);
      }
    }
    if (coreHlsSourcesReady && bestFastDirectScore >= 200 && !fastDirectReadyFired && sourceKind !== 'provider') {
      fastDirectReadyFired = true;
      fastDirectReadyResolve?.();
    }
  };

  const movidyP = withExtractTimeout(
    resolveMovidyTracksForCatalog({
      effectiveMovidyUrl,
      combinedTitleHints,
      effectiveYearForExtract,
      effectiveMediaType,
      resolvedTmdbId,
      tmdbDirector,
      tmdbRuntimeMin,
      season: effectiveSeason,
      episode: effectiveEpisode,
    }),
    5400,
    [] as TrackRecord[]
  ).then((res) => {
    movidyTracks = res;
    movidySettled = true;
    signalFastDirectEsIfReady(res, 'movidy');
    if (res.length === 0 && providerTracks.length > 0) {
      signalFastDirectEsIfReady(providerTracks, 'other');
    }
  });
  const gnulaP = withExtractTimeout(
    resolveGnulaTracksForCatalog({
      effectiveGnulaUrl,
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
    5600,
    [] as TrackRecord[]
  ).then((res) => {
    gnulaTracks = res;
    gnulaSettled = true;
    signalFastDirectEsIfReady(res, 'gnula');
    if (movidySettled && spanishSeriesSettled && bingetrixSettled && res.length === 0 && providerTracks.length > 0) {
      signalFastDirectEsIfReady(providerTracks, 'other');
    }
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
            limit: 20,
          }),
          3800,
          [] as TrackRecord[]
        ).then((res) => {
          providerTracks = res;
          signalFastDirectEsIfReady(res, 'provider');
        })
      : Promise.resolve();
  const dmP =
    effectiveMediaType === 'tv' && combinedTitleHints.length > 0
      ? withExtractTimeout(
          extractDailymotionSeriesTracks({
            tmdbId: resolvedTmdbId,
            mediaType: effectiveMediaType,
            season: effectiveSeason,
            episode: effectiveEpisode,
            titleHints: combinedTitleHints,
            episodeTitleHint: effectiveEpisodeTitleHint,
          }),
          4800,
          [] as TrackRecord[]
        ).then((res) => {
          dailymotionTracks = res;
          signalFastDirectEsIfReady(res);
        })
      : Promise.resolve();
  const archiveP =
    effectiveMediaType === 'tv' &&
    combinedTitleHints.length > 0 &&
    (tmdbOriginalLanguage === 'es' || preferLang === 'ES' || String(resolvedTmdbId || '') === '35338')
      ? withExtractTimeout(
          extractArchiveOrgTracks({
            tmdbId: resolvedTmdbId,
            mediaType: effectiveMediaType,
            season: effectiveSeason,
            episode: effectiveEpisode,
            titleHints: combinedTitleHints,
            originalLanguage: tmdbOriginalLanguage,
          }),
          4000,
          [] as TrackRecord[]
        ).then((res) => {
          archiveOrgTracks = res;
          signalFastDirectEsIfReady(res);
        })
      : Promise.resolve();
  const spanishSeriesP =
    effectiveMediaType === 'tv' &&
    combinedTitleHints.length > 0 &&
    (preferLang !== 'EN' || tmdbOriginalLanguage === 'es' || String(resolvedTmdbId || '') === '35338')
      ? withExtractTimeout(
          extractSpanishSeriesTracks({
            tmdbId: resolvedTmdbId,
            mediaType: effectiveMediaType,
            season: effectiveSeason,
            episode: effectiveEpisode,
            titleHints: combinedTitleHints,
          }),
          5400,
          [] as TrackRecord[]
        ).then((res) => {
          spanishSeriesTracks = res;
          spanishSeriesSettled = true;
          signalFastDirectEsIfReady(res, 'spanish_series');
          if (res.length === 0) {
            if (movidyTracks.length > 0) signalFastDirectEsIfReady(movidyTracks, 'movidy');
            if (gnulaTracks.length > 0) signalFastDirectEsIfReady(gnulaTracks, 'gnula');
            if (bingetrixTracks.length > 0) signalFastDirectEsIfReady(bingetrixTracks, 'bingetrix');
            if (providerTracks.length > 0) signalFastDirectEsIfReady(providerTracks, 'other');
          }
        })
      : Promise.resolve().then(() => {
          spanishSeriesSettled = true;
        });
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
          4400,
          { tracks: [] as TrackRecord[], subtitles: [] as MontepinarSubtitleItem[] }
        ).then((res) => {
          montepinarExtracted = res;
          signalFastDirectEsIfReady(res.tracks);
        })
      : Promise.resolve();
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
          4400,
          [] as TrackRecord[]
        ).then((res) => {
          esTracks = res;
          signalFastDirectEsIfReady(res);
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
        4400,
        null
      ).then((res) => {
        vestExtractedHolder.value = res;
        if (res?.tracks) signalFastDirectEsIfReady(res.tracks);
      })
    : Promise.resolve();

  const clipboxP =
    resolvedTmdbId
      ? withExtractTimeout(
          extractClipboxDirectStreams({
            tmdbId: resolvedTmdbId,
            mediaType: effectiveMediaType,
            season: effectiveSeason,
            episode: effectiveEpisode,
            originalLanguage: tmdbOriginalLanguage,
            skipStreamProbe: false,
          }),
          3200,
          { tracks: [], subtitles: [] } as ClipboxDirectExtractResult
        ).then((res) => {
          const normalizedTracks = (res.tracks || []).map((tr) => ({
            ...tr,
            label: /^clipbox\b/i.test(tr.label || '')
              ? tr.label
              : `ClipBox · ${String(tr.label || 'Original HD').replace(/\s*·\s*ClipBox\s*(?:HLS|MP4)?/gi, '').trim()}`,
          }));
          clipboxExtracted = {
            tracks: normalizedTracks,
            subtitles: res.subtitles || [],
          };
          signalFastDirectEsIfReady(normalizedTracks, 'clipbox');
        })
      : Promise.resolve();
  const vidrockP =
    resolvedTmdbId && !directOnly
      ? withExtractTimeout(
          extractVidRockHlsTracks({
            tmdbId: resolvedTmdbId,
            mediaType: effectiveMediaType,
            season: effectiveSeason,
            episode: effectiveEpisode,
          }),
          3000,
          [] as TrackRecord[]
        ).then((res) => {
          vidrockTracks = (res || []).map((tr) => ({
            ...tr,
            label: /^clipbox\b/i.test(tr.label || '') ? tr.label : `ClipBox · ${tr.label}`,
          }));
          signalFastDirectEsIfReady(vidrockTracks, 'clipbox');
        })
      : Promise.resolve();

  const bingetrixP =
    resolvedTmdbId
      ? withExtractTimeout(
          extractBingetrixEnglishTracks({
            tmdbId: resolvedTmdbId,
            mediaType: effectiveMediaType,
            season: effectiveSeason,
            episode: effectiveEpisode,
          }),
          4800,
          [] as TrackRecord[]
        ).then((res) => {
          bingetrixTracks = (res || [])
            .filter((tr) => /^\/api\//.test(String(tr.resolvedStreamUrl || '')))
            .map((tr, idx) => ({
              ...tr,
              id: tr.id?.startsWith('bingetrix-') ? tr.id : `bingetrix-hls-${idx + 1}`,
              label: /^bingetrix\b/i.test(tr.label || '')
                ? tr.label
                : `Bingetrix · ${String(tr.label || 'Original 1080p').trim()}`,
              resolverType: 'direct_hls' as const,
            }));
          bingetrixSettled = true;
          signalFastDirectEsIfReady(bingetrixTracks, 'bingetrix');
          if (
            movidySettled &&
            gnulaSettled &&
            spanishSeriesSettled &&
            bingetrixTracks.length === 0 &&
            providerTracks.length > 0
          ) {
            signalFastDirectEsIfReady(providerTracks, 'other');
          }
        })
      : Promise.resolve().then(() => {
          bingetrixSettled = true;
        });

  const primaryAllPromise = Promise.all([
    movidyP,
    gnulaP,
    providerP,
    dmP,
    archiveP,
    spanishSeriesP,
    montepinarP,
    embed69P,
    vestP,
    clipboxP,
    vidrockP,
    bingetrixP,
  ]);
  primaryAllPromise.catch(() => {});

  const coreSpanishReadyPromise = Promise.all([movidyP, gnulaP, spanishSeriesP, bingetrixP, providerP]);
  coreSpanishReadyPromise.catch(() => {});

  // Always let Movidy, GnulaHD, SeriesMetro, Bingetrix & warm providers settle within the extraction budget.
  // Never cut off Spanish/multi-language sources early just because a card carried a direct Xtream provider URL
  // (many Xtream series are English + Arabic subtitles without Castellano).
  const elapsedBeforeWait = Date.now() - extractStartedAt;
  const maxWaitForSourcesMs = Math.max(3600, Math.min(6200, 8600 - elapsedBeforeWait));
  await Promise.race([
    primaryAllPromise,
    fastDirectReadyPromise.then(
      () => new Promise<void>((resolve) => setTimeout(resolve, 220))
    ),
    coreSpanishReadyPromise.then(() =>
      Promise.race([
        fastDirectReadyPromise,
        new Promise<void>((resolve) =>
          setTimeout(resolve, isSpanishNativePreferred ? 260 : 400)
        ),
      ])
    ),
    new Promise<void>((resolve) => setTimeout(resolve, maxWaitForSourcesMs)),
  ]);

  const alreadyHasClickedProvider =
    Boolean(directPlaybackUrlParam) &&
    providerTracks.some(
      (pt) =>
        pt.resolvedStreamUrl === directPlaybackUrlParam || pt.sourceUrl === directPlaybackUrlParam
    );
  const clickedHasExplicitSpanishHint =
    /\b(?:castellano|españa|espana|espanol|español|dual\s*es|es\s*[|:\-])\b/i.test(titleHint);
  const clickedProviderTracks: TrackRecord[] =
    !alreadyHasClickedProvider &&
    /^\/api\/providers\/(?:vod|series-stream)\//i.test(directPlaybackUrlParam) &&
    !FORBIDDEN_EMBED_OR_VID_RE.test(directPlaybackUrlParam)
      ? [
          {
            id: `provider-clicked-${clickedHasExplicitSpanishHint ? 'es' : 'vo'}`,
            label: clickedHasExplicitSpanishHint
              ? 'Servidor Directo · Castellano'
              : 'Servidor Directo · VO / Multi',
            lang: clickedHasExplicitSpanishHint ? 'ES' : 'OTHER',
            quality: /4k|2160/i.test(titleHint) ? '4K UHD' : '1080p FHD',
            sourceUrl: directPlaybackUrlParam,
            resolvedStreamUrl: directPlaybackUrlParam,
            resolverType: /\.m3u8(\?|$)/i.test(directPlaybackUrlParam) ? 'direct_hls' : 'direct_mp4',
          },
        ]
      : [];

  const montepinarTracks: TrackRecord[] = montepinarExtracted?.tracks || [];
  const montepinarSubtitles = montepinarExtracted?.subtitles || [];
  const vestTracks: TrackRecord[] = vestExtractedHolder.value?.tracks || [];
  const vestSubtitles = vestExtractedHolder.value?.subtitles || [];
  const vestDetailMeta = vestExtractedHolder.value?.detail || extractedVestDetail;

  const rawDiscovered: TrackRecord[] = isVestLink
    ? [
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

  const authorizedVod = await withExtractTimeout(authorizedVodPromise, Math.max(50, Math.min(1200, 8000 - (Date.now() - extractStartedAt))), {tracks: [], subtitles: [], expiresAt: 0});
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
      const archiveNorm = rawU.match(/archive\.org\/(?:\d+\/items|download)\/([^?#]+)/i)?.[1];
      const dedupeKey = archiveNorm ? `ia:${decodeURIComponent(archiveNorm).toLowerCase()}` : rawU;
      if (!dedupeKey) return true;
      const languageKey = String(tr.id || '').startsWith('authorized-vod-') ? dedupeKey + '|' + tr.lang : dedupeKey;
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

  const { orderedTracks, getLangScore, sourcePriority, getTrackHealthScore } = rankCandidateTracks({
    allDiscovered,
    preferLang,
    isVestLink,
    hasExplicitMovidyUrl,
    hasExplicitGnulaUrl,
    healthMap: channelHealthMonitor.getAllTrackStatuses(),
  });

  const maxResolveBudgetMs = Math.max(2400, Math.min(4200, 10800 - (Date.now() - extractStartedAt)));
  const resolvedSelection = await resolveOrderedCandidateTracks({
    orderedTracks,
    getLangScore,
    sourcePriority,
    getTrackHealthScore,
    isSandboxedFrame,
    directOnly: true,
    maxResolveBudgetMs,
  });

  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    logger.info(
      {
        tmdbId: resolvedTmdbId || null,
        mediaType: effectiveMediaType,
        season: effectiveMediaType === 'tv' ? effectiveSeason : undefined,
        episode: effectiveMediaType === 'tv' ? effectiveEpisode : undefined,
        preferLang,
        titleHints: combinedTitleHints.slice(0, 4),
        gnulaUrl: effectiveGnulaUrl || null,
        movidyUrl: effectiveMovidyUrl || null,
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
      subtitlesPromise,
    });
    if (authorizedVod.expiresAt > 0) result.expiresAt = Math.min(result.expiresAt, authorizedVod.expiresAt);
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
    if (tmdbOriginalLanguage === 'es' && preferLang === 'ES') {
      return sendUnavailable(503, {
        success: false,
        code: 'LANGUAGE_SOURCE_UNCONFIRMED',
        retryable: true,
        canUseCloudBrowser: false,
        error:
          'No se pudo confirmar una fuente en castellano en esta búsqueda. Puedes reintentar.',
      });
    }
  }

  return null;
}
