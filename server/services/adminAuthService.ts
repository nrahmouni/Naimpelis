import crypto from 'crypto';
import fs from 'fs/promises';
import type express from 'express';
import { ENV } from '../config/env.ts';
import { DEFAULT_ADMIN_EMAILS } from '../../src/shared/adminAccess.ts';
import { redisAcquireLock, redisReleaseLock } from '../db/redisClient.ts';
import { isDistributedStoreEnabled, loadDistributedKey, saveDistributedKey } from './distributedStore.ts';
import {
  authenticateLocalUser,
  hashPasswordScryptAsync,
  verifyLocalJwt,
  verifyPasswordScryptAsync,
} from './localAuthService.ts';
import { ensureDataDir, readJsonFile, writeJsonFileAtomic } from './localDataStore.ts';
import { persistAdminAuditEvent } from './telemetryStore.ts';
import { logger } from '../utils/logger.ts';

const CLAIMED_ADMIN_REL_PATH = 'admin-claim.json';
const CLAIM_LOCK_REL_PATH = '.admin-claim.lock';
const ADMIN_CLAIM_TOKEN_REL_PATH = '.admin-claim-token';
const SESSION_SECRET =
  String(process.env.ADMIN_SESSION_SECRET || ENV.jwtSecret || '').trim() ||
  crypto.randomBytes(32).toString('hex');

const CLAIM_LOCK_TTL_MS = 15_000;
const CLAIM_LOCK_WAIT_MS = 4_000;
const CLAIM_LOCK_POLL_MS = 100;

const PASSCODE_FAIL_WINDOW_MS = 10 * 60_000;
const PASSCODE_BASE_BACKOFF_MS = 60_000;
const PASSCODE_MAX_BACKOFF_MS = 30 * 60_000;
const PASSCODE_ALERT_THRESHOLD = 5;
const PASSCODE_ALERT_REMINDER_MS = 15 * 60_000;

interface ClaimedAdminRecord {
  salt: string;
  hash: string;
  claimedBy: string;
  claimedAt: number;
}

interface PasscodeFailureState {
  count: number;
  firstFailureAt: number;
  lastFailureAt: number;
  lockoutUntil: number;
  alerted: boolean;
  lastAlertAt: number;
}

let inMemoryClaim: ClaimedAdminRecord | null = null;
let claimLoadedFromStore = false;
let claimInFlight: Promise<
  | { status: 'claimed' }
  | { status: 'persist-failed' }
  | { status: 'storage-error' }
> | null = null;
const passcodeFailures = new Map<string, PasscodeFailureState>();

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

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readAdminClaimTokenFromDisk(): Promise<string> {
  const raw = await fs.readFile(resolveAdminClaimTokenPath(), 'utf8');
  return raw.trim();
}

function resolveAdminClaimTokenPath(): string {
  // Import dinámico evitado: resolveDataPath necesita ENV.dataDir; se resuelve inline
  // para mantener el módulo testeable sin inicializar el DATA_DIR completo.
  return `${ENV.dataDir.replace(/\/+$/, '')}/${ADMIN_CLAIM_TOKEN_REL_PATH}`;
}

/**
 * Token de arranque para reclamar el panel admin (mejora #20).
 *
 * Se genera UNA sola vez en el primer arranque en `data/.admin-claim-token`
 * (chmod 600). El operador lo lee desde el servidor, por ejemplo:
 *
 *   docker exec riffantv cat /app/data/.admin-claim-token
 *   # o en local: cat data/.admin-claim-token
 *
 * y lo envía en la cabecera `X-Admin-Claim-Token` (o body `claimToken`) al
 * llamar POST /api/admin/auth/claim. Alternativa legítima: llamar al endpoint
 * desde loopback (127.0.0.1 / ::1). NUNCA se registra el token en logs.
 */
export async function ensureAdminClaimBootstrapToken(): Promise<{ created: boolean }> {
  const tokenPath = resolveAdminClaimTokenPath();
  try {
    await fs.access(tokenPath);
    const existing = await readAdminClaimTokenFromDisk();
    if (existing) return { created: false };
  } catch {
    // no existe todavía -> se genera
  }
  const token = crypto.randomBytes(32).toString('base64url');
  await ensureDataDir();
  try {
    await fs.writeFile(tokenPath, `${token}\n`, { encoding: 'utf8', mode: 0o600 });
  } catch (err) {
    logger.error(
      { err: err instanceof Error ? err.message : String(err) },
      'admin_claim_bootstrap_token_write_failed'
    );
    throw err;
  }
  logger.info(
    { component: 'admin-auth' },
    'admin_claim_bootstrap_token_created_read_it_from_data_dir_admin_claim_token'
  );
  return { created: true };
}

