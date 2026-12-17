/**
 * @module shared/universalSearch
 * @description Unified query parser, typo/accent/alias matcher, availability classifier,
 * exact-match-first scorer, and lossless cross-catalog deduplicator shared by both
 * server search endpoints and frontend search surfaces.
 */

export type UniversalAvailabilityStatus = 'playable' | 'resolvable' | 'catalog_only';

export interface UniversalSearchableItem {
  id: string;
  tmdbId?: number;
  imdbId?: string;
  mediaType?: 'movie' | 'tv';
  title: string;
  originalTitle?: string;
  altTitle?: string;
  alternativeTitles?: string[];
  year: string;
  releaseDate?: string;
  rating: string;
  overview: string;
  poster: string;
  backdrop: string;
  movidyUrl?: string;
  gnulaUrl?: string;
  seriesMetroUrl?: string;
  vestUrl?: string;
  bingetrixUrl?: string;
  languages: string[];
  platform?: string;
  genres?: string[];
  seasonsCount?: number;
  addedAt?: number;
  is4k?: boolean;
  quality?: string;
  directPlaybackUrl?: string;
  xtreamProviderId?: string;
  xtreamSeriesId?: string;
  sourceTag?: string;
  popularity?: number;
  voteCount?: number;
  availabilityStatus?: UniversalAvailabilityStatus;
  playableSources?: string[];
  catalogSources?: string[];
}

export interface ParsedUniversalQuery {
  raw: string;
  cleanQuery: string;
  correctedQuery: string;
  normalizedQuery: string;
  compactQuery: string;
  fullNormalizedQuery: string;
  fullCompactQuery: string;
  explicitYear: number | null;
  imdbId: string | null;
  tmdbId: number | null;
  tokens: string[];
  meaningfulTokens: string[];
  aliases: string[];
}

const NORM_TEXT_CACHE_MAX = 2000;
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
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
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

const STRICT_TMDB_ID_PATTERNS = [
  /^(?:movie|tv|tmdb)[-_](?:[a-z]{2}-[A-Z]{2}-)?(\d{1,10})$/i,
  /^(?:es|en|fr|de|it|pt)-all-(?:movie|tv)-(\d{1,10})$/i,
  /^(?:movie|tv)-[a-z]{2}-[A-Z]{2}-all-(\d{1,10})$/i,
];

/**
 * Extracts a genuine numeric TMDB ID from a catalog item.
 * Never strips digits from non-TMDB IDs such as Movidy, Gnula, SeriesMetro, or Xtream IDs
 * (e.g. "prov-tv-vod-4k-12345", "movidy-in-time-2011", "gnula-23757").
 */
export function extractValidTmdbId(
  item?: { id?: string | number | null; tmdbId?: number | string | null } | null
): number {
  if (!item) return 0;
  const direct = Number(item.tmdbId);
  if (Number.isFinite(direct) && direct > 0) {
    return Math.trunc(direct);
  }
  const rawId = String(item.id ?? '').trim();
  if (!rawId) return 0;
  if (/^\d{1,10}$/.test(rawId)) {
    const parsed = Number(rawId);
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0;
  }
  for (const pattern of STRICT_TMDB_ID_PATTERNS) {
    const match = pattern.exec(rawId);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > 0) return Math.trunc(parsed);
    }
  }
  return 0;
}

/**
 * Optimal String Alignment (Damerau-Levenshtein) distance with optional early exit.
 * Treats adjacent character transpositions (e.g. "in tiem" -> "in time") as distance 1.
 */
export function damerauLevenshteinDistance(a: string, b: string, maxThreshold?: number): number {
  if (a === b) return 0;
  const alen = a.length;
  const blen = b.length;
  if (!alen) return blen;
  if (!blen) return alen;
  if (maxThreshold !== undefined && Math.abs(alen - blen) > maxThreshold) {
    return maxThreshold + 1;
  }

  let prevPrevRow = new Array<number>(blen + 1).fill(0);
  let prevRow = new Array<number>(blen + 1);
  let curRow = new Array<number>(blen + 1);
  for (let j = 0; j <= blen; j++) prevRow[j] = j;

  for (let i = 1; i <= alen; i++) {
    curRow[0] = i;
    let rowMin = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= blen; j++) {
      const cb = b.charCodeAt(j - 1);
      const cost = ca === cb ? 0 : 1;
      let val = Math.min(prevRow[j] + 1, curRow[j - 1] + 1, prevRow[j - 1] + cost);
      if (
        i > 1 &&
        j > 1 &&
        ca === b.charCodeAt(j - 2) &&
        a.charCodeAt(i - 2) === cb
      ) {
        val = Math.min(val, prevPrevRow[j - 2] + 1);
      }
      curRow[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (maxThreshold !== undefined && rowMin > maxThreshold) {
      return maxThreshold + 1;
    }
    const tmp = prevPrevRow;
    prevPrevRow = prevRow;
    prevRow = curRow;
    curRow = tmp;
  }
  return prevRow[blen];
}

export function levenshteinDistance(a: string, b: string, maxThreshold?: number): number {
  return damerauLevenshteinDistance(a, b, maxThreshold);
}

const COMMON_TYPO_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bintime\b/gi, 'in time'],
  [/\bin\s+tiem\b/gi, 'in time'],
  [/\bsipidr?e?r?\b/gi, 'spider'],
  [/\bspyderman\b/gi, 'spider man'],
  [/\bspidermon\b/gi, 'spider man'],
  [/\binterstelar\b/gi, 'interstellar'],
  [/\bincepcion\b/gi, 'inception'],
  [/\boppenhiemer\b/gi, 'oppenheimer'],
  [/\bbreakng\b/gi, 'breaking'],
  [/\bavater\b/gi, 'avatar'],
  [/\bavangers?\b/gi, 'avengers'],
  [/\bgladiador\b/gi, 'gladiator'],
  [/\bparasitos\b/gi, 'parasite'],
  [/\banilos\b/gi, 'anillos'],
];

