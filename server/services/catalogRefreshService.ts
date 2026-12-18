import { ENV } from '../config/env.ts';
import { emitStructuredLog, logger } from '../utils/logger.ts';
import { observability } from './observabilityService.ts';
import { areTitlesStrictlyEqual, generateSpanishTitleHints } from '../extractors/httpHelpers.ts';
import { resetGnulaCaches, scrapeGnulaCatalog } from '../extractors/gnulaHdExtractor.ts';
import { fetchMovidyPageMetadata, findMovidyUrlByTitle } from '../extractors/bingetrixMovidy.ts';
import { resetMovidyCaches } from '../extractors/bingetrixHelpers/movidyScraper.ts';
import { resetSeriesMetroCaches } from '../extractors/spanishSeriesExtractor.ts';
import { resetMovidyCatalogCache } from './movidyCatalogService.ts';
import { invalidateRedisCatalogDomain } from './redisCatalogCache.ts';
import {
  type IndexedCatalogEntry,
  type RefreshCycleSummary,
  type SourceRefreshMetric,
  buildEntryKey,
  correctCommonSearchTypos,
  indexedCatalogCache,
  mapTmdbRawToIndexed,
  normalizeCompactCatalogQuery,
  onDemandQueryCache,
  persistCatalogIndexSnapshot,
  persistCatalogIndexToPostgres,
  scoreTitleRelevance,
  searchIndexedCatalog,
  sourceMetrics,
  upsertIndexedEntry,
} from './catalogRefreshHelpers/catalogIndexAndScoring.ts';
import {
  crawlGnulaDeepWave,
  crawlMovidyDeepWave,
  crawlSeriesKaoDeepWave,
  fetchTmdbSpanishAltTitles,
  refreshBingetrixAndTmdb,
  refreshGnulaAndSeriesKao,
  refreshMovidySource,
  refreshSeriesMetroSource,
  refreshVestMirrors,
} from './catalogRefreshHelpers/catalogSourceScrapers.ts';

export * from './catalogRefreshHelpers/catalogIndexAndScoring.ts';
export { fetchTmdbSpanishAltTitles };

const DEFAULT_REFRESH_INTERVAL_MS = 15 * 60 * 1000;

interface SourceBackoffState {
  until: number;
  consecutiveFails: number;
  backoffMs: number;
  lastError?: string;
}

const sourceBackoffMap = new Map<string, SourceBackoffState>();
let schedulerTimer: NodeJS.Timeout | null = null;
let initialWarmupTimer: NodeJS.Timeout | null = null;
let deepCrawlTimer: NodeJS.Timeout | null = null;
let deepCrawlWaveCursor = 0;
let deepCrawlInFlight: Promise<{ wave: number; added: number; totalIndexed: number }> | null = null;
let refreshInFlight: Promise<RefreshCycleSummary> | null = null;
let lastCycleSummary: RefreshCycleSummary | null = null;

/**
 * Live On-Demand Fallback Scraper when a query misses or underperforms in cache.
 * Searches MOVIDY FIRST (including Spanish hints), then TMDB es-ES & en-US + Gnula,
 * enriches TMDB matches with TMDB Spanish alt-titles -> Movidy, caches discoveries,
 * and returns Movidy-prioritized relevance-sorted matches.
 */
