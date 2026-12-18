import {
  CHROME_UA,
  areTitlesStrictlyEqual,
  decodeBasicHtmlEntities,
  fetchTextWithStatusAndCurlFallback,
  normalizeTitleForMatch,
} from '../httpHelpers.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { logger } from '../../utils/logger.ts';
import {
  isLearnedEntityInCooldown,
  recordSignalOutcome,
} from '../../services/signalLearningEngine.ts';
import {
  type GnulaCatalogCardItem,
  type GnulaSearchResultItem,
  fetchGnulaPageMetadata,
  fetchGnulaPathWithMirrorFailover,
  getOrderedGnulaMirrors,
  normalizeGnulaUrl,
  parseGnulaCardsFromHtml,
  resetGnulaMirrorAndMetaCaches,
  setActiveGnulaOrigin,
  verifyGnulaMetaMatch,
} from './gnulaMirrorsAndParser.ts';

const gnulaSearchCache = new LruTtlCache<string, GnulaSearchResultItem[]>(300, 10 * 60 * 1000);
const gnulaTitleLookupCache = new LruTtlCache<string, { url: string | null; ts: number }>(
  250,
  10 * 60 * 1000
);
const gnulaCatalogCache = new LruTtlCache<
  string,
  { items: GnulaCatalogCardItem[]; hasMore: boolean }
>(120, 8 * 60 * 1000);

export function resetGnulaCaches(): void {
  gnulaSearchCache.clear();
  gnulaTitleLookupCache.clear();
  gnulaCatalogCache.clear();
  resetGnulaMirrorAndMetaCaches();
}

/**
 * Fast search query on Gnula HD via /wp-json/gnrd/v1/search?q= with mirror failover
 */
export async function searchGnulaHd(query: string): Promise<GnulaSearchResultItem[]> {
  const q = String(query || '').trim();
  if (!q || q.length < 2) return [];

  const cacheKey = q.toLowerCase();
  const cached = gnulaSearchCache.get(cacheKey);
  if (cached) return cached;

  const allMirrors = await getOrderedGnulaMirrors();
  const healthy = allMirrors.filter(
    (origin) => !isLearnedEntityInCooldown('vod', 'vod_mirror', `gnula:${origin}`)
  );
  const mirrors = (healthy.length > 0 ? healthy : allMirrors).slice(0, 2);

  try {
    const fastestResults = await Promise.any(
      mirrors.map(async (origin) => {
        const started = Date.now();
        const searchApi = `${origin}/wp-json/gnrd/v1/search?q=${encodeURIComponent(q)}`;
        const { text, status } = await fetchTextWithStatusAndCurlFallback(
          searchApi,
          {
            'User-Agent': CHROME_UA,
            Referer: `${origin}/`,
            Accept: 'application/json',
          },
          4600
        );
        const latencyMs = Date.now() - started;
        if (text && text.trim().startsWith('{')) {
          const json = JSON.parse(text) as {
            results?: Array<{
              title?: unknown;
              url?: unknown;
              img?: unknown;
              type?: unknown;
              year?: unknown;
            }>;
          };
          if (Array.isArray(json?.results) && json.results.length > 0) {
            setActiveGnulaOrigin(origin);
            recordSignalOutcome({
              domain: 'vod',
              entityType: 'vod_mirror',
              entityKey: `gnula:${origin}`,
              ok: true,
              latencyMs,
              httpStatus: status || 200,
              phase: 'search',
              source: 'runtime',
            });
            return json.results.map((r) => ({
              title: decodeBasicHtmlEntities(String(r.title || '')).trim(),
              url: normalizeGnulaUrl(String(r.url || '').trim(), origin),
              img: normalizeGnulaUrl(String(r.img || '').trim(), origin),
              type: String(r.type || 'Pelicula').trim(),
              year: String(r.year || '').replace(/\D/g, ''),
            }));
          }
          recordSignalOutcome({
            domain: 'vod',
            entityType: 'vod_mirror',
            entityKey: `gnula:${origin}`,
            ok: true,
            latencyMs,
            httpStatus: 200,
            phase: 'search_empty',
            source: 'runtime',
          });
          throw new Error('empty_gnula_search_results');
        }
        recordSignalOutcome({
          domain: 'vod',
          entityType: 'vod_mirror',
          entityKey: `gnula:${origin}`,
          ok: false,
          latencyMs,
          httpStatus: status || null,
          errorMessage: !text ? 'timeout_or_empty' : 'waf_or_invalid',
          htmlSnippet: text,
          phase: 'search',
          source: 'runtime',
        });
        throw new Error('empty_gnula_search_mirror');
      })
    );
    gnulaSearchCache.set(cacheKey, fastestResults);
    return fastestResults;
  } catch {
    // fallback to HTML search below
  }

  // HTML search fallback across mirrors
  const htmlRes = await fetchGnulaPathWithMirrorFailover(`/?s=${encodeURIComponent(q)}`, {
    timeoutMs: 4500,
  });
  if (htmlRes?.text) {
    const cards = parseGnulaCardsFromHtml(htmlRes.text, htmlRes.origin);
    if (cards.length > 0) {
      const results: GnulaSearchResultItem[] = cards.map((c) => ({
        title: c.title,
        url: c.gnulaUrl,
        img: c.poster,
        type: c.mediaType === 'tv' ? 'Serie' : 'Pelicula',
        year: /^\d{4}$/.test(c.year) ? c.year : '',
      }));
      gnulaSearchCache.set(cacheKey, results);
      return results;
    }
  }

  return [];
}

