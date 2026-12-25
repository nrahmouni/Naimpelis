import {
  CHROME_UA,
  areTitlesStrictlyEqual,
  decodeBasicHtmlEntities,
  fetchTextWithCurlFallback,
  fetchTextWithStatusAndCurlFallback,
  isMetadataCompatibleForMedia,
  parseDurationTextToMinutes,
} from '../httpHelpers.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { logger } from '../../utils/logger.ts';
import {
  isLearnedEntityInCooldown,
  isSignalLearningOutageFreezeActive,
  recordSignalOutcome,
} from '../../services/signalLearningEngine.ts';

/**
 * GNULA HD EXTRACTOR & CATALOG SERVICE
 *
 * Mirror Directory: https://dominiosgnulahd.com/
 * Primary / Active Mirrors: https://ww3.gnulahd.nu, https://gnulahd.click, https://gnulahd.bid
 */

export const GNULA_DIRECTORY_URL = 'https://dominiosgnulahd.com/';

export const GNULA_MIRRORS = [
  'https://gnulahd.click',
  'https://ww3.gnulahd.nu',
  'https://gnulahd.nu',
  'https://gnulahd.bid',
  'https://ww4.gnulahd.nu',
  'https://ww2.gnulahd.nu',
  'https://gnula.life',
];

interface GnulaMirrorCooldown {
  fails: number;
  until: number;
  lastFailAt: number;
}

const GNULA_MIRROR_COOLDOWN_MS = 3 * 60 * 1000;
const GNULA_MIRROR_COOLDOWN_MAX = 24;
const gnulaMirrorCooldownMap = new Map<string, GnulaMirrorCooldown>();

function isGnulaMirrorCoolingDown(origin: string): boolean {
  if (isSignalLearningOutageFreezeActive()) return false;
  if (isLearnedEntityInCooldown('vod', 'vod_mirror', `gnula:${origin}`)) {
    return true;
  }
  const entry = gnulaMirrorCooldownMap.get(origin);
  if (!entry) return false;
  if (entry.until <= Date.now()) {
    if (entry.until > 0) gnulaMirrorCooldownMap.delete(origin);
    return false;
  }
  return entry.until > 0;
}

function recordGnulaMirrorOutcome(
  origin: string,
  ok: boolean,
  latencyMs?: number,
  httpStatus?: number | null,
  errorMessage?: string,
  htmlSnippet?: string
): void {
  recordSignalOutcome({
    domain: 'vod',
    entityType: 'vod_mirror',
    entityKey: `gnula:${origin}`,
    ok,
    latencyMs,
    httpStatus,
    errorMessage,
    htmlSnippet,
    source: 'runtime',
  });
  if (ok) {
    gnulaMirrorCooldownMap.delete(origin);
    return;
  }
  if (isSignalLearningOutageFreezeActive()) {
    return;
  }
  const now = Date.now();
  const prev = gnulaMirrorCooldownMap.get(origin);
  if (prev && now - prev.lastFailAt < 2_000) {
    return;
  }
  const fails = (prev?.fails || 0) + 1;
  if (gnulaMirrorCooldownMap.size >= GNULA_MIRROR_COOLDOWN_MAX && !prev) {
    const oldest = gnulaMirrorCooldownMap.keys().next().value;
    if (oldest) gnulaMirrorCooldownMap.delete(oldest);
  }
  gnulaMirrorCooldownMap.set(origin, {
    fails,
    until: fails >= 3 ? now + GNULA_MIRROR_COOLDOWN_MS : 0,
    lastFailAt: now,
  });
}

let activeGnulaOrigin = GNULA_MIRRORS[0];

export function getActiveGnulaOrigin(): string {
  return activeGnulaOrigin;
}

export function setActiveGnulaOrigin(origin: string): void {
  if (origin) activeGnulaOrigin = origin;
}

