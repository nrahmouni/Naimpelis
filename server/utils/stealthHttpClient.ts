/**
 * @module server/utils/stealthHttpClient
 * @description Stealth HTTP/2 + browser TLS fingerprint client powered by `got-scraping`
 * for HTTPS CDNs and WAFs (EasyBroadcast, RTVE, 3Cat, Amagi, Akamai, Xurvani, etc.)
 * that reject default Node.js TLS/JA3/HTTP1.1 fingerprints with 403.
 */
import { gotScraping, type ExtendedOptionsOfBufferResponseBody } from 'got-scraping';
import { logger } from './logger.ts';
import { LruTtlCache } from './lruCache.ts';
import { assertSafeProxyUrl, isSafePublicHttpUrl } from './ssrfGuard.ts';
import {
  resolveDomainHeaderProfile,
  stripProxyAndInternalHeaders,
} from '../routes/proxies/domainHeaderProfiles.ts';
import { getSpainProxyUrlForTarget } from '../services/spainVpnGatewayService.ts';
import {
  classifyTransportStageFromError,
  recordStreamStageEvent,
  type StreamStageName,
} from '../services/hostTrafficController.ts';

export interface StealthGotRequestOptions {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string | Buffer;
  http2?: boolean;
  proxyUrl?: string;
  useHeaderGenerator?: boolean;
  headerGeneratorOptions?: Record<string, unknown>;
  retry?: { limit: number };
  throwHttpErrors?: boolean;
  responseType?: 'buffer';
  followRedirect?: boolean;
  maxRedirects?: number;
  https?: { rejectUnauthorized?: boolean };
  timeout?: {
    lookup?: number;
    connect?: number;
    secureConnect?: number;
    response?: number;
    request?: number;
  };
  signal?: AbortSignal;
}

export interface StealthGotResponseLike {
  statusCode: number;
  statusMessage?: string;
  headers: Record<string, string | string[] | undefined>;
  rawBody?: Buffer;
  body: Buffer | string;
  url?: string;
}

export type StealthGotClient = (
  options: StealthGotRequestOptions
) => Promise<StealthGotResponseLike>;

export interface StealthFetchOptions {
  method?: string;
  headers?: Record<string, string | undefined> | Headers | [string, string][];
  body?: string | Buffer;
  timeoutMs?: number;
  connectTimeoutMs?: number;
  readTimeoutMs?: number;
  signal?: AbortSignal;
  proxyUrl?: string | null;
  http2?: boolean;
  rejectUnauthorized?: boolean;
  useHeaderGenerator?: boolean;
  stageHint?: StreamStageName;
  gotClient?: StealthGotClient;
}

const STEALTH_CDN_HOST_PATTERNS: RegExp[] = [
  /(?:^|\.)easybroadcast\.io$/i,
  /(?:^|\.)amagi\.tv$/i,
  /(?:^|\.)akamaized\.net$/i,
  /(?:^|\.)xurvani\.cfd$/i,
  /(?:^|\.)amml\.in$/i,
  /(?:^|\.)rtve\.es$/i,
  /(?:^|\.)3catdirectes\.cat$/i,
  /(?:^|\.)ccma\.cat$/i,
  /(?:^|\.)3cat\.cat$/i,
  /(?:^|\.)atresplayer\.com$/i,
  /(?:^|\.)atresmedia\.com$/i,
  /(?:^|\.)tv5monde\.com$/i,
  // VOD movies & series CDNs (GnulaHD, Vidara, Movidy, VidHide, StreamWish, FileLions, Fastream, FileMoon, etc.)
  /(?:^|\.)97bf1\.com$/i,
  /(?:^|\.)vidaraa?\.[a-z]+$/i,
  /(?:^|\.)fastream\.[a-z]+$/i,
  /(?:^|\.)vidhide[a-z0-9]*\.[a-z]+$/i,
  /(?:^|\.)smoothpre\.[a-z]+$/i,
  /(?:^|\.)earnvids\.[a-z]+$/i,
  /(?:^|\.)streamwish\.[a-z]+$/i,
  /(?:^|\.)filelions\.[a-z]+$/i,
  /(?:^|\.)filemoon\.[a-z]+$/i,
  /(?:^|\.)hglink\.[a-z]+$/i,
  /(?:^|\.)streamhg\.[a-z]+$/i,
  /(?:^|\.)hlswish\.[a-z]+$/i,
  /(?:^|\.)wishembed\.[a-z]+$/i,
  /(?:^|\.)lulustream\.[a-z]+$/i,
  /(?:^|\.)luluvdo\.[a-z]+$/i,
  /(?:^|\.)goodstream\.[a-z]+$/i,
  /(?:^|\.)vidmoly\.[a-z]+$/i,
  /(?:^|\.)supervideo\.[a-z]+$/i,
  /(?:^|\.)dropload\.[a-z]+$/i,
  /(?:^|\.)ibra\.lat$/i,
  /(?:^|\.)vimeos\.net$/i,
];

