import dns from 'dns';
import http from 'http';
import https from 'https';
import type { LookupAddress, LookupOneOptions, LookupAllOptions } from 'dns';
import type { Readable } from 'stream';
import zlib from 'zlib';
import { Agent as UndiciAgent, fetch as undiciFetch, type RequestInit as UndiciRequestInit } from 'undici';
import { logger } from '../utils/logger.ts';
import { LruTtlCache } from './lruCache.ts';
import { assertSafeProxyUrl, isPrivateIpAddress } from './ssrfGuard.ts';
import {
  getFallbackEgressProxyDispatcher,
  getSpainProxyDispatcherForTarget,
  markHostNeedsProxyFallback,
} from '../services/spainVpnGatewayService.ts';
import {
  resolveDomainHeaderProfile,
  stripProxyAndInternalHeaders,
} from '../routes/proxies/domainHeaderProfiles.ts';
import {
  markHostNeedsStealthTls,
  stealthHttpFetch,
  shouldEscalateToStealthTls,
} from './stealthHttpClient.ts';
import {
  classifyTransportStageFromError,
  recordStreamStageEvent,
  type StreamStageName,
} from '../services/hostTrafficController.ts';

const DNS_TTL_MS = 60_000;
const dnsLookupCache = new LruTtlCache<string, LookupAddress[]>(300, DNS_TTL_MS);

type DnsLookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number
) => void;

interface PendingDnsWaiter {
  wantAll: boolean;
  reqFamily: number;
  cb: DnsLookupCallback;
}

const dnsInflightLookups = new Map<string, PendingDnsWaiter[]>();

export function clearDnsLookupCacheForTest(): void {
  dnsLookupCache.clear();
  dnsInflightLookups.clear();
}

function createPrivateIpDnsError(hostname: string): NodeJS.ErrnoException {
  const err = new Error(
    `DNS lookup for ${hostname} resolved exclusively to private or disallowed IP addresses`
  ) as NodeJS.ErrnoException & { statusCode?: number };
  err.code = 'ERR_SSRF_PRIVATE_IP';
  err.statusCode = 403;
  return err;
}

function resolveDnsWaiters(
  cacheKey: string,
  err: NodeJS.ErrnoException | null,
  addresses: LookupAddress[] | null
): void {
  const waiters = dnsInflightLookups.get(cacheKey);
  dnsInflightLookups.delete(cacheKey);
  if (!waiters || waiters.length === 0) return;
  for (const waiter of waiters) {
    try {
      if (err || !addresses || addresses.length === 0) {
        waiter.cb(err || new Error('DNS lookup failed'), waiter.wantAll ? [] : '', waiter.reqFamily);
      } else if (waiter.wantAll) {
        waiter.cb(null, addresses);
      } else {
        waiter.cb(null, addresses[0].address, addresses[0].family);
      }
    } catch {
      // Isolate waiter callback exceptions so remaining coalesced callers still resolve
    }
  }
}

export function cachedDnsLookup(
  hostname: string,
  options: number | LookupOneOptions | LookupAllOptions | DnsLookupCallback,
  callback?: DnsLookupCallback
): void {
  const cb = typeof options === 'function' ? options : callback;
  if (!cb) return;
  const opts = typeof options === 'function' ? {} : typeof options === 'number' ? { family: options } : options || {};
  const wantAll = Boolean((opts as LookupAllOptions).all);
  const reqFamily = Number(opts.family || 4) === 6 ? 6 : 4;
  const cacheKey = `${hostname.toLowerCase()}|${reqFamily}`;
  const cached = dnsLookupCache.get(cacheKey);
  if (cached && cached.length > 0) {
    queueMicrotask(() => {
      if (wantAll) {
        cb(null, cached);
      } else {
        cb(null, cached[0].address, cached[0].family);
      }
    });
    return;
  }

  // Coalesce concurrent cold-host lookups (stealth-fetch dnsInflight pattern)
  const existingWaiters = dnsInflightLookups.get(cacheKey);
  if (existingWaiters) {
    existingWaiters.push({ wantAll, reqFamily, cb });
    return;
  }
  dnsInflightLookups.set(cacheKey, [{ wantAll, reqFamily, cb }]);

  dns.lookup(hostname, { ...opts, all: true, family: reqFamily }, (err, addresses) => {
    if (!err && Array.isArray(addresses) && addresses.length > 0) {
      const publicAddresses = addresses.filter((addr) => !isPrivateIpAddress(addr.address));
      if (publicAddresses.length === 0) {
        resolveDnsWaiters(cacheKey, createPrivateIpDnsError(hostname), null);
        return;
      }
      dnsLookupCache.set(cacheKey, publicAddresses);
      resolveDnsWaiters(cacheKey, null, publicAddresses);
      return;
    }
    // Fallback to OS default lookup if family-specific lookup failed, still enforcing private IP block
    dns.lookup(hostname, { ...opts, all: true }, (fallbackErr, fallbackAddresses) => {
      if (fallbackErr || !Array.isArray(fallbackAddresses) || fallbackAddresses.length === 0) {
        resolveDnsWaiters(
          cacheKey,
          fallbackErr || new Error(`DNS lookup failed for ${hostname}`),
          null
        );
        return;
      }
      const safeFallback = fallbackAddresses.filter((addr) => !isPrivateIpAddress(addr.address));
      if (safeFallback.length === 0) {
        resolveDnsWaiters(cacheKey, createPrivateIpDnsError(hostname), null);
        return;
      }
      resolveDnsWaiters(cacheKey, null, safeFallback);
    });
  });
}

