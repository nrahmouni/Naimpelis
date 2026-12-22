/**
 * @module server/services/subtitleAggregator
 * @description Multi-source cloud subtitle search & binary gzip/charset decoder.
 * Resolves IMDb IDs via TMDB, Stremio Cinemeta, and IMDb public suggestions (zero API keys required),
 * then aggregates OpenSubtitles-v3 Stremio, OpenSubtitles REST (per-language & title-query fallback),
 * and optional SubDL API (when SUBDL_API_KEY env var is present), prioritizing ES/LAT/CAT/EN.
 */
import { promisify } from 'util';
import zlib from 'zlib';
import { fetchTmdbJson } from './tmdbService.ts';
import { LruTtlCache } from '../utils/lruCache.ts';

const SUBTITLE_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const gunzipAsync = promisify(zlib.gunzip);

export interface NormalizedSubtitleTrack {
  id: string;
  label: string;
  lang: string;
  url: string;
  source?: string;
}

const subAggCache = new LruTtlCache<string, { tracks: NormalizedSubtitleTrack[]; ts: number }>(
  300,
  20 * 60 * 1000
);

const imdbResolveCache = new LruTtlCache<string, { imdbId: string | null; ts: number }>(
  400,
  6 * 60 * 60 * 1000
);

async function fetchPublicSubJson<T>(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': SUBTITLE_USER_AGENT,
        Accept: 'application/json',
        ...headers,
      },
      signal: AbortSignal.timeout(Math.max(1500, timeoutMs)),
    });
    if (!res.ok) return null;
    return (await res.json().catch(() => null)) as T | null;
  } catch {
    return null;
  }
}

