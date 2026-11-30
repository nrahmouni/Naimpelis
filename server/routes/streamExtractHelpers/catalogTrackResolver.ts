/**
 * @module server/routes/streamExtractHelpers/catalogTrackResolver
 * @description Resolves ordered stream candidate tracks into native HLS/MP4 URLs with optional directOnly mode.
 */
import {
  buildHlsProxyUrl,
  buildTsProxyUrl,
  type ExtractedStreamResult,
  type SubtitleTrackOutput,
  type TrackRecord,
} from '../../extractors/httpHelpers.ts';
import { unpackVidhideToHls } from '../../extractors/vidhideEmbed69.ts';
import {
  extractMovidyPageTracks,
  findMovidyUrlByTitle,
  resolveMovidyEmbedTrack,
} from '../../extractors/bingetrixMovidy.ts';
import {
  extractGnulaHdTracks,
  findGnulaHdUrlByTitle,
} from '../../extractors/gnulaHdExtractor.ts';
import { sniffStreamWithHeadless } from '../../extractors/sportsExtractor.ts';
import { probeProviderStreamAlive } from '../../services/providers/xtreamMultiProviderService.ts';
import { verifyResolvedPlayableStream } from '../../services/prePlaybackVerifier.ts';
import { normalizeTrackLangCode } from '../../services/trackRankingService.ts';

export interface SubtitleCandidateRecord {
  id?: string;
  label?: string;
  lang?: string;
  url: string;
  source?: string;
}

/**
 * Negative cache for dead stream URLs (40s TTL) to prevent hammering failing mirrors.
 */
export const deadTrackUrlCache = new Map<string, number>();
const DEAD_TRACK_CACHE_TTL_MS = 40_000;

function withExtractTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    p.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

export async function resolveMovidyTracksForCatalog(opts: {
  effectiveMovidyUrl: string;
  combinedTitleHints: string[];
  effectiveYearForExtract?: string;
  effectiveMediaType: 'movie' | 'tv';
  resolvedTmdbId?: string | number | null;
  tmdbDirector?: string;
  tmdbRuntimeMin?: number;
  effectiveSeason?: number;
  effectiveEpisode?: number;
}): Promise<TrackRecord[]> {
  try {
    let mvUrl = opts.effectiveMovidyUrl;
    if (!mvUrl && opts.combinedTitleHints.length > 0) {
      mvUrl =
        (await findMovidyUrlByTitle(opts.combinedTitleHints[0], opts.effectiveYearForExtract, {
          expectedDirector: opts.effectiveMediaType === 'movie' ? opts.tmdbDirector || undefined : undefined,
          expectedRuntimeMin:
            opts.effectiveMediaType === 'movie' ? opts.tmdbRuntimeMin || undefined : undefined,
          titleHints: opts.combinedTitleHints,
          expectedMediaType: opts.effectiveMediaType,
        })) || '';
    }
    if (!mvUrl) return [];
    return await extractMovidyPageTracks(mvUrl, {
      expectedYear: opts.effectiveYearForExtract,
      requireMovieOnly: opts.effectiveMediaType === 'movie',
      expectedTitleHints:
        opts.resolvedTmdbId || opts.combinedTitleHints.length > 0 ? opts.combinedTitleHints : undefined,
      expectedDirector: opts.effectiveMediaType === 'movie' ? opts.tmdbDirector || undefined : undefined,
      expectedRuntimeMin:
        opts.effectiveMediaType === 'movie' ? opts.tmdbRuntimeMin || undefined : undefined,
      season: opts.effectiveMediaType === 'tv' ? opts.effectiveSeason : undefined,
      episode: opts.effectiveMediaType === 'tv' ? opts.effectiveEpisode : undefined,
    });
  } catch {
    return [];
  }
}