export function correctUniversalSearchTypos(input: string): string {
  let out = String(input || '').trim();
  if (!out) return '';
  for (const [pattern, replacement] of COMMON_TYPO_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, ' ').trim();
}

export const SEARCH_ALIASES: Record<string, string[]> = {
  // Abbreviations & acronyms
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
  lotr: ['el senor de los anillos', 'the lord of the rings'],
  hp: ['harry potter'],
  spm: ['south park'],
  tlou: ['the last of us'],
  // Bidirectional localized ES/LATAM/EN/CAT film & series aliases
  'in time': ['el precio del manana'],
  'el precio del manana': ['in time'],
  'el padrino': ['the godfather'],
  'the godfather': ['el padrino'],
  'cadena perpetua': ['the shawshank redemption', 'suenos de fuga'],
  'the shawshank redemption': ['cadena perpetua'],
  'la jungla de cristal': ['die hard', 'duro de matar'],
  'die hard': ['la jungla de cristal'],
  'regreso al futuro': ['back to the future', 'volver al futuro'],
  'back to the future': ['regreso al futuro'],
  origen: ['inception', 'el origen'],
  inception: ['origen'],
  'el caballero oscuro': ['the dark knight', 'batman el caballero de la noche'],
  'the dark knight': ['el caballero oscuro'],
  'el viaje de chihiro': ['spirited away', 'sen to chihiro no kamikakushi'],
  'spirited away': ['el viaje de chihiro'],
  parasitos: ['parasite'],
  parasite: ['parasitos'],
  'la casa de papel': ['money heist'],
  'money heist': ['la casa de papel'],
  'juego de tronos': ['game of thrones'],
  'game of thrones': ['juego de tronos'],
  'los soprano': ['the sopranos'],
  'the sopranos': ['los soprano'],
  'el senor de los anillos': ['the lord of the rings'],
  'the lord of the rings': ['el senor de los anillos'],
  '12 hombres sin piedad': ['12 angry men', 'twelve angry men'],
  '12 angry men': ['12 hombres sin piedad'],
  'deadpool y lobezno': ['deadpool and wolverine', 'deadpool wolverine'],
  'deadpool and wolverine': ['deadpool y lobezno'],
  'deadpool wolverine': ['deadpool y lobezno', 'deadpool and wolverine'],
  'del reves 2': ['inside out 2', 'intensamente 2'],
  'inside out 2': ['del reves 2', 'intensamente 2'],
  'intensamente 2': ['inside out 2', 'del reves 2'],
  'dune parte dos': ['dune part two'],
  'dune part two': ['dune parte dos'],
  'el club de la lucha': ['fight club', 'el club de la pelea'],
  'fight club': ['el club de la lucha'],
  'pulp fiction': ['tiempos violentos'],
  'tiempos violentos': ['pulp fiction'],
  'la vida es bella': ['la vita e bella', 'life is beautiful'],
  'life is beautiful': ['la vida es bella'],
  'el silencio de los corderos': ['the silence of the lambs'],
  'the silence of the lambs': ['el silencio de los corderos'],
  'el indomable will hunting': ['good will hunting'],
  'good will hunting': ['el indomable will hunting'],
  'sonrisas y lagrimas': ['the sound of music'],
  'the sound of music': ['sonrisas y lagrimas'],
  'a todo gas': ['fast and furious', 'the fast and the furious'],
  'fast and furious': ['a todo gas'],
  'el resplandor': ['the shining'],
  'the shining': ['el resplandor'],
  'la naranja mecanica': ['a clockwork orange'],
  'a clockwork orange': ['la naranja mecanica'],
  'el show de truman': ['the truman show'],
  'the truman show': ['el show de truman'],
  'buscando a nemo': ['finding nemo'],
  'finding nemo': ['buscando a nemo'],
  'bola de drac': ['dragon ball'],
  'dragon ball': ['bola de drac'],
};

export function expandSearchQueryAliases(raw: string): string[] {
  const norm = normalizeSearchText(raw);
  if (!norm) return [];
  const direct = SEARCH_ALIASES[norm];
  if (direct) return [...direct];
  const corrected = normalizeSearchText(correctUniversalSearchTypos(raw));
  if (corrected && corrected !== norm && SEARCH_ALIASES[corrected]) {
    return [corrected, ...SEARCH_ALIASES[corrected]];
  }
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
  'the', 'of', 'in', 'on', 'at', 'to', 'and', 'or', 'is', 'for', 'with', 'a', 'an',
  'els', 'les', 'amb', 'per', 'i',
]);

