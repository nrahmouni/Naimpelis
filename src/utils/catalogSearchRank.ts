import type { CatalogMovie } from '../types';

const NORM_TEXT_CACHE_MAX = 1500;
const normTextCache = new Map<string, string>();

export function normalizeSearchText(raw: string): string {
  const input = String(raw || '');
  if (!input) return '';
  const cached = normTextCache.get(input);
  if (cached !== undefined) return cached;

  const normalized = input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñç\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (normTextCache.size >= NORM_TEXT_CACHE_MAX) {
    const oldest = normTextCache.keys().next().value;
    if (oldest !== undefined) normTextCache.delete(oldest);
  }
  normTextCache.set(input, normalized);
  return normalized;
}

export function compactSearchText(raw: string): string {
  return normalizeSearchText(raw).replace(/\s+/g, '');
}

export function levenshteinDistance(a: string, b: string, maxThreshold?: number): number {
  if (a === b) return 0;
  const alen = a.length;
  const blen = b.length;
  if (!alen) return blen;
  if (!blen) return alen;
  if (maxThreshold !== undefined && Math.abs(alen - blen) > maxThreshold) {
    return maxThreshold + 1;
  }
  const row = new Array<number>(blen + 1);
  for (let i = 0; i <= blen; i++) row[i] = i;
  for (let i = 1; i <= alen; i++) {
    let prev = i;
    let rowMin = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= blen; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev + 1, row[j] + 1, row[j - 1] + cost);
      row[j - 1] = prev;
      prev = val;
      if (val < rowMin) rowMin = val;
    }
    row[blen] = prev;
    if (maxThreshold !== undefined && rowMin > maxThreshold) {
      return maxThreshold + 1;
    }
  }
  return row[blen];
}

export const SEARCH_ALIASES: Record<string, string[]> = {
  lqsa: ['la que se avecina'],
  anhqv: ['aqui no hay quien viva'],
  anqh: ['aqui no hay quien viva'],
  rm: ['real madrid'],
  rma: ['real madrid'],
  fcb: ['barcelona', 'fc barcelona'],
  atm: ['atletico de madrid', 'atletico madrid'],
  atleti: ['atletico de madrid'],
  mplus: ['movistar'],
  'm+': ['movistar'],
  a3: ['antena 3'],
  t5: ['telecinco'],
  f1: ['formula 1'],
  motogp: ['moto gp'],
  ucl: ['champions league'],
  got: ['juego de tronos', 'game of thrones'],
  bb: ['breaking bad'],
  bcs: ['better call saul'],
  lotr: ['el senor de los anillos'],
  hp: ['harry potter'],
  spm: ['south park'],
};

export function expandSearchQueryAliases(raw: string): string[] {
  const norm = normalizeSearchText(raw);
  const direct = SEARCH_ALIASES[norm];
  if (direct) return direct;
  return [];
}

const FEATURED_4K_IDS = new Set([
  693134, 872585, 157336, 361743, 414906, 335984, 569094, 76600, 558449, 155,
  27205, 299534, 533535,
]);

const SEARCH_STOPWORDS = new Set([
  'el', 'la', 'los', 'las', 'lo',
  'un', 'una', 'unos', 'unas',
  'de', 'del', 'al', 'en', 'con', 'por', 'para', 'sin', 'sobre',
  'que', 'se', 'su', 'sus', 'es', 'son', 'y', 'o', 'e', 'u',
  'the', 'of', 'in', 'on', 'at', 'to', 'and', 'or', 'is', 'for', 'with',
  'els', 'les', 'amb', 'per', 'i',
]);

