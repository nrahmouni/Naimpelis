import type express from 'express';
import type { ZodType } from 'zod';
import { ENV } from '../config/env.ts';
import { logger } from '../utils/logger.ts';

export function securityHeadersMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=*, geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'on');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  const extraFrameAncestors = String(process.env.CSP_FRAME_ANCESTORS || '').trim();
  const frameAncestors = ["'self'", ENV.publicBaseUrl || '', extraFrameAncestors]
    .filter(Boolean)
    .join(' ');
  res.setHeader(
    'Content-Security-Policy',
    `default-src 'self' https: data: blob: ws: wss: 'unsafe-inline' 'unsafe-eval'; object-src 'none'; base-uri 'self'; frame-ancestors ${frameAncestors};`
  );
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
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
    pruneExpired(now);

    let clientIp = req.ip || '';
    if (!clientIp || clientIp === 'unknown') {
      const xff = req.headers['x-forwarded-for'];
      if (typeof xff === 'string' && xff.length > 0) {
        const commaIdx = xff.indexOf(',');
        clientIp = (commaIdx === -1 ? xff : xff.slice(0, commaIdx)).trim();
      }
    }
    if (!clientIp) clientIp = 'unknown';

    const key = `${keyPrefix}:${clientIp}`;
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