/**
 * Finds matching Gnula HD page for a movie or TV series given title hints and year
 */
export async function findGnulaHdUrlByTitle(
  searchTerms: string[],
  expectedYear?: string,
  opts?: {
    expectedDirector?: string;
    expectedRuntimeMin?: number;
    titleHints?: string[];
    expectedMediaType?: 'movie' | 'tv';
  }
): Promise<string | null> {
  const hints = Array.from(
    new Set(
      [...searchTerms, ...(opts?.titleHints || [])]
        .map((s) => String(s || '').replace(/\s*\([^)]*\)/g, '').trim())
        .filter((s) => normalizeTitleForMatch(s).length >= 2)
    )
  );
  if (hints.length === 0) return null;

  const lookupKey = `${opts?.expectedMediaType || 'any'}|${expectedYear || ''}|${hints
    .slice(0, 4)
    .join('|')
    .toLowerCase()}`;
  const cachedLookup = gnulaTitleLookupCache.get(lookupKey);
  if (cachedLookup && cachedLookup.url && Date.now() - cachedLookup.ts < 10 * 60 * 1000) {
    return cachedLookup.url;
  }

  const wantType = opts?.expectedMediaType === 'tv' ? 'serie' : opts?.expectedMediaType === 'movie' ? 'pelicula' : '';

  const pickFromHits = async (hits: GnulaSearchResultItem[]): Promise<string | null> => {
    if (hits.length === 0) return null;

    const typedHits = wantType
      ? hits.filter((h) => {
          const nt = normalizeTitleForMatch(h.type || '');
          if (!nt) return true;
          if (wantType === 'serie') return nt.includes('serie') || nt.includes('anime');
          return nt.includes('pelicula');
        })
      : hits;

    const pool = typedHits.length > 0 ? typedHits : hits;

    // Prioritize exact title or exact year hits first so we inspect minimal HTML pages
    const scoredHits = pool
      .map((h) => {
        const titleEq = areTitlesStrictlyEqual(h.title, hints) ? 100 : 0;
        const yearEq =
          expectedYear && h.year && h.year === expectedYear
            ? 50
            : expectedYear && h.year && Math.abs(parseInt(h.year, 10) - parseInt(expectedYear, 10)) <= 1
            ? 15
            : 0;
        const prefixHit = hints.some((hint) => {
          const nh = normalizeTitleForMatch(hint);
          const nt = normalizeTitleForMatch(h.title);
          return nh && nt && (nt.includes(nh) || nh.includes(nt));
        })
          ? 20
          : 0;
        return { hit: h, score: titleEq + yearEq + prefixHit };
      })
      .sort((a, b) => b.score - a.score);

    let adjacentFallback: string | null = null;
    const validHits = scoredHits
      .filter(
        ({ hit }) =>
          Boolean(hit.url) &&
          !(expectedYear && hit.year && Math.abs(parseInt(hit.year, 10) - parseInt(expectedYear, 10)) > 1)
      )
      .slice(0, 4);

    // Inspect top candidates concurrently rather than sequentially for ~3x faster resolution
    const inspectedPairs = await Promise.all(
      validHits.map(async ({ hit }) => ({
        hit,
        pageMeta: await fetchGnulaPageMetadata(hit.url).catch(() => null),
      }))
    );

    for (const { hit, pageMeta } of inspectedPairs) {
      if (!pageMeta) continue;

      const verdict = verifyGnulaMetaMatch(pageMeta, {
        titleHints: hints,
        expectedYear,
        expectedDirector: opts?.expectedDirector,
        expectedRuntimeMin: opts?.expectedRuntimeMin,
        expectedMediaType: opts?.expectedMediaType,
      });

      if (verdict.ok) {
        if (verdict.exactYear || !expectedYear) {
          return pageMeta.resolvedUrl || hit.url;
        }
        if (!adjacentFallback) {
          adjacentFallback = pageMeta.resolvedUrl || hit.url;
        }
      } else if (
        expectedYear &&
        pageMeta.year === expectedYear &&
        (!opts?.expectedMediaType ||
          (opts.expectedMediaType === 'movie' && !pageMeta.isTvShow) ||
          (opts.expectedMediaType === 'tv' && pageMeta.isTvShow)) &&
        hints.some((h) => {
          const nh = normalizeTitleForMatch(h);
          const nc = normalizeTitleForMatch(pageMeta.cleanTitle);
          const no = normalizeTitleForMatch(pageMeta.origTitle);
          return (
            (nh.length >= 4 && (nc.includes(nh) || no.includes(nh))) ||
            (nc.length >= 4 && nh.includes(nc)) ||
            (no.length >= 4 && nh.includes(no))
          );
        })
      ) {
        // Exact year + matching franchise/original title match (e.g. non-literal localized title)
        return pageMeta.resolvedUrl || hit.url;
      }
    }

    return adjacentFallback;
  };

  // Fast direct slug probe (/ver/<kebab-slug>/) in parallel with search API so VPS IP search blocks never hide valid pages
  const candidateSlugs = Array.from(
    new Set(
      hints
        .slice(0, 2)
        .map((h) =>
          h
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
        )
        .filter((s) => s.length >= 2)
    )
  );

  const directSlugPromise = (async (): Promise<string | null> => {
    const mirrors = await getOrderedGnulaMirrors();
    const primaryOrigin = mirrors[0] || 'https://ww3.gnulahd.nu';
    const metaCandidates = await Promise.all(
      candidateSlugs.map(async (slug) => {
        const candidateUrl = `${primaryOrigin}/ver/${slug}/`;
        const pageMeta = await fetchGnulaPageMetadata(candidateUrl).catch(() => null);
        return { candidateUrl, pageMeta };
      })
    );
    for (const { candidateUrl, pageMeta } of metaCandidates) {
      if (!pageMeta) continue;
      const verdict = verifyGnulaMetaMatch(pageMeta, {
        titleHints: hints,
        expectedYear,
        expectedDirector: opts?.expectedDirector,
        expectedRuntimeMin: opts?.expectedRuntimeMin,
        expectedMediaType: opts?.expectedMediaType,
      });
      if (verdict.ok) {
        return pageMeta.resolvedUrl || candidateUrl;
      }
    }
    return null;
  })();

  // Query top 4 hints concurrently for low latency (covers English + non-literal ES translations)
  const [firstBatchResults, directSlugHit] = await Promise.all([
    Promise.all(hints.slice(0, 4).map((term) => searchGnulaHd(term))),
    directSlugPromise,
  ]);
  if (directSlugHit) {
    gnulaTitleLookupCache.set(lookupKey, { url: directSlugHit, ts: Date.now() });
    return directSlugHit;
  }
  const mergedFirst = Array.from(
    new Map(firstBatchResults.flat().map((r) => [r.url, r])).values()
  );
  const foundFirst = await pickFromHits(mergedFirst);
  if (foundFirst) {
    gnulaTitleLookupCache.set(lookupKey, { url: foundFirst, ts: Date.now() });
    return foundFirst;
  }

  // Query remaining localized hints + franchise prefix if needed
  const remainingTerms = [...hints.slice(3, 6)];
  if (expectedYear) {
    const prefix = hints[0].split(/[:\-\u2013]/)[0]?.trim();
    if (prefix && prefix.length >= 3 && !hints.includes(prefix)) {
      remainingTerms.push(prefix);
    }
  }
  if (remainingTerms.length > 0) {
    const secondBatchResults = await Promise.all(
      remainingTerms.slice(0, 3).map((term) => searchGnulaHd(term))
    );
    const mergedSecond = Array.from(
      new Map(secondBatchResults.flat().map((r) => [r.url, r])).values()
    );
    const foundSecond = await pickFromHits(mergedSecond);
    if (foundSecond) {
      gnulaTitleLookupCache.set(lookupKey, { url: foundSecond, ts: Date.now() });
      return foundSecond;
    }
  }

  // Never cache negative (null) lookups so transient mirror timeouts do not cause repeated false negatives
  return null;
}