function extractYearFromQuery(raw: string): { cleanText: string; year: number | null } {
  const maxAllowedYear = new Date().getUTCFullYear() + 2;
  const trimmed = raw.trim();

  // 1. Explicit parenthesized or bracketed year: "In Time (2011)" or "In Time [2011]"
  const parenMatch = trimmed.match(/^(.*?)[\(\[]\s*((?:19|20)\d{2})\s*[\)\]]\s*$/);
  if (parenMatch) {
    const candidateTitle = parenMatch[1].trim();
    const yr = Number.parseInt(parenMatch[2], 10);
    if (candidateTitle.length >= 2 && yr >= 1900 && yr <= maxAllowedYear) {
      return { cleanText: candidateTitle, year: yr };
    }
  }

  // 2. Trailing unparenthesized year after title: "In Time 2011"
  // Keep titles like "1917", "2012", "Blade Runner 2049" safe (2049 > maxAllowedYear)
  const trailingMatch = trimmed.match(/^(.+?)\s+((?:19|20)\d{2})$/);
  if (trailingMatch) {
    const candidateTitle = trailingMatch[1].trim();
    const yr = Number.parseInt(trailingMatch[2], 10);
    // Avoid stripping franchise numbers or years that are part of a well-known title like "Wonder Woman 1984"
    // by still returning fullNormalizedQuery in ParsedUniversalQuery for exact full-title checks.
    if (
      candidateTitle.length >= 2 &&
      /[a-zA-Z\u00C0-\u024F]/.test(candidateTitle) &&
      yr >= 1920 &&
      yr <= maxAllowedYear
    ) {
      return { cleanText: candidateTitle, year: yr };
    }
  }

  return { cleanText: trimmed, year: null };
}

