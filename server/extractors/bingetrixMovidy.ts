import { LruTtlCache } from '../utils/lruCache.ts';
import {
  findVestSeedForMedia,
  isVestMirrorUrl,
} from '../services/vestMirrorService.ts';
import {
  type TrackRecord,
  areTitlesStrictlyEqual,
  generateSpanishTitleHints,
} from './httpHelpers.ts';
import { extractEmbed69SpanishTracks } from './vidhideEmbed69.ts';
import {
  extractGnulaHdTracks,
  findGnulaHdUrlByTitle,
  isGnulaHdUrl,
  normalizeGnulaUrl,
} from './gnulaHdExtractor.ts';
import {
  extractMovidyPageTracks,
  fetchMovidyPageMetadata,
  findMovidyUrlByTitle,
  isMovidyVerUrl,
  normalizeMovidyUrl,
  verifyMovidyMetaMatch,
} from './bingetrixHelpers/movidyScraper.ts';
import { findBestWarmProviderStreams } from '../services/providers/xtreamMultiProviderService.ts';
import { extractSpanishSeriesTracks } from './spanishSeriesExtractor.ts';
import { extractBingetrixEnglishTracks } from './bingetrixHelpers/englishStreamExtractors.ts';
import { searchIndexedCatalog } from '../services/catalogRefreshHelpers/catalogIndexAndScoring.ts';
import {
  lookupVodIdentity,
  rememberVodIdentity,
} from '../services/signalLearningEngine.ts';

export * from './bingetrixHelpers/englishStreamExtractors.ts';
export * from './bingetrixHelpers/movidyScraper.ts';
export * from './bingetrixHelpers/ghostflixVidboltExtractor.ts';

const availableLangsCache = new LruTtlCache<string, ('ES' | 'LAT' | 'VOSE' | 'EN')[]>(
  500,
  15 * 60 * 1000
);

/**
 * 0ms in-memory resolution of known Movidy & GnulaHD canonical URLs from explicit hints,
 * learned VOD identity memory, and the warmed indexed catalog.
 */
export function resolveIndexedVodUrls(opts: {
  mediaType: 'movie' | 'tv';
  tmdbId?: string | number | null;
  titleHints?: string[];
  movidyUrl?: string;
  gnulaUrl?: string;
}): { movidyUrl: string; gnulaUrl: string } {
  const cleanId = String(opts.tmdbId || '').replace(/\D/g, '');
  let movidyUrl = normalizeMovidyUrl(opts.movidyUrl || '');
  if (!isMovidyVerUrl(movidyUrl)) movidyUrl = '';
  let gnulaUrl = normalizeGnulaUrl(opts.gnulaUrl || '');
  if (!isGnulaHdUrl(gnulaUrl)) gnulaUrl = '';

  if ((!movidyUrl || !gnulaUrl) && cleanId) {
    if (!movidyUrl) {
      const memMv = lookupVodIdentity({
        mediaType: opts.mediaType,
        tmdbId: cleanId,
        sourceFamily: 'movidy',
      })?.canonicalUrl;
      if (memMv && isMovidyVerUrl(memMv)) movidyUrl = normalizeMovidyUrl(memMv);
    }
    if (!gnulaUrl) {
      const memGn = lookupVodIdentity({
        mediaType: opts.mediaType,
        tmdbId: cleanId,
        sourceFamily: 'gnula',
      })?.canonicalUrl;
      if (memGn && isGnulaHdUrl(memGn)) gnulaUrl = normalizeGnulaUrl(memGn);
    }
  }

  const hints = (opts.titleHints || []).map((t) => String(t || '').trim()).filter((t) => t.length >= 2);
  if ((!movidyUrl || !gnulaUrl) && hints.length > 0) {
    const queryTerms = Array.from(new Set(hints.slice(0, 3)));
    for (const q of queryTerms) {
      const idxMatches = searchIndexedCatalog(q, { mediaType: opts.mediaType, limit: 8 });
      const bestIdx =
        (cleanId ? idxMatches.find((e) => Number(e.tmdbId || 0) === Number(cleanId)) : null) ||
        idxMatches.find(
          (e) =>
            (!cleanId || !e.tmdbId) &&
            areTitlesStrictlyEqual(e.title, hints)
        );
      if (!bestIdx) continue;
      if (!movidyUrl && bestIdx.movidyUrl && isMovidyVerUrl(bestIdx.movidyUrl)) {
        movidyUrl = normalizeMovidyUrl(bestIdx.movidyUrl);
      }
      if (!gnulaUrl && bestIdx.gnulaUrl && isGnulaHdUrl(bestIdx.gnulaUrl)) {
        gnulaUrl = normalizeGnulaUrl(bestIdx.gnulaUrl);
      }
      if (movidyUrl && gnulaUrl) break;
    }
  }

  return { movidyUrl, gnulaUrl };
}