const GNULA_GENRE_SLUGS: Record<string, string> = {
  action: 'accion',
  accion: 'accion',
  adventure: 'aventura',
  aventura: 'aventura',
  animation: 'animacion',
  animacion: 'animacion',
  comedy: 'comedia',
  comedia: 'comedia',
  crime: 'crimen',
  crimen: 'crimen',
  documentary: 'documental',
  documental: 'documental',
  drama: 'drama',
  family: 'familia',
  familia: 'familia',
  kids: 'animacion',
  fantasy: 'fantasia',
  fantasia: 'fantasia',
  history: 'historia',
  historia: 'historia',
  horror: 'terror',
  terror: 'terror',
  music: 'musica',
  musica: 'musica',
  mystery: 'misterio',
  misterio: 'misterio',
  romance: 'romance',
  scifi: 'ciencia-ficcion',
  'ciencia-ficcion': 'ciencia-ficcion',
  'scifi-tv': 'ciencia-ficcion-y-fantasia',
  thriller: 'suspenso',
  suspense: 'suspenso',
  suspenso: 'suspenso',
  war: 'belica',
  belica: 'belica',
};

/**
 * Scrapes Gnula HD catalog across operational mirrors (ww3.gnulahd.nu, gnulahd.click, gnulahd.bid)
 */
