import type express from 'express';
import type { ZodType } from 'zod';
import { ENV } from '../config/env.ts';
import { isRedisReady, redisIncrWindow } from '../db/redisClient.ts';
import { logger } from '../utils/logger.ts';

export function buildContentSecurityPolicy(options?: {
  isProd?: boolean;
  publicBaseUrl?: string;
  extraFrameAncestors?: string;
  allowUnsafeEval?: boolean;
}): string {
  const isProd = options?.isProd ?? ENV.isProd;
  const publicBaseUrl = options?.publicBaseUrl ?? ENV.publicBaseUrl;
  const extraFrameAncestors =
    options?.extraFrameAncestors ?? String(process.env.CSP_FRAME_ANCESTORS || '').trim();
  const allowUnsafeEval =
    options?.allowUnsafeEval ??
    (!isProd || String(process.env.CSP_ALLOW_UNSAFE_EVAL || '').trim() === '1');
  const frameAncestors = ["'self'", publicBaseUrl || '', extraFrameAncestors]
    .filter(Boolean)
    .join(' ');

  // #31: `unsafe-inline` en script se mantiene SOLO durante la fase
  // report-only del rollout (docs/CSP-ROLLOUT.md): el bundle histórico
  // inlina snippets en index.html y varios widgets TV los inyectan en
  // runtime. En el paso a enforcement se sustituirá por nonces/hashes.
  const scriptTokens = ["'self'", 'https:', "'unsafe-inline'", "'wasm-unsafe-eval'", ...(allowUnsafeEval ? ["'unsafe-eval'"] : [])];

  // #31: orígenes externos que RiffanTV carga realmente en producción
  // (verificados con rg sobre src/ e index.html). Se listan explícitamente
  // para poder retirarlos del comodín `https:` en la fase de enforcement.
  const externalHosts = [
    'https://fonts.googleapis.com', // hojas de estilo de fuentes (Manrope, JetBrains Mono, ...)
    'https://fonts.gstatic.com',    // binarios woff2 y sender de Cast
    'https://image.tmdb.org',       // posters/backdrops del catálogo TMDB
    'https://www.gstatic.com',      // cast_sender.js
    'https://cdn.jsdelivr.net',     // three-globe textures + mediapipe wasm
    'https://i.imgur.com',          // imágenes compartidas
    'https://upload.wikimedia.org',
    'https://raw.githubusercontent.com',
    'https://www.youtube.com',      // embebebidos de tráilers
    'https://www.youtube-nocookie.com',
    'https://www.googleapis.com',
    'https://storage.googleapis.com',
  ].join(' ');

  return [
    "default-src 'self' https:",
    `script-src 'self' ${externalHosts} 'unsafe-inline' 'wasm-unsafe-eval'${allowUnsafeEval ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' https: 'unsafe-inline'",
    `img-src 'self' ${externalHosts} data: blob:`,
    "media-src 'self' https: http: data: blob:",
    "connect-src 'self' https: http: ws: wss: data: blob:",
    "font-src 'self' https: data:",
    "worker-src 'self' blob:",
    "form-action 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    `frame-ancestors ${frameAncestors}`,
  ].join('; ') + ';';
}

// #31/#39: la implementación endurecida vive en ./securityHeaders.ts.
// Se reexporta aquí para no romper los imports existentes de server.ts y
// server/mediaServer.ts (mismo middleware, política nueva).
export { securityHeadersMiddleware } from './securityHeaders.ts';

const STREAM_OR_LONG_POLL_API_PREFIXES = [
  '/api/hls-proxy',
  '/api/ts-proxy',
  '/api/dvb-live',
  '/api/belix/stream',
  '/api/belix/seg',
  '/api/belix/sub',
  '/api/futbolvivo/live',
  '/api/futbolvivo/seg',
  '/api/futbolvivo/sub',
  '/api/providers/live',
  '/api/providers/seg',
  '/api/providers/sub',
  '/api/providers/vod',
  '/api/providers/series-stream',
  '/api/iptv/live',
  '/api/live-replay',
  '/api/music/stream-proxy',
  '/api/cast/media',
  '/api/drive/media',
  '/api/events/stream',
  '/api/sports/match-events/stream',
  '/api/v1/search/universal/stream',
  '/api/admin/logs/stream',
  '/api/clips/',
  '/api/clean-vod',
];

const HEAVY_API_PREFIXES = [
  '/api/extract',
  '/api/ai',
  '/api/clipbox',
  '/api/apk',
  '/api/marketing',
];

export function resolveApiRouteDeadlineMs(path: string): number | null {
  const cleanPath = String(path || '').toLowerCase();
  if (!cleanPath.startsWith('/api')) return null;
  if (STREAM_OR_LONG_POLL_API_PREFIXES.some((prefix) => cleanPath.startsWith(prefix))) {
    return null;
  }
  if (HEAVY_API_PREFIXES.some((prefix) => cleanPath.startsWith(prefix))) {
    return 90_000;
  }
  return 30_000;
}

export function createApiRequestDeadlineMiddleware() {
  return function apiRequestDeadlineMiddleware(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ): void {
    const deadlineMs = resolveApiRouteDeadlineMs(req.path);
    if (!deadlineMs) {
      next();
      return;
    }

    let settled = false;
    const timer = setTimeout(() => {
      if (settled || res.writableEnded || res.destroyed) return;
      settled = true;
      const requestId =
        (typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id']) || undefined;
      logger.warn(
        { component: 'http', requestId, method: req.method, path: req.path, deadlineMs },
        'api_request_deadline_exceeded'
      );
      if (!res.headersSent) {
        res.status(504).json({
          success: false,
          ok: false,
          error: 'Request timeout',
          ...(requestId ? { requestId } : {}),
        });
      }
    }, deadlineMs);
    timer.unref?.();

    const cleanup = () => {
      settled = true;
      clearTimeout(timer);
    };
    res.once('finish', cleanup);
    res.once('close', cleanup);
    next();
  };
}

export function applyPublicCacheHeaders(
  res: express.Response,
  maxAgeSec = 300,
  staleWhileRevalidateSec = 900
): void {
  res.setHeader(
    'Cache-Control',
    `public, max-age=${maxAgeSec}, stale-while-revalidate=${staleWhileRevalidateSec}`
  );
}

export function applyEdgeCacheHeaders(
  res: express.Response,
  edgeMaxAgeSec = 60,
  browserMaxAgeSec = 20,
  staleWhileRevalidateSec = 180
): void {
  res.setHeader(
    'Cache-Control',
    `public, max-age=${browserMaxAgeSec}, s-maxage=${edgeMaxAgeSec}, stale-while-revalidate=${staleWhileRevalidateSec}`
  );
  res.setHeader(
    'CDN-Cache-Control',
    `public, s-maxage=${edgeMaxAgeSec}, stale-while-revalidate=${staleWhileRevalidateSec}`
  );
}

interface RateBucket {
  count: number;
  resetAt: number;
  resetHeader: string;
}

export interface SlidingRateLimiterOptions {
  maxRequests: number;
  windowMs: number;
  keyPrefix?: string;
  skip?: (req: express.Request) => boolean;
}

function resolveTrustedClientIp(req: express.Request): string {
  const direct = String(req.ip || req.socket?.remoteAddress || '').trim();
  return direct || 'unknown';
}

export function createSlidingWindowRateLimiter(options: SlidingRateLimiterOptions) {
  const buckets = new Map<string, RateBucket>();
  const { maxRequests, windowMs, keyPrefix = 'api', skip } = options;
  const maxRequestsHeader = String(maxRequests);
  const MAX_BUCKETS = 10_000;
  let lastPrunedAt = 0;

  const pruneExpired = (now: number) => {
    const overHardCap = buckets.size >= MAX_BUCKETS;
    if (!overHardCap && (buckets.size < 4000 || now - lastPrunedAt < 30_000)) return;
    lastPrunedAt = now;
    for (const [k, v] of buckets.entries()) {
      if (now >= v.resetAt) buckets.delete(k);
    }
    // Enforce hard memory cap by evicting oldest insertion-ordered entries if still over limit
    while (buckets.size >= MAX_BUCKETS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
  };

  const applyLocalRateLimit = (
    key: string,
    now: number,
    res: express.Response,
    next: express.NextFunction
  ) => {
    pruneExpired(now);
    let bucket = buckets.get(key);

    if (!bucket || now >= bucket.resetAt) {
      const resetAt = now + windowMs;
      bucket = { count: 0, resetAt, resetHeader: String(Math.ceil(resetAt / 1000)) };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = maxRequests > bucket.count ? maxRequests - bucket.count : 0;
    res.setHeader('X-RateLimit-Limit', maxRequestsHeader);
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', bucket.resetHeader);

    if (bucket.count > maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        success: false,
        error: 'Rate limit exceeded. Please retry shortly.',
        retryAfterSec,
      });
      return;
    }
    next();
  };

  return function rateLimitMiddleware(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ): void {
    if (skip && skip(req)) {
      next();
      return;
    }
    const now = Date.now();
    const clientIp = resolveTrustedClientIp(req);
    const key = `${keyPrefix}:${clientIp}`;

    if (isRedisReady()) {
      void redisIncrWindow(`rl:${key}`, windowMs)
        .then((result) => {
          if (!result) {
            applyLocalRateLimit(key, Date.now(), res, next);
            return;
          }
          const ttlMs = Math.max(1000, result.ttlMs);
          const resetHeader = String(Math.ceil((Date.now() + ttlMs) / 1000));
          const remaining = maxRequests > result.count ? maxRequests - result.count : 0;
          res.setHeader('X-RateLimit-Limit', maxRequestsHeader);
          res.setHeader('X-RateLimit-Remaining', String(remaining));
          res.setHeader('X-RateLimit-Reset', resetHeader);
          if (result.count > maxRequests) {
            const retryAfterSec = Math.max(1, Math.ceil(ttlMs / 1000));
            res.setHeader('Retry-After', String(retryAfterSec));
            res.status(429).json({
              success: false,
              error: 'Rate limit exceeded. Please retry shortly.',
              retryAfterSec,
            });
            return;
          }
          next();
        })
        .catch(() => {
          applyLocalRateLimit(key, Date.now(), res, next);
        });
      return;
    }

    applyLocalRateLimit(key, now, res, next);
  };
}

export function validateBody<T>(schema: ZodType<T>) {
  return function zodBodyMiddleware(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ): void {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: 'Invalid request body',
        issues: parsed.error.issues.slice(0, 5).map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      });
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function validateQuery<T>(schema: ZodType<T>) {
  return function zodQueryMiddleware(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ): void {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: 'Invalid query parameters',
        issues: parsed.error.issues.slice(0, 5).map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      });
      return;
    }
    req.query = parsed.data as express.Request['query'];
    next();
  };
}

/**
 * Variante de `validateQuery` que valida los parámetros con zod pero NO reescribe
 * `req.query`. En Express 4 `req.query` tiene un getter sin setter (se define
 * sobre la prototype), por lo que asignarle directamente lanza TypeError en runtime.
 * Los datos saneados se exponen en `req.validatedQuery` para que el handler los use.
 */
export function validateQueryReadOnly<T>(schema: ZodType<T>) {
  return function zodQueryReadOnlyMiddleware(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ): void {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: 'Invalid query parameters',
        issues: parsed.error.issues.slice(0, 5).map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      });
      return;
    }
    (req as express.Request & { validatedQuery?: unknown }).validatedQuery = parsed.data;
    next();
  };
}

export function asyncHandler(
  fn: (req: express.Request, res: express.Response, next: express.NextFunction) => Promise<unknown>
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function expressErrorHandler(
  err: unknown,
  req: express.Request,
  res: express.Response,
  _next: express.NextFunction
): void {
  const errObj = err as {
    message?: string;
    status?: number;
    statusCode?: number;
    type?: string;
    expose?: boolean;
  } | null;
  const errMsg = errObj?.message || 'Internal Server Error';
  const rawStatus = Number(errObj?.status ?? errObj?.statusCode ?? 0);
  const statusCode =
    errObj?.type === 'entity.too.large'
      ? 413
      : errObj?.type === 'entity.parse.failed'
        ? 400
        : Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus < 600
          ? rawStatus
          : 500;
  const requestId =
    (typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id']) || undefined;
  logger.error(
    { component: 'http', requestId, statusCode, err: errMsg, path: req.path, method: req.method },
    'express_request_error'
  );
  if (res.headersSent) return;
  const safeClientError =
    statusCode === 413
      ? 'Payload too large'
      : statusCode === 400
        ? 'Invalid request payload'
        : statusCode < 500
          ? errMsg
          : ENV.isProd
            ? 'Internal Server Error'
            : errMsg || 'Internal Server Error';
  res.status(statusCode).json({
    success: false,
    ok: false,
    error: safeClientError,
    ...(requestId ? { requestId } : {}),
  });
}