async function verifyAdminClaimBootstrapToken(candidate: string): Promise<boolean> {
  const clean = String(candidate || '').trim();
  if (!clean) return false;
  try {
    const expected = await readAdminClaimTokenFromDisk();
    if (!expected) return false;
    return constantTimeStringMatch(clean, expected);
  } catch {
    return false;
  }
}

export function isAdminClaimLoopback(ip: string | undefined | null): boolean {
  return isLoopbackClientIp(ip);
}

/**
 * Resultado de intento de claim:
 *  - 'claimed': claim ganado y persistido de forma duradera.
 *  - 'persist-failed': el claim no se pudo persistir (disco/Redis); debe abortar
 *    con error para no dejar el panel abierto solo en memoria.
 *  - 'storage-error': fallo de almacenamiento bajo lock (500).
 */
export type AdminClaimPersistenceResult =
  | { status: 'claimed' }
  | { status: 'persist-failed' }
  | { status: 'storage-error' };

/**
 * Ejecuta `fn` con exclusión mutua sobre el claim inicial.
 * - Con Redis disponible usa SET NX con token (redisAcquireLock) => atómico
 *   entre réplicas/procesos.
 * - Sin Redis cae a un lock por fichero (`wx`) en DATA_DIR, que es atómico a
 *   nivel de filesystem para procesos concurrentes del mismo host.
 * Si no puede adquirir el lock en CLAIM_LOCK_WAIT_MS, devuelve 'storage-error'
 * (alguien más está reclamando ahora; reintenta más tarde).
 */
async function withClaimLock<T>(fn: () => Promise<T>): Promise<{
  ok: true;
  value: T;
} | { ok: false; reason: 'busy' }> {
  const deadline = Date.now() + CLAIM_LOCK_WAIT_MS;
  const redisHandle = await redisAcquireLock('admin:claim-initial', CLAIM_LOCK_TTL_MS).catch(
    () => null
  );
  if (redisHandle?.acquired && redisHandle.backend === 'redis') {
    try {
      return { ok: true, value: await fn() };
    } finally {
      await redisReleaseLock(redisHandle).catch(() => {});
    }
  }

  // Sin lock Redis: exclusión por fichero con O_EXCL ('wx').
  const lockPath = `${ENV.dataDir.replace(/\/+$/, '')}/${CLAIM_LOCK_REL_PATH}`;
  for (;;) {
    try {
      await ensureDataDir();
      const fh = await fs.open(lockPath, 'wx');
      try {
        await fh.writeFile(`${process.pid}-${Date.now()}\n`, 'utf8');
        try {
          return { ok: true, value: await fn() };
        } finally {
          await fh.close().catch(() => {});
        }
      } finally {
        await fs.rm(lockPath, { force: true }).catch(() => {});
      }
    } catch (err) {
      const isExists = (err as NodeJS.ErrnoException)?.code === 'EEXIST';
      if (!isExists || Date.now() >= deadline) {
        return { ok: false, reason: 'busy' };
      }
      await delay(CLAIM_LOCK_POLL_MS);
    }
  }
}

async function persistClaimedAdminRecord(record: ClaimedAdminRecord): Promise<boolean> {
  // La persistencia en disco es OBLIGATORIA: si falla, el claim aborta y se
  // propaga el error (nunca catch vacío sobre credenciales).
  try {
    await writeJsonFileAtomic(CLAIMED_ADMIN_REL_PATH, record, { mode: 0o600 });
  } catch (err) {
    logger.error(
      { err: err instanceof Error ? err.message : String(err) },
      'admin_claim_persistence_failed'
    );
    return false;
  }
  if (isDistributedStoreEnabled()) {
    try {
      await saveDistributedKey('admin:claimed-cred', record, 365 * 86400);
    } catch (err) {
      // El respaldo distribuido es redundante (disco ya persistido); se loguea
      // sin abortar el claim.
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'admin_claim_distributed_replica_failed'
      );
    }
  }
  return true;
}

function resetInMemoryClaim(): void {
  inMemoryClaim = null;
  claimLoadedFromStore = false;
}

async function readClaimedAdminRecordFromDisk(): Promise<ClaimedAdminRecord | null> {
  const diskRecord = await readJsonFile<Partial<ClaimedAdminRecord> | null>(
    CLAIMED_ADMIN_REL_PATH,
    null
  );
  if (diskRecord?.salt && diskRecord?.hash) {
    return {
      salt: diskRecord.salt,
      hash: diskRecord.hash,
      claimedBy: diskRecord.claimedBy || 'admin',
      claimedAt: Number(diskRecord.claimedAt) || Date.now(),
    };
  }
  return null;
}

