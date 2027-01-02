/**
 * @module server/routes/streamExtractHelpers/catalogTrackResolver
 * @description Resolves ordered stream candidate tracks into native HLS/MP4 URLs with optional directOnly mode.
 */
import {
  buildHlsProxyUrl,
  buildTsProxyUrl,
  getPreferredUpstreamUa,
  resolveKnownUpstreamReferer,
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
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import { quarantineVodSourceUrl } from '../../services/vodSourceMapService.ts';
import { recordVodHostOutcome } from '../../services/vodHostCircuitBreaker.ts';
import { resolveDomainHeaderProfile } from '../proxies/domainHeaderProfiles.ts';
import { prewarmVodHlsPipeline, setWarmRawManifest } from '../proxies/liveManifestWarmCache.ts';
import { getSeriesProviderPriority, getVodSourceTier, normalizeTrackLangCode } from '../../services/trackRankingService.ts';
import { rememberVodIdentity } from '../../services/signalLearningEngine.ts';

export interface SubtitleCandidateRecord {
  id?: string;
  label?: string;
  lang?: string;
  url: string;
  source?: string;
}

async function withExtractTimeout<T, F>(p: Promise<T>, ms: number, fallback: F): Promise<T | F> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p.catch(() => fallback),
      new Promise<F>(resolve => { timer = setTimeout(() => resolve(fallback), ms); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function probeHlsProxyManifestAlive(proxyUrl: string, timeoutMs = 2_400): Promise<boolean | null> {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return true;
  if (!/^\/api\/hls-proxy\//i.test(proxyUrl)) return true;
  try {
    const parsedProxy = new URL(proxyUrl, 'http://localhost');
    const targetUrl = String(parsedProxy.searchParams.get('url') || '').trim();
    if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) return false;
    await assertSafeProxyUrl(targetUrl);
    const rawRef = String(parsedProxy.searchParams.get('referer') || '').trim();
    const effectiveRef = resolveKnownUpstreamReferer(targetUrl, rawRef);
    const explicitHeaders: Record<string, string> = {
      'User-Agent': getPreferredUpstreamUa(targetUrl),
      Accept: '*/*',
    };
    if (effectiveRef && /^https?:\/\//i.test(effectiveRef)) {
      explicitHeaders.Referer = effectiveRef;
      try {
        explicitHeaders.Origin = new URL(effectiveRef).origin;
      } catch {
        // ignore invalid referer origin
      }
    }
    const profile = resolveDomainHeaderProfile(targetUrl, explicitHeaders);
    const res = await streamingFetch(targetUrl, {
      headers: profile.headers,
      timeoutMs: Math.min(2_800, Math.max(900, timeoutMs)),
    });
    if (!res.ok) {
      void res.body?.cancel().catch(() => {});
      return false;
    }
    const fullText = await res.text();
    const headSnippet = fullText.slice(0, 2048);
    if (!headSnippet.includes('#EXTM3U') || /^\s*<(?:!doctype|html)/i.test(headSnippet)) {
      return false;
    }
    // Reuse the verified master manifest we just downloaded instead of discarding it,
    // and pre-warm variant + first 2 VOD segments in RAM before returning HTTP 200.
    const resolvedBaseUrl = res.url || targetUrl;
    setWarmRawManifest(
      targetUrl,
      { text: fullText, baseUrl: resolvedBaseUrl, referer: effectiveRef },
      { isVod: true }
    );
    void prewarmVodHlsPipeline(targetUrl, fullText, resolvedBaseUrl, effectiveRef).catch(() => {});
    return true;
  } catch (err) {
    const msg =
      err instanceof Error
        ? `${err.name} ${err.message} ${String((err as { code?: unknown }).code || '')}`
        : String(err || '');
    if (/ERR_SSRF|private or disallowed/i.test(msg)) {
      return false;
    }
    // Timeout / transient network abort is inconclusive — never treat as definitively dead
    return null;
  }
}

export async function resolveMovidyTracksForCatalog(opts: {
  effectiveMovidyUrl: string;
  combinedTitleHints: string[];
  effectiveYearForExtract?: string;
  effectiveMediaType: 'movie' | 'tv';
  resolvedTmdbId?: string | number | null;
  tmdbDirector?: string;
  tmdbRuntimeMin?: number;
  season?: number;
  episode?: number;
  preferLang?: string;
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
    const mvTracks = await extractMovidyPageTracks(mvUrl, {
      expectedYear: opts.effectiveYearForExtract,
      requireMovieOnly: opts.effectiveMediaType === 'movie',
      expectedTitleHints:
        opts.resolvedTmdbId || opts.combinedTitleHints.length > 0 ? opts.combinedTitleHints : undefined,
      expectedDirector: opts.effectiveMediaType === 'movie' ? opts.tmdbDirector || undefined : undefined,
      expectedRuntimeMin:
        opts.effectiveMediaType === 'movie' ? opts.tmdbRuntimeMin || undefined : undefined,
      season: opts.effectiveMediaType === 'tv' ? opts.season : undefined,
      episode: opts.effectiveMediaType === 'tv' ? opts.episode : undefined,
      preferLang: opts.preferLang,
    });
    if (mvTracks.length > 0 && opts.resolvedTmdbId) {
      rememberVodIdentity({
        mediaType: opts.effectiveMediaType,
        tmdbId: opts.resolvedTmdbId,
        sourceFamily: 'movidy',
        canonicalUrl: mvUrl,
        verifiedLangs: mvTracks.map((t) => String(t.lang || '')).filter(Boolean),
      });
    }
    return mvTracks.map((t) => (t.pageUrl ? t : { ...t, pageUrl: mvUrl }));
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
  preferLang?: string;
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
    const gnTracks = await extractGnulaHdTracks(gnUrl, {
      expectedYear: opts.effectiveYearForExtract,
      expectedTitleHints:
        opts.resolvedTmdbId || opts.combinedTitleHints.length > 0 ? opts.combinedTitleHints : undefined,
      expectedDirector: opts.effectiveMediaType === 'movie' ? opts.tmdbDirector || undefined : undefined,
      expectedRuntimeMin:
        opts.effectiveMediaType === 'movie' ? opts.tmdbRuntimeMin || undefined : undefined,
      mediaType: opts.effectiveMediaType,
      tmdbId: opts.resolvedTmdbId || undefined,
      season: opts.effectiveSeason,
      episode: opts.effectiveEpisode,
      preferLang: opts.preferLang,
    });
    if (gnTracks.length > 0 && opts.resolvedTmdbId) {
      rememberVodIdentity({
        mediaType: opts.effectiveMediaType,
        tmdbId: opts.resolvedTmdbId,
        sourceFamily: 'gnula',
        canonicalUrl: gnUrl,
        verifiedLangs: gnTracks.map((t) => String(t.lang || '')).filter(Boolean),
      });
    }
    return gnTracks.map((t) => (t.pageUrl ? t : { ...t, pageUrl: gnUrl }));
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
  maxResolveBudgetMs?: number;
  hardStopAt?: number;
  deadUrls?: Set<string>;
  preferSeriesProviders?: boolean;
}): Promise<ResolvedCandidateTracksResult | null> {
  const {
    orderedTracks,
    getLangScore,
    deadUrls,
  } = opts;

  const rawDeadlineAt = Date.now() + Math.max(900, opts.maxResolveBudgetMs ?? 7_000);
  let deadlineAt = opts.hardStopAt ? Math.min(rawDeadlineAt, opts.hardStopAt) : rawDeadlineAt;
  const remainingBudget = (capMs: number): number =>
    Math.min(capMs, Math.max(450, deadlineAt - Date.now()));

  let primaryStreamUrl = '';
  let primaryMode: 'hls' | 'direct' = 'hls';
  let resolvedTrack: TrackRecord | null = null;
  const deadTrackIndices = new Set<number>();

  const markDead = (idx: number, candidate: TrackRecord, permanent = false) => {
    deadTrackIndices.add(idx);
    const key = String(candidate.resolvedStreamUrl || candidate.sourceUrl || '').trim();
    if (deadUrls && key) deadUrls.add(key);
    if (permanent && key) quarantineVodSourceUrl(key, 'track_probe_failed');
  };

  const tierScores = Array.from(new Set(orderedTracks.map((t) => getLangScore(t.lang)))).sort(
    (a, b) => a - b
  );

  type CandidateWin = { idx: number; streamUrl: string; mode: 'hls' | 'direct'; updatedTrack: TrackRecord };

  const resolveSingleCandidate = async (
    idx: number,
    candidate: TrackRecord
  ): Promise<CandidateWin | null> => {
    const dedupeKey = String(candidate.resolvedStreamUrl || candidate.sourceUrl || '').trim();
    const rawSourceKey = String(candidate.sourceUrl || '').trim();
    if (
      deadUrls &&
      ((dedupeKey && deadUrls.has(dedupeKey)) || (rawSourceKey && deadUrls.has(rawSourceKey)))
    ) {
      deadTrackIndices.add(idx);
      return null;
    }

    if (
      candidate.resolverType === 'web_embed' ||
      (candidate.resolverType === 'bingetrix_en' &&
        !/^\/api\//.test(String(candidate.resolvedStreamUrl || '')))
    ) {
      markDead(idx, candidate, true);
      return null;
    }

    if (candidate.resolvedStreamUrl) {
      const u = candidate.resolvedStreamUrl;
      if (
        process.env.NODE_ENV !== 'test' &&
        !process.env.VITEST &&
        /^\/api\/providers\/(?:vod|series-stream)\//i.test(u)
      ) {
        if (Date.now() >= deadlineAt) return null;
        const alive = await withExtractTimeout(
          probeProviderStreamAlive(u),
          remainingBudget(1500),
          null
        );
        if (alive === false) {
          markDead(idx, candidate, true);
          return null;
        }
        // If probe timed out (alive === null), still allow playback rather than discarding a live Xtream VOD stream
      } else if (/^\/api\/hls-proxy\//i.test(u)) {
        if (Date.now() >= deadlineAt) return null;
        const probeT0 = Date.now();
        const alive = await withExtractTimeout(
          probeHlsProxyManifestAlive(u, remainingBudget(2400)),
          remainingBudget(2500),
          null
        );
        if (alive === false) {
          recordVodHostOutcome(u, false, Date.now() - probeT0);
          recordVodHostOutcome(candidate.sourceUrl, false, Date.now() - probeT0);
          markDead(idx, candidate, true);
          return null;
        }
        if (alive === true) {
          recordVodHostOutcome(u, true, Date.now() - probeT0);
          recordVodHostOutcome(candidate.sourceUrl, true, Date.now() - probeT0);
        }
      }
      return {
        idx,
        streamUrl: u,
        mode: candidate.resolverType === 'direct_mp4' ? 'direct' : 'hls',
        updatedTrack: candidate,
      };
    }

    if (Date.now() >= deadlineAt) {
      return null;
    }

    const TIMEOUT_SENTINEL = Symbol('extract_timeout');

    if (candidate.resolverType === 'movidy_embed') {
      const mvT0 = Date.now();
      const resolvedMv = await withExtractTimeout<Awaited<ReturnType<typeof resolveMovidyEmbedTrack>>, typeof TIMEOUT_SENTINEL>(
        resolveMovidyEmbedTrack(candidate.sourceUrl),
        remainingBudget(3200),
        TIMEOUT_SENTINEL
      );
      if (resolvedMv === TIMEOUT_SENTINEL) {
        recordVodHostOutcome(candidate.sourceUrl, false, Date.now() - mvT0);
        // Timed out within this wave's budget; do NOT poison deadUrls so Wave 2 can still try it.
        return null;
      }
      if (resolvedMv?.mode === 'hls') {
        const alive = await withExtractTimeout(
          probeHlsProxyManifestAlive(resolvedMv.proxyUrl, remainingBudget(2400)),
          remainingBudget(2500),
          null
        );
        if (alive !== false) {
          recordVodHostOutcome(candidate.sourceUrl, true, Date.now() - mvT0);
          const updatedTrack = { ...candidate, resolvedStreamUrl: resolvedMv.proxyUrl };
          orderedTracks[idx] = updatedTrack;
          return { idx, streamUrl: resolvedMv.proxyUrl, mode: 'hls', updatedTrack };
        }
        recordVodHostOutcome(candidate.sourceUrl, false, Date.now() - mvT0);
        markDead(idx, candidate, true);
        return null;
      }
      recordVodHostOutcome(candidate.sourceUrl, false, Date.now() - mvT0);
      markDead(idx, candidate, false);
      return null;
    }

    if (candidate.resolverType === 'vidhide_hls') {
      const vhT0 = Date.now();
      const unpacked = await withExtractTimeout<Awaited<ReturnType<typeof unpackVidhideToHls>>, typeof TIMEOUT_SENTINEL>(
        unpackVidhideToHls(candidate.sourceUrl, candidate.referer),
        remainingBudget(3800),
        TIMEOUT_SENTINEL
      );
      if (unpacked === TIMEOUT_SENTINEL) {
        recordVodHostOutcome(candidate.sourceUrl, false, Date.now() - vhT0);
        // Timed out within this wave's budget; keep eligible for subsequent wave.
        return null;
      }
      if (unpacked) {
        const alive = await withExtractTimeout(
          probeHlsProxyManifestAlive(unpacked.proxyUrl, remainingBudget(2400)),
          remainingBudget(2500),
          null
        );
        if (alive !== false) {
          recordVodHostOutcome(candidate.sourceUrl, true, Date.now() - vhT0);
          const updatedTrack = { ...candidate, resolvedStreamUrl: unpacked.proxyUrl };
          orderedTracks[idx] = updatedTrack;
          return { idx, streamUrl: unpacked.proxyUrl, mode: 'hls', updatedTrack };
        }
        recordVodHostOutcome(candidate.sourceUrl, false, Date.now() - vhT0);
        markDead(idx, candidate, true);
        return null;
      }
      recordVodHostOutcome(candidate.sourceUrl, false, Date.now() - vhT0);
      markDead(idx, candidate, false);
      return null;
    }

    if (candidate.resolverType === 'embed_sniff') {
      if (opts.directOnly) {
        markDead(idx, candidate, false);
        return null;
      }
      const sniffed = await withExtractTimeout(
        sniffStreamWithHeadless(candidate.sourceUrl),
        remainingBudget(2200),
        null
      );
      if (sniffed) {
        const proxiedUrl = sniffed.isDirectMp4
          ? buildTsProxyUrl(sniffed.streamUrl, sniffed.referer)
          : buildHlsProxyUrl(sniffed.streamUrl, sniffed.referer);
        const updatedTrack = { ...candidate, resolvedStreamUrl: proxiedUrl };
        orderedTracks[idx] = updatedTrack;
        return {
          idx,
          streamUrl: proxiedUrl,
          mode: sniffed.isDirectMp4 ? 'direct' : 'hls',
          updatedTrack,
        };
      }
      markDead(idx, candidate, false);
      return null;
    }

    return null;
  };

  // Keep the first playable fallback while higher-priority providers finish probing.
  const raceBatchForFirstWinner = (batchIndices: number[]): Promise<CandidateWin | null> => {
    if (batchIndices.length === 0) return Promise.resolve(null);
    const priority = (idx: number) => opts.preferSeriesProviders
      ? getSeriesProviderPriority(orderedTracks[idx])
      : 0;
    return new Promise<CandidateWin | null>((resolve) => {
      let cursor = 0;
      let settled = false;
      let best: CandidateWin | null = null;
      let graceTimer: ReturnType<typeof setTimeout> | undefined;
      const active = new Set<number>();
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(graceTimer);
        resolve(best);
      };
      const pump = () => {
        if (settled) return;
        while (active.size < 4 && cursor < batchIndices.length && Date.now() < deadlineAt) {
          const idx = batchIndices[cursor];
          cursor++;
          if (best && priority(idx) >= priority(best.idx)) continue;
          active.add(idx);
          void resolveSingleCandidate(idx, orderedTracks[idx]).then(result => {
            if (settled || !result?.streamUrl) return;
            if (!best || priority(idx) < priority(best.idx)) best = result;
            if (priority(best.idx) === 0) return finish();
            graceTimer ??= setTimeout(finish, Math.max(0, Math.min(900, deadlineAt - Date.now())));
          }).catch(() => undefined).finally(() => {
            active.delete(idx);
            pump();
          });
        }
        if (best) {
          const bestPriority = priority(best.idx);
          if (![...active].some(idx => priority(idx) < bestPriority)) finish();
        } else if (active.size === 0) {
          finish();
        }
      };
      pump();
    });
  };

  const isUnresolvedEmbedOnly = (tr: TrackRecord): boolean =>
    tr.resolverType === 'web_embed' ||
    (tr.resolverType === 'bingetrix_en' && !/^\/api\//.test(String(tr.resolvedStreamUrl || '')));

  for (const tierScore of tierScores) {
    if (Date.now() >= deadlineAt) break;
    // Keep language tiers separate. Give each source tier a slot before
    // filling remaining slots by rank, without barriers between slow batches.
    const groups = [0, 1, 2].map(tier => orderedTracks.flatMap((track, idx) =>
      getLangScore(track.lang) === tierScore && getVodSourceTier(track) === tier ? [idx] : []));
    const indices = [...groups.flatMap(group => group.slice(0, 1)), ...groups.flatMap(group => group.slice(1))];
    if (opts.preferSeriesProviders) {
      const providers = [0, 1, 2, 3].map(priority =>
        indices.filter(idx => getSeriesProviderPriority(orderedTracks[idx]) === priority)
      );
      indices.splice(0, indices.length,
        ...providers.flatMap(group => group.slice(0, 1)),
        ...providers.flatMap(group => group.slice(1))
      );
    }
    const winner = await raceBatchForFirstWinner(indices);
    if (winner) {
      primaryStreamUrl = winner.streamUrl;
      primaryMode = winner.mode;
      resolvedTrack = winner.updatedTrack;
      break;
    }
  }

  // Final guard against tier starvation: if dead mirrors in higher language tiers consumed
  // the resolve deadline while an already-resolved track in a lower tier was never tried,
  // give those ready tracks a quick bounded pass before returning 503.
  if (!primaryStreamUrl) {
    const untouchedResolvedIndices: number[] = [];
    for (let i = 0; i < orderedTracks.length; i++) {
      const tr = orderedTracks[i];
      if (!deadTrackIndices.has(i) && tr.resolvedStreamUrl && !isUnresolvedEmbedOnly(tr)) {
        untouchedResolvedIndices.push(i);
      }
    }
    untouchedResolvedIndices.sort(
      (a, b) => getVodSourceTier(orderedTracks[a]) - getVodSourceTier(orderedTracks[b])
    );
    if (untouchedResolvedIndices.length > 0) {
      const rescueCeiling = opts.hardStopAt
        ? Math.min(Date.now() + 1_200, opts.hardStopAt)
        : Date.now() + 1_200;
      const rescueMs = rescueCeiling - Date.now();
      if (rescueMs >= 350) {
        deadlineAt = Math.max(deadlineAt, rescueCeiling);
        const rescued = await withExtractTimeout(
          raceBatchForFirstWinner(untouchedResolvedIndices.slice(0, 6)),
          rescueMs,
          null
        );
        if (rescued) {
          primaryStreamUrl = rescued.streamUrl;
          primaryMode = rescued.mode;
          resolvedTrack = rescued.updatedTrack;
        }
      }
    }
  }

  if (!primaryStreamUrl) return null;

  const verifiedIdxSet = new Set<number>();
  for (let i = 0; i < orderedTracks.length; i++) {
    const tr = orderedTracks[i];
    if (
      tr.resolvedStreamUrl &&
      !/^\/api\/providers\/(?:vod|series-stream)\//i.test(tr.resolvedStreamUrl)
    ) {
      verifiedIdxSet.add(i);
    } else if (resolvedTrack && tr.id === resolvedTrack.id) {
      verifiedIdxSet.add(i);
    }
  }

  const validTracks = orderedTracks
    .map((tr, idx) => ({ tr, idx }))
    .filter(({ tr, idx }) => !deadTrackIndices.has(idx) && !isUnresolvedEmbedOnly(tr))
    .sort((a, b) => {
      if (resolvedTrack) {
        if (a.tr.id === resolvedTrack.id && b.tr.id !== resolvedTrack.id) return -1;
        if (b.tr.id === resolvedTrack.id && a.tr.id !== resolvedTrack.id) return 1;
      }
      if (opts.preferSeriesProviders) {
        const langDiff = getLangScore(a.tr.lang) - getLangScore(b.tr.lang);
        if (langDiff !== 0) return langDiff;
        const providerDiff = getSeriesProviderPriority(a.tr) - getSeriesProviderPriority(b.tr);
        if (providerDiff !== 0) return providerDiff;
      }
      const tierDiff = getVodSourceTier(a.tr) - getVodSourceTier(b.tr);
      if (tierDiff !== 0) return tierDiff;
      const aUrl = a.tr.resolvedStreamUrl || a.tr.sourceUrl || '';
      const bUrl = b.tr.resolvedStreamUrl || b.tr.sourceUrl || '';
      const aUnprobedProv =
        !verifiedIdxSet.has(a.idx) &&
        /^\/api\/providers\/(?:vod|series-stream)\//i.test(aUrl);
      const bUnprobedProv =
        !verifiedIdxSet.has(b.idx) &&
        /^\/api\/providers\/(?:vod|series-stream)\//i.test(bUrl);
      if (aUnprobedProv !== bUnprobedProv) return aUnprobedProv ? 1 : -1;
      const aMkv = /\.(?:mkv|avi)(?:$|\?)/i.test(aUrl);
      const bMkv = /\.(?:mkv|avi)(?:$|\?)/i.test(bUrl);
      if (aMkv !== bMkv) return aMkv ? 1 : -1;
      return a.idx - b.idx;
    })
    .map(({ tr }) => tr);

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
  movidyUrl?: string;
  gnulaUrl?: string;
  subtitlesPromise: Promise<SubtitleCandidateRecord[]>;
}): Promise<ExtractedStreamResult> {
  const { primaryStreamUrl, primaryMode, resolvedTrack, validTracks } = opts.resolvedSelection;
  const resolvedLang = normalizeTrackLangCode(String(resolvedTrack?.lang || opts.preferLang));
  const resolvedLabel = resolvedTrack?.label || opts.preferLang;
  const availableLanguages = Array.from(
    new Set(validTracks.map((t) => normalizeTrackLangCode(String(t.lang || ''))).filter(Boolean))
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
    const searchedSubs = await withExtractTimeout(opts.subtitlesPromise, 120, [] as SubtitleCandidateRecord[]);
    rawMergedSubs.push(...searchedSubs);
  } else if (opts.resolvedTmdbId) {
    const searchedSubs = await withExtractTimeout(opts.subtitlesPromise, 100, [] as SubtitleCandidateRecord[]);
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
  const numericTmdbId = opts.resolvedTmdbId
    ? Number(String(opts.resolvedTmdbId).replace(/\D/g, ''))
    : 0;
  return {
    success: true,
    mode: primaryMode,
    streamUrl: primaryStreamUrl,
    title: displayTitle,
    ...(Number.isFinite(numericTmdbId) && numericTmdbId > 0 ? { tmdbId: numericTmdbId } : {}),
    poster: opts.vestDetailMeta?.coverVerticalUrl
      ? `/api/img-proxy?url=${encodeURIComponent(opts.vestDetailMeta.coverVerticalUrl)}`
      : undefined,
    backdrop: opts.vestDetailMeta?.coverHorizontalUrl
      ? `/api/img-proxy?url=${encodeURIComponent(opts.vestDetailMeta.coverHorizontalUrl)}`
      : undefined,
    tracks: validTracks,
    ...(opts.movidyUrl ? { movidyUrl: opts.movidyUrl } : {}),
    ...(opts.gnulaUrl ? { gnulaUrl: opts.gnulaUrl } : {}),
    subtitles: combinedSubtitles.length > 0 ? combinedSubtitles : undefined,
    requestedLang: opts.preferLang,
    resolvedLang,
    resolvedLabel,
    languageFallbackUsed,
    availableLanguages,
    expiresAt: Date.now() + cacheTtlMs,
  };
}
