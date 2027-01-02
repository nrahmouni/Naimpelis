/**
 * @module server/utils/httpClient
 * @description Issue #55 — Single hardened server-side HTTP client for non-streaming API calls.
 *
 * Consolidates the ~10 local `fetch` wrappers that existed across services (each with its own
 * ad-hoc timeout, retry and error handling) into one typed entrypoint:
 *
 * - `httpJson<T>` / `httpText` / `httpBuffer` / `httpFetch`
 * - Hard wall-clock timeout via `AbortSignal.timeout` composed with the caller signal
 *   (`AbortSignal.any`), never an unbounded promise.
 * - Exponential backoff with jitter for idempotent methods (GET/HEAD/OPTIONS) on transient
 *   transport errors (DNS, connect, reset, socket hang up, timeouts) and transient statuses
 *   (408/429/502/503/504), honoring capped `Retry-After` when present.
 * - Redirect handling with a configurable cap (`maxRedirects`, default 5): follow safely via
 *   `fetch(redirect: 'follow')` or, when SSRF validation is enabled, hop-by-hop through
 *   `safeFetchFollowingRedirects` so every hop is validated and cross-origin credentials are
 *   stripped.
 * - Optional SSRF validation (`validateUrl: true` or a custom validator) that runs
 *   `assertSafeProxyUrl` (ssrfGuard) on the initial URL and each redirect hop for user-controlled
 *   URLs.
 * - Optional hardened stealth transport (`viaTls: true`) routed through `stealthHttpClient`
 *   (buffered mode) with its own redirect/retry policy.
 * - Error messages sanitized through `maskSensitiveText` (logger) so API keys / bearer tokens
 *   never leak into thrown errors or logs.
 *
 * Never returns `any`: JSON helpers are generic, and raw responses are typed `Response`.
 */
import { logger, maskSensitiveText } from './logger.ts';
import { assertSafeProxyUrl, safeFetchFollowingRedirects } from './ssrfGuard.ts';
import { isRetryableTransportError, stealthHttpFetch } from './stealthHttpClient.ts';

export interface HttpClientOptions {
  /** Wall-clock timeout in milliseconds for the whole logical request (default 8000). */
  timeoutMs?: number;
  /** Extra retries after the first attempt for idempotent methods (default 0). */
  retry?: number;
  /** Base delay for exponential backoff with jitter (default 300ms). */
  retryDelayMs?: number;
  headers?: Record<string, string>;
  method?: string;
  /** Request body (only supported by the plain-fetch and stealth transports). */
  body?: string | Buffer;
  /** External cancellation signal, combined with the internal timeout signal. */
  signal?: AbortSignal;
  /**
   * SSRF validation for user-controlled URLs: run `assertSafeProxyUrl` on the initial URL and
   * each redirect hop, and validate redirect hops hop-by-hop. Default false.
   */
  validateUrl?: boolean;
  /** Max redirects to follow (default 5). `maxRedirects: 0` disables following. */
  maxRedirects?: number;
  /**
   * Route through the hardened stealth TLS stack (`got-scraping`, header escalation, adaptive
   * H2/H1). Note: stealth ignores custom `body` payloads (GET/HEAD only in practice).
   */
  viaTls?: boolean;
}

export class HttpTimeoutError extends Error {
  readonly timeoutMs: number;
  constructor(timeoutMs: number, message = `HTTP request timed out after ${timeoutMs}ms`) {
    super(message);
    this.name = 'HttpTimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

export class HttpNonOkError extends Error {
  readonly status: number;
  readonly url: string;
  constructor(status: number, url: string) {
    super(`HTTP ${status} calling ${redactUrlForLog(url)}`);
    this.name = 'HttpNonOkError';
    this.status = status;
    this.url = url;
  }
}

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_RETRY_DELAY_MS = 300;
const DEFAULT_MAX_REDIRECTS = 5;
const RETRYABLE_STATUS_CODES = new Set([408, 429, 502, 503, 504]);
const RETRY_AFTER_MAX_CAP_MS = 3_000;
const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Strip query/fragment so credentials or tokens in query strings never reach logs. */
function redactUrlForLog(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return `${u.origin}${u.pathname}`;
  } catch {
    return String(rawUrl).split('?')[0]?.split('#')[0] || '';
  }
}

function maskLogValue(val: unknown): string {
  const masked = maskSensitiveText(String(val ?? ''));
  return typeof masked === 'string' ? masked : String(val ?? '');
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: unknown };
  return e.name === 'AbortError' || e.name === 'TimeoutError';
}

/**
 * Classifies an error as retryable: transient transport failures (DNS/connect/reset/timeouts)
 * minus user-triggered aborts and SSRF rejections.
 */
function isRetryableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: unknown; code?: unknown };
  if (e.name === 'AbortError') return false;
  if (e.code === 'ERR_SSRF_PRIVATE_IP') return false;
  if (e.name === 'TimeoutError') return true;
  if (isHttp2ProtocolErrorLocal(err)) return true;
  return isRetryableTransportError(err);
}

function isHttp2ProtocolErrorLocal(err: unknown): boolean {
  const e = err as { code?: unknown; cause?: { code?: unknown } };
  const code = `${String(e?.code || '')} ${String(e?.cause?.code || '')}`;
  return /ERR_HTTP2_|NGHTTP2_|GOAWAY|RST_STREAM/i.test(code);
}

function computeJitteredBackoffMs(attempt: number, baseMs: number, maxMs = 3_000): number {
  const exp = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attempt)));
  // Full-ish jitter: 50%..100% of the exponential value to avoid thundering herds.
  return Math.max(50, Math.round(exp * (0.5 + Math.random() * 0.5)));
}

function parseRetryAfterMs(rawValue: string | null): number | null {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) return null;
  const asSeconds = Number(trimmed);
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return Math.min(RETRY_AFTER_MAX_CAP_MS, Math.max(50, Math.round(asSeconds * 1_000)));
  }
  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    const delta = parsedDate - Date.now();
    if (delta <= 0) return 50;
    return Math.min(RETRY_AFTER_MAX_CAP_MS, Math.max(50, delta));
  }
  return null;
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) {
    return Promise.reject(
      signal.reason || new DOMException('The operation was aborted.', 'AbortError')
    );
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(
        signal?.reason || new DOMException('The operation was aborted.', 'AbortError')
      );
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    timer.unref?.();
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Composes the caller signal with the internal wall-clock timeout, or returns a single signal. */
function buildRequestSignal(
  timeoutMs: number,
  callerSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!callerSignal) {
    return { signal: timeoutSignal, cleanup: () => {} };
  }
  if (typeof AbortSignal.any === 'function') {
    // AbortSignal.any detaches listeners from its inputs when the composite fires; no leak.
    return { signal: AbortSignal.any([callerSignal, timeoutSignal]), cleanup: () => {} };
  }
  // Fallback for runtimes without AbortSignal.any: mirror the caller abort manually.
  const ctrl = new AbortController();
  const onCallerAbort = () => {
    ctrl.abort(
      callerSignal.reason || new DOMException('The operation was aborted.', 'AbortError')
    );
  };
  if (callerSignal.aborted) {
    onCallerAbort();
  } else {
    callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }
  return {
    signal: ctrl.signal,
    cleanup: () => callerSignal.removeEventListener('abort', onCallerAbort),
  };
}

async function runSingleAttempt(
  url: string,
  method: string,
  headers: Record<string, string> | undefined,
  body: string | Buffer | undefined,
  signal: AbortSignal,
  timeoutMs: number,
  opts: { viaTls?: boolean; validateUrl?: boolean; maxRedirects: number }
): Promise<Response> {
  if (opts.viaTls) {
    if (method !== 'GET' && method !== 'HEAD') {
      throw new Error(
        `viaTls transport does not support method ${method}; use the plain client for writes`
      );
    }
    return await stealthHttpFetch(url, {
      method,
      headers,
      timeoutMs,
      signal,
      bufferResponse: true,
      // Keep stealth's own escalation (403/406 chrome headers, transient retries) disabled at
      // the outer level so this client remains the single owner of redirect/retry policy.
      useHeaderGenerator: false,
    });
  }

  const init: RequestInit = {
    method,
    ...(headers ? { headers } : {}),
    ...(body !== undefined && method !== 'GET' && method !== 'HEAD'
      ? { body: body as unknown as BodyInit }
      : {}),
    redirect: 'follow',
    signal,
  };

  if (opts.validateUrl) {
    const { response } = await safeFetchFollowingRedirects(url, init, opts.maxRedirects);
    return response;
  }

  return await fetch(url, init);
}

/**
 * Performs one hardened, timeout-bounded, retrying HTTP request and resolves the raw `Response`.
 * Throws `HttpTimeoutError` on wall-clock timeout, `HttpNonOkError` when `!response.ok`.
 */