async function runClaimCriticalSection(
  record: ClaimedAdminRecord
): Promise<AdminClaimPersistenceResult> {
  // Re-validación atómica dentro del lock: otro proceso pudo reclamar primero.
  const existing = await loadClaimedAdminRecord();
  if (existing) {
    return { status: 'persist-failed' };
  }
  const persisted = await persistClaimedAdminRecord(record);
  if (!persisted) {
    return { status: 'persist-failed' };
  }
  inMemoryClaim = record;
  return { status: 'claimed' };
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

  // Serializa claims concurrentes (misma o distintas réplicas) y exige
  // persistencia duradera antes de dar el claim por bueno. Si la escritura
  // falla se aborta el claim: nunca se deja el panel en solo-memoria.
  let outcome: AdminClaimPersistenceResult;
  if (!claimInFlight) {
    claimInFlight = withClaimLock(() => runClaimCriticalSection(record))
      .then((res) => {
        if (res.ok) return res.value;
        return { status: 'storage-error' } as AdminClaimPersistenceResult;
      })
      .finally(() => {
        claimInFlight = null;
      });
  }
  outcome = await claimInFlight;

  if (outcome.status === 'claimed') {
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

  if (outcome.status === 'persist-failed') {
    // Puede significar dos cosas: (a) otro claim ganó la carrera, o (b) fallo de
    // persistencia. Distinguimos releyendo el registro en disco.
    const winner = await readClaimedAdminRecordFromDisk();
    if (winner) {
      inMemoryClaim = winner;
      return {
        ok: false,
        error: 'El acceso admin ya ha sido reclamado previamente.',
        status: 409,
      };
    }
    return {
      ok: false,
      error:
        'No se pudo persistir el claim del administrador de forma segura. Revisa el almacenamiento (DATA_DIR/Redis) e inténtalo de nuevo.',
      status: 500,
    };
  }

  return {
    ok: false,
    error:
      'Otro proceso está reclamando el acceso admin en este momento. Inténtalo de nuevo en unos segundos.',
    status: 409,
  };
}

export interface PasscodeAttemptContext {
  /** IP del cliente (o 'unknown') para huella del lockout. */
  ip?: string | null;
  /** Identificador estable de sesión/dispositivo si existe (user-agent hasheado). */
  fingerprint?: string | null;
}

interface PasscodeBackoffInfo {
  locked: boolean;
  retryAfterSec: number;
}

function passcodeFailureKey(ctx: PasscodeAttemptContext): string {
  const ip = String(ctx.ip || '').trim() || 'unknown';
  const fp = String(ctx.fingerprint || '').trim() || 'no-fp';
  return `${ip}|${fp}`;
}

function isLoopbackClientIp(ip: string | undefined | null): boolean {
  const clean = String(ip || '')
    .trim()
    .replace(/^::ffff:/i, '');
  return clean === '127.0.0.1' || clean === '::1' || clean === 'localhost';
}

function computeBackoffMs(failuresInWindow: number): number {
  const exponent = Math.max(0, Math.min(10, failuresInWindow - 1));
  return Math.min(PASSCODE_MAX_BACKOFF_MS, PASSCODE_BASE_BACKOFF_MS * 2 ** exponent);
}

function prunePasscodeFailures(now: number): void {
  if (passcodeFailures.size < 500) return;
  for (const [k, v] of passcodeFailures.entries()) {
    if (v.lastFailureAt + PASSCODE_FAIL_WINDOW_MS < now) passcodeFailures.delete(k);
  }
}

/** Estado de lockout/backoff para una clave IP+huella (lo consume la ruta). */
export function getPasscodeBackoff(ctx: PasscodeAttemptContext): PasscodeBackoffInfo {
  const key = passcodeFailureKey(ctx);
  const state = passcodeFailures.get(key);
  const now = Date.now();
  if (!state) return { locked: false, retryAfterSec: 0 };
  if (state.lockoutUntil > now) {
    return { locked: true, retryAfterSec: Math.ceil((state.lockoutUntil - now) / 1000) };
  }
  return { locked: false, retryAfterSec: 0 };
}

async function recordPasscodeFailure(ctx: PasscodeAttemptContext): Promise<{
  lockoutUntil: number;
  justLocked: boolean;
}> {
  const now = Date.now();
  const key = passcodeFailureKey(ctx);
  prunePasscodeFailures(now);
  let state = passcodeFailures.get(key);
  if (!state || now - state.firstFailureAt > PASSCODE_FAIL_WINDOW_MS) {
    state = {
      count: 0,
      firstFailureAt: now,
      lastFailureAt: 0,
      lockoutUntil: 0,
      alerted: false,
      lastAlertAt: 0,
    };
    passcodeFailures.set(key, state);
  }
  state.count += 1;
  state.lastFailureAt = now;
  const backoffMs = computeBackoffMs(state.count);
  state.lockoutUntil = Math.max(state.lockoutUntil, now + backoffMs);

  if (state.count >= PASSCODE_ALERT_THRESHOLD) {
    const shouldAlert =
      !state.alerted || now - state.lastAlertAt >= PASSCODE_ALERT_REMINDER_MS;
    if (shouldAlert) {
      state.alerted = true;
      state.lastAlertAt = now;
      // Auditoría critical sin exponer el passcode ni secretos (solo huella).
      try {
        await persistAdminAuditEvent({
          actor: `passcode-bruteforce:${key.split('|')[0]}`,
          action: 'admin_passcode_bruteforce_detected',
          target: '/api/admin/auth/passcode',
          severity: 'error',
          details: {
            consecutiveFailures: state.count,
            lockoutMs: backoffMs,
            fingerprintHash: crypto.createHash('sha256').update(key).digest('hex').slice(0, 16),
          },
        });
      } catch (err) {
        logger.warn(
          { err: err instanceof Error ? err.message : String(err) },
          'admin_passcode_bruteforce_audit_failed'
        );
      }
    }
  }

  return { lockoutUntil: state.lockoutUntil, justLocked: backoffMs > 0 };
}

function clearPasscodeFailures(ctx: PasscodeAttemptContext): void {
  passcodeFailures.delete(passcodeFailureKey(ctx));
}

export async function verifyAdminPasscode(
  passcode: string,
  ctx: PasscodeAttemptContext = {}
): Promise<
  | { ok: true; token: string; claims: AdminSessionClaims }
  | { ok: false; error: string; status: number; retryAfterSec?: number }
> {
  const clean = String(passcode || '').trim();
  if (!clean) {
    return { ok: false, error: 'Introduce la clave de administrador.', status: 400 };
  }

  // Backoff/lockout temporal por IP+huella ANTES de gastar scrypt (anti brute force).
  const backoff = getPasscodeBackoff(ctx);
  if (backoff.locked) {
    return {
      ok: false,
      error:
        'Demasiados intentos fallidos. Espera antes de volver a probar la clave de administrador.',
      status: 429,
      retryAfterSec: backoff.retryAfterSec,
    };
  }

  const envPasscode = String(process.env.ADMIN_PASSCODE || '').trim();
  if (envPasscode) {
    if (!constantTimeStringMatch(clean, envPasscode)) {
      const failure = await recordPasscodeFailure(ctx);
      return {
        ok: false,
        error: 'Clave de administrador incorrecta.',
        status: 401,
        retryAfterSec: Math.max(1, Math.ceil((failure.lockoutUntil - Date.now()) / 1000)),
      };
    }
    clearPasscodeFailures(ctx);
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
    const failure = await recordPasscodeFailure(ctx);
    return {
      ok: false,
      error: 'Clave de administrador incorrecta.',
      status: 401,
      retryAfterSec: Math.max(1, Math.ceil((failure.lockoutUntil - Date.now()) / 1000)),
    };
  }
  clearPasscodeFailures(ctx);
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
  // MEJORA 38 — guardia CSRF-ish para mutaciones admin: la auth es Bearer
  // (no cookies), lo que ya mitiga CSRF clásico, pero exigimos además un
  // header custom `x-admin-request: 1` (no simplo CORS puede enviarlo) o un
  // Origin same-site confiable en métodos no-GET.
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const customHeader = String(req.headers['x-admin-request'] || '').trim();
    const originHeader = String(req.headers.origin || '').trim();
    let originTrusted = false;
    if (originHeader) {
      try {
        const originHost = new URL(originHeader).host.toLowerCase();
        const reqHost = String(req.get('host') || '').toLowerCase();
        originTrusted =
          originHost === reqHost ||
          originHost.startsWith('localhost:') ||
          originHost === 'localhost' ||
          originHost.startsWith('127.0.0.1:');
      } catch {
        originTrusted = false;
      }
    }
    if (customHeader !== '1' && !originTrusted) {
      res.status(403).json({
        ok: false,
        error: 'Petición admin no autorizada: cabecera x-admin-request requerida para mutaciones.',
      });
      return;
    }
  }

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