export async function resolveGnulaTracksForCatalog(opts: {
  effectiveGnulaUrl: string;
  combinedTitleHints: string[];
  effectiveYearForExtract?: string;
  effectiveMediaType: 'movie' | 'tv';
  resolvedTmdbId?: string | number | null;
  tmdbDirector?: string;
  tmdbRuntimeMin?: number;
  effectiveSeason: number;
  effectiveEpisode: number;
}): Promise<TrackRecord[]> {
  try {
    let gnUrl = opts.effectiveGnulaUrl;
    if (!gnUrl && opts.combinedTitleHints.length > 0) {
      gnUrl =
        (await findGnulaHdUrlByTitle(opts.combinedTitleHints, opts.effectiveYearForExtract, {
          expectedDirector: opts.effectiveMediaType === 'movie' ? opts.tmdbDirector || undefined : undefined,
          expectedRuntimeMin:
            opts.effectiveMediaType === 'movie' ? opts.tmdbRuntimeMin || undefined : undefined,
          titleHints: opts.combinedTitleHints,
          expectedMediaType: opts.effectiveMediaType,
        })) || '';
    }
    if (!gnUrl) return [];
    return await extractGnulaHdTracks(gnUrl, {
      expectedYear: opts.effectiveYearForExtract,
      expectedTitleHints:
        opts.resolvedTmdbId || opts.combinedTitleHints.length > 0 ? opts.combinedTitleHints : undefined,
      expectedDirector: opts.effectiveMediaType === 'movie' ? opts.tmdbDirector || undefined : undefined,
      expectedRuntimeMin:
        opts.effectiveMediaType === 'movie' ? opts.tmdbRuntimeMin || undefined : undefined,
      mediaType: opts.effectiveMediaType,
      season: opts.effectiveSeason,
      episode: opts.effectiveEpisode,
    });
  } catch {
    return [];
  }
}

export interface ResolvedCandidateTracksResult {
  primaryStreamUrl: string;
  primaryMode: 'hls' | 'direct';
  resolvedTrack: TrackRecord | null;
  validTracks: TrackRecord[];
}