const gnulaMirrorsCache = new LruTtlCache<string, string[]>(4, 15 * 60 * 1000);
const gnulaPageMetaCache = new LruTtlCache<string, GnulaPageMetadata>(350, 15 * 60 * 1000);

export function resetGnulaMirrorAndMetaCaches(): void {
  gnulaMirrorsCache.clear();
  gnulaPageMetaCache.clear();
  gnulaMirrorCooldownMap.clear();
}

export interface GnulaSearchResultItem {
  title: string;
  url: string;
  img: string;
  type: string;
  year: string;
}

export interface GnulaPageMetadata {
  cleanTitle: string;
  origTitle: string;
  year: string;
  rating: string;
  durationText: string;
  durationMin: number;
  director: string;
  genres: string[];
  overview: string;
  poster: string;
  backdrop: string;
  isTvShow: boolean;
  episodeUrls: Record<string, string>;
  pid: number;
  token: string;
  resolvedUrl: string;
  html: string;
}

export interface GnulaCatalogCardItem {
  id: string;
  mediaType: 'movie' | 'tv';
  title: string;
  originalTitle: string;
  year: string;
  rating: string;
  overview: string;
  poster: string;
  backdrop: string;
  gnulaUrl: string;
  languages: string[];
  genres: string[];
  sources: ['gnula'];
}

export function isGnulaDirectoryOrigin(rawUrl: string): boolean {
  const s = String(rawUrl || '').trim();
  if (!s) return false;
  try {
    const host = new URL(s.startsWith('http') ? s : `https://${s}`).hostname.toLowerCase();
    return host === 'dominiosgnulahd.com' || host.endsWith('.dominiosgnulahd.com');
  } catch {
    return /dominiosgnulahd\.com/i.test(s);
  }
}

export function isGnulaHdUrl(rawUrl: string): boolean {
  const clean = String(rawUrl || '').trim();
  if (isGnulaDirectoryOrigin(clean)) return false;
  return /(?:gnulahd\.(?:nu|click|bid|com)|gnula\.(?:life|nu|space))\/(?:ver\/|[a-z0-9-]+-\d+x\d+\/?)/i.test(
    clean
  );
}

export function normalizeGnulaUrl(rawUrl: string, targetOrigin = activeGnulaOrigin): string {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return `https:${s}`;
  if (s.startsWith('/')) return `${targetOrigin}${s}`;
  return s.replace(
    /^https?:\/\/(?:ww\d+\.)?(?:gnulahd\.(?:nu|click|bid|com)|gnula\.(?:life|nu|space))/i,
    targetOrigin
  );
}

/**
 * Discovers current operational Gnula HD mirrors from https://dominiosgnulahd.com/
 */
export async function resolveActiveGnulaMirrors(): Promise<string[]> {
  const cached = gnulaMirrorsCache.get('mirrors');
  if (cached && cached.length > 0) return cached;

  const discovered: string[] = [];
  try {
    const dirHtml = await fetchTextWithCurlFallback(
      GNULA_DIRECTORY_URL,
      { 'User-Agent': CHROME_UA },
      5000
    );
    if (dirHtml) {
      const re =
        /href=["'](https:\/\/[^"'\s<>]*(?:gnulahd\.(?:nu|click|bid|com)|gnula\.(?:life|nu|space))[^"'\s<>]*)["']/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(dirHtml)) !== null) {
        try {
          const origin = new URL(m[1]).origin;
          if (!isGnulaDirectoryOrigin(origin) && !discovered.includes(origin)) {
            discovered.push(origin);
          }
        } catch {
          // ignore invalid URL
        }
      }
    }
  } catch {
    // fallback to static mirror list
  }

  const ordered = Array.from(new Set([...discovered, activeGnulaOrigin, ...GNULA_MIRRORS])).filter(
    (origin) => !isGnulaDirectoryOrigin(origin)
  );
  if (ordered.length > 0) {
    activeGnulaOrigin = ordered[0];
    gnulaMirrorsCache.set('mirrors', ordered);
  }
  return ordered;
}