export async function liveOnDemandFallbackSearch(
  rawQuery: string,
  wantMediaType: 'movie' | 'tv' | 'all' = 'all'
): Promise<IndexedCatalogEntry[]> {
  const cleanQ = String(rawQuery || '').trim();
  if (cleanQ.length < 2) return [];

  const qCacheKey = `${wantMediaType}:${normalizeCompactCatalogQuery(cleanQ)}`;
  const cached = onDemandQueryCache.get(qCacheKey);
  if (cached) return cached;

  const apiKey = ENV.tmdbApiKey;
  const correctedQ = correctCommonSearchTypos(cleanQ);
  const tmdbSearchQ = correctedQ && correctedQ.toLowerCase() !== cleanQ.toLowerCase() ? correctedQ : cleanQ;
  const discovered: IndexedCatalogEntry[] = [];
  let directMovidyEntry: IndexedCatalogEntry | null = null;

  try {
    const hintsToTry = Array.from(
      new Set([
        ...generateSpanishTitleHints(cleanQ),
        ...generateSpanishTitleHints(tmdbSearchQ),
        tmdbSearchQ,
        cleanQ,
      ])
    ).filter((h) => h && h.length >= 2);
    const expectedMediaType = wantMediaType === 'all' ? undefined : wantMediaType;

    const movidyDirectTask = (async () => {
      try {
        const movidyUrl = await findMovidyUrlByTitle(hintsToTry[0] || cleanQ, undefined, {
          titleHints: hintsToTry,
          expectedMediaType,
        }).catch(() => null);
        if (!movidyUrl) return null;
        const mvMeta = await fetchMovidyPageMetadata(movidyUrl).catch(() => null);
        if (!mvMeta || !mvMeta.cleanTitle?.trim()) return null;
        return {
          id: `movidy-ondemand-${normalizeCompactCatalogQuery(mvMeta.cleanTitle)}`,
          mediaType: (mvMeta.isTvShow ? 'tv' : 'movie') as 'movie' | 'tv',
          title: mvMeta.cleanTitle,
          originalTitle: mvMeta.cleanTitle,
          year: mvMeta.year || 'HD',
          rating: '',
          overview: mvMeta.overview || 'Disponible en Movidy.',
          poster: '',
          backdrop: '',
          movidyUrl,
          languages: ['Castellano', 'Latino', 'VOSE', 'EN'],
          sources: ['movidy'] as Array<'movidy'>,
          popularity: 100,
          indexedAt: Date.now(),
        };
      } catch {
        return null;
      }
    })();

    const tmdbUrls: Array<{ url: string; lang: 'en-US' | 'es-ES'; forcedType?: 'movie' | 'tv' }> = [
      {
        url: `https://api.themoviedb.org/3/search/multi?api_key=${apiKey}&language=es-ES&query=${encodeURIComponent(tmdbSearchQ)}&page=1&include_adult=false`,
        lang: 'es-ES',
      },
      {
        url: `https://api.themoviedb.org/3/search/multi?api_key=${apiKey}&language=en-US&query=${encodeURIComponent(tmdbSearchQ)}&page=1&include_adult=false`,
        lang: 'en-US',
      },
    ];
    if (wantMediaType === 'movie') {
      tmdbUrls.unshift({
        url: `https://api.themoviedb.org/3/search/movie?api_key=${apiKey}&language=es-ES&query=${encodeURIComponent(tmdbSearchQ)}&page=1&include_adult=false`,
        lang: 'es-ES',
        forcedType: 'movie',
      });
    } else if (wantMediaType === 'tv') {
      tmdbUrls.unshift({
        url: `https://api.themoviedb.org/3/search/tv?api_key=${apiKey}&language=es-ES&query=${encodeURIComponent(tmdbSearchQ)}&page=1&include_adult=false`,
        lang: 'es-ES',
        forcedType: 'tv',
      });
    }

    type TmdbRawRow = Parameters<typeof mapTmdbRawToIndexed>[0] & { media_type?: unknown };
    type GnulaLiveItems = Awaited<ReturnType<typeof scrapeGnulaCatalog>>['items'];

    const [movidyDirectResult, tmdbPayloads, gnulaLive] = await Promise.all([
      Promise.race([
        movidyDirectTask,
        new Promise<null>((r) => setTimeout(() => r(null), 2800)),
      ]),
      Promise.all(
        tmdbUrls.map(async (reqCfg) => {
          try {
            const r = await fetch(reqCfg.url, { signal: AbortSignal.timeout(3500) });
            if (!r.ok) return { rows: [] as TmdbRawRow[], reqCfg };
            const json = (await r.json()) as { results?: TmdbRawRow[] };
            return { rows: Array.isArray(json?.results) ? json.results : [], reqCfg };
          } catch {
            return { rows: [] as TmdbRawRow[], reqCfg };
          }
        })
      ),
      Promise.race([
        scrapeGnulaCatalog({ query: tmdbSearchQ, mediaType: wantMediaType }).catch(() => ({
          items: [] as GnulaLiveItems,
          hasMore: false,
        })),
        new Promise<{ items: GnulaLiveItems; hasMore: boolean }>((r) =>
          setTimeout(() => r({ items: [], hasMore: false }), 2800)
        ),
      ]),
    ]);
    if (movidyDirectResult) {
      directMovidyEntry = movidyDirectResult;
      discovered.push(directMovidyEntry);
    }

    for (const { rows, reqCfg } of tmdbPayloads) {
      for (const row of rows) {
        const mType: 'movie' | 'tv' | null =
          reqCfg.forcedType ||
          (row.media_type === 'tv' ? 'tv' : row.media_type === 'movie' ? 'movie' : null);
        if (!mType) continue;
        if (wantMediaType !== 'all' && mType !== wantMediaType) continue;
        const entry = mapTmdbRawToIndexed(
          row,
          mType,
          ['bingetrix', 'tmdb'],
          ['Castellano', 'Latino', 'VOSE', 'EN']
        );
        if (entry) {
          upsertIndexedEntry(entry);
          discovered.push(entry);
        }
      }
    }

    const topTmdbCandidates = discovered
      .filter((d) => Boolean(d.tmdbId) && !d.movidyUrl)
      .sort(
        (a, b) =>
          scoreTitleRelevance(b.title, b.originalTitle, tmdbSearchQ, {
            altTitle: b.altTitle,
            popularity: b.popularity,
            voteCount: b.voteCount,
          }) -
          scoreTitleRelevance(a.title, a.originalTitle, tmdbSearchQ, {
            altTitle: a.altTitle,
            popularity: a.popularity,
            voteCount: a.voteCount,
          })
      )
      .slice(0, 2);

    if (topTmdbCandidates.length > 0) {
      await Promise.all(
        topTmdbCandidates.map(async (cand) => {
          if (!cand.tmdbId) return;
          const esMeta = await fetchTmdbSpanishAltTitles(cand.tmdbId, cand.mediaType);
          const allCandHints = Array.from(
            new Set([cand.title, cand.originalTitle, ...esMeta.titles].filter(Boolean))
          );

          const yearsCompatible =
            !directMovidyEntry ||
            !/^\d{4}$/.test(directMovidyEntry.year) ||
            !/^\d{4}$/.test(cand.year) ||
            Math.abs(Number(directMovidyEntry.year) - Number(cand.year)) <= 1;
          if (
            directMovidyEntry &&
            yearsCompatible &&
            directMovidyEntry.mediaType === cand.mediaType &&
            areTitlesStrictlyEqual(directMovidyEntry.title, allCandHints)
          ) {
            cand.movidyUrl = directMovidyEntry.movidyUrl;
            cand.altTitle =
              directMovidyEntry.title !== cand.title ? directMovidyEntry.title : cand.altTitle;
            if (!cand.sources.includes('movidy')) cand.sources.unshift('movidy');
            cand.languages = ['Castellano', 'Latino', 'VOSE', 'EN'];
            upsertIndexedEntry(cand);
            return;
          }

          if (esMeta.titles.length > 0) {
            const matchedMovidyUrl = await findMovidyUrlByTitle(
              esMeta.titles[0],
              esMeta.year || (cand.year !== 'HD' ? cand.year : undefined),
              {
                titleHints: allCandHints,
                expectedMediaType: cand.mediaType,
              }
            ).catch(() => null);

            if (matchedMovidyUrl) {
              cand.movidyUrl = matchedMovidyUrl;
              cand.altTitle =
                esMeta.esTitle && esMeta.esTitle !== cand.title ? esMeta.esTitle : cand.altTitle;
              if (!cand.sources.includes('movidy')) cand.sources.unshift('movidy');
              cand.languages = ['Castellano', 'Latino', 'VOSE', 'EN'];
              upsertIndexedEntry(cand);
            }
          }
        })
      );
    }

    if (directMovidyEntry) {
      const directEntry = directMovidyEntry;
      const mvYr = /^\d{4}$/.test(directEntry.year) ? Number(directEntry.year) : 0;
      const matchedTmdb = discovered
        .filter((d) => {
          if (!d.tmdbId) return false;
          if (d.movidyUrl === directEntry.movidyUrl) return true;
          if (d.mediaType !== directEntry.mediaType) return false;
          if (
            !areTitlesStrictlyEqual(
              directEntry.title,
              [d.title, d.originalTitle, d.altTitle || ''].filter(Boolean)
            )
          ) {
            return false;
          }
          const dYr = /^\d{4}$/.test(d.year) ? Number(d.year) : 0;
          return !mvYr || !dYr || Math.abs(mvYr - dYr) <= 1;
        })
        .sort((a, b) => (b.voteCount || b.popularity || 0) - (a.voteCount || a.popularity || 0))[0];

      if (matchedTmdb) {
        matchedTmdb.movidyUrl = matchedTmdb.movidyUrl || directEntry.movidyUrl;
        if (!matchedTmdb.sources.includes('movidy')) matchedTmdb.sources.unshift('movidy');
        matchedTmdb.languages = ['Castellano', 'Latino', 'VOSE', 'EN'];
        upsertIndexedEntry(matchedTmdb);
        const mvIdx = discovered.indexOf(directEntry);
        if (mvIdx !== -1) discovered.splice(mvIdx, 1);
      }
    }

    for (const gItem of gnulaLive.items) {
      const matchingTmdb = discovered.find(
        (d) =>
          d.mediaType === gItem.mediaType &&
          areTitlesStrictlyEqual(gItem.title, [d.title, d.originalTitle, d.altTitle || ''].filter(Boolean)) &&
          (!/^\d{4}$/.test(gItem.year) || !/^\d{4}$/.test(d.year) || gItem.year === d.year)
      );
      if (matchingTmdb) {
        matchingTmdb.gnulaUrl = matchingTmdb.gnulaUrl || gItem.gnulaUrl;
        if (!matchingTmdb.sources.includes('gnula')) matchingTmdb.sources.push('gnula');
        upsertIndexedEntry(matchingTmdb);
      } else {
        const gEntry: IndexedCatalogEntry = {
          id: gItem.id,
          mediaType: gItem.mediaType,
          title: gItem.title,
          originalTitle: gItem.originalTitle,
          year: gItem.year || 'HD',
          rating: gItem.rating || '',
          overview: gItem.overview,
          poster: gItem.poster,
          backdrop: gItem.backdrop || gItem.poster,
          gnulaUrl: gItem.gnulaUrl,
          languages: gItem.languages,
          sources: ['gnula'],
          popularity: 21,
          indexedAt: Date.now(),
        };
        upsertIndexedEntry(gEntry);
        discovered.push(gEntry);
      }
    }

    const fromIndex = searchIndexedCatalog(cleanQ, { mediaType: wantMediaType, limit: 24 });
    const mergedMap = new Map<string, IndexedCatalogEntry>();
    for (const item of [...discovered, ...fromIndex]) {
      const k = buildEntryKey(item);
      const existing = mergedMap.get(k);
      if (!existing) {
        mergedMap.set(k, indexedCatalogCache.get(k) || item);
      } else {
        mergedMap.set(k, {
          ...existing,
          gnulaUrl: existing.gnulaUrl || item.gnulaUrl,
          movidyUrl: existing.movidyUrl || item.movidyUrl,
          altTitle:
            existing.altTitle || (item.title !== existing.title ? item.title : undefined),
          languages: existing.movidyUrl || item.movidyUrl
            ? ['Castellano', 'Latino', 'VOSE', 'EN']
            : existing.languages,
          sources: Array.from(new Set([...existing.sources, ...item.sources])),
        });
      }
    }

    const scored = Array.from(mergedMap.values())
      .map((entry) => ({
        entry,
        score: scoreTitleRelevance(entry.title, entry.originalTitle, tmdbSearchQ, {
          altTitle: entry.altTitle,
          popularity: entry.popularity,
          voteCount: entry.voteCount,
        }),
      }))
      .filter((x) => x.score >= 70)
      .sort((a, b) => {
        const scoreDiff = b.score - a.score;
        if (Math.abs(scoreDiff) <= 35) {
          const aMov = a.entry.movidyUrl ? 1 : 0;
          const bMov = b.entry.movidyUrl ? 1 : 0;
          if (aMov !== bMov) return bMov - aMov;
        }
        return scoreDiff;
      })
      .map((x) => x.entry);

    if (scored.length === 0 && ENV.tmdbApiKey) {
      const retryHits: IndexedCatalogEntry[] = [];
      try {
        const ep =
          wantMediaType === 'movie'
            ? 'search/movie'
            : wantMediaType === 'tv'
              ? 'search/tv'
              : 'search/multi';
        for (const tmdbLang of ['es-ES', 'en-US']) {
          if (retryHits.length >= 6) break;
          const r = await fetch(
            `https://api.themoviedb.org/3/${ep}?api_key=${ENV.tmdbApiKey}&language=${tmdbLang}&query=${encodeURIComponent(cleanQ)}&page=1&include_adult=false`,
            { signal: AbortSignal.timeout(3500) }
          );
          if (!r.ok) continue;
          const json = (await r.json()) as { results?: Array<Record<string, unknown>> };
          for (const row of (json.results || []).slice(0, 8)) {
            const mType: 'movie' | 'tv' | null =
              wantMediaType === 'movie'
                ? 'movie'
                : wantMediaType === 'tv'
                  ? 'tv'
                  : row.media_type === 'tv'
                    ? 'tv'
                    : row.media_type === 'movie'
                      ? 'movie'
                      : null;
            if (!mType) continue;
            const entry = mapTmdbRawToIndexed(
              row,
              mType,
              ['bingetrix', 'tmdb'],
              ['Castellano', 'Latino', 'VOSE', 'EN']
            );
            if (entry) {
              upsertIndexedEntry(entry);
              retryHits.push(entry);
            }
          }
        }
      } catch {
        // ignore fallback fetch error
      }
      if (retryHits.length > 0) {
        const deduped = Array.from(
          new Map(retryHits.map((e) => [buildEntryKey(e), e])).values()
        );
        onDemandQueryCache.set(qCacheKey, deduped);
        return deduped;
      }
    }
    if (scored.length > 0) {
      onDemandQueryCache.set(qCacheKey, scored);
    }
    return scored;
  } catch (err) {
    logger.warn(
      { component: 'catalog', query: cleanQ, err: err instanceof Error ? err.message : String(err) },
      'catalog_ondemand_search_error'
    );
    return searchIndexedCatalog(cleanQ, { mediaType: wantMediaType, limit: 20 });
  }
}