const tlsRelaxedAgent = new https.Agent({
  rejectUnauthorized: false,
  keepAlive: true,
  keepAliveMsecs: 15_000,
  maxSockets: 64,
  lookup: cachedDnsLookup as never,
});

const standardTlsAgent = new https.Agent({
  rejectUnauthorized: true,
  keepAlive: true,
  keepAliveMsecs: 15_000,
  maxSockets: 64,
  lookup: cachedDnsLookup as never,
});

const plainHttpAgent = new http.Agent({
  keepAlive: true,
  keepAliveMsecs: 15_000,
  maxSockets: 64,
  lookup: cachedDnsLookup as never,
});

// Dedicated undici Keep-Alive pool shared across HLS manifests, variants, and TS segments
// so consecutive master -> variant -> seg_0 requests reuse warm TLS sockets and cached DNS.
const sharedKeepAliveDispatcher = new UndiciAgent({
  keepAliveTimeout: 30_000,
  keepAliveMaxTimeout: 60_000,
  connections: 32,
  pipelining: 1,
  connect: {
    lookup: cachedDnsLookup as never,
    timeout: 4_500,
  },
});

const STREAMING_TLS_RELAX_PATTERNS = [
  /(\.|^)stmify\.com$/i,
  /(\.|^)footunder\.online$/i,
  /(\.|^)7odxv0l067ka\.net$/i,
  /(\.|^)futlivehd\.com$/i,
  /(\.|^)streamxhd\.(sbs|st)$/i,
  /(\.|^)rojadirectv\.live$/i,
  /(\.|^)movidy\.(work|pw|tv|ws)$/i,
  /(\.|^)bingetrix\.(sc|to|sx|cc)$/i,
  /(\.|^)vidhide/i,
  /(\.|^)embed69/i,
  /(\.|^)filemoon/i,
  /(\.|^)streamwish/i,
  /(\.|^)dood/i,
  /(\.|^)mixdrop/i,
  /(\.|^)lulustream/i,
  /(\.|^)earnvids/i,
  /(\.|^)gnula/i,
  /(\.|^)vest/i,
  /(\.|^)ok\.ru$/i,
  /(\.|^)vk\.com$/i,
  /(\.|^)tilinhd\.lol$/i,
];

const DIRECT_IPV4_HTTPS_HOSTS = new LruTtlCache<string, true>(400, 6 * 60 * 60 * 1000);

const PROACTIVE_DIRECT_IPV4_PATTERNS = [
  /(\.|^)sharkpro\.ink$/i,
  /(\.|^)vod4k\.cc$/i,
  /(\.|^)octopustv\.xyz$/i,
  /(\.|^)2m2h\.im$/i,
  /(\.|^)dana4kpro\.com$/i,
  /(\.|^)activecdns\.net$/i,
  /(\.|^)active\.cdns\.today$/i,
  /(\.|^)24tv\.tn$/i,
  /^\d{1,3}(?:\.\d{1,3}){3}$/,
  /(\.|^)footunder\.online$/i,
  /(\.|^)7odxv0l067ka\.net$/i,
  /(\.|^)futlivehd\.com$/i,
  /(\.|^)streamxhd\.(sbs|st)$/i,
  /(\.|^)rojadirectv\.live$/i,
  /(\.|^)tilinhd\.lol$/i,
  /^fhlsport\d+\./i,
  /(\.|^)(cdq805neth|c6v3rich82xy8wdiscussion|4kjwn7originaltyd4e7consist)\.xyz$/i,
];

const STRICT_TLS_ONLY_HOSTS = [
  /(\.|^)googleapis\.com$/i,
  /(\.|^)google\.com$/i,
  /(\.|^)firebaseio\.com$/i,
  /(\.|^)themoviedb\.org$/i,
  /(\.|^)tmdb\.org$/i,
  /(\.|^)github\.com$/i,
  /(\.|^)githubusercontent\.com$/i,
];

export function shouldRelaxStreamingTls(hostname: string): boolean {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  if (STRICT_TLS_ONLY_HOSTS.some((rx) => rx.test(clean))) return false;
  return STREAMING_TLS_RELAX_PATTERNS.some((rx) => rx.test(clean));
}

export function shouldUseDirectIpv4Http(hostname: string, protocol = 'https:'): boolean {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  if (STRICT_TLS_ONLY_HOSTS.some((rx) => rx.test(clean))) return false;
  if (protocol === 'http:') return true;
  if (DIRECT_IPV4_HTTPS_HOSTS.has(clean)) return true;
  return PROACTIVE_DIRECT_IPV4_PATTERNS.some((rx) => rx.test(clean));
}