const STEALTH_DYNAMIC_HOSTS = new LruTtlCache<string, true>(250, 30 * 60 * 1000);

const STEALTH_BYPASS_HOSTS: RegExp[] = [
  /(?:^|\.)googleapis\.com$/i,
  /(?:^|\.)google\.com$/i,
  /(?:^|\.)firebaseio\.com$/i,
  /(?:^|\.)themoviedb\.org$/i,
  /(?:^|\.)tmdb\.org$/i,
  /(?:^|\.)github\.com$/i,
  /(?:^|\.)githubusercontent\.com$/i,
];

export function markHostNeedsStealthTls(targetUrl: string): void {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'https:') return;
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (!host || STEALTH_BYPASS_HOSTS.some((rx) => rx.test(host))) return;
    STEALTH_DYNAMIC_HOSTS.set(host, true);
  } catch {
    // ignore invalid URLs
  }
}

export function clearDynamicStealthHostsForTest(): void {
  STEALTH_DYNAMIC_HOSTS.clear();
}

export function shouldEscalateToStealthTls(targetUrl: string, httpStatus?: number): boolean {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (STEALTH_BYPASS_HOSTS.some((rx) => rx.test(host))) return false;
  if (httpStatus === 403 || httpStatus === 406 || httpStatus === 429 || httpStatus === 503) {
    return true;
  }
  if (STEALTH_DYNAMIC_HOSTS.get(host)) return true;
  return STEALTH_CDN_HOST_PATTERNS.some((rx) => rx.test(host));
}

export function normalizeProxyUrlForGot(proxyUrl?: string | null): string | undefined {
  const clean = String(proxyUrl || '').trim();
  if (!clean) return undefined;
  return clean.replace(/^socks5h:\/\//i, 'socks5://');
}

function coerceHeadersRecord(
  input?: Record<string, string | undefined> | Headers | [string, string][]
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  if (!input) return out;
  if (input instanceof Headers) {
    input.forEach((v, k) => {
      out[k] = v;
    });
  } else if (Array.isArray(input)) {
    for (const [k, v] of input) {
      out[k] = v;
    }
  } else {
    Object.assign(out, input);
  }
  return out;
}

async function defaultGotClient(options: StealthGotRequestOptions): Promise<StealthGotResponseLike> {
  const reqOpts: ExtendedOptionsOfBufferResponseBody = {
    method: options.method as 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'OPTIONS',
    headers: options.headers,
    body: options.body,
    http2: options.http2,
    proxyUrl: options.proxyUrl,
    useHeaderGenerator: options.useHeaderGenerator,
    headerGeneratorOptions: options.headerGeneratorOptions,
    retry: options.retry,
    throwHttpErrors: options.throwHttpErrors,
    responseType: 'buffer',
    followRedirect: options.followRedirect,
    maxRedirects: options.maxRedirects,
    https: options.https,
    timeout: options.timeout,
    signal: options.signal,
  };
  const res = await gotScraping(options.url, reqOpts);
  return {
    statusCode: res.statusCode,
    statusMessage: res.statusMessage,
    headers: res.headers,
    rawBody: res.rawBody,
    body: res.body,
    url: res.url,
  };
}

function sanitizeStealthRedirectHeaders(
  headers: Record<string, string>,
  prevUrl: URL,
  nextUrl: URL
): Record<string, string> {
  const isSameOrigin = prevUrl.origin === nextUrl.origin;
  const isRawIpNext = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(nextUrl.hostname);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    if (
      !isSameOrigin &&
      (lower === 'host' || lower === 'authorization' || lower === 'cookie' || lower === 'origin')
    ) {
      continue;
    }
    if (!isSameOrigin && lower === 'referer' && isRawIpNext) {
      continue;
    }
    out[k] = v;
  }
  return stripProxyAndInternalHeaders(out);
}