export function parseUniversalSearchQuery(rawInput: string): ParsedUniversalQuery {
  const raw = String(rawInput || '').trim();
  const imdbMatch = raw.match(/\b(tt\d{6,10})\b/i);
  const imdbId = imdbMatch ? imdbMatch[1].toLowerCase() : null;

  const tmdbPrefixMatch = raw.match(/(?:^|\b)(?:tmdb|id)\s*[:#-]?\s*(\d{1,9})\b/i);
  const tmdbId = tmdbPrefixMatch ? Number.parseInt(tmdbPrefixMatch[1], 10) : null;

  const strippedIdText = raw
    .replace(/\btt\d{6,10}\b/gi, ' ')
    .replace(/(?:^|\b)(?:tmdb|id)\s*[:#-]?\s*\d{1,9}\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const { cleanText, year: explicitYear } = extractYearFromQuery(strippedIdText);
  const cleanQuery = cleanText || strippedIdText || raw;
  const correctedQuery = correctUniversalSearchTypos(cleanQuery) || cleanQuery;

  const normalizedQuery = normalizeSearchText(cleanQuery);
  const compactQuery = normalizedQuery.replace(/\s+/g, '');
  const fullNormalizedQuery = normalizeSearchText(strippedIdText || raw);
  const fullCompactQuery = fullNormalizedQuery.replace(/\s+/g, '');

  const tokens = normalizedQuery.split(' ').filter((t) => t.length >= 1);
  // CRITICAL FIX: For short 1-2 word titles like "In Time", "Up", "It", "Us",
  // keep short/stopword tokens so "In Time" does not collapse into just ["time"]!
  const filteredMeaningful = tokens.filter(
    (t) => !SEARCH_STOPWORDS.has(t) && (t.length >= 2 || /^\d+$/.test(t))
  );
  const meaningfulTokens =
    tokens.length <= 2
      ? tokens.filter((t) => t.length >= 2 || /^\d+$/.test(t))
      : filteredMeaningful.length > 0
      ? filteredMeaningful
      : tokens;

  const aliasSet = new Set<string>();
  for (const a of expandSearchQueryAliases(cleanQuery)) aliasSet.add(a);
  if (correctedQuery.toLowerCase() !== cleanQuery.toLowerCase()) {
    aliasSet.add(correctedQuery);
    for (const a of expandSearchQueryAliases(correctedQuery)) aliasSet.add(a);
  }
  if (fullNormalizedQuery && fullNormalizedQuery !== normalizedQuery) {
    for (const a of expandSearchQueryAliases(fullNormalizedQuery)) aliasSet.add(a);
  }

  return {
    raw,
    cleanQuery,
    correctedQuery,
    normalizedQuery,
    compactQuery,
    fullNormalizedQuery,
    fullCompactQuery,
    explicitYear,
    imdbId,
    tmdbId: Number.isSafeInteger(tmdbId) && (tmdbId ?? 0) > 0 ? tmdbId : null,
    tokens,
    meaningfulTokens,
    aliases: Array.from(aliasSet),
  };
}

export function extractItemYearNumber(year?: string | null, releaseDate?: string | null): number | null {
  const fromYear = String(year || '').match(/\b((?:19|20)\d{2})\b/);
  if (fromYear) return Number.parseInt(fromYear[1], 10);
  const fromDate = String(releaseDate || '').match(/^((?:19|20)\d{2})\b/);
  if (fromDate) return Number.parseInt(fromDate[1], 10);
  return null;
}

export function classifyCatalogAvailability(
  item: Partial<UniversalSearchableItem>
): {
  availabilityStatus: UniversalAvailabilityStatus;
  playableSources: string[];
  catalogSources: string[];
} {
  const playableSet = new Set<string>(
    Array.isArray(item.playableSources) ? item.playableSources.filter(Boolean) : []
  );
  const catalogSet = new Set<string>(
    Array.isArray(item.catalogSources) ? item.catalogSources.filter(Boolean) : []
  );

  if (item.directPlaybackUrl && item.directPlaybackUrl.trim().length > 4) {
    playableSet.add(item.platform || item.sourceTag || 'direct');
  }
  // A catalog page or series identifier still needs source resolution.
  if (item.movidyUrl) catalogSet.add('movidy');
  if (item.gnulaUrl) catalogSet.add('gnula');
  if (item.seriesMetroUrl) catalogSet.add('seriesmetro');
  if (item.vestUrl) catalogSet.add('vest');
  if (item.bingetrixUrl) catalogSet.add('bingetrix');
  if (item.platform === 'Proveedor VOD autorizado') catalogSet.add('authorized-vod');
  const hasResolver = Boolean(item.movidyUrl || item.gnulaUrl || item.seriesMetroUrl ||
    item.vestUrl || (item.xtreamProviderId && item.xtreamSeriesId));

  if (item.tmdbId && Number(item.tmdbId) > 0) catalogSet.add('tmdb');
  if (item.imdbId) catalogSet.add('imdb');
  if (item.platform) catalogSet.add(item.platform.toLowerCase());
  for (const ps of playableSet) catalogSet.add(ps);

  const playableSources = Array.from(playableSet);
  const catalogSources = Array.from(catalogSet);

  if (playableSources.length > 0 || item.availabilityStatus === 'playable') {
    return {
      availabilityStatus: 'playable',
      playableSources,
      catalogSources,
    };
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const releaseIso = typeof item.releaseDate === 'string' ? item.releaseDate.trim() : '';
  const isFutureUnreleased = /^\d{4}-\d{2}-\d{2}$/.test(releaseIso) && releaseIso > todayIso;

  if (!isFutureUnreleased && (hasResolver || Boolean(item.tmdbId && Number(item.tmdbId) > 0) || Boolean(item.imdbId))) {
    return {
      availabilityStatus: 'resolvable',
      playableSources,
      catalogSources,
    };
  }

  return {
    availabilityStatus: 'catalog_only',
    playableSources,
    catalogSources,
  };
}

function tokenMatchesFuzzy(queryToken: string, candidateToken: string): boolean {
  if (queryToken === candidateToken) return true;
  if (queryToken.length >= 3 && candidateToken.startsWith(queryToken)) return true;
  if (queryToken.length >= 4 && candidateToken.includes(queryToken)) return true;
  if (queryToken.length >= 4 && candidateToken.length >= 4) {
    const maxDist = queryToken.length >= 7 ? 2 : 1;
    if (Math.abs(queryToken.length - candidateToken.length) <= maxDist) {
      return damerauLevenshteinDistance(queryToken, candidateToken, maxDist) <= maxDist;
    }
  }
  return false;
}

function scoreSingleQueryAgainstCandidates(
  candidates: string[],
  normQ: string,
  compactQ: string,
  qTokens: string[],
  meaningfulTokens: string[]
): number {
  if (!normQ || !compactQ) return 0;

  let best = 0;

  for (let idx = 0; idx < candidates.length; idx++) {
    const cand = candidates[idx];
    if (!cand) continue;
    const candCompact = cand.replace(/\s+/g, '');
    const isPrimary = idx === 0;
    const primaryBias = isPrimary ? 20 : 0;

    if (cand === normQ) {
      best = Math.max(best, 1200 + primaryBias);
      continue;
    }
    if (compactQ.length >= 2 && candCompact === compactQ) {
      best = Math.max(best, 1080 + primaryBias);
      continue;
    }
    if (cand.startsWith(`${normQ} `) || (normQ.length >= 3 && cand.startsWith(normQ))) {
      const lengthPenalty = Math.min(80, Math.max(0, cand.length - normQ.length) * 2);
      best = Math.max(best, 780 + primaryBias - lengthPenalty);
      continue;
    }
    if (normQ.length >= 3 && (cand.includes(` ${normQ} `) || cand.endsWith(` ${normQ}`))) {
      best = Math.max(best, 620 + primaryBias);
      continue;
    }
    if (normQ.length >= 3 && cand.includes(normQ)) {
      best = Math.max(best, 540 + primaryBias);
      continue;
    }
    if (compactQ.length >= 4 && candCompact.includes(compactQ)) {
      best = Math.max(best, 480 + primaryBias);
      continue;
    }

    // Full-title compact typo match (e.g., "in tiem" -> "intiem" vs "intime", "interstelar" -> "interstellar")
    if (compactQ.length >= 4 && candCompact.length >= 4) {
      const maxCompactDist = compactQ.length >= 8 ? 2 : 1;
      if (Math.abs(compactQ.length - candCompact.length) <= maxCompactDist) {
        const dist = damerauLevenshteinDistance(compactQ, candCompact, maxCompactDist);
        if (dist <= maxCompactDist) {
          best = Math.max(best, 640 - dist * 90 + primaryBias);
          continue;
        }
      }
    }

    const candWords = cand.split(' ').filter(Boolean);
    if (meaningfulTokens.length > 0 && candWords.length > 0) {
      // Require exact or fuzzy token coverage
      const allTokensMatched = meaningfulTokens.every((qt) =>
        candWords.some((cw) => tokenMatchesFuzzy(qt, cw))
      );
      if (allTokensMatched) {
        const allExact = meaningfulTokens.every((qt) => candWords.includes(qt));
        const wordDiff = Math.abs(candWords.length - qTokens.length);
        const closeness = Math.max(0, 80 - wordDiff * 14);
        best = Math.max(best, (allExact ? 460 : 390) + closeness + primaryBias);
        continue;
      }

      if (meaningfulTokens.length >= 2) {
        const matchedCount = meaningfulTokens.filter((qt) =>
          candWords.some((cw) => tokenMatchesFuzzy(qt, cw))
        ).length;
        const ratio = matchedCount / meaningfulTokens.length;
        if (ratio >= 0.65) {
          best = Math.max(best, Math.round(ratio * 240) + primaryBias);
        }
      }
    }

    // Single-word typo fallback against individual words of the title
    if (normQ.length >= 4 && !normQ.includes(' ')) {
      const maxWordDist = normQ.length >= 7 ? 2 : 1;
      for (const w of candWords) {
        if (w.length < 4) continue;
        const dist = damerauLevenshteinDistance(normQ, w, maxWordDist);
        if (dist <= maxWordDist) {
          best = Math.max(best, 340 - dist * 60 + primaryBias);
          break;
        }
      }
    }
  }

  return best;
}

export function scoreUniversalCatalogItem(
  item: Pick<
    UniversalSearchableItem,
    | 'title'
    | 'originalTitle'
    | 'altTitle'
    | 'alternativeTitles'
    | 'overview'
    | 'rating'
    | 'is4k'
    | 'tmdbId'
    | 'imdbId'
    | 'year'
    | 'releaseDate'
    | 'availabilityStatus'
    | 'directPlaybackUrl'
    | 'movidyUrl'
    | 'gnulaUrl'
    | 'vestUrl'
    | 'xtreamProviderId'
    | 'xtreamSeriesId'
    | 'platform'
    | 'playableSources'
    | 'catalogSources'
  > & { poster?: string; popularity?: number; voteCount?: number },
  queryOrParsed: string | ParsedUniversalQuery,
  options?: { prefer4k?: boolean }
): number {
  const parsed =
    typeof queryOrParsed === 'string'
      ? parseUniversalSearchQuery(queryOrParsed)
      : queryOrParsed;

  // 1. Direct IMDb ID or TMDB ID match always wins immediately
  if (parsed.imdbId && item.imdbId && item.imdbId.toLowerCase() === parsed.imdbId) {
    return 2600;
  }
  if (parsed.tmdbId && item.tmdbId && Number(item.tmdbId) === parsed.tmdbId) {
    return 2600;
  }

  if (!parsed.normalizedQuery && !parsed.fullNormalizedQuery) return 0;

  const rawTitleCandidates = [
    item.title,
    item.originalTitle,
    item.altTitle,
    ...(Array.isArray(item.alternativeTitles) ? item.alternativeTitles : []),
  ]
    .map((t) => normalizeSearchText(String(t || '')))
    .filter(Boolean);
  const candidates = Array.from(new Set(rawTitleCandidates));

  let score = scoreSingleQueryAgainstCandidates(
    candidates,
    parsed.normalizedQuery,
    parsed.compactQuery,
    parsed.tokens,
    parsed.meaningfulTokens
  );

  // Also check full query (preserving year if year is actually part of title like "Wonder Woman 1984")
  let matchedFullTitleWithYear = false;
  if (parsed.fullNormalizedQuery && parsed.fullNormalizedQuery !== parsed.normalizedQuery) {
    const fullTokens = parsed.fullNormalizedQuery.split(' ').filter(Boolean);
    const fullScore = scoreSingleQueryAgainstCandidates(
      candidates,
      parsed.fullNormalizedQuery,
      parsed.fullCompactQuery,
      fullTokens,
      fullTokens
    );
    if (fullScore > score) {
      score = fullScore;
      matchedFullTitleWithYear = true;
    }
  }

  // Check typo-corrected query and localized/acronym aliases
  for (const alias of parsed.aliases) {
    const aliasNorm = normalizeSearchText(alias);
    if (!aliasNorm || aliasNorm === parsed.normalizedQuery) continue;
    const aliasCompact = aliasNorm.replace(/\s+/g, '');
    const aliasTokens = aliasNorm.split(' ').filter(Boolean);
    const aliasMeaningful =
      aliasTokens.length <= 2
        ? aliasTokens
        : aliasTokens.filter((t) => !SEARCH_STOPWORDS.has(t) && t.length >= 2);
    const aliasScore = scoreSingleQueryAgainstCandidates(
      candidates,
      aliasNorm,
      aliasCompact,
      aliasTokens,
      aliasMeaningful.length > 0 ? aliasMeaningful : aliasTokens
    );
    if (aliasScore > 0) {
      score = Math.max(score, Math.round(aliasScore * 0.96));
    }
  }

  const overview = normalizeSearchText(item.overview || '');
  if (
    score === 0 &&
    parsed.normalizedQuery.length >= 5 &&
    !SEARCH_STOPWORDS.has(parsed.normalizedQuery) &&
    overview.includes(parsed.normalizedQuery)
  ) {
    score = 45;
  }

  if (score === 0) return 0;

  // Explicit year boost / mismatch adjustment (when user typed "In Time (2011)" or "In Time 2011")
  const itemYear = extractItemYearNumber(item.year, item.releaseDate);
  if (parsed.explicitYear !== null && !matchedFullTitleWithYear) {
    if (itemYear === parsed.explicitYear) {
      score += 420;
    } else if (itemYear !== null && Math.abs(itemYear - parsed.explicitYear) === 1) {
      score += 120;
    } else if (itemYear !== null) {
      score = Math.max(10, score - 260);
    }
  }

  if (options?.prefer4k && (item.is4k || (item.tmdbId && FEATURED_4K_IDS.has(item.tmdbId)))) {
    score += 40;
  }

  // Subtle quality/completeness tie-breakers (kept strictly small so exact matches ALWAYS win)
  if (typeof item.poster === 'string' && item.poster.trim().length > 8) {
    score += 24;
  }
  if (overview.length >= 24) {
    score += 6;
  }

  const availability = classifyCatalogAvailability(item);
  if (availability.availabilityStatus === 'playable') {
    score += 32;
  } else if (availability.availabilityStatus === 'resolvable') {
    score += 10;
  }

  const numericRating = Number.parseFloat(String(item.rating || ''));
  if (Number.isFinite(numericRating) && numericRating > 0) {
    score += Math.min(10, Math.round(numericRating));
  }

  const popSignal = Number(item.voteCount || 0) + Number(item.popularity || 0);
  if (popSignal > 0) {
    score += Math.min(18, Math.round(Math.log10(popSignal + 1) * 5));
  }

  const rawTitleStr = String(item.title || '');
  if (
    (rawTitleStr.match(/\./g) || []).length >= 3 &&
    /\b(?:2160p|1080p|720p|bluray|bdrip|web-?dl|x265|x264|hevc|hdr|dts|multi)\b/i.test(rawTitleStr)
  ) {
    score = Math.max(10, score - 70);
  }

  return score;
}

const LEADING_DECORATED_PREFIX_RE =
  /^\s*(?:\[[^\]]{1,24}\]|\|[^|]{1,22}\||(?:[A-Z]{2,5}(?:-[A-Z0-9]{1,8})?\s*[|:\-–]+\s*(?:\d{1,3}\.\s*)?))+\s*/;

export function stripSearchTitleDecorations(raw: string): string {
  let working = String(raw || '').trim();
  if (!working) return '';
  for (let i = 0; i < 3; i++) {
    const next = working
      .replace(LEADING_DECORATED_PREFIX_RE, '')
      .replace(/\s*\((?:19|20)\d{2}\)\s*$/g, '')
      .trim();
    if (!next || next === working) break;
    working = next;
  }
  return working;
}

export function buildCanonicalSearchDedupeKey(item: Pick<UniversalSearchableItem, 'id' | 'tmdbId' | 'imdbId' | 'mediaType' | 'title' | 'year' | 'releaseDate'>): string {
  const mediaPrefix = item.mediaType === 'tv' ? 'tv' : 'movie';
  const cleanTitle = normalizeSearchText(
    stripSearchTitleDecorations(String(item.title || ''))
      .replace(/\s*\[[^\]]+\]\s*/g, ' ')
      .trim()
  );
  const yearNum = extractItemYearNumber(item.year, item.releaseDate);
  if (cleanTitle) {
    return yearNum ? `${mediaPrefix}:title:${cleanTitle}:${yearNum}` : `${mediaPrefix}:title:${cleanTitle}`;
  }
  if (item.tmdbId) return `${mediaPrefix}:tmdb:${item.tmdbId}`;
  if (item.imdbId) return `${mediaPrefix}:imdb:${item.imdbId.toLowerCase()}`;
  return `${mediaPrefix}:id:${item.id}`;
}

export function mergeDuplicateUniversalItem<T extends UniversalSearchableItem>(
  primary: T,
  incoming: T
): T {
  const mergedLanguages = Array.from(
    new Set([
      ...(Array.isArray(primary.languages) ? primary.languages : []),
      ...(Array.isArray(incoming.languages) ? incoming.languages : []),
    ])
  ).filter(Boolean);

  const altTitleSet = new Set<string>(
    [
      primary.altTitle,
      incoming.altTitle,
      ...(Array.isArray(primary.alternativeTitles) ? primary.alternativeTitles : []),
      ...(Array.isArray(incoming.alternativeTitles) ? incoming.alternativeTitles : []),
      incoming.title && normalizeSearchText(incoming.title) !== normalizeSearchText(primary.title)
        ? incoming.title
        : undefined,
      incoming.originalTitle &&
      normalizeSearchText(incoming.originalTitle) !== normalizeSearchText(primary.title)
        ? incoming.originalTitle
        : undefined,
    ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
  );
  const alternativeTitles = Array.from(altTitleSet);

  const primaryCleanTitle = stripSearchTitleDecorations(primary.title);
  const incomingCleanTitle = stripSearchTitleDecorations(incoming.title);
  const preferredTitle =
    /^[\[\|]/.test(String(primary.title || '').trim()) &&
    incomingCleanTitle &&
    !/^[\[\|]/.test(String(incoming.title || '').trim())
      ? incomingCleanTitle
      : primaryCleanTitle || primary.title;

  const mergedBase: T = {
    ...primary,
    title: preferredTitle,
    tmdbId: primary.tmdbId || incoming.tmdbId,
    imdbId: primary.imdbId || incoming.imdbId,
    originalTitle: primary.originalTitle || incoming.originalTitle,
    altTitle: primary.altTitle || incoming.altTitle || alternativeTitles[0],
    alternativeTitles: alternativeTitles.length > 0 ? alternativeTitles : undefined,
    poster: primary.poster || incoming.poster,
    backdrop: primary.backdrop || incoming.backdrop,
    overview:
      (primary.overview?.length || 0) >= (incoming.overview?.length || 0)
        ? primary.overview || incoming.overview
        : incoming.overview,
    rating: primary.rating || incoming.rating,
    year: /^\d{4}$/.test(String(primary.year || ''))
      ? primary.year
      : /^\d{4}$/.test(String(incoming.year || ''))
      ? incoming.year
      : primary.year || incoming.year,
    releaseDate: primary.releaseDate || incoming.releaseDate,
    movidyUrl: primary.movidyUrl || incoming.movidyUrl,
    seriesMetroUrl: primary.seriesMetroUrl || incoming.seriesMetroUrl,
    gnulaUrl: primary.gnulaUrl || incoming.gnulaUrl,
    vestUrl: primary.vestUrl || incoming.vestUrl,
    directPlaybackUrl: primary.directPlaybackUrl || incoming.directPlaybackUrl,
    bingetrixUrl: primary.bingetrixUrl || incoming.bingetrixUrl,
    xtreamProviderId: primary.xtreamProviderId || incoming.xtreamProviderId,
    xtreamSeriesId: primary.xtreamSeriesId || incoming.xtreamSeriesId,
    is4k: Boolean(primary.is4k || incoming.is4k),
    quality: primary.is4k || incoming.is4k ? '4K UHD' : primary.quality || incoming.quality,
    platform: primary.platform || incoming.platform,
    sourceTag: primary.sourceTag || incoming.sourceTag,
    genres:
      Array.isArray(primary.genres) && primary.genres.length > 0
        ? primary.genres
        : incoming.genres,
    seasonsCount: primary.seasonsCount || incoming.seasonsCount,
    popularity: Math.max(Number(primary.popularity || 0), Number(incoming.popularity || 0)) || undefined,
    voteCount: Math.max(Number(primary.voteCount || 0), Number(incoming.voteCount || 0)) || undefined,
    languages: mergedLanguages.length > 0 ? mergedLanguages : primary.languages,
    playableSources: Array.from(
      new Set([
        ...(Array.isArray(primary.playableSources) ? primary.playableSources : []),
        ...(Array.isArray(incoming.playableSources) ? incoming.playableSources : []),
      ])
    ),
    catalogSources: Array.from(
      new Set([
        ...(Array.isArray(primary.catalogSources) ? primary.catalogSources : []),
        ...(Array.isArray(incoming.catalogSources) ? incoming.catalogSources : []),
      ])
    ),
  };

  const classified = classifyCatalogAvailability(mergedBase);
  return {
    ...mergedBase,
    availabilityStatus: classified.availabilityStatus,
    playableSources: classified.playableSources,
    catalogSources: classified.catalogSources,
  };
}

export function mergeAndRankUniversalItems<T extends UniversalSearchableItem>(
  remoteItems: readonly T[],
  localItems: readonly T[],
  rawQuery: string,
  options?: {
    limit?: number;
    prefer4k?: boolean;
    minLocalScore?: number;
    minRemoteScore?: number;
    expectedMediaType?: 'movie' | 'tv';
  }
): T[] {
  const limit = options?.limit ?? 18;
  const prefer4k = Boolean(options?.prefer4k);
  const minLocalScore = options?.minLocalScore ?? 35;
  const minRemoteScore = options?.minRemoteScore ?? 0;
  const expectedMediaType = options?.expectedMediaType;
  const parsed = parseUniversalSearchQuery(rawQuery);

  const dedup = new Map<string, { item: T; score: number; fromRemote: boolean }>();
  const tmdbToKey = new Map<string, string>();
  const imdbToKey = new Map<string, string>();
  const bareTitleToKey = new Map<string, string>();

  const registerTitleAliasesForKey = (item: T, canonicalKey: string) => {
    const mediaPrefix = item.mediaType === 'tv' ? 'tv' : 'movie';
    const allTitles = [
      item.title,
      item.originalTitle,
      item.altTitle,
      ...(Array.isArray(item.alternativeTitles) ? item.alternativeTitles : []),
    ]
      .flatMap((t) => {
        const raw = String(t || '').trim();
        if (!raw) return [];
        const stripped = stripSearchTitleDecorations(raw);
        return stripped && stripped !== raw ? [raw, stripped] : [raw];
      })
      .map((t) => normalizeSearchText(t))
      .filter(Boolean);
    for (const normTitle of allTitles) {
      const k = `${mediaPrefix}:title:${normTitle}`;
      if (!bareTitleToKey.has(k)) bareTitleToKey.set(k, canonicalKey);
      for (const alias of expandSearchQueryAliases(normTitle)) {
        const ak = `${mediaPrefix}:title:${normalizeSearchText(alias)}`;
        if (ak && !bareTitleToKey.has(ak)) bareTitleToKey.set(ak, canonicalKey);
      }
    }
  };

  const upsert = (rawItem: T, fromRemote: boolean) => {
    if (expectedMediaType) {
      const itemIsTv = rawItem.mediaType === 'tv';
      if (expectedMediaType === 'tv' && !itemIsTv) return;
      if (expectedMediaType === 'movie' && itemIsTv) return;
    }

    const classified = classifyCatalogAvailability(rawItem);
    const item: T = {
      ...rawItem,
      availabilityStatus: classified.availabilityStatus,
      playableSources: classified.playableSources,
      catalogSources: classified.catalogSources,
    };

    const score = scoreUniversalCatalogItem(item, parsed, { prefer4k });
    if (!fromRemote && score < minLocalScore) return;
    if (fromRemote && minRemoteScore > 0 && score < minRemoteScore) return;

    const effectiveScore = fromRemote ? Math.max(score, 50) : score;
    const mediaPrefix = item.mediaType === 'tv' ? 'tv' : 'movie';
    const baseKey = buildCanonicalSearchDedupeKey(item);
    const bareTitleKey = baseKey.replace(/:\d{4}$/, '');
    const tmdbKey = item.tmdbId ? `${mediaPrefix}:${item.tmdbId}` : '';
    const imdbKey = item.imdbId ? `${mediaPrefix}:${item.imdbId.toLowerCase()}` : '';

    let canonicalKey = baseKey;
    if (tmdbKey && tmdbToKey.has(tmdbKey)) {
      canonicalKey = tmdbToKey.get(tmdbKey) || baseKey;
    } else if (imdbKey && imdbToKey.has(imdbKey)) {
      canonicalKey = imdbToKey.get(imdbKey) || baseKey;
    } else if (dedup.has(baseKey)) {
      canonicalKey = baseKey;
    } else {
      // Check title/originalTitle/alias equivalence when years are compatible
      const incomingYear = extractItemYearNumber(item.year, item.releaseDate);
      const cleanIncomingTitle = stripSearchTitleDecorations(item.title || '');
      const cleanIncomingOrig = stripSearchTitleDecorations(item.originalTitle || '');
      const titleLookups = [
        bareTitleKey,
        cleanIncomingTitle ? `${mediaPrefix}:title:${normalizeSearchText(cleanIncomingTitle)}` : '',
        cleanIncomingOrig ? `${mediaPrefix}:title:${normalizeSearchText(cleanIncomingOrig)}` : '',
        item.originalTitle
          ? `${mediaPrefix}:title:${normalizeSearchText(item.originalTitle)}`
          : '',
        ...expandSearchQueryAliases(cleanIncomingTitle || item.title).map(
          (a) => `${mediaPrefix}:title:${normalizeSearchText(a)}`
        ),
      ].filter(Boolean);

      for (const lookupKey of titleLookups) {
        const existingKey = bareTitleToKey.get(lookupKey);
        if (!existingKey) continue;
        const existing = dedup.get(existingKey);
        if (!existing) continue;
        const existingYear = extractItemYearNumber(existing.item.year, existing.item.releaseDate);
        if (!existingYear || !incomingYear || Math.abs(existingYear - incomingYear) <= 1) {
          canonicalKey = existingKey;
          break;
        }
      }
    }

    const candidate = dedup.get(canonicalKey)?.item;
    if (candidate && (
      (item.tmdbId && candidate.tmdbId && item.tmdbId !== candidate.tmdbId) ||
      (item.imdbId && candidate.imdbId && item.imdbId.toLowerCase() !== candidate.imdbId.toLowerCase())
    )) {
      canonicalKey = `${baseKey}:tmdb:${item.tmdbId || ''}:imdb:${item.imdbId || ''}`;
    }
    const prev = dedup.get(canonicalKey);
    if (!prev) {
      dedup.set(canonicalKey, { item, score: effectiveScore, fromRemote });
    } else {
      const preferIncomingAsPrimary =
        effectiveScore > prev.score ||
        (effectiveScore === prev.score && Boolean(item.tmdbId) && !prev.item.tmdbId) ||
        (effectiveScore === prev.score && Boolean(item.poster) && !prev.item.poster);
      const mergedItem = preferIncomingAsPrimary
        ? mergeDuplicateUniversalItem(item, prev.item)
        : mergeDuplicateUniversalItem(prev.item, item);
      // Re-score the merged item because it may now have both ES+EN titles + availability
      const mergedScore = Math.max(
        prev.score,
        effectiveScore,
        scoreUniversalCatalogItem(mergedItem, parsed, { prefer4k })
      );
      dedup.set(canonicalKey, {
        item: mergedItem,
        score: mergedScore,
        fromRemote: prev.fromRemote || fromRemote,
      });
    }

    const currentEntry = dedup.get(canonicalKey);
    if (currentEntry) {
      if (currentEntry.item.tmdbId) {
        tmdbToKey.set(`${mediaPrefix}:${currentEntry.item.tmdbId}`, canonicalKey);
      }
      if (currentEntry.item.imdbId) {
        imdbToKey.set(`${mediaPrefix}:${currentEntry.item.imdbId.toLowerCase()}`, canonicalKey);
      }
      registerTitleAliasesForKey(currentEntry.item, canonicalKey);
    }
  };

  for (const item of remoteItems) upsert(item, true);
  for (const item of localItems) upsert(item, false);

  return Array.from(dedup.values())
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const aPlay = a.item.availabilityStatus === 'playable' ? 2 : a.item.availabilityStatus === 'resolvable' ? 1 : 0;
      const bPlay = b.item.availabilityStatus === 'playable' ? 2 : b.item.availabilityStatus === 'resolvable' ? 1 : 0;
      if (bPlay !== aPlay) return bPlay - aPlay;
      if (a.fromRemote !== b.fromRemote) return a.fromRemote ? -1 : 1;
      return 0;
    })
    .slice(0, limit)
    .map((entry) => entry.item);
}
