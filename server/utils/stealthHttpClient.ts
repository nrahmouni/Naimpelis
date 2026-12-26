/**
 * @module server/utils/stealthHttpClient
 * @description Stealth HTTP/2 & HTTP/1.1 browser TLS fingerprint client powered by `got-scraping`
 * with zero-copy streaming (`gotScraping.stream` -> Web `ReadableStream`), per-host TLS/H2 session
 * persistence, shared IPv4-first DNS caching, adaptive HTTP/2 -> HTTP/1.1 fallback (including
 * throttled VOD CDN demotion), Chrome Desktop real-header escalation, backpressure-aware chunk-stall
 * watchdog, exact decompressed `Content-Length` hygiene, and pre-header jittered transient retries.
 */
import http from 'node:http';
import https from 'node:https';
import type { Readable } from 'node:stream';
import {
  gotScraping,
  TransformHeadersAgent,
  type ExtendedOptionsOfBufferResponseBody,
} from 'got-scraping';
import { logger } from './logger.ts';
import { LruTtlCache } from './lruCache.ts';
import { assertSafeProxyUrl, isSafePublicHttpUrl } from './ssrfGuard.ts';
import { cachedDnsLookup } from './tlsFetch.ts';
import {
  enforceRangePolicy,
  resolveDomainHeaderProfile,
  stripProxyAndInternalHeaders,
} from '../routes/proxies/domainHeaderProfiles.ts';
import { getSpainProxyUrlForTarget } from '../services/spainVpnGatewayService.ts';
import {
  classifyTransportStageFromError,
  recordStreamStageEvent,
  type StreamStageName,
} from '../services/hostTrafficController.ts';
import { isVodHostThrottled } from '../services/vodHostCircuitBreaker.ts';

export interface StealthGotRequestOptions {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string | Buffer;
  http2?: boolean;
  proxyUrl?: string;
  useHeaderGenerator?: boolean;
  headerGeneratorOptions?: Record<string, unknown>;
  sessionToken?: object;
  dnsLookup?: typeof cachedDnsLookup;
  dnsLookupIpVersion?: 4 | 6;
  decompress?: boolean;
  agent?: {
    http?: http.Agent;
    https?: https.Agent;
  };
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
  rawHeaders?: string[];
  rawBody?: Buffer;
  body: Buffer | string;
  url?: string;
}

export interface StealthGotStreamResponseMeta {
  statusCode?: number;
  statusMessage?: string;
  headers: Record<string, string | string[] | undefined>;
  rawHeaders?: string[];
  url?: string;
  complete?: boolean;
  destroyed?: boolean;
  destroy?: (err?: Error) => unknown;
  once?: (event: string, listener: (...args: unknown[]) => void) => unknown;
  off?: (event: string, listener: (...args: unknown[]) => void) => unknown;
  on?: (event: string, listener: (...args: unknown[]) => void) => unknown;
}

export type StealthGotStreamLike = Readable & {
  destroyed?: boolean;
  readableEnded?: boolean;
};

export type StealthGotClient = (
  options: StealthGotRequestOptions
) => Promise<StealthGotResponseLike>;

export type StealthGotStreamClient = (
  options: StealthGotRequestOptions
) => StealthGotStreamLike;

export interface StealthTelemetryEvent {
  url: string;
  host: string;
  method: string;
  statusCode?: number;
  headersMs: number;
  protocol: 'h2' | 'http/1.1';
  retries: number;
  usedHeaderGenerator: boolean;
  usedStream: boolean;
  error?: string;
}

export interface StealthFetchOptions {
  method?: string;
  headers?: Record<string, string | undefined> | Headers | [string, string][];
  body?: string | Buffer;
  timeoutMs?: number;
  connectTimeoutMs?: number;
  readTimeoutMs?: number;
  bodyIdleTimeoutMs?: number;
  maxRetries?: number;
  maxRedirects?: number;
  bufferResponse?: boolean;
  signal?: AbortSignal;
  proxyUrl?: string | null;
  http2?: boolean;
  rejectUnauthorized?: boolean;
  useHeaderGenerator?: boolean;
  headerGeneratorOptions?: Record<string, unknown>;
  stageHint?: StreamStageName;
  gotClient?: StealthGotClient;
  gotStreamClient?: StealthGotStreamClient;
  onTelemetry?: (event: StealthTelemetryEvent) => void;
}

export class StealthTransportError extends Error {
  readonly code?: string;
  readonly statusCode?: number;
  readonly retryable: boolean;
  readonly phase: 'dns_tcp' | 'tls' | 'headers' | 'body' | 'redirect' | 'ssrf';
  readonly url: string;
  readonly durationMs: number;

  constructor(
    message: string,
    info: {
      code?: string;
      statusCode?: number;
      retryable?: boolean;
      phase: 'dns_tcp' | 'tls' | 'headers' | 'body' | 'redirect' | 'ssrf';
      url: string;
      durationMs: number;
      cause?: unknown;
    }
  ) {
    super(message, info.cause !== undefined ? { cause: info.cause } : undefined);
    this.name = 'StealthTransportError';
    this.code = info.code;
    this.statusCode = info.statusCode;
    this.retryable = Boolean(info.retryable);
    this.phase = info.phase;
    this.url = info.url;
    this.durationMs = info.durationMs;
  }
}

const DEFAULT_BODY_IDLE_TIMEOUT_MS = 9_000;
const DEFAULT_MAX_RETRIES = 1;
const DEFAULT_MAX_REDIRECTS = 5;
const RETRYABLE_STATUS_CODES = new Set([408, 429, 502, 503, 504]);
const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

const CHROME_DESKTOP_HEADER_GENERATOR_OPTIONS: Record<string, unknown> = {
  browsers: [{ name: 'chrome', minVersion: 120 }],
  devices: ['desktop'],
  operatingSystems: ['windows', 'macos', 'linux'],
  locales: ['en-US', 'es-ES'],
};

