/**
 * @module server/services/mediaTokenService
 * @description HMAC-SHA256 signed media proxy tokens & origin/session guards
 * to prevent open-proxy abuse and external hotlinking on /api/hls-proxy,
 * /api/ts-proxy, /api/extract/stream, and /api/verify/preplay.
 */
import crypto from 'crypto';
import type express from 'express';

const MEDIA_TOKEN_TTL_SEC = Math.max(
  300,
  Number(process.env.MEDIA_TOKEN_TTL_SEC || 2700) // 45 min default
);

// Use server-side env secret if provided, otherwise generate an ephemeral per-boot 256-bit key in memory.
const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

function getSigningKey(): Buffer | string {
  const envSecret = String(process.env.MEDIA_TOKEN_SECRET || '').trim();
  return envSecret.length >= 16 ? envSecret : EPHEMERAL_FALLBACK_KEY;
}

function buildCanonicalPayload(
  url: string,
  referer: string,
  aac: boolean,
  exp: number
): string {
  return `${url}|${referer}|${aac ? '1' : '0'}|${exp}`;
}

export function signMediaProxyParams(params: {
  url: string;
  referer?: string;
  aac?: boolean;
  ttlSec?: number;
}): { tok: string; exp: number } {
  const exp = Math.floor(Date.now() / 1000) + Math.max(60, params.ttlSec || MEDIA_TOKEN_TTL_SEC);
  const payload = buildCanonicalPayload(
    String(params.url || ''),
    String(params.referer || ''),
    Boolean(params.aac),
    exp
  );
  const tok = crypto
    .createHmac('sha256', getSigningKey())
    .update(payload)
    .digest('base64url');
  return { tok, exp };
}

export function verifyMediaTokenSignature(params: {
  url: string;
  referer?: string;
  aac?: boolean;
  tok: string;
  exp: number;
}): boolean {
  const tok = String(params.tok || '').trim();
  const exp = Number(params.exp || 0);
  if (!tok || !Number.isFinite(exp)) return false;
  if (Math.floor(Date.now() / 1000) > exp) return false;

  const expectedPayload = buildCanonicalPayload(
    String(params.url || ''),
    String(params.referer || ''),
    Boolean(params.aac),
    exp
  );
  const expectedTok = crypto
    .createHmac('sha256', getSigningKey())
    .update(expectedPayload)
    .digest('base64url');

  const a = Buffer.from(tok, 'utf8');
  const b = Buffer.from(expectedTok, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isLoopbackInternalProbe(req: express.Request): boolean {
  if (req.headers['x-riffan-probe'] !== '1' && req.query.probe !== '1') {
    return false;
  }
  const ip = String(req.ip || req.socket?.remoteAddress || '');
  return (
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip === '::ffff:127.0.0.1' ||
    ip === 'localhost'
  );
}

export function isTrustedAppOrigin(req: express.Request): boolean {
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const originHeader = String(req.headers.origin || '').trim();
  const refererHeader = String(req.headers.referer || '').trim();
  const candidate = originHeader || refererHeader;
  if (!candidate) return false;

  try {
    const parsed = new URL(candidate);
    const candHost = parsed.host.toLowerCase();
    if (rawHost && candHost === rawHost) return true;
    const h = parsed.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h.endsWith('.run.app') ||
      h.endsWith('.ai.studio') ||
      h.endsWith('.aimstudio') ||
      h.endsWith('.googleusercontent.com')
    ) {
      return true;
    }
    const extraAllowed = String(process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (extraAllowed.includes(parsed.origin.toLowerCase()) || extraAllowed.includes(h)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function verifyMediaProxyRequest(req: express.Request): {
  allowed: boolean;
  reason?: string;
  sessionKey: string;
} {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) {
    return { allowed: true, sessionKey: 'test' };
  }
  if (isLoopbackInternalProbe(req)) {
    return { allowed: true, sessionKey: 'internal-probe' };
  }

  const url = String(req.query.url || '');
  const referer = String(req.query.referer || '');
  const aac = req.query.aac === '1';
  const tok = String(req.query.tok || '').trim();
  const exp = Number(req.query.exp || 0);

  if (tok) {
    // Try both raw query referer and empty referer for signed tokens
    const valid =
      verifyMediaTokenSignature({ url, referer, aac, tok, exp }) ||
      verifyMediaTokenSignature({ url, referer: '', aac, tok, exp });
    if (!valid) {
      return { allowed: false, reason: 'Invalid or expired media token', sessionKey: 'invalid' };
    }
    return { allowed: true, sessionKey: `tok:${tok.slice(0, 16)}` };
  }

  // Strict mode rejects any unsigned proxy URL
  if (process.env.MEDIA_STRICT_SIGNED_TOKENS === '1') {
    return { allowed: false, reason: 'Signed media token required', sessionKey: 'unsigned' };
  }

  // Block cross-origin hotlinking and unattributed external proxy abuse
  const hasOrigin = Boolean(req.headers.origin);
  const hasReferer = Boolean(req.headers.referer);
  if ((hasOrigin || hasReferer) && isTrustedAppOrigin(req)) {
    const uid = String(req.headers['x-riffan-user-id'] || '').trim();
    const sid = uid || String(req.ip || 'app-origin');
    return { allowed: true, sessionKey: `app:${sid}` };
  }

  // Native Smart TV / Android TV <video> players sometimes omit Origin/Referer on same-app direct fetches
  // Only allow unsigned requests if they carry a recognized app header or known Smart TV/ExoPlayer UA
  const ua = String(req.headers['user-agent'] || '');
  const isNativeMediaPlayerUa =
    !hasOrigin &&
    !hasReferer &&
    /\b(?:Tizen|Web0S|webOS|ExoPlayer|Dalvik|Android\s*TV|GoogleTV|AppleCoreMedia|Lavf|RiffanTV)\b/i.test(
      ua
    );
  if (isNativeMediaPlayerUa) {
    return { allowed: true, sessionKey: `tv:${String(req.ip || 'native')}` };
  }

  return {
    allowed: false,
    reason: 'Forbidden: signed media token or authorized app origin required',
    sessionKey: 'rejected',
  };
}

export function verifyControlApiCaller(req: express.Request): boolean {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return true;
  if (isLoopbackInternalProbe(req)) return true;

  const internalToken = String(process.env.INTERNAL_API_TOKEN || '').trim();
  const providedInternal = String(req.headers['x-internal-token'] || '').trim();
  if (internalToken && providedInternal) {
    const a = Buffer.from(internalToken, 'utf8');
    const b = Buffer.from(providedInternal, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }

  const originHeader = String(req.headers.origin || '').trim();
  const refererHeader = String(req.headers.referer || '').trim();
  if (originHeader || refererHeader) {
    return isTrustedAppOrigin(req);
  }

  // Allow authenticated Bearer / session / native app callers without Origin header
  if (
    req.headers.authorization ||
    req.headers['x-riffan-user-id'] ||
    req.headers['x-belix-session'] ||
    req.headers['x-requested-with']
  ) {
    return true;
  }

  const ua = String(req.headers['user-agent'] || '');
  if (/\b(?:Tizen|Web0S|webOS|ExoPlayer|Dalvik|Android\s*TV|RiffanTV)\b/i.test(ua)) {
    return true;
  }

  // Allow local dev / health checks from loopback
  const ip = String(req.ip || req.socket?.remoteAddress || '');
  if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1') {
    return true;
  }

  return false;
}