function isTlsCertificateError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? `${err.message} ${String((err as { cause?: { code?: unknown; message?: unknown } }).cause?.code || '')} ${String((err as { cause?: { message?: unknown } }).cause?.message || '')}`
      : String(err || '');
  return /UNABLE_TO_VERIFY_LEAF_SIGNATURE|CERT_HAS_EXPIRED|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|ERR_TLS_CERT_ALTNAME_INVALID|unable to verify the first certificate/i.test(
    msg
  );
}

function isUndiciTimeoutOrConnectError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message} ${String((err as { cause?: { code?: unknown } }).cause?.code || '')}`
      : String(err || '');
  return /TimeoutError|AbortError|aborted due to timeout|ETIMEDOUT|ECONNRESET|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT/i.test(
    msg
  );
}

function isZombieKeepAliveError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message} ${String((err as { cause?: { code?: unknown } }).cause?.code || '')}`
      : String(err || '');
  return /ECONNRESET|socket hang up|TimeoutError|Upstream connect timeout/i.test(msg);
}

export function createDecompressedWebStream(
  res: Readable & { complete?: boolean },
  contentEncoding: string,
  onAbortCleanup: () => void,
  signal?: AbortSignal
): ReadableStream<Uint8Array> {
  let decompressor: zlib.Gunzip | zlib.Inflate | zlib.BrotliDecompress | null = null;
  let stream: Readable = res;
  if (contentEncoding === 'gzip' || contentEncoding === 'x-gzip') {
    decompressor = zlib.createGunzip();
    res.pipe(decompressor);
    stream = decompressor;
  } else if (contentEncoding === 'deflate' || contentEncoding === 'x-deflate') {
    decompressor = zlib.createInflate();
    res.pipe(decompressor);
    stream = decompressor;
  } else if (contentEncoding === 'br') {
    decompressor = zlib.createBrotliDecompress();
    res.pipe(decompressor);
    stream = decompressor;
  }

  let settled = false;
  let onData: ((chunk: Buffer | Uint8Array | string) => void) | null = null;
  let onEnd: (() => void) | null = null;
  let onResClose: (() => void) | null = null;
  let onSignalAbort: (() => void) | null = null;

  const detachDataListeners = () => {
    if (onData) {
      stream.off('data', onData);
      onData = null;
    }
    if (onEnd) {
      stream.off('end', onEnd);
      onEnd = null;
    }
    if (onResClose) {
      res.off('close', onResClose);
      onResClose = null;
    }
    if (onSignalAbort && signal) {
      signal.removeEventListener('abort', onSignalAbort);
      onSignalAbort = null;
    }
  };

  const destroyStreams = () => {
    if (decompressor) {
      try {
        res.unpipe(decompressor);
      } catch {
        // ignore
      }
      if (!decompressor.destroyed) {
        decompressor.destroy();
      }
    }
    if (!res.destroyed) {
      res.destroy();
    }
  };

  return new ReadableStream<Uint8Array>({
    start(controller) {
      const closeOnce = () => {
        if (settled) return;
        settled = true;
        detachDataListeners();
        try {
          controller.close();
        } catch {
          // Controller already closed/errored
        }
        onAbortCleanup();
      };

      const errorOnce = (err: unknown) => {
        if (settled) return;
        settled = true;
        detachDataListeners();
        destroyStreams();
        try {
          controller.error(err);
        } catch {
          // Controller already closed/errored
        }
        onAbortCleanup();
      };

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

      onData = (chunk: Buffer | Uint8Array | string) => {
        if (settled) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        if (buf.length === 0) return;
        try {
          controller.enqueue(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
          if (controller.desiredSize !== null && controller.desiredSize <= 0) {
            stream.pause();
          }
        } catch {
          // Controller already closed concurrently
          settled = true;
          detachDataListeners();
          destroyStreams();
          onAbortCleanup();
        }
      };

      onEnd = () => {
        closeOnce();
      };

      const onStreamError = (err: Error) => {
        if (settled) return;
        errorOnce(err);
      };

      const onResError = (err: Error) => {
        if (settled) return;
        errorOnce(err);
      };

      onResClose = () => {
        if (!settled && res.complete === false) {
          errorOnce(new Error('Upstream response closed prematurely'));
          return;
        }
        if (!decompressor) {
          closeOnce();
        } else {
          onAbortCleanup();
        }
      };

      // Keep permanent error listeners so post-cancel teardown errors never surface as uncaught exceptions
      stream.on('error', onStreamError);
      if (decompressor) {
        res.on('error', onResError);
      }
      stream.on('data', onData);
      stream.once('end', onEnd);
      res.once('close', onResClose);

      if (stream.readableEnded) {
        closeOnce();
      }
    },
    pull() {
      if (!settled && stream.isPaused()) {
        stream.resume();
      }
    },
    cancel() {
      if (settled) return;
      settled = true;
      detachDataListeners();
      destroyStreams();
      onAbortCleanup();
    },
  });
}

export function sanitizeRedirectHeaders(
  headers: Record<string, string> | undefined,
  prevUrl: URL,
  nextUrl: URL
): Record<string, string> | undefined {
  if (!headers) return undefined;
  const isSameOrigin = prevUrl.origin === nextUrl.origin;
  const isRawIpNext = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(nextUrl.hostname);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    if (!isSameOrigin && (lower === 'host' || lower === 'authorization' || lower === 'cookie' || lower === 'origin')) {
      continue;
    }
    if (!isSameOrigin && lower === 'referer' && isRawIpNext) {
      continue;
    }
    out[k] = v;
  }
  return stripProxyAndInternalHeaders(out);
}