const HOP_BY_HOP_OR_LEAK_HEADER_RE =
  /^(?:connection|keep-alive|transfer-encoding|upgrade|te|trailer|proxy-connection|proxy-authenticate|proxy-authorization|cdn-loop|cf-[a-z0-9-]+|x-forwarded-[a-z0-9-]+|forwarded|via|x-real-ip|true-client-ip)$/i;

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
const STEALTH_HOST_SESSIONS = new LruTtlCache<string, Record<string, never>>(250, 30 * 60 * 1000);
const STEALTH_PROTOCOL_CACHE = new LruTtlCache<string, 'h2' | 'http/1.1'>(250, 10 * 60 * 1000);
const STEALTH_CHROME_HEADERS_HOSTS = new LruTtlCache<string, true>(250, 30 * 60 * 1000);

const STEALTH_BYPASS_HOSTS: RegExp[] = [
  /(?:^|\.)googleapis\.com$/i,
  /(?:^|\.)google\.com$/i,
  /(?:^|\.)firebaseio\.com$/i,
  /(?:^|\.)themoviedb\.org$/i,
  /(?:^|\.)tmdb\.org$/i,
  /(?:^|\.)github\.com$/i,
  /(?:^|\.)githubusercontent\.com$/i,
];

// Lazy-initialized TransformHeadersAgent keep-alive pools sharing cachedDnsLookup
// (avoids module-evaluation circular init ordering with tlsFetch.ts under esbuild/ESM)
let cachedStealthHttpAgent: http.Agent | null = null;
let cachedStealthStrictHttpsAgent: https.Agent | null = null;
let cachedStealthRelaxedHttpsAgent: https.Agent | null = null;

const lazyDnsLookup: typeof cachedDnsLookup = (hostname, options, callback) => {
  cachedDnsLookup(hostname, options as never, callback as never);
};

function getStealthKeepAliveAgents(rejectUnauthorized: boolean): {
  http: http.Agent;
  https: https.Agent;
} {
  if (!cachedStealthHttpAgent) {
    cachedStealthHttpAgent = new TransformHeadersAgent(
      new http.Agent({
        keepAlive: true,
        keepAliveMsecs: 15_000,
        maxSockets: 64,
        maxFreeSockets: 16,
        lookup: lazyDnsLookup as never,
      })
    ) as unknown as http.Agent;
  }
  if (rejectUnauthorized) {
    if (!cachedStealthStrictHttpsAgent) {
      cachedStealthStrictHttpsAgent = new TransformHeadersAgent(
        new https.Agent({
          rejectUnauthorized: true,
          keepAlive: true,
          keepAliveMsecs: 15_000,
          maxSockets: 64,
          maxFreeSockets: 16,
          lookup: lazyDnsLookup as never,
        })
      ) as unknown as https.Agent;
    }
    return { http: cachedStealthHttpAgent, https: cachedStealthStrictHttpsAgent };
  }
  if (!cachedStealthRelaxedHttpsAgent) {
    cachedStealthRelaxedHttpsAgent = new TransformHeadersAgent(
      new https.Agent({
        rejectUnauthorized: false,
        keepAlive: true,
        keepAliveMsecs: 15_000,
        maxSockets: 64,
        maxFreeSockets: 16,
        lookup: lazyDnsLookup as never,
      })
    ) as unknown as https.Agent;
  }
  return { http: cachedStealthHttpAgent, https: cachedStealthRelaxedHttpsAgent };
}

function normalizeHostname(targetUrl: string): string {
  try {
    return new URL(targetUrl).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

function getOrCreateHostSessionToken(host: string): object {
  const existing = STEALTH_HOST_SESSIONS.get(host);
  if (existing) return existing;
  const fresh: Record<string, never> = {};
  STEALTH_HOST_SESSIONS.set(host, fresh);
  return fresh;
}

function resetHostSessionToken(host: string): void {
  if (!host) return;
  STEALTH_HOST_SESSIONS.delete(host);
}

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

export function clearStealthCachesForTest(): void {
  STEALTH_DYNAMIC_HOSTS.clear();
  STEALTH_HOST_SESSIONS.clear();
  STEALTH_PROTOCOL_CACHE.clear();
  STEALTH_CHROME_HEADERS_HOSTS.clear();
}

export function getStealthHostProtocol(targetUrl: string): 'h2' | 'http/1.1' | null {
  const host = normalizeHostname(targetUrl);
  if (!host) return null;
  return STEALTH_PROTOCOL_CACHE.get(host) ?? null;
}

export function markStealthHostHttp1Only(targetUrl: string): void {
  const host = normalizeHostname(targetUrl);
  if (!host) return;
  STEALTH_PROTOCOL_CACHE.set(host, 'http/1.1');
  resetHostSessionToken(host);
}

export function markStealthHostNeedsChromeHeaders(targetUrl: string): void {
  const host = normalizeHostname(targetUrl);
  if (!host || STEALTH_BYPASS_HOSTS.some((rx) => rx.test(host))) return;
  STEALTH_CHROME_HEADERS_HOSTS.set(host, true);
}

export function shouldUseStealthChromeHeaders(targetUrl: string): boolean {
  const host = normalizeHostname(targetUrl);
  if (!host) return false;
  return Boolean(STEALTH_CHROME_HEADERS_HOSTS.get(host));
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

export function isHttp2ProtocolError(err: unknown): boolean {
  if (!err) return false;
  const e = err as { code?: unknown; message?: unknown; cause?: { code?: unknown; message?: unknown } };
  const haystack = `${String(e.code || '')} ${String(e.message || '')} ${String(e.cause?.code || '')} ${String(e.cause?.message || '')}`;
  return /ERR_HTTP2_|NGHTTP2_|GOAWAY|RST_STREAM|ENHANCE_YOUR_CALM|PROTOCOL_ERROR|HTTP2_SESSION|http2.*(?:closed|destroyed|refused|reset)/i.test(
    haystack
  );
}

export function isRetryableTransportError(err: unknown): boolean {
  if (!err) return false;
  const e = err as {
    name?: unknown;
    code?: unknown;
    statusCode?: unknown;
    message?: unknown;
    cause?: { code?: unknown; message?: unknown };
  };
  if (e.name === 'AbortError' || e.code === 'ERR_ABORTED') return false;
  if (e.code === 'ERR_SSRF_PRIVATE_IP' || e.statusCode === 403) return false;
  if (isHttp2ProtocolError(err)) return true;
  const code = String(e.code || e.cause?.code || '');
  if (
    /^(?:ECONNRESET|ETIMEDOUT|EPIPE|EAI_AGAIN|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|UND_ERR_CONNECT_TIMEOUT|UND_ERR_SOCKET|ERR_SOCKET_CLOSED)$/i.test(
      code
    )
  ) {
    return true;
  }
  const msg = `${String(e.message || '')} ${String(e.cause?.message || '')}`;
  return /socket hang up|ECONNRESET|ETIMEDOUT|EPIPE|EAI_AGAIN|client network socket disconnected|other side closed/i.test(
    msg
  );
}

export function parseRetryAfterMs(
  rawValue: string | string[] | undefined,
  maxCapMs = 2_000
): number | null {
  const val = Array.isArray(rawValue) ? rawValue[0] : rawValue;
  if (!val || typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  const asSeconds = Number(trimmed);
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return Math.min(maxCapMs, Math.max(50, Math.round(asSeconds * 1_000)));
  }
  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    const delta = parsedDate - Date.now();
    if (delta <= 0) return 50;
    return Math.min(maxCapMs, Math.max(50, delta));
  }
  return null;
}

function computeJitteredBackoffMs(attempt: number, baseMs = 250, maxMs = 1_500): number {
  const exp = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attempt)));
  return Math.max(50, Math.round(exp * (0.5 + Math.random() * 0.5)));
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) {
    return Promise.reject(signal.reason || new DOMException('The operation was aborted.', 'AbortError'));
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason || new DOMException('The operation was aborted.', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    timer.unref?.();
    signal?.addEventListener('abort', onAbort, { once: true });
  });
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

