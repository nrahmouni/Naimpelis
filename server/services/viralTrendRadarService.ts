/**
 * @module server/services/viralTrendRadarService
 * @description Real-data Trend Radar for CineStudio Pro (prioritizing Spain & Spanish-speaking audiences).
 * Aggregates ONLY real public sources with caching, on-demand refresh, and per-source resilience:
 * 1. TMDB Official API (trending movies & TV series in es-ES / region)
 * 2. Google Trends Official Daily RSS (geo=ES / MX / AR / CO / US)
 * 3. Apple Music Official Charts RSS (top songs in ES / MX / AR / CO / US — info only, never downloads audio)
 * 4. TikTok Creative Center status probe + optional user-imported real snapshot (transparent about signed API protection)
 * ZERO fabricated trends or invented metrics.
 */

import fs from 'fs';
import path from 'path';
import { ENV, ROOT_DIR } from '../config/env.ts';
import type {
  TrendingAudioRefItem,
  TrendingKeywordItem,
  TrendingMovieOrSeriesItem,
  TrendSourceStatus,
  ViralTrendRegion,
  ViralTrendSnapshot,
} from '../../shared/cineStudioViralStudio.ts';
import { getManualCreativeCenterImport } from './viralPerformanceStore.ts';

const TREND_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const TREND_FETCH_TIMEOUT_MS = 7_500;
const TREND_CACHE_FILE = path.resolve(
  ROOT_DIR,
  'data',
  'cinestudio',
  'viral_studio',
  'trends_cache.json'
);

const TMDB_GENRE_ES: Record<number, string> = {
  28: 'Acción',
  12: 'Aventura',
  16: 'Animación',
  35: 'Comedia',
  80: 'Crimen',
  99: 'Documental',
  18: 'Drama',
  10751: 'Familia',
  14: 'Fantasía',
  36: 'Historia',
  27: 'Terror',
  10402: 'Música',
  9648: 'Misterio',
  10749: 'Romance',
  878: 'Ciencia ficción',
  53: 'Suspense',
  10752: 'Bélica',
  37: 'Western',
  10759: 'Acción y Aventura',
  10765: 'Sci-Fi y Fantasía',
};

const REGION_META: Record<ViralTrendRegion, { tmdbLang: string; appleCountry: string; ccLang: string }> = {
  ES: { tmdbLang: 'es-ES', appleCountry: 'es', ccLang: 'es' },
  MX: { tmdbLang: 'es-MX', appleCountry: 'mx', ccLang: 'es' },
  AR: { tmdbLang: 'es-AR', appleCountry: 'ar', ccLang: 'es' },
  CO: { tmdbLang: 'es-CO', appleCountry: 'co', ccLang: 'es' },
  US: { tmdbLang: 'en-US', appleCountry: 'us', ccLang: 'en' },
};

const STRONG_CINEMA_KEYWORD_RE =
  /\b(pel[ií]cula(?:s)?|estreno\s+de\s+(?:cine|pel[ií]cula|serie)|tr[aá]iler\s+oficial|nuevo\s+tr[aá]iler|en\s+cines|cartelera|taquilla|box\s+office|netflix|prime\s+video|hbo\s+max|disney\s*\+|apple\s+tv\+|movistar\s+plus|premios?\s+oscar|premios?\s+goya|festival\s+de\s+(?:cannes|venecia|san\s+sebasti[aá]n|sitges)|nueva\s+temporada|segunda\s+temporada|tercera\s+temporada|temporada\s+\d+|season\s+\d+|official\s+trailer|movie\s+review|film\s+festival|anime\s+(?:movie|serie|temporada)|biopic)\b/i;

