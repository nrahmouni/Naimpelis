import crypto from 'crypto';
import type express from 'express';
import { ENV } from '../config/env.ts';
import { DEFAULT_ADMIN_EMAILS } from '../../src/shared/adminAccess.ts';
import { isDistributedStoreEnabled, loadDistributedKey, saveDistributedKey } from './distributedStore.ts';
import {
  authenticateLocalUser,
  hashPasswordScryptAsync,
  verifyLocalJwt,
  verifyPasswordScryptAsync,
} from './localAuthService.ts';
import { readJsonFile, writeJsonFileAtomic } from './localDataStore.ts';

const CLAIMED_ADMIN_REL_PATH = 'admin-claim.json';
const SESSION_SECRET =
  String(process.env.ADMIN_SESSION_SECRET || ENV.jwtSecret || '').trim() ||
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
  role: 'admin';
  method: 'local-account' | 'env-admin' | 'env-passcode' | 'claimed-passcode';
  iat: number;
  exp: number;
}

function getAllowedAdminEmails(): Set<string> {
  const envList = String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const emails = new Set<string>(envList.length > 0 ? envList : DEFAULT_ADMIN_EMAILS);
  if (ENV.adminEmail) {
    emails.add(ENV.adminEmail);
  }
  return emails;
}

function constantTimeStringMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function loadClaimedAdminRecord(): Promise<ClaimedAdminRecord | null> {
  if (inMemoryClaim) return inMemoryClaim;
  if (!claimLoadedFromStore) {
    claimLoadedFromStore = true;
    const diskRecord = await readJsonFile<Partial<ClaimedAdminRecord> | null>(
      CLAIMED_ADMIN_REL_PATH,
      null
    );
    if (diskRecord?.salt && diskRecord?.hash) {
      inMemoryClaim = {
        salt: diskRecord.salt,
        hash: diskRecord.hash,
        claimedBy: diskRecord.claimedBy || 'admin',
        claimedAt: Number(diskRecord.claimedAt) || Date.now(),
      };
      return inMemoryClaim;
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

export async function getAdminAuthStatus() {
  const envPasscode = String(process.env.ADMIN_PASSCODE || '').trim();
  const claimed = await loadClaimedAdminRecord();
  const hasAdminAccount = Boolean(ENV.adminEmail && ENV.adminPassword);
  return {
    localAccountEnabled: true,
    firebaseGoogleEnabled: false,
    envAdminConfigured: hasAdminAccount,
    passcodeConfiguredByEnv: Boolean(envPasscode),
    firstRunClaimRequired: !envPasscode && !claimed && !hasAdminAccount,
    passcodeClaimed: Boolean(envPasscode || claimed),
    allowedAdminCount: getAllowedAdminEmails().size,
  };
}

export async function claimInitialAdminPasscode(
  passcode: string,
  label = 'admin'
): Promise<
  | { ok: true; token: string; claims: AdminSessionClaims }
  | { ok: false; error: string; status: number }
> {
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
  const { salt, hash } = await hashPasswordScryptAsync(clean);
  const record: ClaimedAdminRecord = {
    salt,
    hash,
    claimedBy: String(label || 'admin').slice(0, 60),
    claimedAt: Date.now(),
  };
  inMemoryClaim = record;
  await writeJsonFileAtomic(CLAIMED_ADMIN_REL_PATH, record, { mode: 0o600 }).catch(() => {});
  if (isDistributedStoreEnabled()) {
    void saveDistributedKey('admin:claimed-cred', record, 365 * 86400).catch(() => {});
  }
  const claims: AdminSessionClaims = {
    sub: 'admin-claimed',
    email: record.claimedBy,
    role: 'admin',
    method: 'claimed-passcode',
    iat: Date.now(),
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  return { ok: true, token: signAdminSessionToken(claims), claims };
}

export async function verifyAdminPasscode(
  passcode: string
): Promise<
  | { ok: true; token: string; claims: AdminSessionClaims }
  | { ok: false; error: string; status: number }
> {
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
      email: Array.from(getAllowedAdminEmails())[0] || 'admin@localhost',
      role: 'admin',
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
  if (!(await verifyPasswordScryptAsync(clean, claimed.salt, claimed.hash))) {
    return { ok: false, error: 'Clave de administrador incorrecta.', status: 401 };
  }
  const claims: AdminSessionClaims = {
    sub: 'admin-claimed',
    email: claimed.claimedBy,
    role: 'admin',
    method: 'claimed-passcode',
    iat: Date.now(),
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  return { ok: true, token: signAdminSessionToken(claims), claims };
}

export async function verifyAdminEmailPassword(
  email: string,
  password: string
): Promise<
  | { ok: true; token: string; claims: AdminSessionClaims }
  | { ok: false; error: string; status: number }
> {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '');

  // Direct constant-time verification against configured ADMIN_EMAIL / ADMIN_PASSWORD
  if (
    ENV.adminEmail &&
    ENV.adminPassword &&
    cleanEmail &&
    cleanPassword &&
    constantTimeStringMatch(cleanEmail, ENV.adminEmail.toLowerCase()) &&
    constantTimeStringMatch(cleanPassword, ENV.adminPassword)
  ) {
    const claims: AdminSessionClaims = {
      sub: 'admin-env-root',
      email: ENV.adminEmail.toLowerCase(),
      role: 'admin',
      method: 'env-admin',
      iat: Date.now(),
      exp: Date.now() + 12 * 60 * 60 * 1000,
    };
    return { ok: true, token: signAdminSessionToken(claims), claims };
  }

  const authResult = await authenticateLocalUser({ email, password });
  if (!authResult.ok) {
    return { ok: false, error: authResult.error, status: authResult.status };
  }
  const normalizedEmail = authResult.user.email.toLowerCase();
  if (authResult.user.role !== 'admin' && !getAllowedAdminEmails().has(normalizedEmail)) {
    return { ok: false, error: 'Cuenta sin permisos de administrador.', status: 403 };
  }
  const claims: AdminSessionClaims = {
    sub: authResult.user.uid,
    email: normalizedEmail,
    role: 'admin',
    method: 'local-account',
    iat: Date.now(),
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  return { ok: true, token: signAdminSessionToken(claims), claims };
}

export async function verifyFirebaseAdminIdToken(
  idToken: string
): Promise<
  | { ok: true; token: string; claims: AdminSessionClaims }
  | { ok: false; error: string; status: number }
> {
  const cleanToken = String(idToken || '').trim();
  if (!cleanToken) {
    return { ok: false, error: 'Token de sesión vacío.', status: 401 };
  }
  const verified = verifyLocalJwt(cleanToken);
  if (!verified) {
    return { ok: false, error: 'Sesión inválida o caducada.', status: 401 };
  }
  const email = verified.email.toLowerCase();
  if (verified.role !== 'admin' && !getAllowedAdminEmails().has(email)) {
    return { ok: false, error: 'Cuenta sin permisos de administrador en RiffanTV.', status: 403 };
  }
  const claims: AdminSessionClaims = {
    sub: verified.uid,
    email,
    role: 'admin',
    method: 'local-account',
    iat: Date.now(),
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  return { ok: true, token: signAdminSessionToken(claims), claims };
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
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as AdminSessionClaims;
    if (
      !parsed ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp ||
      (parsed.role !== undefined && parsed.role !== 'admin')
    ) {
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

  const localRes = await verifyFirebaseAdminIdToken(bearer);
  if (localRes.ok) {
    (req as express.Request & { adminClaims?: AdminSessionClaims }).adminClaims = localRes.claims;
    next();
    return;
  }

  res.status(401).json({ ok: false, error: 'Token de administrador inválido o caducado.' });
}