export function scoreCatalogItemForQuery(
  item: Pick<
    CatalogMovie,
    'title' | 'originalTitle' | 'overview' | 'rating' | 'is4k' | 'tmdbId' | 'year'
  > & { poster?: string },
  rawQuery: string,
  options?: { prefer4k?: boolean }
): number {
  const normQ = normalizeSearchText(rawQuery);
  if (!normQ) return 0;

  const compactQ = normQ.replace(/\s+/g, '');
  const qTokens = normQ.split(' ').filter((t) => t.length >= 2 || /^\d+$/.test(t));
  const meaningfulTokens = qTokens.filter(
    (t) => !SEARCH_STOPWORDS.has(t) && (t.length >= 3 || /^\d+$/.test(t))
  );

  const title = normalizeSearchText(item.title || '');
  const orig = normalizeSearchText(item.originalTitle || '');
  const titleCompact = title.replace(/\s+/g, '');
  const origCompact = orig.replace(/\s+/g, '');
  const overview = normalizeSearchText(item.overview || '');

  let score = 0;

  if (title === normQ || (orig && orig === normQ)) {
    score = 1000;
  } else if (
    compactQ.length >= 2 &&
    (titleCompact === compactQ || (origCompact && origCompact === compactQ))
  ) {
    score = 920;
  } else if (title.startsWith(`${normQ} `) || (normQ.length >= 3 && title.startsWith(normQ))) {
    score = 720;
  } else if (orig && (orig.startsWith(`${normQ} `) || (normQ.length >= 3 && orig.startsWith(normQ)))) {
    score = 680;
  } else if (normQ.length >= 3 && (title.includes(normQ) || (orig && orig.includes(normQ)))) {
    score = 520;
  } else if (
    compactQ.length >= 4 &&
    (titleCompact.includes(compactQ) || (origCompact && origCompact.includes(compactQ)))
  ) {
    score = 460;
  } else if (meaningfulTokens.length > 0) {
    const titleWords = title.split(' ').filter(Boolean);
    const origWords = orig.split(' ').filter(Boolean);
    const matchesToken = (words: string[], tok: string) =>
      words.some((w) => w === tok || w.startsWith(tok) || (tok.length >= 4 && w.includes(tok)));

    const allInTitle = meaningfulTokens.every((tok) => matchesToken(titleWords, tok));
    const allInOrig =
      orig.length > 0 && meaningfulTokens.every((tok) => matchesToken(origWords, tok));

    if (allInTitle || allInOrig) {
      score = 360;
      const targetWordCount = allInTitle ? titleWords.length : origWords.length;
      score += Math.max(0, 40 - Math.abs(targetWordCount - qTokens.length) * 8);
    } else if (meaningfulTokens.length >= 2) {
      const combinedWords = [...titleWords, ...origWords];
      const matchedCount = meaningfulTokens.filter((tok) => matchesToken(combinedWords, tok)).length;
      if (matchedCount >= Math.ceil(meaningfulTokens.length * 0.65)) {
        score = Math.round((matchedCount / meaningfulTokens.length) * 200);
      }
    }
  }

  if (score === 0) {
    const aliases = expandSearchQueryAliases(rawQuery);
    for (const alias of aliases) {
      const aliasScore = scoreCatalogItemForQuery(item, alias, options);
      if (aliasScore > 0) {
        score = Math.max(score, Math.round(aliasScore * 0.92));
      }
    }
  }

  if (score === 0 && normQ.length >= 4) {
    const words = [...title.split(' '), ...orig.split(' ')].filter((w) => w.length >= 4);
    const maxAllowedDist = normQ.length >= 7 ? 2 : 1;
    for (const w of words) {
      const dist = levenshteinDistance(normQ, w, maxAllowedDist);
      if (dist <= maxAllowedDist) {
        score = Math.max(score, 280 - dist * 50);
        break;
      }
    }
  }

  if (score === 0 && normQ.length >= 5 && !SEARCH_STOPWORDS.has(normQ) && overview.includes(normQ)) {
    score = 35;
  }

  if (score === 0) return 0;

  if (options?.prefer4k && (item.is4k || (item.tmdbId && FEATURED_4K_IDS.has(item.tmdbId)))) {
    score += 45;
  }

  // Prefer real, modern catalog titles with posters and synopses over obscure posterless shorts
  if (typeof item.poster === 'string' && item.poster.trim().length > 8) {
    score += 28;
  }
  if (overview.length >= 24) {
    score += 8;
  }
  const yearNum = Number.parseInt(String(item.year || ''), 10);
  if (Number.isFinite(yearNum) && yearNum >= 2023) {
    score += 16;
  } else if (Number.isFinite(yearNum) && yearNum >= 2015) {
    score += 10;
  }

  const numericRating = Number.parseFloat(String(item.rating || ''));
  if (Number.isFinite(numericRating) && numericRating > 0) {
    score += Math.min(12, Math.round(numericRating * 1.2));
  }

  return score;
}

function buildCanonicalSearchDedupeKey(item: CatalogMovie): string {
  const cleanTitle = normalizeSearchText(
    String(item.title || '')
      .replace(/\s*\[[^\]]+\]\s*/g, ' ')
      .replace(/\s*\((?:19|20)\d{2}\)\s*$/g, '')
      .trim()
  );
  const yearMatch = String(item.year || '').match(/\b((?:19|20)\d{2})\b/);
  const yearPart = yearMatch ? yearMatch[1] : '';
  if (cleanTitle) {
    return yearPart ? `title:${cleanTitle}:${yearPart}` : `title:${cleanTitle}`;
  }
  return item.tmdbId ? `tmdb:${item.tmdbId}` : `id:${item.id}`;
}