const NON_CINEMA_NOISE_RE =
  /\b(elecciones|congreso|senado|psoe|vox|sumar|podemos|alcald(?:e|esa)|colau|s[aá]nchez|feij[oó]o|ayuso|trump|biden|parlamento|gobierno|huelga|navidad|abeto|lote(?:r[ií]a)|el\s+gordo|tiempo\s+hoy|borrasca|lluvia|roblox|fortnite|minecraft|ps5|xbox|nintendo|champions|laliga|real\s+madrid|bar[cç]a|atleti|f[uú]tbol|baloncesto|tenis|f1|motogp|concierto|gira\s+mundial|nuevo\s+disco|eurovisi[oó]n|podcast)\b/i;

export function isCinemaRelevantTrendKeyword(keyword: string, newsTitles = ''): boolean {
  const kw = String(keyword || '').trim();
  const ctx = String(newsTitles || '').trim();
  if (!kw || kw.length < 2) return false;
  if (NON_CINEMA_NOISE_RE.test(kw) || NON_CINEMA_NOISE_RE.test(ctx)) {
    // Allow explicit film/trailer announcements only if keyword itself is not pure noise.
    if (NON_CINEMA_NOISE_RE.test(kw)) return false;
    return /\b(pel[ií]cula|tr[aá]iler|en\s+cines|box\s+office|official\s+trailer)\b/i.test(ctx);
  }
  return STRONG_CINEMA_KEYWORD_RE.test(kw) || STRONG_CINEMA_KEYWORD_RE.test(ctx);
}

const memoryCache = new Map<ViralTrendRegion, { expiresAt: number; snapshot: ViralTrendSnapshot }>();

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function slugifySpanishHashtag(phrase: string): string | null {
  const cleaned = phrase
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join('')
    .toLowerCase();
  if (cleaned.length < 3 || cleaned.length > 28) return null;
  return `#${cleaned}`;
}