function sanitizeOutboundStealthHeaders(
  targetUrl: string,
  headers: Record<string, string | undefined>
): Record<string, string> {
  const baseCleaned = stripProxyAndInternalHeaders(headers);
  const filtered: Record<string, string> = {};
  for (const [k, v] of Object.entries(baseCleaned)) {
    if (HOP_BY_HOP_OR_LEAK_HEADER_RE.test(k)) continue;
    filtered[k] = v;
  }
  return enforceRangePolicy(targetUrl, filtered);
}

/**
 * Strips generic browser User-Agent / Accept headers when escalating to `useHeaderGenerator: true`
 * so `got-scraping`'s Chrome generator produces a coherent UA + `sec-ch-ua*` + header ordering pair,
 * while strictly preserving domain `Referer`, `Origin`, `Cookie`, Fastream's `Accept-Language: *`,
 * and Range-safe `Range` headers.
 */
const SUPPORTED_DECOMPRESS_ENCODINGS = new Set(['gzip', 'x-gzip', 'deflate', 'x-deflate', 'br']);

function sanitizeAcceptEncodingWithoutZstd(rawValue?: string): string {
  if (!rawValue) return 'gzip, deflate, br';
  const parts = rawValue
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !/^zstd(?:\s*;|$)/i.test(p));
  return parts.length > 0 ? parts.join(', ') : 'gzip, deflate, br';
}

function prepareHeadersForChromeGenerator(
  targetUrl: string,
  headers: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  const host = normalizeHostname(targetUrl);
  const isFastream = /(?:^|\.)fastream\.[a-z]+$/i.test(host);
  let explicitAcceptEncoding: string | undefined;
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    if (lower === 'user-agent') {
      // Preserve non-browser specialist player UAs (VLC, IPTVSmarters), drop generic browser UA
      if (!/Mozilla\/5\.0/i.test(v)) {
        out[k] = v;
      }
      continue;
    }
    if (lower === 'accept' && v.trim() === '*/*') {
      continue;
    }
    if (lower === 'accept-language' && !isFastream) {
      continue;
    }
    if (lower === 'accept-encoding') {
      explicitAcceptEncoding = v;
      continue;
    }
    out[k] = v;
  }
  // Override header-generator's default `zstd` token: got-scraping's fixDecompress only
  // decompresses gzip/deflate/br and passes zstd through raw.
  out['Accept-Encoding'] = sanitizeAcceptEncodingWithoutZstd(explicitAcceptEncoding);
  return enforceRangePolicy(targetUrl, out);
}

function sanitizeStealthRedirectHeaders(
  headers: Record<string, string>,
  prevUrl: URL,
  nextUrl: URL,
  dropEntityBodyHeaders = false
): Record<string, string> {
  const isSameOrigin = prevUrl.origin === nextUrl.origin;
  const isRawIpNext = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(nextUrl.hostname);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    if (
      dropEntityBodyHeaders &&
      (lower === 'content-type' || lower === 'content-length' || lower === 'content-encoding')
    ) {
      continue;
    }
    if (
      !isSameOrigin &&
      (lower === 'host' ||
        lower === 'authorization' ||
        lower === 'proxy-authorization' ||
        lower === 'cookie' ||
        lower === 'x-api-key' ||
        lower === 'x-auth-token' ||
        lower === 'origin')
    ) {
      continue;
    }
    if (!isSameOrigin && lower === 'referer' && isRawIpNext) {
      continue;
    }
    out[k] = v;
  }
  return sanitizeOutboundStealthHeaders(nextUrl.toString(), out);
}

function detectOriginalContentEncoding(res: {
  headers?: Record<string, string | string[] | undefined>;
  rawHeaders?: string[];
}): string {
  if (Array.isArray(res.rawHeaders)) {
    for (let i = 0; i < res.rawHeaders.length - 1; i += 2) {
      if (String(res.rawHeaders[i] || '').toLowerCase() === 'content-encoding') {
        const val = String(res.rawHeaders[i + 1] || '').trim().toLowerCase();
        if (val) return val;
      }
    }
  }
  const hdr = res.headers?.['content-encoding'] ?? res.headers?.['Content-Encoding'];
  const val = (Array.isArray(hdr) ? hdr[0] : hdr || '').trim().toLowerCase();
  return val;
}

