/**
 * @module server/utils/stealthHttpClient
 * @description Stealth HTTP/2 + browser TLS fingerprint client powered by `got-scraping`
 * for HTTPS CDNs and WAFs (EasyBroadcast, RTVE, 3Cat, Amagi, Akamai, Xurvani, etc.)
 * that reject default Node.js TLS/JA3/HTTP1.1 fingerprints with 403.
 */
import { gotScraping, type ExtendedOptionsOfBufferResponseBody } from 'got-scraping';
import { logger } from './logger.ts';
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
];

const STEALTH_BYPASS_HOSTS: RegExp[] = [
  /(?:^|\.)googleapis\.com$/i,
  /(?:^|\.)google\.com$/i,
  /(?:^|\.)firebaseio\.com$/i,
  /(?:^|\.)themoviedb\.org$/i,
  /(?:^|\.)tmdb\.org$/i,
  /(?:^|\.)github\.com$/i,
  /(?:^|\.)githubusercontent\.com$/i,
];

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
  if (httpStatus === 403 || httpStatus === 406) return true;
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

export async function stealthHttpFetch(
  rawUrl: string,
  options: StealthFetchOptions = {}
): Promise<Response> {
  const startedAt = Date.now();
  const parsed = new URL(rawUrl);

  if (options.gotClient) {
    if (!isSafePublicHttpUrl(parsed.toString())) {
      throw new Error('Forbidden private or invalid target URL');
    }
  } else {
    await assertSafeProxyUrl(parsed.toString());
  }

  const stageHint: StreamStageName =
    options.stageHint ??
    (/\.m3u8(\?|$)/i.test(parsed.pathname) ? 'manifest_http' : 'segment_http');

  const rawHeaders = coerceHeadersRecord(options.headers);
  const profile = resolveDomainHeaderProfile(parsed.toString(), rawHeaders);
  const cleanHeaders = stripProxyAndInternalHeaders(profile.headers);

  const totalTimeoutMs = Math.max(1_200, options.timeoutMs ?? 12_000);
  const connectTimeoutMs = Math.max(
    800,
    Math.min(totalTimeoutMs, options.connectTimeoutMs ?? 5_500)
  );
  const readTimeoutMs = Math.max(1_000, options.readTimeoutMs ?? totalTimeoutMs);

  const resolvedProxy =
    options.proxyUrl !== undefined
      ? normalizeProxyUrlForGot(options.proxyUrl)
      : normalizeProxyUrlForGot(getSpainProxyUrlForTarget(parsed.toString()));

  const client = options.gotClient ?? defaultGotClient;
  const method = (options.method || 'GET').toUpperCase();

  try {
    const gotRes = await client({
      url: parsed.toString(),
      method,
      headers: cleanHeaders,
      body: options.body,
      http2: options.http2 ?? parsed.protocol === 'https:',
      ...(resolvedProxy ? { proxyUrl: resolvedProxy } : {}),
      useHeaderGenerator: options.useHeaderGenerator ?? false,
      retry: { limit: 0 },
      throwHttpErrors: false,
      responseType: 'buffer',
      followRedirect: true,
      maxRedirects: 5,
      https: {
        rejectUnauthorized: options.rejectUnauthorized ?? true,
      },
      timeout: {
        lookup: Math.min(3_500, connectTimeoutMs),
        connect: connectTimeoutMs,
        secureConnect: connectTimeoutMs,
        response: readTimeoutMs,
        request: totalTimeoutMs,
      },
      ...(options.signal ? { signal: options.signal } : {}),
    });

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
      targetOrHost: parsed.host,
      statusCode: status,
      error: status >= 400 ? `HTTP ${status}` : undefined,
      latencyMs: elapsedMs,
    });

    const response = new Response(
      method === 'HEAD' || bodyBuffer.length === 0 ? null : new Uint8Array(bodyBuffer),
      {
        status,
        statusText: gotRes.statusMessage || '',
        headers: respHeaders,
      }
    );

    try {
      const effectiveUrl = gotRes.url || parsed.toString();
      if (!options.gotClient && effectiveUrl !== parsed.toString()) {
        await assertSafeProxyUrl(effectiveUrl);
      }
      Object.defineProperty(response, 'url', { value: effectiveUrl });
    } catch {
      // ignore readonly property or redirect mismatch
    }

    return response;
  } catch (err) {
    const elapsedMs = Date.now() - startedAt;
    const errMsg = err instanceof Error ? err.message : String(err);
    const failedStage = classifyTransportStageFromError(stageHint, err);
    recordStreamStageEvent({
      stage: failedStage,
      ok: false,
      targetOrHost: parsed.host,
      error: errMsg,
      latencyMs: elapsedMs,
    });
    logger.debug(
      { host: parsed.host, stage: failedStage, elapsedMs, err: errMsg },
      'stealth_http_fetch_failed'
    );
    throw err;
  }
}
