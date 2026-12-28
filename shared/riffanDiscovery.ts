/**
 * Natural-language catalog intent parser for Riffan Discovery.
 * Spanish and English queries resolve to structured filters without calling AI.
 */

export type DiscoveryAudioVariant = 'castellano' | 'latino' | 'spanish' | 'vose' | 'english';

export interface DiscoveryIntent {
  raw: string;
  normalized: string;
  language: 'es' | 'en';
  keywords: string[];
  genres: string[];
  moods: string[];
  yearFrom: number | null;
  yearTo: number | null;
  decade: number | null;
  maxRuntimeMin: number | null;
  minRuntimeMin: number | null;
  audio: DiscoveryAudioVariant | null;
  mediaType: 'movie' | 'tv' | 'all';
  structured: boolean;
  leftoverQuery: string;
}

const GENRE_ALIASES: Array<{ genre: string; patterns: RegExp[] }> = [
  { genre: 'Horror', patterns: [/\b(terror(?:es)?|horror|miedo|scary)\b/] },
  { genre: 'Thriller', patterns: [/\b(thrillers?|suspense|suspenso)\b/] },
  { genre: 'Action', patterns: [/\b(accion|action)\b/] },
  { genre: 'Comedy', patterns: [/\b(comedias?|comedy|risa|funny)\b/] },
  { genre: 'Drama', patterns: [/\b(drama)\b/] },
  { genre: 'Science Fiction', patterns: [/\b(ciencia ficcion|sci[\s-]?fi|science fiction)\b/] },
  { genre: 'Romance', patterns: [/\b(romance|romantica|romantico|romantic)\b/] },
  { genre: 'Animation', patterns: [/\b(animacion|animation|anime|dibujos)\b/] },
  { genre: 'Documentary', patterns: [/\b(documental|documentary)\b/] },
  { genre: 'Crime', patterns: [/\b(crimen|crime|policiac[oa]|noir)\b/] },
  { genre: 'Mystery', patterns: [/\b(misterio|mystery)\b/] },
  { genre: 'Adventure', patterns: [/\b(aventura|adventure)\b/] },
  { genre: 'Fantasy', patterns: [/\b(fantasia|fantasy)\b/] },
  { genre: 'Family', patterns: [/\b(familiar|family|infantil|kids)\b/] },
];

const MOOD_ALIASES: Array<{ mood: string; patterns: RegExp[] }> = [
  { mood: 'psychological', patterns: [/\b(psicologic[oa]s?|psychological)\b/] },
  { mood: 'twist', patterns: [/\b(giro final|plot twist|twist ending|final inesperado)\b/] },
  { mood: 'short', patterns: [/\b(cortas?|short films?|breve)\b/] },
];

const DECADE_WORDS: Record<string, number> = {
  ochenta: 1980,
  '80': 1980,
  '80s': 1980,
  noventa: 1990,
  '90': 1990,
  '90s': 1990,
  dosmil: 2000,
  '2000': 2000,
  '2000s': 2000,
};

export function normalizeDiscoveryText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectLanguage(normalized: string): 'es' | 'en' {
  if (/\b(the|and|with|under|minutes|short|horror movies)\b/.test(normalized)) return 'en';
  return 'es';
}

function parseDecade(normalized: string): { decade: number | null; yearFrom: number | null; yearTo: number | null } {
  const decadeMatch =
    normalized.match(/\b(?:los|las|anos|years?|decade)?\s*(ochenta|noventa|80s?|90s?|2000s?)\b/) ||
    normalized.match(/\b(19[5-9]0|20[0-2]0)s\b/);
  if (decadeMatch) {
    const token = decadeMatch[1];
    const decade = DECADE_WORDS[token] ?? (Number(token) >= 1950 ? Number(token) : null);
    if (decade) return { decade, yearFrom: decade, yearTo: decade + 9 };
  }
  const yearMatch = normalized.match(/\b(19[3-9]\d|20[0-2]\d)\b/);
  if (yearMatch) {
    const year = Number(yearMatch[1]);
    return { decade: null, yearFrom: year, yearTo: year };
  }
  return { decade: null, yearFrom: null, yearTo: null };
}