function mergeDuplicateCatalogItem(primary: CatalogMovie, incoming: CatalogMovie): CatalogMovie {
  const mergedLanguages = Array.from(
    new Set([
      ...(Array.isArray(primary.languages) ? primary.languages : []),
      ...(Array.isArray(incoming.languages) ? incoming.languages : []),
    ])
  );
  return {
    ...primary,
    tmdbId: primary.tmdbId || incoming.tmdbId,
    poster: primary.poster || incoming.poster,
    backdrop: primary.backdrop || incoming.backdrop,
    overview: primary.overview || incoming.overview,
    rating: primary.rating || incoming.rating,
    year: /^\d{4}$/.test(String(primary.year || '')) ? primary.year : incoming.year || primary.year,
    movidyUrl: primary.movidyUrl || incoming.movidyUrl,
    gnulaUrl: primary.gnulaUrl || incoming.gnulaUrl,
    vestUrl: primary.vestUrl || incoming.vestUrl,
    directPlaybackUrl: primary.directPlaybackUrl || incoming.directPlaybackUrl,
    bingetrixUrl: primary.bingetrixUrl || incoming.bingetrixUrl,
    languages: mergedLanguages.length > 0 ? mergedLanguages : primary.languages,
  };
}

export function mergeAndRankCatalogResults(
  remoteItems: CatalogMovie[],
  localItems: CatalogMovie[],
  rawQuery: string,
  options?: {
    limit?: number;
    prefer4k?: boolean;
    minLocalScore?: number;
    expectedMediaType?: 'movie' | 'tv';
  }
): CatalogMovie[] {
  const limit = options?.limit ?? 12;
  const prefer4k = Boolean(options?.prefer4k);
  const minLocalScore = options?.minLocalScore ?? 35;
  const expectedMediaType = options?.expectedMediaType;

  const dedup = new Map<string, { item: CatalogMovie; score: number; fromRemote: boolean }>();
  const tmdbToCanonicalKey = new Map<number, string>();
  const bareTitleToCanonicalKey = new Map<string, string>();

  const upsert = (item: CatalogMovie, fromRemote: boolean) => {
    if (expectedMediaType) {
      const itemIsTv = item.mediaType === 'tv';
      if (expectedMediaType === 'tv' && !itemIsTv) return;
      if (expectedMediaType === 'movie' && itemIsTv) return;
    }

    const score = scoreCatalogItemForQuery(item, rawQuery, { prefer4k });
    if (!fromRemote && score < minLocalScore) return;

    const effectiveScore = fromRemote ? Math.max(score, 60) : score;
    const baseKey = buildCanonicalSearchDedupeKey(item);
    const bareTitleKey = baseKey.replace(/:\d{4}$/, '');

    let canonicalKey = baseKey;
    if (item.tmdbId && tmdbToCanonicalKey.has(item.tmdbId)) {
      canonicalKey = tmdbToCanonicalKey.get(item.tmdbId) || baseKey;
    } else if (dedup.has(baseKey)) {
      canonicalKey = baseKey;
    } else if (bareTitleKey.startsWith('title:') && bareTitleToCanonicalKey.has(bareTitleKey)) {
      const existingKey = bareTitleToCanonicalKey.get(bareTitleKey) || baseKey;
      const existing = dedup.get(existingKey);
      const existingYear = String(existing?.item.year || '').match(/\b((?:19|20)\d{2})\b/)?.[1] || '';
      const incomingYear = String(item.year || '').match(/\b((?:19|20)\d{2})\b/)?.[1] || '';
      // Merge when either item lacks a 4-digit year or both match the same release year
      if (!existingYear || !incomingYear || existingYear === incomingYear) {
        canonicalKey = existingKey;
      }
    }

    const prev = dedup.get(canonicalKey);
    if (!prev) {
      dedup.set(canonicalKey, { item, score: effectiveScore, fromRemote });
    } else if (effectiveScore > prev.score || (effectiveScore === prev.score && item.tmdbId && !prev.item.tmdbId)) {
      dedup.set(canonicalKey, {
        item: mergeDuplicateCatalogItem(item, prev.item),
        score: Math.max(effectiveScore, prev.score),
        fromRemote: prev.fromRemote || fromRemote,
      });
    } else {
      dedup.set(canonicalKey, {
        item: mergeDuplicateCatalogItem(prev.item, item),
        score: prev.score,
        fromRemote: prev.fromRemote || fromRemote,
      });
    }

    if (item.tmdbId) {
      tmdbToCanonicalKey.set(item.tmdbId, canonicalKey);
    }
    if (bareTitleKey.startsWith('title:') && !bareTitleToCanonicalKey.has(bareTitleKey)) {
      bareTitleToCanonicalKey.set(bareTitleKey, canonicalKey);
    }
  };

  for (const item of remoteItems) upsert(item, true);
  for (const item of localItems) upsert(item, false);

  return Array.from(dedup.values())
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.fromRemote !== b.fromRemote) return a.fromRemote ? -1 : 1;
      return 0;
    })
    .slice(0, limit)
    .map((entry) => entry.item);
}