export async function resolveOrderedCandidateTracks(opts: {
  orderedTracks: TrackRecord[];
  getLangScore: (lang: string) => number;
  sourcePriority: (tr: TrackRecord) => number;
  getTrackHealthScore: (tr: TrackRecord) => number;
  isSandboxedFrame?: boolean;
  directOnly?: boolean;
}): Promise<ResolvedCandidateTracksResult | null> {
  const {
    orderedTracks,
    getLangScore,
  } = opts;

  let primaryStreamUrl = '';
  let primaryMode: 'hls' | 'direct' = 'hls';
  let resolvedTrack: TrackRecord | null = null;
  const deadTrackIndices = new Set<number>();
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

  const tierScores = Array.from(new Set(orderedTracks.map((t) => getLangScore(t.lang)))).sort(
    (a, b) => a - b
  );

  const resolveSingleCandidate = async (
    idx: number,
    candidate: TrackRecord
  ): Promise<{ idx: number; streamUrl: string; mode: 'hls' | 'direct'; updatedTrack: TrackRecord } | null> => {
    if (candidate.sourceUrl && deadTrackUrlCache.has(candidate.sourceUrl)) {
      const exp = deadTrackUrlCache.get(candidate.sourceUrl) || 0;
      if (Date.now() < exp) {
        deadTrackIndices.add(idx);
        return null;
      }
    }

    const markDead = () => {
      deadTrackIndices.add(idx);
      if (candidate.sourceUrl) {
        deadTrackUrlCache.set(candidate.sourceUrl, Date.now() + DEAD_TRACK_CACHE_TTL_MS);
        if (deadTrackUrlCache.size > 500) {
          const oldest = deadTrackUrlCache.keys().next().value;
          if (oldest) deadTrackUrlCache.delete(oldest);
        }
      }
    };

    if (
      candidate.resolverType === 'web_embed' ||
      candidate.resolverType === 'bingetrix_en'
    ) {
      markDead();
      return null;
    }

    if (candidate.resolvedStreamUrl) {
      const u = candidate.resolvedStreamUrl;
      if (!isTestEnv) {
        const isProv = /^\/api\/providers\/(?:vod|series-stream|live)\//i.test(u);
        const alive = isProv
          ? await probeProviderStreamAlive(u).catch(() => false)
          : await verifyResolvedPlayableStream(u, { resolverType: candidate.resolverType }).catch(
              () => false
            );
        if (!alive) {
          markDead();
          return null;
        }
      }
      return {
        idx,
        streamUrl: u,
        mode: candidate.resolverType === 'direct_mp4' ? 'direct' : 'hls',
        updatedTrack: candidate,
      };
    }

    if (candidate.resolverType === 'movidy_embed') {
      const resolvedMv = await withExtractTimeout(
        resolveMovidyEmbedTrack(candidate.sourceUrl),
        2800,
        null
      );
      if (resolvedMv?.mode === 'hls') {
        const playable = isTestEnv
          ? true
          : await verifyResolvedPlayableStream(resolvedMv.proxyUrl, {
              resolverType: 'tdt_hls',
            }).catch(() => false);
        if (playable) {
          const updatedTrack = { ...candidate, resolvedStreamUrl: resolvedMv.proxyUrl };
          orderedTracks[idx] = updatedTrack;
          return { idx, streamUrl: resolvedMv.proxyUrl, mode: 'hls', updatedTrack };
        }
      }
      markDead();
      return null;
    }

    if (candidate.resolverType === 'vidhide_hls') {
      const unpacked = await withExtractTimeout(
        unpackVidhideToHls(candidate.sourceUrl),
        3000,
        null
      );
      if (unpacked) {
        const playable = isTestEnv
          ? true
          : await verifyResolvedPlayableStream(unpacked.proxyUrl, {
              resolverType: 'tdt_hls',
            }).catch(() => false);
        if (playable) {
          const updatedTrack = { ...candidate, resolvedStreamUrl: unpacked.proxyUrl };
          orderedTracks[idx] = updatedTrack;
          return { idx, streamUrl: unpacked.proxyUrl, mode: 'hls', updatedTrack };
        }
      }
      markDead();
      return null;
    }

    if (candidate.resolverType === 'embed_sniff') {
      if (opts.directOnly) {
        markDead();
        return null;
      }
      const sniffed = await withExtractTimeout(
        sniffStreamWithHeadless(candidate.sourceUrl),
        3500,
        null
      );
      if (sniffed) {
        const proxiedUrl = sniffed.isDirectMp4
          ? buildTsProxyUrl(sniffed.streamUrl, sniffed.referer)
          : buildHlsProxyUrl(sniffed.streamUrl, sniffed.referer);
        const playable = isTestEnv
          ? true
          : await verifyResolvedPlayableStream(proxiedUrl, {
              resolverType: sniffed.isDirectMp4 ? 'direct_mp4' : 'tdt_hls',
            }).catch(() => false);
        if (playable) {
          const updatedTrack = { ...candidate, resolvedStreamUrl: proxiedUrl };
          orderedTracks[idx] = updatedTrack;
          return {
            idx,
            streamUrl: proxiedUrl,
            mode: sniffed.isDirectMp4 ? 'direct' : 'hls',
            updatedTrack,
          };
        }
      }
      markDead();
      return null;
    }

    return null;
  };

  for (const tierScore of tierScores) {
    const tierIndices: number[] = [];
    for (let i = 0; i < orderedTracks.length; i++) {
      if (getLangScore(orderedTracks[i].lang) === tierScore) {
        tierIndices.push(i);
      }
    }

    const preResolvedIndices = tierIndices.filter((idx) => Boolean(orderedTracks[idx]?.resolvedStreamUrl));
    const unresolvedIndices = tierIndices.filter((idx) => !orderedTracks[idx]?.resolvedStreamUrl);
    const orderedTierIndices = [...preResolvedIndices, ...unresolvedIndices];

    for (let b = 0; b < orderedTierIndices.length; b += 3) {
      const batchIndices = orderedTierIndices.slice(b, b + 3);
      const batchResults = await Promise.all(
        batchIndices.map((idx) => resolveSingleCandidate(idx, orderedTracks[idx]))
      );
      const winner = batchResults.find((r): r is NonNullable<typeof r> => Boolean(r?.streamUrl));
      if (winner) {
        primaryStreamUrl = winner.streamUrl;
        primaryMode = winner.mode;
        resolvedTrack = winner.updatedTrack;
        break;
      }
    }

    if (primaryStreamUrl) break;
  }

  if (!primaryStreamUrl) return null;

  const validTracks = orderedTracks.filter(
    (tr, idx) =>
      !deadTrackIndices.has(idx) &&
      tr.resolverType !== 'web_embed' &&
      tr.resolverType !== 'bingetrix_en'
  );

  return {
    primaryStreamUrl,
    primaryMode,
    resolvedTrack,
    validTracks,
  };
}

