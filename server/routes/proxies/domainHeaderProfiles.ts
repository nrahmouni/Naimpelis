/**
 * @module server/routes/proxies/domainHeaderProfiles
 * @description Domain-specific upstream header profiles, proxy-leak header stripping,
 * #EXTVLCOPT / #KODIPROP / pipe-header parsing, Range policy enforcement,
 * and live HLS #EXT-X-START startup stabilization.
 */
import { ENV } from '../../config/env.ts';

export interface ParsedHeaderOverrides {
  userAgent?: string;
  referer?: string;
  origin?: string;
  cookie?: string;
  extraHeaders?: Record<string, string>;
}

export interface DomainHeaderProfile {
  profileId: string;
  userAgent: string;
  referer?: string;
  origin?: string;
  cookie?: string;
  headers: Record<string, string>;
  preferStealthTls: boolean;
}

const DEFAULT_BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const DEFAULT_DVB_UA = 'VLC/3.0.20 LibVLC/3.0.20';
const DEFAULT_XTREAM_UA = 'IPTVSmartersPlayer';

const PROXY_LEAK_HEADER_RE =
  /^(?:x-forwarded-(?:for|host|proto|port|server)|forwarded|via|x-real-ip|x-proxy-[a-z0-9-]+|cf-connecting-ip|true-client-ip|x-client-ip|x-cluster-client-ip|x-original-forwarded-for|x-originating-ip)$/i;

const INTERNAL_HOST_OR_LOOPBACK_RE =
  /\b(?:riffantv\.duckdns\.org|localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])\b/i;

function isInternalLeakUrl(rawValue: string, publicDomain = ENV.publicDomain): boolean {
  const clean = String(rawValue || '').trim();
  if (!clean) return false;
  if (INTERNAL_HOST_OR_LOOPBACK_RE.test(clean)) return true;
  if (publicDomain) {
    const cleanDomain = publicDomain.replace(/:\d+$/, '').toLowerCase();
    if (cleanDomain && clean.toLowerCase().includes(cleanDomain)) {
      return true;
    }
  }
  return false;
}

const SAFE_HTTP_HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

/**
 * Removes proxy-forwarding headers, strips CR/LF/NUL control characters to prevent
 * header injection, and drops Referer/Origin values that leak internal app domains
 * (such as riffantv.duckdns.org or localhost) to third-party CDNs.
 */
export function stripProxyAndInternalHeaders(
  headers: Record<string, string | undefined>,
  publicDomain = ENV.publicDomain
): Record<string, string> {
  const cleaned: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(headers || {})) {
    const key = String(rawKey || '').trim();
    const val =
      rawVal === undefined ? '' : String(rawVal).replace(/[\r\n\0]+/g, ' ').trim();
    if (!key || !val || !SAFE_HTTP_HEADER_NAME_RE.test(key)) continue;
    if (PROXY_LEAK_HEADER_RE.test(key)) continue;
    const lowerKey = key.toLowerCase();
    if ((lowerKey === 'referer' || lowerKey === 'origin') && isInternalLeakUrl(val, publicDomain)) {
      continue;
    }
    cleaned[key] = val;
  }
  return cleaned;
}

/**
 * Parses #EXTVLCOPT and #KODIPROP header directives as used by M3U8/IPTV playlists.
 */