export async function probeAvailableLanguages(opts: {
  tmdbId: string | number;
  imdbId?: string | null;
  mediaType: 'movie' | 'tv';
  season?: number;
  episode?: number;
  titleHints?: string[];
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
  yearHint?: string;
  directorHint?: string;
  runtimeMinHint?: number;
  force?: boolean;
}): Promise<('ES' | 'LAT' | 'VOSE' | 'EN')[]> {
  const cleanId = String(opts.tmdbId || '').replace(/\D/g, '');
  const season = opts.mediaType === 'tv' ? opts.season || 1 : 0;
  const episode = opts.mediaType === 'tv' ? opts.episode || 1 : 0;
  const cacheKey = `v5|${opts.mediaType}|${cleanId || opts.movidyUrl || opts.gnulaUrl || opts.vestUrl || ''}|${opts.yearHint || ''}|${season}|${episode}`;

  if (!opts.force) {
    const cached = availableLangsCache.get(cacheKey);
    if (cached) return cached;
  }

  const rawHints = (opts.titleHints || []).map((t) => String(t || '').trim()).filter(Boolean);
  const expandedHints: string[] = [];
  for (const h of rawHints) {
    expandedHints.push(h);
    for (const v of generateSpanishTitleHints(h)) {
      expandedHints.push(v);
    }
  }
  const hints = Array.from(new Set(expandedHints));

  const indexedUrls = resolveIndexedVodUrls({
    mediaType: opts.mediaType,
    tmdbId: cleanId || undefined,
    titleHints: hints,
    movidyUrl: opts.movidyUrl,
    gnulaUrl: opts.gnulaUrl,
  });
  const hasExplicitMovidy = Boolean(opts.movidyUrl && isMovidyVerUrl(normalizeMovidyUrl(opts.movidyUrl)));
  const hasExplicitGnula = Boolean(opts.gnulaUrl && isGnulaHdUrl(normalizeGnulaUrl(opts.gnulaUrl)));

  const foundSet = new Set<'ES' | 'LAT' | 'VOSE' | 'EN'>();
  const recordTracks = (tracks: TrackRecord[]) => {
    for (const t of tracks) {
      const code = String(t.lang || '').toUpperCase();
      if (code === 'ES' || code === 'LAT' || code === 'VOSE' || code === 'EN') {
        foundSet.add(code);
      }
    }
  };

  // Pre-seed Vest mirror evidence synchronously (0ms)
  const vestMatch =
    (opts.vestUrl && isVestMirrorUrl(opts.vestUrl)) ||
    Boolean(
      findVestSeedForMedia({
        tmdbId: cleanId || undefined,
        mediaType: opts.mediaType,
        yearHint: opts.yearHint,
        titleHints: hints,
        season: season || undefined,
        episode: episode || undefined,
      })
    );
  if (vestMatch) {
    foundSet.add('ES');
    foundSet.add('VOSE');
  }

  // 1. Movidy (Top Priority) — skips slow search when already indexed/learned
  const movidyPromise = (async (): Promise<TrackRecord[]> => {
    let mvUrl = indexedUrls.movidyUrl;
    if (mvUrl && hasExplicitMovidy && (cleanId || opts.yearHint || opts.directorHint || opts.runtimeMinHint)) {
      const explicitMeta = await fetchMovidyPageMetadata(mvUrl);
      if (
        !explicitMeta ||
        !verifyMovidyMetaMatch(explicitMeta, {
          titleHints: cleanId ? hints : [],
          expectedYear: opts.yearHint,
          expectedDirector: opts.directorHint,
          expectedRuntimeMin: opts.runtimeMinHint,
          expectedMediaType: opts.mediaType,
        }).ok
      ) {
        mvUrl = '';
      }
    }
    if (!mvUrl && hints.length > 0) {
      mvUrl =
        (await findMovidyUrlByTitle(hints[0], opts.yearHint, {
          expectedDirector: opts.directorHint,
          expectedRuntimeMin: opts.runtimeMinHint,
          titleHints: hints,
          expectedMediaType: opts.mediaType,
        })) || '';
    }
    if (!mvUrl) return [];
    const mvTracks = await extractMovidyPageTracks(mvUrl, {
      expectedYear: opts.yearHint,
      requireMovieOnly: opts.mediaType === 'movie',
      expectedTitleHints: cleanId ? hints : undefined,
      expectedDirector: opts.mediaType === 'movie' ? opts.directorHint : undefined,
      expectedRuntimeMin: opts.mediaType === 'movie' ? opts.runtimeMinHint : undefined,
      season: opts.mediaType === 'tv' ? season : undefined,
      episode: opts.mediaType === 'tv' ? episode : undefined,
    });
    if (mvTracks.length > 0 && cleanId) {
      rememberVodIdentity({
        mediaType: opts.mediaType,
        tmdbId: cleanId,
        sourceFamily: 'movidy',
        canonicalUrl: mvUrl,
        verifiedLangs: mvTracks.map((t) => String(t.lang || '')).filter(Boolean),
      });
    }
    return mvTracks;
  })();

  // 2. GnulaHD (Second Priority) — skips slow search when already indexed/learned
  const gnulaPromise = (async (): Promise<TrackRecord[]> => {
    let gnUrl = indexedUrls.gnulaUrl;
    if (!gnUrl && !hasExplicitGnula && hints.length > 0) {
      gnUrl =
        (await findGnulaHdUrlByTitle(hints, opts.yearHint, {
          expectedDirector: opts.directorHint,
          expectedRuntimeMin: opts.runtimeMinHint,
          titleHints: hints,
          expectedMediaType: opts.mediaType,
        })) || '';
    }
    if (!gnUrl) return [];
    const gnTracks = await extractGnulaHdTracks(gnUrl, {
      expectedYear: opts.yearHint,
      expectedTitleHints: cleanId ? hints : undefined,
      expectedDirector: opts.directorHint,
      expectedRuntimeMin: opts.runtimeMinHint,
      mediaType: opts.mediaType,
      season: season || undefined,
      episode: episode || undefined,
      skipUnpack: true,
    });
    if (gnTracks.length > 0 && cleanId) {
      rememberVodIdentity({
        mediaType: opts.mediaType,
        tmdbId: cleanId,
        sourceFamily: 'gnula',
        canonicalUrl: gnUrl,
        verifiedLangs: gnTracks.map((t) => String(t.lang || '')).filter(Boolean),
      });
    }
    return gnTracks;
  })();

  // 3. Connected Xtream multi-server tracks (ES / LAT / VOSE / EN)
  const providerPromise =
    hints.length > 0
      ? findBestWarmProviderStreams({
          titleHints: hints,
          year: opts.yearHint,
          mediaType: opts.mediaType,
          season: opts.mediaType === 'tv' ? season : undefined,
          episode: opts.mediaType === 'tv' ? episode : undefined,
          preferLang: 'ES',
          limit: 12,
        }).catch(() => [] as TrackRecord[])
      : Promise.resolve([] as TrackRecord[]);

  // 4. Other Spanish sources (Embed69 / SeriesKao / AnimeAV1)
  const embedPromise =
    cleanId || hints.length > 0
      ? extractEmbed69SpanishTracks({
          tmdbId: cleanId || undefined,
          imdbId: opts.imdbId,
          mediaType: opts.mediaType,
          season: season || undefined,
          episode: episode || undefined,
          titleHints: hints,
          yearHint: opts.yearHint,
          directorHint: opts.directorHint,
          runtimeMinHint: opts.runtimeMinHint,
          force: opts.force,
          skipGnula: true,
        })
      : Promise.resolve([] as TrackRecord[]);

  // 5. SeriesMetro (TV Series ES / LAT / VOSE)
  const seriesMetroPromise =
    opts.mediaType === 'tv' && hints.length > 0
      ? extractSpanishSeriesTracks({
          tmdbId: cleanId || undefined,
          mediaType: 'tv',
          season,
          episode,
          titleHints: hints,
        }).catch(() => [] as TrackRecord[])
      : Promise.resolve([] as TrackRecord[]);

  // 6. BingeTrix (English)
  const bingetrixPromise = cleanId
    ? extractBingetrixEnglishTracks({
        tmdbId: cleanId,
        mediaType: opts.mediaType,
        season: opts.mediaType === 'tv' ? season : undefined,
        episode: opts.mediaType === 'tv' ? episode : undefined,
      }).catch(() => [] as TrackRecord[])
    : Promise.resolve([] as TrackRecord[]);

  const withProbeTimeout = async <T>(p: Promise<T>, ms: number, fallback: T): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        p.catch(() => fallback),
        new Promise<T>((resolve) => {
          timer = setTimeout(() => resolve(fallback), ms);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  // Allow Movidy (~2.8s cold search) enough room when needed while resolving early as soon as
  // all core languages are confirmed so fast titles return in a few hundred ms.
  const probeBudgetMs = opts.force ? 4400 : 3400;
  const jobs = [
    withProbeTimeout(movidyPromise, probeBudgetMs, [] as TrackRecord[]),
    withProbeTimeout(gnulaPromise, probeBudgetMs, [] as TrackRecord[]),
    withProbeTimeout(providerPromise, 900, [] as TrackRecord[]),
    withProbeTimeout(embedPromise, probeBudgetMs, [] as TrackRecord[]),
    withProbeTimeout(seriesMetroPromise, probeBudgetMs, [] as TrackRecord[]),
    withProbeTimeout(bingetrixPromise, Math.min(probeBudgetMs, 2600), [] as TrackRecord[]),
  ];

  await new Promise<void>((resolve) => {
    let remaining = jobs.length;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const safetyTimer = setTimeout(finish, probeBudgetMs + 150);

    for (const job of jobs) {
      job
        .then((tracks) => {
          recordTracks(tracks);
        })
        .catch(() => {})
        .finally(() => {
          remaining -= 1;
          const hasAllCore =
            foundSet.has('ES') &&
            foundSet.has('LAT') &&
            foundSet.has('VOSE') &&
            foundSet.has('EN');
          if (remaining === 0 || hasAllCore) {
            clearTimeout(safetyTimer);
            finish();
          }
        });
    }
  });

  const ordered = (['ES', 'LAT', 'VOSE', 'EN'] as const).filter((code) =>
    foundSet.has(code)
  );

  // Only cache positive multi-language results or confirmed probes (never poison cache with lone EN timeout fallback)
  if (ordered.length > 0 && !(ordered.length === 1 && ordered[0] === 'EN')) {
    availableLangsCache.set(cacheKey, ordered);
  }

  return ordered;
}