function relaxedHttpsRequest(
  targetUrl: URL,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: string | Buffer;
    timeoutMs?: number;
    connectTimeoutMs?: number;
    deadlineAt?: number;
    redirectCount?: number;
    signal?: AbortSignal;
    rejectUnauthorized?: boolean;
    forceFreshSocket?: boolean;
  }
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 12_000;
  const connectTimeoutMs = Math.max(
    800,
    Math.min(timeoutMs, options.connectTimeoutMs ?? 5_500)
  );
  const deadlineAt = options.deadlineAt ?? Date.now() + timeoutMs;
  const redirectCount = options.redirectCount ?? 0;

  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new DOMException('The operation was aborted.', 'AbortError'));
      return;
    }

    const hopRemainingMs = deadlineAt - Date.now();
    if (hopRemainingMs <= 50) {
      reject(new DOMException(`Upstream deadline exceeded (${timeoutMs}ms)`, 'TimeoutError'));
      return;
    }

    const isHttps = targetUrl.protocol === 'https:';
    const mod = isHttps ? https : http;
    let settled = false;
    let req: http.ClientRequest | null = null;
    let activeRes: http.IncomingMessage | null = null;
    let wallTimer: ReturnType<typeof setTimeout> | null = null;
    let connectTimer: ReturnType<typeof setTimeout> | null = null;

    const clearWallTimer = () => {
      if (wallTimer) {
        clearTimeout(wallTimer);
        wallTimer = null;
      }
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
    };

    const onExternalAbort = () => {
      clearWallTimer();
      const abortErr = new DOMException('The operation was aborted.', 'AbortError');
      if (activeRes && !activeRes.destroyed) {
        activeRes.destroy(abortErr);
      }
      if (req && !req.destroyed) {
        req.destroy(abortErr);
      }
      if (!settled) {
        settled = true;
        reject(abortErr);
      }
    };

    options.signal?.addEventListener('abort', onExternalAbort, { once: true });

    const cleanupSignal = () => {
      clearWallTimer();
      options.signal?.removeEventListener('abort', onExternalAbort);
    };

    wallTimer = setTimeout(() => {
      wallTimer = null;
      const err = new DOMException(`Upstream wall timeout after ${timeoutMs}ms`, 'TimeoutError');
      if (activeRes && !activeRes.destroyed) {
        activeRes.destroy(err);
      }
      if (req && !req.destroyed) {
        req.destroy(err);
      }
      cleanupSignal();
      if (!settled) {
        settled = true;
        reject(err);
      }
    }, hopRemainingMs);
    wallTimer.unref?.();

    const agentOption = options.forceFreshSocket
      ? false
      : isHttps
        ? options.rejectUnauthorized === false
          ? tlsRelaxedAgent
          : standardTlsAgent
        : plainHttpAgent;

    const effectiveConnectMs = Math.min(connectTimeoutMs, hopRemainingMs);
    connectTimer = setTimeout(() => {
      connectTimer = null;
      const err = new DOMException(
        `Upstream connect timeout after ${effectiveConnectMs}ms`,
        'TimeoutError'
      );
      if (req && !req.destroyed) {
        req.destroy(err);
      }
      cleanupSignal();
      if (!settled) {
        settled = true;
        reject(err);
      }
    }, effectiveConnectMs);
    connectTimer.unref?.();

    req = mod.request(
      targetUrl,
      {
        method: options.method || 'GET',
        headers: options.headers ? stripProxyAndInternalHeaders(options.headers) : undefined,
        family: 4,
        lookup: cachedDnsLookup as never,
        timeout: hopRemainingMs,
        agent: agentOption,
        ...(isHttps && options.rejectUnauthorized === false ? { rejectUnauthorized: false } : {}),
      },
      (res) => {
        if (connectTimer) {
          clearTimeout(connectTimer);
          connectTimer = null;
        }
        activeRes = res;
        const status = res.statusCode || 502;
        if (
          [301, 302, 303, 307, 308].includes(status) &&
          res.headers.location &&
          redirectCount < 5
        ) {
          res.resume();
          cleanupSignal();
          settled = true;
          let nextUrl: URL;
          try {
            nextUrl = new URL(res.headers.location, targetUrl);
          } catch {
            const urlErr = new Error('Invalid redirect Location URL') as Error & { statusCode?: number };
            urlErr.statusCode = 502;
            reject(urlErr);
            return;
          }
          assertSafeProxyUrl(nextUrl.toString())
            .then((safeNextUrl) =>
              relaxedHttpsRequest(safeNextUrl, {
                ...options,
                headers: sanitizeRedirectHeaders(options.headers, targetUrl, safeNextUrl),
                deadlineAt,
                method: status === 303 ? 'GET' : options.method,
                redirectCount: redirectCount + 1,
              })
            )
            .then(resolve)
            .catch(reject);
          return;
        }

        // Headers received: the header/connect deadline is satisfied. Do NOT let the
        // 12s header wallTimer or header socket timeout kill an active video/MP4 body
        // stream mid-transfer; rely on a 45s socket inactivity timeout + caller signal.
        clearWallTimer();
        try {
          req?.setTimeout(45_000);
        } catch {
          // ignore
        }

        const enc = String(res.headers['content-encoding'] || '').trim().toLowerCase();
        const isDecompressed =
          enc === 'gzip' ||
          enc === 'x-gzip' ||
          enc === 'deflate' ||
          enc === 'x-deflate' ||
          enc === 'br';
        const stripContentEncoding = isDecompressed || enc === 'identity';
        const respHeaders = new Headers();
        for (const [k, v] of Object.entries(res.headers)) {
          const lowerK = k.toLowerCase();
          if (
            lowerK === 'transfer-encoding' ||
            (stripContentEncoding && lowerK === 'content-encoding') ||
            (isDecompressed && lowerK === 'content-length')
          ) {
            continue;
          }
          if (Array.isArray(v)) respHeaders.set(k, v.join(', '));
          else if (typeof v === 'string') respHeaders.set(k, v);
        }

        settled = true;
        const isNullBodyStatus = status === 204 || status === 205 || status === 304;
        const isHeadOrNullBody = options.method === 'HEAD' || isNullBodyStatus;
        const bodyStream = isHeadOrNullBody
          ? null
          : createDecompressedWebStream(res, enc, cleanupSignal, options.signal);
        if (isHeadOrNullBody) {
          res.resume();
          cleanupSignal();
        }

        const response = new Response(bodyStream, {
          status,
          statusText: res.statusMessage || '',
          headers: respHeaders,
        });
        try {
          Object.defineProperty(response, 'url', { value: targetUrl.toString() });
        } catch {
          // ignore readonly property
        }
        resolve(response);
      }
    );

    req.on('socket', (sock) => {
      if (isHttps) {
        if ((sock as { authorized?: boolean; encrypted?: boolean }).encrypted && !sock.connecting) {
          if (connectTimer) {
            clearTimeout(connectTimer);
            connectTimer = null;
          }
          return;
        }
        sock.once('secureConnect', () => {
          if (connectTimer) {
            clearTimeout(connectTimer);
            connectTimer = null;
          }
        });
      } else {
        if (!sock.connecting) {
          if (connectTimer) {
            clearTimeout(connectTimer);
            connectTimer = null;
          }
          return;
        }
        sock.once('connect', () => {
          if (connectTimer) {
            clearTimeout(connectTimer);
            connectTimer = null;
          }
        });
      }
    });

    req.on('timeout', () => {
      req?.destroy(new DOMException(`Upstream timeout after ${timeoutMs}ms`, 'TimeoutError'));
    });
    req.on('error', (err) => {
      cleanupSignal();
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    if (options.body) req.write(options.body);
    req.end();
  });
}