export function parseVlcKodiDirectives(lines: string[]): ParsedHeaderOverrides {
  const out: ParsedHeaderOverrides = {};
  const extraHeaders: Record<string, string> = {};

  for (const rawLine of lines) {
    const line = String(rawLine || '').trim();
    if (!line) continue;

    if (/^#EXTVLCOPT:/i.test(line)) {
      const directive = line.slice('#EXTVLCOPT:'.length).trim();
      const eqIdx = directive.indexOf('=');
      if (eqIdx <= 0) continue;
      const optKey = directive.slice(0, eqIdx).trim().toLowerCase();
      const optVal = directive.slice(eqIdx + 1).trim();
      if (!optVal) continue;
      if (optKey === 'http-user-agent') out.userAgent = optVal;
      else if (optKey === 'http-referrer' || optKey === 'http-referer') out.referer = optVal;
      else if (optKey === 'http-origin') out.origin = optVal;
      else if (optKey === 'http-cookie') out.cookie = optVal;
      continue;
    }

    if (/^#KODIPROP:inputstream\.adaptive\.stream_headers=/i.test(line)) {
      const payload = line.slice('#KODIPROP:inputstream.adaptive.stream_headers='.length).trim();
      const pairs = payload.split('&');
      for (const pair of pairs) {
        const eqIdx = pair.indexOf('=');
        if (eqIdx <= 0) continue;
        let k = pair.slice(0, eqIdx).trim();
        let v = pair.slice(eqIdx + 1).trim();
        try {
          k = decodeURIComponent(k);
          v = decodeURIComponent(v);
        } catch {
          // preserve literal value if not URL-encoded
        }
        const lower = k.toLowerCase();
        if (lower === 'user-agent') out.userAgent = v;
        else if (lower === 'referer' || lower === 'referrer') out.referer = v;
        else if (lower === 'origin') out.origin = v;
        else if (lower === 'cookie') out.cookie = v;
        else if (k && v) extraHeaders[k] = v;
      }
    }
  }

  if (Object.keys(extraHeaders).length > 0) {
    out.extraHeaders = extraHeaders;
  }
  return out;
}

/**
 * Splits pipe-delimited M3U URL header suffixes such as `https://host/live.m3u8|Referer=...&User-Agent=...`.
 */
export function parsePipeHeaderUrl(rawLine: string): {
  url: string;
  headers: ParsedHeaderOverrides;
} {
  const clean = String(rawLine || '').trim();
  const pipeIdx = clean.indexOf('|');
  if (pipeIdx <= 0) {
    return { url: clean, headers: {} };
  }
  const url = clean.slice(0, pipeIdx).trim();
  const suffix = clean.slice(pipeIdx + 1).trim();
  const parsed = parseVlcKodiDirectives([`#KODIPROP:inputstream.adaptive.stream_headers=${suffix}`]);
  return { url, headers: parsed };
}

function getHeaderCaseInsensitive(
  headers: Record<string, string | undefined> | undefined,
  targetName: string
): string | undefined {
  if (!headers) return undefined;
  const targetLower = targetName.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === targetLower && v && String(v).trim()) {
      return String(v).trim();
    }
  }
  return undefined;
}

/**
 * Resolves the clean outbound header profile for a target upstream stream URL,
 * layering explicit caller/playlist headers on top while stripping internal leaks.
 */
