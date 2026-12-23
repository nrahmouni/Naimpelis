export type CineStudioSourceFailureCode =
  | 'unreleased'
  | 'no_sources_found'
  | 'all_servers_unhealthy'
  | 'duration_unreadable'
  | 'probe_timeout'
  | 'wrong_title_rejected'
  | 'upstream_error';

export interface CineStudioSourceOption {
  id: string;
  label: string;
  providerId?: string;
  providerName?: string;
  lang: string;
  quality?: string;
  streamUrl: string;
  sourceUrl?: string;
  pageUrl?: string;
  resolverType?: string;
  headers?: Record<string, string>;
  healthy?: boolean;
}

export interface CineStudioSourceDiagnostic {
  failureCode?: CineStudioSourceFailureCode;
  failureReason?: string;
  unreleased?: boolean;
  releaseDate?: string;
  triedLanguages: string[];
  triedServersCount: number;
  upstreamError?: string;
}

export interface CinemaExtractQueryInput {
  title: string;
  origTitle?: string;
  year?: string;
  tmdbId?: number | string;
  catalogId?: string;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  preferLang?: string;
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
  directUrl?: string;
  url?: string;
  resolverType?: string;
  directOnly?: boolean;
  force?: boolean;
}

const NON_TMDB_CATALOG_PREFIX = /^(?:prov-|xtream-|shark-|belix-|m3u-|local-|iptv-)/i;

/**
 * Extracts a verified positive numeric TMDB ID without mistaking provider/Xtream
 * stream IDs (e.g. "prov-mov-shark-pro-9912") for a TMDB movie ID.
 */
export function extractSafeTmdbId(
  rawTmdbId?: unknown,
  rawCatalogId?: unknown
): number | undefined {
  const parseDirectNumeric = (val: unknown): number | undefined => {
    if (typeof val === 'number' && Number.isInteger(val) && val > 0 && val < 100_000_000) {
      return val;
    }
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (/^\d{1,8}$/.test(trimmed)) {
        const num = Number(trimmed);
        return num > 0 ? num : undefined;
      }
    }
    return undefined;
  };

  const fromTmdb = parseDirectNumeric(rawTmdbId);
  if (fromTmdb) return fromTmdb;

  const tryTaggedTmdbString = (val: unknown): number | undefined => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    if (!trimmed || NON_TMDB_CATALOG_PREFIX.test(trimmed)) return undefined;
    const taggedMatch = trimmed.match(
      /(?:^|[-_:])(?:tmdb|movie|tv)[-_:](\d{1,8})$/i
    );
    if (!taggedMatch) return undefined;
    const num = Number(taggedMatch[1]);
    return Number.isInteger(num) && num > 0 ? num : undefined;
  };

  return tryTaggedTmdbString(rawTmdbId) ?? tryTaggedTmdbString(rawCatalogId);
}