function combineAbortSignalWithTimeout(
  externalSignal: AbortSignal | null | undefined,
  ms: number
): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(ms);
  if (!externalSignal) return timeoutSignal;
  return typeof AbortSignal.any === 'function'
    ? AbortSignal.any([externalSignal, timeoutSignal])
    : externalSignal;
}

function isSsrfRejectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { statusCode?: number; code?: string };
  return e.statusCode === 403 || e.code === 'ERR_SSRF_PRIVATE_IP';
}

async function fetchFollowingSafeRedirects(
  initialUrl: string,
  options: {
    rawInit: StreamingFetchOptions;
    headers: Record<string, string>;
    signal: AbortSignal;
    dispatcher?: unknown;
    maxRedirects?: number;
  }
): Promise<Response> {
  const maxRedirects = options.maxRedirects ?? 5;
  let currentUrl = new URL(initialUrl);
  let currentMethod = (options.rawInit.method || 'GET').toUpperCase();
  let currentHeaders: Record<string, string> = { ...options.headers };
  let currentBody = options.rawInit.body;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const activeDispatcher = options.dispatcher || sharedKeepAliveDispatcher;
    const res = (await undiciFetch(currentUrl.toString(), {
      ...(options.rawInit as unknown as UndiciRequestInit),
      method: currentMethod,
      headers: currentHeaders,
      body: currentMethod === 'GET' || currentMethod === 'HEAD' ? undefined : (currentBody as never),
      dispatcher: activeDispatcher as never,
      redirect: 'manual',
      signal: options.signal,
    })) as unknown as Response;

    if (
      [301, 302, 303, 307, 308].includes(res.status) &&
      hop < maxRedirects
    ) {
      const location = res.headers.get('location');
      if (location) {
        void res.body?.cancel?.().catch(() => {});
        let nextUrl: URL;
        try {
          nextUrl = new URL(location, currentUrl);
        } catch {
          const urlErr = new Error('Invalid redirect Location URL') as Error & { statusCode?: number };
          urlErr.statusCode = 502;
          throw urlErr;
        }
        const safeNextUrl = await assertSafeProxyUrl(nextUrl.toString());
        currentHeaders = sanitizeRedirectHeaders(currentHeaders, currentUrl, safeNextUrl) || {};
        if (res.status === 303 && currentMethod !== 'HEAD') {
          currentMethod = 'GET';
          currentBody = undefined;
        }
        currentUrl = safeNextUrl;
        continue;
      }
    }

    return res;
  }

  const err = new Error('Too many redirects') as Error & { statusCode?: number };
  err.statusCode = 502;
  throw err;
}

