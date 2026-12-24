import { LruTtlCache } from '../utils/lruCache.ts';
import { areTitlesStrictlyEqual, CHROME_UA, normalizeTitleForMatch } from '../extractors/httpHelpers.ts';

export interface ImdbSuggestionEntry {
  id?: string;
  l?: string;
  q?: string;
  qid?: string;
  y?: number;
  yr?: string;
}

export interface CrossLanguageTitleResolution {
  originalTitle: string;
  imdbId: string;
  year?: string;
}

const imdbTitleCache = new LruTtlCache<string, CrossLanguageTitleResolution | null>(
  300,
  15 * 60 * 1000
);

const MOVIE_QIDS = new Set(['movie', 'tvmovie', 'video']);
const TV_QIDS = new Set(['tvseries', 'tvminiseries']);
const VOD_URL_PATTERN =
  /(?:movidy\.(?:work|pw|tv|ws|cc)\/ver\/|(?:gnulahd\.(?:nu|click|bid|com)|gnula\.(?:life|nu|space))\/(?:ver\/|[a-z0-9-]+-\d+x\d+\/?)|(?:www\d*\.)?seriesmetro\.net\/|bingetrix\.[a-z]+\/(?:watch|movie|tv)\/|(?:vidfast|vidlink|vidsrc|videm|vidrock|vidnest|vsembed|2embed|ghostflix|vidbolt)\.[a-z.]+\/)/i;

function isMatchingMediaQid(qid: string | undefined, mediaType: 'movie' | 'tv'): boolean {
  const normalized = String(qid || '').trim().toLowerCase();
  if (!normalized) return false;
  return mediaType === 'tv' ? TV_QIDS.has(normalized) : MOVIE_QIDS.has(normalized);
}

/**
 * Pure, strictly-gated selector for IMDb suggestion responses.
 * Prevents false positives (e.g. confusing Vertigo 1958 with Fall 2022) by requiring
 * media-type match + strict year alignment when adopting a cross-language original title.
 */
export function selectBestImdbSuggestionMatch(
  items: ImdbSuggestionEntry[],
  opts: {
    queryTitle: string;
    expectedYear?: string;
    mediaType: 'movie' | 'tv';
  }
): CrossLanguageTitleResolution | null {
  const cleanQuery = String(opts.queryTitle || '')
    .replace(/\s*\([^)]*\)/g, '')
    .trim();
  if (!cleanQuery || normalizeTitleForMatch(cleanQuery).length < 2) return null;

  const expectedYearNum =
    opts.expectedYear && /^(?:19|20)\d{2}$/.test(opts.expectedYear.trim())
      ? Number(opts.expectedYear.trim())
      : 0;

  const validCandidates = items.filter((item) => {
    const id = String(item?.id || '').trim();
    const label = String(item?.l || '').trim();
    if (!/^tt\d{5,}$/i.test(id) || label.length < 2) return false;
    return isMatchingMediaQid(item?.qid, opts.mediaType);
  });

  if (validCandidates.length === 0) return null;

  const toResolution = (item: ImdbSuggestionEntry): CrossLanguageTitleResolution => ({
    originalTitle: String(item.l || '').trim(),
    imdbId: String(item.id || '').trim(),
    ...(typeof item.y === 'number' && item.y >= 1900 && item.y <= 2100
      ? { year: String(item.y) }
      : {}),
  });

  if (expectedYearNum > 0) {
    const exactYearHits = validCandidates.filter((item) => Number(item.y) === expectedYearNum);
    if (exactYearHits.length > 0) {
      const exactTitleHit = exactYearHits.find((item) =>
        areTitlesStrictlyEqual(String(item.l || ''), [cleanQuery])
      );
      return toResolution(exactTitleHit || exactYearHits[0]);
    }

    const adjacentYearHits = validCandidates.filter((item) => {
      const y = Number(item.y);
      return y >= 1900 && Math.abs(y - expectedYearNum) === 1;
    });
    if (adjacentYearHits.length > 0) {
      const exactTitleAdj = adjacentYearHits.find((item) =>
        areTitlesStrictlyEqual(String(item.l || ''), [cleanQuery])
      );
      if (exactTitleAdj) return toResolution(exactTitleAdj);
      if (adjacentYearHits.length === 1) return toResolution(adjacentYearHits[0]);
    }

    return null;
  }

  // Without a year, only adopt a match if the title itself matches strictly (so we never guess
  // a different English movie title across decades, e.g. Vertigo 1958 vs Fall 2022).
  const strictTitleHit = validCandidates.find((item) =>
    areTitlesStrictlyEqual(String(item.l || ''), [cleanQuery])
  );
  return strictTitleHit ? toResolution(strictTitleHit) : null;
}