function buildSanitizedResponseHeaders(
  rawRes: {
    headers?: Record<string, string | string[] | undefined>;
    rawHeaders?: string[];
  },
  opts: {
    originalEncoding: string;
    wasDecompressed: boolean;
    exactBufferLength?: number;
  }
): Headers {
  const stripContentEncoding = opts.wasDecompressed || opts.originalEncoding === 'identity';
  const respHeaders = new Headers();
  for (const [k, v] of Object.entries(rawRes.headers || {})) {
    const lower = k.toLowerCase();
    if (
      lower === 'transfer-encoding' ||
      lower.startsWith(':') ||
      (stripContentEncoding && lower === 'content-encoding') ||
      (opts.wasDecompressed && lower === 'content-length')
    ) {
      continue;
    }
    if (Array.isArray(v)) {
      respHeaders.set(k, v.join(', '));
    } else if (typeof v === 'string') {
      respHeaders.set(k, v);
    }
  }
  if (
    opts.wasDecompressed &&
    typeof opts.exactBufferLength === 'number' &&
    opts.exactBufferLength > 0
  ) {
    respHeaders.set('content-length', String(opts.exactBufferLength));
  }
  return respHeaders;
}

function resolveAdaptiveHttp2(
  targetUrl: string,
  host: string,
  explicitHttp2: boolean | undefined,
  didH2Downgrade: boolean
): boolean {
  if (explicitHttp2 === false || didH2Downgrade) return false;
  if (!targetUrl.startsWith('https://')) return false;
  if (STEALTH_PROTOCOL_CACHE.get(host) === 'http/1.1') return false;
  if (isVodHostThrottled(targetUrl)) return false;
  return true;
}

function buildGotBaseOptions(options: StealthGotRequestOptions): Record<string, unknown> {
  const out: Record<string, unknown> = {
    method: options.method as 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'OPTIONS',
    headers: options.headers,
    body: options.body,
    http2: options.http2,
    useHeaderGenerator: options.useHeaderGenerator,
    headerGeneratorOptions: options.headerGeneratorOptions,
    sessionToken: options.sessionToken,
    decompress: options.decompress ?? true,
    retry: options.retry,
    throwHttpErrors: options.throwHttpErrors,
    followRedirect: options.followRedirect,
    maxRedirects: options.maxRedirects,
    https: options.https,
    timeout: options.timeout,
  };
  if (options.proxyUrl) {
    out.proxyUrl = options.proxyUrl;
  } else {
    if (options.dnsLookup) out.dnsLookup = options.dnsLookup;
    if (options.dnsLookupIpVersion) out.dnsLookupIpVersion = options.dnsLookupIpVersion;
    if (options.agent) out.agent = options.agent;
  }
  if (options.signal) {
    out.signal = options.signal;
  }
  return out;
}

async function defaultGotClient(options: StealthGotRequestOptions): Promise<StealthGotResponseLike> {
  const reqOpts = {
    ...buildGotBaseOptions(options),
    responseType: 'buffer',
  } as ExtendedOptionsOfBufferResponseBody;
  const res = await gotScraping(options.url, reqOpts);
  return {
    statusCode: res.statusCode,
    statusMessage: res.statusMessage,
    headers: res.headers,
    rawHeaders: (res as { rawHeaders?: string[] }).rawHeaders,
    rawBody: res.rawBody,
    body: res.body,
    url: res.url,
  };
}

function defaultGotStreamClient(options: StealthGotRequestOptions): StealthGotStreamLike {
  const reqOpts = buildGotBaseOptions(options);
  return gotScraping.stream(options.url, reqOpts as never) as unknown as StealthGotStreamLike;
}

function safelyDiscardNodeStream(
  stream: StealthGotStreamLike,
  rawRes?: StealthGotStreamResponseMeta | null
): void {
  // Ensure permanent no-op error listeners so tearing down a redirect/retry stream never crashes
  if (stream.listenerCount('error') === 0) {
    stream.on('error', () => {});
  }
  try {
    if (!stream.destroyed) {
      stream.destroy();
    }
  } catch {
    // ignore
  }
  if (rawRes && rawRes !== (stream as unknown) && typeof rawRes.destroy === 'function') {
    try {
      if (typeof rawRes.on === 'function') {
        rawRes.on('error', () => {});
      }
      if (!rawRes.destroyed) {
        rawRes.destroy();
      }
    } catch {
      // ignore
    }
  }
}

interface PostResponseCaptureState {
  error: unknown | null;
  closedPrematurely: boolean;
}

interface OpenedStreamingAttempt {
  stream: StealthGotStreamLike;
  rawRes: StealthGotStreamResponseMeta;
  postResponseState: PostResponseCaptureState;
  detachPostResponseCapture: () => void;
}

/**
 * Wraps a Node `gotScraping.stream` readable into a zero-copy backpressure-aware Web `ReadableStream`
 * with a chunk-stall watchdog (`bodyIdleTimeoutMs`) that pauses cleanly under consumer backpressure
 * and tears down all timers & upstream sockets deterministically on end, error, cancel, or abort.
 */