export interface StreamingFetchOptions extends RequestInit {
  timeoutMs?: number;
  connectTimeoutMs?: number;
  allowTlsFallback?: boolean;
  allowStealthFallback?: boolean;
  preferStealthTls?: boolean;
  forceFreshSocket?: boolean;
  stageHint?: StreamStageName;
}

/**
 * Performs an HTTP/HTTPS fetch with strict Node TLS verification by default,
 * bypassing undici on streaming hosts where Happy-Eyeballs/HTTP2 stalls and
 * streaming responses immediately over IPv4 keep-alive Node HTTP/HTTPS, with
 * zombie keep-alive fresh-socket retry and `got-scraping` stealth escalation on 403/WAF.
 */
function createCancellableHeaderTimeoutSignal(
  callerSignal: AbortSignal | null | undefined,
  timeoutMs: number
): { signal: AbortSignal; clear: () => void } {
  const timeoutCtrl = new AbortController();
  const timer = setTimeout(() => {
    timeoutCtrl.abort(
      new DOMException(`Upstream headers timeout after ${timeoutMs}ms`, 'TimeoutError')
    );
  }, timeoutMs);
  timer.unref?.();
  const signal = callerSignal
    ? typeof AbortSignal.any === 'function'
      ? AbortSignal.any([callerSignal, timeoutCtrl.signal])
      : callerSignal
    : timeoutCtrl.signal;
  return {
    signal,
    clear: () => clearTimeout(timer),
  };
}

