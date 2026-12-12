import dns from 'node:dns/promises';
import net from 'node:net';
import { ENV } from '../config/env.ts';

export function isPrivateIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateIpAddress(mapped);
    }
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateIpAddress(v4);
    }
    return true;
  }

  const ver = net.isIP(ip);
  if (ver === 4) {
    const p = ip.split('.').map(Number);
    if (p.length !== 4 || p.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b, c] = p;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 169 && b === 254) return true; // link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
    if (a >= 224) return true; // multicast + reserved
    return false;
  }

  if (ver === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // ULA fc00::/7
    if (/^fe[89ab][0-9a-f]:/.test(ip) || ip.startsWith('fe80')) return true; // link-local fe80::/10
    if (/^fe[cdef][0-9a-f]:/.test(ip) || ip.startsWith('fec0')) return true; // deprecated site-local fec0::/10
    if (ip.startsWith('ff')) return true; // multicast
    if (ip.startsWith('64:ff9b:') || ip.startsWith('0064:ff9b:')) return true; // NAT64 RFC 6052 / RFC 8215
    if (ip.startsWith('100::') || ip.startsWith('0100::')) return true; // discard-only 100::/64
    if (ip.startsWith('2001:0:') || ip.startsWith('2001:0000:')) return true; // Teredo
    if (ip.startsWith('2001:db8:') || ip.startsWith('2001:0db8:')) return true; // documentation
    if (ip.startsWith('2001:2:') || ip.startsWith('2001:0002:')) return true; // benchmarking
    if (ip.startsWith('2002:')) return true; // 6to4 potentially wrapping private IPv4
    return false;
  }

  return true;
}

export const isPrivateOrMetadataIp = isPrivateIpAddress;
export const isPrivateOrMetadataIpv4 = isPrivateIpAddress;

export function isDisallowedHostnameSyntax(hostname: string): boolean {
  const low = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !low ||
    low === 'localhost' ||
    low.endsWith('.localhost') ||
    low.endsWith('.local') ||
    low.endsWith('.internal') ||
    low.endsWith('.arpa')
  ) {
    return true;
  }
  if (net.isIP(low)) {
    return isPrivateIpAddress(low);
  }
  return false;
}

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  if (parsed.username || parsed.password) {
    return false;
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  return !isDisallowedHostnameSyntax(host);
}

const PUBLIC_DNS_HOST_CACHE = new Map<string, number>();
const PUBLIC_DNS_TTL_MS = 90_000;

export async function validateSafeOutboundUrl(
  rawUrl: string
): Promise<{ safe: true; url: URL } | { safe: false; status: number; reason: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { safe: false, status: 400, reason: 'Invalid URL' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { safe: false, status: 403, reason: 'Unsupported URL scheme' };
  }
  if (parsed.username || parsed.password) {
    return { safe: false, status: 403, reason: 'Credentials in URL are forbidden' };
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (isDisallowedHostnameSyntax(host)) {
    return { safe: false, status: 403, reason: 'Forbidden private or local host' };
  }

  if (!net.isIP(host)) {
    const lowHost = host.toLowerCase();
    const cachedUntil = PUBLIC_DNS_HOST_CACHE.get(lowHost);
    if (cachedUntil && cachedUntil > Date.now()) {
      return { safe: true, url: parsed };
    }
    try {
      const records = await dns.lookup(host, { all: true });
      if (!records || records.length === 0) {
        return { safe: false, status: 403, reason: 'Unresolvable upstream host' };
      }
      for (const rec of records) {
        if (isPrivateIpAddress(rec.address)) {
          return { safe: false, status: 403, reason: 'Host resolves to private or disallowed IP' };
        }
      }
      if (PUBLIC_DNS_HOST_CACHE.size >= 500) {
        const firstKey = PUBLIC_DNS_HOST_CACHE.keys().next().value;
        if (firstKey) PUBLIC_DNS_HOST_CACHE.delete(firstKey);
      }
      PUBLIC_DNS_HOST_CACHE.set(lowHost, Date.now() + PUBLIC_DNS_TTL_MS);
    } catch {
      return { safe: false, status: 502, reason: 'DNS resolution failed for upstream host' };
    }
  }

  return { safe: true, url: parsed };
}

export async function assertSafeProxyUrl(rawUrl: string): Promise<URL> {
  const check = await validateSafeOutboundUrl(rawUrl);
  if (!check.safe) {
    const err = new Error(check.reason) as Error & { statusCode?: number };
    err.statusCode = check.status;
    throw err;
  }
  return check.url;
}

function normalizeHeadersToRecord(headers?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  if (headers instanceof Headers) {
    headers.forEach((v, k) => {
      out[k] = v;
    });
  } else if (Array.isArray(headers)) {
    for (const [k, v] of headers) {
      out[k] = v;
    }
  } else {
    Object.assign(out, headers);
  }
  return out;
}

function stripCrossOriginSensitiveHeaders(
  headers: Record<string, string>,
  prevUrl: URL,
  nextUrl: URL
): Record<string, string> {
  if (prevUrl.origin === nextUrl.origin) return headers;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    if (lower === 'authorization' || lower === 'cookie' || lower === 'origin' || lower === 'host') {
      continue;
    }
    out[k] = v;
  }
  return out;
}