async function fetchWithTimeout(url: string, headers: Record<string, string> = {}): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TREND_FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; RiffanCineStudioTrendRadar/1.0)',
        ...headers,
      },
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTmdbTrending(
  region: ViralTrendRegion
): Promise<{ status: TrendSourceStatus; items: TrendingMovieOrSeriesItem[] }> {
  const nowIso = new Date().toISOString();
  if (!ENV.tmdbApiKey) {
    return {
      status: {
        id: 'tmdb',
        name: 'TMDB Tendencias (Cine y Series)',
        available: false,
        mode: 'unavailable',
        fetchedAt: nowIso,
        itemCount: 0,
        note: 'TMDB_API_KEY no configurada en el servidor.',
      },
      items: [],
    };
  }

  try {
    const lang = REGION_META[region].tmdbLang;
    const [movieRes, tvRes] = await Promise.all([
      fetchWithTimeout(
        `https://api.themoviedb.org/3/trending/movie/day?api_key=${encodeURIComponent(ENV.tmdbApiKey)}&language=${encodeURIComponent(lang)}&region=${region}`
      ),
      fetchWithTimeout(
        `https://api.themoviedb.org/3/trending/tv/day?api_key=${encodeURIComponent(ENV.tmdbApiKey)}&language=${encodeURIComponent(lang)}`
      ),
    ]);

    if (!movieRes.ok && !tvRes.ok) {
      throw new Error(`HTTP ${movieRes.status}/${tvRes.status}`);
    }

    const movieJson = movieRes.ok
      ? ((await movieRes.json()) as { results?: Array<Record<string, unknown>> })
      : { results: [] };
    const tvJson = tvRes.ok
      ? ((await tvRes.json()) as { results?: Array<Record<string, unknown>> })
      : { results: [] };

    const mapItem = (raw: Record<string, unknown>, kind: 'movie' | 'tv'): TrendingMovieOrSeriesItem | null => {
      const tmdbId = Number(raw.id);
      const title = String(kind === 'movie' ? raw.title || raw.original_title || '' : raw.name || raw.original_name || '').trim();
      if (!Number.isFinite(tmdbId) || !title) return null;
      const dateStr = String(kind === 'movie' ? raw.release_date || '' : raw.first_air_date || '');
      const year = dateStr.length >= 4 ? dateStr.slice(0, 4) : undefined;
      const posterPath = typeof raw.poster_path === 'string' && raw.poster_path ? raw.poster_path : '';
      const genreIds = Array.isArray(raw.genre_ids) ? raw.genre_ids.map((g) => Number(g)) : [];
      const genres = genreIds
        .map((id) => TMDB_GENRE_ES[id])
        .filter((g): g is string => Boolean(g))
        .slice(0, 3);
      return {
        id: `${kind}-${tmdbId}`,
        tmdbId,
        mediaType: kind,
        title,
        originalTitle: String(kind === 'movie' ? raw.original_title || '' : raw.original_name || '').trim() || undefined,
        year,
        poster: posterPath ? `https://image.tmdb.org/t/p/w342${posterPath}` : undefined,
        popularity: Number(Number(raw.popularity || 0).toFixed(1)),
        voteAverage: Number(Number(raw.vote_average || 0).toFixed(1)),
        genres,
        overview: String(raw.overview || '').trim().slice(0, 260),
      };
    };

    const movies = (movieJson.results || [])
      .slice(0, 12)
      .map((r) => mapItem(r, 'movie'))
      .filter((x): x is TrendingMovieOrSeriesItem => Boolean(x));
    const tv = (tvJson.results || [])
      .slice(0, 10)
      .map((r) => mapItem(r, 'tv'))
      .filter((x): x is TrendingMovieOrSeriesItem => Boolean(x));

    const combined = [...movies, ...tv]
      .sort((a, b) => b.popularity - a.popularity)
      .slice(0, 18);

    return {
      status: {
        id: 'tmdb',
        name: 'TMDB Tendencias (Cine y Series)',
        available: true,
        mode: 'live',
        fetchedAt: nowIso,
        itemCount: combined.length,
        note: `Películas y series más buscadas hoy (${region} · ${lang}).`,
        officialUrl: 'https://www.themoviedb.org/trending',
      },
      items: combined,
    };
  } catch (err) {
    return {
      status: {
        id: 'tmdb',
        name: 'TMDB Tendencias (Cine y Series)',
        available: false,
        mode: 'unavailable',
        fetchedAt: nowIso,
        itemCount: 0,
        note: `No disponible temporalmente (${(err as Error).message || 'error de red'}).`,
      },
      items: [],
    };
  }
}

export function parseGoogleTrendsRssXml(xml: string): TrendingKeywordItem[] {
  const items: TrendingKeywordItem[] = [];
  const itemMatches = xml.matchAll(/<item>([\s\S]*?)<\/item>/gi);
  for (const m of itemMatches) {
    const block = m[1] || '';
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const trafficMatch = block.match(/<ht:approx_traffic>([\s\S]*?)<\/ht:approx_traffic>/i);
    const pubMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
    const newsTitles = [...block.matchAll(/<ht:news_item_title>([\s\S]*?)<\/ht:news_item_title>/gi)]
      .map((nm) => decodeXmlEntities(nm[1] || ''))
      .join(' ');
    const keyword = titleMatch ? decodeXmlEntities(titleMatch[1] || '') : '';
    if (!keyword || keyword.length < 2) continue;
    const isCinema = isCinemaRelevantTrendKeyword(keyword, newsTitles);
    items.push({
      keyword,
      trafficLabel: trafficMatch ? decodeXmlEntities(trafficMatch[1] || '') : undefined,
      source: 'google_trends',
      category: isCinema ? 'cinema' : 'general_entertainment',
      publishedAt: pubMatch ? decodeXmlEntities(pubMatch[1] || '') : undefined,
    });
  }
  return items.slice(0, 25);
}