export async function streamingFetch(
  rawUrl: string,
  init: StreamingFetchOptions = {}
): Promise<Response> {
  const startedAt = Date.now();
  const parsed = new URL(rawUrl);
  const timeoutMs = init.timeoutMs ?? 12_000;
  const connectTimeoutMs = init.connectTimeoutMs ?? Math.min(timeoutMs, 5_500);
  const headerTimeout = createCancellableHeaderTimeoutSignal(init.signal, timeoutMs);
  const signal = headerTimeout.signal;
  try {
  const stageHint: StreamStageName =
    init.stageHint ??
    (/\.m3u8(\?|$)/i.test(parsed.pathname) ? 'manifest_http' : 'segment_http');

  const normalizeHeaders = (): Record<string, string> => {
    const out: Record<string, string> = {};
    if (!init.headers) return out;
    if (init.headers instanceof Headers) {
      init.headers.forEach((v, k) => {
        out[k] = v;
      });
    } else if (Array.isArray(init.headers)) {
      for (const [k, v] of init.headers) out[k] = v;
    } else {
      Object.assign(out, init.headers);
    }
    return stripProxyAndInternalHeaders(out);
  };

  const cleanHeaders = normalizeHeaders();
  const allowFallback =
    init.allowTlsFallback !== false &&
    (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
    !STRICT_TLS_ONLY_HOSTS.some((rx) => rx.test(parsed.hostname));

  const allowStealthFallback =
    init.allowStealthFallback !== false &&
    parsed.protocol === 'https:' &&
    !STRICT_TLS_ONLY_HOSTS.some((rx) => rx.test(parsed.hostname));

  const spainDispatcher = getSpainProxyDispatcherForTarget(parsed.toString());
  const bodyPayload =
    typeof init.body === 'string' || Buffer.isBuffer(init.body) ? init.body : undefined;

  const tryEgressProxyFallback = async (currentRes?: Response): Promise<Response | null> => {
    if (spainDispatcher || init.signal?.aborted) return null;
    const fallbackDispatcher = getFallbackEgressProxyDispatcher(parsed.toString());
    if (!fallbackDispatcher) return null;
    const remainingMs = Math.max(2_500, timeoutMs - (Date.now() - startedAt));
    const proxyTimeout = createCancellableHeaderTimeoutSignal(init.signal, remainingMs);
    try {
      const proxyRes = await fetchFollowingSafeRedirects(parsed.toString(), {
        rawInit: init,
        headers: cleanHeaders,
        dispatcher: fallbackDispatcher,
        signal: proxyTimeout.signal,
      });
      if (proxyRes.ok) {
        markHostNeedsProxyFallback(parsed.toString());
        if (currentRes) {
          void currentRes.body?.cancel?.().catch(() => {});
        }
        logger.info({ host: parsed.host, status: proxyRes.status }, 'streaming_egress_proxy_fallback_ok');
        return proxyRes;
      }
      if (!currentRes) {
        return proxyRes;
      }
      void proxyRes.body?.cancel?.().catch(() => {});
      return null;
    } catch (proxyErr) {
      if (isSsrfRejectionError(proxyErr)) {
        throw proxyErr;
      }
      return null;
    } finally {
      proxyTimeout.clear();
    }
  };

  const stealthHeaderTimeoutMs = Math.max(timeoutMs, 10_000);
  const stealthBodyIdleTimeoutMs = stageHint === 'segment_http' ? 9_500 : 8_000;

  const tryStealthEscalate = async (currentRes?: Response): Promise<Response | null> => {
    if (!allowStealthFallback) return null;
    try {
      const remainingMs = Math.max(4_000, stealthHeaderTimeoutMs - (Date.now() - startedAt));
      const stealthRes = await stealthHttpFetch(parsed.toString(), {
        method: init.method || 'GET',
        headers: cleanHeaders,
        body: bodyPayload,
        timeoutMs: remainingMs,
        connectTimeoutMs: Math.min(connectTimeoutMs, remainingMs),
        readTimeoutMs: remainingMs,
        bodyIdleTimeoutMs: stealthBodyIdleTimeoutMs,
        signal: init.signal ?? undefined,
        rejectUnauthorized: !shouldRelaxStreamingTls(parsed.hostname),
        stageHint,
      });
      if (stealthRes.ok || !currentRes) {
        if (stealthRes.ok) {
          markHostNeedsStealthTls(parsed.toString());
        }
        if (currentRes) {
          void currentRes.body?.cancel?.().catch(() => {});
        }
        return stealthRes;
      }
      void stealthRes.body?.cancel?.().catch(() => {});
      return null;
    } catch (stealthErr) {
      if (isSsrfRejectionError(stealthErr)) {
        throw stealthErr;
      }
      return null;
    }
  };

  if (spainDispatcher) {
    try {
      const proxiedRes = await fetchFollowingSafeRedirects(parsed.toString(), {
        rawInit: init,
        headers: cleanHeaders,
        dispatcher: spainDispatcher,
        signal,
      });
      if (
        (proxiedRes.status === 403 ||
          proxiedRes.status === 406 ||
          proxiedRes.status === 429 ||
          proxiedRes.status === 503) &&
        allowStealthFallback
      ) {
        const escalated = await tryStealthEscalate(proxiedRes);
        if (escalated) return escalated;
      }
      recordStreamStageEvent({
        stage: stageHint,
        ok: proxiedRes.ok,
        targetOrHost: parsed.host,
        statusCode: proxiedRes.status,
        error: proxiedRes.ok ? undefined : `HTTP ${proxiedRes.status}`,
        latencyMs: Date.now() - startedAt,
      });
      return proxiedRes;
    } catch (err) {
      recordStreamStageEvent({
        stage: classifyTransportStageFromError(stageHint, err),
        ok: false,
        targetOrHost: parsed.host,
        error: err instanceof Error ? err.message : String(err),
        latencyMs: Date.now() - startedAt,
      });
      throw err;
    }
  }

  const profile = resolveDomainHeaderProfile(parsed.toString(), cleanHeaders);
  if (
    allowStealthFallback &&
    (init.preferStealthTls || profile.preferStealthTls || shouldEscalateToStealthTls(parsed.toString()))
  ) {
    try {
      const stealthFirst = await stealthHttpFetch(parsed.toString(), {
        method: init.method || 'GET',
        headers: cleanHeaders,
        body: bodyPayload,
        timeoutMs: stealthHeaderTimeoutMs,
        connectTimeoutMs,
        readTimeoutMs: stealthHeaderTimeoutMs,
        bodyIdleTimeoutMs: stealthBodyIdleTimeoutMs,
        signal: init.signal ?? undefined,
        rejectUnauthorized: !shouldRelaxStreamingTls(parsed.hostname),
        stageHint,
      });
      if (stealthFirst.ok || (stealthFirst.status !== 403 && stealthFirst.status < 500)) {
        return stealthFirst;
      }
      void stealthFirst.body?.cancel?.().catch(() => {});
    } catch (stealthFirstErr) {
      if (isSsrfRejectionError(stealthFirstErr)) {
        throw stealthFirstErr;
      }
      // fall through cleanly to direct/relaxed socket transport
    }
  }

  const invokeDirectIpv4WithFreshRetry = async (rejectUnauthorized?: boolean): Promise<Response> => {
    try {
      const res = await relaxedHttpsRequest(parsed, {
        method: init.method || 'GET',
        headers: cleanHeaders,
        body: bodyPayload,
        timeoutMs,
        connectTimeoutMs,
        signal,
        rejectUnauthorized,
        forceFreshSocket: init.forceFreshSocket,
      });
      if (
        (res.status === 403 || res.status === 406 || res.status === 429 || res.status === 503) &&
        allowStealthFallback
      ) {
        const escalated = await tryStealthEscalate(res);
        if (escalated) return escalated;
      }
      if (res.status === 403 || res.status === 451 || res.status === 429) {
        const proxied = await tryEgressProxyFallback(res);
        if (proxied) return proxied;
      }
      recordStreamStageEvent({
        stage: stageHint,
        ok: res.ok,
        targetOrHost: parsed.host,
        statusCode: res.status,
        error: res.ok ? undefined : `HTTP ${res.status}`,
        latencyMs: Date.now() - startedAt,
      });
      return res;
    } catch (err) {
      if (isSsrfRejectionError(err)) {
        throw err;
      }
      if (!init.signal?.aborted && !init.forceFreshSocket && isZombieKeepAliveError(err)) {
        const retryTimeout = createCancellableHeaderTimeoutSignal(init.signal, timeoutMs);
        try {
          const freshRes = await relaxedHttpsRequest(parsed, {
            method: init.method || 'GET',
            headers: cleanHeaders,
            body: bodyPayload,
            timeoutMs,
            connectTimeoutMs,
            signal: retryTimeout.signal,
            rejectUnauthorized,
            forceFreshSocket: true,
          });
          if (
            (freshRes.status === 403 ||
              freshRes.status === 406 ||
              freshRes.status === 429 ||
              freshRes.status === 503) &&
            allowStealthFallback
          ) {
            const escalated = await tryStealthEscalate(freshRes);
            if (escalated) return escalated;
          }
          if (freshRes.status === 403 || freshRes.status === 451 || freshRes.status === 429) {
            const proxied = await tryEgressProxyFallback(freshRes);
            if (proxied) return proxied;
          }
          recordStreamStageEvent({
            stage: stageHint,
            ok: freshRes.ok,
            targetOrHost: parsed.host,
            statusCode: freshRes.status,
            error: freshRes.ok ? undefined : `HTTP ${freshRes.status}`,
            latencyMs: Date.now() - startedAt,
          });
          return freshRes;
        } catch (retryErr) {
          if (isSsrfRejectionError(retryErr)) {
            throw retryErr;
          }
          const proxied = await tryEgressProxyFallback();
          if (proxied) return proxied;
          recordStreamStageEvent({
            stage: classifyTransportStageFromError(stageHint, retryErr),
            ok: false,
            targetOrHost: parsed.host,
            error: retryErr instanceof Error ? retryErr.message : String(retryErr),
            latencyMs: Date.now() - startedAt,
          });
          throw retryErr;
        } finally {
          retryTimeout.clear();
        }
      }
      const proxied = await tryEgressProxyFallback();
      if (proxied) return proxied;
      recordStreamStageEvent({
        stage: classifyTransportStageFromError(stageHint, err),
        ok: false,
        targetOrHost: parsed.host,
        error: err instanceof Error ? err.message : String(err),
        latencyMs: Date.now() - startedAt,
      });
      throw err;
    }
  };

  // Fast path: skip undici fetch() (HTTP/2 single-connection multiplexing) when a caller
  // explicitly requests a fresh independent TCP/TLS socket or for hosts known to stall undici.
  if (init.forceFreshSocket || shouldUseDirectIpv4Http(parsed.hostname, parsed.protocol)) {
    return await invokeDirectIpv4WithFreshRetry(
      parsed.protocol === 'https:' ? !shouldRelaxStreamingTls(parsed.hostname) : undefined
    );
  }

  try {
    const res = await fetchFollowingSafeRedirects(parsed.toString(), {
      rawInit: init,
      headers: cleanHeaders,
      signal,
    });
    if (
      (res.status === 403 || res.status === 406 || res.status === 429 || res.status === 503) &&
      allowStealthFallback
    ) {
      const escalated = await tryStealthEscalate(res);
      if (escalated) return escalated;
    }
    if (res.status === 403 || res.status === 451 || res.status === 429) {
      const proxied = await tryEgressProxyFallback(res);
      if (proxied) return proxied;
    }
    recordStreamStageEvent({
      stage: stageHint,
      ok: res.ok,
      targetOrHost: parsed.host,
      statusCode: res.status,
      error: res.ok ? undefined : `HTTP ${res.status}`,
      latencyMs: Date.now() - startedAt,
    });
    return res;
  } catch (err) {
    if (init.signal?.aborted || isSsrfRejectionError(err)) {
      recordStreamStageEvent({
        stage: classifyTransportStageFromError(stageHint, err),
        ok: false,
        targetOrHost: parsed.host,
        error: err instanceof Error ? err.message : String(err),
        latencyMs: Date.now() - startedAt,
      });
      throw err;
    }
    if (
      allowFallback &&
      (parsed.protocol === 'http:' ||
        shouldRelaxStreamingTls(parsed.hostname) ||
        isTlsCertificateError(err) ||
        isUndiciTimeoutOrConnectError(err))
    ) {
      DIRECT_IPV4_HTTPS_HOSTS.set(parsed.hostname.toLowerCase().replace(/\.$/, ''), true);
      logger.debug({ host: parsed.hostname, protocol: parsed.protocol }, 'streaming_tls_relaxed_fallback');
      return await invokeDirectIpv4WithFreshRetry(parsed.protocol === 'https:' ? false : undefined);
    }
    const proxied = await tryEgressProxyFallback();
    if (proxied) return proxied;
    recordStreamStageEvent({
      stage: classifyTransportStageFromError(stageHint, err),
      ok: false,
      targetOrHost: parsed.host,
      error: err instanceof Error ? err.message : String(err),
      latencyMs: Date.now() - startedAt,
    });
    throw err;
  }
  } finally {
    headerTimeout.clear();
  }
}
