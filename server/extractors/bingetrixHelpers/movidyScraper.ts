import { detectVodAudioFromMarkup } from '../httpHelperParts/vodAudioMarkup.ts';
import { detectVodAudioLanguage, getVodAudioLabel } from '../../../shared/vodAudioLanguage.ts';
import { logger } from '../../utils/logger.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import {
  CHROME_UA,
  type TrackRecord,
  areTitlesStrictlyEqual,
  buildHlsProxyUrl,
  curlGetText,
  decodeBasicHtmlEntities,
  fetchTextWithCurlFallback,
  fetchTextWithStatusAndCurlFallback,
  generateSpanishTitleHints,
  isMetadataCompatibleForMedia,
  normalizeTitleForMatch,
  parseDurationTextToMinutes,
} from '../httpHelpers.ts';
import { unpackVidhideToHls } from '../vidhideHelpers/directHostUnpackers.ts';
import {
  isLearnedEntityInCooldown,
  isSignalLearningOutageFreezeActive,
  recordSignalOutcome,
} from '../../services/signalLearningEngine.ts';

const movidyPageMetaCache = new LruTtlCache<string, MovidyPageMetadata>(350, 15 * 60 * 1000);
const movidyUrlLookupCache = new LruTtlCache<string, { url: string | null; ts: number }>(
  300,
  10 * 60 * 1000
);

export interface MovidyPageMetadata {
  isTvShow: boolean;
  cleanTitle: string;
  year: string;
  durationText: string;
  director: string;
  cast: { id: number; name: string; character: string }[];
  overview: string;
  html: string;
}

export const MOVIDY_MIRRORS = [
  'https://movidy.work',
  'https://movidy.pw',
  'https://movidy.cc',
];
export const MOVIDY_ORIGIN = MOVIDY_MIRRORS[0];
let activeMovidyOrigin = MOVIDY_ORIGIN;

export interface MovidyParsedCard {
  movidyUrl: string;
  slug: string;
  title: string;
  originalTitle: string;
  altTitle?: string;
  posterUrl: string;
  year: string;
}

interface MirrorCooldownState {
  fails: number;
  until: number;
  lastFailAt: number;
}

const MOVIDY_MIRROR_COOLDOWN_MS = 3 * 60 * 1000;
const MOVIDY_MIRROR_COOLDOWN_MAX = 16;
const movidyMirrorCooldownMap = new Map<string, MirrorCooldownState>();

export function resetMovidyCaches(): void {
  movidyPageMetaCache.clear();
  movidyUrlLookupCache.clear();
  movidyMirrorCooldownMap.clear();
}