function parseRuntime(normalized: string): { maxRuntimeMin: number | null; minRuntimeMin: number | null } {
  const under = normalized.match(
    /\b(?:menos de|under|menos|max(?:imo)?|hasta|<)\s*(\d{2,3})\s*(?:minutos|mins?|minutes)?\b/,
  );
  if (under) return { maxRuntimeMin: Number(under[1]), minRuntimeMin: null };
  const over = normalized.match(/\b(?:mas de|over|min(?:imo)?|al menos|>)\s*(\d{2,3})\s*(?:minutos|mins?|minutes)?\b/);
  if (over) return { maxRuntimeMin: null, minRuntimeMin: Number(over[1]) };
  if (/\b(cortas?|short|breve)\b/.test(normalized)) return { maxRuntimeMin: 100, minRuntimeMin: null };
  if (/\b(largas?|epicas?|long)\b/.test(normalized)) return { maxRuntimeMin: null, minRuntimeMin: 140 };
  return { maxRuntimeMin: null, minRuntimeMin: null };
}

function parseAudio(normalized: string): DiscoveryAudioVariant | null {
  if (/\b(castellano|espanol de espana|es-es|espana)\b/.test(normalized)) return 'castellano';
  if (/\b(latino(?:americano)?|latinoamerica|es-419|es-mx|mexicano|mexico)\b/.test(normalized)) return 'latino';
  if (/\b(vose|subtitulad[oa]s?|original subtitulad)\b/.test(normalized)) return 'vose';
  if (/\b(ingles|english|version original|\bvo\b)\b/.test(normalized)) return 'english';
  if (/\b(en espanol|spanish|espanol|castellano latino)\b/.test(normalized)) return 'spanish';
  return null;
}

function parseMediaType(normalized: string): 'movie' | 'tv' | 'all' {
  if (/\b(serie|series|temporada|capitulo|show)\b/.test(normalized)) return 'tv';
  if (/\b(pelicula|peliculas|movie|movies|film|cine)\b/.test(normalized)) return 'movie';
  return 'all';
}

const STOPWORDS = new Set([
  'de', 'del', 'la', 'las', 'el', 'los', 'un', 'una', 'en', 'con', 'y', 'o', 'the', 'a', 'an', 'of', 'in',
  'on', 'for', 'to', 'and', 'or', 'pelicula', 'peliculas', 'movie', 'movies', 'serie', 'series', 'quiero',
  'ver', 'busca', 'buscar', 'find', 'show', 'me', 'algo', 'some', 'menos', 'mas', 'under', 'over',
  'minutos', 'minutes', 'mins', 'min', 'anos', 'years', 'espanol', 'spanish',
]);