/**
 * Zero-API-key fallback that resolves localized titles (e.g. "Vértigo" 2022 -> "Fall", tt15325794)
 * via IMDb's public suggestion endpoint when TMDB is unavailable or returns no match.
 */
export async function resolveOriginalTitleAndImdbFallback(opts: {
  title: string;
  year?: string;
  mediaType: 'movie' | 'tv';
  timeoutMs?: number;
}): Promise<CrossLanguageTitleResolution | null> {
  const cleanTitle = String(opts.title || '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s+(?:la\s+serie|serie\s+completa|serie)$/i, '')
    .trim();
  if (!cleanTitle || normalizeTitleForMatch(cleanTitle).length < 2) return null;

  const cleanYear =
    opts.year && /^(?:19|20)\d{2}$/.test(opts.year.trim()) ? opts.year.trim() : '';
  const cacheKey = `${opts.mediaType}|${normalizeTitleForMatch(cleanTitle)}|${cleanYear}`;
  const cached = imdbTitleCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const queryStr = cleanYear ? `${cleanTitle} ${cleanYear}` : cleanTitle;
  const firstChar = normalizeTitleForMatch(cleanTitle).charAt(0) || 'x';
  const bucket = /^[a-z0-9]$/.test(firstChar) ? firstChar : 'x';
  const url = `https://v3.sg.media-imdb.com/suggestion/${bucket}/${encodeURIComponent(queryStr)}.json`;

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': CHROME_UA,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(Math.max(800, Math.min(4_000, opts.timeoutMs ?? 2_200))),
    });
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as { d?: ImdbSuggestionEntry[] } | null;
    const items = Array.isArray(json?.d) ? json.d : [];
    const resolved = selectBestImdbSuggestionMatch(items, {
      queryTitle: cleanTitle,
      expectedYear: cleanYear || undefined,
      mediaType: opts.mediaType,
    });
    if (resolved) {
      imdbTitleCache.set(cacheKey, resolved);
    }
    return resolved;
  } catch {
    return null;
  }
}

/**
 * Determines whether `/api/extract/stream` must skip the live-sports external sniffer fallback.
 * Movie/TV catalog requests and VOD mirror URLs (Gnula/Movidy/Vest/Bingetrix) must NEVER fall
 * through to the sports channel sniffer, which returns misleading sports-only errors.
 */
export function shouldSkipExternalSportsFallback(opts: {
  mediaTypeParam?: string;
  tmdbIdParam?: string;
  resolverType?: string;
  rawInput?: string;
  movidyUrlParam?: string;
  gnulaUrlParam?: string;
  vestUrlParam?: string;
  directPlaybackUrlParam?: string;
  isVestUrl?: boolean;
}): boolean {
  const resolver = String(opts.resolverType || '').trim().toLowerCase();
  if (resolver === 'sports_channel') return false;

  const mediaType = String(opts.mediaTypeParam || '').trim().toLowerCase();
  if (mediaType === 'movie' || mediaType === 'tv') return true;
  if (String(opts.tmdbIdParam || '').replace(/\D/g, '').length > 0) return true;
  if (
    String(opts.movidyUrlParam || '').trim() ||
    String(opts.gnulaUrlParam || '').trim() ||
    String(opts.vestUrlParam || '').trim() ||
    String(opts.directPlaybackUrlParam || '').trim() ||
    opts.isVestUrl
  ) {
    return true;
  }
  const raw = String(opts.rawInput || '').trim();
  if (raw && VOD_URL_PATTERN.test(raw)) return true;

  return false;
}
