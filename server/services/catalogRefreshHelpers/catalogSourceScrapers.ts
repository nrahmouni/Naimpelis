import { ENV } from '../../config/env.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import {
  resolveActiveGnulaMirrors,
  scrapeGnulaCatalog,
} from '../../extractors/gnulaHdExtractor.ts';
import {
  fetchMovidyWithMirrorFailover,
  parseMovidyCardsFromHtml,
} from '../../extractors/bingetrixHelpers/movidyScraper.ts';
import { SERIES_METRO_MIRRORS } from '../../extractors/spanishSeriesExtractor.ts';
import { listVestCatalogEntries } from '../vestMirrorService.ts';
import {
  type SourceRefreshMetric,
  type TmdbRawRecord,
  countIndexedEntriesBySource,
  fetchHtmlSafe,
  indexedCatalogCache,
  mapTmdbRawToIndexed,
  normalizeCompactCatalogQuery,
  sourceMetrics,
  upsertIndexedEntry,
  yieldToEventLoop,
} from './catalogIndexAndScoring.ts';

interface TmdbListResponse {
  results?: TmdbRawRecord[];
}

interface TmdbTranslationEntry {
  iso_639_1?: string;
  iso_3166_1?: string;
  data?: {
    title?: string;
    name?: string;
  };
}

interface TmdbAltTitleEntry {
  iso_3166_1?: string;
  title?: string;
  name?: string;
}

interface TmdbDetailResponse extends TmdbRawRecord {
  translations?: {
    translations?: TmdbTranslationEntry[];
  };
  alternative_titles?: {
    titles?: TmdbAltTitleEntry[];
    results?: TmdbAltTitleEntry[];
  };
}

const tmdbSpanishMetaCache = new LruTtlCache<
  string,
  { titles: string[]; year: string; esTitle?: string }
>(500, 6 * 60 * 60 * 1000);

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

async function runBoundedPool<T>(
  items: T[],
  concurrency: number,
  workerFn: (item: T) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  let cursor = 0;
  const workerCount = Math.max(1, Math.min(concurrency, items.length));
  const workers: Array<Promise<void>> = [];
  for (let w = 0; w < workerCount; w += 1) {
    workers.push(
      (async () => {
        while (cursor < items.length) {
          const idx = cursor++;
          await workerFn(items[idx]);
        }
      })()
    );
  }
  await Promise.all(workers);
}