export async function safeFetchFollowingRedirects(
  initialUrl: string,
  init: RequestInit = {},
  maxRedirects = 5
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = initialUrl;
  let currentMethod = (init.method || 'GET').toUpperCase();
  let currentHeaders = init.headers ? normalizeHeadersToRecord(init.headers) : undefined;
  let currentBody = init.body;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = await validateSafeOutboundUrl(currentUrl);
    if (!check.safe) {
      const err = new Error(check.reason) as Error & { statusCode?: number };
      err.statusCode = check.status;
      throw err;
    }

    const res = await fetch(check.url.toString(), {
      ...init,
      method: currentMethod,
      ...(currentHeaders ? { headers: currentHeaders } : {}),
      body: currentMethod === 'GET' || currentMethod === 'HEAD' ? undefined : currentBody,
      redirect: 'manual',
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      void res.body?.cancel().catch(() => {});
      if (!location) {
        return { response: res, finalUrl: check.url.toString() };
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, check.url);
      } catch {
        const err = new Error('Invalid redirect Location URL') as Error & { statusCode?: number };
        err.statusCode = 502;
        throw err;
      }
      if (currentHeaders) {
        currentHeaders = stripCrossOriginSensitiveHeaders(currentHeaders, check.url, nextUrl);
      }
      if (res.status === 303 && currentMethod !== 'HEAD') {
        currentMethod = 'GET';
        currentBody = undefined;
      }
      currentUrl = nextUrl.toString();
      continue;
    }

    return { response: res, finalUrl: check.url.toString() };
  }

  const err = new Error('Too many redirects') as Error & { statusCode?: number };
  err.statusCode = 502;
  throw err;
}

const VALID_HOST_WITH_PORT_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*(?::\d{1,5})?$/i;

function getConfiguredPublicHostname(): string {
  const baseUrl = String(process.env.PUBLIC_BASE_URL || ENV.publicBaseUrl || '').trim();
  if (baseUrl) {
    try {
      return new URL(baseUrl).hostname.toLowerCase();
    } catch {
      // ignore invalid PUBLIC_BASE_URL
    }
  }
  const publicDomain = String(process.env.PUBLIC_DOMAIN || ENV.publicDomain || '').trim();
  if (publicDomain) {
    return publicDomain.toLowerCase().split(':')[0];
  }
  return '';
}

export function isAllowedPublicOriginHostname(hostname: string, extraDomain?: string): boolean {
  const low = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!low || !VALID_HOST_WITH_PORT_RE.test(low)) return false;
  if (low === 'localhost' || low === '127.0.0.1' || low.startsWith('192.168.')) {
    return true;
  }
  const configuredHost = getConfiguredPublicHostname();
  if (configuredHost && (low === configuredHost || low.endsWith(`.${configuredHost}`))) {
    return true;
  }
  const cleanExtra = (extraDomain || '').trim().toLowerCase().split(':')[0];
  return Boolean(cleanExtra && (low === cleanExtra || low.endsWith(`.${cleanExtra}`)));
}

export function resolveSafePublicOrigin(
  params: {
    queryOrigin?: string;
    forwardedProto?: string;
    forwardedHost?: string;
    hostHeader?: string;
    protocol?: string;
  },
  fallbackDomain?: string
): string {
  const configuredBaseUrl = String(process.env.PUBLIC_BASE_URL || ENV.publicBaseUrl || '')
    .trim()
    .replace(/\/+$/, '');
  const cleanFallbackDomain = String(fallbackDomain || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  const effectiveFallbackDomain = cleanFallbackDomain || String(ENV.publicDomain || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');

  const rawProtoInput = String(params.forwardedProto || params.protocol || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const safeProto = rawProtoInput === 'https' ? 'https' : 'http';
  const rawHost = String(params.forwardedHost || params.hostHeader || '')
    .split(',')[0]
    .trim();
  const validRawHost = VALID_HOST_WITH_PORT_RE.test(rawHost) ? rawHost : '';
  const hostWithoutPort = validRawHost.split(':')[0].toLowerCase();

  const overrideOrigin = String(params.queryOrigin || '').trim();
  if (/^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(overrideOrigin)) {
    try {
      const parsed = new URL(overrideOrigin);
      const matchesRequestHost =
        Boolean(validRawHost) && parsed.host.toLowerCase() === validRawHost.toLowerCase();
      if (isAllowedPublicOriginHostname(parsed.hostname, cleanFallbackDomain) || matchesRequestHost) {
        return overrideOrigin.replace(/\/+$/, '');
      }
    } catch {
      // reject invalid override
    }
  }

  if (configuredBaseUrl && /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(configuredBaseUrl)) {
    return configuredBaseUrl;
  }

  if (validRawHost) {
    const isLocalHost =
      hostWithoutPort === 'localhost' ||
      hostWithoutPort === '127.0.0.1' ||
      hostWithoutPort.startsWith('192.168.');

    if (isLocalHost) {
      if (
        safeProto === 'https' &&
        (hostWithoutPort === '127.0.0.1' || hostWithoutPort === 'localhost') &&
        effectiveFallbackDomain &&
        !effectiveFallbackDomain.includes('localhost') &&
        !effectiveFallbackDomain.includes('127.0.0.1')
      ) {
        return `https://${effectiveFallbackDomain}`;
      }
      return `${safeProto}://${validRawHost}`;
    }

    if (cleanFallbackDomain && !isAllowedPublicOriginHostname(hostWithoutPort, cleanFallbackDomain)) {
      const fallbackProto =
        cleanFallbackDomain.startsWith('localhost') || cleanFallbackDomain.startsWith('127.0.0.1')
          ? 'http'
          : 'https';
      return `${fallbackProto}://${cleanFallbackDomain}`;
    }

    const publicProto = rawProtoInput ? safeProto : 'https';
    return `${publicProto}://${validRawHost}`;
  }

  if (effectiveFallbackDomain) {
    const fallbackProto =
      effectiveFallbackDomain.startsWith('localhost') || effectiveFallbackDomain.startsWith('127.0.0.1')
        ? 'http'
        : 'https';
    return `${fallbackProto}://${effectiveFallbackDomain}`;
  }

  return `http://127.0.0.1:${ENV.port}`;
}
