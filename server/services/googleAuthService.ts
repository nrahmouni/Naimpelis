import crypto from 'crypto';
import { ENV } from '../config/env.ts';

export interface VerifiedGoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture?: string;
}

function getGoogleClientId(): string {
  return String(process.env.GOOGLE_CLIENT_ID || ENV.googleClientId || '').trim();
}

function getGoogleClientSecret(): string {
  return String(process.env.GOOGLE_CLIENT_SECRET || ENV.googleClientSecret || '').trim();
}

function getGoogleRedirectUri(originFallback?: string): string {
  const envUri = String(process.env.GOOGLE_REDIRECT_URI || ENV.googleRedirectUri || '').trim();
  if (envUri) return envUri;
  const origin = (originFallback || ENV.publicBaseUrl || '').replace(/\/+$/, '');
  return origin ? `${origin}/api/auth/google/callback` : '';
}

export function isGoogleAuthConfigured(): boolean {
  return Boolean(getGoogleClientId());
}

export function isGoogleOAuthCodeFlowConfigured(): boolean {
  return Boolean(getGoogleClientId() && getGoogleClientSecret());
}

export function getPublicGoogleAuthConfig(originFallback?: string): {
  enabled: boolean;
  clientId: string | null;
  codeFlowEnabled: boolean;
  redirectUri: string | null;
} {
  const clientId = getGoogleClientId();
  const redirectUri = getGoogleRedirectUri(originFallback);
  return {
    enabled: Boolean(clientId),
    clientId: clientId || null,
    codeFlowEnabled: Boolean(clientId && getGoogleClientSecret() && redirectUri),
    redirectUri: redirectUri || null,
  };
}

function getStateSecret(): string {
  const raw =
    ENV.jwtSecret ||
    getGoogleClientSecret() ||
    process.env.ADMIN_SESSION_SECRET ||
    'riffan-google-oauth-state-fallback';
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function createSignedOAuthState(returnTo = '/'): string {
  const safeReturnTo =
    typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//')
      ? returnTo.slice(0, 200)
      : '/';
  const payload = Buffer.from(
    JSON.stringify({
      nonce: crypto.randomBytes(12).toString('hex'),
      returnTo: safeReturnTo,
      exp: Date.now() + 10 * 60 * 1000,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getStateSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySignedOAuthState(state: string): { valid: boolean; returnTo: string } {
  const clean = String(state || '').trim();
  const parts = clean.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, returnTo: '/' };
  }
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', getStateSecret())
    .update(payload)
    .digest('base64url');
  const bufA = Buffer.from(sig, 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return { valid: false, returnTo: '/' };
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      exp?: number;
      returnTo?: string;
    };
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return { valid: false, returnTo: '/' };
    }
    const rt =
      typeof parsed.returnTo === 'string' &&
      parsed.returnTo.startsWith('/') &&
      !parsed.returnTo.startsWith('//')
        ? parsed.returnTo
        : '/';
    return { valid: true, returnTo: rt };
  } catch {
    return { valid: false, returnTo: '/' };
  }
}

export function buildGoogleAuthorizationUrl(params: {
  originFallback?: string;
  returnTo?: string;
}): { url: string; state: string } | null {
  const clientId = getGoogleClientId();
  const redirectUri = getGoogleRedirectUri(params.originFallback);
  if (!clientId || !redirectUri) return null;

  const state = createSignedOAuthState(params.returnTo || '/');
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('access_type', 'online');
  url.searchParams.set('prompt', 'select_account');
  url.searchParams.set('state', state);
  return { url: url.toString(), state };
}

export async function verifyGoogleIdToken(
  idToken: string
): Promise<VerifiedGoogleProfile | null> {
  const cleanToken = String(idToken || '').trim();
  const clientId = getGoogleClientId();
  if (!cleanToken || !clientId) return null;

  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(cleanToken)}`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      aud?: string;
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      picture?: string;
      exp?: string | number;
    };
    if (data.aud !== clientId) return null;
    if (!data.sub || !data.email) return null;
    const expSec = Number(data.exp);
    if (Number.isFinite(expSec) && expSec * 1000 <= Date.now()) return null;
    const verified = data.email_verified === true || data.email_verified === 'true';
    if (!verified) return null;

    return {
      sub: String(data.sub).trim(),
      email: String(data.email).trim().toLowerCase(),
      emailVerified: true,
      name: String(data.name || data.email.split('@')[0] || 'Usuario').trim().slice(0, 48),
      picture: typeof data.picture === 'string' ? data.picture.trim().slice(0, 500) : undefined,
    };
  } catch {
    return null;
  }
}

export async function exchangeGoogleAuthCodeForProfile(params: {
  code: string;
  originFallback?: string;
}): Promise<VerifiedGoogleProfile | null> {
  const clientId = getGoogleClientId();
  const clientSecret = getGoogleClientSecret();
  const redirectUri = getGoogleRedirectUri(params.originFallback);
  const code = String(params.code || '').trim();
  if (!clientId || !clientSecret || !redirectUri || !code) return null;

  try {
    const body = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    });
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(8000),
    });
    if (!tokenRes.ok) return null;
    const tokenJson = (await tokenRes.json()) as { id_token?: string };
    if (!tokenJson.id_token) return null;
    return verifyGoogleIdToken(tokenJson.id_token);
  } catch {
    return null;
  }
}