export async function resolveActiveGnulaOrigin(): Promise<string> {
  const mirrors = await resolveActiveGnulaMirrors();
  return mirrors[0] || activeGnulaOrigin;
}

export async function getOrderedGnulaMirrors(): Promise<string[]> {
  const cached = gnulaMirrorsCache.get('mirrors');
  if (cached && cached.length > 0) {
    return Array.from(new Set([activeGnulaOrigin, ...cached, ...GNULA_MIRRORS]));
  }
  // Never block interactive search/extract requests for 2s on dominiosgnulahd.com; refresh in background
  void resolveActiveGnulaMirrors().catch(() => undefined);
  return Array.from(new Set([activeGnulaOrigin, ...GNULA_MIRRORS]));
}

export async function fetchGnulaPathWithMirrorFailover(
  relativePathOrUrl: string,
  opts?: { referer?: string; acceptJson?: boolean; timeoutMs?: number; preferredOrigin?: string }
): Promise<{ text: string; origin: string; url: string } | null> {
  const allMirrors = await getOrderedGnulaMirrors();
  const healthyMirrors = allMirrors.filter((origin) => !isGnulaMirrorCoolingDown(origin));
  const baseMirrors = healthyMirrors.length > 0 ? healthyMirrors : allMirrors;
  const preferredOrigin = String(opts?.preferredOrigin || '').trim();
  const mirrors = Array.from(
    new Set(
      preferredOrigin && /^https?:\/\//i.test(preferredOrigin)
        ? [preferredOrigin, ...baseMirrors]
        : baseMirrors
    )
  ).slice(0, 3);

  let relPath = relativePathOrUrl.trim();
  if (/^https?:\/\//i.test(relPath)) {
    try {
      const u = new URL(relPath);
      relPath = `${u.pathname}${u.search}`;
    } catch {
      return null;
    }
  } else if (!relPath.startsWith('/')) {
    relPath = `/${relPath}`;
  }

  const timeoutMs = opts?.timeoutMs || (opts?.acceptJson ? 5200 : 3200);

  const attemptOrigin = async (origin: string): Promise<{ text: string; origin: string; url: string }> => {
    const started = Date.now();
    const fullUrl = `${origin}${relPath}`;
    const { text: html, status } = await fetchTextWithStatusAndCurlFallback(
      fullUrl,
      {
        'User-Agent': CHROME_UA,
        Origin: origin,
        Referer: opts?.referer ? normalizeGnulaUrl(opts.referer, origin) : `${origin}/`,
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        ...(opts?.acceptJson
          ? {
              Accept: 'application/json, text/plain, */*',
              'X-Gn-Scr': '1920x1080|1920x1040|1920x950|1|0|0|8|8|24|0|1|hw',
              'X-Gn-Dev': 'a1b2c3d4e5f6',
              'Sec-Fetch-Dest': 'empty',
              'Sec-Fetch-Mode': 'cors',
              'Sec-Fetch-Site': 'same-origin',
            }
          : {}),
      },
      timeoutMs
    );
    const latencyMs = Date.now() - started;
    const snippet = String(html || '').slice(0, 1400);
    const trimmedStart = String(html || '').trimStart();
    const isValidJsonIfNeeded =
      !opts?.acceptJson || trimmedStart.startsWith('{') || trimmedStart.startsWith('[');
    const is404ErrorPage =
      status === 404 ||
      status === 410 ||
      /<title>[^<]*(?:404|p[áa]gina no encontrada|page not found|nothing found)/i.test(snippet) ||
      /<body[^>]+class=["'][^"']*error404/i.test(snippet);
    if (is404ErrorPage) {
      // A genuine GnulaHD 404 page means the mirror is alive and healthy; never poison its cooldown.
      recordGnulaMirrorOutcome(origin, true, latencyMs, 404);
      const err = new Error('gnula_path_not_found');
      err.name = 'GnulaNotFoundError';
      throw err;
    }
    if (
      html &&
      html.length > 20 &&
      isValidJsonIfNeeded &&
      !/^<\?xml|Access denied|Just a moment\.\.\./i.test(html.slice(0, 300))
    ) {
      recordGnulaMirrorOutcome(origin, true, latencyMs, status || 200);
      activeGnulaOrigin = origin;
      return { text: html, origin, url: fullUrl };
    }
    recordGnulaMirrorOutcome(
      origin,
      false,
      latencyMs,
      status || null,
      !html ? 'timeout_or_empty' : 'blocked_or_invalid',
      snippet
    );
    throw new Error('empty_or_blocked_gnula_mirror');
  };

  // Hedged failover: start ONLY the primary/preferred mirror at t=0 (zero flood on healthy mirrors).
  // Only if mirror 0 stalls past hedgeDelayMs or fails, launch mirror 1 as a single backup.
  if (mirrors.length === 0) return null;
  const hedgeDelayMs = opts?.acceptJson ? 2_400 : 1_400;

  const isNotFoundErr = (err: unknown): boolean =>
    err instanceof Error && err.name === 'GnulaNotFoundError';

  if (mirrors.length === 1) {
    try {
      return await attemptOrigin(mirrors[0]);
    } catch {
      return null;
    }
  }

  return await new Promise<{ text: string; origin: string; url: string } | null>((resolve) => {
    let settled = false;
    let startedCount = 0;
    let failedCount = 0;
    let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
    const totalMirrors = Math.min(3, mirrors.length);

    const finish = (val: { text: string; origin: string; url: string } | null) => {
      if (settled) return;
      settled = true;
      if (hedgeTimer) {
        clearTimeout(hedgeTimer);
        hedgeTimer = null;
      }
      resolve(val);
    };

    const launchMirror = (idx: number) => {
      if (settled || idx >= totalMirrors || idx < startedCount) return;
      startedCount = idx + 1;
      attemptOrigin(mirrors[idx])
        .then((res) => finish(res))
        .catch((err) => {
          if (settled) return;
          if (isNotFoundErr(err)) {
            finish(null);
            return;
          }
          failedCount += 1;
          if (startedCount < totalMirrors) {
            launchMirror(startedCount);
          } else if (failedCount >= totalMirrors) {
            finish(null);
          }
        });
    };

    launchMirror(0);
    hedgeTimer = setTimeout(() => {
      hedgeTimer = null;
      if (!settled && startedCount < 2 && totalMirrors >= 2) {
        launchMirror(1);
      }
    }, hedgeDelayMs);
    hedgeTimer.unref?.();
  });
}

/**
 * Unpacks XOR-encrypted player JSON payload from Gnula HD API
 * XOR key = [103, 78, 55, 100] ('gN7d')
 */
export function gnrdUnpack(base64Payload: string): {
  t?: string;
  langs?: Array<{
    label: string;
    flag?: string;
    servers: Array<{ title: string; src: string }>;
  }>;
  dl?: Array<{ name: string; lang: string; qual: string; url: string }>;
} {
  try {
    const cleanB64 = String(base64Payload || '').trim();
    if (!cleanB64) return {};
    const b = Buffer.from(cleanB64, 'base64');
    const k = [103, 78, 55, 100];
    const a = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) {
      a[i] = b[i] ^ k[i & 3];
    }
    const decoded = new TextDecoder('utf-8').decode(a);
    return JSON.parse(decoded);
  } catch (err) {
    logger.debug({ err }, 'gnrdUnpack_failed');
    return {};
  }
}