export async function scrapeGnulaCatalog(opts: {
  category?: string;
  page?: number;
  query?: string;
  mediaType?: 'movie' | 'tv' | 'all';
  bypassCache?: boolean;
}): Promise<{ items: GnulaCatalogCardItem[]; hasMore: boolean }> {
  const category = String(opts.category || 'trending').toLowerCase();
  const page = Math.max(1, opts.page || 1);
  const query = String(opts.query || '').trim();
  const mediaType = opts.mediaType || 'movie';

  const cacheKey = `${mediaType}|${category}|${page}|${query.toLowerCase()}`;
  if (!opts.bypassCache) {
    const cached = gnulaCatalogCache.get(cacheKey);
    if (cached) return cached;
  }

  try {
    let relPath = '/ver/peliculas/';
    const genreSlug = GNULA_GENRE_SLUGS[category] || '';
    if (query) {
      relPath = page > 1 ? `/?s=${encodeURIComponent(query)}&page=${page}` : `/?s=${encodeURIComponent(query)}`;
    } else if (mediaType === 'tv') {
      const base = category === 'anime' ? '/ver/anime/' : '/ver/series/';
      const params = new URLSearchParams();
      // GnulaHD /ver/series/ uses 'ciencia-ficcion-y-fantasia' and 'drama'/'comedia'/etc.; avoid known empty 'accion' slug on TV
      const tvGenreSlug =
        category === 'anime'
          ? ''
          : genreSlug === 'accion'
            ? ''
            : genreSlug === 'ciencia-ficcion'
              ? 'ciencia-ficcion-y-fantasia'
              : genreSlug;
      if (tvGenreSlug) params.set('genero', tvGenreSlug);
      if (page > 1) params.set('page', String(page));
      const qs = params.toString();
      relPath = qs ? `${base}?${qs}` : base;
    } else {
      const base = category === 'anime' ? '/ver/anime/' : '/ver/peliculas/';
      const params = new URLSearchParams();
      if (category !== 'anime' && genreSlug) params.set('genero', genreSlug);
      if (page > 1) params.set('page', String(page));
      const qs = params.toString();
      relPath = qs ? `${base}?${qs}` : base;
    }

    const buildItemsFromJsonHits = (hits: GnulaSearchResultItem[]): GnulaCatalogCardItem[] => {
      const seenUrls = new Set<string>();
      const mapped: GnulaCatalogCardItem[] = [];
      for (const hit of hits) {
        if (!hit.url) continue;
        const normHitUrl = normalizeGnulaUrl(hit.url);
        if (!normHitUrl || seenUrls.has(normHitUrl)) continue;
        const isTvHit = /serie|anime/i.test(hit.type || '') && !/pelicula/i.test(hit.type || '');
        if (mediaType === 'movie' && isTvHit) continue;
        if (mediaType === 'tv' && !isTvHit) continue;
        seenUrls.add(normHitUrl);
        const slug =
          normHitUrl
            .split('/ver/')[1]
            ?.replace(/\//g, '')
            .replace(/[^a-zA-Z0-9_-]/g, '') || `${mapped.length}`;
        const posterUrl = hit.img
          ? `/api/img-proxy?url=${encodeURIComponent(normalizeGnulaUrl(hit.img))}`
          : '';
        mapped.push({
          id: `gnula-${slug}`,
          mediaType: isTvHit ? 'tv' : 'movie',
          title: hit.title,
          originalTitle: hit.title,
          year: /^\d{4}$/.test(hit.year) ? hit.year : 'HD',
          rating: '',
          overview:
            'Disponible en reproducción directa HD HLS (Castellano, Español Latino y VOSE vía GnulaHD).',
          poster: posterUrl,
          backdrop: posterUrl,
          gnulaUrl: normHitUrl,
          languages: ['Castellano', 'Latino', 'VOSE'],
          genres: [],
          sources: ['gnula'],
        });
      }
      return mapped;
    };

    // Fast path for page 1 searches: Gnula's JSON API (/wp-json/gnrd/v1/search) responds in ~300-400ms
    // vs 3.5-5s for HTML /?s= scraping. Only scrape HTML if JSON returns nothing.
    let jsonHits: GnulaSearchResultItem[] = [];
    if (query && page === 1) {
      jsonHits = await searchGnulaHd(query).catch(() => [] as GnulaSearchResultItem[]);
      const fastItems = buildItemsFromJsonHits(jsonHits);
      if (fastItems.length > 0) {
        const fastPayload = { items: fastItems, hasMore: false };
        gnulaCatalogCache.set(cacheKey, fastPayload);
        return fastPayload;
      }
    }

    const res = await fetchGnulaPathWithMirrorFailover(relPath, { timeoutMs: query ? 3200 : 4800 });

    const jsonTypeByUrl = new Map<string, 'movie' | 'tv'>();
    for (const hit of jsonHits) {
      if (!hit.url) continue;
      const normHitUrl = normalizeGnulaUrl(hit.url);
      if (!normHitUrl) continue;
      const isTvHit = /serie|anime/i.test(hit.type || '') && !/pelicula/i.test(hit.type || '');
      jsonTypeByUrl.set(normHitUrl, isTvHit ? 'tv' : 'movie');
    }

    let items: GnulaCatalogCardItem[] = [];
    if (res?.text) {
      items = parseGnulaCardsFromHtml(res.text, res.origin)
        .map((it) => {
          const normUrl = normalizeGnulaUrl(it.gnulaUrl);
          const inferredType: 'movie' | 'tv' = !query
            ? mediaType === 'tv'
              ? 'tv'
              : mediaType === 'movie'
              ? 'movie'
              : it.mediaType
            : jsonTypeByUrl.get(normUrl) || it.mediaType;
          return {
            ...it,
            mediaType: inferredType,
          };
        })
        .filter((it) => {
          if (!query || mediaType === 'all') return true;
          return it.mediaType === mediaType;
        });
    }

    // Supplement search with JSON API hits when querying
    if (query && page === 1 && jsonHits.length > 0) {
      const existingUrls = new Set(items.map((it) => normalizeGnulaUrl(it.gnulaUrl)));
      for (const mapped of buildItemsFromJsonHits(jsonHits)) {
        if (existingUrls.has(mapped.gnulaUrl)) continue;
        existingUrls.add(mapped.gnulaUrl);
        items.push(mapped);
      }
    }

    const hasMore = Boolean(res?.text && (res.text.includes('gnrd-loadmore') || items.length >= 24));
    const payload = { items, hasMore };
    if (items.length > 0) {
      gnulaCatalogCache.set(cacheKey, payload);
    }
    return payload;
  } catch (err) {
    logger.warn({ err }, 'scrapeGnulaCatalog_error');
    return { items: [], hasMore: false };
  }
}