function createStealthWebStream(
  gotStream: StealthGotStreamLike,
  rawRes: StealthGotStreamResponseMeta,
  opts: {
    bodyIdleTimeoutMs: number;
    signal?: AbortSignal;
    postResponseState?: PostResponseCaptureState;
    detachPostResponseCapture?: () => void;
  }
): ReadableStream<Uint8Array> {
  const bodyIdleTimeoutMs = Math.max(0, opts.bodyIdleTimeoutMs);
  const signal = opts.signal;

  let settled = false;
  let pausedForBackpressure = false;
  let lastActivityAt = Date.now();
  let stallTimer: ReturnType<typeof setTimeout> | null = null;

  let onData: ((chunk: Buffer | Uint8Array | string) => void) | null = null;
  let onEnd: (() => void) | null = null;
  let onStreamClose: (() => void) | null = null;
  let onRawResClose: (() => void) | null = null;
  let onSignalAbort: (() => void) | null = null;

  const clearStallTimer = () => {
    if (stallTimer) {
      clearTimeout(stallTimer);
      stallTimer = null;
    }
  };

  const detachDataListeners = () => {
    clearStallTimer();
    opts.detachPostResponseCapture?.();
    if (onData) {
      gotStream.off('data', onData);
      onData = null;
    }
    if (onEnd) {
      gotStream.off('end', onEnd);
      onEnd = null;
    }
    if (onStreamClose) {
      gotStream.off('close', onStreamClose);
      onStreamClose = null;
    }
    if (onRawResClose && rawRes && rawRes !== (gotStream as unknown) && typeof rawRes.off === 'function') {
      rawRes.off('close', onRawResClose);
      onRawResClose = null;
    }
    if (onSignalAbort && signal) {
      signal.removeEventListener('abort', onSignalAbort);
      onSignalAbort = null;
    }
  };

  const destroyUpstream = () => {
    safelyDiscardNodeStream(gotStream, rawRes);
  };

  let armStallTimerImpl: () => void = () => {};

  return new ReadableStream<Uint8Array>({
    start(controller) {
      const closeOnce = () => {
        if (settled) return;
        settled = true;
        detachDataListeners();
        try {
          controller.close();
        } catch {
          // Controller already closed or errored
        }
      };

      const errorOnce = (err: unknown) => {
        if (settled) return;
        settled = true;
        detachDataListeners();
        destroyUpstream();
        try {
          controller.error(err);
        } catch {
          // Controller already closed or errored
        }
      };

      const armStallTimer = () => {
        if (settled || pausedForBackpressure || bodyIdleTimeoutMs <= 0) return;
        clearStallTimer();
        const elapsed = Date.now() - lastActivityAt;
        const waitMs = Math.max(50, bodyIdleTimeoutMs - elapsed);
        stallTimer = setTimeout(() => {
          stallTimer = null;
          if (settled || pausedForBackpressure) return;
          const idleFor = Date.now() - lastActivityAt;
          if (idleFor < bodyIdleTimeoutMs - 25) {
            armStallTimer();
            return;
          }
          errorOnce(
            new DOMException(
              `Upstream stealth body stall timeout after ${bodyIdleTimeoutMs}ms`,
              'TimeoutError'
            )
          );
        }, waitMs);
        stallTimer.unref?.();
      };
      armStallTimerImpl = armStallTimer;

      // Permanent error listeners prevent uncaught exceptions during post-cancel teardown
      gotStream.on('error', (err: Error) => {
        if (settled) return;
        errorOnce(err);
      });
      if (rawRes && rawRes !== (gotStream as unknown) && typeof rawRes.on === 'function') {
        rawRes.on('error', (err: unknown) => {
          if (settled) return;
          errorOnce(err instanceof Error ? err : new Error(String(err)));
        });
      }

      // Hand off from openStreamingAttempt post-response capture with zero gap
      opts.detachPostResponseCapture?.();

      const earlyErr =
        opts.postResponseState?.error ?? (gotStream as { errored?: unknown }).errored ?? null;
      if (earlyErr) {
        errorOnce(earlyErr);
        return;
      }

      if (signal) {
        if (signal.aborted) {
          errorOnce(signal.reason || new DOMException('The operation was aborted.', 'AbortError'));
          return;
        }
        onSignalAbort = () => {
          errorOnce(signal.reason || new DOMException('The operation was aborted.', 'AbortError'));
        };
        signal.addEventListener('abort', onSignalAbort, { once: true });
      }

      if (
        (opts.postResponseState?.closedPrematurely || gotStream.destroyed) &&
        !gotStream.readableEnded
      ) {
        errorOnce(new Error('Upstream stealth stream closed prematurely'));
        return;
      }

      onData = (chunk: Buffer | Uint8Array | string) => {
        if (settled) return;
        lastActivityAt = Date.now();
        let view: Uint8Array;
        if (Buffer.isBuffer(chunk)) {
          view = new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
        } else if (chunk instanceof Uint8Array) {
          view = chunk;
        } else {
          const buf = Buffer.from(chunk);
          view = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
        }
        if (view.byteLength === 0) return;
        try {
          controller.enqueue(view);
          if (controller.desiredSize !== null && controller.desiredSize <= 0) {
            pausedForBackpressure = true;
            clearStallTimer();
            gotStream.pause();
          }
        } catch {
          settled = true;
          detachDataListeners();
          destroyUpstream();
        }
      };

      onEnd = () => {
        closeOnce();
      };

      onStreamClose = () => {
        if (settled) return;
        if (rawRes?.complete === false || !gotStream.readableEnded) {
          errorOnce(new Error('Upstream stealth stream closed prematurely'));
          return;
        }
        closeOnce();
      };

      if (rawRes && rawRes !== (gotStream as unknown) && typeof rawRes.once === 'function') {
        onRawResClose = () => {
          if (!settled && rawRes.complete === false) {
            errorOnce(new Error('Upstream stealth response closed prematurely'));
          }
        };
        rawRes.once('close', onRawResClose);
      }

      gotStream.on('data', onData);
      gotStream.once('end', onEnd);
      gotStream.once('close', onStreamClose);

      if (gotStream.readableEnded) {
        closeOnce();
      } else {
        armStallTimer();
      }
    },
    pull() {
      if (settled) return;
      if (pausedForBackpressure || gotStream.isPaused()) {
        pausedForBackpressure = false;
        lastActivityAt = Date.now();
        armStallTimerImpl();
        gotStream.resume();
      }
    },
    cancel() {
      if (settled) return;
      settled = true;
      detachDataListeners();
      destroyUpstream();
    },
  });
}

