import crypto from 'crypto';
import fs from 'fs';
import type express from 'express';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { logger } from '../utils/logger.ts';
import { DEFAULT_ADMIN_EMAILS } from '../../src/shared/adminAccess.ts';
import { isDistributedStoreEnabled, loadDistributedKey, saveDistributedKey } from './distributedStore.ts';

const CLAIMED_ADMIN_PATH = '/tmp/riffan-admin-claim-v1.json';
const SESSION_SECRET =
  String(process.env.ADMIN_SESSION_SECRET || '').trim() ||
  crypto.randomBytes(32).toString('hex');

interface ClaimedAdminRecord {
  salt: string;
  hash: string;
  claimedBy: string;
  claimedAt: number;
}

let inMemoryClaim: ClaimedAdminRecord | null = null;
let claimLoadedFromStore = false;

export interface AdminSessionClaims {
  sub: string;
  email: string;
  method: 'firebase-google' | 'env-passcode' | 'claimed-passcode';
  iat: number;
  exp: number;
}

function getAllowedAdminEmails(): Set<string> {
  const envList = String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return new Set(envList.length > 0 ? envList : DEFAULT_ADMIN_EMAILS);
}

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let cachedFirebaseCerts: Record<string, string> = {};
let cachedCertsExpiresAt = 0;
let cachedCertsFetchedAt = 0;