export function parseMovidyCardsFromHtml(
  html: string,
  origin = MOVIDY_ORIGIN
): MovidyParsedCard[] {
  if (!html) return [];
  const cards: MovidyParsedCard[] = [];
  const seenUrls = new Set<string>();

  const toAbsPoster = (rawPoster: string): string => {
    const p = decodeBasicHtmlEntities(rawPoster).trim();
    if (!p || p.startsWith('data:')) return '';
    if (p.startsWith('//')) return `https:${p}`;
    if (p.startsWith('http')) return normalizeMovidyUrl(p);
    return `${origin}${p.startsWith('/') ? p : `/${p}`}`;
  };

  const pushCard = (rawHref: string, rawTitle: string, rawPoster: string, rawYear = '') => {
    const movidyUrl = normalizeMovidyUrl(decodeBasicHtmlEntities(rawHref));
    if (!movidyUrl || !/\/ver\//i.test(movidyUrl) || seenUrls.has(movidyUrl)) return;
    const cleanTitle = decodeBasicHtmlEntities(rawTitle).replace(/\s+/g, ' ').trim();
    if (!cleanTitle || cleanTitle.length < 2) return;
    seenUrls.add(movidyUrl);
    const slug =
      movidyUrl
        .split('/ver/')[1]
        ?.replace(/\//g, '')
        .replace(/[^a-zA-Z0-9_-]/g, '') || `${cards.length}`;
    cards.push({
      movidyUrl,
      slug,
      title: cleanTitle,
      originalTitle: cleanTitle.replace(/\s*\([^)]*\)/g, '').trim() || cleanTitle,
      altTitle: cleanTitle.match(/\(([^)]+)\)/)?.[1]?.trim(),
      posterUrl: toAbsPoster(rawPoster),
      year: /^(?:19|20)\d{2}$/.test(rawYear) ? rawYear : 'HD',
    });
  };

  const extractHeadingText = (htmlBlock: string, tagPattern: string): string => {
    const re = new RegExp(`<(${tagPattern})\\b[^>]*>([\\s\\S]*?)<\\/\\1>`, 'i');
    const match = re.exec(htmlBlock);
    if (!match?.[2]) return '';
    return decodeBasicHtmlEntities(match[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  };

  // Pass 1: Classic Movidy list markup
  const classicRe =
    /<li\b[^>]*>\s*<a\s+[^>]*href=["']((?:https?:\/\/(?:www\.)?movidy\.[a-z]+)?\/ver\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = classicRe.exec(html)) !== null) {
    const href = String(m[1] || '').trim();
    const block = m[2] || '';
    const itemHeadingMatch = block.match(
      /<(h[23])\b[^>]*class=["'][^"']*item-title[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i
    );
    const extractedTitle =
      (itemHeadingMatch?.[2]
        ? decodeBasicHtmlEntities(itemHeadingMatch[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
        : '') ||
      extractHeadingText(block, 'h[23]') ||
      block.match(/<img[^>]+alt=["']([^"']{2,140})["']/i)?.[1] ||
      '';
    const posterMatch = block.match(/<img[^>]+(?:data-lazy-src|data-src|src)=["']([^"']+)["']/i);
    const yearMatch = block.match(/\b((?:19|20)\d{2})\b/);
    if (extractedTitle) {
      pushCard(href, extractedTitle, posterMatch?.[1] || '', yearMatch?.[1] || '');
    }
  }

  // Pass 2: Generic anchor/article fallback if markup changes
  if (cards.length === 0) {
    const genericRe =
      /<a\b([^>]*href=["']((?:https?:\/\/(?:www\.)?movidy\.[a-z]+)?\/ver\/[^"']+)["'][^>]*)>([\s\S]{0,900}?)<\/a>/gi;
    while ((m = genericRe.exec(html)) !== null) {
      const attrs = m[1] || '';
      const href = String(m[2] || '').trim();
      const block = m[3] || '';
      const titleAttr = attrs.match(/\btitle=["']([^"']{2,140})["']/i)?.[1] || '';
      const spanTitleRaw = block.match(
        /<span[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/span>/i
      )?.[1];
      const spanTitle = spanTitleRaw
        ? decodeBasicHtmlEntities(spanTitleRaw.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
        : '';
      const heading =
        extractHeadingText(block, 'h[234]') ||
        spanTitle ||
        block.match(/<img[^>]+alt=["']([^"']{2,140})["']/i)?.[1] ||
        titleAttr;
      const poster =
        block.match(/<img[^>]+(?:data-lazy-src|data-src|src)=["']([^"']+)["']/i)?.[1] || '';
      const yearMatch = block.match(/\b((?:19|20)\d{2})\b/);
      if (heading) {
        pushCard(href, heading, poster, yearMatch?.[1] || '');
      }
    }
  }

  return cards;
}

function isMovidyMirrorCoolingDown(origin: string): boolean {
  if (isSignalLearningOutageFreezeActive()) return false;
  if (isLearnedEntityInCooldown('vod', 'vod_mirror', `movidy:${origin}`)) {
    return true;
  }
  const st = movidyMirrorCooldownMap.get(origin);
  if (!st) return false;
  if (st.until <= Date.now()) {
    if (st.until > 0) movidyMirrorCooldownMap.delete(origin);
    return false;
  }
  return st.until > 0;
}

function recordMovidyMirrorOutcome(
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
    entityKey: `movidy:${origin}`,
    ok,
    latencyMs,
    httpStatus,
    errorMessage,
    htmlSnippet,
    source: 'runtime',
  });
  if (ok) {
    movidyMirrorCooldownMap.delete(origin);
    return;
  }
  if (isSignalLearningOutageFreezeActive()) {
    return;
  }
  const now = Date.now();
  const prev = movidyMirrorCooldownMap.get(origin);
  if (prev && now - prev.lastFailAt < 2_000) {
    return;
  }
  const fails = (prev?.fails || 0) + 1;
  if (movidyMirrorCooldownMap.size >= MOVIDY_MIRROR_COOLDOWN_MAX && !prev) {
    const oldest = movidyMirrorCooldownMap.keys().next().value;
    if (oldest) movidyMirrorCooldownMap.delete(oldest);
  }
  movidyMirrorCooldownMap.set(origin, {
    fails,
    until: fails >= 3 ? now + MOVIDY_MIRROR_COOLDOWN_MS : 0,
    lastFailAt: now,
  });
}

export function isMovidyVerUrl(rawUrl: string): boolean {
  try {
    const url = new URL(String(rawUrl || '').trim());
    return /^https?:$/.test(url.protocol) && !url.username && !url.password && !url.port &&
      /^(?:www\.)?movidy\.(?:work|pw|tv|ws|cc)$/i.test(url.hostname) &&
      /^\/ver\/[a-z0-9][a-z0-9_-]*\/?$/i.test(url.pathname);
  } catch {
    return false;
  }
}

export function normalizeMovidyUrl(rawUrl: string): string {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  if (s.startsWith('/')) return `${MOVIDY_ORIGIN}${s}`;
  return s.replace(/^https?:\/\/(?:www\.)?movidy\.(?:pw|tv|ws|cc)\b/i, MOVIDY_ORIGIN);
}

export async function fetchMovidyWithMirrorFailover(
  relPathOrUrl: string,
  refererPath = '/',
  timeoutMs = 5000,
  acceptHtml?: (html: string, origin: string) => boolean
): Promise<string> {
  let relPath = relPathOrUrl.trim();
  if (/^https?:\/\//i.test(relPath)) {
    try {
      const u = new URL(relPath);
      relPath = `${u.pathname}${u.search}`;
    } catch {
      return '';
    }
  } else if (!relPath.startsWith('/')) {
    relPath = `/${relPath}`;
  }

  const allMirrors = Array.from(new Set([activeMovidyOrigin, ...MOVIDY_MIRRORS]));
  const healthyMirrors = allMirrors.filter((origin) => !isMovidyMirrorCoolingDown(origin));
  const availableMirrors = healthyMirrors.length > 0 ? healthyMirrors : allMirrors;
  const mirrors = availableMirrors.slice(0, acceptHtml ? 3 : 2);
  try {
    return await Promise.any(
      mirrors.map(async (origin) => {
        const started = Date.now();
        const { text: html, status } = await fetchTextWithStatusAndCurlFallback(
          `${origin}${relPath}`,
          {
            'User-Agent': CHROME_UA,
            Origin: origin,
            Referer: `${origin}${refererPath}`,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
          },
          timeoutMs
        );
        const latencyMs = Date.now() - started;
        const snippet = String(html || '').slice(0, 1500);
        const is404Status = status === 404 || status === 410;
        const is404Html = /<title>\s*404|p[áa]gina no encontrada|not found<\/title>/i.test(snippet);
        if (is404Status || is404Html) {
          // A genuine 404 means the mirror is online and healthy; never poison its cooldown!
          recordMovidyMirrorOutcome(origin, true, latencyMs, 404);
          throw new Error('movidy_path_not_found');
        }
        if (
          html &&
          html.length > 200 &&
          !/Access denied|Just a moment\.\.\.|Page cannot be displayed/i.test(html.slice(0, 350))
        ) {
          recordMovidyMirrorOutcome(origin, true, latencyMs, status || 200);
          if (acceptHtml && !acceptHtml(html, origin)) throw new Error('movidy_no_matching_results');
          activeMovidyOrigin = origin;
          return html;
        }
        recordMovidyMirrorOutcome(
          origin,
          false,
          latencyMs,
          status || null,
          !html ? 'timeout_or_empty' : 'waf_or_error_page',
          snippet
        );
        throw new Error('empty_or_blocked_movidy_mirror');
      })
    );
  } catch {
    return '';
  }
}

function movidyNumericTitleVariants(title: string): string[] {
  const clean = normalizeTitleForMatch(title.replace(/\s*\(\d{4}\)\s*$/, ''));
  if (!/^\d+(?: \d+)*$/.test(clean)) return [];
  const digits = clean.replace(/ /g, '');
  const variants = new Set([digits]);
  if (/^(?:\d{2}){2,4}$/.test(digits) && !/^(?:19|20)\d{2}$/.test(digits)) {
    const groups = digits.match(/\d{2}/g);
    if (groups) variants.add(groups.join(' '));
  }
  return [...variants];
}

export function buildMovidySlugCandidates(hints: string[], expectedYear?: string): string[] {
  const bareSlugs = new Set<string>();
  const yearSlugs = new Set<string>();
  const hasYear = Boolean(expectedYear && /^\d{4}$/.test(expectedYear));
  for (const h of [...hints, ...hints.flatMap(movidyNumericTitleVariants)]) {
    const clean = String(h || '')
      .replace(/\s*\([^)]*\)/g, '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/&/g, ' y ')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (clean.length >= 2) {
      bareSlugs.add(clean);
      if (hasYear) {
        yearSlugs.add(`${clean}-${expectedYear}`);
      }
    }
  }
  return Array.from(new Set([...bareSlugs, ...yearSlugs])).slice(0, 6);
}

function extractNuploadPageIframe(html: string): string | null {
  const re = /<iframe[^>]+src=["'](https?:\/\/[^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const cand = String(m[1] || '').trim();
    if (!cand) continue;
    // Skip placeholder decoy embed (`/e/123`) and analytics/ad iframes
    if (/\/e\/123(?:$|[/?#])|googletagmanager|doubleclick|googlesyndication|youtube\.com/i.test(cand)) {
      continue;
    }
    return cand;
  }
  return null;
}

export async function decodeNuploadToHls(
  embedUrlOrB64: string,
  signal?: AbortSignal
): Promise<{ rawM3u8: string; proxyUrl: string } | null> {
  try {
    if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
    let embedUrl = embedUrlOrB64.trim();
    if (!embedUrl.startsWith('http')) {
      embedUrl = Buffer.from(embedUrl, 'base64').toString('utf8').trim();
    }
    if (!embedUrl.startsWith('http')) return null;
    if (!embedUrl.includes('?')) {
      embedUrl += '?h=';
    }

    const html = await fetchTextWithCurlFallback(
      embedUrl,
      {
        Referer: `${MOVIDY_ORIGIN}/`,
        'User-Agent': CHROME_UA,
      },
      4500
    );
    if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
    if (!html) return null;

    const forEachMatch = html.match(/([a-zA-Z0-9_]+)\.forEach\([\s\S]{0,200}?-\s*(\d+)\)/);
    const offsetMatch = forEachMatch
      ? forEachMatch
      : html.match(/\.forEach\([\s\S]{0,200}?-\s*(\d+)\s*\)/);
    const offset = offsetMatch ? parseInt(offsetMatch[2] || offsetMatch[1], 10) : 0;

    const arrMatch =
      html.match(/var\s+[a-zA-Z0-9_]+\s*=\s*(\[\s*["'][A-Za-z0-9+/=]{16,}["'][\s\S]*?\])/) ||
      (forEachMatch ? html.match(new RegExp(`var\\s+${forEachMatch[1]}\\s*=\\s*(\\[[^\\]]+\\])`)) : null) ||
      html.match(/var\s+[a-zA-Z0-9_]+\s*=\s*(\[[^\]]+\])/);
    const sesMatch = html.match(/var\s+sesz\s*=\s*["']([^"']+)["']/i);

    if (offset && arrMatch && sesMatch) {
      try {
        const encodedItems: string[] = JSON.parse(arrMatch[1]);
        const baseStream = encodedItems
          .map((item) => {
            const decodedDigits = Buffer.from(item, 'base64').toString('utf8').replace(/\D/g, '');
            return String.fromCharCode(parseInt(decodedDigits, 10) - offset);
          })
          .join('');

        const rawM3u8 = `${baseStream}?s=${sesMatch[1]}`;
        const embedOrigin = new URL(embedUrl).origin + '/';
        return {
          rawM3u8,
          proxyUrl: buildHlsProxyUrl(rawM3u8, embedOrigin),
        };
      } catch {
        // ignore parse error and proceed to fallback
      }
    }

    // Fallback: nested vidhide / vidara / streamwish / smoothpre iframe inside nupload.my
    const nestedIframe = extractNuploadPageIframe(html);
    if (nestedIframe && /vidaraa?|vidhide|smoothpre|earnvids|streamwish|filelions|hglink|hlswish/i.test(nestedIframe)) {
      const unpacked = await unpackVidhideToHls(nestedIframe);
      if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
      if (unpacked) return unpacked;
    }

    return null;
  } catch (err) {
    if (signal?.aborted || (err as { name?: string })?.name === 'AbortError') throw err;
    return null;
  }
}

export async function resolveMovidyEmbedTrack(
  embedUrlOrB64: string,
  signal?: AbortSignal
): Promise<
  | { mode: 'hls'; rawM3u8: string; proxyUrl: string }
  | { mode: 'embed'; embedUrl: string }
  | null
> {
  try {
    if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
    let embedUrl = embedUrlOrB64.trim();
    if (!embedUrl.startsWith('http')) {
      embedUrl = Buffer.from(embedUrl, 'base64').toString('utf8').trim();
    }
    if (!embedUrl.startsWith('http')) return null;

    const hls = await decodeNuploadToHls(embedUrl, signal);
    if (hls) {
      return { mode: 'hls', rawM3u8: hls.rawM3u8, proxyUrl: hls.proxyUrl };
    }

    const targetWithQuery = embedUrl.includes('?') ? embedUrl : `${embedUrl}?h=`;
    const html = await fetchTextWithCurlFallback(
      targetWithQuery,
      { Referer: `${MOVIDY_ORIGIN}/`, 'User-Agent': CHROME_UA },
      4000
    );
    if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
    if (!html) return null;

    const nestedIframe = extractNuploadPageIframe(html);
    if (!nestedIframe) return null;

    // Quickly check that the nested iframe does not serve a 404 dead page
    const iframeCheck = await curlGetText(
      nestedIframe,
      { Referer: `${new URL(targetWithQuery).origin}/`, 'User-Agent': CHROME_UA },
      3,
      true,
      true,
      signal
    ).catch((err) => {
      if (signal?.aborted || (err as { name?: string })?.name === 'AbortError') throw err;
      return { text: '' };
    });
    if (iframeCheck.text && /<title>\s*404|not found<\/title>|file was deleted|no longer available/i.test(iframeCheck.text.slice(0, 1200))) {
      return null;
    }

    return { mode: 'embed', embedUrl: nestedIframe };
  } catch (err) {
    if (signal?.aborted || (err as { name?: string })?.name === 'AbortError') throw err;
    return null;
  }
}

export function parseMovidyHtmlMetadata(html: string): MovidyPageMetadata {
  const isTvShow = /\bid\s*=\s*["']eps["']|\bclass\s*=\s*["'][^"']*\beps-list\b/i.test(html);
  const heading = html.match(/<h[12]\b[^>]*>\s*Ver\s+([\s\S]*?)\s+Movidy\s*<\/h[12]>/i)?.[1];
  const pageTitle = html.match(/<title\b[^>]*>\s*Ver\s+([^<]+?)\s*(?:[-|–]\s*)Movidy\s*<\/title>/i)?.[1];
  const cleanTitle = decodeBasicHtmlEntities((heading || pageTitle || '').replace(/<[^>]+>/g, '')).trim();

  const numbersBlock =
    html.match(/<div\s+class="numbers">([\s\S]*?)<\/div>\s*<div\s+class="links">/i)?.[1] ||
    html.match(/<div\s+class="numbers">([\s\S]{0,400})/i)?.[1] ||
    '';
  const yearMatch = numbersBlock.match(/<span>\s*(19\d{2}|20\d{2})\s*<\/span>/i);
  const year = yearMatch?.[1] ? yearMatch[1].trim() : '';
  const durMatch = numbersBlock.match(/<span>\s*(\d+h\s*\d*m(?:in)?|\d+\s*min)\s*<\/span>/i);
  const durationText = durMatch?.[1] ? durMatch[1].trim() : '';

  const linksBlock =
    html.match(/<div\s+class="links">([\s\S]*?)<\/div>\s*<p>/i)?.[1] || '';
  const dirMatch = linksBlock.match(/<b>\s*Director:\s*<\/b>\s*<a[^>]*>([^<]+)<\/a>/i);
  const director = dirMatch?.[1] ? decodeBasicHtmlEntities(dirMatch[1]).trim() : '';

  const castBlock = linksBlock.split(/<b>\s*Reparto:\s*<\/b>/i)[1] || '';
  const castNames = [...castBlock.matchAll(/<a[^>]*>([^<]+)<\/a>/gi)]
    .map((m) => decodeBasicHtmlEntities(String(m[1] || '')).replace(/,+$/, '').trim())
    .filter(Boolean)
    .slice(0, 8);
  const cast = castNames.map((name, idx) => ({
    id: idx + 1,
    name,
    character: 'Reparto',
  }));

  const pMatch = html.match(/<div\s+class="links">[\s\S]*?<\/div>\s*<p>([\s\S]*?)<\/p>/i);
  const overview = pMatch?.[1]
    ? decodeBasicHtmlEntities(pMatch[1].replace(/<[^>]+>/g, '')).trim()
    : '';

  return {
    isTvShow,
    cleanTitle,
    year,
    durationText,
    director,
    cast,
    overview,
    html,
  };
}

export async function fetchMovidyPageMetadata(
  movidyVerUrl: string
): Promise<MovidyPageMetadata | null> {
  try {
    const cleanUrl = normalizeMovidyUrl(movidyVerUrl);
    if (!isMovidyVerUrl(cleanUrl)) return null;

    const cached = movidyPageMetaCache.get(cleanUrl);
    if (cached) return cached;

    const html = await fetchMovidyWithMirrorFailover(cleanUrl, '/pelis/', 5000, (candidate) =>
      Boolean(parseMovidyHtmlMetadata(candidate).cleanTitle)
    );
    if (!html) return null;
    const meta = parseMovidyHtmlMetadata(html);
    movidyPageMetaCache.set(cleanUrl, meta);
    return meta;
  } catch {
    return null;
  }
}

function isolateMovidyEpisodeHtml(
  html: string,
  season?: number,
  episode?: number
): string {
  if (!html || !season || !episode) return html;

  let workingHtml = html;
  const seasonStartRe = new RegExp(
    `<(?:ul|div)[^>]*\\bdata-(?:temp|season)\\s*=\\s*["']0*${season}["'][^>]*>`,
    'i'
  );
  const seasonStartMatch = seasonStartRe.exec(workingHtml);
  let seasonSlice = '';
  if (seasonStartMatch) {
    const startIdx = seasonStartMatch.index + seasonStartMatch[0].length;
    const afterStart = workingHtml.slice(startIdx);
    const nextSeasonMatch = /<(?:ul|div)[^>]*\bdata-(?:temp|season)\s*=\s*["']\d+["'][^>]*>|<\/ul>|id=["']comments["']/i.exec(
      afterStart
    );
    seasonSlice = nextSeasonMatch ? afterStart.slice(0, nextSeasonMatch.index) : afterStart.slice(0, 28000);
    workingHtml = seasonSlice;
  }

  if (!seasonSlice && /<(?:ul|div)[^>]*\bdata-(?:temp|season)\s*=\s*["']\d+["']/i.test(html)) return '';
  // Without season containers, only a fully qualified episode label can identify the season.
  const unscopedEpisode = new RegExp(`\\b(?:${season}x0*${episode}|s0*${season}e0*${episode})\\b`, 'i');
  if (!seasonSlice) {
    return [...html.matchAll(/<li\b[^>]*>[\s\S]*?<\/li>/gi)]
      .map(match => match[0])
      .find(item => {
        const openingTag = item.slice(0, item.indexOf('>') + 1);
        const explicitSeason = openingTag.match(/\bdata-(?:temp|season)\s*=\s*["'](\d+)["']/i)?.[1];
        const explicitEpisode = openingTag.match(/\bdata-(?:num|ep|episode)\s*=\s*["'](\d+)["']/i)?.[1];
        const matches = unscopedEpisode.test(item) || (Number(explicitSeason) === season && Number(explicitEpisode) === episode);
        return matches && /\b(?:play-url|data-(?:url|embed))\b/i.test(item);
      }) || '';
  }

  const explicitAttrPat = new RegExp(
    `<(?:li|div)[^>]*\\bdata-(?:num|ep|episode)\\s*=\\s*["']0*${episode}["'][^>]*>([\\s\\S]*?)(?=<(?:li|div)[^>]*\\bdata-(?:num|ep|episode)|<\\/ul>|$)`,
    'i'
  );
  const explicitAttrMatch = workingHtml.match(explicitAttrPat);
  if (explicitAttrMatch?.[0] && /play-url|data-(?:url|embed)/i.test(explicitAttrMatch[0])) {
    return explicitAttrMatch[0];
  }

  // Movidy renders episodes as ordered <li> items inside <div class="eps-list" data-(?:temp|season)="S">
  // with alt="Episodio N" or episode titles in <h3>...</h3> (which often omit "Episodio N").
  const liItems = [...workingHtml.matchAll(/<li\b[^>]*>[\s\S]*?<\/li>/gi)].map((m) => m[0]);
  if (liItems.length > 0) {
    const labelRe = new RegExp(
      `(?:\\b${season}x0*${episode}\\b|\\bEpisodio\\s+0*${episode}\\b|\\bCap(?:[ií]tulo)?\\.?\\s*0*${episode}\\b)`,
      'i'
    );
    const labeledLi = liItems.find((li) => labelRe.test(li) && /play-url|data-(?:url|embed)/i.test(li));
    if (labeledLi) {
      return labeledLi;
    }
    if (seasonSlice && episode >= 1 && episode <= liItems.length) {
      const positionalLi = liItems[episode - 1];
      if (positionalLi && /play-url|data-(?:url|embed)/i.test(positionalLi)) {
        return positionalLi;
      }
    }
  }

  const fallbackLabelPat = new RegExp(
    `(?:>${season}x0*${episode}\\b|Episodio\\s+0*${episode}\\b|Cap(?:[ií]tulo)?\\s*0*${episode}\\b)[\\s\\S]{0,600}?(?=<\\/li>|$)`,
    'i'
  );
  const fallbackMatch = workingHtml.match(fallbackLabelPat);
  if (fallbackMatch?.[0] && /play-url/i.test(fallbackMatch[0])) {
    return fallbackMatch[0];
  }

  // Never offer another episode's mirrors when this episode cannot be identified.
  return '';
}

export function extractMovidyTracksFromHtml(
  html: string,
  slugHint = 'movidy',
  opts?: { season?: number; episode?: number; preferLang?: string }
): TrackRecord[] {
  const scopedHtml = isolateMovidyEpisodeHtml(html, opts?.season, opts?.episode);
  const trackRegex =
    /<(li|span|button|div|a)\b([^>]*\b(?:play-url|data-url|data-embed)\b[^>]*)>([\s\S]*?)<\/\1>/gi;
  const rawTracks: TrackRecord[] = [];
  const tracksByUrl = new Map<string, TrackRecord>();
  let match: RegExpExecArray | null;

  while ((match = trackRegex.exec(scopedHtml)) !== null) {
    const attrs = String(match[2] || '');
    const rawInnerHtml = String(match[3] || '').trim();
    const isPlayUrlNode = /\bplay-url\b/i.test(attrs) || /\bdata-(?:url|embed)\s*=/i.test(attrs);
    if (!isPlayUrlNode) continue;
    const candidates = [...attrs.matchAll(/\bdata-(?:url|embed|src|link)\s*=\s*["']([^"']+)["']/gi)];
    const urls = candidates.flatMap(([, value]) => {
      const source = decodeBasicHtmlEntities(value).trim();
      if (!source || /^array$/i.test(source)) return [];
      const decoded = /^https?:\/\//i.test(source) ? source : Buffer.from(source, 'base64').toString('utf8').trim();
      try {
        const url = new URL(decoded);
        return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password
          ? [{ source, resolved: url.href }] : [];
      } catch {
        return [];
      }
    });
    const first = urls[0];
    if (!first) continue;
    const { source: dataUrl, resolved: testUrl } = first;

    const lang = detectVodAudioFromMarkup(attrs, rawInnerHtml) || 'OTHER';
    const previous = tracksByUrl.get(testUrl);
    if (previous) {
      if (previous.lang === 'OTHER' && lang !== 'OTHER') {
        previous.lang = lang;
        previous.label = `${getVodAudioLabel(lang)} · Movidy`;
      }
      continue;
    }
    const label = `${getVodAudioLabel(lang)} · Movidy`;
    const track: TrackRecord = {
      id: `movidy-${slugHint}-${lang.toLowerCase()}-${rawTracks.length + 1}`,
      label,
      lang,
      quality: 'HD HLS',
      sourceUrl: dataUrl,
      resolverType: 'movidy_embed',
    };
    tracksByUrl.set(testUrl, track);
    rawTracks.push(track);
  }

  const preferred = detectVodAudioLanguage(opts?.preferLang) || 'ES';
  const fallback: Record<string, number> = { ES: 1, LAT: 2, VOSE: 3, EN: 4 };
  const score = (lang: string) => lang === preferred ? 0 : (fallback[lang] ?? 9);
  return rawTracks.sort((a, b) => score(a.lang) - score(b.lang));
}

export function verifyMovidyMetaMatch(
  meta: Pick<MovidyPageMetadata, 'isTvShow' | 'cleanTitle' | 'year' | 'durationText' | 'director'>,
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
  if (opts.expectedMediaType === 'tv' && !meta.isTvShow) {
    return { ok: false, exactYear: false, reason: 'movie_not_tv_show' };
  }
  if (!meta.cleanTitle || !meta.cleanTitle.trim()) {
    return { ok: false, exactYear: false, reason: 'missing_title' };
  }
  const isTv = opts.expectedMediaType === 'tv' || meta.isTvShow;
  const candRuntimeMin = parseDurationTextToMinutes(meta.durationText);
  return isMetadataCompatibleForMedia({
    candidateTitle: meta.cleanTitle,
    targetTitleHints: opts.titleHints,
    candidateYear: meta.year || undefined,
    expectedYear: opts.expectedYear,
    candidateDirector: isTv ? undefined : (meta.director || undefined),
    expectedDirector: isTv ? undefined : opts.expectedDirector,
    candidateRuntimeMin: isTv ? undefined : (candRuntimeMin || undefined),
    expectedRuntimeMin: isTv ? undefined : opts.expectedRuntimeMin,
  });
}

export async function extractMovidyPageTracks(
  movidyVerUrl: string,
  opts?: {
    expectedYear?: string;
    requireMovieOnly?: boolean;
    expectedTitleHints?: string[];
    expectedDirector?: string;
    expectedRuntimeMin?: number;
    season?: number;
    episode?: number;
    preferLang?: string;
  }
): Promise<TrackRecord[]> {
  try {
    const cleanUrl = normalizeMovidyUrl(movidyVerUrl);
    if (!isMovidyVerUrl(cleanUrl)) return [];

    const slug = new URL(cleanUrl).pathname.split('/ver/')[1]?.split('/')[0] || 'movidy';
    const readTracks = (meta: MovidyPageMetadata): TrackRecord[] => {
      if (opts?.requireMovieOnly && meta.isTvShow) return [];
      const check = verifyMovidyMetaMatch(meta, {
        titleHints: opts?.expectedTitleHints || [],
        expectedYear: opts?.expectedYear,
        expectedDirector: opts?.expectedDirector,
        expectedRuntimeMin: opts?.expectedRuntimeMin,
        expectedMediaType: opts?.requireMovieOnly ? 'movie' : opts?.season && opts?.episode ? 'tv' : undefined,
      });
      return check.ok ? extractMovidyTracksFromHtml(meta.html, slug, opts) : [];
    };

    let tracks: TrackRecord[] = [];
    let sawPlaceholder = false;
    const cached = movidyPageMetaCache.get(cleanUrl);
    const inspect = (meta: MovidyPageMetadata) => {
      const episodeHtml = isolateMovidyEpisodeHtml(meta.html, opts?.season, opts?.episode);
      sawPlaceholder ||= /\bdata-url\s*=\s*["']Array["']/i.test(episodeHtml);
      return readTracks(meta);
    };
    if (cached) {
      tracks = inspect(cached);
      if (tracks.length) return tracks;
    }

    // Race mirrors on valid tracks for this episode, not on the first HTTP 200.
    const html = await fetchMovidyWithMirrorFailover(cleanUrl, '/pelis/', 4500, candidate => {
      const meta = parseMovidyHtmlMetadata(candidate);
      return Boolean(meta.cleanTitle && inspect(meta).length);
    });
    if (html) {
      const meta = parseMovidyHtmlMetadata(html);
      movidyPageMetaCache.set(cleanUrl, meta);
      return readTracks(meta);
    }
    if (sawPlaceholder) {
      logger.info({ slug, season: opts?.season, episode: opts?.episode }, 'movidy_episode_placeholders_without_tracks');
    }
    return [];
  } catch (err) {
    logger.warn({ err }, 'extractMovidyPageTracks error');
    return [];
  }
}

export async function findMovidyUrlByTitle(
  title: string,
  expectedYear?: string,
  opts?: {
    expectedDirector?: string;
    expectedRuntimeMin?: number;
    titleHints?: string[];
    expectedMediaType?: 'movie' | 'tv';
  }
): Promise<string | null> {
  try {
    const rawClean = String(title || '').trim();
    const clean = rawClean.replace(/\s*\([^)]*\)/g, '').trim();
    const queryTerm = clean || rawClean;
    const baseHints = Array.from(
      new Set([rawClean, clean, ...(opts?.titleHints || [])].map((s) => String(s || '').trim()).filter(Boolean))
    );
    const spanishHints = baseHints.flatMap((h) => generateSpanishTitleHints(h));
    const numericHints = baseHints.flatMap(movidyNumericTitleVariants);
    const allHints = Array.from(new Set([...baseHints, ...numericHints, ...spanishHints].filter(Boolean)));

    if (!queryTerm || queryTerm.length < 2 || allHints.length === 0) {
      return null;
    }

    const rawSearchPool = [
      ...baseHints.map((t) => String(t || '').replace(/\s*\([^)]*\)/g, '').trim()),
      ...numericHints,
      ...spanishHints.map((t) => String(t || '').replace(/\s*\([^)]*\)/g, '').trim()),
    ].filter((s) => s && s.length >= 2);

    const searchTerms: string[] = [];
    const seenTerms = new Set<string>();
    const pushTerm = (t: string) => {
      const k = normalizeTitleForMatch(t) || t.toLowerCase();
      if (t.length >= 2 && !seenTerms.has(k)) {
        seenTerms.add(k);
        searchTerms.push(t);
      }
    };
    for (const t of rawSearchPool) {
      pushTerm(t);
      const noPunct = t.replace(/[:\-\u2013]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (noPunct !== t) pushTerm(noPunct);
      const colonParts = t.split(/[:\u2013]/).map((p) => p.trim()).filter((p) => p.length >= 4);
      if (colonParts.length > 1) {
        pushTerm(colonParts[colonParts.length - 1]);
      }
    }

    const exactMatches: string[] = [];

    const collectHits = (html: string, strictOnly: boolean) => {
      if (!html) return;
      const cards = parseMovidyCardsFromHtml(html, activeMovidyOrigin);
      for (const card of cards) {
        if (!card.movidyUrl || exactMatches.includes(card.movidyUrl)) continue;
        if (!strictOnly || [card.title, card.originalTitle, card.altTitle].some(t => t && areTitlesStrictlyEqual(t, allHints))) {
          exactMatches.push(card.movidyUrl);
        }
      }
    };

    const lookupKey = `${opts?.expectedMediaType || 'any'}|${expectedYear || ''}|${allHints
      .slice(0, 4)
      .join('|')
      .toLowerCase()}`;
    const cachedLookup = movidyUrlLookupCache.get(lookupKey);
    if (cachedLookup && cachedLookup.url && Date.now() - cachedLookup.ts < 10 * 60 * 1000) {
      return cachedLookup.url;
    }

    const slugCandidates = buildMovidySlugCandidates(allHints, expectedYear)
      .slice(0, 4)
      .map((slug) => `${MOVIDY_ORIGIN}/ver/${slug}/`);

    const verifyCandidateList = (urls: string[]): Promise<string | null> => {
      if (urls.length === 0) return Promise.resolve(null);
      return new Promise<string | null>((resolve) => {
        let pending = urls.length;
        let settled = false;
        let adjFallback: string | null = null;

        for (const candidateUrl of urls) {
          fetchMovidyPageMetadata(candidateUrl)
            .then((meta) => {
              if (settled) return;
              if (meta) {
                const typeMismatch =
                  (opts?.expectedMediaType === 'movie' && meta.isTvShow) ||
                  (opts?.expectedMediaType === 'tv' && !meta.isTvShow);
                if (!typeMismatch) {
                  const verdict = verifyMovidyMetaMatch(meta, {
                    titleHints: allHints,
                    expectedYear,
                    expectedDirector: opts?.expectedDirector,
                    expectedRuntimeMin: opts?.expectedRuntimeMin,
                    expectedMediaType: opts?.expectedMediaType,
                  });
                  if (verdict.ok) {
                    if (verdict.exactYear || !expectedYear) {
                      settled = true;
                      resolve(candidateUrl);
                      return;
                    }
                    if (!adjFallback) adjFallback = candidateUrl;
                  }
                }
              }
              pending -= 1;
              if (pending <= 0 && !settled) {
                settled = true;
                resolve(adjFallback);
              }
            })
            .catch(() => {
              pending -= 1;
              if (pending <= 0 && !settled) {
                settled = true;
                resolve(adjFallback);
              }
            });
        }
      });
    };

    const fastSlugPromise = verifyCandidateList(slugCandidates);

    const containsMatch = (html: string, origin: string) =>
      parseMovidyCardsFromHtml(html, origin).some(card =>
        [card.title, card.originalTitle, card.altTitle].some(title => title && areTitlesStrictlyEqual(title, allHints)));
    const searchHtmlPromise = Promise.all(
      searchTerms
        .slice(0, 2)
        .map((term) =>
          fetchMovidyWithMirrorFailover(`/?s=${encodeURIComponent(term)}&_=${Date.now()}`, '/', 4600, containsMatch)
        )
    );

    const searchForVerifiedResult = async (): Promise<string | null> => {
      const firstHtmls = await searchHtmlPromise;
      for (const html of firstHtmls) {
        collectHits(html, true);
      }

      if (exactMatches.length === 0 && searchTerms.length > 2) {
        const extraHtmls = await Promise.all(
          searchTerms
            .slice(2, 4)
            .map((term) =>
              fetchMovidyWithMirrorFailover(`/?s=${encodeURIComponent(term)}&_=${Date.now()}`, '/', 3000, containsMatch)
            )
        );
        for (const html of extraHtmls) {
          collectHits(html, true);
        }
      }

      if (exactMatches.length === 0) {
        const prefix = queryTerm.split(/[:\-\u2013]/)[0]?.trim();
        if (prefix && prefix.length >= 3 && !seenTerms.has(prefix.toLowerCase())) {
          const html = await fetchMovidyWithMirrorFailover(
            `/?s=${encodeURIComponent(prefix)}&_=${Date.now()}`,
            '/',
            2500
          );
          collectHits(html, !expectedYear);
        }
      }

      return exactMatches.length ? verifyCandidateList(exactMatches.slice(0, 4)) : null;
    };
    const resolvedUrl = await Promise.any(
      [fastSlugPromise, searchForVerifiedResult()].map(async job => {
        const match = await job;
        if (!match) throw new Error('movidy_title_not_found');
        return match;
      })
    ).catch(() => null);
    // Never cache negative (null) lookups so transient upstream slowness cannot cause 3-minute false negatives
    if (resolvedUrl) {
      movidyUrlLookupCache.set(lookupKey, { url: resolvedUrl, ts: Date.now() });
    }
    return resolvedUrl;
  } catch {
    return null;
  }
}
