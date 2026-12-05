import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type express from 'express';
import { CREATOR_STUDIO_OWNER_EMAIL } from '../../src/shared/adminAccess.ts';
import { logger } from '../utils/logger.ts';
import { verifyFirebaseIdToken } from './firebaseAuthVerify.ts';

function resolvePersistentStudioSecret(): string {
  const fromEnv = String(process.env.CREATOR_STUDIO_SECRET || '').trim();
  if (fromEnv) return fromEnv;

  const storageDir = process.env.CREATOR_STUDIO_DIR
    ? path.resolve(process.env.CREATOR_STUDIO_DIR)
    : path.join(os.tmpdir(), 'riffantv-creator-studio');
  const secretFile = path.join(storageDir, '.studio-session-secret');

  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (/^[a-f0-9]{48,128}$/i.test(existing)) {
        return existing;
      }
    }
    fs.mkdirSync(storageDir, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const STUDIO_SESSION_SECRET = resolvePersistentStudioSecret();

export interface StudioSessionClaims {
  sub: string;
  email: string;
  name?: string;
  scope: 'creator-studio';
  iat: number;
  exp: number;
}

export interface StudioMediaTokenClaims {
  sub: string;
  scope: 'studio-media';
  iat: number;
  exp: number;
}

export function getAllowedCreatorStudioEmail(): string {
  const envEmail = String(process.env.CREATOR_STUDIO_EMAIL || '').trim().toLowerCase();
  return envEmail || CREATOR_STUDIO_OWNER_EMAIL;
}

export function isAuthorizedCreatorEmail(
  email?: string | null,
  emailVerified = false
): boolean {
  if (!emailVerified) return false;
  const norm = String(email || '').trim().toLowerCase();
  if (!norm) return false;
  return norm === getAllowedCreatorStudioEmail();
}

function constantTimeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signPayload<T extends object>(claims: T): string {
  const payloadB64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', STUDIO_SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifySignedPayload<T extends { exp?: number; scope?: string }>(
  token: string,
  expectedScope: string
): T | null {
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', STUDIO_SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  if (!constantTimeMatch(sigB64, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as T;
    if (
      !parsed ||
      parsed.scope !== expectedScope ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function signStudioSessionToken(claims: StudioSessionClaims): string {
  return signPayload(claims);
}

export function verifyStudioSessionToken(token: string): StudioSessionClaims | null {
  const claims = verifySignedPayload<StudioSessionClaims>(token, 'creator-studio');
  if (!claims) return null;
  if (claims.email.toLowerCase() !== getAllowedCreatorStudioEmail()) return null;
  return claims;
}

export function signStudioMediaToken(uid: string): string {
  const now = Date.now();
  const claims: StudioMediaTokenClaims = {
    sub: uid,
    scope: 'studio-media',
    iat: now,
    exp: now + 12 * 60 * 60 * 1000,
  };
  return signPayload(claims);
}

export function verifyStudioMediaToken(token: string): StudioMediaTokenClaims | null {
  return verifySignedPayload<StudioMediaTokenClaims>(token, 'studio-media');
}

export async function verifyCreatorStudioFirebaseToken(idToken: string): Promise<
  | {
      ok: true;
      token: string;
      mediaToken: string;
      claims: StudioSessionClaims;
    }
  | { ok: false; error: string; status: number }
> {
  const clean = String(idToken || '').trim();
  if (!clean) {
    return { ok: false, error: 'Token de sesión Google requerido.', status: 401 };
  }
  const verified = await verifyFirebaseIdToken(clean);
  if (!verified) {
    return { ok: false, error: 'Sesión de Google inválida o caducada.', status: 401 };
  }
  if (!verified.emailVerified || !verified.email) {
    return {
      ok: false,
      error: 'La cuenta de Google debe tener el correo verificado.',
      status: 403,
    };
  }
  if (!isAuthorizedCreatorEmail(verified.email, verified.emailVerified)) {
    logger.warn({ email: verified.email }, 'creator_studio_unauthorized_email');
    return {
      ok: false,
      error: 'Acceso restringido exclusivamente al propietario de Estudio Pro.',
      status: 403,
    };
  }

  const now = Date.now();
  const claims: StudioSessionClaims = {
    sub: verified.uid,
    email: verified.email.toLowerCase(),
    name: verified.name,
    scope: 'creator-studio',
    iat: now,
    exp: now + 12 * 60 * 60 * 1000,
  };
  return {
    ok: true,
    token: signStudioSessionToken(claims),
    mediaToken: signStudioMediaToken(verified.uid),
    claims,
  };
}

export function isLocalStudioPreviewAllowed(req: express.Request): boolean {
  if (String(process.env.STRICT_STUDIO_OWNER_AUTH || '').trim() === '1') {
    return false;
  }
  const host = String(req.headers.host || '').toLowerCase();
  const isPreviewHost =
    host.startsWith('localhost:') ||
    host.startsWith('127.0.0.1:') ||
    host.includes('.run.app') ||
    host.includes('aistudio') ||
    process.env.NODE_ENV !== 'production';
  return isPreviewHost;
}

export async function requireCreatorStudioOwner(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): Promise<void> {
  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearer) {
    if (isLocalStudioPreviewAllowed(req)) {
      const now = Date.now();
      (req as express.Request & { studioClaims?: StudioSessionClaims }).studioClaims = {
        sub: 'studio-local-preview',
        email: getAllowedCreatorStudioEmail(),
        name: 'Studio Local Preview',
        scope: 'creator-studio',
        iat: now,
        exp: now + 12 * 60 * 60 * 1000,
      };
      next();
      return;
    }
    res.status(401).json({ ok: false, error: 'Autenticación de Estudio Pro requerida.' });
    return;
  }

  const sessionClaims = verifyStudioSessionToken(bearer);
  if (sessionClaims) {
    (req as express.Request & { studioClaims?: StudioSessionClaims }).studioClaims = sessionClaims;
    next();
    return;
  }

  const firebaseRes = await verifyCreatorStudioFirebaseToken(bearer);
  if (firebaseRes.ok) {
    (req as express.Request & { studioClaims?: StudioSessionClaims }).studioClaims =
      firebaseRes.claims;
    next();
    return;
  }

  res.status(firebaseRes.status).json({ ok: false, error: firebaseRes.error });
}

export async function requireStudioMediaAccess(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): Promise<void> {
  const mt = typeof req.query.mt === 'string' ? req.query.mt.trim() : '';
  if (mt && verifyStudioMediaToken(mt)) {
    next();
    return;
  }
  await requireCreatorStudioOwner(req, res, next);
}