async function fetchFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (
    !forceRefresh &&
    Object.keys(cachedFirebaseCerts).length > 0 &&
    now < cachedCertsExpiresAt
  ) {
    return cachedFirebaseCerts;
  }
  const resp = await fetch(FIREBASE_CERTS_URL, { signal: AbortSignal.timeout(8_000) });
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public keys (HTTP ${resp.status})`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cc = String(resp.headers.get('cache-control') || '');
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600_000;
  cachedFirebaseCerts = certs;
  cachedCertsFetchedAt = now;
  cachedCertsExpiresAt = now + maxAgeMs;
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const raw = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(raw) as T;
}

async function verifyFirebaseJwtIdToken(
  idToken: string
): Promise<{ uid: string; email?: string; email_verified?: boolean }> {
  const projectId = String(firebaseConfig?.projectId || '').trim();
  if (!projectId || projectId === 'remixed-project-id') {
    throw new Error('Firebase projectId is not configured');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new Error('Malformed Firebase ID token');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header?.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported Firebase ID token header');
  }

  let certs = await fetchFirebasePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem && Date.now() - cachedCertsFetchedAt > 60_000) {
    certs = await fetchFirebasePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Firebase ID token signing key not found');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureValid = verifier.verify(certPem, Buffer.from(sigB64, 'base64url'));
  if (!signatureValid) {
    throw new Error('Invalid Firebase ID token signature');
  }

  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadB64);

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase ID token expired');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase ID token issued in the future');
  }
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) {
    throw new Error('Firebase ID token auth_time in the future');
  }
  if (payload.aud !== projectId) {
    throw new Error('Firebase ID token audience mismatch');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Firebase ID token issuer mismatch');
  }
  if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) {
    throw new Error('Firebase ID token subject invalid');
  }

  return {
    uid: payload.sub,
    email: payload.email,
    email_verified: payload.email_verified,
  };
}

async function loadClaimedAdminRecord(): Promise<ClaimedAdminRecord | null> {
  if (inMemoryClaim) return inMemoryClaim;
  if (!claimLoadedFromStore) {
    claimLoadedFromStore = true;
    try {
      if (fs.existsSync(CLAIMED_ADMIN_PATH)) {
        const raw = await fs.promises.readFile(CLAIMED_ADMIN_PATH, 'utf8');
        const parsed = JSON.parse(raw) as Partial<ClaimedAdminRecord>;
        if (parsed?.salt && parsed?.hash) {
          inMemoryClaim = {
            salt: parsed.salt,
            hash: parsed.hash,
            claimedBy: parsed.claimedBy || 'admin',
            claimedAt: Number(parsed.claimedAt) || Date.now(),
          };
          return inMemoryClaim;
        }
      }
    } catch {
      // ignore invalid claim cache
    }
    if (isDistributedStoreEnabled()) {
      const remote = await loadDistributedKey<ClaimedAdminRecord>('admin:claimed-cred');
      if (remote?.salt && remote?.hash) {
        inMemoryClaim = remote;
      }
    }
  }
  return inMemoryClaim;
}

function hashPasscodeScrypt(passcode: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function constantTimeStringMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function getAdminAuthStatus() {
  const envPasscode = String(process.env.ADMIN_PASSCODE || '').trim();
  const claimed = await loadClaimedAdminRecord();
  return {
    firebaseGoogleEnabled: true,
    passcodeConfiguredByEnv: Boolean(envPasscode),
    firstRunClaimRequired: !envPasscode && !claimed,
    passcodeClaimed: Boolean(envPasscode || claimed),
    allowedAdminCount: getAllowedAdminEmails().size,
  };
}

export async function claimInitialAdminPasscode(
  passcode: string,
  label = 'admin'
): Promise<{ ok: true; token: string; claims: AdminSessionClaims } | { ok: false; error: string; status: number }> {
  const envPasscode = String(process.env.ADMIN_PASSCODE || '').trim();
  if (envPasscode) {
    return { ok: false, error: 'Admin passcode ya está configurado por entorno.', status: 409 };
  }
  const existing = await loadClaimedAdminRecord();
  if (existing) {
    return { ok: false, error: 'El acceso admin ya ha sido reclamado previamente.', status: 409 };
  }
  const clean = String(passcode || '').trim();
  if (clean.length < 8 || clean.length > 128) {
    return { ok: false, error: 'La clave debe tener entre 8 y 128 caracteres.', status: 400 };
  }
  const { salt, hash } = hashPasscodeScrypt(clean);
  const record: ClaimedAdminRecord = {
    salt,
    hash,
    claimedBy: String(label || 'admin').slice(0, 60),
    claimedAt: Date.now(),
  };
  inMemoryClaim = record;
  try {
    await fs.promises.writeFile(CLAIMED_ADMIN_PATH, JSON.stringify(record), 'utf8');
  } catch {
    // non-fatal if /tmp read-only
  }
  if (isDistributedStoreEnabled()) {
    void saveDistributedKey('admin:claimed-cred', record, 365 * 86400).catch(() => {});
  }
  const claims: AdminSessionClaims = {
    sub: 'admin-claimed',
    email: record.claimedBy,
    method: 'claimed-passcode',
    iat: Date.now(),
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  return { ok: true, token: signAdminSessionToken(claims), claims };
}

export async function verifyAdminPasscode(
  passcode: string
): Promise<{ ok: true; token: string; claims: AdminSessionClaims } | { ok: false; error: string; status: number }> {
  const clean = String(passcode || '').trim();
  if (!clean) {
    return { ok: false, error: 'Introduce la clave de administrador.', status: 400 };
  }

  const envPasscode = String(process.env.ADMIN_PASSCODE || '').trim();
  if (envPasscode) {
    if (!constantTimeStringMatch(clean, envPasscode)) {
      return { ok: false, error: 'Clave de administrador incorrecta.', status: 401 };
    }
    const claims: AdminSessionClaims = {
      sub: 'admin-env',
      email: Array.from(getAllowedAdminEmails())[0] || 'admin@riffantv',
      method: 'env-passcode',
      iat: Date.now(),
      exp: Date.now() + 12 * 60 * 60 * 1000,
    };
    return { ok: true, token: signAdminSessionToken(claims), claims };
  }

  const claimed = await loadClaimedAdminRecord();
  if (!claimed) {
    return {
      ok: false,
      error: 'Aún no se ha configurado clave de administrador inicial.',
      status: 428,
    };
  }
  const { hash } = hashPasscodeScrypt(clean, claimed.salt);
  if (!constantTimeStringMatch(hash, claimed.hash)) {
    return { ok: false, error: 'Clave de administrador incorrecta.', status: 401 };
  }
  const claims: AdminSessionClaims = {
    sub: 'admin-claimed',
    email: claimed.claimedBy,
    method: 'claimed-passcode',
    iat: Date.now(),
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  return { ok: true, token: signAdminSessionToken(claims), claims };
}

export async function verifyFirebaseAdminIdToken(
  idToken: string
): Promise<{ ok: true; token: string; claims: AdminSessionClaims } | { ok: false; error: string; status: number }> {
  const cleanToken = String(idToken || '').trim();
  if (!cleanToken) {
    return { ok: false, error: 'Token de sesión Google vacío.', status: 401 };
  }
  try {
    const decoded = await verifyFirebaseJwtIdToken(cleanToken);
    const email = String(decoded.email || '').trim().toLowerCase();
    if (!email || decoded.email_verified !== true) {
      return { ok: false, error: 'La cuenta de Google debe tener email verificado.', status: 403 };
    }
    if (!getAllowedAdminEmails().has(email)) {
      return { ok: false, error: 'Cuenta sin permisos de administrador en RiffanTV.', status: 403 };
    }
    const claims: AdminSessionClaims = {
      sub: decoded.uid,
      email,
      method: 'firebase-google',
      iat: Date.now(),
      exp: Date.now() + 12 * 60 * 60 * 1000,
    };
    return { ok: true, token: signAdminSessionToken(claims), claims };
  } catch (err) {
    logger.warn({ err }, 'admin_firebase_id_token_rejected');
    return { ok: false, error: 'Sesión de Firebase inválida o caducada.', status: 401 };
  }
}

export function signAdminSessionToken(claims: AdminSessionClaims): string {
  const payloadB64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyAdminSessionToken(token: string): AdminSessionClaims | null {
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  if (!constantTimeStringMatch(sigB64, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as AdminSessionClaims;
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function requireAdminRequest(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): Promise<void> {
  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearer) {
    res.status(401).json({ ok: false, error: 'Autenticación de administrador requerida.' });
    return;
  }

  const sessionClaims = verifyAdminSessionToken(bearer);
  if (sessionClaims) {
    (req as express.Request & { adminClaims?: AdminSessionClaims }).adminClaims = sessionClaims;
    next();
    return;
  }

  // Also allow direct Firebase ID token as Bearer on API calls
  const firebaseRes = await verifyFirebaseAdminIdToken(bearer);
  if (firebaseRes.ok) {
    (req as express.Request & { adminClaims?: AdminSessionClaims }).adminClaims = firebaseRes.claims;
    next();
    return;
  }

  res.status(401).json({ ok: false, error: 'Token de administrador inválido o caducado.' });
}