export function resolveDomainHeaderProfile(
  targetUrl: string,
  explicitHeaders?: Record<string, string | undefined>
): DomainHeaderProfile {
  let host = '';
  let protocol = 'https:';
  try {
    const u = new URL(targetUrl);
    host = u.hostname.toLowerCase();
    protocol = u.protocol.toLowerCase();
  } catch {
    host = '';
  }

  let profileId = 'generic-browser';
  let defaultUa = DEFAULT_BROWSER_UA;
  let defaultReferer: string | undefined;
  let defaultOrigin: string | undefined;
  let preferStealthTls = false;

  if (host.includes('easybroadcast.io')) {
    profileId = 'easybroadcast';
    defaultUa = DEFAULT_BROWSER_UA;
    defaultReferer = 'https://www.elahmad.com/';
    defaultOrigin = 'https://www.elahmad.com';
    preferStealthTls = true;
  } else if (host.includes('rtve.es')) {
    profileId = 'rtve';
    defaultUa = DEFAULT_BROWSER_UA;
    defaultReferer = 'https://www.rtve.es/';
    defaultOrigin = 'https://www.rtve.es';
    preferStealthTls = true;
  } else if (host.includes('3catdirectes.cat') || host.includes('ccma.cat') || host.includes('3cat.cat')) {
    profileId = 'ccma-3cat';
    defaultUa = DEFAULT_BROWSER_UA;
    defaultReferer = 'https://www.3cat.cat/';
    defaultOrigin = 'https://www.3cat.cat';
    preferStealthTls = true;
  } else if (host.includes('atresplayer.com') || host.includes('atresmedia.com')) {
    profileId = 'atresplayer';
    defaultUa = DEFAULT_BROWSER_UA;
    defaultReferer = 'https://www.atresplayer.com/';
    defaultOrigin = 'https://www.atresplayer.com';
    preferStealthTls = true;
  } else if (host.includes('amagi.tv')) {
    profileId = 'amagi';
    defaultUa = DEFAULT_BROWSER_UA;
    preferStealthTls = true;
  } else if (host.includes('akamaized.net')) {
    profileId = 'akamai';
    defaultUa = DEFAULT_BROWSER_UA;
    preferStealthTls = protocol === 'https:';
  } else if (host.includes('xurvani.cfd') || host.includes('amml.in')) {
    profileId = 'xtream-cdn';
    defaultUa = DEFAULT_XTREAM_UA;
    preferStealthTls = protocol === 'https:';
  } else if (
    host.includes('sharkpro.ink') ||
    host.includes('vod4k') ||
    host.includes('octopustv') ||
    host.includes('2m2h') ||
    host.includes('dana4kpro') ||
    host.includes('activecdns') ||
    host.includes('24tv')
  ) {
    profileId = 'xtream-panel';
    defaultUa = DEFAULT_XTREAM_UA;
  } else if (host === 'ibra.lat' || host.endsWith('.ibra.lat')) {
    profileId = 'movidy-ibra';
    defaultUa = DEFAULT_BROWSER_UA;
    defaultReferer = 'https://nupload.me/';
    defaultOrigin = 'https://nupload.me';
  } else if (host === 'vimeos.net' || host.endsWith('.vimeos.net')) {
    profileId = 'vimeos';
    defaultUa = DEFAULT_BROWSER_UA;
    defaultReferer = 'https://vimeos.net/';
    defaultOrigin = 'https://vimeos.net';
  } else if (host === '90.163.85.113' || /\/stream\/\d+\/index\.m3u8/i.test(targetUrl)) {
    profileId = 'spanish-dvb-headend';
    defaultUa = DEFAULT_DVB_UA;
    defaultReferer = 'http://90.163.85.113:8093/';
  }

  const sanitizedExplicit = stripProxyAndInternalHeaders(explicitHeaders || {});
  const explicitUa = getHeaderCaseInsensitive(sanitizedExplicit, 'user-agent');
  const explicitReferer = getHeaderCaseInsensitive(sanitizedExplicit, 'referer');
  const explicitOrigin = getHeaderCaseInsensitive(sanitizedExplicit, 'origin');
  const explicitCookie = getHeaderCaseInsensitive(sanitizedExplicit, 'cookie');

  const userAgent = explicitUa || defaultUa;
  const referer = explicitReferer || defaultReferer;
  let origin = explicitOrigin || defaultOrigin;
  if (!origin && referer && !profileId.startsWith('xtream') && profileId !== 'spanish-dvb-headend') {
    try {
      const refUrl = new URL(referer);
      if (refUrl.protocol === 'https:' || refUrl.protocol === 'http:') {
        origin = refUrl.origin;
      }
    } catch {
      // ignore malformed referer
    }
  }

  const explicitAcceptLanguage = getHeaderCaseInsensitive(sanitizedExplicit, 'accept-language');
  const isFastreamHost = /(?:^|\.)fastream\.[a-z]+$/i.test(host);
  const needsLocaleHeader =
    profileId === 'rtve' ||
    profileId === 'ccma-3cat' ||
    profileId === 'atresplayer' ||
    profileId === 'easybroadcast';

  const merged: Record<string, string> = {
    'User-Agent': userAgent,
    Accept: '*/*',
  };
  if (isFastreamHost) {
    // Fastream signs HLS manifest/segment tokens against the undici default `Accept-Language: *`
    // used during embed unpacking; sending `es-ES` or omitting the header triggers HTTP 403.
    merged['Accept-Language'] = '*';
  } else {
    const resolvedAcceptLang =
      explicitAcceptLanguage || (needsLocaleHeader ? 'es-ES,es;q=0.9,en;q=0.8' : undefined);
    if (resolvedAcceptLang) {
      merged['Accept-Language'] = resolvedAcceptLang;
    }
  }
  if (referer) merged['Referer'] = referer;
  if (origin) merged['Origin'] = origin;
  if (explicitCookie) merged['Cookie'] = explicitCookie;

  for (const [k, v] of Object.entries(sanitizedExplicit)) {
    const lower = k.toLowerCase();
    if (
      lower === 'user-agent' ||
      lower === 'referer' ||
      lower === 'origin' ||
      lower === 'cookie' ||
      lower === 'accept-language'
    ) {
      continue;
    }
    merged[k] = v;
  }

  return {
    profileId,
    userAgent,
    referer,
    origin,
    cookie: explicitCookie,
    headers: stripProxyAndInternalHeaders(merged),
    preferStealthTls,
  };
}