export async function buildResolvedCatalogStreamResult(opts: {
  resolvedSelection: ResolvedCandidateTracksResult;
  preferLang: string;
  titleHint: string;
  extractedMovidyCleanTitle: string;
  extractedGnulaCleanTitle: string;
  tmdbResolvedTitle: string;
  effectiveMediaType: 'movie' | 'tv';
  effectiveSeason: number;
  effectiveEpisode: number;
  vestDetailMeta?: {
    currentEpisodeNumber?: number;
    coverVerticalUrl?: string;
    coverHorizontalUrl?: string;
  } | null;
  vestSubtitles: SubtitleCandidateRecord[];
  clipboxSubtitles: SubtitleCandidateRecord[];
  ghostflixSubtitles: SubtitleCandidateRecord[];
  extraSubtitles?: SubtitleCandidateRecord[];
  resolvedTmdbId: string | number | null;
  subtitlesPromise: Promise<SubtitleCandidateRecord[]>;
}): Promise<ExtractedStreamResult> {
  const { primaryStreamUrl, primaryMode, resolvedTrack, validTracks } = opts.resolvedSelection;
  const resolvedLang = normalizeTrackLangCode(resolvedTrack?.lang || opts.preferLang) || opts.preferLang;
  const resolvedLabel = resolvedTrack?.label || opts.preferLang;
  const availableLanguages = Array.from(
    new Set(validTracks.map((t) => normalizeTrackLangCode(t.lang || '')).filter(Boolean))
  );
  const languageFallbackUsed =
    (opts.preferLang === 'ES' && resolvedLang !== 'ES') ||
    (opts.preferLang === 'LAT' && resolvedLang !== 'LAT') ||
    (opts.preferLang === 'VOSE' && resolvedLang !== 'VOSE') ||
    (opts.preferLang === 'EN' && resolvedLang !== 'EN');

  const baseCleanTitle =
    opts.extractedMovidyCleanTitle || opts.extractedGnulaCleanTitle || opts.tmdbResolvedTitle;
  const displayTitle =
    opts.titleHint ||
    (baseCleanTitle
      ? opts.effectiveMediaType === 'tv'
        ? `${baseCleanTitle} · ${
            opts.vestDetailMeta &&
            (opts.vestDetailMeta.currentEpisodeNumber || 0) > 1 &&
            opts.effectiveSeason === 1
              ? `Ep. ${opts.vestDetailMeta.currentEpisodeNumber}`
              : `${opts.effectiveSeason}x${String(opts.effectiveEpisode).padStart(2, '0')}`
          }`
        : baseCleanTitle
      : 'RiffanTV HD');

  const rawMergedSubs: SubtitleCandidateRecord[] = [
    ...(opts.extraSubtitles || []),
    ...opts.vestSubtitles,
    ...opts.clipboxSubtitles,
    ...opts.ghostflixSubtitles,
  ];
  if (rawMergedSubs.length === 0 && (opts.resolvedTmdbId || baseCleanTitle || opts.titleHint)) {
    const searchedSubs = await withExtractTimeout(opts.subtitlesPromise, 650, [] as SubtitleCandidateRecord[]);
    rawMergedSubs.push(...searchedSubs);
  } else if (opts.resolvedTmdbId) {
    const searchedSubs = await withExtractTimeout(opts.subtitlesPromise, 250, [] as SubtitleCandidateRecord[]);
    rawMergedSubs.push(...searchedSubs);
  }
  const seenSubUrls = new Set<string>();
  const combinedSubtitles: SubtitleTrackOutput[] = [];
  for (const s of rawMergedSubs) {
    const u = String(s?.url || '').trim();
    if (!u || seenSubUrls.has(u)) continue;
    seenSubUrls.add(u);
    const langCode = String(s?.lang || 'ES').trim().toUpperCase() || 'ES';
    combinedSubtitles.push({
      id: String(s?.id || `sub-${langCode.toLowerCase()}-${combinedSubtitles.length}`),
      label: String(s?.label || langCode),
      lang: langCode,
      url: u,
      ...(s?.source ? { source: s.source } : {}),
    });
  }

  const cacheTtlMs =
    primaryMode === 'hls' && !languageFallbackUsed
      ? 8 * 60 * 1000
      : primaryMode === 'hls'
      ? 90 * 1000
      : 20 * 1000;
  return {
    success: true,
    mode: primaryMode,
    streamUrl: primaryStreamUrl,
    title: displayTitle,
    poster: opts.vestDetailMeta?.coverVerticalUrl
      ? `/api/img-proxy?url=${encodeURIComponent(opts.vestDetailMeta.coverVerticalUrl)}`
      : undefined,
    backdrop: opts.vestDetailMeta?.coverHorizontalUrl
      ? `/api/img-proxy?url=${encodeURIComponent(opts.vestDetailMeta.coverHorizontalUrl)}`
      : undefined,
    tracks: validTracks,
    subtitles: combinedSubtitles.length > 0 ? combinedSubtitles : undefined,
    requestedLang: opts.preferLang,
    resolvedLang,
    resolvedLabel,
    languageFallbackUsed,
    availableLanguages,
    expiresAt: Date.now() + cacheTtlMs,
  };
}