export function extractYearDigits(value?: string | number | null): number | null {
  if (value === null || value === undefined) return null;
  const match = String(value).match(/\b(19\d{2}|20\d{2}|21\d{2})\b/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isInteger(num) && num >= 1900 && num <= 2100 ? num : null;
}

export function normalizeMovieTitleForIdentity(title: string): string {
  return String(title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s*[\(\[]\s*(?:19|20|21)\d{2}\s*[\)\]]\s*/g, ' ')
    .replace(/\s*·\s*T\d+E\d+$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const IDENTITY_STOPWORDS = new Set([
  'the',
  'a',
  'an',
  'la',
  'el',
  'los',
  'las',
  'lo',
  'un',
  'una',
  'unos',
  'unas',
  'de',
  'del',
  'of',
  'l',
  'le',
  'les',
  'du',
  'des',
]);

function significantTokens(normalized: string): string[] {
  const all = normalized.split(' ').filter(Boolean);
  const filtered = all.filter((tok) => tok.length > 1 && !IDENTITY_STOPWORDS.has(tok));
  return filtered.length > 0 ? filtered : all;
}

function titlesStronglyMatch(expectedRaw: string, candidateRaw: string): boolean {
  const expNorm = normalizeMovieTitleForIdentity(expectedRaw);
  const candNorm = normalizeMovieTitleForIdentity(candidateRaw);
  if (!expNorm || !candNorm) return false;
  if (expNorm === candNorm) return true;

  const expTokens = significantTokens(expNorm);
  const candTokens = significantTokens(candNorm);
  if (expTokens.length === 0 || candTokens.length === 0) return false;

  const candSet = new Set(candTokens);
  const expSet = new Set(expTokens);
  let overlapExp = 0;
  for (const tok of expTokens) {
    if (candSet.has(tok)) overlapExp += 1;
  }
  let overlapCand = 0;
  for (const tok of candTokens) {
    if (expSet.has(tok)) overlapCand += 1;
  }

  const expRatio = overlapExp / expTokens.length;
  const candRatio = overlapCand / candTokens.length;
  return expRatio >= 0.75 && candRatio >= 0.6;
}

/**
 * Prevents confusing different movies with similar titles across years
 * (e.g. "La Odisea (2026)" vs "The Odyssey (1997)" or "L'Odyssee (2016)").
 */
export function isStrictTitleYearMatch(opts: {
  candidateTitle?: string;
  candidateOriginalTitle?: string;
  candidateReleaseDate?: string | number | null;
  expectedTitle: string;
  expectedOrigTitle?: string;
  expectedYear?: string | number | null;
}): boolean {
  const expectedYearNum = extractYearDigits(opts.expectedYear);
  const candidateYearNum = extractYearDigits(opts.candidateReleaseDate);

  if (expectedYearNum !== null) {
    if (candidateYearNum === null) return false;
    if (Math.abs(candidateYearNum - expectedYearNum) > 1) return false;
  }

  const expectedTitles = [opts.expectedTitle, opts.expectedOrigTitle].filter(
    (v): v is string => typeof v === 'string' && v.trim().length > 0
  );
  const candidateTitles = [opts.candidateTitle, opts.candidateOriginalTitle].filter(
    (v): v is string => typeof v === 'string' && v.trim().length > 0
  );

  if (expectedTitles.length === 0 || candidateTitles.length === 0) return false;

  for (const exp of expectedTitles) {
    for (const cand of candidateTitles) {
      if (titlesStronglyMatch(exp, cand)) return true;
    }
  }
  return false;
}

export function normalizePreferLangCode(lang?: string): 'ES' | 'LAT' | 'VOSE' | 'EN' {
  const up = String(lang || 'ES').trim().toUpperCase();
  if (up === 'LAT' || up === 'LATINO' || up === 'ES-MX') return 'LAT';
  if (up === 'VOSE' || up === 'SUB' || up === 'SUBTITULADO') return 'VOSE';
  if (up === 'EN' || up === 'ENG' || up === 'ENGLISH' || up === 'VO') return 'EN';
  return 'ES';
}

export function getCompatibleFallbackLanguages(
  preferLang?: string
): Array<'ES' | 'LAT' | 'VOSE' | 'EN'> {
  const primary = normalizePreferLangCode(preferLang);
  if (primary === 'LAT') return ['LAT', 'ES', 'VOSE', 'EN'];
  if (primary === 'VOSE') return ['VOSE', 'ES', 'LAT', 'EN'];
  if (primary === 'EN') return ['EN', 'VOSE', 'ES', 'LAT'];
  return ['ES', 'LAT', 'VOSE', 'EN'];
}

/**
 * Mirrors Cinema of RiffanTV's `/api/extract/stream` query builder (`src/utils/movieRequest.ts`)
 * so CineStudio Pro invokes the exact same extraction & multi-provider engine.
 */
export function buildCinemaExtractQueryParams(
  input: CinemaExtractQueryInput
): URLSearchParams {
  const isSeries = input.mediaType === 'tv';
  const qs = new URLSearchParams();
  qs.set('mediaType', isSeries ? 'tv' : 'movie');
  qs.set('preferLang', normalizePreferLangCode(input.preferLang));

  const safeTmdbId = extractSafeTmdbId(input.tmdbId, input.catalogId);
  if (safeTmdbId) {
    qs.set('tmdbId', String(safeTmdbId));
  }

  const primaryUrl = String(
    input.url || input.movidyUrl || input.gnulaUrl || input.vestUrl || ''
  ).trim();
  if (primaryUrl) qs.set('url', primaryUrl);

  const directUrl = String(input.directUrl || '').trim();
  if (directUrl) qs.set('directUrl', directUrl);

  const movidyUrl = String(input.movidyUrl || '').trim();
  if (movidyUrl) qs.set('movidyUrl', movidyUrl);

  const gnulaUrl = String(input.gnulaUrl || '').trim();
  if (gnulaUrl) qs.set('gnulaUrl', gnulaUrl);

  const vestUrl = String(input.vestUrl || '').trim();
  if (vestUrl) qs.set('vestUrl', vestUrl);

  const title = String(input.title || '').trim();
  if (title) qs.set('title', title);

  const origTitle = String(input.origTitle || '').trim();
  if (origTitle) qs.set('origTitle', origTitle);

  const year = String(input.year || '').trim();
  if (year) qs.set('year', year);

  if (isSeries) {
    if (typeof input.season === 'number' && Number.isFinite(input.season) && input.season > 0) {
      qs.set('season', String(Math.floor(input.season)));
    }
    if (typeof input.episode === 'number' && Number.isFinite(input.episode) && input.episode > 0) {
      qs.set('episode', String(Math.floor(input.episode)));
    }
  }

  if (input.resolverType) qs.set('resolverType', input.resolverType);
  if (input.directOnly) qs.set('directOnly', '1');
  if (input.force) qs.set('force', '1');

  return qs;
}

export function formatCineStudioSourceFailureReason(diag: {
  failureCode?: CineStudioSourceFailureCode;
  title: string;
  year?: string;
  preferLang?: string;
  upstreamError?: string;
  unreleased?: boolean;
  releaseDate?: string;
  triedLanguages?: string[];
  triedServersCount?: number;
}): string {
  const titleLabel = diag.year ? `${diag.title} (${diag.year})` : diag.title;
  const upstream = String(diag.upstreamError || '').trim();

  if (diag.unreleased || diag.failureCode === 'unreleased') {
    if (upstream) return upstream;
    if (diag.releaseDate) {
      return `${titleLabel} aún no se ha estrenado (estreno previsto: ${diag.releaseDate}). Todavía no existe una fuente de vídeo real disponible.`;
    }
    return `${titleLabel} aún no se ha estrenado. Todavía no existe una fuente de vídeo real disponible.`;
  }

  const langsList =
    diag.triedLanguages && diag.triedLanguages.length > 0
      ? diag.triedLanguages.join(', ')
      : normalizePreferLangCode(diag.preferLang);

  if (diag.failureCode === 'duration_unreadable') {
    return `Se encontró servidor para ${titleLabel}, pero no se pudo leer la duración ni las cabeceras del vídeo (${upstream || 'respuesta no reproducible o sin cabecera válida'}). Prueba otro servidor o idioma.`;
  }

  if (diag.failureCode === 'all_servers_unhealthy') {
    const count = diag.triedServersCount || 0;
    const countText = count > 0 ? `${count} servidor${count === 1 ? '' : 'es'}` : 'los servidores encontrados';
    return `Se comprobaron ${countText} para ${titleLabel} (idiomas: ${langsList}), pero ninguno devolvió un stream de vídeo válido${upstream ? ` (${upstream})` : ''}. Prueba otro servidor o idioma.`;
  }

  if (diag.failureCode === 'probe_timeout') {
    return `Se agotó el tiempo buscando fuentes compatibles de ${titleLabel} (idiomas: ${langsList}). Reintenta o selecciona otro idioma/servidor.`;
  }

  if (diag.failureCode === 'wrong_title_rejected') {
    return `Las fuentes devueltas no coincidían exactamente con ${titleLabel} y fueron descartadas para evitar mezclar películas distintas.`;
  }

  if (upstream) {
    return `${upstream} (título consultado: ${titleLabel} · idiomas probados: ${langsList}).`;
  }

  return `Cinema no encontró ninguna fuente de vídeo disponible para ${titleLabel} en los idiomas probados (${langsList}).`;
}