export function parseDiscoveryQuery(raw: string): DiscoveryIntent {
  const trimmed = String(raw || '').trim();
  const normalized = normalizeDiscoveryText(trimmed);
  const language = detectLanguage(normalized);
  const genres = GENRE_ALIASES.filter((row) => row.patterns.some((p) => p.test(normalized))).map((row) => row.genre);
  const moods = MOOD_ALIASES.filter((row) => row.patterns.some((p) => p.test(normalized))).map((row) => row.mood);
  const { decade, yearFrom, yearTo } = parseDecade(normalized);
  const { maxRuntimeMin, minRuntimeMin } = parseRuntime(normalized);
  const audio = parseAudio(normalized);
  const mediaType = parseMediaType(normalized);

  let leftover = normalized;
  for (const row of GENRE_ALIASES) {
    for (const pattern of row.patterns) leftover = leftover.replace(pattern, ' ');
  }
  leftover = leftover
    .replace(/\b(?:los|las|anos|years?|decade)?\s*(?:ochenta|noventa|80s?|90s?|2000s?)\b/g, ' ')
    .replace(/\b(?:menos de|under|menos|max(?:imo)?|hasta|mas de|over|min(?:imo)?|al menos)\s*\d{2,3}\s*(?:minutos|mins?|minutes)?\b/g, ' ')
    .replace(/\b(castellano|latino(?:americano)?|latinoamerica|vose|subtitulad[oa]s?|ingles|english|espanol|spanish|cortas?|psicologic[oa]s?|giro final|plot twist|thrillers?)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const keywords = leftover.split(' ').filter((token) => token.length >= 3 && !STOPWORDS.has(token));
  const structured = Boolean(
    genres.length || moods.length || decade || yearFrom || maxRuntimeMin || minRuntimeMin || audio,
  );

  return {
    raw: trimmed,
    normalized,
    language,
    keywords,
    genres,
    moods,
    yearFrom,
    yearTo,
    decade,
    maxRuntimeMin,
    minRuntimeMin,
    audio,
    mediaType,
    structured,
    leftoverQuery: keywords.join(' '),
  };
}

export function inferGenresFromText(raw: string): string[] {
  const normalized = normalizeDiscoveryText(raw);
  return GENRE_ALIASES.filter((row) => row.patterns.some((pattern) => pattern.test(normalized))).map((row) => row.genre);
}

export function looksLikeDiscoveryQuery(raw: string): boolean {
  const intent = parseDiscoveryQuery(raw);
  if (intent.structured) return true;
  return intent.normalized.split(' ').filter(Boolean).length >= 4;
}

export function audioMatchesVariant(
  variant: DiscoveryAudioVariant | null,
  languages: string[] = [],
  audioTracks: string[] = [],
): { match: boolean; exact: boolean } {
  if (!variant) return { match: true, exact: false };
  const haystack = [...languages, ...audioTracks].map((value) => normalizeDiscoveryText(value)).join(' | ');
  if (!haystack) return { match: true, exact: false };

  const hasLatino = /\b(latino|latam|latinoamericano|es 419|es mx|mexican)\b/.test(haystack);
  const hasCastellano = /\b(castellano|es es|espana|spain)\b/.test(haystack);
  const hasSpanish = hasLatino || hasCastellano || /\b(espanol|spanish|spa|es)\b/.test(haystack);
  const hasVose = /\b(vose|subtitulad|subs)\b/.test(haystack);
  const hasEnglish = /\b(ingles|english|eng|en)\b/.test(haystack);

  if (variant === 'castellano') {
    if (hasCastellano) return { match: true, exact: true };
    if (hasLatino && !hasCastellano && !/\bespanol\b/.test(haystack)) return { match: false, exact: false };
    return { match: hasSpanish, exact: false };
  }
  if (variant === 'latino') {
    if (hasLatino) return { match: true, exact: true };
    if (hasCastellano && !hasLatino && !/\bespanol\b/.test(haystack)) return { match: false, exact: false };
    return { match: hasSpanish, exact: false };
  }
  if (variant === 'spanish') return { match: hasSpanish, exact: hasCastellano || hasLatino };
  if (variant === 'vose') return { match: hasVose || hasEnglish, exact: hasVose };
  return { match: hasEnglish || hasVose, exact: hasEnglish };
}

export function mergeDiscoveryIntent(base: DiscoveryIntent, extra: Partial<DiscoveryIntent>): DiscoveryIntent {
  return {
    ...base,
    genres: extra.genres?.length ? Array.from(new Set([...base.genres, ...extra.genres])) : base.genres,
    moods: extra.moods?.length ? Array.from(new Set([...base.moods, ...extra.moods])) : base.moods,
    yearFrom: extra.yearFrom ?? base.yearFrom,
    yearTo: extra.yearTo ?? base.yearTo,
    decade: extra.decade ?? base.decade,
    maxRuntimeMin: extra.maxRuntimeMin ?? base.maxRuntimeMin,
    minRuntimeMin: extra.minRuntimeMin ?? base.minRuntimeMin,
    audio: extra.audio ?? base.audio,
    mediaType: extra.mediaType && extra.mediaType !== 'all' ? extra.mediaType : base.mediaType,
    keywords: extra.keywords?.length ? extra.keywords : base.keywords,
    leftoverQuery: extra.leftoverQuery || base.leftoverQuery,
    structured: true,
  };
}