export function parseGnulaCardsFromHtml(html: string, origin = activeGnulaOrigin): GnulaCatalogCardItem[] {
  const items: GnulaCatalogCardItem[] = [];
  const seenUrls = new Set<string>();
  const cardRe = /<a\b([^>]*\bclass="[^"]*\bgnrd-card\b[^"]*"[^>]*)>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;

  while ((m = cardRe.exec(html)) !== null) {
    const attrs = m[1] || '';
    const hrefMatch = attrs.match(/\bhref="([^"]+)"/i);
    const rawHref = String(hrefMatch?.[1] || '').trim();
    const block = m[2] || '';
    if (!rawHref || !/\/ver\//i.test(rawHref)) continue;

    const gnulaUrl = normalizeGnulaUrl(rawHref, origin);
    if (!gnulaUrl || seenUrls.has(gnulaUrl)) continue;
    seenUrls.add(gnulaUrl);

    const imgSrcMatch = block.match(/<img[^>]+(?:data-src|src)="([^"]+)"/i);
    const imgAltMatch = block.match(/<img[^>]+alt="([^"]*)"/i);
    const rawImg = imgSrcMatch?.[1] ? imgSrcMatch[1].trim() : '';
    const altTitle = imgAltMatch?.[1] ? imgAltMatch[1].trim() : '';

    const titleSpanMatch = block.match(/<span\s+class="gnrd-card-title">([^<]+)<\/span>/i);
    const titleAttrMatch = attrs.match(/\btitle="([^"]+)"/i);
    const title = decodeBasicHtmlEntities(titleSpanMatch?.[1] || titleAttrMatch?.[1] || altTitle || '').trim();
    if (!title || title.length < 2) continue;

    const ratingMatch = block.match(/class="gnrd-(?:cm-)?rating"[^>]*>★?\s*([\d.]+)/i);
    const rating = ratingMatch?.[1] ? ratingMatch[1].trim() : '';

    const yearMatch = block.match(/<div\s+class="gnrd-card-metaline">[\s\S]*?<span>((?:19|20)\d{2})<\/span>/i);
    const year = yearMatch?.[1] ? yearMatch[1].trim() : 'HD';

    const genresMatch = block.match(/<div\s+class="gnrd-card-genres">([^<]+)<\/div>/i);
    const genres = genresMatch?.[1]
      ? genresMatch[1]
          .split('·')
          .map((g) => decodeBasicHtmlEntities(g).trim())
          .filter(Boolean)
      : [];

    const langs = [...block.matchAll(/<span\s+class="gnrd-lang">([^<]+)<\/span>/gi)].map((lm) => {
      const code = String(lm[1] || '').trim().toUpperCase();
      if (code === 'CAS' || code === 'CAST' || code === 'ES' || code === 'ESP') return 'Castellano';
      if (code === 'LAT') return 'Latino';
      if (code === 'SUB' || code === 'VOSE') return 'VOSE';
      return code;
    });

    const absImg = rawImg ? normalizeGnulaUrl(rawImg, origin) : '';
    const proxiedPoster = absImg ? `/api/img-proxy?url=${encodeURIComponent(absImg)}` : '';

    const slug =
      gnulaUrl
        .split('/ver/')[1]
        ?.replace(/\//g, '')
        .replace(/[^a-zA-Z0-9_-]/g, '') || `${items.length}`;

    // Detect if card came from series/anime sections or has episode badge
    const isSeriesCard =
      /Temporada|Episodio|Cap[íi]tulo|\bS\d+\b/i.test(block) ||
      /Anime|Animaci[óo]n/i.test(genres.join(' ')) && /Sub|LAT/i.test(langs.join(' ')) && /\bseries?\b/i.test(rawHref);

    items.push({
      id: `gnula-${slug}`,
      mediaType: isSeriesCard ? 'tv' : 'movie',
      title,
      originalTitle: title,
      year,
      rating,
      overview:
        'Disponible en reproducción directa HD HLS (Castellano, Español Latino y VOSE vía GnulaHD).',
      poster: proxiedPoster,
      backdrop: proxiedPoster,
      gnulaUrl,
      languages: langs.length > 0 ? Array.from(new Set(langs)) : ['Castellano', 'Latino', 'VOSE'],
      genres,
      sources: ['gnula'],
    });
  }

  // Fallback parser if a Gnula mirror uses alternate card markup (<article> or generic /ver/, /pelicula/, /serie/ anchors)
  if (items.length === 0) {
    const fallbackRe =
      /<a\b([^>]*href=["']([^"']*\/(?:ver|pelicula|serie)\/(?!peliculas\/?$|series\/?$|anime\/?$)[^"']+)["'][^>]*)>([\s\S]{0,1200}?)<\/a>/gi;
    while ((m = fallbackRe.exec(html)) !== null && items.length < 40) {
      const attrs = m[1] || '';
      const rawHref = String(m[2] || '').trim();
      const block = m[3] || '';
      const gnulaUrl = normalizeGnulaUrl(rawHref, origin);
      if (!gnulaUrl || seenUrls.has(gnulaUrl)) continue;

      const imgSrc =
        block.match(/<img[^>]+(?:data-lazy-src|data-src|src)=["']([^"']+)["']/i)?.[1]?.trim() || '';
      const title = decodeBasicHtmlEntities(
        block.match(/<span[^>]*class=["'][^"']*title[^"']*["'][^>]*>([^<]{2,140})<\/span>/i)?.[1] ||
          block.match(/<h[234][^>]*>([^<]{2,140})<\/h[234]>/i)?.[1] ||
          attrs.match(/\btitle=["']([^"']{2,140})["']/i)?.[1] ||
          block.match(/<img[^>]+alt=["']([^"']{2,140})["']/i)?.[1] ||
          ''
      ).trim();
      if (!title || title.length < 2) continue;

      seenUrls.add(gnulaUrl);
      const year = block.match(/\b((?:19|20)\d{2})\b/)?.[1] || 'HD';
      const absImg = imgSrc ? normalizeGnulaUrl(imgSrc, origin) : '';
      const proxiedPoster = absImg ? `/api/img-proxy?url=${encodeURIComponent(absImg)}` : '';
      const slug =
        gnulaUrl
          .split(/\/(?:ver|pelicula|serie)\//i)[1]
          ?.replace(/\//g, '')
          .replace(/[^a-zA-Z0-9_-]/g, '') || `${items.length}`;
      const isSeriesCard = /\/serie\//i.test(rawHref) || /Temporada|Episodio|Cap[íi]tulo|\bS\d+\b/i.test(block);
      items.push({
        id: `gnula-${slug}`,
        mediaType: isSeriesCard ? 'tv' : 'movie',
        title,
        originalTitle: title,
        year,
        rating: '',
        overview:
          'Disponible en reproducción directa HD HLS (Castellano, Español Latino y VOSE vía GnulaHD).',
        poster: proxiedPoster,
        backdrop: proxiedPoster,
        gnulaUrl,
        languages: ['Castellano', 'Latino', 'VOSE'],
        genres: [],
        sources: ['gnula'],
      });
    }
  }

  return items;
}

/**
 * Parses Gnula HD movie or series page HTML for metadata, episode links, PID and Tok
 */
export function parseGnulaHtmlMetadata(html: string, resolvedUrl = ''): GnulaPageMetadata {
  const h1Match =
    html.match(/<span\s+class="gnrd-sr">([^<]+)<\/span>/i) ||
    html.match(/<h1[^>]*class="[^"]*gnrd-fi-title[^"]*"[^>]*>([^<]+)<\/h1>/i);
  const titleTagMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const tagClean = decodeBasicHtmlEntities(String(titleTagMatch?.[1] || ''))
    .replace(/\(((?:19|20)\d{2})\)[\s\S]*$/i, '')
    .replace(/\s*\|\s*Gnula[\s\S]*$/i, '')
    .replace(/^Ver\s+/i, '')
    .replace(/\s+Online[\s\S]*$/i, '')
    .trim();
  const cleanTitle = decodeBasicHtmlEntities(h1Match?.[1] || '').trim() || tagClean;

  const origMatch =
    html.match(/<div\s+class="gnrd-fi-orig">([^<]+)<\/div>/i) ||
    html.match(
      /<span\s+class="gnrd-info-k">T[íi]tulo\s+original<\/span>\s*<span\s+class="gnrd-info-v">([^<]+)<\/span>/i
    ) ||
    html.match(/"alternateName"\s*:\s*"([^"]+)"/i);
  const origTitle = decodeBasicHtmlEntities(origMatch?.[1] || '').trim();

  const yearMatch =
    html.match(/<span\s+class="gnrd-eyebrow">[^<]*?((?:19|20)\d{2})<\/span>/i) ||
    html.match(/<div\s+class="qf"><span\s+class="qf-l">Año<\/span><span\s+class="qf-v">((?:19|20)\d{2})<\/span>/i) ||
    html.match(/"datePublished"\s*:\s*"((?:19|20)\d{2})/i) ||
    String(titleTagMatch?.[1] || '').match(/\(((?:19|20)\d{2})\)/);
  const year = yearMatch?.[1] ? yearMatch[1].trim() : '';

  const ratingMatch = html.match(/<span\s+class="gnrd-m-rating"[^>]*>★?\s*([\d.]+)/i);
  const rating = ratingMatch?.[1] ? ratingMatch[1].trim() : '';

  const isoDur = html.match(/"duration"\s*:\s*"(PT[^"]+)"/i)?.[1] || '';
  const durMatch =
    html.match(/<span>(\d+\s*hr\.?\s*\d*\s*min\.?|\d+\s*min)<\/span>/i) ||
    html.match(/Duraci[oó]n\s*(?:<[^>]+>\s*)*(\d+\s*hr\.?\s*\d*\s*min\.?|\d+\s*min\.?)/i);
  const durationText = durMatch?.[1] ? durMatch[1].trim() : '';
  const durationMin =
    parseDurationTextToMinutes(isoDur) || parseDurationTextToMinutes(durationText) || 0;

  const director = decodeBasicHtmlEntities(
    html.match(/"director"\s*:\s*\[\s*\{[^}]*"name"\s*:\s*"([^"]+)"/i)?.[1]?.trim() ||
      html.match(/"director"\s*:\s*\{\s*[^}]*"name"\s*:\s*"([^"]+)"/i)?.[1]?.trim() ||
      ''
  ).trim();

  const pMatch = html.match(/<p\s+class="gnrd-fi-syn[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
  const overview = pMatch?.[1]
    ? decodeBasicHtmlEntities(pMatch[1].replace(/<[^>]+>/g, '')).trim()
    : '';

  const bgMatch = html.match(
    /class="gnrd-fi-bg\s*"[^>]*style="background-image:url\(['"]([^'"]+)['"]\)"/i
  );
  const backdrop = bgMatch?.[1] ? bgMatch[1].trim() : '';

  const posterMatch = html.match(/<meta\s+itemprop="image"\s+content="([^"]+)"/i);
  const poster = posterMatch?.[1] ? posterMatch[1].trim() : '';

  const genres = [...html.matchAll(/class="gnrd-fi-genre"[^>]*>([^<]+)</gi)]
    .map((gm) => decodeBasicHtmlEntities(String(gm[1] || '')).trim())
    .filter(Boolean);

  const pidTokMatch = html.match(
    /var\s+_gnrdPid\s*=\s*(\d+)\s*,\s*_gnrdTok\s*=\s*["']([a-f0-9]+)["']/i
  );
  const pid = pidTokMatch ? parseInt(pidTokMatch[1], 10) : 0;
  const token = pidTokMatch ? pidTokMatch[2] : '';

  const episodeUrls: Record<string, string> = {};
  const epRe = /href=["']((?:https?:\/\/[^"']*gnulahd\.[^"'/]+)?\/[^"']*?-(\d+)x0?(\d+)\/?(?:\?[^"']*)?)["']/gi;
  let epM: RegExpExecArray | null;
  while ((epM = epRe.exec(html)) !== null) {
    const key = `${parseInt(epM[2], 10)}x${parseInt(epM[3], 10)}`;
    if (!episodeUrls[key]) {
      episodeUrls[key] = normalizeGnulaUrl(epM[1]);
    }
  }

  const isTvShow =
    Object.keys(episodeUrls).length > 0 ||
    /id=["']gnrd-cta-play["'][^>]*href=["'][^"']*-\d+x\d+/i.test(html) ||
    /gnrd-eplist/i.test(html);

  return {
    cleanTitle: cleanTitle || origTitle,
    origTitle,
    year,
    rating,
    durationText,
    durationMin,
    director,
    genres,
    overview,
    poster,
    backdrop,
    isTvShow,
    episodeUrls,
    pid,
    token,
    resolvedUrl,
    html,
  };
}

export async function fetchGnulaPageMetadata(pageUrl: string): Promise<GnulaPageMetadata | null> {
  const cleanUrl = normalizeGnulaUrl(pageUrl);
  if (!cleanUrl) return null;

  const cached = gnulaPageMetaCache.get(cleanUrl);
  if (cached) return cached;

  let preferredOrigin = '';
  try {
    const parsedOrigin = new URL(cleanUrl).origin;
    if (GNULA_MIRRORS.includes(parsedOrigin)) {
      preferredOrigin = parsedOrigin;
    }
  } catch {
    preferredOrigin = '';
  }

  const res = await fetchGnulaPathWithMirrorFailover(cleanUrl, {
    timeoutMs: 3200,
    ...(preferredOrigin ? { preferredOrigin } : {}),
  });
  if (!res?.text) return null;

  const meta = parseGnulaHtmlMetadata(res.text, res.url);
  gnulaPageMetaCache.set(cleanUrl, meta);
  gnulaPageMetaCache.set(res.url, meta);
  return meta;
}

export function verifyGnulaMetaMatch(
  meta: Pick<
    GnulaPageMetadata,
    'cleanTitle' | 'origTitle' | 'year' | 'durationMin' | 'director' | 'isTvShow'
  > & { pid?: number },
  opts: {
    titleHints: string[];
    expectedYear?: string;
    expectedDirector?: string;
    expectedRuntimeMin?: number;
    expectedMediaType?: 'movie' | 'tv';
  }
): { ok: boolean; exactYear: boolean; reason?: string } {
  if (opts.expectedMediaType === 'movie' && meta.isTvShow) {
    return { ok: false, exactYear: false, reason: 'tv_show_not_movie' };
  }
  if (opts.expectedMediaType === 'tv' && !meta.isTvShow && (meta.pid ?? 0) > 0) {
    // A series hub page has isTvShow=true and pid=0; an episode page has pid>0. A movie /ver/ page has pid>0 and isTvShow=false.
    return { ok: false, exactYear: false, reason: 'movie_not_tv_show' };
  }

  const candidateTitles = [meta.cleanTitle, meta.origTitle].filter(Boolean);
  const matchingTitle =
    candidateTitles.find((t) => areTitlesStrictlyEqual(t, opts.titleHints)) ||
    candidateTitles[0] ||
    undefined;

  const isTv = opts.expectedMediaType === 'tv' || meta.isTvShow;
  return isMetadataCompatibleForMedia({
    candidateTitle: matchingTitle,
    targetTitleHints: opts.titleHints,
    candidateYear: meta.year || undefined,
    expectedYear: opts.expectedYear,
    candidateDirector: isTv ? undefined : meta.director || undefined,
    expectedDirector: isTv ? undefined : opts.expectedDirector,
    candidateRuntimeMin: isTv ? undefined : meta.durationMin || undefined,
    expectedRuntimeMin: isTv ? undefined : opts.expectedRuntimeMin,
  });
}