async function openStreamingAttempt(
  streamFactory: StealthGotStreamClient,
  reqOpts: StealthGotRequestOptions,
  headerDeadlineMs: number
): Promise<OpenedStreamingAttempt> {
  return new Promise((resolve, reject) => {
    if (reqOpts.signal?.aborted) {
      reject(reqOpts.signal.reason || new DOMException('The operation was aborted.', 'AbortError'));
      return;
    }

    let gotStream: StealthGotStreamLike;
    try {
      gotStream = streamFactory(reqOpts);
    } catch (syncErr) {
      reject(syncErr);
      return;
    }

    let settled = false;
    let headerTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanupPreHeader = () => {
      if (headerTimer) {
        clearTimeout(headerTimer);
        headerTimer = null;
      }
      gotStream.off('response', onResponse);
      gotStream.off('error', onPreHeaderError);
      reqOpts.signal?.removeEventListener('abort', onExternalAbort);
    };

    const failOnce = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanupPreHeader();
      safelyDiscardNodeStream(gotStream);
      reject(err);
    };

    const onExternalAbort = () => {
      failOnce(reqOpts.signal?.reason || new DOMException('The operation was aborted.', 'AbortError'));
    };

    const onPreHeaderError = (err: Error) => {
      failOnce(err);
    };

    const onResponse = (rawRes: StealthGotStreamResponseMeta) => {
      if (settled) return;
      settled = true;
      cleanupPreHeader();

      // Capture any error or premature close emitted between 'response' and Web ReadableStream wiring
      // (e.g. during microtask turns or async effectiveUrl SSRF validation).
      const postResponseState: PostResponseCaptureState = {
        error: null,
        closedPrematurely: false,
      };
      const onPostResponseError = (err: Error) => {
        if (postResponseState.error === null) {
          postResponseState.error = err;
        }
      };
      const onPostResponseClose = () => {
        if (rawRes.complete === false || !gotStream.readableEnded) {
          postResponseState.closedPrematurely = true;
        }
      };
      const onPostRawResClose = () => {
        if (rawRes.complete === false) {
          postResponseState.closedPrematurely = true;
        }
      };
      const noopErrorGuard = () => {};

      gotStream.on('error', noopErrorGuard);
      gotStream.on('error', onPostResponseError);
      gotStream.once('close', onPostResponseClose);
      if (rawRes && rawRes !== (gotStream as unknown) && typeof rawRes.once === 'function') {
        rawRes.once('close', onPostRawResClose);
      }

      let detached = false;
      const detachPostResponseCapture = () => {
        if (detached) return;
        detached = true;
        gotStream.off('error', onPostResponseError);
        gotStream.off('close', onPostResponseClose);
        if (rawRes && rawRes !== (gotStream as unknown) && typeof rawRes.off === 'function') {
          rawRes.off('close', onPostRawResClose);
        }
      };

      resolve({
        stream: gotStream,
        rawRes,
        postResponseState,
        detachPostResponseCapture,
      });
    };

    gotStream.on('error', onPreHeaderError);
    gotStream.once('response', onResponse);
    reqOpts.signal?.addEventListener('abort', onExternalAbort, { once: true });

    headerTimer = setTimeout(() => {
      headerTimer = null;
      failOnce(
        new DOMException(
          `Upstream stealth headers timeout after ${headerDeadlineMs}ms`,
          'TimeoutError'
        )
      );
    }, Math.max(800, headerDeadlineMs));
    headerTimer.unref?.();
  });
}

