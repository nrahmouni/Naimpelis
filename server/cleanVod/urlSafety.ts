import { validateSafeOutboundUrl } from '../utils/ssrfGuard.ts';

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const STRIPPED_REQUEST_HEADER_RE =
  /^(?:host|connection|content-length|transfer-encoding|keep-alive|proxy-.*|x-forwarded-.*|forwarded|via|x-real-ip|cf-connecting-ip|true-client-ip|x-client-ip)$/i;

const RANGE_UNSAFE_HOST_RE = /(?:^|\.)97bf1\.com$|(?:^|\.)vidaraa?\.[a-z]+$/i;

const INTERNAL_HOST_RE =
  /\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|riffantv\.duckdns\.org)\b/i;

const STRICT_SOCKET_HOST_RE =
  /(?:^|\.)(?:97bf1\.com|vidaraa?\.[a-z]+|ibra\.lat|vimeos\.net)$/i;

export interface CleanVodUpstreamHeaders {
  userAgent?: string;
  referer?: string;
  origin?: string;
  cookie?: string;
  extra?: Record<string, string>;
}

export function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

export function isRangeUnsafeHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return RANGE_UNSAFE_HOST_RE.test(host);
  } catch {
    return false;
  }
}

export function isStrictSocketHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return STRICT_SOCKET_HOST_RE.test(host);
  } catch {
    return false;
  }
}

export function isManifestUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return /\.m3u8(?:$|\?)/i.test(parsed.pathname + parsed.search);
  } catch {
    return /\.m3u8(?:$|\?)/i.test(rawUrl);
  }
}

export function inferMediaContentType(rawUrl: string, upstreamType?: string | null): string {
  const cleanUpstream = String(upstreamType || '').split(';')[0].trim().toLowerCase();
  let path = rawUrl;
  try {
    path = new URL(rawUrl).pathname.toLowerCase();
  } catch {
    path = rawUrl.toLowerCase();
  }

  if (path.endsWith('.m3u8')) return 'application/vnd.apple.mpegurl; charset=utf-8';
  if (path.endsWith('.ts') || path.endsWith('.mts')) return 'video/mp2t';
  if (path.endsWith('.m4s')) return 'video/iso.segment';
  if (path.endsWith('.mp4') || path.endsWith('.m4v')) return 'video/mp4';
  if (path.endsWith('.aac')) return 'audio/aac';
  if (path.endsWith('.mp3')) return 'audio/mpeg';
  if (path.endsWith('.vtt')) return 'text/vtt; charset=utf-8';
  if (path.endsWith('.key')) return 'application/octet-stream';

  // Many disguised HLS CDNs serve MPEG-TS chunks with text/html or image/png headers.
  if (
    !cleanUpstream ||
    cleanUpstream.startsWith('text/html') ||
    cleanUpstream.startsWith('image/') ||
    cleanUpstream === 'text/plain' ||
    cleanUpstream === 'application/octet-stream'
  ) {
    return 'application/octet-stream';
  }
  return cleanUpstream;
}

export function sanitizeHeaderValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const cleaned = String(value).replace(/[\r\n\0]+/g, ' ').trim();
  return cleaned.length > 0 && cleaned.length <= 2048 ? cleaned : undefined;
}

export function buildUpstreamHeaders(
  targetUrl: string,
  hint?: CleanVodUpstreamHeaders,
  opts?: { isManifest?: boolean; rangeHeader?: string }
): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': sanitizeHeaderValue(hint?.userAgent) || DEFAULT_USER_AGENT,
    Accept: '*/*',
  };

  let host = '';
  try {
    host = new URL(targetUrl).hostname.toLowerCase();
  } catch {
    host = '';
  }

  // Fastream signs tokens against `Accept-Language: *`.
  if (/(?:^|\.)fastream\.[a-z]+$/i.test(host)) {
    headers['Accept-Language'] = '*';
  }

  const referer = sanitizeHeaderValue(hint?.referer);
  if (referer && !INTERNAL_HOST_RE.test(referer)) {
    headers['Referer'] = referer;
  }

  let origin = sanitizeHeaderValue(hint?.origin);
  if (!origin && headers['Referer']) {
    try {
      const refUrl = new URL(headers['Referer']);
      if (refUrl.protocol === 'https:' || refUrl.protocol === 'http:') {
        origin = refUrl.origin;
      }
    } catch {
      origin = undefined;
    }
  }
  if (origin && !INTERNAL_HOST_RE.test(origin)) {
    headers['Origin'] = origin;
  }

  const cookie = sanitizeHeaderValue(hint?.cookie);
  if (cookie) {
    headers['Cookie'] = cookie;
  }

  if (hint?.extra) {
    for (const [k, v] of Object.entries(hint.extra)) {
      const key = k.trim();
      if (!key || STRIPPED_REQUEST_HEADER_RE.test(key)) continue;
      if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(key)) continue;
      const val = sanitizeHeaderValue(v);
      if (!val) continue;
      headers[key] = val;
    }
  }

  const allowRange = !opts?.isManifest && !isManifestUrl(targetUrl) && !isRangeUnsafeHost(targetUrl);
  const cleanRange = sanitizeHeaderValue(opts?.rangeHeader);
  if (allowRange && cleanRange && /^bytes=\d*-\d*(?:,\s*\d*-\d*)*$/i.test(cleanRange)) {
    headers['Range'] = cleanRange;
  } else {
    for (const k of Object.keys(headers)) {
      if (k.toLowerCase() === 'range') delete headers[k];
    }
  }

  return headers;
}

export interface UnwrappedStreamCandidate {
  url: string;
  referer?: string;
  userAgent?: string;
  origin?: string;
  cookie?: string;
}

export function unwrapLegacyProxyUrl(
  rawUrl: string,
  fallbackReferer?: string
): UnwrappedStreamCandidate | null {
  const clean = String(rawUrl || '').trim();
  if (!clean) return null;

  if (/^https?:\/\//i.test(clean)) {
    return isValidHttpUrl(clean)
      ? { url: clean, referer: sanitizeHeaderValue(fallbackReferer) }
      : null;
  }

  if (clean.startsWith('/api/hls-proxy') || clean.startsWith('/api/ts-proxy')) {
    try {
      const parsed = new URL(clean, 'http://internal.invalid');
      const innerUrl = String(parsed.searchParams.get('url') || '').trim();
      if (!innerUrl || !isValidHttpUrl(innerUrl)) return null;
      const innerRef = sanitizeHeaderValue(
        parsed.searchParams.get('referer') || parsed.searchParams.get('ref') || fallbackReferer
      );
      const innerUa = sanitizeHeaderValue(parsed.searchParams.get('ua') || undefined);
      const innerOrigin = sanitizeHeaderValue(parsed.searchParams.get('origin') || undefined);
      const innerCookie = sanitizeHeaderValue(parsed.searchParams.get('cookie') || undefined);
      return {
        url: innerUrl,
        ...(innerRef ? { referer: innerRef } : {}),
        ...(innerUa ? { userAgent: innerUa } : {}),
        ...(innerOrigin ? { origin: innerOrigin } : {}),
        ...(innerCookie ? { cookie: innerCookie } : {}),
      };
    } catch {
      return null;
    }
  }

  return null;
}

export async function assertSafeCleanVodUrl(rawUrl: string): Promise<URL> {
  const check = await validateSafeOutboundUrl(rawUrl);
  if (!check.safe) {
    const err = new Error(check.reason) as Error & { statusCode?: number };
    err.statusCode = check.status;
    throw err;
  }
  return check.url;
}

export function extractHostnameLabel(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return 'unknown';
  }
}