function normalizeTitleForMatch(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function extractYear4(raw?: string | number | null): string {
  const m = String(raw || '').match(/\b(19|20)\d{2}\b/);
  return m ? m[0] : '';
}

function mapSubtitleLang(rawLang: string): { code: string; label: string; rank: number } | null {
  const l = String(rawLang || '').trim().toLowerCase();
  if (!l) return null;

  if (
    l.includes('lat') ||
    l.includes('es-419') ||
    l.includes('es-mx') ||
    l.includes('es-la') ||
    l.includes('spanish latin')
  ) {
    return { code: 'LAT', label: 'Español Latino', rank: 2 };
  }
  if (
    l === 'es' ||
    l === 'spa' ||
    l === 'spn' ||
    l === 'spanish' ||
    l === 'español' ||
    l.includes('castellano') ||
    l.includes('es-es')
  ) {
    return { code: 'ES', label: 'Español', rank: 1 };
  }
  if (l === 'ca' || l === 'cat' || l.includes('catalan') || l.includes('català')) {
    return { code: 'CAT', label: 'Català', rank: 3 };
  }
  if (l === 'en' || l === 'eng' || l.includes('english')) {
    return { code: 'EN', label: 'English', rank: 4 };
  }
  if (l === 'pt' || l === 'por' || l === 'pob' || l.includes('portugu')) {
    return { code: 'PT', label: 'Português', rank: 5 };
  }
  if (l === 'fr' || l === 'fre' || l === 'fra' || l.includes('franç') || l.includes('french')) {
    return { code: 'FR', label: 'Français', rank: 6 };
  }
  if (l === 'it' || l === 'ita' || l.includes('italian')) {
    return { code: 'IT', label: 'Italiano', rank: 7 };
  }
  if (l === 'ar' || l === 'ara' || rawLang.includes('العربية')) {
    return { code: 'AR', label: 'العربية', rank: 8 };
  }
  return null;
}

export function buildSubtitleProxyUrl(rawSubtitleUrl: string): string {
  return `/api/subtitles/proxy?url=${encodeURIComponent(rawSubtitleUrl)}`;
}

function finalizeDecodedSubtitleText(rawBuf: Buffer): string {
  let utf8 = rawBuf.toString('utf8').replace(/^\uFEFF/, '');
  const replacementCount = (utf8.match(/\uFFFD/g) || []).length;
  if (replacementCount > 3 && utf8.length > 0 && replacementCount / utf8.length > 0.01) {
    utf8 = rawBuf.toString('latin1').replace(/^\uFEFF/, '');
  }
  return utf8.trim();
}

export function decodeSubtitleBuffer(buf: Buffer, urlHint = ''): string {
  if (!buf || buf.length === 0) return '';
  let rawBuf = buf;

  const hasGzipMagic = buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
  if (hasGzipMagic || /\.gz(\?|$)/i.test(urlHint)) {
    try {
      rawBuf = zlib.gunzipSync(buf);
    } catch {
      // Keep original buffer if not actually gzip
    }
  }

  return finalizeDecodedSubtitleText(rawBuf);
}

export async function decodeSubtitleBufferAsync(buf: Buffer, urlHint = ''): Promise<string> {
  if (!buf || buf.length === 0) return '';
  let rawBuf = buf;

  const hasGzipMagic = buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
  if (hasGzipMagic || /\.gz(\?|$)/i.test(urlHint)) {
    try {
      rawBuf = await gunzipAsync(buf);
    } catch {
      // Keep original buffer if not actually gzip
    }
  }

  return finalizeDecodedSubtitleText(rawBuf);
}

async function resolveImdbAndTitleMeta(
  tmdbId: string,
  mediaType: 'movie' | 'tv'
): Promise<{ imdbId: string | null; title: string | null }> {
  const cleanId = String(tmdbId || '').replace(/\D/g, '');
  if (!cleanId) return { imdbId: null, title: null };
  try {
    const data = await fetchTmdbJson<{
      imdb_id?: string;
      title?: string;
      name?: string;
      external_ids?: { imdb_id?: string };
    }>(
      `/${mediaType}/${cleanId}`,
      { language: 'es-ES', append_to_response: 'external_ids' },
      24 * 60 * 60 * 1000
    );
    const imdbId = data?.external_ids?.imdb_id || data?.imdb_id || null;
    const title = data?.title || data?.name || null;
    return { imdbId, title };
  } catch {
    return { imdbId: null, title: null };
  }
}

async function resolveImdbViaCinemeta(
  queryTitle: string,
  mediaType: 'movie' | 'tv',
  expectedYear: string,
  timeoutMs: number
): Promise<string | null> {
  const clean = queryTitle.trim();
  if (!clean) return null;
  const stremioType = mediaType === 'tv' ? 'series' : 'movie';
  const url = `https://v3-cinemeta.strem.io/catalog/${stremioType}/top/search=${encodeURIComponent(
    clean
  )}.json`;
  const data = await fetchPublicSubJson<{
    metas?: Array<{ id?: string; imdb_id?: string; name?: string; releaseInfo?: string }>;
  }>(url, {}, timeoutMs);
  const metas = Array.isArray(data?.metas) ? data.metas : [];
  if (metas.length === 0) return null;

  const normQuery = normalizeTitleForMatch(clean);
  let bestId: string | null = null;
  let bestScore = -1;

  for (let i = 0; i < Math.min(metas.length, 10); i += 1) {
    const m = metas[i];
    const id = String(m.imdb_id || m.id || '').trim();
    if (!/^tt\d{5,}$/i.test(id)) continue;
    let score = 20 - i;
    const normName = normalizeTitleForMatch(m.name || '');
    if (normName === normQuery) score += 40;
    else if (normName.includes(normQuery) || normQuery.includes(normName)) score += 20;
    const itemYear = extractYear4(m.releaseInfo);
    if (expectedYear && itemYear) {
      if (itemYear === expectedYear) score += 35;
      else if (Math.abs(Number(itemYear) - Number(expectedYear)) <= 1) score += 15;
      else score -= 12;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }
  return bestId;
}

async function resolveImdbViaSuggestionApi(
  queryTitle: string,
  mediaType: 'movie' | 'tv',
  expectedYear: string,
  timeoutMs: number
): Promise<string | null> {
  const clean = queryTitle.trim();
  if (!clean) return null;
  const norm = normalizeTitleForMatch(clean);
  const firstChar = norm[0] && /[a-z0-9]/.test(norm[0]) ? norm[0] : 'a';
  const url = `https://v3.sg.media-imdb.com/suggestion/${firstChar}/${encodeURIComponent(
    clean.toLowerCase()
  )}.json`;
  const data = await fetchPublicSubJson<{
    d?: Array<{ id?: string; l?: string; qid?: string; y?: number }>;
  }>(url, {}, timeoutMs);
  const items = Array.isArray(data?.d) ? data.d : [];
  if (items.length === 0) return null;

  let bestId: string | null = null;
  let bestScore = -1;

  for (let i = 0; i < Math.min(items.length, 10); i += 1) {
    const item = items[i];
    const id = String(item.id || '').trim();
    if (!/^tt\d{5,}$/i.test(id)) continue;
    const qid = String(item.qid || '').toLowerCase();
    const isTvQid = qid.includes('tv') || qid.includes('series');
    const isMovieQid = qid === 'movie' || qid === 'tvmovie' || qid === 'video';

    let score = 20 - i;
    if (mediaType === 'tv' && isTvQid) score += 30;
    else if (mediaType === 'movie' && isMovieQid) score += 30;
    else if (mediaType === 'tv' && isMovieQid) score -= 15;
    else if (mediaType === 'movie' && isTvQid) score -= 15;

    const normLabel = normalizeTitleForMatch(item.l || '');
    if (normLabel === norm) score += 35;
    else if (normLabel.includes(norm) || norm.includes(normLabel)) score += 15;

    const itemYear = extractYear4(item.y);
    if (expectedYear && itemYear) {
      if (itemYear === expectedYear) score += 35;
      else if (Math.abs(Number(itemYear) - Number(expectedYear)) <= 1) score += 15;
      else score -= 10;
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }
  return bestId;
}

/**
 * Resolves an IMDb ID (tt...) even when TMDB is unavailable or the item lacks a numeric TMDB ID.
 */
export async function resolveImdbIdByTitleFallback(opts: {
  title?: string;
  origTitle?: string;
  year?: string;
  mediaType: 'movie' | 'tv';
  timeoutMs?: number;
}): Promise<string | null> {
  const candidates = [opts.origTitle, opts.title]
    .map((v) => String(v || '').trim())
    .filter((v, idx, arr) => v.length > 0 && arr.indexOf(v) === idx);
  if (candidates.length === 0) return null;

  const expectedYear = extractYear4(opts.year);
  const cacheKey = `${candidates[0].toLowerCase()}|${opts.mediaType}|${expectedYear}`;
  const cached = imdbResolveCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 6 * 60 * 60 * 1000) {
    return cached.imdbId;
  }

  const perCallTimeout = Math.min(3500, opts.timeoutMs || 3500);
  const primaryQuery = candidates[0];
  const [cinemetaHit, imdbHit] = await Promise.all([
    resolveImdbViaCinemeta(primaryQuery, opts.mediaType, expectedYear, perCallTimeout),
    resolveImdbViaSuggestionApi(primaryQuery, opts.mediaType, expectedYear, perCallTimeout),
  ]);

  let resolved = cinemetaHit || imdbHit;
  if (!resolved && candidates[1]) {
    const [altCinemeta, altImdb] = await Promise.all([
      resolveImdbViaCinemeta(candidates[1], opts.mediaType, expectedYear, perCallTimeout),
      resolveImdbViaSuggestionApi(candidates[1], opts.mediaType, expectedYear, perCallTimeout),
    ]);
    resolved = altCinemeta || altImdb;
  }

  if (resolved) {
    imdbResolveCache.set(cacheKey, { imdbId: resolved, ts: Date.now() });
  }
  return resolved;
}

async function fetchOpenSubtitlesStremio(
  imdbId: string,
  mediaType: 'movie' | 'tv',
  season: number,
  episode: number,
  timeoutMs: number
): Promise<Array<NormalizedSubtitleTrack & { _rank: number }>> {
  const isSeries = mediaType === 'tv' && season > 0 && episode > 0;
  const stremioId = isSeries ? `${imdbId}:${season}:${episode}` : imdbId;
  const endpoint = `https://opensubtitles-v3.strem.io/subtitles/${
    isSeries ? 'series' : 'movie'
  }/${encodeURIComponent(stremioId)}.json`;

  const json = await fetchPublicSubJson<{
    subtitles?: Array<{
      id?: string;
      url?: string;
      lang?: string;
      SubFileName?: string;
      subtitleFileName?: string;
    }>;
  }>(endpoint, {}, timeoutMs);

  if (!Array.isArray(json?.subtitles)) return [];

  const out: Array<NormalizedSubtitleTrack & { _rank: number }> = [];
  const seen = new Set<string>();
  const perLangCount = new Map<string, number>();

  for (const item of json.subtitles) {
    if (!item?.url || !/^https?:\/\//i.test(item.url)) continue;
    const mapped = mapSubtitleLang(item.lang || '');
    if (!mapped) continue;

    const count = perLangCount.get(mapped.code) || 0;
    if (count >= 4) continue;
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    perLangCount.set(mapped.code, count + 1);

    out.push({
      id: `osv3-${mapped.code.toLowerCase()}-${count + 1}`,
      label: `${mapped.label} · OpenSubtitles #${count + 1}`,
      lang: mapped.code,
      url: buildSubtitleProxyUrl(item.url),
      source: 'opensubtitles-v3.strem.io',
      _rank: mapped.rank * 10 + count,
    });
  }
  return out;
}

interface OpenSubtitlesRestEntry {
  SubDownloadLink?: string;
  ISO639?: string;
  LanguageName?: string;
  SubFormat?: string;
  SubDownloadsCnt?: string;
  SubFileName?: string;
}

async function fetchOpenSubtitlesRestSingleLang(
  pathSeg: string,
  timeoutMs: number
): Promise<OpenSubtitlesRestEntry[]> {
  const list = await fetchPublicSubJson<OpenSubtitlesRestEntry[]>(
    `https://rest.opensubtitles.org/search${pathSeg}`,
    {
      'User-Agent': 'TemporaryUserAgent',
      'X-User-Agent': 'TemporaryUserAgent',
    },
    timeoutMs
  );
  return Array.isArray(list) ? list : [];
}

function normalizeOpenSubtitlesRestEntries(
  entries: OpenSubtitlesRestEntry[],
  idPrefix: string,
  rankOffset: number
): Array<NormalizedSubtitleTrack & { _rank: number }> {
  const sorted = [...entries].sort(
    (a, b) => Number(b.SubDownloadsCnt || 0) - Number(a.SubDownloadsCnt || 0)
  );
  const out: Array<NormalizedSubtitleTrack & { _rank: number }> = [];
  const perLangCount = new Map<string, number>();
  const seenUrls = new Set<string>();

  for (const item of sorted) {
    const rawDl = String(item?.SubDownloadLink || '').trim();
    if (!rawDl || !/^https?:\/\//i.test(rawDl) || seenUrls.has(rawDl)) continue;
    if (item.SubFormat && !/^(srt|vtt|sub)$/i.test(item.SubFormat)) continue;
    const mapped = mapSubtitleLang(item.ISO639 || item.LanguageName || '');
    if (!mapped) continue;

    const count = perLangCount.get(mapped.code) || 0;
    if (count >= 3) continue;
    seenUrls.add(rawDl);
    perLangCount.set(mapped.code, count + 1);

    out.push({
      id: `${idPrefix}-${mapped.code.toLowerCase()}-${count + 1}`,
      label: `${mapped.label} · OpenSubtitles ORG #${count + 1}`,
      lang: mapped.code,
      url: buildSubtitleProxyUrl(rawDl),
      source: 'rest.opensubtitles.org',
      _rank: mapped.rank * 10 + count + rankOffset,
    });
  }
  return out;
}

async function fetchOpenSubtitlesRestByImdb(
  imdbId: string,
  mediaType: 'movie' | 'tv',
  season: number,
  episode: number,
  timeoutMs: number
): Promise<Array<NormalizedSubtitleTrack & { _rank: number }>> {
  const numericImdb = imdbId.replace(/^tt/i, '').replace(/\D/g, '');
  if (!numericImdb) return [];

  const isSeries = mediaType === 'tv' && season > 0 && episode > 0;
  // rest.opensubtitles.org rejects comma-separated sublanguageid values with HTTP 400;
  // query each language separately in parallel (parameters must stay in alphabetical order).
  const langs = ['spa', 'eng', 'cat'];
  const batches = await Promise.all(
    langs.map((subLang) => {
      const pathSeg = isSeries
        ? `/episode-${episode}/imdbid-${numericImdb}/season-${season}/sublanguageid-${subLang}`
        : `/imdbid-${numericImdb}/sublanguageid-${subLang}`;
      return fetchOpenSubtitlesRestSingleLang(pathSeg, timeoutMs);
    })
  );
  return normalizeOpenSubtitlesRestEntries(batches.flat(), 'osrest', 3);
}

async function fetchOpenSubtitlesRestByTitle(
  queryTitle: string,
  mediaType: 'movie' | 'tv',
  season: number,
  episode: number,
  timeoutMs: number
): Promise<Array<NormalizedSubtitleTrack & { _rank: number }>> {
  const cleanQuery = queryTitle
    .trim()
    .replace(/[/?#&%]+/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 80);
  if (!cleanQuery) return [];

  const encoded = encodeURIComponent(cleanQuery.toLowerCase());
  const isSeries = mediaType === 'tv' && season > 0 && episode > 0;
  const langs = ['spa', 'eng'];
  const batches = await Promise.all(
    langs.map((subLang) => {
      const pathSeg = isSeries
        ? `/episode-${episode}/query-${encoded}/season-${season}/sublanguageid-${subLang}`
        : `/query-${encoded}/sublanguageid-${subLang}`;
      return fetchOpenSubtitlesRestSingleLang(pathSeg, timeoutMs);
    })
  );
  return normalizeOpenSubtitlesRestEntries(batches.flat(), 'osquery', 5);
}

async function fetchSubdlSubtitles(
  tmdbId: string,
  mediaType: 'movie' | 'tv',
  season: number,
  episode: number,
  timeoutMs: number
): Promise<Array<NormalizedSubtitleTrack & { _rank: number }>> {
  const apiKey = String(process.env.SUBDL_API_KEY || '').trim();
  if (!apiKey || !tmdbId) return [];

  const qs = new URLSearchParams({
    api_key: apiKey,
    tmdb_id: tmdbId,
    type: mediaType === 'tv' ? 'tv' : 'movie',
    languages: 'ES,EN',
    subs_per_page: '10',
  });
  if (mediaType === 'tv' && season > 0 && episode > 0) {
    qs.set('season_number', String(season));
    qs.set('episode_number', String(episode));
  }
  const json = await fetchPublicSubJson<{
    subtitles?: Array<{ url?: string; lang?: string; release_name?: string }>;
  }>(`https://api.subdl.com/api/v1/subtitles?${qs.toString()}`, {}, timeoutMs);

  if (!Array.isArray(json?.subtitles)) return [];

  const out: Array<NormalizedSubtitleTrack & { _rank: number }> = [];
  json.subtitles.slice(0, 6).forEach((sub, idx) => {
    if (!sub?.url) return;
    const mapped = mapSubtitleLang(sub.lang || 'EN');
    if (!mapped) return;
    const dlUrl = sub.url.startsWith('http')
      ? sub.url
      : `https://dl.subdl.com${sub.url.startsWith('/') ? '' : '/'}${sub.url}`;
    out.push({
      id: `subdl-${mapped.code.toLowerCase()}-${idx + 1}`,
      label: `${mapped.label} · SubDL #${idx + 1}`,
      lang: mapped.code,
      url: buildSubtitleProxyUrl(dlUrl),
      source: 'api.subdl.com',
      _rank: mapped.rank * 10 + idx,
    });
  });
  return out;
}

export async function searchAggregatedSubtitles(opts: {
  tmdbId?: string;
  imdbId?: string | null;
  title?: string;
  origTitle?: string;
  year?: string;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  timeoutMs?: number;
  extraInlineTracks?: NormalizedSubtitleTrack[];
}): Promise<NormalizedSubtitleTrack[]> {
  let cleanId = String(opts.tmdbId || '').replace(/\D/g, '');
  let mediaType: 'movie' | 'tv' = opts.mediaType === 'tv' ? 'tv' : 'movie';
  const season = Math.max(0, Number(opts.season || 0));
  const episode = Math.max(0, Number(opts.episode || 0));
  if (season > 0 && episode > 0) mediaType = 'tv';
  const timeoutMs = opts.timeoutMs || 5500;
  const cleanTitle = String(opts.title || '').trim();
  const cleanOrigTitle = String(opts.origTitle || '').trim();
  const cleanYear = extractYear4(opts.year);

  if (!cleanId && (cleanOrigTitle || cleanTitle)) {
    try {
      const searchRes = await fetchTmdbJson<{
        results?: Array<{ id?: number; media_type?: string }>;
      }>(
        '/search/multi',
        { query: cleanOrigTitle || cleanTitle, language: 'es-ES', include_adult: 'false' },
        60 * 60 * 1000
      );
      const hit = searchRes?.results?.find(
        (r) =>
          r?.id &&
          (r.media_type === mediaType || r.media_type === 'movie' || r.media_type === 'tv')
      );
      if (hit?.id) {
        cleanId = String(hit.id);
        if (hit.media_type === 'tv' || hit.media_type === 'movie') {
          mediaType = hit.media_type;
        }
      }
    } catch {
      // continue cleanly to zero-key resolvers
    }
  }

  const cacheKey = `${
    cleanId || opts.imdbId || (cleanOrigTitle || cleanTitle).toLowerCase() || 'none'
  }|${mediaType}|${season}|${episode}|${cleanYear}`;
  const cached = subAggCache.get(cacheKey);
  if (
    cached &&
    Date.now() - cached.ts < 15 * 60 * 1000 &&
    (!opts.extraInlineTracks || opts.extraInlineTracks.length === 0)
  ) {
    return cached.tracks;
  }

  let effectiveImdbId = opts.imdbId && /^tt\d{5,}$/i.test(opts.imdbId.trim())
    ? opts.imdbId.trim()
    : null;
  let resolvedTitleHint = cleanOrigTitle || cleanTitle;

  if (!effectiveImdbId && cleanId) {
    const meta = await resolveImdbAndTitleMeta(cleanId, mediaType);
    effectiveImdbId = meta.imdbId;
    if (meta.title && !resolvedTitleHint) resolvedTitleHint = meta.title;
    if (!effectiveImdbId) {
      const altType: 'movie' | 'tv' = mediaType === 'tv' ? 'movie' : 'tv';
      const altMeta = await resolveImdbAndTitleMeta(cleanId, altType);
      if (altMeta.imdbId) {
        effectiveImdbId = altMeta.imdbId;
        mediaType = altType;
        if (altMeta.title && !resolvedTitleHint) resolvedTitleHint = altMeta.title;
      }
    }
  }

  // Zero-key fallback: Stremio Cinemeta + IMDb public suggestions resolve IMDb IDs
  // reliably even when TMDB is unavailable or the catalog item has no numeric TMDB ID.
  if (!effectiveImdbId && (cleanTitle || cleanOrigTitle || resolvedTitleHint)) {
    effectiveImdbId = await resolveImdbIdByTitleFallback({
      title: cleanTitle || resolvedTitleHint,
      origTitle: cleanOrigTitle || undefined,
      year: cleanYear || undefined,
      mediaType,
      timeoutMs: Math.min(3600, timeoutMs),
    });
  }

  const tasks: Promise<Array<NormalizedSubtitleTrack & { _rank: number }>>[] = [];
  if (effectiveImdbId) {
    tasks.push(fetchOpenSubtitlesStremio(effectiveImdbId, mediaType, season, episode, timeoutMs));
    tasks.push(fetchOpenSubtitlesRestByImdb(effectiveImdbId, mediaType, season, episode, timeoutMs));
  } else if (resolvedTitleHint) {
    tasks.push(
      fetchOpenSubtitlesRestByTitle(resolvedTitleHint, mediaType, season, episode, timeoutMs)
    );
  }
  if (cleanId) {
    tasks.push(fetchSubdlSubtitles(cleanId, mediaType, season, episode, timeoutMs));
  }

  const extraTagged: Array<NormalizedSubtitleTrack & { _rank: number }> = (
    opts.extraInlineTracks || []
  ).map((t, idx) => {
    const mapped = mapSubtitleLang(t.lang || t.label);
    return {
      ...t,
      lang: mapped?.code || t.lang || 'MULTI',
      _rank: (mapped?.rank ?? 9) * 10 - 2 + idx * 0.1,
    };
  });

  const providerBatches = await Promise.all(tasks);
  let combined = [...extraTagged, ...providerBatches.flat()];

  // Last-resort direct title search on OpenSubtitles REST if IMDb lookup returned 0 tracks.
  if (combined.length === 0 && effectiveImdbId && resolvedTitleHint) {
    const titleFallback = await fetchOpenSubtitlesRestByTitle(
      resolvedTitleHint,
      mediaType,
      season,
      episode,
      Math.min(4000, timeoutMs)
    );
    combined = [...titleFallback];
  }

  combined.sort((a, b) => a._rank - b._rank);

  const deduped: NormalizedSubtitleTrack[] = [];
  const seenUrls = new Set<string>();
  const langCounts = new Map<string, number>();
  for (const item of combined) {
    if (!item.url || seenUrls.has(item.url)) continue;
    const langKey = (item.lang || 'MULTI').toUpperCase();
    const currentCount = langCounts.get(langKey) || 0;
    if (currentCount >= 6) continue;
    seenUrls.add(item.url);
    langCounts.set(langKey, currentCount + 1);
    deduped.push({
      id: item.id,
      label: item.label,
      lang: item.lang,
      url: item.url,
      source: item.source,
    });
    if (deduped.length >= 24) break;
  }

  if (deduped.length > 0 && (!opts.extraInlineTracks || opts.extraInlineTracks.length === 0)) {
    subAggCache.set(cacheKey, { tracks: deduped, ts: Date.now() });
  }
  return deduped;
}