async function performRequest(
  rawUrl: string,
  opts: HttpClientOptions
): Promise<Response> {
  const timeoutMs = Math.max(250, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const retry = Math.max(0, Math.min(5, opts.retry ?? 0));
  const retryDelayMs = Math.max(0, opts.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS);
  const maxRedirects = Math.max(0, opts.maxRedirects ?? DEFAULT_MAX_REDIRECTS);
  const method = (opts.method || 'GET').toUpperCase();
  const isIdempotent = IDEMPOTENT_METHODS.has(method);

  if (opts.validateUrl) {
    // Fail fast (before any socket is opened) for user-controlled URLs.
    await assertSafeProxyUrl(rawUrl);
  }

  const attempts = isIdempotent ? retry + 1 : 1;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (opts.signal?.aborted) {
      throw opts.signal.reason || new DOMException('The operation was aborted.', 'AbortError');
    }
    // Fresh per-attempt wall-clock timeout so retries do not share a stale deadline.
    const { signal, cleanup } = buildRequestSignal(timeoutMs, opts.signal);
    try {
      const response = await runSingleAttempt(
        rawUrl,
        method,
        opts.headers,
        opts.body,
        signal,
        timeoutMs,
        { viaTls: opts.viaTls, validateUrl: opts.validateUrl, maxRedirects }
      );

      // Transient status retry (408/429/502/503/504) for idempotent methods.
      if (
        attempt < attempts - 1 &&
        isIdempotent &&
        RETRYABLE_STATUS_CODES.has(response.status)
      ) {
        const retryAfterMs =
          parseRetryAfterMs(response.headers.get('retry-after')) ??
          computeJitteredBackoffMs(attempt, retryDelayMs);
        void response.body?.cancel().catch(() => {});
        logger.debug(
          {
            host: safeHostOf(rawUrl),
            method,
            status: response.status,
            attempt: attempt + 1,
            retryInMs: retryAfterMs,
          },
          'httpClient_transient_status_retry'
        );
        await sleepAbortable(retryAfterMs, opts.signal);
        continue;
      }

      if (!response.ok) {
        throw new HttpNonOkError(response.status, rawUrl);
      }
      return response;
    } catch (err) {
      lastError = err;
      const isTimeout =
        (err instanceof DOMException && err.name === 'TimeoutError') ||
        (err instanceof Error && err.name === 'TimeoutError');
      const callerAborted = Boolean(opts.signal?.aborted);

      if (callerAborted || isAbortError(err)) {
        // Timeout or user cancellation: never retry an aborted attempt.
        if (isTimeout && !callerAborted) {
          throw new HttpTimeoutError(
            timeoutMs,
            maskLogValue(`HTTP request timed out after ${timeoutMs}ms → ${redactUrlForLog(rawUrl)}`)
          );
        }
        throw err;
      }

      const canRetry =
        attempt < attempts - 1 && isIdempotent && isRetryableError(err);
      if (!canRetry) {
        throw err;
      }

      const delayMs = computeJitteredBackoffMs(attempt, retryDelayMs);
      logger.debug(
        {
          host: safeHostOf(rawUrl),
          method,
          attempt: attempt + 1,
          retryInMs: delayMs,
          err: maskLogValue(err instanceof Error ? err.message : String(err)),
        },
        'httpClient_transient_error_retry'
      );
      await sleepAbortable(delayMs, opts.signal);
    } finally {
      cleanup();
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(maskLogValue(`HTTP request failed → ${redactUrlForLog(rawUrl)}`));
}

function safeHostOf(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return '';
  }
}

/**
 * Fetches a URL and returns the raw `Response` (already validated with `response.ok`).
 * The caller owns the body: use `response.text()`, `response.json()`, or stream it.
 */
export async function httpFetch(rawUrl: string, opts: HttpClientOptions = {}): Promise<Response> {
  return await performRequest(rawUrl, opts);
}

/**
 * Fetches a URL and parses the body as JSON, typed as `T`.
 * Throws `HttpNonOkError` / `HttpTimeoutError` on failure (never returns null silently).
 */
export async function httpJson<T>(rawUrl: string, opts: HttpClientOptions = {}): Promise<T> {
  const response = await performRequest(rawUrl, {
    headers: { Accept: 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  try {
    return (await response.json()) as T;
  } catch (err) {
    throw new Error(
      maskLogValue(
        `Invalid JSON in HTTP response from ${redactUrlForLog(rawUrl)} (${
          err instanceof Error ? err.message : String(err)
        })`
      )
    );
  }
}

/** Fetches a URL and returns the body as text. Throws on non-OK / timeout / network failure. */
export async function httpText(rawUrl: string, opts: HttpClientOptions = {}): Promise<string> {
  const response = await performRequest(rawUrl, opts);
  return await response.text();
}

/** Fetches a URL and returns the body as a Buffer, capped at `maxBytes` (default 32 MiB). */
export async function httpBuffer(
  rawUrl: string,
  opts: HttpClientOptions & { maxBytes?: number } = {}
): Promise<Buffer> {
  const maxBytes = Math.max(1, opts.maxBytes ?? 32 * 1024 * 1024);
  const response = await performRequest(rawUrl, opts);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > maxBytes) {
    throw new Error(
      maskLogValue(
        `HTTP response too large for ${redactUrlForLog(rawUrl)} (${bytes.byteLength} > ${maxBytes} bytes)`
      )
    );
  }
  return bytes;
}