async function fetchGoogleTrends(
  region: ViralTrendRegion
): Promise<{ status: TrendSourceStatus; items: TrendingKeywordItem[] }> {
  const nowIso = new Date().toISOString();
  const url = `https://trends.google.com/trending/rss?geo=${region}`;
  try {
    const res = await fetchWithTimeout(url, { Accept: 'application/rss+xml, application/xml, text/xml' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = await res.text();
    const parsed = parseGoogleTrendsRssXml(xml);
    // Prioritize cinema-related terms first while preserving all real spikes
    const ordered = [
      ...parsed.filter((k) => k.category === 'cinema'),
      ...parsed.filter((k) => k.category !== 'cinema'),
    ].slice(0, 18);
    return {
      status: {
        id: 'google_trends',
        name: `Google Trends (${region})`,
        available: ordered.length > 0,
        mode: ordered.length > 0 ? 'live' : 'unavailable',
        fetchedAt: nowIso,
        itemCount: ordered.length,
        note: `Búsquedas reales en auge en ${region} (RSS oficial).`,
        officialUrl: `https://trends.google.es/trending?geo=${region}`,
      },
      items: ordered,
    };
  } catch (err) {
    return {
      status: {
        id: 'google_trends',
        name: `Google Trends (${region})`,
        available: false,
        mode: 'unavailable',
        fetchedAt: nowIso,
        itemCount: 0,
        note: `Feed no accesible ahora (${(err as Error).message || 'timeout'}).`,
        officialUrl: `https://trends.google.es/trending?geo=${region}`,
      },
      items: [],
    };
  }
}

async function fetchAppleMusicTrending(
  region: ViralTrendRegion
): Promise<{ status: TrendSourceStatus; items: TrendingAudioRefItem[] }> {
  const nowIso = new Date().toISOString();
  const country = REGION_META[region].appleCountry;
  const url = `https://rss.applemarketingtools.com/api/v2/${country}/music/most-played/20/songs.json`;
  try {
    const res = await fetchWithTimeout(url, { Accept: 'application/json' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      feed?: { results?: Array<Record<string, unknown>> };
    };
    const results = data.feed?.results || [];
    const items: TrendingAudioRefItem[] = results.slice(0, 15).map((r, idx) => {
      const genres = Array.isArray(r.genres)
        ? (r.genres as Array<{ name?: string }>).map((g) => g.name).filter(Boolean)
        : [];
      return {
        id: String(r.id || `am_${idx + 1}`),
        title: String(r.name || 'Sin título').trim(),
        artist: String(r.artistName || 'Artista').trim(),
        rank: idx + 1,
        genre: genres[0] || undefined,
        source: 'apple_music_charts',
        url: typeof r.url === 'string' ? r.url : undefined,
        licenseNotice:
          'Solo referencia informativa de audio en tendencia. No se descarga música protegida; usa pistas autorizadas o biblioteca comercial de TikTok al publicar.',
      };
    });
    return {
      status: {
        id: 'apple_music',
        name: `Charts Musicales (${region})`,
        available: items.length > 0,
        mode: items.length > 0 ? 'live' : 'unavailable',
        fetchedAt: nowIso,
        itemCount: items.length,
        note: `Top canciones reales en ${region} vía Apple Music RSS oficial (referencia informativa sin descarga).`,
        officialUrl: 'https://music.apple.com/',
      },
      items,
    };
  } catch (err) {
    return {
      status: {
        id: 'apple_music',
        name: `Charts Musicales (${region})`,
        available: false,
        mode: 'unavailable',
        fetchedAt: nowIso,
        itemCount: 0,
        note: `No disponible temporalmente (${(err as Error).message || 'error'}).`,
      },
      items: [],
    };
  }
}

async function probeTikTokCreativeCenter(region: ViralTrendRegion): Promise<TrendSourceStatus> {
  const nowIso = new Date().toISOString();
  const manual = getManualCreativeCenterImport(region);
  const officialUrl = `https://ads.tiktok.com/business/creativecenter/inspiration/popular/hashtag/pc/${REGION_META[region].ccLang}`;
  try {
    const res = await fetchWithTimeout(officialUrl);
    const html = res.ok ? await res.text() : '';
    const hasOpenJson = html.includes('__NEXT_DATA__');
    if (hasOpenJson) {
      return {
        id: 'tiktok_creative_center',
        name: 'TikTok Creative Center',
        available: true,
        mode: 'live',
        fetchedAt: nowIso,
        itemCount: manual ? manual.hashtags.length + manual.audios.length : 0,
        note: 'Portal accesible. Puedes importar hashtags/audios directamente desde Creative Center.',
        officialUrl,
      };
    }
    return {
      id: 'tiktok_creative_center',
      name: 'TikTok Creative Center',
      available: Boolean(manual && (manual.hashtags.length > 0 || manual.audios.length > 0)),
      mode: 'protected_portal',
      fetchedAt: manual?.updatedAt || nowIso,
      itemCount: manual ? manual.hashtags.length + manual.audios.length : 0,
      note:
        manual && (manual.hashtags.length > 0 || manual.audios.length > 0)
          ? `Portal protegido contra scraping automático; usando ${manual.hashtags.length} hashtags y ${manual.audios.length} audios importados manualmente por ti.`
          : 'TikTok Creative Center protege su API interna con firma dinámica (sin API pública abierta). Abre el portal oficial y pega tus hashtags/audios reales aquí sin inventar datos.',
      officialUrl,
    };
  } catch {
    return {
      id: 'tiktok_creative_center',
      name: 'TikTok Creative Center',
      available: Boolean(manual && (manual.hashtags.length > 0 || manual.audios.length > 0)),
      mode: 'protected_portal',
      fetchedAt: manual?.updatedAt || nowIso,
      itemCount: manual ? manual.hashtags.length + manual.audios.length : 0,
      note: 'Portal oficial con acceso restringido por firma; usa el enlace directo o importa tu listado manual real.',
      officialUrl,
    };
  }
}

function readDiskCache(): Partial<Record<ViralTrendRegion, { expiresAt: number; snapshot: ViralTrendSnapshot }>> {
  try {
    if (!fs.existsSync(TREND_CACHE_FILE)) return {};
    const raw = fs.readFileSync(TREND_CACHE_FILE, 'utf8');
    return JSON.parse(raw) as Partial<
      Record<ViralTrendRegion, { expiresAt: number; snapshot: ViralTrendSnapshot }>
    >;
  } catch {
    return {};
  }
}

function writeDiskCache(region: ViralTrendRegion, entry: { expiresAt: number; snapshot: ViralTrendSnapshot }): void {
  try {
    fs.mkdirSync(path.dirname(TREND_CACHE_FILE), { recursive: true });
    const existing = readDiskCache();
    existing[region] = entry;
    const tmp = `${TREND_CACHE_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(existing, null, 2), 'utf8');
    fs.renameSync(tmp, TREND_CACHE_FILE);
  } catch {
    // Non-fatal cache write failure
  }
}

export function normalizeTrendRegion(raw: unknown): ViralTrendRegion {
  const up = String(raw || 'ES').trim().toUpperCase();
  if (up === 'MX' || up === 'AR' || up === 'CO' || up === 'US') return up;
  return 'ES';
}

export async function getViralTrendSnapshot(opts?: {
  region?: ViralTrendRegion;
  forceRefresh?: boolean;
}): Promise<ViralTrendSnapshot> {
  const region = normalizeTrendRegion(opts?.region);
  const now = Date.now();

  if (!opts?.forceRefresh) {
    const mem = memoryCache.get(region);
    if (mem && mem.expiresAt > now) {
      return { ...mem.snapshot, fromCache: true };
    }
    const disk = readDiskCache()[region];
    if (disk && disk.expiresAt > now) {
      memoryCache.set(region, disk);
      return { ...disk.snapshot, fromCache: true };
    }
  }

  const [tmdbRes, googleRes, appleRes, ccStatus] = await Promise.all([
    fetchTmdbTrending(region),
    fetchGoogleTrends(region),
    fetchAppleMusicTrending(region),
    probeTikTokCreativeCenter(region),
  ]);

  const manual = getManualCreativeCenterImport(region);
  const manualKeywords: TrendingKeywordItem[] = (manual?.hashtags || []).map((tag) => ({
    keyword: tag.replace(/^#/, ''),
    source: 'manual_tiktok_cc',
    category: 'hashtag',
    publishedAt: manual?.updatedAt,
  }));

  const manualAudios: TrendingAudioRefItem[] = (manual?.audios || []).map((a, idx) => ({
    id: `manual_cc_${idx + 1}`,
    title: a.title,
    artist: a.artist || 'TikTok Creative Center',
    rank: idx + 1,
    source: 'manual_tiktok_cc',
    licenseNotice: 'Audio importado manualmente desde TikTok Creative Center (solo referencia).',
  }));

  // Derive cinema themes from real TMDB trending genres
  const themeCounts = new Map<string, number>();
  for (const item of tmdbRes.items) {
    for (const g of item.genres) {
      themeCounts.set(g, (themeCounts.get(g) || 0) + 1);
    }
  }
  const cinemaThemes = [...themeCounts.entries()]
    .map(([theme, count]) => ({ theme, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  // Build real hashtags strictly from manual Creative Center imports + real TMDB titles/genres + real Google Trends cinema terms
  const hashtagMap = new Map<string, { tag: string; source: string; trafficLabel?: string }>();
  for (const rawTag of manual?.hashtags || []) {
    const normalized = rawTag.startsWith('#') ? rawTag.toLowerCase() : `#${rawTag.toLowerCase()}`;
    if (!hashtagMap.has(normalized)) {
      hashtagMap.set(normalized, { tag: normalized, source: 'TikTok Creative Center (manual)' });
    }
  }
  for (const mv of tmdbRes.items.slice(0, 8)) {
    const tag = slugifySpanishHashtag(mv.title);
    if (tag && !hashtagMap.has(tag)) {
      hashtagMap.set(tag, { tag, source: 'TMDB Tendencias' });
    }
  }
  for (const th of cinemaThemes.slice(0, 5)) {
    const tag = slugifySpanishHashtag(th.theme);
    if (tag && !hashtagMap.has(tag)) {
      hashtagMap.set(tag, { tag, source: 'TMDB Género en auge' });
    }
  }
  for (const kw of googleRes.items.filter((k) => k.category === 'cinema').slice(0, 6)) {
    const tag = slugifySpanishHashtag(kw.keyword);
    if (tag && !hashtagMap.has(tag)) {
      hashtagMap.set(tag, {
        tag,
        source: `Google Trends ${region}`,
        trafficLabel: kw.trafficLabel,
      });
    }
  }

  const snapshot: ViralTrendSnapshot = {
    region,
    language: REGION_META[region].tmdbLang,
    fetchedAt: new Date().toISOString(),
    fromCache: false,
    sources: [tmdbRes.status, googleRes.status, appleRes.status, ccStatus],
    moviesAndSeries: tmdbRes.items,
    keywords: [...manualKeywords, ...googleRes.items].slice(0, 24),
    hashtags: [...hashtagMap.values()].slice(0, 20),
    audios: [...manualAudios, ...appleRes.items].slice(0, 18),
    cinemaThemes,
  };

  const cacheEntry = { expiresAt: now + TREND_CACHE_TTL_MS, snapshot };
  memoryCache.set(region, cacheEntry);
  writeDiskCache(region, cacheEntry);
  return snapshot;
}

export function invalidateTrendCache(region?: ViralTrendRegion): void {
  if (region) {
    memoryCache.delete(region);
  } else {
    memoryCache.clear();
  }
}