export async function refreshBingetrixAndTmdb(): Promise<SourceRefreshMetric> {
  const started = Date.now();
  let count = 0;
  try {
    const apiKey = ENV.tmdbApiKey;
    const endpoints: Array<{ url: string; mediaType: 'movie' | 'tv'; lang: 'en-US' | 'es-ES' }> = [
      { url: `https://api.themoviedb.org/3/trending/movie/week?api_key=${apiKey}&language=es-ES&page=1`, mediaType: 'movie', lang: 'es-ES' },
      { url: `https://api.themoviedb.org/3/trending/movie/week?api_key=${apiKey}&language=es-ES&page=2`, mediaType: 'movie', lang: 'es-ES' },
      { url: `https://api.themoviedb.org/3/trending/tv/week?api_key=${apiKey}&language=es-ES&page=1`, mediaType: 'tv', lang: 'es-ES' },
      { url: `https://api.themoviedb.org/3/trending/tv/week?api_key=${apiKey}&language=es-ES&page=2`, mediaType: 'tv', lang: 'es-ES' },
      { url: `https://api.themoviedb.org/3/movie/popular?api_key=${apiKey}&language=es-ES&page=1`, mediaType: 'movie', lang: 'es-ES' },
      { url: `https://api.themoviedb.org/3/movie/popular?api_key=${apiKey}&language=es-ES&page=2`, mediaType: 'movie', lang: 'es-ES' },
      { url: `https://api.themoviedb.org/3/movie/now_playing?api_key=${apiKey}&language=es-ES&page=1`, mediaType: 'movie', lang: 'es-ES' },
      { url: `https://api.themoviedb.org/3/tv/popular?api_key=${apiKey}&language=es-ES&page=1`, mediaType: 'tv', lang: 'es-ES' },
      { url: `https://api.themoviedb.org/3/tv/popular?api_key=${apiKey}&language=es-ES&page=2`, mediaType: 'tv', lang: 'es-ES' },
      { url: `https://api.themoviedb.org/3/tv/on_the_air?api_key=${apiKey}&language=es-ES&page=1`, mediaType: 'tv', lang: 'es-ES' },
      { url: `https://api.themoviedb.org/3/trending/movie/day?api_key=${apiKey}&language=en-US&page=1`, mediaType: 'movie', lang: 'en-US' },
      { url: `https://api.themoviedb.org/3/trending/tv/day?api_key=${apiKey}&language=en-US&page=1`, mediaType: 'tv', lang: 'en-US' },
    ];

    const fetchBingetrixHome = async (): Promise<string> => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const raceTask = Promise.any(
        ['https://bingetrix.sc/', 'https://www.bingetrix.sc/'].map(async (url) => {
          const html = await fetchHtmlSafe(url, url);
          if (html && /\/watch\//i.test(html)) return html;
          throw new Error('empty_bingetrix');
        })
      ).catch(() => '');
      try {
        return await Promise.race([
          raceTask,
          new Promise<string>((resolve) => {
            timer = setTimeout(() => resolve(''), 4_000);
            timer.unref?.();
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    const [endpointResults, bingetrixHtml] = await Promise.all([
      Promise.allSettled(
        endpoints.map(async (ep) => {
          const r = await fetch(ep.url, { signal: AbortSignal.timeout(4_500) });
          if (!r.ok) return { ep, rows: [] as TmdbRawRecord[] };
          const json = (await r.json()) as TmdbListResponse;
          return { ep, rows: Array.isArray(json?.results) ? json.results : [] };
        })
      ),
      fetchBingetrixHome(),
    ]);

    for (const outcome of endpointResults) {
      if (outcome.status !== 'fulfilled') continue;
      const { ep, rows } = outcome.value;
      for (const row of rows) {
        const entry = mapTmdbRawToIndexed(
          row,
          ep.mediaType,
          ['bingetrix', 'tmdb'],
          ep.lang === 'en-US' ? ['English 1080p', 'VOSE'] : ['Castellano', 'Latino', 'VOSE']
        );
        if (entry) {
          upsertIndexedEntry(entry);
          count += 1;
        }
      }
      await yieldToEventLoop();
    }

    if (bingetrixHtml) {
      const watchTargets: Array<{ id: number; mediaType: 'movie' | 'tv' }> = [];
      const seenKeys = new Set<string>();
      const movieRe = /\/watch\/(?:movie\/)?(\d{3,9})(?:[^\d]|$)/g;
      const tvRe = /\/watch\/tv\/(\d{3,9})(?:[^\d]|$)/g;
      let m: RegExpExecArray | null;
      while ((m = movieRe.exec(bingetrixHtml)) !== null && watchTargets.length < 6) {
        const id = Number(m[1]);
        const key = `movie:${id}`;
        if (id > 0 && !seenKeys.has(key) && !indexedCatalogCache.get(key)) {
          seenKeys.add(key);
          watchTargets.push({ id, mediaType: 'movie' });
        }
      }
      while ((m = tvRe.exec(bingetrixHtml)) !== null && watchTargets.length < 10) {
        const id = Number(m[1]);
        const key = `tv:${id}`;
        if (id > 0 && !seenKeys.has(key) && !indexedCatalogCache.get(key)) {
          seenKeys.add(key);
          watchTargets.push({ id, mediaType: 'tv' });
        }
      }

      await runBoundedPool(watchTargets, 4, async (target) => {
        try {
          const r = await fetch(
            `https://api.themoviedb.org/3/${target.mediaType}/${target.id}?api_key=${apiKey}&language=en-US`,
            { signal: AbortSignal.timeout(4_500) }
          );
          if (!r.ok) return;
          const raw = (await r.json()) as TmdbRawRecord;
          const entry = mapTmdbRawToIndexed(raw, target.mediaType, ['bingetrix'], ['English 1080p', 'VOSE']);
          if (entry) {
            upsertIndexedEntry(entry);
            count += 1;
          }
        } catch {
          // ignore
        }
      });
      await yieldToEventLoop();
    }

    const warmCount = count > 0 ? count : countIndexedEntriesBySource('bingetrix');
    const metric: SourceRefreshMetric = {
      source: 'bingetrix',
      lastRunAt: started,
      itemsIndexed: warmCount,
      ok: warmCount > 0,
      ...(count === 0 && warmCount > 0 ? { error: 'served_warm_cache' } : {}),
    };
    sourceMetrics.set('bingetrix', metric);
    return metric;
  } catch (err: unknown) {
    const warmCount = count > 0 ? count : countIndexedEntriesBySource('bingetrix');
    const metric: SourceRefreshMetric = {
      source: 'bingetrix',
      lastRunAt: started,
      itemsIndexed: warmCount,
      ok: warmCount > 0,
      error: getErrorMessage(err, 'bingetrix_refresh_failed'),
    };
    sourceMetrics.set('bingetrix', metric);
    return metric;
  }
}

const MOVIDY_DEEP_GENRES: ReadonlyArray<{ slug: string; label: string }> = [
  { slug: 'accion', label: 'Acción' },
  { slug: 'aventura', label: 'Aventura' },
  { slug: 'animacion', label: 'Animación' },
  { slug: 'ciencia-ficcion', label: 'Ciencia ficción' },
  { slug: 'comedia', label: 'Comedia' },
  { slug: 'crimen', label: 'Crimen' },
  { slug: 'documental', label: 'Documental' },
  { slug: 'drama', label: 'Drama' },
  { slug: 'familia', label: 'Familia' },
  { slug: 'fantasia', label: 'Fantasía' },
  { slug: 'romance', label: 'Romance' },
  { slug: 'suspense', label: 'Suspense' },
  { slug: 'terror', label: 'Terror' },
];

async function scrapeMovidyTargetBatch(
  targets: Array<{ path: string; mediaType: 'movie' | 'tv'; genres?: string[]; popularityBoost?: number }>,
  concurrency = 5
): Promise<number> {
  let count = 0;
  const seenSlugs = new Set<string>();
  await runBoundedPool(targets, concurrency, async (target) => {
    const html = await fetchMovidyWithMirrorFailover(target.path, '/', 5_500).catch(() => '');
    if (!html) return;
    const cards = parseMovidyCardsFromHtml(html);
    for (const card of cards) {
      if (!card.posterUrl || !card.slug) continue;
      const dedupeKey = `${target.mediaType}:${card.slug}`;
      if (seenSlugs.has(dedupeKey)) continue;
      seenSlugs.add(dedupeKey);
      upsertIndexedEntry({
        id: `movidy-${card.slug}`,
        mediaType: target.mediaType,
        title: card.title,
        originalTitle: card.originalTitle || card.title,
        altTitle: card.altTitle,
        year: card.year || 'HD',
        rating: '',
        overview: 'Disponible en streaming directo Castellano, Latino y VOSE vía Movidy.',
        poster: `/api/img-proxy?url=${encodeURIComponent(card.posterUrl)}`,
        backdrop: `/api/img-proxy?url=${encodeURIComponent(card.posterUrl)}`,
        movidyUrl: card.movidyUrl,
        ...(target.genres && target.genres.length > 0 ? { genres: target.genres } : {}),
        languages: ['Castellano', 'Latino', 'VOSE'],
        sources: ['movidy'],
        popularity: 68 + (target.popularityBoost || 0),
        indexedAt: Date.now(),
      });
      count += 1;
      if (count % 25 === 0) {
        await yieldToEventLoop();
      }
    }
    await yieldToEventLoop();
  });
  return count;
}

export async function refreshMovidySource(): Promise<SourceRefreshMetric> {
  const started = Date.now();
  let count = 0;
  try {
    const targets: Array<{ path: string; mediaType: 'movie' | 'tv'; genres?: string[]; popularityBoost?: number }> = [
      { path: '/genero/estrenos/', mediaType: 'movie', popularityBoost: 18 },
      { path: '/genero/popular/', mediaType: 'movie', popularityBoost: 22 },
      { path: '/genero/popular/page/2/', mediaType: 'movie', popularityBoost: 16 },
    ];
    for (let p = 1; p <= 18; p += 1) {
      targets.push({
        path: p === 1 ? '/pelis/' : `/pelis/page/${p}/`,
        mediaType: 'movie',
        popularityBoost: Math.max(0, 20 - p),
      });
    }
    for (let p = 1; p <= 15; p += 1) {
      targets.push({
        path: p === 1 ? '/shows/' : `/shows/page/${p}/`,
        mediaType: 'tv',
        popularityBoost: Math.max(0, 18 - p),
      });
    }
    // Tag page 1 of top genres immediately so Cine genre tabs are populated on boot
    for (const g of MOVIDY_DEEP_GENRES.slice(0, 8)) {
      targets.push({
        path: `/genero/${g.slug}/`,
        mediaType: 'movie',
        genres: [g.label],
        popularityBoost: 10,
      });
    }

    count = await scrapeMovidyTargetBatch(targets, 5);

    const warmCount = count > 0 ? countIndexedEntriesBySource('movidy') : countIndexedEntriesBySource('movidy');
    const metric: SourceRefreshMetric = {
      source: 'movidy',
      lastRunAt: started,
      itemsIndexed: Math.max(count, warmCount),
      ok: Math.max(count, warmCount) > 0,
      ...(count === 0 && warmCount > 0 ? { error: 'served_warm_cache' } : {}),
    };
    sourceMetrics.set('movidy', metric);
    return metric;
  } catch (err: unknown) {
    const warmCount = countIndexedEntriesBySource('movidy');
    const metric: SourceRefreshMetric = {
      source: 'movidy',
      lastRunAt: started,
      itemsIndexed: Math.max(count, warmCount),
      ok: Math.max(count, warmCount) > 0,
      error: getErrorMessage(err, 'movidy_refresh_failed'),
    };
    sourceMetrics.set('movidy', metric);
    return metric;
  }
}

export async function crawlMovidyDeepWave(waveIndex: number): Promise<number> {
  const safeWave = Math.max(0, Math.trunc(waveIndex));
  const targets: Array<{ path: string; mediaType: 'movie' | 'tv'; genres?: string[]; popularityBoost?: number }> = [];

  // Walk deep /pelis/ pages (19..114 across 8 waves of 12 pages)
  const movieStart = 19 + (safeWave % 8) * 12;
  for (let p = movieStart; p < movieStart + 12; p += 1) {
    targets.push({ path: `/pelis/page/${p}/`, mediaType: 'movie', popularityBoost: 2 });
  }

  // Walk deep /shows/ pages (16..75 across 8 waves of 8 pages)
  const showStart = 16 + (safeWave % 8) * 8;
  for (let p = showStart; p < showStart + 8; p += 1) {
    targets.push({ path: `/shows/page/${p}/`, mediaType: 'tv', popularityBoost: 2 });
  }

  // Walk genre archives so stored Movidy titles accumulate rich genre tags
  const genreIdx = safeWave % MOVIDY_DEEP_GENRES.length;
  const genreCfg = MOVIDY_DEEP_GENRES[genreIdx];
  if (genreCfg) {
    for (let gp = 1; gp <= 5; gp += 1) {
      targets.push({
        path: gp === 1 ? `/genero/${genreCfg.slug}/` : `/genero/${genreCfg.slug}/page/${gp}/`,
        mediaType: 'movie',
        genres: [genreCfg.label],
        popularityBoost: 6,
      });
    }
  }

  return scrapeMovidyTargetBatch(targets, 4);
}

async function scrapeGnulaTargetBatch(
  targets: Array<{ mediaType: 'movie' | 'tv'; page: number; category?: string; popularityBoost?: number }>,
  force = false,
  concurrency = 5
): Promise<number> {
  let gCount = 0;
  const seenGnulaIds = new Set<string>();
  await runBoundedPool(targets, concurrency, async (t) => {
    const res = await scrapeGnulaCatalog({
      mediaType: t.mediaType,
      category: t.category,
      page: t.page,
      bypassCache: force,
    }).catch(() => ({
      items: [] as Awaited<ReturnType<typeof scrapeGnulaCatalog>>['items'],
      hasMore: false,
    }));
    for (const item of res.items) {
      if (!item?.id || seenGnulaIds.has(item.id)) continue;
      seenGnulaIds.add(item.id);
      const mergedGenres = Array.isArray(item.genres) ? [...item.genres] : [];
      if (t.category === 'anime' && !mergedGenres.some((g) => /anime/i.test(g))) {
        mergedGenres.push('Anime');
      }
      upsertIndexedEntry({
        id: item.id,
        mediaType: item.mediaType,
        title: item.title,
        originalTitle: item.originalTitle || item.title,
        year: item.year || 'HD',
        rating: item.rating || '',
        overview: item.overview,
        poster: item.poster,
        backdrop: item.backdrop || item.poster,
        gnulaUrl: item.gnulaUrl,
        ...(mergedGenres.length > 0 ? { genres: mergedGenres } : {}),
        languages: item.languages,
        sources: ['gnula'],
        popularity: 66 + (t.popularityBoost || 0),
        indexedAt: Date.now(),
      });
      gCount += 1;
      if (gCount % 25 === 0) {
        await yieldToEventLoop();
      }
    }
    await yieldToEventLoop();
  });
  return gCount;
}

async function refreshGnulaSource(force = false): Promise<SourceRefreshMetric> {
  const gStart = Date.now();
  let gCount = 0;
  try {
    let dirTimer: ReturnType<typeof setTimeout> | null = null;
    await Promise.race([
      resolveActiveGnulaMirrors().catch(() => []),
      new Promise<string[]>((resolve) => {
        dirTimer = setTimeout(() => resolve([]), 2_200);
        dirTimer.unref?.();
      }),
    ]).finally(() => {
      if (dirTimer) clearTimeout(dirTimer);
    });
    const gnulaTargets: Array<{ mediaType: 'movie' | 'tv'; page: number; category?: string; popularityBoost?: number }> = [];
    for (let p = 1; p <= 12; p += 1) {
      gnulaTargets.push({ mediaType: 'movie', page: p, popularityBoost: Math.max(0, 14 - p) });
    }
    for (let p = 1; p <= 10; p += 1) {
      gnulaTargets.push({ mediaType: 'tv', page: p, popularityBoost: Math.max(0, 12 - p) });
    }
    for (let p = 1; p <= 4; p += 1) {
      gnulaTargets.push({ mediaType: 'tv', category: 'anime', page: p, popularityBoost: 4 });
    }

    gCount = await scrapeGnulaTargetBatch(gnulaTargets, force, 5);

    const warmCount = countIndexedEntriesBySource('gnula');
    const metric: SourceRefreshMetric = {
      source: 'gnula',
      lastRunAt: gStart,
      itemsIndexed: Math.max(gCount, warmCount),
      ok: Math.max(gCount, warmCount) > 0,
      ...(gCount === 0 && warmCount > 0 ? { error: 'served_warm_cache' } : {}),
    };
    sourceMetrics.set('gnula', metric);
    return metric;
  } catch (err: unknown) {
    const warmCount = countIndexedEntriesBySource('gnula');
    const metric: SourceRefreshMetric = {
      source: 'gnula',
      lastRunAt: gStart,
      itemsIndexed: Math.max(gCount, warmCount),
      ok: Math.max(gCount, warmCount) > 0,
      error: getErrorMessage(err, 'gnula_refresh_failed'),
    };
    sourceMetrics.set('gnula', metric);
    return metric;
  }
}

export async function crawlGnulaDeepWave(waveIndex: number): Promise<number> {
  const safeWave = Math.max(0, Math.trunc(waveIndex));
  const targets: Array<{ mediaType: 'movie' | 'tv'; page: number; category?: string; popularityBoost?: number }> = [];

  // Walk deep GnulaHD movies (pages 13..52, 50 cards/page = ~2000 more movies!)
  const movieStart = 13 + (safeWave % 5) * 8;
  for (let p = movieStart; p < movieStart + 8; p += 1) {
    targets.push({ mediaType: 'movie', page: p, popularityBoost: 1 });
  }

  // Walk deep GnulaHD series (pages 11..35, 50 cards/page = ~1200 more series!)
  const tvStart = 11 + (safeWave % 5) * 5;
  for (let p = tvStart; p < tvStart + 5; p += 1) {
    targets.push({ mediaType: 'tv', page: p, popularityBoost: 1 });
  }

  // Walk deep GnulaHD anime (pages 5..14)
  const animePage = 5 + (safeWave % 10);
  targets.push({ mediaType: 'tv', category: 'anime', page: animePage, popularityBoost: 1 });

  return scrapeGnulaTargetBatch(targets, false, 4);
}

export interface ParsedSeriesKaoCard {
  href: string;
  slug: string;
  mediaType: 'movie' | 'tv';
  title: string;
  poster: string;
  year?: string;
}

export function parseSeriesKaoCardsFromHtml(
  html: string,
  fallbackType?: 'movie' | 'tv'
): ParsedSeriesKaoCard[] {
  if (!html) return [];
  const results: ParsedSeriesKaoCard[] = [];
  const seen = new Set<string>();
  const cardRe =
    /<a\b[^>]*href=["']((?:https?:\/\/serieskao\.top)?\/(serie|pelicula|ver)\/([^"'#?]+))["'][^>]*>([\s\S]{0,900}?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = cardRe.exec(html)) !== null) {
    const rawHref = String(m[1] || '').trim();
    const kind = String(m[2] || '').toLowerCase();
    const slug = String(m[3] || '').replace(/\/+$/, '').trim();
    const block = m[4] || '';
    const href = rawHref.startsWith('http') ? rawHref : `https://serieskao.top${rawHref}`;
    if (!slug || seen.has(href)) continue;

    const imgMatch = block.match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i);
    const altMatch = block.match(/<img[^>]+alt=["']([^"']{2,140})["']/i);
    const headingMatch = block.match(/<(?:h[234]|span)[^>]*class=["'][^"']*title[^"']*["'][^>]*>([^<]{2,140})<\//i);
    const yearTagMatch = block.match(/<span[^>]*class=["'][^"']*year[^"']*["'][^>]*>\s*((?:19|20)\d{2})\s*<\//i);
    const poster = String(imgMatch?.[1] || '').trim();
    const rawTitle = String(altMatch?.[1] || headingMatch?.[1] || '').replace(/\s+/g, ' ').trim();
    const yearFromTitle = rawTitle.match(/\(((?:19|20)\d{2})\)\s*$/)?.[1] || '';
    const title = rawTitle.replace(/\s*\((?:19|20)\d{2}\)\s*$/, '').trim();
    if (!title || !poster) continue;

    const year = yearTagMatch?.[1] || yearFromTitle || undefined;
    const mediaType: 'movie' | 'tv' =
      kind === 'pelicula' ? 'movie' : kind === 'serie' ? 'tv' : fallbackType || 'tv';
    seen.add(href);
    results.push({ href, slug, mediaType, title, poster, ...(year ? { year } : {}) });
  }
  return results;
}

async function scrapeSeriesKaoPages(
  targets: Array<{ url: string; mediaType: 'movie' | 'tv' }>
): Promise<number> {
  let sCount = 0;
  const seen = new Set<string>();
  await runBoundedPool(targets, 4, async (target) => {
    const sHtml = await fetchHtmlSafe(target.url, 'https://serieskao.top/').catch(() => '');
    if (!sHtml) return;
    const cards = parseSeriesKaoCardsFromHtml(sHtml, target.mediaType);
    for (const card of cards) {
      if (seen.has(card.href)) continue;
      seen.add(card.href);
      const posterUrl = card.poster.includes('image.tmdb.org')
        ? card.poster.replace('/w200/', '/w500/')
        : `/api/img-proxy?url=${encodeURIComponent(card.poster)}`;
      upsertIndexedEntry({
        id: `serieskao-${normalizeCompactCatalogQuery(card.title).slice(0, 32) || card.slug}`,
        mediaType: card.mediaType,
        title: card.title,
        originalTitle: card.title,
        year: card.year || 'HD',
        rating: '',
        overview: 'Disponible por capítulos y HD Español vía SeriesKao.',
        poster: posterUrl,
        backdrop: posterUrl,
        seriesKaoUrl: card.href,
        languages: ['Latino', 'Castellano', 'VOSE'],
        sources: ['serieskao'],
        popularity: 26,
        indexedAt: Date.now(),
      });
      sCount += 1;
      if (sCount % 25 === 0) {
        await yieldToEventLoop();
      }
    }
    await yieldToEventLoop();
  });
  return sCount;
}

async function refreshSeriesKaoSource(): Promise<SourceRefreshMetric> {
  const sStart = Date.now();
  let sCount = 0;
  try {
    const targets: Array<{ url: string; mediaType: 'movie' | 'tv' }> = [];
    for (let p = 1; p <= 6; p += 1) {
      targets.push({ url: p === 1 ? 'https://serieskao.top/series' : `https://serieskao.top/series?page=${p}`, mediaType: 'tv' });
      targets.push({ url: p === 1 ? 'https://serieskao.top/peliculas' : `https://serieskao.top/peliculas?page=${p}`, mediaType: 'movie' });
    }
    sCount = await scrapeSeriesKaoPages(targets);
    const warmCount = countIndexedEntriesBySource('serieskao');
    const metric: SourceRefreshMetric = {
      source: 'serieskao',
      lastRunAt: sStart,
      itemsIndexed: Math.max(sCount, warmCount),
      ok: true,
    };
    sourceMetrics.set('serieskao', metric);
    return metric;
  } catch (err: unknown) {
    const warmCount = countIndexedEntriesBySource('serieskao');
    const metric: SourceRefreshMetric = {
      source: 'serieskao',
      lastRunAt: sStart,
      itemsIndexed: Math.max(sCount, warmCount),
      ok: warmCount > 0,
      error: getErrorMessage(err, 'serieskao_refresh_failed'),
    };
    sourceMetrics.set('serieskao', metric);
    return metric;
  }
}

export async function crawlSeriesKaoDeepWave(waveIndex: number): Promise<number> {
  const safeWave = Math.max(0, Math.trunc(waveIndex));
  const start = 7 + (safeWave % 4) * 4;
  const targets: Array<{ url: string; mediaType: 'movie' | 'tv' }> = [];
  for (let p = start; p < start + 4; p += 1) {
    targets.push({ url: `https://serieskao.top/series?page=${p}`, mediaType: 'tv' });
    targets.push({ url: `https://serieskao.top/peliculas?page=${p}`, mediaType: 'movie' });
  }
  return scrapeSeriesKaoPages(targets);
}

export async function refreshGnulaAndSeriesKao(force = false): Promise<SourceRefreshMetric[]> {
  return Promise.all([refreshGnulaSource(force), refreshSeriesKaoSource()]);
}

export interface ParsedSeriesMetroCard {
  slug: string;
  href: string;
  title: string;
  poster: string;
  year: string;
  rating: string;
}

export function parseSeriesMetroCardsFromHtml(
  html: string,
  activeOrigin: string,
  limit = 40
): ParsedSeriesMetroCard[] {
  const results: ParsedSeriesMetroCard[] = [];
  const seenSlugs = new Set<string>();
  const cleanOrigin = activeOrigin.replace(/\/+$/, '');

  const normalizeHref = (rawHref: string): string => {
    const trimmed = rawHref.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('//')) return `https:${trimmed}`;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `${cleanOrigin}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
  };

  const normalizePoster = (rawPoster: string): string => {
    const trimmed = rawPoster.trim();
    if (!trimmed || trimmed.startsWith('data:')) return '';
    if (trimmed.startsWith('//')) return `https:${trimmed}`;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `${cleanOrigin}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
  };

  const extractPosterFromBlock = (block: string): string => {
    const attrRe =
      /\b(?:data-litespeed-src|data-lazy-src|data-original|data-src|src)=["']([^"']+)["']/gi;
    let imgMatch: RegExpExecArray | null;
    while ((imgMatch = attrRe.exec(block)) !== null) {
      const candidate = normalizePoster(String(imgMatch[1] || ''));
      if (candidate) return candidate;
    }
    const srcsetRe = /\b(?:data-lazy-srcset|data-srcset|srcset)=["']([^"']+)["']/gi;
    while ((imgMatch = srcsetRe.exec(block)) !== null) {
      const firstEntry = String(imgMatch[1] || '')
        .split(',')[0]
        ?.trim()
        .split(/\s+/)[0];
      const candidate = normalizePoster(firstEntry || '');
      if (candidate) return candidate;
    }
    const bgRe = /background-image\s*:\s*url\((['"]?)([^'")]+)\1\)/gi;
    while ((imgMatch = bgRe.exec(block)) !== null) {
      const candidate = normalizePoster(String(imgMatch[2] || ''));
      if (candidate) return candidate;
    }
    return '';
  };

  const titleFromSlug = (slug: string): string =>
    slug
      .split('-')
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
      .join(' ');

  const isReservedSlug = (slug: string): boolean =>
    !slug || slug === 'page' || slug === 'category' || slug === 'tag' || slug === 'feed';

  const articleRe = /<article\b[^>]*>([\s\S]*?)<\/article>/gi;
  let am: RegExpExecArray | null;
  while ((am = articleRe.exec(html)) !== null && results.length < limit) {
    const block = am[1] || '';
    const hrefMatch = block.match(
      /href=["']((?:https?:\/\/[^"']+)?\/series?\/([a-z0-9][a-z0-9_-]*)\/?(?:\?[^"']*)?)["']/i
    );
    if (!hrefMatch) continue;
    const rawHref = String(hrefMatch[1] || '').split('?')[0];
    const href = normalizeHref(rawHref);
    const slug = String(hrefMatch[2] || '').trim().toLowerCase();
    if (!href || isReservedSlug(slug) || seenSlugs.has(slug)) continue;

    const absPoster = extractPosterFromBlock(block);
    if (!absPoster) continue;

    const titleMatch =
      block.match(/<h[23][^>]*class=["'][^"']*entry-title[^"']*["'][^>]*>([^<]{2,140})<\/h[23]>/i) ||
      block.match(/<h[23][^>]*>([^<]{2,140})<\/h[23]>/i) ||
      block.match(/<img[^>]+alt=["'](?:Image\s+)?([^"']{2,140})["']/i);
    const title = String(titleMatch?.[1] || '')
      .replace(/\s+/g, ' ')
      .trim() || titleFromSlug(slug);
    const yearMatch = block.match(/<span[^>]*class=["'][^"']*year[^"']*["'][^>]*>((?:19|20)\d{2})<\/span>/i);
    const voteMatch = block.match(/class=["']vote["'][^>]*>[\s\S]{0,80}?(\d+(?:\.\d+)?)\s*<\/span>/i);

    seenSlugs.add(slug);
    results.push({
      slug,
      href,
      title,
      poster: absPoster,
      year: yearMatch?.[1]?.trim() || 'HD',
      rating: voteMatch?.[1] ? Number(voteMatch[1]).toFixed(1) : '',
    });
  }

  // Always scan anchor-based card markup too (deduplicated by slug) so a single
  // featured <article> hero on the page never hides the rest of the catalog grid.
  const cardRe =
    /<a[^>]+href=["']((?:https?:\/\/[^"']+)?\/series?\/([a-z0-9][a-z0-9_-]*)\/?(?:\?[^"']*)?)["'][^>]*>([\s\S]{0,900}?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = cardRe.exec(html)) !== null && results.length < limit) {
    const rawHref = String(m[1] || '').split('?')[0];
    const href = normalizeHref(rawHref);
    const slug = String(m[2] || '').trim().toLowerCase();
    const block = m[3] || '';
    if (!href || isReservedSlug(slug) || seenSlugs.has(slug)) continue;
    const absPoster = extractPosterFromBlock(block);
    if (!absPoster) continue;
    const titleMatch =
      block.match(/<h[234][^>]*>([^<]{2,120})<\/h[234]>/i) ||
      block.match(/alt=["'](?:Image\s+)?([^"']{2,120})["']/i) ||
      block.match(/title=["']([^"']{2,120})["']/i);
    const rawTitle = String(titleMatch?.[1] || '')
      .replace(/\s+/g, ' ')
      .trim();
    seenSlugs.add(slug);
    results.push({
      slug,
      href,
      title: rawTitle || titleFromSlug(slug),
      poster: absPoster,
      year: 'HD',
      rating: '',
    });
  }

  return results;
}

const SERIES_METRO_CATALOG_PATHS = ['/cartelera-series/', '/series/', '/'];

export async function refreshSeriesMetroSource(): Promise<SourceRefreshMetric> {
  const started = Date.now();
  let count = 0;
  try {
    const htmlPages: string[] = [];
    let activeOrigin = SERIES_METRO_MIRRORS[0] || 'https://www3.seriesmetro.net';
    let activeCatalogPath = SERIES_METRO_CATALOG_PATHS[0];

    const raceCatalogPath = async (
      catalogPath: string
    ): Promise<{ html: string; origin: string; catalogPath: string; parsedCount: number } | null> => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const attempt = Promise.any(
        SERIES_METRO_MIRRORS.map(async (origin) => {
          const fetched = await fetchHtmlSafe(`${origin}${catalogPath}`, `${origin}/`);
          if (fetched && fetched.length > 500 && /\/series?\/[a-z0-9-]+/i.test(fetched)) {
            const parsedCount = parseSeriesMetroCardsFromHtml(fetched, origin, 24).length;
            if (parsedCount > 0) {
              return { html: fetched, origin, catalogPath, parsedCount };
            }
          }
          throw new Error('empty_seriesmetro_mirror');
        })
      ).catch(() => null);
      try {
        return await Promise.race([
          attempt,
          new Promise<null>((resolve) => {
            timer = setTimeout(() => resolve(null), 5_500);
            timer.unref?.();
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    let bestCandidate: { html: string; origin: string; catalogPath: string; parsedCount: number } | null = null;
    for (const catalogPath of SERIES_METRO_CATALOG_PATHS) {
      const winner = await raceCatalogPath(catalogPath);
      if (winner) {
        if (!bestCandidate || winner.parsedCount > bestCandidate.parsedCount) {
          bestCandidate = winner;
        }
        if (winner.parsedCount >= 4) {
          break;
        }
      }
    }
    if (bestCandidate) {
      htmlPages.push(bestCandidate.html);
      activeOrigin = bestCandidate.origin;
      activeCatalogPath = bestCandidate.catalogPath;
    }

    if (htmlPages.length > 0 && activeCatalogPath !== '/') {
      const extraPageNums = Array.from({ length: 19 }, (_, idx) => idx + 2);
      const baseCatalogClean = activeCatalogPath.replace(/\/+$/, '');
      await runBoundedPool(extraPageNums, 4, async (pageNum) => {
        const pageUrl = `${activeOrigin}${baseCatalogClean}/page/${pageNum}/`;
        const pageHtml = await fetchHtmlSafe(pageUrl, `${activeOrigin}${activeCatalogPath}`).catch(() => '');
        if (pageHtml && pageHtml.length > 500 && /\/series?\/[a-z0-9-]+/i.test(pageHtml)) {
          htmlPages.push(pageHtml);
        }
      });
    }

    const seenSlugs = new Set<string>();
    for (const pageHtml of htmlPages) {
      const cards = parseSeriesMetroCardsFromHtml(pageHtml, activeOrigin, 60);
      for (const card of cards) {
        if (seenSlugs.has(card.slug)) continue;
        seenSlugs.add(card.slug);
        upsertIndexedEntry({
          id: `seriesmetro-${card.slug}`,
          mediaType: 'tv',
          title: card.title,
          originalTitle: card.title,
          year: card.year || 'HD',
          rating: card.rating || '',
          overview: 'Series en Castellano, Latino y VOSE vía SeriesMetro.',
          poster: `/api/img-proxy?url=${encodeURIComponent(card.poster)}`,
          backdrop: `/api/img-proxy?url=${encodeURIComponent(card.poster)}`,
          seriesMetroUrl: card.href,
          languages: ['Castellano', 'Latino', 'VOSE'],
          sources: ['seriesmetro'],
          popularity: 66,
          indexedAt: Date.now(),
        });
        count += 1;
        if (count % 20 === 0) {
          await yieldToEventLoop();
        }
      }
      await yieldToEventLoop();
    }

    const warmCount = count > 0 ? count : countIndexedEntriesBySource('seriesmetro');
    const metric: SourceRefreshMetric = {
      source: 'seriesmetro',
      lastRunAt: started,
      itemsIndexed: warmCount,
      ok: warmCount > 0,
      ...(count === 0 && warmCount > 0 ? { error: 'served_warm_cache' } : {}),
    };
    sourceMetrics.set('seriesmetro', metric);
    return metric;
  } catch (err: unknown) {
    const warmCount = count > 0 ? count : countIndexedEntriesBySource('seriesmetro');
    const metric: SourceRefreshMetric = {
      source: 'seriesmetro',
      lastRunAt: started,
      itemsIndexed: warmCount,
      ok: warmCount > 0,
      error: getErrorMessage(err, 'seriesmetro_refresh_failed'),
    };
    sourceMetrics.set('seriesmetro', metric);
    return metric;
  }
}

export async function refreshVestMirrors(): Promise<SourceRefreshMetric> {
  const started = Date.now();
  let count = 0;
  try {
    const entries = listVestCatalogEntries({ mediaType: 'all' });
    for (const ve of entries) {
      upsertIndexedEntry({
        id: ve.id || `vest-${normalizeCompactCatalogQuery(ve.title)}`,
        tmdbId: ve.tmdbId,
        mediaType: ve.mediaType === 'tv' ? 'tv' : 'movie',
        title: ve.title,
        originalTitle: ve.originalTitle || ve.title,
        year: ve.year || 'HD',
        rating: ve.rating || '',
        overview: ve.overview || '',
        poster: ve.poster || '',
        backdrop: ve.backdrop || ve.poster || '',
        vestUrl: ve.vestUrl,
        bingetrixUrl: ve.tmdbId
          ? ve.mediaType === 'tv'
            ? `https://bingetrix.sc/watch/tv/${ve.tmdbId}/1/1`
            : `https://bingetrix.sc/watch/${ve.tmdbId}`
          : undefined,
        languages: ve.languages || ['Castellano', 'Latino', 'VOSE'],
        sources: ['vest'],
        popularity: 12,
        indexedAt: Date.now(),
      });
      count += 1;
      if (count % 40 === 0) {
        await yieldToEventLoop();
      }
    }
    const metric: SourceRefreshMetric = { source: 'vest', lastRunAt: started, itemsIndexed: count, ok: true };
    sourceMetrics.set('vest', metric);
    return metric;
  } catch (err: unknown) {
    const metric: SourceRefreshMetric = {
      source: 'vest',
      lastRunAt: started,
      itemsIndexed: count,
      ok: false,
      error: getErrorMessage(err, 'vest_refresh_failed'),
    };
    sourceMetrics.set('vest', metric);
    return metric;
  }
}

export async function fetchTmdbSpanishAltTitles(
  tmdbId: number,
  mediaType: 'movie' | 'tv'
): Promise<{ titles: string[]; year: string; esTitle?: string }> {
  const cleanId = Number(tmdbId || 0);
  if (!cleanId) return { titles: [], year: '' };
  const cKey = `${mediaType}:${cleanId}`;
  const cached = tmdbSpanishMetaCache.get(cKey);
  if (cached) return cached;

  try {
    const apiKey = ENV.tmdbApiKey;
    const url = `https://api.themoviedb.org/3/${mediaType}/${cleanId}?api_key=${apiKey}&language=es-ES&append_to_response=translations,alternative_titles`;
    const r = await fetch(url, { signal: AbortSignal.timeout(3_500) });
    if (!r.ok) return { titles: [], year: '' };
    const tmJson = (await r.json()) as TmdbDetailResponse;

    const esRegions = new Set(['ES', 'MX', 'AR', 'CO', 'CL', 'PE', 'VE', 'UY', '419']);
    const esTranslationTitles: string[] = [];
    const esAltTitles: string[] = [];
    const otherTitles: string[] = [];
    const primary = String(tmJson?.title || tmJson?.name || '').trim();
    const orig = String(tmJson?.original_title || tmJson?.original_name || '').trim();
    const year = String(tmJson?.release_date || tmJson?.first_air_date || '').split('-')[0] || '';

    const translations = Array.isArray(tmJson?.translations?.translations)
      ? tmJson.translations.translations
      : [];
    for (const tr of translations) {
      const trName = String(tr?.data?.title || tr?.data?.name || '').trim();
      if (!trName) continue;
      const langCode = String(tr?.iso_639_1 || '').toLowerCase();
      const countryCode = String(tr?.iso_3166_1 || '').toUpperCase();
      if (langCode === 'es') {
        if (countryCode === 'ES') esTranslationTitles.unshift(trName);
        else esTranslationTitles.push(trName);
      } else if (langCode === 'en') {
        otherTitles.push(trName);
      }
    }

    const rawAltList = Array.isArray(tmJson?.alternative_titles?.titles)
      ? tmJson.alternative_titles.titles
      : Array.isArray(tmJson?.alternative_titles?.results)
      ? tmJson.alternative_titles.results
      : [];
    for (const alt of rawAltList) {
      const altTitle = String(alt?.title || alt?.name || '').trim();
      if (!altTitle) continue;
      const countryCode = String(alt?.iso_3166_1 || '').toUpperCase();
      if (esRegions.has(countryCode)) {
        if (countryCode === 'ES') esAltTitles.unshift(altTitle);
        else esAltTitles.push(altTitle);
      } else if (countryCode === 'US' || countryCode === 'GB') {
        otherTitles.push(altTitle);
      }
    }

    const deduped = Array.from(
      new Set(
        [primary, ...esTranslationTitles, ...esAltTitles, orig, ...otherTitles]
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
    const out = { titles: deduped, year, esTitle: primary || esTranslationTitles[0] || esAltTitles[0] || undefined };
    tmdbSpanishMetaCache.set(cKey, out);
    return out;
  } catch {
    return { titles: [], year: '' };
  }
}