export async function stealthHttpFetch(
  rawUrl: string,
  options: StealthFetchOptions = {}
): Promise<Response> {
  const startedAt = Date.now();
  const parsed = new URL(rawUrl);

  const validateHopUrl = async (target: string): Promise<URL> => {
    if (options.gotClient) {
      if (!isSafePublicHttpUrl(target)) {
        const err = new Error('Forbidden private or invalid target URL') as Error & {
          statusCode?: number;
        };
        err.statusCode = 403;
        throw err;
      }
      return new URL(target);
    }
    return await assertSafeProxyUrl(target);
  };

  let currentUrl = await validateHopUrl(parsed.toString());

  const stageHint: StreamStageName =
    options.stageHint ??
    (/\.m3u8(\?|$)/i.test(parsed.pathname) ? 'manifest_http' : 'segment_http');

  const rawHeaders = coerceHeadersRecord(options.headers);
  const profile = resolveDomainHeaderProfile(parsed.toString(), rawHeaders);
  let currentHeaders = stripProxyAndInternalHeaders(profile.headers);

  const totalTimeoutMs = Math.max(1_200, options.timeoutMs ?? 12_000);
  const connectTimeoutMs = Math.max(
    800,
    Math.min(totalTimeoutMs, options.connectTimeoutMs ?? 5_500)
  );
  const readTimeoutMs = Math.max(1_000, options.readTimeoutMs ?? totalTimeoutMs);
  const deadlineAt = startedAt + totalTimeoutMs;

  const client = options.gotClient ?? defaultGotClient;
  let currentMethod = (options.method || 'GET').toUpperCase();
  let currentBody = options.body;
  const MAX_REDIRECTS = 5;

  try {
    let gotRes: StealthGotResponseLike | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const remainingMs = Math.max(800, deadlineAt - Date.now());
      const resolvedProxy =
        options.proxyUrl !== undefined
          ? normalizeProxyUrlForGot(options.proxyUrl)
          : normalizeProxyUrlForGot(getSpainProxyUrlForTarget(currentUrl.toString()));

      const hopRes = await client({
        url: currentUrl.toString(),
        method: currentMethod,
        headers: currentHeaders,
        body: currentMethod === 'GET' || currentMethod === 'HEAD' ? undefined : currentBody,
        http2: options.http2 ?? currentUrl.protocol === 'https:',
        ...(resolvedProxy ? { proxyUrl: resolvedProxy } : {}),
        useHeaderGenerator: options.useHeaderGenerator ?? false,
        retry: { limit: 0 },
        throwHttpErrors: false,
        responseType: 'buffer',
        followRedirect: false,
        maxRedirects: 0,
        https: {
          rejectUnauthorized: options.rejectUnauthorized ?? true,
        },
        timeout: {
          lookup: Math.min(3_500, connectTimeoutMs),
          connect: Math.min(connectTimeoutMs, remainingMs),
          secureConnect: Math.min(connectTimeoutMs, remainingMs),
          response: Math.min(readTimeoutMs, remainingMs),
          request: remainingMs,
        },
        ...(options.signal ? { signal: options.signal } : {}),
      });

      const hopStatus = Number(hopRes.statusCode || 502);
      const rawLocation = hopRes.headers?.location ?? hopRes.headers?.Location;
      const locationStr = Array.isArray(rawLocation)
        ? String(rawLocation[0] || '').trim()
        : typeof rawLocation === 'string'
          ? rawLocation.trim()
          : '';

      if ([301, 302, 303, 307, 308].includes(hopStatus) && locationStr) {
        if (hop >= MAX_REDIRECTS) {
          const err = new Error('Too many redirects') as Error & { statusCode?: number };
          err.statusCode = 502;
          throw err;
        }
        let nextUrl: URL;
        try {
          nextUrl = new URL(locationStr, currentUrl);
        } catch {
          const err = new Error('Invalid redirect Location URL') as Error & { statusCode?: number };
          err.statusCode = 502;
          throw err;
        }
        const safeNextUrl = await validateHopUrl(nextUrl.toString());
        currentHeaders = sanitizeStealthRedirectHeaders(currentHeaders, currentUrl, safeNextUrl);
        if (hopStatus === 303 && currentMethod !== 'HEAD') {
          currentMethod = 'GET';
          currentBody = undefined;
        }
        currentUrl = safeNextUrl;
        continue;
      }

      gotRes = hopRes;
      break;
    }

    if (!gotRes) {
      const err = new Error('Too many redirects') as Error & { statusCode?: number };
      err.statusCode = 502;
      throw err;
    }

    const elapsedMs = Date.now() - startedAt;
    const status = Number(gotRes.statusCode || 502);
    const respHeaders = new Headers();
    for (const [k, v] of Object.entries(gotRes.headers || {})) {
      const lower = k.toLowerCase();
      if (lower === 'content-encoding' || lower === 'transfer-encoding' || lower.startsWith(':')) {
        continue;
      }
      if (Array.isArray(v)) {
        respHeaders.set(k, v.join(', '));
      } else if (typeof v === 'string') {
        respHeaders.set(k, v);
      }
    }

    const bodyBuffer = Buffer.isBuffer(gotRes.body)
      ? gotRes.body
      : typeof gotRes.body === 'string'
        ? Buffer.from(gotRes.body, 'utf8')
        : Buffer.isBuffer(gotRes.rawBody)
          ? gotRes.rawBody
          : Buffer.alloc(0);

    recordStreamStageEvent({
      stage: stageHint,
      ok: status >= 200 && status < 400,
      targetOrHost: currentUrl.host,
      statusCode: status,
      error: status >= 400 ? `HTTP ${status}` : undefined,
      latencyMs: elapsedMs,
    });

    const isNullBodyStatus = status === 204 || status === 205 || status === 304;
    const response = new Response(
      currentMethod === 'HEAD' || isNullBodyStatus || bodyBuffer.length === 0
        ? null
        : new Uint8Array(bodyBuffer),
      {
        status,
        statusText: gotRes.statusMessage || '',
        headers: respHeaders,
      }
    );

    const effectiveUrl = gotRes.url || currentUrl.toString();
    if (effectiveUrl !== currentUrl.toString()) {
      await validateHopUrl(effectiveUrl);
    }
    try {
      Object.defineProperty(response, 'url', { value: effectiveUrl });
    } catch {
      // ignore readonly property
    }

    return response;
  } catch (err) {
    const elapsedMs = Date.now() - startedAt;
    const errMsg = err instanceof Error ? err.message : String(err);
    const failedStage = classifyTransportStageFromError(stageHint, err);
    recordStreamStageEvent({
      stage: failedStage,
      ok: false,
      targetOrHost: currentUrl.host,
      error: errMsg,
      latencyMs: elapsedMs,
    });
    logger.debug(
      { host: currentUrl.host, stage: failedStage, elapsedMs, err: errMsg },
      'stealth_http_fetch_failed'
    );
    throw err;
  }
}