export async function stealthHttpFetch(
  rawUrl: string,
  options: StealthFetchOptions = {}
): Promise<Response> {
  const startedAt = Date.now();
  const parsed = new URL(rawUrl);

  const validateHopUrl = async (target: string): Promise<URL> => {
    if (options.gotClient || options.gotStreamClient) {
      if (!isSafePublicHttpUrl(target)) {
        const err = new StealthTransportError('Forbidden private or invalid target URL', {
          code: 'ERR_SSRF_PRIVATE_IP',
          statusCode: 403,
          retryable: false,
          phase: 'ssrf',
          url: target,
          durationMs: Date.now() - startedAt,
        });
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
  let currentHeaders = sanitizeOutboundStealthHeaders(currentUrl.toString(), profile.headers);

  const totalTimeoutMs = Math.max(1_200, options.timeoutMs ?? 12_000);
  const connectTimeoutMs = Math.max(
    800,
    Math.min(totalTimeoutMs, options.connectTimeoutMs ?? 5_500)
  );
  const readTimeoutMs = Math.max(1_000, options.readTimeoutMs ?? totalTimeoutMs);
  const bodyIdleTimeoutMs = options.bodyIdleTimeoutMs ?? DEFAULT_BODY_IDLE_TIMEOUT_MS;
  const maxRedirects = Math.max(0, options.maxRedirects ?? DEFAULT_MAX_REDIRECTS);
  const maxRetries = Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES);
  const deadlineAt = startedAt + totalTimeoutMs;

  const useStreamMode =
    Boolean(options.gotStreamClient) || (!options.bufferResponse && !options.gotClient);
  const bufferedClient = options.gotClient ?? defaultGotClient;
  const streamClient = options.gotStreamClient ?? defaultGotStreamClient;

  let currentMethod = (options.method || 'GET').toUpperCase();
  let currentBody = options.body;
  const visitedUrls = new Set<string>([currentUrl.toString()]);

  let totalRetriesUsed = 0;
  let lastProtocol: 'h2' | 'http/1.1' = 'h2';
  let lastUsedHeaderGen = false;

  try {
    for (let hop = 0; hop <= maxRedirects; hop++) {
      const currentUrlStr = currentUrl.toString();
      const currentHost = currentUrl.hostname.toLowerCase().replace(/\.$/, '');
      const isIdempotent = currentMethod === 'GET' || currentMethod === 'HEAD';
      const rejectUnauthorized = options.rejectUnauthorized ?? true;

      let didH2Downgrade = false;
      let didChromeHeaderEscalation = false;
      let hopTransientRetries = 0;

      // Per-hop attempt loop: handles adaptive H2->H1 fallback, 403/406 Chrome header escalation,
      // and pre-header jittered transient retries (before body streaming begins).
      while (true) {
        if (options.signal?.aborted) {
          throw options.signal.reason || new DOMException('The operation was aborted.', 'AbortError');
        }

        const remainingMs = Math.max(800, deadlineAt - Date.now());
        const resolvedProxy =
          options.proxyUrl !== undefined
            ? normalizeProxyUrlForGot(options.proxyUrl)
            : normalizeProxyUrlForGot(getSpainProxyUrlForTarget(currentUrlStr));

        const useHttp2 = resolveAdaptiveHttp2(
          currentUrlStr,
          currentHost,
          options.http2,
          didH2Downgrade
        );
        lastProtocol = useHttp2 ? 'h2' : 'http/1.1';

        const useHeaderGenerator =
          didChromeHeaderEscalation ||
          options.useHeaderGenerator === true ||
          (options.useHeaderGenerator === undefined &&
            Boolean(STEALTH_CHROME_HEADERS_HOSTS.get(currentHost)));
        lastUsedHeaderGen = useHeaderGenerator;

        const attemptHeaders = useHeaderGenerator
          ? prepareHeadersForChromeGenerator(currentUrlStr, currentHeaders)
          : enforceRangePolicy(currentUrlStr, currentHeaders);

        const reqOpts: StealthGotRequestOptions = {
          url: currentUrlStr,
          method: currentMethod,
          headers: attemptHeaders,
          body: currentMethod === 'GET' || currentMethod === 'HEAD' ? undefined : currentBody,
          http2: useHttp2,
          ...(resolvedProxy ? { proxyUrl: resolvedProxy } : {}),
          useHeaderGenerator,
          ...(useHeaderGenerator
            ? {
                headerGeneratorOptions:
                  options.headerGeneratorOptions ?? CHROME_DESKTOP_HEADER_GENERATOR_OPTIONS,
              }
            : {}),
          sessionToken: getOrCreateHostSessionToken(currentHost),
          ...(!resolvedProxy
            ? {
                dnsLookup: lazyDnsLookup,
                dnsLookupIpVersion: 4 as const,
                agent: getStealthKeepAliveAgents(rejectUnauthorized),
              }
            : {}),
          decompress: true,
          retry: { limit: 0 },
          throwHttpErrors: false,
          followRedirect: false,
          maxRedirects: 0,
          https: { rejectUnauthorized },
          timeout: useStreamMode
            ? {
                lookup: Math.min(3_500, connectTimeoutMs),
                connect: Math.min(connectTimeoutMs, remainingMs),
                secureConnect: Math.min(connectTimeoutMs, remainingMs),
                response: Math.min(readTimeoutMs, remainingMs),
                // Explicitly override gotScraping.defaults.options.timeout.request (60s)
                // so long progressive MP4 / large TS streams are never killed mid-body.
                request: undefined,
              }
            : {
                lookup: Math.min(3_500, connectTimeoutMs),
                connect: Math.min(connectTimeoutMs, remainingMs),
                secureConnect: Math.min(connectTimeoutMs, remainingMs),
                response: Math.min(readTimeoutMs, remainingMs),
                request: remainingMs,
              },
          ...(options.signal ? { signal: options.signal } : {}),
        };

        let status = 502;
        let statusMessage = '';
        let respRawMeta: {
          headers: Record<string, string | string[] | undefined>;
          rawHeaders?: string[];
          url?: string;
        };
        let activeStream: OpenedStreamingAttempt | null = null;
        let bufferedRes: StealthGotResponseLike | null = null;

        try {
          if (useStreamMode) {
            activeStream = await openStreamingAttempt(streamClient, reqOpts, remainingMs);
            status = Number(activeStream.rawRes.statusCode || 502);
            statusMessage = activeStream.rawRes.statusMessage || '';
            respRawMeta = activeStream.rawRes;
          } else {
            bufferedRes = await bufferedClient({ ...reqOpts, responseType: 'buffer' });
            status = Number(bufferedRes.statusCode || 502);
            statusMessage = bufferedRes.statusMessage || '';
            respRawMeta = bufferedRes;
          }
        } catch (attemptErr) {
          if (
            options.signal?.aborted ||
            (attemptErr as { statusCode?: number; code?: string })?.statusCode === 403 ||
            (attemptErr as { code?: string })?.code === 'ERR_SSRF_PRIVATE_IP'
          ) {
            throw attemptErr;
          }

          // Adaptive HTTP/2 -> HTTP/1.1 fallback on GOAWAY / RST_STREAM / ERR_HTTP2_*
          if (useHttp2 && !didH2Downgrade && isIdempotent && isHttp2ProtocolError(attemptErr)) {
            STEALTH_PROTOCOL_CACHE.set(currentHost, 'http/1.1');
            resetHostSessionToken(currentHost);
            didH2Downgrade = true;
            totalRetriesUsed += 1;
            logger.debug(
              { host: currentHost, err: attemptErr instanceof Error ? attemptErr.message : String(attemptErr) },
              'stealth_http2_downgrade_to_http1'
            );
            continue;
          }

          // Pre-header jittered transient retry on idempotent requests
          const budgetLeftMs = deadlineAt - Date.now();
          if (
            isIdempotent &&
            hopTransientRetries < maxRetries &&
            isRetryableTransportError(attemptErr) &&
            budgetLeftMs >= 2_000
          ) {
            const delayMs = Math.min(
              computeJitteredBackoffMs(hopTransientRetries, 250, 1_500),
              Math.floor(budgetLeftMs / 3)
            );
            hopTransientRetries += 1;
            totalRetriesUsed += 1;
            await sleepAbortable(delayMs, options.signal);
            continue;
          }

          throw attemptErr;
        }

        // Check redirects first (301, 302, 303, 307, 308)
        const rawLocation = respRawMeta.headers?.location ?? respRawMeta.headers?.Location;
        const locationStr = Array.isArray(rawLocation)
          ? String(rawLocation[0] || '').trim()
          : typeof rawLocation === 'string'
            ? rawLocation.trim()
            : '';

        if (REDIRECT_STATUS_CODES.has(status) && locationStr) {
          if (activeStream) {
            activeStream.detachPostResponseCapture();
            safelyDiscardNodeStream(activeStream.stream, activeStream.rawRes);
          }
          if (hop >= maxRedirects) {
            throw new StealthTransportError('Too many redirects', {
              statusCode: 502,
              retryable: false,
              phase: 'redirect',
              url: currentUrlStr,
              durationMs: Date.now() - startedAt,
            });
          }
          let nextUrl: URL;
          try {
            nextUrl = new URL(locationStr, currentUrl);
          } catch {
            throw new StealthTransportError('Invalid redirect Location URL', {
              statusCode: 502,
              retryable: false,
              phase: 'redirect',
              url: currentUrlStr,
              durationMs: Date.now() - startedAt,
            });
          }
          const nextUrlStr = nextUrl.toString();
          if (visitedUrls.has(nextUrlStr)) {
            throw new StealthTransportError('Redirect loop detected', {
              statusCode: 502,
              retryable: false,
              phase: 'redirect',
              url: nextUrlStr,
              durationMs: Date.now() - startedAt,
            });
          }
          const safeNextUrl = await validateHopUrl(nextUrlStr);
          visitedUrls.add(safeNextUrl.toString());

          const shouldDowngradeToGet =
            (status === 303 && currentMethod !== 'HEAD') ||
            ((status === 301 || status === 302) && currentMethod === 'POST');
          currentHeaders = sanitizeStealthRedirectHeaders(
            currentHeaders,
            currentUrl,
            safeNextUrl,
            shouldDowngradeToGet
          );
          if (shouldDowngradeToGet) {
            currentMethod = 'GET';
            currentBody = undefined;
          }
          currentUrl = safeNextUrl;
          break; // break inner attempt loop -> proceed to next hop
        }

        // Smart Chrome Desktop real-header escalation on 403 / 406 (unless caller explicitly opted out)
        const budgetLeftForEsc = deadlineAt - Date.now();
        if (
          (status === 403 || status === 406) &&
          options.useHeaderGenerator !== false &&
          !useHeaderGenerator &&
          !didChromeHeaderEscalation &&
          isIdempotent &&
          budgetLeftForEsc >= 2_000
        ) {
          if (activeStream) {
            activeStream.detachPostResponseCapture();
            safelyDiscardNodeStream(activeStream.stream, activeStream.rawRes);
          }
          didChromeHeaderEscalation = true;
          totalRetriesUsed += 1;
          continue;
        }

        // Pre-header transient HTTP status retry (408, 429, 502, 503, 504) with Retry-After awareness
        const budgetLeftForStatus = deadlineAt - Date.now();
        if (
          RETRYABLE_STATUS_CODES.has(status) &&
          isIdempotent &&
          hopTransientRetries < maxRetries &&
          budgetLeftForStatus >= 2_000
        ) {
          const retryAfterCap = Math.min(2_000, Math.floor(budgetLeftForStatus / 2));
          const retryAfterHeader =
            respRawMeta.headers?.['retry-after'] ?? respRawMeta.headers?.['Retry-After'];
          const delayMs =
            parseRetryAfterMs(retryAfterHeader, retryAfterCap) ??
            Math.min(computeJitteredBackoffMs(hopTransientRetries, 300, 1_500), retryAfterCap);
          if (activeStream) {
            activeStream.detachPostResponseCapture();
            safelyDiscardNodeStream(activeStream.stream, activeStream.rawRes);
          }
          hopTransientRetries += 1;
          totalRetriesUsed += 1;
          await sleepAbortable(delayMs, options.signal);
          continue;
        }

        // Memorize hosts that succeeded after Chrome real-header escalation
        if (didChromeHeaderEscalation && status >= 200 && status < 300) {
          markStealthHostNeedsChromeHeaders(currentUrlStr);
        }

        const effectiveUrl = respRawMeta.url || currentUrlStr;
        if (effectiveUrl !== currentUrlStr) {
          try {
            await validateHopUrl(effectiveUrl);
          } catch (ssrfErr) {
            if (activeStream) {
              activeStream.detachPostResponseCapture();
              safelyDiscardNodeStream(activeStream.stream, activeStream.rawRes);
            }
            throw ssrfErr;
          }
        }

        const headersMs = Date.now() - startedAt;
        const originalEncoding = detectOriginalContentEncoding(respRawMeta);
        const wasDecompressed = SUPPORTED_DECOMPRESS_ENCODINGS.has(originalEncoding);
        const isNullBodyStatus = status === 204 || status === 205 || status === 304;
        const isHeadOrNullBody = currentMethod === 'HEAD' || isNullBodyStatus;

        let response: Response;
        if (activeStream) {
          const respHeaders = buildSanitizedResponseHeaders(activeStream.rawRes, {
            originalEncoding,
            wasDecompressed,
          });
          if (isHeadOrNullBody) {
            activeStream.detachPostResponseCapture();
            safelyDiscardNodeStream(activeStream.stream, activeStream.rawRes);
            response = new Response(null, {
              status,
              statusText: statusMessage,
              headers: respHeaders,
            });
          } else {
            const webStream = createStealthWebStream(activeStream.stream, activeStream.rawRes, {
              bodyIdleTimeoutMs,
              signal: options.signal,
              postResponseState: activeStream.postResponseState,
              detachPostResponseCapture: activeStream.detachPostResponseCapture,
            });
            response = new Response(webStream, {
              status,
              statusText: statusMessage,
              headers: respHeaders,
            });
          }
        } else {
          const bodyBuffer = Buffer.isBuffer(bufferedRes?.body)
            ? bufferedRes.body
            : typeof bufferedRes?.body === 'string'
              ? Buffer.from(bufferedRes.body, 'utf8')
              : Buffer.isBuffer(bufferedRes?.rawBody)
                ? bufferedRes.rawBody
                : Buffer.alloc(0);
          const respHeaders = buildSanitizedResponseHeaders(respRawMeta, {
            originalEncoding,
            wasDecompressed,
            exactBufferLength: isHeadOrNullBody ? undefined : bodyBuffer.length,
          });
          response = new Response(
            isHeadOrNullBody || bodyBuffer.length === 0 ? null : new Uint8Array(bodyBuffer),
            {
              status,
              statusText: statusMessage,
              headers: respHeaders,
            }
          );
        }

        try {
          Object.defineProperty(response, 'url', { value: effectiveUrl });
        } catch {
          // ignore readonly property
        }

        recordStreamStageEvent({
          stage: stageHint,
          ok: status >= 200 && status < 400,
          targetOrHost: currentUrl.host,
          statusCode: status,
          error: status >= 400 ? `HTTP ${status}` : undefined,
          latencyMs: headersMs,
        });
        options.onTelemetry?.({
          url: effectiveUrl,
          host: currentUrl.host,
          method: currentMethod,
          statusCode: status,
          headersMs,
          protocol: lastProtocol,
          retries: totalRetriesUsed,
          usedHeaderGenerator: lastUsedHeaderGen,
          usedStream: useStreamMode,
        });

        return response;
      }
    }

    throw new StealthTransportError('Too many redirects', {
      statusCode: 502,
      retryable: false,
      phase: 'redirect',
      url: currentUrl.toString(),
      durationMs: Date.now() - startedAt,
    });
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
    options.onTelemetry?.({
      url: currentUrl.toString(),
      host: currentUrl.host,
      method: currentMethod,
      headersMs: elapsedMs,
      protocol: lastProtocol,
      retries: totalRetriesUsed,
      usedHeaderGenerator: lastUsedHeaderGen,
      usedStream: useStreamMode,
      error: errMsg,
    });
    logger.debug(
      { host: currentUrl.host, stage: failedStage, elapsedMs, err: errMsg },
      'stealth_http_fetch_failed'
    );
    throw err;
  }
}