/**
 * Enforces safe HTTP Range behavior:
 * - Always strips `Range` from HLS `.m3u8` playlist requests (many CDNs reject with 403/416).
 * - Strips `Range` on retries for `.ts`/`.m4s` media segments after 403/416 errors.
 */
export function enforceRangePolicy(
  targetUrl: string,
  headers: Record<string, string>,
  opts?: { isManifest?: boolean; stripRangeOnRetry?: boolean }
): Record<string, string> {
  const isM3u8 = opts?.isManifest || /\.m3u8(\?|$)/i.test(targetUrl);
  let isRangeUnsafeHost = false;
  try {
    const hostname = new URL(targetUrl).hostname.toLowerCase();
    isRangeUnsafeHost =
      /(?:^|\.)97bf1\.com$|(?:^|\.)vidaraa?\.[a-z]+$/i.test(hostname);
  } catch {
    isRangeUnsafeHost = false;
  }
  const shouldStrip = Boolean(isM3u8 || isRangeUnsafeHost || opts?.stripRangeOnRetry);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers || {})) {
    if (shouldStrip && k.toLowerCase() === 'range') continue;
    out[k] = v;
  }
  return out;
}

/**
 * Injects `#EXT-X-START:TIME-OFFSET=-12,PRECISE=NO` into rewritten live media playlists
 * when missing `#EXT-X-START`, `#EXT-X-ENDLIST`, and `#EXT-X-STREAM-INF` and holding >= 3 segments.
 */
export function injectHlsStartDirective(manifestText: string, offsetSeconds = -12): string {
  const raw = String(manifestText || '');
  if (!raw.includes('#EXTM3U')) return raw;
  if (raw.includes('#EXT-X-START') || raw.includes('#EXT-X-ENDLIST') || raw.includes('#EXT-X-STREAM-INF')) {
    return raw;
  }
  const extinfMatches = raw.match(/#EXTINF:/g);
  if (!extinfMatches || extinfMatches.length < 3) {
    return raw;
  }

  const normalizedOffset = Number.isFinite(offsetSeconds) ? offsetSeconds : -12;
  const startDirective = `#EXT-X-START:TIME-OFFSET=${normalizedOffset},PRECISE=NO`;
  const lines = raw.split(/\r?\n/);
  const out: string[] = [];
  let inserted = false;

  for (const line of lines) {
    out.push(line);
    if (!inserted && line.trim().startsWith('#EXTM3U')) {
      out.push(startDirective);
      inserted = true;
    }
  }

  return out.join('\n');
}

/** Choose a live start offset from actual complete segment durations. Never ask for expired media. */
export function injectAdaptiveLiveHlsStart(manifestText: string, maxDelaySeconds = 120): string {
  const durations = Array.from(manifestText.matchAll(/^#EXTINF:\s*(\d+(?:\.\d+)?),/gm), m => Number(m[1]));
  if (durations.length < 3 || durations.some(d => !Number.isFinite(d) || d <= 0)) return manifestText;
  const available = durations.slice(2).reduce((sum, d) => sum + d, 0);
  const delay = Math.min(maxDelaySeconds, available);
  if (!Number.isFinite(delay) || delay < 1) return manifestText;
  return injectHlsStartDirective(manifestText, -Math.floor(delay));
}