const SOURCE_REFRESH_TIMEOUT_MS = 45_000;

async function withSourceTimeout<T>(
  fn: () => Promise<T>,
  timeoutMs: number,
  onTimeout: () => T
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      fn(),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(onTimeout()), timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export function resetAllCatalogSourceCaches(): void {
  sourceBackoffMap.clear();
  onDemandQueryCache.clear();
  resetMovidyCaches();
  resetMovidyCatalogCache();
  resetGnulaCaches();
  resetSeriesMetroCaches();
}

export async function runRefreshCycle(forceAllSources = false): Promise<RefreshCycleSummary> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const startedAt = Date.now();

    // Clear stale scraper/query/backoff caches on forced resync without wiping warm indexed entries
    if (forceAllSources) {
      resetAllCatalogSourceCaches();
    }

    const cachedOrFallback = (
      source: 'vest' | 'bingetrix' | 'movidy' | 'gnula' | 'serieskao' | 'seriesmetro',
      errorOverride?: string
    ): SourceRefreshMetric => {
      const prev = sourceMetrics.get(source);
      const prevCount = prev?.itemsIndexed ?? 0;
      return {
        source,
        lastRunAt: prev?.lastRunAt ?? Date.now(),
        itemsIndexed: prevCount,
        ok: prevCount > 0 && !errorOverride,
        error: errorOverride || prev?.error || 'source_in_backoff',
      };
    };

    const runWithSourceBackoff = async (
      sourceKey: 'vest' | 'bingetrix' | 'movidy' | 'seriesmetro',
      fn: () => Promise<SourceRefreshMetric>
    ): Promise<{ metric: SourceRefreshMetric; durationMs: number; skippedBackoff: boolean }> => {
      const now = Date.now();
      const backoff = sourceBackoffMap.get(sourceKey);
      if (!forceAllSources && backoff && backoff.until > now) {
        return {
          metric: cachedOrFallback(sourceKey),
          durationMs: 0,
          skippedBackoff: true,
        };
      }
      const s0 = Date.now();
      const metric = await withSourceTimeout(
        fn,
        SOURCE_REFRESH_TIMEOUT_MS,
        () => cachedOrFallback(sourceKey, 'source_refresh_timeout')
      ).catch((err: unknown) =>
        cachedOrFallback(
          sourceKey,
          err instanceof Error && err.message ? err.message : 'source_refresh_failed'
        )
      );
      const elapsed = Date.now() - s0;
      if (metric.ok) {
        if (backoff) {
          sourceBackoffMap.delete(sourceKey);
          emitStructuredLog({
            level: 'info',
            component: 'catalog',
            durationMs: elapsed,
            message: 'catalog_source_backoff_released',
            context: { source: sourceKey, itemsIndexed: metric.itemsIndexed },
          });
        }
      } else {
        const nextFails = (backoff?.consecutiveFails || 0) + 1;
        const backoffMs =
          nextFails >= 2
            ? Math.min(60 * 60_000, 5 * 60_000 * Math.pow(2, Math.min(4, nextFails - 2)))
            : 0;
        sourceBackoffMap.set(sourceKey, {
          until: backoffMs > 0 ? Date.now() + backoffMs : 0,
          consecutiveFails: nextFails,
          backoffMs,
          lastError: metric.error,
        });
        if (backoffMs > 0) {
          emitStructuredLog({
            level: 'warn',
            component: 'catalog',
            durationMs: elapsed,
            message: 'catalog_source_backoff_activated',
            context: {
              source: sourceKey,
              consecutiveFails: nextFails,
              backoffMs,
              reason: metric.error || 'source_refresh_failed',
            },
          });
        }
      }
      return { metric, durationMs: elapsed, skippedBackoff: false };
    };

    const [vestSettled, bingetrixSettled, movidySettled, seriesMetroSettled, gnulaSeriesSettled] =
      await Promise.allSettled([
        runWithSourceBackoff('vest', refreshVestMirrors),
        runWithSourceBackoff('bingetrix', refreshBingetrixAndTmdb),
        runWithSourceBackoff('movidy', refreshMovidySource),
        runWithSourceBackoff('seriesmetro', refreshSeriesMetroSource),
        (async () => {
          const g0 = Date.now();
          const backoffG = sourceBackoffMap.get('gnula');
          if (!forceAllSources && backoffG && backoffG.until > Date.now()) {
            return {
              metrics: [cachedOrFallback('gnula'), cachedOrFallback('serieskao')],
              durationMs: 0,
              skippedBackoff: true,
            };
          }
          const metrics = await withSourceTimeout(
            () => refreshGnulaAndSeriesKao(forceAllSources),
            SOURCE_REFRESH_TIMEOUT_MS,
            () => [
              cachedOrFallback('gnula', 'source_refresh_timeout'),
              cachedOrFallback('serieskao', 'source_refresh_timeout'),
            ]
          ).catch(() => [
            cachedOrFallback('gnula', 'gnula_refresh_failed'),
            cachedOrFallback('serieskao', 'serieskao_refresh_failed'),
          ]);
          const elapsed = Date.now() - g0;
          for (const m of metrics) {
            const prevB = sourceBackoffMap.get(m.source);
            if (m.ok) {
              if (prevB) {
                sourceBackoffMap.delete(m.source);
                emitStructuredLog({
                  level: 'info',
                  component: 'catalog',
                  durationMs: elapsed,
                  message: 'catalog_source_backoff_released',
                  context: { source: m.source, itemsIndexed: m.itemsIndexed },
                });
              }
            } else {
              const nextFails = (prevB?.consecutiveFails || 0) + 1;
              const backoffMs =
                nextFails >= 2
                  ? Math.min(60 * 60_000, 5 * 60_000 * Math.pow(2, Math.min(4, nextFails - 2)))
                  : 0;
              sourceBackoffMap.set(m.source, {
                until: backoffMs > 0 ? Date.now() + backoffMs : 0,
                consecutiveFails: nextFails,
                backoffMs,
                lastError: m.error,
              });
              if (backoffMs > 0) {
                emitStructuredLog({
                  level: 'warn',
                  component: 'catalog',
                  durationMs: elapsed,
                  message: 'catalog_source_backoff_activated',
                  context: {
                    source: m.source,
                    consecutiveFails: nextFails,
                    backoffMs,
                    reason: m.error || 'source_refresh_failed',
                  },
                });
              }
            }
          }
          return { metrics, durationMs: elapsed, skippedBackoff: false };
        })(),
      ]);

    const vestRes =
      vestSettled.status === 'fulfilled'
        ? vestSettled.value
        : { metric: cachedOrFallback('vest', 'vest_refresh_failed'), durationMs: 0, skippedBackoff: false };
    const bingetrixRes =
      bingetrixSettled.status === 'fulfilled'
        ? bingetrixSettled.value
        : { metric: cachedOrFallback('bingetrix', 'bingetrix_refresh_failed'), durationMs: 0, skippedBackoff: false };
    const movidyRes =
      movidySettled.status === 'fulfilled'
        ? movidySettled.value
        : { metric: cachedOrFallback('movidy', 'movidy_refresh_failed'), durationMs: 0, skippedBackoff: false };
    const seriesMetroRes =
      seriesMetroSettled.status === 'fulfilled'
        ? seriesMetroSettled.value
        : { metric: cachedOrFallback('seriesmetro', 'seriesmetro_refresh_failed'), durationMs: 0, skippedBackoff: false };
    const gnulaSeriesRes =
      gnulaSeriesSettled.status === 'fulfilled'
        ? gnulaSeriesSettled.value
        : {
            metrics: [
              cachedOrFallback('gnula', 'gnula_refresh_failed'),
              cachedOrFallback('serieskao', 'serieskao_refresh_failed'),
            ],
            durationMs: 0,
            skippedBackoff: false,
          };

    const vestMetric = vestRes.metric;
    const bingetrixMetric = bingetrixRes.metric;
    const movidyMetric = movidyRes.metric;
    const seriesMetroMetric = seriesMetroRes.metric;
    const [gnulaMetric, seriesKaoMetric] = gnulaSeriesRes.metrics;

    const finishedAt = Date.now();
    const durationMs = finishedAt - startedAt;
    const sources = [
      vestMetric,
      bingetrixMetric,
      movidyMetric,
      seriesMetroMetric,
      gnulaMetric,
      seriesKaoMetric,
    ];
    const summary: RefreshCycleSummary = {
      startedAt,
      finishedAt,
      durationMs,
      totalIndexed: indexedCatalogCache.size,
      sources,
    };
    lastCycleSummary = summary;
    if (summary.totalIndexed > 0) {
      const persistTasks = Promise.allSettled([
        persistCatalogIndexSnapshot(),
        persistCatalogIndexToPostgres(),
        invalidateRedisCatalogDomain('movies'),
        invalidateRedisCatalogDomain('series'),
        invalidateRedisCatalogDomain('search'),
      ]);
      if (forceAllSources) {
        await withSourceTimeout(() => persistTasks.then(() => undefined), 5_000, () => undefined);
      } else {
        void persistTasks;
      }
    }
    observability.recordLatency('catalog', durationMs, {
      slowThresholdMs: 6_000,
      message: `Ciclo lento de catálogo (${durationMs} ms · ${summary.totalIndexed} ítems)`,
      context: { totalIndexed: summary.totalIndexed },
    });
    const failedSources = sources
      .filter((s) => !s.ok)
      .map((s) => `${s.source}:${s.error || 'failed'}`);
    const sourceDurationsMs = {
      vest: vestRes.durationMs,
      bingetrix: bingetrixRes.durationMs,
      movidy: movidyRes.durationMs,
      seriesmetro: seriesMetroRes.durationMs,
      gnula_serieskao: gnulaSeriesRes.durationMs,
    };
    if (failedSources.length > 0) {
      emitStructuredLog({
        level: 'warn',
        component: 'catalog',
        durationMs,
        message: 'catalog_refresh_partial_source_failures',
        context: {
          failedSources,
          sourceDurationsMs,
          totalIndexed: summary.totalIndexed,
        },
      });
    } else {
      emitStructuredLog({
        level: 'info',
        component: 'catalog',
        durationMs,
        message: 'catalog_refresh_cycle_complete',
        context: {
          totalIndexed: summary.totalIndexed,
          sourceDurationsMs,
          sources: sources.map((s) => `${s.source}:${s.itemsIndexed}`),
        },
      });
    }
    return summary;
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

export async function runDeepCatalogCrawlStep(): Promise<{
  wave: number;
  added: number;
  totalIndexed: number;
}> {
  if (deepCrawlInFlight) return deepCrawlInFlight;
  const wave = deepCrawlWaveCursor;
  deepCrawlInFlight = (async () => {
    const started = Date.now();
    const [mvAdded, gnAdded, skAdded] = await Promise.all([
      crawlMovidyDeepWave(wave).catch(() => 0),
      crawlGnulaDeepWave(wave).catch(() => 0),
      crawlSeriesKaoDeepWave(wave).catch(() => 0),
    ]);
    deepCrawlWaveCursor = (wave + 1) % 13;
    const added = mvAdded + gnAdded + skAdded;
    if (added > 0) {
      await Promise.allSettled([
        persistCatalogIndexSnapshot(),
        persistCatalogIndexToPostgres(),
        invalidateRedisCatalogDomain('movies'),
        invalidateRedisCatalogDomain('series'),
        invalidateRedisCatalogDomain('search'),
      ]);
    }
    emitStructuredLog({
      level: 'info',
      component: 'catalog',
      durationMs: Date.now() - started,
      message: 'catalog_deep_crawl_wave_complete',
      context: {
        wave,
        movidyAdded: mvAdded,
        gnulaAdded: gnAdded,
        seriesKaoAdded: skAdded,
        totalIndexed: indexedCatalogCache.size,
      },
    });
    return { wave, added, totalIndexed: indexedCatalogCache.size };
  })().finally(() => {
    deepCrawlInFlight = null;
  });
  return deepCrawlInFlight;
}

export function startCatalogRefreshScheduler(
  intervalMs = DEFAULT_REFRESH_INTERVAL_MS,
  initialDelayMs = 8_000
): void {
  if (ENV.nodeEnv === 'test' || process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) {
    return;
  }
  if (schedulerTimer) return;

  initialWarmupTimer = setTimeout(() => {
    void runRefreshCycle().finally(() => {
      if (deepCrawlTimer) return;
      // Kick off deep background crawl waves so Movidy, GnulaHD, and SeriesKao accumulate thousands of titles
      const scheduleDeepWave = (delayMs: number) => {
        deepCrawlTimer = setTimeout(() => {
          deepCrawlTimer = null;
          void runDeepCatalogCrawlStep().finally(() => {
            if (!schedulerTimer) return;
            const nextDelay = indexedCatalogCache.size < 4500 ? 45_000 : 12 * 60 * 1000;
            scheduleDeepWave(nextDelay);
          });
        }, delayMs);
        deepCrawlTimer.unref?.();
      };
      scheduleDeepWave(8_000);
    });
  }, Math.max(1_000, initialDelayMs));
  initialWarmupTimer.unref?.();

  schedulerTimer = setInterval(() => {
    void runRefreshCycle();
  }, Math.max(60_000, intervalMs));
  schedulerTimer.unref?.();
}

export function stopCatalogRefreshScheduler(): void {
  if (initialWarmupTimer) {
    clearTimeout(initialWarmupTimer);
    initialWarmupTimer = null;
  }
  if (deepCrawlTimer) {
    clearTimeout(deepCrawlTimer);
    deepCrawlTimer = null;
  }
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

export function getCatalogRefreshStatus() {
  return {
    schedulerRunning: Boolean(schedulerTimer),
    totalIndexed: indexedCatalogCache.size,
    deepCrawlWaveCursor,
    lastCycle: lastCycleSummary,
    sources: Array.from(sourceMetrics.values()),
  };
}
